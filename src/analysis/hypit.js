const { spawn } = require("child_process")
const fs = require("fs")
const net = require("net")
const os = require("os")
const path = require("path")
const { downloadFromPage } = require("./browser-download")
const { writeReport, spokenLines, withFrames } = require("./report")
const { writeStories, estimateStoryCost, writeReview, groupShots, bindStories, writeActions, applyActions } = require("./story")
const { hearFilm, applyHeard, estimateHearCost, hearModel } = require("./hear")
const { seedAnalysisScript } = require("../main/script-store")
const { cleanCastPictures, mosaicCharacterFaces } = require("../main/ark-images")
const { imageCharge } = require("../main/bill")

function uvCacheDir() {
  const current = process.env.UV_CACHE_DIR || ""
  if (current && !current.includes("cursor-sandbox-cache")) return current
  return path.join(os.homedir(), ".cache", "uv")
}

function isPackagedApp() {
  try {
    const electron = require("electron")
    return !!(electron && electron.app && electron.app.isPackaged)
  } catch {
    return false
  }
}

function packagedLaunch() {
  const root = path.join(process.resourcesPath || "", "vendor")
  const node = path.join(root, "node", "node")
  const script = path.join(root, "hypit", "bin", "hypit.mjs")
  const uv = path.join(root, "bin", "uv")
  if (!fs.existsSync(node) || !fs.existsSync(script)) return null
  return {
    node,
    script,
    uv: fs.existsSync(uv) ? uv : "",
    extraBins: [path.join(root, "bin"), path.dirname(node)],
  }
}

function devHypitBins() {
  const found = []
  const pinned = path.join(os.homedir(), ".nvm/versions/node/v22.22.1/bin/hypit")
  if (fs.existsSync(pinned)) found.push(pinned)
  const versions = path.join(os.homedir(), ".nvm/versions/node")
  if (fs.existsSync(versions)) {
    for (const version of fs.readdirSync(versions)) {
      const bin = path.join(versions, version, "bin", "hypit")
      if (fs.existsSync(bin)) found.push(bin)
    }
  }
  return [...new Set(found)]
}

function devLaunch() {
  const bins = devHypitBins().sort()
  for (const bin of bins.reverse()) {
    const node = path.join(path.dirname(bin), "node")
    if (!fs.existsSync(node)) continue
    let script = bin
    try { script = fs.realpathSync(bin) } catch { /* 用原来的路径 */ }
    return { node, script, uv: "", extraBins: [path.dirname(bin), path.dirname(node)] }
  }
  return null
}

function resolveHypitLaunch() {
  if (isPackagedApp()) {
    const bundled = packagedLaunch()
    if (!bundled) throw new Error("找不到分析组件。重新安装应用后再试。")
    return bundled
  }
  const dev = devLaunch()
  if (!dev) throw new Error("找不到分析组件。重新安装应用后再试。")
  return dev
}

function installUvShim() {
  const dir = path.join(os.homedir(), "Library", "Application Support", "pianxi", "bin")
  fs.mkdirSync(dir, { recursive: true })
  const dest = path.join(dir, "uv")
  fs.copyFileSync(path.join(__dirname, "bin", "uv"), dest)
  fs.chmodSync(dest, 0o755)
  return dir
}

function run(args, { cwd } = {}) {
  const launch = resolveHypitLaunch()
  const shimDir = installUvShim()
  const pathDirs = [shimDir, ...(launch.extraBins || []), "/opt/homebrew/bin", "/usr/local/bin", process.env.PATH || ""].filter(Boolean)
  return new Promise((resolve, reject) => {
    const child = spawn(launch.node, [launch.script, ...args], {
      cwd,
      env: {
        ...process.env,
        PATH: pathDirs.join(":"),
        PIANXI_UV: launch.uv || process.env.PIANXI_UV || "",
        UV_HTTP_TIMEOUT: process.env.UV_HTTP_TIMEOUT || "300",
        UV_CACHE_DIR: uvCacheDir(),
        HF_ENDPOINT: process.env.HF_ENDPOINT || "https://hf-mirror.com",
        HF_HUB_DISABLE_XET: process.env.HF_HUB_DISABLE_XET || "1",
      },
    })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk) => {
      stdout += chunk
    })
    child.stderr.on("data", (chunk) => {
      stderr += chunk
    })
    child.on("error", (error) => {
      if (error.code === "ENOENT") {
        reject(new Error("找不到分析组件。重新安装应用后再试。"))
        return
      }
      reject(error)
    })
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(failureDetail(stdout, stderr) || `Hypit 退出码 ${code}`))
    })
  })
}

function toChinese(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim()
  if (!text) return ""
  if (/already exists/i.test(text)) return "抽帧的文件夹事先被建好了，这一步停住了。"
  if (/fresh cookies|403|forbidden/i.test(text)) return "抖音拒绝了下载。它要一份浏览器里的新 cookies，不一定要登录。链接本身已经能用。"
  if (/unsupported url/i.test(text)) return "这条链接不支持直接下载。把已经下好的视频拖进来。"
  if (/address already in use|EADDRINUSE/i.test(text)) return "本地转写的端口被占用了。等一会儿再试。"
  if (/ECONNREFUSED|127\.0\.0\.1:8766|本地转写没有打开/.test(text)) return "本地转写没有打开。"
  if (/timed out|timeout/i.test(text)) return "这一步等太久了。再试一次。"
  if (/ENOTFOUND|EAI_AGAIN|fetch failed|getaddrinfo/i.test(text)) return "网络没有连上。检查后再试。"
  if (/找不到分析组件|找不到 Hypit|没有返回可解析|退出码/.test(text)) return text
  if (/[\u4e00-\u9fff]/.test(text)) return text.replace(/\s*[（(][^）)]*[A-Za-z]{3,}[^）)]*[）)]/g, "")
  return "分析没有完成。可以换一条链接，或把已经下好的视频拖进来。"
}

function failureDetail(stdout, stderr) {
  const text = `${stderr || ""}\n${stdout || ""}`
  const match = text.match(/"message"\s*:\s*"((?:\\.|[^"\\])*)"/)
  if (match) {
    const message = JSON.parse(`"${match[1]}"`).replace(/\s+/g, " ").trim()
    return toChinese(message)
  }
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean)
  const useful = lines.filter((line) => /fail|error|unknown|找不到|exited|answered|address already/i.test(line) && !line.startsWith("at ") && !line.includes("Run with --debug"))
  const raw = (useful.length ? useful : lines.filter((line) => !line.startsWith("at ") && !line.includes("Run with --debug"))).slice(-2).join(" ")
  return toChinese(raw)
}

function parseJson(stdout) {
  const text = stdout.trim()
  try {
    return JSON.parse(text)
  } catch {
    const start = text.lastIndexOf("\n{")
    if (start >= 0) return JSON.parse(text.slice(start + 1))
    const brace = text.indexOf("{")
    if (brace >= 0) return JSON.parse(text.slice(brace))
    throw new Error("Hypit 没有返回可解析的结果")
  }
}

function runtimeDocument() {
  return {
    format: "hypit.runtime-local@1",
    dataRoot: ".hypit/runtimes/local",
    credentials: {},
    endpoints: {
      "media.local": { use: "@hypit/provider-media-local" },
      "whisperx.local": {
        use: "@hypit/provider-whisperx-local",
        config: {
          baseUrl: "http://127.0.0.1:8766",
          expectedModel: "small",
          expectedDevice: "cpu",
          expectedCompute: "int8",
          alignmentLanguages: ["zh", "en"],
        },
      },
    },
    bindings: {
      "@hypit/whisperx@1#whisperx-alignment": "whisperx.local",
    },
  }
}

function nltkDataDir() {
  return path.join(
    os.homedir(),
    "Library/Application Support/Hypit/programs",
    `whisperx-${encodeURIComponent("whisperx.local")}-${encodeURIComponent("127.0.0.1:8766")}`,
    "nltk_data",
  )
}

function ensurePunkt(onStatus) {
  const marker = path.join(nltkDataDir(), "tokenizers", "punkt_tab", "english", "ortho_context.tab")
  if (fs.existsSync(marker)) return Promise.resolve()
  onStatus("准备分句数据…")
  const root = path.join(nltkDataDir(), "tokenizers")
  fs.mkdirSync(root, { recursive: true })
  const zip = path.join(os.tmpdir(), "pianxi-punkt_tab.zip")
  return new Promise((resolve, reject) => {
    const child = spawn("curl", [
      "-L", "--fail", "--max-time", "120",
      "-o", zip,
      "https://cdn.jsdelivr.net/gh/nltk/nltk_data@gh-pages/packages/tokenizers/punkt_tab.zip",
    ])
    let err = ""
    child.stderr.on("data", (chunk) => { err += chunk })
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`分句数据没有下完。${err.trim().split("\n").pop() || ""}`))
        return
      }
      const unzip = spawn("unzip", ["-o", zip, "-d", root])
      unzip.on("close", (unzipCode) => {
        if (unzipCode === 0 && fs.existsSync(marker)) resolve()
        else reject(new Error("分句数据没有解压成功"))
      })
    })
  })
}

function whisperListening() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: 8766 })
    let settled = false
    const done = (ok) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(800)
    socket.on("connect", () => done(true))
    socket.on("timeout", () => done(false))
    socket.on("error", () => done(false))
  })
}

async function ensureWhisper(engineRoot, say) {
  if (await whisperListening()) return
  say({ id: "transcript", label: "转写口播", ratio: null, detail: "正在打开本地转写" })
  await run(["programs", "up", "--endpoint", "whisperx.local", "--project", engineRoot], {
    cwd: engineRoot,
    onStatus: say,
  })
  const started = Date.now()
  while (Date.now() - started < 20000) {
    if (await whisperListening()) return
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error("本地转写没有打开。")
}

async function ensureEngine(engineRoot, onStatus) {
  fs.mkdirSync(engineRoot, { recursive: true })
  const pkg = path.join(engineRoot, "package.json")
  if (!fs.existsSync(pkg)) {
    fs.writeFileSync(pkg, JSON.stringify({
      name: "pianxi-engine",
      private: true,
      hypit: { project: true },
    }, null, 2))
  }
  const runtime = path.join(engineRoot, "hypit.runtime.json")
  if (!fs.existsSync(runtime)) {
    fs.writeFileSync(runtime, JSON.stringify(runtimeDocument(), null, 2))
  }
  const selectionDir = path.join(engineRoot, ".hypit")
  fs.mkdirSync(selectionDir, { recursive: true })
  const selection = path.join(selectionDir, "runtime")
  if (!fs.existsSync(selection)) fs.writeFileSync(selection, "hypit.runtime.json\n")

  const fetchReady = path.join(engineRoot, ".fetch-ready")
  if (!fs.existsSync(fetchReady)) {
    onStatus("准备下载器…")
    await run(["download", "prepare"], { cwd: engineRoot, onStatus })
    fs.writeFileSync(fetchReady, new Date().toISOString())
  }

  const whisperReady = path.join(engineRoot, ".whisper-ready")
  if (!fs.existsSync(whisperReady)) {
    await ensurePunkt(onStatus)
    onStatus("准备本地转写。第一次会下载模型，可能要等一会儿。")
    await run(["programs", "up", "--endpoint", "whisperx.local", "--project", engineRoot], {
      cwd: engineRoot,
      onStatus,
    })
    fs.writeFileSync(whisperReady, new Date().toISOString())
  }
}

function pageDownloadUrl(url) {
  try {
    const host = new URL(url).hostname
    return /(^|\.)douyin\.com$|(^|\.)iesdouyin\.com$/i.test(host)
  } catch {
    return false
  }
}

function everyFor(duration) {
  const seconds = Math.max(1, Number(duration) || 1)
  const gap = seconds <= 12 ? 1 : seconds <= 90 ? 2 : seconds <= 240 ? 3 : seconds <= 600 ? 5 : 8
  const rough = Math.floor(seconds / gap) + 1
  if (rough <= 40) return gap
  return Math.max(1, Math.round(seconds / 40))
}

function watchFrameCount(dir, onCount) {
  const timer = setInterval(() => {
    let count = 0
    try {
      count = fs.readdirSync(dir).filter((name) => /\.(jpe?g|png|webp)$/i.test(name)).length
    } catch { count = 0 }
    onCount(count)
  }, 350)
  return () => clearInterval(timer)
}

function readable(text) {
  return String(text || "")
    .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

function lineFromWords(words) {
  return {
    start: Number(words[0].start_seconds ?? words[0].start ?? 0),
    end: Number(words[words.length - 1].end_seconds ?? words[words.length - 1].end ?? words[words.length - 1].start ?? 0),
    text: readable(words.map((word) => word.text || word.word || "").join("")),
  }
}

function linesFromWords(words) {
  const lines = []
  let bucket = []
  const flush = () => {
    if (!bucket.length) return
    const line = lineFromWords(bucket)
    if (line.text) lines.push(line)
    bucket = []
  }
  for (const word of words) {
    if (bucket.length) {
      const previous = bucket[bucket.length - 1]
      const gap = Number(word.start_seconds ?? word.start ?? 0) - Number(previous.end_seconds ?? previous.end ?? 0)
      if (gap > 0.45) flush()
    }
    bucket.push(word)
    const piece = word.text || word.word || ""
    if (/[。！？!?，,]$/.test(piece)) flush()
  }
  flush()
  return lines
}

function linesFromTranscript(data) {
  if (Array.isArray(data.passages) && data.passages.length) {
    return data.passages.flatMap((passage) => {
      if (Array.isArray(passage.words) && passage.words.length) return linesFromWords(passage.words)
      const text = readable(passage.text)
      return text ? [{
        start: Number(passage.start_seconds ?? passage.start ?? 0),
        end: Number(passage.end_seconds ?? passage.end ?? 0),
        text,
      }] : []
    })
  }
  const segments = data.segments || data.utterances || data.cues
  if (Array.isArray(segments) && segments.length) {
    return segments.flatMap((segment) => {
      if (Array.isArray(segment.words) && segment.words.length) return linesFromWords(segment.words)
      const text = readable(segment.text)
      return text ? [{
        start: Number(segment.start ?? segment.from ?? segment.start_seconds ?? 0),
        end: Number(segment.end ?? segment.to ?? segment.end_seconds ?? 0),
        text,
      }] : []
    })
  }
  const words = data.words || data.tokens
  if (!Array.isArray(words)) return []
  return linesFromWords(words)
}

function existingJob(jobsRoot, jobId) {
  const root = path.resolve(jobsRoot)
  const id = path.basename(String(jobId || "").trim())
  if (!id || id === "." || id === "..") return null
  const dir = path.resolve(root, id)
  if (dir !== root && !dir.startsWith(root + path.sep)) return null
  const resultFile = path.join(dir, "result.json")
  if (!fs.existsSync(resultFile)) return null
  let previous = {}
  try { previous = JSON.parse(fs.readFileSync(resultFile, "utf8")) } catch { previous = {} }
  return { id, dir, previous }
}

function clearFreshAnalysis(jobDir) {
  fs.rmSync(path.join(jobDir, "frames"), { recursive: true, force: true })
  for (const name of ["transcript.json", "ANALYSIS.md", "TIMELINE.md", "hear.wav"]) {
    fs.rmSync(path.join(jobDir, name), { force: true })
  }
  try {
    for (const name of fs.readdirSync(jobDir)) {
      if (/^hear-\d+\.wav$/.test(name)) fs.rmSync(path.join(jobDir, name), { force: true })
    }
  } catch { /* 这一次还没有听过的声音文件 */ }
}

async function analyze({ engineRoot, jobsRoot, url, filePath, name, jobId, arkKey, onStatus, confirmSpend }) {
  const emit = onStatus || (() => {})
  const say = (event) => {
    if (typeof event !== "string") {
      emit(event)
      return
    }
    emit({ id: "prepare", label: "准备", ratio: null, detail: event })
  }
  resolveHypitLaunch()
  await ensureEngine(engineRoot, say)

  const kept = existingJob(jobsRoot, jobId)
  const id = kept ? kept.id : new Date().toISOString().replace(/[:.]/g, "-")
  const jobDir = kept ? kept.dir : path.join(jobsRoot, id)
  const previous = kept ? kept.previous : {}
  fs.mkdirSync(jobDir, { recursive: true })
  if (kept) clearFreshAnalysis(jobDir)

  let source = filePath
  if (url) {
    source = path.join(jobDir, "source.mp4")
    if (pageDownloadUrl(url)) {
      say({ id: "download", label: "打开页面找原片", ratio: null, detail: "在应用里打开视频页" })
      try {
        await downloadFromPage(url, source, (event) => say({ id: "download", label: "打开页面找原片", ...event }))
      } catch (pageError) {
        throw new Error(pageError.message || "打开页面后没有找到原片。")
      }
    } else {
      say({ id: "download", label: "下载视频", ratio: null })
      try {
        await run(["download", url, "--to", source, "--json"], { cwd: engineRoot, onStatus: say })
      } catch (error) {
        const message = String(error.message || "")
        if (!/拒绝了下载|fresh cookies|403|forbidden/i.test(message)) {
          throw new Error(toChinese(message) || "这条链接没能下载。把已经下好的视频拖进来。")
        }
        say({ id: "download", label: "打开页面找原片", ratio: null, detail: "直接下载被拒绝，改为打开视频页" })
        try {
          await downloadFromPage(url, source, (event) => say({ id: "download", label: "打开页面找原片", ...event }))
        } catch (pageError) {
          throw new Error(pageError.message || "打开页面后没有找到原片。")
        }
      }
    }
  }
  if (!source || !fs.existsSync(source)) throw new Error("没有找到视频文件")

  say({ id: "probe", label: "读取画面", ratio: null })
  const probe = parseJson((await run(["media", "probe", source, "--json"], { cwd: engineRoot })).stdout)

  say({ id: "boundaries", label: "查找变化", ratio: null })
  const boundaries = parseJson((await run(["media", "boundaries", source, "--json"], { cwd: engineRoot })).stdout)

  const every = everyFor(probe.duration || 8)
  const frameDir = path.join(jobDir, "frames")
  const expectedFrames = Math.max(1, Math.floor((Number(probe.duration) || 0) / every) + 1)
  say({ id: "frames", label: "抽帧", ratio: 0, current: 0, total: expectedFrames })
  const stopFrames = watchFrameCount(frameDir, (count) => {
    const total = Math.max(expectedFrames, count)
    say({
      id: "frames",
      label: "抽帧",
      ratio: total ? Math.min(0.92, count / total) : 0,
      current: count,
      total: expectedFrames,
    })
  })
  let frames
  try {
    frames = parseJson((await run(["media", "frames", source, "--every", String(every), "--to", frameDir, "--json"], {
      cwd: engineRoot,
    })).stdout)
  } finally {
    stopFrames()
  }
  const madeFrames = (frames.frames || []).length
  say({ id: "frames", label: "抽帧", ratio: 1, current: madeFrames, total: madeFrames || expectedFrames })

  let lines = []
  let transcript = null
  let transcriptError = ""
  let analysisCast = { characters: [], scenes: [], products: [] }
  let storyError = ""
  let review = { strengths: [], weaknesses: [] }
  let heard = { music: "", segments: [], model: "", error: "" }
  let acted = { action: "", beats: [], error: "" }
  say({ id: "transcript", label: "转写口播", ratio: null })
  const transcriptPath = path.join(jobDir, "transcript.json")
  const transcribe = () => run([
    "transcribe", source,
    "--to", transcriptPath,
    "--language", "zh",
    "--project", engineRoot,
  ], { cwd: engineRoot, onStatus: say })
  const readTranscript = () => {
    transcript = JSON.parse(fs.readFileSync(transcriptPath, "utf8"))
    lines = spokenLines(transcript, boundaries.candidates || [], probe.duration)
    if (!lines.length) lines = linesFromTranscript(transcript)
    lines = withFrames(lines, frames.frames || [])
  }
  try {
    await ensureWhisper(engineRoot, say)
    await transcribe()
    readTranscript()
  } catch (error) {
    const message = String(error.message || "")
    if (/ECONNREFUSED|127\.0\.0\.1:8766|本地转写没有打开/.test(message)) {
      try {
        await ensureWhisper(engineRoot, say)
        await transcribe()
        readTranscript()
      } catch (again) {
        transcriptError = toChinese(again.message) || "本地转写没有打开。"
      }
    } else {
      transcriptError = toChinese(message) || message
    }
  }
  if (transcriptError) {
    say({
      id: "transcript",
      label: "转写口播",
      ratio: 1,
      keep: true,
      detail: transcriptError,
    })
  }
  const frameLines = (frames.frames || []).filter((frame) => frame && frame.path).map((frame, index, list) => {
    const start = Number(frame.at) || 0
    const next = list[index + 1]
    const end = next && Number(next.at) > start ? Number(next.at) : start
    return { start, end, text: "", framePath: frame.path }
  })
  const modelLines = lines.length ? lines : frameLines
  if (modelLines.length) {
    if (!String(arkKey || "").trim()) {
      say({
        id: "story",
        label: "写故事和优缺点",
        ratio: 1,
        keep: true,
        detail: "设置里还没有方舟 API Key，这一步不调用模型。",
      })
    } else {
      const hearEstimate = estimateHearCost(probe.duration, !!hearModel() && !!probe.hasAudio)
      const estimate = estimateStoryCost(modelLines, { hear: hearEstimate, frames: frames.frames || [] })
      if (!lines.length) {
        estimate.detail = `口播没有转写出来。继续的话，会调用模型，按 ${modelLines.length} 张画面写故事和优缺点。口播的字补不出来。${hearEstimate.detail}预计约 ${estimate.money}。`
      }
      const pictureYuan = imageCharge(true).yuan
      const pictureMoney = pictureYuan < 0.01 ? "不到 0.01 元" : `${pictureYuan.toFixed(2)} 元`
      estimate.detail = `${estimate.detail} 看完之后会先把同一个场景、同一件素材并成一组，每组只出一张去掉人物的图，按最低画质，一张约 ${pictureMoney}。人物仍用原来的抽帧。`
      estimate.breakdown = `${estimate.breakdown} 去人出图按张计，带参考图一张 ${pictureMoney}。`
      const accepted = typeof confirmSpend === "function" ? await confirmSpend(estimate) : false
      if (!accepted) {
        say({
          id: "story",
          label: "写故事和优缺点",
          ratio: 1,
          keep: true,
          detail: "已跳过。这一步没有调用模型，故事和优缺点先空着。",
        })
      } else {
        heard = await hearFilm({
          source,
          jobDir,
          lines: modelLines,
          arkKey,
          duration: probe.duration,
          hasAudio: !!probe.hasAudio,
          onStatus: say,
        })
        const heardLines = applyHeard(modelLines, heard)
        if (heard.error) {
          say({
            id: "story",
            label: "写故事和优缺点",
            model: true,
            ratio: 0.2,
            keep: true,
            detail: heard.error,
          })
        }
        acted = await writeActions(frames.frames || [], arkKey, say)
        const actedLines = applyActions(heardLines, acted, frames.frames || [], probe.duration)
        if (acted.error) {
          say({
            id: "story",
            label: "写故事和优缺点",
            model: true,
            ratio: 0.24,
            keep: true,
            detail: acted.error,
          })
        }
        const reading = await writeStories(actedLines, arkKey, say)
        lines = reading.lines
        analysisCast = reading.cast || analysisCast
        storyError = reading.error || ""
        say({
          id: "story",
          label: "写故事和优缺点",
          model: true,
          ratio: 0.9,
          detail: "正在归并同一个场景。",
        })
        const grouped = await groupShots(reading.shots, analysisCast, arkKey)
        analysisCast = grouped.cast || analysisCast
        lines = bindStories(lines, grouped.links)
        const faces = await mosaicCharacterFaces(jobDir, analysisCast, say)
        const cleaned = await cleanCastPictures(jobDir, analysisCast, say)
        say({
          id: "story",
          label: "写故事和优缺点",
          model: true,
          ratio: 0.99,
          detail: "正在调用模型，汇总优缺点。",
        })
        review = await writeReview(lines, arkKey)
        if (faces.missed || cleaned.missed) {
          const parts = []
          if (faces.missed) parts.push(`${faces.missed} 张人脸没挡住`)
          if (cleaned.missed) parts.push(`${cleaned.missed} 张去人图没出来`)
          say({
            id: "story",
            label: "写故事和优缺点",
            model: true,
            ratio: 1,
            keep: true,
            detail: `${parts.join("，")}，这些先用原来的抽帧。`,
          })
        }
      }
    }
  }

  say({ id: "write", label: "写入分析稿", ratio: null })
  const savedUrl = String(url || previous.url || "").trim()
  const documents = writeReport({
    jobDir,
    source,
    url: savedUrl,
    probe,
    boundaries: boundaries.candidates || [],
    frames: frames.frames || [],
    lines,
    transcript,
    transcriptError,
    review,
    music: heard.music || "",
    hearError: heard.error || "",
    action: acted.action || "",
    actionError: acted.error || "",
  })
  const record = {
    ...previous,
    id,
    name: String(name || previous.name || "").trim().slice(0, 80),
    source,
    url: savedUrl,
    transcript: undefined,
    probe,
    boundaries: boundaries.candidates || [],
    frames: frames.frames || [],
    lines,
    stories: lines.map((line) => ({
      start: line.start,
      end: line.end,
      story: line.story || "",
      emotion: line.emotion || "",
      music: line.music || "",
      tone: line.tone || "",
      action: line.action || "",
    })).filter((line) => line.story || line.emotion || line.music || line.action),
    music: heard.music || "",
    hearError: heard.error || "",
    action: acted.action || "",
    actionError: acted.error || "",
    cast: analysisCast,
    transcriptError,
    storyError,
    review,
    jobDir,
    ...documents,
  }
  fs.writeFileSync(path.join(jobDir, "result.json"), JSON.stringify(record, null, 2))
  seedAnalysisScript(jobDir, lines, analysisCast)
  return record
}

module.exports = { analyze, linesFromTranscript, resolveHypitLaunch }
