const WaitFrame = (() => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches

  function readLabel(button) {
    const slot = button.querySelector(".wait-label")
    return (slot ? slot.textContent : button.textContent).replace(/\s+/g, " ").trim()
  }

  function writeLabel(button, text) {
    const slot = button.querySelector(".wait-label")
    if (slot) {
      slot.textContent = text
      return
    }
    for (const node of [...button.childNodes]) {
      if (node.nodeType === 1 && node.classList.contains("icon")) continue
      node.remove()
    }
    button.append(document.createTextNode(text))
  }

  function paint(button, ratio) {
    const percent = Math.max(0, Math.min(100, Math.round(Number(ratio) * 100)))
    button.style.setProperty("--wait", String(percent))
    if (button.dataset.waitDigits === "off") return
    const base = button.dataset.waitLabel || readLabel(button)
    writeLabel(button, `${base} ${percent}%`)
  }

  function tick(button) {
    const state = button._waitState
    if (!state || !button.isConnected || !button.classList.contains("is-waiting")) return
    const ran = (performance.now() - state.started) / 1000
    const span = Math.max(0, state.cap - state.floor)
    const ratio = state.linear
      ? Math.min(state.cap, state.floor + (state.expect > 0 ? ran / state.expect : 1) * span)
      : state.floor + span * (1 - Math.exp(-ran / Math.max(0.001, state.expect)))
    paint(button, ratio)
    if (ratio < state.cap - 0.001) state.frame = requestAnimationFrame(() => tick(button))
  }

  function arm(button, options) {
    const state = button._waitState || {}
    state.floor = options.floor
    state.cap = options.cap
    state.expect = options.expect
    state.linear = !!options.linear
    state.started = performance.now()
    cancelAnimationFrame(state.frame)
    button._waitState = state
    tick(button)
  }

  function start(button, options) {
    if (!button) return
    const opts = options || {}
    if (!button.classList.contains("is-waiting")) {
      button.dataset.waitLabel = readLabel(button)
      button.classList.add("is-waiting")
    }
    if (opts.digits === false) button.dataset.waitDigits = "off"
    arm(button, {
      floor: opts.floor == null ? 0.06 : opts.floor,
      cap: opts.cap == null ? 0.92 : opts.cap,
      expect: opts.expect == null ? 12 : opts.expect,
      linear: opts.linear,
    })
  }

  function retarget(button, options) {
    if (!button || !button.classList.contains("is-waiting")) return
    const opts = options || {}
    arm(button, {
      floor: opts.floor == null ? 0.18 : opts.floor,
      cap: opts.cap == null ? 0.95 : opts.cap,
      expect: opts.expect == null ? 12 : opts.expect,
      linear: opts.linear,
    })
  }

  function clear(button) {
    if (!button) return
    const state = button._waitState
    if (state) cancelAnimationFrame(state.frame)
    button._waitState = null
    const label = button.dataset.waitLabel
    button.classList.remove("is-waiting")
    button.style.removeProperty("--wait")
    delete button.dataset.waitLabel
    delete button.dataset.waitDigits
    if (label) writeLabel(button, label)
  }

  function finish(button) {
    if (!button || !button.classList.contains("is-waiting")) return Promise.resolve()
    const state = button._waitState
    if (state) cancelAnimationFrame(state.frame)
    paint(button, 1)
    return new Promise((resolve) => {
      window.setTimeout(() => {
        clear(button)
        resolve()
      }, reduced ? 0 : 420)
    })
  }

  return { start, retarget, clear, finish }
})()
