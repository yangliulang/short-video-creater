const crypto = require("crypto")
const fs = require("fs")
const http = require("http")
const path = require("path")
const { app } = require("electron")
const { classifyFolder, mimeOf, readTitle, findPublishSheet, readPublishSheet, findMainVideo } = require("./shop-files")

const EXTENSION_ID = "ahdjnjmebbpbopjkfdobffbaojllegdk"
const HOST_NAME = "com.pianxi.shop"
const DEFAULT_URL = "https://fxg.jinritemai.com/ffa/g/list?btm_ppre=a2427.b76571.c902327.d871297&btm_pre=a2427.b76571.c902327.d871297&btm_show_id=c49a33b5-0f73-4d90-91a9-10c7b8fe1ece"
const PREVIOUS_CREATE = "https://fxg.jinritemai.com/ffa/g/create?entrance=create&btm_ppre=a2427.b76571.c902327.d871297&btm_pre=a2427.b08003.c3011279.d872902&btm_show_id=7743c246-302d-4f2e-ad5e-0a11d76cbfc8"

const queue = []
const pending = new Map()
const files = new Map()
let gate = null

function settingsFile() {
  return path.join(app.getPath("userData"), "shop-publish.json")
}

function gateFile() {
  return path.join(app.getPath("userData"), "shop-gate.json")
}

function hostScript() {
  if (app.isPackaged) return path.join(process.resourcesPath, "shop-publish", "shop-host.js")
  return path.join(__dirname, "shop-host.js")
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

function writeHostLauncher(script) {
  const launcher = path.join(app.getPath("userData"), "shop-host-launch")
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
    description: "抖店商品发布",
    path: launcher,
    type: "stdio",
    allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
  }
  const dir = path.join(app.getPath("home"), "Library", "Application Support", "Google", "Chrome", "NativeMessagingHosts")
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${HOST_NAME}.json`), JSON.stringify(manifest, null, 2))
}

function writeGate() {
  if (!gate || !gate.port) return
  fs.writeFileSync(gateFile(), JSON.stringify({ port: gate.port, token: gate.token }))
}

function authorize(url) {
  if (!gate) return false
  return url.searchParams.get("token") === gate.token
}

let activeWait = null
let hostPid = ""

function takeCommand(pid) {
  const who = String(pid || "")
  if (who && hostPid && who !== hostPid && activeWait) {
    const previous = activeWait
    activeWait = null
    previous.resolve({ replaced: true })
  }
  if (who) hostPid = who
  if (queue.length) return Promise.resolve({ command: queue.shift() })
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (activeWait && activeWait.resolve === finish) activeWait = null
      resolve({ command: null })
    }, 20000)
    function finish(value) {
      clearTimeout(timer)
      resolve(value)
    }
    if (activeWait) activeWait.resolve({ replaced: true })
    activeWait = { resolve: finish }
  })
}

function enqueue(command) {
  if (activeWait) {
    const waiter = activeWait
    activeWait = null
    waiter.resolve({ command })
    return
  }
  queue.push(command)
}

function dropQueued(id) {
  const index = queue.findIndex((item) => item && item.id === id)
  if (index >= 0) queue.splice(index, 1)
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

function cors(res, status, headers, body) {
  res.writeHead(status, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    ...headers,
  })
  res.end(body)
}

function startShopBridge() {
  if (global.__pianxiShop) return global.__pianxiShop
  installNativeHost()
  const token = crypto.randomBytes(24).toString("hex")
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1")
    if (req.method === "OPTIONS") {
      cors(res, 204, {}, "")
      return
    }
    if (!authorize(url)) {
      cors(res, 403, { "Content-Type": "application/json" }, "{}")
      return
    }
    if (req.method === "GET" && url.pathname === "/shop/wait") {
      const outcome = await takeCommand(url.searchParams.get("pid") || "")
      const replaced = !!(outcome && outcome.replaced)
      const command = outcome && outcome.command ? outcome.command : null
      cors(res, 200, { "Content-Type": "application/json" }, JSON.stringify({ command, replaced }))
      return
    }
    if (req.method === "POST" && url.pathname === "/shop/result") {
      finishCommand(await readBody(req))
      cors(res, 200, { "Content-Type": "application/json" }, "{}")
      return
    }
    if (req.method === "GET" && url.pathname === "/shop/file") {
      const file = files.get(url.searchParams.get("id") || "")
      if (!file) {
        cors(res, 404, {}, "")
        return
      }
      let stat = null
      try { stat = fs.statSync(file) } catch { stat = null }
      if (!stat || !stat.isFile()) {
        cors(res, 404, {}, "")
        return
      }
      res.writeHead(200, {
        "Content-Type": mimeOf(file),
        "Content-Length": stat.size,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      })
      const stream = fs.createReadStream(file)
      stream.on("error", () => { try { res.destroy() } catch { /* 已经结束 */ } })
      stream.pipe(res)
      return
    }
    cors(res, 404, { "Content-Type": "application/json" }, "{}")
  })
  server.listen(0, "127.0.0.1")
  gate = { server, token, port: 0 }
  server.on("listening", () => {
    const address = server.address()
    gate.port = address && address.port
    writeGate()
  })
  global.__pianxiShop = true
  return true
}

function createUrl(value) {
  try {
    const url = new URL(String(value || "").trim())
    if (url.protocol !== "https:") return ""
    if (url.hostname !== "fxg.jinritemai.com") return ""
    if (!url.pathname.startsWith("/ffa/")) return ""
    return url.toString()
  } catch {
    return ""
  }
}

function readFilled(data) {
  const source = data && typeof data === "object" ? data : {}
  const filled = {}
  for (const [key, value] of Object.entries(source)) {
    if (!key || !value || typeof value !== "object") continue
    filled[key] = {
      url: createUrl(value.url) || "",
      title: String(value.title || "").slice(0, 80),
      category: String(value.category || "").slice(0, 80),
      at: Number(value.at) || 0,
    }
  }
  const entries = Object.entries(filled).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 40)
  return Object.fromEntries(entries)
}

function readSettings() {
  try {
    const data = JSON.parse(fs.readFileSync(settingsFile(), "utf8"))
    const saved = createUrl(data && data.url)
    const url = !saved || saved === PREVIOUS_CREATE ? DEFAULT_URL : saved
    const folder = String(data && data.folder || "")
    return { url, folder, filled: readFilled(data && data.filled) }
  } catch {
    return { url: DEFAULT_URL, folder: "", filled: {} }
  }
}

function writeSettings(settings) {
  const next = {
    url: createUrl(settings && settings.url) || DEFAULT_URL,
    folder: String(settings && settings.folder || ""),
    filled: readFilled(settings && settings.filled),
  }
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2))
  return next
}

function presentShop() {
  const settings = readSettings()
  let folder = settings.folder
  let missingFolder = false
  let groups = { main: [], detail: [], extra: [] }
  if (folder) {
    try {
      const stat = fs.statSync(folder)
      if (!stat.isDirectory()) missingFolder = true
      else groups = classifyFolder(folder)
    } catch {
      missingFolder = true
    }
  }
  return {
    url: settings.url,
    folder,
    missingFolder,
    main: groups.main.length,
    detail: groups.detail.length,
    extra: groups.extra.length,
    title: folder && !missingFolder ? readTitle(folder) : "",
    ...publishBrief(folder, missingFolder),
    video: Boolean(folder && !missingFolder && findMainVideo(folder)),
  }
}

function publishBrief(folder, missingFolder) {
  if (!folder || missingFolder) return { sheet: false, price: "", stock: "" }
  const file = findPublishSheet(folder)
  const rows = readPublishSheet(file)
  const price = (rows.find((row) => row.name === "价格") || {}).value || ""
  const stock = (rows.find((row) => row.name === "现货库存") || {}).value || ""
  return { sheet: Boolean(file), price, stock }
}

function saveShopUrl(value) {
  const settings = readSettings()
  const url = createUrl(value)
  if (url) settings.url = url
  writeSettings(settings)
  return presentShop()
}

function saveShopFolder(folder) {
  const settings = readSettings()
  settings.folder = String(folder || "")
  writeSettings(settings)
  return presentShop()
}

function whenReady() {
  startShopBridge()
  if (gate && gate.port) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (gate && gate.port) {
        clearInterval(timer)
        resolve()
      }
    }, 40)
  })
}

function registerOne(listed, ids, key, file) {
  let real = ""
  try { real = fs.realpathSync(file) } catch { real = "" }
  if (!real) return
  const id = crypto.randomBytes(8).toString("hex")
  files.set(id, real)
  ids.push(id)
  listed[key].push({ id, name: path.basename(real), type: mimeOf(real) })
}

function registerFiles(groups, video) {
  const listed = { main: [], detail: [], extra: [], video: [] }
  const ids = []
  for (const key of ["main", "detail", "extra"]) {
    for (const file of groups[key] || []) registerOne(listed, ids, key, file)
  }
  if (video) registerOne(listed, ids, "video", video)
  return { listed, ids }
}

function askFill(url, groups, again, title, fields, video, mode) {
  return new Promise((resolve) => {
    const id = crypto.randomBytes(8).toString("hex")
    const registered = registerFiles(groups, video)
    const timer = setTimeout(() => {
      pending.delete(id)
      dropQueued(id)
      for (const fileId of registered.ids) files.delete(fileId)
      resolve({ ok: false, reason: "offline" })
    }, 180000)
    pending.set(id, (message) => {
      clearTimeout(timer)
      for (const fileId of registered.ids) files.delete(fileId)
      resolve(message || { ok: false, reason: "offline" })
    })
    enqueue({
      id,
      action: "fill",
      url,
      origin: `http://127.0.0.1:${gate.port}`,
      token: gate.token,
      files: registered.listed,
      again: !!again,
      title: String(title || ""),
      fields: Array.isArray(fields) ? fields : [],
      mode: mode === "publish" || mode === "draft" ? mode : "manual",
    })
  })
}

async function fillShop(value, mode) {
  const settings = readSettings()
  const url = createUrl(value || settings.url)
  if (!url) return { ok: false, reason: "bad-url" }
  settings.url = url
  writeSettings(settings)
  if (!settings.folder) return { ok: false, reason: "empty", url }
  let groups = { main: [], detail: [], extra: [] }
  try { groups = classifyFolder(settings.folder) } catch { groups = { main: [], detail: [], extra: [] } }
  if (!groups.main.length) return { ok: false, reason: "main", url }
  const video = findMainVideo(settings.folder)
  const fields = readPublishSheet(findPublishSheet(settings.folder))
  const fromSheet = fields.find((row) => row.name === "商品标题")
  const title = (fromSheet && fromSheet.value) || readTitle(settings.folder)
  if (!title) return { ok: false, reason: "title", url }
  await whenReady()
  const result = await askFill(url, groups, true, title, fields, video, mode)
  return { ...result, url }
}

module.exports = { startShopBridge, presentShop, saveShopUrl, saveShopFolder, fillShop }
