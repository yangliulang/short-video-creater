const { readSettings, writeSettings } = require("./settings-store")

const MODELS_URL = "https://ark.cn-beijing.volces.com/api/v3/models"
const CHAT_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const IMAGE_URL = "https://ark.cn-beijing.volces.com/api/v3/images/generations"
const VIDEO_URL = "https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks"
const OPEN_PAGE = "https://console.volcengine.com/ark/region:cn-beijing/openManagement?advancedActiveKey=model"

const KINDS = {
  language: {
    field: "arkLanguageModel",
    defaults: ["doubao-seed-2-1-turbo-260628", "doubao-seed-2-0-pro-260215"],
  },
  image: {
    field: "arkImageModel",
    defaults: ["doubao-seedream-5-5-261028"],
  },
  video: {
    field: "arkVideoModel",
    defaults: ["doubao-seedance-2-5-260628"],
  },
}

function modelId(value) {
  const id = String(value || "").trim()
  return /^[\w.-]{4,120}$/.test(id) ? id : ""
}

function kindOf(item) {
  const domain = String(item && item.domain || "")
  if (domain === "ImageGeneration") return "image"
  if (domain === "VideoGeneration") return "video"
  if (domain === "LLM" || domain === "VLM") return "language"
  return ""
}

function readError(body) {
  try {
    const error = JSON.parse(body).error || {}
    return { code: String(error.code || ""), message: String(error.message || "") }
  } catch {
    return { code: "", message: String(body || "") }
  }
}

function closedError(error) {
  const text = `${error.code} ${error.message}`
  return /ModelNotOpen|ServiceNotOpen|QuotaExceeded|has not activated|activate the model service/i.test(text)
}

function probeRequest(kind, item) {
  const id = item.id
  if (kind === "image") {
    return { url: IMAGE_URL, body: { model: id, prompt: "1", size: "1x1", response_format: "url", watermark: false } }
  }
  if (kind === "video") {
    return {
      url: VIDEO_URL,
      body: { model: id, content: [{ type: "text", text: "1" }], duration: 0, resolution: "720p" },
    }
  }
  return {
    url: CHAT_URL,
    body: { model: id, messages: [{ role: "user", content: "1" }], max_tokens: 1 },
  }
}

function openedFrom(status, body, kind) {
  const error = readError(body)
  if (error.code === "AccountOverdueError" || /overdue balance/i.test(error.message)) {
    throw new Error("方舟账户有欠费。这把 Key 是好的，到方舟控制台把欠费补上，再来检测。")
  }
  if (status === 401 || (status === 403 && /Authentication|InvalidApiKey|Unauthorized/i.test(`${error.code} ${error.message}`))) {
    throw new Error("这把 Key 没有通过。到设置里核对一下。")
  }
  if (closedError(error) || /InvalidEndpointOrModel\.(NotFound|ModelIDAccessDisabled)/i.test(error.code)) return false
  if (status >= 200 && status < 300) return true
  if (kind !== "language" && /InvalidParameter|MissingParameter/i.test(error.code) && /size|resolution|pixel|duration|dimension|width|height|尺寸|分辨率|时长/i.test(error.message)) return true
  return null
}

async function modelOpened(key, kind, item) {
  const request = probeRequest(kind, item)
  let response
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    return null
  }
  const body = await response.text()
  if (kind === "video" && response.status >= 200 && response.status < 300) {
    try {
      const taskId = JSON.parse(body).id
      if (taskId) {
        await fetch(`${VIDEO_URL}/${encodeURIComponent(taskId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${key}` },
        })
      }
    } catch { /* 尺寸不对的请求不该生成成片 */ }
  }
  return openedFrom(response.status, body, kind)
}

async function markOpened(key, groups) {
  const jobs = []
  const seen = new Map()
  for (const kind of Object.keys(groups)) {
    for (const item of groups[kind]) {
      const bucket = `${kind}:${item.name || item.id}`
      let job = seen.get(bucket)
      if (!job) {
        job = { kind, item, peers: [] }
        seen.set(bucket, job)
        jobs.push(job)
      }
      job.peers.push(item)
    }
  }
  let cursor = 0
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++]
      const opened = await modelOpened(key, job.kind, job.item)
      for (const peer of job.peers) peer.opened = opened
    }
  }
  const width = Math.min(4, jobs.length)
  await Promise.all(Array.from({ length: width }, () => worker()))
}

function arkModel(kind, fallback) {
  const spec = KINDS[kind]
  if (!spec) return modelId(fallback)
  const saved = modelId(readSettings()[spec.field])
  if (saved) return saved
  return modelId(fallback) || spec.defaults[0]
}

function openedArkModel(kind, wanted) {
  const id = modelId(wanted)
  const spec = KINDS[kind]
  if (!id || !spec) return ""
  const settings = readSettings()
  const list = settings.arkCatalog && Array.isArray(settings.arkCatalog[kind]) ? settings.arkCatalog[kind] : []
  if (list.some((item) => item && item.id === id && item.opened === true)) return id
  if (modelId(settings[spec.field]) === id) return id
  return ""
}

async function listArkModels() {
  const current = readSettings()
  const key = String(current.arkKey || "").trim()
  if (!key) throw new Error("先填上方舟 API Key。")
  let response
  try {
    response = await fetch(MODELS_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw new Error("没有连上方舟。检查一下网络后再试。")
  }
  if (response.status === 401 || response.status === 403) throw new Error("这把 Key 没有通过。到设置里核对一下。")
  const body = await response.text()
  if (!response.ok) throw new Error("模型名单没有读出来。可以再试一次。")
  let data
  try { data = JSON.parse(body) } catch { throw new Error("模型名单没有读出来。可以再试一次。") }
  const groups = { language: [], image: [], video: [] }
  const seen = { language: new Set(), image: new Set(), video: new Set() }
  for (const item of Array.isArray(data && data.data) ? data.data : []) {
    const id = modelId(item && item.id)
    const kind = kindOf(item)
    const status = String(item && item.status || "")
    if (!kind || !id || seen[kind].has(id)) continue
    if (status && status !== "Published" && status !== "Retiring") continue
    seen[kind].add(id)
    groups[kind].push({
      id,
      name: String(item.name || id),
      status,
      opened: null,
    })
  }
  await markOpened(key, groups)
  const picked = {}
  const patch = {}
  for (const kind of Object.keys(KINDS)) {
    const field = KINDS[kind].field
    const openIds = groups[kind].filter((item) => item.opened === true).map((item) => item.id)
    const saved = modelId(current[field])
    const preferred = [saved, ...KINDS[kind].defaults].find((id) => openIds.includes(id)) || openIds[0] || ""
    picked[kind] = preferred
    if (preferred !== saved) patch[field] = preferred
    groups[kind].sort((a, b) => Number(b.opened === true) - Number(a.opened === true))
  }
  const present = (item) => ({ id: item.id, name: item.name, status: item.status, opened: item.opened })
  const catalog = {
    language: groups.language.map(present),
    image: groups.image.map(present),
    video: groups.video.map(present),
  }
  writeSettings({ ...patch, arkCatalog: catalog })
  return { ...catalog, picked, openPage: OPEN_PAGE }
}

module.exports = { arkModel, openedArkModel, listArkModels, modelId }
