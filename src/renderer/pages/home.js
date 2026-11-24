const filmsNode = document.querySelector("#projects-films")
const postersNode = document.querySelector("#projects-posters")
const filmsEmpty = document.querySelector("#films-empty")
const postersEmpty = document.querySelector("#posters-empty")
const projectBoard = document.querySelector(".project-board")
const projectLinks = createBoardLinks({
  board: projectBoard,
  wires: projectBoard && projectBoard.querySelector(".board-link-wires"),
  actions: projectBoard && projectBoard.querySelector(".board-link-actions"),
  toast: showToast,
})

function reportError(message) {
  showToast(message)
}

function paintColumn(node, empty, items, message) {
  node.replaceChildren()
  empty.hidden = items.length > 0
  empty.querySelector("p").textContent = message
  for (const project of items) node.append(renderProject(project, reportError))
}

function render(projects) {
  const films = projects.filter((project) => !project.poster).slice(0, 10)
  const posters = projects.filter((project) => project.poster).slice(0, 10)
  document.body.classList.toggle("home-start", projects.length === 0)
  paintColumn(filmsNode, filmsEmpty, films, "还没有短视频项目。")
  paintColumn(postersNode, postersEmpty, posters, "还没有商品图片项目。")
  projectLinks.refresh()
}

document.querySelector("#analyze-existing").addEventListener("click", () => {
  location.assign(pageHref("script", { mode: "piece" }))
})

document.querySelector("#open-watch").addEventListener("click", () => {
  location.assign(pageHref("watch"))
})

document.querySelector("#open-long").addEventListener("click", async () => {
  const button = document.querySelector("#open-long")
  const name = await askProjectName()
  if (!name) return
  button.disabled = true
  try {
    const created = await window.pianxi.createLong(name)
    location.assign(pageHref("long", { job: created.id }))
  } catch (error) {
    button.disabled = false
    showToast(error.message || "没有建起来。")
  }
})

document.querySelector("#open-free").addEventListener("click", () => {
  location.assign(pageHref("free"))
})

document.querySelector("#open-posters").addEventListener("click", async () => {
  try {
    await window.pianxi.beginPoster()
  } catch (error) {
    showToast(error && error.message ? error.message : "产品图没有打开。")
    return
  }
  location.assign(pageHref("posters"))
})

document.querySelector("#open-archive").addEventListener("click", () => {
  location.assign(pageHref("archive"))
})

document.querySelector("#build-blank").addEventListener("click", async () => {
  const button = document.querySelector("#build-blank")
  const name = await askProjectName()
  if (!name) return
  button.disabled = true
  try {
    const created = await window.pianxi.createScript(name)
    location.assign(pageHref("script", { job: created.id }))
  } catch (error) {
    button.disabled = false
    showToast(error.message || "没有建起来。")
  }
})

function loadProjects() {
  window.pianxi.listJobs().then(render).catch(() => {
    document.body.classList.remove("home-start")
    reportError("项目列表没有读出来。")
  })
}

loadProjects()
window.addEventListener("pageshow", loadProjects)
window.addEventListener("pianxi-jobs-changed", loadProjects)
