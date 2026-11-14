const { spawn } = require("child_process")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { BrowserWindow, session } = require("electron")

const PAGE_WAIT_MS = 28000
const SETTLE_MS = 2500
const MEDIA_HOST = /douyinvod\.com|bytevod\.com|snssdk\.com|douyincdn\.com/

function bitrate(url) {
  const match = String(url).match(/[?&]br=(\d+)/)
  return match ? Number(match[1]) : 0
}

function mediaKind(url) {
  if (!MEDIA_HOST.test(url)) return ""
  if (/media-audio|\/audio\//.test(url)) return "audio"
  if (/media-video|mime_type=video|\.mp4(?:\?|$)/.test(url)) return "video"
  return ""
}

function best(list) {
  return list.slice().sort((a, b) => bitrate(b.url) - bitrate(a.url))[0] || null
}

function toolEnv() {
  return {
    ...process.env,
    PATH: ["/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || ""].filter(Boolean).join(":"),
  }
}

function runTool(bin, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { env: toolEnv() })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk) => { stdout += chunk })
    child.stderr.on("data", (chunk) => { stderr += chunk })
    child.on("error", (error) => {
      if (error.code === "ENOENT") reject(new Error("本机没有 ffmpeg，画面和声音没法合成。"))
      else reject(error)
    })
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error((stderr || stdout || `${bin} 退出码 ${code}`).trim().slice(-500)))
    })
  })
}

async function writeResponse(response, file, onBytes) {
  if (!response.ok) throw new Error(`原片下载返回 ${response.status}`)
  const total = Number(response.headers.get("content-length")) || 0
  const body = response.body
  if (!body || !body.getReader) throw new Error("原片没有内容")
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  const stream = fs.createWriteStream(file)
  const reader = body.getReader()
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (!stream.write(Buffer.from(value))) await new Promise((resolve) => stream.once("drain", resolve))
      if (onBytes) onBytes(received, total)
    }
  } finally {
    await new Promise((resolve) => stream.end(resolve))
  }
  if (received < 64 * 1024) throw new Error("原片下到一半断了")
  if (total && received < total * 0.95) throw new Error("原片下到一半断了")
  return { received, total }
}

function openPage(pageUrl, onMedia, options) {
  const partition = options && options.partition
  const userAgent = options && options.userAgent
  return new Promise((resolve, reject) => {
    const ses = session.fromPartition(partition || `pianxi-fetch-${Date.now()}`)
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    })
    const found = { video: [], audio: [] }
    const requests = new Map()
    let settled = false
    let lastSeen = 0
    const started = Date.now()
    const dbg = win.webContents.debugger
    const stopPlayback = async () => {
      if (win.isDestroyed()) return
      win.webContents.setAudioMuted(true)
      await win.webContents.executeJavaScript("document.querySelectorAll('video,audio').forEach((el) => { el.muted = true; el.pause(); el.removeAttribute('src'); el.load() })", true).catch(() => {})
      if (win.webContents.getURL() !== "about:blank") await win.loadURL("about:blank").catch(() => {})
    }
    const close = () => {
      try { dbg.detach() } catch { /* already detached */ }
      if (!win.isDestroyed()) win.destroy()
    }

    const finish = (error) => {
      if (settled) return
      settled = true
      clearInterval(poll)
      const done = error ? Promise.resolve() : stopPlayback()
      done.then(() => {
        if (error) {
          close()
          reject(error)
          return
        }
        resolve({ ses, video: best(found.video), audio: best(found.audio), close })
      }, (stopError) => {
        close()
        reject(error || stopError)
      })
    }

    try {
      dbg.attach("1.3")
    } catch (error) {
      if (!win.isDestroyed()) win.destroy()
      reject(error)
      return
    }
    dbg.on("message", (_event, method, params) => {
      if (method === "Network.requestWillBeSent") {
        requests.set(params.requestId, (params.request && params.request.headers) || {})
        return
      }
      if (method !== "Network.responseReceived") return
      const status = params.response && params.response.status
      const url = params.response && params.response.url
      if (!url || status >= 400) return
      const kind = mediaKind(url)
      if (!kind) return
      const list = found[kind]
      if (list.some((item) => item.url === url)) return
      const sent = requests.get(params.requestId) || {}
      list.push({
        url,
        headers: {
          Referer: sent.Referer || sent.referer || "https://www.douyin.com/",
          "User-Agent": sent["User-Agent"] || sent["user-agent"] || win.webContents.getUserAgent(),
        },
      })
      lastSeen = Date.now()
      onMedia(kind)
    })
    dbg.sendCommand("Network.enable").catch((error) => finish(error))

    const poll = setInterval(() => {
      if (found.video.length && Date.now() - lastSeen >= SETTLE_MS) finish()
      else if (!found.video.length && Date.now() - started >= PAGE_WAIT_MS) finish(new Error("打开页面后没有找到原片。"))
    }, 300)

    win.webContents.on("did-fail-load", (_event, code, description, validatedURL, isMainFrame) => {
      if (isMainFrame && code !== -3) finish(new Error("视频页没有打开。"))
    })
    win.webContents.on("media-started-playing", () => {
      if (!win.isDestroyed()) win.webContents.setAudioMuted(true)
    })
    win.webContents.setAudioMuted(true)
    if (userAgent) win.webContents.setUserAgent(userAgent)
    win.loadURL(pageUrl).catch((error) => finish(error))
    win.webContents.on("did-finish-load", () => {
      if (win.isDestroyed() || win.webContents.getURL() === "about:blank") return
      win.webContents.executeJavaScript("document.querySelectorAll('video').forEach((el) => { el.muted = true; el.play?.() })", true).catch(() => {})
    })
  })
}

async function downloadPair(ses, picked, work, onProgress) {
  const videoFile = path.join(work, "video.mp4")
  const audioFile = path.join(work, "audio.m4a")
  let videoTotal = 0
  let audioTotal = 0
  let videoGot = 0
  let audioGot = 0
  let lastRatio = -1
  let lastEmit = 0
  const report = () => {
    const got = videoGot + audioGot
    const total = videoTotal + audioTotal
    const ratio = total ? Math.min(0.96, got / total) : null
    const now = Date.now()
    if (ratio != null && lastRatio >= 0 && ratio - lastRatio < 0.03 && now - lastEmit < 400) return
    lastRatio = ratio == null ? lastRatio : ratio
    lastEmit = now
    onProgress(ratio)
  }
  const videoResponse = await ses.fetch(picked.video.url, { headers: picked.video.headers })
  const videoSaved = await writeResponse(videoResponse, videoFile, (got, total) => {
    videoGot = got
    videoTotal = total
    report()
  })
  if (!picked.audio) return { videoFile, audioFile: "", bytes: videoSaved.received }
  const audioResponse = await ses.fetch(picked.audio.url, { headers: picked.audio.headers })
  const audioSaved = await writeResponse(audioResponse, audioFile, (got, total) => {
    audioGot = got
    audioTotal = total
    report()
  })
  return { videoFile, audioFile, bytes: videoSaved.received + audioSaved.received }
}

async function mux(videoFile, audioFile, dest) {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true })
  if (!audioFile) {
    await fs.promises.copyFile(videoFile, dest)
    return
  }
  await runTool("ffmpeg", [
    "-y", "-i", videoFile, "-i", audioFile,
    "-c", "copy", "-movflags", "+faststart",
    dest,
  ])
}

async function assertPlayable(file) {
  const { stdout } = await runTool("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration:stream=codec_type",
    "-of", "json",
    file,
  ])
  const data = JSON.parse(stdout)
  const duration = Number(data.format && data.format.duration) || 0
  const types = (data.streams || []).map((stream) => stream.codec_type)
  if (duration < 0.5) throw new Error("原片下下来了，但打不开。")
  if (!types.includes("video")) throw new Error("原片下下来了，但没有画面。")
  if (!types.includes("audio")) throw new Error("找到了画面，没有找到声音。")
  return duration
}

async function downloadFromPage(pageUrl, dest, onStatus, options) {
  const say = onStatus || (() => {})
  say({ ratio: null, detail: "正在打开视频页" })
  const work = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pianxi-page-"))
  try {
    const picked = await openPage(pageUrl, () => say({ ratio: null, detail: "已经找到原片，正在关掉页面" }), options)
    try {
      if (!picked.video) throw new Error("打开页面后没有找到原片。")
      say({ ratio: 0, detail: "正在下载原片" })
      const files = await downloadPair(picked.ses, picked, work, (ratio) => say({ ratio, detail: "正在下载原片" }))
      say({ ratio: 0.98, detail: "正在合成画面和声音" })
      await mux(files.videoFile, files.audioFile, dest)
      const duration = await assertPlayable(dest)
      say({ ratio: 1, detail: "" })
      return { duration, bytes: files.bytes }
    } finally {
      if (picked && picked.close) picked.close()
    }
  } finally {
    await fs.promises.rm(work, { recursive: true, force: true })
  }
}

module.exports = { downloadFromPage }
