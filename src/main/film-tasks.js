const fs = require("fs")
const path = require("path")
const os = require("os")
const { execFileSync, execFile } = require("child_process")
const { app } = require("electron")
const { jobsRoot, libraryRoot, keepLibraryFile, resolveJob, fileInside } = require("./files")
const { speechLines } = require("./burn-subs")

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

function copyFilmRefs(list) {
  return (Array.isArray(list) ? list : []).map((ref) => {
    if (!ref || typeof ref !== "object") return null
    if (ref.type === "voice") {
      const id = String(ref.id || "").trim()
      if (!id) return null
      return { type: "voice", id, label: String(ref.label || "").trim(), detail: String(ref.detail || "").trim() }
    }
    if (ref.type === "asset") {
      const id = String(ref.id || "").trim()
      if (!id) return null
      return { type: "asset", id, label: String(ref.label || "").trim(), detail: String(ref.detail || "").trim() }
    }
    const pathValue = String(ref.path || "").trim()
    if (!pathValue) return null
    return {
      type: "job",
      path: pathValue,
      label: String(ref.label || "").trim(),
      detail: String(ref.detail || "").trim(),
    }
  }).filter(Boolean).slice(0, 40)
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
    resolution: ["480p", "720p", "1080p", "4k"].includes(input && input.resolution) ? input.resolution : "720p",
    ratio: ["16:9", "1:1", "9:16", "4:3", "3:4", "21:9"].includes(input && input.ratio) ? input.ratio : "9:16",
    refs: copyFilmRefs(input && input.refs),
    seedPath: String(input && input.seedPath || "").trim(),
    parentId: String(input && input.parentId || "").trim(),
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

function deadSubmit(task) {
  if (!task || task.video || task.plain) return false
  if (task.remoteId) return false
  return ["failed", "expired", "cancelled"].includes(task.status)
}

function pruneDeadSubmits() {
  const store = readStore()
  const dismissed = store.dismissed.slice()
  const kept = []
  let changed = false
  for (const task of store.tasks) {
    if (!deadSubmit(task)) {
      kept.push(task)
      continue
    }
    changed = true
    dismissTask(task, dismissed)
  }
  if (changed) writeStore(kept, dismissed)
  return readTasks()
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
    const resolution = shortSide >= 2000 ? "4k" : shortSide >= 1000 ? "1080p" : shortSide >= 600 ? "720p" : "480p"
    const seconds = Math.round(Number(stream.duration) || 0)
    const lengths = [5, 10, 15, 20, 25, 30]
    const duration = lengths.reduce((best, item) => Math.abs(item - seconds) < Math.abs(best - seconds) ? item : best, lengths[0])
    return { resolution, duration }
  } catch {
    return { resolution: "720p", duration: 0 }
  }
}

function filmsRoot() {
  const dir = path.join(libraryRoot(), "生成的视频")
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

function freeFilmCopy(file, task) {
  const dir = resolveJob(task && task.jobId)
  if (!dir) return
  let record = {}
  try { record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8")) } catch { record = {} }
  if (!record.free) return
  keepLibraryFile(file, ["自由创作", "视频"], path.basename(String(file || "")))
}

function publishFinishedFilm(file, task) {
  const jobs = jobRecords()
  const jobId = String(task && task.jobId || "")
  let job = jobs.find((item) => item.jobId === jobId || path.basename(item.dir) === jobId)
  if (!job) {
    job = { jobId, title: task && task.name || "未命名片子", source: task && task.source || "", films: "", dir: jobId }
    jobs.push(job)
  }
  const dir = publishFilm(file, folderFor(job, jobs), task && task.version)
  freeFilmCopy(file, task)
  return dir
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

function filmBaseName(file) {
  return path.basename(String(file || ""), path.extname(String(file || "")))
}

function claimTaskFiles(task, claimed) {
  if (!task) return
  if (task.video) claimed.add(path.resolve(task.video))
  if (task.plain) claimed.add(path.resolve(task.plain))
  const id = String(task.id || "")
  if (!id) return
  claimed.add(id)
  claimed.add(`${id}.mp4`)
  const jobId = String(task.jobId || "")
  if (!jobId) return
  claimed.add(path.resolve(jobsRoot(), jobId, "films", `${id}.mp4`))
  claimed.add(path.resolve(jobsRoot(), jobId, "subtitle-src", `${id}.mp4`))
}

function pruneAdoptedClones(tasks, dismissed) {
  const byId = new Map(tasks.map((task) => [String(task.id || ""), task]))
  const kept = []
  let changed = false
  for (const task of tasks) {
    const id = String(task.id || "")
    const video = task.video ? path.resolve(task.video) : ""
    let clone = false
    if (id.startsWith("task-task-")) {
      const original = id.slice(5)
      if (byId.has(original)) clone = true
    }
    if (!clone && video) {
      const owner = tasks.find((item) => {
        if (!item || item === task || !item.video) return false
        if (path.resolve(item.video) !== video) return false
        return Boolean(item.plain) || Boolean(item.remoteId) || String(item.phase || "") === "done"
      })
      if (owner && !task.plain && !task.remoteId) clone = true
    }
    if (!clone) {
      kept.push(task)
      continue
    }
    changed = true
    if (!dismissed.includes(id)) dismissed.unshift(id)
  }
  return { tasks: kept, changed }
}

function adoptFinishedFilms() {
  pruneDeadSubmits()
  const store = readStore()
  let tasks = store.tasks.slice()
  const dismissed = store.dismissed.slice()
  const pruned = pruneAdoptedClones(tasks, dismissed)
  tasks = pruned.tasks
  let changed = pruned.changed
  const claimed = new Set(dismissed.map((item) => path.resolve(String(item || ""))).filter(Boolean))
  for (const task of tasks) claimTaskFiles(task, claimed)
  const root = jobsRoot()
  if (!fs.existsSync(root)) {
    if (changed) writeStore(tasks, dismissed)
    return readTasks()
  }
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
      const video = path.resolve(films, file)
      const base = filmBaseName(file)
      const adoptedId = base.startsWith("task-") ? base : `task-${base}`
      if (!fs.existsSync(video) || !fs.statSync(video).isFile()) continue
      if (claimed.has(video) || claimed.has(base) || claimed.has(adoptedId) || claimed.has(file)) continue
      if (dismissed.includes(adoptedId) || dismissed.includes(video)) continue
      // 已有正式任务在合成/占用这个文件名时，不要再收成一条新的
      if (tasks.some((task) => task.id === base || task.id === adoptedId || filmBaseName(task.video) === base || filmBaseName(task.plain) === base)) {
        claimed.add(video)
        continue
      }
      const stat = fs.statSync(video)
      const shape = probeFilm(video)
      const item = {
        id: adoptedId,
        remoteId: "",
        jobId: String(record.id || name),
        name: String(record.name || "").trim() || "未命名片子",
        version: version && version.title ? String(version.title) : "",
        prompt: version && version.prompt ? String(version.prompt) : "",
        source: String(record.source || ""),
        video,
        status: "succeeded",
        phase: "done",
        label: "生成好了",
        duration: shape.duration,
        resolution: shape.resolution,
        createdAt: stat.mtime.toISOString(),
      }
      tasks.unshift(item)
      claimTaskFiles(item, claimed)
      changed = true
    }
  }
  if (changed) writeStore(tasks, dismissed)
  return readTasks()
}

function ffmpegBin() {
  const candidates = [
    "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ]
  return candidates.find((file) => fs.existsSync(file)) || ""
}

function isTailPath(value) {
  const text = String(value || "").split(path.sep).join("/")
  return text.includes("/tail-") || text.startsWith("tail-") || text.includes("refs/tail-")
}

function relOf(dir, file) {
  const rel = path.relative(dir, file)
  if (!rel || rel.startsWith("..")) return ""
  return rel.split(path.sep).join("/")
}

function taskChainRoot(task) {
  const tasks = readTasks()
  let current = task
  const seen = new Set()
  while (current && current.parentId && !seen.has(current.id)) {
    seen.add(current.id)
    const parent = tasks.find((item) => item.id === current.parentId)
    if (!parent) break
    current = parent
  }
  return current || task
}

function draftImage(dir, item, index) {
  const list = Array.isArray(item && item.images) ? item.images : []
  const rel = list[index] || item && item.image || list[0] || ""
  if (!rel || isTailPath(rel)) return ""
  return fileInside(dir, rel) ? rel : ""
}

function namedDraftImage(dir, draft, name, shot) {
  const lists = ["products", "scenes"]
  for (const key of lists) {
    const hit = (draft[key] || []).find((item) => String(item && item.name || "").trim() === name)
    if (!hit) continue
    const rel = draftImage(dir, hit, Math.max(0, (Number(shot) || 1) - 1))
    if (rel) return { rel, name: String(hit.name || name).trim() || name, id: hit.id }
  }
  return null
}

function seedPictures(task, dir) {
  const root = taskChainRoot(task)
  const draft = readScriptDraft(dir)
  const pictures = []
  const push = (rel, name) => {
    if (!rel || isTailPath(rel) || !fileInside(dir, rel)) return
    if (pictures.some((item) => item.rel === rel)) return
    pictures.push({ rel, name: name || "开场参考" })
  }
  if (root && root.seedPath) push(root.seedPath, "")
  for (const ref of (root && root.refs) || []) {
    if (!ref || ref.type === "voice" || ref.type === "asset") continue
    push(ref.path, ref.label)
  }
  const prompt = String((root && root.prompt) || task.prompt || "")
  for (const match of prompt.matchAll(/产品「([^」]+)」的第\s*(\d+)\s*张/g)) {
    const hit = namedDraftImage(dir, draft, match[1], match[2])
    if (hit) push(hit.rel, hit.name)
  }
  for (const match of prompt.matchAll(/场景「([^」]+)」(?:的第\s*(\d+)\s*张)?/g)) {
    const hit = namedDraftImage(dir, draft, match[1], match[2] || 1)
    if (hit) push(hit.rel, hit.name)
  }
  if (!pictures.length) {
    for (const key of ["products", "scenes"]) {
      for (const item of draft[key] || []) {
        const rel = draftImage(dir, item, 0)
        if (!rel) continue
        push(rel, String(item.name || "").trim() || (key === "scenes" ? "场景" : "开场参考"))
        break
      }
      if (pictures.length) break
    }
  }
  return pictures
}

function readScriptDraft(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"))
    return data && typeof data === "object" ? data : {}
  } catch {
    return {}
  }
}

function uniqueName(draft, wanted) {
  const used = new Set()
  for (const key of ["characters", "scenes", "products"]) {
    for (const item of draft[key] || []) used.add(String(item && item.name || "").trim())
  }
  if (!used.has(wanted)) return wanted
  let count = 2
  while (used.has(`${wanted}${count}`)) count += 1
  return `${wanted}${count}`
}

function usableImages(dir, item) {
  const listed = Array.isArray(item && item.images) ? item.images.filter(Boolean) : []
  const rels = listed.length ? listed : (item && item.image ? [item.image] : [])
  return rels.filter((rel) => rel && !isTailPath(rel) && fileInside(dir, rel))
}

function isTailCard(item) {
  if (!item) return false
  if (["continue-tail", "continue-motion-1", "continue-motion-2"].includes(item.id)) return true
  const name = String(item.name || "").trim()
  if (name === "上一镜" || name === "衔接一" || name === "衔接二") return true
  const rels = [...(Array.isArray(item.images) ? item.images : []), item.image].filter(Boolean)
  return rels.length > 0 && rels.every((rel) => isTailPath(rel))
}

function pictureRole(draft, rel) {
  const hit = (draft.scenes || []).some((item) => item && (item.image === rel || (Array.isArray(item.images) && item.images.includes(rel))))
  return hit ? "scene" : "product"
}

function cardNames(dir, draft, key) {
  const names = []
  for (const item of draft[key] || []) {
    if (isTailCard(item)) continue
    if (!usableImages(dir, item).length) continue
    const name = String(item.name || "").trim()
    if (name && !names.includes(name)) names.push(name)
  }
  return names
}

function ensureScene(draft, { id, name, note, rel }) {
  draft.scenes = Array.isArray(draft.scenes) ? draft.scenes : []
  const lists = [...(draft.scenes || []), ...(draft.products || []), ...(draft.characters || [])]
  const existing = lists.find((item) => item && (item.image === rel || (Array.isArray(item.images) && item.images.includes(rel))))
  if (existing && String(existing.name || "").trim()) return String(existing.name).trim()
  const held = draft.scenes.find((item) => item && item.id === id)
  const label = uniqueName(draft, name || "场景")
  if (held) {
    held.name = held.name || label
    held.note = note
    held.image = rel
    held.images = [rel]
    return String(held.name).trim() || label
  }
  draft.scenes.push({
    id,
    name: label,
    note,
    image: rel,
    images: [rel],
  })
  return label
}

function ensurePicture(draft, { id, name, note, rel }) {
  draft.products = Array.isArray(draft.products) ? draft.products : []
  const lists = [...(draft.products || []), ...(draft.scenes || []), ...(draft.characters || [])]
  const existing = lists.find((item) => item && (item.image === rel || (Array.isArray(item.images) && item.images.includes(rel))))
  if (existing && String(existing.name || "").trim()) return String(existing.name).trim()
  const held = draft.products.find((item) => item && item.id === id)
  const label = uniqueName(draft, name)
  if (held) {
    held.name = held.name || label
    held.note = note
    held.image = rel
    held.images = [rel]
    return String(held.name).trim() || label
  }
  draft.products.push({
    id,
    name: label,
    note,
    image: rel,
    images: [rel],
  })
  return label
}

function grabFrameFromEnd(video, dest, fromEnd) {
  const bin = ffmpegBin()
  if (!bin) throw new Error("这台电脑还没装好 FFmpeg，截不到最后一帧。")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  execFileSync(bin, ["-y", "-sseof", `-${fromEnd}`, "-i", video, "-frames:v", "1", "-q:v", "2", dest], {
    timeout: 20000,
    stdio: "ignore",
  })
  if (!fs.existsSync(dest) || !fs.statSync(dest).size) throw new Error("最后一帧没有截下来。可以再试一次。")
}

function videoDuration(video) {
  const probe = ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"].find((file) => fs.existsSync(file))
  if (!probe) return 0
  try {
    const out = execFileSync(probe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video], {
      timeout: 8000,
      encoding: "utf8",
    })
    return Number(out) || 0
  } catch {
    return 0
  }
}

function grabCarryFrames(video, dir, taskId) {
  const lastAbs = path.join(dir, "refs", `tail-${taskId}.jpg`)
  grabFrameFromEnd(video, lastAbs, 0.08)
  const duration = videoDuration(video)
  const earlier = []
  const marks = [
    { id: "continue-motion-1", name: "衔接一", fromEnd: 1, file: `motion-${taskId}-1.jpg`, note: "上一条结尾往前约一秒。只用来看动作往哪边走，不是产品图，也不是场景图。" },
    { id: "continue-motion-2", name: "衔接二", fromEnd: 0.45, file: `motion-${taskId}-2.jpg`, note: "上一条结尾往前不到半秒。只用来看动作往哪边走，不是产品图，也不是场景图。" },
  ]
  for (const mark of marks) {
    if (duration && mark.fromEnd > duration - 0.25) continue
    const dest = path.join(dir, "refs", mark.file)
    try {
      grabFrameFromEnd(video, dest, mark.fromEnd)
      const rel = relOf(dir, dest)
      if (rel) earlier.push({ ...mark, rel })
    } catch { /* 片子太短时，只留最后一帧 */ }
  }
  return { frameRel: relOf(dir, lastAbs), earlier }
}

function continuePackPath(dir) {
  return path.join(dir, "continue.json")
}

function editPackPath(dir) {
  return path.join(dir, "edit.json")
}

function readEditPack(id) {
  const task = filmTask(id)
  if (!task) return null
  const dir = resolveJob(task.jobId)
  if (!dir) return null
  try {
    const data = JSON.parse(fs.readFileSync(editPackPath(dir), "utf8"))
    if (!data || data.taskId !== task.id) return null
    return data
  } catch {
    return null
  }
}

function editFilm(id) {
  const task = filmTask(String(id || ""))
  if (!task) throw new Error("这条片子不在了。")
  const dir = resolveJob(task.jobId)
  if (!dir) throw new Error("找不到这次口播。")
  const draft = readScriptDraft(dir)
  draft.products = Array.isArray(draft.products) ? draft.products : []
  draft.scenes = Array.isArray(draft.scenes) ? draft.scenes : []
  draft.characters = Array.isArray(draft.characters) ? draft.characters : []
  const refs = []
  const pushRef = (rel, name, note) => {
    if (!rel || isTailPath(rel) || !fileInside(dir, rel)) return
    if (refs.some((item) => item.rel === rel)) return
    refs.push({ rel, name: name || "素材", note: note || "这条视频用过的素材。" })
  }
  for (const ref of task.refs || []) {
    if (!ref || ref.type === "voice" || ref.type === "asset") continue
    pushRef(ref.path, ref.label, ref.detail)
  }
  for (const picture of seedPictures(task, dir)) pushRef(picture.rel, picture.name, "这条视频用过的素材。")
  refs.forEach((ref, index) => {
    ensurePicture(draft, {
      id: `edit-ref-${index}`,
      name: ref.name,
      note: ref.note,
      rel: ref.rel,
    })
  })
  const spoken = speechLines(task.prompt)
  const stories = storyBlocks(task.prompt).map((block) => rewriteImageMarks(block, task.prompt))
  const segments = Array.isArray(draft.segments) ? draft.segments : []
  const empty = !segments.length || segments.every((item) => !String(item && item.script || "").trim() && !String(item && item.story || "").trim())
  if (empty && (spoken.length || stories.length)) {
    const count = Math.max(spoken.length, stories.length)
    draft.segments = Array.from({ length: count }, (_, index) => ({
      id: (segments[index] && segments[index].id) || `seg-edit-${index}`,
      start: 0,
      end: null,
      script: spoken[index] || "",
      story: stories[index] || "",
      visual: "",
      images: (segments[index] && segments[index].images) || [],
    }))
  }
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(draft, null, 2))
  const pack = {
    taskId: task.id,
    jobId: task.jobId,
    prompt: rewriteImageMarks(String(task.prompt || "").trim(), task.prompt),
  }
  fs.writeFileSync(editPackPath(dir), JSON.stringify(pack, null, 2))
  return pack
}

function readContinuePack(id) {
  const task = filmTask(id)
  if (!task) return null
  const dir = resolveJob(task.jobId)
  if (!dir) return null
  try {
    const data = JSON.parse(fs.readFileSync(continuePackPath(dir), "utf8"))
    if (!data || data.taskId !== task.id) return null
    return data
  } catch {
    return null
  }
}

function storyBlocks(prompt) {
  const text = String(prompt || "")
  const blocks = []
  const pattern = /画面与故事[：:]\s*/g
  let match = pattern.exec(text)
  while (match) {
    const rest = text.slice(match.index + match[0].length)
    const end = rest.search(/\n\s*\n|\n第\s*\d+\s*段|\n@图像|\n台词[：:]/)
    const body = (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, " ").trim()
    if (body) blocks.push(body)
    match = pattern.exec(text)
  }
  return blocks
}

function rewriteImageMarks(text, prompt) {
  const names = new Map()
  for (const match of String(prompt || "").matchAll(/@图像(\d+)[\s\S]{0,120}?「([^」]+)」/g)) {
    if (!names.has(match[1])) names.set(match[1], match[2])
  }
  return String(text || "").replace(/@图像(\d+)/g, (all, index) => {
    const name = names.get(index)
    return name ? `@${name}` : all
  })
}

function earlierPassage(prompt) {
  const spoken = speechLines(prompt)
  const stories = storyBlocks(prompt)
  if (!spoken.length && !stories.length) return String(prompt || "").trim()
  const count = Math.max(spoken.length, stories.length)
  const parts = []
  for (let index = 0; index < count; index += 1) {
    const lines = []
    if (spoken[index]) lines.push(`台词：{${spoken[index]}}`)
    if (stories[index]) lines.push(`画面与故事：${rewriteImageMarks(stories[index], prompt)}`)
    if (lines.length) parts.push(lines.join("\n"))
  }
  return parts.join("\n\n")
}

function continueFilm(id) {
  const task = filmTask(String(id || ""))
  if (!task) throw new Error("这条片子不在了。")
  const video = [task.plain, task.video].find((file) => file && fs.existsSync(file))
  if (!video) throw new Error("原片还没好，生成完再接着创作。")
  const dir = resolveJob(task.jobId)
  if (!dir) throw new Error("找不到这次口播。")
  const seeds = seedPictures(task, dir)
  const carry = grabCarryFrames(video, dir, task.id)
  const frameRel = carry.frameRel
  if (!frameRel) throw new Error("最后一帧没有截下来。可以再试一次。")
  const draft = readScriptDraft(dir)
  draft.products = Array.isArray(draft.products) ? draft.products : []
  draft.scenes = Array.isArray(draft.scenes) ? draft.scenes : []
  seeds.forEach((item) => {
    const role = pictureRole(draft, item.rel)
    const base = `seed-${path.basename(item.rel, path.extname(item.rel)).slice(0, 24)}`
    if (role === "scene") {
      ensureScene(draft, {
        id: `${base}-scene`,
        name: item.name || "场景",
        note: "整个场景的样子。空间、陈设和光线按这张来，不要跑偏。",
        rel: item.rel,
      })
      return
    }
    ensurePicture(draft, {
      id: base,
      name: item.name || "开场参考",
      note: "产品素材。款式、颜色和造型按这张来，不要换成别的商品。",
      rel: item.rel,
    })
  })
  const motionNames = carry.earlier.map((item) => ensurePicture(draft, {
    id: item.id,
    name: item.name,
    note: item.note,
    rel: item.rel,
  }))
  const frameName = ensurePicture(draft, {
    id: "continue-tail",
    name: "上一镜",
    note: "上一个视频的最后一帧，也是下一条的第一帧。从这一帧接着往下，不要重拍开头。这不是产品图，也不是场景图。",
    rel: frameRel,
  })
  const productNames = cardNames(dir, draft, "products")
  const sceneNames = cardNames(dir, draft, "scenes")
  if (!seeds.length && !productNames.length && !sceneNames.length) throw new Error("没有找到当时带过去的参考图。")
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(draft, null, 2))
  const earlier = rewriteImageMarks(earlierPassage(task.prompt), task.prompt)
  const lastStory = storyBlocks(task.prompt).slice(-1)[0] || ""
  const productMarks = productNames.map((name) => `@${name}`).join("、")
  const sceneMarks = sceneNames.map((name) => `@${name}`).join("、")
  const motionMarks = motionNames.map((name) => `@${name}`).join("、")
  const carriedBits = [
    productMarks ? `产品仍按 ${productMarks}` : "",
    sceneMarks ? `整个场景仍按 ${sceneMarks}，不要跑偏` : "",
    motionMarks
      ? `动作顺着 ${motionMarks} 到 @${frameName} 的方向继续，不要反转`
      : "动作按上一段已经发生的方向继续，不要反转",
    `从 @${frameName} 这一帧接着往下拍，不要另起一个场面`,
  ].filter(Boolean)
  const carriedStory = lastStory
    ? `承接上一段画面（${rewriteImageMarks(lastStory, task.prompt)}）。${carriedBits.join("。")}。`
    : `${carriedBits.join("。")}。`
  const head = [
    `下一条把 @${frameName} 作为第一帧，从这一帧接着往下拍，不要重拍开头，不要跳切。`,
    "上一段的画面故事要接着往下演，不要把已经演过的场面再重来一遍。",
  ]
  if (motionMarks) {
    head.push(`${motionMarks}、@${frameName} 是上一条结尾按时间排好的画面，越靠前越早，@${frameName} 最晚。对照这几张，看传送带、转盘、脚步和手里的东西往哪边动，下一段就顺着这个方向继续，不要反转。已经拿起来的不要放回去重拿，已经走到的地方不要退回去重来。`)
  } else {
    head.push("已经在动的东西按上一段画面故事里的方向继续，不要反转。传送带、转盘、脚步和拿东西的手都不要改方向。")
  }
  if (productMarks) head.push(`产品素材按 ${productMarks}。这些是产品图，款式、颜色和造型按这些照片来，不要换成别的商品。`)
  if (sceneMarks) head.push(`整个场景按 ${sceneMarks}。这些是场景图，用来说明整个场景大概是什么样子，空间、陈设和光线按这些图来，防止产生偏差，不要把场景图当成商品。`)
  head.push(productMarks
    ? `@${frameName} 是上一个视频的最后一帧。产品样子仍按上面的产品图，不要拿最后一帧去改产品。`
    : `@${frameName} 是上一个视频的最后一帧。下一条从这一帧接着往下，不要跳切。`)
  const prompt = [
    ...head,
    "",
    "上一段已经讲过：",
    earlier || "（上一段没有留下台词和画面故事）",
    "",
    "这一段接着讲：",
    "台词：{}",
    `画面与故事：${carriedStory}`,
  ].join("\n")
  const productSeed = (draft.products || []).find((item) => !isTailCard(item) && usableImages(dir, item).length)
  const pack = {
    taskId: task.id,
    jobId: task.jobId,
    seedPath: productSeed ? usableImages(dir, productSeed)[0] : (seeds[0] && seeds[0].rel) || "",
    framePath: frameRel,
    prompt,
  }
  fs.writeFileSync(continuePackPath(dir), JSON.stringify(pack, null, 2))
  return pack
}

function runFile(bin, args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (error, stdout) => {
      if (error) reject(error)
      else resolve(String(stdout || ""))
    })
  })
}

function ffprobeBin() {
  return ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"].find((file) => fs.existsSync(file)) || "ffprobe"
}

function tasksInGroup(groupKey) {
  const key = String(groupKey || "")
  if (!key) return []
  return readTasks().filter((task) => String(task.source || task.jobId || task.id) === key)
}

function originalFilm(task) {
  if (task.plain && fs.existsSync(task.plain) && fs.statSync(task.plain).isFile()) return task.plain
  const video = task.video && fs.existsSync(task.video) ? task.video : ""
  if (!video || !fs.statSync(video).isFile()) return ""
  if (path.basename(video) === "合并原片.mp4") return ""
  return video
}

function pieceOrder(task) {
  const match = String(task.version || "").match(/第\s*(\d+)\s*段/)
  return match ? Number(match[1]) : 0
}

function groupFilmDir(groupKey) {
  const jobs = jobRecords()
  const tasks = readTasks()
  const key = String(groupKey || "")
  const matched = jobs.filter((job) => groupKeyOf(job) === key || job.jobId === key)
  const named = tasks.find((item) => String(item.source || item.jobId || item.id) === key)
  const title = matched.length
    ? folderFor(matched[0], jobs)
    : safeFilmName(named && named.name)
  const dir = path.join(filmsRoot(), title)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

async function fileHasAudio(file) {
  const out = await runFile(ffprobeBin(), [
    "-v", "error",
    "-select_streams", "a",
    "-show_entries", "stream=index",
    "-of", "csv=p=0",
    file,
  ], 8000)
  return Boolean(String(out || "").trim())
}

async function ensureAudio(bin, file, tempDir, index) {
  if (await fileHasAudio(file)) return file
  const dest = path.join(tempDir, `audio-${index}.mp4`)
  await runFile(bin, [
    "-y", "-i", file,
    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
    "-shortest", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
    dest,
  ], 120000)
  return dest
}

const mergingGroups = new Set()

async function writeMergedFilm(bin, sources, dest) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "pianxi-merge-"))
  const tempOut = path.join(tempDir, "merged.mp4")
  try {
    const files = []
    for (let index = 0; index < sources.length; index += 1) {
      files.push(await ensureAudio(bin, sources[index], tempDir, index))
    }
    const shape = await runFile(ffprobeBin(), [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=width,height",
      "-of", "csv=p=0",
      files[0],
    ], 8000)
    const [widthRaw, heightRaw] = String(shape || "").trim().split(",")
    let width = Number(widthRaw) || 720
    let height = Number(heightRaw) || 1280
    if (width % 2) width -= 1
    if (height % 2) height -= 1
    const chains = []
    const heads = []
    files.forEach((_file, index) => {
      chains.push(`[${index}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24[v${index}]`)
      chains.push(`[${index}:a:0]aformat=sample_rates=44100:channel_layouts=stereo[a${index}]`)
      heads.push(`[v${index}][a${index}]`)
    })
    chains.push(`${heads.join("")}concat=n=${files.length}:v=1:a=1[v][a]`)
    const args = ["-y"]
    files.forEach((file) => args.push("-i", file))
    args.push(
      "-filter_complex", chains.join(";"),
      "-map", "[v]", "-map", "[a]",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
      "-c:a", "aac", "-b:a", "160k",
      "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      tempOut,
    )
    await runFile(bin, args, 480000)
    fs.copyFileSync(tempOut, dest)
    return { count: files.length, file: dest }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

function orderedOriginals(tasks) {
  const ready = tasks
    .map((task) => ({ task, file: originalFilm(task) }))
    .filter((item) => item.file)
  ready.sort((left, right) => {
    const order = pieceOrder(left.task) - pieceOrder(right.task)
    if (pieceOrder(left.task) && pieceOrder(right.task) && order) return order
    return String(left.task.createdAt || "").localeCompare(String(right.task.createdAt || ""))
  })
  return ready
}

async function mergeGroupOriginals(groupKey) {
  const key = String(groupKey || "")
  if (!key) throw new Error("找不到这一组视频。")
  if (mergingGroups.has(key)) throw new Error("这一组正在合并。")
  const ready = orderedOriginals(tasksInGroup(key))
  if (ready.length < 2) throw new Error("至少要有两段已经生成的原片。")
  const bin = ffmpegBin()
  if (!bin) throw new Error("这台电脑还没装好 FFmpeg，合并不了原片。")
  mergingGroups.add(key)
  try {
    return await writeMergedFilm(bin, ready.map((item) => item.file), path.join(groupFilmDir(key), "合并原片.mp4"))
  } catch (error) {
    if (error && /ffmpeg|ffprobe|ENOENT/i.test(String(error.message || ""))) {
      throw new Error("原片没有合成。可以再试一次。")
    }
    throw new Error("原片没有合成。可以再试一次。")
  } finally {
    mergingGroups.delete(key)
  }
}

async function mergePickedOriginals(ids) {
  const wanted = new Set((Array.isArray(ids) ? ids : []).map((id) => String(id || "")).filter(Boolean))
  const tasks = readTasks().filter((task) => wanted.has(task.id))
  if (!tasks.length) throw new Error("先勾选要合成的视频。")
  const keys = new Set(tasks.map((task) => String(task.source || task.jobId || task.id)))
  if (keys.size !== 1) throw new Error("要选同一个项目里的视频。")
  const key = [...keys][0]
  if (mergingGroups.has(key)) throw new Error("这一组正在合并。")
  const ready = orderedOriginals(tasks)
  if (ready.length < 2) throw new Error("至少要有两段已经生成的原片。")
  const bin = ffmpegBin()
  if (!bin) throw new Error("这台电脑还没装好 FFmpeg，合并不了原片。")
  mergingGroups.add(key)
  try {
    return await writeMergedFilm(bin, ready.map((item) => item.file), path.join(groupFilmDir(key), "选中合成.mp4"))
  } catch {
    throw new Error("原片没有合成。可以再试一次。")
  } finally {
    mergingGroups.delete(key)
  }
}

module.exports = { readTasks, beginFilmTask, updateFilmTask, filmTask, adoptFinishedFilms, pruneDeadSubmits, dropFilmTask, dropFilmTasks, dismissPosterTask, hiddenPosterTasks, publishFinishedFilm, openGroupFilms, mergeGroupOriginals, mergePickedOriginals, probeFilm, continueFilm, readContinuePack, editFilm, readEditPack }
