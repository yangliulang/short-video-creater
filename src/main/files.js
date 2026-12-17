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

function libraryPlace(...parts) {
  const clean = []
  for (const part of parts) {
    const name = String(part || "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
    if (!name || name === "." || name === "..") continue
    clean.push(name)
  }
  const dir = path.join(libraryRoot(), ...clean)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function keepLibraryFile(file, folders, name) {
  const source = path.resolve(String(file || ""))
  if (!source || !fs.existsSync(source) || !fs.statSync(source).isFile()) return ""
  const base = String(name || path.basename(source)).replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  const dest = path.join(libraryPlace(...(Array.isArray(folders) ? folders : [folders])), base || path.basename(source))
  if (path.resolve(dest) === source) return dest
  if (fs.existsSync(dest)) {
    try {
      const left = fs.statSync(source)
      const right = fs.statSync(dest)
      if (left.size === right.size && left.mtimeMs === right.mtimeMs) return dest
    } catch { /* 对不上就换成这一版 */ }
    fs.rmSync(dest, { force: true })
  }
  try { fs.linkSync(source, dest) } catch { fs.copyFileSync(source, dest) }
  return dest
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

module.exports = { libraryRoot, libraryPlace, keepLibraryFile, jobsRoot, frameUrl, resolveJob, fileInside, presentImage }
