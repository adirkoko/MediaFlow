import { api } from "./api/client.js";
import { getToken } from "./session.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { escapeHtml } from "./utils/format.js";

const LOW_THRESHOLD = 2;

export async function refreshLimits() {
  if (!getToken()) {
    state.limits = null;
    renderLimitHint();
    return;
  }
  try {
    state.limits = await api("/me/limits", { silent: true });
  } catch {
    state.limits = null;
  }
  renderLimitHint();
}

/** Shown only when the user is close to (or at) today's job limit. */
function renderLimitHint() {
  const left = state.limits?.remaining?.today?.jobs;
  const show = typeof left === "number" && left <= LOW_THRESHOLD;
  els.limitHint.classList.toggle("hidden", !show);
  if (!show) return;
  els.limitHint.textContent = left === 0 ? "Daily limit reached" : `${left} left today`;
  els.limitHint.className =
    left === 0
      ? "rounded-full bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-700"
      : "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800";
}

export async function openUsage() {
  els.usageModal.classList.remove("hidden");
  els.usageBody.innerHTML = `<div class="text-slate-500">Loading...</div>`;
  await refreshLimits();
  renderUsage();
  els.btnUsageClose.focus();
}

export function closeUsage() {
  els.usageModal.classList.add("hidden");
}

function renderUsage() {
  const l = state.limits;
  if (!l) {
    els.usageBody.innerHTML = `<div class="text-rose-600">We couldn't load your limits. Try again in a moment.</div>`;
    return;
  }
  const q = l.effective_quota || {};
  const windows = [
    ["Today", "today", q.max_jobs_per_day],
    ["This week", "week", q.max_jobs_per_week],
    ["This month", "month", q.max_jobs_per_month],
  ];

  const rows = windows
    .map(([label, key, limit]) => {
      const used = l.usage?.[key]?.jobs_requested ?? 0;
      return meterRow(label, used, limit);
    })
    .join("");

  const facts = [
    ["Downloads at the same time", l.max_active_jobs ?? "No limit"],
    ["Highest video quality", l.max_video_quality || "Any"],
    ["Videos per playlist", l.playlist_limits?.max_playlist_items_per_job ?? "No limit"],
  ];

  els.usageBody.innerHTML = `
    <div class="grid gap-3">${rows}</div>
    <dl class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3">
      ${facts
        .map(
          ([k, v]) => `<dt class="text-slate-500">${escapeHtml(k)}</dt><dd class="text-right font-medium">${escapeHtml(String(v))}</dd>`,
        )
        .join("")}
    </dl>
  `;
}

function meterRow(label, used, limit) {
  if (limit === null || limit === undefined) {
    return `<div class="flex justify-between"><span>${escapeHtml(label)}</span><span class="text-slate-500">${used} downloads · no limit</span></div>`;
  }
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  const tone = pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  return `
    <div>
      <div class="mb-1 flex justify-between"><span>${escapeHtml(label)}</span><span class="tabular-nums text-slate-500">${used} / ${limit}</span></div>
      <div class="progress-track"><div class="h-full rounded-full ${tone}" style="width:${pct}%"></div></div>
    </div>
  `;
}
