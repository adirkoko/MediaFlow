import { api } from "./api/client.js";
import { escapeHtml } from "./utils/format.js";
import { friendlyMessage } from "./ui/friendly.js";
import { setMessage } from "./ui/messages.js";

const USERNAME_RE = /^[A-Za-z0-9._-]{2,32}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function openAccessRequestForm() {
  document.getElementById("access-request-modal")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `
      <div id="access-request-modal" class="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 px-4">
        <form id="access-request-form" class="panel w-full max-w-lg p-5">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-lg font-semibold text-slate-950">Request access</h2>
              <p class="mt-1 text-sm text-slate-500">An admin must approve the request before login works.</p>
            </div>
            <button id="access-request-close" class="icon-btn" type="button" aria-label="Close"><svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6.3 5.3a1 1 0 0 0-1.4 1.4L8.6 10l-3.7 3.3a1 1 0 1 0 1.4 1.4L10 11.4l3.3 3.3a1 1 0 0 0 1.4-1.4L11.4 10l3.3-3.3a1 1 0 0 0-1.4-1.4L10 8.6 6.3 5.3Z"/></svg></button>
          </div>

          <div class="mt-4 grid gap-3">
            ${field("access-username", "username", "Username", "text", "letters, numbers, . _ -")}
            ${field("access-password", "password", "Password", "password", "4-64 characters")}
            ${field("access-email", "email", "Email", "email", "optional")}
            <label class="grid gap-1 text-sm">
              <span class="font-medium text-slate-700">Message</span>
              <textarea
                id="access-message"
                name="message"
                maxlength="500"
                rows="4"
                class="field min-h-24 py-2 text-sm"
                placeholder="optional note to the admin"
              ></textarea>
              <span id="access-message-count" class="text-xs text-slate-500">0 / 500</span>
            </label>
            <input class="hidden" name="website" tabindex="-1" autocomplete="off" />
            <div id="access-request-error" class="hidden rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"></div>
          </div>

          <div class="mt-5 flex flex-wrap justify-end gap-2">
            <button class="btn px-4 py-2 text-sm" type="button" id="access-request-cancel">Cancel</button>
            <button class="btn-primary px-4 py-2 text-sm font-semibold" type="submit">Send request</button>
          </div>
        </form>
      </div>
    `,
  );

  const modal = document.getElementById("access-request-modal");
  const form = document.getElementById("access-request-form");
  const message = document.getElementById("access-message");
  const count = document.getElementById("access-message-count");
  const close = () => modal?.remove();

  document.getElementById("access-request-close")?.addEventListener("click", close);
  document.getElementById("access-request-cancel")?.addEventListener("click", close);
  modal?.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  message?.addEventListener("input", () => {
    count.textContent = `${message.value.length} / 500`;
  });
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    await submitAccessRequest(form, close);
  });
}

async function submitAccessRequest(form, close) {
  const data = new FormData(form);
  const payload = {
    username: String(data.get("username") || "").trim().toLowerCase(),
    password: String(data.get("password") || ""),
    email: optionalString(data.get("email")),
    message: optionalString(data.get("message")),
    website: optionalString(data.get("website")),
  };

  const error = validate(payload);
  if (error) {
    showError(error);
    return;
  }

  try {
    await api("/auth/register-request", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    form.reset();
    close();
    setMessage("auth", "Thanks! Your request was sent. You can sign in as soon as an admin approves it.", "success");
  } catch (err) {
    showError(friendlyMessage(err, "We couldn't send your request. Try again in a moment."));
  }
}

function validate(payload) {
  if (!USERNAME_RE.test(payload.username)) {
    return "Usernames can be 2–32 characters long and use letters, numbers, dots, dashes and underscores.";
  }
  if (payload.password.length < 4 || payload.password.length > 64) {
    return "Passwords need to be 4–64 characters long.";
  }
  if (payload.email && (payload.email.length > 254 || !EMAIL_RE.test(payload.email))) {
    return "That email address doesn't look right.";
  }
  if (payload.message && payload.message.length > 500) {
    return "Please keep your message under 500 characters.";
  }
  return null;
}

function showError(message) {
  const box = document.getElementById("access-request-error");
  if (!box) return;
  box.textContent = message;
  box.classList.remove("hidden");
}

function optionalString(value) {
  const text = String(value || "").trim();
  return text || null;
}

function field(id, name, label, type, placeholder) {
  return `
    <label class="grid gap-1 text-sm">
      <span class="font-medium text-slate-700">${escapeHtml(label)}</span>
      <input
        id="${escapeHtml(id)}"
        name="${escapeHtml(name)}"
        type="${escapeHtml(type)}"
        placeholder="${escapeHtml(placeholder)}"
        class="field text-sm"
      />
    </label>
  `;
}
