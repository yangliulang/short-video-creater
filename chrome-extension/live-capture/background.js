const HOST = "com.pianxi.capture"

let port = null
let connecting = false
let roomTabId = null

function reply(message) {
  if (!port) return
  try { port.postMessage(message) } catch { /* 通道已经断了 */ }
}

function waitLoad(tabId) {
  return new Promise((resolve) => {
    let sawLoading = false
    const finish = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      setTimeout(resolve, 500)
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

async function bring(windowId) {
  if (windowId == null) return
  try {
    const win = await chrome.windows.get(windowId)
    const update = { focused: true, drawAttention: true }
    if (win && win.state === "minimized") update.state = "normal"
    await chrome.windows.update(windowId, update)
  } catch { /* 窗口保持原样 */ }
}

async function rememberTab(tabId) {
  roomTabId = tabId
  try { await chrome.storage.session.set({ roomTabId: tabId }) } catch { /* 这一次还记得 */ }
}

async function rememberedTab() {
  if (roomTabId != null) {
    try { return await chrome.tabs.get(roomTabId) } catch { roomTabId = null }
  }
  try {
    const stored = await chrome.storage.session.get("roomTabId")
    const id = stored && stored.roomTabId
    if (id == null) return null
    const tab = await chrome.tabs.get(id)
    roomTabId = tab.id
    return tab
  } catch {
    return null
  }
}

function readableNote(note) {
  const text = String(note || "")
  if (!text) return ""
  if (/[\u4e00-\u9fff]/.test(text)) return text
  return captureNote(text)
}

function captureNote(error) {
  const text = String(error && error.message || error || "")
  if (/invoked|activeTab/i.test(text)) return "扩展还没拿到这个页面。打开扩展页面，把「直播录制」重新加载一次，再录。"
  if (/discarded|cannot find|no tab/i.test(text)) return "这个直播间页面不在了。重新打开，再录。"
  if (/audio|声音/.test(text)) return "这个页面还没有声音。先在 Chrome 里把直播间的声音打开。"
  return "先在 Chrome 里把直播间的声音打开，再录一次。"
}

function mediaStreamId(tabId) {
  return new Promise((resolve, reject) => {
    let settled = false
    const ok = (id) => {
      if (settled) return
      settled = true
      if (!id) reject(new Error("没有拿到这个页面的声音"))
      else resolve(id)
    }
    const bad = (error) => {
      if (settled) return
      settled = true
      reject(error instanceof Error ? error : new Error(String(error && error.message || error || "capture")))
    }
    try {
      const pending = chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
        const err = chrome.runtime.lastError
        if (err) bad(new Error(err.message))
        else ok(id)
      })
      if (pending && typeof pending.then === "function") pending.then(ok, bad)
    } catch (error) {
      bad(error)
    }
  })
}

async function ensureOffscreen() {
  if (!chrome.offscreen) throw new Error("这个 Chrome 还不能录页面里的声音")
  if (await chrome.offscreen.hasDocument()) return
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
    justification: "录下直播间页面正在播放的声音，并让这段声音继续从 Chrome 放出来。",
  })
}

function askOffscreen(message) {
  return new Promise((resolve) => {
    let tries = 0
    const go = () => {
      tries += 1
      chrome.runtime.sendMessage(message, (result) => {
        const err = chrome.runtime.lastError
        if (err && tries < 8) {
          setTimeout(go, 200)
          return
        }
        if (err) resolve({ ok: false, reason: "capture", note: captureNote(err) })
        else resolve(result || { ok: false, reason: "capture" })
      })
    }
    go()
  })
}

async function openRoom(command) {
  const url = String(command.url || "")
  try {
    let tab = await rememberedTab()
    if (tab) {
      const pending = waitLoad(tab.id)
      await chrome.tabs.update(tab.id, { url, active: true })
      await pending
      await bring(tab.windowId)
    } else {
      const created = await chrome.windows.create({ url, focused: true, type: "normal" })
      tab = created && created.tabs && created.tabs.find((item) => item.id != null)
      if (!tab) return { id: command.id, ok: false, reason: "tab" }
      await rememberTab(tab.id)
      await waitLoad(tab.id)
    }
    await rememberTab(tab.id)
    const fresh = await chrome.tabs.get(tab.id)
    return { id: command.id, ok: true, tabId: fresh.id, url: fresh.url || url }
  } catch {
    return { id: command.id, ok: false, reason: "tab" }
  }
}

async function unmute(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        for (const video of document.querySelectorAll("video")) {
          video.muted = false
          video.volume = 1
          const pending = video.play()
          if (pending && pending.catch) pending.catch(() => {})
        }
      },
    })
  } catch { /* 页面自己的声音开关还在 */ }
}

async function startRoom(command) {
  try {
    let tab = await rememberedTab()
    if (!tab && command.url) {
      const opened = await openRoom({ id: command.id, url: command.url })
      if (!opened.ok) return { id: command.id, ok: false, reason: opened.reason || "closed" }
      tab = await rememberedTab()
    }
    if (!tab) return { id: command.id, ok: false, reason: "closed" }
    await chrome.tabs.update(tab.id, { active: true })
    await bring(tab.windowId)
    await unmute(tab.id)
    const streamId = await mediaStreamId(tab.id)
    await ensureOffscreen()
    const started = await askOffscreen({
      action: "record",
      streamId,
      upload: command.upload,
      beat: command.beat,
      done: command.done,
    })
    if (!started || !started.ok) {
      return { id: command.id, ok: false, reason: "capture", note: readableNote(started && (started.note || started.reason)) }
    }
    return { id: command.id, ok: true }
  } catch (error) {
    return { id: command.id, ok: false, reason: "capture", note: captureNote(error) }
  }
}

async function stopRoom(command) {
  const stopped = await askOffscreen({ action: "stop" })
  return { id: command.id, ok: !stopped || stopped.ok !== false }
}

async function deliver(command) {
  if (!command || !command.id) return
  try {
    if (command.action === "open") reply(await openRoom(command))
    else if (command.action === "start") reply(await startRoom(command))
    else if (command.action === "stop") reply(await stopRoom(command))
    else reply({ id: command.id, ok: false, reason: "offline" })
  } catch {
    reply({ id: command.id, ok: false, reason: "offline" })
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
  opened.onMessage.addListener((command) => { deliver(command) })
  opened.onDisconnect.addListener(() => {
    if (port === opened) port = null
    void chrome.runtime.lastError
    setTimeout(connect, 800)
  })
  port = opened
  connecting = false
}

function keepAlive() {
  try { chrome.alarms.create("capture-connect", { periodInMinutes: 1 }) } catch { /* 连接仍按打开时建立 */ }
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId !== roomTabId) return
  roomTabId = null
  chrome.storage.session.remove("roomTabId")
  askOffscreen({ action: "stop" })
})

chrome.runtime.onInstalled.addListener(() => { keepAlive(); connect() })
chrome.runtime.onStartup.addListener(() => { keepAlive(); connect() })
if (chrome.alarms) chrome.alarms.onAlarm.addListener(() => connect())
keepAlive()
connect()
