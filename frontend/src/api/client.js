import { API_BASE } from "../config.js";
import { authHeaders } from "../session.js";

export { API_BASE };

export class ApiError extends Error {
  constructor(message, { status, code, detail } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

async function request(path, options = {}) {
  const { silent = false, ...fetchOptions } = options;
  void silent;
  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
      ...(fetchOptions.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw errorFromResponse(res, data);
  return { data, res };
}

export async function api(path, options = {}) {
  return (await request(path, options)).data;
}

/**
 * Load one page of a list endpoint.
 * Returns { data, total, page, pageSize, pages }; total comes from the X-Total-Count header.
 */
export async function apiPage(path, { page = 1, pageSize = 25, ...options } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const sep = path.includes("?") ? "&" : "?";
  const { data, res } = await request(`${path}${sep}limit=${pageSize}&offset=${(safePage - 1) * pageSize}`, options);
  const header = Number(res.headers.get("X-Total-Count"));
  const count = Array.isArray(data) ? data.length : 0;
  const total = Number.isFinite(header) && res.headers.has("X-Total-Count") ? header : (safePage - 1) * pageSize + count;
  return { data, total, page: safePage, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export function errorFromResponse(res, data) {
  const detail = data?.detail ?? data;
  const code = detail && typeof detail === "object" ? detail.error : undefined;
  return new ApiError(formatErrorDetail(detail, res), {
    status: res.status,
    code,
    detail,
  });
}

function formatErrorDetail(detail, res) {
  if (Array.isArray(detail)) {
    return detail.map((d) => (d.msg || String(d)).replace(/^Value error, /, "")).join(", ");
  }
  if (typeof detail === "string" && detail) return detail;
  if (detail && typeof detail === "object") {
    return detail.message || detail.error || "Request failed";
  }
  if (res.status >= 500) return "The server had a problem. Try again in a moment.";
  return res.statusText || "Request failed";
}
