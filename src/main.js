const path = require("path")
const { app, protocol, BrowserWindow, session, nativeImage, shell } = require("electron")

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
        if (parsed.protocol === "https:" && parsed.hostname === "ark.volcengine.com") shell.openExternal(parsed.href)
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

function applyDockIcon() {
  if (process.platform !== "darwin" || !app.dock) return
  const icon = nativeImage.createFromPath(path.join(__dirname, "..", "build", "icon.png"))
  if (!icon.isEmpty()) app.dock.setIcon(icon)
}

app.whenReady().then(() => {
  applyDockIcon()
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
