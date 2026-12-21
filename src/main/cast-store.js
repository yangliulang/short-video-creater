const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { frameUrl } = require("./files")
const { allowSource } = require("./protocol")

const MAX_ROLES = 30
const MAX_PREVIEWS = 12

function castRoot() {
  return path.join(app.getPath("userData"), "cast")
}

function castFile() {
  return path.join(castRoot(), "cast.json")
}

function imageDir() {
  return path.join(castRoot(), "images")
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function readCast() {
  try {
    const data = JSON.parse(fs.readFileSync(castFile(), "utf8"))
    const roles = Array.isArray(data.roles) ? data.roles : []
    return { roles: roles.map(cleanRole).filter(Boolean) }
  } catch {
    return { roles: [] }
  }
}

function writeCast(data) {
  fs.mkdirSync(castRoot(), { recursive: true })
  const roles = (Array.isArray(data.roles) ? data.roles : []).map(cleanRole).filter(Boolean).slice(0, MAX_ROLES)
  fs.writeFileSync(castFile(), JSON.stringify({ roles }, null, 2))
  return { roles }
}

function validAssetId(id) {
  return /^asset-[a-z0-9-]+$/i.test(id)
}

function cleanPreview(preview) {
  const file = path.basename(String(preview && preview.file || ""))
  if (!file || file !== String(preview.file || "")) return null
  return { id: String(preview.id || uid("shot")), file }
}

function cleanPreviews(role) {
  const incoming = []
  if (Array.isArray(role.previews)) incoming.push(...role.previews)
  if (role.preview) incoming.push(role.preview)
  if (Array.isArray(role.shots)) incoming.push(...role.shots)
  const seen = new Set()
  const previews = []
  for (const item of incoming) {
    const clean = cleanPreview(item)
    if (!clean || seen.has(clean.file)) continue
    seen.add(clean.file)
    previews.push(clean)
    if (previews.length >= MAX_PREVIEWS) break
  }
  return previews
}

function cleanLookFile(file) {
  const name = path.basename(String(file || ""))
  if (!name || name !== String(file || "")) return ""
  return name
}

function cleanLooks(role) {
  if (Array.isArray(role.looks) && role.looks.length) {
    const looks = []
    for (const item of role.looks) {
      if (!item || typeof item !== "object") continue
      const assetId = String(item.assetId || "").trim().slice(0, 80)
      const file = cleanLookFile(item.file)
      if (!assetId && !file) continue
      looks.push({
        id: String(item.id || uid("look")).slice(0, 48),
        assetId,
        file,
        shotId: String(item.shotId || item.id || uid("shot")).slice(0, 48),
      })
      if (looks.length >= MAX_PREVIEWS) break
    }
    if (looks.length) return looks
  }
  const previews = cleanPreviews(role)
  const assetId = String(role.assetId || "").trim().slice(0, 80)
  if (!assetId && !previews.length) return []
  if (!previews.length) return [{ id: uid("look"), assetId, file: "", shotId: "" }]
  return previews.map((preview, index) => ({
    id: preview.id,
    assetId: index === 0 ? assetId : "",
    file: preview.file,
    shotId: preview.id,
  })).slice(0, MAX_PREVIEWS)
}

function cleanRole(role) {
  if (!role || typeof role !== "object") return null
  const id = String(role.id || "").trim()
  if (!id) return null
  const voiceAssetId = String(role.voiceAssetId || "").trim().slice(0, 80)
  const looks = cleanLooks(role)
  const face = looks.find((look) => validAssetId(look.assetId))
  return {
    id,
    name: String(role.name || "").trim().slice(0, 40),
    assetId: face ? face.assetId : "",
    voiceAssetId: validAssetId(voiceAssetId) ? voiceAssetId : "",
    looks,
    previews: looks.filter((look) => look.file).map((look) => ({ id: look.shotId || look.id, file: look.file })),
  }
}

function presentPreview(preview) {
  if (!preview) return null
  const file = path.join(imageDir(), preview.file)
  if (!fs.existsSync(file)) return null
  allowSource(file)
  return { id: preview.id, url: frameUrl(file) }
}

function presentLook(look) {
  const preview = look.file ? presentPreview({ id: look.shotId || look.id, file: look.file }) : null
  return { id: look.id, assetId: look.assetId, preview }
}

function presentRole(role) {
  const looks = role.looks.map(presentLook)
  const previews = looks.map((look) => look.preview).filter(Boolean)
  return {
    id: role.id,
    name: role.name,
    assetId: role.assetId,
    voiceAssetId: role.voiceAssetId,
    looks,
    previews,
    preview: previews[0] || null,
  }
}

function presentCast() {
  const data = readCast()
  return { roles: data.roles.map(presentRole) }
}

function copyLookFile(roleId, source) {
  const allowed = new Set([".png", ".jpg", ".jpeg", ".webp"])
  const ext = path.extname(String(source || "")).toLowerCase()
  if (!allowed.has(ext) || !fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error("只能放入图片。")
  }
  if (fs.statSync(source).size > 15 * 1024 * 1024) throw new Error("有一张图超过 15MB。换一张小一点的。")
  fs.mkdirSync(imageDir(), { recursive: true })
  const shotId = uid("shot")
  const file = `${roleId}-${shotId}${ext}`
  fs.copyFileSync(source, path.join(imageDir(), file))
  return { shotId, file }
}

function planLooks(inputLooks, previousLooks) {
  if (!Array.isArray(inputLooks)) return null
  const previousById = new Map(previousLooks.map((look) => [look.id, look]))
  const planned = []
  for (const raw of inputLooks.slice(0, MAX_PREVIEWS)) {
    const id = String(raw && raw.id || "").trim() || uid("look")
    const assetId = String(raw && raw.assetId || "").trim()
    const pending = String(raw && raw.pendingPath || "").trim()
    const prev = previousById.get(id)
    const file = prev ? prev.file : ""
    if (!assetId && !pending && !file) continue
    if (!validAssetId(assetId)) throw new Error("出镜素材 ID 要以 asset- 开头。从方舟复制过来再贴。")
    if (!pending && !file) throw new Error("这一组还缺对应的照片。")
    planned.push({ id, assetId, pending, prev })
  }
  if (!planned.length) throw new Error("先加一组出镜：贴上素材 ID，再放上对应的照片。")
  const seen = new Set()
  for (const look of planned) {
    const key = look.assetId.toLowerCase()
    if (seen.has(key)) throw new Error("同一条出镜素材不要贴两次。")
    seen.add(key)
  }
  return planned
}

function applyLooks(roleId, inputLooks, previousLooks) {
  const planned = planLooks(inputLooks, previousLooks)
  if (!planned) return previousLooks
  const next = []
  const kept = new Set()
  for (const look of planned) {
    let file = look.prev ? look.prev.file : ""
    let shotId = look.prev ? look.prev.shotId : ""
    if (look.pending) {
      const copied = copyLookFile(roleId, look.pending)
      file = copied.file
      shotId = copied.shotId
    }
    next.push({ id: look.id, assetId: look.assetId, file, shotId })
    kept.add(file)
  }
  for (const prev of previousLooks) {
    if (prev.file && !kept.has(prev.file)) unlinkPreview({ file: prev.file })
  }
  return next
}

function saveRole(input) {
  const data = readCast()
  const id = String(input && input.id || "").trim() || uid("role")
  const current = data.roles.find((role) => role.id === id)
  if (!current && data.roles.length >= MAX_ROLES) throw new Error("最多固定 30 个角色。")
  const name = String(input && input.name || "").trim()
  if (!name) throw new Error("先写上这个角色的名称。")
  const rawVoice = String(input && input.voiceAssetId || "").trim()
  if (rawVoice && !validAssetId(rawVoice)) throw new Error("声音素材 ID 要以 asset- 开头。从方舟复制过来再贴。")
  const previousLooks = current ? current.looks : []
  const planned = planLooks(input && input.looks, previousLooks) || previousLooks.map((look) => ({
    id: look.id,
    assetId: look.assetId,
  }))
  const faceIds = planned.map((look) => String(look.assetId || "").trim()).filter(Boolean)
  const voiceAssetId = validAssetId(rawVoice) ? rawVoice : ""
  if (voiceAssetId && faceIds.some((assetId) => assetId.toLowerCase() === voiceAssetId.toLowerCase())) {
    throw new Error("声音要贴声音那条素材 ID，不要和出镜照片用同一条。")
  }
  const usedFaces = new Set(faceIds.map((assetId) => assetId.toLowerCase()))
  if (data.roles.some((role) => role.id !== id && role.looks.some((look) => usedFaces.has(String(look.assetId || "").toLowerCase())))) {
    throw new Error("这个素材 ID 已经有一个角色了。")
  }
  const looks = applyLooks(id, input && input.looks, previousLooks)
  const next = cleanRole({
    id,
    name,
    voiceAssetId,
    looks,
  })
  const roles = current
    ? data.roles.map((role) => role.id === id ? next : role)
    : [next, ...data.roles]
  writeCast({ roles })
  return presentCast().roles.find((role) => role.id === id)
}

function unlinkPreview(preview) {
  if (!preview) return
  const file = path.join(imageDir(), preview.file)
  if (fs.existsSync(file)) fs.unlinkSync(file)
}

function deleteRole(id) {
  const data = readCast()
  const role = data.roles.find((item) => item.id === id)
  if (role) role.looks.forEach((look) => unlinkPreview({ file: look.file }))
  writeCast({ roles: data.roles.filter((item) => item.id !== id) })
  return presentCast()
}

function removePreview(roleId, shotId) {
  const data = readCast()
  const role = data.roles.find((item) => item.id === roleId)
  if (!role) throw new Error("找不到这个角色。")
  const look = role.looks.find((item) => item.shotId === shotId || item.id === shotId)
  if (!look) throw new Error("找不到这张图。")
  unlinkPreview({ file: look.file })
  role.looks = role.looks.filter((item) => item !== look)
  writeCast(data)
  return presentCast().roles.find((item) => item.id === roleId)
}

function addPreviews(roleId, sources) {
  const data = readCast()
  const role = data.roles.find((item) => item.id === roleId)
  if (!role) throw new Error("先把名称和素材 ID 保存下来。")
  if (role.looks.length >= MAX_PREVIEWS) throw new Error("一个角色最多放 12 组出镜。")
  const list = (Array.isArray(sources) ? sources : [sources]).filter(Boolean)
  if (!list.length) throw new Error("先选图片。")
  let added = 0
  let failed = ""
  for (const source of list) {
    if (role.looks.length >= MAX_PREVIEWS) break
    try {
      const copied = copyLookFile(roleId, source)
      role.looks.push({ id: uid("look"), assetId: "", file: copied.file, shotId: copied.shotId })
      added += 1
    } catch (error) {
      if (!failed) failed = error.message
    }
  }
  if (!added) throw new Error(failed || "只能放入图片。")
  writeCast(data)
  const presented = presentCast().roles.find((item) => item.id === roleId)
  presented.added = added
  presented.capped = role.looks.length >= MAX_PREVIEWS && added < list.length
  return presented
}

module.exports = {
  presentCast,
  saveRole,
  deleteRole,
  removePreview,
  addPreviews,
}
