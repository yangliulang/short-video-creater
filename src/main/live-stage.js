const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")
const { app } = require("electron")
const { allowSource } = require("./protocol")
const { readSettings } = require("./settings-store")
const { trackRemote } = require("./remote-log")
const { generateStill } = require("./ark-images")
const { imageCharge } = require("./bill")

const VIDEO = new Set([".mp4", ".mov", ".m4v"])
const IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp"])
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
  for (const file of Array.isArray(raw) ? raw : []) {
    const abs = realFile(file, VIDEO)
    if (abs && !clips.includes(abs)) clips.push(abs)
    if (clips.length >= 12) break
  }
  return clips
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
    category: "",
    brief: "",
    inserts: "",
    video: "",
    banners: [],
    clips: [],
    intro: [],
    script: [],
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
  product.name = clip(raw && raw.name, 24) || product.name
  product.title = clip(raw && raw.title, 24) || product.name
  product.category = clip(raw && raw.category, 16)
  product.brief = text(raw && raw.brief, 800)
  product.inserts = text(raw && raw.inserts, 600)
  product.video = realFile(raw && raw.video, VIDEO)
  const banners = []
  for (const file of Array.isArray(raw && raw.banners) ? raw.banners : []) {
    const abs = realFile(file, IMAGE)
    if (abs && !banners.includes(abs)) banners.push(abs)
    if (banners.length >= 8) break
  }
  product.banners = banners
  product.clips = sanitizeClips(raw && raw.clips)
  product.intro = sanitizeIntro(raw && raw.intro)
  product.script = sanitizeScript(raw && raw.script)
  product.replies = sanitizePhrases(raw && raw.replies)
  product.steers = sanitizeScript(raw && raw.steers).slice(0, 24)
  product.clockStyle = CLOCKS.has(raw && raw.clockStyle) ? raw.clockStyle : "led"
  product.cardStyle = CARDS.has(raw && raw.cardStyle) ? raw.cardStyle : "seal"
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
    category: product.category || "",
    videoName: product.video ? path.basename(product.video) : "",
    banners: product.banners.length,
    intro: product.intro.length,
    script: product.script.length,
  }
}

function detail(product) {
  return {
    ...summary(product),
    brief: product.brief || "",
    inserts: product.inserts || "",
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
    intro: product.intro.map((item) => ({ ...item })),
    script: product.script.map((item) => ({ ...item })),
    replies: (product.replies || []).slice(),
    steers: (product.steers || []).map((item) => ({ ...item })),
    clockStyle: product.clockStyle,
    cardStyle: product.cardStyle,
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

function liveCreate(input) {
  const source = input && typeof input === "object" ? input : { name: input }
  const name = clip(source.name, 24)
  if (!name) throw new Error("先写上商品名称。")
  load()
  const product = blank(name)
  product.title = name
  product.category = clip(source.category, 16)
  product.brief = text(source.brief, 800)
  product.inserts = text(source.inserts, 600)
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
    const abs = realFile(file, IMAGE)
    if (abs && !banners.includes(abs)) banners.push(abs)
    if (banners.length >= 8) break
  }
  product.banners = banners
  product.clips = sanitizeClips(source.clips)
  board.products.unshift(product)
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

function liveSave(id, patch) {
  const product = find(id)
  if (!product) throw new Error("这个商品不在了。")
  const next = patch || {}
  if (next.name != null) {
    const name = clip(next.name, 24)
    if (!name) throw new Error("先写上商品名称。")
    product.name = name
    product.title = name
  }
  if (next.category != null) product.category = clip(next.category, 16)
  if (next.brief != null) product.brief = text(next.brief, 800)
  if (next.inserts != null) product.inserts = text(next.inserts, 600)
  if (next.title != null && next.name == null) {
    const title = clip(next.title, 24)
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
      const abs = realFile(file, IMAGE)
      if (abs && !banners.includes(abs)) banners.push(abs)
      if (banners.length >= 8) break
    }
    product.banners = banners
  }
  if (Array.isArray(next.clips)) product.clips = sanitizeClips(next.clips)
  if (Array.isArray(next.intro)) product.intro = sanitizeIntro(next.intro)
  if (Array.isArray(next.script)) product.script = sanitizeScript(next.script)
  if (Array.isArray(next.replies)) product.replies = sanitizePhrases(next.replies)
  if (Array.isArray(next.steers)) product.steers = sanitizeScript(next.steers).slice(0, 24)
  if (next.clockStyle) product.clockStyle = CLOCKS.has(next.clockStyle) ? next.clockStyle : product.clockStyle
  if (next.cardStyle) product.cardStyle = CARDS.has(next.cardStyle) ? next.cardStyle : product.cardStyle
  if (Object.prototype.hasOwnProperty.call(next, "desk")) {
    const desk = sanitizeDesk(next.desk)
    if (desk) product.desk = desk
    else delete product.desk
  }
  save()
  return { products: board.products.map(summary), opened: detail(product) }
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
    const abs = realFile(file, IMAGE)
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
  const abs = realFile(file, IMAGE) || path.resolve(String(file || ""))
  product.banners = product.banners.filter((item) => item !== abs && item !== file)
  save()
  return { products: board.products.map(summary), opened: detail(product) }
}

const COPY_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const COPY_MODEL = "doubao-seed-2-1-turbo-260628"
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
    "每一句后面都带语气词，该有的结尾词也加上，才像人在说话。句尾用「啊」「吧」「的」，换着来，不要每句都用同一个。不要写「呀」。",
    "不是明显的问句，就不要加「呢」。陈述、承接、换地方，都不要用「呢」。只有在问人的时候才可以用，比如「放儿童房行不行呢」。",
    "不要收成干巴巴的书面句。该有的「的」不要省。不要写「没有刺，也没有异味」，要连着说完；像「够不着的」「鲜活劲儿的」这样把尾巴留下。",
    "一句里语气词有一处就自然。不要同一句里啊、吧叠在一起。想一下可以用「呃」，换一口气接下一句可以用「嗯」，不要堆。",
    "句子和句子要接住。上一句问了行不行，下一句就答其实怎样；上一句说到够不着，下一句就说放在哪儿；上一句说了放哪儿，下一句就说房间变成什么样。不要一句甩开一句。",
    "只学这个口气，不要照抄这件事：「还有人问放儿童房行不行啊，其实它啊没有刺也没什么异味，红果挂得高也够不着的。放在书架层或者靠窗的矮柜上，还能给房间添点鲜活劲儿的。」",
  ].join("\n")
}

function spokenTail() {
  return "每一句后面都带语气词和该有的结尾词，啊、吧、的换着用。不要写「呀」。不是问句就不要加「呢」。句子之间接着上一句往下说，不要一句一个新话题。"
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

const SCRIPT_STYLES = {
  pieces: {
    id: "pieces",
    name: "一件件讲",
    note: "现在这一版。样子、寓意、摆放、养护、果期、发货、尺寸，一件件讲清楚。",
    lead: "这是「一件件讲」，就是现在用的这一版。正好 7 段，顺序不能换。k 依次必须是：样子、吉祥寓意、摆放位置、养护省心、果期成长、发货情况、尺寸大小。一段只讲自己的这一个维度。",
  },
  story: {
    id: "story",
    name: "慢慢讲故事",
    note: "偏文化底蕴。从这件东西的来历和寓意慢慢往下说。",
    lead: "这是「慢慢讲故事」。中心是文化底蕴，慢慢叙事，不要做成规格清单。先让人听见它从哪儿来、图个什么意思，再落到眼前这一盆。写 6 段。k 用两到六个字，顺着故事走，比如来历、寓意、眼前、进家、养护、收到。",
  },
  light: {
    id: "light",
    name: "轻松聊天",
    note: "轻松愉悦。像跟刚进来的人闲聊，先接一句再讲。",
    lead: "这是「轻松聊天」。中心是轻松愉悦，像跟直播间里的人闲聊，可以带一点笑，不要端着。先接住人，再讲这件事。写 6 段。k 用两到六个字。不要写成说明书。",
  },
  book: {
    id: "book",
    name: "书卷气",
    note: "书香人气。用得体、有点文气的口头语，不要写成文章。",
    lead: "这是「书卷气」。中心是书香人气，用得体、干净、有一点文气的口头语。可以轻轻用到这件东西自己的典故或一句老话，但要马上用大白话讲开。不要掉书袋，不要写成文章。写 6 段。k 用两到六个字。",
  },
  worry: {
    id: "worry",
    name: "从担心讲起",
    note: "先接住人最担心的，比如好不好养、有没有刺，再把话说开。",
    lead: "这是「从担心讲起」。中心是别人买之前会担心的那几件事。每一段先接住一个担心，再把心放下来。写 6 段。k 用两到六个字，就是那个担心，比如好养、有刺、光照、浇水、发货、尺寸。",
  },
  home: {
    id: "home",
    name: "带到家里",
    note: "讲它进了玄关、书桌、阳台，或者送人之后的样子。",
    lead: "这是「带到家里」。中心是它进了生活之后的样子。一个地方一个地方讲，玄关、书桌、阳台、送人，说完一个再接下一个。写 6 段。k 用两到六个字。",
  },
}

function scriptStyle(id) {
  return SCRIPT_STYLES[id] || SCRIPT_STYLES.pieces
}

function styledSource(input) {
  const source = copySource(input)
  source.style = scriptStyle(input && input.style).id
  return source
}
function scriptInstruction(category, inserts, styleId) {
  const style = scriptStyle(styleId)
  const lines = [
    "你在给直播间写主播照着讲的话。只输出 JSON，不要解释。",
    "JSON 形状：{\"title\":\"\",\"intro\":[{\"q\":\"\",\"a\":\"\"}],\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    "title 是画面右下角卡片上的短名字，不超过 8 个字。",
    "给了商品基本信息时，卡片按那些行原样滚。intro 照抄那些行：q 是冒号左边，a 是冒号右边，不要改字，也不要另写一个尺寸。",
    "没有商品基本信息时，intro 才是卡片里往上滚的短句，4 到 6 条，和讲解里的事实一致。q 是两到六个字，a 不超过 40 个字。",
    style.lead,
    "段的长短要交叉。短的一段三十到五十字，一个意思说完就收。长的一段一百到两百字，顺着一个意思多讲几句。短的和长的轮着来，不要连着两段都短，也不要连着两段都长。不要把每一段都写成三四十个字，也不要把每一段都写成三四百字。",
    "每一小段先跟人说话，再讲事实。起句用「你看」「你放心」「还有人问」「所以说」「如果你是北方」「我跟你讲」「这个你别担心」「你想一下」。不要用「首先」「另外」「再看规格」这种条目开头，也不要像念稿，一句一句把字读完。",
    spokenTone(),
    "要紧的一句可以说两遍，像「放在室内就可以，放在室内就可以」。可以当场改口，像「不是花期啊，就是它这个果子」。先接住别人会担心的那一句，再往下讲。",
    "地方一个一个说，电视机前、床头柜、书桌、阳台，说完一个再接下一个。不要用「呢」来接。不要一口气排三个对仗的地方。先说看见的样子，再带一句寓意。少用四字堆在一起。",
    "用日常能说出口的话把意思说全，不要用书面上那种缩写。不要写「室内干，窗外冷」，要写成「室内干燥的话，窗外冷的话」。条件、程度都说成完整的一句口头语，听得懂就行。",
    "句子不用工整，不用对仗，也不用把每个字都修圆。磕巴、改口、说半句又接上，都可以。这段的意思说到了就行。",
    "上一段讲完，下一段先接住刚才那几个字，再顺着往下溜，像同一个人换了口气接着说。比如刚看完红果，就说「果子是好看，你要是怕，怕它非得搬出去晒大太阳才结得住，那倒不用」，然后再讲耐阴。不要上一段还在看果，下一段突然就跳到养护。除了第一段，每一段的头一句都是接着刚才那句，不是新标题。",
    "承接不要用「因此」「此外」「接下来」「那么」「地方放好了」「养起来不费事」这种书面过渡。把短的书面词说开。不要写「都能放」，要写成「这个放，我觉得都能放下」。",
    "讲解的口气和用词，用这个类目的直播间里讲得顺、听着想买的那种。先接住人，再讲这一点。不要写成说明书，也不要写成硬广。",
    style.id === "pieces"
      ? "这 7 段按这个类目来讲，不要串到别的品类。样子讲看得见的长相。吉祥寓意讲这盆图的口彩。摆放位置讲能摆在哪。养护省心讲好不好养。果期成长讲果子或花怎么长。发货情况讲怎么发、盆怎么带。尺寸大小讲大概多大。这个类目用不上的细节就说个大概，不要编没有给到的精确数字。"
      : "整场都围绕上面这个讲法的中心，不要改成另一套讲法，也不要串到别的品类。绿植讲叶子、株型和养护，花卉讲花，其他类目只讲它自己的事。",
    "绿植讲叶子、株型、养护，不要写成赏花。花卉讲花色、花期、观赏。类目里两者都有，就按这个类目一起讲。其他类目只用它自己的讲法。",
    "没有给到的具体数字不要编成精确规格。商品基本信息里已经写了的尺寸和数字，讲解里必须用同一个数。没写在基本信息里的，尺寸、温度只说这个类目常见的大概。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
  ]
  if (String(inserts || "").trim()) {
    lines.push(
      "主播另外定了穿插语。这些是要讲到的事实，数字和范围不能改。不是每一段都要讲全。",
      "不要把穿插语单独写成一段，也不要把原句贴在段尾。顺着这一段正在讲的话，用口头带出来。",
      "穿插语里的价格不要每一段都说。整场话术里换着说法提两三次就够，其他段不要报价格。",
      "其他穿插语散在整场话术里。讲到相关的地方就带一句，比如发货方式在讲盆、讲收到、讲下单的时候说出来，不要攒成最后一段的清单。"
    )
  }
  return lines.join("\n")
}

function bannerPrompt(source) {
  return [
    "参考图只学版式，不要照抄上面的字，也不要照抄它的红果。",
    "做一条直播专场横幅，横构图，浮在画面上，不是海报，不是照片，不是方框卡片。",
    "版式：中间是朱红描边的描金立体大字，字就是商品名；下面一条米黄卷轴缎带，写一句四个到八个字的祝福；左右用植物托住标题；左边一枚小竖章，右边一枚圆章。",
    `商品名必须写成「${source.name}」。`,
    `类目是「${source.category}」。左右植物只用这个类目自己的：绿植用油亮叶子和它自己的果或叶，花卉用这款花的花头和花枝。类目里两者都有，叶子和花可以一起出现。不要画别的品类。`,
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

function scriptUser(source) {
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `商品基本信息，每一行都会原样出现在卡片上。讲到同一件事时，用这一行里的说法和数字，不要改成另一个尺寸：\n${source.brief}` : "还没有基本信息，按类目和商品名来写。",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    `讲解方式是「${scriptStyle(source.style).name}」。${scriptStyle(source.style).lead}`,
    "段的长短要交叉。短的一段三十到五十字，长的一段一百到两百字，轮着来。",
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function plantLines(input) {
  return sanitizeIntro(input && input.intro).map((item) => `${item.q}：${item.a}`).join("\n")
}

function freeInstruction(category, inserts) {
  const lines = [
    "你在直播间开讲。没有现成稿子，对着这盆盆栽自由发挥。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    "连着写 4 到 6 段，一段接一段放进 script。不要只写一段。",
    variedSpeech(),
    "对着镜头里的这一盆讲。先让人看见它，再顺着自己的话往下说。不要套固定清单，不要每段换一个条目标题。",
    "k 是两到四个字。t 对着一个人讲。短的一段就是一两句，长的一段可以分成两三小句接着说。",
    "上一段讲完，下一段先接住刚才那几个字。承接不要用「因此」「此外」「接下来」「那么」。",
    "起句可以用「你看」「你放心」「还有人问」「所以说」「我跟你讲」「这个你别担心」「你想一下」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。这是一盆盆栽，按这盆植物来讲。`,
    "下面给了这盆的事实。尺寸、温度、浇水、光照这些按原意讲，数字不要改。没给的数字不要编成精确规格。",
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
    source.facts ? `这盆盆栽的事实，数字不要改：\n${source.facts}` : "按商品名和类目，把这盆盆栽讲明白。没给的数字不要编。",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    "按这盆盆栽自由发挥。这一次连着写出 4 到 6 段。短的大约三四十个字，长的一百多个字，交叉着来。不要每段都差不多长，也不要把每段都写成三四百字。顺着往下说。不要念条目。价格只放在其中一段。",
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

function estimateLiveScript(input) {
  if (input && input.free) return estimateLiveFree(input)
  const source = styledSource(input)
  const system = scriptInstruction(source.category, source.inserts, source.style)
  return estimateText(system, scriptUser(source), 1400)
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
  const intro = sanitizeIntro(data && data.intro)
  const script = sanitizeScript(data && data.script).map((block) => ({ ...block, t: polishSpeech(block.t) })).filter((block) => block.t)
  if (!intro.length || !script.length) throw new Error("稿子没有写好。可以再试一次。")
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
  if (status === 404 || /has not activated/i.test(message)) return "Doubao-Seed-2.1-turbo 还没开通。到方舟控制台开通后再写。"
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
    model: COPY_MODEL,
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
          model: COPY_MODEL,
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
  const system = scriptInstruction(source.category, source.inserts, source.style)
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

function continueInstruction(category, inserts) {
  const bans = activeAvoid()
  const lines = [
    "你在直播中途接着往下讲。只输出 JSON，不要解释。",
    "JSON 形状：{\"script\":[{\"k\":\"\",\"t\":\"\"}]}",
    ...forbidLines(),
    "每次连着写出 2 到 3 段，一段接一段放进 script。不能只回一段。这一次加起来大约一百五到两百八十字，不要写到四百字。",
    variedSpeech(),
    bans.length
      ? "如果前面没说完的是被规避的内容，就丢掉，改讲别的。没被规避的，可以顺着讲完。"
      : "如果前面还没收住，就顺着没说完的意思写。如果已经在收尾，就换几个前面没展开的角度接着讲，不要把收尾再讲一遍。",
    "新写的每一段都不能和前面任何一段明显重复。不能出现一模一样的句子，也不要只改两三个字。",
    "k 是两到四个字。t 对着一个人讲。短的一段就是一两句，长的一段可以分成两三小句接着说。",
    "上一段讲完，下一段先接住刚才那几个字，再顺着往下溜。承接不要用「因此」「此外」「接下来」「那么」。",
    "起句可以用「你看」「你放心」「还有人问」「所以说」「我跟你讲」「这个你别担心」「你想一下」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。`,
    "没有给到的具体数字不要编。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
    "这里说的尾声，只是前面这段话讲完了。不要在口播里报倒计时，也不要说还剩多少分钟。只有下面明确写了快要下播，才在开头带一句。",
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
  return lines.join("\n")
}

function continueSource(input) {
  const source = copySource(input)
  const script = sanitizeScript(input && input.script)
  if (!script.length) throw new Error("还没有讲解。")
  const minutes = Math.max(1, Math.min(12 * 60, Math.round(Number(input && input.minutes) || 1)))
  return { ...source, script, minutes, facts: plantLines(input), free: input && input.free === true }
}

function toldClosing() {
  return Number(global.__pianxiClosingTold) || 0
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
    "起句可以用「你看」「你放心」「还有人问」「所以说」「我跟你讲」「这个你别担心」「你想一下」。不要用「首先」「另外」。不是问句就不要加「呢」。",
    spokenTone(),
    `类目是「${category}」。只能留在这个类目里。`,
    "没有给到的具体数字不要编。穿插语里写了的价格和说法按原意讲，没写的价格不要编。",
    "不要报倒计时，不要说还剩多少分钟，也不要说快要下播。",
  ]
  if (allusionSteer(note)) {
    lines.push(
      "这次选的是典故。围绕这款产品的名字来讲：它属于哪一种绿植或花卉，它自己的名字，还有别人也会叫的别名。再讲一个和这个名字有关的典故。",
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
      ? `这一次先把引导说出来，第一段就用这句开头：「${ALLUSION_LEAD}」说完马上讲典故正文。正文要落到这款产品的名字、它是哪种绿植或花卉、还有别名。引导和正文连着写，一起读。`
      : "",
    allusionSteer(note)
      ? "一次连着写出 2 段，都放进 script。第一段开头是引导，并进入典故。第二段把典故讲完。两段接在一起读。不要只写引导。"
      : (bans.length >= 2
        ? "一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。改讲没被规避的事。规避的内容不要出现，也不要说「不讲了」。"
        : "一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着往下说。每一段都按调控要求往下讲，不要讲一句就转走。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。"),
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function continueUser(source, tell) {
  const all = source.script
  const tail = all.slice(-8)
  const head = all.slice(0, Math.max(0, all.length - 8)).slice(-40)
  const heard = head.map((block) => `${block.k}：${block.t.replace(/\s+/g, " ").slice(0, 36)}`).join("\n")
  const recent = tail.map((block) => `${block.k}\n${block.t}`).join("\n\n")
  const short = source.minutes <= 5
  const steer = activeSteer()
  const bans = activeAvoid()
  const freeClosing = short
    ? "时间不多了，这一次连着写 2 段。一短一长，短的大约三四十个字，长的一百多个字。加起来不要超过两百字。顺着往下说。按这盆盆栽自由发挥，不要念条目。不要和上面任何一句一样。"
    : "按这盆盆栽自由发挥。这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着刚才的话往下说。价格只放在其中一段。不要和上面任何一句一样。"
  const left = tell
    ? `这场大约还剩 ${source.minutes} 分钟就要下播了。只在开头自然带一句，比如「我们还有${source.minutes}分钟可能就要下播了」。分钟数用这个，不要改。这句只说一次，后面不要再报时间。`
    : "不要提还剩多少分钟，不要报倒计时，也不要说快要下播。"
  const closing = bans.length >= 2
    ? "规避继续生效。这一次改讲没被规避的事，不要换个说法把规避的内容再讲一遍。"
    : (steer
    ? (short
      ? "时间不多了，这一次连着写 2 段。两段都按调控要求讲。不要和上面任何一句一样。"
      : "这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着往下说。每一段都按调控要求往下讲，不要转回没有要求时的话题。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。")
    : (source.free
      ? freeClosing
      : (short
      ? "时间不多了，这一次连着写 2 段，都放进 script。一短一长，短的大约三四十个字，长的一百多个字。加起来不要超过两百字。顺着往下说。不要和上面任何一句一样。"
      : "这一次连着写出 2 到 3 段，都放进 script。不要只写一段。短的大约三四十个字，长的一百多个字，交叉着来。这一次加起来大约一百五到两百八十字，不要写到四百字。顺着刚才的话往下说，不要每段都换成一个新题目。价格只放在其中一段，其他段不要带价格。不要和上面任何一句一样。")))
  return [
    `类目：${source.category}`,
    `商品名：${source.name}`,
    source.brief ? `已有描述：${source.brief}` : "",
    source.free && source.facts ? `这盆盆栽的事实，数字不要改：\n${source.facts}` : "",
    source.inserts ? `穿插语，数字不要改。价格不要每段都说：\n${source.inserts}` : "",
    left,
    heard ? `前面已经讲过，这些意思不要再讲一遍：\n${heard}` : "",
    `刚讲完的这几段：\n${recent}`,
    bans.length >= 2 ? `这些不要再讲。基本信息里有也跳过：\n${bans}` : "",
    steer ? `调控要求，后面的讲解都按这个来讲：\n${steer}` : "",
    closing,
    spokenTail(),
  ].filter(Boolean).join("\n")
}

function estimateLiveContinue(input) {
  const steer = text(input && input.steer, 2000)
  if (steer.length >= 2) {
    const source = continueSource(input)
    return estimateText(steerInstruction(source.category, source.inserts, steer), steerUser(source, steer), 500)
  }
  const source = continueSource(input)
  return estimateText(continueInstruction(source.category, source.inserts), continueUser(source, false), source.minutes <= 5 ? 280 : 500)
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

function parseContinue(raw, previous) {
  let body = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = body.indexOf("{")
  const end = body.lastIndexOf("}")
  if (start >= 0 && end > start) body = body.slice(start, end + 1)
  let data
  try { data = JSON.parse(body) } catch { throw new Error("后面没有接上。可以再试一次。") }
  const script = sanitizeScript(data && data.script).map((block) => ({ ...block, t: polishSpeech(block.t) })).filter((block) => block.t).slice(0, 6)
  const kept = []
  const seen = previous.map((block) => block.t)
  for (const block of script) {
    if (seen.some((text) => sameSpoken(text, block.t))) continue
    kept.push(block)
    seen.push(block.t)
  }
  if (!kept.length) throw new Error("续写和前面太像。这一轮先不接。")
  return { script: kept }
}

async function writeLiveContinue(input) {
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
  if (source.minutes > toldClosing() + 15) global.__pianxiClosingTold = 0
  const tell = source.minutes <= 30 && !toldClosing()
  if (tell) global.__pianxiClosingTold = source.minutes
  const content = await askCopy({
    name: "直播续写",
    system: continueInstruction(source.category, source.inserts),
    user: continueUser(source, tell),
    maxTokens: 2048,
    fallbackYuan: estimateLiveContinue(source).yuan,
    detail: "直播讲解续上了",
    sentKind: "直播续写",
  })
  const written = parseContinue(content, source.script)
  written.script = written.script.slice(0, source.minutes <= 5 ? 2 : 3)
  return written
}

async function designLiveBanner(input) {
  const source = copySource(input)
  const dest = path.join(app.getPath("userData"), "live-banners", `banner-${Date.now().toString(36)}.png`)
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

module.exports = {
  liveBoard,
  liveOpen,
  liveCreate,
  liveSave,
  liveRemove,
  liveSetVideo,
  liveAddBanners,
  liveDropBanner,
  estimateLiveBrief,
  writeLiveBrief,
  estimateLiveScript,
  writeLiveScript,
  estimateLiveContinue,
  writeLiveContinue,
  estimateLiveReply,
  writeLiveReply,
  estimateLivePhrases,
  writeLivePhrases,
  estimateLiveBanner,
  designLiveBanner,
}
