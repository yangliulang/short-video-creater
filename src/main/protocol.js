const path = require("path")
const { protocol, net } = require("electron")
const { pathToFileURL } = require("url")
const { jobsRoot } = require("./files")

const allowedSources = new Set()

function allowSource(file) {
  if (file) allowedSources.add(path.resolve(file))
}

function registerProtocol() {
  protocol.handle("pianxi", (request) => {
    const url = new URL(request.url)
    const file = url.searchParams.get("path") || ""
    const root = path.resolve(jobsRoot())
    const resolved = path.resolve(file)
    const insideJobs = resolved === root || resolved.startsWith(root + path.sep)
    if (!insideJobs && !allowedSources.has(resolved)) {
      return new Response("forbidden", { status: 403 })
    }
    const headers = new Headers()
    const range = request.headers.get("range")
    if (range) headers.set("Range", range)
    return net.fetch(pathToFileURL(resolved).toString(), { headers })
  })
}

module.exports = { registerProtocol, allowSource }
