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
  const scale = box.height / DESK_H || 1;
  const band = Math.max(32, Math.round(64 * scale));
  drag.style.left = `${box.left}px`;
  drag.style.top = `${box.top}px`;
  drag.style.width = `${box.width}px`;
  drag.style.height = `${band}px`;
};

const fitStage = () => {
  const desk = document.getElementById("desk");
  const view = document.getElementById("live-viewport");
  if (!desk || !view) return;
  const scale = Math.min(view.clientWidth / DESK_W, view.clientHeight / DESK_H);
  desk.style.transform = `translate(-50%, -50%) scale(${Math.max(scale, 0)})`;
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

const dragLimit = (el) => {
  const stage = document.getElementById("stage").getBoundingClientRect();
  const box = contentRect(el);
  const limit = edgeOverflow(box, stage);
  if (el.dataset.anchor === "top") {
    const keep = 180 * (stage.width / STAGE_W || 1);
    const height = box.bottom - box.top;
    limit.top = Math.max(limit.top, height - keep);
  }
  return limit;
};

const keepInside = (el, limit, scale) => {
  const state = motionOf(el);
  const stage = document.getElementById("stage").getBoundingClientRect();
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
    if (event.button !== 0 || event.target.closest(".panel, .handle, .stretch")) return;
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
  hud.append(panel, handle);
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
  applyPlace(document.getElementById("clock-slot"), desk && desk.clock, false);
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

const mountFilm = () => {
  const video = document.getElementById("film");
  if (!filmReady) {
    filmReady = true;
    video.controls = false;
    video.draggable = false;
    let holding = false;
    const play = () => {
      if (!video.getAttribute("src") || !video.paused || holding) return;
      holding = true;
      video.play().catch(() => {}).finally(() => { holding = false; });
    };
    video.addEventListener("canplay", play);
    video.addEventListener("pause", play);
    video.addEventListener("ended", play);
    video.addEventListener("contextmenu", (event) => event.preventDefault());
    video._playLive = play;
  }
  const src = liveProduct && liveProduct.videoUrl || "";
  if ((video.dataset.src || "") === src) {
    if (src) video._playLive();
    return;
  }
  video.dataset.src = src;
  if (!src) {
    video.removeAttribute("src");
    try { video.load(); } catch {}
    return;
  }
  video.src = src;
  video._playLive();
};

const mountBanners = () => {
  const frame = document.querySelector(".banner-frame");
  const art = frame.querySelector(".banner-art");
  const host = document.getElementById("banner");
  const found = (liveProduct && liveProduct.bannerList || []).filter((item) => item.url);
  frame.querySelectorAll(".hud").forEach((node) => node.remove());
  if (!found.length) {
    host.hidden = true;
    art.removeAttribute("src");
    return;
  }
  host.hidden = false;
  const show = (item) => { art.src = item.url; };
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
  hud.appendChild(handle);
  frame.appendChild(hud);
  bindDrag(frame);
  bindResize(frame);
};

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
  card.hidden = false;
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
  document.querySelector("#cue .cue-title").textContent = script?.name || script?.title || "";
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
  applyDesk(product);
}

function pauseLiveDesk() {
  const video = document.getElementById("film");
  if (video) video.pause();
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
  rememberDesk();
};

const stage = document.getElementById("stage");
if (stage && stage.dataset.raise !== "1") {
  stage.dataset.raise = "1";
  stage.addEventListener("pointerdown", (event) => raiseStagePiece(event.target), true);
}

window.addEventListener("resize", fitStage);

window.openLiveDesk = openLiveDesk;
window.pauseLiveDesk = pauseLiveDesk;
window.fitLiveDesk = fitStage;
})();
