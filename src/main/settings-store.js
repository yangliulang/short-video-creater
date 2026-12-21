const fs = require("fs")
const path = require("path")
const { app } = require("electron")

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

function modelId(value) {
  const id = String(value || "").trim()
  return /^[\w.-]{4,120}$/.test(id) ? id : ""
}

function catalogList(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    const id = modelId(item && item.id)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const status = item && item.status === "Retiring" ? "Retiring" : item && item.status === "Published" ? "Published" : ""
    const opened = item && item.opened === true ? true : item && item.opened === false ? false : null
    out.push({ id, name: String(item && item.name || id).slice(0, 120), status, opened })
    if (out.length >= 80) break
  }
  return out
}

function catalogOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return {
    language: catalogList(value.language),
    image: catalogList(value.image),
    video: catalogList(value.video),
  }
}

function readSettings() {
  const fallback = {
    arkKey: "",
    libraryPath: "",
    speechKey: "",
    speechCloneKey: "",
    speechSpeaker: "",
    arkLanguageModel: "",
    arkImageModel: "",
    arkVideoModel: "",
    arkChatThinking: false,
    arkCatalog: null,
  }
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"))
    return {
      arkKey: saved.arkKey || "",
      libraryPath: normalizeLibraryPath(saved.libraryPath),
      speechKey: String(saved.speechKey || "").trim(),
      speechCloneKey: String(saved.speechCloneKey || "").trim(),
      speechSpeaker: String(saved.speechSpeaker || "").trim(),
      arkLanguageModel: modelId(saved.arkLanguageModel),
      arkImageModel: modelId(saved.arkImageModel),
      arkVideoModel: modelId(saved.arkVideoModel),
      arkChatThinking: saved.arkChatThinking === true,
      arkCatalog: catalogOf(saved.arkCatalog),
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
  const arkLanguageModel = Object.prototype.hasOwnProperty.call(incoming, "arkLanguageModel")
    ? modelId(incoming.arkLanguageModel)
    : modelId(current.arkLanguageModel)
  const arkImageModel = Object.prototype.hasOwnProperty.call(incoming, "arkImageModel")
    ? modelId(incoming.arkImageModel)
    : modelId(current.arkImageModel)
  const arkVideoModel = Object.prototype.hasOwnProperty.call(incoming, "arkVideoModel")
    ? modelId(incoming.arkVideoModel)
    : modelId(current.arkVideoModel)
  const arkChatThinking = Object.prototype.hasOwnProperty.call(incoming, "arkChatThinking")
    ? incoming.arkChatThinking === true
    : current.arkChatThinking === true
  const keyChanged = arkKey !== String(current.arkKey || "").trim()
  const arkCatalog = keyChanged
    ? null
    : Object.prototype.hasOwnProperty.call(incoming, "arkCatalog")
      ? catalogOf(incoming.arkCatalog)
      : catalogOf(current.arkCatalog)
  if (!arkKey) throw new Error("先填上方舟 API Key。")
  if (speechSpeaker && !/^[\w-]{2,80}$/.test(speechSpeaker)) {
    throw new Error("音色 ID 只能是字母、数字、下划线或横线。")
  }
  if (libraryPath) {
    const resolved = path.resolve(libraryPath)
    try {
      fs.mkdirSync(resolved, { recursive: true })
      if (!fs.statSync(resolved).isDirectory()) throw new Error("bad")
    } catch {
      throw new Error("这个素材保存地址没法用，换一个文件夹。")
    }
  }
  const saved = { arkKey, libraryPath, speechKey, speechCloneKey, speechSpeaker, arkLanguageModel, arkImageModel, arkVideoModel, arkChatThinking, arkCatalog }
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
