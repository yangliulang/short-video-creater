const { spawn } = require("child_process")
const fs = require("fs")
const path = require("path")
const { readSettings } = require("./settings-store")
const { arkModel, modelId } = require("./ark-models")
const { resolveJob, presentImage, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { trackRemote } = require("./remote-log")
const { imageCharge } = require("./bill")

const SEEDREAM_URL = "https://ark.cn-beijing.volces.com/api/v3/images/generations"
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
    return "这个生图模型还没开通。到方舟控制台开通后再生成。"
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
    model: arkModel("image"),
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
    model: arkModel("image"),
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

async function generateStill({ prompt, referenceFile, referenceFiles, dest, size, name, kind, detail, emptyError, model }) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const text = String(prompt || "").trim()
  if (!text) throw new Error(emptyError || "先写上这个角色的样子。")
  const refs = stillReferenceFiles({ referenceFile, referenceFiles })
  const chosen = modelId(model) || arkModel("image")
  const request = {
    model: chosen,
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
    model: chosen,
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

function readPixels(file) {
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
  } catch { /* 尺寸读不到时按竖版出图 */ }
  return null
}

function frameOutputSize(file) {
  const box = readPixels(file)
  if (!box || !box.width || !box.height) return CAST_PIXELS["1K"]["9:16"]
  const ratio = box.width / box.height
  if (ratio > 1.15) return CAST_PIXELS["1K"]["16:9"]
  if (ratio < 0.87) return CAST_PIXELS["1K"]["9:16"]
  return CAST_PIXELS["1K"]["1:1"]
}

function cleanPicturePrompt(kind, item) {
  const name = String(item && item.name || "").trim()
  const note = String(item && item.note || "").trim()
  const look = note ? (note.endsWith("。") ? note : `${note}。`) : ""
  if (kind === "place") {
    return [
      "按参考图改一张场景图。把画面里所有人物去掉，包括人脸、身体和手。",
      "保留原来的地点、陈设和光线，不要换成别的地方，不要新加人物。",
      name ? `场景：${name}。` : "",
      look,
      "不要文字，不要水印。",
    ].filter(Boolean).join("")
  }
  return [
    "按参考图改一张素材图。只留下这件物件，把人物、手和其他无关东西去掉。",
    "背景干净，物件要能认出是同一件，不要换成别的东西。",
    name ? `物件：${name}。` : "",
    look,
    "不要文字，不要水印。",
  ].filter(Boolean).join("")
}

function ffmpegBin() {
  return [
    "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].find((file) => fs.existsSync(file)) || ""
}

function runFfmpeg(args) {
  const bin = ffmpegBin()
  if (!bin) return Promise.reject(new Error("no-ffmpeg"))
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] })
    let err = ""
    child.stderr.on("data", (chunk) => { err += chunk })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(String(err || "").slice(-180) || "马赛克没有打上。"))
    })
  })
}

async function mosaicFile(src, dest, box) {
  const pixels = readPixels(src)
  if (!pixels || !box) throw new Error("没有脸的位置")
  const padX = box[2] * 0.35
  const padY = box[3] * 0.4
  let x = Math.round((box[0] - padX) * pixels.width)
  let y = Math.round((box[1] - padY) * pixels.height)
  let w = Math.round((box[2] + padX * 2) * pixels.width)
  let h = Math.round((box[3] + padY * 2) * pixels.height)
  x = Math.max(0, Math.min(pixels.width - 8, x))
  y = Math.max(0, Math.min(pixels.height - 8, y))
  w = Math.max(8, Math.min(pixels.width - x, w))
  h = Math.max(8, Math.min(pixels.height - y, h))
  const smallW = Math.max(2, Math.round(w / 22))
  const smallH = Math.max(2, Math.round(h / 22))
  const filter = `[0:v]split[base][tmp];[tmp]crop=${w}:${h}:${x}:${y},scale=${smallW}:${smallH},scale=${w}:${h}:flags=neighbor[pix];[base][pix]overlay=${x}:${y}`
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  await runFfmpeg(["-y", "-i", src, "-filter_complex", filter, "-frames:v", "1", "-q:v", "3", dest])
  if (!fs.existsSync(dest) || !fs.statSync(dest).size) throw new Error("马赛克没有打上。")
}

async function mosaicCharacterFaces(dir, cast, onStatus) {
  const say = onStatus || (() => {})
  const people = ((cast && cast.characters) || []).filter((item) => item && item.frame && fs.existsSync(item.frame))
  let missed = 0
  for (const [index, person] of people.entries()) {
    say({
      id: "story",
      label: "写故事和优缺点",
      model: true,
      ratio: 0.88,
      current: index + 1,
      total: people.length,
      detail: `正在把人脸打上马赛克。${index + 1}/${people.length}`,
    })
    const dest = path.join(dir, "refs", `person-${Date.now().toString(36)}-${index}.jpg`)
    try {
      await mosaicFile(person.frame, dest, person.box)
      person.frame = dest
    } catch {
      const drawn = dest.replace(/\.jpg$/, ".png")
      try {
        await generateStill({
          prompt: "按参考图保留这个人的身体、衣服和姿势。不要画出五官，整张脸用粗马赛克挡住，不要出现能认出的人脸。不要文字，不要水印。",
          referenceFile: person.frame,
          dest: drawn,
          size: frameOutputSize(person.frame),
          name: "人物马赛克",
          kind: "人物",
          detail: "人脸已挡住",
          emptyError: "没有要处理的人物。",
        })
        person.frame = drawn
      } catch {
        missed += 1
      }
    }
  }
  return { missed }
}

async function cleanCastPictures(dir, cast, onStatus) {
  const say = onStatus || (() => {})
  const jobs = []
  for (const item of (cast && cast.scenes) || []) {
    if (item && item.frame && fs.existsSync(item.frame)) jobs.push({ kind: "place", item })
  }
  for (const item of (cast && cast.products) || []) {
    if (item && item.frame && fs.existsSync(item.frame)) jobs.push({ kind: "product", item })
  }
  let missed = 0
  for (const [index, job] of jobs.entries()) {
    const label = job.kind === "place" ? "场景" : "素材"
    say({
      id: "story",
      label: "写故事和优缺点",
      model: true,
      ratio: 0.92 + (0.06 * index / Math.max(jobs.length, 1)),
      current: index + 1,
      total: jobs.length,
      detail: `正在去掉人物，生成${label}图。${index + 1}/${jobs.length}`,
    })
    const dest = path.join(dir, "refs", `${job.kind}-${Date.now().toString(36)}-${index}.png`)
    try {
      await generateStill({
        prompt: cleanPicturePrompt(job.kind, job.item),
        referenceFile: job.item.frame,
        dest,
        size: frameOutputSize(job.item.frame),
        name: job.kind === "place" ? "生成场景" : "生成素材",
        kind: job.kind === "place" ? "场景" : "产品素材",
        detail: "去掉人物的图已保存",
        emptyError: "没有要生成的画面。",
      })
      job.item.frame = dest
    } catch {
      missed += 1
    }
  }
  return { made: jobs.length - missed, missed }
}

module.exports = {
  generateCharacterImage,
  generateStill,
  cleanCastPictures,
  mosaicCharacterFaces,
  dataUrlFromFile,
  castTier,
  castPixels,
  CAST_PIXELS,
}
