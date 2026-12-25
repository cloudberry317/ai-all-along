import { modelApps } from "../model-apps.js";

const BOARD_ORDER = ["agents", "chat", "coding", "images", "video"];
const RANK_SOURCE_LIMIT = 10;

/**
 * 長條的起點：AI 代理的 0 分是所有參評模型的平均；其他排行是 Elo 分數，從 1000 分起算。
 * 起點寫在清單上方，長條長度才不會讓人誤會差距。
 */
const barBase = (boardId) => (boardId === "agents" ? 0 : 1000);

const RANKING_COPY = {
  zh: {
    boardTabsAria: "排行類別",
    leadAgents: "工作表現分數，長條從 0 分（模型平均）起算。",
    leadVotes: "真人投票分數，長條從 1000 分起算。",
    leadApps: "模型名稱下方是可使用的產品。",
    voteNote: "分數來自大量真人投票，越高代表越多人認為成果較佳。",
    boardNotes: {
      agents:
        "分數是 Arena 依實際使用紀錄計算的「淨提升」，涵蓋任務完成度、使用者評價、是否依指示調整等指標，不是投票；越高代表越能完成多步驟工作。計分方式不同，不能和其他排行的分數比較。",
      coding: "評比內容為依一句需求製作網頁或小型 App 的成果。AI 自行撰寫程式、完成多步驟工作的能力請見「AI 代理」。",
    },
    levelNote: "名稱旁的 Max、High 等是測試時的思考程度；程度不同的模型不能直接比較。",
    oncePerModel: "同一個模型只列一次，取思考程度最高的一筆，名次由本站重新排列。",
    howTitle: "分數說明",
    legend: "▲▼ 是和上週相比的名次變化，沒有標示代表持平。",
    publishedPrefix: "排行發布日期：",
    unchanged: "持平",
    noModels: "這張排行目前沒有資料。",
  },
  en: {
    boardTabsAria: "Ranking categories",
    leadAgents: "Task scores; bars start at 0 (average).",
    leadVotes: "Human votes; bars start at 1000.",
    leadApps: "Apps that offer each model are listed under its name.",
    voteNote: "Scores come from large-scale human votes; higher means more people preferred the result.",
    boardNotes: {
      agents:
        "Scores are Arena's “net improvement”, measured from real sessions: tasks completed, user feedback, following corrections and more. They are not votes and can't be compared with scores on other boards.",
      coding: "Compares web pages or small apps built from a single request. For writing code and multi-step work, see Agents.",
    },
    levelNote: "Max, High and so on are the thinking level used in the test. Models tested at different levels can't be compared directly.",
    oncePerModel: "Each model is listed once, at its highest thinking level, and ranks are renumbered.",
    howTitle: "About the scores",
    legend: "▲▼ show the change in rank since last week; no mark means no change.",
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
  const { SHELL_I18N, BOARD_NAMES, ARENA_SOURCE, t, formatDate, sanitizeHttpUrl, splitModelName, thinkingLevel, rankDelta } =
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

  let activeBoardId = initialBoard.id;
  lastSelectedBoardId = activeBoardId;

  const sourceUrl = sanitizeHttpUrl(ranking?.source?.url) || ARENA_SOURCE.url;
  const boardLabel = (board) => t(BOARD_NAMES[board.id] || board.name, lang);

  /** 每個模型同一種排法；長條是分數，最長的是這張排行的最高分。 */
  const rowHtml = (m, board, top) => {
    const org = organizationInfo(m.organization);
    const delta = rankDelta(m, lang);
    const level = thinkingLevel(m.name, board.id);
    const base = barBase(board.id);
    const width = top > base && Number.isFinite(m.rating) ? Math.max(0, Math.min(100, ((m.rating - base) / (top - base)) * 100)) : 0;
    const score = board.id === "agents" && Number.isFinite(m.rating) ? m.rating.toFixed(2) : m.rating ?? "";
    const modelName = splitModelName(m.name).base;
    const apps = modelApps(modelName, lang);
    return `
      <li class="rank-row org-${esc(org.logo || "none")}">
        <span class="r-num">${esc(m.rank)}</span>
        ${logoSvg(org.logo, org.name)}
        <div class="r-main">
          <div class="r-line">
            <h2 class="r-model"><span class="sr-only">${esc(org.name)} </span>${esc(modelName)}${level ? ` <span class="r-level">${esc(level)}</span>` : ""}</h2>
            ${delta.cls === "same" ? `<span class="sr-only">${esc(copy.unchanged)}</span>` : `<span class="r-delta ${delta.cls}">${delta.html}</span>`}
          </div>
          ${apps ? `<span class="r-apps">${esc(apps)}</span>` : ""}
          <span class="r-bar" aria-hidden="true"><span style="width:${width.toFixed(1)}%"></span></span>
        </div>
        <span class="r-score">${esc(score)}</span>
      </li>`;
  };

  const renderPanelHtml = (board) => {
    const models = Array.isArray(board.models) ? board.models.filter(Boolean).slice(0, RANK_SOURCE_LIMIT) : [];
    const top = Math.max(...models.map((m) => m.rating).filter(Number.isFinite));
    const notes = board.id === "agents" ? [copy.boardNotes.agents] : [copy.voteNote, copy.boardNotes[board.id]];
    const published = board.published ? `${copy.publishedPrefix}${formatDate(board.published, lang)}` : "";

    return `
      ${
        models.length === 0
          ? `<p class="sec-meta">${esc(copy.noModels)}</p>`
          : `<ol class="block rank-list">${models.map((m) => rowHtml(m, board, top)).join("")}</ol>`
      }
      <details class="block rank-how" id="rank-how">
        <summary><span class="block-title">${esc(copy.howTitle)}</span>${ctx.brand.CHEVRON}</summary>
        <div class="rank-how-body">
          <p>${esc(board.id === "agents" ? copy.leadAgents : copy.leadVotes)}${models.some((m) => modelApps(splitModelName(m.name).base, lang)) ? `${lang === "zh" ? "" : " "}${esc(copy.leadApps)}` : ""}</p>
          ${[...notes, models.some((m) => thinkingLevel(m.name, board.id)) && copy.levelNote, copy.legend].filter(Boolean).map((note) => `<p>${esc(note)}</p>`).join("")}
          <p>${esc(copy.oncePerModel)}</p>
          ${published ? `<p>${esc(published)}</p>` : ""}
        </div>
      </details>
      <p class="rank-source"><a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.attribution, lang))}</a></p>
    `;
  };

  const tabsHtml = boards
    .map((b) => {
      const isActive = b.id === activeBoardId;
      return `<button type="button" role="tab" id="board-tab-${esc(b.id)}" aria-selected="${isActive ? "true" : "false"}" aria-controls="ranking-panel" class="board-tab${isActive ? " active" : ""}" data-board="${esc(b.id)}">${esc(boardLabel(b))}</button>`;
    })
    .join("");

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
    </div>
    <div class="board-tabs rank-tabs" role="tablist" data-keep-scroll="boards" aria-label="${esc(copy.boardTabsAria)}">
      ${tabsHtml}
    </div>
    <div id="ranking-panel" role="tabpanel" aria-labelledby="board-tab-${esc(activeBoardId)}">
      ${renderPanelHtml(initialBoard)}
    </div>
  `;

  const tabBar = container.querySelector(".board-tabs");
  const panel = container.querySelector("#ranking-panel");
  ctx.bindTablist(tabBar, ".board-tab[data-board]");
  tabBar.addEventListener("click", (event) => {
    const btn = event.target.closest(".board-tab[data-board]");
    const nextBoard = btn && boards.find((b) => b.id === btn.dataset.board);
    if (!nextBoard || nextBoard.id === activeBoardId) return;

    activeBoardId = nextBoard.id;
    lastSelectedBoardId = activeBoardId;
    tabBar.querySelectorAll(".board-tab[data-board]").forEach((el) => {
      const isActive = el.dataset.board === activeBoardId;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    panel.setAttribute("aria-labelledby", `board-tab-${activeBoardId}`);
    panel.innerHTML = renderPanelHtml(nextBoard);
  });
}
