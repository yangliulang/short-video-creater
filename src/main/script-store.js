const fs = require("fs")
const path = require("path")
const { spokenLines, withFrames } = require("../analysis/report")
const { applyStories, unpackStory } = require("../analysis/story")
const { jobsRoot, resolveJob, presentImage } = require("./files")
const { projectTitle } = require("./job-store")

function readDraft(dir) {
  try {
    const draft = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"))
    return draft && typeof draft === "object" ? draft : {}
  } catch {
    return {}
  }
}

function castTier(value) {
  return value === "1K" || value === "1.5K" || value === "2K" ? value : "2K"
}

function castCount(value) {
  const count = Number(value)
  return count === 2 || count === 3 || count === 4 ? count : 1
}

function presentGallery(dir, item) {
  const images = []
  const seen = new Set()
  const push = (image) => {
    if (!image || seen.has(image.path)) return
    seen.add(image.path)
    images.push(image)
  }
  ;(Array.isArray(item && item.images) ? item.images : []).forEach((rel) => push(presentImage(dir, rel)))
  const chosen = presentImage(dir, item && item.image)
  push(chosen)
  return {
    images,
    image: chosen && seen.has(chosen.path) ? images.find((image) => image.path === chosen.path) || null : (images[0] || null),
  }
}
function presentProducts(dir, list) {
  return (Array.isArray(list) ? list : []).map((item) => {
    const gallery = presentGallery(dir, item)
    return {
      id: String(item && item.id || ""),
      name: String(item && item.name || ""),
      note: String(item && item.note || ""),
      gender: "",
      ratio: item && (item.ratio === "16:9" || item.ratio === "1:1") ? item.ratio : "9:16",
      tier: castTier(item && item.tier),
      count: castCount(item && item.count),
      image: gallery.image,
      images: gallery.images,
    }
  }).filter((item) => item.id && (item.name || item.note || item.image || item.images.length))
}

function presentCast(dir, list) {
  return (Array.isArray(list) ? list : []).map((item) => {
    const gallery = presentGallery(dir, item)
    return {
      id: String(item.id || ""),
      name: String(item.name || ""),
      note: String(item.note || ""),
      gender: item.gender === "男" || item.gender === "女" ? item.gender : "",
      ratio: item.ratio === "16:9" || item.ratio === "1:1" ? item.ratio : "9:16",
      tier: castTier(item.tier),
      count: castCount(item.count),
      image: gallery.image,
      images: gallery.images,
    }
  }).filter((item) => item.id)
}

function frameInside(dir, frame) {
  if (!frame) return ""
  const rel = path.relative(dir, frame)
  if (!rel || rel.startsWith("..")) return ""
  return rel.split(path.sep).join("/")
}

function castCards(dir, list, prefix) {
  return (Array.isArray(list) ? list : []).map((item, index) => ({
    id: `${prefix}-${index + 1}`,
    name: item && item.name || "",
    note: item && item.note || "",
    image: frameInside(dir, item && item.frame),
  })).filter((item) => item.name || item.note || item.image)
}

function mergeCast(previous, incoming, prefix) {
  const list = Array.isArray(previous) ? previous.slice() : []
  const names = new Set(list.map((item) => String(item && item.name || "").trim()).filter(Boolean))
  const ids = new Set(list.map((item) => item && item.id).filter(Boolean))
  for (const item of incoming) {
    const name = String(item.name || "").trim()
    if (name && names.has(name)) continue
    if (list.length >= 24) break
    let id = item.id
    if (!id || ids.has(id)) {
      let number = list.length + 1
      while (ids.has(`${prefix}-${number}`)) number += 1
      id = `${prefix}-${number}`
    }
    ids.add(id)
    if (name) names.add(name)
    list.push({ ...item, id })
  }
  return list
}

function refreshStories(previous, incoming) {
  const saved = Array.isArray(previous) ? previous : []
  const fresh = Array.isArray(incoming) ? incoming : []
  if (!saved.length) return fresh
  const byStart = new Map(fresh.map((item) => [Number(item && item.start), item]))
  for (const item of saved) {
    const found = byStart.get(Number(item && item.start))
    if (found && found.story) item.story = found.story
  }
  return saved
}

function seedAnalysisScript(dir, lines, cast) {
  const file = path.join(dir, "script.json")
  const spoken = Array.isArray(lines) ? lines : []
  const found = cast && typeof cast === "object" ? cast : {}
  const worth = spoken.some((line) => String(line.story || "").trim())
    || (found.characters || []).length
    || (found.scenes || []).length
    || (found.products || []).length
  if (!worth) return
  const fresh = {
    characters: castCards(dir, found.characters, "person"),
    scenes: castCards(dir, found.scenes, "place"),
    products: castCards(dir, found.products, "product"),
    segments: spoken.map((line, index) => ({
      id: segmentKey(line, index),
      start: line.start,
      end: line.end == null ? null : line.end,
      script: line.text || "",
      story: line.story || "",
      visual: "",
      images: [],
    })),
  }
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(fresh, null, 2))
    return
  }
  let saved
  try { saved = JSON.parse(fs.readFileSync(file, "utf8")) } catch { return }
  if (!saved || typeof saved !== "object") return
  saved.characters = mergeCast(saved.characters, fresh.characters, "person")
  saved.scenes = mergeCast(saved.scenes, fresh.scenes, "place")
  saved.products = mergeCast(saved.products, fresh.products, "product")
  saved.segments = refreshStories(saved.segments, fresh.segments)
  fs.writeFileSync(file, JSON.stringify(saved, null, 2))
}

function loadScript(id) {
  const dir = resolveJob(id)
  if (!dir) return null
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  record.jobDir = dir
  const transcriptPath = path.join(dir, "transcript.json")
  if (fs.existsSync(transcriptPath)) {
    try { record.transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8")) } catch { record.transcript = null }
  }
  const spoken = applyStories(withFrames(
    spokenLines(record.transcript, record.boundaries, record.probe && record.probe.duration),
    record.frames,
  ), record.stories)
  const lines = spoken.length ? spoken : applyStories(record.lines || [], record.stories)
  const draft = readDraft(dir)
  const savedCast = record.cast && typeof record.cast === "object" ? record.cast : {}
  const fromRecord = (list, prefix) => (Array.isArray(list) ? list : []).map((item, index) => ({
    id: item.id || `${prefix}-${index + 1}`,
    name: item.name || "",
    note: item.note || "",
    image: item.image || frameInside(dir, item.frame),
  }))
  const listOr = (saved, fallback, prefix) => Array.isArray(saved) ? saved : fromRecord(fallback, prefix)
  const savedSegments = Array.isArray(draft.segments) ? draft.segments : null
  const segmentFrom = (saved, line, index) => {
    const item = saved || {}
    const images = (Array.isArray(item.images) ? item.images : []).map((rel) => presentImage(dir, rel)).filter(Boolean)
    return {
      id: segmentKey(saved ? saved : { start: line && line.start }, index),
      start: line ? line.start : Number(item.start) || 0,
      end: line ? line.end : (item.end == null ? null : Number(item.end) || 0),
      heard: line ? (line.text || "") : "",
      script: typeof item.script === "string" ? item.script : (line ? line.text || "" : ""),
      story: unpackStory(typeof item.story === "string" ? item.story : (line ? line.story || "" : "")).story,
      visual: typeof item.visual === "string" ? item.visual : "",
      original: line && line.framePath ? presentImage(dir, path.relative(dir, line.framePath)) : null,
      images,
    }
  }
  const lineAt = (start) => lines.find((line) => Number(line.start) === Number(start)) || null
  const segments = savedSegments
    ? savedSegments.map((item, index) => segmentFrom(item, lineAt(item && item.start), index))
    : lines.map((line, index) => segmentFrom(null, line, index))
  return {
    id: record.id,
    name: String(record.name || "").trim(),
    title: projectTitle(record),
    duration: record.probe && record.probe.duration,
    width: record.probe && record.probe.width,
    height: record.probe && record.probe.height,
    frameRate: record.probe && record.probe.frameRate,
    blank: !!record.blank,
    characters: presentCast(dir, listOr(draft.characters, savedCast.characters, "person")),
    scenes: presentCast(dir, listOr(draft.scenes, savedCast.scenes, "place")),
    products: presentProducts(dir, listOr(draft.products, savedCast.products, "product")),
    storyError: String(record.storyError || "").trim(),
    segments,
    saves: readHistory(dir).map((item) => ({ id: item.id, at: item.at, title: item.title })),
    hasAnalysis: !!analysisFrom(dir, record, lines),
  }
}

function createBlankJob(name) {
  const title = String(name || "").trim().slice(0, 80)
  if (!title) throw new Error("先写上项目名称。")
  const id = new Date().toISOString().replace(/[:.]/g, "-")
  const dir = path.join(jobsRoot(), id)
  fs.mkdirSync(dir, { recursive: true })
  const record = {
    id,
    name: title,
    source: "",
    url: "",
    blank: true,
    probe: { duration: 0, hasVideo: false, width: 0, height: 0, frameRate: 0, hasAudio: false },
    boundaries: [],
    frames: [],
    lines: [],
    stories: [],
    transcriptError: "",
  }
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(record, null, 2))
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify({
    characters: [],
    scenes: [],
    products: [],
    segments: [{ id: "seg-0-0", start: 0, end: null, script: "", story: "", visual: "", images: [] }],
  }, null, 2))
  return loadScript(id)
}

function cleanText(value, limit) {
  return String(value || "").slice(0, limit)
}

function segmentKey(item, index) {
  const given = cleanText(item && item.id, 40)
  if (given) return given
  return `seg-${index}-${Number(item && item.start) || 0}`
}

function packGallery(dir, item) {
  const images = []
  const seen = new Set()
  const push = (image) => {
    if (!image || seen.has(image.path)) return
    seen.add(image.path)
    images.push(image.path)
  }
  ;(Array.isArray(item && item.images) ? item.images : []).slice(0, 12).forEach((rel) => push(presentImage(dir, rel)))
  const chosen = presentImage(dir, item && item.image)
  push(chosen)
  return {
    images,
    image: chosen && seen.has(chosen.path) ? chosen.path : (images[0] || ""),
  }
}

function packScript(dir, incoming) {
  const source = incoming && typeof incoming === "object" ? incoming : {}
  const cast = (list) => (Array.isArray(list) ? list : []).slice(0, 24).map((item, index) => {
    const gallery = packGallery(dir, item)
    return {
      id: cleanText(item && item.id, 40) || `cast-${index + 1}`,
      name: cleanText(item && item.name, 80),
      note: cleanText(item && item.note, 800),
      gender: item && (item.gender === "男" || item.gender === "女") ? item.gender : "",
      ratio: item && (item.ratio === "16:9" || item.ratio === "1:1") ? item.ratio : "",
      tier: castTier(item && item.tier),
      count: castCount(item && item.count),
      image: gallery.image,
      images: gallery.images,
    }
  })
  return {
    characters: cast(source.characters),
    scenes: cast(source.scenes),
    products: (Array.isArray(source.products) ? source.products : []).slice(0, 24).map((item, index) => {
      const gallery = packGallery(dir, item)
      const id = cleanText(item && item.id, 40) || `product-${index + 1}`
      const name = cleanText(item && item.name, 80)
      const note = cleanText(item && item.note, 800)
      if (!gallery.image && !gallery.images.length && !name && !note) return null
      return {
        id,
        name,
        note,
        ratio: item && (item.ratio === "16:9" || item.ratio === "1:1") ? item.ratio : "",
        tier: castTier(item && item.tier),
        count: castCount(item && item.count),
        image: gallery.image,
        images: gallery.images,
      }
    }).filter(Boolean),
    segments: (Array.isArray(source.segments) ? source.segments : []).slice(0, 80).map((item, index) => ({
      id: segmentKey(item, index),
      start: Number(item && item.start) || 0,
      end: item && item.end == null ? null : Number(item.end) || 0,
      script: cleanText(item && item.script, 2000),
      story: cleanText(unpackStory(item && item.story).story, 2000),
      visual: cleanText(item && item.visual, 2000),
      images: (Array.isArray(item && item.images) ? item.images : []).slice(0, 8).map((rel) => {
        const image = presentImage(dir, rel)
        return image ? image.path : ""
      }).filter(Boolean),
    })),
  }
}

function mergeList(previous, current, limit) {
  const prev = Array.isArray(previous) ? previous : []
  const next = Array.isArray(current) ? current : []
  const nextById = new Map(next.map((item) => [item.id, item]))
  const prevIds = new Set(prev.map((item) => item.id))
  const kept = prev.map((item) => nextById.get(item.id) || item)
  const added = next.filter((item) => item.id && !prevIds.has(item.id))
  return kept.concat(added).slice(0, limit)
}

function mergeScript(previous, current) {
  return {
    characters: mergeList(previous.characters, current.characters, 24),
    scenes: mergeList(previous.scenes, current.scenes, 24),
    products: mergeList(previous.products, current.products, 24),
    segments: mergeList(previous.segments, current.segments, 80),
  }
}

function readHistory(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "script-history.json"), "utf8"))
    return Array.isArray(data.entries) ? data.entries.filter((item) => item && item.id && item.script) : []
  } catch {
    return []
  }
}

function writeHistory(dir, entries) {
  fs.writeFileSync(path.join(dir, "script-history.json"), JSON.stringify({ entries: entries.slice(0, 30) }, null, 2))
}

function sameScript(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function listSummary(before, after) {
  const groups = [
    ["characters", "个人物", "人物", ["name", "note", "gender", "ratio", "image", "images"]],
    ["scenes", "个场景", "场景", ["name", "note", "gender", "ratio", "image", "images"]],
    ["products", "个素材", "素材", ["name", "note", "ratio", "image", "images"]],
    ["segments", "段口播", "口播", ["start", "end", "script", "story", "visual", "images"]],
  ]
  const removed = []
  const added = []
  const edited = []
  let reordered = false
  for (const [key, unit, noun, fields] of groups) {
    const left = Array.isArray(before[key]) ? before[key] : []
    const right = Array.isArray(after[key]) ? after[key] : []
    const leftIds = left.map((item) => item.id)
    const rightIds = right.map((item) => item.id)
    const leftSet = new Set(leftIds)
    const rightSet = new Set(rightIds)
    const gone = leftIds.filter((id) => !rightSet.has(id)).length
    const fresh = rightIds.filter((id) => !leftSet.has(id)).length
    if (gone) removed.push(`${gone} ${unit}`)
    if (fresh) added.push(`${fresh} ${unit}`)
    const rightById = new Map(right.map((item) => [item.id, item]))
    const changed = left.some((item) => {
      const other = rightById.get(item.id)
      if (!other) return false
      return fields.some((field) => JSON.stringify(item[field]) !== JSON.stringify(other[field]))
    })
    if (changed) edited.push(noun)
    const sharedLeft = leftIds.filter((id) => rightSet.has(id))
    const sharedRight = rightIds.filter((id) => leftSet.has(id))
    if (sharedLeft.join("\n") !== sharedRight.join("\n")) reordered = true
  }
  const parts = []
  if (removed.length) parts.push(`删了 ${removed.join("、")}`)
  if (added.length) parts.push(`加了 ${added.join("、")}`)
  if (edited.length) parts.push(`改了${edited.join("、")}`)
  if (!parts.length && reordered) parts.push("调整了顺序")
  return parts.join("，")
}

function clockTitle(text) {
  const now = new Date()
  const hour = String(now.getHours()).padStart(2, "0")
  const minute = String(now.getMinutes()).padStart(2, "0")
  return `${now.getMonth() + 1}月${now.getDate()}日 ${hour}:${minute} · ${text}`
}

function analysisFrom(dir, record, lines) {
  if (!record || record.blank) return null
  const found = record.cast && typeof record.cast === "object" ? record.cast : {}
  const spoken = Array.isArray(lines) ? lines : []
  const card = (prefix, item, index) => ({
    id: `${prefix}-${index + 1}`,
    name: item.name || "",
    note: item.note || "",
    gender: "",
    image: item.image || frameInside(dir, item.frame),
  })
  const characters = (found.characters || []).map((item, index) => card("person", item, index))
  const scenes = (found.scenes || []).map((item, index) => card("place", item, index))
  const products = (found.products || []).map((item, index) => card("product", item, index))
    .filter((item) => item.image || item.name || item.note)
  const segments = spoken.map((line, index) => ({
    id: segmentKey(line, index),
    start: line.start,
    end: line.end == null ? null : line.end,
    script: line.text || "",
    story: line.story || "",
    visual: "",
    images: [],
  }))
  const worth = characters.length || scenes.length || products.length
    || segments.some((item) => String(item.script || "").trim() || String(item.story || "").trim())
  if (!worth) return null
  return { characters, scenes, products, segments }
}

function saveScript(id, draft, options) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const commit = !!(options && options.commit)
  const previous = packScript(dir, readDraft(dir))
  const incoming = packScript(dir, draft)
  const saved = commit ? incoming : mergeScript(previous, incoming)
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(saved, null, 2))
  if (commit && !sameScript(previous, incoming)) {
    const summary = (options && options.title) || listSummary(previous, incoming)
    if (summary) {
      const entries = readHistory(dir)
      entries.unshift({
        id: `save-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        title: clockTitle(summary),
        script: incoming,
      })
      writeHistory(dir, entries)
    }
  }
  return loadScript(id)
}

function restoreScript(id, which) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次分析")
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  let incoming = null
  let label = ""
  if (which === "analysis") {
    const transcriptPath = path.join(dir, "transcript.json")
    if (fs.existsSync(transcriptPath)) {
      try { record.transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8")) } catch { record.transcript = null }
    }
    const spoken = applyStories(withFrames(
      spokenLines(record.transcript, record.boundaries, record.probe && record.probe.duration),
      record.frames,
    ), record.stories)
    const lines = spoken.length ? spoken : applyStories(record.lines || [], record.stories)
    incoming = analysisFrom(dir, record, lines)
    if (!incoming) throw new Error("这次没有可还原的分析。")
    label = "从分析界面还原"
  } else {
    const entry = readHistory(dir).find((item) => item.id === which)
    if (!entry) throw new Error("找不到这次保存。")
    incoming = entry.script
    const when = String(entry.title || "").split(" · ")[0] || "那一次"
    label = `回到 ${when} 的保存`
  }
  return saveScript(id, incoming, { commit: true, title: label })
}

module.exports = { loadScript, createBlankJob, saveScript, seedAnalysisScript, restoreScript }
