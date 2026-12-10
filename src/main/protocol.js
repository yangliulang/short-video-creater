const fs = require("fs")
const path = require("path")
const { Readable } = require("stream")
const { protocol } = require("electron")
const { jobsRoot } = require("./files")

const FILE_TYPES = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/x-m4v",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
}

const allowedSources = new Set()

function allowSource(file) {
  if (file) allowedSources.add(path.resolve(file))
}

function readAllowedImage(file) {
  const resolved = path.resolve(String(file || ""))
  if (!allowedSources.has(resolved)) return null
  const type = FILE_TYPES[path.extname(resolved).toLowerCase()]
  if (!type || !type.startsWith("image/")) return null
  try {
    const stat = fs.statSync(resolved)
    if (!stat.isFile() || stat.size <= 0 || stat.size > 32 * 1024 * 1024) return null
    return { mime: type, data: fs.readFileSync(resolved).toString("base64") }
  } catch {
    return null
  }
}

function postersRoot() {
  return path.join(path.dirname(jobsRoot()), "posters")
}

function registerProtocol() {
  protocol.handle("pianxi", (request) => {
    const url = new URL(request.url)
    const file = url.searchParams.get("path") || ""
    const root = path.resolve(jobsRoot())
    const posters = path.resolve(postersRoot())
    const resolved = path.resolve(file)
    const insideJobs = resolved === root || resolved.startsWith(root + path.sep)
    const insidePosters = resolved === posters || resolved.startsWith(posters + path.sep)
    if (!insideJobs && !insidePosters && !allowedSources.has(resolved)) {
      return new Response("forbidden", { status: 403 })
    }
    return fileResponse(resolved, request)
  })
}

function audioFileResponse(resolved, total, type, request) {
  const data = fs.readFileSync(resolved)
  const range = request.headers.get("range")
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range) || []
    let start = match[1] ? Number(match[1]) : 0
    let end = match[2] ? Number(match[2]) : total - 1
    if (!Number.isFinite(start) || start < 0) start = 0
    if (!Number.isFinite(end) || end >= total) end = total - 1
    if (start >= total || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } })
    }
    const slice = data.subarray(start, end + 1)
    return new Response(slice, {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Length": String(slice.length),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
      },
    })
  }
  return new Response(data, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(data.length),
      "Accept-Ranges": "bytes",
    },
  })
}

function fileResponse(resolved, request) {
  let stat
  try { stat = fs.statSync(resolved) } catch {
    return new Response("missing", { status: 404 })
  }
  if (!stat.isFile()) return new Response("missing", { status: 404 })
  const total = stat.size
  const type = FILE_TYPES[path.extname(resolved).toLowerCase()] || "application/octet-stream"
  if (type.startsWith("audio/") && total > 0 && total <= 8 * 1024 * 1024) {
    return audioFileResponse(resolved, total, type, request)
  }
  const range = request.headers.get("range")
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range) || []
    let start = match[1] ? Number(match[1]) : 0
    let end = match[2] ? Number(match[2]) : total - 1
    if (!Number.isFinite(start) || start < 0) start = 0
    if (!Number.isFinite(end) || end >= total) end = total - 1
    if (start >= total || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } })
    }
    return new Response(Readable.toWeb(fs.createReadStream(resolved, { start, end })), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
      },
    })
  }
  return new Response(Readable.toWeb(fs.createReadStream(resolved)), {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
    },
  })
}

module.exports = { registerProtocol, allowSource, readAllowedImage }
