const fs = require("fs")
const path = require("path")
const { app } = require("electron")

function storeFile() {
  return path.join(app.getPath("userData"), "watch-accounts.json")
}

function readAccounts() {
  try {
    const data = JSON.parse(fs.readFileSync(storeFile(), "utf8"))
    return Array.isArray(data.accounts) ? data.accounts : []
  } catch {
    return []
  }
}

function writeAccounts(accounts) {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true })
  fs.writeFileSync(storeFile(), JSON.stringify({ accounts }, null, 2))
}

function pullUrl(text) {
  const raw = String(text || "").trim()
  const found = raw.match(/https?:\/\/[^\s<>"']+/i)
  if (found) return found[0].replace(/[，。,.）)]+$/, "")
  const bare = raw.match(/(?:v|www)\.douyin\.com\/[A-Za-z0-9_\-/]+/i)
  return bare ? `https://${bare[0]}` : ""
}

function accountUrl(text) {
  const url = pullUrl(text)
  if (!url) throw new Error("贴这个人的主页链接。分享里要有一条 https 开头的网址。")
  let parsed
  try { parsed = new URL(url) } catch { throw new Error("这个链接打不开。换一条主页链接再试。") }
  const host = parsed.hostname.replace(/^www\./, "")
  if (!/(^|\.)douyin\.com$/i.test(host)) throw new Error("先贴抖音账号主页。其他网站的地址这里不用。")
  return parsed.toString()
}

function listWatchAccounts() {
  return readAccounts()
}

function addWatchAccount(text, name) {
  const url = accountUrl(text)
  const accounts = readAccounts()
  const existing = accounts.find((item) => item.url === url)
  if (existing) return existing
  const item = {
    id: `watch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    url,
    name: String(name || "").trim().slice(0, 40),
    home: "",
    addedAt: new Date().toISOString(),
  }
  accounts.unshift(item)
  writeAccounts(accounts.slice(0, 30))
  return item
}

function noteWatchAccount(id, patch) {
  const accounts = readAccounts()
  const item = accounts.find((entry) => entry.id === id)
  if (!item) return null
  const name = String(patch && patch.name || "").trim().slice(0, 40)
  const home = String(patch && patch.home || "").trim()
  if (name) item.name = name
  if (home && /douyin\.com\/user\//i.test(home)) item.home = home
  writeAccounts(accounts)
  return item
}

function removeWatchAccount(id) {
  const accounts = readAccounts().filter((item) => item.id !== id)
  writeAccounts(accounts)
  return accounts
}

module.exports = { listWatchAccounts, addWatchAccount, noteWatchAccount, removeWatchAccount }
