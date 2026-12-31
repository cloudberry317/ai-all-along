/**
 * 底部導覽可以用手指左右滑：反白的那一格跟著手指走，滑一下換到隔壁一頁，從哪裡開始滑都一樣。
 * 直接點照樣是一般連結。樣式是 theme.css 的 .nav-lit。
 */
import { motionAllowed } from "./motion.js";

const START_PX = 8; // 左右移動超過這個距離才算滑，以內算點一下
const SWIPE_PX = 16; // 滑超過這個距離，放開時才換到隔壁
const STRETCH = 0.7; // 滑到兩格中間時拉長多少，和分頁一樣（pager.js）
const GLIDE = { duration: 180, easing: "cubic-bezier(0.3, 0.7, 0.1, 1)" };

export function bindNavSlide(nav) {
  if (!nav) return;
  const links = [...nav.querySelectorAll("[data-page-btn]")];
  const lit = document.createElement("div");
  lit.className = "nav-lit";
  nav.prepend(lit);

  let start = null; // 按下去的位置；沒有手指在上面時是 null
  let sliding = false;
  let centers = []; // 每一格的中心
  let iconWidth = 0;
  let litX = 0; // 反白現在的中心
  let glide = null;
  let endedAt = -Infinity;

  const currentIndex = () => links.findIndex((link) => link.hasAttribute("aria-current"));
  const lightUp = (index) => links.forEach((link, i) => link.classList.toggle("active", i === index));

  /** 把反白的中心放到 x；兩格中間時拉長。 */
  const place = (x) => {
    const last = centers.length - 1;
    litX = Math.min(centers[last], Math.max(centers[0], x));
    const from = Math.max(0, Math.min(last - 1, centers.findLastIndex((center) => center <= litX)));
    const gap = centers[from + 1] - centers[from];
    const t = (litX - centers[from]) / gap;
    const width = iconWidth + (motionAllowed() ? 2 * STRETCH * gap * t * (1 - t) : 0);
    lit.style.width = `${width}px`;
    lit.style.transform = `translateX(${litX - width / 2}px)`;
  };

  /** 位置突然改變時，從原本的地方順順地移過去；同時手指還可以繼續拉。 */
  const glideFrom = (oldX) => {
    glide?.cancel();
    glide = motionAllowed() ? lit.animate({ translate: [`${oldX - litX}px`, "0px"] }, GLIDE) : null;
  };

  /** 反白從目前這一格跟著手指走，最多到隔壁。回傳現在放開會到哪一格。 */
  const follow = (event) => {
    const dx = event.clientX - start.x;
    const next = Math.min(links.length - 1, Math.max(0, start.from + Math.sign(dx)));
    const [low, high] = [centers[start.from], centers[next]].sort((a, b) => a - b);
    place(Math.min(high, Math.max(low, centers[start.from] + dx)));
    const swiped = Math.abs(dx) > SWIPE_PX;
    if (swiped) start.moved = true;
    const index = swiped ? next : start.from;
    lightUp(index);
    return index;
  };

  const begin = (event) => {
    sliding = true;
    nav.classList.add("is-sliding");
    const icon = links[0].querySelector("svg").getBoundingClientRect();
    iconWidth = icon.width;
    lit.style.height = `${icon.height}px`;
    lit.style.top = `${icon.top - nav.getBoundingClientRect().top - nav.clientTop}px`;
    centers = links.map((link) => link.offsetLeft + link.offsetWidth / 2);
    follow(event);
    glideFrom(centers[start.from]);
  };

  /** 停到第 index 格（-1 是沒有），再把反白交還給那一格自己的底色。 */
  const end = (index) => {
    start = null;
    if (!sliding) return;
    sliding = false;
    endedAt = performance.now();
    lightUp(index);
    const done = () => nav.classList.remove("is-sliding");
    if (index < 0) return done();
    const oldX = litX;
    place(centers[index]);
    glideFrom(oldX);
    if (!glide) return done();
    const own = glide;
    own.onfinish = () => own === glide && !sliding && done();
  };

  // 換頁動畫進行中，瀏覽器把手指算在整頁（html）上：看位置，連續滑好幾下才不會漏掉
  const onNav = (event) =>
    nav.contains(event.target) ||
    (nav.offsetHeight > 0 && // 電腦版沒有底部導覽
      event.target === document.documentElement &&
      "slide" in event.target.dataset &&
      event.clientY >= nav.getBoundingClientRect().top);

  window.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !event.isPrimary || !onNav(event)) return;
    endedAt = -Infinity; // 新的一下，不是上次滑完多送的「點」
    const pressed = links.indexOf(event.target.closest(".mob-tab-btn"));
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, pressed, from: -1, moved: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== start?.id) return;
    if (sliding) {
      follow(event);
      return;
    }
    const dx = Math.abs(event.clientX - start.x);
    if (dx > START_PX && dx > Math.abs(event.clientY - start.y)) {
      start.from = currentIndex();
      if (start.from >= 0) begin(event); // 設定頁不在導覽列，沒有隔壁可以換
    }
  });
  window.addEventListener("pointerup", (event) => {
    if (event.pointerId !== start?.id) return;
    if (!sliding) {
      start = null;
      return;
    }
    const { from, moved, pressed } = start;
    // 沒滑多遠，只是手指晃了一下：算點一下。滑出去又滑回來是取消
    const index = moved || pressed < 0 ? follow(event) : pressed;
    end(index);
    if (index !== from || (!moved && pressed >= 0)) links[index].click();
  });
  // 手機自己的手勢（返回、切換 App、上下捲）接手了：留在原本那一頁
  window.addEventListener("pointercancel", (event) => {
    if (event.pointerId === start?.id) end(currentIndex());
  });

  // 只滑一小段時，瀏覽器放開後還會再送一次「點」，不要讓它打開按下去的那一格
  nav.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || performance.now() - endedAt > 400 || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true
  );
  // 按住一下再滑時，不要跳出連結的選單
  nav.addEventListener("contextmenu", (event) => {
    if (start) event.preventDefault();
  });
}
