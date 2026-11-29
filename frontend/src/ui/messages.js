import { els } from "./elements.js";

const TARGETS = {
  auth: () => els.authMessage,
  preview: () => els.previewMessage,
  card: () => els.cardMessage,
  history: () => els.historyMessage,
};

const TONES = {
  error: "border-rose-200 bg-rose-50 text-rose-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  info: "border-slate-200 bg-white/80 text-slate-600",
};

export function setMessage(target, message, type = "info") {
  const el = TARGETS[target]?.();
  if (!el) return;
  // Keep the layout classes from the markup (margins etc.); only swap the message styling.
  if (el.dataset.baseClass === undefined) {
    el.dataset.baseClass = el.className.split(/\s+/).filter((c) => c && c !== "hidden").join(" ");
  }
  const base = el.dataset.baseClass;
  if (!message) {
    el.textContent = "";
    el.className = `${base} hidden`;
    return;
  }
  el.textContent = message;
  el.className = `${base} rounded-xl border px-3 py-2 ${TONES[type] || TONES.info}`;
}

export function clearMessage(target) {
  if (target === "all") {
    for (const name of Object.keys(TARGETS)) clearMessage(name);
    return;
  }
  setMessage(target, "");
}

export function showCopyToast(message) {
  if (!els.copyToast) return;
  els.copyToast.textContent = message;
  els.copyToast.classList.remove("hidden", "show");
  void els.copyToast.offsetWidth;
  els.copyToast.classList.add("show");
  window.clearTimeout(showCopyToast.timer);
  showCopyToast.timer = window.setTimeout(() => {
    els.copyToast.classList.add("hidden");
    els.copyToast.classList.remove("show");
  }, 1500);
}
