// 發言超過此百分比時顯示橘色警示
const WARNING_THRESHOLD = 35;

const statusEl = document.getElementById('status');
const totalTimeEl = document.getElementById('total-time');
const emptyStateEl = document.getElementById('empty-state');
const statsListEl = document.getElementById('stats-list');

let ws = null;
let reconnectTimer = null;
// 記錄目前哪些人正在發言（最後一次 stats 裡的即時狀態）
let currentlySpeaking = new Set();

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function setStatus(state, text) {
  statusEl.className = `status ${state}`;
  statusEl.textContent = text;
}

function renderStats(data, totalSeconds) {
  if (data.length === 0) {
    emptyStateEl.classList.remove('hidden');
    statsListEl.classList.add('hidden');
    return;
  }

  emptyStateEl.classList.add('hidden');
  statsListEl.classList.remove('hidden');

  // 更新或建立每一列
  const existingItems = {};
  statsListEl.querySelectorAll('.stat-item').forEach(el => {
    existingItems[el.dataset.name] = el;
  });

  const fragment = document.createDocumentFragment();
  const seenNames = new Set();

  data.forEach(({ name, seconds, percent }) => {
    seenNames.add(name);
    const isWarning = percent >= WARNING_THRESHOLD;
    const isSpeaking = currentlySpeaking.has(name);

    let li = existingItems[name];
    if (!li) {
      li = document.createElement('li');
      li.className = 'stat-item';
      li.dataset.name = name;
      li.innerHTML = `
        <div class="stat-header">
          <span class="stat-name">
            <span class="speaking-dot"></span>
            <span class="name-text"></span>
          </span>
          <div class="stat-meta">
            <span class="stat-time"></span>
            <span class="stat-percent"></span>
          </div>
        </div>
        <div class="bar-track">
          <div class="bar-fill"></div>
        </div>
      `;
    }

    // 更新內容
    li.querySelector('.name-text').textContent = name;
    li.querySelector('.stat-time').textContent = formatTime(seconds);
    li.querySelector('.stat-percent').textContent = `${percent}%`;
    li.querySelector('.bar-fill').style.width = `${percent}%`;

    // 狀態 class
    li.classList.toggle('speaking', isSpeaking);
    li.classList.toggle('warning', isWarning);
    li.querySelector('.stat-percent').classList.toggle('warning-text', isWarning);
    li.querySelector('.bar-fill').classList.toggle('warning', isWarning);

    fragment.appendChild(li);
  });

  // 移除已不在統計中的元素，重排順序
  statsListEl.innerHTML = '';
  statsListEl.appendChild(fragment);

  totalTimeEl.textContent = `總發言時間：${formatTime(totalSeconds)}`;
}

function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const wsUrl = `${proto}://${location.host}/`;

  setStatus('connecting', '⏳ 連線中...');

  ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    setStatus('connected', '✅ 已連線');
    clearTimeout(reconnectTimer);
  };

  ws.onmessage = (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }

    if (msg.type === 'stats') {
      renderStats(msg.data, msg.totalSeconds);
    }
  };

  ws.onclose = () => {
    setStatus('disconnected', '❌ 已斷線，重新連線中...');
    reconnectTimer = setTimeout(connect, 4000);
  };

  ws.onerror = () => {
    // onclose 會跟著觸發
  };
}

function sendReset() {
  if (!confirm('確定要重置所有發言統計嗎？')) return;
  // 透過 REST API 重置（更可靠）
  fetch('/api/reset', { method: 'POST' })
    .then(() => renderStats([], 0))
    .catch(() => alert('重置失敗，請確認伺服器是否正在運行'));
}

connect();
