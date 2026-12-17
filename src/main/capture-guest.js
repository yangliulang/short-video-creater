const { contextBridge, ipcRenderer } = require("electron")

function forward(data) {
  if (!data || data.source !== "xagent-capture") return
  const id = String(data.id || "")
  if (!id) return
  if (data.kind === "chunk") {
    const b64 = String(data.b64 || "")
    if (!b64 || b64.length > 2 * 1024 * 1024) return
    ipcRenderer.send("capture:chunk", { id, b64 })
    return
  }
  if (data.kind === "level") {
    ipcRenderer.send("capture:level", { id, level: Number(data.level) || 0 })
    return
  }
  if (data.kind === "offline") {
    ipcRenderer.send("capture:offline", { id })
    return
  }
  if (data.kind === "ended") ipcRenderer.send("capture:ended", { id })
}

contextBridge.exposeInMainWorld("__xagentSend", forward)
window.addEventListener("message", (event) => forward(event.data))
