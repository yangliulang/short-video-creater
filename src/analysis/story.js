const fs = require("fs")
const path = require("path")
const { trackRemote } = require("../main/remote-log")
const { textCharge } = require("../main/bill")
const { frameUrl } = require("../main/files")
const { allowSource } = require("../main/protocol")

const STORY_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const STORY_MODEL = "doubao-seed-2-0-pro-260215"

function applyStories(lines, stories) {
  const saved = Array.isArray(stories) ? stories : []
  return (lines || []).map((line) => {
    const hit = saved.find((item) => Math.abs(Number(item.start) - Number(line.start)) < 0.08)
    const story = String((hit && hit.story) || line.story || "").trim()
    return { ...line, story }
  })
}

function storyPrompt(line) {
  return [
    "你在看一条口播片子的这一小段画面。只根据这张图和听到的口播，输出一个 JSON 对象，不要其他文字。",
    "先按下面三条归类，再写 story。一条可以同时成立，但每条都不满足时，对应字段必须空着。",
    "人物 people：只有看清人脸，或是明显的人物正面，才可以放进来。后脑、头顶、侧过去看不清脸、脸被画面切掉，都不能算人物。画面主体是产品时，即使边上有手或身体，people 也必须是空数组。同一个人只写一个称呼。放进来的每一项都必须带 \"face\": true。",
    "素材 product：只有产品本身很明显时才填，比如特写、成把、成堆、拿在眼前的货物。name 写产品名，note 写样子。看不出是什么产品就用 null，不要把人和地写成产品。",
    "场景 place：只有看得出特定地方才填，比如蔬菜地、蔬菜大棚、田埂、棚外。name 写这个地方，note 写空间里有什么。只是户外、室内、看不出具体地方，就用 null。同一段只写一个最具体的地方。",
    "story：两三句中文，把背景和画面写在一起。要写清画面上是谁、在做什么、在什么地方，以及这句话在整条片子里起什么作用。不要复述口播原文。",
    '格式：{"story":"","people":[{"name":"","note":"","face":true}],"place":null,"product":null}',
    `这一段听到的口播：${line.text || "没有"}`,
  ].join("\n")
}

function dataUrl(file) {
  const ext = path.extname(file).toLowerCase()
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg"
  return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`
}

function cleanStory(text) {
  return String(text || "")
    .replace(/^背景故事[:：]\s*/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500)
}

function cleanName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 40)
}

function clearFace(person) {
  return !!(person && (person.face === true || person.face === "true"))
}

function vagueName(name) {
  return !name || /^(未知|没有|无|不清楚|不确定|看不出|未知人物|路人|背景)$/.test(name)
}

function arkFailure(status, body) {
  let message = ""
  try { message = JSON.parse(body).error.message || "" } catch { message = "" }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 404 || /has not activated/i.test(message)) return "这个画面模型还没开通。到方舟控制台开通后再分析。"
  if (status === 429) return "画面分析太频繁了。过一会儿再试。"
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "画面故事没有写下来。"
}

function parseReading(text) {
  let raw = String(text || "").trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim()
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1)
  try {
    const data = JSON.parse(raw)
    return {
      story: cleanStory(data && data.story),
      people: Array.isArray(data && data.people) ? data.people.filter(clearFace) : [],
      place: data && data.place && typeof data.place === "object" ? data.place : null,
      product: data && data.product && typeof data.product === "object" ? data.product : null,
    }
  } catch {
    return { story: cleanStory(raw), people: [], place: null, product: null }
  }
}

function remember(list, item, frame) {
  const name = cleanName(item && item.name)
  if (vagueName(name)) return
  const note = String(item && item.note || "").replace(/\s+/g, " ").trim().slice(0, 400)
  const found = list.find((entry) => entry.name === name)
  if (found) {
    if (!found.note && note) found.note = note
    if (!found.frame && frame) found.frame = frame
    return
  }
  list.push({ name, note, frame: frame || "" })
}

function collectCast(readings) {
  const characters = []
  const scenes = []
  const products = []
  for (const reading of readings) {
    for (const person of reading.people || []) remember(characters, person, reading.frame)
    if (reading.place) remember(scenes, reading.place, reading.frame)
    if (reading.product) remember(products, reading.product, reading.frame)
  }
  return { characters, scenes, products }
}

async function storyForLine(line, key) {
  const content = [{ type: "text", text: storyPrompt(line) }]
  if (line.framePath && fs.existsSync(line.framePath)) {
    content.push({
      type: "image_url",
      image_url: { url: dataUrl(line.framePath), detail: "low" },
    })
  }
  const heard = String(line.text || "").trim().slice(0, 24)
  const frame = line.framePath && fs.existsSync(line.framePath) ? line.framePath : ""
  if (frame) allowSource(frame)
  return trackRemote({
    name: "画面故事",
    model: STORY_MODEL,
    url: STORY_URL,
    note: heard ? `口播：${heard}` : "这一段没有口播",
    sent: {
      prompt: storyPrompt(line),
      images: frame ? [{ label: "这一段画面", detail: "", url: frameUrl(frame) }] : [],
    },
  }, async (patch) => {
    const response = await fetch(STORY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: STORY_MODEL,
        thinking: { type: "disabled" },
        max_tokens: 800,
        messages: [{ role: "user", content }],
      }),
      signal: AbortSignal.timeout(60000),
    })
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error(arkFailure(response.status, body))
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("画面故事没有写下来。") }
    const text = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
    const spent = textCharge(payload && payload.usage)
    if (spent) patch(spent)
    const reading = parseReading(text)
    patch({ detail: reading.story ? "这一段的画面写好了" : "这一段没有写出画面" })
    return reading
  })
}

function emptyCast() {
  return { characters: [], scenes: [], products: [] }
}

const INPUT_YUAN_PER_MILLION = 3.2
const OUTPUT_YUAN_PER_MILLION = 16
const OUTPUT_TOKENS_EACH = 400

function imageSize(file) {
  try {
    const buf = fs.readFileSync(file)
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
    }
    let index = 2
    while (index < buf.length - 8) {
      if (buf[index] !== 0xff) break
      const marker = buf[index + 1]
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return { height: buf.readUInt16BE(index + 5), width: buf.readUInt16BE(index + 7) }
      }
      index += 2 + buf.readUInt16BE(index + 2)
    }
  } catch { /* 尺寸读不到时按单张上限估算 */ }
  return null
}

function imageTokens(width, height) {
  let pixels = Math.max(1, Number(width) * Number(height))
  if (pixels > 2257920) pixels = 2257920
  if (pixels < 1764) pixels = 1764
  return Math.min(1280, Math.max(1, Math.ceil(pixels / 1764)))
}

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

function estimateStoryCost(lines) {
  const list = Array.isArray(lines) ? lines : []
  let inputTokens = 0
  let sample = ""
  for (const line of list) {
    const size = line && line.framePath ? imageSize(line.framePath) : null
    const tokens = size ? imageTokens(size.width, size.height) : 1280
    if (size && !sample) sample = `画面 ${size.width}×${size.height}，单张约 ${tokens} token。`
    inputTokens += tokens + textTokens(storyPrompt(line || {}))
  }
  const calls = list.length
  const outputTokens = calls * OUTPUT_TOKENS_EACH
  const reviewIn = 800 + list.reduce((sum, line) => sum + textTokens(line && line.text), 0)
  const reviewOut = 500
  const yuan = ((inputTokens + reviewIn) * INPUT_YUAN_PER_MILLION + (outputTokens + reviewOut) * OUTPUT_YUAN_PER_MILLION) / 1000000
  const money = formatYuan(yuan)
  return {
    calls,
    yuan,
    money,
    inputTokens,
    outputTokens,
    detail: `接下来会调用模型，看 ${calls} 段画面里的人物、场景和故事，并汇总优缺点。预计约 ${money}。`,
    breakdown: `按 doubao-seed-2-0-pro 在线价估算：输入 ${INPUT_YUAN_PER_MILLION} 元/百万 token，输出 ${OUTPUT_YUAN_PER_MILLION} 元/百万 token。${sample}输出按每次约 ${OUTPUT_TOKENS_EACH} token 估算，看完后再汇总一次优缺点。实际以账单为准。`,
  }
}

function reviewClock(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function emptyReview() {
  return { strengths: [], weaknesses: [] }
}

function cleanPoints(list) {
  return (Array.isArray(list) ? list : [])
    .map((item) => String(item || "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 5)
}

function parseReview(text) {
  let raw = String(text || "").trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim()
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1)
  try {
    const data = JSON.parse(raw)
    return { strengths: cleanPoints(data && data.strengths), weaknesses: cleanPoints(data && data.weaknesses) }
  } catch {
    return emptyReview()
  }
}

async function writeReview(lines, arkKey) {
  const key = String(arkKey || "").trim()
  const spoken = (lines || []).filter((line) => String((line && (line.text || line.story)) || "").trim())
  if (!key || !spoken.length) return emptyReview()
  const brief = spoken.map((line) => `${reviewClock(line.start)}–${reviewClock(line.end)}\n口播：${line.text || "没有"}\n画面：${line.story || "没有"}`).join("\n\n")
  const prompt = [
    "你在看一条已经拆好的口播成片。只根据下面的口播和画面，输出一个 JSON 对象，不要其他文字。",
    "strengths：3 到 5 条优点。每条一句中文，说哪里讲得清楚、节奏或画面为什么有用。",
    "weaknesses：3 到 5 条缺点。每条一句中文，说哪里含糊、重复、或经不起看。不要编造下面没写到的数字和案例。",
    '{"strengths":[""],"weaknesses":[""]}',
    brief,
  ].join("\n")
  try {
    return await trackRemote({
      name: "优缺点汇总",
      model: STORY_MODEL,
      url: STORY_URL,
      note: `${spoken.length} 段口播`,
      sent: { prompt },
    }, async (patch) => {
      const response = await fetch(STORY_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: STORY_MODEL,
          thinking: { type: "disabled" },
          max_tokens: 700,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(60000),
      })
      patch({ status: response.status })
      const body = await response.text()
      if (!response.ok) throw new Error(arkFailure(response.status, body))
      let payload
      try { payload = JSON.parse(body) } catch { throw new Error("优缺点没有写下来。") }
      const text = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
      const spent = textCharge(payload && payload.usage)
      if (spent) patch(spent)
      const review = parseReview(text)
      patch({ detail: review.strengths.length || review.weaknesses.length ? "优缺点已写好" : "没有解析出优缺点" })
      return review
    })
  } catch {
    return emptyReview()
  }
}

async function writeStories(lines, arkKey, onStatus) {
  const key = String(arkKey || "").trim()
  if (!key || !lines.length) return { lines, cast: emptyCast() }
  const say = onStatus || (() => {})
  const next = []
  const readings = []
  let failure = ""
  for (const [index, line] of lines.entries()) {
    say({
      id: "story",
      label: "看人物、场景和故事",
      model: true,
      ratio: lines.length ? index / lines.length : 0,
      current: index + 1,
      total: lines.length,
      detail: "正在调用模型，看这一帧里的人物、场景和故事。",
    })
    let reading = { story: "", people: [], place: null, product: null }
    try {
      reading = await storyForLine(line, key)
    } catch (error) {
      failure = failure || (error && error.message) || "画面故事没有写下来。"
    }
    readings.push({ ...reading, frame: line.framePath || "" })
    next.push({ ...line, story: reading.story || "" })
  }
  if (failure && !next.some((line) => String(line.story || "").trim())) {
    say({
      id: "story",
      label: "看人物、场景和故事",
      model: true,
      ratio: null,
      keep: true,
      detail: failure,
    })
  }
  return { lines: next, cast: collectCast(readings), error: failure }
}

module.exports = { applyStories, writeStories, parseReading, collectCast, estimateStoryCost, writeReview }
