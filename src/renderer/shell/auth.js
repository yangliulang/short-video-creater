const LIULANG_ACCOUNT = {
  username: "",
  password: "",
}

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

window.LIULANG_ACCOUNT = LIULANG_ACCOUNT
