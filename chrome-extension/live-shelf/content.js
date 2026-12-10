if (!globalThis.__pianxiShelf) {
  globalThis.__pianxiShelf = true
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "shelf") return
    sendResponse({
      ok: true,
      reached: true,
      action: message.action || "",
      href: location.href,
    })
  })
}
