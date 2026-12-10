const path = require("path")
const { BrowserWindow } = require("electron")
const { readWindowTheme, applyWindowTheme, COLORS } = require("./window-theme")

function createWindow() {
  const theme = applyWindowTheme(readWindowTheme())
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1280,
    minHeight: 800,
    title: "杨六郎Agent",
    icon: path.join(__dirname, "..", "..", "build", "icon.png"),
    show: false,
    backgroundColor: COLORS[theme] || COLORS.night,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, "..", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      autoplayPolicy: "no-user-gesture-required",
      backgroundThrottling: false,
    },
  })
  const login = path.join(__dirname, "..", "renderer", "pages", "login.html")
  let handedOff = false
  const openLogin = () => {
    if (handedOff || win.isDestroyed()) return
    handedOff = true
    if (!win.isVisible()) win.show()
    win.loadFile(login)
  }
  win.once("ready-to-show", () => setTimeout(openLogin, 40))
  setTimeout(openLogin, 1500)
  win.loadFile(path.join(__dirname, "..", "renderer", "pages", "boot.html"))
}

module.exports = { createWindow }
