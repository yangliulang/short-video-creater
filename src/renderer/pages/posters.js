const nameField = document.querySelector("#poster-name")
const briefField = document.querySelector("#poster-brief")
const sourcesNode = document.querySelector("#poster-sources")
const mainsNode = document.querySelector("#poster-mains")
const detailsNode = document.querySelector("#poster-details")
mainsNode.dataset.group = "mains"
detailsNode.dataset.group = "details"
const filmNode = document.querySelector("#poster-film")
const hintNode = document.querySelector("#poster-hint")
const statusNode = document.querySelector("#poster-status")
const meterNode = document.querySelector("#poster-meter")
const meterTrack = document.querySelector(".poster-meter-track")
const meterFill = document.querySelector(".poster-meter-fill")
const meterPercent = document.querySelector(".poster-meter-percent")
const uploadButton = document.querySelector("#poster-upload")
const dataButton = document.querySelector("#poster-data")
const filesNode = document.querySelector("#poster-files")
const goButton = document.querySelector("#poster-go")
const versionWrap = document.querySelector("#poster-version-wrap")
const versionToggle = document.querySelector("#poster-version-toggle")
const versionCurrent = document.querySelector("#poster-version-current")
const versionMenu = document.querySelector("#poster-version-menu")
const saveNode = document.querySelector("#poster-save")
const saveCopy = document.querySelector("#poster-save-copy")
const saveButton = document.querySelector("#poster-save-go")
const openPackButton = document.querySelector("#poster-save-open")
const shopOpenButton = document.querySelector("#poster-shop-open")
const scriptGoButton = document.querySelector("#poster-script-go")
const shopLayer = document.querySelector("#poster-shop")
const shopPhone = document.querySelector(".poster-shop-phone")
const shopScreen = document.querySelector("#poster-shop-screen")
const confirmLayer = document.querySelector("#poster-confirm")
const confirmCopy = document.querySelector("#poster-confirm-copy")
const qualityBox = document.querySelector("#poster-quality")
const qualityChoices = document.querySelector("#poster-quality-choices")
const dropLayer = document.querySelector("#poster-drop")
const rewriteLayer = document.querySelector("#poster-rewrite")
const rewriteTitle = document.querySelector("#poster-rewrite-title")
const rewriteCopy = document.querySelector("#poster-rewrite-copy")
const rewriteNote = document.querySelector("#poster-rewrite-note")
const viewLayer = document.querySelector("#poster-view")
const viewSheet = document.querySelector(".poster-view-sheet")
const viewImage = document.querySelector("#poster-view-image")
const viewCaption = document.querySelector("#poster-view-caption")
const viewPrev = document.querySelector("#poster-view-prev")
const viewNext = document.querySelector("#poster-view-next")

let board = null
let firstPaint = true
let known = new Set()
let busy = false
let confirmQuality = "2K"
let confirmTrade = ""
let confirmLook = ""

const STYLE_FALLBACK = [
  {
    id: "plant",
    label: "绿植花卉",
    noun: "盆",
    styles: [
      { id: "lush", label: "枝繁叶茂", line: "叶子更密更蓬松，长势饱满，盆面干净，光线提亮。" },
      { id: "fresh", label: "清新窗边", line: "窗边自然光，叶子健康舒展，不刻意堆密，盆面干净。" },
      { id: "wood", label: "森系原木", line: "原木桌面，一点苔藓或枯枝，光线柔，叶子健康但不刻意堆密。" },
      { id: "white", label: "极简白棚", line: "纯白或浅灰棚拍，植株完整，阴影很轻，不改品种。" },
      { id: "yard", label: "庭院日光", line: "庭院或阳台的白天光，砖石或木地板，植株仍是主角。" },
      { id: "lamp", label: "暖灯夜色", line: "室内暖灯，背景略暗，叶子清楚，像晚上摆在家里。" },
    ],
  },
]

function posterQuality(value) {
  return value === "1K" || value === "1.5K" || value === "2K" ? value : "2K"
}

function posterUnits(value) {
  const n = Math.round(Number(value) || 0)
  if (n < 1) return 1
  return Math.min(n, 12)
}

function selectedQuality() {
  return posterQuality(confirmQuality || (board && board.quality) || "2K")
}

function selectedUnits() {
  const field = document.querySelector("#poster-units")
  const raw = field ? String(field.value || "").trim() : ""
  if (!raw) return 1
  return posterUnits(raw)
}

function paintQualityChoices() {
  if (!qualityChoices) return
  const chosen = selectedQuality()
  for (const button of qualityChoices.querySelectorAll("button[data-quality]")) {
    button.classList.toggle("is-chosen", button.dataset.quality === chosen)
  }
}

function styleCatalog() {
  const catalog = board && Array.isArray(board.styleCatalog) && board.styleCatalog.length
    ? board.styleCatalog
    : STYLE_FALLBACK
  return catalog
}

function noteValue(id, limit) {
  const field = document.querySelector(id)
  return field ? String(field.value || "").trim().slice(0, limit) : ""
}

function styleSelection() {
  const catalog = styleCatalog()
  const manualTrade = confirmTrade === "custom"
  const manualLook = confirmLook === "custom"
  const trade = manualTrade ? null : (catalog.find((item) => item.id === confirmTrade) || null)
  const styles = (trade && trade.styles) || []
  const look = manualLook ? null : (styles.find((item) => item.id === confirmLook) || null)
  const tradeNote = manualTrade ? noteValue("#poster-trade-note", 40) : ""
  const lookNote = manualLook ? noteValue("#poster-look-note", 80) : ""
  let tradeLabel = trade ? trade.label : tradeNote
  let lookLabel = look ? look.label : lookNote
  if (manualTrade && !tradeLabel) tradeLabel = "还没写类型"
  if (manualLook && !lookLabel) lookLabel = "还没写风格"
  if (!manualTrade && !manualLook && !tradeLabel && !lookLabel) {
    tradeLabel = "商品"
    lookLabel = "按产品本身"
  } else if (!manualLook && trade && !lookLabel) {
    lookLabel = styles[0] ? styles[0].label : "按产品本身"
  } else if (!manualTrade && !manualLook) {
    if (!tradeLabel) tradeLabel = "商品"
    if (!lookLabel) lookLabel = "枝繁叶茂"
  }
  const plant = manualTrade ? false : (trade ? trade.id === "plant" : !manualLook)
  const plantLush = Boolean(plant && !manualLook && ((look && look.id === "lush") || (!look && !lookNote && !tradeNote) || (trade && !look && !lookNote && styles[0] && styles[0].id === "lush")))
  return {
    trade,
    look,
    tradeNote,
    lookNote,
    name: `${tradeLabel} · ${lookLabel}`,
    plant,
    plantLush,
    manualTrade,
    manualLook,
  }
}

function styleChoice(key, id, label, current) {
  const button = document.createElement("button")
  button.type = "button"
  button.dataset[key] = id
  button.textContent = label
  button.classList.toggle("is-chosen", id === current)
  return button
}

function paintStyleChoices() {
  const trades = document.querySelector("#poster-trade-choices")
  const looks = document.querySelector("#poster-look-choices")
  const line = document.querySelector("#poster-style-line")
  const tradeNote = document.querySelector("#poster-trade-note")
  const lookNote = document.querySelector("#poster-look-note")
  if (!trades || !looks) return
  const catalog = styleCatalog()
  const manualTrade = confirmTrade === "custom"
  const manualLook = confirmLook === "custom"
  if (confirmTrade && !manualTrade && !catalog.some((item) => item.id === confirmTrade)) confirmTrade = ""
  const trade = manualTrade ? null : (catalog.find((item) => item.id === confirmTrade) || null)
  const styles = (trade && trade.styles) || []
  if (manualTrade) confirmLook = "custom"
  else if (confirmLook && !manualLook && !styles.some((item) => item.id === confirmLook)) confirmLook = ""
  trades.replaceChildren(
    ...catalog.map((item) => styleChoice("trade", item.id, item.label, confirmTrade)),
    styleChoice("trade", "custom", "手动输入", confirmTrade),
  )
  looks.hidden = !trade && !manualTrade
  if (trade) {
    looks.replaceChildren(
      ...styles.map((item) => styleChoice("look", item.id, item.label, confirmLook)),
      styleChoice("look", "custom", "手动输入", confirmLook),
    )
  } else if (manualTrade) {
    looks.replaceChildren(styleChoice("look", "custom", "手动输入", "custom"))
  } else looks.replaceChildren()
  if (tradeNote) tradeNote.hidden = !manualTrade
  if (lookNote) lookNote.hidden = confirmLook !== "custom"
  const pickedLook = styles.find((item) => item.id === confirmLook)
  if (line) {
    if (manualTrade || confirmLook === "custom") line.textContent = "手填的类型和风格会写进提示词，交给模型按你写的来生成。"
    else if (pickedLook) line.textContent = pickedLook.line || ""
    else if (!trade) line.textContent = "先选一个产品类型。要自己写，点「手动输入」。"
    else line.textContent = ""
  }
}

let saveTimer = 0
let videoTimer = 0
let dropPath = ""
let dropKind = "image"
let rewriteTarget = null
let slotRewrite = false
let videoState = null
let saving = false
let meterForVideo = false
let meterToken = 0
let viewGroup = ""
let viewKey = ""
let viewToken = 0
let shopToken = 0
let shopIndex = 0
let subCatalog = null
let subLook = "spoken"
let subDraft = null
let burningFilm = false
const subtitlePunctuation = /[，。！？、；：,.!?;:“”"''「」『』（）()[\]…—\-·~～]/g

function showStatus(message, failed) {
  statusNode.hidden = !message
  statusNode.textContent = message || ""
  statusNode.classList.toggle("is-error", Boolean(failed))
}

function showMeter(ratio) {
  const percent = Math.max(0, Math.min(100, Math.round(Number(ratio) * 100)))
  meterToken += 1
  const wasHidden = meterNode.hidden
  meterNode.classList.remove("is-leaving")
  meterNode.hidden = false
  meterFill.style.width = `${percent}%`
  meterTrack.setAttribute("aria-valuenow", String(percent))
  meterPercent.textContent = `${percent}%`
  if (wasHidden) {
    meterNode.classList.add("is-entering")
    meterNode.addEventListener("animationend", (event) => {
      if (event.target === meterNode) meterNode.classList.remove("is-entering")
    }, { once: true })
  }
}

function hideMeter() {
  if (meterNode.hidden || meterNode.classList.contains("is-leaving")) return
  const token = ++meterToken
  meterNode.classList.remove("is-entering")
  const close = () => {
    if (token !== meterToken || !meterNode.classList.contains("is-leaving")) return
    meterNode.hidden = true
    meterNode.classList.remove("is-leaving")
    meterFill.style.width = "0%"
    meterTrack.setAttribute("aria-valuenow", "0")
    meterPercent.textContent = "0%"
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    meterNode.classList.add("is-leaving")
    close()
    return
  }
  meterNode.classList.add("is-leaving")
  meterNode.addEventListener("animationend", (event) => {
    if (event.target === meterNode) close()
  }, { once: true })
  window.setTimeout(close, 400)
}

function empty(node, icon, text) {
  node.replaceChildren()
  const box = document.createElement("div")
  box.className = "list-empty"
  const mark = document.createElement("span")
  mark.className = "list-empty-mark"
  mark.dataset.icon = icon
  const copy = document.createElement("p")
  copy.textContent = text
  box.append(mark, copy)
  node.append(box)
  if (typeof mountIcons === "function") mountIcons(box)
}

function slotEditKey(group, id) {
  return `${group === "details" ? "details" : "mains"}:${String(id || "").trim()}`
}

function slotEdits(group, id) {
  const list = board && board.edits && board.edits[slotEditKey(group, id)]
  return Array.isArray(list) ? list : []
}

function attachRewriteButton(figure, item, group) {
  if (group !== "mains" && group !== "details") return
  let media = figure.querySelector(".poster-card-media")
  if (!media) {
    const image = figure.querySelector("img")
    if (!image) return
    media = document.createElement("div")
    media.className = "poster-card-media"
    image.replaceWith(media)
    media.append(image)
  }
  let actions = media.querySelector(".poster-card-actions")
  if (!actions) {
    actions = document.createElement("div")
    actions.className = "poster-card-actions"
    media.append(actions)
  }
  let button = actions.querySelector(".poster-card-ai")
  if (!button) {
    button = document.createElement("button")
    button.type = "button"
    button.className = "poster-card-ai"
    button.dataset.icon = "spark"
    const label = document.createElement("span")
    label.className = "wait-label"
    label.textContent = "AI生成"
    button.append(label)
    actions.append(button)
    if (typeof mountIcons === "function") mountIcons(button)
  }
  button.onclick = (event) => {
    event.preventDefault()
    event.stopPropagation()
    openRewrite(group, item.id || item.path, item.title || "产品图", item.url || "")
  }
  button.disabled = busy

  const edits = slotEdits(group, item.id || item.path)
  let history = actions.querySelector(".poster-card-history")
  if (edits.length) {
    if (!history) {
      history = document.createElement("button")
      history.type = "button"
      history.className = "poster-card-history"
      history.dataset.icon = "save"
      history.textContent = "改动记录"
      actions.append(history)
      if (typeof mountIcons === "function") mountIcons(history)
    }
    history.hidden = false
    history.disabled = busy
    history.onclick = (event) => {
      event.preventDefault()
      event.stopPropagation()
      openEditHistory(group, item.id || item.path, item.title || "产品图")
    }
  } else if (history) {
    history.hidden = true
  }

  let remove = actions.querySelector(".poster-card-drop")
  if (!remove) {
    remove = document.createElement("button")
    remove.type = "button"
    remove.className = "poster-card-drop"
    remove.dataset.icon = "close"
    remove.textContent = "删除"
    actions.append(remove)
    if (typeof mountIcons === "function") mountIcons(remove)
  }
  remove.disabled = busy
  remove.onclick = (event) => {
    event.preventDefault()
    event.stopPropagation()
    askDropSlot(group, item)
  }
}

function card(item, enter, group) {
  const figure = document.createElement("figure")
  figure.className = enter ? "poster-card is-entering" : "poster-card"
  figure.dataset.slot = item.id || item.path
  figure.dataset.group = group || ""
  const media = document.createElement("div")
  media.className = "poster-card-media"
  const image = document.createElement("img")
  image.src = item.url
  image.alt = item.title || "产品图"
  image.addEventListener("click", () => openPosterView(figure.dataset.group, figure.dataset.slot))
  media.append(image)
  const caption = document.createElement("span")
  caption.textContent = item.title || "产品图"
  figure.append(media, caption)
  attachRewriteButton(figure, item, group)
  if (enter) figure.addEventListener("animationend", () => figure.classList.remove("is-entering"), { once: true })
  return figure
}

function flash(figure) {
  figure.classList.remove("is-fresh")
  void figure.offsetWidth
  figure.classList.add("is-fresh")
  figure.addEventListener("animationend", () => figure.classList.remove("is-fresh"), { once: true })
}

function paintSources() {
  sourcesNode.replaceChildren()
  const count = (board.sources || []).length
  if (!count) {
    empty(sourcesNode, "image", "还没有产品图。点这里上传，或直接粘贴。")
    const box = sourcesNode.querySelector(".list-empty")
    if (box) {
      box.setAttribute("role", "button")
      box.tabIndex = 0
    }
  }
  for (const item of board.sources || []) {
    const shot = document.createElement("div")
    shot.className = "poster-shot"
    const image = document.createElement("img")
    image.src = item.url
    image.alt = "产品图"
    image.addEventListener("click", () => openPosterView("sources", item.path))
    const remove = document.createElement("button")
    remove.type = "button"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "删掉这张产品图")
    remove.addEventListener("click", () => askDrop(item.path))
    shot.append(image, remove)
    sourcesNode.append(shot)
  }
  if (typeof mountIcons === "function") mountIcons(sourcesNode)
  hintNode.textContent = count
    ? `已有 ${count} 张产品图。生成时会轮流用上这些图，每张按自己的角度和场景来设计。`
    : "没有产品图时，按产品名称来生成。"
}

function paintGroup(node, items, icon, text) {
  if (!items.length) {
    if (!node.querySelector(".list-empty")) empty(node, icon, text)
    return
  }
  if (node.querySelector(".list-empty")) node.replaceChildren()
  const existing = new Map([...node.querySelectorAll("[data-slot]:not([data-slot='__add__'])")].map((el) => [el.dataset.slot, el]))
  let landed = null
  for (const item of items) {
    const key = item.id || item.path
    let figure = existing.get(key)
    if (figure) {
      existing.delete(key)
      const image = figure.querySelector("img")
      if (image && image.getAttribute("src") !== item.url) {
        image.src = item.url
        image.alt = item.title || "产品图"
        if (!firstPaint) {
          flash(figure)
          landed = figure
        }
      }
      const caption = figure.querySelector(":scope > span")
      if (caption) caption.textContent = item.title || "产品图"
      attachRewriteButton(figure, item, node.dataset.group)
    } else {
      const enter = !firstPaint && !known.has(item.path)
      figure = card(item, enter, node.dataset.group)
      if (enter) landed = figure
    }
    known.add(item.path)
    node.append(figure)
  }
  for (const leftover of existing.values()) leftover.remove()
  if (landed) {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    landed.scrollIntoView({ block: "nearest", behavior: motion ? "auto" : "smooth" })
  }
}

function detailAddRefs() {
  const mains = (board && board.mains) || []
  const sources = (board && board.sources) || []
  return { mains, sources, ok: mains.length > 0 || sources.length > 0 }
}

function paintDetailAdd() {
  const old = detailsNode.querySelector('[data-slot="__add__"]')
  if (old) old.remove()
  const refs = detailAddRefs()
  if (!refs.ok) return
  if (!(board.details || []).length) {
    // 还没有详情时，加号卡也放出来，方便直接补第一张加页。
    if (detailsNode.querySelector(".list-empty")) detailsNode.replaceChildren()
  }
  const figure = document.createElement("figure")
  figure.className = "poster-card poster-card-add"
  figure.dataset.slot = "__add__"
  figure.dataset.group = "details"
  if (!firstPaint) figure.classList.add("is-entering")
  const media = document.createElement("div")
  media.className = "poster-card-media poster-card-add-media"
  const button = document.createElement("button")
  button.type = "button"
  button.className = "poster-card-add-go"
  button.dataset.icon = "plus"
  button.setAttribute("aria-label", "加一张详情图")
  button.disabled = busy
  button.addEventListener("click", () => openAddDetail())
  media.append(button)
  const caption = document.createElement("span")
  caption.textContent = "加一张"
  figure.append(media, caption)
  detailsNode.append(figure)
  if (typeof mountIcons === "function") mountIcons(figure)
  requestAnimationFrame(() => figure.classList.remove("is-entering"))
}

function paintDetails() {
  const items = board.details || []
  const refs = detailAddRefs()
  const add = detailsNode.querySelector('[data-slot="__add__"]')
  if (add) add.remove()
  if (!items.length && !refs.ok) {
    empty(detailsNode, "image", "还没有详情图。生成之后，这里放 12 张竖版详情，含卖点、角度、细节、尺寸、场景、用法、配件、参数，以及细节、结构和多场景摆放合集。")
    return
  }
  if (!items.length) detailsNode.replaceChildren()
  else {
    paintGroup(
      detailsNode,
      items,
      "image",
      "还没有详情图。生成之后，这里放 12 张竖版详情，含卖点、角度、细节、尺寸、场景、用法、配件、参数，以及细节、结构和多场景摆放合集。",
    )
  }
  paintDetailAdd()
}

function filmPlayFrame(src) {
  const frame = document.createElement("div")
  frame.className = "poster-play-frame"
  const media = document.createElement("video")
  media.src = src
  media.playsInline = true
  media.preload = "metadata"
  media.addEventListener("loadedmetadata", () => {
    if (media.duration) media.currentTime = Math.min(0.15, media.duration / 2)
  })
  const play = document.createElement("button")
  play.type = "button"
  play.className = "poster-play"
  play.dataset.icon = "play"
  play.setAttribute("aria-label", "播放视频")
  play.addEventListener("click", () => { media.play().catch(() => {}) })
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
  if (typeof mountIcons === "function") mountIcons(frame)
  return frame
}

function rememberSubDraft() {
  const fields = filmNode.querySelectorAll(".poster-sub-lines textarea")
  if (!fields.length) return
  subDraft = {
    lines: [...fields].map((field) => field.value),
    look: subLook,
  }
}

function currentSubLines(video) {
  if (subDraft && Array.isArray(subDraft.lines) && subDraft.lines.length) return subDraft.lines
  if (video && Array.isArray(video.lines) && video.lines.length) return video.lines
  const speech = String(board && board.speech || "").trim()
  return speech ? [speech] : []
}

let subCatalogLoading = null
async function ensureSubCatalog() {
  if (subCatalog) return subCatalog
  if (subCatalogLoading) return subCatalogLoading
  subCatalogLoading = window.pianxi.subtitlePresets()
    .then((pack) => { subCatalog = pack || { looks: [], colors: [] }; return subCatalog })
    .catch(() => { subCatalog = { looks: [], colors: [] }; return subCatalog })
    .finally(() => { subCatalogLoading = null })
  return subCatalogLoading
}

function paintFilmSubs(video) {
  const panel = document.createElement("div")
  panel.className = "poster-sub"
  if (!firstPaint) panel.classList.add("is-entering")
  const head = document.createElement("div")
  head.className = "poster-sub-head"
  const title = document.createElement("strong")
  title.textContent = video && video.status === "subtitling" ? "正在合成字幕" : "合成字幕"
  const note = document.createElement("p")
  note.className = "poster-sub-note"
  note.textContent = video && video.status === "subtitling"
    ? (video.label || "正在把字幕印到片子上。")
    : "校对下面的字，选一套字幕样子，确认后才会合成。合成完的成片会直接显示在左边。"
  head.append(title, note)

  const linesBox = document.createElement("div")
  linesBox.className = "poster-sub-lines"
  const lines = currentSubLines(video)
  if (!lines.length) {
    const vacant = document.createElement("div")
    vacant.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "pencil"
    const copy = document.createElement("p")
    copy.textContent = "还没有要印的字幕。"
    vacant.append(mark, copy)
    linesBox.append(vacant)
  } else {
    lines.forEach((line, index) => {
      const label = document.createElement("label")
      const caption = document.createElement("span")
      caption.textContent = `第 ${index + 1} 句`
      const field = document.createElement("textarea")
      field.rows = 2
      field.value = line
      field.disabled = burningFilm || (video && video.status === "subtitling")
      field.addEventListener("input", rememberSubDraft)
      label.append(caption, field)
      linesBox.append(label)
    })
  }

  const looks = document.createElement("div")
  looks.className = "poster-sub-looks"
  const catalogLooks = (subCatalog && subCatalog.looks) || []
  if (!catalogLooks.length) {
    const tip = document.createElement("p")
    tip.className = "poster-sub-note"
    tip.textContent = "字幕样子还没加载出来。"
    looks.append(tip)
  } else {
    if (!catalogLooks.some((item) => item.id === subLook)) subLook = catalogLooks[0].id
    catalogLooks.forEach((look) => {
      const chip = document.createElement("button")
      chip.type = "button"
      chip.className = "poster-sub-look"
      chip.classList.toggle("is-chosen", look.id === subLook)
      chip.textContent = look.name || look.id
      chip.disabled = burningFilm || (video && video.status === "subtitling")
      chip.addEventListener("click", () => {
        subLook = look.id
        rememberSubDraft()
        paintFilm(videoState)
      })
      looks.append(chip)
    })
  }

  const actions = document.createElement("div")
  actions.className = "poster-sub-actions"
  const strip = document.createElement("button")
  strip.type = "button"
  strip.className = "ghost"
  strip.textContent = "去掉标点"
  strip.disabled = burningFilm || !lines.length || (video && video.status === "subtitling")
  strip.addEventListener("click", () => {
    for (const field of filmNode.querySelectorAll(".poster-sub-lines textarea")) {
      field.value = field.value.replace(subtitlePunctuation, "").replace(/[ \t]{2,}/g, " ").trim()
    }
    rememberSubDraft()
  })
  const burn = document.createElement("button")
  burn.type = "button"
  burn.dataset.icon = "spark"
  burn.textContent = burningFilm || (video && video.status === "subtitling") ? "正在合成" : "确认合成"
  burn.disabled = burningFilm || !lines.length || (video && video.status === "subtitling")
  burn.addEventListener("click", () => burnPosterSubs())
  actions.append(strip, burn)

  const meter = document.createElement("div")
  meter.className = "poster-sub-meter"
  meter.hidden = !(burningFilm || (video && video.status === "subtitling"))
  const track = document.createElement("div")
  track.className = "poster-sub-meter-track"
  const fill = document.createElement("span")
  fill.className = "poster-sub-meter-fill"
  fill.style.width = burningFilm ? "8%" : "42%"
  track.append(fill)
  meter.append(track)

  panel.append(head, linesBox, looks, actions, meter)
  if (typeof mountIcons === "function") mountIcons(panel)
  requestAnimationFrame(() => panel.classList.remove("is-entering"))
  return panel
}

async function burnPosterSubs() {
  if (burningFilm || !videoState || !videoState.id) return
  rememberSubDraft()
  const lines = [...filmNode.querySelectorAll(".poster-sub-lines textarea")]
    .map((field) => field.value.trim())
    .filter(Boolean)
  if (!lines.length) {
    showStatus("先留下要印上去的字。", true)
    return
  }
  const id = videoState.id
  burningFilm = true
  paintFilm(videoState)
  showStatus("正在合成字幕。", false)
  const stop = window.pianxi.onSubtitleProgress((status) => {
    if (!status || status.id !== id) return
    const fill = filmNode.querySelector(".poster-sub-meter-fill")
    const meter = filmNode.querySelector(".poster-sub-meter")
    if (meter) meter.hidden = false
    if (fill) fill.style.width = `${Math.max(4, Math.min(96, Math.round(Number(status.ratio || 0) * 100)))}%`
    if (status.label) showStatus(status.label, false)
  })
  try {
    await window.pianxi.burnSubtitles(id, { lines, look: subLook })
    subDraft = null
    videoState = await window.pianxi.posterVideo()
    paintFilm(videoState)
    showStatus("字幕已经印上。", false)
  } catch (error) {
    showStatus(error && error.message ? error.message : "字幕没有印上。可以再试一次。", true)
    try { videoState = await window.pianxi.posterVideo() } catch { /* 留下这一屏 */ }
    paintFilm(videoState)
  } finally {
    stop()
    burningFilm = false
    paintFilm(videoState)
  }
}

function paintFilm(video) {
  if (!board.speech) {
    empty(filmNode, "film", "还没有口播。点 AI 生成之后，这里会有一段大约 15 秒的口播稿，以及这条视频的进度。")
    return
  }
  if (filmNode.querySelector(".poster-sub-lines textarea:focus") && !burningFilm) {
    rememberSubDraft()
  }
  filmNode.replaceChildren()
  filmNode.classList.toggle("has-subs", Boolean(video && (video.status === "review" || video.status === "subtitling" || (video.plainUrl && !video.videoUrl))))
  const speech = document.createElement("p")
  speech.className = "poster-speech"
  speech.textContent = board.speech
  const player = document.createElement("div")
  player.className = "poster-player"
  const playUrl = (video && video.videoUrl) || (video && video.plainUrl) || ""
  if (playUrl) {
    player.append(filmPlayFrame(playUrl))
    if (video && video.videoUrl) {
      const tag = document.createElement("p")
      tag.className = "poster-player-tag"
      tag.textContent = "已合成字幕"
      player.append(tag)
    } else if (video && video.status === "review") {
      const tag = document.createElement("p")
      tag.className = "poster-player-tag"
      tag.textContent = "原片 · 待合成字幕"
      player.append(tag)
    }
  } else {
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "film"
    const copy = document.createElement("p")
    const failed = video && (video.status === "failed" || video.status === "expired" || video.status === "cancelled")
    copy.textContent = failed
      ? (video.label || "口播视频没有生成。可以换几张主图再试。")
      : (video && video.label ? video.label : "口播视频已提交，正在生成。")
    if (failed) copy.classList.add("is-error")
    player.append(mark, copy)
    if (typeof mountIcons === "function") mountIcons(player)
  }
  const main = document.createElement("div")
  main.className = "poster-film-main"
  main.append(speech, player)
  filmNode.append(main)
  const needsSubs = video && (
    video.status === "review"
    || video.status === "subtitling"
    || (video.plainUrl && !video.videoUrl && video.status !== "failed")
  )
  if (needsSubs) {
    if (video.look) subLook = video.look
    if (subDraft && subDraft.look) subLook = subDraft.look
    if (!subCatalog) {
      ensureSubCatalog().then(() => {
        if (videoState && videoState.id === (video && video.id) && !filmNode.querySelector(".poster-sub-lines textarea:focus")) {
          paintFilm(videoState)
        }
      }).catch(() => {})
    }
    filmNode.append(paintFilmSubs(video))
  }
}

function hasPictures() {
  return Boolean(board && ((board.mains || []).length || (board.details || []).length))
}

function paintGo() {
  if (!goButton || goButton.classList.contains("is-waiting")) return
  const slot = goButton.querySelector(".wait-label")
  if (!slot) return
  slot.textContent = hasPictures() ? "AI 重新生成" : "AI 生成"
}

function versionStamp(at) {
  if (!at) return ""
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ""
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const hour = String(date.getHours()).padStart(2, "0")
  const minute = String(date.getMinutes()).padStart(2, "0")
  return `${month}-${day} ${hour}:${minute}`
}

function versionLabel(item, index) {
  return (item && item.label) || `版本 ${index + 1}`
}

function closeVersionMenu(immediate) {
  if (!versionWrap || !versionMenu || !versionToggle) return
  versionToggle.setAttribute("aria-expanded", "false")
  if (versionMenu.hidden) {
    versionWrap.classList.remove("is-open")
    versionMenu.classList.remove("is-leaving")
    return
  }
  const finish = () => {
    versionMenu.hidden = true
    versionMenu.classList.remove("is-leaving")
    versionWrap.classList.remove("is-open")
  }
  if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish()
    return
  }
  versionWrap.classList.remove("is-open")
  versionMenu.classList.add("is-leaving")
  const timer = window.setTimeout(finish, 240)
  versionMenu.addEventListener("animationend", () => {
    window.clearTimeout(timer)
    finish()
  }, { once: true })
}

function openVersionMenu() {
  if (!versionWrap || !versionMenu || !versionToggle || versionWrap.hidden || versionToggle.disabled) return
  versionMenu.classList.remove("is-leaving")
  versionMenu.hidden = false
  versionWrap.classList.add("is-open")
  versionToggle.setAttribute("aria-expanded", "true")
  const current = versionMenu.querySelector(".poster-version-option.is-current")
  if (current) current.focus()
}

function paintVersions() {
  if (!versionWrap || !versionToggle || !versionCurrent || !versionMenu) return
  const list = Array.isArray(board && board.versions) ? board.versions : []
  const show = list.length >= 2
  if (!show) closeVersionMenu(true)
  versionWrap.hidden = !show
  versionToggle.disabled = busy || !show
  const currentId = board && board.versionId
  const currentIndex = Math.max(0, list.findIndex((item) => item.id === currentId))
  const current = list[currentIndex] || list[list.length - 1]
  versionCurrent.textContent = current ? versionLabel(current, currentIndex) : ""
  versionMenu.replaceChildren()
  list.forEach((item, index) => {
    const row = document.createElement("li")
    const button = document.createElement("button")
    button.type = "button"
    button.className = "poster-version-option"
    button.dataset.id = item.id
    button.setAttribute("role", "option")
    button.setAttribute("aria-selected", item.id === currentId ? "true" : "false")
    if (item.id === currentId) button.classList.add("is-current")
    const name = document.createElement("span")
    name.className = "poster-version-option-name"
    name.textContent = versionLabel(item, index)
    const time = document.createElement("span")
    time.className = "poster-version-option-time"
    time.textContent = versionStamp(item.at)
    button.append(name, time)
    row.append(button)
    versionMenu.append(row)
  })
  if (typeof mountIcons === "function") mountIcons(versionWrap)
}

async function pickPosterVersion(id) {
  if (busy || !id) return
  if (board && board.versionId === id) {
    closeVersionMenu()
    return
  }
  closeVersionMenu(true)
  versionToggle.disabled = true
  try {
    videoState = null
    applyBoard(await window.pianxi.selectPosterVersion(id))
    if (board && board.videoTaskId) {
      try { videoState = await window.pianxi.posterVideo() } catch { videoState = null }
      paintFilm(videoState)
    }
  } catch (error) {
    showToast(error && error.message ? error.message : "这一版没有打开。")
    paintVersions()
  } finally {
    paintVersions()
  }
}

function paintSave() {
  const ready = hasPictures()
  const wasHidden = saveNode.hidden
  const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  paintGo()
  if (!ready) {
    if (saveNode.hidden || saveNode.classList.contains("is-leaving")) return
    if (firstPaint || !motion) {
      saveNode.hidden = true
      saveNode.classList.remove("is-entering", "is-leaving")
      return
    }
    saveNode.classList.remove("is-entering")
    saveNode.classList.add("is-leaving")
    saveNode.addEventListener("animationend", () => {
      if (!saveNode.classList.contains("is-leaving")) return
      saveNode.hidden = true
      saveNode.classList.remove("is-leaving")
    }, { once: true })
    return
  }
  saveNode.hidden = false
  saveNode.classList.remove("is-leaving")
  const name = (nameField.value || board.name || "").trim() || "产品图"
  if (board.savedAt) saveCopy.textContent = `已按「${name}」保存到项目文件夹。主图、详情图和视频有变化时，再点一次会按这个名字重新保存。`
  else if (board.projectId) saveCopy.textContent = `项目「${name}」已经建好。点一键保存，主图、详情图和视频会一起放进项目文件夹。`
  else saveCopy.textContent = `按「${name}」另建一个项目，主图、详情图和视频会一起存进这个项目的文件夹。`
  openPackButton.hidden = !board.savedAt
  saveButton.disabled = busy || saving
  shopOpenButton.disabled = busy
  if (scriptGoButton) scriptGoButton.disabled = busy || !(board.mains || []).length
  if (typeof mountIcons === "function") mountIcons(saveNode)
  if (!firstPaint && wasHidden && motion) {
    saveNode.classList.remove("is-entering")
    void saveNode.offsetWidth
    saveNode.classList.add("is-entering")
    saveNode.addEventListener("animationend", () => saveNode.classList.remove("is-entering"), { once: true })
  }
}

function paintFiles() {
  filesNode.replaceChildren()
  for (const item of board.files || []) {
    const chip = document.createElement("div")
    const enter = !firstPaint && !known.has(item.path)
    chip.className = enter ? "poster-file is-entering" : "poster-file"
    known.add(item.path)
    const icon = document.createElement("span")
    icon.dataset.icon = "file"
    const name = document.createElement("strong")
    name.textContent = item.name || "资料"
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "poster-file-x"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", `删掉${item.name || "这份资料"}`)
    remove.addEventListener("click", () => askDrop(item.path, "file"))
    chip.append(icon, name, remove)
    if (enter) chip.addEventListener("animationend", () => chip.classList.remove("is-entering"), { once: true })
    filesNode.append(chip)
  }
  if (typeof mountIcons === "function") mountIcons(filesNode)
}

function render() {
  paintFiles()
  paintSources()
  paintGroup(mainsNode, board.mains || [], "image", "还没有主图。生成之后，这里放 5 张可以直接上架的正方形主图。")
  paintDetails()
  paintFilm(videoState)
  paintSave()
  paintVersions()
  firstPaint = false
}

function stopVideoProgress(message, failed) {
  window.clearInterval(videoTimer)
  videoTimer = 0
  meterForVideo = false
  WaitFrame.clear(goButton)
  hideMeter()
  if (message) showStatus(message, Boolean(failed))
}

async function pullVideo() {
  if (!board || !board.videoTaskId || burningFilm) return
  try {
    videoState = await window.pianxi.posterVideo()
    if (board.speech) paintFilm(videoState)
    if (!videoState) return
    if (videoState.status === "review") {
      window.clearInterval(videoTimer)
      videoTimer = 0
      if (meterForVideo) {
        meterForVideo = false
        showMeter(1)
        window.setTimeout(hideMeter, 520)
        showStatus("原片好了。在下面合成字幕。", false)
      }
      return
    }
    if (videoState.status === "succeeded") {
      window.clearInterval(videoTimer)
      videoTimer = 0
      if (meterForVideo) {
        meterForVideo = false
        showMeter(1)
        window.setTimeout(hideMeter, 520)
        showStatus(videoState.videoUrl ? "口播视频好了。" : "口播视频好了。", false)
      }
      return
    }
    if (videoState.status === "subtitling") {
      if (meterForVideo) {
        meterForVideo = false
        hideMeter()
      }
      return
    }
    if (videoState.status === "failed" || videoState.status === "expired" || videoState.status === "cancelled") {
      stopVideoProgress(videoState.label || "口播视频没有生成。可以换几张主图再试。", true)
      releaseGenerate()
    }
  } catch { /* 下一轮再看进度 */ }
}

function watchVideo() {
  window.clearInterval(videoTimer)
  videoTimer = 0
  if (!board || !board.videoTaskId) return
  pullVideo()
  videoTimer = window.setInterval(pullVideo, 4000)
}

function applyBoard(next) {
  board = next
  if (document.activeElement !== nameField) nameField.value = board.name || ""
  if (document.activeElement !== briefField) briefField.value = board.brief || ""
  render()
  watchVideo()
}

function queueSave() {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    window.pianxi.savePoster({ name: nameField.value, brief: briefField.value }).then((next) => {
      if (!board) return
      board.name = next.name
      board.brief = next.brief
    }).catch(() => {})
  }, 300)
}

function selectedVideoRefs() {
  return [...document.querySelectorAll("#poster-video-ref-list input:checked")]
    .map((input) => input.value)
    .filter(Boolean)
    .slice(0, 4)
}

const lockCropLayer = document.querySelector("#poster-lock-crop")
const lockCropCanvas = document.querySelector("#poster-lock-crop-canvas")
const lockCropSources = document.querySelector("#poster-lock-crop-sources")
const rewriteCanvas = document.querySelector("#poster-rewrite-canvas")
const rewriteCropClear = document.querySelector("#poster-rewrite-crop-clear")
const rewriteCropTip = document.querySelector("#poster-rewrite-crop-tip")
const rewriteModeRef = document.querySelector("#poster-rewrite-mode-ref")
const rewriteModeTarget = document.querySelector("#poster-rewrite-mode-target")
const editHistoryLayer = document.querySelector("#poster-edit-history")
const editHistoryTitle = document.querySelector("#poster-edit-history-title")
const editHistoryList = document.querySelector("#poster-edit-history-list")
const editDropLayer = document.querySelector("#poster-edit-drop")
const editDropCopy = document.querySelector("#poster-edit-drop-copy")
let lockCropSource = null
let lockCropImage = null
let lockCropRect = null
let lockCropDrag = null
let rewriteCropImage = null
let rewriteRefRect = null
let rewriteTargetRect = null
let rewriteCropDrag = null
let rewriteCropMode = "ref"
let editHistoryTarget = null
let editDropTarget = null

function lockPaths(kind) {
  const list = board && board.lock && board.lock[kind === "pot" ? "pot" : "product"]
  return (Array.isArray(list) ? list : [])
    .map((item) => (item && typeof item === "object" ? item.path : item))
    .filter(Boolean)
    .slice(0, 2)
}

function paintLockThumbs(node, kind, items) {
  if (!node) return
  const list = Array.isArray(items) ? items : []
  if (!list.length) {
    empty(
      node,
      kind === "pot" ? "package" : "image",
      kind === "pot" ? "还没有上传规格图" : "还没有框选产品",
    )
    return
  }
  node.replaceChildren()
  for (const item of list) {
    if (!item || !item.path || !item.url) continue
    const figure = document.createElement("figure")
    figure.className = "poster-video-ref is-on"
    const image = document.createElement("img")
    image.src = item.url
    image.alt = kind === "pot" ? "规格锁定" : "产品锁定"
    const name = document.createElement("span")
    name.textContent = kind === "pot" ? "规格" : "产品"
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "poster-lock-x"
    remove.dataset.icon = "close"
    remove.setAttribute("aria-label", "删掉这块锁定")
    remove.addEventListener("click", async (event) => {
      event.preventDefault()
      event.stopPropagation()
      try {
        applyBoard(await window.pianxi.dropPosterLock(kind, item.path))
        paintLocks()
      } catch (error) {
        showToast(error && error.message ? error.message : "没有删掉。")
      }
    })
    figure.append(image, name, remove)
    node.append(figure)
  }
  if (typeof mountIcons === "function") mountIcons(node)
}

function paintLocks() {
  const box = document.querySelector("#poster-locks")
  const productNode = document.querySelector("#poster-lock-product")
  if (!box || !productNode) return
  const withVideo = Boolean(document.querySelector("#poster-with-video")?.checked)
  const ready = Boolean(board && (board.mains || []).length && (board.details || []).length)
  const sources = (board && board.sources) || []
  if (withVideo && ready) {
    box.hidden = true
    return
  }
  paintLockThumbs(productNode, "product", (board.lock && board.lock.product) || [])
  box.hidden = false
  const cropButton = document.querySelector("#poster-lock-product-crop")
  if (cropButton) cropButton.disabled = !sources.length || lockPaths("product").length >= 2
}

function drawLockCrop() {
  if (!lockCropCanvas || !lockCropImage) return
  const ctx = lockCropCanvas.getContext("2d")
  const width = lockCropCanvas.width
  const height = lockCropCanvas.height
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(lockCropImage, 0, 0, width, height)
  if (!lockCropRect) return
  const { x, y, w, h } = lockCropRect
  ctx.fillStyle = "rgba(8, 10, 18, 0.42)"
  ctx.fillRect(0, 0, width, height)
  ctx.clearRect(x, y, w, h)
  ctx.drawImage(lockCropImage, x * lockCropImage.naturalWidth / width, y * lockCropImage.naturalHeight / height, w * lockCropImage.naturalWidth / width, h * lockCropImage.naturalHeight / height, x, y, w, h)
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#6ea8ff"
  ctx.lineWidth = 2
  ctx.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2))
}

function canvasPoint(event) {
  const box = lockCropCanvas.getBoundingClientRect()
  const x = ((event.clientX - box.left) / box.width) * lockCropCanvas.width
  const y = ((event.clientY - box.top) / box.height) * lockCropCanvas.height
  return {
    x: Math.max(0, Math.min(lockCropCanvas.width, x)),
    y: Math.max(0, Math.min(lockCropCanvas.height, y)),
  }
}

function fitLockCropSize(naturalWidth, naturalHeight) {
  const width = Math.max(1, Number(naturalWidth) || 1)
  const height = Math.max(1, Number(naturalHeight) || 1)
  const stage = document.querySelector(".poster-lock-crop-stage")
  const stageWidth = Math.max(240, ((stage && stage.clientWidth) || 560) - 24)
  const stageHeight = Math.max(240, Math.min(window.innerHeight * 0.58, 700))
  // 只按同一比例缩小，绝不单独压宽或压高。
  const scale = Math.min(1, stageWidth / width, stageHeight / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function loadLockCropSource(item) {
  if (!item || !item.url || !lockCropCanvas) return
  lockCropSource = item
  lockCropRect = null
  lockCropDrag = null
  const image = new Image()
  image.onload = () => {
    lockCropImage = image
    const size = fitLockCropSize(image.naturalWidth, image.naturalHeight)
    lockCropCanvas.width = size.width
    lockCropCanvas.height = size.height
    lockCropCanvas.style.setProperty("width", `${size.width}px`, "important")
    lockCropCanvas.style.setProperty("height", `${size.height}px`, "important")
    const starter = Math.round(Math.min(size.width, size.height) * 0.36)
    lockCropRect = {
      x: Math.round((size.width - starter) / 2),
      y: Math.round((size.height - starter) / 2),
      w: starter,
      h: starter,
    }
    drawLockCrop()
    if (lockCropSources) {
      for (const node of lockCropSources.querySelectorAll(".poster-video-ref")) {
        node.classList.toggle("is-on", node.dataset.path === item.path)
      }
    }
  }
  image.src = item.url
}

function openLockCrop() {
  if (!board || !(board.sources || []).length) {
    showToast("先上传产品参考图，再来框选。")
    return
  }
  if (lockPaths("product").length >= 2) {
    showToast("产品锁定最多 2 块。")
    return
  }
  if (!lockCropSources || !lockCropLayer) return
  lockCropSources.hidden = false
  lockCropSources.replaceChildren()
  for (const item of board.sources || []) {
    if (!item || !item.path || !item.url) continue
    const button = document.createElement("button")
    button.type = "button"
    button.className = "poster-video-ref"
    button.dataset.path = item.path
    const image = document.createElement("img")
    image.src = item.url
    image.alt = "产品参考"
    const name = document.createElement("span")
    name.textContent = "参考图"
    button.append(image, name)
    button.addEventListener("click", () => loadLockCropSource(item))
    lockCropSources.append(button)
  }
  const first = (board.sources || []).find((item) => item && item.url)
  if (first) loadLockCropSource(first)
  lockCropLayer.hidden = false
}

function closeLockCrop() {
  if (!lockCropLayer) return
  lockCropLayer.hidden = true
  lockCropSource = null
  lockCropImage = null
  lockCropRect = null
  lockCropDrag = null
}

function exportLockCrop() {
  if (!lockCropCanvas || !lockCropImage || !lockCropRect) throw new Error("先框选出要固定的部分。")
  const { x, y, w, h } = lockCropRect
  if (w < 12 || h < 12) throw new Error("框选范围太小了。再拉大一点。")
  const scaleX = lockCropImage.naturalWidth / lockCropCanvas.width
  const scaleY = lockCropImage.naturalHeight / lockCropCanvas.height
  const sx = Math.round(x * scaleX)
  const sy = Math.round(y * scaleY)
  const sw = Math.max(1, Math.round(w * scaleX))
  const sh = Math.max(1, Math.round(h * scaleY))
  const out = document.createElement("canvas")
  out.width = sw
  out.height = sh
  const ctx = out.getContext("2d")
  ctx.drawImage(lockCropImage, sx, sy, sw, sh, 0, 0, sw, sh)
  return out.toDataURL("image/png")
}

function paintVideoRefs() {
  const box = document.querySelector("#poster-video-refs")
  const list = document.querySelector("#poster-video-ref-list")
  if (!box || !list) return
  const withVideo = Boolean(document.querySelector("#poster-with-video")?.checked)
  const mains = (board && board.mains) || []
  if (!withVideo || !mains.length) {
    box.hidden = true
    list.replaceChildren()
    return
  }
  const previous = new Set(selectedVideoRefs())
  const preferred = ["white", "front", "scene", "point", "angle"]
  const defaults = preferred.filter((id) => mains.some((item) => item.id === id)).slice(0, 4)
  const fallback = mains.slice(0, 4).map((item) => item.id)
  const seed = previous.size ? [...previous] : (defaults.length ? defaults : fallback)
  list.replaceChildren()
  for (const item of mains) {
    if (!item || !item.id || !item.url) continue
    const label = document.createElement("label")
    label.className = "poster-video-ref"
    const input = document.createElement("input")
    input.type = "checkbox"
    input.value = item.id
    input.checked = seed.includes(item.id)
    input.addEventListener("change", () => {
      const picked = selectedVideoRefs()
      if (picked.length > 4) {
        input.checked = false
        showToast("最多选 4 张主图。")
      }
      label.classList.toggle("is-on", input.checked)
    })
    const image = document.createElement("img")
    image.src = item.url
    image.alt = item.title || "主图"
    const name = document.createElement("span")
    name.textContent = item.title || "主图"
    label.classList.toggle("is-on", input.checked)
    label.append(input, image, name)
    list.append(label)
  }
  box.hidden = false
}

function sealNameValue() {
  const field = document.querySelector("#poster-seal-name")
  return field ? String(field.value || "").trim().slice(0, 20) : ""
}

function paintSealOption(videoOnly) {
  const block = document.querySelector("#poster-seal-block")
  const box = document.querySelector("#poster-with-seal")
  const wrap = document.querySelector("#poster-seal-name-wrap")
  if (block) block.hidden = Boolean(videoOnly)
  if (!box || !wrap) return
  if (videoOnly) {
    wrap.hidden = true
    return
  }
  wrap.hidden = !box.checked
}

function readPosterCount(id, limit) {
  const node = document.querySelector(id)
  const raw = node ? String(node.value || "").trim() : ""
  if (!raw) return null
  const count = Math.floor(Number(raw))
  if (!Number.isFinite(count)) return null
  return Math.max(0, Math.min(limit, count))
}

function chosenBatch() {
  const mains = readPosterCount("#poster-main-count", 5)
  const details = readPosterCount("#poster-detail-count", 12)
  if (mains == null && details == null) return { mains: 5, details: 12, custom: false }
  return {
    mains: mains == null ? 5 : mains,
    details: details == null ? 12 : details,
    custom: true,
  }
}

function paintConfirm() {
  if (!board) return
  const box = document.querySelector("#poster-with-video")
  const withVideo = box.checked
  const ready = (board.mains || []).length > 0 && (board.details || []).length > 0
  const replacing = hasPictures()
  const videoOnly = withVideo && ready
  const title = document.querySelector("#poster-confirm-title")
  const go = document.querySelector("#poster-confirm-go")
  if (title) title.textContent = replacing ? "继续生成店铺图" : "生成店铺图"
  if (go) go.textContent = replacing ? "确认继续" : "确认生成"
  const label = box.parentElement && box.parentElement.querySelector(".poster-choice-text")
  if (label) label.textContent = ready ? "只生成口播视频" : "同时生成口播视频"
  if (qualityBox) qualityBox.hidden = videoOnly
  const counts = document.querySelector("#poster-counts")
  if (counts) counts.hidden = videoOnly
  paintSealOption(videoOnly)
  paintQualityChoices()
  paintStyleChoices()
  paintLocks()
  paintVideoRefs()
  const picked = styleSelection()
  const styleName = picked.name
  const plant = picked.plant
  const plantLush = picked.plantLush
  if (videoOnly) {
    confirmCopy.textContent = `主图和详情图留着，这次只生成口播视频。口播和画面按「${styleName}」。下面勾几张主图当参考，不会用产品原图。确认后才会调用。`
    return
  }
  const quality = selectedQuality()
  const units = selectedUnits()
  const withSeal = Boolean(document.querySelector("#poster-with-seal")?.checked)
  const sealName = sealNameValue()
  const photo = plantLush
    ? ((board.sources || []).length
      ? (replacing
        ? "缺的图仍按已上传的产品原图来做：先提亮、修干净脏黄叶子，再排版和花体字。"
        : "按已上传的产品图来做：原片偏暗或有脏点时会先提亮修好，再交代角度、场景和花体字。")
      : "现在没有产品图，会先按产品名称画一张，再往下做。")
    : ((board.sources || []).length
      ? "缺的图按已上传的产品原图来做，场景和标题字跟着上面的设计风格。"
      : "现在没有产品图，会先按产品名称和这个风格画一张，再往下做。")
  const notes = []
  if (String(board.brief || "").trim()) notes.push("手写的补充")
  if ((board.files || []).length) notes.push(`上传的 ${board.files.length} 份资料`)
  const read = notes.length ? `会先看${notes.join("和")}，把里面的信息和数据写进画面。` : ""
  const video = withVideo
    ? ((board.mains || []).length
      ? "同时写一条大约 15 秒的正方形口播，并按你勾选的主图提交视频。"
      : "同时写一条大约 15 秒的正方形口播；主图画好后会从主图里自动挑几张提交视频，不用产品原图。")
    : "这次不生成口播视频。"
  const replace = replacing
    ? "已经有的主图和详情图会留着，不再发给模型；只补还没有的。补完后另记一版，旧版可在生成按钮旁边切回。"
    : ""
  const seal = withSeal
    ? (sealName
      ? `会先生成「${sealName}」防盗卡，再随机摆进主图和详情图的${plant ? "桌面或植物旁" : "台面或产品旁"}。`
      : "勾了防盗卡后，先写上卡片名称。")
    : ""
  const batch = chosenBatch()
  const letter = plant ? "花体字" : "标题字"
  const personHint = plant ? "比如观赏或浇水" : "用来展示怎么用"
  const details = batch.details
    ? `详情图做 ${batch.details} 张。详情图都会带${letter}，产品名只随机写在一两张上；人物也只随机配在几张里，${personHint}。${batch.details >= 12 ? "最后一张是多场景摆放合集。" : ""}`
    : "这次不生成详情图。"
  const lead = !batch.custom && replacing
    ? "已有的图不重做，只补缺的主图和详情图。"
    : (batch.mains ? `生成 ${batch.mains} 张主图。` : "这次不生成主图。")
  confirmCopy.textContent = `设计风格是「${styleName}」。${lead}${details}按 ${quality} 出图。单张图里是 ${units} 个商品。${photo}${read}${seal}${video}${replace}确认后才会调用。`
}

function openConfirm() {
  document.querySelector("#poster-with-video").checked = false
  const sealBox = document.querySelector("#poster-with-seal")
  const sealField = document.querySelector("#poster-seal-name")
  if (sealBox) sealBox.checked = false
  if (sealField) sealField.value = (board && board.seal && board.seal.name) || ""
  confirmQuality = posterQuality((board && board.quality) || "2K")
  const catalog = styleCatalog()
  const savedTrade = board && typeof board.trade === "string" ? board.trade : ""
  const savedLook = board && typeof board.look === "string" ? board.look : ""
  const savedTradeNote = board && board.tradeNote ? String(board.tradeNote).trim() : ""
  const savedLookNote = board && board.lookNote ? String(board.lookNote).trim() : ""
  if (catalog.some((item) => item.id === savedTrade)) confirmTrade = savedTrade
  else if (savedTradeNote) confirmTrade = "custom"
  else confirmTrade = ""
  const openedTrade = catalog.find((item) => item.id === confirmTrade) || null
  const openedStyles = (openedTrade && openedTrade.styles) || []
  if (confirmTrade === "custom") confirmLook = "custom"
  else if (openedStyles.some((item) => item.id === savedLook)) confirmLook = savedLook
  else if (savedLookNote) confirmLook = "custom"
  else if (!confirmTrade) confirmLook = ""
  else confirmLook = openedStyles[0] ? openedStyles[0].id : ""
  const tradeNote = document.querySelector("#poster-trade-note")
  const lookNote = document.querySelector("#poster-look-note")
  if (tradeNote) tradeNote.value = (board && board.tradeNote) || ""
  if (lookNote) lookNote.value = (board && board.lookNote) || ""
  const mainCount = document.querySelector("#poster-main-count")
  const detailCount = document.querySelector("#poster-detail-count")
  if (mainCount) mainCount.value = ""
  if (detailCount) detailCount.value = ""
  const unitsField = document.querySelector("#poster-units")
  if (unitsField) unitsField.value = ""
  paintConfirm()
  confirmLayer.hidden = false
  if (typeof mountIcons === "function") mountIcons(confirmLayer)
}

let dropSlot = null

function askDrop(rel, kind) {
  dropSlot = null
  dropPath = rel
  dropKind = kind || "image"
  const file = (board.files || []).find((item) => item.path === rel)
  const title = dropLayer.querySelector("h2")
  const copy = dropLayer.querySelector("p")
  const go = document.querySelector("#poster-drop-go")
  if (dropKind === "file") {
    const name = file && file.name ? file.name : "这份资料"
    title.textContent = "删掉这份资料"
    copy.textContent = `删掉「${name}」之后，生成时就不会再看它。已经做好的图还留着。`
    go.textContent = `删掉「${name}」`
  } else {
    title.textContent = "删掉这张产品图"
    copy.textContent = "删掉之后，这张上传的产品图就不用来生成了。已经做好的主图和详情图还留着。"
    go.textContent = "删掉这张产品图"
  }
  dropLayer.hidden = false
}

function askDropSlot(group, item) {
  if (!item || !item.id || (group !== "mains" && group !== "details")) return
  const titleText = item.title || (group === "details" ? "详情图" : "主图")
  dropPath = ""
  dropKind = "slot"
  dropSlot = { group, id: item.id, title: titleText }
  const title = dropLayer.querySelector("h2")
  const copy = dropLayer.querySelector("p")
  const go = document.querySelector("#poster-drop-go")
  title.textContent = `删掉「${titleText}」`
  copy.textContent = group === "details"
    ? `删掉详情图「${titleText}」之后，这一张会从当前产品里拿掉。其他主图和详情图还留着。`
    : `删掉主图「${titleText}」之后，这一张会从当前产品里拿掉。其他主图和详情图还留着。`
  go.textContent = `删掉「${titleText}」`
  dropLayer.hidden = false
}

function exitPosterCard(figure) {
  return new Promise((resolve) => {
    if (!figure) {
      resolve()
      return
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      resolve()
      return
    }
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
    }
    figure.classList.add("is-leaving")
    figure.addEventListener("animationend", finish, { once: true })
    window.setTimeout(finish, 360)
  })
}

function paintRewriteButtons() {
  for (const button of document.querySelectorAll(".poster-card-ai, .poster-card-history, .poster-card-drop, .poster-card-add-go")) {
    button.disabled = busy
  }
}

const addDetailLayer = document.querySelector("#poster-add-detail")
const addDetailRefs = document.querySelector("#poster-add-detail-refs")
const addDetailText = document.querySelector("#poster-add-detail-text")
let addDetailRefPath = ""

function selectedAddDetailRef() {
  return String(addDetailRefPath || "").trim()
}

function paintAddDetailRefs() {
  if (!addDetailRefs) return
  addDetailRefs.replaceChildren()
  const { mains, sources } = detailAddRefs()
  const groups = [
    {
      label: "主图",
      items: mains
        .filter((item) => item && item.path && item.url)
        .map((item) => ({ path: item.path, url: item.url, title: item.title || "主图" })),
    },
    {
      label: "产品原图",
      items: sources
        .filter((item) => item && item.path && item.url)
        .map((item, index) => ({
          path: item.path,
          url: item.url,
          title: item.title ? String(item.title) : `原图 ${index + 1}`,
        })),
    },
  ]
  let firstPath = ""
  for (const group of groups) {
    if (!group.items.length) continue
    const block = document.createElement("div")
    block.className = "poster-add-detail-group"
    const head = document.createElement("p")
    head.className = "poster-lock-label"
    head.textContent = group.label
    const list = document.createElement("div")
    list.className = "poster-video-ref-list"
    for (const item of group.items) {
      if (!firstPath) firstPath = item.path
      const button = document.createElement("button")
      button.type = "button"
      button.className = "poster-video-ref"
      button.dataset.path = item.path
      button.classList.toggle("is-on", item.path === addDetailRefPath)
      const image = document.createElement("img")
      image.src = item.url
      image.alt = item.title
      const name = document.createElement("span")
      name.textContent = item.title
      button.append(image, name)
      button.addEventListener("click", () => {
        addDetailRefPath = item.path
        for (const node of addDetailRefs.querySelectorAll(".poster-video-ref")) {
          node.classList.toggle("is-on", node.dataset.path === addDetailRefPath)
        }
      })
      list.append(button)
    }
    block.append(head, list)
    addDetailRefs.append(block)
  }
  if (!addDetailRefPath || ![...mains, ...sources].some((item) => item && item.path === addDetailRefPath)) {
    addDetailRefPath = firstPath
  }
  for (const node of addDetailRefs.querySelectorAll(".poster-video-ref")) {
    node.classList.toggle("is-on", node.dataset.path === addDetailRefPath)
  }
  if (!addDetailRefs.childElementCount) {
    const emptyBox = document.createElement("div")
    emptyBox.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "image"
    const copy = document.createElement("p")
    copy.textContent = "还没有主图或产品原图可选。"
    emptyBox.append(mark, copy)
    addDetailRefs.append(emptyBox)
    if (typeof mountIcons === "function") mountIcons(emptyBox)
  }
}

function openAddDetail() {
  if (busy) return
  const refs = detailAddRefs()
  if (!refs.ok) {
    showToast("先有一张主图或产品原图，再来加详情。")
    return
  }
  addDetailRefPath = ""
  if (addDetailText) addDetailText.value = ""
  paintAddDetailRefs()
  if (addDetailLayer) addDetailLayer.hidden = false
  window.setTimeout(() => addDetailText && addDetailText.focus(), 40)
}

function closeAddDetail() {
  addDetailRefPath = ""
  if (addDetailText) addDetailText.value = ""
  if (addDetailRefs) addDetailRefs.replaceChildren()
  if (addDetailLayer) addDetailLayer.hidden = true
}

function paintRewriteModes() {
  if (rewriteModeRef) rewriteModeRef.classList.toggle("is-chosen", rewriteCropMode === "ref")
  if (rewriteModeTarget) rewriteModeTarget.classList.toggle("is-chosen", rewriteCropMode === "target")
}

function paintRewriteCropTip() {
  if (!rewriteCropTip) return
  const hasRef = rewriteRefRect && rewriteRefRect.w >= 12 && rewriteRefRect.h >= 12
  const hasTarget = rewriteTargetRect && rewriteTargetRect.w >= 12 && rewriteTargetRect.h >= 12
  if (hasRef && hasTarget) {
    rewriteCropTip.textContent = "已框好正确参考和要改的地方。确认后会按正确参考去改第二块。"
  } else if (hasRef || hasTarget) {
    rewriteCropTip.textContent = "只框了一处，会按你的提示词改这一块。若要对照改，再框另一处正确参考或要改的地方。"
  } else {
    rewriteCropTip.textContent = "可框一处后用提示词改它；也可先框正确参考、再框要改的地方。不框则按提示词改整张。"
  }
}

function drawRewriteRect(ctx, rect, color, label) {
  if (!rect || rect.w < 1 || rect.h < 1) return
  const { x, y, w, h } = rect
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2))
  ctx.fillStyle = color
  ctx.font = "12px sans-serif"
  const text = String(label || "")
  const pad = 4
  const tw = ctx.measureText(text).width
  const ty = Math.max(14, y - 4)
  ctx.fillRect(x, ty - 12, tw + pad * 2, 16)
  ctx.fillStyle = "#fff"
  ctx.fillText(text, x + pad, ty)
  ctx.restore()
}

function drawRewriteCrop() {
  if (!rewriteCanvas || !rewriteCropImage) return
  const ctx = rewriteCanvas.getContext("2d")
  const width = rewriteCanvas.width
  const height = rewriteCanvas.height
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(rewriteCropImage, 0, 0, width, height)
  const hasRef = rewriteRefRect && rewriteRefRect.w >= 1 && rewriteRefRect.h >= 1
  const hasTarget = rewriteTargetRect && rewriteTargetRect.w >= 1 && rewriteTargetRect.h >= 1
  if (hasRef || hasTarget) {
    ctx.fillStyle = "rgba(8, 10, 18, 0.36)"
    ctx.fillRect(0, 0, width, height)
    const punch = (rect) => {
      if (!rect || rect.w < 1 || rect.h < 1) return
      ctx.clearRect(rect.x, rect.y, rect.w, rect.h)
      ctx.drawImage(
        rewriteCropImage,
        rect.x * rewriteCropImage.naturalWidth / width,
        rect.y * rewriteCropImage.naturalHeight / height,
        rect.w * rewriteCropImage.naturalWidth / width,
        rect.h * rewriteCropImage.naturalHeight / height,
        rect.x, rect.y, rect.w, rect.h,
      )
    }
    punch(rewriteRefRect)
    punch(rewriteTargetRect)
  }
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#6ea8ff"
  const ok = getComputedStyle(document.documentElement).getPropertyValue("--ok-ink").trim()
    || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()
    || "#3d9a6a"
  drawRewriteRect(ctx, rewriteRefRect, ok || "#3d9a6a", "正确参考")
  drawRewriteRect(ctx, rewriteTargetRect, accent, "要改")
  paintRewriteCropTip()
}

function rewriteCanvasPoint(event) {
  const box = rewriteCanvas.getBoundingClientRect()
  const x = ((event.clientX - box.left) / box.width) * rewriteCanvas.width
  const y = ((event.clientY - box.top) / box.height) * rewriteCanvas.height
  return {
    x: Math.max(0, Math.min(rewriteCanvas.width, x)),
    y: Math.max(0, Math.min(rewriteCanvas.height, y)),
  }
}

function fitRewriteCropSize(naturalWidth, naturalHeight) {
  const width = Math.max(1, Number(naturalWidth) || 1)
  const height = Math.max(1, Number(naturalHeight) || 1)
  const stage = document.querySelector(".poster-rewrite-stage")
  const stageWidth = Math.max(240, ((stage && stage.clientWidth) || 520) - 24)
  const stageHeight = Math.max(220, Math.min(window.innerHeight * 0.42, 520))
  const scale = Math.min(1, stageWidth / width, stageHeight / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function loadRewriteCrop(url) {
  if (!rewriteCanvas || !url) {
    rewriteCropImage = null
    rewriteRefRect = null
    rewriteTargetRect = null
    if (rewriteCanvas) {
      rewriteCanvas.width = 1
      rewriteCanvas.height = 1
    }
    paintRewriteCropTip()
    return
  }
  const image = new Image()
  image.onload = () => {
    rewriteCropImage = image
    rewriteCropDrag = null
    const size = fitRewriteCropSize(image.naturalWidth, image.naturalHeight)
    rewriteCanvas.width = size.width
    rewriteCanvas.height = size.height
    rewriteCanvas.style.setProperty("width", `${size.width}px`, "important")
    rewriteCanvas.style.setProperty("height", `${size.height}px`, "important")
    rewriteRefRect = null
    rewriteTargetRect = null
    if (!rewriteCropMode) rewriteCropMode = "target"
    paintRewriteModes()
    drawRewriteCrop()
  }
  image.onerror = () => {
    rewriteCropImage = null
    rewriteRefRect = null
    rewriteTargetRect = null
    paintRewriteCropTip()
    showToast("这张图没有加载出来。仍可以直接写要求改整张。")
  }
  image.src = url
}

function exportRewriteRect(rect) {
  if (!rewriteCanvas || !rewriteCropImage || !rect) return ""
  const { x, y, w, h } = rect
  if (w < 12 || h < 12) return ""
  const scaleX = rewriteCropImage.naturalWidth / rewriteCanvas.width
  const scaleY = rewriteCropImage.naturalHeight / rewriteCanvas.height
  const sx = Math.round(x * scaleX)
  const sy = Math.round(y * scaleY)
  const sw = Math.max(1, Math.round(w * scaleX))
  const sh = Math.max(1, Math.round(h * scaleY))
  const out = document.createElement("canvas")
  out.width = sw
  out.height = sh
  const ctx = out.getContext("2d")
  ctx.drawImage(rewriteCropImage, sx, sy, sw, sh, 0, 0, sw, sh)
  return out.toDataURL("image/png")
}

function openRewrite(group, id, title, url) {
  if (busy || !id || (group !== "mains" && group !== "details")) return
  rewriteTarget = {
    group,
    id,
    title: title || "产品图",
    url: url || "",
  }
  if (rewriteTitle) rewriteTitle.textContent = `改「${rewriteTarget.title}」`
  if (rewriteCopy) {
    rewriteCopy.textContent = "只框一处时，按提示词改这一块；框两处时，先正确参考、再要改的地方，按参考去改。也可以不框，直接改整张。"
  }
  if (rewriteNote) {
    rewriteNote.value = ""
    rewriteNote.placeholder = "例如：把框里的盆换成圆一点；或两处对照时写：换成正确参考里的盆形"
  }
  rewriteCropMode = "target"
  paintRewriteModes()
  loadRewriteCrop(rewriteTarget.url)
  rewriteLayer.hidden = false
  window.setTimeout(() => rewriteNote && rewriteNote.focus(), 40)
}

function closeRewrite() {
  rewriteTarget = null
  rewriteCropImage = null
  rewriteRefRect = null
  rewriteTargetRect = null
  rewriteCropDrag = null
  rewriteCropMode = "target"
  if (rewriteNote) rewriteNote.value = ""
  if (rewriteCanvas) {
    rewriteCanvas.width = 1
    rewriteCanvas.height = 1
  }
  paintRewriteModes()
  paintRewriteCropTip()
  rewriteLayer.hidden = true
}

function editStamp(at) {
  if (!at) return ""
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ""
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  const hour = String(date.getHours()).padStart(2, "0")
  const minute = String(date.getMinutes()).padStart(2, "0")
  return `${month}-${day} ${hour}:${minute}`
}

function paintEditHistory() {
  if (!editHistoryList || !editHistoryTarget) return
  const edits = slotEdits(editHistoryTarget.group, editHistoryTarget.id).slice().reverse()
  editHistoryList.replaceChildren()
  if (!edits.length) {
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "save"
    const copy = document.createElement("p")
    copy.textContent = "还没有改动记录。"
    empty.append(mark, copy)
    editHistoryList.append(empty)
    if (typeof mountIcons === "function") mountIcons(empty)
    return
  }
  for (const item of edits) {
    const row = document.createElement("article")
    row.className = "poster-edit-history-item"
    if (!firstPaint) row.classList.add("is-entering")
    const thumb = document.createElement("img")
    thumb.src = item.url
    thumb.alt = item.title || "改动前"
    const body = document.createElement("div")
    body.className = "poster-edit-history-body"
    const when = document.createElement("strong")
    when.textContent = editStamp(item.at) || "改动前"
    const note = document.createElement("p")
    note.textContent = item.note || "改动前的图"
    const actions = document.createElement("div")
    actions.className = "poster-edit-history-actions"
    const restore = document.createElement("button")
    restore.type = "button"
    restore.textContent = "回到这一版"
    restore.disabled = busy
    restore.addEventListener("click", async () => {
      if (busy) return
      try {
        applyBoard(await window.pianxi.restorePosterEdit(editHistoryTarget.group, editHistoryTarget.id, item.id))
        closeEditHistory()
        showToast("已回到这一版。")
      } catch (error) {
        showToast(error && error.message ? error.message : "没有还原成功。")
      }
    })
    const drop = document.createElement("button")
    drop.type = "button"
    drop.className = "ghost danger-text"
    drop.textContent = "删掉"
    drop.disabled = busy
    drop.addEventListener("click", () => askDropEdit(item))
    actions.append(restore, drop)
    body.append(when, note, actions)
    row.append(thumb, body)
    editHistoryList.append(row)
    requestAnimationFrame(() => row.classList.remove("is-entering"))
  }
}

function openEditHistory(group, id, title) {
  if (busy || !id) return
  editHistoryTarget = { group, id, title: title || "产品图" }
  if (editHistoryTitle) editHistoryTitle.textContent = `「${editHistoryTarget.title}」的改动记录`
  paintEditHistory()
  if (editHistoryLayer) editHistoryLayer.hidden = false
}

function closeEditHistory() {
  editHistoryTarget = null
  if (editHistoryList) editHistoryList.replaceChildren()
  if (editHistoryLayer) editHistoryLayer.hidden = true
}

function askDropEdit(item) {
  if (!editHistoryTarget || !item) return
  editDropTarget = { ...editHistoryTarget, editId: item.id, note: item.note || "" }
  if (editDropCopy) {
    editDropCopy.textContent = item.note
      ? `删掉「${item.note}」这条记录后就不能再回到这一版了。当前正在用的图还留着。`
      : "删掉后就不能再回到这一版了。当前正在用的图还留着。"
  }
  if (editDropLayer) editDropLayer.hidden = false
}

function closeDropEdit() {
  editDropTarget = null
  if (editDropLayer) editDropLayer.hidden = true
}

document.querySelector("#poster-form").addEventListener("submit", (event) => event.preventDefault())
nameField.addEventListener("input", () => {
  queueSave()
  if (board) paintSave()
})
briefField.addEventListener("input", queueSave)

async function pickPosterImages() {
  if (busy) return
  try {
    applyBoard(await window.pianxi.pickPosterImages())
  } catch (error) {
    showToast(error && error.message ? error.message : "图片没有放进来。")
  }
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

function posterOverlayOpen() {
  return [...document.querySelectorAll(".poster-confirm, .poster-view, .poster-shop, .name-dialog, #poster-drop, #poster-rewrite, #poster-lock-crop, #poster-spend, #poster-add-detail, #poster-edit-history")]
    .some((node) => node && !node.hidden)
}

async function pastePosterImages(event) {
  const images = clipboardImages(event.clipboardData)
  if (!images.length) return
  if (busy || posterOverlayOpen()) return
  event.preventDefault()
  try {
    const payload = []
    for (const file of images) payload.push(await pastedImage(file))
    applyBoard(await window.pianxi.pastePosterImages(payload))
  } catch (error) {
    showToast(error && error.message ? error.message : "图片没有放进来。")
  }
}

uploadButton.addEventListener("click", () => { pickPosterImages() })
sourcesNode.addEventListener("click", (event) => {
  if (!event.target.closest(".list-empty")) return
  pickPosterImages()
})
sourcesNode.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return
  if (!event.target.closest(".list-empty")) return
  event.preventDefault()
  pickPosterImages()
})
document.addEventListener("paste", (event) => { pastePosterImages(event) })

dataButton.addEventListener("click", async () => {
  if (busy) return
  try {
    applyBoard(await window.pianxi.pickPosterFiles())
  } catch (error) {
    showToast(error && error.message ? error.message : "资料没有放进来。")
  }
})

goButton.addEventListener("click", async () => {
  if (busy) return
  await window.pianxi.savePoster({ name: nameField.value, brief: briefField.value })
  board.name = nameField.value.trim()
  board.brief = briefField.value.trim()
  if (!board.name && !(board.sources || []).length) {
    showStatus("先写上产品名称，或先上传一张产品图。", true)
    return
  }
  openConfirm()
})

if (versionToggle) {
  versionToggle.addEventListener("click", () => {
    if (versionToggle.disabled) return
    if (versionWrap.classList.contains("is-open")) closeVersionMenu()
    else openVersionMenu()
  })
}
if (versionMenu) {
  versionMenu.addEventListener("click", (event) => {
    const option = event.target.closest(".poster-version-option")
    if (!option || !versionMenu.contains(option)) return
    pickPosterVersion(option.dataset.id)
  })
}
document.addEventListener("pointerdown", (event) => {
  if (!versionWrap || versionWrap.hidden || !versionWrap.classList.contains("is-open")) return
  if (versionWrap.contains(event.target)) return
  closeVersionMenu(true)
}, true)
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  if (!versionWrap || !versionWrap.classList.contains("is-open")) return
  closeVersionMenu(true)
  versionToggle.focus()
})

document.querySelector("#poster-confirm-cancel").addEventListener("click", () => {
  confirmLayer.hidden = true
})
confirmLayer.addEventListener("click", (event) => {
  if (event.target === confirmLayer) confirmLayer.hidden = true
})
document.querySelector("#poster-with-video").addEventListener("change", paintConfirm)
document.querySelector("#poster-with-seal")?.addEventListener("change", () => {
  paintConfirm()
  const wrap = document.querySelector("#poster-seal-name-wrap")
  const field = document.querySelector("#poster-seal-name")
  if (wrap && !wrap.hidden && field) field.focus()
})
document.querySelector("#poster-seal-name")?.addEventListener("input", paintConfirm)
qualityChoices?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-quality]")
  if (!button || !qualityChoices.contains(button)) return
  confirmQuality = posterQuality(button.dataset.quality)
  paintConfirm()
})
document.querySelector("#poster-trade-choices")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-trade]")
  if (!button) return
  if (button.dataset.trade === "custom") {
    const turningOn = confirmTrade !== "custom"
    if (turningOn) {
      confirmTrade = "custom"
      confirmLook = "custom"
    } else {
      confirmTrade = ""
      confirmLook = ""
    }
    paintConfirm()
    if (turningOn) document.querySelector("#poster-trade-note")?.focus()
    return
  }
  if (confirmTrade === button.dataset.trade) {
    confirmTrade = ""
    confirmLook = ""
  } else {
    confirmTrade = button.dataset.trade
    const trade = styleCatalog().find((item) => item.id === confirmTrade)
    const styles = (trade && trade.styles) || []
    if (confirmLook !== "custom" && !styles.some((item) => item.id === confirmLook)) {
      confirmLook = styles[0] ? styles[0].id : ""
    }
  }
  paintConfirm()
})
document.querySelector("#poster-look-choices")?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-look]")
  if (!button) return
  if (button.dataset.look === "custom") {
    if (confirmTrade === "custom") {
      confirmLook = "custom"
      paintConfirm()
      document.querySelector("#poster-look-note")?.focus()
      return
    }
    const turningOn = confirmLook !== "custom"
    if (turningOn) confirmLook = "custom"
    else {
      const trade = styleCatalog().find((item) => item.id === confirmTrade)
      const styles = (trade && trade.styles) || []
      confirmLook = styles[0] ? styles[0].id : ""
    }
    paintConfirm()
    if (turningOn) document.querySelector("#poster-look-note")?.focus()
    return
  }
  confirmLook = confirmLook === button.dataset.look ? "" : button.dataset.look
  paintConfirm()
})
for (const field of [
  document.querySelector("#poster-main-count"),
  document.querySelector("#poster-detail-count"),
  document.querySelector("#poster-units"),
  document.querySelector("#poster-trade-note"),
  document.querySelector("#poster-look-note"),
]) {
  if (!field) continue
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault()
  })
  field.addEventListener("input", () => paintConfirm())
}
async function runGenerate(options) {
  if (busy) return
  const withVideo = Boolean(options && options.video)
  const resume = Boolean(options && options.resume)
  const fresh = Boolean(options && options.fresh)
  const videoOnly = withVideo && !fresh && board
    && (board.mains || []).length >= ((board.mainPlan || []).length || 5)
    && (board.details || []).length >= ((board.detailPlan || []).length || 12)
  busy = true
  holding = true
  uploadButton.disabled = true
  dataButton.disabled = true
  goButton.disabled = true
  saveButton.disabled = true
  shopOpenButton.disabled = true
  if (scriptGoButton) scriptGoButton.disabled = true
  paintVersions()
  stopVideoProgress()
  WaitFrame.start(goButton, { floor: 0.04, cap: 0.1, expect: 18, linear: true })
  showMeter(0.04)
  showStatus(resume ? "接着上次继续生成。" : "正在生成。", false)
  try {
    applyBoard(await window.pianxi.generatePoster(options || {}))
    await WaitFrame.finish(goButton)
    if (withVideo && board && board.videoTaskId) {
      meterForVideo = true
      showMeter(0.96)
      showStatus(videoOnly ? "口播视频还在生成。" : "主图和详情图好了。口播视频还在生成。", false)
      watchVideo()
    } else {
      showMeter(1)
      showStatus(resume ? "缺的图已经补上了。" : "主图和详情图好了。", false)
      await new Promise((resolve) => window.setTimeout(resolve, 520))
      hideMeter()
    }
  } catch (error) {
    stopVideoProgress(error && error.message ? error.message : "没有生成完。可以再试一次。", true)
    try { applyBoard(await window.pianxi.loadPoster()) } catch { /* 留下这一屏 */ }
  } finally {
    holding = false
    releaseGenerate()
  }
}

function shouldResume(next) {
  return Boolean(next && next.run && next.run.active)
}

const spendLayer = document.querySelector("#poster-spend")
const spendCopy = document.querySelector("#poster-spend-copy")
const spendList = document.querySelector("#poster-spend-list")
const spendGo = document.querySelector("#poster-spend-go")
let pendingGenerate = null

function readySlotCount(group) {
  return ((board && board[group]) || []).filter((item) => item && item.path).length
}

function spendPlan(payload, batch, videoOnly) {
  const picked = styleSelection()
  const styleName = picked.name
  const rows = []
  if (board && board.name) rows.push({ icon: "package", label: "产品", value: board.name })
  rows.push({ icon: "spark", label: "设计风格", value: styleName })
  if (videoOnly) {
    rows.push({ icon: "film", label: "这次生成", value: "只做口播视频" })
    rows.push({ icon: "image", label: "参考主图", value: `${(payload.videoRefs || []).length} 张` })
    return {
      rows,
      total: 0,
      copy: "主图和详情图留着，确认后只提交口播视频。",
      button: "生成这条口播",
    }
  }
  const plannedMains = batch.mains
  const plannedDetails = batch.details
  const haveMains = readySlotCount("mains")
  const haveDetails = readySlotCount("details")
  const keptMains = Math.min(haveMains, plannedMains)
  const keptDetails = Math.min(haveDetails, plannedDetails)
  const newMains = Math.max(0, plannedMains - keptMains)
  const newDetails = Math.max(0, plannedDetails - keptDetails)
  const seed = !((board && board.sources) || []).length
  const sealOn = Boolean(payload.seal && payload.seal.on)
  const sealReady = Boolean(board && board.seal && board.seal.path)
  const newSeal = sealOn && !sealReady
  const countLine = (planned, kept, fresh) => (
    kept
      ? `计划 ${planned} 张，已有 ${kept} 张，新做 ${fresh} 张`
      : `${planned} 张`
  )
  rows.push({ icon: "image", label: "主图", value: countLine(plannedMains, keptMains, newMains) })
  rows.push({ icon: "file", label: "详情图", value: countLine(plannedDetails, keptDetails, newDetails) })
  if (seed) rows.push({ icon: "image", label: "产品原图", value: "还没有，会先画 1 张" })
  rows.push({ icon: "image", label: "图片质量", value: payload.quality || selectedQuality() })
  rows.push({ icon: "package", label: "每张商品数", value: `${payload.units || 1} 个` })
  rows.push({ icon: "film", label: "口播视频", value: payload.video ? "同时生成" : "不生成" })
  rows.push({
    icon: "lock",
    label: "防盗卡",
    value: sealOn
      ? (newSeal ? `新做「${payload.seal.name}」` : `用已有的「${payload.seal.name}」`)
      : "不生成",
  })
  const total = newMains + newDetails + (seed ? 1 : 0) + (newSeal ? 1 : 0)
  rows.push({ icon: "spark", label: "这次新图", value: `${total} 张`, total: true })
  let button = total ? `生成这 ${total} 张` : "开始生成"
  if (payload.video && total) button = `生成这 ${total} 张和口播`
  if (payload.video && !total) button = "生成这条口播"
  const copy = total
    ? "看清楚再生成。点下去就会按这个张数调用，已经有的图会跳过。"
    : "这些图都有了。确认后不会再画新的主图和详情图。"
  return { rows, total, copy, button }
}

function closeSpend() {
  pendingGenerate = null
  if (spendLayer) spendLayer.hidden = true
}

function openSpend(payload, batch, videoOnly) {
  if (!spendLayer || !spendList || !spendCopy || !spendGo) return
  const plan = spendPlan(payload, batch, videoOnly)
  spendCopy.textContent = plan.copy
  spendList.replaceChildren(...plan.rows.map((row) => {
    const line = document.createElement("div")
    if (row.total) line.className = "is-total"
    const label = document.createElement("dt")
    if (row.icon) label.dataset.icon = row.icon
    label.textContent = row.label
    const value = document.createElement("dd")
    value.textContent = row.value
    line.append(label, value)
    return line
  }))
  spendGo.textContent = plan.button
  pendingGenerate = payload
  spendLayer.hidden = false
  if (typeof mountIcons === "function") mountIcons(spendList)
}

function readGenerateRequest() {
  const withVideo = document.querySelector("#poster-with-video").checked
  const videoOnly = withVideo && board && (board.mains || []).length > 0 && (board.details || []).length > 0
  const withSeal = !videoOnly && Boolean(document.querySelector("#poster-with-seal")?.checked)
  const sealName = sealNameValue()
  const videoRefs = withVideo ? selectedVideoRefs() : []
  const lock = {
    product: lockPaths("product"),
    pot: [],
  }
  if (withSeal && !sealName) {
    return { error: "先写上防盗卡名称。", focus: document.querySelector("#poster-seal-name") }
  }
  if (withVideo && (board.mains || []).length) {
    if (videoRefs.length < 2) return { error: "至少选 2 张主图当视频参考。" }
    if (videoRefs.length > 4) return { error: "最多选 4 张主图。" }
  }
  const batch = chosenBatch()
  if (!videoOnly && batch.custom && batch.mains + batch.details < 1) {
    return {
      error: "两边都写成 0 的话，这次没有图可生成。不填就是全部。",
      focus: document.querySelector("#poster-main-count"),
    }
  }
  const hasReady = Boolean((board.mains || []).length || (board.details || []).length)
  const picked = styleSelection()
  if (picked.manualTrade && !picked.tradeNote) {
    return { error: "先写上产品类型。", focus: document.querySelector("#poster-trade-note") }
  }
  if (picked.manualLook && !picked.lookNote) {
    return { error: "先写上设计风格。", focus: document.querySelector("#poster-look-note") }
  }
  const payload = {
    video: withVideo,
    quality: videoOnly ? undefined : selectedQuality(),
    units: videoOnly ? undefined : selectedUnits(),
    trade: picked.trade ? picked.trade.id : "",
    look: picked.look ? picked.look.id : "",
    tradeNote: picked.tradeNote,
    lookNote: picked.lookNote,
    fresh: false,
    resume: hasReady || Boolean(board && board.run && board.run.active),
    videoRefs,
    lock: videoOnly ? undefined : lock,
    seal: withSeal ? { on: true, name: sealName } : undefined,
  }
  if (!videoOnly && batch.custom) {
    payload.mainCount = batch.mains
    payload.detailCount = batch.details
  }
  return { payload, batch, videoOnly }
}

document.querySelector("#poster-confirm-go").addEventListener("click", () => {
  if (busy) return
  const request = readGenerateRequest()
  if (request.error) {
    showToast(request.error)
    if (request.focus) request.focus.focus()
    return
  }
  openSpend(request.payload, request.batch, request.videoOnly)
})

document.querySelector("#poster-spend-form")?.addEventListener("submit", (event) => {
  event.preventDefault()
})
document.querySelector("#poster-spend-back")?.addEventListener("click", () => {
  closeSpend()
})
spendLayer?.addEventListener("click", (event) => {
  if (event.target === spendLayer) closeSpend()
})
spendGo?.addEventListener("click", async () => {
  if (busy || !pendingGenerate) return
  const payload = pendingGenerate
  closeSpend()
  confirmLayer.hidden = true
  await runGenerate(payload)
})

document.querySelector("#poster-lock-product-crop")?.addEventListener("click", () => {
  openLockCrop()
})
document.querySelector("#poster-lock-crop-cancel")?.addEventListener("click", () => {
  closeLockCrop()
})
document.querySelector("#poster-lock-crop-form")?.addEventListener("submit", (event) => {
  event.preventDefault()
})
lockCropLayer?.addEventListener("click", (event) => {
  if (event.target === lockCropLayer) closeLockCrop()
})
document.querySelector("#poster-lock-crop-go")?.addEventListener("click", async () => {
  try {
    const dataUrl = exportLockCrop()
    applyBoard(await window.pianxi.savePosterLockCrop("product", { dataUrl }))
    closeLockCrop()
    paintLocks()
    showToast("已固定这块产品部分。")
  } catch (error) {
    showToast(error && error.message ? error.message : "这块没有固定住。")
  }
})

if (lockCropCanvas) {
  lockCropCanvas.addEventListener("pointerdown", (event) => {
    if (!lockCropImage) return
    const point = canvasPoint(event)
    lockCropDrag = { x: point.x, y: point.y }
    lockCropRect = { x: point.x, y: point.y, w: 0, h: 0 }
    lockCropCanvas.setPointerCapture(event.pointerId)
    drawLockCrop()
  })
  lockCropCanvas.addEventListener("pointermove", (event) => {
    if (!lockCropDrag) return
    const point = canvasPoint(event)
    const x = Math.min(lockCropDrag.x, point.x)
    const y = Math.min(lockCropDrag.y, point.y)
    const w = Math.abs(point.x - lockCropDrag.x)
    const h = Math.abs(point.y - lockCropDrag.y)
    lockCropRect = { x, y, w, h }
    drawLockCrop()
  })
  const endDrag = () => {
    lockCropDrag = null
  }
  lockCropCanvas.addEventListener("pointerup", endDrag)
  lockCropCanvas.addEventListener("pointercancel", endDrag)
}

saveButton.addEventListener("click", async () => {
  if (busy || saving) return
  saving = true
  saveButton.disabled = true
  try {
    await window.pianxi.savePoster({ name: nameField.value, brief: briefField.value })
    board.name = nameField.value.trim()
    board.brief = briefField.value.trim()
    applyBoard(await window.pianxi.savePosterPack())
    showToast(`已保存到项目「${board.name || "产品图"}」。`)
  } catch (error) {
    showToast(error && error.message ? error.message : "没有保存到项目。")
    saveButton.disabled = false
  } finally {
    saving = false
    if (board) paintSave()
  }
})

scriptGoButton?.addEventListener("click", async () => {
  if (busy) return
  if (!(board && (board.mains || []).length)) {
    showToast("还没有主图。先生成主图，再去创作短视频。")
    return
  }
  scriptGoButton.disabled = true
  try {
    await window.pianxi.savePoster({ name: nameField.value, brief: briefField.value })
    board.name = nameField.value.trim()
    board.brief = briefField.value.trim()
    const created = await window.pianxi.createPosterScript()
    location.assign(pageHref("script", { job: created.id }))
  } catch (error) {
    scriptGoButton.disabled = false
    showToast(error && error.message ? error.message : "短视频项目没有建起来。")
  }
})

openPackButton.addEventListener("click", async () => {
  try {
    const error = await window.pianxi.revealPoster(board && board.projectId)
    if (error) showToast(String(error))
  } catch (error) {
    showToast(error && error.message ? error.message : "文件夹没有打开。")
  }
})

document.querySelector("#poster-drop-keep").addEventListener("click", () => {
  dropPath = ""
  dropKind = "image"
  dropSlot = null
  dropLayer.hidden = true
})
dropLayer.addEventListener("click", (event) => {
  if (event.target === dropLayer) {
    dropPath = ""
    dropKind = "image"
    dropSlot = null
    dropLayer.hidden = true
  }
})
document.querySelector("#poster-drop-go").addEventListener("click", async () => {
  const rel = dropPath
  const kind = dropKind
  const slot = dropSlot
  dropPath = ""
  dropKind = "image"
  dropSlot = null
  dropLayer.hidden = true
  if (kind === "slot") {
    if (!slot || !slot.id) return
    const figure = document.querySelector(
      `.poster-card[data-group="${CSS.escape(slot.group)}"][data-slot="${CSS.escape(slot.id)}"]`
    )
    try {
      await exitPosterCard(figure)
      applyBoard(await window.pianxi.dropPosterSlot(slot.group, slot.id))
      showToast(`已删掉「${slot.title}」。`)
    } catch (error) {
      if (figure) figure.classList.remove("is-leaving")
      showToast(error && error.message ? error.message : "还没有删掉。")
    }
    return
  }
  if (!rel) return
  try {
    applyBoard(kind === "file" ? await window.pianxi.dropPosterFile(rel) : await window.pianxi.dropPosterImage(rel))
  } catch (error) {
    showToast(error && error.message ? error.message : "还没有删掉。")
  }
})

document.querySelector("#poster-rewrite-cancel").addEventListener("click", () => {
  closeRewrite()
})
rewriteLayer.addEventListener("click", (event) => {
  if (event.target === rewriteLayer) closeRewrite()
})
document.querySelector("#poster-rewrite form").addEventListener("submit", (event) => {
  event.preventDefault()
})
document.querySelector("#poster-add-detail-cancel")?.addEventListener("click", () => {
  closeAddDetail()
})
addDetailLayer?.addEventListener("click", (event) => {
  if (event.target === addDetailLayer) closeAddDetail()
})
document.querySelector("#poster-add-detail-form")?.addEventListener("submit", (event) => {
  event.preventDefault()
})
document.querySelector("#poster-add-detail-go")?.addEventListener("click", async () => {
  if (busy) return
  const note = String(addDetailText && addDetailText.value || "").trim()
  const referencePath = selectedAddDetailRef()
  if (!referencePath) {
    showToast("先选一张参考图。")
    return
  }
  if (!note) {
    showToast("先写一下这一页详情要画什么。")
    if (addDetailText) addDetailText.focus()
    return
  }
  closeAddDetail()
  busy = true
  holding = true
  slotRewrite = true
  uploadButton.disabled = true
  dataButton.disabled = true
  goButton.disabled = true
  saveButton.disabled = true
  shopOpenButton.disabled = true
  if (scriptGoButton) scriptGoButton.disabled = true
  paintVersions()
  paintRewriteButtons()
  const addButton = detailsNode.querySelector(".poster-card-add-go")
  if (addButton) {
    addButton.disabled = true
    WaitFrame.start(addButton, { floor: 0.08, cap: 0.9, expect: 14, linear: true })
  }
  showStatus("正在加详情图。", false)
  try {
    applyBoard(await window.pianxi.addPosterDetail(note, referencePath))
    if (addButton) await WaitFrame.finish(addButton)
    showStatus("详情图已经加上了。", false)
  } catch (error) {
    if (addButton) WaitFrame.clear(addButton)
    showStatus(error && error.message ? error.message : "这一张没有加上。可以再试一次。", true)
    try { applyBoard(await window.pianxi.loadPoster()) } catch { /* 留下这一屏 */ }
  } finally {
    if (addButton) WaitFrame.clear(addButton)
    slotRewrite = false
    holding = false
    releaseGenerate()
  }
})
document.querySelector("#poster-edit-history-close")?.addEventListener("click", () => {
  closeEditHistory()
})
editHistoryLayer?.addEventListener("click", (event) => {
  if (event.target === editHistoryLayer) closeEditHistory()
})
document.querySelector("#poster-edit-drop-keep")?.addEventListener("click", () => {
  closeDropEdit()
})
editDropLayer?.addEventListener("click", (event) => {
  if (event.target === editDropLayer) closeDropEdit()
})
document.querySelector("#poster-edit-drop-go")?.addEventListener("click", async () => {
  if (!editDropTarget || busy) return
  const target = editDropTarget
  closeDropEdit()
  try {
    applyBoard(await window.pianxi.dropPosterEdit(target.group, target.id, target.editId))
    if (editHistoryLayer && !editHistoryLayer.hidden) paintEditHistory()
    showToast("这条改动记录已删掉。")
  } catch (error) {
    showToast(error && error.message ? error.message : "没有删掉。")
  }
})
rewriteModeRef?.addEventListener("click", () => {
  rewriteCropMode = "ref"
  paintRewriteModes()
})
rewriteModeTarget?.addEventListener("click", () => {
  rewriteCropMode = "target"
  paintRewriteModes()
})

rewriteCropClear?.addEventListener("click", () => {
  rewriteRefRect = null
  rewriteTargetRect = null
  rewriteCropDrag = null
  rewriteCropMode = "target"
  paintRewriteModes()
  drawRewriteCrop()
})

if (rewriteCanvas) {
  rewriteCanvas.addEventListener("pointerdown", (event) => {
    if (!rewriteCropImage) return
    const point = rewriteCanvasPoint(event)
    rewriteCropDrag = { x: point.x, y: point.y, mode: rewriteCropMode }
    const starter = { x: point.x, y: point.y, w: 0, h: 0 }
    if (rewriteCropMode === "target") rewriteTargetRect = starter
    else rewriteRefRect = starter
    rewriteCanvas.setPointerCapture(event.pointerId)
    drawRewriteCrop()
  })
  rewriteCanvas.addEventListener("pointermove", (event) => {
    if (!rewriteCropDrag) return
    const point = rewriteCanvasPoint(event)
    const next = {
      x: Math.min(rewriteCropDrag.x, point.x),
      y: Math.min(rewriteCropDrag.y, point.y),
      w: Math.abs(point.x - rewriteCropDrag.x),
      h: Math.abs(point.y - rewriteCropDrag.y),
    }
    if (rewriteCropDrag.mode === "target") rewriteTargetRect = next
    else rewriteRefRect = next
    drawRewriteCrop()
  })
  const endRewriteDrag = () => {
    if (!rewriteCropDrag) return
    const finishedMode = rewriteCropDrag.mode
    rewriteCropDrag = null
    const hasRef = rewriteRefRect && rewriteRefRect.w >= 12 && rewriteRefRect.h >= 12
    const hasTarget = rewriteTargetRect && rewriteTargetRect.w >= 12 && rewriteTargetRect.h >= 12
    // 先框了要改的地方，再提示可补正确参考；先框了参考，则切到要改。
    if (finishedMode === "target" && hasTarget && !hasRef) {
      /* 单框即可用提示词改，不强制切模式 */
    } else if (finishedMode === "ref" && hasRef && !hasTarget) {
      rewriteCropMode = "target"
      paintRewriteModes()
    }
    paintRewriteCropTip()
  }
  rewriteCanvas.addEventListener("pointerup", endRewriteDrag)
  rewriteCanvas.addEventListener("pointercancel", endRewriteDrag)
}

document.querySelector("#poster-rewrite-go").addEventListener("click", async () => {
  if (busy || !rewriteTarget) return
  let note = String(rewriteNote && rewriteNote.value || "").trim()
  let refCropDataUrl = exportRewriteRect(rewriteRefRect)
  let targetCropDataUrl = exportRewriteRect(rewriteTargetRect)
  // 只框了一处：不论画在哪个模式，都按「提示词改这一块」送出。
  if (refCropDataUrl && !targetCropDataUrl) {
    targetCropDataUrl = refCropDataUrl
    refCropDataUrl = ""
  }
  if (!note && refCropDataUrl && targetCropDataUrl) {
    note = "把要改的那一块换成正确参考里的样子，其余地方尽量不动。"
    if (rewriteNote) rewriteNote.value = note
  }
  if (!note) {
    showToast("先写一下要怎么改这张图。")
    if (rewriteNote) rewriteNote.focus()
    return
  }
  const target = rewriteTarget
  closeRewrite()
  busy = true
  holding = true
  slotRewrite = true
  uploadButton.disabled = true
  dataButton.disabled = true
  goButton.disabled = true
  saveButton.disabled = true
  shopOpenButton.disabled = true
  if (scriptGoButton) scriptGoButton.disabled = true
  paintVersions()
  paintRewriteButtons()
  const figure = document.querySelector(
    `.poster-card[data-group="${CSS.escape(target.group)}"][data-slot="${CSS.escape(target.id)}"]`
  )
  const aiButton = figure && figure.querySelector(".poster-card-ai")
  if (figure) figure.classList.add("is-rewriting")
  if (aiButton) {
    aiButton.disabled = true
    WaitFrame.start(aiButton, { floor: 0.08, cap: 0.9, expect: 14, linear: true })
  }
  showStatus(`正在改「${target.title}」。`, false)
  try {
    applyBoard(await window.pianxi.rewritePoster(target.group, target.id, note, {
      refCropDataUrl,
      targetCropDataUrl,
    }))
    if (aiButton) await WaitFrame.finish(aiButton)
    showStatus(`「${target.title}」已经换好了。`, false)
  } catch (error) {
    if (aiButton) WaitFrame.clear(aiButton)
    showStatus(error && error.message ? error.message : "这张没有改成。可以再试一次。", true)
    try { applyBoard(await window.pianxi.loadPoster()) } catch { /* 留下这一屏 */ }
  } finally {
    if (figure) figure.classList.remove("is-rewriting")
    if (aiButton) WaitFrame.clear(aiButton)
    slotRewrite = false
    holding = false
    releaseGenerate()
  }
})

function viewItems() {
  const list = viewGroup === "details" ? board.details : viewGroup === "sources" ? board.sources : board.mains
  return (list || []).filter((item) => item && item.url)
}

function showPosterView() {
  const list = viewItems()
  if (!list.length) {
    closePosterView()
    return
  }
  let index = list.findIndex((item) => (item.id || item.path) === viewKey)
  if (index < 0) index = 0
  const item = list[index]
  viewKey = item.id || item.path
  const group = viewGroup === "details" ? "详情图" : viewGroup === "sources" ? "产品图" : "主图"
  const place = list.length > 1 ? ` · ${index + 1}/${list.length}` : ""
  const label = item.title ? `${group} · ${item.title}${place}` : `${group}${place}`
  viewImage.src = item.url
  viewImage.alt = label
  viewCaption.textContent = label
  const many = list.length > 1
  viewPrev.hidden = !many
  viewNext.hidden = !many
}

function openPosterView(group, key) {
  if (!board || !key) return
  viewToken += 1
  const wasHidden = viewLayer.hidden
  viewGroup = group
  viewKey = key
  viewLayer.classList.remove("is-leaving")
  viewLayer.hidden = false
  showPosterView()
  if (typeof mountIcons === "function") mountIcons(viewLayer)
  if (wasHidden) {
    viewSheet.classList.add("is-entering")
    viewSheet.addEventListener("animationend", () => viewSheet.classList.remove("is-entering"), { once: true })
  }
}

function stepPosterView(delta) {
  const list = viewItems()
  if (list.length < 2) return
  let index = list.findIndex((item) => (item.id || item.path) === viewKey)
  if (index < 0) index = 0
  index = (index + delta + list.length) % list.length
  viewKey = list[index].id || list[index].path
  showPosterView()
}

function closePosterView() {
  if (viewLayer.hidden || viewLayer.classList.contains("is-leaving")) return
  const token = ++viewToken
  viewLayer.classList.remove("is-entering")
  const close = () => {
    if (token !== viewToken || !viewLayer.classList.contains("is-leaving")) return
    viewLayer.hidden = true
    viewLayer.classList.remove("is-leaving")
    viewImage.removeAttribute("src")
    viewGroup = ""
    viewKey = ""
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    viewLayer.classList.add("is-leaving")
    close()
    return
  }
  viewLayer.classList.add("is-leaving")
  viewLayer.addEventListener("animationend", (event) => {
    if (event.target === viewSheet) close()
  }, { once: true })
  window.setTimeout(close, 400)
}

document.querySelector("#poster-view-close").addEventListener("click", closePosterView)
viewPrev.addEventListener("click", () => stepPosterView(-1))
viewNext.addEventListener("click", () => stepPosterView(1))
viewLayer.addEventListener("click", (event) => {
  if (event.target === viewLayer) closePosterView()
})

function shopName() {
  return (nameField.value || (board && board.name) || "").trim() || "这件产品"
}

function shopListing() {
  const raw = shopName()
  const shoe = /鞋/.test(raw)
  return {
    title: shoe ? "软底学步鞋" : raw,
    price: shoe ? "59.9" : "49",
    sold: shoe ? "已售 1862" : "已售 860",
    reviews: shoe
      ? ["鞋底很软，宝宝学步穿着不磨脚。", "颜色和图片一样，包装也完整。"]
      : ["和图片是同一款，包装完整。", "做工整齐，和页面上看到的一致。"],
  }
}

function shopSlides() {
  const slides = []
  const poster = (board.mains && board.mains[0] && board.mains[0].url) || (board.details && board.details[0] && board.details[0].url) || ""
  if (videoState && videoState.videoUrl) slides.push({ kind: "video", url: videoState.videoUrl, poster, title: "口播视频" })
  for (const item of board.mains || []) {
    if (item && item.url) slides.push({ kind: "image", url: item.url, title: item.title || "主图" })
  }
  if (!slides.length) {
    for (const item of board.details || []) {
      if (item && item.url) slides.push({ kind: "image", url: item.url, title: item.title || "详情图" })
    }
  }
  return slides
}

function showShopSlide(index, animate) {
  const slides = [...shopScreen.querySelectorAll(".shop-slide")]
  if (!slides.length) return
  shopIndex = (index + slides.length) % slides.length
  const track = shopScreen.querySelector(".shop-track")
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  track.style.transition = animate && !reduced ? "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)" : "none"
  track.style.transform = `translateX(${-shopIndex * 100}%)`
  slides.forEach((slide, place) => {
    const video = slide.querySelector("video")
    if (video && place !== shopIndex) video.pause()
  })
  shopScreen.querySelectorAll(".shop-dots i").forEach((dot, place) => {
    dot.classList.toggle("is-on", place === shopIndex)
  })
}

function playShopVideo(slide) {
  const video = slide.querySelector("video")
  const poster = slide.querySelector("img")
  const play = slide.querySelector(".shop-play")
  if (!video) return
  if (poster) poster.hidden = true
  if (play) play.hidden = true
  video.hidden = false
  video.play().catch(() => {})
}

function paintShop() {
  const listing = shopListing()
  const slides = shopSlides()
  shopScreen.replaceChildren()
  const clock = shopPhone.querySelector(".shop-time")
  if (clock) {
    const now = new Date()
    clock.textContent = `${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")}`
  }
  const hero = document.createElement("div")
  hero.className = "shop-hero"
  const track = document.createElement("div")
  track.className = "shop-track"
  slides.forEach((item) => {
    const slide = document.createElement("div")
    slide.className = "shop-slide"
    if (item.kind === "video") {
      const poster = document.createElement("img")
      poster.src = item.poster || ""
      poster.alt = item.title
      poster.draggable = false
      const play = document.createElement("button")
      play.type = "button"
      play.className = "shop-play"
      play.dataset.icon = "play"
      play.setAttribute("aria-label", "播放视频")
      const video = document.createElement("video")
      video.src = item.url
      video.playsInline = true
      video.controls = true
      video.hidden = true
      play.addEventListener("click", (event) => {
        event.stopPropagation()
        playShopVideo(slide)
      })
      slide.append(poster, play, video)
    } else {
      const image = document.createElement("img")
      image.src = item.url
      image.alt = item.title
      image.draggable = false
      slide.append(image)
    }
    track.append(slide)
  })
  const dots = document.createElement("div")
  dots.className = "shop-dots"
  slides.forEach((_, index) => {
    const dot = document.createElement("i")
    if (index === 0) dot.classList.add("is-on")
    dots.append(dot)
  })
  if (slides.length < 2) dots.hidden = true
  hero.append(track, dots)
  let drag = null
  const placeTrack = (dx) => {
    track.style.transform = `translateX(calc(${-shopIndex * 100}% + ${dx}px))`
  }
  const finishDrag = () => {
    if (!drag) return
    const dx = drag.dx || 0
    drag = null
    if (Math.abs(dx) > 36) showShopSlide(shopIndex + (dx < 0 ? 1 : -1), true)
    else showShopSlide(shopIndex, true)
  }
  hero.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest(".shop-play, video")) return
    event.preventDefault()
    drag = { x: event.clientX, y: event.clientY, axis: "", dx: 0 }
    track.style.transition = "none"
    try { hero.setPointerCapture(event.pointerId) } catch { /* 抓不到指针时仍按移动距离切换 */ }
  })
  hero.addEventListener("pointermove", (event) => {
    if (!drag) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.axis) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return
      drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"
    }
    if (drag.axis !== "x") return
    event.preventDefault()
    drag.dx = dx
    placeTrack(dx)
  })
  hero.addEventListener("pointerup", finishDrag)
  hero.addEventListener("pointercancel", finishDrag)
  const goods = document.createElement("section")
  goods.className = "shop-block"
  const price = document.createElement("p")
  price.className = "shop-price"
  price.textContent = `¥${listing.price}`
  const sold = document.createElement("span")
  sold.textContent = listing.sold
  price.append(sold)
  const title = document.createElement("h2")
  title.className = "shop-title"
  title.textContent = listing.title
  goods.append(price, title)
  const reviews = document.createElement("section")
  reviews.className = "shop-block"
  const reviewHead = document.createElement("div")
  reviewHead.className = "shop-head"
  const reviewTitle = document.createElement("strong")
  reviewTitle.textContent = "商品评价"
  reviewHead.append(reviewTitle)
  reviews.append(reviewHead)
  const samples = [["周", listing.reviews[0]], ["宁", listing.reviews[1]]]
  for (const [mark, text] of samples) {
    const row = document.createElement("div")
    row.className = "shop-review"
    const avatar = document.createElement("i")
    avatar.textContent = mark
    const body = document.createElement("div")
    const who = document.createElement("strong")
    who.textContent = mark === "周" ? "小周" : "阿宁"
    const copy = document.createElement("p")
    copy.textContent = text
    body.append(who, copy)
    row.append(avatar, body)
    reviews.append(row)
  }
  const shows = document.createElement("div")
  shows.className = "shop-shows"
  const showItems = (board.details || []).filter((item) => item && item.url).slice(0, 4)
  if (videoState && videoState.videoUrl && slides[0]) {
    const figure = document.createElement("figure")
    figure.className = "is-video"
    const image = document.createElement("img")
    image.src = slides[0].poster || slides[0].url
    image.alt = "口播视频"
    const play = document.createElement("button")
    play.type = "button"
    play.dataset.icon = "play"
    play.setAttribute("aria-label", "播放视频")
    play.addEventListener("click", () => {
      showShopSlide(0, true)
      shopScreen.scrollTo({ top: 0, behavior: "smooth" })
      const slide = shopScreen.querySelector(".shop-slide")
      if (slide) playShopVideo(slide)
    })
    figure.append(image, play)
    shows.append(figure)
  }
  for (const item of showItems) {
    const figure = document.createElement("figure")
    figure.className = "is-long"
    const image = document.createElement("img")
    image.src = item.url
    image.alt = item.title || "详情图"
    image.addEventListener("click", () => openPosterView("details", item.id || item.path))
    figure.append(image)
    shows.append(figure)
  }
  if (shows.childElementCount) reviews.append(shows)
  shopScreen.append(hero, goods, reviews)
  for (const item of board.details || []) {
    if (!item || !item.url) continue
    const figure = document.createElement("figure")
    figure.className = "shop-detail-shot"
    const image = document.createElement("img")
    image.src = item.url
    image.alt = item.title || "详情图"
    image.draggable = false
    image.addEventListener("click", () => openPosterView("details", item.id || item.path))
    figure.append(image)
    shopScreen.append(figure)
  }
  shopScreen.onscroll = null
  shopScreen.scrollTop = 0
  shopIndex = 0
  if (typeof mountIcons === "function") mountIcons(shopScreen)
}

function openShop() {
  if (!board || shopOpenButton.disabled) return
  if (!(board.mains || []).length && !(board.details || []).length) return
  shopToken += 1
  paintShop()
  shopLayer.classList.remove("is-leaving")
  shopLayer.hidden = false
  shopPhone.classList.add("is-entering")
  shopPhone.addEventListener("animationend", () => shopPhone.classList.remove("is-entering"), { once: true })
  if (typeof mountIcons === "function") mountIcons(shopLayer)
}

function closeShop() {
  if (shopLayer.hidden || shopLayer.classList.contains("is-leaving")) return
  const token = ++shopToken
  shopScreen.querySelectorAll("video").forEach((video) => video.pause())
  const close = () => {
    if (token !== shopToken || !shopLayer.classList.contains("is-leaving")) return
    shopLayer.hidden = true
    shopLayer.classList.remove("is-leaving")
    shopScreen.replaceChildren()
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    shopLayer.classList.add("is-leaving")
    close()
    return
  }
  shopLayer.classList.add("is-leaving")
  shopPhone.addEventListener("animationend", close, { once: true })
  window.setTimeout(close, 400)
}

shopOpenButton.addEventListener("click", openShop)
document.querySelector("#poster-shop-close").addEventListener("click", closeShop)
shopLayer.addEventListener("click", (event) => {
  if (event.target === shopLayer) closeShop()
})
document.querySelector(".shop-bar").addEventListener("click", (event) => {
  if (event.target.closest("[data-shop-act]")) showToast("这是店铺预览，不会下单。")
})

document.addEventListener("keydown", (event) => {
  if (!shopLayer.hidden) {
    if (event.key === "Escape") closeShop()
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      showShopSlide(shopIndex - 1, true)
    }
    if (event.key === "ArrowRight") {
      event.preventDefault()
      showShopSlide(shopIndex + 1, true)
    }
    return
  }
  if (!viewLayer.hidden) {
    if (event.key === "Escape") closePosterView()
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      stepPosterView(-1)
    }
    if (event.key === "ArrowRight") {
      event.preventDefault()
      stepPosterView(1)
    }
    return
  }
  if (event.key !== "Escape") return
  if (spendLayer && !spendLayer.hidden) {
    closeSpend()
    return
  }
  if (!confirmLayer.hidden) confirmLayer.hidden = true
  if (!dropLayer.hidden) {
    dropPath = ""
    dropKind = "image"
    dropSlot = null
    dropLayer.hidden = true
  }
  if (editDropLayer && !editDropLayer.hidden) {
    closeDropEdit()
    return
  }
  if (editHistoryLayer && !editHistoryLayer.hidden) {
    closeEditHistory()
    return
  }
  if (addDetailLayer && !addDetailLayer.hidden) {
    closeAddDetail()
    return
  }
  if (rewriteLayer && !rewriteLayer.hidden) closeRewrite()
  if (lockCropLayer && !lockCropLayer.hidden) closeLockCrop()
})

let pictureTicket = 0
let quietTimer = 0
let holding = false

function samePaths(list, next) {
  const pathOf = (item) => (item && item.path) || ""
  return (list || []).map(pathOf).join("\n") === (next || []).map(pathOf).join("\n")
}

function takePictures(next) {
  if (!board || !next) return
  const sourcesChanged = !samePaths(board.sources, next.sources)
  const taskChanged = Boolean(next.videoTaskId) && next.videoTaskId !== board.videoTaskId
  board.sources = next.sources || []
  board.mains = next.mains || []
  board.details = next.details || []
  if (next.speech) board.speech = next.speech
  if (next.videoTaskId) {
    board.videoTaskId = next.videoTaskId
    board.videoJobId = next.videoJobId || ""
  }
  if (sourcesChanged) paintSources()
  paintGroup(mainsNode, board.mains, "image", "还没有主图。生成之后，这里放 5 张可以直接上架的正方形主图。")
  paintDetails()
  if (board.speech) paintFilm(videoState)
  if (taskChanged) watchVideo()
  paintSave()
}

function reveal(group, item) {
  if (!board || !item || !item.url) return
  const key = group === "details" ? "details" : group === "sources" ? "sources" : "mains"
  const list = Array.isArray(board[key]) ? board[key].slice() : []
  const index = list.findIndex((entry) => (item.id && entry.id === item.id) || entry.path === item.path)
  if (index >= 0) list[index] = { ...list[index], ...item }
  else list.push(item)
  board[key] = list
  if (key === "sources") paintSources()
  else if (key === "details") paintDetails()
  else paintGroup(mainsNode, list, "image", "还没有主图。生成之后，这里放 5 张可以直接上架的正方形主图。")
}

function pullPictures() {
  const ticket = ++pictureTicket
  window.pianxi.loadPoster().then((next) => {
    if (ticket !== pictureTicket) return
    takePictures(next)
  }).catch(() => {})
}

function releaseGenerate() {
  busy = false
  uploadButton.disabled = false
  dataButton.disabled = false
  goButton.disabled = false
  if (saveButton) saveButton.disabled = saving
  if (shopOpenButton) shopOpenButton.disabled = false
  if (scriptGoButton) scriptGoButton.disabled = !(board && (board.mains || []).length)
  paintGo()
  paintVersions()
  paintRewriteButtons()
  window.clearTimeout(quietTimer)
}

window.pianxi.onPosterProgress((status) => {
  if (!status || !status.label) return
  const count = status.total ? ` ${status.done || 0}/${status.total}` : ""
  showStatus(`${status.label}${count}`, false)
  const total = Number(status.total) || 0
  const done = Number(status.done) || 0
  if (slotRewrite) {
    const aiButton = document.querySelector(".poster-card.is-rewriting .poster-card-ai")
    if (aiButton && total) {
      const ratio = done >= total ? 1 : Math.max(0.08, Math.min(0.92, done / total))
      if (aiButton.classList.contains("is-waiting")) {
        WaitFrame.retarget(aiButton, { floor: ratio, cap: Math.min(0.95, ratio + 0.08), expect: 10, linear: true })
      }
    }
    if (status.ready && status.ready.item) reveal(status.ready.group, status.ready.item)
    return
  }
  if (total) {
    const ratio = done >= total ? 1 : Math.max(0.04, Math.min(0.96, done / total))
    showMeter(ratio)
    if (done < total && !goButton.classList.contains("is-waiting")) {
      busy = true
      uploadButton.disabled = true
      dataButton.disabled = true
      goButton.disabled = true
      saveButton.disabled = true
      WaitFrame.start(goButton, { floor: ratio, cap: Math.min(0.96, ratio + 0.05), expect: 16, linear: true })
    } else if (goButton.classList.contains("is-waiting")) {
      WaitFrame.retarget(goButton, { floor: ratio, cap: Math.min(0.96, ratio + 0.05), expect: 16, linear: true })
    }
  }
  if (status.ready && status.ready.item) reveal(status.ready.group, status.ready.item)
  else if (/好了|已提交/.test(status.label)) pullPictures()
  if (holding) return
  window.clearTimeout(quietTimer)
  if (total && done >= total) {
    quietTimer = window.setTimeout(async () => {
      showMeter(1)
      await WaitFrame.finish(goButton)
      hideMeter()
      releaseGenerate()
    }, 400)
    return
  }
  if (busy) quietTimer = window.setTimeout(() => {
    meterForVideo = false
    releaseGenerate()
    WaitFrame.clear(goButton)
    hideMeter()
    pullPictures()
  }, 180000)
})

window.pianxi.loadPoster().then(async (next) => {
  applyBoard(next)
  for (const item of [...(next.sources || []), ...(next.mains || []), ...(next.details || [])]) known.add(item.path)
  firstPaint = false
  if (!shouldResume(next) || busy) return
  await runGenerate({
    resume: true,
    video: Boolean((next.run && next.run.withVideo) || next.videoTaskId),
  })
}).catch(() => {
  showStatus("产品图没有打开。", true)
})
