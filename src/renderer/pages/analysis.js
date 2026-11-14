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
  document.querySelector("#meta").textContent =
    `${clock(probe.duration)} · ${probe.width || "?"}×${probe.height || "?"} · 每秒 ${probe.frameRate || "?"} 帧`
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
  document.querySelector("h1").textContent = shown
  document.querySelector("#intro").textContent = `${shown} 的分析结果。可以先重新分析，再从右边进入二创。`
  document.querySelector("#intake").hidden = true
  document.querySelector("#source-name").textContent = sourceName
  document.querySelector("#source-preview").src = (record.frames && record.frames[0] && record.frames[0].url) || ""
  const lines = document.querySelector("#lines")
  lines.replaceChildren()
  if (record.transcriptError) {
    const item = document.createElement("li")
    item.textContent = `转写没有完成：${record.transcriptError}`
    lines.append(item)
  } else if (!(record.lines || []).length) {
    const item = document.createElement("li")
    item.textContent = "没有识别到口播。"
    lines.append(item)
  } else {
    for (const line of record.lines) {
      const item = document.createElement("li")
      item.className = "spoken-line"
      const head = document.createElement("div")
      head.className = "spoken-line-head"
      const time = document.createElement("time")
      time.textContent = line.end != null ? `${clock(line.start)} – ${clock(line.end)}` : clock(line.start)
      head.append(time)
      if (line.frame) {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "view-frame"
        button.dataset.icon = "eye"
        button.textContent = "查看原图"
        mountIcons(button)
        button.addEventListener("click", () => openFrame(line.frame, time.textContent))
        head.append(button)
      }
      const fields = document.createElement("div")
      fields.className = "spoken-fields"
      const addField = (label, value, className) => {
        const name = document.createElement("span")
        name.className = "spoken-label"
        name.textContent = label
        const body = document.createElement("p")
        body.className = className
        body.textContent = value
        fields.append(name, body)
      }
      addField("文案", line.text || "这一句没有识别到字。", "spoken-copy")
      addField("故事", line.story || "这一段还没有故事。", "line-story")
      item.append(head, fields)
      lines.append(item)
    }
  }
  renderReview(record.review)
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
  const again = document.querySelector("#reanalyze")
  again.hidden = !record.id
  document.querySelector("#edit-script").hidden = !record.id
  resultNode.hidden = false
  showMap(mapMode || "analysis")
}

function renderReview(review) {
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
  const group = (title, items, kind) => {
    const block = document.createElement("div")
    block.className = kind
    const heading = document.createElement("h4")
    heading.textContent = title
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
  root.append(group("优点", strengths, "review-good"), group("缺点", weaknesses, "review-bad"))
}

function projectName() {
  return document.querySelector("#project-name").value.trim()
}

const analysisProgress = mountAnalysisProgress(statusNode)

async function run(input) {
  showError("")
  setBusy(true)
  const hadResult = !resultNode.hidden
  if (hadResult) resultNode.hidden = true
  analysisProgress.reset(!!input.url)
  try {
    const record = await window.pianxi.analyze({ ...input, name: projectName() })
    analysisProgress.finish()
    showResult(record)
    if (record.id) {
      const state = history.state && typeof history.state === "object" ? history.state : {}
      history.replaceState(state, "", pageHref("analysis", { job: record.id }))
    }
    analysisProgress.hide()
  } catch (error) {
    analysisProgress.hide()
    if (hadResult && current) resultNode.hidden = false
    showError(error.message || String(error))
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
    document.querySelector("#intro").textContent = `${current.name || sourceName} 的分析结果。可以先重新分析，再从右边进入二创。`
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

const mapPreview = document.querySelector("#map-preview")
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
  return frameMarkdown(raw)
}

function showMap(mode) {
  mapMode = mode
  renderMindmap(mapPreview, markdownFor(mode))
  document.querySelector("#map-label").textContent = mode === "timeline" ? "分镜" : "分析稿"
  document.querySelector("#map-title").textContent = mode === "timeline" ? "分镜" : "分析图"
  document.querySelector("#show-timeline").classList.toggle("active", mode === "timeline")
  document.querySelector("#show-analysis").classList.toggle("active", mode === "analysis")
  requestAnimationFrame(() => {
    view = fitMindmap(mapPreview) || view
  })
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

mapPreview.addEventListener("click", openMap)
document.querySelector("#open-map").addEventListener("click", openMap)
document.querySelector("#map-close").addEventListener("click", closeMap)
document.querySelector("#map-fit").addEventListener("click", () => {
  view = fitMindmap(mapStage) || view
})
document.querySelector("#show-analysis").addEventListener("click", () => showMap("analysis"))
document.querySelector("#show-timeline").addEventListener("click", () => showMap("timeline"))
document.querySelector("#open-source").addEventListener("click", () => {
  if (!current) return
  const file = mapMode === "timeline" ? current.timelinePath : current.analysisPath
  if (file) window.pianxi.openFile(file)
})
document.querySelector("#source-card").addEventListener("click", () => {
  if (current && current.source) window.pianxi.openFile(current.source)
})
document.querySelector("#edit-script").addEventListener("click", () => {
  if (!current || !current.id) return
  location.assign(pageHref("script", { job: current.id }))
})

let againPop = null

function closeAgain() {
  if (againPop) againPop.remove()
  againPop = null
}

function placeAgain(anchor) {
  if (!againPop || !anchor.isConnected) {
    closeAgain()
    return
  }
  const rect = anchor.getBoundingClientRect()
  const gap = 8
  const width = Math.min(280, window.innerWidth - 16)
  againPop.style.width = `${width}px`
  const height = againPop.offsetHeight
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  let top = rect.top - height - gap
  const below = top < 8
  if (below) top = rect.bottom + gap
  againPop.style.left = `${left}px`
  againPop.style.top = `${top}px`
  againPop.classList.toggle("is-below", below)
  againPop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
}

function askReanalyze(anchor) {
  closeAgain()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  const text = document.createElement("p")
  text.textContent = "再分析一遍这条片子？口播会按一句完整的话重新切开。调用模型之前，仍会先告诉你费用。"
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "取消"
  cancel.addEventListener("click", (event) => {
    event.stopPropagation()
    closeAgain()
  })
  const go = document.createElement("button")
  go.type = "button"
  go.textContent = "重新分析"
  go.addEventListener("click", (event) => {
    event.stopPropagation()
    closeAgain()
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
  })
  choice.append(cancel, go)
  pop.append(text, choice)
  document.body.append(pop)
  againPop = pop
  placeAgain(anchor)
}

document.querySelector("#reanalyze").addEventListener("click", (event) => {
  event.stopPropagation()
  if (!current || !current.id) return
  askReanalyze(event.currentTarget)
})

document.addEventListener("click", (event) => {
  if (!againPop || againPop.contains(event.target) || event.target.closest("#reanalyze")) return
  closeAgain()
})

window.addEventListener("resize", () => {
  const anchor = document.querySelector("#reanalyze")
  if (againPop && anchor) placeAgain(anchor)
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
  if (againPop) closeAgain()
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
const requestedClip = new URLSearchParams(location.search).get("clip")
if (!requestedJob && requestedClip) {
  window.pianxi.watchClip(requestedClip).then((clip) => {
    if (!clip || !clip.file) {
      showError("找不到这条已下载的视频。")
      return
    }
    const name = document.querySelector("#project-name")
    name.value = (clip.title || clip.accountName || "监控视频").slice(0, 80)
    run({ filePath: clip.file })
  }).catch((error) => {
    showError(error.message || "这条视频没有打开。")
  })
}
if (requestedJob) {
  window.pianxi.getJob(requestedJob).then((record) => {
    if (!record) {
      showError("找不到这次分析。")
      return
    }
    showResult(record)
  })
}
