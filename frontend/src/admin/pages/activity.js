import { friendlyError } from "../../jobs/helpers.js";
import { clampPercent } from "../../utils/format.js";
import { pageFromParams } from "../../ui/pager.js";
import { adminApi, adminPage } from "../api.js";
import { refresh } from "../index.js";
import {
  card,
  confirmDialog,
  formatBytes,
  formatMs,
  h,
  nameLink,
  num,
  pager,
  stat,
  statusBadge,
  table,
  tabs,
  toast,
  userDirectory,
  userLink,
  videoLink,
  when,
} from "../ui.js";

const safe = (promise, fallback) => promise.catch(() => fallback);
const bytes = (n) => (formatBytes(n || 0) === "--" ? "0 MB" : formatBytes(n || 0));

// =====================================================================
// Downloads
// =====================================================================

const STATUS_TABS = [
  ["", "All"],
  ["running", "Running"],
  ["queued", "Queued"],
  ["failed", "Failed"],
  ["succeeded", "Done"],
  ["canceled", "Canceled"],
];

export async function renderDownloads(params) {
  const status = STATUS_TABS.some(([k]) => k === params.get("status")) ? params.get("status") || "" : "";
  const user = params.get("user") || "";
  const [result, users] = await Promise.all([adminPage("/admin/jobs", { status, user }, pageFromParams(params), 25), userDirectory()]);
  const jobs = result.data;
  const byName = new Map([...users.values()].map((u) => [u.username, u]));

  const href = (s) => {
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (user) p.set("user", user);
    const q = p.toString();
    return `/admin/downloads${q ? `?${q}` : ""}`;
  };

  const toolbar = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      ${tabs(STATUS_TABS.map(([k, label]) => ({ label, href: href(k), active: k === status })))}
      <form data-user-filter class="flex items-center gap-2">
        ${user ? `<a href="${h(href(status).replace(/([?&])user=[^&]*/, "$1").replace(/[?&]$/, ""))}" class="link-muted text-sm">Clear</a>` : ""}
        <select name="user" class="field select h-9 w-48 text-sm" aria-label="Filter by user">
          <option value="">All users</option>
          ${[...byName.keys()].sort().map((n) => `<option value="${h(n)}" ${n === user ? "selected" : ""}>${h(n)}</option>`).join("")}
        </select>
      </form>
    </div>`;

  const list = card(
    "",
    table(
      [{ label: "User" }, { label: "Video" }, { label: "Format" }, { label: "Status", className: "min-w-[180px]" }, { label: "Started" }, { label: "" }],
      jobs.map((j) => {
        let statusCell = statusBadge(j.status);
        if (j.status === "running") {
          const pct = clampPercent(j.progress_percent);
          statusCell = `<div class="flex items-center gap-2"><div class="mini-track w-24"><div class="mini-bar" style="width:${pct}%"></div></div><span class="text-xs tabular-nums text-slate-500">${pct}%</span></div>`;
        } else if (j.status === "failed") {
          statusCell = `${statusBadge("failed")}<div class="mt-1 max-w-xs text-xs text-slate-500">${h(friendlyError(j))}</div>`;
        } else if (j.status === "succeeded" && typeof j.playlist_total === "number") {
          statusCell = `${statusBadge("succeeded")} <span class="text-xs text-slate-500">${j.playlist_succeeded}/${j.playlist_total} items</span>`;
        }
        const active = j.status === "running" || j.status === "queued";
        return {
          cells: [
            nameLink(byName, j.user),
            videoLink(j.url),
            h(j.mode === "audio" ? "MP3" : `Video ${j.quality}`),
            statusCell,
            when(j.created_at),
            active ? `<button type="button" class="link-muted text-sm" data-cancel="${h(j.job_id)}">Cancel</button>` : "",
          ],
        };
      }),
      status || user ? "No downloads match these filters" : "No downloads yet",
    ) + pager(result, "downloads"),
    { flush: true },
  );

  return {
    title: "Downloads",
    description: "Every download across all users, newest first.",
    body: `${toolbar}${list}`,
    bind(root) {
      root.querySelector("[data-user-filter] select").addEventListener("change", (e) => {
        const p = new URLSearchParams(window.location.search);
        p.delete("page");
        if (e.target.value) p.set("user", e.target.value);
        else p.delete("user");
        const q = p.toString();
        window.history.pushState({}, "", `/admin/downloads${q ? `?${q}` : ""}`);
        refresh();
      });
      root.querySelectorAll("[data-cancel]").forEach((btn) =>
        btn.addEventListener("click", async () => {
          if (!(await confirmDialog({ title: "Cancel this download?", message: "The user will see it as canceled.", confirmLabel: "Cancel download", danger: true }))) return;
          try {
            await adminApi.cancelJob(btn.dataset.cancel);
            toast("Download canceled");
            refresh();
          } catch (err) {
            toast(err.message, "error");
          }
        }),
      );
    },
  };
}

// =====================================================================
// Usage
// =====================================================================

const RANGES = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
];

const QUOTA_REASONS = {
  ACTIVE_JOBS_LIMIT_EXCEEDED: "Too many at the same time",
  DAY_JOBS_QUOTA_EXCEEDED: "Downloads per day",
  WEEK_JOBS_QUOTA_EXCEEDED: "Downloads per week",
  MONTH_JOBS_QUOTA_EXCEEDED: "Downloads per month",
  DAY_CREDITS_QUOTA_EXCEEDED: "Credits per day",
  WEEK_CREDITS_QUOTA_EXCEEDED: "Credits per week",
  MONTH_CREDITS_QUOTA_EXCEEDED: "Credits per month",
  VIDEO_QUALITY_LIMIT_EXCEEDED: "Video quality too high",
  VIDEO_DURATION_LIMIT_EXCEEDED: "Video too long",
  PLAYLIST_ITEMS_PER_JOB_EXCEEDED: "Playlist too big",
  PLAYLIST_ITEMS_PER_DAY_EXCEEDED: "Playlist items per day",
};

function quotaReason(code) {
  return QUOTA_REASONS[code] || String(code || "").toLowerCase().replace(/_/g, " ");
}

export async function renderUsage(params) {
  const range = RANGES.some(([k]) => k === params.get("range")) ? params.get("range") : "today";
  const [summary, byUser, blocked, users] = await Promise.all([
    adminApi.usageSummary(range),
    safe(adminApi.usageUsers(range), { users: [] }),
    safe(adminApi.quotaExceeded(range), { events: [] }),
    userDirectory(),
  ]);
  const s = summary.summary || {};
  const finished = (s.jobs_succeeded || 0) + (s.jobs_failed || 0);
  const rate = finished ? `${Math.round(((s.jobs_succeeded || 0) / finished) * 100)}%` : "—";
  const rangeWord = RANGES.find(([k]) => k === range)[1].toLowerCase();

  const stats = `
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-3">
      ${stat("Downloads", num(s.jobs_requested), { hint: `${s.jobs_canceled || 0} canceled` })}
      ${stat("Success rate", rate, { hint: `${s.jobs_succeeded || 0} done · ${s.jobs_failed || 0} failed`, tone: s.jobs_failed > s.jobs_succeeded ? "red" : "" })}
      ${stat("Data delivered", bytes(s.total_output_bytes))}
      ${stat("Average time", formatMs(s.avg_processing_ms), { hint: "per download" })}
      ${stat("Credits used", num(s.credits_used))}
      ${stat("Playlist items", num(s.playlist_items_requested))}
    </div>`;

  const rows = (byUser.users || []).filter((r) => r.jobs_requested > 0).sort((a, b) => b.jobs_requested - a.jobs_requested);
  const perUser = card(
    "By user",
    table(
      [{ label: "User" }, { label: "Downloads", className: "text-right" }, { label: "Credits", className: "text-right" }, { label: "Data", className: "text-right" }],
      rows.map((r) => ({
        href: `/admin/users/${encodeURIComponent(r.user_id)}`,
        cells: [userLink(users.get(r.user_id), r.user_id), num(r.jobs_requested), num(r.credits_used || r.credits_estimated), h(bytes(r.total_output_bytes))],
      })),
      `No downloads ${rangeWord}`,
    ),
    { flush: true },
  );

  const events = blocked.events || [];
  const blockedCard = card(
    "Blocked by limits",
    table(
      [{ label: "When" }, { label: "User" }, { label: "Limit reached" }],
      events.slice(0, 50).map((e) => ({
        cells: [when(e.created_at), userLink(users.get(e.user_id), e.user_id), h(quotaReason(e.error_code))],
      })),
      `No one hit a limit ${rangeWord}`,
    ),
    { flush: true, subtitle: events.length ? `${events.length} times ${rangeWord}` : "" },
  );

  return {
    title: "Usage",
    description: "How much the service is being used.",
    body: `
      ${tabs(RANGES.map(([k, label]) => ({ label, href: `/admin/usage${k === "today" ? "" : `?range=${k}`}`, active: k === range })))}
      ${stats}
      <div class="grid grid-cols-1 gap-5 xl:grid-cols-2">${perUser}${blockedCard}</div>
    `,
  };
}
