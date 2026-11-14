const fs = require("fs")
const path = require("path")
const { execFile } = require("child_process")
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron")
const { analyze } = require("../analysis/hypit")
const { readSettings, writeSettings } = require("./settings-store")
const { jobsRoot, resolveJob, presentImage, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { presentRecord, latestRecord, listJobs, recordFromDir, renameJob, deleteJob } = require("./job-store")
const { loadScript, createBlankJob, saveScript, restoreScript } = require("./script-store")
const { generateCharacterImage } = require("./ark-images")
const { generateFilm, estimateFilm, refreshFilmTasks } = require("./ark-video")
const { dropFilmTask, openGroupFilms, readTasks } = require("./film-tasks")
const { estimatePrompt, optimizePrompt, estimateIdea, writeIdea } = require("./ark-prompt")
const { readPromptVersions, rememberPromptVersion, usePromptVersion, keepPromptVersion, forgetPromptVersion } = require("./prompt-versions")
const { presentCast, saveRole, deleteRole, removePreview, addPreviews } = require("./cast-store")
const { listRemoteLogs, clearRemoteLogs } = require("./remote-log")
const { listBills } = require("./bill")
const { listWatchAccounts, addWatchAccount, noteWatchAccount, removeWatchAccount } = require("./watch-store")
const { listTodayClips, collectClip, clipForAnalysis } = require("./watch-clips")
const { applyWindowTheme } = require("./window-theme")

function openFilmFolder(dir) {
  const folder = path.resolve(String(dir || ""))
  const parent = path.dirname(folder)
  if (!folder || parent === folder) return shell.openPath(folder)
  const script = `tell application "Finder"
    activate
    set parentFolder to POSIX file ${JSON.stringify(parent)} as alias
    set childFolder to POSIX file ${JSON.stringify(folder)} as alias
    set parentPath to ${JSON.stringify(parent + path.sep)}
    set childPath to ${JSON.stringify(folder + path.sep)}
    set theWindow to missing value
    repeat with candidate in Finder windows
      try
        set here to POSIX path of (target of candidate as alias)
        if here is parentPath or here starts with parentPath then set theWindow to candidate
      end try
    end repeat
    if theWindow is missing value then
      set theWindow to make new Finder window to parentFolder
    else
      set target of theWindow to parentFolder
    end if
    delay 0.35
    set target of theWindow to childFolder
  end tell`
  return new Promise((resolve) => {
    execFile("osascript", ["-e", script], { timeout: 8000 }, (error) => {
      if (error) resolve(shell.openPath(folder))
      else resolve("")
    })
  })
}

function registerIpc() {
  ipcMain.handle("theme:set", (_event, theme) => applyWindowTheme(theme))
  ipcMain.handle("settings:get", () => readSettings())
  ipcMain.handle("settings:set", (_event, next) => writeSettings(next || {}))
  ipcMain.handle("cast:list", () => presentCast())
  ipcMain.handle("cast:save-role", (_event, role) => saveRole(role || {}))
  ipcMain.handle("cast:delete-role", (_event, id) => deleteRole(String(id || "")))
  ipcMain.handle("cast:remove-preview", (_event, roleId, shotId) => removePreview(String(roleId || ""), String(shotId || "")))
  ipcMain.handle("cast:pick-previews", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择认人图",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return []
    return picked.filePaths.map((file) => {
      const resolved = path.resolve(file)
      allowSource(resolved)
      return { path: resolved, url: frameUrl(resolved) }
    })
  })
  ipcMain.handle("cast:add-previews", (_event, roleId, paths) => addPreviews(String(roleId || ""), paths || []))
  ipcMain.handle("dialog:video", async () => {
    const picked = await dialog.showOpenDialog({
      title: "选择视频",
      properties: ["openFile"],
      filters: [{ name: "视频", extensions: ["mp4", "mov", "mkv", "webm"] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return ""
    return picked.filePaths[0]
  })
  ipcMain.handle("file:open", (_event, file) => {
    const resolved = path.resolve(String(file || ""))
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return "找不到文件"
    return shell.openPath(resolved)
  })
  ipcMain.handle("job:latest", () => latestRecord())
  ipcMain.handle("job:list", () => listJobs())
  ipcMain.handle("job:get", (_event, id) => {
    const dir = resolveJob(id)
    return dir ? recordFromDir(dir) : null
  })
  ipcMain.handle("job:rename", (_event, id, name) => renameJob(id, name))
  ipcMain.handle("job:delete", (_event, id) => deleteJob(String(id || "")))
  ipcMain.handle("script:load", (_event, id) => loadScript(String(id || "")))
  ipcMain.handle("script:create", (_event, name) => createBlankJob(name))
  ipcMain.handle("script:save", (_event, id, draft, commit) => saveScript(String(id || ""), draft, { commit: !!commit }))
  ipcMain.handle("script:restore", (_event, id, which) => restoreScript(String(id || ""), String(which || "")))
  ipcMain.handle("script:generate-character", (_event, id, input) => {
    return generateCharacterImage(String(id || ""), input || {})
  })
  ipcMain.handle("script:estimate-film", (_event, input) => estimateFilm(input || {}))
  ipcMain.handle("script:estimate-prompt", (_event, text, kind) => estimatePrompt(text, kind))
  ipcMain.handle("script:optimize-prompt", (_event, text, kind) => optimizePrompt(text, kind))
  ipcMain.handle("script:estimate-idea", (_event, input) => estimateIdea(input || {}))
  ipcMain.handle("script:write-idea", (_event, id, input) => writeIdea(String(id || ""), input || {}))
  ipcMain.handle("script:prompt-versions", (_event, id) => readPromptVersions(String(id || "")))
  ipcMain.handle("script:remember-prompt", (_event, id, input) => rememberPromptVersion(String(id || ""), input || {}))
  ipcMain.handle("script:use-prompt", (_event, id, versionId) => usePromptVersion(String(id || ""), versionId))
  ipcMain.handle("script:keep-prompt", (_event, id, versionId, prompt) => keepPromptVersion(String(id || ""), versionId, prompt))
  ipcMain.handle("script:forget-prompt", (_event, id, versionId) => forgetPromptVersion(String(id || ""), versionId))
  ipcMain.handle("script:generate-film", (event, id, input) => {
    return generateFilm(String(id || ""), input || {}, (status) => {
      if (!event.sender.isDestroyed()) event.sender.send("film:progress", status)
    })
  })
  ipcMain.handle("films:open", (_event, groupKey) => openFilmFolder(openGroupFilms(groupKey)))
  ipcMain.handle("film-tasks:list", () => refreshFilmTasks())
  ipcMain.handle("film-tasks:peek", () => readTasks().map((task) => ({
    id: task.id,
    status: task.status,
  })))
  ipcMain.handle("film-tasks:drop", (_event, id) => {
    dropFilmTask(String(id || ""))
    return refreshFilmTasks()
  })
  ipcMain.handle("log:list", () => listRemoteLogs())
  ipcMain.handle("bill:list", () => listBills())
  ipcMain.handle("log:clear", () => clearRemoteLogs())
  ipcMain.handle("watch:list", () => listWatchAccounts())
  ipcMain.handle("watch:add", (_event, text) => addWatchAccount(text))
  ipcMain.handle("watch:note", (_event, id, patch) => noteWatchAccount(String(id || ""), patch || {}))
  ipcMain.handle("watch:remove", (_event, id) => removeWatchAccount(String(id || "")))
  ipcMain.handle("watch:clips", () => listTodayClips())
  ipcMain.handle("watch:clip", (_event, id) => clipForAnalysis(id))
  ipcMain.handle("watch:collect", async (event, input) => {
    try {
      const clip = await collectClip(input || {}, (status) => {
        if (!event.sender.isDestroyed()) event.sender.send("watch:clip-progress", status || {})
      })
      if (!event.sender.isDestroyed()) event.sender.send("watch:clip-added", clip)
      return clip
    } catch (error) {
      if (!event.sender.isDestroyed()) event.sender.send("watch:clip-progress", { detail: error.message || "这条没有下载下来。" })
      throw error
    }
  })
  function copyImages(dir, filePaths) {
    const allowed = new Set([".png", ".jpg", ".jpeg", ".webp"])
    const refs = path.join(dir, "refs")
    fs.mkdirSync(refs, { recursive: true })
    const images = []
    filePaths.forEach((source, index) => {
      const ext = path.extname(source).toLowerCase()
      if (!allowed.has(ext)) return
      if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return
      const name = `${Date.now().toString(36)}-${index}${ext}`
      const dest = path.join(refs, name)
      fs.copyFileSync(source, dest)
      const image = presentImage(dir, path.relative(dir, dest))
      if (image) images.push(image)
    })
    return images
  }
  ipcMain.handle("script:pick-image", async (event, id) => {
    const dir = resolveJob(id)
    if (!dir) throw new Error("找不到这次分析")
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择参考图",
      properties: ["openFile"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    const images = copyImages(dir, picked.filePaths.slice(0, 1))
    if (!images.length) throw new Error("只能放入图片")
    return images[0]
  })
  ipcMain.handle("script:pick-images", async (event, id) => {
    const dir = resolveJob(id)
    if (!dir) throw new Error("找不到这次分析")
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择产品素材",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return []
    const images = copyImages(dir, picked.filePaths)
    if (!images.length) throw new Error("只能放入图片")
    return images
  })
  ipcMain.handle("script:import-images", async (_event, id, paths) => {
    const dir = resolveJob(id)
    if (!dir) throw new Error("找不到这次分析")
    const list = Array.isArray(paths) ? paths.map((item) => String(item || "")).filter(Boolean) : []
    const images = copyImages(dir, list)
    if (!images.length) throw new Error("只能放入图片")
    return images
  })
  ipcMain.handle("analyze", async (event, input) => {
    const settings = readSettings()
    let pending = null
    const finishConfirm = (ok) => {
      if (!pending) return
      const resolve = pending.resolve
      pending = null
      resolve(!!ok)
    }
    const onDecide = (_ipcEvent, requestId, ok) => {
      if (!pending || pending.requestId !== requestId) return
      finishConfirm(ok)
    }
    ipcMain.on("analyze:confirm", onDecide)
    const onGone = () => finishConfirm(false)
    event.sender.once("destroyed", onGone)
    try {
      const record = await analyze({
        bin: settings.hypitPath,
        engineRoot: path.join(app.getPath("userData"), "engine"),
        jobsRoot: jobsRoot(),
        url: (input && input.url || "").trim(),
        filePath: input && input.filePath,
        name: input && input.name,
        arkKey: settings.arkKey,
        onStatus: (text) => event.sender.send("progress", text),
        confirmSpend: (estimate) => new Promise((resolve) => {
          const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
          pending = { requestId, resolve }
          event.sender.send("progress", {
            id: "story",
            label: "看人物、场景和故事",
            model: true,
            ratio: 0,
            pause: true,
            requestId,
            detail: estimate.detail,
            confirm: {
              requestId,
              money: estimate.money,
              calls: estimate.calls,
              breakdown: estimate.breakdown,
            },
          })
        }),
      })
      return presentRecord(record)
    } finally {
      ipcMain.removeListener("analyze:confirm", onDecide)
      event.sender.removeListener("destroyed", onGone)
      finishConfirm(false)
    }
  })
  refreshFilmTasks().catch(() => {})
}

module.exports = { registerIpc }
