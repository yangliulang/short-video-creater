const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")
const { app } = require("electron")
const { jobsRoot } = require("./files")

function tasksFile() {
  return path.join(app.getPath("userData"), "film-tasks.json")
}

function readStore() {
  try {
    const data = JSON.parse(fs.readFileSync(tasksFile(), "utf8"))
    const dismissed = Array.isArray(data.dismissed) ? data.dismissed.filter((item) => typeof item === "string" && item) : []
    return {
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
      dismissed,
    }
  } catch {
    return { tasks: [], dismissed: [] }
  }
}

function readTasks() {
  return readStore().tasks
}

function writeStore(tasks, dismissed) {
  fs.mkdirSync(path.dirname(tasksFile()), { recursive: true })
  const seen = new Set()
  const kept = []
  for (const item of dismissed) {
    if (seen.has(item)) continue
    seen.add(item)
    kept.push(item)
  }
  fs.writeFileSync(tasksFile(), JSON.stringify({
    tasks: tasks.slice(0, 40),
    dismissed: kept.slice(0, 200),
  }, null, 2))
}

function writeTasks(tasks) {
  writeStore(tasks, readStore().dismissed)
}

function dismissTask(item, dismissed) {
  dismissed.unshift(item.id)
  if (item.video) dismissed.unshift(path.resolve(item.video))
  if (item.jobId) dismissed.unshift(path.resolve(jobsRoot(), item.jobId, "films", `${item.id}.mp4`))
}

function dropFilmTask(id) {
  return dropFilmTasks([id])
}

function dropFilmTasks(ids) {
  const wanted = new Set((Array.isArray(ids) ? ids : []).map((item) => String(item || "")).filter(Boolean))
  if (!wanted.size) return readTasks()
  const store = readStore()
  const dismissed = store.dismissed.slice()
  const kept = []
  for (const item of store.tasks) {
    if (!wanted.has(item.id)) {
      kept.push(item)
      continue
    }
    dismissTask(item, dismissed)
  }
  writeStore(kept, dismissed)
  return readTasks()
}

function taskBelongsToJob(item, jobId) {
  return item.jobId === jobId || item.groupKey === jobId || String(item.groupKey || "").includes(`/${jobId}/`)
}

function dismissPosterTask(jobId) {
  const id = String(jobId || "")
  if (!id) return readTasks()
  const store = readStore()
  const dismissed = store.dismissed.slice()
  dismissed.unshift(`poster-task:${id}`)
  const kept = []
  for (const item of store.tasks) {
    if (!taskBelongsToJob(item, id)) {
      kept.push(item)
      continue
    }
    dismissTask(item, dismissed)
  }
  writeStore(kept, dismissed)
  return readTasks()
}

function hiddenPosterTasks() {
  return readStore().dismissed
    .map((item) => item.startsWith("poster-task:") ? item.slice("poster-task:".length) : "")
    .filter(Boolean)
}

function beginFilmTask(input) {
  const tasks = readTasks()
  const item = {
    id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    remoteId: "",
    jobId: String(input && input.jobId || ""),
    name: String(input && input.name || "").trim() || "未命名片子",
    version: String(input && input.version || "").trim(),
    prompt: String(input && input.prompt || "").trim(),
    source: String(input && input.source || ""),
    plain: "",
    video: "",
    status: "submitting",
    label: "正在提交",
    duration: Number(input && input.duration) || 0,
    resolution: ["480p", "720p", "1080p"].includes(input && input.resolution) ? input.resolution : "720p",
    phase: "model",
    createdAt: new Date().toISOString(),
  }
  tasks.unshift(item)
  writeTasks(tasks)
  return item.id
}

function updateFilmTask(id, patch) {
  const tasks = readTasks()
  const item = tasks.find((task) => task.id === id)
  if (!item) return null
  Object.assign(item, patch)
  writeTasks(tasks)
  return item
}

function filmTask(id) {
  return readTasks().find((task) => task.id === id) || null
}

function currentPrompt(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "prompt-versions.json"), "utf8"))
    const versions = Array.isArray(data.versions) ? data.versions : []
    return versions.find((item) => item.id === data.current) || versions[versions.length - 1] || null
  } catch {
    return null
  }
}

function probeFilm(file) {
  try {
    const out = execFileSync("ffprobe", [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=width,height,duration",
      "-of", "json",
      file,
    ], { encoding: "utf8", timeout: 8000 })
    const stream = (JSON.parse(out).streams || [])[0] || {}
    const shortSide = Math.min(Number(stream.width) || 0, Number(stream.height) || 0)
    const resolution = shortSide >= 1000 ? "1080p" : shortSide >= 600 ? "720p" : "480p"
    const seconds = Math.round(Number(stream.duration) || 0)
    const lengths = [5, 10, 15, 20, 25, 30]
    const duration = lengths.reduce((best, item) => Math.abs(item - seconds) < Math.abs(best - seconds) ? item : best, lengths[0])
    return { resolution, duration }
  } catch {
    return { resolution: "720p", duration: 0 }
  }
}

function filmsRoot() {
  const dir = path.join(app.getPath("userData"), "生成的视频")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function safeFilmName(name) {
  const clean = String(name || "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  return clean || "未命名片子"
}

function filmFileName(label, file) {
  const base = path.basename(file)
  const clean = String(label || "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  if (!clean || clean === base.replace(/\.mp4$/i, "")) return base
  return `${clean}-${base}`
}

function jobRecords() {
  const root = jobsRoot()
  if (!fs.existsSync(root)) return []
  const records = []
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name)
    const films = path.join(dir, "films")
    if (!fs.existsSync(films)) continue
    let record = {}
    try { record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8")) } catch { record = {} }
    if (record.poster) continue
    records.push({
      dir,
      films,
      jobId: String(record.id || name),
      title: String(record.name || "").trim() || "未命名片子",
      source: String(record.source || ""),
    })
  }
  return records
}

function groupKeyOf(job) {
  return String(job && (job.source || job.jobId) || "")
}

function folderFor(job, jobs) {
  const title = safeFilmName(job.title)
  const key = groupKeyOf(job)
  const keys = []
  for (const item of jobs) {
    if (safeFilmName(item.title) !== title) continue
    const itemKey = groupKeyOf(item)
    if (itemKey && !keys.includes(itemKey)) keys.push(itemKey)
  }
  const index = keys.indexOf(key)
  return index > 0 ? `${title} ${index + 1}` : title
}

function publishFilm(file, folderLabel, fileLabel) {
  const source = path.resolve(String(file || ""))
  if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) return ""
  const dir = path.join(filmsRoot(), safeFilmName(folderLabel))
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, filmFileName(fileLabel, source))
  if (path.resolve(dest) === source) return dir
  if (fs.existsSync(dest)) {
    try {
      const left = fs.statSync(source)
      const right = fs.statSync(dest)
      if (left.dev === right.dev && left.ino === right.ino) return dir
    } catch { /* 对不上就换成新的这一版 */ }
    fs.rmSync(dest, { force: true })
  }
  try { fs.linkSync(source, dest) } catch { fs.copyFileSync(source, dest) }
  return dir
}

function publishFinishedFilm(file, task) {
  const jobs = jobRecords()
  const jobId = String(task && task.jobId || "")
  let job = jobs.find((item) => item.jobId === jobId || path.basename(item.dir) === jobId)
  if (!job) {
    job = { jobId, title: task && task.name || "未命名片子", source: task && task.source || "", films: "", dir: jobId }
    jobs.push(job)
  }
  return publishFilm(file, folderFor(job, jobs), task && task.version)
}

function retireLooseFilms() {
  const owned = new Set()
  for (const job of jobRecords()) {
    for (const file of fs.readdirSync(job.films)) {
      if (file.toLowerCase().endsWith(".mp4")) owned.add(path.basename(file, path.extname(file)))
    }
  }
  const root = filmsRoot()
  for (const name of fs.readdirSync(root)) {
    const file = path.join(root, name)
    let stat
    try { stat = fs.lstatSync(file) } catch { continue }
    if (!stat.isFile() || !name.toLowerCase().endsWith(".mp4")) continue
    const id = (name.match(/task-[a-z0-9]+-[a-z0-9]+/i) || [])[0]
    if ((id && owned.has(id)) || stat.nlink > 1) fs.unlinkSync(file)
  }
}

function openGroupFilms(groupKey) {
  const jobs = jobRecords()
  const tasks = readTasks()
  for (const job of jobs) {
    const folder = folderFor(job, jobs)
    for (const file of fs.readdirSync(job.films)) {
      if (!file.toLowerCase().endsWith(".mp4")) continue
      const task = tasks.find((item) => item.video && path.basename(item.video) === file)
      publishFilm(path.join(job.films, file), folder, task && task.version)
    }
  }
  retireLooseFilms()
  const key = String(groupKey || "")
  const matched = jobs.filter((job) => groupKeyOf(job) === key || job.jobId === key)
  const title = matched.length
    ? folderFor(matched[0], jobs)
    : safeFilmName((tasks.find((item) => String(item.source || item.jobId || item.id) === key) || {}).name)
  const dir = path.join(filmsRoot(), title)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function adoptFinishedFilms() {
  const store = readStore()
  const tasks = store.tasks.slice()
  const dismissed = new Set(store.dismissed)
  const known = new Set(tasks.map((task) => task.video && path.resolve(task.video)).filter(Boolean))
  const root = jobsRoot()
  if (!fs.existsSync(root)) return tasks
  let changed = false
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name)
    const resultPath = path.join(dir, "result.json")
    const films = path.join(dir, "films")
    if (!fs.existsSync(resultPath) || !fs.existsSync(films)) continue
    let record = {}
    try { record = JSON.parse(fs.readFileSync(resultPath, "utf8")) } catch { record = {} }
    const version = currentPrompt(dir)
    for (const file of fs.readdirSync(films)) {
      if (!file.toLowerCase().endsWith(".mp4")) continue
      const video = path.join(films, file)
      const adoptedId = `task-${path.basename(file, path.extname(file))}`
      if (!fs.statSync(video).isFile() || known.has(path.resolve(video))) continue
      if (dismissed.has(adoptedId) || dismissed.has(path.resolve(video))) continue
      const stat = fs.statSync(video)
      const shape = probeFilm(video)
      tasks.unshift({
        id: adoptedId,
        remoteId: "",
        jobId: String(record.id || name),
        name: String(record.name || "").trim() || "未命名片子",
        version: version && version.title ? String(version.title) : "",
        prompt: version && version.prompt ? String(version.prompt) : "",
        source: String(record.source || ""),
        video,
        status: "succeeded",
        label: "生成好了",
        duration: shape.duration,
        resolution: shape.resolution,
        createdAt: stat.mtime.toISOString(),
      })
      known.add(path.resolve(video))
      changed = true
    }
  }
  if (changed) writeTasks(tasks)
  return readTasks()
}

module.exports = { readTasks, beginFilmTask, updateFilmTask, filmTask, adoptFinishedFilms, dropFilmTask, dropFilmTasks, dismissPosterTask, hiddenPosterTasks, publishFinishedFilm, openGroupFilms }
