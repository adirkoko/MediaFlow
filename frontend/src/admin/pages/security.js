import { pageFromParams } from "../../ui/pager.js";
import { adminApi, adminPage } from "../api.js";
import {
  actionLabel,
  badge,
  browserName,
  card,
  h,
  loginReason,
  num,
  pager,
  table,
  tabs,
  userDirectory,
  userLink,
  when,
} from "../ui.js";

const TABS = [
  ["signins", "Sign-ins"],
  ["blocked", "Blocked"],
  ["activity", "Admin activity"],
];

export async function renderSecurity(params) {
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "signins";
  const failedOnly = params.get("failed") === "1";
  const blocked = await adminApi.blockedLogins().catch(() => ({ blocked: [] }));
  const blockedCount = (blocked.blocked || []).length;

  const nav = tabs(
    TABS.map(([k, label]) => ({
      label,
      href: `/admin/security${k === "signins" ? "" : `?tab=${k}`}`,
      active: k === tab,
      count: k === "blocked" && blockedCount ? blockedCount : undefined,
    })),
  );

  let body = "";
  const page = pageFromParams(params);
  if (tab === "signins") body = await signIns(failedOnly, page);
  if (tab === "blocked") body = blockedList(blocked.blocked || []);
  if (tab === "activity") body = await adminActivity(page);

  return {
    title: "Security",
    description: "Who signed in, who got blocked, and what admins changed.",
    body: `${nav}${body}`,
  };
}

async function signIns(failedOnly, page) {
  const [result, users] = await Promise.all([
    adminPage("/admin/security/login-attempts", { failed_only: failedOnly || undefined }, page, 30),
    userDirectory(),
  ]);
  const rows = result.data?.attempts || [];
  const toggle = failedOnly
    ? `<a href="/admin/security" class="link text-sm">Show all</a>`
    : `<a href="/admin/security?failed=1" class="link text-sm">Failed only</a>`;
  const list = card(
    "",
    table(
      [{ label: "When" }, { label: "Username" }, { label: "Result" }, { label: "Device" }],
      rows.map((r) => ({
        cells: [
          when(r.created_at),
          r.user_id && users.get(r.user_id) ? userLink(users.get(r.user_id)) : `<span class="text-slate-700">${h(r.username || "—")}</span>`,
          r.success ? badge("Signed in", "green") : `${badge("Failed", "red")} <span class="ml-1 text-xs text-slate-500">${h(loginReason(r.failure_reason))}</span>`,
          `<span class="text-sm text-slate-500" title="${h(r.user_agent || "")}">${h(browserName(r.user_agent))}</span>`,
        ],
      })),
      failedOnly ? "No failed sign-ins" : "No sign-ins yet",
    ) + pager(result, "sign-ins"),
    { flush: true },
  );
  return `<div class="-mt-2 flex justify-end">${toggle}</div>${list}`;
}

function blockedList(rows) {
  return card(
    "",
    `
    <p class="px-5 pt-4 text-sm text-slate-500">After too many wrong passwords, sign-in is paused for a while. Blocks clear on their own.</p>
    ${table(
      [{ label: "Username" }, { label: "Failed attempts", className: "text-right" }, { label: "Last attempt" }],
      rows.map((r) => ({
        cells: [h(r.username || "—"), num(r.failed_attempts), when(r.last_attempt_at)],
      })),
      "No one is blocked right now",
    )}`,
    { flush: true },
  );
}

async function adminActivity(page) {
  const [result, users] = await Promise.all([
    adminPage("/admin/security/audit-logs", { admins_only: true }, page, 30),
    userDirectory(),
  ]);
  const rows = result.data?.events || [];
  return card(
    "",
    table(
      [{ label: "When" }, { label: "Admin" }, { label: "What" }, { label: "On" }, { label: "" }],
      rows.map((e) => {
        const target = e.target_type === "user" ? users.get(e.target_id) : null;
        const meta = parseMeta(e.metadata_json);
        const targetCell = target
          ? userLink(target)
          : meta.username
            ? h(meta.username)
            : `<span class="text-xs text-slate-400">${h(e.target_type)}${e.target_id ? ` · ${h(String(e.target_id).slice(0, 8))}` : ""}</span>`;
        return {
          cells: [
            when(e.created_at),
            userLink(users.get(e.actor_user_id), e.actor_user_id),
            h(actionLabel(e.action)),
            targetCell,
            Object.keys(meta).length
              ? `<details class="text-xs"><summary class="cursor-pointer text-slate-400 hover:text-slate-700">Details</summary><pre class="mt-2 max-w-sm overflow-auto rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">${h(JSON.stringify(meta, null, 2))}</pre></details>`
              : "",
          ],
        };
      }),
      "No admin activity yet",
    ) + pager(result, "changes"),
    { flush: true },
  );
}

function parseMeta(json) {
  try {
    return JSON.parse(json || "{}") || {};
  } catch {
    return {};
  }
}
