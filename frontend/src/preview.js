// Link input, preview loading and the format options shown on the media card.

import { api } from "./api/client.js";
import { detachCurrentJob, renderCard, setCurrentJob } from "./card.js";
import { refreshJobs, renderTray } from "./downloads.js";
import { addSessionJob, saveJobMeta } from "./jobs/helpers.js";
import { getToken } from "./session.js";
import { FALLBACK_VIDEO_QUALITIES, state } from "./state.js";
import { els } from "./ui/elements.js";
import { friendlyMessage } from "./ui/friendly.js";
import { clearMessage, setMessage, showCopyToast } from "./ui/messages.js";
import { copyText } from "./utils/clipboard.js";
import { formatBytes } from "./utils/format.js";

const QUALITY_ORDER = ["144p", "240p", "360p", "480p", "720p", "1080p", "1440p", "2160p"];

// ---------- Link input ----------

export function onUrlInput() {
  window.clearTimeout(state.previewTimer);
  renderUrlControls();
  const url = els.jobUrl.value.trim();
  if (url.length < 5) {
    resetCard();
    return;
  }
  state.previewTimer = window.setTimeout(loadPreview, 600);
}

/** The input was filled by code (resume, retry): sync controls, no new preview. */
export function onUrlSet() {
  renderUrlControls();
  if (state.preview && state.preview.url !== els.jobUrl.value.trim()) {
    state.preview = null;
    state.transcript = null;
  }
}

export function previewNow() {
  window.clearTimeout(state.previewTimer);
  if (els.jobUrl.value.trim().length >= 5) loadPreview();
}

export async function pasteFromClipboard() {
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (!text) return;
    els.jobUrl.value = text;
    renderUrlControls();
    previewNow();
  } catch {
    els.jobUrl.focus();
    setMessage("preview", "Your browser didn't allow pasting from here. Click the box and press Ctrl+V (or Cmd+V).", "info");
  }
}

export function clearLink() {
  els.jobUrl.value = "";
  resetCard();
  renderUrlControls();
  els.jobUrl.focus();
}

export function renderUrlControls() {
  const hasText = els.jobUrl.value.length > 0;
  els.btnClearUrl.classList.toggle("hidden", !hasText);
  els.btnPaste.classList.toggle("hidden", hasText || !navigator.clipboard?.readText);
}

function resetCard() {
  state.previewRequestId += 1;
  state.preview = null;
  state.transcript = null;
  detachCurrentJob();
  clearMessage("preview");
  els.previewLoading.classList.add("hidden");
  renderCard();
  renderTray();
}

async function loadPreview({ force = false } = {}) {
  const url = els.jobUrl.value.trim();
  if (!url || !getToken()) return;
  if (!force && state.preview?.url === url && !state.currentJobId) return;
  if (!force && state.currentJob?.url === url) return;

  const requestId = ++state.previewRequestId;
  detachCurrentJob();
  clearMessage("preview");
  state.preview = null;
  state.transcript = null;
  renderCard();
  renderTray();
  els.previewLoading.classList.remove("hidden");

  try {
    const preview = await api("/jobs/preview", { method: "POST", body: JSON.stringify({ url }) });
    if (requestId !== state.previewRequestId) return;
    state.preview = preview;
    state.mode = "audio";
    state.quality = "best";
    renderCard();
  } catch (err) {
    if (requestId === state.previewRequestId) setMessage("preview", friendlyMessage(err, "We couldn't open that link. Check it and try again."), "error");
  } finally {
    if (requestId === state.previewRequestId) els.previewLoading.classList.add("hidden");
  }
}

/** From a finished download back to the format choice for the same link. */
export async function anotherFormat() {
  const url = state.currentJob?.url || els.jobUrl.value.trim();
  detachCurrentJob();
  renderTray();
  if (state.preview?.url === url) {
    renderCard();
    return;
  }
  if (url) {
    els.jobUrl.value = url;
    renderUrlControls();
    await loadPreview({ force: true });
  }
}

// ---------- Format options ----------

export function renderOptions() {
  const p = state.preview;
  if (!p) return;
  const isVideo = state.mode === "video";

  for (const [button, active] of [
    [els.modeAudio, !isVideo],
    [els.modeVideo, isVideo],
  ]) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-checked", String(active));
  }

  els.qualityWrap.classList.toggle("hidden", !isVideo);
  if (isVideo) renderQualitySelect();

  els.btnCreate.textContent = p.is_playlist
    ? `Download playlist as ZIP`
    : isVideo
      ? "Download video"
      : "Download MP3";

  const audioSize = !isVideo && p.audio_filesize_bytes ? `About ${formatBytes(p.audio_filesize_bytes)}` : "";
  const playlistNote = p.is_playlist ? `${p.playlist_count || "All"} items, packed into one ZIP file` : "";
  els.optionsNote.textContent = playlistNote || audioSize;
  els.optionsNote.classList.toggle("hidden", !els.optionsNote.textContent);
}

export function setMode(mode) {
  state.mode = mode;
  if (mode === "audio") state.quality = "best";
  renderOptions();
}

export function setQuality(quality) {
  state.quality = quality;
  renderOptions();
}

function availableQualities() {
  const fromPreview = state.preview?.video_qualities || [];
  return fromPreview.length > 0 ? fromPreview : FALLBACK_VIDEO_QUALITIES;
}

function overLimit(quality) {
  const max = state.limits?.max_video_quality;
  if (!max || max === "best" || quality === "best") return false;
  return QUALITY_ORDER.indexOf(quality) > QUALITY_ORDER.indexOf(max);
}

function renderQualitySelect() {
  const qualities = availableQualities();
  const allowed = qualities.filter((q) => !overLimit(q.quality));
  if (!allowed.some((q) => q.quality === state.quality)) state.quality = allowed[0]?.quality || "best";

  els.qualitySelect.replaceChildren(
    ...qualities.map((q) => {
      const option = document.createElement("option");
      option.value = q.quality;
      const name = q.quality === "best" ? `Best available${q.height ? ` (${q.height}p)` : ""}` : q.quality;
      const size = q.filesize_bytes ? `  ·  ${formatBytes(q.filesize_bytes)}` : "";
      option.textContent = overLimit(q.quality) ? `${name}  ·  not in your plan` : `${name}${size}`;
      option.disabled = overLimit(q.quality);
      option.selected = q.quality === state.quality;
      return option;
    }),
  );
}

// ---------- Actions ----------

export async function createJob() {
  const p = state.preview;
  if (!p) return;
  clearMessage("preview");
  els.btnCreate.disabled = true;
  try {
    const data = await api("/jobs", {
      method: "POST",
      body: JSON.stringify({
        url: p.url,
        mode: state.mode,
        quality: state.mode === "audio" ? "best" : state.quality || "best",
      }),
    });
    saveJobMeta(data.job_id, {
      title: p.title,
      thumbnail: p.thumbnail,
      uploader: p.uploader,
      is_playlist: Boolean(p.is_playlist),
      url: p.url,
    });
    addSessionJob(data.job_id);
    await setCurrentJob(data.job_id, {
      notice: data.reused ? "This download was already running, so you're seeing that one." : "",
    });
    refreshJobs().catch(() => {});
  } finally {
    els.btnCreate.disabled = false;
  }
}

export async function copyTranscript() {
  const url = state.currentJob?.url || state.preview?.url;
  if (url) await copyTranscriptFor(url, { onCard: true });
}

/** Fetch (once) and copy the transcript for a YouTube link. */
export async function copyTranscriptFor(url, { onCard = false } = {}) {
  if (!url || state.transcriptLoading) return;

  if (state.transcript?.url !== url) {
    state.transcriptLoading = true;
    if (onCard) renderCard();
    else showCopyToast("Getting the transcript...");
    try {
      state.transcript = await api("/jobs/transcript", { method: "POST", body: JSON.stringify({ url }) });
    } finally {
      state.transcriptLoading = false;
      if (onCard) renderCard();
    }
  }

  try {
    await copyText(state.transcript.text);
  } catch {
    // Some browsers refuse clipboard writes after a slow request; the transcript
    // is cached, so a second click copies it immediately.
    const msg = "The transcript is ready. Click Copy transcript again to copy it.";
    if (onCard) setMessage("card", msg, "info");
    else showCopyToast(msg);
    return;
  }
  const t = state.transcript;
  const words = t.text.split(/\s+/).filter(Boolean).length;
  showCopyToast(`Transcript copied · ${words.toLocaleString()} words${t.is_auto_generated ? " (auto-generated)" : ""}`);
}
