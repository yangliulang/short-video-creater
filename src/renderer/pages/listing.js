const nameField = document.querySelector("#listing-name")
const categoryField = document.querySelector("#listing-category")
const brandField = document.querySelector("#listing-brand")
const priceField = document.querySelector("#listing-price")
const stockField = document.querySelector("#listing-stock")
const codeField = document.querySelector("#listing-code")
const mainsNode = document.querySelector("#listing-mains")
const detailsNode = document.querySelector("#listing-details")
const dropLayer = document.querySelector("#listing-drop")
const dropCopy = document.querySelector("#listing-drop-copy")
const dropGo = document.querySelector("#listing-drop-go")
const publishButton = document.querySelector("#listing-go")

const DELIVERY = [
  { id: "48", label: "48 小时发" },
  { id: "1", label: "次日发" },
  { id: "0", label: "当日发" },
]
const REDUCE = [
  { id: "order", label: "拍下减库存" },
  { id: "pay", label: "付款减库存" },
]
const RETURNS = [
  { id: "yes", label: "支持" },
  { id: "no", label: "不支持" },
]
const COMMIT = [
  { id: "yes", label: "提交审核" },
  { id: "no", label: "先放草稿" },
]

let draft = null
let saveTimer = 0
let pendingDrop = null
let tail = Promise.resolve()

function enqueue(work) {
  const run = tail.then(work, work)
  tail = run.then(() => {}, () => {})
  return run
}

function motionReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function collect() {
  return {
    name: nameField.value,
    category: categoryField.value,
    brand: brandField.value,
    price: priceField.value,
    stock: stockField.value,
    code: codeField.value,
    delivery: draft.delivery,
    reduce: draft.reduce,
    returns: draft.returns,
    commit: draft.commit,
    mainOrder: draft.mains.map((item) => item.id),
    detailOrder: draft.details.map((item) => item.id),
    skipMains: draft.skipMains,
    skipDetails: draft.skipDetails,
  }
}

function fillFields() {
  const writing = document.activeElement
  const pairs = [
    [nameField, draft.name],
    [categoryField, draft.category],
    [brandField, draft.brand],
    [priceField, draft.price],
    [stockField, draft.stock],
    [codeField, draft.code],
  ]
  for (const [field, value] of pairs) {
    if (field === writing) continue
    if (field.value !== value) field.value = value || ""
  }
}

function choices(node, items, current, pick) {
  node.replaceChildren()
  items.forEach((item) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "listing-choice"
    button.textContent = item.label
    button.classList.toggle("is-chosen", item.id === current)
    button.setAttribute("aria-pressed", item.id === current ? "true" : "false")
    button.addEventListener("click", () => {
      pick(item.id)
      choices(node, items, item.id, pick)
      remember()
    })
    node.append(button)
  })
}

function paintChoices() {
  choices(document.querySelector("#listing-delivery"), DELIVERY, draft.delivery, (id) => { draft.delivery = id })
  choices(document.querySelector("#listing-reduce"), REDUCE, draft.reduce, (id) => { draft.reduce = id })
  choices(document.querySelector("#listing-returns"), RETURNS, draft.returns ? "yes" : "no", (id) => { draft.returns = id === "yes" })
  choices(document.querySelector("#listing-commit"), COMMIT, draft.commit ? "yes" : "no", (id) => { draft.commit = id === "yes" })
}

function card(item, kind, index) {
  const figure = document.createElement("figure")
  figure.className = `listing-card is-${kind === "mains" ? "main" : "detail"}`
  figure.dataset.id = item.id
  const title = item.title || (kind === "mains" ? "主图" : "详情图")
  figure.dataset.title = title
  const image = document.createElement("img")
  image.src = item.url
  image.alt = title
  image.draggable = false
  const caption = document.createElement("figcaption")
  caption.textContent = kind === "mains" && index === 0 ? `封面 · ${title}` : title
  const drop = document.createElement("button")
  drop.type = "button"
  drop.className = "listing-omit"
  drop.textContent = "不要这张"
  drop.addEventListener("click", (event) => {
    event.stopPropagation()
    askDrop(kind, item.id, title)
  })
  figure.append(image, caption, drop)
  return figure
}

function refreshCaptions(node, kind) {
  const cards = [...node.querySelectorAll(".listing-card")]
  cards.forEach((item, index) => {
    const title = item.dataset.title || ""
    item.querySelector("figcaption").textContent = kind === "mains" && index === 0 ? `封面 · ${title}` : title
  })
}

function slideOthers(strip, card, next) {
  const frames = [...strip.querySelectorAll(".listing-card")].filter((item) => item !== card).map((item) => [item, item.getBoundingClientRect()])
  if (next) strip.insertBefore(card, next)
  else strip.append(card)
  if (motionReduced()) return
  for (const [item, box] of frames) {
    const now = item.getBoundingClientRect()
    const dx = box.left - now.left
    const dy = box.top - now.top
    if (!dx && !dy) continue
    item.style.transition = "none"
    item.style.transform = `translate(${dx}px, ${dy}px)`
    requestAnimationFrame(() => {
      item.style.transition = ""
      item.style.transform = ""
    })
  }
}

function placeDragged(strip, card, x, y) {
  const others = [...strip.querySelectorAll(".listing-card")].filter((item) => item !== card)
  let before = null
  for (const item of others) {
    const box = item.getBoundingClientRect()
    const across = y <= box.bottom && y >= box.top
    if (y < box.top || (across && x < box.left + box.width / 2)) {
      before = item
      break
    }
  }
  const parked = before ? card.nextElementSibling === before : card === strip.lastElementChild
  if (parked) return
  slideOthers(strip, card, before)
}

function bindStrip(strip, kind) {
  let drag = null
  strip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return
    const card = event.target.closest(".listing-card")
    if (!card || event.target.closest("button")) return
    const box = card.getBoundingClientRect()
    drag = {
      pointer: event.pointerId,
      card,
      dx: event.clientX - box.left,
      dy: event.clientY - box.top,
      x: event.clientX,
      y: event.clientY,
      active: false,
    }
    card.setPointerCapture(event.pointerId)
  })
  strip.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    const travel = Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y)
    if (!drag.active && travel < 4) return
    if (!drag.active) {
      drag.active = true
      drag.card.classList.add("is-dragging")
      strip.classList.add("is-sorting")
    }
    placeDragged(strip, drag.card, event.clientX, event.clientY)
    drag.card.style.transform = "none"
    const box = drag.card.getBoundingClientRect()
    drag.card.style.transform = `translate(${event.clientX - drag.dx - box.left}px, ${event.clientY - drag.dy - box.top}px)`
  })
  const end = (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    const card = drag.card
    const active = drag.active
    drag = null
    strip.classList.remove("is-sorting")
    card.classList.remove("is-dragging")
    if (!active) {
      card.style.transform = ""
      return
    }
    if (motionReduced()) card.style.transform = ""
    else requestAnimationFrame(() => { card.style.transform = "" })
    card.classList.add("is-settled")
    window.setTimeout(() => card.classList.remove("is-settled"), 360)
    commitOrder(kind)
  }
  strip.addEventListener("pointerup", end)
  strip.addEventListener("pointercancel", end)
}

function commitOrder(kind) {
  const node = kind === "mains" ? mainsNode : detailsNode
  const ids = [...node.querySelectorAll(".listing-card")].map((item) => item.dataset.id)
  const list = kind === "mains" ? draft.mains : draft.details
  const byId = new Map(list.map((item) => [item.id, item]))
  const next = ids.map((id) => byId.get(id)).filter(Boolean)
  if (kind === "mains") draft.mains = next
  else draft.details = next
  refreshCaptions(node, kind)
  remember()
}

function videoLead() {
  const figure = document.createElement("figure")
  figure.className = "listing-lead"
  const video = draft.video || {}
  const caption = document.createElement("figcaption")
  caption.textContent = "主视频"
  if (video.url) {
    const frame = document.createElement("div")
    frame.className = "listing-lead-frame"
    const media = document.createElement("video")
    media.src = video.url
    media.playsInline = true
    media.preload = "metadata"
    media.draggable = false
    media.addEventListener("loadedmetadata", () => {
      if (media.duration) media.currentTime = Math.min(0.15, media.duration / 2)
    })
    const play = document.createElement("button")
    play.type = "button"
    play.className = "listing-play"
    play.dataset.icon = "play"
    play.setAttribute("aria-label", "播放视频")
    play.addEventListener("click", (event) => {
      event.stopPropagation()
      media.play().catch(() => {})
    })
    media.addEventListener("play", () => { play.hidden = true })
    media.addEventListener("pause", () => { play.hidden = false })
    media.addEventListener("ended", () => {
      play.hidden = false
      try { media.currentTime = 0 } catch { /* 播完就停在最后一帧 */ }
    })
    media.addEventListener("click", () => {
      if (!media.paused) media.pause()
    })
    frame.append(media, play)
    figure.append(frame, caption)
    return figure
  }
  const mark = document.createElement("div")
  mark.className = "listing-lead-empty"
  const glyph = document.createElement("span")
  glyph.className = "list-empty-mark"
  glyph.dataset.icon = "film"
  const copy = document.createElement("p")
  const busy = video.status === "running" || video.label === "正在生成" || video.label === "正在提交"
  copy.textContent = busy ? "口播还在生成" : (video.label || "还没有正方形口播")
  mark.append(glyph, copy)
  figure.append(mark, caption)
  return figure
}

function paintStrip(node, items, kind, icon, text) {
  const strip = document.createElement("div")
  strip.className = "listing-strip"
  if (kind === "mains") strip.append(videoLead())
  if (!items.length) {
    const mark = document.createElement("div")
    mark.className = "list-empty"
    const glyph = document.createElement("span")
    glyph.className = "list-empty-mark"
    glyph.dataset.icon = icon
    const copy = document.createElement("p")
    copy.textContent = text
    mark.append(glyph, copy)
    strip.append(mark)
    node.replaceChildren(strip)
    if (typeof mountIcons === "function") mountIcons(node)
    return
  }
  items.forEach((item, index) => strip.append(card(item, kind, index)))
  bindStrip(strip, kind)
  node.replaceChildren(strip)
  if (kind === "mains" && typeof mountIcons === "function") mountIcons(node)
}

function paint() {
  fillFields()
  paintChoices()
  paintStrip(mainsNode, draft.mains, "mains", "image", "还没有主图。回到产品图生成之后，会按顺序带过来。")
  paintStrip(detailsNode, draft.details, "details", "list", "还没有详情图。回到产品图生成之后，会按顺序带过来。")
}

function askDrop(kind, id, title) {
  pendingDrop = { kind, id, title }
  const which = kind === "mains" ? "主图" : "详情图"
  dropCopy.textContent = `不带「${title}」这张${which}？产品图里的原图还在，只是这次发布不用它。`
  dropGo.textContent = kind === "mains" ? "这次不要这张主图" : "这次不要这张详情图"
  dropLayer.hidden = false
}

function closeDrop() {
  pendingDrop = null
  dropLayer.hidden = true
}

function applyDrop() {
  const pending = pendingDrop
  if (!pending) return
  closeDrop()
  const node = pending.kind === "mains" ? mainsNode : detailsNode
  const cardNode = [...node.querySelectorAll(".listing-card")].find((item) => item.dataset.id === pending.id)
  const finish = () => {
    const key = pending.kind === "mains" ? "skipMains" : "skipDetails"
    if (!draft[key].includes(pending.id)) draft[key] = [...draft[key], pending.id]
    const listKey = pending.kind === "mains" ? "mains" : "details"
    draft[listKey] = draft[listKey].filter((item) => item.id !== pending.id)
    paintStrip(node, draft[listKey], pending.kind, pending.kind === "mains" ? "image" : "list", pending.kind === "mains"
      ? "还没有主图。回到产品图生成之后，会按顺序带过来。"
      : "还没有详情图。回到产品图生成之后，会按顺序带过来。")
    remember()
  }
  if (!cardNode || motionReduced()) {
    finish()
    return
  }
  cardNode.classList.add("is-leaving")
  cardNode.addEventListener("animationend", finish, { once: true })
}

function flush() {
  if (!draft) return Promise.resolve()
  return enqueue(async () => {
    try {
      const video = draft.video
      const next = await window.pianxi.saveListing(collect())
      if (!next.video || !next.video.url) next.video = video
      draft = next
      fillFields()
    } catch (error) {
      showToast(error && error.message ? error.message : "这次没有记下。")
    }
  })
}

function remember() {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => { flush() }, 400)
}

for (const field of [nameField, categoryField, brandField, priceField, stockField, codeField]) {
  field.addEventListener("input", remember)
}

document.querySelector("#listing-back").addEventListener("click", async () => {
  window.clearTimeout(saveTimer)
  try { await flush() } catch { /* 返回时留下刚才记下的 */ }
  location.assign(pageHref("posters"))
})

publishButton.addEventListener("click", async () => {
  if (publishButton.disabled || !draft) return
  publishButton.disabled = true
  window.clearTimeout(saveTimer)
  try {
    const result = await enqueue(() => window.pianxi.publishListing(collect()))
    if (result && result.message) showToast(result.message)
  } catch (error) {
    showToast(error && error.message ? error.message : "还没有发出去。")
  } finally {
    publishButton.disabled = false
  }
})

document.querySelector("#listing-drop-keep").addEventListener("click", closeDrop)
dropGo.addEventListener("click", applyDrop)
dropLayer.addEventListener("click", (event) => {
  if (event.target === dropLayer) closeDrop()
})
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !dropLayer.hidden) closeDrop()
})

window.pianxi.loadListing().then((next) => {
  draft = next
  paint()
}).catch((error) => {
  showToast(error && error.message ? error.message : "发布页没有打开。")
})
