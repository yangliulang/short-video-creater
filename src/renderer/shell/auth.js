const ACCOUNT_KEY = "liulang-account"
const DEFAULT_ACCOUNT = {
  username: "杨六郎",
  password: "杨六郎",
}

function readAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null")
    const username = String(saved && saved.username || "").trim()
    const password = String(saved && saved.password || "")
    const touch = !!(saved && saved.touch)
    if (username && password) return { username, password, touch }
  } catch { /* 还没改过，用默认账号 */ }
  return { username: DEFAULT_ACCOUNT.username, password: DEFAULT_ACCOUNT.password, touch: false }
}

function writeAccount(account) {
  const current = readAccount()
  const username = String(account && account.username || "").trim()
  const password = String(account && account.password || "")
  if (!username || !password) throw new Error("账号和密码都要留着。")
  const touch = account && Object.prototype.hasOwnProperty.call(account, "touch") ? !!account.touch : current.touch
  const next = { username, password, touch }
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next))
  return next
}

window.liulangAccount = { read: readAccount, write: writeAccount }

function gateOpen() {
  try { return sessionStorage.getItem("liulang-gate") === "in" } catch { return false }
}

const gatePage = (location.pathname.split("/").pop() || "").toLowerCase()
if (gatePage === "login.html") {
  if (gateOpen()) location.replace("home.html")
} else if (!gateOpen()) {
  document.documentElement.style.visibility = "hidden"
  location.replace("login.html")
}

window.LIULANG_ACCOUNT = readAccount()
document.documentElement.dataset.gateTouch = window.LIULANG_ACCOUNT.touch ? "on" : "off"
