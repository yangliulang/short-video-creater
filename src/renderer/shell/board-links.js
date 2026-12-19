function createBoardLinks(options) {
  const board = options && options.board
  const wires = options && options.wires
  const actions = options && options.actions
  const cut = (options && options.cut) || (actions && actions.querySelector(".board-link-cut"))
  const merge = (options && options.merge) || (actions && actions.querySelector(".board-link-merge"))
  const toast = typeof options.toast === "function" ? options.toast : () => {}
  const cardSelector = (options && options.cardSelector) || ".board-link-card"
  if (!board || !wires) {
    return { refresh: async () => {}, paint: () => {}, destroy: () => {} }
  }

  let links = []
  let activeId = ""
  let drag = null
  let destroyed = false
  let wireHotId = ""
  let picker = null
  let pickerSource = null
  let pickerCloseTimer = 0
  let suppressPortClick = false

  function sideOf(card) {
    if (!card) return ""
    return card.dataset.linkSide || ""
  }

  function keyOf(card) {
    if (!card) return ""
    return card.dataset.linkKey || ""
  }

  function findCard(side, key) {
    if (!key) return null
    return [...board.querySelectorAll(cardSelector)].find((card) => sideOf(card) === side && keyOf(card) === key) || null
  }

  function linkFor(card) {
    const side = sideOf(card)
    const key = keyOf(card)
    const extra = String(card && card.dataset.linkAliases || "").split("|").filter(Boolean)
    const keys = new Set([key, ...extra].filter(Boolean))
    if (!keys.size) return null
    return links.find((item) => keys.has(side === "poster" ? item.poster : item.film)) || null
  }

  function actionLinkId() {
    return activeId || wireHotId
  }

  function portPoint(card) {
    const port = card && card.querySelector(".board-link-port")
    if (!port) return null
    const box = board.getBoundingClientRect()
    const rect = port.getBoundingClientRect()
    return {
      x: rect.left + rect.width / 2 - box.left + board.scrollLeft,
      y: rect.top + rect.height / 2 - box.top + board.scrollTop,
    }
  }

  function curvePath(from, to) {
    const dx = Math.max(48, Math.abs(to.x - from.x) * 0.45)
    const c1x = from.x + (to.x >= from.x ? dx : -dx)
    const c2x = to.x + (to.x >= from.x ? -dx : dx)
    return `M ${from.x} ${from.y} C ${c1x} ${from.y}, ${c2x} ${to.y}, ${to.x} ${to.y}`
  }

  function placeActions() {
    const host = actions || cut
    if (!host) return
    const link = links.find((item) => item.id === actionLinkId())
    if (!link || drag || picker) {
      host.hidden = true
      return
    }
    const film = findCard("film", link.film)
    const poster = findCard("poster", link.poster)
    const from = portPoint(film)
    const to = portPoint(poster)
    if (!from || !to) {
      host.hidden = true
      return
    }
    host.hidden = false
    host.style.left = `${(from.x + to.x) / 2}px`
    host.style.top = `${(from.y + to.y) / 2}px`
    paintMerge(link)
    if (typeof mountIcons === "function") mountIcons(host)
  }

  function paintMerge(link) {
    if (!merge) return
    const opened = Boolean(link && link.mergedDir)
    const label = opened ? "打开文件夹" : "合并到一个文件夹"
    merge.dataset.mode = opened ? "open" : "merge"
    merge.setAttribute("aria-label", label)
    const text = merge.querySelector("span")
    if (text) text.textContent = label
  }

  function paintWires() {
    if (destroyed) return
    const width = board.clientWidth
    const height = Math.max(board.scrollHeight, board.clientHeight)
    const drawn = []
    for (const link of links) {
      const film = findCard("film", link.film)
      const poster = findCard("poster", link.poster)
      if (!film || !poster) continue
      const from = portPoint(film)
      const to = portPoint(poster)
      if (!from || !to) continue
      const hot = activeId === link.id || wireHotId === link.id
      drawn.push({ link, from, to, hot, d: curvePath(from, to) })
    }
    const signature = `${width}x${height}|${drawn.map((item) => `${item.link.id}:${item.hot ? 1 : 0}:${item.d}`).join("|")}`
    if (!drag && signature === paintWires.signature) {
      placeActions()
      return
    }
    paintWires.signature = drag ? "" : signature
    wires.setAttribute("viewBox", `0 0 ${width} ${height}`)
    wires.setAttribute("width", String(width))
    wires.setAttribute("height", String(height))
    wires.replaceChildren()
    for (const item of drawn) {
      const hit = document.createElementNS("http://www.w3.org/2000/svg", "path")
      hit.setAttribute("d", item.d)
      hit.setAttribute("class", "board-link-wire is-hit")
      hit.setAttribute("stroke-width", "18")
      hit.dataset.linkId = item.link.id
      wires.append(hit)
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
      path.setAttribute("d", item.d)
      path.setAttribute("class", `board-link-wire${item.hot ? " is-hot" : ""}`)
      path.setAttribute("stroke-width", item.hot ? "3" : "1")
      path.dataset.linkId = item.link.id
      wires.append(path)
    }
    if (drag && drag.path) {
      drag.path.setAttribute("stroke-width", "3")
      wires.append(drag.path)
    }
    placeActions()
    syncWireHotAfterPaint()
  }

  const WIRE_LINGER_MS = 820
  const WIRE_SWITCH_MS = 200
  let wireLeaveTimer = 0
  let wireSwitchTimer = 0
  let wirePendingId = ""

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

  function setWireHot(id) {
    wireHotId = id || ""
    for (const card of board.querySelectorAll(cardSelector)) {
      card.classList.toggle("is-wire-hot", Boolean(wireHotId && card.dataset.linkId === wireHotId))
    }
    for (const path of wires.querySelectorAll(".board-link-wire:not(.is-hit):not(.is-draft)")) {
      const linkId = path.dataset.linkId
      const hot = Boolean(linkId && (linkId === wireHotId || linkId === activeId))
      path.classList.toggle("is-hot", hot)
      path.setAttribute("stroke-width", hot ? "3" : "1")
    }
    placeActions()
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

  function paintCards() {
    for (const card of board.querySelectorAll(cardSelector)) {
      const link = linkFor(card)
      card.classList.toggle("is-linked", Boolean(link))
      if (link) card.dataset.linkId = link.id
      else delete card.dataset.linkId
      card.classList.toggle("is-pair-hot", Boolean(activeId && link && link.id === activeId))
      card.classList.toggle("is-wire-hot", Boolean(wireHotId && link && link.id === wireHotId))
    }
    paintWires()
  }

  function setActive(id) {
    activeId = id || ""
    paintCards()
  }

  function motionReduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  }

  function cardTitle(card) {
    const node = card && (card.querySelector(".project-copy strong") || card.querySelector(".task-group-copy strong"))
    return String(node && node.textContent || "").trim() || "未命名"
  }

  function cardCoverSrc(card) {
    const media = card && card.querySelector(".project-open img, .project-open video, .task-group-source, .task-group-still")
    if (!media) return { src: "", video: false }
    const src = media.currentSrc || media.getAttribute("src") || media.dataset.src || ""
    return { src, video: media.tagName === "VIDEO" }
  }

  function fillCover(host, card, side) {
    const cover = cardCoverSrc(card)
    if (cover.src) {
      const media = document.createElement(cover.video ? "video" : "img")
      if (cover.video) {
        media.muted = true
        media.playsInline = true
        media.preload = "metadata"
      } else media.alt = ""
      media.src = cover.src
      host.append(media)
      return
    }
    const blank = document.createElement("span")
    blank.className = "board-link-pick-blank"
    blank.dataset.icon = side === "poster" ? "image" : "film"
    host.append(blank)
  }

  function closePicker() {
    if (!picker) return
    const node = picker
    picker = null
    pickerSource = null
    node.classList.remove("is-open")
    const drop = () => {
      pickerCloseTimer = 0
      node.remove()
    }
    if (pickerCloseTimer) window.clearTimeout(pickerCloseTimer)
    if (motionReduced()) drop()
    else pickerCloseTimer = window.setTimeout(drop, 280)
    placeActions()
  }

  function connectPair(source, target) {
    const fromSide = sideOf(source)
    const toSide = sideOf(target)
    if (!fromSide || !toSide || fromSide === toSide) return
    const film = fromSide === "film" ? keyOf(source) : keyOf(target)
    const poster = fromSide === "poster" ? keyOf(source) : keyOf(target)
    if (!film || !poster) return
    const current = links.find((item) => item.film === film && item.poster === poster)
    if (current) {
      closePicker()
      activeId = current.id
      paintCards()
      toast("这两边已经关联上了。")
      return
    }
    window.pianxi.linkTaskPair(film, poster).then((item) => {
      links = links.filter((link) => link.film !== film && link.poster !== poster)
      if (item) links.unshift(item)
      activeId = item && item.id || ""
      closePicker()
      paintCards()
      toast("已经关联上了。")
    }).catch((error) => {
      toast(error && error.message ? error.message : "没有关联上。")
    })
  }

  function openPicker(source) {
    if (!source) return
    if (picker) closePicker()
    pickerSource = source
    const side = sideOf(source)
    const want = side === "film" ? "poster" : "film"
    const choices = [...board.querySelectorAll(cardSelector)].filter((card) => sideOf(card) === want)
    const node = document.createElement("div")
    node.className = "board-link-pick"
    node.setAttribute("role", "dialog")
    node.setAttribute("aria-modal", "true")
    const card = document.createElement("div")
    card.className = "board-link-pick-card"
    const head = document.createElement("header")
    head.className = "board-link-pick-head"
    const title = document.createElement("strong")
    title.textContent = want === "poster" ? "选择要关联的商品图片" : "选择要关联的短视频"
    const close = document.createElement("button")
    close.type = "button"
    close.className = "ghost board-link-pick-close"
    close.textContent = "先不连"
    head.append(title, close)
    const sourceRow = document.createElement("div")
    sourceRow.className = "board-link-pick-source"
    const sourceCover = document.createElement("span")
    sourceCover.className = "board-link-pick-cover"
    fillCover(sourceCover, source, side)
    const sourceCopy = document.createElement("span")
    sourceCopy.className = "board-link-pick-copy"
    const sourceName = document.createElement("strong")
    sourceName.textContent = cardTitle(source)
    const sourceHint = document.createElement("small")
    sourceHint.textContent = side === "film" ? "当前短视频" : "当前商品图片"
    sourceCopy.append(sourceName, sourceHint)
    sourceRow.append(sourceCover, sourceCopy)
    const list = document.createElement("div")
    list.className = "board-link-pick-list"
    if (!choices.length) {
      const empty = document.createElement("div")
      empty.className = "list-empty"
      const mark = document.createElement("span")
      mark.className = "list-empty-mark"
      mark.dataset.icon = want === "poster" ? "image" : "film"
      const text = document.createElement("p")
      text.textContent = want === "poster" ? "还没有商品图片项目。" : "还没有短视频项目。"
      empty.append(mark, text)
      list.append(empty)
    } else {
      for (const choice of choices) {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "board-link-pick-item"
        const linked = linkFor(choice)
        if (linked && ((want === "poster" && linked.film === keyOf(source)) || (want === "film" && linked.poster === keyOf(source)))) {
          button.classList.add("is-current")
        }
        const cover = document.createElement("span")
        cover.className = "board-link-pick-cover"
        fillCover(cover, choice, want)
        const copy = document.createElement("span")
        copy.className = "board-link-pick-copy"
        const name = document.createElement("strong")
        name.textContent = cardTitle(choice)
        const meta = document.createElement("small")
        meta.textContent = linked ? "已经关联过" : (want === "poster" ? "商品图片" : "短视频")
        copy.append(name, meta)
        button.append(cover, copy)
        button.addEventListener("click", () => connectPair(source, choice))
        list.append(button)
      }
    }
    card.append(head, sourceRow, list)
    node.append(card)
    document.body.append(node)
    picker = node
    if (typeof mountIcons === "function") mountIcons(node)
    close.addEventListener("click", closePicker)
    node.addEventListener("click", (event) => {
      if (event.target === node) closePicker()
    })
    requestAnimationFrame(() => {
      if (picker === node) node.classList.add("is-open")
    })
    placeActions()
  }

  function onPickerKey(event) {
    if (event.key === "Escape" && picker) {
      event.preventDefault()
      closePicker()
    }
  }

  function boardPoint(event) {
    const box = board.getBoundingClientRect()
    return {
      x: event.clientX - box.left + board.scrollLeft,
      y: event.clientY - box.top + board.scrollTop,
    }
  }

  function clearDropMarks() {
    for (const card of board.querySelectorAll(`${cardSelector}.is-drop-target, ${cardSelector}.is-linking`)) {
      card.classList.remove("is-drop-target", "is-linking")
    }
  }

  function endDrag(commit) {
    if (!drag) return
    const current = drag
    drag = null
    board.classList.remove("is-wiring")
    clearDropMarks()
    if (current.path) current.path.remove()
    paintWires()
    if (!commit || !current.target) return
    connectPair(current.source, current.target)
  }

  function beginDrag(source, event) {
    const side = sideOf(source)
    const from = portPoint(source)
    if (!from) return
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
    path.setAttribute("class", "board-link-wire is-draft")
    drag = { source, side, path, target: null }
    board.classList.add("is-wiring")
    source.classList.add("is-linking")
    activeId = ""
    if (actions) actions.hidden = true
    else if (cut) cut.hidden = true
    path.setAttribute("d", curvePath(from, boardPoint(event)))
    wires.append(path)
  }

  function updateDrag(event) {
    if (!drag) return
    const start = portPoint(drag.source)
    if (start) drag.path.setAttribute("d", curvePath(start, boardPoint(event)))
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    const card = hit && hit.closest(cardSelector)
    clearDropMarks()
    drag.source.classList.add("is-linking")
    drag.target = null
    if (card && card !== drag.source && sideOf(card) !== drag.side) {
      card.classList.add("is-drop-target")
      drag.target = card
    }
  }

  function onPointerDown(event) {
    if (event.button !== 0) return
    const port = event.target.closest(".board-link-port")
    if (!port || !board.contains(port)) return
    const source = port.closest(cardSelector)
    if (!source) return
    event.stopPropagation()
    suppressPortClick = false
    const startX = event.clientX
    const startY = event.clientY
    let moved = false
    const move = (next) => {
      if (!moved && Math.hypot(next.clientX - startX, next.clientY - startY) < 6) return
      if (!moved) {
        moved = true
        next.preventDefault()
        beginDrag(source, next)
      }
      updateDrag(next)
    }
    const up = (next) => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      if (moved) {
        updateDrag(next)
        endDrag(true)
        suppressPortClick = true
      }
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
  }

  async function cutActive() {
    const id = actionLinkId()
    if (!id) return
    try {
      links = await window.pianxi.unlinkTaskPair({ id })
      activeId = ""
      wireHotId = ""
      paintCards()
      toast("关联已经裁断。")
    } catch (error) {
      toast(error && error.message ? error.message : "没有裁断。")
    }
  }

  async function mergeActive() {
    const id = actionLinkId()
    const link = links.find((item) => item.id === id)
    if (!link) return
    if (link.mergedDir) {
      try {
        await window.pianxi.openTaskPairFolder({ id: link.id })
      } catch (error) {
        links = await window.pianxi.listTaskLinks().catch(() => links)
        placeActions()
        toast(error && error.message ? error.message : "这个文件夹已经不在了。可以再合并一次。")
      }
      return
    }
    try {
      const result = await window.pianxi.mergeTaskPair({ film: link.film, poster: link.poster })
      if (result && Array.isArray(result.links)) links = result.links
      else if (result && result.dir) link.mergedDir = result.dir
      placeActions()
      const parts = []
      if (result && result.images) parts.push(`${result.images} 张图`)
      if (result && result.videos) parts.push(`${result.videos} 条视频`)
      toast(parts.length ? `已经整理好：${parts.join("、")}。` : "已经整理到一个文件夹。")
    } catch (error) {
      toast(error && error.message ? error.message : "没有合并成文件夹。")
    }
  }

  function onClick(event) {
    if (suppressPortClick) {
      suppressPortClick = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    const port = event.target.closest(".board-link-port")
    if (port && board.contains(port)) {
      event.preventDefault()
      event.stopPropagation()
      openPicker(port.closest(cardSelector))
      return
    }
    if (merge && (event.target === merge || merge.contains(event.target))) {
      event.preventDefault()
      event.stopPropagation()
      mergeActive()
      return
    }
    if (cut && (event.target === cut || cut.contains(event.target))) {
      event.preventDefault()
      event.stopPropagation()
      cutActive()
      return
    }
    const wire = event.target.closest(".board-link-wire")
    if (wire && wire.dataset.linkId && board.contains(wires)) {
      setActive(wire.dataset.linkId)
      return
    }
    const card = event.target.closest(cardSelector)
    if (card && board.contains(card) && card.dataset.linkId && !event.target.closest("button, a, input, textarea, label")) {
      setActive(card.dataset.linkId)
      return
    }
    if (!event.target.closest(".board-link-actions") && !event.target.closest(".board-link-cut") && !event.target.closest(".board-link-merge")) {
      setActive("")
    }
  }

  let wirePointer = null

  function noteWirePointer(event) {
    if (!event) return
    wirePointer = { x: event.clientX, y: event.clientY }
  }

  function wireUnderPointer() {
    if (!wirePointer) return null
    const hit = document.elementFromPoint(wirePointer.x, wirePointer.y)
    const wire = hit && hit.closest && hit.closest(".board-link-wire")
    if (!wire || !wire.dataset.linkId || wire.classList.contains("is-draft")) return null
    return wire.dataset.linkId
  }

  function syncWireHotAfterPaint() {
    if (destroyed || drag || picker) return
    const id = wireUnderPointer()
    if (!id) return
    if (id === wireHotId || wireHotId) holdWireHot()
    else setWireHot(id)
  }

  function onWireEnter(event) {
    noteWirePointer(event)
    const wire = event.target.closest(".board-link-wire")
    if (!wire || !wire.dataset.linkId || wire.classList.contains("is-draft")) return
    requestWireHot(wire.dataset.linkId)
  }

  function onWireLeave(event) {
    if (event.target && event.target.isConnected === false) return
    noteWirePointer(event)
    const next = event.relatedTarget
    if (next && (
      next.closest(".board-link-wire")
      || next.closest(".board-link-actions")
      || next.closest(".board-link-cut")
      || next.closest(".board-link-merge")
      || next.closest(".board-link-port")
    )) return
    if (wireUnderPointer()) {
      holdWireHot()
      return
    }
    requestWireHot("")
  }

  function onActionsEnter(event) {
    noteWirePointer(event)
    holdWireHot()
    if (wireHotId || activeId) placeActions()
  }

  function onActionsLeave(event) {
    if (event.target && event.target.isConnected === false) return
    noteWirePointer(event)
    const next = event.relatedTarget
    if (next && (
      next.closest(".board-link-wire")
      || next.closest(".board-link-actions")
      || next.closest(".board-link-port")
    )) return
    if (!activeId) requestWireHot("")
  }

  board.addEventListener("pointerdown", onPointerDown)
  board.addEventListener("click", onClick)
  window.addEventListener("keydown", onPickerKey)
  board.addEventListener("pointermove", noteWirePointer, { passive: true })
  wires.addEventListener("pointerenter", onWireEnter, true)
  wires.addEventListener("pointerleave", onWireLeave, true)
  if (actions) {
    actions.addEventListener("pointerenter", onActionsEnter)
    actions.addEventListener("pointerleave", onActionsLeave)
  }
  let layoutFrame = 0
  const layoutWatch = typeof ResizeObserver === "function"
    ? new ResizeObserver(() => scheduleWires())
    : null

  function watchCards() {
    if (!layoutWatch || watchCards.ready) return
    watchCards.ready = true
    for (const node of board.querySelectorAll(".project-list, #project-orphans, .task-list")) {
      layoutWatch.observe(node)
    }
  }

  function scheduleWires() {
    if (destroyed || layoutFrame) return
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0
      if (!destroyed) paintWires()
    })
  }

  window.addEventListener("resize", scheduleWires)
  board.addEventListener("scroll", scheduleWires, { capture: true, passive: true })

  return {
    async refresh() {
      if (destroyed) return
      try {
        links = await window.pianxi.listTaskLinks()
      } catch {
        links = []
      }
      paintCards()
      watchCards()
    },
    paint() {
      paintCards()
      watchCards()
    },
    destroy() {
      destroyed = true
      clearWireHoverTimers()
      if (pickerCloseTimer) window.clearTimeout(pickerCloseTimer)
      if (picker) picker.remove()
      picker = null
      pickerSource = null
      if (layoutWatch) layoutWatch.disconnect()
      board.removeEventListener("pointerdown", onPointerDown)
      board.removeEventListener("click", onClick)
      window.removeEventListener("keydown", onPickerKey)
      board.removeEventListener("pointermove", noteWirePointer)
      wires.removeEventListener("pointerenter", onWireEnter, true)
      wires.removeEventListener("pointerleave", onWireLeave, true)
      if (actions) {
        actions.removeEventListener("pointerenter", onActionsEnter)
        actions.removeEventListener("pointerleave", onActionsLeave)
      }
      window.removeEventListener("resize", scheduleWires)
      board.removeEventListener("scroll", scheduleWires, true)
    },
  }
}
