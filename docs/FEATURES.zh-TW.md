# repofolio：完整功能說明

[README](../README.zh-TW.md) 是精簡版，這頁是所有細節。
[English](FEATURES.md)

## 作品集網站

一個獨立的 `index.html`，不需要建置、不依賴框架。有兩種風格可以切換：

- **簡潔模式**（預設）：
  - 乾淨的字體排版，黑白配色加上一個強調色
  - 每個專案都有封面圖（README 截圖或 GitHub 預覽圖）
  - 淺色或深色跟隨系統，沒有特效
  - 看起來就像一個用心做的個人網站
- **科技模式**：
  - 10 種霓虹主題
  - 背景特效：粒子、合成波地平線、數位雨、星際穿梭、電路、極光
  - 光暈、3D 傾斜、游標光暈、打字動畫和終端機

頁面：

- **首頁**：自我介紹、最近更新的專案、精選作品、前往其他頁面的入口
- **專案**：
  - 最上面是最多 6 個精選（大卡片，在管理頁挑），其餘依類型分組：AI／機器學習、網站與全端、開發者工具、工具與其他，團隊與課程專案放最後。精選固定展開；其他分類預設收起，收起時顯示專案名稱預覽，點一下以動畫展開（展開過的會記住），搜尋時會全部展開
  - 搜尋、狀態篩選、可收合的技術篩選、排序
  - 兩種版面：卡片 grid、列表 list
  - 點卡片會開詳細視窗，可以直接分享連結（`#/p/名稱`）
- **統計**：
  - 專案數、上線數、進行中、星星、年提交、語言
  - 每週提交圖、最活躍的專案
  - 語言比例和技術雲
  - 專案狀態圓餅圖、部署平台、每年新開專案
  - 部署狀態表，預設不顯示（在 `site.sections` 加 `status` 才會出現）
- **時間軸**：最新的在上面，依年份分組。往下捲動時，中軸會有一道光束跟著往下延伸，卡片從左右交錯滑入，光束經過的節點會亮起來

其他功能：

- ⌘K 指令面板和鍵盤快捷鍵
- ⚙ 即時自訂面板：
  - 上方先選風格、配色、版面
  - 科技模式的特效全部收在一個「特效」群組裡
  - 調好後按「複製成設定檔」，貼進設定檔就好

### 客製化選項

| 項目 | 選項 |
|---|---|
| 風格 `mode` | simple（簡潔）、tech（科技） |
| 淺色或深色 `scheme`（簡潔模式） | auto、light、dark |
| 版面 `layout` | grid、list |
| 字型 `font` | sans、mono、display、system |
| 封面圖 `images` | 預設自動抓 README 截圖、repo 裡的截圖，再來是 GitHub 預覽圖；也可以在設定檔用 `images: { repo名稱: 圖片網址 }` 指定 |
| 分享預覽圖 `site.ogImage` | 在 LinkedIn、Threads、Slack 分享網址時顯示的圖（1200×630 的 PNG 或 JPEG 網址），沒設定就用 GitHub 頭像 |
| 其他 | 強調色 `accent`、背景顏色 `bgColor`（文字顏色會自動調整）、圓角、區塊順序與顯示、身分文字、頭像 |
| 科技模式的特效 | 主題 `preset`（10 種）、背景特效 `background`（7 種）、動畫 `animation`、光暈強度 `glow`、封面圖片、游標光暈、3D 傾斜、終端機 |

完整寫法請看[英文版的 Customization](FEATURES.md#customization)。只想調整外觀時，執行 `repofolio render`，會直接用 `out/inventory.json` 重新產生，不用重新掃描。

### 放進你現有的網站

```yaml
publish:
  repo: you/personal_web
  path: public/projects   # Next.js 靜態輸出的話放 public/ 底下
```

執行 `repofolio publish`，或讓 Action 自動處理：

- 只會提交 `index.html`、`card.svg`、`projects.json`
- 檔案沒變就不會產生 commit
- **永遠不會**推送 `inventory.json` 或 `CATALOG.md`

### 私有管理版

和公開網站長得一樣，但只有你看得到：包含私有 repo，每張卡片有健康分數。網站上沒有任何連結指向它，檔名由你自己取（`admin.page`）。多了：

- **🔒 管理**：總覽（狀態分布、健康度、近期提交、最久沒更新、推廣和競品摘要）和待處理清單（最糟的在前面）。點一下問題就能處理：到 GitHub 修正（授權選擇頁、topics、README…）、忽略；太久沒更新的可以選繼續做（30 天後再提醒）、標記完成、暫停或封存。**⟳ 立即更新** 不用等排程就重建，右下角會顯示執行進度，新版上線後自動重新載入（繞過 Pages 快取）。
  總覽下面有「流量與動態」：近 30 天每日瀏覽（GitHub 只保留 14 天，repofolio 每次執行都存到 state 分支，只在加密或 hub 為私有時才存）、瀏覽最多的 repo、訪客從哪裡來，以及最近誰在什麼時候按了星星或 fork。workflow 最近一次執行失敗時會列進待處理，附 log 連結。讀流量需要 token 有 Administration: Read-only 權限。
- **專案分組和公開頁一樣**：精選固定展開，各分類預設收起，沒放上公開網站的（私有 repo 或隱藏的）收在最後一組。競品頁也用同樣的分組。在卡片上按 ★ 設為精選，在上方拖曳排順序（最多 6 個）再儲存。按卡片上的眼睛可以讓它不放上公開網站（或放回去），改動會集中在畫面底部的提示列，一次儲存（`projects.<名稱>.showcase`）。隱藏後公開網站的每個地方（專案、時間軸、統計、`projects.json`）都不會有它，也不會發推廣貼文；卡片會在下次建置時移到「沒放上公開網站」那組。私有 repo 的截圖用你的金鑰抓下來嵌進加密頁面，找不到截圖就產生一張封面。
- **🚀 上線**：所有專案的網站和服務一覽，包含私有的：正常、偏慢、掛掉（掛掉的排最前面，附狀態碼），點一下可以開網站、看專案、跳到 GitHub repo（改 Website 網址）、部署平台的設定、Actions 紀錄，或關掉掛掉提醒。也列出還沒有上線網址的專案，每個都附 repo 連結。最上面的「排程更新」列出有排程又能手動觸發（`workflow_dispatch`）的 workflow，例如會自己抓資料的網站，附排程和上次執行時間；GitHub 的排程常常晚好幾個小時，按「⟳ 立即更新」就會馬上跑一次（token 需要對該 repo 有 Actions: Read and write）。
- **🌐 個人網站**（設定 `personalSite`）：照你個人網站原本的資料格式加新東西：專案、小作品（含詳細頁）、獎項、證照、經歷，可以上傳照片（自動轉成 WebP、縮到最長邊 1600 px）；小作品另有「截圖」欄（網址 | 說明，一行一張，先從 README 的圖片填好，也能直接上傳），會複製進個人網站，在詳細頁跟封面一起輪播。還沒放上個人網站的公開 repo 會先擬好草稿：有 `ANTHROPIC_API_KEY` 時由 Claude 照你網站上現有的條目來寫（每次執行寫幾個，repo 沒變就沿用），沒有的話依 README 規則產生。每張建議卡會依 repo 類型建議放哪裡（研究、競賽、課程專題、團隊 repo 建議放「專案」，自己做的放「小作品」），兩個都能選；「網站上的順序」可以拖曳調整專案和小作品在個人網站上的排列，按儲存就改寫資料檔。「網站內容」把資料檔裡其他所有內容做成表單（名字、職稱、自我介紹、連結、學歷、經歷、技能、獎項、聯絡方式…），條目可以新增、刪除、調整順序，圖片欄位可以直接選檔（轉成 WebP，放在該區塊其他圖片旁邊，和資料一起 commit）；儲存時只改有變動的區塊，其他地方（註解、排版）維持原樣。在資料檔裡是程式碼而不是單純資料的區塊會唯讀顯示，附 GitHub 連結。草稿是依規則產生、缺設計決策之類的區塊時，可以按「請 Claude 寫」，會馬上跑一次並優先由 Claude 重寫（受 `llm.monthlyBudget` 限制）；不會自動上架，改完按「加入個人網站」，就用你的金鑰把資料和圖片一次 commit 進那個 repo；網站上會出現空白的區塊，送出前會先提醒。
- **專案視窗分頁**：總覽、介紹（來自 README）、數據、競品、貼文。
<p align="center"><img src="screenshots/settings.png" alt="設定頁" width="70%"></p>

- **⚙ 設定**：Claude 模型、哪些功能要用、每月上限（含本月用量）、發文平台和風格、競品選項、語言。按儲存後 workflow 會把改動 commit 到設定檔。

兩種保護方式：

- **加密、單一 repo**（推薦）：設定 `REPOFOLIO_ADMIN_PASSWORD` secret。管理頁會壓縮後用 AES-256-GCM 加密（金鑰由 PBKDF2-SHA256 跑 60 萬次推導），跟公開網站放在一起；你輸入密碼後由瀏覽器解密，可以記住推導出的金鑰（不會存密碼）。用 [`templates/site-workflow.yml`](../templates/site-workflow.yml) 直接在你的網站 repo 裡跑，不需要另一個 repo，只要一把金鑰。密碼請用長一點的句子：加密檔是公開的，弱密碼可能被離線猜中，舊版本也會留在 git 歷史。
- **私有 repo**：沒設密碼時，會產生 `out/admin.html` 給私有 hub repo，公開的那一頁變成登入頁，用唯讀金鑰從 GitHub API 載入。

公開 repo 的執行紀錄是公開的，所以 Action 會遮蔽私有 repo 名稱、也不會印出來。不要管理版的話設 `admin: { enabled: false }`。

### LocalDeck 的電腦狀態

把 `localdeck.file` 指到 LocalDeck 匯出的 `localdeck.json`（`localdeck export --out localdeck.json`，或 `GET /api/export/localdeck.json`）。管理頁會多一區「在你電腦上」，內容有：
- 幾個服務在跑
- 每個 repo 的服務，各有運作中／停了的燈號
- 近 24 小時 · 近 7 天上線率
- GPU 與手動啟動標籤
- 程式裡找到的 AI

只顯示盤點裡有的 repo；檔案不存在或格式不對就略過，只記一行 log。這個檔案不含路徑、埠號或主機名稱，裡面的資料也不會進到公開網站、`projects.json`、`inventory.json` 或 `CATALOG.md`。用 Action 跑的話，把檔案 commit 到 hub repo 再填路徑；hub 是公開 repo 的話，不填 `localdeck.file`，改用 `REPOFOLIO_LOCALDECK` secret 傳 JSON（LocalDeck 的 `scripts/sync-repofolio-secret.ps1` 會定時更新）。

### 自動發文和競品分析

另外兩個分頁：

- **📣 發文**：新專案、新版本、星星里程碑、網站上線，以及每週「本週做了什麼」，都會自動寫成 LinkedIn、Bluesky、Threads、X、DEV、Mastodon、Discord、Telegram、Hacker News、Reddit、Facebook、PTT 的草稿（有 `ANTHROPIC_API_KEY` 就由 Claude 撰寫，否則用模板）。改好、勾選平台、按「核准並發布」，workflow 就用你自己的金鑰發出去。沒設金鑰的平台有複製按鈕和填好內容的分享連結。貼文連結指向每個專案的分享頁，預覽圖是專案封面。
- **🎯 競品**：每個專案在 GitHub 上的相似專案（會過濾垃圾 repo）、星星比較、功能比較表，以及依效益和工作量排序的下一步。

每篇草稿都可以換風格重寫：成果發表、開發故事、技術拆解、作品展示、簡短更新。

私有 repo 永遠不會出現在貼文裡。設定方式和各平台金鑰怎麼拿：[docs/PROMOTE.zh-TW.md](PROMOTE.zh-TW.md)。

## 盤點功能

- **倉庫盤點**：你的所有 repo，加上指定的組織或額外 repo。從 `package.json`、`requirements.txt`、`pyproject.toml` 偵測技術
- **自動找出部署位置，完全不用設定**：
  - 來源包括 GitHub Deployments API、GitHub Pages、repo 的 Website 欄位、設定檔和 workflow 裡的部署步驟
  - 有正式網址時，自動排除每次部署產生的一次性網址
- **網址存活檢查**、**健檢**（缺 README、description、topics、LICENSE、網域快到期、密鑰誤貼）、**沉睡偵測**
- **Claude（選用）**：專案中英簡介、發文草稿、競品分析，可設每月上限並記錄用量；結果有快取，排程執行只為有變動的部分付費
- **隱私優先**：私有 repo 和私密欄位永遠不會出現在公開網站、卡片和 `projects.json`

`.project.yml` 的寫法、完整指令和比較表請看[英文版](FEATURES.md#projectyml-the-things-github-cant-know)。
