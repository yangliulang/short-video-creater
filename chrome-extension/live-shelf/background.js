const HOST = "com.pianxi.shelf"
const CONSOLE = [
  "https://buyin.jinritemai.com/*",
  "https://eos.douyin.com/*",
  "https://fxg.jinritemai.com/*",
]

let port = null
let connecting = false

function reply(message) {
  if (!port) return
  try { port.postMessage(message) } catch { /* 通道已经断了 */ }
}

async function deliver(command) {
  const tabs = await chrome.tabs.query({ url: CONSOLE })
  const tab = tabs.find((item) => item.url && item.url.includes("/dashboard/live/control")) || tabs.find((item) => item.id != null)
  if (!tab) return { id: command.id, ok: false, reason: "no-tab" }
  const payload = {
    action: command.action,
    name: command.name || "",
    qty: command.qty || "",
    index: command.index || "",
    text: command.text || "",
    commit: !!command.commit,
    start: !!command.start,
    half: !!command.half,
    known: Array.isArray(command.known) ? command.known : [],
  }
  const spawned = []
  const watchPopups = command.action === "import"
  const onCreated = (created) => {
    if (created && created.id != null && created.openerTabId === tab.id) spawned.push(created.id)
  }
  if (watchPopups) chrome.tabs.onCreated.addListener(onCreated)
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["shelf-page.js"], world: "MAIN" })
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      func: (body) => globalThis.__pianxiShelfRun(body),
      args: [payload],
    })
    const inner = injected && injected.result
    if (!inner || typeof inner !== "object") return { id: command.id, ok: false, reached: true, reason: "offline" }
    return { id: command.id, reached: true, ...inner }
  } catch {
    return { id: command.id, ok: false, reason: "no-tab" }
  } finally {
    if (watchPopups) chrome.tabs.onCreated.removeListener(onCreated)
    for (const id of spawned) {
      if (id === tab.id) continue
      try { await chrome.tabs.remove(id) } catch { /* 这个预览窗口已经关了 */ }
    }
  }
}

function connect() {
  if (port || connecting) return
  connecting = true
  try {
    port = chrome.runtime.connectNative(HOST)
  } catch {
    port = null
    connecting = false
    return
  }
  connecting = false
  port.onMessage.addListener((command) => {
    if (!command || !command.id || !command.action) return
    deliver(command).then(reply)
  })
  port.onDisconnect.addListener(() => {
    port = null
    setTimeout(connect, 800)
  })
}

chrome.runtime.onInstalled.addListener(connect)
chrome.runtime.onStartup.addListener(connect)
connect()
