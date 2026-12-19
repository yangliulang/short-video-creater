function canGo(direction) {
  const nav = window.navigation
  if (!nav) return false
  return direction === "back" ? nav.canGoBack : nav.canGoForward
}

function atHome() {
  return location.pathname.endsWith(pageHref("home"))
}

const NAV_ROOTS = ["home", "tasks", "archive", "logs", "bills", "settings", "help", "about", "shop", "live"]
const CHILD_ROOTS = {
  watch: ["home"],
  posters: ["home"],
  script: ["home", "archive"],
  long: ["home", "archive"],
  free: ["home", "archive"],
  analysis: ["home", "archive"],
  capture: ["home"],
}

function pageName() {
  const path = location.pathname
  const names = NAV_ROOTS.concat(Object.keys(CHILD_ROOTS))
  return names.find((name) => path.endsWith(pageHref(name))) || ""
}

function navState() {
  const state = history.state
  return state && typeof state === "object" ? state : {}
}

function rememberedRoot() {
  try {
    const root = sessionStorage.getItem("pianxi-nav-root") || ""
    return NAV_ROOTS.includes(root) ? root : ""
  } catch {
    return ""
  }
}

function rememberRoot(root) {
  if (!NAV_ROOTS.includes(root)) return
  try { sessionStorage.setItem("pianxi-nav-root", root) } catch { /* 记不住就按这一次的页面 */ }
}

function currentPage() {
  const name = pageName()
  if (NAV_ROOTS.includes(name)) {
    rememberRoot(name)
    const state = navState()
    if (state.navRoot !== name) history.replaceState({ ...state, navRoot: name }, "")
    return name
  }
  const allowed = CHILD_ROOTS[name]
  if (!allowed) return ""
  const state = navState()
  const remembered = rememberedRoot()
  const root = allowed.includes(state.navRoot)
    ? state.navRoot
    : (allowed.includes(remembered) ? remembered : allowed[0])
  rememberRoot(root)
  if (state.navRoot !== root) history.replaceState({ ...state, navRoot: root }, "")
  return root
}

function placeLabel() {
  const path = location.pathname
  if (path.endsWith(pageHref("settings"))) return "设置"
  if (path.endsWith(pageHref("help"))) return "帮助"
  if (path.endsWith(pageHref("about"))) return "简介"
  if (path.endsWith(pageHref("tasks"))) return "任务"
  if (path.endsWith(pageHref("logs"))) return "日志"
  if (path.endsWith(pageHref("bills"))) return "账单"
  if (path.endsWith(pageHref("watch"))) return "实时监控"
  if (path.endsWith(pageHref("posters"))) return "产品图"
  if (path.endsWith(pageHref("listing"))) return "发布商品"
  if (path.endsWith(pageHref("archive"))) return "项目"
  if (path.endsWith(pageHref("script"))) return "口播编辑"
  if (path.endsWith(pageHref("long"))) return "长视频流"
  if (path.endsWith(pageHref("free"))) return "自由创作"
  if (path.endsWith(pageHref("live"))) return "直播助手"
  if (path.endsWith(pageHref("shop"))) return "商品管理"
  if (path.endsWith(pageHref("capture"))) return "直播录制"
  if (path.endsWith(pageHref("analysis"))) {
    return new URLSearchParams(location.search).get("job") ? "查看分析" : "新建复刻项目"
  }
  return "首页"
}

function markCurrentPage() {
  const page = currentPage()
  for (const button of document.querySelectorAll(".app-nav [data-page]")) {
    const on = button.dataset.page === page
    button.classList.toggle("active", on)
    if (on) button.setAttribute("aria-current", "page")
    else button.removeAttribute("aria-current")
  }
  const place = document.querySelector(".history-place")
  if (place) place.textContent = placeLabel()
  const chrome = document.querySelector(".app-chrome")
  if (chrome) chrome.classList.toggle("at-home", atHome())
}

function mountChrome() {
  if (document.querySelector(".app-chrome")) return
  const chrome = document.createElement("div")
  chrome.className = "app-chrome"
  chrome.innerHTML = `
    <div class="side-title-drag" aria-hidden="true"></div>
    <div class="title-drag" aria-hidden="true"></div>
    <aside class="app-side">
      <div class="side-glow" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <header class="app-bar">
        <button class="brand" type="button" data-go="${pageHref("home")}">
          <span class="logo" data-logo></span>
          <strong>X-Agent</strong>
        </button>
        <div class="app-bar-side">
          <nav class="app-nav" aria-label="软件">
            <button type="button" data-go="${pageHref("home")}" data-page="home" data-icon="home">首页</button>
            <button type="button" data-go="${pageHref("archive")}" data-page="archive" data-icon="folder">项目</button>
            <button type="button" data-go="${pageHref("logs")}" data-page="logs" data-icon="log">日志</button>
            <button type="button" data-go="${pageHref("bills")}" data-page="bills" data-icon="bill">账单</button>
            <button type="button" data-go="${pageHref("settings")}" data-page="settings" data-icon="settings">设置</button>
          </nav>
          <nav class="app-nav app-nav-foot" aria-label="说明">
            <button type="button" data-go="${pageHref("shop")}" data-page="shop" data-icon="shop">商品管理</button>
            <button type="button" data-go="${pageHref("live")}" data-page="live" data-icon="mic">直播助手</button>
            <button type="button" data-go="${pageHref("help")}" data-page="help" data-icon="help">帮助</button>
            <button type="button" data-go="${pageHref("about")}" data-page="about" data-icon="info">简介</button>
            <button type="button" data-sign-out data-icon="exit">退出</button>
          </nav>
          <button id="theme-toggle" type="button">白天</button>
        </div>
      </header>
    </aside>
    <div class="history-bar">
      <button data-nav="back" data-icon="back" type="button" disabled>返回</button>
      <button data-nav="forward" data-icon="forward" type="button" disabled>前进</button>
      <span class="history-place"></span>
    </div>
  `
  document.body.prepend(chrome)
  const themeToggle = chrome.querySelector("#theme-toggle")
  paintThemeToggle(themeToggle)
  themeToggle.addEventListener("click", () => {
    const day = document.documentElement.dataset.theme !== "day"
    if (day) document.documentElement.dataset.theme = "day"
    else delete document.documentElement.dataset.theme
    const theme = day ? "day" : "night"
    try { localStorage.setItem("pianxi-theme", theme) } catch { /* 记不住就只改这一屏 */ }
    if (window.pianxi && window.pianxi.setAppTheme) window.pianxi.setAppTheme(theme)
    paintThemeToggle(themeToggle)
  })
  if (typeof mountIcons === "function") mountIcons(chrome)
  markCurrentPage()
  syncPageHead()
  syncTaskBadge()
  mountWindowDrag()
}

function mountWindowDrag() {
  if (document.querySelector(".window-drag-cap")) return
  const cap = document.createElement("div")
  cap.className = "window-drag-cap"
  cap.setAttribute("aria-hidden", "true")
  const holes = document.createElement("div")
  holes.className = "window-drag-holes"
  holes.setAttribute("aria-hidden", "true")
  document.body.append(cap, holes)
  let frame = 0
  const sync = () => {
    if (document.body.lastElementChild !== holes || cap.nextElementSibling !== holes) {
      document.body.append(cap, holes)
    }
    const side = document.querySelector(".app-side")
    const left = side ? Math.max(0, Math.round(side.getBoundingClientRect().right)) : 0
    let bottom = 0
    for (const node of document.querySelectorAll(".page-head, .script-bar, .history-bar")) {
      const style = getComputedStyle(node)
      if (style.display === "none" || style.visibility === "hidden") continue
      const box = node.getBoundingClientRect()
      if (box.height < 1 || box.width < 1) continue
      bottom = Math.max(bottom, box.bottom)
    }
    if (bottom < 8) bottom = 40
    cap.style.left = `${left}px`
    cap.style.height = `${Math.ceil(bottom)}px`
    const capBox = cap.getBoundingClientRect()
    holes.replaceChildren()
    for (const node of document.querySelectorAll("button, a, input, textarea, select, label, .page-tip, [contenteditable='true']")) {
      if (node.closest(".window-drag-holes, .window-drag-cap")) continue
      if (!chromeControl(node)) continue
      const box = node.getBoundingClientRect()
      if (box.width < 1 || box.height < 1) continue
      const top = Math.max(box.top, capBox.top)
      const holeLeft = Math.max(box.left, capBox.left)
      const right = Math.min(box.right, capBox.right)
      const holeBottom = Math.min(box.bottom, capBox.bottom)
      if (right - holeLeft < 1 || holeBottom - top < 1) continue
      const hole = document.createElement("span")
      hole.style.left = `${holeLeft}px`
      hole.style.top = `${top}px`
      hole.style.width = `${right - holeLeft}px`
      hole.style.height = `${holeBottom - top}px`
      holes.append(hole)
    }
  }
  const chromeControl = (node) => {
    if (node.closest(".page-head, .script-bar, .history-bar")) return true
    for (let el = node; el && el !== document.body; el = el.parentElement) {
      if (getComputedStyle(el).position === "fixed") return true
    }
    return false
  }
  const schedule = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      sync()
    })
  }
  sync()
  for (const node of document.querySelectorAll(".page-head, .script-bar, .history-bar, .app-side")) {
    new ResizeObserver(schedule).observe(node)
  }
  window.addEventListener("resize", schedule)
  window.addEventListener("scroll", schedule, { passive: true })
  document.addEventListener("scroll", schedule, { passive: true, capture: true })
  new MutationObserver((records) => {
    if (records.every((record) => cap.contains(record.target) || holes.contains(record.target))) return
    schedule()
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] })
}

function ensureDragPad(host, className) {
  if (!host || host.querySelector(`:scope > .${className}`)) return
  const pad = document.createElement("div")
  pad.className = className
  pad.setAttribute("aria-hidden", "true")
  host.prepend(pad)
}

function syncPageHead() {
  const head = document.querySelector(".page-head")
  const stacked = document.body.matches(".tasks, .archive, .logs, .bills, .settings, .help, .about, .posters, .watch, .listing, .long-page, .free-page, .analysis")
  if (!head || !stacked) return
  document.documentElement.style.setProperty("--page-head-h", "56px")
  if (document.body.classList.contains("free-page")) {
    ensureDragPad(head, "page-head-drag")
    ensureDragPad(document.querySelector(".history-bar"), "history-drag")
  }
  if (syncPageHead.watching) return
  syncPageHead.watching = true
  new ResizeObserver(syncPageHead).observe(head)
}

function paintThemeToggle(button) {
  if (!button) return
  const day = document.documentElement.dataset.theme === "day"
  button.dataset.icon = day ? "moon" : "sun"
  button.textContent = day ? "暗色" : "白天"
  button.classList.remove("with-icon")
  button.setAttribute("aria-label", day ? "换成暗色" : "换成白天")
  if (typeof decorateIcon === "function") decorateIcon(button)
}

function syncHistoryButtons() {
  for (const button of document.querySelectorAll("[data-nav]")) {
    if (button.dataset.nav === "back") button.disabled = atHome() && !canGo("back")
    else button.disabled = !canGo("forward")
  }
  markCurrentPage()
}

async function leave(href) {
  if (location.pathname.endsWith(href)) return
  if (typeof window.pianxiFlush === "function") {
    try { await window.pianxiFlush() } catch { /* 离开前保存失败也继续走 */ }
  }
  location.assign(href)
}

function tipNote(tip) {
  return tip._tipNote || tip.querySelector(".page-tip-text")
}

function releasePageTip(tip) {
  const note = tip._tipNote
  if (!note) return
  note.classList.remove("is-floating")
  note.removeAttribute("data-place")
  note.style.left = ""
  note.style.top = ""
  note.style.width = ""
  note.style.visibility = ""
  note.style.removeProperty("--tip-arrow")
  if (note.parentElement !== tip) tip.append(note)
  tip._tipNote = null
}

function placePageTip(tip) {
  const note = tipNote(tip)
  if (!note) return
  if (!tip._tipNote) {
    const width = Math.ceil(note.getBoundingClientRect().width)
    tip._tipNote = note
    if (width) note.style.width = `${width}px`
    document.body.append(note)
    note.classList.add("is-floating")
  }
  const gap = 10
  const margin = 8
  const mark = tip.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (mark.bottom <= 0 || mark.top >= vh || mark.right <= 0 || mark.left >= vw) {
    note.style.visibility = "hidden"
    return
  }
  note.style.visibility = "visible"
  const width = note.offsetWidth
  const height = note.offsetHeight
  const cx = mark.left + mark.width / 2
  const cy = mark.top + mark.height / 2
  const room = {
    below: vh - mark.bottom - margin,
    above: mark.top - margin,
    right: vw - mark.right - margin,
    left: mark.left - margin,
  }
  const order = ["below", "above", "right", "left"]
  const need = (side) => (side === "below" || side === "above" ? height + gap : width + gap)
  let side = order.find((name) => room[name] >= need(name))
  if (!side) side = order.slice().sort((a, b) => room[b] - room[a])[0]
  let left
  let top
  if (side === "below" || side === "above") {
    left = Math.max(margin, Math.min(cx - width / 2, vw - width - margin))
    top = side === "below" ? mark.bottom + gap : mark.top - height - gap
    top = Math.max(margin, Math.min(top, vh - height - margin))
  } else {
    top = Math.max(margin, Math.min(cy - height / 2, vh - height - margin))
    left = side === "right" ? mark.right + gap : mark.left - width - gap
    left = Math.max(margin, Math.min(left, vw - width - margin))
  }
  note.style.left = `${Math.round(left)}px`
  note.style.top = `${Math.round(top)}px`
  note.dataset.place = side
  const along = side === "below" || side === "above" ? cx - left : cy - top
  const limit = side === "below" || side === "above" ? width : height
  const arrow = Math.max(14, Math.min(along, limit - 14))
  note.style.setProperty("--tip-arrow", `${Math.round(arrow)}px`)
}

function closePageTips(except) {
  for (const openTip of document.querySelectorAll(".page-tip.is-hot")) {
    if (openTip === except) continue
    openTip.classList.remove("is-hot")
    openTip.setAttribute("aria-expanded", "false")
    releasePageTip(openTip)
  }
}

let tipCloseTimer = 0

function cancelTipClose() {
  clearTimeout(tipCloseTimer)
}

function openNoteOf(tip) {
  return tip && tip._tipNote
}

function pointerOnOpenTip(target) {
  const open = document.querySelector(".page-tip.is-hot")
  if (!open || !target) return false
  const note = openNoteOf(open)
  return open.contains(target) || (note && (target === note || note.contains(target)))
}

document.addEventListener("pointerover", (event) => {
  if (pointerOnOpenTip(event.target)) {
    cancelTipClose()
    return
  }
  const tip = event.target.closest(".page-tip")
  const onMark = tip && !event.target.closest(".page-tip-text")
  if (!onMark) {
    const x = event.clientX
    const y = event.clientY
    const open = document.querySelector(".page-tip.is-hot")
    const note = open && openNoteOf(open)
    const boxes = []
    if (open) boxes.push(open.getBoundingClientRect())
    if (note) boxes.push(note.getBoundingClientRect())
    const near = boxes.some((box) => x >= box.left - 28 && x <= box.right + 28 && y >= box.top - 28 && y <= box.bottom + 28)
    cancelTipClose()
    if (near) tipCloseTimer = setTimeout(() => closePageTips(null), 280)
    else closePageTips(null)
    return
  }
  cancelTipClose()
  closePageTips(tip)
  tip.classList.add("is-hot")
  tip.setAttribute("aria-expanded", "true")
  placePageTip(tip)
})

window.addEventListener("resize", () => {
  const tip = document.querySelector(".page-tip.is-hot")
  if (tip) placePageTip(tip)
})

document.addEventListener("scroll", () => {
  const tip = document.querySelector(".page-tip.is-hot")
  if (tip) placePageTip(tip)
}, true)

document.addEventListener("pointerout", (event) => {
  if (event.relatedTarget) return
  closePageTips(null)
})

document.addEventListener("click", async (event) => {
  const external = event.target.closest("[data-open]")
  if (external) {
    event.preventDefault()
    event.stopPropagation()
    window.open(external.dataset.open, "_blank", "noopener")
    return
  }
  const out = event.target.closest("[data-sign-out]")
  if (out) {
    try { sessionStorage.removeItem("liulang-gate") } catch { /* 清掉这次登录 */ }
    location.replace(pageHref("login"))
    return
  }
  const go = event.target.closest("[data-go]")
  if (go) {
    await leave(go.dataset.go)
    return
  }
  const button = event.target.closest("[data-nav]")
  if (!button || button.disabled) return
  if (typeof window.pianxiFlush === "function") {
    try { await window.pianxiFlush() } catch { /* 返回时仍离开这一页 */ }
  }
  if (button.dataset.nav === "back" && canGo("back")) history.back()
  else if (button.dataset.nav === "forward" && canGo("forward")) history.forward()
  else if (button.dataset.nav === "back") location.assign(pageHref("home"))
})

const TASK_LIVE = new Set(["submitting", "queued", "running", "subtitling"])
const TASK_DONE = new Set(["succeeded", "failed", "expired", "cancelled"])
const TASK_SEEN_KEY = "pianxi-task-seen"

function readSeenTasks() {
  try {
    const data = JSON.parse(localStorage.getItem(TASK_SEEN_KEY) || "[]")
    return new Set(Array.isArray(data) ? data.filter((id) => typeof id === "string" && id) : [])
  } catch {
    return new Set()
  }
}

function writeSeenTasks(ids) {
  try { localStorage.setItem(TASK_SEEN_KEY, JSON.stringify([...ids].slice(0, 200))) } catch { /* 记不住就这一页先显示 */ }
}

function noteSeenTasks(tasks) {
  if (currentPage() !== "tasks" && currentPage() !== "archive") return readSeenTasks()
  const seen = readSeenTasks()
  let changed = false
  for (const task of tasks) {
    if (!task || !task.id || !TASK_DONE.has(task.status) || seen.has(task.id)) continue
    seen.add(task.id)
    changed = true
  }
  if (changed) writeSeenTasks(seen)
  return seen
}

function taskNeedsLook(task, seen) {
  const status = String(task && task.status || "")
  if (TASK_LIVE.has(status)) return true
  return TASK_DONE.has(status) && !seen.has(task.id)
}

function paintTaskBadge(count) {
  const button = document.querySelector('.app-nav [data-page="archive"]')
  if (!button) return
  let badge = button.querySelector(".nav-count")
  if (!count) {
    if (badge) badge.remove()
    return
  }
  if (!badge) {
    badge = document.createElement("span")
    badge.className = "nav-count"
    button.append(badge)
  }
  badge.textContent = count > 99 ? "99" : String(count)
}

async function syncTaskBadge() {
  if (!window.pianxi || typeof window.pianxi.peekFilmTasks !== "function") return
  if (syncTaskBadge.busy) return
  syncTaskBadge.busy = true
  try {
    const tasks = await window.pianxi.peekFilmTasks()
    const items = Array.isArray(tasks) ? tasks : []
    const seen = noteSeenTasks(items)
    paintTaskBadge(items.filter((task) => taskNeedsLook(task, seen)).length)
  } catch { /* 这一轮读不到任务，气泡先保持上次的数字 */ }
  finally { syncTaskBadge.busy = false }
}

mountChrome()
window.setInterval(syncTaskBadge, 3000)
if (window.pianxi && typeof window.pianxi.onFilmProgress === "function") {
  window.pianxi.onFilmProgress(() => syncTaskBadge())
}
window.addEventListener("pageshow", syncHistoryButtons)
window.addEventListener("pageshow", syncTaskBadge)
if (window.navigation) navigation.addEventListener("currententrychange", syncHistoryButtons)
syncHistoryButtons()

let scrollHold = 0

function syncScrollChrome() {
  const y = window.scrollY
  if (performance.now() < scrollHold) {
    syncScrollChrome.anchor = y
    return
  }
  const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  const canScroll = max > 32
  const atTop = y <= 2
  const atBottom = y >= max - 48
  const delta = y - syncScrollChrome.anchor
  const barWas = document.body.classList.contains("bar-away")
  if (!canScroll || atTop) {
    document.body.classList.remove("bar-away", "footer-away")
  } else {
    if (delta > 12) document.body.classList.add("bar-away")
    else if (delta < -12) document.body.classList.remove("bar-away")
    if (atBottom) document.body.classList.remove("footer-away")
    else if (Math.abs(delta) > 12) document.body.classList.add("footer-away")
  }
  if (document.body.classList.contains("bar-away") !== barWas) {
    scrollHold = performance.now() + 380
    syncScrollChrome.anchor = window.scrollY
    return
  }
  if (atTop || Math.abs(delta) > 12) syncScrollChrome.anchor = y
}

syncScrollChrome.anchor = window.scrollY

function showToast(message, options) {
  let toast = document.querySelector("#app-toast")
  if (!toast) {
    toast = document.createElement("div")
    toast.id = "app-toast"
    toast.setAttribute("role", "status")
    const mark = document.createElement("span")
    mark.className = "toast-mark"
    mark.dataset.icon = "bell"
    const text = document.createElement("span")
    text.className = "toast-text"
    toast.append(mark, text)
    document.body.append(toast)
    if (typeof mountIcons === "function") mountIcons(toast)
  }
  const hold = options && Number(options.hold)
  const text = toast.querySelector(".toast-text")
  if (text) text.textContent = message
  else toast.textContent = message
  toast.classList.toggle("is-qa", Boolean(options && options.qa))
  toast.classList.remove("is-on")
  void toast.offsetWidth
  toast.classList.add("is-on")
  clearTimeout(showToast.timer)
  showToast.timer = setTimeout(() => toast.classList.remove("is-on"), hold > 0 ? hold : 2600)
}

let scrollFrame = 0
window.addEventListener("scroll", () => {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    syncScrollChrome()
  })
}, { passive: true })
window.addEventListener("pageshow", () => {
  syncScrollChrome.anchor = window.scrollY
  syncScrollChrome()
})
