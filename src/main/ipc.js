const fs = require("fs")
const path = require("path")
const { execFile } = require("child_process")
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron")
const { analyze } = require("../analysis/hypit")
const { readSettings, writeSettings, presentSettings } = require("./settings-store")
const { jobsRoot, resolveJob, presentImage, frameUrl } = require("./files")
const { allowSource } = require("./protocol")
const { presentRecord, latestRecord, listJobs, recordFromDir, renameJob, deleteJob } = require("./job-store")
const { loadScript, createBlankJob, saveScript, restoreScript } = require("./script-store")
const { generateCharacterImage } = require("./ark-images")
const { generateFilm, estimateFilm, refreshFilmTasks, confirmSubtitles } = require("./ark-video")
const { createLongJob, loadLong, saveLong, addLongImages, dropLongImage, estimateLongStory, writeLongStory, estimateLongJudge, judgeLong, generateLongPiece } = require("./long-flow")
const { loadFree, saveFree, addFreeImages, generateFree } = require("./free-video")
const { subtitleCatalog } = require("./burn-subs")
const { dropFilmTask, dropFilmTasks, dismissPosterTask, hiddenPosterTasks, openGroupFilms, mergeGroupOriginals, readTasks, continueFilm, readContinuePack, editFilm, readEditPack } = require("./film-tasks")
const { listTaskLinks, linkTaskPair, unlinkTaskPair } = require("./task-links")
const { mergeLinkedPair } = require("./merge-linked")
const { estimatePrompt, optimizePrompt, estimateIdea, writeIdea } = require("./ark-prompt")
const { readPromptVersions, rememberPromptVersion, usePromptVersion, keepPromptVersion, forgetPromptVersion } = require("./prompt-versions")
const { presentCast, saveRole, deleteRole, removePreview, addPreviews } = require("./cast-store")
const { listRemoteLogs, clearRemoteLogs } = require("./remote-log")
const { listBills } = require("./bill")
const { listWatchAccounts, addWatchAccount, noteWatchAccount, removeWatchAccount } = require("./watch-store")
const { listTodayClips, collectClip, clipForAnalysis } = require("./watch-clips")
const { applyWindowTheme } = require("./window-theme")
const { presentBoard, openPosterProject, beginPoster, savePoster, importPosters, importPosterFiles, importLockImages, saveLockCrop, dropLockImage, dropPoster, dropPosterSlot, dropPosterFile, generatePoster, rewritePosterSlot, restorePosterEdit, dropPosterEdit, addPosterDetail, savePosterPack, createPosterScript, resumePosterScript, selectPosterVersion, posterPackDir, posterVideo } = require("./poster-board")
const { presentListing, saveListing, publishListing } = require("./doudian-listing")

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
  ipcMain.handle("settings:get", () => presentSettings())
  ipcMain.handle("settings:set", (_event, next) => writeSettings(next || {}))
  ipcMain.handle("settings:pick-library", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const current = presentSettings()
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择保存地址",
      defaultPath: current.libraryRoot || current.defaultLibraryPath,
      properties: ["openDirectory", "createDirectory"],
    })
    if (picked.canceled || !picked.filePaths[0]) return ""
    return path.resolve(picked.filePaths[0])
  })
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
  ipcMain.handle("long:create", (_event, name) => createLongJob(name))
  ipcMain.handle("long:load", (_event, id) => loadLong(String(id || "")))
  ipcMain.handle("long:save", (_event, id, patch) => saveLong(String(id || ""), patch || {}))
  ipcMain.handle("long:add-images", (_event, id, kind, images) => addLongImages(String(id || ""), kind, images))
  ipcMain.handle("long:drop-image", (_event, id, imageId) => dropLongImage(String(id || ""), imageId))
  ipcMain.handle("long:estimate-story", (_event, id) => estimateLongStory(String(id || "")))
  ipcMain.handle("long:write-story", (_event, id) => writeLongStory(String(id || "")))
  ipcMain.handle("long:estimate-judge", (_event, id) => estimateLongJudge(String(id || "")))
  ipcMain.handle("long:judge", (_event, id) => judgeLong(String(id || "")))
  ipcMain.handle("long:generate", (_event, id) => generateLongPiece(String(id || "")))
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
  ipcMain.handle("films:merge", (_event, groupKey) => mergeGroupOriginals(String(groupKey || "")))
  ipcMain.handle("free:load", () => loadFree())
  ipcMain.handle("free:save", (_event, patch) => saveFree(patch || {}))
  ipcMain.handle("free:pick-images", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择参考图",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return []
    const ready = addFreeImages([])
    const dir = resolveJob(ready.jobId)
    if (!dir) throw new Error("还没准备好这次自由创作。")
    const images = copyImages(dir, picked.filePaths)
    if (!images.length) throw new Error("只能放入图片。")
    return images
  })
  ipcMain.handle("free:generate", (_event, input) => generateFree(input || {}))
  ipcMain.handle("film-tasks:list", () => refreshFilmTasks())
  ipcMain.handle("film-subs:presets", () => subtitleCatalog())
  ipcMain.handle("film-subs:burn", (event, id, input) => confirmSubtitles(String(id || ""), input || {}, (status) => {
    if (!event.sender.isDestroyed()) event.sender.send("film-subs:progress", status)
  }))
  ipcMain.handle("film-tasks:peek", () => readTasks().map((task) => ({
    id: task.id,
    status: task.status,
  })))
  ipcMain.handle("film-tasks:drop", (_event, id) => {
    dropFilmTask(String(id || ""))
    return refreshFilmTasks()
  })
  ipcMain.handle("film-tasks:drop-many", (_event, ids) => {
    dropFilmTasks(Array.isArray(ids) ? ids : [])
    return refreshFilmTasks()
  })
  ipcMain.handle("film-tasks:dismiss-poster", (_event, id) => {
    dismissPosterTask(String(id || ""))
    return refreshFilmTasks()
  })
  ipcMain.handle("film-tasks:hidden-posters", () => hiddenPosterTasks())
  ipcMain.handle("film-tasks:continue", (_event, id) => continueFilm(String(id || "")))
  ipcMain.handle("film-tasks:continue-pack", (_event, id) => readContinuePack(String(id || "")))
  ipcMain.handle("film-tasks:edit", (_event, id) => editFilm(String(id || "")))
  ipcMain.handle("film-tasks:edit-pack", (_event, id) => readEditPack(String(id || "")))
  ipcMain.handle("task-links:list", () => listTaskLinks())
  ipcMain.handle("task-links:link", (_event, film, poster) => linkTaskPair(film, poster))
  ipcMain.handle("task-links:unlink", (_event, input) => unlinkTaskPair(input || {}))
  ipcMain.handle("task-links:merge", async (_event, input) => {
    const film = String(input && input.film || "")
    const poster = String(input && input.poster || "")
    const result = mergeLinkedPair(film, poster)
    await openFilmFolder(result.dir)
    return result
  })
  ipcMain.handle("log:list", () => listRemoteLogs())
  ipcMain.handle("bill:list", () => listBills())
  ipcMain.handle("bill:recharge", async () => {
    await shell.openExternal("https://console.volcengine.com/finance/fund/recharge")
    return true
  })
  ipcMain.handle("log:clear", () => clearRemoteLogs())
  ipcMain.handle("watch:list", () => listWatchAccounts())
  ipcMain.handle("watch:add", (_event, text) => addWatchAccount(text))
  ipcMain.handle("watch:note", (_event, id, patch) => noteWatchAccount(String(id || ""), patch || {}))
  ipcMain.handle("watch:remove", (_event, id) => removeWatchAccount(String(id || "")))
  ipcMain.handle("poster:get", () => presentBoard())
  ipcMain.handle("poster:open", (_event, id) => openPosterProject(id))
  ipcMain.handle("poster:begin", () => beginPoster())
  ipcMain.handle("poster:save", (_event, patch) => savePoster(patch || {}))
  ipcMain.handle("poster:pick", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择产品图",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return presentBoard()
    return importPosters(picked.filePaths)
  })
  ipcMain.handle("poster:drop", (_event, rel) => dropPoster(rel))
  ipcMain.handle("poster:drop-slot", (_event, group, id) => dropPosterSlot(group || "", id || ""))
  ipcMain.handle("poster:pick-lock", async (event, kind) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const pot = String(kind || "") === "pot"
    const picked = await dialog.showOpenDialog(parent, {
      title: pot ? "选择花盆或规格图" : "选择产品锁定图",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return presentBoard()
    return importLockImages(kind, picked.filePaths)
  })
  ipcMain.handle("poster:lock-crop", (_event, kind, payload) => saveLockCrop(kind, payload || {}))
  ipcMain.handle("poster:drop-lock", (_event, kind, rel) => dropLockImage(kind, rel))
  ipcMain.handle("poster:pick-data", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择产品资料",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "资料", extensions: ["txt", "md", "csv", "tsv", "json", "xlsx", "docx", "pdf", "png", "jpg", "jpeg", "webp"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return presentBoard()
    return importPosterFiles(picked.filePaths)
  })
  ipcMain.handle("poster:drop-data", (_event, rel) => dropPosterFile(rel))
  ipcMain.handle("poster:generate", (event, options) => generatePoster((status) => {
    if (!event.sender.isDestroyed()) event.sender.send("poster:progress", status)
  }, options || {}))
  ipcMain.handle("poster:rewrite", (event, group, id, note, options) => rewritePosterSlot(group, id, note, (status) => {
    if (!event.sender.isDestroyed()) event.sender.send("poster:progress", status)
  }, options || {}))
  ipcMain.handle("poster:restore-edit", (_event, group, id, editId) => restorePosterEdit(group || "", id || "", editId || ""))
  ipcMain.handle("poster:drop-edit", (_event, group, id, editId) => dropPosterEdit(group || "", id || "", editId || ""))
  ipcMain.handle("poster:add-detail", (event, note, referencePath) => addPosterDetail(note || "", referencePath || "", (status) => {
    if (!event.sender.isDestroyed()) event.sender.send("poster:progress", status)
  }))
  ipcMain.handle("poster:pack", () => savePosterPack())
  ipcMain.handle("poster:create-script", () => createPosterScript())
  ipcMain.handle("poster:resume-script", () => resumePosterScript())
  ipcMain.handle("poster:version", (_event, id) => selectPosterVersion(id || ""))
  ipcMain.handle("poster:reveal", (_event, id) => {
    const dir = posterPackDir(id)
    if (!dir) return "还没有这个项目。"
    return openFilmFolder(dir)
  })
  ipcMain.handle("poster:video", () => posterVideo())
  ipcMain.handle("listing:get", () => presentListing())
  ipcMain.handle("listing:save", (_event, patch) => saveListing(patch || {}))
  ipcMain.handle("listing:publish", (_event, patch) => publishListing(patch || {}))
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
