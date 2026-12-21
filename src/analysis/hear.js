const { spawn } = require("child_process")
const fs = require("fs")
const path = require("path")
const { arkModel } = require("../main/ark-models")
const { readSettings } = require("../main/settings-store")
const { trackRemote } = require("../main/remote-log")
const { textCharge } = require("../main/bill")

const HEAR_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const AUDIO_MODELS = [
  "doubao-seed-2-2-turbo-261215",
  "doubao-seed-2-1-lite-260915",
  "doubao-seed-evolving",
  "doubao-seed-2-0-lite-260428",
  "doubao-seed-2-0-mini-260428",
]
const AUDIO_YUAN_PER_MILLION = 45
const TEXT_YUAN_PER_MILLION = 3.2
const OUTPUT_YUAN_PER_MILLION = 16
const CHUNK_SECONDS = 60

function ffmpegBin() {
  return [
    "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
  ].find((file) => fs.existsSync(file)) || ""
}

function hearModel() {
  const selected = arkModel("language", "")
  if (AUDIO_MODELS.includes(selected)) return selected
  const settings = readSettings()
  const list = settings.arkCatalog && Array.isArray(settings.arkCatalog.language) ? settings.arkCatalog.language : []
  for (const id of AUDIO_MODELS) {
    if (list.some((item) => item && item.id === id && item.opened === true)) return id
  }
  return ""
}

function hearHint() {
  return "当前开通的文字模型听不了原片声音。到设置的方舟模型里开通能听音频的模型，例如 doubao-seed-2-1-lite 或 doubao-seed-2-2-turbo，再重新分析，说话情绪才会写进故事。"
}

function clock(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function cleanNote(value, limit) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit || 180)
}

function emptyHeard() {
  return { music: "", segments: [], model: "", error: "" }
}

function runFfmpeg(args) {
  const bin = ffmpegBin()
  if (!bin) return Promise.reject(new Error("这台电脑上没有找到能抽出声音的组件。"))
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] })
    let err = ""
    child.stderr.on("data", (chunk) => { err += chunk })
    child.on("error", reject)
    child.on("close", (code) => {
      if (code === 0) resolve()
      else reject(new Error(String(err || "").slice(-180) || "原片声音没有抽出来。"))
    })
  })
}

async function extractAudio(source, dest, start, duration) {
  const args = ["-y"]
  if (Number(start) > 0) args.push("-ss", String(start))
  args.push("-i", source)
  if (Number(duration) > 0) args.push("-t", String(duration))
  args.push("-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", dest)
  await runFfmpeg(args)
  if (!fs.existsSync(dest) || fs.statSync(dest).size < 64) throw new Error("原片声音没有抽出来。")
  return dest
}

function hearPrompt(lines, offset, span) {
  const rows = (lines || []).map((line, index) => {
    const start = Math.max(0, (Number(line.start) || 0) - offset)
    const end = Math.max(start, (Number(line.end) || start) - offset)
    const spoken = String(line.text || "").trim() || "没有人开口"
    return `${index + 1}. ${clock(start)}–${clock(end)} 口播：${spoken}`
  })
  return [
    "你在听一条短视频这一段原声。只根据听到的说话声，输出一个 JSON 对象，不要其他文字。不要分析背景音乐。",
    "segments：按下面每一段的时间各写一项。start 用这一段原来的开始秒数。",
    "emotion：这一段说话的语气和情绪，比如轻快安利、压低声音、着急、赞叹、平静讲解。没有人开口时，写场面听起来的情绪。",
    "tone：语速、音量、停顿。",
    '格式：{"segments":[{"start":0,"emotion":"","tone":""}]}',
    span ? `这一段音频从原片 ${clock(offset)} 开始，长约 ${Number(span).toFixed(1)} 秒。` : "",
    "下面是要对应的段落：",
    rows.join("\n") || "这一段没有单独的口播。",
  ].filter(Boolean).join("\n")
}

function parseHeard(text, lines, offset) {
  let raw = String(text || "").trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim()
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1)
  try {
    const data = JSON.parse(raw)
    const listed = Array.isArray(data && data.segments) ? data.segments : []
    const segments = (lines || []).map((line, index) => {
      const want = Number(line.start) || 0
      const hit = listed.find((item) => {
        const at = Number(item && item.start) || 0
        return Math.abs(at - want) < 0.35 || Math.abs(at + offset - want) < 0.35
      }) || listed[index] || {}
      return {
        start: want,
        emotion: cleanNote(hit.emotion, 80),
        tone: cleanNote(hit.tone, 80),
        music: "",
      }
    })
    return { music: "", segments }
  } catch {
    return { music: "", segments: [] }
  }
}

function arkFailure(status, body) {
  let message = ""
  try { message = JSON.parse(body).error.message || "" } catch { message = "" }
  if (status === 401 || status === 403) return "这把 Key 没有通过。到设置里核对一下。"
  if (status === 404 || /has not activated/i.test(message)) return "能听音频的模型还没开通。到方舟控制台开通后再分析。"
  if (status === 429) return "听原片太频繁了。过一会儿再试。"
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return "原片里的说话情绪没有听下来。"
}

async function hearClip(file, lines, key, model, offset, span) {
  const audio = fs.readFileSync(file).toString("base64")
  const prompt = hearPrompt(lines, offset, span)
  return trackRemote({
    name: "听原片声音",
    model,
    url: HEAR_URL,
    note: span ? `${clock(offset)} 起 ${Number(span).toFixed(1)} 秒` : "整条原片",
    sent: { prompt, audio: path.basename(file) },
  }, async (patch) => {
    const response = await fetch(HEAR_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        thinking: { type: "disabled" },
        max_tokens: 1200,
        messages: [{
          role: "user",
          content: [
            { type: "input_audio", input_audio: { data: audio, format: "wav" } },
            { type: "text", text: prompt },
          ],
        }],
      }),
      signal: AbortSignal.timeout(120000),
    })
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error(arkFailure(response.status, body))
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("原片里的说话情绪没有听下来。") }
    const text = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
    const spent = textCharge(payload && payload.usage)
    if (spent) patch(spent)
    const heard = parseHeard(text, lines, offset)
    patch({ detail: heard.segments.some((item) => item.emotion) ? "这一段的说话情绪听好了" : "这一段没有听出说话情绪" })
    return heard
  })
}

function linesInSpan(lines, from, to) {
  return (lines || []).filter((line) => {
    const start = Number(line.start) || 0
    const end = line.end == null ? start : Number(line.end) || start
    return end >= from - 0.05 && start < to + 0.05
  })
}

function mergeHeard(parts) {
  const segments = []
  for (const part of parts) {
    for (const item of part.segments || []) {
      const found = segments.find((entry) => Math.abs(entry.start - item.start) < 0.08)
      if (found) {
        if (!found.emotion && item.emotion) found.emotion = item.emotion
        if (!found.tone && item.tone) found.tone = item.tone
        continue
      }
      segments.push({ ...item, music: "" })
    }
  }
  return { music: "", segments }
}

function applyHeard(lines, heard) {
  const saved = Array.isArray(heard && heard.segments) ? heard.segments : []
  return (lines || []).map((line) => {
    const hit = saved.find((item) => Math.abs(Number(item.start) - Number(line.start)) < 0.08) || {}
    return {
      ...line,
      emotion: cleanNote(line.emotion || hit.emotion, 80),
      tone: cleanNote(line.tone || hit.tone, 80),
      music: "",
      filmMusic: "",
    }
  })
}

function estimateHearCost(duration, enabled) {
  if (!enabled) {
    return {
      calls: 0,
      yuan: 0,
      detail: hearHint(),
      breakdown: "听原片要另开通能听音频的模型。这一次只根据画面和口播的字写情绪。",
    }
  }
  const seconds = Math.max(1, Number(duration) || 1)
  const calls = Math.max(1, Math.ceil(seconds / CHUNK_SECONDS))
  const audioTokens = Math.ceil(seconds * 6.25)
  const textTokens = 400 * calls
  const outputTokens = 280 * calls
  const yuan = (audioTokens * AUDIO_YUAN_PER_MILLION + textTokens * TEXT_YUAN_PER_MILLION + outputTokens * OUTPUT_YUAN_PER_MILLION) / 1000000
  return {
    calls,
    yuan,
    detail: `还会听原片里的说话情绪，大约 ${calls} 次。`,
    breakdown: `听原片按音频理解估算：音频约每秒 6.25 token，输入 ${AUDIO_YUAN_PER_MILLION} 元/百万 token。实际以账单为准。`,
  }
}

async function hearFilm({ source, jobDir, lines, arkKey, duration, hasAudio, onStatus }) {
  const say = onStatus || (() => {})
  const key = String(arkKey || "").trim()
  const model = hearModel()
  if (!hasAudio) return { ...emptyHeard(), error: "这条片子没有声音。" }
  if (!model) return { ...emptyHeard(), error: hearHint() }
  if (!key) return { ...emptyHeard(), error: "设置里还没有方舟 API Key，这一步不听原片声音。" }
  const total = Math.max(0.4, Number(duration) || 0)
  const chunks = []
  if (total <= CHUNK_SECONDS + 5) chunks.push({ from: 0, span: total })
  else {
    for (let from = 0; from < total; from += CHUNK_SECONDS) {
      chunks.push({ from, span: Math.min(CHUNK_SECONDS, total - from) })
    }
  }
  const parts = []
  try {
    for (const [index, chunk] of chunks.entries()) {
      say({
        id: "story",
        label: "写故事和优缺点",
        model: true,
        ratio: chunks.length ? index / chunks.length * 0.2 : 0,
        detail: chunks.length > 1
          ? `正在听原片里的说话情绪（${index + 1}/${chunks.length}）。`
          : "正在听原片里的说话情绪。",
      })
      const dest = path.join(jobDir, chunks.length > 1 ? `hear-${index + 1}.wav` : "hear.wav")
      await extractAudio(source, dest, chunk.from, chunk.span)
      const piece = linesInSpan(lines, chunk.from, chunk.from + chunk.span)
      const heard = await hearClip(dest, piece.length ? piece : lines, key, model, chunk.from, chunk.span)
      parts.push(heard)
    }
    const merged = mergeHeard(parts)
    return { ...merged, model, error: "" }
  } catch (error) {
    return { ...emptyHeard(), model, error: (error && error.message) || "原片里的说话情绪没有听下来。" }
  }
}

module.exports = { hearModel, hearHint, hearFilm, applyHeard, estimateHearCost, parseHeard, extractAudio }
