#!/usr/bin/env node
/**
 * KALESH — Viral Short-Form Marketing & Landscape Trailer Pipeline
 *
 * Exports 7 high-retention MP4 clips into exports/marketing_clips/ plus POSTING_SHEET.md:
 *   01_reel_shy_door.mp4            (1080x1920, 60 FPS, 8-11s)
 *   02_reel_chai_break.mp4          (1080x1920, 60 FPS, 8-11s)
 *   03_reel_ui_betrayal.mp4         (1080x1920, 60 FPS, 8-11s)
 *   04_reel_jump_emi_or_floor.mp4   (1080x1920, 60 FPS, 8-11s)
 *   05_reel_chaos_montage.mp4       (1080x1920, 60 FPS, 13-16s)
 *   06_reel_impossible_vs_bot.mp4   (1080x1920, 60 FPS, 13-16s)
 *   07_reddit_landscape_trailer.mp4 (1920x1080, 60 FPS, 15-18s)
 *
 * Usage:
 *   node scripts/generate_marketing_clips.mjs --clip=all
 *   node scripts/generate_marketing_clips.mjs --clip=01
 *   node scripts/generate_marketing_clips.mjs --clip=05
 *
 * Uses restored meme SFX in assets/sounds/meme/ + shared SFX in assets/sounds/.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'exports', 'marketing_clips');
const TMP_DIR = path.join(OUT_DIR, '_tmp');

const REEL_W = 1080;
const REEL_H = 1920;
const GAME_BOX_X = 40;
const GAME_BOX_Y = 540;
const GAME_BOX_W = 1000;
const GAME_BOX_H = 562;

const LAND_W = 1920;
const LAND_H = 1080;

const FREEZE_TICKS = 33; // 0.55s @ 60 FPS
const SHAKE_OFFSETS = Object.freeze([
  [-14, 10],
  [12, -11],
  [-10, 8],
  [8, -6],
  [-5, 4],
  [3, -2],
]);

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

function memeSfx(name) {
  return path.join(ROOT_DIR, 'assets', 'sounds', 'meme', `${name}.mp3`);
}

function sharedSfx(name) {
  return path.join(ROOT_DIR, 'assets', 'sounds', `${name}.mp3`);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseClipFilter(argv) {
  let argVal = 'all';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--clip=')) argVal = a.slice('--clip='.length).trim();
    else if (a === '--clip' && i + 1 < argv.length) argVal = argv[++i].trim();
  }
  if (argVal === 'all') return new Set(['01', '02', '03', '04', '05', '06', '07']);
  const tokens = argVal
    .split(',')
    .map((s) => s.trim().padStart(2, '0'))
    .filter(Boolean);
  return new Set(tokens);
}

async function loadPlaywright() {
  for (const pkg of ['playwright', 'playwright-core']) {
    try {
      return await import(pkg);
    } catch {
      // Fallback below
    }
  }
  const localPath = path.join(ROOT_DIR, 'node_modules', 'playwright', 'index.mjs');
  if (fs.existsSync(localPath)) return await import(pathToFileURL(localPath).href);
  throw new Error('Playwright not found in node_modules');
}

function resolveBrowserExecutable(chromium) {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {}
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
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
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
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

async function detectMeanVolumeDb(filePath) {
  const { stderr } = await runProcess('ffmpeg', [
    '-y',
    '-i',
    filePath,
    '-af',
    'volumedetect',
    '-f',
    'null',
    process.platform === 'win32' ? 'NUL' : '/dev/null',
  ]);
  const m = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  return m ? Number(m[1]) : -Infinity;
}

function writeStreamBuffer(stream, buf) {
  return new Promise((resolve, reject) => {
    const onErr = (e) => reject(e);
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

function startPipeEncoder(outPath, width, height) {
  const proc = spawn(
    'ffmpeg',
    [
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
      '18',
      '-movflags',
      '+faststart',
      '-an',
      outPath,
    ],
    { windowsHide: true }
  );
  let stderr = '';
  proc.stderr.on('data', (c) => {
    stderr += c.toString();
  });
  const donePromise = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg pipe exited ${code}:\n${stderr.trim()}`));
    });
  });
  return { proc, donePromise };
}

/**
 * Render Paper-Ink PNG overlay cards for Reels via Playwright Chromium.
 * Guarantees crisp custom .woff2 typography + native color emojis and strict IG/YT safe zones:
 *   - Top Hook Card:       y = 260..460  (x kept clear of right 150px)
 *   - Gameplay Window:     y = 540..1102 (1000x562 + 6px border + 12px offset shadow)
 *   - Death Stamp Card:    y = 1170..1360 (tilted -2deg, x <= 900)
 *   - Bottom CTA Pill:     y = 1430..1535 (x <= 900, leaving bottom 385px > 340px clear)
 */
async function renderReelBaseAndStampPngs(
  browser,
  baseUrl,
  {
    hookText,
    stampText,
    ctaText = 'PLAY FREE IN BROWSER · kalesh-thegame.pages.dev',
    badgeText = '',
    stampBg = '#F04438',
    stampColor = '#FFFFFF',
    bgPath,
    stampPath,
  }
) {
  const ctx = await browser.newContext({
    viewport: { width: REEL_W, height: REEL_H },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  const fontCss = `
    @font-face {
      font-family: 'Space Grotesk';
      font-weight: 700;
      src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2');
    }
    @font-face {
      font-family: 'JetBrains Mono';
      font-weight: 800;
      src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2');
    }
  `;

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });

    // 1. Base Background + Top Hook Card + Gameplay Shadow Bezel + Bottom CTA Pill
    const bgHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" />
<style>
  ${fontCss}
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${REEL_W}px;
    height: ${REEL_H}px;
    overflow: hidden;
    background-color: #F2EEE4;
    background-image:
      linear-gradient(to right, rgba(17, 17, 17, 0.06) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(17, 17, 17, 0.06) 1px, transparent 1px);
    background-size: 36px 36px;
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .hook-wrap {
    position: absolute;
    left: 56px;
    top: 260px;
    width: 856px; /* Right edge 912px -> keeps right 168px (>150px) clear of Reels icons */
    height: 200px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hook-card {
    background: #FFFFFF;
    border: 5px solid #111111;
    box-shadow: 8px 8px 0 #111111;
    border-radius: 14px;
    padding: 20px 28px;
    color: #111111;
    font-size: 46px;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
    letter-spacing: -0.02em;
    text-transform: uppercase;
  }
  .game-shadow {
    position: absolute;
    left: ${GAME_BOX_X + 12}px;
    top: ${GAME_BOX_Y + 12}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    background: #111111;
  }
  .game-well {
    position: absolute;
    left: ${GAME_BOX_X}px;
    top: ${GAME_BOX_Y}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    background: #F7F5EE;
  }
  .cta-wrap {
    position: absolute;
    left: 56px;
    top: 1430px;
    width: 856px; /* x <= 912px, y <= 1535px -> keeps bottom 385px & right 168px empty */
    height: 105px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cta-pill {
    background: #111111;
    color: #FFD60A;
    border: 4px solid #111111;
    box-shadow: 6px 6px 0 #F04438;
    border-radius: 10px;
    padding: 15px 26px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }
</style>
</head>
<body>
  <div class="hook-wrap"><div class="hook-card">${escapeHtml(hookText)}</div></div>
  <div class="game-shadow"></div>
  <div class="game-well"></div>
  <div class="cta-wrap"><div class="cta-pill">${escapeHtml(ctaText)}</div></div>
</body>
</html>`;
    await page.setContent(bgHtml, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts?.ready);
    await page.screenshot({ path: bgPath });

    // 2. Transparent Overlay PNG: Crisp 6px Gameplay Bezel Border + Optional Badge + Death Stamp
    const stampHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" />
<style>
  ${fontCss}
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${REEL_W}px;
    height: ${REEL_H}px;
    overflow: hidden;
    background: transparent;
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .game-border {
    position: absolute;
    left: ${GAME_BOX_X}px;
    top: ${GAME_BOX_Y}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    border: 6px solid #111111;
    pointer-events: none;
  }
  .badge {
    position: absolute;
    left: 60px;
    top: 486px;
    background: #FFD60A;
    color: #111111;
    border: 4px solid #111111;
    box-shadow: 5px 5px 0 #111111;
    border-radius: 8px;
    padding: 6px 18px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: 23px;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .stamp-wrap {
    position: absolute;
    left: 56px;
    top: 1170px;
    width: 856px;
    height: 190px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .stamp-card {
    background: ${stampBg};
    color: ${stampColor};
    border: 5px solid #111111;
    box-shadow: 8px 8px 0 #111111;
    border-radius: 12px;
    padding: 18px 28px;
    transform: rotate(-2deg);
    font-size: 40px;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
    text-transform: uppercase;
    letter-spacing: -0.01em;
  }
</style>
</head>
<body>
  <div class="game-border"></div>
  ${badgeText ? `<div class="badge">${escapeHtml(badgeText)}</div>` : ''}
  ${stampText ? `<div class="stamp-wrap"><div class="stamp-card">${escapeHtml(stampText)}</div></div>` : ''}
</body>
</html>`;
    await page.setContent(stampHtml, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts?.ready);
    await page.screenshot({ path: stampPath, omitBackground: true });
  } finally {
    await ctx.close();
  }
}

/** Render a standalone 1080x1920 Paper-Ink Slam / CTA / Montage End Card video clip (no game window). */
async function renderFullScreenCardPng(browser, baseUrl, { width, height, headline, subline, accent = '#FFD60A', mode = 'reel', outPath }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const isLand = width > height;

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Space Grotesk';
    font-weight: 700;
    src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2');
  }
  @font-face {
    font-family: 'JetBrains Mono';
    font-weight: 800;
    src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2');
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background-color: #F2EEE4;
    background-image:
      linear-gradient(to right, rgba(17, 17, 17, 0.065) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(17, 17, 17, 0.065) 1px, transparent 1px);
    background-size: 36px 36px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .stack {
    width: ${isLand ? '1280px' : '820px'};
    ${isLand ? '' : 'margin-right: 70px; margin-bottom: 120px;'}
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 28px;
    text-align: center;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 26px;
  }
  .logo {
    background: ${accent};
    color: #111111;
    border: 6px solid #111111;
    box-shadow: 10px 10px 0 #111111;
    border-radius: 16px;
    padding: ${isLand ? '18px 48px' : '16px 34px'};
    font-size: ${isLand ? '96px' : '64px'};
    font-weight: 700;
    line-height: 1.05;
    transform: rotate(-1.5deg);
    text-transform: uppercase;
  }
  .headline-card {
    background: #FFFFFF;
    color: #111111;
    border: 5px solid #111111;
    box-shadow: 9px 9px 0 #111111;
    border-radius: 14px;
    padding: 26px 34px;
    font-size: ${isLand ? '52px' : '50px'};
    font-weight: 700;
    line-height: 1.15;
    text-transform: uppercase;
  }
  .sub-pill {
    background: #111111;
    color: #FFD60A;
    border: 4px solid #111111;
    box-shadow: 7px 7px 0 #F04438;
    border-radius: 12px;
    padding: 16px 32px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: ${isLand ? '30px' : '26px'};
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
</style>
</head>
<body>
  <div class="stack">
    ${mode === 'endcard' ? `
      <div class="brand-row">
        <svg viewBox="0 0 88 88" width="${isLand ? 124 : 96}" height="${isLand ? 124 : 96}">
          <rect x="10" y="10" width="68" height="72" rx="10" fill="#111111"/>
          <rect x="4" y="4" width="68" height="72" rx="10" fill="#38BDF8" stroke="#111111" stroke-width="6"/>
          <circle cx="28" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
          <circle cx="50" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
          <circle cx="30" cy="30" r="3.6" fill="#111111"/>
          <circle cx="52" cy="30" r="3.6" fill="#111111"/>
          <path d="M18 19 L34 24 M60 19 L44 24" stroke="#111111" stroke-width="5.5" stroke-linecap="round"/>
          <rect x="24" y="47" width="30" height="12" rx="4" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
        </svg>
        <div class="logo">KALESH</div>
      </div>` : ''}
    <div class="headline-card">${escapeHtml(headline)}</div>
    ${subline ? `<div class="sub-pill">${escapeHtml(subline)}</div>` : ''}
  </div>
</body>
</html>`;
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts?.ready);
    await page.screenshot({ path: outPath });
  } finally {
    await ctx.close();
  }
}

/** Encode a static PNG image into a 60 FPS H.264 MP4 segment of `durationSec`. */
async function encodeStillSegmentMp4(pngPath, durationSec, outMp4) {
  await runProcess('ffmpeg', [
    '-y',
    '-loop',
    '1',
    '-t',
    durationSec.toFixed(3),
    '-i',
    pngPath,
    '-vf',
    'fps=60',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '60',
    '-fps_mode',
    'cfr',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    '-an',
    outMp4,
  ]);
}

/** Mix delayed SFX/Meme audio tracks smoothly onto video-only MP4 with loudnorm/alimiter. */
async function muxAudioOntoVideo(videoOnlyMp4, outFinalMp4, durationSec, cues) {
  const valid = cues.filter((c) => c.path && fs.existsSync(c.path));
  const inputs = ['-y', '-i', videoOnlyMp4];
  for (const cue of valid) {
    inputs.push('-i', cue.path);
  }

  const parts = [];
  parts.push(`anullsrc=channel_layout=stereo:sample_rate=48000:d=${durationSec.toFixed(3)}[base]`);
  const labels = ['[base]'];

  valid.forEach((cue, i) => {
    const idx = i + 1;
    const delayMs = Math.max(0, Math.round(cue.delaySec * 1000));
    const durCap = Math.max(0.15, Math.min(cue.maxDurSec ?? 2.5, durationSec - cue.delaySec));
    const fadeOutSt = Math.max(0.04, durCap - 0.14);
    const vol = cue.gain ?? 1.0;
    const lbl = `[s${i}]`;
    parts.push(
      `[${idx}:a]aformat=channel_layouts=stereo:sample_rates=48000,atrim=0:${durCap.toFixed(
        3
      )},afade=t=out:st=${fadeOutSt.toFixed(3)}:d=0.14,volume=${vol.toFixed(
        2
      )},adelay=${delayMs}|${delayMs}${lbl}`
    );
    labels.push(lbl);
  });

  parts.push(
    `${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,alimiter=limit=0.95,loudnorm=I=-14:TP=-1.0:LRA=11[aout]`
  );

  await runProcess('ffmpeg', [
    ...inputs,
    '-filter_complex',
    parts.join(';'),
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
 * Install deterministic frame-by-tick capture & punch-zoom/shake/flash/freeze compositor on browser page.
 * Renders directly onto a clean 1000x562 (or 1920x1080) staging canvas for razor-sharp 60 FPS MP4 encoding.
 */
async function installCaptureHarness(page) {
  await page.evaluate(() => {
    const compCanvas = document.createElement('canvas');
    compCanvas.width = 1920;
    compCanvas.height = 1080;
    const compCtx = compCanvas.getContext('2d');

    window.__mk = {
      prepareLevel(slug) {
        const { input, ui, audio, levelManager, renderer, feverMetaTrolls } = window.__engine;
        window.__bots.onBusyChange?.(true);
        input?.clearAll?.();
        audio?.setMuted?.(true);
        ui?.hideTitleScreen?.();
        ui?.setDrawerOpen?.(false);
        ui?.hideClearBanner?.();
        levelManager.loadBySlug(slug);
        renderer?.resetCameraInstant?.();
        feverMetaTrolls?.reset?.();
      },

      clickLogical(lx, ly) {
        const { levelManager, input } = window.__engine;
        const canvas = input.canvas;
        const rect = canvas.getBoundingClientRect();
        const clientX = rect.left + (lx / 960) * rect.width;
        const clientY = rect.top + (ly / 540) * rect.height;
        canvas.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'mouse',
            clientX,
            clientY,
          })
        );
        canvas.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'mouse',
            clientX,
            clientY,
          })
        );
        return levelManager.level?.getLevelState?.() || null;
      },

      tapKey(code) {
        window.__engine.input.triggerKey(code);
      },

      step(keys = [], capture = true, outW = 1000, outH = 562) {
        const { input, renderer, levelManager, feverMetaTrolls } = window.__engine;
        const actions = Array.isArray(keys) ? keys : keys ? [keys] : [];
        input.setVirtualKeys(actions);

        window.__bots.stepSimulation(1 / 60);

        // Keep game window clean: hide HTML toast/banners and screen-space skip text/dark comic bars
        renderer.roastBubble = null;
        renderer.skipPromptText = '';
        renderer.grayscaleFactor = 0;
        renderer.targetGrayscale = 0;
        feverMetaTrolls?.reset?.();

        const p = levelManager.player;
        const lvState = levelManager.level?.getLevelState?.() || null;

        if (!capture) {
          return {
            state: levelManager.state,
            x_t: p.x / 32,
            y_t: (440 - (p.y + p.h)) / 32,
            px: p.x + p.w * 0.5,
            py: p.y + p.h * 0.5,
            grounded: p.grounded,
            lvState,
          };
        }

        levelManager.render();
        const gameCanvas = document.getElementById('game-canvas');
        if (compCanvas.width !== outW || compCanvas.height !== outH) {
          compCanvas.width = outW;
          compCanvas.height = outH;
        }
        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';
        compCtx.drawImage(gameCanvas, 0, 0, gameCanvas.width, gameCanvas.height, 0, 0, outW, outH);

        return {
          state: levelManager.state,
          x_t: p.x / 32,
          y_t: (440 - (p.y + p.h)) / 32,
          px: p.x + p.w * 0.5,
          py: p.y + p.h * 0.5,
          grounded: p.grounded,
          lvState,
          b64: compCanvas.toDataURL('image/png').split(',')[1],
        };
      },

      /** Render an impact freeze frame with optional zoom + shake + white flash + confetti particles. */
      renderImpactSnapshot(
        outW,
        outH,
        {
          zoom = 1.14,
          focusX = 480,
          focusY = 270,
          shakeX = 0,
          shakeY = 0,
          flashAlpha = 0,
          confettiTick = -1,
        } = {}
      ) {
        const gameCanvas = document.getElementById('game-canvas');
        if (compCanvas.width !== outW || compCanvas.height !== outH) {
          compCanvas.width = outW;
          compCanvas.height = outH;
        }
        compCtx.save();
        compCtx.fillStyle = '#F7F5EE';
        compCtx.fillRect(0, 0, outW, outH);

        const fxRatio = Math.max(0.2, Math.min(0.8, focusX / 960));
        const fyRatio = Math.max(0.2, Math.min(0.8, focusY / 540));
        const cropW = gameCanvas.width / zoom;
        const cropH = gameCanvas.height / zoom;
        const sx = Math.max(
          0,
          Math.min(gameCanvas.width - cropW, fxRatio * gameCanvas.width - cropW * fxRatio - shakeX * 1.4)
        );
        const sy = Math.max(
          0,
          Math.min(gameCanvas.height - cropH, fyRatio * gameCanvas.height - cropH * fyRatio - shakeY * 1.4)
        );

        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';
        compCtx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);

        if (confettiTick >= 0) {
          const colors = ['#F04438', '#10B981', '#FFD60A', '#38BDF8', '#111111'];
          for (let i = 0; i < 38; i++) {
            const seed = (i * 7919 + 104729) % 1000;
            const cx = ((seed * 1.37 + (i % 2 === 0 ? 1 : -1) * confettiTick * 1.8) % outW + outW) % outW;
            const cy = ((seed * 0.45 + confettiTick * (4.5 + (i % 4) * 1.4)) % (outH + 40)) - 20;
            compCtx.save();
            compCtx.translate(cx, cy);
            compCtx.rotate((confettiTick * 0.12 + i) * (i % 2 ? 1 : -1));
            compCtx.fillStyle = colors[i % colors.length];
            compCtx.strokeStyle = '#111111';
            compCtx.lineWidth = 2;
            compCtx.fillRect(-7, -4, 14, 8);
            compCtx.strokeRect(-7, -4, 14, 8);
            compCtx.restore();
          }
        }

        if (flashAlpha > 0) {
          compCtx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
          compCtx.fillRect(0, 0, outW, outH);
        }

        compCtx.restore();
        return compCanvas.toDataURL('image/png').split(',')[1];
      },
    };
  });
}

/**
 * Choreography Library: returns { totalFrames, deathFrame, winFrame, cues } written to `outVideoOnlyMp4`.
 * Supports exact human pauses (`pause()`), deterministic bot inputs, 1.14x punch-zoom,
 * 6-frame shake, 2-frame white comic flash, and 0.55s freeze-frame right on death.
 */
async function recordTrapSegment(page, spec, outVideoOnlyMp4, { outW = GAME_BOX_W, outH = GAME_BOX_H, postFreezeFrames = 90, impactZoom = 1.14, doFreeze = true } = {}) {
  const enc = startPipeEncoder(outVideoOnlyMp4, outW, outH);
  let frameCount = 0;
  let deathFrame = null;
  let winFrame = null;
  const localCues = [];

  const addCue = (pathStr, frameIdx, maxDurSec = 2.4, gain = 1.0) => {
    localCues.push({
      path: pathStr,
      delaySec: Number((frameIdx / 60).toFixed(4)),
      maxDurSec,
      gain,
    });
  };

  const stepAndWrite = async (keys, capture = true) => {
    const res = await page.evaluate(
      ({ k, cap, w, h }) => window.__mk.step(k, cap, w, h),
      { k: keys, cap: capture, w: outW, h: outH }
    );
    if (capture) {
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(res.b64, 'base64'));
      frameCount += 1;
    }
    return res;
  };

  const pauseCaptured = async (ticks) => {
    for (let i = 0; i < ticks; i++) {
      await stepAndWrite([], true);
    }
  };

  const triggerDeathFreezeImpact = async (snap) => {
    deathFrame = frameCount;
    if (!doFreeze) return;
    // Freeze exact impact frame cleanly for FREEZE_TICKS (0.55s): 2-frame white flash + 6-frame shake + 1.14x punch-zoom
    for (let f = 0; f < FREEZE_TICKS; f++) {
      const flashAlpha = f === 0 ? 0.92 : f === 1 ? 0.52 : 0;
      const [sx, sy] = f < SHAKE_OFFSETS.length ? SHAKE_OFFSETS[f] : [0, 0];
      const z = impactZoom;
      const b64 = await page.evaluate(
        ({ w, h, zoomVal, fx, fy, shx, shy, fa }) =>
          window.__mk.renderImpactSnapshot(w, h, {
            zoom: zoomVal,
            focusX: fx,
            focusY: fy,
            shakeX: shx,
            shakeY: shy,
            flashAlpha: fa,
          }),
        { w: outW, h: outH, zoomVal: z, fx: snap.px, fy: snap.py, shx: sx, shy: sy, fa: flashAlpha }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
    // Advance up to 6 death-particle ticks ONLY (never allowing auto-respawn back to spawn!), then hold zoomed impact
    for (let f = 0; f < postFreezeFrames; f++) {
      const res = await page.evaluate(
        ({ w, h, zoomVal, fx, fy, allowTick }) => {
          const lm = window.__engine.levelManager;
          if (
            allowTick &&
            (lm.state === 'HIT_STOP' || (lm.state === 'RESPAWNING' && lm.respawnTimer > 0.14))
          ) {
            window.__mk.step([], false, w, h);
          }
          lm.render();
          return window.__mk.renderImpactSnapshot(w, h, {
            zoom: zoomVal,
            focusX: fx,
            focusY: fy,
          });
        },
        { w: outW, h: outH, zoomVal: 1.09, fx: snap.px, fy: snap.py, allowTick: f < 8 }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(res, 'base64'));
      frameCount += 1;
    }
  };

  try {
    if (spec.kind === 'shy_door_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      if (spec.fastPace) {
        // Snappy pace (~2.5s) for montages / trailers
        for (let i = 0; i < 120; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 8.35) break;
        }
        for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], true);
        for (let i = 0; i < 100; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.grounded && s.x_t >= 12.6) break;
        }
      } else {
        // Relatable human-paced suspense (~4.9s before death)
        for (let i = 0; i < 90; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 8.15) break;
        }
        await pauseCaptured(24); // 0.40s edge check
        for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], true);
        for (let i = 0; i < 100; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.grounded && s.x_t >= 13.0) break;
        }
        await pauseCaptured(14); // floor just slid — double take!
        for (let i = 0; i < 8; i++) await stepAndWrite(['left'], true);
        await pauseCaptured(16);
        for (let i = 0; i < 90; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 18.8) break;
        }
        await pauseCaptured(24); // suspicious glance at exit door
      }

      let doorCue = false;
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true);
        if (!doorCue && s.lvState?.doorRan) {
          doorCue = true;
          addCue(sharedSfx('cartoon_tiptoe'), Math.max(0, frameCount - 2), 0.9, 0.9);
          addCue(memeSfx('record_scratch'), frameCount, 0.55, 0.85);
        }
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('shy_door_fail did not die');
      addCue(sharedSfx('bonk'), frameCount, 0.45, 1.0);
      addCue(memeSfx(spec.deathMeme || 'emotional_damage'), frameCount + 2, 2.5, 1.0);
      if (spec.postSfx) addCue(sharedSfx(spec.postSfx), frameCount + 36, 1.6, 0.72);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'shy_door_win') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 8.35) break;
      }
      addCue(memeSfx('jump'), frameCount, 0.35, 0.85);
      for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 12.6) break;
      }
      let doorCue = false;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (!doorCue && s.lvState?.doorRan) {
          doorCue = true;
          addCue(sharedSfx('cartoon_tiptoe'), frameCount, 0.75, 0.8);
        }
        if (s.x_t >= 20.6) break;
      }
      addCue(memeSfx('jump'), frameCount, 0.35, 0.9);
      for (let i = 0; i < 8; i++) await stepAndWrite(['right', 'jump'], true);
      let wonSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          wonSnap = s;
          break;
        }
      }
      if (!wonSnap) throw new Error('shy_door_win failed to clear');
      winFrame = frameCount;
      addCue(memeSfx('win_gta'), winFrame, 2.7, 0.95);
      addCue(sharedSfx('sarcastic_claps'), winFrame + 8, 2.0, 0.75);
      for (let f = 0; f < postFreezeFrames; f++) {
        const b64 = await page.evaluate(
          ({ w, h, cTick }) =>
            window.__mk.renderImpactSnapshot(w, h, {
              zoom: 1.06,
              focusX: 840,
              focusY: 400,
              confettiTick: cTick,
            }),
          { w: outW, h: outH, cTick: f }
        );
        await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
        frameCount += 1;
      }
    } else if (spec.kind === 'vip_cardboard_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('chai_break'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 5.1) break;
      }
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite([], false);
        if (s.lvState?.kettlePhase === 'done') break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], !spec.fastPace);
        if (s.x_t >= 11.4) break;
      }
      let breakCued = false;
      for (let i = 0; i < 240; i++) {
        const capNow = !spec.fastPace || i >= 120;
        const s = await stepAndWrite([], capNow);
        if (capNow && !breakCued && s.lvState?.ferryPhase === 'break') {
          breakCued = true;
          addCue(sharedSfx('goofy_clown_horn'), frameCount, 0.6, 0.75);
        }
        if (s.lvState?.ferryPhase === 'docked_right') {
          addCue(memeSfx('yaad_aya'), frameCount, 0.9, 0.8);
          break;
        }
      }
      if (!spec.fastPace) await pauseCaptured(20);
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        if (!spec.fastPace && i === 38) await pauseCaptured(16); // eye fake gold door
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('vip_cardboard_fail did not die');
      addCue(sharedSfx('goofy_clown_horn'), frameCount, 0.75, 0.9);
      addCue(memeSfx(spec.deathMeme || 'faaah'), frameCount + 3, 2.0, 1.0);
      if (spec.postSfx) addCue(sharedSfx(spec.postSfx), frameCount + 34, 1.8, 0.8);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'low_battery_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('rang_badalta_duniya'));
      // Fast-forward cleanly to Cyan super-bounce edge
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.3) break;
      }
      if (!spec.fastPace) addCue(memeSfx('jump'), frameCount, 0.35, 0.8);
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], !spec.fastPace);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], !spec.fastPace);
        if (s.grounded && s.x_t >= 11.4) break;
      }
      if (!spec.fastPace) await pauseCaptured(14);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], !spec.fastPace);
        if (s.x_t >= 14.7) break;
      }
      if (!spec.fastPace) addCue(memeSfx('jump'), frameCount, 0.35, 0.8);
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], !spec.fastPace);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], !spec.fastPace);
        if (s.grounded && s.x_t >= 16.5 && s.lvState?.magentaZoneActive) break;
      }
      if (!spec.fastPace) await pauseCaptured(16);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['left'], true); // inverted controls on Magenta!
        if (s.x_t >= 20.1) break;
      }
      addCue(memeSfx('jump'), frameCount, 0.35, 0.85);
      for (let i = 0; i < 10; i++) await stepAndWrite(['left', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['left'], true);
        if (s.grounded && s.x_t >= 23.4) break;
      }
      let batCued = false;
      let dieSnap = null;
      for (let i = 0; i < 150; i++) {
        const s = await stepAndWrite(batCued ? [] : ['right'], true);
        if (!batCued && s.lvState?.batteryAmbushActive) {
          batCued = true;
          addCue(sharedSfx('glitch_error_pop'), frameCount, 1.1, 1.0);
          addCue(memeSfx('whatsapp_ping'), frameCount + 3, 0.2, 0.85);
        }
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('low_battery_fail did not die');
      addCue(memeSfx(spec.deathMeme || 'kanchana_jumpscare'), frameCount, 2.2, 1.0);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'jump_emi_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('jump_ka_emi'));
      // Burn 7 budgeted EMI jumps rapidly -> lock -> 2nd locked attempt -> Bank Seizure!
      for (let j = 0; j < 7; j++) {
        if (!spec.fastPace && j >= 5) await pauseCaptured(12);
        addCue(memeSfx('jump'), frameCount, 0.3, 0.72);
        for (let f = 0; f < 4; f++) await stepAndWrite(['jump'], true);
        for (let f = 0; f < 90; f++) {
          const s = await stepAndWrite([], true);
          if (s.grounded || s.state !== 'PLAYING') break;
        }
      }
      if (!spec.fastPace) await pauseCaptured(24);
      // Locked attempt 1 (warning) + locked attempt 2 (Bank Seized)
      addCue(sharedSfx('kyc_rejected_buzzer'), frameCount, 0.8, 0.9);
      for (let f = 0; f < 3; f++) await stepAndWrite(['jump'], true);
      await pauseCaptured(14);
      let dieSnap = null;
      for (let f = 0; f < 45; f++) {
        const s = await stepAndWrite(f < 4 ? ['jump'] : [], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('jump_emi_fail did not trigger emi_bounce death');
      addCue(sharedSfx('kyc_rejected_buzzer'), frameCount, 1.0, 0.85);
      addCue(memeSfx(spec.deathMeme || 'meri_jung_sad'), frameCount + 2, 2.6, 1.0);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'mummy_call_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('signal_gaya'));
      // Fast-forward cleanly over clown roof unless needed
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.75) break;
      }
      for (let i = 0; i < 11; i++) await stepAndWrite(['right', 'jump'], false);
      // Start capture descending onto FLOOR_1 right as MOM CALLING pops up!
      let callShown = false;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (!callShown && s.lvState?.declineBtn) {
          callShown = true;
          addCue(memeSfx('whatsapp_ping'), frameCount, 0.25, 0.9);
        }
        if (callShown && s.x_t >= 11.2) break;
      }
      await pauseCaptured(20); // stare at "MOM CALLING - DECLINE / ACCEPT"
      const btn = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().declineBtn);
      await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), {
        x: btn.x + btn.w * 0.5,
        y: btn.y + btn.h * 0.5,
      });
      addCue(sharedSfx('click'), frameCount, 0.2, 0.9);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('mummy_call_fail did not die');
      addCue(memeSfx('chappal_slap'), frameCount, 1.8, 1.0);
      addCue(memeSfx('kanchana_jumpscare'), frameCount + 4, 2.0, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'volume_overload_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('breaking_kalesh'));
      // Exact breakingPassCrushersToVolBtn sequence across ticker + crushers up to [VOL+]
      for (let i = 0; i < 8; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite([], false);
        if (s.grounded && s.x_t >= 3.1) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.9) break;
      }
      for (let i = 0; i < 8; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 6.8) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 7.95) break;
      }
      for (let i = 0; i < 8; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], false);
        if (s.grounded && s.x_t >= 9.9) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 11.8) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.lvState?.crushers?.[0]?.phase === 'SHAKE') break;
      }
      for (let i = 0; i < 45; i++) {
        const s = await stepAndWrite(['left'], false);
        if (s.x_t <= 11.9) break;
      }
      for (let i = 0; i < 120; i++) {
        const c0 = (await stepAndWrite([], false)).lvState?.crushers?.[0];
        if (c0?.phase === 'RISE' && c0.bottomT >= 1.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.lvState?.crushers?.[1]?.phase === 'SHAKE') break;
      }
      for (let i = 0; i < 45; i++) {
        const cur = await page.evaluate(() => window.__engine.levelManager.player.x / 32);
        if (cur <= 15.38) break;
        await stepAndWrite(['left'], false);
      }
      for (let i = 0; i < 120; i++) {
        const c1 = (await stepAndWrite([], false)).lvState?.crushers?.[1];
        if (c1?.phase === 'RISE' && c1.bottomT >= 1.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 18.3) break;
      }
      const preCheck = await page.evaluate(() => ({
        x_t: window.__engine.levelManager.player.x / 32,
        deaths: window.__engine.levelManager.deaths,
        state: window.__engine.levelManager.state,
      }));
      if (preCheck.deaths > 0 || preCheck.x_t < 17.8 || preCheck.state !== 'PLAYING') {
        throw new Error(`volume_overload_fail pre-roll failed: ${JSON.stringify(preCheck)}`);
      }

      // Live capture hitting [VOL+] 1 -> 5 -> OVERLOAD EXPLOSION!
      const vb = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().volBtn);
      let dieSnap = null;
      for (let hit = 1; hit <= 5; hit++) {
        for (let w = 0; w < 30; w++) {
          const s = await stepAndWrite([], true);
          if (!s.lvState?.volDebounceActive) break;
        }
        await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), {
          x: vb.x + vb.w * 0.5,
          y: vb.y + vb.h * 0.5,
        });
        addCue(sharedSfx('click'), frameCount, 0.2, 0.85);
        for (let t = 0; t < 15; t++) {
          const s = await stepAndWrite([], true);
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
        if (dieSnap) break;
      }
      if (!dieSnap) throw new Error('volume_overload_fail did not explode');
      addCue(memeSfx('vine_boom'), frameCount, 1.2, 1.0);
      addCue(memeSfx('tehelka'), frameCount + 2, 2.2, 0.95);
      await triggerDeathFreezeImpact(dieSnap);
    } else {
      throw new Error(`Unknown choreography kind: ${spec.kind}`);
    }

    enc.proc.stdin.end();
    await enc.donePromise;
    return {
      totalFrames: frameCount,
      durationSec: Number((frameCount / 60).toFixed(4)),
      deathFrame,
      winFrame,
      cues: localCues,
    };
  } finally {
    try {
      enc.proc.stdin.end();
    } catch {}
    await Promise.allSettled([enc.donePromise]);
  }
}

/**
 * Composite single-betrayal 9:16 Reel MP4:
 * Layer 0 (bgPng 1080x1920) + Layer 1 (gameMp4 at 40:540) + Layer 2 (transparent stampPng overlaid cleanly on death).
 */
async function buildSingleReelMp4(browser, baseUrl, cfg) {
  const rawGame = path.join(TMP_DIR, `${cfg.id}_raw.mp4`);
  const videoOnly = path.join(TMP_DIR, `${cfg.id}_comp.mp4`);
  const bgPng = path.join(TMP_DIR, `${cfg.id}_bg.png`);
  const stampPng = path.join(TMP_DIR, `${cfg.id}_stamp.png`);
  const borderPng = path.join(TMP_DIR, `${cfg.id}_border.png`);
  const finalOut = path.join(OUT_DIR, cfg.filename);

  const ctx = await browser.newContext({
    viewport: { width: 960, height: 540 },
    deviceScaleFactor: 2,
    hasTouch: false,
    isMobile: false,
  });
  const page = await ctx.newPage();

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), {
      timeout: 15000,
    });
    await installCaptureHarness(page);

    const seg = await recordTrapSegment(page, cfg.seg, rawGame, {
      outW: GAME_BOX_W,
      outH: GAME_BOX_H,
      postFreezeFrames: cfg.postFreezeFrames ?? 165,
      impactZoom: 1.14,
      doFreeze: true,
    });

    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: cfg.hook,
      stampText: '',
      ctaText: cfg.cta,
      badgeText: cfg.badge || '',
      bgPath: bgPng,
      stampPath: borderPng,
    });
    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: cfg.hook,
      stampText: cfg.stamp,
      ctaText: cfg.cta,
      badgeText: cfg.badge || '',
      bgPath: bgPng,
      stampPath: stampPng,
    });

    const deathStartSec = Math.max(0.1, ((seg.deathFrame ?? 0) / 60)).toFixed(4);
    await runProcess('ffmpeg', [
      '-y',
      '-loop',
      '1',
      '-t',
      seg.durationSec.toFixed(3),
      '-i',
      bgPng,
      '-i',
      rawGame,
      '-loop',
      '1',
      '-t',
      seg.durationSec.toFixed(3),
      '-i',
      borderPng,
      '-loop',
      '1',
      '-t',
      seg.durationSec.toFixed(3),
      '-i',
      stampPng,
      '-filter_complex',
      `[0:v][1:v]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1];[v1][2:v]overlay=0:0:enable='lt(t,${deathStartSec})'[v2];[v2][3:v]overlay=0:0:enable='gte(t,${deathStartSec})'[vout]`,
      '-map',
      '[vout]',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '60',
      '-fps_mode',
      'cfr',
      '-crf',
      '18',
      '-movflags',
      '+faststart',
      '-an',
      videoOnly,
    ]);

    await muxAudioOntoVideo(videoOnly, finalOut, seg.durationSec, seg.cues);
    return { filename: cfg.filename, durationSec: seg.durationSec };
  } finally {
    await ctx.close();
  }
}

/** Clip 05: 5-Way Fast Betrayal Montage (1080x1920, ~14.2s) */
async function buildChaosMontageReel(browser, baseUrl) {
  const filename = '05_reel_chaos_montage.mp4';
  const finalOut = path.join(OUT_DIR, filename);
  const segSpecs = [
    { kind: 'shy_door_fail', fastPace: true, badge: 'BETRAYAL #1', stamp: 'DOOR RAN AWAY 🚪🏃', deathMeme: 'aayein' },
    { kind: 'mummy_call_fail', fastPace: true, badge: 'BETRAYAL #2', stamp: 'IGNORED MOM ❤️🩴', deathMeme: 'chappal_slap' },
    { kind: 'volume_overload_fail', fastPace: true, badge: 'BETRAYAL #3', stamp: 'VOLUME 125% BOOM 🔊💥', deathMeme: 'tehelka' },
    { kind: 'low_battery_fail', fastPace: true, badge: 'BETRAYAL #4', stamp: 'FAKE 1% BATTERY 🪫😭', deathMeme: 'faaah' },
    { kind: 'vip_cardboard_fail', fastPace: true, badge: 'BETRAYAL #5', stamp: 'VIP CARDBOARD DOOR 🤡', deathMeme: 'emotional_damage' },
  ];

  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const segFiles = [];
  const allCues = [];
  let cursorSec = 0;

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });
    await installCaptureHarness(page);

    for (let i = 0; i < segSpecs.length; i++) {
      const s = segSpecs[i];
      const rawGame = path.join(TMP_DIR, `c05_raw_${i}.mp4`);
      const bgPng = path.join(TMP_DIR, `c05_bg_${i}.png`);
      const borderPng = path.join(TMP_DIR, `c05_brd_${i}.png`);
      const stampPng = path.join(TMP_DIR, `c05_stmp_${i}.png`);
      const segMp4 = path.join(TMP_DIR, `c05_seg_${i}.mp4`);

      const seg = await recordTrapSegment(page, s, rawGame, {
        outW: GAME_BOX_W,
        outH: GAME_BOX_H,
        postFreezeFrames: 26, // punchy ~2.4-2.8s cuts across 5 levels -> ~14.2s total
        impactZoom: 1.14,
        doFreeze: true,
      });

      await renderReelBaseAndStampPngs(browser, baseUrl, {
        hookText: '5 REASONS PLAYERS HATE MY GAME 💀',
        stampText: '',
        ctaText: '26 LEVELS · PLAY FREE IN BROWSER',
        badgeText: s.badge,
        bgPath: bgPng,
        stampPath: borderPng,
      });
      await renderReelBaseAndStampPngs(browser, baseUrl, {
        hookText: '5 REASONS PLAYERS HATE MY GAME 💀',
        stampText: s.stamp,
        ctaText: '26 LEVELS · PLAY FREE IN BROWSER',
        badgeText: s.badge,
        bgPath: bgPng,
        stampPath: stampPng,
      });

      const dSec = ((seg.deathFrame ?? 0) / 60).toFixed(4);
      await runProcess('ffmpeg', [
        '-y', '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', bgPng,
        '-i', rawGame,
        '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', borderPng,
        '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', stampPng,
        '-filter_complex', `[0:v][1:v]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1];[v1][2:v]overlay=0:0:enable='lt(t,${dSec})'[v2];[v2][3:v]overlay=0:0:enable='gte(t,${dSec})'[vout]`,
        '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', segMp4,
      ]);

      for (const cue of seg.cues) {
        allCues.push({ ...cue, delaySec: Number((cursorSec + cue.delaySec).toFixed(4)) });
      }
      cursorSec += seg.durationSec;
      segFiles.push(segMp4);
    }

    // 1.7s Punchy Ending CTA Card
    const endPng = path.join(TMP_DIR, 'c05_end.png');
    const endMp4 = path.join(TMP_DIR, 'c05_end.mp4');
    await renderFullScreenCardPng(browser, baseUrl, {
      width: REEL_W,
      height: REEL_H,
      headline: '26 LEVELS OF PURE CHAOS',
      subline: 'PLAY FREE IN BIO · NO DOWNLOAD',
      mode: 'endcard',
      outPath: endPng,
    });
    await encodeStillSegmentMp4(endPng, 1.7, endMp4);
    allCues.push({ path: sharedSfx('title_slam_hit'), delaySec: Number(cursorSec.toFixed(4)), maxDurSec: 1.5, gain: 0.95 });
    allCues.push({ path: sharedSfx('sarcastic_claps'), delaySec: Number((cursorSec + 0.15).toFixed(4)), maxDurSec: 1.4, gain: 0.75 });
    cursorSec += 1.7;
    segFiles.push(endMp4);

    const concatList = path.join(TMP_DIR, 'c05_concat.txt');
    const mergedVideo = path.join(TMP_DIR, 'c05_merged.mp4');
    fs.writeFileSync(concatList, segFiles.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { filename, durationSec: Number(cursorSec.toFixed(2)) };
  } finally {
    await ctx.close();
  }
}

/** Clip 06: Comment-Bait "Impossible Trap vs. Clean Bot Clear" (1080x1920, ~13.8s) */
async function buildImpossibleVsBotReel(browser, baseUrl) {
  const filename = '06_reel_impossible_vs_bot.mp4';
  const finalOut = path.join(OUT_DIR, filename);

  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });
    await installCaptureHarness(page);

    const allCues = [];
    let cursorSec = 0;

    // PART 1: Brutal Trap Fail (~5.1s)
    const raw1 = path.join(TMP_DIR, 'c06_raw1.mp4');
    const bg1 = path.join(TMP_DIR, 'c06_bg1.png');
    const brd1 = path.join(TMP_DIR, 'c06_brd1.png');
    const stmp1 = path.join(TMP_DIR, 'c06_stmp1.png');
    const mp4_1 = path.join(TMP_DIR, 'c06_part1.mp4');

    const seg1 = await recordTrapSegment(page, { kind: 'shy_door_fail', fastPace: false, deathMeme: 'faaah' }, raw1, {
      outW: GAME_BOX_W,
      outH: GAME_BOX_H,
      postFreezeFrames: 36,
      impactZoom: 1.14,
      doFreeze: true,
    });
    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: 'PEOPLE SAID THIS LEVEL IS IMPOSSIBLE 💀',
      stampText: '',
      ctaText: 'TRY IT FREE · kalesh-thegame.pages.dev',
      badgeText: 'ATTEMPT #1 ❌',
      bgPath: bg1,
      stampPath: brd1,
    });
    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: 'PEOPLE SAID THIS LEVEL IS IMPOSSIBLE 💀',
      stampText: 'IMPOSSIBLE?? 💀',
      ctaText: 'TRY IT FREE · kalesh-thegame.pages.dev',
      badgeText: 'ATTEMPT #1 ❌',
      bgPath: bg1,
      stampPath: stmp1,
    });
    const dSec1 = ((seg1.deathFrame ?? 0) / 60).toFixed(4);
    await runProcess('ffmpeg', [
      '-y', '-loop', '1', '-t', seg1.durationSec.toFixed(3), '-i', bg1,
      '-i', raw1,
      '-loop', '1', '-t', seg1.durationSec.toFixed(3), '-i', brd1,
      '-loop', '1', '-t', seg1.durationSec.toFixed(3), '-i', stmp1,
      '-filter_complex', `[0:v][1:v]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1];[v1][2:v]overlay=0:0:enable='lt(t,${dSec1})'[v2];[v2][3:v]overlay=0:0:enable='gte(t,${dSec1})'[vout]`,
      '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', mp4_1,
    ]);
    for (const c of seg1.cues) allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
    cursorSec += seg1.durationSec;

    // SMASH CUT: 1.1s Title Slam
    const slamPng = path.join(TMP_DIR, 'c06_slam.png');
    const mp4_slam = path.join(TMP_DIR, 'c06_slam.mp4');
    await renderFullScreenCardPng(browser, baseUrl, {
      width: REEL_W,
      height: REEL_H,
      headline: 'SKILL ISSUE. WATCH THIS 👇',
      subline: 'DETERMINISTIC BOT TAKEOVER 🤖',
      mode: 'slam',
      outPath: slamPng,
    });
    await encodeStillSegmentMp4(slamPng, 1.1, mp4_slam);
    allCues.push({ path: sharedSfx('title_slam_hit'), delaySec: Number(cursorSec.toFixed(4)), maxDurSec: 1.05, gain: 1.0 });
    cursorSec += 1.1;

    // PART 2: Clean Bot Win + Victory Confetti (~7.5s)
    const raw2 = path.join(TMP_DIR, 'c06_raw2.mp4');
    const bg2 = path.join(TMP_DIR, 'c06_bg2.png');
    const brd2 = path.join(TMP_DIR, 'c06_brd2.png');
    const stmp2 = path.join(TMP_DIR, 'c06_stmp2.png');
    const mp4_2 = path.join(TMP_DIR, 'c06_part2.mp4');

    const seg2 = await recordTrapSegment(page, { kind: 'shy_door_win' }, raw2, {
      outW: GAME_BOX_W,
      outH: GAME_BOX_H,
      postFreezeFrames: 290, // ~4.8s confetti celebration -> hits 13.4-14.2s cleanly
      doFreeze: false,
    });
    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: 'PEOPLE SAID THIS LEVEL IS IMPOSSIBLE 💀',
      stampText: '',
      ctaText: 'CAN YOU BEAT IT IN < 5 TRIES?',
      badgeText: 'BOT CLEAR · 0 DEATHS 🤖',
      bgPath: bg2,
      stampPath: brd2,
    });
    await renderReelBaseAndStampPngs(browser, baseUrl, {
      hookText: 'PEOPLE SAID THIS LEVEL IS IMPOSSIBLE 💀',
      stampText: 'CAN YOU BEAT IT IN UNDER 5 TRIES? 👇',
      ctaText: 'PLAY FREE · kalesh-thegame.pages.dev',
      badgeText: 'CLEARED ✅ · 0 DEATHS',
      stampBg: '#10B981',
      stampColor: '#111111',
      bgPath: bg2,
      stampPath: stmp2,
    });
    const wSec = ((seg2.winFrame ?? 0) / 60).toFixed(4);
    await runProcess('ffmpeg', [
      '-y', '-loop', '1', '-t', seg2.durationSec.toFixed(3), '-i', bg2,
      '-i', raw2,
      '-loop', '1', '-t', seg2.durationSec.toFixed(3), '-i', brd2,
      '-loop', '1', '-t', seg2.durationSec.toFixed(3), '-i', stmp2,
      '-filter_complex', `[0:v][1:v]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1];[v1][2:v]overlay=0:0:enable='lt(t,${wSec})'[v2];[v2][3:v]overlay=0:0:enable='gte(t,${wSec})'[vout]`,
      '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', mp4_2,
    ]);
    for (const c of seg2.cues) allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
    cursorSec += seg2.durationSec;

    const concatList = path.join(TMP_DIR, 'c06_concat.txt');
    const mergedVideo = path.join(TMP_DIR, 'c06_merged.mp4');
    fs.writeFileSync(
      concatList,
      [mp4_1, mp4_slam, mp4_2].map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n')
    );
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { filename, durationSec: Number(cursorSec.toFixed(2)) };
  } finally {
    await ctx.close();
  }
}

/** Clip 07: Clean Widescreen Full-Bleed Trailer (1920x1080, ~16s — zero vertical framing, end card) */
async function buildRedditLandscapeTrailer(browser, baseUrl) {
  const filename = '07_reddit_landscape_trailer.mp4';
  const finalOut = path.join(OUT_DIR, filename);

  const specs = [
    { kind: 'shy_door_fail', fastPace: true, deathMeme: 'emotional_damage' },
    { kind: 'mummy_call_fail', fastPace: true },
    { kind: 'volume_overload_fail', fastPace: true },
    { kind: 'low_battery_fail', fastPace: true, deathMeme: 'dramatic_serial_sting' },
    { kind: 'vip_cardboard_fail', fastPace: true, deathMeme: 'faaah' },
  ];

  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const segFiles = [];
  const allCues = [];
  let cursorSec = 0;

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });
    await installCaptureHarness(page);

    for (let i = 0; i < specs.length; i++) {
      const segMp4 = path.join(TMP_DIR, `c07_seg_${i}.mp4`);
      const seg = await recordTrapSegment(page, specs[i], segMp4, {
        outW: LAND_W,
        outH: LAND_H,
        postFreezeFrames: 45, // punchy ~2.9s segment pacing -> ~16.5s total w/ endcard
        impactZoom: 1.12,
        doFreeze: true,
      });
      for (const c of seg.cues) {
        allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
      }
      cursorSec += seg.durationSec;
      segFiles.push(segMp4);
    }

    // 2.2s Crisp Paper-Ink End Card (1920x1080)
    const endPng = path.join(TMP_DIR, 'c07_endcard.png');
    const endMp4 = path.join(TMP_DIR, 'c07_endcard.mp4');
    await renderFullScreenCardPng(browser, baseUrl, {
      width: LAND_W,
      height: LAND_H,
      headline: '26 LEVELS · PLAY FREE IN BROWSER',
      subline: 'kalesh-thegame.pages.dev',
      mode: 'endcard',
      outPath: endPng,
    });
    await encodeStillSegmentMp4(endPng, 2.2, endMp4);
    allCues.push({ path: sharedSfx('title_slam_hit'), delaySec: Number(cursorSec.toFixed(4)), maxDurSec: 2.0, gain: 0.95 });
    allCues.push({ path: sharedSfx('sarcastic_claps'), delaySec: Number((cursorSec + 0.18).toFixed(4)), maxDurSec: 1.9, gain: 0.8 });
    cursorSec += 2.2;
    segFiles.push(endMp4);

    const concatList = path.join(TMP_DIR, 'c07_concat.txt');
    const mergedVideo = path.join(TMP_DIR, 'c07_merged.mp4');
    fs.writeFileSync(concatList, segFiles.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { filename, durationSec: Number(cursorSec.toFixed(2)) };
  } finally {
    await ctx.close();
  }
}

function writePostingSheet(reportsByFile) {
  const dur = (f) => reportsByFile[f]?.durationSec ? `${reportsByFile[f].durationSec.toFixed(2)}s` : '—';
  const md = `# KALESH — Short-Form & Social Posting Sheet

All links below assume direct web launch:
- **Instagram Reels / YouTube Shorts Bio CTA:** \`https://kalesh-thegame.pages.dev\`
- **Reddit / X / Indie Threads Link:** \`https://kalesh-thegame.itch.io/kalesh\`

---

## Clip Schedule & Copy

| # | File | Format / Duration | Hook & Concept | Suggested Caption | Pinned Comment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **01** | \`01_reel_shy_door.mp4\` | 9:16 (${dur('01_reel_shy_door.mp4')}) | LVL 02 Shy Exit Door bolts into spikes | Wait for the green door on Level 2 💀 No downloads — runs straight in your phone browser. #indiegame #platformer #ragegame #kalesh | Play free in your browser (26 levels, works in mobile portrait): https://kalesh-thegame.pages.dev 🎮💀 |
| **02** | \`02_reel_chai_break.mp4\` | 9:16 (${dur('02_reel_chai_break.mp4')}) | LVL 26 Tea Express + Fake VIP Exit cardboard | Even the ferry takes a tea break mid-level... and don't trust the VIP Exit 😭☕ #indiegames #browsergame #trollgame #gamedev | Beat Level 26 without getting baited by the VIP door 👉 https://kalesh-thegame.pages.dev |
| **03** | \`03_reel_ui_betrayal.mp4\` | 9:16 (${dur('03_reel_ui_betrayal.mp4')}) | LVL 23 Fake 1% Battery shutdown ambush | My own game faked a 1% Low Battery popup right over the melting floor 😭🪫 #gamedev #html5game #indiegame #trolllevel | Yes, the 1% popup actually got playtesters 💀 Play free: https://kalesh-thegame.pages.dev |
| **04** | \`04_reel_jump_emi_or_floor.mp4\` | 9:16 (${dur('04_reel_jump_emi_or_floor.mp4')}) | LVL 17 Jump Ka EMI (7 jump budget seizure) | What if you only got 7 jumps per level on EMI? 😭💸 #indiegame #gamedesign #ragequit #kalesh | Jump budget ran out right before the ledge 💀 Try Level 17 free: https://kalesh-thegame.pages.dev |
| **05** | \`05_reel_chaos_montage.mp4\` | 9:16 (${dur('05_reel_chaos_montage.mp4')}) | **PIN THIS REEL:** 5 betrayals in 14s | 5 ways KALESH ruins your trust in under 15 seconds 💀 Doors run away, Mom calls mid-jump, and 1% battery panics you. | Comment your death count on Level 2 👇 Play free (zero installs): https://kalesh-thegame.pages.dev |
| **06** | \`06_reel_impossible_vs_bot.mp4\` | 9:16 (${dur('06_reel_impossible_vs_bot.mp4')}) | Comment Bait: Fail vs Deterministic QA Bot Clear | Playtesters called Level 2 unfair, so I made the deterministic QA bot beat it with 0 deaths 🤖👀 | Drop your attempt count below! Think you can beat the bot? 👉 https://kalesh-thegame.pages.dev |
| **07** | \`07_reddit_landscape_trailer.mp4\` | 16:9 (${dur('07_reddit_landscape_trailer.mp4')}) | Widescreen full-bleed trailer (Reddit / X / LinkedIn) | I built a 26-stage Paper-Ink rage-bait platformer in vanilla HTML5 Canvas & ES6 modules with zero runtime dependencies and 107 automated deterministic Playwright QA bots verifying every trap & clear. | Try all 26 chambers free in browser (or itch.io): https://kalesh-thegame.itch.io/kalesh |

---

## Core Hashtag Sets
- **Instagram Reels / YT Shorts:** \`#indiegame #gamedev #browsergame #ragegame #platformer #html5game #indiedev #trollgame #kalesh #shorts\`
- **Reddit Subreddits:** \`r/WebGames\`, \`r/IndieGaming\`, \`r/playmygame\`, \`r/gamedev\` (Screenshot Saturday)
`;
  fs.writeFileSync(path.join(OUT_DIR, 'POSTING_SHEET.md'), md, 'utf8');
}

async function main() {
  const selectedClips = parseClipFilter(process.argv.slice(2));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(TMP_DIR)) {
    try {
      fs.rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {}
  }
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const singleClipDefs = [
    {
      id: '01',
      filename: '01_reel_shy_door.mp4',
      hook: '99% RAGE QUIT ON LEVEL 2 💀',
      stamp: 'THE DOOR LITERALLY RAN AWAY 🚪🏃',
      cta: 'PLAY FREE IN BROWSER · kalesh-thegame.pages.dev',
      seg: { kind: 'shy_door_fail', fastPace: false, deathMeme: 'emotional_damage', postSfx: 'sarcastic_claps' },
      postFreezeFrames: 245,
    },
    {
      id: '02',
      filename: '02_reel_chai_break.mp4',
      hook: 'NEVER TRUST THE VIP EXIT 🚪',
      stamp: 'IT WAS CARDBOARD. 🤡',
      cta: 'PLAY FREE IN BROWSER · kalesh-thegame.pages.dev',
      seg: { kind: 'vip_cardboard_fail', fastPace: false, deathMeme: 'faaah', postSfx: 'sarcastic_claps' },
      postFreezeFrames: 225,
    },
    {
      id: '03',
      filename: '03_reel_ui_betrayal.mp4',
      hook: 'MY GAME JUST FAKED 1% BATTERY 😭',
      stamp: 'TRUST ISSUES UNLOCKED 💀',
      cta: 'PLAY FREE IN BROWSER · kalesh-thegame.pages.dev',
      seg: { kind: 'low_battery_fail', fastPace: false, deathMeme: 'kanchana_jumpscare' },
      postFreezeFrames: 195,
    },
    {
      id: '04',
      filename: '04_reel_jump_emi_or_floor.mp4',
      hook: 'TRUST ISSUES IN 4 SECONDS ⏱️',
      stamp: 'JUMP EMI BOUNCED 💸',
      cta: 'PLAY FREE IN BROWSER · kalesh-thegame.pages.dev',
      seg: { kind: 'jump_emi_fail', fastPace: false, deathMeme: 'meri_jung_sad' },
      postFreezeFrames: 235,
    },
  ];

  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable(chromium);
  const server = await startStaticServer();
  let browser;
  const results = {};

  try {
    browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

    for (const cfg of singleClipDefs) {
      if (!selectedClips.has(cfg.id)) continue;
      console.log(`\n▶ Generating Clip ${cfg.id}: ${cfg.filename}...`);
      const res = await buildSingleReelMp4(browser, server.url, cfg);
      results[cfg.filename] = { ...res, expectedW: REEL_W, expectedH: REEL_H, minDur: 8, maxDur: 11 };
    }

    if (selectedClips.has('05')) {
      console.log('\n▶ Generating Clip 05: 05_reel_chaos_montage.mp4...');
      const res = await buildChaosMontageReel(browser, server.url);
      results[res.filename] = { ...res, expectedW: REEL_W, expectedH: REEL_H, minDur: 13, maxDur: 16 };
    }

    if (selectedClips.has('06')) {
      console.log('\n▶ Generating Clip 06: 06_reel_impossible_vs_bot.mp4...');
      const res = await buildImpossibleVsBotReel(browser, server.url);
      results[res.filename] = { ...res, expectedW: REEL_W, expectedH: REEL_H, minDur: 13, maxDur: 16 };
    }

    if (selectedClips.has('07')) {
      console.log('\n▶ Generating Clip 07: 07_reddit_landscape_trailer.mp4...');
      const res = await buildRedditLandscapeTrailer(browser, server.url);
      results[res.filename] = { ...res, expectedW: LAND_W, expectedH: LAND_H, minDur: 15, maxDur: 18 };
    }

    console.log('\n=== VERIFYING GENERATED MP4 STREAMS & AUDIO VOLUME ===');
    for (const [fname, meta] of Object.entries(results)) {
      const fullPath = path.join(OUT_DIR, fname);
      const probe = await probeMedia(fullPath);
      const v = probe.streams?.find((s) => s.codec_type === 'video') || {};
      const a = probe.streams?.find((s) => s.codec_type === 'audio') || {};
      const dur = Number(probe.format?.duration || 0);
      const sizeMb = (Number(probe.format?.size || fs.statSync(fullPath).size) / (1024 * 1024)).toFixed(2);
      const meanDb = await detectMeanVolumeDb(fullPath);

      console.log(
        `  ✓ ${fname}: ${v.width}x${v.height} @ ${v.r_frame_rate} (${v.codec_name}/${v.pix_fmt}) + ${a.codec_name} | ${dur.toFixed(2)}s | meanVol=${meanDb}dB | ${sizeMb} MB`
      );

      if (v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' || a.codec_name !== 'aac') {
        throw new Error(`Codec mismatch on ${fname}: video=${v.codec_name}/${v.pix_fmt} audio=${a.codec_name}`);
      }
      if (v.width !== meta.expectedW || v.height !== meta.expectedH) {
        throw new Error(`Dimension mismatch on ${fname}: got ${v.width}x${v.height}`);
      }
      if (meanDb <= -35) {
        throw new Error(`Audio too quiet or silent on ${fname}: ${meanDb} dB`);
      }
      if (dur < meta.minDur || dur > meta.maxDur) {
        throw new Error(`Duration out of target range [${meta.minDur}..${meta.maxDur}s] for ${fname}: ${dur.toFixed(2)}s`);
      }
      results[fname].durationSec = dur;
      results[fname].sizeMb = sizeMb;
      results[fname].meanDb = meanDb;
    }

    writePostingSheet(results);
    console.log(`\n✓ Wrote ${path.relative(ROOT_DIR, path.join(OUT_DIR, 'POSTING_SHEET.md')).replace(/\\/g, '/')}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close();
    try {
      if (fs.existsSync(TMP_DIR)) fs.rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('MARKETING CLIP GENERATION FAILED:', err);
  process.exit(1);
});
