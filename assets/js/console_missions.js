/* CMod PRTS tactical terminal · Arknights mission system controller (ES2020).
 * Persists task state in localStorage and renders the four mission categories:
 * daily, project, mainline and special. All DOM access is null-guarded. */

const STORAGE_KEY = "mondy_missions_v1";
const JSON_FILENAME = "mondy_missions.json";
const DEFAULT_COVER = "./assets/mondy/welt.jpeg";
const STAMP_HIDE_MS = 1100;
const COVER_MAX_BYTES = 25 * 1024 * 1024;
const CATEGORY_LIST = Object.freeze(["daily", "project", "mainline", "special"]);
const CATEGORY_SET = new Set(CATEGORY_LIST);
const DIFFICULTY_LABELS = Object.freeze({ D1: "简单", D2: "中等", D3: "困难" });
const DIFFICULTY_KEYS = Object.freeze(["D1", "D2", "D3"]);
const LABEL_TO_DIFFICULTY = Object.freeze({ "简单": "D1", "中等": "D2", "困难": "D3" });
const MILESTONE_CODES = Object.freeze(Array.from({ length: 5 }, (_, index) => `reward set - ${String(index).padStart(3, "0")}`));
const MILESTONE_THRESHOLDS = Object.freeze([1, 2, 3, 4, 5]);
const STAMP_MARKUP = '<div class="ak-mission-stamp"><span class="ak-mission-stamp__system">Based on PRTS System</span><strong class="ak-mission-stamp__title">任务已完成</strong><span class="ak-mission-stamp__hint">PLEASE WAIT FOR NEW INSTRUCTIONS.</span></div>';
const SPECIAL_STANDBY_MARKUP = '<div class="empty-state ak-mission-empty-state"><span class="eyebrow">SPECIAL OPS // STANDBY</span><strong>特勤任务暂未开放 // SPECIAL OPS STANDBY</strong></div>';

const DEFAULT_TASK_DEFS = Object.freeze([
  Object.freeze({
    id: "daily-kinematics-note",
    category: "daily",
    title: "整理机器人运动学推导笔记",
    requirement: "把坐标系、旋转矩阵、欧拉角与四元数的符号约定和数值算例核对清楚。",
    progress: 1, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: true, claimed: false
  }),
  Object.freeze({
    id: "daily-ros2-launch",
    category: "daily",
    title: "复盘 ROS 2 launch 与包路径细节",
    requirement: "确认 FindPackageShare、robot_state_publisher 与 URDF 读取路径可稳定复现。",
    progress: 1, target: 1, difficulty: "D1", difficultyLabel: "简单", completed: true, claimed: false
  }),
  Object.freeze({
    id: "daily-rqt-params",
    category: "daily",
    title: "用 rqt_reconfigure 在线调参轮速节点",
    requirement: "将硬编码轮速替换为 ROS 2 参数，并在 RViz 验证 TF 树与运动状态。",
    progress: 1, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: true, claimed: false
  }),
  Object.freeze({
    id: "daily-weekly-review",
    category: "daily",
    title: "每周一次学习复盘",
    requirement: "分辨已经真正掌握的概念与仍需实验验证的问题，补进学习笔记。",
    progress: 0, target: 1, difficulty: "D1", difficultyLabel: "简单", completed: false, claimed: false
  }),
  Object.freeze({
    id: "daily-offline-backup",
    category: "daily",
    title: "导出并备份任务清单 JSON",
    requirement: "点击「导出 JSON」保存本地任务进度快照。",
    progress: 0, target: 1, difficulty: "D1", difficultyLabel: "简单", completed: false, claimed: false
  }),
  Object.freeze({
    id: "project-mecanum-kinematics",
    category: "project",
    title: "麦克纳姆轮底盘正/逆运动学闭环",
    requirement: "完成四轮速度关系、辊子约束推导并落地到 C 语言控制代码。",
    progress: 1, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: true, claimed: false
  }),
  Object.freeze({
    id: "project-stm32-freertos",
    category: "project",
    title: "下层 STM32 + FreeRTOS 电机与速度闭环",
    requirement: "完成编码器采样、PID 速度环与实时任务调度，保证控制周期稳定。",
    progress: 0, target: 1, difficulty: "D3", difficultyLabel: "困难", completed: false, claimed: false
  }),
  Object.freeze({
    id: "project-ros2-navigation",
    category: "project",
    title: "上层 Linux + ROS 2 定位与调度联调",
    requirement: "打通上下位机通信、里程计发布与 RViz 可视化联调。",
    progress: 0, target: 1, difficulty: "D3", difficultyLabel: "困难", completed: false, claimed: false
  }),
  Object.freeze({
    id: "project-fishbot-urdf",
    category: "project",
    title: "完善 FishBot URDF 与 setup.py 打包配置",
    requirement: "补齐 data_files 资源安装规则并完成一键 launch 验证。",
    progress: 1, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: true, claimed: false
  }),
  Object.freeze({
    id: "mainline-phase-1",
    category: "mainline",
    title: "阶段一：数学与运动学基础补完",
    requirement: "完成线性代数矩阵几何理解与机器人运动学入门系列笔记。",
    progress: 1, target: 1, difficulty: "D1", difficultyLabel: "简单", completed: true, claimed: false
  }),
  Object.freeze({
    id: "mainline-phase-2",
    category: "mainline",
    title: "阶段二：毕业设计麦克纳姆轮底盘实车联调",
    requirement: "实现 STM32 + FreeRTOS 底层闭环与 Linux + ROS 2 上层定位调度协同运行。",
    progress: 0, target: 1, difficulty: "D3", difficultyLabel: "困难", completed: false, claimed: false
  }),
  Object.freeze({
    id: "mainline-phase-3",
    category: "mainline",
    title: "阶段三：研 0 过渡 · 中国海洋大学通信工程",
    requirement: "围绕嵌入式实时系统、机器人控制与通信工程方向完成前置课题积累。",
    progress: 0, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: false, claimed: false
  }),
  Object.freeze({
    id: "mainline-phase-4",
    category: "mainline",
    title: "阶段四：持续把复杂的东西讲清楚",
    requirement: "保持「学一点，做一点，记下来」，每项实践沉淀为可复现的笔记与项目记录。",
    progress: 0, target: 1, difficulty: "D2", difficultyLabel: "中等", completed: false, claimed: false
  })
]);

let generatedIdCounter = 0;

function createDefaultTasks() {
  return DEFAULT_TASK_DEFS.map((task) => ({ ...task }));
}

function cleanText(value, maxLength) {
  if (typeof value === "string") return value.trim().slice(0, maxLength);
  if (typeof value === "number" && Number.isFinite(value)) return String(value).trim().slice(0, maxLength);
  return "";
}

function normalizeTab(value) {
  const name = String(value ?? "").trim().toLowerCase();
  return CATEGORY_SET.has(name) ? name : "daily";
}

function parsePositiveInteger(value) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 1 ? Math.floor(value) : null;
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const parsed = Number.parseInt(text, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

function parseNonNegativeInteger(value, fallback = 0) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return fallback;
  const parsed = Number.parseInt(text, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function normalizeTarget(value) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
  const text = String(value ?? "").trim();
  if (!text) return 1;
  if (/^-?\d+$/.test(text)) {
    const parsed = Number.parseInt(text, 10);
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  }
  return text.slice(0, 80);
}

function targetCount(target) {
  const parsed = parsePositiveInteger(target);
  return parsed == null ? 1 : parsed;
}

function isValidDifficultyInput(value) {
  const text = String(value ?? "").trim();
  if (!text) return false;
  if (DIFFICULTY_KEYS.includes(text.toUpperCase())) return true;
  return Object.prototype.hasOwnProperty.call(LABEL_TO_DIFFICULTY, text);
}

function normalizeDifficulty(value) {
  const text = String(value ?? "").trim();
  const upper = text.toUpperCase();
  if (DIFFICULTY_KEYS.includes(upper)) return upper;
  if (Object.prototype.hasOwnProperty.call(LABEL_TO_DIFFICULTY, text)) return LABEL_TO_DIFFICULTY[text];
  return "D1";
}

function makeTaskId(seen) {
  let id = "";
  do {
    generatedIdCounter += 1;
    id = `mission-${Date.now().toString(36)}-${generatedIdCounter.toString(36)}`;
  } while (seen && typeof seen.has === "function" && seen.has(id));
  return id;
}

function normalizeTask(raw, options = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const title = cleanText(raw.title, 160);
  if (!title) return null;
  const fallbackCategory = CATEGORY_SET.has(options.defaultCategory) ? options.defaultCategory : "daily";
  const rawCategory = String(raw.category ?? "").trim().toLowerCase();
  const category = CATEGORY_SET.has(rawCategory) ? rawCategory : fallbackCategory;
  const difficulty = normalizeDifficulty(raw.difficulty ?? raw.difficultyLabel);
  const target = normalizeTarget(raw.target);
  const max = targetCount(target);
  const claimed = raw.claimed === true;
  const completed = raw.completed === true || claimed;
  let progress = Math.min(parseNonNegativeInteger(raw.progress, 0), max);
  if (completed) progress = max;
  const seen = options.seen instanceof Set ? options.seen : null;
  let id = typeof raw.id === "string" ? raw.id.trim().slice(0, 120) : "";
  if (!id || (seen && seen.has(id))) id = makeTaskId(seen);
  if (seen) seen.add(id);
  return {
    id,
    category,
    title,
    requirement: cleanText(raw.requirement, 500),
    progress,
    target,
    difficulty,
    difficultyLabel: DIFFICULTY_LABELS[difficulty],
    completed,
    claimed
  };
}

function getStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function loadStoredTasks() {
  const store = getStorage();
  let raw = null;
  try { raw = store ? store.getItem(STORAGE_KEY) : null; } catch { raw = null; }
  if (raw == null) return { tasks: createDefaultTasks(), persist: true };
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return { tasks: createDefaultTasks(), persist: true }; }
  let list = null;
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === "object" && Array.isArray(parsed.tasks)) list = parsed.tasks;
  else if (parsed && typeof parsed === "object" && Array.isArray(parsed.items)) list = parsed.items;
  if (!Array.isArray(list)) return { tasks: createDefaultTasks(), persist: true };
  const seen = new Set();
  const loaded = [];
  for (const item of list) {
    const task = normalizeTask(item, { seen, defaultCategory: "daily" });
    if (task) loaded.push(task);
  }
  if (!loaded.length && list.length > 0) return { tasks: createDefaultTasks(), persist: true };
  return { tasks: loaded, persist: false };
}

function parseTaskListText(rawText, defaultCategory) {
  const source = String(rawText ?? "").trim();
  if (!source) return { ok: false, error: "文件内容为空" };
  let parsed;
  try { parsed = JSON.parse(source); } catch { return { ok: false, error: "文件不是有效的 JSON" }; }
  let list = null;
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === "object" && Array.isArray(parsed.tasks)) list = parsed.tasks;
  else if (parsed && typeof parsed === "object" && Array.isArray(parsed.items)) list = parsed.items;
  else return { ok: false, error: "JSON 必须是任务数组，或包含 tasks 数组的对象" };
  if (list.length > 500) return { ok: false, error: "任务数量超过 500 项上限" };
  const seen = new Set();
  const imported = [];
  const fallbackCategory = CATEGORY_SET.has(defaultCategory) ? defaultCategory : "daily";
  for (let index = 0; index < list.length; index += 1) {
    const entry = list[index];
    const position = index + 1;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, error: `第 ${position} 项不是任务对象` };
    }
    if (!cleanText(entry.title, 160)) {
      return { ok: false, error: `第 ${position} 项缺少任务标题` };
    }
    if (entry.category != null) {
      const category = String(entry.category).trim().toLowerCase();
      if (!CATEGORY_SET.has(category)) return { ok: false, error: `第 ${position} 项任务分类非法` };
    }
    if (entry.difficulty != null && !isValidDifficultyInput(entry.difficulty)) {
      return { ok: false, error: `第 ${position} 项难度等级非法（仅支持 D1 / D2 / D3）` };
    }
    if (entry.progress != null) {
      const progressText = String(entry.progress).trim();
      if (!/^\d+$/.test(progressText)) return { ok: false, error: `第 ${position} 项 progress 必须是非负整数` };
    }
    if (entry.target != null && typeof entry.target !== "string" && typeof entry.target !== "number") {
      return { ok: false, error: `第 ${position} 项 target 必须是数字或文本` };
    }
    const rawForNormalize = entry.category == null ? { ...entry, category: fallbackCategory } : entry;
    const task = normalizeTask(rawForNormalize, { seen, defaultCategory: fallbackCategory });
    if (!task) return { ok: false, error: `第 ${position} 项任务无效` };
    imported.push(task);
  }
  return { ok: true, tasks: imported };
}

function escapeText(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}

function readFileText(file) {
  if (file && typeof file.text === "function") return Promise.resolve(file.text());
  return new Promise((resolve, reject) => {
    const Reader = globalThis.FileReader;
    if (typeof Reader !== "function") {
      reject(new Error("当前环境不支持读取文件"));
      return;
    }
    const reader = new Reader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error || new Error("文件读取失败"));
    reader.readAsText(file);
  });
}

export function createMissionsController(ctx) {
  if (!ctx || typeof ctx !== "object") throw new TypeError("createMissionsController 需要终端上下文 ctx");
  const esc = typeof ctx.escapeHTML === "function" ? ctx.escapeHTML : escapeText;
  const lookup = (id) => {
    try {
      if (typeof ctx.$ === "function") {
        const node = ctx.$(id);
        if (node) return node;
      }
    } catch { /* fall back to document lookup */ }
    try { return globalThis.document?.getElementById?.(id) || null; } catch { return null; }
  };
  const q = (id) => (typeof id === "string" && id ? lookup(id) : null);
  const notify = (message, kind = "info", ms) => {
    try { ctx.toast?.(message, kind, ms); } catch { /* toast failure never blocks state changes */ }
  };
  const say = (message) => {
    try { ctx.bubble?.(message); } catch { /* bubble failure never blocks state changes */ }
  };
  const refreshIcons = () => {
    try { ctx.refreshIcons?.(); } catch { /* icon refresh is optional */ }
  };
  const setHidden = (id, hidden) => {
    const node = q(id);
    if (node) node.hidden = Boolean(hidden);
  };
  const setText = (id, value) => {
    const node = q(id);
    if (node) node.textContent = String(value ?? "");
  };

  const boundEvents = new WeakMap();
  function bindOnce(node, type, handler, key) {
    if (!node || (typeof node !== "object" && typeof node !== "function")) return;
    if (typeof node.addEventListener !== "function") return;
    let keys = boundEvents.get(node);
    if (!keys) {
      keys = new Set();
      boundEvents.set(node, keys);
    }
    const eventKey = key || type;
    if (keys.has(eventKey)) return;
    keys.add(eventKey);
    node.addEventListener(type, handler);
  }

  const loadedInitial = loadStoredTasks();
  let tasks = loadedInitial.tasks;
  let activeTab = "daily";
  let coverURL = null;
  let appliedCoverURL = null;
  let stampTimer = 0;
  let lastFocusedBeforeModal = null;
  let docKeyBound = false;
  let pageHideBound = false;

  function persistQuietly() {
    const store = getStorage();
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(tasks));
      return true;
    } catch {
      return false;
    }
  }

  function saveTasks() {
    const saved = persistQuietly();
    if (!saved) notify("任务数据已更新，但无法写入本地存储；刷新页面后可能丢失。", "warn", 5200);
    return saved;
  }

  if (loadedInitial.persist) persistQuietly();

  function isReadyTask(task) {
    if (!task || task.claimed) return false;
    return Boolean(task.completed) || task.progress >= targetCount(task.target);
  }

  function taskById(id) {
    return tasks.find((task) => task.id === id) || null;
  }

  function showStamp() {
    const overlay = q("missionStampOverlay");
    if (!overlay) return;
    const hasStamp = typeof overlay.querySelector === "function"
      ? Boolean(overlay.querySelector(".ak-mission-stamp"))
      : String(overlay.textContent || overlay.innerHTML || "").includes("任务已完成");
    if (!hasStamp) overlay.innerHTML = STAMP_MARKUP;
    if (stampTimer) {
      try { globalThis.clearTimeout?.(stampTimer); } catch { /* timer already gone */ }
      stampTimer = 0;
    }
    overlay.hidden = false;
    overlay.setAttribute?.("aria-hidden", "false");
    if (overlay.classList) {
      overlay.classList.remove("is-visible");
      void overlay.offsetWidth;
      overlay.classList.add("is-visible");
    }
    if (typeof globalThis.setTimeout === "function") {
      stampTimer = globalThis.setTimeout(() => {
        stampTimer = 0;
        hideStamp();
      }, STAMP_HIDE_MS);
    }
  }

  function hideStamp() {
    if (stampTimer) {
      try { globalThis.clearTimeout?.(stampTimer); } catch { /* timer already gone */ }
      stampTimer = 0;
    }
    const overlay = q("missionStampOverlay");
    if (!overlay) return;
    overlay.hidden = true;
    overlay.setAttribute?.("aria-hidden", "true");
    overlay.classList?.remove("is-visible");
  }

  function renderCover() {
    const image = q("missionCoverImg");
    const empty = q("missionCoverEmpty");
    const clearBtn = q("missionCoverClearBtn");
    const effectiveURL = coverURL || DEFAULT_COVER;
    if (effectiveURL) {
      if (image) {
        if (appliedCoverURL !== effectiveURL) {
          appliedCoverURL = effectiveURL;
          image.src = effectiveURL;
        }
        image.hidden = false;
      }
      if (empty) empty.hidden = true;
      if (clearBtn) {
        clearBtn.hidden = !coverURL;
        clearBtn.disabled = !coverURL;
      }
    } else {
      appliedCoverURL = null;
      if (image) {
        image.onload = null;
        image.onerror = null;
        image.hidden = true;
        image.removeAttribute?.("src");
      }
      if (empty) empty.hidden = false;
      if (clearBtn) {
        clearBtn.hidden = true;
        clearBtn.disabled = true;
      }
    }
  }

  function clearCover() {
    if (coverURL) {
      try { globalThis.URL?.revokeObjectURL?.(coverURL); } catch { /* revoke failure is non-fatal */ }
    }
    coverURL = null;
    renderCover();
    const input = q("missionCoverFile");
    if (input) input.value = "";
    notify("已清除主线任务封面", "info", 3200);
    say("主线任务封面已清除");
  }

  function handleCoverFile(file) {
    if (!file) return;
    const type = String(file.type || "").toLowerCase();
    const name = String(file.name || "");
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    const typeAllowed = !type || allowedTypes.includes(type);
    const nameAllowed = /\.(png|jpe?g|webp)$/i.test(name);
    if (!typeAllowed || (!type && !nameAllowed)) {
      notify("主线封面仅支持 PNG / JPEG / WebP 图片。", "error", 5200);
      return;
    }
    if (Number(file.size) > COVER_MAX_BYTES) {
      notify("主线封面超过 25 MiB，请压缩后重新选择。", "error", 5200);
      return;
    }
    const URL_API = globalThis.URL;
    if (!URL_API || typeof URL_API.createObjectURL !== "function") {
      notify("当前环境不支持本地封面预览。", "error", 4800);
      return;
    }
    const nextURL = URL_API.createObjectURL(file);
    if (!nextURL) {
      notify("主线封面未能创建预览地址，请重新选择图片。", "error", 4800);
      return;
    }
    if (coverURL) {
      try { URL_API.revokeObjectURL?.(coverURL); } catch { /* revoke failure is non-fatal */ }
    }
    coverURL = nextURL;
    const image = q("missionCoverImg");
    if (image) {
      image.onload = () => {
        if (coverURL === nextURL) renderCover();
      };
      image.onerror = () => {
        if (coverURL !== nextURL) return;
        try { URL_API.revokeObjectURL?.(nextURL); } catch { /* revoke failure is non-fatal */ }
        coverURL = null;
        appliedCoverURL = null;
        renderCover();
        notify("主线封面无法解码，请重新选择图片。", "error", 5200);
      };
    }
    renderCover();
    notify("已载入主线任务封面", "success", 3600);
    say(`主线任务封面已更新：${name || "本地图片"}`);
  }

  function bindTabNode(node) {
    if (!node) return;
    bindOnce(node, "click", () => {
      const name = node.dataset?.missionTab || node.getAttribute?.("data-mission-tab");
      setTab(name);
    }, "mission-tab-click");
    bindOnce(node, "keydown", (event) => {
      const key = event?.key;
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(key)) return;
      event.preventDefault?.();
      const current = CATEGORY_LIST.indexOf(activeTab);
      let nextIndex = current;
      if (key === "ArrowRight") nextIndex = (current + 1) % CATEGORY_LIST.length;
      else if (key === "ArrowLeft") nextIndex = (current - 1 + CATEGORY_LIST.length) % CATEGORY_LIST.length;
      else if (key === "Home") nextIndex = 0;
      else if (key === "End") nextIndex = CATEGORY_LIST.length - 1;
      const nextTab = CATEGORY_LIST[nextIndex];
      setTab(nextTab);
      try { globalThis.document?.querySelector?.(`[data-mission-tab="${nextTab}"]`)?.focus?.(); } catch { /* focus is optional */ }
    }, "mission-tab-key");
  }

  function renderTabs() {
    const doc = globalThis.document;
    if (doc?.querySelectorAll) {
      try {
        for (const node of doc.querySelectorAll("[data-mission-tab]")) {
          const name = normalizeTab(node?.dataset?.missionTab || node?.getAttribute?.("data-mission-tab"));
          const selected = name === activeTab;
          node.setAttribute?.("aria-selected", String(selected));
          if (node.classList) {
            node.classList.toggle("is-active", selected);
            node.classList.toggle("active", selected);
          }
          if ("tabIndex" in node) node.tabIndex = selected ? 0 : -1;
          bindTabNode(node);
        }
      } catch { /* document lookup is optional */ }
    }
    const isStandard = activeTab === "daily" || activeTab === "project";
    setHidden("missionStandardLayout", !isStandard);
    setHidden("missionMainlineLayout", activeTab !== "mainline");
    setHidden("missionSpecialLayout", activeTab !== "special");
  }

  function renderMilestones() {
    const host = q("missionMilestoneList");
    if (!host) return;
    const category = activeTab === "project" ? "project" : "daily";
    const list = tasks.filter((task) => task.category === category);
    const claimedCount = list.filter((task) => task.claimed).length;
    host.setAttribute?.("role", "list");
    host.innerHTML = MILESTONE_CODES.map((code, index) => {
      const threshold = MILESTONE_THRESHOLDS[index];
      const reached = claimedCount >= threshold;
      const activePips = reached ? 3 : (claimedCount > 0 ? Math.min(2, Math.ceil((claimedCount / threshold) * 3)) : 0);
      const pips = [0, 1, 2].map((pipIndex) => {
        const active = pipIndex < activePips;
        return `<span class="ak-mission-pip ak-mission-milestone__pip${active ? " is-active is-filled" : ""}" data-milestone-pip="${pipIndex}"${active ? "" : ' style="opacity:0.28"'}></span>`;
      }).join("");
      const stamp = reached
        ? '<span class="ak-mission-milestone__stamp" data-milestone-stamp>已完成</span>'
        : "";
      return `<article class="ak-mission-milestone ${reached ? "is-done is-complete is-claimed" : "is-pending"}" role="listitem" data-mission-milestone="${index}" data-milestone-code="${esc(code)}" data-milestone-threshold="${threshold}" data-reached="${reached}">
        <div class="ak-mission-milestone__head">
          <span class="ak-mission-milestone__code ak-mission-milestone__label numeric">${esc(code)}</span>
          <span class="ak-mission-milestone__pips" aria-hidden="true">${pips}</span>
        </div>
        <span class="ak-mission-reward ak-mission-milestone__reward" style="grid-column:1 / -1;justify-self:start">阶段奖励 · PHASE ${String(index + 1).padStart(2, "0")}</span>
        <div class="ak-mission-milestone__foot" style="grid-column:1 / -1;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="ak-mission-milestone__condition">完成 ${threshold} 项任务解锁</span>
          <span class="ak-mission-milestone__progress numeric">${Math.min(claimedCount, threshold)} / ${threshold}</span>
          ${stamp}
        </div>
      </article>`;
    }).join("");
  }

  function renderReadyBanner() {
    const category = activeTab === "project" ? "project" : "daily";
    const list = tasks.filter((task) => task.category === category);
    const ready = list.filter(isReadyTask);
    const claimedCount = list.filter((task) => task.claimed).length;
    const completedCount = list.filter((task) => task.completed || task.claimed).length;
    const banner = q("missionReadyBanner");
    const button = q("missionClaimAllBtn");
    const text = q("missionReadyText");
    if (banner?.classList) {
      banner.classList.toggle("is-ready", ready.length > 0);
      banner.classList.toggle("has-ready", ready.length > 0);
      banner.classList.toggle("is-complete", list.length > 0 && list.every((task) => task.claimed));
    }
    if (button) {
      button.disabled = false;
      button.setAttribute?.("aria-label", ready.length ? `收集 ${ready.length} 项已完成任务` : "全部标记完成当前分类任务");
      button.setAttribute?.("title", "全部标记完成并收集当前分类任务");
      if (!String(button.textContent || "").trim()) button.textContent = "收集全部";
    }
    if (text) {
      if (!list.length) text.textContent = "当前分类暂无任务，点击「新增任务」添加";
      else if (ready.length > 0) text.textContent = `${ready.length} 项任务可收集 · 已完成 ${completedCount} / ${list.length}`;
      else if (list.every((task) => task.claimed)) text.textContent = `本分类任务已全部完成 · ${claimedCount} / ${list.length}`;
      else text.textContent = `已完成 ${claimedCount} / ${list.length} 项 · 完成任务后解锁左侧里程碑`;
    }
  }

  function renderTaskRow(task, options = {}) {
    const max = targetCount(task.target);
    const progress = Math.min(Math.max(parseNonNegativeInteger(task.progress, 0), 0), max);
    const ready = isReadyTask(task);
    const difficulty = normalizeDifficulty(task.difficulty);
    const difficultyLabel = DIFFICULTY_LABELS[difficulty];
    const stateText = task.claimed ? "已领取" : task.completed ? "已完成" : ready ? "待领取" : "进行中";
    const actionLabel = task.claimed ? "已完成" : ready ? "领取" : "完成";
    const displayTarget = typeof task.target === "string" ? task.target : String(task.target ?? 1);
    const title = esc(task.title);
    const requirement = esc(task.requirement || "未填写完成条件");
    const classes = [
      "ak-mission-row",
      "ak-mission-task",
      options.mainline ? "ak-mission-roadmap-item ak-mission-mainline-item" : "",
      task.completed ? "is-completed is-done" : "",
      task.claimed ? "is-claimed" : "",
      ready ? "is-ready" : ""
    ].filter(Boolean).join(" ");
    return `<article class="${classes}" role="listitem" data-task-id="${esc(task.id)}" data-mission-id="${esc(task.id)}" data-task-category="${esc(task.category)}" data-task-state="${task.claimed ? "claimed" : task.completed ? "completed" : "active"}" data-task-completed="${task.completed}" data-task-claimed="${task.claimed}" data-claimed="${task.claimed}" data-difficulty="${difficulty}" data-progress="${progress}" data-target="${esc(displayTarget)}">
      <span class="ak-mission-task__diff diff-${difficulty}" data-task-difficulty>${difficulty} · ${esc(difficultyLabel)}</span>
      <div class="ak-mission-row__body ak-mission-task__body">
        <strong class="ak-mission-title ak-mission-task__title">${title}</strong>
        <span class="ak-mission-requirement ak-mission-task__requirement" style="max-width:100%;white-space:normal;overflow-wrap:anywhere;justify-content:flex-start;line-height:1.35;text-align:left">${requirement}</span>
        <div class="ak-mission-row__meta" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="ak-mission-task__progress numeric" data-task-progress>进度 ${progress} / ${esc(displayTarget)}</span>
          <span class="ak-mission-task__state">${stateText}</span>
          <span class="ak-mission-row__tools" style="display:inline-flex;align-items:center;gap:4px;margin-left:auto">
            <button type="button" class="ak-button ak-button--outline ak-mission-edit ak-mission-task__edit" data-mission-action="edit" data-task-id="${esc(task.id)}" title="编辑任务" aria-label="编辑任务：${title}">✎</button>
            <button type="button" class="ak-button ak-button--outline ak-mission-delete ak-mission-task__delete" data-mission-action="delete" data-task-id="${esc(task.id)}" title="删除任务" aria-label="删除任务：${title}">×</button>
          </span>
        </div>
      </div>
      <button type="button" class="ak-button ak-button--action ak-mission-action ak-mission-task__action" data-mission-action="advance" data-task-id="${esc(task.id)}" aria-label="${actionLabel}：${title}" ${task.claimed ? "disabled" : ""}>${actionLabel}</button>
    </article>`;
  }

  function handleTaskListClick(event) {
    const eventTarget = event?.target || null;
    const element = eventTarget && typeof eventTarget.closest === "function" ? eventTarget : eventTarget?.parentElement;
    const button = element?.closest?.("[data-mission-action]");
    if (!button) return;
    const action = String(button.dataset?.missionAction || button.getAttribute?.("data-mission-action") || "");
    const row = button.closest?.("[data-task-id]");
    const taskId = String(button.dataset?.taskId || button.getAttribute?.("data-task-id") || row?.dataset?.taskId || row?.getAttribute?.("data-task-id") || "");
    if (!taskId || !action) return;
    if (action === "advance") advanceTask(taskId);
    else if (action === "edit") {
      const task = taskById(taskId);
      if (task) openEditModal(task);
    } else if (action === "delete") deleteTask(taskId);
  }

  function bindTaskDelegation(host) {
    bindOnce(host, "click", handleTaskListClick, "mission-task-delegation");
  }

  function renderStandard() {
    renderMilestones();
    renderReadyBanner();
    const host = q("missionTaskList");
    if (!host) return;
    host.setAttribute?.("role", "list");
    const category = activeTab === "project" ? "project" : "daily";
    const list = tasks.filter((task) => task.category === category);
    if (!list.length) {
      host.innerHTML = '<div class="empty-state ak-mission-empty-state"><strong>NO MISSIONS</strong><span>当前分类暂无任务，点击「新增任务」创建自定义任务。</span></div>';
    } else {
      host.innerHTML = list.map((task) => renderTaskRow(task)).join("");
    }
    bindTaskDelegation(host);
  }

  function renderMainline() {
    const side = q("missionMainlineSummary");
    const list = tasks.filter((task) => task.category === "mainline");
    const done = list.filter((task) => task.completed || task.claimed).length;
    const activeIndex = list.findIndex((task) => !(task.completed || task.claimed));
    const active = activeIndex >= 0 ? list[activeIndex] : null;
    const percent = list.length ? Math.round((done / list.length) * 100) : 0;
    if (side) {
      if (!list.length) {
        side.innerHTML = '<span class="eyebrow">MAINLINE // ACTIVE MILESTONE</span><strong class="ak-mission-mainline-summary__title">暂无主线任务</strong><p class="ak-mission-mainline-summary__desc">当前没有主线里程碑，可在主线任务页点击「新增任务」规划长期路线。</p>';
      } else if (active) {
        side.innerHTML = `<div class="ak-mission-mainline-summary__meta" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="eyebrow">MAINLINE // ACTIVE MILESTONE</span><span class="numeric">阶段 ${String(activeIndex + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}</span></div>
          <strong class="ak-mission-mainline-summary__title">${esc(active.title)}</strong>
          <p class="ak-mission-mainline-summary__desc">${esc(active.requirement || "完成该阶段目标并领取里程碑。")}</p>
          <div class="ak-mission-task__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${done}" aria-label="主线进度" style="height:4px;background:rgba(255,255,255,0.14);overflow:hidden"><span class="ak-mission-task__bar-fill" style="display:block;height:100%;width:${percent}%;background:#00a8e8"></span></div>
          <span class="ak-mission-mainline-summary__progress numeric" data-mainline-progress>已完成 ${done} / ${list.length} 阶段</span>`;
      } else {
        side.innerHTML = `<div class="ak-mission-mainline-summary__meta" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="eyebrow">MAINLINE // ACTIVE MILESTONE</span><span class="numeric">${String(list.length).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}</span></div>
          <strong class="ak-mission-mainline-summary__title">主线阶段已全部完成</strong>
          <p class="ak-mission-mainline-summary__desc">所有长期里程碑均已领取，可继续新增后续主线阶段。</p>
          <div class="ak-mission-task__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${done}" aria-label="主线进度" style="height:4px;background:rgba(255,255,255,0.14);overflow:hidden"><span class="ak-mission-task__bar-fill" style="display:block;height:100%;width:100%;background:#00a8e8"></span></div>
          <span class="ak-mission-mainline-summary__progress numeric" data-mainline-progress>已完成 ${done} / ${list.length} 阶段</span>`;
      }
    }
    const host = q("missionMainlineList");
    if (!host) return;
    host.setAttribute?.("role", "list");
    if (!list.length) {
      host.innerHTML = '<div class="empty-state ak-mission-empty-state"><strong>ROADMAP EMPTY</strong><span>暂无主线里程碑，点击「新增任务」添加阶段目标。</span></div>';
    } else {
      host.innerHTML = list.map((task) => renderTaskRow(task, { mainline: true })).join("");
    }
    bindTaskDelegation(host);
  }

  function renderSpecial() {
    const host = q("missionSpecialLayout");
    if (!host) return;
    const list = tasks.filter((task) => task.category === "special");
    if (!list.length) {
      if (!String(host.textContent || "").includes("特勤任务暂未开放")) host.innerHTML = SPECIAL_STANDBY_MARKUP;
      bindTaskDelegation(host);
      return;
    }
    host.innerHTML = `<div class="empty-state ak-mission-empty-state"><span class="eyebrow">SPECIAL OPS // ACTIVE</span><strong>特勤任务已启用 · ${list.length} 项</strong></div>
      <div class="ak-mission-list" role="list" data-mission-special-list>${list.map((task) => renderTaskRow(task)).join("")}</div>`;
    bindTaskDelegation(host);
    const listHost = typeof host.querySelector === "function" ? host.querySelector("[data-mission-special-list]") : null;
    if (listHost) bindTaskDelegation(listHost);
  }

  function openEditModal(task = null) {
    const modal = q("missionEditModal");
    if (!modal) {
      notify("当前页面缺少任务编辑弹窗。", "warn", 4200);
      return;
    }
    try { lastFocusedBeforeModal = globalThis.document?.activeElement || null; } catch { lastFocusedBeforeModal = null; }
    const heading = q("missionEditHeading");
    if (heading) heading.textContent = task ? "编辑任务" : "新增任务";
    const idInput = q("missionEditId");
    const titleInput = q("missionEditTitle");
    const reqInput = q("missionEditReq");
    const targetInput = q("missionEditTarget");
    const diffInput = q("missionEditDiff");
    if (idInput) idInput.value = task ? task.id : "";
    if (titleInput) titleInput.value = task ? task.title : "";
    if (reqInput) reqInput.value = task ? task.requirement : "";
    if (targetInput) targetInput.value = task ? String(task.target ?? 1) : "1";
    if (diffInput) diffInput.value = task ? normalizeDifficulty(task.difficulty) : "D1";
    modal.hidden = false;
    modal.setAttribute?.("aria-hidden", "false");
    modal.classList?.add("is-open");
    if (titleInput && typeof titleInput.focus === "function") {
      try { titleInput.focus(); } catch { /* focus is optional */ }
    }
    refreshIcons();
  }

  function closeEditModal() {
    const modal = q("missionEditModal");
    if (modal) {
      modal.hidden = true;
      modal.setAttribute?.("aria-hidden", "true");
      modal.classList?.remove("is-open");
    }
    const form = q("missionEditForm");
    if (form && typeof form.reset === "function") {
      try { form.reset(); } catch { /* reset is non-critical */ }
    }
    const idInput = q("missionEditId");
    if (idInput) idInput.value = "";
    const previousFocus = lastFocusedBeforeModal;
    lastFocusedBeforeModal = null;
    if (previousFocus && typeof previousFocus.focus === "function") {
      try { previousFocus.focus(); } catch { /* focus return is optional */ }
    }
  }

  function handleEditSubmit(event) {
    event?.preventDefault?.();
    const idInput = q("missionEditId");
    const titleInput = q("missionEditTitle");
    const reqInput = q("missionEditReq");
    const targetInput = q("missionEditTarget");
    const diffInput = q("missionEditDiff");
    const title = cleanText(titleInput?.value, 160);
    if (!title) {
      notify("任务标题不能为空，请先填写标题。", "error", 4200);
      if (titleInput && typeof titleInput.focus === "function") {
        try { titleInput.focus(); } catch { /* focus is optional */ }
      }
      return;
    }
    const requirement = cleanText(reqInput?.value, 500);
    const target = normalizeTarget(targetInput?.value);
    const difficulty = normalizeDifficulty(diffInput?.value);
    const difficultyLabel = DIFFICULTY_LABELS[difficulty];
    const editId = String(idInput?.value || "").trim();
    let updated = null;
    if (editId) {
      updated = taskById(editId);
      if (!updated) {
        notify("未找到要编辑的任务，可能已被删除。", "error", 4400);
        closeEditModal();
        render();
        return;
      }
      updated.title = title;
      updated.requirement = requirement;
      updated.target = target;
      updated.difficulty = difficulty;
      updated.difficultyLabel = difficultyLabel;
      const max = targetCount(target);
      updated.progress = Math.min(parseNonNegativeInteger(updated.progress, 0), max);
      if (updated.completed || updated.claimed) updated.progress = max;
    } else {
      const category = CATEGORY_SET.has(activeTab) ? activeTab : "daily";
      const seen = new Set(tasks.map((task) => task.id));
      tasks.push({
        id: makeTaskId(seen),
        category,
        title,
        requirement,
        progress: 0,
        target,
        difficulty,
        difficultyLabel,
        completed: false,
        claimed: false
      });
    }
    saveTasks();
    closeEditModal();
    render();
    if (updated) {
      notify(`任务已更新：${title}`, "success", 3800);
      say("任务配置已更新");
    } else {
      notify(`已新增任务：${title}`, "success", 3800);
      say("已新增任务");
    }
  }

  function deleteTask(id) {
    const index = tasks.findIndex((task) => task.id === id);
    if (index < 0) return;
    const [removed] = tasks.splice(index, 1);
    const modal = q("missionEditModal");
    const editId = String(q("missionEditId")?.value || "");
    if (modal && !modal.hidden && editId === id) closeEditModal();
    saveTasks();
    render();
    notify(`已删除任务：${removed.title}`, "info", 3600);
    say(`已删除任务：${removed.title}`);
  }

  function advanceTask(id) {
    const task = taskById(id);
    if (!task) return;
    if (task.claimed) {
      notify("该任务已完成并领取。", "info", 3200);
      return;
    }
    const max = targetCount(task.target);
    const currentProgress = parseNonNegativeInteger(task.progress, 0);
    let claimedNow = false;
    if (task.completed) {
      task.completed = true;
      task.claimed = true;
      task.progress = max;
      claimedNow = true;
    } else if (currentProgress < max) {
      task.progress = Math.min(max, currentProgress + 1);
      if (task.progress >= max) {
        task.completed = true;
        task.claimed = true;
        claimedNow = true;
      }
    } else {
      task.progress = max;
      task.completed = true;
      task.claimed = true;
      claimedNow = true;
    }
    if (claimedNow) {
      task.progress = max;
      task.completed = true;
      task.claimed = true;
    }
    saveTasks();
    render();
    if (claimedNow) {
      showStamp();
      notify(`任务已完成：${task.title}`, "success", 4200);
      say(`任务已完成并领取：${task.title}`);
    } else {
      notify(`任务进度已推进：${task.progress} / ${max}`, "info", 3200);
      say(`任务进度 ${task.progress} / ${max}：${task.title}`);
    }
  }

  function claimAllTasks() {
    const category = activeTab;
    let changed = 0;
    const list = tasks.filter((task) => task.category === category);
    const unclaimed = list.filter((task) => !task.claimed);
    const ready = unclaimed.filter((task) => task.completed || parseNonNegativeInteger(task.progress, 0) >= targetCount(task.target));
    const targets = ready.length ? ready : unclaimed;
    for (const task of targets) {
      const max = targetCount(task.target);
      task.progress = max;
      task.completed = true;
      task.claimed = true;
      changed += 1;
    }
    if (changed > 0) saveTasks();
    render();
    showStamp();
    if (changed > 0) {
      notify(`已收集 ${changed} 项任务`, "success", 4200);
      say(`已收集 ${changed} 项任务`);
    } else {
      notify("当前分类暂无可收集的任务", "info", 3400);
      say("当前分类暂无可收集的任务");
    }
  }

  function resetAllTasks() {
    const message = "确定重置所有任务为项目初始默认任务？当前自定义任务、进度与领取状态将被清空。";
    let confirmed = true;
    try {
      if (typeof globalThis.confirm === "function") confirmed = Boolean(globalThis.confirm(message));
    } catch {
      confirmed = false;
    }
    if (!confirmed) {
      notify("已取消重置任务。", "info", 2800);
      return;
    }
    tasks = createDefaultTasks();
    saveTasks();
    closeEditModal();
    hideStamp();
    render();
    notify("已恢复默认任务清单", "success", 3800);
    say("任务清单已重置为项目初始状态");
  }

  function triggerDownload(content) {
    const doc = globalThis.document;
    const BlobCtor = globalThis.Blob;
    const URL_API = globalThis.URL;
    if (!doc || typeof doc.createElement !== "function" || !doc.body) return false;
    if (typeof BlobCtor !== "function" || !URL_API || typeof URL_API.createObjectURL !== "function") return false;
    let objectURL = "";
    try {
      const blob = new BlobCtor([content], { type: "application/json;charset=utf-8" });
      objectURL = URL_API.createObjectURL(blob);
      if (!objectURL) return false;
      const anchor = doc.createElement("a");
      anchor.href = objectURL;
      anchor.download = JSON_FILENAME;
      anchor.style.display = "none";
      doc.body.appendChild(anchor);
      if (typeof anchor.click === "function") anchor.click();
      anchor.remove();
      return true;
    } catch {
      return false;
    } finally {
      if (objectURL) {
        const revoke = () => {
          try { URL_API.revokeObjectURL?.(objectURL); } catch { /* revoke failure is non-fatal */ }
        };
        if (typeof globalThis.setTimeout === "function") globalThis.setTimeout(revoke, 1000);
        else revoke();
      }
    }
  }

  function exportTasks() {
    const json = JSON.stringify(tasks, null, 2);
    let downloaded = false;
    try { downloaded = triggerDownload(json); } catch { downloaded = false; }
    const clipboard = globalThis.navigator?.clipboard;
    const hasClipboard = typeof clipboard?.writeText === "function";
    if (hasClipboard) {
      Promise.resolve()
        .then(() => clipboard.writeText(json))
        .then(() => {
          if (!downloaded) {
            notify("已复制任务 JSON 到剪贴板", "success", 3600);
            say("任务 JSON 已复制到剪贴板");
          }
        })
        .catch(() => {
          if (!downloaded) notify("导出任务失败：文件下载与剪贴板均不可用。", "error", 4800);
        });
    }
    if (downloaded) {
      notify(`已导出 ${JSON_FILENAME}`, "success", 3600);
      say("任务清单已导出");
    } else if (!hasClipboard) {
      notify("导出任务失败：当前环境不支持文件下载或剪贴板。", "error", 4800);
    }
  }

  async function importTaskFile(file) {
    let text = "";
    try {
      text = await readFileText(file);
    } catch (error) {
      notify(`导入任务失败：${error?.message || error}`, "error", 5600);
      return false;
    }
    const result = parseTaskListText(text, activeTab);
    if (!result.ok) {
      notify(`导入任务失败：${result.error}`, "error", 6000);
      return false;
    }
    tasks = result.tasks;
    saveTasks();
    closeEditModal();
    hideStamp();
    render();
    notify(`已导入 ${tasks.length} 项任务`, "success", 4200);
    say(`任务清单已导入：${tasks.length} 项`);
    return true;
  }

  function bindDocumentEvents() {
    const doc = globalThis.document;
    if (docKeyBound || !doc || typeof doc.addEventListener !== "function") return;
    docKeyBound = true;
    doc.addEventListener("keydown", (event) => {
      if (event?.key !== "Escape") return;
      const modal = q("missionEditModal");
      if (modal && !modal.hidden) {
        event.preventDefault?.();
        closeEditModal();
        return;
      }
      const overlay = q("missionStampOverlay");
      if (overlay && !overlay.hidden) {
        event.preventDefault?.();
        hideStamp();
      }
    });
  }

  function bindPageHide() {
    if (pageHideBound || typeof globalThis.addEventListener !== "function") return;
    pageHideBound = true;
    globalThis.addEventListener("pagehide", () => {
      if (stampTimer) {
        try { globalThis.clearTimeout?.(stampTimer); } catch { /* timer already gone */ }
        stampTimer = 0;
      }
      if (coverURL) {
        try { globalThis.URL?.revokeObjectURL?.(coverURL); } catch { /* revoke failure is non-fatal */ }
        coverURL = null;
      }
    });
  }

  function bindStatic() {
    const doc = globalThis.document;
    if (doc?.querySelectorAll) {
      try {
        for (const node of doc.querySelectorAll("[data-mission-tab]")) bindTabNode(node);
      } catch { /* document lookup is optional */ }
    }
    bindOnce(q("missionAddBtn"), "click", () => openEditModal(null), "mission-add");
    bindOnce(q("missionExportBtn"), "click", () => exportTasks(), "mission-export");
    bindOnce(q("missionImportBtn"), "click", () => {
      const input = q("missionImportFile");
      if (input && typeof input.click === "function") input.click();
      else notify("当前页面缺少任务 JSON 文件输入框。", "warn", 4200);
    }, "mission-import-open");
    bindOnce(q("missionImportFile"), "change", (event) => {
      const input = event?.target || q("missionImportFile");
      const file = input?.files?.[0];
      if (!file) return;
      Promise.resolve(importTaskFile(file))
        .catch((error) => notify(`导入任务失败：${error?.message || error}`, "error", 6000))
        .finally(() => {
          try { if (input) input.value = ""; } catch { /* resetting file input is optional */ }
        });
    }, "mission-import-change");
    bindOnce(q("missionResetBtn"), "click", () => resetAllTasks(), "mission-reset");
    bindOnce(q("missionClaimAllBtn"), "click", () => claimAllTasks(), "mission-claim-all");
    bindOnce(q("missionEditForm"), "submit", handleEditSubmit, "mission-edit-submit");
    bindOnce(q("closeMissionEditModal"), "click", () => closeEditModal(), "mission-modal-close");
    bindOnce(q("cancelMissionEditBtn"), "click", () => closeEditModal(), "mission-modal-cancel");
    bindOnce(q("missionEditModal"), "click", (event) => {
      if (event?.target && event?.currentTarget && event.target === event.currentTarget) closeEditModal();
    }, "mission-modal-backdrop");
    bindOnce(q("missionStampOverlay"), "click", () => hideStamp(), "mission-stamp-click");
    bindOnce(q("missionCoverUploadBtn"), "click", () => {
      const input = q("missionCoverFile");
      if (input && typeof input.click === "function") {
        try { input.value = ""; } catch { /* resetting file input is optional */ }
        input.click();
      } else {
        notify("当前页面缺少主线封面上传输入框。", "warn", 4200);
      }
    }, "mission-cover-upload");
    bindOnce(q("missionCoverClearBtn"), "click", () => clearCover(), "mission-cover-clear");
    bindOnce(q("missionCoverFile"), "change", (event) => {
      const input = event?.target || q("missionCoverFile");
      const file = input?.files?.[0];
      if (!file) return;
      handleCoverFile(file);
      try { if (input) input.value = ""; } catch { /* resetting file input is optional */ }
    }, "mission-cover-change");
    bindTaskDelegation(q("missionTaskList"));
    bindTaskDelegation(q("missionMainlineList"));
  }

  function applyLayoutClasses() {
    const doc = globalThis.document;
    if (!doc || typeof doc.querySelector !== "function") return;
    const add = (selector, classNames) => {
      try {
        const node = doc.querySelector(selector);
        if (node && node.classList) {
          for (const name of classNames) node.classList.add(name);
        }
      } catch { /* layout class attachment is optional */ }
    };
    add(".ak-mission-topbar", ["ak-mission-header"]);
    add(".ak-mission-channel-actions", ["ak-mission-actions"]);
    add("#missionStandardLayout > .ak-mission-main", ["ak-mission-standard-main"]);
    add("#missionMainlineLayout .ak-mission-cover-frame", ["ak-mission-mainline-cover"]);
    add(".ak-mission-special-standby .ak-mission-empty-state", ["empty-state"]);
    const mainlineList = q("missionMainlineList");
    if (mainlineList && mainlineList.classList) mainlineList.classList.add("ak-mission-roadmap-list");
  }

  function render() {
    bindDocumentEvents();
    applyLayoutClasses();
    bindStatic();
    renderTabs();
    renderCover();
    if (activeTab === "mainline") renderMainline();
    else if (activeTab === "special") renderSpecial();
    else renderStandard();
    refreshIcons();
  }

  function setTab(tabName) {
    activeTab = normalizeTab(tabName);
    render();
    return activeTab;
  }

  bindDocumentEvents();
  bindPageHide();
  render();

  return { render, setTab };
}
