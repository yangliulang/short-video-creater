const listNode = document.querySelector("#log-list")
const emptyNode = document.querySelector("#log-empty")
const toolsNode = document.querySelector("#log-tools")
const fromNode = document.querySelector("#log-from")
const toNode = document.querySelector("#log-to")
const anyButton = document.querySelector("#log-any")
const dropButton = document.querySelector("#log-drop")
const clearButton = document.querySelector("#log-clear")
const detail = document.querySelector("#log-detail")
const detailCard = document.querySelector("#log-detail-card")
const detailClose = document.querySelector("#log-detail-close")
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
const LOG_PAGE = 24
let opened = false
let allRows = []
let rows = []
let rangeFrom = ""
let rangeTo = ""
const picked = new Set()
let detailId = ""
let painted = 0
let moreNode = null
let moreWatch = null

function dayKey(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (value) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function clock(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (value) => String(value).padStart(2, "0")
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function duration(ms) {
  const value = Number(ms) || 0
  if (value <= 0) return ""
  if (value < 1000) return `${value} 毫秒`
  return `${(value / 1000).toFixed(1)} 秒`
}

function field(label, value) {
  const text = String(value || "").trim()
  if (!text) return null
  const row = document.createElement("div")
  const title = document.createElement("dt")
  title.textContent = label
  const body = document.createElement("dd")
  body.textContent = text
  row.append(title, body)
  return row
}

function inRange(iso) {
  const day = dayKey(iso)
  if (!day) return !rangeFrom && !rangeTo
  if (rangeFrom && day < rangeFrom) return false
  if (rangeTo && day > rangeTo) return false
  return true
}

function syncPick() {
  const visible = new Set(rows.map((item) => item.id))
  for (const id of picked) if (!visible.has(id)) picked.delete(id)
  dropButton.hidden = picked.size === 0
  dropButton.textContent = picked.size ? `删除所选 ${picked.size}` : "删除所选"
  clearButton.hidden = rows.length === 0
  anyButton.hidden = !rangeFrom && !rangeTo
}

function logCard(item, index) {
  const card = document.createElement("article")
  card.className = item.ok ? "log-card" : "log-card is-fail"
  card.dataset.index = String(index)
  card.dataset.id = item.id || ""
  card.tabIndex = 0
  card.setAttribute("role", "button")
  card.setAttribute("aria-label", `查看${item.name || "这条记录"}发给接口的内容`)
  const head = document.createElement("header")
  const check = document.createElement("label")
  check.className = "record-check"
  const input = document.createElement("input")
  input.type = "checkbox"
  input.checked = picked.has(item.id)
  input.setAttribute("aria-label", `选中${item.name || "这条记录"}`)
  input.addEventListener("click", (event) => event.stopPropagation())
  input.addEventListener("change", () => {
    if (input.checked) picked.add(item.id)
    else picked.delete(item.id)
    syncPick()
  })
  check.append(input)
  const name = document.createElement("strong")
  name.textContent = item.name || "远程调用"
  const badge = document.createElement("span")
  badge.className = "log-badge"
  badge.textContent = item.ok ? "成功" : "失败"
  const time = document.createElement("time")
  time.dateTime = item.at || ""
  time.textContent = clock(item.at)
  const drop = document.createElement("button")
  drop.type = "button"
  drop.className = "record-drop"
  drop.dataset.icon = "trash"
  drop.textContent = "删除"
  drop.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    askRemove([item], drop, `删掉这条日志？「${item.name || "这条记录"}」就看不到了。`, "删掉这条")
  })
  const opener = document.createElement("span")
  opener.className = "log-open"
  opener.textContent = "详情"
  head.append(check, name, badge, time, drop, opener)
  const summary = document.createElement("p")
  summary.className = "log-detail"
  summary.textContent = item.detail || (item.ok ? "完成了" : "没有完成")
  const facts = document.createElement("dl")
  for (const row of [
    field("接口", item.endpoint),
    field("模型", item.model),
    field("状态", item.status ? String(item.status) : ""),
    field("耗时", duration(item.ms)),
    field("附注", item.note),
  ]) {
    if (row) facts.append(row)
  }
  card.append(head, summary, facts)
  mountIcons(card)
  return card
}

function placeLogSentinel() {
  if (painted >= rows.length) {
    if (moreNode) {
      if (moreWatch) moreWatch.unobserve(moreNode)
      moreNode.remove()
    }
    return
  }
  if (!moreNode) {
    moreNode = document.createElement("div")
    moreNode.className = "log-more"
    moreNode.setAttribute("aria-hidden", "true")
  }
  listNode.append(moreNode)
  if (!moreWatch && typeof IntersectionObserver === "function") {
    moreWatch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) appendLogs()
    }, { root: listNode, rootMargin: "360px 0px" })
  }
  if (moreWatch) moreWatch.observe(moreNode)
}

function appendLogs() {
  if (appendLogs.busy || painted >= rows.length) {
    placeLogSentinel()
    return
  }
  appendLogs.busy = true
  let pages = 0
  while (painted < rows.length && pages < 8) {
    const batch = rows.slice(painted, painted + LOG_PAGE)
    const fragment = document.createDocumentFragment()
    batch.forEach((item, offset) => fragment.append(logCard(item, painted + offset)))
    if (moreNode && moreNode.parentNode === listNode) listNode.insertBefore(fragment, moreNode)
    else listNode.append(fragment)
    painted += batch.length
    pages += 1
    if (listNode.scrollHeight > listNode.clientHeight + 360) break
  }
  placeLogSentinel()
  appendLogs.busy = false
}

function paintFiltered() {
  const arrive = opened
  opened = true
  rows = allRows.filter((item) => inRange(item.at))
  syncPick()
  painted = 0
  if (moreWatch && moreNode) moreWatch.unobserve(moreNode)
  listNode.classList.remove("is-leaving", "is-filtered-empty")
  listNode.replaceChildren()
  if (!allRows.length) {
    toolsNode.hidden = true
    emptyNode.hidden = false
    listNode.hidden = true
    emptyNode.classList.toggle("is-entering", arrive && !reduced)
    closeDetail(true)
    return
  }
  toolsNode.hidden = false
  emptyNode.hidden = true
  emptyNode.classList.remove("is-entering")
  listNode.hidden = false
  if (detailId && !rows.some((item) => item.id === detailId)) closeDetail(true)
  if (!rows.length) {
    listNode.classList.add("is-filtered-empty")
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("div")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "log"
    const text = document.createElement("p")
    text.textContent = "这段时间没有日志。"
    empty.append(mark, text)
    listNode.append(empty)
    if (typeof mountIcons === "function") mountIcons(empty)
    return
  }
  if (typeof syncPageHead === "function") syncPageHead()
  listNode.scrollTop = 0
  appendLogs()
}

function render(items) {
  allRows = Array.isArray(items) ? items : []
  paintFiltered()
}

async function load() {
  try {
    render(await window.pianxi.listRemoteLogs())
  } catch (error) {
    emptyNode.hidden = false
    listNode.hidden = true
    const text = emptyNode.querySelector("p")
    if (text) text.textContent = error && error.message ? error.message : "日志没有打开。"
  }
}

let confirmPop = null
let confirmAnchor = null

function closeConfirm() {
  if (confirmPop) confirmPop.remove()
  confirmPop = null
  confirmAnchor = null
}

function askRemove(items, anchor, message, confirmLabel) {
  const batch = (items || []).filter((item) => item && item.id)
  if (!batch.length || !anchor) return
  closeConfirm()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  pop.dataset.popWidth = "280"
  const text = document.createElement("p")
  text.textContent = message
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "先留着"
  cancel.addEventListener("click", closeConfirm)
  const go = document.createElement("button")
  go.type = "button"
  go.className = "danger"
  go.textContent = confirmLabel
  go.addEventListener("click", () => {
    closeConfirm()
    removeLogs(batch)
  })
  choice.append(cancel, go)
  pop.append(text, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  const rect = anchor.getBoundingClientRect()
  const width = Math.min(280, window.innerWidth - 16)
  pop.style.width = `${width}px`
  const height = pop.offsetHeight
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  let top = rect.bottom + 8
  const below = top + height <= window.innerHeight - 8
  if (!below) top = Math.max(8, rect.top - height - 8)
  pop.style.left = `${left}px`
  pop.style.top = `${top}px`
  pop.classList.toggle("is-below", below)
  pop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
}

async function removeLogs(items) {
  const ids = items.map((item) => item.id).filter(Boolean)
  if (!ids.length) return
  const cards = [...listNode.querySelectorAll(".log-card")].filter((card) => ids.includes(card.dataset.id))
  clearButton.disabled = true
  dropButton.disabled = true
  if (!reduced && cards.length) {
    for (const card of cards) card.classList.add("is-leaving")
    await new Promise((resolve) => setTimeout(resolve, 280))
  }
  if (ids.includes(detailId)) closeDetail(true)
  let next = null
  try {
    next = await window.pianxi.dropRemoteLogs(ids)
  } catch (error) {
    if (typeof showToast === "function") showToast(error && error.message ? error.message : "删除失败")
  }
  clearButton.disabled = false
  dropButton.disabled = false
  if (Array.isArray(next)) {
    for (const id of ids) picked.delete(id)
    render(next)
    return
  }
  for (const card of cards) card.classList.remove("is-leaving")
}

function applyRange(from, to) {
  if (from && to && from > to) [from, to] = [to, from]
  rangeFrom = from || ""
  rangeTo = to || ""
  fromNode.value = rangeFrom
  toNode.value = rangeTo
  paintFiltered()
}

clearButton.addEventListener("click", () => {
  const ranged = Boolean(rangeFrom || rangeTo)
  askRemove(
    rows,
    clearButton,
    ranged
      ? `清空这段时间的 ${rows.length} 条日志？删掉之后就看不到这些调用记录了。`
      : `清空全部 ${rows.length} 条日志？删掉之后就看不到这些调用记录了。`,
    ranged ? "清空这段日志" : "清空全部日志"
  )
})
dropButton.addEventListener("click", () => {
  const items = rows.filter((item) => picked.has(item.id))
  askRemove(items, dropButton, `删掉选中的 ${items.length} 条日志？删掉之后就看不到这些调用记录了。`, `删掉这 ${items.length} 条`)
})
anyButton.addEventListener("click", () => applyRange("", ""))
fromNode.addEventListener("change", () => applyRange(fromNode.value, toNode.value))
toNode.addEventListener("change", () => applyRange(fromNode.value, toNode.value))

document.addEventListener("click", (event) => {
  if (!confirmPop) return
  if (confirmPop.contains(event.target)) return
  if (confirmAnchor && confirmAnchor.contains(event.target)) return
  closeConfirm()
})

function sentOf(item) {
  const sent = item && item.sent
  return {
    prompt: String(sent && sent.prompt || ""),
    kind: String(sent && sent.kind || ""),
    quality: String(sent && sent.quality || ""),
    images: Array.isArray(sent && sent.images) ? sent.images : [],
  }
}

function sentSection(title, sent, body) {
  const block = document.createElement("section")
  block.className = "sent-block"
  const heading = document.createElement("h2")
  heading.append(title)
  const mark = document.createElement("span")
  mark.className = sent ? "sent-mark" : "sent-mark is-off"
  mark.textContent = sent ? "已发送" : "这次没发"
  heading.append(mark)
  block.append(heading, body)
  return block
}

function sentNote(message) {
  const text = document.createElement("p")
  text.textContent = message
  return text
}

function sentValue(message) {
  const text = document.createElement("p")
  text.className = "sent-prompt"
  text.textContent = message
  return text
}

function fillDetail(item) {
  const sent = sentOf(item)
  document.querySelector("#log-detail-name").textContent = item.name || "远程调用"
  const badge = document.querySelector("#log-detail-badge")
  badge.textContent = item.ok ? "成功" : "失败"
  detailCard.classList.toggle("is-fail", !item.ok)
  const time = document.querySelector("#log-detail-time")
  time.dateTime = item.at || ""
  time.textContent = clock(item.at)
  document.querySelector("#log-detail-summary").textContent = item.detail || (item.ok ? "完成了" : "没有完成")
  const facts = document.querySelector("#log-detail-facts")
  facts.replaceChildren()
  for (const row of [
    field("接口", item.endpoint),
    field("模型", item.model),
    field("状态", item.status ? String(item.status) : ""),
    field("耗时", duration(item.ms)),
    field("附注", item.note),
  ]) {
    if (row) facts.append(row)
  }
  const pictures = document.createElement("div")
  if (sent.images.length) {
    const lead = sentValue(`这 ${sent.images.length} 张按发给接口的顺序排，接口收到的就是这些图。`)
    const strip = document.createElement("div")
    strip.className = "sent-images"
    sent.images.forEach((image, index) => {
      const figure = document.createElement("figure")
      if (image.url) {
        const img = document.createElement("img")
        img.src = image.url
        img.alt = image.label || `参考图 ${index + 1}`
        figure.append(img)
      }
      const caption = document.createElement("figcaption")
      caption.textContent = [image.label, image.detail].filter(Boolean).join(" · ") || `第 ${index + 1} 张`
      figure.append(caption)
      strip.append(figure)
    })
    pictures.append(lead, strip)
  } else {
    pictures.append(sentNote("这次没有把图片发给接口。"))
  }
  const host = document.querySelector("#log-detail-sent")
  host.replaceChildren(
    sentSection("引用的图片素材", sent.images.length > 0, pictures),
    sentSection("提示词", Boolean(sent.prompt), sent.prompt ? sentValue(sent.prompt) : sentNote("这次没有把提示词发给接口。")),
    sentSection("选择的类型", Boolean(sent.kind), sent.kind ? sentValue(sent.kind) : sentNote("这次没有把类型发给接口。")),
    sentSection("质量", Boolean(sent.quality), sent.quality ? sentValue(sent.quality) : sentNote("这次没有把画质发给接口。")),
  )
}

function openDetail(item) {
  if (!item) return
  detailId = item.id || ""
  fillDetail(item)
  detail.hidden = false
  detail.classList.remove("is-leaving")
  if (reduced) {
    detail.classList.add("is-open")
    return
  }
  detail.classList.remove("is-open")
  void detail.offsetWidth
  detail.classList.add("is-open")
}

async function closeDetail(immediate) {
  detailId = ""
  if (detail.hidden) return
  if (!immediate && !reduced) {
    detail.classList.remove("is-open")
    detail.classList.add("is-leaving")
    await new Promise((resolve) => setTimeout(resolve, 280))
  }
  detail.classList.remove("is-open", "is-leaving")
  detail.hidden = true
}

listNode.addEventListener("click", (event) => {
  const card = event.target.closest(".log-card")
  if (!card || event.target.closest(".record-drop, .record-check")) return
  openDetail(rows[Number(card.dataset.index)])
})

listNode.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return
  if (event.target.closest(".record-drop, .record-check")) return
  const card = event.target.closest(".log-card")
  if (!card) return
  event.preventDefault()
  openDetail(rows[Number(card.dataset.index)])
})

detailClose.addEventListener("click", () => closeDetail(false))

detail.addEventListener("click", (event) => {
  if (event.target === detail) closeDetail(false)
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !detail.hidden) closeDetail(false)
})

load()
if (typeof mountIcons === "function") mountIcons()
