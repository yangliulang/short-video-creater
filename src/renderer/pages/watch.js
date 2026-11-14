const form = document.querySelector("#watch-form")
const input = document.querySelector("#watch-url")
const listNode = document.querySelector("#watch-list")
const emptyNode = document.querySelector("#watch-empty")
const stage = document.querySelector("#watch-stage")
const statusNode = document.querySelector("#watch-status")
const frame = document.querySelector("#watch-frame")
const libraryButton = document.querySelector("#open-library")
const library = document.querySelector("#watch-library")
const libraryStatus = document.querySelector("#watch-library-status")
const libraryEmpty = document.querySelector("#watch-library-empty")
const libraryList = document.querySelector("#watch-library-list")
const PAGE_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
let page = null
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
let accounts = []
let openedId = ""
let painted = false
let confirmPop = null
let libraryOpen = false
let clips = []
let clipsPainted = false

function closeConfirm() {
  if (confirmPop) confirmPop.remove()
  confirmPop = null
}

function askRemove(anchor, account) {
  closeConfirm()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  const text = document.createElement("p")
  const who = account.name || "这个账号"
  text.textContent = `不再监控「${who}」？这个人会从列表里拿走。`
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "先留着"
  cancel.addEventListener("click", closeConfirm)
  const go = document.createElement("button")
  go.type = "button"
  go.className = "danger"
  go.textContent = "不再监控"
  go.addEventListener("click", async () => {
    closeConfirm()
    accounts = await window.pianxi.removeWatchAccount(account.id)
    if (openedId === account.id) {
      openedId = ""
      stage.hidden = true
      if (page) page.src = "about:blank"
    }
    render(account.id)
  })
  choice.append(cancel, go)
  pop.append(text, choice)
  document.body.append(pop)
  confirmPop = pop
  const rect = anchor.getBoundingClientRect()
  const width = Math.min(280, window.innerWidth - 16)
  pop.style.width = `${width}px`
  const height = pop.offsetHeight
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  let top = rect.top - height - 8
  const below = top < 8
  if (below) top = rect.bottom + 8
  pop.style.left = `${left}px`
  pop.style.top = `${top}px`
  pop.classList.toggle("is-below", below)
  pop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
}

function render(arriveId) {
  const first = !painted
  painted = true
  emptyNode.hidden = accounts.length > 0
  listNode.hidden = accounts.length === 0
  listNode.replaceChildren()
  accounts.forEach((account) => {
    const card = document.createElement("article")
    card.className = "watch-card"
    if (account.id === openedId) card.classList.add("is-open")
    if (!first && !reduced && account.id === arriveId) card.classList.add("is-entering")
    const copy = document.createElement("div")
    copy.className = "watch-copy"
    const name = document.createElement("strong")
    name.textContent = account.name || "还没认出是谁"
    const link = document.createElement("span")
    link.textContent = account.home || account.url
    copy.append(name, link)
    const open = document.createElement("button")
    open.type = "button"
    open.className = "watch-open"
    open.dataset.icon = "eye"
    open.textContent = "打开主页"
    open.addEventListener("click", () => openAccount(account))
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.textContent = "不再监控"
    remove.addEventListener("click", () => askRemove(remove, account))
    card.append(copy, open, remove)
    listNode.append(card)
  })
  if (typeof mountIcons === "function") mountIcons(listNode)
}

function describe(info) {
  const href = String(info && info.href || "")
  const title = String(info && info.title || "").trim()
  if (/douyin\.com\/user\//i.test(href)) {
    const who = title.replace(/\s*[-|｜].*$/, "").replace(/的抖音$/, "").trim()
    return { ok: true, home: href, name: who, text: who ? `到了「${who}」的主页。` : "到了这个人的主页。" }
  }
  if (/passport|login|verify|captcha/i.test(href) || /登录|验证/.test(title)) {
    return { ok: false, home: "", name: "", text: "页面打开了，抖音停在登录或验证，还没到这个人的主页。" }
  }
  if (href && href !== "about:blank") {
    return { ok: false, home: "", name: "", text: "页面打开了，但地址还不是账号主页。" }
  }
  return { ok: false, home: "", name: "", text: "这一页没有打开。" }
}

async function readPage() {
  try {
    return await page.executeJavaScript("({ href: location.href, title: document.title || '' })")
  } catch {
    try { return { href: page.getURL(), title: "" } } catch { return { href: "", title: "" } }
  }
}

function mountPage() {
  const guest = document.createElement("webview")
  guest.setAttribute("partition", "persist:pianxi-douyin")
  guest.setAttribute("allowpopups", "")
  guest.setAttribute("useragent", PAGE_AGENT)
  guest.addEventListener("did-stop-loading", async () => {
    const account = accounts.find((item) => item.id === openedId)
    if (!account) return
    let found
    try { found = describe(await readPage()) } catch { return }
    statusNode.textContent = found.text
    if (!found.ok) return
    const next = await window.pianxi.noteWatchAccount(account.id, { name: found.name, home: found.home })
    if (!next) return
    accounts = accounts.map((item) => item.id === next.id ? next : item)
    render()
  })
  guest.addEventListener("did-fail-load", (event) => {
    if (event.errorCode === -3) return
    statusNode.textContent = "这一页没有打开。链接可能失效，或抖音把这次访问挡住了。"
  })
  frame.replaceChildren(guest)
  return guest
}

async function openAccount(account) {
  openedId = account.id
  stage.hidden = false
  if (!reduced) {
    stage.classList.remove("is-entering")
    void stage.offsetWidth
    stage.classList.add("is-entering")
  }
  statusNode.textContent = "正在打开这个人的主页。"
  render()
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  if (!page || !page.isConnected) page = mountPage()
  const target = account.home || account.url
  let current = ""
  try { current = page.getURL() } catch { current = "" }
  if (current === target) {
    const found = describe(await readPage())
    statusNode.textContent = found.text
    if (found.ok) {
      const next = await window.pianxi.noteWatchAccount(account.id, { name: found.name, home: found.home })
      if (next) accounts = accounts.map((item) => item.id === next.id ? next : item)
    }
    render()
    return
  }
  page.src = target
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  const button = document.querySelector("#watch-add")
  button.disabled = true
  try {
    const created = await window.pianxi.addWatchAccount(input.value)
    input.value = ""
    const list = await window.pianxi.listWatchAccounts()
    const known = accounts.map((item) => item.id)
    accounts = list
    render(known.includes(created.id) ? "" : created.id)
    await openAccount(created)
  } catch (error) {
    showToast(error.message || "这个主页没有记下来。")
  } finally {
    button.disabled = false
  }
})

document.addEventListener("click", (event) => {
  if (!confirmPop) return
  if (confirmPop.contains(event.target)) return
  closeConfirm()
})

function paintLibraryButton() {
  libraryButton.dataset.icon = libraryOpen ? "back" : "film"
  libraryButton.textContent = libraryOpen ? "返回账号" : "监控视频"
  if (typeof decorateIcon === "function") decorateIcon(libraryButton)
}

function clock(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "今天下载"
  const hh = String(date.getHours()).padStart(2, "0")
  const mm = String(date.getMinutes()).padStart(2, "0")
  return `今天 ${hh}:${mm} 收下`
}

function lengthLabel(seconds) {
  const total = Math.round(Number(seconds) || 0)
  if (total <= 0) return ""
  const mm = String(Math.floor(total / 60)).padStart(2, "0")
  const ss = String(total % 60).padStart(2, "0")
  return `${mm}:${ss}`
}

function renderClips(arriveId) {
  const first = !clipsPainted
  clipsPainted = true
  libraryEmpty.hidden = clips.length > 0
  libraryList.hidden = clips.length === 0
  libraryList.replaceChildren()
  clips.forEach((clip) => {
    const card = document.createElement("article")
    card.className = "watch-clip"
    if (!first && !reduced && clip.id === arriveId) card.classList.add("is-entering")
    const video = document.createElement("video")
    video.src = clip.url
    video.controls = true
    video.preload = "metadata"
    video.setAttribute("playsinline", "")
    const copy = document.createElement("div")
    copy.className = "watch-clip-copy"
    const title = document.createElement("strong")
    title.textContent = clip.title || "未命名作品"
    const who = document.createElement("span")
    who.textContent = [clip.accountName, clip.heat].filter(Boolean).join(" · ")
    const when = document.createElement("span")
    const length = lengthLabel(clip.duration)
    when.textContent = length ? `${clock(clip.collectedAt)} · ${length}` : clock(clip.collectedAt)
    copy.append(title, who, when)
    const go = document.createElement("button")
    go.type = "button"
    go.className = "watch-analyze"
    go.dataset.icon = "nodes"
    go.textContent = "去分析"
    go.addEventListener("click", () => {
      location.assign(pageHref("analysis", { clip: clip.id }))
    })
    card.append(video, copy, go)
    libraryList.append(card)
  })
  if (typeof mountIcons === "function") mountIcons(libraryList)
}

function showAccounts() {
  libraryOpen = false
  paintLibraryButton()
  const reveal = () => {
    library.hidden = true
    library.classList.remove("is-leaving")
    form.hidden = false
    emptyNode.hidden = accounts.length > 0
    listNode.hidden = accounts.length === 0
    stage.hidden = !openedId
  }
  if (reduced || library.hidden) {
    reveal()
    return
  }
  library.classList.remove("is-entering")
  library.classList.add("is-leaving")
  window.setTimeout(reveal, 280)
}

async function showLibrary() {
  libraryOpen = true
  paintLibraryButton()
  form.hidden = true
  emptyNode.hidden = true
  listNode.hidden = true
  stage.hidden = true
  library.hidden = false
  if (!reduced) {
    library.classList.remove("is-leaving", "is-entering")
    void library.offsetWidth
    library.classList.add("is-entering")
  }
  try {
    clips = await window.pianxi.listWatchClips()
    renderClips()
  } catch (error) {
    libraryStatus.textContent = error.message || "今天的视频没有打开。"
  }
}

libraryButton.addEventListener("click", () => {
  if (libraryOpen) showAccounts()
  else showLibrary()
})

if (window.pianxi.onWatchClipProgress) {
  window.pianxi.onWatchClipProgress((status) => {
    libraryStatus.textContent = status && status.detail ? status.detail : ""
  })
}

if (window.pianxi.onWatchClipAdded) {
  window.pianxi.onWatchClipAdded((clip) => {
    if (!clip || !clip.id) return
    clips = [clip, ...clips.filter((item) => item.id !== clip.id)]
    libraryStatus.textContent = "已经收下，放在今天的列表里。"
    if (libraryOpen) renderClips(clip.id)
  })
}

async function load() {
  try {
    accounts = await window.pianxi.listWatchAccounts()
    render()
  } catch (error) {
    emptyNode.hidden = false
    listNode.hidden = true
    const text = emptyNode.querySelector("p")
    if (text) text.textContent = error.message || "账号列表没有打开。"
  }
}

load()
if (typeof mountIcons === "function") mountIcons()
