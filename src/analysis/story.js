const fs = require("fs")
const path = require("path")
const { arkModel } = require("../main/ark-models")
const { trackRemote } = require("../main/remote-log")
const { textCharge } = require("../main/bill")
const { frameUrl } = require("../main/files")
const { allowSource } = require("../main/protocol")

const STORY_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"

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
    "先把画面里的人单独归进 people。人物以外的地方和物件也要写下来，不要因为画面上有人就把地方和物件留空。",
    "人物 people：只有看清人脸，或是明显的人物正面，才可以放进来。后脑、头顶、侧过去看不清脸、脸被画面切掉、只露出手或身体，都不能算人物。同一个人只写一个称呼。放进来的每一项都必须带 \"face\": true，并带 \"box\": [左, 上, 宽, 高]。这四个数都是 0 到 1，左和上是这张脸左上角在画面里的位置，宽和高是脸占画面的比例，要把整张脸框住。没有这样的人就用空数组。",
    "场景 place：除去人物，写出这一帧所处的地方。name 写这个地方，note 写空间里有什么、光线和陈设。要写具体，比如蓝色隔尿垫上、厨房台面、街边摊位、蔬菜大棚。同一段只写一个最具体的地方。背景完全看不清时才用 null。",
    "素材 products：除去人物和地点，画面里还明显能认出的物件、货物、道具各写一项。name 写它是什么，note 写样子。最多 4 项。没有就用空数组。不要把人写成素材。",
    "story：两三句中文，把背景和画面写在一起。要写清是谁、在做什么，以及这句话在整条片子里起什么作用。必须写明这一帧的场景和用到的素材，名字与 place.name、products 里的 name 完全一致，并写成 @名字。例如：@男性 躺在 @蓝色隔尿垫上，用到 @透明手套。没有的就不要编。不要复述口播原文。",
    '格式：{"story":"","people":[{"name":"","note":"","face":true,"box":[0.4,0.1,0.2,0.25]}],"place":{"name":"","note":""},"products":[{"name":"","note":""}]}',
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
  return !name || /^(未知|没有|无|不清楚|不确定|看不出|未知人物|路人|背景|场景|地方|物品|东西|物体|物件|道具|产品|素材)$/.test(name)
}

function onePlace(value) {
  if (Array.isArray(value)) value = value.find((item) => item && typeof item === "object")
  return value && typeof value === "object" ? value : null
}

function listedThings(data) {
  const fromList = Array.isArray(data && data.products) ? data.products : []
  const single = data && data.product && typeof data.product === "object" && !Array.isArray(data.product) ? [data.product] : []
  return fromList.concat(single).filter((item) => item && typeof item === "object").slice(0, 4)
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
      place: onePlace(data && data.place),
      products: listedThings(data),
    }
  } catch {
    return { story: cleanStory(raw), people: [], place: null, products: [] }
  }
}

function faceBox(value) {
  const list = Array.isArray(value) ? value.slice(0, 4).map(Number) : []
  if (list.length < 4 || list.some((item) => !Number.isFinite(item))) return null
  let [x, y, w, h] = list
  if (x > 1 || y > 1 || w > 1 || h > 1) return null
  x = Math.min(0.98, Math.max(0, x))
  y = Math.min(0.98, Math.max(0, y))
  w = Math.min(1 - x, Math.max(0, w))
  h = Math.min(1 - y, Math.max(0, h))
  if (w < 0.02 || h < 0.02) return null
  return [x, y, w, h]
}

function remember(list, item, frame) {
  const name = cleanName(item && item.name)
  if (vagueName(name)) return
  const note = String(item && item.note || "").replace(/\s+/g, " ").trim().slice(0, 400)
  const box = faceBox(item && item.box)
  const found = list.find((entry) => entry.name === name)
  if (found) {
    if (!found.note && note) found.note = note
    if (!found.frame && frame) found.frame = frame
    if (!found.box && box) found.box = box
    return
  }
  list.push({ name, note, frame: frame || "", box })
}

function collectCast(readings) {
  const characters = []
  const scenes = []
  const products = []
  for (const reading of readings) {
    for (const person of reading.people || []) remember(characters, person, reading.frame)
    if (reading.place) remember(scenes, reading.place, reading.frame)
    for (const product of reading.products || []) remember(products, product, reading.frame)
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
    model: arkModel("language", "doubao-seed-2-0-pro-260215"),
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
        model: arkModel("language", "doubao-seed-2-0-pro-260215"),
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
    detail: `接下来会调用模型，看 ${calls} 段画面里的人物、场景、素材和故事，并汇总优缺点。预计约 ${money}。`,
    breakdown: `按语言模型在线价估算：输入 ${INPUT_YUAN_PER_MILLION} 元/百万 token，输出 ${OUTPUT_YUAN_PER_MILLION} 元/百万 token。${sample}输出按每次约 ${OUTPUT_TOKENS_EACH} token 估算，看完后再汇总一次优缺点。实际以账单为准。`,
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
      model: arkModel("language", "doubao-seed-2-0-pro-260215"),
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
          model: arkModel("language", "doubao-seed-2-0-pro-260215"),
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
      label: "写故事和优缺点",
      model: true,
      ratio: lines.length ? index / lines.length : 0,
      current: index + 1,
      total: lines.length,
      detail: "正在调用模型，看这一帧里的人物、场景和素材。",
    })
    let reading = { story: "", people: [], place: null, products: [] }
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
      label: "写故事和优缺点",
      model: true,
      ratio: null,
      keep: true,
      detail: failure,
    })
  }
  return { lines: next, cast: collectCast(readings), shots: shotNotes(readings), error: failure }
}

function shotNotes(readings) {
  return (readings || []).map((reading, index) => {
    const placeName = cleanName(reading && reading.place && reading.place.name)
    const place = placeName && !vagueName(placeName) ? placeName : ""
    const placeNote = String(reading && reading.place && reading.place.note || "").replace(/\s+/g, " ").trim().slice(0, 80)
    const products = (reading && reading.products || []).map((item) => {
      const name = cleanName(item && item.name)
      return name && !vagueName(name) ? name : ""
    }).filter(Boolean)
    const people = (reading && reading.people || []).map((item) => {
      const name = cleanName(item && item.name)
      return name && !vagueName(name) ? name : ""
    }).filter(Boolean)
    return {
      index: index + 1,
      frame: reading && reading.frame || "",
      place,
      placeNote,
      products,
      people,
    }
  })
}

function groupPrompt(shots) {
  const lines = shots.map((shot) => {
    const place = shot.place ? `场景：${shot.place}${shot.placeNote ? `（${shot.placeNote}）` : ""}` : "场景：没有"
    const goods = shot.products.length ? `素材：${shot.products.join("、")}` : "素材：没有"
    return `${shot.index}. ${place}。${goods}。`
  })
  return [
    "下面是同一条片子里，每一帧已经分析出的场景和素材。序号就是帧号。",
    "把同一个地方收成一组，把同一件物件收成一组。名字略有差别，但明显是同一个地方或同一件东西的，要并在一起。",
    "每一组用 frames 列出全部帧号，再用 pick 选一帧最能代表这一组的。不要把不同的地方并成一组。没有场景的帧不要放进 scenes。",
    '只输出 JSON：{"scenes":[{"name":"","note":"","frames":[1],"pick":1}],"products":[{"name":"","note":"","frames":[1],"pick":1}]}',
    lines.join("\n"),
  ].join("\n")
}

function parseGroups(text) {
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
      scenes: Array.isArray(data && data.scenes) ? data.scenes : [],
      products: Array.isArray(data && data.products) ? data.products : [],
    }
  } catch {
    return { scenes: [], products: [] }
  }
}

function groupedCards(shots, groups, kind) {
  const byIndex = new Map(shots.map((shot) => [shot.index, shot]))
  const cards = []
  const names = new Set()
  for (const item of groups || []) {
    const listed = (Array.isArray(item && item.frames) ? item.frames : []).map((value) => Number(value)).filter((value) => byIndex.has(value))
    const pick = Number(item && item.pick)
    const chosen = byIndex.has(pick) ? pick : listed[0]
    const shot = byIndex.get(chosen)
    if (!shot || !shot.frame) continue
    const fallback = kind === "place" ? shot.place : (shot.products[0] || "")
    const name = cleanName(item && item.name) || fallback
    if (!name || vagueName(name) || names.has(name)) continue
    const note = String(item && item.note || "").replace(/\s+/g, " ").trim().slice(0, 400) || (kind === "place" ? shot.placeNote : "")
    names.add(name)
    cards.push({ name, note, frame: shot.frame })
    if (cards.length >= 24) break
  }
  return cards
}

function shotLinks(shots) {
  const sceneByIndex = new Map()
  const productsByIndex = new Map()
  const peopleByIndex = new Map()
  for (const shot of shots || []) {
    if (!shot) continue
    if (shot.place) sceneByIndex.set(shot.index, shot.place)
    if (shot.products && shot.products.length) productsByIndex.set(shot.index, shot.products.slice())
    if (shot.people && shot.people.length) peopleByIndex.set(shot.index, shot.people.slice())
  }
  return { sceneByIndex, productsByIndex, peopleByIndex }
}

function applyGroupLinks(links, shots, groups, kind) {
  const known = new Set((shots || []).map((shot) => shot.index))
  for (const item of groups || []) {
    const name = cleanName(item && item.name)
    if (!name || vagueName(name)) continue
    const frames = (Array.isArray(item && item.frames) ? item.frames : []).map((value) => Number(value)).filter((value) => known.has(value))
    const pick = Number(item && item.pick)
    const indexes = frames.length ? frames : (known.has(pick) ? [pick] : [])
    for (const index of indexes) {
      if (kind === "place") {
        links.sceneByIndex.set(index, name)
        continue
      }
      const list = links.productsByIndex.get(index) || []
      links.productsByIndex.set(index, list.includes(name) ? list : list.concat(name))
    }
  }
  if (kind === "place") return
  const named = new Map()
  for (const item of groups || []) {
    const name = cleanName(item && item.name)
    if (!name || vagueName(name)) continue
    const frames = (Array.isArray(item && item.frames) ? item.frames : []).map((value) => Number(value)).filter((value) => known.has(value))
    const pick = Number(item && item.pick)
    const indexes = frames.length ? frames : (known.has(pick) ? [pick] : [])
    for (const index of indexes) {
      const list = named.get(index) || []
      if (!list.includes(name)) list.push(name)
      named.set(index, list)
    }
  }
  for (const [index, list] of named) links.productsByIndex.set(index, list)
}

function mentionStory(story, scene, products, people) {
  let text = String(story || "").trim()
  const missing = (name) => name && !text.includes(`@${name}`)
  const parts = []
  if (missing(scene)) parts.push(`这一段的场景是 @${scene}`)
  const goods = (products || []).filter(missing)
  if (goods.length) parts.push(`用到的素材是 ${goods.map((name) => `@${name}`).join("、")}`)
  const faces = (people || []).filter(missing)
  if (faces.length) parts.push(`出镜的是 ${faces.map((name) => `@${name}`).join("、")}`)
  if (!parts.length) return text.slice(0, 700)
  if (text && !/[。！？]$/.test(text)) text += "。"
  return `${text}${parts.join("，")}。`.slice(0, 700)
}

function bindStories(lines, links) {
  const sceneByIndex = links && links.sceneByIndex || new Map()
  const productsByIndex = links && links.productsByIndex || new Map()
  const peopleByIndex = links && links.peopleByIndex || new Map()
  return (lines || []).map((line, index) => ({
    ...line,
    story: mentionStory(line && line.story, sceneByIndex.get(index + 1) || "", productsByIndex.get(index + 1) || [], peopleByIndex.get(index + 1) || []),
  }))
}

async function groupShots(shots, cast, arkKey) {
  const fallback = cast && typeof cast === "object" ? cast : emptyCast()
  const all = Array.isArray(shots) ? shots : []
  const listed = all.filter((shot) => shot && shot.frame && (shot.place || (shot.products || []).length))
  const links = shotLinks(all)
  const key = String(arkKey || "").trim()
  if (!key || listed.length < 2) return { cast: fallback, links }
  const prompt = groupPrompt(listed)
  try {
    const grouped = await trackRemote({
      name: "归并场景",
      model: arkModel("language", "doubao-seed-2-0-pro-260215"),
      url: STORY_URL,
      note: `${listed.length} 张已分析的画面`,
      sent: { prompt },
    }, async (patch) => {
      const response = await fetch(STORY_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: arkModel("language", "doubao-seed-2-0-pro-260215"),
          thinking: { type: "disabled" },
          max_tokens: 800,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(60000),
      })
      patch({ status: response.status })
      const body = await response.text()
      if (!response.ok) throw new Error(arkFailure(response.status, body))
      let payload
      try { payload = JSON.parse(body) } catch { throw new Error("场景没有归并起来。") }
      const text = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
      const spent = textCharge(payload && payload.usage)
      if (spent) patch(spent)
      const groups = parseGroups(text)
      patch({ detail: `场景 ${groups.scenes.length} 组，素材 ${groups.products.length} 组` })
      return groups
    })
    const scenes = groupedCards(listed, grouped.scenes, "place")
    const products = groupedCards(listed, grouped.products, "product")
    applyGroupLinks(links, listed, grouped.scenes, "place")
    applyGroupLinks(links, listed, grouped.products, "product")
    return {
      cast: {
        characters: fallback.characters || [],
        scenes: scenes.length ? scenes : (fallback.scenes || []),
        products: products.length ? products : (fallback.products || []),
      },
      links,
    }
  } catch {
    return { cast: fallback, links }
  }
}

module.exports = { applyStories, writeStories, parseReading, collectCast, estimateStoryCost, writeReview, groupShots, bindStories }
