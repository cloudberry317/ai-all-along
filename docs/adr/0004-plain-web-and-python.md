# 網站用純 HTML/CSS/JS，自動化用 Python

網站不用框架、也不用打包工具：`site/` 裡的檔案原樣發布到 GitHub Pages，瀏覽器直接讀 `data/` 的 JSON。
自動化（抓 RSS、呼叫 Gemini、內容審查、產生排行）用 Python 寫在 `scripts/`，由 GitHub Actions 執行。

選擇原因：第一版頁數少，純 HTML/CSS/JS 已經夠用；不用安裝與升級套件，出錯的地方少，也完全免費。
Python 讀 RSS、Hugging Face 資料集都有現成的免費套件。

## Considered Options

- React / Vue 等框架加打包工具：之後好擴充，但要多維護建置流程與套件版本。
- 靜態網站產生器（如 Astro、Eleventy）：可以把內容預先轉成 HTML，但多一個建置步驟，第一版用不到。
- 自動化用 Node.js：和網站同一種語言，但讀資料集和 RSS 的套件較不順手。

## Consequences

- 每一頁是 `site/pages/<名字>.js`，由 `site/app.js` 依網址載入，新增頁面不用改共用檔案，方便兩個工具同時做不同頁。
- 外觀只寫在 `site/theme.css`，顏色等變數照 `mockups/design-tokens.css`。
- 資料格式寫在 `docs/data-format.md`，由 `schemas/` 的 JSON Schema 在每個 PR 自動檢查。
- 之後頁數變多、需要框架時，另寫 ADR。
