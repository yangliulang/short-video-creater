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
const secondsNode = document.querySelector("#free-seconds")
const ratiosNode = document.querySelector("#free-ratios")
const tiersNode = document.querySelector("#free-tiers")
const countsNode = document.querySelector("#free-counts")
const costNode = document.querySelector("#free-cost")
const textField = document.querySelector("#free-text")
const addButton = document.querySelector("#free-add")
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

const RATIO_LABELS = { "9:16": "竖版", "16:9": "横版", "1:1": "正方" }
const LENGTHS = [5, 10, 15, 20, 25, 30]
const RATIOS = ["9:16", "16:9", "1:1"]
const TIERS = ["1K", "1.5K", "2K"]
const COUNTS = [1, 2, 3, 4]
const PLACEHOLDERS = {
  video: "写下想要的画面。也可以配上左边的图片。",
  image: "结合图片，写下想要的画面",
}
let videoQuote = { key: "", text: "" }
let state = null
let shots = []
let holding = null
let pollTimer = 0
let painted = false
let sending = false
let finishing = false
let refTarget = null
let viewPath = ""
let viewCloseTimer = 0
const known = new Set()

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

function toastError(error, fallback) {
  const message = String(error && error.message || "").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "")
  showToast(message || fallback)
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

function closeMenus() {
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

function syncComposer() {
  if (!state) return
  const imageMode = state.kind === "image"
  kindLabel.textContent = imageMode ? "图片生成" : "视频生成"
  const nextIcon = imageMode ? "image" : "film"
  if (kindButton.dataset.icon !== nextIcon) {
    kindButton.dataset.icon = nextIcon
    const old = kindButton.querySelector(".icon")
    if (old) old.remove()
    if (typeof mountIcons === "function") mountIcons(kindButton)
  }
  for (const button of kindPop.querySelectorAll("button")) {
    button.classList.toggle("is-on", button.dataset.kind === state.kind)
  }
  tierGroup.hidden = !imageMode
  countGroup.hidden = !imageMode
  lengthGroup.hidden = imageMode
  const tier = state.tier || "2K"
  const count = state.count || 1
  markChips(ratiosNode, state.ratio)
  markChips(tiersNode, tier)
  markChips(countsNode, count)
  markChips(secondsNode, state.seconds)
  paintSpec(imageMode
    ? [state.ratio, tier, `${count}张`]
    : [state.ratio, `${state.seconds} 秒`])
  if (document.activeElement !== textField) textField.placeholder = PLACEHOLDERS[imageMode ? "image" : "video"]
  if (imageMode) {
    costNode.textContent = `预计花费 ${imageCostText()}`
    return
  }
  const key = `${state.seconds}|${state.ratio}`
  costNode.textContent = videoQuote.key === key && videoQuote.text ? `预计花费 ${videoQuote.text}` : "预计花费"
  if (videoQuote.key !== key) refreshVideoQuote(key)
}

async function refreshVideoQuote(key) {
  try {
    const estimate = await window.pianxi.estimateFilm({ seconds: state.seconds, ratio: state.ratio, resolution: "720p" })
    videoQuote = { key, text: estimate.money }
    if (state && state.kind !== "image" && `${state.seconds}|${state.ratio}` === key) {
      costNode.textContent = `预计花费 ${estimate.money}`
    }
  } catch { /* 报价失败时先留着原来的字 */ }
}

function running(turn) {
  return ["submitting", "queued", "running", "subtitling"].includes(turn.status)
}

function paintShots() {
  pending.replaceChildren()
  pending.hidden = shots.length === 0
  shots.forEach((shot) => {
    const item = document.createElement("div")
    item.className = "free-shot"
    const img = document.createElement("img")
    img.src = shot.url
    img.alt = ""
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "free-shot-remove"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "拿掉这张图")
    remove.addEventListener("click", async () => {
      askOk.classList.add("danger")
      const ok = await ask("拿掉这张图", "这张图还没发给模型。拿掉之后，这一次生成不会用它。", "拿掉这张图", "先留着")
      askOk.classList.remove("danger")
      if (!ok) return
      shots = shots.filter((item) => item.path !== shot.path)
      paintShots()
    })
    item.append(img, remove)
    pending.append(item)
  })
  if (typeof mountIcons === "function") mountIcons(pending)
}

function resultMedia(kind, url, caption, arrive, path) {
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
  button.addEventListener("click", () => openPreview(kind, url, caption, path))
  if (kind === "image" && path) {
    button.addEventListener("contextmenu", (event) => openRefMenu(event, { path, url }))
  }
  return button
}

function fillTurn(node, turn, arrive) {
  node.replaceChildren()
  const say = document.createElement("div")
  say.className = "free-say"
  if (turn.images.length) {
    const row = document.createElement("div")
    row.className = "free-shots"
    turn.images.forEach((image) => {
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
  const shape = RATIO_LABELS[turn.ratio] || turn.ratio
  const urls = Array.isArray(turn.imageUrls) && turn.imageUrls.length ? turn.imageUrls : (turn.imageUrl ? [turn.imageUrl] : [])
  if (turn.kind === "image" && urls.length) {
    const note = document.createElement("p")
    const tier = turn.tier || "2K"
    note.textContent = urls.length > 1 ? `图片 · ${tier} · ${shape} · ${urls.length} 张` : `图片 · ${tier} · ${shape}`
    const grid = document.createElement("div")
    grid.className = urls.length > 1 ? "free-results" : "free-results is-single"
    const pictures = Array.isArray(turn.results) && turn.results.length
      ? turn.results
      : urls.map((url) => ({ path: "", url }))
    pictures.forEach((picture) => grid.append(resultMedia("image", picture.url, note.textContent, arrive, picture.path)))
    back.append(grid, note)
  } else if (turn.videoUrl) {
    const note = document.createElement("p")
    note.textContent = `视频 · ${turn.seconds} 秒 · ${shape}`
    back.append(resultMedia("video", turn.videoUrl, note.textContent, arrive), note)
  } else if (running(turn)) {
    back.setAttribute("aria-busy", "true")
    const count = turn.kind === "image" ? Math.max(1, Number(turn.count) || 1) : 1
    const bones = document.createElement("div")
    bones.className = count > 1 ? "free-bones" : "free-bones is-single"
    for (let index = 0; index < count; index += 1) {
      const bone = document.createElement("div")
      bone.className = "free-skeleton"
      bone.dataset.ratio = turn.ratio || "9:16"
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
  node.append(say, back)
}

function closeRefMenu() {
  refMenu.hidden = true
  refMenu.classList.remove("is-open")
  refTarget = null
}

function openRefMenu(event, image) {
  event.preventDefault()
  event.stopPropagation()
  if (!image || !image.path) return
  refTarget = { path: image.path, url: image.url }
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
  if (shots.some((shot) => shot.path === image.path)) {
    showToast("这张图已经在参考图里。")
    return
  }
  if (shots.length >= 6) {
    showToast("一次最多 6 张参考图。")
    return
  }
  shots.push({ path: image.path, url: image.url })
  paintShots()
  if (state && state.kind === "image") costNode.textContent = `预计花费 ${imageCostText()}`
}

function openPreview(kind, url, caption, path) {
  window.clearTimeout(viewCloseTimer)
  viewCloseTimer = 0
  viewPath = kind === "image" ? String(path || "") : ""
  viewCaption.textContent = caption || ""
  viewImage.classList.remove("is-arrive")
  viewVideo.classList.remove("is-arrive")
  if (kind === "video") {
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
    viewImage.alt = caption || ""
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

function shownTurns() {
  const turns = state.turns.slice()
  if (holding && !turns.some((turn) => turn.id === holding.id)) turns.push(holding)
  return turns
}

function paint() {
  if (!state) return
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
    const signature = `${turn.kind}|${turn.status}|${turn.videoUrl}|${urls}|${turn.label}|${turn.count || ""}|${turn.tier || ""}`
    if (node.dataset.signature !== signature) {
      const previous = node.dataset.signature || ""
      const parts = previous.split("|")
      const arrived = Boolean(previous) && !parts[2] && !parts[3] && (turn.videoUrl || turn.imageUrl)
      node.dataset.signature = signature
      fillTurn(node, turn, arrived && !motionReduced())
    }
    known.add(turn.id)
  })
  const has = turns.length > 0 || log.children.length > 0
  empty.hidden = has
  log.hidden = !has
  painted = true
  if (added) thread.scrollTop = thread.scrollHeight
  schedule()
  syncWait()
}

function syncWait() {
  const live = Boolean(holding) || (state && state.turns.some(running))
  if (live) {
    finishing = false
    goButton.disabled = true
    if (!goButton.classList.contains("is-waiting")) {
      const imageMode = holding ? holding.kind === "image" : state.kind === "image"
      const seconds = (holding && holding.seconds) || state.seconds || 15
      WaitFrame.start(goButton, {
        expect: imageMode ? 18 : Math.max(30, seconds * 5),
        linear: !imageMode,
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
      if (!holding && !(state && state.turns.some(running))) goButton.disabled = false
    })
    return
  }
  goButton.disabled = false
}

function claimHolding(next) {
  if (!holding) return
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
  if (holding) return
  if (!state || !state.turns.some(running)) return
  pollTimer = window.setInterval(refresh, 2500)
}

async function refresh() {
  try {
    state = await window.pianxi.loadFree()
    paint()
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

async function chooseSeconds(seconds) {
  state = await window.pianxi.saveFree({ seconds })
  paint()
}

async function chooseRatio(ratio) {
  state = await window.pianxi.saveFree({ ratio })
  paint()
}

async function addImages() {
  let picked = []
  try {
    picked = await window.pianxi.pickFreeImages()
  } catch (error) {
    toastError(error, "没有放进图片。")
    return
  }
  if (!picked || !picked.length) return
  for (const image of picked) {
    if (shots.some((shot) => shot.path === image.path)) continue
    if (shots.length >= 6) {
      showToast("一次最多 6 张参考图。")
      break
    }
    shots.push(image)
  }
  paintShots()
  if (state && state.kind === "image") costNode.textContent = `预计花费 ${imageCostText()}`
}

async function send(event) {
  event.preventDefault()
  if (sending || holding || goButton.classList.contains("is-waiting")) return
  await new Promise((resolve) => window.setTimeout(resolve, 0))
  const text = textField.value.trim()
  if (!text) {
    showToast("先写下想生成什么。有图也可以，但要说想让它生成什么。")
    textField.focus()
    return
  }
  const imageMode = state.kind === "image"
  const sentShots = shots.slice()
  const draft = {
    kind: imageMode ? "image" : "video",
    text,
    images: sentShots.map((shot) => shot.path),
    seconds: state.seconds,
    ratio: state.ratio,
    tier: state.tier,
    count: state.count,
  }
  const shape = RATIO_LABELS[draft.ratio] || draft.ratio
  const pictures = draft.images.length ? `会带上 ${draft.images.length} 张参考图。` : "这次不带参考图。"
  let title = "生成这一条"
  let detail = ""
  if (imageMode) {
    const money = imageCostText()
    const amount = draft.count > 1 ? `这 ${draft.count} 张` : "这一张"
    title = draft.count > 1 ? `生成这 ${draft.count} 张` : "生成这一张"
    detail = `${amount} ${draft.tier}、${shape}，大约 ${money}。${pictures}确认后才会生成。`
  } else {
    let estimate
    try {
      estimate = await window.pianxi.estimateFilm({ seconds: draft.seconds, ratio: draft.ratio, resolution: "720p" })
    } catch (error) {
      toastError(error, "还不能生成。")
      return
    }
    detail = `这一条 ${draft.seconds} 秒、720p、${shape}，大约 ${estimate.money}。${pictures}确认后才会生成。`
  }
  closeMenus()
  const ok = await ask(title, detail)
  if (!ok) return
  sending = true
  holding = {
    id: `local-${Date.now().toString(36)}`,
    kind: draft.kind,
    text: draft.text,
    images: sentShots.map((shot) => ({ url: shot.url })),
    seconds: draft.seconds,
    ratio: draft.ratio,
    tier: draft.tier,
    count: draft.count,
    status: "submitting",
    label: "正在生成。",
    imageUrl: "",
    imageUrls: [],
    videoUrl: "",
  }
  textField.value = ""
  shots = []
  paintShots()
  paint()
  thread.scrollTop = thread.scrollHeight
  try {
    const next = await window.pianxi.generateFree(draft)
    if (next && next.warning) showToast(next.warning)
    claimHolding(next)
    state = next
    paint()
    thread.scrollTop = thread.scrollHeight
  } catch (error) {
    const restoreText = textField.value.trim() ? "" : text
    const restoreShots = shots.length ? null : sentShots
    await dismissHolding()
    if (restoreText) textField.value = restoreText
    if (restoreShots) shots = restoreShots
    paintShots()
    WaitFrame.clear(goButton)
    finishing = false
    paint()
    toastError(error, "这一条没有提交。")
  } finally {
    sending = false
  }
}

document.querySelector("#free-ref-use").addEventListener("click", useAsReference)
viewImage.addEventListener("contextmenu", (event) => {
  if (!viewPath) return
  openRefMenu(event, { path: viewPath, url: viewImage.src })
})
document.addEventListener("click", (event) => {
  if (event.target.closest("#free-ref-menu")) return
  closeRefMenu()
})
thread.addEventListener("scroll", closeRefMenu)
document.querySelector("#free-view-close").addEventListener("click", closePreview)
view.addEventListener("click", (event) => {
  if (event.target === view) closePreview()
})
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  if (!refMenu.hidden) {
    closeRefMenu()
    return
  }
  if (!view.hidden) closePreview()
})

buildChips(ratiosNode, RATIOS, (value) => RATIO_LABELS[value] || value, chooseRatio)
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
kindPop.querySelectorAll("button").forEach((button) => {
  button.addEventListener("click", () => {
    closeMenus()
    chooseKind(button.dataset.kind)
  })
})
document.addEventListener("click", (event) => {
  if (event.target.closest(".free-menu")) return
  closeMenus()
})
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenus()
})
addButton.addEventListener("click", addImages)
document.querySelector("#free-composer").addEventListener("submit", send)
window.pianxi.loadFree().then((loaded) => {
  state = loaded
  paint()
  thread.scrollTop = thread.scrollHeight
}).catch((error) => {
  toastError(error, "这条对话没有打开。")
})
