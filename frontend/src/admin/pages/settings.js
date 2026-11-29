import { adminApi } from "../api.js";
import { refresh } from "../index.js";
import { h, toast } from "../ui.js";

const QUALITIES = ["144p", "240p", "360p", "480p", "720p", "1080p", "1440p", "2160p"];

export const LIMIT_GROUPS = {
  downloads: { title: "Downloads", hint: "" },
  credits: {
    title: "Credits",
    hint: "Each download costs credits by size: audio 1, video 1–12 depending on quality (1080p = 5). Playlists cost per item.",
  },
  playlists: { title: "Playlists", hint: "" },
  content: { title: "Content", hint: "" },
  data: { title: "Data", hint: "" },
};

export const LIMIT_FIELDS = [
  { key: "max_active_jobs", label: "Downloads at the same time", group: "downloads", common: true },
  { key: "max_jobs_per_day", label: "Downloads per day", group: "downloads", common: true },
  { key: "max_jobs_per_week", label: "Downloads per week", group: "downloads" },
  { key: "max_jobs_per_month", label: "Downloads per month", group: "downloads", common: true },
  { key: "max_credits_per_day", label: "Credits per day", group: "credits" },
  { key: "max_credits_per_week", label: "Credits per week", group: "credits" },
  { key: "max_credits_per_month", label: "Credits per month", group: "credits" },
  { key: "max_playlist_items_per_job", label: "Items in one playlist", group: "playlists", common: true },
  { key: "max_playlist_items_per_day", label: "Playlist items per day", group: "playlists" },
  { key: "max_video_duration_seconds", label: "Longest video (minutes)", group: "content", common: true, scale: 60 },
  {
    key: "max_video_quality",
    label: "Highest video quality",
    group: "content",
    common: true,
    options: [["", "No limit"], ...QUALITIES.map((q) => [q, q])],
  },
  { key: "max_output_mb_per_day", label: "Data per day (MB)", group: "data" },
  { key: "max_output_mb_per_month", label: "Data per month (MB)", group: "data" },
];

export function limitInputValue(field, value) {
  if (value === null || value === undefined || value === "") return "";
  if (field.scale) return String(Math.round(Number(value) / field.scale));
  return String(value);
}

export function limitDisplay(field, value) {
  const v = limitInputValue(field, value);
  return v === "" ? "No limit" : v;
}

/** Form value -> API value. Empty means "no limit" (roles) or "use role default" (users). */
export function limitPayloadValue(field, raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (field.options) return text;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
    throw new Error(`"${field.label}" must be a whole number above 0, or empty.`);
  }
  return field.scale ? n * field.scale : n;
}

export async function renderLimits() {
  const roles = (await adminApi.listRoleQuotas()).sort((a, b) => (a.role === "user" ? -1 : b.role === "user" ? 1 : a.role.localeCompare(b.role)));

  const head = `
    <tr>
      <th class="w-1/2">Limit</th>
      ${roles.map((r) => `<th class="text-right">${h(r.role === "user" ? "Users" : r.role === "admin" ? "Admins" : r.role)}</th>`).join("")}
    </tr>`;

  const groups = Object.entries(LIMIT_GROUPS)
    .map(([gkey, g]) => {
      const fields = LIMIT_FIELDS.filter((f) => f.group === gkey);
      return `
        <tr class="group-row"><td colspan="${roles.length + 1}">
          <div class="font-semibold text-slate-800">${h(g.title)}</div>
          ${g.hint ? `<div class="mt-0.5 text-xs font-normal normal-case text-slate-500">${h(g.hint)}</div>` : ""}
        </td></tr>
        ${fields
          .map(
            (f) => `
          <tr>
            <td class="text-slate-700">${h(f.label)}</td>
            ${roles.map((r) => `<td class="text-right">${limitInput(f, r)}</td>`).join("")}
          </tr>`,
          )
          .join("")}`;
    })
    .join("");

  return {
    title: "Limits",
    description: "Default limits for each role. Leave a field empty for no limit.",
    body: `
      <form data-role-limits class="panel overflow-hidden">
        <div class="overflow-x-auto">
          <table class="admin-table limits-table"><thead>${head}</thead><tbody>${groups}</tbody></table>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
          <p class="text-sm text-slate-500">To give one person different limits, open them under <a href="/admin/users" class="link">Users</a>.</p>
          <button type="submit" class="btn-primary px-5 py-2 text-sm font-semibold">Save changes</button>
        </div>
      </form>`,
    bind(root) {
      const form = root.querySelector("[data-role-limits]");
      form.addEventListener("input", (e) => e.target.classList.add("changed"));
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const data = new FormData(form);
        try {
          let changedRoles = 0;
          for (const r of roles) {
            const payload = {};
            for (const f of LIMIT_FIELDS) {
              const next = limitPayloadValue(f, data.get(`${r.role}:${f.key}`));
              const prev = r.quota?.[f.key] ?? null;
              if (next !== prev) payload[f.key] = next;
            }
            if (Object.keys(payload).length) {
              await adminApi.updateRoleQuota(r.role, payload);
              changedRoles += 1;
            }
          }
          toast(changedRoles ? "Limits saved" : "Nothing changed");
          if (changedRoles) refresh();
        } catch (err) {
          toast(err.message, "error");
        }
      });
    },
  };
}

function limitInput(field, role) {
  const name = `${role.role}:${field.key}`;
  const value = role.quota?.[field.key];
  if (field.options) {
    return `<select name="${h(name)}" class="field select ml-auto h-8 w-32 text-sm" aria-label="${h(field.label)} for ${h(role.role)}">
      ${field.options.map(([v, l]) => `<option value="${h(v)}" ${String(value ?? "") === v ? "selected" : ""}>${h(l)}</option>`).join("")}
    </select>`;
  }
  return `<input name="${h(name)}" inputmode="numeric" value="${h(limitInputValue(field, value))}" placeholder="No limit" class="field ml-auto h-8 w-32 text-right text-sm tabular-nums" aria-label="${h(field.label)} for ${h(role.role)}" />`;
}
