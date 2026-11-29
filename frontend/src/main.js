import "./styles/main.css";

import { openAccessRequestForm } from "./access_request.js";
import { initAdminRouter } from "./admin/index.js";
import { handleExpiredSession, login, logout, onSignedIn, updateTokenStatus } from "./auth.js";
import { renderCard } from "./card.js";
import { cancelJob, dismissJob, retryJob, saveJob, showOnCard, startSmartRefresh } from "./downloads.js";
import { bindHistory } from "./history.js";
import { closeUsage, openUsage, refreshLimits } from "./limits.js";
import {
  anotherFormat,
  clearLink,
  copyTranscript,
  createJob,
  onUrlInput,
  onUrlSet,
  pasteFromClipboard,
  previewNow,
  renderUrlControls,
  setMode,
  setQuality,
} from "./preview.js";
import { initRouter, renderView } from "./router.js";
import { getToken } from "./session.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { friendlyMessage } from "./ui/friendly.js";
import { clearMessage, setMessage } from "./ui/messages.js";
import { initBackground } from "./ui/background.js";
import { initSelects } from "./ui/select.js";

/** Run an action; show any error, in plain words, in the given message slot. */
function guarded(target, action) {
  return async (event) => {
    try {
      clearMessage(target);
      await action(event);
    } catch (err) {
      if (handleExpiredSession(err)) return;
      // A missing transcript is information, not a failure.
      setMessage(target, friendlyMessage(err), err?.code === "NO_TRANSCRIPT" ? "info" : "error");
    }
  };
}

function withButton(button, action) {
  return async (...args) => {
    button.disabled = true;
    try {
      await action(...args);
    } finally {
      button.disabled = false;
    }
  };
}

function bindAuth() {
  els.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    guarded("auth", login)();
  });
  els.btnRequestAccess.addEventListener("click", openAccessRequestForm);
}

function bindHeader() {
  const setMenu = (open) => {
    els.userMenu.classList.toggle("hidden", !open);
    els.btnUserMenu.setAttribute("aria-expanded", String(open));
  };
  els.btnUserMenu.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenu(els.userMenu.classList.contains("hidden"));
  });
  document.addEventListener("click", (event) => {
    if (!els.userMenu.contains(event.target)) setMenu(false);
  });
  els.userMenu.addEventListener("click", () => setMenu(false));

  els.btnUsage.addEventListener("click", openUsage);
  els.btnUsageClose.addEventListener("click", closeUsage);
  els.usageModal.addEventListener("click", (event) => {
    if (event.target === els.usageModal) closeUsage();
  });
  els.btnLogout.addEventListener("click", logout);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    setMenu(false);
    closeUsage();
  });
}

function bindLink() {
  els.urlForm.addEventListener("submit", (event) => {
    event.preventDefault();
    previewNow();
  });
  els.jobUrl.addEventListener("input", onUrlInput);
  els.jobUrl.addEventListener("mf:url-set", onUrlSet);
  els.jobUrl.addEventListener("paste", () => window.setTimeout(previewNow, 0));
  els.btnClearUrl.addEventListener("click", clearLink);
  els.btnPaste.addEventListener("click", pasteFromClipboard);
}

function bindCard() {
  els.modeAudio.addEventListener("click", () => setMode("audio"));
  els.modeVideo.addEventListener("click", () => setMode("video"));
  els.qualitySelect.addEventListener("change", () => setQuality(els.qualitySelect.value));

  els.btnCreate.addEventListener(
    "click",
    guarded("preview", async () => {
      try {
        await createJob();
      } finally {
        refreshLimits();
      }
    }),
  );
  els.btnTranscript.addEventListener("click", guarded("card", copyTranscript));
  els.btnCancel.addEventListener(
    "click",
    guarded("card", withButton(els.btnCancel, async () => {
      await cancelJob(state.currentJobId);
      renderCard();
    })),
  );
  els.btnSave.addEventListener("click", guarded("card", withButton(els.btnSave, () => saveJob(state.currentJobId))));
  els.btnRetry.addEventListener(
    "click",
    guarded("card", withButton(els.btnRetry, async () => {
      try {
        await retryJob(state.currentJobId);
      } finally {
        refreshLimits();
      }
    })),
  );
  els.btnAnother.addEventListener("click", guarded("preview", anotherFormat));
}

/** "Also downloading" rows under the card. */
function bindTray() {
  els.trayList.addEventListener(
    "click",
    guarded("preview", async (event) => {
      const el = event.target.closest("[data-save],[data-retry],[data-dismiss],[data-show]");
      if (!el) return;
      const d = el.dataset;
      if (d.save) return withButton(el, saveJob)(d.save);
      if (d.retry) return withButton(el, retryJob)(d.retry);
      if (d.dismiss) return dismissJob(d.dismiss);
      if (d.show) return showOnCard(d.show);
    }),
  );
}

function init() {
  initBackground();
  initSelects();
  bindAuth();
  bindHeader();
  bindLink();
  bindCard();
  bindTray();
  bindHistory((action) => guarded("history", action));

  updateTokenStatus();
  renderUrlControls();
  renderCard();
  initRouter();
  initAdminRouter();
  startSmartRefresh();

  if (getToken()) {
    renderView();
    onSignedIn();
  } else {
    els.username.focus();
  }
}

init();
