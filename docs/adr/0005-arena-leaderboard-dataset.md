# 模型排行使用 Arena 在 Hugging Face 的排行資料集（CC BY 4.0）

**模型排行** 使用 Arena（LMArena）在 Hugging Face 公開的 [`lmarena-ai/leaderboard-dataset`](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)。
資料集標示的授權是 **CC BY 4.0**：可以免費使用、轉載和整理，條件是標示出處。資料集說明見 [Arena 的介紹文章](https://arena.ai/blog/arena-leaderboard-dataset/)。

用法：

- 分割 `latest`，類別 `overall`。**模型排行** 用 5 個子集，對應 5 張 **排行類別**（2026-12-11 更新）：
  - 聊天：`text_style_control`（Arena 網站預設看的文字排行）
  - AI 代理：`agent`（只用總榜，不用 `agent_*` 細項；主要排行，首頁也顯示這一張，2026-12-25 擁有者決定）
  - 網頁製作：`webdev`（原本叫「程式」「做網頁」）
  - 圖像生成：`text_to_image`
  - 影片生成：`text_to_video`
- 每張取前 10 名；不自己合併各類分數。同一個模型的不同思考程度只留最高的一筆，名次重新排（2026-12-25 擁有者決定）；CC BY 4.0 要求標明改過，所以網站出處和資料檔的 `source` 都要註明。某個子集沒有 `overall` 類別時，用它的總榜類別，實作時確認後寫進程式註解。
- 欄位用 `rank`、`model_name`、`organization`、`rating`、`leaderboard_publish_date`。`agent` 子集沒有 `rating`，改用 `score`（兩位小數，不是 Elo），不能和其他排行的分數比較。
- 每天讀一次，有變動才更新網站（2026-12-26 擁有者決定；原本每週一次，Arena 的新排行最多晚一週才看得到）；升降由我們自己和 7 天前存下的排行檔比較，不依賴資料集的歷史分割。
- 網站的模型排行頁與資料檔都要標示出處：「資料來源：Arena（lmarena.ai），CC BY 4.0」，並連到資料集頁面。

確認日期：2026-12-10。資料集沒有寫固定的更新頻率；每列有 `leaderboard_publish_date`，網站顯示這個日期，讓讀者知道資料多新。

## Consequences

- 如果資料集改授權、改欄位或停止更新，排行產生程式要失敗並保留上一次的資料，而不是顯示錯的內容；屆時另寫 ADR 換來源。
- 資料檔保留原始的 `model_name`，網站顯示由程式整理過的名稱（例如「Claude Opus 5.5 (thinking)」）。2026-12-25 前用 AI 整理；Arena 後來的名稱已經好讀，改用程式，不花 Gemini 額度。
- **公司與產品** 的模型區每天直接從 5 張排行的完整名單依 `organization` 挑：每個系列只把最新版當現行模型，被取代的上一版放「前一代」（2026-12-25 改；原本是每家公司取前 10 名裡的 5 個模型，會漏掉主力、也留著舊版）。並列出它在各張排行的名次；**公司與產品清單** 不列模型。
