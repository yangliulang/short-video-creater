const form = document.querySelector("#gate-form")
const user = document.querySelector("#gate-user")
const pass = document.querySelector("#gate-pass")
const remember = document.querySelector("#gate-remember")
const peek = document.querySelector("#gate-peek")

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

user.addEventListener("input", () => restoreField(user, placeholders.user))
pass.addEventListener("input", () => restoreField(pass, placeholders.pass))

form.addEventListener("submit", (event) => {
  event.preventDefault()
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
  try {
    sessionStorage.setItem("liulang-gate", "in")
    if (remember.checked && name) localStorage.setItem("liulang-login-name", name)
    else localStorage.removeItem("liulang-login-name")
  } catch { /* 这次进来就行 */ }
  location.replace("home.html")
})
