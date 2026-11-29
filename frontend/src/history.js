// History page: the user's downloads, one page at a time, with a details card
// for the selected one. The newest download is selected by default.

import { apiPage } from "./api/client.js";
import { cancelJob, copyJobDetails, downloadReport, retryJob, saveJob } from "./downloads.js";
import {
  formatLabel,
  friendlyError,
  getJobMeta,
  getSavedState,
  isActiveJob,
  isPlaylistJob,
  jobTitle,
  stageText,
  statsText,
} from "./jobs/helpers.js";
import { copyTranscriptFor } from "./preview.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { friendlyMessage } from "./ui/friendly.js";
import { clearMessage, setMessage } from "./ui/messages.js";
import { pageFromParams, pagerHtml } from "./ui/pager.js";
import { clampPercent, escapeHtml as h, formatDuration, timeAgo } from "./utils/format.js";

const POLL_MS = 3000;

export function stopHistory() {
  window.clearTimeout(state.historyTimer);
  state.historyTimer = null;
}

export async function renderHistoryPage({ quiet = false } = {}) {
  stopHistory();
  const params = new URLSearchParams(window.location.search);
  const page = pageFromParams(params);
  const hs = state.history;
  if (!quiet && (!hs.loaded || hs.page !== page)) renderLoading();

  try {
    const result = await apiPage("/jobs", { page, pageSize: hs.pageSize, silent: true });
    // A page past the end (e.g. after files expired) falls back to the last page.
    if (result.page > result.pages && result.total > 0) {
      window.history.replaceState({}, "", pageUrl(result.pages));
      return renderHistoryPage({ quiet });
    }
    Object.assign(hs, { page: result.page, items: result.data || [], total: result.total, pages: result.pages, loaded: true });
  } catch (err) {
    setMessage("history", friendlyMessage(err, "We couldn't load your downloads. Try refreshing the page."), "error");
    return;
  }
  clearMessage("history");

  const wanted = params.get("id");
  hs.selectedId = hs.items.some((j) => j.job_id === wanted) ? wanted : hs.items[0]?.job_id || null;
  render();

  // Keep progress fresh while something on this page is still running.
  if (hs.items.some(isActiveJob)) {
    state.historyTimer = window.setTimeout(() => renderHistoryPage({ quiet: true }), POLL_MS);
  }
}

export function selectHistoryItem(jobId) {
  state.history.selectedId = jobId;
  window.history.replaceState({}, "", pageUrl(state.history.page, jobId));
  render();
  if (window.matchMedia("(max-width: 1023px)").matches) {
    document.getElementById("history-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/** Re-render after a local change (saved, dismissed) without refetching. */
export function rerenderHistory() {
  if (state.history.loaded) render();
}

function pageUrl(page, id = null) {
  const p = new URLSearchParams();
  if (page > 1) p.set("page", String(page));
  if (id) p.set("id", id);
  const q = p.toString();
  return `/history${q ? `?${q}` : ""}`;
}

// ---------- Rendering ----------

function renderLoading() {
  els.historyBody.innerHTML = `
    <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div class="panel p-3">${'<div class="skeleton my-2 h-12 rounded-lg"></div>'.repeat(5)}</div>
      <div class="panel p-5"><div class="skeleton aspect-video rounded-xl"></div><div class="skeleton mt-4 h-5 w-2/3 rounded"></div></div>
    </div>`;
}

function render() {
  const hs = state.history;
  if (!hs.total) {
    els.historyBody.innerHTML = emptyState();
    return;
  }
  const selected = hs.items.find((j) => j.job_id === hs.selectedId) || null;
  els.historyBody.innerHTML = `
    <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section class="panel overflow-hidden" aria-label="Downloads">
        <ul class="divide-y divide-slate-100">${hs.items.map(rowHtml).join("")}</ul>
        ${pagerHtml({
          page: hs.page,
          pages: hs.pages,
          total: hs.total,
          pageSize: hs.pageSize,
          noun: "downloads",
          compact: true,
          href: (n) => pageUrl(n),
        })}
      </section>
      <section id="history-detail" class="lg:sticky lg:top-6" aria-live="polite">
        ${selected ? detailHtml(selected) : ""}
      </section>
    </div>`;
}

function emptyState() {
  return `
    <div class="panel mx-auto max-w-md px-6 py-14 text-center">
      <div class="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
        <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/></svg>
      </div>
      <h2 class="text-lg font-semibold">No downloads yet</h2>
      <p class="mt-1.5 text-sm text-slate-500">When you download something, it will show up here so you can find it again.</p>
      <a href="/" data-nav class="btn-primary mt-6 h-10 px-5 text-sm font-semibold">Download your first video</a>
    </div>`;
}

function rowHtml(job) {
  const meta = getJobMeta(job.job_id);
  const selected = job.job_id === state.history.selectedId;
  const thumb = meta?.thumbnail
    ? `<img src="${h(meta.thumbnail)}" alt="" class="h-10 w-[72px] shrink-0 rounded-md bg-slate-100 object-cover" loading="lazy" />`
    : `<span class="grid h-10 w-[72px] shrink-0 place-items-center rounded-md bg-slate-100 text-slate-400">${job.mode === "audio" ? musicIcon() : videoIcon()}</span>`;
  return `
    <li>
      <button type="button" class="history-row ${selected ? "selected" : ""}" data-select="${h(job.job_id)}" aria-current="${selected}">
        ${thumb}
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium text-slate-800">${h(jobTitle(job))}</span>
          <span class="mt-0.5 block truncate text-xs text-slate-500">${h(rowSubtitle(job))}</span>
        </span>
        ${statusChip(job)}
      </button>
    </li>`;
}

function rowSubtitle(job) {
  if (isActiveJob(job)) {
    return job.status === "running" ? `${stageText(job)} · ${clampPercent(job.progress_percent)}%` : "Waiting to start";
  }
  return `${formatLabel(job)} · ${timeAgo(job.finished_at || job.created_at)}`;
}

function statusChip(job) {
  const saved = getSavedState(job.job_id);
  if (isActiveJob(job)) return chip("In progress", "blue");
  if (job.status === "failed") return chip("Didn't work", "red");
  if (job.status === "canceled") return chip("Canceled", "slate");
  if (saved === "saved") return chip("Saved", "slate");
  if (saved === "expired") return chip("Expired", "slate");
  return chip("Ready", "green");
}

function chip(text, tone) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700",
    blue: "bg-blue-50 text-blue-700",
    red: "bg-rose-50 text-rose-700",
    slate: "bg-slate-100 text-slate-600",
  };
  return `<span class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}">${h(text)}</span>`;
}

function detailHtml(job) {
  const meta = getJobMeta(job.job_id);
  const saved = getSavedState(job.job_id);
  const playlist = isPlaylistJob(job);

  const media = meta?.thumbnail
    ? `<div class="p-4 pb-0"><img src="${h(meta.thumbnail)}" alt="" class="aspect-video w-full rounded-xl bg-slate-100 object-cover" /></div>`
    : "";
  const icon = meta?.thumbnail
    ? ""
    : `<span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-400">${job.mode === "audio" ? musicIcon("h-5 w-5") : videoIcon("h-5 w-5")}</span>`;

  // Status line + main action, in plain words.
  let status = "";
  let primary = "";
  if (isActiveJob(job)) {
    const pct = clampPercent(job.progress_percent);
    const waiting = job.status === "queued" || pct === 0;
    status = `
      <div class="mb-2 flex items-baseline justify-between text-sm">
        <span class="font-medium text-slate-700">${h(job.status === "queued" ? "Waiting to start" : `${stageText(job)}...`)}</span>
        <span class="tabular-nums text-slate-500">${waiting ? "" : `${pct}%`}</span>
      </div>
      <div class="progress-track"><div class="progress-bar ${waiting ? "indeterminate" : ""}" style="width:${waiting ? "" : `${pct}%`}"></div></div>
      <div class="mt-2 text-xs text-slate-500">${h(statsText(job) || "This page updates by itself.")}</div>`;
    primary = `<button type="button" class="btn h-10 px-4 text-sm font-medium" data-cancel="${h(job.job_id)}">Cancel download</button>`;
  } else if (job.status === "succeeded" && !saved) {
    status = notice("ok", "Ready to save", playlistLine(job) || "Your file is ready. Save it to your device.");
    primary = `<button type="button" class="btn-primary h-11 w-full text-sm font-semibold" data-save="${h(job.job_id)}">Save file</button>`;
  } else if (job.status === "succeeded" && saved === "saved") {
    status = notice("ok", "Saved to your device", "Need it again? You can download it once more.");
    primary = retryButton(job, "Download again");
  } else if (job.status === "succeeded") {
    status = notice("muted", "This file has expired", "Files are kept for 24 hours. Download it again to get a fresh copy.");
    primary = retryButton(job, "Download again");
  } else if (job.status === "failed") {
    status = notice("fail", "This download didn't work", friendlyError(job));
    primary = retryButton(job, "Try again");
  } else {
    status = notice("muted", "You canceled this download", "");
    primary = retryButton(job, "Start again");
  }

  const facts = [
    ["Format", job.mode === "audio" ? "Audio (MP3)" : job.quality && job.quality !== "best" ? `Video (${job.quality})` : "Video (best quality)"],
    ["Requested", friendlyDate(job.created_at)],
  ];
  if (job.started_at && job.finished_at && job.status === "succeeded") {
    const secs = (new Date(job.finished_at) - new Date(job.started_at)) / 1000;
    if (secs >= 0) facts.push(["Took", secs < 60 ? `${Math.max(1, Math.round(secs))} seconds` : formatDuration(secs)]);
  }
  if (playlist && typeof job.playlist_total === "number") facts.push(["Playlist", `${job.playlist_succeeded || 0} of ${job.playlist_total} videos downloaded`]);
  if (job.output_filename) facts.push(["File name", job.output_filename]);

  const links = [];
  if (job.url && !playlist) links.push(`<button type="button" class="btn h-9 px-3 text-sm font-medium" data-transcript="${h(job.url)}"><svg class="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>Copy transcript</button>`);
  if (job.url) links.push(`<a class="btn h-9 px-3 text-sm font-medium" href="${h(job.url)}" target="_blank" rel="noopener noreferrer"><svg class="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>Open on YouTube</a>`);
  if (playlist && !isActiveJob(job) && typeof job.playlist_total === "number") {
    links.push(`<button type="button" class="btn h-9 px-3 text-sm font-medium" data-report="${h(job.job_id)}"><svg class="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>Which videos failed?</button>`);
  }

  return `
    <article class="panel overflow-hidden">
      ${media}
      <div class="p-5">
        <div class="flex items-start gap-3">
          ${icon}
          <div class="min-w-0">
            <h2 class="break-words text-lg font-semibold leading-snug">${h(jobTitle(job))}</h2>
            <p class="mt-0.5 text-sm text-slate-500">${h([meta?.uploader, playlist ? "Playlist" : ""].filter(Boolean).join(" · ") || formatLabel(job))}</p>
          </div>
        </div>
        <div class="mt-4">${status}</div>
        <div class="mt-4">${primary}</div>
        <dl class="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-sm">
          ${facts.map(([k, v]) => `<dt class="text-slate-400">${h(k)}</dt><dd class="break-words text-slate-700">${h(v)}</dd>`).join("")}
        </dl>
        <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          ${links.join("")}
        </div>
        <div class="mt-3 text-right">
          <button type="button" class="link-muted text-xs" data-json="${h(job.job_id)}" title="Useful if you need to report a problem">Copy details for support</button>
        </div>
      </div>
    </article>`;
}

function notice(tone, title, text) {
  const icon = { ok: "✓", fail: "!", muted: "–" }[tone];
  return `
    <div class="flex items-start gap-3">
      <span class="result-icon ${tone} h-8 w-8 text-sm">${icon}</span>
      <div class="min-w-0">
        <div class="font-medium">${h(title)}</div>
        ${text ? `<div class="text-sm text-slate-500">${h(text)}</div>` : ""}
      </div>
    </div>`;
}

function retryButton(job, label) {
  if (!job.url) return "";
  return `<button type="button" class="btn h-11 w-full text-sm font-semibold" data-retry="${h(job.job_id)}">${h(label)}</button>`;
}

function playlistLine(job) {
  if (typeof job.playlist_total !== "number") return "";
  const failed = job.playlist_failed || 0;
  return `${job.playlist_succeeded || 0} of ${job.playlist_total} videos are in the ZIP file${failed ? `. ${failed} couldn't be downloaded.` : "."}`;
}

function friendlyDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today at ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday at ${time}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" })} at ${time}`;
}

function musicIcon(size = "h-4 w-4") {
  return `<svg class="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
}

function videoIcon(size = "h-4 w-4") {
  return `<svg class="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="15" height="14" rx="2"/><path d="m22 8-5 4 5 4z"/></svg>`;
}

// ---------- Clicks ----------

export function bindHistory(guard) {
  els.historyBody.addEventListener(
    "click",
    guard(async (event) => {
      const el = event.target.closest("[data-select],[data-save],[data-retry],[data-cancel],[data-transcript],[data-report],[data-json]");
      if (!el) return;
      const d = el.dataset;
      if (d.select) return selectHistoryItem(d.select);
      el.disabled = true;
      try {
        if (d.save) await saveJob(d.save);
        else if (d.retry) await retryJob(d.retry);
        else if (d.cancel) {
          await cancelJob(d.cancel);
          await renderHistoryPage({ quiet: true });
        } else if (d.transcript) await copyTranscriptFor(d.transcript);
        else if (d.report) await downloadReport(d.report);
        else if (d.json) await copyJobDetails(d.json);
      } finally {
        el.disabled = false;
      }
    }),
  );
}
