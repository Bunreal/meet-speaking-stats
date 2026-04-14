/**
 * 讀書會發言統計 - Google Meet Content Script
 *
 * 偵測策略：
 * Google Meet 在有人發言時，對應的參與者 tile 會出現視覺指示器。
 * 由於 Google Meet 不定期更新 DOM 結構，這裡使用多重 selector 策略。
 * 若某次更新後失效，請參考 README 說明如何更新 selector。
 */

const SERVER_WS_URL = 'ws://localhost:3000/?source=extension';

// ── Selector 設定（Google Meet DOM 更新後可從這裡修改）──────────────────────
// 發言指示器：以下任一 selector 匹配到 = 該 tile 正在發言
const SPEAKING_SELECTORS = [
  '[data-speaking="true"]',          // 屬性型指示器
  '[jsname="HiaYvf"]',               // 聲波動畫容器
  '.KF4T6b',                         // 主動發言者高亮 class
  '[data-is-muted="false"] svg',     // 未靜音且有音頻
];

// 找出 tile 內的參與者名稱（依優先順序嘗試）
const NAME_SELECTORS = [
  '[jsname="EydYod"]',               // 主要名稱元素
  '.zWGUib',                         // 名稱 class（備用）
  '[data-tooltip]',                  // tooltip 屬性（備用）
];

// tile 的容器 selector（每個參與者的外框）
const TILE_SELECTORS = [
  '[data-participant-id]',           // 標準 tile wrapper
  '[jsname="QL4lNd"]',               // tile 備用 jsname
  '.Gv1mTb-aPP78e',                  // tile 備用 class
];
// ────────────────────────────────────────────────────────────────────────────

let ws = null;
let reconnectTimer = null;
let pollTimer = null;

function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  try {
    ws = new WebSocket(SERVER_WS_URL);

    ws.onopen = () => {
      console.log('[發言統計] 已連線到統計伺服器');
      clearTimeout(reconnectTimer);
      startPolling();
    };

    ws.onclose = () => {
      console.log('[發言統計] 與伺服器斷線，5 秒後重試...');
      stopPolling();
      reconnectTimer = setTimeout(connect, 5000);
    };

    ws.onerror = () => {
      // onclose 會跟著觸發，不需要額外處理
    };
  } catch (e) {
    console.warn('[發言統計] 連線失敗:', e);
    reconnectTimer = setTimeout(connect, 5000);
  }
}

function send(data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

// 從 tile 元素中取得參與者名稱
function getNameFromTile(tile) {
  for (const selector of NAME_SELECTORS) {
    const el = tile.querySelector(selector);
    if (el) {
      const name = (el.textContent || el.getAttribute('data-tooltip') || '').trim();
      if (name && name.length > 0) return name;
    }
  }
  return null;
}

// 找出所有「目前正在發言」的參與者名稱
function detectSpeakingParticipants() {
  const speakingNames = new Set();

  // 策略一：從 tile wrapper 找發言指示器
  for (const tileSelector of TILE_SELECTORS) {
    const tiles = document.querySelectorAll(tileSelector);
    tiles.forEach(tile => {
      const isSpeaking = SPEAKING_SELECTORS.some(sel => tile.querySelector(sel) !== null);
      if (isSpeaking) {
        const name = getNameFromTile(tile);
        if (name) speakingNames.add(name);
      }
    });
  }

  // 策略二：直接找發言指示器元素，向上找名稱
  if (speakingNames.size === 0) {
    for (const speakingSel of SPEAKING_SELECTORS) {
      document.querySelectorAll(speakingSel).forEach(indicator => {
        // 向上爬找名稱（最多 8 層）
        let el = indicator;
        for (let i = 0; i < 8; i++) {
          el = el.parentElement;
          if (!el) break;
          for (const nameSel of NAME_SELECTORS) {
            const nameEl = el.querySelector(nameSel);
            if (nameEl) {
              const name = (nameEl.textContent || nameEl.getAttribute('data-tooltip') || '').trim();
              if (name) {
                speakingNames.add(name);
                break;
              }
            }
          }
        }
      });
    }
  }

  // 策略三：偵測有聲音波形動畫的元素（SVG 動畫表示有聲音）
  if (speakingNames.size === 0) {
    document.querySelectorAll('svg.u6vdEc, [class*="soundWave"], [class*="speakingIndicator"]').forEach(svg => {
      let el = svg;
      for (let i = 0; i < 10; i++) {
        el = el.parentElement;
        if (!el) break;
        for (const nameSel of NAME_SELECTORS) {
          const nameEl = el.querySelector(nameSel);
          if (nameEl) {
            const name = (nameEl.textContent || '').trim();
            if (name) speakingNames.add(name);
          }
        }
      }
    });
  }

  return Array.from(speakingNames);
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(() => {
    const names = detectSpeakingParticipants();
    if (names.length > 0) {
      send({ type: 'speaking', names, timestamp: Date.now() });
    }
  }, 500);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

// 等待頁面進入會議（URL 會從 /... 變成 /xxx-xxx-xxx 格式）
function waitForMeeting() {
  const checkInterval = setInterval(() => {
    const inMeeting = /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(window.location.pathname) ||
                      document.querySelector('[data-participant-id]') !== null ||
                      document.querySelector('[jsname="QL4lNd"]') !== null;
    if (inMeeting) {
      clearInterval(checkInterval);
      console.log('[發言統計] 偵測到會議頁面，開始連線...');
      connect();
    }
  }, 2000);
}

waitForMeeting();
