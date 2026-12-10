(() => {
  const G = window.liulangGame
  if (!G) return

  const live = (event) => {
    if (G.leaving()) return false
    if (event && event.isTrusted) G.pauseAuto()
    return true
  }

  const boardOf = (className, cols, rows) => {
    const board = document.createElement("div")
    board.className = `stage-game-grid ${className}`
    board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`
    board.style.gridTemplateRows = `repeat(${rows}, 1fr)`
    return board
  }

  const cell = (piece, cols, rows) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    if (piece < 0) button.classList.add("is-blank")
    else {
      button.dataset.piece = String(piece)
      G.paint(button, piece, cols, rows)
    }
    return button
  }

  const show = (play, className, cols, rows, pieces, onClick, glide) => {
    const before = glide ? G.rects(play) : null
    const board = boardOf(className, cols, rows)
    pieces.forEach((piece, index) => {
      const button = cell(piece, cols, rows)
      if (onClick) button.addEventListener("click", (event) => onClick(index, event))
      board.appendChild(button)
    })
    play.replaceChildren(board)
    if (glide) G.glide(board, before)
    G.pace()
    return board
  }

  const introGrid = (play, cols, rows) => {
    G.sheet()
    const board = boardOf("", cols, rows)
    board.classList.add("stage-game-intro", "is-together")
    for (let index = 0; index < cols * rows; index += 1) board.appendChild(G.introTile(index % (cols * rows), cols, rows))
    play.replaceChildren(board)
    return board
  }

  const add = (key, mode, hint, pack) => {
    G.levels.push({ key, mode, hint })
    G.mounts[key] = pack.mount
    G.autos[key] = pack.auto
    G.extra[key] = pack
  }

  const ratio = (done, total) => (total ? Math.max(0, Math.min(1, done / total)) : 0)

  const beside = (index, cols, rows) => {
    const row = Math.floor(index / cols)
    const col = index % cols
    const list = []
    if (col > 0) list.push(index - 1)
    if (col < cols - 1) list.push(index + 1)
    if (row > 0) list.push(index - cols)
    if (row < rows - 1) list.push(index + cols)
    return list
  }

  function linkClear(pieces, from, to) {
    const cols = 4
    const row = (index) => Math.floor(index / cols)
    const col = (index) => index % cols
    const open = (index) => pieces[index] < 0 || index === from || index === to
    const rowOpen = (r, c1, c2) => {
      const lo = Math.min(c1, c2)
      const hi = Math.max(c1, c2)
      for (let c = lo + 1; c < hi; c += 1) if (!open(r * cols + c)) return false
      return true
    }
    const colOpen = (c, r1, r2) => {
      const lo = Math.min(r1, r2)
      const hi = Math.max(r1, r2)
      for (let r = lo + 1; r < hi; r += 1) if (!open(r * cols + c)) return false
      return true
    }
    const ar = row(from)
    const ac = col(from)
    const br = row(to)
    const bc = col(to)
    if (ar === br && rowOpen(ar, ac, bc)) return true
    if (ac === bc && colOpen(ac, ar, br)) return true
    const cornerA = ar * cols + bc
    const cornerB = br * cols + ac
    if (open(cornerA) && rowOpen(ar, ac, bc) && colOpen(bc, ar, br)) return true
    if (open(cornerB) && colOpen(ac, ar, br) && rowOpen(br, ac, bc)) return true
    return false
  }

  function linkPair(pieces) {
    const spots = new Map()
    pieces.forEach((piece, index) => {
      if (piece < 0) return
      if (!spots.has(piece)) spots.set(piece, [])
      spots.get(piece).push(index)
    })
    for (const list of spots.values()) {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          if (linkClear(pieces, list[i], list[j])) return [list[i], list[j]]
        }
      }
    }
    return null
  }

  function mountLink(play) {
    G.sheet()
    let pieces = []
    for (let n = 0; n < 24 && !linkPair(pieces); n += 1) {
      pieces = G.shuffle([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7])
    }
    G.setPieces(pieces)
    G.setPicked(-1)
    const paint = () => renderLink(play, paint)
    paint()
  }

  function renderLink(play, paint) {
    show(play, "is-link", 4, 4, G.pieces(), (index, event) => {
      if (!live(event) || G.pieces()[index] < 0) return
      const before = G.pieces().slice()
      const picked = G.picked()
      if (picked < 0 || picked === index) {
        G.setPicked(picked === index ? -1 : index)
        paint()
        G.undo(() => { G.setPieces(before); G.setPicked(picked); paint() })
        return
      }
      const pieces = before.slice()
      if (pieces[picked] !== pieces[index] || !linkClear(pieces, picked, index)) {
        G.setPicked(-1)
        paint()
        G.tone("miss")
        G.undo(() => { G.setPieces(before); G.setPicked(picked); paint() })
        return
      }
      pieces[picked] = -1
      pieces[index] = -1
      G.setPieces(pieces)
      G.setPicked(-1)
      paint()
      G.undo(() => { G.setPieces(before); G.setPicked(-1); paint() })
      if (pieces.every((piece) => piece < 0)) G.finish()
      else G.tone("ok")
    })
    if (G.picked() >= 0) {
      const tile = G.tiles()[G.picked()]
      if (tile) tile.classList.add("is-picked")
    }
  }

  async function autoLink() {
    if (!G.autoOn() || G.leaving()) return
    const pair = linkPair(G.pieces())
    if (!pair) {
      G.finish()
      return
    }
    if (G.picked() >= 0 && G.picked() !== pair[0] && G.picked() !== pair[1]) {
      const opened = await G.tap(G.tiles()[G.picked()])
      if (!opened) return
    }
    const next = G.picked() < 0 ? pair[0] : pair[0] === G.picked() ? pair[1] : pair[0]
    const poked = await G.tap(G.tiles()[next])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoLink()
  }

  const TETRA_W = 5
  const TETRA_H = 8
  const TETRA_SHAPES = [
    [[0, 0], [0, 1], [0, 2], [0, 3]],
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [0, 2], [1, 1]],
    [[0, 0], [1, 0], [2, 0], [2, 1]],
    [[0, 1], [1, 1], [2, 0], [2, 1]],
  ]

  function tetraCells(shape, rot, row, col) {
    const turned = shape.map(([y, x]) => {
      if (rot % 4 === 1) return [x, -y]
      if (rot % 4 === 2) return [-y, -x]
      if (rot % 4 === 3) return [-x, y]
      return [y, x]
    })
    const minY = Math.min(...turned.map((point) => point[0]))
    const minX = Math.min(...turned.map((point) => point[1]))
    return turned.map(([y, x]) => [row + y - minY, col + x - minX])
  }

  function tetraFits(board, cells) {
    return cells.every(([y, x]) => y >= 0 && y < TETRA_H && x >= 0 && x < TETRA_W && !board[y * TETRA_W + x])
  }

  function tetraClear(board) {
    const rows = []
    let cleared = 0
    for (let y = 0; y < TETRA_H; y += 1) {
      const row = board.slice(y * TETRA_W, y * TETRA_W + TETRA_W)
      if (row.every(Boolean)) cleared += 1
      else rows.push(row)
    }
    const next = Array((TETRA_H - rows.length) * TETRA_W).fill(0)
    rows.forEach((row) => next.push(...row))
    return { board: next, cleared }
  }

  function tetraSpawn(board) {
    const shape = Math.floor(Math.random() * TETRA_SHAPES.length)
    for (let col = 0; col < TETRA_W; col += 1) {
      const cells = tetraCells(TETRA_SHAPES[shape], 0, 0, col)
      if (tetraFits(board, cells)) return [shape, 0, 0, col]
    }
    return null
  }

  function tetraActive() {
    const plan = G.plan()
    if (!plan.length) return []
    return tetraCells(TETRA_SHAPES[plan[0]], plan[1], plan[2], plan[3])
  }

  function mountTetra(play) {
    G.sheet()
    G.setPieces(Array(TETRA_W * TETRA_H).fill(0))
    G.setRound(0)
    G.setPlan(tetraSpawn(G.pieces()) || [0, 0, 0, 0])
    renderTetra(play)
  }

  function renderTetra(play) {
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    const well = boardOf("is-tetra", TETRA_W, TETRA_H)
    well.classList.add("stage-game-well")
    const active = new Set(tetraActive().map(([y, x]) => y * TETRA_W + x))
    G.pieces().forEach((filled, index) => {
      const y = Math.floor(index / TETRA_W)
      const x = index % TETRA_W
      const tile = cell(filled || active.has(index) ? (y % 3) * 3 + (x % 3) : -1, 3, 3)
      if (active.has(index)) tile.classList.add("is-picked")
      well.appendChild(tile)
    })
    const pad = document.createElement("div")
    pad.className = "stage-game-pad"
    ;["左", "转", "右", "落"].forEach((label, index) => {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = label
      button.addEventListener("click", (event) => tetraNudge(play, index, event))
      pad.appendChild(button)
    })
    stage.append(well, pad)
    play.replaceChildren(stage)
    G.pace()
  }

  function tetraNudge(play, kind, event) {
    if (!live(event)) return
    const beforePieces = G.pieces().slice()
    const beforePlan = G.plan().slice()
    const beforeRound = G.round()
    const plan = beforePlan.slice()
    const board = beforePieces
    const shape = TETRA_SHAPES[plan[0]]
    if (kind === 1) {
      const rot = (plan[1] + 1) % 4
      const kicks = [0, -1, 1, -2, 2]
      const kick = kicks.find((shift) => tetraFits(board, tetraCells(shape, rot, plan[2], plan[3] + shift)))
      if (kick == null) {
        G.tone("miss")
        return
      }
      plan[1] = rot
      plan[3] += kick
      G.setPlan(plan)
      renderTetra(play)
      G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTetra(play) })
      return
    }
    if (kind === 0 || kind === 2) {
      const col = plan[3] + (kind === 0 ? -1 : 1)
      if (!tetraFits(board, tetraCells(shape, plan[1], plan[2], col))) {
        G.tone("miss")
        return
      }
      plan[3] = col
      G.setPlan(plan)
      renderTetra(play)
      G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTetra(play) })
      return
    }
    let row = plan[2]
    while (tetraFits(board, tetraCells(shape, plan[1], row + 1, plan[3]))) row += 1
    const locked = tetraClear(board.map((bit, index) => bit || tetraCells(shape, plan[1], row, plan[3]).some(([y, x]) => y * TETRA_W + x === index)))
    const round = beforeRound + locked.cleared
    G.setPieces(locked.board)
    G.setRound(round)
    if (round >= 2) {
      G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTetra(play) })
      G.finish()
      return
    }
    const spawned = tetraSpawn(locked.board)
    if (!spawned) {
      G.setPieces(Array(TETRA_W * TETRA_H).fill(0))
      G.setPlan(tetraSpawn(G.pieces()))
    } else G.setPlan(spawned)
    renderTetra(play)
    G.tone(locked.cleared ? "ok" : "tap")
    G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTetra(play) })
  }

  function tetraBest(board, shapeIndex) {
    const shape = TETRA_SHAPES[shapeIndex]
    let best = null
    for (let rot = 0; rot < 4; rot += 1) {
      for (let col = 0; col < TETRA_W; col += 1) {
        if (!tetraFits(board, tetraCells(shape, rot, 0, col))) continue
        let row = 0
        while (tetraFits(board, tetraCells(shape, rot, row + 1, col))) row += 1
        const cells = tetraCells(shape, rot, row, col)
        const next = board.slice()
        cells.forEach(([y, x]) => { next[y * TETRA_W + x] = 1 })
        const score = tetraClear(next).cleared * 100 - row
        if (!best || score > best.score) best = { rot, col, score }
      }
    }
    return best
  }

  async function autoTetra() {
    if (!G.autoOn() || G.leaving()) return
    const plan = G.plan()
    const best = tetraBest(G.pieces(), plan[0])
    const pad = [...document.querySelectorAll("#stage-game-play .stage-game-pad button")]
    let index = 3
    if (best && plan[1] !== best.rot) {
      const rot = (plan[1] + 1) % 4
      const canTurn = [0, -1, 1, -2, 2].some((shift) => tetraFits(G.pieces(), tetraCells(TETRA_SHAPES[plan[0]], rot, plan[2], plan[3] + shift)))
      index = canTurn ? 1 : 3
    } else if (best && plan[3] < best.col) index = 2
    else if (best && plan[3] > best.col) index = 0
    const poked = await G.tap(pad[index])
    if (!poked || G.leaving()) return
    const pause = await G.wait(160)
    if (pause && !G.leaving() && G.round() < 2) autoTetra()
  }

  function mountPile(play) {
    G.sheet()
    G.setPieces([])
    G.setPlan(G.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]))
    const paint = () => renderPile(play, paint)
    paint()
  }

  function renderPile(play, paint) {
    const stage = document.createElement("div")
    stage.className = "stage-game-pile"
    const next = document.createElement("div")
    next.className = "stage-game-pile-next"
    const coming = G.plan()[0]
    next.appendChild(coming == null ? cell(-1, 3, 3) : cell(coming, 3, 3))
    const cols = document.createElement("div")
    cols.className = "stage-game-pile-cols"
    const placed = [Array(3).fill(null), Array(3).fill(null), Array(3).fill(null)]
    G.pieces().forEach((piece) => { placed[piece % 3][Math.floor(piece / 3)] = piece })
    placed.forEach((slots, col) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "stage-game-pile-col"
      for (let row = 0; row < 3; row += 1) {
        const piece = slots[row]
        const slot = document.createElement("span")
        slot.className = "stage-game-tile"
        if (piece == null) slot.classList.add("is-blank")
        else G.paint(slot, piece, 3, 3)
        button.appendChild(slot)
      }
      button.addEventListener("click", (event) => {
        if (!live(event)) return
        const queue = G.plan().slice()
        const piece = queue[0]
        if (piece == null) return
        const before = G.pieces().slice()
        if (piece % 3 !== col) {
          G.tone("miss")
          return
        }
        queue.shift()
        G.setPlan(queue)
        G.setPieces(before.concat(piece))
        paint()
        G.undo(() => { G.setPieces(before); G.setPlan(G.plan().slice(0, 0).concat([piece], queue)); paint() })
        if (!queue.length) G.finish()
        else G.tone("ok")
      })
      cols.appendChild(button)
    })
    stage.append(next, cols)
    play.replaceChildren(stage)
    G.pace()
  }

  async function autoPile() {
    if (!G.autoOn() || G.leaving()) return
    const piece = G.plan()[0]
    if (piece == null) {
      G.finish()
      return
    }
    const cols = [...document.querySelectorAll("#stage-game-play .stage-game-pile-col")]
    const poked = await G.tap(cols[piece % 3])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoPile()
  }

  function lightApply(state, index) {
    const next = state.slice()
    ;[index, index - 3, index + 3].forEach((at) => {
      if (at >= 0 && at < 9) next[at] = next[at] ? 0 : 1
    })
    if (index % 3 > 0) next[index - 1] = next[index - 1] ? 0 : 1
    if (index % 3 < 2) next[index + 1] = next[index + 1] ? 0 : 1
    return next
  }

  function lightSolve(state) {
    for (let mask = 0; mask < 512; mask += 1) {
      let cur = state.slice()
      const presses = []
      for (let index = 0; index < 9; index += 1) {
        if (mask & (1 << index)) {
          presses.push(index)
          cur = lightApply(cur, index)
        }
      }
      if (cur.every(Boolean)) return presses
    }
    return []
  }

  function mountLights(play) {
    G.sheet()
    let state = [1, 1, 1, 1, 1, 1, 1, 1, 1]
    for (let n = 0; n < 5; n += 1) state = lightApply(state, Math.floor(Math.random() * 9))
    if (state.every(Boolean)) state = lightApply(state, 0)
    G.setPieces(state)
    const paint = () => renderLights(play, paint)
    paint()
  }

  function renderLights(play, paint) {
    show(play, "is-lights", 3, 3, G.pieces().map((on, index) => index), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const next = lightApply(before, index)
      G.setPieces(next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (next.every(Boolean)) G.finish()
    })
    G.tiles().forEach((tile, index) => {
      if (!G.pieces()[index]) tile.classList.add("is-hidden")
    })
  }

  async function autoLights() {
    if (!G.autoOn() || G.leaving()) return
    if (G.pieces().every(Boolean)) {
      G.finish()
      return
    }
    const step = lightSolve(G.pieces())[0]
    const poked = await G.tap(G.tiles()[step])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoLights()
  }

  function layGroups() {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const open = new Set(Array.from({ length: 16 }, (_, index) => index))
      const pieces = Array(16).fill(-1)
      let pair = 0
      let stuck = false
      while (open.size) {
        const at = [...open][Math.floor(Math.random() * open.size)]
        const neigh = beside(at, 4, 4).filter((next) => open.has(next))
        if (!neigh.length) {
          stuck = true
          break
        }
        const next = neigh[Math.floor(Math.random() * neigh.length)]
        const kind = pair % 4
        pieces[at] = kind
        pieces[next] = kind
        pair += 1
        open.delete(at)
        open.delete(next)
      }
      if (!stuck) return pieces
    }
    return [0, 0, 1, 1, 2, 2, 3, 3, 0, 0, 1, 1, 2, 2, 3, 3]
  }

  function groupAt(pieces, start) {
    const kind = pieces[start]
    if (kind < 0) return []
    const seen = new Set()
    const stack = [start]
    while (stack.length) {
      const at = stack.pop()
      if (seen.has(at) || pieces[at] !== kind) continue
      seen.add(at)
      beside(at, 4, 4).forEach((next) => stack.push(next))
    }
    return [...seen]
  }

  function mountGroup(play) {
    G.sheet()
    G.setPieces(layGroups())
    const paint = () => renderGroup(play, paint)
    paint()
  }

  function renderGroup(play, paint) {
    show(play, "is-group", 4, 4, G.pieces(), (index, event) => {
      if (!live(event) || G.pieces()[index] < 0) return
      const before = G.pieces().slice()
      const hit = groupAt(before, index)
      if (hit.length < 2) {
        G.tone("miss")
        return
      }
      const next = before.slice()
      hit.forEach((at) => { next[at] = -1 })
      G.setPieces(next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (next.every((piece) => piece < 0)) G.finish()
      else G.tone("ok")
    })
  }

  async function autoGroup() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    const start = pieces.findIndex((piece, index) => piece >= 0 && groupAt(pieces, index).length >= 2)
    if (start < 0) {
      G.finish()
      return
    }
    const poked = await G.tap(G.tiles()[start])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoGroup()
  }

  function lineRuns(pieces, cols, rows) {
    const kill = new Set()
    const scan = (line) => {
      let run = 1
      for (let index = 1; index <= line.length; index += 1) {
        const prev = pieces[line[index - 1]]
        const cur = index < line.length ? pieces[line[index]] : -2
        if (cur === prev && prev >= 0) run += 1
        else {
          if (run >= 3 && prev >= 0) for (let step = 0; step < run; step += 1) kill.add(line[index - 1 - step])
          run = 1
        }
      }
    }
    for (let row = 0; row < rows; row += 1) scan(Array.from({ length: cols }, (_, col) => row * cols + col))
    for (let col = 0; col < cols; col += 1) scan(Array.from({ length: rows }, (_, row) => row * cols + col))
    return kill
  }

  function trioCompact(pieces) {
    const next = pieces.slice()
    for (let col = 0; col < 4; col += 1) {
      const stack = []
      for (let row = 3; row >= 0; row -= 1) {
        const piece = next[row * 4 + col]
        if (piece >= 0) stack.push(piece)
      }
      for (let row = 3; row >= 0; row -= 1) next[row * 4 + col] = stack.length ? stack.shift() : Math.floor(Math.random() * 4)
    }
    return next
  }

  function trioMove(pieces) {
    for (let index = 0; index < pieces.length; index += 1) {
      const neigh = beside(index, 4, 4).filter((next) => next > index)
      for (const next of neigh) {
        const swapped = pieces.slice()
        const hold = swapped[index]
        swapped[index] = swapped[next]
        swapped[next] = hold
        if (lineRuns(swapped, 4, 4).size) return [index, next]
      }
    }
    return null
  }

  function mountTrio(play) {
    G.sheet()
    let pieces = []
    for (let n = 0; n < 40 && !trioMove(pieces); n += 1) {
      pieces = Array.from({ length: 16 }, () => Math.floor(Math.random() * 4))
      let guard = 0
      while (lineRuns(pieces, 4, 4).size && guard < 8) {
        lineRuns(pieces, 4, 4).forEach((index) => { pieces[index] = Math.floor(Math.random() * 4) })
        guard += 1
      }
    }
    if (!trioMove(pieces)) pieces = [0, 0, 1, 0, 2, 2, 1, 3, 3, 1, 2, 0, 1, 0, 3, 2]
    G.setPieces(pieces)
    G.setPicked(-1)
    G.setRound(0)
    const paint = () => renderTrio(play, paint)
    paint()
  }

  function paintTrioTiles(play) {
    play.querySelectorAll(".stage-game-tile[data-piece]").forEach((tile) => {
      const piece = Number(tile.dataset.piece)
      if (piece >= 0 && piece < 4) G.paint(tile, piece, 2, 2)
    })
  }

  function renderTrio(play, paint) {
    show(play, "is-trio", 4, 4, G.pieces(), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const picked = G.picked()
      const beforeRound = G.round()
      if (picked < 0) {
        G.setPicked(index)
        paint()
        G.undo(() => { G.setPieces(before); G.setPicked(-1); G.setRound(beforeRound); paint() })
        return
      }
      if (!beside(picked, 4, 4).includes(index)) {
        G.setPicked(-1)
        paint()
        G.tone("miss")
        return
      }
      let next = before.slice()
      const hold = next[picked]
      next[picked] = next[index]
      next[index] = hold
      let gained = 0
      for (let n = 0; n < 6; n += 1) {
        const kill = lineRuns(next, 4, 4)
        if (!kill.size) break
        gained += kill.size
        kill.forEach((at) => { next[at] = -1 })
        next = trioCompact(next)
      }
      G.setPieces(next)
      G.setPicked(-1)
      G.setRound(beforeRound + gained)
      paint()
      G.undo(() => { G.setPieces(before); G.setPicked(-1); G.setRound(beforeRound); paint() })
      if (G.round() >= 6) G.finish()
      else G.tone(gained ? "ok" : "miss")
    })
    if (G.picked() >= 0) {
      const tile = G.tiles()[G.picked()]
      if (tile) tile.classList.add("is-picked")
    }
    paintTrioTiles(play)
  }

  async function autoTrio() {
    if (!G.autoOn() || G.leaving()) return
    if (G.round() >= 6) {
      G.finish()
      return
    }
    const move = trioMove(G.pieces())
    if (!move) {
      const tiles = G.tiles()
      const poked = await G.tap(tiles[Math.floor(Math.random() * tiles.length)])
      if (!poked) return
    } else {
      if (G.picked() !== move[0] && G.picked() !== move[1]) {
        if (G.picked() >= 0) {
          const back = await G.tap(G.tiles()[G.picked()])
          if (!back) return
        }
        const first = await G.tap(G.tiles()[move[0]])
        if (!first) return
        const gap = await G.wait(140)
        if (!gap) return
      }
      const second = G.picked() === move[0] ? move[1] : move[0]
      const poked = await G.tap(G.tiles()[second])
      if (!poked) return
    }
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoTrio()
  }

  function mountRoll(play) {
    G.sheet()
    const pieces = []
    for (let row = 0; row < 3; row += 1) {
      const shift = 1 + Math.floor(Math.random() * 2)
      for (let col = 0; col < 3; col += 1) pieces.push(row * 3 + ((col + shift) % 3))
    }
    G.setPieces(pieces)
    const paint = () => renderRoll(play, paint)
    paint()
  }

  function renderRoll(play, paint) {
    show(play, "is-roll", 3, 3, G.pieces(), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const row = Math.floor(index / 3)
      const next = before.slice()
      const head = next[row * 3]
      next[row * 3] = next[row * 3 + 1]
      next[row * 3 + 1] = next[row * 3 + 2]
      next[row * 3 + 2] = head
      G.setPieces(next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
    }, true)
  }

  async function autoRoll() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    const row = [0, 1, 2].find((line) => [0, 1, 2].some((col) => pieces[line * 3 + col] !== line * 3 + col))
    if (row == null) {
      G.finish()
      return
    }
    const poked = await G.tap(G.tiles()[row * 3])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoRoll()
  }

  function mountMirror(play) {
    G.sheet()
    const right = G.shuffle([2, 5, 8])
    if (right.every((piece, index) => piece === [2, 5, 8][index])) {
      const hold = right[0]
      right[0] = right[1]
      right[1] = hold
    }
    const pieces = [0, 1, right[0], 3, 4, right[1], 6, 7, right[2]]
    G.setPieces(pieces)
    G.setPicked(-1)
    const paint = () => renderMirror(play, paint)
    paint()
  }

  function renderMirror(play, paint) {
    show(play, "is-mirror", 3, 3, G.pieces(), (index, event) => {
      if (!live(event)) return
      if (index % 3 !== 2) {
        G.tone("miss")
        return
      }
      const before = G.pieces().slice()
      const picked = G.picked()
      if (picked < 0 || picked === index) {
        G.setPicked(picked === index ? -1 : index)
        paint()
        return
      }
      const next = before.slice()
      const hold = next[picked]
      next[picked] = next[index]
      next[index] = hold
      G.setPieces(next)
      G.setPicked(-1)
      paint()
      G.undo(() => { G.setPieces(before); G.setPicked(-1); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
      else G.tone("ok")
    }, true)
    if (G.picked() >= 0) {
      const tile = G.tiles()[G.picked()]
      if (tile) tile.classList.add("is-picked")
    }
  }

  async function autoMirror() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    const at = [2, 5, 8].find((index) => pieces[index] !== index)
    if (at == null) {
      G.finish()
      return
    }
    const from = pieces.indexOf(at)
    if (G.picked() !== from) {
      if (G.picked() >= 0) {
        const back = await G.tap(G.tiles()[G.picked()])
        if (!back) return
      }
      const opened = await G.tap(G.tiles()[from])
      if (!opened) return
      const gap = await G.wait(140)
      if (!gap) return
    }
    const poked = await G.tap(G.tiles()[at])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoMirror()
  }

  function mountSeq(play) {
    G.sheet()
    const pieces = G.shuffle([0, 1, 2, 3])
    if (pieces.every((piece, index) => piece === index)) {
      const hold = pieces[0]
      pieces[0] = pieces[1]
      pieces[1] = hold
    }
    G.setPieces(pieces)
    G.setRound(0)
    const paint = () => renderSeq(play, paint)
    paint()
  }

  function renderSeq(play, paint) {
    show(play, "is-seq", 2, 2, G.pieces(), (index, event) => {
      if (!live(event)) return
      if (G.pieces()[index] !== G.round()) {
        G.tone("miss")
        return
      }
      const before = G.round()
      G.setRound(before + 1)
      paint()
      G.undo(() => { G.setRound(before); paint() })
      if (G.round() >= 4) G.finish()
      else G.tone("ok")
    })
    G.tiles().forEach((tile, index) => {
      if (G.pieces()[index] < G.round()) tile.classList.add("is-set")
    })
  }

  async function autoSeq() {
    if (!G.autoOn() || G.leaving()) return
    const index = G.pieces().indexOf(G.round())
    if (index < 0) {
      G.finish()
      return
    }
    const poked = await G.tap(G.tiles()[index])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoSeq()
  }

  function hopMoves(pieces) {
    const blank = pieces.indexOf(-1)
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]]
    const moves = []
    dirs.forEach(([dr, dc]) => {
      const br = Math.floor(blank / 3)
      const bc = blank % 3
      const mr = br + dr
      const mc = bc + dc
      const fr = br + dr * 2
      const fc = bc + dc * 2
      if (mr < 0 || mc < 0 || mr > 2 || mc > 2 || fr < 0 || fc < 0 || fr > 2 || fc > 2) return
      const from = fr * 3 + fc
      if (pieces[mr * 3 + mc] < 0 || pieces[from] < 0) return
      const next = pieces.slice()
      next[blank] = next[from]
      next[from] = -1
      moves.push({ from, next })
    })
    return moves
  }

  function hopSolved(pieces) {
    return pieces.length === 9 && pieces.every((piece, index) => piece === (index === 8 ? -1 : index))
  }

  function hopPath(pieces) {
    const key = (list) => list.join(",")
    const goal = "0,1,2,3,4,5,6,7,-1"
    const queue = [pieces]
    const prev = new Map([[key(pieces), null]])
    while (queue.length && prev.size < 4000) {
      const cur = queue.shift()
      if (key(cur) === goal && key(cur) !== key(pieces)) {
        const path = []
        let cursor = key(cur)
        while (prev.get(cursor)) {
          path.push(prev.get(cursor).from)
          cursor = prev.get(cursor).key
        }
        return path.reverse()
      }
      hopMoves(cur).forEach((move) => {
        const id = key(move.next)
        if (prev.has(id)) return
        prev.set(id, { key: key(cur), from: move.from })
        queue.push(move.next)
      })
    }
    return []
  }

  function mountHop(play) {
    G.sheet()
    let pieces = [0, 1, 2, 3, 4, 5, 6, 7, -1]
    for (let n = 0; n < 6; n += 1) {
      const moves = hopMoves(pieces).filter((move) => n > 3 || !hopSolved(move.next))
      if (!moves.length) break
      pieces = moves[Math.floor(Math.random() * moves.length)].next
    }
    if (hopSolved(pieces) || !hopPath(pieces).length) pieces = [-1, 1, 6, 3, 4, 5, 2, 7, 0]
    G.setPieces(pieces)
    G.setPlan([8])
    const paint = () => renderHop(play, paint)
    paint()
  }

  function renderHop(play, paint) {
    show(play, "is-hop", 3, 3, G.pieces(), (index, event) => {
      if (!live(event) || G.pieces()[index] < 0) return
      const before = G.pieces().slice()
      const move = hopMoves(before).find((item) => item.from === index)
      if (!move) {
        G.tone("miss")
        return
      }
      G.setPieces(move.next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (hopSolved(move.next)) G.finish()
      else G.tone("ok")
    }, true)
  }

  async function autoHop() {
    if (!G.autoOn() || G.leaving()) return
    if (hopSolved(G.pieces())) {
      G.finish()
      return
    }
    const step = hopPath(G.pieces())[0]
    if (step == null) return
    const poked = await G.tap(G.tiles()[step])
    if (!poked) return
    const pause = await G.wait(200)
    if (pause && !G.leaving()) autoHop()
  }

  function mountOdd(play) {
    G.sheet()
    G.setPlan(G.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3))
    G.setRound(0)
    const paint = () => renderOdd(play, paint)
    paint()
  }

  function oddPieces() {
    const wrong = G.plan()[G.round()]
    return Array.from({ length: 9 }, (_, index) => (index === wrong ? (index + 4) % 9 : index))
  }

  function renderOdd(play, paint) {
    const pieces = oddPieces()
    G.setPieces(pieces)
    show(play, "is-odd", 3, 3, pieces, (index, event) => {
      if (!live(event)) return
      if (index !== G.plan()[G.round()]) {
        G.tone("miss")
        return
      }
      const before = G.round()
      G.setRound(before + 1)
      G.undo(() => { G.setRound(before); paint() })
      if (G.round() >= 3) G.finish()
      else {
        G.tone("ok")
        paint()
      }
    })
  }

  async function autoOdd() {
    if (!G.autoOn() || G.leaving()) return
    if (G.round() >= 3) {
      G.finish()
      return
    }
    const poked = await G.tap(G.tiles()[G.plan()[G.round()]])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoOdd()
  }

  function mountFlash(play) {
    G.sheet()
    const pieces = G.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8])
    G.setPieces(pieces)
    G.setPlan(G.shuffle(pieces.slice()).slice(0, 3))
    G.setRound(0)
    G.setLock(true)
    const paint = () => renderFlash(play, paint)
    paint()
    G.later(() => {
      if (G.leaving() || G.key() !== "flash") return
      G.setLock(false)
      paint()
    }, 900)
  }

  function renderFlash(play, paint) {
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    const board = boardOf("is-flash", 3, 3)
    G.pieces().forEach((piece, index) => {
      const button = cell(piece, 3, 3)
      if (!G.locked()) button.classList.add("is-hidden")
      button.addEventListener("click", (event) => {
        if (!live(event) || G.locked()) return
        if (G.pieces()[index] !== G.plan()[G.round()]) {
          G.tone("miss")
          return
        }
        const before = G.round()
        G.setRound(before + 1)
        G.undo(() => { G.setRound(before); paint() })
        if (G.round() >= G.plan().length) G.finish()
        else {
          G.tone("ok")
          paint()
        }
      })
      board.appendChild(button)
    })
    stage.appendChild(board)
    if (!G.locked()) {
      const chip = document.createElement("div")
      chip.className = "stage-game-chip is-prompt"
      G.paint(chip, G.plan()[G.round()], 3, 3)
      stage.appendChild(chip)
    }
    play.replaceChildren(stage)
    G.pace()
  }

  async function autoFlash() {
    if (!G.autoOn() || G.leaving() || G.locked()) {
      const pause = await G.wait(300)
      if (pause && !G.leaving()) autoFlash()
      return
    }
    const index = G.pieces().indexOf(G.plan()[G.round()])
    const poked = await G.tap(G.tiles()[index])
    if (!poked) return
    const pause = await G.wait(200)
    if (pause && !G.leaving()) autoFlash()
  }

  function mountCatch(play) {
    G.sheet()
    G.setRound(0)
    const target = Math.floor(Math.random() * 9)
    G.setPlan([target, Math.random() < 0.65 ? target : Math.floor(Math.random() * 9), 0])
    const paint = () => renderCatch(play, paint)
    paint()
    const tick = () => {
      if (G.leaving() || G.key() !== "catch") return
      const plan = G.plan().slice()
      if (plan[2] >= 3) {
        G.tone("miss")
        plan[1] = Math.random() < 0.65 ? plan[0] : Math.floor(Math.random() * 9)
        plan[2] = 0
        G.setPlan(plan)
      } else {
        plan[2] += 1
        G.setPlan(plan)
      }
      paint()
      G.later(tick, 720)
    }
    G.later(tick, 720)
  }

  function renderCatch(play, paint) {
    const plan = G.plan()
    const stage = document.createElement("div")
    stage.className = "stage-game-catch"
    const target = document.createElement("div")
    target.className = "stage-game-catch-target"
    target.appendChild(cell(plan[0], 3, 3))
    const lane = boardOf("is-catch is-local", 1, 4)
    for (let row = 0; row < 4; row += 1) {
      const button = cell(row === plan[2] ? plan[1] : -1, 3, 3)
      if (row === plan[2]) {
        button.addEventListener("click", (event) => {
          if (!live(event)) return
          if (plan[1] !== plan[0]) {
            G.tone("miss")
            return
          }
          const before = G.round()
          G.setRound(before + 1)
          G.undo(() => { G.setRound(before); paint() })
          if (G.round() >= 4) G.finish()
          else {
            G.tone("ok")
            const next = G.plan().slice()
            next[0] = Math.floor(Math.random() * 9)
            next[1] = Math.random() < 0.65 ? next[0] : Math.floor(Math.random() * 9)
            next[2] = 0
            G.setPlan(next)
            paint()
          }
        })
      }
      lane.appendChild(button)
    }
    stage.append(target, lane)
    play.replaceChildren(stage)
    G.pace()
  }

  async function autoCatch() {
    if (!G.autoOn() || G.leaving() || G.key() !== "catch") return
    const plan = G.plan()
    if (plan[1] === plan[0]) {
      const tile = [...document.querySelectorAll("#stage-game-play .is-catch .stage-game-tile")].find((node) => !node.classList.contains("is-blank"))
      const poked = await G.tap(tile)
      if (!poked) return
    }
    const pause = await G.wait(260)
    if (pause && !G.leaving()) autoCatch()
  }

  function mountCorner(play) {
    G.sheet()
    G.setRound(0)
    const paint = () => renderCorner(play, paint)
    paint()
  }

  function renderCorner(play, paint) {
    const corners = G.shuffle([0, 2, 6, 8]).slice(0, 3)
    const order = G.shuffle(corners.concat(4))
    const board = boardOf("is-corner", 2, 2)
    order.forEach((piece) => {
      const button = cell(piece, 3, 3)
      button.addEventListener("click", (event) => {
        if (!live(event)) return
        if (piece !== 4) {
          G.tone("miss")
          return
        }
        const before = G.round()
        G.setRound(before + 1)
        G.undo(() => { G.setRound(before); paint() })
        if (G.round() >= 3) G.finish()
        else {
          G.tone("ok")
          paint()
        }
      })
      board.appendChild(button)
    })
    play.replaceChildren(board)
    G.pace()
  }

  async function autoCorner() {
    if (!G.autoOn() || G.leaving()) return
    const tile = [...document.querySelectorAll("#stage-game-play .stage-game-tile")].find((node) => node.dataset.piece === "4")
    const poked = await G.tap(tile)
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoCorner()
  }

  function mountLayer(play) {
    G.sheet()
    let pieces = G.shuffle([0, 1, 2, 3])
    if (pieces.every((piece, index) => piece === index)) {
      const hold = pieces[0]
      pieces[0] = pieces[1]
      pieces[1] = hold
    }
    G.setPieces(pieces)
    const paint = () => renderLayer(play, paint)
    paint()
  }

  function renderLayer(play, paint) {
    show(play, "is-layer", 1, 4, G.pieces(), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const next = before.slice()
      const [item] = next.splice(index, 1)
      next.unshift(item)
      G.setPieces(next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
    }, true)
  }

  function layerWant(pieces) {
    if (pieces[0] === 1 && pieces[1] === 2 && pieces[2] === 3) return 0
    if (pieces[0] === 2 && pieces[1] === 3) return 1
    if (pieces[0] === 3) return 2
    return 3
  }

  async function autoLayer() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    if (pieces.every((piece, index) => piece === index)) {
      G.finish()
      return
    }
    const poked = await G.tap(G.tiles()[pieces.indexOf(layerWant(pieces))])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoLayer()
  }

  function mountRows(play) {
    G.sheet()
    const pieces = []
    for (let row = 0; row < 3; row += 1) {
      const line = G.shuffle([row * 3, row * 3 + 1, row * 3 + 2])
      if (line.every((piece, col) => piece === row * 3 + col)) {
        const hold = line[0]
        line[0] = line[1]
        line[1] = hold
      }
      pieces.push(...line)
    }
    G.setPieces(pieces)
    G.setPicked(-1)
    const paint = () => renderRows(play, paint)
    paint()
  }

  function renderRows(play, paint) {
    show(play, "is-rows", 3, 3, G.pieces(), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const picked = G.picked()
      if (picked < 0 || picked === index) {
        G.setPicked(picked === index ? -1 : index)
        paint()
        return
      }
      if (Math.floor(picked / 3) !== Math.floor(index / 3)) {
        G.setPicked(-1)
        paint()
        G.tone("miss")
        return
      }
      const next = before.slice()
      const hold = next[picked]
      next[picked] = next[index]
      next[index] = hold
      G.setPieces(next)
      G.setPicked(-1)
      paint()
      G.undo(() => { G.setPieces(before); G.setPicked(-1); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
      else G.tone("ok")
    }, true)
    if (G.picked() >= 0) {
      const tile = G.tiles()[G.picked()]
      if (tile) tile.classList.add("is-picked")
    }
  }

  async function autoRows() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    const at = pieces.findIndex((piece, index) => piece !== index)
    if (at < 0) {
      G.finish()
      return
    }
    const from = pieces.indexOf(at)
    if (Math.floor(from / 3) !== Math.floor(at / 3)) return
    if (G.picked() !== from) {
      if (G.picked() >= 0) {
        const back = await G.tap(G.tiles()[G.picked()])
        if (!back) return
      }
      const opened = await G.tap(G.tiles()[from])
      if (!opened) return
      const gap = await G.wait(140)
      if (!gap) return
    }
    const poked = await G.tap(G.tiles()[at])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoRows()
  }

  function mountAll(play) {
    G.sheet()
    G.setRound(0)
    G.setPlan([Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)])
    const paint = () => renderAll(play, paint)
    paint()
  }

  function renderAll(play, paint) {
    const want = G.plan()[G.round()]
    const pieces = G.shuffle([want, want, want].concat(G.shuffle([0, 1, 2, 3].filter((piece) => piece !== want)).slice(0, 3).flatMap((piece) => [piece, piece])))
    while (pieces.length < 9) pieces.push((want + 1) % 4)
    G.setPieces(pieces.slice(0, 9))
    G.setPicked(0)
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    const prompt = document.createElement("div")
    prompt.className = "stage-game-chip is-prompt"
    G.paint(prompt, want, 2, 2)
    const board = boardOf("is-all", 3, 3)
    G.pieces().forEach((piece, index) => {
      const button = cell(piece, 2, 2)
      button.addEventListener("click", (event) => {
        if (!live(event) || button.classList.contains("is-found")) return
        if (piece !== want) {
          G.tone("miss")
          return
        }
        button.classList.add("is-found")
        G.setPicked(G.picked() + 1)
        G.pace()
        if (G.picked() >= 3) {
          const before = G.round()
          G.setRound(before + 1)
          G.undo(() => { G.setRound(before); paint() })
          if (G.round() >= 2) G.finish()
          else {
            G.tone("ok")
            paint()
          }
        } else G.tone("ok")
      })
      board.appendChild(button)
    })
    stage.append(board, prompt)
    play.replaceChildren(stage)
    G.pace()
  }

  async function autoAll() {
    if (!G.autoOn() || G.leaving()) return
    const want = String(G.plan()[G.round()])
    const tile = [...document.querySelectorAll("#stage-game-play .is-all .stage-game-tile")].find((node) => node.dataset.piece === want && !node.classList.contains("is-found"))
    if (!tile) return
    const poked = await G.tap(tile)
    if (!poked) return
    const pause = await G.wait(160)
    if (pause && !G.leaving()) autoAll()
  }

  function mountEdge(play) {
    G.sheet()
    const around = G.shuffle([0, 1, 2, 3, 5, 6, 7, 8])
    if (around.every((piece, index) => piece === [0, 1, 2, 3, 5, 6, 7, 8][index])) {
      const hold = around[0]
      around[0] = around[1]
      around[1] = hold
    }
    const pieces = []
    let cursor = 0
    for (let index = 0; index < 9; index += 1) pieces.push(index === 4 ? 4 : around[cursor++])
    G.setPieces(pieces)
    G.setPicked(-1)
    const paint = () => renderEdge(play, paint)
    paint()
  }

  function renderEdge(play, paint) {
    show(play, "is-edge", 3, 3, G.pieces(), (index, event) => {
      if (!live(event)) return
      if (index === 4) {
        G.tone("miss")
        return
      }
      const before = G.pieces().slice()
      const picked = G.picked()
      if (picked < 0 || picked === index) {
        G.setPicked(picked === index ? -1 : index)
        paint()
        return
      }
      const next = before.slice()
      const hold = next[picked]
      next[picked] = next[index]
      next[index] = hold
      G.setPieces(next)
      G.setPicked(-1)
      paint()
      G.undo(() => { G.setPieces(before); G.setPicked(-1); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
      else G.tone("ok")
    }, true)
    const center = G.tiles()[4]
    if (center) center.classList.add("is-set")
    if (G.picked() >= 0) {
      const tile = G.tiles()[G.picked()]
      if (tile) tile.classList.add("is-picked")
    }
  }

  async function autoEdge() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    const at = pieces.findIndex((piece, index) => piece !== index)
    if (at < 0) {
      G.finish()
      return
    }
    const from = pieces.indexOf(at)
    if (G.picked() !== from) {
      if (G.picked() >= 0) {
        const back = await G.tap(G.tiles()[G.picked()])
        if (!back) return
      }
      const opened = await G.tap(G.tiles()[from])
      if (!opened) return
      const gap = await G.wait(140)
      if (!gap) return
    }
    const poked = await G.tap(G.tiles()[at])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoEdge()
  }

  function mountGaps(play) {
    G.sheet()
    const holes = G.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 2)
    const decoy = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((piece) => !holes.includes(piece))
    G.setPlan(holes)
    G.setPieces(G.shuffle(holes.concat(decoy)))
    G.setPicked(-1)
    const paint = () => renderGaps(play, paint)
    paint()
  }

  function renderGaps(play, paint) {
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    const board = boardOf("is-gaps", 3, 3)
    const holes = G.plan()
    for (let index = 0; index < 9; index += 1) {
      const open = holes.includes(index)
      const button = cell(open ? -1 : index, 3, 3)
      if (open) {
        button.classList.remove("is-blank")
        button.classList.add("is-hole")
        button.addEventListener("click", (event) => {
          if (!live(event)) return
          const picked = G.picked()
          const tray = G.pieces()
          if (picked < 0 || tray[picked] !== index) {
            G.tone("miss")
            return
          }
          const beforeHoles = holes.slice()
          const beforeTray = tray.slice()
          const nextHoles = holes.filter((hole) => hole !== index)
          const nextTray = tray.slice()
          nextTray.splice(picked, 1)
          G.setPlan(nextHoles)
          G.setPieces(nextTray)
          G.setPicked(-1)
          paint()
          G.undo(() => { G.setPlan(beforeHoles); G.setPieces(beforeTray); G.setPicked(-1); paint() })
          if (!nextHoles.length) G.finish()
          else G.tone("ok")
        })
      }
      board.appendChild(button)
    }
    const tray = document.createElement("div")
    tray.className = "stage-game-choices is-three"
    G.pieces().forEach((piece, index) => {
      const button = cell(piece, 3, 3)
      if (index === G.picked()) button.classList.add("is-picked")
      button.addEventListener("click", (event) => {
        if (!live(event)) return
        G.setPicked(G.picked() === index ? -1 : index)
        paint()
      })
      tray.appendChild(button)
    })
    stage.append(board, tray)
    play.replaceChildren(stage)
    G.pace()
  }

  async function autoGaps() {
    if (!G.autoOn() || G.leaving()) return
    const hole = G.plan()[0]
    if (hole == null) {
      G.finish()
      return
    }
    const trayIndex = G.pieces().indexOf(hole)
    const tray = [...document.querySelectorAll("#stage-game-play .stage-game-choices .stage-game-tile")]
    if (G.picked() !== trayIndex) {
      const opened = await G.tap(tray[trayIndex])
      if (!opened) return
      const gap = await G.wait(140)
      if (!gap) return
    }
    const poked = await G.tap(G.tiles()[hole])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoGaps()
  }

  function mountRev(play) {
    G.sheet()
    G.setPieces([3, 2, 1, 0])
    const paint = () => renderRev(play, paint)
    paint()
  }

  function renderRev(play, paint) {
    show(play, "is-rev", 1, 4, G.pieces(), (index, event) => {
      if (!live(event)) return
      const before = G.pieces().slice()
      const other = 3 - index
      if (other === index) return
      const next = before.slice()
      const hold = next[index]
      next[index] = next[other]
      next[other] = hold
      G.setPieces(next)
      paint()
      G.undo(() => { G.setPieces(before); paint() })
      if (next.every((piece, at) => piece === at)) G.finish()
    }, true)
  }

  async function autoRev() {
    if (!G.autoOn() || G.leaving()) return
    const pieces = G.pieces()
    if (pieces.every((piece, index) => piece === index)) {
      G.finish()
      return
    }
    const index = pieces.findIndex((piece, at) => piece !== at && at < 2)
    const poked = await G.tap(G.tiles()[index < 0 ? 0 : index])
    if (!poked) return
    const pause = await G.wait(180)
    if (pause && !G.leaving()) autoRev()
  }

  const mark = (play, indexes) => G.flash(indexes.map((index) => G.tiles()[index] || play.querySelectorAll(".stage-game-tile")[index]))

  add("link", "连连看", "点两块一样的图。中间能连上，就把它们消掉。", {
    line: "两块一样，而且连得上，就消掉。",
    win: [4, 4],
    intro: (play) => introGrid(play, 4, 4),
    pace: () => ratio(G.pieces().filter((piece) => piece < 0).length, 16),
    hint: () => { const pair = linkPair(G.pieces()); if (pair) G.flash(pair.map((index) => G.tiles()[index])) },
    eject: () => { const pair = linkPair(G.pieces()); if (!pair) return; G.tiles()[pair[0]].click(); G.tiles()[pair[1]].click() },
    mount: mountLink,
    auto: autoLink,
  })

  add("tetra", "方块", "左边、右转、右边，把图块落成整行。消掉两行就过。", {
    line: "落下来的图块，凑满一行就消掉。",
    beat: 2000,
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.round(), 2),
    hint: (play) => { const pad = play.querySelector(".stage-game-pad button:last-child"); if (pad) G.flash([pad]) },
    eject: (play) => { const drop = play.querySelector(".stage-game-pad button:last-child"); if (drop) drop.click() },
    mount: mountTetra,
    auto: autoTetra,
  })

  add("pile", "落位", "上面这块图，点它该落进去的那一列。", {
    line: "图块落进自己的那一列。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().length, 9),
    hint: (play) => {
      const piece = G.plan()[0]
      const col = play.querySelectorAll(".stage-game-pile-col")[piece % 3]
      if (col) G.flash([col])
    },
    eject: (play) => {
      const piece = G.plan()[0]
      const col = play.querySelectorAll(".stage-game-pile-col")[piece % 3]
      if (col) col.click()
    },
    mount: mountPile,
    auto: autoPile,
  })

  add("lights", "点灯", "点一块，它和上下左右会亮暗对调。九块都亮才过。", {
    line: "把暗掉的图块都点亮。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().filter(Boolean).length, 9),
    hint: () => { const step = lightSolve(G.pieces())[0]; if (step != null) mark(document.getElementById("stage-game-play"), [step]) },
    eject: () => { const step = lightSolve(G.pieces())[0]; const tile = G.tiles()[step]; if (tile) tile.click() },
    mount: mountLights,
    auto: autoLights,
  })

  add("group", "消块", "点一块，和它连在一起的同图会一起消掉。", {
    line: "连在一起的同图，点一下消掉。",
    win: [4, 4],
    intro: (play) => introGrid(play, 4, 4),
    pace: () => ratio(G.pieces().filter((piece) => piece < 0).length, 16),
    hint: () => {
      const pieces = G.pieces()
      const start = pieces.findIndex((piece, index) => piece >= 0 && groupAt(pieces, index).length >= 2)
      if (start >= 0) mark(document.getElementById("stage-game-play"), [start])
    },
    eject: () => {
      const pieces = G.pieces()
      const start = pieces.findIndex((piece, index) => piece >= 0 && groupAt(pieces, index).length >= 2)
      const tile = G.tiles()[start]
      if (tile) tile.click()
    },
    mount: mountGroup,
    auto: autoGroup,
  })

  add("trio", "三连", "点两块挨着的图对调。横竖连上三块一样的就消掉。", {
    line: "挨着的两块对调，凑成三个一样。",
    win: [4, 4],
    intro: (play) => introGrid(play, 4, 4),
    pace: () => ratio(G.round(), 6),
    hint: () => { const move = trioMove(G.pieces()); if (move) G.flash(move.map((index) => G.tiles()[index])) },
    eject: () => { const move = trioMove(G.pieces()); if (!move) return; G.tiles()[move[0]].click(); G.tiles()[move[1]].click() },
    mount: mountTrio,
    auto: autoTrio,
  })

  add("roll", "转行", "点一行里的任意一块，这一行就往左转一格。三行都转正。", {
    line: "每一行往左转到原来的顺序。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === index).length, 9),
    hint: () => {
      const pieces = G.pieces()
      const row = [0, 1, 2].find((line) => [0, 1, 2].some((col) => pieces[line * 3 + col] !== line * 3 + col))
      if (row != null) mark(document.getElementById("stage-game-play"), [row * 3])
    },
    eject: () => {
      const pieces = G.pieces()
      const row = [0, 1, 2].find((line) => [0, 1, 2].some((col) => pieces[line * 3 + col] !== line * 3 + col))
      const tile = G.tiles()[row * 3]
      if (tile) tile.click()
    },
    mount: mountRoll,
    auto: autoRoll,
  })

  add("mirror", "镜像", "只点最右边这一列。两块对调，直到和左边对上。", {
    line: "右边这一列，对调到和左边对称。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio([2, 5, 8].filter((index) => G.pieces()[index] === index).length, 3),
    hint: () => {
      const at = [2, 5, 8].find((index) => G.pieces()[index] !== index)
      if (at == null) return
      G.flash([G.tiles()[G.pieces().indexOf(at)], G.tiles()[at]])
    },
    eject: () => {
      const at = [2, 5, 8].find((index) => G.pieces()[index] !== index)
      if (at == null) return
      G.tiles()[G.pieces().indexOf(at)].click()
      G.tiles()[at].click()
    },
    mount: mountMirror,
    auto: autoMirror,
  })

  add("seq", "顺点", "不管它们摆在哪，按画面从左上到右下的顺序点。", {
    line: "按图块原来的顺序点。",
    win: [2, 2],
    intro: (play) => introGrid(play, 2, 2),
    pace: () => ratio(G.round(), 4),
    hint: () => mark(document.getElementById("stage-game-play"), [G.pieces().indexOf(G.round())]),
    eject: () => { const tile = G.tiles()[G.pieces().indexOf(G.round())]; if (tile) tile.click() },
    mount: mountSeq,
    auto: autoSeq,
  })

  add("hop", "跳格", "点一块，让它跳过旁边那块，落进空格。把图跳回原来的样子。", {
    line: "跳过旁边的图，落到空格里。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === (index === 8 ? -1 : index)).length, 9),
    hint: () => {
      const step = hopPath(G.pieces())[0]
      if (step != null) mark(document.getElementById("stage-game-play"), [step])
    },
    eject: () => {
      const step = hopPath(G.pieces())[0]
      const tile = G.tiles()[step]
      if (tile) tile.click()
    },
    mount: mountHop,
    auto: autoHop,
  })

  add("odd", "找偏", "九块里有一块放错了图。点出那一块，连找 3 次。", {
    line: "点出放错图的那一块。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.round(), 3),
    hint: () => mark(document.getElementById("stage-game-play"), [G.plan()[G.round()]]),
    eject: () => { const tile = G.tiles()[G.plan()[G.round()]]; if (tile) tile.click() },
    mount: mountOdd,
    auto: autoOdd,
  })

  add("flash", "记格", "先看每块图在哪。盖上之后，按上面的小图点回它的位置。", {
    line: "记住位置，再按小图点回去。",
    beat: 2200,
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.round(), 3),
    hint: () => { if (!G.locked()) mark(document.getElementById("stage-game-play"), [G.pieces().indexOf(G.plan()[G.round()])]) },
    eject: () => {
      if (G.locked()) return
      const tile = G.tiles()[G.pieces().indexOf(G.plan()[G.round()])]
      if (tile) tile.click()
    },
    mount: mountFlash,
    auto: autoFlash,
  })

  add("catch", "接图", "上面是要接的图。一样的那块落下来时，点它。接中 4 次。", {
    line: "落下来的图和上面一样，就点它。",
    beat: 2000,
    win: [3, 3],
    intro: (play) => introGrid(play, 1, 4),
    pace: () => ratio(G.round(), 4),
    hint: (play) => {
      const plan = G.plan()
      if (plan[1] !== plan[0]) return
      const tile = [...play.querySelectorAll(".is-catch .stage-game-tile")].find((node) => !node.classList.contains("is-blank"))
      if (tile) G.flash([tile])
    },
    eject: (play) => {
      const plan = G.plan()
      if (plan[1] !== plan[0]) return
      const tile = [...play.querySelectorAll(".is-catch .stage-game-tile")].find((node) => !node.classList.contains("is-blank"))
      if (tile) tile.click()
    },
    mount: mountCatch,
    auto: autoCatch,
  })

  add("corner", "找角", "四块里有一块不是角上的图。点出它，连找 3 次。", {
    line: "点出不是四个角的那一块。",
    win: [2, 2],
    intro: (play) => introGrid(play, 2, 2),
    pace: () => ratio(G.round(), 3),
    hint: (play) => G.flash([[...play.querySelectorAll(".stage-game-tile")].find((node) => node.dataset.piece === "4")]),
    eject: (play) => {
      const tile = [...play.querySelectorAll(".stage-game-tile")].find((node) => node.dataset.piece === "4")
      if (tile) tile.click()
    },
    mount: mountCorner,
    auto: autoCorner,
  })

  add("layer", "叠层", "点一条，它就排到最上面。四条按原来的上下顺序排好。", {
    line: "把条带到最上面，排回原来的顺序。",
    win: [1, 4],
    intro: (play) => introGrid(play, 1, 4),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === index).length, 4),
    hint: () => {
      const pieces = G.pieces()
      mark(document.getElementById("stage-game-play"), [pieces.indexOf(layerWant(pieces))])
    },
    eject: () => {
      const pieces = G.pieces()
      const tile = G.tiles()[pieces.indexOf(layerWant(pieces))]
      if (tile) tile.click()
    },
    mount: mountLayer,
    auto: autoLayer,
  })

  add("rows", "同行", "只能和同一行里的图对调。三行都排回原来的左右顺序。", {
    line: "同一行里的图对调回去。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === index).length, 9),
    hint: () => {
      const at = G.pieces().findIndex((piece, index) => piece !== index)
      if (at < 0) return
      G.flash([G.tiles()[G.pieces().indexOf(at)], G.tiles()[at]])
    },
    eject: () => {
      const at = G.pieces().findIndex((piece, index) => piece !== index)
      if (at < 0 || Math.floor(G.pieces().indexOf(at) / 3) !== Math.floor(at / 3)) return
      G.tiles()[G.pieces().indexOf(at)].click()
      G.tiles()[at].click()
    },
    mount: mountRows,
    auto: autoRows,
  })

  add("all", "点齐", "看小图，把格子里一样的都点中。两轮。", {
    line: "小图一样的，全部点中。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.round() + Math.min(G.picked(), 3) / 3, 2),
    hint: (play) => {
      const want = String(G.plan()[G.round()])
      G.flash([...play.querySelectorAll(".is-all .stage-game-tile")].filter((node) => node.dataset.piece === want && !node.classList.contains("is-found")))
    },
    eject: (play) => {
      const want = String(G.plan()[G.round()])
      const tile = [...play.querySelectorAll(".is-all .stage-game-tile")].find((node) => node.dataset.piece === want && !node.classList.contains("is-found"))
      if (tile) tile.click()
    },
    mount: mountAll,
    auto: autoAll,
  })

  add("edge", "围圈", "正中间那块不动。点外圈的两块对调，把一圈拼回去。", {
    line: "外圈两块对调，中间留着。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === index).length, 9),
    hint: () => {
      const at = G.pieces().findIndex((piece, index) => piece !== index)
      if (at < 0) return
      G.flash([G.tiles()[G.pieces().indexOf(at)], G.tiles()[at]])
    },
    eject: () => {
      const at = G.pieces().findIndex((piece, index) => piece !== index)
      if (at < 0) return
      G.tiles()[G.pieces().indexOf(at)].click()
      G.tiles()[at].click()
    },
    mount: mountEdge,
    auto: autoEdge,
  })

  add("gaps", "补位", "先点下面的图，再点它该回去的空格。空格补满就过。", {
    line: "选一块图，放回它的空格。",
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(2 - G.plan().length, 2),
    hint: (play) => {
      const hole = G.plan()[0]
      const tray = [...play.querySelectorAll(".stage-game-choices .stage-game-tile")].find((node) => node.dataset.piece === String(hole))
      G.flash([tray, G.tiles()[hole]])
    },
    eject: (play) => {
      const hole = G.plan()[0]
      const tray = [...play.querySelectorAll(".stage-game-choices .stage-game-tile")].find((node) => node.dataset.piece === String(hole))
      if (tray) tray.click()
      const tile = G.tiles()[hole]
      if (tile) tile.click()
    },
    mount: mountGaps,
    auto: autoGaps,
  })

  add("rev", "倒序", "点一条，它会和对称的那条对调。四条从上到下排正。", {
    line: "和对面的那条对调，排回顺序。",
    win: [1, 4],
    intro: (play) => introGrid(play, 1, 4),
    pace: () => ratio(G.pieces().filter((piece, index) => piece === index).length, 4),
    hint: () => {
      const index = G.pieces().findIndex((piece, at) => piece !== at && at < 2)
      mark(document.getElementById("stage-game-play"), [index < 0 ? 0 : index])
    },
    eject: () => {
      const index = G.pieces().findIndex((piece, at) => piece !== at && at < 2)
      const tile = G.tiles()[index < 0 ? 0 : index]
      if (tile) tile.click()
    },
    mount: mountRev,
    auto: autoRev,
  })

  const TRIS_W = 9
  const TRIS_H = 16
  const TRIS_NEED = 4
  const TRIS_FALL = 640
  const TRIS_BASE = [
    [[1, 0], [1, 1], [1, 2], [1, 3]],
    [[0, 0], [0, 1], [1, 0], [1, 1]],
    [[0, 1], [1, 0], [1, 1], [1, 2]],
    [[0, 2], [1, 0], [1, 1], [1, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
    [[0, 1], [0, 2], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ]
  const TRIS_KICKS = [[0, 0], [0, -1], [0, 1], [0, -2], [0, 2], [-1, 0], [1, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]

  function trisSpin(shape, rot) {
    const box = shape === 0 ? 4 : 3
    let cells = TRIS_BASE[shape].map((pair) => pair.slice())
    for (let turn = 0; turn < ((rot % 4) + 4) % 4; turn += 1) {
      cells = cells.map(([y, x]) => [x, box - 1 - y])
    }
    return cells
  }

  function trisCells(shape, rot, row, col) {
    return trisSpin(shape, rot).map(([y, x]) => [row + y, col + x])
  }

  function trisFits(board, cells) {
    return cells.every(([y, x]) => x >= 0 && x < TRIS_W && y < TRIS_H && (y < 0 || !board[y * TRIS_W + x]))
  }

  function trisClear(board) {
    const kept = []
    let cleared = 0
    for (let y = 0; y < TRIS_H; y += 1) {
      const line = board.slice(y * TRIS_W, y * TRIS_W + TRIS_W)
      if (line.every(Boolean)) cleared += 1
      else kept.push(line)
    }
    const next = Array((TRIS_H - kept.length) * TRIS_W).fill(0)
    kept.forEach((line) => next.push(...line))
    return { board: next, cleared }
  }

  function trisSpawn(board) {
    const shape = Math.floor(Math.random() * TRIS_BASE.length)
    const plan = [shape, 0, shape === 0 ? -1 : 0, shape === 0 ? 2 : 3]
    return trisFits(board, trisCells(plan[0], plan[1], plan[2], plan[3])) ? plan : null
  }

  function trisLand(board, shape, rot, row, col) {
    let land = row
    while (trisFits(board, trisCells(shape, rot, land + 1, col))) land += 1
    return land
  }

  function trisKey(event) {
    if (G.key() !== "tris" || G.leaving()) return
    const target = event.target
    const tag = target && target.tagName
    if (tag === "INPUT" || tag === "TEXTAREA") return
    const kind = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "rot", ArrowDown: "down", " ": "drop" }[event.key]
    if (!kind) return
    event.preventDefault()
    const play = document.getElementById("stage-game-play")
    if (play) trisNudge(play, kind, event)
  }

  function bindTrisKeys(play) {
    ;[window, play.ownerDocument && play.ownerDocument.defaultView].filter((view) => view && view.addEventListener).forEach((view) => {
      if (view.__liulangTris) return
      view.__liulangTris = true
      view.addEventListener("keydown", trisKey)
    })
  }

  function mountTris(play) {
    G.sheet()
    bindTrisKeys(play)
    const board = Array(TRIS_W * TRIS_H).fill(0)
    G.setPieces(board)
    G.setRound(0)
    G.setPlan(trisSpawn(board))
    renderTris(play)
    G.later(() => trisTick(play), TRIS_FALL)
  }

  function renderTris(play) {
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    const well = boardOf("is-tris", TRIS_W, TRIS_H)
    well.classList.add("stage-game-well")
    const board = G.pieces()
    const plan = G.plan()
    const active = new Set()
    const ghost = new Set()
    if (plan && plan.length === 4) {
      trisCells(plan[0], plan[1], plan[2], plan[3]).forEach(([y, x]) => {
        if (y >= 0) active.add(y * TRIS_W + x)
      })
      const land = trisLand(board, plan[0], plan[1], plan[2], plan[3])
      trisCells(plan[0], plan[1], land, plan[3]).forEach(([y, x]) => {
        if (y >= 0) ghost.add(y * TRIS_W + x)
      })
    }
    for (let index = 0; index < board.length; index += 1) {
      const y = Math.floor(index / TRIS_W)
      const x = index % TRIS_W
      const tile = document.createElement("div")
      tile.className = "stage-game-tile"
      const showPiece = board[index] || active.has(index) || ghost.has(index)
      if (!showPiece) tile.classList.add("is-blank")
      else {
        tile.dataset.piece = String(index)
        G.paint(tile, y * TRIS_W + x, TRIS_W, TRIS_H)
        if (active.has(index)) tile.classList.add("is-live")
        else if (!board[index] && ghost.has(index)) tile.classList.add("is-ghost")
      }
      well.appendChild(tile)
    }
    const pad = document.createElement("div")
    pad.className = "stage-game-pad is-tris-pad"
    ;[["左", "left"], ["转", "rot"], ["右", "right"], ["落", "drop"]].forEach(([label, kind]) => {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = label
      button.addEventListener("click", (event) => trisNudge(play, kind, event))
      pad.appendChild(button)
    })
    stage.append(well, pad)
    play.replaceChildren(stage)
    G.pace()
  }

  function trisCommit(play, board, cells, beforePieces, beforePlan, beforeRound) {
    const filled = board.slice()
    cells.forEach(([y, x]) => {
      if (y >= 0 && y < TRIS_H && x >= 0 && x < TRIS_W) filled[y * TRIS_W + x] = 1
    })
    const locked = trisClear(filled)
    const round = beforeRound + locked.cleared
    G.setPieces(locked.board)
    G.setRound(round)
    if (round >= TRIS_NEED) {
      G.finish()
      return
    }
    const spawned = trisSpawn(locked.board)
    if (!spawned) {
      const empty = Array(TRIS_W * TRIS_H).fill(0)
      G.setPieces(empty)
      G.setPlan(trisSpawn(empty))
    } else G.setPlan(spawned)
    renderTris(play)
    G.tone(locked.cleared ? "ok" : "tap")
    G.undo(() => {
      G.setPieces(beforePieces)
      G.setPlan(beforePlan)
      G.setRound(beforeRound)
      renderTris(play)
    })
  }

  function trisNudge(play, kind, event) {
    if (!live(event)) return
    const plan = G.plan()
    if (!plan || plan.length < 4) return
    const board = G.pieces()
    const [shape, rot, row, col] = plan
    const beforePieces = board.slice()
    const beforePlan = plan.slice()
    const beforeRound = G.round()
    if (kind === "rot") {
      const next = (rot + 1) % 4
      const kick = TRIS_KICKS.find(([dy, dx]) => trisFits(board, trisCells(shape, next, row + dy, col + dx)))
      if (!kick) {
        G.tone("miss")
        return
      }
      G.setPlan([shape, next, row + kick[0], col + kick[1]])
      renderTris(play)
      G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTris(play) })
      return
    }
    if (kind === "left" || kind === "right") {
      const nextCol = col + (kind === "left" ? -1 : 1)
      if (!trisFits(board, trisCells(shape, rot, row, nextCol))) {
        G.tone("miss")
        return
      }
      G.setPlan([shape, rot, row, nextCol])
      renderTris(play)
      G.undo(() => { G.setPieces(beforePieces); G.setPlan(beforePlan); G.setRound(beforeRound); renderTris(play) })
      return
    }
    if (kind === "drop") {
      const land = trisLand(board, shape, rot, row, col)
      trisCommit(play, board, trisCells(shape, rot, land, col), beforePieces, beforePlan, beforeRound)
      return
    }
    if (trisFits(board, trisCells(shape, rot, row + 1, col))) {
      G.setPlan([shape, rot, row + 1, col])
      renderTris(play)
      return
    }
    trisCommit(play, board, trisCells(shape, rot, row, col), beforePieces, beforePlan, beforeRound)
  }

  function trisTick(play) {
    if (G.leaving() || G.key() !== "tris") return
    trisNudge(play, "down")
    if (G.leaving() || G.key() !== "tris") return
    G.later(() => trisTick(play), TRIS_FALL)
  }

  function trisBest(board, shape, rot, row, col) {
    let best = null
    for (let nextRot = 0; nextRot < 4; nextRot += 1) {
      for (let nextCol = -2; nextCol < TRIS_W; nextCol += 1) {
        if (!trisFits(board, trisCells(shape, nextRot, row, nextCol))) continue
        const land = trisLand(board, shape, nextRot, row, nextCol)
        const cells = trisCells(shape, nextRot, land, nextCol)
        const next = board.slice()
        cells.forEach(([y, x]) => {
          if (y >= 0) next[y * TRIS_W + x] = 1
        })
        const score = trisClear(next).cleared * 100 + land
        if (!best || score > best.score) best = { rot: nextRot, col: nextCol, score }
      }
    }
    if (best) return best
    return { rot, col, score: 0 }
  }

  async function autoTris() {
    if (!G.autoOn() || G.leaving() || G.key() !== "tris") return
    const plan = G.plan()
    if (!plan || plan.length < 4) return
    const board = G.pieces()
    const best = trisBest(board, plan[0], plan[1], plan[2], plan[3])
    const pad = [...document.querySelectorAll("#stage-game-play .stage-game-pad button")]
    let index = 3
    if (plan[1] !== best.rot) {
      const next = (plan[1] + 1) % 4
      const can = TRIS_KICKS.some(([dy, dx]) => trisFits(board, trisCells(plan[0], next, plan[2] + dy, plan[3] + dx)))
      index = can ? 1 : 3
    } else if (plan[3] !== best.col) {
      const dir = plan[3] < best.col ? 1 : -1
      index = trisFits(board, trisCells(plan[0], plan[1], plan[2], plan[3] + dir)) ? (dir > 0 ? 2 : 0) : 3
    }
    const poked = await G.tap(pad[index])
    if (!poked || G.leaving() || G.key() !== "tris") return
    const pause = await G.wait(120)
    if (pause && !G.leaving() && G.round() < TRIS_NEED && G.key() === "tris") autoTris()
  }

  add("tris", "俄罗斯方块", "方块自己往下掉。左右移、旋转，满一行就消掉。消掉四行就过。", {
    line: "图按落点切开，堆满一行就消掉。",
    beat: 1800,
    win: [3, 3],
    intro: (play) => introGrid(play, 3, 3),
    pace: () => ratio(G.round(), TRIS_NEED),
    hint: (play) => {
      const pad = play.querySelector(".stage-game-pad button:last-child")
      if (pad) G.flash([pad])
    },
    eject: (play) => {
      const drop = play.querySelector(".stage-game-pad button:last-child")
      if (drop) drop.click()
    },
    mount: mountTris,
    auto: autoTris,
  })
})()
