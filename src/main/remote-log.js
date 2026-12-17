const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { resolveJob, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { rememberBill } = require("./bill")

const LIMIT = 200

function logFile() {
  return path.join(app.getPath("userData"), "remote-log.json")
}

function scrub(text) {
  return String(text || "")
    .replace(/ark-[A-Za-z0-9_-]+/g, "ark-…")
    .replace(/Bearer\s+\S+/gi, "Bearer …")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500)
}

function keepBlock(text, limit) {
  return String(text || "")
    .replace(/ark-[A-Za-z0-9_-]+/g, "ark-…")
    .replace(/Bearer\s+\S+/gi, "Bearer …")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, limit)
}

function emptySent() {
  return { prompt: "", kind: "", quality: "", images: [] }
}

function cleanImage(item) {
  const url = String(item && item.url || "")
  return {
    label: scrub(item && item.label).slice(0, 80),
    detail: scrub(item && item.detail).slice(0, 120),
    url: url.startsWith("pianxi://") ? url : "",
  }
}

function cleanSent(sent) {
  if (!sent || typeof sent !== "object") return emptySent()
  const images = (Array.isArray(sent.images) ? sent.images : []).slice(0, 30).map(cleanImage).filter((item) => item.label || item.url)
  return {
    prompt: keepBlock(sent.prompt, 20000),
    kind: scrub(sent.kind).slice(0, 40),
    quality: scrub(sent.quality).slice(0, 40),
    images,
  }
}

function scriptPools(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"))
    return []
      .concat(data.characters || [], data.scenes || [], data.products || [])
      .filter((item) => item && String(item.name || "").trim())
  } catch {
    return []
  }
}

function jobImageUrl(dir, item, nth) {
  const gallery = Array.isArray(item.images) ? item.images.filter(Boolean) : []
  const rel = nth ? gallery[nth - 1] || "" : (item.image || gallery[0] || "")
  const file = rel ? fileInside(dir, rel) : ""
  return file ? frameUrl(file) : ""
}

function castImageUrl(name) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "cast", "cast.json"), "utf8"))
    const role = (data.roles || []).find((item) => String(item.name || "").trim() === name)
    const look = role && Array.isArray(role.looks) && role.looks.find((item) => item && item.file)
    const preview = look
      ? { file: look.file }
      : (role && ((Array.isArray(role.previews) && role.previews[0]) || role.preview))
    const file = preview ? path.join(app.getPath("userData"), "cast", "images", path.basename(String(preview.file || ""))) : ""
    if (!file || !fs.existsSync(file)) return ""
    allowSource(file)
    return frameUrl(file)
  } catch {
    return ""
  }
}

function imageFromNote(jobId, text) {
  const name = (String(text || "").match(/「([^」]+)」/) || [])[1] || ""
  const nth = (String(text || "").match(/第\s*(\d+)\s*张/) || [])[1]
  const view = (String(text || "").match(/的(正面|侧面|半侧面)/) || [])[1] || ""
  if (text.startsWith("固定角色") && name) {
    return { label: name, detail: "固定角色", url: castImageUrl(name) }
  }
  const dir = resolveJob(jobId)
  const item = dir ? scriptPools(dir).find((entry) => entry.name === name) : null
  const kind = text.startsWith("产品素材") ? "产品素材" : text.startsWith("场景") ? "场景" : text.startsWith("人物") ? "人物" : ""
  return {
    label: name || kind || "参考图",
    detail: nth ? `第 ${nth} 张` : kind,
    url: item ? jobImageUrl(dir, item, nth ? Number(nth) : 0) : "",
  }
}

function sentFromHistory(item) {
  if (!item || item.name !== "生成视频") return emptySent()
  let tasks = []
  try { tasks = require("./film-tasks").readTasks() } catch { tasks = [] }
  const id = String(item.id || "").replace(/^log-/, "")
  const task = tasks.find((entry) => entry.id === id)
  if (!task) return emptySent()
  const prompt = String(task.prompt || "")
  const images = []
  const pattern = /@图像(\d+) 是([^\n。]+)。/g
  let match = pattern.exec(prompt)
  while (match) {
    images.push(imageFromNote(task.jobId, match[2].trim()))
    match = pattern.exec(prompt)
  }
  return cleanSent({
    prompt,
    quality: task.resolution || "",
    images,
  })
}

function presentLog(item) {
  const stored = item && item.sent ? cleanSent(item.sent) : emptySent()
  const hasStored = stored.prompt || stored.kind || stored.quality || stored.images.length
  return { ...item, sent: hasStored ? stored : sentFromHistory(item) }
}

function endpointOf(url) {
  try {
    const parsed = new URL(String(url || ""))
    return `${parsed.host}${parsed.pathname}`
  } catch {
    return scrub(url).slice(0, 180)
  }
}

function readLogs() {
  try {
    const data = JSON.parse(fs.readFileSync(logFile(), "utf8"))
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function rememberRemote(entry) {
  try {
    const item = {
      id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      name: scrub(entry && entry.name) || "远程调用",
      ok: !!(entry && entry.ok),
      status: Number(entry && entry.status) || 0,
      model: scrub(entry && entry.model),
      endpoint: endpointOf(entry && entry.url),
      ms: Math.max(0, Number(entry && entry.ms) || 0),
      detail: scrub(entry && entry.detail),
      note: scrub(entry && entry.note),
      sent: cleanSent(entry && entry.sent),
    }
    const list = readLogs()
    list.unshift(item)
    fs.mkdirSync(path.dirname(logFile()), { recursive: true })
    fs.writeFileSync(logFile(), JSON.stringify(list.slice(0, LIMIT), null, 2))
    return item
  } catch {
    return null
  }
}

function listRemoteLogs() {
  return readLogs().map(presentLog)
}

function wantedIds(ids) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(raw || "").trim()
    if (!id || id.length > 400 || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= 200) break
  }
  return out
}

function dropRemoteLogs(ids) {
  const drop = new Set(wantedIds(ids))
  if (!drop.size) return listRemoteLogs()
  const next = readLogs().filter((item) => !drop.has(String(item && item.id || "")))
  if (next.length) {
    fs.mkdirSync(path.dirname(logFile()), { recursive: true })
    fs.writeFileSync(logFile(), JSON.stringify(next.slice(0, LIMIT), null, 2))
  } else {
    try { fs.unlinkSync(logFile()) } catch { /* 本来就是空的 */ }
  }
  return listRemoteLogs()
}

function clearRemoteLogs() {
  try { fs.unlinkSync(logFile()) } catch { /* 本来就是空的 */ }
  return []
}

function settleBill(meta, state, ok) {
  if (state && state.skipBill) return
  const yuan = Number(state && state.yuan)
  const charged = Number.isFinite(yuan) && yuan > 0
  rememberBill({
    name: meta && meta.name,
    ok,
    yuan: charged ? yuan : 0,
    basis: charged ? (state && state.basis) : "未计费",
    note: (state && state.billNote) || (state && state.note) || (meta && meta.note) || "",
    file: state && state.file || "",
  })
}

async function trackRemote(meta, run) {
  const started = Date.now()
  const state = { status: 0, note: meta && meta.note || "", detail: "" }
  const patch = (next) => Object.assign(state, next || {})
  try {
    const result = await run(patch)
    rememberRemote({
      ...meta,
      ok: true,
      status: state.status,
      note: state.note,
      detail: state.detail || "完成了",
      ms: Date.now() - started,
    })
    settleBill(meta, state, true)
    return result
  } catch (error) {
    rememberRemote({
      ...meta,
      ok: false,
      status: state.status || (error && error.status) || 0,
      note: state.note,
      detail: state.detail || (error && error.message) || "没有完成",
      ms: Date.now() - started,
    })
    settleBill(meta, state, false)
    throw error
  }
}

module.exports = { rememberRemote, listRemoteLogs, dropRemoteLogs, clearRemoteLogs, trackRemote }
