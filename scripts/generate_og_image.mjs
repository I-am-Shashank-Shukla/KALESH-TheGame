import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const WORKSPACE_DIR = 'c:\\Troll_game';
const OUT_OG_PATH = path.join(WORKSPACE_DIR, 'assets', 'images', 'og-kalesh.png');
const PORT = 8039;
const CDP_PORT = 9265;

const HTML_TEMPLATE = `<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="UTF-8" />
  <link rel="stylesheet" href="css/fonts.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1200px;
      height: 630px;
      overflow: hidden;
      background-color: #F2EEE4;
      background-image:
        linear-gradient(to right, rgba(30, 29, 26, 0.08) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(30, 29, 26, 0.08) 1px, transparent 1px);
      background-size: 32px 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'Space Grotesk', system-ui, sans-serif;
      color: #1E1D1A;
    }
    .card {
      width: 1052px;
      height: 492px;
      background: #FFFDF8;
      border: 8px solid #1E1D1A;
      box-shadow: 16px 16px 0 #1E1D1A;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      position: relative;
      padding: 28px 40px;
    }
    .badge-row {
      position: absolute;
      top: 22px;
      left: 26px;
      right: 26px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 800;
      font-size: 15px;
    }
    .eyebrow {
      background: #1E1D1A;
      color: #F2A33A;
      padding: 6px 12px;
      letter-spacing: 0.08em;
    }
    .season-tag {
      border: 3px solid #1E1D1A;
      background: #FFD60A;
      padding: 4px 12px;
      box-shadow: 4px 4px 0 #1E1D1A;
    }
    .hero-wrap {
      margin-bottom: -14px;
      z-index: 2;
    }
    .logo-stamp {
      background: #F2A33A;
      border: 8px solid #1E1D1A;
      box-shadow: 10px 10px 0 #F04E36;
      padding: 10px 58px;
      font-size: 108px;
      font-weight: 800;
      line-height: 0.96;
      letter-spacing: 0.06em;
      transform: rotate(-1.4deg);
      text-shadow: 4px 4px 0 #FFFDF8;
    }
    .sub {
      margin-top: 32px;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 800;
      font-size: 28px;
      letter-spacing: 0.04em;
    }
    .cta {
      margin-top: 24px;
      background: #F04E36;
      color: #FFFDF8;
      border: 5px solid #1E1D1A;
      box-shadow: 6px 6px 0 #1E1D1A;
      padding: 14px 42px;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 800;
      font-size: 24px;
      letter-spacing: 0.05em;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge-row">
      <span class="eyebrow">TACTILE PAPER-INK EDITION</span>
      <span class="season-tag">SEASON 1 // 15/15 COMPLETE</span>
    </div>
    <div class="hero-wrap">
      <svg viewBox="0 0 120 92" width="120" height="92">
        <rect x="12" y="10" width="96" height="82" rx="4" fill="#1E1D1A" />
        <rect x="6" y="4" width="96" height="82" rx="4" fill="#38BDF8" stroke="#1E1D1A" stroke-width="6" />
        <path d="M22 25 L45 34 M86 25 L63 34" stroke="#1E1D1A" stroke-width="6" stroke-linecap="round" />
        <circle cx="34" cy="46" r="11" fill="#FFFFFF" stroke="#1E1D1A" stroke-width="5" />
        <circle cx="74" cy="46" r="11" fill="#FFFFFF" stroke="#1E1D1A" stroke-width="5" />
        <circle cx="36" cy="46" r="5" fill="#1E1D1A" />
        <circle cx="76" cy="46" r="5" fill="#1E1D1A" />
      </svg>
    </div>
    <div class="logo-stamp">KALESH</div>
    <p class="sub">TRUST NOBODY // 15 RAGE-BAIT CHAMBERS</p>
    <div class="cta">PLAY FREE IN BROWSER</div>
  </div>
</body>
</html>`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForEndpoint(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(100);
  }
  throw new Error('Timeout waiting for CDP');
}

function startServer() {
  const mime = { '.css': 'text/css', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const clean = (req.url || '/').split('?')[0];
    if (clean === '/og.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(HTML_TEMPLATE);
      return;
    }
    const rel = decodeURIComponent(clean).replace(/^\/+/, '');
    const abs = path.resolve(WORKSPACE_DIR, rel);
    if (!abs.startsWith(WORKSPACE_DIR) || !fs.existsSync(abs)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(abs)] || 'application/octet-stream' });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((r) => server.listen(PORT, '127.0.0.1', () => r(server)));
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kalesh-og-'));
  const server = await startServer();
  let chrome = null;
  let ws = null;

  try {
    chrome = spawn(
      CHROME_PATH,
      [
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${userDataDir}`,
        '--headless=new',
        '--no-first-run',
        '--no-default-browser-check',
        '--window-size=1200,630',
        `http://127.0.0.1:${PORT}/og.html`,
      ],
      { stdio: 'ignore' }
    );

    const targets = await waitForEndpoint(`http://127.0.0.1:${CDP_PORT}/json/list`, 15000);
    const page = targets.find((t) => t.type === 'page') || targets[0];
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    let id = 1;
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const reqId = id++;
        const handler = (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.id === reqId) {
            ws.removeEventListener('message', handler);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id: reqId, method, params }));
      });

    await call('Page.enable');
    await call('Runtime.enable');
    await call('Emulation.setDeviceMetricsOverride', {
      width: 1200,
      height: 630,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await call('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });
    await sleep(120);
    const shot = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(OUT_OG_PATH, Buffer.from(shot.data, 'base64'));
    console.log(`Generated OG card at ${OUT_OG_PATH} (${fs.statSync(OUT_OG_PATH).size} bytes)`);
  } finally {
    try { ws?.close(); } catch {}
    chrome?.kill();
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
