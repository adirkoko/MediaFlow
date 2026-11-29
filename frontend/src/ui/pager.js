// Page navigation shared by the user History page and the admin lists.
// Lists load one page at a time; this renders "Showing 26–50 of 312" and
// a compact set of page links: ‹ 1 … 4 5 6 … 13 ›

import { escapeHtml } from "../utils/format.js";

/** Page numbers to show, with null where a gap ("…") goes. */
export function pageWindow(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2, pages - 1].forEach((n) => set.add(n));
  const nums = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i && n - nums[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}

/**
 * href(page) builds the link for a page, so the page number lives in the URL.
 * Returns "" when everything fits on one page.
 */
export function pagerHtml({ page, pages, total, pageSize, href, noun = "items", compact = false }) {
  if (total <= pageSize) return "";
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const link = (n, label, { aria = "", disabled = false, current = false } = {}) =>
    disabled
      ? `<span class="pager-btn disabled" aria-hidden="true">${label}</span>`
      : `<a href="${escapeHtml(href(n))}" class="pager-btn ${current ? "current" : ""}" ${current ? 'aria-current="page"' : ""} ${aria ? `aria-label="${aria}"` : ""}>${label}</a>`;

  const numbers = compact
    ? `<span class="px-2 text-sm tabular-nums text-slate-500">${page} / ${pages}</span>`
    : pageWindow(page, pages)
        .map((n) => (n === null ? `<span class="pager-gap">…</span>` : link(n, String(n), { current: n === page })))
        .join("");

  return `
    <nav class="pager" aria-label="Pages">
      <span class="pager-info">Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()} ${escapeHtml(noun)}</span>
      <div class="pager-pages">
        ${link(page - 1, "‹", { aria: "Previous page", disabled: page <= 1 })}
        ${numbers}
        ${link(page + 1, "›", { aria: "Next page", disabled: page >= pages })}
      </div>
    </nav>`;
}

/** Same URL with ?page=n (page 1 drops the parameter). */
export function pageHref(n, base = window.location.pathname + window.location.search) {
  const url = new URL(base, window.location.origin);
  if (n <= 1) url.searchParams.delete("page");
  else url.searchParams.set("page", String(n));
  return url.pathname + url.search;
}

export function pageFromParams(params) {
  return Math.max(1, Number(params.get("page")) || 1);
}
