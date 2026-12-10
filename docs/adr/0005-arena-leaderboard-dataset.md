# 模型排行使用 Arena 在 Hugging Face 的排行資料集（CC BY 4.0）

**模型排行** 使用 Arena（LMArena）在 Hugging Face 公開的 [`lmarena-ai/leaderboard-dataset`](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)。
資料集標示的授權是 **CC BY 4.0**：可以免費使用、轉載和整理，條件是標示出處。資料集說明見 [Arena 的介紹文章](https://arena.ai/blog/arena-leaderboard-dataset/)。

用法：

- 子集 `text_style_control`、分割 `latest`、類別 `overall`（Arena 網站預設看的文字排行）。
- 欄位用 `rank`、`model_name`、`organization`、`rating`、`leaderboard_publish_date`。
- 每週讀一次；「和上週比升降」由我們自己和上一週存下的排行檔比較，不依賴資料集的歷史分割。
- 網站的模型排行頁與資料檔都要標示出處：「資料來源：Arena（lmarena.ai），CC BY 4.0」，並連到資料集頁面。

確認日期：2026-12-10。資料集沒有寫固定的更新頻率；每列有 `leaderboard_publish_date`，網站顯示這個日期，讓讀者知道資料多新。

## Consequences

- 如果資料集改授權、改欄位或停止更新，排行產生程式要失敗並保留上一週的資料，而不是顯示錯的內容；屆時另寫 ADR 換來源。
- 模型名稱以資料集的 `model_name` 為準，**工具清單** 裡的模型要寫對應的排行名稱，**工具介紹** 才能顯示名次。
