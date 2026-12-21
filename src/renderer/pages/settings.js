const home = document.querySelector("#settings-home")
const panels = {
  key: document.querySelector("#settings-key"),
  library: document.querySelector("#settings-library"),
  cast: document.querySelector("#settings-cast"),
  account: document.querySelector("#settings-account"),
}
const keyInput = document.querySelector("#ark-key")
const speechKeyInput = document.querySelector("#speech-key")
const speechCloneKeyInput = document.querySelector("#speech-clone-key")
const speechSpeakerInput = document.querySelector("#speech-speaker")
const libraryInput = document.querySelector("#library-path")
const keyState = document.querySelector("#key-state")
const libraryState = document.querySelector("#library-state")
const castState = document.querySelector("#cast-state")
const accountState = document.querySelector("#account-state")
const accountUser = document.querySelector("#account-user")
const accountPass = document.querySelector("#account-pass")
const accountAgain = document.querySelector("#account-pass-again")
const castList = document.querySelector("#cast-list")
const castEmpty = document.querySelector("#cast-empty")
let settings = { arkKey: "", libraryPath: "", libraryRoot: "", defaultLibraryPath: "" }
let libraryDraft = ""
let roles = []
let castSeen = false
const motionReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches

function spokenError(error) {
  const text = String(error && error.message || "")
  const marker = "Error: "
  const start = text.lastIndexOf(marker)
  return (start >= 0 ? text.slice(start + marker.length) : text) || "没有完成。"
}

function showPanel(name) {
  home.hidden = true
  for (const key of Object.keys(panels)) {
    const panel = panels[key]
    const open = key === name
    panel.hidden = !open
    panel.classList.toggle("is-entering", open && !motionReduced)
  }
  if (name === "key") {
    keyInput.focus()
    loadArkModels()
  }
  if (name === "library") {
    libraryDraft = settings.libraryRoot || settings.defaultLibraryPath || ""
    libraryInput.value = libraryDraft
  }
  if (name === "cast") paintCast()
  if (name === "account") {
    const account = window.liulangAccount.read()
    accountUser.value = account.username
    accountPass.value = ""
    accountAgain.value = ""
    document.querySelector("#account-saved").textContent = ""
    paintTouch(false)
    accountUser.focus()
  }
}

function showHome() {
  maskKeyFields()
  for (const panel of Object.values(panels)) panel.hidden = true
  home.hidden = false
}

function maskKey(input) {
  input.type = "password"
  const button = input.parentElement && input.parentElement.querySelector(".key-peek")
  if (!button) return
  button.textContent = "查看"
  button.setAttribute("aria-pressed", "false")
  button.setAttribute("aria-label", "查看 Key")
}

function revealKey(input) {
  input.type = "text"
  const button = input.parentElement && input.parentElement.querySelector(".key-peek")
  if (!button) return
  button.textContent = "隐藏"
  button.setAttribute("aria-pressed", "true")
  button.setAttribute("aria-label", "隐藏 Key")
}

function maskKeyFields() {
  for (const input of [keyInput, speechKeyInput, speechCloneKeyInput]) {
    if (input) maskKey(input)
  }
}

function askLoginPassword() {
  const dialog = document.querySelector("#key-peek-dialog")
  const form = dialog.querySelector("form")
  const field = dialog.querySelector("#key-peek-pass")
  const error = dialog.querySelector("#key-peek-error")
  const cancel = dialog.querySelector("[data-cancel]")
  error.hidden = true
  field.value = ""
  dialog.hidden = false
  window.requestAnimationFrame(() => dialog.classList.add("is-open"))
  field.focus()
  return new Promise((resolve) => {
    let settled = false
    function close(ok) {
      if (settled) return
      settled = true
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      dialog.classList.remove("is-open")
      const finish = () => {
        dialog.hidden = true
        field.value = ""
        resolve(ok)
      }
      if (motionReduced) finish()
      else window.setTimeout(finish, 280)
    }
    function onSubmit(event) {
      event.preventDefault()
      const typed = field.value
      const account = window.liulangAccount.read()
      if (!typed || typed !== account.password) {
        error.hidden = false
        error.textContent = typed ? "密码不对。" : "先输入登录密码。"
        field.focus()
        field.select()
        return
      }
      close(true)
    }
    function onCancel() { close(false) }
    function onBackdrop(event) { if (event.target === dialog) onCancel() }
    function onKey(event) { if (event.key === "Escape") onCancel() }
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

document.querySelector("#settings-key").addEventListener("click", async (event) => {
  const button = event.target.closest(".key-peek")
  if (!button) return
  event.preventDefault()
  const input = button.parentElement.querySelector("input")
  if (!input) return
  if (input.type === "text") {
    maskKey(input)
    return
  }
  const ok = await askLoginPassword()
  if (ok) revealKey(input)
})

function shortPath(value) {
  const text = String(value || "").trim()
  if (!text) return ""
  const parts = text.split(/[/\\]/).filter(Boolean)
  if (parts.length <= 2) return text
  return `…/${parts.slice(-2).join("/")}`
}

function paintSummary() {
  keyState.textContent = settings.arkKey ? "已填写" : "还没填写"
  const custom = String(settings.libraryPath || "").trim()
  const place = settings.libraryRoot || settings.defaultLibraryPath || ""
  libraryState.textContent = custom ? shortPath(place) || "已设置" : "默认位置"
  const count = roles.filter((role) => role.id).length
  castState.textContent = count ? `${count} 个角色` : "还没有角色"
  const account = window.liulangAccount.read()
  accountState.textContent = account.touch ? `${account.username} · 已录入指纹` : account.username
}

function validAssetId(id) {
  return /^asset-[a-z0-9-]+$/i.test(String(id || "").trim())
}

function roleTip(text) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "page-tip"
  button.dataset.icon = "help"
  button.setAttribute("aria-label", "说明")
  button.setAttribute("aria-expanded", "false")
  const note = document.createElement("span")
  note.className = "page-tip-text"
  note.textContent = text
  button.append(note)
  button.addEventListener("mousedown", (event) => event.preventDefault())
  if (typeof mountIcons === "function") mountIcons(button)
  return button
}

function roleField(label, input, note) {
  const wrap = document.createElement("label")
  wrap.className = "role-field"
  const title = document.createElement("span")
  title.className = "field-title"
  title.append(document.createTextNode(label))
  if (note) title.append(roleTip(note))
  wrap.append(title, input)
  return wrap
}

function rolePreviews(role) {
  if (Array.isArray(role.previews) && role.previews.length) return role.previews.filter((item) => item && item.url)
  if (role.preview && role.preview.url) return [role.preview]
  return []
}

function roleTitle(value) {
  const text = String(value || "").trim()
  return text || "还没有名称"
}

function paintRoleFold(card, role, name) {
  const title = card.querySelector(".role-fold-name")
  const folded = card.classList.contains("is-folded")
  const who = roleTitle(name.value)
  title.textContent = who
  title.classList.toggle("is-empty", !name.value.trim())
  const fold = card.querySelector(".role-fold")
  fold.setAttribute("aria-expanded", folded ? "false" : "true")
  fold.setAttribute("aria-label", folded ? "展开这个角色" : "收起这个角色")
  paintRoleThumb(card, role, who)
}

function paintRoleThumb(card, role, who) {
  const thumb = card.querySelector(".role-thumb")
  if (!thumb) return
  const image = thumb.querySelector("img")
  const look = (role.looks || []).find((item) => item.preview && item.preview.url)
  const name = who || roleTitle(role.name)
  if (!look) {
    thumb.classList.remove("is-on")
    image.removeAttribute("src")
    thumb.removeAttribute("aria-label")
    return
  }
  thumb.classList.add("is-on")
  image.src = look.preview.url
  thumb.setAttribute("aria-label", `查看${name}`)
}

function roleCard(role, enter) {
  const card = document.createElement("article")
  card.className = "role-card"
  if (enter && !motionReduced) card.classList.add("is-entering")
  if (role.folded == null) role.folded = Boolean(role.id) && !role.fresh
  if (role.folded) card.classList.add("is-folded")
  card.dataset.id = role.id

  ensureLooks(role)

  const name = document.createElement("input")
  name.value = role.name || ""
  name.maxLength = 40
  name.placeholder = "生成视频时 @ 这个名字"
  name.setAttribute("aria-label", "角色名称")

  const voice = document.createElement("input")
  voice.value = role.voiceAssetId || ""
  voice.maxLength = 80
  voice.placeholder = "asset-… 没有就空着"
  voice.spellcheck = false
  voice.setAttribute("aria-label", "声音素材 ID")

  const removeRole = document.createElement("button")
  removeRole.type = "button"
  removeRole.className = "role-delete"
  removeRole.textContent = "删除这个角色"
  removeRole.addEventListener("click", () => askDelete(card, role, removeRole))

  const toggleFold = () => {
    card.classList.toggle("is-folded")
    role.folded = card.classList.contains("is-folded")
    paintRoleFold(card, role, name)
  }
  const fold = document.createElement("button")
  fold.type = "button"
  fold.className = "role-fold"
  fold.dataset.icon = "chevron"
  fold.addEventListener("click", toggleFold)
  const title = document.createElement("button")
  title.type = "button"
  title.className = "role-fold-name"
  title.addEventListener("click", toggleFold)

  const thumb = document.createElement("button")
  thumb.type = "button"
  thumb.className = "role-thumb"
  const thumbImage = document.createElement("img")
  thumbImage.alt = ""
  thumb.append(thumbImage)
  thumb.addEventListener("click", (event) => {
    event.stopPropagation()
    const slides = (role.looks || [])
      .filter((item) => item.preview && item.preview.url)
      .map((item) => ({ url: item.preview.url, caption: roleTitle(name.value) }))
    if (!slides.length) return
    openShot(slides, 0)
  })

  const head = document.createElement("div")
  head.className = "role-head"
  head.append(fold, thumb, title, removeRole)
  name.addEventListener("input", () => paintRoleFold(card, role, name))

  const face = roleSection("user", "出镜", "出镜按组来：一组是一条素材 ID 和它对应的那张照片。再加一组，就再贴一条 ID、再放一张照片。填完点保存。")
  const lookList = document.createElement("div")
  lookList.className = "role-looks"
  const addLook = document.createElement("button")
  addLook.type = "button"
  addLook.className = "role-look-add"
  addLook.textContent = "再加一组"
  addLook.addEventListener("click", () => addLookGroup(card, role))
  face.append(lookList, addLook)

  const sound = roleSection("mic", "声音", "这个人就这一段")
  sound.append(roleField("声音素材 ID", voice, "贴上之后就固定用它。几个角色可以共用同一段声音。生成时 @ 这个角色，声音一起带上。"))

  const status = document.createElement("span")
  status.className = "role-saved"
  const save = document.createElement("button")
  save.type = "button"
  save.textContent = "保存"
  const actions = document.createElement("div")
  actions.className = "role-save"
  actions.append(save, status)
  const clearSaved = () => { status.textContent = "" }
  save.addEventListener("click", () => saveRoleCard(card, role, { name, voice, status, save }))
  name.addEventListener("input", clearSaved)
  voice.addEventListener("input", clearSaved)

  const body = document.createElement("div")
  body.className = "role-body"
  const inner = document.createElement("div")
  inner.className = "role-body-inner"
  inner.append(roleField("名称", name), face, sound, actions)
  body.append(inner)
  card.append(head, body)
  paintRoleFold(card, role, name)
  paintLooks(card, role)
  return card
}

function roleSection(icon, title, note) {
  const section = document.createElement("section")
  section.className = icon === "mic" ? "role-section role-section-voice" : "role-section"
  const heading = document.createElement("div")
  heading.className = "role-section-head"
  const mark = document.createElement("span")
  mark.className = "role-section-mark"
  mark.dataset.icon = icon
  const label = document.createElement("span")
  label.className = "field-title"
  const name = document.createElement("strong")
  name.textContent = title
  label.append(name)
  if (note) label.append(roleTip(note))
  heading.append(mark, label)
  section.append(heading)
  return section
}

function blankLook() {
  return { id: `look-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, assetId: "", preview: null, pendingPath: "", draft: true }
}

function ensureLooks(role) {
  if (Array.isArray(role.looks) && role.looks.length) {
    role.looks.forEach((look) => {
      if (!look.pendingPath) look.pendingPath = ""
    })
    return role.looks
  }
  const pictures = rolePreviews(role)
  if (!role.assetId && !pictures.length) {
    role.looks = [blankLook()]
    return role.looks
  }
  const [first, ...rest] = pictures
  role.looks = [{
    id: (first && first.id) || blankLook().id,
    assetId: role.assetId || "",
    preview: first || null,
    pendingPath: "",
  }, ...rest.map((picture) => ({
    id: picture.id,
    assetId: "",
    preview: picture,
    pendingPath: "",
  }))]
  return role.looks
}

function readLookFields(card, role) {
  card.querySelectorAll(".role-look").forEach((row) => {
    const look = role.looks.find((item) => item.id === row.dataset.look)
    const input = row.querySelector("input")
    if (look && input) look.assetId = input.value.trim()
  })
}

function draftError(role) {
  if (!role.name) return "先写上这个角色的名称。"
  const filled = (role.looks || []).filter((look) => look.assetId || look.pendingPath || (look.preview && look.preview.url))
  if (!filled.length) return "先加一组出镜：贴上素材 ID，再放上对应的照片。"
  for (const look of filled) {
    if (!validAssetId(look.assetId)) return "出镜素材 ID 要以 asset- 开头。从方舟复制过来再贴。"
    if (!look.pendingPath && !(look.preview && look.preview.url)) return "这一组还缺对应的照片。"
  }
  const keys = filled.map((look) => look.assetId.toLowerCase())
  if (new Set(keys).size !== keys.length) return "同一条出镜素材不要贴两次。"
  if (role.voiceAssetId && !validAssetId(role.voiceAssetId)) return "声音素材 ID 要以 asset- 开头。从方舟复制过来再贴。"
  if (role.voiceAssetId && keys.includes(role.voiceAssetId.toLowerCase())) {
    return "声音要贴声音那条素材 ID，不要和出镜照片用同一条。"
  }
  const others = roles.filter((item) => item && item !== role && item.id && item.id !== role.id)
  if (others.some((item) => (item.looks || []).some((look) => keys.includes(String(look.assetId || "").trim().toLowerCase()))
    || keys.includes(String(item.assetId || "").trim().toLowerCase()))) {
    return "这个素材 ID 已经有一个角色了。"
  }
  return ""
}

async function saveRoleCard(card, role, fields) {
  if (role.saving) return
  role.name = fields.name.value.trim()
  role.voiceAssetId = fields.voice.value.trim()
  readLookFields(card, role)
  const problem = draftError(role)
  if (problem) {
    showToast(problem)
    fields.status.textContent = ""
    return
  }
  role.saving = true
  fields.save.disabled = true
  const payload = {
    id: role.id,
    name: role.name,
    voiceAssetId: role.voiceAssetId,
    looks: role.looks
      .filter((look) => look.assetId || look.pendingPath || (look.preview && look.preview.url))
      .map((look) => ({
        id: look.id,
        assetId: look.assetId,
        pendingPath: look.pendingPath || "",
      })),
  }
  try {
    const next = await window.pianxi.saveCastRole(payload)
    role.id = next.id
    card.dataset.id = next.id
    role.looks = (next.looks || []).map((look) => ({ ...look, pendingPath: "" }))
    role.assetId = next.assetId || ""
    role.voiceAssetId = next.voiceAssetId || ""
    role.previews = next.previews || []
    role.preview = next.preview || null
    const index = roles.findIndex((item) => item === role || item.id === role.id)
    if (index >= 0) roles[index] = role
    else roles.unshift(role)
    paintLooks(card, role)
    fields.status.textContent = "已保存"
    paintSummary()
  } catch (error) {
    showToast(spokenError(error))
    fields.status.textContent = ""
  } finally {
    role.saving = false
    fields.save.disabled = false
  }
}

function paintLooks(card, role, freshIds) {
  const list = card.querySelector(".role-looks")
  if (!list) return
  const arriving = freshIds || new Set()
  list.replaceChildren()
  role.looks.forEach((look, index) => {
    const row = document.createElement("article")
    row.className = "role-look"
    row.dataset.look = look.id
    if (arriving.has(look.id) && !motionReduced) row.classList.add("is-entering")
    const photo = look.preview && look.preview.url
      ? lookPhoto(card, role, look, index)
      : lookPicker(card, role, look)
    const body = document.createElement("div")
    body.className = "role-look-body"
    const input = document.createElement("input")
    input.value = look.assetId || ""
    input.maxLength = 80
    input.placeholder = "asset-… 这一张对应的素材 ID"
    input.spellcheck = false
    input.setAttribute("aria-label", `第 ${index + 1} 组出镜素材 ID`)
    input.addEventListener("input", () => {
      look.assetId = input.value.trim()
      const status = card.querySelector(".role-saved")
      if (status) status.textContent = ""
    })
    const tools = document.createElement("div")
    tools.className = "role-look-tools"
    if (look.preview && look.preview.url) {
      const swap = document.createElement("button")
      swap.type = "button"
      swap.className = "ghost"
      swap.textContent = "换一张"
      swap.addEventListener("click", () => pickLookPhoto(card, role, look))
      tools.append(swap)
    }
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.textContent = "去掉这组"
    remove.addEventListener("click", () => askRemoveLook(card, role, look, remove))
    tools.append(remove)
    body.append(
      roleField("出镜素材 ID", input, "生成时按这一条出镜。照片只在 @ 里认人。"),
      tools,
    )
    row.append(photo, body)
    list.append(row)
  })
  const add = card.querySelector(".role-look-add")
  if (add) add.hidden = role.looks.length >= 12
  const name = card.querySelector('[aria-label="角色名称"]')
  paintRoleThumb(card, role, name ? roleTitle(name.value) : "")
  if (typeof mountIcons === "function") mountIcons(list)
}

function lookPhoto(card, role, look, index) {
  const open = document.createElement("button")
  open.type = "button"
  open.className = "role-shot-open role-look-photo"
  open.setAttribute("aria-label", `查看第 ${index + 1} 组的照片`)
  const image = document.createElement("img")
  image.src = look.preview.url
  image.alt = ""
  open.append(image)
  open.addEventListener("click", () => {
    const slides = role.looks
      .filter((item) => item.preview && item.preview.url)
      .map((item) => ({ url: item.preview.url, caption: `${role.name || "角色"}的出镜` }))
    const place = slides.findIndex((item) => item.url === look.preview.url)
    openShot(slides, Math.max(place, 0))
  })
  return open
}

function lookPicker(card, role, look) {
  const pick = document.createElement("button")
  pick.type = "button"
  pick.className = "role-look-pick"
  const mark = document.createElement("span")
  mark.dataset.icon = "plus"
  const caption = document.createElement("span")
  caption.textContent = "放一张"
  pick.append(mark, caption)
  pick.addEventListener("click", () => pickLookPhoto(card, role, look))
  return pick
}

function addLookGroup(card, role) {
  if (role.looks.length >= 12) {
    showToast("一个角色最多放 12 组出镜。")
    return
  }
  const look = blankLook()
  role.looks.push(look)
  paintLooks(card, role, new Set([look.id]))
  const status = card.querySelector(".role-saved")
  if (status) status.textContent = ""
  const input = card.querySelector(`[data-look="${CSS.escape(look.id)}"] input`)
  if (input) input.focus()
}

async function pickLookPhoto(card, role, look) {
  try {
    const picked = await window.pianxi.pickCastPreviews()
    if (!picked.length) return
    look.pendingPath = picked[0].path
    look.preview = { id: look.preview && look.preview.id, url: picked[0].url }
    paintLooks(card, role)
    const status = card.querySelector(".role-saved")
    if (status) status.textContent = ""
  } catch (error) {
    showToast(spokenError(error))
  }
}

function paintCast() {
  castList.replaceChildren()
  castEmpty.hidden = roles.length > 0
  roles.forEach((role, index) => {
    castList.append(roleCard(role, castSeen && index === 0 && role.fresh))
    delete role.fresh
  })
  castSeen = true
  paintSummary()
  if (typeof mountIcons === "function") mountIcons(castList)
}

function askRemoveLook(card, role, look, anchor) {
  const pending = Boolean(look.draft && !look.pendingPath && !(look.preview && look.preview.url) && !look.assetId)
  if (pending) {
    role.looks = role.looks.filter((item) => item !== look)
    if (!role.looks.length) role.looks.push(blankLook())
    paintLooks(card, role)
    return
  }
  const label = nameFromCard(card) || role.name || "这个角色"
  const saved = !look.draft && !look.pendingPath
  const message = saved
    ? `去掉「${label}」的这一组出镜？照片和这条素材 ID 会一起拿掉。点保存后才会删掉。`
    : "去掉这一组还没保存的出镜？"
  askBox(anchor, message, "去掉这一组", (close) => {
    const row = card.querySelector(`[data-look="${CSS.escape(look.id)}"]`)
    close()
    const drop = () => {
      role.looks = role.looks.filter((item) => item !== look)
      if (!role.looks.length) role.looks.push(blankLook())
      paintLooks(card, role)
      const status = card.querySelector(".role-saved")
      if (status) status.textContent = ""
    }
    if (!row || motionReduced) {
      drop()
      return
    }
    row.classList.add("is-leaving")
    row.addEventListener("animationend", drop, { once: true })
  })
}

let confirmPop = null
let confirmAnchor = null

function closeConfirm() {
  document.removeEventListener("mousedown", onConfirmPointer)
  document.removeEventListener("keydown", onConfirmKey)
  window.removeEventListener("scroll", placeConfirm, true)
  window.removeEventListener("resize", placeConfirm)
  const pop = confirmPop
  confirmPop = null
  confirmAnchor = null
  if (!pop) return
  if (motionReduced) {
    pop.remove()
    return
  }
  pop.classList.add("is-leaving")
  const removePop = (event) => {
    if (event && event.target !== pop) return
    pop.remove()
  }
  pop.addEventListener("animationend", removePop)
  window.setTimeout(() => { if (pop.isConnected) pop.remove() }, 280)
}

let flipToken = 0

function flipNodes(before) {
  if (motionReduced) return
  const token = ++flipToken
  const moving = []
  for (const [node, prev] of before) {
    if (!node.isConnected) continue
    const next = node.getBoundingClientRect()
    const dx = prev.left - next.left
    const dy = prev.top - next.top
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
    node.style.transition = "none"
    node.style.transform = `translate(${dx}px, ${dy}px)`
    moving.push(node)
  }
  if (!moving.length) return
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (token !== flipToken) return
      for (const node of moving) {
        node.style.transition = "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)"
        node.style.transform = ""
      }
      window.setTimeout(() => {
        if (token !== flipToken) return
        for (const node of moving) {
          node.style.transition = ""
          node.style.transform = ""
        }
      }, 360)
    })
  })
}

function layoutBefore() {
  const nodes = [...castList.children]
  const add = document.querySelector("#add-role")
  if (add) nodes.push(add)
  return new Map(nodes.map((node) => [node, node.getBoundingClientRect()]))
}

function dismissCard(card) {
  const before = layoutBefore()
  before.delete(card)
  const finish = () => {
    if (card.isConnected) card.remove()
    const showEmpty = castList.children.length === 0
    castEmpty.hidden = !showEmpty
    if (showEmpty && !motionReduced) {
      castEmpty.classList.remove("is-entering")
      void castEmpty.offsetWidth
      castEmpty.classList.add("is-entering")
    }
    flipNodes(before)
  }
  if (motionReduced) {
    finish()
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let done = false
    const collapse = () => {
      if (done) return
      done = true
      finish()
      resolve()
    }
    card.classList.add("is-leaving")
    card.addEventListener("animationend", (event) => {
      if (event.target !== card || event.animationName !== "settings-out") return
      collapse()
    })
    window.setTimeout(collapse, 400)
  })
}

function onConfirmPointer(event) {
  if (!confirmPop) return
  if (confirmPop.contains(event.target)) return
  if (confirmAnchor && confirmAnchor.contains(event.target)) return
  closeConfirm()
}

function onConfirmKey(event) {
  if (event.key === "Escape") closeConfirm()
}

function placeConfirm() {
  if (!confirmPop || !confirmAnchor) return
  if (!confirmAnchor.isConnected) {
    closeConfirm()
    return
  }
  const rect = confirmAnchor.getBoundingClientRect()
  const gap = 8
  const width = Math.min(280, window.innerWidth - 16)
  confirmPop.style.width = `${width}px`
  const height = confirmPop.offsetHeight
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  let top = rect.top - height - gap
  const below = top < 8
  if (below) top = rect.bottom + gap
  confirmPop.style.left = `${left}px`
  confirmPop.style.top = `${top}px`
  confirmPop.classList.toggle("is-below", below)
  confirmPop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
}

function askBox(anchor, message, confirmLabel, onConfirm) {
  closeConfirm()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  const text = document.createElement("p")
  text.textContent = message
  const actions = document.createElement("div")
  actions.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "先留着"
  const go = document.createElement("button")
  go.type = "button"
  go.className = "danger"
  go.textContent = confirmLabel
  cancel.addEventListener("click", closeConfirm)
  go.addEventListener("click", () => onConfirm(closeConfirm, go))
  actions.append(cancel, go)
  pop.append(text, actions)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  placeConfirm()
  setTimeout(() => {
    document.addEventListener("mousedown", onConfirmPointer)
    document.addEventListener("keydown", onConfirmKey)
    window.addEventListener("scroll", placeConfirm, true)
    window.addEventListener("resize", placeConfirm)
  }, 0)
}

function nameFromCard(card) {
  const field = card.querySelector('[aria-label="角色名称"]')
  return field ? field.value.trim() : ""
}

function askDelete(card, role, anchor) {
  const label = nameFromCard(card) || role.name || "这个角色"
  askBox(anchor, `删掉「${label}」？出镜的照片也会去掉。方舟里的授权还在。`, "删掉", async (close) => {
    close()
    try {
      if (role.id) await window.pianxi.deleteCastRole(role.id)
      roles = roles.filter((item) => item !== role)
      await dismissCard(card)
      paintSummary()
    } catch (error) {
      showToast(spokenError(error))
    }
  })
}

document.querySelector("#settings-home").addEventListener("click", (event) => {
  const row = event.target.closest("[data-panel]")
  if (!row) return
  showPanel(row.dataset.panel)
})

for (const button of document.querySelectorAll(".settings-back")) {
  button.addEventListener("click", showHome)
}

const touchBox = document.querySelector("#account-touch")
const touchTitle = document.querySelector("#account-touch-title")
const touchNote = document.querySelector("#account-touch-note")
const touchGo = document.querySelector("#account-touch-go")
const touchClear = document.querySelector("#account-touch-clear")

let touchPaint = 0

function paintTouch(fresh) {
  const ticket = ++touchPaint
  const account = window.liulangAccount.read()
  touchGo.hidden = true
  touchClear.hidden = true
  touchBox.classList.remove("is-on", "is-off", "is-fresh")
  const show = (title, note, state) => {
    if (ticket !== touchPaint) return
    touchTitle.textContent = title
    touchNote.textContent = note
    if (state) touchBox.classList.add(state)
    if (fresh && !motionReduced) {
      void touchBox.offsetWidth
      touchBox.classList.add("is-fresh")
    }
  }
  if (!window.pianxi || typeof window.pianxi.touchStatus !== "function" || typeof window.pianxi.touchLogin !== "function") {
    show("指纹还没接上", "重新打开一次 X-Agent，再来录入。", "is-off")
    return
  }
  window.pianxi.touchStatus().then((status) => {
    if (ticket !== touchPaint) return
    if (document.querySelector("#settings-account").hidden) return
    if (!(status && status.darwin)) {
      show("这台电脑用不了指纹", "没有触控 ID。登录时用账号和密码。", "is-off")
      return
    }
    if (account.touch) {
      touchClear.hidden = false
      show("指纹已经录入", "下次登录可以直接摸一下触控 ID。", "is-on")
      return
    }
    touchGo.hidden = false
    show("录入指纹", "直接摸一下触控 ID。通过之后，登录页才会出现指纹登录。用的是这台 Mac 上已经录好的指纹。", "")
  }).catch(() => {
    touchGo.hidden = false
    show("录入指纹", "直接摸一下触控 ID。通过之后，登录页才会出现指纹登录。", "")
  })
}

touchGo.addEventListener("click", async () => {
  touchGo.disabled = true
  let result = { ok: false, reason: "failed" }
  try {
    result = await window.pianxi.touchLogin("录入指纹，用来登录 X-Agent")
  } catch { /* 系统没给出结果 */ }
  touchGo.disabled = false
  if (result && result.ok) {
    const account = window.liulangAccount.read()
    window.liulangAccount.write({ username: account.username, password: account.password, touch: true })
    paintSummary()
    paintTouch(true)
    return
  }
  const reason = result && result.reason
  if (reason === "canceled") showToast("这次没摸上。")
  else if (reason === "unavailable") showToast("系统这次没有弹出触控 ID。再试一次。")
  else showToast("指纹没通过。")
})

touchClear.addEventListener("click", () => {
  askBox(touchClear, "去掉指纹登录？下次进来就只能用账号和密码。", "去掉指纹", (close) => {
    close()
    const account = window.liulangAccount.read()
    window.liulangAccount.write({ username: account.username, password: account.password, touch: false })
    paintSummary()
    paintTouch(true)
  })
})

document.querySelector("#save-account").addEventListener("click", () => {
  const username = accountUser.value.trim()
  const next = accountPass.value
  const again = accountAgain.value
  const saved = document.querySelector("#account-saved")
  if (!username) {
    saved.textContent = ""
    showToast("用户名不能空着。")
    accountUser.focus()
    return
  }
  if (next || again) {
    if (!next || next !== again) {
      saved.textContent = ""
      showToast("两次输入的新密码不一样。")
      accountAgain.focus()
      return
    }
  }
  try {
    const password = next || window.liulangAccount.read().password
    window.liulangAccount.write({ username, password })
    accountPass.value = ""
    accountAgain.value = ""
    saved.textContent = "已保存在本机。下次登录用这个账号。"
    paintSummary()
  } catch (error) {
    saved.textContent = ""
    showToast(error.message || "没有保存。")
  }
})

const ARK_FIELDS = {
  language: "arkLanguageModel",
  image: "arkImageModel",
  video: "arkVideoModel",
}
let arkSeenKey = ""
let arkPainting = false

function arkState(opened) {
  if (opened === true) return { text: "已开通", className: "is-on" }
  if (opened === false) return { text: "未开通", className: "is-off" }
  return { text: "没确认到", className: "is-unknown" }
}

function foundationName(item) {
  const name = String(item && item.name || "").trim()
  if (name) return name
  return String(item && item.id || "").replace(/-\d{6}$/, "")
}

function arkOpenUrl(kind) {
  if (kind === "language") {
    return "https://console.volcengine.com/ark/region:cn-beijing/openManagement?COMPUTER_VISION=%7B%7D&LLM=%7B%7D&advancedActiveKey=model&tab=LLM"
  }
  return "https://console.volcengine.com/ark/region:cn-beijing/openManagement?COMPUTER_VISION=%7B%7D&advancedActiveKey=model&tab=ComputerVision"
}

function paintArkState(node, opened) {
  const state = arkState(opened)
  node.className = `ark-pick-state ${state.className}`
  node.replaceChildren()
  if (opened !== false) {
    node.textContent = state.text
    return
  }
  const idle = document.createElement("span")
  idle.className = "ark-state-idle"
  idle.textContent = "未开通"
  const go = document.createElement("span")
  go.className = "ark-state-go"
  go.textContent = "去开通"
  node.append(idle, go)
}

function closeArkPicks() {
  for (const pick of document.querySelectorAll(".ark-pick.is-open")) {
    pick.classList.remove("is-open")
    const list = pick.querySelector(".ark-pick-list")
    const current = pick.querySelector(".ark-pick-current")
    if (list) list.hidden = true
    if (current) current.setAttribute("aria-expanded", "false")
  }
}

function paintArkModels(catalog) {
  arkPainting = true
  closeArkPicks()
  for (const kind of Object.keys(ARK_FIELDS)) {
    const pick = document.querySelector(`.ark-pick[data-kind="${kind}"]`)
    const current = pick.querySelector(".ark-pick-current")
    const currentId = current.querySelector(".ark-pick-id")
    const currentState = current.querySelector(".ark-pick-state")
    const list = pick.querySelector(".ark-pick-list")
    const empty = pick.querySelector(".ark-model-empty")
    const items = Array.isArray(catalog[kind]) ? catalog[kind] : []
    const picked = catalog.picked && catalog.picked[kind] || ""
    const chosen = items.find((item) => item.id === picked && item.opened === true) || null
    list.replaceChildren()
    const has = items.length > 0
    current.hidden = !has
    empty.hidden = has
    currentId.textContent = chosen ? chosen.id : "还没有已开通的"
    if (chosen) paintArkState(currentState, true)
    else currentState.textContent = ""
    currentState.hidden = !chosen
    for (const item of items) {
      const option = document.createElement("button")
      option.type = "button"
      option.className = "ark-pick-option"
      option.dataset.id = item.id
      option.dataset.model = foundationName(item)
      option.dataset.opened = item.opened === true ? "1" : item.opened === false ? "0" : ""
      if (item.opened === false) {
        option.classList.add("is-closed")
        option.dataset.open = arkOpenUrl(kind)
      } else if (item.opened !== true) {
        option.disabled = true
      }
      if (chosen && item.id === chosen.id) option.classList.add("is-current")
      const id = document.createElement("span")
      id.className = "ark-pick-id"
      const retiring = item.status === "Retiring" ? "（即将下线）" : ""
      id.textContent = `${item.id}${retiring}`
      const state = document.createElement("span")
      paintArkState(state, item.opened)
      option.append(id, state)
      list.append(option)
    }
  }
  arkPainting = false
}

async function loadArkModels(force) {
  const host = document.querySelector("#ark-models")
  const status = document.querySelector("#ark-models-status")
  const button = document.querySelector("#ark-models-refresh")
  const key = String(settings.arkKey || "").trim()
  if (!key) {
    host.hidden = true
    document.querySelector("#ark-model-fields").hidden = true
    arkSeenKey = ""
    return
  }
  const remembered = !force && settings.arkCatalog
  if (remembered) {
    host.hidden = false
    status.hidden = true
    paintArkModels({
      language: settings.arkCatalog.language,
      image: settings.arkCatalog.image,
      video: settings.arkCatalog.video,
      picked: {
        language: settings.arkLanguageModel || "",
        image: settings.arkImageModel || "",
        video: settings.arkVideoModel || "",
      },
    })
    document.querySelector("#ark-model-fields").hidden = false
    arkSeenKey = key
    return
  }
  host.hidden = false
  status.hidden = false
  status.textContent = "正在确认哪些模型可以直接调用。"
  button.disabled = true
  try {
    const catalog = await window.pianxi.listArkModels()
    settings = await window.pianxi.getSettings()
    arkSeenKey = key
    paintArkModels(catalog)
    document.querySelector("#ark-model-fields").hidden = false
    status.hidden = true
  } catch (error) {
    status.hidden = false
    status.textContent = spokenError(error)
  } finally {
    button.disabled = false
  }
}

document.querySelector("#ark-models-refresh").addEventListener("click", () => {
  loadArkModels(true)
})

document.querySelector("#ark-model-fields").addEventListener("click", async (event) => {
  const current = event.target.closest(".ark-pick-current")
  if (current) {
    const pick = current.closest(".ark-pick")
    const list = pick.querySelector(".ark-pick-list")
    const opening = list.hidden
    closeArkPicks()
    if (!opening) return
    list.hidden = false
    current.setAttribute("aria-expanded", "true")
    if (!motionReduced) {
      pick.classList.remove("is-open")
      void pick.offsetWidth
    }
    pick.classList.add("is-open")
    return
  }
  const option = event.target.closest(".ark-pick-option")
  if (!option || arkPainting || option.disabled || option.dataset.opened !== "1") {
    if (option && option.dataset.opened === "0") closeArkPicks()
    return
  }
  const pick = option.closest(".ark-pick")
  const kind = pick.dataset.kind
  const field = ARK_FIELDS[kind]
  if (!field || option.dataset.id === settings[field]) {
    closeArkPicks()
    return
  }
  try {
    settings = await window.pianxi.saveSettings({ [field]: option.dataset.id })
    const catalog = { language: [], image: [], video: [], picked: {} }
    for (const name of Object.keys(ARK_FIELDS)) {
      const box = document.querySelector(`.ark-pick[data-kind="${name}"] .ark-pick-list`)
      catalog[name] = [...box.querySelectorAll(".ark-pick-option")].map((item) => ({
        id: item.dataset.id,
        name: item.dataset.model || "",
        status: item.querySelector(".ark-pick-id").textContent.includes("即将下线") ? "Retiring" : "",
        opened: item.dataset.opened === "1" ? true : item.dataset.opened === "0" ? false : null,
      }))
    }
    catalog.picked[kind] = option.dataset.id
    for (const name of Object.keys(ARK_FIELDS)) {
      if (name !== kind) {
        const marked = document.querySelector(`.ark-pick[data-kind="${name}"] .ark-pick-option.is-current`)
        catalog.picked[name] = marked ? marked.dataset.id : settings[ARK_FIELDS[name]] || ""
      }
    }
    paintArkModels(catalog)
    showToast("已经换上这个模型。")
  } catch (error) {
    showToast(spokenError(error))
  }
})

document.addEventListener("click", (event) => {
  if (event.target.closest(".ark-pick")) return
  closeArkPicks()
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeArkPicks()
})

const keySaves = {
  ark: {
    input: () => keyInput,
    empty: "先填上方舟 API Key。",
    patch: (value) => ({ arkKey: value }),
  },
  speech: {
    input: () => speechKeyInput,
    patch: (value) => ({ speechKey: value }),
  },
  clone: {
    input: () => speechCloneKeyInput,
    patch: (value) => ({ speechCloneKey: value }),
  },
  speaker: {
    input: () => speechSpeakerInput,
    patch: (value) => ({ speechSpeaker: value }),
  },
}

document.querySelector("#settings-key").addEventListener("click", async (event) => {
  const button = event.target.closest(".field-save")
  if (!button || button.disabled) return
  const spec = keySaves[button.dataset.save]
  if (!spec) return
  const input = spec.input()
  const value = input.value.trim()
  if (spec.empty && !value) {
    showToast(spec.empty)
    input.focus()
    return
  }
  button.disabled = true
  try {
    settings = await window.pianxi.saveSettings(spec.patch(value))
    paintSummary()
    showToast("已保存在本机。")
    if (button.dataset.save === "ark") await loadArkModels(true)
  } catch (error) {
    showToast(spokenError(error))
    input.focus()
  } finally {
    button.disabled = false
  }
})

document.querySelector("#pick-library").addEventListener("click", async () => {
  try {
    const picked = await window.pianxi.pickLibraryPath()
    if (!picked) return
    libraryDraft = picked
    libraryInput.value = picked
  } catch (error) {
    showToast(spokenError(error))
  }
})

document.querySelector("#reset-library").addEventListener("click", () => {
  libraryDraft = settings.defaultLibraryPath || ""
  libraryInput.value = libraryDraft
})

document.querySelector("#save-library").addEventListener("click", async () => {
  const fallback = settings.defaultLibraryPath || ""
  const next = String(libraryDraft || libraryInput.value || "").trim()
  const libraryPath = !next || next === fallback ? "" : next
  try {
    settings = await window.pianxi.saveSettings({ libraryPath })
    libraryDraft = settings.libraryRoot || settings.defaultLibraryPath || ""
    libraryInput.value = libraryDraft
    paintSummary()
    showToast(libraryPath ? "已保存在本机。之后新生成的会放到这里。" : "已恢复默认位置。")
  } catch (error) {
    showToast(spokenError(error))
  }
})

document.querySelector("#add-role").addEventListener("click", () => {
  if (roles.some((role) => !role.id)) {
    showToast("先把正在写的这个角色保存下来。")
    return
  }
  if (roles.length >= 30) {
    showToast("最多固定 30 个角色。")
    return
  }
  const role = { id: "", name: "", voiceAssetId: "", looks: [blankLook()], fresh: true }
  const before = layoutBefore()
  roles.unshift(role)
  const card = roleCard(role, !motionReduced)
  delete role.fresh
  castEmpty.hidden = true
  castList.prepend(card)
  flipNodes(before)
  paintSummary()
  if (typeof mountIcons === "function") mountIcons(card)
  const field = card.querySelector('[aria-label="角色名称"]')
  if (field) field.focus()
})

let bankRunning = false

document.querySelector("#speech-bank-open").addEventListener("click", () => {
  if (bankRunning) return
  const box = document.querySelector("#speech-bank")
  const opening = box.hidden
  if (!opening) {
    box.hidden = true
    box.classList.remove("is-in")
    return
  }
  box.hidden = false
  if (!motionReduced) {
    box.classList.remove("is-in")
    void box.offsetWidth
    box.classList.add("is-in")
  }
  document.querySelector("#speech-bank-text").focus()
})

document.querySelector("#speech-bank-folder").addEventListener("click", async () => {
  try {
    await window.pianxi.openVoiceBank()
  } catch (error) {
    showToast(spokenError(error))
  }
})

document.querySelector("#speech-bank-go").addEventListener("click", async () => {
  const button = document.querySelector("#speech-bank-go")
  const status = document.querySelector("#speech-bank-status")
  if (bankRunning) {
    button.disabled = true
    await window.pianxi.stopVoiceBank()
    return
  }
  const text = document.querySelector("#speech-bank-text").value
  if (!text.trim()) {
    showToast("先写下要读的话。")
    document.querySelector("#speech-bank-text").focus()
    return
  }
  const speaker = speechSpeakerInput.value.trim()
  if (!speaker.startsWith("S_")) {
    showToast("讲解音色要填复刻好的 S_ 音色 ID。")
    speechSpeakerInput.focus()
    return
  }
  if (!speechCloneKeyInput.value.trim()) {
    showToast("还没有豆包语音 API Key。")
    return
  }
  bankRunning = true
  button.disabled = true
  try {
    settings = await window.pianxi.saveSettings({
      arkKey: keyInput.value.trim(),
      speechKey: speechKeyInput.value.trim(),
      speechCloneKey: speechCloneKeyInput.value.trim(),
      speechSpeaker: speaker,
    })
    paintSummary()
  } catch (error) {
    bankRunning = false
    button.disabled = false
    showToast(spokenError(error))
    return
  }
  button.disabled = false
  labelBankGo("先停下", "stop")
  const total = text.split(/\n/).map((line) => line.trim()).filter(Boolean).length
  status.textContent = total > 1 ? `当前第 1 / ${total} 段` : "当前第 1 段"
  const off = window.pianxi.onVoiceBank((part) => {
    const batch = part.batch || part.index
    const all = part.total || total
    status.textContent = batch < all ? `当前第 ${batch + 1} / ${all} 段` : `当前第 ${batch} / ${all} 段`
  })
  try {
    const result = await window.pianxi.saveVoiceBank(text)
    status.textContent = result.kept ? `这次 ${result.count} 段存好了。之前的声音还在。` : `${result.count} 段都存好了。`
  } catch (error) {
    const message = spokenError(error)
    status.textContent = message === "已经停下。" ? "已经停下。前面存好的还在。" : message
  } finally {
    off()
    bankRunning = false
    button.disabled = false
    labelBankGo("生成并保存", "save")
  }
})

function labelBankGo(text, icon) {
  const button = document.querySelector("#speech-bank-go")
  button.dataset.icon = icon
  button.textContent = text
  decorateIcon(button)
}

async function load() {
  const [saved, cast] = await Promise.all([
    window.pianxi.getSettings(),
    window.pianxi.listCast(),
  ])
  settings = saved || settings
  roles = cast && Array.isArray(cast.roles) ? cast.roles : []
  keyInput.value = settings.arkKey || ""
  speechKeyInput.value = settings.speechKey || ""
  speechCloneKeyInput.value = settings.speechCloneKey || ""
  speechSpeakerInput.value = settings.speechSpeaker || ""
  paintSummary()
  paintChatThinking()
  if (typeof mountIcons === "function") mountIcons(document)
}

function paintChatThinking() {
  const button = document.querySelector("#ark-chat-thinking")
  if (!button) return
  button.setAttribute("aria-checked", settings.arkChatThinking === true ? "true" : "false")
}

document.querySelector("#ark-chat-thinking").addEventListener("click", async () => {
  const button = document.querySelector("#ark-chat-thinking")
  const next = button.getAttribute("aria-checked") !== "true"
  button.disabled = true
  button.setAttribute("aria-checked", next ? "true" : "false")
  try {
    settings = await window.pianxi.saveSettings({ arkChatThinking: next })
    paintChatThinking()
    showToast(next ? "自由创作会先写出思考过程。" : "自由创作改回直接回复。")
  } catch (error) {
    paintChatThinking()
    showToast(spokenError(error))
  } finally {
    button.disabled = false
  }
})

load().catch((error) => showToast(spokenError(error)))

const shotView = document.querySelector("#shot-view")
const shotViewImage = document.querySelector("#shot-view-image")
const shotViewCaption = document.querySelector("#shot-view-caption")
const shotViewPrev = document.querySelector("#shot-view-prev")
const shotViewNext = document.querySelector("#shot-view-next")
let shotSlides = []
let shotIndex = 0
let shotCloseTimer = 0

function showSlide(index, motion) {
  const slide = shotSlides[index]
  if (!slide) return
  shotIndex = index
  shotViewImage.src = slide.url
  shotViewImage.alt = slide.caption || "角色照片"
  const place = shotSlides.length > 1 ? `  ${index + 1} / ${shotSlides.length}` : ""
  shotViewCaption.textContent = `${slide.caption || "角色照片"}${place}`
  shotViewPrev.classList.toggle("is-off", index <= 0)
  shotViewNext.classList.toggle("is-off", index >= shotSlides.length - 1)
  shotViewPrev.disabled = index <= 0
  shotViewNext.disabled = index >= shotSlides.length - 1
  shotViewImage.classList.remove("is-arrive", "is-from-next", "is-from-prev")
  if (!motion || motionReduced) return
  void shotViewImage.offsetWidth
  shotViewImage.classList.add(motion)
}

function openShot(slides, index) {
  window.clearTimeout(shotCloseTimer)
  shotCloseTimer = 0
  shotSlides = slides.filter((item) => item.url)
  if (!shotSlides.length) return
  const start = Math.min(Math.max(index, 0), shotSlides.length - 1)
  showSlide(start, "is-arrive")
  shotView.hidden = false
  shotView.classList.remove("is-open")
  if (motionReduced) {
    shotView.classList.add("is-open")
    return
  }
  requestAnimationFrame(() => shotView.classList.add("is-open"))
}

function stepShot(delta) {
  const next = shotIndex + delta
  if (shotView.hidden || next < 0 || next >= shotSlides.length) return
  showSlide(next, delta > 0 ? "is-from-next" : "is-from-prev")
}

function closeShot() {
  if (shotView.hidden || shotCloseTimer) return
  shotView.classList.remove("is-open")
  const finish = () => {
    shotCloseTimer = 0
    if (shotView.classList.contains("is-open")) return
    shotView.hidden = true
    shotViewImage.removeAttribute("src")
    shotSlides = []
  }
  if (motionReduced) finish()
  else shotCloseTimer = window.setTimeout(finish, 280)
}

document.querySelector("#shot-view-close").addEventListener("click", closeShot)
shotViewPrev.addEventListener("click", () => stepShot(-1))
shotViewNext.addEventListener("click", () => stepShot(1))
shotView.addEventListener("click", (event) => {
  if (event.target === shotView) closeShot()
})
document.addEventListener("keydown", (event) => {
  if (shotView.hidden) return
  if (event.key === "Escape") closeShot()
  if (event.key === "ArrowRight") {
    event.preventDefault()
    stepShot(1)
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault()
    stepShot(-1)
  }
})
