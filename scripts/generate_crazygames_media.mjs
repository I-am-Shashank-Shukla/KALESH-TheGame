#!/usr/bin/env node
/**
 * KALESH — CrazyGames & itch.io Submission Media Generator
 *
 * Outputs into exports/crazygames_media/:
 *   Covers (PNG, full-bleed, crisp `KALESH` title only, clear top-left 20%x30% badge zone):
 *     - kalesh_cover_landscape_1920x1080.png (1920x1080, 16:9)
 *     - kalesh_cover_portrait_800x1200.png   (800x1200, 2:3)
 *     - kalesh_cover_square_800x800.png      (800x800, 1:1)
 *     - kalesh_cover_itch_630x500.png        (630x500, itch.io)
 *   Preview Videos (MP4, 12-16s, pure 60 FPS H.264 + copyright-safe AAC audio):
 *     - kalesh_preview_landscape_16x9.mp4    (1920x1080, 16:9)
 *     - kalesh_preview_portrait_2x3.mp4      (800x1200, 2:3 dynamic camera track)
 *
 * Strictly zero Math.random(), zero ctx.filter, zero CSS filter, zero meme MP3s.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'exports', 'crazygames_media');
const TMP_DIR = path.join(OUT_DIR, '_tmp');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
});

const COVER_SPECS = Object.freeze([
  {
    id: 'landscape',
    filename: 'kalesh_cover_landscape_1920x1080.png',
    width: 1920,
    height: 1080,
  },
  {
    id: 'portrait',
    filename: 'kalesh_cover_portrait_800x1200.png',
    width: 800,
    height: 1200,
  },
  {
    id: 'square',
    filename: 'kalesh_cover_square_800x800.png',
    width: 800,
    height: 800,
  },
  {
    id: 'itch',
    filename: 'kalesh_cover_itch_630x500.png',
    width: 630,
    height: 500,
  },
]);

const LOGICAL_W = 960;
const LOGICAL_H = 540;
const TILE_PX = 32;
const SCALE_2X = 2; // 960x540 -> 1920x1080 native retina backing resolution
const PORTRAIT_CROP_W = 720; // exact 2:3 slice height 1080 -> 720x1080 -> 800x1200

async function loadPlaywright() {
  for (const pkg of ['playwright', 'playwright-core']) {
    try {
      return await import(pkg);
    } catch {
      // Fallback to workspace/local package path
    }
  }
  const localPath = path.join(ROOT_DIR, 'node_modules', 'playwright', 'index.mjs');
  if (fs.existsSync(localPath)) {
    return await import(pathToFileURL(localPath).href);
  }
  throw new Error('Playwright not found in node_modules');
}

function resolveBrowserExecutable(chromium) {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {
    // Fallback to installed desktop browser
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const relPath = cleanUrl === '/' ? 'index.html' : decodeURIComponent(cleanUrl.slice(1));
    const fullPath = path.resolve(ROOT_DIR, relPath);
    if (
      !fullPath.startsWith(ROOT_DIR) ||
      !fs.existsSync(fullPath) ||
      fs.statSync(fullPath).isDirectory()
    ) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(fullPath).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function runProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => {
      stdout += c.toString();
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString();
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited ${code}:\n${stderr.trim()}`));
    });
  });
}

async function probeMedia(filePath) {
  const { stdout } = await runProcess('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration,size',
    '-of',
    'json',
    filePath,
  ]);
  return JSON.parse(stdout);
}

/**
 * Render all 4 full-bleed Paper-Ink covers via Playwright Canvas using Space Grotesk.
 * Zero outer frames, zero extra copy beyond `KALESH`, top-left 20%x30% badge zone clear.
 */
async function generateCovers(browser, baseUrl) {
  console.log('\n[PART A] Rendering 4 Paper-Ink Covers...');
  const results = [];

  for (const spec of COVER_SPECS) {
    const ctx = await browser.newContext({
      viewport: { width: spec.width, height: spec.height },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();

    try {
      await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Space Grotesk';
    font-weight: 700;
    src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2');
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${spec.width}px; height: ${spec.height}px; overflow: hidden; background: #F2EEE4; }
  canvas { display: block; width: ${spec.width}px; height: ${spec.height}px; }
</style>
</head>
<body><canvas id="c" width="${spec.width}" height="${spec.height}"></canvas></body>
</html>`;
      await page.setContent(html, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts?.ready);

      const layoutReport = await page.evaluate((s) => {
        const canvas = document.getElementById('c');
        const g = canvas.getContext('2d');
        const W = s.width;
        const H = s.height;
        const INK = '#111111';
        const PAPER = '#F2EEE4';
        const GRID = '#DFD9CA';
        const SLAB = '#EFECE4';
        const SLAB_CRUST = '#D9D2C2';
        const CYAN = '#38BDF8';
        const RED = '#F04438';
        const EMERALD = '#10B981';
        const EMERALD_DEEP = '#065F46';
        const GOLD = '#FFD60A';

        // 1. Full-bleed warm cream graph paper backdrop (zero outer borders)
        g.fillStyle = PAPER;
        g.fillRect(0, 0, W, H);

        const gridStep = Math.max(24, Math.round(Math.min(W, H) * 0.045));
        g.strokeStyle = GRID;
        g.lineWidth = Math.max(1, W * 0.0014);
        g.beginPath();
        for (let gx = gridStep; gx < W; gx += gridStep) {
          g.moveTo(gx + 0.5, 0);
          g.lineTo(gx + 0.5, H);
        }
        for (let gy = gridStep; gy < H; gy += gridStep) {
          g.moveTo(0, gy + 0.5);
          g.lineTo(W, gy + 0.5);
        }
        g.stroke();

        // Subtle warm Paper-Ink radial halftone/comic bursts behind action center
        const burstCx = s.id === 'landscape' ? W * 0.56 : W * 0.5;
        const burstCy = s.id === 'portrait' ? H * 0.6 : H * 0.62;
        const rayCount = 28;
        const maxR = Math.hypot(W, H);
        g.save();
        for (let i = 0; i < rayCount; i++) {
          if (i % 2 !== 0) continue;
          const a0 = (i / rayCount) * Math.PI * 2 - 0.06;
          const a1 = ((i + 0.42) / rayCount) * Math.PI * 2 - 0.06;
          g.fillStyle = i % 4 === 0 ? 'rgba(255, 255, 255, 0.52)' : 'rgba(255, 214, 10, 0.09)';
          g.beginPath();
          g.moveTo(burstCx, burstCy);
          g.lineTo(burstCx + Math.cos(a0) * maxR, burstCy + Math.sin(a0) * maxR);
          g.lineTo(burstCx + Math.cos(a1) * maxR, burstCy + Math.sin(a1) * maxR);
          g.closePath();
          g.fill();
        }
        g.restore();

        // Aspect-specific layout geometry keeping top-left 30%x20% clear of title & Guddu face
        const cfg = (() => {
          if (s.id === 'landscape') {
            return {
              titleX: W * 0.635,
              titleY: H * 0.225,
              titleSize: 184,
              floorY: H * 0.755,
              pitLeft: W * 0.435,
              pitRight: W * 0.635,
              gudduX: W * 0.31,
              gudduY: H * 0.585,
              gudduSize: 224,
              doorX: W * 0.785,
              doorY: H * 0.615,
              doorScale: 2.35,
            };
          }
          if (s.id === 'portrait') {
            return {
              titleX: W * 0.5,
              titleY: H * 0.285, // clears top 20% (240px) incl. ink outline while filling upper sky nicely
              titleSize: 154,
              floorY: H * 0.78,
              pitLeft: W * 0.14,
              pitRight: W * 0.59,
              gudduX: W * 0.31,
              gudduY: H * 0.55,
              gudduSize: 214,
              doorX: W * 0.76,
              doorY: H * 0.66,
              doorScale: 2.02,
            };
          }
          if (s.id === 'square') {
            return {
              titleX: W * 0.5,
              titleY: H * 0.305, // clears top 20% (160px) incl. ink outline
              titleSize: 144,
              floorY: H * 0.78,
              pitLeft: W * 0.29,
              pitRight: W * 0.63,
              gudduX: W * 0.265,
              gudduY: H * 0.605,
              gudduSize: 164,
              doorX: W * 0.78,
              doorY: H * 0.635,
              doorScale: 1.8,
            };
          }
          return {
            // itch 630x500
            titleX: W * 0.5,
            titleY: H * 0.325,
            titleSize: 108,
            floorY: H * 0.775,
            pitLeft: W * 0.29,
            pitRight: W * 0.635,
            gudduX: W * 0.26,
            gudduY: H * 0.61,
            gudduSize: 112,
            doorX: W * 0.78,
            doorY: H * 0.63,
            doorScale: 1.24,
          };
        })();

        const strokeScale = Math.max(2.2, cfg.gudduSize / 46);

        // 2. Floor slabs with central trapdoor pit + vermilion jagged spikes
        const fy = cfg.floorY;
        const fh = H - fy + 16;
        const leftW = cfg.pitLeft;
        const rightX = cfg.pitRight;
        const rightW = W - rightX + 16;

        // Pit back recess shadow
        g.fillStyle = '#D7D0C0';
        g.fillRect(leftW - 4, fy + 10, rightX - leftW + 8, fh);

        // Vermilion spikes inside split pit
        const spikeH = Math.round((H - fy) * 0.56);
        const spikeY = H - spikeH + 2;
        const spikeSpan = rightX - leftW;
        const spikeCount = s.id === 'portrait' ? 5 : 4;
        const toothW = spikeSpan / spikeCount;

        g.save();
        g.fillStyle = INK;
        g.beginPath();
        for (let i = 0; i < spikeCount; i++) {
          const sx = leftW + i * toothW + 6;
          g.moveTo(sx, spikeY + spikeH + 4);
          g.lineTo(sx + toothW * 0.5, spikeY + 6);
          g.lineTo(sx + toothW, spikeY + spikeH + 4);
        }
        g.closePath();
        g.fill();

        g.fillStyle = RED;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(4, strokeScale * 1.45);
        g.lineJoin = 'round';
        g.beginPath();
        for (let i = 0; i < spikeCount; i++) {
          const sx = leftW + i * toothW;
          g.moveTo(sx, spikeY + spikeH);
          g.lineTo(sx + toothW * 0.5, spikeY);
          g.lineTo(sx + toothW, spikeY + spikeH);
        }
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();

        // Broken falling trapdoor slab tilting cleanly above left edge of spike pit
        g.save();
        g.translate(leftW + spikeSpan * 0.19, fy + 16);
        g.rotate(0.35);
        const brkW = spikeSpan * 0.33;
        const brkH = Math.max(24, fh * 0.17);
        g.fillStyle = INK;
        g.fillRect(-brkW * 0.5 + 5, -brkH * 0.5 + 5, brkW, brkH);
        g.fillStyle = SLAB;
        g.strokeStyle = INK;
        g.lineWidth = strokeScale * 1.25;
        g.fillRect(-brkW * 0.5, -brkH * 0.5, brkW, brkH);
        g.fillStyle = GOLD;
        g.fillRect(-brkW * 0.5, -brkH * 0.5, brkW, Math.max(7, brkH * 0.24));
        g.strokeRect(-brkW * 0.5, -brkH * 0.5, brkW, brkH);
        g.restore();

        // Draw crisp Paper-Ink floor blocks (left & right)
        const drawFloorSlab = (x, y, w, h) => {
          g.save();
          g.fillStyle = INK;
          g.fillRect(x, y + 6, w, h);
          g.fillStyle = SLAB;
          g.fillRect(x, y, w, h);
          g.fillStyle = SLAB_CRUST;
          g.fillRect(x, y, w, Math.max(10, Math.round(W * 0.01)));
          // Vertical tile draft seams
          g.strokeStyle = 'rgba(17, 17, 17, 0.1)';
          g.lineWidth = Math.max(1.5, strokeScale * 0.35);
          g.beginPath();
          for (let tx = x + gridStep; tx < x + w; tx += gridStep) {
            g.moveTo(tx, y + 12);
            g.lineTo(tx, y + h);
          }
          g.stroke();
          g.strokeStyle = INK;
          g.lineWidth = Math.max(5, strokeScale * 1.5);
          g.strokeRect(x, y, w, h);
          g.restore();
        };
        drawFloorSlab(-10, fy, leftW + 10, fh);
        drawFloorSlab(rightX, fy, rightW, fh);

        // 3. Fleeing Legged Emerald Exit Door (zero "EXIT" text on cover)
        g.save();
        g.translate(cfg.doorX, cfg.doorY);
        const ds = cfg.doorScale;
        const dw = 56 * ds;
        const dh = 82 * ds;

        // Motion dust puffs behind fleeing door
        const dustSpecs = [
          { dx: -dw * 0.72, dy: dh * 0.56, r: 11 * ds },
          { dx: -dw * 0.96, dy: dh * 0.44, r: 15 * ds },
          { dx: -dw * 1.24, dy: dh * 0.56, r: 9 * ds },
        ];
        for (const p of dustSpecs) {
          g.fillStyle = '#E5E0D5';
          g.strokeStyle = INK;
          g.lineWidth = Math.max(2.5, ds * 2.1);
          g.beginPath();
          g.arc(p.dx, p.dy, p.r, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }

        // Comic speed streaks behind fleeing door
        g.strokeStyle = INK;
        g.lineWidth = Math.max(3, ds * 2.6);
        g.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          const sy = k * 24 * ds;
          g.beginPath();
          g.moveTo(-dw * 0.72, sy);
          g.lineTo(-dw * 1.18 - Math.abs(k) * 14 * ds, sy);
          g.stroke();
        }

        // Bendy running cartoon legs & sneakers under tilted fleeing door
        g.lineWidth = Math.max(4, ds * 3.8);
        // Back leg bent left
        g.beginPath();
        g.moveTo(-12 * ds, dh * 0.4);
        g.lineTo(-26 * ds, dh * 0.62);
        g.lineTo(-42 * ds, dh * 0.56);
        g.stroke();
        // Back sneaker
        g.fillStyle = RED;
        g.beginPath();
        g.ellipse(-44 * ds, dh * 0.58, 12 * ds, 7 * ds, -0.35, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        // Front leg striding right
        g.beginPath();
        g.moveTo(12 * ds, dh * 0.4);
        g.lineTo(30 * ds, dh * 0.6);
        g.lineTo(44 * ds, dh * 0.52);
        g.stroke();
        g.fillStyle = RED;
        g.beginPath();
        g.ellipse(48 * ds, dh * 0.52, 13 * ds, 7.5 * ds, 0.25, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        // Tilt door forward as it sprints right
        g.rotate(0.14);

        // Hard offset shadow
        g.fillStyle = INK;
        g.beginPath();
        g.roundRect(-dw * 0.5 + 6 * ds, -dh * 0.5 + 6 * ds, dw, dh, [10 * ds, 10 * ds, 0, 0]);
        g.fill();

        // Emerald door frame + deep inner arch + gold knob
        g.fillStyle = EMERALD;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(4, ds * 3.2);
        g.beginPath();
        g.roundRect(-dw * 0.5, -dh * 0.5, dw, dh, [10 * ds, 10 * ds, 0, 0]);
        g.fill();
        g.stroke();

        g.fillStyle = EMERALD_DEEP;
        g.beginPath();
        g.roundRect(-dw * 0.36, -dh * 0.38, dw * 0.72, dh * 0.8, [6 * ds, 6 * ds, 0, 0]);
        g.fill();

        // Panicked cartoon eyes on upper door panel (universal readable gag without any words)
        for (const side of [-1, 1]) {
          const ex = side * 10 * ds;
          const ey = -dh * 0.14;
          g.fillStyle = '#FFFFFF';
          g.strokeStyle = INK;
          g.lineWidth = Math.max(2.5, ds * 2.2);
          g.beginPath();
          g.ellipse(ex, ey, 7.5 * ds, 9.5 * ds, 0, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          // Tiny scared pupil looking back at Guddu
          g.fillStyle = INK;
          g.beginPath();
          g.arc(ex - 2.6 * ds, ey + 1.2 * ds, 2.8 * ds, 0, Math.PI * 2);
          g.fill();
        }

        // Gold doorknob
        g.fillStyle = GOLD;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(2.5, ds * 2.1);
        g.beginPath();
        g.arc(dw * 0.28, dh * 0.08, 4.5 * ds, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        // Flying sweat drop above panicked door
        g.fillStyle = CYAN;
        g.beginPath();
        g.moveTo(dw * 0.48, -dh * 0.58);
        g.quadraticCurveTo(dw * 0.62, -dh * 0.42, dw * 0.48, -dh * 0.36);
        g.quadraticCurveTo(dw * 0.34, -dh * 0.42, dw * 0.48, -dh * 0.58);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();

        // 4. Giant Heroic/Furious Guddu Mid-Leap Pose
        g.save();
        g.translate(cfg.gudduX, cfg.gudduY);
        const gs = cfg.gudduSize;
        const gw = gs;
        const gh = Math.round(gs * 1.12);
        const u = gs / 28; // scale matching js/player.js (w=28, h=34)

        // Motion streaks trailing behind Guddu
        g.strokeStyle = INK;
        g.lineWidth = Math.max(3, u * 1.2);
        g.lineCap = 'round';
        for (const offY of [-gh * 0.32, -gh * 0.04, gh * 0.24]) {
          g.beginPath();
          g.moveTo(-gw * 0.72, offY);
          g.lineTo(-gw * 1.05 - Math.abs(offY) * 0.25, offY + 12);
          g.stroke();
        }

        g.rotate(-0.14);

        // Ink shadow
        g.fillStyle = INK;
        g.beginPath();
        g.roundRect(-gw * 0.5 + 4.5 * u, -gh * 0.5 + 4.5 * u, gw, gh, 6 * u);
        g.fill();

        // Cyan Paper-Ink Hero Body (100% authentic square silhouette matching Player.drawCharacter)
        g.fillStyle = CYAN;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(5, 3 * u);
        g.beginPath();
        g.roundRect(-gw * 0.5, -gh * 0.5, gw, gh, 5.5 * u);
        g.fill();
        g.stroke();

        // Top gloss rim
        g.fillStyle = 'rgba(255, 255, 255, 0.32)';
        g.beginPath();
        g.roundRect(-gw * 0.42, -gh * 0.44, gw * 0.84, 5.5 * u, 3 * u);
        g.fill();

        // Eyes (tracking door cleanly, locked right)
        const eyeY = -gh * 0.5 + 12 * u;
        const lEyeX = -4.2 * u;
        const rEyeX = 6.8 * u;
        const eyeR = 3.9 * u;
        for (const ex of [lEyeX, rEyeX]) {
          g.fillStyle = '#FFFFFF';
          g.strokeStyle = INK;
          g.lineWidth = Math.max(3, 1.9 * u);
          g.beginPath();
          g.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
          g.fill();
          g.stroke();

          g.fillStyle = INK;
          g.beginPath();
          g.arc(ex + 1.3 * u, eyeY + 0.2 * u, 1.8 * u, 0, Math.PI * 2);
          g.fill();
        }

        // Thick furious comic eyebrows
        g.strokeStyle = INK;
        g.lineWidth = Math.max(4, 2.7 * u);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(lEyeX - 4.5 * u, eyeY - 7.8 * u);
        g.lineTo(lEyeX + 3.8 * u, eyeY - 3.6 * u);
        g.moveTo(rEyeX + 4.5 * u, eyeY - 7.8 * u);
        g.lineTo(rEyeX - 3.6 * u, eyeY - 3.6 * u);
        g.stroke();

        // Expressive shouting / gritted teeth mouth
        const mouthY = -gh * 0.5 + 22 * u;
        g.fillStyle = '#FFFFFF';
        g.strokeStyle = INK;
        g.lineWidth = Math.max(3, 2 * u);
        g.beginPath();
        g.roundRect(-4.8 * u, mouthY, 12.2 * u, 5.4 * u, 2.2 * u);
        g.fill();
        g.stroke();
        // Teeth seam
        g.beginPath();
        g.moveTo(-4.4 * u, mouthY + 2.7 * u);
        g.lineTo(7 * u, mouthY + 2.7 * u);
        g.stroke();

        // Comic shock anger mark "!" cleanly beside shoulder (zero collision with title)
        g.fillStyle = RED;
        g.strokeStyle = INK;
        g.lineWidth = Math.max(2.5, 1.6 * u);
        g.save();
        g.translate(gw * 0.64, -gh * 0.22);
        g.rotate(0.24);
        g.beginPath();
        g.roundRect(-2.2 * u, -10 * u, 4.4 * u, 9 * u, 1.8 * u);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(0, 1.8 * u, 2.2 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.restore();

        const gudduTop = cfg.gudduY - gh * 0.5;
        const gudduLeft = cfg.gudduX - gw * 0.5;
        g.restore();

        // 5. Giant Bold Title ONLY: "KALESH"
        g.save();
        g.translate(cfg.titleX, cfg.titleY);
        g.rotate(-0.025);
        g.font = `700 ${cfg.titleSize}px "Space Grotesk", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';

        const metrics = g.measureText('KALESH');
        const tw = metrics.width;
        const th = cfg.titleSize * 0.92;
        const shadowOff = Math.max(6, Math.round(cfg.titleSize * 0.068));

        // Layer 1: Hard black comic offset shadow
        g.lineJoin = 'round';
        g.miterLimit = 2;
        g.strokeStyle = INK;
        g.fillStyle = INK;
        g.lineWidth = Math.max(10, Math.round(cfg.titleSize * 0.145));
        g.strokeText('KALESH', shadowOff * 1.45, shadowOff * 1.45);
        g.fillText('KALESH', shadowOff * 1.45, shadowOff * 1.45);

        // Layer 2: Crisp vermilion accent mid-extrusion
        g.strokeStyle = RED;
        g.fillStyle = RED;
        g.lineWidth = Math.max(9, Math.round(cfg.titleSize * 0.13));
        g.strokeText('KALESH', shadowOff * 0.65, shadowOff * 0.65);
        g.fillText('KALESH', shadowOff * 0.65, shadowOff * 0.65);

        // Layer 3: Thick ink outline + punchy Canary Gold fill
        g.strokeStyle = INK;
        g.lineWidth = Math.max(9, Math.round(cfg.titleSize * 0.135));
        g.strokeText('KALESH', 0, 0);
        g.fillStyle = GOLD;
        g.fillText('KALESH', 0, 0);
        g.restore();

        const pad = Math.round(cfg.titleSize * 0.15);
        const badgeBox = { x: 0, y: 0, w: W * 0.3, h: H * 0.2 };
        const titleBox = {
          x: cfg.titleX - tw * 0.5 - pad,
          y: cfg.titleY - th * 0.44 - pad * 0.7,
          w: tw + pad * 2,
          h: th * 0.88 + pad * 1.6,
        };
        const faceBox = {
          x: gudduLeft,
          y: gudduTop,
          w: gw,
          h: gh * 0.65,
        };
        const overlapsBadge = (b) =>
          b.x < badgeBox.w && b.y < badgeBox.h && b.x + b.w > 0 && b.y + b.h > 0;

        return {
          titleBox: {
            x: Math.round(titleBox.x),
            y: Math.round(titleBox.y),
            w: Math.round(titleBox.w),
            h: Math.round(titleBox.h),
          },
          faceBox: {
            x: Math.round(faceBox.x),
            y: Math.round(faceBox.y),
            w: Math.round(faceBox.w),
            h: Math.round(faceBox.h),
          },
          badgeZone: { w: Math.round(badgeBox.w), h: Math.round(badgeBox.h) },
          titleOverlapsBadge: overlapsBadge(titleBox),
          faceOverlapsBadge: overlapsBadge(faceBox),
        };
      }, spec);

      if (layoutReport.titleOverlapsBadge || layoutReport.faceOverlapsBadge) {
        throw new Error(
          `Cover ${spec.filename} violates top-left 20%x30% badge zone: ${JSON.stringify(layoutReport)}`
        );
      }

      const outPath = path.join(OUT_DIR, spec.filename);
      await page.screenshot({ path: outPath, type: 'png' });
      const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
      console.log(
        `  ✓ ${spec.filename} (${spec.width}x${spec.height}, ${sizeKb} KB) | safeZone=OK`
      );
      results.push({ ...spec, outPath, sizeBytes: fs.statSync(outPath).size, layoutReport });
    } finally {
      await ctx.close();
    }
  }

  return results;
}

/** Write a single PNG base64 frame buffer into an FFmpeg stdin stream cleanly with backpressure. */
function writeStreamBuffer(stream, buf) {
  return new Promise((resolve, reject) => {
    const onErr = (err) => reject(err);
    stream.once('error', onErr);
    const ok = stream.write(buf, () => {
      stream.removeListener('error', onErr);
      resolve();
    });
    if (!ok) {
      stream.once('drain', () => {
        stream.removeListener('error', onErr);
        resolve();
      });
    }
  });
}

function startFfmpegPipeEncoder(outPath, width, height) {
  const args = [
    '-y',
    '-f',
    'image2pipe',
    '-vcodec',
    'png',
    '-r',
    '60',
    '-i',
    'pipe:0',
    '-vf',
    `scale=${width}:${height}:flags=lanczos`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '60',
    '-fps_mode',
    'cfr',
    '-crf',
    '19',
    '-movflags',
    '+faststart',
    '-an',
    outPath,
  ];
  const proc = spawn('ffmpeg', args, { windowsHide: true });
  let stderr = '';
  proc.stderr.on('data', (c) => {
    stderr += c.toString();
  });
  const donePromise = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code} for ${outPath}:\n${stderr.trim()}`));
    });
  });
  return { proc, donePromise };
}

/** Mix delayed royalty-free SFX events into an AAC audio track and mux onto `videoOnlyMp4`. */
async function muxRoyaltyFreeAudio(videoOnlyMp4, outFinalMp4, durationSec, cues) {
  const validCues = cues.filter((c) => fs.existsSync(c.path));
  const inputs = ['-y', '-i', videoOnlyMp4];
  for (const cue of validCues) {
    inputs.push('-i', cue.path);
  }

  const filterParts = [];
  filterParts.push(
    `anullsrc=channel_layout=stereo:sample_rate=48000:d=${durationSec.toFixed(3)}[base]`
  );

  const mixInputs = ['[base]'];
  validCues.forEach((cue, idx) => {
    const inIdx = idx + 1;
    const delayMs = Math.max(0, Math.round(cue.delaySec * 1000));
    const maxDur = Math.max(0.2, Math.min(cue.maxDurSec ?? 2.2, durationSec - cue.delaySec));
    const fadeStart = Math.max(0.05, maxDur - 0.14);
    const label = `[s${idx}]`;
    const gain = cue.gain ?? 0.9;
    filterParts.push(
      `[${inIdx}:a]aformat=channel_layouts=stereo:sample_rates=48000,atrim=0:${maxDur.toFixed(
        3
      )},afade=t=out:st=${fadeStart.toFixed(3)}:d=0.14,volume=${gain.toFixed(
        2
      )},adelay=${delayMs}|${delayMs}${label}`
    );
    mixInputs.push(label);
  });

  filterParts.push(
    `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0,alimiter=limit=0.95[aout]`
  );

  await runProcess('ffmpeg', [
    ...inputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '0:v',
    '-map',
    '[aout]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-shortest',
    outFinalMp4,
  ]);
}

/**
 * Capture 3 pure-gameplay comedy trap sequences frame-by-tick at pure 60 FPS:
 *   1. LVL 02 (`free_trial`): Shy Door sprints away + pop-up spike bonk (~4.7s)
 *   2. LVL 02 (`free_trial`): Sliding floor shifts out mid-jump (~3.7s)
 *   3. LVL 26 (`chai_break`): Tea Express dock -> flashy fake VIP Exit cardboard trap (~4.8s)
 * Total: ~13.2s (within 12-16s, zero text overlays/bars/cursors/menus, copyright-safe SFX).
 */
async function generatePreviewVideos(browser, baseUrl) {
  console.log('\n[PART B] Capturing Pure-Gameplay 60 FPS Preview Videos...');

  const ctx = await browser.newContext({
    viewport: { width: LOGICAL_W, height: LOGICAL_H },
    deviceScaleFactor: SCALE_2X,
    hasTouch: false,
    isMobile: false,
  });
  const page = await ctx.newPage();

  const rawLandMp4 = path.join(TMP_DIR, 'landscape_video_only.mp4');
  const rawPortMp4 = path.join(TMP_DIR, 'portrait_video_only.mp4');
  const outLandMp4 = path.join(OUT_DIR, 'kalesh_preview_landscape_16x9.mp4');
  const outPortMp4 = path.join(OUT_DIR, 'kalesh_preview_portrait_2x3.mp4');

  const encLand = startFfmpegPipeEncoder(rawLandMp4, 1920, 1080);
  const encPort = startFfmpegPipeEncoder(rawPortMp4, 800, 1200);

  let totalCapturedFrames = 0;
  const audioCues = [];

  const sfxPath = (name) => path.join(ROOT_DIR, 'assets', 'sounds', `${name}.mp3`);

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({
      content: `
        #top-hud, #controls-hint, #touch-controls, #title-screen,
        #level-drawer, #roast-popover, #level-banner, #kalesh-toast,
        #ink-flash-overlay, #settings-modal, #intro-skip-btn {
          display: none !important;
          opacity: 0 !important;
          visibility: hidden !important;
        }
        * { cursor: none !important; }
      `,
    });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), null, {
      timeout: 15000,
    });

    // Helper installed inside browser page for crisp 1-tick simulation + dual-canvas PNG export
    await page.evaluate(
      ({ portW, portH, cropW, cropH }) => {
        const portCanvas = document.createElement('canvas');
        portCanvas.width = portW;
        portCanvas.height = portH;
        const portCtx = portCanvas.getContext('2d');

        let smoothCamX = 0;
        let camInit = false;

        window.__mediaHarness = {
          prepareLevel(slug) {
            const { input, ui, audio, levelManager, renderer, feverMetaTrolls } = window.__engine;
            // Freeze background requestAnimationFrame loop so only explicit deterministic ticks advance physics
            window.__bots.onBusyChange?.(true);
            input?.clearAll?.();
            audio?.setMuted?.(true);
            ui?.hideTitleScreen?.();
            ui?.setDrawerOpen?.(false);
            ui?.hideClearBanner?.();
            levelManager.loadBySlug(slug);
            renderer?.resetCameraInstant?.();
            feverMetaTrolls?.reset?.();
            camInit = false;
          },

          stepTick(keys = [], capture = true, targetCamXLogical = null) {
            const { input, renderer, levelManager, feverMetaTrolls } = window.__engine;
            const actions = Array.isArray(keys) ? keys : keys ? [keys] : [];
            input.setVirtualKeys(actions);

            window.__bots.stepSimulation(1 / 60);

            // Pure gameplay rules: remove overlay text captions, skip hints, and comic bars
            renderer.roastBubble = null;
            renderer.skipPromptText = '';
            renderer.grayscaleFactor = 0;
            renderer.targetGrayscale = 0;
            feverMetaTrolls?.reset?.();

            const lv = levelManager.level;
            const p = levelManager.player;
            const lvState = lv?.getLevelState?.() || null;

            if (!capture) {
              return {
                state: levelManager.state,
                x_t: p.x / 32,
                y_t: (440 - (p.y + p.h)) / 32,
                grounded: p.grounded,
                lvState,
              };
            }

            levelManager.render();

            const gameCanvas = document.getElementById('game-canvas');
            const desiredCenterX =
              targetCamXLogical !== null
                ? targetCamXLogical
                : p.x + p.w * 0.5 + 48;
            const maxCropLogical = gameCanvas.width / 2 - cropW / 2;
            const targetLeft2x = Math.max(
              0,
              Math.min(maxCropLogical * 2, (desiredCenterX - cropW / 4) * 2)
            );
            if (!camInit) {
              smoothCamX = targetLeft2x;
              camInit = true;
            } else {
              smoothCamX += (targetLeft2x - smoothCamX) * 0.14;
            }

            portCtx.imageSmoothingEnabled = true;
            portCtx.imageSmoothingQuality = 'high';
            portCtx.drawImage(
              gameCanvas,
              Math.round(smoothCamX),
              0,
              cropW,
              cropH,
              0,
              0,
              portW,
              portH
            );

            const lB64 = gameCanvas.toDataURL('image/png').split(',')[1];
            const pB64 = portCanvas.toDataURL('image/png').split(',')[1];

            return {
              state: levelManager.state,
              x_t: p.x / 32,
              y_t: (440 - (p.y + p.h)) / 32,
              grounded: p.grounded,
              lvState,
              lB64,
              pB64,
            };
          },
        };
      },
      { portW: 800, portH: 1200, cropW: PORTRAIT_CROP_W, cropH: 1080 }
    );

    const recordStep = async (keys, capture = true, targetCamXLogical = null) => {
      const snap = await page.evaluate(
        ({ k, cap, cam }) => window.__mediaHarness.stepTick(k, cap, cam),
        { k: keys, cap: capture, cam: targetCamXLogical }
      );
      if (capture) {
        const lBuf = Buffer.from(snap.lB64, 'base64');
        const pBuf = Buffer.from(snap.pB64, 'base64');
        await Promise.all([
          writeStreamBuffer(encLand.proc.stdin, lBuf),
          writeStreamBuffer(encPort.proc.stdin, pBuf),
        ]);
        totalCapturedFrames += 1;
      }
      return snap;
    };

    const addCue = (soundName, atFrame, maxDurSec = 1.5, gain = 0.9) => {
      audioCues.push({
        name: soundName,
        path: sfxPath(soundName),
        delaySec: Number((atFrame / 60).toFixed(4)),
        maxDurSec,
        gain,
      });
    };

    // ─── CLIP 1: LVL 02 (`free_trial`) — Shy Exit Door + Pop-Up Spike (~2.8s) ─
    console.log('  • Recording Clip 1: LVL 02 Shy Exit Door betrayal...');
    await page.evaluate(() => window.__mediaHarness.prepareLevel('free_trial'));
    let doorSfxAdded = false;
    let clip1DieFrame = null;

    // Approach GAP_1 and jump cleanly onto sliding landing (matching bharosaClearGap1)
    let gap1TookOff = false;
    for (let i = 0; i < 120; i++) {
      const s = await recordStep(['right'], true);
      if (s.x_t >= 8.35) {
        gap1TookOff = true;
        break;
      }
    }
    if (!gap1TookOff) throw new Error('Clip 1 failed to reach GAP_1 takeoff');
    for (let i = 0; i < 18; i++) await recordStep(['right', 'jump'], true);
    let landedMid = false;
    for (let i = 0; i < 100; i++) {
      const s = await recordStep(['right'], true);
      if (s.state !== 'PLAYING') throw new Error(`Clip 1 died prematurely during GAP_1: ${s.state}`);
      if (s.grounded && s.x_t >= 12.6) {
        landedMid = true;
        break;
      }
    }
    if (!landedMid) throw new Error('Clip 1 failed to land cleanly past GAP_1');

    // Sprint straight at innocent Exit Door -> Door bolts -> Spike bonks Guddu!
    for (let i = 0; i < 170; i++) {
      const camBias = doorSfxAdded ? 730 : null;
      const s = await recordStep(['right'], true, camBias);
      if (!doorSfxAdded && s.lvState?.doorRan) {
        doorSfxAdded = true;
        addCue('cartoon_tiptoe', totalCapturedFrames, 0.85, 0.95);
        addCue('click', totalCapturedFrames + 4, 0.25, 0.7);
      }
      if (s.state !== 'PLAYING') {
        clip1DieFrame = totalCapturedFrames;
        addCue('bonk', clip1DieFrame, 0.7, 1.0);
        break;
      }
    }
    if (clip1DieFrame === null) throw new Error('Clip 1 failed to trigger shy door death');
    for (let i = 0; i < 45; i++) {
      await recordStep([], true, 730);
    }
    console.log(`    ✓ Clip 1 complete (cumulative frames=${totalCapturedFrames})`);

    // ─── CLIP 2: LVL 02 (`free_trial`) — Sliding Floor Pit Betrayal (~1.9s) ─
    console.log('  • Recording Clip 2: LVL 02 Sliding Floor betrayal...');
    await page.evaluate(() => window.__mediaHarness.prepareLevel('free_trial'));
    let slideSfxAdded = false;
    let clip2DieFrame = null;

    let reachedSlideJump = false;
    for (let i = 0; i < 120; i++) {
      const s = await recordStep(['right'], true);
      if (s.x_t >= 7.2) {
        reachedSlideJump = true;
        break;
      }
    }
    if (!reachedSlideJump) throw new Error('Clip 2 failed to reach jump spot');
    for (let i = 0; i < 4; i++) {
      const s = await recordStep(['right', 'jump'], true);
      if (!slideSfxAdded && s.lvState?.floorSlid) {
        slideSfxAdded = true;
        addCue('cartoon_tiptoe', totalCapturedFrames, 0.65, 0.9);
      }
    }
    for (let i = 0; i < 120; i++) {
      const s = await recordStep([], true, 355);
      if (!slideSfxAdded && s.lvState?.floorSlid) {
        slideSfxAdded = true;
        addCue('cartoon_tiptoe', totalCapturedFrames, 0.65, 0.9);
      }
      if (s.state !== 'PLAYING') {
        clip2DieFrame = totalCapturedFrames;
        addCue('goofy_clown_horn', clip2DieFrame, 1.05, 0.95);
        break;
      }
    }
    if (clip2DieFrame === null) throw new Error('Clip 2 failed to trigger floor slide death');
    for (let i = 0; i < 45; i++) {
      await recordStep([], true, 355);
    }
    console.log(`    ✓ Clip 2 complete (cumulative frames=${totalCapturedFrames})`);

    // ─── CLIP 3: LVL 26 (`chai_break`) — Garam Chai Kettle Spill (~2.3s) ─
    console.log('  • Recording Clip 3: LVL 26 Garam Chai Kettle betrayal...');
    await page.evaluate(() => window.__mediaHarness.prepareLevel('chai_break'));
    let kettleWarnCue = false;
    let kettlePourCue = false;
    let clip3DieFrame = null;

    for (let i = 0; i < 90; i++) {
      const s = await recordStep(['right'], true, 225);
      if (!kettleWarnCue && s.lvState?.kettlePhase === 'warning') {
        kettleWarnCue = true;
        addCue('cartoon_tiptoe', totalCapturedFrames, 0.6, 0.85);
      }
      if (s.x_t >= 5.1) break;
    }
    for (let i = 0; i < 12; i++) {
      const s = await recordStep([], true, 225);
      if (!kettleWarnCue && s.lvState?.kettlePhase === 'warning') {
        kettleWarnCue = true;
        addCue('cartoon_tiptoe', totalCapturedFrames, 0.6, 0.85);
      }
    }
    let walkedIntoPour = false;
    for (let i = 0; i < 90; i++) {
      const s = await recordStep(walkedIntoPour ? [] : ['right'], true, 225);
      if (!walkedIntoPour && s.x_t >= 6.8) walkedIntoPour = true;
      if (!kettlePourCue && s.lvState?.kettlePhase === 'pouring') {
        kettlePourCue = true;
        addCue('paint_bucket_splash', totalCapturedFrames, 0.9, 0.95);
      }
      if (s.state !== 'PLAYING') {
        clip3DieFrame = totalCapturedFrames;
        addCue('bonk', clip3DieFrame, 0.6, 0.9);
        break;
      }
    }
    if (clip3DieFrame === null) throw new Error('Clip 3 failed to trigger Garam Chai death');
    for (let i = 0; i < 42; i++) {
      await recordStep([], true, 225);
    }
    console.log(`    ✓ Clip 3 complete (cumulative frames=${totalCapturedFrames})`);

    // ─── CLIP 4: LVL 26 (`chai_break`) — Tea Express + Fake VIP Cardboard Exit (~5.5s) ─
    console.log('  • Recording Clip 4: LVL 26 Tea Express -> Fake VIP Cardboard Exit...');
    await page.evaluate(() => window.__mediaHarness.prepareLevel('chai_break'));

    // Fast-forward cleanly past Kettle pour until kettlePhase === 'done'
    for (let i = 0; i < 120; i++) {
      const s = await recordStep(['right'], false);
      if (s.x_t >= 5.1) break;
    }
    for (let i = 0; i < 160; i++) {
      const s = await recordStep([], false);
      if (s.lvState?.kettlePhase === 'done') break;
    }

    // Start capturing right as Guddu sprints onto CHAI EXPRESS -> Tea Break -> VIP Cardboard Betrayal!
    let ontoFerry = false;
    for (let i = 0; i < 140; i++) {
      const s = await recordStep(['right'], true);
      if (s.x_t >= 11.4) {
        ontoFerry = true;
        break;
      }
    }
    if (!ontoFerry) throw new Error('Clip 4 failed to board Chai Express');

    let breakSfxAdded = false;
    let dockedRight = false;
    for (let i = 0; i < 240; i++) {
      const s = await recordStep([], true);
      if (!breakSfxAdded && s.lvState?.ferryPhase === 'break') {
        breakSfxAdded = true;
        addCue('goofy_clown_horn', totalCapturedFrames, 0.65, 0.8);
      }
      if (s.lvState?.ferryPhase === 'docked_right') {
        dockedRight = true;
        break;
      }
    }
    if (!dockedRight) throw new Error('Clip 4 failed to dock Chai Express');

    let vipSfxAdded = false;
    let clip4DieFrame = null;
    for (let i = 0; i < 180; i++) {
      const s = await recordStep(['right'], true, 735);
      if (!vipSfxAdded && s.lvState?.vipTriggered) {
        vipSfxAdded = true;
        addCue('goofy_clown_horn', totalCapturedFrames, 0.75, 0.95);
      }
      if (s.state !== 'PLAYING') {
        clip4DieFrame = totalCapturedFrames;
        addCue('sarcastic_claps', clip4DieFrame + 6, 1.35, 0.95);
        break;
      }
    }
    if (clip4DieFrame === null) throw new Error('Clip 4 failed to trigger VIP cardboard death');

    for (let i = 0; i < 42; i++) {
      await recordStep([], true, 735);
    }
    console.log(`    ✓ Clip 4 complete (cumulative frames=${totalCapturedFrames})`);

    // ─── CLIP 5: LVL 02 (`free_trial`) — Revenge Clean Jump Over Shy Spike -> WIN! (~2.9s) ─
    console.log('  • Recording Clip 5: LVL 02 Revenge Clear into real Exit Door...');
    await page.evaluate(() => window.__mediaHarness.prepareLevel('free_trial'));
    for (let i = 0; i < 120; i++) {
      const s = await recordStep(['right'], true);
      if (s.x_t >= 8.35) break;
    }
    for (let i = 0; i < 18; i++) await recordStep(['right', 'jump'], true);
    for (let i = 0; i < 100; i++) {
      const s = await recordStep(['right'], true);
      if (s.grounded && s.x_t >= 12.6) break;
    }
    for (let i = 0; i < 120; i++) {
      const s = await recordStep(['right'], true);
      if (s.lvState?.doorRan && i === 0) break;
      if (s.x_t >= 20.6) break;
    }
    for (let i = 0; i < 6; i++) await recordStep(['right', 'jump'], true, 750);
    let winHit = false;
    for (let i = 0; i < 140; i++) {
      const s = await recordStep(['right'], true, 750);
      if (s.state !== 'PLAYING') {
        winHit = true;
        addCue('vault_unlock_clank', totalCapturedFrames, 0.8, 0.95);
        addCue('sarcastic_claps', totalCapturedFrames + 4, 1.35, 0.9);
        break;
      }
    }
    if (!winHit) throw new Error('Clip 5 failed to reach Exit Door clear');
    const finalTail = Math.max(36, 760 - totalCapturedFrames);
    for (let i = 0; i < finalTail; i++) {
      await recordStep([], true, 750);
    }
    console.log(`    ✓ Clip 5 complete (cumulative frames=${totalCapturedFrames})`);

    const totalDurSec = Number((totalCapturedFrames / 60).toFixed(3));
    console.log(
      `  • Captured ${totalCapturedFrames} frames (${totalDurSec}s @ 60 FPS) across 3 clips.`
    );
    console.log(
      `  • Synced ${audioCues.length} royalty-free SFX cues: ${audioCues
        .map((c) => `${c.name}@${c.delaySec}s`)
        .join(', ')}`
    );

    encLand.proc.stdin.end();
    encPort.proc.stdin.end();
    await Promise.all([encLand.donePromise, encPort.donePromise]);

    console.log('  • Muxing AAC audio track into 1920x1080 & 800x1200 MP4s...');
    await muxRoyaltyFreeAudio(rawLandMp4, outLandMp4, totalDurSec, audioCues);
    await muxRoyaltyFreeAudio(rawPortMp4, outPortMp4, totalDurSec, audioCues);

    return { outLandMp4, outPortMp4, totalCapturedFrames, totalDurSec, audioCues };
  } finally {
    try {
      encLand.proc.stdin.end();
    } catch {}
    try {
      encPort.proc.stdin.end();
    } catch {}
    await Promise.allSettled([encLand.donePromise, encPort.donePromise]);
    await ctx.close();
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(TMP_DIR)) fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable(chromium);
  const server = await startStaticServer();
  let browser;

  try {
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox'],
    });

    const covers = await generateCovers(browser, server.url);
    const videos = await generatePreviewVideos(browser, server.url);

    console.log('\n[PART C] Probing Exported Media Outputs via ffprobe...');
    for (const c of covers) {
      const info = await probeMedia(c.outPath);
      const stream = info.streams?.[0] || {};
      console.log(
        `  PNG  ${c.filename}: ${stream.width}x${stream.height}, ${(c.sizeBytes / 1024).toFixed(1)} KB`
      );
      if (stream.width !== c.width || stream.height !== c.height) {
        throw new Error(`Dimension mismatch on ${c.filename}: got ${stream.width}x${stream.height}`);
      }
    }

    for (const vPath of [videos.outLandMp4, videos.outPortMp4]) {
      const info = await probeMedia(vPath);
      const vStream = info.streams?.find((s) => s.codec_type === 'video') || {};
      const aStream = info.streams?.find((s) => s.codec_type === 'audio') || {};
      const dur = Number(info.format?.duration || 0);
      const sizeMb = (Number(info.format?.size || fs.statSync(vPath).size) / (1024 * 1024)).toFixed(2);
      console.log(
        `  MP4  ${path.basename(vPath)}: ${vStream.width}x${vStream.height} @ ${vStream.r_frame_rate} (${vStream.codec_name}/${vStream.pix_fmt}) + ${aStream.codec_name}, ${dur.toFixed(2)}s, ${sizeMb} MB`
      );
      if (dur < 12 || dur > 16.5) {
        throw new Error(`Duration out of 12-16s window for ${vPath}: ${dur}s`);
      }
      if (vStream.codec_name !== 'h264' || vStream.pix_fmt !== 'yuv420p' || aStream.codec_name !== 'aac') {
        throw new Error(`Codec requirement mismatch for ${vPath}`);
      }
    }

    console.log('\nALL CRAZYGAMES & ITCH.IO MEDIA ASSETS GENERATED CLEANLY.');
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close();
    try {
      if (fs.existsSync(TMP_DIR)) fs.rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('MEDIA GENERATION FAILED:', err);
  process.exit(1);
});
