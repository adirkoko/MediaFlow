import { friendlyError } from "../../jobs/helpers.js";
import { getCurrentUserFromToken } from "../../session.js";
import { pageFromParams } from "../../ui/pager.js";
import { adminApi, adminPage } from "../api.js";
import { navigate, refresh } from "../index.js";
import {
  actionLabel,
  avatar,
  badge,
  card,
  confirmDialog,
  empty,
  formatBytes,
  formDialog,
  h,
  num,
  pager,
  resetUserDirectory,
  roleBadge,
  stat,
  statusBadge,
  table,
  tabs,
  toast,
  videoLink,
  when,
} from "../ui.js";
import { LIMIT_FIELDS, limitInputValue, limitPayloadValue } from "./settings.js";

const safe = (promise, fallback) => promise.catch(() => fallback);

// =====================================================================
// Users list
// =====================================================================

const USER_FILTERS = [
  ["all", "All", {}],
  ["active", "Active", { status: "active" }],
  ["disabled", "Disabled", { status: "disabled" }],
  ["admins", "Admins", { role: "admin" }],
  ["deleted", "Deleted", { status: "deleted", include_deleted: true }],
];

export async function renderUsers(params) {
  const filter = USER_FILTERS.find(([key]) => key === params.get("filter")) || USER_FILTERS[0];
  const search = params.get("q") || "";
  const result = await adminPage("/admin/users", { ...filter[2], search }, pageFromParams(params), 25);
  const users = result.data;

  const qs = (key) => {
    const p = new URLSearchParams();
    if (key !== "all") p.set("filter", key);
    if (search) p.set("q", search);
    const s = p.toString();
    return `/admin/users${s ? `?${s}` : ""}`;
  };

  const toolbar = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      ${tabs(USER_FILTERS.map(([key, label]) => ({ label, href: qs(key), active: key === filter[0] })))}
      <form data-user-search class="relative w-full sm:w-64">
        <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input name="q" value="${h(search)}" placeholder="Search name or email" class="field h-9 pl-9 text-sm" aria-label="Search users" />
      </form>
    </div>`;

  const list = card(
    "",
    table(
      [{ label: "User" }, { label: "Role" }, { label: "Status" }, { label: "Last signed in" }, { label: "Joined" }],
      users.map((u) => ({
        href: `/admin/users/${encodeURIComponent(u.id)}`,
        cells: [
          `<div class="flex items-center gap-3">${avatar(u.username)}<div class="min-w-0"><div class="font-medium text-slate-900">${h(u.username)}</div>${u.email ? `<div class="truncate text-xs text-slate-500">${h(u.email)}</div>` : ""}</div></div>`,
          roleBadge(u.role),
          statusBadge(u.status),
          when(u.last_login_at, "Never"),
          when(u.created_at),
        ],
      })),
      search ? `No users match "${search}"` : "No users here",
    ) + pager(result, "users"),
    { flush: true },
  );

  return {
    title: "Users",
    description: "Everyone who can sign in. Click a user to manage them.",
    actions: `<button type="button" class="btn-primary px-4 py-2 text-sm font-semibold" data-add-user>Add user</button>`,
    body: `${toolbar}${list}`,
    bind(root) {
      const form = root.querySelector("[data-user-search]");
      let timer;
      const go = () => {
        const q = new FormData(form).get("q").toString().trim();
        const p = new URLSearchParams(window.location.search);
        p.delete("page");
        if (q) p.set("q", q);
        else p.delete("q");
        const s = p.toString();
        window.history.replaceState({}, "", `/admin/users${s ? `?${s}` : ""}`);
        refresh().then(() => {
          const input = document.querySelector("[data-user-search] input");
          input?.focus();
          input?.setSelectionRange(input.value.length, input.value.length);
        });
      };
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        go();
      });
      form.querySelector("input").addEventListener("input", () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(go, 350);
      });
      root.querySelector("[data-add-user]").addEventListener("click", openAddUser);
    },
  };
}

function openAddUser() {
  formDialog({
    title: "Add user",
    description: "They can sign in right away with this username and password.",
    submitLabel: "Add user",
    fields: [
      { name: "username", label: "Username", placeholder: "letters, numbers, . _ -" },
      { name: "password", label: "Password", type: "password" },
      { name: "email", label: "Email (optional)", type: "email" },
      { name: "role", label: "Role", value: "user", options: [["user", "User"], ["admin", "Admin"]] },
    ],
    async onSubmit(v) {
      if (!v.username.trim() || !v.password) throw new Error("Username and password are required.");
      const user = await adminApi.createUser({
        username: v.username.trim(),
        password: v.password,
        email: v.email.trim() || null,
        role: v.role,
        status: "active",
      });
      resetUserDirectory();
      toast(`${user.username} was added`);
      navigate(`/admin/users/${encodeURIComponent(user.id)}`);
    },
  });
}

// =====================================================================
// User detail
// =====================================================================

export async function renderUserDetail(userId) {
  const user = await adminApi.getUser(userId);
  const me = getCurrentUserFromToken();
  const isMe = me?.id === user.id;
  const [quota, today, week, month, daily, jobs, audit] = await Promise.all([
    safe(adminApi.getUserQuota(userId), null),
    safe(adminApi.userUsage(userId, "today"), { summary: {} }),
    safe(adminApi.userUsage(userId, "week"), { summary: {} }),
    safe(adminApi.userUsage(userId, "month"), { summary: {} }),
    safe(adminApi.userDailyUsage(userId, 30), { daily: [] }),
    safe(adminApi.listJobs({ user: user.username, limit: 10 }), []),
    safe(adminApi.auditLogs({ limit: 300 }), { events: [] }),
  ]);
  const deleted = user.status === "deleted" || Boolean(user.deleted_at);
  const events = (audit.events || []).filter((e) => e.target_id === user.id).slice(0, 8);

  const actions = deleted
    ? ""
    : `
      <button type="button" class="btn px-3 py-2 text-sm" data-act="edit">Edit</button>
      <button type="button" class="btn px-3 py-2 text-sm" data-act="password">Reset password</button>
      <button type="button" class="btn px-3 py-2 text-sm" data-act="revoke" title="Ends every active session for this user">Sign out everywhere</button>
      ${
        isMe
          ? ""
          : user.status === "active"
            ? `<button type="button" class="btn danger-soft px-3 py-2 text-sm" data-act="disable">Disable</button>`
            : `<button type="button" class="btn px-3 py-2 text-sm" data-act="enable">Enable</button>`
      }`;

  const t = today.summary || {};
  const w = week.summary || {};
  const m = month.summary || {};
  const stats = `
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      ${stat("Today", num(t.jobs_requested), { hint: "downloads" })}
      ${stat("This week", num(w.jobs_requested), { hint: "downloads" })}
      ${stat("This month", num(m.jobs_requested), { hint: `${m.jobs_failed || 0} failed` })}
      ${stat("Data this month", formatBytes(m.total_output_bytes || 0) === "--" ? "0 MB" : formatBytes(m.total_output_bytes || 0))}
    </div>`;

  const activity = card("Last 30 days", activityChart(daily.daily || []), { subtitle: "Downloads per day" });

  const limits = quota ? limitsCard(user, quota) : card("Limits", `<p class="text-sm text-slate-500">Limits could not be loaded.</p>`);

  const recentJobs = card(
    "Recent downloads",
    table(
      [{ label: "Video" }, { label: "Format" }, { label: "Status" }, { label: "When" }],
      jobs.map((j) => ({
        cells: [
          videoLink(j.url),
          h(j.mode === "audio" ? "MP3" : `Video ${j.quality}`),
          j.status === "failed" ? `${statusBadge("failed")}<div class="mt-1 text-xs text-slate-500">${h(friendlyError(j))}</div>` : statusBadge(j.status),
          when(j.created_at),
        ],
      })),
      "No downloads yet",
    ),
    { flush: true, action: `<a href="/admin/downloads?user=${encodeURIComponent(user.username)}" class="link text-sm">See all</a>` },
  );

  const history = card(
    "Account changes",
    events.length
      ? `<ul class="grid grid-cols-1 gap-3">${events
          .map(
            (e) => `<li class="flex items-baseline justify-between gap-3 text-sm"><span>${h(actionLabel(e.action))}</span><span class="shrink-0 text-xs text-slate-400">${when(e.created_at)}</span></li>`,
          )
          .join("")}</ul>`
      : `<p class="text-sm text-slate-500">No changes recorded.</p>`,
  );

  const danger =
    deleted || isMe
      ? ""
      : `<section class="panel flex flex-wrap items-center justify-between gap-3 border-rose-200/70 px-5 py-4">
           <div>
             <div class="font-medium text-slate-900">Delete user</div>
             <div class="text-sm text-slate-500">They can no longer sign in. Their download history is kept.</div>
           </div>
           <button type="button" class="btn-danger px-4 py-2 text-sm font-semibold" data-act="delete">Delete user</button>
         </section>`;

  return {
    title: user.username,
    back: { href: "/admin/users", label: "All users" },
    leading: avatar(user.username, "h-9 w-9 text-sm"),
    badges: `${user.role === "admin" ? badge("Admin", "blue") : ""} ${statusBadge(user.status)} ${isMe ? badge("You", "slate") : ""}`,
    description: user.email || "No email",
    meta: `Joined ${when(user.created_at)} · Last signed in ${when(user.last_login_at, "never")}`,
    actions,
    body: `
      ${stats}
      <div class="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div class="grid grid-cols-1 content-start gap-5">${activity}${recentJobs}</div>
        <div class="grid grid-cols-1 content-start gap-5">${limits}${history}</div>
      </div>
      ${danger}
    `,
    bind(root) {
      root.querySelectorAll("[data-act]").forEach((btn) =>
        btn.addEventListener("click", () => userAction(btn.dataset.act, user)),
      );
      bindLimits(root, user, quota);
    },
  };
}

async function userAction(action, user) {
  const run = async (fn, message) => {
    try {
      await fn();
      resetUserDirectory();
      toast(message);
      refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  };

  if (action === "edit") {
    formDialog({
      title: `Edit ${user.username}`,
      submitLabel: "Save changes",
      fields: [
        { name: "username", label: "Username", value: user.username },
        { name: "email", label: "Email", type: "email", value: user.email || "", placeholder: "optional" },
        { name: "role", label: "Role", value: user.role, options: [["user", "User"], ["admin", "Admin"]] },
      ],
      async onSubmit(v) {
        await adminApi.updateUser(user.id, { username: v.username.trim(), email: v.email.trim() || null, role: v.role });
        resetUserDirectory();
        toast("Changes saved");
        refresh();
      },
    });
  } else if (action === "password") {
    formDialog({
      title: "Reset password",
      description: `Set a new password for ${user.username}. They will be signed out everywhere.`,
      submitLabel: "Reset password",
      fields: [
        { name: "p1", label: "New password", type: "password" },
        { name: "p2", label: "Repeat new password", type: "password" },
      ],
      async onSubmit(v) {
        if (!v.p1) throw new Error("Enter a new password.");
        if (v.p1 !== v.p2) throw new Error("The two passwords don't match.");
        await adminApi.resetPassword(user.id, v.p1);
        toast("Password reset");
        refresh();
      },
    });
  } else if (action === "revoke") {
    if (await confirmDialog({ title: "Sign out everywhere?", message: `${user.username} will need to sign in again on every device.`, confirmLabel: "Sign out everywhere" })) {
      run(() => adminApi.revokeTokens(user.id), "Signed out everywhere");
    }
  } else if (action === "disable") {
    if (await confirmDialog({ title: `Disable ${user.username}?`, message: "They are signed out and can't sign in until you enable them again.", confirmLabel: "Disable", danger: true })) {
      run(() => adminApi.disableUser(user.id), "User disabled");
    }
  } else if (action === "enable") {
    run(() => adminApi.enableUser(user.id), "User enabled");
  } else if (action === "delete") {
    if (await confirmDialog({ title: `Delete ${user.username}?`, message: "This can't be undone from the admin panel. Their download history is kept.", confirmLabel: "Delete user", danger: true })) {
      run(() => adminApi.softDeleteUser(user.id), "User deleted");
    }
  }
}

function activityChart(rows) {
  const byDate = new Map(rows.map((r) => [String(r.date).slice(0, 10), r]));
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({ key, label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), n: Number(byDate.get(key)?.jobs_requested || 0) });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((a, d) => a + d.n, 0);
  if (!total) return `<p class="py-6 text-center text-sm text-slate-500">No downloads in the last 30 days</p>`;
  return `
    <div class="flex h-28 items-end gap-[3px]" role="img" aria-label="${total} downloads in the last 30 days">
      ${days
        .map(
          (d) => `<div class="group relative flex-1" title="${h(d.label)}: ${d.n}">
            <div class="w-full rounded-sm ${d.n ? "bg-emerald-400 group-hover:bg-emerald-500" : "bg-slate-100"}" style="height:${d.n ? Math.max(6, (d.n / max) * 112) : 3}px"></div>
          </div>`,
        )
        .join("")}
    </div>
    <div class="mt-2 flex justify-between text-xs text-slate-400"><span>${h(days[0].label)}</span><span>${total} total</span><span>Today</span></div>`;
}

function limitsCard(user, quota) {
  const eff = quota.effective_quota || {};
  const over = quota.override_quota || {};
  const isSet = (f) => over[f.key] !== null && over[f.key] !== undefined;
  const hasOverride = LIMIT_FIELDS.some(isSet);

  const row = (f) => {
    const custom = isSet(f);
    const input = f.options
      ? `<select name="${f.key}" class="field select h-8 w-32 text-sm ${custom ? "custom" : ""}" aria-label="${h(f.label)}">
           <option value="">Default (${h(eff[f.key] && !custom ? eff[f.key] : "role")})</option>
           ${f.options.filter(([v]) => v).map(([v, l]) => `<option value="${h(v)}" ${String(over[f.key] ?? "") === v ? "selected" : ""}>${h(l)}</option>`).join("")}
         </select>`
      : `<input name="${f.key}" inputmode="numeric" value="${h(limitInputValue(f, over[f.key]))}" placeholder="${h(limitInputValue(f, eff[f.key]) || "No limit")}" class="field h-8 w-32 text-right text-sm tabular-nums ${custom ? "custom" : ""}" aria-label="${h(f.label)}" />`;
    return `<tr><td class="py-1.5 pr-3 text-sm text-slate-700">${h(f.label)}${custom ? ` ${badge("Custom", "green")}` : ""}</td><td class="py-1.5 text-right">${input}</td></tr>`;
  };
  const common = LIMIT_FIELDS.filter((f) => f.common);
  const rest = LIMIT_FIELDS.filter((f) => !f.common);
  const restCustom = rest.some(isSet);

  return card(
    "Limits",
    `
    <form data-limits>
      <p class="mb-2 text-sm text-slate-500">Grey values are the <a href="/admin/limits" class="link">defaults for ${user.role === "admin" ? "admins" : "users"}</a>. Type a number to give ${h(user.username)} a different limit.</p>
      <table class="w-full"><tbody class="divide-y divide-slate-100">${common.map(row).join("")}</tbody></table>
      <details class="mt-2" ${restCustom ? "open" : ""}>
        <summary class="cursor-pointer py-1.5 text-sm font-medium text-slate-500 hover:text-slate-800">More limits</summary>
        <table class="w-full"><tbody class="divide-y divide-slate-100">${rest.map(row).join("")}</tbody></table>
      </details>
      <div class="mt-4 flex flex-wrap items-center justify-end gap-2">
        ${hasOverride ? `<button type="button" class="link-muted mr-auto text-sm" data-clear-limits>Reset to defaults</button>` : ""}
        <button type="submit" class="btn-primary px-4 py-2 text-sm font-semibold">Save limits</button>
      </div>
    </form>`,
    { subtitle: hasOverride ? "Custom limits for this user" : "Using role defaults" },
  );
}

function bindLimits(root, user, quota) {
  const form = root.querySelector("[data-limits]");
  if (!form || !quota) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const payload = {};
    try {
      for (const f of LIMIT_FIELDS) payload[f.key] = limitPayloadValue(f, data.get(f.key));
      await adminApi.updateUserQuota(user.id, payload);
      toast("Limits saved");
      refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  });
  root.querySelector("[data-clear-limits]")?.addEventListener("click", async () => {
    if (!(await confirmDialog({ title: "Reset to role defaults?", message: `${user.username}'s custom limits will be removed.`, confirmLabel: "Reset" }))) return;
    try {
      await adminApi.deleteUserQuota(user.id);
      toast("Limits reset");
      refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

// =====================================================================
// Access requests
// =====================================================================

const REQUEST_TABS = [
  ["pending", "Waiting"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["all", "All"],
];

export async function renderRequests(params) {
  const status = REQUEST_TABS.some(([k]) => k === params.get("status")) ? params.get("status") : "pending";
  const [result, pendingTotal] = await Promise.all([
    adminPage("/admin/registration-requests", { status }, pageFromParams(params), status === "pending" ? 20 : 25),
    status === "pending" ? null : safe(adminPage("/admin/registration-requests", { status: "pending" }, 1, 1).then((r) => r.total), 0),
  ]);
  const requests = result.data;
  const pendingCount = status === "pending" ? result.total : pendingTotal;

  const nav = tabs(
    REQUEST_TABS.map(([key, label]) => ({
      label,
      href: `/admin/requests${key === "pending" ? "" : `?status=${key}`}`,
      active: key === status,
      count: key === "pending" ? pendingCount : undefined,
    })),
  );

  let body;
  if (status === "pending") {
    const more = pager(result, "requests");
    body = requests.length
      ? `<div class="grid grid-cols-1 gap-3">${requests.map(requestCard).join("")}</div>${more ? `<div class="panel">${more}</div>` : ""}`
      : `<div class="panel">${empty("No one is waiting", "New requests from the sign-in page show up here.")}</div>`;
  } else {
    body = card(
      "",
      table(
        [{ label: "Person" }, { label: "Status" }, { label: "Requested" }, { label: "Decided" }, { label: "Note" }],
        requests.map((r) => ({
          cells: [
            `<div class="font-medium">${h(r.username)}</div>${r.email ? `<div class="text-xs text-slate-500">${h(r.email)}</div>` : ""}`,
            statusBadge(r.status),
            when(r.requested_at),
            when(r.reviewed_at),
            `<span class="text-sm text-slate-600">${h(r.decision_reason || "")}</span>`,
          ],
        })),
        "No requests here",
      ) + pager(result, "requests"),
      { flush: true },
    );
  }

  return {
    title: "Access requests",
    description: "People who asked for an account from the sign-in page.",
    body: `${nav}${body}`,
    bind(root) {
      root.querySelectorAll("[data-approve]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          try {
            await adminApi.approveRegistrationRequest(btn.dataset.approve);
            resetUserDirectory();
            toast(`${btn.dataset.name} can now sign in`);
            refresh();
          } catch (err) {
            btn.disabled = false;
            toast(err.message, "error");
          }
        }),
      );
      root.querySelectorAll("[data-reject]").forEach((btn) =>
        btn.addEventListener("click", () =>
          formDialog({
            title: `Reject ${btn.dataset.name}?`,
            description: "No account is created. They can send a new request later.",
            submitLabel: "Reject",
            danger: true,
            fields: [{ name: "reason", label: "Reason (optional, only visible to admins)", type: "textarea" }],
            async onSubmit(v) {
              await adminApi.rejectRegistrationRequest(btn.dataset.reject, v.reason.trim());
              toast("Request rejected");
              refresh();
            },
          }),
        ),
      );
    },
  };
}

function requestCard(r) {
  return `
    <article class="panel flex flex-wrap items-center gap-4 p-5">
      ${avatar(r.username, "h-10 w-10 text-sm")}
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-baseline gap-x-2">
          <span class="font-semibold text-slate-900">${h(r.username)}</span>
          ${r.email ? `<span class="text-sm text-slate-500">${h(r.email)}</span>` : ""}
          <span class="text-xs text-slate-400">· ${when(r.requested_at)}</span>
        </div>
        ${
          r.message
            ? `<p class="mt-2 rounded-lg border-l-2 border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">${h(r.message)}</p>`
            : `<p class="mt-1 text-sm text-slate-400">No message</p>`
        }
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn px-4 py-2 text-sm" data-reject="${h(r.id)}" data-name="${h(r.username)}">Reject</button>
        <button type="button" class="btn-primary px-4 py-2 text-sm font-semibold" data-approve="${h(r.id)}" data-name="${h(r.username)}">Approve</button>
      </div>
    </article>`;
}

