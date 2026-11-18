const ACCOUNT_KEY = "liulang-account"
const DEFAULT_ACCOUNT = {
  username: "杨六郎",
  password: "yangliulang",
}

function readAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null")
    const username = String(saved && saved.username || "").trim()
    const password = String(saved && saved.password || "")
    if (username && password) return { username, password }
  } catch { /* 还没改过，用默认账号 */ }
  return { username: DEFAULT_ACCOUNT.username, password: DEFAULT_ACCOUNT.password }
}

function writeAccount(account) {
  const username = String(account && account.username || "").trim()
  const password = String(account && account.password || "")
  if (!username || !password) throw new Error("账号和密码都要留着。")
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ username, password }))
  return { username, password }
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
