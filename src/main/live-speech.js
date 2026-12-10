const crypto = require("crypto")
const fs = require("fs")
const path = require("path")
const tls = require("tls")

const HOST = "openspeech.bytedance.com"
const PLAN_PATH = "/api/v3/plan/tts/bidirection"
const CLONE_PATH = "/api/v3/tts/bidirection"
const DEFAULT_SPEAKER = "zh_female_vv_uranus_bigtts"
const AUDIO = 0xb
const ERROR = 0xf

let current = null
let replyJob = null
let speechFollowers = []

function stoppedError() {
  const error = new Error("已经停下。")
  error.code = "SPEECH_STOPPED"
  return error
}

function speechDir() {
  const { app } = require("electron")
  const dir = path.join(app.getPath("userData"), "live-speech")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function headerValue(value) {
  return String(value || "").replace(/[\r\n]/g, "").trim()
}

function encodeSpeech({ event, sessionId, payload }) {
  const body = Buffer.from(String(payload == null ? "{}" : payload))
  const header = Buffer.from([0x11, 0x14, 0x10, 0x00])
  const eventBuf = Buffer.alloc(4)
  eventBuf.writeInt32BE(event)
  const parts = [header, eventBuf]
  if (event !== 1 && event !== 2) {
    const id = Buffer.from(String(sessionId || ""))
    const len = Buffer.alloc(4)
    len.writeUInt32BE(id.length)
    parts.push(len, id)
  }
  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length)
  parts.push(size, body)
  return Buffer.concat(parts)
}

function need(data, offset, size) {
  if (offset < 0 || size < 0 || offset + size > data.length) {
    throw new Error("语音回来的格式不对。")
  }
}

function decodeSpeech(data) {
  need(data, 0, 4)
  const headerSize = (data[0] & 0x0f) * 4
  const type = data[1] >> 4
  const flag = data[1] & 0x0f
  let offset = headerSize
  let errorCode = 0
  if (type === ERROR) {
    need(data, offset, 4)
    errorCode = data.readUInt32BE(offset)
    offset += 4
  }
  let event = 0
  if (flag === 0x4) {
    need(data, offset, 4)
    event = data.readInt32BE(offset)
    offset += 4
    const skipSession = event === 1 || event === 2 || event === 50 || event === 51 || event === 52
    if (!skipSession) {
      need(data, offset, 4)
      const size = data.readUInt32BE(offset)
      offset += 4
      need(data, offset, size)
      offset += size
    }
    if (event === 50 || event === 51 || event === 52) {
      need(data, offset, 4)
      const size = data.readUInt32BE(offset)
      offset += 4
      need(data, offset, size)
      offset += size
    }
  } else if (flag === 0x1 || flag === 0x3) {
    need(data, offset, 4)
    offset += 4
  }
  need(data, offset, 4)
  const size = data.readUInt32BE(offset)
  offset += 4
  need(data, offset, size)
  const payload = data.slice(offset, offset + size)
  offset += size
  if (offset !== data.length) throw new Error("语音回来的格式不对。")
  return { type, event, errorCode, payload }
}

function readMessage(payload) {
  try {
    const data = JSON.parse(Buffer.from(payload || "").toString("utf8"))
    return data && typeof data === "object" ? data : {}
  } catch {
    return {}
  }
}

function serviceName(cloned) {
  return cloned ? "豆包语音" : "方舟语音"
}

function keyError(cloned) {
  return cloned
    ? new Error("这把豆包语音 API Key 没有通过。到豆包语音控制台的 API Key 管理再对一下。")
    : new Error("这把专属 Key 没有通过。到方舟控制台「订阅 → Agent Plan → 使用配置」再对一下。")
}

function failText(msg, cloned) {
  const data = readMessage(msg.payload)
  const detail = String(data.message || data.error || "").replace(/\s+/g, " ").trim().slice(0, 80)
  if (/speaker|voice|resource|音色/i.test(detail)) {
    return new Error("这个音色 ID 用不了。到设置里改一下，或先留空用通用音色。")
  }
  if (/unauthorized|forbidden|invalid api key|api key|401|403/i.test(detail)) return keyError(cloned)
  if (detail) return new Error(`${serviceName(cloned)}没有读出来。${detail}`)
  return new Error(`${serviceName(cloned)}没有读出来。`)
}

function httpFail(status, cloned) {
  if (/401|403/.test(status)) return keyError(cloned)
  return new Error(`${serviceName(cloned)}没有接通。`)
}

class SpeechSocket {
  constructor(socket) {
    this.socket = socket
    this.buffer = Buffer.alloc(0)
    this.queue = []
    this.pending = null
    this.failed = null
    this.fragments = []
    this.fragmentOp = 0
    socket.on("data", (chunk) => this.push(chunk))
    socket.on("error", (error) => this.fail(error && error.code === "SPEECH_STOPPED" ? error : new Error("语音连接断了。")))
    socket.on("close", () => this.fail(new Error("语音连接断了。")))
  }

  fail(error) {
    if (this.failed) return
    this.failed = error instanceof Error ? error : new Error("语音连接断了。")
    if (this.pending) {
      const pending = this.pending
      this.pending = null
      pending.reject(this.failed)
    }
    try { this.socket.destroy() } catch { /* already closed */ }
  }

  send(opcode, payload) {
    if (this.failed) throw this.failed
    const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || "")
    const mask = crypto.randomBytes(4)
    let header
    if (body.length < 126) {
      header = Buffer.from([0x80 | opcode, 0x80 | body.length])
    } else if (body.length < 65536) {
      header = Buffer.alloc(4)
      header[0] = 0x80 | opcode
      header[1] = 0x80 | 126
      header.writeUInt16BE(body.length, 2)
    } else {
      header = Buffer.alloc(10)
      header[0] = 0x80 | opcode
      header[1] = 0x80 | 127
      header.writeBigUInt64BE(BigInt(body.length), 2)
    }
    const masked = Buffer.alloc(body.length)
    for (let i = 0; i < body.length; i += 1) masked[i] = body[i] ^ mask[i % 4]
    this.socket.write(Buffer.concat([header, mask, masked]))
  }

  sendEvent(event, sessionId, payload) {
    this.send(2, encodeSpeech({ event, sessionId, payload }))
  }

  destroy() {
    if (this.failed) return
    try { this.send(8, Buffer.alloc(0)) } catch { /* closing */ }
    this.fail(stoppedError())
  }

  next(timeoutMs) {
    if (this.queue.length) return Promise.resolve(this.queue.shift())
    if (this.failed) return Promise.reject(this.failed)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null
        reject(new Error("方舟语音等太久了，这次没读出来。"))
      }, timeoutMs)
      this.pending = {
        resolve: (msg) => { clearTimeout(timer); resolve(msg) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      }
    })
  }

  push(chunk) {
    if (this.failed) return
    this.buffer = Buffer.concat([this.buffer, chunk])
    try {
      while (this.takeFrame()) { /* drain */ }
    } catch (error) {
      this.fail(error)
    }
  }

  takeFrame() {
    if (this.buffer.length < 2) return false
    const opcode = this.buffer[0] & 0x0f
    const fin = (this.buffer[0] & 0x80) !== 0
    let length = this.buffer[1] & 0x7f
    let offset = 2
    if (length === 126) {
      if (this.buffer.length < 4) return false
      length = this.buffer.readUInt16BE(2)
      offset = 4
    } else if (length === 127) {
      if (this.buffer.length < 10) return false
      const big = this.buffer.readBigUInt64BE(2)
      if (big > 8n * 1024n * 1024n) throw new Error("语音回来的格式不对。")
      length = Number(big)
      offset = 10
    }
    const masked = (this.buffer[1] & 0x80) !== 0
    const maskLen = masked ? 4 : 0
    if (this.buffer.length < offset + maskLen + length) return false
    let payload = this.buffer.slice(offset + maskLen, offset + maskLen + length)
    if (masked) {
      const mask = this.buffer.slice(offset, offset + 4)
      payload = Buffer.from(payload)
      for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i % 4]
    }
    this.buffer = this.buffer.slice(offset + maskLen + length)
    this.onFrame(fin, opcode, payload)
    return true
  }

  onFrame(fin, opcode, payload) {
    if (opcode === 9) {
      this.send(10, payload)
      return
    }
    if (opcode === 10) return
    if (opcode === 8) {
      this.fail(new Error("语音连接断了。"))
      return
    }
    if (opcode === 1 || opcode === 2) {
      this.fragments = [payload]
      this.fragmentOp = opcode
    } else if (opcode === 0) {
      this.fragments.push(payload)
    } else {
      return
    }
    if (!fin) return
    const op = this.fragmentOp
    const data = Buffer.concat(this.fragments)
    this.fragments = []
    this.fragmentOp = 0
    if (op !== 2) throw new Error("语音回来的格式不对。")
    this.deliver(data)
  }

  deliver(data) {
    const msg = decodeSpeech(data)
    if (this.pending) {
      const pending = this.pending
      this.pending = null
      pending.resolve(msg)
      return
    }
    this.queue.push(msg)
  }
}

function openSocket(headers, job, requestPath) {
  return new Promise((resolve, reject) => {
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      try { socket.destroy() } catch { /* already closed */ }
      reject(error)
    }
    const socket = tls.connect({ host: HOST, port: 443, servername: HOST }, () => {
      if (settled) return
      if (job.stopped) {
        fail(stoppedError())
        return
      }
      const lines = [
        `GET ${requestPath} HTTP/1.1`,
        `Host: ${HOST}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString("base64")}`,
        "Sec-WebSocket-Version: 13",
        ...Object.entries(headers).map(([name, value]) => `${name}: ${headerValue(value)}`),
        "",
        "",
      ]
      socket.write(lines.join("\r\n"))
    })
    let handshake = Buffer.alloc(0)
    const offline = new Error(`${serviceName(job.cloned)}没有接通。`)
    const timer = setTimeout(() => fail(offline), 15000)
    socket.on("error", () => fail(job.stopped ? stoppedError() : offline))
    socket.on("close", () => fail(job.stopped ? stoppedError() : offline))
    socket.on("data", (chunk) => {
      if (settled) return
      handshake = Buffer.concat([handshake, chunk])
      const split = handshake.indexOf("\r\n\r\n")
      if (split < 0) return
      clearTimeout(timer)
      const head = handshake.slice(0, split).toString("utf8")
      const status = head.split("\r\n")[0] || ""
      if (!/^HTTP\/1\.[01] 101\b/.test(status)) {
        fail(httpFail(status, job.cloned))
        return
      }
      settled = true
      socket.removeAllListeners("data")
      socket.removeAllListeners("error")
      socket.removeAllListeners("close")
      const client = new SpeechSocket(socket)
      const rest = handshake.slice(split + 4)
      if (rest.length) client.push(rest)
      resolve(client)
    })
  })
}

function speechProductKey(id) {
  const clean = String(id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)
  return clean
}

function savedSpeech(productId) {
  const want = speechProductKey(productId)
  const dir = speechDir()
  if (!want || !fs.existsSync(dir)) return []
  const newest = new Map()
  for (const name of fs.readdirSync(dir)) {
    if (/^read-\d+-\d+\.mp3$/.test(name)) {
      try { fs.unlinkSync(path.join(dir, name)) } catch { /* 旧的混用声音删掉 */ }
      continue
    }
    const match = /^read-(\d+)-([a-zA-Z0-9_-]+)-(\d+)\.mp3$/.exec(name)
    if (!match || match[2] !== want) continue
    const stamp = Number(match[1])
    const index = Number(match[3])
    if (!Number.isInteger(index) || index < 0 || index > 799) continue
    const prev = newest.get(index)
    if (!prev || stamp > prev.stamp) newest.set(index, { stamp, file: path.join(dir, name) })
  }
  return [...newest.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, item]) => ({ index, url: publish(item.file) }))
}

function clearOldSpeech(productId) {
  const want = speechProductKey(productId)
  const dir = speechDir()
  if (!fs.existsSync(dir)) return
  for (const name of fs.readdirSync(dir)) {
    if (/^read-\d+-\d+\.mp3$/.test(name)) {
      try { fs.unlinkSync(path.join(dir, name)) } catch { /* 旧的混用声音删掉 */ }
      continue
    }
    if (!want) continue
    const match = /^read-\d+-([a-zA-Z0-9_-]+)-\d+\.mp3$/.exec(name)
    if (!match || match[1] !== want) continue
    try { fs.unlinkSync(path.join(dir, name)) } catch { /* 正在读的文件下一轮再删 */ }
  }
}

function speechFileFromUrl(url) {
  let parsed
  try { parsed = new URL(String(url || "")) } catch { return "" }
  if (parsed.protocol !== "pianxi:") return ""
  const raw = parsed.searchParams.get("path")
  if (!raw) return ""
  const file = path.resolve(raw)
  const dir = path.resolve(speechDir())
  if (file !== dir && !file.startsWith(dir + path.sep)) return ""
  if (!/^(?:read|aside)-\d+-[a-zA-Z0-9_-]+-\d+\.mp3$/.test(path.basename(file))) return ""
  return file
}

function dropPlayedSpeech(keepUrls) {
  const keep = new Set()
  for (const url of Array.isArray(keepUrls) ? keepUrls : []) {
    const file = speechFileFromUrl(url)
    if (file) keep.add(file)
  }
  const dir = speechDir()
  if (!fs.existsSync(dir)) return { removed: 0 }
  let removed = 0
  for (const name of fs.readdirSync(dir)) {
    const read = /^read-.*\.mp3$/.test(name)
    const reply = /^reply-.*\.mp3$/.test(name)
    if (!read && !(reply && keep.size === 0)) continue
    const file = path.resolve(path.join(dir, name))
    if (read && keep.has(file)) continue
    try {
      fs.unlinkSync(file)
      removed += 1
    } catch { /* 正在读的文件下一轮再删 */ }
  }
  return { removed }
}

function publish(file) {
  const { allowSource } = require("./protocol")
  allowSource(file)
  return `pianxi://frame/?path=${encodeURIComponent(path.resolve(file))}&v=${Date.now()}`
}

async function take(job, socket, timeoutMs) {
  if (job.stopped) throw stoppedError()
  try {
    return await socket.next(timeoutMs)
  } catch (error) {
    if (job.stopped) throw stoppedError()
    throw error
  }
}

async function waitFor(job, socket, event) {
  while (true) {
    const msg = await take(job, socket, 40000)
    if (msg.type === ERROR || msg.event === 51 || msg.event === 153) throw failText(msg, job.cloned)
    if (msg.event === event) return msg
    if (msg.event === 151) throw new Error("这一段已经停下。")
  }
}

function normalizeBlocks(input) {
  const source = Array.isArray(input) ? input : []
  const blocks = []
  for (const item of source) {
    if (!item || typeof item !== "object") continue
    const text = String(item.text || "").replace(/\s+\n/g, "\n").trim()
    const index = Number(item.index)
    if (!text || !Number.isInteger(index) || index < 0 || index > 998) continue
    blocks.push({ index, text: text.slice(0, 2000) })
    if (blocks.length >= 800) break
  }
  return blocks
}

function createGroup(total) {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { total, left: total, settled: false, promise, resolve, reject }
}

function failGroup(group, error) {
  if (!group || group.settled) return
  group.settled = true
  group.reject(error)
}

function stopSpeaking() {
  const pending = speechFollowers.splice(0)
  for (const block of pending) failGroup(block.group, stoppedError())
  if (!current) return
  current.stopped = true
  if (current.socket) current.socket.destroy()
}

function stopReply() {
  if (!replyJob) return
  replyJob.stopped = true
  if (replyJob.socket) replyJob.socket.destroy()
}

async function speakLine(job, socket, text) {
  const sessionId = crypto.randomUUID().replace(/-/g, "").slice(0, 12)
  const speaker = headerValue(job.speaker)
  socket.sendEvent(100, sessionId, JSON.stringify({
    user: { uid: "pianxi" },
    event: 100,
    namespace: "BidirectionalTTS",
    req_params: {
      speaker,
      audio_params: { format: "mp3", sample_rate: 24000, bit_rate: 64000 },
      ...(job.cloned ? { additions: JSON.stringify({ model_type: 4 }) } : {}),
    },
  }))
  await waitFor(job, socket, 150)
  socket.sendEvent(200, sessionId, JSON.stringify({
    user: { uid: "pianxi" },
    event: 200,
    namespace: "BidirectionalTTS",
    req_params: { text },
  }))
  socket.sendEvent(102, sessionId, "{}")
  const chunks = []
  while (true) {
    const msg = await take(job, socket, 40000)
    if (msg.type === ERROR || msg.event === 153 || msg.event === 51) throw failText(msg, job.cloned)
    if (msg.type === AUDIO && msg.payload.length) chunks.push(msg.payload)
    if (msg.event === 152) break
  }
  if (!chunks.length) throw new Error("这一段没有读出声音。")
  if (job.stopped) throw stoppedError()
  return Buffer.concat(chunks)
}

function speechReady() {
  const { readSettings } = require("./settings-store")
  const settings = readSettings()
  const speaker = headerValue(settings.speechSpeaker) || DEFAULT_SPEAKER
  if (!/^[\w-]{2,80}$/.test(speaker)) throw new Error("音色 ID 只能是字母、数字、下划线或横线。")
  const cloned = speaker.startsWith("S_")
  const key = headerValue(cloned ? settings.speechCloneKey : settings.speechKey)
  if (!key) {
    throw new Error(cloned
      ? "还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。"
      : "还没有 Agent Plan 的专属 Key。到设置里填上，再来读。")
  }
  return { speaker, cloned, key }
}

function finishBlock(group) {
  if (!group || group.settled) return
  group.left -= 1
  if (group.left > 0) return
  group.settled = true
  group.resolve({ count: group.total })
}

async function speakBlocks(blocks, onPart, options = {}) {
  const prepared = normalizeBlocks(blocks)
  if (!prepared.length) throw new Error("还没有讲解。")
  const token = Number(options.token) || 0
  const productId = options.productId || ""
  if (options.follow && current && !current.stopped) {
    const group = createGroup(prepared.length)
    for (const block of prepared) speechFollowers.push({ ...block, token, productId, group, onPart })
    return group.promise
  }
  const { speaker, cloned, key } = speechReady()
  stopSpeaking()
  const job = { stopped: false, socket: null, cloned, speaker }
  current = job
  const root = createGroup(prepared.length)
  const queue = prepared.map((block) => ({ ...block, token, productId, group: root, onPart }))
  let socket = null
  try {
    if (!options.keep) clearOldSpeech(productId)
    socket = await openSocket({
      "X-Api-Key": key,
      "X-Api-Resource-Id": cloned ? "seed-icl-2.0" : "seed-tts-2.0",
      "X-Api-Connect-Id": crypto.randomUUID(),
      "X-Control-Require-Usage-Tokens-Return": "*",
    }, job, cloned ? CLONE_PATH : PLAN_PATH)
    job.socket = socket
    if (job.stopped || current !== job) throw stoppedError()
    socket.sendEvent(1, "", "{}")
    await waitFor(job, socket, 50)
    while (true) {
      if (job.stopped || current !== job) throw stoppedError()
      const block = queue.shift() || speechFollowers.shift()
      if (!block) break
      const audio = await speakLine(job, socket, block.text)
      if (job.stopped || current !== job) throw stoppedError()
      const file = path.join(speechDir(), `read-${Date.now()}-${speechProductKey(block.productId) || "loose"}-${block.index}.mp3`)
      fs.writeFileSync(file, audio)
      const emit = block.onPart || onPart
      if (emit) emit({ token: block.token, index: block.index, url: publish(file) })
      finishBlock(block.group)
    }
    if (!job.stopped) socket.sendEvent(2, "", "{}")
    if (!root.settled) {
      root.settled = true
      root.resolve({ count: prepared.length })
    }
    return root.promise
  } catch (error) {
    failGroup(root, error)
    const rest = speechFollowers.splice(0)
    for (const block of rest) failGroup(block.group, error)
    throw error
  } finally {
    if (socket) socket.destroy()
    if (current === job) current = null
  }
}

async function speakMore(blocks, onPart, token, productId) {
  if (current && !current.stopped) return speakBlocks(blocks, onPart, { follow: true, token, productId })
  return speakBlocks(blocks, onPart, { keep: true, token, productId })
}

let asideJob = null
let asideEpoch = 0
let asideChain = Promise.resolve()

function stopAside() {
  asideEpoch += 1
  if (!asideJob) return
  asideJob.stopped = true
  if (asideJob.socket) asideJob.socket.destroy()
}

async function speakAsideNow(blocks, token, productId) {
  const prepared = normalizeBlocks(blocks)
  if (!prepared.length) throw new Error("还没有讲解。")
  const epoch = asideEpoch
  const { speaker, cloned, key } = speechReady()
  const job = { stopped: false, socket: null, cloned, speaker }
  asideJob = job
  let socket = null
  const parts = []
  try {
    socket = await openSocket({
      "X-Api-Key": key,
      "X-Api-Resource-Id": cloned ? "seed-icl-2.0" : "seed-tts-2.0",
      "X-Api-Connect-Id": crypto.randomUUID(),
      "X-Control-Require-Usage-Tokens-Return": "*",
    }, job, cloned ? CLONE_PATH : PLAN_PATH)
    job.socket = socket
    if (job.stopped || asideJob !== job || epoch !== asideEpoch) throw stoppedError()
    socket.sendEvent(1, "", "{}")
    await waitFor(job, socket, 50)
    for (const block of prepared) {
      if (job.stopped || asideJob !== job || epoch !== asideEpoch) throw stoppedError()
      const audio = await speakLine(job, socket, block.text)
      if (job.stopped || asideJob !== job || epoch !== asideEpoch) throw stoppedError()
      const file = path.join(speechDir(), `aside-${Date.now()}-${speechProductKey(productId) || "loose"}-${block.index}.mp3`)
      fs.writeFileSync(file, audio)
      parts.push({ token, index: block.index, url: publish(file) })
    }
    if (!job.stopped && asideJob === job) socket.sendEvent(2, "", "{}")
    return parts
  } finally {
    if (socket) socket.destroy()
    if (asideJob === job) asideJob = null
  }
}

function speakAside(blocks, token, productId) {
  const epoch = asideEpoch
  const run = asideChain.then(() => {
    if (epoch !== asideEpoch) throw stoppedError()
    return speakAsideNow(blocks, token, productId)
  })
  asideChain = run.then(() => {}, () => {})
  return run
}

function clearOldReplies() {
  const dir = speechDir()
  for (const name of fs.readdirSync(dir)) {
    if (/^reply-\d+\.mp3$/.test(name)) fs.unlinkSync(path.join(dir, name))
  }
}

async function speakReply(text) {
  const line = String(text || "").replace(/\s+\n/g, "\n").trim().slice(0, 200)
  if (line.length < 2) throw new Error("这句回复没有写好。")
  const { readSettings } = require("./settings-store")
  const settings = readSettings()
  const speaker = headerValue(settings.speechSpeaker) || DEFAULT_SPEAKER
  if (!/^[\w-]{2,80}$/.test(speaker)) throw new Error("音色 ID 只能是字母、数字、下划线或横线。")
  const cloned = speaker.startsWith("S_")
  const key = headerValue(cloned ? settings.speechCloneKey : settings.speechKey)
  if (!key) {
    throw new Error(cloned
      ? "还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。"
      : "还没有 Agent Plan 的专属 Key。到设置里填上，再来读。")
  }
  stopReply()
  const job = { stopped: false, socket: null, cloned, speaker }
  replyJob = job
  let socket = null
  try {
    clearOldReplies()
    socket = await openSocket({
      "X-Api-Key": key,
      "X-Api-Resource-Id": cloned ? "seed-icl-2.0" : "seed-tts-2.0",
      "X-Api-Connect-Id": crypto.randomUUID(),
      "X-Control-Require-Usage-Tokens-Return": "*",
    }, job, cloned ? CLONE_PATH : PLAN_PATH)
    job.socket = socket
    if (job.stopped || replyJob !== job) throw stoppedError()
    socket.sendEvent(1, "", "{}")
    await waitFor(job, socket, 50)
    const audio = await speakLine(job, socket, line)
    if (job.stopped || replyJob !== job) throw stoppedError()
    const file = path.join(speechDir(), `reply-${Date.now()}.mp3`)
    fs.writeFileSync(file, audio)
    if (!job.stopped) socket.sendEvent(2, "", "{}")
    return { url: publish(file) }
  } finally {
    if (socket) socket.destroy()
    if (replyJob === job) replyJob = null
  }
}

async function readLiveScript(input, onPart) {
  return speakBlocks(input && input.blocks, onPart, { token: Number(input && input.token) || 0, productId: input && input.productId })
}

async function readLiveMore(input, onPart) {
  return speakMore(input && input.blocks, onPart, Number(input && input.token) || 0, input && input.productId)
}

function bankDir() {
  const dir = path.join(speechDir(), "bank")
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function playerFolderFile() {
  return path.join(speechDir(), "player-folder.json")
}

function readPlayerFolder() {
  try {
    const saved = JSON.parse(fs.readFileSync(playerFolderFile(), "utf8"))
    const folder = path.resolve(String(saved.folder || ""))
    if (folder && fs.existsSync(folder) && fs.statSync(folder).isDirectory()) return folder
  } catch { /* 还没选过，用生成声音的文件夹 */ }
  return bankDir()
}

function rememberAudioFolder(folder) {
  const resolved = path.resolve(String(folder || ""))
  if (!resolved || !fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error("这个文件夹没法用。")
  }
  fs.writeFileSync(playerFolderFile(), JSON.stringify({ folder: resolved }))
  return listAudioFolder()
}

function listAudioFolder() {
  settleNumberedBank()
  const dir = readPlayerFolder()
  const { allowSource } = require("./protocol")
  const { frameUrl } = require("./files")
  const files = []
  const seen = new Set()
  const collect = (folder) => {
    let resolved = ""
    try { resolved = fs.realpathSync(folder) } catch { return }
    if (seen.has(resolved)) return
    seen.add(resolved)
    let names = []
    try { names = fs.readdirSync(resolved) } catch { return }
    for (const name of names) {
      if (name.startsWith(".")) continue
      const full = path.join(resolved, name)
      let stat = null
      try { stat = fs.lstatSync(full) } catch { continue }
      if (stat.isSymbolicLink() || stat.isDirectory()) {
        collect(full)
        continue
      }
      const ext = path.extname(name).toLowerCase()
      if (![".mp3", ".m4a", ".wav"].includes(ext)) continue
      allowSource(full)
      files.push({
        name: path.basename(name, ext),
        url: frameUrl(full),
      })
    }
  }
  collect(dir)
  files.sort((a, b) => a.name.localeCompare(b.name, "zh"))
  const isBank = path.resolve(dir) === path.resolve(bankDir())
  return {
    label: isBank ? "讲解声音" : path.basename(dir),
    count: files.length,
    files,
    folder: dir,
  }
}

function randomToken(bytes) {
  return crypto.randomBytes(bytes).toString("hex")
}

function bankManifest() {
  return path.join(speechDir(), "voice-bank.json")
}

function freshBatchDir() {
  const root = bankDir()
  let id = randomToken(4)
  let dir = path.join(root, id)
  while (fs.existsSync(dir)) {
    id = randomToken(4)
    dir = path.join(root, id)
  }
  fs.mkdirSync(dir)
  return { id, dir }
}

function freshAudioName(dir) {
  let name = `${randomToken(8)}.mp3`
  while (fs.existsSync(path.join(dir, name))) name = `${randomToken(8)}.mp3`
  return name
}

function stripVoiceIndex(line) {
  const normalized = String(line || "").replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
  return normalized.replace(
    /^\s*(?:[(（]\s*\d{1,3}\s*[)）]|[①-⑳]|[一二三四五六七八九十]{1,3}\s*[、.．]|\d{1,3}\s*[.、．)）:：]|\d{1,3}(?=\s))\s*/,
    ""
  ).trim()
}

function splitVoiceLines(text) {
  const raw = String(text || "").replace(/\r\n/g, "\n").trim()
  if (!raw) return []
  return raw.split("\n").map((line) => stripVoiceIndex(line).replace(/\s+/g, " ").trim()).filter(Boolean)
}

function readVoiceManifest() {
  const files = [bankManifest(), path.join(bankDir(), "bank.json")]
  for (const file of files) {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"))
      const lines = Array.isArray(data.lines) ? data.lines : []
      return {
        speaker: String(data.speaker || ""),
        lines: lines.map((line) => ({
          text: String(line.text || ""),
          file: String(line.file || ""),
          index: Number(line.index) || 0,
        })).filter((line) => line.text || line.file),
      }
    } catch { /* 下一处 */ }
  }
  return { speaker: "", lines: [] }
}

function readVoiceBank() {
  settleNumberedBank()
  const saved = readVoiceManifest()
  const lines = saved.lines.filter((line) => line.text && line.file && !/^bank-\d+\.mp3$/.test(line.file))
  return { count: lines.length, lines }
}

function writeVoiceBank(lines, speaker) {
  const body = {
    speaker: String(speaker || ""),
    lines: lines.map((line) => ({
      text: line.text,
      file: line.file,
    })),
  }
  fs.writeFileSync(bankManifest(), JSON.stringify(body, null, 2))
}

function settleNumberedBank() {
  const root = bankDir()
  const numbered = []
  let names = []
  try { names = fs.readdirSync(root) } catch { return }
  for (const name of names) {
    const match = /^bank-(\d+)\.mp3$/.exec(name)
    if (match) numbered.push({ index: Number(match[1]), name })
  }
  if (!numbered.length) return
  numbered.sort((a, b) => a.index - b.index)
  const previous = readVoiceManifest()
  const byIndex = new Map()
  for (const line of previous.lines) {
    if (line.index) byIndex.set(line.index, line.text)
  }
  const batch = freshBatchDir()
  const moved = []
  for (const item of numbered) {
    const fileName = freshAudioName(batch.dir)
    fs.renameSync(path.join(root, item.name), path.join(batch.dir, fileName))
    const text = byIndex.get(item.index) || ""
    if (text) moved.push({ text, file: `${batch.id}/${fileName}` })
    else moved.push({ text: "", file: `${batch.id}/${fileName}` })
  }
  const kept = previous.lines.filter((line) => line.file && !/^bank-\d+\.mp3$/.test(path.basename(line.file)) && !/^bank-\d+\.mp3$/.test(line.file))
  writeVoiceBank(kept.concat(moved).filter((line) => line.file), previous.speaker)
  try { fs.unlinkSync(path.join(root, "bank.json")) } catch { /* 旧清单已经不用 */ }
}

let bankJob = null
let bankStopWanted = false

function stopVoiceBank() {
  bankStopWanted = true
  if (!bankJob) return
  bankJob.stopped = true
  if (bankJob.socket) bankJob.socket.destroy()
}

async function saveVoiceBank(text, onPart) {
  const lines = splitVoiceLines(text)
  if (!lines.length) throw new Error("先写下要读的话。")
  const long = lines.findIndex((line) => line.length > 300)
  if (long >= 0) throw new Error(`第 ${long + 1} 段太长了，拆开再生成。`)
  const short = lines.findIndex((line) => line.length < 2)
  if (short >= 0) throw new Error(`第 ${short + 1} 段太短了。`)
  const { readSettings } = require("./settings-store")
  const settings = readSettings()
  const speaker = headerValue(settings.speechSpeaker)
  if (!speaker.startsWith("S_")) throw new Error("讲解音色要填复刻好的 S_ 音色 ID。")
  if (!/^[\w-]{2,80}$/.test(speaker)) throw new Error("音色 ID 只能是字母、数字、下划线或横线。")
  const key = headerValue(settings.speechCloneKey)
  if (!key) throw new Error("还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。")
  if (bankJob) {
    bankJob.stopped = true
    if (bankJob.socket) bankJob.socket.destroy()
  }
  bankStopWanted = false
  const job = { stopped: false, socket: null, cloned: true, speaker }
  bankJob = job
  if (bankStopWanted) throw stoppedError()
  let socket = null
  const saved = readVoiceBank().lines.slice()
  const batch = freshBatchDir()
  const added = []
  try {
    socket = await openSocket({
      "X-Api-Key": key,
      "X-Api-Resource-Id": "seed-icl-2.0",
      "X-Api-Connect-Id": crypto.randomUUID(),
      "X-Control-Require-Usage-Tokens-Return": "*",
    }, job, CLONE_PATH)
    job.socket = socket
    if (job.stopped || bankStopWanted || bankJob !== job) throw stoppedError()
    socket.sendEvent(1, "", "{}")
    await waitFor(job, socket, 50)
    for (let index = 0; index < lines.length; index += 1) {
      if (job.stopped || bankJob !== job) throw stoppedError()
      const audio = await speakLine(job, socket, lines[index])
      if (job.stopped || bankJob !== job) throw stoppedError()
      const fileName = freshAudioName(batch.dir)
      const rel = `${batch.id}/${fileName}`
      fs.writeFileSync(path.join(batch.dir, fileName), audio)
      const line = { text: lines[index], file: rel }
      saved.push(line)
      added.push(line)
      writeVoiceBank(saved, speaker)
      if (onPart) onPart({ batch: index + 1, total: lines.length, text: lines[index] })
    }
    if (!job.stopped && bankJob === job) socket.sendEvent(2, "", "{}")
    return { count: added.length, kept: saved.length - added.length }
  } finally {
    if (socket) socket.destroy()
    if (bankJob === job) bankJob = null
  }
}

module.exports = {
  readLiveScript,
  readLiveMore,
  speakAside,
  stopAside,
  speakReply,
  savedSpeech,
  dropPlayedSpeech,
  stopSpeaking,
  readVoiceBank,
  saveVoiceBank,
  stopVoiceBank,
  voiceBankDir: () => {
    settleNumberedBank()
    return bankDir()
  },
  listAudioFolder,
  rememberAudioFolder,
  audioFolderPath: readPlayerFolder,
  encodeSpeech,
  decodeSpeech,
  DEFAULT_SPEAKER,
}
