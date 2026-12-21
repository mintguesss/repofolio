# repofolio

**每晚從你的 GitHub repo 自動重建作品集網站、私人管理頁和貼文草稿。**

repofolio 是一個 GitHub Action，設定好你的帳號就會：

- **展示**：把公開專案做成作品集網站、個人頁卡片和 `projects.json`。
- **管理**：所有 repo（含私有）集中在加密的管理頁：部署在哪、還活著嗎、有哪些要修、哪些太久沒動、流量。
- **擬草稿**：有新專案、新版本、星星里程碑時寫好貼文草稿，你改完再核准。

不需要伺服器或第三方服務。Claude 是選用的（每月約 1.5 美元，可設上限），沒設就用模板。

[English](README.md)

<p align="center"><img src="docs/screenshots/hero-simple.png" alt="簡潔模式" width="49%"> <img src="docs/screenshots/hero-tech.png" alt="科技模式" width="49%"></p>
<p align="center"><img src="docs/screenshots/timeline.png" alt="捲動時間軸" width="49%"> <img src="docs/screenshots/admin.png" alt="私人管理頁" width="49%"></p>
<p align="center"><img src="docs/screenshots/card-example.svg" alt="個人頁動態卡片"></p>

## 產出

| 產出 | 給誰看 | 內容 |
|---|---|---|
| `site/index.html` | 所有人 | 單一檔案的作品集網站，簡潔和科技兩種風格，可放 GitHub Pages |
| `site/card.svg` | 所有人 | 個人頁 README 用的動態統計卡片 |
| `site/projects.json` | 所有人 | 一樣的公開資料，讓你自己的網站讀取 |
| `profile.md` | 所有人 | 自動寫進個人頁 README 的專案清單 |
| 管理頁 | 你自己 | 所有 repo 的部署、存活檢查、健檢、流量和設定，用你的密碼加密 |
| `CATALOG.md` | 你自己 | 同樣的盤點資料，Markdown 版，放私有 repo |

部署位置會自動找出來（GitHub Deployments、Pages、`vercel.json`、`fly.toml`、workflow…），每個網址都會檢查是否還活著。私有 repo 和私密欄位永遠不會出現在公開的地方。

## 十秒試用

需要 Node 20 以上，並已用 `gh` 登入：

```bash
npx repofolio scan --lang zh-TW
```

> 還沒發佈到 npm。在那之前請先 `git clone`、`npm install`、`npm run build`，再執行 `node dist/cli.js scan`。

## 每晚自動執行

完整教學：[docs/SETUP.zh-TW.md](docs/SETUP.zh-TW.md)。簡短版：

```yaml
- uses: mintguesss/repofolio@v0
  with:
    token: ${{ secrets.REPOFOLIO_TOKEN }}             # 唯讀的 fine-grained PAT
    publish-token: ${{ secrets.REPOFOLIO_PUBLISH_TOKEN }}   # 選用：把網站推進你現有的網站 repo
```

設定 `REPOFOLIO_ADMIN_PASSWORD`，就會在公開網站旁邊產生加密的管理頁。

## 補上 GitHub 不知道的資訊

在任何 repo 放一個 `.project.yml`（`repofolio init` 會幫你產生），每個欄位都是選填：

```yaml
status: active        # idea | active | maintenance | paused | done | archived
summary: 會依明天行程自動排好的鬧鐘
featured: true
# 以下是私密欄位，不會公開：
env: { location: "Vercel env", vars: [SUPABASE_URL] }   # 只寫名稱
cost: { monthly: 0, currency: USD }
```

## 看看哪些專案在你電腦上跑

如果你在跑專案的那台電腦上用 [LocalDeck](https://github.com/mintguesss/localdeck)，把它的報告匯出來給 repofolio 讀。管理頁就會顯示哪些 repo 在那台當服務跑、現在有沒有在運作、近 24 小時和 7 天的上線率，以及程式用了哪些 AI。這些資料不會出現在公開網站。

```yaml
localdeck:
  file: localdeck.json   # 用 localdeck export --out localdeck.json 產生
```

hub repo 是公開的話不要 commit 這個檔，改把 JSON 放進名為 `REPOFOLIO_LOCALDECK` 的 Actions secret，並在該步驟的 `env` 傳進去。LocalDeck 的 `scripts/sync-repofolio-secret.ps1` 會定時更新這個 secret。

## 更多

- [完整功能說明](docs/FEATURES.zh-TW.md)：網站頁面與選項、管理頁各分頁、發文與競品分析
- [貼文草稿與各平台金鑰](docs/PROMOTE.zh-TW.md)
- [路線圖](docs/ROADMAP.md)

## 授權

MIT
