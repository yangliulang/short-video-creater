const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { defaultHypitPath } = require("../analysis/hypit")

function settingsFile() {
  return path.join(app.getPath("userData"), "settings.json")
}

function defaultLibraryPath() {
  return app.getPath("userData")
}

function normalizeLibraryPath(value) {
  return String(value || "").trim()
}

function resolveLibraryRoot(value) {
  const custom = normalizeLibraryPath(value)
  if (!custom) return defaultLibraryPath()
  const resolved = path.resolve(custom)
  fs.mkdirSync(resolved, { recursive: true })
  return resolved
}

function readSettings() {
  const fallback = { hypitPath: defaultHypitPath(), arkKey: "", libraryPath: "", speechKey: "", speechCloneKey: "", speechSpeaker: "" }
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"))
    return {
      hypitPath: saved.hypitPath || fallback.hypitPath,
      arkKey: saved.arkKey || "",
      libraryPath: normalizeLibraryPath(saved.libraryPath),
      speechKey: String(saved.speechKey || "").trim(),
      speechCloneKey: String(saved.speechCloneKey || "").trim(),
      speechSpeaker: String(saved.speechSpeaker || "").trim(),
    }
  } catch {
    return fallback
  }
}

function presentSettings() {
  const settings = readSettings()
  return {
    ...settings,
    libraryRoot: resolveLibraryRoot(settings.libraryPath),
    defaultLibraryPath: defaultLibraryPath(),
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
  const libraryPath = Object.prototype.hasOwnProperty.call(incoming, "libraryPath")
    ? normalizeLibraryPath(incoming.libraryPath)
    : normalizeLibraryPath(current.libraryPath)
  const speechKey = Object.prototype.hasOwnProperty.call(incoming, "speechKey")
    ? String(incoming.speechKey || "").trim()
    : String(current.speechKey || "").trim()
  const speechCloneKey = Object.prototype.hasOwnProperty.call(incoming, "speechCloneKey")
    ? String(incoming.speechCloneKey || "").trim()
    : String(current.speechCloneKey || "").trim()
  const speechSpeaker = Object.prototype.hasOwnProperty.call(incoming, "speechSpeaker")
    ? String(incoming.speechSpeaker || "").trim()
    : String(current.speechSpeaker || "").trim()
  if (!arkKey) throw new Error("先填上方舟 API Key。")
  if (!hypitPath) throw new Error("先填上 Hypit 路径。")
  if (speechSpeaker && !/^[\w-]{2,80}$/.test(speechSpeaker)) {
    throw new Error("音色 ID 只能是字母、数字、下划线或横线。")
  }
  if (libraryPath) {
    const resolved = path.resolve(libraryPath)
    try {
      fs.mkdirSync(resolved, { recursive: true })
      if (!fs.statSync(resolved).isDirectory()) throw new Error("bad")
    } catch {
      throw new Error("这个保存地址没法用，换一个文件夹。")
    }
  }
  const saved = { hypitPath, arkKey, libraryPath, speechKey, speechCloneKey, speechSpeaker }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(saved, null, 2), { mode: 0o600 })
  return presentSettings()
}

module.exports = {
  readSettings,
  writeSettings,
  presentSettings,
  defaultLibraryPath,
  resolveLibraryRoot,
}
