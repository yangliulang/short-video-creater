const filmsNode = document.querySelector("#projects-films")
const postersNode = document.querySelector("#projects-posters")
const filmsEmpty = document.querySelector("#films-empty")
const postersEmpty = document.querySelector("#posters-empty")
const countNode = document.querySelector("#archive-count")
const timeInput = document.querySelector("#filter-time")
const titleInput = document.querySelector("#filter-title")
const stageInput = document.querySelector("#filter-stage")
const projectBoard = document.querySelector(".project-board")
const projectLinks = createBoardLinks({
  board: projectBoard,
  wires: projectBoard && projectBoard.querySelector(".board-link-wires"),
  actions: projectBoard && projectBoard.querySelector(".board-link-actions"),
  toast: showToast,
})
window.projectBoardLinks = projectLinks

let projects = []
let titleQuery = ""

function setEmpty(node, message, icon) {
  const mark = node.querySelector(".list-empty-mark")
  if (mark.dataset.icon !== icon) {
    mark.dataset.icon = icon
    mark.classList.remove("with-icon")
    mark.querySelector(".icon")?.remove()
    mountIcons(mark)
  }
  node.querySelector("p").textContent = message
  node.hidden = false
}

function reportError(message) {
  if (!filmsNode.childElementCount && !postersNode.childElementCount) setEmpty(filmsEmpty, message, "info")
  else showToast(message)
}

function matches(project) {
  const time = timeInput.value
  if (time === "today" && !sameDay(project.updated, 0)) return false
  if (time === "yesterday" && !sameDay(project.updated, 1)) return false
  if (time === "earlier" && (sameDay(project.updated, 0) || sameDay(project.updated, 1))) return false
  const query = titleQuery
  if (query && !String(project.title || "").includes(query) && !String(project.name || "").includes(query)) return false
  const stage = stageInput.value
  const current = project.stage && project.stage.current
  if (stage && current !== stage) return false
  return true
}

function paintColumn(node, empty, shown, owned, noun, icon) {
  if (shown.length) {
    empty.hidden = true
    const fragment = document.createDocumentFragment()
    for (const project of shown) fragment.append(renderProject(project, reportError))
    node.replaceChildren(fragment)
    return
  }
  node.replaceChildren()
  const filtered = timeInput.value || titleQuery || stageInput.value
  setEmpty(empty, owned && filtered ? `没有符合的${noun}。` : `还没有${noun}。`, owned && filtered ? "search" : icon)
}

function render() {
  const listed = projects.filter((project) => !project.free)
  const films = listed.filter((project) => !project.poster)
  const posters = listed.filter((project) => project.poster)
  const filmsShown = films.filter(matches)
  const postersShown = posters.filter(matches)
  paintColumn(filmsNode, filmsEmpty, filmsShown, films.length, "短视频项目", "film")
  paintColumn(postersNode, postersEmpty, postersShown, posters.length, "商品图片项目", "image")
  const total = filmsShown.length + postersShown.length
  countNode.hidden = total === 0
  countNode.textContent = total ? `短视频 ${filmsShown.length} 条 · 商品图片 ${postersShown.length} 条` : ""
  window.archiveProjectsReady = true
  window.archiveProjectIds = new Set(projects.map((project) => project.id))
  if (typeof window.refreshProjectTasks === "function") window.refreshProjectTasks()
  projectLinks.refresh()
}

function loadProjects() {
  window.pianxi.listJobs().then((items) => {
    projects = items
    render()
  }).catch(() => {
    reportError("项目列表没有读出来。")
  })
}

function searchByTitle() {
  titleQuery = titleInput.value.trim()
  render()
}

timeInput.addEventListener("change", render)
document.querySelector("#filter-title-go").addEventListener("click", searchByTitle)
titleInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") searchByTitle()
})
stageInput.addEventListener("change", render)

const projectScroll = document.querySelector(".project-scroll")

function watchHistoryTuck() {
  if (!projectScroll) return
  let lastTop = projectScroll.scrollTop
  projectScroll.addEventListener("scroll", () => {
    const top = projectScroll.scrollTop
    const delta = top - lastTop
    lastTop = top
    if (top <= 8) {
      document.body.classList.remove("is-history-tucked")
      return
    }
    if (delta > 4) document.body.classList.add("is-history-tucked")
    else if (delta < -4) document.body.classList.remove("is-history-tucked")
  }, { passive: true })
}

watchHistoryTuck()
loadProjects()
window.addEventListener("pageshow", loadProjects)
window.addEventListener("pianxi-jobs-changed", loadProjects)
