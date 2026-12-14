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
    if (!link || drag) {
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
    if (typeof mountIcons === "function") mountIcons(host)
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
    const fromSide = current.side
    const toSide = sideOf(current.target)
    if (!fromSide || !toSide || fromSide === toSide) return
    const film = fromSide === "film" ? keyOf(current.source) : keyOf(current.target)
    const poster = fromSide === "poster" ? keyOf(current.source) : keyOf(current.target)
    if (!film || !poster) return
    window.pianxi.linkTaskPair(film, poster).then((item) => {
      links = links.filter((link) => link.film !== film && link.poster !== poster)
      if (item) links.unshift(item)
      activeId = item && item.id || ""
      paintCards()
      toast("已经关联上了。")
    }).catch((error) => {
      toast(error && error.message ? error.message : "没有关联上。")
    })
  }

  function startDrag(port, event) {
    const source = port.closest(cardSelector)
    if (!source) return
    event.preventDefault()
    event.stopPropagation()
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
    const move = (next) => {
      if (!drag) return
      const start = portPoint(drag.source)
      if (start) drag.path.setAttribute("d", curvePath(start, boardPoint(next)))
      const hit = document.elementFromPoint(next.clientX, next.clientY)
      const card = hit && hit.closest(cardSelector)
      clearDropMarks()
      drag.source.classList.add("is-linking")
      drag.target = null
      if (card && card !== drag.source && sideOf(card) !== drag.side) {
        card.classList.add("is-drop-target")
        drag.target = card
      }
    }
    const up = (next) => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      move(next)
      endDrag(true)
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
    try {
      const result = await window.pianxi.mergeTaskPair({ film: link.film, poster: link.poster })
      const parts = []
      if (result && result.images) parts.push(`${result.images} 张图`)
      if (result && result.videos) parts.push(`${result.videos} 条视频`)
      toast(parts.length ? `已经整理好：${parts.join("、")}。` : "已经整理到一个文件夹。")
    } catch (error) {
      toast(error && error.message ? error.message : "没有合并成文件夹。")
    }
  }

  function onPointerDown(event) {
    const port = event.target.closest(".board-link-port")
    if (!port || !board.contains(port)) return
    startDrag(port, event)
  }

  function onClick(event) {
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
    if (destroyed || drag) return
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
      if (layoutWatch) layoutWatch.disconnect()
      board.removeEventListener("pointerdown", onPointerDown)
      board.removeEventListener("click", onClick)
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
