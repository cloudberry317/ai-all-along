/**
 * 換頁動畫：往下一層或往右邊的分頁時，新的一頁從右邊滑進來；返回時反過來。
 * 進出公司頁時，點到的圖示會順順地移到新位置。樣式在 theme.css「動畫」。
 * 瀏覽器不支援、手機開了「減少動畫」時，直接換頁。
 */
const PAGE_ORDER = ["home", "brief", "ranking", "tools", "terms", "settings"];

export function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 公司與產品的下一層：公司頁，和會打開公司頁的產品連結。 */
function subKey({ page, segments }) {
  const [kind, id] = segments;
  return page === "tools" && ["company", "apps"].includes(kind) && id ? `${kind}:${id}` : "";
}

/** 1 往前、-1 往回、0 同一層，不用動畫。 */
function direction(from, to) {
  const across = PAGE_ORDER.indexOf(to.page) - PAGE_ORDER.indexOf(from.page);
  return Math.sign(across || Boolean(subKey(to)) - Boolean(subKey(from)));
}

let latest = null; // 最近一次換頁動畫

// 有些瀏覽器的返回手勢已經自己滑過一次，不要再滑第二次
let browserAnimated = false;
window.addEventListener("popstate", (event) => {
  browserAnimated = event.hasUAVisualTransition === true;
});

/**
 * draw(settled)：畫出新的一頁；settled 在動畫結束時完成，要等動畫完才做的事用它。
 * 新頁面要等網路時不要用動畫：等待時舊畫面會停住不動（ready 傳 false）。
 */
export function changePage(from, to, draw, { ready = true } = {}) {
  const skip = browserAnimated;
  browserAnimated = false;
  const dir = from ? direction(from, to) : 0;
  if (!dir || !ready || skip || !document.startViewTransition || !motionAllowed()) {
    draw();
    return;
  }

  const root = document.documentElement;
  const main = document.getElementById("main-canvas");
  const key = subKey(to) || subKey(from);
  const markIcon = () => {
    const icon = key && document.querySelector(`[data-morph~="${CSS.escape(key)}"] :is(.logo, .cover-art)`);
    if (icon) icon.style.viewTransitionName = "tapped-icon";
    return icon;
  };

  const oldTop = main.getBoundingClientRect().top;
  const oldIcon = markIcon();
  let newIcon = null;
  root.dataset.slide = dir > 0 ? "forward" : "back";

  let finish;
  const settled = new Promise((resolve) => {
    finish = resolve;
  });
  const transition = document.startViewTransition(async () => {
    if (oldIcon) oldIcon.style.viewTransitionName = "";
    await draw(settled);
    newIcon = markIcon();
    // 新舊兩頁捲動的位置不同：舊頁面要留在原本的高度滑出去
    root.style.setProperty("--slide-old-y", `${oldTop - main.getBoundingClientRect().top}px`);
  });
  latest = transition;
  transition.ready.catch(() => {}); // 分頁在背景、或又換了一頁：沒有動畫，頁面照樣換好
  transition.finished
    .catch(() => {})
    .then(() => {
      if (latest === transition) delete root.dataset.slide; // 又換了一頁的話，留給那一次收
      if (newIcon) newIcon.style.viewTransitionName = "";
      finish();
    });
}
