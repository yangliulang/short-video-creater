const projectsNode = document.querySelector("#projects")
const emptyNode = document.querySelector("#history-empty")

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

function render(projects) {
  const shown = projects.slice(0, 10)
  document.body.classList.toggle("home-start", shown.length === 0)
  projectsNode.replaceChildren()
  if (!shown.length) showEmpty("还没有项目。\n新建之后会留在这里，并标出它走到哪一步。", "film")
  else emptyNode.hidden = true
  for (const project of shown) projectsNode.append(renderProject(project, reportError))
}

document.querySelector("#analyze-existing").addEventListener("click", () => {
  location.assign(pageHref("script", { mode: "piece" }))
})

document.querySelector("#open-watch").addEventListener("click", () => {
  location.assign(pageHref("watch"))
})

document.querySelector("#open-posters").addEventListener("click", () => {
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
