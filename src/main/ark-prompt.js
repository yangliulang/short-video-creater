const { readSettings } = require("./settings-store")
const { resolveJob, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { dataUrlFromFile } = require("./ark-images")
const { trackRemote } = require("./remote-log")
const { textCharge } = require("./bill")

const PROMPT_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const PROMPT_MODEL = "doubao-seed-2-0-pro-260215"
const INPUT_YUAN_PER_MILLION = 3.2
const OUTPUT_YUAN_PER_MILLION = 16

function textTokens(text) {
  let count = 0
  for (const char of String(text || "")) count += /[\u3400-\u9fff]/.test(char) ? 1 : 0.25
  return Math.ceil(count)
}

function formatYuan(yuan) {
  if (!Number.isFinite(yuan) || yuan <= 0) return "0 元"
  if (yuan < 0.01) return "不到 0.01 元"
  return `${yuan.toFixed(2)} 元`
}

function promptKind(input) {
  const label = String(input && input.label || "").replace(/\s+/g, " ").trim().slice(0, 16)
  const brief = String(input && input.brief || "").replace(/\s+/g, " ").trim().slice(0, 160)
  if (!label || !brief) return null
  return { label, brief }
}

function instruction(kind) {
  const lines = [
    "你在改一条口播视频的提示词。只输出改好的整段提示词，不要解释，不要加标题。",
    "整段口播要说的要点保持不变：每一段要表达的意思、主要商品、段数、顺序和时间都不要改。",
    "话术可以换一种适合这个类型的说法，意思要说出来。不要改成另一个观点，也不要添原来没有的承诺。",
    "画面与故事按指定的类型来写。谁在哪、在做什么，可以换成这种片子会看到的场面，这一段在片子里的作用还要在。",
    "售卖的主要商品保持不变，不要换成别的产品，也不要新增没写过的卖点。",
    "原有的 @ 引用必须原样保留，一个都不能改、不能删、不能新增。",
    "开头的任务说明保持原样。台词仍放在花括号里。不要写字幕，不要用【】，画面里不要出现字。",
    "台词要能念出来。",
  ]
  if (kind) {
    lines.push(`这一次按「${kind.label}」来写。${kind.brief}`)
    lines.push("画面、节奏和说法都要看得出是这种片子，不要写成另一种。口播要点仍然是原来的。")
  }
  return lines.join("\n")
}

function estimatePrompt(text, kindInput) {
  const source = String(text || "").trim()
  const kind = promptKind(kindInput)
  const input = textTokens(instruction(kind)) + textTokens(source)
  const output = Math.max(200, textTokens(source))
  const yuan = (input * INPUT_YUAN_PER_MILLION + output * OUTPUT_YUAN_PER_MILLION) / 1000000
  return { money: formatYuan(yuan), yuan }
}

function promptFailure(status, body) {
  let message = ""
  try { message = JSON.parse(body).error.message || "" } catch { message = "" }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 404 || /has not activated/i.test(message)) return "这个文字模型还没开通。到方舟控制台开通后再试。"
  if (status === 429) return "优化太频繁了。过一会儿再试。"
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "提示词没有改好。可以再试一次。"
}

function cleanOptimized(text, original) {
  let raw = String(text || "").trim()
    .replace(/^```(?:markdown|text|md)?\s*/i, "")
    .replace(/```$/, "")
    .trim()
    .replace(/^(优化后的提示词|改好的提示词|优化后)[:：]\s*/, "")
  const floor = Math.min(40, Math.ceil(String(original || "").length * 0.4))
  if (!raw || raw.length < floor) throw new Error("提示词没有改好。可以再试一次。")
  return raw
}

async function optimizePrompt(text, kindInput) {
  const source = String(text || "").trim()
  const kind = promptKind(kindInput)
  if (!source) throw new Error("提示词是空的。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来优化。")
  return trackRemote({
    name: "优化提示词",
    model: PROMPT_MODEL,
    url: PROMPT_URL,
    sent: { prompt: source, kind: kind ? `${kind.label}：${kind.brief}` : "" },
  }, async (patch) => {
  let response
  try {
    response = await fetch(PROMPT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: PROMPT_MODEL,
        thinking: { type: "disabled" },
        max_tokens: 4000,
        messages: [
          { role: "system", content: instruction(kind) },
          { role: "user", content: source },
        ],
      }),
      signal: AbortSignal.timeout(90000),
    })
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("优化超时了。可以再试一次。")
    }
    throw new Error("没有连上文字模型。检查一下网络后再试。")
  }
  patch({ status: response.status })
  const body = await response.text()
  if (!response.ok) throw new Error(promptFailure(response.status, body))
  let payload
  try { payload = JSON.parse(body) } catch { throw new Error("提示词没有改好。可以再试一次。") }
  const content = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
  const spent = textCharge(payload && payload.usage)
  patch(spent || { yuan: estimatePrompt(source, kind).yuan, basis: "估算", billNote: "接口没返回用量，按估算记下" })
  const prompt = cleanOptimized(content, source)
  patch({ detail: "提示词已改好" })
  return { prompt }
  })
}

function ideaInstruction() {
  return [
    "你在给一条口播片子写每一段的台词和画面故事。只输出 JSON，不要解释。",
    "JSON 形状：{\"segments\":[{\"script\":\"\",\"story\":\"\"}]}",
    "segments 的数量必须和给出的段落数量完全一样。素材里有好几种样子，也要写进这些段里，不要因为样子多就多写几段。",
    "script 是这一段要念出来的一句口语。像人对着镜头说，不要书面腔，不要花括号，不要字幕。",
    "story 是这一段的画面和故事：谁在哪、在做什么、这段在片子里干什么。不要写画面上的字。",
    "各段连起来是一整段口播，围绕选中的素材讲。不要每段都从头介绍一遍，也不要换成别的商品。",
    "如果指定了片子类型，台词和画面故事都按那个类型来写，不要写成另一种片子。",
    "不要编造疗效、承诺和材料里没有的卖点。名称、说明和图片里看得到的，才可以讲。",
    "选中了几张图，就只根据这几张来写，不要假设还有别的图。",
    "某一段用到哪一张，这一段的 story 里就要写上 @名称。名称必须和给出的完全一致，不能改字。",
    "同一产品有多张时，每一张的名称都不同，名称里能看出它属于哪个产品。不要把几张都写成同一个 @。",
    "每一个选中的素材名称，至少要在某一段的 story 里出现一次 @名称。同一名称写一次就够。",
  ].join("\n")
}

function ideaShots(input) {
  return (Array.isArray(input && input.shots) ? input.shots : [])
    .filter((item) => item && String(item.label || "").trim() && String(item.path || "").trim())
    .map((item) => ({
      label: String(item.label).trim(),
      note: String(item.note || "").trim(),
      path: String(item.path),
    }))
}

function ideaKind(input) {
  const kind = input && input.kind
  const label = String(kind && kind.label || "").replace(/\s+/g, " ").trim().slice(0, 16)
  const brief = String(kind && kind.brief || "").replace(/\s+/g, " ").trim().slice(0, 160)
  if (!label || !brief) return null
  return { label, brief }
}

function ideaBrief(input) {
  const segments = Array.isArray(input && input.segments) ? input.segments : []
  const shots = ideaShots(input)
  const kind = ideaKind(input)
  const lines = ["现在的段落："]
  segments.forEach((segment, index) => {
    lines.push(`第 ${index + 1} 段 ${segment.span || ""}`.trim())
    lines.push(`现有台词：${String(segment.script || "").trim() || "（还没有）"}`)
    lines.push(`现有画面：${String(segment.story || "").trim() || "（还没有）"}`)
  })
  if (kind) {
    lines.push("", `这一次按「${kind.label}」来写。${kind.brief}`)
    lines.push("台词说这种片子会说的话，画面故事写这种片子会看到的场面。")
  }
  lines.push("", `选中的素材共 ${shots.length} 张，按发出去的顺序：`)
  const noted = new Set()
  shots.forEach((shot, index) => {
    lines.push(`第 ${index + 1} 张：@${shot.label}`)
    if (shot.note && !noted.has(shot.label)) lines.push(`说明：${shot.note}`)
    noted.add(shot.label)
  })
  lines.push("", `按这几张图来写。segments 只能有 ${segments.length} 个，一个都不能多，一个都不能少。`)
  return lines.join("\n")
}

function estimateIdea(input) {
  const segments = Array.isArray(input && input.segments) ? input.segments : []
  const images = ideaShots(input).length
  const inputTokens = textTokens(ideaInstruction()) + textTokens(ideaBrief(input)) + images * 1600
  const outputTokens = Math.max(300, segments.length * 90)
  const yuan = (inputTokens * INPUT_YUAN_PER_MILLION + outputTokens * OUTPUT_YUAN_PER_MILLION) / 1000000
  return { money: formatYuan(yuan), yuan }
}

function ideaPayload(text) {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error("创意没有写出来。可以再试一次。")
  let data
  try { data = JSON.parse(raw.slice(start, end + 1)) } catch { throw new Error("创意没有写出来。可以再试一次。") }
  const segments = data && Array.isArray(data.segments) ? data.segments : null
  if (!segments) throw new Error("创意没有写出来。可以再试一次。")
  return segments.map((item) => ({
    script: String(item && item.script || "").replace(/[{}【】]/g, "").trim(),
    story: String(item && item.story || "").trim(),
  }))
}

function joinSpeech(items) {
  return items.map((item) => item.script).join("")
}

function fitIdeaSegments(segments, expected) {
  const ready = segments.filter((item) => item.script && item.story)
  if (ready.length === expected) return ready
  if (ready.length > expected && expected > 0) {
    const head = ready.slice(0, expected - 1)
    const tail = ready.slice(expected - 1)
    head.push({
      script: joinSpeech(tail),
      story: tail.map((item) => item.story).join("\n"),
    })
    return head
  }
  return ready
}

function selectedImages(dir, shots) {
  const images = []
  const notes = []
  shots.forEach((shot) => {
    const file = fileInside(dir, shot.path)
    if (!file) throw new Error("有一张素材读不到。重新选一次再写。")
    let url
    try { url = dataUrlFromFile(file) } catch { throw new Error("有一张素材读不到。重新选一次再写。") }
    images.push(url)
    notes.push(`第 ${images.length} 张图是 @${shot.label}。`)
  })
  return { images, notes }
}

async function writeIdea(id, input) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const shots = ideaShots(input)
  const expected = Array.isArray(input && input.segments) ? input.segments.length : 0
  if (!shots.length) throw new Error("先选一张素材。")
  if (!expected) throw new Error("还没有口播段。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来写。")
  const pictures = selectedImages(dir, shots)
  if (pictures.images.length !== shots.length) throw new Error("有一张素材读不到。重新选一次再写。")
  const content = [{ type: "text", text: `${ideaBrief({ segments: input.segments, shots, kind: input.kind })}\n${pictures.notes.join("\n")}` }]
  pictures.images.forEach((url) => content.push({ type: "image_url", image_url: { url } }))
  const mode = ideaKind(input)
  const ideaText = content[0].text
  return trackRemote({
    name: "AI 创意",
    model: PROMPT_MODEL,
    url: PROMPT_URL,
    note: `${mode ? `${mode.label}，` : ""}${expected} 段口播，${shots.length} 张图`,
    sent: {
      prompt: ideaText,
      kind: mode ? mode.label : "",
      images: shots.map((shot) => {
        const file = fileInside(dir, shot.path)
        if (file) allowSource(file)
        return {
          label: shot.label,
          detail: shot.note,
          url: file ? frameUrl(file) : "",
        }
      }),
    },
  }, async (patch) => {
    let response
    try {
      response = await fetch(PROMPT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: PROMPT_MODEL,
          thinking: { type: "disabled" },
          max_tokens: Math.min(8000, 800 + expected * 220),
          messages: [
            { role: "system", content: ideaInstruction() },
            { role: "user", content },
          ],
        }),
        signal: AbortSignal.timeout(90000),
      })
    } catch (error) {
      if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("创意超时了。可以再试一次。")
      }
      throw new Error("没有连上文字模型。检查一下网络后再试。")
    }
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error(promptFailure(response.status, body).replace("提示词没有改好。可以再试一次。", "创意没有写出来。可以再试一次。"))
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("创意没有写出来。可以再试一次。") }
    const contentText = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
    const spent = textCharge(payload && payload.usage)
    patch(spent || { yuan: estimateIdea(input).yuan, basis: "估算", billNote: "接口没返回用量，按估算记下" })
    if (!String(contentText || "").trim()) {
      patch({ detail: "接口有回复，正文是空的。" })
      throw new Error("创意没有写出来。可以再试一次。")
    }
    let raw
    try { raw = ideaPayload(contentText) } catch (error) {
      patch({ detail: "模型有回复，但不是规定的 JSON。" })
      throw error
    }
    const segments = fitIdeaSegments(raw, expected)
    if (raw.length !== expected) patch({ note: `页面 ${expected} 段，模型返回 ${raw.length} 段，${shots.length} 张图` })
    if (segments.length !== expected || segments.some((item) => !item.script || !item.story)) {
      patch({ detail: `页面有 ${expected} 段，模型返回 ${raw.length} 段，对不上。` })
      throw new Error("创意没有写出来。可以再试一次。")
    }
    const labels = []
    for (const shot of shots) {
      if (!labels.includes(shot.label)) labels.push(shot.label)
    }
    for (const label of labels) {
      const mark = `@${label}`
      if (segments.some((item) => item.story.includes(mark))) continue
      segments[0].story = `${mark}\n${segments[0].story}`
    }
    patch({ detail: raw.length === expected ? `写好了 ${expected} 段` : `模型写了 ${raw.length} 段，已并进 ${expected} 段` })
    return { segments }
  })
}

module.exports = { estimatePrompt, optimizePrompt, estimateIdea, writeIdea }
