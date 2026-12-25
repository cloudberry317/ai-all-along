const BOARD_ORDER = ["chat", "agents", "coding", "images", "video"];
const RANK_SOURCE_LIMIT = 10;

const RANKING_COPY = {
  zh: {
    boardTabsAria: "排行類別",
    voteNote: "分數來自大量真人投票，越高代表越多人認為成果較佳。",
    boardNotes: {
      agents:
        "分數是 Arena 依實際使用紀錄計算的「淨提升」，涵蓋任務完成度、使用者評價、是否依指示調整等指標，不是投票；越高代表越能完成多步驟工作。計分方式不同，不能和其他排行的分數比較。",
      coding: "評比內容為依一句需求製作網頁或小型 App 的成果。AI 自行撰寫程式、完成多步驟工作的能力請見「AI 代理」。",
    },
    legend: "▲▼ 是和上週相比的名次變化。名稱旁的 Max、High 等標示是測試時的設定，多半是思考程度，越高代表思考越久。",
    barNote: (n) => `長條從 ${n} 分起算，方便看出差距。`,
    publishedPrefix: "排行發布日期：",
    noModels: "這張排行目前沒有資料。",
  },
  en: {
    boardTabsAria: "Ranking categories",
    voteNote: "Scores come from large-scale human votes; higher means more people preferred the result.",
    boardNotes: {
      agents:
        "Scores are Arena's “net improvement”, measured from real sessions: tasks completed, user feedback, following corrections and more. They are not votes and can't be compared with scores on other boards.",
      coding: "Compares web pages or small apps built from a single request. For writing code and multi-step work, see Agents.",
    },
    legend: "▲▼ show the change in rank since last week. Tags such as Max or High are test settings, usually the thinking level; higher means the model thinks longer.",
    barNote: (n) => `Bars start at ${n} so the gaps are visible.`,
    publishedPrefix: "Published: ",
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

/** 長條的起點：小數分數（AI 代理）從 0；Elo 分數從最低分往下取整數，差距才看得出來。 */
function barStart(ratings) {
  const low = Math.min(...ratings);
  const high = Math.max(...ratings);
  if (low >= 0 && high < 10) return 0;
  const step = high - low > 60 ? 50 : 10;
  return Math.floor((low - (high - low) * 0.3) / step) * step;
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const { SHELL_I18N, BOARD_NAMES, ARENA_SOURCE, t, formatDate, formatWeek, sanitizeHttpUrl, splitModelName, rankDelta } =
    ctx.i18n;
  const { logoSvg, organizationInfo, organizationLabel, organizationColor } = ctx.brand;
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

  const rowHtml = (m, start, high) => {
    const org = organizationInfo(m.organization);
    const { base, setting } = splitModelName(m.name);
    const delta = rankDelta(m, lang);
    const rating = Number(m.rating);
    const width = Number.isFinite(rating) && high > start ? Math.max(2, ((rating - start) / (high - start)) * 100) : 0;
    return `
      <li class="rank-row">
        <span class="r-num">${esc(m.rank)}</span>
        <span class="logo-tile">${logoSvg(org.logo, org.name)}</span>
        <div class="r-name">
          <h2 class="r-model">${esc(base)}${setting ? ` <span class="r-setting">${esc(setting)}</span>` : ""}</h2>
          <p class="r-comp">${esc(organizationLabel(m.organization, lang))}</p>
        </div>
        <span class="r-delta ${delta.cls}">${delta.html}</span>
        <span class="r-score">${esc(m.rating ?? "")}</span>
        <span class="r-bar" aria-hidden="true"><span style="width:${width.toFixed(1)}%;background:${organizationColor(m.organization)}"></span></span>
      </li>`;
  };

  const renderPanelHtml = (board) => {
    const models = Array.isArray(board.models) ? board.models.filter(Boolean).slice(0, RANK_SOURCE_LIMIT) : [];
    const ratings = models.map((m) => Number(m.rating)).filter(Number.isFinite);
    const start = ratings.length ? barStart(ratings) : 0;
    const high = ratings.length ? Math.max(...ratings) : 0;
    const notes = board.id === "agents" ? [copy.boardNotes.agents] : [copy.voteNote, copy.boardNotes[board.id]];
    const published = board.published ? `${copy.publishedPrefix}${formatDate(board.published, lang)}` : "";

    return `
      <div class="rank-notes">
        ${notes.filter(Boolean).map((note) => `<p>${esc(note)}</p>`).join("")}
      </div>
      ${
        models.length === 0
          ? `<p class="sec-meta">${esc(copy.noModels)}</p>`
          : `<ol class="rank-list">${models.map((m) => rowHtml(m, start, high)).join("")}</ol>`
      }
      <div class="rank-footnote">
        <p>${esc(copy.legend)}${start > 0 ? esc((lang === "zh" ? "" : " ") + copy.barNote(start)) : ""}</p>
        ${published ? `<p>${esc(published)}</p>` : ""}
        <p><a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(ARENA_SOURCE.attribution, lang))}</a></p>
      </div>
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
      ${ranking.week ? `<span class="page-date">${esc(formatWeek(ranking.week, lang))}</span>` : ""}
    </div>
    <div class="board-tabs" role="tablist" data-keep-scroll="boards" aria-label="${esc(copy.boardTabsAria)}">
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
