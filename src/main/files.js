const fs = require("fs")
const path = require("path")
const { app } = require("electron")

function libraryRoot() {
  try {
    const { readSettings, resolveLibraryRoot } = require("./settings-store")
    return resolveLibraryRoot(readSettings().libraryPath)
  } catch {
    return app.getPath("userData")
  }
}

function jobsRoot() {
  return path.join(app.getPath("userData"), "jobs")
}

function frameUrl(file) {
  return `pianxi://frame/?path=${encodeURIComponent(file)}`
}

function resolveJob(id) {
  const root = path.resolve(jobsRoot())
  const dir = path.resolve(root, String(id || ""))
  if (dir !== root && !dir.startsWith(root + path.sep)) return ""
  if (!fs.existsSync(path.join(dir, "result.json"))) return ""
  return dir
}

function fileInside(dir, rel) {
  const abs = path.resolve(dir, String(rel || ""))
  const root = path.resolve(dir)
  if (abs !== root && !abs.startsWith(root + path.sep)) return ""
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return ""
  return abs
}

function presentImage(dir, rel) {
  const abs = fileInside(dir, rel)
  if (!abs) return null
  return { path: path.relative(dir, abs).split(path.sep).join("/"), url: frameUrl(abs) }
}

module.exports = { libraryRoot, jobsRoot, frameUrl, resolveJob, fileInside, presentImage }
