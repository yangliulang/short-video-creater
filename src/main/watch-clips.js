const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { downloadFromPage } = require("../analysis/browser-download")
const { allowSource } = require("./protocol")

const PAGE_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

function storeFile() {
  return path.join(app.getPath("userData"), "watch-clips.json")
}

function clipsDir() {
  return path.join(app.getPath("userData"), "watch-clips")
}

function readAll() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), "utf8"))
    return Array.isArray(data.clips) ? data.clips : []
  } catch {
    return []
  }
}

function sameDay(iso, now) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  return date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
}

function clipFile(id) {
  return path.join(clipsDir(), `${id}.mp4`)
}

function present(clip) {
  const file = clipFile(clip.id)
  allowSource(file)
  return {
    id: clip.id,
    title: clip.title || "",
    accountName: clip.accountName || "",
    videoUrl: clip.videoUrl || "",
    heat: clip.heat || "",
    collectedAt: clip.collectedAt,
    duration: clip.duration || 0,
    url: `pianxi://frame/?path=${encodeURIComponent(file)}`,
  }
}

function clipForAnalysis(id) {
  const clip = readAll().find((item) => item.id === String(id || ""))
  if (!clip) return null
  const file = clipFile(clip.id)
  if (!fs.existsSync(file)) return null
  allowSource(file)
  return {
    id: clip.id,
    title: clip.title || "",
    accountName: clip.accountName || "",
    file,
  }
}

function listTodayClips(now = new Date()) {
  return readAll()
    .filter((clip) => sameDay(clip.collectedAt, now) && fs.existsSync(clipFile(clip.id)))
    .sort((a, b) => String(b.collectedAt).localeCompare(String(a.collectedAt)))
    .map(present)
}

async function collectClip(input, onStatus) {
  const videoUrl = String(input && input.videoUrl || "").trim()
  let parsed
  try { parsed = new URL(videoUrl) } catch { parsed = null }
  if (!parsed || parsed.protocol !== "https:" || !/(^|\.)douyin\.com$/i.test(parsed.hostname) || !/^\/video\/\d+/.test(parsed.pathname)) {
    throw new Error("这条作品的地址不对，没法下载。")
  }
  const id = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const file = clipFile(id)
  const saved = await downloadFromPage(parsed.toString(), file, onStatus, {
    partition: "persist:pianxi-douyin",
    userAgent: PAGE_AGENT,
  })
  const clip = {
    id,
    title: String(input.title || "").replace(/\s+/g, " ").trim().slice(0, 180),
    accountName: String(input.accountName || "").trim().slice(0, 40),
    videoUrl: parsed.toString(),
    heat: String(input.heat || "").trim().slice(0, 24),
    collectedAt: new Date().toISOString(),
    duration: saved.duration,
  }
  const clips = readAll()
  clips.unshift(clip)
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
  fs.writeFileSync(storeFile(), JSON.stringify({ clips: clips.slice(0, 200) }, null, 2))
  return present(clip)
}

module.exports = { listTodayClips, collectClip, clipForAnalysis }
