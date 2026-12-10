const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { resolveJob, presentImage, fileInside, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { createBlankJob } = require("./script-store")
const { filmTask } = require("./film-tasks")
const { generateFilm } = require("./ark-video")
const { generateStill, castPixels, dataUrlFromFile } = require("./ark-images")
const { imageCharge } = require("./bill")
const { readSettings } = require("./settings-store")
const { trackRemote } = require("./remote-log")

const LENGTHS = [5, 10, 15, 20, 25, 30]
const RATIOS = ["9:16", "16:9", "1:1"]
const RESOLUTIONS = ["480p", "720p", "1080p", "4k"]
const KINDS = ["video", "image", "chat"]
const CHAT_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const CHAT_MODEL = "doubao-seed-2-1-turbo-260628"
const CHAT_INPUT_YUAN = 3
const CHAT_OUTPUT_YUAN = 15
const TIERS = ["1K", "1.5K", "2K"]
const COUNTS = [1, 2, 3, 4]
const IMAGE_REFS = 10
const VIDEO_REFS = 30

function storePath() {
  return path.join(app.getPath("userData"), "free-video.json")
}

function chatKey() {
  return `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function titleFrom(text) {
  const line = String(text || "").replace(/\s+/g, " ").trim()
  if (!line) return ""
  const cut = line.split(/[。！？!?]/)[0].trim()
  return (cut || line).slice(0, 18)
}

function readImageRatio(data) {
  if (data && Object.prototype.hasOwnProperty.call(data, "imageRatio")) {
    return RATIOS.includes(data.imageRatio) ? data.imageRatio : ""
  }
  return RATIOS.includes(data && data.ratio) ? data.ratio : ""
}

function turnKind(item) {
  if (item && item.kind === "image") return "image"
  if (item && item.kind === "chat") return "chat"
  return "video"
}

function mapTurns(items, fallback) {
  const seconds = fallback && fallback.seconds
  const ratio = fallback && fallback.ratio
  const resolution = fallback && fallback.resolution
  return (Array.isArray(items) ? items : []).slice(-40).map((item) => {
    const kind = turnKind(item)
    const results = (Array.isArray(item && item.results) ? item.results : (item && item.result ? [item.result] : []))
      .map((file) => String(file || "")).filter(Boolean).slice(0, 4)
    return {
      id: String(item && item.id || ""),
      kind,
      text: String(item && item.text || "").slice(0, 2000),
      reply: kind === "chat" ? String(item && item.reply || "").slice(0, 8000) : "",
      images: (Array.isArray(item && item.images) ? item.images : []).slice(0, VIDEO_REFS).map((file) => String(file || "")).filter(Boolean),
      firstFrame: String(item && item.firstFrame || ""),
      lastFrame: String(item && item.lastFrame || ""),
      result: results[0] || "",
      results,
      tier: TIERS.includes(item && item.tier) ? item.tier : "2K",
      count: COUNTS.includes(Number(item && item.count)) ? Number(item.count) : Math.max(1, results.length || 1),
      taskId: String(item && item.taskId || ""),
      seconds: LENGTHS.includes(Number(item && item.seconds)) ? Number(item.seconds) : seconds,
      ratio: kind === "image"
        ? (RATIOS.includes(item && item.ratio) ? item.ratio : "")
        : (RATIOS.includes(item && item.ratio) ? item.ratio : ratio),
      resolution: RESOLUTIONS.includes(item && item.resolution) ? item.resolution : (RESOLUTIONS.includes(resolution) ? resolution : "720p"),
      createdAt: String(item && item.createdAt || ""),
      status: item && item.status === "running" ? "running" : (item && item.status === "failed" ? "failed" : ""),
    }
  }).filter((item) => item.id && item.text)
}

function blankChat() {
  return {
    id: chatKey(),
    title: "",
    jobId: "",
    kind: "video",
    seconds: 15,
    ratio: "9:16",
    imageRatio: "",
    resolution: "720p",
    tier: "2K",
    count: 1,
    turns: [],
    draft: { text: "", images: [], firstFrame: "", lastFrame: "" },
    updatedAt: new Date().toISOString(),
  }
}

function chatFrom(data, nameFromFirst) {
  const chat = blankChat()
  if (data && data.id) chat.id = String(data.id)
  chat.jobId = String(data && data.jobId || "")
  chat.kind = turnKind(data)
  chat.seconds = LENGTHS.includes(Number(data && data.seconds)) ? Number(data.seconds) : 15
  chat.ratio = RATIOS.includes(data && data.ratio) ? data.ratio : "9:16"
  chat.imageRatio = readImageRatio(data)
  chat.resolution = RESOLUTIONS.includes(data && data.resolution) ? data.resolution : "720p"
  chat.tier = TIERS.includes(data && data.tier) ? data.tier : "2K"
  chat.count = COUNTS.includes(Number(data && data.count)) ? Number(data.count) : 1
  chat.turns = mapTurns(data && data.turns, chat)
  chat.title = String(data && data.title || "").trim().slice(0, 32)
  if (!chat.title && nameFromFirst) chat.title = titleFrom(chat.turns[0] && chat.turns[0].text)
  const draft = data && data.draft && typeof data.draft === "object" ? data.draft : {}
  chat.draft = {
    text: String(draft.text || "").slice(0, 2000),
    images: (Array.isArray(draft.images) ? draft.images : []).map((file) => String(file || "")).filter(Boolean).slice(0, VIDEO_REFS),
    firstFrame: String(draft.firstFrame || ""),
    lastFrame: String(draft.lastFrame || ""),
  }
  chat.updatedAt = String(data && data.updatedAt || (chat.turns.length ? chat.turns[chat.turns.length - 1].createdAt : "") || new Date().toISOString())
  return chat
}

function readBook() {
  let data = null
  try { data = JSON.parse(fs.readFileSync(storePath(), "utf8")) } catch { data = null }
  if (!data || typeof data !== "object") {
    const chat = blankChat()
    return { activeId: chat.id, chats: [chat] }
  }
  if (Array.isArray(data.chats)) {
    const chats = data.chats.map((item) => chatFrom(item, false)).filter((item) => item.id)
    if (!chats.length) {
      const chat = blankChat()
      return { activeId: chat.id, chats: [chat] }
    }
    const activeId = chats.some((item) => item.id === data.activeId) ? String(data.activeId) : chats[0].id
    return { activeId, chats }
  }
  const chat = chatFrom(data, true)
  const book = { activeId: chat.id, chats: [chat] }
  writeBook(book)
  return book
}

function writeBook(book) {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify({
    activeId: book.activeId,
    chats: book.chats,
  }, null, 2))
}

function activeChat(book) {
  return book.chats.find((chat) => chat.id === book.activeId) || book.chats[0]
}

function ensureJob(chat, book) {
  if (chat.jobId && resolveJob(chat.jobId)) return chat.jobId
  const created = createBlankJob("纯生成视频")
  const dir = resolveJob(created.id)
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  record.free = true
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(record, null, 2))
  chat.jobId = created.id
  writeBook(book)
  return created.id
}

function videoFile(task) {
  if (!task) return ""
  if (task.plain && fs.existsSync(task.plain)) return task.plain
  if (task.video && fs.existsSync(task.video)) return task.video
  return ""
}

const activeTurns = new Set()
const FILM_LIVE = ["submitting", "queued", "running", "subtitling"]

function patchTurn(id, patch) {
  const book = readBook()
  for (const chat of book.chats) {
    const turn = chat.turns.find((item) => item.id === id)
    if (!turn) continue
    Object.assign(turn, patch)
    chat.updatedAt = new Date().toISOString()
    writeBook(book)
    return book
  }
  return book
}

function settle(book) {
  let changed = false
  for (const chat of book.chats) {
    for (const turn of chat.turns) {
      if (turn.status !== "running") continue
      if (activeTurns.has(turn.id)) continue
      if (turn.kind === "video" && turn.taskId) {
        const task = filmTask(turn.taskId)
        if (videoFile(task)) {
          turn.status = ""
          changed = true
          continue
        }
        if (task && FILM_LIVE.includes(task.status)) continue
      }
      if (turn.kind === "image" && turn.results.length) {
        turn.status = ""
        changed = true
        continue
      }
      if (turn.kind === "chat" && turn.reply) {
        turn.status = ""
        changed = true
        continue
      }
      turn.status = "failed"
      changed = true
    }
  }
  if (changed) writeBook(book)
}

function moneyText(yuan) {
  const value = Number(yuan) || 0
  if (value <= 0) return "0 元"
  if (value < 0.01) return "不到 0.01 元"
  return `${value.toFixed(2)} 元`
}

function presentEnd(dir, rel) {
  const file = String(rel || "").trim()
  return file ? presentImage(dir, file) : null
}

function presentTurn(dir, turn) {
  const images = dir ? turn.images.map((rel) => presentImage(dir, rel)).filter(Boolean) : []
  const firstFrame = presentEnd(dir, turn.firstFrame)
  const lastFrame = presentEnd(dir, turn.lastFrame)
  if (turn.kind === "chat") {
    const live = turn.status === "running"
    const reply = String(turn.reply || "")
    return {
      id: turn.id,
      kind: "chat",
      text: turn.text,
      reply,
      images,
      firstFrame: null,
      lastFrame: null,
      seconds: 0,
      ratio: "",
      createdAt: turn.createdAt,
      taskId: "",
      status: live ? "running" : (reply ? "succeeded" : "failed"),
      label: live ? "正在回复。" : (reply ? "" : (turn.error || "这次没有回上话。")),
      imageUrl: "",
      imageUrls: [],
      results: [],
      videoUrl: "",
    }
  }
  if (turn.kind === "image") {
    const rels = Array.isArray(turn.results) && turn.results.length ? turn.results : (turn.result ? [turn.result] : [])
    const shots = rels.map((rel) => presentImage(dir, rel)).filter(Boolean)
    const live = turn.status === "running"
    const partial = !live && shots.length && turn.count && shots.length < turn.count
    let label = "图没有留下来。"
    if (live) label = "正在生成。"
    else if (partial) label = `生成了 ${shots.length} 张，剩下的没有生成。`
    else if (shots.length) label = "图好了。"
    else if (turn.status === "failed") label = turn.error || "这次生成中断了。"
    return {
      id: turn.id,
      kind: "image",
      text: turn.text,
      images,
      firstFrame: null,
      lastFrame: null,
      seconds: 0,
      ratio: turn.ratio,
      tier: turn.tier || "2K",
      count: turn.count || shots.length || 1,
      createdAt: turn.createdAt,
      taskId: "",
      status: live ? "running" : (shots.length ? "succeeded" : "failed"),
      label,
      imageUrl: shots[0] ? shots[0].url : "",
      imageUrls: shots.map((shot) => shot.url),
      results: shots,
      videoUrl: "",
    }
  }
  if (!turn.taskId) {
    const live = turn.status === "running"
    return {
      id: turn.id,
      kind: "video",
      text: turn.text,
      images,
      firstFrame,
      lastFrame,
      seconds: turn.seconds,
      ratio: turn.ratio,
      resolution: turn.resolution || "720p",
      createdAt: turn.createdAt,
      taskId: "",
      status: live ? "submitting" : "failed",
      label: live ? "正在提交。" : (turn.status === "failed" ? (turn.error || "这次生成中断了。") : "这一条没有提交。"),
      imageUrl: "",
      imageUrls: [],
      videoUrl: "",
    }
  }
  const task = filmTask(turn.taskId)
  const file = videoFile(task)
  if (file) allowSource(file)
  return {
    id: turn.id,
    kind: "video",
    text: turn.text,
    images,
    firstFrame,
    lastFrame,
    seconds: turn.seconds,
    ratio: turn.ratio,
    resolution: turn.resolution || "720p",
    createdAt: turn.createdAt,
    taskId: turn.taskId,
    status: task ? task.status : (turn.status === "failed" ? "failed" : ""),
    label: task ? (task.label || turn.error || "") : (turn.status === "failed" ? (turn.error || "这次生成中断了。") : ""),
    imageUrl: "",
    imageUrls: [],
    videoUrl: file ? frameUrl(file) : "",
  }
}

function chatLive(chat) {
  return chat.turns.some((turn) => {
    if (turn.status === "running" || activeTurns.has(turn.id)) return true
    if (turn.kind === "video" && turn.taskId) {
      const task = filmTask(turn.taskId)
      if (task && FILM_LIVE.includes(task.status) && !videoFile(task)) return true
    }
    return false
  })
}

function presentDraft(dir, draft) {
  const data = draft && typeof draft === "object" ? draft : {}
  const images = dir ? (Array.isArray(data.images) ? data.images : []).map((rel) => presentImage(dir, rel)).filter(Boolean) : []
  return {
    text: String(data.text || ""),
    images,
    firstFrame: dir ? presentEnd(dir, data.firstFrame) : null,
    lastFrame: dir ? presentEnd(dir, data.lastFrame) : null,
  }
}

function present(book) {
  settle(book)
  const chat = activeChat(book)
  const dir = chat.jobId ? resolveJob(chat.jobId) : ""
  return {
    activeId: chat.id,
    chats: book.chats.map((item) => ({
      id: item.id,
      title: item.title || "新对话",
      updatedAt: item.updatedAt,
      count: item.turns.length,
      live: chatLive(item),
    })),
    jobId: chat.jobId,
    kind: chat.kind,
    seconds: chat.seconds,
    ratio: chat.ratio,
    imageRatio: readImageRatio(chat),
    resolution: chat.resolution || "720p",
    tier: chat.tier,
    count: chat.count,
    lengths: LENGTHS,
    ratios: RATIOS,
    resolutions: RESOLUTIONS,
    tiers: TIERS,
    counts: COUNTS,
    imageYuan: {
      plain: imageCharge(false).yuan,
      reference: imageCharge(true).yuan,
    },
    imageMoney: {
      plain: moneyText(imageCharge(false).yuan),
      reference: moneyText(imageCharge(true).yuan),
    },
    draft: presentDraft(dir, chat.draft),
    turns: chat.turns.map((turn) => presentTurn(dir, turn)),
  }
}

function loadFree() {
  return present(readBook())
}

function keepDraftFile(dir, rel) {
  const file = String(rel || "").trim()
  return dir && file && fileInside(dir, file) ? file : ""
}

function saveFree(patch) {
  const book = readBook()
  const state = activeChat(book)
  const input = patch && typeof patch === "object" ? patch : {}
  if (KINDS.includes(input.kind)) state.kind = input.kind
  if (LENGTHS.includes(Number(input.seconds))) state.seconds = Number(input.seconds)
  if (RATIOS.includes(input.ratio)) state.ratio = input.ratio
  if (Object.prototype.hasOwnProperty.call(input, "imageRatio")) state.imageRatio = RATIOS.includes(input.imageRatio) ? input.imageRatio : ""
  if (RESOLUTIONS.includes(input.resolution)) state.resolution = input.resolution
  if (TIERS.includes(input.tier)) state.tier = input.tier
  if (COUNTS.includes(Number(input.count))) state.count = Number(input.count)
  if (input.draft && typeof input.draft === "object") {
    const dir = state.jobId ? resolveJob(state.jobId) : ""
    state.draft = {
      text: String(input.draft.text || "").slice(0, 2000),
      images: (Array.isArray(input.draft.images) ? input.draft.images : []).map((rel) => keepDraftFile(dir, rel)).filter(Boolean).slice(0, VIDEO_REFS),
      firstFrame: keepDraftFile(dir, input.draft.firstFrame),
      lastFrame: keepDraftFile(dir, input.draft.lastFrame),
    }
  }
  writeBook(book)
  return present(book)
}

function createFreeChat() {
  const book = readBook()
  const current = activeChat(book)
  if (current && !current.turns.length && !current.title) {
    book.activeId = current.id
    writeBook(book)
    return present(book)
  }
  const chat = blankChat()
  book.chats.unshift(chat)
  book.activeId = chat.id
  writeBook(book)
  return present(book)
}

function openFreeChat(id) {
  const book = readBook()
  const next = String(id || "")
  if (book.chats.some((chat) => chat.id === next)) {
    book.activeId = next
    writeBook(book)
  }
  return present(book)
}

function renameFreeChat(id, title) {
  const book = readBook()
  const chat = book.chats.find((item) => item.id === String(id || ""))
  if (!chat) return present(book)
  chat.title = String(title || "").trim().slice(0, 32)
  chat.updatedAt = new Date().toISOString()
  writeBook(book)
  return present(book)
}

function dropFreeChat(id) {
  const book = readBook()
  const target = String(id || "")
  const chat = book.chats.find((item) => item.id === target)
  if (!chat) return present(book)
  if (chatLive(chat)) throw new Error("这个对话还在生成，生成完再删。")
  book.chats = book.chats.filter((item) => item.id !== target)
  if (!book.chats.length) {
    const fresh = blankChat()
    book.chats = [fresh]
    book.activeId = fresh.id
  } else if (book.activeId === target) {
    book.activeId = book.chats[0].id
  }
  writeBook(book)
  return present(book)
}

function addFreeImages(images) {
  const book = readBook()
  const state = activeChat(book)
  const id = ensureJob(state, book)
  const dir = resolveJob(id)
  const saved = []
  for (const image of Array.isArray(images) ? images : []) {
    const rel = String(image && image.path || "").trim()
    if (!fileInside(dir, rel)) continue
    const shown = presentImage(dir, rel)
    if (shown) saved.push(shown)
  }
  return { jobId: id, images: saved }
}

function promptFor(text, images, ends) {
  const lines = [String(text || "").trim()]
  const first = Boolean(ends && ends.first)
  const last = Boolean(ends && ends.last)
  const notes = []
  const sameProduct = "这些图是同一件商品的不同角度。先看清是同一件商品，再当作商品样子的参考。不要逐张展示，也不要在这些角度之间渐变。"
  const holdOpen = "视频一开始的大小、比例和场景构图都要跟这张图一样，不要一进来就改视角、缩放或推拉，先保持不变。"
  if (first && images.length) {
    notes.push(`第一张图是开场画面。${holdOpen}整段的背景、桌面和光线也保持这张图，不要换成后面商品图里的背景。`)
    notes.push(last ? `中间${sameProduct}` : `从第二张开始，${sameProduct}`)
  } else if (first) {
    notes.push(`第一张图是首帧。${holdOpen}`)
  }
  if (!first && images.length) {
    notes.push(last ? `除最后一张以外，${sameProduct}` : sameProduct)
  }
  if (last) {
    notes.push(first || images.length
      ? "最后一张图是尾帧。视频的最后一帧要停在这张图上。"
      : "附上的图是尾帧。视频的最后一帧要停在这张图上。")
  }
  if (notes.length) {
    lines.push("")
    lines.push(notes.join("\n"))
  }
  return lines.join("\n")
}

function imageSize(ratio, tier) {
  if (RATIOS.includes(ratio)) return castPixels(tier, ratio)
  return TIERS.includes(tier) ? tier : "2K"
}

function imagePrompt(text, images, ratio, tier) {
  const lines = [String(text || "").trim(), ""]
  if (RATIOS.includes(ratio)) {
    const size = castPixels(tier, ratio)
    const [width, height] = size.split("x")
    lines.push(`画面比例 ${ratio}，输出尺寸 ${width}×${height}。`)
    if (images.length) lines.push("按附上的参考图来画，比例和尺寸仍按上面的来。")
  } else {
    lines.push(`画面比例按这段提示词自己定，清晰度用 ${tier}。`)
    if (images.length) lines.push("按附上的参考图来画，比例仍按提示词自己定。")
  }
  return lines.join("\n")
}

async function generateFreeImage(dir, turn, images, ratio, tier, count) {
  const files = images.map((rel) => fileInside(dir, rel)).filter(Boolean)
  const prompt = imagePrompt(turn.text, images, ratio, tier)
  const size = imageSize(ratio, tier)
  const results = []
  let stopped = null
  for (let index = 0; index < count; index += 1) {
    const dest = path.join(dir, "refs", `free-${Date.now().toString(36)}-${index}.png`)
    try {
      await generateStill({
        prompt,
        referenceFiles: files,
        dest,
        size,
        name: "自由出图",
        kind: "自由创作",
        detail: count > 1 ? `第 ${index + 1} 张已保存` : "图已保存",
        emptyError: "先写下想生成什么。",
      })
      results.push(path.relative(dir, dest).split(path.sep).join("/"))
      patchTurn(turn.id, { result: results[0], results: results.slice() })
    } catch (error) {
      stopped = error
      break
    }
  }
  if (!results.length) throw stopped || new Error("图没有留下来。")
  patchTurn(turn.id, { result: results[0], results: results.slice(), status: "" })
  const shown = present(readBook())
  if (stopped) shown.warning = `生成了 ${results.length} 张，剩下的没有生成。`
  return shown
}

function chatCharge(usage) {
  const input = Number(usage && (usage.prompt_tokens || usage.input_tokens)) || 0
  const output = Number(usage && (usage.completion_tokens || usage.output_tokens)) || 0
  if (!input && !output) return null
  return {
    yuan: (input * CHAT_INPUT_YUAN + output * CHAT_OUTPUT_YUAN) / 1000000,
    basis: "用量",
    billNote: `输入 ${input}，输出 ${output}`,
  }
}

function chatFailure(status, body) {
  let message = ""
  try { message = JSON.parse(body).error.message || "" } catch { message = "" }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 404 || /has not activated/i.test(message)) return "Doubao-Seed-2.1-turbo 还没开通。到方舟控制台开通后再聊。"
  if (status === 429) return "聊得太频繁了。过一会儿再发。"
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "这次没有回上话。可以再发一次。"
}

function messageText(message) {
  const content = message && message.content
  if (typeof content === "string") return content.trim()
  if (!Array.isArray(content)) return ""
  return content.map((part) => (part && part.type === "text" ? part.text : "")).join("").trim()
}

async function generateFreeChat(dir, chat, turn, images) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来聊。")
  const files = dir ? images.map((rel) => fileInside(dir, rel)).filter(Boolean) : []
  const messages = [{
    role: "system",
    content: "你在和用户聊天。用中文直接回答。这一次只回复文字。",
  }]
  for (const item of chat.turns.filter((item) => item.kind === "chat" && item.reply && item.id !== turn.id).slice(-16)) {
    messages.push({ role: "user", content: item.text })
    messages.push({ role: "assistant", content: item.reply })
  }
  const current = files.length
    ? files.map((file) => ({ type: "image_url", image_url: { url: dataUrlFromFile(file) } })).concat([{ type: "text", text: turn.text }])
    : turn.text
  messages.push({ role: "user", content: current })
  return trackRemote({
    name: "自由聊天",
    model: CHAT_MODEL,
    url: CHAT_URL,
    sent: {
      prompt: turn.text,
      kind: "纯聊天",
      images: files.map((file) => ({ label: "附图", url: frameUrl(file) })),
    },
  }, async (patch) => {
    let response
    try {
      response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: CHAT_MODEL,
          thinking: { type: "disabled" },
          max_tokens: 4096,
          messages,
        }),
        signal: AbortSignal.timeout(60000),
      })
    } catch (error) {
      if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("这一句等太久了。可以再发一次。")
      }
      throw new Error("没有连上聊天模型。检查一下网络后再试。")
    }
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error(chatFailure(response.status, body))
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("这次没有回上话。可以再发一次。") }
    const reply = messageText(payload && payload.choices && payload.choices[0] && payload.choices[0].message).slice(0, 8000)
    if (!reply) throw new Error("这次没有回上话。可以再发一次。")
    const spent = chatCharge(payload && payload.usage)
    patch(spent || { yuan: 0, basis: "未计费", billNote: "接口没返回用量" })
    patch({ detail: "已经回上话" })
    patchTurn(turn.id, { reply, status: "" })
    return present(readBook())
  })
}

async function generateFree(input) {
  const book = readBook()
  const state = activeChat(book)
  const kind = input && input.kind === "image" ? "image" : input && input.kind === "chat" ? "chat" : "video"
  const text = String(input && input.text || "").trim().slice(0, 2000)
  if (!text) throw new Error(kind === "chat" ? "先写下想说的话。" : "先写下想生成什么。")
  const needsJob = kind !== "chat" || (Array.isArray(input && input.images) && input.images.length) || state.jobId
  const id = needsJob ? ensureJob(state, book) : ""
  const dir = id ? resolveJob(id) : ""
  const seconds = LENGTHS.includes(Number(input && input.seconds)) ? Number(input.seconds) : state.seconds
  const videoRatio = RATIOS.includes(input && input.ratio) ? input.ratio : (RATIOS.includes(state.ratio) ? state.ratio : "9:16")
  const imageRatio = input && Object.prototype.hasOwnProperty.call(input, "imageRatio")
    ? (RATIOS.includes(input.imageRatio) ? input.imageRatio : "")
    : readImageRatio(state)
  const ratio = kind === "image" ? imageRatio : videoRatio
  const resolution = RESOLUTIONS.includes(input && input.resolution) ? input.resolution : (RESOLUTIONS.includes(state.resolution) ? state.resolution : "720p")
  const tier = TIERS.includes(input && input.tier) ? input.tier : state.tier
  const count = COUNTS.includes(Number(input && input.count)) ? Number(input.count) : state.count
  const kept = (rel) => {
    const file = String(rel || "").trim()
    return file && fileInside(dir, file) ? file : ""
  }
  const firstFrame = kind === "video" ? kept(input && input.firstFrame) : ""
  const lastFrame = kind === "video" ? kept(input && input.lastFrame) : ""
  const skip = new Set([firstFrame, lastFrame].filter(Boolean))
  const images = (Array.isArray(input && input.images) ? input.images : []).slice(0, kind === "video" ? VIDEO_REFS : IMAGE_REFS).map((rel) => String(rel || "").trim()).filter((rel) => dir && fileInside(dir, rel) && !skip.has(rel))
  const turn = {
    id: `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    text,
    reply: "",
    images,
    firstFrame,
    lastFrame,
    result: "",
    results: [],
    tier,
    count: kind === "image" ? count : 1,
    taskId: "",
    seconds: kind === "video" ? seconds : 0,
    ratio: kind === "chat" ? "" : ratio,
    resolution: kind === "video" ? resolution : "",
    createdAt: new Date().toISOString(),
    status: "running",
  }
  activeTurns.add(turn.id)
  state.kind = kind
  state.seconds = seconds
  if (kind === "image") state.imageRatio = imageRatio
  else if (kind === "video") state.ratio = videoRatio
  if (kind === "video") state.resolution = resolution
  state.tier = tier
  state.count = count
  if (!state.title) state.title = titleFrom(text)
  state.draft = { text: "", images: [], firstFrame: "", lastFrame: "" }
  state.updatedAt = new Date().toISOString()
  state.turns.push(turn)
  state.turns = state.turns.slice(-40)
  writeBook(book)
  try {
    if (kind === "chat") return await generateFreeChat(dir, state, turn, images)
    if (kind === "image") return await generateFreeImage(dir, turn, images, ratio, tier, count)
    const created = await generateFilm(id, {
      prompt: promptFor(text, images, { first: firstFrame, last: lastFrame }),
      refs: images.map((rel) => ({ type: "job", path: rel, label: "参考", detail: "参考图" })),
      firstFrame,
      lastFrame,
      duration: seconds,
      ratio,
      resolution,
      name: "纯生成视频",
      version: text.replace(/\s+/g, " ").slice(0, 24),
      wait: false,
    })
    patchTurn(turn.id, { taskId: created.id, status: "" })
    return present(readBook())
  } catch (error) {
    const fresh = readBook()
    for (const chat of fresh.chats) {
      const saved = chat.turns.find((item) => item.id === turn.id)
      if (!saved || saved.status !== "running") continue
      saved.status = "failed"
      saved.error = String(error && error.message || "这次生成中断了。").replace(/\s+\n/g, "\n").trim().slice(0, 800)
      writeBook(fresh)
      break
    }
    throw error
  } finally {
    activeTurns.delete(turn.id)
  }
}

function openFreeImageInScript(input) {
  const book = readBook()
  const state = activeChat(book)
  const dir = state.jobId ? resolveJob(state.jobId) : ""
  const rel = String(input && input.path || "").trim()
  const abs = dir && fileInside(dir, rel)
  if (!abs) throw new Error("这张图已经不在了。")
  const created = createBlankJob("视频创作")
  const nextDir = resolveJob(created.id)
  if (!nextDir) throw new Error("视频创作没有建起来。")
  const refs = path.join(nextDir, "refs")
  fs.mkdirSync(refs, { recursive: true })
  const ext = path.extname(abs).toLowerCase() || ".png"
  const dest = path.join(refs, `material-${Date.now().toString(36)}${ext}`)
  fs.copyFileSync(abs, dest)
  const imageRel = path.relative(nextDir, dest).split(path.sep).join("/")
  const ratio = ["9:16", "16:9", "1:1"].includes(input && input.ratio) ? input.ratio : ""
  const scriptFile = path.join(nextDir, "script.json")
  const script = JSON.parse(fs.readFileSync(scriptFile, "utf8"))
  script.products = [{
    id: "product-1",
    name: "素材",
    note: "",
    ratio,
    image: imageRel,
    images: [imageRel],
  }]
  fs.writeFileSync(scriptFile, JSON.stringify(script, null, 2))
  return { id: created.id }
}

module.exports = { loadFree, saveFree, createFreeChat, openFreeChat, renameFreeChat, dropFreeChat, addFreeImages, generateFree, openFreeImageInScript }
