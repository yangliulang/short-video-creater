const fs = require("fs")
const path = require("path")
const { execFile } = require("child_process")
const { app, BrowserWindow, ipcMain, dialog, shell, systemPreferences } = require("electron")
const { analyze } = require("../analysis/hypit")
const { readSettings, writeSettings, presentSettings } = require("./settings-store")
const { listArkModels } = require("./ark-models")
const { jobsRoot, resolveJob, presentImage, frameUrl, fileInside } = require("./files")
const { allowSource, readAllowedImage } = require("./protocol")
const { presentRecord, latestRecord, listJobs, recordFromDir, renameJob, deleteJob } = require("./job-store")
const { loadScript, createBlankJob, saveScript, restoreScript } = require("./script-store")
const { generateCharacterImage } = require("./ark-images")
const { generateFilm, estimateFilm, refreshFilmTasks, confirmSubtitles } = require("./ark-video")
const { createLongJob, loadLong, saveLong, addLongImages, dropLongImage, estimateLongStory, writeLongStory, estimateLongJudge, judgeLong, generateLongPiece } = require("./long-flow")
const { loadFree, saveFree, createFreeChat, openFreeChat, renameFreeChat, dropFreeChat, dropFreeTurn, addFreeImages, generateFree, openFreeImageInScript } = require("./free-video")
const { subtitleCatalog } = require("./burn-subs")
const { dropFilmTask, dropFilmTasks, dismissPosterTask, hiddenPosterTasks, openGroupFilms, mergeGroupOriginals, mergePickedOriginals, readTasks, continueFilm, readContinuePack, editFilm, readEditPack } = require("./film-tasks")
const { listTaskLinks, linkTaskPair, unlinkTaskPair, rememberLinkedMerge } = require("./task-links")
const { mergeLinkedPair } = require("./merge-linked")
const { estimatePrompt, optimizePrompt, estimateIdea, writeIdea } = require("./ark-prompt")
const { readPromptVersions, rememberPromptVersion, usePromptVersion, keepPromptVersion, forgetPromptVersion } = require("./prompt-versions")
const { presentCast, saveRole, deleteRole, removePreview, addPreviews } = require("./cast-store")
const { listRemoteLogs, dropRemoteLogs, clearRemoteLogs } = require("./remote-log")
const { listBills, dropBills, clearBills } = require("./bill")
const { listWatchAccounts, addWatchAccount, noteWatchAccount, removeWatchAccount } = require("./watch-store")
const { listTodayClips, collectClip, clipForAnalysis } = require("./watch-clips")
const { applyWindowTheme } = require("./window-theme")
const { presentBoard, openPosterProject, beginPoster, savePoster, importPosters, importPosterPaste, importPosterFiles, importLockImages, saveLockCrop, dropLockImage, dropPoster, dropPosterSlot, dropPosterFile, generatePoster, rewritePosterSlot, restorePosterEdit, dropPosterEdit, addPosterDetail, savePosterPack, createPosterScript, resumePosterScript, selectPosterVersion, posterPackDir, posterVideo } = require("./poster-board")
const { presentListing, saveListing, publishListing } = require("./doudian-listing")
const { liveBoard, liveOpen, liveCreate, liveImportShelf, liveSave, liveReorder, liveRemove, liveSetVideo, liveAddBanners, liveDropBanner, estimateLiveBrief, writeLiveBrief, estimateLiveScript, writeLiveScript, estimateLivePitch, writeLivePitch, estimateLiveContinue, writeLiveContinue, estimateLiveReply, writeLiveReply, estimateLiveInteract, writeLiveInteract, estimateLiveQa, writeLiveQa, estimateLivePhrases, writeLivePhrases, estimateLiveBanner, designLiveBanner, estimateLiveShowcase, writeLiveShowcase } = require("./live-stage")
const { readLiveScript, readLiveMore, speakAside, stopAside, speakReply, savedSpeech, dropPlayedSpeech, stopSpeaking, readVoiceBank, saveVoiceBank, stopVoiceBank, voiceBankDir, listAudioFolder, rememberAudioFolder, audioFolderPath } = require("./live-speech")
const { presentGlobalBanner, keepGlobalBanner } = require("./live-global-banner")
const { startShelfBridge, askShelf } = require("./live-shelf")
const { startShopBridge, presentShop, saveShopUrl, saveShopFolder, fillShop } = require("./shop-bridge")
const { startLiveCapture, presentCapture, startCapture, bindCapture, pauseCapture, resumeCapture, stopCapture, removeCapture, revealCapture, splitCaptures, splitCaptureIds, openSplitFolder } = require("./live-capture")
const { packStatus, revealPack } = require("./browser-pack")

function quitWebcastMate() {
  const appName = "Douyin Webcast Mate"
  return new Promise((resolve) => {
    execFile("osascript", ["-e", `tell application "${appName}" to quit`], { timeout: 8000 }, () => {
      setTimeout(() => {
        execFile("pgrep", ["-x", appName], { timeout: 3000 }, (_error, stdout) => {
          const pids = String(stdout || "").trim().split("\n").filter(Boolean)
          if (!pids.length) {
            resolve({ closed: true })
            return
          }
          execFile("kill", ["-TERM", ...pids], { timeout: 3000 }, () => resolve({ closed: true }))
        })
      }, 1200)
    })
  })
}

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

function setStudioWindowLocked(win, locked) {
  if (!win || win.isDestroyed()) return false
  if (locked) {
    const [width, height] = win.getContentSize()
    win.setFullScreenable(false)
    win.setMaximizable(false)
    win.setMinimumSize(width, height)
    win.setMaximumSize(width, height)
    return true
  }
  const [width, height] = win.getSize()
  const release = () => {
    if (win.isDestroyed()) return
    win.setMinimumSize(1280, 800)
    win.setMaximumSize(16384, 16384)
    win.setFullScreenable(true)
    win.setMaximizable(true)
    win.setResizable(true)
    win.setSize(width, height + 1)
    win.setSize(width, height)
  }
  release()
  setTimeout(release, 80)
  return false
}

function touchFailure(error) {
  const message = String(error && error.message || error || "")
  if (/cancel|取消/i.test(message)) return "canceled"
  if (/available|unavailable|biometry|不支持|没有/i.test(message)) return "unavailable"
  return "failed"
}

function touchReady() {
  return process.platform === "darwin" && typeof systemPreferences.promptTouchID === "function"
}

function registerIpc() {
  startShelfBridge()
  startShopBridge()
  startLiveCapture()
  ipcMain.handle("auth:touch-status", () => ({ darwin: touchReady() }))
  ipcMain.handle("auth:touch", async (event, reason) => {
    if (!touchReady()) return { ok: false, reason: "unavailable" }
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    const text = String(reason || "").trim().slice(0, 80) || "用指纹登录 X-Agent"
    try {
      await systemPreferences.promptTouchID(text)
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: touchFailure(error) }
    }
  })
  ipcMain.handle("theme:set", (_event, theme) => applyWindowTheme(theme))
  ipcMain.handle("window:studio-size", (event, locked) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    return setStudioWindowLocked(win, !!locked)
  })
  ipcMain.handle("settings:get", () => presentSettings())
  ipcMain.handle("settings:set", (_event, next) => writeSettings(next || {}))
  ipcMain.handle("settings:ark-models", () => listArkModels())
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
  ipcMain.handle("films:merge-picked", (_event, ids) => mergePickedOriginals(Array.isArray(ids) ? ids : []))
  ipcMain.handle("free:load", () => loadFree())
  ipcMain.handle("free:save", (_event, patch) => saveFree(patch || {}))
  ipcMain.handle("free:create", () => createFreeChat())
  ipcMain.handle("free:open", (_event, id) => openFreeChat(id))
  ipcMain.handle("free:rename", (_event, id, title) => renameFreeChat(id, title))
  ipcMain.handle("free:drop", (_event, id) => dropFreeChat(id))
  ipcMain.handle("free:drop-turn", (_event, id) => dropFreeTurn(id))
  ipcMain.handle("free:pick-images", async (event, options) => {
    const single = Boolean(options && options.single)
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: single ? "选择这一帧" : "选择参考图",
      properties: single ? ["openFile"] : ["openFile", "multiSelections"],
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
  ipcMain.handle("free:import-images", (_event, paths) => {
    const ready = addFreeImages([])
    const dir = resolveJob(ready.jobId)
    if (!dir) throw new Error("还没准备好这次自由创作。")
    const images = writePastedImages(dir, paths).concat(copyImages(dir, collectFreeImagePaths(paths)))
    if (!images.length) throw new Error("只能放入图片。")
    return images
  })
  ipcMain.handle("free:generate", (_event, input) => generateFree(input || {}))
  ipcMain.handle("live:board", () => liveBoard())
  ipcMain.handle("live:open", (_event, id) => liveOpen(id))
  ipcMain.handle("live:create", (_event, input) => liveCreate(input || {}))
  ipcMain.handle("live:import-shelf", async () => {
    const known = []
    const seen = new Set()
    for (const product of liveBoard().products || []) {
      const id = String(product.consoleName || "").replace(/\D/g, "")
      if (id.length < 8 || seen.has(id)) continue
      seen.add(id)
      known.push(id)
    }
    const result = await askShelf({ action: "import", known })
    if (!result || result.ok === false) {
      if (result && result.reason === "no-tab") throw new Error("先在 Chrome 里打开直播中控台。")
      if (result && result.reason === "missing") throw new Error("中控台里还没有待直播的商品。")
      if (result && result.reason === "offline") throw new Error("浏览器里的中控台还没连上。")
      throw new Error("没有从中控台读到商品。")
    }
    const goods = Array.isArray(result.goods) ? result.goods : []
    if (!goods.length) throw new Error("中控台里还没有待直播的商品。")
    return liveImportShelf(goods)
  })
  ipcMain.handle("live:estimate-brief", (_event, input) => estimateLiveBrief(input || {}))
  ipcMain.handle("live:write-brief", (_event, input) => writeLiveBrief(input || {}))
  ipcMain.handle("live:estimate-script", (_event, input) => estimateLiveScript(input || {}))
  ipcMain.handle("live:write-script", (_event, input) => writeLiveScript(input || {}))
  // 按商品名称写几句口播，和左边正在讲解的稿分开。
  ipcMain.handle("live:estimate-pitch", (_event, input) => estimateLivePitch(input || {}))
  ipcMain.handle("live:write-pitch", (_event, input) => writeLivePitch(input || {}))
  ipcMain.handle("live:estimate-continue", (_event, input) => estimateLiveContinue(input || {}))
  ipcMain.handle("live:write-continue", (_event, input) => writeLiveContinue(input || {}))
  ipcMain.handle("live:estimate-reply", (_event, input) => estimateLiveReply(input || {}))
  ipcMain.handle("live:write-reply", (_event, input) => writeLiveReply(input || {}))
  ipcMain.handle("live:estimate-interact", (_event, input) => estimateLiveInteract(input || {}))
  ipcMain.handle("live:write-interact", (_event, input) => writeLiveInteract(input || {}))
  ipcMain.handle("live:estimate-qa", (_event, input) => estimateLiveQa(input || {}))
  ipcMain.handle("live:write-qa", (_event, input) => writeLiveQa(input || {}))
  ipcMain.handle("live:estimate-phrases", (_event, input) => estimateLivePhrases(input || {}))
  ipcMain.handle("live:write-phrases", (_event, input) => writeLivePhrases(input || {}))
  ipcMain.handle("live:speak-reply", (_event, text) => speakReply(text))
  ipcMain.handle("live:estimate-banner", () => estimateLiveBanner())
  ipcMain.handle("live:design-banner", (_event, input) => designLiveBanner(input || {}))
  ipcMain.handle("live:estimate-showcase", (_event, input) => estimateLiveShowcase(input || {}))
  ipcMain.handle("live:showcase", (event, input) => writeLiveShowcase(input || {}, (part) => {
    if (!event.sender.isDestroyed()) event.sender.send("live:showcase-part", part)
  }))
  ipcMain.handle("live:saved-speech", (_event, productId) => savedSpeech(productId))
  ipcMain.handle("live:drop-played-speech", (_event, keep) => dropPlayedSpeech(keep))
  ipcMain.handle("live:read-script", (event, input) => readLiveScript(input || {}, (part) => {
    if (!event.sender.isDestroyed()) event.sender.send("live:speech-part", part)
  }))
  ipcMain.handle("live:read-more", (event, input) => readLiveMore(input || {}, (part) => {
    if (!event.sender.isDestroyed()) event.sender.send("live:speech-part", part)
  }))
  ipcMain.handle("live:read-aside", (_event, input) => speakAside(input && input.blocks, Number(input && input.token) || 0, input && input.productId))
  ipcMain.handle("live:stop-aside", () => {
    stopAside()
    return true
  })
  ipcMain.handle("live:stop-script", () => {
    stopSpeaking()
    return true
  })
  ipcMain.handle("settings:voice-bank", () => readVoiceBank())
  ipcMain.handle("settings:save-voice-bank", (event, text) => saveVoiceBank(text, (part) => {
    if (!event.sender.isDestroyed()) event.sender.send("settings:voice-bank-part", part)
  }))
  ipcMain.handle("settings:stop-voice-bank", () => {
    stopVoiceBank()
    return true
  })
  ipcMain.handle("settings:open-voice-bank", async () => {
    const error = await shell.openPath(voiceBankDir())
    if (error) throw new Error("这个文件夹打不开。")
    return true
  })
  ipcMain.handle("live:audio-folder", () => listAudioFolder())
  ipcMain.handle("live:pick-audio-folder", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择声音文件夹",
      defaultPath: audioFolderPath(),
      properties: ["openDirectory"],
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    return rememberAudioFolder(picked.filePaths[0])
  })
  ipcMain.handle("live:quit-mate", () => quitWebcastMate())
  ipcMain.handle("live:choose-video", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择片子",
      properties: ["openFile"],
      filters: [{ name: "视频", extensions: ["mp4", "mov", "m4v"] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return ""
    allowSource(picked.filePaths[0])
    return picked.filePaths[0]
  })
  ipcMain.handle("live:image-bytes", (_event, file) => readAllowedImage(file))
  ipcMain.handle("live:allow-media", (_event, files) => {
    const allowed = []
    for (const file of Array.isArray(files) ? files : []) {
      const resolved = path.resolve(String(file || ""))
      const ext = path.extname(resolved).toLowerCase()
      if (![".mp4", ".mov", ".m4v", ".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) continue
      try {
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) continue
      } catch {
        continue
      }
      allowSource(resolved)
      if (!allowed.includes(resolved)) allowed.push(resolved)
    }
    return allowed
  })
  ipcMain.handle("live:choose-banners", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择横幅",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return []
    picked.filePaths.forEach((file) => allowSource(file))
    return picked.filePaths
  })
  ipcMain.handle("live:save", (_event, id, patch) => liveSave(id, patch || {}))
  ipcMain.handle("live:global-banner", () => presentGlobalBanner())
  ipcMain.handle("live:set-global-banner", (_event, file) => keepGlobalBanner(file))
  ipcMain.handle("live:shelf", (_event, input) => askShelf(input || {}))
  ipcMain.handle("browser-pack:status", (_event, id) => packStatus(id))
  ipcMain.handle("browser-pack:install", (_event, id) => revealPack(id))
  ipcMain.handle("shop:state", () => presentShop())
  ipcMain.handle("shop:url", (_event, url) => saveShopUrl(url))
  ipcMain.handle("shop:pick", async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "选择产品文件夹",
      properties: ["openDirectory"],
    })
    if (picked.canceled || !picked.filePaths[0]) return presentShop()
    return saveShopFolder(picked.filePaths[0])
  })
  ipcMain.handle("shop:fill", (_event, url, _again, mode) => fillShop(url, mode))
  ipcMain.handle("capture:state", () => presentCapture())
  ipcMain.handle("capture:start", (_event, url) => startCapture(url))
  ipcMain.handle("capture:bind", (_event, id, contentsId) => bindCapture(contentsId, id))
  ipcMain.handle("capture:pause", (_event, id) => pauseCapture(id))
  ipcMain.handle("capture:resume", (_event, id) => resumeCapture(id))
  ipcMain.handle("capture:stop", (_event, id) => stopCapture(id))
  ipcMain.handle("capture:remove", (_event, id) => removeCapture(id))
  ipcMain.handle("capture:reveal", (_event, id) => revealCapture(id))
  ipcMain.handle("capture:split", (event) => splitCaptures(event.sender))
  ipcMain.handle("capture:split-picked", (event, ids) => splitCaptureIds(event.sender, ids))
  ipcMain.handle("capture:split-open", () => openSplitFolder())
  ipcMain.handle("live:reorder", (_event, ids) => liveReorder(Array.isArray(ids) ? ids : []))
  ipcMain.handle("live:remove", (_event, id) => liveRemove(id))
  ipcMain.handle("live:drop-banner", (_event, id, file) => liveDropBanner(id, file))
  ipcMain.handle("live:pick-video", async (event, id) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "添加片子",
      properties: ["openFile"],
      filters: [{ name: "视频", extensions: ["mp4", "mov", "m4v"] }],
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    return liveSetVideo(id, picked.filePaths[0])
  })
  ipcMain.handle("live:clear-video", (_event, id) => liveSetVideo(id, ""))
  ipcMain.handle("live:pick-banners", async (event, id) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const picked = await dialog.showOpenDialog(parent, {
      title: "添加横幅",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    })
    if (picked.canceled || !picked.filePaths.length) return null
    return liveAddBanners(id, picked.filePaths)
  })
  ipcMain.handle("free:open-script", (_event, input) => openFreeImageInScript(input || {}))
  ipcMain.handle("free:save-image", async (event, rel) => {
    const state = loadFree()
    const dir = state.jobId ? resolveJob(state.jobId) : ""
    const abs = dir && fileInside(dir, String(rel || ""))
    if (!abs) throw new Error("这张图已经不在了。")
    const parent = BrowserWindow.fromWebContents(event.sender)
    const ext = path.extname(abs).replace(/^\./, "").toLowerCase() || "png"
    const picked = await dialog.showSaveDialog(parent, {
      title: "下载到本地",
      defaultPath: path.join(app.getPath("downloads"), path.basename(abs)),
      filters: [{ name: "图片", extensions: [ext] }],
    })
    if (picked.canceled || !picked.filePath) return { saved: false }
    let dest = picked.filePath
    if (!path.extname(dest)) dest = `${dest}.${ext}`
    fs.copyFileSync(abs, dest)
    return { saved: true }
  })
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
    const links = rememberLinkedMerge(film, poster, result.dir)
    await openFilmFolder(result.dir)
    return { ...result, links }
  })
  ipcMain.handle("task-links:open", async (_event, input) => {
    const id = String(input && input.id || "")
    const link = listTaskLinks().find((item) => item.id === id)
    if (!link) throw new Error("这个文件夹已经不在了。可以再合并一次。")
    try {
      const result = mergeLinkedPair(link.film, link.poster)
      rememberLinkedMerge(link.film, link.poster, result.dir)
      await openFilmFolder(result.dir)
      return true
    } catch (error) {
      if (link.mergedDir) {
        await openFilmFolder(link.mergedDir)
        return true
      }
      throw error
    }
  })
  ipcMain.handle("log:list", () => listRemoteLogs())
  ipcMain.handle("log:drop", (_event, ids) => dropRemoteLogs(ids))
  ipcMain.handle("bill:list", () => listBills())
  ipcMain.handle("bill:drop", (_event, ids) => dropBills(ids))
  ipcMain.handle("bill:clear", () => clearBills())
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
  ipcMain.handle("poster:paste", (_event, items) => importPosterPaste(items))
  ipcMain.handle("poster:drop", (_event, rel) => dropPoster(rel))
  ipcMain.handle("poster:drop-slot", (_event, group, id) => dropPosterSlot(group || "", id || ""))
  ipcMain.handle("poster:pick-lock", async (event, kind) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const pot = String(kind || "") === "pot"
    const picked = await dialog.showOpenDialog(parent, {
      title: pot ? "选择包装或规格图" : "选择产品锁定图",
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
  function writePastedImages(dir, items) {
    const types = { "image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/webp": ".webp" }
    const refs = path.join(dir, "refs")
    fs.mkdirSync(refs, { recursive: true })
    const images = []
    ;(Array.isArray(items) ? items : []).forEach((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item) || item.data == null) return
      let bytes
      try { bytes = Buffer.from(item.data) } catch { return }
      if (!bytes.length || bytes.length > 40 * 1024 * 1024) return
      const typed = types[String(item.type || "").toLowerCase()]
      const sniffed = bytes[0] === 0x89 && bytes[1] === 0x50 ? ".png" : bytes[0] === 0xff && bytes[1] === 0xd8 ? ".jpg" : bytes.slice(0, 4).toString() === "RIFF" && bytes.slice(8, 12).toString() === "WEBP" ? ".webp" : ""
      const ext = typed || sniffed
      if (!ext) return
      const name = `${Date.now().toString(36)}-paste-${index}${ext}`
      const dest = path.join(refs, name)
      fs.writeFileSync(dest, bytes)
      const image = presentImage(dir, path.relative(dir, dest))
      if (image) images.push(image)
    })
    return images
  }
  function collectFreeImagePaths(paths) {
    const allowed = new Set([".png", ".jpg", ".jpeg", ".webp"])
    const found = []
    const seen = new Set()
    const addFile = (file) => {
      if (!file || seen.has(file)) return
      if (!allowed.has(path.extname(file).toLowerCase())) return
      seen.add(file)
      found.push(file)
    }
    for (const raw of Array.isArray(paths) ? paths : []) {
      const abs = path.resolve(String(raw || ""))
      if (!abs) continue
      let stat
      try { stat = fs.statSync(abs) } catch { continue }
      if (stat.isDirectory()) {
        let names = []
        try { names = fs.readdirSync(abs) } catch { continue }
        names.forEach((name) => {
          if (name.startsWith(".")) return
          const child = path.join(abs, name)
          let childStat
          try { childStat = fs.statSync(child) } catch { return }
          if (childStat.isFile()) addFile(child)
        })
        continue
      }
      if (stat.isFile()) addFile(abs)
    }
    return found
  }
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
        engineRoot: path.join(app.getPath("userData"), "engine"),
        jobsRoot: jobsRoot(),
        url: (input && input.url || "").trim(),
        filePath: input && input.filePath,
        name: input && input.name,
        jobId: resolveJob(input && input.jobId) ? path.basename(String(input.jobId)) : "",
        arkKey: settings.arkKey,
        onStatus: (text) => event.sender.send("progress", text),
        confirmSpend: (estimate) => new Promise((resolve) => {
          const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
          pending = { requestId, resolve }
          event.sender.send("progress", {
            id: "story",
            label: "写故事和优缺点",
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
