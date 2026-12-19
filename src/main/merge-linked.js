const fs = require("fs")
const path = require("path")
const { resolveJob, libraryRoot } = require("./files")
const { readTasks } = require("./film-tasks")
const { posterPackDir } = require("./poster-board")

function safeName(value) {
  const cleaned = String(value || "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  return cleaned || "关联素材"
}

function emptyDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
  for (const name of fs.readdirSync(dir)) {
    fs.rmSync(path.join(dir, name), { recursive: true, force: true })
  }
}

function copyFileNamed(source, destDir, label, index) {
  if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) return ""
  const ext = path.extname(source) || ".png"
  const base = safeName(label || path.basename(source, ext))
  const name = `${String(index + 1).padStart(2, "0")}-${base}${ext}`
  const dest = path.join(destDir, name)
  fs.copyFileSync(source, dest)
  return dest
}

function copyFolderFiles(sourceDir, destDir) {
  if (!sourceDir || !fs.existsSync(sourceDir)) return 0
  fs.mkdirSync(destDir, { recursive: true })
  const files = fs.readdirSync(sourceDir)
    .filter((name) => name && !name.startsWith("."))
    .map((name) => path.join(sourceDir, name))
    .filter((file) => {
      try { return fs.statSync(file).isFile() } catch { return false }
    })
    .sort((left, right) => path.basename(left).localeCompare(path.basename(right), "zh"))
  files.forEach((file, index) => {
    const label = path.basename(file, path.extname(file)).replace(/^\d+-/, "")
    copyFileNamed(file, destDir, label, index)
  })
  return files.length
}

function jobTitle(dir, fallback) {
  if (!dir) return safeName(fallback)
  try {
    const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
    return safeName(record.name || fallback)
  } catch {
    return safeName(fallback)
  }
}

function matchFilmTasks(filmKey) {
  const key = String(filmKey || "")
  return readTasks().filter((task) => {
    const id = String(task && task.jobId || "")
    const group = String(task && (task.groupKey || task.source || task.jobId || task.id) || "")
    return id === key || group === key || group.includes(`/${key}/`)
  })
}

function collectFilmVideos(filmKey) {
  const key = String(filmKey || "")
  const found = []
  const seen = new Set()
  const push = (file, label) => {
    const abs = path.resolve(String(file || ""))
    if (!abs || seen.has(abs) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return
    seen.add(abs)
    found.push({ file: abs, label: safeName(label || path.basename(abs, path.extname(abs))) })
  }
  for (const task of matchFilmTasks(key)) {
    if (task.video) push(task.video, task.version || task.name || "成片")
    else if (task.plain) push(task.plain, `${task.version || "原片"}-无字幕`)
  }
  const jobDir = resolveJob(key)
  if (jobDir) {
    const films = path.join(jobDir, "films")
    if (fs.existsSync(films)) {
      for (const name of fs.readdirSync(films)) {
        if (!name.toLowerCase().endsWith(".mp4")) continue
        const task = matchFilmTasks(key).find((item) => item.video && path.basename(item.video) === name)
        push(path.join(films, name), task && task.version || path.basename(name, ".mp4"))
      }
    }
  }
  return found
}

function copyPosterFrames(posterDir, mainDir, packDir) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(posterDir, "result.json"), "utf8"))
    const frames = Array.isArray(record.frames) ? record.frames : []
    let count = 0
    frames.forEach((frame, index) => {
      let file = frame && frame.path ? path.resolve(String(frame.path)) : ""
      if (file && !fs.existsSync(file) && packDir) {
        const fallback = path.join(packDir, "主图", path.basename(file))
        if (fs.existsSync(fallback)) file = fallback
      }
      if (!file || !fs.existsSync(file)) return
      if (copyFileNamed(file, mainDir, frame.label || `封面${index + 1}`, count)) count += 1
    })
    return count
  } catch {
    return 0
  }
}

function linkedMergeDir(film, poster) {
  const filmKey = String(film || "").trim()
  const posterId = String(poster || "").trim()
  if (!filmKey || !posterId) return ""
  const posterDir = resolveJob(posterId)
  if (!posterDir) return ""
  const title = jobTitle(posterDir, jobTitle(resolveJob(filmKey), "关联素材"))
  return path.join(libraryRoot(), "关联素材", title)
}

function mergeLinkedPair(film, poster) {
  const filmKey = String(film || "").trim()
  const posterId = String(poster || "").trim()
  if (!filmKey || !posterId) throw new Error("先关联好短视频和商品图。")
  const posterDir = resolveJob(posterId)
  if (!posterDir) throw new Error("找不到商品图项目。")
  const pack = posterPackDir(posterId)
  const title = jobTitle(posterDir, jobTitle(resolveJob(filmKey), "关联素材"))
  const outRoot = linkedMergeDir(filmKey, posterId)
  emptyDir(outRoot)
  const mainDir = path.join(outRoot, "主图")
  const detailDir = path.join(outRoot, "详情图")
  const productDir = path.join(outRoot, "产品图")
  const videoDir = path.join(outRoot, "视频")
  fs.mkdirSync(mainDir, { recursive: true })
  fs.mkdirSync(detailDir, { recursive: true })
  fs.mkdirSync(videoDir, { recursive: true })

  let images = 0
  let videos = 0
  if (pack && fs.existsSync(pack)) {
    images += copyFolderFiles(path.join(pack, "主图"), mainDir)
    images += copyFolderFiles(path.join(pack, "详情图"), detailDir)
    const products = copyFolderFiles(path.join(pack, "产品图"), productDir)
    if (products) images += products
    else {
      try { fs.rmSync(productDir, { recursive: true, force: true }) } catch { /* 没有产品图就去掉空文件夹 */ }
    }
    const posterVideo = path.join(pack, "主视频.mp4")
    if (fs.existsSync(posterVideo)) {
      copyFileNamed(posterVideo, videoDir, "商品图主视频", videos)
      videos += 1
    }
  } else {
    try { fs.rmSync(productDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  if (!images) images += copyPosterFrames(posterDir, mainDir, pack)

  const filmVideos = collectFilmVideos(filmKey)
  filmVideos.forEach((item, index) => {
    copyFileNamed(item.file, videoDir, item.label, videos + index)
  })
  videos += filmVideos.length

  if (!images && !videos) throw new Error("还没有可合并的图片或视频。先生成并保存后再试。")
  if (!fs.readdirSync(mainDir).length) {
    try { fs.rmSync(mainDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  if (!fs.existsSync(detailDir) || !fs.readdirSync(detailDir).length) {
    try { fs.rmSync(detailDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  if (!fs.readdirSync(videoDir).length) {
    try { fs.rmSync(videoDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  return { dir: outRoot, title, images, videos }
}

module.exports = { mergeLinkedPair, linkedMergeDir }
