/**
 * 並排的幾頁內容，用手指在內容上左右滑，或按上面的分頁按鈕切換（模型排行、同類比較）。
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
      tab.classList.toggle("active", i === index);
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
  // 展開說明時高度會變；轉手機或拉視窗時寬度會變，要重新對齊
  const sizes = new ResizeObserver(() => {
    fitHeight();
    if (pager.clientWidth === width) return;
    width = pager.clientWidth;
    slideTo(current, "instant");
  });
  [pager, ...pages].forEach((el) => sizes.observe(el));
}
