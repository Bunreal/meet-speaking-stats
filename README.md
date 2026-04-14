# 讀書會發言統計工具

在 Google Meet 讀書會中，即時追蹤每位參與者的發言量。只有主持人需要安裝，所有成員透過瀏覽器開啟分享連結即可即時查看統計。

## 專案結構

```
├── extension/       Chrome 擴充功能（只有主持人安裝）
│   ├── manifest.json
│   └── content.js
└── server/          本地伺服器（主持人每次開會前啟動）
    ├── server.js
    └── public/      Dashboard 靜態頁面
```

## 安裝（一次性）

### 1. 啟動伺服器依賴

```bash
cd server
npm install
```

### 2. 安裝 Chrome 擴充功能

1. 開啟 Chrome，網址列輸入 `chrome://extensions/`
2. 右上角開啟「**開發人員模式**」
3. 點「**載入未封裝項目**」
4. 選擇本專案的 `extension/` 資料夾

## 每次讀書會使用

### 主持人

```bash
cd server
node server.js
```

Terminal 會顯示類似：
```
╔═══════════════════════════════════════════╗
║  👉 請將以下連結分享給所有讀書會成員：    ║
║  https://happy-panda-42.loca.lt           ║
╚═══════════════════════════════════════════╝
```

1. 複製公開連結，貼到 Google Meet 聊天室
2. 進入 Google Meet，Extension 會自動開始追蹤發言

### 所有成員

1. 點開主持人分享的連結
2. 即時看到每位成員的發言時間與佔比
3. **發言超過 35% 的人會顯示橘色警示**

## 功能說明

| 功能 | 說明 |
|------|------|
| 即時統計 | 每秒更新發言時間與百分比 |
| 發言指示 | 發言中的人名旁會出現綠色閃爍點 |
| 橘色警示 | 發言佔比超過 35% 時進度條變橘色 |
| 重置統計 | 可在議程切換時清零重來 |
| 匯出 CSV | 讀書會結束後下載完整記錄 |

## 疑難排解

### 統計頁面沒有出現任何名字

Google Meet 的 DOM 結構可能因版本更新而改變。請在 Google Meet 中開啟 Chrome DevTools（F12），在 Console 查看是否有 `[發言統計]` 開頭的訊息。

若需要更新 selector，修改 `extension/content.js` 頂部的以下設定：

```js
const SPEAKING_SELECTORS = [ ... ];  // 發言指示器 selector
const NAME_SELECTORS = [ ... ];      // 參與者名稱 selector
const TILE_SELECTORS = [ ... ];      // 參與者 tile 容器 selector
```

修改後回到 `chrome://extensions/` 點「重新整理」按鈕，再重新整理 Google Meet 頁面。

### localtunnel 連線不穩

可改用 [ngrok](https://ngrok.com/)：

```bash
# 另開一個 terminal 視窗
npx ngrok http 3000
```

複製 ngrok 提供的 `https://xxxx.ngrok-free.app` 連結分享給成員。

### Extension 無法連線到伺服器

確認 `server.js` 有在執行，且 terminal 沒有顯示錯誤。Chrome 擴充功能頁面（chrome://extensions/）也可查看擴充功能的錯誤訊息。
