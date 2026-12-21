const fs = require("fs")
const path = require("path")

function readable(text) {
  return String(text || "")
    .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

function clock(seconds) {
  const value = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(value / 60)
  const rest = (value - minutes * 60).toFixed(1).padStart(4, "0")
  return `${minutes}:${rest}`
}

function durationText(seconds) {
  const value = Number(seconds) || 0
  return String(Number(value.toFixed(3)))
}

function wordsFromTranscript(data) {
  if (!data) return []
  const groups = data.passages || data.segments || data.utterances || data.cues || []
  const words = []
  for (const group of groups) {
    if (Array.isArray(group.words)) words.push(...group.words)
  }
  if (!words.length && Array.isArray(data.words)) return data.words
  return words
}

function wordStart(word) {
  return Number(word.start_seconds ?? word.start ?? 0)
}

function wordEnd(word) {
  return Number(word.end_seconds ?? word.end ?? wordStart(word))
}

function spokenLines(transcript, boundaries, duration) {
  const words = wordsFromTranscript(transcript)
  if (!words.length) return []
  const lines = []
  let bucket = []
  const textOf = (list) => readable(list.map((word) => word.text || word.word || "").join(""))
  const flush = () => {
    if (!bucket.length) return
    const text = textOf(bucket)
    if (text) {
      lines.push({
        start: wordStart(bucket[0]),
        end: wordEnd(bucket[bucket.length - 1]),
        text,
      })
    }
    bucket = []
  }
  for (const word of words) {
    if (bucket.length) {
      const previous = bucket[bucket.length - 1]
      const gap = wordStart(word) - wordEnd(previous)
      const piece = previous.text || previous.word || ""
      if (gap >= 0.4 || /[。！？!?，,、]$/.test(piece)) flush()
    }
    bucket.push(word)
  }
  flush()
  return lines
}

function frameForRange(frames, range) {
  return (frames || []).reduce((best, item) => {
    const at = Number(item.at) || 0
    const inside = at >= range.from - 0.05 && at < range.to - 0.02
    if (inside) return best && best.inside ? best : { ...item, inside: true }
    if (best && best.inside) return best
    if (!best) return item
    return Math.abs(at - range.from) < Math.abs((Number(best.at) || 0) - range.from) ? item : best
  }, null)
}

function withFrames(lines, frames) {
  return (lines || []).map((line) => {
    const frame = frameForRange(frames, { from: Number(line.start) || 0, to: line.end == null ? Number(line.start) || 0 : Number(line.end) })
    return {
      ...line,
      framePath: frame && frame.path || "",
      frameAt: frame ? frame.at : null,
    }
  })
}

function spans(duration, boundaries) {
  const points = [0, ...(boundaries || []).map((cut) => Number(cut.at) || 0), Number(duration) || 0]
  const sorted = [...new Set(points.map((point) => Number(point.toFixed(3))))].sort((a, b) => a - b)
  const ranges = []
  for (let index = 0; index < sorted.length - 1; index += 1) {
    ranges.push({ from: sorted[index], to: sorted[index + 1] })
  }
  return ranges
}

function writeReport(record) {
  const jobDir = record.jobDir
  const probe = record.probe || {}
  const source = record.source || ""
  const name = source ? path.basename(source) : "这条片子"
  const title = source ? path.basename(source, path.extname(source)) : "这条片子"
  const boundaries = record.boundaries || []
  const frames = record.frames || []
  const words = wordsFromTranscript(record.transcript)
  const analysis = []
  analysis.push(`# ${title}`, "")
  analysis.push(record.url ? `来源：${record.url}` : "来源：本地文件。", "")
  analysis.push(`本地文件 \`${name}\`：${durationText(probe.duration)} 秒，${probe.width || "?"}×${probe.height || "?"}，每秒 ${probe.frameRate || "?"} 帧，${probe.hasAudio ? "有声" : "无声"}。`, "")
  analysis.push("## 口播", "")
  const segments = spokenLines(record.transcript, boundaries, probe.duration)
  if (record.transcriptError) {
    analysis.push(`转写没有完成：${record.transcriptError}`, "")
  } else if (segments.length) {
    for (const line of segments) analysis.push(`- ${clock(line.start)}–${clock(line.end)} ${line.text}`)
    analysis.push("")
  } else if ((record.lines || []).length) {
    for (const line of record.lines) analysis.push(`- ${clock(line.start)} ${line.text}`)
    analysis.push("")
  } else {
    analysis.push("没有识别到口播。", "")
  }
  analysis.push("## 动作", "")
  const filmAction = String(record.action || "").trim()
  const lineActions = (record.lines || []).map((line) => String(line.action || "").trim()).filter(Boolean)
  if (filmAction) analysis.push(filmAction, "")
  else if (lineActions.length) analysis.push(lineActions.join(" "), "")
  else if (record.actionError) analysis.push(record.actionError, "")
  else analysis.push("这次分析还没有把抽帧连成动作。重新分析后会写进来。", "")
  analysis.push("## 情绪", "")
  const moods = (record.lines || []).filter((line) => String(line.emotion || line.tone || "").trim())
  if (moods.length) {
    for (const line of moods) {
      const bits = [line.emotion, line.tone].map((item) => String(item || "").trim()).filter(Boolean)
      analysis.push(`- ${clock(line.start)}–${clock(line.end)} ${bits.join("，")}`)
    }
    analysis.push("")
  } else if (!(record.lines || []).some((line) => String(line.emotion || "").trim()) && !record.hearError) {
    analysis.push("这次分析还没有单独写出情绪。重新分析后会写进来。", "")
  } else {
    analysis.push("没有单独写出情绪。", "")
  }
  analysis.push("## 画面变化", "")
  if (!boundaries.length) analysis.push("没有明显的画面变化。", "")
  else {
    analysis.push(boundaries.map((cut) => clock(cut.at)).join("、"), "")
  }
  const review = record.review || {}
  const keepReview = (item) => {
    const text = String(item || "").trim()
    return text && !/背景音乐|配乐/.test(text)
  }
  const strengths = Array.isArray(review.strengths) ? review.strengths.filter(keepReview) : []
  const weaknesses = Array.isArray(review.weaknesses) ? review.weaknesses.filter(keepReview) : []
  if (strengths.length || weaknesses.length) {
    analysis.push("## 优缺点", "")
    if (strengths.length) {
      analysis.push("优点", "")
      for (const item of strengths) analysis.push(`- ${item}`)
      analysis.push("")
    }
    if (weaknesses.length) {
      analysis.push("缺点", "")
      for (const item of weaknesses) analysis.push(`- ${item}`)
      analysis.push("")
    }
  }
  analysis.push("## 抽帧", "")
  if (!frames.length) analysis.push("没有抽出画面。", "")
  else {
    analysis.push(`共 ${frames.length} 张，文件在这一次分析的 \`frames/\` 目录。`, "")
    for (const frame of frames) {
      const file = frame.path ? path.basename(frame.path) : clock(frame.at)
      analysis.push(`- ${clock(frame.at)} \`${file}\``)
    }
    analysis.push("")
  }

  const timeline = []
  timeline.push("# 分镜", "")
  timeline.push(`时间来自 \`${name}\`，${durationText(probe.duration)} 秒。每一段从一次画面变化到下一次。先是听到的口播，再是这一段的背景故事。`, "")
  const ranges = spans(probe.duration, boundaries)
  if (!ranges.length) timeline.push("没有可划分的时间。", "")
  for (const range of ranges) {
    const spoken = words.filter((word, index) => {
      const start = wordStart(word)
      const last = index === words.length - 1
      return start >= range.from - 0.02 && (start < range.to - 0.02 || (last && start <= range.to + 0.05))
    })
    const frame = frameForRange(frames, range)
    timeline.push(`## ${clock(range.from)}–${clock(range.to)}`, "")
    if (frame && frame.path) {
      const relative = path.relative(jobDir, frame.path).split(path.sep).join("/")
      timeline.push(`![${clock(frame.at)}](${relative})`, "")
    }
    const text = readable(spoken.map((word) => word.text || word.word || "").join(""))
    timeline.push(text || "这一段没有识别到口播。", "")
    const storyLine = (record.lines || []).find((line) => Math.abs(Number(line.start) - range.from) < 0.08)
    const story = storyLine && String(storyLine.story || "").trim()
    if (story) timeline.push(story, "")
    const action = storyLine && String(storyLine.action || "").trim()
    const emotion = storyLine && String(storyLine.emotion || "").trim()
    if (action && !(story && story.includes(action))) timeline.push(`动作：${action}`, "")
    if (emotion && !(story && story.includes(emotion))) timeline.push(`情绪：${emotion}`, "")
  }

  const analysisPath = path.join(jobDir, "ANALYSIS.md")
  const timelinePath = path.join(jobDir, "TIMELINE.md")
  const analysisMarkdown = `${analysis.join("\n").trim()}\n`
  const timelineMarkdown = `${timeline.join("\n").trim()}\n`
  fs.writeFileSync(analysisPath, analysisMarkdown)
  fs.writeFileSync(timelinePath, timelineMarkdown)
  return { analysisPath, timelinePath, analysisMarkdown, timelineMarkdown }
}

module.exports = { writeReport, spokenLines, withFrames }
