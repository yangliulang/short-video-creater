const crypto = require("crypto")
const fs = require("fs")
const http = require("http")
const net = require("net")
const path = require("path")
const { app } = require("electron")

const EXTENSION_ID = "pdcealamjckdfdadiihbibflmoglopdh"
const HOST_NAME = "com.pianxi.shelf"
const ACTIONS = new Set(["warm", "explain", "stock", "sort", "read", "interact", "grab", "import"])

const queue = []
const waiters = []
const pending = new Map()
let gate = null

function gateFile() {
  return path.join(app.getPath("userData"), "live-shelf.json")
}

function hostScript() {
  if (app.isPackaged) return path.join(process.resourcesPath, "live-shelf", "shelf-host.js")
  return path.join(__dirname, "shelf-host.js")
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

function writeHostLauncher(script) {
  const launcher = path.join(app.getPath("userData"), "shelf-host-launch")
  const body = `#!/bin/bash
export ELECTRON_RUN_AS_NODE=1
exec ${shellQuote(process.execPath)} ${shellQuote(script)}
`
  fs.writeFileSync(launcher, body, { mode: 0o755 })
  try { fs.chmodSync(launcher, 0o755) } catch { /* 已经能跑就行 */ }
  return launcher
}

function installNativeHost() {
  const script = hostScript()
  if (!fs.existsSync(script)) return
  const launcher = writeHostLauncher(script)
  const manifest = {
    name: HOST_NAME,
    description: "直播中控连接器",
    path: launcher,
    type: "stdio",
    allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
  }
  const dir = path.join(app.getPath("home"), "Library", "Application Support", "Google", "Chrome", "NativeMessagingHosts")
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${HOST_NAME}.json`), JSON.stringify(manifest, null, 2))
}

function writeGate() {
  if (!gate) return
  fs.writeFileSync(gateFile(), JSON.stringify({ port: gate.port, token: gate.token }))
}

function authorize(url) {
  if (!gate) return false
  return url.searchParams.get("token") === gate.token
}

function takeCommand() {
  if (queue.length) return Promise.resolve(queue.shift())
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const index = waiters.indexOf(finish)
      if (index >= 0) waiters.splice(index, 1)
      resolve(null)
    }, 20000)
    function finish(command) {
      clearTimeout(timer)
      resolve(command)
    }
    waiters.push(finish)
  })
}

function enqueue(command) {
  if (waiters.length) waiters.shift()(command)
  else queue.push(command)
}

function finishCommand(message) {
  const id = message && message.id
  const done = id && pending.get(id)
  if (!done) return
  pending.delete(id)
  done(message)
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on("data", (chunk) => chunks.push(chunk))
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))) } catch { resolve(null) }
    })
    req.on("error", () => resolve(null))
  })
}

function startShelfBridge() {
  if (global.__pianxiShelf) return global.__pianxiShelf
  installNativeHost()
  const token = crypto.randomBytes(24).toString("hex")
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1")
    if (!authorize(url)) {
      res.writeHead(403)
      res.end("{}")
      return
    }
    if (req.method === "GET" && url.pathname === "/shelf/wait") {
      const command = await takeCommand()
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ command: command || null }))
      return
    }
    if (req.method === "POST" && url.pathname === "/shelf/result") {
      finishCommand(await readBody(req))
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end("{}")
      return
    }
    res.writeHead(404)
    res.end("{}")
  })
  server.listen(0, "127.0.0.1")
  gate = { server, token, port: 0 }
  server.on("listening", () => {
    const address = server.address()
    gate.port = address && address.port
    writeGate()
  })
  global.__pianxiShelf = { askShelf }
  return global.__pianxiShelf
}

function consoleHost(url) {
  try {
    const host = new URL(url).hostname
    return host === "buyin.jinritemai.com" || host === "eos.douyin.com" || host === "fxg.jinritemai.com"
  } catch {
    return false
  }
}

function debugPorts() {
  const found = []
  const files = [
    "/tmp/fugui-studio-chrome/DevToolsActivePort",
    path.join(app.getPath("home"), "Library", "Application Support", "Google", "Chrome", "DevToolsActivePort"),
  ]
  for (const file of files) {
    try {
      const port = Number(String(fs.readFileSync(file, "utf8")).split(/\s+/)[0])
      if (port > 0 && !found.includes(port)) found.push(port)
    } catch { /* 这个 Chrome 没有开调试口 */ }
  }
  for (const port of [9333, 9222]) {
    if (!found.includes(port)) found.push(port)
  }
  return found
}

function getJson(port) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: "127.0.0.1", port, path: "/json", timeout: 500 }, (res) => {
      const chunks = []
      res.on("data", (chunk) => chunks.push(chunk))
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))) } catch { resolve([]) }
      })
    })
    req.on("error", () => resolve([]))
    req.on("timeout", () => {
      req.destroy()
      resolve([])
    })
  })
}

function sendSocket(socket, text) {
  const payload = Buffer.from(text)
  const mask = crypto.randomBytes(4)
  const head = payload.length < 126
    ? Buffer.from([0x81, 0x80 | payload.length])
    : Buffer.from([0x81, 0xfe, payload.length >> 8, payload.length & 0xff])
  const masked = Buffer.alloc(payload.length)
  for (let i = 0; i < payload.length; i += 1) masked[i] = payload[i] ^ mask[i % 4]
  socket.write(Buffer.concat([head, mask, masked]))
}

function chromeEval(wsUrl, expression) {
  return new Promise((resolve) => {
    let url
    try { url = new URL(wsUrl) } catch { resolve(null); return }
    const key = crypto.randomBytes(16).toString("base64")
    const socket = net.connect({ host: "127.0.0.1", port: Number(url.port) })
    let buffer = Buffer.alloc(0)
    let upgraded = false
    const parts = []
    const timer = setTimeout(() => {
      socket.destroy()
      resolve(null)
    }, 12000)
    const finish = (value) => {
      clearTimeout(timer)
      socket.destroy()
      resolve(value)
    }
    socket.on("error", () => finish(null))
    socket.on("connect", () => {
      socket.write(
        `GET ${url.pathname}${url.search} HTTP/1.1\r\n` +
        `Host: 127.0.0.1:${url.port}\r\n` +
        "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
        `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      )
    })
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      if (!upgraded) {
        const split = buffer.indexOf("\r\n\r\n")
        if (split < 0) return
        const head = buffer.subarray(0, split).toString("utf8")
        buffer = buffer.subarray(split + 4)
        upgraded = true
        if (!/^HTTP\/1\.[01] 101/.test(head)) {
          finish(null)
          return
        }
        sendSocket(socket, JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true, awaitPromise: true },
        }))
      }
      while (buffer.length >= 2) {
        const lengthByte = buffer[1] & 0x7f
        let offset = 2
        let length = lengthByte
        if (lengthByte === 126) {
          if (buffer.length < 4) return
          length = buffer.readUInt16BE(2)
          offset = 4
        } else if (lengthByte === 127) {
          finish(null)
          return
        }
        if (buffer.length < offset + length) return
        const opcode = buffer[0] & 0x0f
        const fin = (buffer[0] & 0x80) !== 0
        const payload = buffer.subarray(offset, offset + length)
        buffer = buffer.subarray(offset + length)
        if (opcode === 8) {
          finish(null)
          return
        }
        if (opcode === 1 || opcode === 0) {
          parts.push(Buffer.from(payload))
          if (!fin) continue
          const text = Buffer.concat(parts).toString("utf8")
          parts.length = 0
          try {
            const msg = JSON.parse(text)
            if (msg.id !== 1) continue
            finish(msg.result && msg.result.result ? msg.result.result.value : null)
          } catch {
            finish(null)
          }
          return
        }
      }
    })
  })
}

async function deliverShelfToChrome(command) {
  for (const port of debugPorts()) {
    const pages = await getJson(port)
    const page = (Array.isArray(pages) ? pages : []).find((item) => item && item.type === "page" && consoleHost(item.url) && item.webSocketDebuggerUrl)
    if (!page) continue
    const expression = `(() => {
      const command = ${JSON.stringify({ action: command.action, name: command.name, qty: command.qty || "", index: command.index || "", text: command.text || "", commit: !!command.commit, start: !!command.start, half: !!command.half })}
      const wanted = { warm: "预热", explain: "讲解" }[command.action]
      const norm = (value) => String(value || "").replace(/[\\s【】\\[\\]（）()·,，。！!？?、]/g, "").toLowerCase()
      const name = norm(command.name)
      const compact = String(command.name || "").replace(/\\s+/g, "")
      const wantId = /^\\d{8,}$/.test(compact) ? compact : ""
      const titleOf = (item) => {
        const node = item.querySelector("[class*='titleLink']") || item.querySelector("[class*='title-']")
        return (node && node.innerText) || ""
      }
      const idOf = (item) => {
        const badge = item.querySelector("[class*='rightId']")
        if (!badge) return ""
        const key = Object.keys(badge).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? badge[key] : null
        for (let i = 0; fiber && i < 8; i += 1) {
          const title = fiber.memoizedProps && fiber.memoizedProps.title
          const text = typeof title === "string" ? title.trim() : typeof title === "number" ? String(title) : ""
          if (/^\\d{8,}$/.test(text)) return text
          fiber = fiber.return
        }
        return ""
      }
      const locate = () => {
        const items = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        if (wantId) {
          const byTip = items.find((item) => idOf(item) === wantId)
          if (byTip) return byTip
          const entry = catalog().find((item) => String(item.promotion_id || "") === wantId || String(item.product_id || "") === wantId)
          if (!entry) return null
          const ids = new Set([String(entry.promotion_id || ""), String(entry.product_id || "")].filter(Boolean))
          return items.find((item) => ids.has(idOf(item))) || null
        }
        let best = null
        let bestScore = 0
        for (const item of items) {
          const folded = norm(titleOf(item))
          if (!name || name.length < 2 || !folded) continue
          let score = 0
          if (folded.includes(name)) score = name.length / folded.length
          else if (folded.length >= 8 && name.includes(folded)) score = folded.length / name.length
          if (score > bestScore) { best = item; bestScore = score }
        }
        return best
      }
      const stockOf = (item) => {
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 24) {
          seen.add(fiber)
          const props = fiber.memoizedProps || {}
          const bags = [props.record, props.goods, props.item, props.data, props.info]
          for (const bag of bags) {
            const value = bag && bag.stock_info && bag.stock_info.stock_num
            if (value == null || value === "") continue
            return String(value).replace(/\\D/g, "").slice(0, 7)
          }
          fiber = fiber.return
        }
        return ""
      }
      const indexOf = (item) => {
        const field = item.querySelector("[class*='indexWrapper'] input")
        if (!field || field.disabled) return ""
        return String(field.value || "").replace(/\\D/g, "").slice(0, 4)
      }
      const catalog = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return []
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 40) {
          seen.add(fiber)
          const list = fiber.memoizedProps && fiber.memoizedProps.list
          if (Array.isArray(list) && list.length && list[0] && list[0].stock_info) return list
          fiber = fiber.return
        }
        return []
      }
      const fromList = () => {
        const list = catalog()
        let best = null
        let bestScore = 0
        if (wantId) best = list.find((entry) => String(entry.promotion_id || "") === wantId || String(entry.product_id || "") === wantId) || null
        else {
          for (const entry of list) {
            const folded = norm(entry.title || entry.elastic_title || "")
            if (!name || name.length < 2 || !folded) continue
            let score = 0
            if (folded.includes(name)) score = name.length / folded.length
            else if (folded.length >= 8 && name.includes(folded)) score = folded.length / name.length
            if (score > bestScore) { best = entry; bestScore = score }
          }
        }
        if (!best) return null
        const qty = best.stock_info && best.stock_info.stock_num
        const index = best.index
        const live = livingId()
        const explaining = !!live && (String(best.promotion_id || "") === live || String(best.product_id || "") === live)
        return {
          qty: qty == null || qty === "" ? "" : String(qty).replace(/\\D/g, "").slice(0, 7),
          index: index == null || index === "" ? "" : String(index).replace(/\\D/g, "").slice(0, 4),
          at: list.indexOf(best),
          explaining,
        }
      }
      const livingId = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return ""
        const key = Object.keys(item).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
        let fiber = key ? item[key] : null
        const seen = new Set()
        while (fiber && !seen.has(fiber) && seen.size < 50) {
          seen.add(fiber)
          const props = fiber.memoizedProps || {}
          if (props.livingPromotionId) return String(props.livingPromotionId)
          const data = props.data
          if (data && data.livingPromotionId) return String(data.livingPromotionId)
          fiber = fiber.return
        }
        return ""
      }
      const scrollerOf = () => {
        const item = document.querySelector(".rpa_lc__live-goods__goods-item")
        if (!item) return null
        let node = item.parentElement
        while (node && node !== document.body) {
          const style = getComputedStyle(node)
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 8) return node
          node = node.parentElement
        }
        return null
      }
      const reveal = async () => {
        const ready = locate()
        if (ready) return ready
        const found = fromList()
        const scroller = scrollerOf()
        if (!found || found.at < 0 || !scroller) return null
        const before = scroller.scrollTop
        const rows = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")]
        const stride = rows.length >= 2 ? Math.max(1, rows[1].offsetTop - rows[0].offsetTop) : 216
        const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
        scroller.scrollTop = Math.min(max, Math.max(0, found.at * stride - 24))
        const start = Date.now()
        while (Date.now() - start < 500) {
          const row = locate()
          if (row) return row
          await new Promise((resolve) => setTimeout(resolve, 40))
        }
        const step = Math.max(stride, Math.floor(scroller.clientHeight * 0.7))
        const deadline = Date.now() + 1200
        for (let y = 0; y <= max && Date.now() < deadline; y += step) {
          scroller.scrollTop = y
          await new Promise((resolve) => setTimeout(resolve, 50))
          const row = locate()
          if (row) return row
        }
        scroller.scrollTop = before
        return null
      }
      const find = async () => {
        const best = await reveal()
        if (!best) return { reason: "missing" }
        const textOf = (node) => (node.innerText || "").replace(/\\s+/g, "")
        const labels = command.action === "explain" ? (command.start ? ["讲解"] : ["取消讲解", "讲解"]) : [wanted]
        const button = [...best.querySelectorAll("button")].find((node) => labels.includes(textOf(node)))
        if (!button && command.action === "explain" && command.start) {
          const cancel = [...best.querySelectorAll("button")].find((node) => textOf(node) === "取消讲解")
          if (cancel) return { reason: "already" }
        }
        if (!button || button.disabled) return { reason: "no-button" }
        return { button, label: textOf(button) }
      }
      const readStock = () => {
        const row = locate()
        let qty = row ? stockOf(row) : ""
        let index = row ? indexOf(row) : ""
        if (!qty || !index) {
          const found = fromList()
          if (found) {
            if (!qty) qty = found.qty
            if (!index) index = found.index
          }
        }
        const explaining = row
          ? [...row.querySelectorAll("button")].some((node) => (node.innerText || "").replace(/\\s+/g, "") === "取消讲解")
          : !!(fromList() || {}).explaining
        if (!qty && !index && !explaining) return { ok: false, reached: true, reason: row ? "no-stock" : "missing", action: "read" }
        return { ok: true, reached: true, qty, index, explaining, action: "read" }
      }
      const sort = async () => {
        const row = await reveal()
        if (!row) return { ok: false, reached: true, reason: "missing", action: "sort" }
        const field = row.querySelector("[class*='indexWrapper'] input")
        if (!field || field.disabled) return { ok: false, reached: true, reason: "no-sort", action: "sort" }
        const index = String(command.index || "").replace(/\\D/g, "").slice(0, 4)
        const committedOf = (node) => {
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const props = fiber.memoizedProps || {}
            if (typeof props.onConfirm === "function" && props.value != null && String(props.value) !== "") return String(props.value).replace(/\\D/g, "").slice(0, 4)
            fiber = fiber.return
          }
          return ""
        }
        const writeValue = (node, value) => {
          const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")
          proto.set.call(node, value)
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const fn = fiber.memoizedProps && fiber.memoizedProps.onChange
            if (typeof fn === "function" && Function.prototype.toString.call(fn).includes("persist")) {
              fn({ target: { value: String(value) }, persist() {}, stopPropagation() {}, preventDefault() {} })
              return true
            }
            fiber = fiber.return
          }
          node.dispatchEvent(new InputEvent("input", { bubbles: true, data: String(value) }))
          return false
        }
        const confirmOf = (node) => {
          const key = Object.keys(node).find((entry) => entry.startsWith("__reactFiber") || entry.startsWith("__reactInternalInstance"))
          let fiber = key ? node[key] : null
          for (let i = 0; fiber && i < 16; i += 1) {
            const props = fiber.memoizedProps || {}
            if (typeof props.onConfirm === "function" && Function.prototype.toString.call(props.onConfirm).includes("promotion_id")) {
              return {
                fn: props.onConfirm,
                max: typeof props.max === "number" ? props.max : 0,
                committed: props.value == null ? "" : String(props.value).replace(/\\D/g, "").slice(0, 4),
              }
            }
            fiber = fiber.return
          }
          return { fn: null, max: 0, committed: committedOf(node) }
        }
        if (!command.commit) {
          writeValue(field, index)
          return { ok: true, reached: true, filled: !!index, action: "sort" }
        }
        if (!index) return { ok: false, reached: true, reason: "need-index", action: "sort" }
        const meta = confirmOf(field)
        const amount = Number(index)
        if (!meta.fn) return { ok: false, reached: true, filled: true, reason: "no-sort", action: "sort" }
        if (!amount || amount <= 0 || (meta.max && amount > meta.max)) {
          writeValue(field, index)
          const tip = row.querySelector("[class*='indexTips']")
          const hint = tip ? (tip.innerText || "").replace(/\\s+/g, "").slice(0, 20) : ""
          return { ok: false, reached: true, reason: "range", hint, action: "sort" }
        }
        if (meta.committed && meta.committed === index) return { ok: true, reached: true, filled: true, confirmed: true, same: true, action: "sort" }
        writeValue(field, index)
        meta.fn(amount)
        return { ok: true, reached: true, filled: true, confirmed: true, acted: true, action: "sort" }
      }
      const stock = async () => {
        const qty = String(command.qty || "").replace(/\\D/g, "").slice(0, 7)
        const row = await reveal()
        if (!row) return { ok: false, reached: true, reason: "missing", action: "stock" }
        const openButton = [...row.querySelectorAll("button")].find((node) => (node.innerText || "").replace(/\\s+/g, "") === "库存管理")
        if (!openButton) return { ok: false, reached: true, reason: "no-button", action: "stock" }
        const mark = norm(titleOf(row)).slice(0, 12)
        const drawerOf = () => [...document.querySelectorAll(".auxo-drawer")].find((node) => node.getClientRects().length && (node.innerText || "").includes("库存管理")) || null
        const matched = (drawer) => !!(drawer && mark && norm(drawer.innerText).includes(mark))
        let drawer = drawerOf()
        if (!matched(drawer)) {
          openButton.click()
          const start = Date.now()
          while (Date.now() - start < 2200) {
            await new Promise((resolve) => setTimeout(resolve, 120))
            drawer = drawerOf()
            if (matched(drawer)) break
          }
        }
        drawer = drawerOf()
        if (!matched(drawer)) return { ok: false, reached: true, reason: "no-stock", action: "stock" }
        const inputs = [...drawer.querySelectorAll("input")].filter((input) => (input.placeholder || "").includes("请输入"))
        if (!inputs.length) return { ok: false, reached: true, filled: false, reason: "no-stock", action: "stock" }
        if (qty) {
          const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")
          for (const input of inputs) {
            proto.set.call(input, qty)
            input.dispatchEvent(new InputEvent("input", { bubbles: true, data: qty }))
            input.dispatchEvent(new Event("change", { bubbles: true }))
          }
        }
        if (!command.commit) return { ok: true, reached: true, filled: !!qty, action: "stock" }
        if (!qty) return { ok: false, reached: true, reason: "need-qty", action: "stock" }
        let ok = null
        const waitStart = Date.now()
        while (Date.now() - waitStart < 700) {
          ok = [...drawer.querySelectorAll("button")].find((node) => (node.innerText || "").replace(/\\s+/g, "") === "确定" && !node.disabled) || null
          if (ok) break
          await new Promise((resolve) => setTimeout(resolve, 80))
        }
        if (!ok) return { ok: false, reached: true, filled: true, reason: "confirm", action: "stock" }
        ok.click()
        return { ok: true, reached: true, filled: true, confirmed: true, acted: true, action: "stock" }
      }
      const act = async () => {
        if (!wanted) return { ok: false, reason: "unknown" }
        let found = await find()
        if (found.reason === "already") return { ok: true, reached: true, already: true, acted: false, action: "explain" }
        if (!found.button) {
          const tabName = command.action === "on" ? "待上架商品" : "直播商品"
          const tab = [...document.querySelectorAll("div")].find((node) => String(node.className || "").includes("switchItem") && (node.innerText || "").trim() === tabName)
          if (tab && !String(tab.className).includes("active")) {
            const before = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")].map((item) => titleOf(item)).join("|")
            tab.click()
            const start = Date.now()
            while (Date.now() - start < 2000) {
              await new Promise((resolve) => setTimeout(resolve, 200))
              const now = [...document.querySelectorAll(".rpa_lc__live-goods__goods-item")].map((item) => titleOf(item)).join("|")
              if (now && now !== before) break
            }
            found = await find()
          }
        }
        if (!found.button) return { ok: false, reached: true, reason: found.reason || "missing", action: command.action }
        const cancel = found.label === "取消讲解"
        found.button.scrollIntoView({ block: "center", inline: "nearest" })
        found.button.click()
        if (command.action !== "warm" && command.action !== "explain") return { ok: true, reached: true, acted: true, action: command.action }
        const confirmWarm = async () => {
          const start = Date.now()
          let saw = false
          while (Date.now() - start < 2600) {
            const nodes = [...document.querySelectorAll(".auxo-modal-root, .auxo-modal-confirm, .auxo-popconfirm, [role='dialog']")]
            for (const node of nodes) {
              if (!node.getClientRects().length) continue
              const text = (node.innerText || "").replace(/\\s+/g, "")
              if (!text.includes(wanted)) continue
              saw = true
              const candidates = [...node.querySelectorAll("button")].filter((item) => {
                if (item.disabled || String(item.className || "").includes("modal-close")) return false
                const label = (item.innerText || "").replace(/\\s+/g, "")
                if (!label || label.includes("取消") || label.includes("暂不")) return false
                return label === "确认" || label === "确定" || label === "确认" + wanted || label.includes(wanted)
              })
              const button = candidates.find((item) => String(item.className || "").includes("btn-primary")) || candidates[0]
              if (button) {
                button.click()
                return "ok"
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 120))
          }
          return saw ? "stuck" : "none"
        }
        const confirmed = await confirmWarm()
        if (confirmed === "stuck") return { ok: false, reached: true, acted: true, confirmed: false, reason: "confirm", cancel, action: command.action }
        return { ok: true, reached: true, acted: true, confirmed: confirmed === "ok", cancel, action: command.action }
      }
      const interact = async () => {
        const line = String(command.text || "").trim()
        if (line.length < 2) return { ok: false, reached: true, reason: "need-text", action: "interact" }
        const visible = (node) => !!(node && node.getClientRects && node.getClientRects().length)
        const labelOf = (node) => (node.innerText || node.textContent || "").replace(/\\s+/g, "")
        const commentField = () => [...document.querySelectorAll("textarea")].find((item) => {
          if (!visible(item) || item.disabled || item.readOnly) return false
          const hint = item.getAttribute("placeholder") || ""
          if (!hint.includes("回复观众") || !hint.includes("直接发评")) return false
          if (String(item.id || "").indexOf("quick-comment") === 0) return false
          if (hint.includes("常用话术")) return false
          return true
        }) || null
        const field = commentField()
        if (!field) return { ok: false, reached: true, reason: "no-input", action: "interact" }
        const cap = Number(field.maxLength)
        const spoken = cap > 1 && cap < line.length ? line.slice(0, cap) : line
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")
        if (field._valueTracker) field._valueTracker.setValue("")
        if (setter && setter.set) setter.set.call(field, spoken)
        else field.value = spoken
        field.dispatchEvent(new InputEvent("input", { bubbles: true, data: spoken, inputType: "insertText" }))
        field.dispatchEvent(new Event("change", { bubbles: true }))
        const commentScope = () => {
          let node = field.parentElement
          for (let i = 0; node && i < 8; i += 1) {
            const text = labelOf(node)
            if (text.includes("发布后置顶") && text.includes("发布")) return node
            node = node.parentElement
          }
          return field.parentElement
        }
        const turnedOff = (node) => {
          const cls = String(node.className || "").toLowerCase()
          if (node.disabled || cls.includes("disabled")) return true
          const parent = node.parentElement
          return !!(parent && String(parent.className || "").toLowerCase().includes("disabled"))
        }
        const publishOf = () => {
          const scope = commentScope()
          if (!scope) return null
          let best = null
          let bestArea = Infinity
          for (const node of scope.querySelectorAll("div, span, button")) {
            if (!visible(node) || turnedOff(node)) continue
            if (labelOf(node) !== "发布") continue
            if (node.querySelector("textarea, input")) continue
            const rect = node.getBoundingClientRect()
            const area = rect.width * rect.height
            if (!area || area > 8000 || area >= bestArea) continue
            best = node
            bestArea = area
          }
          return best
        }
        let send = null
        const start = Date.now()
        while (Date.now() - start < 900) {
          send = publishOf()
          if (send) break
          await new Promise((resolve) => setTimeout(resolve, 80))
        }
        if (!send) return { ok: false, reached: true, filled: field.value === spoken, reason: "no-button", action: "interact" }
        send.click()
        return { ok: true, reached: true, acted: true, action: "interact" }
      }
      const grab = () => {
        const seen = new Set()
        const comments = []
        for (const node of document.querySelectorAll("[class*='commentItem']")) {
          const nickNode = node.querySelector("[class*='nickname']")
          const bodyNode = node.querySelector("[class*='description']")
          const name = String(nickNode && nickNode.innerText || "").replace(/\\s+/g, " ").trim().replace(/[：:]$/, "")
          const text = String(bodyNode && bodyNode.innerText || "").replace(/\\s+/g, " ").trim()
          if (!text || name.indexOf("主播") === 0) continue
          const key = name + "\\n" + text
          if (seen.has(key)) continue
          seen.add(key)
          comments.push({ name: name.slice(0, 40), text: text.slice(0, 200) })
          if (comments.length >= 30) break
        }
        return { ok: true, reached: true, acted: true, action: "grab", comments }
      }
      if (command.action === "grab") return grab()
      if (command.action === "interact") return interact()
      if (command.action === "explain" && command.start && !command.half) return { ok: true, reached: true, skipped: true, action: "explain" }
      if (command.action === "stock") return stock()
      if (command.action === "sort") return sort()
      if (command.action === "read") return readStock()
      return act()
    })()`
    const value = await chromeEval(page.webSocketDebuggerUrl, expression)
    if (value && value.reached) return value
  }
  return null
}

function waitForHost(command, wait = 4500) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(command.id)
      resolve({ ok: false, reason: "offline" })
    }, wait)
    pending.set(command.id, (message) => {
      clearTimeout(timer)
      resolve(message || { ok: false, reason: "offline" })
    })
    enqueue(command)
  })
}

async function askShelf(input) {
  startShelfBridge()
  const action = String(input && input.action || "")
  if (!ACTIONS.has(action)) return { ok: false, reason: "unknown" }
  const spoken = String(input && input.text || "").replace(/[`$]/g, "").replace(/\s+/g, " ").trim().slice(0, 80)
  if (action === "interact" && spoken.length < 2) return { ok: false, reason: "need-text" }
  const name = String(input && input.name || "").replace(/\s+/g, " ").trim()
  if (action !== "interact" && action !== "grab" && action !== "import" && name.length < 2) return { ok: false, reason: "need-name" }
  if (action === "stock" && input && input.commit && !String(input.qty || "").replace(/\D/g, "")) return { ok: false, reason: "need-qty" }
  if (action === "sort" && input && input.commit && !String(input.index || "").replace(/\D/g, "")) return { ok: false, reason: "need-index" }
  const command = {
    id: crypto.randomBytes(8).toString("hex"),
    action,
    productId: String(input && input.id || "").slice(0, 80),
    name: String(input && input.name || "").replace(/\s+/g, " ").trim().slice(0, 120),
    text: spoken,
    qty: String(input && input.qty || "").replace(/\D/g, "").slice(0, 7),
    index: String(input && input.index || "").replace(/\D/g, "").slice(0, 4),
    commit: !!(input && input.commit),
    start: !!(input && input.start),
    half: !!(input && input.half),
    known: (Array.isArray(input && input.known) ? input.known : [])
      .map((id) => String(id || "").replace(/\D/g, ""))
      .filter((id) => id.length >= 8)
      .slice(0, 500),
  }
  if (action === "import") return waitForHost(command, 180000)
  const direct = await deliverShelfToChrome(command)
  if (direct && direct.reached) return direct
  return waitForHost(command)
}

module.exports = { startShelfBridge, askShelf, deliverShelfToChrome, EXTENSION_ID }
