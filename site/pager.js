/**
 * 並排的幾頁內容，用手指在內容上左右滑，或按上面的分頁按鈕切換（模型排行、產品比較）。
 * 分頁上反白的那一格（.tabs-lit）跟著內容移動：手指滑到哪裡，它就到哪裡。
 * 滑動用瀏覽器自己的捲動，所以上下捲和手機的返回手勢不受影響。樣式是 theme.css 的 .pager。
 */
import { motionAllowed } from "./motion.js";

/**
 * - tabs、pages：分頁按鈕和內容，順序相同
 * - start：先顯示第幾頁
 * - onShow(index)：換到另一頁時
 */
export function mountPager(pager, { tabs, start, onShow }) {
  const pages = [...pager.children];
  let current = start;
  let headingTo = -1; // 按了按鈕、正要滑到的那一頁；滑到之前不理會中間經過的
  let width = pager.clientWidth;
  // 反白的一層蓋在分頁上，只露出選到的那一格；滑到一半時，底和字都在兩個分頁中間
  const lit = document.createElement("div");
  lit.className = "tabs-lit";
  lit.setAttribute("aria-hidden", "true");
  const litTexts = tabs.map((tab) => {
    const text = document.createElement("span");
    text.textContent = tab.textContent;
    return text;
  });
  lit.append(...litTexts);
  tabs[0].parentElement.append(lit);

  let boxes = []; // 每個分頁的左邊和寬度
  const moveLit = () => {
    const at = Math.min(tabs.length - 1, Math.max(0, pager.scrollLeft / (pager.clientWidth || 1)));
    const from = boxes[Math.floor(at)];
    const to = boxes[Math.ceil(at)];
    const left = from.left + (to.left - from.left) * (at % 1);
    const width = from.width + (to.width - from.width) * (at % 1);
    const last = boxes[boxes.length - 1];
    lit.style.clipPath = `inset(3px ${last.left + last.width - left - width}px 3px ${left}px round 999px)`;
  };
  const measureTabs = () => {
    boxes = tabs.map((tab) => ({ left: tab.offsetLeft, width: tab.offsetWidth }));
    const last = boxes[boxes.length - 1];
    lit.style.width = `${last.left + last.width}px`;
    litTexts.forEach((text, i) => {
      text.style.left = `${boxes[i].left}px`;
      text.style.width = `${boxes[i].width}px`;
    });
    moveLit();
  };

  // 內容短時也撐滿畫面：在下面空白的地方一樣可以左右滑
  const fitHeight = () => {
    const top = pager.getBoundingClientRect().top + window.scrollY;
    const below = Number.parseFloat(getComputedStyle(document.getElementById("main-canvas")).paddingBottom) || 0;
    pager.style.height = `${Math.max(pages[current].offsetHeight, window.innerHeight - top - below)}px`;
  };
  const slideTo = (index, behavior) => pager.scrollTo({ left: index * pager.clientWidth, behavior });
  const show = (index) => {
    current = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.setAttribute("tabindex", i === index ? "0" : "-1");
    });
    pages.forEach((page, i) => {
      page.inert = i !== index;
    });
    pages[index].classList.add("is-shown");
    fitHeight();
    onShow(index);
  };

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
      moveLit();
      const index = Math.round(pager.scrollLeft / pager.clientWidth);
      if (headingTo >= 0) {
        if (index === headingTo) headingTo = -1;
      } else if (pages[index] && index !== current) {
        show(index);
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
