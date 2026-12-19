function clock(seconds) {
  const value = Number(seconds) || 0
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function when(ms) {
  const date = new Date(ms)
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
  const now = new Date()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return `今天 ${time}`
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`
  return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`
}

function sameDay(ms, offset) {
  const date = new Date(ms)
  const target = new Date()
  target.setDate(target.getDate() - offset)
  return date.toDateString() === target.toDateString()
}

async function openEditor(project, reportError) {
  if (project.poster) {
    try {
      await window.pianxi.openPoster(project.id)
    } catch (error) {
      if (reportError) reportError(error.message || "这个商品图没有打开。")
      return
    }
    location.assign(pageHref("posters"))
    return
  }
  if (project.blank && !String(project.name || "").trim()) {
    const name = await askProjectName()
    if (!name) return
    try {
      await window.pianxi.renameJob(project.id, name)
    } catch (error) {
      if (reportError) reportError(error.message || "名字没有记下。")
      return
    }
  }
  const page = project.free ? "free" : project.long ? "long" : "script"
  location.assign(pageHref(page, project.free ? null : { job: project.id }))
}

function openAnalysis(id) {
  location.assign(pageHref("analysis", { job: id }))
}

function askDelete(title) {
  let dialog = document.querySelector("#delete-dialog")
  if (!dialog) {
    dialog = document.createElement("div")
    dialog.id = "delete-dialog"
    dialog.className = "name-dialog"
    dialog.hidden = true
    dialog.innerHTML = `
      <form id="delete-dialog-form" class="name-dialog-card">
        <strong>删除这条记录</strong>
        <p id="delete-dialog-text"></p>
        <div class="name-dialog-actions">
          <button id="delete-dialog-cancel" class="ghost" type="button">取消</button>
          <button id="delete-dialog-ok" class="danger" type="submit">删除本条</button>
        </div>
      </form>
    `
    document.body.append(dialog)
  }
  dialog.querySelector("#delete-dialog-text").textContent = `「${title || "这条记录"}」会从首页和项目里去掉，分析稿也一起删掉。`
  openDialog(dialog)
  return new Promise((resolve) => {
    const form = dialog.querySelector("#delete-dialog-form")
    const cancel = dialog.querySelector("#delete-dialog-cancel")
    let settled = false
    async function finish(value) {
      if (settled) return
      settled = true
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onSubmit(event) {
      event.preventDefault()
      finish(true)
    }
    function onCancel() {
      finish(false)
    }
    function onBackdrop(event) {
      if (event.target === dialog) onCancel()
    }
    function onKey(event) {
      if (event.key === "Escape") onCancel()
    }
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}

function dismissProject(card) {
  const list = card.parentElement
  const others = [...list.children].filter((node) => node !== card)
  const before = new Map(others.map((node) => [node, node.getBoundingClientRect()]))
  if (motionReduced()) {
    card.remove()
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    let gone = false
    function collapse() {
      if (gone) return
      gone = true
      card.remove()
      const moving = []
      for (const node of others) {
        if (!node.isConnected) continue
        const next = node.getBoundingClientRect()
        const prev = before.get(node)
        const dx = prev.left - next.left
        const dy = prev.top - next.top
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
        node.style.transition = "none"
        node.style.transform = `translate(${dx}px, ${dy}px)`
        moving.push(node)
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          for (const node of moving) {
            node.style.transition = "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)"
            node.style.transform = ""
          }
          window.setTimeout(() => {
            for (const node of moving) {
              node.style.transition = ""
              node.style.transform = ""
            }
            resolve()
          }, moving.length ? 340 : 0)
        })
      })
    }
    card.classList.add("is-leaving")
    card.addEventListener("transitionend", (event) => {
      if (event.target === card && event.propertyName === "opacity") collapse()
    })
    window.setTimeout(collapse, 280)
  })
}

async function removeProject(project, button, reportError) {
  const confirmed = await askDelete(project.title)
  if (!confirmed) return
  const card = button.closest(".project")
  button.disabled = true
  try {
    await window.pianxi.deleteJob(project.id)
    if (card) await dismissProject(card)
    window.dispatchEvent(new CustomEvent("pianxi-jobs-changed"))
  } catch (error) {
    button.disabled = false
    if (reportError) reportError(error.message || "没有删掉。")
  }
}

function titleEditor(project, title, reportError) {
  const row = document.createElement("span")
  row.className = "project-name"
  const pencil = document.createElement("button")
  pencil.type = "button"
  pencil.className = "project-name-edit"
  pencil.dataset.icon = "pencil"
  pencil.setAttribute("aria-label", "改名字")
  const input = document.createElement("input")
  input.className = "project-name-input"
  input.maxLength = 80
  input.hidden = true
  input.setAttribute("aria-label", "项目名称")
  row.append(title, pencil, input)
  mountIcons(pencil)

  let editing = false
  let saving = false
  function begin() {
    if (editing || saving) return
    editing = true
    input.value = title.textContent
    input.hidden = false
    row.classList.add("is-editing")
    input.focus()
    input.select()
  }
  function closeField() {
    editing = false
    row.classList.remove("is-editing")
    input.hidden = true
  }
  async function commit() {
    if (!editing || saving) return
    const next = input.value.trim().slice(0, 80)
    const previous = title.textContent
    closeField()
    if (!next) {
      title.textContent = previous
      if (reportError) reportError("名字不能空着。")
      return
    }
    if (next === previous) return
    title.textContent = next
    saving = true
    try {
      const saved = await window.pianxi.renameJob(project.id, next)
      const name = saved || next
      title.textContent = name
      project.title = name
      project.name = name
    } catch (error) {
      title.textContent = previous
      if (reportError) reportError(error.message || "名字没有记下。")
    } finally {
      saving = false
    }
  }
  function cancel() {
    closeField()
    input.value = title.textContent
    input.blur()
  }
  title.addEventListener("click", begin)
  pencil.addEventListener("click", (event) => {
    event.preventDefault()
    begin()
  })
  input.addEventListener("blur", () => { commit() })
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault()
      input.blur()
    } else if (event.key === "Escape") {
      event.preventDefault()
      cancel()
    }
  })
  return row
}

function projectSeal(project) {
  if (project.poster) return "店铺图片"
  if (project.free) return "自由创作"
  if (project.long) return "长视频"
  if (project.blank) return "口播"
  return "视频复刻"
}

function projectSteps(project) {
  const labels = project.poster
    ? ["生成主图", "生成带货视频", "详情图", "保存到项目"]
    : [project.free ? "写下想法" : (project.blank ? "写口播" : "分析成片"), "背景故事", "人物场景", "生成视频"]
  const given = new Map(((project.stage && project.stage.steps) || []).map((step) => [step.label, step.state || "wait"]))
  const video = given.get("生成视频")
  return labels.map((label, index) => {
    if (given.has(label)) return { label, state: given.get(label) }
    if (index === 0 && (video === "done" || video === "current")) return { label, state: "done" }
    return { label, state: "wait" }
  })
}

const coverWatch = typeof IntersectionObserver === "function"
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const media = entry.target
      const src = media.dataset.src || ""
      coverWatch.unobserve(media)
      if (src && media.getAttribute("src") !== src) media.src = src
    }
  }, { rootMargin: "480px 0px" })
  : null

function mountCover(media, src) {
  if (!media) return
  if (media.tagName === "IMG") {
    media.loading = "lazy"
    media.decoding = "async"
    media.src = src
    return
  }
  media.preload = "none"
  if (!coverWatch) {
    media.src = src
    return
  }
  media.dataset.src = src
  coverWatch.observe(media)
}

function renderProject(project, reportError) {
  const card = document.createElement("article")
  card.className = "project board-link-card"
  card.dataset.linkSide = project.poster ? "poster" : "film"
  card.dataset.linkKey = project.id || ""
  const port = document.createElement("button")
  port.type = "button"
  port.className = "board-link-port"
  port.setAttribute("aria-label", "拖到另一边，或点开选择要关联的项目")
  const portMark = document.createElement("span")
  portMark.dataset.icon = "plus"
  port.append(portMark)
  card.append(port)
  const open = document.createElement("div")
  open.className = "project-open"
  if (project.frame) {
    const video = /\.mp4(?:$|[?#])/i.test(project.frame)
    const media = document.createElement(video ? "video" : "img")
    if (video) {
      media.muted = true
      media.playsInline = true
      media.preload = "metadata"
      media.tabIndex = -1
    } else media.alt = ""
    mountCover(media, project.frame)
    open.append(media)
  } else {
    const blank = document.createElement("span")
    blank.className = "project-blank"
    const icon = document.createElement("span")
    icon.dataset.icon = "film"
    blank.append(icon)
    if (project.poster || project.blank) {
      const label = document.createElement("em")
      label.textContent = project.poster ? "店铺图" : project.free ? "自由" : project.long ? "长视频" : "从零"
      blank.append(label)
    }
    mountIcons(blank)
    open.append(blank)
  }
  const text = document.createElement("span")
  text.className = "project-copy"
  const title = document.createElement("strong")
  title.textContent = project.title
  const pieces = []
  if (project.blank && !project.free && !project.poster) pieces.push(project.lines ? `${project.lines} 段口播` : "还没有口播")
  else if (!project.poster && !project.free) {
    pieces.push(clock(project.duration))
    if (project.lines) pieces.push(`${project.lines} 段口播`)
  }
  const meta = document.createElement("em")
  meta.textContent = pieces.join(" · ")
  meta.hidden = pieces.length === 0
  const state = document.createElement("small")
  const current = project.stage && project.stage.current
  const progress = current === "已完成" ? "视频已经生成" : current === "已保存" ? "店铺图已经保存" : `进行到：${current || "分析成片"}`
  state.textContent = `${when(project.updated)} · ${progress}`
  const steps = document.createElement("ol")
  steps.className = "project-steps"
  for (const step of projectSteps(project)) {
    const item = document.createElement("li")
    item.className = step.state
    const node = document.createElement("span")
    node.className = "step-node"
    const label = document.createElement("span")
    label.className = "step-label"
    label.textContent = step.label
    item.append(node, label)
    steps.append(item)
  }
  text.append(titleEditor(project, title, reportError), meta, state, steps)
  open.append(text)

  const actions = document.createElement("div")
  actions.className = "project-actions"
  const analysis = document.createElement("button")
  analysis.type = "button"
  analysis.className = "project-analysis"
  analysis.dataset.icon = "eye"
  analysis.textContent = "查看分析"
  mountIcons(analysis)
  analysis.addEventListener("click", () => openAnalysis(project.id))
  const edit = document.createElement("button")
  edit.type = "button"
  edit.className = "project-edit"
  edit.dataset.icon = "pencil"
  edit.textContent = project.poster ? "编辑" : "进入编辑"
  mountIcons(edit)
  edit.addEventListener("click", () => openEditor(project, reportError))
  const remove = document.createElement("button")
  remove.type = "button"
  remove.className = "project-delete"
  remove.dataset.icon = "trash"
  remove.textContent = "删除本条"
  mountIcons(remove)
  remove.addEventListener("click", () => removeProject(project, remove, reportError))
  if (!project.blank) actions.append(analysis)
  if (project.poster) {
    const folder = document.createElement("button")
    folder.type = "button"
    folder.className = "project-edit"
    folder.dataset.icon = "folder"
    folder.textContent = "打开文件夹"
    mountIcons(folder)
    folder.addEventListener("click", () => {
      window.pianxi.revealPoster(project.id).then((error) => {
        if (error && reportError) reportError(String(error))
      }).catch((error) => {
        if (reportError) reportError(error.message || "文件夹没有打开。")
      })
    })
    actions.append(folder)
  }
  actions.append(edit, remove)
  card.append(open, actions)
  if (!project.poster) {
    const seal = document.createElement("span")
    seal.className = "kind-seal"
    seal.textContent = projectSeal(project)
    card.append(seal)
  }
  if (document.body.classList.contains("archive")) {
    const clips = projectClips(project)
    if (project.poster) clips.hidden = true
    card.append(clips)
  }
  if (typeof mountIcons === "function") mountIcons(port)
  return card
}

function projectClips(project) {
  const group = document.createElement("section")
  group.className = "task-group project-clips is-folded"
  group.dataset.job = project.id || ""
  group.dataset.group = project.id || ""
  if (project.poster) group.dataset.poster = project.id || ""
  const emptyHint = project.poster
    ? "还没有成片。在产品图里生成之后，会列在这里。"
    : "还没有成片。在编辑里确认生成之后，会列在这里。"
  group.innerHTML = `
    <div class="project-clips-bar">
      <button class="task-group-toggle" data-icon="chevron" type="button" aria-expanded="false"><span>展开</span></button>
      <span class="project-clips-count">还没有成片</span>
      <button class="task-group-films" data-icon="folder" type="button" hidden>打开文件夹</button>
      <button class="task-group-merge" data-icon="film" type="button" hidden><span>合并原片</span></button>
      <button class="task-group-subs" data-icon="pencil" type="button" hidden>合成字幕</button>
      <button class="task-group-clear" data-icon="trash" type="button" hidden>删除成片记录</button>
    </div>
    <div class="task-group-fold">
      <div class="task-group-fold-body">
        <div class="task-pick-bar" hidden>
          <span>已选 0 条</span>
          <button class="task-pick-merge" data-icon="film" type="button">合成视频</button>
          <button class="task-pick-subs" data-icon="pencil" type="button">合成字幕</button>
          <button class="task-pick-clear ghost" type="button">取消选择</button>
        </div>
        <div class="task-group-items" hidden></div>
        <div class="project-clips-empty list-empty">
          <span class="list-empty-mark" data-icon="${project.poster ? "image" : "film"}"></span>
          <p>${emptyHint}</p>
        </div>
      </div>
    </div>
  `
  if (typeof mountIcons === "function") mountIcons(group)
  return group
}
