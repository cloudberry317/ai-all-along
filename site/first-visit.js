const STORAGE_KEY = "ai-all-along:welcome-dismissed";

const WELCOME_COPY = {
  zh: {
    message: "這裡每天自動整理 AI 最新開發資訊，從首頁即可快速瀏覽本週焦點、每日精選與最新模型排行。",
    dismiss: "知道了",
  },
  en: {
    message: "AI All Along automatically gathers the latest AI developments. Start here for weekly highlights, daily picks, and model rankings.",
    dismiss: "Got it",
  },
};

let dismissedFallback = false;

function isDismissed() {
  if (dismissedFallback) return true;
  try {
    if (localStorage.getItem(STORAGE_KEY) === "1") {
      dismissedFallback = true;
      return true;
    }
  } catch {
    // Ignore storage errors in private browsing or restricted contexts
  }
  return false;
}

function markDismissed() {
  dismissedFallback = true;
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors in private browsing or restricted contexts
  }
}

export async function render(slot, ctx) {
  if (!slot) return;

  if (ctx.page !== "home" || isDismissed()) {
    slot.innerHTML = "";
    slot.hidden = true;
    return;
  }

  const lang = ctx.lang === "en" ? "en" : "zh";
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
  const copy = WELCOME_COPY[lang];

  slot.hidden = false;
  slot.innerHTML = `
    <div class="welcome-tip" role="status">
      <span>${esc(copy.message)}</span>
      <button type="button" class="welcome-tip-dismiss" id="dismiss-welcome">${esc(copy.dismiss)}</button>
    </div>
  `;

  const dismissBtn = slot.querySelector(".welcome-tip-dismiss");
  if (dismissBtn) {
    dismissBtn.addEventListener("click", () => {
      markDismissed();
      slot.innerHTML = "";
      slot.hidden = true;
      document.getElementById("main-canvas")?.focus({ preventScroll: true });
    });
  }
}
