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

const fitStage = () => {
  const desk = document.getElementById("desk");
  const scale = Math.min(window.innerWidth / DESK_W, window.innerHeight / DESK_H);
  desk.style.transform = `translate(-50%, -50%) scale(${scale})`;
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
      limit: edgeOverflow(contentRect(el), document.getElementById("stage").getBoundingClientRect()),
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
    let lines = "";
    for (let i = 0; i < 12; i += 1) {
      const angle = ((i * 30 - 90) * Math.PI) / 180;
      const inner = i % 3 === 0 ? 34 : 40;
      const x1 = (50 + Math.cos(angle) * inner).toFixed(2);
      const y1 = (50 + Math.sin(angle) * inner).toFixed(2);
      const x2 = (50 + Math.cos(angle) * 46).toFixed(2);
      const y2 = (50 + Math.sin(angle) * 46).toFixed(2);
      lines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${i % 3 === 0 ? 2.4 : 1.2}" stroke-linecap="round"></line>`;
    }
    return `<svg viewBox="0 0 100 100">${lines}</svg>`;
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
    },
  });
};

const mountCard = (content) => {
  const card = document.getElementById("card");
  if (!content?.items?.length) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  card.classList.add("is-points");
  card.querySelector(".title").textContent = content.title || "";
  const block = content.items
    .map(
      (item) => `<div>
        <div class="pill">${item.q}</div>
        <div class="answer">${item.a}</div>
        <div class="rule"></div>
      </div>`,
    )
    .join("");
  const track = card.querySelector(".track");
  track.innerHTML = block + block;
  const tune = () => {
    requestAnimationFrame(() => {
      const loop = track.scrollHeight / 2;
      track.style.animation = "none";
      void track.offsetWidth;
      if (loop > 1) track.style.animation = `care-rise ${loop / 36}s linear infinite`;
    });
  };
  tune();
  if (card.dataset.ready === "1") return;
  card.dataset.ready = "1";
  mountPanel(card, {
    label: "卡片",
    items: CARD_STYLES,
    onPick: (id) => {
      card.dataset.style = id;
      card.querySelectorAll(".swatch[data-pick]").forEach((button) => {
        button.classList.toggle("on", button.dataset.pick === id);
      });
      tune();
    },
  });
  bindStretch(card);
};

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
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  });
};

const mountFilm = () => {
  const video = document.getElementById("film");
  video.controls = false;
  video.draggable = false;
  let holding = false;
  const play = () => {
    if (!video.paused || holding) return;
    holding = true;
    video.play().catch(() => {}).finally(() => {
      holding = false;
    });
  };
  video.addEventListener("canplay", play);
  video.addEventListener("pause", play);
  video.addEventListener("ended", play);
  video.addEventListener("contextmenu", (event) => event.preventDefault());
  play();
};

const mountBannerFrame = () => {
  const frame = document.querySelector(".banner-frame");
  bindDrag(frame);
  const hud = document.createElement("div");
  hud.className = "hud";
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "handle";
  handle.setAttribute("aria-label", "调整大小");
  hud.appendChild(handle);
  frame.appendChild(hud);
  bindResize(frame);
};

const esc = (value) =>
  String(value ?? "").replace(/[&<>]/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"}[ch]));

const mountCue = (script) => {
  const blocks = script?.blocks?.length
    ? script.blocks
    : (window.LIVE_CONTENT?.items || []).map((item) => ({k: item.q, t: item.a}));
  document.querySelector("#cue .cue-title").textContent = script?.title || window.LIVE_CONTENT?.title || "";
  document.querySelector("#cue .cue-list").innerHTML = blocks
    .map((block) => `<section><div class="cue-label">${esc(block.k)}</div><p>${esc(block.t)}</p></section>`)
    .join("");
};

const fileUrl = (file) => {
  const abs = String(file || "");
  if (!abs) return "";
  if (abs.startsWith("file:")) return abs;
  return encodeURI(`file://${abs}`);
};

let products = [];
let currentId = "";
let started = false;

const paintSwitch = () => {
  const host = document.getElementById("cue-switch");
  host.replaceChildren();
  const label = document.createElement("div");
  label.className = "cue-label";
  label.textContent = "切换产品";
  const row = document.createElement("div");
  row.className = "cue-switch-row";
  for (const product of products) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = product.name || "未命名";
    button.classList.toggle("on", product.id === currentId);
    button.addEventListener("click", () => applyProduct(product));
    row.appendChild(button);
  }
  host.append(label, row);
};

const applyFilm = (product) => {
  const video = document.getElementById("film");
  const next = fileUrl(product.video);
  if (video.dataset.file === next) return;
  video.dataset.file = next;
  video.src = next;
};

const applyBanner = (product) => {
  const banner = document.getElementById("banner");
  const art = document.querySelector(".banner-art");
  if (!product.banner) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  art.src = fileUrl(product.banner);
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

const applyProduct = (product) => {
  if (!product) return;
  currentId = product.id;
  const points = pointsFromBrief(product.brief);
  window.LIVE_CONTENT = {title: product.name || product.title || "", items: points.length ? points : (product.items || [])};
  window.LIVE_SCRIPT = product.script || {title: product.name || "", blocks: []};
  if (window.LIVE_SCRIPT && product.name) window.LIVE_SCRIPT = { ...window.LIVE_SCRIPT, title: product.name, name: product.name };
  applyFilm(product);
  applyBanner(product);
  mountCard(window.LIVE_CONTENT);
  mountCue(window.LIVE_SCRIPT);
  paintSwitch();
};

window.startLive = (payload) => {
  products = Array.isArray(payload?.products) ? payload.products : [];
  if (!started) {
    started = true;
    fitStage();
    window.addEventListener("resize", fitStage);
    mountClock();
    mountFilm();
    mountBannerFrame();
  }
  const current = products.find((item) => item.id === payload?.currentId) || products[0];
  if (!current) {
    document.getElementById("card").hidden = true;
    document.getElementById("banner").hidden = true;
    mountCue(null);
    paintSwitch();
    return;
  }
  applyProduct(current);
};
