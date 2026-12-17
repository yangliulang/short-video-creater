(() => {
const STAGE_W = 1080;
const DESK_W = 2160;
const DESK_H = 1920;
const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const SEGMENT_ON = {
  0: "abcdef",
  1: "bc",
  2: "abdeg",
  3: "abcdg",
  4: "bcfg",
  5: "acdfg",
  6: "acdefg",
  7: "abc",
  8: "abcdefg",
  9: "abcdfg",
};
const SEGMENT_GEOM = {
  a: {x: 8, y: 0, w: 26, h: 7},
  b: {x: 33, y: 8, w: 7, h: 22},
  c: {x: 33, y: 36, w: 7, h: 22},
  d: {x: 8, y: 59, w: 26, h: 7},
  e: {x: 1, y: 36, w: 7, h: 22},
  f: {x: 1, y: 8, w: 7, h: 22},
  g: {x: 8, y: 29.5, w: 26, h: 7},
};
const DIGIT_X = [0, 50, 116, 166, 232, 282];
const COLON_X = [104, 220];
const LED_ON = "#3a332c";
const LED_OFF = "rgba(58,51,44,0.16)";
const SEG_ORDER = "abcdefg";

const pad = (n) => String(n).padStart(2, "0");

const placeWindowDrag = () => {
  const drag = document.getElementById("live-window-drag");
  const cue = document.getElementById("cue");
  if (!drag || !cue) return;
  const box = cue.getBoundingClientRect();
  const popped = document.body.classList.contains("is-stage-out");
  const band = popped ? 28 : 40;
  drag.style.left = `${box.left}px`;
  drag.style.top = `${box.top}px`;
  drag.style.width = `${box.width}px`;
  drag.style.height = `${band}px`;
};

let stagePop = null;
let stageDocking = false;

const stageDoc = () => (stagePop && !stagePop.closed ? stagePop.document : null);

const installStageLookup = () => {
  if (Document.prototype.__liulangStage) return;
  Document.prototype.__liulangStage = true;
  const getById = Document.prototype.getElementById;
  const query = Document.prototype.querySelector;
  const queryAll = Document.prototype.querySelectorAll;
  Document.prototype.getElementById = function (id) {
    const found = getById.call(this, id);
    if (found || this !== document) return found;
    const other = stageDoc();
    return other ? getById.call(other, id) : null;
  };
  Document.prototype.querySelector = function (selector) {
    const found = query.call(this, selector);
    if (found || this !== document) return found;
    const other = stageDoc();
    return other ? query.call(other, selector) : null;
  };
  Document.prototype.querySelectorAll = function (selector) {
    const found = queryAll.call(this, selector);
    if (this !== document) return found;
    const other = stageDoc();
    if (!other) return found;
    const more = queryAll.call(other, selector);
    if (!more.length) return found;
    if (!found.length) return more;
    return [...found, ...more];
  };
};

const fitPopStage = () => {
  const other = stageDoc();
  const stage = other && other.getElementById("stage");
  if (!stage || !stagePop) return;
  const width = stagePop.innerWidth;
  const height = stagePop.innerHeight;
  if (width < 2 || height < 2) return;
  const scale = Math.min(width / STAGE_W, height / DESK_H);
  stage.style.position = "absolute";
  stage.style.left = "50%";
  stage.style.top = "50%";
  stage.style.margin = "0";
  stage.style.transformOrigin = "center center";
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
};

const labelStagePop = (open) => {
  const button = document.getElementById("live-stage-pop");
  if (!button) return;
  button.dataset.icon = open ? "fit" : "expand";
  button.setAttribute("aria-pressed", open ? "true" : "false");
  button.textContent = open ? "收回画面" : "弹出画面";
  if (typeof decorateIcon === "function") decorateIcon(button);
};

const copyStageStyles = (doc) => {
  const base = doc.createElement("base");
  base.href = location.href;
  doc.head.append(base);
  const baked = doc.createElement("style");
  const parts = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of rules) parts.push(rule.cssText);
  }
  baked.textContent = parts.join("\n");
  doc.head.append(baked);
  const layout = doc.createElement("style");
  layout.textContent = "html,body.live-page.is-studio{position:relative !important;margin:0 !important;width:100% !important;height:100% !important;min-height:0 !important;padding:0 !important;background:#000 !important;overflow:hidden !important;border-radius:0 !important}body.live-page::before{content:none !important;display:none !important}#stage,#film,#film-still{border-radius:0 !important}#stage{width:1080px !important;height:1920px !important;overflow:hidden !important;flex:none !important;-webkit-app-region:no-drag !important}#film,#film-still{position:absolute !important}#stage-pop-drag{position:absolute;z-index:80;top:0;left:0;right:0;height:28px;background:transparent;box-shadow:none;border:0;-webkit-app-region:drag}";
  doc.head.append(layout);
};

const resumeStagePlayback = (stage) => {
  if (!stage) return;
  stage.querySelectorAll("video").forEach((video) => {
    if (video.ended) return;
    if (!video.currentSrc && !video.getAttribute("src")) return;
    video.play().catch(() => {});
  });
  if (!stage.getAnimations) return;
  stage.getAnimations({ subtree: true }).forEach((anim) => {
    if (anim.playState === "paused") anim.play();
  });
};

const dockStage = () => {
  if (stageDocking) return;
  stageDocking = true;
  const stage = document.getElementById("stage");
  const slot = document.getElementById("stage-slot");
  if (stage && slot && stage.parentElement !== slot) {
    stage.style.transform = "";
    stage.style.transformOrigin = "";
    stage.style.position = "";
    stage.style.left = "";
    stage.style.top = "";
    stage.style.margin = "";
    slot.appendChild(stage);
  }
  document.body.classList.remove("is-stage-out");
  if (typeof placeLineupHost === "function") placeLineupHost();
  if (typeof closeInteractBox === "function") closeInteractBox();
  const pop = stagePop;
  stagePop = null;
  labelStagePop(false);
  fitStage();
  resumeStagePlayback(stage);
  if (pop && !pop.closed) pop.close();
  stageDocking = false;
};

const stagePopFrame = () => {
  const dpr = window.devicePixelRatio || 1;
  const film = document.getElementById("film");
  const still = document.getElementById("film-still");
  let width = 0;
  let height = 0;
  if (still && !still.hidden && still.naturalWidth && still.naturalHeight) {
    width = still.naturalWidth / dpr;
    height = still.naturalHeight / dpr;
  } else if (film && film.videoWidth && film.videoHeight) {
    width = film.videoWidth / dpr;
    height = film.videoHeight / dpr;
  }
  if (!(width >= 2 && height >= 2) || Math.abs(width / height - 9 / 16) > 0.02) {
    width = STAGE_W / dpr;
    height = DESK_H / dpr;
  }
  const margin = 72;
  const maxH = Math.min(820, Math.max(480, (screen.availHeight || 900) - margin * 2));
  const maxW = Math.max(270, (screen.availWidth || 600) - margin * 2);
  height = Math.min(Math.round(width * 16 / 9), maxH);
  width = Math.round(height * 9 / 16);
  if (width > maxW) {
    width = maxW;
    height = Math.round(width * 16 / 9);
  }
  return { width, height };
};

const popStage = () => {
  if (stagePop && !stagePop.closed) {
    dockStage();
    return;
  }
  const stage = document.getElementById("stage");
  const desk = document.getElementById("desk");
  if (!stage || !desk) return;
  const frame = stagePopFrame();
  const pop = window.open("", "liulang-stage", `popup=yes,width=${frame.width},height=${frame.height}`);
  if (!pop) {
    if (typeof showToast === "function") showToast("画面没有弹出来。");
    return;
  }
  stagePop = pop;
  try {
    copyStageStyles(pop.document);
    pop.document.title = "直播画面";
    pop.document.body.className = "live-page is-studio";
    const drag = pop.document.createElement("div");
    drag.id = "stage-pop-drag";
    pop.document.body.append(stage, drag);
    resumeStagePlayback(stage);
  } catch {
    stagePop = null;
    if (!pop.closed) pop.close();
    if (typeof showToast === "function") showToast("画面没有弹出来。");
    return;
  }
  document.body.classList.add("is-stage-out");
  if (typeof placeLineupHost === "function") placeLineupHost();
  if (typeof openInteractBox === "function") openInteractBox();
  labelStagePop(true);
  fitStage();
  const settle = () => {
    if (stagePop !== pop || pop.closed) return;
    fitPopStage();
    if (typeof window.fitLiveFilm === "function") window.fitLiveFilm();
    if (pop.innerWidth < 2) {
      requestAnimationFrame(settle);
      return;
    }
    resumeStagePlayback(document.getElementById("stage"));
  };
  requestAnimationFrame(settle);
  pop.addEventListener("resize", fitPopStage);
  const onPopGone = () => {
    if (stagePop === pop) dockStage();
  };
  pop.addEventListener("beforeunload", onPopGone);
  pop.addEventListener("pagehide", onPopGone);
};

installStageLookup();

const fitStage = () => {
  const desk = document.getElementById("desk");
  const view = document.getElementById("live-viewport");
  if (!desk || !view) return;
  const popped = document.body.classList.contains("is-stage-out");
  const slot = document.getElementById("stage-slot");
  const stage = document.getElementById("stage");
  const cue = document.getElementById("cue");
  desk.style.left = "0";
  desk.style.top = "0";
  desk.style.width = "100%";
  desk.style.height = "100%";
  desk.style.transform = "none";
  if (popped) {
    if (slot) {
      slot.style.width = "";
      slot.style.height = "";
    }
    if (cue) cue.style.removeProperty("--cue-s");
  } else if (view.clientWidth > 2 && view.clientHeight > 2) {
    const minCue = 420;
    let stageW = Math.round(view.clientHeight * STAGE_W / DESK_H);
    if (view.clientWidth - stageW < minCue) stageW = Math.max(220, view.clientWidth - minCue);
    const stageH = Math.round(stageW * DESK_H / STAGE_W);
    if (slot) {
      slot.style.width = `${stageW}px`;
      slot.style.height = `${stageH}px`;
    }
    if (stage && slot && stage.parentElement === slot) {
      stage.style.position = "absolute";
      stage.style.left = "0";
      stage.style.top = "0";
      stage.style.transformOrigin = "top left";
      stage.style.transform = `scale(${stageW / STAGE_W})`;
    }
    if (cue) {
      const roomW = Math.max(1, view.clientWidth - stageW);
      const roomH = view.clientHeight;
      const scale = Math.max(0.92, Math.min(1.55, Math.min(roomW / 640, roomH / 780)));
      cue.style.setProperty("--cue-s", scale.toFixed(3));
    }
  }
  fitFilm();
  fitPopStage();
  placeWindowDrag();
  if (typeof window.placeCueLayer === "function") window.placeCueLayer();
};

const CLOCK_STYLES = [
  {id: "led", name: "数码"},
  {id: "lacquer", name: "朱漆"},
  {id: "amber", name: "夜灯"},
  {id: "paper", name: "宣纸"},
  {id: "flap", name: "翻牌"},
  {id: "jade", name: "青瓷"},
];
const CARD_STYLES = [
  {id: "seal", name: "朱印"},
  {id: "lacquer", name: "漆盒"},
  {id: "letter", name: "信笺"},
  {id: "jade", name: "青帖"},
  {id: "news", name: "报条"},
  {id: "festive", name: "福牌"},
];
const MIN_SIZE = 0.82;
const MAX_SIZE = 1.28;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const stageScale = () => {
  const rect = document.getElementById("stage").getBoundingClientRect();
  return rect.width / STAGE_W || 1;
};

const motionOf = (el) => {
  if (!el._motion) el._motion = {x: 0, y: 0, size: 1};
  return el._motion;
};

const placeMotion = (el) => {
  const state = motionOf(el);
  const base = el.dataset.base ? `${el.dataset.base} ` : "";
  if (!base && state.x === 0 && state.y === 0 && state.size === 1) {
    el.style.transform = "";
    return;
  }
  el.style.transform = `${base}translate(${state.x}px, ${state.y}px) scale(${state.size})`;
};

const anchorFor = (el, rect) => {
  if (el.dataset.anchor === "bottom-right") return {x: rect.right, y: rect.bottom};
  if (el.dataset.anchor === "top") return {x: rect.left + rect.width / 2, y: rect.top};
  return {x: rect.left, y: rect.bottom};
};

const contentRect = (el) => {
  const clipped = (node) => {
    let parent = node.parentElement;
    while (parent && parent !== el) {
      const style = getComputedStyle(parent);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") return true;
      parent = parent.parentElement;
    }
    return false;
  };
  const rects = [el, ...el.querySelectorAll("*")]
    .filter((node) => node === el || (!node.closest(".hud") && !clipped(node)))
    .map((node) => node.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0);
  if (!rects.length) {
    const own = el.getBoundingClientRect();
    return {left: own.left, top: own.top, right: own.right, bottom: own.bottom};
  }
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
};

const edgeOverflow = (box, stage) => ({
  left: Math.max(0, stage.left - box.left),
  right: Math.max(0, box.right - stage.right),
  top: Math.max(0, stage.top - box.top),
  bottom: Math.max(0, box.bottom - stage.bottom),
});

const stageFrame = () => {
  const stage = document.getElementById("stage");
  const rect = stage.getBoundingClientRect();
  const style = getComputedStyle(stage);
  const scale = rect.width / STAGE_W || 1;
  const x = (Number.parseFloat(style.getPropertyValue("--safe-x")) || 0) * scale;
  const y = (Number.parseFloat(style.getPropertyValue("--safe-y")) || 0) * scale;
  return {
    left: rect.left + x,
    top: rect.top + y,
    right: rect.right - x,
    bottom: rect.bottom - y,
    width: rect.width - x * 2,
    height: rect.height - y * 2,
  };
};

const dragLimit = (el) => {
  const stage = stageFrame();
  const box = contentRect(el);
  const limit = edgeOverflow(box, stage);
  if (el.dataset.anchor === "top") {
    const keep = 180 * stageScale();
    const height = box.bottom - box.top;
    limit.top = Math.max(limit.top, height - keep);
  }
  return limit;
};

const keepInside = (el, limit, scale) => {
  const state = motionOf(el);
  const stage = stageFrame();
  const over = edgeOverflow(contentRect(el), stage);
  if (over.left > limit.left) state.x += (over.left - limit.left) / scale;
  else if (over.right > limit.right) state.x -= (over.right - limit.right) / scale;
  if (over.top > limit.top) state.y += (over.top - limit.top) / scale;
  else if (over.bottom > limit.bottom) state.y -= (over.bottom - limit.bottom) / scale;
  placeMotion(el);
};

const bindDrag = (el) => {
  if (el.dataset.drag) return;
  el.dataset.drag = "1";
  let drag = null;
  el.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest(".panel, .handle, .stretch, .stage-off")) return;
    const state = motionOf(el);
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: state.x,
      originY: state.y,
      scale: stageScale(),
      limit: dragLimit(el),
    };
    el.classList.add("dragging");
    try { el.setPointerCapture(event.pointerId); } catch {}
    event.preventDefault();
  });
  el.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const state = motionOf(el);
    state.x = drag.originX + (event.clientX - drag.startX) / drag.scale;
    state.y = drag.originY + (event.clientY - drag.startY) / drag.scale;
    placeMotion(el);
    keepInside(el, drag.limit, drag.scale);
  });
  const end = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    el.classList.remove("dragging");
    if (el.id === "clock-slot") rememberClockPlace();
    rememberDesk();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("dragstart", (event) => event.preventDefault());
};

const bindResize = (el) => {
  const handle = el.querySelector(".handle");
  if (!handle || handle.dataset.bound) return;
  handle.dataset.bound = "1";
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const state = motionOf(el);
    const rect = el.getBoundingClientRect();
    const anchor = anchorFor(el, rect);
    const startDist = Math.max(28, Math.hypot(event.clientX - anchor.x, event.clientY - anchor.y));
    const startSize = state.size;
    const pointerId = event.pointerId;
    el.classList.add("resizing");
    try { handle.setPointerCapture(pointerId); } catch {}
    const move = (ev) => {
      if (ev.pointerId !== pointerId) return;
      const dist = Math.hypot(ev.clientX - anchor.x, ev.clientY - anchor.y);
      state.size = clamp(startSize * (dist / startDist), MIN_SIZE, MAX_SIZE);
      placeMotion(el);
    };
    const up = (ev) => {
      if (ev.pointerId !== pointerId) return;
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      el.classList.remove("resizing");
      if (el.id === "clock-slot") rememberClockPlace();
      rememberDesk();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  });
};

const mountPanel = (el, {label, items, onPick}) => {
  const hud = document.createElement("div");
  hud.className = "hud";
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.innerHTML = `<div class="hud-label">${label}</div><div class="swatches"></div>`;
  const swatches = panel.querySelector(".swatches");
  const buttons = items.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.dataset.pick = item.id;
    button.innerHTML = `<i class="preview preview-${item.id}"></i><span>${item.name}</span>`;
    button.addEventListener("click", () => onPick(item.id));
    swatches.appendChild(button);
    return button;
  });
  const random = document.createElement("button");
  random.type = "button";
  random.className = "swatch";
  random.innerHTML = `<i class="preview preview-random"></i><span>随机</span>`;
  random.addEventListener("click", () => {
    const pool = items.filter((item) => item.id !== el.dataset.style);
    onPick(pool[Math.floor(Math.random() * pool.length)].id);
  });
  swatches.appendChild(random);
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "handle";
  handle.setAttribute("aria-label", "调整大小");
  const off = document.createElement("button");
  off.type = "button";
  off.className = "stage-off";
  off.textContent = "关掉";
  off.setAttribute("aria-label", el.id === "card" ? "关掉卡片" : "关掉时钟");
  off.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
  });
  off.addEventListener("click", (event) => {
    event.stopPropagation();
    hideStagePiece(el);
  });
  hud.append(panel, handle, off);
  el.appendChild(hud);
  const refresh = () => {
    for (const button of buttons) button.classList.toggle("on", button.dataset.pick === el.dataset.style);
  };
  refresh();
  bindDrag(el);
  bindResize(el);
  return refresh;
};

const mountClock = () => {
  const host = document.getElementById("clock");
  const segmentSvg = () => {
    const cells = DIGIT_X.map((x, index) => {
      const rects = Object.entries(SEGMENT_GEOM)
        .map(([seg, geom]) => `<rect data-seg="${index}${seg}" x="${geom.x}" y="${geom.y}" width="${geom.w}" height="${geom.h}" rx="3.2" fill="${LED_OFF}"></rect>`)
        .join("");
      return `<g transform="translate(${x} 0)">${rects}</g>`;
    }).join("");
    const marks = COLON_X.map(
      (x) => `<g transform="translate(${x} 0)"><circle data-colon cx="6" cy="22" r="3.3" fill="${LED_OFF}"></circle><circle data-colon cx="6" cy="46" r="3.3" fill="${LED_OFF}"></circle></g>`,
    ).join("");
    return `<svg viewBox="0 0 324 66" width="292" height="60">${cells}${marks}</svg>`;
  };
  const dialMarks = (color) => {
    const labels = ["12", "", "", "3", "", "", "6", "", "", "9", "", ""];
    let marks = "";
    for (let i = 0; i < 12; i += 1) {
      const angle = ((i * 30 - 90) * Math.PI) / 180;
      const label = labels[i];
      if (label) {
        const radius = 36.5;
        const x = (50 + Math.cos(angle) * radius).toFixed(2);
        const y = (50 + Math.sin(angle) * radius).toFixed(2);
        const x1 = (50 + Math.cos(angle) * 44).toFixed(2);
        const y1 = (50 + Math.sin(angle) * 44).toFixed(2);
        const x2 = (50 + Math.cos(angle) * 46.4).toFixed(2);
        const y2 = (50 + Math.sin(angle) * 46.4).toFixed(2);
        marks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.2" stroke-linecap="round"></line>`;
        marks += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="${color}" font-size="12" font-weight="700" font-family="Songti SC, STSong, PingFang SC, serif">${label}</text>`;
      } else {
        const x1 = (50 + Math.cos(angle) * 40).toFixed(2);
        const y1 = (50 + Math.sin(angle) * 40).toFixed(2);
        const x2 = (50 + Math.cos(angle) * 46).toFixed(2);
        const y2 = (50 + Math.sin(angle) * 46).toFixed(2);
        marks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.2" stroke-linecap="round"></line>`;
      }
    }
    return `<svg viewBox="0 0 100 100">${marks}</svg>`;
  };
  const digitCells = () => `<b data-d="0"></b><b data-d="1"></b><i data-colon></i><b data-d="2"></b><b data-d="3"></b><i data-colon></i><b data-d="4"></b><b data-d="5"></b>`;
  host.innerHTML = `
    <div class="face face-led">
      <div class="lcd" data-clock-root>
        <div class="date" data-date></div>
        ${segmentSvg()}
      </div>
    </div>
    <div class="face face-lacquer">
      <div class="cluster">
        <div class="date" data-date></div>
        <div class="digits">${digitCells()}</div>
      </div>
    </div>
    <div class="face face-amber">
      <div class="cluster">
        <div class="date" data-date></div>
        <div data-clock-root data-on="#ffc14a" data-off="rgba(255,193,74,0.16)">${segmentSvg()}</div>
      </div>
    </div>
    <div class="face face-paper">
      <div class="stack">
        <div class="dial" data-dial>
          ${dialMarks("#9c2a24")}
          <div class="hand hour" data-hand="hour"></div>
          <div class="hand minute" data-hand="minute"></div>
          <div class="hand second" data-hand="second"></div>
          <div class="cap"></div>
        </div>
        <div class="date" data-date></div>
      </div>
    </div>
    <div class="face face-jade">
      <div class="stack">
        <div class="date" data-date></div>
        <div class="wells">
          <div class="well" data-h></div><span data-colon>:</span>
          <div class="well" data-m></div><span data-colon>:</span>
          <div class="well" data-s></div>
        </div>
      </div>
    </div>
    <div class="face face-flap">
      <div class="stack">
        <div class="date" data-date></div>
        <div class="flaps">
          <div class="pair" data-h></div><div class="sep" data-colon></div>
          <div class="pair" data-m></div><div class="sep" data-colon></div>
          <div class="pair" data-s></div>
        </div>
      </div>
    </div>`;

  const boards = [...host.querySelectorAll("[data-clock-root]")];
  const dates = [...host.querySelectorAll("[data-date]")];
  const hours = [...host.querySelectorAll("[data-h]")];
  const minutes = [...host.querySelectorAll("[data-m]")];
  const seconds = [...host.querySelectorAll("[data-s]")];
  const cells = [...host.querySelectorAll("[data-d]")];
  let lastKey = "";
  const tick = () => {
    const now = new Date();
    const colonOn = now.getMilliseconds() < 520;
    const dateText = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}  ${WEEKDAYS[now.getDay()]}`;
    const hh = pad(now.getHours());
    const mm = pad(now.getMinutes());
    const ss = pad(now.getSeconds());
    const key = `${dateText}|${hh}${mm}${ss}|${colonOn ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;
    for (const el of dates) el.textContent = dateText;
    for (const el of hours) el.textContent = hh;
    for (const el of minutes) el.textContent = mm;
    for (const el of seconds) el.textContent = ss;
    const digits = `${hh}${mm}${ss}`;
    cells.forEach((el, index) => {
      el.textContent = digits[index];
    });
    for (const board of boards) {
      const on = board.dataset.on || LED_ON;
      const off = board.dataset.off || LED_OFF;
      [...digits].forEach((ch, index) => {
        const lit = SEGMENT_ON[ch] ?? "";
        for (const seg of SEG_ORDER) {
          const el = board.querySelector(`[data-seg="${index}${seg}"]`);
          if (el) el.setAttribute("fill", lit.includes(seg) ? on : off);
        }
      });
      const fill = colonOn ? on : off;
      for (const el of board.querySelectorAll("[data-colon]")) el.setAttribute("fill", fill);
    }
    for (const el of host.querySelectorAll(".face [data-colon]")) {
      if (el.tagName !== "circle" && el.tagName !== "svg") el.style.opacity = colonOn ? "1" : "0.25";
    }
    const hour = now.getHours() % 12;
    const minute = now.getMinutes();
    const second = now.getSeconds();
    for (const dial of host.querySelectorAll("[data-dial]")) {
      dial.querySelector('[data-hand="hour"]').style.transform = `rotate(${hour * 30 + minute * 0.5}deg)`;
      dial.querySelector('[data-hand="minute"]').style.transform = `rotate(${minute * 6 + second * 0.1}deg)`;
      dial.querySelector('[data-hand="second"]').style.transform = `rotate(${second * 6}deg)`;
    }
  };
  tick();
  setInterval(tick, 200);
  const slot = document.getElementById("clock-slot");
  mountPanel(slot, {
    label: "时钟",
    items: CLOCK_STYLES,
    onPick: (id) => {
      slot.dataset.style = id;
      slot.querySelectorAll(".swatch[data-pick]").forEach((button) => {
        button.classList.toggle("on", button.dataset.pick === id);
      });
      rememberLook("clockStyle", id);
    },
  });
};

const esc = (value) =>
  String(value ?? "").replace(/[&<>]/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"}[ch]));

const bindStretch = (card) => {
  const grip = document.createElement("button");
  grip.type = "button";
  grip.className = "stretch";
  grip.setAttribute("aria-label", "拉高");
  card.querySelector(".hud").appendChild(grip);
  const windowEl = card.querySelector(".window");
  const minH = 156;
  const maxH = 480;
  grip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const startY = event.clientY;
    const startH = windowEl.getBoundingClientRect().height / (stageScale() * motionOf(card).size);
    const pointerId = event.pointerId;
    card.classList.add("resizing");
    try { grip.setPointerCapture(pointerId); } catch {}
    const move = (ev) => {
      if (ev.pointerId !== pointerId) return;
      const dy = (startY - ev.clientY) / (stageScale() * motionOf(card).size);
      windowEl.style.height = `${clamp(startH + dy, minH, maxH)}px`;
    };
    const up = (ev) => {
      if (ev.pointerId !== pointerId) return;
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
      card.classList.remove("resizing");
      rememberDesk();
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });
};


let liveProduct = null;
let clockReady = false;
let cardReady = false;
let filmReady = false;

const stageOffKey = () => (liveProduct && liveProduct.id ? `pianxi-stage-off-${liveProduct.id}` : "");
const clockOffKey = "pianxi-stage-clock-off";
const bannerOffKey = "pianxi-stage-banner-off";
const clockPlaceKey = "pianxi-stage-clock-place";
let clockAnchored = false;

const readStageOff = () => {
  const key = stageOffKey();
  if (!key) return {};
  try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; }
};

const writeStageOff = (patch) => {
  const key = stageOffKey();
  if (!key) return;
  const next = Object.assign(readStageOff(), patch);
  localStorage.setItem(key, JSON.stringify(next));
};

const readClockOff = () => {
  try { return localStorage.getItem(clockOffKey) === "1"; } catch { return false; }
};

const writeClockOff = (off) => {
  try {
    if (off) localStorage.setItem(clockOffKey, "1");
    else localStorage.removeItem(clockOffKey);
  } catch { /* 这一次先按画面上的来 */ }
};

const readBannerOff = () => {
  try { return localStorage.getItem(bannerOffKey) === "1"; } catch { return false; }
};

const writeBannerOff = (off) => {
  try {
    if (off) localStorage.setItem(bannerOffKey, "1");
    else localStorage.removeItem(bannerOffKey);
  } catch { /* 这一次先按画面上的来 */ }
};

const readClockPlace = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(clockPlaceKey) || "null");
    if (!raw || typeof raw !== "object") return null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const size = Number(raw.size);
    const z = Number(raw.z);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return {
      x,
      y,
      size: Number.isFinite(size) && size > 0 ? size : 1,
      z: Number.isFinite(z) ? z : 0,
    };
  } catch { return null; }
};

const rememberClockPlace = () => {
  const el = document.getElementById("clock-slot");
  if (!el) return;
  const place = placeOf(el);
  clockAnchored = true;
  try { localStorage.setItem(clockPlaceKey, JSON.stringify(place)); } catch { /* 这一次先留在画面上 */ }
};

const syncStageRestore = () => {
  const clock = document.getElementById("clock-slot");
  const card = document.getElementById("card");
  const clockBtn = document.getElementById("live-clock-show");
  const cardBtn = document.getElementById("live-card-show");
  const bannerBtn = document.getElementById("live-banner-show");
  const banner = document.getElementById("banner");
  if (clockBtn) clockBtn.hidden = !(clock && clock.dataset.off === "1");
  if (cardBtn) cardBtn.hidden = !(card && card.dataset.off === "1");
  if (bannerBtn) bannerBtn.hidden = !(banner && banner.dataset.off === "1");
  const clockToggle = document.getElementById("live-clock-toggle");
  const bannerToggle = document.getElementById("live-banner-toggle");
  if (clockToggle) clockToggle.setAttribute("aria-pressed", clock && clock.dataset.off === "1" ? "false" : "true");
  if (bannerToggle) {
    const shown = banner && banner.dataset.off !== "1" && !banner.hidden && !!banner.querySelector(".banner-art")?.getAttribute("src");
    bannerToggle.setAttribute("aria-pressed", shown ? "true" : "false");
  }
};

const applyStageOff = () => {
  const saved = readStageOff();
  const clock = document.getElementById("clock-slot");
  const card = document.getElementById("card");
  if (clock) {
    const off = readClockOff();
    clock.dataset.off = off ? "1" : "";
    clock.hidden = off;
  }
  if (card) {
    card.dataset.off = saved.card ? "1" : "";
    if (saved.card) card.hidden = true;
  }
  const banner = document.getElementById("banner");
  if (banner && banner.querySelector(".banner-art")?.getAttribute("src")) {
    const off = readBannerOff();
    banner.dataset.off = off ? "1" : "";
    banner.hidden = off;
  }
  syncStageRestore();
};

window.stagePieceOff = (id) => document.getElementById(id)?.dataset.off === "1";

const hideStagePiece = (el) => {
  if (!el || el.dataset.off === "1") return;
  const finish = () => {
    el.classList.remove("is-closing");
    el.hidden = true;
    el.dataset.off = "1";
    if (el.id === "clock-slot") writeClockOff(true);
    else if (el.id === "banner") writeBannerOff(true);
    else writeStageOff({ card: true });
    syncStageRestore();
  };
  const reduced = typeof motionReduced === "function" && motionReduced();
  if (reduced) {
    finish();
    return;
  }
  el.classList.add("is-closing");
  const done = (event) => {
    if (event.target !== el) return;
    el.removeEventListener("animationend", done);
    finish();
  };
  el.addEventListener("animationend", done);
};

const showStagePiece = (el) => {
  if (!el) return;
  el.dataset.off = "";
  el.hidden = false;
  if (el.id === "clock-slot") writeClockOff(false);
  else if (el.id === "banner") writeBannerOff(false);
  else writeStageOff({ card: false });
  syncStageRestore();
  if (typeof motionReduced === "function" && motionReduced()) return;
  el.classList.remove("is-returning");
  void el.offsetWidth;
  el.classList.add("is-returning");
  const done = (event) => {
    if (event.target !== el) return;
    el.removeEventListener("animationend", done);
    el.classList.remove("is-returning");
  };
  el.addEventListener("animationend", done);
};

const bindStageRestore = () => {
  const clockBtn = document.getElementById("live-clock-show");
  const cardBtn = document.getElementById("live-card-show");
  if (clockBtn && clockBtn.dataset.bound !== "1") {
    clockBtn.dataset.bound = "1";
    clockBtn.addEventListener("click", () => showStagePiece(document.getElementById("clock-slot")));
  }
  if (cardBtn && cardBtn.dataset.bound !== "1") {
    cardBtn.dataset.bound = "1";
    cardBtn.addEventListener("click", () => showStagePiece(document.getElementById("card")));
  }
  const bannerBtn = document.getElementById("live-banner-show");
  if (bannerBtn && bannerBtn.dataset.bound !== "1") {
    bannerBtn.dataset.bound = "1";
    bannerBtn.addEventListener("click", () => showStagePiece(document.getElementById("banner")));
  }
  const clockToggle = document.getElementById("live-clock-toggle");
  const bannerToggle = document.getElementById("live-banner-toggle");
  if (clockToggle && clockToggle.dataset.bound !== "1") {
    clockToggle.dataset.bound = "1";
    clockToggle.addEventListener("click", () => toggleStagePiece("clock-slot"));
  }
  if (bannerToggle && bannerToggle.dataset.bound !== "1") {
    bannerToggle.dataset.bound = "1";
    bannerToggle.addEventListener("click", () => toggleStagePiece("banner"));
  }
  bindStageGame();
  bindCueAudio();
};

let cueClips = [];
let cueClipAt = 0;
let cueBurst = [];
let cueRecentRun = [];
let cueRunning = false;
let cueGapTimer = 0;
let cueFail = 0;
let cuePlayGen = 0;
let cueLiveGen = -1;
let cueGapFor = -1;
let cueProgressAt = 0;
let cueProgressTime = -1;
let cueStallTimer = 0;
let cueSeekValue = "";

const cueClock = (seconds) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minute = Math.floor(total / 60);
  const second = total % 60;
  return `${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}`;
};

const cueChecked = (id) => {
  const input = document.getElementById(id);
  return !!(input && input.checked);
};

const cueGapSeconds = () => {
  const input = document.getElementById("cue-audio-gap");
  const value = Math.floor(Number(input && input.value));
  return Number.isFinite(value) && value > 0 ? value : 0;
};

const paintCuePlay = (running) => {
  const button = document.getElementById("cue-audio-play");
  if (!button) return;
  button.dataset.icon = running ? "stop" : "play";
  button.setAttribute("aria-label", running ? "停止" : "播放");
  button.textContent = running ? "停止" : "播放";
  if (typeof mountIcons === "function") mountIcons(button);
};

const paintCueCount = (left) => {
  const count = document.getElementById("cue-audio-count");
  if (!count) return;
  count.textContent = left == null ? "倒计时" : String(left);
};

const paintCueClip = () => {
  const name = document.getElementById("cue-audio-name");
  const clip = cueClips[cueClipAt];
  if (name) name.textContent = clip ? clip.name : "还没有音频";
};

const applyCueVolume = () => {
  const audio = document.getElementById("cue-audio-el");
  const input = document.getElementById("cue-audio-volume");
  if (!audio || !input) return;
  const value = Number(input.value);
  audio.volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value / 100)) : 1;
};

const clearCueGap = () => {
  if (cueGapTimer) window.clearTimeout(cueGapTimer);
  cueGapTimer = 0;
};

const stopCueCycle = () => {
  cueRunning = false;
  cueBurst = [];
  cuePlayGen += 1;
  cueLiveGen = -1;
  cueGapFor = -1;
  clearCueGap();
  paintCueCount(null);
  const audio = document.getElementById("cue-audio-el");
  if (audio) audio.pause();
  paintCuePlay(false);
};

const cueClipHeard = (audio) => {
  if (!audio) return false;
  if (audio.ended) return true;
  const duration = audio.duration;
  const time = audio.currentTime || 0;
  return Number.isFinite(duration) && duration > 0.3 && time >= duration - 0.35;
};

const finishCueClip = () => {
  if (!cueRunning || cuePlayGen !== cueLiveGen) return;
  cueLiveGen = -1;
  const audio = document.getElementById("cue-audio-el");
  if (audio && !audio.paused && !audio.ended) {
    try { audio.pause(); } catch { /* 已经停在结尾 */ }
  }
  advanceCue();
};

const watchCueStall = () => {
  if (cueStallTimer) return;
  cueStallTimer = window.setInterval(() => {
    if (!cueRunning || cuePlayGen !== cueLiveGen) return;
    const audio = document.getElementById("cue-audio-el");
    if (!audio || audio.paused) return;
    const time = audio.currentTime || 0;
    if (Math.abs(time - cueProgressTime) > 0.04) {
      cueProgressTime = time;
      cueProgressAt = Date.now();
      return;
    }
    if (!cueProgressAt || Date.now() - cueProgressAt < 900 || time < 0.4) return;
    const duration = audio.duration;
    const nearEnd = Number.isFinite(duration) && duration > 0 && time >= duration - 0.45;
    const stuckOpen = !Number.isFinite(duration);
    if (nearEnd || stuckOpen) finishCueClip();
  }, 400);
};

const pickCueIndex = () => {
  const blocked = new Set(cueRecentRun);
  let pool = cueClips.map((_, index) => index).filter((index) => !blocked.has(index));
  if (!pool.length) {
    const last = cueRecentRun.length ? cueRecentRun[cueRecentRun.length - 1] : -1;
    pool = cueClips.map((_, index) => index).filter((index) => index !== last);
  }
  if (!pool.length) pool = cueClips.map((_, index) => index);
  return pool[Math.floor(Math.random() * pool.length)];
};

const queueShortRun = (audio, gen) => {
  if (!cueRunning || cuePlayGen !== gen || cueBurst.length) return;
  const duration = audio.duration;
  if (!Number.isFinite(duration) || duration < 0.4 || duration >= 6) return;
  const extra = 3 + Math.floor(Math.random() * 2);
  for (let step = 1; step <= extra; step += 1) {
    const at = cueClipAt + step;
    if (at >= cueClips.length) break;
    cueBurst.push(at);
  }
};

const advanceCue = () => {
  if (!cueRunning) return;
  if (cueBurst.length) {
    playCueAt(cueBurst.shift(), true);
    return;
  }
  armCueGap();
};

const playCueAt = (index, follow) => {
  const audio = document.getElementById("cue-audio-el");
  if (!audio || !cueClips.length || !cueRunning) return;
  clearCueGap();
  paintCueCount(null);
  cuePlayGen += 1;
  cueGapFor = -1;
  const gen = cuePlayGen;
  cueClipAt = ((index % cueClips.length) + cueClips.length) % cueClips.length;
  if (follow) {
    if (!cueRecentRun.includes(cueClipAt)) cueRecentRun.push(cueClipAt);
  } else {
    cueBurst = [];
    cueRecentRun = [cueClipAt];
  }
  const clip = cueClips[cueClipAt];
  paintCueClip();
  applyCueVolume();
  if (audio.dataset.cueSrc !== clip.url) {
    audio.dataset.cueSrc = clip.url;
    audio.src = clip.url;
    const seek = document.querySelector("#cue-audio .cue-audio-transport .cue-audio-slider");
    const time = document.getElementById("cue-audio-time");
    cueSeekValue = "0";
    if (seek) seek.value = "0";
    if (time) time.textContent = "00:00";
  } else {
    try { audio.currentTime = 0; } catch { /* 还没准备好就直接放 */ }
  }
  cueProgressAt = Date.now();
  cueProgressTime = 0;
  audio.dataset.cueGen = String(gen);
  const noteLength = () => queueShortRun(audio, gen);
  if (!follow) audio.addEventListener("loadedmetadata", noteLength, { once: true });
  audio.play().then(() => {
    if (!cueRunning || cuePlayGen !== gen) return;
    cueLiveGen = gen;
    cueProgressAt = Date.now();
    cueProgressTime = audio.currentTime || 0;
    paintCuePlay(true);
    if (!follow) noteLength();
  }).catch(() => {
    if (!cueRunning || cuePlayGen !== gen) return;
    cueFail += 1;
    if (cueFail >= cueClips.length) {
      stopCueCycle();
      if (typeof showToast === "function") showToast("这段声音读不出来。");
      return;
    }
    advanceCue();
  });
};

const armCueGap = () => {
  if (!cueRunning || !cueClips.length) return;
  if (cueGapFor === cuePlayGen) return;
  cueGapFor = cuePlayGen;
  const gapOn = cueChecked("cue-audio-gap-on");
  const base = gapOn ? cueGapSeconds() : 0;
  const extra = gapOn && cueChecked("cue-audio-random") ? 2 + Math.floor(Math.random() * 4) : 0;
  const wait = base + extra;
  if (wait <= 0) {
    window.setTimeout(() => {
      if (!cueRunning || cueGapFor !== cuePlayGen) return;
      playCueAt(pickCueIndex());
    }, 0);
    return;
  }
  const until = Date.now() + wait * 1000;
  const tick = () => {
    if (!cueRunning || cueGapFor !== cuePlayGen) return;
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) {
      cueGapTimer = 0;
      playCueAt(pickCueIndex());
      return;
    }
    paintCueCount(left);
    cueGapTimer = window.setTimeout(tick, 200);
  };
  tick();
};

const startCueCycle = () => {
  if (!cueClips.length) {
    if (typeof showToast === "function") showToast("这个文件夹里还没有声音。");
    return;
  }
  cueRunning = true;
  cueFail = 0;
  cueBurst = [];
  paintCuePlay(true);
  playCueAt(pickCueIndex());
};

const paintCueFolder = (pack, files) => {
  const folder = document.getElementById("cue-audio-folder-name");
  const count = pack && pack.count ? pack.count : files.length;
  const label = pack && pack.label ? pack.label : "讲解声音";
  if (folder) folder.textContent = count ? `${label} · ${count} 段` : label;
};

const applyCueFolder = (pack) => {
  const files = pack && Array.isArray(pack.files) ? pack.files : [];
  paintCueFolder(pack, files);
  if (cueRunning && files.length) {
    const playing = cueClips[cueClipAt];
    cueClips = files;
    cueBurst = [];
    cueRecentRun = [];
    if (playing) {
      const at = files.findIndex((file) => file.url === playing.url);
      if (at >= 0) cueClipAt = at;
    }
    paintCueClip();
    return;
  }
  stopCueCycle();
  const audio = document.getElementById("cue-audio-el");
  if (audio) {
    delete audio.dataset.cueSrc;
    audio.removeAttribute("src");
    audio.load();
  }
  cueClips = files;
  cueClipAt = 0;
  cueBurst = [];
  cueRecentRun = [];
  cueFail = 0;
  paintCueClip();
  const seek = document.querySelector("#cue-audio .cue-audio-transport .cue-audio-slider");
  const time = document.getElementById("cue-audio-time");
  cueSeekValue = "0";
  if (seek) seek.value = "0";
  if (time) time.textContent = "00:00";
};

let cueFolderToken = 0;

const loadCueFolder = () => {
  if (!window.pianxi || typeof window.pianxi.audioFolder !== "function") return;
  const token = ++cueFolderToken;
  window.pianxi.audioFolder().then((pack) => {
    if (token !== cueFolderToken) return;
    applyCueFolder(pack);
  }).catch((error) => {
    if (token !== cueFolderToken) return;
    if (typeof showToast === "function") showToast(error && error.message ? error.message : "声音文件夹没有打开。");
  });
};

const bindCueAudio = () => {
  const button = document.getElementById("cue-audio-play");
  const audio = document.getElementById("cue-audio-el");
  const seek = document.getElementById("cue-audio-seek");
  const pick = document.getElementById("cue-audio-pick");
  if (!button || button.dataset.bound === "1") return;
  button.dataset.bound = "1";
  button.addEventListener("click", () => {
    if (cueRunning) {
      stopCueCycle();
      return;
    }
    startCueCycle();
  });
  if (pick) {
    pick.addEventListener("click", async () => {
      try {
        const pack = await window.pianxi.pickAudioFolder();
        if (pack) applyCueFolder(pack);
      } catch (error) {
        if (typeof showToast === "function") showToast(error && error.message ? error.message : "这个文件夹没法用。");
      }
    });
  }
  if (audio) {
    audio.addEventListener("timeupdate", () => {
      const now = audio.currentTime || 0;
      if (Math.abs(now - cueProgressTime) > 0.04) {
        cueProgressTime = now;
        cueProgressAt = Date.now();
      }
      const time = document.getElementById("cue-audio-time");
      if (time) time.textContent = cueClock(now);
      if (!seek || document.activeElement === seek || !audio.duration) return;
      cueSeekValue = String(Math.round((now / audio.duration) * 1000));
      seek.value = cueSeekValue;
    });
    audio.addEventListener("playing", () => {
      if (!cueRunning || audio.dataset.cueGen !== String(cuePlayGen)) return;
      cueFail = 0;
      cueLiveGen = cuePlayGen;
      cueProgressAt = Date.now();
      cueProgressTime = audio.currentTime || 0;
    });
    audio.addEventListener("ended", () => finishCueClip());
    audio.addEventListener("pause", () => {
      if (cueClipHeard(audio)) finishCueClip();
    });
    audio.addEventListener("error", () => {
      if (!cueRunning) return;
      const code = audio.error && audio.error.code;
      if (code === 1) return;
      if (cuePlayGen === cueLiveGen && ((audio.currentTime || 0) > 0.3 || audio.ended)) {
        finishCueClip();
        return;
      }
      if (cuePlayGen === cueLiveGen) return;
      cueFail += 1;
      if (cueFail >= cueClips.length) {
        stopCueCycle();
        if (typeof showToast === "function") showToast("这段声音读不出来。");
        return;
      }
      advanceCue();
    });
    watchCueStall();
  }
  if (seek) {
    seek.addEventListener("input", () => {
      if (!audio || !audio.duration || seek.value === cueSeekValue) return;
      cueSeekValue = seek.value;
      audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
    });
  }
  const volume = document.getElementById("cue-audio-volume");
  if (volume) volume.addEventListener("input", applyCueVolume);
  loadCueFolder();
};

const paintStageGame = () => {
  const stage = document.getElementById("stage");
  const on = !!(stage && stage.classList.contains("is-game"));
  if (typeof window.syncLiveGame === "function") window.syncLiveGame(on, liveProduct);
};

const setStageGame = (on) => {
  const stage = document.getElementById("stage");
  const board = document.getElementById("stage-game");
  const button = document.getElementById("live-game-toggle");
  if (!stage || !board) return;
  const desk = document.getElementById("desk");
  if (desk) desk.classList.toggle("is-game", on);
  if (typeof placeLineupHost === "function") placeLineupHost();
  if (button) button.setAttribute("aria-pressed", on ? "true" : "false");
  for (const id of ["live-steer", "live-clock-toggle", "live-banner-toggle"]) {
    const rail = document.getElementById(id);
    if (rail) rail.disabled = !!on;
  }
  if (on && typeof window.stopSteerLive === "function") window.stopSteerLive();
  if (on) {
    loadCueFolder();
    board.hidden = false;
    stage.classList.add("is-game");
    if (typeof window.holdStageVoice === "function") window.holdStageVoice();
    paintStageGame();
    if (typeof mountIcons === "function") mountIcons(board);
    if (typeof motionReduced === "function" && motionReduced()) return;
    board.classList.remove("is-out");
    board.classList.remove("is-in");
    void board.offsetWidth;
    board.classList.add("is-in");
    return;
  }
  stopCueCycle();
  if (typeof window.releaseStageVoice === "function") window.releaseStageVoice();
  if (typeof window.syncLiveGame === "function") window.syncLiveGame(false, liveProduct);
  if (typeof window.applyRememberedStage === "function") window.applyRememberedStage(liveProduct);
  const finish = () => {
    if (stage.classList.contains("is-game") && button && button.getAttribute("aria-pressed") === "true") return;
    board.hidden = true;
    board.classList.remove("is-in", "is-out");
    stage.classList.remove("is-game");
  };
  if (board.hidden || (typeof motionReduced === "function" && motionReduced())) {
    finish();
    return;
  }
  board.classList.remove("is-in");
  board.classList.add("is-out");
  board.addEventListener("animationend", (event) => {
    if (event.target !== board) return;
    finish();
  }, { once: true });
  window.setTimeout(finish, 400);
};

const bindStageGame = () => {
  const button = document.getElementById("live-game-toggle");
  if (!button || button.dataset.bound === "1") return;
  button.dataset.bound = "1";
  button.addEventListener("click", () => {
    const stage = document.getElementById("stage");
    setStageGame(!(stage && stage.classList.contains("is-game")));
  });
};

const toggleStagePiece = (id) => {
  const el = document.getElementById(id);
  if (!el) return;
  if (id === "banner" && !el.querySelector(".banner-art")?.getAttribute("src")) {
    if (typeof showToast === "function") showToast("还没有横幅。");
    return;
  }
  if (el.dataset.off === "1" || el.hidden) showStagePiece(el);
  else hideStagePiece(el);
};

const rememberLook = (key, value) => {
  if (!liveProduct || !liveProduct.id || typeof window.pianxi?.saveLive !== "function") return;
  liveProduct[key] = value;
  if (typeof opened !== "undefined" && opened && opened.id === liveProduct.id) opened[key] = value;
  window.pianxi.saveLive(liveProduct.id, { [key]: value }).catch(() => {});
};

const placeOf = (el, withHeight) => {
  const state = el._motion || { x: 0, y: 0, size: 1 };
  const place = {
    x: Math.round(state.x * 10) / 10,
    y: Math.round(state.y * 10) / 10,
    size: Math.round(state.size * 100) / 100,
    z: Number.parseInt(el.style.zIndex, 10) || 0,
  };
  if (withHeight) {
    const windowEl = el.querySelector(".window");
    const height = windowEl ? Number.parseFloat(windowEl.style.height) : 0;
    place.height = Number.isFinite(height) ? Math.round(height) : 0;
  }
  return place;
};

const readDesk = () => {
  const desk = {
    clock: placeOf(document.getElementById("clock-slot")),
    card: placeOf(document.getElementById("card"), true),
  };
  const banner = document.getElementById("banner");
  const bannerZ = banner ? Number.parseInt(banner.style.zIndex, 10) || 0 : 0;
  if (bannerZ) desk.banner = { z: bannerZ };
  return desk;
};

const applyPlace = (el, place, withHeight) => {
  const state = motionOf(el);
  const saved = place || {};
  state.x = Number.isFinite(Number(saved.x)) ? Number(saved.x) : 0;
  state.y = Number.isFinite(Number(saved.y)) ? Number(saved.y) : 0;
  state.size = Number.isFinite(Number(saved.size)) ? Number(saved.size) : 1;
  placeMotion(el);
  el.style.zIndex = saved.z ? String(saved.z) : "";
  if (!withHeight) return;
  const windowEl = el.querySelector(".window");
  if (windowEl) windowEl.style.height = saved.height ? `${saved.height}px` : "";
};

const applyDesk = (product) => {
  const desk = product && product.desk;
  const clock = document.getElementById("clock-slot");
  const shared = readClockPlace();
  if (shared) {
    applyPlace(clock, shared, false);
    clockAnchored = true;
  } else if (!clockAnchored) {
    applyPlace(clock, desk && desk.clock, false);
    clockAnchored = true;
  }
  applyPlace(document.getElementById("card"), desk && desk.card, true);
  const banner = document.getElementById("banner");
  if (banner) banner.style.zIndex = desk && desk.banner && desk.banner.z ? String(desk.banner.z) : "";
};

const rememberDesk = () => {
  if (!liveProduct || !liveProduct.id) return;
  const desk = readDesk();
  if (typeof opened !== "undefined" && opened && opened.id === liveProduct.id) opened.desk = desk;
  rememberLook("desk", desk);
};

const fitFilm = () => {
  const video = document.getElementById("film");
  const stage = document.getElementById("stage");
  if (!video || !stage) return;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return;
  const dpr = window.devicePixelRatio || 1;
  const cssW = width / dpr;
  const cssH = height / dpr;
  const cover = Math.max(stage.clientWidth / cssW, stage.clientHeight / cssH);
  const lens = window.liveLens || {};
  const zoom = Math.max(1, Number(lens.zoom) || 1);
  const spanX = stage.clientWidth * (zoom - 1) / 2;
  const spanY = stage.clientHeight * (zoom - 1) / 2;
  const panX = Math.max(-spanX, Math.min(spanX, Number(lens.x) || 0));
  const panY = Math.max(-spanY, Math.min(spanY, Number(lens.y) || 0));
  video.classList.add("is-source");
  const nextWidth = `${cssW}px`;
  const nextHeight = `${cssH}px`;
  if (video.style.width !== nextWidth) video.style.width = nextWidth;
  if (video.style.height !== nextHeight) video.style.height = nextHeight;
  video.style.transform = `translate(calc(-50% + ${panX}px), calc(-50% + ${panY}px)) scale(${cover * zoom})`;
  const pad = document.getElementById("live-lens-stick");
  if (pad) pad.classList.toggle("is-locked", zoom <= 1.02);
  if (typeof window.fitStageStill === "function") window.fitStageStill();
};

function landFilmRandom(video, assignSrc) {
  if (!video) return;
  const token = (video._landToken = (video._landToken || 0) + 1);
  const held = video.dataset.hold === "1";
  video.autoplay = false;
  try { video.pause(); } catch {}
  video.dataset.hold = "1";
  let started = false;
  const release = () => {
    if (token !== video._landToken) return;
    video.autoplay = true;
    video.dataset.hold = held ? "1" : "";
    if (typeof applyFilmRate === "function") applyFilmRate(video, video.dataset.src || "");
    if (held) return;
    if (video._playLive) video._playLive();
    else video.play().catch(() => {});
  };
  const go = () => {
    if (started || token !== video._landToken) return;
    started = true;
    const duration = Number(video.duration);
    if (!Number.isFinite(duration) || duration <= 0.2) {
      release();
      return;
    }
    const at = Math.random() * Math.max(0, duration - 0.05);
    if (at < 0.04) {
      release();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      release();
    };
    const timer = window.setTimeout(done, 800);
    video.addEventListener("seeked", () => {
      window.clearTimeout(timer);
      done();
    }, { once: true });
    try { video.currentTime = at; } catch { window.clearTimeout(timer); done(); }
  };
  video.addEventListener("loadedmetadata", go, { once: true });
  if (typeof assignSrc === "function") assignSrc();
  if (video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0) go();
}

function landFilmFromStart(video, assignSrc) {
  if (!video) return;
  const token = (video._landToken = (video._landToken || 0) + 1);
  const held = video.dataset.hold === "1";
  video.autoplay = false;
  try { video.pause(); } catch {}
  video.dataset.hold = "1";
  let started = false;
  const release = () => {
    if (token !== video._landToken) return;
    video.autoplay = true;
    video.dataset.hold = held ? "1" : "";
    if (held) return;
    const play = () => {
      if (token !== video._landToken) return;
      if (typeof applyFilmRate === "function") applyFilmRate(video, video.dataset.src || "");
      if (video._playLive) video._playLive();
      else video.play().catch(() => {});
    };
    if (video.currentTime <= 0.05) {
      play();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      play();
    };
    const timer = window.setTimeout(done, 800);
    video.addEventListener("seeked", () => {
      window.clearTimeout(timer);
      done();
    }, { once: true });
    try { video.currentTime = 0; } catch { window.clearTimeout(timer); done(); }
  };
  const go = () => {
    if (started || token !== video._landToken) return;
    started = true;
    release();
  };
  video.addEventListener("loadedmetadata", go, { once: true });
  if (typeof assignSrc === "function") assignSrc();
  if (video.readyState >= 1) go();
}

window.landFilmRandom = landFilmRandom;
window.landFilmFromStart = landFilmFromStart;

const mountFilm = () => {
  const video = document.getElementById("film");
  if (!filmReady) {
    filmReady = true;
    video.controls = false;
    video.draggable = false;
    let holding = false;
    const play = () => {
      if (!video.getAttribute("src") || !video.paused || holding || video.dataset.hold === "1") return;
      if (typeof applyFilmSound === "function") applyFilmSound(video, video.dataset.src || "");
      holding = true;
      video.play().catch(() => {}).finally(() => { holding = false; });
    };
    video.addEventListener("loadedmetadata", fitFilm);
    video.addEventListener("loadeddata", fitFilm);
    video.addEventListener("resize", fitFilm);
    video.addEventListener("canplay", play);
    video.addEventListener("pause", play);
    video.addEventListener("ended", play);
    video.addEventListener("contextmenu", (event) => event.preventDefault());
    video._playLive = play;
  }
  const src = liveProduct && liveProduct.videoUrl || "";
  if ((video.dataset.src || "") === src) {
    if (src) video._playLive();
    fitFilm();
    return;
  }
  video.dataset.src = src;
  if (!src) {
    video.removeAttribute("src");
    try { video.load(); } catch {}
    return;
  }
  landFilmFromStart(video, () => { video.src = src; });
  fitFilm();
};

const mountBanners = () => {
  const frame = document.querySelector(".banner-frame");
  const art = frame.querySelector(".banner-art");
  const host = document.getElementById("banner");
  const found = (liveProduct && liveProduct.bannerList || []).filter((item) => item.url);
  frame.querySelectorAll(".hud").forEach((node) => node.remove());
  if (!found.length) {
    host.hidden = true;
    host.dataset.off = "";
    art.removeAttribute("src");
    art.dataset.path = "";
    art.dataset.name = "";
    syncStageRestore();
    return;
  }
  const bannerOff = readBannerOff();
  host.dataset.off = bannerOff ? "1" : "";
  host.hidden = bannerOff;
  const show = (item) => {
    art.src = item.url;
    art.dataset.path = item.path || "";
    art.dataset.name = item.name || "";
  };
  show(found[0]);
  const hud = document.createElement("div");
  hud.className = "hud";
  if (found.length > 1) {
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML = `<div class="hud-label">横幅</div><div class="banner-row"></div>`;
    const row = panel.querySelector(".banner-row");
    found.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "banner-pick";
      const thumb = document.createElement("img");
      thumb.alt = "";
      thumb.draggable = false;
      thumb.src = item.url;
      button.appendChild(thumb);
      const choose = () => {
        show(item);
        row.querySelectorAll(".banner-pick").forEach((el) => el.classList.toggle("on", el === button));
      };
      if (index === 0) button.classList.add("on");
      button.addEventListener("pointerenter", choose);
      button.addEventListener("click", choose);
      row.appendChild(button);
    });
    hud.appendChild(panel);
  }
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "handle";
  handle.setAttribute("aria-label", "调整大小");
  const off = document.createElement("button");
  off.type = "button";
  off.className = "stage-off";
  off.textContent = "关掉";
  off.setAttribute("aria-label", "关掉横幅");
  off.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
  });
  off.addEventListener("click", (event) => {
    event.stopPropagation();
    hideStagePiece(host);
  });
  hud.append(handle, off);
  frame.appendChild(hud);
  syncStageRestore();
  bindDrag(frame);
  bindResize(frame);
  bindBannerGlobal(frame);
};

function bannerShown(art, host) {
  if (!host || host.hidden || !art) return null;
  const src = art.getAttribute("src") || "";
  if (!src) return null;
  let file = art.dataset.path || "";
  if (!file) {
    const matched = src.match(/[?&]path=([^&]+)/);
    if (matched) {
      try { file = decodeURIComponent(matched[1]); } catch { file = ""; }
    }
  }
  if (!file) return null;
  art.dataset.path = file;
  return { path: file, name: art.dataset.name || "横幅", url: src };
}

function bindBannerGlobal(frame) {
  if (!frame || frame.dataset.globalMenu === "1") return;
  frame.dataset.globalMenu = "1";
  frame.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".handle, .panel, .stage-off")) return;
    const host = document.getElementById("banner");
    const art = frame.querySelector(".banner-art");
    const banner = bannerShown(art, host);
    if (!banner) return;
    event.preventDefault();
    event.stopPropagation();
    openBannerGlobalMenu(event, banner);
  });
}

function openBannerGlobalMenu(event, banner) {
  let menu = document.getElementById("live-banner-menu");
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "live-banner-menu";
    menu.className = "live-banner-menu";
    menu.hidden = true;
    document.body.append(menu);
    document.addEventListener("click", (press) => {
      if (press.target.closest("#live-banner-menu")) return;
      closeBannerGlobalMenu();
    });
    document.addEventListener("keydown", (press) => {
      if (press.key === "Escape") closeBannerGlobalMenu();
    });
  }
  bannerMenuToken += 1;
  menu.replaceChildren();
  const action = document.createElement("button");
  action.type = "button";
  action.textContent = "应用到全局";
  action.addEventListener("click", () => {
    closeBannerGlobalMenu();
    keepBannerGlobal(banner);
  });
  menu.append(action);
  menu.hidden = false;
  menu.classList.remove("is-leaving");
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(event.clientX, window.innerWidth - rect.width - 8));
  let top = event.clientY + 6;
  if (top + rect.height > window.innerHeight - 8) top = Math.max(8, event.clientY - rect.height - 6);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

let bannerMenuToken = 0;

function closeBannerGlobalMenu() {
  const menu = document.getElementById("live-banner-menu");
  if (!menu || menu.hidden) return;
  const token = bannerMenuToken + 1;
  bannerMenuToken = token;
  if (typeof motionReduced === "function" && motionReduced()) {
    menu.hidden = true;
    menu.classList.remove("is-leaving");
    return;
  }
  menu.classList.add("is-leaving");
  const hide = () => {
    if (token !== bannerMenuToken) return;
    menu.hidden = true;
    menu.classList.remove("is-leaving");
  };
  menu.addEventListener("animationend", hide, { once: true });
  window.setTimeout(hide, 280);
}

async function keepBannerGlobal(banner) {
  if (!banner || !banner.path) {
    if (typeof showToast === "function") showToast("这张横幅还不能用到全局。");
    return;
  }
  const saved = { path: banner.path, name: banner.name || "横幅", url: banner.url || "" };
  const remember = (item) => {
    try { localStorage.setItem("liulang-global-banner", JSON.stringify(item)); } catch { /* 主进程里已经记下 */ }
  };
  try {
    if (window.pianxi && window.pianxi.setGlobalBanner) {
      const fresh = await window.pianxi.setGlobalBanner(banner.path);
      remember(fresh && fresh.path ? fresh : saved);
    } else if (window.pianxi && window.pianxi.saveLive) {
      const fresh = await window.pianxi.saveLive("__global_banner__", saved);
      remember(fresh && fresh.path ? fresh : saved);
    } else {
      remember(saved);
    }
  } catch (error) {
    if (typeof toastError === "function") toastError(error, "没有应用到全局。");
    else if (typeof showToast === "function") showToast("没有应用到全局。");
    return;
  }
  if (typeof showToast === "function") showToast("这张横幅会用在一起直播的画面上。");
}

const pointsFromBrief = (brief) => {
  const lines = String(brief || "").split(/\n|\\n/).map((line) => line.trim().replace(/^[0-9]+[.、)\]]\s*/, "")).filter(Boolean);
  const items = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const at = line.search(/[：:]/);
    if (at <= 0) continue;
    const label = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (!label || !value) continue;
    const next = lines[i + 1] || "";
    const nextAt = next.search(/[：:]/);
    const nextLabel = nextAt > 0 ? next.slice(0, nextAt).trim() : "";
    const nextValue = nextAt > 0 ? next.slice(nextAt + 1).trim() : "";
    if ((label === "关注点" || label === "问题") && (nextLabel === "说明" || nextLabel === "答案" || nextLabel === "回复") && nextValue) {
      items.push({ q: value, a: nextValue });
      i += 1;
    } else if (label !== "说明" && label !== "答案" && label !== "回复") {
      items.push({ q: label, a: value });
    }
    if (items.length >= 8) break;
  }
  return items;
};

const cardItems = (product) => {
  if (!product) return [];
  const points = pointsFromBrief(product.brief);
  return points.length ? points : (product.intro || []);
};

const fillCard = (content) => {
  const card = document.getElementById("card");
  if (!content?.items?.length) {
    card.hidden = true;
    return;
  }
  card.hidden = card.dataset.off === "1";
  card.classList.add("is-points");
  card.querySelector(".title").textContent = content.title || "";
  const block = content.items.map((item) => `<div>
        <div class="pill">${esc(item.q)}</div>
        <div class="answer">${esc(item.a)}</div>
        <div class="rule"></div>
      </div>`).join("");
  const track = card.querySelector(".track");
  track.innerHTML = block + block;
  requestAnimationFrame(() => {
    const loop = track.scrollHeight / 2;
    track.style.animation = "none";
    void track.offsetWidth;
    if (loop > 1) track.style.animation = `care-rise ${loop / 36}s linear infinite`;
  });
};

const mountCard = (content) => {
  const card = document.getElementById("card");
  if (!cardReady) {
    cardReady = true;
    mountPanel(card, {
      label: "卡片",
      items: CARD_STYLES,
      onPick: (id) => {
        card.dataset.style = id;
        card.querySelectorAll(".swatch[data-pick]").forEach((button) => {
          button.classList.toggle("on", button.dataset.pick === id);
        });
        fillCard(liveProduct && { title: liveProduct.name || liveProduct.title, items: cardItems(liveProduct) });
        rememberLook("cardStyle", id);
      },
    });
    bindStretch(card);
  }
  if (liveProduct && liveProduct.cardStyle) card.dataset.style = liveProduct.cardStyle;
  card.querySelectorAll(".swatch[data-pick]").forEach((button) => {
    button.classList.toggle("on", button.dataset.pick === card.dataset.style);
  });
  fillCard(content);
};

const mountCue = (script) => {
  const blocks = script?.blocks?.length ? script.blocks : [];
  const cueName = script?.name || script?.title || "";
  document.querySelector("#cue .cue-title").textContent = cueName;
  const footName = document.querySelector("#cue .cue-foot-name");
  if (footName) {
    footName.textContent = cueName;
    footName.title = cueName;
  }
  const list = document.querySelector("#cue .cue-list");
  list.replaceChildren(...blocks.map((block, index) => window.buildCueSection(block, index)));
};

function openLiveDesk(product) {
  liveProduct = product;
  const slot = document.getElementById("clock-slot");
  if (!clockReady) {
    clockReady = true;
    mountClock();
  }
  if (product && product.clockStyle) slot.dataset.style = product.clockStyle;
  slot.querySelectorAll(".swatch[data-pick]").forEach((button) => {
    button.classList.toggle("on", button.dataset.pick === slot.dataset.style);
  });
  fitStage();
  mountFilm();
  mountBanners();
  mountCard(product ? { title: product.name || product.title, items: cardItems(product) } : null);
  mountCue(product ? { name: product.name, title: product.name || product.title, blocks: product.script || [] } : null);
  if (typeof window.paintPitchList === "function") window.paintPitchList(product);
  applyDesk(product);
  bindStageRestore();
  applyStageOff();
  paintStageGame();
}

function pauseLiveDesk() {
  dockStage();
  const video = document.getElementById("film");
  if (video) video.pause();
}

function livePictureOn() {
  const desk = document.getElementById("desk");
  if (desk && desk.classList.contains("is-game")) return "game";
  const docs = [document];
  if (stagePop && !stagePop.closed) {
    try { docs.push(stagePop.document); } catch { /* 弹出的窗口已经关了 */ }
  }
  const playing = docs.some((doc) => {
    const film = doc.getElementById("film");
    if (!film) return false;
    const still = doc.getElementById("film-still");
    if (still && !still.hidden) return false;
    if (!film.currentSrc && !film.getAttribute("src")) return false;
    return !film.paused && !film.ended;
  });
  return playing ? "video" : "";
}

const raiseStagePiece = (node) => {
  const piece = node && node.closest ? node.closest("#stage > *") : null;
  if (!piece || piece.id === "film") return;
  const pieces = [...document.querySelectorAll("#stage > *")].filter((item) => item.id !== "film");
  pieces.forEach((item) => { item.style.zIndex = ""; });
  const top = pieces.reduce((max, item) => {
    if (item === piece) return max;
    const level = Number.parseInt(getComputedStyle(item).zIndex, 10);
    return Number.isFinite(level) ? Math.max(max, level) : max;
  }, 0);
  piece.style.zIndex = String(top + 1);
  if (piece.id === "clock-slot") rememberClockPlace();
  rememberDesk();
};

const stage = document.getElementById("stage");
if (stage && stage.dataset.raise !== "1") {
  stage.dataset.raise = "1";
  stage.addEventListener("pointerdown", (event) => raiseStagePiece(event.target), true);
}

window.addEventListener("resize", fitStage);
const liveViewport = document.getElementById("live-viewport");
if (liveViewport && typeof ResizeObserver === "function") {
  new ResizeObserver(() => fitStage()).observe(liveViewport);
}
window.addEventListener("pagehide", () => {
  const pop = stagePop;
  stagePop = null;
  if (pop && !pop.closed) pop.close();
});
const stagePopButton = document.getElementById("live-stage-pop");
if (stagePopButton) stagePopButton.addEventListener("click", () => { popStage(); });

window.openLiveDesk = openLiveDesk;
window.enterStageGame = (on = true) => setStageGame(!!on);
window.pauseLiveDesk = pauseLiveDesk;
window.livePictureOn = livePictureOn;
window.fitLiveDesk = fitStage;
window.fitLiveFilm = fitFilm;
})();
