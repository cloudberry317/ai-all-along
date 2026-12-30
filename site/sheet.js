/**
 * 從下方滑出的細節視窗（電腦版在中間）。新聞和產品都用這一個，行為才會一樣：
 * 按關閉鍵、往下滑、點視窗外面、按手機的返回鍵都能關掉。
 */
const CLOSE = { zh: "關閉", en: "Close" };

/** 視窗最上面一排：圖示、標題、小字和關閉鍵；小字可以是空字串。titleHtml、subHtml 要先處理過特殊字元。 */
export function sheetHeadHtml(logoHtml, titleHtml, subHtml, lang) {
  return `
      <div class="sheet-head">
        ${logoHtml}
        <div>
          <h2 class="sheet-title" id="sheet-title">${titleHtml}</h2>
          ${subHtml ? `<p class="sheet-sub">${subHtml}</p>` : ""}
        </div>
        <button type="button" class="sheet-close" data-close-sheet aria-label="${CLOSE[lang] ?? CLOSE.zh}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>`;
}

/** 往下拉超過這個距離（px）或放開時夠快（px/ms），就關掉視窗。 */
const SWIPE_CLOSE_PX = 100;
const SWIPE_CLOSE_SPEED = 0.5;

/** 手指往下拉關掉視窗。內容已經捲到最上面、又是往下拉時才算，其他時候照常捲動。 */
function closeOnSwipeDown(sheet) {
  let start = null; // 手指按下的位置；null 表示這次不算
  let dragging = false;
  let distance = 0;
  let speed = 0; // 最後一段的速度，往下是正的
  let movedAt = 0;

  const release = (close) => {
    start = null;
    if (!dragging) return;
    dragging = false;
    // 從手指放開的地方滑出去或彈回來（動畫在 theme.css）
    sheet.style.transition = "";
    sheet.style.transform = close ? "translateY(100%)" : "";
    if (close) sheet.close();
  };

  sheet.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length > 1) return release(false);
      const { clientX: x, clientY: y } = event.touches[0];
      const inside = y >= sheet.getBoundingClientRect().top;
      start = inside && sheet.scrollTop <= 0 ? { x, y } : null;
      distance = 0;
      speed = 0;
      movedAt = event.timeStamp;
    },
    { passive: true }
  );
  sheet.addEventListener(
    "touchmove",
    (event) => {
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!dragging) {
        if (dy <= Math.abs(dx) && Math.hypot(dx, dy) < 4) return; // 手指微動，還看不出方向
        // 第一下的方向決定是拉視窗還是捲內容
        if (dy <= Math.abs(dx) || !event.cancelable) {
          start = null;
          return;
        }
        dragging = true;
        sheet.style.transition = "none";
      }
      event.preventDefault();
      const next = Math.max(0, dy);
      speed = (next - distance) / Math.max(1, event.timeStamp - movedAt);
      movedAt = event.timeStamp;
      distance = next;
      sheet.style.transform = `translateY(${distance}px)`;
    },
    { passive: false }
  );
  sheet.addEventListener("touchend", (event) => {
    const flicked = distance > 30 && speed > SWIPE_CLOSE_SPEED && event.timeStamp - movedAt < 100;
    release(distance > SWIPE_CLOSE_PX || flicked);
  });
  sheet.addEventListener("touchcancel", () => release(false));
}

// 打開視窗時多記一筆瀏覽紀錄，手機的返回鍵就會先關掉視窗，不會離開這一頁
window.addEventListener("popstate", () => {
  const sheet = document.querySelector(".sheet");
  if (sheet?.open) sheet.close();
  // 關掉後按瀏覽器的「下一頁」：那一筆只是打開過視窗，沒有內容可看，退回來才不會多停一次。
  // 網址不同代表換了頁，由重畫時的 mountSheet 處理
  else if (history.state?.sheet && sheet?.dataset.hash === window.location.hash) history.back();
});

/** 目前打開的內容和捲到的位置：資料更新而重畫時，要把同一個再打開。 */
let openKey = "";
let scroll = 0;

/**
 * 在頁面裡放一個視窗。
 * - html(key)：這個 key 的內容；找不到時回傳空字串，就不打開
 * - opener(key)：打開它的按鈕，關掉後焦點還給它
 * - linked：從連結直接打開的 key；關掉後網址改回 listHash，重新載入才不會又打開
 * - onShow()：打開或換了內容時
 * - swipe：可不可以往下拉關掉
 * - settled：換頁動畫結束時完成；從連結打開的視窗等頁面滑好再出現
 */
export function mountSheet(container, { html, opener, isRefresh = false, linked = "", listHash = "", onShow, swipe = true, settled }) {
  const sheet = document.createElement("dialog");
  sheet.className = "sheet";
  sheet.setAttribute("aria-labelledby", "sheet-title");
  sheet.dataset.hash = window.location.hash;
  container.append(sheet);
  let lastOpener = null; // 按下去打開視窗的地方，和當時打開的 key
  let firstKey = "";

  const show = (key, scrollTop = 0) => {
    const content = html(key);
    if (!content) return false;
    openKey = key;
    sheet.innerHTML = content;
    sheet.style.transform = "";
    sheet.style.transition = "";
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = scrollTop;
    scroll = scrollTop;
    onShow?.();
    return true;
  };

  sheet.addEventListener("scroll", () => {
    scroll = sheet.scrollTop;
  });
  sheet.addEventListener("close", () => {
    // 焦點還給剛才按的地方；按過「下一則」就放在那一則上；重畫過頁面、按鈕已經換新時重新找
    const back = openKey === firstKey && lastOpener?.isConnected ? lastOpener : opener(openKey) || lastOpener;
    back?.focus({ preventScroll: true });
    openKey = "";
    // 不是按返回鍵關的：把打開時多記的那一筆收回來
    if (history.state?.sheet) history.back();
    if (listHash && window.location.hash.startsWith(`${listHash}/`)) history.replaceState(history.state, "", listHash);
  });
  const isOutside = (event) => {
    const box = sheet.getBoundingClientRect();
    return (
      event.target === sheet &&
      (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    );
  };
  // 按關閉鍵或點視窗外面都能關掉；點到視窗裡的空白處不關。
  // 按下和放開都在外面才算：在視窗裡選取文字、拖到外面才放開，不會關掉
  let pressedOutside = false;
  sheet.addEventListener("pointerdown", (event) => {
    pressedOutside = isOutside(event);
  });
  sheet.addEventListener("click", (event) => {
    const outside = pressedOutside && isOutside(event);
    if (outside || event.target.closest("[data-close-sheet]")) sheet.close();
  });
  if (swipe) closeOnSwipeDown(sheet);

  // 看到一半時資料更新而重畫：把同一個再打開
  if (isRefresh) {
    sheet.classList.add("is-still"); // 原本就開著的，不要再滑一次；關掉時照常
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => sheet.classList.remove("is-still")));
  }
  if (!isRefresh || !openKey || !show(openKey, scroll)) {
    openKey = "";
    if (linked && !isRefresh) {
      if (settled) {
        openKey = linked; // 還在滑就重畫時，重畫的那一次會打開
        settled.then(() => sheet.isConnected && show(linked));
      } else show(linked);
    }
    // 視窗開著時重新載入：視窗已經關了，把多記的那一筆收回來
    if (history.state?.sheet && !sheet.open) history.back();
  }

  return {
    element: sheet,
    /** el 是按下去的那個連結或按鈕。 */
    open(key, el) {
      lastOpener = el;
      firstKey = key;
      if (!show(key)) return;
      history.pushState({ ...history.state, sheet: true }, "");
      sheet.dataset.hash = window.location.hash;
    },
    /** 視窗已經開著，換成另一則。 */
    replace: (key) => show(key),
  };
}
