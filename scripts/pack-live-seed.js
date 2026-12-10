const fs = require("fs")
const path = require("path")

const userData = path.join(process.env.HOME, "Library/Application Support/pianxi")
const seedRoot = path.join(__dirname, "..", "build", "app-seed")
const stateFile = "/tmp/pianxi-renderer-state.json"
const rates = new Set([1, 1.5, 2, 2.5, 3])
const media = /\.(mp4|mov|m4v|png|jpe?g|webp)$/i

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) } catch { return fallback }
}

function mergedClips(product, stored) {
  const listed = Array.isArray(product.clips) ? product.clips.map((file) => String(file || "").trim()).filter(Boolean) : []
  const extra = Array.isArray(stored) ? stored.map((file) => String(file || "").trim()).filter(Boolean) : []
  if (!extra.length) return listed.slice(0, 12)
  const listedSet = new Set(listed)
  const merged = []
  for (const file of extra) {
    if (listedSet.has(file) || media.test(file)) merged.push(file)
  }
  for (const file of listed) {
    if (!merged.includes(file)) merged.push(file)
  }
  return merged.slice(0, 12)
}

function sortProducts(products, order) {
  if (!Array.isArray(order) || !order.length) return products
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...products].sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : -1) - (rank.has(b.id) ? rank.get(b.id) : -1))
}

const state = readJson(stateFile, {})
const stage = readJson(path.join(userData, "live-stage.json"), { products: [] })
const products = sortProducts(stage.products || [], state.order)
const copied = new Map()
let bytes = 0
let missing = 0

function place(productId, file) {
  const abs = String(file || "").trim()
  if (!abs) return ""
  if (copied.has(abs)) return copied.get(abs)
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    missing += 1
    return ""
  }
  const dir = path.join(seedRoot, "library", productId)
  fs.mkdirSync(dir, { recursive: true })
  const base = path.basename(abs)
  let name = base
  let index = 1
  while (fs.existsSync(path.join(dir, name))) {
    index += 1
    name = `${index}-${base}`
  }
  fs.copyFileSync(abs, path.join(dir, name))
  bytes += fs.statSync(abs).size
  const rel = `library/${productId}/${name}`
  copied.set(abs, rel)
  return rel
}

for (const product of products) {
  const clips = mergedClips(product, state.clips && state.clips[product.id])
  product.video = place(product.id, product.video)
  product.banners = (product.banners || []).map((file) => place(product.id, file)).filter(Boolean)
  product.clips = clips.map((file) => place(product.id, file)).filter(Boolean)
  const phrases = state.phrases && state.phrases[product.id]
  if (phrases && !product.replies?.length && Array.isArray(phrases.replies)) product.replies = phrases.replies
  if (phrases && !product.steers?.length && Array.isArray(phrases.steers)) product.steers = phrases.steers
  const rate = Number(state.rates && state.rates[product.id])
  if (rates.has(rate)) product.rate = rate
}

fs.mkdirSync(seedRoot, { recursive: true })
fs.writeFileSync(path.join(seedRoot, "live-stage.json"), JSON.stringify({ products }, null, 2))
for (const name of ["settings.json", "theme.json"]) {
  const from = path.join(userData, name)
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(seedRoot, name))
}

const clips = products.reduce((sum, product) => sum + (product.clips || []).length, 0)
console.log(JSON.stringify({
  products: products.length,
  files: copied.size,
  clips,
  missing,
  mb: Math.round(bytes / 1024 / 1024),
}))
