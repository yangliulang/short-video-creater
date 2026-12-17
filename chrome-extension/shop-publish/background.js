const HOST = "com.pianxi.shop"

let port = null
let connecting = false

function reply(message) {
  if (!port) return
  try { port.postMessage(message) } catch { /* 通道已经断了 */ }
}

function waitLoad(tabId) {
  return new Promise((resolve) => {
    let sawLoading = false
    const finish = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      setTimeout(resolve, 700)
    }
    const timer = setTimeout(finish, 25000)
    function onUpdated(id, info) {
      if (id !== tabId) return
      if (info.status === "loading") sawLoading = true
      if (info.status === "complete" && sawLoading) {
        clearTimeout(timer)
        finish()
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
  })
}

function chosenMode(command) {
  const raw = String(command && command.url || "")
  const found = raw.match(/xagent-mode=(publish|draft|manual)\b/)
  if (found) return found[1]
  const direct = command && command.mode
  if (direct === "publish" || direct === "draft" || direct === "manual") return direct
  return "manual"
}

function cleanShopUrl(raw) {
  try {
    const url = new URL(String(raw || ""))
    url.hash = ""
    url.searchParams.delete("xagent-mode")
    return url.toString()
  } catch {
    return String(raw || "").replace(/#xagent-mode=(publish|draft|manual)\b/g, "").replace(/#$/, "")
  }
}

function isCreate(url) {
  try {
    const parsed = new URL(url)
    return parsed.hostname === "fxg.jinritemai.com" && parsed.pathname.startsWith("/ffa/g/create")
  } catch {
    return false
  }
}

async function findProductCreate() {
  const start = Date.now()
  while (Date.now() - start < 8000) {
    const links = document.querySelectorAll("a[href], a[data-url]")
    for (const link of links) {
      const raw = `${link.getAttribute("href") || ""} ${link.getAttribute("data-url") || ""}`
      const text = (link.textContent || "").replace(/\s+/g, "")
      if (!raw.includes("g/create") && text !== "商品创建") continue
      if (raw.includes("g/create") || text === "商品创建") return "https://fxg.jinritemai.com/ffa/g/create?entrance=create"
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return ""
}

async function showCreate(dest, tabId) {
  const pending = waitLoad(tabId)
  await chrome.tabs.update(tabId, { url: dest, active: true })
  await pending
  const tab = await chrome.tabs.get(tabId)
  await bring(tab.windowId)
  return tabId
}

async function bring(windowId) {
  if (windowId == null) return
  try {
    const win = await chrome.windows.get(windowId)
    const update = { focused: true, drawAttention: true }
    if (win && win.state === "minimized") update.state = "normal"
    await chrome.windows.update(windowId, update)
  } catch { /* 窗口保持原样 */ }
}

async function openAdmin(url, again) {
  const tabs = await chrome.tabs.query({ url: "https://fxg.jinritemai.com/ffa/*" })
  const current = tabs.find((item) => item.id != null)
  if (current) {
    const sameUrl = current.url === url
    const pending = waitLoad(current.id)
    await chrome.tabs.update(current.id, { url, active: true })
    if (sameUrl && again) await chrome.tabs.reload(current.id, { bypassCache: true })
    await pending
    await bring(current.windowId)
    return current.id
  }
  const [active] = await chrome.tabs.query({ active: true, windowType: "normal" })
  if (active && active.id != null) {
    const pending = waitLoad(active.id)
    await chrome.tabs.update(active.id, { url, active: true })
    await pending
    await bring(active.windowId)
    return active.id
  }
  const created = await chrome.windows.create({ url, focused: true, type: "normal" })
  const opened = created && created.tabs && created.tabs.find((item) => item.id != null)
  if (!opened) throw new Error("tab")
  await waitLoad(opened.id)
  return opened.id
}

function stayOnThisTab(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    world: "MAIN",
    func: () => {
      if (window.__xagentSameTab) return
      window.__xagentSameTab = true
      const native = window.open.bind(window)
      function go(value) {
        try {
          const next = new URL(String(value), location.href)
          if (next.protocol !== "http:" && next.protocol !== "https:") return false
          location.assign(next.href)
          return true
        } catch {
          return false
        }
      }
      function blank() {
        const loc = {
          assign(value) { go(value) },
          replace(value) { go(value) },
        }
        Object.defineProperty(loc, "href", {
          configurable: true,
          get() { return location.href },
          set(value) { go(value) },
        })
        const fake = {
          closed: false,
          focus() {},
          close() { this.closed = true },
          document: { write() {}, close() {}, open() {} },
        }
        Object.defineProperty(fake, "location", {
          configurable: true,
          get() { return loc },
          set(value) { go(value) },
        })
        return fake
      }
      window.open = function(url) {
        const raw = url == null ? "" : String(url)
        if (!raw || raw === "about:blank") return blank()
        if (go(raw)) return window
        return native(url)
      }
      document.addEventListener("click", (event) => {
        const node = event.target instanceof Element ? event.target : event.target && event.target.parentElement
        if (!node || !node.closest) return
        const link = node.closest("a[href]")
        if (!link) return
        const target = (link.getAttribute("target") || "").toLowerCase()
        if (target === "_blank" || target === "_new") link.target = "_self"
      }, true)
    },
  }).catch(() => {})
}

let releaseHold = null

function holdNavigation(tabId) {
  if (releaseHold) releaseHold()
  const taken = new Set()
  let timer = null
  const cleanup = () => {
    chrome.tabs.onCreated.removeListener(onCreated)
    chrome.tabs.onUpdated.removeListener(onUpdated)
    if (timer) clearTimeout(timer)
    if (releaseHold === cleanup) releaseHold = null
  }
  const arm = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(cleanup, 140000)
  }
  async function take(newId, raw) {
    if (taken.has(newId) || !raw || raw === "about:blank" || !/^https?:\/\//.test(raw)) return
    let host = ""
    try { host = new URL(raw).hostname } catch { return }
    if (!host) return
    taken.add(newId)
    try { await chrome.tabs.update(tabId, { url: raw, active: true }) } catch { /* 当前页已经在跳 */ }
    try { await chrome.tabs.remove(newId) } catch { /* 新标签已经关了 */ }
  }
  function onCreated(tab) {
    if (tab.openerTabId !== tabId || tab.id == null) return
    arm()
    void take(tab.id, tab.pendingUrl || tab.url)
  }
  function onUpdated(id, info, tab) {
    if (tab.openerTabId !== tabId) return
    arm()
    void take(id, info.url || tab.pendingUrl || tab.url)
  }
  chrome.tabs.onCreated.addListener(onCreated)
  chrome.tabs.onUpdated.addListener(onUpdated)
  arm()
  releaseHold = cleanup
}

async function deliver(command) {
  const url = cleanShopUrl(command && command.url)
  const mode = chosenMode(command)
  if (!url.startsWith("https://fxg.jinritemai.com/ffa/")) {
    return { id: command.id, ok: false, reason: "url" }
  }
  try {
    const adminId = await openAdmin(url, !!command.again)
    const admin = await chrome.tabs.get(adminId)
    let tabId = admin && isCreate(admin.url) ? adminId : null
    if (!tabId) {
      const found = await chrome.scripting.executeScript({
        target: { tabId: adminId, allFrames: true },
        func: findProductCreate,
      })
      const dest = found.map((item) => item && item.result).find((item) => typeof item === "string" && item.startsWith("https://"))
      if (!dest) return { id: command.id, ok: false, reason: "no-create" }
      holdNavigation(adminId)
      await stayOnThisTab(adminId)
      tabId = await showCreate(dest, adminId)
    }
    holdNavigation(tabId)
    await stayOnThisTab(tabId)
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["create-page.js"],
    })
    const job = {
      origin: command.origin,
      token: command.token,
      files: command.files || {},
      again: !!command.again,
      title: command.title || "",
      fields: Array.isArray(command.fields) ? command.fields : [],
      mode,
    }
    let injected
    try {
      injected = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        func: (payload) => (globalThis.__xagentShopFill ? globalThis.__xagentShopFill(payload) : null),
        args: [job],
      })
    } catch {
      await waitLoad(tabId)
      await stayOnThisTab(tabId)
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files: ["create-page.js"],
      })
      injected = await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        func: async (payload) => {
          if (!globalThis.__xagentShopPublish) return null
          const pub = await globalThis.__xagentShopPublish(payload)
          return {
            seen: true,
            ok: !!(pub && (pub.published || pub.drafted || pub.filled)),
            confirmed: true,
            published: !!(pub && pub.published),
            drafted: !!(pub && pub.drafted),
            publishNote: (pub && pub.note) || "",
          }
        },
        args: [job],
      })
    }
    const results = injected.map((item) => item && item.result).filter(Boolean)
    const hit = results.find((item) => item.seen)
    const login = results.find((item) => item.reason === "login")
    const inner = hit || login || { ok: false, reason: "page" }
    return { id: command.id, reached: true, ...inner }
  } catch {
    return { id: command.id, ok: false, reason: "offline" }
  }
}

function connect() {
  if (port || connecting) return
  connecting = true
  let opened = null
  try {
    opened = chrome.runtime.connectNative(HOST)
  } catch {
    connecting = false
    return
  }
  opened.onMessage.addListener((command) => {
    if (!command || !command.id || command.action !== "fill") return
    deliver(command).then(reply)
  })
  opened.onDisconnect.addListener(() => {
    if (port === opened) port = null
    void chrome.runtime.lastError
    setTimeout(connect, 800)
  })
  port = opened
  connecting = false
}

function keepAlive() {
  try { chrome.alarms.create("shop-connect", { periodInMinutes: 1 }) } catch { /* 连接仍按打开时建立 */ }
}

chrome.runtime.onInstalled.addListener(() => { keepAlive(); connect() })
chrome.runtime.onStartup.addListener(() => { keepAlive(); connect() })
if (chrome.alarms) chrome.alarms.onAlarm.addListener(() => connect())
keepAlive()
connect()
