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
let pickedIds = []
let liveLineup = []
let lineupFresh = ""
let lineupShownId = ""
let lineupSwitching = false
let painted = false
let freshId = ""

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

function paintList() {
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
    painted = true
    paintLineup()
    return
  }
  list.replaceChildren()
  products.forEach((item) => {
    const row = document.createElement("div")
    row.className = "live-product"
    row.dataset.id = item.id
    if (painted && item.id === freshId && !motionReduced()) row.classList.add("is-arriving")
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
  freshId = ""
  painted = true
}

function togglePick(id) {
  const at = pickedIds.indexOf(id)
  if (at >= 0) {
    pickedIds.splice(at, 1)
    lineupFresh = ""
  } else {
    pickedIds.push(id)
    lineupFresh = id
  }
  paintList()
  paintLineup()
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
  if (note) note.textContent = inStudio ? "点一款就换，时钟接着走" : "按勾选顺序讲"
  go.hidden = inStudio
  go.disabled = !pickedIds.length
  row.replaceChildren(...source.map((item, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "live-lineup-pick"
    if (item.id === lineupFresh && !inStudio && !motionReduced()) button.classList.add("is-arriving")
    const currentId = lineupShownId || (opened && opened.id) || ""
    if (inStudio && currentId === item.id) button.classList.add("is-current")
    const mark = document.createElement("b")
    mark.textContent = String(index + 1)
    const name = document.createElement("span")
    name.textContent = item.name || "未命名"
    button.append(mark, name)
    button.addEventListener("click", () => {
      if (document.body.classList.contains("is-studio")) switchLiveProduct(item.id)
      else togglePick(item.id)
    })
    return button
  }))
  lineupFresh = ""
  placeLineupHost()
}

function placeLineupHost() {
  const bar = document.querySelector("#live-lineup")
  if (!bar) return
  const cue = document.querySelector("#cue")
  const inStudio = document.body.classList.contains("is-studio")
  if (inStudio && cue) {
    if (bar.parentElement !== cue) cue.appendChild(bar)
    return
  }
  if (bar.parentElement !== document.body) document.body.appendChild(bar)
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
  showStudio(group[0])
}

async function switchLiveProduct(id) {
  if (lineupSwitching || !liveLineup.length) return
  if (opened && opened.id === id) return
  const index = liveLineup.findIndex((item) => item.id === id)
  if (index < 0) return
  lineupSwitching = true
  let product = liveLineup[index]
  try {
    const data = await window.pianxi.openLive(id)
    products = data.products
    product = data.opened
    liveLineup[index] = product
  } catch (error) {
    lineupSwitching = false
    toastError(error, "这款没有换过来。")
    return
  }
  const slot = document.getElementById("clock-slot")
  const clockStyle = slot && slot.dataset.style
  const clock = document.querySelector("#live-clock")
  const clockHidden = !clock || clock.hidden
  lineupShownId = product.id
  paintLineup()
  haltSpeech()
  slideStageMedia(() => {
    opened = product
    lineupShownId = product.id
    nameNode.textContent = product.name
    metaNode.textContent = lineOf(product)
    videoButton.textContent = product.videoName ? "换片子" : "添加片子"
    clearVideoButton.hidden = !product.videoName
    mountIcons(videoButton)
    if (window.openLiveDesk) window.openLiveDesk(product)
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
  })
  window.setTimeout(() => { lineupSwitching = false }, 620)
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
    ? "改好之后就进入直播画面。"
    : "先写名称和类目。下面的商品基本信息、横幅和讲解都按这两项来，写好之后还能改。"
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
  dialog.querySelector("#live-brief-input").value = product.brief || ""
  draftVideo = product.videoPath || ""
  showDraftVideo(product.videoPath, product.videoUrl)
  const banners = (product.bannerList || []).map((item) => item.path).filter(Boolean)
  const preview = (product.bannerList || []).find((item) => item.url)
  showDraftBanner(banners, preview ? preview.url : "")
  showDraftClips(clipsOf(product))
  fillDraftRows(dialog.querySelector("#live-draft-intro"), product.intro || [], false)
  fillDraftRows(dialog.querySelector("#live-draft-script"), product.script || [], true)
  const phrases = productPhrases(product)
  fillPhraseRows(dialog.querySelector("#live-draft-replies"), phrases.replies)
  fillDraftRows(dialog.querySelector("#live-draft-steers"), phrases.steers, true)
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
    const replies = readPhraseRows(dialog.querySelector("#live-draft-replies"))
    const steers = readRows(dialog.querySelector("#live-draft-steers"), true)
    rememberPhrases(id, replies, steers)
    const saved = await window.pianxi.saveLive(id, {
      name: input.value.trim(),
      category: dialog.querySelector("#live-category-input").value.trim(),
      brief: dialog.querySelector("#live-brief-input").value.trim(),
      title: input.value.trim(),
      video: draftVideo,
      banners: draftBanners,
      clips: rememberClips(id, draftClips),
      intro: readRows(dialog.querySelector("#live-draft-intro"), false),
      script: scriptBlocks(dialog),
      replies: readPhraseRows(dialog.querySelector("#live-draft-replies")),
      steers: readRows(dialog.querySelector("#live-draft-steers"), true),
    })
    products = saved.products
    if (saved.opened) saved.opened.clipList = draftClips.map((file) => ({ path: file, name: fileName(file), url: framePreview(file) }))
    liveLineup = []
    showStudio(saved.opened)
  } catch (error) {
    toastError(error, "没有保存。")
  }
}

function showLibrary() {
  opened = null
  liveLineup = []
  lineupShownId = ""
  haltSpeech()
  document.body.classList.remove("is-studio")
  library.hidden = false
  studio.hidden = true
  backButton.hidden = true
  if (typeof pauseLiveDesk === "function") pauseLiveDesk()
  placeCueLayer()
  paintList()
  paintLineup()
}

function showStudio(product) {
  opened = product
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
  openLiveDesk(product)
  paintLivePhrases(product)
  syncCueEmpty()
  requestAnimationFrame(() => {
    fitLiveDesk()
    placeCueLayer()
  })
  restoreCueSpeech()
  paintLineup()
  paintPictureList()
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
    const keep = new Set(["样子", "吉祥寓意", "摆放位置", "养护省心", "果期成长", "发货情况", "尺寸大小", "价格", "富贵子盆栽", "典故"])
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
    brief: dialog.querySelector("#live-brief-input").value.trim(),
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
  document.querySelector("#live-draft-banner").classList.toggle("is-picked", files.length > 0)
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

function clipsOf(product) {
  if (product && Array.isArray(product.clipList) && product.clipList.length) {
    return product.clipList.map((item) => item && (item.path || item)).filter(Boolean).slice(0, 12)
  }
  return storedClips(product && product.id)
}

function showDraftClips(files, arrive) {
  const previous = new Set(draftClips)
  draftClips = (files || []).map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12)
  const arriving = arrive ? new Set(draftClips.filter((file) => !previous.has(file))) : null
  const host = document.querySelector("#live-draft-clips")
  if (!host) return
  if (!draftClips.length) {
    host.innerHTML = `<div class="list-empty live-clip-empty"><span class="list-empty-mark" data-icon="film"></span><p>把视频拖到这里，也可以点下面加一段。</p></div>`
    mountIcons(host)
    return
  }
  host.replaceChildren(...draftClips.map((file) => {
    const row = document.createElement("div")
    row.className = "live-clip-row"
    if (arriving && arriving.has(file) && !motionReduced()) row.classList.add("is-arriving")
    const name = document.createElement("span")
    name.textContent = fileName(file)
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.dataset.icon = "trash"
    remove.textContent = "删掉"
    remove.addEventListener("click", async () => {
      const ok = await askConfirm("删掉这段素材", `「${fileName(file)}」会从辅助视频素材里拿掉。电脑上的文件还在。`, "删掉这段素材")
      if (!ok) return
      const drop = () => showDraftClips(draftClips.filter((item) => item !== file))
      if (motionReduced()) {
        drop()
        return
      }
      row.classList.add("is-leaving")
      window.setTimeout(drop, 280)
    })
    row.append(name, remove)
    return row
  }))
  mountIcons(host)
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
  for (const file of clipsOf(product)) {
    const url = framePreview(file)
    if (!url || films.some((item) => item.url === url)) continue
    films.push({ name: fileName(file), url, main: false })
  }
  return films
}

function paintPictureList() {
  const host = document.querySelector("#live-picture-list")
  if (!host) return
  const films = productFilms(opened)
  const current = document.querySelector("#film")
  const currentSrc = current && (current.dataset.src || current.currentSrc || "")
  if (!films.length) {
    host.innerHTML = `<div class="list-empty"><span class="list-empty-mark" data-icon="film"></span><p>还没有辅助画面。</p></div>`
    mountIcons(host)
    return
  }
  host.replaceChildren(...films.map((item) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "live-picture-pick"
    button.textContent = item.main ? `${item.name} · 主片子` : item.name
    if (currentSrc && currentSrc === item.url) button.classList.add("is-current")
    button.addEventListener("click", () => swapLiveFilm(item.url))
    return button
  }))
}

async function swapLiveFilm(url) {
  const film = document.getElementById("film")
  if (!film || !url) return
  if (window.pianxi.allowLiveMedia) {
    try {
      const file = new URL(url).searchParams.get("path")
      if (file) await window.pianxi.allowLiveMedia([file])
    } catch {}
  }
  if ((film.dataset.src || "") === url) {
    if (film._playLive) film._playLive()
    paintPictureList()
    return
  }
  slideStageMedia(() => {
    film.dataset.src = url
    film.src = url
    if (film._playLive) film._playLive()
    else film.play().catch(() => {})
  })
  paintPictureList()
}

function openPictureBox() {
  closeReplyBox()
  closeSteerBox()
  const box = document.querySelector("#live-picture-box")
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
  card.hidden = false
  track.innerHTML = block + block
  requestAnimationFrame(() => {
    const loop = track.scrollHeight / 2
    track.style.animation = "none"
    void track.offsetWidth
    if (loop > 1) track.style.animation = `care-rise ${loop / 36}s linear infinite`
  })
}

async function writeBrief() {
  const source = draftIdentity()
  if (!source) return
  const button = document.querySelector("#live-write-brief")
  let estimate
  try {
    estimate = await window.pianxi.estimateLiveBrief({ name: source.name, category: source.category, brief: source.brief, facts: source.dialog.querySelector("#live-script-input").value.trim() })
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const replacing = source.brief ? "已经写下的基本信息会被换掉。" : ""
  const ok = await askCost("写出商品基本信息", `按 Doubao-Seed-2.1-turbo 在线价估算，根据「${source.category}」和「${source.name}」，写出大家最关心的几点。直播时这些话在卡片里上下滚，大约 ${estimate.money}。${replacing}确认后才会调用。`)
  if (!ok) return
  await holdButton(button, "正在写", async () => {
    try {
      const facts = source.dialog.querySelector("#live-script-input").value.trim()
      const written = await window.pianxi.writeLiveBrief({ name: source.name, category: source.category, brief: source.brief, facts })
      source.dialog.querySelector("#live-brief-input").value = written.brief
      paintBriefCard(written.brief)
    } catch (error) {
      toastError(error, "基本信息没有写好。")
    }
  })
}

const scriptStyles = [
  ["pieces", "一件件讲", "现在这一版。样子、寓意、摆放、养护、果期、发货、尺寸，一件件讲清楚。"],
  ["story", "慢慢讲故事", "偏文化底蕴。从这件东西的来历和寓意慢慢往下说。"],
  ["light", "轻松聊天", "轻松愉悦。像跟刚进来的人闲聊，先接一句再讲。"],
  ["book", "书卷气", "书香人气。用得体、有点文气的口头语，不要写成文章。"],
  ["worry", "从担心讲起", "先接住人最担心的，比如好不好养、有没有刺，再把话说开。"],
  ["home", "带到家里", "讲它进了玄关、书桌、阳台，或者送人之后的样子。"],
]

function scriptStyleMenu() {
  let menu = document.querySelector("#live-script-styles")
  if (menu) return menu
  const field = document.querySelector("#live-write-script")?.closest(".live-ai-field")
  if (!field) return null
  menu = document.createElement("div")
  menu.id = "live-script-styles"
  menu.className = "live-style-menu"
  menu.hidden = true
  const title = document.createElement("p")
  title.textContent = "选一种讲解方式"
  menu.append(title)
  for (const [id, name, note] of scriptStyles) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.style = id
    const strong = document.createElement("strong")
    strong.textContent = name
    const span = document.createElement("span")
    span.textContent = note
    button.append(strong, span)
    button.addEventListener("click", () => {
      menu.hidden = true
      writeScript(id)
    })
    menu.append(button)
  }
  field.append(menu)
  return menu
}

function openScriptStyles() {
  const menu = scriptStyleMenu()
  if (!menu) return
  menu.hidden = !menu.hidden
}

async function writeScript(styleId) {
  if (!styleId) {
    openScriptStyles()
    return
  }
  const source = draftIdentity()
  if (!source) return
  const chosen = scriptStyles.find((item) => item[0] === styleId) || scriptStyles[0]
  const button = document.querySelector("#live-write-script")
  const payload = { name: source.name, category: source.category, brief: source.brief, style: chosen[0] }
  let estimate
  try {
    estimate = await window.pianxi.estimateLiveScript(payload)
  } catch (error) {
    toastError(error, "这一次没有估出来。")
    return
  }
  const replacing = draftHasScript() ? "已经写下的讲解会被换掉。" : ""
  const ok = await askCost("用 AI 写讲解稿", `按 Doubao-Seed-2.1-turbo 在线价估算，用「${chosen[1]}」来讲。根据「${source.category}」和「${source.name}」，再按商品基本信息写成讲解，大约 ${estimate.money}。${replacing}确认后才会调用。`)
  if (!ok) return
  await holdButton(button, "正在写", async () => {
    try {
      const written = await window.pianxi.writeLiveScript(payload)
      fillDraftRows(source.dialog.querySelector("#live-draft-intro"), written.intro, false)
      fillDraftRows(source.dialog.querySelector("#live-draft-script"), written.script, true)
      const box = source.dialog.querySelector("#live-script-input")
      if (box && document.activeElement !== box) box.value = scriptText(written.script)
      mountIcons(source.dialog)
      showToast(`「${chosen[1]}」写好了，在下面。`)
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
    ? `按 Doubao-Seed-2.1-turbo 在线价估算，根据「${source.category}」和「${source.name}」，写出大家问得最多的问题该怎么回，大约 ${estimate.money}。${replacing}确认后才会调用。`
    : `按 Doubao-Seed-2.1-turbo 在线价估算，根据「${source.category}」和「${source.name}」，按这个类目里最合适的讲法写成调控，大约 ${estimate.money}。${replacing}确认后才会调用。`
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
  const ok = await askCost("设计横幅", `按出图在线价，参考富贵子那条透明横幅，用「${source.category}」的植物，把「${source.name}」做成专场横幅，大约 ${estimate.money}。${replacing}确认后才会调用。`)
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
    dialog.querySelector("#live-category-input").value = ""
    dialog.querySelector("#live-brief-input").value = ""
    showDraftVideo("", "")
    showDraftBanner([], "")
    showDraftClips([])
    dialog.querySelector("#live-draft-script").replaceChildren()
    dialog.querySelector("#live-script-input").value = ""
    dialog.querySelector("#live-draft-replies").replaceChildren()
    dialog.querySelector("#live-draft-steers").replaceChildren()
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
      rememberPhrases("", readPhraseRows(dialog.querySelector("#live-draft-replies")), readRows(dialog.querySelector("#live-draft-steers"), true))
      const data = await window.pianxi.createLive({
        name: input.value.trim(),
        category: dialog.querySelector("#live-category-input").value.trim(),
        brief: dialog.querySelector("#live-brief-input").value.trim(),
        title: input.value.trim(),
        video: draftVideo,
        banners: draftBanners,
        clips: rememberClips("", draftClips),
        intro: readRows(dialog.querySelector("#live-draft-intro"), false),
        script: scriptBlocks(dialog),
        replies: readPhraseRows(dialog.querySelector("#live-draft-replies")),
        steers: readRows(dialog.querySelector("#live-draft-steers"), true),
      })
      products = data.products
      freshId = data.opened.id
      rememberClips(data.opened.id, draftClips)
      if (data.opened) data.opened.clipList = draftClips.map((file) => ({ path: file, name: fileName(file), url: framePreview(file) }))
      showStudio(data.opened)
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

const clipVideo = /\.(mp4|mov|m4v)$/i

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
    showToast("没有放进视频。")
    return
  }
  const videos = []
  let skipped = 0
  for (const file of incoming) {
    const abs = String(file || "").trim()
    if (!abs) continue
    if (!clipVideo.test(abs)) {
      skipped += 1
      continue
    }
    if (draftClips.includes(abs) || videos.includes(abs)) continue
    videos.push(abs)
  }
  if (!videos.length) {
    showToast(skipped ? "这里只收 mp4、mov、m4v。" : "这些已经在里面了。")
    return
  }
  const room = 12 - draftClips.length
  if (room <= 0) {
    showToast("辅助画面最多 12 段。")
    return
  }
  let taken = videos.slice(0, room)
  if (window.pianxi.allowLiveMedia) {
    try {
      const allowed = await window.pianxi.allowLiveMedia(taken)
      if (Array.isArray(allowed) && allowed.length) taken = allowed.filter((file) => !draftClips.includes(file))
    } catch {}
  }
  if (!taken.length) {
    showToast("这些视频没有放进去。")
    return
  }
  showDraftClips(draftClips.concat(taken), true)
  if (videos.length > taken.length) showToast("辅助画面最多 12 段，多出来的没放进去。")
  else if (skipped) showToast("不是视频的已经跳过。")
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

document.querySelector("#live-draft-clip-add").addEventListener("click", async () => {
  if (draftClips.length >= 12) {
    showToast("辅助画面最多 12 段。")
    return
  }
  try {
    const file = await window.pianxi.chooseLiveVideo()
    if (!file) return
    await addDraftClips([file])
  } catch (error) {
    toastError(error, "素材没有选上。")
  }
})

bindClipDrop()

document.querySelector("#live-draft-reply-add").addEventListener("click", () => {
  document.querySelector("#live-draft-replies").append(phraseRow(""))
})

document.querySelector("#live-draft-steer-add").addEventListener("click", () => {
  document.querySelector("#live-draft-steers").append(fieldRow({ key: "", text: "" }, { keyLabel: "样子", textLabel: "写下点这个方向时要讲的话", long: true, kind: "steer" }))
})

document.querySelector("#live-draft-script").addEventListener("input", () => {
  const box = document.querySelector("#live-script-input")
  if (!box || document.activeElement === box) return
  box.value = scriptText(readRows(document.querySelector("#live-draft-script"), true))
})

document.querySelector("#live-write-brief").addEventListener("click", () => { writeBrief() })
document.querySelector("#live-write-script").addEventListener("click", () => { openScriptStyles() })
document.addEventListener("click", (event) => {
  const menu = document.querySelector("#live-script-styles")
  if (!menu || menu.hidden) return
  if (event.target.closest("#live-script-styles") || event.target.closest("#live-write-script")) return
  menu.hidden = true
})
document.querySelector("#live-write-replies").addEventListener("click", () => { writePhrases("replies") })
document.querySelector("#live-write-steers").addEventListener("click", () => { writePhrases("steers") })

backButton.addEventListener("click", () => showLibrary())

const lineupGo = document.querySelector("#live-lineup-go")
if (lineupGo) lineupGo.addEventListener("click", () => { confirmLineup() })

document.addEventListener("click", (event) => {
  if (!opened) return
  const liveNav = event.target.closest('.app-nav [data-page="live"]')
  const button = event.target.closest('[data-nav="back"]')
  if (!liveNav && (!button || button.disabled)) return
  event.preventDefault()
  event.stopPropagation()
  showLibrary()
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
  note.textContent = "这场直播结束了。点开讲，就按这盆盆栽自由讲。"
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
  dialog.querySelector("#live-script-clear").onclick = () => { clearLectureScript() }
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
let speechAsking = false
let speechHold = null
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

function resetReadButton() {
  const button = document.querySelector("#live-read")
  if (button) {
    setCueReadLabel(button, "开始讲解")
    button.setAttribute("aria-pressed", "false")
  }
  const replay = document.querySelector("#live-replay")
  if (replay) replay.setAttribute("aria-pressed", "false")
  const pause = document.querySelector("#live-pause")
  setCueReadLabel(pause, "暂停")
}

function cueAudio(section, url, kept) {
  const audio = document.createElement("audio")
  audio.className = kept ? "cue-sound is-kept" : "cue-sound"
  audio.controls = true
  audio.preload = "metadata"
  section.append(audio)
  audio.src = url
  audio.load()
  return audio
}

async function restoreCueSpeech() {
  if (!opened || !opened.script.length || !window.pianxi.savedLiveSpeech) return
  let parts = []
  try { parts = await window.pianxi.savedLiveSpeech() } catch { return }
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
  const button = document.querySelector("#live-replay")
  if (button) button.setAttribute("aria-pressed", "true")
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  document.querySelectorAll("#cue audio").forEach((audio) => { if (!audios.includes(audio)) audio.pause() })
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
  const token = speechToken + 1
  speechToken = token
  speechBusy = true
  speechHold = null
  if (speechFeed && speechFeed.playlist === list) speechFeed.token = token
  setCueReadLabel(document.querySelector("#live-pause"), "暂停")
  let cursor = index
  let playing = false
  let rewind = fromStart
  speechAt = index
  function settle() {
    if (speechToken !== token) return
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
    while (cursor < list.length && (!list[cursor] || list[cursor].ended)) {
      const holdingSteer = liveNow && (liveNow.steerHeld || liveNow.steering) && liveNow.steerSlot === cursor
      if (holdingSteer) break
      cursor += 1
    }
    const audio = list[cursor]
    if (!audio) {
      const feed = speechFeed
      if (feed && feed.playlist === list && feed.token === token) {
        takeReadySpeech(feed)
        if (!feed.extending) noteLectureAdvance()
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
    const section = audio.closest("section")
    if (section) {
      section.classList.add("is-reading")
      revealCue(section)
    }
    const fromTop = rewind
    rewind = true
    const ready = fromTop ? rewindAudio(audio) : Promise.resolve()
    ready.then(() => {
      if (speechToken !== token) return
      playCueAudio(audio).then(() => {
      playing = false
      if (speechToken !== token) return
      if (section) section.classList.remove("is-reading")
      const jumped = speechFeed && speechFeed.playlist === list && Number.isInteger(speechFeed.jump)
      if (jumped) {
        cursor = speechFeed.jump
        speechFeed.jump = null
      }
      cursor += 1
      speechAt = cursor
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
  document.querySelectorAll("#cue audio").forEach((item) => item.pause())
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
    if (section.dataset.quiet === "1") return []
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
      extendVoice: window.__extendVoice === true,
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
  closeSpeechFeed()
  speechHold = null
  replyBlocking = false
  speechWake = null
  speechToken += 1
  speechBusy = false
  document.querySelectorAll("#cue .cue-list audio[data-reply-hold]").forEach((audio) => delete audio.dataset.replyHold)
  const replyAudio = document.querySelector("#live-reply-audio")
  if (replyAudio) replyAudio.pause()
  document.querySelectorAll("#cue audio").forEach((audio) => audio.pause())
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
    playlist: (list || []).slice(),
    order: [],
    orderCursor: 0,
    pending: new Map(),
    waiting: [],
    extend: true,
    extendVoice: window.__extendVoice === true,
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
  closeSteerBox()
  closePictureBox()
  const box = document.querySelector("#live-reply-box")
  if (!box.hidden && !box.classList.contains("is-leaving")) return
  box.hidden = false
  box.classList.remove("is-leaving")
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeReplyBox() {
  const box = document.querySelector("#live-reply-box")
  if (box.hidden) return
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

document.querySelector("#live-reply").addEventListener("click", () => {
  const box = document.querySelector("#live-reply-box")
  if (box.hidden || box.classList.contains("is-leaving")) openReplyBox()
  else closeReplyBox()
})

document.querySelector("#live-reply-box [data-close]").addEventListener("click", () => {
  closeReplyBox()
})

document.querySelector("#live-steer").addEventListener("click", () => {
  const box = document.querySelector("#live-steer-box")
  if (box.hidden || box.classList.contains("is-leaving")) openSteerBox()
  else closeSteerBox()
})

document.querySelector("#live-steer-box [data-close]").addEventListener("click", () => {
  closeSteerBox()
})

document.querySelector("#live-picture").addEventListener("click", () => {
  const box = document.querySelector("#live-picture-box")
  if (!box) return
  if (box.hidden || box.classList.contains("is-leaving")) openPictureBox()
  else closePictureBox()
})

document.querySelector("#live-picture-box [data-close]").addEventListener("click", () => {
  closePictureBox()
})

document.querySelector("#live-picture-box").addEventListener("submit", (event) => {
  event.preventDefault()
  closePictureBox()
})

const STEER_TOPICS = ["样子", "吉祥寓意", "摆放位置", "养护省心", "果期成长", "发货情况", "尺寸大小", "价格", "富贵子盆栽", "典故"]
const STEER_ALLUSION = "接下来我给大家针对这款产品讲一个典故，大概是这样子的，我给大家讲一下。"
const STEER_BRIEFS = {
  样子: "围绕它的样子和吉祥寓意给大家去讲解。",
  吉祥寓意: "围绕它的样子和吉祥寓意给大家去讲解。",
  摆放位置: "围绕摆在家里哪里合适给大家讲。",
  养护省心: "围绕好不好养、省不省心给大家讲。",
  果期成长: "果期就按这个讲：大概一年四季都会有果，一个季度是绿果期，三个季度是红果期。",
  发货情况: "发货就按这个讲：只要能拍下来就能发货，大概 48 小时之内发货。",
  尺寸大小: "尺寸就按商品基本信息里已经写的来讲，不要另编一个尺寸。",
  价格: "价格是固定的，23.8 元，口语里可以说 23 块钱。不要改成别的价钱。",
  富贵子盆栽: "围绕富贵子盆栽的植物科属来讲。讲清楚三件事：它是什么样的一种植物；大概在什么地方生长；养护好的情况下，生长周期大概是怎样的。没有给到的精确年份和数字不要编。",
}

const STEER_TOPIC_WORDS = {
  样子: ["样子"],
  吉祥寓意: ["吉祥", "寓意"],
  摆放位置: ["摆放"],
  养护省心: ["养护"],
  果期成长: ["果期"],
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

document.querySelector("#live-steer-avoid").addEventListener("click", () => {
  const button = document.querySelector("#live-steer-avoid")
  const on = button.getAttribute("aria-pressed") === "true"
  button.setAttribute("aria-pressed", on ? "false" : "true")
  syncSteerAvoidMode()
})

document.querySelector("#live-steer-avoid-clear").addEventListener("click", async () => {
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

document.querySelector("#live-steer-box").addEventListener("click", (event) => {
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

document.querySelector("#live-steer-box").addEventListener("submit", async (event) => {
  event.preventDefault()
  const input = document.querySelector("#live-steer-input")
  const note = input ? input.value.trim() : ""
  if (steerAvoidOn()) {
    try {
      await saveSteerAvoid(note)
    } catch (error) {
      toastError(error, "这次没有躲开。")
    }
    return
  }
  if (replyPlaying || speechAsking) return
  if (!opened || note.length < 2) {
    showToast("先选一个方向，或写上要讲的话。")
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
      estimate = await window.pianxi.estimateLiveContinue({
        name: opened.name,
        category: opened.category,
        brief: opened.brief,
        inserts: opened.inserts,
        script: opened.script,
        minutes: 60,
        steer: note,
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
      "讲这段调控",
      `按输入框里的话接着讲，大约 ${estimate.money}。${bill}确认后才会调用。`,
      { cancel: "先不讲", ok: "讲这个" }
    )
  } finally {
    speechAsking = false
  }
  if (!ok) return
  submit.disabled = true
  try {
    WaitFrame.start(submit, { expect: 18 })
    await speakSteer(note)
    await WaitFrame.finish(submit)
    if (input) input.value = ""
    document.querySelectorAll("#live-steer-topics .cue-steer-topic").forEach((button) => {
      button.setAttribute("aria-pressed", "false")
    })
    closeSteerBox()
  } catch (error) {
    toastError(error, "这段没有讲出来。")
    try { await WaitFrame.finish(submit) } catch {}
  } finally {
    submit.disabled = false
  }
})

document.querySelector("#live-reply-box").addEventListener("submit", async (event) => {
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

document.querySelector("#live-clear-script").addEventListener("click", () => { clearLectureScript() })

function lectureGoing() {
  if (lectureLeft() > 0) return true
  if (speechBusy || speechHold || speechFeed) return true
  return !!document.querySelector("#cue .cue-list section.is-reading")
}

document.querySelector("#live-more").addEventListener("click", async () => {
  if (!lectureGoing()) {
    showToast("还没开始讲解。")
    return
  }
  const extra = await askMoreTime()
  if (!extra) return
  if (addLectureTime(extra)) showToast("时间加上了。")
})

function showExtendVoice(on) {
  const voice = on === true
  window.__extendVoice = voice
  if (speechFeed) speechFeed.extendVoice = voice
  const label = voice ? "续写出声" : "续写不出声"
  document.querySelectorAll("#live-hour-voice, #live-extend-voice").forEach((button) => {
    button.setAttribute("aria-pressed", voice ? "true" : "false")
    button.textContent = label
  })
}

function silenceQueuedVoice() {
  const feed = speechFeed
  if (!feed || !feed.playlist) return
  const current = feed.playlist[speechAt]
  const queued = feed.playlist.slice(speechAt + 1)
  feed.playlist.splice(speechAt + 1)
  queued.forEach((audio) => {
    if (!audio || audio === current) return
    audio.pause()
    const section = audio.closest("section")
    audio.remove()
    if (section) section.dataset.quiet = "1"
  })
  feed.waiting = []
  feed.orderCursor = feed.order.length
  feed.reading = false
  feed.synthDone = true
}

document.querySelector("#live-extend-voice").addEventListener("click", () => {
  const button = document.querySelector("#live-extend-voice")
  const on = button.getAttribute("aria-pressed") !== "true"
  showExtendVoice(on)
  if (!on) silenceQueuedVoice()
  showToast(on ? "后面续写的文案也会读出来。" : "后面只续写文案，不生成声音。")
})

document.querySelector("#live-pause").addEventListener("click", () => {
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
  if (speechAsking) return
  const kept = keptCueAudios()
  if (!kept.length) {
    showToast("还没有现成的讲解声音。")
    return
  }
  speechHold = null
  playKeptSpeech(kept)
})

function customDuration() {
  const hourInput = document.querySelector("#live-hour-h")
  const minuteInput = document.querySelector("#live-hour-m")
  let hours = Math.floor(Number(hourInput.value))
  let minutes = Math.floor(Number(minuteInput.value))
  if (!Number.isFinite(hours) || hours < 0) hours = 0
  if (!Number.isFinite(minutes) || minutes < 0) minutes = 0
  hours += Math.floor(minutes / 60)
  minutes %= 60
  if (hours > 12) return -1
  return (hours * 60 + minutes) * 60 * 1000
}

function lineupClockHeld() {
  return document.body.classList.contains("is-studio") && liveLineup.length > 1 && lectureEndsAt > Date.now()
}

function askHours() {
  if (!window.__allowClockRestart && lineupClockHeld()) {
    return Promise.resolve({
      duration: lectureLeft(),
      extend: speechFeed ? speechFeed.extend !== false : true,
      voice: speechFeed ? speechFeed.extendVoice === true : window.__extendVoice === true,
    })
  }
  const dialog = document.querySelector("#live-hours")
  const hourInput = dialog.querySelector("#live-hour-h")
  const minuteInput = dialog.querySelector("#live-hour-m")
  const extendButton = dialog.querySelector("#live-hour-extend")
  const voiceButton = dialog.querySelector("#live-hour-voice")
  hourInput.value = ""
  minuteInput.value = ""
  extendButton.setAttribute("aria-pressed", "true")
  showExtendVoice(window.__extendVoice === true)
  openDialog(dialog)
  return new Promise((resolve) => {
    const form = dialog.querySelector("form")
    const cancel = dialog.querySelector("[data-cancel]")
    const picks = [...dialog.querySelectorAll("[data-hours]")]
    picks.forEach((button) => button.setAttribute("aria-pressed", "false"))
    let settled = false
    function picked(duration) {
      return {
        duration,
        extend: extendButton.getAttribute("aria-pressed") === "true",
        voice: voiceButton.getAttribute("aria-pressed") === "true",
      }
    }
    async function finish(value) {
      if (settled) return
      settled = true
      picks.forEach((button) => button.removeEventListener("click", onPick))
      hourInput.removeEventListener("input", onCustom)
      minuteInput.removeEventListener("input", onCustom)
      extendButton.removeEventListener("click", onExtend)
      if (voiceButton) voiceButton.removeEventListener("click", onVoice)
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onExtend() {
      const on = extendButton.getAttribute("aria-pressed") === "true"
      extendButton.setAttribute("aria-pressed", on ? "false" : "true")
    }
    function onVoice() {
      showExtendVoice(voiceButton.getAttribute("aria-pressed") !== "true")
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
      const duration = selected ? Number(selected.dataset.hours) * 60 * 60 * 1000 : customDuration()
      if (duration < 0) {
        showToast("最长 12 小时。")
        return
      }
      if (!duration) {
        showToast("先选一个时间。")
        return
      }
      showExtendVoice(voiceButton ? voiceButton.getAttribute("aria-pressed") === "true" : false)
      finish(picked(duration))
    }
    function onCancel() { finish(null) }
    function onBackdrop(event) { if (event.target === dialog) onCancel() }
    function onKey(event) { if (event.key === "Escape") onCancel() }
    picks.forEach((button) => button.addEventListener("click", onPick))
    hourInput.addEventListener("input", onCustom)
    minuteInput.addEventListener("input", onCustom)
    extendButton.addEventListener("click", onExtend)
    if (voiceButton) voiceButton.addEventListener("click", onVoice)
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
  if (speechFeed && speechFeed.extendVoice == null) speechFeed.extendVoice = window.__extendVoice === true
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

function cueStillBelow() {
  const reading = document.querySelector("#cue .cue-list section.is-reading")
  const current = reading ? Number(reading.dataset.index) : playedScriptIndex()
  return [...document.querySelectorAll("#cue .cue-list section")].some((section) => {
    const index = Number(section.dataset.index)
    if (!Number.isFinite(current) || index <= current) return false
    const audio = section.querySelector("audio")
    if (section.dataset.quiet === "1") return false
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
  if (feed.extendVoice !== true) {
    if (cueStillBelow()) return
    feed.extend = true
    continueLecture()
    return
  }
  const here = playedScriptIndex()
  const pending = unsaidBlocks(here == null ? -1 : here)
  const known = new Set(feed.order)
  pending.forEach((block) => {
    if (known.has(block.index)) return
    known.add(block.index)
    feed.waiting.push(block)
    feed.order.push(block.index)
  })
  if (feed.waiting.length || feed.orderCursor < feed.order.length) {
    speakWaiting()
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
  const feed = speechFeed
  if (!feed || !part || part.token !== feed.token) return
  const steered = feed.steerExpect && feed.steerExpect.has(part.index)
  if (feed.extendVoice !== true && !steered) return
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
  const feed = speechFeed
  if (feed && feed.reading && feed.synthDone && !feed.steerHeld && !feed.extending && !feed.steering) feed.reading = false
  if (!feed || feed.steerHeld || feed.reading || feed.extending) return
  if (feed.extendVoice !== true) {
    feed.waiting = []
    feed.orderCursor = feed.order.length
    feed.reading = false
    feed.synthDone = true
    return
  }
  if (!feed.waiting.length || feed.orderCursor >= feed.order.length) {
    feed.waiting = []
    feed.orderCursor = feed.order.length
    continueLecture()
    return
  }
  const blocks = feed.waiting.slice()
  feed.reading = true
  feed.synthDone = false
  try {
    await window.pianxi.readLiveMore({ token: feed.token, blocks })
  } catch (error) {
    if (speechFeed === feed && speechToken === feed.token) {
      feed.waiting = []
      feed.orderCursor = feed.order.length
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
    return Number.isFinite(at) && at < index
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

function openSteerBox() {
  closeReplyBox()
  closePictureBox()
  const box = document.querySelector("#live-steer-box")
  if (!box.hidden && !box.classList.contains("is-leaving")) return
  box.hidden = false
  box.classList.remove("is-leaving")
  const input = box.querySelector("#live-steer-input")
  if (input) input.focus()
  if (motionReduced()) return
  box.classList.remove("is-in")
  void box.offsetWidth
  box.classList.add("is-in")
}

function closeSteerBox() {
  const box = document.querySelector("#live-steer-box")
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
  feed.steerSlot = null
  feed.steerExpect = null
  wakeSpeech()
}

function commitSteerPlayback(feed, indices, audios) {
  let place = Number.isInteger(feed.steerSlot) ? feed.steerSlot : feed.playlist.length
  if (speechBusy) place = Math.max(place, Math.min(speechAt + 1, feed.playlist.length))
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

async function speakSteer(note) {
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
    try {
      await window.pianxi.readLiveMore({ token: live.token, blocks: added })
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
  const feed = speechFeed
  if (!feed || feed.extending || feed.steering || feed.capped) return
  if (feed.extend === false && feed.misses >= 3) return
  if (lectureEndsAt && lectureEndsAt - Date.now() < 20000) return
  if (feed.extendVoice == null) feed.extendVoice = window.__extendVoice === true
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
    if (feed.extendVoice === true) {
      feed.order.push(...added.map((block) => block.index))
      feed.waiting.push(...added)
      feed.synthDone = false
    } else {
      added.forEach((block) => {
        const section = cueSection(block.index)
        if (section) section.dataset.quiet = "1"
      })
      feed.synthDone = true
    }
    try {
      const saved = await window.pianxi.saveLive(opened.id, { script: opened.script })
      products = saved.products
    } catch (error) {
      toastError(error, "续写还在这场里，没有记下。")
    }
    if (speechFeed !== feed) return
    feed.token = speechToken
    if (feed.extendVoice === true) await window.pianxi.readLiveMore({ token: feed.token, blocks: added })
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

document.querySelector("#live-read").addEventListener("click", async () => {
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
    if (!picked || !picked.duration) return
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
      const follow = picked.extend ? "后面时间没到，就接着按这盆自由讲。" : "这一次先讲开场。"
      const ok = await askCost("按这盆自由开讲", `上一场的讲解已经结束。按「${opened.name}」这盆盆栽自由写开场，大约 ${estimate.money}。${follow}确认后才会写，写完就开讲。`, { cancel: "先不讲", ok: "开讲" })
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
    startLectureClock(picked.duration)
    document.querySelector("#live-read").setAttribute("aria-pressed", "true")
    if (speechFeed) {
      speechFeed.extend = picked.extend
      speechFeed.extendVoice = picked.voice === true
    }
    resumeSpeech()
    return
  }
  closeSpeechFeed()
  const audible = blocks.filter((block) => {
    const section = cueSection(block.index)
    const audio = section && section.querySelector("audio")
    return audio && (audio.currentSrc || audio.src)
  })
  const missing = blocks.filter((block) => {
    if (audible.includes(block)) return false
    const section = cueSection(block.index)
    return !(section && section.dataset.quiet === "1")
  })
  const feed = {
    token: 0,
    playlist: audible.map((block) => cueSection(block.index).querySelector("audio")),
    order: blocks.map((block) => block.index),
    orderCursor: 0,
    pending: new Map(),
    waiting: missing.map((block) => ({ index: block.index, text: block.text })),
    extend: picked.extend,
    extendVoice: picked.voice === true,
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
  startLectureClock(picked.duration)
  document.querySelector("#live-read").setAttribute("aria-pressed", "true")
  if (freeStart) document.querySelectorAll("#cue .cue-sound").forEach((node) => node.remove())
  document.querySelectorAll("#cue section.is-reading").forEach((section) => section.classList.remove("is-reading"))
  runSpeech(feed.playlist, 0, true)
  feed.off = window.pianxi.onLiveSpeech(acceptSpeech)
  if (!missing.length) return
  try {
    const read = freeStart ? window.pianxi.readLiveScript : window.pianxi.readLiveMore
    await read({ token: feed.token, blocks: missing })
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
