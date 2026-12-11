# 設計樣稿（Mockups）

這裡放 **AI All Along** 的定案視覺與介面設計稿（使用照 `docs/data-format.md` 格式撰寫的假資料，未接正式資料流程），作為正式網站開發的視覺依據。

## 定案檔案

- **[定案樣稿：溫潤伴讀・淺色米白粉紅 × 深色黑金](style-ivory-rose-obsidian-gold.html)**：涵蓋首頁、每日精選、模型排行、各家 AI、AI 術語、關於 6 個頁面，支援電腦版與手機版專屬排版。
- **[設計定案指南（DESIGN.md）](DESIGN.md)**：視覺風格、排版與元件規範。
- **[共用色票變數（design-tokens.css）](design-tokens.css)**：淺色（米白粉紅）與深色（黑金）雙主題 CSS 變數。
- **[預覽入口（index.html）](index.html)**：方便快速切換電腦版與手機版（390px）預覽。

## 怎麼預覽

直接用瀏覽器打開 [`style-ivory-rose-obsidian-gold.html`](style-ivory-rose-obsidian-gold.html) 或 [`index.html`](index.html)，可以測試：

- **深淺色模式**：預設跟隨系統設定，按預覽列或側欄／頂部按鈕可在「系統／淺色／深色」之間切換。
- **雙語介面**：預設繁體中文，按 `EN` 可即時切換英文介面與假資料。
- **頁面切換與互動**：點擊首頁任何項目可進到對應完整頁面；每日精選支援 7 個新聞類別篩選；模型排行支援 5 張排行切換；各家 AI 的開發功能可直接連到 AI 術語。
- **響應式排版**：視窗寬度 `700px` 以下自動切換為手機版排版，也可用頂部「手機版 (390px)」按鈕預覽。
