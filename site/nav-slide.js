/**
 * 底部導覽可以用手指左右滑：反白的那一格跟著手指走，放開時打開停在的那一頁。
 * 直接點照樣是一般連結。樣式是 theme.css 的 .nav-lit。
 */
import { motionAllowed } from "./motion.js";

const START_PX = 8; // 左右移動超過這個距離才算滑，以內算點一下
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

  /** 把反白放到 x；兩格中間時拉長。回傳最近的那一格。 */
  const place = (x) => {
    const last = centers.length - 1;
    litX = Math.min(centers[last], Math.max(centers[0], x));
    const from = Math.max(0, Math.min(last - 1, centers.findLastIndex((center) => center <= litX)));
    const gap = centers[from + 1] - centers[from];
    const t = (litX - centers[from]) / gap;
    const width = iconWidth + (motionAllowed() ? 2 * STRETCH * gap * t * (1 - t) : 0);
    lit.style.width = `${width}px`;
    lit.style.transform = `translateX(${litX - width / 2}px)`;
    return t < 0.5 ? from : from + 1;
  };

  /** 位置突然改變時，從原本的地方順順地移過去；同時手指還可以繼續拉。 */
  const glideFrom = (oldX) => {
    glide?.cancel();
    glide = motionAllowed() ? lit.animate({ translate: [`${oldX - litX}px`, "0px"] }, GLIDE) : null;
  };

  const fingerX = (event) => event.clientX - nav.getBoundingClientRect().left;

  const follow = (event) => {
    const index = place(fingerX(event));
    lightUp(index);
    if (index !== start.pressed) start.moved = true;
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
    const current = currentIndex();
    follow(event);
    if (current >= 0) glideFrom(centers[current]); // 設定頁不在導覽列，沒有原本的位置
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

  nav.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    endedAt = -Infinity; // 新的一下，不是上次滑完多送的「點」
    const pressed = links.indexOf(event.target.closest("[data-page-btn]"));
    start = { id: event.pointerId, x: event.clientX, y: event.clientY, pressed, moved: false };
  });
  nav.addEventListener("pointermove", (event) => {
    if (event.pointerId !== start?.id) return;
    if (sliding) {
      follow(event);
      return;
    }
    const dx = Math.abs(event.clientX - start.x);
    if (dx > START_PX && dx > Math.abs(event.clientY - start.y)) begin(event);
  });
  nav.addEventListener("pointerup", (event) => {
    if (event.pointerId !== start?.id) return;
    if (!sliding) {
      start = null;
      return;
    }
    const index = follow(event);
    // 滑出去又回到目前這一頁就是取消；一直在同一格裡，只是手指晃了一下，算點一下
    const open = index !== currentIndex() || !start.moved;
    end(index);
    if (open) links[index].click();
  });
  // 手機自己的手勢（返回、切換 App、上下捲）接手了：留在原本那一頁
  nav.addEventListener("pointercancel", (event) => {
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
