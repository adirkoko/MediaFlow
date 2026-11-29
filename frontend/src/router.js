// Switches the signed-in user app between the home view ("/") and History ("/history").
// /admin has its own router in admin/index.js.

import { stopHistory, renderHistoryPage } from "./history.js";
import { els } from "./ui/elements.js";

export function isHistoryView() {
  return window.location.pathname.replace(/\/+$/, "") === "/history";
}

export function goTo(path, { replace = false } = {}) {
  const current = window.location.pathname + window.location.search;
  if (current !== path) window.history[replace ? "replaceState" : "pushState"]({}, "", path);
  renderView();
}

export function renderView() {
  if (window.location.pathname.startsWith("/admin")) return;
  const history = isHistoryView();
  els.homeView.classList.toggle("hidden", history);
  els.historyView.classList.toggle("hidden", !history);
  els.appHeader.classList.toggle("max-w-xl", !history);
  els.appHeader.classList.toggle("max-w-5xl", history);
  els.btnHistory.classList.toggle("active", history);
  if (history) {
    els.btnHistory.setAttribute("aria-current", "page");
    document.title = "History · MediaFlow";
    renderHistoryPage();
  } else {
    els.btnHistory.removeAttribute("aria-current");
    document.title = "MediaFlow";
    stopHistory();
  }
}

/** In-app links: <a data-nav> plus page links inside the History page. */
export function initRouter() {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target.closest("a[data-nav], #history-view a[href^='/history']");
    if (!link) return;
    event.preventDefault();
    goTo(link.getAttribute("href"));
    window.scrollTo({ top: 0 });
  });
  window.addEventListener("popstate", renderView);
}
