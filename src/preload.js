const { contextBridge, ipcRenderer, webUtils } = require("electron")

contextBridge.exposeInMainWorld("pianxi", {
  setAppTheme: (theme) => ipcRenderer.invoke("theme:set", theme),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:set", settings),
  pickLibraryPath: () => ipcRenderer.invoke("settings:pick-library"),
  listCast: () => ipcRenderer.invoke("cast:list"),
  saveCastRole: (role) => ipcRenderer.invoke("cast:save-role", role),
  deleteCastRole: (id) => ipcRenderer.invoke("cast:delete-role", id),
  removeCastPreview: (roleId, shotId) => ipcRenderer.invoke("cast:remove-preview", roleId, shotId),
  pickCastPreviews: () => ipcRenderer.invoke("cast:pick-previews"),
  addCastPreviews: (roleId, paths) => ipcRenderer.invoke("cast:add-previews", roleId, paths),
  pickVideo: () => ipcRenderer.invoke("dialog:video"),
  analyze: (input) => ipcRenderer.invoke("analyze", input),
  confirmAnalysis: (requestId, ok) => ipcRenderer.send("analyze:confirm", requestId, !!ok),
  onProgress: (listener) => {
    const wrapped = (_event, text) => listener(text)
    ipcRenderer.on("progress", wrapped)
    return () => ipcRenderer.removeListener("progress", wrapped)
  },
  pathForFile: (file) => webUtils.getPathForFile(file),
  openFilmsFolder: (groupKey) => ipcRenderer.invoke("films:open", groupKey || ""),
  mergeGroupFilms: (groupKey) => ipcRenderer.invoke("films:merge", groupKey || ""),
  loadFree: () => ipcRenderer.invoke("free:load"),
  saveFree: (patch) => ipcRenderer.invoke("free:save", patch || {}),
  pickFreeImages: () => ipcRenderer.invoke("free:pick-images"),
  generateFree: (input) => ipcRenderer.invoke("free:generate", input || {}),
  latestJob: () => ipcRenderer.invoke("job:latest"),
  listJobs: () => ipcRenderer.invoke("job:list"),
  getJob: (id) => ipcRenderer.invoke("job:get", id),
  renameJob: (id, name) => ipcRenderer.invoke("job:rename", id, name),
  deleteJob: (id) => ipcRenderer.invoke("job:delete", id),
  loadScript: (id) => ipcRenderer.invoke("script:load", id),
  createScript: (name) => ipcRenderer.invoke("script:create", name),
  createLong: (name) => ipcRenderer.invoke("long:create", name),
  loadLong: (id) => ipcRenderer.invoke("long:load", id),
  saveLong: (id, patch) => ipcRenderer.invoke("long:save", id, patch || {}),
  addLongImages: (id, kind, images) => ipcRenderer.invoke("long:add-images", id, kind, images),
  dropLongImage: (id, imageId) => ipcRenderer.invoke("long:drop-image", id, imageId),
  estimateLongStory: (id) => ipcRenderer.invoke("long:estimate-story", id),
  writeLongStory: (id) => ipcRenderer.invoke("long:write-story", id),
  estimateLongJudge: (id) => ipcRenderer.invoke("long:estimate-judge", id),
  judgeLong: (id) => ipcRenderer.invoke("long:judge", id),
  generateLong: (id) => ipcRenderer.invoke("long:generate", id),
  saveScript: (id, draft, commit) => ipcRenderer.invoke("script:save", id, draft, !!commit),
  restoreScript: (id, which) => ipcRenderer.invoke("script:restore", id, which),
  pickScriptImage: (id) => ipcRenderer.invoke("script:pick-image", id),
  pickScriptImages: (id) => ipcRenderer.invoke("script:pick-images", id),
  importScriptImages: (id, paths) => ipcRenderer.invoke("script:import-images", id, paths),
  generateCharacter: (id, input) => ipcRenderer.invoke("script:generate-character", id, input),
  estimateFilm: (input) => ipcRenderer.invoke("script:estimate-film", input || {}),
  estimatePrompt: (text, kind) => ipcRenderer.invoke("script:estimate-prompt", text, kind || null),
  optimizePrompt: (text, kind) => ipcRenderer.invoke("script:optimize-prompt", text, kind || null),
  estimateIdea: (input) => ipcRenderer.invoke("script:estimate-idea", input || {}),
  writeIdea: (id, input) => ipcRenderer.invoke("script:write-idea", id, input || {}),
  loadPromptVersions: (id) => ipcRenderer.invoke("script:prompt-versions", id),
  rememberPromptVersion: (id, input) => ipcRenderer.invoke("script:remember-prompt", id, input || {}),
  usePromptVersion: (id, versionId) => ipcRenderer.invoke("script:use-prompt", id, versionId),
  keepPromptVersion: (id, versionId, prompt) => ipcRenderer.invoke("script:keep-prompt", id, versionId, prompt),
  forgetPromptVersion: (id, versionId) => ipcRenderer.invoke("script:forget-prompt", id, versionId),
  generateFilm: (id, input) => ipcRenderer.invoke("script:generate-film", id, input),
  listFilmTasks: () => ipcRenderer.invoke("film-tasks:list"),
  subtitlePresets: () => ipcRenderer.invoke("film-subs:presets"),
  burnSubtitles: (id, input) => ipcRenderer.invoke("film-subs:burn", id, input || {}),
  onSubtitleProgress: (listener) => {
    const wrapped = (_event, status) => listener(status)
    ipcRenderer.on("film-subs:progress", wrapped)
    return () => ipcRenderer.removeListener("film-subs:progress", wrapped)
  },
  peekFilmTasks: () => ipcRenderer.invoke("film-tasks:peek"),
  dropFilmTask: (id) => ipcRenderer.invoke("film-tasks:drop", id),
  dropFilmTasks: (ids) => ipcRenderer.invoke("film-tasks:drop-many", Array.isArray(ids) ? ids : []),
  dismissPosterTask: (id) => ipcRenderer.invoke("film-tasks:dismiss-poster", id || ""),
  hiddenPosterTasks: () => ipcRenderer.invoke("film-tasks:hidden-posters"),
  continueFilm: (id) => ipcRenderer.invoke("film-tasks:continue", id || ""),
  continuePack: (id) => ipcRenderer.invoke("film-tasks:continue-pack", id || ""),
  editFilm: (id) => ipcRenderer.invoke("film-tasks:edit", id || ""),
  editPack: (id) => ipcRenderer.invoke("film-tasks:edit-pack", id || ""),
  listTaskLinks: () => ipcRenderer.invoke("task-links:list"),
  linkTaskPair: (film, poster) => ipcRenderer.invoke("task-links:link", film || "", poster || ""),
  unlinkTaskPair: (input) => ipcRenderer.invoke("task-links:unlink", input || {}),
  mergeTaskPair: (input) => ipcRenderer.invoke("task-links:merge", input || {}),
  listRemoteLogs: () => ipcRenderer.invoke("log:list"),
  listBills: () => ipcRenderer.invoke("bill:list"),
  openBillRecharge: () => ipcRenderer.invoke("bill:recharge"),
  clearRemoteLogs: () => ipcRenderer.invoke("log:clear"),
  listWatchAccounts: () => ipcRenderer.invoke("watch:list"),
  addWatchAccount: (text) => ipcRenderer.invoke("watch:add", text),
  noteWatchAccount: (id, patch) => ipcRenderer.invoke("watch:note", id, patch || {}),
  removeWatchAccount: (id) => ipcRenderer.invoke("watch:remove", id),
  loadPoster: () => ipcRenderer.invoke("poster:get"),
  openPoster: (id) => ipcRenderer.invoke("poster:open", id || ""),
  beginPoster: () => ipcRenderer.invoke("poster:begin"),
  savePoster: (patch) => ipcRenderer.invoke("poster:save", patch || {}),
  pickPosterImages: () => ipcRenderer.invoke("poster:pick"),
  pickPosterFiles: () => ipcRenderer.invoke("poster:pick-data"),
  dropPosterImage: (rel) => ipcRenderer.invoke("poster:drop", rel),
  dropPosterSlot: (group, id) => ipcRenderer.invoke("poster:drop-slot", group || "", id || ""),
  dropPosterFile: (rel) => ipcRenderer.invoke("poster:drop-data", rel),
  pickPosterLock: (kind) => ipcRenderer.invoke("poster:pick-lock", kind || "product"),
  savePosterLockCrop: (kind, payload) => ipcRenderer.invoke("poster:lock-crop", kind || "product", payload || {}),
  dropPosterLock: (kind, rel) => ipcRenderer.invoke("poster:drop-lock", kind || "product", rel || ""),
  generatePoster: (options) => ipcRenderer.invoke("poster:generate", options || {}),
  rewritePoster: (group, id, note, options) => ipcRenderer.invoke("poster:rewrite", group || "", id || "", note || "", options || {}),
  restorePosterEdit: (group, id, editId) => ipcRenderer.invoke("poster:restore-edit", group || "", id || "", editId || ""),
  dropPosterEdit: (group, id, editId) => ipcRenderer.invoke("poster:drop-edit", group || "", id || "", editId || ""),
  addPosterDetail: (note, referencePath) => ipcRenderer.invoke("poster:add-detail", note || "", referencePath || ""),
  savePosterPack: () => ipcRenderer.invoke("poster:pack"),
  createPosterScript: () => ipcRenderer.invoke("poster:create-script"),
  resumePosterScript: () => ipcRenderer.invoke("poster:resume-script"),
  selectPosterVersion: (id) => ipcRenderer.invoke("poster:version", id || ""),
  revealPoster: (id) => ipcRenderer.invoke("poster:reveal", id || ""),
  posterVideo: () => ipcRenderer.invoke("poster:video"),
  loadListing: () => ipcRenderer.invoke("listing:get"),
  saveListing: (patch) => ipcRenderer.invoke("listing:save", patch || {}),
  publishListing: (patch) => ipcRenderer.invoke("listing:publish", patch || {}),
  onPosterProgress: (listener) => {
    const wrapped = (_event, status) => listener(status)
    ipcRenderer.on("poster:progress", wrapped)
    return () => ipcRenderer.removeListener("poster:progress", wrapped)
  },
  listWatchClips: () => ipcRenderer.invoke("watch:clips"),
  watchClip: (id) => ipcRenderer.invoke("watch:clip", id),
  collectWatchClip: (input) => ipcRenderer.invoke("watch:collect", input || {}),
  onWatchClipProgress: (listener) => {
    const wrapped = (_event, status) => listener(status)
    ipcRenderer.on("watch:clip-progress", wrapped)
    return () => ipcRenderer.removeListener("watch:clip-progress", wrapped)
  },
  onWatchClipAdded: (listener) => {
    const wrapped = (_event, clip) => listener(clip)
    ipcRenderer.on("watch:clip-added", wrapped)
    return () => ipcRenderer.removeListener("watch:clip-added", wrapped)
  },
  onFilmProgress: (listener) => {
    const wrapped = (_event, status) => listener(status)
    ipcRenderer.on("film:progress", wrapped)
    return () => ipcRenderer.removeListener("film:progress", wrapped)
  },
})
