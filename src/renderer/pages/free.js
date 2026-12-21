const thread = document.querySelector("#free-thread")
const empty = document.querySelector("#free-empty")
const log = document.querySelector("#free-log")
const pending = document.querySelector("#free-pending")
const kindMenu = document.querySelector("#free-kind-menu")
const kindButton = document.querySelector("#free-kind")
const kindLabel = document.querySelector("#free-kind-label")
const kindPop = document.querySelector("#free-kind-pop")
const specMenu = document.querySelector("#free-spec-menu")
const specButton = document.querySelector("#free-spec")
const specLabel = document.querySelector("#free-spec-label")
const specPop = document.querySelector("#free-spec-pop")
const tierGroup = document.querySelector("#free-tier-group")
const countGroup = document.querySelector("#free-count-group")
const lengthGroup = document.querySelector("#free-length-group")
const qualityGroup = document.querySelector("#free-quality-group")
const secondsNode = document.querySelector("#free-seconds")
const ratiosNode = document.querySelector("#free-ratios")
const ratioNote = document.querySelector("#free-ratio-note")
const qualitiesNode = document.querySelector("#free-qualities")
const tiersNode = document.querySelector("#free-tiers")
const countsNode = document.querySelector("#free-counts")
const costNode = document.querySelector("#free-cost")
const textField = document.querySelector("#free-text")
const addButton = document.querySelector("#free-add")
const shotSide = document.querySelector("#free-side")
const goButton = document.querySelector("#free-go")
const askDialog = document.querySelector("#ask-dialog")
const askTitle = document.querySelector("#ask-title")
const askText = document.querySelector("#ask-text")
const askCancel = document.querySelector("#ask-cancel")
const askOk = document.querySelector("#ask-ok")
const refMenu = document.querySelector("#free-ref-menu")
const view = document.querySelector("#free-view")
const viewImage = document.querySelector("#free-view-image")
const viewVideo = document.querySelector("#free-view-video")
const viewCaption = document.querySelector("#free-view-caption")
const viewPrev = document.querySelector("#free-view-prev")
const viewNext = document.querySelector("#free-view-next")

const RATIO_LABELS = { "9:16": "竖版", "16:9": "横版", "1:1": "正方" }
const RESOLUTION_LABELS = { "480p": "480p", "720p": "720p", "1080p": "1080p", "4k": "4K" }
const LENGTHS = [5, 10, 15, 20, 25, 30]
const RATIOS = ["9:16", "16:9", "1:1"]
const RESOLUTIONS = ["480p", "720p", "1080p", "4k"]
const TIERS = ["1K", "1.5K", "2K"]
const COUNTS = [1, 2, 3, 4]
const PLACEHOLDERS = {
  video: "写下想要的画面。可以带上参考图，也可以只写一段话。",
  image: "结合图片，写下想要的画面",
  chat: "写下想说的话。",
}
const CHAT_INPUT_YUAN = 3
const CHAT_OUTPUT_YUAN = 15
const CHAT_IMAGE_TOKENS = 1500
const CHAT_OUTPUT_TOKENS = 500
let videoQuote = { key: "", text: "" }
let state = null
let shots = []
let pageReady = false
let arkCatalog = null
let arkSaved = { language: "", image: "", video: "" }
const tempModels = { image: "", video: "", chat: "" }
let kindModelsTimer = 0
let holding = null
let pollTimer = 0
let painted = false
let sending = false
let finishing = false
let refTarget = null
let viewPath = ""
let viewGallery = []
let viewIndex = 0
let viewBaseCaption = ""
let viewCloseTimer = 0
const known = new Set()
const enteringShots = new Set()
const composer = document.querySelector("#free-composer")
const chatList = document.querySelector("#free-chat-list")
const chatNew = document.querySelector("#free-chat-new")
const chatsAside = document.querySelector("#free-chats")
const chatFold = document.querySelector("#free-chat-fold")
const freeMain = document.querySelector("#free-main")
const enteringChats = new Set()

function chatsNarrow() {
  return chatsAside.classList.contains("is-narrow")
}

function paintChatFold() {
  const narrow = chatsNarrow()
  chatFold.dataset.icon = narrow ? "side-open" : "side-fold"
  chatFold.setAttribute("aria-expanded", narrow ? "false" : "true")
  chatFold.setAttribute("aria-label", narrow ? "展开对话" : "收起对话")
  const old = chatFold.querySelector(".icon")
  if (old) old.remove()
  if (typeof mountIcons === "function") mountIcons(chatFold)
}

function setChatsNarrow(narrow) {
  chatsAside.classList.toggle("is-narrow", narrow)
  paintChatFold()
  try { localStorage.setItem("pianxi-free-chats-narrow", narrow ? "1" : "0") } catch { /* 记不住就只改这一次 */ }
}

try {
  if (localStorage.getItem("pianxi-free-chats-narrow") === "1") chatsAside.classList.add("is-narrow")
} catch { /* 用展开的宽度 */ }
paintChatFold()
let sendingChatId = ""
let applyingComposer = false

function ask(title, text, okLabel, cancelLabel) {
  askTitle.textContent = title
  askText.textContent = text
  askOk.textContent = okLabel || "生成这一条"
  askCancel.textContent = cancelLabel || "先不生成"
  openDialog(askDialog)
  return new Promise((resolve) => {
    let settled = false
    const askForm = document.querySelector("#ask-form")
    function finish(value) {
      if (settled) return
      settled = true
      askForm.removeEventListener("submit", onSubmit)
      askCancel.removeEventListener("click", onCancel)
      askDialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      askOk.classList.remove("danger")
      closeDialog(askDialog).then(() => resolve(value))
    }
    function onSubmit(event) {
      event.preventDefault()
      finish(true)
    }
    function onCancel() { finish(false) }
    function onBackdrop(event) {
      if (event.target === askDialog) finish(false)
    }
    function onKey(event) {
      if (event.key === "Escape") finish(false)
    }
    askForm.addEventListener("submit", onSubmit)
    askCancel.addEventListener("click", onCancel)
    askDialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

const toldFailures = new Set()

function plainError(error, fallback) {
  const message = String(error && error.message || "").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "").trim()
  return message || fallback
}

function tellFailure(message) {
  const text = String(message || "").trim() || "这次没有生成。"
  askCancel.hidden = true
  return ask("这次没有生成", text, "知道了").finally(() => {
    askCancel.hidden = false
  })
}

function noteFreshFailures(previous, next) {
  if (!previous || !next || previous.activeId !== next.activeId) return
  const before = new Map((previous.turns || []).map((turn) => [turn.id, turn.status]))
  for (const turn of next.turns || []) {
    const failed = turn.status === "failed" || turn.status === "expired" || turn.status === "cancelled"
    if (!failed || toldFailures.has(turn.id)) continue
    const wasLive = ["submitting", "queued", "running", "subtitling"].includes(before.get(turn.id))
    toldFailures.add(turn.id)
    if (!wasLive) continue
    const detail = String(turn.label || "").trim()
    if (detail) tellFailure(detail)
  }
}

function toastError(error, fallback) {
  showToast(plainError(error, fallback))
}

function buildChips(node, values, label, onPick) {
  node.replaceChildren()
  values.forEach((value) => {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.value = String(value)
    button.textContent = label(value)
    button.addEventListener("click", () => onPick(value))
    node.append(button)
  })
}

function markChips(node, current) {
  for (const button of node.querySelectorAll("button")) {
    button.classList.toggle("is-on", button.dataset.value === String(current))
  }
}

function formatYuan(value) {
  const yuan = Number(value) || 0
  if (yuan <= 0) return "0 元"
  if (yuan < 0.01) return "不到 0.01 元"
  return `${yuan.toFixed(2)} 元`
}

function imageCostText() {
  const yuan = state && state.imageYuan
  const each = yuan ? (shots.length ? yuan.reference : yuan.plain) : 0
  return formatYuan(each * (Number(state && state.count) || 1))
}

function textTokens(text) {
  let count = 0
  for (const char of String(text || "")) count += /[\u3400-\u9fff]/.test(char) ? 1 : 0.25
  return Math.ceil(count)
}

function chatCostText() {
  let input = 24
  const turns = state && Array.isArray(state.turns) ? state.turns : []
  for (const turn of turns) {
    if (turn.kind !== "chat") continue
    input += textTokens(turn.text) + textTokens(turn.reply)
  }
  input += textTokens(textField.value)
  input += sendableShots().length * CHAT_IMAGE_TOKENS
  return formatYuan((input * CHAT_INPUT_YUAN + CHAT_OUTPUT_TOKENS * CHAT_OUTPUT_YUAN) / 1000000)
}

function catalogKind(kind) {
  return kind === "chat" ? "language" : kind
}

function openedModels(kind) {
  const key = catalogKind(kind)
  const list = arkCatalog && Array.isArray(arkCatalog[key]) ? arkCatalog[key] : []
  return list.filter((item) => item && item.opened === true && item.id)
}

function modelLabel(item) {
  const id = String(item && item.id || "").trim()
  const retiring = item && item.status === "Retiring" ? "（即将下线）" : ""
  return `${id}${retiring}`
}

function chosenModel(kind) {
  const opened = openedModels(kind)
  const temp = tempModels[kind] || ""
  if (temp && opened.some((item) => item.id === temp)) return temp
  const saved = arkSaved[catalogKind(kind)] || ""
  if (saved && opened.some((item) => item.id === saved)) return saved
  if (opened[0]) return opened[0].id
  return saved
}

function hideKindModels() {
  window.clearTimeout(kindModelsTimer)
  kindModelsTimer = 0
  for (const row of kindPop.querySelectorAll(".free-kind-row")) {
    row.classList.remove("is-open")
    const fly = row.querySelector(".free-kind-models")
    if (!fly) continue
    fly.hidden = true
    fly.classList.remove("is-open", "is-left")
    fly.style.top = ""
  }
}

function placeKindModels(fly) {
  fly.classList.remove("is-left")
  fly.style.top = "0px"
  const box = fly.getBoundingClientRect()
  if (box.right > window.innerWidth - 12) fly.classList.add("is-left")
  const overflow = fly.getBoundingClientRect().bottom - (window.innerHeight - 12)
  if (overflow > 0) fly.style.top = `${-overflow}px`
}

function showKindModels(row) {
  if (!row) return
  window.clearTimeout(kindModelsTimer)
  kindModelsTimer = 0
  for (const other of kindPop.querySelectorAll(".free-kind-row")) {
    if (other === row) continue
    other.classList.remove("is-open")
    const fly = other.querySelector(".free-kind-models")
    if (!fly) continue
    fly.hidden = true
    fly.classList.remove("is-open", "is-left")
    fly.style.top = ""
  }
  const fly = row.querySelector(".free-kind-models")
  if (!fly) return
  row.classList.add("is-open")
  fly.hidden = false
  fly.classList.remove("is-open")
  if (!motionReduced()) {
    void fly.offsetWidth
    fly.classList.add("is-open")
  }
  placeKindModels(fly)
}

function paintKindModels() {
  for (const row of kindPop.querySelectorAll(".free-kind-row")) {
    const kind = row.dataset.kind
    const fly = row.querySelector(".free-kind-models")
    if (!fly) continue
    const opened = openedModels(kind)
    const current = chosenModel(kind)
    const signature = `${current}|${opened.map((item) => item.id).join(",")}`
    if (fly.dataset.signature === signature && fly.childElementCount) {
      for (const button of fly.querySelectorAll("button[data-model]")) {
        button.classList.toggle("is-on", button.dataset.model === current)
      }
      continue
    }
    fly.dataset.signature = signature
    fly.replaceChildren()
    if (!opened.length) {
      const empty = document.createElement("div")
      empty.className = "list-empty"
      empty.innerHTML = `<span class="list-empty-mark" data-icon="spark"></span><p>还没有已开通的模型。</p>`
      fly.append(empty)
      if (typeof mountIcons === "function") mountIcons(fly)
      continue
    }
    for (const item of opened) {
      const button = document.createElement("button")
      button.type = "button"
      button.dataset.kind = kind
      button.dataset.model = item.id
      button.title = item.id
      const label = document.createElement("span")
      label.textContent = modelLabel(item)
      button.append(label)
      if (item.id === current) button.classList.add("is-on")
      fly.append(button)
    }
  }
}

async function loadArkCatalog() {
  try {
    const settings = await window.pianxi.getSettings()
    arkCatalog = settings && settings.arkCatalog || null
    arkSaved = {
      language: String(settings && settings.arkLanguageModel || ""),
      image: String(settings && settings.arkImageModel || ""),
      video: String(settings && settings.arkVideoModel || ""),
    }
  } catch {
    arkCatalog = null
  }
  paintKindModels()
}

function closeMenus() {
  hideKindModels()
  for (const menu of [kindMenu, specMenu]) {
    menu.classList.remove("is-open")
    menu.querySelector(".free-menu-pop").hidden = true
    menu.querySelector(":scope > button").setAttribute("aria-expanded", "false")
  }
}

function toggleMenu(menu) {
  const open = menu.classList.contains("is-open")
  closeMenus()
  if (open) return
  menu.classList.add("is-open")
  menu.querySelector(".free-menu-pop").hidden = false
  menu.querySelector(":scope > button").setAttribute("aria-expanded", "true")
  if (menu === kindMenu) loadArkCatalog()
}

function paintSpec(parts) {
  const slots = [...specLabel.querySelectorAll("[data-part]")]
  const splits = [...specLabel.querySelectorAll(".free-spec-split")]
  slots.forEach((slot, index) => {
    const text = parts[index] || ""
    slot.textContent = text
    slot.hidden = !text
  })
  splits.forEach((split, index) => {
    split.hidden = !parts[index] || !parts[index + 1]
  })
}

function resolutionLabel(value) {
  return RESOLUTION_LABELS[value] || "720p"
}

function imageRatioValue() {
  if (!state) return ""
  if (state.imageRatio === "" || RATIOS.includes(state.imageRatio)) return state.imageRatio
  return RATIOS.includes(state.ratio) ? state.ratio : ""
}

function shapeText(turn) {
  if (RATIO_LABELS[turn.ratio]) return RATIO_LABELS[turn.ratio]
  if (turn.kind === "image") return "智能"
  return turn.ratio || ""
}

function syncComposer() {
  if (!state) return
  const imageMode = state.kind === "image"
  const chatMode = state.kind === "chat"
  kindLabel.textContent = chatMode ? "纯聊天" : imageMode ? "图片生成" : "视频生成"
  const nextIcon = chatMode ? "chat" : imageMode ? "image" : "film"
  for (const node of [kindButton, empty.querySelector(".list-empty-mark")]) {
    if (!node || node.dataset.icon === nextIcon) continue
    node.dataset.icon = nextIcon
    const old = node.querySelector(".icon")
    if (old) old.remove()
    if (typeof mountIcons === "function") mountIcons(node)
  }
  for (const button of kindPop.querySelectorAll(".free-kind-pick")) {
    button.classList.toggle("is-on", button.dataset.kind === state.kind)
  }
  paintKindModels()
  shotSide.hidden = chatMode
  specMenu.hidden = chatMode
  if (chatMode) {
    specMenu.classList.remove("is-open")
    specPop.hidden = true
    specButton.setAttribute("aria-expanded", "false")
  }
  tierGroup.hidden = !imageMode
  countGroup.hidden = !imageMode
  qualityGroup.hidden = imageMode || chatMode
  lengthGroup.hidden = imageMode || chatMode
  ratioNote.hidden = !imageMode
  const tier = state.tier || "2K"
  const count = state.count || 1
  const resolution = RESOLUTIONS.includes(state.resolution) ? state.resolution : "720p"
  const pictureRatio = imageRatioValue()
  markChips(ratiosNode, imageMode ? pictureRatio : state.ratio)
  markChips(qualitiesNode, resolution)
  markChips(tiersNode, tier)
  markChips(countsNode, count)
  markChips(secondsNode, state.seconds)
  paintSpec(imageMode
    ? [pictureRatio || "智能", tier, `${count}张`]
    : [state.ratio, resolutionLabel(resolution), `${state.seconds} 秒`])
  if (document.activeElement !== textField) textField.placeholder = PLACEHOLDERS[chatMode ? "chat" : imageMode ? "image" : "video"]
  const goLabel = goButton.querySelector(".wait-label")
  if (goLabel) goLabel.textContent = chatMode ? "发送" : "生成"
  goButton.setAttribute("aria-label", chatMode ? "发送" : "生成")
  if (chatMode) {
    costNode.textContent = `预计花费 ${chatCostText()}`
    return
  }
  if (imageMode) {
    costNode.textContent = `预计花费 ${imageCostText()}`
    return
  }
  const key = `${state.seconds}|${state.ratio}|${resolution}`
  costNode.textContent = videoQuote.key === key && videoQuote.text ? `预计花费 ${videoQuote.text}` : "预计花费"
  if (videoQuote.key !== key) refreshVideoQuote(key)
}

async function refreshVideoQuote(key) {
  try {
    const estimate = await window.pianxi.estimateFilm({ seconds: state.seconds, ratio: state.ratio, resolution: state.resolution || "720p" })
    videoQuote = { key, text: estimate.money }
    if (state && state.kind === "video" && `${state.seconds}|${state.ratio}|${state.resolution || "720p"}` === key) {
      costNode.textContent = `预计花费 ${estimate.money}`
    }
  } catch { /* 报价失败时先留着原来的字 */ }
}

function running(turn) {
  return ["submitting", "queued", "running", "subtitling"].includes(turn.status)
}

function refCap() {
  return 10
}

function capNotice() {
  if (state && state.kind === "video") return "一次最多 10 张参考图。多出来的没有放进来。"
  if (state && state.kind === "chat") return "一次最多 10 张图。多出来的没有放进来。"
  return "一次最多 10 张参考图。多出来的没有放进来。"
}

function sendableShots() {
  return shots.slice(0, refCap())
}

function paintShots() {
  pending.replaceChildren()
  pending.hidden = shots.length === 0
  shots.forEach((shot, index) => {
    const item = document.createElement("div")
    item.className = "free-shot"
    item.dataset.path = shot.path
    if (enteringShots.has(shot.path) && !motionReduced()) {
      item.classList.add("is-entering")
      item.addEventListener("animationend", () => {
        item.classList.remove("is-entering")
        enteringShots.delete(shot.path)
      }, { once: true })
    } else {
      enteringShots.delete(shot.path)
    }
    const open = document.createElement("button")
    open.type = "button"
    open.className = "free-shot-open"
    open.setAttribute("aria-label", shotOrderLabel(index))
    const img = document.createElement("img")
    img.src = shot.url
    img.alt = ""
    img.draggable = false
    open.append(img)
    open.addEventListener("click", () => {
      const gallery = shots.filter((item) => item && item.url)
      openPreview("image", shot.url, "参考图", shot.path, gallery)
    })
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "free-shot-remove"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "拿掉这张图")
    remove.addEventListener("click", async () => {
      askOk.classList.add("danger")
      const chatMode = state && state.kind === "chat"
      const ok = await ask("拿掉这张图", chatMode ? "这张图还没发出去。拿掉之后，这一次聊天不会带上它。" : "这张图还没发给模型。拿掉之后，这一次生成不会用它。", "拿掉这张图", "先留着")
      askOk.classList.remove("danger")
      if (!ok || !item.isConnected) return
      const finish = () => {
        if (!shots.some((current) => current.path === shot.path)) return
        shots = shots.filter((current) => current.path !== shot.path)
        enteringShots.delete(shot.path)
        paintShots()
      }
      if (motionReduced()) {
        finish()
        return
      }
      item.classList.add("is-leaving")
      item.addEventListener("animationend", finish, { once: true })
      window.setTimeout(finish, 400)
    })
    const order = document.createElement("span")
    order.className = "free-shot-index"
    order.textContent = String(index + 1)
    item.append(open, order, remove)
    pending.append(item)
  })
  if (typeof mountIcons === "function") mountIcons(pending)
  if (state && state.kind === "image") costNode.textContent = `预计花费 ${imageCostText()}`
  if (state && state.kind === "chat") costNode.textContent = `预计花费 ${chatCostText()}`
  rememberDraft()
}

function shotOrderLabel(index) {
  return `第 ${index + 1} 张参考图，点击放大，拖动可以换位置`
}

function refreshShotIndexes() {
  ;[...pending.querySelectorAll(".free-shot")].forEach((item, index) => {
    const tag = item.querySelector(".free-shot-index")
    if (tag) tag.textContent = String(index + 1)
    const open = item.querySelector(".free-shot-open")
    if (open) open.setAttribute("aria-label", shotOrderLabel(index))
  })
}

function slideShots(card, next) {
  const frames = [...pending.querySelectorAll(".free-shot")].filter((item) => item !== card).map((item) => [item, item.getBoundingClientRect()])
  if (next) pending.insertBefore(card, next)
  else pending.append(card)
  if (motionReduced()) return
  for (const [item, box] of frames) {
    const now = item.getBoundingClientRect()
    const dx = box.left - now.left
    const dy = box.top - now.top
    if (!dx && !dy) continue
    item.style.transition = "none"
    item.style.transform = `translate(${dx}px, ${dy}px)`
    void item.offsetWidth
    requestAnimationFrame(() => {
      item.style.transition = ""
      item.style.transform = ""
    })
  }
}

function placeShot(card, x) {
  const items = [...pending.querySelectorAll(".free-shot")].filter((item) => !item.classList.contains("is-leaving"))
  const boxes = new Map(items.map((item) => [item, item.getBoundingClientRect()]))
  const cardBox = boxes.get(card)
  if (!cardBox || items.length < 2) return
  const row = items.filter((item) => Math.abs(boxes.get(item).top - cardBox.top) < 8)
  const index = items.indexOf(card)
  const rowIndex = row.indexOf(card)
  if (rowIndex === 0 && x < cardBox.left && index > 0) {
    slideShots(card, items[index - 1])
    refreshShotIndexes()
    return
  }
  if (rowIndex === row.length - 1 && x > cardBox.right && index < items.length - 1) {
    slideShots(card, items[index + 1].nextElementSibling)
    refreshShotIndexes()
    return
  }
  let before = null
  for (const item of row) {
    if (item === card) continue
    const box = boxes.get(item)
    if (x < box.left + box.width / 2) {
      before = item
      break
    }
  }
  if (!before) {
    const last = row[row.length - 1]
    if (card === last) return
    slideShots(card, last.nextElementSibling)
    refreshShotIndexes()
    return
  }
  if (card.nextElementSibling === before) return
  slideShots(card, before)
  refreshShotIndexes()
}

function commitShotOrder() {
  const paths = [...pending.querySelectorAll(".free-shot")].map((item) => item.dataset.path).filter(Boolean)
  const byPath = new Map(shots.map((shot) => [shot.path, shot]))
  const next = paths.map((path) => byPath.get(path)).filter(Boolean)
  if (next.length !== shots.length) return
  shots = next
  refreshShotIndexes()
  rememberDraft()
}

function bindShotOrder() {
  let drag = null
  let suppressCard = null
  pending.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return
    const card = event.target.closest(".free-shot")
    if (!card || !pending.contains(card) || card.classList.contains("is-leaving")) return
    if (event.target.closest(".free-shot-remove")) return
    const box = card.getBoundingClientRect()
    drag = {
      pointer: event.pointerId,
      card,
      dx: event.clientX - box.left,
      x: event.clientX,
      active: false,
    }
    try { card.setPointerCapture(event.pointerId) } catch { /* 这次按下没有被系统接住 */ }
  })
  pending.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    if (!drag.active && Math.abs(event.clientX - drag.x) < 5) return
    if (!drag.active) {
      drag.active = true
      drag.card.classList.add("is-dragging")
      pending.classList.add("is-sorting")
    }
    event.preventDefault()
    placeShot(drag.card, event.clientX)
    drag.card.style.transform = "none"
    const box = drag.card.getBoundingClientRect()
    drag.card.style.transform = `translateX(${event.clientX - drag.dx - box.left}px)`
  })
  const end = (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    const card = drag.card
    const active = drag.active
    drag = null
    pending.classList.remove("is-sorting")
    card.classList.remove("is-dragging")
    if (!active) {
      card.style.transform = ""
      return
    }
    suppressCard = card
    if (motionReduced()) card.style.transform = ""
    else requestAnimationFrame(() => { card.style.transform = "" })
    card.classList.add("is-settled")
    window.setTimeout(() => card.classList.remove("is-settled"), 360)
    commitShotOrder()
  }
  pending.addEventListener("pointerup", end)
  pending.addEventListener("pointercancel", end)
  pending.addEventListener("click", (event) => {
    if (!suppressCard) return
    const card = event.target.closest(".free-shot")
    if (card !== suppressCard) return
    suppressCard = null
    event.preventDefault()
    event.stopPropagation()
  }, true)
}

function composerHasDraft() {
  return Boolean(textField.value.trim() || shots.length)
}

function frameShot(image) {
  if (!image || !image.path || !image.url) return null
  return { path: image.path, url: image.url }
}

async function restoreTurn(turn) {
  if (!turn) return
  if (composerHasDraft()) {
    const ok = await ask("放回这一条", "编辑框里还有没发出去的内容。放回去会换掉现在这些。", "放回这一条", "先留着")
    if (!ok) return
  }
  const imageMode = turn.kind === "image"
  const chatMode = turn.kind === "chat"
  textField.value = turn.text || ""
  fitFreeText()
  const cap = 10
  const kept = []
  const seen = new Set()
  for (const image of [...(Array.isArray(turn.images) ? turn.images : []), turn.firstFrame, turn.lastFrame]) {
    const shot = frameShot(image)
    if (!shot || seen.has(shot.path)) continue
    seen.add(shot.path)
    kept.push(shot)
    if (kept.length >= cap) break
  }
  shots = kept
  enteringShots.clear()
  shots.forEach((shot) => enteringShots.add(shot.path))
  const patch = { kind: chatMode ? "chat" : imageMode ? "image" : "video" }
  if (imageMode) patch.imageRatio = RATIOS.includes(turn.ratio) ? turn.ratio : ""
  else if (!chatMode && RATIOS.includes(turn.ratio)) patch.ratio = turn.ratio
  if (imageMode) {
    if (TIERS.includes(turn.tier)) patch.tier = turn.tier
    if (COUNTS.includes(Number(turn.count))) patch.count = Number(turn.count)
  } else if (!chatMode && LENGTHS.includes(Number(turn.seconds))) {
    patch.seconds = Number(turn.seconds)
    if (RESOLUTIONS.includes(turn.resolution)) patch.resolution = turn.resolution
  }
  try {
    state = await window.pianxi.saveFree(patch)
  } catch (error) {
    toastError(error, "没有放回编辑框。")
    return
  }
  paintShots()
  paint()
  textField.focus()
  const end = textField.value.length
  textField.setSelectionRange(end, end)
}

function absorbShots(picked) {
  const incoming = (Array.isArray(picked) ? picked : []).filter((image) => image && image.path && image.url)
  if (!incoming.length) return
  const cap = refCap()
  let added = 0
  let overflow = false
  for (const image of incoming) {
    if (shots.some((shot) => shot.path === image.path)) continue
    if (shots.length >= cap) {
      overflow = true
      break
    }
    enteringShots.add(image.path)
    shots.push(image)
    added += 1
  }
  if (added) paintShots()
  if (overflow) showToast(capNotice())
  else if (!added) showToast("这些图已经在参考图里。")
}

function resultMedia(kind, url, caption, arrive, path, gallery) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "free-open"
  button.setAttribute("aria-label", kind === "video" ? "放大看这条视频" : "放大看这张图")
  const media = kind === "video" ? document.createElement("video") : document.createElement("img")
  if (kind === "video") {
    media.playsInline = true
    media.muted = true
    media.preload = "metadata"
    media.src = url
  } else {
    media.className = "free-result"
    media.src = url
    media.alt = ""
  }
  if (arrive) media.classList.add("is-arriving")
  button.append(media)
  button.addEventListener("click", () => openPreview(kind, url, caption, path, gallery))
  if (kind === "image" && path) {
    button.addEventListener("contextmenu", (event) => openRefMenu(event, { path, url }))
  }
  return button
}

function attachedPictures(turn) {
  const pictures = []
  const seen = new Set()
  for (const image of [...(Array.isArray(turn.images) ? turn.images : []), turn.firstFrame, turn.lastFrame]) {
    if (!image || !image.url || seen.has(image.url)) continue
    seen.add(image.url)
    pictures.push(image)
  }
  return pictures
}

function paintChatBack(back, turn, arrive) {
  const live = running(turn) && !turn.reply
  const wantBones = live && !turn.thought
  const wantNote = !running(turn) && !turn.reply
  const existingThought = back.querySelector(".free-thought")
  const existingReply = back.querySelector(".free-reply")
  const existingBones = back.querySelector(".free-chat-bones")
  const existingNote = back.querySelector(":scope > p:not(.free-reply)")
  const sameShape = Boolean(turn.thought) === Boolean(existingThought)
    && Boolean(turn.reply) === Boolean(existingReply)
    && wantBones === Boolean(existingBones)
    && wantNote === Boolean(existingNote)
  if (sameShape && (existingThought || existingReply || existingBones || existingNote)) {
    if (existingThought) {
      existingThought.classList.toggle("is-live", live)
      const title = existingThought.querySelector("strong")
      if (title) title.textContent = live ? "正在想" : "思考"
      const body = existingThought.querySelector("p")
      if (body && body.textContent !== turn.thought) {
        const follow = existingThought.scrollHeight - existingThought.scrollTop - existingThought.clientHeight < 36
        body.textContent = turn.thought
        if (follow) existingThought.scrollTop = existingThought.scrollHeight
      }
    }
    if (existingReply && existingReply.textContent !== turn.reply) existingReply.textContent = turn.reply
    if (existingNote) existingNote.textContent = turn.label || "这次没有回上话。"
    if (running(turn)) back.setAttribute("aria-busy", "true")
    else back.removeAttribute("aria-busy")
    syncChatTools(back, turn)
    return
  }
  const followThought = !existingThought || existingThought.scrollHeight - existingThought.scrollTop - existingThought.clientHeight < 36
  back.replaceChildren()
  back.classList.add("is-chat")
  if (running(turn)) back.setAttribute("aria-busy", "true")
  else back.removeAttribute("aria-busy")
  if (turn.thought) {
    const thought = document.createElement("div")
    thought.className = "free-thought"
    if (live) thought.classList.add("is-live")
    if (!existingThought && !motionReduced()) thought.classList.add("is-arriving")
    const title = document.createElement("strong")
    title.textContent = live ? "正在想" : "思考"
    const body = document.createElement("p")
    body.textContent = turn.thought
    thought.append(title, body)
    back.append(thought)
    if (followThought) thought.scrollTop = thought.scrollHeight
  }
  if (wantBones) {
    const bones = document.createElement("div")
    bones.className = "free-chat-bones"
    bones.setAttribute("aria-label", "正在想")
    for (let index = 0; index < 3; index += 1) bones.append(document.createElement("span"))
    back.append(bones)
    syncChatTools(back, turn)
    return
  }
  if (turn.reply) {
    const reply = document.createElement("p")
    reply.className = "free-reply"
    reply.textContent = turn.reply
    if (!existingReply && !motionReduced() && (arrive || turn.reply)) reply.classList.add("is-arriving")
    back.append(reply)
    syncChatTools(back, turn)
    return
  }
  if (wantNote) {
    const note = document.createElement("p")
    note.textContent = turn.label || "这次没有回上话。"
    back.append(note)
  }
  syncChatTools(back, turn)
}

function chatWhen(iso) {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ""
  const date = new Date(at)
  const now = new Date()
  const hour = String(date.getHours()).padStart(2, "0")
  const minute = String(date.getMinutes()).padStart(2, "0")
  const clock = `${hour}:${minute}`
  const same = (left, right) => left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate()
  if (same(date, now)) return `今天 ${clock}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (same(date, yesterday)) return `昨天 ${clock}`
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (date.getFullYear() === now.getFullYear()) return `${month}月${day}日 ${clock}`
  return `${date.getFullYear()}年${month}月${day}日 ${clock}`
}

function chatTool(icon, label, onClick) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "ghost"
  button.dataset.icon = icon
  button.setAttribute("aria-label", label)
  button.title = label
  button.addEventListener("click", (event) => {
    event.stopPropagation()
    onClick(button)
  })
  return button
}

async function copyChatText(text, done) {
  const value = String(text || "")
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const box = document.createElement("textarea")
    box.value = value
    box.setAttribute("readonly", "")
    box.style.position = "fixed"
    box.style.left = "-9999px"
    document.body.append(box)
    box.select()
    const copied = document.execCommand("copy")
    box.remove()
    if (!copied) {
      showToast("没有复制上。")
      return
    }
  }
  showToast(done)
}

async function copyChatImage(url) {
  const src = String(url || "")
  if (!src) return
  try {
    const blob = await fetch(src).then((response) => response.blob())
    const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/png"
    await navigator.clipboard.write([new ClipboardItem({ [type]: blob })])
    showToast("已经复制这张图。")
  } catch {
    showToast("没有复制上。")
  }
}

function chatTime(iso) {
  const when = chatWhen(iso)
  if (!when) return null
  const time = document.createElement("time")
  time.dateTime = iso || ""
  time.textContent = when
  return time
}

function resultImageUrl(turn) {
  const pictures = Array.isArray(turn.results) && turn.results.length
    ? turn.results
    : (Array.isArray(turn.imageUrls) && turn.imageUrls.length ? turn.imageUrls.map((url) => ({ url })) : (turn.imageUrl ? [{ url: turn.imageUrl }] : []))
  const first = pictures.find((item) => item && item.url)
  return first ? first.url : ""
}

function syncChatTools(back, turn) {
  const old = back.querySelector(".free-chat-tools")
  if (running(turn)) {
    if (old) old.remove()
    return
  }
  if (old) return
  const bar = document.createElement("div")
  bar.className = "free-chat-tools"
  const time = chatTime(turn.createdAt)
  if (time) bar.append(time)
  if (turn.kind === "chat" && turn.reply) {
    bar.append(chatTool("copy", "复制回复", () => copyChatText(turn.reply, "已经复制这条回复。")))
  } else if (turn.kind === "image" && resultImageUrl(turn)) {
    bar.append(chatTool("copy", "复制这张图", () => copyChatImage(resultImageUrl(turn))))
  } else if (turn.kind !== "chat" && turn.text) {
    bar.append(chatTool("copy", "复制这条", () => copyChatText(turn.text, "已经复制这条。")))
  }
  bar.append(chatTool("pencil", "再次编辑", () => restoreTurn(turn)))
  bar.append(chatTool("trash", "删掉这一条", (button) => removeChatTurn(turn, button)))
  if (typeof mountIcons === "function") mountIcons(bar)
  back.append(bar)
}

function syncSayTools(node, turn) {
  const old = node.querySelector(":scope > .free-chat-tools.is-say")
  if (old) return
  const bar = document.createElement("div")
  bar.className = "free-chat-tools is-say"
  const time = chatTime(turn.createdAt)
  if (time) bar.append(time)
  if (turn.text) {
    bar.append(chatTool("copy", "复制这条", () => copyChatText(turn.text, "已经复制这条。")))
  }
  bar.append(chatTool("pencil", "再次编辑", () => restoreTurn(turn)))
  bar.append(chatTool("trash", "删掉这一条", (button) => removeChatTurn(turn, button)))
  if (typeof mountIcons === "function") mountIcons(bar)
  const say = node.querySelector(".free-say")
  if (say) say.after(bar)
  else node.append(bar)
}

async function removeChatTurn(turn, button) {
  askOk.classList.add("danger")
  const gone = turn.kind === "chat" ? "这一句和它的回复会从对话里拿掉。" : "这一条会从对话里拿掉。"
  const ok = await ask("删掉这一条", gone, "删掉这一条", "先留着")
  askOk.classList.remove("danger")
  if (!ok) return
  const node = button && button.closest(".free-turn")
  const drop = async () => {
    try {
      const next = await window.pianxi.dropFreeTurn(turn.id)
      if (!state || !next || state.activeId !== next.activeId) return
      showChat(next)
    } catch (error) {
      if (node) node.classList.remove("is-leaving")
      toastError(error, "这一条没有删掉。")
    }
  }
  if (!node || motionReduced()) {
    drop()
    return
  }
  node.classList.add("is-leaving")
  let settled = false
  const done = () => {
    if (settled) return
    settled = true
    drop()
  }
  node.addEventListener("animationend", done, { once: true })
  window.setTimeout(done, 400)
}

function fillTurn(node, turn, arrive) {
  node.replaceChildren()
  const say = document.createElement("div")
  say.className = "free-say"
  const pictures = attachedPictures(turn)
  if (pictures.length) {
    const row = document.createElement("div")
    row.className = "free-shots"
    pictures.forEach((image) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "free-shot-open"
      button.setAttribute("aria-label", "放大看这张参考图")
      const img = document.createElement("img")
      img.src = image.url
      img.alt = ""
      button.append(img)
      button.addEventListener("click", () => openPreview("image", image.url, "参考图"))
      row.append(button)
    })
    say.append(row)
  }
  const words = document.createElement("p")
  words.textContent = turn.text
  say.append(words)
  const back = document.createElement("div")
  back.className = "free-back"
  const shape = shapeText(turn)
  const urls = Array.isArray(turn.imageUrls) && turn.imageUrls.length ? turn.imageUrls : (turn.imageUrl ? [turn.imageUrl] : [])
  if (turn.kind === "chat") {
    back.classList.add("is-chat")
    paintChatBack(back, turn, arrive)
  } else if (turn.kind === "image" && running(turn)) {
    const count = Math.max(urls.length, Number(turn.count) || 1)
    const note = document.createElement("p")
    const tier = turn.tier || "2K"
    note.textContent = count > 1 ? `图片 · ${tier} · ${shape} · 正在生成` : `图片 · ${tier} · ${shape}`
    const grid = document.createElement("div")
    grid.className = count > 1 ? "free-results" : "free-results is-single"
    const pictures = Array.isArray(turn.results) && turn.results.length
      ? turn.results
      : urls.map((url) => ({ path: "", url }))
    pictures.forEach((picture) => grid.append(resultMedia("image", picture.url, note.textContent, arrive, picture.path, pictures)))
    for (let index = pictures.length; index < count; index += 1) {
      const bone = document.createElement("div")
      bone.className = "free-skeleton"
      bone.dataset.ratio = turn.ratio || "auto"
      bone.setAttribute("aria-label", "正在生成")
      grid.append(bone)
    }
    back.setAttribute("aria-busy", "true")
    const line = document.createElement("span")
    line.className = "free-skeleton-line"
    back.append(grid, line, note)
  } else if (turn.kind === "image" && urls.length) {
    const note = document.createElement("p")
    const tier = turn.tier || "2K"
    note.textContent = urls.length > 1 ? `图片 · ${tier} · ${shape} · ${urls.length} 张` : `图片 · ${tier} · ${shape}`
    const grid = document.createElement("div")
    grid.className = urls.length > 1 ? "free-results" : "free-results is-single"
    const pictures = Array.isArray(turn.results) && turn.results.length
      ? turn.results
      : urls.map((url) => ({ path: "", url }))
    pictures.forEach((picture) => grid.append(resultMedia("image", picture.url, note.textContent, arrive, picture.path, pictures)))
    back.append(grid, note)
  } else if (turn.videoUrl) {
    const note = document.createElement("p")
    note.textContent = `视频 · ${turn.seconds} 秒 · ${resolutionLabel(turn.resolution)} · ${shape}`
    back.append(resultMedia("video", turn.videoUrl, note.textContent, arrive), note)
  } else if (running(turn)) {
    back.setAttribute("aria-busy", "true")
    const count = turn.kind === "image" ? Math.max(1, Number(turn.count) || 1) : 1
    const bones = document.createElement("div")
    bones.className = count > 1 ? "free-bones" : "free-bones is-single"
    for (let index = 0; index < count; index += 1) {
      const bone = document.createElement("div")
      bone.className = "free-skeleton"
      bone.dataset.ratio = turn.ratio || "auto"
      bone.setAttribute("aria-label", "正在生成")
      bones.append(bone)
    }
    const line = document.createElement("span")
    line.className = "free-skeleton-line"
    back.append(bones, line)
  } else {
    const note = document.createElement("p")
    note.textContent = turn.label || (turn.kind === "image" ? "图没有留下来。" : "还没有视频。")
    back.append(note)
  }
  if (turn.kind !== "chat") syncChatTools(back, turn)
  node.append(say)
  syncSayTools(node, turn)
  node.append(back)
}

function closeRefMenu() {
  refMenu.hidden = true
  refMenu.classList.remove("is-open")
  refTarget = null
}

function ratioFor(file) {
  if (!state || !file) return ""
  const turn = state.turns.find((item) => Array.isArray(item.results) && item.results.some((picture) => picture.path === file))
  return turn && RATIOS.includes(turn.ratio) ? turn.ratio : ""
}

function openRefMenu(event, image) {
  event.preventDefault()
  event.stopPropagation()
  if (!image || !image.path) return
  refTarget = { path: image.path, url: image.url, ratio: image.ratio || ratioFor(image.path) }
  refMenu.hidden = false
  refMenu.classList.remove("is-open")
  const pad = 8
  const width = refMenu.offsetWidth
  const height = refMenu.offsetHeight
  const x = Math.min(Math.max(pad, event.clientX), window.innerWidth - width - pad)
  const y = Math.min(Math.max(pad, event.clientY), window.innerHeight - height - pad)
  refMenu.style.left = `${x}px`
  refMenu.style.top = `${y}px`
  if (!motionReduced()) refMenu.classList.add("is-open")
}

function useAsReference() {
  const image = refTarget
  closeRefMenu()
  if (!image) return
  absorbShots([{ path: image.path, url: image.url }])
}

async function openInScript() {
  const image = refTarget
  closeRefMenu()
  if (!image || !image.path) return
  try {
    const created = await window.pianxi.openFreeInScript({ path: image.path, ratio: image.ratio || "" })
    location.assign(pageHref("script", { job: created.id }))
  } catch (error) {
    toastError(error, "没有打开视频创作。")
  }
}

function syncViewNav() {
  const many = viewGallery.length > 1
  viewPrev.hidden = !many
  viewNext.hidden = !many
  if (!many) return
  viewPrev.disabled = viewIndex <= 0
  viewNext.disabled = viewIndex >= viewGallery.length - 1
}

function viewCaptionText() {
  if (viewGallery.length < 2) return viewBaseCaption
  const place = `第 ${viewIndex + 1} / ${viewGallery.length} 张`
  return viewBaseCaption ? `${viewBaseCaption} · ${place}` : place
}

function applyViewPicture(direction) {
  const picture = viewGallery[viewIndex]
  if (picture) {
    viewPath = String(picture.path || "")
    viewImage.src = picture.url
  }
  viewCaption.textContent = viewCaptionText()
  viewImage.alt = viewCaption.textContent
  syncViewNav()
  if (!direction || motionReduced()) return
  viewImage.classList.remove("is-arrive", "is-step-next", "is-step-prev")
  void viewImage.offsetWidth
  viewImage.classList.add(direction > 0 ? "is-step-next" : "is-step-prev")
}

function stepPreview(direction) {
  if (viewGallery.length < 2) return
  const next = viewIndex + direction
  if (next < 0 || next >= viewGallery.length) return
  closeRefMenu()
  viewIndex = next
  applyViewPicture(direction)
}

function openPreview(kind, url, caption, path, gallery) {
  window.clearTimeout(viewCloseTimer)
  viewCloseTimer = 0
  const list = kind === "image" && Array.isArray(gallery) ? gallery.filter((item) => item && item.url) : []
  viewGallery = list.length > 1 ? list : []
  viewIndex = Math.max(0, viewGallery.findIndex((item) => item.url === url))
  viewBaseCaption = caption || ""
  viewPath = kind === "image" ? String(path || "") : ""
  viewCaption.textContent = viewCaptionText()
  viewImage.classList.remove("is-arrive", "is-step-next", "is-step-prev")
  viewVideo.classList.remove("is-arrive")
  if (kind === "video") {
    syncViewNav()
    viewImage.hidden = true
    viewImage.removeAttribute("src")
    viewVideo.hidden = false
    viewVideo.src = url
    const play = viewVideo.play()
    if (play && play.catch) play.catch(() => {})
    if (!motionReduced()) viewVideo.classList.add("is-arrive")
  } else {
    viewVideo.pause()
    viewVideo.removeAttribute("src")
    viewVideo.load()
    viewVideo.hidden = true
    viewImage.hidden = false
    viewImage.src = url
    viewImage.alt = viewCaption.textContent
    if (viewGallery.length) applyViewPicture(0)
    else syncViewNav()
    if (!motionReduced()) viewImage.classList.add("is-arrive")
  }
  view.hidden = false
  view.classList.remove("is-open")
  if (motionReduced()) {
    view.classList.add("is-open")
    return
  }
  requestAnimationFrame(() => view.classList.add("is-open"))
}

function closePreview() {
  if (view.hidden || viewCloseTimer) return
  view.classList.remove("is-open")
  const finish = () => {
    viewCloseTimer = 0
    if (view.classList.contains("is-open")) return
    view.hidden = true
    viewVideo.pause()
    viewVideo.removeAttribute("src")
    viewVideo.load()
    viewImage.removeAttribute("src")
  }
  if (motionReduced()) finish()
  else viewCloseTimer = window.setTimeout(finish, 280)
}

function ownHolding() {
  return holding && state && holding.chatId === state.activeId ? holding : null
}

function shownTurns() {
  const turns = state.turns.slice()
  const pending = ownHolding()
  if (pending && !turns.some((turn) => turn.id === pending.id)) turns.push(pending)
  return turns
}

function currentDraft() {
  return {
    text: textField.value,
    images: shots.map((shot) => shot.path),
  }
}

function draftSignature() {
  return JSON.stringify(currentDraft())
}

function rememberDraft() {
  if (applyingComposer || !state || !state.activeId) return
  const signature = draftSignature()
  if (signature === rememberDraft.signature) return
  rememberDraft.signature = signature
  const id = state.activeId
  const draft = currentDraft()
  window.clearTimeout(rememberDraft.timer)
  rememberDraft.timer = window.setTimeout(() => {
    if (!state || state.activeId !== id) return
    window.pianxi.saveFree({ draft }).catch(() => {})
  }, 400)
}

function applyComposer(draft) {
  applyingComposer = true
  const data = draft && typeof draft === "object" ? draft : {}
  textField.value = data.text || ""
  fitFreeText()
  const kept = []
  const seen = new Set()
  for (const image of [...(Array.isArray(data.images) ? data.images : []), data.firstFrame, data.lastFrame]) {
    const shot = frameShot(image)
    if (!shot || seen.has(shot.path)) continue
    seen.add(shot.path)
    kept.push(shot)
  }
  shots = kept
  enteringShots.clear()
  paintShots()
  applyingComposer = false
  rememberDraft.signature = draftSignature()
}

function arriveMain() {
  if (!pageReady || motionReduced()) return
  freeMain.classList.remove("is-arriving")
  void freeMain.offsetWidth
  freeMain.classList.add("is-arriving")
  freeMain.addEventListener("animationend", () => freeMain.classList.remove("is-arriving"), { once: true })
}

function showChat(next) {
  const same = Boolean(state && next && state.activeId === next.activeId)
  if (same) noteFreshFailures(state, next)
  state = next
  if (!same) {
    log.replaceChildren()
    for (const turn of state.turns || []) known.add(turn.id)
    painted = true
    applyComposer(state.draft)
    arriveMain()
  }
  paint()
  if (!same) log.scrollTop = log.scrollHeight
}

function paintChats() {
  if (!chatList || !state) return
  if (chatList.querySelector("input:focus")) return
  const chats = Array.isArray(state.chats) ? state.chats : []
  const signature = chats.map((chat) => `${chat.id}|${chat.title}|${chat.count}|${chat.live ? 1 : 0}|${chat.id === state.activeId ? 1 : 0}`).join("\n")
  if (chatList.dataset.signature === signature && chatList.childElementCount) return
  chatList.dataset.signature = signature
  chatList.replaceChildren()
  chats.forEach((chat) => {
    const row = document.createElement("div")
    row.className = "free-chat"
    row.dataset.id = chat.id
    if (chat.id === state.activeId) row.classList.add("is-on")
    if (enteringChats.has(chat.id) && pageReady && !motionReduced()) {
      row.classList.add("is-entering")
      row.addEventListener("animationend", () => row.classList.remove("is-entering"), { once: true })
    }
    enteringChats.delete(chat.id)
    const open = document.createElement("button")
    open.type = "button"
    open.className = "free-chat-open"
    open.textContent = chat.title || "新对话"
    open.title = chat.title || "新对话"
    open.addEventListener("click", () => selectChat(chat.id))
    open.addEventListener("dblclick", (event) => {
      event.preventDefault()
      renameChat(row, chat)
    })
    open.addEventListener("contextmenu", (event) => {
      event.preventDefault()
      renameChat(row, chat)
    })
    const meta = document.createElement("span")
    meta.className = "free-chat-meta"
    meta.textContent = chat.live ? "生成中" : ""
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "free-chat-drop"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "删掉这个对话")
    remove.addEventListener("click", (event) => {
      event.stopPropagation()
      removeChat(row, chat)
    })
    row.append(open, meta, remove)
    chatList.append(row)
  })
  if (typeof mountIcons === "function") mountIcons(chatList)
}

async function selectChat(id) {
  if (!state || id === state.activeId) return
  window.clearTimeout(rememberDraft.timer)
  try {
    await window.pianxi.saveFree({ draft: currentDraft() })
    const next = await window.pianxi.openFreeChat(id)
    showChat(next)
  } catch (error) {
    toastError(error, "这个对话没有打开。")
  }
}

async function createChat() {
  if (sending) {
    showToast("这一条还在生成，生成完再新建。")
    return
  }
  window.clearTimeout(rememberDraft.timer)
  const previous = state && state.activeId
  try {
    await window.pianxi.saveFree({ draft: currentDraft() })
    const next = await window.pianxi.createFreeChat()
    if (next.activeId !== previous) enteringChats.add(next.activeId)
    showChat(next)
    textField.focus()
  } catch (error) {
    toastError(error, "没有新建对话。")
  }
}

function renameChat(row, chat) {
  if (row.querySelector("input")) return
  const open = row.querySelector(".free-chat-open")
  const input = document.createElement("input")
  input.className = "free-chat-name"
  input.maxLength = 32
  input.placeholder = "这个产品叫什么"
  input.value = chat.title && chat.title !== "新对话" ? chat.title : ""
  open.replaceWith(input)
  input.focus()
  input.select()
  let done = false
  const finish = async (save) => {
    if (done) return
    done = true
    if (document.activeElement === input) input.blur()
    chatList.dataset.signature = ""
    if (!save) {
      paintChats()
      return
    }
    try {
      state = await window.pianxi.renameFreeChat(chat.id, input.value.trim())
      paintChats()
    } catch (error) {
      toastError(error, "名字没有改成。")
      paintChats()
    }
  }
  let pendingEnter = false
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault()
      pendingEnter = false
      finish(false)
      return
    }
    if (event.key !== "Enter") return
    if (event.isComposing || event.keyCode === 229) {
      pendingEnter = true
      return
    }
    event.preventDefault()
    finish(true)
  })
  input.addEventListener("compositionend", () => {
    if (!pendingEnter) return
    pendingEnter = false
    finish(true)
  })
  input.addEventListener("keyup", (event) => {
    if (event.key !== "Enter" || event.isComposing || pendingEnter) return
    finish(true)
  })
  input.addEventListener("blur", () => finish(true))
}

async function removeChat(row, chat) {
  if (chat.live) {
    showToast("这个对话还在生成，生成完再删。")
    return
  }
  askOk.classList.add("danger")
  const ok = await ask("删掉这个对话", "这个对话里的生成记录会从列表里去掉。", "删掉这个对话", "先留着")
  askOk.classList.remove("danger")
  if (!ok || !row.isConnected) return
  let started = false
  const run = async () => {
    if (started) return
    started = true
    try {
      const next = await window.pianxi.dropFreeChat(chat.id)
      chatList.dataset.signature = ""
      showChat(next)
    } catch (error) {
      toastError(error, "这个对话还在。")
      row.classList.remove("is-leaving")
    }
  }
  if (motionReduced()) {
    run()
    return
  }
  row.classList.add("is-leaving")
  row.addEventListener("animationend", run, { once: true })
  window.setTimeout(run, 400)
}

const promptStoreKey = "pianxi-free-prompts"
let promptArriving = ""
let pendingPrompt = ""

function readPrompts() {
  try {
    const saved = JSON.parse(localStorage.getItem(promptStoreKey) || "[]")
    if (!Array.isArray(saved)) return []
    return saved.map((item) => ({
      id: String(item && item.id || ""),
      name: String(item && item.name || "").trim().slice(0, 32),
      text: String(item && item.text || "").slice(0, 8000),
    })).filter((item) => item.id).slice(0, 80)
  } catch {
    return []
  }
}

function writePrompts(list) {
  try { localStorage.setItem(promptStoreKey, JSON.stringify(list.slice(0, 80))) } catch { /* 记不住就只留在这一次 */ }
}

function promptTitle(text) {
  const line = String(text || "").replace(/\s+/g, " ").trim()
  return (line.slice(0, 12) || "未命名提示词").slice(0, 32)
}

function paintPrompts() {
  const host = document.querySelector("#free-prompt-list")
  if (!host) return
  const prompts = readPrompts()
  if (!prompts.length) {
    if (host.dataset.signature === "empty" && host.querySelector(".list-empty")) return
    host.dataset.signature = "empty"
    host.innerHTML = `<div class="list-empty"><span class="list-empty-mark" data-icon="file"></span><p>还没有收藏的提示词。</p></div>`
    if (typeof mountIcons === "function") mountIcons(host)
    return
  }
  const signature = prompts.map((item, index) => `${index + 1}|${item.id}|${item.name}`).join("\n")
  if (host.dataset.signature === signature && host.childElementCount) return
  host.dataset.signature = signature
  host.replaceChildren(...prompts.map((item, index) => {
    const row = document.createElement("div")
    row.className = "free-prompt"
    row.dataset.id = item.id
    if (item.id === promptArriving && !motionReduced()) {
      row.classList.add("is-entering")
      row.addEventListener("animationend", () => row.classList.remove("is-entering"), { once: true })
    }
    const order = document.createElement("span")
    order.className = "free-prompt-index"
    order.textContent = String(index + 1)
    const open = document.createElement("button")
    open.type = "button"
    open.className = "free-prompt-open"
    open.textContent = item.name || promptTitle(item.text)
    open.title = item.name || promptTitle(item.text)
    open.addEventListener("click", () => openPrompt(item.id))
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "free-prompt-drop"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "删掉这条收藏")
    remove.addEventListener("click", (event) => {
      event.stopPropagation()
      removePrompt(row, item)
    })
    row.append(order, open, remove)
    return row
  }))
  promptArriving = ""
  if (typeof mountIcons === "function") mountIcons(host)
}

function savePrompt(text) {
  const body = String(text || "").trim().slice(0, 8000)
  if (!body) return
  const prompts = readPrompts()
  if (prompts.some((item) => item.text === body)) {
    showToast("这段已经在收藏里。")
    return
  }
  const item = { id: `prompt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: promptTitle(body), text: body }
  promptArriving = item.id
  writePrompts([item, ...prompts].slice(0, 80))
  paintPrompts()
}

let promptDialogSession = null

function createPrompt() {
  const prompts = readPrompts()
  if (prompts.length >= 80) {
    showToast("收藏已经满了。先删掉一条再新建。")
    return
  }
  const item = {
    id: `prompt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: "未命名提示词",
    text: "",
  }
  promptArriving = item.id
  writePrompts([item, ...prompts])
  paintPrompts()
  openPrompt(item.id)
}

function openPrompt(id) {
  if (promptDialogSession) promptDialogSession.cancel()
  const item = readPrompts().find((prompt) => prompt.id === id)
  const dialog = document.querySelector("#free-prompt-dialog")
  const form = document.querySelector("#free-prompt-form")
  const input = document.querySelector("#free-prompt-name")
  const source = document.querySelector("#free-prompt-source")
  const body = document.querySelector("#free-prompt-body")
  if (!item || !dialog || !form || !input || !body) return
  hidePromptPop()
  input.value = item.name || promptTitle(item.text)
  if (source) source.value = item.text || ""
  promptTemplate = item.text || ""
  paintPromptBody()
  openDialog(dialog)
  const focusNode = item.text || !source ? input : source
  focusNode.focus()
  const end = focusNode.value.length
  if (typeof focusNode.setSelectionRange === "function") focusNode.setSelectionRange(end, end)
  let settled = false
  const finish = (save) => {
    if (settled) return
    const text = source ? source.value.trim().slice(0, 8000) : item.text
    if (save && text && readPrompts().some((prompt) => prompt.id !== item.id && prompt.text === text)) {
      showToast("这段已经在收藏里。")
      return
    }
    settled = true
    form.removeEventListener("submit", onSubmit)
    cancel.removeEventListener("click", onCancel)
    dialog.removeEventListener("click", onBackdrop)
    document.removeEventListener("keydown", onKey)
    if (save) {
      let name = input.value.trim().slice(0, 32)
      if (!name || name === "未命名提示词") name = promptTitle(text)
      const next = readPrompts().map((prompt) => prompt.id === item.id ? { ...prompt, name, text } : prompt)
      writePrompts(next)
      const host = document.querySelector("#free-prompt-list")
      if (host) host.dataset.signature = ""
      paintPrompts()
    }
    closeDialog(dialog)
    if (promptDialogSession && promptDialogSession.finish === finish) promptDialogSession = null
  }
  const cancel = form.querySelector("[data-cancel]")
  function onSubmit(event) {
    event.preventDefault()
    finish(true)
  }
  function onCancel() { finish(false) }
  function onBackdrop(event) {
    if (event.target === dialog) finish(false)
  }
  function onKey(event) {
    if (event.key === "Escape") finish(false)
  }
  form.addEventListener("submit", onSubmit)
  cancel.addEventListener("click", onCancel)
  dialog.addEventListener("click", onBackdrop)
  document.addEventListener("keydown", onKey)
  promptDialogSession = {
    finish,
    cancel() {
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      if (promptDialogSession && promptDialogSession.finish === finish) promptDialogSession = null
    },
  }
}

async function removePrompt(row, item) {
  askOk.classList.add("danger")
  const ok = await ask("删掉这条收藏", `「${item.name || promptTitle(item.text)}」会从左侧收藏里拿掉。`, "删掉这条收藏", "先留着")
  askOk.classList.remove("danger")
  if (!ok || !row.isConnected) return
  const drop = () => {
    writePrompts(readPrompts().filter((prompt) => prompt.id !== item.id))
    const host = document.querySelector("#free-prompt-list")
    if (host) host.dataset.signature = ""
    paintPrompts()
  }
  if (motionReduced()) {
    drop()
    return
  }
  row.classList.add("is-leaving")
  row.addEventListener("animationend", drop, { once: true })
  window.setTimeout(drop, 320)
}

function replySelection() {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null
  const text = selection.toString().trim()
  if (!text) return null
  const range = selection.getRangeAt(0)
  const box = (node) => node && (node.nodeType === 1 ? node : node.parentElement)
  const start = box(range.startContainer)
  const end = box(range.endContainer)
  const reply = start && start.closest && start.closest(".free-reply")
  if (!reply || !reply.contains(end)) return null
  if (reply.closest("[aria-busy='true']")) return null
  return { text, range }
}

let promptTemplate = ""

function promptSlotValue(id) {
  const node = document.querySelector(id)
  return node ? node.value : ""
}

function currentPromptSlots() {
  return {
    product: promptSlotValue("#free-prompt-product"),
    detail: promptSlotValue("#free-prompt-detail"),
    motion: promptSlotValue("#free-prompt-motion"),
    height: promptSlotValue("#free-prompt-height"),
    width: promptSlotValue("#free-prompt-width"),
    potHeight: promptSlotValue("#free-prompt-pot-height"),
    potDiameter: promptSlotValue("#free-prompt-pot-diameter"),
  }
}

function paintPromptBody() {
  const body = document.querySelector("#free-prompt-body")
  const source = document.querySelector("#free-prompt-source")
  if (!body) return
  if (source) promptTemplate = source.value
  if (!String(promptTemplate || "").trim()) {
    body.textContent = ""
    body.hidden = true
    return
  }
  body.hidden = false
  const top = body.scrollTop
  body.textContent = promptWithSlots(promptTemplate, currentPromptSlots())
  body.scrollTop = top
}

function promptWithSlots(text, slots) {
  const read = (id) => String((slots && slots[id]) || "").trim()
  const name = read("product")
  const shown = read("detail")
  const motion = read("motion")
  const height = read("height")
  const width = read("width")
  const potHeight = read("potHeight")
  const potDiameter = read("potDiameter")
  const pair = (left, right) => (left && right ? `${left} × ${right}` : "")
  const productSize = pair(height, width)
  const potSize = pair(potHeight, potDiameter)
  const map = new Map()
  const fill = (value, keys) => {
    if (!value) return
    for (const key of keys) map.set(key, value)
  }
  fill(name, ["产品名称", "产品名"])
  fill(shown, ["核心展示细节", "展示细节"])
  fill(motion, ["产品晃动/动态部位", "产品晃动", "动态部位", "晃动部位"])
  fill(height, ["产品整体高度", "产品整体的高度", "产品高度", "整体高度"])
  fill(width, ["产品整体宽度", "产品整体的宽度", "产品宽度", "整体宽度"])
  fill(potHeight, ["花盆高度", "花盆的高度"])
  fill(potDiameter, ["花盆直径", "花盆的直径"])
  fill(productSize, ["产品整体的高度和宽度", "产品整体高度和宽度"])
  fill(potSize, ["花盆的高度和直径", "花盆高度和直径"])
  return String(text || "").replace(/[{｛]([^{}｛｝]+)[}｝]/g, (whole, label) => {
    const key = label.trim()
    return map.has(key) ? map.get(key) : whole
  })
}

async function copyPromptText() {
  const source = promptTemplate || document.querySelector("#free-prompt-body").textContent || ""
  const text = promptWithSlots(source, currentPromptSlots())
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const box = document.createElement("textarea")
    box.value = text
    box.setAttribute("readonly", "")
    box.style.position = "fixed"
    box.style.left = "-9999px"
    document.body.append(box)
    box.select()
    const copied = document.execCommand("copy")
    box.remove()
    if (!copied) {
      showToast("没有复制上。")
      return
    }
  }
  showToast(text === source ? "已经复制这段提示词。" : "已经按你填的内容复制好了。")
}

function hidePromptPop() {
  const pop = document.querySelector("#free-prompt-pop")
  if (!pop) return
  pop.hidden = true
  pop.classList.remove("is-open")
  pendingPrompt = ""
}

function placePromptPop() {
  const pop = document.querySelector("#free-prompt-pop")
  if (!pop) return
  const picked = replySelection()
  if (!picked) {
    hidePromptPop()
    return
  }
  pendingPrompt = picked.text
  const rect = picked.range.getBoundingClientRect()
  const wasHidden = pop.hidden
  pop.hidden = false
  const width = pop.offsetWidth || 148
  const height = pop.offsetHeight || 36
  pop.style.left = `${Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)}px`
  pop.style.top = `${Math.max(8, rect.top - height - 8)}px`
  if (wasHidden && !motionReduced()) {
    pop.classList.remove("is-open")
    void pop.offsetWidth
    pop.classList.add("is-open")
  }
}

function paint() {
  if (!state) return
  paintPrompts()
  syncComposer()
  const turns = shownTurns()
  const ids = new Set(turns.map((turn) => turn.id))
  for (const node of [...log.children]) {
    if (node.dataset.keep === "1") continue
    if (!ids.has(node.dataset.id)) node.remove()
  }
  let added = false
  turns.forEach((turn) => {
    let node = log.querySelector(`[data-id="${CSS.escape(turn.id)}"]`)
    const fresh = painted && !known.has(turn.id)
    if (!node) {
      node = document.createElement("article")
      node.className = "free-turn"
      node.dataset.id = turn.id
      if (fresh) {
        node.classList.add("is-entering")
        node.addEventListener("animationend", () => node.classList.remove("is-entering"), { once: true })
        added = true
      }
      log.append(node)
    }
    const urls = Array.isArray(turn.imageUrls) ? turn.imageUrls.join(",") : (turn.imageUrl || "")
    const replyMark = turn.reply ? `${turn.reply.length}:${turn.reply.slice(0, 24).replace(/\|/g, "")}` : ""
    const thoughtMark = turn.thought ? `${turn.thought.length}:${turn.thought.slice(-12).replace(/\|/g, "")}` : ""
    const signature = `${turn.kind}|${turn.status}|${turn.videoUrl}|${urls}|${turn.label}|${turn.count || ""}|${turn.tier || ""}|${turn.resolution || ""}|${replyMark}|${thoughtMark}`
    if (node.dataset.signature !== signature) {
      const previous = node.dataset.signature || ""
      const parts = previous.split("|")
      const arrived = Boolean(previous) && (
        (!parts[2] && !parts[3] && (turn.videoUrl || turn.imageUrl))
        || (turn.kind === "chat" && !parts[8] && turn.reply)
      )
      node.dataset.signature = signature
      const streaming = turn.kind === "chat" && previous && node.querySelector(".free-back")
      if (streaming) paintChatBack(node.querySelector(".free-back"), turn, arrived && !motionReduced())
      else fillTurn(node, turn, arrived && !motionReduced())
      if (turn.kind === "chat" && running(turn)) {
        const near = log.scrollHeight - log.scrollTop - log.clientHeight < 160
        if (near) log.scrollTop = log.scrollHeight
      }
    }
    known.add(turn.id)
  })
  const has = turns.length > 0 || log.children.length > 0
  empty.hidden = has
  log.hidden = !has
  painted = true
  if (added) log.scrollTop = log.scrollHeight
  schedule()
  syncWait()
  paintChats()
}

function syncWait() {
  const pendingHold = ownHolding()
  const live = Boolean(pendingHold) || (state && state.turns.some(running))
  if (live) {
    finishing = false
    goButton.disabled = true
    if (!goButton.classList.contains("is-waiting")) {
      const pending = pendingHold || state.turns.find(running)
      const imageMode = pending ? pending.kind === "image" : state.kind === "image"
      const chatMode = pending ? pending.kind === "chat" : state.kind === "chat"
      const seconds = (pending && pending.seconds) || state.seconds || 15
      WaitFrame.start(goButton, {
        expect: chatMode ? 12 : imageMode ? 18 : Math.max(30, seconds * 5),
        linear: !imageMode && !chatMode,
      })
    }
    return
  }
  if (goButton.classList.contains("is-waiting")) {
    if (finishing) return
    finishing = true
    goButton.disabled = true
    WaitFrame.finish(goButton).then(() => {
      finishing = false
      if (!ownHolding() && !(state && state.turns.some(running))) goButton.disabled = false
    })
    return
  }
  goButton.disabled = false
}

function claimHolding(next) {
  if (!holding || !next || holding.chatId !== next.activeId) return
  const born = [...next.turns].reverse().find((turn) => turn.kind === holding.kind && turn.text === holding.text)
  const node = log.querySelector(`[data-id="${CSS.escape(holding.id)}"]`)
  if (node && born && born.id !== holding.id) {
    node.dataset.id = born.id
    known.add(born.id)
    known.delete(holding.id)
  }
  holding = null
}

function dismissHolding() {
  const id = holding && holding.id
  holding = null
  const node = id && log.querySelector(`[data-id="${CSS.escape(id)}"]`)
  if (!node) return Promise.resolve()
  node.dataset.keep = "1"
  if (motionReduced()) {
    node.remove()
    return Promise.resolve()
  }
  node.classList.add("is-leaving")
  return new Promise((resolve) => {
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      node.remove()
      resolve()
    }
    node.addEventListener("animationend", done, { once: true })
    window.setTimeout(done, 400)
  })
}

function schedule() {
  window.clearInterval(pollTimer)
  const pending = ownHolding()
  const chatHold = Boolean(pending && pending.kind === "chat")
  if (pending && !chatHold) return
  if (!chatHold && (!state || !state.turns.some(running))) return
  const chatLive = chatHold || state.turns.some((turn) => running(turn) && turn.kind === "chat")
  pollTimer = window.setInterval(refresh, chatLive ? 400 : 2500)
}

async function refresh() {
  try {
    if (state && state.turns.some((turn) => turn.kind !== "image" && running(turn) && turn.taskId)) {
      await window.pianxi.listFilmTasks()
    }
    const next = await window.pianxi.loadFree()
    const pending = ownHolding()
    if (pending && pending.kind === "chat" && next && next.activeId === pending.chatId) {
      const born = [...next.turns].reverse().find((turn) => {
        if (turn.kind !== "chat" || turn.text !== pending.text) return false
        const at = Date.parse(turn.createdAt)
        return Number.isFinite(at) && at >= pending.started - 2000
      })
      if (born && (born.status === "running" || born.status === "failed" || born.reply || born.thought)) {
        pending.thought = born.thought || ""
        pending.reply = born.reply || ""
        pending.status = born.status || pending.status
        pending.label = born.label || pending.label
        next.turns = (next.turns || []).filter((turn) => turn.id !== born.id)
      }
      showChat(next)
      return
    }
    claimHolding(next)
    showChat(next)
  } catch { /* 下一轮再问 */ }
}

async function chooseKind(kind) {
  state = await window.pianxi.saveFree({ kind })
  paint()
}

async function chooseTier(tier) {
  state = await window.pianxi.saveFree({ tier })
  paint()
}

async function chooseCount(count) {
  state = await window.pianxi.saveFree({ count })
  paint()
}

async function chooseResolution(resolution) {
  state = await window.pianxi.saveFree({ resolution })
  paint()
}

async function chooseSeconds(seconds) {
  state = await window.pianxi.saveFree({ seconds })
  paint()
}

async function chooseRatio(ratio) {
  if (state && state.kind === "image") {
    const next = imageRatioValue() === ratio ? "" : ratio
    state = await window.pianxi.saveFree({ imageRatio: next })
  } else {
    state = await window.pianxi.saveFree({ ratio })
  }
  paint()
}

async function addImages() {
  if (state && state.kind === "chat") return
  let picked = []
  try {
    picked = await window.pianxi.pickFreeImages()
  } catch (error) {
    toastError(error, "没有放进图片。")
    return
  }
  absorbShots(picked)
}

function droppedPaths(transfer) {
  return [...(transfer && transfer.files || [])].map((file) => {
    try { return window.pianxi.pathForFile(file) } catch { return "" }
  }).filter(Boolean)
}

function clipboardImages(data) {
  const fromFiles = [...(data && data.files || [])].filter((file) => !file.type || String(file.type).startsWith("image/"))
  if (fromFiles.length) return fromFiles
  const found = []
  for (const item of (data && data.items) || []) {
    if (item.kind !== "file" || !String(item.type || "").startsWith("image/")) continue
    const file = item.getAsFile()
    if (file) found.push(file)
  }
  return found
}

async function pastedImage(file) {
  let disk = ""
  try { disk = window.pianxi.pathForFile(file) } catch { disk = "" }
  if (disk) return disk
  return { type: file.type || "image/png", data: new Uint8Array(await file.arrayBuffer()) }
}

function fileDrag(event) {
  return [...(event.dataTransfer && event.dataTransfer.types || [])].includes("Files")
}

async function acceptDropped(transfer) {
  const paths = droppedPaths(transfer)
  if (!paths.length) {
    showToast("把图片拖到这里。")
    return
  }
  let picked = []
  try {
    picked = await window.pianxi.importFreeImages(paths)
  } catch (error) {
    toastError(error, "没有放进图片。")
    return
  }
  absorbShots(picked)
}

let sendWithoutAsk = false

async function send(event) {
  event.preventDefault()
  const skipAsk = sendWithoutAsk
  sendWithoutAsk = false
  if (sending || ownHolding() || (goButton.classList.contains("is-waiting") && state && state.turns.some(running))) return
  await new Promise((resolve) => window.setTimeout(resolve, 0))
  const text = textField.value.trim()
  if (!text) {
    showToast(state.kind === "chat" ? "先写下想说的话。" : "先写下想生成什么。有图也可以，但要说想让它生成什么。")
    textField.focus()
    return
  }
  const imageMode = state.kind === "image"
  const chatMode = state.kind === "chat"
  const sentShots = chatMode ? [] : sendableShots()
  const heldBack = shots.length - sentShots.length
  const draft = {
    kind: chatMode ? "chat" : imageMode ? "image" : "video",
    text,
    images: sentShots.map((shot) => shot.path),
    seconds: state.seconds,
    ratio: imageMode ? imageRatioValue() : state.ratio,
    imageRatio: imageMode ? imageRatioValue() : state.imageRatio,
    resolution: state.resolution || "720p",
    tier: state.tier,
    count: state.count,
    model: chosenModel(chatMode ? "chat" : imageMode ? "image" : "video"),
  }
  const shape = RATIO_LABELS[draft.ratio] || draft.ratio
  const pictures = draft.images.length
    ? `会带上 ${draft.images.length} 张参考图。${heldBack ? `后面 ${heldBack} 张这次不带。` : ""}`
    : "这次不带参考图。"
  let title = "生成这一条"
  let detail = ""
  if (chatMode) {
    const prior = (state.turns || []).filter((turn) => turn.kind === "chat" && turn.reply).length
    const follow = prior ? "会接着这个对话里已经说过的话。" : "这是这个对话里的第一句。"
    const pictures = draft.images.length
      ? `会带上 ${draft.images.length} 张图给它看。${heldBack ? `后面 ${heldBack} 张这次不带。` : ""}`
      : "这次不带图。"
    title = "发送这一条"
    detail = `用当前语言模型回复，大约 ${chatCostText()}。${pictures}${follow}确认后才会发送。`
  } else if (imageMode) {
    const money = imageCostText()
    const amount = draft.count > 1 ? `这 ${draft.count} 张` : "这一张"
    title = draft.count > 1 ? `生成这 ${draft.count} 张` : "生成这一张"
    detail = draft.ratio
      ? `${amount} ${draft.tier}、${shape}，大约 ${money}。${pictures}确认后才会生成。`
      : `${amount} ${draft.tier}，比例按提示词来，大约 ${money}。${pictures}确认后才会生成。`
  } else {
    let estimate
    try {
      estimate = await window.pianxi.estimateFilm({ seconds: draft.seconds, ratio: draft.ratio, resolution: draft.resolution })
    } catch (error) {
      toastError(error, "还不能生成。")
      return
    }
    const quality = resolutionLabel(draft.resolution)
    detail = `这一条 ${draft.seconds} 秒、${quality}、${shape}，大约 ${estimate.money}。${pictures}确认后才会生成。`
  }
  closeMenus()
  if (!skipAsk) {
    const ok = await ask(title, detail, chatMode ? "发送这一条" : "生成这一条", chatMode ? "先不发送" : "先不生成")
    if (!ok) return
  }
  const chatId = state.activeId
  sending = true
  sendingChatId = chatId
  holding = {
    id: `local-${Date.now().toString(36)}`,
    chatId,
    kind: draft.kind,
    text: draft.text,
    images: sentShots.map((shot) => ({ url: shot.url })),
    seconds: draft.seconds,
    ratio: draft.ratio,
    resolution: draft.resolution,
    tier: draft.tier,
    count: draft.count,
    status: "submitting",
    reply: "",
    thought: "",
    started: Date.now(),
    label: chatMode ? "正在想。" : "正在生成。",
    imageUrl: "",
    imageUrls: [],
    videoUrl: "",
  }
  textField.value = ""
  fitFreeText()
  shots = []
  window.clearTimeout(rememberDraft.timer)
  rememberDraft.signature = draftSignature()
  paintShots()
  paint()
  log.scrollTop = log.scrollHeight
  try {
    const next = await window.pianxi.generateFree(draft)
    if (!state || state.activeId !== chatId) {
      if (holding && holding.chatId === chatId) holding = null
      return
    }
    if (next && next.warning) showToast(next.warning)
    claimHolding(next)
    showChat(next)
    log.scrollTop = log.scrollHeight
  } catch (error) {
    if (!state || state.activeId !== chatId) {
      if (holding && holding.chatId === chatId) holding = null
      toastError(error, "这一条没有提交。")
      return
    }
    const restoreText = textField.value.trim() ? "" : text
    const restoreShots = shots.length ? null : sentShots
    await dismissHolding()
    if (restoreText) {
      textField.value = restoreText
      fitFreeText()
    }
    if (restoreShots) shots = restoreShots
    paintShots()
    try {
      const next = await window.pianxi.loadFree()
      claimHolding(next)
      showChat(next)
    } catch { /* 失败的那一条下次打开还能看见 */ }
    WaitFrame.clear(goButton)
    finishing = false
    paint()
    tellFailure(plainError(error, "这一条没有提交。"))
  } finally {
    if (sendingChatId === chatId) sending = false
  }
}

async function downloadLocal() {
  const image = refTarget
  closeRefMenu()
  if (!image || !image.path) return
  try {
    const saved = await window.pianxi.saveFreeImage(image.path)
    if (saved && saved.saved) showToast("已经下载到本地。")
  } catch (error) {
    toastError(error, "没有下载到本地。")
  }
}

document.querySelector("#free-ref-use").addEventListener("click", useAsReference)
document.querySelector("#free-ref-script").addEventListener("click", openInScript)
document.querySelector("#free-ref-save").addEventListener("click", downloadLocal)
viewImage.addEventListener("contextmenu", (event) => {
  if (!viewPath) return
  openRefMenu(event, { path: viewPath, url: viewImage.src })
})
document.addEventListener("click", (event) => {
  if (event.target.closest("#free-ref-menu")) return
  closeRefMenu()
})
log.addEventListener("scroll", closeRefMenu)
document.querySelector("#free-view-close").addEventListener("click", closePreview)
viewPrev.addEventListener("click", (event) => {
  event.stopPropagation()
  stepPreview(-1)
})
viewNext.addEventListener("click", (event) => {
  event.stopPropagation()
  stepPreview(1)
})
view.addEventListener("click", (event) => {
  if (event.target === view) closePreview()
})
document.addEventListener("keydown", (event) => {
  if (!view.hidden && event.key === "ArrowLeft") {
    event.preventDefault()
    stepPreview(-1)
    return
  }
  if (!view.hidden && event.key === "ArrowRight") {
    event.preventDefault()
    stepPreview(1)
    return
  }
  if (event.key !== "Escape") return
  if (!refMenu.hidden) {
    closeRefMenu()
    return
  }
  if (!view.hidden) closePreview()
})

buildChips(ratiosNode, RATIOS, (value) => RATIO_LABELS[value] || value, chooseRatio)
buildChips(qualitiesNode, RESOLUTIONS, (value) => resolutionLabel(value), chooseResolution)
buildChips(tiersNode, TIERS, (value) => value, chooseTier)
buildChips(countsNode, COUNTS, (value) => `${value}张`, chooseCount)
buildChips(secondsNode, LENGTHS, (value) => `${value} 秒`, chooseSeconds)
kindButton.addEventListener("click", (event) => {
  event.stopPropagation()
  toggleMenu(kindMenu)
})
specButton.addEventListener("click", (event) => {
  event.stopPropagation()
  toggleMenu(specMenu)
})
kindPop.querySelectorAll(".free-kind-row").forEach((row) => {
  row.addEventListener("mouseenter", () => showKindModels(row))
  row.addEventListener("focusin", () => showKindModels(row))
})
kindPop.addEventListener("mouseleave", () => {
  window.clearTimeout(kindModelsTimer)
  kindModelsTimer = window.setTimeout(hideKindModels, 120)
})
kindPop.addEventListener("click", (event) => {
  const modelButton = event.target.closest("button[data-model]")
  if (modelButton && kindPop.contains(modelButton)) {
    const kind = modelButton.dataset.kind
    tempModels[kind] = modelButton.dataset.model
    closeMenus()
    chooseKind(kind)
    return
  }
  const pick = event.target.closest(".free-kind-pick")
  if (!pick || !kindPop.contains(pick)) return
  closeMenus()
  chooseKind(pick.dataset.kind)
})
document.addEventListener("click", (event) => {
  if (event.target.closest(".free-menu")) return
  closeMenus()
})
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenus()
})
addButton.addEventListener("click", addImages)
chatNew.addEventListener("click", createChat)
chatFold.addEventListener("click", (event) => {
  event.stopPropagation()
  setChatsNarrow(!chatsNarrow())
})
chatList.addEventListener("click", () => {
  if (chatsNarrow()) setChatsNarrow(false)
})
document.querySelector("#free-prompt-copy").addEventListener("click", () => copyPromptText())
document.querySelector("#free-prompt-new").addEventListener("click", () => createPrompt())
document.querySelector("#free-prompt-source").addEventListener("input", () => paintPromptBody())
for (const field of document.querySelectorAll("#free-prompt-product, #free-prompt-detail, #free-prompt-motion, #free-prompt-height, #free-prompt-width, #free-prompt-pot-height, #free-prompt-pot-diameter")) {
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault()
  })
  field.addEventListener("input", () => paintPromptBody())
}

const promptPop = document.querySelector("#free-prompt-pop")
let promptPointer = false
promptPop.addEventListener("mousedown", (event) => event.preventDefault())
promptPop.addEventListener("click", () => {
  const text = pendingPrompt
  hidePromptPop()
  const selection = window.getSelection()
  if (selection) selection.removeAllRanges()
  savePrompt(text)
})
document.addEventListener("mousedown", (event) => {
  if (event.button !== 0 || promptPop.contains(event.target)) return
  promptPointer = true
  hidePromptPop()
})
document.addEventListener("mouseup", (event) => {
  if (!promptPointer) return
  promptPointer = false
  if (promptPop.contains(event.target)) return
  placePromptPop()
})
document.addEventListener("keyup", (event) => {
  if (promptPointer) return
  if (event.key !== "Shift" && !event.key.startsWith("Arrow")) return
  placePromptPop()
})
document.addEventListener("selectionchange", () => {
  const dialog = document.querySelector("#free-prompt-dialog")
  if ((dialog && !dialog.hidden) || promptPointer) return
  if (!replySelection()) hidePromptPop()
})
log.addEventListener("scroll", hidePromptPop, { passive: true })
paintPrompts()

function fitFreeText() {
  if (!textField) return
  if (!textField.value.trim()) {
    textField.style.height = ""
    textField.classList.remove("is-filled")
    return
  }
  if (textField.style.height) return
  textField.classList.remove("is-filled")
  const overflows = textField.scrollHeight > textField.clientHeight + 8
  textField.classList.toggle("is-filled", overflows)
}

textField.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey) return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  sendWithoutAsk = !!(state && state.kind === "chat")
  send({ preventDefault() {} })
})
textField.addEventListener("input", () => {
  fitFreeText()
  rememberDraft()
  if (state && state.kind === "chat") costNode.textContent = `预计花费 ${chatCostText()}`
})
textField.addEventListener("paste", async (event) => {
  const images = clipboardImages(event.clipboardData)
  if (!images.length) return
  if (state && state.kind === "chat") {
    event.preventDefault()
    return
  }
  const askDialog = document.querySelector("#ask-dialog")
  if (askDialog && !askDialog.hidden) return
  event.preventDefault()
  try {
    const payload = []
    for (const file of images) payload.push(await pastedImage(file))
    const picked = await window.pianxi.importFreeImages(payload)
    absorbShots(picked)
  } catch (error) {
    toastError(error, "没有放进图片。")
  }
})
bindShotOrder()
composer.addEventListener("submit", send)
document.addEventListener("dragover", (event) => {
  if (!fileDrag(event) || (state && state.kind === "chat")) return
  event.preventDefault()
  event.dataTransfer.dropEffect = "copy"
  composer.classList.add("is-drop")
})
document.addEventListener("dragleave", (event) => {
  if (event.relatedTarget) return
  composer.classList.remove("is-drop")
})
document.addEventListener("drop", (event) => {
  if (!fileDrag(event)) return
  event.preventDefault()
  composer.classList.remove("is-drop")
  if (state && state.kind === "chat") return
  const node = event.target instanceof Element ? event.target : event.target && event.target.parentElement
  if (node && node.closest("#free-view, #ask-dialog, #free-ref-menu")) return
  acceptDropped(event.dataTransfer)
})
window.pianxi.loadFree().then((loaded) => {
  showChat(loaded)
  pageReady = true
  chatsAside.classList.add("is-ready")
  log.scrollTop = log.scrollHeight
  if (loaded.turns.some(running)) refresh()
  loadArkCatalog()
}).catch((error) => {
  toastError(error, "这条对话没有打开。")
})
