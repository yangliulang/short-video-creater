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
    title: "六郎爆款",
    icon: path.join(__dirname, "..", "..", "build", "icon.png"),
    backgroundColor: COLORS[theme],
    webPreferences: {
      preload: path.join(__dirname, "..", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  })
  win.loadFile(path.join(__dirname, "..", "renderer", "pages", "login.html"))
}

module.exports = { createWindow }
