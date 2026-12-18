/* 静态数据适配层（Static Data Adapter）
 * 把原控制台里的 apiGet / apiPost 映射到静态 JSON 与浏览器 localStorage。
 * 设计原则：
 *   1. 只放行白名单端点，未知端点直接抛出明确错误，绝不返回空对象冒充成功；
 *   2. 读取使用静态文件（相对页面路径），写入只落在浏览器本地；
 *   3. 不发起任何 /api/* 网络请求，纯静态托管（GitHub Pages / Vercel 等）可直接运行。 */

const STATIC_ENDPOINTS = Object.freeze({
  "/api/project": "./data/site.json",
  "/api/mondy": "./data/mondy-content.json"
});

const STORAGE_PREFIX = "cmod_static_api:";

/* 把任意相对/绝对路径解析成 pathname，便于匹配 /api/* 白名单键。 */
export function endpointName(path) {
  const raw = String(path ?? "").trim();
  try {
    const base = globalThis.location?.href || "http://localhost/";
    return new URL(raw, base).pathname.replace(/\/+$/, "") || "/";
  } catch {
    return raw.split("?")[0].replace(/\/+$/, "") || "/";
  }
}

export function hasStaticEndpoint(path) {
  return Object.prototype.hasOwnProperty.call(STATIC_ENDPOINTS, endpointName(path));
}

/* 读取静态 JSON：未知端点抛错，HTTP 失败抛错，解析失败抛错。 */
export async function apiGet(path) {
  const name = endpointName(path);
  const file = STATIC_ENDPOINTS[name];
  if (!file) throw new Error(`静态站点未配置端点：${name}`);
  const response = await fetch(file, {
    cache: "no-store",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error(`读取 ${file} 失败（HTTP ${response.status}）`);
  try {
    return await response.json();
  } catch {
    throw new Error(`静态数据 ${file} 不是合法的 JSON`);
  }
}

/* 写入只保存在浏览器本地，方便朋友体验“保存”交互而不依赖后端。 */
export async function apiPost(path, body) {
  const name = endpointName(path);
  const record = {
    ...(body && typeof body === "object" ? body : {}),
    updatedAt: new Date().toISOString()
  };
  let persisted = false;
  try {
    const store = globalThis.localStorage;
    if (store) {
      store.setItem(`${STORAGE_PREFIX}${name}`, JSON.stringify(record));
      persisted = true;
    }
  } catch {
    persisted = false;
  }
  return { ok: true, persisted, ...record };
}

export function readLocalRecord(path) {
  const name = endpointName(path);
  try {
    const raw = globalThis.localStorage?.getItem(`${STORAGE_PREFIX}${name}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearLocalRecord(path) {
  const name = endpointName(path);
  try {
    globalThis.localStorage?.removeItem(`${STORAGE_PREFIX}${name}`);
    return true;
  } catch {
    return false;
  }
}
