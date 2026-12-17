const crypto = require("crypto")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawn } = require("child_process")
const { app, BrowserWindow, dialog, ipcMain, shell, webContents } = require("electron")
const { libraryRoot } = require("./files")

const ID_RE = /^[0-9]{8}-[0-9]{6}-[a-f0-9]{6}$/
const MAX_ROOMS = 6
const QUIET_LEVEL = 0.001
const QUIET_STOP_MS = 60 * 60 * 1000
const PAGE_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

const rooms = new Map()
let quitHeld = false
let pendingNotice = ""

function capturesDir() {
  return path.join(libraryRoot(), "直播录音")
}

function legacyCapturesDir() {
  const dir = path.join(app.getPath("userData"), "live-captures")
  return path.resolve(dir) === path.resolve(capturesDir()) ? "" : dir
}

function allCaptureDirs() {
  const dirs = [capturesDir()]
  const old = legacyCapturesDir()
  if (old) dirs.push(old)
  return dirs
}

function guestPreload() {
  return path.join(__dirname, "capture-guest.js")
}

function safeId(id) {
  return ID_RE.test(String(id || "")) ? String(id) : ""
}

function clockName(at) {
  const date = new Date(at)
  const pad = (n) => String(n).padStart(2, "0")
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function newId() {
  const date = new Date()
  const pad = (n) => String(n).padStart(2, "0")
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${stamp}-${crypto.randomBytes(3).toString("hex")}`
}

function liveUrl(value) {
  let text = String(value || "").trim()
  text = text.replace(/[，。、）】》>"']+$/g, "")
  try {
    const url = new URL(text)
    const host = url.hostname
    const allowed = host === "douyin.com" || host.endsWith(".douyin.com") || host.endsWith(".iesdouyin.com")
    if (!allowed) return ""
    if (url.protocol !== "https:" && url.protocol !== "http:") return ""
    url.protocol = "https:"
    url.hash = ""
    return url.toString()
  } catch {
    return ""
  }
}

function liveUrls(value) {
  const found = String(value || "").match(/https?:\/\/[^\s]+/g) || []
  const urls = []
  for (const raw of found) {
    const url = liveUrl(raw)
    if (url && !urls.includes(url)) urls.push(url)
  }
  return urls
}

function ffmpegBin() {
  return [
    "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].find((file) => fs.existsSync(file)) || ""
}

function wavHeader(rate, dataBytes) {
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + dataBytes, 4)
  header.write("WAVE", 8)
  header.write("fmt ", 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write("data", 36)
  header.writeUInt32LE(dataBytes, 40)
  return header
}

function patchWav(file, rate) {
  let size = 0
  try { size = fs.statSync(file).size } catch { return }
  const dataBytes = Math.max(0, size - 44)
  const fd = fs.openSync(file, "r+")
  try { fs.writeSync(fd, wavHeader(rate, dataBytes), 0, 44, 0) } finally { fs.closeSync(fd) }
}

function metaPath(id, dir) {
  return path.join(dir || capturesDir(), `${id}.json`)
}

function mediaPath(id) {
  for (const dir of allCaptureDirs()) {
    for (const ext of ["m4a", "wav", "webm"]) {
      const file = path.join(dir, `${id}.${ext}`)
      if (fs.existsSync(file)) return file
    }
  }
  return ""
}

function readMeta(id, dir) {
  try {
    const data = JSON.parse(fs.readFileSync(metaPath(id, dir), "utf8"))
    const file = mediaPath(id)
    if (!file) return null
    const stat = fs.statSync(file)
    if (stat.size <= 0) return null
    return {
      id,
      name: String(data.name || clockName(data.startedAt || stat.mtimeMs)),
      url: String(data.url || ""),
      startedAt: Number(data.startedAt) || stat.birthtimeMs || stat.mtimeMs,
      endedAt: Number(data.endedAt) || stat.mtimeMs,
      bytes: stat.size,
    }
  } catch {
    return null
  }
}

function adoptLoose(dir) {
  if (!dir || !fs.existsSync(dir)) return
  let names = []
  try { names = fs.readdirSync(dir) } catch { return }
  for (const name of names) {
    const match = name.match(/^([0-9]{8}-[0-9]{6}-[a-f0-9]{6})\.(webm|m4a|wav)$/)
    if (!match) continue
    const id = match[1]
    if (rooms.has(id) || fs.existsSync(metaPath(id, dir))) continue
    const file = path.join(dir, name)
    let stat = null
    try { stat = fs.statSync(file) } catch { stat = null }
    if (!stat || stat.size <= 44) continue
    const startedAt = Math.round(stat.birthtimeMs || stat.mtimeMs)
    try {
      fs.writeFileSync(metaPath(id, dir), JSON.stringify({
        id,
        url: "",
        name: clockName(startedAt),
        startedAt,
        endedAt: Math.round(stat.mtimeMs),
        bytes: stat.size,
      }))
    } catch { /* 下一份 */ }
  }
}

function listCaptures() {
  const items = []
  const seen = new Set()
  for (const dir of allCaptureDirs()) {
    adoptLoose(dir)
    if (!fs.existsSync(dir)) continue
    let names = []
    try { names = fs.readdirSync(dir) } catch { continue }
    for (const name of names) {
      if (!name.endsWith(".json")) continue
      const id = safeId(name.slice(0, -5))
      if (!id || rooms.has(id) || seen.has(id)) continue
      const item = readMeta(id, dir)
      if (!item) continue
      seen.add(id)
      items.push(item)
    }
  }
  items.sort((a, b) => b.startedAt - a.startedAt)
  return items
}

function audible(room) {
  return room.level >= 0.008 || Date.now() - (room.heardAt || 0) < 3000
}

function roomView(room) {
  return {
    id: room.id,
    url: room.url,
    phase: room.phase,
    audible: audible(room),
    bytes: room.pcmBytes || 0,
    startedAt: room.startedAt || 0,
    pausedAt: room.pausedAt || 0,
    pausedMs: room.pausedMs || 0,
  }
}

function present() {
  const active = [...rooms.values()].filter((room) => room.phase !== "checking" && (room.phase !== "stopping" || room.finishing))
  active.sort((a, b) => a.startedAt - b.startedAt)
  const notice = pendingNotice
  pendingNotice = ""
  return {
    preload: guestPreload(),
    agent: PAGE_AGENT,
    rooms: active.map(roomView),
    recordings: listCaptures(),
    notice,
  }
}

function installSource(id) {
  return `(() => {
    const roomId = ${JSON.stringify(id)};
    if (window.__xagentCapture === roomId) return "keep";
    window.__xagentCapture = roomId;
    const targetRate = 48000;
    let ctx = null;
    let processor = null;
    let sourceNode = null;
    let current = null;
    let timer = 0;
    let peak = 0;
    function post(kind, extra) {
      const payload = Object.assign({ source: "xagent-capture", id: roomId, kind: kind }, extra || {});
      if (typeof window.__xagentSend === "function") window.__xagentSend(payload);
      else window.postMessage(payload, "*");
    }
    function toBase64(bytes) {
      let text = "";
      const step = 0x2000;
      for (let i = 0; i < bytes.length; i += step) {
        text += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
      }
      return btoa(text);
    }
    function resample(input, from) {
      if (from === targetRate) return input;
      const outLen = Math.max(1, Math.round(input.length * targetRate / from));
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i += 1) {
        const x = i * from / targetRate;
        const j = Math.floor(x);
        const t = x - j;
        const a = input[Math.min(j, input.length - 1)] || 0;
        const b = input[Math.min(j + 1, input.length - 1)] || a;
        out[i] = a + (b - a) * t;
      }
      return out;
    }
    function toPcm(input, from) {
      const samples = resample(input, from);
      const pcm = new Int16Array(samples.length);
      for (let i = 0; i < samples.length; i += 1) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        pcm[i] = s < 0 ? s * 32768 : s * 32767;
      }
      return new Uint8Array(pcm.buffer);
    }
    function arm(video) {
      video.muted = false;
      video.volume = 1;
      const pending = video.play();
      if (pending && pending.catch) pending.catch(function() {});
      let media = null;
      try { media = video.captureStream ? video.captureStream() : null; } catch (e) { return false; }
      if (!media || !media.getAudioTracks().length) return false;
      if (!ctx) ctx = new AudioContext();
      if (sourceNode) { try { sourceNode.disconnect(); } catch (e) {} }
      sourceNode = ctx.createMediaStreamSource(media);
      if (!processor) {
        processor = ctx.createScriptProcessor(4096, 1, 1);
        const mute = ctx.createGain();
        mute.gain.value = 0;
        processor.connect(mute);
        mute.connect(ctx.destination);
        let ticks = 0;
        processor.onaudioprocess = function(event) {
          const input = event.inputBuffer.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < input.length; i += 1) sum += input[i] * input[i];
          const rms = Math.sqrt(sum / Math.max(1, input.length));
          if (rms > peak) peak = rms;
          post("chunk", { b64: toBase64(toPcm(input, ctx.sampleRate || targetRate)) });
        };
        timer = setInterval(function() {
          post("level", { level: peak });
          peak = 0;
          ticks += 1;
          if (ticks % 3 === 0 && liveClosed()) post("offline");
        }, 1000);
      }
      sourceNode.connect(processor);
      current = video;
      ctx.resume();
      return true;
    }
    function liveClosed() {
      if (/直播已结束|主播已下播|本场直播已结束/.test(document.title || "")) return true;
      const nodes = document.querySelectorAll("h1, h2, p, span");
      for (const node of nodes) {
        if (node.children.length) continue;
        const text = (node.textContent || "").trim();
        if (!text || text.length > 24) continue;
        if (text === "直播已结束" || text === "主播已下播" || text === "本场直播已结束") return true;
      }
      return false;
    }
    function candidates() {
      const list = Array.from(document.querySelectorAll("video, audio"));
      const frames = document.querySelectorAll("iframe");
      for (const frame of frames) {
        try {
          if (frame.contentDocument) list.push.apply(list, frame.contentDocument.querySelectorAll("video, audio"));
        } catch (e) {}
      }
      return list;
    }
    const scan = setInterval(function() {
      if (current && current.isConnected && !current.ended) {
        current.muted = false;
        current.volume = 1;
        return;
      }
      const videos = candidates().sort(function(a, b) {
        const area = function(node) {
          const box = node.getBoundingClientRect();
          return box.width * box.height + (node.paused ? 0 : 1000000);
        };
        return area(b) - area(a);
      });
      for (const video of videos) {
        if (arm(video)) return;
      }
    }, 700);
    window.__xagentStopCapture = function() {
      clearInterval(scan);
      clearInterval(timer);
      if (processor) processor.onaudioprocess = null;
      if (ctx) ctx.close();
      post("ended");
      return true;
    };
    return "ok";
  })()`
}

function injectFrames(contents, id, deep) {
  const source = installSource(id)
  const run = (frame) => {
    if (!frame || !frame.executeJavaScript) return
    frame.executeJavaScript(source).catch(() => {})
    if (!deep) return
    for (const child of frame.frames || []) run(child)
  }
  if (contents.mainFrame) run(contents.mainFrame)
  else contents.executeJavaScript(source).catch(() => {})
}

function openEncoder(room) {
  fs.mkdirSync(capturesDir(), { recursive: true })
  const bin = ffmpegBin()
  if (bin) {
    room.file = path.join(capturesDir(), `${room.id}.m4a`)
    room.encoder = "m4a"
    room.ffmpeg = spawn(bin, [
      "-y", "-f", "s16le", "-ar", "48000", "-ac", "1", "-i", "pipe:0",
      "-c:a", "aac", "-b:a", "96k", room.file,
    ], { stdio: ["pipe", "ignore", "ignore"] })
    room.ffmpeg.on("error", () => { room.ffmpeg = null })
    return
  }
  room.file = path.join(capturesDir(), `${room.id}.wav`)
  room.encoder = "wav"
  room.stream = fs.createWriteStream(room.file)
  room.stream.write(wavHeader(48000, 0))
}

function appendPcm(room, body) {
  if (!body || !body.length) return Promise.resolve()
  if (room.phase === "checking") {
    room.buffer.push(body)
    return Promise.resolve()
  }
  if (room.phase === "paused") return Promise.resolve()
  if (room.phase === "stopping" && !room.ffmpeg && !room.stream) return Promise.resolve()
  const job = room.writeChain.then(() => new Promise((resolve) => {
    const stdin = room.ffmpeg && room.ffmpeg.stdin
    if (stdin && !stdin.destroyed) {
      stdin.write(body, () => resolve())
      return
    }
    if (room.stream) {
      room.stream.write(body, () => resolve())
      return
    }
    resolve()
  }))
  room.writeChain = job.catch(() => {})
  room.pcmBytes += body.length
  if (room.phase === "opening") room.phase = "recording"
  return job
}

function pokeStop(room) {
  const contents = room.contentsId != null ? webContents.fromId(room.contentsId) : null
  if (!contents || contents.isDestroyed()) return
  const source = "window.__xagentStopCapture && window.__xagentStopCapture()"
  const run = (frame) => {
    if (!frame || !frame.executeJavaScript) return
    frame.executeJavaScript(source).catch(() => {})
    for (const child of frame.frames || []) run(child)
  }
  if (contents.mainFrame) run(contents.mainFrame)
  else contents.executeJavaScript(source).catch(() => {})
}

async function reallyFinish(room) {
  room.phase = "stopping"
  await new Promise((resolve) => setTimeout(resolve, 280))
  await room.writeChain
  if (room.ffmpeg && room.ffmpeg.stdin && !room.ffmpeg.stdin.destroyed) {
    const child = room.ffmpeg
    room.ffmpeg = null
    child.stdin.end()
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try { child.kill("SIGKILL") } catch { /* 已经停了 */ }
        resolve()
      }, 12000)
      child.once("close", () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
  if (room.stream) {
    const stream = room.stream
    room.stream = null
    await new Promise((resolve) => stream.end(resolve))
    if (room.encoder === "wav" && room.pcmBytes > 0) {
      try { patchWav(room.file, 48000) } catch { /* 文件头保持原样 */ }
    }
  }
  let size = 0
  try { size = fs.statSync(room.file).size } catch { size = 0 }
  if (!room.pcmBytes || size <= 0) {
    try { if (room.file) fs.unlinkSync(room.file) } catch { /* 没有文件 */ }
    return ""
  }
  fs.mkdirSync(capturesDir(), { recursive: true })
  fs.writeFileSync(metaPath(room.id), JSON.stringify({
    id: room.id,
    url: room.url,
    name: clockName(room.startedAt),
    startedAt: room.startedAt,
    endedAt: Date.now(),
    bytes: size,
  }))
  return room.id
}

function finishRoom(id) {
  const room = rooms.get(id)
  if (!room) return Promise.resolve("")
  if (room.finishing) return room.finishing
  room.phase = "stopping"
  room.finishing = reallyFinish(room).finally(() => closeHidden(room)).then((saved) => {
    rooms.delete(id)
    return saved || ""
  })
  return room.finishing
}

function createRoom(url) {
  const id = newId()
  const room = {
    id,
    url,
    phase: "checking",
    contentsId: null,
    bound: false,
    startedAt: 0,
    pausedAt: 0,
    pausedMs: 0,
    buffer: [],
    pcmBytes: 0,
    level: 0,
    heardAt: 0,
    file: "",
    encoder: "",
    ffmpeg: null,
    stream: null,
    writeChain: Promise.resolve(),
    finishing: null,
  }
  rooms.set(id, room)
  openHidden(room)
  return room
}

function commitRoom(room) {
  if (room.phase === "recording") return
  openEncoder(room)
  room.phase = "recording"
  room.startedAt = Date.now()
  if ((room.level || 0) < QUIET_LEVEL) room.quietSince = Date.now()
  const pending = room.buffer || []
  room.buffer = []
  for (const body of pending) appendPcm(room, body)
}

function openHidden(room) {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 720,
    opacity: 0,
    skipTaskbar: true,
    focusable: false,
    hiddenInMissionControl: true,
    hasShadow: false,
    backgroundColor: "#000000",
    webPreferences: {
      partition: "persist:pianxi-douyin",
      preload: guestPreload(),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: "no-user-gesture-required",
    },
  })
  room.window = win
  const contents = win.webContents
  contents.setUserAgent(PAGE_AGENT)
  try { contents.setBackgroundThrottling(false) } catch { /* 页面自己决定 */ }
  try { contents.setAudioMuted(true) } catch { /* 关不掉就仍有声音 */ }
  contents.on("dom-ready", () => {
    if (!rooms.has(room.id) || contents.isDestroyed()) return
    bindCapture(contents.id, room.id)
  })
  win.on("closed", () => {
    room.window = null
    if (rooms.has(room.id)) finishRoom(room.id)
  })
  const releasePointer = () => {
    if (win.isDestroyed()) return
    try { win.setIgnoreMouseEvents(true) } catch { /* 挡一下鼠标也不影响录 */ }
  }
  win.on("show", releasePointer)
  win.loadURL(room.url).catch(() => {})
  win.showInactive()
  win.setOpacity(0)
  releasePointer()
}

function closeHidden(room) {
  const win = room.window
  if (!win || win.isDestroyed()) return
  room.window = null
  win.destroy()
}

async function startCapture(value) {
  const urls = liveUrls(value)
  if (!urls.length) return { ...present(), ok: false, reason: "bad-url", ids: [] }
  const ids = []
  let reason = ""
  for (const url of urls) {
    const same = [...rooms.values()].some((room) => room.url === url && room.phase !== "stopping")
    if (same) {
      reason = "duplicate"
      continue
    }
    if (rooms.size >= MAX_ROOMS) {
      reason = "full"
      break
    }
    let room = null
    try {
      room = createRoom(url)
      commitRoom(room)
    } catch {
      if (room) {
        rooms.delete(room.id)
        closeHidden(room)
      }
      reason = "failed"
      continue
    }
    ids.push(room.id)
  }
  if (!ids.length) return { ...present(), ok: false, reason: reason || "duplicate", ids: [] }
  return { ...present(), ok: true, ids, reason }
}

function bindCapture(contentsId, id) {
  const room = rooms.get(safeId(id))
  const contents = webContents.fromId(Number(contentsId) || 0)
  if (!room || !contents || contents.isDestroyed()) return { ...present(), ok: false, reason: "closed" }
  room.contentsId = contents.id
  try { contents.setAudioMuted(true) } catch { /* 关不掉就仍有声音 */ }
  try { contents.setBackgroundThrottling(false) } catch { /* 页面自己决定 */ }
  const inject = (deep) => {
    if (contents.isDestroyed() || !rooms.has(room.id)) return
    injectFrames(contents, room.id, !!deep)
  }
  inject(false)
  if (!room.bound) {
    room.bound = true
    contents.on("did-finish-load", () => inject(false))
    contents.on("did-navigate", () => inject(false))
    contents.once("destroyed", () => { if (rooms.has(room.id)) finishRoom(room.id) })
    setTimeout(() => inject(true), 4000)
  }
  return { ...present(), ok: true }
}

function pauseCapture(id) {
  const room = rooms.get(safeId(id))
  if (!room || room.phase !== "recording") return { ...present(), ok: false, reason: "closed" }
  room.phase = "paused"
  room.pausedAt = Date.now()
  if (room.quietSince) {
    room.quietMs = (room.quietMs || 0) + Math.max(0, Date.now() - room.quietSince)
    room.quietSince = 0
  }
  return { ...present(), ok: true }
}

function resumeCapture(id) {
  const room = rooms.get(safeId(id))
  if (!room || room.phase !== "paused") return { ...present(), ok: false, reason: "closed" }
  room.pausedMs = (room.pausedMs || 0) + Math.max(0, Date.now() - (room.pausedAt || Date.now()))
  room.pausedAt = 0
  room.phase = "recording"
  if ((room.quietMs || 0) > 0) room.quietSince = Date.now() - room.quietMs
  room.quietMs = 0
  return { ...present(), ok: true }
}

async function stopOne(id) {
  const room = rooms.get(id)
  if (!room) return ""
  if (!room.finishing) pokeStop(room)
  await new Promise((resolve) => setTimeout(resolve, 400))
  if (room.finishing) return room.finishing
  return finishRoom(id)
}

async function stopCapture(id) {
  const safe = safeId(id)
  if (!safe) {
    const savedIds = []
    for (const item of [...rooms.keys()]) {
      const saved = await stopOne(item)
      if (saved) savedIds.push(saved)
    }
    return { ...present(), ok: true, savedIds }
  }
  if (!rooms.has(safe)) return { ...present(), ok: true, savedId: "" }
  const savedId = await stopOne(safe)
  return {
    ...present(),
    ok: true,
    savedId: savedId || "",
    notice: savedId ? "已经记下。这段在下面。" : "这一路还没有声音，没有留下文件。",
  }
}

function removeCapture(id) {
  const safe = safeId(id)
  if (!safe) return { ...present(), ok: false, reason: "missing" }
  if (rooms.has(safe)) return { ...present(), ok: false, reason: "busy" }
  for (const dir of allCaptureDirs()) {
    for (const ext of ["m4a", "wav", "webm"]) {
      try { fs.unlinkSync(path.join(dir, `${safe}.${ext}`)) } catch { /* 已经不在 */ }
    }
    try { fs.unlinkSync(path.join(dir, `${safe}.json`)) } catch { /* 已经不在 */ }
  }
  return { ...present(), ok: true }
}

function revealCapture(id) {
  const safe = safeId(id)
  const file = safe && mediaPath(safe)
  if (!file) return { ok: false, reason: "missing" }
  shell.showItemInFolder(file)
  return { ok: true }
}

function onChunk(_event, payload) {
  const room = rooms.get(safeId(payload && payload.id))
  if (!room) return
  if (room.contentsId && _event.sender.id !== room.contentsId) return
  const body = payload.b64 ? Buffer.from(String(payload.b64), "base64") : Buffer.from(payload.bytes || [])
  if (!body.length || body.length > 1024 * 1024) return
  appendPcm(room, body)
}

function noteQuiet(room, level) {
  const now = Date.now()
  room.level = level
  if (level >= 0.008) room.heardAt = now
  if (level >= QUIET_LEVEL) {
    room.quietSince = 0
    room.quietMs = 0
    return
  }
  if (room.phase !== "recording" || room.autoStop) return
  if (!room.quietSince) room.quietSince = now - (room.quietMs || 0)
  room.quietMs = 0
  if (now - room.quietSince >= QUIET_STOP_MS) stopAuto(room.id, "quiet")
}

async function stopAuto(id, why) {
  const room = rooms.get(id)
  if (!room || room.autoStop || room.finishing || room.phase === "stopping") return
  room.autoStop = true
  const saved = await stopOne(id)
  pendingNotice = why === "offline"
    ? (saved ? "直播间已经关播，这段留下了。" : "直播间已经关播，没有留下文件。")
    : (saved ? "一个小时没有声音，这段先停下了。" : "一个小时没有声音，没有留下文件。")
}

function onLevel(event, payload) {
  const room = rooms.get(safeId(payload && payload.id))
  if (!room) return
  if (room.contentsId && event.sender.id !== room.contentsId) return
  noteQuiet(room, Number(payload.level) || 0)
}

function onOffline(event, payload) {
  const room = rooms.get(safeId(payload && payload.id))
  if (!room || room.offline) return
  if (room.contentsId && event.sender.id !== room.contentsId) return
  room.offline = true
  if (room.phase === "recording" || room.phase === "paused") stopAuto(room.id, "offline")
}

function onEnded(event, payload) {
  const room = rooms.get(safeId(payload && payload.id))
  if (!room) return
  if (room.contentsId && event.sender.id !== room.contentsId) return
  finishRoom(room.id)
}

const PAUSE_SEC = 0.4
const MIN_SPEECH = 0.7
const SPEECH_PAD = 0.08
const AUDIO_RE = /\.(m4a|wav|mp3|aac|flac|ogg|webm)$/i
let splitRunning = false
let lastSplitDir = ""

function runFfmpeg(args) {
  const bin = ffmpegBin()
  return new Promise((resolve, reject) => {
    if (!bin) {
      reject(new Error("no-ffmpeg"))
      return
    }
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] })
    let stderr = ""
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString()
      if (stderr.length > 400000) stderr = stderr.slice(-200000)
    })
    child.on("error", reject)
    child.on("close", (status) => resolve({ status, stderr }))
  })
}

function readWavPcm(file) {
  const buf = fs.readFileSync(file)
  let offset = 12
  let rate = 16000
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    if (id === "fmt ") rate = buf.readUInt32LE(offset + 12)
    if (id === "data") {
      const start = offset + 8
      const samples = Math.floor(size / 2)
      const bytes = buf.subarray(start, start + samples * 2)
      const aligned = bytes.byteOffset % 2 === 0 ? bytes : Buffer.from(bytes)
      return {
        pcm: new Int16Array(aligned.buffer, aligned.byteOffset, samples),
        rate: rate || 16000,
      }
    }
    offset += 8 + size + (size & 1)
  }
  return null
}

function frameLoudness(pcm, rate) {
  const hop = Math.max(1, Math.round(rate * 0.02))
  const frames = []
  for (let i = 0; i + hop <= pcm.length; i += hop) {
    let acc = 0
    for (let k = 0; k < hop; k += 1) {
      const sample = pcm[i + k]
      acc += sample * sample
    }
    const rms = Math.sqrt(acc / hop) / 32768
    frames.push(20 * Math.log10(rms + 1e-8))
  }
  return frames
}

function pauseThreshold(frames) {
  const audible = frames.filter((db) => db > -55).sort((a, b) => a - b)
  if (audible.length < Math.round(MIN_SPEECH / 0.02)) return null
  const level = audible[Math.floor((audible.length - 1) * 0.75)]
  return Math.min(-22, Math.max(-42, level - 14))
}

function utterancePieces(frames) {
  const threshold = pauseThreshold(frames)
  if (threshold == null) return []
  const gapFrames = Math.round(PAUSE_SEC / 0.02)
  const minFrames = Math.round(MIN_SPEECH / 0.02)
  const loud = []
  for (let i = 0; i < frames.length; i += 1) {
    if (frames[i] >= threshold) loud.push(i)
  }
  if (!loud.length) return []
  const groups = []
  let start = loud[0]
  let prev = loud[0]
  for (let n = 1; n < loud.length; n += 1) {
    const index = loud[n]
    if (index - prev > gapFrames) {
      groups.push([start, prev])
      start = index
    }
    prev = index
  }
  groups.push([start, prev])
  const duration = frames.length * 0.02
  const pieces = []
  for (const [from, to] of groups) {
    if (to - from + 1 < minFrames) continue
    const startSec = from * 0.02
    const endSec = (to + 1) * 0.02
    pieces.push({
      start: Math.max(0, startSec - (startSec > 0 ? SPEECH_PAD : 0)),
      end: Math.min(duration, endSec + SPEECH_PAD),
    })
  }
  return pieces.filter((piece) => piece.end - piece.start >= MIN_SPEECH)
}

function audioIn(dir, group) {
  const active = new Set()
  for (const room of rooms.values()) {
    if (room.file) active.add(path.resolve(room.file))
  }
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return [] }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith(".") || !AUDIO_RE.test(entry.name)) continue
    const file = path.join(dir, entry.name)
    if (active.has(path.resolve(file))) continue
    let stat = null
    try { stat = fs.statSync(file) } catch { stat = null }
    if (!stat || stat.size < 1024) continue
    const stem = path.basename(entry.name, path.extname(entry.name))
    files.push({
      file,
      group,
      name: stem,
      startedAt: stat.mtimeMs,
    })
  }
  return files
}

function sourcesIn(root) {
  const files = audioIn(root, "")
  let entries = []
  try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { entries = [] }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "切出来的") continue
    files.push(...audioIn(path.join(root, entry.name), entry.name))
  }
  files.sort((a, b) => a.startedAt - b.startedAt || a.file.localeCompare(b.file, "zh"))
  return files
}

function clipFolderName(item) {
  const base = String(item.name || "").replace(/[\\/:*?"<>|]/g, "-").trim()
  return base || "一段"
}

function tellSplit(sender, payload) {
  if (!sender || sender.isDestroyed()) return
  sender.send("capture:split-progress", payload)
}

async function splitOne(sender, item, outRoot) {
  const shown = item.group ? `${item.group} / ${item.name}` : item.name
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pianxi-split-"))
  const wav = path.join(dir, "mix.wav")
  try {
  tellSplit(sender, { phase: "listen", name: shown })
  const madeWav = await runFfmpeg([
    "-y", "-i", item.file, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav,
  ])
  if (madeWav.status !== 0 || !fs.existsSync(wav)) return 0
  const decoded = readWavPcm(wav)
  if (!decoded) return 0
  const pieces = utterancePieces(frameLoudness(decoded.pcm, decoded.rate))
  if (!pieces.length) return 0
  const folder = path.join(outRoot, item.group, clipFolderName(item))
  fs.rmSync(folder, { recursive: true, force: true })
  fs.mkdirSync(folder, { recursive: true })
  let made = 0
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i]
    tellSplit(sender, { phase: "cut", name: item.name, piece: i + 1, pieces: pieces.length })
    const out = path.join(folder, `${String(i + 1).padStart(3, "0")}.m4a`)
    const cut = await runFfmpeg([
      "-y",
      "-ss", piece.start.toFixed(3),
      "-to", piece.end.toFixed(3),
      "-i", item.file,
      "-vn",
      "-c:a", "aac",
      "-b:a", "96k",
      out,
    ])
    let size = 0
    try { size = fs.statSync(out).size } catch { size = 0 }
    if (cut.status !== 0 || size < 512) {
      try { fs.unlinkSync(out) } catch { /* 这一段没有写成 */ }
      continue
    }
    made += 1
  }
  if (!made) fs.rmSync(folder, { recursive: true, force: true })
  return made
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

async function splitCaptures(sender) {
  if (splitRunning) return { ok: false, reason: "busy" }
  if (!ffmpegBin()) return { ok: false, reason: "no-ffmpeg" }
  const parent = sender ? BrowserWindow.fromWebContents(sender) : null
  const choice = {
    title: "选择要切的音频文件夹",
    buttonLabel: "开始切分",
    properties: ["openDirectory"],
  }
  const picked = parent ? await dialog.showOpenDialog(parent, choice) : await dialog.showOpenDialog(choice)
  if (picked.canceled || !picked.filePaths[0]) return { ok: false, reason: "cancel" }
  const root = path.resolve(picked.filePaths[0])
  const sources = sourcesIn(root)
  if (!sources.length) return { ok: false, reason: "empty" }
  return runSplit(sender, sources, path.join(root, "切出来的"))
}

function pickedSources(ids) {
  const sources = []
  const seen = new Set()
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = safeId(raw)
    if (!id || seen.has(id) || rooms.has(id)) continue
    seen.add(id)
    let item = null
    for (const dir of allCaptureDirs()) {
      item = readMeta(id, dir)
      if (item) break
    }
    const file = mediaPath(id)
    if (!item || !file) continue
    sources.push({ file, group: "", name: item.name || id, startedAt: item.startedAt || 0 })
  }
  return sources
}

async function splitCaptureIds(sender, ids) {
  if (splitRunning) return { ok: false, reason: "busy" }
  if (!ffmpegBin()) return { ok: false, reason: "no-ffmpeg" }
  const sources = pickedSources(ids)
  if (!sources.length) return { ok: false, reason: "empty" }
  return runSplit(sender, sources, path.join(capturesDir(), "切出来的"))
}

async function runSplit(sender, sources, outRoot) {
  lastSplitDir = outRoot
  splitRunning = true
  try {
    let clips = 0
    for (let i = 0; i < sources.length; i += 1) {
      const item = sources[i]
      tellSplit(sender, { phase: "scan", name: item.group ? `${item.group} / ${item.name}` : item.name, index: i + 1, total: sources.length })
      try {
        clips += await splitOne(sender, item, outRoot)
      } catch {
        /* 这一段没切成，继续后面的 */
      }
    }
    return { ok: true, clips, files: sources.length }
  } catch {
    return { ok: false, reason: "failed" }
  } finally {
    splitRunning = false
  }
}

function openSplitFolder() {
  if (!lastSplitDir || !fs.existsSync(lastSplitDir)) return Promise.resolve({ ok: false })
  return shell.openPath(lastSplitDir).then((error) => ({ ok: !error }))
}

function startLiveCapture() {
  if (global.__pianxiCapture) return
  ipcMain.on("capture:chunk", onChunk)
  ipcMain.on("capture:level", onLevel)
  ipcMain.on("capture:offline", onOffline)
  ipcMain.on("capture:ended", onEnded)
  app.on("before-quit", (event) => {
    if (quitHeld || !rooms.size) return
    event.preventDefault()
    quitHeld = true
    const pending = [...rooms.keys()].map((id) => stopOne(id))
    Promise.race([
      Promise.all(pending),
      new Promise((resolve) => setTimeout(resolve, 20000)),
    ]).finally(() => app.quit())
  })
  global.__pianxiCapture = true
}

module.exports = {
  startLiveCapture,
  presentCapture: present,
  startCapture,
  bindCapture,
  pauseCapture,
  resumeCapture,
  stopCapture,
  removeCapture,
  revealCapture,
  splitCaptures,
  splitCaptureIds,
  openSplitFolder,
}
