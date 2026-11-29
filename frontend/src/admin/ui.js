// Shared building blocks for the admin pages: escaping, badges, tables, dialogs, toasts.

import { escapeHtml, formatBytes, timeAgo } from "../utils/format.js";
import { pageHref, pagerHtml } from "../ui/pager.js";
import { adminApi } from "./api.js";

export { formatBytes, timeAgo };

export function h(value) {
  return escapeHtml(String(value ?? ""));
}

export function num(value) {
  return h(Number(value || 0).toLocaleString());
}

export function fullDate(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

/** "3 min ago" with the exact time on hover. */
export function when(value, fallback = "—") {
  if (!value) return `<span class="text-slate-400">${h(fallback)}</span>`;
  return `<span class="whitespace-nowrap" title="${h(fullDate(value))}">${h(timeAgo(value))}</span>`;
}

export function formatMs(ms) {
  const value = Number(ms || 0);
  if (!value) return "—";
  if (value < 1000) return `${value} ms`;
  return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)} s`;
}

// ---------- Badges ----------

const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  red: "bg-rose-50 text-rose-700 ring-rose-600/15",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/15",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/15",
};

export function badge(text, tone = "slate") {
  return `<span class="admin-badge ring-1 ring-inset ${TONES[tone] || TONES.slate}">${h(text)}</span>`;
}

const STATUS = {
  active: ["Active", "green"],
  disabled: ["Disabled", "slate"],
  locked: ["Locked", "amber"],
  deleted: ["Deleted", "red"],
  pending: ["Pending", "amber"],
  approved: ["Approved", "green"],
  rejected: ["Rejected", "red"],
  queued: ["Queued", "amber"],
  running: ["Running", "blue"],
  succeeded: ["Done", "green"],
  failed: ["Failed", "red"],
  canceled: ["Canceled", "slate"],
};

export function statusBadge(status) {
  const [label, tone] = STATUS[status] || [status || "—", "slate"];
  return badge(label, tone);
}

export function roleBadge(role) {
  return role === "admin" ? badge("Admin", "blue") : `<span class="text-sm text-slate-500">User</span>`;
}

export function avatar(name, size = "h-8 w-8 text-xs") {
  return `<span class="avatar ${size} shrink-0">${h(String(name || "?").slice(0, 1))}</span>`;
}

// ---------- Layout pieces ----------

export function card(title, body, { action = "", subtitle = "", flush = false } = {}) {
  const head = title
    ? `<div class="flex items-center justify-between gap-3 px-5 pt-4 ${flush ? "pb-3" : ""}">
         <div>
           <h2 class="font-semibold text-slate-900">${h(title)}</h2>
           ${subtitle ? `<p class="mt-0.5 text-sm text-slate-500">${h(subtitle)}</p>` : ""}
         </div>
         ${action}
       </div>`
    : "";
  return `<section class="panel overflow-hidden">${head}<div class="${flush ? "" : "p-5 pt-3"}">${body}</div></section>`;
}

export function stat(label, value, { hint = "", tone = "" } = {}) {
  const color = tone === "red" ? "text-rose-600" : tone === "amber" ? "text-amber-600" : "text-slate-900";
  return `
    <div class="panel px-5 py-4">
      <div class="text-sm text-slate-500">${h(label)}</div>
      <div class="mt-1 text-2xl font-semibold tabular-nums ${color}">${h(value)}</div>
      ${hint ? `<div class="mt-0.5 text-xs text-slate-400">${h(hint)}</div>` : ""}
    </div>`;
}

export function empty(text, sub = "") {
  return `
    <div class="px-5 py-10 text-center">
      <div class="text-sm font-medium text-slate-600">${h(text)}</div>
      ${sub ? `<div class="mt-1 text-sm text-slate-400">${h(sub)}</div>` : ""}
    </div>`;
}

/**
 * columns: [{ label, className }]
 * rows: [{ cells: [html...], href?, attrs? }]
 */
export function table(columns, rows, emptyText = "Nothing here yet") {
  if (!rows.length) return empty(emptyText);
  return `
    <div class="overflow-x-auto">
      <table class="admin-table">
        <thead><tr>${columns.map((c) => `<th class="${c.className || ""}">${h(c.label)}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows
            .map(
              (row) => `
            <tr class="${row.href ? "clickable" : ""}" ${row.href ? `data-href="${h(row.href)}"` : ""} ${row.attrs || ""}>
              ${row.cells.map((cell, i) => `<td class="${columns[i]?.className || ""}">${cell}</td>`).join("")}
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>`;
}

/** Filter tabs that are plain links (keeps filters in the URL). */
export function tabs(items) {
  return `
    <nav class="admin-tabs" aria-label="Filter">
      ${items
        .map(
          (t) => `
        <a href="${h(t.href)}" class="admin-tab ${t.active ? "active" : ""}" ${t.active ? 'aria-current="page"' : ""}>
          ${h(t.label)}${typeof t.count === "number" ? `<span class="admin-tab-count">${num(t.count)}</span>` : ""}
        </a>`,
        )
        .join("")}
    </nav>`;
}

/** Page navigation for a list loaded with adminPage(). */
export function pager(result, noun) {
  return pagerHtml({ ...result, noun, href: (n) => pageHref(n) });
}

// ---------- Toasts ----------

export function toast(message, type = "success") {
  let host = document.getElementById("admin-toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "admin-toasts";
    host.className = "fixed bottom-5 right-5 z-[70] grid gap-2";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  const tone = type === "error" ? "bg-rose-600" : "bg-slate-900";
  el.className = `admin-toast ${tone} max-w-sm rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
  el.textContent = message;
  host.appendChild(el);
  window.setTimeout(() => el.remove(), type === "error" ? 6000 : 3000);
}

// ---------- Dialogs ----------

function openDialog(innerHtml, onClose = () => {}) {
  document.getElementById("admin-dialog")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div id="admin-dialog" class="modal" role="dialog" aria-modal="true">${innerHtml}</div>`,
  );
  const root = document.getElementById("admin-dialog");
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  const close = () => {
    document.removeEventListener("keydown", onKey);
    root.remove();
    onClose();
  };
  document.addEventListener("keydown", onKey);
  root.addEventListener("mousedown", (event) => {
    if (event.target === root) close();
  });
  return { root, close };
}

/** Resolves true when confirmed. */
export function confirmDialog({ title, message = "", confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const { root, close } = openDialog(`
      <div class="panel w-full max-w-sm p-5">
        <h2 class="font-semibold text-slate-900">${h(title)}</h2>
        ${message ? `<p class="mt-2 text-sm text-slate-600">${h(message)}</p>` : ""}
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="btn px-4 py-2 text-sm" data-no>Cancel</button>
          <button type="button" class="${danger ? "btn-danger" : "btn-primary"} px-4 py-2 text-sm font-semibold" data-yes>${h(confirmLabel)}</button>
        </div>
      </div>`, () => settle(false));
    root.querySelector("[data-no]").addEventListener("click", () => close());
    root.querySelector("[data-yes]").addEventListener("click", () => {
      settle(true);
      close();
    });
    root.querySelector("[data-yes]").focus();
  });
}

/**
 * fields: [{ name, label, type?, value?, placeholder?, options?: [[value,label]], hint?, required? }]
 * onSubmit(values) may throw; the error is shown inside the dialog.
 */
export function formDialog({ title, description = "", fields, submitLabel = "Save", danger = false, onSubmit }) {
  const { root, close } = openDialog(`
    <form class="panel w-full max-w-md p-5" novalidate>
      <h2 class="font-semibold text-slate-900">${h(title)}</h2>
      ${description ? `<p class="mt-1 text-sm text-slate-500">${h(description)}</p>` : ""}
      <div class="mt-4 grid gap-3">${fields.map(fieldHtml).join("")}</div>
      <div data-error class="mt-3 hidden rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"></div>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn px-4 py-2 text-sm" data-cancel>Cancel</button>
        <button type="submit" class="${danger ? "btn-danger" : "btn-primary"} px-4 py-2 text-sm font-semibold">${h(submitLabel)}</button>
      </div>
    </form>`);
  const form = root.querySelector("form");
  const errorBox = root.querySelector("[data-error]");
  root.querySelector("[data-cancel]").addEventListener("click", close);
  form.querySelector("input,select,textarea")?.focus();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await onSubmit(values);
      close();
    } catch (err) {
      errorBox.textContent = err.message || "Something went wrong.";
      errorBox.classList.remove("hidden");
    } finally {
      submit.disabled = false;
    }
  });
}

export function fieldHtml(f) {
  const id = `f-${f.name}`;
  const label = `<label for="${id}" class="label">${h(f.label)}</label>`;
  const hint = f.hint ? `<p class="mt-1 text-xs text-slate-400">${h(f.hint)}</p>` : "";
  if (f.options) {
    return `<div>${label}<select id="${id}" name="${h(f.name)}" class="field select text-sm">
      ${f.options.map(([v, l]) => `<option value="${h(v)}" ${String(f.value ?? "") === String(v) ? "selected" : ""}>${h(l)}</option>`).join("")}
    </select>${hint}</div>`;
  }
  if (f.type === "textarea") {
    return `<div>${label}<textarea id="${id}" name="${h(f.name)}" rows="3" class="field py-2 text-sm" placeholder="${h(f.placeholder || "")}">${h(f.value || "")}</textarea>${hint}</div>`;
  }
  return `<div>${label}<input id="${id}" name="${h(f.name)}" type="${h(f.type || "text")}" value="${h(f.value ?? "")}" placeholder="${h(f.placeholder || "")}" class="field text-sm" ${f.type === "password" ? 'autocomplete="new-password"' : ""} />${hint}</div>`;
}

// ---------- User directory (id -> username) ----------

let directory = null;

export async function userDirectory() {
  if (!directory) {
    directory = adminApi
      .listUsers({ include_deleted: true, limit: 500 })
      .then((users) => new Map(users.map((u) => [u.id, u])))
      .catch(() => new Map());
  }
  return directory;
}

export function resetUserDirectory() {
  directory = null;
}

export function userLink(user, fallbackId = "") {
  if (!user) return `<span class="font-mono text-xs text-slate-400">${h(String(fallbackId).slice(0, 8) || "—")}</span>`;
  return `<a href="/admin/users/${encodeURIComponent(user.id)}" class="font-medium text-slate-900 hover:text-emerald-700">${h(user.username)}</a>`;
}

/** Link to a user found by username (jobs store the username, not the id). */
export function nameLink(byName, username) {
  const user = byName.get(username);
  return user ? userLink(user) : `<span class="text-slate-700">${h(username || "—")}</span>`;
}

// ---------- Plain-language labels ----------

const ACTIONS = {
  USER_CREATED: "Created user",
  USER_UPDATED: "Edited user",
  USER_DISABLED: "Disabled user",
  USER_ENABLED: "Enabled user",
  USER_SOFT_DELETED: "Deleted user",
  USER_PASSWORD_RESET: "Reset password",
  USER_ROLE_CHANGED: "Changed role",
  USER_TOKENS_REVOKED: "Signed user out everywhere",
  USER_QUOTA_UPDATED: "Changed user limits",
  USER_QUOTA_DELETED: "Reset user limits to role defaults",
  ROLE_QUOTA_UPDATED: "Changed role limits",
  REGISTRATION_REQUEST_APPROVED: "Approved access request",
  REGISTRATION_REQUEST_REJECTED: "Rejected access request",
  ADMIN_JOB_CANCELED: "Canceled a download",
  ADMIN_JOB_CANCEL_REQUESTED: "Canceled a download",
  JOB_RATE_LIMITED: "Hit the rate limit",
  JOB_REJECTED_BY_QUOTA: "Blocked by limits",
  QUOTA_EXCEEDED: "Blocked by limits",
  LOGIN_BLOCKED: "Sign-in blocked",
};

export function actionLabel(action) {
  return ACTIONS[action] || String(action || "").toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

const LOGIN_REASONS = {
  invalid_credentials: "Wrong username or password",
  login_blocked: "Blocked after too many attempts",
  user_inactive: "Account not active",
};

export function loginReason(reason) {
  return LOGIN_REASONS[reason] || (reason ? String(reason).replace(/_/g, " ") : "");
}

/** "Chrome on Windows" from a user agent string. */
export function browserName(ua) {
  if (!ua) return "—";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : ua.split(/[\s/]/)[0];
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export function videoLink(url) {
  if (!url) return "—";
  let label = url;
  try {
    const u = new URL(url);
    label = u.searchParams.get("v") || u.searchParams.get("list") || u.pathname.split("/").filter(Boolean).pop() || url;
  } catch {
    // keep raw
  }
  return `<a href="${h(url)}" target="_blank" rel="noopener noreferrer" class="font-mono text-xs text-slate-600 hover:text-emerald-700" title="${h(url)}">${h(label)}</a>`;
}
