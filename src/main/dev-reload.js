const crypto = require("crypto")
const fs = require("fs")
const path = require("path")
const { app, BrowserWindow } = require("electron")

function watchDevReload() {
  // 开发时改页面就刷新当前窗口。改主进程才重新拉起。
  // 启动时系统会把刚读过的文件再通知一遍，不能按修改时间判断，否则会一直关掉再打开。
  const renderer = path.join(__dirname, "..", "renderer")
  const mainDir = __dirname
  const preload = path.join(__dirname, "..", "preload.js")
  const seen = new Map()
  let mode = "reload"
  let timer = null
  let armed = false
  let leaving = false

  const accept = (filename) => !!filename && !String(filename).includes("..") && /\.(html|css|js|svg)$/.test(filename)

  const signature = (file) => {
    try {
      return crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex")
    } catch {
      return ""
    }
  }

  const filesIn = (dir) => {
    const found = []
    const walk = (current) => {
      let entries = []
      try { entries = fs.readdirSync(current, { withFileTypes: true }) } catch { return }
      for (const entry of entries) {
        const full = path.join(current, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (accept(entry.name)) found.push(full)
      }
    }
    walk(dir)
    return found
  }

  const adopt = (file) => {
    const next = signature(file)
    if (next) seen.set(file, next)
  }

  const changed = (file) => {
    const next = signature(file)
    if (!next) return false
    const prev = seen.get(file)
    seen.set(file, next)
    return Boolean(prev) && prev !== next
  }

  for (const file of [...filesIn(renderer), ...filesIn(mainDir), preload]) adopt(file)

  const flush = () => {
    if (!armed || leaving) return
    const next = mode
    mode = "reload"
    timer = null
    if (next === "relaunch") {
      leaving = true
      app.relaunch()
      app.exit(0)
      return
    }
    for (const win of BrowserWindow.getAllWindows()) {
      const contents = win.webContents
      if (win.isDestroyed() || contents.isDestroyed()) continue
      contents.reload()
    }
  }

  const schedule = (next) => {
    if (!armed || leaving) return
    if (next === "relaunch") mode = "relaunch"
    clearTimeout(timer)
    timer = setTimeout(flush, 300)
  }

  const arm = (target, next) => {
    try {
      fs.watch(target, { recursive: true }, (_event, filename) => {
        if (!accept(filename)) return
        if (!changed(path.join(target, filename))) return
        schedule(next)
      })
    } catch { /* 这个目录监听不到，页面保持现状 */ }
  }

  arm(renderer, "reload")
  arm(mainDir, "relaunch")
  try {
    fs.watch(preload, () => { if (changed(preload)) schedule("reload") })
  } catch { /* 预加载脚本监听不到 */ }

  setTimeout(() => {
    let relaunch = false
    let reload = false
    for (const file of [...filesIn(renderer), ...filesIn(mainDir), preload]) {
      if (!changed(file)) continue
      if (file.startsWith(mainDir + path.sep)) relaunch = true
      else reload = true
    }
    armed = true
    if (relaunch) schedule("relaunch")
    else if (reload) schedule("reload")
  }, 1500)
}

module.exports = { watchDevReload }
