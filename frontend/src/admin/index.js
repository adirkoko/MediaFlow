// Admin panel: router and layout. Each page lives in ./pages/*.js and returns
// { title, description, actions, body, bind(root) }.

import { updateTokenStatus } from "../auth.js";
import { getCurrentUserFromToken, getToken, isCurrentUserAdmin, setToken } from "../session.js";
import { adminApi } from "./api.js";
import { renderDownloads, renderUsage } from "./pages/activity.js";
import { renderOverview } from "./pages/overview.js";
import { renderRequests, renderUserDetail, renderUsers } from "./pages/people.js";
import { renderSecurity } from "./pages/security.js";
import { renderLimits } from "./pages/settings.js";
import { avatar, h, toast } from "./ui.js";

const ICONS = {
  overview: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  requests: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  downloads: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  usage: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
  limits: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  security: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
};

const NAV = [
  { group: "", items: [["/admin", "Overview", "overview"]] },
  {
    group: "People",
    items: [
      ["/admin/requests", "Access requests", "requests"],
      ["/admin/users", "Users", "users"],
    ],
  },
  {
    group: "Activity",
    items: [
      ["/admin/downloads", "Downloads", "downloads"],
      ["/admin/usage", "Usage", "usage"],
    ],
  },
  {
    group: "Settings",
    items: [
      ["/admin/limits", "Limits", "limits"],
      ["/admin/security", "Security", "security"],
    ],
  },
];

// Old paths keep working.
const ALIASES = {
  "/admin/dashboard": "/admin",
  "/admin/registration-requests": "/admin/requests",
  "/admin/jobs": "/admin/downloads",
  "/admin/quotas": "/admin/limits",
  "/admin/audit": "/admin/security?tab=activity",
};

let renderCounter = 0;
let pendingCount = null;

export function initAdminRouter() {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
    const row = event.target.closest("tr[data-href]");
    if (row && !event.target.closest("a,button,input,select")) {
      navigate(row.dataset.href);
      return;
    }
    const link = event.target.closest('a[href^="/admin"]');
    if (!link || link.target === "_blank") return;
    event.preventDefault();
    navigate(link.getAttribute("href"));
  });
  window.addEventListener("popstate", renderAdminRouter);
  window.addEventListener("mediaflow:auth-changed", renderAdminRouter);
  renderAdminRouter();
}

export function navigate(path) {
  window.history.pushState({}, "", path);
  window.scrollTo({ top: 0 });
  renderAdminRouter();
}

/** Re-render the current page (after an action). */
export function refresh() {
  return renderAdminRouter({ keepScroll: true });
}

function isAdminPath() {
  const p = window.location.pathname;
  return p === "/admin" || p.startsWith("/admin/");
}

export async function renderAdminRouter({ keepScroll = false } = {}) {
  const root = document.getElementById("admin-root");
  const userApp = document.getElementById("user-app");
  if (!root || !userApp) return;

  if (!isAdminPath()) {
    userApp.classList.remove("hidden");
    root.classList.add("hidden");
    root.innerHTML = "";
    return;
  }
  if (!getToken()) {
    window.history.replaceState({}, "", "/");
    userApp.classList.remove("hidden");
    root.classList.add("hidden");
    root.innerHTML = "";
    return;
  }

  const alias = ALIASES[window.location.pathname.replace(/\/+$/, "")];
  if (alias) window.history.replaceState({}, "", alias);

  userApp.classList.add("hidden");
  root.classList.remove("hidden");

  if (!isCurrentUserAdmin()) {
    renderDenied(root);
    return;
  }

  const route = resolveRoute();
  const thisRender = ++renderCounter;
  const scrollY = window.scrollY;
  if (!root.querySelector(".admin-shell") || !keepScroll) renderShell(root, route.key, null);

  try {
    const [page] = await Promise.all([route.render(new URLSearchParams(window.location.search)), loadPendingCount()]);
    if (thisRender !== renderCounter) return;
    renderShell(root, route.key, page);
    if (keepScroll) window.scrollTo({ top: scrollY });
  } catch (err) {
    if (thisRender !== renderCounter) return;
    handleError(root, route, err);
  }
}

async function loadPendingCount() {
  try {
    const pending = await adminApi.listRegistrationRequests({ status: "pending", limit: 500 });
    pendingCount = Array.isArray(pending) ? pending.length : 0;
  } catch {
    pendingCount = null;
  }
}

function resolveRoute() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/admin";
  const userMatch = path.match(/^\/admin\/users\/([^/]+)$/);
  if (userMatch) {
    const id = decodeURIComponent(userMatch[1]);
    return { key: "users", render: () => renderUserDetail(id) };
  }
  const routes = {
    "/admin": { key: "overview", render: renderOverview },
    "/admin/requests": { key: "requests", render: renderRequests },
    "/admin/users": { key: "users", render: renderUsers },
    "/admin/downloads": { key: "downloads", render: renderDownloads },
    "/admin/usage": { key: "usage", render: renderUsage },
    "/admin/limits": { key: "limits", render: renderLimits },
    "/admin/security": { key: "security", render: renderSecurity },
  };
  return routes[path] || routes["/admin"];
}

function navHtml(active) {
  return NAV.map(
    ({ group, items }) => `
      <div class="admin-nav-group">
        ${group ? `<div class="admin-nav-title">${h(group)}</div>` : ""}
        ${items
          .map(([href, label, key]) => {
            const count = key === "requests" && pendingCount ? `<span class="admin-nav-count">${pendingCount}</span>` : "";
            return `
            <a href="${href}" class="admin-nav-link ${active === key ? "active" : ""}" ${active === key ? 'aria-current="page"' : ""}>
              <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key]}</svg>
              <span class="flex-1">${h(label)}</span>${count}
            </a>`;
          })
          .join("")}
      </div>`,
  ).join("");
}

function renderShell(root, active, page) {
  const me = getCurrentUserFromToken();
  const content = page
    ? page.body
    : `<div class="grid grid-cols-1 gap-4">${'<div class="skeleton h-24 rounded-2xl"></div>'.repeat(3)}</div>`;

  root.innerHTML = `
    <div class="admin-shell">
      <aside class="admin-side">
        <a href="/admin" class="flex items-center gap-2 px-2">
          <span class="brand-mark" aria-hidden="true"></span>
          <span class="font-semibold tracking-tight">MediaFlow</span>
          <span class="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Admin</span>
        </a>
        <nav class="admin-nav" aria-label="Admin">${navHtml(active)}</nav>
        <div class="admin-side-foot">
          <a href="/" class="admin-nav-link" data-app-link>
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
            Back to the app
          </a>
          <div class="mt-2 flex items-center gap-2 border-t border-slate-200/70 px-2 pt-3">
            ${avatar(me?.username)}
            <span class="min-w-0 flex-1 truncate text-sm font-medium">${h(me?.username || "admin")}</span>
            <button type="button" class="link-muted text-xs" data-admin-logout>Sign out</button>
          </div>
        </div>
      </aside>

      <div class="admin-main">
        <header class="admin-head">
          <div class="min-w-0">
            ${page?.back ? `<a href="${h(page.back.href)}" class="link-muted mb-2 inline-block text-sm">← ${h(page.back.label)}</a>` : ""}
            <div class="flex flex-wrap items-center gap-2">
              ${page?.leading || ""}
              <h1 class="text-xl font-semibold tracking-tight sm:text-2xl">${h(page?.title || "")}</h1>
              ${page?.badges || ""}
            </div>
            ${page?.description ? `<p class="mt-1 text-sm text-slate-500">${h(page.description)}</p>` : ""}
            ${page?.meta ? `<p class="mt-1 text-xs text-slate-400">${page.meta}</p>` : ""}
          </div>
          <div class="flex flex-wrap items-center gap-2">${page?.actions || ""}</div>
        </header>
        <div class="grid grid-cols-1 gap-5">${content}</div>
      </div>
    </div>
  `;

  root.querySelector("[data-admin-logout]")?.addEventListener("click", () => {
    setToken(null);
    updateTokenStatus();
    window.history.replaceState({}, "", "/");
    renderAdminRouter();
  });
  root.querySelector("[data-app-link]")?.addEventListener("click", (event) => {
    event.preventDefault();
    window.history.pushState({}, "", "/");
    renderAdminRouter();
  });
  page?.bind?.(root);
}

function renderDenied(root) {
  root.innerHTML = `
    <div class="grid grid-cols-1 min-h-screen place-items-center px-4">
      <section class="panel w-full max-w-sm p-6 text-center">
        <h1 class="text-lg font-semibold">Admins only</h1>
        <p class="mt-2 text-sm text-slate-500">Your account doesn't have access to the admin panel.</p>
        <a href="/" class="btn mt-5 inline-block px-4 py-2 text-sm" data-app-link>Back to the app</a>
      </section>
    </div>`;
  root.querySelector("[data-app-link]")?.addEventListener("click", (event) => {
    event.preventDefault();
    window.history.pushState({}, "", "/");
    renderAdminRouter();
  });
}

function handleError(root, route, err) {
  if (err?.status === 401) {
    setToken(null);
    updateTokenStatus();
    window.history.replaceState({}, "", "/");
    renderAdminRouter();
    return;
  }
  if (err?.status === 403) {
    renderDenied(root);
    return;
  }
  renderShell(root, route.key, {
    title: "Something went wrong",
    body: `<div class="panel p-5 text-sm text-rose-700">${h(err?.message || "Could not load this page.")}</div>`,
  });
  toast(err?.message || "Could not load this page.", "error");
}
