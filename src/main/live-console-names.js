const fs = require("fs")
const path = require("path")
const { app } = require("electron")

function storeFile() {
  return path.join(app.getPath("userData"), "live-console-names.json")
}

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), "utf8"))
    return data && typeof data === "object" && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}

function tidy(name) {
  return String(name || "").replace(/\s+/g, " ").trim().slice(0, 120)
}

function nameOf(id) {
  return tidy(read()[String(id || "")] || "")
}

function keep(id, name) {
  const key = String(id || "").trim()
  if (!key) return ""
  const map = read()
  const kept = tidy(name)
  if (kept) map[key] = kept
  else delete map[key]
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
  fs.writeFileSync(storeFile(), JSON.stringify(map, null, 2))
  return kept
}

function list() {
  const map = {}
  for (const [id, name] of Object.entries(read())) {
    const kept = tidy(name)
    if (kept) map[id] = kept
  }
  return map
}

module.exports = { nameOf, keep, list }
