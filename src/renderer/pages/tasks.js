const embedded = document.body.classList.contains("archive")
const focusJob = new URLSearchParams(location.search).get("job") || ""
let revealedJob = false
const taskList = document.querySelector("#task-list")
const taskEmpty = document.querySelector("#task-empty")
const posterList = document.querySelector("#poster-task-list")
const posterEmpty = document.querySelector("#poster-task-empty")
const taskBoard = document.querySelector(embedded ? ".project-board" : ".task-board")
const openClips = new Set()
try {
  const saved = JSON.parse(sessionStorage.getItem("pianxi-open-clips") || "[]")
  if (Array.isArray(saved)) saved.forEach((id) => { if (id) openClips.add(id) })
} catch { /* 这一页先按收起显示 */ }
const taskLinkWires = document.querySelector("#task-link-wires")
const taskLinkActions = document.querySelector("#task-link-actions")
const taskLinkCut = document.querySelector("#task-link-cut")
const taskLinkMerge = document.querySelector("#task-link-merge")
const taskPlayer = document.querySelector("#task-player")
const taskPlayerVideo = document.querySelector("#task-player-video")
const taskPlayerTitle = document.querySelector("#task-player-title")
const tasksById = new Map()
const pickedFilms = new Set()
let pickingMerge = false
let firstPaint = true
let pulling = false
let latestJobs = []
let latestTaskItems = []
const hiddenPosterIds = new Set()
let taskLinks = []
let linkDrag = null
let activeLinkId = ""
let wireHotId = ""
let wireLayoutFrame = 0
let wireMotionFrame = 0
const wireLayoutWatch = typeof ResizeObserver === "function"
  ? new ResizeObserver(() => {
    if (wireLayoutFrame) return
    wireLayoutFrame = requestAnimationFrame(() => {
      wireLayoutFrame = 0
      paintLinkWires()
    })
  })
  : null

function watchGroupLayout(group) {
  if (!wireLayoutWatch || !group || group.dataset.wireWatch) return
  group.dataset.wireWatch = "1"
  wireLayoutWatch.observe(group)
}

function trackWireMotion(ms = 320) {
  if (motionReduced()) {
    paintLinkWires()
    return
  }
  const until = performance.now() + ms
  if (wireMotionFrame) cancelAnimationFrame(wireMotionFrame)
  const tick = (now) => {
    paintLinkWires()
    if (now < until) wireMotionFrame = requestAnimationFrame(tick)
    else wireMotionFrame = 0
  }
  wireMotionFrame = requestAnimationFrame(tick)
}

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
        <button class="film-task-drop ghost" type="button">删除记录</button>
      </div>
      <small class="film-task-meta"></small>
      <ol class="film-task-stages">
        <li data-stage="model">模型生成</li>
        <li data-stage="subs">合成字幕</li>
      </ol>
      <button class="film-task-review" type="button" hidden>校对字幕</button>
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
      <div class="film-task-plain" hidden>
        <button class="film-task-clip" data-kind="plain" type="button" aria-label="预览无字幕">
          <video muted playsinline preload="metadata" tabindex="-1"></video>
          <span>无字幕</span>
        </button>
        <div class="film-task-hover">
          <label class="film-task-pick"><input type="checkbox" aria-label="选中这条视频"></label>
          <button class="film-task-edit" type="button">编辑</button>
          <button class="film-task-continue" type="button">创作</button>
        </div>
      </div>
      <div class="film-task-shot" hidden>
        <button class="film-task-clip" data-kind="video" type="button" aria-label="预览成片">
          <video muted playsinline preload="metadata" tabindex="-1"></video>
          <span>有字幕</span>
        </button>
        <div class="film-task-hover">
          <label class="film-task-pick"><input type="checkbox" aria-label="选中这条视频"></label>
          <button class="film-task-edit" type="button">编辑</button>
          <button class="film-task-continue" type="button" hidden>创作</button>
          <button class="film-task-resub" type="button">字幕合成</button>
        </div>
      </div>
    </div>
  `
  return card
}

function expectGenerateSeconds(task) {
  const seconds = [5, 10, 15, 20, 25, 30].includes(Number(task.duration)) ? Number(task.duration) : 15
  const perSecond = task.resolution === "1080p" ? 16 : 12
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
  const reviewing = task.status === "review"
  const modelDone = task.status === "succeeded" || task.status === "subtitling" || subsFailed || reviewing
  const subsDone = task.status === "succeeded" && task.phase === "done"
  const subsSkipped = task.status === "succeeded" && !subsDone
  const model = modelFailed ? "没成" : modelDone ? "好了" : "进行中"
  const subs = subsFailed ? "没成" : subsDone ? "好了" : task.status === "subtitling" ? "进行中" : reviewing ? "等校对" : subsSkipped ? "未印" : "等待"
  return {
    model: { text: `模型生成 · ${model}`, className: modelFailed ? "is-failed" : modelDone ? "is-done" : "is-current" },
    subs: { text: `合成字幕 · ${subs}`, className: subsFailed ? "is-failed" : subsDone ? "is-done" : (task.status === "subtitling" || reviewing) ? "is-current" : "" },
  }
}

function synthesisBusy(task) {
  return Boolean(task) && (task.status === "subtitling" || burningIds.has(task.id))
}

function paintStages(card, task) {
  const marks = stageMarks(task)
  for (const item of card.querySelectorAll(".film-task-stages li")) {
    const mark = marks[item.dataset.stage]
    item.textContent = mark.text
    item.className = mark.className
    item.hidden = false
  }
}
function paintProgress(card, task, now) {
  const box = card.querySelector(".film-task-progress")
  const model = task.status === "submitting" || task.status === "queued" || task.status === "running"
  box.hidden = Boolean(task.videoUrl) || !model
  if (box.hidden) return
  const view = progressView(task, now)
  const percent = Math.round(view.ratio * 100)
  const track = box.querySelector(".film-task-progress-track")
  track.setAttribute("aria-valuenow", String(percent))
  box.querySelector(".film-task-progress-fill").style.width = `${percent}%`
  box.querySelector(".film-task-progress-note").textContent = view.note
}

function playableFilm(task) {
  if (!task) return ""
  return task.videoUrl || task.plainUrl || ""
}

function coverTask(tasks) {
  const sourced = tasks.find((task) => task.sourceUrl)
  if (sourced) return sourced
  const finished = tasks.filter((task) => playableFilm(task))
  finished.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  if (finished[0]) return finished[0]
  return tasks.find((task) => task.sourceStill) || tasks[0]
}

function fillSource(group, task) {
  const play = group.querySelector(".task-group-play")
  const source = group.querySelector(".task-group-source")
  const still = group.querySelector(".task-group-still")
  const blank = group.querySelector(".task-group-blank")
  const film = playableFilm(task)
  const cover = !task.sourceUrl && film ? `${film}#t=0.1` : ""
  play.disabled = !(task.sourceUrl || film)
  if (task.sourceUrl) {
    showMedia(source, `${task.sourceUrl}#t=0.1`)
    source.hidden = false
    still.hidden = true
    blank.hidden = true
  } else if (cover) {
    showMedia(source, cover)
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
    <button class="task-link-port" type="button" aria-label="拖到另一边，或点开选择要关联的项目">
      <span data-icon="plus"></span>
    </button>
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
        <button class="task-group-films" data-icon="folder" type="button">打开文件夹</button>
        <button class="task-group-merge" data-icon="film" type="button"><span>合并原片</span></button>
        <button class="task-group-subs" data-icon="pencil" type="button" hidden>合成字幕</button>
        <button class="task-group-clear" data-icon="trash" type="button">删除</button>
      </div>
    </header>
    <div class="task-group-fold">
      <div class="task-group-fold-body">
        <div class="task-pick-bar" hidden>
          <span>已选 0 条</span>
          <button class="task-pick-merge" data-icon="film" type="button">合成视频</button>
          <button class="task-pick-subs" data-icon="pencil" type="button">合成字幕</button>
          <button class="task-pick-clear ghost" type="button">取消选择</button>
        </div>
        <div class="task-group-items"></div>
      </div>
    </div>
  `
  if (typeof mountIcons === "function") mountIcons(group)
  return group
}

function motionReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function rememberClip(group) {
  if (!embedded || !group) return
  const id = group.dataset.job || group.dataset.group || ""
  if (!id) return
  const open = !group.classList.contains("is-folded") && !group.classList.contains("is-closing")
  if (open) openClips.add(id)
  else openClips.delete(id)
  try { sessionStorage.setItem("pianxi-open-clips", JSON.stringify([...openClips])) } catch { /* 记不住就这一次先展开 */ }
}

function setGroupFold(group, folded, animate) {
  const toggle = group.querySelector(".task-group-toggle")
  if (!toggle) return
  const label = toggle.querySelector("span")
  const opening = !folded && group.classList.contains("is-folded")
  toggle.setAttribute("aria-expanded", folded ? "false" : "true")
  label.textContent = folded ? "展开" : "收起"
  if (!animate || motionReduced()) {
    group.classList.toggle("is-folded", folded)
    group.classList.remove("is-opening", "is-closing")
    if (!folded) armFoldMedia(group)
    paintLinkWires()
    rememberClip(group)
    return
  }
  if (opening) {
    group.classList.remove("is-folded", "is-closing")
    group.classList.add("is-opening")
    armFoldMedia(group)
    trackWireMotion(360)
    window.setTimeout(() => group.classList.remove("is-opening"), 320)
    rememberClip(group)
    return
  }
  if (!folded || group.classList.contains("is-closing")) return
  group.classList.add("is-closing")
  group.classList.remove("is-opening")
  trackWireMotion(340)
  window.setTimeout(() => {
    group.classList.add("is-folded")
    group.classList.remove("is-closing")
    paintLinkWires()
    rememberClip(group)
  }, 280)
}

function showMedia(node, url) {
  if (!node || !url || node.dataset.clip === url) return
  node.dataset.clip = url
  node.preload = "metadata"
  node.src = url
}

function armFoldMedia(group) {
  if (!group) return
  for (const button of group.querySelectorAll("[data-pending]")) {
    const video = button.querySelector("video")
    showMedia(video, button.dataset.pending || "")
    delete button.dataset.pending
  }
}

function paintClip(button, url, label) {
  const video = button.querySelector("video")
  const show = Boolean(url)
  if (show) {
    const full = `${url}#t=0.1`
    const folded = Boolean(button.closest(".is-folded"))
    if (folded && (!video || video.dataset.clip !== full)) button.dataset.pending = full
    else {
      showMedia(video, full)
      delete button.dataset.pending
    }
    button.querySelector("span").textContent = label
    button.setAttribute("aria-label", `预览${label}`)
  } else {
    delete button.dataset.pending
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
  const busy = synthesisBusy(task)
  status.hidden = busy
  status.textContent = busy ? "" : (task.label || "")
  status.classList.toggle("is-done", !busy && statusClass(task.status) === "is-done")
  status.classList.toggle("is-failed", !busy && statusClass(task.status) === "is-failed")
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
  const plain = card.querySelector('[data-kind="plain"]')
  paintClip(plain, task.plainUrl, "无字幕")
  const plainWrap = plain && plain.closest(".film-task-plain")
  if (plainWrap) plainWrap.hidden = plain.hidden
  const finished = card.querySelector('[data-kind="video"]')
  paintClip(finished, task.videoUrl, task.plainUrl ? "有字幕" : "成片")
  const shot = finished.closest(".film-task-shot")
  if (shot) {
    shot.hidden = finished.hidden
    const resub = shot.querySelector(".film-task-resub")
    if (resub) resub.hidden = !task.plainUrl
    const again = shot.querySelector(".film-task-continue")
    if (again) again.hidden = Boolean(task.plainUrl) || finished.hidden
  }
  card.querySelectorAll(".film-task-edit").forEach((button) => {
    button.hidden = !task.jobId
  })
  paintStages(card, task)
  paintProgress(card, task, Date.now())
  if (burnMeters.has(task.id)) paintBurnMeter(task.id, burnMeters.get(task.id))
  else card.querySelector(".film-task-burn")?.remove()
  const review = card.querySelector(".film-task-review")
  if (review) review.hidden = task.status !== "review"
  if (enter) {
    card.classList.add("is-entering")
    card.addEventListener("animationend", () => card.classList.remove("is-entering"), { once: true })
  }
}

function readySubTasks(tasks) {
  return (Array.isArray(tasks) ? tasks : []).filter((task) => {
    if (!task || !task.plainUrl || burningIds.has(task.id)) return false
    if (task.status === "subtitling") return false
    const lines = Array.isArray(task.lines) ? task.lines.map((line) => String(line || "").trim()).filter(Boolean) : []
    if (!lines.length) return false
    return task.status === "review" || (task.status === "failed" && task.phase === "subs")
  })
}

function paintGroupSubs(group, tasks) {
  const button = group.querySelector(".task-group-subs")
  if (!button) return
  const ready = readySubTasks(tasks)
  button.hidden = ready.length === 0
  button.disabled = ready.length === 0
  button.textContent = ready.length > 1 ? `合成字幕（${ready.length}）` : "合成字幕"
  if (typeof mountIcons === "function") mountIcons(button)
}

function paintGroup(group, bundle, enter) {
  group.dataset.group = bundle.key
  const lead = bundle.tasks.find((task) => task.sourceUrl || task.sourceStill) || bundle.tasks[0]
  fillSource(group, coverTask(bundle.tasks))
  group.querySelector(".task-group-copy strong").textContent = lead.name || "未命名片子"
  const count = bundle.tasks.length
  group.querySelector(".task-group-copy small").textContent = `${count} 条成片`
  paintKind(group, jobFor(bundle), bundle.tasks)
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
  paintGroupSubs(group, bundle.tasks)
  if (enter) {
    group.classList.add("is-entering")
    group.addEventListener("animationend", () => group.classList.remove("is-entering"), { once: true })
  }
}

function belongsToJob(task, jobId) {
  return task.jobId === jobId || task.groupKey === jobId || String(task.groupKey || "").includes(`/${jobId}/`)
}

function placeGroups(listNode, emptyNode, groups) {
  emptyNode.hidden = groups.length > 0
  listNode.hidden = groups.length === 0
  const keys = new Set(groups.map((group) => group.key))
  for (const group of [...listNode.children]) {
    if (!keys.has(group.dataset.group)) {
      if (wireLayoutWatch && group.dataset.wireWatch) wireLayoutWatch.unobserve(group)
      group.remove()
    }
  }
  groups.forEach((bundle, index) => {
    let group = listNode.querySelector(`[data-group="${CSS.escape(bundle.key)}"]`)
    const fresh = !group
    if (!group) group = groupShell()
    if (bundle.tasks.length) paintGroup(group, bundle, fresh && !firstPaint)
    else {
      group.querySelector(".task-group-items").replaceChildren()
      paintGroupSubs(group, [])
    }
    if (bundle.poster) dressPoster(group, bundle.poster, bundle.tasks.length)
    watchGroupLayout(group)
    const current = listNode.children[index]
    if (current !== group) listNode.insertBefore(group, current || null)
  })
}

function sealText(job) {
  if (!job) return "视频复刻"
  if (job.poster) return "店铺图片"
  if (job.free) return "自由创作"
  if (job.long) return "长视频"
  if (job.blank) return "口播"
  return "视频复刻"
}

function jobFor(bundle) {
  const ids = new Set()
  if (bundle && bundle.key) ids.add(bundle.key)
  for (const task of (bundle && bundle.tasks) || []) {
    if (task.jobId) ids.add(task.jobId)
    if (task.groupKey) ids.add(task.groupKey)
  }
  return latestJobs.find((job) => job && ids.has(job.id)) || null
}

function filledSteps(job, tasks) {
  const labels = job && job.poster
    ? ["生成主图", "生成带货视频", "详情图", "保存到项目"]
    : [job && job.free ? "写下想法" : (job && job.blank ? "写口播" : "分析成片"), "背景故事", "人物场景", "生成视频"]
  const given = new Map(((job && job.stage && job.stage.steps) || []).map((step) => [step.label, step.state || "wait"]))
  if (!job) {
    const list = Array.isArray(tasks) ? tasks : []
    const done = list.some((task) => task.status === "succeeded" || task.status === "review")
    const running = !done && list.some((task) => task.status && !["succeeded", "failed", "expired", "cancelled", "review"].includes(task.status))
    given.set("生成视频", done ? "done" : running ? "current" : "wait")
    if (done || running) given.set(labels[0], "done")
  }
  const video = given.get("生成视频")
  return labels.map((label, index) => {
    if (given.has(label)) return { label, state: given.get(label) }
    if (index === 0 && (video === "done" || video === "current")) return { label, state: "done" }
    return { label, state: "wait" }
  })
}

function paintKind(group, job, tasks) {
  if (!group) return
  let seal = group.querySelector(".kind-seal")
  if (!seal) {
    seal = document.createElement("span")
    seal.className = "kind-seal"
    group.append(seal)
  }
  seal.textContent = sealText(job)
  paintSteps(group, filledSteps(job, tasks))
}

function paintSteps(host, steps) {
  if (!host) return
  const items = Array.isArray(steps) ? steps : []
  let list = host.querySelector(".project-steps")
  if (!items.length) {
    if (list) list.remove()
    return
  }
  if (!list) {
    list = document.createElement("ol")
    list.className = "project-steps"
  }
  const head = host.querySelector(".task-group-head")
  if (list.parentElement !== host || list.previousElementSibling !== head) {
    host.insertBefore(list, head ? head.nextSibling : null)
  }
  const signature = items.map((step) => `${step.label}:${step.state}`).join("|")
  if (list.dataset.steps === signature) return
  list.dataset.steps = signature
  list.replaceChildren()
  items.forEach((step) => {
    const item = document.createElement("li")
    item.className = step.state || "wait"
    const node = document.createElement("span")
    node.className = "step-node"
    const label = document.createElement("span")
    label.className = "step-label"
    label.textContent = step.label
    item.append(node, label)
    list.append(item)
  })
}

function dressPoster(group, job, count) {
  group.dataset.poster = job.id
  group.dataset.group = job.id
  const title = group.querySelector(".task-group-copy strong")
  const meta = group.querySelector(".task-group-copy small")
  title.textContent = job.title || job.name || "商品图"
  meta.textContent = count ? `${count} 条视频` : "还没有视频"
  paintKind(group, job, [])
  let edit = group.querySelector(".task-group-edit")
  if (!edit) {
    edit = document.createElement("button")
    edit.type = "button"
    edit.className = "task-group-edit"
    edit.dataset.icon = "pencil"
    edit.textContent = "编辑"
    const after = group.querySelector(".task-group-subs") || group.querySelector(".task-group-films")
    after.insertAdjacentElement("afterend", edit)
    if (typeof mountIcons === "function") mountIcons(edit)
  }
  const merge = group.querySelector(".task-group-merge")
  if (merge) merge.hidden = true
  const toggle = group.querySelector(".task-group-toggle")
  toggle.hidden = count === 0
  if (!count) group.classList.add("is-folded")
  const play = group.querySelector(".task-group-play")
  const caption = play.querySelector(":scope > span")
  if (caption) caption.textContent = "封面"
  const blankLabel = group.querySelector(".task-group-blank em")
  if (blankLabel) blankLabel.textContent = "店铺图"
  const mark = group.querySelector(".task-group-blank [data-icon]")
  if (mark && mark.dataset.icon !== "image") {
    mark.dataset.icon = "image"
    mark.classList.remove("with-icon")
    mark.querySelector(".icon")?.remove()
    if (typeof mountIcons === "function") mountIcons(mark.parentElement)
  }
  if (!job.frame || /\.mp4(?:$|[?#])/i.test(job.frame)) return
  const still = group.querySelector(".task-group-still")
  const source = group.querySelector(".task-group-source")
  const blank = group.querySelector(".task-group-blank")
  if (still.getAttribute("src") !== job.frame) still.src = job.frame
  source.hidden = true
  still.hidden = false
  blank.hidden = true
  play.disabled = true
}

function groupSide(group) {
  if (!group) return ""
  if (group.dataset.poster) return "poster"
  const column = group.closest(".task-column")
  return column && column.dataset.side === "poster" ? "poster" : "film"
}

function groupLinkKey(group) {
  if (!group) return ""
  return group.dataset.poster || group.dataset.group || ""
}

function filmJobIds(group) {
  return [...group.querySelectorAll(".film-task")]
    .map((card) => tasksById.get(card.dataset.id))
    .map((task) => task && task.jobId)
    .filter(Boolean)
}

function findGroupByKey(side, key) {
  if (!key) return null
  if (side === "poster") return taskBoard.querySelector(`.task-group[data-poster="${CSS.escape(key)}"]`)
  return [...taskBoard.querySelectorAll(".task-column[data-side='film'] .task-group")]
    .find((group) => group.dataset.group === key || filmJobIds(group).includes(key)) || null
}

function linkForGroup(group) {
  const side = groupSide(group)
  const key = groupLinkKey(group)
  if (!key) return null
  if (side === "poster") return taskLinks.find((item) => item.poster === key) || null
  const jobs = new Set(filmJobIds(group))
  return taskLinks.find((item) => item.film === key || jobs.has(item.film)) || null
}

function actionLinkId() {
  return activeLinkId || wireHotId
}

const WIRE_LINGER_MS = 820
const WIRE_SWITCH_MS = 200
let wireLeaveTimer = 0
let wireSwitchTimer = 0
let wirePendingId = ""
let wirePointer = null

function clearWireHoverTimers() {
  if (wireLeaveTimer) {
    window.clearTimeout(wireLeaveTimer)
    wireLeaveTimer = 0
  }
  if (wireSwitchTimer) {
    window.clearTimeout(wireSwitchTimer)
    wireSwitchTimer = 0
  }
  wirePendingId = ""
}

function noteWirePointer(event) {
  if (!event) return
  wirePointer = { x: event.clientX, y: event.clientY }
}

function wireUnderPointer() {
  if (!wirePointer) return null
  const hit = document.elementFromPoint(wirePointer.x, wirePointer.y)
  const wire = hit && hit.closest && hit.closest(".task-link-wire")
  if (!wire || !wire.dataset.linkId || wire.classList.contains("is-draft")) return null
  return wire.dataset.linkId
}

function syncWireHotAfterPaint() {
  if (linkDrag) return
  const id = wireUnderPointer()
  if (!id) return
  if (id === wireHotId) holdWireHot()
  else if (!wireHotId) setWireHot(id)
  else holdWireHot()
}

function setWireHot(id) {
  wireHotId = id || ""
  for (const group of taskBoard.querySelectorAll(".task-group")) {
    group.classList.toggle("is-wire-hot", Boolean(wireHotId && group.dataset.linkId === wireHotId))
  }
  if (taskLinkWires) {
    for (const path of taskLinkWires.querySelectorAll(".task-link-wire:not(.is-hit):not(.is-draft)")) {
      const linkId = path.dataset.linkId
      const hot = Boolean(linkId && (linkId === wireHotId || linkId === activeLinkId))
      path.classList.toggle("is-hot", hot)
      path.setAttribute("stroke-width", hot ? "3" : "1")
    }
  }
  placeLinkActions()
}

function holdWireHot() {
  clearWireHoverTimers()
}

function requestWireHot(id) {
  const next = String(id || "")
  if (!next) {
    if (wireSwitchTimer) {
      window.clearTimeout(wireSwitchTimer)
      wireSwitchTimer = 0
      wirePendingId = ""
    }
    if (wireLeaveTimer) window.clearTimeout(wireLeaveTimer)
    wireLeaveTimer = window.setTimeout(() => {
      wireLeaveTimer = 0
      clearWireHoverTimers()
      setWireHot("")
    }, WIRE_LINGER_MS)
    return
  }
  if (wireLeaveTimer) {
    window.clearTimeout(wireLeaveTimer)
    wireLeaveTimer = 0
  }
  if (next === wireHotId) {
    if (wireSwitchTimer) {
      window.clearTimeout(wireSwitchTimer)
      wireSwitchTimer = 0
    }
    wirePendingId = ""
    return
  }
  if (wireHotId && wireHotId !== next) {
    if (wirePendingId === next) return
    if (wireSwitchTimer) window.clearTimeout(wireSwitchTimer)
    wirePendingId = next
    wireSwitchTimer = window.setTimeout(() => {
      wireSwitchTimer = 0
      wirePendingId = ""
      setWireHot(next)
    }, WIRE_SWITCH_MS)
    return
  }
  clearWireHoverTimers()
  setWireHot(next)
}

function paintGroupLinks() {
  for (const group of taskBoard.querySelectorAll(".task-group")) {
    const link = linkForGroup(group)
    group.classList.toggle("is-linked", Boolean(link))
    if (link) group.dataset.linkId = link.id
    else delete group.dataset.linkId
    group.classList.toggle("is-pair-hot", Boolean(activeLinkId && link && link.id === activeLinkId))
    group.classList.toggle("is-wire-hot", Boolean(wireHotId && link && link.id === wireHotId))
  }
  paintLinkWires()
}

function portPoint(group) {
  const port = group && group.querySelector(".task-link-port")
  if (!port || !taskBoard) return null
  const board = taskBoard.getBoundingClientRect()
  const rect = port.getBoundingClientRect()
  return {
    x: rect.left + rect.width / 2 - board.left + taskBoard.scrollLeft,
    y: rect.top + rect.height / 2 - board.top + taskBoard.scrollTop,
  }
}

function curvePath(from, to) {
  const dx = Math.max(48, Math.abs(to.x - from.x) * 0.45)
  const c1x = from.x + (to.x >= from.x ? dx : -dx)
  const c2x = to.x + (to.x >= from.x ? -dx : dx)
  return `M ${from.x} ${from.y} C ${c1x} ${from.y}, ${c2x} ${to.y}, ${to.x} ${to.y}`
}

function paintLinkWires() {
  if (!taskLinkWires || !taskBoard) return
  const width = taskBoard.clientWidth
  const height = Math.max(taskBoard.scrollHeight, taskBoard.clientHeight)
  taskLinkWires.setAttribute("viewBox", `0 0 ${width} ${height}`)
  taskLinkWires.setAttribute("width", String(width))
  taskLinkWires.setAttribute("height", String(height))
  taskLinkWires.replaceChildren()
  for (const link of taskLinks) {
    const film = findGroupByKey("film", link.film)
    const poster = findGroupByKey("poster", link.poster)
    if (!film || !poster) continue
    const from = portPoint(film)
    const to = portPoint(poster)
    if (!from || !to) continue
    const hot = activeLinkId === link.id || wireHotId === link.id
    const hit = document.createElementNS("http://www.w3.org/2000/svg", "path")
    hit.setAttribute("d", curvePath(from, to))
    hit.setAttribute("class", "task-link-wire is-hit")
    hit.setAttribute("stroke-width", "18")
    hit.dataset.linkId = link.id
    taskLinkWires.append(hit)
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
    path.setAttribute("d", curvePath(from, to))
    path.setAttribute("class", `task-link-wire${hot ? " is-hot" : ""}`)
    path.setAttribute("stroke-width", hot ? "3" : "1")
    path.dataset.linkId = link.id
    taskLinkWires.append(path)
  }
  if (linkDrag && linkDrag.path) {
    linkDrag.path.setAttribute("stroke-width", "3")
    taskLinkWires.append(linkDrag.path)
  }
  placeLinkActions()
  syncWireHotAfterPaint()
}

function placeLinkActions() {
  const host = taskLinkActions || taskLinkCut
  if (!host) return
  const link = taskLinks.find((item) => item.id === actionLinkId())
  if (!link || linkDrag) {
    host.hidden = true
    return
  }
  const film = findGroupByKey("film", link.film)
  const poster = findGroupByKey("poster", link.poster)
  const from = portPoint(film)
  const to = portPoint(poster)
  if (!from || !to) {
    host.hidden = true
    return
  }
  const x = (from.x + to.x) / 2
  const y = (from.y + to.y) / 2
  host.hidden = false
  host.style.left = `${x}px`
  host.style.top = `${y}px`
  paintLinkMerge(link)
  if (typeof mountIcons === "function") mountIcons(host)
}

function paintLinkMerge(link) {
  if (!taskLinkMerge) return
  const opened = Boolean(link && link.mergedDir)
  const label = opened ? "打开文件夹" : "合并到一个文件夹"
  taskLinkMerge.dataset.mode = opened ? "open" : "merge"
  taskLinkMerge.setAttribute("aria-label", label)
  const text = taskLinkMerge.querySelector("span")
  if (text) text.textContent = label
}

function setActiveLink(id) {
  activeLinkId = id || ""
  paintGroupLinks()
}

function boardPoint(event) {
  const board = taskBoard.getBoundingClientRect()
  return {
    x: event.clientX - board.left + taskBoard.scrollLeft,
    y: event.clientY - board.top + taskBoard.scrollTop,
  }
}

function clearLinkDropMarks() {
  for (const group of taskBoard.querySelectorAll(".task-group.is-drop-target, .task-group.is-linking")) {
    group.classList.remove("is-drop-target", "is-linking")
  }
}

function endLinkDrag(commit) {
  if (!linkDrag) return
  const drag = linkDrag
  linkDrag = null
  taskBoard.classList.remove("is-wiring")
  clearLinkDropMarks()
  if (drag.path) drag.path.remove()
  paintLinkWires()
  if (!commit || !drag.target) return
  const fromSide = drag.side
  const toSide = groupSide(drag.target)
  if (!fromSide || !toSide || fromSide === toSide) return
  function filmKeyOf(group) {
    const key = groupLinkKey(group)
    if (groupSide(group) !== "film") return key
    const jobId = [...group.querySelectorAll(".film-task")]
      .map((card) => tasksById.get(card.dataset.id))
      .find((task) => task && task.jobId)
    return (jobId && jobId.jobId) || key
  }
  const film = fromSide === "film" ? filmKeyOf(drag.source) : filmKeyOf(drag.target)
  const poster = fromSide === "poster" ? groupLinkKey(drag.source) : groupLinkKey(drag.target)
  if (!film || !poster) return
  window.pianxi.linkTaskPair(film, poster).then((item) => {
    taskLinks = taskLinks.filter((link) => link.film !== film && link.poster !== poster)
    if (item) taskLinks.unshift(item)
    activeLinkId = item && item.id || ""
    paintGroupLinks()
    showToast("已经关联上了。")
  }).catch((error) => {
    showToast(error && error.message ? error.message : "没有关联上。")
  })
}

function startLinkDrag(port, event) {
  const source = port.closest(".task-group")
  if (!source || !taskLinkWires) return
  event.preventDefault()
  event.stopPropagation()
  const side = groupSide(source)
  const from = portPoint(source)
  if (!from) return
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
  path.setAttribute("class", "task-link-wire is-draft")
  linkDrag = { source, side, path, target: null }
  taskBoard.classList.add("is-wiring")
  source.classList.add("is-linking")
  activeLinkId = ""
  if (taskLinkActions) taskLinkActions.hidden = true
  else if (taskLinkCut) taskLinkCut.hidden = true
  const point = boardPoint(event)
  path.setAttribute("d", curvePath(from, point))
  taskLinkWires.append(path)
  const move = (next) => {
    if (!linkDrag) return
    const end = boardPoint(next)
    const start = portPoint(linkDrag.source)
    if (start) linkDrag.path.setAttribute("d", curvePath(start, end))
    const hit = document.elementFromPoint(next.clientX, next.clientY)
    const group = hit && hit.closest(".task-group")
    clearLinkDropMarks()
    linkDrag.source.classList.add("is-linking")
    linkDrag.target = null
    if (group && group !== linkDrag.source && groupSide(group) !== linkDrag.side) {
      group.classList.add("is-drop-target")
      linkDrag.target = group
    }
  }
  const up = (next) => {
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", up)
    window.removeEventListener("pointercancel", up)
    move(next)
    endLinkDrag(true)
  }
  window.addEventListener("pointermove", move)
  window.addEventListener("pointerup", up)
  window.addEventListener("pointercancel", up)
}

async function cutActiveLink() {
  const id = actionLinkId()
  if (!id) return
  try {
    taskLinks = await window.pianxi.unlinkTaskPair({ id })
    activeLinkId = ""
    clearWireHoverTimers()
    setWireHot("")
    paintGroupLinks()
    showToast("关联已经裁断。")
  } catch (error) {
    showToast(error && error.message ? error.message : "没有裁断。")
  }
}

async function mergeActiveLink() {
  const id = actionLinkId()
  const link = taskLinks.find((item) => item.id === id)
  if (!link) return
  if (link.mergedDir) {
    try {
      await window.pianxi.openTaskPairFolder({ id: link.id })
    } catch (error) {
      taskLinks = await window.pianxi.listTaskLinks().catch(() => taskLinks)
      placeLinkActions()
      showToast(error && error.message ? error.message : "这个文件夹已经不在了。可以再合并一次。")
    }
    return
  }
  try {
    const result = await window.pianxi.mergeTaskPair({ film: link.film, poster: link.poster })
    if (result && Array.isArray(result.links)) taskLinks = result.links
    else if (result && result.dir) link.mergedDir = result.dir
    placeLinkActions()
    const parts = []
    if (result && result.images) parts.push(`${result.images} 张图`)
    if (result && result.videos) parts.push(`${result.videos} 条视频`)
    showToast(parts.length ? `已经整理好：${parts.join("、")}。` : "已经整理到一个文件夹。")
  } catch (error) {
    showToast(error && error.message ? error.message : "没有合并成文件夹。")
  }
}

function clipKey(tasks, projectId) {
  const keys = [...new Set((Array.isArray(tasks) ? tasks : []).map((task) => String(task.groupKey || task.source || task.jobId || task.id || "")).filter(Boolean))]
  return keys.length === 1 ? keys[0] : projectId
}

function clipNote(tasks, poster) {
  const list = Array.isArray(tasks) ? tasks : []
  const live = list.some((task) => ["submitting", "queued", "running", "subtitling"].includes(task.status))
  const review = list.some((task) => task.status === "review")
  const bits = [list.length ? `${list.length} 条${poster ? "视频" : "成片"}` : "还没有成片"]
  if (live) bits.push("正在生成")
  if (review) bits.push("待校对")
  return bits.join(" · ")
}

function paintEmbeddedGroup(group, tasks) {
  const list = group.querySelector(".task-group-items")
  const empty = group.querySelector(".project-clips-empty")
  const countNode = group.querySelector(".project-clips-count")
  const poster = Boolean(group.dataset.poster)
  const count = tasks.length
  if (countNode) countNode.textContent = clipNote(tasks, poster)
  if (empty) empty.hidden = count > 0
  if (list) list.hidden = count === 0
  const merge = group.querySelector(".task-group-merge")
  if (merge) merge.hidden = poster || count < 2
  const films = group.querySelector(".task-group-films")
  if (films) films.hidden = poster || count === 0
  const clear = group.querySelector(".task-group-clear")
  if (clear) clear.hidden = count === 0
  group.dataset.group = clipKey(tasks, group.dataset.job || "")
  group.dataset.films = group.dataset.job || group.dataset.group || ""
  if (!list) return
  const ids = new Set(tasks.map((task) => task.id))
  for (const card of [...list.children]) {
    if (!ids.has(card.dataset.id)) card.remove()
  }
  tasks.forEach((task, index) => {
    let card = list.querySelector(`[data-id="${CSS.escape(task.id)}"]`)
    const fresh = !card
    if (!card) card = taskCard()
    fillCard(card, task, fresh && !firstPaint)
    const current = list.children[index]
    if (current !== card) list.insertBefore(card, current || null)
  })
  paintGroupSubs(group, tasks)
  if (poster) group.hidden = count === 0
  const wantOpen = openClips.has(group.dataset.job)
  const isOpen = !group.classList.contains("is-folded") && !group.classList.contains("is-closing")
  if (wantOpen !== isOpen && !group.classList.contains("is-opening") && !group.classList.contains("is-closing")) {
    setGroupFold(group, !wantOpen, false)
  }
}

function linkAliases(tasks, projectId) {
  const keys = new Set()
  for (const task of tasks) {
    for (const key of [task.groupKey, task.source, task.jobId]) {
      const text = String(key || "")
      if (text && text !== projectId) keys.add(text)
    }
  }
  return [...keys].join("|")
}

function paintOrphans(bundles) {
  const node = document.querySelector("#project-orphans")
  if (!node) return
  node.hidden = bundles.length === 0
  if (!bundles.length) {
    node.replaceChildren()
    return
  }
  let list = node.querySelector(".orphan-list")
  let empty = node.querySelector(".orphan-empty")
  if (!list) {
    node.innerHTML = `<p class="note">这些成片记录没有对应的项目，还能在这里预览和删除。</p><div class="orphan-list task-list"></div><div class="orphan-empty" hidden></div>`
    list = node.querySelector(".orphan-list")
    empty = node.querySelector(".orphan-empty")
  }
  placeGroups(list, empty, bundles)
  for (const group of list.querySelectorAll(".task-group")) {
    group.classList.add("board-link-card")
    group.dataset.linkSide = "film"
    group.dataset.linkKey = group.dataset.group || ""
    const port = group.querySelector(".task-link-port")
    if (port) port.classList.add("board-link-port")
  }
}

function paintEmbedded(items) {
  if (!window.archiveProjectsReady || !taskBoard) return
  const known = window.archiveProjectIds instanceof Set ? window.archiveProjectIds : new Set()
  const claimed = new Set()
  for (const card of taskBoard.querySelectorAll(".project")) {
    const id = card.dataset.linkKey || ""
    const host = card.querySelector(".project-clips")
    if (!host) continue
    const mine = items.filter((task) => id && belongsToJob(task, id) && !claimed.has(task.id))
    mine.forEach((task) => claimed.add(task.id))
    card.dataset.linkAliases = linkAliases(mine, id)
    paintEmbeddedGroup(host, mine)
  }
  const loose = items.filter((task) => !claimed.has(task.id) && ![...known].some((id) => belongsToJob(task, id)))
  paintOrphans(groupTasks(loose))
  syncPicks()
  if (window.projectBoardLinks && typeof window.projectBoardLinks.paint === "function") window.projectBoardLinks.paint()
  revealJob()
}

function paintTasks(tasks) {
  const items = Array.isArray(tasks) ? tasks : []
  tasksById.clear()
  items.forEach((task) => tasksById.set(task.id, task))
  if (embedded) {
    paintEmbedded(items)
    noteReviews(items)
    refreshOpenPlayer(items)
    firstPaint = false
    return
  }
  const posterJobs = latestJobs.filter((job) => job.poster && (hiddenPosterIds.has(job.id) ? items.some((task) => belongsToJob(task, job.id)) : true))
  const posterIds = new Set(posterJobs.map((job) => job.id))
  const films = items.filter((task) => !posterIds.has(task.jobId) && !posterJobs.some((job) => belongsToJob(task, job.id)))
  placeGroups(taskList, taskEmpty, groupTasks(films))
  placeGroups(posterList, posterEmpty, posterJobs.map((job) => ({
    key: job.id,
    poster: job,
    tasks: items.filter((task) => belongsToJob(task, job.id)),
  })))
  paintGroupLinks()
  noteReviews(items)
  refreshOpenPlayer(items)
  syncPicks()
  firstPaint = false
  revealJob()
}

function pickedIds(group) {
  if (!group || group.dataset.poster) return []
  return [...group.querySelectorAll(".film-task")]
    .map((card) => card.dataset.id)
    .filter((id) => pickedFilms.has(id))
}

function syncPicks() {
  const scope = embedded ? taskBoard : taskList
  if (!scope) return
  const alive = new Set()
  for (const card of scope.querySelectorAll(".film-task")) {
    const id = card.dataset.id || ""
    if (id) alive.add(id)
    const on = pickedFilms.has(id)
    card.classList.toggle("is-picked", on)
    for (const input of card.querySelectorAll(".film-task-pick input")) input.checked = on
  }
  for (const id of [...pickedFilms]) if (!alive.has(id)) pickedFilms.delete(id)
  for (const group of scope.querySelectorAll(".task-group")) {
    const bar = group.querySelector(".task-pick-bar")
    if (!bar) continue
    const ids = pickedIds(group)
    const wasHidden = bar.hidden
    bar.hidden = ids.length === 0
    const count = bar.querySelector("span")
    if (count) count.textContent = `已选 ${ids.length} 条`
    const merge = bar.querySelector(".task-pick-merge")
    const subs = bar.querySelector(".task-pick-subs")
    if (merge) merge.disabled = pickingMerge || ids.length < 2
    if (subs) subs.disabled = ids.length < 1
    if (wasHidden && !bar.hidden && !motionReduced()) {
      bar.classList.add("is-entering")
      bar.addEventListener("animationend", () => bar.classList.remove("is-entering"), { once: true })
    }
  }
}

function revealJob() {
  if (!focusJob || revealedJob) return
  if (embedded && !window.archiveProjectsReady) return
  if (embedded) {
    revealedJob = true
    const card = taskBoard && taskBoard.querySelector(`.project[data-link-key="${CSS.escape(focusJob)}"]`)
    const group = card && card.querySelector(".project-clips")
    if (!card || !group) {
      showToast("找不到这个项目。")
      return
    }
    openClips.add(focusJob)
    setGroupFold(group, false, true)
    card.scrollIntoView({ block: "nearest", behavior: "smooth" })
    return
  }
  revealedJob = true
  const task = [...tasksById.values()].find((item) => item.jobId === focusJob || item.groupKey === focusJob || String(item.groupKey || "").includes(`/${focusJob}/`))
  const posterGroup = taskBoard.querySelector(`[data-poster="${CSS.escape(focusJob)}"]`)
  const group = posterGroup || (task && taskBoard.querySelector(`[data-group="${CSS.escape(task.groupKey || task.id)}"]`))
  if (!group) {
    showToast("这个项目还没有生成任务。")
    return
  }
  group.classList.add("is-linked")
  if (group.querySelector(".film-task")) setGroupFold(group, false, true)
  group.scrollIntoView({ block: "nearest", behavior: "smooth" })
}

function taskListStamp(tasks, links) {
  const rows = (Array.isArray(tasks) ? tasks : []).map((task) => [
    task.id, task.status, task.phase, task.label, task.version, task.duration, task.resolution,
    task.videoUrl || "", task.plainUrl || "", Array.isArray(task.preview) ? task.preview.join("\n") : "",
  ].join(":"))
  const wires = (Array.isArray(links) ? links : []).map((item) => `${item.id}:${item.film}:${item.poster}`)
  return `${rows.join("|")}#${wires.join("|")}`
}

async function pullTasks() {
  if (pulling) return
  pulling = true
  try {
    if (embedded) {
      const [tasks, links] = await Promise.all([
        window.pianxi.listFilmTasks(),
        window.pianxi.listTaskLinks(),
      ])
      const nextTasks = Array.isArray(tasks) ? tasks : []
      const nextLinks = Array.isArray(links) ? links : []
      const stamp = taskListStamp(nextTasks, nextLinks)
      taskLinks = nextLinks
      latestTaskItems = nextTasks
      if (stamp !== pullTasks.stamp) {
        pullTasks.stamp = stamp
        paintTasks(latestTaskItems)
      }
      return
    }
    const [tasks, jobs, hidden, links] = await Promise.all([
      window.pianxi.listFilmTasks(),
      window.pianxi.listJobs(),
      window.pianxi.hiddenPosterTasks(),
      window.pianxi.listTaskLinks(),
    ])
    latestJobs = Array.isArray(jobs) ? jobs : []
    hiddenPosterIds.clear()
    for (const id of Array.isArray(hidden) ? hidden : []) hiddenPosterIds.add(id)
    taskLinks = Array.isArray(links) ? links : []
    latestTaskItems = Array.isArray(tasks) ? tasks : []
    paintTasks(latestTaskItems)
  } catch (error) {
    if (embedded) {
      showToast(error && error.message ? error.message : "成片记录没有打开。")
      return
    }
    if (taskList && !taskList.children.length) {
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
  taskPlayer.dataset.task = task && task.id || ""
  taskPlayer.dataset.kind = kind || ""
  showMedia(taskPlayerVideo, url)
  taskPlayer.hidden = false
  requestAnimationFrame(() => taskPlayer.classList.add("is-open"))
  taskPlayerVideo.play().catch(() => {})
}

function refreshOpenPlayer(tasks) {
  if (taskPlayer.hidden || taskPlayer.dataset.kind === "source" || taskPlayer.dataset.kind === "plain") return
  const task = (Array.isArray(tasks) ? tasks : []).find((item) => item.id === taskPlayer.dataset.task)
  if (!task || !task.videoUrl || taskPlayerVideo.dataset.clip === task.videoUrl) return
  const playing = !taskPlayerVideo.paused
  showMedia(taskPlayerVideo, task.videoUrl)
  if (playing) taskPlayerVideo.play().catch(() => {})
}

function closeResult() {
  if (taskPlayer.hidden) return
  taskPlayer.classList.remove("is-open")
  const finish = () => {
    taskPlayer.hidden = true
    taskPlayerVideo.pause()
    taskPlayerVideo.removeAttribute("src")
    delete taskPlayerVideo.dataset.clip
    taskPlayerVideo.load()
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

function askDrop(anchor, message, run, confirmText) {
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
  go.textContent = confirmText || "删除"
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

async function dropGroup(group) {
  const posterId = group.dataset.poster || ""
  const ids = [...group.querySelectorAll(".film-task")].map((card) => card.dataset.id).filter(Boolean)
  if (embedded) {
    if (!ids.length) return
    group.classList.add("is-leaving")
    await waitMotion()
    await window.pianxi.dropFilmTasks(ids)
    group.classList.remove("is-leaving")
    await pullTasks()
    return
  }
  group.classList.add("is-leaving")
  await waitMotion()
  if (posterId) await window.pianxi.dismissPosterTask(posterId)
  else if (ids.length) await window.pianxi.dropFilmTasks(ids)
  await pullTasks()
}

async function dropTask(card) {
  const group = card.closest(".task-group")
  const list = group && group.querySelector(".task-group-items")
  const last = list && list.querySelectorAll(".film-task").length === 1
  card.classList.add("is-leaving")
  await waitMotion()
  const tasks = await window.pianxi.dropFilmTask(card.dataset.id)
  if (last && group && !group.dataset.poster && !embedded) {
    group.classList.add("is-leaving")
    await waitMotion()
  }
  paintTasks(tasks)
}

if (taskBoard && !embedded) taskBoard.addEventListener("pointerdown", (event) => {
  const port = event.target.closest(".task-link-port")
  if (!port) return
  startLinkDrag(port, event)
})
taskLinkMerge?.addEventListener("click", (event) => {
  event.preventDefault()
  event.stopPropagation()
  mergeActiveLink()
})
taskLinkCut?.addEventListener("click", (event) => {
  event.preventDefault()
  event.stopPropagation()
  cutActiveLink()
})
taskBoard?.addEventListener("pointermove", noteWirePointer, { passive: true })
taskLinkWires?.addEventListener("pointerenter", (event) => {
  noteWirePointer(event)
  const wire = event.target.closest(".task-link-wire")
  if (!wire || !wire.dataset.linkId || wire.classList.contains("is-draft")) return
  requestWireHot(wire.dataset.linkId)
}, true)
taskLinkWires?.addEventListener("pointerleave", (event) => {
  if (event.target && event.target.isConnected === false) return
  noteWirePointer(event)
  const next = event.relatedTarget
  if (next && (
    next.closest(".task-link-wire")
    || next.closest("#task-link-actions")
    || next.closest("#task-link-cut")
    || next.closest("#task-link-merge")
    || next.closest(".task-link-port")
  )) return
  if (wireUnderPointer()) {
    holdWireHot()
    return
  }
  requestWireHot("")
}, true)
taskLinkActions?.addEventListener("pointerenter", (event) => {
  noteWirePointer(event)
  holdWireHot()
})
taskLinkActions?.addEventListener("pointerleave", (event) => {
  if (event.target && event.target.isConnected === false) return
  noteWirePointer(event)
  const next = event.relatedTarget
  if (next && (
    next.closest(".task-link-wire")
    || next.closest("#task-link-actions")
    || next.closest(".task-link-port")
  )) return
  if (!activeLinkId) requestWireHot("")
})
window.addEventListener("resize", () => paintLinkWires())
taskBoard.addEventListener("scroll", () => paintLinkWires(), true)
taskBoard.addEventListener("change", (event) => {
  const input = event.target.closest(".film-task-pick input")
  if (!input) return
  const card = input.closest(".film-task")
  const group = card && card.closest(".task-group")
  const id = card && card.dataset.id
  if (!id || !group || group.dataset.poster) {
    input.checked = false
    return
  }
  if (input.checked) pickedFilms.add(id)
  else pickedFilms.delete(id)
  syncPicks()
})
taskBoard.addEventListener("click", (event) => {
  const pickClear = event.target.closest(".task-pick-clear")
  if (pickClear) {
    const group = pickClear.closest(".task-group")
    for (const id of pickedIds(group)) pickedFilms.delete(id)
    syncPicks()
    return
  }
  const pickMerge = event.target.closest(".task-pick-merge")
  if (pickMerge) {
    const group = pickMerge.closest(".task-group")
    const ids = pickedIds(group)
    if (pickMerge.disabled || ids.length < 2) return
    pickingMerge = true
    syncPicks()
    showToast("正在把选中的原片合成一条。")
    window.pianxi.mergePickedFilms(ids).then((result) => {
      const count = result && result.count ? result.count : ids.length
      showToast(`已经把选中的 ${count} 段合成一条，放在这个项目的文件夹里。`)
    }).catch((error) => {
      const message = String(error && error.message || "").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "")
      showToast(message || "原片没有合成。可以再试一次。")
    }).finally(() => {
      pickingMerge = false
      syncPicks()
    })
    return
  }
  const pickSubs = event.target.closest(".task-pick-subs")
  if (pickSubs) {
    const group = pickSubs.closest(".task-group")
    const chosen = pickedIds(group).map((id) => tasksById.get(id)).filter(Boolean)
    if (!chosen.length || pickSubs.disabled) return
    if (chosen.some((task) => !task.plainUrl || task.status === "subtitling" || burningIds.has(task.id))) {
      showToast("选中的视频里还有没生成好的，先等它生成完。")
      return
    }
    openReview(chosen[0], chosen.length > 1 ? chosen : undefined)
    return
  }
  if (event.target.closest(".film-task-pick")) return
  const clear = event.target.closest(".task-group-clear")
  if (clear) {
    const group = clear.closest(".task-group")
    if (!group) return
    const nameNode = group.querySelector(".task-group-copy strong") || (group.closest(".project") && group.closest(".project").querySelector(".project-copy strong"))
    const name = (nameNode && nameNode.textContent || "").trim() || "这一组"
    const poster = Boolean(group.dataset.poster)
    const count = group.querySelectorAll(".film-task").length
    const message = poster
      ? `删掉「${name}」里的 ${count} 条视频记录？删掉之后，这里就看不到这些记录了。商品图和已经生成的片子还留着。`
      : `删掉「${name}」里的全部成片记录？删掉之后，这里就看不到这些记录了。项目和已经生成的片子还留着。`
    askDrop(clear, message, () => dropGroup(group), "删除成片记录")
    return
  }
  const drop = event.target.closest(".film-task-drop")
  if (drop) {
    const card = drop.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (!task) return
    const row = task.version || "这一条"
    const title = task.name ? `${task.name} · ${row}` : row
    const kept = task.videoUrl || task.plainUrl
    const message = kept
      ? `删掉「${title}」这条成片记录？删掉之后，这里就看不到这一条了。已经生成的片子还留着。`
      : `删掉「${title}」这条成片记录？删掉之后，这里就看不到这一条了。`
    askDrop(drop, message, () => dropTask(card), "删除这条记录")
    return
  }
  if (embedded) {
    /* 项目页的关联线由项目板自己处理 */
  } else {
  const wire = event.target.closest(".task-link-wire")
  if (wire && wire.dataset.linkId) {
    setActiveLink(wire.dataset.linkId)
    return
  }
  const groupHit = event.target.closest(".task-group")
  if (groupHit && groupHit.dataset.linkId && !event.target.closest("button, a, input, textarea, label")) {
    setActiveLink(groupHit.dataset.linkId)
  } else if (!groupHit && !event.target.closest("#task-link-actions") && !event.target.closest("#task-link-cut") && !event.target.closest("#task-link-merge")) {
    setActiveLink("")
  }
  }
  const source = event.target.closest(".task-group-play")
  if (source) {
    const group = source.closest(".task-group")
    const tasks = [...tasksById.values()].filter((item) => (item.groupKey || item.id) === group.dataset.group)
    const task = coverTask(tasks)
    if (task && task.sourceUrl) openResult(task, "source")
    else if (task && task.videoUrl) openResult(task, "video")
    else if (task && task.plainUrl) openResult(task, "plain")
    return
  }
  const toggle = event.target.closest(".task-group-toggle")
  if (toggle) {
    const group = toggle.closest(".task-group")
    setGroupFold(group, !group.classList.contains("is-folded") && !group.classList.contains("is-closing"), true)
    return
  }
  const edit = event.target.closest(".task-group-edit")
  if (edit) {
    const group = edit.closest(".task-group")
    const id = group && group.dataset.poster
    if (!id) return
    window.pianxi.openPoster(id).then(() => {
      location.assign(pageHref("posters"))
    }).catch((error) => {
      showToast(error && error.message ? error.message : "这个商品图没有打开。")
    })
    return
  }
  const merge = event.target.closest(".task-group-merge")
  if (merge) {
    const group = merge.closest(".task-group")
    if (!group || group.dataset.poster || merge.disabled) return
    const label = merge.querySelector("span")
    merge.disabled = true
    if (label) label.textContent = "正在合并"
    showToast("正在把已生成的原片合成一条。")
    window.pianxi.mergeGroupFilms(group.dataset.group).then((result) => {
      const count = result && result.count ? result.count : 0
      showToast(count ? `已经把 ${count} 段原片合成一条，放在这个项目的文件夹里。` : "已经合成，放在这个项目的文件夹里。")
    }).catch((error) => {
      const message = String(error && error.message || "").replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, "")
      showToast(message || "原片没有合成。可以再试一次。")
    }).finally(() => {
      merge.disabled = false
      if (label) label.textContent = "合并原片"
    })
    return
  }
  const films = event.target.closest(".task-group-films")
  if (films) {
    const group = films.closest(".task-group")
    const open = group && group.dataset.poster
      ? window.pianxi.revealPoster(group.dataset.poster)
      : window.pianxi.openFilmsFolder(group && (group.dataset.films || group.dataset.group))
    open.then((error) => {
      if (error) showToast(String(error))
    }).catch((error) => {
      showToast(error && error.message ? error.message : "文件夹没有打开。")
    })
    return
  }
  const groupSubs = event.target.closest(".task-group-subs")
  if (groupSubs) {
    const group = groupSubs.closest(".task-group")
    if (!group) return
    const key = group.dataset.poster || group.dataset.group
    const tasks = [...tasksById.values()].filter((task) => {
      if (group.dataset.poster) return belongsToJob(task, group.dataset.poster)
      if (group.dataset.job) return belongsToJob(task, group.dataset.job)
      return (task.groupKey || task.id) === key
    })
    const ready = readySubTasks(tasks)
    if (!ready.length) {
      showToast("还没有可以合成字幕的原片。")
      return
    }
    openReview(ready[0], ready)
    return
  }
  const resume = event.target.closest(".film-task-edit")
  if (resume) {
    const card = resume.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (!task || !task.jobId || resume.disabled) return
    resume.disabled = true
    showToast("正在打开这条视频的创作。")
    window.pianxi.editFilm(task.id).then((pack) => {
      if (!pack || !pack.jobId) throw new Error("没有打开。可以再试一次。")
      location.assign(pageHref("script", { job: pack.jobId, edit: pack.taskId }))
    }).catch((error) => {
      resume.disabled = false
      showToast(error && error.message ? error.message : "没有打开。可以再试一次。")
    })
    return
  }
  const again = event.target.closest(".film-task-continue")
  if (again) {
    const card = again.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (!task || again.disabled) return
    again.disabled = true
    showToast("正在带上产品图、场景图和最后一帧。")
    window.pianxi.continueFilm(task.id).then((pack) => {
      if (!pack || !pack.jobId) throw new Error("没有带过去。可以再试一次。")
      location.assign(pageHref("script", { job: pack.jobId, continue: pack.taskId }))
    }).catch((error) => {
      again.disabled = false
      showToast(error && error.message ? error.message : "没有带过去。可以再试一次。")
    })
    return
  }
  const resub = event.target.closest(".film-task-resub")
  if (resub) {
    const card = resub.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (task) openReview(task)
    return
  }
  const review = event.target.closest(".film-task-review")
  if (review) {
    const card = review.closest(".film-task")
    const task = card && tasksById.get(card.dataset.id)
    if (task) openReview(task)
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
  if (event.key === "Escape" && !subReview.hidden) {
    closeReview()
    return
  }
  if (event.key === "Escape" && !taskPlayer.hidden) closeResult()
})

const subReview = document.querySelector("#sub-review")
const subReviewVideo = document.querySelector("#sub-review-video")
const subReviewFields = document.querySelector("#sub-review-fields")
const subReviewEmpty = document.querySelector("#sub-review-empty")
const subReviewRead = document.querySelector("#sub-review-read")
const subReviewOptions = document.querySelector("#sub-review-options")
const subReviewLooks = document.querySelector("#sub-review-looks")
const subReviewSample = document.querySelector("#sub-review-sample")
const subReviewCredit = document.querySelector("#sub-review-credit")
const subReviewNote = document.querySelector("#sub-review-note")
const subReviewStrip = document.querySelector("#sub-review-strip")
const subReviewBurn = document.querySelector("#sub-review-burn")
const subReviewClose = document.querySelector("#sub-review-close")
const subReviewStay = document.querySelector("#sub-review-stay")
const subReviewCreditToggle = document.querySelector("#sub-review-credit-toggle")
const subReviewFoot = document.querySelector(".sub-review-foot")
const seenReview = new Set()
const burnMeters = new Map()
const burningIds = new Set()
let reviewId = ""
let batchReviewIds = []
let reviewBusy = false
let reviewCatalog = null
let reviewLook = "spoken"
let reviewCredit = false
const subReviewTitle = document.querySelector("#sub-review-title")
const reviewInk = new Map()
const reviewColors = [
  { id: "white", name: "白色", css: "#ffffff" },
  { id: "camel", name: "驼色", css: "#c4a36a" },
  { id: "caramel", name: "焦糖", css: "#8c5a32" },
  { id: "rose", name: "豆沙", css: "#c48b8b" },
  { id: "taro", name: "香芋", css: "#a08bb5" },
  { id: "haze", name: "雾霾蓝", css: "#6e8c9e" },
  { id: "sage", name: "灰绿", css: "#7d8c72" },
  { id: "pine", name: "墨绿", css: "#1f4336" },
  { id: "navy", name: "藏青", css: "#1c3350" },
  { id: "wine", name: "酒红", css: "#7a2e40" },
  { id: "gold", name: "暖黄", css: "#f3b94f" },
  { id: "red", name: "正红", css: "#ff4d4f" },
  { id: "black", name: "黑色", css: "#141414" },
]
const subtitlePunctuation = /[，。！？、；：,.!?;:“”"''「」『』（）()[\]…—\-·~～]/g

function noteReviews(items) {
  for (const task of items) {
    if (task.status !== "review") continue
    seenReview.add(task.id)
  }
}

function taskLines(task) {
  return (Array.isArray(task && task.lines) ? task.lines : [])
    .map((line) => String(line || "").trim())
    .filter(Boolean)
}

function reviewLines() {
  return [...subReviewFields.querySelectorAll("textarea")].map((field) => field.value.trim()).filter(Boolean)
}

function paintBurnMeter(id, ratio) {
  const scope = embedded ? taskBoard : taskList
  const card = scope && scope.querySelector(`.film-task[data-id="${CSS.escape(id)}"]`)
  if (!card) return
  const shot = card.querySelector(".film-task-shot")
  const plain = card.querySelector('[data-kind="plain"]')
  const host = shot && !shot.hidden ? shot : plain
  const status = card.querySelector(".film-task-status")
  const subs = card.querySelector('.film-task-stages [data-stage="subs"]')
  if (!host || ratio == null) {
    card.querySelector(".film-task-burn")?.remove()
    if (ratio == null) {
      burnMeters.delete(id)
      const task = tasksById.get(id)
      const busy = synthesisBusy(task)
      if (status) status.hidden = busy
      if (subs) subs.hidden = busy
    }
    return
  }
  if (status) status.hidden = true
  if (subs) subs.hidden = true
  let meter = card.querySelector(".film-task-burn")
  const fresh = !meter
  if (!meter) {
    meter = document.createElement("div")
    meter.className = "film-task-burn"
    meter.innerHTML = `<p>正在合成</p><div class="film-task-burn-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="合成进度"><span class="film-task-burn-fill"></span></div>`
  }
  if (meter.parentElement !== host) host.append(meter)
  const percent = Math.round(Math.max(0, Math.min(1, Number(ratio) || 0)) * 100)
  meter.querySelector(".film-task-burn-fill").style.width = `${percent}%`
  meter.querySelector(".film-task-burn-track").setAttribute("aria-valuenow", String(percent))
  burnMeters.set(id, ratio)
  if (!fresh) return
  meter.classList.add("is-entering")
  meter.addEventListener("animationend", () => meter.classList.remove("is-entering"), { once: true })
}

function mountReviewFonts(looks) {
  let node = document.querySelector("#sub-font-faces")
  if (!node) {
    node = document.createElement("style")
    node.id = "sub-font-faces"
    document.head.append(node)
  }
  const seen = new Set()
  node.textContent = (looks || []).filter((look) => {
    if (!look.file || seen.has(look.face)) return false
    seen.add(look.face)
    return true
  }).map((look) => {
    const url = encodeURI(`file://${look.file}`).replace(/'/g, "%27")
    return `@font-face{font-family:"${look.face}";src:url("${url}");}`
  }).join("")
}

function holdReviewFrame() {
  const duration = Number(subReviewVideo.duration) || 0
  if (duration > 0.4) subReviewVideo.currentTime = Math.min(1, duration * 0.35)
  subReviewVideo.pause()
}

function currentLook() {
  const looks = reviewCatalog && reviewCatalog.looks || []
  if (!reviewLook) return null
  return looks.find((item) => item.id === reviewLook) || null
}

function inkColors() {
  const colors = reviewCatalog && reviewCatalog.colors
  return colors && colors.length ? colors : reviewColors
}

function normalizeHex(value) {
  const match = String(value || "").trim().match(/^#?([0-9a-fA-F]{6})$/)
  return match ? `#${match[1].toLowerCase()}` : ""
}

function darkInk(css) {
  const hex = normalizeHex(css)
  if (!hex) return false
  const red = parseInt(hex.slice(1, 3), 16)
  const green = parseInt(hex.slice(3, 5), 16)
  const blue = parseInt(hex.slice(5, 7), 16)
  return red * 0.299 + green * 0.587 + blue * 0.114 < 120
}

function shadowDepth(value) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return 4
  return Math.min(16, Math.max(1, n))
}

function tuneFor(look) {
  if (!look) return { color: "white", css: "#ffffff", stroke: "thin", shadow: false, depth: 4 }
  const saved = reviewInk.get(look.id)
  const colorId = saved && saved.color || look.color || "white"
  const known = inkColors().find((item) => item.id === colorId)
  const hex = normalizeHex(colorId)
  const color = known || (hex ? { id: hex, css: hex } : { id: look.color || "white", css: look.css || "#ffffff" })
  return {
    color: color.id,
    css: color.css,
    stroke: saved && saved.stroke || look.stroke || "thin",
    shadow: Boolean(saved && saved.shadow),
    depth: shadowDepth(saved && saved.depth),
  }
}

function saveTune(id, look, patch) {
  const current = tuneFor(look)
  reviewInk.set(id, {
    color: patch.color != null ? patch.color : current.color,
    stroke: patch.stroke != null ? patch.stroke : current.stroke,
    shadow: patch.shadow != null ? patch.shadow : current.shadow,
    depth: patch.depth != null ? shadowDepth(patch.depth) : current.depth,
  })
}

function edgeWeight(look) {
  return look && look.stroke && look.stroke !== "none" ? look.stroke : "thin"
}

function paintLookTune(card, look) {
  const tune = tuneFor(look)
  const custom = !inkColors().some((item) => item.id === tune.color)
  for (const swatch of card.querySelectorAll(".sub-swatch")) {
    swatch.classList.toggle("is-chosen", swatch.dataset.color === tune.color)
    swatch.setAttribute("aria-pressed", swatch.dataset.color === tune.color ? "true" : "false")
  }
  const picker = card.querySelector(".sub-pick")
  if (picker) {
    picker.classList.toggle("is-chosen", custom)
    picker.style.setProperty("--swatch", custom ? tune.css : "transparent")
    const field = picker.querySelector("input")
    if (field && document.activeElement !== field) field.value = normalizeHex(tune.css) || "#ffffff"
  }
  const edged = tune.stroke !== "none"
  const on = card.querySelector('[data-edge="on"]')
  const off = card.querySelector('[data-edge="off"]')
  if (on) {
    on.classList.toggle("is-chosen", edged)
    on.setAttribute("aria-pressed", edged ? "true" : "false")
  }
  if (off) {
    off.classList.toggle("is-chosen", !edged)
    off.setAttribute("aria-pressed", edged ? "false" : "true")
  }
  const shadeOn = card.querySelector('[data-shadow="on"]')
  const shadeOff = card.querySelector('[data-shadow="off"]')
  if (shadeOn) {
    shadeOn.classList.toggle("is-chosen", tune.shadow)
    shadeOn.setAttribute("aria-pressed", tune.shadow ? "true" : "false")
  }
  if (shadeOff) {
    shadeOff.classList.toggle("is-chosen", !tune.shadow)
    shadeOff.setAttribute("aria-pressed", tune.shadow ? "false" : "true")
  }
  const depthRow = card.querySelector(".sub-shade-depth")
  const depth = card.querySelector("[data-depth]")
  if (depthRow) depthRow.hidden = !tune.shadow
  if (depth && document.activeElement !== depth) depth.value = String(tune.depth)
}

function paintReviewChoices() {
  const looks = reviewCatalog && reviewCatalog.looks || []
  if (reviewLook && !looks.some((item) => item.id === reviewLook)) reviewLook = ""
  subReviewLooks.replaceChildren()
  looks.forEach((look) => {
    const card = document.createElement("div")
    card.className = "sub-look"
    card.dataset.id = look.id
    card.classList.toggle("is-chosen", look.id === reviewLook)
    const button = document.createElement("button")
    button.type = "button"
    button.className = "sub-look-main"
    const name = document.createElement("strong")
    name.textContent = look.name
    name.style.fontFamily = `"${look.face}", sans-serif`
    const line = document.createElement("span")
    line.textContent = look.line
    button.append(name, line)
    const menu = document.createElement("div")
    menu.className = "sub-look-menu"
    const colorRow = document.createElement("div")
    colorRow.className = "sub-look-row"
    const colorName = document.createElement("span")
    colorName.textContent = "颜色"
    const colors = document.createElement("div")
    colors.className = "sub-look-colors"
    inkColors().forEach((color) => {
      const swatch = document.createElement("button")
      swatch.type = "button"
      swatch.className = "sub-swatch"
      swatch.dataset.color = color.id
      swatch.style.setProperty("--swatch", color.css)
      swatch.title = color.name
      swatch.setAttribute("aria-label", color.name)
      colors.append(swatch)
    })
    const picker = document.createElement("label")
    picker.className = "sub-pick"
    const field = document.createElement("input")
    field.type = "color"
    field.value = normalizeHex(tuneFor(look).css) || "#ffffff"
    field.setAttribute("aria-label", "自己选颜色")
    picker.append(field)
    colors.append(picker)
    colorRow.append(colorName, colors)
    const edgeRow = document.createElement("div")
    edgeRow.className = "sub-look-row"
    const edgeName = document.createElement("span")
    edgeName.textContent = "描边"
    const edges = document.createElement("div")
    edges.className = "sub-look-edges"
    const on = document.createElement("button")
    on.type = "button"
    on.className = "sub-edge"
    on.dataset.edge = "on"
    on.textContent = "有描边"
    const off = document.createElement("button")
    off.type = "button"
    off.className = "sub-edge"
    off.dataset.edge = "off"
    off.textContent = "无描边"
    edges.append(on, off)
    edgeRow.append(edgeName, edges)
    const shadeRow = document.createElement("div")
    shadeRow.className = "sub-look-row"
    const shadeName = document.createElement("span")
    shadeName.textContent = "阴影"
    const shades = document.createElement("div")
    shades.className = "sub-look-edges"
    const shadeOn = document.createElement("button")
    shadeOn.type = "button"
    shadeOn.className = "sub-edge"
    shadeOn.dataset.shadow = "on"
    shadeOn.textContent = "有阴影"
    const shadeOff = document.createElement("button")
    shadeOff.type = "button"
    shadeOff.className = "sub-edge"
    shadeOff.dataset.shadow = "off"
    shadeOff.textContent = "无阴影"
    shades.append(shadeOn, shadeOff)
    shadeRow.append(shadeName, shades)
    const depthRow = document.createElement("div")
    depthRow.className = "sub-look-row sub-shade-depth"
    depthRow.hidden = true
    const depthName = document.createElement("span")
    depthName.textContent = "距离"
    const depth = document.createElement("input")
    depth.type = "range"
    depth.min = "1"
    depth.max = "16"
    depth.step = "1"
    depth.value = String(tuneFor(look).depth)
    depth.dataset.depth = "1"
    depth.setAttribute("aria-label", "阴影距离")
    depthRow.append(depthName, depth)
    menu.append(colorRow, edgeRow, shadeRow, depthRow)
    card.append(button, menu)
    paintLookTune(card, look)
    subReviewLooks.append(card)
  })
  paintReviewSample(true)
}

function paintReviewSample(replay) {
  const look = currentLook()
  subReviewSample.replaceChildren()
  if (!look) {
    subReviewSample.className = "sub-review-caption is-off"
    subReviewSample.style.fontFamily = ""
    subReviewSample.style.textShadow = "none"
    return
  }
  const tune = tuneFor(look)
  const line = reviewLines()[0] || "字幕样子"
  const parts = look.emphasize ? line.split(/(【[^】]+】)/g) : [line.replace(/【([^】]+)】/g, "$1")]
  parts.filter(Boolean).forEach((part) => {
    const keyword = part.match(/^【([^】]+)】$/)
    const span = document.createElement("span")
    span.textContent = keyword ? keyword[1] : part
    if (keyword) {
      span.style.color = tune.css === "#f3b94f" ? "#ffffff" : "#f3b94f"
      span.style.fontWeight = "700"
    }
    subReviewSample.append(span)
  })
  subReviewSample.style.fontFamily = `"${look.face}", sans-serif`
  subReviewSample.style.setProperty("--sub-ink", tune.css)
  subReviewSample.style.fontSize = look.size === "l" ? "20px" : look.size === "s" ? "15px" : "17px"
  const edge = darkInk(tune.css) ? "#ffffff" : "#000000"
  const marks = []
  const edged = tune.stroke !== "none" || darkInk(tune.css)
  if (tune.stroke === "thick") marks.push(`1px 1px 0 ${edge}, -1px -1px 0 ${edge}, 1px -1px 0 ${edge}, -1px 1px 0 ${edge}, 0 2px 0 ${edge}`)
  else if (edged) marks.push(`1px 0 0 ${edge}, -1px 0 0 ${edge}, 0 1px 0 ${edge}, 0 -1px 0 ${edge}`)
  if (tune.shadow) {
    const far = tune.depth
    const soft = Math.max(far + 2, Math.round(far * 1.75))
    const blur = Math.max(4, Math.round(far * 2.5))
    marks.push(`0 ${far}px 0 rgba(0, 0, 0, 0.45), 0 ${soft}px ${blur}px rgba(0, 0, 0, 0.55)`)
  }
  subReviewSample.style.textShadow = marks.length ? marks.join(", ") : "none"
  subReviewSample.className = "sub-review-caption"
}

async function openReview(task, batchTasks) {
  if (!task || reviewBusy || burningIds.has(task.id)) return
  const batch = Array.isArray(batchTasks) ? batchTasks.filter((item) => item && item.id) : []
  batchReviewIds = batch.length > 1 ? batch.map((item) => item.id) : []
  reviewId = task.id
  reviewLook = task.look || "spoken"
  reviewInk.clear()
  if (task.color || task.stroke || task.shadow) reviewInk.set(reviewLook, { color: task.color || "", stroke: task.stroke || "", shadow: Boolean(task.shadow), depth: shadowDepth(task.depth) })
  if (!reviewCatalog) {
    try { reviewCatalog = await window.pianxi.subtitlePresets() } catch { reviewCatalog = null }
    mountReviewFonts(reviewCatalog && reviewCatalog.looks)
  }
  reviewCredit = false
  if (subReviewCredit) {
    const credit = String(reviewCatalog && reviewCatalog.credit || "").trim()
    if (credit) subReviewCredit.textContent = credit
  }
  paintReviewCredit()
  subReviewFields.replaceChildren()
  const lines = taskLines(task)
  const batchMode = batchReviewIds.length > 1
  if (batchMode) {
    const tip = document.createElement("p")
    tip.className = "sub-review-batch-tip"
    tip.textContent = `将给这 ${batchReviewIds.length} 条原片用同一套预设合成字幕。每条沿用各自已有的口播字。`
    subReviewFields.append(tip)
  } else {
    lines.forEach((line, index) => {
      const label = document.createElement("label")
      const caption = document.createElement("span")
      caption.textContent = `第 ${index + 1} 句`
      const field = document.createElement("textarea")
      field.rows = 2
      field.value = line
      label.append(caption, field)
      subReviewFields.append(label)
    })
  }
  const empty = !batchMode && lines.length === 0
  subReviewEmpty.hidden = !empty
  subReviewStrip.disabled = batchMode || empty
  subReviewStrip.hidden = batchMode
  subReviewBurn.textContent = batchMode ? `确认合成这 ${batchReviewIds.length} 条` : "确认合成"
  if (subReviewTitle) {
    const label = subReviewTitle.querySelector("span") || subReviewTitle
    if (label === subReviewTitle && !subReviewTitle.querySelector(".icon")) subReviewTitle.textContent = "合成字幕"
    else if (label !== subReviewTitle) label.textContent = "合成字幕"
  }
  if (subReviewNote) {
    subReviewNote.textContent = batchMode
      ? "可选一套统一预设，再点一次已选的可以取消。不选就不印口播字幕。确认后，这几条会一起合成。"
      : "可选一套预设，再点一次已选的可以取消。不选就不印口播字幕。鼠标停在预设上，可以改颜色、描边和阴影。确认后才合成。"
  }
  paintReviewChoices()
  syncReviewBurn()
  subReviewVideo.pause()
  subReviewVideo.onloadeddata = holdReviewFrame
  subReviewVideo.src = task.plainUrl || ""
  if (subReviewVideo.readyState >= 2) holdReviewFrame()
  subReview.hidden = false
  if (typeof mountIcons === "function") mountIcons(subReview)
  requestAnimationFrame(() => subReview.classList.add("is-open"))
}

function closeReview() {
  if (reviewBusy) return
  subReview.classList.remove("is-open")
  subReview.hidden = true
  subReviewVideo.pause()
  subReviewVideo.removeAttribute("src")
  subReviewVideo.load()
  reviewId = ""
  batchReviewIds = []
  reviewCredit = false
  paintReviewCredit()
  subReviewStrip.hidden = false
  subReviewBurn.textContent = "确认合成"
  if (subReviewNote) {
    subReviewNote.textContent = "可选一套预设，再点一次已选的可以取消。不选就不印口播字幕。鼠标停在预设上，可以改颜色、描边和阴影。确认后才合成。"
  }
}

function paintReviewCredit() {
  if (subReviewCredit) subReviewCredit.hidden = !reviewCredit
  if (!subReviewCreditToggle) return
  subReviewCreditToggle.classList.toggle("is-chosen", reviewCredit)
  subReviewCreditToggle.setAttribute("aria-pressed", reviewCredit ? "true" : "false")
}

function stripReviewPunctuation() {
  for (const field of subReviewFields.querySelectorAll("textarea")) {
    field.value = field.value.replace(subtitlePunctuation, "").replace(/[ \t]{2,}/g, " ").trim()
  }
}

async function burnOneSubtitles(id, lines, look, tune) {
  burningIds.add(id)
  paintBurnMeter(id, 0.04)
  const stop = window.pianxi.onSubtitleProgress((status) => {
    if (!status || status.id !== id) return
    paintBurnMeter(id, status.ratio)
  })
  try {
    await window.pianxi.burnSubtitles(id, {
      lines,
      look,
      color: tune.color,
      stroke: tune.stroke,
      shadow: tune.shadow,
      depth: tune.depth,
      credit: reviewCredit,
    })
    paintBurnMeter(id, 1)
    return true
  } catch (error) {
    showToast(error && error.message ? error.message : "字幕没有印上。可以再试一次。")
    return false
  } finally {
    stop()
    burningIds.delete(id)
    paintBurnMeter(id, null)
  }
}

async function burnReview() {
  if (reviewBusy || !reviewId) return
  const ids = batchReviewIds.length > 1 ? [...batchReviewIds] : [reviewId]
  if (ids.some((id) => burningIds.has(id))) return
  const look = reviewLook
  const withSubs = Boolean(look)
  const tune = tuneFor(currentLook())
  const batch = ids.length > 1
  const queue = ids.map((id) => {
    const task = tasksById.get(id)
    const lines = batch ? taskLines(task) : (id === reviewId ? reviewLines() : taskLines(task))
    return { id, lines }
  }).filter((item) => withSubs ? item.lines.length : true)
  if (!queue.length) {
    showToast(withSubs ? "先留下要印上去的字。" : "没有可合成的原片。")
    return
  }
  closeReview()
  const first = taskBoard.querySelector(`.film-task[data-id="${CSS.escape(queue[0].id)}"]`)
  if (first) first.scrollIntoView({ block: "nearest" })
  reviewBusy = true
  let done = 0
  try {
    for (const item of queue) {
      const ok = await burnOneSubtitles(item.id, item.lines, look, tune)
      if (ok) done += 1
      try { await pullTasks() } catch { /* 下一轮再拉 */ }
    }
  } finally {
    reviewBusy = false
  }
  if (!done) return
  if (done === queue.length) {
    showToast(queue.length > 1
      ? (withSubs ? `这 ${done} 条字幕都已经印上。` : `这 ${done} 条都已经合成好了。`)
      : (withSubs ? "字幕已经印上。" : "已经合成好了。"))
  } else {
    showToast(`已合成 ${done} 条，还有 ${queue.length - done} 条没有成。`)
  }
}

document.querySelector("#sub-review-close").addEventListener("click", closeReview)
document.querySelector("#sub-review-stay").addEventListener("click", closeReview)
subReview.addEventListener("click", (event) => {
  if (event.target === subReview) closeReview()
})
subReviewStrip.addEventListener("click", () => {
  stripReviewPunctuation()
  paintReviewSample()
})
if (subReviewCreditToggle) {
  subReviewCreditToggle.addEventListener("click", () => {
    reviewCredit = !reviewCredit
    paintReviewCredit()
  })
}
subReviewFields.addEventListener("input", paintReviewSample)
subReviewBurn.addEventListener("click", burnReview)
function syncReviewBurn() {
  const batchMode = batchReviewIds.length > 1
  const empty = !batchMode && reviewLines().length === 0
  const withSubs = Boolean(reviewLook)
  subReviewBurn.disabled = batchMode ? !batchReviewIds.length : (withSubs && empty)
}

function markChosenLook() {
  for (const item of subReviewLooks.querySelectorAll(".sub-look")) {
    item.classList.toggle("is-chosen", item.dataset.id === reviewLook)
  }
}

function chooseLook(id, replay = true) {
  const looks = reviewCatalog && reviewCatalog.looks || []
  if (!looks.some((item) => item.id === id)) return
  reviewLook = reviewLook === id ? "" : id
  markChosenLook()
  paintReviewSample(replay)
  syncReviewBurn()
}

function keepLook(id) {
  const looks = reviewCatalog && reviewCatalog.looks || []
  if (!looks.some((item) => item.id === id)) return
  reviewLook = id
  markChosenLook()
  paintReviewSample(false)
  syncReviewBurn()
}

subReviewLooks.addEventListener("pointerdown", (event) => {
  const card = event.target.closest(".sub-look")
  if (card && event.target.closest(".sub-pick")) card.classList.add("is-picking")
})
subReviewLooks.addEventListener("focusout", (event) => {
  const card = event.target.closest(".sub-look")
  if (!card) return
  window.setTimeout(() => {
    if (!card.contains(document.activeElement)) card.classList.remove("is-picking")
  }, 240)
})
subReviewLooks.addEventListener("input", (event) => {
  const card = event.target.closest(".sub-look")
  const depth = event.target.closest("[data-depth]")
  if (card && depth) {
    const id = card.dataset.id || reviewLook
    const look = (reviewCatalog && reviewCatalog.looks || []).find((item) => item.id === id)
    if (!look) return
    saveTune(id, look, { shadow: true, depth: depth.value })
    paintLookTune(card, look)
    keepLook(id)
    return
  }
  const picker = event.target.closest(".sub-pick")
  if (!picker || !card) return
  const id = card.dataset.id || reviewLook
  const look = (reviewCatalog && reviewCatalog.looks || []).find((item) => item.id === id)
  const css = normalizeHex(event.target.value)
  if (!look || !css) return
  const known = inkColors().find((item) => normalizeHex(item.css) === css)
  saveTune(id, look, { color: known ? known.id : css })
  paintLookTune(card, look)
  keepLook(id)
})
subReviewLooks.addEventListener("click", (event) => {
  const card = event.target.closest(".sub-look")
  if (!card) return
  const id = card.dataset.id || reviewLook
  const look = (reviewCatalog && reviewCatalog.looks || []).find((item) => item.id === id)
  const swatch = event.target.closest(".sub-swatch")
  const edge = event.target.closest("[data-edge]")
  const shade = event.target.closest("[data-shadow]")
  if (look && swatch) {
    saveTune(id, look, { color: swatch.dataset.color })
    paintLookTune(card, look)
    keepLook(id)
    return
  }
  if (look && edge) {
    saveTune(id, look, { stroke: edge.dataset.edge === "off" ? "none" : edgeWeight(look) })
    paintLookTune(card, look)
    keepLook(id)
    return
  }
  if (look && shade) {
    saveTune(id, look, { shadow: shade.dataset.shadow === "on" })
    paintLookTune(card, look)
    keepLook(id)
    return
  }
  if (event.target.closest("[data-depth], .sub-pick, .sub-look-menu")) {
    keepLook(id)
    return
  }
  chooseLook(id)
})

function tickProgress() {
  const now = Date.now()
  const cards = embedded
    ? taskBoard.querySelectorAll(".project-clips:not(.is-folded) .film-task")
    : taskBoard.querySelectorAll(".film-task")
  for (const card of cards) {
    const task = tasksById.get(card.dataset.id)
    if (task) paintProgress(card, task, now)
  }
}

window.refreshProjectTasks = () => paintTasks(latestTaskItems)
if (taskBoard) {
  pullTasks()
  window.setInterval(pullTasks, 4000)
  window.setInterval(tickProgress, 1000)
}
