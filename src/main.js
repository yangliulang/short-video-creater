const fs = require("fs")
const path = require("path")
const { app, protocol, BrowserWindow, session, nativeImage, shell, Menu, screen } = require("electron")

const APP_TITLE = "X-Agent"
const APP_ICON = path.join(__dirname, "..", "build", "icon.png")

function pageProtocol(url) {
  try { return new URL(url).protocol } catch { return "" }
}

function canStay(url) {
  const name = pageProtocol(url)
  return name === "http:" || name === "https:" || name === "file:" || name === "pianxi:" || name === "about:"
}

function stagePopDip(display) {
  const scale = display.scaleFactor || 1
  const area = display.workArea
  let width = Math.max(270, Math.round(1080 / scale))
  let height = Math.round(width * 16 / 9)
  const maxW = Math.max(270, area.width - 32)
  const maxH = Math.max(480, area.height - 32)
  if (width > maxW || height > maxH) {
    width = Math.min(width, maxW)
    height = Math.round(width * 16 / 9)
    if (height > maxH) {
      height = maxH
      width = Math.round(height * 9 / 16)
    }
  }
  return { width, height }
}

function stagePopDisplay(parentContents) {
  const parent = BrowserWindow.fromWebContents(parentContents)
  const home = parent ? screen.getDisplayMatching(parent.getBounds()) : screen.getPrimaryDisplay()
  const displays = screen.getAllDisplays()
  const fitsFull = (display) => {
    const scale = display.scaleFactor || 1
    const area = display.workArea
    return Math.round(1080 / scale) + 32 <= area.width && Math.round(1920 / scale) + 32 <= area.height
  }
  if (fitsFull(home)) return home
  return displays.find(fitsFull) || home
}

function stagePopContent(parentContents) {
  const display = stagePopDisplay(parentContents)
  const size = stagePopDip(display)
  const area = display.workArea
  const x = area.x + Math.round((area.width - size.width) / 2)
  const y = area.y + Math.max(24, Math.round((area.height - size.height) / 2))
  return { width: size.width, height: size.height, x, y }
}

function wakeStageHost(parent) {
  if (!parent || parent.isDestroyed()) return
  parent.webContents.setBackgroundThrottling(false)
  parent.webContents.invalidate()
  const opacity = parent.getOpacity()
  parent.setOpacity(Math.max(0.98, opacity - 0.01))
  setImmediate(() => {
    if (!parent.isDestroyed()) parent.setOpacity(opacity || 1)
  })
  if (parent.isVisible() && !parent.isFocused()) parent.focus()
}

function applyStagePopSize(win, width, height) {
  if (!win || win.isDestroyed()) return
  win.setResizable(true)
  win.setMinimumSize(180, 320)
  win.setMaximumSize(4000, 4000)
  win.setContentSize(Math.round(width), Math.round(height))
  const [outerW, outerH] = win.getSize()
  if (outerW >= 180 && outerH >= 320) {
    win.setMinimumSize(outerW, outerH)
    win.setMaximumSize(outerW, outerH)
  }
  win.setResizable(false)
  win.setMaximizable(false)
  win.setFullScreenable(false)
}

function stagePopOnDisplay(wanted, display) {
  const area = display.workArea
  let width = wanted.width
  let height = wanted.height
  const maxW = Math.max(180, area.width - 16)
  const maxH = Math.max(320, area.height - 16)
  if (width > maxW || height > maxH) {
    const fit = Math.min(maxW / width, maxH / height)
    width = Math.max(180, Math.round(width * fit))
    height = Math.round(width * 16 / 9)
    if (height > maxH) {
      height = maxH
      width = Math.max(180, Math.round(height * 9 / 16))
    }
  }
  return { width, height }
}

function lockStagePop(win, size) {
  if (!win || win.isDestroyed()) return
  win.__pianxiContent = { width: size.width, height: size.height }
  applyStagePopSize(win, size.width, size.height)
  const display = Number.isFinite(size.x) && Number.isFinite(size.y)
    ? screen.getDisplayMatching({ x: size.x, y: size.y, width: size.width, height: size.height })
    : screen.getDisplayMatching(win.getBounds())
  win.__pianxiDisplayId = display.id
  if (Number.isFinite(size.x) && Number.isFinite(size.y)) win.setPosition(size.x, size.y)
  if (win.__pianxiStageFit) return
  win.__pianxiStageFit = true
  win.on("moved", () => {
    if (!win || win.isDestroyed() || win.__pianxiAdjusting) return
    const wanted = win.__pianxiContent
    if (!wanted) return
    const bounds = win.getBounds()
    const next = screen.getDisplayMatching(bounds)
    if (next.id === win.__pianxiDisplayId) return
    const area = next.workArea
    const fitted = stagePopOnDisplay(wanted, next)
    const [curW, curH] = win.getContentSize()
    const sizeChanged = Math.abs(curW - fitted.width) > 2 || Math.abs(curH - fitted.height) > 2
    win.__pianxiAdjusting = true
    try {
      win.__pianxiDisplayId = next.id
      if (sizeChanged) applyStagePopSize(win, fitted.width, fitted.height)
      const placed = win.getBounds()
      let x = placed.x
      let y = placed.y
      if (x < area.x) x = area.x
      if (y < area.y) y = area.y
      if (x + placed.width > area.x + area.width) x = Math.max(area.x, area.x + area.width - placed.width)
      if (y + placed.height > area.y + area.height) y = Math.max(area.y, area.y + area.height - placed.height)
      if (x !== placed.x || y !== placed.y) win.setPosition(Math.round(x), Math.round(y))
    } finally {
      win.__pianxiAdjusting = false
    }
  })
}

function blockOutsideLinks(ses) {
  if (!ses || ses.__pianxiOutside) return
  ses.__pianxiOutside = true
  ses.setPermissionCheckHandler(() => false)
  ses.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })
}

app.on("session-created", blockOutsideLinks)

app.on("web-contents-created", (_event, contents) => {
  const kind = contents.getType()
  if (kind === "window") {
    contents.on("will-attach-webview", (_event, webPreferences, params) => {
      const preload = String(params.preload || "")
      if (!preload.endsWith(`${path.sep}capture-guest.js`) && !preload.endsWith("/capture-guest.js")) return
      webPreferences.backgroundThrottling = false
      webPreferences.nodeIntegration = false
      webPreferences.contextIsolation = true
      webPreferences.autoplayPolicy = "no-user-gesture-required"
    })
  }
  if (kind !== "window" && kind !== "webview") return
  contents.setWindowOpenHandler((details) => {
    const url = details.url
    const blank = !url || url === "about:blank"
    if (kind === "window" && blank && details.disposition === "new-window" && details.frameName === "liulang-stage") {
      const size = stagePopContent(contents)
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          x: size.x,
          y: size.y,
          width: size.width,
          height: size.height,
          useContentSize: true,
          frame: false,
          roundedCorners: false,
          hasShadow: false,
          resizable: false,
          maximizable: false,
          fullscreenable: false,
          backgroundColor: "#000000",
          title: "直播画面",
          autoHideMenuBar: true,
          webPreferences: {
            backgroundThrottling: false,
            autoplayPolicy: "no-user-gesture-required",
          },
        },
      }
    }
    const next = pageProtocol(url) === "http:" || pageProtocol(url) === "https:" ? url : ""
    if (kind === "webview" && next) setImmediate(() => { if (!contents.isDestroyed()) contents.loadURL(next) })
    if (kind === "window" && next) {
      try {
        const parsed = new URL(next)
        const allowed = parsed.protocol === "https:" && (
          parsed.hostname === "ark.volcengine.com"
          || parsed.hostname === "console.volcengine.com"
          || parsed.hostname === "www.volcengine.com"
        )
        if (allowed) shell.openExternal(parsed.href)
      } catch { /* 地址不对就留在这一页 */ }
    }
    return { action: "deny" }
  })
  contents.on("did-create-window", (win, details) => {
    if (details.frameName !== "liulang-stage") return
    lockStagePop(win, stagePopContent(contents))
    if (win.webContents && !win.webContents.isDestroyed()) win.webContents.setBackgroundThrottling(false)
    win.on("closed", () => wakeStageHost(BrowserWindow.fromWebContents(contents)))
  })
  contents.on("will-navigate", (event, url) => {
    if (!canStay(url)) event.preventDefault()
  })
  contents.on("will-frame-navigate", (event) => {
    if (!canStay(event.url)) event.preventDefault()
  })
})
const { registerProtocol } = require("./main/protocol")
const { registerIpc } = require("./main/ipc")
const { createWindow } = require("./main/window")

protocol.registerSchemesAsPrivileged([
  { scheme: "pianxi", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

if (!app.isPackaged) app.setName("pianxi")

app.setAboutPanelOptions({
  applicationName: APP_TITLE,
  applicationVersion: app.getVersion(),
  version: app.getVersion(),
  iconPath: APP_ICON,
})

function restorePackagedLibrary() {
  if (!app.isPackaged) return
  const userData = app.getPath("userData")
  const marker = path.join(userData, ".library-seeded")
  if (fs.existsSync(marker)) return
  const seedRoot = path.join(process.resourcesPath, "seed")
  const stageFile = path.join(seedRoot, "live-stage.json")
  if (!fs.existsSync(stageFile)) return
  fs.mkdirSync(userData, { recursive: true })
  const libraryFrom = path.join(seedRoot, "library")
  if (fs.existsSync(libraryFrom)) fs.cpSync(libraryFrom, path.join(userData, "library"), { recursive: true })
  const stage = JSON.parse(fs.readFileSync(stageFile, "utf8"))
  const rewrite = (file) => {
    const rel = String(file || "")
    if (!rel.startsWith("library/")) return rel
    return path.join(userData, rel)
  }
  for (const product of stage.products || []) {
    if (product.video) product.video = rewrite(product.video)
    if (Array.isArray(product.banners)) product.banners = product.banners.map(rewrite)
    if (Array.isArray(product.clips)) product.clips = product.clips.map(rewrite)
  }
  fs.writeFileSync(path.join(userData, "live-stage.json"), JSON.stringify(stage, null, 2))
  for (const name of ["settings.json", "theme.json"]) {
    const from = path.join(seedRoot, name)
    const dest = path.join(userData, name)
    if (fs.existsSync(from) && !fs.existsSync(dest)) fs.copyFileSync(from, dest)
  }
  fs.writeFileSync(marker, new Date().toISOString())
}

function appIcon() {
  const icon = nativeImage.createFromPath(APP_ICON)
  return icon.isEmpty() ? null : icon
}

function applyDockIcon() {
  if (process.platform !== "darwin" || !app.dock) return
  const icon = appIcon()
  if (icon) app.dock.setIcon(icon)
}

function installEditContextMenu() {
  app.on("web-contents-created", (_event, contents) => {
    contents.on("context-menu", (_menuEvent, params) => {
      const selected = String(params.selectionText || "").length > 0
      if (!params.isEditable && !selected) return
      const win = BrowserWindow.fromWebContents(contents)
      if (!win || win.isDestroyed()) return
      const template = params.isEditable
        ? [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { type: "separator" },
          { role: "selectAll" },
        ]
        : [
          { role: "copy" },
          { role: "selectAll" },
        ]
      Menu.buildFromTemplate(template).popup({ window: win })
    })
  })
}

function installAppMenu() {
  if (process.platform !== "darwin") return
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: APP_TITLE,
      submenu: [
        { role: "about", label: `关于 ${APP_TITLE}` },
        { type: "separator" },
        { role: "services", submenu: [] },
        { type: "separator" },
        { role: "hide", label: `隐藏 ${APP_TITLE}` },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit", label: `退出 ${APP_TITLE}` },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "窗口",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        { type: "separator" },
        { role: "front" },
      ],
    },
  ]))
}

app.whenReady().then(() => {
  restorePackagedLibrary()
  applyDockIcon()
  installEditContextMenu()
  installAppMenu()
  blockOutsideLinks(session.defaultSession)
  registerProtocol()
  registerIpc()
  createWindow()
  if (!app.isPackaged) require("./main/dev-reload").watchDevReload()
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit()
})
