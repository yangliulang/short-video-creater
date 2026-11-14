const fs = require("fs")
const path = require("path")
const { writeReport, spokenLines, withFrames } = require("../analysis/report")
const { applyStories } = require("../analysis/story")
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
      story: String(line.story || "").trim(),
      frame: line.framePath ? `pianxi://frame/?path=${encodeURIComponent(line.framePath)}` : "",
    })),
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
      strengths: Array.isArray(record.review && record.review.strengths) ? record.review.strengths : [],
      weaknesses: Array.isArray(record.review && record.review.weaknesses) ? record.review.weaknesses : [],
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
  const documents = writeReport({ ...record, lines: lines.length ? lines : record.lines })
  return presentRecord({ ...record, ...documents, lines: lines.length ? lines : record.lines })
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

function projectStage(dir, record) {
  const scriptPath = path.join(dir, "script.json")
  let draft = {}
  if (fs.existsSync(scriptPath)) {
    try { draft = JSON.parse(fs.readFileSync(scriptPath, "utf8")) } catch { draft = {} }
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

function coverFilm(dir, record, tasks) {
  const films = path.join(dir, "films")
  if (!fs.existsSync(films)) return ""
  const files = fs.readdirSync(films).filter((name) => name.toLowerCase().endsWith(".mp4") && fs.statSync(path.join(films, name)).isFile())
  if (!files.length) return ""
  const jobId = String(record.id || path.basename(dir))
  const known = tasks.filter((task) => {
    const video = task && task.video && path.resolve(task.video)
    if (!video || !fs.existsSync(video) || !fs.statSync(video).isFile()) return false
    return String(task.jobId || "") === jobId || video.startsWith(path.resolve(films) + path.sep)
  })
  known.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))
  if (known[0]) return path.resolve(known[0].video)
  const ranked = files.map((name) => path.join(films, name))
  ranked.sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs)
  return ranked[0] || ""
}

function listJobs() {
  const tasks = readTasks()
  const items = []
  for (const dir of jobDirectories()) {
    try {
      const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
      const resultStat = fs.statSync(path.join(dir, "result.json"))
      const scriptPath = path.join(dir, "script.json")
      const edited = fs.existsSync(scriptPath)
      const updated = edited ? Math.max(resultStat.mtimeMs, fs.statSync(scriptPath).mtimeMs) : resultStat.mtimeMs
      const frame = (record.frames || []).find((item) => item && item.path && fs.existsSync(item.path))
      const cover = frame ? "" : coverFilm(dir, record, tasks)
      let lines = Array.isArray(record.lines) ? record.lines.length : 0
      const transcriptPath = path.join(dir, "transcript.json")
      if (record.blank) {
        try {
          const draft = JSON.parse(fs.readFileSync(scriptPath, "utf8"))
          lines = Array.isArray(draft.segments) ? draft.segments.length : 0
        } catch { lines = 0 }
      } else if (fs.existsSync(transcriptPath)) {
        try {
          const transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"))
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
        lines,
        stage: projectStage(dir, record),
        frame: frame
          ? `pianxi://frame/?path=${encodeURIComponent(frame.path)}`
          : (cover ? `pianxi://frame/?path=${encodeURIComponent(cover)}#t=0.1` : ""),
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
