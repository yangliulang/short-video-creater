const newButton = document.querySelector("#capture-new")
const stopAllButton = document.querySelector("#capture-stop-all")
const statusNode = document.querySelector("#capture-status")
const rowsNode = document.querySelector("#capture-rows")
const emptyNode = document.querySelector("#capture-empty")
const listNode = document.querySelector("#capture-list")
const libraryBar = document.querySelector("#capture-library-bar")
const selectAll = document.querySelector("#capture-select-all")
const selectCount = document.querySelector("#capture-select-count")
const selectDelete = document.querySelector("#capture-select-delete")
const selectSplit = document.querySelector("#capture-select-split")
const splitButton = document.querySelector("#capture-split")
const splitStatus = document.querySelector("#capture-split-status")
const splitOpen = document.querySelector("#capture-split-open")
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
const PLACEHOLDER = "贴一个抖音直播间链接"
const EMPTY_HINT = "先把直播间链接贴进框里。"

let painted = false
let pollTimer = 0
let busy = false
let view = null
let draftSerial = 1
let listSignature = ""
const picked = new Set()

function reasonText(reason) {
  if (reason === "bad-url") return "这里要填抖音直播间，或分享里的那条链接。"
  if (reason === "duplicate") return "这个直播间已经在录。"
  if (reason === "full") return "一次最多同时录 6 路。先停掉一路，再加。"
  if (reason === "busy") return "这一路还在录，先停止再删。"
  if (reason === "closed") return "这一路已经停了。"
  if (reason === "offline") return "这个直播间已经关播，先不录。"
  return "没有开始录。再试一次。"
}

function formatBytes(size) {
  const n = Number(size) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function formatDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes <= 0) return `${seconds} 秒`
  return `${minutes} 分 ${String(seconds).padStart(2, "0")} 秒`
}

function formatClock(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

function paintStatus(text, bad) {
  if (!statusNode) return
  statusNode.textContent = text || ""
  statusNode.classList.toggle("is-bad", !!bad)
}

function roomElapsed(room) {
  if (!room.startedAt) return 0
  const end = room.phase === "paused" ? (room.pausedAt || Date.now()) : Date.now()
  return Math.max(0, end - room.startedAt - (Number(room.pausedMs) || 0))
}

function roomLine(room) {
  if (room.phase === "stopping") return "正在把录到的声音写成文件。"
  if (room.phase === "paused") return `已暂停 ${formatClock(roomElapsed(room))}。点时间可以继续，或完成录制。`
  return ""
}

function recordButtonText(room) {
  if (room.phase === "checking") return "确认中"
  if (room.phase === "stopping") return "停下"
  return formatClock(roomElapsed(room))
}

function paintRecordButton(button, room) {
  if (!button) return
  const timed = room.phase === "recording" || room.phase === "paused"
  button.disabled = room.phase === "stopping"
  button.classList.toggle("is-live", room.phase === "recording")
  button.classList.toggle("is-paused", room.phase === "paused")
  button.title = timed ? "暂停或完成" : ""
  if (!timed) {
    button.textContent = recordButtonText(room)
    return
  }
  let dot = button.querySelector(".capture-rec")
  let clock = button.querySelector(".capture-clock")
  if (!dot || !clock) {
    button.textContent = ""
    dot = document.createElement("span")
    dot.className = "capture-rec"
    dot.setAttribute("aria-hidden", "true")
    clock = document.createElement("span")
    clock.className = "capture-clock"
    button.append(dot, clock)
  }
  clock.textContent = formatClock(roomElapsed(room))
}

function shakeEmpty(input) {
  if (!input) return
  const token = (input.hintToken || 0) + 1
  input.hintToken = token
  input.placeholder = EMPTY_HINT
  input.classList.remove("is-hint")
  void input.offsetWidth
  input.classList.add("is-hint")
  const done = () => {
    if (input.hintToken !== token) return
    input.classList.remove("is-hint")
    if (!input.value.trim()) input.placeholder = PLACEHOLDER
    input.removeEventListener("animationend", done)
    window.clearTimeout(input.hintTimer)
  }
  input.removeEventListener("animationend", input.hintDone)
  input.hintDone = done
  input.addEventListener("animationend", done)
  window.clearTimeout(input.hintTimer)
  input.hintTimer = window.setTimeout(done, reduced ? 900 : 520)
}

function setLineStatus(row, text, bad) {
  const node = row && row.querySelector(".capture-line-status")
  if (!node) return
  node.textContent = text || ""
  node.classList.toggle("is-bad", !!bad)
}

function lineCount() {
  return rowsNode ? rowsNode.querySelectorAll(".capture-line").length : 0
}

function addDraft(animate) {
  if (!rowsNode) return null
  const row = document.createElement("article")
  row.className = "capture-line"
  row.dataset.draft = String(draftSerial++)
  if (animate && !reduced) row.classList.add("is-entering")
  const top = document.createElement("div")
  top.className = "capture-line-top"
  const field = document.createElement("div")
  field.className = "capture-field"
  const input = document.createElement("input")
  input.type = "text"
  input.spellcheck = false
  input.autocomplete = "off"
  input.placeholder = PLACEHOLDER
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault()
      startDraft(row)
    }
  })
  const start = document.createElement("button")
  start.type = "button"
  start.textContent = "开始录制"
  start.addEventListener("click", () => startDraft(row))
  field.append(input, start)
  const drop = document.createElement("button")
  drop.type = "button"
  drop.className = "capture-drop"
  drop.textContent = "去掉"
  drop.addEventListener("click", () => askDropDraft(row))
  top.append(field, drop)
  const status = document.createElement("p")
  status.className = "capture-line-status"
  row.append(top, status)
  rowsNode.append(row)
  if (row.classList.contains("is-entering")) window.setTimeout(() => row.classList.remove("is-entering"), 1200)
  return row
}

function liveRow(room, animate) {
  const row = document.createElement("article")
  row.className = "capture-line"
  row.dataset.id = room.id
  row.dataset.phase = room.phase || ""
  if (animate && !reduced) row.classList.add("is-entering")
  const top = document.createElement("div")
  top.className = "capture-line-top"
  const field = document.createElement("div")
  field.className = "capture-field"
  const input = document.createElement("input")
  input.type = "text"
  input.readOnly = true
  input.value = room.url || ""
  const stop = document.createElement("button")
  stop.type = "button"
  stop.className = "capture-stop"
  paintRecordButton(stop, room)
  stop.addEventListener("click", () => onRecordClick(row))
  field.append(input, stop)
  top.append(field)
  const status = document.createElement("p")
  status.className = "capture-line-status"
  status.textContent = roomLine(room)
  row.append(top, status)
  if (row.classList.contains("is-entering")) window.setTimeout(() => row.classList.remove("is-entering"), 1200)
  return row
}

function syncRooms(rooms) {
  if (!rowsNode) return
  const items = Array.isArray(rooms) ? rooms : []
  const seen = new Set(items.map((room) => room.id))
  for (const row of [...rowsNode.querySelectorAll(".capture-line[data-id]")]) {
    if (!seen.has(row.dataset.id)) row.remove()
  }
  for (const room of items) {
    let row = rowsNode.querySelector(`.capture-line[data-id="${room.id}"]`)
    if (!row) {
      row = liveRow(room, painted)
      const firstDraft = rowsNode.querySelector(".capture-line[data-draft]")
      if (firstDraft) rowsNode.insertBefore(row, firstDraft)
      else rowsNode.append(row)
    } else {
      row.dataset.phase = room.phase || ""
      setLineStatus(row, roomLine(room), false)
      const stop = row.querySelector("button")
      if (stop) paintRecordButton(stop, room)
    }
  }
}

function trimDrafts() {
  if (!rowsNode) return
  const roomCount = rowsNode.querySelectorAll(".capture-line[data-id]").length
  let drafts = [...rowsNode.querySelectorAll(".capture-line[data-draft]")]
  while (roomCount + drafts.length > 6 && drafts.length) {
    const extra = drafts.pop()
    if (extra) extra.remove()
  }
  drafts = [...rowsNode.querySelectorAll(".capture-line[data-draft]")]
  if (roomCount < 6 && !drafts.length) addDraft(painted)
  drafts = [...rowsNode.querySelectorAll(".capture-line[data-draft]")]
  for (const draft of drafts) {
    const drop = draft.querySelector(".capture-drop")
    if (drop) drop.hidden = drafts.length < 2
  }
  if (newButton) newButton.disabled = roomCount + drafts.length >= 6
}

function paintList(items, arrived) {
  const rows = Array.isArray(items) ? items : []
  if (emptyNode) emptyNode.hidden = rows.length > 0
  if (!rows.length) picked.clear()
  if (listNode) listNode.hidden = rows.length === 0
  const signature = rows.map((item) => item.id).join("|")
  if (!arrived && signature === listSignature) {
    paintPickBar()
    return
  }
  listSignature = signature
  for (const id of [...picked]) {
    if (!rows.some((item) => item.id === id)) picked.delete(id)
  }
  const first = !painted
  if (!listNode) return
  listNode.replaceChildren()
  for (const item of rows) {
    const row = document.createElement("article")
    row.className = "capture-row"
    row.dataset.id = item.id
    if (picked.has(item.id)) row.classList.add("is-picked")
    if (!first && !reduced && arrived && item.id === arrived) row.classList.add("is-entering")
    const pick = document.createElement("input")
    pick.type = "checkbox"
    pick.className = "capture-pick"
    pick.checked = picked.has(item.id)
    pick.setAttribute("aria-label", `选择${item.name || "这段录音"}`)
    pick.addEventListener("change", () => {
      if (pick.checked) picked.add(item.id)
      else picked.delete(item.id)
      row.classList.toggle("is-picked", pick.checked)
      paintPickBar()
    })
    const copy = document.createElement("div")
    copy.className = "capture-copy"
    const title = document.createElement("strong")
    title.textContent = item.name || "一段录音"
    const meta = document.createElement("span")
    const length = item.endedAt && item.startedAt ? formatDuration(item.endedAt - item.startedAt) : ""
    meta.textContent = [length, formatBytes(item.bytes)].filter(Boolean).join(" · ")
    copy.append(title, meta)
    if (item.url) {
      const link = document.createElement("span")
      link.textContent = item.url
      copy.append(link)
    }
    const actions = document.createElement("div")
    actions.className = "capture-row-actions"
    if (item.url) {
      const again = document.createElement("button")
      again.type = "button"
      again.className = "capture-again"
      again.textContent = "继续录制"
      again.addEventListener("click", () => continueItem(item, again))
      actions.append(again)
    }
    const reveal = document.createElement("button")
    reveal.type = "button"
    reveal.textContent = "在访达里面打开"
    reveal.addEventListener("click", () => showFile(item.id))
    actions.append(reveal)
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "capture-delete"
    remove.textContent = "删掉"
    remove.addEventListener("click", () => askRemove([item]))
    actions.append(remove)
    row.append(pick, copy, actions)
    listNode.append(row)
    if (row.classList.contains("is-entering")) window.setTimeout(() => row.classList.remove("is-entering"), 1200)
  }
  paintPickBar()
}

function paintPickBar() {
  const rows = listNode ? [...listNode.querySelectorAll(".capture-row")] : []
  const count = rows.filter((row) => picked.has(row.dataset.id)).length
  if (libraryBar) libraryBar.hidden = rows.length === 0
  if (selectCount) selectCount.textContent = count ? `选了 ${count} 段` : ""
  if (selectDelete) selectDelete.disabled = count === 0
  if (selectSplit) selectSplit.disabled = count === 0 || (selectSplit.dataset.busy === "1")
  if (selectAll) {
    selectAll.checked = rows.length > 0 && count === rows.length
    selectAll.indeterminate = count > 0 && count < rows.length
  }
}

function apply(state, arrivedFile) {
  view = state || view
  syncRooms(view && view.rooms)
  trimDrafts()
  if (!listNode || !listNode.querySelector(".capture-row.is-leaving")) paintList(view && view.recordings, arrivedFile || "")
  painted = true
  const live = view && view.rooms && view.rooms.length
  if (stopAllButton) stopAllButton.hidden = !live || live < 2
  if (state && state.notice) paintStatus(state.notice, false)
  if (live && !pollTimer) pollTimer = window.setInterval(refresh, 1000)
  if (!live && pollTimer) {
    window.clearInterval(pollTimer)
    pollTimer = 0
  }
}

async function refresh() {
  if (!window.pianxi || !window.pianxi.captureState || busy) return
  try { apply(await window.pianxi.captureState()) } catch { /* 下一次再看 */ }
}

async function showFile(id) {
  if (!window.pianxi || !window.pianxi.revealCapture) return
  try {
    const result = await window.pianxi.revealCapture(id)
    if (result && result.ok === false) showToast("没有找到这段录音。")
  } catch {
    showToast("没有打开这段录音。")
  }
}

async function continueItem(item, button) {
  if (!item || !item.url || !window.pianxi || !window.pianxi.startCapture) return
  if (button) button.disabled = true
  try {
    const state = await window.pianxi.startCapture(item.url)
    apply(state)
    if (!state.ok) paintStatus(reasonText(state.reason), true)
    else paintStatus("", false)
  } catch {
    paintStatus("没有开始录。再试一次。", true)
  }
  if (button && button.isConnected) button.disabled = false
}

function askDropDraft(row) {
  const dialog = document.getElementById("capture-delete")
  const title = document.getElementById("capture-delete-title")
  const copy = document.getElementById("capture-delete-copy")
  const cancel = document.getElementById("capture-delete-cancel")
  const go = document.getElementById("capture-delete-go")
  const drafts = rowsNode ? rowsNode.querySelectorAll(".capture-line[data-draft]").length : 0
  if (!row || drafts < 2 || !dialog || !copy || !cancel || !go || dialog.dataset.open === "1") return
  const input = row.querySelector("input")
  const text = input ? input.value.trim() : ""
  if (title) title.textContent = "去掉这一条"
  copy.textContent = text ? "这一条还没开始录。去掉之后，框里的链接也不留。" : "这一条还是空的。去掉之后要再新建。"
  go.textContent = "去掉这一条"
  window.clearTimeout(dialog.hideTimer)
  dialog.dataset.open = "1"
  dialog.hidden = false
  const finish = (drop) => {
    dialog.classList.remove("is-open")
    delete dialog.dataset.open
    window.clearTimeout(dialog.hideTimer)
    dialog.hideTimer = window.setTimeout(() => { dialog.hidden = true }, reduced ? 0 : 220)
    dialog.removeEventListener("click", onClick)
    document.removeEventListener("keydown", onKey)
    if (!drop || !row.isConnected) return
    row.classList.add("is-leaving")
    window.setTimeout(() => {
      row.remove()
      trimDrafts()
    }, reduced ? 0 : 300)
  }
  const onClick = (event) => {
    if (event.target === cancel) finish(false)
    else if (event.target === go) finish(true)
    else if (event.target === dialog) finish(false)
  }
  const onKey = (event) => {
    if (event.key === "Escape") finish(false)
  }
  dialog.addEventListener("click", onClick)
  document.addEventListener("keydown", onKey)
  window.requestAnimationFrame(() => dialog.classList.add("is-open"))
}

function askRemove(items) {
  const list = (Array.isArray(items) ? items : [items]).filter(Boolean)
  const dialog = document.getElementById("capture-delete")
  const title = document.getElementById("capture-delete-title")
  const copy = document.getElementById("capture-delete-copy")
  const cancel = document.getElementById("capture-delete-cancel")
  const go = document.getElementById("capture-delete-go")
  if (!list.length || !dialog || !copy || !cancel || !go || dialog.dataset.open === "1") return
  const many = list.length > 1
  if (title) title.textContent = many ? "删掉所选录音" : "删掉这段录音"
  copy.textContent = many
    ? `这 ${list.length} 段会从电脑上删掉。`
    : `「${list[0].name || "这段录音"}」会从电脑上删掉。`
  go.textContent = many ? `删掉这 ${list.length} 段录音` : "删掉这段录音"
  window.clearTimeout(dialog.hideTimer)
  dialog.dataset.open = "1"
  dialog.hidden = false
  const finish = (remove) => {
    dialog.classList.remove("is-open")
    delete dialog.dataset.open
    window.clearTimeout(dialog.hideTimer)
    dialog.hideTimer = window.setTimeout(() => { dialog.hidden = true }, reduced ? 0 : 220)
    dialog.removeEventListener("click", onClick)
    document.removeEventListener("keydown", onKey)
    if (remove) dropItems(list)
  }
  const onClick = (event) => {
    if (event.target === cancel) finish(false)
    else if (event.target === go) finish(true)
    else if (event.target === dialog) finish(false)
  }
  const onKey = (event) => {
    if (event.key === "Escape") finish(false)
  }
  dialog.addEventListener("click", onClick)
  document.addEventListener("keydown", onKey)
  window.requestAnimationFrame(() => dialog.classList.add("is-open"))
}

async function dropItems(items) {
  const wait = reduced ? 0 : 300
  const rows = items.map((item) => listNode && listNode.querySelector(`.capture-row[data-id="${item.id}"]`)).filter(Boolean)
  for (const row of rows) row.classList.add("is-leaving")
  busy = true
  let state = null
  try {
    for (const item of items) {
      state = await window.pianxi.removeCapture(item.id)
      picked.delete(item.id)
    }
  } catch {
    for (const row of rows) row.classList.remove("is-leaving")
    showToast("没有删掉。再试一次。")
    busy = false
    return
  }
  await new Promise((resolve) => window.setTimeout(resolve, wait))
  for (const row of rows) row.classList.remove("is-leaving")
  busy = false
  if (state && state.reason === "busy") paintStatus(reasonText("busy"), true)
  apply(state || view)
}

async function startDraft(row) {
  if (!window.pianxi || !window.pianxi.startCapture || !row) return
  const input = row.querySelector("input")
  const button = row.querySelector(".capture-field button")
  const text = input ? input.value.trim() : ""
  if (!text) {
    setLineStatus(row, "", false)
    shakeEmpty(input)
    return
  }
  if (button) button.disabled = true
  try {
    const state = await window.pianxi.startCapture(text)
    if (!state.ok) {
      apply(state)
      setLineStatus(row, reasonText(state.reason), true)
    } else {
      if (input) input.value = ""
      setLineStatus(row, "", false)
      apply(state)
      paintStatus("", false)
    }
  } catch {
    setLineStatus(row, "没有开始录。再试一次。", true)
  }
  if (button && button.isConnected) {
    button.disabled = false
    button.textContent = "开始录制"
  }
}

function askPause(id, row) {
  const dialog = document.getElementById("capture-pause")
  const copy = document.getElementById("capture-pause-copy")
  const cancel = document.getElementById("capture-pause-cancel")
  const go = document.getElementById("capture-pause-go")
  const done = document.getElementById("capture-pause-done")
  if (!dialog || !cancel || !go || !done || dialog.dataset.open === "1") return
  const paused = row && row.dataset.phase === "paused"
  if (copy) copy.textContent = paused ? "可以继续录，也可以完成并留下已经录到的。" : "可以暂停，也可以完成并留下已经录到的。"
  go.textContent = paused ? "继续" : "暂停"
  window.clearTimeout(dialog.hideTimer)
  dialog.dataset.open = "1"
  dialog.hidden = false
  const finish = (action) => {
    dialog.classList.remove("is-open")
    delete dialog.dataset.open
    window.clearTimeout(dialog.hideTimer)
    dialog.hideTimer = window.setTimeout(() => { dialog.hidden = true }, reduced ? 0 : 220)
    dialog.removeEventListener("click", onClick)
    document.removeEventListener("keydown", onKey)
    if (action === "pause") {
      if (paused) resumeRoom(id)
      else pauseRoom(id)
    } else if (action === "done") stopRoom(id, row)
  }
  const onClick = (event) => {
    if (event.target === cancel) finish(false)
    else if (event.target === go) finish("pause")
    else if (event.target === done) finish("done")
    else if (event.target === dialog) finish(false)
  }
  const onKey = (event) => {
    if (event.key === "Escape") finish(false)
  }
  dialog.addEventListener("click", onClick)
  document.addEventListener("keydown", onKey)
  window.requestAnimationFrame(() => dialog.classList.add("is-open"))
}

function onRecordClick(row) {
  const id = row && row.dataset.id
  if (!id || row.dataset.phase === "stopping") return
  askPause(id, row)
}

async function pauseRoom(id) {
  if (!window.pianxi || !window.pianxi.pauseCapture) return
  try {
    apply(await window.pianxi.pauseCapture(id))
  } catch {
    paintStatus("这一路还没暂停。再点一次。", true)
  }
}

async function resumeRoom(id) {
  if (!window.pianxi || !window.pianxi.resumeCapture) return
  try {
    apply(await window.pianxi.resumeCapture(id))
  } catch {
    paintStatus("这一路还没继续。再点一次。", true)
  }
}

async function stopRoom(id, row) {
  if (!window.pianxi || !window.pianxi.stopCapture) return
  if (row) row.classList.add("is-leaving")
  const button = row && row.querySelector("button")
  if (button) button.disabled = true
  busy = true
  let state = null
  try {
    state = await window.pianxi.stopCapture(id)
  } catch {
    if (row) row.classList.remove("is-leaving")
    paintStatus("这一路还没停下来。再点一次停止。", true)
    busy = false
    return
  }
  if (!reduced) await new Promise((resolve) => window.setTimeout(resolve, 300))
  busy = false
  apply(state, state && state.savedId)
  paintStatus(state && state.notice ? state.notice : "", state && state.notice && state.notice.indexOf("没有") >= 0)
}

if (newButton) {
  newButton.addEventListener("click", () => {
    if (lineCount() >= 6) return
    addDraft(painted)
    trimDrafts()
    const drafts = rowsNode ? [...rowsNode.querySelectorAll(".capture-line[data-draft] input")] : []
    const last = drafts[drafts.length - 1]
    if (last) last.focus()
  })
}

if (stopAllButton) {
  stopAllButton.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.stopCapture || busy) return
    busy = true
    for (const row of rowsNode ? [...rowsNode.querySelectorAll(".capture-line[data-id]")] : []) row.classList.add("is-leaving")
    paintStatus("正在把这几路停下。", false)
    try {
      const state = await window.pianxi.stopCapture("")
      if (!reduced) await new Promise((resolve) => window.setTimeout(resolve, 300))
      apply(state)
      paintStatus("这几路都停下了。录到声音的留在下面。", false)
    } catch {
      paintStatus("还没有全部停下。再点一次。", true)
    }
    busy = false
  })
}

function paintSplit(text, bad) {
  if (!splitStatus) return
  splitStatus.textContent = text || ""
  splitStatus.classList.toggle("is-bad", !!bad)
}

if (window.pianxi && window.pianxi.onSplitProgress) {
  window.pianxi.onSplitProgress((payload) => {
    if (!payload) return
    if (payload.phase === "listen") paintSplit(`正在听「${payload.name}」里的停顿。`, false)
    if (payload.phase === "scan") paintSplit(`正在看「${payload.name}」，${payload.index} / ${payload.total}。`, false)
    if (payload.phase === "cut") paintSplit(`正在把「${payload.name}」切成第 ${payload.piece} 段。`, false)
  })
}

if (splitButton) {
  splitButton.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.splitCaptures || splitButton.disabled) return
    splitButton.disabled = true
    try {
      const result = await window.pianxi.splitCaptures()
      if (!result || result.ok === false) {
        const reason = result && result.reason
        if (reason === "cancel") paintSplit("没有选文件夹，先不切。", false)
        else if (reason === "empty") paintSplit("这个文件夹里没有找到音频。", true)
        else if (reason === "busy") paintSplit("正在切，等这一轮完。", true)
        else if (reason === "no-ffmpeg") paintSplit("这台电脑没有找到切声音用的程序。", true)
        else paintSplit("没有切完。再试一次。", true)
      } else if (!result.clips) {
        paintSplit("扫过了，没有切出连续说话的段落。", true)
        if (splitOpen) splitOpen.hidden = true
      } else {
        paintSplit(`切出了 ${result.clips} 段，放在所选文件夹里的「切出来的」。`, false)
        if (splitOpen) splitOpen.hidden = false
      }
    } catch {
      paintSplit("没有切完。再试一次。", true)
    }
    splitButton.disabled = false
  })
}

function pickedItems() {
  const rows = (view && view.recordings) || []
  return rows.filter((item) => picked.has(item.id))
}

if (selectAll) {
  selectAll.addEventListener("change", () => {
    const on = selectAll.checked
    for (const row of listNode ? [...listNode.querySelectorAll(".capture-row")] : []) {
      const box = row.querySelector(".capture-pick")
      if (box) box.checked = on
      if (on) picked.add(row.dataset.id)
      else picked.delete(row.dataset.id)
      row.classList.toggle("is-picked", on)
    }
    paintPickBar()
  })
}

if (selectDelete) {
  selectDelete.addEventListener("click", () => {
    const items = pickedItems()
    if (!items.length) return
    askRemove(items)
  })
}

if (selectSplit) {
  selectSplit.addEventListener("click", async () => {
    const ids = [...picked]
    if (!ids.length || !window.pianxi || !window.pianxi.splitPicked || selectSplit.dataset.busy === "1") return
    selectSplit.dataset.busy = "1"
    selectSplit.disabled = true
    if (splitOpen) splitOpen.hidden = true
    paintSplit(`正在切选中的 ${ids.length} 段。`, false)
    try {
      const result = await window.pianxi.splitPicked(ids)
      if (!result || result.ok === false) {
        const reason = result && result.reason
        if (reason === "empty") paintSplit("没有找到这些录音。", true)
        else if (reason === "busy") paintSplit("正在切，等这一轮完。", true)
        else if (reason === "no-ffmpeg") paintSplit("这台电脑没有找到切声音用的程序。", true)
        else paintSplit("没有切完。再试一次。", true)
      } else if (!result.clips) {
        paintSplit("扫过了，没有切出连续说话的段落。", true)
      } else {
        paintSplit(`切出了 ${result.clips} 段，放在「直播录音 / 切出来的」。`, false)
        if (splitOpen) splitOpen.hidden = false
      }
    } catch {
      paintSplit("没有切完。再试一次。", true)
    }
    delete selectSplit.dataset.busy
    paintPickBar()
  })
}

if (splitOpen) {
  splitOpen.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.openSplitFolder) return
    try {
      const result = await window.pianxi.openSplitFolder()
      if (!result || result.ok === false) paintSplit("还没有切出来的声音。", true)
    } catch {
      paintSplit("没有打开切出来的文件夹。", true)
    }
  })
}

// 切到别的页面时不停止。录制留在主进程里继续，再进来用下面的状态把每一路画回来。关掉整个应用时才收尾。
if (window.pianxi && window.pianxi.captureState) {
  window.pianxi.captureState().then((state) => apply(state)).catch(() => apply(null))
} else {
  apply(null)
}
