const { execFileSync } = require("child_process")
const fs = require("fs")
const os = require("os")
const path = require("path")

const root = path.join(__dirname, "..")
const app = path.join(root, "node_modules/electron/dist/Electron.app")
const plist = path.join(app, "Contents/Info.plist")
const icon = path.join(root, "build/icon.png")
const name = "杨六郎Agent"

if (!fs.existsSync(plist) || !fs.existsSync(icon)) process.exit(0)

function setPlist(key) {
  execFileSync("/usr/libexec/PlistBuddy", ["-c", `Set :${key} ${name}`, plist])
}

setPlist("CFBundleName")
setPlist("CFBundleDisplayName")

const set = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "agent-icon-")), "Agent.iconset")
fs.mkdirSync(set)
const sizes = [16, 32, 128, 256, 512]
for (const size of sizes) {
  execFileSync("sips", ["-z", String(size), String(size), icon, "--out", path.join(set, `icon_${size}x${size}.png`)])
  const retina = size * 2
  if (retina <= 1024) {
    execFileSync("sips", ["-z", String(retina), String(retina), icon, "--out", path.join(set, `icon_${size}x${size}@2x.png`)])
  }
}
execFileSync("iconutil", ["-c", "icns", set, "-o", path.join(app, "Contents/Resources/electron.icns")])
fs.rmSync(set, { recursive: true, force: true })
execFileSync("touch", [app])
