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

form.addEventListener("submit", (event) => {
  event.preventDefault()
  const name = user.value.trim()
  try {
    sessionStorage.setItem("liulang-gate", "in")
    if (remember.checked && name) localStorage.setItem("liulang-login-name", name)
    else localStorage.removeItem("liulang-login-name")
  } catch { /* 这次进来就行 */ }
  location.replace("home.html")
})
