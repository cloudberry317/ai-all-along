const BOARD_ORDER = ["chat", "agents", "coding", "images", "video"];

const RANKING_COPY = {
  zh: {
    boardTabsAria: "排行類別",
    rankingScoreNote: "分數來自大量真人投票，越高代表越多人覺得它答得好。",
    webAppsNote: "這張比的是「請 AI 做出網頁或小 App，看誰做得好」；AI 自己寫程式的能力看「AI 代理」。",
    publishedPrefix: "排行發布日期：",
    newOnBoard: "新上榜",
    noModels: "這張排行目前沒有資料。",
  },
  en: {
    boardTabsAria: "Ranking categories",
    rankingScoreNote: "Scores come from large-scale human votes—higher means more people preferred its answers.",
    webAppsNote: "AI builds a web page or small app from one request; people vote on the best. For multi-step coding, see Agents.",
    publishedPrefix: "Published: ",
    newOnBoard: "New",
    noModels: "No ranking data for this board yet.",
  },
};

let lastSelectedBoardId = null;

function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

function sortBoards(boards) {
  return [...boards].sort((a, b) => {
    const ia = BOARD_ORDER.indexOf(a?.id);
    const ib = BOARD_ORDER.indexOf(b?.id);
    const oa = ia === -1 ? BOARD_ORDER.length : ia;
    const ob = ib === -1 ? BOARD_ORDER.length : ib;
    return oa - ob;
  });
}

function formatDelta(model, newLabel) {
  if (model?.previous_rank === null || model?.previous_rank === undefined) {
    return { cls: "new", text: newLabel };
  }
  const diff = Number(model.previous_rank) - Number(model.rank);
  if (!Number.isFinite(diff)) return { cls: "same", text: "—" };
  if (diff > 0) return { cls: "up", text: `+${diff}` };
  if (diff < 0) return { cls: "down", text: `${diff}` };
  return { cls: "same", text: "—" };
}

export async function render(container, ctx) {
  const lang = ctx.lang === "en" ? "en" : "zh";
  const {
    SHELL_I18N,
    BOARD_NAMES,
    ARENA_SOURCE,
    t,
    formatDate,
    formatWeek,
  } = ctx.i18n;
  const esc = ctx.escapeHtml || ctx.i18n.escapeHtml;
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
  const segBoard =
    Array.isArray(ctx.segments) && typeof ctx.segments[0] === "string"
      ? ctx.segments[0].trim()
      : "";

  const initialBoard =
    boards.find((b) => b.id === segBoard) ||
    boards.find((b) => b.id === lastSelectedBoardId) ||
    boards[0];

  let activeBoardId = initialBoard.id;
  lastSelectedBoardId = activeBoardId;

  const sourceUrl = sanitizeHttpUrl(ranking?.source?.url) || ARENA_SOURCE.url;
  const attributionText = t(ARENA_SOURCE.attribution, lang);

  const getBoardLabel = (board) => {
    if (board?.id && BOARD_NAMES[board.id]) {
      return t(BOARD_NAMES[board.id], lang);
    }
    return t(board?.name, lang);
  };

  const renderPanelHtml = (board) => {
    const models = Array.isArray(board?.models) ? board.models.slice(0, 10) : [];
    const boardNote = board?.id === "coding" ? `<p class="rank-note rank-board-note">${esc(copy.webAppsNote)}</p>` : "";

    const rowsHtml =
      models.length === 0
        ? `<p class="sec-meta">${esc(copy.noModels)}</p>`
        : `
          <div class="rank-list">
            ${models
              .map((m) => {
                const dl = formatDelta(m, copy.newOnBoard);
                return `
                  <div class="rank-row">
                    <div class="r-num">${esc(m?.rank)}</div>
                    <div>
                      <div class="r-model">${esc(m?.name)}</div>
                      <div class="r-comp">${esc(m?.organization)}</div>
                    </div>
                    <div class="r-score">${esc(m?.rating)}</div>
                    <div class="r-delta ${esc(dl.cls)}">${esc(dl.text)}</div>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;

    const publishedText = board?.published ? formatDate(board.published, lang) : "";
    const publishedHtml = publishedText
      ? `<span>${esc(copy.publishedPrefix)}${esc(publishedText)}</span>`
      : `<span></span>`;

    return `
      <div class="rank-notes">
        <p class="rank-note">${esc(copy.rankingScoreNote)}</p>
        ${boardNote}
      </div>
      ${rowsHtml}
      <div class="rank-footnote">
        ${publishedHtml}
        <a href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(attributionText)}</a>
      </div>
    `;
  };

  const weekHtml = ranking?.week
    ? `<span class="page-date">${esc(formatWeek(ranking.week, lang))}</span>`
    : "";

  const tabsHtml = boards
    .map((b) => {
      const isActive = b.id === activeBoardId;
      return `<button type="button" role="tab" id="board-tab-${esc(b.id)}" aria-selected="${isActive ? "true" : "false"}" aria-controls="ranking-panel" class="board-tab${isActive ? " active" : ""}" data-board="${esc(b.id)}">${esc(getBoardLabel(b))}</button>`;
    })
    .join("");

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(pageTitle)}</h1>
      ${weekHtml}
    </div>
    <div class="board-tabs" role="tablist" aria-label="${esc(copy.boardTabsAria)}">
      ${tabsHtml}
    </div>
    <div id="ranking-panel" role="tabpanel" aria-labelledby="board-tab-${esc(activeBoardId)}">
      ${renderPanelHtml(initialBoard)}
    </div>
  `;

  const tabBar = container.querySelector(".board-tabs");
  const panel = container.querySelector("#ranking-panel");

  if (tabBar && panel) {
    ctx.bindTablist?.(tabBar, ".board-tab[data-board]");
    tabBar.addEventListener("click", (event) => {
      const btn = event.target.closest(".board-tab[data-board]");
      if (!btn || !tabBar.contains(btn)) return;

      const nextBoard = boards.find((b) => b.id === btn.dataset.board);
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
}
