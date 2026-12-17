const SHOP_SLOTS = [
  { key: "main", label: "商品主图", limit: 5 },
  { key: "detail", label: "商品详情", limit: 50 },
  { key: "extra", label: "更多资料", limit: 30 },
]

function shopOwnText(el) {
  let text = ""
  for (const node of el.childNodes) {
    if (node.nodeType === 3) text += node.textContent || ""
  }
  return text.replace(/[*＊★\s]/g, "")
}

function shopTile(root) {
  const nodes = root.querySelectorAll("div, button, span, label")
  for (const el of nodes) {
    const text = (el.innerText || el.textContent || "").replace(/\s+/g, "")
    if (text.length > 16) continue
    if (text === "+图片" || text === "+图片/表格" || text === "图片" || text === "图片/表格") return el
  }
  return null
}

function shopSection(label) {
  const nodes = document.querySelectorAll("div, section, li, label, span, p, h1, h2, h3, h4")
  for (const el of nodes) {
    const text = shopOwnText(el).slice(0, 16)
    if (text !== label && !text.startsWith(label)) continue
    let node = el
    let best = null
    for (let depth = 0; depth < 12 && node; depth += 1) {
      const block = (node.innerText || "").replace(/\s+/g, "")
      const other = SHOP_SLOTS.some((slot) => slot.label !== label && block.includes(slot.label))
      if (other && node !== el) break
      if (node.querySelector('input[type="file"]') || shopTile(node)) best = node
      node = node.parentElement
    }
    if (best) return best
  }
  return null
}

function shopApply(input, list) {
  const transfer = new DataTransfer()
  for (const file of list) transfer.items.add(file)
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files")
  if (proto && proto.set) proto.set.call(input, transfer.files)
  else input.files = transfer.files
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
}

function shopDrop(target, list) {
  const transfer = new DataTransfer()
  for (const file of list) transfer.items.add(file)
  for (const type of ["dragenter", "dragover", "drop"]) {
    const event = new DragEvent(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, "dataTransfer", { value: transfer })
    target.dispatchEvent(event)
  }
}

function shopTitleInput() {
  const fields = document.querySelectorAll("input, textarea")
  for (const el of fields) {
    const hint = `${el.getAttribute("placeholder") || ""}${el.getAttribute("aria-label") || ""}`
    if (hint.includes("2-60") || hint.includes("60个字符") || hint.includes("30个汉字") || hint.includes("商品名称")) return el
  }
  const label = shopLabel("商品标题")
  if (!label) return null
  const box = label.getBoundingClientRect()
  let best = null
  let bestTop = Infinity
  for (const el of fields) {
    if (el.type === "file" || el.type === "checkbox" || el.type === "radio") continue
    const rect = el.getBoundingClientRect()
    if (rect.width < 120 || rect.height < 16) continue
    if (rect.top < box.bottom - 8 || rect.top > box.bottom + 140) continue
    if (rect.top < bestTop) {
      best = el
      bestTop = rect.top
    }
  }
  return best
}

function shopTitle() {
  const input = shopTitleInput()
  return input ? String(input.value || "").trim() : ""
}

function shopSuggestChip() {
  const nodes = document.querySelectorAll("div, span, button, a, p, label")
  let anchor = null
  for (const el of nodes) {
    const text = (el.innerText || el.textContent || "").replace(/\s+/g, "")
    if (text !== "AI推荐") continue
    const box = el.getBoundingClientRect()
    if (box.width < 8 || box.height < 8 || box.height > 48) continue
    anchor = el
    break
  }
  if (!anchor) return null
  let row = anchor.parentElement
  for (let depth = 0; depth < 6 && row; depth += 1) {
    const candidates = []
    for (const el of row.querySelectorAll("div, span, button, a")) {
      if (el === anchor || anchor.contains(el) || el.contains(anchor)) continue
      const raw = (el.innerText || "").replace(/\s+/g, "")
      if (!raw || raw.includes("换一批") || raw.includes("AI推荐")) continue
      if (raw.length < 4 || raw.length > 80) continue
      const box = el.getBoundingClientRect()
      if (box.width < 40 || box.height < 16 || box.height > 72) continue
      candidates.push(el)
    }
    if (candidates.length) {
      candidates.sort((a, b) => {
        const al = (a.innerText || "").replace(/\s+/g, "").length
        const bl = (b.innerText || "").replace(/\s+/g, "").length
        if (bl !== al) return bl - al
        return a.getBoundingClientRect().width - b.getBoundingClientRect().width
      })
      return candidates[0]
    }
    row = row.parentElement
  }
  return null
}

function shopWriteTitle(text) {
  const input = shopTitleInput()
  const value = String(text || "").trim()
  if (!input || !value) return ""
  const proto = input instanceof HTMLTextAreaElement
    ? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")
    : Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
  if (proto && proto.set) proto.set.call(input, value)
  else input.value = value
  input.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
  return shopTitle()
}

function shopLabel(name) {
  const nodes = document.querySelectorAll("div, span, label, p, h1, h2, h3, h4, li")
  let best = null
  for (const el of nodes) {
    const text = (el.innerText || "").replace(/[*＊\s]/g, "")
    if (text !== name && !text.startsWith(name)) continue
    if (text.length > name.length + 6) continue
    const box = el.getBoundingClientRect()
    if (box.width < 8 || box.height < 8 || box.height > 48) continue
    if (!best || box.width < best.getBoundingClientRect().width) best = el
  }
  return best
}

function shopBand(name, stops) {
  const label = shopLabel(name)
  if (!label) return null
  const top = label.getBoundingClientRect().bottom
  let bottom = top + 220
  for (const stop of stops) {
    const node = shopLabel(stop)
    if (!node) continue
    const edge = node.getBoundingClientRect().top
    if (edge > top + 8) bottom = Math.min(bottom, edge)
  }
  return { top, bottom }
}

function shopCategory() {
  const band = shopBand("商品类目", ["更多推荐", "建议补充", "确认信息"])
  if (!band) return ""
  let best = ""
  const nodes = document.querySelectorAll("input, textarea, div, span, button, a, p, li")
  for (const el of nodes) {
    const rect = el.getBoundingClientRect()
    if (rect.width < 48 || rect.height < 16 || rect.height > 64) continue
    if (rect.top < band.top - 4 || rect.bottom > band.bottom + 2) continue
    const text = el.matches("input, textarea")
      ? String(el.value || "").trim()
      : (el.innerText || "").replace(/\s+/g, "")
    if (!text || text.length > 48) continue
    if (/请选择|请输入|商品类目|更多推荐|建议补充|换一批|商品标题/.test(text)) continue
    if (!/[>＞›]/.test(text) && text.length < 4) continue
    if (text.length > best.length) best = text
  }
  return best.replace(/\s*[>＞›]\s*/g, " > ").replace(/\s+/g, " ").trim()
}

function shopHasPreview(label) {
  const section = shopSection(label)
  if (!section) return false
  for (const img of section.querySelectorAll("img")) {
    const box = img.getBoundingClientRect()
    if (box.width >= 36 && box.height >= 36) return true
  }
  return false
}

function shopRequired(placed) {
  const title = shopTitle()
  const category = shopCategory()
  const pending = []
  if (title.length < 2) pending.push("商品标题")
  if (!category) pending.push("商品类目")
  if (shopLabel("商品主图") && !(placed && placed.main) && !shopHasPreview("商品主图")) pending.push("商品主图")
  return { title, category, pending, ready: pending.length === 0 }
}

function shopDisabled(el) {
  let node = el
  for (let depth = 0; depth < 3 && node; depth += 1) {
    if (node.disabled || node.getAttribute("aria-disabled") === "true") return true
    const cls = typeof node.className === "string" ? node.className : ""
    if (/(^|[\s_-])(disabled|is-disabled)([\s_-]|$)/i.test(cls)) return true
    node = node.parentElement
  }
  return false
}

function shopConfirm() {
  if (!document.body) return null
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    const text = (node.textContent || "").replace(/\s+/g, "").replace(/[，,]/g, "")
    if (text.includes("确认信息") && text.includes("继续生成")) {
      let el = node.parentElement
      for (let depth = 0; depth < 5 && el; depth += 1) {
        const box = el.getBoundingClientRect()
        if (box.width >= 120 && box.height >= 28 && box.height <= 88) return el
        el = el.parentElement
      }
    }
    node = walker.nextNode()
  }
  return null
}

function shopPress(el) {
  const link = el.closest("a")
  if (link) link.target = "_self"
  const form = el.closest("form")
  if (form) form.target = "_self"
  el.scrollIntoView({ block: "center", inline: "nearest" })
  const box = el.getBoundingClientRect()
  const opts = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: box.left + box.width / 2,
    clientY: box.top + box.height / 2,
  }
  el.dispatchEvent(new PointerEvent("pointerdown", opts))
  el.dispatchEvent(new MouseEvent("mousedown", opts))
  el.dispatchEvent(new PointerEvent("pointerup", opts))
  el.dispatchEvent(new MouseEvent("mouseup", opts))
  el.click()
}

function shopSheetTitle(job) {
  const rows = Array.isArray(job && job.fields) ? job.fields : []
  const row = rows.find((item) => item && item.name === "商品标题" && String(item.value || "").trim())
  if (row) return String(row.value).trim()
  return String(job && job.title || "").trim()
}

async function shopFinish(titleText, placed) {
  const wanted = String(titleText || "").trim()
  if (wanted && !shopPublishButton() && shopTitle() !== wanted) {
    shopWriteTitle(wanted)
    const input = shopTitleInput()
    if (input) input.blur()
  }
  const start = Date.now()
  const page = location.href
  let last = shopRequired(placed)
  let confirmed = false
  let clicks = 0
  while (Date.now() - start < 60000) {
    if (shopPublishButton()) {
      confirmed = true
      break
    }
    if (wanted && !shopTitle()) shopWriteTitle(wanted)
    last = shopRequired(placed)
    const button = shopConfirm()
    if (last.ready && button && !shopDisabled(button) && clicks < 4) {
      shopPress(button)
      clicks += 1
      await new Promise((resolve) => setTimeout(resolve, 900))
      if (location.href !== page || !shopConfirm()) {
        confirmed = true
        break
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return {
    title: shopTitle() || wanted,
    category: last.category,
    confirmed,
    pending: last.pending,
  }
}

function shopActionButton(label) {
  if (!document.body) return null
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    const text = (node.textContent || "").replace(/\s+/g, "")
    if (text === label) {
      let el = node.parentElement
      for (let depth = 0; depth < 5 && el; depth += 1) {
        const box = el.getBoundingClientRect()
        if (box.width >= 72 && box.width <= 240 && box.height >= 28 && box.height <= 72) return el
        el = el.parentElement
      }
    }
    node = walker.nextNode()
  }
  return null
}

function shopPublishButton() {
  return shopActionButton("发布商品")
}

function shopGray(el) {
  if (!el || shopDisabled(el)) return true
  const node = el.closest("button") || el
  let style = null
  try { style = getComputedStyle(node) } catch { style = null }
  if (style) {
    if (style.pointerEvents === "none" || style.cursor === "not-allowed") return true
    const opacity = Number(style.opacity)
    if (opacity && opacity < 0.7) return true
  }
  const cls = `${node.className || ""} ${el.className || ""}`
  return /disabled|is-disabled|btn-disabled/i.test(cls)
}

async function shopWaitActions() {
  const start = Date.now()
  while (Date.now() - start < 45000) {
    const publish = shopActionButton("发布商品")
    const draft = shopActionButton("保存草稿")
    if (publish && draft && !shopGray(publish) && !shopGray(draft)) return true
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return false
}

function shopHeaderInput(name) {
  const headers = []
  const nodes = document.querySelectorAll("th, td, div, span")
  for (const el of nodes) {
    const text = (el.innerText || "").replace(/[*＊\s]/g, "")
    if (text !== name) continue
    const box = el.getBoundingClientRect()
    if (box.width < 24 || box.width > 180 || box.height < 12 || box.height > 48) continue
    headers.push(el)
  }
  let best = null
  let bestTop = Infinity
  for (const header of headers) {
    const hb = header.getBoundingClientRect()
    for (const input of document.querySelectorAll("input")) {
      if (input.type === "file" || input.type === "checkbox" || input.type === "radio") continue
      const box = input.getBoundingClientRect()
      if (box.width < 40 || box.height < 16) continue
      if (box.top < hb.bottom - 6 || box.top > hb.bottom + 180) continue
      if (Math.abs(box.left - hb.left) > 160) continue
      if (box.top < bestTop) {
        best = input
        bestTop = box.top
      }
    }
  }
  return best
}

function shopMoneyInput() {
  const found = shopHeaderInput("价格")
  if (found) return found
  for (const el of document.querySelectorAll("input")) {
    const hint = el.getAttribute("placeholder") || ""
    if (!hint.includes("请输入") || hint.includes("库存")) continue
    const around = el.parentElement ? el.parentElement.innerText || "" : ""
    if (around.includes("¥") || around.includes("￥")) return el
  }
  return null
}

function shopStockInput() {
  for (const el of document.querySelectorAll("input")) {
    const hint = el.getAttribute("placeholder") || ""
    if (hint.includes("库存")) return el
  }
  return shopHeaderInput("现货库存")
}

function shopSetValue(input, value) {
  if (!input) return
  input.focus()
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
  if (proto && proto.set) proto.set.call(input, value)
  else input.value = value
  input.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
  input.blur()
}

function shopInPopup(el) {
  return !!(el && el.closest("[role='listbox'], [role='option'], [class*='select-dropdown'], [class*='dropdown']"))
}

function shopShows(name, value) {
  const label = shopLabel(name)
  if (!label || !value) return false
  const box = label.getBoundingClientRect()
  const nodes = document.querySelectorAll("div, span, input, label, li")
  for (const el of nodes) {
    if (shopInPopup(el)) continue
    const rect = el.getBoundingClientRect()
    if (rect.top < box.top - 8 || rect.top > box.bottom + 80) continue
    if (rect.left + 8 < box.left) continue
    if (rect.height < 12 || rect.height > 52 || rect.width > 360) continue
    if (el.matches("input, textarea")) {
      const hint = el.getAttribute("placeholder") || ""
      if (!hint.includes("请输入")) continue
    }
    const text = el.matches("input, textarea") ? String(el.value || "") : (el.innerText || "")
    const compact = text.replace(/\s+/g, "")
    if (!compact || compact === name || compact.length > 48) continue
    if (compact.includes(value)) return true
  }
  return false
}

function shopFieldInput(name) {
  const label = shopLabel(name)
  if (!label) return null
  const box = label.getBoundingClientRect()
  for (const el of document.querySelectorAll("input:not([type='file']), textarea")) {
    const rect = el.getBoundingClientRect()
    if (rect.width < 48 || rect.height < 16 || rect.height > 48) continue
    if (rect.top < box.bottom - 8 || rect.top > box.bottom + 88) continue
    if (rect.left + 24 < box.left || rect.left > box.left + 340) continue
    return el
  }
  return null
}

function shopType(input, value) {
  if (!input) return
  input.focus()
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")
  const write = (next) => {
    if (proto && proto.set) proto.set.call(input, next)
    else input.value = next
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: next }))
  }
  write("")
  write(value)
  input.dispatchEvent(new Event("change", { bubbles: true }))
}

function shopPick(name, value) {
  if (!value || shopShows(name, value)) return
  const label = shopLabel(name)
  const top = label ? label.getBoundingClientRect().bottom : 0
  const nodes = document.querySelectorAll("div, span, li, label, button")
  for (const el of nodes) {
    const text = (el.innerText || "").replace(/\s+/g, "")
    if (text !== value) continue
    const box = el.getBoundingClientRect()
    if (box.width < 16 || box.height < 12 || box.height > 48 || box.width > 320) continue
    if (label && (box.top < top - 24 || box.top > top + 180)) continue
    el.click()
    return
  }
}

function shopOption(value) {
  const nodes = document.querySelectorAll("[role='option'], li, div, span")
  let best = null
  let bestArea = Infinity
  for (const el of nodes) {
    if (!shopInPopup(el)) continue
    const text = (el.innerText || "").replace(/\s+/g, "")
    if (text !== value) continue
    const box = el.getBoundingClientRect()
    if (box.width < 24 || box.height < 16 || box.height > 56 || box.width > 480) continue
    if (box.bottom < 0 || box.top > window.innerHeight) continue
    const area = box.width * box.height
    if (area >= bestArea) continue
    best = el
    bestArea = area
  }
  return best
}

function shopOpenSelect(name) {
  const label = shopLabel(name)
  if (!label) return
  const box = label.getBoundingClientRect()
  const nodes = document.querySelectorAll("input, [role='combobox'], div, span, button")
  for (const el of nodes) {
    const rect = el.getBoundingClientRect()
    if (rect.top < box.bottom - 6 || rect.top > box.bottom + 80) continue
    if (rect.left + 24 < box.left || rect.left > box.left + 360) continue
    if (rect.width < 72 || rect.height < 22 || rect.height > 52) continue
    const text = (el.innerText || "").replace(/\s+/g, "")
    if (text.length > 24) continue
    shopPress(el)
    return
  }
}

async function shopChoose(name, value) {
  if (!value || shopShows(name, value)) return
  const label = shopLabel(name)
  if (label) label.scrollIntoView({ block: "center", inline: "nearest" })
  await new Promise((resolve) => setTimeout(resolve, 200))
  let option = shopOption(value)
  if (!option) {
    shopOpenSelect(name)
    await new Promise((resolve) => setTimeout(resolve, 500))
    option = shopOption(value)
  }
  if (!option) {
    const search = shopFieldInput(name)
    if (search && search !== shopTitleInput()) {
      shopType(search, value)
      await new Promise((resolve) => setTimeout(resolve, 500))
      option = shopOption(value)
    }
  }
  if (!option) return
  shopPress(option.closest("[role='option'], li") || option)
}

async function shopApplyChoice(name, value) {
  const parts = String(value || "").split(/[、,，]/).map((item) => item.trim()).filter(Boolean)
  for (const part of parts) {
    if (shopShows(name, part)) continue
    const input = shopFieldInput(name)
    const hint = input ? (input.getAttribute("placeholder") || "") : ""
    if (input && parts.length === 1 && hint.includes("请输入") && !hint.includes("选择")) {
      if (String(input.value || "").trim() !== part) shopSetValue(input, part)
      continue
    }
    await shopChoose(name, part)
  }
}

function shopVideoInput() {
  const inputs = [...document.querySelectorAll('input[type="file"]')]
  const marked = inputs.filter((input) => {
    const accept = (input.accept || "").toLowerCase()
    return accept.includes("video") || accept.includes("mp4") || accept.includes("mov")
  })
  const anchor = shopLabel("主图视频")
  if (anchor && marked.length) {
    const top = anchor.getBoundingClientRect().top
    marked.sort((a, b) => Math.abs(a.getBoundingClientRect().top - top) - Math.abs(b.getBoundingClientRect().top - top))
    return marked[0]
  }
  if (marked.length) return marked[0]
  if (!anchor) return null
  let node = anchor
  for (let depth = 0; depth < 7 && node; depth += 1) {
    const found = [...node.querySelectorAll('input[type="file"]')]
    if (found.length === 1) return found[0]
    node = node.parentElement
  }
  return null
}

function shopVideoPlaced() {
  const anchor = shopLabel("主图视频")
  if (!anchor) return false
  const box = anchor.getBoundingClientRect()
  for (const video of document.querySelectorAll("video")) {
    const rect = video.getBoundingClientRect()
    if (rect.width < 36 || rect.height < 36) continue
    if (rect.top < box.top - 20 || rect.top > box.bottom + 240) continue
    return true
  }
  return false
}

async function shopUploadVideo(job) {
  const metas = Array.isArray(job && job.files && job.files.video) ? job.files.video : []
  if (!metas.length || shopVideoPlaced()) return
  const start = Date.now()
  let input = null
  while (Date.now() - start < 8000) {
    input = shopVideoInput()
    if (input) break
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  if (!input) return
  shopApply(input, [await shopLoad(job, metas[0])])
}

function shopMode(payload) {
  const mode = payload && payload.mode
  if (mode === "publish" || mode === "draft" || mode === "manual") return mode
  return "manual"
}

async function shopPublish(payload) {
  if (globalThis.__xagentShopPublishing) return { published: false, drafted: false, filled: false, note: "" }
  globalThis.__xagentShopPublishing = true
  const list = Array.isArray(payload) ? payload : ((payload && payload.fields) || [])
  const job = payload && !Array.isArray(payload) ? payload : null
  const mode = shopMode(job || payload)
  if (!list.length) {
    globalThis.__xagentShopPublishing = false
    return { published: false, drafted: false, filled: false, note: "文件夹里还没有发布必填.xlsx。" }
  }
  const ready = await shopWaitActions()
  if (!ready) {
    globalThis.__xagentShopPublishing = false
    return { published: false, drafted: false, filled: false, note: "发布商品和保存草稿还是灰的，表格先没填。" }
  }
  if (job) {
    try { await shopUploadVideo(job) } catch { /* 主视频留在文件夹里，其余继续填 */ }
  }
  const valueOf = (name) => {
    const row = list.find((item) => item && item.name === name && String(item.value || "").trim())
    return row ? String(row.value).trim() : ""
  }
  const skip = new Set(["商品标题", "商品类目", "主图", "商品详情", "主图视频", "规格设置", "其他信息", "价格", "现货库存", "发货模式", "现货发货时间", "运费模板", "售后政策"])
  for (let pass = 0; pass < 3; pass += 1) {
    const sheetTitle = valueOf("商品标题")
    if (sheetTitle && shopTitle() !== sheetTitle) {
      shopWriteTitle(sheetTitle)
      const input = shopTitleInput()
      if (input) input.blur()
    }
    const price = valueOf("价格")
    const stock = valueOf("现货库存")
    const priceInput = shopMoneyInput()
    const stockInput = shopStockInput()
    if (price && priceInput && String(priceInput.value || "").trim() !== price) shopSetValue(priceInput, price)
    if (stock && stockInput && String(stockInput.value || "").trim() !== stock) shopSetValue(stockInput, stock)
    for (const name of ["发货模式", "现货发货时间", "运费模板", "售后政策"]) {
      const value = valueOf(name)
      if (!value || shopShows(name, value)) continue
      const label = shopLabel(name)
      if (label) label.scrollIntoView({ block: "center", inline: "nearest" })
      shopPick(name, value)
    }
    for (const row of list) {
      if (!row || skip.has(row.name) || /^规格类型/.test(row.name) || row.name === "SKU" || !String(row.value || "").trim()) continue
      const value = String(row.value).trim()
      if (shopShows(row.name, value)) continue
      const label = shopLabel(row.name)
      if (label) label.scrollIntoView({ block: "center", inline: "nearest" })
      await shopApplyChoice(row.name, value)
    }
    await new Promise((resolve) => setTimeout(resolve, 700))
  }
  const price = valueOf("价格")
  const stock = valueOf("现货库存")
  const priceInput = shopMoneyInput()
  const stockInput = shopStockInput()
  const priceOk = () => (priceInput ? String(priceInput.value || "").trim() : Boolean(price && shopShows("价格", price)))
  const stockOk = () => (stockInput ? String(stockInput.value || "").trim() : Boolean(stock && shopShows("现货库存", stock)))
  if (mode === "manual") {
    globalThis.__xagentShopPublishing = false
    const note = priceOk() && stockOk()
      ? "表格已经填上，发布和草稿留给你自己点。"
      : "价格或库存还没写上。发布和草稿留给你自己点。"
    return { published: false, drafted: false, filled: true, note }
  }
  const label = mode === "draft" ? "保存草稿" : "发布商品"
  const waitStart = Date.now()
  let published = false
  let drafted = false
  while (Date.now() - waitStart < 15000) {
    const button = shopActionButton(label)
    if (button && priceOk() && stockOk() && !shopDisabled(button)) {
      shopPress(button)
      if (mode === "draft") drafted = true
      else published = true
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  if (!published && !drafted) globalThis.__xagentShopPublishing = false
  const note = published || drafted
    ? ""
    : (mode === "draft" ? "价格或库存还没写上，保存草稿先留着。" : "价格或库存还没写上，发布商品先留着。")
  return { published, drafted, filled: true, note }
}

function shopLogin() {
  const text = (document.body && document.body.innerText || "").slice(0, 2500)
  return /登录|扫码/.test(text) && !text.includes("商品主图")
}

async function shopLoad(job, meta) {
  const url = `${job.origin}/shop/file?token=${encodeURIComponent(job.token)}&id=${encodeURIComponent(meta.id)}`
  const response = await fetch(url)
  if (!response.ok) throw new Error("file")
  const blob = await response.blob()
  return new File([blob], meta.name || "image", { type: meta.type || blob.type || "application/octet-stream" })
}

async function shopWait(label) {
  const start = Date.now()
  while (Date.now() - start < 20000) {
    if (shopSection(label) || shopLabel("主图") || shopPublishButton()) return true
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return false
}

async function shopFill(job) {
  try {
    return await shopPlace(job)
  } catch {
    return { seen: true, ok: false, reason: "file" }
  }
}

async function shopPlace(job) {
  if (shopLogin()) return { seen: false, ok: false, reason: "login" }
  const ready = await shopWait("商品主图")
  if (!ready) return { seen: false, ok: false, reason: shopLogin() ? "login" : "page" }
  const placed = { main: 0, detail: 0, extra: 0 }
  const missing = []
  for (const slot of SHOP_SLOTS) {
    const metas = Array.isArray(job.files && job.files[slot.key]) ? job.files[slot.key].slice(0, slot.limit) : []
    if (!metas.length) continue
    const section = shopSection(slot.label) || (slot.key === "main" ? shopSection("主图") : null)
    if (!section) {
      missing.push(slot.label)
      continue
    }
    const list = []
    for (const meta of metas) list.push(await shopLoad(job, meta))
    const input = section.querySelector('input[type="file"]')
    if (input) shopApply(input, list)
    else shopDrop(shopTile(section) || section, list)
    placed[slot.key] = list.length
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  const settled = await shopFinish(shopSheetTitle(job), placed)
  let published = false
  let drafted = false
  let filled = false
  let publishNote = ""
  if (settled.confirmed || shopPublishButton()) {
    const pub = await shopPublish(job)
    published = !!(pub && pub.published)
    drafted = !!(pub && pub.drafted)
    filled = !!(pub && pub.filled)
    publishNote = (pub && pub.note) || ""
  }
  const count = placed.main + placed.detail + placed.extra
  return {
    seen: true,
    ok: count > 0 || published || drafted || filled,
    skipped: false,
    placed,
    missing,
    title: settled.title,
    category: settled.category,
    confirmed: settled.confirmed,
    pending: settled.pending,
    published,
    drafted,
    publishNote,
    reason: count > 0 || published || drafted || filled ? "" : "page",
  }
}

globalThis.__xagentShopFill = shopFill
globalThis.__xagentShopPublish = shopPublish
