const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawn } = require("child_process")
const { app } = require("electron")

function ffmpegBin() {
  return [
    "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].find((file) => fs.existsSync(file)) || ""
}

function vocalPython() {
  const file = path.join(app.getPath("userData"), "vocal-venv", "bin", "python")
  return fs.existsSync(file) ? file : ""
}

function vocalModel() {
  const file = path.join(app.getPath("userData"), "vocal-models", "UVR-MDX-NET-Voc_FT.onnx")
  return fs.existsSync(file) ? file : ""
}

function vocalReady() {
  return Boolean(ffmpegBin() && vocalPython() && vocalModel() && fs.existsSync(path.join(__dirname, "vocal_mdx.py")))
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] })
    let err = ""
    child.stderr.on("data", (chunk) => {
      err += chunk.toString()
      if (err.length > 200000) err = err.slice(-100000)
    })
    child.on("error", () => resolve({ status: -1, err }))
    child.on("close", (status) => resolve({ status, err }))
  })
}

async function isolateVocals(file) {
  if (!vocalReady()) return { ok: false, reason: "no-voice" }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pianxi-vocal-"))
  const mix = path.join(dir, "mix.wav")
  const vocals = path.join(dir, "vocals.wav")
  const cleanup = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* 临时文件清不掉就先留着 */ }
  }
  const made = await run(ffmpegBin(), ["-y", "-i", file, "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", mix])
  if (made.status !== 0) {
    cleanup()
    return { ok: false, reason: "voice" }
  }
  const separated = await run(vocalPython(), [path.join(__dirname, "vocal_mdx.py"), mix, vocals, vocalModel()])
  if (separated.status !== 0 || !fs.existsSync(vocals)) {
    cleanup()
    return { ok: false, reason: "voice" }
  }
  return { ok: true, file: vocals, cleanup }
}

module.exports = { isolateVocals, vocalReady }
