import { api } from "./api/client.js";
import { detachCurrentJob } from "./card.js";
import { renderTray, resumeActiveJob } from "./downloads.js";
import { refreshLimits } from "./limits.js";
import { clearLink } from "./preview.js";
import { goTo, renderView } from "./router.js";
import { getCurrentUserFromToken, getToken, setToken } from "./session.js";
import { state } from "./state.js";
import { els } from "./ui/elements.js";
import { clearMessage, setMessage } from "./ui/messages.js";

/** Switch between the sign-in screen and the app. Also used by /admin. */
export function updateTokenStatus() {
  const signedIn = Boolean(getToken());
  els.loginView.classList.toggle("hidden", signedIn);
  els.appView.classList.toggle("hidden", !signedIn);

  const user = getCurrentUserFromToken();
  const name = user?.username || "Account";
  els.userName.textContent = name;
  els.userAvatar.textContent = name.slice(0, 1);
  els.adminLink.classList.toggle("hidden", user?.role !== "admin");
}

export async function login() {
  const username = els.username.value.trim();
  const password = els.password.value;
  if (!username || !password) {
    setMessage("auth", "Please enter your username and password.", "error");
    return;
  }
  els.btnLogin.disabled = true;
  try {
    const data = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(data.access_token);
    els.password.value = "";
    clearMessage("auth");
    await onSignedIn();
  } finally {
    els.btnLogin.disabled = false;
  }
}

export async function onSignedIn() {
  updateTokenStatus();
  renderView();
  els.jobUrl.focus();
  await Promise.all([resumeActiveJob().catch(() => {}), refreshLimits()]);
}

export function logout() {
  detachCurrentJob();
  setToken(null);
  state.history = { ...state.history, items: [], total: 0, loaded: false, selectedId: null };
  if (window.location.pathname !== "/" && !window.location.pathname.startsWith("/admin")) goTo("/", { replace: true });
  state.jobs = [];
  state.limits = null;
  sessionStorage.removeItem("mf_session_jobs");
  clearLink();
  renderTray();
  clearMessage("all");
  updateTokenStatus();
  els.username.focus();
}

/** Called when any request reports the session is no longer valid. */
export function handleExpiredSession(err) {
  if (err?.status !== 401 || !getToken()) return false;
  logout();
  setMessage("auth", "You were signed out. Please sign in again.", "info");
  return true;
}
