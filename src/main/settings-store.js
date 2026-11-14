const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { defaultHypitPath } = require("../analysis/hypit")

function settingsFile() {
  return path.join(app.getPath("userData"), "settings.json")
}

function readSettings() {
  const fallback = { hypitPath: defaultHypitPath(), arkKey: "" }
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"))
    return {
      hypitPath: saved.hypitPath || fallback.hypitPath,
      arkKey: saved.arkKey || "",
    }
  } catch {
    return fallback
  }
}

function writeSettings(next) {
  const current = readSettings()
  const incoming = next && typeof next === "object" ? next : {}
  const arkKey = Object.prototype.hasOwnProperty.call(incoming, "arkKey")
    ? String(incoming.arkKey || "").trim()
    : String(current.arkKey || "").trim()
  const hypitPath = Object.prototype.hasOwnProperty.call(incoming, "hypitPath")
    ? String(incoming.hypitPath || "").trim()
    : String(current.hypitPath || "").trim()
  if (!arkKey) throw new Error("先填上方舟 API Key。")
  if (!hypitPath) throw new Error("先填上 Hypit 路径。")
  const saved = { hypitPath, arkKey }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(saved, null, 2), { mode: 0o600 })
  return saved
}

module.exports = { readSettings, writeSettings }
