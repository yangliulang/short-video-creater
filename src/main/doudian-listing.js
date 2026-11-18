const { readBoard, writeBoard, presentBoard, posterVideo } = require("./poster-board")

function text(value, max) {
  return String(value || "").trim().slice(0, max)
}

function idList(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const list = []
  for (const item of value) {
    const id = String(item || "").trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    list.push(id)
  }
  return list.slice(0, 20)
}

function yuanText(value) {
  const raw = String(value || "").trim().replace(/[^\d.]/g, "")
  if (!raw) return ""
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return ""
  return (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")
}

function stockText(value) {
  const raw = String(value || "").trim()
  if (!raw) return ""
  if (!/^\d+$/.test(raw)) return ""
  return String(Math.min(999999, Number(raw)))
}

function yuanToFen(value) {
  const textValue = yuanText(value)
  if (!textValue) return 0
  return Math.round(Number(textValue) * 100)
}

function normalizeListing(raw, board) {
  const source = raw && typeof raw === "object" ? raw : {}
  const named = Object.prototype.hasOwnProperty.call(source, "name")
  const mains = new Set((board.mains || []).map((item) => item.id))
  const details = new Set((board.details || []).map((item) => item.id))
  const skipMains = idList(source.skipMains).filter((id) => mains.has(id))
  const skipDetails = idList(source.skipDetails).filter((id) => details.has(id))
  return {
    name: text(named ? source.name : board.name, 30),
    category: text(source.category, 40),
    brand: text(source.brand, 40),
    price: yuanText(source.price),
    stock: stockText(source.stock),
    code: text(source.code, 32),
    delivery: source.delivery === "1" || source.delivery === "0" ? source.delivery : "48",
    reduce: source.reduce === "pay" ? "pay" : "order",
    returns: source.returns !== false,
    commit: source.commit !== false,
    skipMains,
    skipDetails,
    mainOrder: idList(source.mainOrder).filter((id) => mains.has(id) && !skipMains.includes(id)),
    detailOrder: idList(source.detailOrder).filter((id) => details.has(id) && !skipDetails.includes(id)),
  }
}

function orderSlots(slots, order, skip) {
  const skipped = new Set(skip)
  const byId = new Map((slots || []).map((item) => [item.id, item]))
  const seen = new Set()
  const list = []
  for (const id of order || []) {
    const slot = byId.get(id)
    if (!slot || skipped.has(id) || seen.has(id)) continue
    seen.add(id)
    list.push(slot)
  }
  for (const slot of slots || []) {
    if (skipped.has(slot.id) || seen.has(slot.id)) continue
    list.push(slot)
  }
  return list
}

function viewFrom(board, presented, video) {
  const listing = normalizeListing(board.listing, board)
  const ready = video && video.videoUrl
  return {
    ...listing,
    mains: orderSlots(presented.mains, listing.mainOrder, listing.skipMains),
    details: orderSlots(presented.details, listing.detailOrder, listing.skipDetails),
    video: {
      url: ready ? video.videoUrl : "",
      label: video && video.label ? video.label : "",
      status: video && video.status ? video.status : "",
    },
    shop: false,
  }
}

async function presentListing() {
  const board = readBoard()
  let video = null
  try { video = await posterVideo() } catch { video = null }
  return viewFrom(board, presentBoard(board), video)
}

function saveListingView(patch, video) {
  const board = readBoard()
  const current = normalizeListing(board.listing, board)
  const incoming = patch && typeof patch === "object" ? patch : {}
  const merged = { ...current, ...incoming }
  if (!Object.prototype.hasOwnProperty.call(incoming, "name")) merged.name = current.name
  board.listing = normalizeListing(merged, board)
  const saved = writeBoard(board)
  return viewFrom(saved, presentBoard(saved), video)
}

function deliveryDay(delivery) {
  if (delivery === "1") return 1
  if (delivery === "0") return 9999
  return 2
}

function buildAddV2(view) {
  const fen = yuanToFen(view.price)
  const stock = /^\d+$/.test(view.stock) ? Number(view.stock) : 0
  return {
    method: "product.addV2",
    param: {
      product_type: 0,
      name: view.name,
      pic: "",
      description: "",
      material_video_id: "",
      pay_type: 1,
      reduce_type: view.reduce === "pay" ? 2 : 1,
      freight_id: 0,
      presell_type: 0,
      delivery_delay_day: deliveryDay(view.delivery),
      commit: view.commit ? "true" : "false",
      mobile: "",
      standard_brand_id: 0,
      category_leaf_id: 0,
      after_sale_service: JSON.stringify({
        supply_day_return_selector: view.returns ? "7-1" : "7-0",
      }),
      spec_info: {
        spec_values: [{ property_name: "规格", values: [{ value_name: "默认" }] }],
      },
      spec_prices_v2: JSON.stringify([{
        sell_properties: [{ property_name: "规格", value_name: "默认" }],
        stock_num: stock,
        price: fen,
        code: view.code,
      }]),
    },
    local: {
      mains: (view.mains || []).map((item) => item.path).filter(Boolean),
      details: (view.details || []).map((item) => item.path).filter(Boolean),
      video: view.video && view.video.url ? view.video.url : "",
      category: view.category,
      brand: view.brand,
    },
  }
}

async function publishListing(patch) {
  let video = null
  try { video = await posterVideo() } catch { video = null }
  const view = saveListingView(patch, video)
  if (!view.name) return { ok: false, message: "先写商品标题。" }
  if (!view.mains.length) return { ok: false, message: "至少带一张主图。" }
  if (!yuanToFen(view.price)) return { ok: false, message: "售价要大于 0。" }
  if (!/^\d+$/.test(view.stock)) return { ok: false, message: "库存要写成整数。" }
  buildAddV2(view)
  return { ok: false, message: "店铺还没绑上。等设置里填好抖店之后，就可以从这里发出去。标题、主图、视频和详情都留在这一页。" }
}

function saveListing(patch) {
  return saveListingView(patch, null)
}

module.exports = { presentListing, saveListing, publishListing, buildAddV2 }
