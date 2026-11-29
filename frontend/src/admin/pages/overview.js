import { friendlyError } from "../../jobs/helpers.js";
import { clampPercent } from "../../utils/format.js";
import { adminApi } from "../api.js";
import { card, empty, formatBytes, h, nameLink, num, stat, statusBadge, table, userDirectory, userLink, videoLink, when } from "../ui.js";

const safe = (promise, fallback) => promise.catch(() => fallback);

export async function renderOverview() {
  const [today, week, jobs, heavy, blocked, pending, users] = await Promise.all([
    safe(adminApi.usageSummary("today"), { summary: {} }),
    safe(adminApi.usageSummary("week"), { summary: {} }),
    safe(adminApi.listJobs({ limit: 100 }), []),
    safe(adminApi.heavyUsers("today"), { users: [] }),
    safe(adminApi.blockedLogins(), { blocked: [] }),
    safe(adminApi.listRegistrationRequests({ status: "pending", limit: 100 }), []),
    userDirectory(),
  ]);

  const t = today.summary || {};
  const w = week.summary || {};
  const active = jobs.filter((j) => j.status === "running" || j.status === "queued");
  const queued = active.filter((j) => j.status === "queued").length;
  const finished = (t.jobs_succeeded || 0) + (t.jobs_failed || 0);
  const successRate = finished ? `${Math.round(((t.jobs_succeeded || 0) / finished) * 100)}%` : "—";
  const usersByName = new Map([...users.values()].map((u) => [u.username, u]));

  // Things that need a person.
  const attention = [];
  if (pending.length) {
    attention.push(
      attentionItem(
        "amber",
        `${pending.length} ${pending.length === 1 ? "person is" : "people are"} waiting for access`,
        pending.slice(0, 3).map((r) => r.username).join(", ") + (pending.length > 3 ? "…" : ""),
        "/admin/requests",
        "Review",
      ),
    );
  }
  if ((blocked.blocked || []).length) {
    const n = blocked.blocked.length;
    attention.push(attentionItem("red", `${n} sign-in ${n === 1 ? "block is" : "blocks are"} active`, "Someone entered a wrong password too many times.", "/admin/security?tab=blocked", "View"));
  }
  if (t.jobs_failed) {
    attention.push(attentionItem("red", `${t.jobs_failed} ${t.jobs_failed === 1 ? "download" : "downloads"} failed today`, "Usually a private or removed video, or YouTube blocking requests.", "/admin/downloads?status=failed", "View"));
  }

  const attentionHtml = attention.length
    ? `<div class="grid grid-cols-1 gap-2">${attention.join("")}</div>`
    : `<div class="panel flex items-center gap-3 px-5 py-4 text-sm text-slate-600">
         <span class="result-icon ok h-7 w-7 text-xs">✓</span> All clear. Nothing needs your attention.
       </div>`;

  const statsHtml = `
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      ${stat("Downloads today", num(t.jobs_requested), { hint: `${Number(w.jobs_requested || 0).toLocaleString()} this week` })}
      ${stat("Running now", num(active.length), { hint: queued ? `${queued} waiting in queue` : "Queue is empty" })}
      ${stat("Success rate today", successRate, { hint: `${t.jobs_succeeded || 0} done · ${t.jobs_failed || 0} failed`, tone: finished && t.jobs_failed > t.jobs_succeeded ? "red" : "" })}
      ${stat("Data delivered today", formatBytes(t.total_output_bytes || 0) === "--" ? "0 MB" : formatBytes(t.total_output_bytes || 0))}
    </div>`;

  const runningHtml = card(
    "Running now",
    active.length
      ? table(
          [{ label: "User" }, { label: "Video" }, { label: "Progress", className: "w-40" }],
          active.slice(0, 8).map((j) => ({
            cells: [
              nameLink(usersByName, j.user),
              videoLink(j.url),
              j.status === "queued"
                ? statusBadge("queued")
                : `<div class="flex items-center gap-2"><div class="mini-track flex-1"><div class="mini-bar" style="width:${clampPercent(j.progress_percent)}%"></div></div><span class="w-9 text-right text-xs tabular-nums text-slate-500">${clampPercent(j.progress_percent)}%</span></div>`,
            ],
          })),
        )
      : empty("Nothing is downloading right now"),
    { flush: true, action: `<a href="/admin/downloads" class="link text-sm">All downloads</a>` },
  );

  const heavyRows = (heavy.users || []).filter((u) => u.jobs_requested > 0).slice(0, 6);
  const topHtml = card(
    "Most active today",
    heavyRows.length
      ? table(
          [{ label: "User" }, { label: "Downloads", className: "text-right" }, { label: "Data", className: "text-right" }],
          heavyRows.map((r) => ({
            href: `/admin/users/${encodeURIComponent(r.user_id)}`,
            cells: [userLink(users.get(r.user_id), r.user_id), num(r.jobs_requested), h(formatBytes(r.total_output_bytes || 0))],
          })),
        )
      : empty("No downloads yet today"),
    { flush: true, action: `<a href="/admin/usage" class="link text-sm">Usage</a>` },
  );

  const recent = jobs.slice(0, 8);
  const recentHtml = card(
    "Latest downloads",
    table(
      [{ label: "User" }, { label: "Video" }, { label: "Status" }, { label: "When" }],
      recent.map((j) => ({
        cells: [
          nameLink(usersByName, j.user),
          videoLink(j.url),
          j.status === "failed" ? `${statusBadge("failed")} <span class="ml-1 text-xs text-slate-500">${h(friendlyError(j))}</span>` : statusBadge(j.status),
          when(j.created_at),
        ],
      })),
      "No downloads yet",
    ),
    { flush: true },
  );

  return {
    title: "Overview",
    description: "What needs your attention and what's happening right now.",
    body: `
      ${attentionHtml}
      ${statsHtml}
      <div class="grid grid-cols-1 gap-5 xl:grid-cols-2">${runningHtml}${topHtml}</div>
      ${recentHtml}
    `,
  };
}

function attentionItem(tone, title, sub, href, cta) {
  const dot = tone === "red" ? "bg-rose-500" : "bg-amber-500";
  return `
    <a href="${h(href)}" class="panel flex items-center gap-4 px-5 py-4 transition hover:shadow-md">
      <span class="h-2.5 w-2.5 shrink-0 rounded-full ${dot}"></span>
      <span class="min-w-0 flex-1">
        <span class="block font-medium text-slate-900">${h(title)}</span>
        <span class="block truncate text-sm text-slate-500">${h(sub)}</span>
      </span>
      <span class="btn shrink-0 px-3 py-1.5 text-sm font-medium">${h(cta)}</span>
    </a>`;
}
