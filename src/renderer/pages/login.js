const form = document.querySelector("#gate-form")
const user = document.querySelector("#gate-user")
const pass = document.querySelector("#gate-pass")
const remember = document.querySelector("#gate-remember")
const peek = document.querySelector("#gate-peek")
const accountTab = document.querySelector("#gate-mode-account")
const touchTab = document.querySelector("#gate-mode-touch")
const touchPanel = document.querySelector("#gate-touch")
const touchGo = document.querySelector("#gate-touch-go")
const touchLabel = document.querySelector("#gate-touch-label")
const touchError = document.querySelector("#gate-touch-error")

let mode = document.documentElement.dataset.gateTouch === "on" ? "touch" : "account"
let touchBusy = false
let swapping = false

try {
  const saved = localStorage.getItem("liulang-login-name")
  if (saved) {
    user.value = saved
    remember.checked = true
  }
} catch { /* 记不住账号就空着 */ }

peek.addEventListener("click", () => {
  const open = pass.type === "password"
  pass.type = open ? "text" : "password"
  peek.setAttribute("aria-label", open ? "隐藏密码" : "显示密码")
  pass.focus()
})

const placeholders = { user: "账号", pass: "密码" }

function restoreField(input, placeholder) {
  input.placeholder = placeholder
  input.closest(".gate-field").classList.remove("is-shaking")
}

function markField(input, hint) {
  input.value = ""
  input.placeholder = hint
  const field = input.closest(".gate-field")
  field.classList.remove("is-shaking")
  void field.offsetWidth
  field.classList.add("is-shaking")
}

function enterApp() {
  try {
    sessionStorage.setItem("liulang-gate", "in")
    const name = user.value.trim()
    if (remember.checked && name) localStorage.setItem("liulang-login-name", name)
    else localStorage.removeItem("liulang-login-name")
  } catch { /* 这次进来就行 */ }
  location.replace("home.html")
}

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function finishMotion(node, className) {
  return new Promise((resolve) => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      node.classList.remove(className)
      resolve()
    }
    node.addEventListener("animationend", finish, { once: true })
    window.setTimeout(finish, 420)
  })
}

async function swapPanel(from, to, next) {
  if (reduceMotion()) {
    from.hidden = true
    from.classList.remove("is-leaving", "is-entering")
    to.hidden = false
    setTabs(next)
    return
  }
  from.classList.add("is-leaving")
  await finishMotion(from, "is-leaving")
  from.hidden = true
  to.hidden = false
  setTabs(next)
  to.classList.add("is-entering")
  await finishMotion(to, "is-entering")
}

function setTabs(next) {
  accountTab.classList.toggle("is-on", next === "account")
  touchTab.classList.toggle("is-on", next === "touch")
  accountTab.setAttribute("aria-selected", next === "account" ? "true" : "false")
  touchTab.setAttribute("aria-selected", next === "touch" ? "true" : "false")
}

async function showMode(next) {
  if (swapping || next === mode) return
  const previous = mode
  mode = next
  const from = previous === "touch" ? touchPanel : form
  const to = next === "touch" ? touchPanel : form
  swapping = true
  try {
    await swapPanel(from, to, next)
  } finally {
    swapping = false
  }
}

function touchMessage(reason) {
  if (reason === "unavailable") return "这台 Mac 现在用不了触控 ID。"
  if (reason === "canceled") return "这次没摸上。"
  return "指纹没通过。"
}

async function askTouch() {
  if (mode !== "touch" || touchBusy) return
  if (!window.pianxi || typeof window.pianxi.touchLogin !== "function") {
    touchLabel.textContent = "再摸一次"
    touchError.textContent = "指纹登录还没准备好。"
    return
  }
  touchBusy = true
  touchGo.disabled = true
  touchError.textContent = ""
  touchLabel.textContent = "请摸一下触控 ID"
  touchPanel.classList.add("is-waiting")
  let result = { ok: false, reason: "failed" }
  try {
    result = await window.pianxi.touchLogin()
  } catch { /* 系统没给出结果，就当没通过 */ }
  touchBusy = false
  touchPanel.classList.remove("is-waiting")
  if (mode !== "touch") {
    touchGo.disabled = false
    return
  }
  if (result && result.ok) {
    touchLabel.textContent = "进去了"
    enterApp()
    return
  }
  const reason = result && result.reason
  touchGo.disabled = reason === "unavailable"
  touchLabel.textContent = reason === "unavailable" ? "用不了指纹" : "再摸一次"
  touchError.textContent = touchMessage(reason)
}

user.addEventListener("input", () => restoreField(user, placeholders.user))
pass.addEventListener("input", () => restoreField(pass, placeholders.pass))

form.addEventListener("submit", (event) => {
  event.preventDefault()
  if (mode !== "account") return
  const name = user.value.trim()
  const secret = pass.value
  const account = window.liulangAccount.read()
  const nameBad = !name || name !== account.username
  const passBad = secret !== account.password
  if (nameBad) markField(user, name ? "用户名不对" : "先填写用户名")
  else restoreField(user, placeholders.user)
  if (passBad) markField(pass, secret ? "密码不对" : "先填写密码")
  else restoreField(pass, placeholders.pass)
  if (nameBad || passBad) return
  enterApp()
})

accountTab.addEventListener("click", () => showMode("account"))
touchTab.addEventListener("click", () => showMode("touch"))
touchGo.addEventListener("click", () => askTouch())
