import { formatBytes, formatEta } from "../utils/format.js";

export function isActiveStatus(status) {
  return status === "queued" || status === "running";
}

export function isActiveJob(job) {
  return Boolean(job && isActiveStatus(job.status));
}

const ERROR_MESSAGES = {
  ALL_ITEMS_FAILED: "None of the videos in this playlist could be downloaded.",
  AUTH_REQUIRED: "YouTube only shows this video to signed-in viewers, so it can't be downloaded.",
  CANCELED: "You canceled this download.",
  COPYRIGHT_BLOCKED: "This video is blocked for copyright reasons, so it can't be downloaded.",
  FFMPEG_MISSING: "Something is wrong on our side. Please let the admin know.",
  FORMAT_UNAVAILABLE: "This quality isn't available for this video. Try a different one.",
  INVALID_REQUEST: "This link or format can't be downloaded.",
  NETWORK: "The connection dropped while downloading. Try again.",
  PRIVATE_VIDEO: "This video is private, so it can't be downloaded.",
  RATE_LIMITED: "YouTube is busy right now. Try again in a few minutes.",
  SERVER_RESTART: "The download was interrupted. Try again.",
  UNSUPPORTED_URL: "Only YouTube links can be downloaded.",
  UPSTREAM_ERROR: "YouTube didn't let us download this right now. Try again in a little while.",
  VIDEO_UNAVAILABLE: "This video isn't available anymore.",
};

export function friendlyError(job) {
  if (!job) return "";
  return ERROR_MESSAGES[job.error_code] || "Something went wrong with this download. Try again.";
}

export function stageText(job) {
  if (!job) return "";
  if (job.status === "queued") return "Waiting to start";
  const stage = String(job.stage || "").toLowerCase();
  const item = stage.match(/item (\d+)\/(\d+)/);
  const itemSuffix = item ? ` ${item[1]} of ${item[2]}` : "";
  if (stage.startsWith("cancel")) return "Canceling";
  if (stage.startsWith("extracting")) return "Reading playlist";
  if (stage.startsWith("finalizing")) return `Finishing video${itemSuffix}`;
  if (stage.startsWith("starting item")) return `Starting video${itemSuffix}`;
  if (stage.startsWith("downloading")) return item ? `Downloading video${itemSuffix}` : "Downloading";
  if (stage.startsWith("postprocessing")) return "Preparing your file";
  if (stage.startsWith("packaging")) return "Packing into a ZIP file";
  return "Starting";
}

/** "2.4 MB/s · 1m 12s left" while downloading; empty otherwise. */
export function statsText(job) {
  if (!job || job.status !== "running") return "";
  const parts = [];
  if (typeof job.speed_bps === "number" && job.speed_bps > 0) parts.push(`${formatBytes(job.speed_bps)}/s`);
  if (typeof job.eta_seconds === "number" && job.eta_seconds > 0) parts.push(`${formatEta(job.eta_seconds)} left`);
  return parts.join(" · ");
}

/** Active, ready to save, or failed and not yet dismissed. */
export function needsAttention(job, savedState) {
  if (isActiveJob(job)) return true;
  if (savedState) return false;
  return job?.status === "succeeded" || job?.status === "failed";
}

// ---------- Jobs started in this tab ----------
// Only these show up under "Also downloading"; everything else lives in History.

const SESSION_KEY = "mf_session_jobs";

export function sessionJobIds() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "[]");
  } catch {
    return [];
  }
}

export function addSessionJob(jobId) {
  const ids = sessionJobIds().filter((id) => id !== jobId);
  ids.unshift(jobId);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(ids.slice(0, 20)));
}

export function formatLabel(job) {
  if (!job) return "";
  if (job.output_type === "zip" || isPlaylistJob(job)) return "ZIP";
  if (job.mode === "audio") return "MP3";
  return job.quality && job.quality !== "best" ? `Video ${job.quality}` : "Video";
}

export function isPlaylistJob(job) {
  if (typeof job?.playlist_total === "number" || getJobMeta(job?.job_id)?.is_playlist === true) return true;
  // A link with a playlist id but no single video id is a playlist.
  try {
    const u = new URL(job?.url || "");
    return u.searchParams.has("list") && !u.searchParams.has("v");
  } catch {
    return false;
  }
}

export function jobTitle(job) {
  const meta = getJobMeta(job?.job_id);
  if (meta?.title) return meta.title;
  if (job?.output_filename) return job.output_filename.replace(/\.[a-z0-9]+$/i, "");
  const id = youtubeId(job?.url);
  const kind = isPlaylistJob(job) ? "YouTube playlist" : "YouTube video";
  return id ? `${kind} · ${id}` : kind;
}

function youtubeId(url) {
  try {
    const u = new URL(url);
    return u.searchParams.get("v") || u.searchParams.get("list") || u.pathname.split("/").filter(Boolean).pop() || "";
  } catch {
    return "";
  }
}

// ---------- Local job metadata ----------
// The jobs API does not return the video title, so the title and thumbnail
// shown in the preview are remembered locally when a download starts.

const META_KEY = "mf_job_meta";
const SAVED_KEY = "mf_saved_jobs";
const MAX_ENTRIES = 200;

function readStore(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") || {};
  } catch {
    return {};
  }
}

function writeStore(key, value) {
  const entries = Object.entries(value);
  const trimmed = entries.length > MAX_ENTRIES ? entries.slice(-MAX_ENTRIES) : entries;
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {
    // Storage full or disabled: titles are a nicety, not required.
  }
}

export function getJobMeta(jobId) {
  if (!jobId) return null;
  return readStore(META_KEY)[jobId] || null;
}

export function saveJobMeta(jobId, meta) {
  const store = readStore(META_KEY);
  store[jobId] = meta;
  writeStore(META_KEY, store);
}

export function getSavedState(jobId) {
  return readStore(SAVED_KEY)[jobId] || null;
}

export function setSavedState(jobId, value) {
  const store = readStore(SAVED_KEY);
  store[jobId] = value;
  writeStore(SAVED_KEY, store);
}
