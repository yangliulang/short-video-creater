const fs = require("fs")
const path = require("path")
const { readSettings } = require("./settings-store")
const { resolveJob, presentImage, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { trackRemote } = require("./remote-log")
const { imageCharge } = require("./bill")

const SEEDREAM_URL = "https://ark.cn-beijing.volces.com/api/v3/images/generations"
const SEEDREAM_MODEL = "doubao-seedream-5-5-261028"
const CAST_PIXELS = {
  "1K": { "9:16": "864x1536", "16:9": "1536x864", "1:1": "1152x1152" },
  "1.5K": { "9:16": "1152x2048", "16:9": "2048x1152", "1:1": "1536x1536" },
  "2K": { "9:16": "1440x2560", "16:9": "2560x1440", "1:1": "1920x1920" },
}

function castTier(value) {
  return Object.prototype.hasOwnProperty.call(CAST_PIXELS, value) ? value : "2K"
}

function castRatio(value) {
  return value === "16:9" || value === "1:1" ? value : "9:16"
}

function castPixels(tier, ratio) {
  return CAST_PIXELS[castTier(tier)][castRatio(ratio)]
}

function castCount(value) {
  const count = Number(value)
  return count === 2 || count === 3 || count === 4 ? count : 1
}

function castPrompt(kind, name, note, gender, hasImage, ratio, tier) {
  const who = String(name || "").trim()
  const look = String(note || "").trim()
  const sex = gender === "男" || gender === "女" ? gender : ""
  const pixels = castPixels(tier, ratio).replace("x", "×")
  const frame = ratio === "16:9" ? `横版 16:9，${pixels}。` : ratio === "1:1" ? `正方形 1:1，${pixels}。` : `竖版 9:16，${pixels}。`
  if (!who && !look) throw new Error("先写上名称或样子，再来生成。")
  const parts = []
  if (kind === "place") {
    parts.push(`${frame}一个场景，干净构图。`)
    if (who) parts.push(`场景：${who}。`)
  } else if (kind === "product") {
    parts.push(`${frame}一件产品，干净背景。`)
    if (who) parts.push(`产品：${who}。`)
  } else {
    parts.push(`${frame}单人定妆，干净背景。`)
    if (who) parts.push(`人物：${who}。`)
    if (sex) parts.push(`性别：${sex}。`)
  }
  if (look) parts.push(look.endsWith("。") ? look : `${look}。`)
  if (hasImage && kind === "place") parts.push("按参考图里的这个地方来画，保持能认出是同一个地方。")
  if (hasImage && kind === "product") parts.push("按参考图里的这件产品来画，保持能认出是同一件。")
  if (hasImage && kind !== "place" && kind !== "product") parts.push("按参考图里的这个人来画，保持能认出是同一个人。")
  parts.push("不要文字，不要水印。")
  return parts.join("")
}

function dataUrlFromFile(file) {
  const bytes = fs.readFileSync(file)
  if (!bytes.length || bytes.length > 30 * 1024 * 1024) throw new Error("参考图太大了。换一张再生成。")
  const mime = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
  }[path.extname(file).slice(1).toLowerCase()]
  if (!mime) throw new Error("这张参考图的格式生图用不了。")
  return `data:${mime};base64,${bytes.toString("base64")}`
}

function referenceImage(dir, rel) {
  const file = fileInside(dir, rel)
  if (!file) return ""
  const bytes = fs.readFileSync(file)
  if (!bytes.length || bytes.length > 30 * 1024 * 1024) throw new Error("参考图太大了。换一张再生成。")
  const mime = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
  }[path.extname(file).slice(1).toLowerCase()]
  if (!mime) throw new Error("这张参考图的格式生图用不了。")
  return `data:${mime};base64,${bytes.toString("base64")}`
}

function arkFailure(status, body) {
  let code = ""
  let message = ""
  try {
    const error = JSON.parse(body).error || {}
    code = String(error.code || "")
    message = String(error.message || "")
  } catch { message = "" }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 429) return "生成太频繁了。过一会儿再试。"
  if (code === "ModelNotOpen" || /has not activated the model/i.test(message)) {
    return "生图模型还没开通。到方舟控制台打开 Seedream 5.5，再来生成。"
  }
  if (/size|resolution|pixel|dimension|aspect|width|height/i.test(`${code} ${message}`)) {
    return "这张图的尺寸模型不认。可以再试一次。"
  }
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "图没有生成。可以再试一次。"
}

async function generateOneImage(dir, key, input, index) {
  const kind = input && input.kind === "place" ? "place" : input && input.kind === "product" ? "product" : "person"
  const gender = kind === "person" && input && (input.gender === "男" || input.gender === "女") ? input.gender : ""
  const ratio = castRatio(input && input.ratio)
  const tier = castTier(input && input.tier)
  const size = castPixels(tier, ratio)
  const image = input && input.image ? referenceImage(dir, input.image) : ""
  const prompt = castPrompt(kind, input && input.name, input && input.note, gender, Boolean(image), ratio, tier)
  const request = {
    model: SEEDREAM_MODEL,
    prompt,
    size,
    output_format: "png",
    response_format: "url",
    watermark: false,
  }
  if (image) request.image = image
  const kindName = kind === "place" ? "生成场景" : kind === "product" ? "生成素材" : "生成人物"
  const reference = input && input.image ? presentImage(dir, input.image) : null
  return trackRemote({
    name: kindName,
    model: SEEDREAM_MODEL,
    url: SEEDREAM_URL,
    note: image ? `带了一张参考图 · ${tier} · ${size}` : `${tier} · ${size}`,
    sent: {
      prompt,
      kind: kind === "place" ? "场景" : kind === "product" ? "产品素材" : "人物",
      quality: size,
      images: reference ? [{ label: String(input.name || "参考图"), detail: "参考图", url: reference.url }] : [],
    },
  }, async (patch) => {
  let response
  try {
    response = await fetch(SEEDREAM_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(120000),
    })
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("生成超时了。可以再试一次。")
    }
    throw new Error("没有连上生图服务。检查一下网络后再试。")
  }
  const body = await response.text()
  patch({ status: response.status })
  if (!response.ok) throw new Error(arkFailure(response.status, body))
  let payload
  try { payload = JSON.parse(body) } catch { throw new Error("图没有生成。可以再试一次。") }
  const url = payload && Array.isArray(payload.data) && payload.data[0] && payload.data[0].url
  if (!url || !/^https:\/\//.test(url)) throw new Error("图没有生成。可以再试一次。")
  patch(imageCharge(Boolean(image)))
  let fileResponse
  try {
    fileResponse = await fetch(url, { signal: AbortSignal.timeout(60000) })
  } catch {
    throw new Error("图生成了，但没有存下来。可以再试一次。")
  }
  if (!fileResponse.ok) throw new Error("图生成了，但没有存下来。可以再试一次。")
  const bytes = Buffer.from(await fileResponse.arrayBuffer())
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("图生成了，但没有存下来。可以再试一次。")
  const refs = path.join(dir, "refs")
  fs.mkdirSync(refs, { recursive: true })
  const dest = path.join(refs, `${kind}-${Date.now().toString(36)}-${index}.png`)
  fs.writeFileSync(dest, bytes)
  patch({ detail: "图已保存" })
  const saved = presentImage(dir, path.relative(dir, dest))
  if (!saved) throw new Error("图生成了，但没有存下来。可以再试一次。")
  rememberCastImage(dir, input && input.id, saved.path)
  return saved
  })
}

function rememberCastImage(dir, cardId, rel) {
  const id = String(cardId || "").trim()
  const image = String(rel || "").trim()
  if (!id || !image) return
  const file = path.join(dir, "script.json")
  let draft
  try { draft = JSON.parse(fs.readFileSync(file, "utf8")) } catch { return }
  if (!draft || typeof draft !== "object") return
  for (const key of ["characters", "scenes", "products"]) {
    const list = Array.isArray(draft[key]) ? draft[key] : null
    if (!list) continue
    const item = list.find((entry) => entry && entry.id === id)
    if (!item) continue
    const images = (Array.isArray(item.images) ? item.images : []).filter((entry) => typeof entry === "string" && entry)
    if (!images.includes(image)) images.push(image)
    item.images = images.slice(0, 12)
    if (!item.image) item.image = image
    fs.writeFileSync(file, JSON.stringify(draft, null, 2))
    return
  }
}

async function generateCharacterImage(id, input) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const count = castCount(input && input.count)
  const images = []
  let failure = null
  for (let index = 0; index < count; index += 1) {
    try {
      images.push(await generateOneImage(dir, key, input, index))
    } catch (error) {
      failure = error
      break
    }
  }
  const ready = images.filter((image) => image && image.path && image.url)
  if (!ready.length) throw failure || new Error("图没有生成。可以再试一次。")
  const note = failure
    ? `已经接上 ${ready.length} 张。后面的没出来：${failure.message || "图没有生成。可以再试一次。"}`
    : ""
  return {
    images: ready,
    packed: JSON.stringify(ready.map((image) => ({ path: image.path, url: image.url }))),
    note,
  }
}

function stillReferenceFiles({ referenceFile, referenceFiles }) {
  const list = []
  const push = (file) => {
    const abs = String(file || "").trim()
    if (!abs || !fs.existsSync(abs)) return
    if (list.includes(abs)) return
    list.push(abs)
  }
  if (Array.isArray(referenceFiles)) referenceFiles.forEach(push)
  push(referenceFile)
  return list.slice(0, 10)
}

async function generateStill({ prompt, referenceFile, referenceFiles, dest, size, name, kind, detail, emptyError }) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const text = String(prompt || "").trim()
  if (!text) throw new Error(emptyError || "先写上这个角色的样子。")
  const refs = stillReferenceFiles({ referenceFile, referenceFiles })
  const request = {
    model: SEEDREAM_MODEL,
    prompt: text,
    size: size || "1440x1440",
    output_format: "png",
    response_format: "url",
    watermark: false,
  }
  if (refs.length === 1) request.image = dataUrlFromFile(refs[0])
  else if (refs.length > 1) request.image = refs.map((file) => dataUrlFromFile(file))
  refs.forEach((file) => allowSource(file))
  return trackRemote({
    name: name || "生成角色照片",
    model: SEEDREAM_MODEL,
    url: SEEDREAM_URL,
    note: refs.length > 1 ? `按 ${refs.length} 张参考图来画` : (refs.length ? "按已有的照片来画" : "没有参考图"),
    sent: {
      prompt: text,
      kind: kind || "固定角色",
      quality: request.size,
      images: refs.map((file, index) => ({
        label: refs.length > 1 ? `图${index + 1}` : "参考图",
        detail: "已有照片",
        url: frameUrl(file),
      })),
    },
  }, async (patch) => {
  let response
  try {
    response = await fetch(SEEDREAM_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(120000),
    })
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("生成超时了。可以再试一次。")
    }
    throw new Error("没有连上生图服务。检查一下网络后再试。")
  }
  const body = await response.text()
  patch({ status: response.status })
  if (!response.ok) throw new Error(arkFailure(response.status, body))
  let payload
  try { payload = JSON.parse(body) } catch { throw new Error("图没有生成。可以再试一次。") }
  const url = payload && Array.isArray(payload.data) && payload.data[0] && payload.data[0].url
  if (!url || !/^https:\/\//.test(url)) throw new Error("图没有生成。可以再试一次。")
  patch(imageCharge(refs.length > 0))
  let fileResponse
  try {
    fileResponse = await fetch(url, { signal: AbortSignal.timeout(60000) })
  } catch {
    throw new Error("图生成了，但没有存下来。可以再试一次。")
  }
  if (!fileResponse.ok) throw new Error("图生成了，但没有存下来。可以再试一次。")
  const bytes = Buffer.from(await fileResponse.arrayBuffer())
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("图生成了，但没有存下来。可以再试一次。")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, bytes)
  patch({ detail: detail || "角色照片已保存" })
  return dest
  })
}

module.exports = {
  generateCharacterImage,
  generateStill,
  dataUrlFromFile,
  castTier,
  castPixels,
  CAST_PIXELS,
}
