const projectsNode = document.querySelector("#projects")
const emptyNode = document.querySelector("#archive-empty")
const countNode = document.querySelector("#archive-count")
const timeInput = document.querySelector("#filter-time")
const titleInput = document.querySelector("#filter-title")
const stageInput = document.querySelector("#filter-stage")

let projects = []
let titleQuery = ""

function showEmpty(message, icon) {
  const mark = emptyNode.querySelector(".records-empty-mark")
  if (mark.dataset.icon !== icon) {
    mark.dataset.icon = icon
    mark.classList.remove("with-icon")
    mark.querySelector(".icon")?.remove()
    mountIcons(mark)
  }
  emptyNode.querySelector("p").textContent = message
  emptyNode.hidden = false
}

function reportError(message) {
  if (!projectsNode.childElementCount) showEmpty(message, "info")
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

function render() {
  const shown = projects.filter(matches)
  projectsNode.replaceChildren()
  const filtered = timeInput.value || titleQuery || stageInput.value
  countNode.hidden = shown.length === 0
  countNode.textContent = shown.length ? `共 ${shown.length} 条` : ""
  if (!shown.length) showEmpty(projects.length && filtered ? "没有符合的项目。" : "还没有项目。", projects.length && filtered ? "search" : "film")
  else emptyNode.hidden = true
  for (const project of shown) projectsNode.append(renderProject(project, reportError))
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
loadProjects()
window.addEventListener("pageshow", loadProjects)
window.addEventListener("pianxi-jobs-changed", loadProjects)
