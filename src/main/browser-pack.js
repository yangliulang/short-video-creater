const fs = require("fs")
const path = require("path")
const { execFile, execFileSync, spawn } = require("child_process")
const { app, shell } = require("electron")

const PACKS = {
  "live-shelf": {
    id: "live-shelf",
    name: "直播中控连接器",
    extensionId: "pdcealamjckdfdadiihbibflmoglopdh",
    extensionName: "直播中控连接器",
    reason: "随机播放、顺序轮播、预热、讲解、库存和排序，都要经过它跟浏览器里的中控台说话。",
  },
  "shop-publish": {
    id: "shop-publish",
    name: "抖店商品发布",
    extensionId: "ahdjnjmebbpbopjkfdobffbaojllegdk",
    extensionName: "抖店商品发布",
    reason: "店群和商品发布都要经过它，连到 Chrome 里已经打开的店铺。",
    watchRunning: true,
  },
  "live-capture": {
    id: "live-capture",
    name: "直播录制",
    extensionId: "ildnmgklfofkacdkckdkgkaaokkliefn",
    extensionName: "直播录制",
    reason: "打开直播间、录下页面里的声音，都要经过它跟 Chrome 里的这个标签页说话。",
    watchRunning: true,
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

function chromeRunning() {
  if (!chromeInstalled()) return false
  if (process.platform !== "darwin") return true
  try {
    execFileSync("pgrep", ["-x", "Google Chrome"], { stdio: "ignore" })
    return true
  } catch {
    return false
  }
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
  const packaged = path.join(process.resourcesPath, pack.id, "extension")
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
  const running = chromeRunning()
  const found = chrome ? extensionRecord(pack.extensionId) : { installed: false, enabled: false }
  let missing = ""
  if (!chrome) missing = "chrome"
  else if (pack.watchRunning && !running) missing = "closed"
  else if (!found.installed) missing = "extension"
  else if (!found.enabled) missing = "disabled"
  return {
    id: pack.id,
    name: pack.name,
    extensionName: pack.extensionName,
    reason: pack.reason,
    chrome,
    running,
    installed: found.installed,
    enabled: found.enabled,
    ready: !missing,
    missing,
  }
}

function openChrome(url) {
  const args = ["-a", "Google Chrome"]
  if (url) args.push(url)
  const child = spawn("open", args, { detached: true, stdio: "ignore" })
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
  if (status.missing === "closed") {
    openChrome()
    return { ok: true, opened: "chrome" }
  }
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
