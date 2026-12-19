const emptyNode = document.querySelector("#bill-empty")
const boardNode = document.querySelector("#bill-board")
const sumNode = document.querySelector("#bill-sum")
const countNode = document.querySelector("#bill-count")
const kindsNode = document.querySelector("#bill-kinds")
const listNode = document.querySelector("#bill-list")
const plotNode = document.querySelector("#bill-plot")
const axisNode = document.querySelector("#bill-axis")
const focusNode = document.querySelector("#bill-focus")
const allNode = document.querySelector("#bill-all")
const fromNode = document.querySelector("#bill-from")
const toNode = document.querySelector("#bill-to")
const anyButton = document.querySelector("#bill-any")
const dropButton = document.querySelector("#bill-drop")
const clearButton = document.querySelector("#bill-clear")

const WINDOW = 14
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
let entries = []
let days = []
let selected = ""
let rangeFrom = ""
let rangeTo = ""
const picked = new Set()

function money(yuan) {
  const value = Number(yuan) || 0
  if (value <= 0) return "未计费"
  if (value < 0.01) return "不到 0.01 元"
  return `${value.toFixed(2)} 元`
}

function yuanText(yuan) {
  const value = Number(yuan) || 0
  if (value <= 0) return "0.00 元"
  if (value < 0.01) return "不到 0.01 元"
  return `${value.toFixed(2)} 元`
}

function pad(value) {
  return String(value).padStart(2, "0")
}

function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dayFrom(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return dayKey(date)
}

function dayLabel(date) {
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function clock(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return `${dayLabel(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function recentDays(list) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const rows = []
  for (let index = WINDOW - 1; index >= 0; index -= 1) {
    const date = new Date(today)
    date.setDate(today.getDate() - index)
    rows.push({ key: dayKey(date), date, yuan: 0, count: 0 })
  }
  const byDay = new Map(rows.map((row) => [row.key, row]))
  for (const item of list) {
    const row = byDay.get(dayFrom(item.at))
    if (!row) continue
    row.count += 1
    if (item.yuan > 0) row.yuan += item.yuan
  }
  return rows
}

function pointY(yuan, max) {
  const top = 10
  const bottom = 88
  if (!(max > 0)) return bottom
  return top + (1 - yuan / max) * (bottom - top)
}

function paintChart() {
  const max = Math.max(...days.map((day) => day.yuan), 0)
  const count = days.length
  const points = days.map((day, index) => {
    const x = ((index + 0.5) / count) * 100
    const y = pointY(day.yuan, max)
    return { x, y, day }
  })
  const line = points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ")
  const area = `${line} L${points[points.length - 1].x.toFixed(2)},100 L${points[0].x.toFixed(2)},100 Z`
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("viewBox", "0 0 100 100")
  svg.setAttribute("preserveAspectRatio", "none")
  svg.setAttribute("aria-hidden", "true")
  const fill = document.createElementNS("http://www.w3.org/2000/svg", "path")
  fill.setAttribute("class", "bill-area")
  fill.setAttribute("d", area)
  const stroke = document.createElementNS("http://www.w3.org/2000/svg", "path")
  stroke.setAttribute("class", "bill-stroke")
  stroke.setAttribute("d", line)
  svg.append(fill, stroke)

  const cols = document.createElement("div")
  cols.className = "bill-cols"
  cols.style.setProperty("--days", String(count))
  points.forEach((point) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "bill-col"
    button.dataset.day = point.day.key
    button.style.setProperty("--y", `${point.y}%`)
    button.setAttribute("aria-label", `${dayLabel(point.day.date)} ${yuanText(point.day.yuan)}，${point.day.count} 次`)
    button.setAttribute("aria-pressed", point.day.key === selected ? "true" : "false")
    if (point.day.key === selected) button.classList.add("is-on")
    if (point.day.yuan > 0) button.classList.add("has-use")
    const dot = document.createElement("span")
    dot.className = "bill-dot"
    button.append(dot)
    button.addEventListener("click", () => chooseDay(point.day.key))
    cols.append(button)
  })

  const tip = document.createElement("div")
  tip.className = "bill-tip"
  tip.hidden = true
  const tipTitle = document.createElement("strong")
  const tipMeta = document.createElement("span")
  tip.append(tipTitle, tipMeta)

  plotNode.replaceChildren(svg, cols, tip)
  plotNode.onpointerover = (event) => {
    const col = event.target.closest(".bill-col")
    if (!col || !plotNode.contains(col)) return
    const day = days.find((item) => item.key === col.dataset.day)
    if (!day) return
    tip.hidden = false
    tipTitle.textContent = dayLabel(day.date)
    tipMeta.textContent = `${yuanText(day.yuan)} · ${day.count} 次`
    const box = col.getBoundingClientRect()
    const host = plotNode.getBoundingClientRect()
    const y = pointY(day.yuan, max)
    const below = y < 32
    tip.classList.toggle("is-below", below)
    const width = tip.offsetWidth || 120
    const center = box.left - host.left + box.width / 2
    const left = Math.min(host.width - width / 2 - 8, Math.max(width / 2 + 8, center))
    tip.style.left = `${left}px`
    tip.style.top = `${y}%`
  }
  plotNode.onpointerleave = () => { tip.hidden = true }

  axisNode.replaceChildren()
  axisNode.style.setProperty("--days", String(count))
  for (const day of days) {
    const label = document.createElement("span")
    label.dataset.day = day.key
    label.textContent = `${day.date.getMonth() + 1}/${day.date.getDate()}`
    if (day.key === selected) label.className = "is-on"
    axisNode.append(label)
  }
}

function inRange(iso) {
  const day = dayFrom(iso)
  if (!day) return !rangeFrom && !rangeTo
  if (rangeFrom && day < rangeFrom) return false
  if (rangeTo && day > rangeTo) return false
  return true
}

function updateFocus() {
  const ranged = Boolean(rangeFrom || rangeTo)
  allNode.hidden = !ranged
  anyButton.hidden = !ranged
  if (rangeFrom && rangeTo && rangeFrom === rangeTo) {
    const day = days.find((item) => item.key === rangeFrom)
    focusNode.textContent = day
      ? `正在看 ${dayLabel(day.date)} · ${yuanText(day.yuan)} · ${day.count} 次`
      : `正在看 ${rangeFrom}`
    return
  }
  focusNode.textContent = ranged
    ? `正在看 ${rangeFrom || "最早"} 到 ${rangeTo || "今天"}`
    : "近 14 天。点某一天，或用日期筛选下面的账单。"
}

function chooseDay(key) {
  if (rangeFrom === key && rangeTo === key) applyRange("", "")
  else applyRange(key, key)
}

function paintKinds(kinds, total) {
  kindsNode.replaceChildren()
  kindsNode.hidden = !kinds.length
  for (const kind of kinds) {
    const chip = document.createElement("div")
    chip.className = "bill-kind"
    const share = total > 0 ? (kind.yuan / total) * 100 : 0
    chip.style.setProperty("--share", `${share}%`)
    const name = document.createElement("span")
    name.textContent = kind.name
    const amount = document.createElement("strong")
    amount.textContent = yuanText(kind.yuan)
    const times = document.createElement("small")
    times.textContent = `${kind.count} 次`
    const bar = document.createElement("i")
    chip.append(name, amount, times, bar)
    kindsNode.append(chip)
  }
}

const BILL_PAGE = 48
let shownItems = []
let painted = 0
let sheetNode = null
let moreNode = null
let moreWatch = null
const dayStat = new Map()

function billRow(item) {
  const row = document.createElement("article")
  row.className = "bill-row"
  row.dataset.id = item.id || ""
  const check = document.createElement("label")
  check.className = "record-check"
  const input = document.createElement("input")
  input.type = "checkbox"
  input.checked = picked.has(item.id)
  input.setAttribute("aria-label", `选中${item.name || "这条账单"}`)
  input.addEventListener("click", (event) => event.stopPropagation())
  input.addEventListener("change", () => {
    if (input.checked) picked.add(item.id)
    else picked.delete(item.id)
    syncPick()
  })
  check.append(input)
  const copy = document.createElement("div")
  const rowHead = document.createElement("header")
  const name = document.createElement("strong")
  name.textContent = item.name || "模型调用"
  const time = document.createElement("small")
  time.textContent = clock(item.at)
  const drop = document.createElement("button")
  drop.type = "button"
  drop.className = "record-drop"
  drop.dataset.icon = "trash"
  drop.textContent = "删除"
  drop.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    const label = item.name || "这条账单"
    askRemove([item], drop, `删掉这条账单？「${label}」就不再出现在这里。`, "删掉这条")
  })
  rowHead.append(name, time)
  copy.append(rowHead)
  const detail = [item.basis, item.note].filter(Boolean).join(" · ")
  if (detail) {
    const note = document.createElement("small")
    note.textContent = detail
    copy.append(note)
  }
  const price = document.createElement("span")
  price.className = item.yuan > 0 ? "bill-money" : "bill-money is-free"
  price.textContent = money(item.yuan)
  const side = document.createElement("div")
  side.className = "bill-row-side"
  side.append(price, drop)
  row.append(check, copy, side)
  if (typeof mountIcons === "function") mountIcons(row)
  return row
}

function billGroup(key, sample) {
  const section = document.createElement("section")
  section.className = "bill-group"
  section.dataset.day = key
  const head = document.createElement("header")
  head.className = "bill-group-head"
  const title = document.createElement("strong")
  const date = sample && dayFrom(sample.at) ? new Date(sample.at) : null
  title.textContent = date && !Number.isNaN(date.getTime()) ? dayLabel(date) : key
  const meta = document.createElement("span")
  const stat = dayStat.get(key) || { sum: 0, count: 0 }
  meta.textContent = `${yuanText(stat.sum)} · ${stat.count} 次`
  head.append(title, meta)
  section.append(head)
  return section
}

function placeBillSentinel() {
  if (painted >= shownItems.length) {
    if (moreNode) {
      if (moreWatch) moreWatch.unobserve(moreNode)
      moreNode.remove()
    }
    return
  }
  if (!moreNode) {
    moreNode = document.createElement("div")
    moreNode.className = "bill-more"
    moreNode.setAttribute("aria-hidden", "true")
  }
  listNode.append(moreNode)
  if (!moreWatch && typeof IntersectionObserver === "function") {
    moreWatch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) appendBills()
    }, { root: boardNode, rootMargin: "360px 0px" })
  }
  if (moreWatch) moreWatch.observe(moreNode)
}

function appendBillPage() {
  if (!sheetNode || painted >= shownItems.length) return false
  const batch = shownItems.slice(painted, painted + BILL_PAGE)
  const fragment = document.createDocumentFragment()
  let section = sheetNode.lastElementChild
  let sectionKey = section ? section.dataset.day || "" : ""
  for (const item of batch) {
    const key = dayFrom(item.at) || "未知日期"
    if (!section || sectionKey !== key) {
      if (section && !section.isConnected) fragment.append(section)
      section = billGroup(key, item)
      sectionKey = key
    }
    section.append(billRow(item))
  }
  if (section && !section.isConnected) fragment.append(section)
  sheetNode.append(fragment)
  painted += batch.length
  return true
}

function appendBills() {
  if (appendBills.busy || !sheetNode) return
  appendBills.busy = true
  let pages = 0
  while (painted < shownItems.length && pages < 8) {
    appendBillPage()
    pages += 1
    if (boardNode.scrollHeight > boardNode.clientHeight + 360) break
  }
  placeBillSentinel()
  appendBills.busy = false
}

function syncPick() {
  const visible = new Set(shownItems.map((item) => item.id))
  for (const id of picked) if (!visible.has(id)) picked.delete(id)
  dropButton.hidden = picked.size === 0
  dropButton.textContent = picked.size ? `删除所选 ${picked.size}` : "删除所选"
  clearButton.hidden = shownItems.length === 0
}

function paintList() {
  shownItems = entries.filter((item) => inRange(item.at))
  syncPick()
  painted = 0
  sheetNode = null
  dayStat.clear()
  if (moreWatch && moreNode) moreWatch.unobserve(moreNode)
  listNode.replaceChildren()
  if (!shownItems.length) {
    const sheet = document.createElement("div")
    sheet.className = "bill-sheet"
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = "bill"
    const text = document.createElement("p")
    text.textContent = rangeFrom && rangeFrom === rangeTo ? "这一天没有记下消费。" : "这段时间没有记下消费。"
    empty.append(mark, text)
    sheet.append(empty)
    listNode.append(sheet)
    if (typeof mountIcons === "function") mountIcons(listNode)
    return
  }
  for (const item of shownItems) {
    const key = dayFrom(item.at) || "未知日期"
    const stat = dayStat.get(key) || { sum: 0, count: 0 }
    stat.count += 1
    if (item.yuan > 0) stat.sum += item.yuan
    dayStat.set(key, stat)
  }
  sheetNode = document.createElement("div")
  sheetNode.className = "bill-sheet"
  listNode.append(sheetNode)
  boardNode.scrollTop = 0
  appendBills()
}

function render(bill) {
  entries = Array.isArray(bill && bill.entries) ? bill.entries : []
  const has = entries.length > 0
  emptyNode.hidden = has
  boardNode.hidden = !has
  if (!has) return
  days = recentDays(entries)
  selected = rangeFrom && rangeFrom === rangeTo ? rangeFrom : ""
  fromNode.value = rangeFrom
  toNode.value = rangeTo
  sumNode.textContent = yuanText(bill.total)
  const peak = days.reduce((best, day) => day.yuan > best.yuan ? day : best, days[0])
  const free = entries.length - (bill.charged || 0)
  const billed = free
    ? `记了 ${entries.length} 次，其中 ${bill.charged || 0} 次计费，${free} 次未计费。`
    : `记了 ${entries.length} 次，都计了费。`
  countNode.textContent = peak && peak.yuan > 0
    ? `近 14 天，最高一天是 ${dayLabel(peak.date)} ${yuanText(peak.yuan)}。${billed}`
    : `近 14 天还没有计费。${billed}`
  paintChart()
  paintKinds(bill.kinds || [], Number(bill.total) || 0)
  paintList()
  updateFocus()
}

function applyRange(from, to) {
  if (from && to && from > to) [from, to] = [to, from]
  rangeFrom = from || ""
  rangeTo = to || ""
  selected = rangeFrom && rangeFrom === rangeTo ? rangeFrom : ""
  fromNode.value = rangeFrom
  toNode.value = rangeTo
  paintChart()
  paintList()
  updateFocus()
}

allNode.addEventListener("click", () => applyRange("", ""))
anyButton.addEventListener("click", () => applyRange("", ""))
fromNode.addEventListener("change", () => applyRange(fromNode.value, toNode.value))
toNode.addEventListener("change", () => applyRange(fromNode.value, toNode.value))
clearButton.addEventListener("click", () => {
  const ranged = Boolean(rangeFrom || rangeTo)
  askRemove(
    shownItems,
    clearButton,
    ranged
      ? `清空这段时间的 ${shownItems.length} 条账单？删掉之后这些消费记录就看不到了。`
      : `清空全部 ${shownItems.length} 条账单？删掉之后这些消费记录就看不到了。`,
    ranged ? "清空这段账单" : "清空全部账单"
  )
})
dropButton.addEventListener("click", () => {
  const items = shownItems.filter((item) => picked.has(item.id))
  askRemove(items, dropButton, `删掉选中的 ${items.length} 条账单？删掉之后这些消费记录就看不到了。`, `删掉这 ${items.length} 条`)
})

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
    removeBills(batch)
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

async function removeBills(items) {
  const ids = items.map((item) => item.id).filter(Boolean)
  if (!ids.length) return
  const cards = [...listNode.querySelectorAll(".bill-row")].filter((card) => ids.includes(card.dataset.id))
  clearButton.disabled = true
  dropButton.disabled = true
  if (!reduced && cards.length) {
    for (const card of cards) card.classList.add("is-leaving")
    await new Promise((resolve) => setTimeout(resolve, 280))
  }
  const wipeAll = !rangeFrom && !rangeTo && ids.length >= entries.length
  let next = null
  try {
    next = wipeAll ? await window.pianxi.clearBills() : await window.pianxi.dropBills(ids)
  } catch (error) {
    if (typeof showToast === "function") showToast(error && error.message ? error.message : "删除失败")
  }
  clearButton.disabled = false
  dropButton.disabled = false
  if (next) {
    for (const id of ids) picked.delete(id)
    render(next)
    return
  }
  for (const card of cards) card.classList.remove("is-leaving")
}

document.addEventListener("click", (event) => {
  if (!confirmPop) return
  if (confirmPop.contains(event.target)) return
  if (confirmAnchor && confirmAnchor.contains(event.target)) return
  closeConfirm()
})

document.querySelector("#bill-recharge")?.addEventListener("click", async () => {
  try {
    await window.pianxi.openBillRecharge()
  } catch (error) {
    showToast(error && error.message ? error.message : "没有打开充值页。")
  }
})

async function load() {
  try {
    render(await window.pianxi.listBills())
  } catch (error) {
    emptyNode.hidden = false
    boardNode.hidden = true
    const text = emptyNode.querySelector("p")
    if (text) text.textContent = error && error.message ? error.message : "账单没有打开。"
  }
}

load()
