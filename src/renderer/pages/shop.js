const PACK_ID = "shop-publish"
const formNode = document.querySelector("#shop-form")
const urlInput = document.querySelector("#shop-url")
const folderInput = document.querySelector("#shop-folder")
const countsNode = document.querySelector("#shop-counts")
const statusNode = document.querySelector("#shop-status")
const fillButton = document.querySelector("#shop-fill")
const refillButton = document.querySelector("#shop-refill")
const folderEmpty = document.querySelector("#shop-folder-empty")
const folderReady = document.querySelector("#shop-folder-ready")
const titleNode = document.querySelector("#shop-title")
const sheetNode = document.querySelector("#shop-sheet")
const videoNode = document.querySelector("#shop-video")
const pickButton = document.getElementById("shop-pick")
const checkMain = document.querySelector("#shop-check-main")
const checkSheet = document.querySelector("#shop-check-sheet")
const checkVideo = document.querySelector("#shop-check-video")
let packReady = false
let packTicket = 0
let shopView = null
let shopPainted = false
let folderLeaveTimer = 0

function paintStat(label, value) {
  const item = document.createElement("div")
  item.className = "shop-stat"
  const name = document.createElement("span")
  name.textContent = label
  const count = document.createElement("strong")
  count.textContent = value
  item.append(name, count)
  return item
}

function paintCheck(node, state, text) {
  if (!node) return
  node.dataset.state = state
  const value = node.querySelector("strong")
  if (value) value.textContent = text
}

function paintChecks(state) {
  const hasFolder = !!(state && state.folder)
  const missing = !!(state && state.missingFolder)
  if (!hasFolder || missing) {
    const wait = missing ? "文件夹不在了" : "还没选文件夹"
    paintCheck(checkMain, "wait", wait)
    paintCheck(checkSheet, "wait", wait)
    paintCheck(checkVideo, "wait", wait)
    return
  }
  paintCheck(checkMain, state.main ? "ok" : "miss", state.main ? `${state.main} 张` : "还没有主图")
  paintCheck(checkSheet, state.sheet ? "ok" : "miss", state.sheet ? "已经有了" : "还没有这张表")
  paintCheck(checkVideo, state.video ? "ok" : "wait", state.video ? "会传上去" : "没有主视频")
}

function showFolderEmpty(message) {
  if (!folderEmpty) return
  const text = folderEmpty.querySelector("p")
  if (text) text.textContent = message
  folderEmpty.hidden = false
  if (folderReady) {
    folderReady.hidden = true
    folderReady.classList.remove("is-entering", "is-leaving")
  }
}

function paintFolderEmpty(message) {
  if (!folderReady || folderReady.hidden || !shopPainted || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    showFolderEmpty(message)
    return
  }
  window.clearTimeout(folderLeaveTimer)
  folderReady.classList.remove("is-entering")
  folderReady.classList.add("is-leaving")
  folderLeaveTimer = window.setTimeout(() => { showFolderEmpty(message) }, 240)
}

function stripCreateMode(url) {
  return String(url || "").replace(/#xagent-mode=(publish|draft|manual)\b/g, "").replace(/#$/, "")
}

function withCreateMode(url, mode) {
  return `${stripCreateMode(url)}#xagent-mode=${mode}`
}

function paintForm(state) {
  shopView = state || null
  if (formNode) formNode.hidden = false
  if (urlInput && state && state.url && document.activeElement !== urlInput) urlInput.value = stripCreateMode(state.url)
  if (folderInput) folderInput.value = state && state.folder ? state.folder : ""
  const hasFolder = !!(state && state.folder)
  const missing = !!(state && state.missingFolder)
  const hasAssets = !!(state && (state.main || state.detail || state.extra))
  paintChecks(state)
  if (!hasFolder) paintFolderEmpty("还没有选择产品文件夹。")
  else if (missing) paintFolderEmpty("这个文件夹已经不在了。重新选一个。")
  else if (!hasAssets) paintFolderEmpty("这个文件夹里没有主图、详情或资料。")
  else {
    window.clearTimeout(folderLeaveTimer)
    if (folderEmpty) folderEmpty.hidden = true
    if (folderReady) {
      const firstShow = folderReady.hidden
      folderReady.hidden = false
      folderReady.classList.remove("is-leaving")
      if (shopPainted && firstShow && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        folderReady.classList.remove("is-entering")
        void folderReady.offsetWidth
        folderReady.classList.add("is-entering")
      }
    }
    if (countsNode) {
      countsNode.replaceChildren(
        paintStat("主图", `${state.main} 张`),
        paintStat("详情", `${state.detail} 张`),
        paintStat("资料", `${state.extra} 个`)
      )
    }
    if (titleNode) titleNode.textContent = state.title ? state.title : "还没有商品标题。"
    if (sheetNode) {
      sheetNode.textContent = state.sheet
        ? `价格 ${state.price || "空"}，库存 ${state.stock || "空"}`
        : "文件夹里还没有发布必填.xlsx。"
    }
    if (videoNode) videoNode.textContent = state.video ? "有主视频，详细页会传上去。" : "没有主视频。"
  }
  if (pickButton) {
    const icon = pickButton.querySelector(".icon")
    pickButton.textContent = hasFolder && !missing ? "更换文件夹" : "选择文件夹"
    if (icon) pickButton.insertBefore(icon, pickButton.firstChild)
    else if (typeof mountIcons === "function") mountIcons(pickButton)
  }
  const ready = !!(state && state.folder && !state.missingFolder && state.main)
  if (fillButton && fillButton.dataset.busy !== "1") fillButton.disabled = !ready
  if (refillButton && refillButton.dataset.busy !== "1") refillButton.disabled = !ready
  shopPainted = true
}

function paintStatus(text, bad) {
  if (!statusNode) return
  statusNode.textContent = text || ""
  statusNode.classList.toggle("is-bad", !!bad)
}

function categorySentence(result) {
  if (result && result.category) return `商品类目已经选上「${result.category}」。`
  return "商品类目还没有自动选上。"
}

function fillMessage(result) {
  const reason = result && result.reason
  if (reason === "bad-url") return "这个地址要是抖店的店铺管理后台。"
  if (reason === "url") return "这个后台地址是对的。Chrome 里的抖店商品发布还是旧版，打开扩展页面，对它点一次重新加载。不用重装。"
  if (reason === "no-create") return "没有在这个后台里找到商品创建。"
  if (reason === "empty" || reason === "main") return "这个文件夹里还没有主图。"
  if (reason === "title") return "文件夹里还没有商品标题。写在发布必填.xlsx 的商品标题这一行。"
  if (reason === "offline") return "抖店商品发布没有连上。先确认扩展已经打开，再试一次。"
  if (reason === "login") return "这个页面还停在登录。先在 Chrome 里登录店铺，再试一次。"
  if (reason === "page") return "没有在这个页面上找到商品主图、商品详情和更多资料。"
  if (reason === "file") return "有几张图没有读出来。再试一次。"
  if (result && result.skipped) {
    const title = result.title ? `标题是「${result.title}」。` : ""
    return `这个文件夹已经填过，没有再填一次。${title}${categorySentence(result)}`
  }
  if (result && result.ok) {
    const placed = result.placed || {}
    const parts = []
    if (placed.main) parts.push(`主图 ${placed.main} 张`)
    if (placed.detail) parts.push(`详情 ${placed.detail} 张`)
    if (placed.extra) parts.push(`资料 ${placed.extra} 个`)
    const head = parts.length ? `${parts.join("，")}已经放进页面。` : "材料已经放进页面。"
    const title = result.title ? `标题已经写成「${result.title}」。` : "标题还没有写上。"
    const waiting = result.pending && result.pending.length ? result.pending.join("、") : ""
    const confirm = result.confirmed
      ? "已经点了确认信息，继续生成。"
      : waiting
        ? `还在等${waiting}，确认信息先留在页面上。`
        : "必选项已经齐了，确认信息还没有点到。"
    const publish = result.published
      ? "已经点了发布商品。"
      : result.drafted
        ? "已经点了保存草稿。"
        : (result.confirmed && result.publishNote ? result.publishNote : "")
    return `${head}${title}${categorySentence(result)}${confirm}${publish}`
  }
  return "没有放进去。再试一次。"
}

function paintPackGate(status) {
  const gate = document.getElementById("shop-pack-gate")
  const title = document.getElementById("shop-pack-title")
  const copy = document.getElementById("shop-pack-copy")
  const install = document.getElementById("shop-pack-install")
  const again = document.getElementById("shop-pack-again")
  if (!gate || !title || !copy || !install) return
  const extensionName = status.extensionName || "抖店商品发布"
  const reason = status.reason || "店群和商品发布都要经过它，连到 Chrome 里已经打开的店铺。"
  if (status.checking) {
    title.textContent = "正在确认抖店商品发布"
    copy.textContent = "先看 Chrome 有没有打开，以及浏览器里有没有装上抖店商品发布。"
    install.hidden = true
  } else if (!status.chrome) {
    title.textContent = "还没有找到 Chrome"
    copy.textContent = `抖店商品发布要装在 Chrome 里。${reason}先装上 Chrome，再回来。`
    install.hidden = false
    install.textContent = "去安装 Chrome"
  } else if (!status.running) {
    title.textContent = "Chrome 还没打开"
    copy.textContent = `先打开 Chrome，再回到这里。${reason}`
    install.hidden = false
    install.textContent = "打开 Chrome"
  } else if (!status.installed) {
    title.textContent = "Chrome 里还没有抖店商品发布"
    copy.textContent = `${reason}点安装之后，会打开扩展页面。访达停在上一层，并选中这个扩展文件夹。打开右上角的开发者模式，把选中的文件夹拖进页面。`
    install.hidden = false
    install.textContent = "安装扩展"
  } else {
    title.textContent = "抖店商品发布还没打开"
    copy.textContent = `扩展已经在 Chrome 里。打开扩展页面，把「${extensionName}」的开关打开。`
    install.hidden = false
    install.textContent = "打开扩展页面"
  }
  if (again) again.hidden = !!status.checking
  if (formNode) formNode.hidden = true
  gate.hidden = false
  if (typeof mountIcons === "function") mountIcons(gate)
}

async function hidePackGate() {
  const gate = document.getElementById("shop-pack-gate")
  if (gate) gate.hidden = true
  if (!window.pianxi || !window.pianxi.shopState) {
    paintForm(null)
    return
  }
  try { paintForm(await window.pianxi.shopState()) } catch { paintForm(null) }
}

async function ensureBrowserPack(force) {
  if (!window.pianxi || !window.pianxi.browserPackStatus) {
    hidePackGate()
    return true
  }
  if (packReady && !force) return true
  const ticket = ++packTicket
  const gate = document.getElementById("shop-pack-gate")
  const showing = !!(gate && !gate.hidden)
  const pending = window.pianxi.browserPackStatus(PACK_ID).catch(() => null)
  const timer = window.setTimeout(() => {
    if (ticket !== packTicket || packReady || showing) return
    paintPackGate({ checking: true, chrome: true, running: true, installed: false })
  }, 180)
  const status = await pending
  window.clearTimeout(timer)
  if (ticket !== packTicket) return false
  packReady = !!(status && status.ready)
  if (packReady) {
    hidePackGate()
    return true
  }
  paintPackGate(status || { chrome: false, running: false, installed: false })
  return false
}

const packInstall = document.getElementById("shop-pack-install")
const packAgain = document.getElementById("shop-pack-again")
const packBack = document.getElementById("shop-pack-back")
if (packInstall) {
  packInstall.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.browserPackInstall) return
    packInstall.disabled = true
    try {
      const result = await window.pianxi.browserPackInstall(PACK_ID)
      if (result && result.reason === "missing-files") showToast("这个应用里没有找到抖店商品发布。")
    } catch (error) {
      showToast(error && error.message ? error.message : "没有打开安装。")
    }
    packInstall.disabled = false
  })
}
if (packAgain) packAgain.addEventListener("click", () => { packReady = false; ensureBrowserPack(true) })
if (packBack) {
  packBack.addEventListener("click", () => {
    location.assign(pageHref("home"))
  })
}

let urlTimer = 0
if (urlInput) {
  urlInput.addEventListener("change", () => {
    window.clearTimeout(urlTimer)
    if (!window.pianxi || !window.pianxi.saveShopUrl) return
    window.pianxi.saveShopUrl(urlInput.value).then((state) => {
      if (state && state.url) urlInput.value = state.url
    }).catch(() => {})
  })
  urlInput.addEventListener("input", () => {
    window.clearTimeout(urlTimer)
    urlTimer = window.setTimeout(() => {
      if (!window.pianxi || !window.pianxi.saveShopUrl) return
      window.pianxi.saveShopUrl(urlInput.value).catch(() => {})
    }, 500)
  })
}

if (pickButton) {
  pickButton.addEventListener("click", async () => {
    if (!window.pianxi || !window.pianxi.pickShopFolder) return
    pickButton.disabled = true
    try { paintForm(await window.pianxi.pickShopFolder()) } catch (error) {
      showToast(error && error.message ? error.message : "没有选到文件夹。")
    }
    pickButton.disabled = false
  })
}
if (folderInput && pickButton) {
  folderInput.addEventListener("click", () => { if (!pickButton.disabled) pickButton.click() })
}
if (folderEmpty && pickButton) {
  const pickFromEmpty = () => { if (!pickButton.disabled) pickButton.click() }
  folderEmpty.addEventListener("click", pickFromEmpty)
  folderEmpty.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    pickFromEmpty()
  })
}

function askCreateMode() {
  const dialog = document.getElementById("shop-create")
  if (!dialog || dialog.dataset.open === "1") return Promise.resolve("")
  window.clearTimeout(dialog.hideTimer)
  dialog.dataset.open = "1"
  dialog.hidden = false
  return new Promise((resolve) => {
    const finish = (mode) => {
      dialog.classList.remove("is-open")
      delete dialog.dataset.open
      window.clearTimeout(dialog.hideTimer)
      dialog.hideTimer = window.setTimeout(() => { dialog.hidden = true }, 220)
      resolve(mode || "")
    }
    const onClick = (event) => {
      const button = event.target.closest("[data-mode]")
      if (button) {
        cleanup()
        finish(button.dataset.mode || "")
        return
      }
      if (event.target === dialog) {
        cleanup()
        finish("")
      }
    }
    const onKey = (event) => {
      if (event.key !== "Escape") return
      cleanup()
      finish("")
    }
    function cleanup() {
      dialog.removeEventListener("click", onClick)
      document.removeEventListener("keydown", onKey)
    }
    dialog.addEventListener("click", onClick)
    document.addEventListener("keydown", onKey)
    window.requestAnimationFrame(() => dialog.classList.add("is-open"))
  })
}

function createStatus(mode) {
  if (mode === "publish") return "正在打开店铺管理后台。填完之后会点发布商品。"
  if (mode === "draft") return "正在打开店铺管理后台。填完之后会点保存草稿。"
  return "正在打开店铺管理后台。填完之后，发布和草稿留给你自己点。"
}

async function runFill(again) {
  if (!window.pianxi || !window.pianxi.fillShop) return
  if ((fillButton && fillButton.dataset.busy === "1") || (refillButton && refillButton.dataset.busy === "1")) return
  const mode = await askCreateMode()
  if (mode !== "publish" && mode !== "draft" && mode !== "manual") return
  const button = again ? refillButton : fillButton
  if (fillButton) {
    fillButton.dataset.busy = "1"
    fillButton.disabled = true
  }
  if (refillButton) {
    refillButton.dataset.busy = "1"
    refillButton.disabled = true
  }
  if (button) {
    const icon = button.querySelector(".icon")
    button.textContent = again ? "正在重新填写" : "正在创建"
    if (icon) button.insertBefore(icon, button.firstChild)
    else if (!again && typeof mountIcons === "function") mountIcons(button)
  }
  paintStatus(createStatus(mode), false)
  const clean = stripCreateMode(urlInput ? urlInput.value : "")
  try {
    const result = await window.pianxi.fillShop(withCreateMode(clean, mode), !!again, mode)
    if (urlInput) urlInput.value = clean
    if (window.pianxi.saveShopUrl) window.pianxi.saveShopUrl(clean).catch(() => {})
    paintStatus(fillMessage(result), !(result && result.ok))
  } catch (error) {
    if (urlInput) urlInput.value = clean
    if (window.pianxi.saveShopUrl) window.pianxi.saveShopUrl(clean).catch(() => {})
    paintStatus(error && error.message ? error.message : "没有放进去。", true)
  }
  if (fillButton) {
    delete fillButton.dataset.busy
    fillButton.textContent = "创建商品"
    if (typeof mountIcons === "function") mountIcons(fillButton)
  }
  if (refillButton) {
    delete refillButton.dataset.busy
    refillButton.textContent = "重新填写"
  }
  if (window.pianxi.shopState) {
    try { paintForm(await window.pianxi.shopState()) } catch { paintForm(shopView) }
  } else {
    paintForm(shopView)
  }
}

if (formNode) formNode.addEventListener("submit", (event) => { event.preventDefault() })
if (fillButton) fillButton.addEventListener("click", () => { runFill(false) })
if (refillButton) refillButton.addEventListener("click", () => { runFill(true) })

window.addEventListener("focus", () => { ensureBrowserPack(true) })
window.setInterval(() => { ensureBrowserPack(true) }, 4000)
ensureBrowserPack(false)
