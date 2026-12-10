# 靜態網站，內容以檔案存在 repo，不用後端

網站是放在 GitHub Pages 的靜態網站，由 GitHub Actions 排程產生內容，並以檔案形式 commit 進 repo，沒有資料庫或後端。這是為了符合「整個過程免費」，也讓每天的內容自然有 Git 歷史與封存。

## Consequences

- 沒有地方存讀者資料，所以第一版沒有帳號、保存功能和推播通知；要做這些就得另外引入免費後端或服務，屆時另寫 ADR。
- repo 必須保持 public，GitHub Pages 才能免費使用。
