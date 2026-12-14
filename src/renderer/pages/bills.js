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

const WINDOW = 14
let entries = []
let days = []
let selected = ""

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

function chooseDay(key) {
  selected = selected === key ? "" : key
  for (const col of plotNode.querySelectorAll(".bill-col")) {
    const on = col.dataset.day === selected
    col.classList.toggle("is-on", on)
    col.setAttribute("aria-pressed", on ? "true" : "false")
  }
  for (const label of axisNode.children) {
    label.classList.toggle("is-on", label.dataset.day === selected)
  }
  const day = days.find((item) => item.key === selected)
  focusNode.textContent = day
    ? `正在看 ${dayLabel(day.date)} · ${yuanText(day.yuan)} · ${day.count} 次`
    : "近 14 天。点某一天，下面只看这一天。"
  allNode.hidden = !selected
  paintList()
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
  const copy = document.createElement("div")
  const rowHead = document.createElement("header")
  const name = document.createElement("strong")
  name.textContent = item.name || "模型调用"
  const time = document.createElement("small")
  time.textContent = clock(item.at)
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
  row.append(copy, price)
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

function paintList() {
  shownItems = selected ? entries.filter((item) => dayFrom(item.at) === selected) : entries.slice()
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
    text.textContent = "这一天没有记下消费。"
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
  if (selected && !days.some((day) => day.key === selected)) selected = ""
  sumNode.textContent = yuanText(bill.total)
  const peak = days.reduce((best, day) => day.yuan > best.yuan ? day : best, days[0])
  const free = entries.length - (bill.charged || 0)
  const billed = free
    ? `记了 ${entries.length} 次，其中 ${bill.charged || 0} 次计费，${free} 次未计费。`
    : `记了 ${entries.length} 次，都计了费。`
  countNode.textContent = peak && peak.yuan > 0
    ? `近 14 天，最高一天是 ${dayLabel(peak.date)} ${yuanText(peak.yuan)}。${billed}`
    : `近 14 天还没有计费。${billed}`
  focusNode.textContent = selected
    ? focusNode.textContent
    : "近 14 天。点某一天，下面只看这一天。"
  allNode.hidden = !selected
  paintChart()
  paintKinds(bill.kinds || [], Number(bill.total) || 0)
  paintList()
}

allNode.addEventListener("click", () => {
  if (!selected) return
  chooseDay(selected)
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
