const path = require("path")
const { app, protocol, BrowserWindow, session, nativeImage, shell, Menu } = require("electron")

const APP_TITLE = "杨六郎Agent"
const APP_ICON = path.join(__dirname, "..", "build", "icon.png")

function pageProtocol(url) {
  try { return new URL(url).protocol } catch { return "" }
}

function canStay(url) {
  const name = pageProtocol(url)
  return name === "http:" || name === "https:" || name === "file:" || name === "pianxi:" || name === "about:"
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
  if (kind !== "window" && kind !== "webview") return
  contents.setWindowOpenHandler(({ url }) => {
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

app.setName("pianxi")

app.setAboutPanelOptions({
  applicationName: APP_TITLE,
  applicationVersion: app.getVersion(),
  version: app.getVersion(),
  iconPath: APP_ICON,
})

function appIcon() {
  const icon = nativeImage.createFromPath(APP_ICON)
  return icon.isEmpty() ? null : icon
}

function applyDockIcon() {
  if (process.platform !== "darwin" || !app.dock) return
  const icon = appIcon()
  if (icon) app.dock.setIcon(icon)
}

function installAppMenu() {
  if (process.platform !== "darwin") return
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: APP_TITLE,
      submenu: [
        { role: "about", label: `关于${APP_TITLE}` },
        { type: "separator" },
        { role: "services", submenu: [] },
        { type: "separator" },
        { role: "hide", label: `隐藏${APP_TITLE}` },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit", label: `退出${APP_TITLE}` },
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
  applyDockIcon()
  installAppMenu()
  blockOutsideLinks(session.defaultSession)
  registerProtocol()
  registerIpc()
  createWindow()
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit()
})
