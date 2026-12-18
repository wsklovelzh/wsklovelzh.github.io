/* CMod PRTS 战术终端 · 大厅控制器（ES2020，真实接入 ak-ui/depth 3D 视差）
 * 只把真实工程状态编排到 DOM：不持有业务数据，也不生成任何占位内容。 */

import { createDashboardDepth } from "@yunyoujun/ak-ui/depth";
import { createSfxEngine } from "./console_sfx.js";

const VIEW_NAMES = Object.freeze(["lobby", "modules", "notes", "personal", "missions", "reader"]);
const LOBBY_SKINS = Object.freeze(["rhodes-light", "prts-dark", "parchment-gold", "glacier-frost"]);
const LOBBY_SKIN_NAMES = Object.freeze({
  "rhodes-light": "罗德岛 · 浅色纸面",
  "prts-dark": "PRTS · 暗夜终端",
  "parchment-gold": "羊皮卷 · 复古手账",
  "glacier-frost": "冰川 · 极简雾蓝",
});
const VIEW_SET = new Set(VIEW_NAMES);
const DEFAULT_VIEW = "lobby";
const CLOCK_TICK_MS = 1000;
const ZOOM_MIN = 50;
const ZOOM_MAX = 200;
const IMAGE_NAME_PATTERN = /\.(png|webp)$/i;
const IMAGE_TYPES = new Set(["image/png", "image/webp"]);

let clockTimer = 0;
const pad2 = (value) => String(value).padStart(2, "0");
const clockStamp = (now) => ({
  time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`,
  date: `${now.getFullYear()}/${pad2(now.getMonth() + 1)}/${pad2(now.getDate())}`,
});

function normalizeView(value) {
  const raw = String(value ?? "").trim().replace(/^#/, "");
  const name = raw.split("/")[0].toLowerCase();
  return VIEW_SET.has(name) ? name : DEFAULT_VIEW;
}
function hashView() {
  const hash = globalThis.location?.hash;
  return typeof hash === "string" ? normalizeView(hash) : DEFAULT_VIEW;
}
function escapeText(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}
function samePath(left, right) {
  const normalize = (value) => String(value ?? "").trim().replace(/[\\/]+$/, "").toLowerCase();
  return normalize(left) === normalize(right);
}
const clampZoom = (value) => (Number.isFinite(Number(value)) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(Number(value)))) : 100);
function isImageFile(file) {
  const name = String(file?.name || "");
  const type = String(file?.type || "").toLowerCase();
  return (!type || IMAGE_TYPES.has(type)) && (IMAGE_NAME_PATTERN.test(name) || IMAGE_TYPES.has(type));
}

/* ---------- 3D 斐波那契球体点阵渲染（纯 Canvas，透明底，选择性连线） ---------- */
export function mountSphereLattice(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== "function") return { destroy() {} };
  const surface = canvas.getContext("2d");
  if (!surface) return { destroy() {} };
  const count = Math.max(2, Math.trunc(Number(options.count) || 48));
  const radiusScale = Number.isFinite(Number(options.radiusScale)) ? Math.max(0.1, Number(options.radiusScale)) : 0.86;
  const linkDist = Number.isFinite(Number(options.linkDist)) ? Math.max(0, Number(options.linkDist)) : 0.65;
  const rotateSpeed = Number.isFinite(Number(options.rotateSpeed)) ? Number(options.rotateSpeed) : 0.24;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    points.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
  }
  const links = [];
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      const a = points[i];
      const b = points[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dz = a.z - b.z;
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) < linkDist) links.push([i, j]);
    }
  }
  let width = 1;
  let height = 1;
  let dpr = 1;
  let frameId = 0;
  let angle = 0.42;
  let lastTime = 0;
  let destroyed = false;
  const motionQuery = typeof globalThis.matchMedia === "function" ? globalThis.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const reducedMotion = () => Boolean(motionQuery?.matches);
  const projected = new Array(count);

  const resize = () => {
    const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
    const cssWidth = Math.max(1, Math.round(rect?.width || canvas.clientWidth || canvas.width || 1));
    const cssHeight = Math.max(1, Math.round(rect?.height || canvas.clientHeight || canvas.height || 1));
    const ratio = Math.min(3, Math.max(1, Number(globalThis.devicePixelRatio) || 1));
    width = cssWidth;
    height = cssHeight;
    dpr = ratio;
    const pixelWidth = Math.round(cssWidth * ratio);
    const pixelHeight = Math.round(cssHeight * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  };

  const drawFrame = (rotation) => {
    surface.setTransform?.(dpr, 0, 0, dpr, 0, 0);
    surface.clearRect(0, 0, width, height);
    const radius = Math.max(1, Math.min(width, height) * 0.5 * radiusScale);
    const centerX = width / 2;
    const centerY = height / 2;
    const tilt = 0.34;
    const cosA = Math.cos(rotation);
    const sinA = Math.sin(rotation);
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const perspective = 3.2;
    for (let i = 0; i < count; i += 1) {
      const p = points[i];
      const rx = p.x * cosA + p.z * sinA;
      const rz = -p.x * sinA + p.z * cosA;
      const ry = p.y * cosT - rz * sinT;
      const rz2 = p.y * sinT + rz * cosT;
      const depth = perspective / (perspective - rz2);
      projected[i] = {
        x: centerX + rx * radius * depth,
        y: centerY + ry * radius * depth,
        z: rz2,
        depth
      };
    }
    surface.lineCap = "round";
    for (const [i, j] of links) {
      const a = projected[i];
      const b = projected[j];
      const front = Math.max(0, Math.min(1, (a.z + b.z + 2) / 4));
      const alpha = (0.12 + front * 0.44).toFixed(3);
      surface.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      surface.lineWidth = 0.8 * Math.min(1.15, (a.depth + b.depth) / 2);
      surface.beginPath();
      surface.moveTo(a.x, a.y);
      surface.lineTo(b.x, b.y);
      surface.stroke();
    }
    for (let i = 0; i < count; i += 1) {
      const p = projected[i];
      const front = Math.max(0, Math.min(1, (p.z + 1) / 2));
      const alpha = (0.42 + front * 0.58).toFixed(3);
      surface.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      surface.beginPath();
      surface.arc(p.x, p.y, 0.9 + front * 1.15, 0, Math.PI * 2);
      surface.fill();
    }
  };

  const tick = (time) => {
    if (destroyed) return;
    if (reducedMotion()) {
      frameId = 0;
      drawFrame(angle);
      return;
    }
    const delta = lastTime ? Math.min(0.05, Math.max(0, (time - lastTime) / 1000)) : 0;
    lastTime = time;
    angle = (angle + delta * rotateSpeed) % (Math.PI * 2);
    drawFrame(angle);
    frameId = globalThis.requestAnimationFrame?.(tick) || 0;
  };

  const refreshLayout = () => {
    if (destroyed) return;
    resize();
    if (reducedMotion() || !frameId) drawFrame(angle);
  };

  const start = () => {
    if (destroyed) return;
    resize();
    if (reducedMotion()) {
      if (frameId) globalThis.cancelAnimationFrame?.(frameId);
      frameId = 0;
      lastTime = 0;
      drawFrame(angle);
      return;
    }
    if (typeof globalThis.requestAnimationFrame === "function") {
      if (!frameId) {
        lastTime = 0;
        drawFrame(angle);
        frameId = globalThis.requestAnimationFrame(tick) || 1;
      }
    } else {
      drawFrame(angle);
    }
  };

  const motionChange = () => start();
  if (motionQuery?.addEventListener) motionQuery.addEventListener("change", motionChange);
  else motionQuery?.addListener?.(motionChange);
  globalThis.addEventListener?.("resize", refreshLayout);
  const resizeObserver = typeof globalThis.ResizeObserver === "function" ? new globalThis.ResizeObserver(refreshLayout) : null;
  try { resizeObserver?.observe?.(canvas); } catch { /* 观察器仅作渐进增强 */ }
  start();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (frameId) globalThis.cancelAnimationFrame?.(frameId);
      frameId = 0;
      globalThis.removeEventListener?.("resize", refreshLayout);
      try { resizeObserver?.disconnect?.(); } catch { /* 同上 */ }
      if (motionQuery?.removeEventListener) motionQuery.removeEventListener("change", motionChange);
      else motionQuery?.removeListener?.(motionChange);
      try { surface.clearRect(0, 0, width, height); } catch { /* 已卸载画布无需重绘 */ }
    }
  };
}

export function createLobbyController(ctx) {
  if (!ctx || typeof ctx !== "object") throw new TypeError("createLobbyController 需要终端上下文 ctx");
  const doc = globalThis.document || null;
  const lookup = typeof ctx.$ === "function" ? ctx.$ : () => null;
  const escape = typeof ctx.escapeHTML === "function" ? ctx.escapeHTML : escapeText;
  let lastProject = null;
  let currentView = DEFAULT_VIEW;

  /* ---------- 基础设施 ---------- */
  const readState = () => {
    try { const value = typeof ctx.getState === "function" ? ctx.getState() : null; return value && typeof value === "object" ? value : {}; } catch { return {}; }
  };
  const q = (id) => { try { return lookup(id) || null; } catch { return null; } };
  const setText = (id, value) => { const node = q(id); if (node) node.textContent = String(value ?? ""); };
  const setHidden = (id, hidden) => { const node = q(id); if (node) node.hidden = Boolean(hidden); };
  const on = (id, type, handler) => { const node = q(id); if (node) node.addEventListener?.(type, handler); return node; };
  const setBadge = (id, count) => {
    const node = q(id);
    if (!node) return;
    const value = Number.isFinite(Number(count)) ? Math.max(0, Math.trunc(Number(count))) : 0;
    node.textContent = String(value);
    node.hidden = value === 0;
  };
  const toast = (message, kind = "info", ms) => { try { ctx.toast?.(message, kind, ms); } catch { /* 提示失败不中断操作 */ } };
  /* ---------- PRTS 事件流：真实终端事件环形缓冲（最多 100 条，连续重复去重） ---------- */
  const EVENT_LOG_LIMIT = 100;
  const eventLog = [];
  const visibleEventLog = () => {
    const keyword = String(q("eventLogSearch")?.value ?? "").trim().toLowerCase();
    return keyword ? eventLog.filter((entry) => `${entry.time} ${entry.text}`.toLowerCase().includes(keyword)) : eventLog.slice();
  };
  function renderEventLog() {
    const host = q("eventLogList");
    if (!host) return;
    const rows = visibleEventLog();
    if (!rows.length) {
      host.innerHTML = `<p class="cmod-event-empty">${eventLog.length ? "没有匹配当前筛选的事件行" : "尚无终端事件。接入工程或执行操作后会实时记录。"}</p>`;
      return;
    }
    host.innerHTML = rows.map((entry) => `<div class="cmod-event-line"><time class="numeric">${escape(entry.time)}</time><span>${escape(entry.text)}</span></div>`).join("");
    if (Number.isFinite(host.scrollHeight)) host.scrollTop = host.scrollHeight;
  }
  const pushEventLog = (message) => {
    const text = String(message ?? "").trim();
    if (!text) return;
    const last = eventLog[eventLog.length - 1];
    if (last && last.text === text) return;
    eventLog.push({ time: clockStamp(new Date()).time, text });
    if (eventLog.length > EVENT_LOG_LIMIT) eventLog.splice(0, eventLog.length - EVENT_LOG_LIMIT);
    renderEventLog();
  };
  const bubble = (message) => {
    pushEventLog(message);
    try { ctx.bubble?.(message); } catch { /* 同上 */ }
  };
  const post = (path, body) => (typeof ctx.apiPost === "function" ? ctx.apiPost(path, body) : Promise.reject(new Error("终端缺少 apiPost 能力")));
  const responseRootOf = (response) => response?.project?.root || response?.root || "";
  const reportFailure = (error, fallback) => toast(String(error?.message || "").trim() || fallback, "error", 6000);
  const isCurrent = (generation, root, responseRoot) => {
    const state = readState();
    if (state.loadGeneration !== generation || !samePath(state.root, root)) return false;
    return !responseRoot || samePath(responseRoot, root);
  };
  // 安全联锁：后端要求理由时弹一次输入并用 allow_unsafe 重试；用户取消则放弃。
  const askSafetyReason = (gate) => {
    const modules = Array.isArray(gate?.safety_modules) ? gate.safety_modules.filter(Boolean) : [];
    const scope = modules.length ? `将关闭安全关键模块：${modules.join("、")}。` : "该操作涉及安全关键模块。";
    let answer = "";
    try { answer = String(globalThis.prompt?.(`${scope}\n请输入 1～200 字的操作理由：`, "") ?? ""); } catch { return ""; }
    const reason = answer.trim();
    if (reason.length >= 1 && reason.length <= 200) return reason;
    toast("已取消：需要 1～200 字的操作理由", "warn", 5000);
    return "";
  };
  const begin = () => {
    const state = readState();
    const root = String(state.root || "").trim();
    if (!root) { toast("请先接入工程目录", "warn", 4200); return null; }
    if (!state.project?.initialized) { toast("当前目录尚未接入 CMod，无法执行该操作", "warn", 4800); return null; }
    return { root, generation: state.loadGeneration };
  };

  /* ---------- 视图路由 ---------- */
  const syncHash = (view) => {
    const location = globalThis.location;
    const history = globalThis.history;
    if (!location || !history || typeof history.replaceState !== "function") return;
    if (view === "reader" && location.hash.startsWith("#reader/")) return;
    if (location.hash === `#${view}`) return;
    try { history.replaceState(null, "", `#${view}`); } catch { /* 部分 WebView 禁止改写地址栏 */ }
  };
  const VIEW_LABELS = Object.freeze({
    lobby: "PRTS // MONDY",
    modules: "01 // ABOUT & PROJECTS",
    notes: "02 // STUDY NOTES",
    personal: "03 // PERSONAL & HONORS",
    missions: "04 // MISSIONS & ROADMAP",
    reader: "READER // OFFLINE ARCHIVE",
  });
  const navHistory = [];
  let activeSubFocus = "params";
  let lastDirty = false;
  let lastSaving = false;
  const sfx = createSfxEngine();

  const playShutter = () => {
    const el = q("akShutter");
    if (!el) return;
    el.classList.remove("is-wiping");
    void el.offsetWidth;
    el.classList.add("is-wiping");
  };

  const updateDeployDock = () => {
    const dock = q("akDeployDock");
    const btn = q("akDeployActionBtn");
    if (!dock || !btn) return;
    dock.hidden = currentView === "lobby";
    if (currentView === "lobby") return;
    const initialized = Boolean(lastProject?.initialized);
    btn.classList.toggle("is-deploy-alert", Boolean(lastDirty && !lastSaving));
    if (lastDirty) {
      setText("akDeploySub", lastSaving ? "TRANSACTION // WRITING" : "UNSAVED // COMMIT");
      setText("akDeployLabel", lastSaving ? "正在同步…" : "保存同步");
      btn.disabled = !initialized || lastSaving;
      return;
    }
    const map = {
      modules: ["OPERATION // CODEGEN", "生成到 gen/"],
      code: ["OPERATION // DEPLOY", "生成到 gen/"],
      vofa: ["TELEMETRY // BUILD", "生成 VOFA 代码"],
      "uart-irq": ["BUS // GENERATE", "生成串口 / 中断"],
      lqr: ["CONTROL // HEADER", "生成 LQR 头文件"],
      diagnostics: ["DIAGNOSTICS // SCAN", "运行工程体检"],
      missions: ["MISSIONS // ROADMAP", "保存任务清单"],
    };
    const [sub, label] = map[currentView] || ["OPERATION // DEPLOY", "生成到 gen/"];
    setText("akDeploySub", sub);
    setText("akDeployLabel", label);
    btn.disabled = !initialized;
  };

  const runDeployDockAction = () => {
    sfx.confirm();
    if (lastDirty) { ctx.syncAll?.(); return; }
    if (currentView === "modules" || currentView === "code") { ctx.generateCode?.(); return; }
    if (currentView === "vofa") { q("vofaGenerateBtn")?.click?.(); return; }
    if (currentView === "uart-irq") {
      const irqHidden = q("subpanelIrq")?.hidden;
      (irqHidden ? q("uartGenerateBtn") : q("irqGenerateBtn"))?.click?.();
      return;
    }
    if (currentView === "lqr") { q("lqrGenerateBtn")?.click?.(); return; }
    if (currentView === "diagnostics") {
      doc?.querySelector?.('[data-diag-subtab="doctor"]')?.click?.();
      q("doctorRunBtn")?.click?.();
    }
  };

  const setQuickJumpOpen = (open) => {
    setHidden("prtsRail", !open);
    q("akHomeMenuBtn")?.setAttribute?.("aria-expanded", String(Boolean(open)));
  };

  const setSourceDeckOpen = (open) => {
    setHidden("sourceDeck", !open);
    q("akSourceToggleBtn")?.setAttribute?.("aria-expanded", String(Boolean(open)));
  };

  const navigateTo = (viewName, options = {}) => {
    const view = normalizeView(viewName);
    const { pushHistory = true, subFocus = "" } = options || {};
    const crossingLobby = (currentView === "lobby") !== (view === "lobby");
    if (pushHistory && currentView && currentView !== view) {
      if (view === "lobby") navHistory.length = 0;
      else navHistory.push(currentView);
    }
    if (subFocus) activeSubFocus = subFocus;
    else if (view === "modules") activeSubFocus = "modules";
    currentView = view;
    if (crossingLobby) playShutter();
    if (doc?.body) doc.body.dataset.view = view;
    for (const panel of doc?.querySelectorAll?.("[data-view-panel]") || []) {
      if (panel?.dataset) panel.hidden = panel.dataset.viewPanel !== view;
    }
    setHidden("workspaceShell", view === "lobby");
    setQuickJumpOpen(false);
    setHidden("viewLobby", view !== "lobby");
    setText("topbarViewLabel", VIEW_LABELS[view] || view.toUpperCase());
    for (const nav of doc?.querySelectorAll?.("[data-nav-view]") || []) {
      const matchesView = nav?.dataset?.navView === view;
      const navFocus = nav?.dataset?.subFocus || "";
      const isCurrent = matchesView && (!navFocus || navFocus === activeSubFocus);
      if (isCurrent) nav.setAttribute("aria-current", "page");
      else nav?.removeAttribute?.("aria-current");
    }
    // 视图切换即刻收起大厅浮层：角色自定义面板与预设方案浮层不跨视图残留。
    setCharPopoverOpen(false);
    setPresetsPopoverOpen(false);
    if (view !== "lobby" && lastProject && !lastProject.initialized) setSourceDeckOpen(true);
    updateDeployDock();
    syncHash(view);
    try { ctx.onViewChange?.(view, activeSubFocus); } catch (error) { reportFailure(error, `切换到 ${view} 视图失败`); }
    return view;
  };

  // 返回键（`#akBackBtn` 与 Alt+←）恒定直接回大厅，不再逐层弹出子视图历史。
  const navigateBack = () => {
    sfx.back();
    navigateTo("lobby", { pushHistory: false });
  };
  const getCurrentView = () => currentView;

  /* ---------- 大厅时钟 ---------- */
  const tickClock = () => {
    const stamp = clockStamp(new Date());
    setText("lobbyClockTime", stamp.time);
    setText("lobbyClockDate", stamp.date);
  };
  const startClock = () => {
    if (clockTimer) globalThis.clearInterval?.(clockTimer);
    tickClock();
    if (globalThis.setInterval) clockTimer = globalThis.setInterval(tickClock, CLOCK_TICK_MS);
  };

  /* ---------- 大厅遥测 ---------- */
  const refreshPresetActions = () => {
    const apply = q("lobbyApplyPreset");
    if (!apply) return;
    const presets = Array.isArray(lastProject?.presets) ? lastProject.presets : [];
    apply.disabled = !lastProject?.initialized || !presets.length || !String(q("lobbyPresetSelect")?.value || "").trim();
  };
  const renderPresets = (project) => {
    const select = q("lobbyPresetSelect");
    if (!select) return;
    const active = String(project?.active_preset || "").trim();
    const presets = (Array.isArray(project?.presets) ? project.presets : [])
      .map((preset) => ({ name: String(preset?.name ?? "").trim(), description: String(preset?.description ?? "").trim(), overrides: Number(preset?.override_count) }))
      .filter((preset) => preset.name);
    const options = presets.map((preset) => {
      const suffix = Number.isInteger(preset.overrides) && preset.overrides > 0 ? ` · ${preset.overrides} 项覆盖` : "";
      const title = preset.description ? ` title="${escape(preset.description)}"` : "";
      return `<option value="${escape(preset.name)}"${title}>${escape(preset.name + suffix)}</option>`;
    });
    const activeExists = presets.some((preset) => preset.name === active);
    select.innerHTML = [`<option value="" disabled${activeExists ? "" : " selected"}>${presets.length ? "请选择预设" : "暂无预设"}</option>`, ...options].join("");
    select.disabled = !project?.initialized || !presets.length;
    if (activeExists) select.value = active;
  };
  const syncProject = (project) => {
    lastProject = project && typeof project === "object" ? project : null;
    const state = readState();
    const root = String(state.root || lastProject?.root || "").trim();
    const initialized = Boolean(lastProject?.initialized);
    const codegen = lastProject?.codegen && typeof lastProject.codegen === "object" ? lastProject.codegen : null;
    const sha = typeof codegen?.sha256 === "string" ? codegen.sha256.trim() : "";
    const enabled = lastProject?.enabled_modules?.length || 0;
    const modules = lastProject?.modules?.length || 0;
    const knownGood = lastProject?.known_good;

    tickClock();
    const shortName = lastProject?.project?.name || (root ? root.split(/[\\/]/).filter(Boolean).pop() : "") || "未接入工程";
    setText("lobbyProjectName", shortName);
    setText("topbarProjectLabel", shortName.toUpperCase());
    setText("lobbyProjectRoot", root ? `ID: ${shortName.toUpperCase()} // SSOT` : "ID: CMOD // 未选择目录");
    setText("lobbyRingCount", initialized ? String(enabled) : "—");
    setText("lobbySanCurrent", initialized ? String(enabled) : "0");
    setText("lobbySanTotal", initialized ? `/${modules} 模块` : "/0 模块");
    setText("lobbyOpCurrent", initialized ? `当前: ${lastProject?.active_preset || shortName}` : "当前: 未连接");
    setText("lobbyPresetBanner", initialized ? (lastProject?.active_preset || shortName) : "PORTFOLIO");
    setText("lobbyModuleRatio", initialized ? `${enabled}/${modules}` : "—");
    setText("lobbyDiagCount", initialized ? String(lastProject?.diagnostics?.length || 0) : "—");
    setText("lobbyGenSha", sha ? sha.slice(0, 8) : "—");
    setText("lobbyKnownGoodBadge", knownGood?.exists ? `#${knownGood.snapshot_id} ${knownGood.note || "已标记"}` : "未标记基线");
    setText("lobbyCardModulesMeta", initialized ? `${enabled} / ${modules} MODULES ENABLED` : "MODULES & PARAMETERS");
    setText("lobbyCardCodeMeta", initialized
      ? (sha ? `SHA ${sha.slice(0, 8)} · ${codegen?.in_sync ? "IN SYNC" : "PENDING"}` : (codegen?.error ? "CODEGEN ERROR" : "READY"))
      : "CODEGEN & DRIFT");
    setText("lobbyCardAuditMeta", initialized ? `${Array.isArray(lastProject?.audit) ? lastProject.audit.length : 0} AUDIT LOGS` : "KNOWN-GOOD / LOG");
    const diagCount = Array.isArray(lastProject?.diagnostics) ? lastProject.diagnostics.length : 0;
    setBadge("lobbyAlertBadge", diagCount);
    setBadge("lobbyConflictBadge", diagCount);
    renderAlerts(lastProject);
    renderPresetsPreview(lastProject);
    pushEventLog(initialized
      ? `工程已同步：${shortName} · ${enabled}/${modules} 模块 · ${sha ? `SHA ${sha.slice(0, 8)}` : "代码待生成"} · 诊断 ${diagCount} 项`
      : "工程状态：未接入工程目录");
    if (!q("settingsModal")?.hidden) refreshSettingsFacts();
    renderPresets(lastProject);
    refreshPresetActions();
    updateDeployDock();
    const drawer = q("auditDrawer");
    if (drawer && !drawer.hidden) renderDrawer(lastProject);
  };

  const syncDirty = (dirty, saving) => {
    lastDirty = Boolean(dirty);
    lastSaving = Boolean(saving);
    setHidden("lobbyDirtyBadge", !dirty);
    const pill = q("lobbySyncPill");
    if (pill) {
      pill.textContent = saving ? "SYNC // WRITING" : dirty ? "SYNC // UNSAVED" : lastProject?.initialized ? "SYNC // ONLINE" : "SYNC // STANDBY";
      pill.classList.toggle("dirty", Boolean(dirty && !saving));
      pill.classList.toggle("saved", Boolean(!dirty && !saving && lastProject?.initialized));
    }
    updateDeployDock();
  };

  /* ---------- 大厅助手舞台 ---------- */
  const syncAssistant = ({ imageURL, showImage, zoom, bubbleText, showBubble } = {}) => {
    const level = clampZoom(zoom);
    const hasImage = Boolean(showImage && imageURL);
    const image = q("lobbyImage");
    if (image) {
      if (imageURL && image.getAttribute?.("src") !== imageURL) image.src = imageURL;
      else if (!imageURL && image.hasAttribute?.("src")) image.removeAttribute("src");
      image.hidden = !hasImage;
      image.style.transform = `scale(${level / 100})`;
    }
    setHidden("lobbyEmpty", hasImage);
    const bubbleNode = q("lobbyBubble");
    const text = String(bubbleText ?? "");
    if (bubbleNode) {
      bubbleNode.textContent = text;
      bubbleNode.hidden = !showBubble || !text.trim();
    }
    if (typeof showBubble === "boolean") {
      for (const id of ["bubbleToggle", "lobbyBubbleToggle"]) { const toggle = q(id); if (toggle && toggle.checked !== showBubble) toggle.checked = showBubble; }
    }
    const range = q("lobbyZoomRange");
    if (range && Number(range.value) !== level) range.value = String(level);
    setText("lobbyZoomValue", `${level}%`);
  };

  /* ---------- 审计抽屉 ---------- */
  const renderKnownGood = (project) => {
    const host = q("drawerKnownGoodInfo");
    if (!host) return;
    const knownGood = project?.known_good;
    if (!knownGood?.exists) {
      host.innerHTML = "<p>尚未标记「正常工作代码」基线。保存一份可用状态后点击“设为正常代码”。</p>";
      return;
    }
    const facts = [
      ["基线快照", `#${knownGood.snapshot_id}`], ["标记时间", knownGood.created_at || "—"], ["备注", knownGood.note || "已标记"],
      ["关联预设", knownGood.active_preset || "—"], ["启用模块", String(knownGood.enabled_count ?? "—")],
      ["代码摘要", knownGood.gen_sha256 ? String(knownGood.gen_sha256).slice(0, 14) : "—"], ["gen 同步", knownGood.gen_in_sync ? "已同步" : "待生成"],
    ];
    host.innerHTML = `<dl>${facts.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>`;
  };
  const renderSnapshots = (project) => {
    const body = q("snapshotListBody");
    if (!body) return;
    const rows = Array.isArray(project?.snapshots) ? project.snapshots : [];
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="4">尚无快照。保存当前状态或标记正常代码后会写入本地数据库。</td></tr>`;
      return;
    }
    body.innerHTML = rows.map((snapshot) => {
      const id = Number(snapshot?.ID ?? snapshot?.id ?? 0);
      const created = String(snapshot?.CreatedAt ?? snapshot?.created_at ?? "");
      const reason = String(snapshot?.Reason ?? snapshot?.reason ?? "");
      const note = String(snapshot?.Note ?? snapshot?.note ?? "");
      return `<tr><td class="numeric">#${escape(id)}</td><td>${escape(created)}</td><td>${escape(reason)}${note ? ` · ${escape(note)}` : ""}</td>`
        + `<td><button class="ak-button ak-button--outline" type="button" data-snapshot-id="${escape(id)}"${id > 0 ? "" : " disabled"}>回滚</button></td></tr>`;
    }).join("");
  };
  const renderAudit = (project) => {
    const body = q("auditLogBody");
    if (!body) return;
    const rows = Array.isArray(project?.audit) ? project.audit : Array.isArray(project?.audit_logs) ? project.audit_logs : [];
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="3">尚无审计记录。</td></tr>`;
      return;
    }
    body.innerHTML = rows.map((row) => {
      const at = String(row?.CreatedAt ?? row?.created_at ?? row?.timestamp ?? "");
      const command = String(row?.Command ?? row?.command ?? "");
      const detail = row?.DetailJSON ?? row?.detail_json ?? row?.detail ?? "";
      const detailText = typeof detail === "string" ? detail : JSON.stringify(detail);
      return `<tr><td>${escape(at)}</td><td>${escape(command)}</td><td title="${escape(detailText)}">${escape(detailText)}</td></tr>`;
    }).join("");
  };
  const renderDrawer = (project) => {
    renderKnownGood(project);
    renderSnapshots(project);
    renderAudit(project);
    for (const id of ["btnMarkKnownGood", "btnSaveSnapshot"]) { const node = q(id); if (node) node.disabled = !project?.initialized; }
    const rollback = q("btnRollbackKnownGood");
    if (rollback) rollback.disabled = !project?.initialized || !project?.known_good?.exists;
  };
  const setDrawerOpen = (open) => {
    const drawer = q("auditDrawer");
    if (!drawer) return;
    drawer.hidden = !open;
    if (drawer.classList) drawer.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    if (doc?.body?.classList) doc.body.classList.toggle("drawer-open", open);
    if (!open) return;
    renderDrawer(lastProject || readState().project);
    const close = q("closeAuditDrawer");
    if (typeof close?.focus === "function") close.focus();
  };
  const openAuditDrawer = () => setDrawerOpen(true);
  const closeAuditDrawer = () => setDrawerOpen(false);

  /* ---------- 后端操作 ---------- */
  // 统一落地一次真实响应：先确认请求未被新一轮加载取代，再写入 UI。
  const send = async (request, path, body, describe) => {
    const response = await post(path, { ...body, root: request.root });
    if (!isCurrent(request.generation, request.root, responseRootOf(response))) return null;
    const payload = response?.project || response;
    if (payload && typeof ctx.applyProjectPayload === "function") ctx.applyProjectPayload(payload);
    renderDrawer(payload || lastProject);
    const message = describe(response);
    bubble(message);
    toast(message, "info", 5200);
    return response;
  };
  const guardSafety = async (request, path, body, describe, failure) => {
    try {
      return await send(request, path, body, describe);
    } catch (error) {
      if (!error?.payload?.safety_gate) { reportFailure(error, failure); return null; }
      const reason = askSafetyReason(error.payload);
      if (!reason) return null;
      try {
        return await send(request, path, { ...body, allow_unsafe: true, reason }, describe);
      } catch (retryError) {
        reportFailure(retryError, failure);
        return null;
      }
    }
  };
  const pickFolder = async () => {
    const generation = readState().loadGeneration;
    const button = q("lobbyPickFolder");
    if (button) button.disabled = true;
    try {
      const response = await post("/api/pick-folder", {});
      if (readState().loadGeneration !== generation) return;
      const path = String(response?.path || "").trim();
      if (!path) { toast("未选择目录", "info", 3600); return; }
      const input = q("rootInput");
      if (input) input.value = path;
      if (typeof ctx.loadProject === "function") await ctx.loadProject(path);
    } catch (error) {
      reportFailure(error, "打开目录选择框失败");
    } finally { if (button) button.disabled = false; }
  };
  const applyPresetSelection = async () => {
    const request = begin();
    if (!request) return;
    const preset = String(q("lobbyPresetSelect")?.value || "").trim();
    if (!preset) { toast("请先选择预设", "warn", 4200); return; }
    await guardSafety(request, "/api/preset", { preset, dry_run: false, allow_unsafe: false, reason: "" },
      () => `已应用预设 ${preset}`, `应用预设 ${preset} 失败`);
  };
  const rollbackSnapshot = async (snapshotId) => {
    const id = Number(snapshotId);
    if (!Number.isInteger(id) || id <= 0) return;
    const request = begin();
    if (!request) return;
    await guardSafety(request, "/api/rollback", { snapshot_id: id, allow_unsafe: false, reason: "" },
      (response) => `已回滚到快照 #${id}${response?.screen_layout_restored ? "（含屏幕布局）" : ""}`, `回滚到快照 #${id} 失败`);
  };
  const markKnownGood = async () => {
    const request = begin();
    if (!request) return;
    const note = String(q("snapshotNoteInput")?.value || "").trim();
    await guardSafety(request, "/api/known-good/mark", { note, sync_codegen: true },
      (response) => `正常代码基线已标记 · 快照 #${response?.snapshot_id ?? "—"}`, "标记正常代码基线失败");
  };
  const rollbackKnownGood = async () => {
    const request = begin();
    if (!request) return;
    const knownGood = lastProject?.known_good || readState().project?.known_good;
    if (!knownGood?.exists) { toast("尚未标记正常代码基线", "warn", 4800); return; }
    let confirmed = false;
    try {
      confirmed = Boolean(globalThis.confirm?.(`回滚到正常代码基线 #${knownGood.snapshot_id}？\n将覆盖工程状态与 gen/ 代码，并同步文档。`));
    } catch { confirmed = false; }
    if (!confirmed) return;
    await guardSafety(request, "/api/known-good/rollback", { update_docs: true, allow_unsafe: false, reason: "" },
      (response) => `已回滚到正常代码基线 #${response?.snapshot_id ?? knownGood.snapshot_id}`, "回滚到正常代码基线失败");
  };
  const saveSnapshot = async () => {
    const request = begin();
    if (!request) return;
    const note = String(q("snapshotNoteInput")?.value || "").trim();
    await guardSafety(request, "/api/snapshot/save", { note }, (response) => `已保存状态存档 #${response?.snapshot_id ?? "—"}`, "保存状态存档失败");
  };

  /* ---------- 指令舱：系统面板 / 警报 / 事件流 / 快捷快照 / 提交确认 ---------- */
  const OVERLAY_IDS = Object.freeze(["settingsModal", "alertsDrawer", "eventLogModal", "presetsPopover", "commitModal", "win32Modal"]);
  const setOverlayOpen = (id, open, focusId = "") => {
    const node = q(id);
    if (!node) return false;
    node.hidden = !open;
    node.setAttribute?.("aria-hidden", open ? "false" : "true");
    if (!open) return true;
    const preferred = focusId ? q(focusId) : null;
    const focusable = typeof preferred?.focus === "function" ? preferred : node.querySelector?.("input:not([type='hidden']), select, textarea, button");
    if (typeof focusable?.focus === "function") focusable.focus();
    return true;
  };
  const closeOverlay = (id) => setOverlayOpen(id, false);
  const closeOpenOverlay = () => {
    for (const id of OVERLAY_IDS) {
      const node = q(id);
      if (node && !node.hidden) { closeOverlay(id); return true; }
    }
    return false;
  };
  const revealNode = (node) => {
    if (!node) return;
    try { node.scrollIntoView?.({ block: "center", behavior: "smooth" }); }
    catch { try { node.scrollIntoView?.(); } catch { /* 旧 WebView 不支持平滑滚动 */ } }
  };
  const safeRun = (task, fallback) => {
    try {
      const result = task();
      if (result && typeof result.catch === "function") result.catch((error) => reportFailure(error, fallback));
    } catch (error) { reportFailure(error, fallback); }
  };
  const dirtySummary = () => {
    const state = readState();
    const params = state.dirtyParams instanceof Set ? state.dirtyParams.size : Array.isArray(state.dirtyParams) ? state.dirtyParams.length : 0;
    const order = Boolean(state.orderDirty);
    const cards = state.cards instanceof Map ? [...state.cards.values()] : Array.isArray(state.cards) ? state.cards : [];
    const dirtyCards = cards.filter((card) => Boolean(card) && (card.content !== card.savedContent || card.enabled !== card.savedEnabled)).length;
    const root = String(state.root || lastProject?.root || "").trim();
    return { params, order, dirtyCards, total: params + dirtyCards + (order ? 1 : 0), root };
  };
  // 依据 cmod.project.json 的真实 global_allowed_includes 与后端诊断判定白名单是否放行。
  const includeWhitelistStatus = (project) => {
    const includes = Array.isArray(project?.project?.global_allowed_includes) ? project.project.global_allowed_includes : [];
    const blockers = (Array.isArray(project?.diagnostics) ? project.diagnostics : [])
      .filter((diag) => String(diag?.Severity ?? diag?.severity ?? "").toLowerCase() === "error");
    const illegal = includes.filter((entry) => String(entry).includes("..") || /^(?:[a-zA-Z]:[\\/]|[\\/])/.test(String(entry)));
    if (!includes.length) return { ok: false, text: "未配置：global_allowed_includes 为空" };
    if (illegal.length) return { ok: false, text: `未通过：${illegal.length} 条含 .. 或绝对路径` };
    if (blockers.length) return { ok: false, text: `未通过：${blockers.length} 项阻断诊断` };
    return { ok: true, text: `通过：${includes.length} 条允许头` };
  };

  const refreshSettingsFacts = () => {
    const root = String(readState().root || lastProject?.root || "").trim();
    setText("settingsRootVal", root || "未接入");
    setText("settingsStatePath", root ? `${root}\\cmod.state.json` : "—");
    return root;
  };
  const openSettingsPanel = () => {
    refreshSettingsFacts();
    if (!setOverlayOpen("settingsModal", true)) toast("设置弹层尚未挂载到页面", "warn", 4200);
  };

  const diagnosticView = (diag) => {
    const file = String(diag?.File ?? diag?.file ?? "");
    const stage = String(diag?.Stage ?? diag?.stage ?? "").toLowerCase();
    if (/\.(c|h|hpp|cpp)$/i.test(file)) return "code";
    if (/(^|[\\/])(gen|code)([\\/]|$)/i.test(file)) return "code";
    if (/codegen|code|gen|include/.test(stage)) return "code";
    return "modules";
  };
  function renderAlerts(project) {
    const host = q("alertsListBody");
    if (!host) return;
    const rows = Array.isArray(project?.diagnostics) ? project.diagnostics : [];
    if (!rows.length) {
      host.innerHTML = `<p class="cmod-alert-empty">${project?.initialized ? "当前工程没有诊断告警。" : "尚未接入工程，暂无告警。"}</p>`;
      return;
    }
    host.innerHTML = rows.map((diag) => {
      const severity = String(diag?.Severity ?? diag?.severity ?? "info").toLowerCase();
      const code = String(diag?.Code ?? diag?.code ?? "");
      const message = String(diag?.Message ?? diag?.message ?? "");
      const file = String(diag?.File ?? diag?.file ?? "");
      const line = Number(diag?.Line ?? diag?.line ?? 0);
      const hint = String(diag?.Hint ?? diag?.hint ?? "");
      const view = diagnosticView(diag);
      const where = file ? `${file}${line > 0 ? `:${line}` : ""}` : "";
      return `<button type="button" class="ak-button ak-button--outline cmod-alert-item" data-alert-view="${escape(view)}" title="跳转到${view === "code" ? "代码生成" : "模块与参数"}处理该告警">`
        + `<span class="cmod-alert-severity numeric">${escape(severity.toUpperCase())}</span>`
        + `<span class="cmod-alert-copy"><strong>${escape(code || "DIAGNOSTIC")}</strong>`
        + `<small>${escape(message)}${where ? ` · ${escape(where)}` : ""}${hint ? ` · ${escape(hint)}` : ""}</small></span></button>`;
    }).join("");
  }
  const openAlertsDrawer = () => {
    renderAlerts(lastProject || readState().project);
    if (!setOverlayOpen("alertsDrawer", true)) toast("警报抽屉尚未挂载到页面", "warn", 4200);
  };

  const openWin32Panel = () => {
    const summary = dirtySummary();
    const target = summary.root ? `${summary.root}\\cmod.state.json` : "cmod.state.json";
    const warn = q("win32DirtyWarn");
    if (warn?.classList) warn.classList.toggle("is-warn", summary.total > 0);
    setText("win32DirtyWarn", summary.total > 0
      ? `检测到 ${summary.total} 处未保存更改（参数 ${summary.params} · 钩子顺序 ${summary.order ? 1 : 0} · 代码卡 ${summary.dirtyCards}）：请先在仓库面板提交同步，再导出原生窗口，否则 ${target} 与当前界面不一致。`
      : lastProject?.initialized ? `当前界面已与 ${target} 同步，可安全导出 Win32 原生窗口。` : "尚未接入工程：请先选择工程目录，再导出原生窗口。");
    if (!setOverlayOpen("win32Modal", true)) toast("Win32 面板尚未挂载到页面", "warn", 4200);
  };

  const openEventLogPanel = () => {
    renderEventLog();
    if (!setOverlayOpen("eventLogModal", true, "eventLogSearch")) toast("事件流终端尚未挂载到页面", "warn", 4200);
  };
  const copyEventLog = async () => {
    const rows = visibleEventLog();
    if (!rows.length) { toast("当前筛选下没有可复制的日志行", "warn", 4200); return; }
    const text = rows.map((entry) => `${entry.time} ${entry.text}`).join("\n");
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (typeof clipboard?.writeText !== "function") throw new Error("当前运行环境不支持写入剪贴板");
      await clipboard.writeText(text);
      toast("已复制终端事件流", "success");
    } catch (error) { reportFailure(error, "复制终端事件流失败"); }
  };

  const quickSnapshot = async () => {
    const request = begin();
    if (!request) return;
    const note = `快捷快照 ${clockStamp(new Date()).time}`;
    await guardSafety(request, "/api/snapshot/save", { note },
      (response) => `已保存快捷快照 #${response?.snapshot_id ?? "—"} · ${note}`, "保存快捷快照失败");
  };
  const openDiagnosticsSubtab = (subtab) => {
    navigateTo("diagnostics");
    const tab = doc?.querySelector?.(`[data-diag-subtab="${subtab}"]`);
    if (tab) tab.click?.();
  };

  function renderPresetsPreview(project) {
    const host = q("presetsPreviewList");
    if (!host) return;
    const active = String(project?.active_preset || "").trim();
    const presets = (Array.isArray(project?.presets) ? project.presets : [])
      .map((preset) => ({ name: String(preset?.name ?? "").trim(), description: String(preset?.description ?? "").trim(), overrides: Number(preset?.override_count) }))
      .filter((preset) => preset.name);
    if (!presets.length) {
      host.innerHTML = `<p class="cmod-preset-empty">${project?.initialized ? "当前工程还没有预设方案。" : "尚未接入工程，暂无预设。"}</p>`;
      return;
    }
    host.innerHTML = presets.map((preset) => {
      const isActive = preset.name === active;
      const detail = [preset.description, Number.isInteger(preset.overrides) && preset.overrides > 0 ? `${preset.overrides} 项覆盖` : ""].filter(Boolean).join(" · ");
      return `<button type="button" class="ak-button ak-button--outline cmod-preset-card" data-preset-name="${escape(preset.name)}" aria-pressed="${isActive ? "true" : "false"}">`
        + `<span class="ak-button__label">${escape(preset.name)}${detail ? `<small>${escape(detail)}</small>` : ""}</span>`
        + (isActive ? `<span class="cmod-preset-active numeric">应用中</span>` : "")
        + `</button>`;
    }).join("");
  }
  const setPresetsPopoverOpen = (open) => {
    setOverlayOpen("presetsPopover", open);
    q("lobbyPresetsBtn")?.setAttribute?.("aria-expanded", String(Boolean(open)));
    if (open) renderPresetsPreview(lastProject || readState().project);
  };
  const setCharPopoverOpen = (open) => {
    const pop = q("lobbyCharPopover");
    if (!pop) return;
    pop.hidden = !open;
    q("lobbyCharSettingsBtn")?.setAttribute?.("aria-expanded", String(Boolean(open)));
    // 触发按钮已 stopPropagation，不再经 document 收尾：开启本浮层时主动收起预设浮层，避免两块浮层叠放。
    if (open) setPresetsPopoverOpen(false);
  };

  // 提交前确认：先摆出真实的未保存改动，再让用户决定是否写入 cmod.state.json。
  const openCommitModal = () => {
    const summary = dirtySummary();
    const project = lastProject || readState().project;
    const whitelist = includeWhitelistStatus(project);
    const host = q("commitSummaryList");
    if (host) {
      const facts = [
        ["待写入参数", `${summary.params} 项`],
        ["钩子顺序", summary.order ? "待保存" : "已同步"],
        ["自定义代码卡", `${summary.dirtyCards} 张待保存`],
        ["状态文件", summary.root ? `${summary.root}\\cmod.state.json` : "—"],
        ["#include 白名单", whitelist.text],
        ["未提交总量", `${summary.total} 处`],
      ];
      host.innerHTML = `<dl>${facts.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>`;
    }
    if (!q("commitModal")) return false;
    setOverlayOpen("commitModal", true, "confirmCommitBtn");
    return true;
  };

  /* ---------- 自定义大厅风格、背景与 3D 视差 ---------- */
  let bgImageURL = null;
  let depthController = null;
  const sphereHandles = [];
  const mountedSphereCanvases = new WeakSet();
  const mountSphereCanvas = (canvas, options) => {
    if (!canvas || mountedSphereCanvases.has(canvas)) return;
    mountedSphereCanvases.add(canvas);
    const handle = mountSphereLattice(canvas, options);
    if (handle) sphereHandles.push(handle);
  };
  const mountSphereLattices = () => {
    mountSphereCanvas(q("homeSphereCanvas"), { count: 56, radiusScale: 1.72, linkDist: 0.66, rotateSpeed: 0.24 });
    mountSphereCanvas(q("lobbySphereCanvas"), { count: 58, radiusScale: 0.9, linkDist: 0.62, rotateSpeed: 0.14 });
  };

  const applyLobbySkin = (skinName, announce = false) => {
    const skin = LOBBY_SKINS.includes(skinName) ? skinName : "rhodes-light";
    const rootEl = q("viewLobby");
    if (rootEl) rootEl.dataset.lobbySkin = skin;
    if (doc?.documentElement) doc.documentElement.dataset.skin = skin;
    try { globalThis.localStorage?.setItem("cmod_lobby_skin", skin); } catch { /* ignore */ }
    for (const btn of doc?.querySelectorAll?.("[data-skin]") || []) {
      btn.setAttribute("aria-pressed", String(btn.dataset.skin === skin));
    }
    if (skin === "prts-dark") ctx.applyTheme?.("dark");
    else if (skin === "rhodes-light" || skin === "parchment-gold" || skin === "glacier-frost") ctx.applyTheme?.("light");
    if (announce) bubble(`已切换全站主题：${LOBBY_SKIN_NAMES[skin] || skin}`);
  };

  const applyLobbyVisualPrefs = () => {
    const rootEl = q("viewLobby");
    if (!rootEl) return;
    const savedSkin = (() => { try { return globalThis.localStorage?.getItem("cmod_lobby_skin") || ""; } catch { return ""; } })();
    const docTheme = doc?.documentElement?.dataset?.theme || "light";
    applyLobbySkin(savedSkin || (docTheme === "dark" ? "prts-dark" : "rhodes-light"), false);

    const alpha = (() => { try { return Number(globalThis.localStorage?.getItem("cmod_slab_alpha")) || 93; } catch { return 93; } })();
    const clampedAlpha = Math.min(100, Math.max(60, alpha));
    rootEl.style.setProperty("--cmod-slab-alpha", String((clampedAlpha / 100).toFixed(2)));
    const alphaRange = q("lobbyCardAlphaRange");
    if (alphaRange) alphaRange.value = String(clampedAlpha);
    setText("lobbyCardAlphaValue", `${clampedAlpha}%`);

    const offsetX = (() => { try { const v = globalThis.localStorage?.getItem("cmod_char_offset_x"); return v === null ? 10 : Number(v); } catch { return 10; } })();
    const clampedOffset = Math.min(35, Math.max(-10, Number.isFinite(offsetX) ? offsetX : 10));
    const img = q("lobbyImage");
    if (img) img.style.left = `${clampedOffset}cqw`;
    const offsetRange = q("lobbyOffsetXRange");
    if (offsetRange) offsetRange.value = String(clampedOffset);
    setText("lobbyOffsetXValue", `${clampedOffset}%`);

    const accent = (() => { try { return globalThis.localStorage?.getItem("cmod_custom_accent") || ""; } catch { return ""; } })();
    if (accent) {
      rootEl.style.setProperty("--cmod-custom-accent", accent);
      const colorInp = q("lobbyAccentColor");
      if (colorInp) colorInp.value = accent;
    }
  };

  const setLobbyBackground = (file) => {
    if (!file) return;
    const valid = /\.(png|jpe?g|webp)$/i.test(String(file.name || ""));
    if (!valid) { toast("背景图仅支持 PNG / JPG / WebP", "error", 4800); return; }
    if (file.size > 25 * 1024 * 1024) { toast("背景图超过 25 MiB，请压缩后重试", "error", 4800); return; }
    const url = URL.createObjectURL(file);
    const bgImg = q("lobbyBgImage");
    if (!bgImg) { URL.revokeObjectURL(url); return; }
    bgImg.onload = () => {
      if (bgImageURL) URL.revokeObjectURL(bgImageURL);
      bgImageURL = url;
      bgImg.hidden = false;
      setHidden("lobbyBgClearBtn", false);
      bubble(`已载入自定义大厅背景：${file.name}`);
    };
    bgImg.onerror = () => { URL.revokeObjectURL(url); toast("背景图解码失败", "error", 4800); };
    bgImg.src = url;
  };

  const setPureUiMode = (hidden) => {
    const rootEl = q("viewLobby");
    if (!rootEl) return;
    rootEl.classList.toggle("ui-hidden", Boolean(hidden));
    setHidden("lobbyRestoreUiBtn", !hidden);
    if (hidden) { setHidden("lobbyCharPopover", true); setHidden("presetsPopover", true); }
  };

  /* ---------- 事件绑定 ---------- */
  const bindLobby = () => {
    // 统一委派导航：[data-nav-view] 与 [data-jump-diag]
    if (doc?.addEventListener) {
      doc.addEventListener("click", (event) => {
        // SVG 子节点作为 event.target 时向上取到真实元素，保证按钮委托全量命中。
        const targetEl = event.target instanceof Element ? event.target : event.target?.parentElement;
        const stageBtn = targetEl?.closest?.("button[data-hw-stage]");
        if (stageBtn) {
          const stage = String(stageBtn.dataset.hwStage || "").trim();
          if (stage === "1" || stage === "2" || stage === "3") {
            event.preventDefault();
            sfx.tab();
            for (const btn of doc?.querySelectorAll?.("button[data-hw-stage]") || []) {
              btn.setAttribute("aria-pressed", String(btn === stageBtn));
            }
            stageBtn.setAttribute("aria-pressed", "true");
            const hwHost = q("viewUartIrq") || doc?.querySelector?.('[data-view-panel="uart-irq"]') || null;
            if (hwHost?.dataset) hwHost.dataset.hwStage = stage;
            return;
          }
        }
        const nav = targetEl?.closest?.("[data-nav-view]");
        if (nav) {
          event.preventDefault();
          sfx.tab();
          const targetView = nav.dataset.navView;
          const subFocus = nav.dataset.subFocus || "";
          navigateTo(targetView, { pushHistory: true, subFocus });
          const jumpDiag = nav.dataset.jumpDiag;
          if (jumpDiag && targetView === "diagnostics") {
            const tabBtn = doc.querySelector(`[data-diag-subtab="${jumpDiag}"]`);
            if (tabBtn) tabBtn.click();
          }
          return;
        }
        const skinBtn = targetEl?.closest?.("[data-skin]");
        if (skinBtn) {
          sfx.click();
          applyLobbySkin(skinBtn.dataset.skin, true);
          return;
        }
        // 点击外部关闭自定义面板、预设浮层与快捷导航栏
        const pop = q("lobbyCharPopover");
        const charTriggers = [q("lobbyCharSettingsBtn"), q("lobbyBtnStore")].filter(Boolean);
        if (pop && !pop.hidden && !pop.contains(event.target) && !charTriggers.some((trigger) => trigger.contains(event.target))) {
          setCharPopoverOpen(false);
        }
        const presetsPop = q("presetsPopover");
        const presetsTrigger = q("lobbyPresetsBtn");
        if (presetsPop && !presetsPop.hidden && !presetsPop.contains(event.target) && !(presetsTrigger && presetsTrigger.contains(event.target))) {
          setPresetsPopoverOpen(false);
        }
        const qj = q("prtsRail");
        const homeBtn = q("akHomeMenuBtn");
        if (qj && !qj.hidden && !qj.contains(event.target) && !(homeBtn && homeBtn.contains(event.target))) {
          setQuickJumpOpen(false);
        }
      });
    }

    on("akBackBtn", "click", navigateBack);
    on("akHomeMenuBtn", "click", () => {
      sfx.click();
      const qj = q("prtsRail");
      setQuickJumpOpen(Boolean(qj?.hidden));
    });
    on("akHomeMenuBtn", "dblclick", () => { sfx.back(); navigateTo("lobby"); });
    on("akSourceToggleBtn", "click", () => {
      sfx.click();
      const deck = q("sourceDeck");
      setSourceDeckOpen(Boolean(deck?.hidden));
    });
    on("quickJumpAuditBtn", "click", () => {
      sfx.click();
      setQuickJumpOpen(false);
      openAuditDrawer();
    });
    on("akDeployActionBtn", "click", runDeployDockAction);
    const sfxBtn = q("akSfxBtn");
    const syncSfxButton = () => {
      if (!sfxBtn) return;
      const onState = sfx.isEnabled();
      sfxBtn.setAttribute("aria-pressed", String(onState));
      sfxBtn.title = onState ? "PRTS 交互音效：已开启（点击静音）" : "PRTS 交互音效：已静音（点击开启）";
      sfxBtn.innerHTML = `<i class="ak-button__icon" data-lucide="${onState ? "volume-2" : "volume-x"}"></i>`;
      ctx.refreshIcons?.();
    };
    syncSfxButton();
    on("akSfxBtn", "click", () => {
      sfx.setEnabled(!sfx.isEnabled());
      syncSfxButton();
    });

    on("lobbyPickFolder", "click", () => { pickFolder(); });
    on("lobbyApplyPreset", "click", () => { applyPresetSelection(); });
    on("lobbyPresetSelect", "change", refreshPresetActions);
    on("lobbyThemeBtn", "click", () => {
      const nextDark = doc?.documentElement?.dataset?.theme !== "dark";
      applyLobbySkin(nextDark ? "prts-dark" : "rhodes-light", true);
    });
    on("lobbyCycleThemeBtn", "click", () => {
      const cur = q("viewLobby")?.dataset?.lobbySkin || "rhodes-light";
      const idx = LOBBY_SKINS.indexOf(cur);
      applyLobbySkin(LOBBY_SKINS[(idx + 1) % LOBBY_SKINS.length], true);
    });
    on("lobbyHideUiBtn", "click", () => setPureUiMode(true));
    on("lobbyRestoreUiBtn", "click", () => setPureUiMode(false));
    on("lobbyQuickRefresh", "click", () => {
      const root = String(readState().root || "").trim();
      if (root && typeof ctx.loadProject === "function") ctx.loadProject(root);
    });
    // 仓库提交：先弹出确认真实未保存改动清单；弹层缺席时回落到直接同步，保持既有行为。
    on("lobbyCommitSlab", "click", () => {
      sfx.click();
      if (openCommitModal()) return;
      if (typeof ctx.syncAll === "function") ctx.syncAll();
    });
    on("lobbyCharSettingsBtn", "click", (event) => {
      event.stopPropagation();
      sfx.click();
      setCharPopoverOpen(Boolean(q("lobbyCharPopover")?.hidden));
    });
    on("closeCharPopover", "click", () => { sfx.click(); setCharPopoverOpen(false); });
    on("lobbyBgImportBtn", "click", () => q("lobbyBgFile")?.click?.());
    on("lobbyBgFile", "change", () => setLobbyBackground(q("lobbyBgFile")?.files?.[0]));
    on("lobbyBgClearBtn", "click", () => {
      const bgImg = q("lobbyBgImage");
      const fallback = bgImg?.dataset?.defaultSrc || "";
      if (bgImg) {
        if (fallback) {
          bgImg.src = fallback;
          bgImg.hidden = false;
        } else {
          bgImg.hidden = true;
          bgImg.removeAttribute("src");
        }
      }
      if (bgImageURL) { URL.revokeObjectURL(bgImageURL); bgImageURL = null; }
      setHidden("lobbyBgClearBtn", true);
      bubble("已恢复默认大厅背景");
    });

    const alphaRange = q("lobbyCardAlphaRange");
    if (alphaRange) {
      alphaRange.addEventListener?.("input", () => {
        const val = Math.min(100, Math.max(60, Number(alphaRange.value) || 93));
        q("viewLobby")?.style?.setProperty("--cmod-slab-alpha", String((val / 100).toFixed(2)));
        setText("lobbyCardAlphaValue", `${val}%`);
        try { globalThis.localStorage?.setItem("cmod_slab_alpha", String(val)); } catch { /* ignore */ }
      });
    }
    const offsetRange = q("lobbyOffsetXRange");
    if (offsetRange) {
      offsetRange.addEventListener?.("input", () => {
        const val = Math.min(35, Math.max(-10, Number(offsetRange.value) || 10));
        const img = q("lobbyImage");
        if (img) img.style.left = `${val}cqw`;
        setText("lobbyOffsetXValue", `${val}%`);
        try { globalThis.localStorage?.setItem("cmod_char_offset_x", String(val)); } catch { /* ignore */ }
      });
    }
    const accentInp = q("lobbyAccentColor");
    if (accentInp) {
      accentInp.addEventListener?.("input", () => {
        q("viewLobby")?.style?.setProperty("--cmod-custom-accent", accentInp.value);
        try { globalThis.localStorage?.setItem("cmod_custom_accent", accentInp.value); } catch { /* ignore */ }
      });
    }
    on("lobbyAccentReset", "click", () => {
      q("viewLobby")?.style?.removeProperty("--cmod-custom-accent");
      try { globalThis.localStorage?.removeItem("cmod_custom_accent"); } catch { /* ignore */ }
      bubble("已重置主题强调色");
    });

    const stage = q("lobbyStage");
    if (stage) {
      const setDragging = (dragging) => { if (stage.classList) stage.classList.toggle("dragging", dragging); };
      for (const name of ["dragenter", "dragover"]) stage.addEventListener?.(name, (event) => { event.preventDefault(); setDragging(true); });
      for (const name of ["dragleave", "drop"]) stage.addEventListener?.(name, (event) => { event.preventDefault(); setDragging(false); });
      stage.addEventListener?.("drop", (event) => {
        const file = event.dataTransfer?.files?.[0];
        if (!file) return;
        if (!isImageFile(file)) { toast("角色图片未加载：仅支持 PNG / WebP", "error", 5200); return; }
        if (typeof ctx.setImageFile === "function") ctx.setImageFile(file);
      });
    }
    on("lobbyImportBtn", "click", () => {
      const input = q("characterFile");
      if (input && typeof input.click === "function") input.click();
      else toast("当前视图没有角色图片输入框", "warn", 4200);
    });
    const lobbyRange = q("lobbyZoomRange");
    if (lobbyRange) {
      lobbyRange.addEventListener?.("input", () => {
        const level = clampZoom(lobbyRange.value);
        const workspaceRange = q("zoomRange");
        if (workspaceRange) workspaceRange.value = String(level);
        setText("lobbyZoomValue", `${level}%`);
        try { ctx.updateCharacterZoom?.(); } catch (error) { reportFailure(error, "同步角色缩放失败"); }
      });
    }
    const lobbyToggle = q("lobbyBubbleToggle");
    if (lobbyToggle) {
      lobbyToggle.addEventListener?.("change", () => {
        const checked = Boolean(lobbyToggle.checked);
        const workspaceToggle = q("bubbleToggle");
        if (workspaceToggle) workspaceToggle.checked = checked;
        setHidden("statusBubble", !checked);
        setHidden("lobbyVoiceBox", !checked);
      });
    }
  };
  const bindDrawer = () => {
    on("openAuditDrawer", "click", openAuditDrawer);
    on("openAuditDrawerTop", "click", openAuditDrawer);
    on("lobbyQuickAuditBtn", "click", openAuditDrawer);
    on("lobbyAuditSlab", "click", openAuditDrawer);
    on("closeAuditDrawer", "click", closeAuditDrawer);
    on("btnMarkKnownGood", "click", () => { markKnownGood(); });
    on("btnRollbackKnownGood", "click", () => { rollbackKnownGood(); });
    on("btnSaveSnapshot", "click", () => { saveSnapshot(); });
    const body = q("snapshotListBody");
    if (body) {
      body.addEventListener?.("click", (event) => {
        const button = event.target?.closest?.("[data-snapshot-id]");
        if (button && body.contains(button)) rollbackSnapshot(button.dataset.snapshotId);
      });
    }
    if (typeof globalThis.addEventListener === "function") {
      globalThis.addEventListener("keydown", (event) => {
        if (event.altKey && event.key === "ArrowLeft" && currentView !== "lobby") {
          event.preventDefault();
          navigateBack();
          return;
        }
        if (event.altKey && event.key.toLowerCase() === "h" && currentView !== "lobby") {
          event.preventDefault();
          const qj = q("prtsRail");
          setQuickJumpOpen(Boolean(qj?.hidden));
          return;
        }
        if (event.key !== "Escape") return;
        const rootEl = q("viewLobby");
        if (rootEl?.classList?.contains("ui-hidden")) { setPureUiMode(false); return; }
        const qj = q("prtsRail");
        if (qj && !qj.hidden) { setQuickJumpOpen(false); return; }
        if (closeOpenOverlay()) return;
        const pop = q("lobbyCharPopover");
        if (pop && !pop.hidden) { setCharPopoverOpen(false); return; }
        const drawer = q("auditDrawer");
        if (drawer && !drawer.hidden) closeAuditDrawer();
      });
      globalThis.addEventListener("hashchange", () => navigateTo(hashView()));
      globalThis.addEventListener("pagehide", () => {
        if (bgImageURL) URL.revokeObjectURL(bgImageURL);
        depthController?.destroy?.();
        for (const handle of sphereHandles) handle?.destroy?.();
        sphereHandles.length = 0;
      });
    }
  };

  /* ---------- 指令舱事件绑定（缺失元素一律静默跳过，绝不抛出） ---------- */
  const bindCommandDeck = () => {
    // 左上 5 个系统按钮
    on("lobbyBtnSettings", "click", () => { sfx.click(); openSettingsPanel(); });
    on("closeSettingsModal", "click", () => { closeOverlay("settingsModal"); });
    on("settingsPickFolderBtn", "click", () => { sfx.click(); safeRun(pickFolder, "打开目录选择框失败"); });

    on("lobbyBtnAlerts", "click", () => { sfx.click(); openAlertsDrawer(); });
    on("closeAlertsDrawer", "click", () => { closeOverlay("alertsDrawer"); });
    const alertHost = q("alertsListBody");
    if (alertHost) {
      alertHost.addEventListener?.("click", (event) => {
        const card = event.target?.closest?.("[data-alert-view]");
        if (!card || !alertHost.contains(card)) return;
        sfx.tab();
        closeOverlay("alertsDrawer");
        navigateTo(card.dataset.alertView === "code" ? "code" : "modules");
      });
    }

    on("lobbyBtnAudit", "click", () => {
      sfx.click();
      openAuditDrawer();
      revealNode(q("auditLogBody"));
    });
    on("lobbyBtnSnapshots", "click", () => {
      sfx.click();
      openAuditDrawer();
      const note = q("snapshotNoteInput");
      if (typeof note?.focus === "function") note.focus();
    });
    on("lobbyBtnWin32", "click", () => { sfx.click(); openWin32Panel(); });
    on("closeWin32Modal", "click", () => { closeOverlay("win32Modal"); });

    // BREAKING NEWS：PRTS 终端事件流
    on("lobbyBtnEventLog", "click", () => { sfx.click(); openEventLogPanel(); });
    on("closeEventLogModal", "click", () => { closeOverlay("eventLogModal"); });
    on("eventLogSearch", "input", renderEventLog);
    on("eventLogCopyBtn", "click", () => { sfx.click(); safeRun(copyEventLog, "复制终端事件流失败"); });

    // 右上 3 组遥测计数与 + 快捷动作
    on("lobbyResMemBtn", "click", () => { sfx.tab(); openDiagnosticsSubtab("budget"); });
    on("lobbyResParamBtn", "click", () => { sfx.tab(); navigateTo("modules", { subFocus: "params" }); });
    on("lobbyQuickParamBtn", "click", () => { sfx.tab(); navigateTo("modules", { subFocus: "params" }); });
    on("lobbyResSnapBtn", "click", () => { sfx.click(); openAuditDrawer(); });
    on("lobbyQuickSnapBtn", "click", () => { sfx.confirm(); safeRun(quickSnapshot, "保存快捷快照失败"); });

    // Row 1 预设方案浮层
    on("lobbyPresetsBtn", "click", () => {
      sfx.click();
      setPresetsPopoverOpen(Boolean(q("presetsPopover")?.hidden));
    });
    on("closePresetsPopover", "click", () => { setPresetsPopoverOpen(false); });
    const presetHost = q("presetsPreviewList");
    if (presetHost) {
      presetHost.addEventListener?.("click", (event) => {
        const card = event.target?.closest?.("[data-preset-name]");
        if (!card || !presetHost.contains(card)) return;
        const select = q("lobbyPresetSelect");
        if (select) select.value = String(card.dataset.presetName || "");
        refreshPresetActions();
        setPresetsPopoverOpen(false);
        sfx.tab();
        safeRun(applyPresetSelection, "应用预选方案失败");
      });
    }

    // Row 3 STORE：皮肤 / 立绘 / 背景壁纸自定义面板
    on("lobbyBtnStore", "click", (event) => {
      event.stopPropagation();
      sfx.click();
      setCharPopoverOpen(Boolean(q("lobbyCharPopover")?.hidden));
    });

    // Row 4 仓库提交确认
    on("confirmCommitBtn", "click", () => {
      closeOverlay("commitModal");
      sfx.confirm();
      if (typeof ctx.syncAll === "function") ctx.syncAll();
    });
    on("cancelCommitBtn", "click", () => { closeOverlay("commitModal"); sfx.back(); });
  };

  bindLobby();
  bindDrawer();
  bindCommandDeck();
  const lobbyRoot = q("viewLobby");
  if (lobbyRoot) {
    try { depthController = createDashboardDepth(lobbyRoot, { maxX: 22, maxY: 12, respectReducedMotion: true }); }
    catch { /* depth is progressive enhancement */ }
  }
  applyLobbyVisualPrefs();
  mountSphereLattices();
  startClock();
  navigateTo(hashView());
  syncProject(readState().project);

  return { navigateTo, getCurrentView, syncProject, syncAssistant, syncDirty, openAuditDrawer, closeAuditDrawer, applyLobbySkin };
}