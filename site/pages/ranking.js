import { modelApps } from "../model-apps.js";
import { mountPager } from "../pager.js";
import { mountSheet } from "../sheet.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];
const RANK_SOURCE_LIMIT = 10;

/** 長條的起點：AI 代理的 0 分是所有參評模型的平均；其他排行是 Elo 分數，從 1000 分起算。 */
const barBase = (boardId) => (boardId === "agents" ? 0 : 1000);

const RANKING_COPY = {
  zh: {
    boardTabsAria: "排行類別",
    how: {
      agentScore: "分數，比模型平均好多少，越高越好",
      voteScore: "分數，越高代表越多人投票覺得好",
      level: "思考程度，每個模型只列最高的",
      apps: "可以使用這個模型的產品",
      delta: "和一週前相比的名次變化",
      isNew: "一週前還不在榜上",
    },
    howTitle: "分數說明",
    close: "關閉",
    unchanged: "持平",
    noModels: "這張排行目前沒有資料。",
  },
  en: {
    boardTabsAria: "Ranking categories",
    how: {
      agentScore: "Score: how far above the average model",
      voteScore: "Score: higher means voters like it more",
      level: "Thinking level; only the highest is listed",
      apps: "Apps that offer the model",
      delta: "Change in rank from a week ago",
      isNew: "Not on the list a week ago",
    },
    howTitle: "How scores work",
    close: "Close",
    unchanged: "No change",
    noModels: "No ranking data for this board yet.",
  },
};

const INFO_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.2M12 7.7v.1"/></svg>';

let lastSelectedBoardId = null;

function sortBoards(boards) {
  const order = (b) => {
    const i = BOARD_ORDER.indexOf(b?.id);
    return i === -1 ? BOARD_ORDER.length : i;
  };
  return [...boards].sort((a, b) => order(a) - order(b));
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, BOARD_NAMES, BOARD_NOTES, ARENA_SOURCE, arenaCreditHtml, t, sanitizeHttpUrl, splitModelName, thinkingLevel, rankDelta } =
    ctx.i18n;
  const { logoSvg, organizationInfo } = ctx.brand;
  const esc = ctx.escapeHtml;
  const copy = RANKING_COPY[lang];
  const pageTitle = t(SHELL_I18N.nav.ranking, lang);

  const ranking = await ctx.fetchData("ranking");
  if (ctx.isStale()) return;

  const rawBoards = Array.isArray(ranking?.boards) ? ranking.boards.filter(Boolean) : [];
  if (rawBoards.length === 0) {
    ctx.renderComingSoon(container, pageTitle);
    return;
  }

  const boards = sortBoards(rawBoards);
  const segBoard = typeof ctx.segments?.[0] === "string" ? ctx.segments[0].trim() : "";
  const initialBoard =
    boards.find((b) => !ctx.isRefresh && b.id === segBoard) ||
    boards.find((b) => b.id === lastSelectedBoardId) ||
    boards[0];


  const sourceUrl = sanitizeHttpUrl(ranking?.source?.url) || ARENA_SOURCE.url;
  const boardLabel = (board) => t(BOARD_NAMES[board.id] || board.name, lang);

  const scoreText = (m, board) => (board.id === "agents" && Number.isFinite(m.rating) ? m.rating.toFixed(2) : m.rating ?? "");

  /** 每個模型同一種排法；長條是分數，最長的是這張排行的最高分。 */
  const rowHtml = (m, i, board, top) => {
    const org = organizationInfo(m.organization);
    const delta = rankDelta(m, lang);
    const level = thinkingLevel(m.name, board.id);
    const base = barBase(board.id);
    const width = top > base && Number.isFinite(m.rating) ? Math.max(0, Math.min(100, ((m.rating - base) / (top - base)) * 100)) : 0;
    const modelName = splitModelName(m.name).base;
    const apps = modelApps(modelName, lang);
    return `
      <li class="rank-row org-${esc(org.logo || "none")}" style="--row:${i}">
        <span class="r-num">${esc(m.rank)}</span>
        ${logoSvg(org.logo, org.name)}
        <div class="r-main">
          <div class="r-line">
            <h2 class="r-model"><span class="sr-only">${esc(org.name)} </span>${esc(modelName)}${level ? ` <span class="r-level">${esc(level)}</span>` : ""}</h2>
            ${delta.cls === "same" ? `<span class="sr-only">${esc(copy.unchanged)}</span>` : `<span class="r-delta ${delta.cls}">${delta.html}</span>`}
          </div>
          ${apps ? `<span class="r-apps">${ctx.i18n.phraseHtml(apps, lang)}</span>` : ""}
          <span class="r-bar" aria-hidden="true"><span style="width:${width.toFixed(1)}%"></span></span>
        </div>
        <span class="r-score">${esc(scoreText(m, board))}</span>
      </li>`;
  };

  const boardModels = (board) => (Array.isArray(board.models) ? board.models.filter(Boolean).slice(0, RANK_SOURCE_LIMIT) : []);

  /** 「分數說明」小框：第一行說這張排行在比什麼，下面左邊是畫面上看到的樣子，右邊是意思。 */
  const howHtml = (board) => {
    const models = boardModels(board);
    const level = models.map((m) => thinkingLevel(m.name, board.id)).find(Boolean);
    // 用這張排行上真的有的產品當例子，挑最短的才不會擠到右邊的說明
    const appsSample = models
      .map((m) => modelApps(splitModelName(m.name).base, lang))
      .filter(Boolean)
      .sort((a, b) => a.length - b.length)[0];
    const newLabel = models.map((m) => rankDelta(m, lang)).find((delta) => delta.cls === "new")?.html;
    const rows = [
      [esc(scoreText(models[0], board)), board.id === "agents" ? copy.how.agentScore : copy.how.voteScore],
      level && [esc(level), copy.how.level],
      appsSample && [`<span class="r-apps">${esc(appsSample)}</span>`, copy.how.apps],
      ['<span class="r-delta up">▲</span> <span class="r-delta down">▼</span>', copy.how.delta],
      newLabel && [newLabel, copy.how.isNew],
    ].filter(Boolean);
    return `
      <div class="how-body">
        <h2 class="how-title" id="sheet-title" tabindex="-1" autofocus>${esc(t(BOARD_NOTES[board.id] || board.name, lang))}</h2>
        <dl class="how-list">
          ${rows.map(([sample, text]) => `<dt>${sample}</dt><dd>${esc(text)}</dd>`).join("")}
        </dl>
        <p class="how-credit">${arenaCreditHtml(lang, sourceUrl)}</p>
        <button type="button" class="how-close" data-close-sheet>${esc(copy.close)}</button>
      </div>`;
  };

  const renderPanelHtml = (board) => {
    const models = boardModels(board);
    const top = Math.max(...models.map((m) => m.rating).filter(Number.isFinite));
    return `
      ${
        models.length === 0
          ? `<p class="sec-meta">${esc(copy.noModels)}</p>`
          : `<div class="block rank-list">
        <ol>${models.map((m, i) => rowHtml(m, i, board, top)).join("")}</ol>
        <button type="button" class="how-open" data-how="${esc(board.id)}" aria-haspopup="dialog">${INFO_ICON}${esc(copy.howTitle)}</button>
      </div>`
      }
    `;
  };

  const tabsHtml = boards
    .map((b) => {
      const isActive = b === initialBoard;
      return `<button type="button" role="tab" id="board-tab-${esc(b.id)}" aria-selected="${isActive ? "true" : "false"}" aria-controls="ranking-panel-${esc(b.id)}" class="board-tab" data-board="${esc(b.id)}">${esc(boardLabel(b))}</button>`;
    })
    .join("");

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="board-tabs" role="tablist" data-keep-scroll="boards" aria-label="${esc(copy.boardTabsAria)}">
      ${tabsHtml}
    </div>
    <div class="pager rank-pager${ctx.isRefresh ? " is-still" : ""}">
      ${boards
        .map(
          (b) => `
      <div class="pager-page" id="ranking-panel-${esc(b.id)}" role="tabpanel" aria-labelledby="board-tab-${esc(b.id)}">${renderPanelHtml(b)}</div>`
        )
        .join("")}
    </div>
  `;

  const tabBar = container.querySelector(".board-tabs");
  ctx.bindTablist(tabBar, ".board-tab[data-board]");
  mountPager(container.querySelector(".pager"), {
    tabs: [...tabBar.querySelectorAll(".board-tab[data-board]")],
    start: boards.indexOf(initialBoard),
    onPick: (index) => {
      lastSelectedBoardId = boards[index].id;
    },
    onShow: () => {
      // 網址跟著分頁走：重新整理或分享連結時，看到的是同一張排行。
      // 已經按了別頁、舊頁面還在滑的時候不寫，才不會把換頁取消
      if (/^#\/ranking(\/|$)/.test(window.location.hash)) {
        history.replaceState(history.state, "", `#/ranking/${encodeURIComponent(lastSelectedBoardId)}`);
      }
    },
  });

  const pager = container.querySelector(".rank-pager");
  const howButton = (id) => pager.querySelector(`[data-how="${CSS.escape(id)}"]`);

  /** 小框放在「分數說明」正上方；上面放不下時（手機橫放）縮短，裡面可以捲。 */
  const placeHow = () => {
    const box = container.querySelector(".how-sheet[open]");
    if (!box) return;
    const row = howButton(lastSelectedBoardId).getBoundingClientRect();
    box.style.left = `${row.left + row.width / 2 - box.offsetWidth / 2}px`;
    box.style.bottom = `${document.documentElement.clientHeight - row.top + 4}px`;
    box.style.setProperty("--room", `${row.top - 16}px`);
  };

  const howSheet = mountSheet(container, {
    html: (id) => {
      const board = boards.find((b) => b.id === id);
      return board && howButton(id) ? howHtml(board) : "";
    },
    opener: howButton,
    onShow: placeHow,
    swipe: false,
    isRefresh: ctx.isRefresh,
  });
  howSheet.element.classList.add("how-sheet");
  howSheet.element.setAttribute("aria-label", copy.howTitle);
  howSheet.element.removeAttribute("aria-labelledby"); // 名稱是「分數說明」，標題打開時會自己唸
  // 轉手機或改變視窗寬度時，那一行會跑到別的地方，小框可能整個在畫面外：直接關掉
  let shownWidth = window.innerWidth;
  const onResize = () => {
    if (!pager.isConnected) return; // 離開這一頁了，下一次捲動時拿掉（onScroll）
    if (window.innerWidth === shownWidth) return; // 手機網址列收合只改高度
    shownWidth = window.innerWidth;
    if (howSheet.element.open) howSheet.element.close();
  };
  window.addEventListener("resize", onResize);
  // 資料更新而重畫，或頁面還在捲動時打開，都要重新對齊
  new ResizeObserver(placeHow).observe(pager);
  const onScroll = () => {
    if (pager.isConnected) return placeHow();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  pager.addEventListener("click", (event) => {
    const button = event.target.closest("[data-how]");
    if (button) howSheet.open(button.dataset.how, button);
  });
}
