const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawn, spawnSync } = require("child_process")

const FFMPEG = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg"
const FFPROBE = "/opt/homebrew/bin/ffprobe"
const WHISPER = "/opt/homebrew/bin/whisper-cli"
const FONTS = "/System/Library/Fonts"

function speechLines(prompt) {
  const text = String(prompt || "")
  const take = (pattern) => [...text.matchAll(pattern)].map((match) => match[1].trim()).filter(Boolean)
  const spoken = take(/台词[：:]\s*\{([^{}]+)\}/g)
  if (spoken.length) return spoken
  const quoted = take(/话术[：:]\s*[“"]([^”"]+)[”"]/g)
  if (quoted.length) return quoted
  return take(/字幕[：:]\s*【([^】]+)】/g)
}

function probe(file) {
  const result = spawnSync(FFPROBE, [
    "-v", "error",
    "-show_entries", "format=duration:stream=width,height,codec_type",
    "-of", "json",
    file,
  ], { encoding: "utf8" })
  if (result.status !== 0) throw new Error("字幕没有印上。这条片子读不到。")
  const data = JSON.parse(result.stdout || "{}")
  const video = (data.streams || []).find((item) => item.codec_type === "video") || {}
  const duration = Number(data.format && data.format.duration) || 0
  const width = Number(video.width) || 720
  const height = Number(video.height) || 1280
  if (!duration) throw new Error("字幕没有印上。这条片子读不到。")
  return { duration, width, height }
}

function normalizeSpeech(text) {
  return String(text || "").replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "")
}

function whisperModel() {
  const home = os.homedir()
  const candidates = [
    path.join(home, ".cache/hyperframes/whisper/models/ggml-small.bin"),
    path.join(home, ".cache/hyperframes/whisper/models/ggml-medium.bin"),
    path.join(home, ".cache/whisper-cpp-models/ggml-base.bin"),
  ]
  return candidates.find((file) => fs.existsSync(file)) || ""
}

function stampSeconds(clock) {
  const parts = String(clock || "").split(":")
  if (parts.length < 2) return Number(clock) || 0
  const seconds = Number(parts.pop())
  const minutes = Number(parts.pop())
  const hours = Number(parts.pop() || 0)
  return hours * 3600 + minutes * 60 + seconds
}

function readWhisperText(text, duration) {
  const segments = []
  const pattern = /\[(\d+:\d+:\d+(?:\.\d+)?)\s+-->\s+(\d+:\d+:\d+(?:\.\d+)?)\]\s*(.*)/g
  for (const match of String(text || "").matchAll(pattern)) {
    const start = stampSeconds(match[1])
    const end = stampSeconds(match[2])
    const line = match[3].trim()
    if (!line || !(end > start) || start > duration + 0.4) continue
    segments.push({ start, end: Math.min(end, duration), text: line })
  }
  return segments.sort((a, b) => a.start - b.start)
}

function runWhisper(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(WHISPER, args)
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk) => { stdout += chunk.toString() })
    child.stderr.on("data", (chunk) => { stderr += chunk.toString() })
    child.on("error", reject)
    child.on("close", (status) => resolve({ status, stdout, stderr }))
  })
}

function runFfmpeg(args, onTime) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-nostats", "-progress", "pipe:1", ...args])
    let stderr = ""
    let pending = ""
    child.stdout.on("data", (chunk) => {
      pending += chunk.toString()
      const lines = pending.split("\n")
      pending = lines.pop() || ""
      for (const line of lines) {
        const match = line.match(/^out_time_ms=(\d+)/)
        if (match && typeof onTime === "function") onTime(Number(match[1]) / 1000000)
      }
    })
    child.stderr.on("data", (chunk) => { stderr += chunk.toString() })
    child.on("error", reject)
    child.on("close", (status) => resolve({ status, stderr }))
  })
}

async function hearSpeech(file, duration, onTime) {
  const model = whisperModel()
  if (!model || !fs.existsSync(WHISPER)) return []
  const wav = path.join(os.tmpdir(), `pianxi-hear-${Date.now().toString(36)}.wav`)
  try {
    const audio = await runFfmpeg(["-y", "-i", file, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav], onTime)
    if (audio.status !== 0 || !fs.existsSync(wav)) return []
    const result = await runWhisper(["-m", model, "-l", "zh", "-f", wav, "-np"])
    if (result.status !== 0) return []
    return readWhisperText(`${result.stdout}\n${result.stderr}`, duration)
  } catch {
    return []
  } finally {
    fs.rmSync(wav, { force: true })
  }
}

async function speechSpans(file, duration, onTime) {
  const result = await runFfmpeg([
    "-i", file,
    "-af", "silencedetect=noise=-32dB:d=0.28",
    "-f", "null",
    "-",
  ], onTime)
  const log = `${result.stderr || ""}\n${result.stdout || ""}`
  const silences = []
  let start = null
  for (const line of log.split("\n")) {
    const began = line.match(/silence_start:\s*([0-9.]+)/)
    const ended = line.match(/silence_end:\s*([0-9.]+)/)
    if (began) start = Number(began[1])
    if (ended && start != null) {
      silences.push([start, Number(ended[1])])
      start = null
    }
  }
  const spans = []
  let cursor = 0
  for (const [from, to] of silences) {
    if (from - cursor > 0.18) spans.push({ start: cursor, end: from })
    cursor = Math.max(cursor, to)
  }
  if (duration - cursor > 0.18) spans.push({ start: cursor, end: duration })
  return spans.length ? spans : [{ start: 0.15, end: Math.max(0.6, duration - 0.15) }]
}

function placeLines(lines, spans) {
  if (!spans.length) return []
  const weights = lines.map((line) => Math.max(1, line.length))
  const speech = spans.reduce((sum, span) => sum + (span.end - span.start), 0)
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0)
  const cues = []
  let spanIndex = 0
  let cursor = spans[0].start
  const last = spans[spans.length - 1]
  for (let index = 0; index < lines.length; index += 1) {
    if (spanIndex >= spans.length) {
      cues.push({ start: Math.max(last.start, last.end - 0.4), end: last.end, text: lines[index] })
      continue
    }
    let need = Math.max(0.45, speech * weights[index] / weightSum)
    const start = cursor < spans[spanIndex].start ? spans[spanIndex].start : cursor
    cursor = start
    while (need > 0.04 && spanIndex < spans.length) {
      const span = spans[spanIndex]
      if (cursor < span.start) cursor = span.start
      if (cursor >= span.end - 0.02) {
        spanIndex += 1
        continue
      }
      const room = span.end - cursor
      if (room >= need) {
        cursor += need
        need = 0
      } else {
        need -= room
        spanIndex += 1
        cursor = spans[spanIndex] ? spans[spanIndex].start : span.end
      }
    }
    cues.push({
      start,
      end: Math.min(spans[spans.length - 1].end, Math.max(start + 0.4, cursor)),
      text: lines[index],
    })
  }
  return cues
}

function assTime(seconds) {
  const safe = Math.max(0, seconds)
  const whole = Math.floor(safe)
  const cs = Math.min(99, Math.round((safe - whole) * 100))
  const hh = Math.floor(whole / 3600)
  const mm = Math.floor((whole % 3600) / 60)
  const ss = whole % 60
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs).padStart(2, "0")}`
}

function assText(text) {
  return String(text || "").replace(/[{}\\]/g, "").replace(/\r?\n/g, "")
}

const END_PUNCTUATION = /[，。！？、；：,.!?;:“”"''「」『』（）()[\]…—\-·~～]+$/u

function splitDisplay(text, perLine) {
  const clean = assText(text).replace(/\s+/g, "")
  if (!clean) return []
  const width = Math.max(8, perLine)
  const clauses = clean.split(/(?<=[。！？!?，,、；;])/u).map((part) => part.trim()).filter(Boolean)
  const lines = []
  for (const piece of clauses.length ? clauses : [clean]) {
    const body = piece.replace(END_PUNCTUATION, "")
    if (!body) continue
    const chunks = []
    for (let index = 0; index < body.length; index += width) chunks.push(body.slice(index, index + width))
    if (chunks.length > 1 && [...chunks[chunks.length - 1]].length <= 1) {
      const prev = chunks[chunks.length - 2]
      chunks[chunks.length - 2] = prev.slice(0, -1)
      chunks[chunks.length - 1] = prev.slice(-1) + chunks[chunks.length - 1]
    }
    lines.push(...chunks.filter(Boolean))
  }
  return lines
}

function speechClock(text, segments) {
  const spoken = []
  for (const segment of segments) {
    const body = normalizeSpeech(segment.text)
    if (!body) continue
    const span = Math.max(0.01, segment.end - segment.start)
    for (let index = 0; index < body.length; index += 1) {
      spoken.push({ ch: body[index], time: segment.start + span * index / body.length })
    }
  }
  if (spoken.length < 4) return null
  const times = new Array(text.length)
  let heard = 0
  let last = spoken[0].time
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index]
    if (!/[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) {
      times[index] = last
      continue
    }
    if (heard >= spoken.length) {
      times[index] = last
      continue
    }
    let found = -1
    const limit = Math.min(spoken.length, heard + 5)
    for (let cursor = heard; cursor < limit; cursor += 1) {
      if (spoken[cursor].ch === ch) {
        found = cursor
        break
      }
    }
    if (found >= 0) {
      last = spoken[found].time
      heard = found + 1
    } else {
      let upcoming = ""
      for (let next = index + 1; next < text.length; next += 1) {
        if (/[\u4e00-\u9fffA-Za-z0-9]/.test(text[next])) {
          upcoming = text[next]
          break
        }
      }
      const spokenNow = spoken[heard].ch
      const spokenNext = spoken[heard + 1] ? spoken[heard + 1].ch : ""
      last = spoken[heard].time
      if (!(upcoming && (spokenNow === upcoming || spokenNext === upcoming))) heard += 1
    }
    times[index] = last
  }
  return { times, end: segments[segments.length - 1].end }
}

function cuesFromPieces(pieces, clock) {
  let cursor = 0
  const raw = pieces.map((text) => {
    const start = clock.times[Math.min(cursor, clock.times.length - 1)] || 0
    cursor += text.length
    return { text, start }
  })
  for (let index = 0; index < raw.length;) {
    let next = index + 1
    while (next < raw.length && raw[next].start <= raw[index].start + 0.05) next += 1
    const from = raw[index].start
    const to = next < raw.length ? raw[next].start : Math.max(from + 0.28, clock.end)
    const count = next - index
    for (let item = index; item < next; item += 1) {
      raw[item].start = from + (to - from) * (item - index) / count
      raw[item].end = from + (to - from) * (item - index + 1) / count
    }
    index = next
  }
  return raw.filter((cue) => cue.text && cue.end - cue.start >= 0.12)
}

function lineCues(lines, segments, spans, perLine) {
  const pieces = lines.flatMap((line) => splitDisplay(line, perLine))
  if (!pieces.length) return []
  const clock = speechClock(pieces.join(""), segments)
  if (clock) return cuesFromPieces(pieces, clock)
  if (!spans || !spans.length) return []
  return placeLines(pieces, spans)
}

const SUBTITLE_PRESETS = [
  { id: "cut", name: "直接换上", line: "一句说完，下一句直接换上。" },
  { id: "fade", name: "渐显", line: "字慢慢显现，说完再淡下去。" },
  { id: "slide", name: "向上滑动", line: "字幕从下面滑到位置上。" },
  { id: "pop", name: "弹入", line: "字从中间弹出来。" },
  { id: "scale", name: "缩放", line: "字由小变大，再停住。" },
  { id: "type", name: "打字机", line: "一个字一个字出现。" },
  { id: "karaoke", name: "卡拉OK", line: "说到哪个字，哪个字变亮。" },
  { id: "wipe", name: "向右擦除", line: "字从左边被擦出来。" },
]

const FONT_DIR = path.join(os.homedir(), "Library/Fonts")
const FONT_PRESETS = [
  { id: "clear", name: "清晰黑体", face: "Source Han Sans CN", files: ["SourceHanSansCN-Bold.otf"], sample: "清晰好读", line: "口播最常用，字正。", bold: true },
  { id: "fresh", name: "小清新", face: "ZCOOL QingKe HuangYou", files: ["ZCOOLQingKeHuangYou-Regular.ttf"], sample: "软软的字", line: "圆、轻、甜，适合种草。" },
  { id: "kai", name: "文楷", face: "LXGW WenKai", files: ["LXGWWenKai-Regular.ttf"], sample: "轻轻一句", line: "像随手写下的楷书。" },
  { id: "round", name: "圆体", face: "Hiragino Maru Gothic Pro", files: ["/System/Library/Fonts/ヒラギノ丸ゴ ProN W4.ttc"], sample: "圆圆的", line: "圆角，看着软。" },
  { id: "song", name: "悦宋", face: "FZQingKeBenYueSongS-R-GB", files: ["FZQKBYSJW.TTF"], sample: "清刻宋", line: "细宋，文一点。" },
  { id: "yusong", name: "语宋", face: "FZYuSongS", files: ["FZYuSongJ.TTF"], sample: "语宋", line: "方正语宋，字清。" },
  { id: "langkai", name: "朗楷", face: "FZLangKaiS", files: ["FZLangKJW.TTF"], sample: "朗楷", line: "方正朗楷，舒展开。" },
  { id: "guming", name: "古茗", face: "guming", files: ["guming-R.TTF"], sample: "古茗", line: "古茗体，细而圆。" },
  { id: "guming-bold", name: "古茗粗", face: "guming Bold", files: ["guming-B.TTF"], sample: "古茗粗", line: "古茗体粗，更醒目。" },
  { id: "zhnk", name: "黑女楷", face: "FZZhangHeiNvKaiSS", files: ["FZZhangHNKSJ.TTF"], sample: "黑女楷", line: "张黑女楷，像写出来的。" },
  { id: "stamp", name: "橡皮章", face: "FZXiangPiZhangTiS", files: ["FZXiangPZTJW_Da.TTF"], sample: "盖个章", line: "短句像盖了一枚章。" },
  { id: "keyword", name: "关键词加重", face: "Source Han Sans CN", heavy: "Source Han Sans CN Heavy", files: ["SourceHanSansCN-Bold.otf", "SourceHanSansCN-Heavy.otf"], sample: "这句更重", line: "用【】包住要加重的字。", bold: true, emphasize: true },
]

const SUBTITLE_COLORS = [
  { id: "white", name: "白色", css: "#ffffff", ass: "&H00FFFFFF" },
  { id: "camel", name: "驼色", css: "#c4a36a", ass: "&H006AA3C4" },
  { id: "caramel", name: "焦糖", css: "#8c5a32", ass: "&H00325A8C" },
  { id: "rose", name: "豆沙", css: "#c48b8b", ass: "&H008B8BC4" },
  { id: "taro", name: "香芋", css: "#a08bb5", ass: "&H00B58BA0" },
  { id: "haze", name: "雾霾蓝", css: "#6e8c9e", ass: "&H009E8C6E" },
  { id: "sage", name: "灰绿", css: "#7d8c72", ass: "&H00728C7D" },
  { id: "pine", name: "墨绿", css: "#1f4336", ass: "&H0036431F" },
  { id: "navy", name: "藏青", css: "#1c3350", ass: "&H0050331C" },
  { id: "wine", name: "酒红", css: "#7a2e40", ass: "&H00402E7A" },
  { id: "gold", name: "暖黄", css: "#f3b94f", ass: "&H004FB9F3" },
  { id: "red", name: "正红", css: "#ff4d4f", ass: "&H004F4DFF" },
  { id: "black", name: "黑色", css: "#141414", ass: "&H00141414" },
]

const SUBTITLE_STROKES = [
  { id: "none", name: "无描边", outline: 0 },
  { id: "thin", name: "细描边", outline: 2 },
  { id: "thick", name: "粗描边", outline: 4 },
]

const SUBTITLE_SIZES = [
  { id: "s", name: "小", scale: 0.82 },
  { id: "m", name: "标准", scale: 1 },
  { id: "l", name: "大", scale: 1.28 },
]

function fontFile(name) {
  return name.startsWith("/") ? name : path.join(FONT_DIR, name)
}

function fontCatalog() {
  return FONT_PRESETS.filter((item) => item.files.every((file) => fs.existsSync(fontFile(file)))).map((item) => ({
    id: item.id,
    name: item.name,
    face: item.face,
    heavy: item.heavy || "",
    files: item.files.map(fontFile),
    sample: item.sample,
    line: item.line,
    bold: Boolean(item.bold),
    emphasize: Boolean(item.emphasize),
  }))
}

function pick(list, id, fallback) {
  return list.find((item) => item.id === id) || list.find((item) => item.id === fallback) || list[0]
}

function normalizeHex(value) {
  const match = String(value || "").trim().match(/^#?([0-9a-fA-F]{6})$/)
  return match ? `#${match[1].toLowerCase()}` : ""
}

function assColor(hex) {
  const body = hex.slice(1)
  return `&H00${body.slice(4, 6)}${body.slice(2, 4)}${body.slice(0, 2)}`.toUpperCase()
}

function inkColor(value, fallbackId) {
  const known = SUBTITLE_COLORS.find((item) => item.id === value)
  if (known) return known
  const hex = normalizeHex(value)
  if (hex) return { id: hex, name: "自选", css: hex, ass: assColor(hex) }
  return pick(SUBTITLE_COLORS, fallbackId, "white")
}

function shadowDepth(value) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return 4
  return Math.min(16, Math.max(1, n))
}

function darkInk(css) {
  const hex = normalizeHex(css)
  if (!hex) return false
  const red = parseInt(hex.slice(1, 3), 16)
  const green = parseInt(hex.slice(3, 5), 16)
  const blue = parseInt(hex.slice(5, 7), 16)
  return red * 0.299 + green * 0.587 + blue * 0.114 < 90
}

const LOOKS = [
  { id: "spoken", name: "口播白字", line: "黑体白字，细描边，一句换一句。", font: "clear", motion: "cut", color: "white", stroke: "thin", size: "m" },
  { id: "fresh", name: "小清新", line: "黄油体白字，轻轻淡入。", font: "fresh", motion: "fade", color: "white", stroke: "thin", size: "m" },
  { id: "gold", name: "种草黄字", line: "圆软的黄字，粗描边，从中间弹出来。", font: "fresh", motion: "pop", color: "gold", stroke: "thick", size: "l" },
  { id: "kai", name: "文气手写", line: "文楷白字，慢慢显现。", font: "kai", motion: "fade", color: "white", stroke: "thin", size: "m" },
  { id: "song", name: "细宋", line: "悦宋白字，由小变大。", font: "song", motion: "scale", color: "white", stroke: "thin", size: "m" },
  { id: "yusong", name: "语宋", line: "语宋白字，细描边，慢慢显现。", font: "yusong", motion: "fade", color: "white", stroke: "thin", size: "m" },
  { id: "langkai", name: "朗楷", line: "朗楷白字，从下面滑上来。", font: "langkai", motion: "slide", color: "white", stroke: "thin", size: "m" },
  { id: "guming", name: "古茗", line: "古茗体白字，轻轻淡入。", font: "guming", motion: "fade", color: "white", stroke: "thin", size: "m" },
  { id: "guming-bold", name: "古茗粗字", line: "古茗粗体暖黄，粗描边，从中间弹出来。", font: "guming-bold", motion: "pop", color: "gold", stroke: "thick", size: "l" },
  { id: "zhnk", name: "黑女楷", line: "张黑女楷白字，由小变大。", font: "zhnk", motion: "scale", color: "white", stroke: "thin", size: "l" },
  { id: "stamp", name: "印章短句", line: "橡皮章暖黄，像盖上来。", font: "stamp", motion: "pop", color: "gold", stroke: "none", size: "l" },
  { id: "keyword", name: "关键词加重", line: "白字细边，【】里的字更大更亮。", font: "keyword", motion: "fade", color: "white", stroke: "thin", size: "m" },
  { id: "ink", name: "黑字白边", line: "黑字粗白边，从下面滑上来。", font: "clear", motion: "slide", color: "black", stroke: "thick", size: "m" },
]

function lookPacks() {
  const fonts = fontCatalog()
  return LOOKS.map((item) => {
    const font = fonts.find((entry) => entry.id === item.font)
    const color = SUBTITLE_COLORS.find((entry) => entry.id === item.color)
    const stroke = SUBTITLE_STROKES.find((entry) => entry.id === item.stroke)
    const size = SUBTITLE_SIZES.find((entry) => entry.id === item.size)
    if (!font || !color || !stroke || !size) return null
    return { id: item.id, name: item.name, line: item.line, motion: item.motion, font, color, stroke, size }
  }).filter(Boolean)
}

function resolveLook(input) {
  const packs = lookPacks()
  const chosen = packs.find((item) => input && item.id === input.look)
    || packs.find((item) => input && item.font.id === input.font && item.motion === knownPreset(input.preset) && item.color.id === input.color && item.stroke.id === input.stroke)
    || packs.find((item) => input && item.font.id === input.font && item.motion === knownPreset(input.preset))
    || packs[0]
  if (!chosen) {
    return {
      look: "spoken",
      preset: "cut",
      font: { id: "clear", face: "Heiti SC", files: [], bold: true, emphasize: false },
      color: inkColor(input && input.color, "white"),
      stroke: pick(SUBTITLE_STROKES, input && input.stroke, "thin"),
      shadow: input && (input.shadow === true || input.shadow === "on"),
      depth: shadowDepth(input && input.depth),
      size: SUBTITLE_SIZES[1],
    }
  }
  return {
    look: chosen.id,
    preset: chosen.motion,
    font: chosen.font,
    color: inkColor(input && input.color, chosen.color.id),
    stroke: pick(SUBTITLE_STROKES, input && input.stroke, chosen.stroke.id),
    shadow: Boolean(input && (input.shadow === true || input.shadow === "on")),
    depth: shadowDepth(input && input.depth),
    size: chosen.size,
  }
}

function subtitleCatalog() {
  return {
    colors: SUBTITLE_COLORS.map((item) => ({ id: item.id, name: item.name, css: item.css })),
    looks: lookPacks().map((item) => ({
      id: item.id,
      name: item.name,
      line: item.line,
      face: item.font.face,
      file: item.font.files[0],
      color: item.color.id,
      css: item.color.css,
      stroke: item.stroke.id,
      size: item.size.id,
      motion: item.motion,
      emphasize: item.font.emphasize,
    })),
  }
}

function knownPreset(id) {
  return SUBTITLE_PRESETS.some((item) => item.id === id) ? id : "pop"
}

function spokenText(text) {
  return String(text || "").replace(/【([^】]*)】/g, "$1")
}

function emphasizeDraw(text, look) {
  const font = look.font
  if (!font.emphasize || !font.heavy || !String(text).includes("【")) return assText(spokenText(text))
  const bigger = Math.round(look.pixels * 1.18)
  const key = look.color.id === "gold" ? "&H00FFFFFF" : "&H004FB9F3"
  let last = 0
  let draw = ""
  const pattern = /【([^】]+)】/g
  for (const match of String(text).matchAll(pattern)) {
    draw += assText(text.slice(last, match.index))
    draw += `{\\fn${font.heavy}\\fs${bigger}\\1c${key}\\b1}${assText(match[1])}{\\fn${font.face}\\fs${look.pixels}\\1c${look.color.ass}\\b${font.bold ? 1 : 0}}`
    last = match.index + match[0].length
  }
  draw += assText(text.slice(last))
  return draw
}

function styleEvents(cues, look, width, height) {
  const id = look.preset
  const margin = Math.round(height / 3)
  const x = Math.round(width / 2)
  const y = height - margin
  const fill = look.color.id === "white" ? "&H004FB9F3" : look.color.ass
  const events = []
  for (const cue of cues || []) {
    const text = assText(spokenText(cue.text))
    if (!text) continue
    const duration = Math.max(0.2, cue.end - cue.start)
    if (id === "type") {
      const chars = [...text]
      const typing = Math.min(duration * 0.72, Math.max(0.18, chars.length * 0.08))
      chars.forEach((_, index) => {
        const start = cue.start + typing * index / chars.length
        const end = index === chars.length - 1 ? cue.end : cue.start + typing * (index + 1) / chars.length
        events.push({ start, end, draw: chars.slice(0, index + 1).join("") })
      })
      continue
    }
    if (id === "karaoke") {
      const chars = [...text]
      const cs = Math.max(1, Math.round(duration * 100 / chars.length))
      const body = chars.map((ch) => `{\\k${cs}}${ch}`).join("")
      events.push({ start: cue.start, end: cue.end, draw: `{\\2c&H00FFFFFF&\\1c${fill}&}${body}` })
      continue
    }
    const tag = {
      cut: "",
      fade: "{\\fad(40,120)}",
      slide: `{\\an2\\move(${x},${y + 28},${x},${y},0,80)\\fad(20,100)}`,
      pop: "{\\fscx80\\fscy80\\t(0,80,\\fscx100\\fscy100)\\fad(20,100)}",
      scale: "{\\fscx90\\fscy90\\t(0,80,\\fscx100\\fscy100)\\fad(20,100)}",
      wipe: `{\\clip(0,0,0,${height})\\t(0,90,\\clip(0,0,${width},${height}))\\fad(20,100)}`,
    }[id] || ""
    events.push({ start: cue.start, end: cue.end, draw: `${tag}${emphasizeDraw(cue.text, look)}` })
  }
  return events
}

function writeAss(events, width, height, look) {
  const size = look.pixels
  const margin = Math.round(height / 3)
  const outline = darkInk(look.color.css) ? "&H00FFFFFF" : "&H00000000"
  const sample = look.size && look.size.id === "l" ? 20 : look.size && look.size.id === "s" ? 15 : 17
  const drop = look.shadow ? Math.max(1, Math.round(shadowDepth(look.depth) * size / sample)) : 0
  const bold = look.font.bold ? -1 : 0
  const body = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${look.font.face},${size},${look.color.ass},&H00FFFFFF,${outline},&H5A000000,${bold},0,0,0,100,100,0,0,1,${look.stroke.outline},${drop},2,40,40,${margin},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events.map((cue) => `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},Default,,0,0,0,,${cue.draw || assText(cue.text)}`),
    "",
  ].join("\n")
  const file = path.join(os.tmpdir(), `pianxi-subs-${Date.now().toString(36)}.ass`)
  fs.writeFileSync(file, body)
  return file
}

function stageFonts(look) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pianxi-fonts-"))
  for (const file of look.font.files || []) {
    if (!fs.existsSync(file)) continue
    fs.symlinkSync(file, path.join(dir, path.basename(file)))
  }
  if (!fs.readdirSync(dir).length) fs.symlinkSync("/System/Library/Fonts", path.join(dir, "system"))
  return dir
}

function makePlayable(file) {
  if (!file || !fs.existsSync(file) || !fs.existsSync(FFMPEG)) return file
  const temp = `${file}.play.mp4`
  const result = spawnSync(FFMPEG, ["-y", "-i", file, "-c", "copy", "-movflags", "+faststart", temp], { encoding: "utf8" })
  if (result.status !== 0 || !fs.existsSync(temp) || !fs.statSync(temp).size) {
    fs.rmSync(temp, { force: true })
    return file
  }
  fs.renameSync(temp, file)
  return file
}

async function burnSubtitles({ source, dest, prompt, lines, look: lookId, preset, font, color, stroke, shadow, depth, size, onProgress }) {
  if (!fs.existsSync(FFMPEG)) throw new Error("字幕没有印上。这台电脑还没装好能印字的 FFmpeg。")
  const spoken = (Array.isArray(lines) ? lines : []).map((line) => String(line || "").trim()).filter(Boolean)
  const script = spoken.length ? spoken : speechLines(prompt)
  if (!script.length) throw new Error("字幕没有印上。还没有要印的字。")
  let lastRatio = -1
  let lastLabel = ""
  const tell = (ratio, label) => {
    const next = Math.max(0, Math.min(1, ratio))
    const stepped = Math.round(next * 100)
    if (stepped === lastRatio && label === lastLabel) return
    lastRatio = stepped
    lastLabel = label
    if (typeof onProgress === "function") onProgress({ ratio: next, label })
  }
  tell(0.06, "正在听原片里的口播")
  const shape = probe(source)
  const look = resolveLook({ look: lookId, preset, font, color, stroke, shadow, depth, size })
  look.pixels = Math.max(24, Math.round(shape.height * 0.042 * look.size.scale))
  const perLine = Math.max(8, Math.floor((shape.width - 96) / look.pixels))
  const heard = await hearSpeech(source, shape.duration, (time) => {
    const walked = shape.duration ? time / shape.duration : 0
    tell(Math.min(0.62, 0.08 + walked * 0.54), "正在听原片里的口播")
  })
  tell(0.66, "正在对上每一句")
  let cues = lineCues(script, heard, [], perLine)
  if (!cues.length) {
    tell(0.7, "正在按停顿对上每一句")
    cues = lineCues(script, [], await speechSpans(source, shape.duration, (time) => {
      const walked = shape.duration ? time / shape.duration : 0
      tell(Math.min(0.73, 0.7 + walked * 0.03), "正在按停顿对上每一句")
    }), perLine)
  }
  if (!cues.length) throw new Error("字幕没有印上。没有排出口播的每一行。")
  const events = styleEvents(cues, look, shape.width, shape.height)
  const ass = writeAss(events, shape.width, shape.height, look)
  const fonts = stageFonts(look)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  tell(0.74, "正在把字印上去")
  let result
  try {
    result = await runFfmpeg([
      "-y",
      "-i", source,
      "-vf", `subtitles=${ass}:fontsdir=${fonts}`,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-preset", "veryfast",
      "-crf", "18",
      "-c:a", "copy",
      "-movflags", "+faststart",
      dest,
    ], (time) => {
      const walked = shape.duration ? time / shape.duration : 0
      tell(Math.min(0.97, 0.74 + walked * 0.23), "正在把字印上去")
    })
  } finally {
    fs.rmSync(ass, { force: true })
    fs.rmSync(fonts, { recursive: true, force: true })
  }
  if (!result || result.status !== 0 || !fs.existsSync(dest) || !fs.statSync(dest).size) {
    throw new Error("字幕没有印上。可以再试一次。")
  }
  tell(1, "字幕印好了")
  return dest
}

module.exports = { burnSubtitles, speechLines, makePlayable, subtitlePresets: SUBTITLE_PRESETS, subtitleCatalog, resolveLook, knownPreset, styleEvents }
