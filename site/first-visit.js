const STORAGE_KEY = "ai-all-along:welcome-dismissed";

const WELCOME_COPY = {
  zh: {
    message: "每天自動整理 AI 新聞、模型排行和產品介紹，內容由 AI 撰寫與審查。",
    more: "詳見設定",
    dismiss: "關閉",
  },
  en: {
    message: "Daily AI news, model rankings and app guides, written and checked by AI.",
    more: "See Settings",
    dismiss: "Dismiss",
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
      <span>${ctx.i18n.phraseHtml(copy.message, lang)}${lang === "zh" ? "" : " "}<a href="#/settings">${esc(copy.more)}</a></span>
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
