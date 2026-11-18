const fs = require("fs")
const path = require("path")
const { app } = require("electron")

function linksFile() {
  return path.join(app.getPath("userData"), "task-links.json")
}

function cleanKey(value) {
  return String(value || "").trim()
}

function readLinks() {
  try {
    const data = JSON.parse(fs.readFileSync(linksFile(), "utf8"))
    return (Array.isArray(data.links) ? data.links : [])
      .map((item) => ({
        id: cleanKey(item && item.id),
        film: cleanKey(item && item.film),
        poster: cleanKey(item && item.poster),
      }))
      .filter((item) => item.id && item.film && item.poster)
  } catch {
    return []
  }
}

function writeLinks(links) {
  fs.mkdirSync(path.dirname(linksFile()), { recursive: true })
  fs.writeFileSync(linksFile(), JSON.stringify({ links: links.slice(0, 200) }, null, 2))
}

function listTaskLinks() {
  return readLinks()
}

function linkTaskPair(film, poster) {
  const filmKey = cleanKey(film)
  const posterId = cleanKey(poster)
  if (!filmKey || !posterId) throw new Error("先点到两边的卡片再关联。")
  const links = readLinks().filter((item) => item.film !== filmKey && item.poster !== posterId)
  const item = {
    id: `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    film: filmKey,
    poster: posterId,
  }
  links.unshift(item)
  writeLinks(links)
  return item
}

function unlinkTaskPair(input) {
  const id = cleanKey(input && input.id)
  const film = cleanKey(input && input.film)
  const poster = cleanKey(input && input.poster)
  const links = readLinks().filter((item) => {
    if (id && item.id === id) return false
    if (film && item.film === film) return false
    if (poster && item.poster === poster) return false
    return true
  })
  writeLinks(links)
  return links
}

module.exports = { listTaskLinks, linkTaskPair, unlinkTaskPair }
