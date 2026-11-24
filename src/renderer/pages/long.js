const params = new URLSearchParams(location.search)
const jobId = params.get("job") || ""
const missing = document.querySelector("#long-missing")
const work = document.querySelector("#long-work")
const sceneList = document.querySelector("#scene-list")
const productList = document.querySelector("#product-list")
const totalChoices = document.querySelector("#total-choices")
const pieceChoices = document.querySelector("#piece-choices")
const pieceNote = document.querySelector("#piece-note")
const actionField = document.querySelector("#long-action")
const rulesField = document.querySelector("#long-rules")
const cutField = document.querySelector("#long-cut")
const storyNode = document.querySelector("#long-story")
const statusNode = document.querySelector("#long-status")
const judgment = document.querySelector("#judgment")
const judgmentReached = document.querySelector("#judgment-reached")
const judgmentComplete = document.querySelector("#judgment-complete")
const writeButton = document.querySelector("#write-story")
const judgeButton = document.querySelector("#judge-piece")
const makeButton = document.querySelector("#make-piece")
const askDialog = document.querySelector("#ask-dialog")
const askTitle = document.querySelector("#ask-title")
const askText = document.querySelector("#ask-text")
const askCancel = document.querySelector("#ask-cancel")
const askOk = document.querySelector("#ask-ok")

let plan = null
let pollTimer = 0
let seenJudgment = ""
const freshCards = new Set()

function setStatus(text) {
  statusNode.textContent = text || ""
}

function field(node, value) {
  if (document.activeElement === node) return
  node.value = value || ""
}

function ask(title, text, okLabel, cancelLabel) {
  askTitle.textContent = title
  askText.textContent = text
  askOk.textContent = okLabel
  askCancel.textContent = cancelLabel
  openDialog(askDialog)
  return new Promise((resolve) => {
    let settled = false
    function finish(value) {
      if (settled) return
      settled = true
      askOk.classList.remove("danger")
      askForm.removeEventListener("submit", onSubmit)
      askCancel.removeEventListener("click", onCancel)
      askDialog.removeEventListener("click", onBackdrop)
      closeDialog(askDialog).then(() => resolve(value))
    }
    function onSubmit(event) {
      event.preventDefault()
      finish(true)
    }
    function onCancel() { finish(false) }
    function onBackdrop(event) {
      if (event.target === askDialog) finish(false)
    }
    const askForm = document.querySelector("#ask-form")
    askForm.addEventListener("submit", onSubmit)
    askCancel.addEventListener("click", onCancel)
    askDialog.addEventListener("click", onBackdrop)
  })
}

function busy(on) {
  writeButton.disabled = on
  judgeButton.disabled = on
  makeButton.disabled = on
  document.querySelector("#add-scene").disabled = on
  document.querySelector("#add-product").disabled = on
}

function running() {
  const status = plan && plan.last && plan.last.status
  return status === "submitting" || status === "queued" || status === "running"
}

function ready() {
  const status = plan && plan.last && plan.last.status
  return status === "review" || status === "succeeded"
}

function choices(node, values, current, suffix, onPick) {
  node.replaceChildren()
  values.forEach((value) => {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = `${value} ${suffix}`
    button.classList.toggle("is-on", value === current)
    button.addEventListener("click", () => onPick(value))
    node.append(button)
  })
}

function cards(node, items, noun, emptyIcon, emptyText) {
  node.replaceChildren()
  if (!items.length) {
    const empty = document.createElement("div")
    empty.className = "list-empty"
    const mark = document.createElement("span")
    mark.className = "list-empty-mark"
    mark.dataset.icon = emptyIcon
    const note = document.createElement("p")
    note.textContent = emptyText
    empty.append(mark, note)
    node.append(empty)
    mountIcons(empty)
    return
  }
  const list = document.createElement("div")
  list.className = "long-cards"
  items.forEach((item) => {
    const card = document.createElement("article")
    card.className = "long-card"
    if (freshCards.has(item.id)) card.classList.add("is-entering")
    const img = document.createElement("img")
    img.src = item.url
    img.alt = ""
    const name = document.createElement("strong")
    name.textContent = item.name
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "ghost"
    remove.textContent = "删除"
    remove.addEventListener("click", () => removeImage(item, noun))
    card.append(img, name, remove)
    list.append(card)
  })
  node.append(list)
}

async function removeImage(item, noun) {
  askOk.classList.add("danger")
  const ok = await ask("删掉这张图", `「${item.name}」会从这条长视频里拿掉。`, `删掉这张${noun}`, "先留着")
  if (!ok) return
  try {
    plan = await window.pianxi.dropLongImage(jobId, item.id)
    paint()
  } catch (error) {
    setStatus(error.message || "没有删掉。")
  }
}

function paint() {
  if (!plan) return
  choices(totalChoices, plan.totals, plan.total, "秒", chooseTotal)
  choices(pieceChoices, plan.pieces, plan.piece, "秒", choosePiece)
  field(actionField, plan.action)
  field(rulesField, plan.rules)
  field(cutField, plan.cut)
  storyNode.textContent = plan.story || "还没有整段故事。上面的动作写好后，点「写成整段故事」，这里才会出现按总时长排开的一条。"
  cards(sceneList, plan.scenes, "场景图", "pin", "还没有场景图。加上之后，每一段都会按这个场景来。")
  cards(productList, plan.products, "产品图", "package", "还没有产品参考图。加上之后，产品样子按这些图来。")
  const count = plan.doneCount || 0
  pieceNote.textContent = count
    ? `已经交过 ${count} 段。下一段按 ${plan.piece} 秒接，只演下面还没演的故事。`
    : `还没开始。第一段按 ${plan.piece} 秒，只演整段故事的开头。`
  const showJudge = count > 0 && (plan.needsJudge || ready() || running())
  judgeButton.hidden = !showJudge
  judgeButton.textContent = `按 ${plan.piece} 秒看从哪接`
  makeButton.textContent = count ? `接下一段 · ${plan.piece} 秒` : `生成第一段 · ${plan.piece} 秒`
  const failed = plan.last && ["failed", "cancelled", "expired"].includes(plan.last.status)
  makeButton.disabled = running() || (ready() && plan.needsJudge)
  judgeButton.disabled = running() || !ready()
  if (failed) makeButton.textContent = `再试这一段 · ${plan.piece} 秒`
  if (plan.reached || plan.complete) {
    judgment.hidden = false
    judgmentReached.textContent = plan.reached || ""
    judgmentComplete.textContent = plan.complete || ""
    const mark = `${plan.reached}|${plan.complete}`
    if (seenJudgment && seenJudgment !== mark) judgment.classList.add("is-entering")
    seenJudgment = mark
    judgment.addEventListener("animationend", () => judgment.classList.remove("is-entering"), { once: true })
  } else {
    judgment.hidden = true
  }
  if (running()) setStatus(plan.last.label || "这一段正在生成。")
  else if (plan.last && plan.last.status === "failed") setStatus(plan.last.label || "这一段没有生成。")
  else if (count && plan.needsJudge && ready()) setStatus(`上一段是 ${plan.last.seconds} 秒。按现在的 ${plan.piece} 秒，先看它讲到哪，再接下一段。`)
  else if (!count && plan.story) setStatus(`整段大约 ${plan.total} 秒。第一段先拍 ${plan.piece} 秒里的开头。`)
  freshCards.clear()
  schedule()
}

function schedule() {
  window.clearInterval(pollTimer)
  if (!running()) return
  pollTimer = window.setInterval(refreshStatus, 2500)
}

async function refreshStatus() {
  try {
    const tasks = await window.pianxi.listFilmTasks()
    const found = (tasks || []).find((item) => plan.last && item.id === plan.last.id)
    if (!found || found.status === plan.last.status) return
    plan.last = { id: found.id, status: found.status, label: found.label, seconds: plan.last.seconds }
    paint()
  } catch { /* 下一轮再问 */ }
}

function draftNow() {
  return {
    action: actionField.value,
    rules: rulesField.value,
    cut: cutField.value,
  }
}

let saveTimer = 0
let saveChain = Promise.resolve()

function saveText(draft) {
  const next = draft || draftNow()
  window.clearTimeout(saveTimer)
  saveChain = saveChain.catch(() => {}).then(() => window.pianxi.saveLong(jobId, next)).then((saved) => {
    plan = saved
    return saved
  })
  return saveChain
}

function queueSave() {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => { saveText() }, 180)
}

async function chooseTotal(seconds) {
  await saveText()
  plan = await window.pianxi.saveLong(jobId, { total: seconds })
  paint()
}

async function choosePiece(seconds) {
  await saveText()
  plan = await window.pianxi.saveLong(jobId, { piece: seconds })
  paint()
}

async function addImages(kind) {
  let picked = []
  try {
    picked = await window.pianxi.pickScriptImages(jobId)
  } catch (error) {
    setStatus(error.message || "没有放进图片。")
    return
  }
  if (!picked || !picked.length) return
  try {
    plan = await window.pianxi.addLongImages(jobId, kind, picked)
    picked.forEach((item) => freshCards.add(item.path))
    const shown = kind === "scene" ? plan.scenes : plan.products
    shown.forEach((item) => {
      if (picked.some((shot) => shot.path === item.path)) freshCards.add(item.id)
    })
    paint()
  } catch (error) {
    setStatus(error.message || "没有放进图片。")
  }
}

async function settledDraft() {
  await new Promise((resolve) => window.setTimeout(resolve, 0))
  return draftNow()
}

async function writeStory() {
  const draft = await settledDraft()
  if (!draft.action.trim()) {
    setStatus("先在「想要的动作」里写下要发生的事。这一格是素材，还不是整段故事。")
    actionField.focus()
    return
  }
  await saveText(draft)
  let estimate
  try {
    estimate = await window.pianxi.estimateLongStory(jobId)
  } catch (error) {
    setStatus(error.message || "还不能写。")
    return
  }
  const ok = await ask(
    "写成整段故事",
    `按文字模型在线价估算，大约 ${estimate.money}。会按你写的动作和现在的图，写成大约 ${plan.total} 秒的画面故事。确认后才会调用。`,
    "写成故事",
    "先不写",
  )
  if (!ok) return
  busy(true)
  setStatus("正在写整段故事。")
  try {
    plan = await window.pianxi.writeLongStory(jobId)
    seenJudgment = ""
    paint()
    setStatus(`故事写好了。第一段先按 ${plan.piece} 秒拍开头。`)
  } catch (error) {
    setStatus(error.message || "故事没有写出来。")
  } finally {
    busy(false)
    paint()
  }
}

async function judgePiece() {
  await saveText()
  let estimate
  try {
    estimate = await window.pianxi.estimateLongJudge(jobId)
  } catch (error) {
    setStatus(error.message || "还不能看。")
    return
  }
  const ok = await ask(
    "看上一段讲到哪",
    `按文字模型在线价估算，大约 ${estimate.money}。会看上一段的最后一帧，判断故事停在哪、完整不完整，再把还没演的部分留给下一段 ${plan.piece} 秒。确认后才会调用。`,
    "看从哪接",
    "先不看",
  )
  if (!ok) return
  busy(true)
  setStatus("正在看最后一帧和故事讲到哪。")
  try {
    plan = await window.pianxi.judgeLong(jobId)
    paint()
    setStatus(plan.cut ? `下一段从还没演的地方接，这一段用 ${plan.piece} 秒。` : "这条故事已经演完。")
  } catch (error) {
    setStatus(error.message || "没有看出讲到哪。")
  } finally {
    busy(false)
    paint()
  }
}

async function makePiece() {
  const draft = await settledDraft()
  await saveText(draft)
  if (!(plan.story || "").trim() && !(plan.cut || draft.cut || "").trim()) {
    setStatus("还不能生成这一段。想要的动作只是素材，先点「写成整段故事」，下面才会有这一段要拍的内容。")
    return
  }
  let estimate
  try {
    estimate = await window.pianxi.estimateFilm({ seconds: plan.piece, resolution: "720p", ratio: "9:16" })
  } catch (error) {
    setStatus(error.message || "还不能生成。")
    return
  }
  const which = plan.doneCount ? "下一段" : "第一段"
  const ok = await ask(
    `生成${which}`,
    `这一段 ${plan.piece} 秒、720p、竖版，大约 ${estimate.money}。场景图、产品图和一直守住的规则会带上。${plan.doneCount ? "上一段的最后一帧作为这一段的第一帧，只演还没演的故事。" : "只演整段故事的开头。"}确认后才会生成。`,
    "生成这一段",
    "先不生成",
  )
  if (!ok) return
  busy(true)
  setStatus("正在提交这一段。")
  try {
    plan = await window.pianxi.generateLong(jobId)
    paint()
    setStatus("这一段已经提交。好了之后，再按你选的秒数看它讲到哪。")
  } catch (error) {
    setStatus(error.message || "这一段没有提交。")
  } finally {
    busy(false)
    paint()
  }
}

document.querySelector("#add-scene").addEventListener("click", () => addImages("scene"))
document.querySelector("#add-product").addEventListener("click", () => addImages("product"))
writeButton.addEventListener("click", writeStory)
judgeButton.addEventListener("click", judgePiece)
makeButton.addEventListener("click", makePiece)
for (const node of [actionField, rulesField, cutField]) {
  node.addEventListener("input", queueSave)
  node.addEventListener("change", () => saveText())
  node.addEventListener("compositionend", () => saveText())
}
if (!jobId) {
  missing.hidden = false
} else {
  window.pianxi.loadLong(jobId).then((loaded) => {
    plan = loaded
    work.hidden = false
    paint()
  }).catch((error) => {
    missing.hidden = false
    missing.querySelector("p").textContent = error.message || "这条长视频没有打开。"
  })
}
