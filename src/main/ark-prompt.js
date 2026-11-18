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

function promptSeconds(value) {
  const seconds = Number(value)
  return [5, 10, 15, 20, 25, 30].includes(seconds) ? seconds : 15
}

function speechBudget(value) {
  const seconds = promptSeconds(value)
  const slack = Math.max(1, Math.round(seconds * 0.15))
  return {
    seconds,
    low: (seconds - slack) * 4,
    high: (seconds + slack) * 4,
    slack,
  }
}

function otherKinds(input) {
  return (Array.isArray(input && input.others) ? input.others : [])
    .map((item) => String(item || "").replace(/\s+/g, " ").trim().slice(0, 16))
    .filter(Boolean)
    .slice(0, 12)
}

function promptMust(input) {
  return String(input && (input.must || input.wish || input.note) || "").replace(/\s+/g, " ").trim().slice(0, 400)
}

function instruction(kind, seconds, others, must) {
  const budget = speechBudget(seconds)
  const lines = [
    "你在改一条口播视频的提示词。只输出改好的整段提示词，不要解释，不要加标题。",
    "售卖的产品保持这一个，不要换成别的东西。话术的重点是介绍这个产品。",
    "段数和顺序保持不变。每一段都要有话术和画面故事。",
    "不要编造疗效，也不要添原来没有的承诺。",
    "原有的 @ 引用必须原样保留，一个都不能改、不能删、不能新增。",
    "开头里关于台词、花括号、不要写字幕、不要用【】、画面里不要出现字，这些保持原样。只把整段时长改成下面要求的秒数。",
    "删掉「不要用音乐或环境声盖住」。人声要清楚，同时按当前情节配上相应的背景音乐，烘托说话的氛围。音乐跟着这一段的场面走，不要盖过人声，也不要再写禁止音乐或环境声。",
    "台词要能念出来。",
    `这一次整段要在 ${budget.seconds} 秒里念完。`,
    `把所有花括号里要念的字连起来数，标点、空格不算。总字数要落在 ${budget.low} 到 ${budget.high} 之间。按每秒大约 4 个字的口播语速，念完大约 ${budget.seconds} 秒，上下不要差过 ${budget.slack} 秒。`,
    "字少了会提前念完，字多了会念超时。各段可以有长有短，加起来必须落在这个范围。",
    "花括号里的话不要重复。同一句话、同一种开头、同一个卖点，不要在两段里再说一遍。后一段接着介绍这个产品还没说过的地方。",
    "每一段的画面与故事跟着这一段的话术来写：谁在哪、在做什么，只写念这句时会看到的场面。背景音乐按这一段的情节来配，用来烘托说话的氛围。篇幅跟着这句台词，不要写成还要再讲很久的情节。",
    `各段开头的时间改成连起来正好 ${budget.seconds} 秒。开头写明整段时长 ${budget.seconds} 秒。原来的时间点不要留着。`,
  ]
  if (kind) {
    lines.push(`这一次按「${kind.label}」来写。${kind.brief}`)
    lines.push("话术和画面故事都按这个类型来生成。说法、节奏和场面都要看得出是这种片子，不要写成另一种片子的口播。")
    lines.push("话术不要照抄原来的句子。用这种片子会说的话来介绍这个产品。")
  }
  const rest = (Array.isArray(others) ? others : []).filter(Boolean)
  if (rest.length) {
    lines.push(`另外还会各写一条：${rest.join("、")}。那些条用它们自己的说法。这一条的话术不要和它们撞车，不要用同一套句子，也不要用同一种开头。`)
  }
  const force = String(must || "").trim()
  if (force) {
    lines.push(
      "下面是用户写的强制要求，必须落实进画面与故事里，不能省略、不能改成别的意思：",
      force,
      "写完后自己核对：这些强制要求有没有写进相关段落的画面与故事。缺了就补上，写完整一点。运镜、生长过程、情节细节这类要求，要写进场面描述，不要只放在话术里带过。",
    )
  }
  return lines.join("\n")
}

function estimatePrompt(text, kindInput) {
  const source = String(text || "").trim()
  const kind = promptKind(kindInput)
  const must = promptMust(kindInput)
  const input = textTokens(instruction(kind, kindInput && kindInput.seconds, otherKinds(kindInput), must)) + textTokens(source)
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

function allowScore(text) {
  return String(text || "").replace(/不要用音乐或环境声盖住[。.]?/g, "按当前情节配上相应的背景音乐，烘托说话的氛围，音乐不要盖过人声。")
}

function cleanOptimized(text, original) {
  let raw = String(text || "").trim()
    .replace(/^```(?:markdown|text|md)?\s*/i, "")
    .replace(/```$/, "")
    .trim()
    .replace(/^(优化后的提示词|改好的提示词|优化后)[:：]\s*/, "")
  const floor = Math.min(40, Math.ceil(String(original || "").length * 0.4))
  if (!raw || raw.length < floor) throw new Error("提示词没有改好。可以再试一次。")
  return allowScore(raw)
}

async function optimizePrompt(text, kindInput) {
  const source = String(text || "").trim()
  const kind = promptKind(kindInput)
  const seconds = promptSeconds(kindInput && kindInput.seconds)
  const others = otherKinds(kindInput)
  const must = promptMust(kindInput)
  if (!source) throw new Error("提示词是空的。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来优化。")
  const kindNote = kind ? `${kind.label}：${kind.brief} · ${seconds} 秒` : `${seconds} 秒`
  return trackRemote({
    name: "优化提示词",
    model: PROMPT_MODEL,
    url: PROMPT_URL,
    sent: { prompt: source, kind: must ? `${kindNote} · 强制：${must}` : kindNote },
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
          { role: "system", content: instruction(kind, seconds, others, must) },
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
  patch(spent || { yuan: estimatePrompt(source, { ...(kind || {}), seconds, others, must }).yuan, basis: "估算", billNote: "接口没返回用量，按估算记下" })
  const prompt = cleanOptimized(content, source)
  patch({ detail: "提示词已改好" })
  return { prompt }
  })
}

function ideaWish(input) {
  return String(input && input.brief || "").replace(/\s+/g, " ").trim().slice(0, 800)
}

function ideaSeconds(input) {
  const seconds = Number(input && input.seconds)
  return [5, 10, 15, 20, 25, 30].includes(seconds) ? seconds : 0
}

function ideaInstruction(input) {
  const shots = ideaShots(input)
  const seconds = ideaSeconds(input)
  const lines = [
    "你在给一条口播片子写台词和画面故事。只输出 JSON，不要解释。",
    "JSON 形状：{\"segments\":[{\"script\":\"\",\"story\":\"\"}]}",
    "segments 的数量必须和给出的段落数量完全一样。",
    "script 是这一段要念出来的一句口语。像人对着镜头说，不要书面腔，不要花括号，不要字幕。",
    "story 是这一段的画面和故事：谁在哪、在做什么、这段在片子里干什么。不要写画面上的字。",
  ]
  if (seconds) {
    const budget = speechBudget(seconds)
    lines.push(
      `整段口播要在 ${budget.seconds} 秒里念完。`,
      `把所有段的 script 连起来数，标点、空格不算。总字数要落在 ${budget.low} 到 ${budget.high} 之间。按每秒大约 4 个字，念完大约 ${budget.seconds} 秒，上下不要差过 ${budget.slack} 秒。`,
      "各段可以有长有短，加起来必须落在这个范围。字少了会提前念完，字多了会念超时。",
      "每一段的 story 只写念这一段 script 时会看到的场面，篇幅跟着这句台词，不要写成还要再讲很久的情节。",
    )
  }
  if (shots.length) {
    lines.push(
      "素材里有好几种样子，也要写进这些段里，不要因为样子多就多写几段。",
      "各段连起来是一整段口播，围绕选中的素材讲。不要每段都从头介绍一遍，也不要换成别的商品。",
      "如果指定了片子类型，台词和画面故事都按那个类型来写，不要写成另一种片子。",
      "不要编造疗效、承诺和材料里没有的卖点。名称、说明和图片里看得到的，才可以讲。",
      "选中了几张图，就只根据这几张来写，不要假设还有别的图。",
      "某一段用到哪一张，这一段的 story 里就要写上 @名称。名称必须和给出的完全一致，不能改字。",
      "同一产品有多张时，每一张的名称都不同，名称里能看出它属于哪个产品。不要把几张都写成同一个 @。",
      "每一个选中的素材名称，至少要在某一段的 story 里出现一次 @名称。同一名称写一次就够。",
    )
  } else {
    lines.push(
      "这一次没有素材。不要在 story 里写 @，也不要假设有产品图。",
      "只按用户写下的想法来写：故事和要说的内容都从那段话里来。",
      "不要编造疗效和承诺。用户没写到的卖点不要加。",
    )
  }
  return lines.join("\n")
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
  const seconds = ideaSeconds(input)
  if (seconds) {
    const budget = speechBudget(seconds)
    lines.push("", `整段要在 ${budget.seconds} 秒里念完。所有 script 加起来大约 ${budget.low} 到 ${budget.high} 个字。画面故事跟着对应的台词，按这个时长来写。`)
  }
  const wish = ideaWish(input)
  if (wish) {
    lines.push("", `用户希望这一段这样讲：${wish}`)
    lines.push("话术和画面故事都按这段话来写，不要改成别的内容。")
  }
  if (shots.length) {
    lines.push("", `选中的素材共 ${shots.length} 张，按发出去的顺序：`)
    const noted = new Set()
    shots.forEach((shot, index) => {
      lines.push(`第 ${index + 1} 张：@${shot.label}`)
      if (shot.note && !noted.has(shot.label)) lines.push(`说明：${shot.note}`)
      noted.add(shot.label)
    })
    lines.push("", `按这几张图来写。segments 只能有 ${segments.length} 个，一个都不能多，一个都不能少。`)
  } else {
    lines.push("", "这次没有素材。不要在 story 里写 @，也不要假设有产品图。")
    lines.push(`segments 只能有 ${segments.length} 个，一个都不能多，一个都不能少。`)
  }
  return lines.join("\n")
}

function estimateIdea(input) {
  const segments = Array.isArray(input && input.segments) ? input.segments : []
  const images = ideaShots(input).length
  const inputTokens = textTokens(ideaInstruction(input)) + textTokens(ideaBrief(input)) + images * 1600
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
  const wish = ideaWish(input)
  if (!expected) throw new Error("还没有口播段。")
  if (!shots.length && !wish) throw new Error("先写上这一段想讲什么。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来写。")
  const pictures = shots.length ? selectedImages(dir, shots) : { images: [], notes: [] }
  if (pictures.images.length !== shots.length) throw new Error("有一张素材读不到。重新选一次再写。")
  const content = [{ type: "text", text: `${ideaBrief(input)}${pictures.notes.length ? `\n${pictures.notes.join("\n")}` : ""}` }]
  pictures.images.forEach((url) => content.push({ type: "image_url", image_url: { url } }))
  const mode = ideaKind(input)
  const ideaText = content[0].text
  return trackRemote({
    name: "AI 创意",
    model: PROMPT_MODEL,
    url: PROMPT_URL,
    note: `${mode ? `${mode.label}，` : ""}${ideaSeconds(input) ? `${ideaSeconds(input)} 秒，` : ""}${expected} 段口播，${shots.length} 张图`,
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
            { role: "system", content: ideaInstruction(input) },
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
