let recorder = null
let stream = null
let audio = null
let sampleTimer = 0
let beatTimer = 0
let uploadUrl = ""
let beatUrl = ""
let doneUrl = ""
let uploads = Promise.resolve()
let stopping = null
let endedSent = false
let peak = 0

function cleanupAudio() {
  if (sampleTimer) clearInterval(sampleTimer)
  if (beatTimer) clearInterval(beatTimer)
  sampleTimer = 0
  beatTimer = 0
  peak = 0
  if (audio) {
    audio.close().catch(() => {})
    audio = null
  }
  if (stream) {
    for (const track of stream.getTracks()) track.stop()
    stream = null
  }
  recorder = null
}

async function postChunk(body) {
  if (!uploadUrl || !body || !body.byteLength) return
  const job = uploads.then(async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(uploadUrl, {
          method: "POST",
          body,
          headers: { "Content-Type": "application/octet-stream" },
          cache: "no-store",
        })
        if (res.ok) return
      } catch { /* 再送一次 */ }
    }
  })
  uploads = job.catch(() => {})
  return job
}

function postBeat(level) {
  if (!beatUrl) return
  fetch(beatUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ level }),
    cache: "no-store",
  }).catch(() => {})
}

function postEnded() {
  if (endedSent || !doneUrl) return
  endedSent = true
  fetch(doneUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  }).catch(() => {})
}

function watchLevel() {
  if (!audio || !stream) return
  const source = audio.createMediaStreamSource(stream)
  const analyser = audio.createAnalyser()
  analyser.fftSize = 2048
  source.connect(analyser)
  source.connect(audio.destination)
  const data = new Uint8Array(analyser.fftSize)
  sampleTimer = setInterval(() => {
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i += 1) {
      const n = (data[i] - 128) / 128
      sum += n * n
    }
    const rms = Math.sqrt(sum / data.length)
    if (rms > peak) peak = rms
  }, 200)
  beatTimer = setInterval(() => {
    const level = peak
    peak = 0
    postBeat(level)
  }, 1000)
}

async function openStream(streamId) {
  const mandatory = {
    audio: {
      mandatory: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  }
  try {
    return await navigator.mediaDevices.getUserMedia(mandatory)
  } catch {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId,
      },
      video: false,
    })
  }
}

async function begin(message) {
  await stopRecording()
  stopping = null
  endedSent = false
  uploadUrl = String(message.upload || "")
  beatUrl = String(message.beat || "")
  doneUrl = String(message.done || "")
  uploads = Promise.resolve()
  stream = await openStream(String(message.streamId || ""))
  const tracks = stream.getAudioTracks()
  if (!tracks.length) throw new Error("这个页面还没有声音")
  audio = new AudioContext()
  await audio.resume()
  watchLevel()
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm"
  recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 })
  recorder.addEventListener("dataavailable", (event) => {
    if (!event.data || !event.data.size) return
    event.data.arrayBuffer().then((body) => postChunk(body)).catch(() => {})
  })
  for (const track of tracks) {
    track.addEventListener("ended", () => { stopRecording() })
  }
  recorder.start(1000)
  return { ok: true }
}

function stopRecording() {
  if (stopping) return stopping
  const current = recorder
  stopping = (async () => {
    if (current && current.state !== "inactive") {
      await new Promise((resolve) => {
        current.addEventListener("stop", () => resolve(), { once: true })
        try { current.requestData() } catch { /* 停的时候再收 */ }
        try { current.stop() } catch { resolve() }
      })
    }
    await uploads
    cleanupAudio()
    postEnded()
    return { ok: true }
  })()
  return stopping
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || (message.action !== "record" && message.action !== "stop")) return
  const job = message.action === "record" ? begin(message) : stopRecording()
  job.then(
    (result) => sendResponse(result || { ok: true }),
    (error) => sendResponse({ ok: false, reason: "capture", note: String(error && error.message || error || "") }),
  )
  return true
})
