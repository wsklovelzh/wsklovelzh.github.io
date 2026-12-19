/* Mondy的归言论 · PRTS 风格纯静态个人主页启动器
 * 职责：
 *   1. 启动大厅控制器（3D 球体、视差、主题皮肤、视图路由）与动态任务控制器；
 *   2. 通过静态适配层读取 ./data/site.json 与 ./data/mondy-content.json（只读离线镜像）；
 *   3. 渲染关于我与项目记录、学习笔记（含全文搜索/分类/标签筛选）、个人区域（日常/荣誉）与离线全文阅读器；
 *   4. 调用本地 KaTeX 自动渲染数学公式，并提供离线图片灯箱预览；
 *   5. 零后端、零 /api/* 网络请求、零外部 CDN 依赖。 */

import { createLobbyController } from "./console_lobby.js";
import { createMissionsController } from "./console_missions.js";
import { apiGet, apiPost } from "./static-adapter.js";

const THEME_KEY = "cmod_theme";
const DEFAULT_ROOT = "mondy-archive";
const MAX_AVATAR_BYTES = 20 * 1024 * 1024;
const SVG_NS = "http://www.w3.org/2000/svg";
const RETAINED_VIEWS = new Set(["lobby", "modules", "notes", "personal", "missions", "reader"]);

/* Lucide v0.468.0 图标形状（ISC License），随包离线可用。 */
const ICON_SHAPES = {
  "sun-moon": [["path", { d: "M12 8a2.83 2.83 0 0 0 4 4 4 4 0 1 1-4-4" }], ["path", { d: "M12 2v2" }], ["path", { d: "M12 20v2" }], ["path", { d: "m4.9 4.9 1.4 1.4" }], ["path", { d: "m17.7 17.7 1.4 1.4" }], ["path", { d: "M2 12h2" }], ["path", { d: "M20 12h2" }], ["path", { d: "m6.3 17.7-1.4 1.4" }], ["path", { d: "m19.1 4.9-1.4 1.4" }]],
  "volume-2": [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["path", { d: "M16 9a5 5 0 0 1 0 6" }], ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }]],
  "volume-x": [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["line", { x1: "22", x2: "16", y1: "9", y2: "15" }], ["line", { x1: "16", x2: "22", y1: "9", y2: "15" }]],
  "list-checks": [["path", { d: "m3 17 2 2 4-4" }], ["path", { d: "m3 7 2 2 4-4" }], ["path", { d: "M13 6h8" }], ["path", { d: "M13 12h8" }], ["path", { d: "M13 18h8" }]],
  "mail": [["rect", { width: "20", height: "16", x: "2", y: "4", rx: "2" }], ["path", { d: "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" }]],
  "user": [["path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }], ["circle", { cx: "12", cy: "7", r: "4" }]],
  "bookmark-check": [["path", { d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z" }], ["path", { d: "m9 10 2 2 4-4" }]],
  "image-plus": [["path", { d: "M16 5h6" }], ["path", { d: "M19 2v6" }], ["path", { d: "M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5" }], ["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }], ["circle", { cx: "9", cy: "9", r: "2" }]],
  "eye": [["path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }], ["circle", { cx: "12", cy: "12", r: "3" }]],
  "eye-off": [["path", { d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" }], ["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242" }], ["path", { d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" }], ["path", { d: "m2 2 20 20" }]],
  "refresh-cw": [["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }], ["path", { d: "M21 3v5h-5" }], ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }], ["path", { d: "M8 16H3v5" }]],
  "palette": [["circle", { cx: "13.5", cy: "6.5", r: ".5", fill: "currentColor" }], ["circle", { cx: "17.5", cy: "10.5", r: ".5", fill: "currentColor" }], ["circle", { cx: "8.5", cy: "7.5", r: ".5", fill: "currentColor" }], ["circle", { cx: "6.5", cy: "12.5", r: ".5", fill: "currentColor" }], ["path", { d: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" }]],
  "github": [["path", { d: "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" }], ["path", { d: "M9 18c-4.51 2-5-2-7-2" }]],
  "globe": [["circle", { cx: "12", cy: "12", r: "10" }], ["path", { d: "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" }], ["path", { d: "M2 12h20" }]],
  "cpu": [["rect", { width: "16", height: "16", x: "4", y: "4", rx: "2" }], ["rect", { width: "6", height: "6", x: "9", y: "9", rx: "1" }], ["path", { d: "M15 2v2" }], ["path", { d: "M15 20v2" }], ["path", { d: "M2 15h2" }], ["path", { d: "M2 9h2" }], ["path", { d: "M20 15h2" }], ["path", { d: "M20 9h2" }], ["path", { d: "M9 2v2" }], ["path", { d: "M9 20v2" }]],
  "activity": [["path", { d: "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" }]],
  "shield-check": [["path", { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }], ["path", { d: "m9 12 2 2 4-4" }]],
  "file-code-2": [["path", { d: "M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4" }], ["path", { d: "M14 2v4a2 2 0 0 0 2 2h4" }], ["path", { d: "m5 12-3 3 3 3" }], ["path", { d: "m9 18 3-3-3-3" }]],
  "layout-grid": [["rect", { width: "7", height: "7", x: "3", y: "3", rx: "1" }], ["rect", { width: "7", height: "7", x: "14", y: "3", rx: "1" }], ["rect", { width: "7", height: "7", x: "14", y: "14", rx: "1" }], ["rect", { width: "7", height: "7", x: "3", y: "14", rx: "1" }]],
  "stethoscope": [["path", { d: "M11 2v2" }], ["path", { d: "M5 2v2" }], ["path", { d: "M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" }], ["path", { d: "M8 15a6 6 0 0 0 12 0v-3" }], ["circle", { cx: "20", cy: "10", r: "2" }]],
  "monitor": [["rect", { width: "20", height: "14", x: "2", y: "3", rx: "2" }], ["line", { x1: "8", x2: "16", y1: "21", y2: "21" }], ["line", { x1: "12", x2: "12", y1: "17", y2: "21" }]],
  "book-open": [["path", { d: "M12 7v14" }], ["path", { d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" }]],
  "x": [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  "image": [["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2", ry: "2" }], ["circle", { cx: "9", cy: "9", r: "2" }], ["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }]],
  "calendar-check": [["path", { d: "M8 2v4" }], ["path", { d: "M16 2v4" }], ["rect", { width: "18", height: "18", x: "3", y: "4", rx: "2" }], ["path", { d: "M3 10h18" }], ["path", { d: "m9 16 2 2 4-4" }]],
  "folder-kanban": [["path", { d: "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" }], ["path", { d: "M8 10v4" }], ["path", { d: "M12 10v2" }], ["path", { d: "M16 10v6" }]],
  "shield-alert": [["path", { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }], ["path", { d: "M12 8v4" }], ["path", { d: "M12 16h.01" }]],
  "plus": [["path", { d: "M5 12h14" }], ["path", { d: "M12 5v14" }]],
  "upload": [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["polyline", { points: "17 8 12 3 7 8" }], ["line", { x1: "12", x2: "12", y1: "3", y2: "15" }]],
  "download": [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["polyline", { points: "7 10 12 15 17 10" }], ["line", { x1: "12", x2: "12", y1: "15", y2: "3" }]],
  "rotate-ccw": [["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }], ["path", { d: "M3 3v5h5" }]],
  "image-up": [["path", { d: "M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21" }], ["path", { d: "m14 19.5 3-3 3 3" }], ["path", { d: "M17 22v-5.5" }], ["circle", { cx: "9", cy: "9", r: "2" }]],
  "trash-2": [["path", { d: "M3 6h18" }], ["path", { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" }], ["path", { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }], ["line", { x1: "10", x2: "10", y1: "11", y2: "17" }], ["line", { x1: "14", x2: "14", y1: "11", y2: "17" }]],
  "arrow-left": [["path", { d: "m12 19-7-7 7-7" }], ["path", { d: "M19 12H5" }]],
  "arrow-right": [["path", { d: "M5 12h14" }], ["path", { d: "m12 5 7 7-7 7" }]]
};

const $ = (id) => document.getElementById(id);
const setText = (id, value) => {
  const node = $(id);
  if (node) node.textContent = String(value ?? "");
};
const escapeHTML = (value) => String(value ?? "").replace(/[&<>'"]/g,
  (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));

/* ---------- 零依赖 Lucide 图标渲染 ---------- */
function renderIcon(node) {
  if (!node || typeof node.getAttribute !== "function") return;
  const name = node.getAttribute("data-lucide");
  const shapes = name ? ICON_SHAPES[name] : null;
  if (!shapes) {
    node.setAttribute("aria-hidden", "true");
    return;
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const className = node.getAttribute("class");
  if (className) svg.setAttribute("class", className);
  svg.classList.add("lucide", `lucide-${name}`);
  for (const [tag, attrs] of shapes) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) child.setAttribute(key, String(value));
    svg.append(child);
  }
  if (typeof node.replaceWith === "function") node.replaceWith(svg);
}

function refreshIcons() {
  for (const node of document.querySelectorAll("[data-lucide]")) renderIcon(node);
}

/* ---------- 主题 ---------- */
function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  try { globalThis.localStorage?.setItem(THEME_KEY, next); } catch { /* 隐私模式仅本次会话生效 */ }
  const button = $("themeButton");
  if (button) {
    button.title = next === "dark" ? "切换浅色主题" : "切换暗色主题";
    button.setAttribute("aria-pressed", String(next === "dark"));
  }
}

function toggleThemeFromHeader() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const nextSkin = next === "dark" ? "prts-dark" : "rhodes-light";
  const lobbyEl = $("viewLobby");
  if (lobbyEl) lobbyEl.dataset.lobbySkin = nextSkin;
  document.documentElement.dataset.skin = nextSkin;
  try { globalThis.localStorage?.setItem("cmod_lobby_skin", nextSkin); } catch { /* ignore */ }
  for (const btn of document.querySelectorAll("[data-skin]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.skin === nextSkin));
  }
  applyTheme(next);
}

/* ---------- 轻量提示 ---------- */
function toast(message, kind = "info", timeout = 4800) {
  const host = $("toastRegion");
  if (!host) return;
  const element = document.createElement("div");
  element.className = `toast ${kind}`;
  element.setAttribute("role", kind === "error" ? "alert" : "status");
  element.textContent = String(message ?? "");
  host.append(element);
  if (typeof globalThis.setTimeout === "function") {
    globalThis.setTimeout(() => element.remove(), Math.max(1200, Number(timeout) || 4800));
  }
}

function bubble(message) {
  const node = $("lobbyBubble");
  if (node) node.textContent = String(message ?? "");
}

/* ---------- 状态 ---------- */
const state = {
  root: DEFAULT_ROOT,
  project: null,
  mondy: null,
  articleMap: new Map(),
  activeArticleId: null,
  readerReturnView: "modules",
  notesFilter: { kind: "全部", tag: "", query: "" },
  personalGroup: "全部",
  lightboxItems: [],
  lightboxIndex: 0,
  selectedModuleId: null,
  paramDrafts: {},
  dirtyParams: new Set(),
  orderItems: [],
  orderDirty: false,
  cards: new Map(),
  loadGeneration: 0,
  imageURL: null
};

/* ---------- 立绘导入与缩放 ---------- */
function updateCharacterZoom() {
  const range = $("lobbyZoomRange");
  const level = Math.min(200, Math.max(50, Math.round(Number(range?.value) || 100)));
  const image = $("lobbyImage");
  if (image) image.style.transform = `scale(${level / 100})`;
  const output = $("lobbyZoomValue");
  if (output) output.textContent = `${level}%`;
}

function setImageFile(file) {
  if (!file) return;
  const name = String(file.name || "");
  const type = String(file.type || "").toLowerCase();
  const allowed = type ? ["image/png", "image/webp"].includes(type) : /\.(png|webp)$/i.test(name);
  if (!allowed) {
    toast("立绘仅支持 PNG / WebP 图片", "error", 5200);
    return;
  }
  if (Number(file.size) > MAX_AVATAR_BYTES) {
    toast("立绘超过 20 MiB，请压缩后重试", "error", 5200);
    return;
  }
  const image = $("lobbyImage");
  if (!image || typeof URL?.createObjectURL !== "function") {
    toast("当前环境不支持本地立绘预览", "error", 4800);
    return;
  }
  const url = URL.createObjectURL(file);
  const previous = state.imageURL;
  image.onload = () => {
    if (previous && previous !== url) {
      try { URL.revokeObjectURL(previous); } catch { /* 已释放 */ }
    }
    state.imageURL = url;
    image.hidden = false;
    const empty = $("lobbyEmpty");
    if (empty) empty.hidden = true;
    updateCharacterZoom();
    bubble(`已载入本地立绘：${name || "未命名图片"}`);
  };
  image.onerror = () => {
    try { URL.revokeObjectURL(url); } catch { /* 同上 */ }
    toast("立绘图片解码失败，请换一张 PNG / WebP", "error", 4800);
  };
  image.src = url;
}

/* ---------- 离线 KaTeX 渲染 ---------- */
function renderOfflineMath(container) {
  if (!container) return;
  const run = () => {
    if (typeof globalThis.renderMathInElement !== "function") return false;
    try {
      globalThis.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
        throwOnError: false
      });
      return true;
    } catch {
      return false;
    }
  };
  if (!run()) {
    globalThis.addEventListener?.("load", () => run(), { once: true });
  }
}

/* ---------- 离线图片灯箱 ---------- */
function updateLightboxView() {
  const item = state.lightboxItems[state.lightboxIndex];
  if (!item) return;
  const img = $("lightboxImg");
  if (img) {
    img.src = item.src;
    img.alt = item.alt || "离线图片预览";
  }
  setText("lightboxCaption", item.alt || "图片预览");
  setText("lightboxCounter", `IMAGE // ${state.lightboxIndex + 1} OF ${state.lightboxItems.length}`);
  const multiple = state.lightboxItems.length > 1;
  const prev = $("lightboxPrevBtn");
  const next = $("lightboxNextBtn");
  if (prev) prev.hidden = !multiple;
  if (next) next.hidden = !multiple;
}

function openLightbox(items, startIndex = 0) {
  if (!Array.isArray(items) || !items.length) return;
  state.lightboxItems = items;
  state.lightboxIndex = Math.max(0, Math.min(items.length - 1, startIndex));
  updateLightboxView();
  const modal = $("imageLightboxModal");
  if (modal) modal.hidden = false;
  $("closeLightboxBtn")?.focus?.();
}

function closeLightbox() {
  const modal = $("imageLightboxModal");
  if (modal) modal.hidden = true;
}

function stepLightbox(delta) {
  if (state.lightboxItems.length <= 1) return;
  const count = state.lightboxItems.length;
  state.lightboxIndex = (state.lightboxIndex + delta + count) % count;
  updateLightboxView();
}

/* ---------- 安全链接与个人资料渲染 ---------- */
function safeHref(value, fallback = "") {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (/^(https?:|mailto:)/i.test(raw) || raw.startsWith("./") || raw.startsWith("#")) return raw;
  return fallback;
}

function renderSocialLinks(host, socials, className = "ak-button ak-button--outline") {
  if (!host) return;
  host.replaceChildren();
  const list = Array.isArray(socials) ? socials.filter((item) => item && typeof item === "object") : [];
  for (const social of list) {
    const link = document.createElement("a");
    link.className = className;
    const href = safeHref(social.url, "");
    link.href = href || "#";
    if (!href) link.setAttribute("aria-disabled", "true");
    if (/^https?:/i.test(href)) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    link.textContent = [social.label, social.handle].filter(Boolean).join(" · ") || "链接";
    link.title = String(social.label || "外部链接");
    host.append(link);
  }
}

function applySocialAnchor(anchor, social) {
  if (!anchor) return;
  if (!social || typeof social !== "object") {
    anchor.hidden = true;
    return;
  }
  const href = safeHref(social.url, "");
  if (!href) {
    anchor.hidden = true;
    return;
  }
  anchor.hidden = false;
  anchor.href = href;
  const label = String(social.label || "链接");
  anchor.title = social.handle ? `${label} · ${social.handle}` : label;
  const strong = anchor.querySelector("strong");
  if (strong) strong.textContent = label;
  if (/^https?:/i.test(href)) {
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  } else {
    anchor.removeAttribute("target");
    anchor.removeAttribute("rel");
  }
}

function renderSectionOverviewCards(sections) {
  const host = $("aboutSectionCards");
  if (!host) return;
  host.replaceChildren();
  const list = Array.isArray(sections) ? sections : [];
  for (const item of list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mondy-mini-section-card";
    btn.dataset.navView = String(item.view || "modules");
    btn.innerHTML = `
      <span class="mondy-mini-section-head">
        <strong>${escapeHTML(item.title)}</strong>
        <span class="numeric">${escapeHTML(item.count)} 篇</span>
      </span>
      <small>${escapeHTML(item.summary)}</small>
    `;
    host.append(btn);
  }
}

function renderWorks(works) {
  const host = $("workGrid");
  if (!host) return;
  host.replaceChildren();
  const list = Array.isArray(works) ? works.filter((work) => work && typeof work === "object") : [];
  for (const work of list) {
    const card = document.createElement("article");
    card.className = "tool-card starter-work-card";
    card.setAttribute("role", "listitem");

    const meta = document.createElement("span");
    meta.className = "eyebrow numeric";
    meta.textContent = [work.category, work.year].filter(Boolean).join(" // ") || "PROJECT";
    card.append(meta);

    const title = document.createElement("h3");
    title.className = "tool-subtitle starter-work-title";
    title.textContent = String(work.name || work.title || "未命名项目");
    card.append(title);

    const summary = document.createElement("p");
    summary.className = "starter-work-summary";
    summary.textContent = String(work.summary || "");
    card.append(summary);

    const tags = Array.isArray(work.tags) ? work.tags : [];
    if (tags.length) {
      const tagRow = document.createElement("div");
      tagRow.className = "starter-tag-row";
      for (const tag of tags) {
        const item = document.createElement("span");
        item.className = "ak-tag ak-tag--neutral";
        item.textContent = `# ${tag}`;
        tagRow.append(item);
      }
      card.append(tagRow);
    }

    const actions = document.createElement("div");
    actions.className = "mondy-card-actions";
    if (work.articleId) {
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.className = "ak-button ak-button--action";
      readBtn.dataset.openArticle = String(work.articleId);
      readBtn.textContent = "离线阅读全文";
      readBtn.setAttribute("aria-label", `离线阅读：${title.textContent}`);
      actions.append(readBtn);
    }
    const href = safeHref(work.link, "");
    if (href && href.includes("/Mondy-/")) {
      const link = document.createElement("a");
      link.className = "ak-button ak-button--outline";
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "原站只读";
      link.setAttribute("aria-label", `查看原站只读文章：${title.textContent}`);
      actions.append(link);
    }
    card.append(actions);
    host.append(card);
  }
}

function renderProfile(profile) {
  const personal = profile?.profile && typeof profile.profile === "object" ? profile.profile : {};
  setText("aboutName", personal.siteTitle || personal.name || "Mondy的归言论");
  setText("aboutRole", personal.title || "研 0 · 机器人 · 嵌入式");
  setText("profileCardName", personal.siteTitle || personal.name || "Mondy的归言论");
  setText("profileCardRole", personal.title || "研 0 · 机器人 · 嵌入式");
  setText("profileCardLocation", personal.location || "中国海洋大学");
  setText("profileCardBio", personal.tagline || personal.bio || "");

  const bioBody = $("aboutBioBody");
  if (bioBody) {
    const paragraphs = Array.isArray(personal.bioParagraphs) && personal.bioParagraphs.length
      ? personal.bioParagraphs
      : [personal.bio || ""];
    bioBody.replaceChildren();
    for (const text of paragraphs) {
      const p = document.createElement("p");
      p.className = "starter-about-bio";
      p.textContent = String(text);
      bioBody.append(p);
    }
  }

  const now = $("aboutNow");
  if (now) now.textContent = Array.isArray(personal.now) ? personal.now.join("\n") : String(personal.now || "");

  const skills = $("aboutSkills");
  if (skills) {
    skills.replaceChildren();
    for (const skill of Array.isArray(personal.skills) ? personal.skills : []) {
      const tag = document.createElement("span");
      tag.className = "ak-tag ak-tag--neutral";
      tag.textContent = String(skill);
      skills.append(tag);
    }
  }

  renderSectionOverviewCards(personal.sections);
  renderSocialLinks($("aboutSocials"), personal.socials);
  renderSocialLinks($("contactSocialList"), personal.socials);

  const socials = Array.isArray(personal.socials) ? personal.socials : [];
  applySocialAnchor($("lobbySocialPrimary"), socials[0]);
  applySocialAnchor($("lobbySocialSecondary"), socials[1]);
  renderWorks(personal.works);
}

function applyPersonalCopy(profile) {
  const personal = profile?.profile && typeof profile.profile === "object" ? profile.profile : {};
  const totalPosts = state.mondy?.articles?.length || profile?.modules?.length || 13;
  const latest = personal.latest && typeof personal.latest === "object" ? personal.latest : {};
  const socials = Array.isArray(personal.socials) ? personal.socials : [];

  setText("lobbyProjectName", personal.siteTitle || personal.name || "Mondy的归言论");
  setText("lobbyProjectRoot", personal.title ? `${personal.title} // MONDY` : "MONDY // ARCHIVE");
  setText("topbarProjectLabel", String(personal.siteTitle || personal.name || "MONDY").toUpperCase());
  setText("lobbyRingCount", String(totalPosts));
  setText("lobbySanCurrent", String(totalPosts));
  setText("lobbySanTotal", `/${totalPosts} 篇`);
  setText("lobbyModuleRatio", `${totalPosts}/${totalPosts}`);
  setText("lobbyDiagCount", "3 SECT");
  setText("lobbyGenSha", "MONDY");
  setText("lobbyOpCurrent", "当前: 研 0 · 毕业设计");
  setText("lobbyCardCodeMeta", "麦克纳姆轮底盘 · STM32 + ROS 2");
  setText("lobbyCardVofaMeta", "5 PROJECTS // ROS 2 & SLAM");
  setText("lobbyCardModulesMeta", "5 NOTES // KINEMATICS & MATH");
  setText("lobbyCardUartIrqMeta", "4 RECORDS // DAILY & HONORS");
  setText("lobbyCardAuditMeta", "BEIJING · QINGDAO · AWARDS");
  setText("lobbySyncPill", personal.status || "READ-ONLY MIRROR // 13 POSTS");
  setText("lobbyPresetBanner", latest.title || personal.tagline || "Mondy的归言论");
  setText("lobbyKnownGoodBadge", latest.hint || "点击站内离线阅读全文");
  setText("lobbyBubble", personal.tagline || "把走过的路，写成自己的故事。");
  setText("lobbySocialPrimaryLabel", socials[0]?.label || "GitHub");
  setText("lobbySocialSecondaryLabel", socials[1]?.label || "原站只读");

  const latestBtn = $("lobbyLatestLink");
  if (latestBtn && latest.articleId) {
    latestBtn.dataset.openArticle = String(latest.articleId);
    latestBtn.title = `离线阅读：${latest.title || "最新文章"}`;
  }
}

/* ---------- 学习笔记视图（筛选 + 全文离线搜索） ---------- */
function populateNotesTagSelect() {
  const select = $("notesTagSelect");
  if (!select || !state.mondy) return;
  const tags = new Set();
  for (const art of state.mondy.articles) {
    if (art.section === "notes") {
      for (const tag of art.tags || []) tags.add(tag);
    }
  }
  const sorted = [...tags].sort((a, b) => a.localeCompare(b, "zh-CN"));
  select.replaceChildren();
  const allOpt = document.createElement("option");
  allOpt.value = "";
  allOpt.textContent = "所有主题";
  select.append(allOpt);
  for (const tag of sorted) {
    const opt = document.createElement("option");
    opt.value = tag;
    opt.textContent = tag;
    select.append(opt);
  }
}

function renderNotesView() {
  const host = $("notesList");
  if (!host || !state.mondy) return;
  const notes = state.mondy.articles.filter((item) => item.section === "notes");
  const { kind, tag, query } = state.notesFilter;
  const q = query.trim().toLowerCase();

  const filtered = notes.filter((item) => {
    if (kind !== "全部" && item.kind !== kind) return false;
    if (tag && !(item.tags || []).includes(tag)) return false;
    if (q) {
      const hay = `${item.title} ${item.summary} ${(item.tags || []).join(" ")} ${item.plainText || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  setText("notesResultCount", `共 ${filtered.length} / ${notes.length} 篇记录`);
  const resetBtn = $("notesResetFilters");
  if (resetBtn) resetBtn.hidden = (kind === "全部" && !tag && !q);

  for (const btn of document.querySelectorAll("[data-note-kind]")) {
    const active = btn.dataset.noteKind === kind;
    btn.setAttribute("aria-pressed", String(active));
    btn.classList.toggle("ak-button--action", active);
    btn.classList.toggle("ak-button--outline", !active);
  }

  host.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "tool-card mondy-empty-card";
    empty.innerHTML = `<span class="eyebrow">NO MATCH</span><p class="starter-note">没有找到符合筛选条件的学习笔记，可点击「清除筛选」查看全部 5 篇记录。</p>`;
    host.append(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "tool-card mondy-note-card";
    card.setAttribute("role", "listitem");

    const topMeta = document.createElement("div");
    topMeta.className = "mondy-note-meta";
    topMeta.innerHTML = `
      <span class="ak-tag ak-tag--info">${escapeHTML(item.kind)}</span>
      <time class="numeric mondy-date" datetime="${escapeHTML(item.date)}">${escapeHTML(item.dateLabel || item.date)}</time>
      ${item.hasMath ? '<span class="ak-tag ak-tag--neutral numeric">KaTeX</span>' : ""}
      ${item.isExample ? '<span class="ak-tag ak-tag--warn">示例文章</span>' : ""}
    `;
    card.append(topMeta);

    const h3 = document.createElement("h3");
    h3.className = "tool-subtitle starter-work-title";
    const titleBtn = document.createElement("button");
    titleBtn.type = "button";
    titleBtn.className = "mondy-title-link";
    titleBtn.dataset.openArticle = item.id;
    titleBtn.textContent = item.title;
    h3.append(titleBtn);
    card.append(h3);

    const summary = document.createElement("p");
    summary.className = "starter-work-summary";
    summary.textContent = item.summary;
    card.append(summary);

    const bottom = document.createElement("div");
    bottom.className = "mondy-note-footer";

    const tagRow = document.createElement("div");
    tagRow.className = "starter-tag-row";
    for (const t of item.tags || []) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ak-tag ak-tag--neutral mondy-tag-btn";
      chip.textContent = `# ${t}`;
      chip.title = `筛选主题：${t}`;
      chip.addEventListener("click", () => {
        state.notesFilter.tag = t;
        const select = $("notesTagSelect");
        if (select) select.value = t;
        renderNotesView();
      });
      tagRow.append(chip);
    }
    bottom.append(tagRow);

    const actions = document.createElement("div");
    actions.className = "mondy-card-actions";
    const readBtn = document.createElement("button");
    readBtn.type = "button";
    readBtn.className = "ak-button ak-button--action";
    readBtn.dataset.openArticle = item.id;
    readBtn.textContent = "离线阅读全文";
    actions.append(readBtn);

    const ext = document.createElement("a");
    ext.className = "ak-button ak-button--outline";
    ext.href = safeHref(item.sourceUrl, "#");
    ext.target = "_blank";
    ext.rel = "noopener noreferrer";
    ext.textContent = "原站只读";
    actions.append(ext);

    bottom.append(actions);
    card.append(bottom);
    host.append(card);
  }
}

/* ---------- 个人区域视图（日常 + 荣誉图卡） ---------- */
function renderPersonalView() {
  const host = $("personalGroupsHost");
  if (!host || !state.mondy) return;
  const activeGroup = state.personalGroup;

  for (const btn of document.querySelectorAll("[data-personal-group]")) {
    const isCurrent = btn.dataset.personalGroup === activeGroup;
    btn.setAttribute("aria-pressed", String(isCurrent));
    btn.classList.toggle("ak-button--action", isCurrent);
    btn.classList.toggle("ak-button--outline", !isCurrent);
  }

  const allPersonal = state.mondy.articles.filter((item) => item.section === "personal");
  const groups = [
    { key: "日常", label: "日常 // DAILY MOMENTS", note: "出过的门、想留住的光景，用照片和文字留个记号。" },
    { key: "荣誉", label: "荣誉 // HONORS & ADMISSION", note: "证书、录取这类需要单独摆出来看的东西。" }
  ].filter((g) => activeGroup === "全部" || g.key === activeGroup);

  host.replaceChildren();
  for (const group of groups) {
    const items = allPersonal.filter((item) => item.group === group.key);
    if (!items.length) continue;

    const section = document.createElement("section");
    section.className = "mondy-personal-section";
    section.innerHTML = `
      <div class="mondy-section-bar">
        <h3 class="tool-subtitle starter-works-heading">${escapeHTML(group.key)}（${items.length} 篇）</h3>
        <span class="eyebrow">${escapeHTML(group.label)}</span>
      </div>
      <p class="starter-note">${escapeHTML(group.note)}</p>
    `;

    const grid = document.createElement("div");
    grid.className = "mondy-personal-grid";
    for (const item of items) {
      const card = document.createElement("article");
      card.className = "tool-card mondy-photo-card";
      card.innerHTML = `
        <button type="button" class="mondy-photo-card-hit" data-open-article="${escapeHTML(item.id)}" aria-label="离线阅读：${escapeHTML(item.title)}">
          <div class="mondy-photo-thumb-wrap">
            <img src="${escapeHTML(item.thumb)}" alt="${escapeHTML(item.title)}" loading="lazy">
            <span class="mondy-photo-badge numeric">${escapeHTML(item.eyebrow)}</span>
          </div>
          <div class="mondy-photo-card-body">
            <h4 class="starter-work-title">${escapeHTML(item.title)}</h4>
            <p class="starter-work-summary">${escapeHTML(item.summary)}</p>
            <span class="mondy-read-more">离线阅读全文与高清相册 →</span>
          </div>
        </button>
      `;
      grid.append(card);
    }
    section.append(grid);
    host.append(section);
  }
}

/* ---------- 离线全文阅读器 ---------- */
const SECTION_LABELS = Object.freeze({
  notes: { view: "notes", backLabel: "返回学习笔记", label: "STUDY NOTES" },
  projects: { view: "modules", backLabel: "返回项目记录", label: "PROJECT LOGS" },
  personal: { view: "personal", backLabel: "返回个人区域", label: "PERSONAL & HONORS" }
});

function wireProseLightbox(prose) {
  if (!prose) return;
  const imgs = [...prose.querySelectorAll("img")];
  if (!imgs.length) return;
  const items = imgs.map((img) => ({
    src: img.getAttribute("src") || "",
    alt: img.getAttribute("alt") || ""
  }));
  imgs.forEach((img, index) => {
    img.classList.add("mondy-zoomable-img");
    const parentLink = img.closest("a");
    if (parentLink && /^\.\/assets\/mondy\//.test(parentLink.getAttribute("href") || "")) {
      parentLink.addEventListener("click", (event) => {
        event.preventDefault();
        openLightbox(items, index);
      });
    } else {
      img.addEventListener("click", () => openLightbox(items, index));
    }
  });
}

function openArticle(articleId, options = {}) {
  const article = state.articleMap.get(articleId);
  if (!article) {
    toast(`未找到离线文章：${articleId}`, "warn", 4200);
    return false;
  }
  const { pushHistory = true } = options;
  const secMeta = SECTION_LABELS[article.section] || SECTION_LABELS.notes;
  state.activeArticleId = article.id;
  state.readerReturnView = secMeta.view;

  setText("readerBackLabel", secMeta.backLabel);
  setText("readerEyebrow", `${secMeta.label} // ${article.eyebrow}`);
  setText("readerTitle", article.title);
  setText("readerSummary", article.summary);
  setText("readerOfflineBadge", article.hasMath ? "OFFLINE · KaTeX" : "OFFLINE READ-ONLY");

  const srcLink = $("readerSourceLink");
  if (srcLink) {
    const isMirrorSource = String(article.sourceUrl || "").includes("/Mondy-/");
    srcLink.hidden = !isMirrorSource;
    if (isMirrorSource) srcLink.href = safeHref(article.sourceUrl, "https://wsklovelzh.github.io/Mondy-/index.html");
  }

  const tagsHost = $("readerTags");
  if (tagsHost) {
    tagsHost.replaceChildren();
    if (article.isExample) {
      const ex = document.createElement("span");
      ex.className = "ak-tag ak-tag--warn";
      ex.textContent = "示例文章";
      tagsHost.append(ex);
    }
    for (const tag of article.tags || []) {
      const chip = document.createElement("span");
      chip.className = "ak-tag ak-tag--neutral";
      chip.textContent = `# ${tag}`;
      tagsHost.append(chip);
    }
  }

  const prose = $("readerProse");
  if (prose) {
    prose.innerHTML = article.bodyHtml;
    renderOfflineMath(prose);
    wireProseLightbox(prose);
  }

  // Prev / Next within the same section
  const siblings = (state.mondy?.articles || []).filter((item) => item.section === article.section);
  const idx = siblings.findIndex((item) => item.id === article.id);
  const prevArt = idx > 0 ? siblings[idx - 1] : null;
  const nextArt = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  const prevBtn = $("readerPrevBtn");
  if (prevBtn) {
    prevBtn.hidden = !prevArt;
    if (prevArt) {
      prevBtn.dataset.openArticle = prevArt.id;
      setText("readerPrevLabel", `上一篇：${prevArt.title}`);
    }
  }
  const nextBtn = $("readerNextBtn");
  if (nextBtn) {
    nextBtn.hidden = !nextArt;
    if (nextArt) {
      nextBtn.dataset.openArticle = nextArt.id;
      setText("readerNextLabel", `下一篇：${nextArt.title}`);
    }
  }

  const targetHash = `#reader/${article.id}`;
  if (globalThis.location?.hash !== targetHash && typeof globalThis.history?.replaceState === "function") {
    try { globalThis.history.replaceState(null, "", targetHash); } catch { /* ignore */ }
  }

  lobby?.navigateTo?.("reader", { pushHistory });
  const readerPanel = document.querySelector('[data-view-panel="reader"]');
  if (readerPanel) readerPanel.scrollTop = 0;
  updatePageTitle("reader");
  refreshIcons();
  return true;
}

function renderAboutBlog(aboutHtml) {
  const html = String(aboutHtml || "").trim();
  if (!html) return;
  const inlineHost = $("inlineAboutBlog");
  if (inlineHost) inlineHost.innerHTML = html;
  const drawerHost = $("drawerAboutBlog");
  if (drawerHost) drawerHost.innerHTML = html;
}

/* ---------- 数据加载与初始化 ---------- */
let lobby = null;
let missions = null;

function parseReaderHash() {
  const hash = String(globalThis.location?.hash || "");
  if (!hash.startsWith("#reader/")) return "";
  return decodeURIComponent(hash.slice("#reader/".length)).replace(/^\/+/, "");
}

async function loadProject(root = "") {
  const generation = state.loadGeneration + 1;
  state.loadGeneration = generation;
  const requestedRoot = String(root || state.root || DEFAULT_ROOT).trim();
  try {
    const [profile, mondy] = await Promise.all([
      apiGet("/api/project"),
      apiGet("/api/mondy")
    ]);
    if (state.loadGeneration !== generation) return;
    state.project = profile;
    state.mondy = mondy;
    state.root = String(profile?.root || requestedRoot || DEFAULT_ROOT);
    state.articleMap.clear();
    for (const article of Array.isArray(mondy?.articles) ? mondy.articles : []) {
      state.articleMap.set(article.id, article);
    }

    renderProfile(profile);
    renderAboutBlog(mondy?.aboutHtml);
    populateNotesTagSelect();
    renderNotesView();
    renderPersonalView();
    lobby?.syncProject?.(profile);
    applyPersonalCopy(profile);
    refreshIcons();

    const hashArticleId = parseReaderHash();
    if (hashArticleId && state.articleMap.has(hashArticleId)) {
      openArticle(hashArticleId, { pushHistory: false });
    } else {
      updatePageTitle(lobby?.getCurrentView?.() || "lobby");
    }
  } catch (error) {
    if (state.loadGeneration !== generation) return;
    toast(`离线数据加载失败：${error?.message || error}。请通过本地静态服务器打开本页面。`, "error", 7000);
  }
}

function updatePageTitle(viewName) {
  const siteTitle = state.project?.profile?.siteTitle || "Mondy的归言论";
  if (viewName === "reader" && state.activeArticleId) {
    const art = state.articleMap.get(state.activeArticleId);
    if (art) {
      document.title = `${art.title} · ${siteTitle}`;
      return;
    }
  }
  const labels = {
    lobby: "PRTS 个人主页",
    modules: "关于我与项目记录",
    notes: "学习笔记",
    personal: "个人区域",
    missions: "动态与任务",
    reader: "离线全文阅读"
  };
  document.title = `${siteTitle} // ${labels[viewName] || labels.lobby}`;
}

/* ---------- 启动 ---------- */
function readStoredTheme() {
  try { return globalThis.localStorage?.getItem(THEME_KEY) || "light"; } catch { return "light"; }
}

applyTheme(readStoredTheme());

const ctx = {
  $,
  escapeHTML,
  apiGet,
  apiPost,
  toast,
  bubble,
  refreshIcons,
  getState: () => state,
  applyProjectPayload: (payload) => {
    if (payload && typeof payload === "object") state.project = payload;
  },
  applyTheme,
  loadProject,
  syncAll: () => toast("本站为纯静态只读离线镜像，无需后端同步", "info", 4200),
  setImageFile,
  updateCharacterZoom,
  onViewChange: (viewName) => {
    updatePageTitle(viewName);
    if (viewName === "missions") missions?.render?.();
  }
};

missions = createMissionsController(ctx);
lobby = createLobbyController(ctx);
refreshIcons();

if (!RETAINED_VIEWS.has(lobby.getCurrentView())) lobby.navigateTo("lobby", { pushHistory: false });
globalThis.addEventListener?.("hashchange", () => {
  const hashArticleId = parseReaderHash();
  if (hashArticleId && state.articleMap.has(hashArticleId)) {
    openArticle(hashArticleId, { pushHistory: false });
    return;
  }
  if (!RETAINED_VIEWS.has(lobby.getCurrentView())) lobby.navigateTo("lobby", { pushHistory: false });
});

/* ---------- 交互绑定 ---------- */
const characterInput = $("characterFile");
characterInput?.addEventListener("change", () => {
  const file = characterInput.files?.[0];
  if (file) setImageFile(file);
  try { characterInput.value = ""; } catch { /* 允许重复选择 */ }
});

// 打开「关于博客」抽屉的快捷按钮
$("lobbyBtnAboutTile")?.addEventListener("click", () => $("lobbyBtnAlerts")?.click());
$("openAboutBlogBtn")?.addEventListener("click", () => $("lobbyBtnAlerts")?.click());

// 阅读器返回来源栏目
$("readerBackBtn")?.addEventListener("click", () => {
  lobby.navigateTo(state.readerReturnView || "modules", { pushHistory: true });
});

// 统一委托交互（主题切换 / 离线文章打开 / 笔记与个人区域筛选）
document.addEventListener("click", (event) => {
  const targetEl = event.target instanceof Element ? event.target : event.target?.parentElement;
  if (targetEl?.closest?.("#themeButton")) {
    event.preventDefault();
    toggleThemeFromHeader();
    return;
  }
  const openBtn = targetEl?.closest?.("[data-open-article]");
  if (openBtn) {
    event.preventDefault();
    const id = openBtn.dataset.openArticle;
    if (id) openArticle(id, { pushHistory: true });
    return;
  }
  const kindBtn = targetEl?.closest?.("[data-note-kind]");
  if (kindBtn) {
    state.notesFilter.kind = kindBtn.dataset.noteKind || "全部";
    renderNotesView();
    return;
  }
  const groupBtn = targetEl?.closest?.("[data-personal-group]");
  if (groupBtn) {
    state.personalGroup = groupBtn.dataset.personalGroup || "全部";
    renderPersonalView();
  }
});

$("notesSearchInput")?.addEventListener("input", (event) => {
  state.notesFilter.query = String(event.target?.value || "");
  renderNotesView();
});

$("notesTagSelect")?.addEventListener("change", (event) => {
  state.notesFilter.tag = String(event.target?.value || "");
  renderNotesView();
});

$("notesResetFilters")?.addEventListener("click", () => {
  state.notesFilter = { kind: "全部", tag: "", query: "" };
  const input = $("notesSearchInput");
  if (input) input.value = "";
  const select = $("notesTagSelect");
  if (select) select.value = "";
  renderNotesView();
});

// 图片灯箱控制
$("closeLightboxBtn")?.addEventListener("click", closeLightbox);
$("lightboxPrevBtn")?.addEventListener("click", () => stepLightbox(-1));
$("lightboxNextBtn")?.addEventListener("click", () => stepLightbox(1));
$("imageLightboxModal")?.addEventListener("click", (event) => {
  if (event.target === $("imageLightboxModal")) closeLightbox();
});
globalThis.addEventListener?.("keydown", (event) => {
  const modal = $("imageLightboxModal");
  if (!modal || modal.hidden) return;
  if (event.key === "Escape") { event.stopPropagation(); closeLightbox(); }
  else if (event.key === "ArrowLeft") stepLightbox(-1);
  else if (event.key === "ArrowRight") stepLightbox(1);
});

updatePageTitle(lobby.getCurrentView());
loadProject().catch((error) => toast(`离线数据加载失败：${error?.message || error}`, "error", 7000));

globalThis.addEventListener?.("pagehide", () => {
  if (state.imageURL) {
    try { URL.revokeObjectURL(state.imageURL); } catch { /* 页面已卸载 */ }
    state.imageURL = null;
  }
});
