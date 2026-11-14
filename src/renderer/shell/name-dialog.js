function motionReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function openDialog(dialog) {
  dialog.hidden = false
  if (motionReduced()) {
    dialog.classList.add("is-open")
    return
  }
  dialog.classList.remove("is-open")
  void dialog.offsetWidth
  dialog.classList.add("is-open")
}

function closeDialog(dialog) {
  if (!dialog || dialog.hidden) return Promise.resolve()
  if (motionReduced() || !dialog.classList.contains("is-open")) {
    dialog.classList.remove("is-open")
    dialog.hidden = true
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const card = dialog.querySelector(".name-dialog-card") || dialog
    let done = false
    function finish(event) {
      if (event && event.target !== card) return
      if (event && event.propertyName !== "transform" && event.propertyName !== "opacity") return
      if (done) return
      done = true
      card.removeEventListener("transitionend", finish)
      dialog.classList.remove("is-open")
      dialog.hidden = true
      resolve()
    }
    card.addEventListener("transitionend", finish)
    dialog.classList.remove("is-open")
    window.setTimeout(() => finish(), 420)
  })
}

function askProjectName() {
  const dialog = document.querySelector("#name-dialog")
  const form = document.querySelector("#name-dialog-form")
  const input = document.querySelector("#name-dialog-input")
  const error = document.querySelector("#name-dialog-error")
  const cancel = document.querySelector("#name-dialog-cancel")
  input.value = ""
  error.hidden = true
  openDialog(dialog)
  input.focus()
  return new Promise((resolve) => {
    let settled = false
    async function finish(value) {
      if (settled) return
      settled = true
      form.removeEventListener("submit", onSubmit)
      cancel.removeEventListener("click", onCancel)
      dialog.removeEventListener("click", onBackdrop)
      document.removeEventListener("keydown", onKey)
      await closeDialog(dialog)
      resolve(value)
    }
    function onSubmit(event) {
      event.preventDefault()
      const name = input.value.trim()
      if (!name) {
        error.hidden = false
        error.textContent = "先写上项目名称。"
        input.focus()
        return
      }
      finish(name)
    }
    function onCancel() {
      finish("")
    }
    function onBackdrop(event) {
      if (event.target === dialog) onCancel()
    }
    function onKey(event) {
      if (event.key === "Escape") onCancel()
    }
    form.addEventListener("submit", onSubmit)
    cancel.addEventListener("click", onCancel)
    dialog.addEventListener("click", onBackdrop)
    document.addEventListener("keydown", onKey)
  })
}
