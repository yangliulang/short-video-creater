const taskList = document.querySelector("#task-list")
const taskEmpty = document.querySelector("#task-empty")
const taskPlayer = document.querySelector("#task-player")
const taskPlayerVideo = document.querySelector("#task-player-video")
const taskPlayerTitle = document.querySelector("#task-player-title")
const tasksById = new Map()
let firstPaint = true
let pulling = false

function statusClass(status) {
  if (status === "succeeded") return "is-done"
  if (status === "failed" || status === "expired" || status === "cancelled") return "is-failed"
  return ""
}

function taskCard() {
  const card = document.createElement("article")
  card.className = "film-task"
  card.innerHTML = `
    <div class="film-task-copy">
      <div class="film-task-title">
        <strong></strong>
        <span class="film-task-status"></span>
        <button class="film-task-drop ghost" type="button">删除</button>
      </div>
      <small class="film-task-meta"></small>
      <ol class="film-task-stages">
        <li data-stage="model">模型生成</li>
        <li data-stage="subs">合成字幕</li>
      </ol>
      <p class="film-task-line"></p>
      <p class="film-task-line"></p>
      <div class="film-task-progress" hidden>
        <div class="film-task-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="生成进度">
          <span class="film-task-progress-fill"></span>
        </div>
        <small class="film-task-progress-note"></small>
      </div>
    </div>
    <div class="film-task-media">
      <button class="film-task-clip" data-kind="plain" type="button" aria-label="预览无字幕" hidden>
        <video muted playsinline preload="metadata" tabindex="-1"></video>
        <span>无字幕</span>
      </button>
      <button class="film-task-clip" data-kind="video" type="button" aria-label="预览成片" hidden>
        <video muted playsinline preload="metadata" tabindex="-1"></video>
        <span>有字幕</span>
      </button>
    </div>
  `
  return card
}

function expectGenerateSeconds(task) {
  const seconds = [5, 10, 15, 20, 25, 30].includes(Number(task.duration)) ? Number(task.duration) : 15
  const perSecond = task.resolution === "1080p" ? 16 : task.resolution === "480p" ? 8 : 12
  return Math.max(40, seconds * perSecond)
}

function minuteText(seconds) {
  const minutes = Math.max(1, Math.ceil(Number(seconds) / 60))
  return `${minutes} 分钟`
}

function progressView(task, now) {
  const expect = expectGenerateSeconds(task)
  if (task.status === "submitting" || task.status === "queued") {
    const waited = Math.max(0, (now - Date.parse(task.createdAt || "")) / 1000)
    return {
      ratio: Math.min(0.18, 0.06 + (Number.isFinite(waited) ? waited : 0) / 240 * 0.12),
      note: `开始后大约还要 ${minuteText(expect)}`,
    }
  }
  const ran = Math.max(0, (now - Date.parse(task.runningAt || task.createdAt || "")) / 1000)
  if (ran >= expect) {
    return { ratio: 0.95, note: "已经超过预估，还在生成" }
  }
  return {
    ratio: 0.18 + (ran / expect) * 0.77,
    note: `大约还要 ${minuteText(expect - ran)}`,
  }
}

function stageMarks(task) {
  const subsFailed = task.status === "failed" && task.phase === "subs"
  const modelFailed = task.status === "failed" && task.phase !== "subs"
  const modelDone = task.status === "succeeded" || task.status === "subtitling" || subsFailed
  const subsDone = task.status === "succeeded" && task.phase === "done"
  const subsSkipped = task.status === "succeeded" && !subsDone
  const model = modelFailed ? "没成" : modelDone ? "好了" : "进行中"
  const subs = subsFailed ? "没成" : subsDone ? "好了" : task.status === "subtitling" ? "进行中" : subsSkipped ? "未印" : "等待"
  return {
    model: { text: `模型生成 · ${model}`, className: modelFailed ? "is-failed" : modelDone ? "is-done" : "is-current" },
    subs: { text: `合成字幕 · ${subs}`, className: subsFailed ? "is-failed" : subsDone ? "is-done" : task.status === "subtitling" ? "is-current" : "" },
  }
}

function paintStages(card, task) {
  const marks = stageMarks(task)
  for (const item of card.querySelectorAll(".film-task-stages li")) {
    const mark = marks[item.dataset.stage]
    item.textContent = mark.text
    item.className = mark.className
  }
}
function paintProgress(card, task, now) {
  const box = card.querySelector(".film-task-progress")
  const model = task.status === "submitting" || task.status === "queued" || task.status === "running"
  const subtitling = task.status === "subtitling"
  box.hidden = Boolean(task.videoUrl) || (!model && !subtitling)
  if (box.hidden) return
  const view = subtitling
    ? { ratio: 1, note: "正在按口播时间把字印上去" }
    : progressView(task, now)
  const percent = Math.round(view.ratio * 100)
  const track = box.querySelector(".film-task-progress-track")
  track.setAttribute("aria-valuenow", String(percent))
  box.querySelector(".film-task-progress-fill").style.width = `${percent}%`
  box.querySelector(".film-task-progress-note").textContent = view.note
}

function coverTask(tasks) {
  const sourced = tasks.find((task) => task.sourceUrl)
  if (sourced) return sourced
  const finished = tasks.filter((task) => task.videoUrl)
  finished.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
  if (finished[0]) return finished[0]
  return tasks.find((task) => task.sourceStill) || tasks[0]
}

function fillSource(group, task) {
  const play = group.querySelector(".task-group-play")
  const source = group.querySelector(".task-group-source")
  const still = group.querySelector(".task-group-still")
  const blank = group.querySelector(".task-group-blank")
  const cover = !task.sourceUrl && task.videoUrl ? `${task.videoUrl}#t=0.1` : ""
  play.disabled = !task.sourceUrl
  if (task.sourceUrl) {
    const src = `${task.sourceUrl}#t=0.1`
    if (source.getAttribute("src") !== src) source.src = src
    source.hidden = false
    still.hidden = true
    blank.hidden = true
  } else if (cover) {
    if (source.getAttribute("src") !== cover) source.src = cover
    source.hidden = false
    still.hidden = true
    blank.hidden = true
  } else if (task.sourceStill) {
    if (still.getAttribute("src") !== task.sourceStill) still.src = task.sourceStill
    source.hidden = true
    still.hidden = false
    blank.hidden = true
  } else {
    source.hidden = true
    still.hidden = true
    blank.hidden = false
  }
}

function groupTasks(items) {
  const groups = []
  const byKey = new Map()
  for (const task of items) {
    const key = task.groupKey || task.id
    let group = byKey.get(key)
    if (!group) {
      group = { key, tasks: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.tasks.push(task)
  }
  return groups
}

function groupShell() {
  const group = document.createElement("section")
  group.className = "task-group is-folded"
  group.innerHTML = `
    <header class="task-group-head">
      <button class="task-group-play" type="button" aria-label="查看原片">
        <video class="task-group-source" muted playsinline preload="metadata" tabindex="-1"></video>
        <img class="task-group-still" alt="" hidden>
        <div class="task-group-blank" hidden>
          <span data-icon="film"></span>
          <em>从零</em>
        </div>
        <span>原片</span>
      </button>
      <div class="task-group-copy">
        <strong></strong>
        <small></small>
      </div>
      <div class="task-group-actions">
        <button class="task-group-toggle" data-icon="chevron" type="button" aria-expanded="false"><span>展开</span></button>
        <button class="task-group-films" data-icon="folder" type="button">打开生成的所有视频文件夹</button>
      </div>
    </header>
    <div class="task-group-fold">
      <div class="task-group-items"></div>
    </div>
  `
  if (typeof mountIcons === "function") mountIcons(group)
  return group
}

function motionReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function setGroupFold(group, folded, animate) {
  const toggle = group.querySelector(".task-group-toggle")
  const label = toggle.querySelector("span")
  const opening = !folded && group.classList.contains("is-folded")
  toggle.setAttribute("aria-expanded", folded ? "false" : "true")
  label.textContent = folded ? "展开" : "收起"
  if (!animate || motionReduced()) {
    group.classList.toggle("is-folded", folded)
    group.classList.remove("is-opening", "is-closing")
    return
  }
  if (opening) {
    group.classList.remove("is-folded", "is-closing")
    group.classList.add("is-opening")
    window.setTimeout(() => group.classList.remove("is-opening"), 320)
    return
  }
  if (!folded || group.classList.contains("is-closing")) return
  group.classList.add("is-closing")
  group.classList.remove("is-opening")
  window.setTimeout(() => {
    group.classList.add("is-folded")
    group.classList.remove("is-closing")
  }, 280)
}

function paintClip(button, url, label) {
  const video = button.querySelector("video")
  const show = Boolean(url)
  if (show) {
    const src = `${url}#t=0.1`
    if (video.getAttribute("src") !== src) video.src = src
    button.querySelector("span").textContent = label
    button.setAttribute("aria-label", `预览${label}`)
  }
  const arrived = show && button.hidden && !firstPaint
  button.hidden = !show
  if (arrived) {
    button.classList.add("is-entering")
    button.addEventListener("animationend", () => button.classList.remove("is-entering"), { once: true })
  }
}

const VERSION_ICONS = {
  "UGC 种草": "kind-ugc",
  "带货": "kind-sell",
  "短剧": "kind-drama",
  "产品演示": "kind-demo",
  "产品口播": "kind-speak",
  "TVC 广告": "kind-tvc",
  "痛点解决": "kind-pain",
  "开箱种草": "kind-unbox",
  "反应展示": "kind-react",
  "原稿": "kind-script",
}

function versionIcon(title) {
  const text = String(title || "").trim()
  if (VERSION_ICONS[text]) return VERSION_ICONS[text]
  return VERSION_ICONS[text.replace(/\s+\d+$/, "")] || ""
}

function paintVersion(node, title) {
  const text = title || "这一条"
  const icon = versionIcon(text)
  let label = node.querySelector("span")
  if (!label) {
    node.textContent = ""
    label = document.createElement("span")
    node.append(label)
  }
  label.textContent = text
  if ((node.dataset.icon || "") === icon && node.querySelector(".icon")) return
  node.querySelectorAll(".icon").forEach((item) => item.remove())
  if (icon) node.dataset.icon = icon
  else delete node.dataset.icon
  node.classList.toggle("with-icon", Boolean(icon))
  if (icon && typeof decorateIcon === "function") decorateIcon(node)
}

function fillCard(card, task, enter) {
  card.dataset.id = task.id
  paintVersion(card.querySelector(".film-task-title strong"), task.version)
  const status = card.querySelector(".film-task-status")
  status.textContent = task.label || ""
  status.classList.toggle("is-done", statusClass(task.status) === "is-done")
  status.classList.toggle("is-failed", statusClass(task.status) === "is-failed")
  const bits = []
  if (task.duration) bits.push(`${task.duration} 秒`)
  if (task.resolution) bits.push(task.resolution)
  const meta = card.querySelector(".film-task-meta")
  meta.textContent = bits.join(" · ")
  meta.hidden = bits.length === 0
  const lines = card.querySelectorAll(".film-task-line")
  const preview = Array.isArray(task.preview) ? task.preview : []
  lines[0].textContent = preview[0] || ""
  lines[1].textContent = preview[1] || ""
  lines[0].hidden = !preview[0]
  lines[1].hidden = !preview[1]
  paintClip(card.querySelector('[data-kind="plain"]'), task.plainUrl, "无字幕")
  paintClip(card.querySelector('[data-kind="video"]'), task.videoUrl, task.plainUrl ? "有字幕" : "成片")
  paintStages(card, task)
  paintProgress(card, task, Date.now())
  if (enter) {
    card.classList.add("is-entering")
    card.addEventListener("animationend", () => card.classList.remove("is-entering"), { once: true })
  }
}

function paintGroup(group, bundle, enter) {
  group.dataset.group = bundle.key
  const lead = bundle.tasks.find((task) => task.sourceUrl || task.sourceStill) || bundle.tasks[0]
  fillSource(group, coverTask(bundle.tasks))
  group.querySelector(".task-group-copy strong").textContent = lead.name || "未命名片子"
  const count = bundle.tasks.length
  group.querySelector(".task-group-copy small").textContent = count > 1 ? `原片 · ${count} 条成片` : "原片 · 1 条成片"
  const list = group.querySelector(".task-group-items")
  const ids = new Set(bundle.tasks.map((task) => task.id))
  for (const card of [...list.children]) {
    if (!ids.has(card.dataset.id)) card.remove()
  }
  bundle.tasks.forEach((task, index) => {
    let card = list.querySelector(`[data-id="${CSS.escape(task.id)}"]`)
    const fresh = !card
    if (!card) card = taskCard()
    fillCard(card, task, fresh && !firstPaint)
    const current = list.children[index]
    if (current !== card) list.insertBefore(card, current || null)
  })
  if (enter) {
    group.classList.add("is-entering")
    group.addEventListener("animationend", () => group.classList.remove("is-entering"), { once: true })
  }
}

function paintTasks(tasks) {
  const items = Array.isArray(tasks) ? tasks : []
  const groups = groupTasks(items)
  tasksById.clear()
  items.forEach((task) => tasksById.set(task.id, task))
  taskEmpty.hidden = items.length > 0
  taskList.hidden = items.length === 0
  const keys = new Set(groups.map((group) => group.key))
  for (const group of [...taskList.children]) {
    if (!keys.has(group.dataset.group)) group.remove()
  }
  groups.forEach((bundle, index) => {
    let group = taskList.querySelector(`[data-group="${CSS.escape(bundle.key)}"]`)
    const fresh = !group
    if (!group) group = groupShell()
    paintGroup(group, bundle, fresh && !firstPaint)
    const current = taskList.children[index]
    if (current !== group) taskList.insertBefore(group, current || null)
  })
  firstPaint = false
}

async function pullTasks() {
  if (pulling) return
  pulling = true
  try {
    paintTasks(await window.pianxi.listFilmTasks())
  } catch (error) {
    if (!taskList.children.length) {
      taskEmpty.hidden = false
      taskList.hidden = true
      const text = taskEmpty.querySelector("p")
      if (text) text.textContent = error && error.message ? error.message : "任务列表没有打开。"
    }
  } finally {
    pulling = false
  }
}

function openResult(task, kind) {
  const url = kind === "source"
    ? task && task.sourceUrl
    : kind === "plain"
      ? task && task.plainUrl
      : task && task.videoUrl
  if (!url) return
  const which = kind === "source" ? "原片" : kind === "plain" ? "无字幕" : (task.plainUrl ? "有字幕" : "成片")
  const title = kind === "source" ? (task.name || "原片") : (task.version || task.name || "成片")
  taskPlayerTitle.textContent = `${title} · ${which}`
  if (taskPlayerVideo.getAttribute("src") !== url) taskPlayerVideo.src = url
  taskPlayer.hidden = false
  requestAnimationFrame(() => taskPlayer.classList.add("is-open"))
  taskPlayerVideo.play().catch(() => {})
}

function closeResult() {
  if (taskPlayer.hidden) return
  taskPlayer.classList.remove("is-open")
  const finish = () => {
    taskPlayer.hidden = true
    taskPlayerVideo.pause()
    taskPlayerVideo.src = ""
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finish()
  else window.setTimeout(finish, 300)
}

let confirmPop = null
let confirmAnchor = null

function closeConfirm() {
  if (confirmPop) confirmPop.remove()
  confirmPop = null
  confirmAnchor = null
}

function askDrop(anchor, message, run) {
  closeConfirm()
  const pop = document.createElement("div")
  pop.className = "cast-confirm"
  pop.dataset.popWidth = "280"
  const text = document.createElement("p")
  text.textContent = message
  const choice = document.createElement("div")
  choice.className = "cast-confirm-actions"
  const cancel = document.createElement("button")
  cancel.type = "button"
  cancel.className = "ghost"
  cancel.textContent = "先留着"
  cancel.addEventListener("click", closeConfirm)
  const go = document.createElement("button")
  go.type = "button"
  go.className = "danger"
  go.textContent = "删掉"
  go.addEventListener("click", () => {
    closeConfirm()
    run()
  })
  choice.append(cancel, go)
  pop.append(text, choice)
  document.body.append(pop)
  confirmPop = pop
  confirmAnchor = anchor
  const rect = anchor.getBoundingClientRect()
  const width = Math.min(280, window.innerWidth - 16)
  pop.style.width = `${width}px`
  const height = pop.offsetHeight
  let left = rect.left + rect.width / 2 - width / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  let top = rect.bottom + 8
  const below = top + height <= window.innerHeight - 8
  if (!below) top = Math.max(8, rect.top - height - 8)
  pop.style.left = `${left}px`
  pop.style.top = `${top}px`
  pop.classList.toggle("is-below", below)
  pop.style.setProperty("--arrow-x", `${rect.left + rect.width / 2 - left}px`)
}

function waitMotion() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, 280))
}

async function dropTask(card) {
  const group = card.closest(".task-group")
  const list = group && group.querySelector(".task-group-items")
  const last = list && list.querySelectorAll(".film-task").length === 1
  card.classList.add("is-leaving")
  await waitMotion()
  const tasks = await window.pianxi.dropFilmTask(card.dataset.id)
  if (last && group) {
    group.classList.add("is-leaving")
    await waitMotion()
  }
  paintTasks(tasks)
}

taskList.addEventListener("click", (event) => {
  const drop = event.target.closest(".film-task-drop")
  if (drop) {
    const card = drop.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (!task) return
    const row = task.version || "这一条"
    const title = task.name ? `${task.name} · ${row}` : row
    const kept = task.videoUrl || task.plainUrl
    const message = kept
      ? `删掉「${title}」这条任务记录？删掉之后，任务列表里就看不到这一条了。已经生成的片子还留着。`
      : `删掉「${title}」这条任务记录？删掉之后，任务列表里就看不到这一条了。`
    askDrop(drop, message, () => dropTask(card))
    return
  }
  const source = event.target.closest(".task-group-play")
  if (source) {
    const group = source.closest(".task-group")
    const task = [...tasksById.values()].find((item) => (item.groupKey || item.id) === group.dataset.group && item.sourceUrl)
    if (task) openResult(task, "source")
    return
  }
  const toggle = event.target.closest(".task-group-toggle")
  if (toggle) {
    const group = toggle.closest(".task-group")
    setGroupFold(group, !group.classList.contains("is-folded") && !group.classList.contains("is-closing"), true)
    return
  }
  const films = event.target.closest(".task-group-films")
  if (films) {
    const group = films.closest(".task-group")
    window.pianxi.openFilmsFolder(group && group.dataset.group).then((error) => {
      if (error) showToast(String(error))
    }).catch((error) => {
      showToast(error && error.message ? error.message : "文件夹没有打开。")
    })
    return
  }
  const button = event.target.closest(".film-task-clip")
  if (!button) return
  const card = button.closest(".film-task")
  if (!card) return
  openResult(tasksById.get(card.dataset.id), button.dataset.kind)
})

document.querySelector("#task-player-close").addEventListener("click", closeResult)
taskPlayer.addEventListener("click", (event) => {
  if (event.target === taskPlayer) closeResult()
})
document.addEventListener("click", (event) => {
  if (!confirmPop) return
  if (confirmPop.contains(event.target) || (confirmAnchor && confirmAnchor.contains(event.target))) return
  closeConfirm()
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && confirmPop) {
    closeConfirm()
    return
  }
  if (event.key === "Escape" && !taskPlayer.hidden) closeResult()
})

function tickProgress() {
  const now = Date.now()
  for (const card of taskList.querySelectorAll(".film-task")) {
    const task = tasksById.get(card.dataset.id)
    if (task) paintProgress(card, task, now)
  }
}

pullTasks()
window.setInterval(pullTasks, 4000)
window.setInterval(tickProgress, 1000)
