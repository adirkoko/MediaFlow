// Styled dropdowns for every <select class="select"> in the app.
//
// The native <select> stays in the page (hidden) so forms, FormData and existing
// "change" listeners keep working. A button + list in our design is drawn on top.
// New selects (admin pages re-render often) are picked up automatically.

const ENHANCED = "data-cselect";
let openMenu = null;

export function initSelects() {
  enhanceAll(document);
  new MutationObserver((records) => {
    for (const r of records) {
      for (const node of r.addedNodes) {
        if (node.nodeType === 1) enhanceAll(node);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener("mousedown", (e) => {
    if (openMenu && !openMenu.wrap.contains(e.target) && !openMenu.list.contains(e.target)) closeMenu();
  });
  window.addEventListener("resize", closeMenu);
  document.addEventListener("scroll", (e) => {
    if (openMenu && !openMenu.list.contains(e.target)) closeMenu();
  }, true);
}

function enhanceAll(root) {
  const selects = root.matches?.("select.select") ? [root] : root.querySelectorAll?.("select.select") || [];
  selects.forEach((s) => {
    if (!s.hasAttribute(ENHANCED)) enhance(s);
  });
}

function enhance(select) {
  select.setAttribute(ENHANCED, "");
  const wrap = document.createElement("span");
  wrap.className = "cselect";
  // Width utilities on the select decide the wrapper's width.
  const widthClasses = [...select.classList].filter((c) => /^(w-|ml-auto|min-w-|max-w-)/.test(c));
  if (!widthClasses.some((c) => c.startsWith("w-"))) widthClasses.push("w-full");
  wrap.classList.add(...widthClasses);
  if (select.classList.contains("hidden")) wrap.classList.add("hidden");

  const button = document.createElement("button");
  button.type = "button";
  button.className = [...select.classList].filter((c) => !widthClasses.includes(c) && c !== "hidden").join(" ") + " cselect-btn w-full";
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  const label = select.getAttribute("aria-label") || (select.id && document.querySelector(`label[for="${select.id}"]`)?.textContent);
  if (label) button.setAttribute("aria-label", label.trim());
  button.innerHTML = `<span class="cselect-value"></span><svg class="cselect-chev" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z"/></svg>`;

  select.parentNode.insertBefore(wrap, select);
  wrap.append(select, button);
  select.classList.add("cselect-native");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const sync = () => {
    const opt = select.options[select.selectedIndex];
    button.querySelector(".cselect-value").textContent = opt ? opt.textContent : "";
    button.disabled = select.disabled;
  };
  sync();
  select.addEventListener("change", sync);
  // Options are sometimes rebuilt in code (e.g. video qualities).
  new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributes: true });
  // Keep wrapper visibility in step if code toggles .hidden on the select.
  new MutationObserver(() => wrap.classList.toggle("hidden", select.classList.contains("hidden"))).observe(select, {
    attributes: true,
    attributeFilter: ["class"],
  });

  button.addEventListener("click", () => (openMenu?.select === select ? closeMenu() : openFor(select, wrap, button)));
  button.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      if (openMenu?.select !== select) openFor(select, wrap, button);
    }
  });
}

function openFor(select, wrap, button) {
  closeMenu();
  const list = document.createElement("ul");
  list.className = "cselect-menu";
  list.setAttribute("role", "listbox");
  list.tabIndex = -1;
  [...select.options].forEach((opt, i) => {
    const li = document.createElement("li");
    li.className = "cselect-option";
    li.setAttribute("role", "option");
    li.dataset.index = String(i);
    li.setAttribute("aria-selected", String(i === select.selectedIndex));
    if (opt.disabled) li.setAttribute("aria-disabled", "true");
    li.innerHTML = `<span class="truncate"></span><svg class="cselect-check" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z"/></svg>`;
    li.firstChild.textContent = opt.textContent;
    list.appendChild(li);
  });

  // The list lives on <body> with fixed positioning so cards with
  // overflow:hidden can't clip it. Opens upward when there's no room below.
  document.body.appendChild(list);
  const rect = button.getBoundingClientRect();
  const height = Math.min(list.scrollHeight, 260);
  const below = window.innerHeight - rect.bottom;
  const up = below < height + 12 && rect.top > below;
  list.style.minWidth = `${rect.width}px`;
  list.style.left = `${Math.min(rect.left, window.innerWidth - Math.max(rect.width, list.offsetWidth) - 8)}px`;
  if (up) list.style.bottom = `${window.innerHeight - rect.top + 6}px`;
  else list.style.top = `${rect.bottom + 6}px`;

  button.setAttribute("aria-expanded", "true");
  openMenu = { select, wrap, button, list, active: select.selectedIndex };
  highlight(select.selectedIndex);
  list.focus({ preventScroll: true });

  list.addEventListener("mousemove", (e) => {
    const li = e.target.closest(".cselect-option:not([aria-disabled])");
    if (li) highlight(Number(li.dataset.index), false);
  });
  list.addEventListener("click", (e) => {
    const li = e.target.closest(".cselect-option:not([aria-disabled])");
    if (li) choose(Number(li.dataset.index));
  });
  list.addEventListener("keydown", (e) => {
    const n = select.options.length;
    const step = (dir) => {
      let i = openMenu.active;
      for (let k = 0; k < n; k++) {
        i = (i + dir + n) % n;
        if (!select.options[i].disabled) return highlight(i);
      }
    };
    if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowUp") step(-1);
    else if (e.key === "Home") highlight(0);
    else if (e.key === "End") highlight(n - 1);
    else if (e.key === "Enter" || e.key === " ") choose(openMenu.active);
    else if (e.key === "Escape" || e.key === "Tab") {
      closeMenu();
      if (e.key === "Escape") button.focus();
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
}

function highlight(index, scroll = true) {
  if (!openMenu) return;
  openMenu.active = index;
  openMenu.list.querySelectorAll(".cselect-option").forEach((li) => li.classList.toggle("active", Number(li.dataset.index) === index));
  const el = openMenu.list.querySelector(`[data-index="${index}"]`);
  if (el) {
    openMenu.list.setAttribute("aria-activedescendant", "");
    if (scroll) el.scrollIntoView({ block: "nearest" });
  }
}

function choose(index) {
  if (!openMenu) return;
  const { select, button } = openMenu;
  const opt = select.options[index];
  closeMenu();
  button.focus();
  if (!opt || opt.disabled || index === select.selectedIndex) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function closeMenu() {
  if (!openMenu) return;
  openMenu.list.remove();
  openMenu.button.setAttribute("aria-expanded", "false");
  openMenu = null;
}
