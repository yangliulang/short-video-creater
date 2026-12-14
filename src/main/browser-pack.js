const fs = require("fs")
const path = require("path")
const { execFile, spawn } = require("child_process")
const { app, shell } = require("electron")

const PACKS = {
  "live-shelf": {
    id: "live-shelf",
    name: "直播中控连接器",
    extensionId: "pdcealamjckdfdadiihbibflmoglopdh",
    extensionName: "直播中控连接器",
    reason: "随机播放、顺序轮播、预热、讲解、库存和排序，都要经过它跟浏览器里的中控台说话。",
  },
}

function chromeApps() {
  return [
    "/Applications/Google Chrome.app",
    path.join(app.getPath("home"), "Applications", "Google Chrome.app"),
  ]
}

function chromeInstalled() {
  return chromeApps().some((item) => fs.existsSync(item))
}

function chromeUserData() {
  return path.join(app.getPath("home"), "Library", "Application Support", "Google", "Chrome")
}

function profileDirs() {
  const root = chromeUserData()
  if (!fs.existsSync(root)) return []
  let names = []
  try {
    names = fs.readdirSync(root, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .filter((name) => name === "Default" || name === "Guest Profile" || name.startsWith("Profile "))
  } catch {
    return []
  }
  return names.map((name) => path.join(root, name))
}

function extensionAlive(item, extensionId, profileDir) {
  if (!item || typeof item !== "object") return false
  const unpacked = typeof item.path === "string" && item.path && fs.existsSync(item.path)
  const stored = fs.existsSync(path.join(profileDir, "Extensions", extensionId))
  return unpacked || stored
}

function extensionRecord(extensionId) {
  let installed = false
  let enabled = false
  for (const dir of profileDirs()) {
    for (const file of ["Preferences", "Secure Preferences"]) {
      const full = path.join(dir, file)
      if (!fs.existsSync(full)) continue
      let json = null
      try { json = JSON.parse(fs.readFileSync(full, "utf8")) } catch { json = null }
      const item = json && json.extensions && json.extensions.settings && json.extensions.settings[extensionId]
      if (!extensionAlive(item, extensionId, dir)) continue
      installed = true
      const turnedOff = item.state === 0 || Number(item.disable_reasons) > 0
      if (!turnedOff) enabled = true
    }
  }
  return { installed, enabled }
}

function packDir(pack) {
  const packaged = path.join(process.resourcesPath, "live-shelf", "extension")
  if (app.isPackaged && fs.existsSync(path.join(packaged, "manifest.json"))) return packaged
  const dev = path.join(app.getAppPath(), "chrome-extension", pack.id)
  if (fs.existsSync(path.join(dev, "manifest.json"))) return dev
  return ""
}

function packOf(id) {
  return PACKS[String(id || "")] || null
}

function packStatus(id) {
  const pack = packOf(id)
  if (!pack) return { id: String(id || ""), ready: false, missing: "unknown" }
  const chrome = chromeInstalled()
  const found = chrome ? extensionRecord(pack.extensionId) : { installed: false, enabled: false }
  const missing = !chrome ? "chrome" : !found.installed ? "extension" : !found.enabled ? "disabled" : ""
  return {
    id: pack.id,
    name: pack.name,
    extensionName: pack.extensionName,
    reason: pack.reason,
    chrome,
    installed: found.installed,
    enabled: found.enabled,
    ready: !missing,
    missing,
  }
}

function openChrome(url) {
  const child = spawn("open", ["-a", "Google Chrome", url], { detached: true, stdio: "ignore" })
  child.unref()
}

function revealFolder(dir) {
  const script = `tell application "Finder"
    reveal POSIX file ${JSON.stringify(dir)} as alias
    activate
  end tell`
  return new Promise((resolve) => {
    execFile("osascript", ["-e", script], { timeout: 8000 }, (error) => {
      if (error) shell.showItemInFolder(dir)
      resolve()
    })
  })
}

async function revealPack(id) {
  const pack = packOf(id)
  if (!pack) return { ok: false, reason: "unknown" }
  if (!chromeInstalled()) {
    await shell.openExternal("https://www.google.com/chrome/")
    return { ok: true, opened: "chrome-download" }
  }
  const status = packStatus(pack.id)
  if (status.missing === "disabled") {
    openChrome("chrome://extensions")
    return { ok: true, opened: "extensions" }
  }
  const dir = packDir(pack)
  if (!dir) return { ok: false, reason: "missing-files" }
  openChrome("chrome://extensions")
  await revealFolder(dir)
  return { ok: true, opened: "folder" }
}

module.exports = { PACKS, packStatus, revealPack }
