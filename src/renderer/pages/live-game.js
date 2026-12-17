const GAME_LEVELS = [
  { key: "find", mode: "找不同", hint: "点出这张图里不对的 3 处。" },
  { key: "puzzle", mode: "拼图", hint: "点两块图，对调回原来的位置。" },
  { key: "match", mode: "对对碰", hint: "翻开两张一样的，把它们消掉。" },
  { key: "spin", mode: "转正", hint: "点一下转 90 度，把四块都转正。" },
  { key: "seek", mode: "找位置", hint: "看小图，在大图里点到它的位置。" },
  { key: "strips", mode: "排条", hint: "点两条，把画面按上下排回去。" },
  { key: "slide", mode: "滑动", hint: "点空格旁边的图，滑成整张。" },
  { key: "count", mode: "报数", hint: "按 1 到 5 的顺序点。" },
  { key: "pick", mode: "认图", hint: "看上面的小图，点下面相同的一块。" },
  { key: "fill", mode: "补块", hint: "空出来的那一块，从下面三张里点对。" },
  { key: "echo", mode: "跟拍", hint: "先看亮起的顺序，再照着点。" },
  { key: "dull", mode: "找灰", hint: "点出发灰的 3 块。" },
  { key: "clear", mode: "对对消", hint: "图都亮着，点两张一样的消掉。" },
  { key: "home", mode: "归位", hint: "从左往右填。黄框停在哪格，就点原来属于那格的图。" },
  { key: "mole", mode: "点圈", hint: "圈停在哪，就点哪，点中 4 次。" },
  { key: "near", mode: "邻换", hint: "只能和上下左右挨着的那块对调，把九块换回原位。" },
  { key: "dial", mode: "九转", hint: "点一下转 90 度，九块都转正才算过。" },
  { key: "pairs", mode: "四对", hint: "八张里有四对。翻开一样的两张，把它们消掉。" },
  { key: "route", mode: "走线", hint: "先看黄框走过的路线，再按同样的顺序点。" },
  { key: "code", mode: "对锁", hint: "下面四块点一下就换图。换成和上面四块一样，连对 3 次。" },
]

const GAME_EXTRA = {}

function gameClearText(again) {
  const count = GAME_LEVELS.length
  const names = { 20: "二十款", 40: "四十款", 41: "四十一款" }
  const label = names[count] || `${count} 款`
  return again ? `${label}都过了。再来一局。` : `${label}都过了。`
}

let gameToken = 0
let gameProduct = null
let gameOn = false
let gameProductId = ""
let gameAuto = false
let gameCleared = false
let gameLeaving = false
let gameCursor = -1
let gamePlayed = []
let gameMaster = null
let gameSource = null
let gameWinVideo = null
const pieceCrops = new Map()
const gamePictureLast = new Map()
let gameOpenToken = 0
let gamePictureUrl = ""
let gameSpots = []
let gamePieces = []
let gamePicked = -1
let gameSheet = ""
let gameSheetFrom = null

function useGameSheet() {
  if (!gameMaster) return ""
  if (gameSheetFrom !== gameMaster || !gameSheet) {
    gameSheetFrom = gameMaster
    gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  }
  return gameSheet
}

function dropGameSheet() {
  gameSheet = ""
  gameSheetFrom = null
}
let gameLock = false
let gameUp = []
let gameRound = 0
let gamePlan = []
let seekAnswer = null
let gameUndos = []
let gameIntro = false
let gameWinClip = true
let glideUntil = 0
let glideStill = null
const gameTimers = []
const introTimers = []
let levelClock = 0

function gameLater(fn, ms) {
  const id = window.setTimeout(() => {
    const at = gameTimers.indexOf(id)
    if (at >= 0) gameTimers.splice(at, 1)
    fn()
  }, ms)
  gameTimers.push(id)
}

function clearGameTimers() {
  gameTimers.splice(0).forEach((id) => window.clearTimeout(id))
}

function clearLevelClock() {
  if (!levelClock) return
  window.clearTimeout(levelClock)
  levelClock = 0
}

function armLevelClock() {
  clearLevelClock()
  const token = gameToken
  const cursor = gameCursor
  levelClock = window.setTimeout(() => {
    levelClock = 0
    if (!gameOn || token !== gameToken || cursor !== gameCursor || gameLeaving) return
    skipGameLevel()
  }, 2 * 60 * 1000)
}

function clearIntro() {
  introTimers.splice(0).forEach((id) => window.clearTimeout(id))
  gameIntro = false
}

function introLater(fn, ms) {
  const id = window.setTimeout(() => {
    const at = introTimers.indexOf(id)
    if (at >= 0) introTimers.splice(at, 1)
    fn()
  }, ms)
  introTimers.push(id)
}

const GAME_TONES = {
  tap: "sfx/mixkit-classic-click-1117.wav",
  miss: "sfx/mixkit-click-error-1110.wav",
  ok: "sfx/mixkit-positive-interface-beep-221.wav",
  clear: "sfx/mixkit-quick-win-video-game-notification-269.wav",
}
const GAME_TONE_GAIN = { tap: 0.34, miss: 0.32, ok: 0.5, clear: 0.64 }
const gameToneNodes = {}

function playGameTone(kind) {
  const src = GAME_TONES[kind]
  if (!src) return
  if (kind === "clear") {
    stopGameTone("ok")
    stopGameTone("miss")
  }
  let audio = gameToneNodes[kind]
  if (!audio) {
    audio = new Audio(src)
    audio.preload = "auto"
    gameToneNodes[kind] = audio
  }
  audio.volume = GAME_TONE_GAIN[kind] || 0.4
  try { audio.currentTime = 0 } catch { /* 还没载入就直接放 */ }
  audio.play().catch(() => {})
}

function stopGameTone(kind) {
  const audio = gameToneNodes[kind]
  if (!audio) return
  audio.pause()
  try { audio.currentTime = 0 } catch { /* 忽略 */ }
}

function stopGameTones() {
  Object.keys(GAME_TONES).forEach(stopGameTone)
}

function bindGameTones() {
  const board = document.querySelector("#stage-game .stage-game-board")
  if (!board || board.dataset.tones === "1") return
  board.dataset.tones = "1"
  board.addEventListener("pointerdown", (event) => {
    if (!event.isTrusted || (event.button != null && event.button !== 0)) return
    const play = document.getElementById("stage-game-play")
    const auto = document.getElementById("stage-game-auto")
    const tools = document.querySelector("#stage-game .stage-game-tools")
    const inPlay = play && play.contains(event.target)
    const onAuto = auto && (event.target === auto || auto.contains(event.target))
    const onTools = tools && tools.contains(event.target)
    if (inPlay || onAuto || onTools) playGameTone("tap")
  }, true)
}

function gameName(product) {
  return (product && (product.name || product.title)) || ""
}

function loadGameImage(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null)
      return
    }
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth ? img : null)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function imageReadable(img) {
  try {
    const canvas = document.createElement("canvas")
    canvas.width = 4
    canvas.height = 4
    canvas.getContext("2d").drawImage(img, 0, 0, 4, 4)
    canvas.toDataURL()
    return true
  } catch {
    return false
  }
}

function materialStill(file) {
  return /\.(png|jpe?g|webp)$/i.test(String(file || ""))
}

function materialPictures(product) {
  const pictures = []
  const seen = new Set()
  const push = (file) => {
    const abs = String(file || "").trim()
    if (!abs || seen.has(abs) || !materialStill(abs)) return
    seen.add(abs)
    pictures.push(abs)
  }
  const materials = product && Array.isArray(product.materialList) ? product.materialList : []
  for (const item of materials) push(item && (item.path || (typeof item === "string" ? item : "")))
  if (!pictures.length) {
    const designs = product && Array.isArray(product.designList) ? product.designList : []
    for (const item of designs) push(item && (item.path || (typeof item === "string" ? item : "")))
  }
  if (pictures.length) return pictures
  const list = product && Array.isArray(product.clipList) ? product.clipList : []
  for (const item of list) push(item && (item.path || (typeof item === "string" ? item : "")))
  const id = product && product.id
  if (id) {
    try {
      const saved = JSON.parse(localStorage.getItem(`live-clips-${id}`) || "[]")
      if (Array.isArray(saved)) saved.forEach(push)
    } catch { /* 打开这款时带上的素材为准 */ }
  }
  return pictures
}

function orderedMaterialPictures(product) {
  const pictures = materialPictures(product)
  if (!pictures.length) return []
  const last = gamePictureLast.get((product && product.id) || "") || ""
  const rest = pictures.filter((file) => file !== last)
  const pool = rest.length ? rest : pictures
  const start = Math.floor(Math.random() * pool.length)
  const order = pool.slice(start).concat(pool.slice(0, start))
  if (rest.length && last && pictures.includes(last)) order.push(last)
  return order
}

function imageBytes(packed) {
  const data = packed && packed.data
  if (typeof data !== "string" || !data) return null
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function loadMaterialFile(file) {
  if (!file || !window.pianxi || !window.pianxi.readLiveImage) return null
  try {
    const packed = await window.pianxi.readLiveImage(file)
    const bytes = imageBytes(packed)
    if (!bytes) return null
    const blob = new Blob([bytes], { type: (packed && packed.mime) || "image/jpeg" })
    const next = URL.createObjectURL(blob)
    const previous = gamePictureUrl
    gamePictureUrl = next
    const img = await loadGameImage(next)
    if (previous) URL.revokeObjectURL(previous)
    if (!img) URL.revokeObjectURL(next)
    return img
  } catch {
    return null
  }
}

let gamePicturePin = ""

async function takeGamePicture(product) {
  const order = orderedMaterialPictures(product)
  const pin = gamePicturePin
  gamePicturePin = ""
  if (pin && materialStill(pin)) {
    const rest = order.filter((file) => file !== pin)
    order.splice(0, order.length, pin, ...rest)
  }
  if (!order.length) return null
  if (window.pianxi && window.pianxi.allowLiveMedia) {
    try { await window.pianxi.allowLiveMedia(order) } catch { /* 打不开的换下一张 */ }
  }
  for (const file of order) {
    const img = await loadMaterialFile(file)
    if (img && imageReadable(img)) return { img, file }
  }
  return null
}

function paintCover(img, width, height) {
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, width)
  canvas.height = Math.max(1, height)
  const ctx = canvas.getContext("2d", { alpha: false })
  const scale = Math.max(width / img.width, height / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh)
  return canvas
}

function gameEls() {
  return {
    play: document.getElementById("stage-game-play"),
    level: document.getElementById("stage-game-level"),
    mode: document.getElementById("stage-game-mode"),
    hint: document.getElementById("stage-game-hint"),
    auto: document.getElementById("stage-game-auto"),
    hud: document.querySelector("#stage-game .stage-game-hud"),
    tools: document.querySelector("#stage-game .stage-game-tools"),
    pace: document.getElementById("stage-game-pace"),
    paceText: document.getElementById("stage-game-pace-text"),
  }
}

function paintGameChrome(product) {
  const els = gameEls()
  const empty = els.play && els.play.classList.contains("is-empty")
  const show = gameOn && !empty
  if (els.hud) els.hud.hidden = !show
  if (els.tools) els.tools.hidden = !show || !gameMaster
  if (!els.auto) return
  els.auto.hidden = !show || !gameMaster
  const icon = gameCleared ? "refresh" : gameAuto ? "pause" : "play"
  const label = gameCleared ? "再来一局" : gameAuto ? "暂停" : "开始"
  els.auto.dataset.icon = icon
  els.auto.setAttribute("aria-label", label)
  els.auto.setAttribute("aria-pressed", gameAuto ? "true" : "false")
  const name = els.auto.querySelector(".stage-game-auto-label")
  if (name) name.textContent = label
  const old = els.auto.querySelector(".icon")
  if (old) old.remove()
  if (typeof mountIcons === "function") mountIcons(els.auto)
  paintGamePace()
}

function paintGameGround() {
  const ground = document.querySelector("#stage-game .stage-game-ground")
  const canvas = document.getElementById("stage-game-ground-pic")
  const source = gameSource || gameMaster
  const stage = document.getElementById("stage")
  if (!ground || !canvas || !source || !stage) return
  ground.hidden = false
  const covered = paintCover(source, stage.clientWidth, stage.clientHeight)
  canvas.width = covered.width
  canvas.height = covered.height
  canvas.getContext("2d", { alpha: false }).drawImage(covered, 0, 0)
}

function hideGameGround() {
  const ground = document.querySelector("#stage-game .stage-game-ground")
  if (ground) ground.hidden = true
}

function freezeGamePicture() {
  const play = document.getElementById("stage-game-play")
  if (play) play.style.pointerEvents = "none"
  const tools = document.querySelector("#stage-game .stage-game-tools")
  if (tools) tools.hidden = true
  const auto = document.getElementById("stage-game-auto")
  if (auto) auto.hidden = true
}

function showGameEmpty(product) {
  const els = gameEls()
  if (!els.play) return
  els.play.classList.add("is-empty")
  els.play.innerHTML = '<div class="stage-game-mark" data-icon="image"></div><p>这款素材里还没有能用的图片。</p>'
  if (typeof mountIcons === "function") mountIcons(els.play)
  if (els.level) els.level.textContent = "小游戏"
  if (els.mode) els.mode.textContent = "看图"
  if (els.hint) els.hint.textContent = "先在编辑里加一张图片，再点一次游戏。"
  if (els.hud) els.hud.hidden = true
  if (els.tools) els.tools.hidden = true
  if (els.auto) els.auto.hidden = true
  gameMaster = null
  gameSource = null
  dropGameSheet()
  hideGameGround()
}

function placeSpots(width, height) {
  const spots = []
  const radius = Math.min(width, height) * 0.085
  let guard = 0
  while (spots.length < 3 && guard < 80) {
    guard += 1
    const x = radius * 1.4 + Math.random() * (width - radius * 2.8)
    const y = height * 0.2 + Math.random() * (height * 0.58)
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.y - y) < radius * 3.1)) continue
    spots.push({ x, y, r: radius, found: false })
  }
  if (spots.length < 3) {
    return [
      { x: width * 0.28, y: height * 0.32, r: radius, found: false },
      { x: width * 0.72, y: height * 0.46, r: radius, found: false },
      { x: width * 0.4, y: height * 0.68, r: radius, found: false },
    ]
  }
  return spots
}

function alterSpot(ctx, spot, kind) {
  const sx = Math.max(0, Math.floor(spot.x - spot.r))
  const sy = Math.max(0, Math.floor(spot.y - spot.r))
  const sw = Math.min(ctx.canvas.width - sx, Math.ceil(spot.r * 2))
  const sh = Math.min(ctx.canvas.height - sy, Math.ceil(spot.r * 2))
  if (sw <= 0 || sh <= 0) return
  const image = ctx.getImageData(sx, sy, sw, sh)
  const data = image.data
  for (let py = 0; py < sh; py += 1) {
    for (let px = 0; px < sw; px += 1) {
      const dx = sx + px - spot.x
      const dy = sy + py - spot.y
      if (dx * dx + dy * dy > spot.r * spot.r) continue
      const i = (py * sw + px) * 4
      const mix = kind === 1 ? 0.62 : kind === 2 ? 0.5 : 0.7
      data[i] = Math.min(255, data[i] * (1 - mix) + 245 * mix)
      data[i + 1] = Math.min(255, data[i + 1] * (1 - mix) + 196 * mix)
      data[i + 2] = Math.min(255, data[i + 2] * (1 - mix) + 8 * mix)
    }
  }
  ctx.putImageData(image, sx, sy)
}

function markSpot(ctx, spot) {
  if (!ctx || spot.found) return
  const shot = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  spot.found = true
  keepUndo(() => {
    spot.found = false
    ctx.putImageData(shot, 0, 0)
    paintGamePace()
  })
  ctx.beginPath()
  ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2)
  ctx.strokeStyle = "#f5c400"
  ctx.lineWidth = Math.max(8, spot.r * 0.14)
  ctx.stroke()
  const left = gameSpots.filter((item) => !item.found).length
  const hint = document.getElementById("stage-game-hint")
  if (hint) hint.textContent = left ? `还剩 ${left} 处。` : "找到了。"
  if (left) playGameTone("ok")
  paintGamePace()
}

function mountFind(play) {
  const canvas = document.createElement("canvas")
  canvas.className = "stage-game-canvas"
  canvas.width = gameMaster.width
  canvas.height = gameMaster.height
  const ctx = canvas.getContext("2d", { alpha: false })
  ctx.drawImage(gameMaster, 0, 0)
  gameSpots = placeSpots(canvas.width, canvas.height)
  gameSpots.forEach((spot, index) => alterSpot(ctx, spot, index))
  canvas.addEventListener("pointerdown", (event) => {
    if (gameLeaving) return
    if (event.isTrusted) pauseGameAuto()
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    const x = (event.clientX - box.left) / box.width * canvas.width
    const y = (event.clientY - box.top) / box.height * canvas.height
    const spot = gameSpots.find((item) => !item.found && Math.hypot(item.x - x, item.y - y) <= item.r * 1.35)
    if (!spot) {
      const mark = document.createElement("i")
      mark.className = "stage-game-miss"
      mark.style.left = `${(x / canvas.width) * 100}%`
      mark.style.top = `${(y / canvas.height) * 100}%`
      play.appendChild(mark)
      gameLater(() => mark.remove(), 360)
      playGameTone("miss")
      return
    }
    markSpot(ctx, spot)
    if (gameSpots.every((item) => item.found)) finishGameLevel()
  })
  play.replaceChildren(canvas)
  paintGamePace()
}

function shuffle(list) {
  const copy = list.slice()
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const hold = copy[i]
    copy[i] = copy[j]
    copy[j] = hold
  }
  return copy
}

function cropUrl(col, row, cols, rows) {
  if (!gameMaster) return ""
  const key = `${gameMaster.width}x${gameMaster.height}:${cols}x${rows}:${col},${row}`
  const hit = pieceCrops.get(key)
  if (hit) return hit
  const canvas = document.createElement("canvas")
  const tw = Math.max(1, Math.floor(gameMaster.width / cols))
  const th = Math.max(1, Math.floor(gameMaster.height / rows))
  canvas.width = tw
  canvas.height = th
  canvas.getContext("2d").drawImage(gameMaster, col * tw, row * th, tw, th, 0, 0, tw, th)
  const url = canvas.toDataURL("image/jpeg", 0.8)
  pieceCrops.set(key, url)
  return url
}

function piecePaint(node, piece, cols, rows) {
  useGameSheet()
  const col = piece % cols
  const row = Math.floor(piece / cols)
  let img = node.firstElementChild
  if (!img || !img.classList.contains("stage-game-piece")) {
    img = document.createElement("img")
    img.className = "stage-game-piece"
    img.alt = ""
    img.draggable = false
    node.prepend(img)
  }
  if (img.getAttribute("src") !== gameSheet) img.src = gameSheet
  img.style.setProperty("--col", String(col))
  img.style.setProperty("--row", String(row))
  img.style.setProperty("--cols", String(cols))
  img.style.setProperty("--rows", String(rows))
  node.style.backgroundImage = "none"
}

function pieceRects(root) {
  const map = new Map()
  if (!root) return map
  root.querySelectorAll(".stage-game-tile[data-piece]").forEach((tile) => {
    if (tile.classList.contains("is-blank")) return
    const piece = tile.dataset.piece
    if (piece == null || piece === "" || Number(piece) < 0) return
    map.set(piece, tile.getBoundingClientRect())
  })
  return map
}

function glidePieceTiles(root, before) {
  if (!root || !before || !before.size || gameMotionOff()) return false
  const movers = []
  root.querySelectorAll(".stage-game-tile[data-piece]").forEach((tile) => {
    if (tile.classList.contains("is-blank")) return
    const old = before.get(tile.dataset.piece)
    if (!old) return
    const now = tile.getBoundingClientRect()
    const dx = old.left - now.left
    const dy = old.top - now.top
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
    tile.style.transition = "none"
    tile.style.transform = `translate(${dx}px, ${dy}px)`
    movers.push(tile)
  })
  if (!movers.length) return false
  void movers[0].offsetWidth
  movers.forEach((tile) => {
    tile.style.transition = ""
    tile.classList.add("is-swap")
    tile.style.transform = "translate(0px, 0px)"
  })
  glideUntil = Date.now() + 320
  window.setTimeout(() => {
    movers.forEach((tile) => {
      if (!tile.isConnected) return
      tile.classList.remove("is-swap")
      tile.style.transform = ""
      tile.style.transition = ""
    })
  }, 360)
  return true
}

function mountSwap(play, count, className, cols, rows) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = Array.from({ length: count }, (_, index) => index)
  for (let n = 0; n < count * 2; n += 1) {
    const a = Math.floor(Math.random() * count)
    let b = Math.floor(Math.random() * count)
    if (a === b) b = (a + 1) % count
    const hold = gamePieces[a]
    gamePieces[a] = gamePieces[b]
    gamePieces[b] = hold
  }
  if (gamePieces.every((piece, index) => piece === index)) {
    const hold = gamePieces[0]
    gamePieces[0] = gamePieces[1]
    gamePieces[1] = hold
  }
  gamePicked = -1
  const paint = () => renderSwap(play, className, cols, rows, paint)
  paint()
}

function renderSwap(play, className, cols, rows, paint) {
  const before = pieceRects(play)
  const grid = document.createElement("div")
  grid.className = `stage-game-grid ${className}`
  gamePieces.forEach((piece, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    button.dataset.piece = String(piece)
    if (index === gamePicked) button.classList.add("is-picked")
    piecePaint(button, piece, cols, rows)
    button.addEventListener("click", (event) => {
      if (gameLeaving) return
      if (event.isTrusted) pauseGameAuto()
      const before = gamePieces.slice()
      const pickedBefore = gamePicked
      if (gamePicked < 0) {
        gamePicked = index
        paint()
        keepUndo(() => {
          gamePieces = before
          gamePicked = pickedBefore
          paint()
        })
        return
      }
      if (gamePicked === index) {
        gamePicked = -1
        paint()
        keepUndo(() => {
          gamePieces = before
          gamePicked = pickedBefore
          paint()
        })
        return
      }
      const from = gamePicked
      const hold = gamePieces[from]
      gamePieces[from] = gamePieces[index]
      gamePieces[index] = hold
      gamePicked = -1
      paint()
      keepUndo(() => {
        gamePieces = before
        gamePicked = -1
        paint()
      })
      if (gamePieces.every((item, at) => item === at)) {
        glideStill = () => gamePieces.every((item, at) => item === at)
        finishGameLevel()
      } else if (gamePieces[from] === from || gamePieces[index] === index) playGameTone("ok")
      else playGameTone("miss")
    })
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  glidePieceTiles(grid, before)
  paintGamePace()
}

function cropPairs(source) {
  const urls = []
  const tw = Math.floor(source.width / 3)
  const th = Math.floor(source.height / 2)
  for (let index = 0; index < 6; index += 1) {
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, tw)
    canvas.height = Math.max(1, th)
    canvas.getContext("2d").drawImage(
      source,
      (index % 3) * tw,
      Math.floor(index / 3) * th,
      tw,
      th,
      0,
      0,
      canvas.width,
      canvas.height
    )
    urls.push(canvas.toDataURL("image/jpeg", 0.8))
  }
  return urls
}

function mountMatch(play) {
  const veil = gameMaster.toDataURL("image/jpeg", 0.72)
  const deck = []
  cropPairs(gameMaster).forEach((url, pair) => {
    deck.push({ pair, url }, { pair, url })
  })
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const hold = deck[i]
    deck[i] = deck[j]
    deck[j] = hold
  }
  gameUp = []
  gameLock = false
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-match"
  deck.forEach((card) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-card"
    button.dataset.pair = String(card.pair)
    const back = document.createElement("span")
    back.className = "face back"
    back.style.backgroundImage = `url("${veil}")`
    const front = document.createElement("span")
    front.className = "face front"
    front.style.backgroundImage = `url("${card.url}")`
    button.append(back, front)
    button.addEventListener("click", (event) => flipGameCard(button, event))
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  paintGamePace()
}

function flipGameCard(button, event) {
  if (gameLock || gameLeaving || button.classList.contains("is-up") || button.classList.contains("is-gone")) return
  if (event && event.isTrusted) pauseGameAuto()
  button.classList.add("is-up")
  gameUp.push(button)
  if (gameUp.length < 2) return
  const [a, b] = gameUp
  gameUp = []
  gameLock = true
  const snapPair = () => {
    a.classList.remove("is-up", "is-gone")
    b.classList.remove("is-up", "is-gone")
    gameLock = false
    gameUp = []
    paintGamePace()
  }
  keepUndo(snapPair)
  if (a.dataset.pair === b.dataset.pair) {
    gameLater(() => {
      if (!a.classList.contains("is-up") || !b.classList.contains("is-up")) return
      a.classList.add("is-gone")
      b.classList.add("is-gone")
      gameLock = false
      paintGamePace()
      const play = document.getElementById("stage-game-play")
      if (play && !play.querySelector(".stage-game-card:not(.is-gone)")) finishGameLevel()
      else playGameTone("ok")
    }, 280)
  } else {
    playGameTone("miss")
    gameLater(() => {
      if (gameLeaving) return
      a.classList.remove("is-up")
      b.classList.remove("is-up")
      gameLock = false
    }, 680)
  }
}

function mountSpin(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = [0, 1, 2, 3].map(() => 1 + Math.floor(Math.random() * 3))
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-spin"
  gamePieces.forEach((_, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    const face = document.createElement("span")
    face.className = "stage-game-face"
    piecePaint(face, index, 2, 2)
    button.appendChild(face)
    button.addEventListener("click", (event) => {
      if (gameLeaving) return
      if (event.isTrusted) pauseGameAuto()
      const before = gamePieces[index]
      gamePieces[index] = (before + 1) % 4
      paintSpin()
      keepUndo(() => {
        gamePieces[index] = before
        paintSpin()
      })
      if (gamePieces.every((item) => item === 0)) finishGameLevel()
      else if (gamePieces[index] === 0) playGameTone("ok")
    })
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  paintSpin()
}

function paintSpin() {
  const faces = document.querySelectorAll("#stage-game-play .stage-game-face")
  gamePieces.forEach((turn, index) => {
    if (faces[index]) faces[index].style.transform = `rotate(${turn * 90}deg)`
  })
  paintGamePace()
}

function cellPoint(node, cell, cols, rows) {
  if (!node) return null
  const box = node.getBoundingClientRect()
  if (!box.width || !box.height) return null
  const col = cell % cols
  const row = Math.floor(cell / cols)
  return toBoard(
    box.left + ((col + 0.5) / cols) * box.width,
    box.top + ((row + 0.5) / rows) * box.height
  )
}

function mountSeek(play) {
  const canvas = document.createElement("canvas")
  canvas.className = "stage-game-canvas"
  canvas.width = gameMaster.width
  canvas.height = gameMaster.height
  canvas.getContext("2d", { alpha: false }).drawImage(gameMaster, 0, 0)
  const chip = document.createElement("div")
  chip.className = "stage-game-chip"
  gamePlan = shuffle([0, 1, 2, 3]).slice(0, 3)
  gameRound = 0
  const stage = document.createElement("div")
  stage.className = "stage-game-stage"
  stage.append(canvas, chip)
  play.replaceChildren(stage)
  const show = () => {
    const cell = gamePlan[gameRound]
    chip.style.backgroundImage = `url("${cropUrl(cell % 2, Math.floor(cell / 2), 2, 2)}")`
  }
  seekAnswer = (cell) => {
    if (cell !== gamePlan[gameRound]) return false
    const before = gameRound
    gameRound += 1
    keepUndo(() => {
      gameRound = before
      show()
      paintGamePace()
    })
    if (gameRound >= gamePlan.length) finishGameLevel()
    else {
      show()
      playGameTone("ok")
      paintGamePace()
    }
    return true
  }
  show()
  paintGamePace()
  canvas.addEventListener("pointerdown", (event) => {
    if (gameLeaving) return
    if (event.isTrusted) pauseGameAuto()
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    const x = (event.clientX - box.left) / box.width
    const y = (event.clientY - box.top) / box.height
    const cell = (y < 0.5 ? 0 : 1) * 2 + (x < 0.5 ? 0 : 1)
    if (!seekAnswer(cell)) {
      const point = toBoard(event.clientX, event.clientY)
      showFindMiss(point)
    }
  })
}

function slideNeighbors(blank) {
  const row = Math.floor(blank / 3)
  const col = blank % 3
  const list = []
  if (col > 0) list.push(blank - 1)
  if (col < 2) list.push(blank + 1)
  if (row > 0) list.push(blank - 3)
  if (row < 2) list.push(blank + 3)
  return list
}

function slideTile(index) {
  const blank = gamePieces.indexOf(-1)
  if (!slideNeighbors(blank).includes(index)) return false
  gamePieces[blank] = gamePieces[index]
  gamePieces[index] = -1
  return true
}

function slideSolved() {
  return gamePieces.every((piece, index) => piece === (index === 8 ? -1 : index))
}

function mountSlide(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = [0, 1, 2, 3, 4, 5, 6, 7, -1]
  gamePlan = []
  let last = -1
  for (let n = 0; n < 7; n += 1) {
    const blank = gamePieces.indexOf(-1)
    let options = slideNeighbors(blank).filter((index) => index !== last)
    if (!options.length) options = slideNeighbors(blank)
    const pick = options[Math.floor(Math.random() * options.length)]
    const undo = blank
    slideTile(pick)
    gamePlan.unshift(undo)
    last = undo
  }
  renderSlide(play)
}

function renderSlide(play) {
  const before = pieceRects(play)
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-slide"
  gamePieces.forEach((piece, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    if (piece < 0) {
      button.classList.add("is-blank")
    } else {
      button.dataset.piece = String(piece)
      piecePaint(button, piece, 3, 3)
      button.addEventListener("click", (event) => {
        if (gameLeaving) return
        if (event.isTrusted) pauseGameAuto()
        const moving = piece
        const before = gamePieces.slice()
        if (!slideTile(index)) {
          playGameTone("miss")
          return
        }
        keepUndo(() => {
          gamePieces = before
          renderSlide(play)
        })
        renderSlide(play)
        if (slideSolved()) {
          glideStill = slideSolved
          finishGameLevel()
        } else if (gamePieces.indexOf(moving) === moving) playGameTone("ok")
      })
    }
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  glidePieceTiles(grid, before)
  paintGamePace()
}

function mountCount(play) {
  const spots = [
    [0.3, 0.3],
    [0.7, 0.34],
    [0.42, 0.48],
    [0.68, 0.6],
    [0.38, 0.74],
  ]
  gameRound = 0
  const layer = document.createElement("div")
  layer.className = "stage-game-nums"
  const canvas = document.createElement("canvas")
  canvas.className = "stage-game-canvas"
  canvas.width = gameMaster.width
  canvas.height = gameMaster.height
  canvas.getContext("2d", { alpha: false }).drawImage(gameMaster, 0, 0)
  const stage = document.createElement("div")
  stage.className = "stage-game-stage"
  shuffle(spots).forEach((spot, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-num"
    button.dataset.n = String(index + 1)
    button.textContent = String(index + 1)
    button.style.left = `${spot[0] * 100}%`
    button.style.top = `${spot[1] * 100}%`
    button.addEventListener("click", (event) => {
      if (gameLeaving || button.disabled) return
      if (event.isTrusted) pauseGameAuto()
      if (Number(button.dataset.n) !== gameRound + 1) {
        button.classList.add("is-picked")
        gameLater(() => button.classList.remove("is-picked"), 280)
        playGameTone("miss")
        return
      }
      const before = gameRound
      button.disabled = true
      button.classList.add("is-done")
      gameRound += 1
      keepUndo(() => {
        gameRound = before
        button.disabled = false
        button.classList.remove("is-done")
        paintGamePace()
      })
      paintGamePace()
      if (gameRound >= 5) finishGameLevel()
      else playGameTone("ok")
    })
    layer.appendChild(button)
  })
  stage.append(canvas, layer)
  play.replaceChildren(stage)
  paintGamePace()
}

function mountChoices(play, answers, count) {
  gamePlan = answers
  gameRound = 0
  const paint = () => {
    const answer = gamePlan[gameRound]
    const stage = document.createElement("div")
    stage.className = "stage-game-stage"
    if (count === 4) {
      const prompt = document.createElement("div")
      prompt.className = "stage-game-prompt"
      prompt.style.backgroundImage = `url("${cropUrl(answer % 2, Math.floor(answer / 2), 2, 2)}")`
      stage.appendChild(prompt)
    } else {
      const frame = document.createElement("div")
      frame.className = "stage-game-frame"
      frame.style.backgroundImage = `url("${gameSheet}")`
      const hole = document.createElement("div")
      hole.className = "stage-game-hole"
      hole.style.left = answer % 2 ? "50%" : "0"
      hole.style.top = answer > 1 ? "50%" : "0"
      frame.appendChild(hole)
      stage.appendChild(frame)
    }
    const bar = document.createElement("div")
    bar.className = count === 4 ? "stage-game-choices" : "stage-game-choices is-three"
    const cells = count === 4 ? [0, 1, 2, 3] : shuffle([0, 1, 2, 3].filter((cell) => cell !== answer)).slice(0, 2).concat(answer)
    shuffle(cells).forEach((cell) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "stage-game-tile"
      button.dataset.cell = String(cell)
      piecePaint(button, cell, 2, 2)
      button.addEventListener("click", (event) => {
        if (gameLeaving) return
        if (event.isTrusted) pauseGameAuto()
        if (cell !== gamePlan[gameRound]) {
          button.classList.add("is-picked")
          gameLater(() => button.classList.remove("is-picked"), 280)
          playGameTone("miss")
          return
        }
        const before = gameRound
        gameRound += 1
        keepUndo(() => {
          gameRound = before
          paint()
        })
        if (gameRound >= gamePlan.length) finishGameLevel()
        else {
          playGameTone("ok")
          paint()
        }
      })
      bar.appendChild(button)
    })
    stage.appendChild(bar)
    play.replaceChildren(stage)
    paintGamePace()
  }
  paint()
}

function mountPick(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  mountChoices(play, shuffle([0, 1, 2, 3]).slice(0, 3), 4)
}

function mountFill(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  mountChoices(play, shuffle([0, 1, 2, 3]).slice(0, 3), 3)
}

function mountEcho(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-echo"
  for (let index = 0; index < 4; index += 1) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    piecePaint(button, index, 2, 2)
    button.addEventListener("click", (event) => {
      if (gameLeaving || gameLock) return
      if (event.isTrusted) pauseGameAuto()
      if (index !== gamePlan[gameRound]) {
        button.classList.add("is-picked")
        gameLater(() => button.classList.remove("is-picked"), 280)
        playGameTone("miss")
        return
      }
      const before = gameRound
      const plan = gamePlan.slice()
      gameRound += 1
      keepUndo(() => {
        gamePlan = plan
        gameRound = before
        gameLock = false
        paintGamePace()
      })
      paintGamePace()
      if (gameRound < gamePlan.length) return
      if (gamePlan.length >= 4) finishGameLevel()
      else {
        playGameTone("ok")
        startEchoRound(4)
      }
    })
    grid.appendChild(button)
  }
  play.replaceChildren(grid)
  startEchoRound(3)
}

function startEchoRound(length) {
  gameUndos = []
  gamePlan = Array.from({ length }, () => Math.floor(Math.random() * 4))
  gameRound = 0
  gameLock = true
  const hint = document.getElementById("stage-game-hint")
  if (hint) hint.textContent = "先看，再按同样的顺序点。"
  let step = 0
  const flash = () => {
    if (gameLeaving) return
    const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
    tiles.forEach((tile) => tile.classList.remove("is-hot"))
    if (step >= gamePlan.length) {
      gameLock = false
      if (hint) hint.textContent = "按刚才的顺序点。"
      return
    }
    if (tiles[gamePlan[step]]) tiles[gamePlan[step]].classList.add("is-hot")
    step += 1
    gameLater(flash, 460)
  }
  gameLater(flash, 320)
}

function mountDull(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  const dull = new Set(shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3))
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-dull"
  for (let index = 0; index < 9; index += 1) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    piecePaint(button, index, 3, 3)
    if (dull.has(index)) button.classList.add("is-dull")
    button.dataset.dull = dull.has(index) ? "1" : "0"
    button.addEventListener("click", (event) => {
      if (gameLeaving || button.classList.contains("is-found")) return
      if (event.isTrusted) pauseGameAuto()
      if (button.dataset.dull !== "1") {
        button.classList.add("is-picked")
        gameLater(() => button.classList.remove("is-picked"), 280)
        playGameTone("miss")
        return
      }
      button.classList.add("is-found")
      keepUndo(() => {
        button.classList.remove("is-found")
        paintGamePace()
      })
      paintGamePace()
      if ([...grid.querySelectorAll(".is-dull")].every((node) => node.classList.contains("is-found"))) finishGameLevel()
      else playGameTone("ok")
    })
    grid.appendChild(button)
  }
  play.replaceChildren(grid)
  paintGamePace()
}

function mountClear(play) {
  const urls = [0, 1, 2].map((pair) => cropUrl(pair % 2, pair > 1 ? 1 : 0, 2, 2))
  const deck = shuffle(urls.flatMap((url, pair) => [{ pair, url }, { pair, url }]))
  let pickedCard = null
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-clear"
  deck.forEach((card) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile is-face"
    button.dataset.pair = String(card.pair)
    button.style.backgroundImage = `url("${card.url}")`
    button.style.backgroundRepeat = "no-repeat"
    button.style.backgroundPosition = "center"
    button.style.backgroundSize = "cover"
    button.addEventListener("click", (event) => {
      if (gameLeaving || button.classList.contains("is-gone") || button.classList.contains("is-picked")) return
      if (event.isTrusted) pauseGameAuto()
      if (!pickedCard) {
        pickedCard = button
        button.classList.add("is-picked")
        const card = button
        keepUndo(() => {
          if (pickedCard === card) pickedCard = null
          card.classList.remove("is-picked")
        })
        return
      }
      const prev = pickedCard
      pickedCard = null
      prev.classList.remove("is-picked")
      if (prev.dataset.pair !== button.dataset.pair) {
        playGameTone("miss")
        return
      }
      prev.classList.add("is-gone")
      button.classList.add("is-gone")
      keepUndo(() => {
        prev.classList.remove("is-gone")
        button.classList.remove("is-gone")
        paintGamePace()
      })
      paintGamePace()
      if (![...grid.querySelectorAll(".stage-game-tile")].some((node) => !node.classList.contains("is-gone"))) finishGameLevel()
      else playGameTone("ok")
    })
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  paintGamePace()
}

function mountHome(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = shuffle([0, 1, 2, 3])
  gameRound = 0
  renderHome(play)
}

function renderHome(play) {
  const board = document.createElement("div")
  board.className = "stage-game-slots"
  const slots = document.createElement("div")
  slots.className = "stage-game-slotrow"
  for (let index = 0; index < 4; index += 1) {
    const slot = document.createElement("div")
    slot.className = "stage-game-slot"
    if (index === gameRound) slot.classList.add("is-live")
    if (index < gameRound) piecePaint(slot, index, 4, 1)
    slots.appendChild(slot)
  }
  const row = document.createElement("div")
  row.className = "stage-game-piecerow"
  gamePieces.forEach((piece) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    button.dataset.piece = String(piece)
    if (piece < 0) {
      button.classList.add("is-blank")
      button.disabled = true
    } else {
      piecePaint(button, piece, 4, 1)
      button.addEventListener("click", (event) => {
        if (gameLeaving) return
        if (event.isTrusted) pauseGameAuto()
        if (piece !== gameRound) {
          button.classList.add("is-picked")
          gameLater(() => button.classList.remove("is-picked"), 280)
          playGameTone("miss")
          return
        }
        const beforePieces = gamePieces.slice()
        const beforeRound = gameRound
        const at = gamePieces.indexOf(piece)
        gamePieces[at] = -1
        gameRound += 1
        keepUndo(() => {
          gamePieces = beforePieces
          gameRound = beforeRound
          renderHome(play)
        })
        if (gameRound >= 4) finishGameLevel()
        else {
          playGameTone("ok")
          renderHome(play)
        }
      })
    }
    row.appendChild(button)
  })
  board.append(slots, row)
  play.replaceChildren(board)
  paintGamePace()
}

function placeMole(ring) {
  const spot = gameSpots[Math.floor(Math.random() * gameSpots.length)]
  ring.style.left = `${spot.x * 100}%`
  ring.style.top = `${spot.y * 100}%`
}

function armMole(ring) {
  if (gameLeaving || gameRound >= 4 || gameAuto) return
  gameLater(() => {
    if (gameAuto || gameLeaving || gameRound >= 4) return
    placeMole(ring)
    armMole(ring)
  }, 1100)
}

function mountMole(play) {
  gameRound = 0
  gameSpots = [
    { x: 0.3, y: 0.28 },
    { x: 0.7, y: 0.32 },
    { x: 0.48, y: 0.46 },
    { x: 0.26, y: 0.58 },
    { x: 0.72, y: 0.64 },
    { x: 0.46, y: 0.76 },
  ]
  const canvas = document.createElement("canvas")
  canvas.className = "stage-game-canvas"
  canvas.width = gameMaster.width
  canvas.height = gameMaster.height
  canvas.getContext("2d", { alpha: false }).drawImage(gameMaster, 0, 0)
  const ring = document.createElement("button")
  ring.type = "button"
  ring.className = "stage-game-ring"
  const stage = document.createElement("div")
  stage.className = "stage-game-stage"
  stage.append(canvas, ring)
  play.replaceChildren(stage)
  const score = (event) => {
    if (gameLeaving || gameRound >= 4) return
    if (event && event.isTrusted) pauseGameAuto()
    const before = gameRound
    const left = ring.style.left
    const top = ring.style.top
    gameRound += 1
    keepUndo(() => {
      gameRound = before
      ring.style.left = left
      ring.style.top = top
      const back = document.getElementById("stage-game-hint")
      if (back) back.textContent = before ? `点中 ${before} / 4。` : "圈停在哪，就点哪，点中 4 次。"
      paintGamePace()
    })
    const hint = document.getElementById("stage-game-hint")
    if (hint) hint.textContent = `点中 ${gameRound} / 4。`
    paintGamePace()
    if (gameRound >= 4) {
      finishGameLevel()
      return
    }
    playGameTone("ok")
    if (gameAuto) placeMole(ring)
  }
  ring.addEventListener("click", score)
  canvas.addEventListener("pointerdown", (event) => {
    if (gameLeaving) return
    if (event.isTrusted) pauseGameAuto()
    const box = ring.getBoundingClientRect()
    const near = Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)) <= box.width * 0.62
    if (!near) {
      showFindMiss(toBoard(event.clientX, event.clientY))
      return
    }
    score(event)
  })
  placeMole(ring)
  armMole(ring)
}

const handWaits = new Set()
let handTap = 0
let handFrame = 0
let autoSlips = 2
let matchTurns = 0
let seenCards = new Map()

function gameMotionOff() {
  return typeof motionReduced === "function" && motionReduced()
}

function sleepGame(ms) {
  return new Promise((resolve) => {
    const item = {
      resolve,
      id: window.setTimeout(() => {
        handWaits.delete(item)
        resolve(gameAuto && !gameLeaving)
      }, ms),
    }
    handWaits.add(item)
  })
}

function cancelHandMotion() {
  handTap += 1
  if (handFrame) window.cancelAnimationFrame(handFrame)
  handFrame = 0
  handWaits.forEach((item) => {
    window.clearTimeout(item.id)
    item.resolve(false)
  })
  handWaits.clear()
  const hand = document.querySelector("#stage-game .stage-game-hand")
  if (hand) hand.classList.remove("is-on", "is-tap")
  document.querySelectorAll("#stage-game .is-pressed").forEach((node) => node.classList.remove("is-pressed"))
}

const HAND_TIP = { x: 51, y: 12 }
const HAND_MARK = `<svg viewBox="0 0 140 180" aria-hidden="true">
  <g fill="#f6c7a8" stroke="#c48a68" stroke-width="2.5" stroke-linejoin="round">
    <rect x="96" y="84" width="16" height="42" rx="8"/>
    <rect x="78" y="74" width="18" height="52" rx="9"/>
    <rect x="60" y="68" width="18" height="58" rx="9"/>
    <ellipse cx="78" cy="136" rx="44" ry="36"/>
    <rect x="16" y="112" width="20" height="42" rx="10" transform="rotate(-36 26 133)"/>
    <rect x="40" y="6" width="22" height="112" rx="11"/>
  </g>
  <rect x="45" y="14" width="12" height="16" rx="6" fill="#fff6ee"/>
</svg>`

function gameBoard() {
  return document.querySelector("#stage-game .stage-game-board")
}

function toBoard(screenX, screenY) {
  const board = gameBoard()
  if (!board) return null
  const host = board.getBoundingClientRect()
  const scaleX = host.width / (board.offsetWidth || host.width || 1)
  const scaleY = host.height / (board.offsetHeight || host.height || 1)
  return {
    x: (screenX - host.left) / (scaleX || 1),
    y: (screenY - host.top) / (scaleY || 1),
  }
}

function ensureGameHand() {
  const board = gameBoard()
  if (!board) return null
  let hand = board.querySelector(".stage-game-hand")
  if (hand) return hand
  hand = document.createElement("div")
  hand.className = "stage-game-hand"
  hand.innerHTML = HAND_MARK
  board.appendChild(hand)
  return hand
}

function pointOf(node) {
  if (!node) return null
  const box = node.getBoundingClientRect()
  if (!box.width || !box.height) return null
  return toBoard(box.left + box.width * 0.5, box.top + box.height * 0.5)
}

function pointOfSpot(canvas, spot) {
  if (!canvas) return null
  const box = canvas.getBoundingClientRect()
  if (!box.width || !box.height || !canvas.width || !canvas.height) return null
  return toBoard(
    box.left + (spot.x / canvas.width) * box.width,
    box.top + (spot.y / canvas.height) * box.height
  )
}

function markTap(point) {
  const board = gameBoard()
  if (!board || !point) return
  const mark = document.createElement("i")
  mark.className = "stage-game-tap"
  mark.style.left = `${point.x}px`
  mark.style.top = `${point.y}px`
  board.appendChild(mark)
  window.setTimeout(() => mark.remove(), 360)
}

function pressNode(node) {
  if (!node) return
  node.classList.add("is-pressed")
  window.setTimeout(() => node.classList.remove("is-pressed"), 280)
}

function aimNear(point, spread) {
  if (!point) return point
  const angle = Math.random() * Math.PI * 2
  const dist = spread * (0.45 + Math.random() * 0.55)
  return keepInside({
    x: point.x + Math.cos(angle) * dist,
    y: point.y + Math.sin(angle) * dist,
  })
}

function keepInside(point) {
  const board = gameBoard()
  if (!board || !point) return point
  const pad = 56
  return {
    x: Math.min(Math.max(pad, point.x), Math.max(pad, board.offsetWidth - pad)),
    y: Math.min(Math.max(pad, point.y), Math.max(pad, board.offsetHeight - pad)),
  }
}

function loosePoint(node) {
  const point = pointOf(node)
  if (!point || !node) return point
  const box = node.getBoundingClientRect()
  const board = gameBoard()
  const host = board ? board.getBoundingClientRect() : null
  const scale = host && board.offsetWidth ? host.width / board.offsetWidth : 1
  const reach = Math.min(box.width, box.height) / (scale || 1) * 0.18
  return aimNear(point, reach)
}

function placeHand(hand, point) {
  hand.style.left = `${Math.round(point.x - HAND_TIP.x)}px`
  hand.style.top = `${Math.round(point.y - HAND_TIP.y)}px`
}

function handEase(t) {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

function handCurve(from, to) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy) || 1
  const nx = -dy / dist
  const ny = dx / dist
  const sign = Math.random() < 0.5 ? -1 : 1
  const bow = Math.min(dist * 0.28, 96) * (0.42 + Math.random() * 0.58) * sign
  const along = 0.32 + Math.random() * 0.28
  return {
    c1: {
      x: from.x + dx * along + nx * bow,
      y: from.y + dy * along + ny * bow,
    },
    c2: {
      x: from.x + dx * (0.7 + Math.random() * 0.14) + nx * bow * 0.28,
      y: from.y + dy * (0.7 + Math.random() * 0.14) + ny * bow * 0.28,
    },
  }
}

function handPoint(from, curve, to, t) {
  const u = 1 - t
  return keepInside({
    x: u * u * u * from.x + 3 * u * u * t * curve.c1.x + 3 * u * t * t * curve.c2.x + t * t * t * to.x,
    y: u * u * u * from.y + 3 * u * u * t * curve.c1.y + 3 * u * t * t * curve.c2.y + t * t * t * to.y,
  })
}

function glideHand(hand, point, token) {
  const from = {
    x: (parseFloat(hand.style.left) || 0) + HAND_TIP.x,
    y: (parseFloat(hand.style.top) || 0) + HAND_TIP.y,
  }
  const dist = Math.hypot(point.x - from.x, point.y - from.y)
  if (dist < 8) {
    placeHand(hand, point)
    return Promise.resolve(true)
  }
  const curve = handCurve(from, point)
  const duration = Math.min(560, Math.max(280, 200 + dist * 0.38))
  const started = performance.now()
  hand.style.transition = "none"
  return new Promise((resolve) => {
    const step = (now) => {
      if (token !== handTap || !gameAuto || gameLeaving) {
        handFrame = 0
        resolve(false)
        return
      }
      const t = Math.min(1, (now - started) / duration)
      placeHand(hand, handPoint(from, curve, point, handEase(t)))
      if (t < 1) handFrame = window.requestAnimationFrame(step)
      else {
        handFrame = 0
        placeHand(hand, point)
        hand.style.transition = ""
        resolve(true)
      }
    }
    handFrame = window.requestAnimationFrame(step)
  })
}

async function playHand(point, node, shouldTap = true) {
  if (!point) return gameAuto && !gameLeaving
  if (gameMotionOff()) {
    if (shouldTap) {
      pressNode(node)
      playGameTone("tap")
    }
    return gameAuto && !gameLeaving
  }
  const hand = ensureGameHand()
  if (!hand) return gameAuto && !gameLeaving
  const tap = ++handTap
  if (handFrame) window.cancelAnimationFrame(handFrame)
  handFrame = 0
  const placed = hand.classList.contains("is-ready")
  hand.classList.remove("is-tap")
  hand.classList.add("is-on")
  let moved = false
  if (!placed) {
    placeHand(hand, point)
    void hand.offsetWidth
    hand.classList.add("is-ready")
    moved = await sleepGame(80)
  } else {
    moved = await glideHand(hand, point, tap)
  }
  if (!moved || tap !== handTap) return false
  if (!shouldTap) return true
  playGameTone("tap")
  hand.classList.add("is-tap")
  markTap(point)
  pressNode(node)
  const down = await sleepGame(180)
  if (!down || tap !== handTap) return false
  sleepGame(200).then(() => {
    if (tap === handTap) hand.classList.remove("is-tap")
  })
  return true
}

function currentGameKey() {
  return (GAME_LEVELS[gameCursor] || {}).key || ""
}

function keepUndo(fn) {
  gameUndos.push(fn)
  if (gameUndos.length > 24) gameUndos.shift()
}

function paintGamePace() {
  const els = gameEls()
  if (!els.pace) return
  const ratio = Math.max(0, Math.min(1, gamePaceRatio()))
  const pct = Math.round(ratio * 100)
  els.pace.style.width = `${pct}%`
  if (els.paceText) els.paceText.textContent = `当前进度 ${pct}%`
}

function gamePaceRatio() {
  const key = currentGameKey()
  if (GAME_EXTRA[key] && GAME_EXTRA[key].pace) return GAME_EXTRA[key].pace()
  const play = document.getElementById("stage-game-play")
  if (key === "find") {
    if (!gameSpots.length) return 0
    return gameSpots.filter((spot) => spot.found).length / gameSpots.length
  }
  if (key === "puzzle" || key === "strips" || key === "near") {
    if (!gamePieces.length) return 0
    return gamePieces.filter((piece, index) => piece === index).length / gamePieces.length
  }
  if (key === "spin" || key === "dial") {
    if (!gamePieces.length) return 0
    return gamePieces.filter((turn) => turn === 0).length / gamePieces.length
  }
  if (key === "slide") {
    if (!gamePieces.length) return 0
    return gamePieces.filter((piece, index) => piece === (index === gamePieces.length - 1 ? -1 : index)).length / gamePieces.length
  }
  if (key === "seek" || key === "pick" || key === "fill") return gamePlan.length ? gameRound / gamePlan.length : 0
  if (key === "count") return gameRound / 5
  if (key === "home" || key === "mole") return gameRound / 4
  if (key === "dull" && play) {
    const dulls = [...play.querySelectorAll(".is-dull")]
    if (!dulls.length) return 0
    return dulls.filter((node) => node.classList.contains("is-found")).length / dulls.length
  }
  if ((key === "match" || key === "pairs") && play) {
    const cards = [...play.querySelectorAll(".stage-game-card")]
    if (!cards.length) return 0
    return cards.filter((node) => node.classList.contains("is-gone")).length / cards.length
  }
  if (key === "clear" && play) {
    const faces = [...play.querySelectorAll(".is-face")]
    if (!faces.length) return 0
    return faces.filter((node) => node.classList.contains("is-gone")).length / faces.length
  }
  if (key === "echo") {
    const len = gamePlan.length
    if (!len) return 0
    const rounds = len >= 4 ? 1 : 0
    return (rounds * 3 + Math.min(gameRound, len)) / 7
  }
  if (key === "route") return gamePlan.length ? Math.min(gameRound, gamePlan.length) / gamePlan.length : 0
  if (key === "code") {
    const target = gamePlan[gameRound]
    if (!target || !gamePlan.length) return 0
    const hit = target.filter((cell, index) => gamePieces[index] === cell).length
    return (gameRound + hit / target.length) / gamePlan.length
  }
  return 0
}

function clearGameHintMarks() {
  document.querySelectorAll("#stage-game-play .is-hot").forEach((node) => node.classList.remove("is-hot"))
  document.querySelectorAll("#stage-game-play .stage-game-hint-ring").forEach((node) => node.remove())
}

function flashNodes(nodes) {
  clearGameHintMarks()
  const list = nodes.filter(Boolean)
  list.forEach((node) => node.classList.add("is-hot"))
  gameLater(() => list.forEach((node) => node.classList.remove("is-hot")), 1100)
}

function flashRing(xRatio, yRatio) {
  const play = document.getElementById("stage-game-play")
  if (!play) return
  clearGameHintMarks()
  const ring = document.createElement("div")
  ring.className = "stage-game-hint-ring"
  ring.style.left = `${xRatio * 100}%`
  ring.style.top = `${yRatio * 100}%`
  play.appendChild(ring)
  gameLater(() => ring.remove(), 1100)
}

function slideHelpIndex() {
  const blank = gamePieces.indexOf(-1)
  if (blank < 0) return -1
  const neighbors = slideNeighbors(blank)
  const belong = gamePieces.indexOf(blank)
  if (blank !== gamePieces.length - 1 && neighbors.includes(belong)) return belong
  const loose = neighbors.find((index) => gamePieces[index] !== index)
  return loose == null ? neighbors[0] : loose
}

function releaseHeldPlay() {
  const key = currentGameKey()
  if ((key === "match" || key === "pairs") && gameLock) {
    document.querySelectorAll("#stage-game-play .stage-game-card.is-up:not(.is-gone)").forEach((card) => card.classList.remove("is-up"))
    gameUp = []
    gameLock = false
  }
  if ((key === "echo" || key === "route") && gameLock) {
    gameLock = false
    document.querySelectorAll("#stage-game-play .is-hot").forEach((node) => node.classList.remove("is-hot"))
  }
}

function takeOverPlay() {
  const wasAuto = gameAuto
  pauseGameAuto()
  if (wasAuto) releaseHeldPlay()
}

function playReady() {
  return gameOn && gameMaster && !gameLeaving && !gameIntro
}

function hintGame() {
  if (!playReady()) return
  takeOverPlay()
  const key = currentGameKey()
  const play = document.getElementById("stage-game-play")
  if (!play) return
  if (GAME_EXTRA[key] && GAME_EXTRA[key].hint) {
    GAME_EXTRA[key].hint(play)
    return
  }
  if (key === "find") {
    const canvas = play.querySelector("canvas")
    const spot = gameSpots.find((item) => !item.found)
    if (!canvas || !spot) return
    flashRing(spot.x / canvas.width, spot.y / canvas.height)
    return
  }
  if (key === "puzzle" || key === "strips") {
    const at = gamePieces.findIndex((piece, index) => piece !== index)
    if (at < 0) return
    flashNodes([puzzleTiles()[gamePieces.indexOf(at)], puzzleTiles()[at]])
    return
  }
  if (key === "near") {
    const step = nearStep()
    if (step) flashNodes([puzzleTiles()[step[0]], puzzleTiles()[step[1]]])
    return
  }
  if (key === "match" || key === "clear" || key === "pairs") {
    const selector = key === "clear" ? ".is-face:not(.is-gone)" : ".stage-game-card:not(.is-gone)"
    const cards = [...play.querySelectorAll(selector)]
    const up = cards.find((card) => card.classList.contains("is-up") || card.classList.contains("is-picked"))
    const pool = cards.filter((card) => card !== up && !card.classList.contains("is-up") && !card.classList.contains("is-picked"))
    const first = up || pool[0]
    if (!first) return
    const mate = pool.find((card) => card.dataset.pair === first.dataset.pair)
    flashNodes([first, mate])
    return
  }
  if (key === "spin" || key === "dial") {
    const index = gamePieces.findIndex((turn) => turn !== 0)
    if (index >= 0) flashNodes([puzzleTiles()[index]])
    return
  }
  if (key === "code") {
    const target = gamePlan[gameRound] || []
    const index = gamePieces.findIndex((piece, at) => piece !== target[at])
    if (index >= 0) flashNodes([codeDials()[index]])
    return
  }
  if (key === "seek") {
    const cell = gamePlan[gameRound]
    if (cell == null) return
    flashRing(((cell % 2) + 0.5) / 2, (Math.floor(cell / 2) + 0.5) / 2)
    return
  }
  if (key === "slide") {
    const index = slideHelpIndex()
    if (index >= 0) flashNodes([puzzleTiles()[index]])
    return
  }
  if (key === "count") {
    flashNodes([play.querySelector(`.stage-game-num[data-n="${gameRound + 1}"]`)])
    return
  }
  if (key === "pick" || key === "fill") {
    flashNodes([play.querySelector(`.stage-game-choices .stage-game-tile[data-cell="${gamePlan[gameRound]}"]`)])
    return
  }
  if (key === "echo" || key === "route") {
    if (gameLock) {
      if (typeof showToast === "function") showToast(key === "route" ? "先看完这一条。" : "先看完这一轮。")
      return
    }
    flashNodes([puzzleTiles()[gamePlan[gameRound]]])
    return
  }
  if (key === "dull") {
    flashNodes([play.querySelector(".is-dull:not(.is-found)")])
    return
  }
  if (key === "home") {
    flashNodes([play.querySelector(`[data-piece="${gameRound}"]`)])
    return
  }
  if (key === "mole") flashNodes([play.querySelector(".stage-game-ring")])
}

function ejectGame() {
  if (!playReady()) return
  takeOverPlay()
  const key = currentGameKey()
  const play = document.getElementById("stage-game-play")
  if (!play) return
  if (GAME_EXTRA[key] && GAME_EXTRA[key].eject) {
    GAME_EXTRA[key].eject(play)
    return
  }
  if (key === "find") {
    const canvas = play.querySelector("canvas")
    const spot = gameSpots.find((item) => !item.found)
    if (!canvas || !spot) return
    markSpot(canvas.getContext("2d"), spot)
    if (gameSpots.every((item) => item.found)) finishGameLevel()
    return
  }
  if (key === "puzzle" || key === "strips") {
    const at = gamePieces.findIndex((piece, index) => piece !== index)
    if (at < 0) return
    const holdAt = gamePieces.indexOf(at)
    const first = puzzleTiles()[holdAt]
    if (first) first.click()
    const second = puzzleTiles()[at]
    if (second) second.click()
    return
  }
  if (key === "near") {
    const step = nearStep()
    if (!step) return
    const first = puzzleTiles()[step[0]]
    if (first) first.click()
    const second = puzzleTiles()[step[1]]
    if (second) second.click()
    return
  }
  if (key === "match" || key === "clear" || key === "pairs") {
    const selector = key === "clear" ? ".is-face:not(.is-gone):not(.is-picked)" : ".stage-game-card:not(.is-gone):not(.is-up)"
    const cards = [...play.querySelectorAll(selector)]
    const first = cards[0]
    if (!first) return
    const mate = cards.find((card) => card !== first && card.dataset.pair === first.dataset.pair)
    first.click()
    if (mate) mate.click()
    return
  }
  if (key === "spin" || key === "dial") {
    const index = gamePieces.findIndex((turn) => turn !== 0)
    const tile = puzzleTiles()[index]
    if (tile) tile.click()
    return
  }
  if (key === "code") {
    const target = gamePlan[gameRound] || []
    const index = gamePieces.findIndex((piece, at) => piece !== target[at])
    const dial = codeDials()[index]
    if (dial) dial.click()
    return
  }
  if (key === "seek") {
    if (typeof seekAnswer === "function") seekAnswer(gamePlan[gameRound])
    return
  }
  if (key === "slide") {
    const tile = puzzleTiles()[slideHelpIndex()]
    if (tile) tile.click()
    return
  }
  if (key === "count") {
    const button = play.querySelector(`.stage-game-num[data-n="${gameRound + 1}"]`)
    if (button) button.click()
    return
  }
  if (key === "pick" || key === "fill") {
    const button = play.querySelector(`.stage-game-choices .stage-game-tile[data-cell="${gamePlan[gameRound]}"]`)
    if (button) button.click()
    return
  }
  if (key === "echo" || key === "route") {
    if (gameLock) {
      if (typeof showToast === "function") showToast(key === "route" ? "先看完这一条。" : "先看完这一轮。")
      return
    }
    const tile = puzzleTiles()[gamePlan[gameRound]]
    if (tile) tile.click()
    return
  }
  if (key === "dull") {
    const tile = play.querySelector(".is-dull:not(.is-found)")
    if (tile) tile.click()
    return
  }
  if (key === "home") {
    const tile = play.querySelector(`[data-piece="${gameRound}"]`)
    if (tile) tile.click()
    return
  }
  if (key === "mole") {
    const ring = play.querySelector(".stage-game-ring")
    if (ring) ring.click()
  }
}

function undoGame() {
  if (!playReady()) return
  takeOverPlay()
  const fn = gameUndos.pop()
  if (!fn) {
    if (typeof showToast === "function") showToast("这一步退不回去。")
    return
  }
  fn()
}

function shuffleGame() {
  if (!playReady()) return
  takeOverPlay()
  openGameLevel(gameProduct, true)
}

function readWinClip() {
  try {
    const saved = localStorage.getItem("live-game-win-clip")
    if (saved === "0") return false
    if (saved === "1") return true
  } catch { /* 沿用默认，过关后看这一段 */ }
  return true
}

function paintWinClipButton() {
  const button = document.getElementById("stage-game-clip")
  if (!button) return
  const label = gameWinClip ? "看片" : "不看"
  button.setAttribute("aria-pressed", gameWinClip ? "true" : "false")
  button.setAttribute("aria-label", gameWinClip ? "过关后看这一段" : "过关后不看视频")
  const text = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
  if (text) text.textContent = label
  else button.append(document.createTextNode(label))
}

function toggleWinClip() {
  gameWinClip = !gameWinClip
  try { localStorage.setItem("live-game-win-clip", gameWinClip ? "1" : "0") } catch { /* 这次先记在这一局里 */ }
  paintWinClipButton()
}

function bindGameTools() {
  const root = document.querySelector("#stage-game .stage-game-tools")
  if (!root || root.dataset.bound === "1") return
  root.dataset.bound = "1"
  gameWinClip = readWinClip()
  paintWinClipButton()
  const shuffle = document.getElementById("stage-game-shuffle")
  const undo = document.getElementById("stage-game-undo")
  const eject = document.getElementById("stage-game-eject")
  const hint = document.getElementById("stage-game-hint-btn")
  const clip = document.getElementById("stage-game-clip")
  if (shuffle) shuffle.addEventListener("click", shuffleGame)
  if (undo) undo.addEventListener("click", undoGame)
  if (eject) eject.addEventListener("click", ejectGame)
  if (hint) hint.addEventListener("click", hintGame)
  if (clip) clip.addEventListener("click", toggleWinClip)
}

function introSheet() {
  const sheet = document.createElement("div")
  sheet.className = "stage-game-intro"
  const canvas = document.createElement("canvas")
  canvas.className = "stage-game-canvas"
  canvas.width = gameMaster.width
  canvas.height = gameMaster.height
  canvas.getContext("2d", { alpha: false }).drawImage(gameMaster, 0, 0)
  sheet.appendChild(canvas)
  return sheet
}

function introTile(piece, cols, rows) {
  const tile = document.createElement("div")
  tile.className = "stage-game-tile stage-game-intro-piece"
  if (piece < 0) tile.classList.add("is-blank")
  else piecePaint(tile, piece, cols, rows)
  return tile
}

function introRing(host, x, y) {
  const ring = document.createElement("div")
  ring.className = "stage-game-hint-ring"
  ring.style.left = `${x}%`
  ring.style.top = `${y}%`
  host.appendChild(ring)
  return ring
}

function introCard(url, veil) {
  const card = document.createElement("div")
  card.className = "stage-game-card"
  const back = document.createElement("span")
  back.className = "face back"
  if (veil) back.style.backgroundImage = `url("${veil}")`
  else back.textContent = "图"
  const front = document.createElement("span")
  front.className = "face front"
  front.style.backgroundImage = `url("${url}")`
  card.append(back, front)
  return card
}

function introLine(key) {
  if (GAME_EXTRA[key] && GAME_EXTRA[key].line) return GAME_EXTRA[key].line
  const lines = {
    find: "点出这张图里不对的地方。",
    puzzle: "把打散的图拼回去。",
    match: "翻开两张一样的。",
    spin: "把转歪的图转正。",
    seek: "小图在大图里的这一块。",
    strips: "上下条排回原来的顺序。",
    slide: "图滑进旁边的空格。",
    count: "按数字的顺序点。",
    pick: "点下面和上面一样的一块。",
    fill: "把空出来的那一块补上。",
    echo: "看格子亮起的顺序。",
    dull: "发灰的几块就是要找的。",
    clear: "两张一样的消掉。",
    home: "黄框这一格，填原来的图。",
    mole: "圈到哪一处，就点哪一处。",
    near: "和上下左右挨着的对调。",
    dial: "九块都转回正的。",
    pairs: "八张里翻出一对一样的。",
    route: "沿着亮过的格子走。",
    code: "下面换成和上面一样的图。",
  }
  return lines[key] || "先看这一关怎么玩。"
}

function introBeat(key) {
  if (GAME_EXTRA[key] && GAME_EXTRA[key].beat) return GAME_EXTRA[key].beat
  if (key === "count" || key === "echo" || key === "route" || key === "mole") return 2200
  if (key === "puzzle" || key === "strips") return 2000
  return 1700
}

function introPick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

function introSpot() {
  return [16 + Math.random() * 68, 20 + Math.random() * 58]
}

function introNeighbors(index, cols, rows) {
  const row = Math.floor(index / cols)
  const col = index % cols
  const list = []
  if (col > 0) list.push(index - 1)
  if (col < cols - 1) list.push(index + 1)
  if (row > 0) list.push(index - cols)
  if (row < rows - 1) list.push(index + cols)
  return list
}

function introShift(from, to, cols) {
  const dcol = (to % cols) - (from % cols)
  const drow = Math.floor(to / cols) - Math.floor(from / cols)
  return [`${dcol * 108}%`, `${drow * 108}%`]
}

function introWalk(length, cols, rows) {
  const total = cols * rows
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const path = [Math.floor(Math.random() * total)]
    while (path.length < length) {
      const nexts = introNeighbors(path[path.length - 1], cols, rows).filter((cell) => !path.includes(cell))
      if (!nexts.length) break
      path.push(introPick(nexts))
    }
    if (path.length === length) return path
  }
  return Array.from({ length }, (_, index) => index % total)
}

function introTrade(tiles, from, to, cols) {
  const [dx, dy] = introShift(from, to, cols)
  const backX = dx.startsWith("-") ? dx.slice(1) : `-${dx}`
  const backY = dy.startsWith("-") ? dy.slice(1) : `-${dy}`
  tiles[from].style.transform = `translate(${dx}, ${dy})`
  tiles[to].style.transform = `translate(${backX}, ${backY})`
  tiles[from].classList.add("is-hot")
  tiles[to].classList.add("is-hot")
}

function playIntroScene(play, key) {
  useGameSheet()
  if (GAME_EXTRA[key] && GAME_EXTRA[key].intro) {
    GAME_EXTRA[key].intro(play)
    return
  }
  if (key === "find" || key === "mole") {
    const sheet = introSheet()
    play.replaceChildren(sheet)
    const count = key === "find" ? 3 : 3 + Math.floor(Math.random() * 2)
    for (let index = 0; index < count; index += 1) {
      const spot = introSpot()
      introLater(() => introRing(sheet, spot[0], spot[1]), 240 + index * (320 + Math.floor(Math.random() * 180)))
    }
    return
  }
  if (key === "seek") {
    const cell = Math.floor(Math.random() * 4)
    const sheet = introSheet()
    const chip = document.createElement("div")
    chip.className = "stage-game-chip"
    chip.style.backgroundImage = `url("${cropUrl(cell % 2, Math.floor(cell / 2), 2, 2)}")`
    sheet.appendChild(chip)
    play.replaceChildren(sheet)
    introLater(() => introRing(sheet, 25 + (cell % 2) * 50, 25 + Math.floor(cell / 2) * 50), 420 + Math.floor(Math.random() * 280))
    return
  }
  if (key === "count") {
    const sheet = introSheet()
    play.replaceChildren(sheet)
    const spots = shuffle([0, 1, 2, 3, 4]).map(() => introSpot())
    spots.forEach((spot, index) => {
      const num = document.createElement("div")
      num.className = "stage-game-num"
      num.textContent = String(index + 1)
      num.style.left = `${spot[0]}%`
      num.style.top = `${spot[1]}%`
      sheet.appendChild(num)
      introLater(() => num.classList.add("is-on", "is-hot"), 180 + index * (260 + Math.floor(Math.random() * 140)))
    })
    return
  }
  if (key === "puzzle" || key === "near" || key === "strips") {
    const count = key === "strips" ? 4 : 9
    const cols = key === "strips" ? 1 : 3
    const rows = key === "strips" ? 4 : 3
    const board = document.createElement("div")
    board.className = key === "strips" ? "stage-game-grid is-strips stage-game-intro" : "stage-game-intro-board stage-game-intro"
    for (let index = 0; index < count; index += 1) {
      const tile = introTile(index, cols, rows)
      const scatter = key === "strips"
        ? [0, (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 22), 0]
        : [(Math.random() - 0.5) * 46, (Math.random() - 0.5) * 46, (Math.random() - 0.5) * 18]
      tile.style.setProperty("--dx", `${scatter[0]}%`)
      tile.style.setProperty("--dy", `${scatter[1]}%`)
      tile.style.setProperty("--dr", `${scatter[2]}deg`)
      board.appendChild(tile)
    }
    play.replaceChildren(board)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => board.classList.add("is-together"))
    })
    introLater(() => {
      const tiles = [...board.children]
      const from = Math.floor(Math.random() * count)
      const nexts = introNeighbors(from, cols, rows)
      if (!nexts.length) return
      introTrade(tiles, from, introPick(nexts), cols)
    }, 900 + Math.floor(Math.random() * 280))
    return
  }
  if (key === "slide") {
    const blank = Math.floor(Math.random() * 9)
    const from = introPick(introNeighbors(blank, 3, 3))
    const grid = document.createElement("div")
    grid.className = "stage-game-grid is-slide stage-game-intro is-together"
    for (let index = 0; index < 9; index += 1) grid.appendChild(introTile(index === blank ? -1 : index, 3, 3))
    play.replaceChildren(grid)
    introLater(() => {
      const [dx, dy] = introShift(from, blank, 3)
      const tile = grid.children[from]
      tile.style.transform = `translate(${dx}, ${dy})`
      tile.classList.add("is-hot")
    }, 420 + Math.floor(Math.random() * 280))
    return
  }
  if (key === "spin" || key === "dial") {
    const count = key === "spin" ? 4 : 9
    const focus = Math.floor(Math.random() * count)
    const grid = document.createElement("div")
    grid.className = `stage-game-grid ${key === "spin" ? "is-spin" : "is-dial"} stage-game-intro`
    for (let index = 0; index < count; index += 1) {
      const tile = document.createElement("div")
      tile.className = "stage-game-tile"
      const face = document.createElement("span")
      face.className = "stage-game-face"
      piecePaint(face, index, key === "spin" ? 2 : 3, key === "spin" ? 2 : 3)
      const turn = (1 + Math.floor(Math.random() * 3)) * 90
      face.style.transitionDuration = "0.48s"
      face.style.transform = `rotate(${turn}deg)`
      tile.appendChild(face)
      grid.appendChild(tile)
    }
    play.replaceChildren(grid)
    introLater(() => {
      const tile = grid.children[focus]
      if (tile) tile.classList.add("is-hot")
      const face = tile && tile.querySelector(".stage-game-face")
      if (face) face.style.transform = "rotate(0deg)"
    }, 480 + Math.floor(Math.random() * 280))
    return
  }
  if (key === "echo" || key === "route" || key === "dull") {
    const wide = key === "echo"
    const grid = document.createElement("div")
    grid.className = `stage-game-grid ${wide ? "is-echo" : key === "dull" ? "is-dull" : "is-route"} stage-game-intro`
    const count = wide ? 4 : 9
    const cols = wide ? 2 : 3
    const dulls = new Set(shuffle(Array.from({ length: count }, (_, index) => index)).slice(0, 3))
    for (let index = 0; index < count; index += 1) {
      const tile = introTile(index, cols, cols)
      if (key === "dull" && dulls.has(index)) tile.classList.add("is-dull")
      grid.appendChild(tile)
    }
    play.replaceChildren(grid)
    const order = key === "echo"
      ? Array.from({ length: 4 }, () => Math.floor(Math.random() * count))
      : key === "route"
        ? introWalk(5, 3, 3)
        : [...dulls]
    order.forEach((at, step) => {
      introLater(() => {
        ;[...grid.children].forEach((tile) => tile.classList.remove("is-hot"))
        if (grid.children[at]) grid.children[at].classList.add("is-hot")
      }, 240 + step * (300 + Math.floor(Math.random() * 120)))
    })
    return
  }
  if (key === "match" || key === "pairs" || key === "clear") {
    const urls = key === "pairs"
      ? [0, 1, 2, 3].map((cell) => cropUrl(cell % 2, Math.floor(cell / 2), 2, 2))
      : key === "clear"
        ? [0, 1, 2].map((pair) => cropUrl(pair % 2, pair > 1 ? 1 : 0, 2, 2))
        : cropPairs(gameMaster)
    const deck = shuffle(urls.flatMap((url, pair) => [{ pair, url }, { pair, url }]))
    const veil = key === "match" ? gameMaster.toDataURL("image/jpeg", 0.72) : ""
    const grid = document.createElement("div")
    grid.className = `stage-game-grid ${key === "pairs" ? "is-pairs" : key === "clear" ? "is-clear" : "is-match"} stage-game-intro`
    deck.forEach((card) => {
      if (key === "clear") {
        const tile = document.createElement("div")
        tile.className = "stage-game-tile"
        tile.dataset.pair = String(card.pair)
        tile.style.backgroundImage = `url("${card.url}")`
        tile.style.backgroundSize = "cover"
        tile.style.backgroundPosition = "center"
        grid.appendChild(tile)
        return
      }
      const face = introCard(card.url, veil)
      face.dataset.pair = String(card.pair)
      grid.appendChild(face)
    })
    play.replaceChildren(grid)
    const pair = introPick(urls.map((_, index) => index))
    const matched = [...grid.children].filter((node) => node.dataset.pair === String(pair))
    introLater(() => matched.forEach((node) => {
      node.classList.add("is-hot")
      if (key !== "clear") node.classList.add("is-up")
    }), 360 + Math.floor(Math.random() * 240))
    introLater(() => matched.forEach((node) => node.classList.add("is-gone")), 980 + Math.floor(Math.random() * 220))
    return
  }
  if (key === "home") {
    const live = Math.floor(Math.random() * 4)
    const board = document.createElement("div")
    board.className = "stage-game-slots stage-game-intro"
    const slots = document.createElement("div")
    slots.className = "stage-game-slotrow"
    for (let index = 0; index < 4; index += 1) {
      const slot = document.createElement("div")
      slot.className = "stage-game-slot"
      if (index === live) slot.classList.add("is-live")
      slots.appendChild(slot)
    }
    const row = document.createElement("div")
    row.className = "stage-game-piecerow"
    shuffle([0, 1, 2, 3]).forEach((piece) => {
      const tile = introTile(piece, 4, 1)
      tile.dataset.piece = String(piece)
      row.appendChild(tile)
    })
    board.append(slots, row)
    play.replaceChildren(board)
    introLater(() => {
      slots.children[live].classList.add("is-hot")
      const tile = [...row.children].find((node) => node.dataset.piece === String(live))
      if (tile) tile.classList.add("is-hot")
    }, 420 + Math.floor(Math.random() * 240))
    return
  }
  if (key === "pick" || key === "fill") {
    const answer = Math.floor(Math.random() * 4)
    const stage = document.createElement("div")
    stage.className = "stage-game-stage stage-game-intro"
    if (key === "pick") {
      const prompt = document.createElement("div")
      prompt.className = "stage-game-prompt"
      prompt.style.backgroundImage = `url("${cropUrl(answer % 2, Math.floor(answer / 2), 2, 2)}")`
      stage.appendChild(prompt)
    } else {
      const frame = document.createElement("div")
      frame.className = "stage-game-frame"
      frame.style.backgroundImage = `url("${gameSheet}")`
      const hole = document.createElement("div")
      hole.className = "stage-game-hole"
      hole.style.left = answer % 2 ? "50%" : "0"
      hole.style.top = answer > 1 ? "50%" : "0"
      frame.appendChild(hole)
      stage.appendChild(frame)
    }
    const bar = document.createElement("div")
    bar.className = key === "pick" ? "stage-game-choices" : "stage-game-choices is-three"
    const cells = key === "pick"
      ? shuffle([0, 1, 2, 3])
      : shuffle([0, 1, 2, 3].filter((cell) => cell !== answer)).slice(0, 2).concat(answer)
    shuffle(cells).forEach((cell) => {
      const tile = introTile(cell, 2, 2)
      tile.dataset.cell = String(cell)
      bar.appendChild(tile)
    })
    stage.appendChild(bar)
    play.replaceChildren(stage)
    introLater(() => {
      const tile = [...bar.children].find((node) => node.dataset.cell === String(answer))
      if (tile) tile.classList.add("is-hot")
    }, 460 + Math.floor(Math.random() * 260))
    return
  }
  const stage = document.createElement("div")
  stage.className = "stage-game-code stage-game-intro"
  const aims = document.createElement("div")
  aims.className = "stage-game-code-aims"
  const dials = document.createElement("div")
  dials.className = "stage-game-code-dials"
  const fix = Math.floor(Math.random() * 4)
  for (let index = 0; index < 4; index += 1) {
    const swatch = document.createElement("div")
    swatch.className = "stage-game-swatch"
    piecePaint(swatch, index, 2, 2)
    aims.appendChild(swatch)
    const dial = document.createElement("div")
    dial.className = "stage-game-tile"
    const shown = index === fix ? (index + 1 + Math.floor(Math.random() * 3)) % 4 : (index + 1 + Math.floor(Math.random() * 3)) % 4
    piecePaint(dial, shown === index ? (index + 1) % 4 : shown, 2, 2)
    dials.appendChild(dial)
  }
  stage.append(aims, dials)
  play.replaceChildren(stage)
  introLater(() => {
    const dial = dials.children[fix]
    if (dial) dial.classList.add("is-hot")
    piecePaint(dial, fix, 2, 2)
  }, 520 + Math.floor(Math.random() * 280))
}

function playGameIntro(play, info, done) {
  const mine = gameToken
  clearIntro()
  gameIntro = true
  gameLock = true
  const hint = document.getElementById("stage-game-hint")
  if (hint) hint.textContent = info.hint
  play.replaceChildren(introSheet())
  introLater(() => {
    if (mine !== gameToken || !gameOn) return
    if (hint) hint.textContent = introLine(info.key)
    playIntroScene(play, info.key)
    introLater(() => {
      if (mine !== gameToken || !gameOn) return
      gameIntro = false
      gameLock = false
      if (hint) hint.textContent = info.hint
      done()
    }, introBeat(info.key))
  }, 4200)
}

function showLevelCard() {
  const hud = document.querySelector("#stage-game .stage-game-hud")
  if (!hud || hud.hidden) return
  hud.style.transform = "translateY(-160%)"
  hud.classList.remove("is-bar", "is-show")
  if (gameMotionOff()) {
    hud.style.transform = ""
    hud.classList.add("is-show")
    return
  }
  void hud.offsetWidth
  hud.classList.add("is-show")
  hud.style.transform = ""
}

function parkLevelCard() {
  const hud = document.querySelector("#stage-game .stage-game-hud")
  if (!hud || hud.hidden) return
  if (gameMotionOff()) {
    hud.style.transform = ""
    hud.classList.remove("is-show")
    hud.classList.add("is-bar")
    return
  }
  const shown = getComputedStyle(hud).transform
  hud.style.transform = shown && shown !== "none" ? shown : "translateY(240px)"
  hud.classList.remove("is-show")
  hud.classList.add("is-bar")
  void hud.offsetWidth
  hud.style.transform = ""
}

async function openGameLevel(product, keepClock) {
  const openToken = ++gameOpenToken
  const levelToken = gameToken
  const source = product || gameProduct
  cancelHandMotion()
  clearGameTimers()
  clearIntro()
  gameLeaving = false
  gameLock = true
  gameUp = []
  gameUndos = []
  glideUntil = 0
  glideStill = null
  gameRound = 0
  gamePlan = []
  seekAnswer = null
  const info = levelInfo()
  const els = gameEls()
  if (els.level) els.level.textContent = `第 ${gameCursor + 1} 关`
  if (els.mode) els.mode.textContent = info.mode
  if (els.hint) els.hint.textContent = "正在换这一张图。"
  if (els.play) els.play.classList.remove("is-empty")
  freezeGamePicture()
  if (!keepClock || !levelClock) armLevelClock()
  const picked = await takeGamePicture(source)
  if (openToken !== gameOpenToken || levelToken !== gameToken || !gameOn) return
  if (!picked) {
    gameMaster = null
    gameSource = null
    dropGameSheet()
    showGameEmpty(source)
    return
  }
  const play = els.play
  const draw = () => {
    if (openToken !== gameOpenToken || levelToken !== gameToken || !gameOn || !play) return
    const width = play.clientWidth
    const height = play.clientHeight
    if (width < 20 || height < 20) {
      window.requestAnimationFrame(draw)
      return
    }
    pieceCrops.clear()
    gameSource = picked.img
    gameMaster = paintCover(picked.img, width, height)
    dropGameSheet()
    useGameSheet()
    gamePictureLast.set((source && source.id) || "", picked.file)
    play.style.pointerEvents = ""
    if (els.hint) els.hint.textContent = info.hint
    paintGameChrome(source)
    paintGameGround()
    showLevelCard()
    const mount = GAME_MOUNTS[info.key] || GAME_MOUNTS.find
    const begin = () => {
      if (!gameOn || openToken !== gameOpenToken || levelToken !== gameToken || !play) return
      gameLock = false
      parkLevelCard()
      mount(play)
      if (gameAuto) startGameAuto()
    }
    if (gameMotionOff()) {
      play.replaceChildren(introSheet())
      introLater(begin, 2800)
    } else playGameIntro(play, info, begin)
  }
  window.requestAnimationFrame(draw)
}

function winGrid(key) {
  if (GAME_EXTRA[key] && GAME_EXTRA[key].win) return GAME_EXTRA[key].win
  const grids = {
    puzzle: [3, 3],
    near: [3, 3],
    dull: [3, 3],
    route: [3, 3],
    slide: [3, 3],
    dial: [3, 3],
    spin: [2, 2],
    echo: [2, 2],
    seek: [2, 2],
    pick: [2, 2],
    fill: [2, 2],
    code: [2, 2],
    strips: [1, 4],
    match: [3, 4],
    pairs: [4, 2],
    clear: [3, 2],
    home: [4, 1],
  }
  return grids[key] || [3, 3]
}

function sealWin(play, key) {
  if (!gameMaster) return
  useGameSheet()
  const [cols, rows] = winGrid(key)
  const count = cols * rows
  const board = document.createElement("div")
  board.className = "stage-game-seal"
  board.style.gridTemplateColumns = `repeat(${cols}, 1fr)`
  board.style.gridTemplateRows = `repeat(${rows}, 1fr)`
  for (let index = 0; index < count; index += 1) {
    const tile = introTile(index, cols, rows)
    tile.classList.remove("stage-game-intro-piece")
    tile.classList.add("stage-game-seal-piece")
    const col = index % cols
    const row = Math.floor(index / cols)
    const dx = (col - (cols - 1) / 2) * 12
    const dy = (row - (rows - 1) / 2) * 10
    tile.style.setProperty("--dx", `${dx}%`)
    tile.style.setProperty("--dy", `${dy}%`)
    tile.style.setProperty("--dr", `${(col - row) * 2.4}deg`)
    board.appendChild(tile)
  }
  play.replaceChildren(board)
  if (gameMotionOff()) {
    board.classList.add("is-whole")
    return
  }
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => board.classList.add("is-whole"))
  })
}

function stopWinVideo() {
  const video = gameWinVideo
  gameWinVideo = null
  if (!video) return
  video.pause()
  video.removeAttribute("src")
  try { video.load() } catch { /* 这一段已经拿掉了 */ }
  const frame = video.closest(".stage-game-win")
  if (frame) frame.remove()
  else video.remove()
}

function productVideoUrl(product) {
  const promo = product && product.promoUrl
  if (typeof promo === "string" && promo.trim()) return promo.trim()
  const url = product && product.videoUrl
  return typeof url === "string" ? url.trim() : ""
}

function winClipRange(duration) {
  const want = 15
  if (!Number.isFinite(duration) || duration <= 0) return { start: 0, playFor: want }
  if (duration <= 5.4) return { start: 0, playFor: Math.min(want, Math.max(0.4, duration)) }
  const latestFull = duration - want
  if (latestFull < 5) {
    const start = Math.min(5, Math.max(0, duration - 0.35))
    return { start, playFor: Math.max(0.4, duration - start) }
  }
  const startHi = Math.min(20, latestFull)
  const start = 5 + Math.random() * Math.max(0, startHi - 5)
  return { start, playFor: want }
}

function mountWinRing(frame) {
  const width = frame.clientWidth || 90
  const height = frame.clientHeight || 160
  const stroke = 8
  const pad = stroke / 2 + 1
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("class", "stage-game-win-ring")
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`)
  svg.setAttribute("aria-hidden", "true")
  const add = (className) => {
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect")
    rect.setAttribute("class", className)
    rect.setAttribute("x", String(pad))
    rect.setAttribute("y", String(pad))
    rect.setAttribute("width", String(Math.max(1, width - pad * 2)))
    rect.setAttribute("height", String(Math.max(1, height - pad * 2)))
    rect.setAttribute("rx", String(Math.max(0, 36 - pad)))
    rect.setAttribute("ry", String(Math.max(0, 36 - pad)))
    rect.setAttribute("pathLength", "100")
    return rect
  }
  const meter = add("stage-game-win-meter")
  meter.setAttribute("stroke-dasharray", "100")
  meter.setAttribute("stroke-dashoffset", "100")
  svg.append(add("stage-game-win-track"), meter)
  frame.appendChild(svg)
  return meter
}

function playWinAfterSeal(token, done) {
  const hold = gameMotionOff() ? 460 : 980
  gameLater(() => {
    if (token !== gameToken || !gameOn) return
    const play = document.getElementById("stage-game-play")
    const url = productVideoUrl(gameProduct)
    if (!play || !url || !gameWinClip) {
      done()
      return
    }
    const hint = document.getElementById("stage-game-hint")
    if (hint) hint.textContent = "看这一段。"
    stopWinVideo()
    const frame = document.createElement("div")
    frame.className = "stage-game-win"
    const video = document.createElement("video")
    video.className = "stage-game-win-video"
    video.muted = true
    video.defaultMuted = true
    video.playsInline = true
    video.preload = "auto"
    video.setAttribute("playsinline", "")
    frame.appendChild(video)
    play.appendChild(frame)
    gameWinVideo = video
    let meter = null
    const show = () => {
      if (!meter) meter = mountWinRing(frame)
      frame.classList.add("is-on")
    }
    if (gameMotionOff()) show()
    else {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(show)
      })
    }
    let left = false
    let started = false
    let ringFrame = 0
    const leave = () => {
      if (left) return
      left = true
      if (ringFrame) window.cancelAnimationFrame(ringFrame)
      ringFrame = 0
      if (gameWinVideo === video) stopWinVideo()
      if (token !== gameToken || !gameOn) return
      done()
    }
    video.addEventListener("ended", leave, { once: true })
    video.addEventListener("error", leave, { once: true })
    let armed = false
    const arm = () => {
      if (left || armed) return
      const duration = video.duration
      if (!Number.isFinite(duration) || duration <= 0) return
      armed = true
      const clip = winClipRange(duration)
      const stopAt = clip.start + clip.playFor
      const paint = () => {
        if (!meter) return
        const played = video.currentTime - clip.start
        const portion = Math.min(1, Math.max(0, played / clip.playFor))
        meter.setAttribute("stroke-dashoffset", String(100 * (1 - portion)))
      }
      const tick = () => {
        if (left || !video.isConnected) return
        if (!gameWinClip) {
          leave()
          return
        }
        paint()
        if (video.currentTime >= stopAt - 0.05) {
          leave()
          return
        }
        ringFrame = window.requestAnimationFrame(tick)
      }
      const go = () => {
        if (left || started) return
        if (token !== gameToken || !gameOn || !gameWinClip) {
          leave()
          return
        }
        started = true
        frame.classList.add("is-playing")
        video.play().then(() => {
          if (!left) tick()
        }).catch(() => leave())
      }
      const arrive = () => {
        if (Math.abs(video.currentTime - clip.start) < 0.35) go()
      }
      video.addEventListener("seeked", go, { once: true })
      video.addEventListener("canplay", arrive)
      if (Math.abs(video.currentTime - clip.start) < 0.2) go()
      else {
        try { video.currentTime = clip.start } catch { go() }
      }
    }
    video.addEventListener("loadedmetadata", arm)
    video.src = url
    if (video.readyState >= 1) arm()
    gameLater(() => {
      if (!started) leave()
    }, 8000)
  }, hold)
}

function finishGameLevel() {
  if (gameLeaving) return
  if (glideUntil > Date.now()) {
    const wait = glideUntil - Date.now()
    const token = gameToken
    const still = glideStill
    gameLater(() => {
      if (token !== gameToken || !gameOn || gameLeaving) return
      if (still && !still()) return
      finishGameLevel()
    }, wait)
    return
  }
  glideUntil = 0
  glideStill = null
  gameLeaving = true
  cancelHandMotion()
  gameUndos = []
  clearLevelClock()
  clearGameTimers()
  playGameTone("clear")
  const pace = document.getElementById("stage-game-pace")
  const paceText = document.getElementById("stage-game-pace-text")
  if (pace) pace.style.width = "100%"
  if (paceText) paceText.textContent = "当前进度 100%"
  const hint = document.getElementById("stage-game-hint")
  const play = document.getElementById("stage-game-play")
  if (play) sealWin(play, currentGameKey())
  rememberGame()
  if (hint) hint.textContent = "过了。"
  const token = gameToken
  const done = gamePlayed.length >= GAME_LEVELS.length
  playWinAfterSeal(token, () => {
    if (token !== gameToken || !gameOn) return
    if (typeof window.noteGameRoamLevel === "function" && window.noteGameRoamLevel()) return
    if (done) {
      if (gameAuto) {
        if (hint) hint.textContent = gameClearText(true)
        gamePlayed = []
        gameCursor = -1
        gameCleared = false
        drawGame()
        openGameLevel(gameProduct)
        return
      }
      gameCleared = true
      if (hint) hint.textContent = gameClearText(false)
      paintGameChrome(gameProduct)
      return
    }
    drawGame()
    openGameLevel(gameProduct)
  })
}

function skipGameLevel() {
  if (gameLeaving || !gameOn) return
  gameLeaving = true
  cancelHandMotion()
  gameUndos = []
  clearLevelClock()
  clearGameTimers()
  clearIntro()
  const hint = document.getElementById("stage-game-hint")
  rememberGame()
  if (gamePlayed.length >= GAME_LEVELS.length) {
    if (gameAuto) {
      if (hint) hint.textContent = gameClearText(true)
      gameLater(() => {
        gamePlayed = []
        gameCursor = -1
        gameCleared = false
        drawGame()
        openGameLevel(gameProduct)
      }, 1100)
      return
    }
    gameCleared = true
    if (hint) hint.textContent = gameClearText(false)
    paintGameChrome(gameProduct)
    return
  }
  if (hint) hint.textContent = "时间到了，下一关。"
  gameLater(() => {
    drawGame()
    openGameLevel(gameProduct)
  }, 720)
}

function pauseGameAuto() {
  if (!gameAuto) return
  gameAuto = false
  cancelHandMotion()
  if (!gameLeaving) clearGameTimers()
  paintGameChrome(gameProduct)
  const ring = document.querySelector("#stage-game-play .stage-game-ring")
  if (ring) armMole(ring)
}

function showFindMiss(point) {
  const play = document.getElementById("stage-game-play")
  const board = gameBoard()
  if (!play || !board || !point || !board.offsetWidth || !board.offsetHeight) return
  const mark = document.createElement("i")
  mark.className = "stage-game-miss"
  mark.style.left = `${(point.x / board.offsetWidth) * 100}%`
  mark.style.top = `${(point.y / board.offsetHeight) * 100}%`
  play.appendChild(mark)
  window.setTimeout(() => mark.remove(), 360)
  playGameTone("miss")
}

async function humanHand(point, node) {
  if (point && Math.random() < 0.42 && !gameMotionOff()) {
    const past = aimNear(point, 26 + Math.random() * 34)
    const went = await playHand(past, null, false)
    if (!went) return false
    const look = await sleepGame(140 + Math.random() * 260)
    if (!look) return false
  }
  return playHand(point, node, true)
}

function randomBoardPoint(avoid, minDist) {
  const board = gameBoard()
  const width = board ? board.offsetWidth : 1080
  const height = board ? board.offsetHeight : 1920
  let point = { x: width * 0.5, y: height * 0.45 }
  for (let n = 0; n < 10; n += 1) {
    point = keepInside({
      x: 90 + Math.random() * Math.max(40, width - 180),
      y: 160 + Math.random() * Math.max(40, height - 320),
    })
    if (!avoid || Math.hypot(point.x - avoid.x, point.y - avoid.y) >= minDist) return point
  }
  return point
}

function rememberGame() {
  if (gameCursor < 0 || gamePlayed.includes(gameCursor)) return
  gamePlayed.push(gameCursor)
}

function drawGame(avoid) {
  let pool = GAME_LEVELS.map((_, index) => index).filter((index) => !gamePlayed.includes(index))
  const fresh = pool.filter((index) => index !== avoid)
  if (fresh.length) pool = fresh
  if (!pool.length) {
    gamePlayed = []
    pool = GAME_LEVELS.map((_, index) => index).filter((index) => index !== avoid)
    if (!pool.length) pool = GAME_LEVELS.map((_, index) => index)
  }
  gameCursor = pool[Math.floor(Math.random() * pool.length)]
}

function levelInfo() {
  if (gameCursor < 0 || gameCursor >= GAME_LEVELS.length) drawGame()
  return GAME_LEVELS[gameCursor] || GAME_LEVELS[0]
}

function keepGameAuto() {
  if (!gameOn) return
  const running = gameAuto && !gameCleared && !gameLeaving
  const cleared = gameCleared
  gameAuto = true
  gameCleared = false
  paintGameChrome(gameProduct)
  if (!gameMaster || gameIntro) return
  if (cleared) {
    gamePlayed = []
    gameCursor = -1
    drawGame()
    openGameLevel(gameProduct)
    return
  }
  if (running || gameLeaving) return
  startGameAuto()
}

function startGameAuto() {
  gameAuto = true
  gameCleared = false
  autoSlips = 2 + Math.floor(Math.random() * 2)
  matchTurns = 0
  seenCards = new Map()
  paintGameChrome(gameProduct)
  if (gameLeaving || gameIntro) return
  if (window.pokeGameExplain) window.pokeGameExplain(gameToken)
  const info = levelInfo()
  const run = GAME_AUTOS[info.key] || autoFind
  run()
}

async function autoFind() {
  const spot = gameSpots.find((item) => !item.found)
  if (!spot || !gameAuto || gameLeaving) return
  const canvas = document.querySelector("#stage-game-play canvas")
  if (!canvas) return
  const aim = pointOfSpot(canvas, spot)
  const box = canvas.getBoundingClientRect()
  const board = gameBoard()
  const scale = board && board.offsetWidth ? board.getBoundingClientRect().width / board.offsetWidth : 1
  const radius = (spot.r / canvas.width) * box.width / (scale || 1)
  const misses = 1 + Math.floor(Math.random() * 2)
  for (let n = 0; n < misses; n += 1) {
    const miss = n === misses - 1
      ? aimNear(aim, radius * (1.8 + Math.random() * 0.8))
      : randomBoardPoint(aim, radius * 2.4)
    const poked = await humanHand(miss, null)
    if (!poked || !gameAuto || gameLeaving) return
    showFindMiss(miss)
    const pause = await sleepGame(460 + Math.random() * 520)
    if (!pause) return
  }
  const hit = aimNear(aim, Math.max(12, radius * 0.45))
  const reached = await humanHand(hit, null)
  if (!reached || !gameAuto || gameLeaving || spot.found) return
  markSpot(canvas.getContext("2d"), spot)
  const again = await sleepGame(320 + Math.random() * 280)
  if (!again) return
  if (gameSpots.every((item) => item.found)) finishGameLevel()
  else autoFind()
}

function puzzleTiles() {
  const play = document.getElementById("stage-game-play")
  return play ? [...play.querySelectorAll(".stage-game-tile")] : []
}

function settledNode(node) {
  if (!node) return true
  return node.disabled
    || node.classList.contains("is-blank")
    || node.classList.contains("is-gone")
    || node.classList.contains("is-found")
    || node.classList.contains("is-done")
    || node.classList.contains("is-set")
}

async function tapTile(index) {
  const node = puzzleTiles()[index]
  if (!node || settledNode(node)) return false
  const reached = await humanHand(loosePoint(node), node)
  if (!reached || !gameAuto || gameLeaving) return false
  node.click()
  return true
}

function slipPair(holdAt, at) {
  if (autoSlips <= 0 || Math.random() < 0.35) return null
  const misplaced = gamePieces.map((_, index) => index).filter((index) => gamePieces[index] !== index)
  const pool = misplaced.filter((index) => index !== holdAt && index !== at)
  if (pool.length >= 2) {
    const wrong = pool[Math.floor(Math.random() * pool.length)]
    const rest = pool.filter((index) => index !== wrong)
    return [wrong, rest[Math.floor(Math.random() * rest.length)]]
  }
  const glance = misplaced[Math.floor(Math.random() * misplaced.length)]
  return [glance, glance]
}

async function autoSwap() {
  if (!gameAuto || gameLeaving) return
  const at = gamePieces.findIndex((piece, index) => piece !== index)
  if (at < 0) {
    finishGameLevel()
    return
  }
  const holdAt = gamePieces.indexOf(at)
  const slip = slipPair(holdAt, at)
  if (slip) {
    autoSlips -= 1
    const opened = await tapTile(slip[0])
    if (!opened) return
    const hesitate = await sleepGame(280 + Math.random() * 280)
    if (!hesitate) return
    const swapped = await tapTile(slip[1])
    if (!swapped) return
    const pause = await sleepGame(320 + Math.random() * 280)
    if (!pause) return
    autoSwap()
    return
  }
  const picked = await tapTile(holdAt)
  if (!picked) return
  const gap = await sleepGame(180 + Math.random() * 220)
  if (!gap) return
  const dropped = await tapTile(at)
  if (!dropped) return
  const again = await sleepGame(240 + Math.random() * 220)
  if (!again) return
  if (gamePieces.every((piece, index) => piece === index)) finishGameLevel()
  else autoSwap()
}

async function tapCard(card) {
  if (!card) return false
  const reached = await humanHand(loosePoint(card), card)
  if (!reached || !gameAuto || gameLeaving) return false
  card.click()
  return true
}

async function autoMatch() {
  if (!gameAuto || gameLeaving) return
  if (gameLock) {
    const retry = await sleepGame(160 + Math.random() * 180)
    if (retry) autoMatch()
    return
  }
  const play = document.getElementById("stage-game-play")
  if (!play) return
  const cards = [...play.querySelectorAll(".stage-game-card:not(.is-gone):not(.is-up)")]
  if (cards.length < 2) return
  const known = []
  for (const list of seenCards.values()) {
    const live = list.filter((card) => cards.includes(card))
    if (live.length >= 2) known.push(live)
  }
  const unseen = cards.filter((card) => {
    const list = seenCards.get(card.dataset.pair) || []
    return !list.includes(card)
  })
  const rememberNow = known.length && (matchTurns >= 4 || cards.length <= known.length * 2 || Math.random() < Math.min(0.72, matchTurns * 0.16))
  let first
  let second
  if (rememberNow) {
    const pair = known[Math.floor(Math.random() * known.length)]
    first = pair[0]
    second = pair[1]
  } else if (unseen.length >= 2) {
    first = unseen[Math.floor(Math.random() * unseen.length)]
    const rest = unseen.filter((card) => card !== first)
    second = rest[Math.floor(Math.random() * rest.length)]
  } else {
    first = cards[Math.floor(Math.random() * cards.length)]
    const mates = (seenCards.get(first.dataset.pair) || []).filter((card) => cards.includes(card) && card !== first)
    const rest = cards.filter((card) => card !== first)
    second = mates.length && matchTurns >= 2 ? mates[0] : rest[Math.floor(Math.random() * rest.length)]
  }
  matchTurns += 1
  const remember = (card) => {
    if (!card || !card.dataset.pair) return
    const list = seenCards.get(card.dataset.pair) || []
    if (!list.includes(card)) list.push(card)
    seenCards.set(card.dataset.pair, list)
  }
  remember(first)
  remember(second)
  const opened = await tapCard(first)
  if (!opened) return
  const gap = await sleepGame(360 + Math.random() * 320)
  if (!gap || !gameAuto || gameLeaving) return
  const flipped = await tapCard(second)
  if (!flipped) return
  const again = await sleepGame(680 + Math.random() * 280)
  if (again) autoMatch()
}

async function tapNode(node) {
  if (!node || settledNode(node) || !gameAuto || gameLeaving) return false
  const reached = await humanHand(loosePoint(node), node)
  if (!reached || !gameAuto || gameLeaving) return false
  node.click()
  return true
}

async function pauseBrief(ms = 280) {
  return sleepGame(ms + Math.random() * 220)
}

async function autoSpin() {
  if (!gameAuto || gameLeaving) return
  const index = gamePieces.findIndex((turn) => turn !== 0)
  if (index < 0) {
    finishGameLevel()
    return
  }
  const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
  const wrongs = tiles.map((_, at) => at).filter((at) => at !== index && gamePieces[at] !== 0)
  if (autoSlips > 0 && wrongs.length && Math.random() < 0.55) {
    autoSlips -= 1
    const poked = await tapNode(tiles[wrongs[Math.floor(Math.random() * wrongs.length)]])
    if (!poked) return
    const pause = await pauseBrief()
    if (!pause) return
    autoSpin()
    return
  }
  const need = (4 - gamePieces[index]) % 4
  for (let n = 0; n < need; n += 1) {
    const now = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
    const poked = await tapNode(now[index])
    if (!poked || gameLeaving) return
    const pause = await pauseBrief(160)
    if (!pause || gameLeaving) return
  }
  if (!gameLeaving) autoSpin()
}

async function autoSeek() {
  if (!gameAuto || gameLeaving) return
  if (gameRound >= gamePlan.length) {
    finishGameLevel()
    return
  }
  const canvas = document.querySelector("#stage-game-play canvas")
  const aim = cellPoint(canvas, gamePlan[gameRound], 2, 2)
  if (!aim) return
  if (autoSlips > 0 && Math.random() < 0.8) {
    autoSlips -= 1
    const miss = randomBoardPoint(aim, 160)
    const poked = await humanHand(miss, null)
    if (!poked) return
    showFindMiss(miss)
    const pause = await pauseBrief()
    if (!pause) return
  }
  const hit = await humanHand(aim, null)
  if (!hit || gameLeaving) return
  if (seekAnswer) seekAnswer(gamePlan[gameRound])
  const pause = await pauseBrief(260)
  if (pause && !gameLeaving) autoSeek()
}

async function autoSlide() {
  if (!gameAuto || gameLeaving) return
  if (slideSolved()) {
    finishGameLevel()
    return
  }
  if (autoSlips > 0 && gamePlan.length) {
    const blank = gamePieces.indexOf(-1)
    const options = slideNeighbors(blank).filter((index) => index !== gamePlan[0] && gamePieces[index] !== index)
    if (options.length) {
      autoSlips = 0
      const wrong = options[Math.floor(Math.random() * options.length)]
      const undo = blank
      const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
      const poked = await tapNode(tiles[wrong])
      if (!poked || gameLeaving) return
      gamePlan.unshift(undo)
      const pause = await pauseBrief()
      if (!pause) return
    }
  }
  if (!gamePlan.length) return
  const next = gamePlan.shift()
  const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
  const moved = await tapNode(tiles[next])
  if (!moved || gameLeaving) return
  const pause = await pauseBrief(200)
  if (pause && !gameLeaving) autoSlide()
}

async function autoCount() {
  if (!gameAuto || gameLeaving || gameRound >= 5) return
  const buttons = [...document.querySelectorAll("#stage-game-play .stage-game-num")]
  const right = buttons.find((button) => Number(button.dataset.n) === gameRound + 1)
  if (autoSlips > 0 && Math.random() < 0.6) {
    autoSlips -= 1
    const wrong = buttons.filter((button) => button !== right && !settledNode(button))
    const slip = wrong[Math.floor(Math.random() * wrong.length)]
    if (slip) {
      const poked = await tapNode(slip)
      if (!poked) return
      const pause = await pauseBrief()
      if (!pause) return
    }
  }
  const hit = await tapNode(right)
  if (!hit || gameLeaving) return
  const pause = await pauseBrief(200)
  if (pause && !gameLeaving && gameRound < 5) autoCount()
}

async function autoChoose(selector, answer) {
  const tiles = [...document.querySelectorAll(selector)]
  const right = tiles.find((tile) => tile.dataset.cell === String(answer))
  if (!right) return false
  if (autoSlips > 0 && Math.random() < 0.75) {
    const wrong = tiles.filter((tile) => tile !== right)
    const slip = wrong[Math.floor(Math.random() * wrong.length)]
    if (slip) {
      autoSlips -= 1
      const poked = await tapNode(slip)
      if (!poked) return false
      const pause = await pauseBrief()
      if (!pause) return false
    }
  }
  const again = [...document.querySelectorAll(selector)]
  const hit = again.find((tile) => tile.dataset.cell === String(answer))
  const poked = await tapNode(hit)
  if (!poked || gameLeaving) return false
  return pauseBrief(280)
}

async function autoPick() {
  if (!gameAuto || gameLeaving || gameRound >= gamePlan.length) return
  const moved = await autoChoose(".stage-game-choices .stage-game-tile", gamePlan[gameRound])
  if (moved && !gameLeaving && gameRound < gamePlan.length) autoPick()
}

async function autoFill() {
  if (!gameAuto || gameLeaving || gameRound >= gamePlan.length) return
  const moved = await autoChoose(".stage-game-choices .stage-game-tile", gamePlan[gameRound])
  if (moved && !gameLeaving && gameRound < gamePlan.length) autoFill()
}

async function autoEcho() {
  if (!gameAuto || gameLeaving) return
  if (gameLock) {
    const retry = await sleepGame(180)
    if (retry) autoEcho()
    return
  }
  const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
  if (gameRound >= gamePlan.length) return
  if (autoSlips > 0 && gameRound === 0 && Math.random() < 0.7) {
    autoSlips -= 1
    const poked = await tapNode(tiles[(gamePlan[0] + 1) % tiles.length])
    if (!poked) return
    const pause = await pauseBrief()
    if (!pause) return
  }
  const now = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
  const poked = await tapNode(now[gamePlan[gameRound]])
  if (!poked || gameLeaving) return
  const pause = await pauseBrief(180)
  if (pause && !gameLeaving) autoEcho()
}

async function autoDull() {
  if (!gameAuto || gameLeaving) return
  const tiles = [...document.querySelectorAll("#stage-game-play .stage-game-tile")]
  const pending = tiles.filter((tile) => tile.dataset.dull === "1" && !tile.classList.contains("is-found"))
  if (!pending.length) {
    finishGameLevel()
    return
  }
  if (autoSlips > 0 && Math.random() < 0.7) {
    autoSlips -= 1
    const wrong = tiles.find((tile) => tile.dataset.dull !== "1")
    if (wrong) {
      const poked = await tapNode(wrong)
      if (!poked) return
      const pause = await pauseBrief()
      if (!pause) return
    }
  }
  const hit = await tapNode(pending[0])
  if (!hit || gameLeaving) return
  const pause = await pauseBrief(220)
  if (pause && !gameLeaving) autoDull()
}

async function autoClear() {
  if (!gameAuto || gameLeaving) return
  const cards = [...document.querySelectorAll("#stage-game-play .stage-game-tile:not(.is-gone)")]
  if (cards.length < 2) {
    finishGameLevel()
    return
  }
  const buckets = new Map()
  cards.forEach((card) => {
    const list = buckets.get(card.dataset.pair) || []
    list.push(card)
    buckets.set(card.dataset.pair, list)
  })
  const pairs = [...buckets.values()].filter((list) => list.length >= 2)
  if (!pairs.length) return
  let first = pairs[0][0]
  let second = pairs[0][1]
  if (autoSlips > 0 && pairs.length > 1 && Math.random() < 0.7) {
    autoSlips -= 1
    second = pairs[1][0]
  }
  const opened = await tapNode(first)
  if (!opened) return
  const gap = await pauseBrief(240)
  if (!gap) return
  const done = await tapNode(second)
  if (!done) return
  const pause = await pauseBrief(280)
  if (pause && !gameLeaving) autoClear()
}

async function autoHome() {
  if (!gameAuto || gameLeaving || gameRound >= 4) return
  const tiles = [...document.querySelectorAll(".stage-game-piecerow .stage-game-tile")]
  const right = tiles.find((tile) => Number(tile.dataset.piece) === gameRound)
  if (autoSlips > 0 && Math.random() < 0.65) {
    autoSlips -= 1
    const wrong = tiles.filter((tile) => tile !== right && !settledNode(tile))
    const slip = wrong[Math.floor(Math.random() * wrong.length)]
    if (slip) {
      const poked = await tapNode(slip)
      if (!poked) return
      const pause = await pauseBrief()
      if (!pause) return
    }
  }
  const now = [...document.querySelectorAll(".stage-game-piecerow .stage-game-tile")]
  const hit = now.find((tile) => Number(tile.dataset.piece) === gameRound)
  const poked = await tapNode(hit)
  if (!poked || gameLeaving) return
  const pause = await pauseBrief(220)
  if (pause && !gameLeaving && gameRound < 4) autoHome()
}

async function autoMole() {
  if (!gameAuto || gameLeaving || gameRound >= 4) return
  const ring = document.querySelector("#stage-game-play .stage-game-ring")
  if (!ring) return
  if (autoSlips > 0 && Math.random() < 0.65) {
    autoSlips -= 1
    const away = aimNear(pointOf(ring), 150)
    const poked = await humanHand(away, null)
    if (!poked) return
    showFindMiss(away)
    const pause = await pauseBrief()
    if (!pause) return
  }
  const current = document.querySelector("#stage-game-play .stage-game-ring")
  const hit = await tapNode(current)
  if (!hit || gameLeaving) return
  const pause = await pauseBrief(320)
  if (pause && !gameLeaving && gameRound < 4) autoMole()
}

function gridNeighbors(index, cols) {
  const row = Math.floor(index / cols)
  const col = index % cols
  const rows = Math.ceil(9 / cols)
  const list = []
  if (col > 0) list.push(index - 1)
  if (col < cols - 1) list.push(index + 1)
  if (row > 0) list.push(index - cols)
  if (row < rows - 1) list.push(index + cols)
  return list
}

function nearStep() {
  const home = gamePieces.findIndex((piece, index) => piece !== index)
  if (home < 0) return null
  const from = gamePieces.indexOf(home)
  const goalRow = Math.floor(home / 3)
  const goalCol = home % 3
  const row = Math.floor(from / 3)
  const col = from % 3
  const toward = []
  if (row < goalRow) toward.push(from + 3)
  if (row > goalRow) toward.push(from - 3)
  if (col < goalCol) toward.push(from + 1)
  if (col > goalCol) toward.push(from - 1)
  const next = toward.find((cell) => cell >= home && gridNeighbors(from, 3).includes(cell))
  if (next == null) return null
  return [from, next]
}

function mountNear(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  let previous = -1
  for (let n = 0; n < 8; n += 1) {
    const at = Math.floor(Math.random() * 9)
    let neighbors = gridNeighbors(at, 3).filter((cell) => cell !== previous)
    if (!neighbors.length) neighbors = gridNeighbors(at, 3)
    const next = neighbors[Math.floor(Math.random() * neighbors.length)]
    const hold = gamePieces[at]
    gamePieces[at] = gamePieces[next]
    gamePieces[next] = hold
    previous = at
  }
  if (gamePieces.every((piece, index) => piece === index)) {
    const hold = gamePieces[0]
    gamePieces[0] = gamePieces[1]
    gamePieces[1] = hold
  }
  gamePicked = -1
  const paint = () => renderNear(play, paint)
  paint()
}

function renderNear(play, paint) {
  const before = pieceRects(play)
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-near"
  gamePieces.forEach((piece, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    button.dataset.piece = String(piece)
    if (index === gamePicked) button.classList.add("is-picked")
    piecePaint(button, piece, 3, 3)
    button.addEventListener("click", (event) => {
      if (gameLeaving) return
      if (event.isTrusted) pauseGameAuto()
      const before = gamePieces.slice()
      const pickedBefore = gamePicked
      if (gamePicked < 0) {
        gamePicked = index
        paint()
        keepUndo(() => {
          gamePieces = before
          gamePicked = pickedBefore
          paint()
        })
        return
      }
      if (gamePicked === index) {
        gamePicked = -1
        paint()
        keepUndo(() => {
          gamePieces = before
          gamePicked = pickedBefore
          paint()
        })
        return
      }
      if (!gridNeighbors(gamePicked, 3).includes(index)) {
        gamePicked = -1
        paint()
        playGameTone("miss")
        keepUndo(() => {
          gamePieces = before
          gamePicked = pickedBefore
          paint()
        })
        return
      }
      const from = gamePicked
      const hold = gamePieces[from]
      gamePieces[from] = gamePieces[index]
      gamePieces[index] = hold
      gamePicked = -1
      paint()
      keepUndo(() => {
        gamePieces = before
        gamePicked = -1
        paint()
      })
      if (gamePieces.every((item, at) => item === at)) {
        glideStill = () => gamePieces.every((item, at) => item === at)
        finishGameLevel()
      } else if (gamePieces[from] === from || gamePieces[index] === index) playGameTone("ok")
      else playGameTone("miss")
    })
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  glidePieceTiles(grid, before)
  paintGamePace()
}

async function autoNear() {
  if (!gameAuto || gameLeaving) return
  const step = nearStep()
  if (!step) {
    finishGameLevel()
    return
  }
  if (autoSlips > 0 && Math.random() < 0.6) {
    const home = gamePieces.findIndex((piece, index) => piece !== index)
    const open = gamePieces.map((_, index) => index).filter((index) => index >= home && gamePieces[index] !== index)
    const at = open[Math.floor(Math.random() * open.length)]
    const neighbors = at == null ? [] : gridNeighbors(at, 3).filter((cell) => cell >= home)
    if (neighbors.length) {
    autoSlips -= 1
    const other = neighbors[Math.floor(Math.random() * neighbors.length)]
    const opened = await tapTile(at)
    if (!opened) return
    const gap = await pauseBrief(200)
    if (!gap) return
    const swapped = await tapTile(other)
    if (!swapped) return
    const pause = await pauseBrief()
    if (pause && !gameLeaving) autoNear()
    return
    }
  }
  const opened = await tapTile(step[0])
  if (!opened) return
  const gap = await pauseBrief(180)
  if (!gap) return
  const swapped = await tapTile(step[1])
  if (!swapped || gameLeaving) return
  const pause = await pauseBrief(200)
  if (pause && !gameLeaving) autoNear()
}

function mountDial(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePieces = Array.from({ length: 9 }, () => 1 + Math.floor(Math.random() * 3))
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-dial"
  gamePieces.forEach((_, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    const face = document.createElement("span")
    face.className = "stage-game-face"
    piecePaint(face, index, 3, 3)
    face.dataset.angle = String(gamePieces[index] * 90)
    button.appendChild(face)
    button.addEventListener("click", (event) => {
      if (gameLeaving) return
      if (event.isTrusted) pauseGameAuto()
      const before = gamePieces[index]
      const beforeAngle = Number(face.dataset.angle)
      const nextAngle = beforeAngle + 90
      gamePieces[index] = (before + 1) % 4
      face.dataset.angle = String(nextAngle)
      face.style.transform = `rotate(${nextAngle}deg)`
      keepUndo(() => {
        gamePieces[index] = before
        face.dataset.angle = String(beforeAngle)
        face.style.transform = `rotate(${beforeAngle}deg)`
        paintGamePace()
      })
      paintGamePace()
      if (gamePieces.every((item) => item === 0)) finishGameLevel()
      else if (gamePieces[index] === 0) playGameTone("ok")
    })
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  gamePieces.forEach((_, index) => {
    const face = grid.children[index].querySelector(".stage-game-face")
    if (face) face.style.transform = `rotate(${face.dataset.angle}deg)`
  })
  paintGamePace()
}

async function autoDial() {
  if (!gameAuto || gameLeaving) return
  const index = gamePieces.findIndex((turn) => turn !== 0)
  if (index < 0) {
    finishGameLevel()
    return
  }
  const tiles = puzzleTiles()
  const wrongs = tiles.map((_, at) => at).filter((at) => at !== index && gamePieces[at] !== 0)
  if (autoSlips > 0 && wrongs.length && Math.random() < 0.45) {
    autoSlips -= 1
    const poked = await tapNode(tiles[wrongs[Math.floor(Math.random() * wrongs.length)]])
    if (!poked) return
    const pause = await pauseBrief()
    if (!pause) return
    autoDial()
    return
  }
  const need = (4 - gamePieces[index]) % 4
  for (let n = 0; n < need; n += 1) {
    const now = puzzleTiles()
    const poked = await tapNode(now[index])
    if (!poked || gameLeaving) return
    const pause = await pauseBrief(140)
    if (!pause || gameLeaving) return
  }
  if (!gameLeaving) autoDial()
}

function mountPairs(play) {
  const urls = [0, 1, 2, 3].map((cell) => cropUrl(cell % 2, Math.floor(cell / 2), 2, 2))
  const deck = shuffle(urls.flatMap((url, pair) => [{ pair, url }, { pair, url }]))
  gameUp = []
  gameLock = false
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-pairs"
  deck.forEach((card) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-card"
    button.dataset.pair = String(card.pair)
    const back = document.createElement("span")
    back.className = "face back"
    back.textContent = "图"
    const front = document.createElement("span")
    front.className = "face front"
    front.style.backgroundImage = `url("${card.url}")`
    button.append(back, front)
    button.addEventListener("click", (event) => flipGameCard(button, event))
    grid.appendChild(button)
  })
  play.replaceChildren(grid)
  paintGamePace()
}

function makeRoute(length) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const path = [Math.floor(Math.random() * 9)]
    while (path.length < length) {
      const nexts = gridNeighbors(path[path.length - 1], 3).filter((cell) => !path.includes(cell))
      if (!nexts.length) break
      path.push(nexts[Math.floor(Math.random() * nexts.length)])
    }
    if (path.length === length) return path
  }
  return [0, 1, 2, 5, 4, 3, 6]
}

function mountRoute(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  const grid = document.createElement("div")
  grid.className = "stage-game-grid is-route"
  for (let index = 0; index < 9; index += 1) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    piecePaint(button, index, 3, 3)
    button.addEventListener("click", (event) => {
      if (gameLeaving || gameLock) return
      if (event.isTrusted) pauseGameAuto()
      if (index !== gamePlan[gameRound]) {
        button.classList.add("is-picked")
        gameLater(() => button.classList.remove("is-picked"), 280)
        playGameTone("miss")
        return
      }
      const before = gameRound
      gameRound += 1
      keepUndo(() => {
        gameRound = before
        paintGamePace()
      })
      paintGamePace()
      if (gameRound >= gamePlan.length) finishGameLevel()
      else playGameTone("ok")
    })
    grid.appendChild(button)
  }
  play.replaceChildren(grid)
  gamePlan = makeRoute(7)
  gameRound = 0
  gameLock = true
  let step = 0
  const flash = () => {
    if (gameLeaving) return
    const tiles = puzzleTiles()
    tiles.forEach((tile) => tile.classList.remove("is-hot"))
    if (step >= gamePlan.length) {
      gameLock = false
      const hint = document.getElementById("stage-game-hint")
      if (hint) hint.textContent = "按刚才的路线再点一遍。"
      paintGamePace()
      return
    }
    if (tiles[gamePlan[step]]) tiles[gamePlan[step]].classList.add("is-hot")
    step += 1
    gameLater(flash, 420)
  }
  gameLater(flash, 280)
  paintGamePace()
}

async function autoRoute() {
  if (!gameAuto || gameLeaving) return
  if (gameLock) {
    const retry = await sleepGame(180)
    if (retry) autoRoute()
    return
  }
  if (gameRound >= gamePlan.length) return
  const tiles = puzzleTiles()
  if (autoSlips > 0 && gameRound === 0 && Math.random() < 0.7) {
    autoSlips -= 1
    const wrong = tiles.find((_, index) => index !== gamePlan[0])
    const poked = await tapNode(wrong)
    if (!poked) return
    const pause = await pauseBrief()
    if (!pause) return
  }
  const now = puzzleTiles()
  const poked = await tapNode(now[gamePlan[gameRound]])
  if (!poked || gameLeaving) return
  const pause = await pauseBrief(160)
  if (pause && !gameLeaving) autoRoute()
}

function codeDials() {
  return [...document.querySelectorAll("#stage-game-play .stage-game-code-dials .stage-game-tile")]
}

function mountCode(play) {
  gameSheet = gameMaster.toDataURL("image/jpeg", 0.84)
  gamePlan = [0, 1, 2].map(() => [0, 1, 2, 3].map(() => Math.floor(Math.random() * 4)))
  gameRound = 0
  gamePieces = gamePlan[0].map((cell) => (cell + 1 + Math.floor(Math.random() * 3)) % 4)
  const paint = () => renderCode(play, paint)
  paint()
}

function renderCode(play, paint) {
  const target = gamePlan[gameRound] || []
  const stage = document.createElement("div")
  stage.className = "stage-game-code"
  const aims = document.createElement("div")
  aims.className = "stage-game-code-aims"
  target.forEach((cell) => {
    const swatch = document.createElement("div")
    swatch.className = "stage-game-swatch"
    piecePaint(swatch, cell, 2, 2)
    aims.appendChild(swatch)
  })
  const dials = document.createElement("div")
  dials.className = "stage-game-code-dials"
  gamePieces.forEach((cell, index) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "stage-game-tile"
    if (cell === target[index]) button.classList.add("is-set")
    piecePaint(button, cell, 2, 2)
    button.addEventListener("click", (event) => {
      if (gameLeaving) return
      if (event.isTrusted) pauseGameAuto()
      const beforePieces = gamePieces.slice()
      const beforeRound = gameRound
      gamePieces[index] = (cell + 1) % 4
      const goal = gamePlan[gameRound]
      const matched = gamePieces.every((piece, at) => piece === goal[at])
      const finished = matched && gameRound + 1 >= gamePlan.length
      keepUndo(() => {
        gamePieces = beforePieces
        gameRound = beforeRound
        paint()
      })
      if (!finished && gamePieces[index] === goal[index]) playGameTone("ok")
      else if (!matched) playGameTone("miss")
      if (!matched) {
        paint()
        return
      }
      gameRound += 1
      if (gameRound >= gamePlan.length) {
        finishGameLevel()
        return
      }
      gamePieces = gamePlan[gameRound].map((next) => (next + 1 + Math.floor(Math.random() * 3)) % 4)
      paint()
    })
    dials.appendChild(button)
  })
  stage.append(aims, dials)
  play.replaceChildren(stage)
  paintGamePace()
}

async function autoCode() {
  if (!gameAuto || gameLeaving) return
  const target = gamePlan[gameRound]
  if (!target) return
  const index = gamePieces.findIndex((piece, at) => piece !== target[at])
  if (index < 0) {
    if (gameRound >= gamePlan.length) finishGameLevel()
    return
  }
  const dials = codeDials()
  const wrongs = dials.map((_, at) => at).filter((at) => at !== index && gamePieces[at] !== target[at])
  if (autoSlips > 0 && wrongs.length && Math.random() < 0.4) {
    autoSlips -= 1
    const poked = await tapNode(dials[wrongs[Math.floor(Math.random() * wrongs.length)]])
    if (!poked) return
    const pause = await pauseBrief()
    if (pause && !gameLeaving) autoCode()
    return
  }
  const need = (target[index] - gamePieces[index] + 4) % 4
  for (let n = 0; n < need; n += 1) {
    const now = codeDials()
    const poked = await tapNode(now[index])
    if (!poked || gameLeaving) return
    const pause = await pauseBrief(140)
    if (!pause || gameLeaving) return
  }
  if (!gameLeaving) autoCode()
}

const GAME_MOUNTS = {
  find: mountFind,
  puzzle: (play) => mountSwap(play, 9, "is-puzzle", 3, 3),
  match: mountMatch,
  spin: mountSpin,
  seek: mountSeek,
  strips: (play) => mountSwap(play, 4, "is-strips", 1, 4),
  slide: mountSlide,
  count: mountCount,
  pick: mountPick,
  fill: mountFill,
  echo: mountEcho,
  dull: mountDull,
  clear: mountClear,
  home: mountHome,
  mole: mountMole,
  near: mountNear,
  dial: mountDial,
  pairs: mountPairs,
  route: mountRoute,
  code: mountCode,
}

const GAME_AUTOS = {
  find: autoFind,
  puzzle: autoSwap,
  match: autoMatch,
  spin: autoSpin,
  seek: autoSeek,
  strips: autoSwap,
  slide: autoSlide,
  count: autoCount,
  pick: autoPick,
  fill: autoFill,
  echo: autoEcho,
  dull: autoDull,
  clear: autoClear,
  home: autoHome,
  mole: autoMole,
  near: autoNear,
  dial: autoDial,
  pairs: autoMatch,
  route: autoRoute,
  code: autoCode,
}

function bindGameAuto() {
  bindGameTones()
  bindGameTools()
  const button = document.getElementById("stage-game-auto")
  if (!button || button.dataset.bound === "1") return
  button.dataset.bound = "1"
  button.addEventListener("click", () => {
    if (!gameOn || !gameMaster) return
    if (gameCleared) {
      gameCleared = false
      gameAuto = false
      gamePlayed = []
      gameCursor = -1
      drawGame()
      openGameLevel(gameProduct)
      return
    }
    if (gameIntro) {
      gameAuto = !gameAuto
      paintGameChrome(gameProduct)
      return
    }
    if (gameAuto) pauseGameAuto()
    else startGameAuto()
  })
}

function haltLiveGame() {
  if (!gameOn) return
  cancelHandMotion()
  gameToken += 1
  clearGameTimers()
  clearIntro()
  clearLevelClock()
  gameLeaving = false
  gameLock = true
  gameIntro = false
  pieceCrops.clear()
  freezeGamePicture()
  stopWinVideo()
  const hint = document.getElementById("stage-game-hint")
  if (hint) hint.textContent = "正在换这一款。"
}

function stopLiveGame() {
  cancelHandMotion()
  gameToken += 1
  gameOn = false
  gameProductId = ""
  gameAuto = false
  gameCleared = false
  gameLeaving = false
  gameCursor = -1
  gamePlayed = []
  pieceCrops.clear()
  stopWinVideo()
  gameMaster = null
  gameSource = null
  dropGameSheet()
  gameIntro = false
  clearLevelClock()
  clearGameTimers()
  clearIntro()
  hideGameGround()
  stopGameTones()
}

async function bootLiveGame(product, keepAuto, switched) {
  cancelHandMotion()
  const mine = ++gameToken
  clearGameTimers()
  clearIntro()
  clearLevelClock()
  gameAuto = !!keepAuto
  gameCleared = false
  gameLeaving = false
  if (switched) drawGame(gameCursor)
  else if (gameCursor < 0 || gamePlayed.includes(gameCursor)) drawGame()
  pieceCrops.clear()
  gameProduct = product || null
  const play = document.getElementById("stage-game-play")
  if (play) play.classList.remove("is-empty")
  freezeGamePicture()
  const hint = document.getElementById("stage-game-hint")
  if (hint && !gameMaster) hint.textContent = "正在把这款的图放进来。"
  if (mine !== gameToken || !gameOn) return
  openGameLevel(product)
}

function syncLiveGame(on, product) {
  bindGameAuto()
  if (!on) {
    stopLiveGame()
    return
  }
  const id = (product && product.id) || ""
  if (gameOn && id === gameProductId && gameMaster) {
    gameProduct = product || null
    const name = document.getElementById("stage-game-name")
    if (name) name.textContent = gameName(product)
    return
  }
  const switched = gameOn && !!gameProductId && id !== gameProductId
  const keep = gameOn && gameAuto
  gameOn = true
  gameProductId = id
  bootLiveGame(product, keep, switched)
}

function placeGamePictures(product, files) {
  if (!gameOn) return false
  const list = (files || []).map((file) => String(file || "").trim()).filter((file) => materialStill(file))
  if (!list.length) return false
  if (product) gameProduct = product
  gamePicturePin = list[0]
  openGameLevel(gameProduct, true)
  return true
}

window.placeGamePictures = placeGamePictures
window.haltLiveGame = haltLiveGame
window.syncLiveGame = syncLiveGame
window.keepGameAuto = keepGameAuto
window.gameExplainReady = (token) => !!(gameOn && gameAuto && !gameLeaving && !gameIntro && token === gameToken)
window.liulangGame = {
  levels: GAME_LEVELS,
  mounts: GAME_MOUNTS,
  autos: GAME_AUTOS,
  extra: GAME_EXTRA,
  paint: piecePaint,
  shuffle,
  crop: cropUrl,
  sheet: useGameSheet,
  introTile,
  finish: finishGameLevel,
  undo: keepUndo,
  tone: playGameTone,
  pauseAuto: pauseGameAuto,
  flash: flashNodes,
  tiles: puzzleTiles,
  tap: tapNode,
  wait: pauseBrief,
  later: gameLater,
  neighbors: gridNeighbors,
  rects: pieceRects,
  glide: glidePieceTiles,
  pace: paintGamePace,
  key: currentGameKey,
  leaving: () => gameLeaving,
  autoOn: () => gameAuto,
  pieces: () => gamePieces,
  setPieces: (value) => { gamePieces = value },
  round: () => gameRound,
  setRound: (value) => { gameRound = value },
  plan: () => gamePlan,
  setPlan: (value) => { gamePlan = value },
  picked: () => gamePicked,
  setPicked: (value) => { gamePicked = value },
  locked: () => gameLock,
  setLock: (value) => { gameLock = value },
}
