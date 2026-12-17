const PIANXI_LOGO = `<svg viewBox="0 0 40 40" aria-hidden="true">
  <rect x="1" y="1" width="38" height="38" rx="12" fill="#f3b94f"/>
  <path class="logo-play" d="M16 12.2 L27.2 20 L16 27.8 Z" fill="#1a1408"/>
</svg>`

const PIANXI_ICONS = {
  back: `<path d="M19 12H5M12 19l-7-7 7-7"/>`,
  "side-fold": `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15.5 15-3-3 3-3"/>`,
  "side-open": `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m12.5 9 3 3-3 3"/>`,
  forward: `<path d="M5 12h14M12 5l7 7-7 7"/>`,
  home: `<path class="icon-roof" d="M3 10.2 12 3.2 21 10.2"/><path class="icon-walls" d="M5.2 10.2V20h3.8V14.4h6v5.6H18.8V10.2"/><path class="icon-door" d="M9 20V14.8"/><path class="icon-window" d="M14.2 11.4h2.3v2h-2.3z"/>`,
  help: `<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.5 1.8c-1.2 1.1-2 1.4-2 3M12 17.5v.1"/>`,
  info: `<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>`,
  bell: `<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>`,
  settings: `<path d="M4 21v-7"/><path d="M4 10V3"/><path class="icon-knob icon-knob-a" d="M2 14h4"/><path d="M12 21v-9"/><path d="M12 8V3"/><path class="icon-knob icon-knob-b" d="M10 8h4"/><path d="M20 21v-5"/><path d="M20 12V3"/><path class="icon-knob icon-knob-c" d="M18 16h4"/>`,
  plus: `<path d="M5 12h14"/><path d="M12 5v14"/>`,
  eye: `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`,
  "eye-off": `<path d="M3 3l18 18"/><path d="M10.6 6.1A11 11 0 0 1 12 5.8c6.5 0 10 6.2 10 6.2a18 18 0 0 1-3.2 3.8"/><path d="M6.7 6.7C4.2 8.3 2.6 10.6 2 12c0 0 3.5 6.2 10 6.2 1.4 0 2.7-.3 3.8-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>`,
  pencil: `<path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4z"/><path d="m14.8 5.7 3.5 3.5"/>`,
  link: `<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>`,
  play: `<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>`,
  pause: `<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>`,
  stop: `<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/>`,
  shuffle: `<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>`,
  order: `<circle cx="5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="5" cy="18" r="1.2" fill="currentColor" stroke="none"/><path d="M10 6h10"/><path d="M10 12h10"/><path d="M10 18h7"/>`,
  file: `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>`,
  nodes: `<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.5 13.5 7 4"/><path d="m8.5 10.5 7-4"/>`,
  film: `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>`,
  expand: `<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>`,
  fit: `<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>`,
  close: `<path d="M18 6 6 18"/><path d="M6 6l12 12"/>`,
  save: `<path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>`,
  check: `<path d="M5 12.5 9.2 17 19 7"/>`,
  copy: `<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  game: `<rect x="2" y="8" width="20" height="10" rx="5"/><path d="M8 11v4M6 13h4"/><circle cx="16" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="18.2" cy="14.2" r=".9" fill="currentColor" stroke="none"/>`,
  refresh: `<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9a7 7 0 0 1 12-2L20 12M4 12l2.5 5a7 7 0 0 0 12-2"/>`,
  undo: `<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>`,
  trash: `<path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3"/>`,
  image: `<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>`,
  star: `<path fill="currentColor" stroke="none" d="M12 2.6 14.7 8.8 21.4 9.5 16.4 14.1 17.8 20.7 12 17.4 6.2 20.7 7.6 14.1 2.6 9.5 9.3 8.8z"/>`,
  spark: `<path d="M12 2.8 14.1 9 20.4 11 14.1 13 12 19.2 9.9 13 3.6 11 9.9 9z"/><path d="M18.2 15.2 18.9 16.7 20.4 17.3 18.9 17.9 18.2 19.4 17.5 17.9 16 17.3 17.5 16.7z"/>`,
  upload: `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>`,
  plane: `<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M22 2 15 22 11 13 2 9zm-2.3 1.66.64.64-8.14 8.14-.64-.64z"/>`,
  user: `<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`,
  lock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>`,
  fingerprint: `<path d="M12 10.6v2.8c0 2.2.7 3.8 2 5.2"/><path d="M9.1 10.2a2.9 2.9 0 0 1 5.8.5c0 2-.5 3.5-1.4 4.8"/><path d="M7.1 9.2a5 5 0 0 1 9.8 1.4c0 1.6-.3 3-.8 4.2"/><path d="M5.1 8.4a7.2 7.2 0 0 1 13.8 2.6c0 2.4-.5 4.4-1.4 6.1"/><path d="M8.4 18.8c-.9-1.3-1.4-2.8-1.4-4.6"/>`,
  key: `<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>`,
  folder: `<path d="M2 9.2h20V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9.2z"/><path class="icon-sheet" d="M6.5 13.2h11M6.5 16h8"/><path class="icon-flap" d="M2 9.2V6.2a2 2 0 0 1 2-2h3.1a2 2 0 0 1 1.6.8l1.3 1.7a2 2 0 0 0 1.6.8H20a2 2 0 0 1 2 2"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  pin: `<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.3"/>`,
  package: `<path d="m12 3 9 5-9 5-9-5zM3 8v9l9 5 9-5V8M12 13v9"/>`,
  shop: `<path d="M3 9.5 4.6 4h14.8L21 9.5"/><path d="M4 9.5h16V20H4z"/><path d="M9 20v-6h6v6"/><path d="M3 9.5a2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.4 0"/>`,
  list: `<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/><path d="m6.5 9 .8.8L9 8"/>`,
  log: `<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path class="icon-rule" pathLength="1" d="M9 12h7"/><path class="icon-rule icon-rule-late" pathLength="1" d="M9 16h7"/>`,
  bill: `<rect x="4" y="3" width="16" height="18" rx="2"/><path class="icon-rule" pathLength="1" d="M8 8h8"/><path class="icon-rule icon-rule-late" pathLength="1" d="M8 12h8"/><path class="icon-rule icon-rule-last" pathLength="1" d="M8 16h4"/>`,
  search: `<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>`,
  chevron: `<path fill="currentColor" stroke="none" d="M4.5 6.5h15L12 19.5z"/>`,
  sun: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.93 19.07 1.41-1.41"/><path d="m17.66 6.34 1.41-1.41"/>`,
  moon: `<path d="M21 14.5A8.5 8.5 0 1 1 9.5 3a7 7 0 0 0 11.5 11.5z"/>`,
  exit: `<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>`,
  mic: `<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>`,
  scissors: `<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="m14.47 14.48 5.53 5.52"/><path d="M8.12 8.12 12 12"/>`,
  flame: `<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>`,
  chat: `<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>`,
  "kind-ugc": `<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 18h.01"/><path d="M12 8.2c.6-1.2 2.5-1.3 2.5.4 0 1.4-2.5 2.8-2.5 2.8s-2.5-1.4-2.5-2.8c0-1.7 1.9-1.6 2.5-.4z"/>`,
  "kind-sell": `<path d="M6.5 8h11l-1 12h-9l-1-12z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>`,
  "kind-drama": `<circle cx="8" cy="9" r="5"/><circle cx="6.4" cy="8.2" r=".6" fill="currentColor" stroke="none"/><circle cx="9.6" cy="8.2" r=".6" fill="currentColor" stroke="none"/><path d="M6.3 10.6c.9.8 2.5.8 3.4 0"/><circle cx="16" cy="15" r="5"/><circle cx="14.4" cy="14.2" r=".6" fill="currentColor" stroke="none"/><circle cx="17.6" cy="14.2" r=".6" fill="currentColor" stroke="none"/><path d="M14.3 16.8c.9-.7 2.5-.7 3.4 0"/>`,
  "kind-demo": `<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m10 8 4.5 2.5L10 13V8z"/>`,
  "kind-speak": `<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M18 11a6 6 0 0 1-12 0"/><path d="M12 17v3"/><path d="M9 20h6"/>`,
  "kind-tvc": `<rect x="2" y="7" width="20" height="11" rx="2"/><path d="m8 7-2-4"/><path d="m16 7 2-4"/><path d="M8 21h8"/><path d="M12 18v3"/>`,
  "kind-pain": `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="m9.2 12.1 1.7 1.7 3.9-4"/>`,
  "kind-unbox": `<path d="M4 12h16v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7z"/><path d="M4 12 1.5 8 8 5"/><path d="M20 12 22.5 8 16 5"/><path d="M8 5h8"/><path d="M12 12v5"/>`,
  "kind-react": `<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="12" cy="15.5" r="1.6"/>`,
  "kind-script": `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>`,
}

function iconSvg(name) {
  const body = PIANXI_ICONS[name]
  if (!body) return ""
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
}

function decorateIcon(node) {
  if (!node || !node.dataset || !node.dataset.icon || node.querySelector(".icon")) return
  const html = iconSvg(node.dataset.icon)
  if (!html) return
  if (node.dataset.iconEnd === "1") node.insertAdjacentHTML("beforeend", html)
  else node.insertAdjacentHTML("afterbegin", html)
  node.classList.add("with-icon")
}

function mountIcons(root) {
  const scope = root && root.querySelectorAll ? root : document
  if (scope.nodeType === 1) decorateIcon(scope)
  for (const node of scope.querySelectorAll("[data-icon]")) decorateIcon(node)
  const logos = scope.nodeType === 1 && scope.matches("[data-logo]") ? [scope] : scope.querySelectorAll("[data-logo]")
  for (const slot of logos) {
    if (!slot.querySelector("svg")) slot.innerHTML = PIANXI_LOGO
  }
}

mountIcons()

const LOGO_PLAY = { x: 19.733, y: 20 }
let logoPointer = null
let logoFrame = 0

function aimLogoPlay() {
  logoFrame = 0
  if (!logoPointer) return
  for (const mark of document.querySelectorAll(".logo-play")) {
    const svg = mark.ownerSVGElement
    if (!svg) continue
    const box = svg.getBoundingClientRect()
    if (!box.width || !box.height) continue
    const cx = box.left + (LOGO_PLAY.x / 40) * box.width
    const cy = box.top + (LOGO_PLAY.y / 40) * box.height
    const angle = Math.atan2(logoPointer.y - cy, logoPointer.x - cx) * 180 / Math.PI
    mark.style.transform = `rotate(${angle}deg)`
  }
}

document.addEventListener("mousemove", (event) => {
  logoPointer = { x: event.clientX, y: event.clientY }
  if (!logoFrame) logoFrame = requestAnimationFrame(aimLogoPlay)
})
