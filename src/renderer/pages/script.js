const params = new URLSearchParams(location.search)
const jobId = params.get("job") || ""
const startMode = params.get("mode") || ""
const continueId = params.get("continue") || ""
const editId = params.get("edit") || ""
let filmContinue = null
const titleNode = document.querySelector("#title")
const summaryNode = document.querySelector("#summary")
const saveState = document.querySelector("#save-state")
const charactersNode = document.querySelector("#characters")
const scenesNode = document.querySelector("#scenes")
const productsNode = document.querySelector("#products")
const productSection = document.querySelector("#product-section")
const segmentsNode = document.querySelector("#segments")
const emptyNode = document.querySelector("#empty")
const frameOverlay = document.querySelector("#frame-overlay")
const frameImage = document.querySelector("#frame-original")

let draft = null
let saveTimer = 0
let enteringSegmentId = ""
let revealEmpty = false
let saveChain = Promise.resolve()
let restorePanel = null

function clock(seconds) {
  const value = Number(seconds) || 0
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function spanText(segment) {
  return segment.end == null ? clock(segment.start) : `${clock(segment.start)} – ${clock(segment.end)}`
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function fieldTitle(text, tip) {
  const row = document.createElement("span")
  row.className = "field-title"
  row.append(document.createTextNode(text))
  if (!tip) return row
  const button = document.createElement("button")
  button.type = "button"
  button.className = "page-tip"
  button.dataset.icon = "help"
  button.setAttribute("aria-label", "说明")
  button.setAttribute("aria-expanded", "false")
  const note = document.createElement("span")
  note.className = "page-tip-text"
  note.textContent = tip
  button.append(note)
  mountIcons(button)
  row.append(button)
  return row
}

function names(list) {
  return list.map((item) => item.name.trim()).filter(Boolean)
}

function sceneCopy(segment) {
  const story = String(segment.story || "").trim()
  const visual = String(segment.visual || "").trim()
  if (story && visual && story !== visual) return `${story}\n${visual}`
  return story || visual
}

function collapseScene(segment) {
  const text = sceneCopy(segment)
  segment.story = text
  segment.visual = ""
  return text
}

function mentionLabel(kind, item, index, used) {
  const fallback = kind === "product" ? `产品素材${index + 1}` : kind === "person" ? `人物${index + 1}` : `场景${index + 1}`
  const base = String(item.name || "").trim() || fallback
  let label = base
  let count = 2
  while (used.has(label)) label = `${base}${count++}`
  used.add(label)
  return label
}

let castRoles = []
let filmRoleId = ""
let filmRoleBase = ""

function rememberCast(cast) {
  castRoles = (cast && Array.isArray(cast.roles) ? cast.roles : [])
    .filter((role) => role && role.id && String(role.name || "").trim() && /^asset-[a-z0-9-]+$/i.test(String(role.assetId || "").trim()))
    .map((role) => ({
      id: role.id,
      name: String(role.name).trim(),
      looks: (Array.isArray(role.looks) ? role.looks : [])
        .filter((look) => look && /^asset-[a-z0-9-]+$/i.test(String(look.assetId || "").trim()))
        .map((look) => ({
          assetId: String(look.assetId).trim(),
          preview: look.preview && look.preview.url ? { url: look.preview.url } : null,
        })),
      assetId: String(role.assetId || (role.looks && role.looks[0] && role.looks[0].assetId) || "").trim(),
      preview: (Array.isArray(role.looks) && role.looks.find((look) => look && look.preview && look.preview.url) || {}).preview
        || (Array.isArray(role.previews) && role.previews.find((item) => item && item.url))
        || (role.preview && role.preview.url ? { url: role.preview.url } : null),
      voiceAssetId: /^asset-[a-z0-9-]+$/i.test(String(role.voiceAssetId || "").trim()) ? String(role.voiceAssetId).trim() : "",
    }))
}

function refreshCastRoles() {
  return window.pianxi.listCast().then(rememberCast).catch(() => {})
}

function cnOrdinal(index) {
  const marks = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"]
  return marks[index] || String(index + 1)
}

function roleFaces(role) {
  if (Array.isArray(role.looks) && role.looks.length) return role.looks
  if (role.assetId) return [{ assetId: role.assetId, preview: role.preview || null }]
  return []
}

function mentionCatalog() {
  const used = new Set()
  const items = []
  castRoles.forEach((role, index) => {
    const label = mentionLabel("role", role, index, used)
    items.push({
      kind: "role",
      id: role.id,
      assetId: role.assetId,
      label,
      name: role.name,
      voiceAssetId: role.voiceAssetId,
      note: role.voiceAssetId
        ? "不指定某一张时，肖像和声音一起带上"
        : (roleFaces(role).length > 1 ? "不指定某一张时，几组肖像都会出镜" : "不指定某一张时，按这一张出镜"),
      image: role.preview,
      looks: role.looks,
    })
    roleFaces(role).filter((look) => look && look.assetId).forEach((look, place) => {
      const ordinal = cnOrdinal(place)
      items.push({
        kind: "look",
        id: `${role.id}:look:${place}`,
        roleId: role.id,
        assetId: look.assetId,
        lookIndex: place,
        nest: true,
        label: mentionLabel("look", { name: `${label}的图像${ordinal}` }, place, used),
        menuLabel: `图像${ordinal}`,
        name: role.name,
        note: "固定这一张",
        image: look.preview || null,
      })
    })
    if (role.voiceAssetId) {
      items.push({
        kind: "voice",
        id: `${role.id}:voice`,
        roleId: role.id,
        voiceAssetId: role.voiceAssetId,
        pinned: true,
        nest: true,
        label: mentionLabel("voice", { name: `${label}的音频一` }, index, used),
        menuLabel: "音频一",
        name: role.name,
        note: "固定这一段声音",
      })
    }
  })
  draft.characters.forEach((item, index) => {
    const shots = ensureGallery(item)
    if (!String(item.name || "").trim() && !String(item.note || "").trim() && !shots.length) return
    const label = mentionLabel("person", item, index, used)
    items.push({
      kind: "person",
      id: item.id,
      label,
      note: String(item.note || "").trim() || (shots.length > 1 ? `${shots.length} 张人物图，可以单独 @ 每一张` : ""),
      image: shots[0] || item.image || null,
      images: shots,
    })
    if (shots.length < 2) return
    shots.forEach((image, place) => {
      const ordinal = cnOrdinal(place)
      items.push({
        kind: "personshot",
        id: `${item.id}:shot:${place}`,
        personId: item.id,
        shotIndex: place,
        shotTotal: shots.length,
        nest: true,
        label: mentionLabel("personshot", { name: `${label}的图${ordinal}` }, place, used),
        menuLabel: `图${ordinal}`,
        name: label,
        note: "人物参考图",
        image,
      })
    })
  })
  draft.scenes.forEach((item, index) => {
    const shots = ensureGallery(item)
    if (!String(item.name || "").trim() && !String(item.note || "").trim() && !shots.length) return
    const label = mentionLabel("place", item, index, used)
    items.push({
      kind: "place",
      id: item.id,
      label,
      note: String(item.note || "").trim() || (shots.length > 1 ? `${shots.length} 张场景图，可以单独 @ 每一张` : "场景参考图，是拍摄地点，不是商品"),
      image: shots[0] || null,
      images: shots,
    })
    if (shots.length < 2) return
    shots.forEach((image, place) => {
      const ordinal = cnOrdinal(place)
      items.push({
        kind: "placeshot",
        id: `${item.id}:shot:${place}`,
        placeId: item.id,
        shotIndex: place,
        shotTotal: shots.length,
        nest: true,
        label: mentionLabel("placeshot", { name: `${label}的图${ordinal}` }, place, used),
        menuLabel: `图${ordinal}`,
        name: label,
        note: "场景参考图，是拍摄地点，不是商品",
        image,
      })
    })
  })
  draft.products.forEach((item, index) => {
    const shots = ensureGallery(item)
    if (!String(item.name || "").trim() && !String(item.note || "").trim() && !shots.length) return
    const label = mentionLabel("product", item, index, used)
    items.push({
      kind: "product",
      id: item.id,
      label,
      note: String(item.note || "").trim() || (shots.length > 1 ? `${shots.length} 张，可以单独 @ 每一张` : ""),
      image: shots[0] || null,
      images: shots,
    })
    if (shots.length < 2) return
    shots.forEach((image, place) => {
      const ordinal = cnOrdinal(place)
      items.push({
        kind: "shot",
        id: `${item.id}:shot:${place}`,
        productId: item.id,
        shotIndex: place,
        shotTotal: shots.length,
        nest: true,
        label: mentionLabel("shot", { name: `${label}的图${ordinal}` }, place, used),
        menuLabel: `图${ordinal}`,
        name: label,
        note: `属于${label}`,
        image,
      })
    })
  })
  return items
}

function voiceAliases() {
  const used = new Set(mentionCatalog().map((item) => item.label))
  const items = []
  castRoles.forEach((role, index) => {
    if (!role.voiceAssetId) return
    items.push({
      kind: "voice",
      id: role.id,
      voiceAssetId: role.voiceAssetId,
      label: mentionLabel("voice", { name: `${role.name}的声音` }, index, used),
      name: role.name,
      note: "这份声音会在 @ 这个角色时一起带上",
    })
  })
  return items
}

function pinAliases() {
  const faces = []
  const voices = []
  castRoles.forEach((role) => {
    roleFaces(role).filter((look) => look && look.assetId).forEach((look, index) => faces.push({ role, look, index }))
    if (role.voiceAssetId) voices.push(role)
  })
  const items = []
  const oneFaceRole = new Set(faces.map((item) => item.role.id)).size === 1
  if (oneFaceRole) {
    faces.forEach(({ role, look, index }) => {
      ;[`图像${cnOrdinal(index)}`, `图像${index + 1}`].forEach((label) => {
        items.push({
          kind: "look",
          id: `${role.id}:look:${index}`,
          roleId: role.id,
          assetId: look.assetId,
          lookIndex: index,
          label,
          name: role.name,
          note: `固定${role.name}的这一张`,
          image: look.preview || null,
          alias: true,
        })
      })
    })
  }
  if (voices.length === 1) {
    const role = voices[0]
    ;["音频一", "音频1"].forEach((label) => {
      items.push({
        kind: "voice",
        id: `${role.id}:voice`,
        roleId: role.id,
        voiceAssetId: role.voiceAssetId,
        pinned: true,
        label,
        name: role.name,
        note: "固定这一段声音",
        alias: true,
      })
    })
  }
  return items
}

function mentionSources() {
  return [...mentionCatalog(), ...voiceAliases(), ...pinAliases()]
}

function findMentions(text) {
  const items = mentionSources().slice().sort((a, b) => b.label.length - a.label.length)
  const found = []
  let index = 0
  while (index < text.length) {
    if (text[index] !== "@") {
      index += 1
      continue
    }
    const hit = items.find((item) => text.startsWith(item.label, index + 1))
    if (!hit) {
      index += 1
      continue
    }
    found.push(hit)
    index += hit.label.length + 1
  }
  return found
}

function brief(segment) {
  const people = names(draft.characters)
  const places = names(draft.scenes)
  const goods = names(draft.products)
  const speech = segment.script.trim() || "（这一段还没有话术）"
  const castLines = [
    `人物：${people.length ? people.join("、") : "整段还没有指定人物"}`,
    `场景：${places.length ? places.join("、") : "整段还没有指定场景"}`,
    `产品素材：${goods.length ? goods.join("、") : (draft.products.length ? `${draft.products.length} 个` : "整段还没有产品素材")}`,
  ]
  const picture = sceneCopy(segment).trim()
  const lines = [
    `口播：${speech}`,
    `画面与故事：${picture || "（这一段还没有画面和故事）"}`,
  ]
  const seen = new Set()
  for (const item of findMentions(picture)) {
    const key = `${item.kind}:${item.id}`
    if (seen.has(key)) continue
    seen.add(key)
    const kind = item.kind === "voice" ? "固定声音" : item.kind === "look" ? "固定图像" : item.kind === "asset" ? "出镜照片" : item.kind === "role" ? "固定角色" : (item.kind === "person" || item.kind === "personshot") ? "人物" : (item.kind === "place" || item.kind === "placeshot") ? "场景" : "产品素材"
    const detail = item.note || (item.image ? "用已放入的参考图" : "还没有补充说明")
    lines.push(`@${item.label}：${kind}，${detail}`)
  }
  lines.push(...castLines)
  return lines.join("\n")
}

function samePerson(a, b) {
  if (!a || !b) return false
  if (a.roleId && (a.roleId === b.roleId || a.roleId === b.id || `${a.roleId}:voice` === b.id)) return true
  if (b.roleId && (b.roleId === a.roleId || b.roleId === a.id || `${b.roleId}:voice` === a.id)) return true
  return !!(a.name && b.name && a.name === b.name)
}

function storyMentions() {
  const seen = new Set()
  const found = []
  for (const segment of draft.segments || []) {
    for (const item of findMentions(sceneCopy(segment))) {
      const key = `${item.kind}:${item.id}`
      if (seen.has(key)) continue
      seen.add(key)
      found.push(item)
    }
  }
  return found
}

function orderLine() {
  const mentions = storyMentions()
  const roles = mentions.filter((item) => item.kind === "role")
  const looks = mentions.filter((item) => item.kind === "look")
  const voices = mentions.filter((item) => item.kind === "voice")
  const rest = mentions.filter((item) => item.kind !== "role" && item.kind !== "look" && item.kind !== "voice")
  const parts = []
  const usedVoices = new Set()
  for (const role of roles) {
    const pinned = looks.some((item) => samePerson(item, role)) || voices.some((item) => samePerson(item, role))
    parts.push(pinned || !role.voiceAssetId
      ? `出镜的人是 @${role.label}。`
      : `出镜的人是 @${role.label}。说话就用这个人自己的声线，不要念录音里的原话。`)
  }
  for (const look of looks) {
    const voice = voices.find((item) => samePerson(look, item))
    if (voice) {
      usedVoices.add(`${voice.kind}:${voice.id}`)
      parts.push(`@${look.label} 使用 @${voice.label} 的音色说话，整段不要换成别的声线。台词只按花括号里的字说，不要念录音里的原话。`)
    } else {
      parts.push(`出镜固定用 @${look.label}。台词只按花括号里的字说。`)
    }
  }
  for (const voice of voices) {
    if (usedVoices.has(`${voice.kind}:${voice.id}`)) continue
    if (roles.some((role) => samePerson(voice, role) && !looks.some((look) => samePerson(look, role)))) continue
    parts.push(`说话用 @${voice.label} 的音色，整段不要换成别的声线，也不要念录音里的原话。`)
  }
  if (rest.length) parts.push(`这一段还要用上 ${rest.map((item) => `@${item.label}`).join("、")}。`)
  const clause = parts.join("")
  const silent = draft && Array.isArray(draft.segments) && draft.segments.length && draft.segments.every((item) => !segmentHasSpeech(item))
  if (silent) {
    const quiet = clause
      .replace(/使用 @[^\s。]+ 的音色说话，整段不要换成别的声线。/g, "")
      .replace(/说话用 @[^\s。]+ 的音色，整段不要换成别的声线，也不要念录音里的原话。/g, "")
      .replace(/说话就用这个人自己的声线，不要念录音里的原话。/g, "")
      .replace(/台词只按花括号里的字说，不要念录音里的原话。/g, "")
      .replace(/台词只按花括号里的字说。/g, "")
    return `按各段画面故事往下演。原片这一段没有人开口时，按画面里的动作和情绪来演，不要自己编出台词。${quiet}提示词里 @ 到的人物、场景和素材用在这一整段里。`
  }
  if (!clause) return "按各段顺序来讲，画面跟着对应的故事走。提示词里 @ 到的固定角色会连这个人的声音一起用上，人物、场景和素材也要用在这一整段里。"
  return `按各段顺序来讲，画面跟着对应的故事走。${clause}`
}

function filmRoleLabel(role) {
  if (!role) return ""
  const hit = mentionCatalog().find((item) => item.kind === "role" && item.id === role.id)
  return hit ? hit.label : String(role.name || "").trim()
}

function roleOpeningFor(role) {
  if (!role) return ""
  const label = filmRoleLabel(role)
  const count = role.looks ? role.looks.length : 1
  const face = count > 1
    ? `出镜的人是 @${label}。整篇由这个人出镜，按这几组已授权的肖像保持脸、发型和年龄。`
    : `出镜的人是 @${label}。整篇由这个人出镜，按方舟里已授权的这张脸保持脸、发型和年龄。`
  const silent = draft && Array.isArray(draft.segments) && draft.segments.length && draft.segments.every((item) => !segmentHasSpeech(item))
  if (!role.voiceAssetId || silent) return face
  return `${face}说话就用这个人自己的声线，不要念录音里的原话。`
}

function autoRoleOpenings() {
  const lines = []
  for (const role of castRoles) {
    const face = roleOpeningFor(role).replace(/说话就用这个人自己的声线，不要念录音里的原话。$/, "")
    lines.push({ role, text: face })
    if (role.voiceAssetId) lines.push({ role, text: `${face}说话就用这个人自己的声线，不要念录音里的原话。` })
  }
  return lines
}

function roleAskedIn(text, role) {
  const labels = mentionSources()
    .filter((item) => (item.kind === "role" || item.kind === "look" || item.kind === "voice")
      && (item.id === role.id || item.roleId === role.id || String(item.id || "").startsWith(`${role.id}:`)))
    .map((item) => item.label)
  if (role.name && !labels.includes(role.name)) labels.push(role.name)
  return labels.some((label) => String(text || "").includes(`@${label}`))
}

function withoutUnaskedRole(text) {
  let next = String(text || "")
  if (!draft) return next
  const openings = autoRoleOpenings().slice().sort((a, b) => b.text.length - a.text.length)
  for (const item of openings) {
    if (!next.includes(item.text)) continue
    const rest = next.split(item.text).join("")
    if (roleAskedIn(rest, item.role)) continue
    next = rest
  }
  return next.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").trim()
}

function personMentionItems(role) {
  const keep = role && role.id
  return mentionSources()
    .filter((item) => {
      if (item.kind === "person" || item.kind === "personshot") return true
      if (item.kind !== "role" && item.kind !== "look" && item.kind !== "voice") return false
      const owner = item.roleId || item.id
      return owner !== keep && !String(item.id || "").startsWith(`${keep}:`)
    })
    .sort((a, b) => b.label.length - a.label.length)
}

function replacePersonMentions(text, role) {
  const label = filmRoleLabel(role)
  if (!label) return String(text || "")
  const items = personMentionItems(role)
  const source = String(text || "")
  let out = ""
  let index = 0
  let brace = 0
  while (index < source.length) {
    const char = source[index]
    if (char === "{") brace += 1
    if (char === "}" && brace) brace -= 1
    if (char !== "@" || brace) {
      out += char
      index += 1
      continue
    }
    const hit = items.find((item) => source.startsWith(item.label, index + 1))
    if (!hit) {
      out += char
      index += 1
      continue
    }
    out += `@${label}`
    index += hit.label.length + 1
  }
  const mark = `@${label}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return out
    .replace(new RegExp(`(?:${mark}[、，,]\\s*)+${mark}`, "g"), `@${label}`)
    .replace(new RegExp(`(?:${mark}\\s+)+${mark}`, "g"), `@${label}`)
}

function stripRoleOpenings(text) {
  let next = String(text || "")
  const openings = autoRoleOpenings().slice().sort((a, b) => b.text.length - a.text.length)
  for (const item of openings) next = next.split(item.text).join("")
  return next.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").trim()
}

function applyFilmRole(text, roleId) {
  const role = castRoles.find((item) => item.id === roleId)
  let next = stripRoleOpenings(withoutUnaskedRole(text))
  if (!role) return next
  next = replacePersonMentions(next, role)
  const opening = roleOpeningFor(role)
  if (opening && !next.includes(opening)) next = `${opening}\n${next}`
  return next.replace(/\n{3,}/g, "\n\n").trim()
}

function promptForFilm(text) {
  const trimmed = String(text || "").trim()
  return filmRoleId ? applyFilmRole(trimmed, filmRoleId) : withoutUnaskedRole(trimmed)
}

function fillFilmPrompt(version) {
  const text = savedPrompt(version)
  if (filmRoleId) {
    filmRoleBase = text
    wholePromptField.value = applyFilmRole(text, filmRoleId)
    return
  }
  filmRoleBase = ""
  wholePromptField.value = text
}

function speechOnly(text) {
  return String(text || "")
    .replace(/@[^\s@，。！？、；：,.!?;:{}【】「」""''（）()]+/g, "")
    .replace(/[，,]{2,}/g, "，")
    .replace(/^[，,、\s]+|[，,、\s]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

function spokenText(text) {
  const clean = speechOnly(text)
  return clean === "（这一段还没有话术）" ? "" : clean
}

function segmentHasSpeech(segment) {
  return Boolean(spokenText(segment && segment.script))
}

function braceSpeech(text) {
  return [...String(text || "").matchAll(/台词[：:]\s*\{([^{}]*)\}/g)].map((item) => spokenText(item[1]))
}

function textHasSpeech(text) {
  const bodies = braceSpeech(text)
  return bodies.some(Boolean)
}

function segmentPromptBlock(segment, index) {
  const speech = spokenText(segment.script)
  const story = sceneCopy(segment).trim() || "（这一段还没有画面和故事）"
  return [
    `第 ${index + 1} 段 ${spanText(segment)}`,
    speech ? `台词：{${speech}}` : "台词：{}",
    `画面与故事：${story}`,
  ].join("\n")
}

function wholePrompt() {
  const blocks = draft.segments.map(segmentPromptBlock)
  const head = [
    "请按下面每一段的台词和对应的画面故事，生成一整段连续的视频。整段时长控制在 30 秒以内。",
    "不要在画面里写字幕，也不要出现任何文字。",
    "画面故事里写到的动作、情绪和语气要跟着做出来。人声要清楚。",
    orderLine(),
  ].filter(Boolean)
  return [...head, "", blocks.length ? blocks.join("\n\n") : "还没有口播段。"].join("\n")
}

function syncPromptFromDraft(text) {
  let next = String(text || "").trim()
  if (!next) return wholePrompt()
  next = next.replace(
    /按各段画面故事往下演，不要开口说话。/g,
    "按各段画面故事往下演。原片这一段没有人开口时，按画面里的动作和情绪来演，不要自己编出台词。",
  )
  next = next.replace(
    /画面故事里写到的(?:动作、)?情绪、语气和背景音乐要跟着做出来。人声要清楚，音乐不要盖过人声。/g,
    "画面故事里写到的动作、情绪和语气要跟着做出来。人声要清楚。",
  )
  next = next
    .replace(/[；;，,]\s*背景音乐没有听到[^。！？]*[。！？]?/g, "。")
    .replace(/背景音乐没有听到[^。！？]*[。！？]?/g, "")
    .replace(/没有听到背景音乐[^。！？]*[。！？]?/g, "")
    .replace(/不能确定是否有配乐[。！？]?/g, "")
    .replace(/背景音乐[:：]\s*(?:没有听清|没有背景音乐|没有听到)[^。！？]*[。！？]?/g, "")
    .replace(/。{2,}/g, "。")
  if (!next.includes("画面故事里写到的动作、情绪和语气要跟着做出来")) {
    next = next.replace(
      "不要在画面里写字幕，也不要出现任何文字。",
      "不要在画面里写字幕，也不要出现任何文字。\n画面故事里写到的动作、情绪和语气要跟着做出来。人声要清楚。",
    )
  }
  const blocks = (draft.segments || []).map(segmentPromptBlock)
  const at = next.search(/(?:^|\n)第 1 段 /)
  if (at >= 0 && blocks.length) return `${next.slice(0, at).trim()}\n\n${blocks.join("\n\n")}`
  return next
}

function savedPrompt(version) {
  const text = version && String(version.prompt || "").trim() ? version.prompt : wholePrompt()
  return withoutUnaskedRole(text)
}

function payload() {
  const cast = (list) => list.map((item) => ({
    id: item.id,
    name: item.name,
    note: item.note,
    gender: item.gender === "男" || item.gender === "女" ? item.gender : "",
    ratio: castRatio(item.ratio),
    tier: item.tier === "1K" || item.tier === "1.5K" || item.tier === "2K" ? item.tier : "2K",
    count: item.count === 2 || item.count === 3 || item.count === 4 ? item.count : 1,
    image: item.image ? item.image.path : "",
    images: (Array.isArray(item.images) ? item.images : []).map((image) => image && image.path).filter(Boolean),
  }))
  return {
    characters: cast(draft.characters),
    scenes: cast(draft.scenes),
    products: cast(draft.products),
    segments: draft.segments.map((segment, index) => ({
      id: segment.id || `seg-${index}-${Number(segment.start) || 0}`,
      start: segment.start,
      end: segment.end,
      script: segment.script,
      story: collapseScene(segment),
      visual: "",
      images: segment.images.map((image) => image.path),
    })),
  }
}

function setState(text) {
  saveState.textContent = text
}

function holdsRemoved(saved) {
  if (!draft || !saved) return false
  const missing = (key) => {
    const memory = new Set((draft[key] || []).map((item) => item.id))
    return (saved[key] || []).some((item) => item.id && !memory.has(item.id))
  }
  return ["characters", "scenes", "products", "segments"].some(missing)
}

async function persist(commit) {
  if (!draft) return null
  const current = payload()
  const job = draft.id
  if (commit) setState("正在记下…")
  const run = async () => {
    const saved = await window.pianxi.saveScript(job, current, !!commit)
    if (!draft || draft.id !== job) return saved
    if (saved && Array.isArray(saved.saves)) draft.saves = saved.saves
    if (saved) draft.hasAnalysis = !!saved.hasAnalysis
    if (commit || !holdsRemoved(saved)) setState("已记下")
    else setState("有改动")
    if (commit) showToast("已保存。")
    return saved
  }
  saveChain = saveChain.then(run, run)
  try {
    return await saveChain
  } catch (error) {
    const message = error.message || "没能记下"
    setState(message)
    if (commit) showToast(message)
    return null
  }
}

function queueSave() {
  setState("有改动")
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => persist(false), 400)
}

let frameGallery = []
let frameIndex = 0
let frameCaption = ""

function showFrame() {
  const image = frameGallery[frameIndex]
  if (!image) return
  const total = frameGallery.length
  const label = total > 1 ? `${frameCaption || "参考图"} · ${frameIndex + 1}/${total}` : (frameCaption || "参考图")
  frameImage.src = image.url
  frameImage.alt = label
  document.querySelector("#frame-caption").textContent = label
  const many = total > 1
  document.querySelector("#frame-prev").hidden = !many
  document.querySelector("#frame-next").hidden = !many
  frameOverlay.hidden = false
}

function openFrame(url, caption, images) {
  if (!url) return
  frameCaption = caption || ""
  frameGallery = (Array.isArray(images) ? images : []).filter((image) => image && image.url)
  frameIndex = frameGallery.findIndex((image) => image.url === url)
  if (frameIndex < 0) {
    frameGallery = [{ url }]
    frameIndex = 0
  }
  showFrame()
}

function stepFrame(delta) {
  if (frameGallery.length < 2) return
  frameIndex = (frameIndex + delta + frameGallery.length) % frameGallery.length
  showFrame()
}

function closeFrame() {
  frameOverlay.hidden = true
  frameGallery = []
  frameIndex = 0
  frameImage.removeAttribute("src")
}

function refreshBriefs() {
  for (const card of segmentsNode.querySelectorAll(".segment")) {
    const segment = draft.segments[Number(card.dataset.index)]
    const node = card.querySelector(".model-brief")
    if (segment && node) node.textContent = brief(segment)
  }
}

let mentionMenu = null
let mentionItems = []
let mentionIndex = 0
let mentionField = null
let mentionCurrent = null

function closeMentionMenu() {
  mentionField = null
  mentionItems = []
  mentionIndex = 0
  mentionCurrent = null
  if (mentionMenu) mentionMenu.hidden = true
}

function ensureMentionMenu() {
  if (mentionMenu) return mentionMenu
  mentionMenu = document.createElement("div")
  mentionMenu.className = "mention-menu"
  mentionMenu.hidden = true
  mentionMenu.addEventListener("mousedown", (event) => event.preventDefault())
  document.body.append(mentionMenu)
  document.addEventListener("mousedown", (event) => {
    if (!mentionMenu || mentionMenu.hidden) return
    if (event.target === mentionField || mentionMenu.contains(event.target)) return
    closeMentionMenu()
  })
  window.addEventListener("resize", () => {
    if (mentionField) placeMentionMenu(mentionField)
  })
  window.addEventListener("scroll", () => {
    if (mentionField) placeMentionMenu(mentionField)
  }, true)
  return mentionMenu
}

function caretPoint(textarea) {
  const style = getComputedStyle(textarea)
  const mirror = document.createElement("div")
  mirror.style.cssText = "position:absolute;visibility:hidden;white-space:pre-wrap;word-wrap:break-word;overflow:hidden;"
  for (const name of ["boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontStyle", "fontWeight", "fontSize", "fontFamily", "lineHeight", "letterSpacing", "textAlign"]) {
    mirror.style[name] = style[name]
  }
  mirror.style.width = `${textarea.clientWidth}px`
  mirror.textContent = textarea.value.slice(0, textarea.selectionStart)
  const marker = document.createElement("span")
  marker.textContent = "\u200b"
  mirror.append(marker)
  document.body.append(mirror)
  const box = textarea.getBoundingClientRect()
  const top = box.top + marker.offsetTop - textarea.scrollTop + (parseFloat(style.borderTopWidth) || 0)
  const left = box.left + marker.offsetLeft - textarea.scrollLeft + (parseFloat(style.borderLeftWidth) || 0)
  const line = marker.offsetHeight || parseFloat(style.lineHeight) || 22
  mirror.remove()
  return { top, left, line }
}

function placeMentionMenu(textarea) {
  const menu = ensureMentionMenu()
  const point = caretPoint(textarea)
  const gap = 6
  let top = point.top + point.line + gap
  let left = point.left
  const height = menu.offsetHeight
  const width = menu.offsetWidth
  if (top + height > window.innerHeight - 12) top = Math.max(12, point.top - height - gap)
  if (left + width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - width - 12)
  menu.style.top = `${Math.round(top)}px`
  menu.style.left = `${Math.round(left)}px`
}

function listEmpty(icon, message) {
  const box = document.createElement("div")
  box.className = "list-empty"
  const mark = document.createElement("span")
  mark.className = "list-empty-mark"
  mark.dataset.icon = icon
  const text = document.createElement("p")
  text.textContent = message
  box.append(mark, text)
  if (typeof mountIcons === "function") mountIcons(box)
  return box
}

function mentionBreak(char) {
  return /[\s，。！？、；：,.!?;:（）()【】「」《》<>]/.test(char)
}

function mentionToken(textarea) {
  const value = textarea.value
  const caret = textarea.selectionStart
  if (caret == null || caret < 0) return null
  let start = -1
  const from = value[caret] === "@" ? caret : caret - 1
  for (let i = from; i >= 0; i -= 1) {
    if (value[i] === "@") {
      start = i
      break
    }
    if (mentionBreak(value[i])) return null
  }
  if (start < 0) return null
  let end = start + 1
  while (end < value.length && !mentionBreak(value[end])) end += 1
  if (caret < start || caret > end) return null
  return { start, end, label: value.slice(start + 1, end) }
}

function mentionQueryOpen(textarea) {
  return !!(mentionMenu && !mentionMenu.hidden && mentionField === textarea)
}

function catalogMention(label) {
  if (!label) return null
  const catalog = mentionCatalog()
  const direct = catalog.filter((item) => item.label === label)
  if (direct.length) return direct.sort((a, b) => b.label.length - a.label.length)[0]
  const named = mentionSources().filter((item) => item.label === label)
  if (!named.length) return null
  const hit = named.sort((a, b) => b.label.length - a.label.length)[0]
  return catalog.find((item) => item.kind === hit.kind && item.id === hit.id) || null
}

function mentionFamily(hit) {
  const catalog = mentionCatalog()
  const roleId = hit.kind === "role" ? hit.id : hit.roleId
  if (roleId) return catalog.filter((item) => item.id === roleId || item.roleId === roleId)
  const productId = hit.kind === "product" ? hit.id : hit.productId
  if (productId) return catalog.filter((item) => item.id === productId || item.productId === productId)
  const placeId = hit.kind === "place" ? hit.id : hit.placeId
  if (placeId) return catalog.filter((item) => item.id === placeId || item.placeId === placeId)
  return catalog.filter((item) => item.kind === hit.kind)
}

function paintMentionMenu() {
  const menu = ensureMentionMenu()
  menu.replaceChildren()
  if (!mentionItems.length) {
    menu.append(listEmpty("search", mentionCatalog().length
      ? "没有符合的人物、场景、素材或固定角色。"
      : "还没有可以引用的人物、场景、素材或固定角色。"))
    menu.hidden = false
    return
  }
  let lastKind = ""
  mentionItems.forEach((item, index) => {
    if (!item.nest && item.kind !== lastKind) {
      const group = document.createElement("p")
      group.className = "mention-group"
      group.textContent = item.kind === "voice" ? "声音" : item.kind === "look" ? "图像" : item.kind === "asset" ? "出镜照片" : item.kind === "role" ? "固定角色" : (item.kind === "person" || item.kind === "personshot") ? "人物" : (item.kind === "place" || item.kind === "placeshot") ? "场景" : "产品素材"
      menu.append(group)
      lastKind = item.kind
    }
    const button = document.createElement("button")
    button.type = "button"
    button.className = index === mentionIndex ? "mention-option is-active" : "mention-option"
    if (mentionCurrent && item.kind === mentionCurrent.kind && item.id === mentionCurrent.id) button.classList.add("is-current")
    if (item.nest) button.classList.add("is-pin")
    if (item.image) {
      const img = document.createElement("img")
      img.src = item.image.url
      img.alt = ""
      button.append(img)
    } else {
      const mark = document.createElement("span")
      mark.className = "mention-mark"
      mark.dataset.icon = item.kind === "voice" ? "mic" : (item.kind === "place" || item.kind === "placeshot") ? "pin" : (item.kind === "product" || item.kind === "shot") ? "package" : "user"
      mountIcons(mark)
      button.append(mark)
    }
    const text = document.createElement("span")
    text.className = "mention-copy"
    const name = document.createElement("strong")
    name.textContent = item.menuLabel || item.label
    text.append(name)
    if (item.note) {
      const note = document.createElement("small")
      note.textContent = item.note
      text.append(note)
    }
    button.append(text)
    button.addEventListener("click", () => chooseMention(item))
    menu.append(button)
  })
  menu.hidden = false
  const active = menu.querySelector(".is-active")
  if (active) active.scrollIntoView({ block: "nearest" })
}

function syncMentionMenu(textarea, picking) {
  const token = mentionToken(textarea)
  if (!token) {
    closeMentionMenu()
    return
  }
  const previous = mentionItems[mentionIndex]
  mentionField = textarea
  const exact = catalogMention(token.label)
  if (picking && exact) {
    mentionItems = mentionFamily(exact)
    mentionCurrent = { kind: exact.kind, id: exact.id }
    const index = mentionItems.findIndex((item) => item.kind === exact.kind && item.id === exact.id)
    mentionIndex = index >= 0 ? index : 0
  } else {
    mentionCurrent = null
    const catalog = mentionCatalog()
    const q = token.label.toLowerCase()
    const matches = (item) => !q || item.label.toLowerCase().includes(q) || String(item.menuLabel || "").toLowerCase().includes(q) || String(item.note || "").toLowerCase().includes(q)
    const roles = new Set(catalog.filter((item) => item.kind === "role" && matches(item)).map((item) => item.id))
    const products = new Set(catalog.filter((item) => item.kind === "product" && matches(item)).map((item) => item.id))
    const places = new Set(catalog.filter((item) => item.kind === "place" && matches(item)).map((item) => item.id))
    mentionItems = catalog.filter((item) => matches(item) || (item.nest && (roles.has(item.roleId) || products.has(item.productId) || places.has(item.placeId))))
    const next = mentionItems.findIndex((item) => previous && item.kind === previous.kind && item.id === previous.id)
    mentionIndex = next >= 0 ? next : 0
  }
  paintMentionMenu()
  placeMentionMenu(textarea)
}

function chooseMention(item) {
  const textarea = mentionField
  if (!textarea) return
  const token = mentionToken(textarea)
  if (!token) return
  const insert = `@${item.label} `
  let after = token.end
  if (textarea.value[after] === " ") after += 1
  textarea.value = textarea.value.slice(0, token.start) + insert + textarea.value.slice(after)
  const pos = token.start + insert.length
  textarea.focus()
  textarea.setSelectionRange(pos, pos)
  textarea.dispatchEvent(new Event("input", { bubbles: true }))
}

function bindMentionField(textarea) {
  textarea.addEventListener("focus", () => {
    if (mentionField !== textarea) closeMentionMenu()
  })
  textarea.addEventListener("input", (event) => {
    const token = mentionToken(textarea)
    const typedAt = typeof event.data === "string" && event.data.startsWith("@")
    if (!token || (!mentionQueryOpen(textarea) && !typedAt)) {
      closeMentionMenu()
      return
    }
    syncMentionMenu(textarea, false)
  })
  textarea.addEventListener("click", () => {
    const token = mentionToken(textarea)
    const exact = token && token.label ? catalogMention(token.label) : null
    if (!exact) {
      if (!token && mentionQueryOpen(textarea)) closeMentionMenu()
      return
    }
    syncMentionMenu(textarea, true)
  })
  textarea.addEventListener("keyup", (event) => {
    if (["ArrowUp", "ArrowDown", "Enter", "Escape", "Tab"].includes(event.key)) return
    if (!mentionQueryOpen(textarea) && event.key !== "@") return
    syncMentionMenu(textarea, false)
  })
  textarea.addEventListener("scroll", () => {
    if (mentionField === textarea) placeMentionMenu(textarea)
  })
  textarea.addEventListener("keydown", (event) => {
    if (event.isComposing || !mentionField || mentionMenu.hidden) return
    if (event.key === "ArrowDown" && mentionItems.length) {
      event.preventDefault()
      mentionIndex = (mentionIndex + 1) % mentionItems.length
      paintMentionMenu()
      placeMentionMenu(textarea)
    } else if (event.key === "ArrowUp" && mentionItems.length) {
      event.preventDefault()
      mentionIndex = (mentionIndex - 1 + mentionItems.length) % mentionItems.length
      paintMentionMenu()
      placeMentionMenu(textarea)
    } else if ((event.key === "Enter" || event.key === "Tab") && mentionItems.length) {
      event.preventDefault()
      chooseMention(mentionItems[mentionIndex])
    } else if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      closeMentionMenu()
    }
  })
  textarea.addEventListener("blur", () => {
    setTimeout(() => {
      if (document.activeElement !== textarea) closeMentionMenu()
    }, 0)
  })
}

function renderSegment(segment, index) {
  const card = document.createElement("article")
  card.className = "segment"
  card.dataset.index = String(index)
  card.dataset.id = segment.id || ""
  const time = document.createElement("button")
  time.type = "button"
  time.className = "segment-time"
  time.setAttribute("aria-expanded", segment.folded ? "false" : "true")
  const order = document.createElement("span")
  order.className = "segment-order"
  order.textContent = `第 ${index + 1} 段`
  const chevron = document.createElement("span")
  chevron.className = "fold-chevron"
  chevron.dataset.icon = "chevron"
  order.append(chevron)
  const range = document.createElement("strong")
  range.textContent = spanText(segment)
  range.hidden = segment.end == null
  time.append(order, range)
  mountIcons(time)
  if (segment.folded) card.classList.add("is-folded")
  const preview = document.createElement("p")
  preview.className = "segment-script-preview"
  const scriptText = String(segment.script || "").trim()
  preview.textContent = scriptText || "还没有话术"
  if (!scriptText) preview.classList.add("is-empty")
  function setFolded(folded) {
    segment.folded = folded
    card.classList.toggle("is-folded", folded)
    time.setAttribute("aria-expanded", folded ? "false" : "true")
  }
  time.addEventListener("click", () => setFolded(!segment.folded))
  preview.addEventListener("click", () => setFolded(false))
    const remove = document.createElement("button")
    remove.type = "button"
  remove.className = "ghost segment-remove"
    remove.dataset.icon = "trash"
    remove.textContent = "删除这段"
    mountIcons(remove)
  const idea = document.createElement("button")
  idea.type = "button"
  idea.className = "ghost segment-idea"
  idea.dataset.icon = "spark"
  idea.textContent = "AI 创意"
  mountIcons(idea)
  idea.addEventListener("click", () => openIdea(idea, segment))
    remove.addEventListener("click", () => {
    const card = remove.closest(".segment")
    if (card && card.classList.contains("is-leaving")) return
    askBefore(remove, `删掉第 ${index + 1} 段？这段的话术和画面都会去掉。`, "删除这段", () => {
      const at = draft.segments.indexOf(segment)
      if (at < 0) return
      const before = segmentTops()
      draft.segments.splice(at, 1)
      queueSave()
      segmentsNode.classList.add("is-settling")
      dismissSegment(card).then(() => {
        if (!draft) return
        revealEmpty = draft.segments.length === 0
        render()
        settleSegments(before)
      })
    })
  })

  const body = document.createElement("div")
  body.className = "segment-body"

  const speech = document.createElement("label")
  speech.className = "field"
  const heard = String(segment.heard || "").trim()
  speech.append(fieldTitle("话术", heard
    ? `这一段口播就讲产品本身。听到的原句：${heard}`
    : "这一段口播就讲产品本身。"))
  const script = document.createElement("textarea")
  script.value = segment.script
  script.placeholder = "固定写一段话，说明这个产品是干什么的"
  script.addEventListener("input", () => {
    segment.script = script.value
    const text = script.value.trim()
    preview.textContent = text || "还没有话术"
    preview.classList.toggle("is-empty", !text)
    refreshBriefs()
    queueSave()
  })
  speech.append(script)

  const background = document.createElement("label")
  background.className = "field"
  const story = document.createElement("textarea")
  background.append(fieldTitle("画面与故事", "输入 @，选择左边的人物、场景、素材，或设置里的固定角色。同一产品有多张图时，可以单独 @ 每一张，名称里写着属于哪个产品。角色名下面可以固定图像一、音频一；不指定时，点角色名仍然把肖像和声音一起带上。"))
  story.value = sceneCopy(segment)
  story.placeholder = "把背景和画面写在一起。输入 @ 引用人物、场景、素材或固定角色"
  story.addEventListener("input", () => {
    segment.story = story.value
    segment.visual = ""
    refreshBriefs()
    queueSave()
  })
  bindMentionField(story)
  background.append(story)

  const read = document.createElement("label")
  read.className = "field"
  read.append(fieldTitle("模型读到的这一段", "上面的话术、画面与故事，加上左边的人物、场景和素材，会合成这一段。改上面，这里跟着变。"))
  const model = document.createElement("p")
  model.className = "model-brief"
  model.textContent = brief(segment)
  read.append(model)

  const actions = document.createElement("div")
  actions.className = "segment-actions"
  actions.append(idea, remove)
  body.append(speech, background, read, actions)
  card.append(time, preview, body)
  return card
}

function ensureGallery(item) {
  const images = []
  const seen = new Set()
  const push = (image) => {
    if (!image || !image.path || seen.has(image.path)) return
    seen.add(image.path)
    images.push(image)
  }
  ;(Array.isArray(item.images) ? item.images : []).forEach(push)
  push(item.image)
  item.images = images
  if (item.image && item.image.path && seen.has(item.image.path)) {
    item.image = images.find((image) => image.path === item.image.path) || null
  } else {
    item.image = images[0] || null
  }
  return images
}

function removeGalleryImage(item, index) {
  const images = ensureGallery(item)
  const removed = images[index]
  if (!removed) return
  images.splice(index, 1)
  if (item.image && item.image.path === removed.path) item.image = images[index] || images[index - 1] || null
  if (!images.length) item.image = null
}

function useGalleryImage(item, image) {
  ensureGallery(item)
  item.image = image
}

function renderShot(item, noun) {
  const figure = document.createElement("figure")
  figure.className = "cast-portrait"
  if (item.image && enteringShots.has(item.image.path)) figure.classList.add("is-entering")
  const picture = document.createElement("img")
  const caption = item.name.trim() || noun
  picture.src = item.image.url
  picture.alt = caption
  const actions = document.createElement("div")
  actions.className = "shot-actions"
  const remove = document.createElement("button")
  remove.type = "button"
  remove.className = "danger-text"
  remove.textContent = "删除图片"
  remove.addEventListener("click", () => {
    const images = ensureGallery(item)
    const index = images.findIndex((image) => item.image && image.path === item.image.path)
    const leftover = images.length > 1
    askBefore(remove, leftover ? "删掉正在用的这一张？其他图还留着。" : "去掉这张参考图？这一条还在，只是图片没了。", "删除这张", () => {
      removeGalleryImage(item, index)
      render()
      queueSave()
    })
  })
  const swap = document.createElement("button")
  swap.type = "button"
  swap.textContent = "换一张图"
  swap.addEventListener("click", async () => {
    const image = await window.pianxi.pickScriptImage(draft.id)
    if (!image) return
    const images = ensureGallery(item)
    const index = images.findIndex((current) => item.image && current.path === item.image.path)
    if (index >= 0) images[index] = image
    else images.push(image)
    item.image = image
    render()
    queueSave()
  })
  const view = document.createElement("button")
  view.type = "button"
  view.textContent = "点击查看原图"
  view.addEventListener("click", () => openFrame(item.image.url, caption, ensureGallery(item)))
  actions.append(remove, swap, view)
  const more = document.createElement("button")
  more.type = "button"
  more.textContent = "再加几张"
  more.addEventListener("click", () => attachReferenceImages(item, true))
  actions.append(more)
  bindReferenceDrop(figure, item, true)
  figure.append(picture, actions)
  return figure
}

function absorbReferenceImages(item, incoming) {
  const list = (Array.isArray(incoming) ? incoming : []).filter((image) => image && image.path && image.url)
  if (!list.length) return false
  const gallery = ensureGallery(item)
  const room = 12 - gallery.length
  if (room <= 0) {
    showToast("这一条已经有 12 张图了。删掉一张再上传。")
    return false
  }
  const next = list.filter((image) => !gallery.some((current) => current.path === image.path)).slice(0, room)
  if (!next.length) return false
  for (const image of next) {
    gallery.push(image)
    enteringShots.add(image.path)
  }
  if (!item.image) item.image = next[0]
  if (list.length > next.length) showToast("这一条最多 12 张图。多出来的没有放进来。")
  render()
  queueSave()
  return true
}

async function attachReferenceImages(item, many) {
  if (!draft) return
  const picked = many ? await window.pianxi.pickScriptImages(draft.id) : await window.pianxi.pickScriptImage(draft.id)
  const incoming = many ? (Array.isArray(picked) ? picked : []) : (picked ? [picked] : [])
  absorbReferenceImages(item, incoming)
}

function referenceDropPaths(transfer) {
  const files = [...(transfer && transfer.files || [])]
  return files
    .filter((file) => {
      const name = String(file && file.name || "").toLowerCase()
      const type = String(file && file.type || "")
      return type.startsWith("image/") || /\.(png|jpe?g|webp)$/.test(name)
    })
    .map((file) => window.pianxi.pathForFile(file))
    .filter(Boolean)
}

async function attachReferencePaths(item, paths, many) {
  if (!draft) return
  const list = (Array.isArray(paths) ? paths : []).filter(Boolean)
  if (!list.length) {
    showToast("把图片拖到这里。")
    return
  }
  try {
    const imported = await window.pianxi.importScriptImages(draft.id, many ? list : list.slice(0, 1))
    absorbReferenceImages(item, imported)
  } catch (error) {
    showToast(spokenError(error))
  }
}

function bindReferenceDrop(button, item, many) {
  button.addEventListener("dragover", (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = "copy"
    button.classList.add("is-drop")
  })
  button.addEventListener("dragleave", (event) => {
    if (button.contains(event.relatedTarget)) return
    button.classList.remove("is-drop")
  })
  button.addEventListener("drop", (event) => {
    event.preventDefault()
    event.stopPropagation()
    button.classList.remove("is-drop")
    attachReferencePaths(item, referenceDropPaths(event.dataTransfer), many)
  })
}

function uploadReference(item) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "ghost upload-reference"
  button.dataset.icon = "image"
  button.textContent = "上传参考图"
  mountIcons(button)
  button.addEventListener("click", () => attachReferenceImages(item, true))
  return button
}

function emptyReference(item, noun) {
  const wrap = document.createElement("div")
  wrap.className = "cast-reference"
  const zone = document.createElement("div")
  zone.className = "cast-drop-zone"
  if (item.ratio === "16:9") zone.classList.add("is-wide")
  if (item.ratio === "1:1") zone.classList.add("is-square")
  const mark = document.createElement("span")
  mark.className = "cast-drop-mark"
  mark.dataset.icon = "image"
  const label = document.createElement("span")
  label.className = "cast-drop-label"
  label.textContent = "拖拽上传"
  zone.append(mark, label)
  mountIcons(zone)
  zone.setAttribute("aria-label", "拖拽上传参考图")
  bindReferenceDrop(zone, item, true)
  wrap.append(zone, uploadReference(item))
  return wrap
}

const castKinds = {
  人物: "person",
  场景: "place",
  素材: "product",
}

const CAST_PIXELS = {
  "1K": { "9:16": "864x1536", "16:9": "1536x864", "1:1": "1152x1152" },
  "1.5K": { "9:16": "1152x2048", "16:9": "2048x1152", "1:1": "1536x1536" },
  "2K": { "9:16": "1440x2560", "16:9": "2560x1440", "1:1": "1920x1920" },
}

function castTier(value) {
  return Object.prototype.hasOwnProperty.call(CAST_PIXELS, value) ? value : "2K"
}

function castRatio(value) {
  return value === "16:9" || value === "1:1" ? value : "9:16"
}

function castPixels(tier, ratio) {
  return CAST_PIXELS[castTier(tier)][castRatio(ratio)]
}

function castCount(value, room) {
  const count = Number(value) === 2 || Number(value) === 3 || Number(value) === 4 ? Number(value) : 1
  const limit = Math.max(1, Math.min(4, Number(room) || 4))
  return Math.min(count, limit)
}

let enteringShots = new Set()

function imagesFrom(result) {
  const packed = result && typeof result.packed === "string" ? result.packed : ""
  if (packed) {
    try {
      const parsed = JSON.parse(packed)
      if (Array.isArray(parsed)) return parsed.filter((image) => image && image.path && image.url)
    } catch { /* 再用下面的列表 */ }
  }
  const list = result && Array.isArray(result.images) ? result.images : (result && result.path ? [result] : [])
  return list.filter((image) => image && image.path && image.url)
}

async function imagesOnCard(id) {
  if (!draft || !id) return []
  const fresh = await window.pianxi.loadScript(draft.id)
  const lists = fresh ? [fresh.characters, fresh.scenes, fresh.products] : []
  for (const list of lists) {
    const found = (Array.isArray(list) ? list : []).find((item) => item && item.id === id)
    if (!found) continue
    const held = { image: found.image, images: found.images }
    return ensureGallery(held).slice()
  }
  return []
}

function spokenError(error) {
  const text = String(error && error.message || "")
  const marker = "Error: "
  const start = text.lastIndexOf(marker)
  const message = start >= 0 ? text.slice(start + marker.length) : text
  return message || "图没有生成。可以再试一次。"
}

function renderGenerate(item, list, noun) {
  const block = document.createElement("div")
  block.className = "cast-generate-block"
  const row = document.createElement("div")
  row.className = "cast-generate-row"
  const status = document.createElement("p")
  status.className = "cast-status"
  const buttons = []

  function makeButton(label, icon, extra) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = extra ? `ghost cast-generate ${extra}` : "ghost cast-generate"
    button.dataset.icon = icon
    button.textContent = label
    mountIcons(button)
    buttons.push(button)
    return button
  }

  function readyToDraw() {
    const who = item.name.trim()
    const look = item.note.trim()
    if (who || look) return true
    closeConfirmPop()
    const need = noun === "人物"
      ? "先写上称呼，或外貌、穿着。"
      : noun === "场景"
        ? "先写上场景名称，或空间样子。"
        : "先写上素材名称，或样子。"
    status.classList.add("error")
    status.textContent = need
    showToast(need)
    return false
  }

  async function run(active) {
    if (!readyToDraw()) return
    const held = ensureGallery(item)
    if (held.length >= 12) {
      showToast("这一条已经有 12 张图了。删掉一张再生成。")
      return
    }
    const who = item.name.trim()
    const look = item.note.trim()
    const gender = item.gender === "男" || item.gender === "女" ? item.gender : ""
    closeConfirmPop()
    closeGeneratePreview()
    for (const button of buttons) button.disabled = true
    status.classList.remove("error")
    status.textContent = ""
    const count = castCount(item.count, 12 - held.length)
    WaitFrame.start(active, { expect: 16 * count })
    try {
      const result = await window.pianxi.generateCharacter(draft.id, {
        id: item.id,
        kind: castKinds[noun] || "person",
        name: who,
        note: look,
        gender,
        ratio: castRatio(item.ratio),
        tier: castTier(item.tier),
        count,
        image: item.image ? item.image.path : "",
      })
      if (!list.includes(item)) {
        await WaitFrame.finish(active)
        return
      }
      let made = imagesFrom(result)
      if (!made.length) made = await imagesOnCard(item.id)
      const gallery = ensureGallery(item)
      const room = 12 - gallery.length
      const next = made.filter((image) => image && image.path && image.url && !gallery.some((current) => current.path === image.path)).slice(0, room)
      for (const image of next) gallery.push(image)
      if (!item.image && next.length) item.image = next[0]
      enteringShots = new Set(next.map((image) => image.path))
      await WaitFrame.finish(active)
      render()
      queueSave()
      if (!next.length) showToast("图生成了，但没有接到这一条上。可以再试一次。")
      else if (result && result.note) showToast(result.note)
      else if (made.length > next.length) showToast("这一条最多 12 张图。多出来的没有放进来。")
    } catch (error) {
      WaitFrame.clear(active)
      for (const button of buttons) button.disabled = false
      status.classList.add("error")
      status.textContent = spokenError(error)
    }
  }

  function ask(active) {
    if (!readyToDraw()) return
    if (ensureGallery(item).length >= 12) {
      showToast("这一条已经有 12 张图了。删掉一张再生成。")
      return
    }
    status.textContent = ""
    status.classList.remove("error")
    openGeneratePreview(item, noun, () => run(active))
  }

  const generate = makeButton("AI生成", "spark", "primary")
  const again = makeButton("重新生成", "refresh")
  generate.addEventListener("click", () => ask(generate))
  again.addEventListener("click", () => ask(again))
  row.append(generate, again)
  block.append(row, status)
  return block
}

let confirmPop = null
let confirmAnchor = null

function closeConfirmPop() {
  closeMentionMenu()
  if (confirmPop) confirmPop.remove()
  confirmPop = null
  confirmAnchor = null
}

function placeConfirmPop() {
  if (!confirmPop || !confirmAnchor) return
  if (!confirmAnchor.isConnected) {
    closeConfirmPop()
    return
  }
  const rect = confirmAnchor.getBoundingClientRect()
  const gap = 8
  const edge = 8
  const width = Math.min(Number(confirmPop.dataset.popWidth) || 248, window.innerWidth - edge * 2)
  const body = confirmPop.querySelector(".cast-confirm-body")
  const bodyScroll = body ? body.scrollTop : 0
  confirmPop.style.width = `${width}px`
  confirmPop.style.maxHeight = ""
  confirmPop.style.overflowX = "hidden"
  confirmPop.style.overflowY = ""
  confirmPop.classList.remove("is-tight")
  const shots = confirmPop.querySelector(".idea-shots")
  if (shots) shots.style.maxHeight = ""
  let height = confirmPop.offsetHeight
  const spaceAbove = Math.max(0, rect.top - gap - edge)
  const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - gap - edge)
  const fitsAbove = height <= spaceAbove + 0.5
  const fitsBelow = height <= spaceBelow + 0.5
  let below = false
  if (fitsAbove && fitsBelow) below = spaceBelow > spaceAbove && spaceBelow - spaceAbove > 24
  else if (fitsAbove) below = false
  else if (fitsBelow) below = true
  else below = spaceBelow > spaceAbove
  const available = below ? spaceBelow : spaceAbove
  if (height > available && available > 0) {
    const room = Math.max(160, available)
    confirmPop.style.maxHeight = `${room}px`
    confirmPop.classList.add("is-tight")
    if (!body) confirmPop.style.overflowY = "auto"
    height = Math.min(confirmPop.offsetHeight, room)
  }
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(edge, Math.min(left, window.innerWidth - width - edge))
  let top = below ? rect.bottom + gap : rect.top - height - gap
  top = Math.max(edge, Math.min(top, window.innerHeight - height - edge))
  confirmPop.style.left = `${left}px`
  confirmPop.style.top = `${top}px`
  confirmPop.classList.toggle("is-below", below)
  confirmPop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
  if (body && bodyScroll) body.scrollTop = bodyScroll
}

function openConfirmPop(anchor, message, okLabel, run, danger = true, wide = false) {
  closeConfirmPop()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  if (wide) pop.dataset.popWidth = "320"
    const text = document.createElement("p")
  text.textContent = message
    const choice = document.createElement("div")
    choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = danger ? "先留着" : "取消"
  cancel.addEventListener("click", closeConfirmPop)
    const go = document.createElement("button")
    go.type = "button"
  go.className = danger ? "danger" : ""
  go.textContent = okLabel
  go.addEventListener("click", () => {
    closeConfirmPop()
    run()
  })
  choice.append(cancel, go)
  pop.append(text, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  placeConfirmPop()
}

function askBefore(anchor, message, okLabel, run) {
  openConfirmPop(anchor, message, okLabel, run, true)
}

let ideaBusy = false

function ideaShots() {
  const catalog = mentionCatalog()
  const shots = []
  catalog.filter((item) => item.kind === "product").forEach((item) => {
    const nested = catalog.filter((shot) => shot.kind === "shot" && shot.productId === item.id)
    const rows = nested.length ? nested : [item]
    const productNote = String(item.note || "").trim()
    rows.forEach((row) => {
      const image = row.image
      if (!image || !image.path || !image.url) return
      const belong = row.kind === "shot" ? `属于产品「${item.label}」` : ""
      const detail = [belong, productNote].filter(Boolean).join("。")
      shots.push({
        id: `${item.id}:${image.path}`,
        label: row.label,
        note: detail ? `产品素材。${detail}` : "产品素材，是要卖的商品本身。",
        path: image.path,
        url: image.url,
        caption: row.kind === "shot" ? `${item.label} · ${row.menuLabel}` : `${item.label} · 素材`,
        group: "product",
        kind: "产品素材",
      })
    })
  })
  catalog.filter((item) => item.kind === "person").forEach((item) => {
    const nested = catalog.filter((shot) => shot.kind === "personshot" && shot.personId === item.id)
    const rows = nested.length ? nested : [item]
    const personNote = String(item.note || "").trim()
    rows.forEach((row) => {
      const image = row.image
      if (!image || !image.path || !image.url) return
      const detail = row.kind === "personshot"
        ? `属于人物「${item.label}」`
        : personNote
      shots.push({
        id: `${item.id}:person:${image.path}`,
        label: row.label,
        note: detail ? `人物参考图。${detail}` : "人物参考图。",
        path: image.path,
        url: image.url,
        caption: row.kind === "personshot" ? `${item.label} · ${row.menuLabel}` : `${item.label} · 人物`,
        group: "person",
        kind: "人物",
      })
    })
  })
  catalog.filter((item) => item.kind === "place").forEach((item) => {
    const nested = catalog.filter((shot) => shot.kind === "placeshot" && shot.placeId === item.id)
    const rows = nested.length ? nested : [item]
    const placeNote = String(item.note || "").trim()
    rows.forEach((row) => {
      const image = row.image
      if (!image || !image.path || !image.url) return
      const detail = row.kind === "placeshot"
        ? `属于场景「${item.label}」`
        : placeNote
      shots.push({
        id: `${item.id}:place:${image.path}`,
        label: row.label,
        note: detail
          ? `场景参考图，是拍摄地点，不是商品。${detail}`
          : "场景参考图，是拍摄地点，不是商品。",
        path: image.path,
        url: image.url,
        caption: row.kind === "placeshot" ? `${item.label} · ${row.menuLabel}` : `${item.label} · 场景`,
        group: "place",
        kind: "场景",
      })
    })
  })
  return shots
}

function ideaNames(shots) {
  const counts = new Map()
  shots.forEach((shot) => counts.set(shot.label, (counts.get(shot.label) || 0) + 1))
  return [...counts].map(([label, count]) => (count > 1 ? `${label} ${count} 张` : label)).join("、")
}

const IDEA_WISH_HISTORY_KEY = "pianxi-idea-wish-history"
const POLISH_MUST_HISTORY_KEY = "pianxi-polish-must-history"
const BRIEF_HISTORY_MAX = 12

function ideaWishHistoryKey() {
  const id = draft && draft.id ? String(draft.id) : ""
  return id ? `${IDEA_WISH_HISTORY_KEY}:${id}` : ""
}

function loadBriefHistory(key) {
  if (!key) return []
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]")
    if (!Array.isArray(data)) return []
    return data.map((item) => String(item || "").trim()).filter(Boolean).slice(0, BRIEF_HISTORY_MAX)
  } catch {
    return []
  }
}

function rememberBriefHistory(key, text, maxLen) {
  if (!key) return
  const value = String(text || "").trim().slice(0, maxLen || 800)
  if (!value) return
  const next = [value, ...loadBriefHistory(key).filter((item) => item !== value)].slice(0, BRIEF_HISTORY_MAX)
  try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* 记不住就这一次先用 */ }
}

function mountBriefHistory(field, { key, maxLen = 800, title = "历史建议" } = {}) {
  const wrap = document.createElement("div")
  wrap.className = "idea-wish-history"
  wrap.hidden = true
  function paint() {
    wrap.replaceChildren()
    const items = loadBriefHistory(key)
    if (!items.length) {
      wrap.hidden = true
      return
    }
    wrap.hidden = false
    const label = document.createElement("p")
    label.className = "film-pick-label idea-wish-history-label"
    label.textContent = title
    const list = document.createElement("div")
    list.className = "idea-wish-history-list"
    for (const item of items) {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "idea-wish-history-item"
      const copy = document.createElement("span")
      copy.className = "idea-wish-history-text"
      copy.textContent = item
      button.append(copy)
      button.title = item
      button.addEventListener("click", () => {
        field.value = item.slice(0, maxLen)
        field.focus()
        field.dispatchEvent(new Event("input", { bubbles: true }))
        placeConfirmPop()
      })
      list.append(button)
    }
    wrap.append(label, list)
  }
  paint()
  return wrap
}

function segmentPayload(segment) {
  return {
    span: spanText(segment),
    script: String(segment.script || "").trim(),
    story: sceneCopy(segment).trim(),
  }
}

function materialRequest(shots, kindId, seconds, brief) {
  const mode = kindId ? FILM_KINDS.find((item) => item.id === kindId) : null
  const length = [5, 10, 15, 20, 25, 30].includes(Number(seconds)) ? Number(seconds) : 15
  const wish = String(brief || "").trim().slice(0, 800)
  const request = {
    segments: draft.segments.map(segmentPayload),
    shots: shots.map((item) => ({
      label: item.label,
      note: item.note,
      path: item.path,
      kind: item.kind === "场景" || item.group === "place" ? "场景" : "产品素材",
    })),
    seconds: length,
    brief: wish,
  }
  if (mode) request.kind = { label: mode.label, brief: mode.brief }
  return request
}

function briefRequest(segment, brief) {
  return {
    segments: [segmentPayload(segment)],
    shots: [],
    brief: String(brief || "").trim().slice(0, 800),
  }
}

function paintIdeaButtons(disabled) {
  for (const button of document.querySelectorAll(".segment-idea")) button.disabled = disabled
}

async function runIdea(anchor, request, fill) {
  if (!draft || ideaBusy) return
  ideaBusy = true
  const button = anchor && anchor.classList && anchor.classList.contains("segment-idea")
    ? anchor
    : document.querySelector(".segment-idea")
  paintIdeaButtons(true)
  WaitFrame.start(button, { expect: 18 })
  try {
    const result = await window.pianxi.writeIdea(draft.id, request)
    const written = result && Array.isArray(result.segments) ? result.segments : []
    const note = fill(written)
    await WaitFrame.finish(button)
    render()
    queueSave()
    if (note) showToast(note)
  } catch (error) {
    WaitFrame.clear(button)
    showToast(spokenError(error).replace("图没有生成。可以再试一次。", "创意没有写出来。可以再试一次。"))
  } finally {
    ideaBusy = false
    paintIdeaButtons(false)
  }
}

function fillEverySegment(written) {
  if (written.length !== draft.segments.length || written.some((item) => !item.script || !item.story)) {
    throw new Error("创意没有写出来。可以再试一次。")
  }
  written.forEach((item, index) => {
    const segment = draft.segments[index]
    segment.script = item.script
    segment.story = item.story
    segment.visual = ""
  })
  return "已经写进每一段。生成视频时会用这些话术和画面故事。"
}

function fillThisSegment(segment, written) {
  const item = written[0]
  if (!item || !item.script || !item.story) throw new Error("创意没有写出来。可以再试一次。")
  if (!draft.segments.includes(segment)) return ""
  segment.script = item.script
  segment.story = item.story
  segment.visual = ""
  return "已经写进这一段。"
}

async function askMaterialIdea(anchor, shots, kindId, seconds, brief) {
  const request = materialRequest(shots, kindId, seconds, brief)
  let estimate
  try {
    estimate = await window.pianxi.estimateIdea(request)
  } catch (error) {
    showToast(spokenError(error))
    return
  }
  const wishNote = request.brief ? "，并按你写下的建议来写" : ""
  const kindNote = request.kind
    ? `按「${request.kind.label}」来写`
    : "不换类型，沿用现在的话术和画面故事，并把选中的素材写进画面故事里的 @"
  const message = `按文字模型在线价估算，${kindNote}，大约 ${request.seconds} 秒，把选中的 ${request.shots.length} 张（${ideaNames(request.shots)}）发给模型${wishNote}，改写每一段约 ${estimate.money}。话术要能在这个时间里念完，画面故事一边对上口述一边 @ 这些素材。确认后才会调用。`
  openConfirmPop(anchor, message, "确认来写", () => runIdea(anchor, request, fillEverySegment), false, true)
}

async function askBriefIdea(anchor, segment, brief) {
  const request = briefRequest(segment, brief)
  let estimate
  try {
    estimate = await window.pianxi.estimateIdea(request)
  } catch (error) {
    showToast(spokenError(error))
    return
  }
  const message = `按文字模型在线价估算，按你写的这段想法改写这一段约 ${estimate.money}。写好的话术和画面故事只填回这一段。确认后才会调用。`
  openConfirmPop(anchor, message, "确认来写", () => runIdea(anchor, request, (written) => fillThisSegment(segment, written)), false, true)
}

function openBriefIdea(anchor, segment) {
  const pop = document.createElement("div")
  pop.className = "cast-confirm is-still"
  pop.dataset.popWidth = "420"
  const text = document.createElement("p")
  text.textContent = "还没有可发的素材。写这一段想要的故事，以及要说的内容。生成完只填回这一段的话术和画面故事。"
  const wish = document.createElement("textarea")
  wish.className = "idea-wish"
  wish.rows = 4
  wish.maxLength = 800
  wish.placeholder = "输入 @ 可点名；例如：直播间里拿起这款商品，说它好用、适合放在桌上"
  bindMentionField(wish)
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
    const cancel = document.createElement("button")
    cancel.type = "button"
    cancel.className = "ghost"
    cancel.textContent = "取消"
  cancel.addEventListener("click", closeConfirmPop)
  const go = document.createElement("button")
  go.type = "button"
  go.textContent = "开始写"
  go.addEventListener("click", () => {
    const brief = wish.value.trim()
    if (!brief) {
      showToast("先写上这一段想讲什么。")
      wish.focus()
      return
    }
    rememberBriefHistory(ideaWishHistoryKey(), brief, 800)
    closeConfirmPop()
    askBriefIdea(anchor, segment, brief)
  })
  choice.append(cancel, go)
  const wishHistory = mountBriefHistory(wish, {
    key: ideaWishHistoryKey(),
    maxLen: 800,
    title: "历史建议",
  })
  pop.append(text, wish, wishHistory, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  placeConfirmPop()
  wish.focus()
}

function filmPickLabel(icon, text) {
  const node = document.createElement("p")
  node.className = "film-pick-label"
  node.dataset.icon = icon
  node.textContent = text
  mountIcons(node)
  return node
}

function openMaterialIdea(anchor, shots) {
  const pop = document.createElement("div")
  pop.className = "cast-confirm is-entering"
  pop.dataset.popWidth = "420"
  const text = document.createElement("p")
  let kind = ""
  let seconds = 15
  const lengthLabel = filmPickLabel("clock", "时长")
  const lengths = document.createElement("div")
  lengths.className = "film-lengths"
  const lengthButtons = {}
  const kindLabel = filmPickLabel("list", "类型（可不选）")
  const kinds = document.createElement("div")
  kinds.className = "film-kinds"
  const kindButtons = {}
  function paintKinds() {
    for (const item of FILM_KINDS) {
      const on = item.id === kind
      kindButtons[item.id].classList.toggle("is-chosen", on)
      kindButtons[item.id].setAttribute("aria-pressed", on ? "true" : "false")
    }
    for (const item of [5, 10, 15, 20, 25, 30]) lengthButtons[item].classList.toggle("is-chosen", item === seconds)
    const mode = FILM_KINDS.find((item) => item.id === kind)
    text.textContent = mode
      ? `按「${mode.label}」来写，整段大约 ${seconds} 秒念完。勾选要发的素材和场景图，建议可写可不写。`
      : `不选类型时，沿用现在各段的话术和画面故事，大约 ${seconds} 秒念完。勾选要发的素材和场景图，模型会在画面故事里一边对上口述一边 @ 这些图。`
  }
  for (const item of FILM_KINDS) {
    const cell = document.createElement("div")
    cell.className = "film-kind"
    const button = document.createElement("button")
    button.type = "button"
    button.className = "film-kind-pick"
    button.textContent = item.label
    button.setAttribute("aria-pressed", "false")
    button.addEventListener("click", () => {
      kind = kind === item.id ? "" : item.id
      paintKinds()
    })
    cell.append(button, fieldTitle("", item.tip).querySelector(".page-tip"))
    kindButtons[item.id] = button
    kinds.append(cell)
  }
  for (const item of [5, 10, 15, 20, 25, 30]) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = `${item} 秒`
    button.addEventListener("click", () => {
      seconds = item
      paintKinds()
    })
    lengthButtons[item] = button
    lengths.append(button)
  }
  paintKinds()
  const wishLabel = filmPickLabel("spark", "给 AI 的建议")
  const wish = document.createElement("textarea")
  wish.className = "idea-wish"
  wish.rows = 4
  wish.maxLength = 800
  wish.placeholder = "可不写。输入 @ 点名素材或场景；也可口述：先讲好用、再讲好看"
  wish.setAttribute("aria-label", "给 AI 的建议")
  bindMentionField(wish)
  const pickLabel = filmPickLabel("image", "素材与场景")
  const list = document.createElement("div")
  list.className = "idea-shots"
  const chosen = new Set(shots.length === 1 ? [shots[0].id] : [])
  const go = document.createElement("button")
  go.type = "button"
  const shotRows = new Map()
  function paintGo() {
    go.textContent = chosen.size ? `用这 ${chosen.size} 张来写` : "用这些图来写"
    go.disabled = chosen.size === 0
  }
  function paintShotChecks() {
    for (const [id, row] of shotRows) {
      const box = row.querySelector("input")
      const on = chosen.has(id)
      if (box) box.checked = on
      row.classList.toggle("is-on", on)
    }
    paintGo()
  }
  function syncWishMentions() {
    let changed = false
    for (const hit of findMentions(wish.value)) {
      const match = shots.find((item) => item.label === hit.label)
      if (!match || chosen.has(match.id)) continue
      chosen.add(match.id)
      changed = true
    }
    if (changed) paintShotChecks()
  }
  paintGo()
  shots.forEach((item) => {
    const row = document.createElement("label")
    row.className = "idea-shot"
    if (item.group === "place") row.classList.add("is-place")
    shotRows.set(item.id, row)
    const box = document.createElement("input")
    box.type = "checkbox"
    box.checked = chosen.has(item.id)
    if (box.checked) row.classList.add("is-on")
    box.addEventListener("change", () => {
      if (box.checked) chosen.add(item.id)
      else chosen.delete(item.id)
      row.classList.toggle("is-on", box.checked)
      paintGo()
    })
    const picture = document.createElement("img")
    picture.src = item.url
    picture.alt = ""
    const caption = document.createElement("span")
    caption.textContent = item.caption
    row.append(box, picture, caption)
    list.append(row)
  })
  wish.addEventListener("input", syncWishMentions)
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "取消"
  cancel.addEventListener("click", closeConfirmPop)
  go.addEventListener("click", () => {
    const picked = shots.filter((item) => chosen.has(item.id))
    if (!picked.length) {
      showToast("先勾选要发的图。")
      return
    }
    const brief = wish.value.trim()
    if (brief) rememberBriefHistory(ideaWishHistoryKey(), brief, 800)
    const pickedKind = kind
    const pickedSeconds = seconds
    closeConfirmPop()
    askMaterialIdea(anchor, picked, pickedKind, pickedSeconds, brief)
  })
  choice.append(cancel, go)
  const wishHistory = mountBriefHistory(wish, {
    key: ideaWishHistoryKey(),
    maxLen: 800,
    title: "历史建议",
  })
  const body = document.createElement("div")
  body.className = "cast-confirm-body"
  body.append(text, lengthLabel, lengths, kindLabel, kinds, wishLabel, wish, wishHistory, pickLabel, list)
  pop.append(body, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  placeConfirmPop()
  requestAnimationFrame(() => placeConfirmPop())
  for (const picture of list.querySelectorAll("img")) {
    if (picture.complete) continue
    picture.addEventListener("load", placeConfirmPop, { once: true })
  }
  pop.addEventListener("animationend", () => {
    pop.classList.remove("is-entering")
    placeConfirmPop()
  }, { once: true })
}

function openIdea(anchor, segment) {
  if (!draft || ideaBusy || !segment) return
  closeConfirmPop()
  closeMentionMenu()
  const shots = ideaShots()
  if (shots.length) openMaterialIdea(anchor, shots)
  else openBriefIdea(anchor, segment)
}

let generatePreview = null

function closeGeneratePreview() {
  if (generatePreview) generatePreview.remove()
  generatePreview = null
}

function castPrompt(kind, name, note, gender, hasImage, ratio, tier) {
  const who = String(name || "").trim()
  const look = String(note || "").trim()
  const sex = gender === "男" || gender === "女" ? gender : ""
  const pixels = castPixels(tier, ratio).replace("x", "×")
  const frame = ratio === "16:9" ? `横版 16:9，${pixels}。` : ratio === "1:1" ? `正方形 1:1，${pixels}。` : `竖版 9:16，${pixels}。`
  const parts = []
  if (kind === "place") {
    parts.push(`${frame}一个场景，干净构图。`)
    if (who) parts.push(`场景：${who}。`)
  } else if (kind === "product") {
    parts.push(`${frame}一件产品，干净背景。`)
    if (who) parts.push(`产品：${who}。`)
  } else {
    parts.push(`${frame}单人定妆，干净背景。`)
    if (who) parts.push(`人物：${who}。`)
    if (sex) parts.push(`性别：${sex}。`)
  }
  if (look) parts.push(look.endsWith("。") ? look : `${look}。`)
  if (hasImage && kind === "place") parts.push("按参考图里的这个地方来画，保持能认出是同一个地方。")
  if (hasImage && kind === "product") parts.push("按参考图里的这件产品来画，保持能认出是同一件。")
  if (hasImage && kind !== "place" && kind !== "product") parts.push("按参考图里的这个人来画，保持能认出是同一个人。")
  parts.push("不要文字，不要水印。")
  return parts.join("")
}

function openGeneratePreview(item, noun, run) {
  closeConfirmPop()
  closeGeneratePreview()
  const kind = castKinds[noun] || "person"
  let gender = kind === "person" && (item.gender === "男" || item.gender === "女") ? item.gender : ""
  let ratio = castRatio(item.ratio)
  let tier = castTier(item.tier)
  const room = Math.max(1, 12 - ensureGallery(item).length)
  const countCap = Math.min(4, room)
  let count = castCount(item.count, countCap)
  const overlay = document.createElement("div")
  overlay.className = "generate-preview"
  const card = document.createElement("div")
  card.className = "generate-preview-card"
  const head = document.createElement("header")
  head.className = "generate-preview-head"
  const title = document.createElement("strong")
  title.textContent = "发给模型之前"
  head.append(title)
  const lead = document.createElement("p")
  lead.className = "generate-preview-lead"
  lead.textContent = "先选比例、尺寸和张数。确认之后才会调用方舟。"

  const sizeTitle = document.createElement("span")
  sizeTitle.className = "field-title"
  sizeTitle.textContent = "图片比例"
  const sizes = document.createElement("div")
  sizes.className = "size-choices ratio-choices"
  const tierTitle = document.createElement("span")
  tierTitle.className = "field-title"
  tierTitle.textContent = "生成尺寸"
  const tiers = document.createElement("div")
  tiers.className = "size-choices tier-choices"
  const countTitle = document.createElement("span")
  countTitle.className = "field-title"
  countTitle.textContent = "生成数量"
  const counts = document.createElement("div")
  counts.className = "size-choices count-choices"
  counts.style.gridTemplateColumns = `repeat(${countCap}, 1fr)`

  const genderTitle = document.createElement("span")
  genderTitle.className = "field-title"
  genderTitle.textContent = "人物性别"
  const choices = document.createElement("div")
  choices.className = "gender-choices"
  const promptText = document.createElement("p")
  promptText.className = "generate-prompt"

  const imageTitle = document.createElement("span")
  imageTitle.className = "field-title"
  imageTitle.textContent = "参考图"
  const imageBox = document.createElement("div")
  imageBox.className = "generate-reference"
  if (item.image) {
    const picture = document.createElement("img")
    picture.src = item.image.url
    picture.alt = item.name.trim() || "参考图"
    imageBox.append(picture)
  } else {
    const empty = document.createElement("p")
    empty.textContent = "这张卡还没有参考图，这次不附图。"
    imageBox.append(empty)
  }

  function paint() {
    promptText.textContent = castPrompt(kind, item.name, item.note, gender, Boolean(item.image), ratio, tier)
    imageBox.classList.toggle("is-landscape", ratio === "16:9")
    imageBox.classList.toggle("is-square", ratio === "1:1")
    for (const button of choices.querySelectorAll("button")) {
      button.classList.toggle("is-selected", button.dataset.gender === gender)
    }
    for (const button of sizes.querySelectorAll("button")) {
      button.classList.toggle("is-selected", button.dataset.ratio === ratio)
    }
    for (const button of tiers.querySelectorAll("button")) {
      button.classList.toggle("is-selected", button.dataset.tier === tier)
    }
    for (const button of counts.querySelectorAll("button")) {
      button.classList.toggle("is-selected", Number(button.dataset.count) === count)
    }
  }

  for (const option of [
    ["9:16", "竖版", "is-portrait"],
    ["16:9", "横版", "is-landscape"],
    ["1:1", "正方形", "is-square"],
  ]) {
    const [value, label, shapeClass] = option
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.ratio = value
    const shape = document.createElement("span")
    shape.className = `size-shape ${shapeClass}`
    const name = document.createElement("strong")
    name.textContent = label
    button.append(shape, name)
    button.addEventListener("click", () => {
      ratio = value
      paint()
    })
    sizes.append(button)
  }

  for (const value of ["1K", "1.5K", "2K"]) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.tier = value
    const name = document.createElement("strong")
    name.textContent = value
    button.append(name)
    button.addEventListener("click", () => {
      tier = value
      paint()
    })
    tiers.append(button)
  }

  for (let value = 1; value <= countCap; value += 1) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.count = String(value)
    const name = document.createElement("strong")
    name.textContent = `${value} 张`
    button.append(name)
    button.addEventListener("click", () => {
      count = value
      paint()
    })
    counts.append(button)
  }

  for (const [value, label] of [["男", "男"], ["女", "女"], ["", "未写明"]]) {
    const button = document.createElement("button")
    button.type = "button"
    button.dataset.gender = value
    button.textContent = label
    button.addEventListener("click", () => {
      gender = value
      paint()
    })
    choices.append(button)
  }

  const promptTitle = document.createElement("span")
  promptTitle.className = "field-title"
  promptTitle.textContent = "提示词"
  const actions = document.createElement("div")
  actions.className = "generate-preview-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "取消"
  cancel.addEventListener("click", closeGeneratePreview)
  const go = document.createElement("button")
  go.type = "button"
  go.textContent = "确认生成"
  go.addEventListener("click", () => {
    item.ratio = ratio
    item.tier = tier
    item.count = count
    if (kind === "person") item.gender = gender
    queueSave()
    closeGeneratePreview()
    run()
  })
  actions.append(cancel, go)
  const body = document.createElement("div")
  body.className = "generate-preview-body"
  const fields = [lead, sizeTitle, sizes, tierTitle, tiers, countTitle, counts]
  if (kind === "person") fields.push(genderTitle, choices)
  fields.push(imageTitle, imageBox, promptTitle, promptText)
  body.append(...fields)
  card.append(head, body, actions)
  overlay.append(card)
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeGeneratePreview()
  })
  document.body.append(overlay)
  generatePreview = overlay
  paint()
  requestAnimationFrame(() => overlay.classList.add("is-open"))
}

window.addEventListener("scroll", (event) => {
  // 弹层内部上下滚时不要重算位置，否则会把滚动顶掉、感觉卡死
  if (confirmPop && (event.target === confirmPop || confirmPop.contains(event.target))) return
  placeConfirmPop()
}, true)
window.addEventListener("resize", placeConfirmPop)
document.addEventListener("pointerdown", (event) => {
  if (!confirmPop) return
  if (confirmPop.contains(event.target)) return
  if (confirmAnchor && confirmAnchor.contains(event.target)) return
  // @ 点名菜单挂在 body 上，点选项时不能当成点在弹层外
  if (mentionMenu && !mentionMenu.hidden && mentionMenu.contains(event.target)) return
  closeConfirmPop()
}, true)
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  if (mentionMenu && !mentionMenu.hidden) return
  const wholeFilm = document.querySelector("#whole-film")
  if (wholeFilm && !wholeFilm.hidden) {
    closeWholeFilm()
    return
  }
  closeConfirmPop()
  closeGeneratePreview()
  closeRestore()
})

function labeledField(text, control) {
  const field = document.createElement("label")
  field.className = "field"
  const title = document.createElement("span")
  title.className = "field-title"
  title.textContent = text
  field.append(title, control)
  return field
}

function renderGallery(item, noun) {
  const images = ensureGallery(item)
  if (images.length < 2) return null
  const wrap = document.createElement("div")
  wrap.className = "cast-gallery-wrap"
  const strip = document.createElement("div")
  strip.className = "cast-gallery"
  images.forEach((image, index) => {
    const thumb = document.createElement("div")
    thumb.className = "cast-thumb"
    if (item.ratio === "16:9") thumb.classList.add("is-wide")
    if (item.ratio === "1:1") thumb.classList.add("is-square")
    if (enteringShots.has(image.path)) thumb.classList.add("is-entering")
    if (item.image && item.image.path === image.path) thumb.classList.add("is-chosen")
    const pick = document.createElement("button")
    pick.type = "button"
    pick.className = "cast-thumb-pick"
    pick.setAttribute("aria-label", `用第 ${index + 1} 张${noun}`)
    const picture = document.createElement("img")
    picture.src = image.url
    picture.alt = ""
    pick.append(picture)
    pick.addEventListener("click", () => {
      useGalleryImage(item, image)
      render()
      queueSave()
    })
    const drop = document.createElement("button")
    drop.type = "button"
    drop.className = "cast-thumb-remove"
    drop.textContent = "删除"
    drop.addEventListener("click", () => {
      askBefore(drop, "删掉这一张？其他图还留着。", "删除这张", () => {
        removeGalleryImage(item, index)
        render()
        queueSave()
      })
    })
    thumb.append(pick, drop)
    strip.append(thumb)
  })
  const hint = document.createElement("p")
  hint.className = "cast-gallery-hint"
  hint.textContent = "点一张就用这一张。不用的可以单独删掉。"
  wrap.append(strip, hint)
  return wrap
}

function renderCast(list, container, noun) {
  container.replaceChildren()
  container.className = "cast-list"
  if (!list.length) {
    const nounText = noun === "人物" ? "人物" : noun === "场景" ? "场景" : "产品素材"
    const icon = noun === "人物" ? "user" : noun === "场景" ? "pin" : "package"
    const empty = listEmpty(icon, `还没有${nounText}。把图片拖到这里。`)
    empty.classList.add("cast-empty-drop")
    container.append(empty)
    return
  }
  for (const item of list) {
    const card = document.createElement("div")
    card.className = "cast-card"
    const name = document.createElement("input")
    name.value = item.name
    name.placeholder = noun === "人物" ? "这个人怎么称呼" : noun === "场景" ? "这个地方叫什么" : "这个产品叫什么"
    name.setAttribute("aria-label", noun === "人物" ? "人物称呼" : noun === "场景" ? "场景名称" : "素材名称")
    name.addEventListener("input", () => {
      item.name = name.value
      refreshBriefs()
      queueSave()
    })
    const note = document.createElement("textarea")
    note.value = item.note
    note.placeholder = noun === "人物" ? "外貌、穿着、和片子的关系" : noun === "场景" ? "什么样的空间" : "什么样的产品"
    note.setAttribute("aria-label", noun === "人物" ? "外貌穿着" : noun === "场景" ? "空间样子" : "样子")
    note.addEventListener("input", () => {
      item.note = note.value
      queueSave()
    })
    card.append(
      labeledField(noun === "人物" ? "人物称呼" : noun === "场景" ? "场景名称" : "素材名称", name),
      labeledField(noun === "人物" ? "外貌穿着" : noun === "场景" ? "空间样子" : "样子", note),
    )
    ensureGallery(item)
    card.append(item.image ? renderShot(item, noun) : emptyReference(item, noun))
    const gallery = renderGallery(item, noun)
    if (gallery) card.append(gallery)
    const removeCard = document.createElement("button")
    removeCard.type = "button"
    removeCard.className = "ghost cast-delete"
    removeCard.dataset.icon = "trash"
    const removeLabel = noun === "人物" ? "删除人物" : noun === "场景" ? "删除场景" : "删除素材"
    removeCard.textContent = removeLabel
    mountIcons(removeCard)
    removeCard.addEventListener("click", () => {
      const title = item.name.trim() || (noun === "人物" ? "这个人" : noun === "场景" ? "这个场景" : "这个素材")
      askBefore(removeCard, `删掉「${title}」？名称、说明和图片都会一起去掉。`, removeLabel, () => {
          const index = list.indexOf(item)
          if (index >= 0) list.splice(index, 1)
          render()
          queueSave()
      })
    })
    card.append(renderGenerate(item, list, noun))
    card.append(removeCard)
    container.append(card)
  }
}

function renderProducts() {
  renderCast(draft.products, productsNode, "素材")
}

function takeCastGroup(list, images, prefix) {
  const container = list === draft.characters ? charactersNode : list === draft.scenes ? scenesNode : productsNode
  unfoldSection(container)
  const shots = (Array.isArray(images) ? images : []).filter((image) => image && image.path && image.url)
  if (!shots.length) return
  if (list === draft.products && draft.products.length >= 24) {
    showToast("产品素材最多 24 组。")
    return
  }
  const held = shots.slice(0, 12)
  list.push({
    id: uid(prefix),
    name: "",
    note: "",
    gender: "",
    ratio: "",
    image: held[0],
    images: held,
  })
  enteringShots = new Set(held.map((image) => image.path))
  render()
  queueSave()
  if (shots.length > held.length) showToast("这一组最多 12 张图。多出来的没有放进来。")
}

function bindSectionDrop(section, kind) {
  if (!section) return
  const markDrop = (on) => {
    section.classList.toggle("over", on)
    const empty = section.querySelector(".cast-empty-drop")
    if (empty) empty.classList.toggle("is-drop", on)
  }
  section.addEventListener("dragover", (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    markDrop(true)
  })
  section.addEventListener("dragleave", (event) => {
    if (section.contains(event.relatedTarget)) return
    markDrop(false)
  })
  section.addEventListener("drop", async (event) => {
    event.preventDefault()
    markDrop(false)
    if (!draft) return
    const paths = referenceDropPaths(event.dataTransfer)
    if (!paths.length) {
      showToast("把图片拖到这里。")
      return
    }
    const list = kind === "person" ? draft.characters : kind === "place" ? draft.scenes : draft.products
    const prefix = kind === "person" ? "person" : kind === "place" ? "place" : "product"
    try {
      const images = await window.pianxi.importScriptImages(draft.id, paths)
      if (images.length) takeCastGroup(list, images, prefix)
    } catch (error) {
      showToast(spokenError(error))
    }
  })
}

function segmentTops() {
  const before = new Map()
  for (const card of segmentsNode.querySelectorAll(".segment")) {
    if (!card.dataset.id || card.classList.contains("is-leaving")) continue
    before.set(card.dataset.id, card.getBoundingClientRect().top)
  }
  return before
}

function settleSegments(before) {
  if (!before || motionReduced()) return
  const moving = []
  for (const card of segmentsNode.querySelectorAll(".segment")) {
    if (card.classList.contains("is-entering")) continue
    const prev = before.get(card.dataset.id)
    if (prev == null) continue
    const dy = prev - card.getBoundingClientRect().top
    if (Math.abs(dy) < 1) continue
    card.style.transition = "none"
    card.style.transform = `translateY(${dy}px)`
    moving.push(card)
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      for (const card of moving) {
        card.style.transition = "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)"
        card.style.transform = ""
      }
      window.setTimeout(() => {
        for (const card of moving) {
          card.style.transition = ""
          card.style.transform = ""
        }
      }, 360)
    })
  })
}

function dismissSegment(card) {
  if (!card || motionReduced()) return Promise.resolve()
  card.classList.add("is-leaving")
  return new Promise((resolve) => {
    let done = false
    function finish(event) {
      if (event && event.target !== card) return
      if (event && event.propertyName !== "opacity") return
      if (done) return
      done = true
      card.removeEventListener("transitionend", finish)
      resolve()
    }
    card.addEventListener("transitionend", finish)
    window.setTimeout(finish, 320)
  })
}

function render() {
  closeConfirmPop()
  closeGeneratePreview()
  closeRestore()
  closeMentionMenu()
  titleNode.textContent = draft.title || "片子"
  document.title = `口播编辑 · ${draft.title || "片子"}`
  summaryNode.hidden = true
  summaryNode.textContent = ""
  document.querySelector("#open-analysis").hidden = !!draft.blank
  document.querySelector("#add-segment").hidden = false
  document.querySelector("#whole-bar").hidden = false
  paintEmpty("还没有口播稿", true)
  renderCast(draft.characters, charactersNode, "人物")
  renderCast(draft.scenes, scenesNode, "场景")
  renderProducts()
  const arriveId = enteringSegmentId
  const showEmpty = revealEmpty && draft.segments.length === 0
  enteringSegmentId = ""
  revealEmpty = false
  segmentsNode.classList.remove("is-settling")
  segmentsNode.replaceChildren()
  emptyNode.hidden = draft.segments.length > 0
  emptyNode.classList.toggle("is-entering", showEmpty)
  for (const [index, segment] of draft.segments.entries()) {
    const card = renderSegment(segment, index)
    if (segment.id && segment.id === arriveId) card.classList.add("is-entering")
    segmentsNode.append(card)
  }
  if (arriveId && !motionReduced()) {
    const card = segmentsNode.querySelector(".segment.is-entering")
    if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }
  markStuckSections()
  enteringShots = new Set()
}

function unfoldSection(node) {
  const section = node && node.closest("section")
  if (!section) return
  section.classList.remove("is-folded")
  const toggle = section.querySelector(".fold-toggle")
  if (toggle) toggle.setAttribute("aria-expanded", "true")
}

function addCast(list) {
  if (!draft) return
  const container = list === draft.characters ? charactersNode : list === draft.scenes ? scenesNode : productsNode
  const prefix = list === draft.characters ? "person" : list === draft.scenes ? "place" : "product"
  unfoldSection(container)
  list.push({ id: uid(prefix), name: "", note: "", gender: "", ratio: "", image: null, images: [] })
  render()
  queueSave()
  const field = container.querySelector(".cast-card:last-child input")
  if (field) field.focus()
}

const scriptBar = document.querySelector(".script-bar")
function syncScriptBarHeight() {
  document.documentElement.style.setProperty("--script-bar-h", `${scriptBar.getBoundingClientRect().height}px`)
}
syncScriptBarHeight()
new ResizeObserver(syncScriptBarHeight).observe(scriptBar)

const castRail = document.querySelector(".script-layout > aside")
function markStuckSections() {
  const rail = castRail.getBoundingClientRect()
  const edge = rail.top + 1
  for (const head of castRail.querySelectorAll(".section-head")) {
    const section = head.closest("section")
    const headBox = head.getBoundingClientRect()
    const sectionBox = section.getBoundingClientRect()
    const expanded = !section.classList.contains("is-folded")
    const stuck = expanded
      && castRail.scrollTop > 4
      && headBox.top <= edge + 2
      && sectionBox.top < edge
      && sectionBox.bottom > headBox.bottom + 12
    head.classList.toggle("is-stuck", stuck)
  }
}
castRail.addEventListener("scroll", markStuckSections, { passive: true })
window.addEventListener("resize", markStuckSections)
markStuckSections()

function markStuckSegments() {
  const scroller = document.querySelector("body.script main")
  if (!scroller) return
  const edge = scroller.getBoundingClientRect().top
  for (const head of document.querySelectorAll(".segment-time")) {
    const card = head.closest(".segment")
    if (!card) continue
    const headBox = head.getBoundingClientRect()
    const cardBox = card.getBoundingClientRect()
    const stuck = cardBox.top < edge - 1 && headBox.top <= edge + 1 && cardBox.bottom > headBox.bottom + 8
    head.classList.toggle("is-stuck", stuck)
  }
}
window.addEventListener("scroll", markStuckSegments, { passive: true })
const scriptMain = document.querySelector("body.script main")
if (scriptMain) scriptMain.addEventListener("scroll", markStuckSegments, { passive: true })
window.addEventListener("resize", markStuckSegments)
markStuckSegments()

document.querySelector(".script-layout > aside").addEventListener("click", (event) => {
  const toggle = event.target.closest(".fold-toggle")
  if (!toggle || event.target.closest("#add-character, #add-scene, #add-product")) return
  const section = toggle.closest("section")
  const folded = section.classList.toggle("is-folded")
  toggle.setAttribute("aria-expanded", folded ? "false" : "true")
  markStuckSections()
})

document.querySelector("#add-character").addEventListener("click", () => addCast(draft.characters))
document.querySelector("#add-scene").addEventListener("click", () => addCast(draft.scenes))
document.querySelector("#add-product").addEventListener("click", () => addCast(draft.products))
bindSectionDrop(productSection, "product")
bindSectionDrop(document.querySelector("#character-section"), "person")
bindSectionDrop(document.querySelector("#scene-section"), "place")
function closeRestore() {
  if (restorePanel) restorePanel.remove()
  restorePanel = null
}

function openRestore() {
  closeConfirmPop()
  closeGeneratePreview()
  closeRestore()
  const saves = Array.isArray(draft.saves) ? draft.saves : []
  const overlay = document.createElement("div")
  overlay.className = "restore-panel"
  const card = document.createElement("div")
  card.className = "restore-card"
  const head = document.createElement("div")
  head.className = "restore-head"
  head.append(fieldTitle("还原", "删除人物、场景、素材或口播后，要点保存才会写下来。没保存就离开，下次进来还会回到原来的位置。"))
  card.append(head)

  if (draft.hasAnalysis) {
    const row = document.createElement("div")
    row.className = "restore-action"
    const analysis = document.createElement("button")
    analysis.type = "button"
    analysis.className = "restore-choice"
    analysis.textContent = "从分析界面还原"
    analysis.addEventListener("click", () => {
      askBefore(analysis, "用分析时的内容整份换回来？现在没保存的改动会丢掉。", "还原", () => applyRestore("analysis"))
    })
    const tip = fieldTitle("", "分析还在的话，用当时的人物、场景、素材和口播整份换回来。")
    row.append(analysis, tip.querySelector(".page-tip"))
    card.append(row)
  } else {
    const empty = document.createElement("p")
    empty.textContent = draft.blank ? "这次是从零搭建的，没有分析可以还原。" : "这次没有可还原的分析。"
    card.append(empty)
  }

  card.append(fieldTitle("保存记录", "点保存之后，这里会按时间留下每一次改动。"))
  if (!saves.length) {
    card.append(listEmpty("save", "还没有保存记录。"))
  } else {
    const list = document.createElement("div")
    list.className = "restore-list"
    for (const entry of saves) {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "restore-choice"
      button.textContent = entry.title
      button.addEventListener("click", () => {
        askBefore(button, `按「${entry.title}」还原？现在没保存的改动会丢掉。`, "还原", () => applyRestore(entry.id))
      })
      list.append(button)
    }
    card.append(list)
  }

  const close = document.createElement("button")
  close.type = "button"
  close.className = "ghost"
  close.textContent = "关闭"
  close.addEventListener("click", closeRestore)
  card.append(close)
  overlay.append(card)
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeRestore()
  })
  document.body.append(overlay)
  restorePanel = overlay
  requestAnimationFrame(() => overlay.classList.add("is-open"))
}

async function applyRestore(which) {
  if (!draft) return
  clearTimeout(saveTimer)
  closeRestore()
  const job = draft.id
  setState("正在还原…")
  const run = async () => {
    const loaded = await window.pianxi.restoreScript(job, which)
    if (!loaded) throw new Error("没有还原回来。")
    openDraft(loaded)
    setState("已还原")
  }
  saveChain = saveChain.then(run, run)
  try {
    await saveChain
  } catch (error) {
    setState(error.message || "没有还原回来")
    showToast(error.message || "没有还原回来。")
  }
}

document.querySelector("#save").addEventListener("click", () => {
  clearTimeout(saveTimer)
  persist(true)
})
document.querySelector("#restore").addEventListener("click", () => {
  if (!draft) return
  if (restorePanel) closeRestore()
  else openRestore()
})
document.querySelector("#open-analysis").addEventListener("click", async () => {
  if (!draft) return
  clearTimeout(saveTimer)
  await persist(false)
  location.assign(pageHref("analysis", { job: draft.id }))
})
window.pianxiFlush = async function flushBeforeLeave() {
  clearTimeout(saveTimer)
  if (draft) await persist(false)
}
window.addEventListener("pagehide", () => {
  clearTimeout(saveTimer)
  if (draft) window.pianxi.saveScript(draft.id, payload(), false)
})
document.querySelector("#frame-close").addEventListener("click", closeFrame)
document.querySelector("#frame-prev").addEventListener("click", () => stepFrame(-1))
document.querySelector("#frame-next").addEventListener("click", () => stepFrame(1))
frameOverlay.addEventListener("click", (event) => {
  if (event.target === frameOverlay) closeFrame()
})
document.addEventListener("keydown", (event) => {
  if (frameOverlay.hidden) return
  if (event.key === "Escape") closeFrame()
  if (event.key === "ArrowLeft") {
    event.preventDefault()
    stepFrame(-1)
  }
  if (event.key === "ArrowRight") {
    event.preventDefault()
    stepFrame(1)
  }
})

function showPieceError(message) {
  const node = document.querySelector("#piece-error")
  const text = String(message || "")
    .replace(/^Error invoking remote method '[^']+':\s*/i, "")
    .replace(/^Error:\s*/i, "")
    .trim()
  if (!node) return
  if (!text) {
    node.hidden = true
    node.classList.remove("is-entering")
    return
  }
  const info = explainAnalyzeError(text)
  showToast(info.toast)
  node.querySelector("strong").textContent = info.title
  node.querySelector("p").textContent = info.detail
  node.hidden = false
  node.classList.remove("is-entering")
  if (!motionReduced()) {
    void node.offsetWidth
    node.classList.add("is-entering")
  }
}

function extractVideoUrl(text) {
  const raw = String(text || "").trim()
  if (!raw) return ""
  const found = raw.match(/https?:\/\/[^\s<>"'，。！？、]+/gi) || []
  const cleaned = found.map((item) => item.replace(/[)）】\],.。;；]+$/g, ""))
  const preferred = cleaned.find((item) => /douyin\.com|iesdouyin\.com|tiktok\.com/i.test(item))
  if (preferred || cleaned[0]) return preferred || cleaned[0]
  const bare = raw.match(/(?:v|www)\.douyin\.com\/[A-Za-z0-9_\-/]+/i)
  return bare ? `https://${bare[0]}` : ""
}

function explainAnalyzeError(message) {
  const text = String(message || "")
  if (/没有视频链接|没有找到链接/.test(text)) {
    return {
      toast: "这段文案里没有视频链接。",
      title: "分享文案里要能找到网址",
      detail: "整段分享可以直接贴。里面需要有一条 https 开头的网址，多半是 https://v.douyin.com/……。分析前会把这条网址抽出来。如果只剩口令、没有网址，就换一条带链接的分享，或把已经下载的视频拖到下面。",
    }
  }
  if (/抽帧的文件夹|抽帧/.test(text)) {
    return {
      toast: "抽帧停住了。",
      title: "视频已经下好，抽帧没有做完",
      detail: "原片已经拿到。抽帧这一步停住了，再点一次分析即可，不用重新找链接。",
    }
  }
  if (/没有找到原片|没有找到声音|下到一半|视频页没有打开|没有画面|但打不开/.test(text)) {
    return {
      toast: "页面里没有把原片拿下来。",
      title: "已经打开视频页，原片没下完",
      detail: `${text}可以再点一次分析。还是不行的话，把视频先下到电脑，再拖进下面。`,
    }
  }
  if (/拒绝了下载|cookies|403/.test(text)) {
    return {
      toast: "抖音没有把视频放出来。",
      title: "链接已经抽出来了，是下载被拒绝",
      detail: "分享文案里的网址已经抽成 https 链接，这一步没有停。抖音返回 403，要浏览器里一份新的 cookies 才能下，不一定要登录。现在这条下载不带浏览器 cookies，所以会停在这里。把视频先下到电脑，再拖进下面，就可以继续分析。",
    }
  }
  if (/不支持直接下载|下不了/.test(text)) {
    return {
      toast: "这条链接不能直接下载。",
      title: "这条链接下不了视频",
      detail: "确认抽出来的是视频页链接，不是个人主页、图文或口令。可以换一条视频分享再试，也可以先把视频下到电脑，再拖进下面的区域。",
    }
  }
  if (/网络没有连上/.test(text)) {
    return {
      toast: "网络没有连上。",
      title: "这次没能连上下载",
      detail: "先看电脑能不能打开网页，再点一次分析。链接不用改。如果网络正常还是失败，把视频下好后拖进来。",
    }
  }
  if (/等太久/.test(text)) {
    return {
      toast: "这一步等太久了。",
      title: "下载或分析超时",
      detail: "可以原样再试一次。如果连续超时，把视频先下到本地，再拖进下面，就不用走链接下载。",
    }
  }
  if (/找不到分析组件|找不到 Hypit/.test(text)) {
    return {
      toast: "没有找到分析组件。",
      title: "分析组件没有装好",
      detail: "分析用的组件应该随应用一起装上。重新安装应用后再试。链接不用改。",
    }
  }
  if (/端口被占用/.test(text)) {
    return {
      toast: "本地转写的端口被占用了。",
      title: "转写服务暂时开不起来",
      detail: "等一会儿再点分析。不用改链接，也不用重新拖视频。",
    }
  }
  if (/没有找到视频文件/.test(text)) {
    return {
      toast: "没有找到视频文件。",
      title: "视频没有放进来",
      detail: "把已经下好的视频拖进下面的区域，或重新选择文件后再分析。",
    }
  }
  return {
    toast: "分析没有完成。",
    title: "这次分析停住了",
    detail: "可以换一条带 https 链接的视频分享再试，或把已经下好的视频拖进下面。如果贴的是一整段分享，确认里面有 https://v.douyin.com 这样的网址，不要只留口令。",
  }
}

function startPiece() {
  document.body.classList.add("piece-start")
  titleNode.textContent = "分析已有成片"
  document.title = "口播编辑 · 分析已有成片"
  summaryNode.hidden = true
  document.querySelector("#open-analysis").hidden = true
  document.querySelector("#restore").hidden = true
  document.querySelector("#save").hidden = true
  document.querySelector("#piece-intake").hidden = false
  saveState.textContent = ""
  const drop = document.querySelector("#piece-drop")
  const dropVideo = document.querySelector("#piece-drop-video")
  const dropEmpty = document.querySelector("#piece-drop-empty")
  const dropName = document.querySelector("#piece-drop-name")
  const fileInput = document.querySelector("#piece-file")
  const analyzeFile = document.querySelector("#piece-analyze-file")
  const reselect = document.querySelector("#piece-reselect")
  const analyzeUrl = document.querySelector("#piece-analyze-url")
  let pendingPath = ""
  let pendingUrl = ""

  function stage(file) {
    const filePath = window.pianxi.pathForFile(file)
    if (!filePath) {
      showPieceError("没有拿到这个视频的路径。")
      return
    }
    showPieceError("")
    if (pendingUrl) URL.revokeObjectURL(pendingUrl)
    pendingPath = filePath
    pendingUrl = URL.createObjectURL(file)
    drop.classList.add("has-file")
    dropEmpty.hidden = true
    dropVideo.hidden = false
    dropVideo.src = pendingUrl
    dropName.hidden = false
    dropName.textContent = file.name
    analyzeFile.hidden = false
    reselect.hidden = false
  }

  function guardAnalyze(kind) {
    const name = document.querySelector("#piece-name").value.trim()
    const url = document.querySelector("#piece-url").value.trim()
    const missingName = !name
    const missingUrl = kind === "url" && !url
    const missingFile = kind === "file" && !pendingPath
    if (missingName && missingUrl) {
      showToast("先给这条片子起个名字，再粘贴链接。")
      document.querySelector("#piece-name").focus()
      return false
    }
    if (missingName) {
      showToast("先给这条片子起个名字。")
      document.querySelector("#piece-name").focus()
      return false
    }
    if (missingUrl) {
      showToast("先粘贴链接。")
      document.querySelector("#piece-url").focus()
      return false
    }
    if (missingFile) {
      showToast("先把视频放进来。")
      return false
    }
    return true
  }

  const pieceProgress = mountAnalysisProgress(document.querySelector("#piece-progress"))

  async function run(input) {
    showPieceError("")
    analyzeUrl.disabled = true
    analyzeFile.disabled = true
    pieceProgress.reset(!!input.url)
    try {
      const record = await window.pianxi.analyze({
        ...input,
        name: document.querySelector("#piece-name").value.trim(),
      })
      pieceProgress.finish()
      location.replace(pageHref("analysis", { job: record.id }))
    } catch (error) {
      pieceProgress.hide()
      showPieceError((error && error.message) || "分析没有完成。")
      analyzeUrl.disabled = false
      analyzeFile.disabled = false
    }
  }

  window.pianxi.onProgress((event) => pieceProgress.update(event))
  document.querySelector("#piece-url").addEventListener("input", () => showPieceError(""))
  analyzeUrl.addEventListener("click", () => {
    if (!guardAnalyze("url")) return
    const url = extractVideoUrl(document.querySelector("#piece-url").value)
    if (!url) {
      showPieceError("这段文案里没有视频链接。")
      document.querySelector("#piece-url").focus()
      return
    }
    document.querySelector("#piece-url").value = url
    run({ url })
  })
  analyzeFile.addEventListener("click", () => {
    if (!guardAnalyze("file")) return
    run({ filePath: pendingPath })
  })
  reselect.addEventListener("click", () => {
    fileInput.value = ""
    fileInput.click()
  })
  drop.addEventListener("click", (event) => {
    if (event.target.closest("video")) return
    fileInput.click()
  })
  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0]
    fileInput.value = ""
    if (file) stage(file)
  })
  drop.addEventListener("dragover", (event) => {
    event.preventDefault()
    drop.classList.add("over")
  })
  drop.addEventListener("dragleave", () => drop.classList.remove("over"))
  drop.addEventListener("drop", (event) => {
    event.preventDefault()
    drop.classList.remove("over")
    const file = event.dataTransfer.files[0]
    if (file) stage(file)
  })
}

document.querySelector("#add-segment").addEventListener("click", () => {
  if (!draft) return
  const last = draft.segments[draft.segments.length - 1]
  const start = last && last.end != null ? Number(last.end) || 0 : draft.segments.length
  const id = uid("segment")
  const before = segmentTops()
  enteringSegmentId = id
  draft.segments.push({
    id,
    start,
    end: null,
    heard: "",
    script: "",
    story: "",
    visual: "",
    original: null,
    images: [],
  })
  render()
  settleSegments(before)
  queueSave()
})

const wholeFilm = document.querySelector("#whole-film")
const wholePromptField = document.querySelector("#whole-prompt")
const wholeFilmGo = document.querySelector("#whole-film-go")
const wholeFilmPolish = document.querySelector("#whole-film-polish")
const wholeFilmSave = document.querySelector("#whole-film-save")
const wholeFilmDirty = document.querySelector("#whole-film-dirty")
const wholeFilmDirtySave = document.querySelector("#whole-film-dirty-save")
const wholeFilmStatus = document.querySelector("#whole-film-status")
const wholeFilmPlayer = document.querySelector("#whole-film-player")
const wholeFilmVersions = document.querySelector("#whole-film-versions")
const wholeFilmRoleList = document.querySelector("#whole-film-role-list")
bindMentionField(wholePromptField)
let filmBusy = false
let promptVersions = []
let currentPromptId = ""
let promptBaseline = ""
const pickedPromptIds = new Set()

function markPromptClean(text) {
  promptBaseline = String(text == null ? wholePromptField.value : text)
  syncPromptDirty()
}

function promptIsDirty() {
  return wholePromptField.value !== promptBaseline
}

function syncPromptDirty() {
  if (!wholeFilmDirty) return
  const dirty = !filmBusy && promptIsDirty()
  const wasHidden = wholeFilmDirty.hidden
  wholeFilmDirty.hidden = !dirty
  if (dirty && wasHidden && !motionReduced()) {
    wholeFilmDirty.classList.remove("is-entering")
    void wholeFilmDirty.offsetWidth
    wholeFilmDirty.classList.add("is-entering")
  } else if (!dirty) {
    wholeFilmDirty.classList.remove("is-entering")
  }
  if (wholeFilmDirtySave) wholeFilmDirtySave.disabled = filmBusy || !dirty
  if (typeof mountIcons === "function") mountIcons(wholeFilmDirty)
}

function filmShape() {
  const width = Number(draft && draft.width) || 0
  const height = Number(draft && draft.height) || 0
  if (width && height && width > height * 1.15) return "16:9"
  if (width && height && Math.abs(width - height) / Math.max(width, height) < 0.08) return "1:1"
  return "9:16"
}

function filmShapeLabel(ratio) {
  if (ratio === "16:9") return "横版 16:9"
  if (ratio === "1:1") return "方图 1:1"
  return "竖版 9:16"
}

function galleryShots(item) {
  const shots = []
  const seen = new Set()
  const add = (image) => {
    if (!image || !image.path || seen.has(image.path)) return
    seen.add(image.path)
    shots.push(image)
  }
  for (const image of Array.isArray(item && item.images) ? item.images : []) add(image)
  add(item && item.image)
  return shots
}

function mentionRefs(item) {
  if (item.kind === "asset") {
    return [{
      type: "asset",
      id: item.assetId,
      label: item.label,
      detail: item.note || "",
    }]
  }
  if (item.kind === "look") {
    return [{
      type: "asset",
      id: item.assetId,
      label: item.name || item.label,
      detail: `固定的图像${cnOrdinal(item.lookIndex || 0)}`,
      name: item.name || item.label,
    }]
  }
  if (item.kind === "voice") {
    return [{
      type: "voice",
      id: item.voiceAssetId,
      label: item.name || item.label,
      name: item.name || item.label,
      detail: "音色",
    }]
  }
  if (item.kind === "role") {
    const looks = (Array.isArray(item.looks) ? item.looks : []).filter((look) => look && look.assetId)
    const faces = looks.length ? looks : (item.assetId ? [{ assetId: item.assetId }] : [])
    const refs = faces.map((look, index) => ({
      type: "asset",
      id: look.assetId,
      label: item.name || item.label,
      detail: faces.length > 1 ? `同一人的第 ${index + 1} 组` : "固定角色",
      name: item.name || item.label,
    }))
    if (item.voiceAssetId) {
      refs.push({
        type: "voice",
        id: item.voiceAssetId,
        label: item.name || item.label,
        name: item.name || item.label,
        detail: "音色",
      })
    }
    return refs
  }
  if (item.kind === "shot" && item.image && item.image.path) {
    return [{
      type: "job",
      path: item.image.path,
      kind: "产品素材",
      label: item.name || item.label,
      detail: item.note || "",
      shot: (item.shotIndex || 0) + 1,
      total: item.shotTotal || 1,
    }]
  }
  if (item.kind === "placeshot" && item.image && item.image.path) {
    return [{
      type: "job",
      path: item.image.path,
      kind: "场景",
      label: item.name || item.label,
      detail: item.note || "",
      shot: (item.shotIndex || 0) + 1,
      total: item.shotTotal || 1,
    }]
  }
  if (item.kind === "personshot" && item.image && item.image.path) {
    return [{
      type: "job",
      path: item.image.path,
      kind: "人物",
      label: item.name || item.label,
      detail: item.note || "",
      shot: (item.shotIndex || 0) + 1,
      total: item.shotTotal || 1,
    }]
  }
  if (item.kind === "person") {
    const shots = galleryShots(item)
    return shots.map((image, index) => ({
      type: "job",
      path: image.path,
      kind: "人物",
      label: item.label,
      detail: item.note || "",
      shot: index + 1,
      total: shots.length,
    }))
  }
  if (item.kind === "product") {
    const shots = galleryShots(item)
    return shots.map((image, index) => ({
      type: "job",
      path: image.path,
      kind: "产品素材",
      label: item.label,
      detail: item.note || "",
      shot: index + 1,
      total: shots.length,
    }))
  }
  if (item.kind === "place") {
    const shots = galleryShots(item)
    return shots.map((image, index) => ({
      type: "job",
      path: image.path,
      kind: "场景",
      label: item.label,
      detail: item.note || "",
      shot: index + 1,
      total: shots.length,
    }))
  }
  if (item.image && item.image.path) {
    const kind = item.kind === "person" ? "人物" : "产品素材"
    return [{
      type: "job",
      path: item.image.path,
      kind,
      label: item.label,
      detail: item.note || "",
    }]
  }
  return []
}

const FILM_IMAGE_CAP = 10
const filmPreparedCache = new Map()

function filmRefProtected(ref) {
  if (!ref || ref.type === "voice" || ref.type === "asset") return true
  const label = String(ref.label || "")
  const detail = String(ref.detail || "")
  if (label === "上一镜" || /最后一帧/.test(detail)) return true
  if (/衔接[一二]/.test(label) || /结尾往前/.test(detail)) return true
  return false
}

function shuffleFilmRefs(list) {
  const next = list.slice()
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    const hold = next[index]
    next[index] = next[swap]
    next[swap] = hold
  }
  return next
}

function rewriteFilmMentions(text, kept, dropped) {
  let next = String(text || "")
  const images = [...kept, ...dropped].filter((ref) => ref && ref.type !== "voice")
  const voices = kept.filter((ref) => ref && ref.type === "voice")
  const imageSlots = [...new Set(images.map((ref) => ref.prevSlot || ref.slot).filter(Boolean))].sort((a, b) => b - a)
  const voiceSlots = [...new Set(voices.map((ref) => ref.prevSlot || ref.slot).filter(Boolean))].sort((a, b) => b - a)
  for (const slot of imageSlots) next = next.replace(new RegExp(`@图像${slot}(?!\\d)`, "g"), `@@图像${slot}@@`)
  for (const slot of voiceSlots) next = next.replace(new RegExp(`@音频${slot}(?!\\d)`, "g"), `@@音频${slot}@@`)
  for (const ref of dropped.filter((item) => item && item.type !== "voice")) {
    next = next.replace(new RegExp(`@@图像${ref.slot}@@`, "g"), String(ref.label || "").trim())
  }
  for (const ref of kept.filter((item) => item && item.type !== "voice")) {
    next = next.replace(new RegExp(`@@图像${ref.prevSlot || ref.slot}@@`, "g"), `@图像${ref.slot}`)
  }
  for (const ref of voices) {
    next = next.replace(new RegExp(`@@音频${ref.prevSlot || ref.slot}@@`, "g"), `@音频${ref.slot}`)
  }
  return next.replace(/[ \t]{2,}/g, " ").replace(/、{2,}/g, "、")
}

function capFilmSent(sent) {
  const images = sent.filter((ref) => ref.type !== "voice")
  if (images.length <= FILM_IMAGE_CAP) return { sent, dropped: [], trimmed: false }
  const keptImages = images.filter(filmRefProtected)
  const pool = images.filter((ref) => !filmRefProtected(ref))
  const room = Math.max(0, FILM_IMAGE_CAP - keptImages.length)
  const picked = shuffleFilmRefs(pool).slice(0, room)
  const keep = new Set([...keptImages.slice(0, FILM_IMAGE_CAP), ...picked])
  const dropped = images.filter((ref) => !keep.has(ref))
  let imageSlot = 0
  let voiceSlot = 0
  const next = []
  for (const ref of sent) {
    if (ref.type === "voice") {
      voiceSlot += 1
      next.push({ ...ref, prevSlot: ref.slot, slot: voiceSlot })
      continue
    }
    if (!keep.has(ref)) continue
    imageSlot += 1
    next.push({ ...ref, prevSlot: ref.slot, slot: imageSlot })
  }
  return { sent: next, dropped, trimmed: dropped.length > 0 }
}

function prepareFilmPrompt(text) {
  text = promptForFilm(text)
  const cacheKey = String(text || "")
  if (filmPreparedCache.has(cacheKey)) return filmPreparedCache.get(cacheKey)
  const items = mentionSources().slice().sort((a, b) => b.label.length - a.label.length)
  const counts = new Map()
  let scan = 0
  while (scan < text.length) {
    if (text[scan] !== "@") {
      scan += 1
      continue
    }
    const hit = items.find((item) => text.startsWith(item.label, scan + 1))
    if (!hit) {
      scan += 1
      continue
    }
    const key = `${hit.kind}:${hit.id}`
    counts.set(key, (counts.get(key) || 0) + 1)
    scan += hit.label.length + 1
  }
  const used = []
  const cursors = new Map()
  const slotsFor = (item) => {
    const key = `${item.kind}:${item.id}`
    if (!used.some((ref) => ref.key === key)) {
      let imageSlot = used.filter((ref) => ref.type !== "voice").length
      let voiceSlot = used.filter((ref) => ref.type === "voice").length
      mentionRefs(item).forEach((ref) => {
        if (ref.type === "voice") {
          if (used.some((entry) => entry.type === "voice" && entry.id === ref.id)) return
          voiceSlot += 1
          used.push({ ...ref, key, slot: voiceSlot })
        } else if (ref.type === "asset") {
          if (used.some((entry) => entry.type === "asset" && entry.id === ref.id)) return
          imageSlot += 1
          used.push({ ...ref, key, slot: imageSlot })
        } else {
          const existing = used.find((entry) => entry.path && entry.path === ref.path)
          if (existing) {
            if (!used.some((entry) => entry.key === key && entry.path === ref.path)) used.push({ ...existing, key })
            return
          }
          imageSlot += 1
          used.push({ ...ref, key, slot: imageSlot })
        }
      })
    }
    const mine = used.filter((ref) => ref.key === key)
    if (!mine.length) {
      if (item.voiceAssetId) {
        const existing = used.find((ref) => ref.type === "voice" && ref.id === item.voiceAssetId)
        if (existing) return [existing]
      }
      if (item.assetId) {
        const existing = used.find((ref) => ref.type === "asset" && ref.id === item.assetId)
        if (existing) return [existing]
      }
      return []
    }
    const voices = mine.filter((ref) => ref.type === "voice")
    const pictures = mine.filter((ref) => ref.type !== "voice")
    const times = counts.get(key) || 1
    let picked = pictures
    if (times > 1 && pictures.length > 1) {
      const cursor = cursors.get(key) || 0
      cursors.set(key, cursor + 1)
      picked = [pictures[Math.min(cursor, pictures.length - 1)]]
    }
    return [...picked, ...voices]
  }
  let out = ""
  let index = 0
  while (index < text.length) {
    if (text[index] !== "@") {
      out += text[index]
      index += 1
      continue
    }
    const hit = items.find((item) => text.startsWith(item.label, index + 1))
    if (!hit) {
      out += text[index]
      index += 1
      continue
    }
    const picked = slotsFor(hit)
    out += picked.length
      ? picked.map((ref) => ref.type === "voice" ? `@音频${ref.slot}` : `@图像${ref.slot}`).join(" ")
      : hit.label
    index += hit.label.length + 1
  }
  const takenPaths = new Set(used.map((ref) => ref.path).filter(Boolean))
  const takeCastShots = (list, kind, kindLabel, fallback) => {
    ;(Array.isArray(list) ? list : []).forEach((item, itemIndex) => {
      const shots = ensureGallery(item)
      if (!shots.length) return
      const named = items.find((entry) => entry.kind === kind && entry.id === item.id)
      const label = named ? named.label : (String(item.name || "").trim() || `${fallback}${itemIndex + 1}`)
      const detail = String(item.note || "").trim()
      shots.forEach((image, index) => {
        if (!image || !image.path || takenPaths.has(image.path)) return
        takenPaths.add(image.path)
        const imageSlot = used.filter((ref) => ref.type !== "voice").length + 1
        used.push({
          type: "job",
          path: image.path,
          kind: kindLabel,
          label,
          detail,
          shot: index + 1,
          total: shots.length,
          key: `${kind}:${item.id}:shot:${index}`,
          slot: imageSlot,
        })
      })
    })
  }
  takeCastShots(draft.scenes, "place", "场景", "场景")
  takeCastShots(draft.products, "product", "产品素材", "产品素材")
  takeCastShots(draft.characters, "person", "人物", "人物")
  const seenSent = new Set()
  const sent = used.filter((ref) => {
    const id = ref.type === "voice" ? `voice:${ref.id}` : ref.type === "asset" ? `asset:${ref.id}` : `job:${ref.path || ref.slot}`
    if (seenSent.has(id)) return false
    seenSent.add(id)
    return true
  })
  const capped = capFilmSent(sent)
  const kept = capped.sent
  out = rewriteFilmMentions(out, kept, capped.dropped)
  const silent = !textHasSpeech(out)
  const notes = kept.map((ref) => {
    if (ref.type === "voice") {
      const name = ref.name || ref.label
      return silent
        ? `@音频${ref.slot} 是「${name}」的音色。这一段原片没有台词，按画面故事里的动作和情绪来演，不要用这个声音说话，也不要复读录音里的原话。`
        : `@音频${ref.slot} 是「${name}」的音色。这个人开口就用这一段的声线，整段不要换成别的声音，也不要复读录音里的原话。`
    }
    if (ref.type === "asset") {
      const name = ref.name || ref.label
      const voice = kept.find((item) => item.type === "voice" && (item.name || item.label) === name)
      const timbre = silent
        ? "这一段原片没有台词。按画面故事里的动作和情绪来演，不要自己编出台词。"
        : voice
          ? `@图像${ref.slot} 使用 @音频${voice.slot} 的音色说话，整段不要换成别的声线。`
          : "按花括号里的台词亲口说。"
      const spoken = silent ? "" : "台词只按花括号里的字说，不要念录音里的原话。"
      return `@图像${ref.slot} 是固定角色「${name}」的脸。用方舟里已授权的素材 ID 出镜，不是商品照片。${timbre}${spoken}脸、发型和年龄保持和授权的这个人一致。`
    }
    if (ref.kind === "场景") {
      const which = ref.total > 1 ? `的第 ${ref.shot} 张` : ""
      const detail = ref.detail ? `。${ref.detail}` : ""
      return `@图像${ref.slot} 是场景「${ref.label}」${which}${detail}。这是拍摄的地方，不是商品。人物和产品放在这个场景里，空间、陈设和光线按这张照片来，不要换成别的房间，也不要用素材 ID。`
    }
    if (ref.kind === "产品素材") {
      if (ref.label === "上一镜" || /最后一帧/.test(ref.detail || "")) {
        return `@图像${ref.slot} 作为第一帧。它是上一个视频的最后一帧，不是商品图，也不是场景图。下一条从这一帧接着往下，不要重拍开头。已经在动的东西保持到这一帧为止的方向，不要反转。`
      }
      if (/衔接[一二]/.test(ref.label || "") || /结尾往前/.test(ref.detail || "")) {
        return `@图像${ref.slot} 是上一条结尾更早的一瞬间，只用来对照动作方向。传送带、转盘、人和手从这张到最后一帧往哪边动，下一段就顺着这个方向继续，不要反着来。这不是商品图，也不是场景图。`
      }
      const which = ref.shot ? `第 ${ref.shot} 张` : "这一张"
      return `@图像${ref.slot} 是商品照片，不是人物的脸。它是产品「${ref.label}」的${which}，按这张照片本身的款式、颜色和造型来，不要换成角色肖像，也不要用素材 ID。`
    }
    if (ref.kind === "人物") {
      const detail = ref.detail ? `，${ref.detail}` : ""
      return `@图像${ref.slot} 是人物「${ref.label}」的照片${detail}。按这张图片本身来，不用素材 ID。`
    }
    const detail = ref.detail ? `，${ref.detail}` : ""
    return `@图像${ref.slot} 是${ref.kind}「${ref.label}」${detail}。`
  })
  if (kept.some((ref) => ref.kind === "产品素材" && ref.total > 1)) {
    notes.push("这些是产品的真实照片。画面里的商品按对应那一张的款式、颜色和造型来，不要换成别的产品。")
  }
  if (kept.some((ref) => ref.kind === "场景")) {
    notes.push("标成场景的图是整个场景的样子，不是商品。空间、陈设和光线按这些图来，防止产生偏差，不要把场景图当成商品，也不要换成别的房间。")
  }
  if (notes.length) out = `${out.replace(/\s+$/, "")}\n\n${notes.join("\n")}`
  const prepared = {
    prompt: out.trim(),
    refs: kept.map((ref) => {
      if (ref.type === "voice") return { type: "voice", id: ref.id, label: ref.label, detail: ref.detail || "音色" }
      if (ref.type === "asset") return { type: "asset", id: ref.id, label: ref.label, detail: ref.detail || "" }
      return {
        type: "job",
        path: ref.path,
        label: ref.label,
        detail: ref.total > 1 ? `第 ${ref.shot} 张` : (ref.kind || ""),
      }
    }),
    hasPerson: kept.some((ref) => ref.kind === "人物"),
    count: kept.filter((ref) => ref.type !== "voice").length,
    voiceCount: kept.filter((ref) => ref.type === "voice").length,
    trimmed: capped.trimmed,
  }
  filmPreparedCache.set(cacheKey, prepared)
  return prepared
}

function filmExpectSeconds(length, quality) {
  const seconds = [5, 10, 15, 20, 25, 30].includes(Number(length)) ? Number(length) : 15
  const perSecond = quality === "1080p" ? 16 : 12
  return Math.max(40, seconds * perSecond)
}

let filmMeterExpect = 60
let filmMeterPhase = ""

function startFilmMeter(length, quality) {
  filmMeterExpect = filmExpectSeconds(length, quality)
  filmMeterPhase = "queued"
  WaitFrame.start(wholeFilmGo, { floor: 0.06, cap: 0.18, expect: 240, linear: true, digits: false })
}

function filmMeterRunning() {
  if (filmMeterPhase !== "queued") return
  filmMeterPhase = "running"
  WaitFrame.retarget(wholeFilmGo, { floor: 0.18, cap: 0.95, expect: filmMeterExpect, linear: true })
}

function stopFilmMeter(done) {
  filmMeterPhase = ""
  if (done) return WaitFrame.finish(wholeFilmGo)
  WaitFrame.clear(wholeFilmGo)
  return Promise.resolve()
}

function showFilmStatus(message, failed) {
  wholeFilmStatus.hidden = false
  wholeFilmStatus.classList.toggle("is-error", !!failed)
  wholeFilmStatus.classList.remove("is-entering")
  if (!motionReduced()) {
    void wholeFilmStatus.offsetWidth
    wholeFilmStatus.classList.add("is-entering")
  }
  wholeFilmStatus.textContent = message
}

function showFilmPlayer(url) {
  wholeFilmPlayer.hidden = false
  wholeFilmPlayer.classList.remove("is-entering")
  wholeFilmPlayer.src = url
  if (!motionReduced()) {
    void wholeFilmPlayer.offsetWidth
    wholeFilmPlayer.classList.add("is-entering")
  }
}

function applyPromptRecord(record) {
  promptVersions = record && Array.isArray(record.versions) ? record.versions : []
  currentPromptId = record && promptVersions.some((item) => item.id === record.current)
    ? record.current
    : (promptVersions.length ? promptVersions[promptVersions.length - 1].id : "")
}

function currentPromptVersion() {
  return promptVersions.find((item) => item.id === currentPromptId) || null
}

function pickedOptimized() {
  return promptVersions.filter((item) => item.kind === "optimized" && pickedPromptIds.has(item.id))
}

function paintPromptVersions(enterId) {
  const wasHidden = wholeFilmVersions.hidden
  wholeFilmVersions.replaceChildren()
  for (const id of [...pickedPromptIds]) {
    if (!promptVersions.some((item) => item.id === id && item.kind === "optimized")) pickedPromptIds.delete(id)
  }
  if (!promptVersions.length) {
    wholeFilmVersions.hidden = true
    wholeFilmVersions.classList.remove("is-entering")
    return
  }
  wholeFilmVersions.hidden = false
  wholeFilmVersions.classList.toggle("is-entering", wasHidden && !motionReduced())
  if (promptVersions.some((item) => item.kind === "optimized")) {
    const note = document.createElement("p")
    note.className = "whole-film-pick-note"
    note.textContent = "点一条就用这一条。改完点保存，会写回这一类型。再点别的可以多选。悬停可以删掉。"
    wholeFilmVersions.append(note)
  }
  for (const item of promptVersions) {
    const chip = document.createElement("span")
    chip.className = "prompt-chip"
    chip.dataset.promptId = item.id
    const button = document.createElement("button")
    button.type = "button"
    button.className = "prompt-chip-use"
    button.textContent = item.title
    const optimized = item.kind === "optimized"
    if (optimized) {
      const on = pickedPromptIds.has(item.id)
      button.classList.toggle("is-picked", on)
      button.setAttribute("aria-pressed", on ? "true" : "false")
    }
    if (item.id === currentPromptId) button.classList.add("is-shown")
    if (item.id === enterId && !motionReduced()) button.classList.add("is-entering")
    button.addEventListener("click", () => togglePromptVersion(item))
    chip.append(button)
    if (optimized) {
      const remove = document.createElement("button")
      remove.type = "button"
      remove.className = "prompt-chip-delete"
      remove.dataset.icon = "close"
      remove.setAttribute("aria-label", `删掉${item.title}`)
      remove.addEventListener("click", (event) => {
        event.stopPropagation()
        askDeletePrompt(remove, item)
      })
      mountIcons(remove)
      chip.append(remove)
    }
    wholeFilmVersions.append(chip)
  }
}

function paintFilmRoles() {
  if (!wholeFilmRoleList) return
  wholeFilmRoleList.replaceChildren()
  if (!castRoles.length) {
    wholeFilmRoleList.append(listEmpty("user", "还没有固定角色。到设置里加上之后，就可以在这里选用。"))
    return
  }
  const none = document.createElement("button")
  none.type = "button"
  none.className = `whole-film-role is-none${filmRoleId ? "" : " is-chosen"}`
  none.textContent = "不选"
  none.disabled = filmBusy
  none.addEventListener("click", () => chooseFilmRole(""))
  wholeFilmRoleList.append(none)
  for (const role of castRoles) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = `whole-film-role${filmRoleId === role.id ? " is-chosen" : ""}`
    button.disabled = filmBusy
    if (role.preview && role.preview.url) {
      const image = document.createElement("img")
      image.src = role.preview.url
      image.alt = ""
      button.append(image)
    } else {
      const face = document.createElement("span")
      face.className = "whole-film-role-face"
      button.append(face)
    }
    const name = document.createElement("span")
    name.textContent = role.name
    button.append(name)
    button.addEventListener("click", () => chooseFilmRole(role.id))
    wholeFilmRoleList.append(button)
  }
}

function chooseFilmRole(roleId) {
  if (filmBusy) return
  const nextId = roleId || ""
  if (nextId === filmRoleId) return
  if (!filmRoleId) filmRoleBase = wholePromptField.value
  filmRoleId = nextId
  if (filmRoleId) wholePromptField.value = applyFilmRole(filmRoleBase || wholePromptField.value, filmRoleId)
  else {
    wholePromptField.value = filmRoleBase || withoutUnaskedRole(wholePromptField.value)
    filmRoleBase = ""
  }
  paintFilmRoles()
  const current = currentPromptVersion()
  if (!filmRoleId && current && wholePromptField.value === savedPrompt(current)) markPromptClean(wholePromptField.value)
  else syncPromptDirty()
}

async function saveShownPrompt(options) {
  const quiet = !!(options && options.quiet)
  if (!draft || filmBusy) return false
  const text = promptForFilm(wholePromptField.value.trim())
  if (text && text !== wholePromptField.value.trim()) wholePromptField.value = text
  if (!text) {
    if (!quiet) showFilmStatus("提示词是空的。", true)
    return false
  }
  try {
    const current = currentPromptVersion()
    if (current) {
      if (!promptIsDirty() && current.prompt === text) {
        markPromptClean(wholePromptField.value)
        if (!quiet) showFilmStatus(`「${current.title}」没有改动。`, false)
        return true
      }
      applyPromptRecord(await window.pianxi.keepPromptVersion(draft.id, current.id, text))
      paintPromptVersions()
      markPromptClean(wholePromptField.value)
      if (!quiet) {
        const saved = currentPromptVersion()
        const label = saved && saved.title ? `「${saved.title}」` : "这一版"
        showFilmStatus(`已保存到${label}。`, false)
      }
      return true
    }
    applyPromptRecord(await window.pianxi.rememberPromptVersion(draft.id, { kind: "original", prompt: text }))
    paintPromptVersions()
    markPromptClean(wholePromptField.value)
    if (!quiet) showFilmStatus("已保存到「原稿」。", false)
    return true
  } catch (error) {
    if (!quiet) showFilmStatus(spokenError(error), true)
    return false
  }
}

async function stashShownPrompt() {
  if (!draft || filmBusy) return
  const current = currentPromptVersion()
  const text = wholePromptField.value.trim()
  if (!current || !text || !promptIsDirty()) return
  try {
    applyPromptRecord(await window.pianxi.keepPromptVersion(draft.id, current.id, text))
    markPromptClean(wholePromptField.value)
  } catch { /* 切走时留不住这一版就先切 */ }
}

async function togglePromptVersion(item) {
  if (!item || filmBusy) return
  await stashShownPrompt()
  if (item.kind === "optimized") {
    if (pickedPromptIds.has(item.id)) pickedPromptIds.delete(item.id)
    else pickedPromptIds.add(item.id)
  } else {
    pickedPromptIds.clear()
  }
  const picked = pickedOptimized()
  const focus = picked.length === 1 ? picked[0] : item
  if (focus.id === currentPromptId) {
    if (picked.length === 1) {
      fillFilmPrompt(focus)
      markPromptClean(wholePromptField.value)
    }
    paintPromptVersions()
    return
  }
  choosePromptVersion(focus.id)
}

function askDeletePrompt(anchor, item) {
  if (!item || filmBusy) return
  openConfirmPop(anchor, `删掉「${item.title}」？这一版优化提示词会去掉。`, "删掉", () => leavePromptChip(item), true)
}

function leavePromptChip(item) {
  const chip = wholeFilmVersions.querySelector(`[data-prompt-id="${item.id}"]`)
  const finish = () => dropPromptVersion(item)
  if (!chip || motionReduced()) {
    finish()
    return
  }
  chip.classList.add("is-leaving")
  let done = false
  function end(event) {
    if (event && event.target !== chip) return
    if (event && event.propertyName !== "opacity") return
    if (done) return
    done = true
    chip.removeEventListener("transitionend", end)
    finish()
  }
  chip.addEventListener("transitionend", end)
  window.setTimeout(end, 400)
}

async function dropPromptVersion(item) {
  if (!draft) return
  try {
    applyPromptRecord(await window.pianxi.forgetPromptVersion(draft.id, item.id))
  } catch (error) {
    showFilmStatus(spokenError(error), true)
    paintPromptVersions()
    return
  }
  pickedPromptIds.delete(item.id)
  const current = currentPromptVersion()
  fillFilmPrompt(current)
  markPromptClean(wholePromptField.value)
  paintPromptVersions()
  showFilmStatus(`已删掉「${item.title}」。`, false)
}

async function choosePromptVersion(versionId) {
  if (!draft || filmBusy || versionId === currentPromptId) return
  await stashShownPrompt()
  try {
    applyPromptRecord(await window.pianxi.usePromptVersion(draft.id, versionId))
  } catch (error) {
    showFilmStatus(spokenError(error), true)
    return
  }
  const item = currentPromptVersion()
  if (item) fillFilmPrompt(item)
  markPromptClean(wholePromptField.value)
  paintPromptVersions()
}

async function promptsForSend() {
  await saveShownPrompt({ quiet: true })
  const text = promptForFilm(wholePromptField.value.trim())
  const picked = promptVersions.filter((item) => item.kind === "optimized" && pickedPromptIds.has(item.id))
  if (picked.length) return picked.map((item) => ({ title: item.title, prompt: promptForFilm(item.prompt) }))
  const used = currentPromptVersion()
  return [{ title: used ? used.title : "", prompt: promptForFilm(used ? used.prompt : text) }]
}

async function openWholeFilm() {
  if (!draft) return
  closeConfirmPop()
  closeMentionMenu()
  await refreshCastRoles()
  try {
    applyPromptRecord(await window.pianxi.loadPromptVersions(draft.id))
  } catch {
    applyPromptRecord(null)
  }
  pickedPromptIds.clear()
  filmRoleId = ""
  filmRoleBase = ""
  const current = currentPromptVersion()
  fillFilmPrompt(current)
  if (!current || current.kind === "original") {
    wholePromptField.value = syncPromptFromDraft(wholePromptField.value)
  }
  markPromptClean(wholePromptField.value)
  paintFilmRoles()
  paintPromptVersions()
  if (!filmBusy) {
    wholeFilmStatus.hidden = true
    wholeFilmStatus.textContent = ""
    wholeFilmStatus.classList.remove("is-error", "is-entering")
  }
  openDialog(wholeFilm)
  wholePromptField.focus()
  const end = wholePromptField.value.length
  wholePromptField.setSelectionRange(end, end)
}

async function runWholeFilms(seconds, items, resolution, ratio) {
  if (!draft || filmBusy) return
  const length = [5, 10, 15, 20, 25, 30].includes(Number(seconds)) ? Number(seconds) : 15
  const quality = ["480p", "720p", "1080p"].includes(resolution) ? resolution : "720p"
  const frame = ratio === "16:9" || ratio === "1:1" ? ratio : "9:16"
  const queue = (Array.isArray(items) ? items : []).filter((item) => item && String(item.prompt || "").trim())
  if (!queue.length) {
    showFilmStatus("提示词是空的。", true)
    return
  }
  filmBusy = true
  wholeFilmGo.disabled = true
  wholeFilmPolish.disabled = true
  if (wholeFilmSave) wholeFilmSave.disabled = true
  wholePromptField.disabled = true
  paintFilmRoles()
  syncPromptDirty()
  const finished = []
  const missed = []
  let lastError = ""
  try {
    await refreshCastRoles()
    if (queue.length > 1) {
      showFilmStatus(`正在把 ${queue.length} 条一起提交。`, false)
      const ready = []
      queue.forEach((item, index) => {
        const title = item.title || ""
        const prepared = prepareFilmPrompt(item.prompt)
        if (!prepared.prompt) {
          missed.push(title || `第 ${index + 1} 条`)
          return
        }
        ready.push({ title, prepared })
      })
      const results = await Promise.all(ready.map(async (item) => {
        try {
          await window.pianxi.generateFilm(draft.id, {
            prompt: ensureSpoken(item.prepared.prompt).replace("整段时长控制在 30 秒以内", `整段时长 ${length} 秒`),
            refs: item.prepared.refs,
            ratio: frame,
            duration: length,
            resolution: quality,
            name: draft.title || "",
            version: item.title || "",
            seedPath: filmContinue && filmContinue.seedPath || "",
            parentId: filmContinue && filmContinue.taskId || "",
            wait: false,
          })
          return { ok: true, title: item.title }
        } catch (error) {
          return {
            ok: false,
            title: item.title,
            error: spokenError(error).replace("图没有生成。可以再试一次。", "视频没有生成。可以再试一次。"),
          }
        }
      }))
      results.forEach((item) => {
        if (item.ok) finished.push(item.title)
        else {
          lastError = item.error || lastError
          missed.push(item.title || item.error)
        }
      })
    } else {
    for (let index = 0; index < queue.length; index += 1) {
      const item = queue[index]
      const title = item.title || ""
      try {
        const prepared = prepareFilmPrompt(item.prompt)
        if (!prepared.prompt) {
          missed.push(title || `第 ${index + 1} 条`)
          continue
        }
        const head = title ? `正在用「${title}」` : "正在"
        showFilmStatus(`${head}提交 ${length} 秒、${quality}、${filmShapeLabel(frame)} 的整段视频。`, false)
        startFilmMeter(length, quality)
        const film = await window.pianxi.generateFilm(draft.id, {
          prompt: ensureSpoken(prepared.prompt).replace("整段时长控制在 30 秒以内", `整段时长 ${length} 秒`),
          refs: prepared.refs,
          ratio: frame,
          duration: length,
          resolution: quality,
          name: draft.title || "",
          version: title || "",
          seedPath: filmContinue && filmContinue.seedPath || "",
          parentId: filmContinue && filmContinue.taskId || "",
        })
        await stopFilmMeter(true)
        finished.push(title)
        if (film && film.url) showFilmPlayer(film.url)
      } catch (error) {
        stopFilmMeter(false)
        lastError = spokenError(error).replace("图没有生成。可以再试一次。", "视频没有生成。可以再试一次。")
        missed.push(title || lastError)
      }
    }
    }
  } finally {
    filmBusy = false
    wholeFilmGo.disabled = false
    wholeFilmPolish.disabled = false
    if (wholeFilmSave) wholeFilmSave.disabled = false
    wholePromptField.disabled = false
    paintFilmRoles()
    syncPromptDirty()
  }
  if (!finished.length) {
    showFilmStatus(lastError || "视频没有生成。可以再试一次。", true)
    if (lastError) showToast(lastError)
    return
  }
  if (queue.length > 1) {
    const sent = finished.filter(Boolean).length
    if (missed.length) {
      const message = `提交了 ${sent} 条。${missed.filter(Boolean).join("、")} 没有提交成功。`
      showFilmStatus(message, true)
      showToast(message)
      return
    }
    showFilmStatus(`已提交 ${sent} 条。每条在任务里各自生成，不用在这里等。`, false)
    showToast(`已提交 ${sent} 条，到任务里看进度。`)
    return
  }
  if (missed.length) {
    showFilmStatus(lastError || "视频没有生成。可以再试一次。", true)
    if (lastError) showToast(lastError)
    return
  }
  showFilmStatus("原片好了。到任务里校对字幕，确认后才会合成。", false)
  showToast("原片好了。到任务里校对字幕。")
}

function spokenLine(speech) {
  const clean = spokenText(String(speech || "").replace(/^[“"「{【]+|[”"」}】]+$/g, ""))
  return clean ? `台词：{${clean}}` : "台词：{}"
}

function filmKind(id) {
  return FILM_KINDS.find((item) => item.id === id) || FILM_KINDS[4]
}

const FILM_KINDS = [
  { id: "ugc", label: "UGC 种草", tip: "像普通用户随手拍的分享。真人在生活场景里试用、推荐，语气自然，不像棚拍广告。", brief: "拍成真人随手拍的种草，像用户自己在用、在推荐，口语自然，不要棚拍广告腔。" },
  { id: "commerce", label: "带货", tip: "直接卖货。先把产品亮出来，讲清卖点和适合谁，让人看完就想买。", brief: "拍成带货口播。先把产品亮出来，讲清楚卖点和适合谁，让人看完就想要。" },
  { id: "drama", label: "短剧", tip: "用一小段情节把产品演出来。有人物、冲突或转折，不是对着镜头念介绍。", brief: "拍成短剧。用人物和情节把这段话演出来，有起承转合，不要做成直白的产品介绍。" },
  { id: "demo", label: "产品演示", tip: "回答怎么用。镜头跟着步骤、细节和效果，产品比人物更清楚。", brief: "拍成产品演示。镜头跟着用法、细节和效果走，让人看清它怎么用。" },
  { id: "spoken", label: "产品口播", tip: "人对着镜头把卖点讲完，产品一直在画面里，像面对面介绍。", brief: "拍成产品口播。人对着镜头把这段话讲完，产品在画面里清楚出现。" },
  { id: "tvc", label: "TVC 广告", tip: "品牌广告片。画面精致、节奏完整，有电视广告的质感，不像随手拍。", brief: "拍成电视广告。画面精致、节奏完整，有广告片的质感，不要像随手拍。" },
  { id: "pain", label: "痛点解决", tip: "先看到没用这个产品时的麻烦，再用它把问题解决，回答为什么需要。", brief: "先让人看到没用这个产品时的麻烦，再用产品把问题解决掉。" },
  { id: "unbox", label: "开箱种草", tip: "从收到、拆开包装开始，展示第一眼和里面的东西。", brief: "从打开包装开始，逐件展示产品，像分享开箱一样推荐。" },
  { id: "react", label: "反应展示", tip: "拍使用当下的反应和前后变化，让人看见用了之后怎么样。", brief: "让人看到使用产品时的真实反应和变化，反应要看得明白。" },
]

function ensureSpoken(prompt) {
  let text = String(prompt || "")
  let lead = ""
  if (text.startsWith("出镜的人是 @")) {
    const cut = text.indexOf("\n\n")
    if (cut > 0) {
      lead = text.slice(0, cut)
      text = text.slice(cut + 2)
    }
  }
  text = text.replace(/画面里的人要按顺序亲口说出每一段话术，引号里的字一个都不要改。\n?/g, "")
  text = text.replace(/人开口的同时，画面下方出现白色字幕。字幕就是此刻正在说的这句引号里的话，一个字都不要改，不要出现别的字。\n?/g, "")
  text = text.replace(/^字幕[：:].*$/gm, "")
  text = text.replace(/\n{3,}/g, "\n\n")
  text = text.replace(/^话术[：:]\s*(.+)$/gm, (_all, speech) => spokenLine(speech))
  text = text.replace(/台词[：:]\s*\{([^{}]*)\}/g, (_all, body) => {
    const clean = spokenText(body)
    return clean ? `台词：{${clean}}` : "台词：{}"
  })
  text = text.replace(/\n{3,}/g, "\n\n")
  return lead ? `${lead}\n\n${text}` : text
}

function promptMentions(text) {
  return mentionSources()
    .map((item) => item.label)
    .filter((label) => text.includes(`@${label}`))
    .sort()
}

function sameMentions(before, after) {
  const left = promptMentions(before)
  const right = promptMentions(after)
  return left.length === right.length && left.every((label, index) => label === right[index])
}

function spokenSeconds(text) {
  const spoken = [...String(text || "").matchAll(/\{([^{}]+)\}/g)]
    .map((item) => spokenText(item[1]))
    .filter(Boolean)
    .join("")
    .replace(/[，。！？、；：,.!?;:\s“”"「」…—\-]/g, "")
  return spoken.length / 4
}

async function runPolishPrompts(kindIds, seconds, mustText) {
  if (!draft || filmBusy) return
  const length = [5, 10, 15, 20, 25, 30].includes(Number(seconds)) ? Number(seconds) : 15
  const must = String(mustText || "").replace(/\s+/g, " ").trim().slice(0, 400)
  const modes = (Array.isArray(kindIds) ? kindIds : [])
    .map((id) => FILM_KINDS.find((item) => item.id === id))
    .filter(Boolean)
  const source = promptForFilm(wholePromptField.value.trim())
  if (!source || !modes.length) {
    showFilmStatus(source ? "先选一个类型。" : "提示词是空的。", true)
    return
  }
  if (source !== wholePromptField.value.trim()) {
    wholePromptField.value = source
    markPromptClean(source)
  }
  filmBusy = true
  wholeFilmGo.disabled = true
  wholeFilmPolish.disabled = true
  if (wholeFilmSave) wholeFilmSave.disabled = true
  wholePromptField.disabled = true
  paintFilmRoles()
  syncPromptDirty()
  WaitFrame.start(wholeFilmPolish, { expect: 12 * modes.length })
  const saved = []
  const missed = []
  let keptOriginal = promptVersions.some((item) => item.kind === "original")
  try {
    for (let index = 0; index < modes.length; index += 1) {
      const mode = modes[index]
      const step = modes.length > 1 ? `第 ${index + 1}/${modes.length} 条，` : ""
      showFilmStatus(`正在${step}按「${mode.label}」优化 ${length} 秒的提示词。`, false)
      try {
        const result = await window.pianxi.optimizePrompt(source, {
          label: mode.label,
          brief: mode.brief,
          seconds: length,
          others: modes.filter((item) => item.id !== mode.id).map((item) => item.label),
          must,
        })
        const next = promptForFilm(result && result.prompt)
        if (!next || !sameMentions(source, next)) {
          missed.push(mode.label)
          continue
        }
        if (!keptOriginal && !promptVersions.length) {
          applyPromptRecord(await window.pianxi.rememberPromptVersion(draft.id, { kind: "original", prompt: source }))
          keptOriginal = true
        }
        applyPromptRecord(await window.pianxi.rememberPromptVersion(draft.id, {
          kind: "optimized",
          prompt: next,
          styleId: `${mode.id}:${length}`,
          styleLabel: `${mode.label} ${length}秒`,
        }))
        if (currentPromptId) pickedPromptIds.add(currentPromptId)
        wholePromptField.value = next
        markPromptClean(next)
        paintPromptVersions(currentPromptId)
        saved.push(currentPromptVersion() ? currentPromptVersion().title : mode.label)
      } catch {
        missed.push(mode.label)
      }
    }
    await WaitFrame.finish(wholeFilmPolish)
  } catch (error) {
    const message = spokenError(error).replace("图没有生成。可以再试一次。", "提示词没有改好。可以再试一次。")
    WaitFrame.clear(wholeFilmPolish)
    showFilmStatus(message, true)
    showToast(message)
    return
  } finally {
    filmBusy = false
    wholeFilmGo.disabled = false
    wholeFilmPolish.disabled = false
    if (wholeFilmSave) wholeFilmSave.disabled = false
    wholePromptField.disabled = false
    paintFilmRoles()
    syncPromptDirty()
  }
  if (!saved.length) {
    showFilmStatus("提示词没有改好。@ 引用需要原样留着，可以再试一次。", true)
    return
  }
  if (missed.length) {
    showFilmStatus(`已记下 ${saved.length} 条。${missed.join("、")} 没有改好。`, true)
    return
  }
  const heard = Math.round(spokenSeconds(wholePromptField.value))
  const slack = Math.max(1, Math.round(length * 0.15))
  const timed = Math.abs(heard - length) <= slack
    ? `话术大约 ${length} 秒能念完，画面跟着这段话。`
    : `按字数念起来大约 ${heard} 秒，和选的 ${length} 秒有点差。`
  if (saved.length > 1) {
    showFilmStatus(`已记下 ${saved.length} 条：${saved.join("、")}。每种的话术和画面都按自己的类型来介绍产品，话术互不重复。${timed}`, false)
    return
  }
  showFilmStatus(`已记下「${saved[0]}」。${timed}`, false)
}

function openPolishKindPop() {
  if (!draft || filmBusy) return
  closeMentionMenu()
  const source = promptForFilm(wholePromptField.value.trim())
  if (source && source !== wholePromptField.value.trim()) {
    wholePromptField.value = source
    markPromptClean(source)
  }
  if (!source) {
    showFilmStatus("提示词是空的。", true)
    return
  }
  closeConfirmPop()
  const pop = document.createElement("div")
  pop.className = "cast-confirm is-entering"
  pop.dataset.popWidth = "420"
  const text = document.createElement("p")
  const chosen = new Set()
  let chosenSeconds = 15
  let estimateToken = 0
  const lengthLabel = document.createElement("p")
  lengthLabel.className = "film-pick-label"
  lengthLabel.textContent = "时长"
  const lengths = document.createElement("div")
  lengths.className = "film-lengths"
  const lengthButtons = {}
  const kindBar = document.createElement("div")
  kindBar.className = "film-kind-bar"
  const kindLabel = document.createElement("p")
  kindLabel.className = "film-pick-label"
  kindLabel.textContent = "类型"
  const all = document.createElement("button")
  all.type = "button"
  all.className = "film-kind-all"
  all.textContent = "全选"
  const kinds = document.createElement("div")
  kinds.className = "film-kinds"
  const kindButtons = {}
  const mustLabel = document.createElement("p")
  mustLabel.className = "film-pick-label"
  mustLabel.textContent = "强制要求"
  const mustField = document.createElement("textarea")
  mustField.className = "idea-wish polish-must"
  mustField.rows = 3
  mustField.maxLength = 400
  mustField.placeholder = "例如：背景故事要有花期的生长过程；要有镜头推拉运镜"
  mustField.setAttribute("aria-label", "背景故事强制要求")
  const price = document.createElement("p")
  price.className = "film-length-price"
  price.textContent = "先选类型。"
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "取消"
  cancel.addEventListener("click", closeConfirmPop)
  const go = document.createElement("button")
  go.type = "button"
  go.textContent = "确认优化"
  go.disabled = true
  function selectedModes() {
    return FILM_KINDS.filter((item) => chosen.has(item.id))
  }
  function mustText() {
    return String(mustField.value || "").replace(/\s+/g, " ").trim().slice(0, 400)
  }
  function paintKinds() {
    const modes = selectedModes()
    for (const item of FILM_KINDS) {
      const on = chosen.has(item.id)
      kindButtons[item.id].classList.toggle("is-chosen", on)
      kindButtons[item.id].setAttribute("aria-pressed", on ? "true" : "false")
    }
    for (const seconds of [5, 10, 15, 20, 25, 30]) {
      lengthButtons[seconds].classList.toggle("is-chosen", seconds === chosenSeconds)
    }
    all.textContent = modes.length === FILM_KINDS.length ? "取消全选" : "全选"
    go.disabled = modes.length === 0
    go.textContent = modes.length > 1 ? `优化这 ${modes.length} 条` : "确认优化"
    if (!modes.length) {
      text.textContent = `先选时长，再选类型。整段话术要能在 ${chosenSeconds} 秒里念完。`
      price.textContent = "先选类型。"
      placeConfirmPop()
      return
    }
    text.textContent = modes.length === 1
      ? `按「${modes[0].label}」来写，整段大约 ${chosenSeconds} 秒念完。话术和画面都按这个类型介绍产品，各段不说重复的话。按情节配背景音乐，烘托说话的氛围。`
      : `按这 ${modes.length} 种各写一条，整段大约 ${chosenSeconds} 秒念完：${modes.map((item) => item.label).join("、")}。每种的话术和画面按自己的类型来介绍产品，各条话术不要重复。按情节配背景音乐，烘托说话的氛围。`
    const token = ++estimateToken
    price.textContent = "正在估算费用。"
    window.pianxi.estimatePrompt(source, {
      label: modes[0].label,
      brief: modes[0].brief,
      seconds: chosenSeconds,
      others: modes.slice(1).map((item) => item.label),
      must: mustText(),
    }).then((estimate) => {
      if (confirmPop !== pop || token !== estimateToken) return
      if (modes.length === 1) {
        price.textContent = `约 ${estimate.money}。确认后才会调用。`
        return
      }
      const total = Number(estimate.yuan) * modes.length
      const money = !Number.isFinite(total) || total <= 0 ? "0 元" : (total < 0.01 ? "不到 0.01 元" : `${total.toFixed(2)} 元`)
      price.textContent = `每条约 ${estimate.money}，${modes.length} 条共约 ${money}。确认后才会调用。`
    }).catch((error) => {
      if (confirmPop !== pop || token !== estimateToken) return
      price.textContent = spokenError(error)
    })
    placeConfirmPop()
  }
  for (const seconds of [5, 10, 15, 20, 25, 30]) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = `${seconds} 秒`
    button.addEventListener("click", () => {
      chosenSeconds = seconds
      paintKinds()
    })
    lengthButtons[seconds] = button
    lengths.append(button)
  }
  all.addEventListener("click", () => {
    if (chosen.size === FILM_KINDS.length) chosen.clear()
    else for (const item of FILM_KINDS) chosen.add(item.id)
    paintKinds()
  })
  for (const item of FILM_KINDS) {
    const cell = document.createElement("div")
    cell.className = "film-kind"
    const button = document.createElement("button")
    button.type = "button"
    button.className = "film-kind-pick"
    button.textContent = item.label
    button.setAttribute("aria-pressed", "false")
    button.addEventListener("click", () => {
      if (chosen.has(item.id)) chosen.delete(item.id)
      else chosen.add(item.id)
      paintKinds()
    })
    cell.append(button, fieldTitle("", item.tip).querySelector(".page-tip"))
    kindButtons[item.id] = button
    kinds.append(cell)
  }
  paintKinds()
  let mustTimer = 0
  mustField.addEventListener("input", () => {
    window.clearTimeout(mustTimer)
    mustTimer = window.setTimeout(() => {
      if (confirmPop === pop) paintKinds()
    }, 220)
    placeConfirmPop()
  })
  go.addEventListener("click", () => {
    const picked = [...chosen]
    if (!picked.length) return
    const wish = mustText()
    if (wish) rememberBriefHistory(POLISH_MUST_HISTORY_KEY, wish, 400)
    closeConfirmPop()
    runPolishPrompts(picked, chosenSeconds, wish)
  })
  choice.append(cancel, go)
  kindBar.append(kindLabel, all)
  const mustHistory = mountBriefHistory(mustField, {
    key: POLISH_MUST_HISTORY_KEY,
    maxLen: 400,
    title: "历史要求",
  })
  const body = document.createElement("div")
  body.className = "cast-confirm-body"
  body.append(text, lengthLabel, lengths, kindBar, kinds, mustLabel, mustField, mustHistory, price)
  pop.append(body, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = wholeFilmPolish
  placeConfirmPop()
  requestAnimationFrame(() => placeConfirmPop())
  pop.addEventListener("animationend", () => {
    pop.classList.remove("is-entering")
    placeConfirmPop()
  }, { once: true })
}

function openFilmLengthPop(prepared, items) {
  closeConfirmPop()
  const queue = Array.isArray(items) ? items : []
  const titles = queue.map((item) => item.title).filter(Boolean)
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  pop.dataset.popWidth = "336"
  const text = document.createElement("p")
  text.textContent = titles.length > 1
    ? `把下面 ${titles.length} 条优化提示词和各自的素材发给视频模型，各建一条生成任务。`
    : (titles[0] ? `用「${titles[0]}」生成` : "生成这一整段")
  const scroll = document.createElement("div")
  scroll.className = "film-pick-scroll"
  if (titles.length > 1) {
    const count = document.createElement("p")
    count.className = "film-pick-label"
    count.textContent = `共 ${titles.length} 条`
    const list = document.createElement("ul")
    list.className = "film-batch-list"
    for (const title of titles) {
      const row = document.createElement("li")
      row.textContent = title
      list.append(row)
    }
    scroll.append(count, list)
  }
  const shapeLabel = document.createElement("p")
  shapeLabel.className = "film-pick-label"
  shapeLabel.textContent = "画幅"
  const shapes = document.createElement("div")
  shapes.className = "film-lengths"
  const qualityLabel = document.createElement("p")
  qualityLabel.className = "film-pick-label"
  qualityLabel.textContent = "画质"
  const qualities = document.createElement("div")
  qualities.className = "film-lengths"
  const lengthLabel = document.createElement("p")
  lengthLabel.className = "film-pick-label"
  lengthLabel.textContent = "时长"
  const lengths = document.createElement("div")
  lengths.className = "film-lengths"
  const price = document.createElement("p")
  price.className = "film-length-price"
  let chosen = 15
  let quality = "720p"
  let shape = filmShape()
  const lengthButtons = {}
  const qualityButtons = {}
  const shapeButtons = {}
  const quotes = {}
  let quoteToken = 0
  function filmNote() {
    const assetCount = (prepared.refs || []).filter((ref) => ref.type === "asset").length
    const voiceCount = prepared.voiceCount || 0
    const pictures = prepared.count
      ? `${prepared.count} 张参考图会一起发出去。${prepared.trimmed ? "参考图超过 10 张，这次从人物、素材和场景里随机留下 10 张。" : ""}${assetCount ? `${assetCount} 个已授权角色按素材 ID 带上，预览图不会发出去。` : ""}`
      : (voiceCount ? "" : "这次只发文字。")
    const voice = voiceCount ? `${voiceCount} 段已授权声音会按素材 ID 带上，台词仍按花括号里的字说。` : ""
    const face = prepared.hasPerson
      ? "人物如果是原片里的真人脸，直接当参考图可能会被拒绝，拒绝一般不扣费。"
      : ""
    return [pictures, voice, face].filter(Boolean).join("")
  }
  function paint() {
    for (const seconds of [5, 10, 15, 20, 25, 30]) {
      lengthButtons[seconds].classList.toggle("is-chosen", seconds === chosen)
    }
    for (const item of ["480p", "720p", "1080p"]) {
      qualityButtons[item].classList.toggle("is-chosen", item === quality)
    }
    for (const item of ["9:16", "16:9", "1:1"]) {
      shapeButtons[item].classList.toggle("is-chosen", item === shape)
    }
    const quote = quotes[`${quality}:${chosen}`]
    const count = Math.max(1, queue.length)
    const note = count > 1 ? "每条用自己提示词里的素材。" : filmNote()
    price.textContent = quote
      ? (count > 1
        ? `${filmShapeLabel(quote.ratio)} · ${quote.resolution} · 每条约 ${quote.money}，${count} 条共约 ${(quote.yuan * count).toFixed(2)} 元。${note}`
        : `${filmShapeLabel(quote.ratio)} · ${quote.resolution} · 约 ${quote.money}。${note}`)
      : "正在估算费用。"
  }
  for (const item of [
    ["9:16", "9:16"],
    ["16:9", "16:9"],
    ["1:1", "正方形"],
  ]) {
    const [value, label] = item
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = label
    button.addEventListener("click", () => {
      shape = value
      paint()
      loadQuotes()
    })
    shapeButtons[value] = button
    shapes.append(button)
  }
  for (const item of ["480p", "720p", "1080p"]) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = item
    button.addEventListener("click", () => {
      quality = item
      paint()
    })
    qualityButtons[item] = button
    qualities.append(button)
  }
  for (const seconds of [5, 10, 15, 20, 25, 30]) {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = `${seconds} 秒`
    button.addEventListener("click", () => {
      chosen = seconds
      paint()
    })
    lengthButtons[seconds] = button
    lengths.append(button)
  }
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "取消"
  cancel.addEventListener("click", closeConfirmPop)
  const go = document.createElement("button")
  go.type = "button"
  go.textContent = "确认生成"
  go.addEventListener("click", () => {
    const length = chosen
    const picked = quality
    const frame = shape
    closeConfirmPop()
    runWholeFilms(length, queue, picked, frame)
  })
  choice.append(cancel, go)
  scroll.append(shapeLabel, shapes, qualityLabel, qualities, lengthLabel, lengths, price)
  pop.append(text, scroll, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = wholeFilmGo
  placeConfirmPop()
  function loadQuotes() {
    const token = ++quoteToken
    const ratio = shape
    window.pianxi.estimateFilm({ ratio, resolution: quality, seconds: chosen }).then((estimate) => {
      if (confirmPop !== pop || token !== quoteToken) return
      for (const key of Object.keys(quotes)) delete quotes[key]
      for (const item of (estimate && estimate.choices) || []) quotes[`${item.resolution}:${item.seconds}`] = item
      paint()
    }).catch((error) => {
      if (confirmPop !== pop || token !== quoteToken) return
      price.textContent = spokenError(error)
    })
  }
  paint()
  loadQuotes()
}

async function askWholeFilm() {
  if (!draft || filmBusy) return
  filmPreparedCache.clear()
  closeMentionMenu()
  let items
  try {
    items = await promptsForSend()
  } catch (error) {
    showFilmStatus(spokenError(error), true)
    return
  }
  if (!items.length || items.some((item) => !String(item.prompt || "").trim())) {
    showFilmStatus("提示词是空的。", true)
    return
  }
  await refreshCastRoles()
  const prepared = prepareFilmPrompt(items[0].prompt)
  if (!prepared.prompt) {
    showFilmStatus("提示词是空的。", true)
    return
  }
  openFilmLengthPop(prepared, items)
}

function closeWholeFilm() {
  closeMentionMenu()
  closeConfirmPop()
  const card = wholeFilm.querySelector(".whole-film-card")
  if (motionReduced() || wholeFilm.hidden || !wholeFilm.classList.contains("is-open")) {
    wholeFilm.classList.remove("is-open")
    wholeFilm.hidden = true
    return
  }
  let done = false
  function finish(event) {
    if (event && event.target !== card) return
    if (event && event.propertyName !== "transform" && event.propertyName !== "opacity") return
    if (done) return
    done = true
    card.removeEventListener("transitionend", finish)
    wholeFilm.classList.remove("is-open")
    wholeFilm.hidden = true
  }
  card.addEventListener("transitionend", finish)
  wholeFilm.classList.remove("is-open")
  window.setTimeout(finish, 420)
}

document.querySelector("#whole-film-tasks").addEventListener("click", async () => {
  if (!draft) return
  clearTimeout(saveTimer)
  try { await persist(false) } catch { /* 先去任务页看进度 */ }
  location.assign(pageHref("archive", { job: draft.id }))
})
document.querySelector("#whole-film-open").addEventListener("click", openWholeFilm)
document.querySelector("#whole-film-close").addEventListener("click", closeWholeFilm)
wholeFilmGo.addEventListener("click", askWholeFilm)
wholeFilmPolish.addEventListener("click", openPolishKindPop)
if (wholeFilmSave) {
  wholeFilmSave.addEventListener("click", () => {
    saveShownPrompt()
  })
}
if (wholeFilmDirtySave) {
  wholeFilmDirtySave.addEventListener("click", () => {
    saveShownPrompt()
  })
}
wholePromptField.addEventListener("input", () => {
  if (filmRoleId && !filmBusy) {
    const role = castRoles.find((item) => item.id === filmRoleId)
    if (role) {
      const next = replacePersonMentions(wholePromptField.value, role)
      if (next !== wholePromptField.value) {
        const start = wholePromptField.selectionStart
        const delta = next.length - wholePromptField.value.length
        wholePromptField.value = next
        const caret = Math.max(0, Math.min(next.length, start + delta))
        wholePromptField.setSelectionRange(caret, caret)
      }
    }
  }
  syncPromptDirty()
})
window.pianxi.onFilmProgress((status) => {
  if (!filmBusy || !status || !status.label) return
  showFilmStatus(status.label, false)
  if (status.phase === "running") filmMeterRunning()
})
document.querySelector("#whole-film-form").addEventListener("submit", (event) => {
  event.preventDefault()
  closeWholeFilm()
})
wholeFilm.addEventListener("click", (event) => {
  if (event.target === wholeFilm) closeWholeFilm()
})

function paintEmpty(message, showIcon) {
  const mark = emptyNode.querySelector(".script-empty-mark")
  const text = emptyNode.querySelector("p")
  if (mark) mark.hidden = !showIcon
  if (text) text.textContent = message
}

function openDraft(loaded) {
  draft = loaded
  if (!Array.isArray(draft.products)) draft.products = []
  render()
  setState("已打开")
}

refreshCastRoles()

if (startMode === "piece" && !jobId) startPiece()
else window.pianxi.loadScript(jobId).then(async (loaded) => {
  if (!loaded) {
    setState("找不到这次分析")
    emptyNode.hidden = false
    paintEmpty("找不到这次分析。", false)
    return
  }
  if (loaded.blank && !String(loaded.name || "").trim()) {
    const name = await askProjectName()
    if (!name) {
      location.assign(pageHref("home"))
      return
    }
    await window.pianxi.renameJob(loaded.id, name)
    loaded.name = name
    loaded.title = name
  }
  openDraft(loaded)
  if (editId && !continueId) {
    try {
      const pack = await window.pianxi.editPack(editId)
      if (pack && pack.prompt && pack.jobId === loaded.id) {
        await openWholeFilm()
        wholePromptField.value = withoutUnaskedRole(pack.prompt)
        syncPromptDirty()
        showFilmStatus("这条视频的素材、口播和画面故事已经带过来了。可以接着改。", false)
      }
    } catch (error) {
      setState(error && error.message ? error.message : "没有把这条视频带过来。")
    }
  }
  if (continueId) {
    try {
      const pack = await window.pianxi.continuePack(continueId)
      if (pack && pack.prompt && pack.jobId === loaded.id) {
        filmContinue = pack
        await openWholeFilm()
        wholePromptField.value = withoutUnaskedRole(pack.prompt)
        syncPromptDirty()
        showFilmStatus("上一段台词、画面故事、产品图和最后一帧已经带过来了。结尾几张画面用来顺着原来的动作方向往下拍。有场景图的话会一起带上。", false)
      }
    } catch (error) {
      showToast(error && error.message ? error.message : "没有把上一段带过来。")
    }
  }
  if (!loaded.blank && loaded.segments.length && loaded.segments.every((item) => !sceneCopy(item).trim())) {
    const settings = await window.pianxi.getSettings()
    const reason = loaded.storyError || (settings.arkKey
      ? "画面故事没有写下来。"
      : "画面故事要在设置里填上方舟 API Key，分析时才会看着画面写下来。")
    showToast(settings.arkKey ? reason : `这次只有口播。${reason}`)
  }
}).catch((error) => {
  setState(error.message || "没能打开")
})
