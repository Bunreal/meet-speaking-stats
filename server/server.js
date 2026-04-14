const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const localtunnel = require('localtunnel');
const path = require('path');
const url = require('url');

const PORT = 3000;

// ── 統計資料 ───────────────────────────────────────────────────────────────
// { name: { seconds: number, lastSeen: number|null } }
const stats = {};

function getStatsPayload() {
  const entries = Object.entries(stats).map(([name, data]) => ({
    name,
    seconds: data.seconds,
  }));
  entries.sort((a, b) => b.seconds - a.seconds);

  const total = entries.reduce((sum, e) => sum + e.seconds, 0);
  return {
    type: 'stats',
    data: entries.map(e => ({
      name: e.name,
      seconds: e.seconds,
      percent: total > 0 ? Math.round((e.seconds / total) * 100) : 0,
    })),
    totalSeconds: total,
  };
}

function resetStats() {
  Object.keys(stats).forEach(k => delete stats[k]);
}

// ── 每秒 tick：累加發言秒數 ────────────────────────────────────────────────
const SPEAKING_TIMEOUT_MS = 1500; // 超過此時間沒有訊號視為停止發言

setInterval(() => {
  const now = Date.now();
  Object.values(stats).forEach(data => {
    if (data.lastSeen !== null && now - data.lastSeen < SPEAKING_TIMEOUT_MS) {
      data.seconds += 1;
    }
  });
  broadcastStats();
}, 1000);

// ── Express 與 HTTP Server ─────────────────────────────────────────────────
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/reset', (req, res) => {
  resetStats();
  res.json({ ok: true });
});

app.get('/api/export', (req, res) => {
  const payload = getStatsPayload();
  const lines = ['名稱,秒數,分鐘數,百分比'];
  payload.data.forEach(e => {
    const minutes = (e.seconds / 60).toFixed(1);
    lines.push(`"${e.name}",${e.seconds},${minutes},${e.percent}%`);
  });
  lines.push(`總計,${payload.totalSeconds},${(payload.totalSeconds / 60).toFixed(1)},100%`);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="speaking-stats.csv"');
  res.send('\uFEFF' + lines.join('\r\n')); // BOM for Excel 正確顯示中文
});

const server = http.createServer(app);

// ── WebSocket Server ───────────────────────────────────────────────────────
const wss = new WebSocketServer({ noServer: true });

// 追蹤 dashboard viewer 連線
const dashboardClients = new Set();

function broadcastStats() {
  if (dashboardClients.size === 0) return;
  const msg = JSON.stringify(getStatsPayload());
  dashboardClients.forEach(client => {
    if (client.readyState === client.OPEN) {
      client.send(msg);
    }
  });
}

// 根據 query string 區分 extension vs dashboard viewer
server.on('upgrade', (request, socket, head) => {
  const parsed = url.parse(request.url, true);
  const isExtension = parsed.query.source === 'extension';

  wss.handleUpgrade(request, socket, head, (ws) => {
    if (isExtension) {
      handleExtensionConnection(ws);
    } else {
      handleDashboardConnection(ws);
    }
  });
});

function handleExtensionConnection(ws) {
  console.log('[Extension] 已連線');

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'speaking' && Array.isArray(msg.names)) {
      const now = msg.timestamp || Date.now();
      msg.names.forEach(name => {
        if (!name) return;
        if (!stats[name]) stats[name] = { seconds: 0, lastSeen: null };
        stats[name].lastSeen = now;
      });
    }
  });

  ws.on('close', () => console.log('[Extension] 已斷線'));
}

function handleDashboardConnection(ws) {
  dashboardClients.add(ws);
  console.log(`[Dashboard] 新觀看者連線（共 ${dashboardClients.size} 人）`);

  // 立即推送目前統計
  ws.send(JSON.stringify(getStatsPayload()));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'reset') resetStats();
  });

  ws.on('close', () => {
    dashboardClients.delete(ws);
    console.log(`[Dashboard] 觀看者離線（剩 ${dashboardClients.size} 人）`);
  });
}

// ── 啟動伺服器 + localtunnel ───────────────────────────────────────────────
server.listen(PORT, async () => {
  console.log('\n╔═══════════════════════════════════════════╗');
  console.log('║         讀書會發言統計伺服器已啟動         ║');
  console.log('╚═══════════════════════════════════════════╝\n');
  console.log(`🌐 本地網址: http://localhost:${PORT}`);
  console.log('🔗 正在建立公開連結，請稍候...\n');

  try {
    const tunnel = await localtunnel({ port: PORT });

    console.log('╔═══════════════════════════════════════════╗');
    console.log('║  👉 請將以下連結分享給所有讀書會成員：    ║');
    console.log(`║  ${tunnel.url.padEnd(43)}║`);
    console.log('╚═══════════════════════════════════════════╝\n');

    tunnel.on('close', () => {
      console.log('\n⚠️  公開連結已關閉（localtunnel 斷線）');
    });
  } catch (err) {
    console.error('⚠️  無法建立公開連結（localtunnel 失敗）:', err.message);
    console.log('   → 你仍可在本機使用 http://localhost:' + PORT);
    console.log('   → 或手動執行: npx ngrok http ' + PORT);
  }
});
