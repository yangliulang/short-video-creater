const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { allowSource } = require("./protocol")

const IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"])

function storeFile() {
  return path.join(app.getPath("userData"), "live-global-banner.json")
}

function readPath() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), "utf8"))
    return String(data && data.path || "")
  } catch {
    return ""
  }
}

function realImage(file) {
  const raw = String(file || "").trim()
  if (!raw) return ""
  try {
    const abs = fs.realpathSync(raw)
    if (!fs.statSync(abs).isFile()) return ""
    if (!IMAGE.has(path.extname(abs).toLowerCase())) return ""
    return abs
  } catch {
    return ""
  }
}

function present(file) {
  const abs = realImage(file)
  if (!abs) return null
  allowSource(abs)
  return {
    path: abs,
    name: path.basename(abs),
    url: `pianxi://frame/?path=${encodeURIComponent(abs)}`,
  }
}

function presentGlobalBanner() {
  return present(readPath())
}

function keepGlobalBanner(file) {
  const saved = present(file)
  if (!saved) throw new Error("这张横幅打不开。")
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
  fs.writeFileSync(storeFile(), JSON.stringify({ path: saved.path }))
  return saved
}

module.exports = { presentGlobalBanner, keepGlobalBanner }
