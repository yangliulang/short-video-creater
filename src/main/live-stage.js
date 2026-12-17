const fs = require("fs")
const http = require("http")
const https = require("https")
const path = require("path")
const { execFileSync } = require("child_process")
const { app } = require("electron")
const { allowSource } = require("./protocol")
const { nameOf: savedConsoleName, keep: keepConsoleName } = require("./live-console-names")
const { readSettings } = require("./settings-store")
const { libraryPlace } = require("./files")
const { arkModel } = require("./ark-models")
const { trackRemote } = require("./remote-log")
const { generateStill, castPixels } = require("./ark-images")
const { quoteFilm, generateBoundFilm } = require("./ark-video")
const { imageCharge } = require("./bill")

const VIDEO = new Set([".mp4", ".mov", ".m4v"])
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp"])
const BANNER = new Set([...IMAGE, ".gif"])
const CLOCKS = new Set(["led", "lacquer", "amber", "paper", "flap", "jade"])
const CARDS = new Set(["seal", "lacquer", "letter", "jade", "news", "festive"])

const SEED_VIDEO = "/Users/yangyong/Desktop/富贵子素材/4K-前17.96秒-五段.mp4"
const SEED_BANNER = "/Users/yangyong/Desktop/直播画面/项目/富贵子/banner.png"

let board = null

function storeFile() {
  return path.join(app.getPath("userData"), "live-stage.json")
}

function clip(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max)
}

function text(value, max) {
  return String(value || "").replace(/\r\n/g, "\n").trim().slice(0, max)
}

function realFile(file, allowed) {
  const raw = String(file || "").trim()
  if (!raw) return ""
  try {
    const abs = fs.realpathSync(raw)
    if (!fs.statSync(abs).isFile()) return ""
    if (allowed && !allowed.has(path.extname(abs).toLowerCase())) return ""
    return abs
  } catch {
    return ""
  }
}

function sanitizeClips(raw) {
  const clips = []
  const allowed = new Set([...VIDEO, ...IMAGE])
  for (const file of Array.isArray(raw) ? raw : []) {
    const abs = realFile(file, allowed)
    if (abs && !clips.includes(abs)) clips.push(abs)
    if (clips.length >= 12) break
  }
  return clips
}

function sanitizeDesigns(raw) {
  const files = []
  for (const file of Array.isArray(raw) ? raw : []) {
    const abs = realFile(file, IMAGE)
    if (abs && !files.includes(abs)) files.push(abs)
  }
  return files.slice(-24)
}

function sanitizeMaterials(raw, designs) {
  const allow = designs ? new Set(designs) : null
  const files = []
  for (const file of Array.isArray(raw) ? raw : []) {
    const abs = realFile(file, IMAGE)
    if (!abs || (allow && !allow.has(abs)) || files.includes(abs)) continue
    files.push(abs)
    if (files.length >= 24) break
  }
  return files
}
function mediaUrl(file) {
  const abs = realFile(file)
  if (!abs) return ""
  allowSource(abs)
  return `pianxi://frame/?path=${encodeURIComponent(abs)}`
}

function blank(name) {
  const title = clip(name, 24) || "未命名商品"
  return {
    id: `live-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: title,
    title,
    consoleName: "",
    category: "",
    brief: "",
    inserts: "",
    specs: { look: "", size: "", height: "", ship: "" },
    topics: [],
    video: "",
    banners: [],
    clips: [],
    designs: [],
    materials: [],
    promo: "",
    intro: [],
    script: [],
    pitches: [],
    replies: [],
    steers: [],
    clockStyle: "led",
    cardStyle: "seal",
    createdAt: new Date().toISOString(),
  }
}

function seedProduct() {
  const product = blank("富贵子")
  product.id = "fugui"
  product.title = "富贵籽"
  product.category = "绿植"
  product.video = realFile(SEED_VIDEO, VIDEO)
  const banner = realFile(SEED_BANNER, IMAGE)
  product.banners = banner ? [banner] : []
  product.intro = [
    { q: "尺寸", a: "株高大概 60 到 70 厘米，半米高左右。" },
    { q: "温度", a: "适宜 16℃ 到 28℃。冬天不要低于 5℃。超过 30℃ 就遮阴、通风，往叶面喷水降温。" },
    { q: "光照", a: "喜欢半阴和散射光，夏天避免烈日直晒。" },
    { q: "浇水", a: "盆土保持湿润，不要积水；夏天勤一点，冬天少浇。" },
    { q: "土壤", a: "土要疏松、排水好。" },
    { q: "施肥", a: "生长期薄肥勤施，大约两周一次。果子转红就停肥。" },
  ]
  product.script = [
    { k: "开场", t: "你先看这一串啊。红果缀在枝上，叶子又绿又亮。这就是富贵籽，也叫黄金万两，也叫百两金。\n\n今天这盆是大株。我跟你说，株高大概六十到七十公分，半米往上。你放家里有气势，也不怎么占地。" },
    { k: "寓意", t: "它籽多，果也密，一串一串往下垂。你想一下，这讲的就是多子多福、硕果累累。果子红，叶子呢一年四季都青着，合在一起就是富贵满堂、金玉满堂。\n\n名字也好听，对吧。富贵籽。你摆一盆，图的就是这个口彩，红红火火，鸿运当头。" },
    { k: "过节", t: "它是年宵花。秋天果子转红，能一直红到过年。挂果有九到十个月，春节、元宵都挂得住。\n\n你要是摆在玄关，开门就是一盆红，开门见喜。团圆饭旁边摆一盆，桌上也跟着热闹。走亲访友拎一盆送给长辈，就是祝他们硕果累累、日子红火。" },
    { k: "摆放", t: "最好看的地方，我一个一个跟你说啊。玄关，进门第一眼就是一蓬红果。客厅呢，茶几旁、沙发侧、电视柜边上，红果衬着绿叶，屋子都亮。餐厅边柜上，跟果盘、年货放一起，看着就喜庆。\n\n东边窗的散射光最舒服。朝南你就拉一层纱帘。别搁在空调口，也别搁暖气正对面。风一直吹，果子容易掉。" },
    { k: "光照", t: "它喜欢半阴，吃的是亮堂的散射光，不吃烈日。夏天太阳要是太猛的话，你一定要遮一下，别让中午的日头直晒，叶子会焦。\n\n春秋可以靠近窗边，果子会红得更透。要是太暗的话，果子颜色发闷，叶子看着也没精神。合适的温度大概是十六度到二十八度。要是过了三十度的话，你就遮遮阴、通通风，往叶子上喷点水，给它降降温。" },
    { k: "南方", t: "南方夏天热，太阳也晒。要是过了三十度的话，你拉上纱帘，把风打开，叶子上喷喷水。盆土保持湿润，千万别积着水。\n\n冬天南方屋里没那么冷。你放在亮堂、不灌冷风的地方就行。温度的话，还是别低于五度。土要松一点，水要排得走。生长期薄肥勤施，大约两周一次。果子一转红，你就停肥。" },
    { k: "北方", t: "北方到了冬天，室内干燥的话，窗外冷的话，你就把它放在靠窗、还比较亮的地方，让它吃散射光，别塞到背光的角落里。暖气出风口离远一点，也别贴着那块冰凉的玻璃。\n\n温度的话，守在五度以上就行。盆土干了再浇，少浇一点。空气要是干燥的话，就往叶子周围喷喷水，土别浇成一摊泥。嗯，挂果这几天少搬动，红果才挂得住。" },
    { k: "规格", t: "嗯，再跟你说一下这盆多大。株高大概六十到七十厘米，半米再高出一头。枝是挺着的，果是垂着的，一株就是一株。\n\n摆在玄关和客厅都挺有样子。不是巴掌大的小苗啊。是能直接当过年摆出来的大株。红果满枝，硕果累累，鸿运当头。" },
  ]
  return product
}

function sanitizePhrases(list) {
  const lines = []
  for (const item of Array.isArray(list) ? list : []) {
    const line = text(item, 80)
    if (!line) continue
    lines.push(line)
    if (lines.length >= 24) break
  }
  return lines
}

function sanitizeIntro(list) {
  const items = []
  for (const item of Array.isArray(list) ? list : []) {
    const q = clip(item && item.q, 12)
    const a = text(item && item.a, 240)
    if (!q || !a) continue
    items.push({ q, a })
    if (items.length >= 24) break
  }
  return items
}

function sanitizeScript(list) {
  const blocks = []
  for (const item of Array.isArray(list) ? list : []) {
    const k = clip(item && item.k, 12)
    const t = text(item && item.t, 2000)
    if (!k || !t) continue
    blocks.push({ k, t })
    if (blocks.length >= 800) break
  }
  return blocks
}

function axisOf(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(Math.min(4000, Math.max(-4000, n)) * 10) / 10
}

function scaleOf(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 1
  return Math.round(Math.min(1.28, Math.max(0.82, n)) * 100) / 100
}

function layerOf(value) {
  const n = Number.parseInt(value, 10)
  if (!Number.isFinite(n)) return 0
  return Math.min(8, Math.max(0, n))
}

function heightOf(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.round(Math.min(480, Math.max(156, n)))
}

function piecePlace(raw, withHeight) {
  if (!raw || typeof raw !== "object") return null
  const place = {
    x: axisOf(raw.x),
    y: axisOf(raw.y),
    size: scaleOf(raw.size),
    z: layerOf(raw.z),
  }
  if (withHeight) place.height = heightOf(raw.height)
  const untouched = !place.x && !place.y && place.size === 1 && !place.z && (!withHeight || !place.height)
  return untouched ? null : place
}

function sanitizeView(raw) {
  if (!raw || typeof raw !== "object") return null
  const zoom = Number(raw.zoom)
  const nx = Number(raw.nx)
  const ny = Number(raw.ny)
  if (!Number.isFinite(zoom) || zoom < 1 || zoom > 1.8) return null
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null
  return {
    zoom: Math.round(Math.min(1.8, zoom) * 1000) / 1000,
    nx: Math.round(Math.max(-1, Math.min(1, nx)) * 1000) / 1000,
    ny: Math.round(Math.max(-1, Math.min(1, ny)) * 1000) / 1000,
  }
}

function sanitizeDesk(raw) {
  if (!raw || typeof raw !== "object") return null
  const desk = {}
  const clock = piecePlace(raw.clock, false)
  const card = piecePlace(raw.card, true)
  const bannerZ = layerOf(raw.banner && raw.banner.z)
  if (clock) desk.clock = clock
  if (card) desk.card = card
  if (bannerZ) desk.banner = { z: bannerZ }
  return clock || card || bannerZ ? desk : null
}

function normalize(raw) {
  const product = blank(raw && raw.name)
  product.id = clip(raw && raw.id, 40) || product.id
  const rawClips = Array.isArray(raw && raw.clips) ? raw.clips.map((file) => String(file || "")) : []
  const shelf = !!(raw && raw.shelf) || rawClips.some((file) => file.includes(`${path.sep}live-shelf-pics${path.sep}`))
  if (shelf) product.shelf = true
  const nameMax = shelf ? 60 : 24
  product.name = clip(raw && raw.name, nameMax) || product.name
  product.title = clip(raw && raw.title, nameMax) || product.name
  product.consoleName = text(raw && raw.consoleName, 120) || savedConsoleName(product.id)
  product.category = clip(raw && raw.category, 16)
  product.brief = text(raw && raw.brief, 800)
  product.inserts = text(raw && raw.inserts, 600)
  product.specs = sanitizeSpecs(raw && raw.specs)
  product.topics = topicIdList(raw && raw.topics)
  product.video = realFile(raw && raw.video, VIDEO)
  const banners = []
  for (const file of Array.isArray(raw && raw.banners) ? raw.banners : []) {
    const abs = realFile(file, BANNER)
    if (abs && !banners.includes(abs)) banners.push(abs)
    if (banners.length >= 8) break
  }
  product.banners = banners
  product.clips = sanitizeClips(raw && raw.clips)
  product.designs = sanitizeDesigns(raw && raw.designs)
  product.materials = sanitizeMaterials(raw && raw.materials, product.designs)
  if (!product.materials.length && product.designs.length) product.materials = product.designs.slice()
  product.promo = realFile(raw && raw.promo, VIDEO)
  product.intro = sanitizeIntro(raw && raw.intro)
  product.script = sanitizeScript(raw && raw.script)
  product.pitches = sanitizeScript(raw && raw.pitches).slice(-120)
  if (!product.topics.length) product.topics = topicsFromScript(product.script).map((item) => item.id)
  product.replies = sanitizePhrases(raw && raw.replies)
  product.steers = sanitizeScript(raw && raw.steers).slice(0, 24)
  product.clockStyle = CLOCKS.has(raw && raw.clockStyle) ? raw.clockStyle : "led"
  product.cardStyle = CARDS.has(raw && raw.cardStyle) ? raw.cardStyle : "seal"
  const rates = [1, 1.5, 2, 2.5, 3]
  const rate = Number(raw && raw.rate)
  if (rates.includes(rate)) product.rate = rate
  const view = sanitizeView(raw && raw.view)
  if (view) product.view = view
  const desk = sanitizeDesk(raw && raw.desk)
  if (desk) product.desk = desk
  product.createdAt = raw && raw.createdAt || product.createdAt
  return product
}

function load() {
  if (board) return board
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), "utf8"))
    const products = (Array.isArray(data.products) ? data.products : []).map(normalize).filter((item) => item.id)
    board = { products }
  } catch {
    board = { products: [seedProduct()] }
    save()
  }
  return board
}

function save() {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
  fs.writeFileSync(storeFile(), JSON.stringify(board, null, 2))
}

function find(id) {
  load()
  return board.products.find((item) => item.id === id) || null
}

function summary(product) {
  return {
    id: product.id,
    name: product.name,
    title: product.title,
    consoleName: product.consoleName || "",
    category: product.category || "",
    videoName: product.video ? path.basename(product.video) : "",
    videoPath: product.video || "",
    videoUrl: mediaUrl(product.video),
    banners: product.banners.length,
    intro: product.intro.length,
    script: product.script.length,
    shelf: !!product.shelf,
  }
}

function detail(product) {
  return {
    ...summary(product),
    brief: product.brief || "",
    inserts: product.inserts || "",
    specs: sanitizeSpecs(product.specs),
    topics: topicIdList(product.topics),
    videoUrl: mediaUrl(product.video),
    videoPath: product.video || "",
    bannerList: product.banners.map((file) => ({
      path: file,
      name: path.basename(file),
      url: mediaUrl(file),
    })).filter((item) => item.url),
    clipList: (product.clips || []).map((file) => ({
      path: file,
      name: path.basename(file),
      url: mediaUrl(file),
    })).filter((item) => item.url),
    designList: (product.designs || []).map((file) => ({
      path: file,
      name: path.basename(file),
      url: mediaUrl(file),
    })).filter((item) => item.url),
    materialList: (product.materials || []).map((file) => ({
      path: file,
      name: path.basename(file),
      url: mediaUrl(file),
    })).filter((item) => item.url),
    promoPath: product.promo || "",
    promoUrl: mediaUrl(product.promo),
    intro: product.intro.map((item) => ({ ...item })),
    script: product.script.map((item) => ({ ...item })),
    pitches: (product.pitches || []).map((item) => ({ ...item })),
    replies: (product.replies || []).slice(),
    steers: (product.steers || []).map((item) => ({ ...item })),
    clockStyle: product.clockStyle,
    cardStyle: product.cardStyle,
    rate: product.rate || null,
    view: product.view || null,
    desk: product.desk || null,
  }
}

function liveBoard() {
  load()
  return { products: board.products.map(summary) }
}

function liveOpen(id) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  return { products: board.products.map(summary), opened: detail(product) }
}

function sniffPicture(body) {
  if (body[0] === 0x89 && body[1] === 0x50) return ".png"
  if (body[0] === 0xff && body[1] === 0xd8) return ".jpg"
  if (body.slice(0, 4).toString() === "RIFF" && body.slice(8, 12).toString() === "WEBP") return ".webp"
  return ".jpg"
}

function fetchShelfPicture(url, hops = 0) {
  return new Promise((resolve, reject) => {
    let parsed
    try { parsed = new URL(url) } catch { reject(new Error("bad")); return }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") { reject(new Error("bad")); return }
    const lib = parsed.protocol === "https:" ? https : http
    const req = lib.get(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Referer: "https://buyin.jinritemai.com/",
        Accept: "image/avif,image/webp,image/png,image/jpeg,*/*",
      },
    }, (res) => {
      const code = res.statusCode || 0
      if (code >= 300 && code < 400 && res.headers.location && hops < 4) {
        res.resume()
        fetchShelfPicture(new URL(res.headers.location, url).href, hops + 1).then(resolve, reject)
        return
      }
      const type = String(res.headers["content-type"] || "")
      if (code !== 200 || /video|text\/html/.test(type)) {
        res.resume()
        reject(new Error("bad"))
        return
      }
      const chunks = []
      let size = 0
      res.on("data", (chunk) => {
        size += chunk.length
        if (size > 8 * 1024 * 1024) req.destroy()
        else chunks.push(chunk)
      })
      res.on("end", () => {
        const body = Buffer.concat(chunks)
        if (body.length < 32) reject(new Error("bad"))
        else resolve(body)
      })
    })
    req.setTimeout(15000, () => req.destroy(new Error("bad")))
    req.on("error", reject)
  })
}

async function saveShelfPictures(id, urls) {
  const dir = path.join(app.getPath("userData"), "live-shelf-pics", id)
  fs.mkdirSync(dir, { recursive: true })
  const files = []
  let count = 0
  for (const raw of Array.isArray(urls) ? urls : []) {
    if (files.length >= 12) break
    const url = String(raw || "").trim()
    if (!/^https?:\/\//i.test(url)) continue
    count += 1
    try {
      const body = await fetchShelfPicture(url)
      const file = path.join(dir, `${String(count).padStart(2, "0")}${sniffPicture(body)}`)
      fs.writeFileSync(file, body)
      const abs = realFile(file, IMAGE)
      if (abs && !files.includes(abs)) files.push(abs)
    } catch { /* 这一张没有下下来，继续下一张 */ }
  }
  return files
}

function liveCreate(input) {
  const source = input && typeof input === "object" ? input : { name: input }
  const name = clip(source.name, source.fromShelf ? 60 : 24)
  if (!name) throw new Error("先写上商品名称。")
  load()
  const product = blank(name)
  product.name = name
  product.title = name
  product.consoleName = keepConsoleName(product.id, source.consoleName)
  product.category = clip(source.category, 16)
  product.brief = text(source.brief, 800)
  product.inserts = text(source.inserts, 600)
  product.specs = sanitizeSpecs(source.specs)
  product.topics = topicIdList(source.topics)
  product.intro = sanitizeIntro(source.intro)
  product.script = sanitizeScript(source.script)
  product.replies = sanitizePhrases(source.replies)
  product.steers = sanitizeScript(source.steers).slice(0, 24)
  if (source.video) {
    const video = realFile(source.video, VIDEO)
    if (!video) throw new Error("这段片子打不开。换一个 mp4 或 mov。")
    product.video = video
  }
  const banners = []
  for (const file of Array.isArray(source.banners) ? source.banners : []) {
    const abs = realFile(file, BANNER)
    if (abs && !banners.includes(abs)) banners.push(abs)
    if (banners.length >= 8) break
  }
  product.banners = banners
  product.clips = sanitizeClips(source.clips)
  if (source.fromShelf) product.shelf = true
  board.products.unshift(product)
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

async function liveImportShelf(goods) {
  load()
  const items = (Array.isArray(goods) ? goods : []).map((item, at) => ({
    name: clip(item && item.name, 60),
    id: String(item && item.id || "").replace(/\D/g, "").slice(0, 24),
    productId: String(item && item.productId || "").replace(/\D/g, "").slice(0, 24),
    index: String(item && item.index || "").replace(/\D/g, ""),
    at,
    images: Array.isArray(item && item.images) ? item.images : [],
  })).filter((item) => item.id.length >= 8 && item.name)
  const seen = new Set()
  const unique = []
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    unique.push(item)
  }
  const ranked = unique.every((item) => item.index) ? unique.slice().sort((a, b) => Number(a.index) - Number(b.index) || a.at - b.at) : unique
  const ids = []
  const createdIds = []
  let missed = 0
  for (const item of ranked) {
    const product = board.products.find((entry) => {
      const saved = String(entry.consoleName || "").replace(/\D/g, "")
      if (saved.length < 8) return false
      return saved === item.id || (item.productId.length >= 8 && saved === item.productId)
    })
    if (product) {
      ids.push(product.id)
      continue
    }
    const wanted = item.images.filter((url) => /^https?:\/\//i.test(String(url || ""))).slice(0, 12).length
    const files = await saveShelfPictures(item.id, item.images)
    missed += Math.max(0, wanted - files.length)
    const made = liveCreate({ name: item.name, consoleName: item.id, clips: files, fromShelf: true })
    const created = find(made.opened.id)
    if (!created) continue
    createdIds.push(created.id)
    ids.push(created.id)
  }
  if (ids.length) liveReorder(ids)
  return {
    products: board.products.map(summary),
    ids,
    createdIds,
    created: createdIds.length,
    total: ranked.length,
    missed,
  }
}

function liveSave(id, patch) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  const next = patch || {}
  if (next.name != null) {
    const name = clip(next.name, product.shelf ? 60 : 24)
    if (!name) throw new Error("先写上商品名称。")
    product.name = name
    product.title = name
  }
  if (next.consoleName != null) product.consoleName = keepConsoleName(id, next.consoleName)
  if (next.category != null) product.category = clip(next.category, 16)
  if (next.brief != null) product.brief = text(next.brief, 800)
  if (next.inserts != null) product.inserts = text(next.inserts, 600)
  if (next.specs != null) product.specs = sanitizeSpecs(next.specs)
  if (next.topics != null) product.topics = topicIdList(next.topics)
  if (next.title != null && next.name == null) {
    const title = clip(next.title, product.shelf ? 60 : 24)
    if (title) product.title = title
  }
  if (next.video != null) {
    if (!String(next.video).trim()) product.video = ""
    else {
      const video = realFile(next.video, VIDEO)
      if (!video) throw new Error("这段片子打不开。换一个 mp4 或 mov。")
      product.video = video
    }
  }
  if (Array.isArray(next.banners)) {
    const banners = []
    for (const file of next.banners) {
      const abs = realFile(file, BANNER)
      if (abs && !banners.includes(abs)) banners.push(abs)
      if (banners.length >= 8) break
    }
    product.banners = banners
  }
  if (Array.isArray(next.clips)) product.clips = sanitizeClips(next.clips)
  if (Array.isArray(next.materials)) {
    const files = sanitizeMaterials(next.materials, null)
    if (files.length) {
      product.designs = sanitizeDesigns([...(product.designs || []), ...files])
      product.materials = sanitizeMaterials(files, product.designs)
    }
  }
  if (Array.isArray(next.intro)) product.intro = sanitizeIntro(next.intro)
  if (Array.isArray(next.script)) product.script = sanitizeScript(next.script)
  if (Array.isArray(next.pitches)) product.pitches = sanitizeScript(next.pitches).slice(-120)
  if (Array.isArray(next.replies)) product.replies = sanitizePhrases(next.replies)
  if (Array.isArray(next.steers)) product.steers = sanitizeScript(next.steers).slice(0, 24)
  if (next.clockStyle) product.clockStyle = CLOCKS.has(next.clockStyle) ? next.clockStyle : product.clockStyle
  if (next.cardStyle) product.cardStyle = CARDS.has(next.cardStyle) ? next.cardStyle : product.cardStyle
  if (next.rate != null) {
    const rates = [1, 1.5, 2, 2.5, 3]
    const rate = Number(next.rate)
    if (rates.includes(rate)) product.rate = rate
  }
  if (Object.prototype.hasOwnProperty.call(next, "view")) {
    const view = sanitizeView(next.view)
    if (view) product.view = view
    else delete product.view
  }
  if (Object.prototype.hasOwnProperty.call(next, "desk")) {
    const desk = sanitizeDesk(next.desk)
    if (desk) product.desk = desk
    else delete product.desk
  }
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

function liveReorder(ids) {
  load()
  const order = (Array.isArray(ids) ? ids : []).map((id) => String(id || "")).filter(Boolean)
  const byId = new Map(board.products.map((item) => [item.id, item]))
  const next = []
  const seen = new Set()
  for (const id of order) {
    const item = byId.get(id)
    if (!item || seen.has(id)) continue
    next.push(item)
    seen.add(id)
  }
  for (const item of board.products) {
    if (!seen.has(item.id)) next.push(item)
  }
  const same = next.length === board.products.length && next.every((item, index) => item === board.products[index])
  if (!same) {
    board.products = next
    save()
  }
  return liveBoard()
}

function liveRemove(id) {
  load()
  const before = board.products.length
  board.products = board.products.filter((item) => item.id !== id)
  if (board.products.length === before) throw new Error("这个商品不在了。")
  save()
  return liveBoard()
}

function liveSetVideo(id, file) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  if (!file) {
    product.video = ""
  } else {
    const abs = realFile(file, VIDEO)
    if (!abs) throw new Error("这段片子打不开。换一个 mp4 或 mov。")
    product.video = abs
  }
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

function liveAddBanners(id, files) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  for (const file of Array.isArray(files) ? files : []) {
    const abs = realFile(file, BANNER)
    if (!abs || product.banners.includes(abs)) continue
    product.banners.push(abs)
    if (product.banners.length >= 8) break
  }
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

function liveDropBanner(id, file) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  const abs = realFile(file, BANNER) || path.resolve(String(file || ""))
  product.banners = product.banners.filter((item) => item !== abs && item !== file)
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

const COPY_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const COPY_INPUT_YUAN = 3
const COPY_OUTPUT_YUAN = 15

function textTokens(value) {
  let count = 0
  for (const char of String(value || "")) count += /[\u3400-\u9fff]/.test(char) ? 1 : 0.25
  return Math.ceil(count)
}

function formatYuan(yuan) {
  if (!Number.isFinite(yuan) || yuan <= 0) return "0 元"
  if (yuan < 0.01) return "不到 0.01 元"
  return `${yuan.toFixed(2)} 元`
}

function copySource(input) {
  const name = clip(input && input.name, 24)
  const category = clip(input && input.category, 16)
  if (!name) throw new Error("先写上商品名称。")
  if (!category) throw new Error("先写上这款商品的类目。")
  return {
    name,
    category,
    brief: text(input && input.brief, 800),
    inserts: text(input && input.inserts, 600),
  }
}

function estimateText(system, user, outputTokens) {
  const inputTokens = textTokens(system) + textTokens(user) + 20
  const yuan = (inputTokens * COPY_INPUT_YUAN + outputTokens * COPY_OUTPUT_YUAN) / 1000000
  return { money: formatYuan(yuan), yuan }
}

function briefInstruction() {
  return [
    "根据类目和商品名，写出直播卡片上要滚动的几条基本信息。",
    "只输出 4 到 6 行。一行就是卡片上的一条，左边是标签，右边是标签下面那一句。",
    "每行写成「标签：内容」。标签两到六个字，用这件事本身，比如好不好养、光照、浇水、尺寸。",
    "不要把「关注点」或「说明」写成标签，也不要拆成两行。",
    "内容写答案，不要再写成一个问题。不超过 24 个字。",
    "尺寸、数字就写在这一行的内容里。卡片上显示的就是这一行，不要另写一个不同的数字。",
    "已经给到的尺寸和数字必须原样写进对应的一行，不要换一个数。没给到的精确价格和年份不要编。",
    "只属于给定的类目，不要串到别的品类。只输出这些行，不要标题，不要编号，不要解释。",
  ].join("\n")
}

function briefRows(brief) {
  const lines = String(brief || "").split(/\n|\\n/).map((line) => line.trim().replace(/^[0-9]+[.、)\]]\s*/, "")).filter(Boolean)
  const items = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const at = line.search(/[：:]/)
    if (at <= 0) continue
    const label = line.slice(0, at).trim()
    const value = line.slice(at + 1).trim()
    if (!label || !value) continue
    const next = lines[i + 1] || ""
    const nextAt = next.search(/[：:]/)
    const nextLabel = nextAt > 0 ? next.slice(0, nextAt).trim() : ""
    const nextValue = nextAt > 0 ? next.slice(nextAt + 1).trim() : ""
    if ((label === "关注点" || label === "问题") && (nextLabel === "说明" || nextLabel === "答案" || nextLabel === "回复") && nextValue) {
      items.push({ q: value, a: nextValue })
      i += 1
    } else if (label !== "说明" && label !== "答案" && label !== "回复") {
      items.push({ q: label, a: value })
    }
    if (items.length >= 8) break
  }
  return items
}

function spokenTone() {
  return [
    "这是对着镜头随口讲，不是文章，也不是提前写好的稿。念出来要像一个人在介绍手里这款。",
    "句子不要一样长，也不要一样的结构。可以先短短冒一句，再补两句，也可以说到一半改口。不要每段都收成「判断一句，补充一句，再收住一句」。",
    "用词就用平时嘴上的词。看到什么就叫什么，不要换成书面词。不要用比喻把产品写成景物，不要写「像云一样」「一层一层铺开」「清瘦」「秀气」「清雅」「静心」「雾蒙蒙」。不要堆四字词，不要「不仅……而且……」。",
    "语气词可以有，放在换气、把口气放软的地方，比如「啊」「吧」「嗯」「就是」「你看」「这个」。不要每句都加，也不要整段干巴巴一个都没有。不要写成「的啊」。不要写「呀」。不是问句就不要加「呢」。",
    "段的开头不要念方面的名字，也不要「先看它的某某」「再说某某」「说到某某」「接下来说某某」。这些名字只写在 k 里。",
    "句子和句子要接住。上一句说了尺寸，下一句就接着说这个尺寸摆出来什么样；上一句说了发货，下一句就说收到之后怎么样。不要一句甩开一句。同一个词可以再说一遍，不要为了不重复去换词。",
    "不要说「你放心」「我跟你讲」「你别担心」「你想一下」。不要写「还有人问」「有人问」「很多人问」「这些还有人问」，也不要假装直播间有人刚问了什么。",
    "只学这个口气，不要照抄这件事：「你看这个，拿在手里挺实在。大小就这么一块，桌面上搁得下。发货是整件走的，到手就能用。」",
  ].join("\n")
}

function spokenTail() {
  return "像对着镜头随口讲。句子长短不齐，不要念小标题，不要写成景物描写。语气词在换气的地方带一个就行，不要每句都加，也不要写成「的啊」。不要写「呀」。不是问句就不要加「呢」。"
}

function productOpen() {
  return [
    "把这款请上来时，用切换到下一款的口气，嘴里带上商品名。可以像「我们接下来再给大家上一款」接上商品名，也可以像「再给大家切换到这一款」接上商品名。就这一类意思，说法换一换，不要每款都用同一句。",
    "不要说「来，大伙往这看」。可以说「大伙往这看」。",
    "不要说「今天」。不要写成「今天给你们带的这款是」再加商品名。",
  ].join("")
}

function withoutYa(value) {
  return String(value || "").replace(/呀/g, "")
}

function withoutLooseNe(value) {
  return String(value || "").replace(/呢/g, (mark, offset, text) => {
    const before = text.slice(0, offset)
    const after = text.slice(offset + 1)
    const breaks = ["。", "！", "？", "，", "、", "!", "?", "\n"]
    let start = -1
    for (const ch of breaks) start = Math.max(start, before.lastIndexOf(ch))
    let endRel = after.length
    let ending = ""
    for (const ch of breaks) {
      const at = after.indexOf(ch)
      if (at >= 0 && at < endRel) {
        endRel = at
        ending = ch
      }
    }
    const clause = before.slice(start + 1) + "呢" + after.slice(0, endRel) + ending
    const question = ending === "？" || ending === "?" || /[吗么]|行不行|能不能|是不是|有没有|好不好|要不要|会不会|对不对|哪里|哪儿|怎么|为什么|什么|谁|哪|多少/.test(clause)
    return question ? "呢" : ""
  })
}

function polishSpeech(value) {
  return withoutLooseNe(withoutYa(value))
}

const PLANT_TOPICS = [
  { id: "look", k: "长相", name: "长相", cover: "讲眼前这款：颜色、质地、轮廓。用指着它的话说，不要写成景物描写。" },
  { id: "size", k: "尺寸", name: "尺寸", cover: "讲长宽高和占地。给定的数字原样用。没写的只说大概，不要编精确规格。" },
  { id: "meaning", k: "寓意", name: "寓意", cover: "讲自己用着图个什么，送人又图个什么。用一句白话说完，不要用成套的好词。" },
  { id: "place", k: "场景", name: "场景", cover: "讲能放哪、用在什么场合。挑一两个地方说完就停，不要排成同一句式。" },
  { id: "light", k: "环境", name: "环境", cover: "讲适合什么环境。只按给到的事实说，没给的不要编。" },
  { id: "water", k: "用法", name: "用法", cover: "讲怎么用、用错了会怎样。只按给到的事实说，没给的不要编。" },
  { id: "climate", k: "条件", name: "条件", cover: "讲怕不怕冷热、潮湿、干燥。只按给到的事实说，没给的不要编。" },
  { id: "care", k: "好用", name: "好用", cover: "讲新手费不费事，平时要不要盯着。" },
  { id: "growth", k: "使用", name: "使用", cover: "讲用一段时间会怎样。资料里有周期就按那个讲，没有就不要编周期。" },
  { id: "soil", k: "保养", name: "保养", cover: "讲怎么保养、多久更换配件或耗材。没给的不要编。" },
  { id: "safe", k: "注意", name: "注意", cover: "讲有没有尖角、能不能让小孩或宠物靠近。没有依据的危害不要说死。" },
  { id: "ship", k: "发货", name: "发货", cover: "讲怎么打包发货，配件带不带，路上磕碰算不算正常，到了怎么处理。" },
]

const LOCKED_TOPICS = new Set(["look", "size", "ship"])

function sanitizeSpecs(raw) {
  const item = raw && typeof raw === "object" ? raw : {}
  return {
    look: text(item.look, 160),
    size: text(item.size, 80),
    height: text(item.height, 40),
    ship: text(item.ship, 200),
  }
}

function plantTopics(ids) {
  const wanted = new Set(Array.isArray(ids) ? ids.map((id) => String(id || "")) : [])
  return PLANT_TOPICS.filter((item) => wanted.has(item.id) && !LOCKED_TOPICS.has(item.id))
}

function topicIdList(raw) {
  const wanted = new Set(Array.isArray(raw) ? raw.map((id) => String(id || "")) : [])
  return PLANT_TOPICS.filter((item) => wanted.has(item.id)).map((item) => item.id)
}

function topicsById(ids) {
  const wanted = new Set(topicIdList(ids))
  return PLANT_TOPICS.filter((item) => wanted.has(item.id))
}

function topicOfKey(key) {
  const text = String(key || "").trim()
  if (!text || text === "引出") return null
  return PLANT_TOPICS.find((item) => text === item.k || text === item.name || text.startsWith(item.k)) || null
}

function topicsFromScript(script) {
  const ids = []
  for (const block of Array.isArray(script) ? script : []) {
    const topic = topicOfKey(block && block.k)
    if (topic && !ids.includes(topic.id)) ids.push(topic.id)
  }
  return topicsById(ids)
}

function roundTopics(topics, script) {
  const recent = new Set()
  for (const block of (Array.isArray(script) ? script : []).slice(-8)) {
    const topic = topicOfKey(block && block.k)
    if (topic) recent.add(topic.id)
  }
  const waiting = topics.filter((item) => !recent.has(item.id))
  return (waiting.length ? waiting : topics).slice(0, 3)
}

function topicCover(topic, specs) {
  if (topic.id === "look") return `外观按主播定的原样讲，不要换成另一种样子：「${specs.look}」。`
  if (topic.id === "size") {
    const bits = []
    if (specs.size) bits.push(`尺寸是「${specs.size}」`)
    if (specs.height) bits.push(`整体高度是「${specs.height}」`)
    return `${bits.join("，")}。数字和说法原样用，不要另编尺寸或高度。`
  }
  if (topic.id === "ship") return `发货按主播定的原样讲：「${specs.ship}」。不要改发货方式、时间和带不带盆。`
  return topic.cover
}

function styledSource(input) {
  const source = copySource(input)
  source.specs = sanitizeSpecs(input && input.specs)
  const picked = new Set(plantTopics(input && input.topics).map((item) => item.id))
  if (source.specs.look) picked.add("look")
  if (source.specs.size || source.specs.height) picked.add("size")
  if (source.specs.ship) picked.add("ship")
  source.topics = PLANT_TOPICS.filter((item) => picked.has(item.id)).map((item) => ({ ...item, cover: topicCover(item, source.specs) }))
  if (!source.topics.length) throw new Error("先写下外观、尺寸、高度或发货，或勾上要讲的内容。")
  return source
}

function topicLead(topics) {
  const bridge = "每一段一开口，用一句口头把这件事提起来，再讲内容。像随口说「我再给大家说说它这个温度」，或者说「怎么养」，换成这一段自己的事。每段换一种说法。不要念「长相」「尺寸」「寓意」这些标签，也不要说「先看」「再说」「接下来说」。"
  if (topics.length === 1) {
    const topic = topics[0]
    return `商品名引出之后，只讲这一件事。再写成 3 到 4 段，连成一套能直接开口的讲解，不要只丢一句。这几段的 k 都是「${topic.k}」，k 不要写进嘴里。${bridge}${topic.cover}`
  }
  const order = topics.map((item, index) => `${index + 2}. k 必须是「${item.k}」。k 不要写进嘴里，用一句口头把这件事提起来再讲。${item.cover}`).join("\n")
  return `商品名引出之后，按下面的顺序正好再写 ${topics.length} 段。一段只讲一个方面，顺序不能换。${bridge}合在一起是一套完整讲解，不是把条目念一遍。\n${order}`
}

function scriptInstruction(category, inserts, topics) {
  const lines = [
    "你在给直播间写主播照着讲的话。只输出 JSON，不要解释。",
    "JSON 形状：{\"title\":\"\",\"intro\":[{\"q\":\"\",\"a\":\"\"}],\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    "title 是画面右下角卡片上的短名字，不超过 8 个字。",
    "给了商品基本信息时，卡片按那些行原样滚。intro 照抄那些行：q 是冒号左边，a 是冒号右边，不要改字，也不要另写一个尺寸。",
    "没有商品基本信息时，intro 才是卡片里往上滚的短句，4 到 6 条，和讲解里的事实一致。q 是两到六个字，a 不超过 40 个字。",
    "整场第一段先把这款请出来，放在 script 的第一段。k 必须是「引出」。这一段就一两句，先不讲尺寸、发货和用法。",
    productOpen(),
    topicLead(topics),
    "段的长短要交叉。短的一段三十到五十字，一个意思说完就收。长的一段一百到两百字，顺着一个意思多讲几句。短的和长的轮着来，不要连着两段都短，也不要连着两段都长。不要把每一段都写成三四十个字，也不要把每一段都写成三四百字。",
    "按主播定好的尺寸、发货情况和已经给到的用法往下讲。讲尺寸就说尺寸，讲发货就说怎么发，讲特点就按给到的事实说。不要用「你放心」「我跟你讲」「你别担心」「你想一下」。不要写「还有人问」「有人问」「很多人问」这种假装有人提问的话。不要用「首先」「另外」「再看规格」这种条目开头，也不要像念稿，一句一句把字读完。",
    spokenTone(),
    "要紧的一句可以说两遍，像「放在室内就可以，放在室内就可以」。可以当场改口，像「不是花期啊，就是它这个果子」。说完这一点，就接着讲下一点。",
    "说到能放哪，挑一两个地方讲完就停。不要把电视机前、床头柜、书桌、阳台排成同一句式。不要用「呢」来接。",
    "意思说清楚就行。干燥、怕冻、别暴晒，用一句能听懂的话说。不要缩成两个字，也不要写成对仗。",
    "句子不用工整，不用对仗，也不用把每个字都修圆。磕巴、改口、说半句又接上，都可以。这段的意思说到了就行。",
    "上一段讲完，下一段先轻轻接住刚才的话，再用一句把这个新的点引出来，然后才讲内容。像刚讲完样子，就接一句再引出用法或尺寸，不要上一段还在看外观，下一段突然就跳开。整场最开头是引出商品名。后面每一段都要听得出接着刚才，也听得出这一段要讲什么。",
    "承接不要用「因此」「此外」「那么」「地方放好了」「养起来不费事」这种书面过渡。把短的书面词说开。不要写「都能放」，要写成「这个放，我觉得都能放下」。引出每个点的那一句换着说，不要变成每段都一样的套话。",
    "讲解的口气和用词，用这个类目的直播间里讲得顺的那种。把尺寸、发货、用法这些事直接讲清楚。不要写成说明书，也不要写成硬广。",
    "第一段引出不算方面。后面只讲上面点名的这些方面，没点到的不要另起一段。整场留在这个类目里，不要串到别的品类。",
    "类目是绿植或花卉时，没给到花和果，就不要把整场写成赏花。资料里有花有果再讲花期果期。其他类目只用它自己的讲法。",
    "没有给到的具体数字不要编成精确规格。外观、尺寸、整体高度和发货，只按主播定死的原话讲，数字、范围和发货方式一个都不要改。这四样没定的，不要编一个样子、尺寸、高度或发货方式。商品基本信息里已经写了的其他数字，讲解里必须用同一个数。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
  ]
  if (String(inserts || "").trim()) {
    lines.push(
      "主播另外定了穿插语。这些是要讲到的事实，数字和范围不能改。不是每一段都要讲全。",
      "不要把穿插语单独写成一段，也不要把原句贴在段尾。顺着这一段正在讲的话，用口头带出来。",
      "穿插语里的价格不要每一段都说。整场话术里换着说法提两三次就够，其他段不要报价格。",
      "其他穿插语散在整场话术里。讲到相关的地方就带一句，比如发货方式在讲包装、讲收到、讲下单的时候说出来，不要攒成最后一段的清单。"
    )
  }
  return lines.join("\n")
}

function bannerPrompt(source) {
  return [
    "参考图只学版式，不要照抄上面的字，也不要照抄它的图案。",
    "做一条直播专场横幅，横构图，浮在画面上，不是海报，不是照片，不是方框卡片。",
    "版式：中间是朱红描边的描金立体大字，字就是商品名；下面一条米黄卷轴缎带，写一句四个到八个字的短句；左右用和这个类目相称的图形托住标题；左边一枚小竖章，右边一枚圆章。",
    `商品名必须写成「${source.name}」。`,
    `类目是「${source.category || "商品"}」。左右图形只用这个类目自己的，不要画成别的品类。`,
    "背景必须是均匀的纯黑，不要场景、天空、桌子、渐变和边框。横幅不要贴到四边，上下留空。主体以外全部留黑，方便抠成透明底。",
    "不要水印，不要英文乱码，不要二维码。",
  ].join("")
}

const PUNCH_BANNER = `
import sys
from PIL import Image
path = sys.argv[1]
im = Image.open(path).convert("RGBA")
w, h = im.size
px = im.load()

def coverage():
    clear = solid = total = 0
    for y in range(0, h, 4):
        for x in range(0, w, 4):
            total += 1
            a = px[x, y][3]
            if a < 16:
                clear += 1
            elif a > 200:
                solid += 1
    return clear / max(1, total), solid / max(1, total)

corners = ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3))
clear, solid = coverage()
if max(px[x, y][3] for x, y in corners) < 12 and clear > 0.12 and solid > 0.08:
    im.save(path, "PNG")
    sys.exit(0)
bg = tuple(sum(px[x, y][i] for x, y in corners) // 4 for i in range(3))

def dist(rgb):
    return ((rgb[0] - bg[0]) ** 2 + (rgb[1] - bg[1]) ** 2 + (rgb[2] - bg[2]) ** 2) ** 0.5

seen = bytearray(w * h)
stack = []

def consider(x, y):
    if x < 0 or y < 0 or x >= w or y >= h:
        return
    i = y * w + x
    if seen[i]:
        return
    r, g, b, a = px[x, y]
    d = dist((r, g, b))
    if d > 52:
        return
    seen[i] = 1
    if d < 24:
        px[x, y] = (r, g, b, 0)
    else:
        px[x, y] = (r, g, b, min(a, int(255 * (d - 24) / 28)))
    stack.append((x, y))

for x in range(w):
    consider(x, 0)
    consider(x, h - 1)
for y in range(h):
    consider(0, y)
    consider(w - 1, y)
while stack:
    x, y = stack.pop()
    consider(x - 1, y)
    consider(x + 1, y)
    consider(x, y - 1)
    consider(x, y + 1)
clear, solid = coverage()
if clear < 0.12 or solid < 0.08:
    sys.stderr.write("NOT_CLEAR")
    sys.exit(2)
im.save(path, "PNG")
`

function punchBanner(file) {
  try {
    execFileSync("python3", ["-c", PUNCH_BANNER, file], { timeout: 20000 })
  } catch (error) {
    const detail = String(error && error.stderr || "")
    if (detail.includes("NOT_CLEAR")) throw new Error("横幅没有做成透明底。可以再试一次。")
    throw new Error("横幅没有存成透明图。可以再试一次。")
  }
}

function bannerStyleReference() {
  const src = realFile(SEED_BANNER, IMAGE)
  if (!src) return ""
  const dest = path.join(app.getPath("userData"), "live-banners", "style-on-black.png")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const script = `
import sys
from PIL import Image
src, dest = sys.argv[1], sys.argv[2]
art = Image.open(src).convert("RGBA")
plate = Image.new("RGB", art.size, (0, 0, 0))
plate.paste(art, mask=art.getchannel("A"))
plate.save(dest, "PNG")
`
  try {
    execFileSync("python3", ["-c", script, src, dest], { timeout: 20000 })
  } catch {
    return ""
  }
  return realFile(dest, IMAGE)
}

function briefUser(input) {
  const source = copySource(input)
  const facts = text(input && input.facts, 500)
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    facts ? `已有事实。同一件事的尺寸和数字按这里原样写进对应的一行，不要换一个数：\n${facts}` : "",
  ].filter(Boolean).join("\n")
}

function estimateLiveBrief(input) {
  return estimateText(briefInstruction(), briefUser(input), 280)
}

function specLines(specs) {
  const item = specs || {}
  const lines = []
  if (item.look) lines.push(`外观，原样讲：「${item.look}」。`)
  if (item.size) lines.push(`尺寸，原样讲：「${item.size}」。`)
  if (item.height) lines.push(`整体高度，原样讲：「${item.height}」。`)
  if (item.ship) lines.push(`发货，原样讲：「${item.ship}」。`)
  if (!lines.length) return "外观、尺寸、整体高度和发货还没定，这四样不要编。"
  return `主播定死的事实，数字和说法不要改：\n${lines.join("\n")}`
}

function scriptUser(source) {
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `商品基本信息，每一行都会原样出现在卡片上。讲到同一件事时，用这一行里的说法和数字，不要改成另一个尺寸：\n${source.brief}` : "还没有基本信息，按类目和商品名来写。",
    specLines(source.specs),
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    `第一段把「${source.name}」请上来。${productOpen()}`,
    "后面每一段先用一句口头把这件事提起来，再讲内容。不要念小标题。",
    `要讲的顺序只给你看，不要在话里报幕：${source.topics.map((item) => item.k).join("、")}。`,
    source.topics.length === 1 ? "只围绕这一方面，写成一套能直接讲的话。" : "每段对上一个方面，串成一套完整讲解。",
    "段的长短要交叉。短的一段三十到五十字，长的一段一百到两百字，轮着来。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function plantLines(input) {
  return sanitizeIntro(input && input.intro).map((item) => `${item.q}：${item.a}`).join("\n")
}

function freeInstruction(category, inserts) {
  const lines = [
    "你在直播间开讲。没有现成稿子，对着这款商品自由发挥。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    "连着写 4 到 6 段，一段接一段放进 script。不要只写一段。",
    variedSpeech(),
    "第一段先把这款请上来，再顺着自己的话往下说。不要套固定清单，不要每段换一个条目标题。",
    productOpen(),
    "k 是两到四个字。t 对着一个人讲。短的一段就是一两句，长的一段可以分成两三小句接着说。",
    "上一段讲完，下一段先接住刚才那几个字。请上台的那一句可以用「接下来」。后面段和段的承接不要用「因此」「此外」「接下来」「那么」。",
    "直接讲这件事。不要用「你放心」「我跟你讲」「你别担心」「你想一下」，也不要说「还有人问」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。按这款商品来讲，不要换成别的品类。`,
    "下面给了这款的事实。尺寸、用法和已经写明的数字按原意讲，不要改。没给的数字不要编成精确规格。",
    "不要报倒计时，不要说还剩多少分钟，也不要说快要下播。",
  ]
  if (String(inserts || "").trim()) {
    lines.push(
      "穿插语是要讲到的事实，数字和范围不能改。不是每一段都要讲全。",
      "不要把穿插语单独写成一段，也不要把原句贴在段尾。顺着正在讲的话，用口头带出来。",
      "价格不要每一段都说。这几段里最多一段带到价格，其他段不要报价格。",
      "其他穿插语散在这几段里。讲到相关的地方就带一句，不要每段都重复，也不要攒成清单。"
    )
  }
  return lines.join("\n")
}

function freeUser(source) {
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `已有描述：${source.brief}` : "",
    source.facts ? `这款商品的事实，数字不要改：\n${source.facts}` : "按商品名和类目，把这款讲明白。没给的数字不要编。",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    "按这款商品自由发挥。这一次连着写出 4 到 6 段。短的大约三四十个字，长的一百多个字，交叉着来。不要每段都差不多长，也不要把每段都写成三四百字。顺着往下说。不要念条目。价格只放在其中一段。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function estimateLiveFree(input) {
  const source = { ...copySource(input), facts: plantLines(input) }
  return estimateText(freeInstruction(source.category, source.inserts), freeUser(source), 700)
}

async function writeLiveFree(input) {
  const source = { ...copySource(input), facts: plantLines(input) }
  const content = await askCopy({
    name: "直播开讲",
    system: freeInstruction(source.category, source.inserts),
    user: freeUser(source),
    maxTokens: 3072,
    fallbackYuan: estimateLiveFree(input).yuan,
    detail: "自由开讲写好了",
    sentKind: "直播开讲",
  })
  try {
    return parseContinue(content, [])
  } catch {
    throw new Error("这一次没有写出来。可以再试一次。")
  }
}

const PITCH_ANGLES = [
  "直播间里怎么把这款请上来，再顺着名字一直讲下去",
  "直播间里可以反复讲的卖点，以及怎么指着它说",
  "围绕名字想象一段能念的来历，和它在家里怎么用",
  "这款适合谁、放在哪，直播里怎么劝人留下来看",
]

function pitchAngle(index) {
  const at = Math.abs(Math.round(Number(index) || 0)) % PITCH_ANGLES.length
  return PITCH_ANGLES[at]
}

function pitchInstruction(angle) {
  return [
    "你在给直播间写主播可以照着念的话。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"t\":\"\"}]}",
    "写成一段能在直播里连续念的话，大约 400 到 600 个字。不要只写几十个字就停。",
    "拆成 12 到 18 句。每一句是一句完整的口播，说完一个意思就停下，句末用句号、问号或叹号。",
    "不要把一个词、半句话单独写成一条。逗号只用在一句里面换气。",
    `这一次主要写${angle}。只给你商品名称，可以围绕这个名字发挥想象，把直播间里怎么讲写具体：怎么开口、怎么指着它讲、卖点怎么说、适合谁、放在什么地方、用的时候是什么样子、怎么收住再接下一个。`,
    "没有给到的价格、尺寸、重量和发货方式不要编成具体数字。",
    spokenTone(),
    "不要标题，不要编号，不要解释。",
  ].join("\n")
}

function pitchUser(name) {
  return `商品名称：${name}`
}

function splitSpokenLines(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim()
  if (!raw) return []
  const parts = raw.split(/(?<=[。！？，])/).map((item) => item.trim()).filter(Boolean)
  const merged = []
  for (const part of parts) {
    const bare = part.replace(/[。！？，、\s]/g, "")
    if (bare.length <= 1 && merged.length) merged[merged.length - 1] += part
    else if (bare) merged.push(part)
  }
  return merged
}

function parsePitch(raw) {
  let lines = []
  let body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(body.slice(start, end + 1))
      const script = Array.isArray(data && data.script) ? data.script : []
      lines = script.flatMap((item) => splitSpokenLines(item && (item.t || item.text)))
    } catch { lines = [] }
  }
  if (!lines.length) lines = splitSpokenLines(body.replace(/[{}[\]"]/g, " "))
  const blocks = lines.map((t) => ({ k: "口播", t: polishSpeech(t) })).filter((item) => item.t)
  if (!blocks.length) throw new Error("这一段没有写出来。可以再试一次。")
  return blocks.slice(0, 24)
}

function estimateLivePitch(input) {
  const name = clip(input && input.name, 60)
  return estimateText(pitchInstruction(pitchAngle(input && input.taken)), pitchUser(name), 1400)
}

async function writeLivePitch(input) {
  const name = clip(input && input.name, 60)
  if (!name) throw new Error("先写上商品名称。")
  const taken = Math.max(0, Math.round(Number(input && input.taken) || 0))
  const content = await askCopy({
    name: "按名称写稿",
    system: pitchInstruction(pitchAngle(taken)),
    user: pitchUser(name),
    maxTokens: 2400,
    fallbackYuan: estimateLivePitch({ name, taken }).yuan,
    detail: "按名称写的口播写好了",
    sentKind: "直播口播",
  })
  const script = parsePitch(content)
  const product = input && input.id ? find(input.id) : null
  if (product) {
    product.pitches = sanitizeScript(script).slice(0, 24)
    save()
    return { script, opened: detail(product) }
  }
  return { script }
}

function estimateLiveScript(input) {
  if (input && input.free) return estimateLiveFree(input)
  const source = styledSource(input)
  const system = scriptInstruction(source.category, source.inserts, source.topics)
  const tokens = source.topics.length === 1 ? 900 : Math.min(3200, 420 * source.topics.length)
  return estimateText(system, scriptUser(source), tokens)
}

function estimateLiveBanner() {
  const yuan = imageCharge(Boolean(realFile(SEED_BANNER, IMAGE))).yuan
  return { money: formatYuan(yuan), yuan }
}

function parseCopy(raw) {
  let body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start >= 0 && end > start) body = body.slice(start, end + 1)
  let data
  try { data = JSON.parse(body) } catch { throw new Error("稿子没有写好。可以再试一次。") }
  let intro = sanitizeIntro(data && data.intro)
  const script = sanitizeScript(data && data.script).map((block) => ({ ...block, t: polishSpeech(block.t) })).filter((block) => block.t)
  if (!script.length) throw new Error("稿子没有写好。可以再试一次。")
  if (!intro.length) {
    intro = script.filter((block) => block.k && block.k !== "引出").slice(0, 6).map((block) => ({
      q: clip(block.k, 12),
      a: clip(String(block.t || "").split(/[。！？]/)[0], 40),
    })).filter((item) => item.q && item.a)
  }
  if (!intro.length) intro = [{ q: "这款", a: clip(script[0].t, 40) }]
  return { title: clip(data && data.title, 24), intro, script }
}

function copyFailure(status, body) {
  let code = ""
  let message = ""
  try {
    const error = JSON.parse(body).error || {}
    code = String(error.code || "")
    message = String(error.message || "")
  } catch { message = "" }
  if (code === "AccountOverdueError" || /overdue balance/i.test(message)) {
    return "方舟账户有欠费。这把 Key 是好的，到方舟控制台把欠费补上，再来写。"
  }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 404 || /has not activated/i.test(message)) return "这个语言模型还没开通。到方舟控制台开通后再写。"
  if (status === 429) return "写得太频繁了。过一会儿再试。"
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "稿子没有写好。可以再试一次。"
}

function parseBrief(raw) {
  let body = String(raw || "").trim().replace(/^```(?:\w+)?\s*/i, "").replace(/```$/, "").trim()
  if (body.startsWith("{")) {
    try {
      const data = JSON.parse(body)
      body = String(data.brief || data.text || "")
    } catch { /* 按正文来用 */ }
  }
  const items = briefRows(body.replace(/^["“]|["”]$/g, ""))
  body = text(items.map((item) => `${item.q}：${item.a}`).join("\n"), 800)
  if (body.length < 8) throw new Error("基本信息没有写好。可以再试一次。")
  return { brief: body }
}

async function askCopy({ name, system, user, maxTokens, fallbackYuan, detail, sentKind }) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来写。")
  return trackRemote({
    name,
    model: arkModel("language", "doubao-seed-2-1-turbo-260628"),
    url: COPY_URL,
    sent: { prompt: user, kind: sentKind },
  }, async (patch) => {
    let response
    try {
      response = await fetch(COPY_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: arkModel("language", "doubao-seed-2-1-turbo-260628"),
          thinking: { type: "disabled" },
          max_tokens: maxTokens,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(60000),
      })
    } catch (error) {
      if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("稿子等太久了。可以再试一次。")
      }
      throw new Error("没有连上文字模型。检查一下网络后再试。")
    }
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error(copyFailure(response.status, body))
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("稿子没有写好。可以再试一次。") }
    const message = payload && payload.choices && payload.choices[0] && payload.choices[0].message
    const content = message && (typeof message.content === "string" ? message.content : "")
    const usage = payload && payload.usage
    const inputTokens = Number(usage && (usage.prompt_tokens || usage.input_tokens)) || 0
    const outputTokens = Number(usage && (usage.completion_tokens || usage.output_tokens)) || 0
    const yuan = inputTokens || outputTokens
      ? (inputTokens * COPY_INPUT_YUAN + outputTokens * COPY_OUTPUT_YUAN) / 1000000
      : fallbackYuan
    patch({
      yuan,
      basis: inputTokens || outputTokens ? "用量" : "估算",
      billNote: inputTokens || outputTokens ? `输入 ${inputTokens}，输出 ${outputTokens}` : "接口没返回用量，按估算记下",
      detail,
    })
    return content
  })
}

async function writeLiveBrief(input) {
  const content = await askCopy({
    name: "直播描述",
    system: briefInstruction(),
    user: briefUser(input),
    maxTokens: 600,
    fallbackYuan: estimateLiveBrief(input).yuan,
    detail: "相关描述写好了",
    sentKind: "商品描述",
  })
  return parseBrief(content)
}

function phraseSetInstruction(kind) {
  if (kind === "steers") {
    return [
      "你在给直播间准备调控话术。主播点一个方向，就把对应的这段放进讲解。只输出 JSON，不要解释。",
      "JSON 形状：{\"steers\":[{\"k\":\"\",\"t\":\"\"}]}",
      "按这个类目的直播间里，讲这款商品最好、最合适的几个方向来写。写 4 到 6 条。",
      "k 是方向，两到六个字。用这个类目真正会讲的方向，不要套别的品类。",
      "t 是对着一个人讲的两三句。先接住人，再讲这一点。不要写成说明书，也不要写成硬广。一条不超过 80 个字。",
      spokenTone(),
      "没有给到的价格、精确尺寸和数字不要编。只能说这个类目常见的大概。",
    ].join("\n")
  }
  return [
    "你在给直播间准备回复短语。观众常问的问题，主播点一下就把这句填进回复。只输出 JSON，不要解释。",
    "JSON 形状：{\"replies\":[\"\"]}",
    "先想这个类目里大家问得最多的几个问题，再写成主播可以直接发出去的回复。写 4 到 6 条。",
    "每条是一句到两句口头回复，不超过 40 个字。听得出来在答哪个问题。",
    spokenTone(),
    "没有给到的价格、运费、链接、城市和精确数字不要编。",
  ].join("\n")
}

function phraseSetUser(source, kind) {
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `已有描述：${source.brief}` : "还没有描述，按类目和商品名来写。",
    kind === "steers" ? "按这个类目里讲这款商品最好的方式，写出 4 到 6 条调控。" : "按这个类目里大家问得最多的问题，写出 4 到 6 条可以直接发出去的回复。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function parsePhraseSet(raw, kind) {
  let body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start >= 0 && end > start) body = body.slice(start, end + 1)
  let data
  try { data = JSON.parse(body) } catch { throw new Error(kind === "steers" ? "调控没有写好。可以再试一次。" : "回复没有写好。可以再试一次。") }
  if (kind === "steers") {
    const steers = sanitizeScript(data && data.steers).slice(0, 8).map((item) => ({ ...item, t: polishSpeech(item.t) })).filter((item) => item.t)
    if (!steers.length) throw new Error("调控没有写好。可以再试一次。")
    return { steers }
  }
  const replies = sanitizePhrases(data && (data.replies || data.lines)).map((line) => polishSpeech(line)).filter((line) => line.length >= 4)
  if (!replies.length) throw new Error("回复没有写好。可以再试一次。")
  return { replies }
}

function estimateLivePhrases(input) {
  const source = copySource(input)
  const kind = input && input.kind === "steers" ? "steers" : "replies"
  return estimateText(phraseSetInstruction(kind), phraseSetUser(source, kind), kind === "steers" ? 700 : 360)
}

async function writeLivePhrases(input) {
  const source = copySource(input)
  const kind = input && input.kind === "steers" ? "steers" : "replies"
  const content = await askCopy({
    name: kind === "steers" ? "调控话术" : "回复短语",
    system: phraseSetInstruction(kind),
    user: phraseSetUser(source, kind),
    maxTokens: kind === "steers" ? 1200 : 700,
    fallbackYuan: estimateLivePhrases({ ...source, kind }).yuan,
    detail: kind === "steers" ? "调控话术写好了" : "回复短语写好了",
    sentKind: kind === "steers" ? "调控话术" : "回复短语",
  })
  return parsePhraseSet(content, kind)
}

function replyInstruction() {
  return [
    "你在直播间里替主播回观众一句。只输出口播正文，不要解释，不要加引号。",
    "主播发来的是他想回的意思，不是要你照着念的稿。抓住里面的中心意思，用对着一个人说话的口气把结论说出来。",
    "不要逐句复述，也不要把原话换个词再念一遍。意思说到了就行。",
    "一两句到三四句，短。这几句也用同样的口气，不要写成一段长讲解。",
    spokenTone(),
    "没有写到的价格、运费、链接、城市、精确数字不要编。原话里有的事实可以讲。",
    "用日常口头语。不要用「因此」「另外」「首先」。",
  ].join("\n")
}

function replySource(input) {
  const note = text(input && input.note, 400)
  if (note.length < 2) throw new Error("先写上要回的意思。")
  return {
    note,
    name: clip(input && input.name, 24),
    category: clip(input && input.category, 16),
    brief: text(input && input.brief, 800),
    script: text(input && input.script, 1200),
  }
}

function replyUser(source) {
  return [
    source.name ? `商品：${source.name}` : "",
    source.category ? `类目：${source.category}` : "",
    source.brief ? `介绍：${source.brief}` : "",
    source.script ? `正在讲的内容，回答不要和这些事实打架：\n${source.script}` : "",
    `主播想回的意思：\n${source.note}`,
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function estimateLiveReply(input) {
  const source = replySource(input)
  return estimateText(replyInstruction(), replyUser(source), 180)
}

function parseReply(raw) {
  let body = String(raw || "").trim().replace(/^```(?:\w+)?\s*/i, "").replace(/```$/, "").trim()
  body = polishSpeech(body).replace(/^["“]|["”]$/g, "").replace(/\s+/g, " ").trim()
  if (body.length < 4) throw new Error("这句回复没有写好。可以再试一次。")
  return { text: body.slice(0, 200) }
}

const INTERACT_ANGLES = [
  "刚进来的朋友，先点个关注",
  "小黄车里就能下单",
  "这款在家里用得上，很有性价比",
  "新来的朋友别划走",
  "想要的去小黄车拍",
  "点个关注，上新还能看见",
]

function interactSource(input) {
  const angles = INTERACT_ANGLES
  const picked = angles.includes(input && input.angle) ? input.angle : angles[Math.floor(Math.random() * angles.length)]
  return {
    angle: picked,
    name: clip(input && input.name, 24),
    category: clip(input && input.category, 16) || "商品",
  }
}

function interactInstruction() {
  return [
    "你在直播间里，替主播往公屏上丢一句互动。只输出这一句，不要解释，不要加引号。",
    "这一句是说给刚进直播间的人听的。用主播嘴里的话，短，十二到三十六个字。",
    "围绕眼前这款商品。把人留住，引到点关注，或者去小黄车下单。一次只带一件事。",
    "意思按下面指定的那一句来，换一种说法，不要原句照搬。",
    "不要报价格，不要编数字，不要说还剩多少分钟，也不要说快下播。不要说「今天」。",
    "不要说「你放心」「我跟你讲」「你别担心」「你想一下」。不要写「还有人问」。不要写「呀」。不是问句就不要加「呢」。",
    "不要说「来，大伙往这看」。不要写成文章，不要用「首先」「另外」。",
  ].join("\n")
}

function interactUser(source) {
  return [
    `类目：${source.category}`,
    source.name ? `眼前这款可以顺口带一下，不要展开讲：${source.name}` : "不用点名具体哪一款。",
    `这一句只围绕这个意思：${source.angle}`,
    "写成主播公屏上的一句话。",
  ].filter(Boolean).join("\n")
}

function estimateLiveInteract(input) {
  const source = interactSource(input)
  return estimateText(interactInstruction(), interactUser(source), 80)
}

function parseInteract(raw) {
  let body = String(raw || "").trim().replace(/^```(?:\w+)?\s*/i, "").replace(/```$/, "").trim()
  body = polishSpeech(body).replace(/^["“]|["”]$/g, "").replace(/\s+/g, " ").trim()
  if (body.length < 4) throw new Error("这一句没有写好。可以再试一次。")
  return { text: body.slice(0, 60) }
}

async function writeLiveInteract(input) {
  const source = interactSource(input)
  const content = await askCopy({
    name: "直播互动",
    system: interactInstruction(),
    user: interactUser(source),
    maxTokens: 120,
    fallbackYuan: estimateLiveInteract(input).yuan,
    detail: "直播互动写好了",
    sentKind: "直播互动",
  })
  return parseInteract(content)
}

function viewerName(raw) {
  const name = String(raw || "").replace(/\s+/g, " ").trim().replace(/[：:]$/, "")
  const bare = name.replace(/^(问询|求补货|求讲解|粉丝)\s+/, "").trim()
  return bare || name
}

function qaComments(input) {
  const rows = Array.isArray(input && input.comments) ? input.comments : []
  const kept = []
  for (const item of rows) {
    const name = viewerName(clip(item && item.name, 40))
    const line = clip(item && item.text, 200)
    if (!line || !name || name.indexOf("主播") === 0) continue
    if (!/[\u3400-\u9fff]/.test(name)) continue
    kept.push({ name, text: line })
    if (kept.length >= 8) break
  }
  return kept
}

function qaHeardRows(input) {
  const rows = Array.isArray(input && input.heard) ? input.heard : []
  const kept = []
  for (const item of rows) {
    const name = viewerName(clip(item && item.name, 40))
    const line = clip(item && item.text, 200)
    if (!line || !name || name.indexOf("主播") === 0) continue
    kept.push({ name, text: line })
    if (kept.length >= 16) break
  }
  return kept
}

function qaSource(input) {
  const source = copySource(input)
  const comments = qaComments(input)
  if (!comments.length) throw new Error("回复框里还没有别人的话。")
  return {
    ...source,
    now: text(input && input.now, 240),
    script: text(input && input.script, 800),
    comments,
    heard: qaHeardRows(input),
  }
}

function qaInstruction(greet) {
  const naming = greet
    ? "这一轮先叫出要答的那个人的昵称，用给到的字，不要改，然后再回答。几个人里点到谁就叫谁，不用把每个人的名字都点一遍。不要把「问询」「求补货」「求讲解」「粉丝」念进去。叫了名字就直接答，不要说「有人问」。"
    : "这一轮不要叫任何人的名字，也不要提昵称。直接把问题答出来。不要说「有人问」「还有人问」「很多人问」。"
  return [
    "你在直播间里，替主播口头回答观众刚发来的话。只输出 JSON，不要解释。",
    "要答的时候，JSON 形状：{\"script\":[{\"k\":\"问答\",\"t\":\"\"}]}。都是已经答过的同一类时，只回 {\"skip\":true}。",
    "同一个人问的是同一类事，哪怕换了说法，也算同一类。这一类已经答过，就不要再答。",
    "这一轮里同一个人有好几条，但其实是同一类，只当成一条。不要逐条再答一遍。",
    "如果这一轮剩下的都是已经答过的同一类，只回 {\"skip\":true}，不要写回答。还有没答过的另一类，就只答那一类。",
    "只写 1 段，大约四十到一百二十个字。对着镜头说完这一段就停。",
    "观众原话在下面。挑能对着眼前这款回答的，合成一段。对不上这款的跳过，不要硬答，也不要编。",
    "答案落在这款上。用给到的资料和刚讲过的话。不要把这款重新请上台，不要说切换到下一款，不要说「接下来」，不要说「今天」。",
    "不要说「来，大伙往这看」。可以说「大伙往这看」。",
    "不要说「你放心」「我跟你讲」「你别担心」「你想一下」。不要写「还有人问」「有人问」「很多人问」。直接把答案说出来。",
    "不要写「呀」。不是问句就不要加「呢」。不要用「首先」「另外」。不要写成文章。",
    "没有给到的价格、尺寸、数量不要编。资料里有的数字可以照着说。",
    "不要报倒计时，不要说还剩多少分钟，也不要说快下播。",
    spokenTone(),
    naming,
  ].join("\n")
}

function qaUser(source) {
  const heard = source.comments.map((item) => `${item.name}：${item.text}`).join("\n")
  const earlier = (source.heard || []).map((item) => `${item.name}：${item.text}`).join("\n")
  return [
    `类目：${source.category}`,
    `眼前这款：${source.name}`,
    source.brief ? `这款的资料：\n${source.brief}` : "",
    source.now ? `正在讲的这句：\n${source.now}` : "",
    source.script ? `刚讲过的：\n${source.script}` : "",
    earlier ? `这个人已经答过的：\n${earlier}` : "",
    `观众刚发来的，冒号前是这个人的昵称：\n${heard}`,
    "先判断是不是同一类。同一类就不要再答。还有新的一类，再写那一句。",
    source.greet
      ? "要答的话只回 1 段。先点一下要答的人的名字，再把问题答了。不用每个人都点到。"
      : "要答的话只回 1 段。不要点名，直接把问题答了。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function estimateLiveQa(input) {
  const source = qaSource(input)
  source.greet = false
  return estimateText(qaInstruction(false), qaUser(source), 220)
}

function qaSkipValue(value) {
  if (value === true || value === 1) return true
  if (typeof value !== "string") return false
  const text = value.trim().toLowerCase()
  return text === "true" || text === "yes" || text === "1" || text === "skip"
}

function qaJsonObject(body) {
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  try {
    const data = JSON.parse(body.slice(start, end + 1))
    if (!data || typeof data !== "object" || Array.isArray(data)) return null
    return data
  } catch {
    return null
  }
}

function qaSpokenLine(value) {
  const line = polishSpeech(String(value || "")).replace(/\s+/g, " ").trim()
  const spoken = (line.match(/[\u3400-\u9fff]/g) || []).length
  if (spoken < 4) return ""
  return line.slice(0, 180)
}

function parseQa(raw) {
  const body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const data = qaJsonObject(body)
  if (data) {
    if (qaSkipValue(data.skip)) return { skip: true }
    const blocks = Array.isArray(data.script) ? data.script : []
    const block = blocks.find((item) => item && (item.t || item.text))
    const line = qaSpokenLine(block && (block.t || block.text) || data.text || "")
    if (!line) return { skip: true }
    return { text: line, skip: false }
  }
  if (/skip\s*[:=]\s*true/i.test(body) || /["']skip["']\s*:\s*true/i.test(body)) return { skip: true }
  const line = qaSpokenLine(body)
  if (!line) return { skip: true }
  return { text: line, skip: false }
}

async function writeLiveQa(input) {
  const source = qaSource(input)
  source.greet = Math.random() < 0.5
  const content = await askCopy({
    name: "直播问答",
    system: qaInstruction(source.greet),
    user: qaUser(source),
    maxTokens: 400,
    fallbackYuan: estimateText(qaInstruction(source.greet), qaUser(source), 220).yuan,
    detail: "直播问答写好了",
    sentKind: "直播问答",
  })
  return parseQa(content)
}

async function writeLiveReply(input) {
  const source = replySource(input)
  const content = await askCopy({
    name: "直播回复",
    system: replyInstruction(),
    user: replyUser(source),
    maxTokens: 300,
    fallbackYuan: estimateLiveReply(input).yuan,
    detail: "直播回复写好了",
    sentKind: "直播回复",
  })
  return parseReply(content)
}

async function writeLiveScript(input) {
  if (input && input.free) return writeLiveFree(input)
  const source = styledSource(input)
  const system = scriptInstruction(source.category, source.inserts, source.topics)
  const user = scriptUser(source)
  const content = await askCopy({
    name: "直播讲解",
    system,
    user,
    maxTokens: 4096,
    fallbackYuan: estimateLiveScript(source).yuan,
    detail: "直播讲解写好了",
    sentKind: "直播话术",
  })
  return parseCopy(content)
}

function spokenKey(value) {
  return String(value || "").replace(/[\s，。！？、；：,.!?"“”‘’…~～啊呢吧呃嗯]/g, "")
}

function sameSpoken(a, b) {
  const x = spokenKey(a)
  const y = spokenKey(b)
  if (!x || !y) return false
  if (x === y) return true
  const short = x.length < y.length ? x : y
  const long = x.length < y.length ? y : x
  if (short.length >= 18 && long.includes(short) && short.length / long.length > 0.82) return true
  if (short.length < 12 || long.length < 12) return false
  const grams = (value) => {
    const set = new Set()
    for (let i = 0; i < value.length - 1; i += 1) set.add(value.slice(i, i + 2))
    return set
  }
  const left = grams(x)
  const right = grams(y)
  let hit = 0
  for (const gram of left) if (right.has(gram)) hit += 1
  const union = left.size + right.size - hit
  return union > 0 && hit / union >= 0.72
}

function variedSpeech() {
  return [
    "段的长短要交叉，不要每段都停在差不多的字数上。",
    "短的一段大约三四十个字，把一个意思说完就收。长的一段一百多个字，顺着一个意思多讲几句。",
    "短的和长的轮着来，不要连着两段都短，也不要连着两段都长。不要把每一段都写成三四百字。",
    "段和段之间接着刚才那句话往下说。可以在一件事上多停留，再自然滑到旁边的事，不要每段都换成一个互不相干的新题目。",
  ].join("")
}

function continueInstruction(category, inserts, topics) {
  const bans = activeAvoid()
  const lines = [
    "你在直播中途接着往下讲。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    ...forbidLines(),
    "每次连着写出 2 到 3 段，一段接一段放进 script。不能只回一段。这一次加起来大约一百五到两百八十字，不要写到四百字。",
    variedSpeech(),
    Array.isArray(topics) && topics.length ? "不要滑到没选过的方面。这一轮只讲下面点名的几项。" : "",
    bans.length
      ? "如果前面没说完的是被规避的内容，就丢掉，改讲选过的其他方面。没被规避的，可以顺着讲完。"
      : (Array.isArray(topics) && topics.length
        ? `只围绕这些方面反复讲：${topics.map((item) => item.name).join("、")}。不要另起没选过的方面。这些点前面讲过也要再讲，换一句话说。`
        : "如果前面还没收住，就顺着没说完的意思写。如果已经在收尾，就换几个前面没展开的角度接着讲，不要把收尾再讲一遍。"),
    "新写的每一段都不能和前面任何一段一样。不能整段照抄，也不要只改两三个字。同一个意思可以再说，句子必须换掉。",
    "k 是两到四个字。t 对着一个人讲。短的一段就是一两句，长的一段可以分成两三小句接着说。",
    "上一段讲完，下一段先接住刚才那几个字，再顺着往下溜。承接不要用「因此」「此外」「接下来」「那么」。",
    "直接讲这件事。不要用「你放心」「我跟你讲」「你别担心」「你想一下」，也不要说「还有人问」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。`,
    Array.isArray(topics) && topics.length
      ? "每一段先用一句口头把这件事提起来，再讲内容。不要念方面的名字，引出的说法换一换。这一轮优先讲刚讲完的几段里没出现的方面。都出现过了，就从这些方面里再挑着讲，换种说法。尺寸、高度、发货和已经给定的数字按原话，不要换一个数。"
      : "",
    "没有给到的具体数字不要编。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
    "这里说的尾声，只是前面这段话讲完了。不要在口播里报倒计时，不要说还剩多少分钟，也不要说快要下播。",
    bans.length >= 2
      ? (activeSteer()
        ? "规避继续生效。调控里要讲的，碰到规避的就跳过，改讲没被规避的事。"
        : "规避继续生效。这次改讲没被规避的事，不要转回规避的内容。")
      : "如果下面给了调控要求，这次写的每一段都要按那个要求讲，不要讲完一句就转回没有要求时的话题。",
  ]
  if (String(inserts || "").trim()) {
    lines.push(bans.length
      ? "穿插语里没有被规避的事实可以讲，数字不要改。被规避的整段跳过，不要换说法再讲。"
      : "穿插语是要讲到的事实，数字和范围不能改。不是每一段都要讲全。不要把穿插语单独写成一段，也不要把原句贴在段尾。顺着正在讲的话，用口头带出来。价格不要每一段都说。这几段里最多一段带到价格，其他段不要报价格，也不要复述刚才的价钱。其他穿插语散在这几段里。讲到相关的地方就带一句，不要每段都重复，也不要攒成清单。")
  }
  return lines.filter(Boolean).join("\n")
}

function continueSource(input) {
  const source = copySource(input)
  const script = sanitizeScript(input && input.script)
  if (!script.length) throw new Error("还没有讲解。")
  const minutes = Math.max(1, Math.min(12 * 60, Math.round(Number(input && input.minutes) || 1)))
  source.specs = sanitizeSpecs(input && input.specs)
  const picked = topicsById(input && input.topics)
  const topics = (picked.length ? picked : topicsFromScript(script)).map((item) => ({ ...item, cover: topicCover(item, source.specs) }))
  return { ...source, script, minutes, facts: plantLines(input), free: input && input.free === true, topics }
}

let steeredHeard = []

function activeSteer() {
  return text(global.__pianxiSteer, 2000)
}

function activeAvoid() {
  return text(global.__pianxiAvoid, 2000)
}

function rememberSteer(note) {
  const next = text(note, 2000)
  if (next.length < 2) return ""
  if (next !== activeSteer()) steeredHeard = []
  global.__pianxiSteer = next
  return next
}

function rememberSteered(script) {
  for (const block of script) {
    const line = String(block.t || "").replace(/\s+/g, " ").trim()
    if (line) steeredHeard.push(line)
  }
  if (steeredHeard.length > 40) steeredHeard = steeredHeard.slice(-40)
}

const ALLUSION_LEAD = "接下来我给大家针对这款产品讲一个典故，大概是这样子的，我给大家讲一下。"

function allusionSteer(note) {
  return String(note || "").includes("典故")
}

function forbidLines() {
  const bans = activeAvoid()
  if (bans.length < 2) return []
  return [
    "主播点了「规避」。下面这条是后面不要再讲的内容，比基本信息、穿插语、调控里要讲的，以及「顺着前面讲」都优先。",
    `不要再讲这些：${bans}`,
    "这些内容不要出现，不要换个说法再讲一遍，也不要把「这个不讲了」说出口。",
    "基本信息、穿插语和刚讲过的段落里如果有这些，就跳过，改讲没被规避的事。",
  ]
}

function steerInstruction(category, inserts, note) {
  const bans = activeAvoid()
  const lines = [
    "你在直播中途，按主播刚指定的内容接着讲。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    ...forbidLines(),
    String(note || "").trim()
      ? "主播指定要讲的，写成口播，这些意思要讲到。碰到规避的内容就跳过。没有给到的具体数字不要编。"
      : (bans.length >= 2
        ? "主播这次没有指定新题目。接着讲这款商品里没被规避的事，没有给到的具体数字不要编。"
        : "主播这次没有指定新题目。接着讲这款商品，没有给到的具体数字不要编。"),
    variedSpeech(),
    "新写的每一段都不能和前面任何一段明显重复。不能出现一模一样的句子，也不要只改两三个字。",
    "k 是两到四个字。t 对着一个人讲。短的一段就是一两句，长的一段可以分成两三小句接着说。",
    allusionSteer(note)
      ? "这一次第一段的引导要用「接下来」。引导说完之后，后面的承接仍然不要用「因此」「此外」「接下来」「那么」。"
      : "上一段讲完，下一段先接住刚才那几个字，再顺着往下溜。承接不要用「因此」「此外」「接下来」「那么」。",
    "直接讲这件事。不要用「你放心」「我跟你讲」「你别担心」「你想一下」，也不要说「还有人问」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。`,
    "没有给到的具体数字不要编。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
    "不要报倒计时，不要说还剩多少分钟，也不要说快要下播。",
  ]
  if (allusionSteer(note)) {
    lines.push(
      "这次选的是典故。围绕这款产品的名字来讲：它是哪一类商品，它自己的名字，还有别人也会叫的别名。再讲一个和这个名字有关的典故。",
      "没有给到的年份、出处和精确数字不要写成确定事实。拿不准就用「有个说法」「老话里讲」。",
      `返回的第一段必须以这句引导开头：「${ALLUSION_LEAD}」引导里的「接下来」要留下来。`,
      "引导说完立刻接典故正文，两段连成同一段口播。不要只回引导，也不要把正文写成另一件不相干的事。引导和正文会一起拿去读。"
    )
  }
  if (String(inserts || "").trim()) {
    lines.push(bans.length
      ? "穿插语里没有被规避的事实可以讲，数字不要改。被规避的整段跳过，不要换说法再讲。"
      : "穿插语是要讲到的事实，数字和范围不能改。不是每一段都要讲全。不要把穿插语单独写成一段，也不要把原句贴在段尾。顺着正在讲的话，用口头带出来。价格不要每一段都说。这几段里最多一段带到价格，其他段不要报价格，也不要复述刚才的价钱。其他穿插语散在这几段里。讲到相关的地方就带一句，不要每段都重复，也不要攒成清单。")
  }
  return lines.join("\n")
}

function steerUser(source, note) {
  const bans = activeAvoid()
  const asked = String(note || "").trim()
  const recent = source.script.slice(-6).map((block) => `${block.k}\n${block.t}`).join("\n\n")
  return [
    bans.length >= 2 ? `这些不要再讲。基本信息里有也跳过，不要换说法再讲，也不要说「不讲了」：\n${bans}` : "",
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `已有描述：${source.brief}` : "",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    "不要提还剩多少分钟，不要报倒计时，也不要说快要下播。",
    recent ? `刚讲完的这几段，只用来接话。被规避的内容不要再展开：\n${recent}` : "",
    asked ? `调控里要接着讲的：\n${asked}` : "",
    bans.length >= 2 ? "规避从这次开始一直有效。这一次就改讲没被规避的事。" : `调控要求，现在和后面的讲解都按这个来讲：\n${note}`,
    allusionSteer(note)
      ? `这一次先把引导说出来，第一段就用这句开头：「${ALLUSION_LEAD}」说完马上讲典故正文。正文要落到这款产品的名字、它是哪一类商品、还有别名。引导和正文连着写，一起读。`
      : "",
    allusionSteer(note)
      ? "一次连着写出 2 段，都放进 script。第一段开头是引导，并进入典故。第二段把典故讲完。两段接在一起读。不要只写引导。"
      : (bans.length >= 2
        ? "一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。改讲没被规避的事。规避的内容不要出现，也不要说「不讲了」。"
        : "一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着往下说。每一段都按调控要求往下讲，不要讲一句就转走。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。"),
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function continueUser(source) {
  const all = source.script
  const tail = all.slice(-8)
  const head = all.slice(0, Math.max(0, all.length - 8)).slice(-40)
  const heard = head.map((block) => `${block.k}：${block.t.replace(/\s+/g, " ").slice(0, 36)}`).join("\n")
  const recent = tail.map((block) => `${block.k}\n${block.t}`).join("\n\n")
  const short = source.minutes <= 5
  const steer = activeSteer()
  const bans = activeAvoid()
  const freeClosing = short
    ? "时间不多了，这一次连着写 2 段。一短一长，短的大约三四十个字，长的一百多个字。加起来不要超过两百字。顺着往下说。按这款商品自由发挥，不要念条目。不要和上面任何一句一样。"
    : "按这款商品自由发挥。这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着刚才的话往下说。价格只放在其中一段。不要和上面任何一句一样。"
  const left = "不要提还剩多少分钟，不要报倒计时，也不要说快要下播。"
  const closing = bans.length >= 2
    ? "规避继续生效。这一次改讲没被规避的事，不要换个说法把规避的内容再讲一遍。"
    : (steer
    ? (short
      ? "时间不多了，这一次连着写 2 段。两段都按调控要求讲。不要和上面任何一句一样。"
      : "这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着往下说。每一段都按调控要求往下讲，不要转回没有要求时的话题。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。")
    : (source.free
      ? freeClosing
      : (source.topics && source.topics.length
      ? `只围绕已经选好的这些方面再讲：${source.topics.map((item) => item.name).join("、")}。不要另起新方面。意思可以再说一遍，句子不能和上面一样，不能整段照抄。`
      : (short
      ? "时间不多了，这一次连着写 2 段，都放进 script。一短一长，短的大约三四十个字，长的一百多个字。加起来不要超过两百字。顺着往下说。不要和上面任何一句一样。"
      : "这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着刚才的话往下说，不要每段都换成一个新题目。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。"))))
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `已有描述：${source.brief}` : "",
    source.topics && source.topics.length ? `只讲这些方面：${source.topics.map((item) => `${item.name}（k 必须写成「${item.k}」）`).join("、")}。` : "",
    source.topics && source.topics.length ? `这一轮正好写 ${roundTopics(source.topics, source.script).length} 段，顺序不能换：\n${roundTopics(source.topics, source.script).map((item, index) => `${index + 1}. k 必须是「${item.k}」。k 不要写进嘴里，用一句口头把这件事提起来，再换种说法讲。${item.cover}`).join("\n")}\n写成别的 k、别的方面，这段就作废。刚讲完的内容如果已经离开这些方面，不要顺着往下写。` : "",
    specLines(source.specs),
    source.free && source.facts ? `这款商品的事实，数字不要改：\n${source.facts}` : "",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    left,
    heard
      ? (source.topics && source.topics.length
        ? `这些句子已经说过。同样的事可以再讲，不要照抄这些句子：\n${heard}`
        : `前面已经讲过，这些意思不要再讲一遍：\n${heard}`)
      : "",
    `刚讲完的这几段：\n${recent}`,
    bans.length >= 2 ? `这些不要再讲。基本信息里有也跳过：\n${bans}` : "",
    steer ? `调控要求，后面的讲解都按这个来讲：\n${steer}` : "",
    closing,
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function insertInstruction(category) {
  return [
    "你在直播中途插播一段。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"插播\",\"t\":\"\"}]}",
    "主播贴来一段意思。按这个大概意思，写成一段对着镜头说的话。不要照抄原句。",
    "只写 1 段，大约四十到一百个字。不要写成两段，也不要分点。",
    "这是插在正在讲的内容中间。不要把产品重新请上来，不要说切换到下一款，不要说「接下来」，不要说「今天」。",
    "说完这一段就停。不要预告下一段，也不要收成结束语。",
    "这段插播不负责介绍眼前这款，单品和轮播都用同一套意思。不要改成讲这款的长相、养护或价格。",
    spokenTone(),
    `类目是「${category}」。不要扯到别的商品，也不要把贴来的意思改成这款的讲解。`,
    "没有给到的具体数字不要编。原文里已经写了的数字可以照着说。",
    "不要报倒计时，不要说还剩多少分钟，也不要说快要下播。",
  ].join("\n")
}

function insertUser(source, gist) {
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    "眼前在播哪一款都没关系。下面这段是给整场用的，不要写成这款的介绍。",
    `按这个大概意思说一段：\n${gist}`,
    "只回 1 段。不要照抄，用嘴上的话说出来。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function estimateLiveContinue(input) {
  if (input && input.insert === true) {
    const source = continueSource(input)
    const gist = text(input && input.steer, 2000)
    return estimateText(insertInstruction(source.category), insertUser(source, gist), 220)
  }
  const steer = text(input && input.steer, 2000)
  if (steer.length >= 2) {
    const source = continueSource(input)
    return estimateText(steerInstruction(source.category, source.inserts, steer), steerUser(source, steer), 500)
  }
  const source = continueSource(input)
  return estimateText(continueInstruction(source.category, source.inserts, source.topics), continueUser(source), source.minutes <= 5 ? 280 : 500)
}

async function writeLiveSteer(input) {
  const source = continueSource(input)
  const note = rememberSteer(input && input.steer)
  if (note.length < 2) throw new Error("先写上要讲的内容。")
  const content = await askCopy({
    name: "直播调控",
    system: steerInstruction(source.category, source.inserts, note),
    user: steerUser(source, note),
    maxTokens: 2048,
    fallbackYuan: estimateLiveContinue({ ...input, steer: note }).yuan,
    detail: "调控讲解写好了",
    sentKind: "直播调控",
  })
  const written = parseContinue(content, source.script)
  written.script = written.script.slice(0, allusionSteer(note) ? 2 : 3)
  if (allusionSteer(note) && written.script.length) {
    const first = written.script[0]
    const head = String(first.t || "").replace(/\s+/g, "").slice(0, 40)
    if (!(head.includes("接下来") && head.includes("典故"))) {
      first.t = `${ALLUSION_LEAD}${first.t}`
    }
  }
  rememberSteered(written.script)
  return written
}

function parseContinue(raw, previous, topics) {
  let body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start >= 0 && end > start) body = body.slice(start, end + 1)
  let data
  try { data = JSON.parse(body) } catch { throw new Error("后面没有接上。可以再试一次。") }
  const allowed = Array.isArray(topics) ? topics : []
  const script = sanitizeScript(data && data.script).map((block) => {
    const topic = allowed.length ? topicOfKey(block.k) : null
    if (allowed.length && (!topic || !allowed.some((item) => item.id === topic.id))) return null
    return { k: topic ? topic.k : block.k, t: polishSpeech(block.t) }
  }).filter((block) => block && block.t).slice(0, 6)
  const kept = []
  const seen = previous.map((block) => block.t)
  for (const block of script) {
    if (seen.some((text) => sameSpoken(text, block.t))) continue
    kept.push(block)
    seen.push(block.t)
  }
  if (!kept.length) throw new Error(allowed.length ? "续写跑到没选过的方面去了。这一轮先不接。" : "续写和前面太像。这一轮先不接。")
  return { script: kept }
}

async function writeLiveInsert(input) {
  const source = continueSource(input)
  const gist = text(input && input.steer, 2000)
  if (gist.length < 2) throw new Error("先贴上要插的话。")
  const content = await askCopy({
    name: "直播插播",
    system: insertInstruction(source.category),
    user: insertUser(source, gist),
    maxTokens: 800,
    fallbackYuan: estimateLiveContinue({ ...input, insert: true, steer: gist }).yuan,
    detail: "插播写好了",
    sentKind: "直播插播",
  })
  const written = parseContinue(content, [])
  written.script = written.script.slice(0, 1)
  if (written.script[0]) written.script[0].k = "插播"
  return written
}

async function writeLiveContinue(input) {
  if (input && input.insert === true) return writeLiveInsert(input)
  if (input && input.clearAvoid === true) {
    global.__pianxiAvoid = ""
    return { script: [], avoid: "" }
  }
  if (input && input.avoid === true) {
    const note = text(input && input.steer, 2000)
    if (note.length < 2) throw new Error("先写上要躲开的内容。")
    global.__pianxiAvoid = note
    return { script: [], avoid: note }
  }
  if (text(input && input.steer, 2000).length >= 2) return writeLiveSteer(input)
  const source = continueSource(input)
  const content = await askCopy({
    name: "直播续写",
    system: continueInstruction(source.category, source.inserts, source.topics),
    user: continueUser(source),
    maxTokens: 2048,
    fallbackYuan: estimateLiveContinue(source).yuan,
    detail: "直播讲解续上了",
    sentKind: "直播续写",
  })
  const written = parseContinue(content, source.script, source.topics)
  written.script = written.script.slice(0, source.minutes <= 5 ? 2 : 3)
  return written
}

async function designLiveBanner(input) {
  const source = copySource(input)
  const dest = path.join(libraryPlace("直播", "横幅"), `横幅-${Date.now().toString(36)}.png`)
  const file = await generateStill({
    prompt: bannerPrompt(source),
    referenceFile: bannerStyleReference(),
    dest,
    size: "2048x1152",
    name: "直播横幅",
    kind: "直播横幅",
    detail: "透明横幅设计好了",
    emptyError: "先写上商品名称和类目。",
  })
  punchBanner(file)
  return {
    path: file,
    name: path.basename(file),
    url: mediaUrl(file),
  }
}

const SHOWCASE_STYLES = {
  show: {
    image: "干净的产品展示。背景简单，产品完整，像电商主图。",
    film: "像一条干净的产品展示短片，背景简单，产品始终是主体。",
    looks: [
      "白底正面，产品完整居中。",
      "斜侧面大约 45 度，能看清产品和容器的厚度。",
      "靠近产品本身的细节，能认出是同一件。",
      "稍微俯视，台面上只留这一件产品。",
      "侧面平视，背景是浅色，产品完整。",
      "再换一个角度，仍然是干净的展示图。",
    ],
  },
  design: {
    image: "有设计感的画面。构图讲究，留白清楚，光影和色彩有编排，仍然能认出是同一件产品。不要海报大字。",
    film: "有设计感的镜头。构图讲究，光线和色彩有编排，产品始终能认出。",
    looks: [
      "大留白，产品偏在一侧，构图像一张设计稿。",
      "俯视的平面构成，色彩克制，只有这一件产品。",
      "侧光打出干净的阴影，背景是单纯的色块。",
      "近景，只取产品最有特点的部分，周围留白。",
      "对称摆放，背景是浅色墙面，像杂志内页。",
      "低角度，产品完整，背景是柔和的渐变色。",
    ],
  },
  home: {
    image: "把这件产品自然放在家里的真实场景里，比如桌面、窗边或角落。环境是住家，不是影棚白底。产品仍然是主体。",
    film: "产品放在家里的真实场景里。镜头缓缓看清它和周围的桌面、光线。始终是同一件。",
    looks: [
      "放在家里的木桌上，窗边有自然光。",
      "放在客厅角落的边几上，后面是沙发。",
      "放在书桌上，旁边只有一本合上的书。",
      "放在餐厅的台面上，是家里的光线。",
      "放在卧室的床头柜上，灯光暖。",
      "放在窗台边，能看见一点室内。",
    ],
  },
}

function showcaseStyle(value) {
  return Object.prototype.hasOwnProperty.call(SHOWCASE_STYLES, value) ? value : "show"
}

function showcaseImageTier(value) {
  return value === "1K" || value === "1.5K" || value === "2K" ? value : "2K"
}

function showcaseCount(value) {
  const count = Math.round(Number(value))
  if (!Number.isFinite(count) || count < 1) return 0
  return Math.min(12, count)
}

function showcaseDir(product, kind) {
  const bucket = kind === "video" ? "视频" : "图片"
  const label = String(product && (product.name || product.id) || "").trim() || "商品"
  return libraryPlace("直播", bucket, label)
}

function productStills(product, preferred) {
  const pool = []
  const push = (file) => {
    const abs = realFile(file, IMAGE)
    if (abs && !pool.includes(abs)) pool.push(abs)
  }
  for (const file of product.designs || []) push(file)
  for (const file of product.clips || []) push(file)
  const wanted = Array.isArray(preferred) ? preferred : [preferred]
  const picked = []
  for (const file of wanted) {
    const abs = realFile(file, IMAGE)
    if (!abs || !pool.includes(abs) || picked.includes(abs)) continue
    picked.push(abs)
    if (picked.length >= 10) break
  }
  if (picked.length) return picked
  return pool.slice(0, 1)
}

function showcasePrompt(product, look, style, tier) {
  const name = product.name || "这件产品"
  const category = product.category ? `类目：${product.category}。` : ""
  const tone = SHOWCASE_STYLES[showcaseStyle(style)]
  const pixels = castPixels(showcaseImageTier(tier), "9:16").replace("x", "×")
  return [
    `竖版 9:16，${pixels}。一张产品展示图。`,
    `产品：${name}。${category}`,
    "按参考图里的这件产品来画，保持能认出是同一件，不要换成别的东西。",
    tone.image,
    look,
    "不要文字，不要水印，不要价格标签。",
  ].join("")
}

function showcaseFilmWish(value) {
  return String(value || "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 400)
}

function showcaseFilmPrompt(product, style, wish) {
  const name = product.name || "这件产品"
  const tone = SHOWCASE_STYLES[showcaseStyle(style)]
  const lines = [
    `竖版 9:16 产品宣传短片。产品是「${name}」。`,
    tone.film,
    "镜头从参考图里的这件产品缓缓推进，再轻轻绕到侧面。始终是同一件，不要换产品，不要出现别的商品。",
  ]
  const note = showcaseFilmWish(wish)
  if (note) lines.push(`再按这个想法来拍：${note}`)
  lines.push("不要文字，不要字幕，不要水印，不要口播。")
  return lines.join("")
}

function estimateLiveShowcase(input) {
  const count = showcaseCount(input && input.count)
  const video = !!(input && input.video)
  const imageYuan = imageCharge(true).yuan * count
  const film = video ? quoteFilm("9:16", input && input.seconds, input && input.resolution) : null
  const yuan = imageYuan + (film ? film.yuan : 0)
  return {
    count,
    video,
    yuan,
    money: formatYuan(yuan),
    imageMoney: formatYuan(imageYuan),
    videoMoney: film ? film.money : "",
  }
}

async function writeLiveShowcase(input, onStatus) {
  const product = find(input && input.id)
  if (!product) throw new Error("这个商品不在了。")
  const references = productStills(product, (input && input.references) || (input && input.reference))
  const reference = references[0] || ""
  if (!reference) throw new Error("先勾上要当参考的图。")
  const count = showcaseCount(input && input.count)
  const withVideo = !!(input && input.video)
  const style = showcaseStyle(input && input.style)
  const tier = showcaseImageTier(input && input.quality)
  const looks = SHOWCASE_STYLES[style].looks
  if (!count && !withVideo) throw new Error("先写上要生成几张，或勾上宣传视频。")
  const note = (text) => {
    if (typeof onStatus === "function") onStatus({ text })
  }
  const imageDir = showcaseDir(product, "image")
  const videoDir = showcaseDir(product, "video")
  const made = []
  let stopped = null
  for (let index = 0; index < count; index += 1) {
    note(`正在画第 ${index + 1} 张展示图。`)
    const dest = path.join(imageDir, `展示-${Date.now().toString(36)}-${String(index + 1).padStart(2, "0")}.png`)
    try {
      const file = await generateStill({
        prompt: showcasePrompt(product, `${looks[index % looks.length]}这是第 ${index + 1} 张，构图不要和另外几张重复。`, style, tier),
        referenceFile: reference,
        referenceFiles: references,
        dest,
        size: castPixels(tier, "9:16"),
        name: "产品展示图",
        kind: "产品展示",
        detail: `第 ${index + 1} 张展示图已保存`,
        emptyError: "先有一张产品图，再来生成。",
      })
      const abs = realFile(file, IMAGE)
      if (abs) made.push(abs)
    } catch (error) {
      stopped = error
      break
    }
  }
  if (count && !made.length) throw stopped || new Error("展示图没有留下来。")
  if (made.length) product.designs = sanitizeDesigns([...(product.designs || []), ...made])
  let warning = ""
  if (stopped) warning = `生成了 ${made.length} 张，剩下的没有生成。`
  let promoMade = false
  if (withVideo) {
    note("正在生成宣传视频。")
    const dest = path.join(videoDir, `宣传-${Date.now().toString(36)}.mp4`)
    try {
      const file = await generateBoundFilm({
        prompt: showcaseFilmPrompt(product, style, input && input.note),
        referenceFile: reference,
        referenceFiles: references,
        dest,
        seconds: input && input.seconds,
        resolution: input && input.resolution,
        ratio: "9:16",
        name: "产品宣传视频",
      })
      const abs = realFile(file, VIDEO)
      if (abs) {
        product.promo = abs
        promoMade = true
      }
    } catch (error) {
      const message = error && error.message ? error.message : "宣传视频没有生成。"
      warning = warning ? `${warning}${message}` : (made.length ? `展示图已经绑上。${message}` : message)
    }
  }
  save()
  note(warning || "已经绑到这个商品。")
  return {
    products: board.products.map(summary),
    opened: detail(product),
    images: made.length,
    video: promoMade,
    warning,
    arrived: made.slice(),
  }
}

module.exports = {
  liveBoard,
  liveOpen,
  liveCreate,
  liveImportShelf,
  liveSave,
  liveReorder,
  liveRemove,
  liveSetVideo,
  liveAddBanners,
  liveDropBanner,
  estimateLiveBrief,
  writeLiveBrief,
  estimateLiveScript,
  writeLiveScript,
  estimateLivePitch,
  writeLivePitch,
  estimateLiveContinue,
  writeLiveContinue,
  estimateLiveReply,
  writeLiveReply,
  estimateLiveInteract,
  writeLiveInteract,
  estimateLiveQa,
  writeLiveQa,
  estimateLivePhrases,
  writeLivePhrases,
  estimateLiveBanner,
  designLiveBanner,
  estimateLiveShowcase,
  writeLiveShowcase,
}
