const fs = require("fs")
const path = require("path")
const { writeReport, spokenLines, withFrames } = require("../analysis/report")
const { applyStories, unpackStory } = require("../analysis/story")
const { jobsRoot, resolveJob } = require("./files")
const { allowSource } = require("./protocol")
const { readTasks } = require("./film-tasks")

function presentRecord(record) {
  allowSource(record.source)
  return {
    id: record.id,
    source: record.source,
    url: String(record.url || "").trim(),
    probe: record.probe,
    boundaries: record.boundaries,
    lines: (record.lines || []).map((line) => ({
      start: line.start,
      end: line.end,
      text: line.text,
      story: unpackStory(String(line.story || "").trim()).story,
      emotion: String(line.emotion || "").trim(),
      music: "",
      tone: String(line.tone || "").trim(),
      action: String(line.action || "").trim(),
      frame: line.framePath ? `pianxi://frame/?path=${encodeURIComponent(line.framePath)}` : "",
    })),
    music: "",
    hearError: String(record.hearError || "").trim(),
    action: String(record.action || "").trim(),
    actionError: String(record.actionError || "").trim(),
    transcriptError: record.transcriptError || "",
    frames: (record.frames || []).map((frame) => ({
      at: frame.at,
      url: `pianxi://frame/?path=${encodeURIComponent(frame.path)}`,
    })),
    analysisPath: record.analysisPath || "",
    timelinePath: record.timelinePath || "",
    analysisMarkdown: record.analysisMarkdown || "",
    timelineMarkdown: record.timelineMarkdown || "",
    name: String(record.name || "").trim(),
    review: {
      strengths: (Array.isArray(record.review && record.review.strengths) ? record.review.strengths : []).filter((item) => !/背景音乐|配乐/.test(String(item || ""))),
      weaknesses: (Array.isArray(record.review && record.review.weaknesses) ? record.review.weaknesses : []).filter((item) => !/背景音乐|配乐/.test(String(item || ""))),
    },
  }
}

function projectTitle(record) {
  const named = String(record && record.name || "").trim()
  if (named) return named
  if (record && record.source) return path.basename(record.source)
  if (record && record.blank) return "从零搭建"
  return "未命名片子"
}

function jobDirectories() {
  const root = jobsRoot()
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(root)
    .map((name) => path.join(root, name))
    .filter((dir) => fs.existsSync(path.join(dir, "result.json")))
}

function recordFromDir(dir) {
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  record.jobDir = dir
  if (record.blank) return presentRecord({ ...record, lines: [] })
  const transcriptPath = path.join(dir, "transcript.json")
  if (fs.existsSync(transcriptPath)) {
    try { record.transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8")) } catch { record.transcript = null }
  }
  const lines = applyStories(withFrames(
    spokenLines(record.transcript, record.boundaries, record.probe && record.probe.duration),
    record.frames,
  ), record.stories)
  const merged = (lines.length ? lines : record.lines || []).map((line) => {
    const saved = (record.lines || []).find((item) => Math.abs(Number(item.start) - Number(line.start)) < 0.08) || {}
    return {
      ...line,
      emotion: line.emotion || saved.emotion || "",
      music: "",
      tone: line.tone || saved.tone || "",
      action: line.action || saved.action || "",
    }
  })
  const documents = writeReport({ ...record, lines: merged })
  return presentRecord({ ...record, ...documents, lines: merged })
}

function latestRecord() {
  const dirs = jobDirectories()
  if (!dirs.length) return null
  dirs.sort((a, b) => fs.statSync(path.join(b, "result.json")).mtimeMs - fs.statSync(path.join(a, "result.json")).mtimeMs)
  return recordFromDir(dirs[0])
}

function filled(value) {
  return String(value || "").trim().length > 0
}

function imageCount(dir) {
  if (!dir || !fs.existsSync(dir)) return 0
  return fs.readdirSync(dir).filter((name) => /\.(png|jpe?g|webp)$/i.test(name)).length
}

function posterStage(dir, record, tasks) {
  let board = {}
  try { board = JSON.parse(fs.readFileSync(path.join(dir, "poster-board.json"), "utf8")) } catch { board = {} }
  let pack = null
  try { pack = JSON.parse(fs.readFileSync(path.join(dir, "poster-pack.json"), "utf8")) } catch { pack = null }
  const base = path.resolve(dir)
  const place = pack && pack.folder ? path.resolve(dir, pack.folder) : ""
  const root = place && (place === base || place.startsWith(base + path.sep)) ? place : ""
  const mains = Math.max(
    Array.isArray(board.mains) ? board.mains.length : 0,
    Number(pack && pack.mains) || 0,
    root ? imageCount(path.join(root, "主图")) : 0,
  )
  const details = Math.max(
    Array.isArray(board.details) ? board.details.length : 0,
    Number(pack && pack.details) || 0,
    root ? imageCount(path.join(root, "详情图")) : 0,
  )
  const jobId = String(record.id || path.basename(dir))
  const mine = (tasks || []).filter((task) => {
    const id = String(task && task.jobId || "")
    const key = String(task && (task.groupKey || task.source || task.jobId) || "")
    return id === jobId || key === jobId || key.includes(`/${jobId}/`)
  })
  const films = path.join(dir, "films")
  const hasFile = fs.existsSync(films) && fs.readdirSync(films).some((name) => name.toLowerCase().endsWith(".mp4"))
  const finished = new Set(["succeeded", "failed", "expired", "cancelled"])
  const videoDone = hasFile || mine.some((task) => task.status === "succeeded" || (task.video && fs.existsSync(task.video)))
  const videoRunning = !videoDone && mine.some((task) => task.status && !finished.has(task.status))
  const steps = [
    { label: "生成主图", done: mains > 0 },
    { label: "生成带货视频", done: videoDone, current: videoRunning },
    { label: "详情图", done: details > 0 },
    { label: "保存到项目", done: !!pack },
  ]
  const pending = steps.find((step) => !step.done)
  return {
    current: pending ? pending.label : "已保存",
    steps: steps.map((step) => ({
      label: step.label,
      state: step.done ? "done" : (step.current ? "current" : "wait"),
    })),
  }
}

function freeStage(dir, record, tasks) {
  const jobId = String(record.id || path.basename(dir))
  const mine = (tasks || []).filter((task) => String(task && task.jobId || "") === jobId)
  const finished = new Set(["succeeded", "failed", "expired", "cancelled", "review"])
  const done = mine.some((task) => task.status === "succeeded" || task.status === "review" || (task.plain && fs.existsSync(task.plain)) || (task.video && fs.existsSync(task.video)))
  const running = !done && mine.some((task) => task.status && !finished.has(task.status))
  const video = done ? "done" : running ? "current" : "wait"
  return {
    current: done ? "已完成" : running ? "生成视频" : "写下想法",
    steps: [
      { label: "写下想法", state: done || running ? "done" : "current" },
      { label: "背景故事", state: "wait" },
      { label: "人物场景", state: "wait" },
      { label: "生成视频", state: video },
    ],
  }
}

function projectStage(dir, record, tasks) {
  if (record && record.poster) return posterStage(dir, record, tasks)
  if (record && record.free) return freeStage(dir, record, tasks)
  const scriptPath = path.join(dir, "script.json")
  let draft = {}
  if (fs.existsSync(scriptPath)) {
    try { draft = readJson(scriptPath) } catch { draft = {} }
  }
  const segments = Array.isArray(draft.segments) ? draft.segments : []
  const stories = Array.isArray(record.stories) ? record.stories : []
  const analyzed = !record.blank && fs.existsSync(path.join(dir, "transcript.json"))
  const scriptDone = record.blank
    ? segments.length > 0 && segments.every((item) => filled(item.script))
    : analyzed
  const storySource = segments.length ? segments : stories
  const storyDone = storySource.length > 0 && storySource.every((item) => filled(item.story))
  const people = (Array.isArray(draft.characters) ? draft.characters : []).filter((item) => filled(item.name))
  const places = (Array.isArray(draft.scenes) ? draft.scenes : []).filter((item) => filled(item.name))
  const castDone = people.length > 0 && places.length > 0
  const filmsDir = path.join(dir, "films")
  const filmDone = fs.existsSync(filmsDir) && fs.readdirSync(filmsDir).some((name) => name.toLowerCase().endsWith(".mp4"))
  const videoDone = filled(record.video) || fs.existsSync(path.join(dir, "video.mp4")) || filmDone
  const steps = [
    { label: record.blank ? "写口播" : "分析成片", done: scriptDone },
    { label: "背景故事", done: storyDone },
    { label: "人物场景", done: castDone },
    { label: "生成视频", done: videoDone },
  ]
  const currentIndex = videoDone ? -1 : steps.findIndex((step) => !step.done)
  return {
    current: currentIndex === -1 ? "已完成" : steps[currentIndex].label,
    steps: steps.map((step, index) => ({
      label: step.label,
      state: step.done ? "done" : index === currentIndex ? "current" : "wait",
    })),
  }
}

function existingFilm(file) {
  try {
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return path.resolve(file)
  } catch { /* 这个文件用不了 */ }
  return ""
}

function coverFilm(dir, record, tasks) {
  const jobId = String(record.id || path.basename(dir))
  const owned = (Array.isArray(tasks) ? tasks : [])
    .filter((task) => String(task && task.jobId || "") === jobId)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
  for (const task of owned) {
    const video = existingFilm(task && task.video)
    if (video) return video
  }
  for (const task of owned) {
    const plain = existingFilm(task && task.plain)
    if (plain) return plain
  }
  const files = []
  for (const folder of [path.join(dir, "films"), path.join(dir, "subtitle-src")]) {
    if (!fs.existsSync(folder)) continue
    for (const name of fs.readdirSync(folder)) {
      if (!name.toLowerCase().endsWith(".mp4")) continue
      const file = existingFilm(path.join(folder, name))
      if (file) files.push(file)
    }
  }
  files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  return files[0] || ""
}

function postersRoot() {
  return path.join(path.dirname(jobsRoot()), "posters")
}

function existingImage(file) {
  try {
    if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return path.resolve(file)
  } catch { /* 这张用不了就换下一张 */ }
  return ""
}

function coverPoster(dir, record) {
  const pack = (() => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, "poster-pack.json"), "utf8")) } catch { return null }
  })()
  if (pack && pack.folder) {
    const folder = path.resolve(dir, pack.folder)
    const base = path.resolve(dir)
    if (folder === base || folder.startsWith(base + path.sep)) {
      for (const name of ["主图", "产品图", "详情图"]) {
        const place = path.join(folder, name)
        if (!fs.existsSync(place)) continue
        const shot = fs.readdirSync(place)
          .filter((item) => /\.(png|jpe?g|webp)$/i.test(item))
          .sort()[0]
        const file = shot && existingImage(path.join(place, shot))
        if (file) return file
      }
    }
  }
  let board = {}
  try { board = JSON.parse(fs.readFileSync(path.join(dir, "poster-board.json"), "utf8")) } catch { board = {} }
  const root = postersRoot()
  const preferred = ["front", "scene", "white", "angle", "point", "hero"]
  const slots = []
  for (const id of preferred) {
    const hit = (board.mains || []).find((item) => item && item.id === id)
      || (board.details || []).find((item) => item && item.id === id)
    if (hit) slots.push(hit)
  }
  for (const item of [...(board.mains || []), ...(board.details || [])]) {
    if (item && !slots.some((slot) => slot.path === item.path)) slots.push(item)
  }
  for (const item of slots) {
    const file = existingImage(path.join(root, String(item && item.path || "")))
    if (file) return file
  }
  for (const rel of board.sources || []) {
    const file = existingImage(path.join(root, String(rel || "")))
    if (file) return file
  }
  return ""
}

const jsonCache = new Map()

function readJson(file) {
  const stat = fs.statSync(file)
  const hit = jsonCache.get(file)
  if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.value
  const value = JSON.parse(fs.readFileSync(file, "utf8"))
  jsonCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, value })
  return value
}

function listJobs() {
  const tasks = readTasks()
  const items = []
  for (const dir of jobDirectories()) {
    try {
      const record = readJson(path.join(dir, "result.json"))
      const resultStat = fs.statSync(path.join(dir, "result.json"))
      const scriptPath = path.join(dir, "script.json")
      const edited = fs.existsSync(scriptPath)
      const updated = edited ? Math.max(resultStat.mtimeMs, fs.statSync(scriptPath).mtimeMs) : resultStat.mtimeMs
      const frame = (record.frames || []).find((item) => item && item.path && fs.existsSync(item.path))
      const posterCover = !frame && record.poster ? coverPoster(dir, record) : ""
      const cover = frame || posterCover ? "" : coverFilm(dir, record, tasks)
      const coverPath = frame ? frame.path : (posterCover || cover)
      if (coverPath) allowSource(coverPath)
      let lines = Array.isArray(record.lines) ? record.lines.length : 0
      const transcriptPath = path.join(dir, "transcript.json")
      if (record.blank) {
        try {
          const draft = readJson(scriptPath)
          lines = Array.isArray(draft.segments) ? draft.segments.length : 0
        } catch { lines = 0 }
      } else if (fs.existsSync(transcriptPath)) {
        try {
          const transcript = readJson(transcriptPath)
          const spoken = spokenLines(transcript, record.boundaries, record.probe && record.probe.duration)
          if (spoken.length) lines = spoken.length
        } catch { /* 列表仍用分析时记下的段数 */ }
      }
      items.push({
        id: record.id,
        name: String(record.name || "").trim(),
        title: projectTitle(record),
        duration: record.probe && record.probe.duration,
        blank: !!record.blank,
        poster: !!record.poster,
        long: !!record.long,
        free: !!record.free,
        lines,
        stage: projectStage(dir, record, tasks),
        frame: coverPath
          ? (/\.mp4$/i.test(coverPath)
            ? `pianxi://frame/?path=${encodeURIComponent(coverPath)}#t=0.1`
            : `pianxi://frame/?path=${encodeURIComponent(coverPath)}`)
          : "",
        edited,
        updated,
      })
    } catch {
      continue
    }
  }
  items.sort((a, b) => b.updated - a.updated)
  return items
}

function renameJob(id, name) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const file = path.join(dir, "result.json")
  const record = JSON.parse(fs.readFileSync(file, "utf8"))
  record.name = String(name || "").trim().slice(0, 80)
  fs.writeFileSync(file, JSON.stringify(record, null, 2))
  return record.name
}

function deleteJob(id) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这条记录")
  fs.rmSync(dir, { recursive: true, force: true })
}

module.exports = {
  presentRecord,
  projectTitle,
  recordFromDir,
  latestRecord,
  listJobs,
  renameJob,
  deleteJob,
}
