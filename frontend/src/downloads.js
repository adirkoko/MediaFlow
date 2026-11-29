// Downloads outside the main card: "Also downloading" on the home view, plus the
// actions (save, cancel, retry) shared by the card, the tray and the History page.

import { API_BASE, api, errorFromResponse } from "./api/client.js";
import { detachCurrentJob, renderCard, setCurrentJob } from "./card.js";
import { rerenderHistory } from "./history.js";
import {
  addSessionJob,
  formatLabel,
  friendlyError,
  getJobMeta,
  getSavedState,
  isActiveJob,
  jobTitle,
  needsAttention,
  saveJobMeta,
  sessionJobIds,
  setSavedState,
} from "./jobs/helpers.js";
import { goTo } from "./router.js";
import { authHeaders, getToken } from "./session.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { showCopyToast } from "./ui/messages.js";
import { copyText } from "./utils/clipboard.js";
import { clampPercent, escapeHtml } from "./utils/format.js";

// Only the newest jobs are needed here; History loads its own pages.
const RECENT_LIMIT = 20;

// ---------- Data ----------

export async function refreshJobs() {
  if (!getToken()) {
    state.jobs = [];
    renderTray();
    return;
  }
  const jobs = await api(`/jobs?limit=${RECENT_LIMIT}`, { silent: true });
  state.jobs = Array.isArray(jobs) ? jobs : [];

  // Keep the card in sync if live streaming is not running for it.
  const current = state.jobs.find((j) => j.job_id === state.currentJobId);
  if (current && !state.liveAbort && state.currentJob?.status !== current.status) {
    state.currentJob = { ...state.currentJob, ...current };
    renderCard();
  }
  renderTray();
}

/** After sign-in: put an in-progress download back on the card. */
export async function resumeActiveJob() {
  await refreshJobs();
  const session = new Set(sessionJobIds());
  const active =
    state.jobs.find((j) => isActiveJob(j) && session.has(j.job_id)) || state.jobs.find(isActiveJob);
  if (!active || state.currentJobId || state.preview) return;
  addSessionJob(active.job_id);
  els.jobUrl.value = active.url || "";
  els.jobUrl.dispatchEvent(new CustomEvent("mf:url-set"));
  await setCurrentJob(active.job_id);
}

export function startSmartRefresh() {
  window.clearTimeout(state.refreshTimer);
  const tick = async () => {
    try {
      if (getToken() && !document.hidden) await refreshJobs();
    } catch {
      // Background refresh stays quiet.
    } finally {
      const busy = state.jobs.some(isActiveJob);
      state.refreshTimer = window.setTimeout(tick, busy ? 2500 : 15000);
    }
  };
  state.refreshTimer = window.setTimeout(tick, 1500);
}

// ---------- "Also downloading" ----------

export function renderTray() {
  const items = sessionJobIds()
    .filter((id) => id !== state.currentJobId)
    .map((id) => state.jobs.find((j) => j.job_id === id))
    .filter((job) => job && needsAttention(job, getSavedState(job.job_id)));

  els.tray.classList.toggle("hidden", items.length === 0);
  els.trayList.innerHTML = items.map(trayRowHtml).join("");

  const activeElsewhere = state.jobs.some((j) => isActiveJob(j) && j.job_id !== state.currentJobId);
  els.historyDot.classList.toggle("hidden", !activeElsewhere);
}

function trayRowHtml(job) {
  const id = escapeHtml(job.job_id);
  const pct = clampPercent(job.progress_percent);
  let sub;
  let right;
  if (isActiveJob(job)) {
    sub = `<span class="mt-1.5 block mini-track"><span class="mini-bar block" style="width:${job.status === "queued" ? 0 : pct}%"></span></span>`;
    right = `<span class="w-16 shrink-0 text-right text-xs tabular-nums text-slate-500">${job.status === "running" ? `${pct}%` : "Waiting"}</span>`;
  } else if (job.status === "failed") {
    sub = `<span class="block truncate text-xs text-rose-600">${escapeHtml(friendlyError(job))}</span>`;
    right = `
      <button type="button" class="btn h-8 shrink-0 px-3 text-xs font-medium" data-retry="${id}">Try again</button>
      <button type="button" class="icon-btn shrink-0" data-dismiss="${id}" aria-label="Hide this">
        <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6.3 5.3a1 1 0 0 0-1.4 1.4L8.6 10l-3.7 3.3a1 1 0 1 0 1.4 1.4L10 11.4l3.3 3.3a1 1 0 0 0 1.4-1.4L11.4 10l3.3-3.3a1 1 0 0 0-1.4-1.4L10 8.6 6.3 5.3Z"/></svg>
      </button>`;
  } else {
    sub = `<span class="block text-xs text-slate-500">${escapeHtml(formatLabel(job))} · ready to save</span>`;
    right = `<button type="button" class="btn-primary h-8 shrink-0 px-3 text-xs font-semibold" data-save="${id}">Save</button>`;
  }
  return `
    <div class="flex items-center gap-2 px-4 py-3">
      <button type="button" class="min-w-0 flex-1 text-left" data-show="${id}">
        <span class="block truncate text-sm font-medium">${escapeHtml(jobTitle(job))}</span>
        ${sub}
      </button>
      ${right}
    </div>
  `;
}

export function dismissJob(jobId) {
  setSavedState(jobId, "dismissed");
  renderTray();
}

// ---------- Actions ----------

export function findJob(jobId) {
  if (state.currentJob?.job_id === jobId) return state.currentJob;
  return (
    state.jobs.find((j) => j.job_id === jobId) ||
    state.history.items.find((j) => j.job_id === jobId) ||
    null
  );
}

/** Download the finished file to the user's device. */
export async function saveJob(jobId) {
  const job = findJob(jobId);
  try {
    await downloadFile(`/jobs/${jobId}/download`, job?.output_filename);
    setSavedState(jobId, "saved");
    showCopyToast("Saved to your device");
  } catch (err) {
    if (err.status === 500 || err.status === 404) {
      setSavedState(jobId, "expired");
      showCopyToast("This file has expired");
    } else {
      throw err;
    }
  } finally {
    renderCard();
    renderTray();
    rerenderHistory();
  }
}

export async function cancelJob(jobId) {
  await api(`/jobs/${jobId}/cancel`, { method: "POST" });
  await refreshJobs();
}

/** Start the same request again and show it on the main card. */
export async function retryJob(jobId) {
  const job = findJob(jobId);
  if (!job?.url) return;
  const data = await api("/jobs", {
    method: "POST",
    body: JSON.stringify({ url: job.url, mode: job.mode, quality: job.quality }),
  });
  const meta = getJobMeta(job.job_id);
  if (meta) saveJobMeta(data.job_id, meta);
  addSessionJob(data.job_id);
  goTo("/");
  if (els.jobUrl.value.trim() !== job.url) {
    detachCurrentJob();
    els.jobUrl.value = job.url;
    els.jobUrl.dispatchEvent(new CustomEvent("mf:url-set"));
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  await setCurrentJob(data.job_id);
  refreshJobs().catch(() => {});
}

/** Bring a download from "Also downloading" onto the main card. */
export async function showOnCard(jobId) {
  const job = findJob(jobId);
  detachCurrentJob();
  if (job?.url && els.jobUrl.value.trim() !== job.url) {
    els.jobUrl.value = job.url;
    els.jobUrl.dispatchEvent(new CustomEvent("mf:url-set"));
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  await setCurrentJob(jobId);
  renderTray();
}

export async function downloadReport(jobId) {
  await downloadFile(`/jobs/${jobId}/report`, "playlist-report.json");
}

export async function copyJobDetails(jobId) {
  const job = findJob(jobId);
  if (!job) return;
  const clean = { ...job, error_message: stripAnsi(job.error_message) };
  await copyText(JSON.stringify(clean, null, 2));
  showCopyToast("Details copied");
}

function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return text ? String(text).replace(/\u001b\[[0-9;]*m/g, "") : text;
}

async function downloadFile(path, fallbackName) {
  const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  if (!res.ok) {
    const text = await res.text();
    let data = text;
    try {
      data = JSON.parse(text);
    } catch {
      // keep text
    }
    throw errorFromResponse(res, data);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filenameFromContentDisposition(res) || fallbackName || "download";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function filenameFromContentDisposition(res) {
  const header = res.headers.get("Content-Disposition");
  if (!header) return null;
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match) {
    const raw = utf8Match[1].trim().replace(/^"|"$/g, "");
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  const asciiMatch = header.match(/filename="?([^";]+)"?/i);
  return asciiMatch ? asciiMatch[1].trim() : null;
}
