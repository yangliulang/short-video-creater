const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")
const { app } = require("electron")

const LIMIT = 200
const INPUT_YUAN_PER_MILLION = 3.2
const OUTPUT_YUAN_PER_MILLION = 16
const IMAGE_OUTPUT_YUAN = 0.13
const IMAGE_INPUT_YUAN = 0.05
const VIDEO_RATE = { "480p": 70, "720p": 70, "1080p": 77, "4k": 31 }
const VIDEO_SIZE = { "480p": [480, 854], "720p": [720, 1280], "1080p": [1080, 1920], "4k": [2160, 3840] }

function billFile() {
  return path.join(app.getPath("userData"), "bill.json")
}

function readStore() {
  try {
    const data = JSON.parse(fs.readFileSync(billFile(), "utf8"))
    const entries = Array.isArray(data.entries) ? data.entries : []
    const dismissed = Array.isArray(data.dismissed)
      ? data.dismissed.map((file) => path.resolve(String(file || ""))).filter(Boolean)
      : []
    return { entries, dismissed }
  } catch {
    return { entries: [], dismissed: [] }
  }
}

function writeStore(entries, dismissed) {
  fs.mkdirSync(path.dirname(billFile()), { recursive: true })
  fs.writeFileSync(billFile(), JSON.stringify({
    entries: entries.slice(0, LIMIT),
    dismissed: dismissed.slice(-500),
  }, null, 2))
}

function readBills() {
  return readStore().entries
}

function writeBills(entries) {
  writeStore(entries, readStore().dismissed)
}

function wantedIds(ids) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(raw || "").trim()
    if (!id || id.length > 400 || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= LIMIT) break
  }
  return out
}

function rememberDismissed(dismissed, item) {
  const file = item && item.file ? path.resolve(String(item.file)) : ""
  if (file && !dismissed.includes(file)) dismissed.push(file)
  return dismissed
}

function dropBills(ids) {
  const drop = new Set(wantedIds(ids))
  const store = readStore()
  if (!drop.size) return listBills()
  const dismissed = store.dismissed.slice()
  const next = []
  for (const item of store.entries) {
    if (!drop.has(String(item && item.id || ""))) {
      next.push(item)
      continue
    }
    rememberDismissed(dismissed, item)
  }
  writeStore(next, dismissed)
  return listBills()
}

function clearBills() {
  const store = readStore()
  const dismissed = store.dismissed.slice()
  for (const item of store.entries) rememberDismissed(dismissed, item)
  writeStore([], dismissed)
  return listBills()
}

function textCharge(usage) {
  const input = Number(usage && (usage.prompt_tokens || usage.input_tokens)) || 0
  const output = Number(usage && (usage.completion_tokens || usage.output_tokens)) || 0
  if (!input && !output) return null
  return {
    yuan: (input * INPUT_YUAN_PER_MILLION + output * OUTPUT_YUAN_PER_MILLION) / 1000000,
    basis: "用量",
    billNote: `输入 ${input}，输出 ${output}`,
  }
}

function imageCharge(withReference) {
  return {
    yuan: withReference ? IMAGE_OUTPUT_YUAN + IMAGE_INPUT_YUAN : IMAGE_OUTPUT_YUAN,
    basis: "按张",
    billNote: withReference ? "出图，带了参考图" : "出图",
  }
}

function videoYuan(resolution, seconds) {
  const size = VIDEO_SIZE[resolution] || VIDEO_SIZE["720p"]
  const rate = VIDEO_RATE[resolution] || VIDEO_RATE["720p"]
  const tokens = size[0] * size[1] * 24 * Number(seconds) / 1024
  return tokens * rate / 1000000
}

function rememberBill(entry) {
  try {
    const yuan = Number(entry && entry.yuan) || 0
    const item = {
      id: `bill-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: entry && entry.at ? String(entry.at) : new Date().toISOString(),
      name: String(entry && entry.name || "模型调用").slice(0, 40),
      ok: !!(entry && entry.ok),
      yuan: yuan > 0 ? yuan : 0,
      basis: String(entry && entry.basis || (yuan > 0 ? "用量" : "未计费")).slice(0, 12),
      note: String(entry && entry.note || "").replace(/\s+/g, " ").trim().slice(0, 160),
      file: entry && entry.file ? path.resolve(String(entry.file)) : "",
    }
    const list = readBills()
    list.unshift(item)
    writeBills(list)
    return item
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
    return seconds ? { resolution, duration } : null
  } catch {
    return null
  }
}

function filmTitle(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
    return String(data.name || "").trim() || "未命名片子"
  } catch {
    return "未命名片子"
  }
}

function seedFilms() {
  const root = path.join(app.getPath("userData"), "jobs")
  if (!fs.existsSync(root)) return
  const store = readStore()
  const entries = store.entries
  const skipped = new Set(store.dismissed)
  const known = new Set(entries.map((item) => item.file).filter(Boolean).map((file) => path.resolve(file)))
  let changed = false
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name)
    const films = path.join(dir, "films")
    if (!fs.existsSync(films)) continue
    const title = filmTitle(dir)
    for (const file of fs.readdirSync(films)) {
      if (!file.toLowerCase().endsWith(".mp4")) continue
      const video = path.resolve(films, file)
      if (known.has(video) || skipped.has(video) || !fs.statSync(video).isFile()) continue
      const shape = probeFilm(video)
      if (!shape) continue
      const yuan = videoYuan(shape.resolution, shape.duration)
      if (!(yuan > 0)) continue
      entries.push({
        id: `bill-film-${name}-${path.basename(file, path.extname(file))}`,
        at: fs.statSync(video).mtime.toISOString(),
        name: "生成视频",
        ok: true,
        yuan,
        basis: "按时长",
        note: `${title} · ${shape.duration} 秒 · ${shape.resolution}`,
        file: video,
      })
      known.add(video)
      changed = true
    }
  }
  if (!changed) return
  entries.sort((a, b) => String(b.at).localeCompare(String(a.at)))
  writeBills(entries)
}

function roundYuan(yuan) {
  return Math.round(Number(yuan) * 10000) / 10000
}

function listBills() {
  seedFilms()
  const entries = readBills().map((item) => ({
    id: item.id,
    at: item.at,
    name: item.name,
    ok: !!item.ok,
    yuan: roundYuan(item.yuan),
    basis: item.basis || "未计费",
    note: item.note || "",
  }))
  const kinds = []
  for (const item of entries) {
    if (!(item.yuan > 0)) continue
    let kind = kinds.find((row) => row.name === item.name)
    if (!kind) {
      kind = { name: item.name, yuan: 0, count: 0 }
      kinds.push(kind)
    }
    kind.yuan = roundYuan(kind.yuan + item.yuan)
    kind.count += 1
  }
  kinds.sort((a, b) => b.yuan - a.yuan)
  const total = roundYuan(entries.reduce((sum, item) => sum + (item.yuan > 0 ? item.yuan : 0), 0))
  const charged = entries.filter((item) => item.yuan > 0).length
  return { total, charged, count: entries.length, kinds, entries }
}

module.exports = { rememberBill, listBills, dropBills, clearBills, textCharge, imageCharge }
