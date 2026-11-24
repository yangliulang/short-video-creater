const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { resolveJob, presentImage, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { createBlankJob } = require("./script-store")
const { filmTask } = require("./film-tasks")
const { generateFilm } = require("./ark-video")
const { generateStill, castPixels } = require("./ark-images")
const { imageCharge } = require("./bill")

const LENGTHS = [5, 10, 15, 20, 25, 30]
const RATIOS = ["9:16", "16:9", "1:1"]
const KINDS = ["video", "image"]
const TIERS = ["1K", "1.5K", "2K"]
const COUNTS = [1, 2, 3, 4]

function storePath() {
  return path.join(app.getPath("userData"), "free-video.json")
}

function emptyState() {
  return { jobId: "", kind: "video", seconds: 15, ratio: "9:16", tier: "2K", count: 1, turns: [] }
}

function readState() {
  try {
    const data = JSON.parse(fs.readFileSync(storePath(), "utf8"))
    const state = emptyState()
    state.jobId = String(data.jobId || "")
    state.kind = data.kind === "image" ? "image" : "video"
    state.seconds = LENGTHS.includes(Number(data.seconds)) ? Number(data.seconds) : 15
    state.ratio = RATIOS.includes(data.ratio) ? data.ratio : "9:16"
    state.tier = TIERS.includes(data.tier) ? data.tier : "2K"
    state.count = COUNTS.includes(Number(data.count)) ? Number(data.count) : 1
    state.turns = (Array.isArray(data.turns) ? data.turns : []).slice(-40).map((item) => {
      const results = (Array.isArray(item && item.results) ? item.results : (item && item.result ? [item.result] : []))
        .map((file) => String(file || "")).filter(Boolean).slice(0, 4)
      return {
        id: String(item && item.id || ""),
        kind: item && item.kind === "image" ? "image" : "video",
        text: String(item && item.text || "").slice(0, 2000),
        images: (Array.isArray(item && item.images) ? item.images : []).slice(0, 6).map((file) => String(file || "")).filter(Boolean),
        result: results[0] || "",
        results,
        tier: TIERS.includes(item && item.tier) ? item.tier : "2K",
        count: COUNTS.includes(Number(item && item.count)) ? Number(item.count) : Math.max(1, results.length || 1),
        taskId: String(item && item.taskId || ""),
        seconds: LENGTHS.includes(Number(item && item.seconds)) ? Number(item.seconds) : state.seconds,
        ratio: RATIOS.includes(item && item.ratio) ? item.ratio : state.ratio,
        createdAt: String(item && item.createdAt || ""),
      }
    }).filter((item) => item.id && item.text)
    return state
  } catch {
    return emptyState()
  }
}

function writeState(state) {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify(state, null, 2))
}

function ensureJob(state) {
  if (state.jobId && resolveJob(state.jobId)) return state.jobId
  const created = createBlankJob("纯生成视频")
  const dir = resolveJob(created.id)
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  record.free = true
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(record, null, 2))
  state.jobId = created.id
  writeState(state)
  return created.id
}

function videoFile(task) {
  if (!task) return ""
  if (task.plain && fs.existsSync(task.plain)) return task.plain
  if (task.video && fs.existsSync(task.video)) return task.video
  return ""
}

function moneyText(yuan) {
  const value = Number(yuan) || 0
  if (value <= 0) return "0 元"
  if (value < 0.01) return "不到 0.01 元"
  return `${value.toFixed(2)} 元`
}

function presentTurn(dir, turn) {
  const images = turn.images.map((rel) => presentImage(dir, rel)).filter(Boolean)
  if (turn.kind === "image") {
    const rels = Array.isArray(turn.results) && turn.results.length ? turn.results : (turn.result ? [turn.result] : [])
    const shots = rels.map((rel) => presentImage(dir, rel)).filter(Boolean)
    const partial = shots.length && turn.count && shots.length < turn.count
    return {
      id: turn.id,
      kind: "image",
      text: turn.text,
      images,
      seconds: 0,
      ratio: turn.ratio,
      tier: turn.tier || "2K",
      count: turn.count || shots.length || 1,
      createdAt: turn.createdAt,
      taskId: "",
      status: shots.length ? "succeeded" : "failed",
      label: shots.length ? (partial ? `生成了 ${shots.length} 张，剩下的没有生成。` : "图好了。") : "图没有留下来。",
      imageUrl: shots[0] ? shots[0].url : "",
      imageUrls: shots.map((shot) => shot.url),
      results: shots,
      videoUrl: "",
    }
  }
  const task = turn.taskId ? filmTask(turn.taskId) : null
  const file = videoFile(task)
  if (file) allowSource(file)
  return {
    id: turn.id,
    kind: "video",
    text: turn.text,
    images,
    seconds: turn.seconds,
    ratio: turn.ratio,
    createdAt: turn.createdAt,
    taskId: turn.taskId,
    status: task ? task.status : "",
    label: task ? task.label : "",
    imageUrl: "",
    imageUrls: [],
    videoUrl: file ? frameUrl(file) : "",
  }
}

function present(state) {
  const dir = state.jobId ? resolveJob(state.jobId) : ""
  return {
    jobId: state.jobId,
    kind: state.kind,
    seconds: state.seconds,
    ratio: state.ratio,
    tier: state.tier,
    count: state.count,
    lengths: LENGTHS,
    ratios: RATIOS,
    tiers: TIERS,
    counts: COUNTS,
    imageYuan: {
      plain: imageCharge(false).yuan,
      reference: imageCharge(true).yuan,
    },
    imageMoney: {
      plain: moneyText(imageCharge(false).yuan),
      reference: moneyText(imageCharge(true).yuan),
    },
    turns: dir ? state.turns.map((turn) => presentTurn(dir, turn)) : [],
  }
}

function loadFree() {
  return present(readState())
}

function saveFree(patch) {
  const state = readState()
  const input = patch && typeof patch === "object" ? patch : {}
  if (KINDS.includes(input.kind)) state.kind = input.kind
  if (LENGTHS.includes(Number(input.seconds))) state.seconds = Number(input.seconds)
  if (RATIOS.includes(input.ratio)) state.ratio = input.ratio
  if (TIERS.includes(input.tier)) state.tier = input.tier
  if (COUNTS.includes(Number(input.count))) state.count = Number(input.count)
  writeState(state)
  return present(state)
}

function addFreeImages(images) {
  const state = readState()
  const id = ensureJob(state)
  const dir = resolveJob(id)
  const saved = []
  for (const image of Array.isArray(images) ? images : []) {
    const rel = String(image && image.path || "").trim()
    if (!fileInside(dir, rel)) continue
    const shown = presentImage(dir, rel)
    if (shown) saved.push(shown)
  }
  return { jobId: id, images: saved }
}

function promptFor(text, images) {
  const lines = [String(text || "").trim()]
  if (images.length) {
    lines.push("")
    lines.push("附上的图按顺序当参考，画面按这些图的样子来。")
  }
  return lines.join("\n")
}

function imagePrompt(text, images, ratio, tier) {
  const size = castPixels(tier, ratio)
  const [width, height] = size.split("x")
  const lines = [String(text || "").trim(), "", `画面比例 ${ratio}，输出尺寸 ${width}×${height}。`]
  if (images.length) lines.push("按附上的参考图来画，比例和尺寸仍按上面的来。")
  return lines.join("\n")
}

async function generateFreeImage(state, dir, text, images, ratio, tier, count) {
  const files = images.map((rel) => fileInside(dir, rel)).filter(Boolean)
  const prompt = imagePrompt(text, images, ratio, tier)
  const size = castPixels(tier, ratio)
  const results = []
  let stopped = null
  for (let index = 0; index < count; index += 1) {
    const dest = path.join(dir, "refs", `free-${Date.now().toString(36)}-${index}.png`)
    try {
      await generateStill({
        prompt,
        referenceFiles: files,
        dest,
        size,
        name: "自由出图",
        kind: "自由创作",
        detail: count > 1 ? `第 ${index + 1} 张已保存` : "图已保存",
        emptyError: "先写下想生成什么。",
      })
      results.push(path.relative(dir, dest).split(path.sep).join("/"))
    } catch (error) {
      stopped = error
      break
    }
  }
  if (!results.length) throw stopped || new Error("图没有留下来。")
  state.turns.push({
    id: `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: "image",
    text,
    images,
    result: results[0],
    results,
    tier,
    count,
    taskId: "",
    seconds: 0,
    ratio,
    createdAt: new Date().toISOString(),
  })
  state.turns = state.turns.slice(-40)
  writeState(state)
  const shown = present(state)
  if (stopped) shown.warning = `生成了 ${results.length} 张，剩下的没有生成。`
  return shown
}

async function generateFree(input) {
  const text = String(input && input.text || "").trim().slice(0, 2000)
  if (!text) throw new Error("先写下想生成什么。")
  const state = readState()
  const id = ensureJob(state)
  const dir = resolveJob(id)
  const kind = input && input.kind === "image" ? "image" : "video"
  const seconds = LENGTHS.includes(Number(input && input.seconds)) ? Number(input.seconds) : state.seconds
  const ratio = RATIOS.includes(input && input.ratio) ? input.ratio : state.ratio
  const tier = TIERS.includes(input && input.tier) ? input.tier : state.tier
  const count = COUNTS.includes(Number(input && input.count)) ? Number(input.count) : state.count
  const images = (Array.isArray(input && input.images) ? input.images : []).slice(0, 6).map((rel) => String(rel || "").trim()).filter((rel) => fileInside(dir, rel))
  state.kind = kind
  state.seconds = seconds
  state.ratio = ratio
  state.tier = tier
  state.count = count
  if (kind === "image") return generateFreeImage(state, dir, text, images, ratio, tier, count)
  const created = await generateFilm(id, {
    prompt: promptFor(text, images),
    refs: images.map((rel) => ({ type: "job", path: rel, label: "参考", detail: "参考图" })),
    duration: seconds,
    ratio,
    resolution: "720p",
    name: "纯生成视频",
    version: text.replace(/\s+/g, " ").slice(0, 24),
    wait: false,
  })
  state.turns.push({
    id: `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: "video",
    text,
    images,
    taskId: created.id,
    seconds,
    ratio,
    createdAt: new Date().toISOString(),
  })
  state.turns = state.turns.slice(-40)
  writeState(state)
  return present(state)
}

module.exports = { loadFree, saveFree, addFreeImages, generateFree }
