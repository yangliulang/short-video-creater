const fs = require("fs")
const path = require("path")
const { app } = require("electron")
const { linkedMergeDir } = require("./merge-linked")

function linksFile() {
  return path.join(app.getPath("userData"), "task-links.json")
}

function cleanKey(value) {
  return String(value || "").trim()
}

function folderPath(value) {
  const dir = cleanKey(value)
  if (!dir) return ""
  try {
    return fs.statSync(dir).isDirectory() ? dir : ""
  } catch {
    return ""
  }
}

function readLinks() {
  try {
    const data = JSON.parse(fs.readFileSync(linksFile(), "utf8"))
    return (Array.isArray(data.links) ? data.links : [])
      .map((item) => ({
        id: cleanKey(item && item.id),
        film: cleanKey(item && item.film),
        poster: cleanKey(item && item.poster),
        mergedDir: cleanKey(item && item.mergedDir),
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

function presentLink(item) {
  return {
    id: item.id,
    film: item.film,
    poster: item.poster,
    mergedDir: folderPath(item.mergedDir),
  }
}

function listTaskLinks() {
  const links = readLinks()
  let dirty = false
  for (const item of links) {
    if (item.mergedDir && !folderPath(item.mergedDir)) {
      item.mergedDir = ""
      dirty = true
    }
    if (!item.mergedDir) {
      const guessed = folderPath(linkedMergeDir(item.film, item.poster))
      if (guessed) {
        item.mergedDir = guessed
        dirty = true
      }
    }
  }
  if (dirty) writeLinks(links)
  return links.map(presentLink)
}

function rememberLinkedMerge(film, poster, dir) {
  const filmKey = cleanKey(film)
  const posterId = cleanKey(poster)
  const folder = folderPath(dir)
  if (!filmKey || !posterId || !folder) return listTaskLinks()
  const links = readLinks()
  let found = false
  for (const item of links) {
    if (item.film === filmKey && item.poster === posterId) {
      item.mergedDir = folder
      found = true
    }
  }
  if (found) writeLinks(links)
  return listTaskLinks()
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
  return listTaskLinks().find((link) => link.id === item.id) || presentLink(item)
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
  return listTaskLinks()
}

module.exports = { listTaskLinks, linkTaskPair, unlinkTaskPair, rememberLinkedMerge }
