const statusNode = document.querySelector("#status")
const errorNode = document.querySelector("#error")
const resultNode = document.querySelector("#result")
const drop = document.querySelector("#drop")
const urlInput = document.querySelector("#url")
const analyzeUrl = document.querySelector("#analyze-url")

function clock(seconds) {
  const value = Number(seconds) || 0
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function setBusy(busy) {
  analyzeUrl.disabled = busy
  analyzeFile.disabled = busy
  document.querySelector("#reanalyze").disabled = busy
  document.querySelector("#edit-script").disabled = busy
  drop.style.pointerEvents = busy ? "none" : ""
}

function showError(message) {
  errorNode.hidden = !message
  errorNode.textContent = message || ""
}

function showResult(record) {
  current = record
  const probe = record.probe || {}
  paintMeta(probe)
  const sourceName = record.source ? record.source.split(/[/\\]/).pop() : "片子"
  const shown = (record.name || "").trim() || sourceName
  document.querySelector("#project-name").value = record.name || ""
  const savedUrl = String(record.url || "").trim()
  urlInput.value = savedUrl
  if (pendingUrl) URL.revokeObjectURL(pendingUrl)
  pendingPath = ""
  pendingUrl = ""
  if (savedUrl || !record.source) {
    drop.classList.remove("has-file")
    dropEmpty.hidden = false
    dropVideo.hidden = true
    dropVideo.removeAttribute("src")
    dropName.hidden = true
    analyzeFile.hidden = true
  } else {
    drop.classList.add("has-file")
    dropEmpty.hidden = true
    dropVideo.hidden = false
    dropVideo.src = `pianxi://frame/?path=${encodeURIComponent(record.source)}`
    dropName.hidden = false
    dropName.textContent = sourceName
    analyzeFile.hidden = true
  }
  document.querySelector("#page-title").textContent = "查看分析"
  const pieceTitle = document.querySelector("#piece-title")
  if (pieceTitle) pieceTitle.textContent = shown
  document.querySelector("#intake").hidden = true
  document.querySelector("#source-name").textContent = sourceName
  document.querySelector("#source-preview").src = (record.frames && record.frames[0] && record.frames[0].url) || ""
  const lines = document.querySelector("#lines")
  lines.replaceChildren()
  const spoken = record.lines || []
  const heard = spoken.some((line) => String(line.text || "").trim())
  if (record.transcriptError && !heard && !spoken.some((line) => String(line.story || "").trim())) {
    const item = document.createElement("li")
    item.className = "spoken-miss"
    const note = document.createElement("p")
    note.textContent = "口播这一步没写成。"
    item.append(note, writeSpeechButton())
    lines.append(item)
  } else if (!spoken.length) {
    const item = document.createElement("li")
    item.textContent = "没有识别到口播。"
    lines.append(item)
  } else {
    const filmAction = String(record.action || "").trim()
    const actionError = String(record.actionError || "").trim()
    if (filmAction || actionError) {
      const item = document.createElement("li")
      item.className = "spoken-line"
      const pair = document.createElement("div")
      pair.className = "spoken-pair"
      const name = document.createElement("span")
      name.className = "spoken-label"
      name.textContent = "动作"
      const body = document.createElement("p")
      body.className = "line-story"
      body.textContent = filmAction || actionError
      pair.append(name, body)
      item.append(pair)
      lines.append(item)
    }
    for (const line of record.lines) {
      const item = document.createElement("li")
      item.className = "spoken-line"
      const addPair = (label, value, className) => {
        const pair = document.createElement("div")
        pair.className = "spoken-pair"
        const name = document.createElement("span")
        name.className = "spoken-label"
        name.textContent = label
        const body = document.createElement("p")
        body.className = className
        body.textContent = value
        pair.append(name, body)
        item.append(pair)
      }
      addPair("文案", line.text || "这一句没有识别到字。", "spoken-copy")
      addPair("故事", line.story || "这一段还没有故事。", "line-story")
      if (line.action && line.action !== String(record.action || "").trim()) addPair("动作", line.action, "line-story")
      if (line.emotion || line.tone) addPair("情绪", [line.emotion, line.tone].filter(Boolean).join("，"), "line-story")
      lines.append(item)
    }
  }
  renderReview(record.review, record.transcriptError)
  const frames = document.querySelector("#frames")
  frames.replaceChildren()
  const shots = record.frames || []
  if (!shots.length) {
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "image"
    const note = document.createElement("p")
    note.textContent = "这次没有抽出画面。"
    empty.append(mark, note)
    mountIcons(empty)
    frames.append(empty)
  }
  for (const frame of shots) {
    const figure = document.createElement("figure")
    const image = document.createElement("img")
    image.src = frame.url
    image.alt = clock(frame.at)
    const caption = document.createElement("figcaption")
    caption.textContent = clock(frame.at)
    figure.append(image, caption)
    frames.append(figure)
  }
  document.querySelector("#meta").hidden = false
  document.querySelector("#analysis-bar").hidden = !record.id
  resultNode.hidden = false
}

function renderReview(review, transcriptError) {
  const root = document.querySelector("#review")
  if (!root) return
  root.replaceChildren()
  const strengths = (review && review.strengths) || []
  const weaknesses = (review && review.weaknesses) || []
  if (!strengths.length && !weaknesses.length) {
    const empty = document.createElement("p")
    empty.className = "note"
    empty.textContent = "这次还没有写出优缺点。"
    root.append(empty)
    return
  }
  const group = (title, items, kind, icon) => {
    const block = document.createElement("div")
    block.className = kind
    const heading = document.createElement("h4")
    heading.dataset.icon = icon
    heading.textContent = title
    mountIcons(heading)
    const list = document.createElement("ul")
    for (const text of items) {
      const item = document.createElement("li")
      item.textContent = text
      list.append(item)
    }
    if (!items.length) {
      const item = document.createElement("li")
      item.textContent = "没有写出。"
      list.append(item)
    }
    block.append(heading, list)
    return block
  }
  root.append(group("优点", strengths, "review-good", "check"), group("缺点", weaknesses, "review-bad", "close"))
}

function projectName() {
  return document.querySelector("#project-name").value.trim()
}

const analysisProgress = mountAnalysisProgress(statusNode)

async function run(input) {
  showError("")
  setBusy(true)
  const again = document.querySelector("#again")
  const fromAgain = !!(again && !again.hidden)
  const hadResult = !resultNode.hidden || fromAgain
  if (hadResult) resultNode.hidden = true
  if (fromAgain) beginAgainRun()
  analysisProgress.reset(!!input.url)
  try {
    const record = await window.pianxi.analyze({
      ...input,
      name: projectName(),
      jobId: fromAgain && current && current.id ? current.id : "",
    })
    analysisProgress.finish()
    showResult(record)
    if (fromAgain) resultNode.hidden = true
    if (record.id) {
      const state = history.state && typeof history.state === "object" ? history.state : {}
      history.replaceState(state, "", pageHref("analysis", { job: record.id }))
    }
    analysisProgress.hide()
    if (fromAgain) closeAgain({ reveal: true })
  } catch (error) {
    analysisProgress.hide()
    showError(error.message || String(error))
    if (fromAgain) closeAgain({ reveal: hadResult && !!current })
    else if (hadResult && current) resultNode.hidden = false
  } finally {
    setBusy(false)
  }
}

window.pianxi.onProgress((event) => analysisProgress.update(event))

let nameTimer = 0
document.querySelector("#project-name").addEventListener("input", () => {
  if (!current || !current.id) return
  clearTimeout(nameTimer)
  nameTimer = setTimeout(async () => {
    const name = projectName()
    current.name = await window.pianxi.renameJob(current.id, name)
    const sourceName = current.source ? current.source.split(/[/\\]/).pop() : "片子"
    const pieceTitle = document.querySelector("#piece-title")
    if (pieceTitle) pieceTitle.textContent = current.name || sourceName
  }, 400)
})

function guardAnalyze(kind) {
  const name = projectName()
  const url = urlInput.value.trim()
  const missingName = !name
  const missingUrl = kind === "url" && !url
  const missingFile = kind === "file" && !pendingPath
  if (missingName && missingUrl) {
    showToast("先给这条片子起个名字，再粘贴链接。")
    document.querySelector("#project-name").focus()
    return false
  }
  if (missingName) {
    showToast("先给这条片子起个名字。")
    document.querySelector("#project-name").focus()
    return false
  }
  if (missingUrl) {
    showToast("先粘贴链接。")
    urlInput.focus()
    return false
  }
  if (missingFile) {
    showToast("先把视频放进来。")
    return false
  }
  return true
}

analyzeUrl.addEventListener("click", () => {
  if (!guardAnalyze("url")) return
  run({ url: urlInput.value.trim() })
})

const fileInput = document.querySelector("#file-input")
const dropVideo = document.querySelector("#drop-video")
const dropEmpty = document.querySelector("#drop-empty")
const dropName = document.querySelector("#drop-name")
const analyzeFile = document.querySelector("#analyze-file")
let pendingPath = ""
let pendingUrl = ""

function stageLocalFile(file) {
  if (!file) return
  const filePath = window.pianxi.pathForFile(file)
  if (!filePath) {
    showError("没有拿到这个视频的路径。")
    return
  }
  showError("")
  if (pendingUrl) URL.revokeObjectURL(pendingUrl)
  pendingPath = filePath
  pendingUrl = URL.createObjectURL(file)
  drop.classList.add("has-file")
  dropEmpty.hidden = true
  dropVideo.hidden = false
  dropVideo.src = pendingUrl
  dropName.hidden = false
  dropName.textContent = file.name
  analyzeFile.hidden = false
}

drop.addEventListener("click", (event) => {
  if (event.target.closest("video, #analyze-file")) return
  fileInput.click()
})

fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0]
  if (file) stageLocalFile(file)
  fileInput.value = ""
})

analyzeFile.addEventListener("click", (event) => {
  event.stopPropagation()
  if (!guardAnalyze("file")) return
  run({ filePath: pendingPath })
})

drop.addEventListener("dragover", (event) => {
  event.preventDefault()
  drop.classList.add("over")
})

drop.addEventListener("dragleave", () => drop.classList.remove("over"))

drop.addEventListener("drop", (event) => {
  event.preventDefault()
  drop.classList.remove("over")
  const file = event.dataTransfer.files[0]
  if (!file) return
  stageLocalFile(file)
})

const mapStage = document.querySelector("#map-stage")
const mapOverlay = document.querySelector("#map-overlay")
let current = null
let mapMode = "analysis"
let view = { x: 0, y: 0, scale: 1 }

function frameMarkdown(markdown) {
  const frames = (current && current.frames) || []
  return String(markdown || "").replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (all, alt, src) => {
    const name = src.split("/").pop()
    const frame = frames.find((item) => decodeURIComponent(item.url || "").endsWith(`/${name}`))
    return frame ? `![${alt}](${frame.url})` : all
  })
}

function markdownFor(mode) {
  if (!current) return ""
  const raw = mode === "timeline" ? current.timelineMarkdown : current.analysisMarkdown
  return frameMarkdown(raw).replace(/转写没有完成：[^\n]*/g, "口播这一步没写成。")
}

function writeSpeechButton() {
  const button = document.createElement("button")
  button.type = "button"
  button.dataset.icon = "mic"
  button.textContent = "写出口播"
  mountIcons(button)
  button.addEventListener("click", () => openAgain())
  return button
}

function paintMeta(probe) {
  const time = document.querySelector("#meta-time")
  const size = document.querySelector("#meta-size")
  const rate = document.querySelector("#meta-rate")
  if (time) time.textContent = probe && Number(probe.duration) ? clock(probe.duration) : "—"
  if (size) size.textContent = probe && probe.width && probe.height ? `${probe.width}×${probe.height}` : "—"
  if (rate) rate.textContent = probe && probe.frameRate ? `每秒 ${probe.frameRate}` : "—"
}


function applyView() {
  const board = mapStage.querySelector(".mindmap-board")
  if (!board) return
  board.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
}

function openMap() {
  const markdown = markdownFor(mapMode)
  if (!markdown) return
  mapOverlay.hidden = false
  renderMindmap(mapStage, markdown)
  requestAnimationFrame(() => {
    view = fitMindmap(mapStage) || view
  })
}

function closeMap() {
  mapOverlay.hidden = true
}

document.querySelector("#map-close").addEventListener("click", closeMap)
document.querySelector("#map-fit").addEventListener("click", () => {
  view = fitMindmap(mapStage) || view
})
async function openSaved(file, missing) {
  if (!file || !window.pianxi.openFile) {
    showToast(missing)
    return
  }
  try {
    const error = await window.pianxi.openFile(file)
    if (error) showToast(String(error))
  } catch (error) {
    showToast(error.message || missing)
  }
}

document.querySelector("#source-card").addEventListener("click", () => {
  openSaved(current && current.source, "找不到这条视频。")
})
document.querySelector("#edit-script").addEventListener("click", () => {
  if (!current || !current.id) return
  location.assign(pageHref("script", { job: current.id }))
})

const statusHome = { parent: statusNode.parentNode, next: statusNode.nextSibling }
const againLead = "再分析一遍这条片子。"
const againLeadRun = "正在重新分析这条片子。"
let againToken = 0

function placeProgress(inAgain) {
  const slot = document.querySelector("#again-slot")
  if (inAgain) {
    if (slot && statusNode.parentNode !== slot) slot.append(statusNode)
    return
  }
  if (statusNode.parentNode !== statusHome.parent) {
    statusHome.parent.insertBefore(statusNode, statusHome.next)
  }
}

function fillAgainFacts(probe) {
  const root = document.querySelector("#again-facts")
  const duration = probe && Number(probe.duration) ? clock(probe.duration) : "—"
  const frame = probe && probe.width && probe.height ? `${probe.width}×${probe.height}` : "—"
  const rate = probe && probe.frameRate ? `每秒 ${probe.frameRate}` : "—"
  const rows = [["时长", duration], ["画面", frame], ["帧率", rate]]
  root.replaceChildren()
  for (const [label, value] of rows) {
    const cell = document.createElement("div")
    const name = document.createElement("span")
    name.textContent = label
    const body = document.createElement("strong")
    body.textContent = value
    cell.append(name, body)
    root.append(cell)
  }
}

function openAgain() {
  if (!current || !current.id) return
  againToken += 1
  const panel = document.querySelector("#again")
  panel.classList.remove("is-leaving")
  const source = current.source || ""
  const url = String(current.url || "").trim()
  const useFile = !!source
  const sourceName = source ? source.split(/[/\\]/).pop() : ""
  document.querySelector("#again-lead").textContent = againLead
  document.querySelector("#again-kind").textContent = useFile ? "用成片" : (url ? "用链接" : "原来的片子")
  document.querySelector("#again-title").textContent = projectName() || current.name || "这条片子"
  document.querySelector("#again-where").textContent = useFile
    ? sourceName
    : (url || "找不到原来的视频，没法重新分析。")
  fillAgainFacts(current.probe)
  const film = document.querySelector("#again-film")
  if (useFile) {
    const next = `pianxi://frame/?path=${encodeURIComponent(source)}`
    if (film.getAttribute("src") !== next) film.src = next
    film.hidden = false
  } else {
    film.pause()
    film.removeAttribute("src")
    film.hidden = true
  }
  document.querySelector("#again-step-download").hidden = useFile || !url
  document.querySelector("#again-plan").hidden = false
  document.querySelector("#again-plan-note").hidden = useFile || !url
  document.querySelector("#again-actions").hidden = false
  document.querySelector("#again-flow-hint").textContent = "确认之后按这个顺序重做"
  document.querySelector("#again-go").disabled = !useFile && !url
  placeProgress(false)
  statusNode.hidden = true
  resultNode.hidden = true
  panel.hidden = false
}

function beginAgainRun() {
  document.querySelector("#again-lead").textContent = againLeadRun
  document.querySelector("#again-plan").hidden = true
  document.querySelector("#again-plan-note").hidden = true
  document.querySelector("#again-actions").hidden = true
  document.querySelector("#again-flow-hint").textContent = "正在按这个顺序重做"
  placeProgress(true)
}

function closeAgain({ reveal = true } = {}) {
  const film = document.querySelector("#again-film")
  if (film) film.pause()
  const panel = document.querySelector("#again")
  if (!panel || panel.hidden) {
    if (reveal && current) resultNode.hidden = false
    return
  }
  const token = ++againToken
  const finish = () => {
    if (token !== againToken) return
    panel.hidden = true
    panel.classList.remove("is-leaving")
    placeProgress(false)
    if (reveal && current) {
      resultNode.hidden = false
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      if (!reduce) {
        resultNode.classList.add("is-returning")
        const done = (event) => {
          if (event.target !== resultNode) return
          resultNode.classList.remove("is-returning")
          resultNode.removeEventListener("animationend", done)
        }
        resultNode.addEventListener("animationend", done)
      }
    }
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    finish()
    return
  }
  panel.classList.add("is-leaving")
  const onEnd = (event) => {
    if (event.target !== panel || event.animationName !== "again-out") return
    panel.removeEventListener("animationend", onEnd)
    finish()
  }
  panel.addEventListener("animationend", onEnd)
}

function startAgain() {
  const name = projectName()
  if (!name) {
    showToast("先给这条片子起个名字。")
    return
  }
  const source = current && current.source
  const url = current && String(current.url || "").trim()
  if (source) run({ filePath: source })
  else if (url) run({ url })
  else showToast("找不到原来的视频，没法重新分析。")
}

document.querySelector("#again-cancel").addEventListener("click", () => {
  if (document.querySelector("#reanalyze").disabled) return
  closeAgain({ reveal: true })
})

document.querySelector("#again-go").addEventListener("click", startAgain)

document.querySelector("#reanalyze").addEventListener("click", () => {
  if (!current || !current.id) return
  if (document.querySelector("#reanalyze").disabled) return
  openAgain()
})

mapStage.addEventListener("wheel", (event) => {
  event.preventDefault()
  const next = Math.min(2.6, Math.max(0.12, view.scale * (event.deltaY < 0 ? 1.08 : 0.92)))
  view.scale = next
  applyView()
}, { passive: false })

let drag = null
mapStage.addEventListener("pointerdown", (event) => {
  drag = { x: event.clientX, y: event.clientY, ox: view.x, oy: view.y }
  mapStage.setPointerCapture(event.pointerId)
})
mapStage.addEventListener("pointermove", (event) => {
  if (!drag) return
  view.x = drag.ox + event.clientX - drag.x
  view.y = drag.oy + event.clientY - drag.y
  applyView()
})
mapStage.addEventListener("pointerup", () => { drag = null })
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  const again = document.querySelector("#again")
  if (again && !again.hidden && !document.querySelector("#reanalyze").disabled) closeAgain({ reveal: true })
  else if (!frameOverlay.hidden) closeFrame()
  else closeMap()
})

const frameOverlay = document.querySelector("#frame-overlay")
const frameImage = document.querySelector("#frame-original")

function openFrame(url, caption) {
  frameImage.src = url
  frameImage.alt = caption || "抽帧原图"
  document.querySelector("#frame-caption").textContent = caption || ""
  frameOverlay.hidden = false
}

function closeFrame() {
  frameOverlay.hidden = true
  frameImage.removeAttribute("src")
}

document.querySelector("#frame-close").addEventListener("click", closeFrame)
frameOverlay.addEventListener("click", (event) => {
  if (event.target === frameOverlay) closeFrame()
})

const requestedJob = new URLSearchParams(location.search).get("job")
if (requestedJob) document.querySelector("#page-title").textContent = "查看分析"
if (requestedJob) {
  window.pianxi.getJob(requestedJob).then((record) => {
    if (!record) {
      showError("找不到这次分析。")
      return
    }
    showResult(record)
  })
}
