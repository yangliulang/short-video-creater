const { contextBridge, ipcRenderer, webUtils } = require("electron")

contextBridge.exposeInMainWorld("pianxi", {
  setAppTheme: (theme) => ipcRenderer.invoke("theme:set", theme),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:set", settings),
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
  latestJob: () => ipcRenderer.invoke("job:latest"),
  listJobs: () => ipcRenderer.invoke("job:list"),
  getJob: (id) => ipcRenderer.invoke("job:get", id),
  renameJob: (id, name) => ipcRenderer.invoke("job:rename", id, name),
  deleteJob: (id) => ipcRenderer.invoke("job:delete", id),
  loadScript: (id) => ipcRenderer.invoke("script:load", id),
  createScript: (name) => ipcRenderer.invoke("script:create", name),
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
  peekFilmTasks: () => ipcRenderer.invoke("film-tasks:peek"),
  dropFilmTask: (id) => ipcRenderer.invoke("film-tasks:drop", id),
  listRemoteLogs: () => ipcRenderer.invoke("log:list"),
  listBills: () => ipcRenderer.invoke("bill:list"),
  clearRemoteLogs: () => ipcRenderer.invoke("log:clear"),
  listWatchAccounts: () => ipcRenderer.invoke("watch:list"),
  addWatchAccount: (text) => ipcRenderer.invoke("watch:add", text),
  noteWatchAccount: (id, patch) => ipcRenderer.invoke("watch:note", id, patch || {}),
  removeWatchAccount: (id) => ipcRenderer.invoke("watch:remove", id),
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
