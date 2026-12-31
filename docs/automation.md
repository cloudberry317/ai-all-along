# 自動更新 (Automation)

網站內容怎麼自動更新、產品資料怎麼檢查，以及壞掉時怎麼修。開發流程見 [workflow.md](workflow.md)，檔案格式見 [data-format.md](data-format.md)。

## 有哪些自動工作

| 工作 | 由誰做 | 什麼時候 | 更新什麼 |
| --- | --- | --- | --- |
| 每日更新（`daily.yml`） | GitHub Actions + Gemini | 每天台灣時間 05:00 以後 | **每日精選**、**本週焦點**、詐騙和資安提醒 |
| **排行更新**（`weekly.yml`，檔名沿用舊名） | GitHub Actions，不用 AI | 每天台灣時間 05:00 以後，有變動才更新 | **模型排行**、**公司列表** |
| **產品更新檢查** | Claude | 每月 1、4、7…28 日，台灣時間 07:00 | 產品資料，擁有者同意後才改 |
| 部署（`deploy.yml`） | GitHub Actions | 上面兩種更新有變動時，或 `main` 的網站和設定改了 | 發布到 GitHub Pages |

每日更新和排行更新寫進 `content` 分支並自動部署，不開 PR、不需要人工確認（ADR 0002、0007）。每日精選先經過 **內容審查**：第二次呼叫 Gemini，對照原文檢查。

## 每日更新和排行更新

- **排很多次**：GitHub 的排程常晚好幾個小時，偶爾整個漏掉。時間到了而且當天還沒更新成功的第一次才會真的跑，其他自動跳過；內容好了但部署失敗時，後面的排程只重新部署（`scripts/ci/already_done.sh`）。
- **失敗時**：保留上一次的內容，網站標出內容的日期，後面的排程自動再試。
- **通知**：兩個流程合起來，擁有者一天最多收到一次 GitHub 失敗通知。第一次失敗的執行顯示失敗，之後的只留警告、顯示成功（`scripts/ci/report_failure.sh`）。所以要看有沒有更新成功，看 `update` 這個 job，不要只看整次執行的顏色。
- **時間上限**：打開一篇新聞原文最多 20 秒，超過就只用來源的簡介。每日更新產生內容最多 55 分鐘，超過就停止並算失敗。整個 `update` 另有 60 分鐘的上限，那算「取消」，不會通知，後面的排程會再試。
- **省 Gemini 額度**：一個步驟只呼叫一次（例如 10 則一次寫完、一次審完），呼叫之間留間隔；每日額度用完時不要一直重試。
- Gemini API key 只放在 GitHub Secrets，不寫進任何檔案。

## 改了檔案，什麼時候上線

| 改了 `main` 的 | 怎麼上線 |
| --- | --- |
| `site/` | merge 後自動部署 |
| `config/tools.yaml` 裡原有公司和產品的事實資料（包括 `grouped`、`featured`、拿掉產品、拿掉 `compare`）、`config/app-updates.yaml`、`config/model-positioning.yaml`、`config/notices.yaml`、`config/news-corrections.yaml` | merge 後自動部署，部署時套上去，`content` 分支不動 |
| `config/tools.yaml` 新增產品、加上 `compare`、改順序或 `arena_org`，`config/model-series.yaml`、`data/seed/` | merge 後手動觸發一次 Rankings update（Actions → Rankings update → Run workflow），不然隔天早上才更新 |

套用設定失敗時不擋部署，但那次執行會標成失敗、通知擁有者（每日更新和排行更新時，照「一天最多一次」）：產品資料先用 `content` 分支的（沒有 **最近更新** 和 **定位**，更正也還沒套上），新聞先維持原文，所以 merge 後要看一下部署紀錄。

已經發布的新聞寫錯時，在 `config/news-corrections.yaml` 對照原文寫更正。

## 產品更新檢查

每 3 天由 Claude 做（ADR 0008）。

**查什麼**：

- 清單上每個產品的官方更新頁：新功能、改名、停止服務、價格、支援平台、官網、台灣能不能用，以及要在某天前做的事（放進 **本週提醒**）。
- `site/model-apps.js`：圖像、影片排行上的模型能在哪個產品使用，新上榜的要補上。
- 模型的 **定位** 和 `config/model-series.yaml` 要不要改。
- 每家公司的 **主推** 和 **最新** 要不要換：打開各公司官方的模型頁和更新紀錄，照 [data-format.md](data-format.md)「主推和最新」的規則重新判斷，查出官方發表日期，附上依據的連結。
- 值得加入的新產品，一起建議放在公司裡的第幾個，原有的不重排。
- **產品比較** 的名單和產品介紹要不要改。

**產品比較的名單**：依過去 30 天在 **每日精選** 被提到的次數建議加入。已經在名單上的不會因為新聞變少被拿掉；只有停止服務或大幅改變時才建議拿掉，並寫明理由。

**怎麼問擁有者**：有變動才通知手機。用編號清單，每項一行（改什麼、官方連結、建議加或不加），再用一張卡選「照建議／全部加／都不加」。每一項都由擁有者決定，小更正也一樣，同意前不改網站。

**同意後**：Claude 寫好中英文文字、開 PR，照 [workflow.md](workflow.md) 審查和 merge，再照上一節上線，不用等隔天。

## content 分支不見了

`content` 是網站正式內容的唯一來源，不可以刪除。找不到它時，每日更新、排行更新和部署都會停止並顯示失敗；分支還在但少了任何一種內容時，部署會停止。兩種情況網站都保留原本的內容。

還原方法：

1. 查刪除前的最後一個 commit：`gh api "repos/cloudberry317/ai-all-along/activity?ref=refs/heads/content"`，找 `branch_deletion` 那一筆的 `before`。
2. 把那個 commit 原樣推回去，不改寫歷史：`git fetch origin <commit>`，再 `git push origin <commit>:refs/heads/content`。
3. 手動觸發一次 Deploy site，確認網站讀得到資料。
