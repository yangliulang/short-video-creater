const library = document.querySelector("#live-library")
const list = document.querySelector("#live-list")
const empty = document.querySelector("#live-empty")
const studio = document.querySelector("#live-studio")
const createButtons = [...document.querySelectorAll(".live-create")]
const createBar = document.querySelector("#live-create-bar")
const backButton = document.querySelector("#live-back")
const nameNode = document.querySelector("#live-product-name")
const metaNode = document.querySelector("#live-product-meta")
const videoButton = document.querySelector("#live-video")
const clearVideoButton = document.querySelector("#live-video-clear")
const bannerButton = document.querySelector("#live-banner")
const introButton = document.querySelector("#live-intro")
const scriptButton = document.querySelector("#live-script")

let products = []
let opened = null
let showcaseArrive = new Set()
let pickedIds = []
let liveLineup = []
let lineupArriving = new Set()
let lineupShownId = ""
let lineupCenteredId = ""
let lineupSwitching = false
let painted = false
let freshId = ""
let arrivingIds = new Set()
let editedId = ""

function motionReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

const speakToast = showToast
showToast = function (message) {
  speakToast(message)
  placeCueLayer()
}

function toastError(error, fallback) {
  const message = String(error && error.message || "").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "")
  showToast(message || fallback)
}

function countOf(value) {
  return Array.isArray(value) ? value.length : Number(value) || 0
}

function lineOf(item) {
  const banners = countOf(item.bannerList || item.banners)
  const intro = countOf(item.intro)
  const script = countOf(item.script)
  return [
    item.category || "",
    item.videoName ? `片子 ${item.videoName}` : "还没放片子",
    banners ? `${banners} 张横幅` : "还没放横幅",
    intro ? `${intro} 条介绍` : "还没写介绍",
    script ? `${script} 段讲解` : "还没写讲解",
  ].filter(Boolean).join(" · ")
}

function readProductOrder() {
  try {
    const ids = JSON.parse(localStorage.getItem("liulang-product-order") || "[]")
    return Array.isArray(ids) ? ids.map((id) => String(id || "")).filter(Boolean) : []
  } catch {
    return []
  }
}

function sortByProductOrder(items) {
  const order = readProductOrder()
  if (!order.length) return items
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...items].sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : -1) - (rank.has(b.id) ? rank.get(b.id) : -1))
}

function renumberPicks() {
  for (const row of list.querySelectorAll(".live-product")) {
    const pick = row.querySelector(".live-check")
    const item = products.find((product) => product.id === row.dataset.id)
    if (!pick || !item) continue
    const order = pickedIds.indexOf(item.id)
    pick.setAttribute("aria-pressed", order >= 0 ? "true" : "false")
    pick.setAttribute("aria-label", order >= 0 ? `已勾选${item.name}，第${order + 1}个` : `勾选${item.name}`)
    pick.textContent = order >= 0 ? String(order + 1) : ""
  }
}

function commitProductOrder() {
  const ids = [...list.querySelectorAll(".live-product")].map((row) => row.dataset.id).filter(Boolean)
  const byId = new Map(products.map((item) => [item.id, item]))
  const next = ids.map((id) => byId.get(id)).filter(Boolean)
  if (next.length !== products.length || next.every((item, index) => item.id === products[index].id)) return
  products = next
  const chosen = new Set(pickedIds)
  pickedIds = products.map((item) => item.id).filter((id) => chosen.has(id))
  try { localStorage.setItem("liulang-product-order", JSON.stringify(products.map((item) => item.id))) } catch { /* 这次先留在列表上 */ }
  renumberPicks()
  lineupArriving = new Set()
  paintLineup()
  paintPickTools()
  if (window.pianxi && window.pianxi.reorderLive) window.pianxi.reorderLive(products.map((item) => item.id)).catch(() => {})
}

function slideProductRows(card, before) {
  const frames = [...list.querySelectorAll(".live-product")].filter((item) => item !== card).map((item) => [item, item.getBoundingClientRect()])
  if (before) list.insertBefore(card, before)
  else list.append(card)
  if (motionReduced()) return
  for (const [item, box] of frames) {
    const now = item.getBoundingClientRect()
    const dy = box.top - now.top
    if (!dy) continue
    item.style.transition = "none"
    item.style.transform = `translateY(${dy}px)`
    window.requestAnimationFrame(() => {
      item.style.transition = ""
      item.style.transform = ""
    })
  }
}

function placeProductRow(card, y) {
  const others = [...list.querySelectorAll(".live-product")].filter((item) => item !== card)
  let before = null
  for (const item of others) {
    const box = item.getBoundingClientRect()
    if (y < box.top + box.height / 2) {
      before = item
      break
    }
  }
  const parked = before ? card.nextElementSibling === before : card === list.lastElementChild
  if (parked) return
  slideProductRows(card, before)
}

function bindProductSort() {
  if (list.dataset.sort === "1") return
  list.dataset.sort = "1"
  let drag = null
  list.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return
    const grip = event.target.closest(".live-grip")
    const card = grip && grip.closest(".live-product")
    if (!card || products.length < 2) return
    event.preventDefault()
    const box = card.getBoundingClientRect()
    drag = {
      pointer: event.pointerId,
      card,
      dy: event.clientY - box.top,
      y: event.clientY,
      active: false,
    }
    try { card.setPointerCapture(event.pointerId) } catch { /* 抓不到指针时仍按移动事件排 */ }
  })
  list.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    if (!drag.active && Math.abs(event.clientY - drag.y) < 4) return
    if (!drag.active) {
      drag.active = true
      drag.card.classList.add("is-dragging")
      list.classList.add("is-sorting")
    }
    placeProductRow(drag.card, event.clientY)
    drag.card.style.transform = "none"
    const box = drag.card.getBoundingClientRect()
    drag.card.style.transform = `translateY(${event.clientY - drag.dy - box.top}px)`
  })
  const end = (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    const card = drag.card
    const active = drag.active
    drag = null
    list.classList.remove("is-sorting")
    card.classList.remove("is-dragging")
    if (!active) {
      card.style.transform = ""
      return
    }
    if (motionReduced()) card.style.transform = ""
    else window.requestAnimationFrame(() => { card.style.transform = "" })
    card.classList.add("is-settled")
    window.setTimeout(() => card.classList.remove("is-settled"), 360)
    commitProductOrder()
  }
  list.addEventListener("pointerup", end)
  list.addEventListener("pointercancel", end)
}

function paintList() {
  const sorted = sortByProductOrder(products)
  if (sorted.some((item, index) => item !== products[index])) products = sorted
  pickedIds = pickedIds.filter((id) => products.some((item) => item.id === id))
  liveLineup = liveLineup.filter((item) => products.some((product) => product.id === item.id))
  const has = products.length > 0
  empty.hidden = has
  createBar.hidden = !has
  list.hidden = !has
  library.classList.toggle("is-empty", !has)
  if (!has) {
    list.replaceChildren()
    pickedIds = []
    liveLineup = []
    arrivingIds = new Set()
    painted = true
    paintPickTools()
    paintLineup()
    return
  }
  list.replaceChildren()
  products.forEach((item) => {
    const row = document.createElement("div")
    row.className = "live-product"
    row.dataset.id = item.id
    if (painted && (item.id === freshId || arrivingIds.has(item.id)) && !motionReduced()) row.classList.add("is-arriving")
    if (painted && item.id === editedId) row.classList.add("is-edited")
    const seal = document.createElement("span")
    seal.className = "kind-seal"
    seal.textContent = item.shelf ? "自动创建" : "手动创建"
    row.append(seal)
    if (item.shelf) row.classList.add("is-shelf")
    if (products.length > 1) {
      const grip = document.createElement("button")
      grip.type = "button"
      grip.className = "live-grip"
      grip.setAttribute("aria-label", "拖动排序")
      row.append(grip)
    }
    const pick = document.createElement("button")
    pick.type = "button"
    pick.className = "live-check"
    const order = pickedIds.indexOf(item.id)
    pick.setAttribute("aria-pressed", order >= 0 ? "true" : "false")
    pick.setAttribute("aria-label", order >= 0 ? `已勾选${item.name}，第${order + 1}个` : `勾选${item.name}`)
    pick.textContent = order >= 0 ? String(order + 1) : ""
    pick.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      togglePick(item.id)
    })
    const open = document.createElement("button")
    open.type = "button"
    open.className = "live-open"
    const title = document.createElement("strong")
    title.textContent = item.name
    const note = document.createElement("em")
    note.textContent = lineOf(item)
    open.append(title, note)
    open.addEventListener("click", () => openProduct(item.id))
    const edit = document.createElement("button")
    edit.type = "button"
    edit.className = "ghost"
    edit.dataset.icon = "pencil"
    edit.textContent = "编辑"
    edit.addEventListener("click", () => editProduct(item.id))
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.dataset.icon = "trash"
    remove.textContent = "删除"
    remove.addEventListener("click", () => removeProduct(row, item))
    row.append(pick, open, edit, remove)
    list.append(row)
  })
  mountIcons(list)
  const markedId = editedId
  freshId = ""
  arrivingIds = new Set()
  editedId = ""
  painted = true
  paintPickTools()
  if (!markedId) return
  const marked = list.querySelector(`[data-id="${CSS.escape(markedId)}"]`)
  if (!marked) return
  marked.scrollIntoView({ block: "nearest" })
  window.setTimeout(() => marked.classList.remove("is-edited"), 1600)
}

function togglePick(id) {
  const at = pickedIds.indexOf(id)
  if (at >= 0) {
    pickedIds.splice(at, 1)
    lineupArriving = new Set()
  } else {
    pickedIds.push(id)
    lineupArriving = new Set([id])
  }
  paintList()
  paintLineup()
}

function pickAll() {
  const missing = products.map((item) => item.id).filter((id) => !pickedIds.includes(id))
  if (!missing.length) {
    pickedIds = []
    lineupArriving = new Set()
  } else {
    pickedIds.push(...missing)
    lineupArriving = new Set(missing)
  }
  paintList()
  paintLineup()
}

function paintPickTools() {
  const tools = document.querySelector("#live-pick-tools")
  const count = document.querySelector("#live-pick-count")
  const all = document.querySelector("#live-pick-all")
  if (!tools || !count || !all) return
  const many = products.length > 1
  tools.hidden = !many
  count.textContent = `已选 ${pickedIds.length} 个`
  const every = many && pickedIds.length === products.length
  all.textContent = every ? "取消全选" : "全选"
  all.setAttribute("aria-pressed", every ? "true" : "false")
}

function lineupActionIcon(button, label) {
  if (button.id === "live-lineup-reel") return label.startsWith("显示") ? "eye" : "eye-off"
  if (label.startsWith("停掉")) return "stop"
  if (button.id === "live-lineup-order") return "order"
  return "shuffle"
}

function restoreLineupAction(button) {
  if (!button) return
  const label = (button.querySelector(".live-lineup-label") || button).textContent.replace(/\s+/g, " ").trim()
  if (!label) return
  const icon = lineupActionIcon(button, label)
  const text = button.querySelector(".live-lineup-label")
  const mark = button.querySelector(":scope > .icon")
  if (text && mark && mark === button.firstElementChild && text.textContent === label && mark.dataset.glyph === icon) return
  const html = typeof iconSvg === "function" ? iconSvg(icon) : ""
  if (!html) return
  button.replaceChildren()
  button.insertAdjacentHTML("afterbegin", html)
  const svg = button.querySelector(".icon")
  if (svg) svg.dataset.glyph = icon
  const span = document.createElement("span")
  span.className = "live-lineup-label"
  span.textContent = label
  button.append(span)
  button.classList.add("with-icon")
  button.dataset.icon = icon
}

function watchLineupAction(button) {
  if (!button || button.dataset.iconWatch === "1") return
  button.dataset.iconWatch = "1"
  const observer = new MutationObserver(() => {
    observer.disconnect()
    restoreLineupAction(button)
    observer.observe(button, { childList: true })
  })
  observer.observe(button, { childList: true })
}

function paintLineupAction(button, label, icon) {
  if (!button) return
  button.dataset.icon = icon
  const text = button.querySelector(".live-lineup-label")
  if (text) text.textContent = label
  else button.textContent = label
  watchLineupAction(button)
  restoreLineupAction(button)
}

function paintLineup() {
  const bar = document.querySelector("#live-lineup")
  const row = document.querySelector("#live-lineup-picks")
  const go = document.querySelector("#live-lineup-go")
  const note = document.querySelector(".live-lineup-note")
  if (!bar || !row || !go) return
  const inStudio = document.body.classList.contains("is-studio")
  const source = inStudio
    ? liveLineup
    : pickedIds.map((id) => products.find((item) => item.id === id)).filter(Boolean)
  bar.hidden = !source.length
  document.body.classList.toggle("has-lineup", !bar.hidden)
  if (note) note.textContent = inStudio ? `产品列表 · ${source.length} 款` : `已选 ${source.length} 个，按勾选顺序讲`
  go.hidden = inStudio
  go.disabled = !pickedIds.length
  const drop = document.querySelector("#live-lineup-drop")
  if (drop) {
    drop.hidden = inStudio
    drop.disabled = !pickedIds.length || drop.dataset.busy === "1"
  }
  const roamOn = !!(lineupRoam && lineupRoam.mode !== "order")
  const orderOn = !!(lineupRoam && lineupRoam.mode === "order")
  const several = source.length > 1
  const roam = document.querySelector("#live-lineup-roam")
  if (roam) {
    roam.hidden = !inStudio || !several
    roam.setAttribute("aria-pressed", roamOn ? "true" : "false")
    paintLineupAction(roam, roamOn ? "停掉随机播放" : "随机播放产品", roamOn ? "stop" : "shuffle")
  }
  const order = document.querySelector("#live-lineup-order")
  if (order) {
    order.hidden = !inStudio || !several
    order.setAttribute("aria-pressed", orderOn ? "true" : "false")
    paintLineupAction(order, orderOn ? "停掉顺序轮播" : "顺序轮播", orderOn ? "stop" : "order")
  }
  const reelToggle = document.querySelector("#live-lineup-reel")
  if (reelToggle) {
    const on = reelShown()
    reelToggle.hidden = !inStudio || !several
    reelToggle.setAttribute("aria-pressed", on ? "true" : "false")
    paintLineupAction(reelToggle, on ? "隐藏滚屏" : "显示滚屏", on ? "eye-off" : "eye")
  }
  const keptScroll = row.scrollLeft
  row.replaceChildren(...source.map((item, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "live-lineup-pick"
    button.dataset.id = item.id
    button.dataset.console = item.consoleName || ""
    if (lineupArriving.has(item.id) && !inStudio && !motionReduced()) button.classList.add("is-arriving")
    const currentId = lineupShownId || (opened && opened.id) || ""
    if (inStudio && currentId === item.id) button.classList.add("is-current")
    const mark = document.createElement("b")
    mark.textContent = String(index + 1)
    const name = document.createElement("span")
    name.className = "live-lineup-name"
    const track = document.createElement("span")
    track.className = "live-lineup-name-track"
    const label = document.createElement("span")
    label.textContent = item.name || "未命名"
    track.append(label)
    name.append(track)
    button.append(mark, name)
    button.addEventListener("click", () => {
      if (!document.body.classList.contains("is-studio")) {
        togglePick(item.id)
        return
      }
      if ((lineupShownId || (opened && opened.id)) === item.id) {
        beginDeskLecture()
        return
      }
      if (lineupRoam) stopLineupRoam()
      switchLiveProduct(item.id).then((moved) => {
        if (moved) beginDeskLecture()
      })
    })
    return button
  }))
  lineupArriving = new Set()
  placeLineupHost()
  fitLineupNames(row)
  const shownId = inStudio ? (lineupShownId || (opened && opened.id) || "") : ""
  if (shownId && shownId !== lineupCenteredId) {
    lineupCenteredId = shownId
    centerLineupCurrent()
  } else {
    row.scrollLeft = keptScroll
  }
  closeShelfIfStale()
}

function centerLineupCurrent() {
  const row = document.querySelector("#live-lineup-picks")
  const current = row && row.querySelector(".live-lineup-pick.is-current")
  if (!row || !current) return
  const flow = getComputedStyle(row)
  if (flow.display === "grid" || flow.flexDirection === "column") return
  const rowBox = row.getBoundingClientRect()
  const itemBox = current.getBoundingClientRect()
  if (!rowBox.width || !itemBox.width) return
  const scale = rowBox.width / row.clientWidth || 1
  const delta = ((itemBox.left + itemBox.width / 2) - (rowBox.left + rowBox.width / 2)) / scale
  const max = Math.max(0, row.scrollWidth - row.clientWidth)
  const next = Math.max(0, Math.min(max, row.scrollLeft + delta))
  row.scrollLeft = next
}

function placeLineupHost() {
  const bar = document.querySelector("#live-lineup")
  if (!bar) return
  const cue = document.querySelector("#cue")
  const inStudio = document.body.classList.contains("is-studio")
  if (inStudio && cue) {
    const top = cue.querySelector("#cue-top")
    const dock = document.querySelector("#cue-stage-dock")
    const popped = document.body.classList.contains("is-stage-out")
    const game = document.querySelector("#desk") && document.querySelector("#desk").classList.contains("is-game")
    if (popped && !game) {
      if (dock && dock.parentElement === cue) cue.insertBefore(bar, dock)
      else if (bar.parentElement !== cue) cue.appendChild(bar)
      return
    }
    if (top) {
      if (bar.parentElement !== top) top.appendChild(bar)
      return
    }
    if (dock && dock.parentElement === cue) cue.insertBefore(bar, dock)
    else if (bar.parentElement !== cue) cue.appendChild(bar)
    return
  }
  if (bar.parentElement !== document.body) document.body.appendChild(bar)
}

function stageLocalBox(node, stage) {
  const stageBox = stage.getBoundingClientRect()
  const box = node.getBoundingClientRect()
  const scaleX = stageBox.width / stage.clientWidth || 1
  const scaleY = stageBox.height / stage.clientHeight || 1
  return {
    left: (box.left - stageBox.left) / scaleX,
    top: (box.top - stageBox.top) / scaleY,
    width: box.width / scaleX,
    height: box.height / scaleY,
  }
}

function startStagePush() {
  const stage = document.getElementById("stage")
  const film = document.getElementById("film")
  if (stage && stage.classList.contains("is-game")) {
    document.querySelectorAll("#stage .stage-push").forEach((node) => node.remove())
    return { play() {} }
  }
  document.querySelectorAll("#stage .stage-push").forEach((node) => node.remove())
  if (!stage || !film || motionReduced() || film.readyState < 2 || !film.videoWidth || !film.videoHeight) {
    return { play() {} }
  }
  const still = document.createElement("canvas")
  still.width = film.videoWidth
  still.height = film.videoHeight
  try {
    still.getContext("2d", { alpha: false }).drawImage(film, 0, 0, still.width, still.height)
  } catch {
    return { play() {} }
  }
  const box = stageLocalBox(film, stage)
  const layer = document.createElement("div")
  layer.className = "stage-push"
  layer.style.left = `${box.left}px`
  layer.style.top = `${box.top}px`
  layer.style.width = `${box.width}px`
  layer.style.height = `${box.height}px`
  layer.appendChild(still)
  stage.appendChild(layer)
  const nativeRemove = layer.remove.bind(layer)
  let hold = true
  layer.remove = () => {
    if (hold) return
    nativeRemove()
  }
  return {
    play() {
      if (!layer.isConnected) return
      hold = false
      const animation = layer.animate(
        [
          { transform: "scale(1)", opacity: 1, offset: 0 },
          { transform: "scale(1.7)", opacity: 0.82, offset: 0.35 },
          { transform: "scale(2.6)", opacity: 0.46, offset: 0.68 },
          { transform: "scale(3.4)", opacity: 0, offset: 1 },
        ],
        { duration: 800, easing: "linear", fill: "forwards" }
      )
      const done = () => {
        if (layer.isConnected) nativeRemove()
      }
      animation.addEventListener("finish", done)
      window.setTimeout(done, 950)
    },
  }
}

function dropStageCovers() {
  document.querySelectorAll("#stage video").forEach((node) => {
    if (node.id === "film") return
    node.pause()
    node.removeAttribute("src")
    try { node.load() } catch {}
    node.remove()
  })
  document.querySelectorAll("#stage .stage-still, #stage .stage-banner-still").forEach((node) => {
    if (node.tagName === "CANVAS") {
      node.width = 0
      node.height = 0
    }
    node.remove()
  })
}

function slideStageMedia(apply) {
  const stage = document.getElementById("stage")
  const film = document.getElementById("film")
  const banner = document.getElementById("banner")
  const token = (window.__stageHandoff = (window.__stageHandoff || 0) + 1)
  dropStageCovers()
  if (!stage || !film || motionReduced()) {
    apply()
    return
  }
  const still = document.createElement("canvas")
  still.className = "stage-still"
  const width = film.videoWidth || 0
  const height = film.videoHeight || 0
  let drew = false
  if (width && height && film.readyState >= 2) {
    still.width = width
    still.height = height
    try {
      still.getContext("2d", { alpha: false }).drawImage(film, 0, 0, width, height)
      drew = true
    } catch {}
  }
  still.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;pointer-events:none;"
  let ghost = null
  if (banner && !banner.hidden) {
    ghost = banner.cloneNode(true)
    ghost.classList.add("stage-banner-still")
    ghost.removeAttribute("id")
    ghost.querySelectorAll("button, .hud").forEach((node) => node.remove())
    ghost.style.zIndex = "4"
    ghost.style.pointerEvents = "none"
    ghost.style.transition = "none"
    stage.appendChild(ghost)
  }
  if (drew) stage.appendChild(still)
  apply()
  let revealed = false
  const reveal = () => {
    if (revealed || token !== window.__stageHandoff) return
    revealed = true
    const ease = "opacity 0.32s cubic-bezier(0.22, 1, 0.36, 1)"
    if (drew && still.parentElement) {
      still.style.transition = ease
      still.style.opacity = "0"
    }
    if (ghost) {
      ghost.style.transition = ease
      ghost.style.opacity = "0"
    }
    window.setTimeout(() => {
      if (token !== window.__stageHandoff) return
      if (still.parentElement) {
        still.width = 0
        still.height = 0
        still.remove()
      }
      if (ghost && ghost.parentElement) ghost.remove()
      dropStageCovers()
    }, 360)
  }
  if (film.readyState >= 2) requestAnimationFrame(reveal)
  else film.addEventListener("loadeddata", () => { if (token === window.__stageHandoff) reveal() }, { once: true })
  window.setTimeout(() => { if (token === window.__stageHandoff) reveal() }, 900)
}

async function confirmLineup() {
  if (!pickedIds.length) {
    showToast("先勾选要讲的商品。")
    return
  }
  const group = []
  try {
    for (const id of pickedIds) {
      const data = await window.pianxi.openLive(id)
      products = data.products
      group.push(data.opened)
    }
  } catch (error) {
    toastError(error, "这组没有打开。")
    return
  }
  liveLineup = group
  lineupShownId = group[0] ? group[0].id : ""
  if (group.length > 1) {
    const banner = await readGlobalBanner()
    if (banner) group.forEach((item) => wearGlobalBanner(item, banner))
  }
  showStudio(group[0])
  openShelfGame(group[0])
}

function openShelfGame(product) {
  if (typeof window.enterStageGame !== "function") return
  const stage = document.getElementById("stage")
  const on = !!(stage && stage.classList.contains("is-game"))
  const want = !!(product && product.shelf)
  if (on === want) return
  window.enterStageGame(want)
}

function readStoredGlobalBanner() {
  try {
    const raw = JSON.parse(localStorage.getItem("liulang-global-banner") || "null")
    if (raw && raw.path && raw.url) return raw
  } catch { /* 还没有全局横幅 */ }
  return null
}

async function readGlobalBanner() {
  if (window.pianxi && window.pianxi.globalBanner) {
    try {
      const fresh = await window.pianxi.globalBanner()
      if (fresh && fresh.path && fresh.url) {
        try { localStorage.setItem("liulang-global-banner", JSON.stringify(fresh)) } catch { /* 先用这一次读到的 */ }
        return fresh
      }
    } catch { /* 改用这台电脑上记下的 */ }
  }
  return readStoredGlobalBanner()
}

function wearGlobalBanner(product, banner) {
  if (!product || !banner || !banner.url) return product
  product.bannerList = [{
    path: banner.path,
    name: banner.name || "横幅",
    url: banner.url,
  }]
  return product
}

async function switchLiveProduct(id) {
  if (lineupSwitching || !liveLineup.length) return false
  if (opened && opened.id === id) return false
  const index = liveLineup.findIndex((item) => item.id === id)
  if (index < 0) return false
  const stage = document.getElementById("stage")
  const gameWasOn = !!(stage && stage.classList.contains("is-game"))
  if (gameWasOn && typeof window.haltLiveGame === "function") window.haltLiveGame()
  lineupSwitching = true
  let product = liveLineup[index]
  try {
    const data = await window.pianxi.openLive(id)
    products = data.products
    product = data.opened
    if (liveLineup.length > 1) {
      const banner = await readGlobalBanner()
      if (banner) wearGlobalBanner(product, banner)
    }
    liveLineup[index] = product
  } catch (error) {
    lineupSwitching = false
    if (gameWasOn && typeof window.syncLiveGame === "function") window.syncLiveGame(true, opened)
    toastError(error, "这款没有换过来。")
    return false
  }
  const slot = document.getElementById("clock-slot")
  const clockStyle = slot && slot.dataset.style
  const clock = document.querySelector("#live-clock")
  const clockHidden = !clock || clock.hidden
  lineupShownId = product.id
  paintLineup()
  haltSpeech()
  window.__stageHandoff = (window.__stageHandoff || 0) + 1
  dropStageCovers()
  const stagePush = startStagePush()
  const film = document.getElementById("film")
  const gameRoam = !!(film && film.dataset.gameRoam === "1")
  if (film) {
    film.dataset.hold = gameRoam ? "1" : ""
    film.dataset.quiet = ""
    applyProductFilmRate(product, film)
    film.muted = true
    film.volume = 0
    film.dataset.landZero = "1"
    window.clearTimeout(film._landZeroTimer)
    film._landZeroTimer = window.setTimeout(() => { film.dataset.landZero = "" }, 1200)
    if (gameRoam) {
      try { film.pause() } catch {}
    }
  }
  closeFilmRateMenu()
  resetLiveLens()
  applySavedLens(product)
  opened = product
  lineupShownId = product.id
  nameNode.textContent = product.name
  metaNode.textContent = lineOf(product)
  videoButton.textContent = product.videoName ? "换片子" : "添加片子"
  clearVideoButton.hidden = !product.videoName
  mountIcons(videoButton)
  if (window.openLiveDesk) window.openLiveDesk(product)
  if (film && film.dataset.gameRoam === "1") {
    film.dataset.hold = "1"
    try { film.pause() } catch {}
  }
  stagePush.play()
  if (slot && clockStyle) slot.dataset.style = clockStyle
  const nextClock = document.querySelector("#live-clock")
  if (nextClock) nextClock.hidden = clockHidden
  if (!clockHidden && typeof showLectureClock === "function") showLectureClock()
  paintBannerPicks(product)
  paintLivePhrases(product)
  if (typeof paintBriefCard === "function") paintBriefCard(product.brief)
  syncCueEmpty()
  if (window.fitLiveDesk) window.fitLiveDesk()
  paintLineup()
  paintPictureList()
  markStageReelCurrent()
  lineupSwitching = false
  openShelfGame(product)
  return true
}

function placeCueLayer() {
  const cue = document.querySelector("#cue")
  const studio = document.body.classList.contains("is-studio") && cue
  const box = studio ? cue.getBoundingClientRect() : null
  document.querySelectorAll(".name-dialog").forEach((dialog) => {
    if (!box || box.width < 80 || box.height < 80) {
      dialog.style.left = ""
      dialog.style.top = ""
      dialog.style.width = ""
      dialog.style.height = ""
      return
    }
    dialog.style.left = `${box.left}px`
    dialog.style.top = `${box.top}px`
    dialog.style.width = `${box.width}px`
    dialog.style.height = `${box.height}px`
  })
  const toast = document.querySelector("#app-toast")
  if (!toast) return
  if (!box || box.width < 80) {
    toast.style.left = ""
    toast.style.top = ""
    toast.style.maxWidth = ""
    return
  }
  toast.style.left = `${box.left + box.width / 2}px`
  toast.style.top = `${box.top + 18}px`
  toast.style.maxWidth = `${Math.min(420, Math.max(160, box.width - 32))}px`
}

window.placeCueLayer = placeCueLayer

function labelLiveDialog(editing) {
  const dialog = document.querySelector("#live-name")
  dialog.querySelector(".live-editor-head strong").textContent = editing ? "编辑商品" : "创建商品"
  dialog.querySelector(".live-editor-body > p").textContent = editing
    ? "改好之后，这一条还留在列表里。"
    : "先写名称和类目。下面的横幅和讲解都按这两项来，写好之后还能改。"
  dialog.querySelector("[data-cancel]").textContent = editing ? "先不改" : "先不创建"
  dialog.querySelector(".name-dialog-actions [type=submit]").textContent = editing ? "保存" : "创建"
}

async function editProduct(id) {
  let data
  try {
    data = await window.pianxi.openLive(id)
  } catch (error) {
    toastError(error, "这个商品没有打开。")
    return
  }
  const product = data.opened
  const dialog = document.querySelector("#live-name")
  const input = dialog.querySelector("#live-name-input")
  const error = dialog.querySelector("#live-name-error")
  input.value = product.name || ""
  dialog.querySelector("#live-category-input").value = product.category || ""
  dialog.querySelector("#live-console-name").value = product.consoleName || ""
  draftBrief = product.brief || ""
  fillSpecs(dialog, product.specs)
  draftVideo = product.videoPath || ""
  showDraftVideo(product.videoPath, product.videoUrl)
  const banners = (product.bannerList || []).map((item) => item.path).filter(Boolean)
  const preview = (product.bannerList || []).find((item) => item.url)
  showDraftBanner(banners, preview ? preview.url : "")
  showDraftClips(clipsOf(product))
  fillDraftRows(dialog.querySelector("#live-draft-intro"), product.intro || [], false)
  fillDraftRows(dialog.querySelector("#live-draft-script"), product.script || [], true)
  const phrases = productPhrases(product)
  draftReplies = phrases.replies.slice()
  draftSteers = phrases.steers.map((item) => ({ ...item }))
  draftTopics = Array.isArray(product.topics) ? product.topics.slice() : []
  error.hidden = true
  labelLiveDialog(true)
  const ok = await askDialog(dialog, {
    focus: input,
    validate() {
      if (input.value.trim()) {
        error.hidden = true
        return true
      }
      error.textContent = "先写上商品名称。"
      error.hidden = false
      input.focus()
      return false
    },
  })
  labelLiveDialog(false)
  if (!ok) return
  try {
    rememberPhrases(id, draftReplies, draftSteers)
    const saved = await window.pianxi.saveLive(id, {
      name: input.value.trim(),
      consoleName: dialog.querySelector("#live-console-name").value.trim(),
      category: dialog.querySelector("#live-category-input").value.trim(),
      brief: draftBrief,
      specs: readSpecs(dialog),
      title: input.value.trim(),
      video: draftVideo,
      banners: draftBanners,
      clips: rememberClips(id, draftClips),
      intro: readRows(dialog.querySelector("#live-draft-intro"), false),
      script: scriptBlocks(dialog),
      replies: draftReplies.slice(),
      steers: draftSteers.map((item) => ({ ...item })),
      topics: draftTopics.slice(),
    })
    products = saved.products
    const edited = products.find((item) => item.id === id) || saved.opened
    if (edited) edited.clipList = draftClips.map((file) => ({ path: file, name: fileName(file), url: framePreview(file) }))
    const lineupIndex = liveLineup.findIndex((item) => item.id === id)
    if (lineupIndex >= 0 && edited) liveLineup[lineupIndex] = edited
    editedId = id
    paintList()
    paintLineup()
  } catch (error) {
    toastError(error, "没有保存。")
  }
}

let stageReelTimer = 0
let stageReelToken = 0
let stageReelKey = ""
let stageReelIndex = 0
let stageReelHeld = false
let stageReelHideToken = 0
const stageReelFrames = new Map()
const stageReelChosen = new Set()

function middleFrame(url) {
  return new Promise((resolve) => {
    const file = String(url || "")
    if (!file) {
      resolve("")
      return
    }
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.style.cssText = "position:fixed;left:-2000px;top:0;width:8px;height:8px;opacity:0;pointer-events:none;"
    document.body.append(video)
    let settled = false
    const finish = (image) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      video.pause()
      video.removeAttribute("src")
      try { video.load() } catch {}
      video.remove()
      resolve(image || "")
    }
    const timer = window.setTimeout(() => finish(""), 8000)
    video.addEventListener("error", () => finish(""))
    video.addEventListener("loadedmetadata", () => {
      const duration = Number(video.duration)
      const at = Number.isFinite(duration) && duration > 0.5 ? duration / 2 : 0
      const draw = () => {
        if (!video.videoWidth || !video.videoHeight) {
          finish("")
          return
        }
        const canvas = document.createElement("canvas")
        const longest = Math.max(video.videoWidth, video.videoHeight)
        const scale = Math.min(1, 640 / longest)
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
        try {
          canvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0, canvas.width, canvas.height)
          finish(canvas.toDataURL("image/jpeg", 0.8))
        } catch {
          finish("")
        }
      }
      if (at <= 0.05) {
        if (video.readyState >= 2) draw()
        else video.addEventListener("loadeddata", draw, { once: true })
        return
      }
      video.addEventListener("seeked", draw, { once: true })
      try { video.currentTime = at } catch { draw() }
    }, { once: true })
    video.src = file
  })
}

function reelFrameKey(id) {
  return `liulang-reel-frame:${id}`
}

function savedReelFrame(id) {
  if (!id) return ""
  try {
    const frame = localStorage.getItem(reelFrameKey(id)) || ""
    return frame.startsWith("data:image/") ? frame : ""
  } catch {
    return ""
  }
}

function rememberReelFrame(id, frame) {
  if (!id || !frame) return
  stageReelChosen.add(id)
  stageReelFrames.set(id, frame)
  try { localStorage.setItem(reelFrameKey(id), frame) } catch { /* 这一次先留在画面上 */ }
}

function restoreReelFrames(lineup) {
  lineup.forEach((item) => {
    const frame = savedReelFrame(item.id)
    if (!frame) return
    stageReelChosen.add(item.id)
    stageReelFrames.set(item.id, frame)
  })
}

function stageReelCard(item) {
  const card = document.createElement("div")
  card.className = "stage-reel-card"
  card.dataset.id = item.id
  const shot = document.createElement("img")
  shot.className = "stage-reel-shot"
  shot.alt = ""
  shot.draggable = false
  const frame = stageReelFrames.get(item.id) || ""
  if (frame) shot.src = frame
  const name = document.createElement("strong")
  name.className = "stage-reel-name"
  const label = document.createElement("span")
  label.textContent = item.name || "未命名"
  name.append(label)
  card.append(shot, name)
  return card
}

function uniqueReelLineup(lineup) {
  const seen = new Set()
  return (lineup || []).filter((item) => {
    if (!item || !item.id || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function ensureStageReelTrack(reel, lineup) {
  const items = uniqueReelLineup(lineup)
  const signature = items.map((item) => item.id).join("|")
  let track = reel.querySelector(".stage-reel-track")
  if (track && track.dataset.key === signature) return track
  track = document.createElement("div")
  track.className = "stage-reel-track"
  track.dataset.key = signature
  const set = document.createElement("div")
  set.className = "stage-reel-set"
  items.forEach((item) => set.append(stageReelCard(item)))
  track.append(set)
  reel.replaceChildren(track)
  void reel.offsetWidth
  const shift = set.offsetWidth
  const view = reel.clientWidth
  if (shift > view + 16) {
    const copy = set.cloneNode(true)
    copy.setAttribute("aria-hidden", "true")
    track.append(copy)
    const seconds = Math.max(18, shift / 70)
    track.style.animation = ""
    track.style.justifyContent = ""
    track.style.width = ""
    track.style.setProperty("--reel-shift", `${shift}px`)
    track.style.setProperty("--reel-duration", `${seconds}s`)
    track.dataset.duration = String(seconds)
  } else {
    track.style.animation = "none"
    track.style.justifyContent = "center"
    track.style.width = "100%"
  }
  return track
}

function syncStageReelFrames(reel) {
  reel.querySelectorAll(".stage-reel-card").forEach((card) => {
    const frame = stageReelFrames.get(card.dataset.id) || ""
    const shot = card.querySelector(".stage-reel-shot")
    if (!shot || !frame || shot.src === frame) return
    shot.src = frame
  })
}

function markStageReelCurrent() {
  const reel = document.getElementById("stage-reel")
  if (!reel) return
  const id = opened && opened.id
  reel.querySelectorAll(".stage-reel-card").forEach((card) => {
    card.classList.toggle("is-current", !!id && card.dataset.id === id)
  })
}

function reelProducts() {
  return uniqueReelLineup(liveLineup)
}

function paintStageReel() {
  const reel = document.getElementById("stage-reel")
  const lineup = reelProducts()
  if (!reel || lineup.length < 2) return
  const track = ensureStageReelTrack(reel, lineup)
  syncStageReelFrames(reel)
  markStageReelCurrent()
  if (motionReduced()) track.style.animation = "none"
}

function keepReelFrame() {
  const film = document.getElementById("film")
  const product = typeof opened !== "undefined" ? opened : null
  if (!film || !product || !product.id || !film.videoWidth || !film.videoHeight) return
  const canvas = document.createElement("canvas")
  const longest = Math.max(film.videoWidth, film.videoHeight)
  const scale = Math.min(1, 640 / longest)
  canvas.width = Math.max(1, Math.round(film.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(film.videoHeight * scale))
  try {
    canvas.getContext("2d", { alpha: false }).drawImage(film, 0, 0, canvas.width, canvas.height)
  } catch {
    return
  }
  rememberReelFrame(product.id, canvas.toDataURL("image/jpeg", 0.82))
  const index = reelProducts().findIndex((item) => item.id === product.id)
  if (index >= 0) stageReelIndex = index
  paintStageReel()
}

function revealGrab(button) {
  if (!button) return
  button.hidden = false
  button.classList.remove("is-leaving")
  if (motionReduced()) return
  button.classList.remove("is-in")
  void button.offsetWidth
  button.classList.add("is-in")
}

function dismissGrab(button) {
  if (!button || button.hidden) return
  if (motionReduced()) {
    button.hidden = true
    button.classList.remove("is-in", "is-leaving")
    return
  }
  button.classList.remove("is-in")
  button.classList.add("is-leaving")
  const hide = () => {
    button.hidden = true
    button.classList.remove("is-leaving")
  }
  button.addEventListener("animationend", hide, { once: true })
  window.setTimeout(() => { if (!button.hidden) hide() }, 400)
}

function reelShown() {
  try { return localStorage.getItem("liulang-reel-show") !== "0" } catch { return true }
}

function rememberReelShown(on) {
  try { localStorage.setItem("liulang-reel-show", on ? "1" : "0") } catch { /* 这一次先按按钮上的状态 */ }
}

function hideStageReel() {
  const reel = document.getElementById("stage-reel")
  if (!reel || reel.hidden || reel.classList.contains("is-leaving")) return
  const token = ++stageReelHideToken
  const finish = () => {
    if (token !== stageReelHideToken || reelShown()) return
    reel.classList.remove("is-in", "is-leaving")
    reel.hidden = true
  }
  if (motionReduced()) {
    finish()
    return
  }
  reel.classList.remove("is-in")
  void reel.offsetWidth
  reel.classList.add("is-leaving")
  reel.addEventListener("animationend", finish, { once: true })
  window.setTimeout(finish, 400)
}

function revealStageReel(reel) {
  stageReelHideToken += 1
  reel.hidden = false
  reel.classList.remove("is-leaving")
  if (motionReduced()) return
  reel.classList.remove("is-in")
  void reel.offsetWidth
  reel.classList.add("is-in")
}

function stopStageReel() {
  stageReelToken += 1
  stageReelKey = ""
  stageReelHeld = false
  window.clearInterval(stageReelTimer)
  stageReelTimer = 0
  const reel = document.getElementById("stage-reel")
  if (!reel) return
  reel.classList.remove("is-in", "is-leaving")
  reel.hidden = true
}

function startStageReel() {
  const reel = document.getElementById("stage-reel")
  if (!reelShown()) {
    if (reel && !reel.hidden) hideStageReel()
    return
  }
  const lineupNow = reelProducts()
  const key = lineupNow.map((item) => item.id).join("|")
  if (lineupNow.length < 2) {
    stopStageReel()
    return
  }
  if (key === stageReelKey) {
    if (reel && reel.hidden) revealStageReel(reel)
    return
  }
  stopStageReel()
  if (!reel) return
  stageReelKey = key
  stageReelIndex = 0
  stageReelHeld = false
  stageReelFrames.clear()
  stageReelChosen.clear()
  const token = stageReelToken
  const lineup = reelProducts()
  restoreReelFrames(lineup)
  stageReelHideToken += 1
  reel.hidden = false
  if (!motionReduced()) {
    reel.classList.remove("is-in")
    void reel.offsetWidth
    reel.classList.add("is-in")
  }
  paintStageReel(0, false)
  const paths = lineup.map((item) => item.videoPath).filter(Boolean)
  const allow = window.pianxi && window.pianxi.allowLiveMedia && paths.length
    ? window.pianxi.allowLiveMedia(paths).catch(() => {})
    : Promise.resolve()
  allow.then(async () => {
    for (const item of lineup) {
      if (token !== stageReelToken || !item.videoUrl) continue
      const image = await middleFrame(item.videoUrl)
      if (token !== stageReelToken || !image || stageReelChosen.has(item.id)) continue
      stageReelFrames.set(item.id, image)
      paintStageReel(0, false)
    }
  })
}

function syncStudioChrome() {
  if (window.pianxi && window.pianxi.setStudioSizeLocked) {
    window.pianxi.setStudioSizeLocked(false).catch(() => {})
  }
}

let packReady = false
let packTicket = 0

function hidePackGate() {
  packTicket += 1
  const gate = document.getElementById("live-pack-gate")
  if (gate) gate.hidden = true
}

function paintPackGate(status) {
  const gate = document.getElementById("live-pack-gate")
  const title = document.getElementById("live-pack-title")
  const copy = document.getElementById("live-pack-copy")
  const install = document.getElementById("live-pack-install")
  const again = document.getElementById("live-pack-again")
  if (!gate || !title || !copy || !install) return
  const extensionName = status.extensionName || "直播中控连接器"
  const reason = status.reason || "随机播放、顺序轮播、预热和讲解，都要经过它跟浏览器里的中控台说话。"
  if (status.checking) {
    title.textContent = "正在确认直播中控连接器"
    copy.textContent = "先看这台电脑有没有 Chrome，以及浏览器里有没有装上直播中控连接器。"
    install.hidden = true
  } else if (!status.chrome) {
    title.textContent = "还没有找到 Chrome"
    copy.textContent = `直播中控连接器要装在 Chrome 里。${reason}先装上 Chrome，再回来。`
    install.hidden = false
    install.textContent = "去安装 Chrome"
  } else if (!status.installed) {
    title.textContent = "Chrome 里还没有直播中控连接器"
    copy.textContent = `${reason}点安装之后，会打开扩展页面。访达停在上一层，并选中这个扩展文件夹。打开右上角的开发者模式，把选中的文件夹拖进页面。`
    install.hidden = false
    install.textContent = "安装扩展"
  } else {
    title.textContent = "直播中控连接器还没打开"
    copy.textContent = `扩展已经在 Chrome 里。打开扩展页面，把「${extensionName}」的开关打开。`
    install.hidden = false
    install.textContent = "打开扩展页面"
  }
  if (again) again.hidden = !!status.checking
  gate.hidden = false
  if (typeof mountIcons === "function") mountIcons(gate)
}

function watchBrowserPack() {
  if (watchBrowserPack.bound) return
  watchBrowserPack.bound = true
  window.addEventListener("focus", () => {
    if (!document.body.classList.contains("is-studio")) return
    ensureBrowserPack(true)
  })
  window.setInterval(() => {
    if (!document.body.classList.contains("is-studio")) return
    ensureBrowserPack(true)
  }, 4000)
}

async function ensureBrowserPack(force) {
  if (!window.pianxi || !window.pianxi.browserPackStatus) return true
  if (packReady && !force) return true
  const ticket = ++packTicket
  const gate = document.getElementById("live-pack-gate")
  const showing = !!(gate && !gate.hidden)
  const pending = window.pianxi.browserPackStatus("live-shelf").catch(() => null)
  const timer = window.setTimeout(() => {
    if (ticket !== packTicket || packReady || showing) return
    paintPackGate({ checking: true, chrome: true, installed: false })
  }, 180)
  const status = await pending
  window.clearTimeout(timer)
  if (ticket !== packTicket) return false
  packReady = !!(status && status.ready)
  if (packReady) {
    const gate = document.getElementById("live-pack-gate")
    if (gate) gate.hidden = true
    return true
  }
  paintPackGate(status || { chrome: false, installed: false })
  return false
}

function showLibrary() {
  hidePackGate()
  if (lineupRoam) stopLineupRoam()
  opened = null
  liveLineup = []
  lineupShownId = ""
  haltSpeech()
  document.body.classList.remove("is-studio")
  library.hidden = false
  studio.hidden = true
  backButton.hidden = true
  if (typeof pauseLiveDesk === "function") pauseLiveDesk()
  stopStageReel()
  placeCueLayer()
  paintList()
  paintLineup()
  syncStudioChrome()
}

function showStudio(product) {
  opened = product
  if (!liveLineup.length) {
    liveLineup = [product]
    lineupShownId = product.id
  } else {
    const index = liveLineup.findIndex((item) => item.id === product.id)
    if (index >= 0) liveLineup[index] = product
  }
  if (!liveLineup.some((item) => item.id === lineupShownId)) lineupShownId = product.id
  haltSpeech()
  document.body.classList.add("is-studio")
  library.hidden = true
  studio.hidden = false
  backButton.hidden = false
  nameNode.textContent = product.name
  metaNode.textContent = lineOf(product)
  videoButton.textContent = product.videoName ? "换片子" : "添加片子"
  clearVideoButton.hidden = !product.videoName
  mountIcons(videoButton)
  paintBannerPicks(product)
  applyProductFilmRate(product)
  openLiveDesk(product)
  paintLivePhrases(product)
  syncCueEmpty()
  requestAnimationFrame(() => {
    fitLiveDesk()
    placeCueLayer()
    resetLiveLens()
    applySavedLens(product)
  })
  restoreCueSpeech()
  paintLineup()
  paintPictureList()
  startStageReel()
  markStageReelCurrent()
  syncStudioChrome()
  ensureBrowserPack(true)
  applyRememberedStage(product)
}

function openDialog(dialog) {
  placeCueLayer()
  dialog.hidden = false
  if (motionReduced()) {
    dialog.classList.add("is-open")
    return
  }
  dialog.classList.remove("is-open")
  void dialog.offsetWidth
  dialog.classList.add("is-open")
}

function closeDialog(dialog) {
  if (!dialog || dialog.hidden) return Promise.resolve()
  if (motionReduced() || !dialog.classList.contains("is-open")) {
    dialog.classList.remove("is-open")
    dialog.hidden = true
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const card = dialog.querySelector(".name-dialog-card")
    let done = false
    function finish(event) {
      if (event && event.target !== card) return
      if (event && event.propertyName !== "transform" && event.propertyName !== "opacity") return
      if (done) return
      done = true
      card.removeEventListener("transitionend", finish)
      dialog.classList.remove("is-open")
      dialog.hidden = true
      resolve()
    }
    card.addEventListener("transitionend", finish)
    dialog.classList.remove("is-open")
    window.setTimeout(() => finish(), 420)
  })
}

function askDialog(dialog, { focus, validate } = {}) {
  openDialog(dialog)
  if (focus) focus.focus()
  return new Promise((resolve) => {
    const form = dialog.querySelector("form")
    const cancel = dialog.querySelector("[data-cancel]")
    let settled = false
    async function finish(value) {
      if (settled) return
      settled = true
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onSubmit(event) {
      event.preventDefault()
      if (validate && validate() === false) return
      finish(true)
    }
    function onCancel() { finish(false) }
    function onBackdrop(event) {
      if (event.target === dialog) onCancel()
    }
    function onKey(event) {
      if (event.key !== "Escape") return
      const blocking = document.querySelector("#live-confirm:not([hidden]), #live-cost:not([hidden]), #live-hours:not([hidden])")
      if (blocking && dialog !== blocking) return
      onCancel()
    }
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

async function askConfirm(title, text, ok) {
  const dialog = document.querySelector("#live-confirm")
  dialog.querySelector("#live-confirm-title").textContent = title
  dialog.querySelector("#live-confirm-text").textContent = text
  dialog.querySelector("#live-confirm-ok").textContent = ok
  return askDialog(dialog)
}

async function confirmClearPicture(action) {
  if (!document.body.classList.contains("is-studio")) return true
  const desk = document.querySelector("#desk")
  const what = desk && desk.classList.contains("is-game") ? "游戏" : "视频"
  return askConfirm("这是直播的画面", `现在是${what}模式，这边还是直播画面。${action}之后，现在的画面会离开。`, action)
}

function menuLeaveLabel(node) {
  if (!node) return "离开"
  if (node.matches("[data-sign-out]")) return "退出"
  if (node.matches(".brand") || node.dataset.page === "home") return "去首页"
  const name = (node.textContent || "").replace(/\s+/g, "").trim()
  return name ? `去${name}` : "离开"
}

function dismissRow(row) {
  const others = [...list.children].filter((node) => node !== row)
  const before = new Map(others.map((node) => [node, node.getBoundingClientRect()]))
  if (motionReduced()) {
    row.remove()
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let done = false
    function finish() {
      if (done) return
      done = true
      row.remove()
      for (const node of others) {
        const prev = before.get(node)
        const next = node.getBoundingClientRect()
        const dy = prev.top - next.top
        if (!dy) continue
        node.style.transition = "none"
        node.style.transform = `translateY(${dy}px)`
      }
      requestAnimationFrame(() => {
        for (const node of others) {
          if (!node.style.transform) continue
          node.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)"
          node.style.transform = ""
          node.addEventListener("transitionend", () => { node.style.transition = "" }, { once: true })
        }
      })
      resolve()
    }
    row.classList.add("is-leaving")
    row.addEventListener("animationend", finish, { once: true })
    window.setTimeout(finish, 400)
  })
}

async function openProduct(id) {
  try {
    const data = await window.pianxi.openLive(id)
    products = data.products
    liveLineup = []
    showStudio(data.opened)
    openShelfGame(data.opened)
  } catch (error) {
    toastError(error, "这个商品没有打开。")
  }
}

async function removeProduct(row, item) {
  const ok = await askConfirm("删掉这个商品", `「${item.name}」的片子、横幅、介绍和讲解都会从直播助手里去掉。电脑上的原文件还在。`, `删掉${item.name}`)
  if (!ok) return
  try {
    const data = await window.pianxi.removeLive(item.id)
    products = data.products
    pickedIds = pickedIds.filter((id) => id !== item.id)
    liveLineup = liveLineup.filter((product) => product.id !== item.id)
    await dismissRow(row)
    paintList()
    paintLineup()
  } catch (error) {
    toastError(error, "没有删掉。")
  }
}

function paintBannerPicks(product) {
  const host = document.querySelector("#live-banner-picks")
  host.replaceChildren()
  const items = product.bannerList || []
  host.hidden = !items.length
  items.forEach((item) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "ghost"
    button.dataset.icon = "trash"
    button.textContent = item.name
    button.addEventListener("click", async () => {
      const ok = await askConfirm("删掉这张横幅", `「${item.name}」会从这款商品的画面上拿掉。电脑上的图片还在。`, "删掉这张横幅")
      if (!ok) return
      try {
        applyOpened(await window.pianxi.dropLiveBanner(opened.id, item.path))
      } catch (error) {
        toastError(error, "横幅没有拿掉。")
      }
    })
    host.append(button)
    mountIcons(button)
  })
}

function applyOpened(data) {
  products = data.products
  if (data.opened) showStudio(data.opened)
  else showLibrary()
}

function phraseRow(value) {
  const row = document.createElement("div")
  row.className = "live-edit-row live-phrase-row"
  const body = document.createElement("input")
  body.value = value || ""
  body.placeholder = "写一条回复里可以直接用的话"
  body.maxLength = 80
  const remove = document.createElement("button")
  remove.type = "button"
  remove.className = "ghost"
  remove.dataset.icon = "trash"
  remove.textContent = "删掉"
  remove.addEventListener("click", async () => {
    if (body.value.trim()) {
      const ok = await askConfirm("删掉这条回复", `「${body.value.trim()}」会从回复短语里去掉。`, "删掉这条回复")
      if (!ok) return
    }
    row.remove()
  })
  row.append(body, remove)
  mountIcons(remove)
  return row
}

function readPhraseRows(host) {
  return [...host.querySelectorAll("input, textarea")].map((field) => field.value.trim()).filter(Boolean)
}

function fillPhraseRows(host, lines) {
  host.replaceChildren()
  for (const line of lines || []) host.append(phraseRow(line))
}

function rememberPhrases(id, replies, steers) {
  const phrases = { replies: replies || [], steers: steers || [] }
  if (!id) {
    window.__pendingPhrases = phrases
    return
  }
  localStorage.setItem(`live-phrases-${id}`, JSON.stringify(phrases))
  window.__pendingPhrases = null
}

function storedPhrases(id) {
  if (window.__pendingPhrases && !id) return window.__pendingPhrases
  try {
    const saved = JSON.parse(localStorage.getItem(`live-phrases-${id}`) || "null")
    if (saved && (Array.isArray(saved.replies) || Array.isArray(saved.steers))) return saved
  } catch {}
  return null
}

function productPhrases(product) {
  const pending = window.__pendingPhrases
  if (pending && product && product.id) {
    rememberPhrases(product.id, pending.replies, pending.steers)
  }
  const stored = storedPhrases(product && product.id)
  const replies = product && Array.isArray(product.replies) && product.replies.length ? product.replies : (stored && stored.replies) || []
  const steers = product && Array.isArray(product.steers) && product.steers.length ? product.steers : (stored && stored.steers) || []
  return { replies, steers }
}

function paintLivePhrases(product) {
  const phrases = productPhrases(product)
  const shipping = "发货我们是连盆带花一起发的，分为内外盆。就像直播间里看到的这个红色的盆和红色的果，目前收到的就是红果子啊"
  if (!phrases.replies.some((line) => String(line).includes("连盆带花"))) phrases.replies.push(shipping)
  window.__productPhrases = phrases
  const host = document.querySelector(".cue-reply-presets")
  if (host) host.hidden = !phrases.replies.length
  if (host && phrases.replies.length) {
    host.replaceChildren(...phrases.replies.map((line) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "cue-reply-preset"
      button.textContent = line
      return button
    }))
  }
  const presets = document.querySelector("#live-steer-presets")
  if (presets) {
    const rows = phrases.steers.filter((item) => item && String(item.t || "").trim())
    presets.replaceChildren(...rows.map((item) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "cue-steer-preset"
      const strong = document.createElement("strong")
      strong.textContent = String(item.k || "").trim() || "调控"
      const span = document.createElement("span")
      span.textContent = String(item.t || "").trim()
      button.append(strong, span)
      return button
    }))
    presets.hidden = !rows.length
  }
  const topics = document.querySelector("#live-steer-topics")
  if (topics) {
    const keep = new Set(["样子", "吉祥寓意", "摆放位置", "好不好用", "使用变化", "发货情况", "尺寸大小", "价格", "产品本身", "典故"])
    for (const button of [...topics.querySelectorAll(".cue-steer-topic")]) {
      if (!keep.has(button.textContent.trim())) button.remove()
    }
  }
}

function fieldRow(values, { keyLabel, textLabel, long, kind }) {
  const row = document.createElement("div")
  row.className = "live-edit-row"
  const key = document.createElement("input")
  key.value = values.key || ""
  key.placeholder = keyLabel
  key.maxLength = 12
  const body = long ? document.createElement("textarea") : document.createElement("input")
  body.value = values.text || ""
  body.placeholder = textLabel
  const remove = document.createElement("button")
  remove.type = "button"
  remove.className = "ghost"
  remove.dataset.icon = "trash"
  remove.textContent = "删掉"
  remove.addEventListener("click", async () => {
    if (key.value.trim() || body.value.trim()) {
      const name = key.value.trim() || (kind === "steer" ? "这条调控" : (long ? "这一段" : "这一条"))
      const ok = await askConfirm(kind === "steer" ? "删掉这条调控" : "删掉这一条", kind === "steer" ? `「${name}」会从调控话术里去掉。` : (long ? `「${name}」会从讲解里去掉。还没点记下之前，也可以先留着。` : `「${name}」会从介绍里去掉。`), kind === "steer" ? "删掉这条调控" : (long ? "删掉这段讲解" : "删掉这条介绍"))
      if (!ok) return
    }
    row.remove()
  })
  row.append(key, body, remove)
  mountIcons(remove)
  return row
}

function readRows(host, long) {
  return [...host.querySelectorAll(".live-edit-row")].map((row) => {
    const [key, body] = row.querySelectorAll("input, textarea")
    return long ? { k: key.value, t: body.value } : { q: key.value, a: body.value }
  })
}

function fileName(file) {
  return String(file || "").split(/[/\\]/).pop()
}

function scriptText(blocks) {
  return (blocks || []).map((block) => {
    const label = String(block.k || "").trim()
    const body = String(block.t || "").trim()
    if (!body) return ""
    return label ? `${label}\n${body}` : body
  }).filter(Boolean).join("\n\n")
}

function scriptFromText(value) {
  return String(value || "").split(/\n{2,}/).map((item) => item.trim()).filter(Boolean).map((chunk, index) => {
    const lines = chunk.split(/\n/)
    const head = lines[0].trim()
    const rest = lines.slice(1).join("\n").trim()
    if (rest && head.length <= 12) return { k: head, t: rest }
    return { k: `第${index + 1}段`, t: chunk }
  }).filter((block) => block.t)
}

function scriptBlocks(dialog) {
  const written = dialog.querySelector("#live-script-input").value.trim()
  if (written) return scriptFromText(written)
  return readRows(dialog.querySelector("#live-draft-script"), true)
}

function fillDraftRows(host, items, long) {
  host.replaceChildren()
  const sample = long
    ? { keyLabel: "开场", textLabel: "写下这一段要讲的话" }
    : { keyLabel: "土壤", textLabel: "写这一条介绍" }
  for (const item of items) {
    host.append(fieldRow({
      key: long ? item.k : item.q,
      text: long ? item.t : item.a,
    }, { ...sample, long, kind: host && host.id === "live-draft-steers" ? "steer" : "" }))
  }
  if (host && host.id === "live-draft-script") {
    const box = document.querySelector("#live-script-input")
    if (box && document.activeElement !== box) box.value = scriptText(items)
  }
}

function draftHasScript() {
  const intro = document.querySelector("#live-draft-intro")
  const script = document.querySelector("#live-draft-script")
  const written = document.querySelector("#live-script-input")
  return [...intro.querySelectorAll("input, textarea"), ...script.querySelectorAll("input, textarea")]
    .some((field) => field.value.trim()) || Boolean(written && written.value.trim())
}

let draftBrief = ""
let draftTopics = []
let draftReplies = []
let draftSteers = []
let draftVideo = ""
let draftBanners = []
let draftClips = []

function draftIdentity() {
  const dialog = document.querySelector("#live-name")
  const name = dialog.querySelector("#live-name-input").value.trim()
  const category = dialog.querySelector("#live-category-input").value.trim()
  const error = dialog.querySelector("#live-name-error")
  if (!name || !category) {
    error.textContent = name ? "先写上这款商品的类目。" : "先写上商品名称。"
    error.hidden = false
    dialog.querySelector(name ? "#live-category-input" : "#live-name-input").focus()
    return null
  }
  error.hidden = true
  return {
    dialog,
    name,
    category,
    brief: draftBrief,
  }
}

function askCost(title, text, actions) {
  const cost = document.querySelector("#live-cost")
  cost.querySelector("#live-cost-title").textContent = title
  cost.querySelector("#live-cost-text").textContent = text
  const cancel = cost.querySelector("[data-cancel]")
  const ok = cost.querySelector("[type=submit]")
  cancel.textContent = (actions && actions.cancel) || "先不写"
  ok.textContent = (actions && actions.ok) || "开始写"
  return askDialog(cost).finally(() => {
    cancel.textContent = "先不写"
    ok.textContent = "开始写"
  })
}

async function holdButton(button, waiting, run) {
  if (!button) return
  button.disabled = true
  WaitFrame.start(button, { expect: 18 })
  try {
    await run()
    await WaitFrame.finish(button)
  } catch (error) {
    WaitFrame.clear(button)
    throw error
  } finally {
    button.disabled = false
    mountIcons(button)
  }
}

function framePreview(file) {
  const abs = String(file || "").trim()
  if (!abs) return ""
  return `pianxi://frame/?path=${encodeURIComponent(abs)}`
}

function showDraftVideo(file, url) {
  const name = document.querySelector("#live-draft-video-name")
  const button = document.querySelector("#live-draft-video")
  const preview = document.querySelector("#live-video-preview")
  if (name) name.textContent = file ? fileName(file) : "还没选"
  if (button) button.classList.toggle("is-picked", Boolean(file))
  if (!preview) return
  const src = url || framePreview(file)
  if (src) {
    preview.hidden = false
    if (preview.src !== src) preview.src = src
    preview.play().catch(() => {})
  } else {
    preview.pause()
    preview.hidden = true
    preview.removeAttribute("src")
    preview.load()
  }
}

function showDraftBanner(files, previewUrl) {
  draftBanners = files
  document.querySelector("#live-draft-banner-name").textContent = files.length ? files.map(fileName).join("、") : "还没选"
  const button = document.querySelector("#live-draft-banner")
  button.classList.toggle("is-picked", files.length > 0)
  button.classList.remove("is-leaving")
  const remove = document.querySelector("#live-draft-banner-remove")
  if (remove) remove.hidden = !files.length
  const preview = document.querySelector("#live-banner-preview")
  const src = previewUrl || framePreview(files[0])
  if (src) {
    preview.hidden = false
    preview.src = src
  } else {
    preview.hidden = true
    preview.removeAttribute("src")
  }
}

function clipStoreKey(id) {
  return `live-clips-${id || "draft"}`
}

function storedClips(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(clipStoreKey(id)) || "[]")
    return Array.isArray(saved) ? saved.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12) : []
  } catch {
    return []
  }
}

function rememberClips(id, files) {
  const list = (files || []).map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12)
  try { localStorage.setItem(clipStoreKey(id), JSON.stringify(list)) } catch {}
  return list
}

const clipVideo = /\.(mp4|mov|m4v)$/i
const clipBlobs = new Map()

function clipStillFile(file) {
  return /\.(png|jpe?g|webp)$/i.test(String(file || ""))
}

function shelfOriginalStill(file) {
  const abs = String(file || "").replace(/\\/g, "/")
  return clipStillFile(abs) && abs.includes("/live-shelf-pics/") && !abs.includes("/showcase/")
}

function addedStillList(product) {
  const materials = product && Array.isArray(product.materialList) ? product.materialList : []
  const picked = materials.filter((item) => item && item.path && clipStillFile(item.path))
  if (picked.length) return picked
  const designs = product && Array.isArray(product.designList) ? product.designList : []
  return designs.filter((item) => item && item.path && clipStillFile(item.path))
}

function replacedShelfStill(product) {
  return addedStillList(product).length > 0
}

function clipMediaFile(file) {
  return clipVideo.test(file) || clipStillFile(file)
}

function rememberClipBlob(file) {
  let abs = ""
  try { abs = window.pianxi.pathForFile(file) } catch { abs = "" }
  abs = String(abs || "").trim()
  if (!abs || !clipStillFile(abs)) return abs
  const previous = clipBlobs.get(abs)
  if (previous) URL.revokeObjectURL(previous)
  clipBlobs.set(abs, URL.createObjectURL(file))
  return abs
}

function clipPreview(file) {
  if (clipBlobs.has(file)) return clipBlobs.get(file)
  return framePreview(file)
}

function clipsOf(product) {
  const listed = product && Array.isArray(product.clipList)
    ? product.clipList.map((item) => item && (item.path || item)).filter(Boolean)
    : []
  const stored = storedClips(product && product.id)
  if (!stored.length) return listed.slice(0, 12)
  const listedSet = new Set(listed)
  const merged = []
  for (const file of stored) {
    if (listedSet.has(file) || clipStillFile(file)) merged.push(file)
  }
  for (const file of listed) {
    if (!merged.includes(file)) merged.push(file)
  }
  return merged.slice(0, 12)
}

function ensureClipAccess(files) {
  const list = (files || []).map((file) => String(file || "").trim()).filter(Boolean)
  if (!list.length || !window.pianxi.allowLiveMedia) return Promise.resolve()
  return window.pianxi.allowLiveMedia(list).catch(() => {})
}

function showDraftClips(files, arrive) {
  const previous = new Set(draftClips)
  draftClips = (files || []).map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12)
  const arriving = arrive ? new Set(draftClips.filter((file) => !previous.has(file))) : null
  const host = document.querySelector("#live-draft-clips")
  if (!host) return
  if (!draftClips.length) {
    host.innerHTML = `<div class="list-empty live-clip-empty"><span class="list-empty-mark" data-icon="film"></span><p>把视频或图片拖到这里，也可以点下面加一段。</p></div>`
    mountIcons(host)
    return
  }
  host.replaceChildren(...draftClips.map((file) => {
    const row = document.createElement("div")
    row.className = "live-clip-row"
    if (arriving && arriving.has(file) && !motionReduced()) row.classList.add("is-arriving")
    if (clipStillFile(file)) {
      const thumb = document.createElement("img")
      thumb.className = "live-clip-thumb"
      thumb.alt = ""
      thumb.dataset.clip = file
      thumb.src = clipPreview(file)
      row.append(thumb)
    }
    const name = document.createElement("span")
    name.textContent = fileName(file)
    const kind = document.createElement("em")
    kind.className = "live-clip-kind"
    kind.textContent = clipStillFile(file) ? "图片" : "视频"
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.dataset.icon = "trash"
    remove.textContent = "删掉"
    remove.addEventListener("click", async () => {
      const ok = await askConfirm("删掉这段素材", `「${fileName(file)}」会从辅助素材里拿掉。电脑上的文件还在。`, "删掉这段素材")
      if (!ok) return
      const drop = () => showDraftClips(draftClips.filter((item) => item !== file))
      if (motionReduced()) {
        drop()
        return
      }
      row.classList.add("is-leaving")
      window.setTimeout(drop, 280)
    })
    row.append(name, kind, remove)
    return row
  }))
  mountIcons(host)
  ensureClipAccess(draftClips).then(() => {
    if (!host.isConnected) return
    host.querySelectorAll("img[data-clip]").forEach((img) => {
      const file = img.dataset.clip
      if (file && !clipBlobs.has(file)) img.src = framePreview(file)
    })
  })
}

function productFilms(product) {
  const films = []
  if (product && product.videoUrl) {
    films.push({
      name: fileName(product.videoPath || product.videoName || "") || "主片子",
      url: product.videoUrl,
      main: true,
    })
  }
  const fresh = replacedShelfStill(product)
  for (const file of clipsOf(product)) {
    const still = clipStillFile(file)
    if (fresh && still && shelfOriginalStill(file)) continue
    const url = still ? clipPreview(file) : framePreview(file)
    if (!url || films.some((item) => item.url === url || item.path === file)) continue
    films.push({ name: fileName(file), url, path: file, main: false, still })
  }
  for (const item of addedStillList(product)) {
    if (!item.url || !item.path) continue
    if (films.some((film) => film.path === item.path || film.url === item.url)) continue
    films.push({ name: item.name || "展示图", url: item.url, path: item.path, main: false, still: true, design: true })
  }
  if (product && product.promoUrl) {
    films.push({
      name: "产品宣传",
      url: product.promoUrl,
      path: product.promoPath || "",
      main: false,
      still: false,
      design: true,
    })
  }
  return films
}

function clipGain(film) {
  if (!film || film.dataset.gain == null || film.dataset.gain === "") return 0.5
  const gain = Number(film.dataset.gain)
  if (!Number.isFinite(gain)) return 0.5
  return Math.min(1, Math.max(0, gain))
}

function filmRateSteps() {
  return [1, 1.5, 2, 2.5, 3]
}

function nearestFilmRate(value) {
  const steps = filmRateSteps()
  const rate = Number(value)
  if (!Number.isFinite(rate)) return 1
  return steps.reduce((best, item) => Math.abs(item - rate) < Math.abs(best - rate) ? item : best, steps[0])
}

function filmRate(film) {
  if (!film || film.dataset.rate == null || film.dataset.rate === "") return 1
  return nearestFilmRate(film.dataset.rate)
}

function rateBook() {
  try { return JSON.parse(localStorage.getItem("liulang-film-rate") || "{}") } catch { return {} }
}

function rememberedFilmRate(product) {
  const saved = Number(product && product.rate)
  if (filmRateSteps().includes(saved)) return saved
  const local = Number(rateBook()[product && product.id])
  if (filmRateSteps().includes(local)) return local
  return 1
}

function orderRateBook() {
  try { return JSON.parse(localStorage.getItem("liulang-order-rate") || "{}") } catch { return {} }
}

function rememberedOrderRate(product) {
  const saved = Number(orderRateBook()[product && product.id])
  if (filmRateSteps().includes(saved)) return saved
  return rememberedFilmRate(product)
}

function rememberOrderRate(product, rate) {
  if (!product || !product.id) return
  const next = nearestFilmRate(rate)
  try {
    const book = orderRateBook()
    book[product.id] = next
    localStorage.setItem("liulang-order-rate", JSON.stringify(book))
  } catch { /* 这一次先留在画面上 */ }
}

function rateForOpenedProduct(product) {
  if (lineupRoam && lineupRoam.mode === "order") return rememberedOrderRate(product)
  return rememberedFilmRate(product)
}

function lensBook() {
  try { return JSON.parse(localStorage.getItem("liulang-live-view") || "{}") } catch { return {} }
}

function viewOf(raw) {
  if (!raw || typeof raw !== "object") return null
  const zoom = Number(raw.zoom)
  const nx = Number(raw.nx)
  const ny = Number(raw.ny)
  if (!Number.isFinite(zoom) || zoom < 1 || zoom > 1.8) return null
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null
  return {
    zoom: Math.round(Math.min(1.8, zoom) * 1000) / 1000,
    nx: Math.round(Math.max(-1, Math.min(1, nx)) * 1000) / 1000,
    ny: Math.round(Math.max(-1, Math.min(1, ny)) * 1000) / 1000,
  }
}

function rememberedLens(product) {
  if (!product || !product.id) return null
  return viewOf(lensBook()[product.id]) || viewOf(product.view)
}

function currentLensView() {
  const lens = window.liveLens || {}
  const zoom = Math.min(1.8, Math.max(1, Number(lens.zoom) || Number(lens.target) || 1))
  const stage = document.getElementById("stage")
  const spanX = stage ? stage.clientWidth * Math.max(0, zoom - 1) / 2 : 0
  const spanY = stage ? stage.clientHeight * Math.max(0, zoom - 1) / 2 : 0
  const nx = spanX > 1 ? lens.x / spanX : 0
  const ny = spanY > 1 ? lens.y / spanY : 0
  return viewOf({ zoom, nx, ny }) || { zoom: 1, nx: 0, ny: 0 }
}

function paintLensKeep() {
  const button = document.querySelector("#live-lens-keep")
  if (!button) return
  const saved = rememberedLens(typeof opened !== "undefined" ? opened : null)
  paintButtonLabel(button, saved ? "已记住这个画面" : "记住这个画面", "pin")
  button.setAttribute("aria-pressed", saved ? "true" : "false")
}

function rememberLens(product, view) {
  if (!product || !product.id || !view) return
  product.view = view
  const found = typeof products !== "undefined" && products.find((item) => item.id === product.id)
  if (found) found.view = view
  const lineup = typeof liveLineup !== "undefined" && liveLineup.find((item) => item.id === product.id)
  if (lineup) lineup.view = view
  try {
    const book = lensBook()
    book[product.id] = view
    localStorage.setItem("liulang-live-view", JSON.stringify(book))
  } catch { /* 这一次先记在商品上 */ }
  if (window.pianxi && window.pianxi.saveLive) window.pianxi.saveLive(product.id, { view }).catch(() => {})
  paintLensKeep()
}

function applySavedLens(product) {
  paintLensKeep()
  const view = rememberedLens(product)
  if (!view) return false
  const lens = window.liveLens || (window.liveLens = { zoom: 1, x: 0, y: 0, auto: false })
  clearTimeout(lens._freshTimer)
  lens.fresh = false
  lens.auto = false
  lens.seat = null
  lens.glide = 0
  lens.snap = true
  lens.hold = { nx: view.nx, ny: view.ny }
  lens.target = view.zoom
  lens.zoom = view.zoom
  lens.placed = view.zoom > 1.001
  const stage = document.getElementById("stage")
  const spanX = stage ? stage.clientWidth * Math.max(0, view.zoom - 1) / 2 : 0
  const spanY = stage ? stage.clientHeight * Math.max(0, view.zoom - 1) / 2 : 0
  lens.x = spanX * view.nx
  lens.y = spanY * view.ny
  if (lens.stick) {
    lens.stick.x = 0
    lens.stick.y = 0
    lens.stick.down = false
  }
  const pad = document.querySelector("#live-lens-stick")
  const knob = document.querySelector("#live-lens-knob")
  if (pad) {
    pad.classList.remove("is-holding")
    pad.classList.toggle("is-locked", view.zoom <= 1.02)
  }
  if (knob) knob.style.transform = "translate(-50%, -50%)"
  if (typeof syncLensRead === "function") syncLensRead(view.zoom)
  if (typeof window.fitLiveFilm === "function") window.fitLiveFilm()
  if (typeof window.nudgeLiveLens === "function") window.nudgeLiveLens()
  return true
}

function keepLiveLens() {
  const product = typeof opened !== "undefined" ? opened : null
  if (!product) return
  rememberLens(product, currentLensView())
}

function bindLensKeep() {
  const keep = document.querySelector("#live-lens-keep")
  if (!keep || keep.dataset.bound === "1") return
  keep.dataset.bound = "1"
  keep.addEventListener("click", () => keepLiveLens())
  paintLensKeep()
}

function rememberFilmRate(product, rate) {
  if (!product || !product.id) return
  const next = nearestFilmRate(rate)
  product.rate = next
  const found = products.find((item) => item.id === product.id)
  if (found) found.rate = next
  try {
    const book = rateBook()
    book[product.id] = next
    localStorage.setItem("liulang-film-rate", JSON.stringify(book))
  } catch { /* 这一次先记在商品上 */ }
  if (window.pianxi && window.pianxi.saveLive) window.pianxi.saveLive(product.id, { rate: next }).catch(() => {})
}

function applyProductFilmRate(product, film) {
  const video = film || document.getElementById("film")
  if (!video || !product) return
  const rate = rateForOpenedProduct(product)
  video.dataset.rate = String(rate)
  if (video._rateUnbind) video._rateUnbind()
  const apply = () => {
    if (!video.isConnected || video.dataset.rate !== String(rate)) return
    const mainUrl = product.videoUrl || ""
    const source = video.dataset.src || ""
    if (mainUrl && source && source !== mainUrl) return
    video.playbackRate = rate
  }
  const events = ["loadedmetadata", "loadeddata", "canplay", "play", "playing"]
  events.forEach((name) => video.addEventListener(name, apply))
  video._rateUnbind = () => events.forEach((name) => video.removeEventListener(name, apply))
  apply()
  setTimeout(apply, 0)
  setTimeout(apply, 350)
  if (typeof syncPictureControls === "function") syncPictureControls()
}

function filmRateText(rate) {
  const shown = nearestFilmRate(rate)
  return `${shown % 1 === 0 ? String(shown) : shown.toFixed(1)} 倍`
}

function applyFilmRate(film, url) {
  if (!film) return
  const mainUrl = typeof opened !== "undefined" && opened && opened.videoUrl
  const source = url || film.dataset.src || ""
  const main = !mainUrl || !source || source === mainUrl
  film.playbackRate = main ? filmRate(film) : 1
}

function applyFilmSound(film, url) {
  const mainUrl = typeof opened !== "undefined" && opened && opened.videoUrl
  const main = !mainUrl || url === mainUrl
  const quiet = !main && (film.dataset.quiet === "1" || clipGain(film) <= 0)
  const gain = clipGain(film)
  film.muted = main || quiet
  film.volume = film.muted ? 0 : gain
  if (film.muted) film.setAttribute("muted", "")
  else film.removeAttribute("muted")
  applyFilmRate(film, url)
}

function closeFilmRateMenu() {
  const menu = document.querySelector("#live-picture-rate-menu")
  if (menu) menu.hidden = true
  document.querySelectorAll(".live-picture-rate-read").forEach((button) => {
    button.setAttribute("aria-expanded", "false")
  })
}

function openFilmRateMenu(anchor) {
  let menu = document.querySelector("#live-picture-rate-menu")
  if (!menu) {
    menu = document.createElement("div")
    menu.id = "live-picture-rate-menu"
    menu.className = "live-picture-rate-menu"
    menu.hidden = true
    menu.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-rate]")
      if (!choice) return
      event.preventDefault()
      event.stopPropagation()
      const video = document.getElementById("film")
      if (!video) return
      video.dataset.rate = choice.dataset.rate
      applyFilmRate(video)
      if (opened) {
        if (lineupRoam && lineupRoam.mode === "order") rememberOrderRate(opened, choice.dataset.rate)
        else rememberFilmRate(opened, choice.dataset.rate)
      }
      syncPictureControls()
      closeFilmRateMenu()
    })
    document.addEventListener("click", (event) => {
      if (event.target.closest("#live-picture-rate-menu") || event.target.closest(".live-picture-rate-read")) return
      closeFilmRateMenu()
    })
    document.body.append(menu)
  }
  if (!menu.hidden) {
    closeFilmRateMenu()
    return
  }
  const current = filmRate(document.getElementById("film"))
  menu.replaceChildren(...filmRateSteps().map((step) => {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.rate = String(step)
    button.textContent = filmRateText(step)
    if (Math.abs(step - current) < 0.05) button.classList.add("is-current")
    return button
  }))
  menu.hidden = false
  anchor.setAttribute("aria-expanded", "true")
  const rect = anchor.getBoundingClientRect()
  const menuRect = menu.getBoundingClientRect()
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuRect.width - 8))
  let top = rect.bottom + 6
  if (top + menuRect.height > window.innerHeight - 8) top = Math.max(8, rect.top - menuRect.height - 6)
  menu.style.left = `${left}px`
  menu.style.top = `${top}px`
}

function placePictureSeek(seek, film) {
  if (!seek || !film) return
  if (document.activeElement !== seek && film.duration) {
    seek.value = String(Math.round((film.currentTime / film.duration) * 1000))
  }
  seek.style.setProperty("--seek", `${Number(seek.value) / 10}%`)
}

function placePictureGain(gain, film) {
  if (!gain || !film) return
  const value = Math.round(clipGain(film) * 100)
  if (document.activeElement !== gain) gain.value = String(value)
  gain.style.setProperty("--gain", `${value}%`)
  const read = gain.parentElement && gain.parentElement.querySelector(".live-picture-gain-read")
  if (read) read.textContent = String(value)
}

function placePictureRate(read, film) {
  if (!read || !film) return
  read.textContent = `速度 ${filmRateText(filmRate(film))}`
}

function syncPictureControls() {
  const film = document.getElementById("film")
  const bar = document.querySelector(".live-picture-pick.is-current .live-picture-controls")
  if (!film || !bar) return
  const play = bar.querySelector(".live-picture-play")
  const mute = bar.querySelector(".live-picture-mute")
  const seek = bar.querySelector(".live-picture-seek")
  const gain = bar.querySelector(".live-picture-gain")
  const rate = bar.querySelector(".live-picture-rate-read")
  if (play) play.textContent = film.paused ? "播放" : "暂停"
  if (mute) mute.textContent = film.dataset.quiet === "1" ? "出声" : "静音"
  placePictureSeek(seek, film)
  placePictureGain(gain, film)
  placePictureRate(rate, film)
  paintRoamPlays()
}

function bindPictureControls() {
  const host = document.querySelector("#live-picture-list")
  const film = document.getElementById("film")
  if (host && host.dataset.controls !== "1") {
    host.dataset.controls = "1"
    host.addEventListener("click", (event) => {
      const rateRead = event.target.closest(".live-picture-rate-read")
      if (rateRead) {
        event.preventDefault()
        event.stopPropagation()
        openFilmRateMenu(rateRead)
        return
      }
      const grab = event.target.closest(".live-picture-grab")
      if (grab) {
        event.preventDefault()
        event.stopPropagation()
        keepReelFrame()
        return
      }
      const play = event.target.closest(".live-picture-play")
      const mute = event.target.closest(".live-picture-mute")
      if (!play && !mute) return
      event.preventDefault()
      event.stopPropagation()
      const video = document.getElementById("film")
      if (!video) return
      if (play) {
        const sibling = play.parentElement && play.parentElement.querySelector(".live-picture-grab")
        const main = play.closest(".is-main")
        if (video.paused) {
          video.dataset.hold = ""
          video.play().catch(() => {})
          if (main) dismissGrab(sibling)
        } else {
          video.dataset.hold = "1"
          video.pause()
          if (main) revealGrab(sibling)
        }
      }
      if (mute) {
        if (video.dataset.quiet === "1") {
          video.dataset.quiet = ""
          if (clipGain(video) <= 0) video.dataset.gain = "0.5"
        } else video.dataset.quiet = "1"
        applyFilmSound(video, video.dataset.src || "")
      }
      syncPictureControls()
    })
    host.addEventListener("input", (event) => {
      const video = document.getElementById("film")
      if (!video) return
      const seek = event.target.closest(".live-picture-seek")
      if (seek && video.duration) {
        video.currentTime = (Number(seek.value) / 1000) * video.duration
        placePictureSeek(seek, video)
        return
      }
      const gain = event.target.closest(".live-picture-gain")
      if (!gain) return
      const level = Math.min(100, Math.max(0, Number(gain.value) || 0))
      video.dataset.gain = String(level / 100)
      video.dataset.quiet = level <= 0 ? "1" : ""
      applyFilmSound(video, video.dataset.src || "")
      placePictureGain(gain, video)
      syncPictureControls()
    })
  }
  if (film && film.dataset.controlBound !== "1") {
    film.dataset.controlBound = "1"
    film.addEventListener("timeupdate", syncPictureControls)
    film.addEventListener("play", syncPictureControls)
    film.addEventListener("pause", syncPictureControls)
  }
}

function paintPictureList() {
  const host = document.querySelector("#live-picture-list")
  if (!host) return
  const listed = productFilms(opened)
  const videos = listed.filter((item) => !item.still)
  const films = videos.filter((item) => item.design).concat(videos.filter((item) => !item.design), listed.filter((item) => item.still))
  const current = document.querySelector("#film")
  const currentSrc = current && (current.dataset.shown || current.dataset.src || current.currentSrc || "")
  ensureClipAccess(films.filter((item) => item.path).map((item) => item.path))
  if (!films.length) {
    host.innerHTML = `<div class="list-empty"><span class="list-empty-mark" data-icon="film"></span><p>还没有辅助画面。</p></div>`
    mountIcons(host)
    return
  }
  const cards = films.filter((item) => !item.still).map((item) => {
    const card = document.createElement("div")
    card.className = `live-picture-pick ${item.main ? "is-main" : "is-clip"}`
    if (currentSrc && currentSrc === item.url) card.classList.add("is-current")
    if (showcaseArrive.has(item.path)) card.classList.add("is-entering")
    const open = document.createElement("button")
    open.type = "button"
    open.className = "live-picture-open is-video"
    const thumb = document.createElement("video")
    thumb.className = "live-picture-thumb"
    thumb.muted = true
    thumb.defaultMuted = true
    thumb.playsInline = true
    thumb.preload = "metadata"
    thumb.tabIndex = -1
    thumb.src = item.url
    thumb.addEventListener("loadeddata", () => {
      try { thumb.currentTime = 0.05 } catch {}
    }, { once: true })
    const showing = currentSrc && currentSrc === item.url
    const copy = document.createElement("span")
    copy.className = "live-picture-copy"
    const kind = document.createElement("span")
    kind.className = "live-picture-kind"
    kind.textContent = item.main ? "主片子" : "宣传片"
    const name = document.createElement("span")
    name.className = "live-picture-name"
    name.textContent = item.name
    copy.append(kind, name)
    open.setAttribute("aria-label", item.name || (item.main ? "主片子" : "宣传片"))
    if (item.main || !showing) open.append(thumb, copy)
    else open.append(thumb)
    open.addEventListener("click", () => swapLiveFilm(item.url, item))
    if (!item.main) {
        const row = document.createElement("div")
        row.className = "live-picture-row"
        row.append(open)
        if (showing) row.dataset.controls = "1"
        card.append(row)
      } else card.append(open)
    if (currentSrc && currentSrc === item.url && !item.still) {
      const bar = document.createElement("div")
      bar.className = "live-picture-controls"
      const seek = document.createElement("input")
      seek.type = "range"
      seek.className = "live-picture-seek"
      seek.min = "0"
      seek.max = "1000"
      seek.step = "1"
      seek.value = current && current.duration ? String(Math.round((current.currentTime / current.duration) * 1000)) : "0"
      seek.setAttribute("aria-label", "播放进度")
      if (item.main) {
        bar.classList.add("is-progress")
        const rateRead = document.createElement("button")
        rateRead.type = "button"
        rateRead.className = "live-picture-rate-read"
        rateRead.setAttribute("aria-haspopup", "menu")
        rateRead.setAttribute("aria-expanded", "false")
        rateRead.textContent = `速度 ${filmRateText(filmRate(current))}`
        const hold = document.createElement("div")
        hold.className = "live-picture-hold"
        const play = document.createElement("button")
        play.type = "button"
        play.className = "live-picture-play"
        play.textContent = current && current.paused ? "播放" : "暂停"
        const grab = document.createElement("button")
        grab.type = "button"
        grab.className = "live-picture-grab"
        grab.textContent = "截这一帧"
        grab.hidden = !(current && current.paused)
        hold.append(play, grab)
        const loops = document.createElement("span")
        loops.className = "live-picture-loops"
        loops.hidden = true
        const rateRow = document.createElement("div")
        rateRow.className = "live-picture-rate-row"
        rateRow.append(rateRead, loops, hold)
        bar.append(seek, rateRow)
      } else {
        const play = document.createElement("button")
        play.type = "button"
        play.className = "live-picture-play"
        play.textContent = current && current.paused ? "播放" : "暂停"
        const mute = document.createElement("button")
        mute.type = "button"
        mute.className = "live-picture-mute"
        mute.textContent = current && current.dataset.quiet === "1" ? "出声" : "静音"
        const gainRow = document.createElement("label")
        gainRow.className = "live-picture-gain-row"
        gainRow.append("声音")
        const gain = document.createElement("input")
        gain.type = "range"
        gain.className = "live-picture-gain"
        gain.min = "0"
        gain.max = "100"
        gain.step = "1"
        gain.value = String(Math.round(clipGain(current) * 100))
        gain.setAttribute("aria-label", "声音大小")
        const gainRead = document.createElement("span")
        gainRead.className = "live-picture-gain-read"
        gainRead.textContent = gain.value
        gainRow.append(gain, gainRead)
        const actions = document.createElement("div")
        actions.className = "live-picture-actions"
        actions.append(play, mute, gainRow)
        bar.append(seek, actions)
      }
      const row = card.querySelector(".live-picture-row")
      if (row) row.append(bar)
      else card.append(bar)
    }
    return card
  })
  const stills = films.filter((item) => item.still)
  if (stills.length) {
    const panel = document.createElement("div")
    panel.className = "live-picture-stills"
    stills.forEach((item) => {
      const open = document.createElement("button")
      open.type = "button"
      open.className = "live-picture-open"
      if (currentSrc && currentSrc === item.url) open.classList.add("is-current")
      if (showcaseArrive.has(item.path) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) open.classList.add("is-entering")
      const thumb = document.createElement("img")
      thumb.className = "live-picture-thumb"
      thumb.alt = ""
      thumb.src = item.url
      thumb.addEventListener("error", () => {
        if (!item.path || thumb.dataset.retried === "1") return
        thumb.dataset.retried = "1"
        ensureClipAccess([item.path]).then(() => {
          const next = item.url.includes("try=") ? item.url : `${item.url}${item.url.includes("?") ? "&" : "?"}try=1`
          thumb.src = next
        })
      })
      open.setAttribute("aria-label", item.name || "图片")
      open.append(thumb)
      open.addEventListener("click", () => swapLiveFilm(item.url, item))
      panel.append(open)
    })
    cards.push(panel)
  }
  host.replaceChildren(...cards)
  bindPictureControls()
  syncPictureControls()
  paintRoamPlays()
}

function ensureStageStill() {
  let still = document.getElementById("film-still")
  if (still) return still
  const film = document.getElementById("film")
  if (!film || !film.parentElement) return null
  still = document.createElement("img")
  still.id = "film-still"
  still.alt = ""
  still.hidden = true
  still.draggable = false
  film.insertAdjacentElement("afterend", still)
  return still
}

function fitStageStill() {
  const still = document.getElementById("film-still")
  const stage = document.getElementById("stage")
  if (!still || still.hidden || !stage) return
  const width = still.naturalWidth
  const height = still.naturalHeight
  if (!width || !height) return
  const dpr = window.devicePixelRatio || 1
  const cssW = width / dpr
  const cssH = height / dpr
  const cover = Math.max(stage.clientWidth / cssW, stage.clientHeight / cssH)
  const lens = window.liveLens || {}
  const zoom = Math.max(1, Number(lens.zoom) || 1)
  const spanX = stage.clientWidth * (zoom - 1) / 2
  const spanY = stage.clientHeight * (zoom - 1) / 2
  const panX = Math.max(-spanX, Math.min(spanX, Number(lens.x) || 0))
  const panY = Math.max(-spanY, Math.min(spanY, Number(lens.y) || 0))
  still.classList.add("is-source")
  still.style.width = `${cssW}px`
  still.style.height = `${cssH}px`
  still.style.transform = `translate(calc(-50% + ${panX}px), calc(-50% + ${panY}px)) scale(${cover * zoom})`
}

function hideStageStill() {
  const still = document.getElementById("film-still")
  const film = document.getElementById("film")
  if (still) {
    still.hidden = true
    still.onload = null
    still.removeAttribute("src")
    still.dataset.src = ""
  }
  if (film) {
    film.style.visibility = ""
    film.dataset.shown = film.dataset.src || ""
  }
}

function showStageStill(url) {
  const film = document.getElementById("film")
  const still = ensureStageStill()
  if (!film || !still || !url) return
  film.dataset.shown = url
  film.dataset.hold = "1"
  film.muted = true
  film.volume = 0
  film.style.visibility = "hidden"
  try { film.pause() } catch {}
  still.hidden = false
  still.onload = () => fitStageStill()
  if (still.dataset.src !== url) {
    still.dataset.src = url
    still.src = url
  } else fitStageStill()
  paintPictureList()
}

window.fitStageStill = fitStageStill
if (window.fitLiveFilm && !window.fitLiveFilm._withStill) {
  const fitFilmNow = window.fitLiveFilm
  const fitBoth = function fitLiveFilm() {
    fitFilmNow()
    fitStageStill()
  }
  fitBoth._withStill = true
  window.fitLiveFilm = fitBoth
}
const stageForStill = document.getElementById("stage")
if (stageForStill && stageForStill.dataset.stillWatch !== "1") {
  stageForStill.dataset.stillWatch = "1"
  new ResizeObserver(() => fitStageStill()).observe(stageForStill)
}

const switchLiveProductBeforeStill = switchLiveProduct
switchLiveProduct = async function switchLiveProduct(id) {
  if (!(opened && opened.id === id)) {
    hideStageStill()
    const film = document.getElementById("film")
    if (film) film.dataset.shown = ""
  }
  const ok = await switchLiveProductBeforeStill(id)
  if (ok !== false && opened && opened.id === id) applyRememberedStage(opened)
  return ok
}

function rememberedStills(product) {
  return addedStillList(product)
}

function applyRememberedStage(product) {
  if (!product) return
  const stills = rememberedStills(product)
  if (stills.length) {
    const file = stills[0].path
    const url = stills[0].url || clipPreview(file)
    void ensureClipAccess(stills.map((item) => item.path)).then(() => {
      if (!opened || opened.id !== product.id) return
      showStageStill(clipPreview(file) || url)
    })
    return
  }
  if (!product.promoUrl) return
  const stage = document.getElementById("stage")
  if (stage && stage.classList.contains("is-game")) return
  void swapLiveFilm(product.promoUrl, {
    name: "产品宣传",
    url: product.promoUrl,
    path: product.promoPath || "",
    main: false,
    still: false,
    design: true,
  })
}

window.applyRememberedStage = applyRememberedStage

async function swapLiveFilm(url, item) {
  const film = document.getElementById("film")
  if (!film || !url) return
  if (item && item.still) {
    const still = document.getElementById("film-still")
    if (film.dataset.shown === url && still && !still.hidden) {
      paintPictureList()
      return
    }
    if (item.path) await ensureClipAccess([item.path])
    slideStageMedia(() => showStageStill(item.path ? clipPreview(item.path) : url))
    return
  }
  const showingStill = !!(document.getElementById("film-still") && !document.getElementById("film-still").hidden)
  hideStageStill()
  if (showingStill) film.dataset.hold = ""
  if (window.pianxi.allowLiveMedia) {
    try {
      const file = new URL(url).searchParams.get("path")
      if (file) await window.pianxi.allowLiveMedia([file])
    } catch {}
  }
  const same = (film.dataset.src || "") === url
  const mainUrl = opened && opened.videoUrl
  const auxiliary = !mainUrl || url !== mainUrl
  if (!same) film.dataset.hold = ""
  film.dataset.quiet = auxiliary ? "1" : ""
  film.dataset.shown = url
  if (same) {
    applyFilmSound(film, url)
    if (film._playLive) film._playLive()
    else film.play().catch(() => {})
    paintPictureList()
    return
  }
  slideStageMedia(() => {
    applyFilmSound(film, url)
    film.dataset.src = url
    if (auxiliary && window.landFilmFromStart) window.landFilmFromStart(film, () => { film.src = url })
    else if (!auxiliary && window.landFilmRandom) window.landFilmRandom(film, () => { film.src = url })
    else {
      film.src = url
      try { film.currentTime = 0 } catch {}
      if (film._playLive) film._playLive()
      else film.play().catch(() => {})
    }
  })
  paintPictureList()
}

function stageDocked(box) {
  return !!(box && box.closest && box.closest("#cue-stage-dock"))
}

function dismissCueBox(box) {
  if (!box || box.hidden || stageDocked(box)) return
  box.classList.remove("is-in", "is-leaving")
  box.hidden = true
}

function openPictureBox() {
  const box = document.querySelector("#live-picture-box")
  if (stageDocked(box)) {
    paintPictureList()
    return
  }
  dismissCueBox(document.querySelector("#live-reply-box"))
  dismissCueBox(document.querySelector("#live-interact-box"))
  dismissCueBox(document.querySelector("#live-grab-box"))
  dismissCueBox(document.querySelector("#live-steer-box"))
  dismissCueBox(document.querySelector("#live-lens-box"))
  if (!box || (!box.hidden && !box.classList.contains("is-leaving"))) return
  paintPictureList()
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closePictureBox() {
  const box = document.querySelector("#live-picture-box")
  if (stageDocked(box)) return
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
  }, { once: true })
}

function briefRows(brief) {
  const lines = String(brief || "").split(/\n|\\n/).map((line) => line.trim().replace(/^[0-9]+[.、)\]]\s*/, "")).filter(Boolean)
  const items = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const at = line.search(/[：:]/)
    if (at <= 0) continue
    const label = line.slice(0, at).trim()
    const value = line.slice(at + 1).trim()
    if (!label || !value) continue
    const next = lines[i + 1] || ""
    const nextAt = next.search(/[：:]/)
    const nextLabel = nextAt > 0 ? next.slice(0, nextAt).trim() : ""
    const nextValue = nextAt > 0 ? next.slice(nextAt + 1).trim() : ""
    if ((label === "关注点" || label === "问题") && (nextLabel === "说明" || nextLabel === "答案" || nextLabel === "回复") && nextValue) {
      items.push({ q: value, a: nextValue })
      i += 1
    } else if (label !== "说明" && label !== "答案" && label !== "回复") {
      items.push({ q: label, a: value })
    }
    if (items.length >= 8) break
  }
  return items
}

function paintBriefCard(brief) {
  const card = document.querySelector("#card")
  const track = card && card.querySelector(".track")
  const items = briefRows(brief)
  if (!track || !items.length) return
  card.classList.add("is-points")
  const title = card.querySelector(".title")
  const name = (typeof opened !== "undefined" && opened && (opened.name || opened.title)) || ""
  if (title) title.textContent = name
  const esc = (value) => String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]))
  const block = items.map((item) => `<div><div class="pill">${esc(item.q)}</div><div class="answer">${esc(item.a)}</div><div class="rule"></div></div>`).join("")
  card.hidden = typeof window.stagePieceOff === "function" && window.stagePieceOff("card")
  track.innerHTML = block + block
  requestAnimationFrame(() => {
    const loop = track.scrollHeight / 2
    track.style.animation = "none"
    void track.offsetWidth
    if (loop > 1) track.style.animation = `care-rise ${loop / 36}s linear infinite`
  })
}

const plantTopics = [
  ["meaning", "卖点寓意", "自己用图什么，送人又图什么"],
  ["place", "使用场景", "家里、办公室、出门，挑实际会用的地方"],
  ["light", "使用环境", "室内、室外，适合什么样的环境"],
  ["water", "使用方法", "怎么用，用错了会怎样"],
  ["climate", "使用条件", "怕冷怕热、潮湿干燥，按实际写"],
  ["care", "好不好用", "新手费不费事"],
  ["growth", "用久了怎样", "用一段时间会怎样，没有的不要编"],
  ["soil", "保养更换", "怎么保养，多久更换配件"],
  ["safe", "使用注意", "尖角、小孩和宠物，没有依据的不要说死"],
]

function readSpecs(dialog) {
  const root = dialog || document.querySelector("#live-name")
  const value = (id) => {
    const field = root.querySelector(id)
    return field ? field.value.trim() : ""
  }
  return {
    look: value("#live-spec-look"),
    size: value("#live-spec-size"),
    height: value("#live-spec-height"),
    ship: value("#live-spec-ship"),
  }
}

function fillSpecs(dialog, specs) {
  const item = specs || {}
  dialog.querySelector("#live-spec-look").value = item.look || ""
  dialog.querySelector("#live-spec-size").value = item.size || ""
  dialog.querySelector("#live-spec-height").value = item.height || ""
  dialog.querySelector("#live-spec-ship").value = item.ship || ""
}

function rememberedTopics(ids, specs) {
  const picked = new Set(ids || [])
  if (specs && specs.look) picked.add("look")
  if (specs && (specs.size || specs.height)) picked.add("size")
  if (specs && specs.ship) picked.add("ship")
  const order = ["look", "size", "meaning", "place", "light", "water", "climate", "care", "growth", "soil", "safe", "ship"]
  return order.filter((id) => picked.has(id))
}

function specsReady(specs) {
  return Boolean(specs && (specs.look || specs.size || specs.height || specs.ship))
}

function paintTopicAll(menu) {
  const picks = [...menu.querySelectorAll("[data-topic]")]
  const every = picks.length > 0 && picks.every((button) => button.getAttribute("aria-pressed") === "true")
  const all = menu.querySelector("[data-topic-all]")
  if (!all) return
  all.setAttribute("aria-pressed", every ? "true" : "false")
  all.textContent = every ? "取消全选" : "全选"
}

function scriptStyleMenu() {
  let menu = document.querySelector("#live-script-styles")
  if (menu) return menu
  const field = document.querySelector("#live-write-script")?.closest(".live-ai-field")
  if (!field) return null
  menu = document.createElement("div")
  menu.id = "live-script-styles"
  menu.className = "live-style-menu"
  menu.hidden = true
  const head = document.createElement("div")
  head.className = "live-topic-head"
  const title = document.createElement("p")
  title.textContent = "勾上要讲的内容"
  const all = document.createElement("button")
  all.type = "button"
  all.dataset.topicAll = "1"
  all.textContent = "全选"
  all.setAttribute("aria-pressed", "false")
  all.addEventListener("click", () => {
    const picks = [...menu.querySelectorAll("[data-topic]")]
    const every = picks.every((button) => button.getAttribute("aria-pressed") === "true")
    picks.forEach((button) => button.setAttribute("aria-pressed", every ? "false" : "true"))
    paintTopicAll(menu)
  })
  head.append(title, all)
  const list = document.createElement("div")
  list.className = "live-topic-list"
  for (const [id, name, note] of plantTopics) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.topic = id
    button.setAttribute("aria-pressed", "false")
    const mark = document.createElement("i")
    const copy = document.createElement("span")
    copy.className = "live-topic-copy"
    const strong = document.createElement("strong")
    strong.textContent = name
    const span = document.createElement("span")
    span.className = "live-topic-note"
    span.textContent = note
    copy.append(strong, span)
    button.append(mark, copy)
    button.addEventListener("click", () => {
      const on = button.getAttribute("aria-pressed") === "true"
      button.setAttribute("aria-pressed", on ? "false" : "true")
      paintTopicAll(menu)
    })
    list.append(button)
  }
  const go = document.createElement("button")
  go.type = "button"
  go.className = "live-topic-go"
  go.textContent = "按勾选的写"
  go.addEventListener("click", () => {
    const ids = [...menu.querySelectorAll("[data-topic]")]
      .filter((button) => button.getAttribute("aria-pressed") === "true")
      .map((button) => button.dataset.topic)
    if (!ids.length && !specsReady(readSpecs())) {
      showToast("先写下外观、尺寸、高度或发货，或勾上要讲的内容。")
      return
    }
    menu.hidden = true
    writeScript(ids)
  })
  menu.append(head, list, go)
  field.append(menu)
  return menu
}

function openScriptStyles() {
  const menu = scriptStyleMenu()
  if (!menu) return
  menu.hidden = !menu.hidden
}

async function writeScript(topicIds) {
  if (!topicIds) {
    openScriptStyles()
    return
  }
  const source = draftIdentity()
  if (!source) return
  const chosen = plantTopics.filter((item) => topicIds.includes(item[0]))
  const specs = readSpecs(source.dialog)
  if (!chosen.length && !specsReady(specs)) {
    showToast("先写下外观、尺寸、高度或发货，或勾上要讲的内容。")
    return
  }
  const button = document.querySelector("#live-write-script")
  const payload = { name: source.name, category: source.category, brief: source.brief, topics: chosen.map((item) => item[0]), specs }
  let estimate
  try {
    estimate = await window.pianxi.estimateLiveScript(payload)
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const replacing = draftHasScript() ? "已经写下的讲解会被换掉。" : ""
  const fixed = [specs.look && "外观", specs.size && "尺寸", specs.height && "高度", specs.ship && "发货"].filter(Boolean)
  const talked = chosen.length === plantTopics.length ? "其余全部方面" : chosen.map((item) => item[1]).join("、")
  const label = [fixed.length ? `${fixed.join("、")}按你写的` : "", talked].filter(Boolean).join("，")
  const ok = await askCost("用 AI 写讲解稿", `按当前语言模型估算，按「${label}」写成一套讲解。根据「${source.category}」和「${source.name}」来写，大约 ${estimate.money}。${replacing}确认后才会调用。`)
  if (!ok) return
  await holdButton(button, "正在写", async () => {
    try {
      const written = await window.pianxi.writeLiveScript(payload)
      draftTopics = rememberedTopics(payload.topics, payload.specs)
      fillDraftRows(source.dialog.querySelector("#live-draft-intro"), written.intro, false)
      fillDraftRows(source.dialog.querySelector("#live-draft-script"), written.script, true)
      const box = source.dialog.querySelector("#live-script-input")
      const lecture = scriptText(written.script)
      if (box && lecture) {
        box.value = lecture
        box.scrollTop = 0
        box.focus()
      }
      mountIcons(source.dialog)
      showToast(lecture ? "讲解写好了。" : "讲解没有写好。")
    } catch (error) {
      toastError(error, "讲解没有写好。")
    }
  })
}

async function writePhrases(kind) {
  const source = draftIdentity()
  if (!source) return
  const replies = kind !== "steers"
  const button = document.querySelector(replies ? "#live-write-replies" : "#live-write-steers")
  const payload = { name: source.name, category: source.category, brief: source.brief, kind: replies ? "replies" : "steers" }
  let estimate
  try {
    estimate = await window.pianxi.estimateLivePhrases(payload)
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const existing = replies
    ? readPhraseRows(source.dialog.querySelector("#live-draft-replies")).length
    : readRows(source.dialog.querySelector("#live-draft-steers"), true).some((item) => item.k || item.t)
  const replacing = existing ? (replies ? "已经写下的回复会被换掉。" : "已经写下的调控会被换掉。") : ""
  const title = replies ? "用 AI 写回复短语" : "用 AI 写调控话术"
  const body = replies
    ? `按当前语言模型估算，根据「${source.category}」和「${source.name}」，写出大家问得最多的问题该怎么回，大约 ${estimate.money}。${replacing}确认后才会调用。`
    : `按当前语言模型估算，根据「${source.category}」和「${source.name}」，按这个类目里最合适的讲法写成调控，大约 ${estimate.money}。${replacing}确认后才会调用。`
  const ok = await askCost(title, body)
  if (!ok) return
  await holdButton(button, "正在写", async () => {
    try {
      const written = await window.pianxi.writeLivePhrases(payload)
      if (replies) fillPhraseRows(source.dialog.querySelector("#live-draft-replies"), written.replies || [])
      else fillDraftRows(source.dialog.querySelector("#live-draft-steers"), written.steers || [], true)
      const host = source.dialog.querySelector(replies ? "#live-draft-replies" : "#live-draft-steers")
      const count = host.querySelectorAll(".live-edit-row, .live-phrase-row").length
      if (!count) throw new Error(replies ? "回复没有写好。" : "调控没有写好。")
      host.scrollIntoView({ block: "nearest" })
      mountIcons(source.dialog)
      showToast(replies ? `写好了 ${count} 条回复，在下面。` : `写好了 ${count} 条调控，在下面。`)
    } catch (error) {
      toastError(error, replies ? "回复没有写好。" : "调控没有写好。")
    }
  })
}

async function designBanner() {
  const source = draftIdentity()
  if (!source) return
  const button = document.querySelector("#live-design-banner")
  let estimate
  try {
    estimate = await window.pianxi.estimateLiveBanner()
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const replacing = draftBanners.length ? "已经选好的横幅会被换掉。" : ""
  const ok = await askCost("设计横幅", `按出图在线价，用「${source.category || "这个类目"}」把「${source.name}」做成专场横幅，大约 ${estimate.money}。${replacing}确认后才会调用。`)
  if (!ok) return
  await holdButton(button, "正在设计", async () => {
    try {
      const made = await window.pianxi.designLiveBanner(source)
      showDraftBanner([made.path], made.url)
    } catch (error) {
      toastError(error, "横幅没有设计好。")
    }
  })
}

for (const button of document.querySelectorAll(".live-import")) {
  button.addEventListener("click", () => importShelfProducts())
}

const packInstall = document.getElementById("live-pack-install")
const packAgain = document.getElementById("live-pack-again")
const packBack = document.getElementById("live-pack-back")
if (packInstall) {
  packInstall.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.browserPackInstall) return
    packInstall.disabled = true
    try {
      const result = await window.pianxi.browserPackInstall("live-shelf")
      if (result && result.reason === "missing-files") showToast("这个应用里没有找到直播中控连接器。")
    } catch (error) {
      toastError(error, "没有打开安装。")
    }
    packInstall.disabled = false
  })
}
if (packAgain) packAgain.addEventListener("click", () => { ensureBrowserPack(true) })
if (packBack) packBack.addEventListener("click", async () => {
  if (document.body.classList.contains("is-studio")) {
    if (!(await confirmClearPicture("返回商品"))) return
    showLibrary()
    return
  }
  hidePackGate()
})
watchBrowserPack()

async function importShelfProducts() {
  if (!(await ensureBrowserPack(true))) return
  const buttons = [...document.querySelectorAll(".live-import")]
  if (buttons.some((button) => button.dataset.busy === "1")) return
  buttons.forEach((button) => {
    button.dataset.busy = "1"
    button.disabled = true
  })
  showToast("正在从百应中控台读取商品。")
  try {
    const data = await window.pianxi.importLiveShelf()
    products = data.products || []
    const ids = (Array.isArray(data.ids) ? data.ids : []).filter((id) => products.some((item) => item.id === id))
    try { localStorage.setItem("liulang-product-order", JSON.stringify(products.map((item) => item.id))) } catch { /* 先按这次读到的顺序显示 */ }
    pickedIds = ids
    lineupArriving = new Set(ids)
    arrivingIds = new Set(Array.isArray(data.createdIds) ? data.createdIds : [])
    freshId = ""
    paintList()
    paintLineup()
    const made = data.created || 0
    const total = data.total || ids.length
    const kept = Math.max(0, total - made)
    const missed = data.missed ? `有 ${data.missed} 张主图没能存下来。` : ""
    const lead = made && kept
      ? `按中控台的顺序建好了 ${made} 款，另外 ${kept} 款原来就在，都勾上了。`
      : made
        ? `按中控台的顺序建好了 ${made} 款，已经勾上。`
        : `这 ${total} 款已经在列表里，按中控台的顺序勾上了。`
    showToast(`${lead}${missed}点确认讲解就进游戏。`)
  } catch (error) {
    toastError(error, "没有从中控台建出来。")
  } finally {
    buttons.forEach((button) => {
      button.dataset.busy = ""
      button.disabled = false
    })
  }
}

for (const button of createButtons) {
  button.addEventListener("click", () => {
    showDraftVideo("", "")
    showDraftBanner([], "")
    showDraftClips([])
    draftVideo = ""
    draftBanners = []
    draftClips = []
  }, true)
  button.addEventListener("click", async () => {
    const dialog = document.querySelector("#live-name")
    const input = dialog.querySelector("#live-name-input")
    const error = dialog.querySelector("#live-name-error")
    labelLiveDialog(false)
    input.value = ""
    dialog.querySelector("#live-console-name").value = ""
    dialog.querySelector("#live-category-input").value = ""
    draftBrief = ""
    fillSpecs(dialog, {})
    showDraftVideo("", "")
    showDraftBanner([], "")
    showDraftClips([])
    dialog.querySelector("#live-draft-script").replaceChildren()
    dialog.querySelector("#live-script-input").value = ""
    draftReplies = []
    draftSteers = []
    draftTopics = []
    window.__pendingPhrases = null
    draftVideo = ""
    draftBanners = []
    error.hidden = true
    const ok = await askDialog(dialog, {
      focus: input,
      validate() {
        if (input.value.trim()) {
          error.hidden = true
          return true
        }
        error.textContent = "先写上商品名称。"
        error.hidden = false
        input.focus()
        return false
      },
    })
    if (!ok) return
    for (const item of createButtons) item.disabled = true
    try {
      rememberPhrases("", draftReplies, draftSteers)
      const data = await window.pianxi.createLive({
        name: input.value.trim(),
        consoleName: dialog.querySelector("#live-console-name").value.trim(),
        category: dialog.querySelector("#live-category-input").value.trim(),
        brief: draftBrief,
        specs: readSpecs(dialog),
        title: input.value.trim(),
        video: draftVideo,
        banners: draftBanners,
        clips: rememberClips("", draftClips),
        intro: readRows(dialog.querySelector("#live-draft-intro"), false),
        script: scriptBlocks(dialog),
        replies: draftReplies.slice(),
        steers: draftSteers.map((item) => ({ ...item })),
        topics: draftTopics.slice(),
      })
      products = data.products
      freshId = data.opened.id
      rememberClips(data.opened.id, draftClips)
      const made = products.find((item) => item.id === data.opened.id)
      if (made) made.clipList = draftClips.map((file) => ({ path: file, name: fileName(file), url: framePreview(file) }))
      paintList()
      paintLineup()
    } catch (error) {
      toastError(error, "没有创建。")
    } finally {
      for (const item of createButtons) item.disabled = false
    }
  })
}

document.querySelector("#live-draft-video").addEventListener("click", async () => {
  try {
    const file = await window.pianxi.chooseLiveVideo()
    if (!file) return
    draftVideo = file
    showDraftVideo(file)
  } catch (error) {
    toastError(error, "片子没有选上。")
  }
})

const liveNameDialog = document.querySelector("#live-name")
if (liveNameDialog) {
  new MutationObserver(() => {
    const preview = document.querySelector("#live-video-preview")
    if (!preview) return
    if (liveNameDialog.hidden) preview.pause()
    else if (!preview.hidden) preview.play().catch(() => {})
  }).observe(liveNameDialog, { attributes: true, attributeFilter: ["hidden"] })
}

document.querySelector("#live-draft-banner").addEventListener("click", async () => {
  try {
    const files = await window.pianxi.chooseLiveBanners()
    if (!files || !files.length) return
    showDraftBanner(files, "")
  } catch (error) {
    toastError(error, "横幅没有选上。")
  }
})

document.querySelector("#live-draft-banner-remove").addEventListener("click", async () => {
  if (!draftBanners.length) return
  const name = draftBanners.map(fileName).join("、")
  const ok = await askConfirm("删掉这张横幅", `「${name}」会从这款商品里拿掉。电脑上的图片还在。`, "删掉这张横幅")
  if (!ok) return
  const button = document.querySelector("#live-draft-banner")
  const drop = () => showDraftBanner([], "")
  if (motionReduced()) {
    drop()
    return
  }
  button.classList.add("is-leaving")
  window.setTimeout(drop, 280)
})

function droppedClipPaths(transfer) {
  return [...(transfer && transfer.files || [])].map((file) => {
    try { return window.pianxi.pathForFile(file) } catch { return "" }
  }).map((file) => String(file || "").trim()).filter(Boolean)
}

function clipDrag(event) {
  return [...(event.dataTransfer && event.dataTransfer.types || [])].includes("Files")
}

async function addDraftClips(paths) {
  const incoming = (paths || []).map((file) => String(file || "").trim()).filter(Boolean)
  if (!incoming.length) {
    showToast("没有放进素材。")
    return
  }
  const picked = []
  let skipped = 0
  for (const file of incoming) {
    const abs = String(file || "").trim()
    if (!abs) continue
    if (!clipMediaFile(abs)) {
      skipped += 1
      continue
    }
    if (draftClips.includes(abs) || picked.includes(abs)) continue
    picked.push(abs)
  }
  if (!picked.length) {
    showToast(skipped ? "这里只收 mp4、mov、m4v 和 png、jpg、webp。" : "这些已经在里面了。")
    return
  }
  const room = 12 - draftClips.length
  if (room <= 0) {
    showToast("辅助素材最多 12 段。")
    return
  }
  let taken = picked.slice(0, room)
  if (window.pianxi.allowLiveMedia) {
    try {
      const allowed = await window.pianxi.allowLiveMedia(taken)
      if (Array.isArray(allowed) && allowed.length) {
        const kept = new Set(allowed)
        taken = taken.filter((file) => kept.has(file) || clipStillFile(file))
      }
    } catch {}
  }
  taken = taken.filter((file) => !draftClips.includes(file))
  if (!taken.length) {
    showToast("这些素材没有放进去。")
    return
  }
  showDraftClips(draftClips.concat(taken), true)
  if (picked.length > taken.length) showToast("辅助素材最多 12 段，多出来的没放进去。")
  else if (skipped) showToast("不是视频或图片的已经跳过。")
}

function bindClipDrop() {
  const zone = document.querySelector("#live-draft-clip-zone")
  if (!zone || zone.dataset.clipDrop) return
  zone.dataset.clipDrop = "1"
  let depth = 0
  zone.addEventListener("dragenter", (event) => {
    if (!clipDrag(event)) return
    event.preventDefault()
    depth += 1
    zone.classList.add("is-drop")
  })
  zone.addEventListener("dragover", (event) => {
    if (!clipDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
  })
  zone.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1)
    if (!depth) zone.classList.remove("is-drop")
  })
  zone.addEventListener("drop", (event) => {
    if (!clipDrag(event)) return
    ;[...(event.dataTransfer && event.dataTransfer.files || [])].forEach((file) => rememberClipBlob(file))
    event.preventDefault()
    event.stopPropagation()
    depth = 0
    zone.classList.remove("is-drop")
    addDraftClips(droppedClipPaths(event.dataTransfer))
  })
  const dialog = document.querySelector("#live-name")
  if (dialog && !dialog.dataset.clipDrag) {
    dialog.dataset.clipDrag = "1"
    dialog.addEventListener("dragover", (event) => {
      if (clipDrag(event)) event.preventDefault()
    })
    dialog.addEventListener("drop", (event) => {
      if (clipDrag(event)) event.preventDefault()
    })
  }
}

document.querySelector("#live-draft-clip-add").addEventListener("click", () => {
  if (draftClips.length >= 12) {
    showToast("辅助素材最多 12 段。")
    return
  }
  const input = document.createElement("input")
  input.type = "file"
  input.multiple = true
  input.accept = ".mp4,.mov,.m4v,.png,.jpg,.jpeg,.webp,video/mp4,video/quicktime,image/png,image/jpeg,image/webp"
  input.addEventListener("change", async () => {
    const files = [...input.files || []]
    const paths = files.map((file) => rememberClipBlob(file)).filter(Boolean)
    try {
      await addDraftClips(paths)
    } catch (error) {
      toastError(error, "素材没有选上。")
    }
  })
  input.click()
})

bindClipDrop()

document.querySelector("#live-draft-script").addEventListener("input", () => {
  const box = document.querySelector("#live-script-input")
  if (!box || document.activeElement === box) return
  box.value = scriptText(readRows(document.querySelector("#live-draft-script"), true))
})

document.querySelector("#live-write-script").addEventListener("click", () => { openScriptStyles() })
document.addEventListener("click", (event) => {
  const menu = document.querySelector("#live-script-styles")
  if (!menu || menu.hidden) return
  if (event.target.closest("#live-script-styles") || event.target.closest("#live-write-script")) return
  menu.hidden = true
})
backButton.addEventListener("click", async () => {
  if (!(await confirmClearPicture("返回商品"))) return
  showLibrary()
})

const SHELF_ACTIONS = [
  ["warm", "预热"],
]

let shelfCloseTimer = 0
let shelfToken = 0

function shelfToast(result) {
  const label = { warm: "预热", explain: "讲解", interact: "互动" }[result && result.action] || "这个操作"
  if (result && result.reason === "need-name") return "先写上中控台的完整标题，或贴上悬停出来的商品 ID。"
  if (result && result.action === "sort") {
    if (result.reason === "need-index") return "先写上要排到第几位。"
    if (result.reason === "range") return result.hint || "这个序号不在能排的范围里。"
    if (result.reason === "missing") return "中控台里没找到这款。"
    if (result.reason === "no-sort") return "这款现在不能改排序。"
    if (result.same) return "本来就是这个位置。"
    if (result.confirmed) return "排序已经改好。"
    if (result.ok && result.reached) return ""
    return "浏览器里的中控台还没连上。"
  }
  if (result && result.action === "stock") {
    if (result.reason === "need-qty") return "先写上要改的数量。"
    if (result.reason === "missing") return "中控台里没找到这款。"
    if (result.reason === "no-button") return "这款现在没有库存管理。"
    if (result.reason === "no-stock") return "这个抽屉里还没有可改的库存。"
    if (result.confirmed) return "库存已经改好。"
    if (result.filled && result.reason === "confirm") return "数量已经填进去，抽屉里的确定还没点上。"
    if (result.reason === "need-name") return "先写上中控台的完整标题，或贴上悬停出来的商品 ID。"
    return "浏览器里的中控台还没连上。"
  }
  if (result && result.action === "interact") {
    if (result.reason === "need-text") return "这一句还没写好。"
    if (result.reason === "no-input") return "中控台的直播互动里还没有输入框。先开播，再发。"
    if (result.reason === "no-button") return "话已经填进直播互动，发布还没点上。"
    if (result.acted) return "已经发到中控台的直播互动。"
    return "浏览器里的中控台还没连上。"
  }
  if (result && (result.skipped || result.already)) return ""
  if (result && result.acted && result.cancel && result.reason === "confirm") return "取消讲解已经点到，确认窗口还没点上。"
  if (result && result.acted && result.cancel) return "已经在中控台取消讲解。"
  if (result && result.acted && result.reason === "confirm") return `${label}已经点到，确认窗口还没点上。`
  if (result && result.acted) return `已经在中控台点了${label}。`
  if (result && result.reason === "missing") return "中控台里没找到这款。"
  if (result && result.reason === "no-button") return "这款现在没有这个按钮。"
  if (result && result.reason === "no-tab") return "先在 Chrome 里打开直播中控台。"
  if (result && result.reached) return "浏览器已经收到。"
  return "浏览器里的中控台还没连上。"
}

function shelfMenuHeld() {
  const menu = document.getElementById("live-shelf-menu")
  return !!(menu && menu.contains(document.activeElement))
}

function restoreShelfSort() {
  const menu = document.getElementById("live-shelf-menu")
  const input = menu && menu.querySelector("[data-shelf='sort']")
  if (!input || input.dataset.dirty !== "1" || input.dataset.done === "1" || input.dataset.pending === "1") return
  const origin = input.dataset.origin || ""
  if (!/^\d+$/.test(origin)) return
  input.dataset.done = "1"
  const name = (menu.dataset.name || "").trim()
  if (name.length < 2 || !window.pianxi) return
  const payload = { action: "sort", id: menu.dataset.id || "", name, index: origin, commit: false }
  const request = window.pianxi.liveShelf
    ? window.pianxi.liveShelf(payload)
    : window.pianxi.saveLive && window.pianxi.saveLive("__live_shelf__", payload)
  if (request && request.catch) request.catch(() => {})
}

function closeShelfMenu(force) {
  restoreShelfSort()
  const menu = document.getElementById("live-shelf-menu")
  if (!menu || menu.hidden) return
  if (!force && shelfMenuHeld()) return
  const token = shelfToken + 1
  shelfToken = token
  if (motionReduced()) {
    menu.hidden = true
    menu.classList.remove("is-leaving")
    return
  }
  menu.classList.add("is-leaving")
  const hide = () => {
    if (token !== shelfToken) return
    menu.hidden = true
    menu.classList.remove("is-leaving")
  }
  menu.addEventListener("animationend", hide, { once: true })
  window.setTimeout(hide, 280)
}

function closeShelfIfStale() {
  const menu = document.getElementById("live-shelf-menu")
  if (!menu || menu.hidden) return
  const id = menu.dataset.id || ""
  const pick = id && document.querySelector(`#live-lineup-picks .live-lineup-pick[data-id="${CSS.escape(id)}"]`)
  if (!pick || !document.body.classList.contains("is-studio")) {
    closeShelfMenu()
    return
  }
  menu.dataset.name = (pick.dataset.console || "").trim()
  placeShelfMenu(menu, pick)
}

function fitLineupNames(row) {
  if (!row) return
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  row.querySelectorAll(".live-lineup-name").forEach((host) => {
    const track = host.querySelector(".live-lineup-name-track")
    const label = track && track.querySelector("span:not([data-marquee-copy])")
    if (!track || !label) return
    const room = host.clientWidth
    const capped = track.style.maxWidth
    track.style.maxWidth = "none"
    const textWidth = label.offsetWidth
    track.style.maxWidth = capped
    const overflow = room > 2 && textWidth > room + 1
    if (!overflow || reduced) {
      track.querySelectorAll("[data-marquee-copy]").forEach((node) => node.remove())
      host.classList.remove("is-marquee")
      delete host.dataset.shift
      return
    }
    const shift = textWidth + 32
    if (host.dataset.shift === String(shift) && track.querySelector("[data-marquee-copy]")) return
    track.querySelectorAll("[data-marquee-copy]").forEach((node) => node.remove())
    const copy = label.cloneNode(true)
    copy.dataset.marqueeCopy = "1"
    copy.setAttribute("aria-hidden", "true")
    track.append(copy)
    host.dataset.shift = String(shift)
    track.style.setProperty("--marquee-shift", `${shift}px`)
    track.style.setProperty("--marquee-time", `${Math.max(shift / 28, 5)}s`)
    host.classList.add("is-marquee")
  })
}

function watchLineupNames() {
  const row = document.querySelector("#live-lineup-picks")
  if (!row || row.dataset.marquee === "1") return
  row.dataset.marquee = "1"
  const observer = new ResizeObserver(() => fitLineupNames(row))
  observer.observe(row)
  window.addEventListener("resize", () => fitLineupNames(row))
}

function placeShelfMenu(menu, pick) {
  const box = pick.getBoundingClientRect()
  const rect = menu.getBoundingClientRect()
  const popped = document.body.classList.contains("is-stage-out")
  const stage = popped ? null : document.querySelector("#stage")
  const stageHere = stage && stage.ownerDocument === document ? stage : null
  const cue = document.querySelector("#cue")
  const cueHere = cue && cue.ownerDocument === document ? cue : null
  const stageRight = stageHere ? stageHere.getBoundingClientRect().right : 0
  const cueLeft = cueHere ? cueHere.getBoundingClientRect().left : 0
  const floor = Math.max(stageRight, cueLeft, 12)
  const gap = 8
  const edge = 22
  let left = box.left + (box.width - rect.width) / 2
  const maxLeft = Math.max(floor, window.innerWidth - rect.width - 12)
  left = Math.min(maxLeft, Math.max(floor, left))
  const center = box.left + box.width / 2
  if (center < left + edge) left = Math.max(floor, center - edge)
  if (center > left + rect.width - edge) left = Math.min(maxLeft, center - rect.width + edge)
  const below = box.top - rect.height - gap < 8
  const top = below ? box.bottom + gap : box.top - rect.height - gap
  const arrow = Math.max(edge, Math.min(Math.max(edge, rect.width - edge), center - left))
  menu.classList.toggle("is-below", below)
  menu.style.setProperty("--shelf-arrow", `${arrow}px`)
  menu.style.left = `${Math.round(left)}px`
  menu.style.top = `${Math.round(top)}px`
}

function repositionShelfMenu() {
  const menu = document.getElementById("live-shelf-menu")
  if (!menu || menu.hidden) return
  const id = menu.dataset.id || ""
  const pick = id && document.querySelector(`#live-lineup-picks .live-lineup-pick[data-id="${CSS.escape(id)}"]`)
  if (!pick) return
  placeShelfMenu(menu, pick)
}

function openShelfMenu(pick) {
  if (!pick || !document.body.classList.contains("is-studio") || !pick.classList.contains("live-lineup-pick")) return
  let menu = document.getElementById("live-shelf-menu")
  if (!menu) {
    menu = document.createElement("div")
    menu.id = "live-shelf-menu"
    menu.className = "live-shelf-menu"
    menu.hidden = true
    document.body.append(menu)
    menu.addEventListener("pointerenter", () => window.clearTimeout(shelfCloseTimer))
    menu.addEventListener("pointerleave", (event) => {
      const next = event.relatedTarget
      if (shelfMenuHeld()) return
      if (next && next.closest && next.closest(".live-lineup-pick")) return
      window.clearTimeout(shelfCloseTimer)
      shelfCloseTimer = window.setTimeout(closeShelfMenu, 160)
    })
  }
  const same = !menu.hidden && menu.dataset.id === pick.dataset.id
  menu.dataset.id = pick.dataset.id || ""
  menu.dataset.name = (pick.dataset.console || "").trim()
  if (!same) {
    shelfToken += 1
    menu.classList.remove("is-leaving")
    const warm = document.createElement("button")
    warm.type = "button"
    warm.dataset.action = "warm"
    warm.dataset.icon = "flame"
    warm.textContent = "预热"
    warm.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      sendShelf(menu, "warm")
    })
    const explain = document.createElement("button")
    explain.type = "button"
    explain.dataset.action = "explain"
    explain.dataset.icon = "mic"
    explain.textContent = "讲解"
    explain.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      sendShelf(menu, "explain")
    })
    const actions = document.createElement("div")
    actions.className = "live-shelf-actions"
    actions.append(warm, explain)
    if (typeof mountIcons === "function") mountIcons(actions)
    const sort = document.createElement("div")
    sort.className = "live-shelf-stock"
    const sortText = document.createElement("span")
    sortText.textContent = "排序"
    const sortInput = document.createElement("input")
    sortInput.type = "text"
    sortInput.maxLength = 4
    sortInput.placeholder = ""
    sortInput.dataset.shelf = "sort"
    sortInput.setAttribute("aria-label", "排序")
    sortInput.autocomplete = "off"
    sortInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return
      event.preventDefault()
      pushShelfSort(menu, true)
    })
    sortInput.addEventListener("input", () => {
      sortInput.dataset.edited = "1"
      sortInput.dataset.dirty = "1"
      sortInput.dataset.done = ""
      pushShelfSort(menu, false)
    })
    sortInput.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (shelfMenuHeld() || menu.matches(":hover")) return
        closeShelfMenu()
      }, 160)
    })
    const sortConfirm = document.createElement("button")
    sortConfirm.type = "button"
    sortConfirm.dataset.action = "sort"
    sortConfirm.textContent = "确认"
    sortConfirm.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      pushShelfSort(menu, true)
    })
    sort.append(sortText, sortInput, sortConfirm)
    const stock = document.createElement("div")
    stock.className = "live-shelf-stock"
    const stockText = document.createElement("span")
    stockText.textContent = "库存"
    const stockInput = document.createElement("input")
    stockInput.type = "text"
    stockInput.maxLength = 16
    stockInput.placeholder = ""
    stockInput.dataset.shelf = "stock"
    stockInput.setAttribute("aria-label", "库存数量")
    stockInput.autocomplete = "off"
    stockInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return
      event.preventDefault()
      pushShelfStock(menu, true)
    })
    stockInput.addEventListener("input", () => {
      stockInput.dataset.edited = "1"
      pushShelfStock(menu, false)
    })
    stockInput.addEventListener("blur", () => {
      window.setTimeout(() => {
        if (shelfMenuHeld() || menu.matches(":hover")) return
        closeShelfMenu()
      }, 160)
    })
    const confirm = document.createElement("button")
    confirm.type = "button"
    confirm.dataset.action = "stock"
    confirm.textContent = "确认"
    confirm.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      pushShelfStock(menu, true)
    })
    stock.append(stockText, stockInput, confirm)
    menu.replaceChildren(actions, sort, stock)
  }
  menu.hidden = false
  placeShelfMenu(menu, pick)
  fillShelfStock(menu)
}

let shelfStockToken = 0
let shelfStockFlight = null
let shelfStockPending = null
let shelfReadToken = 0

function setShelfExplain(menu, explaining) {
  const button = menu && menu.querySelector("[data-action='explain']")
  if (!button) return
  const label = explaining ? "取消讲解" : "讲解"
  const icon = explaining ? "stop" : "mic"
  if (button.dataset.icon === icon && button.textContent.trim() === label && button.querySelector(".icon")) return
  button.dataset.icon = icon
  button.textContent = label
  button.querySelectorAll(".icon").forEach((node) => node.remove())
  button.classList.remove("with-icon")
  if (typeof mountIcons === "function") mountIcons(button)
}

function fillShelfStock(menu) {
  if (!packReady) return
  const input = menu && menu.querySelector("[data-shelf='stock']")
  const sortInput = menu && menu.querySelector("[data-shelf='sort']")
  const stockBusy = !input || input.dataset.edited === "1" || document.activeElement === input
  const sortBusy = !sortInput || sortInput.dataset.edited === "1" || document.activeElement === sortInput
  if (stockBusy && sortBusy) return
  const name = (menu.dataset.name || "").trim()
  if (name.length < 2 || !window.pianxi) return
  const id = menu.dataset.id || ""
  const token = ++shelfReadToken
  const payload = { action: "read", id, name }
  const request = window.pianxi.liveShelf
    ? window.pianxi.liveShelf(payload)
    : window.pianxi.saveLive && window.pianxi.saveLive("__live_shelf__", payload)
  if (!request) return
  request.then((result) => {
    if (token !== shelfReadToken || menu.dataset.id !== id || !result) return
    setShelfExplain(menu, !!result.explaining)
    const gotQty = !!(input && input.dataset.edited !== "1" && document.activeElement !== input && result.qty != null && String(result.qty) !== "")
    const gotIndex = !!(sortInput && sortInput.dataset.edited !== "1" && document.activeElement !== sortInput && result.index != null && String(result.index) !== "")
    if (gotQty) input.value = String(result.qty)
    if (gotIndex) {
      sortInput.value = String(result.index)
      sortInput.dataset.origin = String(result.index)
    }
    if (!gotQty && !gotIndex && !result.explaining && !result.ok && !result.reached) {
      const text = shelfToast(result)
      if (text) showToast(text)
    }
  }).catch(() => {})
}

let shelfSortToken = 0
let shelfSortFlight = null
let shelfSortPending = null

function pushShelfSort(menu, commit) {
  if (!menu) return
  const input = menu.querySelector("[data-shelf='sort']")
  if (!input) return
  const index = String(input.value || "").replace(/\D/g, "").slice(0, 4)
  if (commit && !index) {
    showToast("先写上要排到第几位。")
    return
  }
  if (!(menu.dataset.name || "").trim()) {
    if (commit) showToast("先写上中控台的完整标题，或贴上悬停出来的商品 ID。")
    return
  }
  const token = ++shelfSortToken
  shelfSortPending = { token, index, commit: !!commit }
  if (commit) input.dataset.pending = "1"
  if (shelfSortFlight) return
  shelfSortFlight = (async () => {
    while (shelfSortPending) {
      const job = shelfSortPending
      shelfSortPending = null
      const payload = { action: "sort", id: menu.dataset.id || "", name: menu.dataset.name || "", index: job.index, commit: job.commit }
      let result = null
      try {
        if (window.pianxi && window.pianxi.liveShelf) result = await window.pianxi.liveShelf(payload)
        else if (window.pianxi && window.pianxi.saveLive) result = await window.pianxi.saveLive("__live_shelf__", payload)
      } catch (error) {
        if (job.commit) {
          input.dataset.pending = ""
          toastError(error, "没有送到浏览器。")
        }
        continue
      }
      if (job.commit) input.dataset.pending = ""
      if (job.token !== shelfSortToken && !job.commit) continue
      if (!job.commit && result && result.ok) continue
      const text = shelfToast(result)
      if (text) showToast(text)
      if (job.commit && result && (result.confirmed || result.same)) {
        input.dataset.done = "1"
        input.blur()
        closeShelfMenu(true)
      }
    }
    shelfSortFlight = null
  })()
}

function parseShelfStock(text) {
  const raw = String(text || "").trim()
  if (/^\d+$/.test(raw)) return { qty: raw.slice(0, 7) }
  if (!raw.startsWith("库存")) return null
  const qty = (raw.slice(2).match(/\d+/) || [""])[0].slice(0, 7)
  return { qty }
}

function pushShelfStock(menu, commit) {
  if (!menu) return
  const input = menu.querySelector("[data-shelf='stock']")
  const parsed = parseShelfStock(input && input.value)
  if (!parsed) {
    if (commit) showToast("先写上要改的数量。")
    return
  }
  if (!parsed.qty) {
    if (commit) showToast("先写上要改的数量。")
    return
  }
  if (!(menu.dataset.name || "").trim()) {
    showToast("先写上中控台的完整标题，或贴上悬停出来的商品 ID。")
    return
  }
  const token = ++shelfStockToken
  shelfStockPending = { token, qty: parsed.qty, commit: !!commit }
  if (shelfStockFlight) return
  shelfStockFlight = (async () => {
    while (shelfStockPending) {
      const job = shelfStockPending
      shelfStockPending = null
      const payload = { action: "stock", id: menu.dataset.id || "", name: menu.dataset.name || "", qty: job.qty, commit: job.commit }
      let result = null
      try {
        if (window.pianxi && window.pianxi.liveShelf) result = await window.pianxi.liveShelf(payload)
        else if (window.pianxi && window.pianxi.saveLive) result = await window.pianxi.saveLive("__live_shelf__", payload)
      } catch (error) {
        if (job.commit) toastError(error, "没有送到浏览器。")
        continue
      }
      if (job.token !== shelfStockToken && !job.commit) continue
      if (!job.commit && result && result.filled) continue
      const text = shelfToast(result)
      if (text) showToast(text)
      if (job.commit && result && result.confirmed) {
        const field = menu.querySelector("[data-shelf='stock']")
        if (field) field.blur()
        closeShelfMenu(true)
      }
    }
    shelfStockFlight = null
  })()
}

async function sendShelf(menu, action) {
  if (!(await ensureBrowserPack())) return
  if (!menu || menu.dataset.busy === "1") return
  if (!(menu.dataset.name || "").trim()) {
    showToast("先写上中控台的完整标题，或贴上悬停出来的商品 ID。")
    closeShelfMenu()
    return
  }
  menu.dataset.busy = "1"
  menu.querySelectorAll("button").forEach((button) => { button.disabled = true })
  const payload = { action, id: menu.dataset.id || "", name: menu.dataset.name || "" }
  let result = null
  try {
    if (window.pianxi && window.pianxi.liveShelf) result = await window.pianxi.liveShelf(payload)
    else if (window.pianxi && window.pianxi.saveLive) result = await window.pianxi.saveLive("__live_shelf__", payload)
  } catch (error) {
    toastError(error, "没有送到浏览器。")
    menu.dataset.busy = ""
    menu.querySelectorAll("button").forEach((button) => { button.disabled = false })
    return
  }
  menu.dataset.busy = ""
  menu.querySelectorAll("button").forEach((button) => { button.disabled = false })
  showToast(shelfToast(result))
  closeShelfMenu()
}

function bindShelfHover() {
  const row = document.querySelector("#live-lineup-picks")
  if (!row || row.dataset.shelf === "1") return
  row.dataset.shelf = "1"
  row.addEventListener("pointerover", (event) => {
    const pick = event.target.closest && event.target.closest(".live-lineup-pick")
    if (!pick || !document.body.classList.contains("is-studio")) return
    if (pick.contains(event.relatedTarget)) return
    window.clearTimeout(shelfCloseTimer)
    openShelfMenu(pick)
  })
  row.addEventListener("pointerout", (event) => {
    const pick = event.target.closest && event.target.closest(".live-lineup-pick")
    if (!pick || pick.contains(event.relatedTarget)) return
    const next = event.relatedTarget
    if (next && next.closest && next.closest("#live-shelf-menu")) return
    if (shelfMenuHeld()) return
    window.clearTimeout(shelfCloseTimer)
    shelfCloseTimer = window.setTimeout(closeShelfMenu, 160)
  })
}

bindShelfHover()
watchLineupNames()
window.addEventListener("resize", repositionShelfMenu)
window.addEventListener("scroll", repositionShelfMenu, true)

document.addEventListener("pointerdown", (event) => {
  const menu = document.getElementById("live-shelf-menu")
  if (!menu || menu.hidden) return
  if (event.target && menu.contains(event.target)) return
  closeShelfMenu(true)
}, true)

const lineupGo = document.querySelector("#live-lineup-go")
if (lineupGo) lineupGo.addEventListener("click", () => { confirmLineup() })

function dismissRows(rows) {
  const going = rows.filter((row) => row && row.isConnected)
  if (!going.length) return Promise.resolve()
  const marked = new Set(going)
  const others = [...list.children].filter((node) => !marked.has(node))
  const before = new Map(others.map((node) => [node, node.getBoundingClientRect()]))
  if (motionReduced()) {
    going.forEach((row) => row.remove())
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let pending = going.length
    let done = false
    function finish() {
      if (done) return
      pending -= 1
      if (pending > 0) return
      done = true
      going.forEach((row) => row.remove())
      for (const node of others) {
        const prev = before.get(node)
        const next = node.getBoundingClientRect()
        const dy = prev.top - next.top
        if (!dy) continue
        node.style.transition = "none"
        node.style.transform = `translateY(${dy}px)`
      }
      requestAnimationFrame(() => {
        for (const node of others) {
          if (!node.style.transform) continue
          node.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)"
          node.style.transform = ""
          node.addEventListener("transitionend", () => { node.style.transition = "" }, { once: true })
        }
      })
      resolve()
    }
    going.forEach((row) => {
      row.classList.add("is-leaving")
      row.addEventListener("animationend", finish, { once: true })
    })
    window.setTimeout(() => {
      if (done) return
      pending = 1
      finish()
    }, 400)
  })
}

async function removePickedProducts() {
  const drop = document.querySelector("#live-lineup-drop")
  if (drop && drop.dataset.busy === "1") return
  const chosen = pickedIds.map((id) => products.find((item) => item.id === id)).filter(Boolean)
  if (!chosen.length) return
  const shown = chosen.slice(0, 4).map((item) => `「${item.name || "未命名"}」`).join("")
  const who = chosen.length > 4 ? `${shown}等 ${chosen.length} 个商品` : shown
  const title = chosen.length === 1 ? "删掉这个商品" : `删掉这 ${chosen.length} 个商品`
  const okLabel = chosen.length === 1 ? `删掉${chosen[0].name || "未命名"}` : `删掉这 ${chosen.length} 个`
  const ok = await askConfirm(title, `${who}的片子、横幅、介绍和讲解都会从直播助手里去掉。电脑上的原文件还在。`, okLabel)
  if (!ok) return
  if (drop) drop.dataset.busy = "1"
  const rows = chosen.map((item) => list.querySelector(`.live-product[data-id="${CSS.escape(item.id)}"]`)).filter(Boolean)
  await dismissRows(rows)
  let data = null
  try {
    for (const item of chosen) data = await window.pianxi.removeLive(item.id)
  } catch (error) {
    if (data && data.products) products = data.products
    pickedIds = pickedIds.filter((id) => products.some((item) => item.id === id))
    liveLineup = liveLineup.filter((product) => products.some((item) => item.id === product.id))
    if (drop) delete drop.dataset.busy
    paintList()
    paintLineup()
    toastError(error, "没有全部删掉。")
    return
  }
  products = data.products
  const gone = new Set(chosen.map((item) => item.id))
  pickedIds = pickedIds.filter((id) => !gone.has(id))
  liveLineup = liveLineup.filter((product) => !gone.has(product.id))
  if (drop) delete drop.dataset.busy
  paintList()
  paintLineup()
}

const lineupDrop = document.querySelector("#live-lineup-drop")
if (lineupDrop) lineupDrop.addEventListener("click", () => { removePickedProducts() })
const pickAllButton = document.querySelector("#live-pick-all")
if (pickAllButton) pickAllButton.addEventListener("click", () => pickAll())
bindProductSort()

let lineupRoam = null

function syncLensRead(zoom) {
  const range = document.querySelector("#live-lens-range")
  const read = document.querySelector("#live-lens-read")
  const auto = document.querySelector("#live-lens-auto")
  const lens = window.liveLens
  if (range) range.value = String(zoom)
  if (read) read.textContent = lensLabel(zoom)
  if (auto && lens) auto.setAttribute("aria-pressed", lens.auto ? "true" : "false")
}

function roamPlayTotal() {
  return 2 + Math.floor(Math.random() * 3)
}

function gameRoamPlayTotal() {
  return 3 + Math.floor(Math.random() * 4)
}

function paintRoamPlays() {
  const roam = lineupRoam
  const on = !!(roam && roam.mode !== "order" && roam.playTotal)
  const text = on ? `第 ${roam.playNow} / 共 ${roam.playTotal} 次` : ""
  const motion = on && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  document.querySelectorAll("#live-picture-list .is-main .live-picture-rate-row").forEach((row) => {
    let read = row.querySelector(".live-picture-loops")
    if (!read) {
      read = document.createElement("span")
      read.className = "live-picture-loops"
      const hold = row.querySelector(".live-picture-hold")
      if (hold) row.insertBefore(read, hold)
      else row.append(read)
    }
    const wasHidden = read.hidden || !read.classList.contains("is-on")
    read.textContent = text
    read.hidden = !on
    read.classList.toggle("is-on", on)
    if (on && wasHidden && motion) {
      read.classList.remove("is-in")
      void read.offsetWidth
      read.classList.add("is-in")
    }
    if (!on) read.classList.remove("is-in")
  })
}

function armRoamPlays() {
  if (!lineupRoam) return
  const gaming = stageGameOn()
  if (lineupRoam.mode === "order" && !gaming) return
  lineupRoam.playTotal = gaming ? gameRoamPlayTotal() : roamPlayTotal()
  lineupRoam.playNow = 1
  paintRoamPlays()
  if (gaming) beginGameExplainVisit()
}

function holdGameRoamFilm() {
  const film = document.getElementById("film")
  if (!film) return
  film.dataset.gameRoam = "1"
  film.dataset.hold = "1"
  film.loop = true
  try { film.pause() } catch {}
}

function releaseGameRoamFilm() {
  const film = document.getElementById("film")
  if (!film || film.dataset.gameRoam !== "1") return
  film.dataset.gameRoam = ""
  if (film.dataset.roamHold === "1") return
  film.dataset.hold = ""
  if (film._playLive) film._playLive()
}

function stopLineupRoam() {
  if (!lineupRoam) return
  lineupRoam.token += 1
  clearTimeout(lineupRoam.timer)
  lineupRoam = null
  const film = document.getElementById("film")
  if (film) {
    film.loop = true
    if (film.dataset.roamHold === "1") {
      film.dataset.hold = ""
      film.dataset.roamHold = ""
      if (film._playLive) film._playLive()
    }
  }
  releaseGameRoamFilm()
  stopOrderExplain()
  stopGameExplain()
  resetLiveLens()
  paintLineup()
  paintRoamPlays()
  if (window.pianxi && window.pianxi.stopLiveAside) window.pianxi.stopLiveAside().catch(() => {})
}

const ROAM_SPEECH_PAD = 1

function roamOnLastLoop() {
  return !!(lineupRoam && lineupRoam.mode !== "order" && lineupRoam.playTotal && lineupRoam.playNow >= lineupRoam.playTotal)
}

function roamSinglePass() {
  return !!(lineupRoam && lineupRoam.mode !== "order" && Number(lineupRoam.playTotal) === 1)
}

function filmSecondsLeft(film) {
  const node = film || document.getElementById("film")
  if (!node) return Infinity
  const duration = Number(node.duration)
  const now = Number(node.currentTime) || 0
  const rate = Number(node.playbackRate) || 1
  if (!Number.isFinite(duration) || duration <= 0.3) return Infinity
  return Math.max(0, duration - now) / Math.max(0.25, rate)
}

function speechSeconds(audio, text) {
  if (audio && Number.isFinite(audio.duration) && audio.duration > 0.2) {
    const played = Math.min(audio.duration, Math.max(0, audio.currentTime || 0))
    const from = audio.ended || played < 0.2 ? 0 : played
    return Math.max(0.4, (audio.duration - from) / 0.86)
  }
  const body = String(text || "").replace(/\s+/g, "")
  if (!body) return 1.2
  return Math.max(1.2, body.length / 3.2)
}

function isSteerAudio(audio) {
  return !!(audio && audio.dataset && audio.dataset.steerInsert === "1")
}

function isQaAudio(audio) {
  return !!(audio && audio.dataset && audio.dataset.qaInsert === "1")
}

function liveSteerAudio() {
  const reading = document.querySelector("#cue .cue-list section.is-reading audio")
  if (isSteerAudio(reading) && !reading.ended) return reading
  return [...document.querySelectorAll("#cue .cue-list audio")].find((audio) => isSteerAudio(audio) && !audio.ended && (audio.currentSrc || audio.src)) || null
}

function liveQaAudio() {
  const reading = document.querySelector("#cue .cue-list section.is-reading audio")
  if (isQaAudio(reading) && !reading.ended) return reading
  return [...document.querySelectorAll("#cue .cue-list audio")].find((audio) => isQaAudio(audio) && !audio.ended && (audio.currentSrc || audio.src)) || null
}

function waitQaVoice() {
  const audio = liveQaAudio()
  if (!audio) return Promise.resolve()
  if (audio.paused) audio.play().catch(() => {})
  return new Promise((resolve) => {
    if (audio.ended) {
      resolve()
      return
    }
    audio.addEventListener("ended", () => resolve(), { once: true })
  })
}

function waitSteerVoice() {
  const audio = liveSteerAudio()
  if (!audio || audio.dataset.steerCut === "1") return Promise.resolve()
  if (audio.paused) audio.play().catch(() => {})
  return new Promise((resolve) => {
    if (audio.ended) {
      resolve()
      return
    }
    const done = () => {
      audio.removeEventListener("ended", done)
      resolve()
    }
    audio.addEventListener("ended", done)
  })
}

function roamSegmentFits(audio) {
  if (isSteerAudio(audio) || isQaAudio(audio)) return true
  if (lineupRoam && lineupRoam.freshSpeak) return true
  if (lineupRoam && lineupRoam.steerHandoff) return false
  if (roamSinglePass()) return true
  if (!roamOnLastLoop()) return true
  if (lineupRoam.speechSeal) return false
  const section = audio && audio.closest && audio.closest("section")
  const text = section && section.querySelector("p") ? section.querySelector("p").textContent : ""
  return filmSecondsLeft() >= speechSeconds(audio, text) + ROAM_SPEECH_PAD
}

function keepFilmThroughSteer(audio) {
  const film = document.getElementById("film")
  if (!film || (!isSteerAudio(audio) && !isQaAudio(audio)) || audio.dataset.filmKept === "1") return
  audio.dataset.filmKept = "1"
  const resume = () => {
    if (audio.ended) return
    if (film.dataset.roamHold === "1") {
      film.dataset.hold = ""
      film.dataset.roamHold = ""
    }
    if (film.dataset.hold === "1") return
    film.loop = true
    if (!film.paused) return
    if (film._playLive) film._playLive()
    else film.play().catch(() => {})
  }
  const stop = () => {
    film.removeEventListener("pause", resume)
    film.removeEventListener("ended", resume)
    if (!roamOnLastLoop() || film.dataset.hold === "1") return
    film.loop = false
    if (filmSecondsLeft(film) < 0.6) {
      film.dataset.hold = "1"
      film.dataset.roamHold = "1"
    }
  }
  resume()
  film.addEventListener("pause", resume)
  film.addEventListener("ended", resume)
  audio.addEventListener("ended", stop, { once: true })
  audio.addEventListener("pause", () => { if (!audio.ended) stop() }, { once: true })
}

function sealRoamSpeechIfTight() {
  if (roamSinglePass()) return
  if (lineupRoam && lineupRoam.freshSpeak) return
  if (!roamOnLastLoop()) return
  const live = document.querySelector("#cue .cue-list section.is-reading audio")
  if (isSteerAudio(live) || liveSteerAudio() || isQaAudio(live) || liveQaAudio()) return
  if (!live || live.ended || live.paused) return
  const section = live.closest("section")
  const text = section && section.querySelector("p") ? section.querySelector("p").textContent : ""
  if (filmSecondsLeft() >= speechSeconds(live, text) + ROAM_SPEECH_PAD) return
  lineupRoam.speechSeal = true
  const film = document.getElementById("film")
  if (!film) return
  film.loop = false
  film.dataset.hold = "1"
  film.dataset.roamHold = "1"
}

function armRoamFilmHold() {
  const film = document.getElementById("film")
  if (!film || film.dataset.roamWatch === "1") return
  const now = Number(film.currentTime) || 0
  const duration = Number(film.duration)
  if (!Number.isFinite(duration) || duration <= 0.3 || now > Math.min(1.2, duration * 0.5)) return
  film.dataset.roamWatch = "1"
  film.loop = false
  const watch = () => {
    if (!roamOnLastLoop()) {
      film.removeEventListener("timeupdate", watch)
      film.dataset.roamWatch = ""
      if (film.dataset.roamHold !== "1") film.loop = true
      return
    }
    if (filmSecondsLeft(film) >= 0.6 || liveSteerAudio() || liveQaAudio()) return
    film.dataset.hold = "1"
    film.dataset.roamHold = "1"
    film.removeEventListener("timeupdate", watch)
    film.dataset.roamWatch = ""
  }
  film.addEventListener("timeupdate", watch)
}

function lectureCarrying() {
  const button = document.querySelector("#live-read")
  const pressed = button && button.getAttribute("aria-pressed") === "true"
  if (!speechFeed && !speechBusy && !pressed) return null
  return {
    extend: speechFeed ? speechFeed.extend !== false : true,
    free: !!(speechFeed && speechFeed.free),
  }
}

function lectureCarry() {
  return lectureCarrying() || { extend: true, free: false }
}

function markLectureOn() {
  const button = document.querySelector("#live-read")
  if (button) button.setAttribute("aria-pressed", "true")
  setCueReadLabel(document.querySelector("#live-pause"), "暂停")
  if (!lectureMotion) lectureMotion = "read"
  paintLectureMotion()
}

function waitCueQuiet() {
  const nodes = [
    document.querySelector("#cue .cue-list section.is-reading audio"),
    document.querySelector("#live-reply-audio"),
  ].filter((audio) => audio && !audio.ended && !audio.paused && (audio.currentSrc || audio.src))
  return Promise.all(nodes.map((audio) => new Promise((resolve) => {
    const done = () => {
      audio.removeEventListener("ended", done)
      resolve()
    }
    audio.addEventListener("ended", done)
  })))
}

function pickRoamNextId() {
  const ids = liveLineup.map((item) => item.id)
  const current = opened && opened.id
  const others = ids.filter((id) => id !== current)
  if (!others.length) return ""
  return others[Math.floor(Math.random() * others.length)]
}

let roamPass = null

function passRoamProduct() {
  if (!lineupRoam || (lineupRoam.mode === "order" && !stageGameOn())) return Promise.resolve(false)
  if (lineupRoam.passing) return roamPass || Promise.resolve(false)
  lineupRoam.passing = true
  lineupRoam.epoch = (lineupRoam.epoch || 0) + 1
  roamPass = passRoamProductBody().finally(() => { roamPass = null })
  return roamPass
}

function noteGameRoamLevel() {
  if (!lineupRoam || !stageGameOn()) return false
  if (!lineupRoam.playTotal) armRoamPlays()
  if (lineupRoam.playNow < lineupRoam.playTotal) {
    lineupRoam.playNow += 1
    paintRoamPlays()
    return false
  }
  passRoamProduct()
  return true
}

async function passRoamProductBody() {
  const token = lineupRoam.token
  const gaming = stageGameOn()
  if (!gaming) {
    if (liveSteerAudio()) {
      lineupRoam.steerHandoff = true
      await waitSteerVoice()
    } else await finishSteerAtProductEnd()
    if (liveQaAudio()) await waitQaVoice()
  }
  if (!lineupRoam || lineupRoam.token !== token) return false
  if (!document.body.classList.contains("is-studio") || liveLineup.length < 2) {
    stopLineupRoam()
    return false
  }
  const carry = lectureCarrying()
  const leftId = opened && opened.id
  const next = roamNextId()
  if (!next) {
    stopLineupRoam()
    return false
  }
  if (gaming) {
    if (window.keepGameAuto) window.keepGameAuto()
    holdGameRoamFilm()
  }
  const moved = await switchLiveProduct(next)
  if (!lineupRoam || lineupRoam.token !== token) return false
  if (!moved) {
    lineupRoam.passing = false
    lineupRoam.speechSeal = false
    lineupRoam.steerHandoff = false
    if (!gaming) lineupRoam.timer = setTimeout(() => { stepLineupRoam(token, false) }, 800)
    return false
  }
  if (gaming) {
    holdGameRoamFilm()
    lineupRoam.playTotal = gameRoamPlayTotal()
    lineupRoam.playNow = 1
    lineupRoam.speechSeal = false
    lineupRoam.steerHandoff = false
    lineupRoam.freshSpeak = false
    lineupRoam.passing = false
    paintRoamPlays()
    beginGameExplainVisit()
    if (window.keepGameAuto) window.keepGameAuto()
    return true
  }
  const film = document.getElementById("film")
  if (film) {
    film.loop = true
    film.dataset.roamHold = ""
  }
  lineupRoam.playTotal = roamPlayTotal()
  lineupRoam.playNow = 1
  lineupRoam.speechSeal = false
  lineupRoam.steerHandoff = false
  lineupRoam.freshSpeak = true
  lineupRoam.passing = false
  beginSteerVisit(true)
  paintRoamPlays()
  armOrderExplain(token, true)
  resetLiveLens()
  stepLineupRoam(token, true)
  continueRoamLecture(carry, leftId)
  return true
}

function orderNextId() {
  const ids = liveLineup.map((item) => item.id)
  const current = opened && opened.id
  const index = ids.indexOf(current)
  const next = ids[(index < 0 ? 0 : index + 1) % ids.length] || ""
  return next === current ? "" : next
}

function roamNextId() {
  if (lineupRoam && lineupRoam.mode === "order") return orderNextId()
  const primed = lineupRoam && lineupRoam.primed
  const ids = liveLineup.map((item) => item.id)
  if (primed && primed.id && primed.id !== (opened && opened.id) && ids.includes(primed.id)) return primed.id
  return pickRoamNextId()
}

function ensureRoamPrimeWatch() {
  const film = document.getElementById("film")
  if (!film || film.dataset.primeWatch === "1") return
  film.dataset.primeWatch = "1"
  film.addEventListener("timeupdate", () => {
    if (!lineupRoam) return
    armRoamPrime()
  })
}

function armRoamPrime() {
  if (!lineupRoam || liveLineup.length < 2) return
  if (lineupRoam.mode === "order") {
    const film = document.getElementById("film")
    const duration = film && Number(film.duration)
    const late = Number.isFinite(duration) && duration > 0.3 && (film.currentTime || 0) >= duration * 0.55
    if (filmSecondsLeft() > 60 && !late) return
  } else if (!roamOnLastLoop()) return
  const id = lineupRoam.mode === "order"
    ? orderNextId()
    : ((lineupRoam.primed && lineupRoam.primed.id) || pickRoamNextId())
  if (!id || id === (opened && opened.id)) return
  if (lineupRoam.primed && lineupRoam.primed.id === id) return
  primeRoamVisit(id)
}

function scriptBlocksOf(script) {
  return (script || [])
    .map((block, index) => ({ index, k: block.k || "", t: String(block.t || "").trim() }))
    .filter((block) => block.t)
}

async function voiceAside(blocks, productId) {
  if (stageGameOn()) return new Map()
  if (!blocks.length || !window.pianxi || !window.pianxi.readLiveAside) return new Map()
  const token = 100000 + Math.floor(Math.random() * 800000)
  const parts = await window.pianxi.readLiveAside({
    token,
    productId: productId || "",
    blocks: blocks.map((block) => ({ index: block.index, text: block.t })),
  })
  const urls = new Map()
  for (const part of parts || []) {
    if (part && part.url) urls.set(part.index, part.url)
  }
  return urls
}

function primeRoamVisit(id) {
  if (stageGameOn()) return
  const roam = lineupRoam
  const product = liveLineup.find((item) => item.id === id) || products.find((item) => item.id === id)
  if (!roam || !product || !window.pianxi || !window.pianxi.writeLiveScript) return
  const token = roam.token
  const rewrite = !!(roam.told && roam.told.has(id))
  const primed = { id, rewrite, blocks: null, urls: new Map(), pending: true, ready: false, done: null }
  roam.primed = primed
  primed.done = (async () => {
    let blocks = scriptBlocksOf(product.script)
    if (rewrite) {
      const written = await window.pianxi.writeLiveScript({
        name: product.name,
        category: product.category,
        brief: product.brief,
        inserts: product.inserts,
        intro: product.intro,
        topics: product.topics || [],
        specs: product.specs || {},
      })
      if (lineupRoam !== roam || roam.token !== token) return
      const fresh = (written && written.script || []).filter((block) => String(block.t || "").trim())
      if (!fresh.length) throw new Error("这一遍没有写出来。")
      blocks = fresh.map((block, index) => ({ index, k: block.k || "", t: String(block.t).trim() }))
      const saved = await window.pianxi.saveLive(id, { script: fresh })
      if (lineupRoam !== roam || roam.token !== token) return
      products = saved.products
      const lineupIndex = liveLineup.findIndex((item) => item.id === id)
      if (lineupIndex >= 0 && saved.opened && saved.opened.id === id) liveLineup[lineupIndex] = saved.opened
    }
    if (!blocks.length) throw new Error("这一遍没有写出来。")
    if (lineupRoam !== roam || roam.token !== token) return
    primed.blocks = blocks
    primed.urls = await voiceAside(blocks, id)
    if (lineupRoam !== roam || roam.token !== token) return
    primed.ready = true
  })().catch((error) => {
    primed.error = error
  }).finally(() => {
    primed.pending = false
  })
}

function attachPreparedVoice(blocks, urls) {
  blocks.forEach((block) => {
    const url = urls && urls.get(block.index)
    const section = cueSection(block.index)
    if (!url || !section || section.querySelector("audio")) return
    cueAudio(section, url, false)
  })
}

async function applyPrimedLecture(carry, primed, job) {
  const productId = opened && opened.id
  const roamToken = lineupRoam && lineupRoam.token
  if (primed.pending && primed.done) {
    setCueWaiting(true)
    try { await primed.done } catch {}
  }
  if (!lineupRoam || lineupRoam.token !== roamToken || lineupRoam.lectureJob !== job || !opened || opened.id !== productId) {
    if (lineupRoam && lineupRoam.lectureJob === job) setCueWaiting(false)
    return
  }
  setCueWaiting(false)
  const blocks = primed.blocks || []
  if (!blocks.length) {
    if (lineupRoam.told && lineupRoam.told.has(productId)) rewriteRoamLecture(carry, job)
    else startCarriedLecture(carry)
    return
  }
  const script = blocks.map((block) => ({ k: block.k || "", t: block.t }))
  const current = opened.script || []
  const same = current.length === script.length && script.every((block, index) => current[index] && current[index].t === block.t)
  if (!same) {
    opened.script = script
    const lineupIndex = liveLineup.findIndex((item) => item.id === productId)
    if (lineupIndex >= 0) liveLineup[lineupIndex] = Object.assign({}, liveLineup[lineupIndex], { script })
    paintRoamScript(script, true)
    if (metaNode) metaNode.textContent = lineOf(opened)
  }
  attachPreparedVoice(blocks, primed.urls)
  startCarriedLecture({ extend: carry.extend !== false, free: false })
  armRoamPrime()
}

function continueRoamLecture(carry, leftId) {
  if (remoteSpeechOff) return
  if (stageGameOn()) return
  if (!opened || !lineupRoam) return
  if (!carry) carry = lectureCarry()
  markLectureOn()
  if (!lineupRoam.told) lineupRoam.told = new Set()
  if (leftId && leftId !== opened.id) lineupRoam.told.add(leftId)
  lineupRoam.lectureJob = (lineupRoam.lectureJob || 0) + 1
  const job = lineupRoam.lectureJob
  const primed = lineupRoam.primed
  if (primed && primed.id === opened.id) {
    lineupRoam.primed = null
    applyPrimedLecture(carry, primed, job)
    return
  }
  if (lineupRoam.told.has(opened.id)) rewriteRoamLecture(carry, job)
  else startCarriedLecture(carry)
  armRoamPrime()
}

function paintRoamScript(blocks, arriving) {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return
  list.replaceChildren(...blocks.map((block, index) => buildCueSection(block, index, arriving)))
  syncCueEmpty()
}

async function rewriteRoamLecture(carry, job) {
  if (stageGameOn()) return
  const productId = opened && opened.id
  const roamToken = lineupRoam && lineupRoam.token
  const previous = (opened.script || []).slice()
  if (!productId || !carry || !window.pianxi || !window.pianxi.writeLiveScript) return
  paintRoamScript([], false)
  setCueWaiting(true)
  try {
    const written = await window.pianxi.writeLiveScript({
      name: opened.name,
      category: opened.category,
      brief: opened.brief,
      inserts: opened.inserts,
      intro: opened.intro,
      topics: opened.topics || [],
      specs: opened.specs || {},
    })
    if (!lineupRoam || lineupRoam.token !== roamToken || lineupRoam.lectureJob !== job || !opened || opened.id !== productId) return
    const fresh = (written && written.script || []).filter((block) => String(block.t || "").trim())
    if (!fresh.length) throw new Error("这一遍没有写出来。")
    const saved = await window.pianxi.saveLive(productId, { script: fresh })
    if (!lineupRoam || lineupRoam.token !== roamToken || lineupRoam.lectureJob !== job || !opened || opened.id !== productId) return
    products = saved.products
    if (saved.opened && saved.opened.id === productId) opened = saved.opened
    else opened.script = fresh
    const lineupIndex = liveLineup.findIndex((item) => item.id === productId)
    if (lineupIndex >= 0) liveLineup[lineupIndex] = opened
    paintRoamScript(opened.script || fresh, true)
    if (metaNode) metaNode.textContent = lineOf(opened)
    startCarriedLecture({ extend: carry.extend !== false, free: false })
  } catch (error) {
    if (!lineupRoam || lineupRoam.token !== roamToken || lineupRoam.lectureJob !== job || !opened || opened.id !== productId) return
    paintRoamScript(previous, false)
    toastError(error, "这一遍没有重新写出来。")
  } finally {
    if (lineupRoam && lineupRoam.lectureJob === job) setCueWaiting(false)
  }
}

function startCarriedLecture(carry) {
  if (stageGameOn()) return
  if (!opened || !carry || !window.pianxi || !window.pianxi.readLiveMore) return
  const blocks = (opened.script || [])
    .map((block, index) => ({ index, text: String(block.t || "").trim() }))
    .filter((block) => block.text)
  const button = document.querySelector("#live-read")
  if (button) button.setAttribute("aria-pressed", "true")
  setCueReadLabel(document.querySelector("#live-pause"), "暂停")
  if (!blocks.length) {
    if (!carry.extend) return
    const feed = ensureContinuingFeed([])
    feed.extend = true
    feed.free = carry.free
    feed.token = speechToken
    continueLecture()
    return
  }
  const audible = []
  const held = new Map()
  const missing = []
  blocks.forEach((block) => {
    const section = cueSection(block.index)
    const audio = audioForProduct(section, opened && opened.id)
    const ready = !!audio
    if (ready && !missing.length) audible.push(audio)
    else if (ready) held.set(block.index, audio)
    else missing.push(block)
  })
  const scroller = document.querySelector("#cue .cue-scroll")
  if (scroller) scroller.scrollTop = 0
  if (lineupRoam && (lineupRoam.freshSpeak || !roamOnLastLoop())) lineupRoam.speechSeal = false
  const feed = {
    token: 0,
    playlist: audible,
    productId: opened.id,
    order: blocks.map((block) => block.index),
    orderCursor: audible.length,
    pending: held,
    waiting: missing.map((block) => ({ index: block.index, text: block.text })),
    extend: carry.extend,
    free: carry.free,
    reading: missing.length > 0,
    synthDone: missing.length === 0,
    extending: false,
    misses: 0,
    missedAt: -1,
    capped: false,
    skipped: new Set(),
    placed: new Set(),
    off: null,
  }
  speechFeed = feed
  runSpeech(feed.playlist, 0, true)
  feed.off = window.pianxi.onLiveSpeech(acceptSpeech)
  if (!missing.length || stageGameOn()) return
  window.pianxi.readLiveMore(speechJob(feed.token, missing, feed.productId)).catch((error) => {
    if (speechFeed !== feed) return
    toastError(error, "下一段没有读出来。")
  }).finally(() => {
    if (speechFeed !== feed) return
    feed.synthDone = true
    feed.reading = false
    wakeSpeech()
  })
}

function waitFilmPlayEnd(film, token, fromStart) {
  return new Promise((resolve) => {
    let settled = false
    let armed = false
    const finish = () => {
      if (settled) return
      settled = true
      if (film) {
        film.removeEventListener("timeupdate", onTime)
        film.removeEventListener("ended", onEnd)
      }
      resolve()
    }
    const onEnd = () => finish()
    let seen = film ? film.currentTime : 0
    const onTime = () => {
      if (!lineupRoam || lineupRoam.token !== token) {
        finish()
        return
      }
      const duration = Number(film.duration)
      if (!Number.isFinite(duration) || duration <= 0.3) return
      const now = film.currentTime
      const nearStart = now < Math.min(1.2, duration * 0.5)
      if (!armed) {
        if (fromStart && !nearStart) {
          seen = now
          return
        }
        armed = true
        seen = now
        return
      }
      if (now + 0.35 < seen) finish()
      seen = now
    }
    if (!film) {
      resolve()
      return
    }
    film.addEventListener("ended", onEnd)
    film.addEventListener("timeupdate", onTime)
    setTimeout(() => {
      if (settled || !lineupRoam || lineupRoam.token !== token) return
      const duration = Number(film.duration)
      if (!Number.isFinite(duration) || duration <= 0.3) finish()
    }, 8000)
  })
}

async function stepLineupRoam(token, fromStart) {
  if (!lineupRoam || lineupRoam.token !== token) return
  if (stageGameOn()) {
    holdGameRoamFilm()
    if (window.keepGameAuto) window.keepGameAuto()
    return
  }
  const epoch = lineupRoam.epoch || 0
  if (!document.body.classList.contains("is-studio") || liveLineup.length < 2) {
    stopLineupRoam()
    return
  }
  resetLiveLens()
  await waitFilmPlayEnd(document.getElementById("film"), token, fromStart)
  if (!lineupRoam || lineupRoam.token !== token || (lineupRoam.epoch || 0) !== epoch) return
  if (!document.body.classList.contains("is-studio") || liveLineup.length < 2) {
    stopLineupRoam()
    return
  }
  if (lineupRoam.mode !== "order") {
    if (!lineupRoam.playTotal) armRoamPlays()
    if (lineupRoam.playNow < lineupRoam.playTotal) {
      lineupRoam.playNow += 1
      paintRoamPlays()
      if (lineupRoam.playNow >= lineupRoam.playTotal) {
        sealRoamSpeechIfTight()
        armRoamFilmHold()
        armRoamPrime()
      }
      stepLineupRoam(token, true)
      return
    }
    await passRoamProduct()
    return
  }
  const ids = liveLineup.map((item) => item.id)
  const current = opened && opened.id
  const index = ids.indexOf(current)
  const next = ids[(index < 0 ? 0 : index + 1) % ids.length] || ""
  if (!next || next === current) {
    stopLineupRoam()
    return
  }
  if (liveSteerAudio()) {
    lineupRoam.steerHandoff = true
    await waitSteerVoice()
  } else await finishSteerAtProductEnd()
  if (liveQaAudio()) await waitQaVoice()
  const carry = lectureCarrying()
  const leftId = opened && opened.id
  const moved = await switchLiveProduct(next)
  if (!lineupRoam || lineupRoam.token !== token) return
  if (!moved) {
    lineupRoam.steerHandoff = false
    lineupRoam.timer = setTimeout(() => { stepLineupRoam(token, false) }, 800)
    return
  }
  lineupRoam.steerHandoff = false
  lineupRoam.freshSpeak = true
  lineupRoam.speechSeal = false
  beginSteerVisit(true)
  paintRoamPlays()
  armOrderExplain(token, true)
  resetLiveLens()
  stepLineupRoam(token, true)
  continueRoamLecture(carry, leftId)
}

function beginLineupOrder(token) {
  const first = liveLineup[0] && liveLineup[0].id
  const current = opened && opened.id
  if (!first || first === current) {
    lineupRoam.freshSpeak = true
    lineupRoam.speechSeal = false
    armOrderExplain(token, false)
    stepLineupRoam(token, false)
    if (!speechBusy) continueRoamLecture(lectureCarry(), null)
    return
  }
  const carry = lectureCarrying()
  const leftId = current
  switchLiveProduct(first).then((moved) => {
    if (!lineupRoam || lineupRoam.token !== token) return
    if (!moved) {
      lineupRoam.timer = setTimeout(() => { stepLineupRoam(token, false) }, 800)
      return
    }
    lineupRoam.freshSpeak = true
    lineupRoam.speechSeal = false
    armOrderExplain(token, true)
    resetLiveLens()
    stepLineupRoam(token, true)
    continueRoamLecture(carry || lectureCarry(), leftId)
  })
}

let orderExplainWatch = 0

function stopOrderExplain() {
  orderExplainWatch += 1
}

function explainMoment(duration) {
  const middle = duration / 2
  const shift = (Math.random() * 2 - 1) * duration * 0.15
  return Math.min(duration * 0.82, Math.max(duration * 0.18, middle + shift))
}

function armOrderExplain(token, fresh) {
  const watch = ++orderExplainWatch
  const film = document.getElementById("film")
  if (!film) return
  let productId = (opened && opened.id) || ""
  let mark = 0
  let spent = !!fresh
  const opening = (duration, now) => now <= Math.min(1.5, duration * 0.2)
  const tick = () => {
    if (watch !== orderExplainWatch || !lineupRoam || lineupRoam.token !== token) {
      film.removeEventListener("timeupdate", tick)
      return
    }
    const duration = Number(film.duration)
    if (!Number.isFinite(duration) || duration <= 0.3) return
    const now = film.currentTime
    const product = opened
    if (!product) return
    if (product.id !== productId) {
      productId = product.id
      mark = 0
      spent = true
    }
    if (opening(duration, now)) {
      if (spent || !mark) {
        mark = explainMoment(duration)
        spent = false
      }
      return
    }
    if (spent) return
    if (!mark) {
      const picked = explainMoment(duration)
      if (now >= picked) {
        spent = true
        return
      }
      mark = picked
      return
    }
    if (now < mark) return
    spent = true
    mark = 0
    explainShelfProduct(product)
  }
  film.addEventListener("timeupdate", tick)
}

let explainPulseTimer = 0
let explainPulseToken = 0

function stopExplainPulse() {
  explainPulseToken += 1
  if (!explainPulseTimer) return
  window.clearTimeout(explainPulseTimer)
  explainPulseTimer = 0
}

function requestShelfExplain(product, start) {
  const name = String(product.consoleName || "").trim()
  const payload = { action: "explain", id: product.id || "", name, start: !!start, half: true }
  if (window.pianxi && window.pianxi.liveShelf) return window.pianxi.liveShelf(payload)
  if (window.pianxi && window.pianxi.saveLive) return window.pianxi.saveLive("__live_shelf__", payload)
  return null
}

function explainShelfProduct(product) {
  if (!packReady) {
    ensureBrowserPack(true)
    return
  }
  if (!product) return
  const name = String(product.consoleName || "").trim()
  if (name.length < 2) {
    showToast("这款还没写中控台名称，讲解没有点。")
    return
  }
  stopExplainPulse()
  const token = explainPulseToken
  const id = product.id || ""
  const request = requestShelfExplain(product, true)
  if (!request || !request.then) return
  request.then((result) => {
    const text = shelfToast(result)
    if (text) showToast(text)
    if (token !== explainPulseToken) return
    if (!result || !result.acted || result.cancel) return
    explainPulseTimer = window.setTimeout(() => {
      explainPulseTimer = 0
      if (token !== explainPulseToken) return
      if (!opened || opened.id !== id) return
      refreshShelfExplain(product, token)
    }, 10000)
  }).catch((error) => {
    toastError(error, "没有送到浏览器。")
  })
}

async function refreshShelfExplain(product, token) {
  const id = product.id || ""
  try {
    const canceled = await requestShelfExplain(product, false)
    if (token !== explainPulseToken || !opened || opened.id !== id) return
    const cancelText = shelfToast(canceled)
    if (cancelText) showToast(cancelText)
    if (!canceled || !canceled.ok || !canceled.acted || !canceled.cancel) return
    const again = await requestShelfExplain(product, true)
    if (token !== explainPulseToken) return
    const againText = shelfToast(again)
    if (againText) showToast(againText)
  } catch (error) {
    if (token !== explainPulseToken) return
    toastError(error, "没有送到浏览器。")
  }
}

let gameExplainVisit = 0
let gameExplainPlan = null

function stopGameExplain() {
  stopExplainPulse()
  gameExplainVisit += 1
  if (!gameExplainPlan) return
  if (gameExplainPlan.timer) window.clearTimeout(gameExplainPlan.timer)
  gameExplainPlan = null
}

function beginGameExplainVisit() {
  stopGameExplain()
}

function gameExplainSlot(total) {
  const count = Math.max(1, Math.round(Number(total)) || 1)
  if (count < 2) return 1
  const middle = (count + 1) / 2
  const shift = (Math.random() * 2 - 1) * count * 0.15
  const low = Math.max(1, count * 0.18)
  const high = Math.min(count, count * 0.82)
  const at = Math.min(Math.max(high, low), Math.max(low, middle + shift))
  return Math.min(count, Math.max(1, Math.round(at)))
}

function gameExplainPlanFor(product) {
  const id = (product && product.id) || ""
  const total = lineupRoam && lineupRoam.playTotal ? lineupRoam.playTotal : 1
  const visit = gameExplainVisit
  const plan = gameExplainPlan
  if (plan && plan.id === id && plan.visit === visit && plan.total === total) return plan
  if (plan && plan.timer) window.clearTimeout(plan.timer)
  gameExplainPlan = {
    id,
    visit,
    total,
    slot: gameExplainSlot(total),
    spent: false,
    timer: 0,
  }
  return gameExplainPlan
}

function pokeGameExplain(token) {
  if (!stageGameOn() || !opened) return
  const plan = gameExplainPlanFor(opened)
  if (!plan || plan.spent) return
  const now = lineupRoam && lineupRoam.playTotal ? (lineupRoam.playNow || 1) : 1
  if (now < plan.slot) return
  if (plan.timer && plan.token === token) return
  if (plan.timer) window.clearTimeout(plan.timer)
  plan.token = token
  const visit = plan.visit
  const id = plan.id
  const delay = 6000 + Math.floor(Math.random() * 4001)
  plan.timer = window.setTimeout(() => {
    plan.timer = 0
    if (!gameExplainPlan || gameExplainPlan !== plan || gameExplainVisit !== visit) return
    if (!stageGameOn() || !opened || opened.id !== id) return
    if (plan.token !== token) return
    if (window.gameExplainReady && !window.gameExplainReady(token)) return
    plan.spent = true
    explainShelfProduct(opened)
  }, delay)
}

function startLineupRoam(mode) {
  const ordered = mode === "order"
  if (liveLineup.length < 2) {
    showToast(ordered ? "先留两款在产品列表里，再按顺序轮播。" : "先留两款在产品列表里，再随机播放。")
    return
  }
  const keptTold = lineupRoam && lineupRoam.told
  if (lineupRoam) clearTimeout(lineupRoam.timer)
  const token = (lineupRoam ? lineupRoam.token : 0) + 1
  lineupRoam = {
    token,
    timer: 0,
    mode: ordered ? "order" : "random",
    epoch: 0,
    told: keptTold || new Set(),
    freshSpeak: true,
    speechSeal: false,
  }
  const gaming = stageGameOn()
  if (!gaming) markLectureOn()
  const film = document.getElementById("film")
  if (gaming) holdGameRoamFilm()
  else {
    releaseGameRoamFilm()
    if (film) {
      film.loop = true
      if (film.dataset.roamHold === "1") {
        film.dataset.hold = ""
        film.dataset.roamHold = ""
      }
    }
  }
  resetLiveLens()
  paintLineup()
  if (opened && !gaming) applyProductFilmRate(opened)
  if (gaming) {
    stopOrderExplain()
    armRoamPlays()
    paintPictureList()
    if (window.keepGameAuto) window.keepGameAuto()
    return
  }
  ensureRoamPrimeWatch()
  if (ordered) beginLineupOrder(token)
  else {
    armRoamPlays()
    paintPictureList()
    armOrderExplain(token, false)
    stepLineupRoam(token)
    if (!speechBusy) continueRoamLecture(lectureCarry(), null)
  }
}

function speechMatchesOpened() {
  if (!opened) return false
  if (speechFeed && speechFeed.productId && speechFeed.productId !== opened.id) return false
  const reading = document.querySelector("#cue .cue-list section.is-reading audio")
  if (reading && reading.dataset.product && reading.dataset.product !== opened.id) return false
  return true
}

const remoteSpeechOff = true

function beginDeskLecture() {
  if (remoteSpeechOff) return
  if (stageGameOn()) return
  if (!opened || !window.pianxi || !window.pianxi.readLiveMore) return
  markLectureOn()
  if (speechBusy && speechMatchesOpened()) return
  if (speechBusy) haltSpeech()
  startCarriedLecture(lectureCarry())
}

async function toggleLineupPlay(mode) {
  if (lineupRoam && (lineupRoam.mode || "random") === mode) {
    stopLineupRoam()
    return
  }
  if (!(await ensureBrowserPack())) return
  startLineupRoam(mode)
}

const lineupRoamButton = document.querySelector("#live-lineup-roam")
if (lineupRoamButton) {
  lineupRoamButton.addEventListener("click", () => { toggleLineupPlay("random") })
}

const lineupOrderButton = document.querySelector("#live-lineup-order")
if (lineupOrderButton) {
  lineupOrderButton.addEventListener("click", () => { toggleLineupPlay("order") })
}

const lineupReelButton = document.querySelector("#live-lineup-reel")
if (lineupReelButton) {
  lineupReelButton.addEventListener("click", () => {
    const next = !reelShown()
    rememberReelShown(next)
    if (next) startStageReel()
    else hideStageReel()
    paintLineup()
  })
}

document.addEventListener("selectstart", (event) => {
  if (!document.body.classList.contains("is-studio")) return
  if (event.target.closest("input, textarea, [contenteditable='true']")) return
  event.preventDefault()
})

document.addEventListener("click", async (event) => {
  const target = event.target
  if (!target || !target.closest) return
  const signingOut = target.closest("[data-sign-out]")
  const going = target.closest("[data-go]")
  const back = target.closest('[data-nav="back"]')
  const liveNav = target.closest('.app-nav [data-page="live"]')
  const inStudio = document.body.classList.contains("is-studio")
  const libraryShortcut = opened && (liveNav || (back && !back.disabled))
  const menuLeave = inStudio && (signingOut || going)
  if (!libraryShortcut && !menuLeave) return
  if (going && !liveNav && !signingOut && location.pathname.endsWith(going.dataset.go || "")) return
  event.preventDefault()
  event.stopPropagation()
  const action = (liveNav || (back && !going)) ? "返回商品" : menuLeaveLabel(signingOut || going)
  if (!(await confirmClearPicture(action))) return
  if (signingOut) {
    try { sessionStorage.removeItem("liulang-gate") } catch { /* 这次先退出 */ }
    location.replace(pageHref("login"))
    return
  }
  if (liveNav || (back && !going)) {
    showLibrary()
    return
  }
  if (typeof window.pianxiFlush === "function") {
    try { await window.pianxiFlush() } catch { /* 离开前保存失败也继续走 */ }
  }
  location.assign(going.dataset.go)
}, true)

videoButton.addEventListener("click", async () => {
  if (!opened) return
  if (opened.videoName) {
    const ok = await askConfirm("换掉这段片子", `现在用的是「${opened.videoName}」。换上新的之后，画面里就播新片子。原来的文件还在电脑上。`, "换掉这段片子")
    if (!ok) return
  }
  try {
    const data = await window.pianxi.pickLiveVideo(opened.id)
    if (data) applyOpened(data)
  } catch (error) {
    toastError(error, "片子没有放上。")
  }
})

clearVideoButton.addEventListener("click", async () => {
  if (!opened || !opened.videoName) return
  const ok = await askConfirm("去掉这段片子", `「${opened.videoName}」会从画面里拿掉。电脑上的文件还在。`, "去掉这段片子")
  if (!ok) return
  try {
    applyOpened(await window.pianxi.clearLiveVideo(opened.id))
  } catch (error) {
    toastError(error, "片子没有拿掉。")
  }
})

bannerButton.addEventListener("click", async () => {
  if (!opened) return
  try {
    const data = await window.pianxi.pickLiveBanners(opened.id)
    if (data) applyOpened(data)
  } catch (error) {
    toastError(error, "横幅没有放上。")
  }
})

introButton.addEventListener("click", async () => {
  if (!opened) return
  const dialog = document.querySelector("#live-intro-dialog")
  const host = dialog.querySelector("#live-intro-rows")
  host.replaceChildren()
  for (const item of opened.intro) host.append(fieldRow({ key: item.q, text: item.a }, { keyLabel: "土壤", textLabel: "土要疏松、排水好。" }))
  dialog.querySelector("#live-intro-add").onclick = () => {
    host.append(fieldRow({ key: "", text: "" }, { keyLabel: "土壤", textLabel: "写这一条介绍" }))
  }
  const ok = await askDialog(dialog)
  if (!ok) return
  try {
    const data = await window.pianxi.saveLive(opened.id, {
      title: opened.name,
      intro: readRows(host, false),
    })
    applyOpened(data)
  } catch (error) {
    toastError(error, "介绍没有记下。")
  }
})

function paintScriptGap(host) {
  const stale = host.querySelector(".list-empty")
  if (stale) stale.remove()
  if (host.querySelector(".live-edit-row")) return
  const empty = document.createElement("div")
  empty.className = "list-empty"
  const mark = document.createElement("span")
  mark.className = "list-empty-mark"
  mark.dataset.icon = "file"
  const note = document.createElement("p")
  note.textContent = "这场直播结束了。点开讲，就按这款商品自由讲。"
  empty.append(mark, note)
  host.append(empty)
  mountIcons(empty)
}

function fadeAway(nodes) {
  if (!nodes.length) return Promise.resolve()
  if (motionReduced()) {
    nodes.forEach((node) => node.remove())
    return Promise.resolve()
  }
  nodes.forEach((node) => {
    node.style.transition = "opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1), transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)"
    node.style.opacity = "0"
    node.style.transform = "translateY(-8px)"
  })
  return new Promise((resolve) => {
    window.setTimeout(() => {
      nodes.forEach((node) => node.remove())
      resolve()
    }, 280)
  })
}

async function clearLectureScript() {
  if (!opened) return
  const host = document.querySelector("#live-script-rows")
  const rows = host ? [...host.querySelectorAll(".live-edit-row")] : []
  const sections = [...document.querySelectorAll("#cue .cue-list section")]
  const going = speechBusy || speechHold || speechFeed || lectureEndsAt || lectureHeld
  if (!rows.length && !opened.script.length && !sections.length && !going) {
    showToast("这场还没开始。")
    return
  }
  const ok = await askConfirm(
    "结束这场直播",
    `「${opened.name}」这场会停掉。讲过的段落和声音都会删掉。名称、话术和要求还留着。`,
    "结束这场直播"
  )
  if (!ok) return
  haltSpeech()
  stopLectureClock()
  closeReplyBox()
  closeSteerBox()
  document.querySelectorAll("#cue audio, #live-reply-audio").forEach((audio) => {
    if (isCuePlayer(audio)) return
    audio.pause()
    audio.removeAttribute("src")
    try { audio.load() } catch {}
  })
  try {
    const data = await window.pianxi.saveLive(opened.id, { script: [] })
    products = data.products
    opened = data.opened
  } catch (error) {
    toastError(error, "这场没有结束。")
    return
  }
  await Promise.all([fadeAway(rows), fadeAway(sections)])
  if (host) paintScriptGap(host)
  if (window.pianxi.dropPlayedSpeech) {
    try { await window.pianxi.dropPlayedSpeech([]) } catch {}
  }
  openLiveDesk(opened)
  syncCueEmpty()
  const meta = document.querySelector("#live-product-meta")
  if (meta) meta.textContent = lineOf(opened)
  showToast("这场直播已经结束。")
}

scriptButton.addEventListener("click", async () => {
  if (!opened) return
  const dialog = document.querySelector("#live-script-dialog")
  const host = dialog.querySelector("#live-script-rows")
  host.replaceChildren()
  for (const item of opened.script) host.append(fieldRow({ key: item.k, text: item.t }, { keyLabel: "开场", textLabel: "写下这一段要讲的话", long: true }))
  paintScriptGap(host)
  dialog.querySelector("#live-script-add").onclick = () => {
    const gap = host.querySelector(".list-empty")
    if (gap) gap.remove()
    host.append(fieldRow({ key: "", text: "" }, { keyLabel: "开场", textLabel: "写下这一段要讲的话", long: true }))
  }
  const ok = await askDialog(dialog)
  if (!ok) return
  try {
    const data = await window.pianxi.saveLive(opened.id, { script: readRows(host, true) })
    applyOpened(data)
  } catch (error) {
    toastError(error, "讲解没有记下。")
  }
})

let speechToken = 0
let speechBusy = false
let stageVoiceHeld = false
let stageVoicePaused = false

function stageGameOn() {
  return stageVoiceHeld
}

function adoptGameRoam() {
  if (!lineupRoam) return
  if (!lineupRoam.videoPlays) {
    lineupRoam.videoPlays = {
      total: lineupRoam.mode === "order" ? 0 : (lineupRoam.playTotal || 0),
      now: lineupRoam.playNow || 1,
    }
  }
  lineupRoam.epoch = (lineupRoam.epoch || 0) + 1
  clearTimeout(lineupRoam.timer)
  holdGameRoamFilm()
  stopOrderExplain()
  armRoamPlays()
  if (window.keepGameAuto) window.keepGameAuto()
}

function holdStageVoice() {
  if (stageVoiceHeld) return
  const playing = speechBusy || [...document.querySelectorAll("#cue audio")].some((audio) => !audio.paused && !audio.ended)
  stageVoiceHeld = true
  pauseSpeech()
  pauseLooseSpeech()
  if (window.pianxi && window.pianxi.stopLiveAside) window.pianxi.stopLiveAside().catch(() => {})
  stageVoicePaused = playing && !!speechHold
  adoptGameRoam()
}

function releaseStageVoice() {
  stopGameExplain()
  const resume = stageVoicePaused && speechHold
  const roam = lineupRoam
  stageVoiceHeld = false
  stageVoicePaused = false
  if (resume) resumeSpeech()
  if (!roam) return
  releaseGameRoamFilm()
  if (roam.mode !== "order") {
    const saved = roam.videoPlays
    if (saved && saved.total) {
      roam.playTotal = saved.total
      roam.playNow = saved.now
    } else {
      roam.playTotal = roamPlayTotal()
      roam.playNow = 1
    }
    paintRoamPlays()
  }
  roam.videoPlays = null
  stepLineupRoam(roam.token, false)
}

window.holdStageVoice = holdStageVoice
window.releaseStageVoice = releaseStageVoice
window.noteGameRoamLevel = noteGameRoamLevel
window.pokeGameExplain = pokeGameExplain
let speechAsking = false
let speechHold = null
let lectureMotion = ""
let speechAt = 0
let replyBlocking = false
let replyPlaying = false
let replyMark = null
let speechWake = null

function setCueReadLabel(button, text) {
  if (!button) return
  if (text === "继续") button.dataset.icon = "play"
  else if (text === "暂停") button.dataset.icon = "pause"
  button.textContent = text
  const mark = button.querySelector(".icon")
  if (mark) mark.remove()
  if (typeof decorateIcon === "function") decorateIcon(button)
}

function paintLectureMotion() {
  const read = document.querySelector("#live-read")
  const replay = document.querySelector("#live-replay")
  const active = !!(speechBusy || speechHold)
  const held = !!(speechHold && !speechBusy)
  ;[[read, "read"], [replay, "replay"]].forEach(([button, name]) => {
    if (!button) return
    const on = active && lectureMotion === name
    button.classList.toggle("is-turning", on)
    button.classList.toggle("is-held", on && held)
  })
}

function resetReadButton() {
  lectureMotion = ""
  const button = document.querySelector("#live-read")
  if (button) {
    setCueReadLabel(button, "开始讲解")
    button.setAttribute("aria-pressed", "false")
  }
  const replay = document.querySelector("#live-replay")
  if (replay) replay.setAttribute("aria-pressed", "false")
  const pause = document.querySelector("#live-pause")
  setCueReadLabel(pause, "暂停")
  paintLectureMotion()
}

const speechNodes = new Set()

function speechJob(token, blocks, productId) {
  return {
    token,
    productId: productId || (opened && opened.id) || "",
    blocks,
  }
}

function cueAudio(section, url, kept) {
  const audio = document.createElement("audio")
  audio.className = kept ? "cue-sound is-kept" : "cue-sound"
  audio.controls = true
  audio.preload = "metadata"
  if (opened && opened.id) audio.dataset.product = opened.id
  speechNodes.add(audio)
  section.append(audio)
  audio.src = url
  audio.load()
  return audio
}

function isCuePlayer(audio) {
  return !!(audio && audio.id === "cue-audio-el")
}

function pauseLooseSpeech() {
  speechNodes.forEach((audio) => {
    try { audio.pause() } catch { /* 已经不在页面上的声音也停掉 */ }
  })
}

function audioForProduct(section, productId) {
  const audio = section && section.querySelector("audio")
  if (!audio) return null
  const owner = productId || (opened && opened.id) || ""
  if (!owner || audio.dataset.product !== owner) {
    try { audio.pause() } catch {}
    audio.remove()
    speechNodes.delete(audio)
    return null
  }
  return (audio.currentSrc || audio.src) ? audio : null
}

async function restoreCueSpeech() {
  const productId = opened && opened.id
  if (!productId || !opened.script.length || !window.pianxi.savedLiveSpeech) return
  let parts = []
  try { parts = await window.pianxi.savedLiveSpeech(productId) } catch { return }
  if (!opened || opened.id !== productId) return
  if (!Array.isArray(parts) || parts.length !== opened.script.length) return
  if (parts.some((part, index) => !part || part.index !== index || !part.url)) return
  const list = document.querySelector("#cue .cue-list")
  if (!list) return
  parts.forEach((part) => {
    const section = cueSection(part.index)
    if (!section || section.querySelector("audio")) return
    cueAudio(section, part.url, true)
  })
}

function keptCueAudios() {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return []
  return [...list.children]
    .map((section) => section.querySelector("audio"))
    .filter((audio) => audio && (audio.currentSrc || audio.src))
}

function rewindAudio(audio) {
  audio.pause()
  if (!audio.ended && audio.currentTime < 0.05) return Promise.resolve()
  return new Promise((resolve) => {
    let done = false
    function finish() {
      if (done) return
      done = true
      audio.removeEventListener("seeked", finish)
      resolve()
    }
    audio.addEventListener("seeked", finish)
    try { audio.currentTime = 0 } catch { finish() }
    window.setTimeout(finish, 300)
  })
}

function playKeptSpeech(audios) {
  if (stageGameOn()) return
  lectureMotion = "replay"
  const button = document.querySelector("#live-replay")
  if (button) button.setAttribute("aria-pressed", "true")
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  document.querySelectorAll("#cue audio").forEach((audio) => { if (!audios.includes(audio) && !isCuePlayer(audio)) audio.pause() })
  runSpeech(audios, 0, true)
}

function revealCue(section) {
  if (!section) return
  const scroller = document.querySelector("#cue .cue-scroll")
  if (!scroller) return
  const top = section.offsetTop
  const bottom = top + section.offsetHeight
  if (top >= scroller.scrollTop && bottom <= scroller.scrollTop + scroller.clientHeight) return
  section.scrollIntoView({ block: "nearest", behavior: motionReduced() ? "auto" : "smooth" })
}

function runSpeech(list, index, fromStart) {
  if (stageGameOn()) return
  const token = speechToken + 1
  speechToken = token
  speechBusy = true
  speechHold = null
  if (!lectureMotion) {
    const replay = document.querySelector("#live-replay")
    lectureMotion = replay && replay.getAttribute("aria-pressed") === "true" ? "replay" : "read"
  }
  paintLectureMotion()
  if (speechFeed && speechFeed.playlist === list) speechFeed.token = token
  setCueReadLabel(document.querySelector("#live-pause"), "暂停")
  let cursor = index
  let playing = false
  let rewind = fromStart
  let reopen = fromStart
  speechAt = index
  function settle() {
    if (speechToken !== token) return
    if (lineupRoam && speechFeed && speechFeed.playlist === list && earliestUnheardScript() != null) {
      markLectureOn()
      speechWake = () => { if (speechToken === token) pump() }
      reclaimUnheardScript()
      return
    }
    speechBusy = false
    speechHold = null
    document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
    resetReadButton()
    if (speechFeed && speechFeed.playlist === list) closeSpeechFeed()
  }
  function pump() {
    if (playing || speechToken !== token) return
    if (replyBlocking) {
      speechWake = () => { if (speechToken === token) pump() }
      return
    }
    const feedNow = speechFeed
    if (feedNow && feedNow.playlist === list && Number.isInteger(feedNow.jump)) {
      cursor = feedNow.jump
      feedNow.jump = null
      speechAt = cursor
    }
    const liveNow = speechFeed
    while (cursor < list.length && (!list[cursor] || list[cursor].dataset.steerCut === "1" || (list[cursor].ended && !reopen))) {
      const holdingSteer = liveNow && (liveNow.steerHeld || liveNow.steering) && liveNow.steerSlot === cursor
      if (holdingSteer) break
      cursor += 1
    }
    let audio = list[cursor]
    const first = earliestPlayable()
    if (first && (!audio || scriptSectionIndex(audio) > first.at)) {
      const ready = first.audio && (first.audio.currentSrc || first.audio.src)
      if (ready && !audioWasHeard(first.audio)) {
        if (!list.includes(first.audio)) list.splice(Math.max(0, Math.min(cursor, list.length)), 0, first.audio)
        cursor = Math.max(0, list.indexOf(first.audio))
        speechAt = cursor
        audio = list[cursor]
      } else if (!audioWasHeard(first.audio)) {
        speechWake = () => { if (speechToken === token) pump() }
        reclaimUnheardScript()
        return
      }
    }
    if (liveNow && liveNow.steerHeld && liveNow.steerSlot === cursor && !(audio && audio.dataset.steerInsert === "1")) {
      speechWake = () => { if (speechToken === token) pump() }
      return
    }
    if (audio && !roamSegmentFits(audio)) {
      if (lineupRoam) lineupRoam.speechSeal = true
      return
    }
    if (!audio && lineupRoam && lineupRoam.speechSeal && earliestUnheardScript() == null) return
    if (!audio) {
      const feed = speechFeed
      if (feed && feed.playlist === list && feed.token === token) {
        takeReadySpeech(feed)
        if (!feed.extending && !(lineupRoam && lineupRoam.speechSeal)) noteLectureAdvance()
        if (lineupRoam && lineupRoam.speechSeal) return
        const live = speechFeed
        const busy = live && (live.reading || live.extending || live.steering || live.steerHeld || live.waiting.length || live.orderCursor < live.order.length)
        if (busy) {
          speechWake = () => { if (speechToken === token) pump() }
          return
        }
      }
      settle()
      return
    }
    playing = true
    speechAt = cursor
    if (audio.dataset.steerInsert === "1" || audio.dataset.qaInsert === "1") keepFilmThroughSteer(audio)
    else noteSteerDrop(audio)
    const section = audio.closest("section")
    if (section) {
      section.classList.add("is-reading")
      revealCue(section)
    }
    const fromTop = rewind
    rewind = true
    const ready = fromTop ? rewindAudio(audio) : Promise.resolve()
    const markHeard = () => {
      if ((audio.currentTime || 0) > 0.2) audio.dataset.heard = "1"
    }
    audio.addEventListener("timeupdate", markHeard)
    ready.then(() => {
      if (speechToken !== token) {
        audio.removeEventListener("timeupdate", markHeard)
        return
      }
      playCueAudio(audio).then(() => {
      audio.removeEventListener("timeupdate", markHeard)
      playing = false
      if (speechToken !== token) return
      const heard = audio.dataset.heard === "1" || audioWasHeard(audio)
      if (!heard && audio.isConnected && audio.dataset.gaveUp !== "1") {
        if (audio.readyState < 2) {
          const again = () => {
            if (speechToken !== token || audio.dataset.heard === "1") return
            playing = false
            pump()
          }
          audio.addEventListener("canplay", again, { once: true })
          window.setTimeout(() => {
            if (speechToken !== token || audio.dataset.heard === "1" || playing) return
            if (audio.readyState < 2) audio.dataset.gaveUp = "1"
            pump()
          }, 1200)
          return
        }
        if (audio.dataset.replayed !== "1") {
          audio.dataset.replayed = "1"
          try { audio.currentTime = 0 } catch {}
          pump()
          return
        }
        audio.dataset.gaveUp = "1"
      }
      if (heard && lineupRoam && lineupRoam.freshSpeak && !isSteerAudio(audio) && !isQaAudio(audio)) {
        lineupRoam.freshSpeak = false
        lineupRoam.speechSeal = false
      }
      if (section) section.classList.remove("is-reading")
      const jumped = speechFeed && speechFeed.playlist === list && Number.isInteger(speechFeed.jump)
      if (jumped) {
        cursor = speechFeed.jump
        speechFeed.jump = null
      }
      cursor += 1
      speechAt = cursor
      if (audio.dataset.steerInsert === "1" && lineupRoam && lineupRoam.steerHandoff && !lineupRoam.passing) {
        lineupRoam.steerHandoff = false
      }
      noteLectureAdvance()
      pump()
    })
    })
  }
  pump()
}

function visibleCueAudios() {
  return [...document.querySelectorAll("#cue .cue-list section audio")]
    .filter((audio) => audio.isConnected && (audio.currentSrc || audio.src))
}

function pauseSpeech() {
  const audios = visibleCueAudios()
  const live = document.querySelector("#cue .cue-list section.is-reading audio")
    || audios.find((audio) => !audio.paused && !audio.ended)
  if (!speechBusy && !live) return
  replyBlocking = false
  speechWake = null
  document.querySelectorAll("#cue .cue-list audio[data-reply-hold]").forEach((audio) => {
    delete audio.dataset.replyHold
    if (audio.paused) audio.dispatchEvent(new Event("pause"))
  })
  const place = live ? audios.indexOf(live) : -1
  const queue = place >= 0 ? audios.slice(place) : []
  speechToken += 1
  speechBusy = false
  document.querySelectorAll("#cue audio").forEach((item) => { if (!isCuePlayer(item)) item.pause() })
  if (window.pianxi.stopLiveScript) window.pianxi.stopLiveScript().catch(() => {})
  const start = queue.length && queue[0].ended ? 1 : 0
  if (!queue.length || start >= queue.length) {
    speechHold = null
    document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
    resetReadButton()
    return
  }
  speechHold = { list: queue, index: start }
  const section = queue[start].closest("section")
  document.querySelectorAll("#cue section.is-reading").forEach((item) => item.classList.remove("is-reading"))
  if (section) section.classList.add("is-reading")
  setCueReadLabel(document.querySelector("#live-pause"), "继续")
  paintLectureMotion()
}

function nextSpokenAudio() {
  const hold = speechHold
  const listed = hold && hold.list && hold.list[hold.index]
  if (listed && listed.isConnected && (listed.currentSrc || listed.src) && !listed.ended) {
    const section = listed.closest("section")
    return { audio: listed, after: section ? Number(section.dataset.index) - 1 : -1 }
  }
  const audios = visibleCueAudios()
  const afterHeld = hold && Number.isInteger(hold.after) ? hold.after : null
  if (afterHeld != null) {
    const upcoming = audios.find((audio) => {
      const section = audio.closest("section")
      return section && Number(section.dataset.index) > afterHeld && !audio.ended
    })
    return { audio: upcoming || null, after: afterHeld }
  }
  const reading = document.querySelector("#cue .cue-list section.is-reading audio")
  if (reading && reading.isConnected && !reading.ended && (reading.currentSrc || reading.src)) {
    const section = reading.closest("section")
    return { audio: reading, after: section ? Number(section.dataset.index) - 1 : -1 }
  }
  const mid = audios.find((audio) => !audio.ended && audio.currentTime > 0.05)
  if (mid) {
    const section = mid.closest("section")
    return { audio: mid, after: section ? Number(section.dataset.index) - 1 : -1 }
  }
  const ended = audios.filter((audio) => audio.ended)
  const last = ended.length ? ended[ended.length - 1] : null
  const after = last && last.closest("section") ? Number(last.closest("section").dataset.index) : -1
  const upcoming = audios.find((audio) => {
    const section = audio.closest("section")
    return section && Number(section.dataset.index) > after && !audio.ended
  })
  return { audio: upcoming || null, after }
}

function unsaidBlocks(after) {
  if (!opened) return []
  return [...document.querySelectorAll("#cue .cue-list section")].flatMap((section) => {
    const index = Number(section.dataset.index)
    if (!Number.isInteger(index) || index <= after) return []
    const audio = section.querySelector("audio")
    if (audio && (audio.currentSrc || audio.src)) return []
    const block = opened.script && opened.script[index]
    const text = String((block && block.t) || "").trim()
    if (!text) return []
    return [{ index, text }]
  })
}

function resumeSpeech() {
  const start = nextSpokenAudio()
  const blocks = unsaidBlocks(start.after)
  replyBlocking = false
  if (replyMark && replyMark.audio) delete replyMark.audio.dataset.replyHold
  replyMark = null
  const audios = start.audio ? visibleCueAudios() : []
  const place = start.audio ? audios.indexOf(start.audio) : -1
  const playable = place >= 0 ? audios.slice(place).filter((audio) => !audio.ended) : []
  if (!playable.length && !blocks.length) {
    ensureContinuingFeed([])
    continueLecture()
    return
  }
  let feed = speechFeed
  if (!feed) {
    feed = {
      token: speechToken,
      playlist: playable.slice(),
      order: [],
      orderCursor: 0,
      pending: new Map(),
      waiting: [],
      extend: true,
      free: true,
      capped: !!(opened && opened.script && opened.script.length >= 800),
      reading: false,
      synthDone: true,
      extending: false,
      misses: 0,
      missedAt: -1,
      skipped: new Set(),
      placed: new Set(),
      off: null,
    }
    speechFeed = feed
    feed.off = window.pianxi.onLiveSpeech(acceptSpeech)
  }
  playable.forEach((audio) => { if (!feed.playlist.includes(audio)) feed.playlist.push(audio) })
  const known = new Set(feed.order)
  blocks.forEach((block) => {
    if (known.has(block.index)) return
    known.add(block.index)
    feed.waiting.push(block)
    feed.order.push(block.index)
  })
  const at = playable.length ? Math.max(0, feed.playlist.indexOf(playable[0])) : feed.playlist.length
  runSpeech(feed.playlist, at, false)
  resumeLectureClock()
  if (feed.waiting.length) speakWaiting()
}

function haltSpeech() {
  pauseLooseSpeech()
  closeSpeechFeed()
  speechHold = null
  replyBlocking = false
  speechWake = null
  speechToken += 1
  speechBusy = false
  document.querySelectorAll("#cue .cue-list audio[data-reply-hold]").forEach((audio) => delete audio.dataset.replyHold)
  const replyAudio = document.querySelector("#live-reply-audio")
  if (replyAudio) replyAudio.pause()
  document.querySelectorAll("#cue audio").forEach((audio) => { if (!isCuePlayer(audio)) audio.pause() })
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  if (window.pianxi.stopLiveScript) window.pianxi.stopLiveScript().catch(() => {})
  resetReadButton()
}

function varySpeech(audio) {
  let stopped = false
  let rate = 1
  let volume = 0.72
  let rateTarget = 1
  let volumeTarget = 0.72
  let rateTimer = 0
  let volumeTimer = 0
  let loud = Math.random() < 0.5
  function aimRate() {
    if (stopped) return
    rateTarget = 0.86 + Math.random() * 0.28
    rateTimer = window.setTimeout(aimRate, 700 + Math.random() * 1500)
  }
  function aimVolume() {
    if (stopped) return
    loud = !loud
    volumeTarget = loud ? 0.96 + Math.random() * 0.04 : 0.42 + Math.random() * 0.1
    volumeTimer = window.setTimeout(aimVolume, 2400 + Math.random() * 1600)
  }
  function frame() {
    if (stopped) return
    rate += (rateTarget - rate) * 0.12
    const pull = volumeTarget > volume ? 0.028 : 0.016
    volume += (volumeTarget - volume) * pull
    audio.playbackRate = rate
    audio.volume = volume
    window.requestAnimationFrame(frame)
  }
  audio.preservesPitch = true
  audio.volume = volume
  aimRate()
  aimVolume()
  frame()
  return () => {
    stopped = true
    window.clearTimeout(rateTimer)
    window.clearTimeout(volumeTimer)
    audio.playbackRate = 1
    audio.volume = 1
  }
}

function driveCueAudio(audio) {
  audio.dataset.cueDrive = "1"
  const pending = audio.play()
  if (pending && pending.catch) pending.catch(() => { delete audio.dataset.cueDrive })
  return pending
}

function followingCueAudios(audio) {
  const audios = [...document.querySelectorAll("#cue .cue-list section audio")]
    .filter((item) => item.currentSrc || item.src)
  const place = audios.indexOf(audio)
  if (place < 0) return []
  return audios.slice(place + 1)
}

function ensureContinuingFeed(list) {
  if (speechFeed) {
    if (list && list.length && speechFeed.playlist !== list) {
      list.forEach((audio) => { if (audio && !speechFeed.playlist.includes(audio)) speechFeed.playlist.push(audio) })
    }
    return speechFeed
  }
  const feed = {
    token: speechToken,
    productId: opened && opened.id || "",
    playlist: (list || []).slice(),
    order: [],
    orderCursor: 0,
    pending: new Map(),
    waiting: [],
    extend: true,
    free: true,
    capped: !!(opened && opened.script && opened.script.length >= 800),
    reading: false,
    synthDone: true,
    extending: false,
    misses: 0,
    missedAt: -1,
    skipped: new Set(),
    placed: new Set(),
    off: null,
  }
  speechFeed = feed
  feed.off = window.pianxi.onLiveSpeech(acceptSpeech)
  return feed
}

function continueAfterSolo(audio, feedAtClick) {
  if (speechBusy) return
  const rest = followingCueAudios(audio)
  const live = speechFeed
  if (feedAtClick && live !== feedAtClick) return
  if (!rest.length) {
    ensureContinuingFeed(live && live.playlist)
    noteLectureAdvance()
    return
  }
  if (live && live.playlist) {
    let place = live.playlist.indexOf(rest[0])
    if (place < 0) {
      const extra = rest.filter((item) => live.playlist.indexOf(item) < 0)
      if (!extra.length) return
      place = live.playlist.length
      live.playlist.push(...extra)
    }
    runSpeech(live.playlist, place, true)
    return
  }
  const feed = ensureContinuingFeed(rest)
  runSpeech(feed.playlist, 0, true)
}

function soloCueAudio(audio) {
  speechWake = null
  speechToken += 1
  speechBusy = false
  speechHold = null
  const feed = speechFeed
  if (feed) {
    feed.token = speechToken
    feed.reading = false
  }
  audio.addEventListener("ended", () => {
    continueAfterSolo(audio, feed)
  }, { once: true })
  document.querySelectorAll("#cue .cue-list audio[data-reply-hold]").forEach((item) => {
    delete item.dataset.replyHold
  })
  const replyAudio = document.querySelector("#live-reply-audio")
  if (replyAudio && replyAudio !== audio) {
    replyAudio.pause()
    try { replyAudio.currentTime = 0 } catch {}
  }
  document.querySelectorAll("#cue .cue-list audio").forEach((item) => {
    if (item === audio) return
    item.pause()
    try { item.currentTime = 0 } catch {}
  })
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  const section = audio.closest("section")
  if (section) {
    section.classList.add("is-reading")
    revealCue(section)
  }
  resetReadButton()
}

function bindCueSolo() {
  const cue = document.querySelector("#cue")
  if (!cue || cue.dataset.soloCue === "1") return
  cue.dataset.soloCue = "1"
  cue.addEventListener("play", (event) => {
    const audio = event.target
    if (!audio || audio.tagName !== "AUDIO" || !audio.closest(".cue-list")) return
    if (audio.dataset.cueDrive === "1") {
      delete audio.dataset.cueDrive
      return
    }
    soloCueAudio(audio)
  }, true)
  cue.addEventListener("ended", (event) => {
    const audio = event.target
    if (!audio || audio.tagName !== "AUDIO" || !audio.closest(".cue-list") || speechBusy) return
    const section = audio.closest("section")
    if (section) section.classList.remove("is-reading")
  }, true)
}

function playCueAudio(audio) {
  return new Promise((resolve) => {
    let settled = false
    const stopVary = varySpeech(audio)
    function finish() {
      if (settled) return
      settled = true
      stopVary()
      audio.removeEventListener("ended", finish)
      audio.removeEventListener("pause", onPause)
      resolve()
    }
    function onPause() {
      if (audio.dataset.replyHold || replyBlocking) return
      if (!audio.ended) finish()
    }
    audio.addEventListener("ended", finish)
    audio.addEventListener("pause", onPause)
    document.querySelectorAll("#cue .cue-list audio").forEach((item) => {
      if (item === audio || item.paused) return
      item.pause()
    })
    const pending = driveCueAudio(audio)
    const started = pending && pending.then ? pending.then(() => {
      if (!audio.paused || audio.ended) return
      if (audio.dataset.replyHold || replyBlocking) return
      finish()
    }, finish) : null
    if (!started && (audio.paused || audio.ended)) finish()
  })
}

function sentenceEndRatio(text, time, duration) {
  const body = String(text || "").replace(/\s+/g, "")
  if (!body || !Number.isFinite(duration) || duration <= 0) return 1
  const ends = []
  const re = /[。！？!?；;…]+/g
  let match
  while ((match = re.exec(body))) ends.push(match.index + match[0].length)
  if (!ends.length || ends[ends.length - 1] < body.length) ends.push(body.length)
  const at = Math.min(body.length - 1, Math.max(0, Math.floor(body.length * time / duration)))
  const endChars = ends.find((n) => n > at) || body.length
  return endChars / body.length
}

function waitPlayingSentence(audio) {
  return new Promise((resolve) => {
    if (!audio || audio.ended || audio.paused) {
      resolve()
      return
    }
    const section = audio.closest("section")
    const text = section && section.querySelector("p") ? section.querySelector("p").textContent : ""
    const duration = audio.duration
    const ratio = sentenceEndRatio(text, audio.currentTime || 0, duration)
    const endAt = Number.isFinite(duration) && duration > 0 ? duration * ratio : null
    const untilEnd = endAt == null || endAt >= duration - 0.2
    let settled = false
    function finish() {
      if (settled) return
      settled = true
      window.clearInterval(timer)
      audio.removeEventListener("ended", finish)
      audio.removeEventListener("pause", onPause)
      resolve()
    }
    function onPause() {
      if (!audio.ended) finish()
    }
    const timer = window.setInterval(() => {
      if (audio.ended || audio.paused) finish()
      else if (!untilEnd && endAt != null && audio.currentTime + 0.06 >= endAt) finish()
    }, 50)
    audio.addEventListener("ended", finish)
    audio.addEventListener("pause", onPause)
  })
}

function holdLecture() {
  replyBlocking = true
  const audio = document.querySelector("#cue .cue-list section.is-reading audio")
  if (audio && !audio.ended) {
    replyMark = { audio, time: audio.currentTime || 0, duration: audio.duration || 0 }
    audio.dataset.replyHold = "1"
    return resumeHeldLecture
  }
  replyMark = null
  return () => {
    replyBlocking = false
    wakeSpeech()
  }
}

function resumeHeldLecture() {
  replyBlocking = false
  const mark = replyMark
  replyMark = null
  const audio = mark && mark.audio
  if (audio) delete audio.dataset.replyHold
  const section = audio && audio.closest("section")
  if (section) section.classList.remove("is-reading")
  const feed = speechFeed
  let place = feed && feed.playlist && audio && audio.isConnected ? feed.playlist.indexOf(audio) : -1
  if (place < 0) place = Math.max(0, speechAt)
  const next = feed && feed.playlist ? Math.min(place + 1, feed.playlist.length) : place + 1
  const token = speechToken
  const ended = !!(audio && audio.ended)
  if (speechBusy && audio && !ended) audio.dispatchEvent(new Event("pause"))
  queueMicrotask(() => {
    if (speechToken !== token) return
    if (speechWake) {
      wakeSpeech()
      return
    }
    if (speechBusy && speechAt !== place) return
    if (!feed || !feed.playlist) {
      wakeSpeech()
      return
    }
    runSpeech(feed.playlist, next, false)
  })
}

function takeReadySpeech(feed) {
  if (!feed) return
  while (feed.orderCursor < feed.order.length) {
    const index = feed.order[feed.orderCursor]
    if ((feed.placed && feed.placed.has(index)) || (feed.skipped && feed.skipped.has(index))) {
      feed.orderCursor += 1
      continue
    }
    if (!feed.pending.has(index)) break
    feed.playlist.push(feed.pending.get(index))
    feed.pending.delete(index)
    feed.orderCursor += 1
  }
}

function wakeSpeech() {
  const wake = speechWake
  speechWake = null
  if (wake) wake()
}

function playReplyAudio(url) {
  const audio = document.querySelector("#live-reply-audio")
  const lecture = replyMark && replyMark.audio
  return waitPlayingSentence(lecture).then(() => new Promise((resolve) => {
    let settled = false
    const pausedForReply = lecture && lecture.isConnected && !lecture.ended && !lecture.paused && !speechHold
    if (pausedForReply) lecture.pause()
    const stopVary = varySpeech(audio)
    function finish(completed) {
      if (settled) return
      settled = true
      stopVary()
      audio.removeEventListener("ended", onEnd)
      audio.removeEventListener("pause", onPause)
      resolve(completed)
    }
    function onEnd() { finish(true) }
    function onPause() { if (!audio.ended) finish(false) }
    function miss() {
      replyBlocking = false
      if (lecture) delete lecture.dataset.replyHold
      if (pausedForReply && lecture.paused && !lecture.ended) {
        const again = lecture.play()
        if (again && again.catch) again.catch(() => {})
      } else wakeSpeech()
      finish(false)
    }
    audio.addEventListener("ended", onEnd)
    audio.addEventListener("pause", onPause)
    audio.src = url
    audio.play().then(() => {}, miss)
  }))
}

function replyDraft() {
  const note = document.querySelector("#live-reply-input").value.trim()
  if (!opened) return null
  const script = (opened.script || [])
    .map((block) => `${block.k}：${String(block.t || "").trim()}`)
    .filter((line) => line.length > 1)
    .join("\n")
    .slice(0, 1200)
  return {
    note,
    name: opened.name || "",
    category: opened.category || "",
    brief: opened.brief || "",
    script,
  }
}

function openReplyBox() {
  dismissCueBox(document.querySelector("#live-steer-box"))
  dismissCueBox(document.querySelector("#live-interact-box"))
  dismissCueBox(document.querySelector("#live-grab-box"))
  dismissCueBox(document.querySelector("#live-picture-box"))
  dismissCueBox(document.querySelector("#live-lens-box"))
  const box = document.querySelector("#live-reply-box")
  if (!box || (!box.hidden && !box.classList.contains("is-leaving"))) return
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeReplyBox() {
  const box = document.querySelector("#live-reply-box")
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
  }, { once: true })
}

function bindReplyPresets(form) {
  if (!form || form.dataset.replyPreset === "1") return
  form.dataset.replyPreset = "1"
  form.addEventListener("click", (event) => {
    const button = event.target.closest(".cue-reply-preset")
    if (!button || !form.contains(button)) return
    const input = form.querySelector("#live-reply-input")
    if (!input) return
    input.value = button.textContent.trim()
    input.focus()
  })
}

bindReplyPresets(document.querySelector("#live-reply-box"))

const INTERACT_ANGLES = [
  "刚进来的朋友，先点个关注",
  "小黄车里就能下单",
  "这款在家里用得上，很有性价比",
  "新来的朋友别划走",
  "想要的去小黄车拍",
  "点个关注，上新还能看见",
]

let interactLaterTicket = 0
let interactNowTicket = 0
let interactTimer = 0
let interactDue = 0
let interactLaterOn = false
let interactRound = null

function clearInteractTimer() {
  if (interactTimer) window.clearInterval(interactTimer)
  interactTimer = 0
  interactDue = 0
}

function interactStill(ticket, mode) {
  if (mode === "now") return ticket === interactNowTicket
  return ticket === interactLaterTicket
}

function paintSideLive() {
  const interact = document.querySelector("#live-interact")
  const steer = document.querySelector("#live-steer")
  if (interact) {
    const talking = interact.getAttribute("aria-pressed") === "true" || grabLaterOn
    interact.classList.toggle("is-live", talking)
  }
  if (steer) steer.classList.toggle("is-live", steer.getAttribute("aria-pressed") === "true")
}

function paintButtonLabel(button, text, icon) {
  if (!button) return
  button.dataset.icon = icon
  let label = button.querySelector(".cue-read-label")
  if (!label) {
    const mark = button.querySelector(".icon")
    button.textContent = ""
    if (mark) button.append(mark)
    label = document.createElement("span")
    label.className = "cue-read-label"
    button.append(label)
  }
  label.textContent = text
  if (typeof decorateIcon === "function") decorateIcon(button)
}

function paintInteractChoices() {
  const later = document.querySelector("#live-interact-later")
  const button = document.querySelector("#live-interact")
  if (!later || !button) return
  const on = button.getAttribute("aria-pressed") === "true"
  paintButtonLabel(later, on ? "停掉随机互动" : "随机时间互动", on ? "stop" : "clock")
  paintSideLive()
}

function interactMinutes() {
  const input = document.querySelector("#live-interact-minutes")
  const raw = Number(input && input.value)
  const minutes = Number.isFinite(raw) ? Math.round(raw) : 1
  return Math.min(120, Math.max(1, minutes || 1))
}

function interactWaitMs() {
  const base = interactMinutes() * 60000
  return Math.round(base * (0.75 + Math.random() * 0.5))
}

function interactWaitText(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 90) return `${seconds} 秒`
  return `${Math.max(1, Math.round(seconds / 60))} 分钟`
}

function rollInteractCount(windowMs) {
  const wanted = 1 + Math.floor(Math.random() * 3)
  const fit = Math.max(1, Math.floor(windowMs / 12000))
  return Math.min(wanted, fit)
}

function interactMoments(windowMs, count) {
  const gap = 12000
  const fit = Math.max(1, Math.min(count, Math.floor(windowMs / gap) || 1))
  const moments = []
  for (let i = 0; i < fit; i += 1) {
    const from = 2000 + i * gap
    const to = Math.max(from + 1, windowMs - (fit - 1 - i) * gap)
    moments.push(from + Math.floor(Math.random() * (to - from)))
  }
  moments.sort((a, b) => a - b)
  return moments
}

function beginInteractRound(ticket) {
  clearInteractTimer()
  const windowMs = interactWaitMs()
  const start = Date.now()
  const moments = interactMoments(windowMs, rollInteractCount(windowMs)).map((offset) => start + offset)
  interactLaterOn = true
  interactDue = start + windowMs
  interactRound = {
    ticket,
    until: start + windowMs,
    moments,
    next: 0,
    sending: false,
    count: moments.length,
  }
  interactTimer = window.setInterval(() => { pumpInteract() }, 1000)
  return { window: windowMs, count: moments.length }
}

function pumpInteract() {
  const round = interactRound
  if (!round || !interactLaterOn || round.ticket !== interactLaterTicket) return
  if (round.sending) return
  const now = Date.now()
  if (round.next < round.moments.length) {
    if (now < round.moments[round.next]) return
    round.sending = true
    sendInteract(round.ticket, "later")
    return
  }
  if (now < round.until) return
  const next = beginInteractRound(round.ticket)
  showToast(`下一轮大约 ${interactWaitText(next.window)}，这一轮发 ${next.count} 条。`)
}

function noteInteractSent(ticket) {
  const round = interactRound
  if (!round || round.ticket !== ticket) return
  round.sending = false
  round.next += 1
}

async function sendInteract(ticket, mode) {
  if (!packReady) {
    ensureBrowserPack(true)
    return
  }
  if (!interactStill(ticket, mode)) {
    if (mode === "later") noteInteractSent(ticket)
    return
  }
  if (mode === "later" && !interactLaterOn) {
    noteInteractSent(ticket)
    return
  }
  if (!window.pianxi || !window.pianxi.writeLiveInteract) {
    if (mode === "later") noteInteractSent(ticket)
    return
  }
  if (mode === "later") showToast("到时间了，正在写一句。")
  const angle = INTERACT_ANGLES[Math.floor(Math.random() * INTERACT_ANGLES.length)]
  const payload = {
    angle,
    name: opened && opened.name || "",
    category: opened && opened.category || "商品",
  }
  try {
    const written = await window.pianxi.writeLiveInteract(payload)
    if (!interactStill(ticket, mode)) {
      if (mode === "later") noteInteractSent(ticket)
      return
    }
    const line = written && String(written.text || "").trim()
    if (line.length < 2) throw new Error("这一句没有写好。")
    const request = window.pianxi.liveShelf
      ? window.pianxi.liveShelf({ action: "interact", text: line, name: "互动" })
      : null
    if (!request || !request.then) {
      paintInteractChoices()
      showToast("浏览器里的中控台还没连上。")
      if (mode === "later") noteInteractSent(ticket)
      return
    }
    const result = await request
    if (!interactStill(ticket, mode)) {
      if (mode === "later") noteInteractSent(ticket)
      return
    }
    paintInteractChoices()
    if (!result || result.ok === false) {
      showToast(shelfToast(result) || "这一句没有发出去。")
      if (mode === "later") noteInteractSent(ticket)
      return
    }
    showToast(shelfToast(result) || "已经发到中控台的直播互动。")
    if (mode === "later") noteInteractSent(ticket)
  } catch (error) {
    if (!interactStill(ticket, mode)) {
      if (mode === "later") noteInteractSent(ticket)
      return
    }
    paintInteractChoices()
    toastError(error, "这一句没有发出去。")
    if (mode === "later") noteInteractSent(ticket)
  }
}

function openInteractBox() {
  dismissCueBox(document.querySelector("#live-steer-box"))
  dismissCueBox(document.querySelector("#live-picture-box"))
  dismissCueBox(document.querySelector("#live-lens-box"))
  dismissCueBox(document.querySelector("#live-reply-box"))
  const box = document.querySelector("#live-interact-box")
  if (!box || (!box.hidden && !box.classList.contains("is-leaving"))) return
  paintInteractChoices()
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeInteractBox() {
  const box = document.querySelector("#live-interact-box")
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
  }, { once: true })
}

function restorePoppedInteract() {
  if (!document.body.classList.contains("is-stage-out")) return
  const steer = document.querySelector("#live-steer-box")
  const grab = document.querySelector("#live-grab-box")
  if (steer && !steer.hidden) return
  if (grab && !grab.hidden) return
  openInteractBox()
}

function showcaseSourceStill(product) {
  const clips = product && Array.isArray(product.clipList) ? product.clipList : []
  return clips.find((item) => item && item.path && item.url && clipStillFile(item.path)) || null
}

function showcaseRefPool(product) {
  const designs = (product && Array.isArray(product.designList) ? product.designList : []).filter((item) => item && item.path && item.url && clipStillFile(item.path))
  if (!designs.length) return []
  const pool = []
  const seen = new Set()
  const push = (item) => {
    if (!item || !item.path || seen.has(item.path)) return
    seen.add(item.path)
    pool.push(item)
  }
  designs.forEach(push)
  push(showcaseSourceStill(product))
  return pool
}

function showcaseRefPicked() {
  const host = document.querySelector("#live-showcase-refs")
  const grid = document.querySelector("#live-showcase-ref-grid")
  if (!host || host.hidden || !grid) return []
  return [...grid.querySelectorAll("input:checked")].map((input) => input.value).filter(Boolean)
}

function syncShowcaseRefs() {
  const go = document.querySelector("#live-showcase-go")
  const host = document.querySelector("#live-showcase-refs")
  if (!go || showcaseBusy) return
  if (!host || host.hidden) {
    go.disabled = false
    return
  }
  go.disabled = showcaseRefPicked().length === 0
}

function paintShowcaseRefs(product) {
  const host = document.querySelector("#live-showcase-refs")
  const grid = document.querySelector("#live-showcase-ref-grid")
  const single = document.querySelector("#live-showcase-ref")
  const copy = document.querySelector("#live-showcase-copy")
  const pool = showcaseRefPool(product)
  const kept = new Set(showcaseRefPicked())
  if (host) host.hidden = pool.length === 0
  if (single) single.hidden = pool.length > 0
  if (copy) {
    copy.textContent = pool.length
      ? "先勾上参考图，再写要生成几张，或勾上宣传视频。下面已有的图，勾上后可以放进直播画面。"
      : "用中控台拉过来的这张产品图当参考。生成的竖版图会留在下面，勾上后再放进直播画面。"
  }
  if (!grid) return pool
  grid.replaceChildren(...pool.map((item, index) => {
    const shot = document.createElement("label")
    shot.className = "live-showcase-shot"
    const box = document.createElement("input")
    box.type = "checkbox"
    box.value = item.path
    box.checked = kept.size ? kept.has(item.path) : index === 0
    box.addEventListener("change", syncShowcaseRefs)
    const image = document.createElement("img")
    image.alt = ""
    image.src = item.url
    shot.append(box, image)
    return shot
  }))
  if (pool.length && !showcaseRefPicked().length) {
    const first = grid.querySelector("input")
    if (first) first.checked = true
  }
  syncShowcaseRefs()
  return pool
}

function showcaseChoice() {
  const input = document.querySelector("#live-showcase-count")
  const count = Math.round(Number(input && input.value))
  if (!Number.isFinite(count) || count < 0) return 0
  return Math.min(12, count)
}

function showcaseChosen(group, key, fallback) {
  const chosen = document.querySelector(`${group} button.is-chosen`)
  return (chosen && chosen.dataset[key]) || fallback
}

function showcaseStyle() {
  const value = showcaseChosen("#live-showcase-styles", "style", "show")
  return value === "design" || value === "home" ? value : "show"
}

function showcaseImageQuality() {
  const value = showcaseChosen("#live-showcase-image-quality", "quality", "2K")
  return value === "1K" || value === "1.5K" ? value : "2K"
}

function showcaseVideoQuality() {
  const value = showcaseChosen("#live-showcase-video-quality", "quality", "720p")
  return value === "1080p" || value === "4k" ? value : "720p"
}

function showcaseVideoSeconds() {
  const input = document.querySelector("#live-showcase-video-length")
  const value = Number(input && input.value)
  return [5, 10, 15, 20, 25, 30].includes(value) ? value : 5
}

function showcaseVideoLabel(value) {
  return value === "4k" ? "4K" : value
}

function showcaseVideoWish() {
  const input = document.querySelector("#live-showcase-video-wish")
  return String(input && input.value || "").trim().slice(0, 400)
}

function syncShowcaseVideoQuality(animate) {
  const field = document.querySelector("#live-showcase-video-options")
  const note = document.querySelector("#live-showcase-video-note")
  const on = !!(document.querySelector("#live-showcase-video") && document.querySelector("#live-showcase-video").checked)
  if (field) field.classList.toggle("is-off", !on)
  if (!note) return
  if (!on) {
    note.hidden = true
    note.classList.remove("is-in")
    return
  }
  const arrive = !!animate && note.hidden
  note.hidden = false
  if (!arrive || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
  note.classList.remove("is-in")
  void note.offsetWidth
  note.classList.add("is-in")
}

function paintShowcaseCost() {
  const node = document.querySelector("#live-showcase-cost")
  if (!node || !window.pianxi || !window.pianxi.estimateLiveShowcase) return
  const video = !!(document.querySelector("#live-showcase-video") && document.querySelector("#live-showcase-video").checked)
  const count = showcaseChoice()
  const quality = showcaseImageQuality()
  const resolution = showcaseVideoQuality()
  const resolutionLabel = showcaseVideoLabel(resolution)
  const seconds = showcaseVideoSeconds()
  if (!count && !video) {
    node.textContent = "先写上要生成几张，或勾上宣传视频。一次最多 12 张。"
    return
  }
  if (!count) {
    node.textContent = "正在算这一次的费用。"
    window.pianxi.estimateLiveShowcase({ count: 0, video: true, resolution, seconds }).then((quote) => {
      if (!node.isConnected || showcaseChoice() !== 0 || showcaseVideoQuality() !== resolution || showcaseVideoSeconds() !== seconds) return
      node.textContent = quote && quote.videoMoney
        ? `一条 ${seconds} 秒 ${resolutionLabel} 宣传视频，大约 ${quote.videoMoney}。确认后才会生成。`
        : "确认后才会生成。"
    }).catch(() => {
      node.textContent = "确认后才会生成。"
    })
    return
  }
  node.textContent = "正在算这一次的费用。"
  window.pianxi.estimateLiveShowcase({ count, video, resolution, seconds }).then((quote) => {
    if (!node.isConnected || showcaseChoice() !== count) return
    const checked = !!(document.querySelector("#live-showcase-video") && document.querySelector("#live-showcase-video").checked)
    if (checked !== video || showcaseVideoQuality() !== resolution || showcaseVideoSeconds() !== seconds) return
    if (quote && quote.videoMoney) {
      node.textContent = `${quote.count} 张 ${quality} 竖版展示图，大约 ${quote.imageMoney}。再加一条 ${seconds} 秒 ${resolutionLabel} 宣传视频，大约 ${quote.videoMoney}。一共大约 ${quote.money}。确认后才会生成。`
    } else {
      node.textContent = `${quote.count} 张 ${quality} 竖版展示图，大约 ${quote.imageMoney}。确认后才会生成。`
    }
  }).catch(() => {
    node.textContent = "确认后才会生成。"
  })
}

function showcasePicked() {
  return [...document.querySelectorAll("#live-showcase-grid input:checked")]
    .filter((input) => input.dataset.video !== "1")
    .map((input) => input.value)
    .filter(Boolean)
}

function showcaseVideoPicked() {
  return !!document.querySelector("#live-showcase-grid input[data-video='1']:checked")
}

function syncShowcaseAll() {
  const all = document.querySelector("#live-showcase-all")
  const boxes = [...document.querySelectorAll("#live-showcase-grid input")]
  const picked = boxes.filter((input) => input.checked).length
  const add = document.querySelector("#live-showcase-add")
  if (all) {
    all.checked = boxes.length > 0 && picked === boxes.length
    all.indeterminate = picked > 0 && picked < boxes.length
  }
  if (add) add.disabled = picked === 0
}

function showcaseRows(product) {
  const rows = (product && Array.isArray(product.designList) ? product.designList : [])
    .filter((item) => item && item.path && item.url)
    .map((item) => ({ ...item, video: false }))
  if (product && product.promoPath && product.promoUrl) {
    rows.unshift({ path: product.promoPath, url: product.promoUrl, name: "宣传视频", video: true })
  }
  return rows
}

function paintShowcaseResults(product, arrived) {
  const host = document.querySelector("#live-showcase-results")
  const grid = document.querySelector("#live-showcase-grid")
  if (!host || !grid) return
  const rows = showcaseRows(product)
  const add = document.querySelector("#live-showcase-add")
  host.hidden = rows.length === 0
  if (add) add.hidden = rows.length === 0
  if (!rows.length) {
    grid.replaceChildren()
    syncShowcaseAll()
    return
  }
  const fresh = arrived || new Set()
  const used = new Set((product && product.materialList || []).map((item) => item.path))
  grid.replaceChildren(...rows.map((item) => {
    const shot = document.createElement("label")
    shot.className = "live-showcase-shot"
    if (item.video) shot.classList.add("is-video")
    if (fresh.has(item.path) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) shot.classList.add("is-entering")
    const box = document.createElement("input")
    box.type = "checkbox"
    box.value = item.path
    if (item.video) box.dataset.video = "1"
    box.checked = fresh.has(item.path) || (!item.video && used.has(item.path))
    box.addEventListener("change", syncShowcaseAll)
    const media = document.createElement(item.video ? "video" : "img")
    media.alt = ""
    media.src = item.url
    if (item.video) {
      media.muted = true
      media.playsInline = true
      media.preload = "metadata"
      media.tabIndex = -1
    }
    const mark = document.createElement("span")
    if (item.video) {
      mark.className = "live-showcase-mark"
      mark.dataset.icon = "film"
      mark.textContent = "视频"
    }
    shot.append(box, media)
    if (item.video) shot.append(mark)
    return shot
  }))
  if (typeof mountIcons === "function") mountIcons(grid)
  syncShowcaseAll()
  if (fresh.size) window.setTimeout(() => grid.querySelectorAll(".is-entering").forEach((node) => node.classList.remove("is-entering")), 1200)
}

function applyShowcase(data) {
  if (!data || !data.opened) return
  if (Array.isArray(data.products)) products = data.products
  if (opened && opened.id === data.opened.id) opened = data.opened
  const index = liveLineup.findIndex((item) => item.id === data.opened.id)
  if (index >= 0) liveLineup[index] = data.opened
  showcaseArrive = new Set(Array.isArray(data.arrived) ? data.arrived : [])
  if (data.video && data.opened.promoPath) showcaseArrive.add(data.opened.promoPath)
  if (opened && opened.id === data.opened.id) {
    paintPictureList()
    paintShowcaseRefs(opened)
    paintShowcaseResults(opened, showcaseArrive)
  }
  window.setTimeout(() => {
    showcaseArrive = new Set()
  }, 1200)
}

let showcaseBusy = false

function openShowcase() {
  const dialog = document.querySelector("#live-showcase")
  const image = document.querySelector("#live-showcase-ref")
  const status = document.querySelector("#live-showcase-status")
  const go = document.querySelector("#live-showcase-go")
  if (!dialog || !image || !opened || showcaseBusy) return
  const pool = paintShowcaseRefs(opened)
  const reference = (pool[0]) || showcaseSourceStill(opened)
  if (!reference) {
    showToast("这个商品还没有可以当参考的产品图。")
    return
  }
  dialog.dataset.reference = reference.path
  dialog.dataset.product = opened.id
  if (!pool.length) {
    image.src = reference.url
    image.alt = opened.name || "当前产品图"
  }
  if (status) {
    status.hidden = true
    status.textContent = ""
  }
  if (go) go.disabled = false
  syncShowcaseVideoQuality()
  paintShowcaseCost()
  paintShowcaseResults(opened)
  openDialog(dialog)
}

async function runShowcase() {
  const dialog = document.querySelector("#live-showcase")
  const status = document.querySelector("#live-showcase-status")
  const go = document.querySelector("#live-showcase-go")
  if (!dialog || showcaseBusy || !dialog.dataset.product) return
  const pickedRefs = showcaseRefPicked()
  const references = pickedRefs.length ? pickedRefs : [dialog.dataset.reference].filter(Boolean)
  if (!references.length) {
    showToast("先勾上参考图。")
    return
  }
  const count = showcaseChoice()
  const video = !!(document.querySelector("#live-showcase-video") && document.querySelector("#live-showcase-video").checked)
  if (!count && !video) {
    showToast("先写上要生成几张，或勾上宣传视频。")
    return
  }
  showcaseBusy = true
  if (go) {
    go.disabled = true
    WaitFrame.start(go, { expect: Math.max(16, count * 18 + (video ? showcaseVideoSeconds() * 4 : 0)) })
  }
  if (status) {
    status.hidden = false
    status.textContent = count ? "正在画展示图。" : "正在生成宣传视频。"
  }
  const stop = window.pianxi.onLiveShowcase ? window.pianxi.onLiveShowcase((part) => {
    if (status && part && part.text) {
      status.hidden = false
      status.textContent = part.text
    }
  }) : () => {}
  try {
    const data = await window.pianxi.writeLiveShowcase({
      id: dialog.dataset.product,
      reference: references[0],
      references,
      count,
      video,
      style: showcaseStyle(),
      quality: showcaseImageQuality(),
      resolution: showcaseVideoQuality(),
      seconds: showcaseVideoSeconds(),
      note: video ? showcaseVideoWish() : "",
    })
    applyShowcase(data)
    if (status) {
      status.hidden = false
      status.textContent = data && data.warning
        ? data.warning
        : "已经存在本地。勾上要放进直播画面的。"
    }
    if (data && data.video) showToast("宣传视频也绑上了。")
    else if (data && data.warning) showToast(data.warning)
    if (go) await WaitFrame.finish(go)
  } catch (error) {
    if (go) WaitFrame.clear(go)
    toastError(error, "展示图没有生成。")
  }
  if (typeof stop === "function") stop()
  showcaseBusy = false
  if (go) go.disabled = false
  syncShowcaseRefs()
}

async function addShowcaseMaterials() {
  const dialog = document.querySelector("#live-showcase")
  const picked = showcasePicked()
  const videoOn = showcaseVideoPicked()
  const id = dialog && dialog.dataset.product
  if (!id || (!picked.length && !videoOn) || !window.pianxi || !window.pianxi.saveLive) {
    showToast("先勾上要放进去的图。")
    return
  }
  const button = document.querySelector("#live-showcase-add")
  if (button) button.disabled = true
  try {
    const have = new Set((opened && opened.materialList || []).map((item) => item.path))
    const next = [...have]
    for (const file of picked) {
      if (!next.includes(file)) next.push(file)
    }
    const data = await window.pianxi.saveLive(id, { materials: next })
    if (data && data.opened && opened && opened.id === data.opened.id) {
      opened = data.opened
      const index = liveLineup.findIndex((item) => item.id === data.opened.id)
      if (index >= 0) liveLineup[index] = data.opened
      paintPictureList()
      paintShowcaseResults(opened)
    }
    const added = picked.filter((file) => !have.has(file))
    const file = picked[0]
    if (file) {
      await ensureClipAccess([file])
      if (typeof dropStageCovers === "function") dropStageCovers()
      showStageStill(clipPreview(file))
    } else if (videoOn && opened && opened.promoUrl) {
      await swapLiveFilm(opened.promoUrl, {
        name: "产品宣传",
        url: opened.promoUrl,
        path: opened.promoPath || "",
        main: false,
        still: false,
        design: true,
      })
    }
    const stage = document.getElementById("stage")
    const gameOn = !!(stage && stage.classList.contains("is-game"))
    if (gameOn && picked.length && typeof window.placeGamePictures === "function") window.placeGamePictures(opened, picked)
    showToast(videoOn && !picked.length
      ? "宣传视频已经换到直播画面。"
      : gameOn
        ? (added.length ? `这 ${added.length} 张已经放进游戏。` : "勾上的图已经换进这一关。")
        : (added.length ? `这 ${added.length} 张已经放进直播画面。` : "勾上的图已经换到直播画面上。"))
  } catch (error) {
    toastError(error, "没有放进直播画面。")
  }
  syncShowcaseAll()
}

document.querySelector("#live-showcase")?.addEventListener("submit", (event) => {
  event.preventDefault()
  runShowcase()
})

document.querySelector("#live-showcase-count")?.addEventListener("input", () => {
  if (!showcaseBusy) paintShowcaseCost()
})

document.querySelector("#live-showcase")?.addEventListener("click", (event) => {
  const dialog = document.querySelector("#live-showcase")
  if (event.target.matches("[data-cancel]")) {
    if (dialog) closeDialog(dialog)
    if (showcaseBusy) showToast("还在生成，好了会绑到这个商品。")
    return
  }
  if (event.target === dialog && !showcaseBusy) closeDialog(dialog)
})

document.querySelector("#live-showcase-video")?.addEventListener("change", () => {
  syncShowcaseVideoQuality(true)
  if (!showcaseBusy) paintShowcaseCost()
})

document.querySelector("#live-showcase-styles")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-style]")
  if (!button) return
  button.parentElement.querySelectorAll("button").forEach((node) => node.classList.toggle("is-chosen", node === button))
})

document.querySelector("#live-showcase-image-quality")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-quality]")
  if (!button) return
  button.parentElement.querySelectorAll("button").forEach((node) => node.classList.toggle("is-chosen", node === button))
  if (!showcaseBusy) paintShowcaseCost()
})

document.querySelector("#live-showcase-video-quality")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-quality]")
  if (!button) return
  button.parentElement.querySelectorAll("button").forEach((node) => node.classList.toggle("is-chosen", node === button))
  if (!showcaseBusy) paintShowcaseCost()
})

document.querySelector("#live-showcase-video-length")?.addEventListener("change", () => {
  if (!showcaseBusy) paintShowcaseCost()
})

document.querySelector("#live-showcase-all")?.addEventListener("change", (event) => {
  const on = event.target.checked
  document.querySelectorAll("#live-showcase-grid input").forEach((input) => { input.checked = on })
  syncShowcaseAll()
})

document.querySelector("#live-showcase-add")?.addEventListener("click", () => {
  addShowcaseMaterials()
})

document.querySelector("#live-showcase-open")?.addEventListener("click", () => {
  openShowcase()
})

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  const dialog = document.querySelector("#live-showcase")
  if (!dialog || dialog.hidden || showcaseBusy) return
  closeDialog(dialog)
})

document.querySelector("#live-interact")?.addEventListener("click", () => {
  const box = document.querySelector("#live-interact-box")
  if (!box) return
  if (document.body.classList.contains("is-stage-out")) {
    openInteractBox()
    return
  }
  if (box.hidden || box.classList.contains("is-leaving")) openInteractBox()
  else closeInteractBox()
})

document.querySelector("#live-interact-box")?.addEventListener("submit", (event) => {
  event.preventDefault()
})

const interactMinutesInput = document.querySelector("#live-interact-minutes")
if (interactMinutesInput) {
  try {
    const saved = localStorage.getItem("liulang-interact-minutes")
    if (saved) interactMinutesInput.value = String(Math.min(120, Math.max(1, Math.round(Number(saved)) || 1)))
  } catch { /* 这次用一分钟 */ }
  interactMinutesInput.addEventListener("input", () => {
    try { localStorage.setItem("liulang-interact-minutes", String(interactMinutes())) } catch { /* 这次先留在框里 */ }
  })
}

document.querySelector("#live-interact-later")?.addEventListener("click", () => {
  const button = document.querySelector("#live-interact")
  if (button && button.getAttribute("aria-pressed") === "true") {
    interactLaterOn = false
    interactLaterTicket += 1
    interactRound = null
    clearInteractTimer()
    markCueLive("#live-interact", false)
    paintInteractChoices()
    showToast("互动停了。")
    return
  }
  if (!window.pianxi || !window.pianxi.writeLiveInteract) return
  interactLaterTicket += 1
  markCueLive("#live-interact", true)
  const round = beginInteractRound(interactLaterTicket)
  paintInteractChoices()
  closeInteractBox()
  showToast(`互动开了。这 ${interactWaitText(round.window)} 里随机发 ${round.count} 条。`)
})

document.querySelector("#live-interact-now")?.addEventListener("click", () => {
  if (!window.pianxi || !window.pianxi.writeLiveInteract) return
  interactNowTicket += 1
  closeInteractBox()
  showToast("正在写一句，写完就发到中控台。")
  sendInteract(interactNowTicket, "now")
})

let grabLaterOn = false
let grabTicket = 0
let grabTimer = 0
let grabDue = 0

function clearGrabTimer() {
  if (grabTimer) window.clearInterval(grabTimer)
  grabTimer = 0
  grabDue = 0
}

function paintGrabChoice() {
  const button = document.querySelector("#live-grab-later")
  paintSideLive()
  if (!button) return
  const on = grabLaterOn
  paintButtonLabel(button, on ? "停掉随机问答" : "随机问答", on ? "stop" : "help")
  button.setAttribute("aria-pressed", on ? "true" : "false")
}

function scheduleGrab() {
  clearGrabTimer()
  const ticket = grabTicket
  const wait = interactWaitMs()
  grabLaterOn = true
  grabDue = Date.now() + wait
  grabTimer = window.setInterval(() => {
    if (!grabLaterOn || ticket !== grabTicket || Date.now() < grabDue) return
    clearGrabTimer()
    pullGrab(ticket, "later")
  }, 1000)
  return wait
}

function paintQaAnswer(line) {
  const node = document.querySelector("#live-grab-answer")
  if (!node) return
  const text = String(line || "").trim()
  node.hidden = !text
  node.textContent = text
}

function showGrabbed(comments) {
  const list = document.querySelector("#live-grab-list")
  if (!list) return
  paintQaAnswer("")
  list.replaceChildren()
  const rows = Array.isArray(comments) ? comments : []
  if (!rows.length) {
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("div")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "user"
    const line = document.createElement("p")
    line.textContent = "回复框里还没有别人的话。"
    empty.append(mark, line)
    list.append(empty)
    if (typeof mountIcons === "function") mountIcons(empty)
  } else {
    for (const item of rows) {
      const row = document.createElement("article")
      row.className = "cue-grab-item"
      const name = document.createElement("strong")
      name.textContent = item && item.name || "观众"
      const body = document.createElement("p")
      body.textContent = item && item.text || ""
      row.append(name, body)
      list.append(row)
    }
  }
  openGrabBox()
}

let qaSerial = 900
let qaJob = 0

function nextQaIndex() {
  const index = qaSerial
  qaSerial += 1
  if (qaSerial > 998) qaSerial = 900
  return index
}

function qaStill(ticket, mode) {
  if (mode === "now") return true
  return grabLaterOn && ticket === grabTicket
}

let qaHeard = []

function qaViewerName(raw) {
  const name = String(raw || "").replace(/\s+/g, " ").trim().replace(/[：:]$/, "")
  const bare = name.replace(/^(问询|求补货|求讲解|粉丝)\s+/, "").trim()
  return bare || name
}

function qaNameAnswerable(raw) {
  const name = qaViewerName(raw)
  if (!name || name.indexOf("主播") === 0) return false
  return (name.match(/[\u3400-\u9fff]/g) || []).length >= 1
}

function qaLineKey(item) {
  const name = qaViewerName(item && item.name)
  const text = String(item && item.text || "").replace(/\s+/g, " ").trim()
  return name && text ? name + "\n" + text : ""
}

function qaUnheard(comments) {
  const seen = new Set(qaHeard.map((item) => qaLineKey(item)))
  return comments.filter((item) => {
    const key = qaLineKey(item)
    return key && !seen.has(key)
  })
}

function rememberQa(comments) {
  for (const item of comments) {
    const key = qaLineKey(item)
    if (!key || qaHeard.some((row) => qaLineKey(row) === key)) continue
    const name = qaViewerName(item && item.name)
    const text = String(item && item.text || "").replace(/\s+/g, " ").trim()
    qaHeard.push({ name, text: text.slice(0, 200) })
  }
  if (qaHeard.length > 40) qaHeard = qaHeard.slice(-40)
}

function qaPayload(comments) {
  const reading = document.querySelector("#cue .cue-list section.is-reading p")
  const recent = (opened && opened.script || [])
    .slice(-4)
    .map((block) => String(block && block.t || "").trim())
    .filter(Boolean)
    .join("\n")
  const names = new Set(comments.map((item) => qaViewerName(item && item.name)).filter(Boolean))
  const heard = qaHeard.filter((item) => names.has(item.name)).slice(-16)
  return {
    name: opened && opened.name || "",
    category: opened && opened.category || "商品",
    brief: opened && opened.brief || "",
    now: reading ? reading.textContent : "",
    script: recent,
    comments: comments.slice(0, 8),
    heard,
  }
}

function qaSpot() {
  const feed = speechFeed
  const section = document.querySelector("#cue .cue-list section.is-reading")
  const audio = section && section.querySelector("audio")
  if (feed && feed.playlist && audio) {
    const place = feed.playlist.indexOf(audio)
    if (place >= 0) return { at: place + 1, anchor: section, queue: feed.playlist }
  }
  if (speechHold && speechHold.list && speechHold.index >= 0) {
    const held = speechHold.list[speechHold.index]
    return { at: speechHold.index + 1, anchor: held && held.closest("section"), queue: speechHold.list }
  }
  if (feed && speechBusy && feed.playlist) {
    const at = Math.min(Math.max(speechAt, 0) + 1, feed.playlist.length)
    const prev = feed.playlist[Math.min(speechAt, feed.playlist.length - 1)]
    return { at, anchor: prev && prev.closest && prev.closest("section"), queue: feed.playlist }
  }
  return null
}

function spliceQaClip(line, url, index, quiet) {
  const spot = qaSpot()
  if (spot) spot.quiet = Boolean(quiet)
  if (spot && spot.queue) {
    insertCueSectionsAfter([{ k: "问答", t: line }], index, spot.anchor)
    const section = cueSection(index)
    if (!section) return
    const audio = section.querySelector("audio") || cueAudio(section, url, false)
    if (!audio.src && !audio.currentSrc) audio.src = url
    audio.dataset.qaInsert = "1"
    const place = Math.min(Math.max(spot.at, 0), spot.queue.length)
    spot.queue.splice(place, 0, audio)
    const feed = speechFeed
    if (feed && feed.playlist === spot.queue) {
      if (!feed.placed) feed.placed = new Set()
      feed.placed.add(index)
      wakeSpeech()
    }
    if (!spot.quiet) showToast("问答接上了。这句讲完就读。")
    return
  }
  const list = document.querySelector("#cue .cue-list")
  const section = buildCueSection({ k: "问答", t: line }, index, true)
  section.classList.add("is-steer")
  window.setTimeout(() => section.classList.remove("is-steer"), 2400)
  if (list) list.append(section)
  syncCueEmpty()
  const audio = cueAudio(section, url, false)
  audio.dataset.qaInsert = "1"
  keepFilmThroughSteer(audio)
  requestAnimationFrame(() => scrollSteerCue(index))
  playCueAudio(audio).catch(() => {})
  if (!quiet) showToast("问答接上了。")
}

function queueNextQa(ticket, quiet) {
  if (!grabLaterOn || ticket !== grabTicket) return
  const wait = scheduleGrab()
  paintGrabChoice()
  if (!quiet) showToast(`下一次大约 ${interactWaitText(wait)} 后再答。`)
}

function qaLeave(ticket, mode, job) {
  if (job === qaJob && qaStill(ticket, mode)) return false
  if (mode === "later" && grabLaterOn && ticket === grabTicket) queueNextQa(ticket)
  return true
}

async function pullGrab(ticket, mode) {
  if (!packReady) {
    ensureBrowserPack(true)
    return
  }
  if (stageGameOn()) {
    if (mode === "later") queueNextQa(ticket, true)
    return
  }
  if (!qaStill(ticket, mode)) return
  if (!window.pianxi || !window.pianxi.liveShelf || !window.pianxi.writeLiveQa) {
    showToast("浏览器里的中控台还没连上。")
    if (mode === "later") queueNextQa(ticket)
    return
  }
  if (!opened || !opened.name) {
    showToast("先选中正在讲的这款，问答才有着落。")
    if (mode === "later") queueNextQa(ticket)
    return
  }
  const job = ++qaJob
  showToast(mode === "later" ? "到时间了，正在抓别人的话。" : "正在抓回复框里的话。")
  try {
    const result = await window.pianxi.liveShelf({ action: "grab", name: "互动" })
    if (qaLeave(ticket, mode, job)) return
    if (!result || !result.reached || !Array.isArray(result.comments)) {
      showToast("浏览器里的中控台还没连上。")
      if (mode === "later") queueNextQa(ticket)
      return
    }
    const comments = result.comments.filter((item) => item && String(item.text || "").trim())
    const named = comments.filter((item) => qaNameAnswerable(item && item.name))
    if (mode !== "later") showGrabbed(named)
    if (!comments.length) {
      showToast("回复框里还没有别人的话。")
      if (mode === "later") queueNextQa(ticket)
      return
    }
    if (!named.length) {
      showToast("这轮的名字是符号或数字，先不答。")
      if (mode === "later") queueNextQa(ticket)
      return
    }
    const pending = qaUnheard(named)
    if (!pending.length) {
      showToast("还是同一类问题，这轮先不答。")
      if (mode === "later") queueNextQa(ticket)
      return
    }
    if (mode !== "later") showToast("正在按这款商品答一句。")
    const written = await window.pianxi.writeLiveQa(qaPayload(pending))
    if (qaLeave(ticket, mode, job)) return
    const line = written && String(written.text || "").trim()
    const spoken = (line.match(/[\u3400-\u9fff]/g) || []).length
    if (!written || written.skip || spoken < 4) {
      rememberQa(pending)
      showToast("还是同一类问题，这轮先不答。")
      if (mode === "later") queueNextQa(ticket)
      return
    }
    if (mode !== "later") paintQaAnswer(line)
    const index = nextQaIndex()
    const urls = await voiceAside([{ index, t: line }])
    if (qaLeave(ticket, mode, job)) return
    const url = urls.get(index) || ""
    if (!url) throw new Error("这句没有读出来。")
    rememberQa(pending)
    spliceQaClip(line, url, index, mode === "later")
    if (mode === "later") {
      queueNextQa(ticket, true)
      showToast(line, { hold: 7200, qa: true })
    }
  } catch (error) {
    if (qaLeave(ticket, mode, job)) return
    toastError(error, "这句没有答上。")
    if (mode === "later") queueNextQa(ticket)
  }
}

function openGrabBox() {
  dismissCueBox(document.querySelector("#live-interact-box"))
  dismissCueBox(document.querySelector("#live-grab-box"))
  dismissCueBox(document.querySelector("#live-steer-box"))
  dismissCueBox(document.querySelector("#live-picture-box"))
  dismissCueBox(document.querySelector("#live-lens-box"))
  const box = document.querySelector("#live-grab-box")
  if (!box) return
  if (!box.hidden && !box.classList.contains("is-leaving")) return
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeGrabBox() {
  const box = document.querySelector("#live-grab-box")
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    restorePoppedInteract()
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
    restorePoppedInteract()
  }, { once: true })
}

document.querySelector("#live-grab-later")?.addEventListener("click", () => {
  if (grabLaterOn) {
    grabLaterOn = false
    grabTicket += 1
    clearGrabTimer()
    paintGrabChoice()
    showToast("随机问答停了。")
    return
  }
  if (!window.pianxi || !window.pianxi.liveShelf || !window.pianxi.writeLiveQa) return
  grabTicket += 1
  const wait = scheduleGrab()
  paintGrabChoice()
  closeInteractBox()
  showToast(`随机问答开了。大约每 ${interactMinutes()} 分钟左右，抓别人的话，按眼前这款答一句。这一次大约 ${interactWaitText(wait)} 后答。`)
})

document.querySelector("#live-grab-now")?.addEventListener("click", () => {
  closeInteractBox()
  pullGrab(0, "now")
})

document.querySelector("#live-grab-box")?.addEventListener("click", (event) => {
  if (event.target.closest("[data-close]")) closeGrabBox()
})

document.querySelector("#live-grab-box")?.addEventListener("submit", (event) => {
  event.preventDefault()
})

document.querySelector("#live-reply-box [data-close]")?.addEventListener("click", () => {
  closeReplyBox()
})

document.querySelector("#live-steer")?.addEventListener("click", () => {
  const button = document.querySelector("#live-steer")
  if (button && button.getAttribute("aria-pressed") === "true") {
    stopSteerLive()
    showToast("调控停了。后面不再插，讲解接着走。")
    return
  }
  const box = document.querySelector("#live-steer-box")
  if (box.hidden || box.classList.contains("is-leaving")) openSteerBox()
  else closeSteerBox()
})

const steerInput = document.querySelector("#live-steer-input")
if (steerInput) {
  if (!steerInput.value) steerInput.value = steerDraft()
  steerInput.addEventListener("input", () => keepSteerDraft(steerInput.value))
}

document.querySelector("#live-steer-box [data-close]")?.addEventListener("click", () => {
  closeSteerBox()
})

const pictureButton = document.querySelector("#live-picture")
if (pictureButton) pictureButton.addEventListener("click", () => {
  const box = document.querySelector("#live-picture-box")
  if (!box) return
  if (box.hidden || box.classList.contains("is-leaving")) openPictureBox()
  else closePictureBox()
})

const lensButton = document.querySelector("#live-lens")
if (lensButton) lensButton.addEventListener("click", () => {
  const box = document.querySelector("#live-lens-box")
  if (!box) return
  if (box.hidden || box.classList.contains("is-leaving")) openLensBox()
  else closeLensBox()
})

const pictureClose = document.querySelector("#live-picture-box [data-close]")
if (pictureClose) pictureClose.addEventListener("click", () => {
  closePictureBox()
})

document.addEventListener("pointerdown", (event) => {
  if (event.target.closest(".cue-reply-box, .cue-side-actions, .cue-stage-toggles")) return
  closeReplyBox()
  closeInteractBox()
  closeGrabBox()
  closeSteerBox()
  closePictureBox()
  closeLensBox()
}, true)

document.querySelector("#live-picture-box").addEventListener("submit", (event) => {
  event.preventDefault()
  closePictureBox()
})

const STEER_TOPICS = ["样子", "吉祥寓意", "摆放位置", "好不好用", "使用变化", "发货情况", "尺寸大小", "价格", "产品本身", "典故"]
const STEER_ALLUSION = "接下来我给大家针对这款产品讲一个典故，大概是这样子的，我给大家讲一下。"
const STEER_BRIEFS = {
  样子: "围绕它的样子和吉祥寓意给大家去讲解。",
  吉祥寓意: "围绕它的样子和吉祥寓意给大家去讲解。",
  摆放位置: "围绕摆在家里哪里合适给大家讲。",
  好不好用: "围绕好不好用、省不省心给大家讲。",
  使用变化: "围绕用一段时间会怎样给大家讲。没有给到的周期和数字不要编。",
  发货情况: "发货就按商品资料里已经写的来讲，没写的发货时间不要编。",
  尺寸大小: "尺寸就按商品基本信息里已经写的来讲，不要另编一个尺寸。",
  价格: "价格只按商品资料里已经写的来讲，不要改成别的价钱。没写价格就不要报。",
  产品本身: "围绕这款商品本身来讲。讲清楚它是什么、适合谁、平时怎么用。没有给到的精确数字不要编。",
}

const STEER_TOPIC_WORDS = {
  样子: ["样子"],
  吉祥寓意: ["吉祥", "寓意"],
  摆放位置: ["摆放"],
  好不好用: ["好用", "养护"],
  使用变化: ["使用", "果期"],
  发货情况: ["发货"],
  尺寸大小: ["尺寸", "占地"],
}

function steerTopicBrief(label) {
  return STEER_BRIEFS[label] || ""
}

function steerTopicText(label) {
  const steers = (window.__productPhrases && window.__productPhrases.steers) || (opened && opened.steers) || []
  const lines = steers.filter((item) => item && item.k === label).map((item) => String(item.t || "").trim()).filter(Boolean)
  if (lines.length) return lines.join("\n\n")
  if (label === "典故") return STEER_ALLUSION
  const words = STEER_TOPIC_WORDS[label] || [label]
  if (!opened || !opened.script) return ""
  return opened.script.flatMap((block) => {
    const key = String(block.k || "")
    if (!words.some((word) => key.includes(word))) return []
    const text = String(block.t || "").trim()
    return text ? [text] : []
  }).join("\n\n")
}

function withoutSteerBlock(value, block) {
  const text = String(block || "").trim()
  const source = String(value || "")
  if (!text) return source.trim()
  const at = source.indexOf(text)
  if (at < 0) return source.trim()
  return `${source.slice(0, at)}${source.slice(at + text.length)}`.replace(/\n{3,}/g, "\n\n").trim()
}

function withSteerBlock(value, block) {
  const text = String(block || "").trim()
  const rest = withoutSteerBlock(value, text)
  return rest ? `${rest}\n\n${text}` : text
}

function steerAvoidOn() {
  const button = document.querySelector("#live-steer-avoid")
  return Boolean(button && button.getAttribute("aria-pressed") === "true")
}

function showSteerAvoid(note) {
  const line = document.querySelector("#live-steer-avoid-live")
  const text = line ? line.querySelector("span") : null
  const value = String(note || "").trim()
  window.__steerAvoidText = value
  if (!line || !text) return
  if (value.length < 2) {
    line.hidden = true
    text.textContent = ""
    return
  }
  text.textContent = `正在躲开：${value}`
  line.hidden = false
}

function syncSteerAvoidMode() {
  const on = steerAvoidOn()
  const input = document.querySelector("#live-steer-input")
  const note = document.querySelector("#live-steer-avoid-note")
  const submit = document.querySelector("#live-steer-box [type=submit]")
  if (note) note.hidden = !on
  if (submit) submit.textContent = on ? "躲开这些" : "讲这个"
  if (input) {
    input.placeholder = on
      ? "写下后面不要再讲的事。"
      : "点上面的方向，会把写好的话放进来。还可以再补几句。"
  }
}

async function saveSteerAvoid(note) {
  if (!opened || note.length < 2) {
    showToast("先写上要躲开的内容。")
    return
  }
  const saved = await window.pianxi.writeLiveContinue({
    name: opened.name,
    category: opened.category,
    brief: opened.brief,
    inserts: opened.inserts,
    script: opened.script,
    minutes: 60,
    steer: note,
    avoid: true,
  })
  showSteerAvoid((saved && saved.avoid) || note)
  const button = document.querySelector("#live-steer-avoid")
  if (button) button.setAttribute("aria-pressed", "false")
  const input = document.querySelector("#live-steer-input")
  if (input) input.value = ""
  document.querySelectorAll("#live-steer-topics .cue-steer-topic").forEach((item) => {
    item.setAttribute("aria-pressed", "false")
  })
  syncSteerAvoidMode()
  showToast("记下了。后面新写的讲解会躲开这些。")
  closeSteerBox()
}

document.querySelector("#live-steer-avoid")?.addEventListener("click", () => {
  const button = document.querySelector("#live-steer-avoid")
  const on = button.getAttribute("aria-pressed") === "true"
  button.setAttribute("aria-pressed", on ? "false" : "true")
  syncSteerAvoidMode()
})

document.querySelector("#live-steer-avoid-clear")?.addEventListener("click", async () => {
  const current = window.__steerAvoidText || ""
  if (current.length < 2) return
  const ok = await askConfirm("清掉规避", `清掉之后，后面新写的讲解不再躲开这些：${current}`, "清掉规避")
  if (!ok) return
  try {
    await window.pianxi.writeLiveContinue({
      clearAvoid: true,
      name: opened && opened.name,
      category: opened && opened.category,
      script: opened && opened.script,
    })
    showSteerAvoid("")
    showToast("已经清掉。后面的讲解不再躲开这些。")
  } catch (error) {
    toastError(error, "这次没有清掉。")
  }
})

document.querySelector("#live-steer-box")?.addEventListener("click", (event) => {
  const box = event.currentTarget
  const preset = event.target.closest(".cue-steer-preset")
  if (preset && box.contains(preset)) {
    const input = box.querySelector("#live-steer-input")
    const line = preset.querySelector("span")
    if (input && line) {
      input.value = line.textContent.trim()
      input.focus()
    }
    return
  }
  const topic = event.target.closest(".cue-steer-topic")
  if (!topic || !box.contains(topic)) return
  const input = box.querySelector("#live-steer-input")
  if (!input) return
  const label = topic.textContent.trim()
  const brief = steerTopicBrief(label)
  if (!input.value.trim() && brief) {
    input.value = brief
    topic.setAttribute("aria-pressed", "true")
    input.focus()
    return
  }
  const text = steerTopicText(label) || brief
  if (!text) {
    showToast("这一段还没有写好。")
    return
  }
  const on = topic.getAttribute("aria-pressed") === "true"
  if (on) {
    input.value = withoutSteerBlock(input.value, text)
    topic.setAttribute("aria-pressed", "false")
    return
  }
  input.value = withSteerBlock(input.value, text)
  topic.setAttribute("aria-pressed", "true")
  input.focus()
})

document.querySelector("#live-steer-box")?.addEventListener("submit", async (event) => {
  event.preventDefault()
  const input = document.querySelector("#live-steer-input")
  const lines = steerLines(input ? input.value : "")
  if (replyPlaying || speechAsking) return
  if (!opened) {
    showToast("先进直播间，再来插这段。")
    return
  }
  if (!lines.length) {
    showToast("先贴上要插的话。")
    return
  }
  speechAsking = true
  let settings
  let estimate
  let ok = false
  try {
    try {
      settings = await window.pianxi.getSettings()
      estimate = await window.pianxi.estimateLiveContinue({
        name: opened.name,
        category: opened.category,
        brief: opened.brief,
        inserts: opened.inserts,
        script: opened.script,
        minutes: 60,
        steer: lines[0],
        insert: true,
      })
    } catch (error) {
      toastError(error, "这一次没有估出来。")
      return
    }
    const cloned = String(settings.speechSpeaker || "").startsWith("S_")
    if (cloned && !settings.speechCloneKey) {
      showToast("还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。")
      return
    }
    if (!cloned && !settings.speechKey) {
      showToast("还没有 Agent Plan 的专属 Key。到设置里填上，再来读。")
      return
    }
    if (!settings.arkKey) {
      showToast("还没有方舟 API Key。到设置里填上，再来讲。")
      return
    }
    const bill = cloned ? "声音走豆包语音，按 3 元一万字另计。" : "声音从 Agent Plan 套餐额度里扣。"
    ok = await askCost(
      "插进这段",
      `这些话会留着，单品和轮播都用。开讲、讲过四五句，或者这一轮讲完的时候，随机抽一段，生成声音插进去，然后接着讲。一段大约 ${estimate.money}。${bill}确认后才会调用。`,
      { cancel: "先留着", ok: "确定" }
    )
  } finally {
    speechAsking = false
  }
  if (!ok) return
  if (input) keepSteerDraft(input.value)
  armSteerPool(lines)
  closeSteerBox()
  showToast("记下了。单品和轮播都会在开讲、讲过几句，或者这一轮讲完时，随机插一段。")
})

document.querySelector("#live-reply-box")?.addEventListener("submit", async (event) => {
  event.preventDefault()
  if (replyPlaying || speechAsking) return
  const draft = replyDraft()
  if (!draft || draft.note.length < 2) {
    showToast("先写上要回的意思。")
    return
  }
  const submit = event.currentTarget.querySelector("[type=submit]")
  speechAsking = true
  let settings
  let estimate
  let ok = false
  try {
    try {
      settings = await window.pianxi.getSettings()
      estimate = await window.pianxi.estimateLiveReply(draft)
    } catch (error) {
      toastError(error, "这一次没有估出来。")
      return
    }
    const cloned = String(settings.speechSpeaker || "").startsWith("S_")
    if (cloned && !settings.speechCloneKey) {
      showToast("还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。")
      return
    }
    if (!cloned && !settings.speechKey) {
      showToast("还没有 Agent Plan 的专属 Key。到设置里填上，再来读。")
      return
    }
    if (!settings.arkKey) {
      showToast("还没有方舟 API Key。到设置里填上，再来回。")
      return
    }
    const bill = cloned ? "声音走豆包语音，按 3 元一万字另计。" : "声音从 Agent Plan 套餐额度里扣。"
    ok = await askCost(
      "回复这一句",
      `先把你写的意思收成一句口播，大约 ${estimate.money}。${bill}确认后才会调用。`,
      { cancel: "先不回", ok: "发出去" }
    )
  } finally {
    speechAsking = false
  }
  if (!ok) return
  const token = speechToken
  const line = document.querySelector("#live-reply-line")
  submit.disabled = true
  try {
    WaitFrame.start(submit, { expect: 18 })
    const written = await window.pianxi.writeLiveReply(draft)
    line.hidden = false
    line.textContent = written.text
    const spoken = await window.pianxi.speakLiveReply(written.text)
    if (!spoken || !spoken.url) throw new Error("这一句没有读出声音。")
    const release = holdLecture()
    replyPlaying = true
    let completed = false
    try {
      completed = await playReplyAudio(spoken.url)
    } finally {
      replyPlaying = false
    }
    if (completed && replyMark && !speechHold) resumeHeldLecture()
    else if (completed && speechHold) resumeSpeech()
    else if (completed) release()
    else {
      replyBlocking = false
      if (replyMark && replyMark.audio) delete replyMark.audio.dataset.replyHold
      replyMark = null
    }
  } catch (error) {
    replyBlocking = false
    toastError(error, "这一句没有回出来。")
  } finally {
    try { await WaitFrame.finish(submit) } catch {}
    submit.disabled = false
  }
})

function lectureGoing() {
  if (lectureLeft() > 0) return true
  if (speechBusy || speechHold || speechFeed) return true
  return !!document.querySelector("#cue .cue-list section.is-reading")
}

document.querySelector("#live-pause").addEventListener("click", () => {
  if (remoteSpeechOff) return
  const replyAudio = document.querySelector("#live-reply-audio")
  if (replyPlaying && replyAudio && !replyAudio.paused) {
    replyAudio.pause()
    pauseSpeech()
    pauseLectureClock()
    return
  }
  if (speechHold) resumeSpeech()
  else {
    pauseSpeech()
    pauseLectureClock()
  }
})

bindCueSolo()

document.querySelector("#live-replay").addEventListener("click", () => {
  if (remoteSpeechOff) return
  if (stageGameOn()) {
    showToast("游戏里先不复述。")
    return
  }
  if (speechAsking) return
  const kept = keptCueAudios()
  if (!kept.length) {
    showToast("还没有现成的讲解声音。")
    return
  }
  speechHold = null
  playKeptSpeech(kept)
})

function lineupClockHeld() {
  return document.body.classList.contains("is-studio") && liveLineup.length > 1 && lectureEndsAt > Date.now()
}

function askHours() {
  if (!window.__allowClockRestart && lineupClockHeld()) {
    return Promise.resolve({
      duration: lectureLeft(),
      extend: speechFeed ? speechFeed.extend !== false : true,
    })
  }
  const dialog = document.querySelector("#live-hours")
  const extendBox = dialog.querySelector("#live-hour-extend")
  extendBox.checked = true
  openDialog(dialog)
  return new Promise((resolve) => {
    const form = dialog.querySelector("form")
    const cancel = dialog.querySelector("[data-cancel]")
    let settled = false
    function picked() {
      return {
        duration: 0,
        extend: extendBox.checked,
      }
    }
    async function finish(value) {
      if (settled) return
      settled = true
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onSubmit(event) {
      event.preventDefault()
      finish(picked())
    }
    function onCancel() { finish(null) }
    function onBackdrop(event) { if (event.target === dialog) onCancel() }
    function onKey(event) { if (event.key === "Escape") onCancel() }
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

let lectureClock = 0
let lectureEndsAt = 0
let lectureHeld = 0
let speechFeed = null

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (value) => String(value).padStart(2, "0")
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

function showLectureClock(text) {
  const node = document.querySelector("#live-clock")
  const wasHidden = node.hidden
  node.hidden = false
  const match = String(text).match(/(\d{2}):(\d{2}):(\d{2})/)
  const hour = node.querySelector("[data-part=h]")
  const minute = node.querySelector("[data-part=m]")
  const second = node.querySelector("[data-part=s]")
  if (match && hour && minute && second) {
    hour.textContent = match[1]
    minute.textContent = match[2]
    second.textContent = match[3]
  } else {
    node.textContent = text
  }
  node.classList.remove("is-out")
  if (!wasHidden || motionReduced()) return
  node.classList.remove("is-in")
  void node.offsetWidth
  node.classList.add("is-in")
}

function hideLectureClock() {
  const node = document.querySelector("#live-clock")
  if (!node || node.hidden) return
  if (motionReduced()) {
    node.classList.remove("is-in", "is-out")
    node.hidden = true
    return
  }
  node.classList.remove("is-in")
  node.classList.add("is-out")
  let done = false
  function finish() {
    if (done || !node.classList.contains("is-out")) return
    done = true
    node.removeEventListener("animationend", finish)
    node.classList.remove("is-out")
    node.hidden = true
  }
  node.addEventListener("animationend", finish)
  window.setTimeout(finish, 400)
}

function haltTicker() {
  window.clearInterval(lectureClock)
  lectureClock = 0
}

function stopLectureClock() {
  haltTicker()
  lectureEndsAt = 0
  lectureHeld = 0
  hideLectureClock()
}

function pauseLectureClock() {
  if (!lectureEndsAt) return
  lectureHeld = Math.max(0, lectureEndsAt - Date.now())
  haltTicker()
  lectureEndsAt = 0
  if (lectureHeld > 0) showLectureClock(`还剩 ${formatClock(lectureHeld)}`)
}

function resumeLectureClock() {
  if (!lectureHeld) return
  const ms = lectureHeld
  lectureHeld = 0
  startLectureClock(ms)
}

async function finishLectureClock() {
  lectureEndsAt = 0
  lectureHeld = 0
  haltTicker()
  closeSpeechFeed()
  const replyAudio = document.querySelector("#live-reply-audio")
  if (replyPlaying && replyAudio && !replyAudio.paused) replyAudio.pause()
  if (speechBusy) pauseSpeech()
  hideLectureClock()
  try {
    await window.pianxi.quitWebcastMate()
    showToast("时间到了，讲解已暂停，直播伴侣已关掉。")
  } catch (error) {
    toastError(error, "时间到了，讲解已暂停。直播伴侣没有关掉。")
  }
}

const LECTURE_MAX = 12 * 60 * 60 * 1000

function lectureLeft() {
  if (lectureEndsAt) return Math.max(0, lectureEndsAt - Date.now())
  return Math.max(0, lectureHeld)
}

function addLectureTime(ms) {
  if (!lectureGoing()) {
    showToast("还没开始讲解。")
    return false
  }
  const left = lectureLeft()
  if (left + ms > LECTURE_MAX) {
    showToast("加上之后最长 12 小时。")
    return false
  }
  if (!lectureEndsAt) {
    if (!left) {
      window.__allowClockRestart = true
      startLectureClock(ms)
      window.__allowClockRestart = false
      return true
    }
    lectureHeld += ms
    showLectureClock(`还剩 ${formatClock(lectureHeld)}`)
    return true
  }
  window.__allowClockRestart = true
  startLectureClock(left + ms)
  window.__allowClockRestart = false
  return true
}

function moreDuration() {
  const hourInput = document.querySelector("#live-more-h")
  const minuteInput = document.querySelector("#live-more-m")
  let hours = Math.floor(Number(hourInput.value))
  let minutes = Math.floor(Number(minuteInput.value))
  if (!Number.isFinite(hours) || hours < 0) hours = 0
  if (!Number.isFinite(minutes) || minutes < 0) minutes = 0
  hours += Math.floor(minutes / 60)
  minutes %= 60
  return (hours * 60 + minutes) * 60 * 1000
}

function askMoreTime() {
  const dialog = document.querySelector("#live-more-time")
  const hourInput = dialog.querySelector("#live-more-h")
  const minuteInput = dialog.querySelector("#live-more-m")
  hourInput.value = ""
  minuteInput.value = ""
  openDialog(dialog)
  return new Promise((resolve) => {
    const form = dialog.querySelector("form")
    const cancel = dialog.querySelector("[data-cancel]")
    const picks = [...dialog.querySelectorAll("[data-minutes]")]
    picks.forEach((button) => button.setAttribute("aria-pressed", "false"))
    let settled = false
    async function finish(value) {
      if (settled) return
      settled = true
      picks.forEach((button) => button.removeEventListener("click", onPick))
      hourInput.removeEventListener("input", onCustom)
      minuteInput.removeEventListener("input", onCustom)
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onPick(event) {
      const button = event.currentTarget
      const on = button.getAttribute("aria-pressed") === "true"
      picks.forEach((item) => item.setAttribute("aria-pressed", "false"))
      if (on) return
      button.setAttribute("aria-pressed", "true")
      hourInput.value = ""
      minuteInput.value = ""
    }
    function onCustom() {
      if (!hourInput.value && !minuteInput.value) return
      picks.forEach((button) => button.setAttribute("aria-pressed", "false"))
    }
    function onSubmit(event) {
      event.preventDefault()
      const selected = picks.find((button) => button.getAttribute("aria-pressed") === "true")
      const duration = selected ? Number(selected.dataset.minutes) * 60 * 1000 : moreDuration()
      if (duration > LECTURE_MAX) {
        showToast("加上之后最长 12 小时。")
        return
      }
      if (!duration) {
        showToast("先选一个时间。")
        return
      }
      finish(duration)
    }
    function onCancel() { finish(0) }
    function onBackdrop(event) { if (event.target === dialog) onCancel() }
    function onKey(event) { if (event.key === "Escape") onCancel() }
    picks.forEach((button) => button.addEventListener("click", onPick))
    hourInput.addEventListener("input", onCustom)
    minuteInput.addEventListener("input", onCustom)
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

function startLectureClock(ms) {
  if (!window.__allowClockRestart && lineupClockHeld()) return
  haltTicker()
  lectureHeld = 0
  const end = Date.now() + ms
  lectureEndsAt = end
  showLectureClock(`还剩 ${formatClock(ms)}`)
  lectureClock = window.setInterval(() => {
    const left = end - Date.now()
    if (left > 0) {
      showLectureClock(`还剩 ${formatClock(left)}`)
      return
    }
    haltTicker()
    finishLectureClock()
  }, 250)
}

function closeSpeechFeed() {
  const feed = speechFeed
  if (!feed) return
  speechFeed = null
  feed.extend = false
  feed.reading = false
  feed.extending = false
  if (feed.off) feed.off()
}

function audioWasHeard(audio) {
  if (!audio) return false
  if (audio.dataset.gaveUp === "1") return true
  if (audio.dataset.heard === "1") return true
  if (!audio.ended) return false
  const time = audio.currentTime || 0
  const duration = audio.duration || 0
  if (time > 0.2) return true
  return duration > 0.25 && time > duration * 0.6
}

function scriptSectionIndex(node) {
  const section = node && node.closest ? node.closest("section") : node
  const at = section && Number(section.dataset.index)
  return Number.isInteger(at) ? at : 9999
}

function earliestPlayable() {
  let best = null
  document.querySelectorAll("#cue .cue-list section").forEach((section) => {
    const at = Number(section.dataset.index)
    if (!Number.isInteger(at) || at > 799) return
    const audio = audioForProduct(section, opened && opened.id)
    if (audioWasHeard(audio)) return
    if (!best || at < best.at) best = { at, section, audio }
  })
  return best
}

function earliestUnheardScript() {
  let least = null
  document.querySelectorAll("#cue .cue-list section").forEach((section) => {
    const at = Number(section.dataset.index)
    if (!Number.isInteger(at) || at > 799) return
    if (audioWasHeard(section.querySelector("audio"))) return
    if (least == null || at < least) least = at
  })
  return least
}

function lectureTailReady() {
  const hole = earliestUnheardScript()
  if (hole == null) return true
  let max = null
  document.querySelectorAll("#cue .cue-list section").forEach((section) => {
    const at = Number(section.dataset.index)
    if (!Number.isInteger(at) || at > 799) return
    if (max == null || at > max) max = at
  })
  if (max == null) return true
  return hole >= max
}

function reclaimUnheardScript() {
  const feed = speechFeed
  if (!feed || !opened || reclaimUnheardScript.busy) return
  const hole = earliestUnheardScript()
  if (hole == null) return
  if (feed.reclaimAt === hole && Date.now() - (feed.reclaimWhen || 0) < 1500) return
  feed.reclaimAt = hole
  feed.reclaimWhen = Date.now()
  const extras = []
  const need = []
  document.querySelectorAll("#cue .cue-list section").forEach((section) => {
    const at = Number(section.dataset.index)
    if (!Number.isInteger(at) || at > 799 || at < hole) return
    const audio = section.querySelector("audio")
    if (audioWasHeard(audio)) return
    if (audio && (audio.currentSrc || audio.src)) {
      if (!feed.playlist.includes(audio)) extras.push(audio)
      return
    }
    const block = opened.script && opened.script[at]
    const body = section.querySelector("p")
    const text = String((block && block.t) || (body && body.textContent) || "").trim()
    if (!text) return
    if (!feed.waiting.some((item) => item.index === at)) need.push({ index: at, text })
    if (!feed.order.includes(at)) feed.order.push(at)
  })
  const holeSection = cueSection(hole)
  const holeAudio = holeSection && holeSection.querySelector("audio")
  const holeReady = holeAudio && (holeAudio.currentSrc || holeAudio.src) && !audioWasHeard(holeAudio)
  if (!holeReady) {
    if (need.length) {
      need.sort((a, b) => a.index - b.index)
      const known = new Set(feed.waiting.map((item) => item.index))
      need.forEach((item) => { if (!known.has(item.index)) feed.waiting.unshift(item) })
      feed.waiting.sort((a, b) => a.index - b.index)
    }
    if (need.length && !feed.reading && !feed.extending && !feed.steering) {
      reclaimUnheardScript.busy = true
      Promise.resolve().then(() => {
        reclaimUnheardScript.busy = false
        speakWaiting()
      })
    }
    return
  }
  extras.sort((a, b) => {
    const left = a.closest("section")
    const right = b.closest("section")
    return Number(left && left.dataset.index) - Number(right && right.dataset.index)
  })
  const at = Math.max(0, Math.min(speechAt, feed.playlist.length))
  const fresh = extras.filter((audio) => !feed.playlist.includes(audio))
  if (fresh.length) feed.playlist.splice(at, 0, ...fresh)
  feed.jump = Math.max(0, feed.playlist.indexOf(holeAudio))
  if (need.length) {
    need.sort((a, b) => a.index - b.index)
    need.forEach((item) => {
      if (!feed.waiting.some((row) => row.index === item.index)) feed.waiting.push(item)
    })
  }
  wakeSpeech()
}

function cueStillBelow() {
  const reading = document.querySelector("#cue .cue-list section.is-reading")
  const current = reading ? Number(reading.dataset.index) : playedScriptIndex()
  if (!Number.isFinite(current)) return earliestUnheardScript() != null
  return [...document.querySelectorAll("#cue .cue-list section")].some((section) => {
    const index = Number(section.dataset.index)
    if (!Number.isFinite(current) || index <= current) return false
    const audio = section.querySelector("audio")
    if (!audio || !(audio.currentSrc || audio.src)) return true
    return !audio.ended
  })
}

function noteLectureAdvance() {
  const feed = speechFeed
  if (feed && feed.steerHeld) return
  if (!feed || feed.extending || feed.capped || !opened) return
  if (feed.extend === false && feed.misses >= 3) return
  if (lectureEndsAt && lectureEndsAt - Date.now() < 20000) return
  if (feed.missedAt === speechAt) return
  if (opened.script.length >= 800) {
    feed.capped = true
    showToast("这场已经写得很长了，先讲完这些。")
    return
  }
  const unplayed = feed.playlist.length - speechAt
  if (unplayed > 1) return
  takeReadySpeech(feed)
  if (feed.reading && feed.synthDone && !feed.steering) feed.reading = false
  if (feed.reading) return
  const here = playedScriptIndex()
  const pending = unsaidBlocks(here == null ? -1 : here)
  const known = new Set(feed.order)
  pending.forEach((block) => {
    if (known.has(block.index)) return
    known.add(block.index)
    feed.waiting.push(block)
    feed.order.push(block.index)
  })
  if (feed.waiting.length || feed.orderCursor < feed.order.length || !lectureTailReady()) {
    if (!lectureTailReady()) reclaimUnheardScript()
    else speakWaiting()
    return
  }
  if (cueStillBelow()) return
  feed.extend = true
  continueLecture()
}

function ensureCueSection(index) {
  const existing = cueSection(index)
  if (existing) return existing
  const block = opened && opened.script && opened.script[index]
  const list = document.querySelector("#cue .cue-list")
  if (!block || !list) return null
  const section = buildCueSection(block, index, false)
  const before = [...list.querySelectorAll("section")].find((item) => Number(item.dataset.index) > index)
  if (before) list.insertBefore(section, before)
  else list.append(section)
  syncCueEmpty()
  return section
}

function acceptSpeech(part) {
  if (stageGameOn()) return
  const feed = speechFeed
  if (!feed || !part || part.token !== feed.token) return
  if (feed.productId && (!opened || opened.id !== feed.productId)) return
  const steered = feed.steerExpect && feed.steerExpect.has(part.index)
  if (steered) {
    const section = ensureCueSection(part.index)
    feed.steerExpect.delete(part.index)
    if (!feed.steerAudios) feed.steerAudios = new Map()
    if (section && !section.querySelector("audio")) feed.steerAudios.set(part.index, cueAudio(section, part.url, false))
    return
  }
  const section = ensureCueSection(part.index)
  if (!section || section.querySelector("audio")) {
    if (!section && feed.skipped) feed.skipped.add(part.index)
    if (!section) feed.waiting = feed.waiting.filter((block) => block.index !== part.index)
    return
  }
  const audio = cueAudio(section, part.url, false)
  feed.pending.set(part.index, audio)
  feed.waiting = feed.waiting.filter((block) => block.index !== part.index)
  takeReadySpeech(feed)
  if (feed.synthDone && feed.orderCursor >= feed.order.length) feed.reading = false
  wakeSpeech()
}

async function speakWaiting() {
  if (stageGameOn()) return
  const feed = speechFeed
  if (feed && feed.reading && feed.synthDone && !feed.steerHeld && !feed.extending && !feed.steering) feed.reading = false
  if (!feed || feed.steerHeld || feed.reading || feed.extending) return
  if (roamOnLastLoop() && !roamSinglePass() && feed.waiting.length && lectureTailReady() && !(lineupRoam && lineupRoam.freshSpeak)) {
    const room = Math.max(0, filmSecondsLeft() - ROAM_SPEECH_PAD)
    let used = 0
    const fit = []
    for (const block of feed.waiting) {
      const need = speechSeconds(null, block.text)
      if (used + need > room) break
      fit.push(block)
      used += need
    }
    if (fit.length < feed.waiting.length) {
      const keep = new Set(fit.map((block) => block.index))
      const drop = new Set(feed.waiting.filter((block) => !keep.has(block.index)).map((block) => block.index))
      feed.waiting = fit
      feed.order = feed.order.filter((index) => !drop.has(index))
      if (feed.orderCursor > feed.order.length) feed.orderCursor = feed.order.length
    }
    if (!feed.waiting.length) {
      if (lineupRoam) lineupRoam.speechSeal = true
      return
    }
  }
  if (!feed.waiting.length) {
    takeReadySpeech(feed)
    if (!lectureTailReady() || feed.orderCursor < feed.order.length || feed.pending.size) {
      if (!lectureTailReady()) reclaimUnheardScript()
      else wakeSpeech()
      return
    }
    continueLecture()
    return
  }
  const blocks = feed.waiting.slice()
  feed.reading = true
  feed.synthDone = false
  if (stageGameOn()) {
    feed.reading = false
    feed.synthDone = true
    return
  }
  try {
    await window.pianxi.readLiveMore(speechJob(feed.token, blocks, feed.productId))
  } catch (error) {
    if (speechFeed === feed && speechToken === feed.token) {
      feed.waiting = []
      if (lectureTailReady()) feed.orderCursor = feed.order.length
      toastError(error, "这一段没有读出来。")
    }
  } finally {
    if (speechFeed === feed) {
      feed.synthDone = true
      feed.reading = false
      wakeSpeech()
    }
  }
}

function cueSection(index) {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return null
  return list.querySelector(`section[data-index="${Number(index)}"]`)
}

function buildCueSection(block, index, arriving) {
  const section = document.createElement("section")
  section.dataset.index = String(index)
  if (arriving && !motionReduced()) section.classList.add("is-arriving")
  const row = document.createElement("div")
  row.className = "cue-label-row"
  const label = document.createElement("div")
  label.className = "cue-label"
  label.textContent = block.k || ""
  const remove = document.createElement("button")
  remove.type = "button"
  remove.className = "cue-drop"
  remove.dataset.icon = "trash"
  remove.textContent = "删掉"
  row.append(label, remove)
  const body = document.createElement("p")
  body.textContent = block.t || ""
  section.append(row, body)
  mountIcons(remove)
  if (arriving && !motionReduced()) {
    section.addEventListener("animationend", (event) => {
      if (event.target === section) section.classList.remove("is-arriving")
    }, { once: true })
  }
  return section
}

window.buildCueSection = buildCueSection

function paintPitchList(product, fresh) {
  const list = document.querySelector("#cue-pitch-list")
  if (!list) return
  const text = (product && Array.isArray(product.pitches) ? product.pitches : [])
    .map((item) => item && String(item.t || "").trim())
    .filter(Boolean)
    .join("")
  if (!text) {
    list.innerHTML = `<div class="list-empty"><span class="list-empty-mark" data-icon="spark"></span><p>还没有按名称写的稿。</p></div>`
    if (typeof mountIcons === "function") mountIcons(list)
    return
  }
  const copy = document.createElement("p")
  copy.className = "cue-pitch-copy"
  if (fresh && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) copy.classList.add("is-arriving")
  copy.textContent = text
  list.replaceChildren(copy)
  list.scrollTop = 0
}

window.paintPitchList = paintPitchList

function syncCueEmpty() {
  const empty = document.querySelector("#cue .cue-empty")
  if (!empty) return
  empty.hidden = !!document.querySelector("#cue .cue-list section")
}

function setCueWaiting(waiting) {
  const empty = document.querySelector("#cue .cue-empty")
  if (!empty) return
  const mark = empty.querySelector(".list-empty-mark")
  const line = empty.querySelector("p")
  empty.classList.toggle("is-waiting", Boolean(waiting))
  empty.setAttribute("aria-busy", waiting ? "true" : "false")
  if (line) line.textContent = waiting ? "正在组织语言" : "还没有讲解。"
  if (mark) {
    const nextIcon = waiting ? "spark" : "file"
    if (mark.dataset.icon !== nextIcon) {
      mark.dataset.icon = nextIcon
      const icon = mark.querySelector(".icon")
      if (icon) icon.remove()
      mountIcons(mark)
    }
  }
  if (waiting) empty.hidden = false
  else syncCueEmpty()
}

function appendCueSections(blocks, start) {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return
  blocks.forEach((block, index) => list.append(buildCueSection(block, start + index, true)))
  syncCueEmpty()
}

function insertCueSectionsAfter(blocks, start, after) {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return
  let anchor = after && after.isConnected ? after : null
  blocks.forEach((block, index) => {
    const section = buildCueSection(block, start + index, true)
    section.classList.add("is-steer")
    window.setTimeout(() => section.classList.remove("is-steer"), 2400)
    if (anchor) anchor.after(section)
    else list.append(section)
    anchor = section
  })
  syncCueEmpty()
}

function scrollSteerCue(start) {
  const scroller = document.querySelector("#cue .cue-scroll")
  const section = cueSection(start)
  if (!scroller || !section) return
  const dest = Math.max(0, Math.min(
    scroller.scrollHeight - scroller.clientHeight,
    scroller.scrollTop + section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12
  ))
  if (motionReduced() || Math.abs(scroller.scrollTop - dest) < 2) {
    scroller.scrollTop = dest
    return
  }
  const from = scroller.scrollTop
  const duration = 280
  const began = performance.now()
  function step(now) {
    const t = Math.min(1, (now - began) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    scroller.scrollTop = from + (dest - from) * eased
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function dismissCueSection(section) {
  const host = section.parentElement
  const others = [...host.children].filter((node) => node !== section)
  if (motionReduced()) {
    section.remove()
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let done = false
    function finish() {
      if (done) return
      done = true
      const before = new Map(others.map((node) => [node, node.getBoundingClientRect()]))
      section.remove()
      for (const node of others) {
        if (!node.isConnected) continue
        const prev = before.get(node)
        const dy = prev.top - node.getBoundingClientRect().top
        if (!dy) continue
        node.style.transition = "none"
        node.style.transform = `translateY(${dy}px)`
      }
      requestAnimationFrame(() => {
        for (const node of others) {
          if (!node.isConnected || !node.style.transform) continue
          node.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)"
          node.style.transform = ""
          node.addEventListener("transitionend", () => { node.style.transition = "" }, { once: true })
        }
        resolve()
      })
    }
    section.classList.add("is-leaving")
    section.addEventListener("animationend", (event) => {
      if (event.target === section) finish()
    })
    window.setTimeout(finish, 400)
  })
}

function shiftCueIndex(value, index) {
  return value > index ? value - 1 : value
}

function forgetCueIndex(index, section) {
  const feed = speechFeed
  if (!feed) return
  const audio = section && section.querySelector("audio")
  if (audio) {
    audio.pause()
    pullPlaylistAudio(audio)
    audio.removeAttribute("src")
    audio.load()
  }
  const orderPlace = feed.order.indexOf(index)
  if (orderPlace >= 0 && orderPlace < feed.orderCursor) feed.orderCursor -= 1
  feed.order = feed.order.filter((item) => item !== index).map((item) => shiftCueIndex(item, index))
  feed.waiting = feed.waiting
    .filter((item) => item.index !== index)
    .map((item) => item.index > index ? { ...item, index: item.index - 1 } : item)
  if (feed.placed) {
    const placed = new Set()
    for (const key of feed.placed) {
      if (key === index) continue
      placed.add(shiftCueIndex(key, index))
    }
    feed.placed = placed
  }
  if (feed.steerExpect) {
    const expect = new Set()
    for (const key of feed.steerExpect) {
      if (key === index) continue
      expect.add(shiftCueIndex(key, index))
    }
    feed.steerExpect = expect
  }
  if (feed.pending) {
    const next = new Map()
    for (const [key, pendingAudio] of feed.pending) {
      if (key === index) {
        pendingAudio.pause()
        pendingAudio.removeAttribute("src")
        pendingAudio.load()
        continue
      }
      next.set(shiftCueIndex(key, index), pendingAudio)
    }
    feed.pending = next
  }
}

function reindexCueAfter(index) {
  document.querySelectorAll("#cue .cue-list section").forEach((section) => {
    const at = Number(section.dataset.index)
    if (Number.isFinite(at) && at > index) section.dataset.index = String(at - 1)
  })
}

async function dropCueSection(section) {
  if (!opened || !section || !section.isConnected) return
  const index = Number(section.dataset.index)
  const block = opened.script[index]
  if (!Number.isInteger(index) || !block) return
  if (section.classList.contains("is-reading")) {
    showToast("这段正在讲，先别删。")
    return
  }
  const name = String(block.k || "这一段").trim() || "这一段"
  const ok = await askConfirm("删掉这一段", `「${name}」会从这场讲解里去掉。后面续写也不会再把这段发给模型。`, `删掉${name}`)
  if (!ok || !section.isConnected || Number(section.dataset.index) !== index) return
  if (section.classList.contains("is-reading")) {
    showToast("这段正在讲，先别删。")
    return
  }
  const next = opened.script.filter((_, at) => at !== index)
  let saved
  try {
    saved = await window.pianxi.saveLive(opened.id, { script: next })
  } catch (error) {
    toastError(error, "这一段没有删掉。")
    return
  }
  if (!opened || opened.id !== saved.opened.id) return
  products = saved.products
  opened.script = saved.opened.script
  metaNode.textContent = lineOf(opened)
  section.dataset.index = ""
  forgetCueIndex(index, section)
  reindexCueAfter(index)
  await dismissCueSection(section)
  syncCueEmpty()
}

document.querySelector("#cue .cue-list").addEventListener("click", (event) => {
  const button = event.target.closest(".cue-drop")
  if (!button) return
  dropCueSection(button.closest("section"))
})

function pullPlaylistAudio(audio) {
  const feed = speechFeed
  if (!feed || !feed.playlist || !audio) return
  const place = feed.playlist.indexOf(audio)
  if (place < 0) return
  feed.playlist.splice(place, 1)
  if (feed.steerSlot != null && place < feed.steerSlot) feed.steerSlot -= 1
  if (place < speechAt) speechAt -= 1
  if (speechHold && speechHold.list === feed.playlist) {
    if (speechHold.index > place) speechHold.index -= 1
    else if (speechHold.index === place) speechHold.index = Math.min(place, feed.playlist.length)
  }
  if (replyMark && replyMark.audio === audio) replyMark = null
  if (speechBusy && place <= speechAt) {
    feed.jump = speechAt
    const stillPlaying = [...document.querySelectorAll("#cue .cue-list audio")].some((item) => item !== audio && !item.paused && !item.ended)
    if (!stillPlaying) wakeSpeech()
  }
}

function releaseCueSection(section) {
  const audio = section.querySelector("audio")
  if (audio) {
    audio.pause()
    audio.removeAttribute("src")
    audio.load()
    pullPlaylistAudio(audio)
  }
  section.remove()
}

function dropCueBefore(index) {
  const list = document.querySelector("#cue .cue-list")
  if (!list) return Promise.resolve()
  const gone = [...list.children].filter((section) => {
    const at = Number(section.dataset.index)
    if (!Number.isFinite(at) || at >= index || at > 799) return false
    return audioWasHeard(section.querySelector("audio"))
  })
  if (!gone.length) return Promise.resolve()
  const stay = [...list.children].filter((section) => !gone.includes(section))
  if (motionReduced()) {
    gone.forEach(releaseCueSection)
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let pending = gone.length
    let closed = false
    function finish(section) {
      if (closed || section.dataset.dropping === "1") return
      section.dataset.dropping = "1"
      pending -= 1
      if (pending > 0) return
      closed = true
      const before = new Map(stay.map((node) => [node, node.getBoundingClientRect()]))
      gone.forEach(releaseCueSection)
      for (const node of stay) {
        const prev = before.get(node)
        if (!prev || !node.isConnected) continue
        const dy = prev.top - node.getBoundingClientRect().top
        if (!dy) continue
        node.style.transition = "none"
        node.style.transform = `translateY(${dy}px)`
      }
      requestAnimationFrame(() => {
        for (const node of stay) {
          if (!node.isConnected || !node.style.transform) continue
          node.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)"
          node.style.transform = ""
          node.addEventListener("transitionend", () => { node.style.transition = "" }, { once: true })
        }
        resolve()
      })
    }
    for (const section of gone) {
      section.classList.add("is-leaving")
      section.addEventListener("animationend", (event) => {
        if (event.target === section) finish(section)
      })
      window.setTimeout(() => finish(section), 400)
    }
  })
}

function showFreshCue(start) {
  const scroller = document.querySelector("#cue .cue-scroll")
  const section = cueSection(start)
  if (!scroller || !section) return
  if (scroller.scrollHeight <= scroller.clientHeight + 1) {
    scroller.scrollTop = 0
    return
  }
  revealCue(section)
}

function forgetPlayedSpeech() {
  const keep = []
  document.querySelectorAll("#cue .cue-list audio").forEach((audio) => {
    const src = audio.currentSrc || audio.src
    if (src) keep.push(src)
  })
  const feed = speechFeed
  if (feed && feed.playlist) {
    const played = Math.min(speechAt, feed.playlist.length)
    for (let i = 0; i < played; i += 1) {
      const audio = feed.playlist[i]
      if (!audio || audio.isConnected || audio.dataset.replyHold) continue
      feed.playlist[i] = null
    }
  }
  if (window.pianxi.dropPlayedSpeech) window.pianxi.dropPlayedSpeech(keep).catch(() => {})
}

function playedScriptIndex() {
  const reading = document.querySelector("#cue .cue-list section.is-reading")
  const fromReading = reading && Number(reading.dataset.index)
  if (Number.isFinite(fromReading)) return fromReading
  const feed = speechFeed
  const audio = feed && feed.playlist && feed.playlist[speechAt]
  const section = audio && audio.closest && audio.closest("section")
  const fromAudio = section && Number(section.dataset.index)
  if (Number.isFinite(fromAudio)) return fromAudio
  return null
}

function openLensBox() {
  const box = document.querySelector("#live-lens-box")
  if (stageDocked(box)) return
  dismissCueBox(document.querySelector("#live-reply-box"))
  dismissCueBox(document.querySelector("#live-interact-box"))
  dismissCueBox(document.querySelector("#live-grab-box"))
  dismissCueBox(document.querySelector("#live-steer-box"))
  dismissCueBox(document.querySelector("#live-picture-box"))
  if (!box || (!box.hidden && !box.classList.contains("is-leaving"))) return
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeLensBox() {
  const box = document.querySelector("#live-lens-box")
  if (stageDocked(box)) return
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
  }, { once: true })
}

function resetLiveLens() {
  const lens = window.liveLens || (window.liveLens = { zoom: 1, x: 0, y: 0, auto: false })
  lens.zoom = 1
  lens.target = 1
  lens.x = 0
  lens.y = 0
  lens.auto = false
  lens.placed = false
  lens.seat = null
  lens.glide = 0
  lens.fresh = true
  lens.snap = false
  lens.hold = null
  lens.syncBase = true
  if (lens.stick) {
    lens.stick.x = 0
    lens.stick.y = 0
    lens.stick.down = false
  }
  clearTimeout(lens._freshTimer)
  lens._freshTimer = setTimeout(() => {
    if (lens.fresh) lens.fresh = false
  }, 900)
  const range = document.querySelector("#live-lens-range")
  const read = document.querySelector("#live-lens-read")
  const auto = document.querySelector("#live-lens-auto")
  const pad = document.querySelector("#live-lens-stick")
  const knob = document.querySelector("#live-lens-knob")
  if (range) range.value = "1"
  if (read) read.textContent = "原始大小"
  if (auto) auto.setAttribute("aria-pressed", "false")
  if (pad) {
    pad.classList.remove("is-holding")
    pad.classList.add("is-locked")
  }
  if (knob) knob.style.transform = "translate(-50%, -50%)"
  const film = document.getElementById("film")
  if (film) {
    film.dataset.hold = ""
    film.dataset.quiet = ""
  }
  if (typeof window.fitLiveFilm === "function") window.fitLiveFilm()
}

function lensLabel(zoom) {
  if (zoom <= 1.01) return "原始大小"
  if (zoom < 1.3) return "稍稍推近"
  if (zoom < 1.55) return "推近一些"
  return "推得很近"
}

function bindLens() {
  const range = document.querySelector("#live-lens-range")
  const read = document.querySelector("#live-lens-read")
  const auto = document.querySelector("#live-lens-auto")
  const box = document.querySelector("#live-lens-box")
  if (!range || !auto || !box || box.dataset.lens === "1") return
  box.dataset.lens = "1"
  const lens = window.liveLens = window.liveLens || { zoom: 1, x: 0, y: 0, auto: false }
  lens.zoom = Math.max(1, Number(lens.zoom) || 1)
  lens.target = lens.zoom
  lens.stick = lens.stick || { x: 0, y: 0, down: false }
  lens.placed = !!lens.placed
  let frame = 0
  let last = 0
  let base = lens.zoom
  let push = 0
  let pushFrom = 0
  const paint = () => {
    if (typeof window.fitLiveFilm === "function") window.fitLiveFilm()
  }
  const targetZoom = () => Math.max(1, Number(lens.target) || 1)
  const breath = (now, target) => {
    if (lens.auto && !pushFrom) pushFrom = now
    if (!lens.auto && push < 0.015) pushFrom = 0
    const elapsed = pushFrom ? (now - pushFrom) / 1000 : 0
    const raw = Math.sin(elapsed * 0.22) * 0.7 + Math.sin(elapsed * 0.07 + 0.6) * 0.3
    const shaped = (raw + 1) / 2
    const lift = Math.min(0.28, Math.max(0, 1.8 - target))
    if (lift > 0.04) return shaped * lift
    const room = Math.min(0.16, Math.max(0, target - 1))
    return -shaped * room
  }
  const zooming = () => Math.abs(targetZoom() - lens.zoom) > 0.0008 || push > 0.002
  const aimFor = (now, spanX, spanY) => {
    const t = now / 1000
    const nx = Math.sin(t * 0.16) * 0.7 + Math.sin(t * 0.051 + 0.6) * 0.3
    const ny = Math.sin(t * 0.11 + 1.2) * 0.62 + Math.sin(t * 0.043 + 2.1) * 0.38
    return { x: nx * spanX * 0.76, y: ny * spanY * 0.76 }
  }
  const tick = (now) => {
    if (lens.syncBase) {
      const zoom = Math.max(1, Math.min(1.8, Number(lens.target) || 1))
      base = zoom
      push = 0
      pushFrom = 0
      lens.zoom = zoom
      lens.fresh = false
      lens.snap = false
      lens.syncBase = false
    } else if (lens.snap) {
      const zoom = Math.max(1, Math.min(1.8, Number(lens.target) || 1))
      base = zoom
      push = 0
      pushFrom = 0
      lens.zoom = zoom
      lens.fresh = false
      lens.snap = false
      lens.auto = false
      lens.placed = zoom > 1.001
    } else if (lens.fresh) {
      base = 1
      push = 0
      pushFrom = 0
      lens.zoom = 1
      lens.x = 0
      lens.y = 0
      lens.target = 1
      lens.fresh = false
    }
    const dt = Math.min(34, last ? now - last : 16)
    last = now
    const target = targetZoom()
    if (motionReduced()) {
      base = target
      push = 0
      lens.zoom = target
    } else {
      const glide = Math.max(150, Number(lens.glide) || 150)
      base += (target - base) * (1 - Math.exp(-dt / glide))
      if (Math.abs(target - base) < 0.0006) base = target
      const want = lens.auto ? 1 : 0
      push += (want - push) * (1 - Math.exp(-dt / 820))
      if (Math.abs(want - push) < 0.002) push = want
      lens.zoom = Math.max(1, Math.min(1.8, base + breath(now, target) * push))
    }
    const stage = document.getElementById("stage")
    const spanX = stage ? stage.clientWidth * Math.max(0, lens.zoom - 1) / 2 : 0
    const spanY = stage ? stage.clientHeight * Math.max(0, lens.zoom - 1) / 2 : 0
    const steering = !!(lens.stick && lens.stick.down && lens.zoom > 1.001)
    const pad = document.getElementById("live-lens-stick")
    if (pad) pad.classList.toggle("is-locked", lens.zoom <= 1.02)
    if (lens.hold && !steering) {
      const nx = Math.max(-1, Math.min(1, Number(lens.hold.nx) || 0))
      const ny = Math.max(-1, Math.min(1, Number(lens.hold.ny) || 0))
      if (lens.zoom <= 1.001) {
        lens.x = 0
        lens.y = 0
        lens.placed = false
        lens.hold = null
      } else if (spanX > 1 || spanY > 1) {
        lens.x = Math.max(-spanX, Math.min(spanX, spanX * nx))
        lens.y = Math.max(-spanY, Math.min(spanY, spanY * ny))
        lens.placed = true
        lens.hold = null
      }
    } else if (lens.zoom <= 1.001) {
      lens.x = 0
      lens.y = 0
      lens.placed = false
    } else if (steering) {
      const sx = lens.stick.x
      const sy = lens.stick.y
      if (sx || sy) {
        if (lens.auto) {
          lens.auto = false
          auto.setAttribute("aria-pressed", "false")
        }
        lens.placed = true
        lens.x -= sx * spanX * 0.55 * (dt / 1000)
        lens.y -= sy * spanY * 0.55 * (dt / 1000)
      }
      lens.x = Math.max(-spanX, Math.min(spanX, lens.x))
      lens.y = Math.max(-spanY, Math.min(spanY, lens.y))
    } else if (motionReduced()) {
      const aim = lens.auto ? aimFor(now, spanX, spanY) : null
      const tx = lens.seat ? lens.seat.nx * spanX : 0
      const ty = lens.seat ? lens.seat.ny * spanY : 0
      lens.x = aim ? tx * 0.72 + aim.x * 0.28 : (lens.placed ? lens.x : tx)
      lens.y = aim ? ty * 0.72 + aim.y * 0.28 : (lens.placed ? lens.y : ty)
    } else if (lens.auto) {
      const aim = aimFor(now, spanX, spanY)
      const tx = lens.seat ? lens.seat.nx * spanX * 0.82 + aim.x * 0.28 : aim.x
      const ty = lens.seat ? lens.seat.ny * spanY * 0.82 + aim.y * 0.28 : aim.y
      const blend = 1 - Math.exp(-dt / (lens.glide || 640))
      lens.x += (tx - lens.x) * blend
      lens.y += (ty - lens.y) * blend
    } else if (lens.seat && !lens.placed) {
      const tx = lens.seat.nx * spanX
      const ty = lens.seat.ny * spanY
      const blend = 1 - Math.exp(-dt / (lens.glide || 720))
      lens.x += (tx - lens.x) * blend
      lens.y += (ty - lens.y) * blend
      if (Math.hypot(tx - lens.x, ty - lens.y) < 0.8) lens.placed = true
    } else if (!lens.placed) {
      const blend = 1 - Math.exp(-dt / 720)
      lens.x += (0 - lens.x) * blend
      lens.y += (0 - lens.y) * blend
      if (Math.abs(lens.x) < 0.2) lens.x = 0
      if (Math.abs(lens.y) < 0.2) lens.y = 0
    } else {
      lens.x = Math.max(-spanX, Math.min(spanX, lens.x))
      lens.y = Math.max(-spanY, Math.min(spanY, lens.y))
    }
    lens.x = Math.max(-spanX, Math.min(spanX, lens.x))
    lens.y = Math.max(-spanY, Math.min(spanY, lens.y))
    paint()
    const seating = !lens.auto && !!lens.seat && !lens.placed
    const homing = !lens.auto && !lens.placed && !lens.seat && (Math.abs(lens.x) > 0.25 || Math.abs(lens.y) > 0.25)
    if (zooming() || steering || lens.auto || homing || seating) {
      frame = requestAnimationFrame(tick)
      return
    }
    frame = 0
    last = 0
  }
  const drift = () => {
    const seating = !!(lens.seat && !lens.placed && !lens.auto)
    const away = !lens.placed && !lens.seat && (Math.abs(lens.x) > 0.25 || Math.abs(lens.y) > 0.25)
    if (zooming() || (lens.stick && lens.stick.down) || lens.auto || away || seating) {
      if (!frame) frame = requestAnimationFrame(tick)
      return
    }
    if (!frame) return
    cancelAnimationFrame(frame)
    frame = 0
    last = 0
  }
  range.addEventListener("input", () => {
    const zoom = Math.max(1, Math.min(1.8, Number(range.value) || 1))
    if (lineupRoam) stopLineupRoam()
    lens.fresh = false
    lens.snap = false
    lens.hold = null
    lens.glide = 0
    lens.syncBase = true
    lens.target = zoom
    lens.zoom = zoom
    if (zoom <= 1.001) {
      lens.x = 0
      lens.y = 0
      lens.placed = false
    }
    read.textContent = lensLabel(zoom)
    if (typeof window.fitLiveFilm === "function") window.fitLiveFilm()
    if (motionReduced()) return
    drift()
  })
  auto.addEventListener("click", () => {
    const next = !lens.auto
    if (!next && lineupRoam) stopLineupRoam()
    lens.fresh = false
    lens.auto = next
    lens.placed = false
    auto.setAttribute("aria-pressed", lens.auto ? "true" : "false")
    drift()
  })
  const pad = document.querySelector("#live-lens-stick")
  const knob = document.querySelector("#live-lens-knob")
  if (pad && knob) {
    let pointer = null
    let resumeAuto = false
    const placeKnob = (nx, ny) => {
      const travel = pad.offsetWidth / 2 - knob.offsetWidth / 2
      knob.style.transform = `translate(calc(-50% + ${nx * travel}px), calc(-50% + ${ny * travel}px))`
    }
    const moveStick = (event) => {
      const rect = pad.getBoundingClientRect()
      const travel = rect.width / 2 - knob.getBoundingClientRect().width / 2
      let dx = event.clientX - (rect.left + rect.width / 2)
      let dy = event.clientY - (rect.top + rect.height / 2)
      const dist = Math.hypot(dx, dy) || 1
      if (travel > 0 && dist > travel) {
        dx *= travel / dist
        dy *= travel / dist
      }
      const nx = travel > 0 ? dx / travel : 0
      const ny = travel > 0 ? dy / travel : 0
      lens.stick.x = Math.abs(nx) < 0.08 ? 0 : nx
      lens.stick.y = Math.abs(ny) < 0.08 ? 0 : ny
      placeKnob(nx, ny)
    }
    pad.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return
      lens.hold = null
      pointer = event.pointerId
      resumeAuto = !!lens.auto
      lens.stick.down = true
      pad.classList.add("is-holding")
      try { pad.setPointerCapture(event.pointerId) } catch {}
      moveStick(event)
      drift()
    })
    pad.addEventListener("pointermove", (event) => {
      if (pointer !== event.pointerId) return
      moveStick(event)
    })
    const releaseStick = (event) => {
      if (pointer !== event.pointerId) return
      pointer = null
      lens.stick.down = false
      lens.stick.x = 0
      lens.stick.y = 0
      pad.classList.remove("is-holding")
      placeKnob(0, 0)
      if (resumeAuto) {
        lens.auto = true
        lens.placed = false
        auto.setAttribute("aria-pressed", "true")
      }
      resumeAuto = false
      drift()
    }
    pad.addEventListener("pointerup", releaseStick)
    pad.addEventListener("pointercancel", releaseStick)
    pad.classList.toggle("is-locked", lens.zoom <= 1.02)
  }
  box.addEventListener("submit", (event) => {
    event.preventDefault()
    closeLensBox()
  })
  const close = box.querySelector("#live-lens-close")
  if (close) close.addEventListener("click", () => closeLensBox())
  window.nudgeLiveLens = drift
}

bindLens()
bindLensKeep()

function steerDraft() {
  try { return localStorage.getItem("liulang-steer-draft") || "" } catch { return "" }
}

function keepSteerDraft(value) {
  try { localStorage.setItem("liulang-steer-draft", String(value || "")) } catch { /* 这次先留在输入框里 */ }
}

function openSteerBox() {
  dismissCueBox(document.querySelector("#live-reply-box"))
  dismissCueBox(document.querySelector("#live-interact-box"))
  dismissCueBox(document.querySelector("#live-grab-box"))
  dismissCueBox(document.querySelector("#live-picture-box"))
  dismissCueBox(document.querySelector("#live-lens-box"))
  const box = document.querySelector("#live-steer-box")
  if (!box || (!box.hidden && !box.classList.contains("is-leaving"))) return
  box.hidden = false
  box.classList.remove("is-leaving")
  const input = box.querySelector("#live-steer-input")
  if (input && !input.value) input.value = steerDraft()
  if (input) input.focus()
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeSteerBox() {
  const box = document.querySelector("#live-steer-box")
  const input = box && box.querySelector("#live-steer-input")
  if (input) keepSteerDraft(input.value)
  if (!box || box.hidden) return
  if (motionReduced() || !box.classList.contains("is-in")) {
    box.classList.remove("is-in", "is-leaving")
    box.hidden = true
    restorePoppedInteract()
    return
  }
  box.classList.remove("is-in")
  box.classList.add("is-leaving")
  box.addEventListener("animationend", () => {
    box.classList.remove("is-leaving")
    box.hidden = true
    restorePoppedInteract()
  }, { once: true })
}

function steerSpot(feed) {
  const section = document.querySelector("#cue .cue-list section.is-reading")
  const audio = section && section.querySelector("audio")
  if (audio && feed.playlist) {
    const place = feed.playlist.indexOf(audio)
    if (place >= 0) return { at: place + 1, anchor: section, hold: true }
  }
  if (speechHold && speechHold.list === feed.playlist && speechHold.index >= 0) {
    const held = speechHold.list[speechHold.index]
    return { at: speechHold.index + 1, anchor: held && held.closest("section"), hold: true }
  }
  if (speechBusy && feed.playlist) {
    const at = Math.min(Math.max(speechAt, 0) + 1, feed.playlist.length)
    const prev = feed.playlist[speechAt]
    return { at, anchor: prev && prev.closest && prev.closest("section"), hold: true }
  }
  return { at: feed.playlist ? feed.playlist.length : 0, anchor: null, hold: false }
}

function armSteerHold(feed) {
  const spot = steerSpot(feed)
  feed.steerAnchor = spot.anchor
  feed.steering = true
  feed.steerSlot = spot.at
  feed.steerHeld = true
  return spot
}

function clearSteerMark(feed) {
  const before = feed.order.length
  feed.order = feed.order.filter((item) => item !== -2)
  const removed = before - feed.order.length
  if (removed && feed.orderCursor > feed.order.length) feed.orderCursor = feed.order.length
}

function releaseSteerHold(feed) {
  if (!feed) return
  clearSteerMark(feed)
  feed.steerHeld = false
  feed.steering = false
  feed.steerSlot = null
  feed.steerExpect = null
  wakeSpeech()
}

function commitSteerPlayback(feed, indices, audios) {
  let place = Number.isInteger(feed.steerSlot) ? feed.steerSlot : feed.playlist.length
  if (speechBusy && speechAt !== place) place = Math.max(place, Math.min(speechAt + 1, feed.playlist.length))
  place = Math.min(Math.max(0, place), feed.playlist.length)
  feed.playlist.splice(place, 0, ...audios)
  feed.order.splice(place, 0, ...indices)
  if (!feed.placed) feed.placed = new Set()
  indices.forEach((index) => feed.placed.add(index))
  if (place <= feed.orderCursor) feed.orderCursor += indices.length
  takeReadySpeech(feed)
  clearSteerMark(feed)
  if (feed.orderCursor > feed.order.length) feed.orderCursor = feed.order.length
  feed.steerHeld = false
  feed.steerSlot = null
  feed.steerExpect = null
  wakeSpeech()
}

let steerPool = null
let steerInsertSerial = 800

function steerLines(value) {
  const raw = String(value || "").trim()
  if (raw.length < 2) return []
  let parts = raw.split(/\n{2,}/).map((item) => item.trim()).filter((item) => item.length >= 2)
  if (parts.length <= 1) parts = raw.split(/\n+/).map((item) => item.trim()).filter((item) => item.length >= 2)
  return parts
}

function nextSteerIndex() {
  const index = steerInsertSerial
  steerInsertSerial += 1
  if (steerInsertSerial > 899) steerInsertSerial = 800
  return index
}

function pickSteerGist(pool) {
  const lines = pool.lines.filter((line) => line !== pool.last)
  const bag = lines.length ? lines : pool.lines
  const line = bag[Math.floor(Math.random() * bag.length)]
  pool.last = line
  return line
}

function rollSteerVisit(allowStart) {
  const kinds = ["group", "end"]
  if (allowStart) kinds.push("start")
  return {
    kind: kinds[Math.floor(Math.random() * kinds.length)],
    need: 4 + Math.floor(Math.random() * 2),
    heard: 0,
    done: false,
  }
}

function steerDropRoom(audio) {
  const closing = roamOnLastLoop() || (lineupRoam && lineupRoam.mode === "order")
  if (!closing) return true
  const after = filmSecondsLeft() - (audio ? speechSeconds(audio) : 0)
  return after >= 8
}

function pullUpcomingSteer(audio) {
  const feed = speechFeed
  if (!feed || !feed.playlist || !audio) return
  const place = feed.playlist.indexOf(audio)
  if (place < 0 || place <= speechAt) return
  feed.playlist.splice(place, 1)
  const index = Number(audio.closest("section") && audio.closest("section").dataset.index)
  if (!Number.isInteger(index) || !feed.order) return
  const orderPlace = feed.order.indexOf(index)
  if (orderPlace < 0) return
  feed.order.splice(orderPlace, 1)
  if (feed.orderCursor > orderPlace) feed.orderCursor -= 1
  if (feed.placed) feed.placed.delete(index)
}

function stopSteerLive() {
  const pool = steerPool
  if (pool) {
    pool.job += 1
    pool.lines = []
    pool.busy = false
    pool.awaitDrop = false
    if (pool.visit) pool.visit.done = true
    if (pool.prepared) pool.prepared.used = true
  }
  steerPool = null
  if (lineupRoam) lineupRoam.steerHandoff = false
  const feed = speechFeed
  if (feed) feed.steerExpect = null
  const live = document.querySelector("#cue .cue-list section.is-reading audio")
  const cards = [...document.querySelectorAll("#cue .cue-list section")]
  for (const section of cards) {
    const audio = section.querySelector("audio")
    const index = Number(section.dataset.index)
    const steer = isSteerAudio(audio) || (index >= 800 && index <= 899)
    if (!steer || (audio && audio.dataset.steerCut === "1")) continue
    if (audio && audio.ended) continue
    if (audio) audio.dataset.steerCut = "1"
    const speaking = audio && audio === live && !audio.ended
    if (audio && !speaking) pullUpcomingSteer(audio)
    if (!section.classList.contains("is-leaving")) dismissCueSection(section).then(() => syncCueEmpty())
  }
  if (live && isSteerAudio(live) && !live.ended) {
    live.dataset.steerCut = "1"
    live.pause()
    live.dispatchEvent(new Event("ended"))
  }
  if (feed) releaseSteerHold(feed)
  markCueLive("#live-steer", false)
  closeSteerBox()
}

window.stopSteerLive = stopSteerLive

function markCueLive(id, on) {
  const button = document.querySelector(id)
  if (button) button.setAttribute("aria-pressed", on ? "true" : "false")
  paintSideLive()
}

function armSteerPool(lines) {
  markCueLive("#live-steer", true)
  steerPool = {
    lines,
    last: "",
    busy: false,
    job: 1,
    misses: 0,
    visit: rollSteerVisit(true),
    dropAsked: false,
    awaitDrop: false,
    prepared: null,
  }
  watchSteerRounds()
  primeSteerClip()
}

function beginSteerVisit(allowStart) {
  const pool = steerPool
  if (!pool || !pool.lines.length) return
  pool.visit = rollSteerVisit(allowStart)
  pool.job += 1
  pool.busy = false
  pool.misses = 0
  pool.dropAsked = false
  pool.awaitDrop = false
  primeSteerClip()
}

let steerRoundAt = 0

function watchSteerRounds() {
  const film = document.getElementById("film")
  if (!film || film.dataset.steerWatch === "1") return
  film.dataset.steerWatch = "1"
  let seen = Number(film.currentTime) || 0
  const lap = () => {
    const now = Number(film.currentTime) || 0
    if (seen > 0.8 && now + 0.35 < seen) onSteerRound()
    seen = now
  }
  film.addEventListener("timeupdate", lap)
  film.addEventListener("ended", () => onSteerRound())
}

async function onSteerRound() {
  if (lineupRoam && liveLineup.length > 1) return
  const pool = steerPool
  if (!pool || !pool.lines.length) return
  const now = Date.now()
  if (now - steerRoundAt < 1500) return
  steerRoundAt = now
  const visit = pool.visit
  if (visit && !visit.done && visit.kind === "end" && !pool.busy) await finishSteerAtProductEnd(true)
  if (!steerPool || steerPool.busy) return
  beginSteerVisit(true)
}

function waitSteerDrop() {
  const pool = steerPool
  if (!pool || !pool.busy) return Promise.resolve()
  const job = pool.job
  const deadline = Date.now() + 25000
  return new Promise((resolve) => {
    const timer = window.setInterval(() => {
      const live = document.querySelector("#cue .cue-list section.is-reading audio")
      const readingInsert = live && live.dataset.steerInsert === "1"
      if (!steerPool || steerPool.job !== job || !steerPool.busy || readingInsert || Date.now() > deadline) {
        window.clearInterval(timer)
        resolve()
      }
    }, 100)
  })
}

function noteSteerDrop(audio) {
  const pool = steerPool
  const visit = pool && pool.visit
  if (!pool || !visit || visit.done || pool.busy || pool.dropAsked || !pool.lines.length || !audio) return
  if (audio.dataset.steerInsert === "1" || audio.dataset.qaInsert === "1" || audio.dataset.steerCounted === "1") return
  if (visit.kind === "end") return
  audio.dataset.steerCounted = "1"
  if (visit.kind === "group") {
    visit.heard += 1
    if (visit.heard < visit.need) return
  }
  if (!steerDropRoom(audio)) {
    visit.kind = "end"
    visit.done = false
    return
  }
  pool.dropAsked = true
  requestSteerDrop()
}

function requestSteerDrop() {
  const pool = steerPool
  if (!pool) return
  const clip = pool.prepared
  if (clip && clip.job === pool.job && clip.url && !clip.used) {
    spliceSteerClip(clip)
    return
  }
  if (clip && clip.job === pool.job && clip.pending) {
    pool.awaitDrop = true
    return
  }
  beginSteerDrop(pool)
}

function primeSteerClip() {
  if (stageGameOn()) return
  const pool = steerPool
  if (!pool || !pool.lines.length || !opened || !window.pianxi || !window.pianxi.writeLiveContinue) return
  if (pool.prepared && pool.prepared.job === pool.job && (pool.prepared.pending || pool.prepared.url)) return
  const job = pool.job
  const gist = pickSteerGist(pool)
  const index = nextSteerIndex()
  const prepared = { job, index, line: "", url: "", pending: true, used: false, done: null }
  pool.prepared = prepared
  prepared.done = (async () => {
    const line = await writeSteerLine(gist)
    if (!steerPool || steerPool !== pool || pool.job !== job || pool.prepared !== prepared) return
    prepared.line = line
    const urls = await voiceAside([{ index, t: line }])
    const url = urls.get(index) || ""
    if (!url) throw new Error("这段没有读出来。")
    if (!steerPool || steerPool !== pool || pool.job !== job || pool.prepared !== prepared) return
    prepared.url = url
    if (pool.awaitDrop) spliceSteerClip(prepared)
  })().catch((error) => {
    prepared.error = error
    if (steerPool === pool && pool.job === job && pool.prepared === prepared && pool.awaitDrop) {
      pool.prepared = null
      pool.awaitDrop = false
      beginSteerDrop(pool)
    }
  }).finally(() => {
    prepared.pending = false
  })
}

function spliceSteerClip(clip) {
  const pool = steerPool
  const feed = speechFeed
  if (!clip || clip.used || !clip.url || !pool || pool.job !== clip.job) return
  clip.used = true
  pool.awaitDrop = false
  if (!feed || !speechBusy) {
    playPreparedAside(clip).catch(() => {})
    beginSteerVisit(false)
    showToast("插进来了，接着讲。")
    return
  }
  const anchor = document.querySelector("#cue .cue-list section.is-reading")
  insertCueSectionsAfter([{ k: "插播", t: clip.line }], clip.index, anchor)
  const section = cueSection(clip.index)
  if (!section) return
  const audio = section.querySelector("audio") || cueAudio(section, clip.url, false)
  if (!audio.src && !audio.currentSrc) audio.src = clip.url
  audio.dataset.steerInsert = "1"
  const place = Math.min(Math.max(speechAt + 1, 0), feed.playlist.length)
  feed.playlist.splice(place, 0, audio)
  if (!feed.placed) feed.placed = new Set()
  feed.placed.add(clip.index)
  wakeSpeech()
  showToast("插进来了，接着讲。")
  beginSteerVisit(false)
}

async function playPreparedAside(clip) {
  const list = document.querySelector("#cue .cue-list")
  const section = buildCueSection({ k: "插播", t: clip.line }, clip.index, true)
  section.classList.add("is-steer")
  if (list) list.append(section)
  syncCueEmpty()
  const audio = cueAudio(section, clip.url, false)
  audio.dataset.steerInsert = "1"
  keepFilmThroughSteer(audio)
  requestAnimationFrame(() => scrollSteerCue(clip.index))
  await playCueAudio(audio)
}

function beginSteerDrop(pool) {
  if (!pool || pool.busy || !pool.lines.length) return
  pool.busy = true
  const job = pool.job
  speakSteerInsert(job).finally(() => {
    if (!steerPool || steerPool !== pool || steerPool.job !== job) return
    pool.busy = false
  })
}

function missSteerDrop(pool, job) {
  if (!steerPool || steerPool !== pool || pool.job !== job) return
  pool.misses += 1
  if (pool.visit && pool.misses < 2) {
    pool.visit.done = false
    pool.visit.kind = "group"
    pool.visit.heard = Math.max(0, pool.visit.need - 1)
    return
  }
  if (pool.visit) pool.visit.done = true
  showToast("这段没有插上。")
}

async function writeSteerLine(gist) {
  const written = await window.pianxi.writeLiveContinue({
    name: opened.name,
    category: opened.category,
    brief: opened.brief,
    inserts: opened.inserts,
    script: opened.script,
    minutes: 60,
    steer: gist,
    insert: true,
  })
  const line = written && written.script && written.script[0] && String(written.script[0].t || "").trim()
  if (!line) throw new Error("这段没有写出来。")
  return line
}

async function playSteerAside(line) {
  if (stageGameOn()) return
  const owner = opened && opened.id
  const feed = speechFeed
  const index = nextSteerIndex()
  const token = Number.isInteger(feed && feed.token) ? feed.token : (Number.isInteger(speechToken) ? speechToken : 0)
  if (feed && !Number.isInteger(feed.token)) feed.token = token
  const list = document.querySelector("#cue .cue-list")
  const section = buildCueSection({ k: "插播", t: line }, index, true)
  section.classList.add("is-steer")
  if (list) list.append(section)
  syncCueEmpty()
  if (feed) {
    feed.steerExpect = new Set([index])
    if (!feed.steerAudios) feed.steerAudios = new Map()
  }
  let url = ""
  const waitPart = new Promise((resolve) => {
    const off = window.pianxi.onLiveSpeech((part) => {
      if (!part || part.index !== index || part.token !== token || !part.url) return
      url = part.url
      off()
      resolve()
    })
    window.setTimeout(() => {
      off()
      resolve()
    }, 20000)
  })
  if (stageGameOn()) return
  await window.pianxi.readLiveMore(speechJob(token, [{ index, text: line }], opened && opened.id))
  if (!url) await waitPart
  let audio = feed && feed.steerAudios && feed.steerAudios.get(index)
  if (!audio && url) audio = cueAudio(section, url, false)
  if (!audio) audio = section.querySelector("audio")
  if (feed) feed.steerExpect = null
  if (!audio) throw new Error("这段没有读出来。")
  if (!steerPool || !opened || opened.id !== owner) {
    try { audio.pause() } catch {}
    return
  }
  audio.dataset.steerInsert = "1"
  keepFilmThroughSteer(audio)
  requestAnimationFrame(() => scrollSteerCue(index))
  await playCueAudio(audio)
}

async function finishSteerAtProductEnd(resumeLecture) {
  if (steerPool && steerPool.busy) {
    await waitSteerDrop()
    await waitCueQuiet()
  }
  const pool = steerPool
  const visit = pool && pool.visit
  if (!pool || !pool.lines.length || !opened || !visit || visit.done || visit.kind !== "end" || pool.busy) return
  visit.done = true
  const feed = speechFeed
  const clip = pool.prepared
  try {
    if (clip && clip.job === pool.job && clip.pending && clip.done) {
      try { await clip.done } catch {}
    }
    if (clip && clip.job === pool.job && clip.url && !clip.used) {
      if (!steerPool || steerPool !== pool) return
      clip.used = true
      if (feed && !feed.steerHeld) armSteerHold(feed)
      await waitCueQuiet()
      await playPreparedAside(clip)
      showToast("插进来了，接着讲。")
      if (resumeLecture !== false && speechFeed === feed) releaseSteerHold(feed)
      return
    }
    if (!steerPool || steerPool !== pool) {
      if (speechFeed === feed) releaseSteerHold(feed)
      return
    }
    if (feed && !feed.steerHeld) armSteerHold(feed)
    await waitCueQuiet()
    const line = await writeSteerLine(pickSteerGist(pool))
    if (!steerPool || steerPool !== pool) {
      if (speechFeed === feed) releaseSteerHold(feed)
      return
    }
    await playSteerAside(line)
    showToast("插进来了，接着讲。")
    if (resumeLecture !== false && speechFeed === feed) releaseSteerHold(feed)
  } catch (error) {
    if (speechFeed === feed) releaseSteerHold(feed)
    toastError(error, "这段没有插上。")
  }
}

async function speakSteerInsert(job) {
  if (stageGameOn()) return
  const feed = speechFeed
  const productId = opened && opened.id
  const token = speechToken
  const pool = steerPool
  if (!feed || !opened || !pool || pool.job !== job || !pool.lines.length) return
  const live = document.querySelector("#cue .cue-list section.is-reading audio")
  if (!steerDropRoom(live)) {
    if (pool.visit) {
      pool.visit.kind = "end"
      pool.visit.done = false
    }
    return
  }
  const gist = pickSteerGist(pool)
  armSteerHold(feed)
  try {
    const line = await writeSteerLine(gist)
    const same = steerPool === pool && pool.job === job && opened && opened.id === productId && speechToken === token && speechFeed === feed
    if (!same) {
      if (speechFeed === feed) releaseSteerHold(feed)
      return
    }
    if ((roamOnLastLoop() || (lineupRoam && lineupRoam.mode === "order")) && filmSecondsLeft() < speechSeconds(null, line) + ROAM_SPEECH_PAD) {
      releaseSteerHold(feed)
      if (pool.visit) {
        pool.visit.kind = "end"
        pool.visit.done = false
      }
      return
    }
    const index = nextSteerIndex()
    insertCueSectionsAfter([{ k: "插播", t: line }], index, feed.steerAnchor)
    requestAnimationFrame(() => scrollSteerCue(index))
    feed.steerExpect = new Set([index])
    feed.steerAudios = new Map()
    feed.synthDone = false
    if (stageGameOn()) {
      releaseSteerHold(feed)
      return
    }
    try {
      await window.pianxi.readLiveMore(speechJob(feed.token, [{ index, text: line }], feed.productId))
    } catch (error) {
      releaseSteerHold(feed)
      missSteerDrop(pool, job)
      toastError(error, "这段没有读出来。")
      return
    }
    const still = steerPool === pool && pool.job === job && opened && opened.id === productId && speechToken === token && speechFeed === feed
    if (!still) {
      if (speechFeed === feed) releaseSteerHold(feed)
      return
    }
    const deadline = Date.now() + 8000
    while (feed.steerExpect && feed.steerExpect.size && Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 50))
    }
    const audio = feed.steerAudios && feed.steerAudios.get(index)
    feed.steerExpect = null
    if (!audio) {
      releaseSteerHold(feed)
      missSteerDrop(pool, job)
      showToast("这段没有读出来。")
      return
    }
    audio.dataset.steerInsert = "1"
    pool.misses = 0
    commitSteerPlayback(feed, [index], [audio])
    beginSteerVisit(false)
    showToast("插进来了，接着讲。")
  } catch (error) {
    if (speechFeed === feed) releaseSteerHold(feed)
    missSteerDrop(pool, job)
    toastError(error, "这段没有插上。")
  } finally {
    if (speechFeed === feed) {
      feed.steering = false
      feed.synthDone = true
      if (!feed.steerHeld) feed.reading = false
      wakeSpeech()
    }
  }
}

async function speakSteer(note) {
  if (stageGameOn()) return
  if (!opened) return
  const feed = speechFeed
  if (feed) armSteerHold(feed)
  try {
    const written = await window.pianxi.writeLiveContinue({
      name: opened.name,
      category: opened.category,
      brief: opened.brief,
      inserts: opened.inserts,
      script: opened.script,
      minutes: 60,
      steer: note,
    })
    if (!opened) {
      releaseSteerHold(feed)
      return
    }
    const room = 800 - opened.script.length
    const fresh = (written && written.script || []).slice(0, room)
    if (!fresh.length) {
      releaseSteerHold(feed)
      showToast("这场已经写得很长了，这段先不接。")
      return
    }
    const start = opened.script.length
    const anchor = feed && feed.steerAnchor
    insertCueSectionsAfter(fresh, start, anchor)
    requestAnimationFrame(() => scrollSteerCue(start))
    opened.script = opened.script.concat(fresh)
    if (metaNode) metaNode.textContent = lineOf(opened)
    const added = fresh
      .map((block, index) => ({ index: start + index, text: String(block.t || "").trim() }))
      .filter((block) => block.text)
    try {
      const saved = await window.pianxi.saveLive(opened.id, { script: opened.script })
      products = saved.products
    } catch (error) {
      toastError(error, "这段讲完会在，没有记下。")
    }
    const live = speechFeed
    if (!live || live !== feed || !added.length) {
      releaseSteerHold(feed)
      showToast("已经写进讲解。")
      return
    }
    live.steerExpect = new Set(added.map((block) => block.index))
    live.steerAudios = new Map()
    live.synthDone = false
    if (stageGameOn()) {
      releaseSteerHold(feed)
      return
    }
    try {
      await window.pianxi.readLiveMore(speechJob(live.token, added, live.productId))
    } catch (error) {
      releaseSteerHold(live)
      toastError(error, "这段没有读出来。")
      return
    }
    const deadline = Date.now() + 3000
    while (live.steerExpect && live.steerExpect.size && Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 50))
    }
    const indexes = []
    const audios = []
    for (const block of added) {
      const audio = live.steerAudios && live.steerAudios.get(block.index)
      if (!audio) continue
      indexes.push(block.index)
      audios.push(audio)
    }
    live.steerExpect = null
    if (!audios.length) {
      releaseSteerHold(live)
      showToast("这段没有读出来。")
      return
    }
    const afterCurrent = Boolean(live.steerHeld)
    commitSteerPlayback(live, indexes, audios)
    showToast(afterCurrent ? "这段讲完就讲你的调控。" : "已经写进讲解。")
  } catch (error) {
    releaseSteerHold(speechFeed === feed ? feed : null)
    toastError(error, "这段没有讲出来。")
  } finally {
    if (speechFeed && speechFeed === feed) {
      speechFeed.steering = false
      speechFeed.synthDone = true
      if (!speechFeed.steerHeld) speechFeed.reading = false
      wakeSpeech()
    }
  }
}

async function continueLecture() {
  if (stageGameOn()) return
  const feed = speechFeed
  if (!feed || feed.extending || feed.steering || feed.capped) return
  if (feed.extend === false && feed.misses >= 3) return
  if (lectureEndsAt && lectureEndsAt - Date.now() < 20000) return
  if (lineupRoam && lineupRoam.speechSeal && !(lineupRoam.freshSpeak || !lectureTailReady())) return
  if (roamOnLastLoop() && !roamSinglePass() && filmSecondsLeft() < 6 && lectureTailReady() && !(lineupRoam && lineupRoam.freshSpeak)) {
    lineupRoam.speechSeal = true
    return
  }
  if (!lectureTailReady()) {
    reclaimUnheardScript()
    return
  }
  feed.extending = true
  feed.extend = true
  forgetPlayedSpeech()
  const before = opened.script.length
  try {
    const minutes = lectureEndsAt ? Math.max(1, Math.ceil((lectureEndsAt - Date.now()) / 60000)) : 30
    const written = await window.pianxi.writeLiveContinue({
      name: opened.name,
      category: opened.category,
      brief: opened.brief,
      inserts: opened.inserts,
      intro: opened.intro,
      script: opened.script,
      topics: opened.topics || [],
      specs: opened.specs || {},
      minutes,
      free: Boolean(feed.free),
    })
    if (speechFeed !== feed) return
    const room = 800 - opened.script.length
    const fresh = (written && written.script || []).slice(0, room)
    if (!fresh.length) {
      feed.capped = true
      return
    }
    const cutoff = playedScriptIndex()
    if (cutoff != null) await dropCueBefore(cutoff)
    if (speechFeed !== feed) return
    const start = opened.script.length
    appendCueSections(fresh, start)
    requestAnimationFrame(() => showFreshCue(start))
    opened.script = opened.script.concat(fresh)
    metaNode.textContent = lineOf(opened)
    const added = fresh
      .map((block, index) => ({ index: start + index, text: String(block.t || "").trim() }))
      .filter((block) => block.text)
    feed.misses = 0
    feed.missedAt = -1
    feed.order.push(...added.map((block) => block.index))
    feed.waiting.push(...added)
    feed.synthDone = false
    try {
      const saved = await window.pianxi.saveLive(opened.id, { script: opened.script })
      products = saved.products
    } catch (error) {
      toastError(error, "续写还在这场里，没有记下。")
    }
    if (speechFeed !== feed || stageGameOn()) return
    feed.token = speechToken
    await window.pianxi.readLiveMore(speechJob(feed.token, added, feed.productId))
  } catch (error) {
    if (speechFeed !== feed || speechToken !== feed.token) return
    feed.misses = (feed.misses || 0) + 1
    feed.missedAt = speechAt
    if (opened && opened.script.length === before && feed.misses >= 3) feed.extend = false
    toastError(error, "后面没有接上。")
  } finally {
    if (speechFeed === feed) {
      feed.extending = false
      feed.synthDone = true
      feed.reading = false
      wakeSpeech()
    }
  }
}

document.querySelector("#cue-pitch")?.addEventListener("click", async () => {
  const button = document.querySelector("#cue-pitch")
  if (!opened || !opened.name || !button || button.disabled) return
  if (!window.pianxi || !window.pianxi.estimateLivePitch || !window.pianxi.writeLivePitch) return
  const taken = Array.isArray(opened.pitches) ? opened.pitches.length : 0
  let estimate
  try {
    estimate = await window.pianxi.estimateLivePitch({ name: opened.name, taken })
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const ok = await askCost("按名称写一段", `围绕「${opened.name}」写几句能在直播里念的话，大约 ${estimate.money}。确认后才会写。`, { cancel: "先不写", ok: "写一段" })
  if (!ok || !opened) return
  try {
    await holdButton(button, true, async () => {
      const data = await window.pianxi.writeLivePitch({
        id: opened.id,
        name: opened.name,
        taken: Array.isArray(opened.pitches) ? opened.pitches.length : 0,
      })
      if (data && data.opened && opened && opened.id === data.opened.id) {
        opened = data.opened
        const index = liveLineup.findIndex((item) => item.id === opened.id)
        if (index >= 0) liveLineup[index] = opened
      }
      paintPitchList(data && data.opened ? data.opened : opened, data && data.script ? data.script.length : 0)
    })
  } catch (error) {
    toastError(error, "这一段没有写出来。")
  }
})

document.querySelector("#live-read").addEventListener("click", async () => {
  if (remoteSpeechOff) return
  if (stageGameOn()) {
    showToast("游戏里先不读。")
    return
  }
  const heldSpeech = speechHold
  if (heldSpeech && lectureLeft()) {
    resumeSpeech()
    return
  }
  if (speechBusy || speechAsking) return
  if (!opened) return
  const freeStart = !opened.script.length
  let blocks = []
  if (!freeStart) {
    blocks = opened.script
      .map((block, index) => ({ index, text: String(block.t || "").trim() }))
      .filter((block) => block.text)
    if (!blocks.length) {
      showToast("这几段还没有字。")
      return
    }
  }
  speechAsking = true
  let settings
  let picked = null
  try {
    picked = await askHours()
    if (!picked) return
    if (freeStart) {
      let estimate
      try {
        estimate = await window.pianxi.estimateLiveScript({
          name: opened.name,
          category: opened.category,
          brief: opened.brief,
          inserts: opened.inserts,
          intro: opened.intro,
          free: true,
        })
      } catch (error) {
        toastError(error, "这一次没有估出来。")
        picked = null
        return
      }
      const follow = picked.extend ? "讲到后面，就接着按这款自由讲。" : "这一次先讲开场。"
      const ok = await askCost("按这款自由开讲", `上一场的讲解已经结束。按「${opened.name}」这款商品自由写开场，大约 ${estimate.money}。${follow}确认后才会写，写完就开讲。`, { cancel: "先不讲", ok: "开讲" })
      if (!ok) {
        picked = null
        return
      }
      let written
      setCueWaiting(true)
      try {
        written = await window.pianxi.writeLiveScript({
          name: opened.name,
          category: opened.category,
          brief: opened.brief,
          inserts: opened.inserts,
          intro: opened.intro,
          free: true,
        })
      } catch (error) {
        setCueWaiting(false)
        toastError(error, "这一次没有写出来。")
        picked = null
        return
      }
      const fresh = (written && written.script || []).filter((block) => String(block.t || "").trim())
      if (!fresh.length) {
        setCueWaiting(false)
        showToast("这一次没有写出来。")
        picked = null
        return
      }
      try {
        const saved = await window.pianxi.saveLive(opened.id, { script: fresh })
        products = saved.products
        opened = saved.opened
      } catch (error) {
        setCueWaiting(false)
        toastError(error, "开场写好了，没有记下。")
        picked = null
        return
      }
      openLiveDesk(opened)
      setCueWaiting(false)
      metaNode.textContent = lineOf(opened)
      blocks = opened.script
        .map((block, index) => ({ index, text: String(block.t || "").trim() }))
        .filter((block) => block.text)
    }
    try {
      settings = await window.pianxi.getSettings()
    } catch (error) {
      toastError(error, "设置没有打开。")
      picked = null
      return
    }
    const cloned = String(settings.speechSpeaker || "").startsWith("S_")
    if (cloned && !settings.speechCloneKey) {
      showToast("还没有豆包语音 API Key。到设置里，Agent Plan 专属 Key 下面填上。")
      picked = null
      return
    }
    if (!cloned && !settings.speechKey) {
      showToast("还没有 Agent Plan 的专属 Key。到设置里填上，再来读。")
      picked = null
      return
    }
  } finally {
    speechAsking = false
  }
  if (!opened || !picked) return
  if (heldSpeech) {
    if (picked.duration) startLectureClock(picked.duration)
    lectureMotion = "read"
    document.querySelector("#live-read").setAttribute("aria-pressed", "true")
    if (speechFeed) speechFeed.extend = picked.extend
    resumeSpeech()
    return
  }
  closeSpeechFeed()
  const audible = blocks.filter((block) => audioForProduct(cueSection(block.index), opened && opened.id))
  const missing = blocks.filter((block) => !audible.includes(block))
  const feed = {
    token: 0,
    productId: opened && opened.id || "",
    playlist: audible.map((block) => cueSection(block.index).querySelector("audio")),
    order: blocks.map((block) => block.index),
    orderCursor: 0,
    pending: new Map(),
    waiting: missing.map((block) => ({ index: block.index, text: block.text })),
    extend: picked.extend,
    free: freeStart,
    reading: missing.length > 0,
    synthDone: missing.length === 0,
    extending: false,
    misses: 0,
    missedAt: -1,
    capped: false,
    skipped: new Set(),
    off: null,
  }
  speechFeed = feed
  if (picked.duration) startLectureClock(picked.duration)
  lectureMotion = "read"
  document.querySelector("#live-read").setAttribute("aria-pressed", "true")
  if (freeStart) document.querySelectorAll("#cue .cue-sound").forEach((node) => node.remove())
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  runSpeech(feed.playlist, 0, true)
  feed.off = window.pianxi.onLiveSpeech(acceptSpeech)
  if (!missing.length || stageGameOn()) return
  try {
    const read = freeStart ? window.pianxi.readLiveScript : window.pianxi.readLiveMore
    await read(speechJob(feed.token, missing, feed.productId))
  } catch (error) {
    if (speechFeed !== feed || speechToken !== feed.token) return
    if (!feed.playlist.length) {
      feed.extend = false
      feed.waiting = []
      toastError(error, "这一次没有读出来。")
    }
  } finally {
    if (speechFeed === feed) {
      feed.synthDone = true
      feed.reading = false
      wakeSpeech()
    }
  }
})

window.pianxi.liveBoard().then((data) => {
  products = data.products || []
  showLibrary()
}).catch((error) => {
  toastError(error, "直播助手没有打开。")
})
