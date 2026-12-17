const { execFileSync } = require("child_process")
const fs = require("fs")
const os = require("os")
const path = require("path")

const IMAGE = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp"])
const TABLE = new Set(["xls", "xlsx", "csv"])
const LIMIT = { main: 5, detail: 50, extra: 30 }
const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/mp4",
  webm: "video/webm",
}

function extOf(file) {
  return path.extname(file).slice(1).toLowerCase()
}

function slotOf(name) {
  const text = String(name || "")
  if (text.includes("主图")) return "main"
  if (text.includes("详情")) return "detail"
  if (text.includes("资料") || text.includes("表格")) return "extra"
  return ""
}

function accept(slot, file) {
  const ext = extOf(file)
  if (slot === "extra") return IMAGE.has(ext) || TABLE.has(ext)
  return IMAGE.has(ext)
}

function listFiles(dir) {
  const out = []
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  entries.sort((a, b) => a.name.localeCompare(b.name, "zh"))
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

function classifyFolder(dir) {
  const groups = { main: [], detail: [], extra: [] }
  const root = path.resolve(String(dir || ""))
  let entries = []
  try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { return groups }
  entries.sort((a, b) => a.name.localeCompare(b.name, "zh"))
  const loose = []
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const full = path.join(root, entry.name)
    if (entry.isDirectory()) {
      const slot = slotOf(entry.name)
      if (!slot) {
        loose.push(full)
        continue
      }
      for (const file of listFiles(full)) {
        if (accept(slot, file)) groups[slot].push(file)
      }
      continue
    }
    if (!entry.isFile()) continue
    const slot = slotOf(entry.name)
    if (slot && accept(slot, full)) groups[slot].push(full)
    else loose.push(full)
  }
  const named = groups.main.length + groups.detail.length + groups.extra.length
  if (!named) {
    const images = []
    for (const item of loose) {
      const files = fs.existsSync(item) && fs.statSync(item).isDirectory() ? listFiles(item) : [item]
      for (const file of files) {
        const ext = extOf(file)
        if (TABLE.has(ext)) groups.extra.push(file)
        else if (IMAGE.has(ext)) images.push(file)
      }
    }
    images.sort((a, b) => path.basename(a).localeCompare(path.basename(b), "zh"))
    groups.main = images.slice(0, LIMIT.main)
    groups.detail = images.slice(LIMIT.main)
  }
  groups.main = groups.main.slice(0, LIMIT.main)
  groups.detail = groups.detail.slice(0, LIMIT.detail)
  groups.extra = groups.extra.slice(0, LIMIT.extra)
  return groups
}

const VIDEO = new Set(["mp4", "mov", "m4v", "webm"])

function findMainVideo(dir) {
  const root = path.resolve(String(dir || ""))
  let entries = []
  try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { return "" }
  const found = []
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue
    const full = path.join(root, entry.name)
    if (entry.isDirectory() && entry.name.includes("主视频")) {
      for (const file of listFiles(full)) {
        if (VIDEO.has(extOf(file))) found.push(file)
      }
      continue
    }
    if (!entry.isFile() || !VIDEO.has(extOf(entry.name))) continue
    if (entry.name.includes("主视频") || entry.name.includes("主图视频")) found.push(full)
  }
  found.sort((a, b) => path.basename(a).localeCompare(path.basename(b), "zh"))
  return found[0] || ""
}

function mimeOf(file) {
  return MIME[extOf(file)] || "application/octet-stream"
}

function readTitle(dir) {
  const rows = readPublishSheet(findPublishSheet(dir))
  const fromSheet = rows.find((row) => row.name === "商品标题")
  const sheetTitle = fromSheet && fromSheet.value ? String(fromSheet.value).trim() : ""
  if (sheetTitle) return sheetTitle.slice(0, 60)
  const names = ["标题.txt", "商品标题.txt"]
  for (const name of names) {
    try {
      const text = fs.readFileSync(path.join(dir, name), "utf8").replace(/^\uFEFF/, "")
      const line = text.split(/\r?\n/).map((item) => item.trim()).find(Boolean) || ""
      if (line) return line.slice(0, 60)
    } catch { /* 下一份 */ }
  }
  return ""
}

const READ_SHEET = `
import json, sys, zipfile, xml.etree.ElementTree as ET
ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
book = zipfile.ZipFile(sys.argv[1])
shared = []
if "xl/sharedStrings.xml" in book.namelist():
    root = ET.fromstring(book.read("xl/sharedStrings.xml"))
    for item in root.findall("m:si", ns):
        shared.append("".join(node.text or "" for node in item.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")))
sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
rows = []
for row in sheet.findall("m:sheetData/m:row", ns):
    vals = []
    for cell in row.findall("m:c", ns):
        ref = cell.get("r") or "A1"
        col = "".join(ch for ch in ref if ch.isalpha())
        idx = 0
        for ch in col:
            idx = idx * 26 + ord(ch) - 64
        while len(vals) < idx:
            vals.append("")
        value = cell.find("m:v", ns)
        if value is None or value.text is None:
            vals[idx - 1] = ""
        elif cell.get("t") == "s":
            vals[idx - 1] = shared[int(value.text)]
        else:
            vals[idx - 1] = value.text
    rows.append(vals)
out = []
for vals in rows[1:]:
    padded = list(vals) + [""] * 5
    section, name, required, how, value = padded[:5]
    name = str(name).strip()
    if not name:
        continue
    out.append({
        "section": str(section).strip(),
        "name": name,
        "required": str(required).strip() == "是",
        "how": str(how).strip(),
        "value": str(value).strip(),
    })
print(json.dumps(out, ensure_ascii=False))
`

function findPublishSheet(folder) {
  const names = []
  if (folder) names.push(path.join(folder, "发布必填.xlsx"))
  names.push(path.join(os.homedir(), "Downloads", "发布必填.xlsx"))
  return names.find((file) => {
    try { return fs.existsSync(file) } catch { return false }
  }) || ""
}

function readPublishSheet(file) {
  if (!file) return []
  try {
    const raw = execFileSync("python3", ["-c", READ_SHEET, file], { encoding: "utf8", timeout: 8000 })
    const rows = JSON.parse(raw)
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

module.exports = { classifyFolder, mimeOf, readTitle, findPublishSheet, readPublishSheet, findMainVideo, LIMIT }
