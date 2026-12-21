const fs = require("fs")
const path = require("path")
const { execFileSync } = require("child_process")
const { readSettings } = require("./settings-store")
const { arkModel } = require("./ark-models")
const { resolveJob, fileInside, presentImage } = require("./files")
const { allowSource } = require("./protocol")
const { createBlankJob } = require("./script-store")
const { dataUrlFromFile } = require("./ark-images")
const { trackRemote } = require("./remote-log")
const { textCharge } = require("./bill")
const { filmTask } = require("./film-tasks")
const { generateFilm } = require("./ark-video")

const PROMPT_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const INPUT_YUAN_PER_MILLION = 3.2
const OUTPUT_YUAN_PER_MILLION = 16
const PIECES = [5, 15, 20, 25, 30]
const TOTALS = [10, 15, 30, 60, 90, 120]
const DEFAULT_RULES = [
  "传送带始终朝同一个方向转，不要中途反转。",
  "手拿起、放下要顺着上一个动作，不要拿回去重做。",
  "镜头像直播一样自然，包括手拿、放下的感觉，不要跳成另一场。",
  "场景的空间、陈设和光线按场景图，不要跑偏。",
  "产品的款式、颜色和造型按产品参考图，不要换成别的商品。",
].join("\n")

function pieceSeconds(value) {
  const seconds = Number(value)
  return PIECES.includes(seconds) ? seconds : 15
}

function totalSeconds(value) {
  const seconds = Number(value)
  return TOTALS.includes(seconds) ? seconds : 120
}

function planPath(dir) {
  return path.join(dir, "long.json")
}

function emptyPlan() {
  return {
    piece: 15,
    total: 120,
    action: "",
    rules: DEFAULT_RULES,
    story: "",
    beats: [],
    cut: "",
    judgedPiece: 0,
    reached: "",
    complete: "",
    pieces: [],
    scenes: [],
    products: [],
  }
}

function readPlan(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(planPath(dir), "utf8"))
    const plan = emptyPlan()
    plan.piece = pieceSeconds(data.piece)
    plan.total = totalSeconds(data.total)
    plan.action = String(data.action || "").slice(0, 2000)
    plan.rules = String(data.rules || DEFAULT_RULES).slice(0, 2000)
    plan.story = String(data.story || "").slice(0, 12000)
    plan.beats = (Array.isArray(data.beats) ? data.beats : []).slice(0, 80).map((item) => ({
      at: Math.max(0, Number(item && item.at) || 0),
      text: String(item && item.text || "").trim().slice(0, 500),
    })).filter((item) => item.text)
    plan.cut = String(data.cut || "").slice(0, 8000)
    plan.judgedPiece = pieceSeconds(data.judgedPiece) === Number(data.judgedPiece) ? Number(data.judgedPiece) : 0
    plan.reached = String(data.reached || "").slice(0, 500)
    plan.complete = String(data.complete || "").slice(0, 500)
    plan.pieces = (Array.isArray(data.pieces) ? data.pieces : []).slice(0, 40).map((item) => ({
      taskId: String(item && item.taskId || ""),
      seconds: pieceSeconds(item && item.seconds),
      sent: String(item && item.sent || "").slice(0, 8000),
    })).filter((item) => item.taskId)
    plan.scenes = cleanCards(data.scenes)
    plan.products = cleanCards(data.products)
    return plan
  } catch {
    return emptyPlan()
  }
}

function cleanCards(list) {
  return (Array.isArray(list) ? list : []).slice(0, 12).map((item) => ({
    id: String(item && item.id || "").slice(0, 40),
    name: String(item && item.name || "").trim().slice(0, 40),
    path: String(item && item.path || "").trim(),
  })).filter((item) => item.id && item.path)
}

function writePlan(dir, plan) {
  fs.writeFileSync(planPath(dir), JSON.stringify(plan, null, 2))
}

function jobDir(id) {
  const dir = resolveJob(id)
  if (!dir) throw new Error("找不到这次长视频。")
  if (!fs.existsSync(planPath(dir))) throw new Error("这不是一条长视频。")
  return dir
}

function showCard(dir, item) {
  const image = presentImage(dir, item.path)
  if (!image) return null
  return { id: item.id, name: item.name, path: image.path, url: image.url }
}

function openingSlice(plan, seconds) {
  const piece = pieceSeconds(seconds == null ? plan.piece : seconds)
  const beats = plan.beats.filter((item) => item.at < piece)
  const picked = (beats.length ? beats : plan.beats.slice(0, 1)).map((item) => item.text)
  return picked.join("\n") || plan.story
}

function needsJudge(plan) {
  if (!plan.pieces.length) return false
  return plan.judgedPiece !== plan.piece
}

function present(dir, plan) {
  const last = plan.pieces[plan.pieces.length - 1]
  const task = last ? filmTask(last.taskId) : null
  return {
    piece: plan.piece,
    total: plan.total,
    pieces: PIECES,
    totals: TOTALS,
    action: plan.action,
    rules: plan.rules,
    story: plan.story,
    cut: plan.pieces.length ? plan.cut : (plan.cut || openingSlice(plan)),
    reached: plan.reached,
    complete: plan.complete,
    needsJudge: needsJudge(plan),
    doneCount: plan.pieces.length,
    last: task ? {
      id: task.id,
      status: task.status,
      label: task.label,
      seconds: last.seconds,
    } : null,
    scenes: plan.scenes.map((item) => showCard(dir, item)).filter(Boolean),
    products: plan.products.map((item) => showCard(dir, item)).filter(Boolean),
  }
}

function createLongJob(name) {
  const job = createBlankJob(name)
  const dir = resolveJob(job.id)
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  record.long = true
  fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(record, null, 2))
  const plan = emptyPlan()
  writePlan(dir, plan)
  syncScript(dir, plan)
  return { id: job.id, ...present(dir, plan) }
}

function loadLong(id) {
  const dir = jobDir(id)
  return { id, ...present(dir, readPlan(dir)) }
}

function saveLong(id, patch) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  const input = patch && typeof patch === "object" ? patch : {}
  if (input.piece != null) {
    const next = pieceSeconds(input.piece)
    const previous = openingSlice(plan, plan.piece)
    const untouched = !plan.pieces.length && (!plan.cut || plan.cut === previous)
    plan.piece = next
    if (untouched && plan.story) plan.cut = openingSlice(plan, next)
  }
  if (input.total != null) plan.total = totalSeconds(input.total)
  if (typeof input.action === "string") plan.action = input.action.slice(0, 2000)
  if (typeof input.rules === "string") plan.rules = input.rules.slice(0, 2000)
  if (typeof input.cut === "string") plan.cut = input.cut.slice(0, 8000)
  writePlan(dir, plan)
  return { id, ...present(dir, plan) }
}

function uniqueCardName(plan, wanted) {
  const used = new Set([...plan.scenes, ...plan.products].map((item) => item.name))
  if (!used.has(wanted)) return wanted
  let count = 2
  while (used.has(`${wanted}${count}`)) count += 1
  return `${wanted}${count}`
}

function addLongImages(id, kind, images) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  const key = kind === "scene" ? "scenes" : "products"
  const noun = kind === "scene" ? "场景" : "产品"
  for (const image of Array.isArray(images) ? images : []) {
    const rel = String(image && image.path || "").trim()
    if (!rel || !fileInside(dir, rel)) continue
    if (plan[key].some((item) => item.path === rel)) continue
    plan[key].push({
      id: `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: uniqueCardName(plan, noun),
      path: rel,
    })
  }
  writePlan(dir, plan)
  syncScript(dir, plan)
  return { id, ...present(dir, plan) }
}

function dropLongImage(id, imageId) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  const target = String(imageId || "")
  plan.scenes = plan.scenes.filter((item) => item.id !== target)
  plan.products = plan.products.filter((item) => item.id !== target)
  writePlan(dir, plan)
  syncScript(dir, plan)
  return { id, ...present(dir, plan) }
}

function syncScript(dir, plan) {
  let draft = { characters: [], scenes: [], products: [], segments: [] }
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"))
    if (saved && typeof saved === "object") draft = saved
  } catch { /* 新建时还没有稿 */ }
  const card = (item, note) => ({
    id: item.id,
    name: item.name,
    note,
    image: item.path,
    images: [item.path],
  })
  draft.characters = Array.isArray(draft.characters) ? draft.characters : []
  draft.segments = Array.isArray(draft.segments) && draft.segments.length
    ? draft.segments
    : [{ id: "seg-0-0", start: 0, end: null, script: "", story: "", visual: "", images: [] }]
  draft.scenes = plan.scenes.map((item) => card(item, "整个场景的样子。空间、陈设和光线按这张来。"))
  draft.products = plan.products.map((item) => card(item, "产品参考图。款式、颜色和造型按这张来。"))
  fs.writeFileSync(path.join(dir, "script.json"), JSON.stringify(draft, null, 2))
}

function textTokens(text) {
  let count = 0
  for (const char of String(text || "")) count += /[\u3400-\u9fff]/.test(char) ? 1 : 0.25
  return Math.ceil(count)
}

function formatYuan(yuan) {
  if (!Number.isFinite(yuan) || yuan <= 0) return "0 元"
  if (yuan < 0.01) return "不到 0.01 元"
  return `${yuan.toFixed(2)} 元`
}

function yuanFor(inputTokens, outputTokens) {
  return (inputTokens * INPUT_YUAN_PER_MILLION + outputTokens * OUTPUT_YUAN_PER_MILLION) / 1000000
}

function namedList(plan) {
  const scenes = plan.scenes.map((item) => item.name).filter(Boolean)
  const products = plan.products.map((item) => item.name).filter(Boolean)
  return { scenes, products }
}

function estimateLongStory(id) {
  const plan = readPlan(jobDir(id))
  if (!plan.action.trim()) throw new Error("先写下想要的动作。")
  const images = plan.scenes.length + plan.products.length
  const inputTokens = 900 + textTokens(plan.action) + textTokens(plan.rules) + images * 1600
  const outputTokens = 800 + Math.round(plan.total * 8)
  return { money: formatYuan(yuanFor(inputTokens, outputTokens)), yuan: yuanFor(inputTokens, outputTokens) }
}

function parseJson(text, fail) {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error(fail)
  try { return JSON.parse(raw.slice(start, end + 1)) } catch { throw new Error(fail) }
}

async function askText(key, messages, tokens, images) {
  let response
  try {
    response = await fetch(PROMPT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: arkModel("language", "doubao-seed-2-0-pro-260215"),
        thinking: { type: "disabled" },
        max_tokens: tokens,
        messages,
      }),
      signal: AbortSignal.timeout(90000),
    })
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) throw new Error("文字模型超时了。可以再试一次。")
    throw new Error("没有连上文字模型。检查一下网络后再试。")
  }
  const body = await response.text()
  if (!response.ok) throw new Error("故事没有写出来。可以再试一次。")
  let payload
  try { payload = JSON.parse(body) } catch { throw new Error("故事没有写出来。可以再试一次。") }
  const content = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
  return { content: String(content || ""), spent: textCharge(payload && payload.usage), status: response.status, images }
}

function storyMessages(plan, dir) {
  const names = namedList(plan)
  const system = [
    "你在为一条长视频写画面故事。只输出 JSON，不要解释。",
    "格式：{\"story\":\"整段故事\",\"beats\":[{\"at\":0,\"text\":\"这一小段画面\"}]}",
    `整段大约 ${plan.total} 秒。beats 按时间排，at 是从 0 开始的秒数，每 5 秒左右一块，最后一块接近 ${plan.total} 秒。`,
    "每一块只写一件能看完的动作，方便之后按 5 秒、15 秒或 30 秒切开。",
    "写成直播里的自然镜头：手拿起、放下要有过程，不要跳切，不要换场。",
    "默认不要写口播和旁白。用户如果明确要求说话，再把那句口语单独写进对应的块。",
    "不要编造疗效，也不要添用户没说的承诺。",
    names.products.length ? `产品参考图叫 ${names.products.join("、")}。故事里用 @名称 点它们。` : "这次没有产品参考图。不要编一个不存在的商品名。",
    names.scenes.length ? `场景图叫 ${names.scenes.join("、")}。故事里用 @名称 点拍摄地点。` : "这次没有场景图。不要编一个具体房间的名字。",
    "下面这些规则整段都要守住，写进动作里，不要在故事末尾再复述一遍规则：",
    plan.rules,
  ].join("\n")
  const content = [{ type: "text", text: `想要的动作：\n${plan.action}` }]
  const shots = []
  for (const item of [...plan.products, ...plan.scenes]) {
    const file = fileInside(dir, item.path)
    if (!file) continue
    allowSource(file)
    content.push({ type: "image_url", image_url: { url: dataUrlFromFile(file) } })
    shots.push(item.name)
  }
  return { system, content, shots }
}

async function writeLongStory(id) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  if (!plan.action.trim()) throw new Error("先写下想要的动作。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来写。")
  const built = storyMessages(plan, dir)
  return trackRemote({
    name: "长视频故事",
    model: arkModel("language", "doubao-seed-2-0-pro-260215"),
    url: PROMPT_URL,
    note: `大约 ${plan.total} 秒，${built.shots.length} 张图`,
    sent: { prompt: plan.action },
  }, async (patch) => {
    const asked = await askText(key, [
      { role: "system", content: built.system },
      { role: "user", content: built.content },
    ], Math.min(8000, 1200 + plan.total * 12), built.shots)
    patch({ status: asked.status })
    patch(asked.spent || { yuan: estimateLongStory(id).yuan, basis: "估算", billNote: "接口没返回用量，按估算记下" })
    const data = parseJson(asked.content, "故事没有写出来。可以再试一次。")
    const story = String(data.story || "").trim()
    const beats = (Array.isArray(data.beats) ? data.beats : []).map((item) => ({
      at: Math.max(0, Math.min(plan.total, Number(item && item.at) || 0)),
      text: String(item && item.text || "").trim(),
    })).filter((item) => item.text).slice(0, 80)
    if (!story || !beats.length) throw new Error("故事没有写出来。可以再试一次。")
    plan.story = story
    plan.beats = beats
    plan.cut = openingSlice(plan)
    plan.judgedPiece = 0
    plan.reached = ""
    plan.complete = ""
    plan.pieces = []
    writePlan(dir, plan)
    patch({ detail: `写好了大约 ${plan.total} 秒的故事` })
    return { id, ...present(dir, plan) }
  })
}

function estimateLongJudge(id) {
  const plan = readPlan(jobDir(id))
  if (!plan.pieces.length) throw new Error("还没有生成过一段。")
  const inputTokens = 700 + textTokens(plan.story) + textTokens(plan.cut) + 1600
  const outputTokens = 500
  return { money: formatYuan(yuanFor(inputTokens, outputTokens)), yuan: yuanFor(inputTokens, outputTokens) }
}

function ffmpegBin() {
  return ["/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].find((file) => fs.existsSync(file)) || ""
}

function grabTail(video, dest) {
  const bin = ffmpegBin()
  if (!bin) throw new Error("这台电脑还没装好 FFmpeg，截不到最后一帧。")
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  execFileSync(bin, ["-y", "-sseof", "-0.08", "-i", video, "-frames:v", "1", "-q:v", "2", dest], { timeout: 20000, stdio: "ignore" })
  if (!fs.existsSync(dest) || !fs.statSync(dest).size) throw new Error("最后一帧没有截下来。可以再试一次。")
}

function readyVideo(task) {
  if (!task) return ""
  return [task.plain, task.video].find((file) => file && fs.existsSync(file)) || ""
}

async function judgeLong(id) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  const last = plan.pieces[plan.pieces.length - 1]
  if (!last) throw new Error("还没有生成过一段。")
  const task = filmTask(last.taskId)
  const video = readyVideo(task)
  if (!video) throw new Error("这一段还没好。好了再看它讲到哪。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来看。")
  const frameAbs = path.join(dir, "refs", `long-tail-${task.id}.jpg`)
  grabTail(video, frameAbs)
  allowSource(frameAbs)
  const system = [
    "你在看一条长视频刚生成的最后一帧，判断故事演到哪了。只输出 JSON，不要解释。",
    "格式：{\"reached\":\"这一帧实际停在什么动作\",\"complete\":\"这一段完整还是停在半截\",\"remaining\":\"还没演的故事\"}",
    `这一段设定是 ${last.seconds} 秒。图是它的最后一帧。`,
    "remaining 只保留还没演到的情节，已经出现在最后一帧里的动作删掉，不要重写一遍。",
    "如果最后一帧停在半截，remaining 从这半截动作接着写，不要退回去重做。",
    "如果整段故事都演完了，remaining 用空字符串。",
    `下一段打算用 ${plan.piece} 秒。remaining 仍然写完所有还没演的故事，不要只截成 ${plan.piece} 秒。`,
    "传送带这类一直在动的东西，要按最后一帧里已经形成的方向接着说，不要写成反方向。",
  ].join("\n")
  const user = [
    "这一段交给模型的故事：",
    last.sent || "（没有记下）",
    "",
    "整条原来的故事：",
    plan.story,
  ].join("\n")
  return trackRemote({
    name: "长视频衔接",
    model: arkModel("language", "doubao-seed-2-0-pro-260215"),
    url: PROMPT_URL,
    note: `看 ${last.seconds} 秒这一段讲到哪，下一段按 ${plan.piece} 秒接`,
    sent: { prompt: user },
  }, async (patch) => {
    const asked = await askText(key, [
      { role: "system", content: system },
      { role: "user", content: [
        { type: "text", text: user },
        { type: "image_url", image_url: { url: dataUrlFromFile(frameAbs) } },
      ] },
    ], 1200, [frameAbs])
    patch({ status: asked.status })
    patch(asked.spent || { yuan: estimateLongJudge(id).yuan, basis: "估算", billNote: "接口没返回用量，按估算记下" })
    const data = parseJson(asked.content, "没有看出讲到哪。可以再试一次。")
    plan.reached = String(data.reached || "").trim().slice(0, 500)
    plan.complete = String(data.complete || "").trim().slice(0, 500)
    plan.cut = String(data.remaining || "").trim().slice(0, 8000)
    plan.judgedPiece = plan.piece
    writePlan(dir, plan)
    patch({ detail: plan.cut ? "下一段从还没演的地方接" : "这条故事已经演完" })
    return { id, ...present(dir, plan) }
  })
}

function pieceText(plan) {
  const text = String(plan.pieces.length ? plan.cut : (plan.cut || openingSlice(plan))).trim()
  if (!text) throw new Error(plan.pieces.length ? "上一段的故事已经演完。" : "先写成整段故事。")
  if (needsJudge(plan)) throw new Error("时长改过了。先按现在的时长看上一段讲到哪。")
  return text
}

function imageNotes(plan, tailPath) {
  const pool = [
    ...plan.products.map((item) => ({ ...item, kind: "产品" })),
    ...plan.scenes.map((item) => ({ ...item, kind: "场景" })),
  ]
  const room = tailPath ? 9 : 10
  const images = pool.length <= room ? pool.slice() : (() => {
    const next = pool.slice()
    for (let index = next.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1))
      const hold = next[index]
      next[index] = next[swap]
      next[swap] = hold
    }
    return next.slice(0, room)
  })()
  if (tailPath) images.push({ name: "上一镜", path: tailPath, kind: "上一镜" })
  const notes = images.map((item, index) => {
    const mark = `@图像${index + 1}`
    if (item.kind === "上一镜") return `${mark} 作为第一帧。它是上一段的最后一帧，不是产品图，也不是场景图。从这一帧接着往下，已经在动的东西保持原来的方向，不要反转。`
    if (item.kind === "场景") return `${mark} 是场景「${item.name}」。这是整个场景的样子，空间、陈设和光线按这张来，不要跑偏，也不要当成商品。`
    return `${mark} 是产品「${item.name}」的参考图。款式、颜色和造型按这张来，不要换成别的商品。`
  })
  return { images, notes }
}

async function generateLongPiece(id) {
  const dir = jobDir(id)
  const plan = readPlan(dir)
  let last = plan.pieces[plan.pieces.length - 1]
  if (last && !readyVideo(filmTask(last.taskId))) {
    const task = filmTask(last.taskId)
    const dead = task && ["failed", "cancelled", "expired"].includes(task.status)
    if (!dead) throw new Error("上一段还没好。好了再接下一段。")
    plan.pieces.pop()
    plan.judgedPiece = plan.piece
    last = plan.pieces[plan.pieces.length - 1]
  }
  const sent = pieceText(plan)
  let tailPath = ""
  if (last) {
    const video = readyVideo(filmTask(last.taskId))
    const frameAbs = path.join(dir, "refs", `long-tail-${last.taskId}.jpg`)
    if (!fs.existsSync(frameAbs)) grabTail(video, frameAbs)
    tailPath = path.relative(dir, frameAbs).split(path.sep).join("/")
  }
  const { images, notes } = imageNotes(plan, tailPath)
  if (!images.length) throw new Error("先放上场景图或产品参考图。")
  const lines = [
    `这一段大约 ${plan.piece} 秒。不要念稿，不要配旁白。按正在发生的动作轻轻带出自然声音，比如拿起、放下、传送带运转。`,
    "一直守住：",
    plan.rules.trim(),
    last ? "前面的情节已经演过了。这一段只接下面还没演的故事，不要把演过的再演一遍。" : "这是整条的第一段。只演下面这些里放得下的开头，后面的先别演。",
    `只演这一段 ${plan.piece} 秒里能自然做完的部分，到一个停顿就停。`,
    "",
    "这一段要演：",
    sent,
    "",
    ...notes,
  ]
  const prompt = lines.join("\n")
  const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
  const created = await generateFilm(id, {
    prompt,
    refs: images.map((item) => ({
      type: "job",
      path: item.path,
      label: item.name,
      detail: item.kind,
    })),
    ratio: "9:16",
    duration: plan.piece,
    resolution: "720p",
    name: String(record.name || "").trim() || "长视频",
    version: `第 ${plan.pieces.length + 1} 段`,
    seedPath: (plan.products[0] && plan.products[0].path) || (plan.scenes[0] && plan.scenes[0].path) || "",
    parentId: last ? last.taskId : "",
    wait: false,
  })
  plan.pieces.push({ taskId: created.id, seconds: plan.piece, sent })
  plan.judgedPiece = 0
  writePlan(dir, plan)
  return { id: created.id, ...present(dir, plan) }
}

module.exports = {
  createLongJob,
  loadLong,
  saveLong,
  addLongImages,
  dropLongImage,
  estimateLongStory,
  writeLongStory,
  estimateLongJudge,
  judgeLong,
  generateLongPiece,
}
