const fs = require("fs")
const os = require("os")
const path = require("path")
const { spawnSync } = require("child_process")

const FFMPEG = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg"
const FFPROBE = "/opt/homebrew/bin/ffprobe"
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

function readWhisper(file, duration) {
  if (!fs.existsSync(file)) return []
  const segments = []
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("{")) continue
    try {
      const item = JSON.parse(trimmed)
      const start = Number(item.start)
      const end = Number(item.end)
      const text = String(item.text || "").trim()
      if (text && end > start) segments.push({ start, end, text })
    } catch { /* 这一行不是一句转写 */ }
  }
  if (!segments.length) return []
  const scale = Math.max(...segments.map((item) => item.end)) > duration * 2 ? 1000 : 1
  return segments
    .map((item) => ({ start: item.start / scale, end: item.end / scale, text: item.text }))
    .sort((a, b) => a.start - b.start)
}

function hearSpeech(file, duration) {
  const model = whisperModel()
  if (!model) return []
  const out = path.join(os.tmpdir(), `pianxi-hear-${Date.now().toString(36)}.json`)
  const run = (gpu) => spawnSync(FFMPEG, [
    "-hide_banner",
    "-y",
    "-i", file,
    "-af", `whisper=model=${model}:language=zh:format=json:destination=${out}:use_gpu=${gpu}`,
    "-f", "null",
    "-",
  ], { encoding: "utf8" })
  let result = run(1)
  if (result.status !== 0) result = run(0)
  const segments = result.status === 0 ? readWhisper(out, duration) : []
  fs.rmSync(out, { force: true })
  return segments
}

function speechSpans(file, duration) {
  const result = spawnSync(FFMPEG, [
    "-hide_banner",
    "-i", file,
    "-af", "silencedetect=noise=-32dB:d=0.28",
    "-f", "null",
    "-",
  ], { encoding: "utf8" })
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

function splitDisplay(text, perLine) {
  const clean = assText(text).replace(/\s+/g, "")
  if (!clean) return []
  const width = Math.max(8, perLine)
  const clauses = clean.split(/(?<=[。！？!?，,、；;])/u).map((part) => part.trim()).filter(Boolean)
  const lines = []
  for (const piece of clauses.length ? clauses : [clean]) {
    const body = piece.replace(/[。！？!?，,、；;]+$/u, "")
    const mark = piece.slice(body.length)
    const chunks = []
    const source = body || piece
    for (let index = 0; index < source.length; index += width) chunks.push(source.slice(index, index + width))
    if (body && mark) chunks[chunks.length - 1] += mark
    if (chunks.length > 1 && chunks[chunks.length - 1].replace(/[。！？!?，,、；;]/gu, "").length <= 1) {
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
  let hits = 0
  let last = spoken[0].time
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index]
    if (!/[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) {
      times[index] = last
      continue
    }
    let found = -1
    const limit = Math.min(spoken.length, heard + 24)
    for (let cursor = heard; cursor < limit; cursor += 1) {
      if (spoken[cursor].ch === ch) {
        found = cursor
        break
      }
    }
    if (found >= 0) {
      last = spoken[found].time
      heard = found + 1
      hits += 1
    }
    times[index] = last
  }
  const scriptCount = normalizeSpeech(text).length
  if (!scriptCount || hits / scriptCount < 0.35) return null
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
    const to = next < raw.length ? raw[next].start : Math.max(from + 0.4, clock.end)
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

function writeAss(cues, width, height) {
  const size = Math.max(28, Math.round(height * 0.042))
  const margin = Math.round(height / 3)
  const body = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Heiti SC,${size},&H00FFFFFF,&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2,0,2,40,40,${margin},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...cues.map((cue) => `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},Default,,0,0,0,,${assText(cue.text)}`),
    "",
  ].join("\n")
  const file = path.join(os.tmpdir(), `pianxi-subs-${Date.now().toString(36)}.ass`)
  fs.writeFileSync(file, body)
  return file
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

function burnSubtitles({ source, dest, prompt }) {
  if (!fs.existsSync(FFMPEG)) throw new Error("字幕没有印上。这台电脑还没装好能印字的 FFmpeg。")
  const lines = speechLines(prompt)
  if (!lines.length) throw new Error("字幕没有印上。提示词里没有找到要念的台词。")
  const shape = probe(source)
  const size = Math.max(28, Math.round(shape.height * 0.042))
  const perLine = Math.max(8, Math.floor((shape.width - 96) / size))
  const heard = hearSpeech(source, shape.duration)
  let cues = lineCues(lines, heard, [], perLine)
  if (!cues.length) cues = lineCues(lines, [], speechSpans(source, shape.duration), perLine)
  if (!cues.length) throw new Error("字幕没有印上。没有排出口播的每一行。")
  const ass = writeAss(cues, shape.width, shape.height)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  const result = spawnSync(FFMPEG, [
    "-y",
    "-i", source,
    "-vf", `subtitles=${ass}:fontsdir=${FONTS}`,
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-preset", "veryfast",
    "-crf", "18",
    "-c:a", "copy",
    "-movflags", "+faststart",
    dest,
  ], { encoding: "utf8" })
  fs.rmSync(ass, { force: true })
  if (result.status !== 0 || !fs.existsSync(dest) || !fs.statSync(dest).size) {
    throw new Error("字幕没有印上。可以再试一次。")
  }
  return dest
}

module.exports = { burnSubtitles, speechLines, makePlayable }
