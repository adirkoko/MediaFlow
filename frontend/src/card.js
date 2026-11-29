// The main media card: one link, from choosing a format to saving the file.

import { API_BASE, api } from "./api/client.js";
import { refreshJobs } from "./downloads.js";
import {
  formatLabel,
  friendlyError,
  getJobMeta,
  getSavedState,
  isActiveJob,
  isActiveStatus,
  isPlaylistJob,
  jobTitle,
  stageText,
  statsText,
} from "./jobs/helpers.js";
import { renderOptions } from "./preview.js";
import { authHeaders, getToken } from "./session.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { clearMessage, setMessage } from "./ui/messages.js";
import { clampPercent, formatDuration } from "./utils/format.js";

// ---------- Attaching a download to the card ----------

export async function setCurrentJob(jobId, { notice = "" } = {}) {
  if (state.currentJobId !== jobId) stopLive();
  state.currentJobId = jobId;
  state.currentJob = state.jobs.find((j) => j.job_id === jobId) || null;
  clearMessage("card");
  renderCard();
  const job = await api(`/jobs/${jobId}`, { silent: true });
  if (state.currentJobId !== jobId) return;
  state.currentJob = job;
  renderCard();
  if (notice) setMessage("card", notice, "info");
  if (isActiveJob(job)) startLive(jobId);
}

/** Let go of the current download; if it still needs attention it shows under the card. */
export function detachCurrentJob() {
  if (!state.currentJobId) return;
  stopLive();
  state.currentJobId = null;
  state.currentJob = null;
  clearMessage("card");
}

// ---------- Rendering ----------

export function renderCard() {
  const job = state.currentJob;
  const p = state.preview;
  const hasJob = Boolean(state.currentJobId);
  const visible = hasJob || Boolean(p);
  els.mediaCard.classList.toggle("hidden", !visible);
  if (!visible) return;
  els.previewLoading.classList.add("hidden");

  renderHeader(job, p);

  els.paneOptions.classList.toggle("hidden", hasJob);
  const active = hasJob && (!job || isActiveJob(job));
  els.paneProgress.classList.toggle("hidden", !active);
  els.paneResult.classList.toggle("hidden", !hasJob || active);

  if (!hasJob) {
    renderOptions();
  } else if (active) {
    renderProgress(job);
  } else {
    renderResult(job);
  }

  const playlist = hasJob ? isPlaylistJob(job) || p?.is_playlist : p?.is_playlist;
  els.transcriptRow.classList.toggle("hidden", Boolean(playlist));
  els.btnTranscript.disabled = state.transcriptLoading;
  els.transcriptLabel.textContent = state.transcriptLoading ? "Getting transcript..." : "Copy transcript";
}

function renderHeader(job, p) {
  const sameLink = job && p && p.url === job.url;
  const meta = job ? getJobMeta(job.job_id) : null;
  const source = !job || sameLink ? p : null;

  const thumb = source?.thumbnail || meta?.thumbnail || "";
  els.mediaThumb.src = thumb;
  els.mediaThumb.classList.toggle("invisible", !thumb);

  els.mediaTitle.textContent = source?.title || (job ? jobTitle(job) : "Loading...");

  let parts;
  if (source) {
    parts = [
      source.uploader,
      source.is_playlist ? `Playlist · ${source.playlist_count || "?"} items` : formatDuration(source.duration_seconds),
    ];
  } else {
    parts = [meta?.uploader, job ? formatLabel(job) : ""];
  }
  els.mediaMeta.textContent = parts.filter((x) => x && x !== "--").join(" · ");
}

function renderProgress(job) {
  if (!job) {
    els.jobStage.textContent = "Starting";
    els.jobPercent.textContent = "";
    els.jobBar.classList.add("indeterminate");
    els.jobStats.textContent = "";
    return;
  }
  const pct = clampPercent(job.progress_percent);
  const waiting = job.status === "queued" || pct === 0;
  els.jobStage.textContent = `${stageText(job)}${job.status === "running" ? "..." : ""}`;
  els.jobPercent.textContent = waiting ? "" : `${pct}%`;
  els.jobBar.classList.toggle("indeterminate", waiting);
  els.jobBar.style.width = waiting ? "" : `${pct}%`;
  els.jobStats.textContent = statsText(job) || (job.status === "queued" ? "You're in line. It will start in a moment." : "");

  const canceling = String(job.stage || "").startsWith("cancel");
  els.btnCancel.disabled = canceling;
  els.btnCancel.textContent = canceling ? "Canceling..." : "Cancel";
}

function renderResult(job) {
  const saved = getSavedState(job.job_id);
  let icon = ["ok", "✓"];
  let title = "Ready to save";
  let text = job.output_filename || "";
  let save = false;
  let retry = "";

  if (job.status === "succeeded") {
    if (typeof job.playlist_total === "number") {
      const failed = job.playlist_failed || 0;
      text = `${job.playlist_succeeded || 0} of ${job.playlist_total} videos${failed ? ` · ${failed} couldn't be downloaded` : ""}`;
    }
    if (saved === "saved") {
      title = "Saved";
      text = job.output_filename ? `${job.output_filename}` : "Saved to your device";
    } else if (saved === "expired") {
      icon = ["muted", "–"];
      title = "This file has expired";
      text = "Files are kept for 24 hours. Download it again to get a fresh copy.";
      retry = "Download again";
    } else {
      save = true;
    }
  } else if (job.status === "failed") {
    icon = ["fail", "!"];
    title = "This download didn't work";
    text = friendlyError(job);
    retry = "Try again";
  } else {
    icon = ["muted", "–"];
    title = "You canceled this download";
    text = "";
    retry = "Start again";
  }

  els.jobResultIcon.className = `result-icon ${icon[0]}`;
  els.jobResultIcon.textContent = icon[1];
  els.jobResultTitle.textContent = title;
  els.jobResultText.textContent = text;
  els.jobResultText.title = text;
  els.btnSave.classList.toggle("hidden", !save);
  els.btnRetry.classList.toggle("hidden", !retry || !job.url);
  els.btnRetry.textContent = retry;
}

// ---------- Live progress ----------

export function stopLive() {
  if (state.liveAbort) state.liveAbort.abort();
  state.liveAbort = null;
  state.liveJobId = null;
}

function startLive(jobId) {
  if (!getToken() || (state.liveAbort && state.liveJobId === jobId)) return;
  stopLive();
  state.liveJobId = jobId;
  state.liveAbort = new AbortController();
  streamEvents(jobId, state.liveAbort.signal).catch((err) => {
    if (err.name !== "AbortError" && state.currentJobId === jobId) pollCurrent(jobId);
  });
}

async function onFinished(jobId) {
  state.currentJob = await api(`/jobs/${jobId}`, { silent: true });
  renderCard();
  refreshJobs().catch(() => {});
}

async function pollCurrent(jobId) {
  while (state.currentJobId === jobId && isActiveJob(state.currentJob)) {
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    if (state.currentJobId !== jobId) return;
    try {
      state.currentJob = await api(`/jobs/${jobId}`, { silent: true });
      renderCard();
    } catch {
      return;
    }
  }
}

async function streamEvents(jobId, signal) {
  const res = await fetch(`${API_BASE}/jobs/${jobId}/events`, { headers: authHeaders(), signal });
  if (!res.ok || !res.body) throw new Error(res.statusText || "Stream failed");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const line = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      let payload;
      try {
        payload = JSON.parse(line.slice(6));
      } catch {
        continue;
      }
      if (payload.job_id !== state.currentJobId) continue;
      state.currentJob = { ...(state.currentJob || {}), ...payload };
      if (payload.status && !isActiveStatus(payload.status)) {
        await onFinished(jobId);
      } else {
        renderCard();
      }
    }
  }
  if (state.liveJobId === jobId) state.liveAbort = null;
}
