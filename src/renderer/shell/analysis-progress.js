const ANALYSIS_LABELS = {
  prepare: "准备",
  download: "下载视频",
  probe: "读取画面",
  boundaries: "查找变化",
  frames: "抽帧",
  transcript: "转写口播",
  story: "写故事和优缺点",
  write: "写入分析稿",
}

const ANALYSIS_ORDER = ["probe", "boundaries", "frames", "transcript", "story", "write"]

function stageFromText(text) {
  const label = String(text || "")
  if (/下载/.test(label)) return "download"
  if (/抽帧/.test(label)) return "frames"
  if (/转写/.test(label)) return "transcript"
  if (/人物|场景|故事|模型/.test(label)) return "story"
  if (/变化|查找/.test(label)) return "boundaries"
  if (/时长|读取/.test(label)) return "probe"
  if (/写入|分析稿/.test(label)) return "write"
  if (/准备/.test(label)) return "prepare"
  return ""
}

function mountAnalysisProgress(root) {
  let order = ANALYSIS_ORDER.slice()
  let steps = {}

  function reset(withDownload) {
    order = withDownload ? ["download", ...ANALYSIS_ORDER] : ANALYSIS_ORDER.slice()
    steps = {}
    root.hidden = false
    render()
  }

  function ensure(id) {
    if (order.includes(id)) return
    if (id === "prepare" || id === "download") order.unshift(id)
    else order.push(id)
  }

  function update(event) {
    const item = typeof event === "string" ? { label: String(event || "") } : (event || {})
    const id = item.id || stageFromText(item.label) || "prepare"
    ensure(id)
    const index = order.indexOf(id)
    order.forEach((stepId, place) => {
      if (place >= index) return
      const previous = steps[stepId] || {}
      steps[stepId] = {
        ratio: 1,
        phase: "done",
        detail: previous.keep ? previous.detail : "",
        keep: !!previous.keep,
        label: previous.label || ANALYSIS_LABELS[stepId] || stepId,
      }
    })
    const ratio = item.ratio == null || item.ratio === "" ? null : Math.max(0, Math.min(1, Number(item.ratio)))
    steps[id] = {
      ratio,
      phase: "active",
      detail: item.detail || (!item.id && id === "prepare" ? item.label : ""),
      keep: !!item.keep,
      model: !!item.model,
      current: Number(item.current) || 0,
      total: Number(item.total) || 0,
      label: item.label || ANALYSIS_LABELS[id] || id,
      confirm: item.confirm || null,
    }
    root.hidden = false
    render()
  }

  function finish() {
    order.forEach((id) => {
      const previous = steps[id] || {}
      steps[id] = {
        ratio: 1,
        phase: "done",
        detail: previous.keep ? previous.detail : "",
        keep: !!previous.keep,
        label: previous.label || ANALYSIS_LABELS[id] || id,
      }
    })
    render()
  }

  function hide() {
    root.hidden = true
    root.replaceChildren()
    steps = {}
  }

  function render() {
    const list = document.createElement("ol")
    list.className = "analysis-progress-list"
    for (const id of order) {
      const step = steps[id] || { phase: "wait", ratio: 0, label: ANALYSIS_LABELS[id] }
      const row = document.createElement("li")
      row.className = `analysis-step is-${step.phase || "wait"}`
      if (step.model && step.phase === "active") row.classList.add("is-model")
      const label = document.createElement("span")
      label.className = "analysis-step-label"
      label.textContent = step.label || ANALYSIS_LABELS[id] || id
      const bar = document.createElement("span")
      bar.className = "analysis-bar"
      bar.setAttribute("role", "progressbar")
      bar.setAttribute("aria-valuemin", "0")
      bar.setAttribute("aria-valuemax", "100")
      bar.setAttribute("aria-label", label.textContent)
      const fill = document.createElement("span")
      if (step.phase === "done" || step.ratio === 1) {
        fill.style.width = "100%"
        bar.setAttribute("aria-valuenow", "100")
      } else if (step.phase === "active" && step.ratio == null) {
        fill.className = "is-slip"
        bar.setAttribute("aria-valuetext", "进行中")
      } else if (step.phase === "active") {
        const percent = Math.round(Number(step.ratio) * 100)
        fill.style.width = `${percent}%`
        bar.setAttribute("aria-valuenow", String(percent))
      }
      bar.append(fill)
      const count = document.createElement("span")
      count.className = "analysis-step-count"
      count.textContent = step.total ? `${step.current || 0}/${step.total}` : ""
      const inline = root.id === "piece-progress"
      const detailNote = () => {
        const note = document.createElement("p")
        note.className = "analysis-step-note"
        note.textContent = step.detail || ""
        return note
      }
      if (step.confirm && step.phase === "active") {
        const box = document.createElement("div")
        box.className = "analysis-confirm"
        const more = document.createElement("p")
        more.className = "analysis-step-note"
        more.textContent = step.confirm.breakdown || ""
        const actions = document.createElement("div")
        actions.className = "analysis-confirm-actions"
        const go = document.createElement("button")
        go.type = "button"
        go.textContent = "继续分析"
        const skip = document.createElement("button")
        skip.type = "button"
        skip.className = "analysis-skip"
        skip.textContent = "先不调用模型"
        const choose = (ok) => {
          go.disabled = true
          skip.disabled = true
          if (window.pianxi && window.pianxi.confirmAnalysis) {
            window.pianxi.confirmAnalysis(step.confirm.requestId, ok)
          }
        }
        go.addEventListener("click", () => choose(true))
        skip.addEventListener("click", () => choose(false))
        actions.append(go, skip)
        if (inline) {
          row.append(label, bar, count)
          if (step.detail) box.prepend(detailNote())
          box.append(more, actions)
        } else {
          const note = detailNote()
          box.append(note, more, actions)
          row.append(label, bar, count)
        }
        row.append(box)
      } else if (step.detail && (step.phase === "active" || step.keep)) {
        const note = detailNote()
        if (inline) row.append(label, note, bar, count)
        else row.append(label, bar, count, note)
      } else if (inline) {
        row.append(label, bar, count)
      } else {
        row.append(label, bar, count)
      }
      list.append(row)
    }
    root.replaceChildren(list)
  }

  return { reset, update, finish, hide }
}
