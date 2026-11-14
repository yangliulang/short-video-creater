const fs = require("fs")
const path = require("path")
const { app, nativeTheme, BrowserWindow } = require("electron")

const COLORS = {
  night: "#0c0e14",
  day: "#eef1f6",
}

function themeFile() {
  return path.join(app.getPath("userData"), "theme.json")
}

function readWindowTheme() {
  try {
    const saved = JSON.parse(fs.readFileSync(themeFile(), "utf8"))
    return saved.theme === "day" ? "day" : "night"
  } catch {
    return "night"
  }
}

function applyWindowTheme(theme) {
  const next = theme === "day" ? "day" : "night"
  nativeTheme.themeSource = next === "day" ? "light" : "dark"
  const color = COLORS[next]
  for (const win of BrowserWindow.getAllWindows()) {
    win.setBackgroundColor(color)
  }
  try {
    fs.mkdirSync(path.dirname(themeFile()), { recursive: true })
    fs.writeFileSync(themeFile(), JSON.stringify({ theme: next }))
  } catch { /* 记不住就只改这一次窗口 */ }
  return next
}

module.exports = { readWindowTheme, applyWindowTheme, COLORS }
