#!/usr/bin/env node
const fs = require("fs")
const http = require("http")
const os = require("os")
const path = require("path")

function gateFiles() {
  const home = os.homedir()
  return [
    path.join(home, "Library", "Application Support", "pianxi", "capture-gate.json"),
    path.join(home, "Library", "Application Support", "X-Agent", "capture-gate.json"),
    path.join(home, "Library", "Application Support", "杨六郎Agent", "capture-gate.json"),
  ]
}

function readGate() {
  for (const file of gateFiles()) {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"))
      const port = Number(data && data.port)
      const token = String(data && data.token || "")
      if (port > 0 && token) return { port, token }
    } catch { /* 下一处 */ }
  }
  return null
}

function request(method, url, body) {
  return new Promise((resolve) => {
    const parsed = new URL(url)
    const payload = body ? Buffer.from(JSON.stringify(body)) : null
    const req = http.request({
      hostname: "127.0.0.1",
      port: parsed.port,
      path: `${parsed.pathname}${parsed.search}`,
      method,
      headers: payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {},
      timeout: 40000,
    }, (res) => {
      const chunks = []
      res.on("data", (chunk) => chunks.push(chunk))
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))) } catch { resolve(null) }
      })
    })
    req.on("error", () => resolve(null))
    req.on("timeout", () => {
      req.destroy()
      resolve(null)
    })
    if (payload) req.write(payload)
    req.end()
  })
}

function writeMessage(message) {
  const body = Buffer.from(JSON.stringify(message))
  const head = Buffer.alloc(4)
  head.writeUInt32LE(body.length, 0)
  try {
    fs.writeSync(1, Buffer.concat([head, body]))
  } catch {
    process.exit(0)
  }
}

const inbox = []
let inboxWait = null
let pendingLen = null
const pending = []

function takeBytes(count) {
  const chunks = []
  let left = count
  while (left > 0 && inbox.length) {
    const head = inbox[0]
    if (head.length <= left) {
      chunks.push(inbox.shift())
      left -= head.length
    } else {
      chunks.push(head.subarray(0, left))
      inbox[0] = head.subarray(left)
      left = 0
    }
  }
  if (left > 0) return null
  return Buffer.concat(chunks)
}

function pumpInbox() {
  while (true) {
    if (pendingLen == null) {
      const head = takeBytes(4)
      if (!head) return
      pendingLen = head.readUInt32LE(0)
      if (!pendingLen || pendingLen > 1024 * 1024) {
        pendingLen = null
        continue
      }
    }
    const body = takeBytes(pendingLen)
    if (!body) return
    pendingLen = null
    let message = null
    try { message = JSON.parse(body.toString("utf8")) } catch { message = null }
    if (inboxWait && message) {
      const done = inboxWait
      inboxWait = null
      done(message)
    } else if (message) {
      pending.push(message)
    }
  }
}

process.stdin.on("data", (chunk) => {
  inbox.push(Buffer.from(chunk))
  pumpInbox()
})
process.stdin.on("end", () => process.exit(0))

function readResult(id, wait = 30000) {
  return new Promise((resolve) => {
    const ready = pending.findIndex((item) => item && item.id === id)
    if (ready >= 0) {
      resolve(pending.splice(ready, 1)[0])
      return
    }
    const timer = setTimeout(() => {
      if (inboxWait) inboxWait = null
      resolve(null)
    }, wait)
    inboxWait = (message) => {
      clearTimeout(timer)
      resolve(message && message.id === id ? message : null)
    }
  })
}

async function loop() {
  const gate = readGate()
  if (!gate) {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return loop()
  }
  const data = await request("GET", `http://127.0.0.1:${gate.port}/capture/wait?token=${encodeURIComponent(gate.token)}&pid=${process.pid}`)
  if (data && data.replaced) process.exit(0)
  const command = data && data.command
  if (!command || !command.id) return loop()
  writeMessage(command)
  const result = await readResult(command.id, 40000)
  await request("POST", `http://127.0.0.1:${gate.port}/capture/result?token=${encodeURIComponent(gate.token)}`, result || {
    id: command.id,
    ok: false,
    reason: "offline",
  })
  return loop()
}

loop()
