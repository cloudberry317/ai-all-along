/**
 * 並排的幾頁內容，用手指在內容上左右滑，或按上面的分頁按鈕切換（模型排行、產品比較）。
 * 分頁上反白的那一格（.tabs-lit）跟著內容移動：手指滑到哪裡，它就到哪裡。
 * 滑動用瀏覽器自己的捲動，所以上下捲和手機的返回手勢不受影響。樣式是 theme.css 的 .pager。
 */
import { motionAllowed } from "./motion.js";

/** 反白滑到兩個分頁中間時拉長多少：0 不拉長，1 最長。 */
const STRETCH = 0.7;

/** 一次只有一個 pager：放新的時，拿掉上一頁留下的監聽，舊頁面才不會一直留在記憶體。 */
let forgetLastPager = () => {};

/**
 * - tabs、pages：分頁按鈕和內容，順序相同
 * - start：先顯示第幾頁
 * - onPick(index)：一選到另一頁就呼叫，手指可能還在滑；用來記住選到哪一頁
 * - onShow(index)：換到另一頁、停下來時
 */
export function mountPager(pager, { tabs, start, onPick, onShow }) {
  const pages = [...pager.children];
  let current = start;
  let headingTo = -1; // 按了按鈕、正要滑到的那一頁；滑到之前不理會中間經過的
  let width = pager.clientWidth;
  // 反白的一層蓋在分頁上，字一樣，只露出選到的那一格；滑到一半時，底和字都在兩個分頁中間。
  // 外框決定左邊、內框決定右邊，只用 transform，瀏覽器才能不等程式、直接跟著手指畫
  const lit = document.createElement("div");
  lit.className = "tabs-lit";
  lit.setAttribute("aria-hidden", "true");
  lit.innerHTML = "<div><div><div></div></div></div>";
  const leftEdge = lit.firstChild;
  const rightEdge = leftEdge.firstChild;
  const litRow = rightEdge.firstChild;
  const litTexts = tabs.map((tab) => {
    const text = document.createElement("span");
    text.textContent = tab.textContent;
    return text;
  });
  litRow.append(...litTexts);
  tabs[0].parentElement.append(lit);

  let boxes = []; // 每個分頁的左邊和右邊
  let barWidth = 0;
  /** 內容滑到第 at 頁（可以有小數）時，三層各自的位置。 */
  let stretch = motionAllowed() ? STRETCH : 0;
  const litAt = (at) => {
    const from = boxes[Math.floor(at)];
    const to = boxes[Math.ceil(at)];
    const t = at % 1;
    const left = from.left + (to.left - from.left) * (t + stretch * t * (t - 1));
    const right = from.right + (to.right - from.right) * (t - stretch * t * (t - 1));
    return [left, right - barWidth - left, barWidth - right].map((x) => `translateX(${x}px)`);
  };
  const layers = [leftEdge, rightEdge, litRow];
  const timeline = "ScrollTimeline" in window ? new ScrollTimeline({ source: pager, axis: "x" }) : null;
  let followers = [];
  const moveLit = () => {
    const at = Math.min(tabs.length - 1, Math.max(0, pager.scrollLeft / (pager.clientWidth || 1)));
    litAt(at).forEach((transform, i) => {
      layers[i].style.transform = transform;
    });
  };
  const measureTabs = () => {
    const measured = tabs.map((tab) => ({ left: tab.offsetLeft, right: tab.offsetLeft + tab.offsetWidth }));
    if (JSON.stringify(measured) === JSON.stringify(boxes)) return;
    boxes = measured;
    barWidth = boxes[boxes.length - 1].right;
    lit.style.width = `${barWidth}px`;
    litTexts.forEach((text, i) => {
      text.style.left = `${boxes[i].left}px`;
      text.style.width = `${boxes[i].right - boxes[i].left}px`;
    });
    moveLit();
    if (!timeline || tabs.length < 2) return;
    followers.forEach((follower) => follower.cancel());
    const steps = Array.from({ length: (tabs.length - 1) * 10 + 1 }, (_, i) => litAt(i / 10));
    followers = layers.map((layer, i) =>
      layer.animate({ transform: steps.map((step) => step[i]) }, { timeline, fill: "both" })
    );
  };

  // 看到一半才打開或關掉「減少動畫」
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  forgetLastPager();
  const onMotionChange = () => {
    stretch = motionAllowed() ? STRETCH : 0;
    boxes = [];
    measureTabs();
  };
  reducedMotion.addEventListener("change", onMotionChange);
  forgetLastPager = () => reducedMotion.removeEventListener("change", onMotionChange);

  // 內容短時也撐滿畫面：在下面空白的地方一樣可以左右滑
  const fitHeight = () => {
    const top = pager.getBoundingClientRect().top + window.scrollY;
    const below = Number.parseFloat(getComputedStyle(document.getElementById("main-canvas")).paddingBottom) || 0;
    pager.style.height = `${Math.max(pages[current].offsetHeight, window.innerHeight - top - below)}px`;
  };
  const slideTo = (index, behavior) => pager.scrollTo({ left: index * pager.clientWidth, behavior });
  /** 標出選到的分頁。手指還在滑時只做這些，比較花時間的等停下來（settle）再做。 */
  const mark = (index) => {
    current = index;
    onPick?.(index);
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.setAttribute("tabindex", i === index ? "0" : "-1");
    });
    pages[index].classList.add("is-shown");
    // 下一頁比較長時先撐開，滑到一半才不會被切掉；要縮短則等停下來
    if (pages[index].offsetHeight > pager.offsetHeight) pager.style.height = `${pages[index].offsetHeight}px`;
  };
  let settled = -1;
  const settle = () => {
    if (!pager.isConnected) return;
    fitHeight(); // 滑過去又滑回來時，也要把撐開的高度縮回來
    if (settled === current) return;
    settled = current;
    pages.forEach((page, i) => {
      page.inert = i !== current;
    });
    onShow(current);
  };
  const show = (index) => {
    mark(index);
    settle();
  };
  let settleTimer = 0;

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => {
      if (index === current) return;
      headingTo = index;
      show(index);
      slideTo(index, motionAllowed() ? "smooth" : "instant");
    });
  });
  pager.addEventListener(
    "scroll",
    () => {
      if (!timeline) moveLit();
      clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 120);
      const index = Math.round(pager.scrollLeft / pager.clientWidth);
      if (headingTo >= 0) {
        if (index === headingTo) headingTo = -1;
      } else if (pages[index] && index !== current) {
        mark(index);
        tabs[index].scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    },
    { passive: true }
  );
  // 滑到一半又用手指拉：照手指的位置
  pager.addEventListener("pointerdown", () => {
    headingTo = -1;
  });

  show(start);
  slideTo(start, "instant");
  measureTabs();
  // 展開說明時高度會變；轉手機或拉視窗時寬度會變，要重新對齊
  const sizes = new ResizeObserver(() => {
    fitHeight();
    if (pager.clientWidth !== width) {
      width = pager.clientWidth;
      slideTo(current, "instant");
    }
    measureTabs(); // 字型載入後分頁的寬度也會變
  });
  [pager, ...tabs, ...pages].forEach((el) => sizes.observe(el));
}
