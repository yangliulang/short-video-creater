const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")
const { readSettings } = require("./settings-store")
const { arkModel, modelId } = require("./ark-models")
const { resolveJob, presentImage, fileInside, frameUrl, keepLibraryFile } = require("./files")
const { readTasks, beginFilmTask, updateFilmTask, filmTask, adoptFinishedFilms, pruneDeadSubmits, dropFilmTask, publishFinishedFilm, probeFilm, copyFilmRefs } = require("./film-tasks")
const { burnSubtitles, speechLines, makePlayable, resolveLook } = require("./burn-subs")
const { allowSource } = require("./protocol")
const { dataUrlFromFile } = require("./ark-images")
const { trackRemote } = require("./remote-log")

const FFMPEG = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg"
const FFPROBE = "/opt/homebrew/bin/ffprobe"

const TASK_URL = "https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks"
const FILM_LENGTHS = [5, 10, 15, 20, 25, 30]
const FILM_RESOLUTIONS = ["480p", "720p", "1080p", "4k"]
const FILM_FPS = 24
const YUAN_PER_MILLION = { "480p": 70, "720p": 70, "1080p": 77, "4k": 31 }

const PIXELS = {
  "480p": {
    "16:9": [854, 480],
    "4:3": [742, 556],
    "1:1": [640, 640],
    "3:4": [556, 742],
    "9:16": [480, 854],
    "21:9": [980, 420],
  },
  "720p": {
    "16:9": [1280, 720],
    "4:3": [1112, 834],
    "1:1": [960, 960],
    "3:4": [834, 1112],
    "9:16": [720, 1280],
    "21:9": [1470, 630],
  },
  "1080p": {
    "16:9": [1920, 1080],
    "4:3": [1664, 1248],
    "1:1": [1440, 1440],
    "3:4": [1248, 1664],
    "9:16": [1080, 1920],
    "21:9": [2206, 946],
  },
  "4k": {
    "16:9": [3840, 2160],
    "4:3": [3326, 2494],
    "1:1": [2880, 2880],
    "3:4": [2494, 3326],
    "9:16": [2160, 3840],
    "21:9": [4398, 1886],
  },
}

function filmRatio(value) {
  return Object.prototype.hasOwnProperty.call(PIXELS["720p"], value) ? value : "9:16"
}

function filmResolution(value) {
  return FILM_RESOLUTIONS.includes(value) ? value : "720p"
}

function filmSeconds(value) {
  const seconds = Number(value)
  return FILM_LENGTHS.includes(seconds) ? seconds : 15
}

function quoteFilm(ratio, seconds, resolution) {
  const [width, height] = PIXELS[resolution][ratio]
  const tokens = width * height * FILM_FPS * seconds / 1024
  const yuan = tokens * YUAN_PER_MILLION[resolution] / 1000000
  return {
    model: arkModel("video"),
    seconds,
    resolution,
    ratio,
    yuan,
    money: `${yuan.toFixed(2)} 元`,
  }
}

function estimateFilm(input) {
  const chosen = filmRatio(input && input.ratio)
  const seconds = filmSeconds(input && input.seconds)
  const resolution = filmResolution(input && input.resolution)
  return {
    ...quoteFilm(chosen, seconds, resolution),
    resolutions: FILM_RESOLUTIONS,
    choices: FILM_RESOLUTIONS.flatMap((item) => FILM_LENGTHS.map((length) => quoteFilm(chosen, length, item))),
  }
}

function filmRefs(input) {
  const refs = Array.isArray(input && input.refs) ? input.refs : null
  const list = refs
    ? refs.slice()
    : (Array.isArray(input && input.images) ? input.images : []).slice(0, 30)
      .map((rel) => ({ type: "job", path: String(rel || "") }))
  const voices = list.filter((ref) => ref && ref.type === "voice").slice(0, 10)
  const images = list.filter((ref) => !ref || ref.type !== "voice")
  const capped = images.length <= 10
    ? images
    : (() => {
      const assets = images.filter((ref) => ref && ref.type === "asset")
      const rest = images.filter((ref) => !ref || ref.type !== "asset")
      return [...assets, ...rest].slice(0, 10)
    })()
  return [...capped, ...voices]
}

function assetImageUrl(ref) {
  const id = String(ref && ref.id || "").trim()
  if (!/^asset-[a-z0-9-]+$/i.test(id)) throw new Error("角色的素材 ID 不对。")
  return `asset://${id}`
}

function sentFilmImage(dir, ref, index) {
  if (ref && ref.type === "asset") {
    return {
      label: String(ref.label || "出镜的人").trim(),
      detail: String(ref.detail || "").trim(),
      url: assetImageUrl(ref),
    }
  }
  if (ref && ref.type === "cast") throw new Error("固定角色要贴方舟的素材 ID。预览图不会发给视频模型。")
  const file = fileInside(dir, ref && ref.path) || ""
  if (file) allowSource(file)
  return {
    label: String(ref && ref.label || `图像${index + 1}`).trim(),
    detail: String(ref && ref.detail || "").trim(),
    url: file ? frameUrl(file) : "",
  }
}

function filmImage(dir, ref) {
  if (ref && ref.type === "asset") return assetImageUrl(ref)
  if (ref && ref.type === "cast") throw new Error("固定角色要贴方舟的素材 ID。预览图不会发给视频模型。")
  const rel = String(ref && ref.path || "")
  if (rel.startsWith("asset://") || /^asset-[a-z0-9-]+$/i.test(rel)) {
    throw new Error("产品图和场景图要按图片本身发送，不能用素材 ID。")
  }
  return referenceImage(dir, rel)
}

function filmAudio(ref) {
  const id = String(ref && ref.id || "").trim()
  if (!/^asset-[a-z0-9-]+$/i.test(id)) throw new Error("声音的素材 ID 不对。")
  return `asset://${id}`
}

function referenceImage(dir, rel) {
  const file = fileInside(dir, rel)
  if (!file) throw new Error("有一张参考图读不到。重新 @ 一次再生成。")
  const bytes = fs.readFileSync(file)
  if (!bytes.length || bytes.length > 30 * 1024 * 1024) throw new Error("参考图太大了。少 @ 几张再生成。")
  const mime = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
  }[path.extname(file).slice(1).toLowerCase()]
  if (!mime) throw new Error("有一张参考图的格式视频用不了。")
  return `data:${mime};base64,${bytes.toString("base64")}`
}

function filmErrorParts(body) {
  let code = ""
  let message = ""
  try {
    const error = JSON.parse(body).error || {}
    code = String(error.code || "").trim()
    message = String(error.message || "").trim()
  } catch {
    message = String(body || "").replace(/<[^>]+>/g, " ").trim()
  }
  message = message
    .replace(/request id[:：]?\s*\S+/ig, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600)
  return { code, message }
}

function filmFailure(status, body) {
  const { code, message } = filmErrorParts(body)
  const detail = [code && code !== message ? code : "", message].filter(Boolean).join("：")
  let lead = ""
  if (status === 401 || status === 403) lead = "这把 Key 没有通过。到设置里核对一下。"
  else if (status === 429) lead = "生成太频繁了。过一会儿再试。"
  else if (code === "ModelNotOpen" || /has not activated the model/i.test(message)) {
    lead = "这个视频模型还没开通。到方舟控制台开通后再生成。"
  } else if (/face|portrait|real.?person|真人|人脸|肖像/i.test(`${code} ${message}`)) {
    lead = "参考图里有真人脸，当前视频模型不接受。去掉人物图，只留场景和素材再试。"
  }
  if (lead && detail && !lead.includes(message)) return `${lead}\n${detail}`
  if (lead) return lead
  if (detail) return detail
  return "视频没有生成。可以再试一次。"
}

async function arkJson(url, key, options) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(options && options.headers),
      },
    })
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("生成超时了。可以再试一次。")
    }
    throw new Error("没有连上视频服务。检查一下网络后再试。")
  }
  const body = await response.text()
  if (!response.ok) throw new Error(filmFailure(response.status, body))
  try { return JSON.parse(body) } catch { throw new Error(filmFailure(response.status, body)) }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFilm(id, key, onStatus) {
  // 不设总超时：一直等到方舟返回成功，或明确失败/过期/取消。
  while (true) {
    let task
    try {
      task = await arkJson(`${TASK_URL}/${encodeURIComponent(id)}`, key, {
        method: "GET",
        signal: AbortSignal.timeout(60000),
      })
    } catch (error) {
      const message = String(error && error.message || "")
      if (/Key|开通|频繁/.test(message)) throw error
      if (typeof onStatus === "function") {
        onStatus({ phase: "running", label: "正在生成" })
      }
      await delay(8000)
      continue
    }
    const status = String(task && task.status || "")
    if (status === "succeeded") return task
    if (status === "failed" || status === "expired" || status === "cancelled") {
      const error = task && task.error
      const message = error && (error.message || error.code)
      throw new Error(message && /[\u4e00-\u9fff]/.test(String(message))
        ? String(message)
        : filmFailure(400, JSON.stringify({ error: error || {} })))
    }
    if (typeof onStatus === "function") {
      onStatus({
        phase: status || "running",
        label: status === "queued" ? "排队中" : "正在生成",
      })
    }
    await delay(8000)
  }
}

function jobMeta(dir) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
    return {
      name: String(record.name || "").trim(),
      source: String(record.source || "").trim(),
    }
  } catch {
    return { name: "", source: "" }
  }
}

function mediaUrl(file) {
  const resolved = path.resolve(String(file || ""))
  if (!file || !fs.existsSync(resolved)) return ""
  let stamp = 0
  try { stamp = Math.round(fs.statSync(resolved).mtimeMs) } catch { stamp = 0 }
  return `pianxi://frame/?path=${encodeURIComponent(resolved)}&v=${stamp}`
}

function openingStill(task) {
  if (mediaUrl(task && task.source)) return ""
  const dir = resolveJob(task && task.jobId)
  if (!dir) return ""
  const frames = path.join(dir, "frames")
  if (!fs.existsSync(frames)) return ""
  const files = fs.readdirSync(frames).filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
  files.sort((a, b) => a.localeCompare(b, "en"))
  return files.length ? mediaUrl(path.join(frames, files[0])) : ""
}

function previewOf(prompt) {
  const parts = String(prompt || "").split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
  const segments = parts.filter((part) => /^第\s*\d+\s*段/.test(part))
  return (segments.length ? segments : parts).slice(0, 2)
}

function presentTask(task) {
  const look = resolveLook(task)
  return {
    id: task.id,
    name: task.name,
    version: task.version,
    preview: previewOf(task.prompt),
    status: task.status,
    label: task.label,
    createdAt: task.createdAt,
    runningAt: task.runningAt || "",
    duration: task.duration,
    resolution: task.resolution || "720p",
    sourceUrl: mediaUrl(task.source),
    sourceStill: openingStill(task),
    plainUrl: mediaUrl(task.plain),
    videoUrl: mediaUrl(task.video),
    lines: Array.isArray(task.lines) && task.lines.length
      ? task.lines.map((line) => String(line || ""))
      : ((task.status === "review" || task.video) ? speechLines(task.prompt) : []),
    look: look.look,
    preset: look.preset,
    font: look.font.id,
    color: look.color.id,
    stroke: look.stroke.id,
    shadow: Boolean(look.shadow),
    depth: look.depth,
    size: look.size.id,
    jobId: String(task.jobId || ""),
    groupKey: String(task.source || task.jobId || task.id),
    phase: task.phase || (task.status === "succeeded" ? "shown" : "model"),
  }
}

const savingFilms = new Set()

async function downloadPlain(dir, id, videoUrl) {
  if (!videoUrl || !/^https:\/\//.test(videoUrl)) throw new Error("视频生成了，但没有拿到地址。")
  let response
  try {
    response = await fetch(videoUrl, { signal: AbortSignal.timeout(180000) })
  } catch {
    throw new Error("视频生成了，但没有存下来。可以再试一次。")
  }
  if (!response.ok) throw new Error("视频生成了，但没有存下来。可以再试一次。")
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes.length > 200 * 1024 * 1024) throw new Error("视频生成了，但没有存下来。可以再试一次。")
  const folder = path.join(dir, "subtitle-src")
  fs.mkdirSync(folder, { recursive: true })
  const dest = path.join(folder, `${id}.mp4`)
  fs.writeFileSync(dest, bytes)
  return makePlayable(dest)
}

async function storeFinishedFilm(task, videoUrl) {
  if (!task) return null
  if (savingFilms.has(task.id)) {
    while (savingFilms.has(task.id)) await delay(250)
    return filmTask(task.id)
  }
  savingFilms.add(task.id)
  try {
    const fresh = filmTask(task.id)
    if (!fresh || fresh.video) return fresh
    if (fresh.status === "review" && fresh.plain && fs.existsSync(fresh.plain)) return fresh
    const dir = resolveJob(fresh.jobId)
    if (!dir) throw new Error("找不到这次分析")
    let plain = fresh.plain && fs.existsSync(fresh.plain) ? fresh.plain : ""
    if (!plain) plain = await downloadPlain(dir, fresh.id, videoUrl)
    let record = {}
    try { record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8")) } catch { record = {} }
    if (record.free) keepLibraryFile(plain, ["自由创作", "视频"], path.basename(plain))
    return updateFilmTask(fresh.id, {
      plain,
      status: "review",
      phase: "review",
      label: "等你校对字幕",
    })
  } catch (error) {
    const current = filmTask(task.id)
    if (current && !current.video) {
      const subs = current.status === "subtitling" || current.phase === "subs"
      updateFilmTask(task.id, {
        status: "failed",
        phase: subs ? "subs" : "model",
        label: error && error.message ? error.message : "没有生成",
      })
    }
    throw error
  } finally {
    savingFilms.delete(task.id)
  }
}

function phasePatch(task, status, label) {
  const patch = { status, label }
  if (status === "running" && !(task && task.runningAt)) patch.runningAt = new Date().toISOString()
  return patch
}

function remoteFailure(task) {
  const error = task && task.error
  if (!error || (!error.message && !error.code)) return "没有生成"
  return filmFailure(400, JSON.stringify({ error }))
}

async function confirmSubtitles(id, input, onStatus) {
  const task = filmTask(id)
  if (!task || !task.plain || !fs.existsSync(task.plain)) throw new Error("原片还没有准备好。")
  if (savingFilms.has(task.id)) throw new Error("这条字幕正在合成。")
  const lines = (Array.isArray(input && input.lines) ? input.lines : [])
    .map((line) => String(line || "").trim())
    .filter(Boolean)
    .slice(0, 40)
  const withSubs = Boolean(String(input && input.look || "").trim())
  if (withSubs && !lines.length) throw new Error("先留下要印上去的字。")
  const look = withSubs ? resolveLook(input) : null
  const dir = resolveJob(task.jobId)
  if (!dir) throw new Error("找不到这次分析")
  savingFilms.add(task.id)
  updateFilmTask(task.id, {
    lines,
    look: look ? look.look : "",
    preset: look ? look.preset : "",
    font: look ? look.font.id : "",
    color: look ? look.color.id : "",
    stroke: look ? look.stroke.id : "",
    shadow: look ? Boolean(look.shadow) : false,
    depth: look ? look.depth : 4,
    size: look ? look.size.id : "",
    status: "subtitling",
    phase: "subs",
    label: withSubs ? "正在合成字幕" : "正在合成成片",
  })
  const report = (status) => {
    if (typeof onStatus === "function") onStatus({ id: task.id, ...status })
  }
  try {
    let record = {}
    try { record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8")) } catch { record = {} }
    const poster = Boolean(record.poster)
    const dest = poster
      ? require("./poster-board").posterMainVideoPath(dir)
      : path.join(dir, "films", `${task.id}.mp4`)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    report({ ratio: 0.04, label: "正在准备原片" })
    await burnSubtitles({
      source: task.plain,
      dest,
      lines,
      look: look ? look.look : "",
      preset: look ? look.preset : "",
      font: look ? look.font.id : "",
      color: look ? look.color.id : "",
      stroke: look ? look.stroke.id : "",
      shadow: look ? Boolean(look.shadow) : false,
      depth: look ? look.depth : 4,
      size: look ? look.size.id : "",
      credit: input && (input.credit === true || input.credit === "on"),
      onProgress: report,
    })
    if (poster) require("./poster-board").dropPosterFilmCopy(dir, task.video)
    else publishFinishedFilm(dest, task)
    const shape = probeFilm(dest)
    return presentTask(updateFilmTask(task.id, {
      status: "succeeded",
      phase: "done",
      label: "生成好了",
      video: dest,
      resolution: shape.resolution || task.resolution || "720p",
      duration: shape.duration || task.duration,
    }))
  } catch (error) {
    updateFilmTask(task.id, {
      status: "review",
      phase: "review",
      label: error && error.message ? error.message : "字幕没有印上。可以再试一次。",
    })
    throw error
  } finally {
    savingFilms.delete(task.id)
  }
}

async function refreshFilmTasks() {
  pruneDeadSubmits()
  adoptFinishedFilms()
  const key = readSettings().arkKey.trim()
  if (key) {
    for (const task of readTasks()) {
      if (!task.remoteId || task.video) continue
      if (task.status === "review") continue
      if (task.status === "subtitling") {
        if (!savingFilms.has(task.id)) {
          updateFilmTask(task.id, { status: "review", phase: "review", label: "等你校对字幕" })
        }
        continue
      }
      if (["failed", "expired", "cancelled"].includes(task.status)) continue
      try {
        const remote = await arkJson(`${TASK_URL}/${encodeURIComponent(task.remoteId)}`, key, {
          method: "GET",
          signal: AbortSignal.timeout(30000),
        })
        const status = String(remote && remote.status || "")
        if (status === "succeeded") {
          const url = remote && remote.content && remote.content.video_url
          if (url) await storeFinishedFilm(task, url)
          else updateFilmTask(task.id, { status: "failed", phase: "model", label: "视频生成了，但没有拿到地址。" })
        } else if (status === "failed" || status === "expired" || status === "cancelled") {
          updateFilmTask(task.id, { status, label: remoteFailure(remote) })
        } else if (status) {
          updateFilmTask(task.id, phasePatch(task, status, status === "queued" ? "排队中" : "正在生成"))
        }
      } catch { /* 这一轮问不到，列表仍显示上次的进度 */ }
    }
  }
  return readTasks().map(presentTask)
}

async function generateFilm(id, input, onStatus) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const prompt = String(input && input.prompt || "").trim()
  if (!prompt) throw new Error("提示词是空的。")
  const meta = jobMeta(dir)
  const ratio = filmRatio(input && input.ratio)
  const seconds = filmSeconds(input && input.duration)
  const resolution = filmResolution(input && input.resolution)
  const refs = filmRefs(input)
  const givenSeed = String(input && input.seedPath || "").trim()
  const seedPath = givenSeed || String((refs.find((ref) => ref && ref.type === "job" && ref.path && !String(ref.path).includes("refs/tail-")) || {}).path || "")
  const filmModel = modelId(input && input.model) || arkModel("video")
  const localId = beginFilmTask({
    jobId: id,
    name: String(input && input.name || "").trim() || meta.name,
    version: input && input.version,
    prompt,
    source: meta.source,
    duration: seconds,
    resolution,
    ratio,
    refs,
    seedPath,
    parentId: String(input && input.parentId || "").trim(),
  })
  try {
    const imageRefs = refs.filter((ref) => !ref || ref.type !== "voice")
    const voiceRefs = refs.filter((ref) => ref && ref.type === "voice")
    const images = imageRefs.map((ref) => filmImage(dir, ref))
    const audios = voiceRefs.map((ref) => filmAudio(ref))
    const sentImages = imageRefs.map((ref, index) => sentFilmImage(dir, ref, index))
    return await trackRemote({
      name: "生成视频",
      model: filmModel,
      url: TASK_URL,
      note: `${seconds} 秒 · ${resolution} · ${ratio} · ${images.length} 张参考图${audios.length ? ` · ${audios.length} 段声音` : ""}`,
      sent: {
        prompt,
        quality: resolution,
        images: sentImages,
      },
    }, async (patch) => {
    const content = [{ type: "text", text: prompt }]
    const pushReference = (url, ref) => {
      if (ref && ref.type === "asset") {
        if (!String(url).startsWith("asset://")) throw new Error("角色的素材 ID 不对。")
      } else if (String(url).startsWith("asset://")) {
        throw new Error("产品图和场景图要按图片本身发送，不能用素材 ID。")
      }
      content.push({ type: "image_url", image_url: { url }, role: "reference_image" })
    }
    images.forEach((url, index) => pushReference(url, imageRefs[index]))
    audios.forEach((url) => {
      content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" })
    })
    const request = {
      model: filmModel,
      content,
      resolution,
      ratio,
      duration: seconds,
      generate_audio: true,
      watermark: false,
      output_format: "mp4",
    }
    if (images.length || audios.length) request.omni_reference_task_type = "reference"
    const packed = JSON.stringify(request)
    if (packed.length > 60 * 1024 * 1024) throw new Error("参考图太大了。少 @ 几张再生成。")
    // 提交不设超时：多张参考图上传可能很久，一直等到方舟返回任务号。
    const created = await arkJson(TASK_URL, key, {
      method: "POST",
      body: packed,
    })
    const taskId = created && created.id
    if (!taskId) throw new Error("视频没有生成。可以再试一次。")
    updateFilmTask(localId, { remoteId: taskId, status: "queued", label: "排队中" })
    if (input && input.wait === false) {
      patch({ status: 200, detail: "已提交，在任务里生成", skipBill: true })
      return { id: localId, submitted: true }
    }
    const done = await waitFilm(taskId, key, (status) => {
      const phase = status.phase || "running"
      updateFilmTask(localId, phasePatch(filmTask(localId), phase, phase === "queued" ? "排队中" : "正在生成"))
      if (typeof onStatus === "function") {
        onStatus({
          phase,
          label: phase === "queued" ? "整段视频在排队。" : "正在生成整段视频。",
        })
      }
    })
    const savedTask = await storeFinishedFilm(filmTask(localId), done && done.content && done.content.video_url)
    if (savedTask && savedTask.status === "review") {
      const quote = quoteFilm(ratio, seconds, resolution)
      patch({
        status: 200,
        detail: "原片已保存，等你校对字幕",
        yuan: quote.yuan,
        basis: "按时长",
        billNote: `${seconds} 秒 · ${resolution}`,
        file: savedTask.plain,
      })
      return { id: localId, review: true }
    }
    if (!savedTask || !savedTask.video) throw new Error("视频生成了，但没有存下来。可以再试一次。")
    const quote = quoteFilm(ratio, seconds, resolution)
    patch({
      status: 200,
      detail: "成片已保存",
      yuan: quote.yuan,
      basis: "按时长",
      billNote: `${seconds} 秒 · ${resolution}`,
      file: savedTask.video,
    })
    return presentImage(dir, path.relative(dir, savedTask.video))
    })
  } catch (error) {
    const current = filmTask(localId)
    if (current && !current.video && !current.plain && !current.remoteId) {
      dropFilmTask(localId)
    } else if (current && !current.video && current.status !== "succeeded" && current.status !== "failed" && current.status !== "review") {
      updateFilmTask(localId, { status: "failed", phase: "model", label: error && error.message ? error.message : "没有生成" })
    }
    throw error
  }
}

async function downloadBoundFilm(dest, videoUrl) {
  if (!videoUrl || !/^https:\/\//.test(videoUrl)) throw new Error("视频生成了，但没有拿到地址。")
  let response
  try {
    response = await fetch(videoUrl, { signal: AbortSignal.timeout(180000) })
  } catch {
    throw new Error("视频生成了，但没有存下来。可以再试一次。")
  }
  if (!response.ok) throw new Error("视频生成了，但没有存下来。可以再试一次。")
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes.length > 200 * 1024 * 1024) throw new Error("视频生成了，但没有存下来。可以再试一次。")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, bytes)
  return makePlayable(dest)
}

async function generateBoundFilm({ prompt, referenceFile, referenceFiles, dest, seconds, resolution, ratio, name }) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const text = String(prompt || "").trim()
  if (!text) throw new Error("先写上想生成的宣传片。")
  const files = []
  const push = (file) => {
    const abs = path.resolve(String(file || ""))
    if (!abs || files.includes(abs) || !fs.existsSync(abs)) return
    files.push(abs)
  }
  if (Array.isArray(referenceFiles)) referenceFiles.forEach(push)
  push(referenceFile)
  const refs = files.slice(0, 10)
  if (!refs.length) throw new Error("这张产品图读不到。")
  refs.forEach((file) => allowSource(file))
  const images = refs.map((file) => dataUrlFromFile(file))
  const chosenSeconds = filmSeconds(seconds)
  const chosenResolution = filmResolution(resolution)
  const chosenRatio = filmRatio(ratio)
  return trackRemote({
    name: name || "产品宣传视频",
    model: arkModel("video"),
    url: TASK_URL,
    note: `${chosenSeconds} 秒 · ${chosenResolution} · ${chosenRatio} · ${refs.length} 张参考图`,
    sent: {
      prompt: text,
      quality: chosenResolution,
      images: refs.map((file, index) => ({
        label: refs.length > 1 ? `参考图${index + 1}` : "产品图",
        detail: "勾上的参考图",
        url: frameUrl(file),
      })),
    },
  }, async (patch) => {
    const request = {
      model: arkModel("video"),
      content: [
        { type: "text", text },
        ...images.map((url) => ({ type: "image_url", image_url: { url }, role: "reference_image" })),
      ],
      resolution: chosenResolution,
      ratio: chosenRatio,
      duration: chosenSeconds,
      generate_audio: false,
      watermark: false,
      output_format: "mp4",
      omni_reference_task_type: "reference",
    }
    const created = await arkJson(TASK_URL, key, {
      method: "POST",
      body: JSON.stringify(request),
    })
    const taskId = created && created.id
    if (!taskId) throw new Error("视频没有生成。可以再试一次。")
    const done = await waitFilm(taskId, key, (status) => {
      patch({ detail: status && status.label === "排队中" ? "宣传视频在排队" : "正在生成宣传视频" })
    })
    const saved = await downloadBoundFilm(dest, done && done.content && done.content.video_url)
    const quote = quoteFilm(chosenRatio, chosenSeconds, chosenResolution)
    patch({
      status: 200,
      detail: "宣传视频已保存",
      yuan: quote.yuan,
      basis: "按时长",
      billNote: `${chosenSeconds} 秒 · ${chosenResolution}`,
      file: saved,
    })
    return saved
  })
}

module.exports = { generateFilm, estimateFilm, refreshFilmTasks, confirmSubtitles, quoteFilm, generateBoundFilm }
