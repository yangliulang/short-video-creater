const fs = require("fs")
const path = require("path")
const { readSettings } = require("./settings-store")
const { resolveJob, presentImage, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { trackRemote } = require("./remote-log")
const { imageCharge } = require("./bill")

const SEEDREAM_URL = "https://ark.cn-beijing.volces.com/api/v3/images/generations"
const SEEDREAM_MODEL = "doubao-seedream-5-5-261028"

function castPrompt(kind, name, note, gender, hasImage, ratio) {
  const who = String(name || "").trim()
  const look = String(note || "").trim()
  const sex = gender === "男" || gender === "女" ? gender : ""
  const frame = ratio === "16:9" ? "横版 16:9。" : "竖版 9:16。"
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
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "图没有生成。可以再试一次。"
}

async function generateCharacterImage(id, input) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const kind = input && input.kind === "place" ? "place" : input && input.kind === "product" ? "product" : "person"
  const gender = kind === "person" && input && (input.gender === "男" || input.gender === "女") ? input.gender : ""
  const ratio = input && input.ratio === "16:9" ? "16:9" : "9:16"
  const image = input && input.image ? referenceImage(dir, input.image) : ""
  const prompt = castPrompt(kind, input && input.name, input && input.note, gender, Boolean(image), ratio)
  const request = {
    model: SEEDREAM_MODEL,
    prompt,
    size: ratio === "16:9" ? "2560x1440" : "1440x2560",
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
    note: image ? "带了一张参考图" : "没有参考图",
    sent: {
      prompt,
      kind: kind === "place" ? "场景" : kind === "product" ? "产品素材" : "人物",
      quality: request.size,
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
  const dest = path.join(refs, `${kind}-${Date.now().toString(36)}.png`)
  fs.writeFileSync(dest, bytes)
  patch({ detail: "图已保存" })
  return presentImage(dir, path.relative(dir, dest))
  })
}

async function generateStill({ prompt, referenceFile, dest }) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const text = String(prompt || "").trim()
  if (!text) throw new Error("先写上这个角色的样子。")
  const request = {
    model: SEEDREAM_MODEL,
    prompt: text,
    size: "1440x1440",
    output_format: "png",
    response_format: "url",
    watermark: false,
  }
  if (referenceFile) request.image = dataUrlFromFile(referenceFile)
  if (referenceFile) allowSource(referenceFile)
  return trackRemote({
    name: "生成角色照片",
    model: SEEDREAM_MODEL,
    url: SEEDREAM_URL,
    note: referenceFile ? "按已有的正面来画" : "没有参考图",
    sent: {
      prompt: text,
      kind: "固定角色",
      quality: request.size,
      images: referenceFile ? [{ label: "参考图", detail: "已有照片", url: frameUrl(referenceFile) }] : [],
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
  patch(imageCharge(Boolean(referenceFile)))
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
  patch({ detail: "角色照片已保存" })
  return dest
  })
}

module.exports = { generateCharacterImage, generateStill, dataUrlFromFile }
