import { modelApps } from "../model-apps.js";
import { mountPager } from "../pager.js";
import { mountSheet, sheetHeadHtml } from "../sheet.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];
const RANK_SOURCE_LIMIT = 10;

/**
 * 長條的起點：AI 代理的 0 分是所有參評模型的平均；其他排行是 Elo 分數，從 1000 分起算。
 * 起點寫在「分數說明」，長條長度才不會讓人誤會差距。
 */
const barBase = (boardId) => (boardId === "agents" ? 0 : 1000);

const RANKING_COPY = {
  zh: {
    boardTabsAria: "排行類別",
    how: {
      agentScore: "比所有模型的平均好多少，依實際使用紀錄計算，不是投票。分數越高，越能自己完成多步驟的工作；不能和其他排行比較。",
      voteScore: "分數越高，越多人投票認為成果較好。",
      codingScore: "分數越高，越多人投票認為成果較好。比的是用一句話請 AI 做網頁或小 App。",
      agentBar: "分數的長短，從 0 分（模型平均）算起。",
      voteBar: "分數的長短，從 1000 分算起。",
      level: "測試時的思考程度，每個模型只列程度最高的一筆。程度不同，不能直接比較。",
      delta: "和一週前相比的名次變化，沒有標示代表持平。",
      apps: "名稱下方的小字，是可以使用這個模型的產品。",
      appsSample: "產品",
    },
    howButton: "說明",
    howTitle: "分數說明",
    publishedPrefix: "排行發布日期：",
    unchanged: "持平",
    noModels: "這張排行目前沒有資料。",
  },
  en: {
    boardTabsAria: "Ranking categories",
    how: {
      agentScore: "How far above the average model, measured from real use, not votes. A higher score means better at multi-step work. Not comparable with other boards.",
      voteScore: "A higher score means more people voted for the result.",
      codingScore: "A higher score means more people voted for the result. Compares web pages or small apps built from one request.",
      agentBar: "The score as a bar, starting at 0 (the average model).",
      voteBar: "The score as a bar, starting at 1000.",
      level: "Thinking level in the test; each model is listed once, at its highest. Different levels can't be compared directly.",
      delta: "Change in rank from a week ago. No mark means no change.",
      apps: "Small text under a name lists the apps that offer the model.",
      appsSample: "Apps",
    },
    howButton: "About",
    howTitle: "How scores work",
    publishedPrefix: "Published: ",
    unchanged: "No change",
    noModels: "No ranking data for this board yet.",
  },
};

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
  const { SHELL_I18N, BOARD_NAMES, BOARD_NOTES, ARENA_SOURCE, arenaCreditHtml, t, formatDate, sanitizeHttpUrl, splitModelName, thinkingLevel, rankDelta } =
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

  /** 「分數說明」視窗：左邊是畫面上看到的樣子，右邊是意思。 */
  const howSheetHtml = (board) => {
    const models = boardModels(board);
    const agents = board.id === "agents";
    const org = organizationInfo(models[0]?.organization);
    const level = models.map((m) => thinkingLevel(m.name, board.id)).find(Boolean);
    const hasApps = models.some((m) => modelApps(splitModelName(m.name).base, lang));
    const rows = [
      models.length && [esc(scoreText(models[0], board)), agents ? copy.how.agentScore : board.id === "coding" ? copy.how.codingScore : copy.how.voteScore],
      [`<span class="r-bar org-${esc(org.logo || "none")}"><span style="width:65%"></span></span>`, agents ? copy.how.agentBar : copy.how.voteBar],
      level && [`<span class="r-level">${esc(level)}</span>`, copy.how.level],
      hasApps && [`<span class="r-level">${esc(copy.how.appsSample)}</span>`, copy.how.apps],
      ['<span class="r-delta up">▲</span><span class="r-delta down">▼</span>', copy.how.delta],
    ].filter(Boolean);
    return `
      ${sheetHeadHtml("", esc(copy.howTitle), esc(boardLabel(board)), lang)}
      <ul class="how-list">
        ${rows.map(([sample, text]) => `<li><span class="how-sample" aria-hidden="true">${sample}</span><span>${esc(text)}</span></li>`).join("")}
      </ul>
      ${board.published ? `<p class="how-date">${esc(copy.publishedPrefix)}${esc(formatDate(board.published, lang))}</p>` : ""}
      <p class="how-credit">${arenaCreditHtml(lang, sourceUrl)}</p>`;
  };

  const renderPanelHtml = (board) => {
    const models = boardModels(board);
    const top = Math.max(...models.map((m) => m.rating).filter(Number.isFinite));
    return `
      <button type="button" class="rank-note" data-how="${esc(board.id)}" aria-haspopup="dialog"><span>${esc(t(BOARD_NOTES[board.id], lang))}</span> <span class="rank-note-more">${esc(copy.howButton)}</span></button>
      ${
        models.length === 0
          ? `<p class="sec-meta">${esc(copy.noModels)}</p>`
          : `<ol class="block rank-list">${models.map((m, i) => rowHtml(m, i, board, top)).join("")}</ol>`
      }
      <p class="rank-source"><a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.label, lang))}</a></p>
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
    onShow: (index) => {
      lastSelectedBoardId = boards[index].id;
      // 網址跟著分頁走：重新整理或分享連結時，看到的是同一張排行。
      // 已經按了別頁、舊頁面還在滑的時候不寫，才不會把換頁取消
      if (/^#\/ranking(\/|$)/.test(window.location.hash)) {
        history.replaceState(history.state, "", `#/ranking/${encodeURIComponent(lastSelectedBoardId)}`);
      }
    },
  });

  const howSheet = mountSheet(container, {
    html: (id) => {
      const board = boards.find((b) => b.id === id);
      return board ? howSheetHtml(board) : "";
    },
    opener: (id) => container.querySelector(`[data-how="${CSS.escape(id)}"]`),
    isRefresh: ctx.isRefresh,
  });
  howSheet.element.classList.add("how-sheet");
  container.querySelector(".rank-pager").addEventListener("click", (event) => {
    const button = event.target.closest("[data-how]");
    if (button) howSheet.open(button.dataset.how, button);
  });
}
