#!/usr/bin/env node
/**
 * KALESH — Hollywood Suspense-Comedy Trailer Factory
 *
 * Generates 2 distinct Hollywood launch trailers in BOTH 9:16 Vertical (1080x1920)
 * and 16:9 Widescreen (1920x1080) = 4 final MP4s into `exports/final_trailers/`
 * plus `exports/final_trailers/TRAILER_POSTING_GUIDE.md`.
 *
 *   Trailer 1 ("THE BETRAYAL" · 32-38s):
 *     - trailer01_hollywood_suspense_9x16.mp4  (1080x1920, 60 FPS)
 *     - trailer01_hollywood_suspense_16x9.mp4  (1920x1080, 60 FPS)
 *   Trailer 2 ("26 WAYS TO LOSE YOUR MIND" · 28-34s):
 *     - trailer02_comedy_death_trailer_9x16.mp4 (1080x1920, 60 FPS)
 *     - trailer02_comedy_death_trailer_16x9.mp4 (1920x1080, 60 FPS)
 *
 * Features:
 *   - Procedural 48kHz stereo WAV cinema SFX (cinema_braaam, trailer_boom,
 *     tension_riser, heartbeat_slow, record_scratch, ecg_flatline) collided with
 *     restored meme & comedy MP3s from `assets/sounds/meme/` + `assets/sounds/`.
 *   - Real gameplay captured once per segment at 1920x1080 @ 60 FPS via Playwright.
 *   - Strict SSD cleanup: deletes `.tmp_trailer_work/<trailer_id>/` right after
 *     validation and deletes `.tmp_trailer_work/` unconditionally in `finally`.
 *
 * Usage:
 *   node scripts/generate_hollywood_trailers.mjs --trailer=all
 *   node scripts/generate_hollywood_trailers.mjs --trailer=1
 *   node scripts/generate_hollywood_trailers.mjs --trailer=2
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'exports', 'final_trailers');
const TMP_ROOT = path.join(ROOT_DIR, '.tmp_trailer_work');
const SFX_TMP = path.join(TMP_ROOT, 'sfx');

const REEL_W = 1080;
const REEL_H = 1920;
const GAME_BOX_X = 40;
const GAME_BOX_Y = 540;
const GAME_BOX_W = 1000;
const GAME_BOX_H = 562;

const LAND_W = 1920;
const LAND_H = 1080;

const SHAKE_OFFSETS = Object.freeze([
  [-18, 13],
  [16, -14],
  [-14, 11],
  [11, -9],
  [-8, 6],
  [5, -4],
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

function cinemaWav(name) {
  return path.join(SFX_TMP, `${name}.wav`);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseTrailerFilter(argv) {
  let argVal = 'all';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--trailer=')) argVal = a.slice('--trailer='.length).trim();
    else if (a === '--trailer' && i + 1 < argv.length) argVal = argv[++i].trim();
  }
  if (argVal === 'all') return new Set(['1', '2']);
  return new Set(
    argVal
      .split(',')
      .map((s) => s.trim().replace(/^0+/, ''))
      .filter(Boolean)
  );
}

// ─── Procedural 48kHz Stereo WAV Hollywood Sound Design Synthesizer ──────────
function writeStereoWav(outPath, durationSec, sampleRate, sampleFn) {
  const numSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const dataBytes = numSamples * 4; // 2 channels * 16-bit PCM
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // Stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  const leftArr = new Float32Array(numSamples);
  const rightArr = new Float32Array(numSamples);
  let peak = 1e-6;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const [l, r] = sampleFn(t, i, durationSec, sampleRate);
    leftArr[i] = l;
    rightArr[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
  }

  const norm = peak > 0.92 ? 0.92 / peak : 0.9 / Math.max(peak, 0.2);
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, leftArr[i] * norm));
    const r = Math.max(-1, Math.min(1, rightArr[i] * norm));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(outPath, buf);
}

function synthAllCinemaSfx() {
  fs.mkdirSync(SFX_TMP, { recursive: true });
  const SR = 48000;
  let detSeed = 20261214;
  const nextNoise = () => {
    detSeed = (detSeed * 1664525 + 1013904223) >>> 0;
    return (detSeed / 0x7fffffff) - 1.0;
  };
  const saw = (phase) => 2 * (phase - Math.floor(phase + 0.5));

  // 1. cinema_braaam.wav (2.2s): Deep stacked brass horn drop + dark reverb tail
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  let pSub = 0;
  let lpL = 0;
  let lpR = 0;
  writeStereoWav(cinemaWav('cinema_braaam'), 2.2, SR, (t, _i, dur) => {
    const bend = 1 - 0.04 * (t / dur);
    p1 += (55 * bend) / SR;
    p2 += (82.41 * bend) / SR;
    p3 += (110.2 * bend) / SR;
    pSub += (27.5 * bend) / SR;

    const attack = Math.min(1, t / 0.085);
    const decay = Math.exp(-t * 1.15);
    const endFade = t > dur - 0.28 ? Math.max(0, (dur - t) / 0.28) : 1;
    const rawL = (saw(p1) * 0.45 + saw(p2 + 0.13) * 0.32 + saw(p3) * 0.22 + Math.sin(pSub * Math.PI * 2) * 0.5) * attack * decay;
    const rawR = (saw(p1 + 0.09) * 0.45 + saw(p2) * 0.32 + saw(p3 + 0.21) * 0.22 + Math.sin((pSub + 0.03) * Math.PI * 2) * 0.5) * attack * decay;
    const cutoff = 0.04 + 0.12 * Math.exp(-t * 1.4);
    lpL += (rawL - lpL) * cutoff;
    lpR += (rawR - lpR) * cutoff;
    return [Math.tanh(lpL * 2.6) * endFade, Math.tanh(lpR * 2.6) * endFade];
  });

  // 2. trailer_boom.wav (1.4s): 120Hz -> 34Hz punchy sub-drop + filtered transient
  let bPhase = 0;
  let bNoise = 0;
  writeStereoWav(cinemaWav('trailer_boom'), 1.4, SR, (t, _i, dur) => {
    const freq = 34 + 88 * Math.exp(-t * 16);
    bPhase += freq / SR;
    const sub = Math.sin(bPhase * Math.PI * 2) * Math.min(1, t / 0.008) * Math.exp(-t * 3.1);
    const snapEnv = Math.exp(-t * 38);
    bNoise += (nextNoise() - bNoise) * 0.22;
    const snap = bNoise * snapEnv * 0.65;
    const tailFade = t > dur - 0.18 ? Math.max(0, (dur - t) / 0.18) : 1;
    const v = Math.tanh((sub * 1.35 + snap) * 1.3) * tailFade;
    return [v, v * 0.98];
  });

  // 3. tension_riser.wav (3.5s): Rising high-pass noise sweep + accelerating metallic pulse -> dead cut
  let rPhase = 0;
  let rHp = 0;
  let rPrev = 0;
  let rLp = 0;
  writeStereoWav(cinemaWav('tension_riser'), 3.5, SR, (t, _i, dur) => {
    if (t >= dur - 0.035) return [0, 0];
    const p = t / (dur - 0.035);
    const f = 140 * Math.pow(16, p);
    rPhase += f / SR;
    const env = Math.pow(p, 1.85);
    const n = nextNoise();
    rHp = 0.94 * (rHp + n - rPrev);
    rPrev = n;
    rLp += (rHp - rLp) * (0.04 + 0.45 * p);
    const pulseRate = 2.5 + 11 * Math.pow(p, 2);
    const pulse = Math.pow(Math.max(0, Math.sin(t * pulseRate * Math.PI * 2)), 6) * env * 0.35;
    const sL = Math.tanh((rLp * 0.55 + Math.sin(rPhase * Math.PI * 2) * 0.32 + pulse) * env * 1.4);
    const sR = Math.tanh((rLp * 0.52 + Math.sin((rPhase + 0.17) * Math.PI * 2) * 0.32 + pulse) * env * 1.4);
    return [sL, sR];
  });

  // 4. heartbeat_slow.wav (4.0s): Slow ominous thriller lub-dub ... lub-dub
  writeStereoWav(cinemaWav('heartbeat_slow'), 4.0, SR, (t) => {
    const cycle = t % 1.28;
    const beatPulse = (dt, freq0, amp) => {
      if (dt < 0 || dt > 0.28) return 0;
      const env = Math.sin(Math.min(1, dt / 0.025) * Math.PI * 0.5) * Math.exp(-dt * 15);
      const f = freq0 * Math.exp(-dt * 2.5);
      return Math.sin(2 * Math.PI * f * dt) * env * amp;
    };
    const lub = beatPulse(cycle - 0.08, 56, 1.0);
    const dub = beatPulse(cycle - 0.34, 46, 0.72);
    const fade = t > 3.75 ? Math.max(0, (4.0 - t) / 0.25) : 1;
    const v = Math.tanh((lub + dub) * 1.4) * fade;
    return [v, v];
  });

  // 5. record_scratch.wav (0.45s): Crisp vinyl zip cutting drama into comedy
  let rsPhase = 0;
  writeStereoWav(cinemaWav('record_scratch'), 0.45, SR, (t, _i, dur) => {
    const u = t / dur;
    const f =
      u < 0.32
        ? 980 - 720 * (u / 0.32)
        : u < 0.68
          ? 260 + 1080 * ((u - 0.32) / 0.36)
          : 1340 - 1180 * ((u - 0.68) / 0.32);
    rsPhase += f / SR;
    const grit = Math.sin(u * 42) * 0.25 + nextNoise() * 0.08;
    const env = Math.min(1, t / 0.01) * (u > 0.85 ? (1 - u) / 0.15 : 1);
    const v = Math.tanh((saw(rsPhase) * 0.72 + grit) * env * 1.4);
    return [v, v * 0.94];
  });

  // 6. ecg_flatline.wav (1.2s): Comedic hospital beep... beep... beeeeeeeeeep
  writeStereoWav(cinemaWav('ecg_flatline'), 1.2, SR, (t, _i, dur) => {
    let val = 0;
    const pulseTone = (start, end, freq) => {
      if (t >= start && t <= end) {
        const edge = Math.min(1, (t - start) / 0.008, (end - t) / 0.008);
        return (Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(4 * Math.PI * freq * t) * 0.14) * edge;
      }
      return 0;
    };
    val += pulseTone(0.02, 0.12, 1046.5);
    val += pulseTone(0.32, 0.42, 1046.5);
    if (t >= 0.62) {
      const rampIn = Math.min(1, (t - 0.62) / 0.012);
      const fadeOut = t > dur - 0.08 ? Math.max(0, (dur - t) / 0.08) : 1;
      val += (Math.sin(2 * Math.PI * 880 * t) * 0.75 + Math.sin(4 * Math.PI * 880 * t) * 0.12) * rampIn * fadeOut;
    }
    return [val * 0.85, val * 0.85];
  });

  console.log('🔊 Synthesized 6 Hollywood cinema WAV SFX into .tmp_trailer_work/sfx/');
}

async function loadPlaywright() {
  for (const pkg of ['playwright', 'playwright-core']) {
    try {
      return await import(pkg);
    } catch {}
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
    if (cleanUrl === '/_overlay_blank.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body></body></html>');
      return;
    }
    const relPath = cleanUrl === '/' ? 'index.html' : decodeURIComponent(cleanUrl.slice(1));
    const fullPath = path.resolve(ROOT_DIR, relPath);
    if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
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
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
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

function startPipeEncoder(outPath, width = LAND_W, height = LAND_H) {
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
  proc.stderr.on('data', (c) => (stderr += c.toString()));
  const donePromise = new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg pipe exited ${code}:\n${stderr.trim()}`));
    });
  });
  return { proc, donePromise };
}

// ─── Reusable Dual-Format Playwright Overlay Renderer ─────────────────────
const overlayPages = new Map();

async function getOverlayPage(browser, baseUrl, width, height) {
  const key = `${width}x${height}`;
  let entry = overlayPages.get(key);
  if (!entry || entry.page.isClosed()) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/_overlay_blank.html`, { waitUntil: 'domcontentloaded' });
    entry = { ctx, page };
    overlayPages.set(key, entry);
  }
  return entry.page;
}

async function closeAllOverlayPages() {
  for (const { ctx } of overlayPages.values()) {
    try {
      await ctx.close();
    } catch {}
  }
  overlayPages.clear();
}

function renderRichSegments(parts) {
  return parts
    .map((p) => {
      if (typeof p === 'string') return escapeHtml(p);
      return p.red ? `<span class="red">${escapeHtml(p.text)}</span>` : escapeHtml(p.text);
    })
    .join('');
}

/**
 * Render Hollywood Black Thriller Title Card (`#0B0B0B`, subtle grain, tracked white/red cinema text)
 * OR Paper-Ink Smash Title Slam Card (`KALESH`).
 */
async function renderCinemaCardPng(
  browser,
  baseUrl,
  {
    width,
    height,
    theme = 'thriller', // 'thriller' | 'thriller-red' | 'slam' | 'kalesh-end'
    lines = [], // Array of string | Array<{ text, red? }>
    subtitle = '',
    ctaTop = '',
    ctaBottom = '',
    badgeLeft = '',
    outPath,
  }
) {
  const page = await getOverlayPage(browser, baseUrl, width, height);
  const isVertical = height > width;
  const isThriller = theme.startsWith('thriller');
  const bgStyle =
    theme === 'thriller-red'
      ? 'background: radial-gradient(circle at 50% 45%, #2D0909 0%, #0B0B0B 72%);'
      : isThriller
        ? 'background: radial-gradient(circle at 50% 48%, #18181B 0%, #0B0B0B 78%);'
        : `background-color: #F2EEE4;
           background-image:
             linear-gradient(to right, rgba(17, 17, 17, 0.065) 1px, transparent 1px),
             linear-gradient(to bottom, rgba(17, 17, 17, 0.065) 1px, transparent 1px);
           background-size: 36px 36px;`;

  const linesHtml = lines
    .map((ln) => `<div class="headline-line">${Array.isArray(ln) ? renderRichSegments(ln) : escapeHtml(ln)}</div>`)
    .join('');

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
    position: relative;
    ${bgStyle}
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .grain {
    position: absolute;
    inset: 0;
    opacity: ${isThriller ? '0.075' : '0.0'};
    background-image: repeating-linear-gradient(0deg, rgba(255,255,255,0.4) 0 1px, transparent 1px 4px);
    pointer-events: none;
  }
  .scope-top, .scope-bot {
    position: absolute;
    left: 0;
    width: 100%;
    height: ${isVertical ? '0px' : '138px'};
    background: #050505;
    display: ${isThriller && !isVertical ? 'block' : 'none'};
  }
  .scope-top { top: 0; }
  .scope-bot { bottom: 0; }
  .safe-frame {
    position: absolute;
    ${isVertical ? 'left: 52px; top: 260px; width: 860px; height: 1220px;' : 'left: 160px; top: 150px; width: 1600px; height: 780px;'}
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: ${isVertical ? '28px' : '30px'};
  }
  .thriller-title {
    color: #F5F2EA;
    font-size: ${isVertical ? '54px' : '68px'};
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .thriller-title .red { color: #F04438; }
  .thriller-sub {
    color: rgba(245, 242, 234, 0.72);
    font-family: 'JetBrains Mono', monospace;
    font-size: ${isVertical ? '24px' : '26px'};
    font-weight: 800;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
  .brand-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: ${isVertical ? '22px' : '30px'};
  }
  .logo-box {
    background: #FFD60A;
    color: #111111;
    border: 6px solid #111111;
    box-shadow: 10px 10px 0 #111111;
    border-radius: 16px;
    padding: ${isVertical ? '16px 38px' : '18px 54px'};
    font-size: ${isVertical ? '72px' : '106px'};
    font-weight: 700;
    letter-spacing: 0.14em;
    line-height: 1.02;
    transform: rotate(-1.5deg);
  }
  .slam-card {
    background: #FFFFFF;
    color: #111111;
    border: 5px solid #111111;
    box-shadow: 9px 9px 0 #111111;
    border-radius: 14px;
    padding: ${isVertical ? '22px 30px' : '24px 44px'};
    font-size: ${isVertical ? '42px' : '50px'};
    font-weight: 700;
    line-height: 1.16;
    text-transform: uppercase;
  }
  .slam-card .red { color: #F04438; }
  .cta-pill {
    background: #111111;
    color: #FFD60A;
    border: 4px solid #111111;
    box-shadow: 7px 7px 0 #F04438;
    border-radius: 12px;
    padding: ${isVertical ? '14px 26px' : '16px 34px'};
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: ${isVertical ? '21px' : '25px'};
    font-weight: 800;
    letter-spacing: 0.04em;
    line-height: 1.35;
    text-transform: uppercase;
  }
  .cta-top { color: #FFFFFF; margin-bottom: 4px; }
  .badge-itch {
    background: #FFFFFF;
    color: #111111;
    border: 3px solid #111111;
    box-shadow: 4px 4px 0 #111111;
    border-radius: 8px;
    padding: 8px 18px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 18px;
    font-weight: 800;
  }
</style>
</head>
<body>
  <div class="grain"></div>
  <div class="scope-top"></div>
  <div class="scope-bot"></div>
  <div class="safe-frame">
    ${theme === 'kalesh-end' ? `
      <div class="brand-row">
        <svg viewBox="0 0 88 88" width="${isVertical ? 96 : 124}" height="${isVertical ? 96 : 124}">
          <rect x="10" y="10" width="68" height="72" rx="10" fill="#111111"/>
          <rect x="4" y="4" width="68" height="72" rx="10" fill="#38BDF8" stroke="#111111" stroke-width="6"/>
          <circle cx="28" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
          <circle cx="50" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
          <circle cx="30" cy="30" r="3.6" fill="#111111"/>
          <circle cx="52" cy="30" r="3.6" fill="#111111"/>
          <path d="M18 19 L34 24 M60 19 L44 24" stroke="#111111" stroke-width="5.5" stroke-linecap="round"/>
          <rect x="24" y="47" width="30" height="12" rx="4" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
        </svg>
        <div class="logo-box">KALESH</div>
      </div>` : ''}
    <div class="${isThriller ? 'thriller-title' : 'slam-card'}">${linesHtml}</div>
    ${subtitle ? `<div class="${isThriller ? 'thriller-sub' : 'slam-card'}">${escapeHtml(subtitle)}</div>` : ''}
    ${ctaTop || ctaBottom ? `
      <div class="cta-pill">
        ${ctaTop ? `<div class="cta-top">${escapeHtml(ctaTop)}</div>` : ''}
        ${ctaBottom ? `<div>${escapeHtml(ctaBottom)}</div>` : ''}
      </div>` : ''}
    ${badgeLeft ? `<div class="badge-itch">${escapeHtml(badgeLeft)}</div>` : ''}
  </div>
</body>
</html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

/**
 * Render 9:16 Matte Backdrop (dark thriller matte or cream Paper-Ink matte) with optional top hook + CTA.
 */
async function renderVerticalStageBgPng(
  browser,
  baseUrl,
  {
    darkMatte = false,
    topTitle = '',
    ctaText = 'PLAY FREE IN BROWSER · KALESH-THEGAME.PAGES.DEV',
    outPath,
  }
) {
  const page = await getOverlayPage(browser, baseUrl, REEL_W, REEL_H);
  const bgCss = darkMatte
    ? 'background: #0B0B0B;'
    : `background-color: #F2EEE4;
       background-image:
         linear-gradient(to right, rgba(17, 17, 17, 0.06) 1px, transparent 1px),
         linear-gradient(to bottom, rgba(17, 17, 17, 0.06) 1px, transparent 1px);
       background-size: 36px 36px;`;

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
    width: ${REEL_W}px;
    height: ${REEL_H}px;
    overflow: hidden;
    ${bgCss}
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .hook-wrap {
    position: absolute;
    left: 52px;
    top: 250px;
    width: 860px;
    height: 190px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hook-card {
    background: ${darkMatte ? '#18181B' : '#FFFFFF'};
    color: ${darkMatte ? '#F5F2EA' : '#111111'};
    border: 5px solid ${darkMatte ? '#F04438' : '#111111'};
    box-shadow: 8px 8px 0 ${darkMatte ? '#000000' : '#111111'};
    border-radius: 14px;
    padding: 16px 26px;
    font-size: 38px;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
    text-transform: uppercase;
  }
  .game-shadow {
    position: absolute;
    left: ${GAME_BOX_X + 12}px;
    top: ${GAME_BOX_Y + 12}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    background: #111111;
    display: ${darkMatte ? 'none' : 'block'};
  }
  .game-well {
    position: absolute;
    left: ${GAME_BOX_X}px;
    top: ${GAME_BOX_Y}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    background: ${darkMatte ? '#0B0B0B' : '#F7F5EE'};
  }
  .cta-wrap {
    position: absolute;
    left: 52px;
    top: 1420px;
    width: 860px;
    height: 100px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cta-pill {
    background: #111111;
    color: #FFD60A;
    border: 4px solid ${darkMatte ? '#F04438' : '#111111'};
    box-shadow: 6px 6px 0 #F04438;
    border-radius: 10px;
    padding: 14px 24px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }
</style>
</head>
<body>
  ${topTitle ? `<div class="hook-wrap"><div class="hook-card">${escapeHtml(topTitle)}</div></div>` : ''}
  <div class="game-shadow"></div>
  <div class="game-well"></div>
  ${ctaText ? `<div class="cta-wrap"><div class="cta-pill">${escapeHtml(ctaText)}</div></div>` : ''}
</body>
</html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

/**
 * Render transparent overlay PNG (both 9:16 & 16:9 supported!) containing:
 *   - Game bezel (9:16) or 2.39:1 letterbox scope bars (16:9 thriller acts)
 *   - Top badge (`BP: 240/160 💀`, `DEATHS: 48 💀`, `BOT CLEAR 🤖`)
 *   - PLAYER (white Paper-Ink box) & THE GAME (vermilion #F04438 box) dialogue bubbles
 *   - Lower dramatic stamp
 */
async function renderDialogueOverlayPng(
  browser,
  baseUrl,
  {
    width,
    height,
    outPath,
    showBezel = false,
    letterbox16x9 = false,
    badgeText = '',
    badgeBg = '#FFD60A',
    badgeColor = '#111111',
    playerLine = '',
    gameLine = '',
    stampText = '',
  }
) {
  const page = await getOverlayPage(browser, baseUrl, width, height);
  const isVertical = height > width;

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
    background: transparent;
    font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
  }
  .bezel {
    position: absolute;
    left: ${GAME_BOX_X}px;
    top: ${GAME_BOX_Y}px;
    width: ${GAME_BOX_W}px;
    height: ${GAME_BOX_H}px;
    border: 6px solid #111111;
    display: ${isVertical && showBezel ? 'block' : 'none'};
  }
  .lb-top, .lb-bot {
    position: absolute;
    left: 0;
    width: 100%;
    height: 138px;
    background: #050505;
    display: ${!isVertical && letterbox16x9 ? 'block' : 'none'};
  }
  .lb-top { top: 0; }
  .lb-bot { bottom: 0; }
  .badge {
    position: absolute;
    ${isVertical ? 'left: 52px; top: 472px;' : `left: 48px; top: ${letterbox16x9 ? '160px' : '40px'};`}
    background: ${badgeBg};
    color: ${badgeColor};
    border: 4px solid #111111;
    box-shadow: 5px 5px 0 #111111;
    border-radius: 10px;
    padding: 8px 20px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: ${isVertical ? '23px' : '30px'};
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .player-wrap {
    position: absolute;
    ${isVertical ? 'left: 52px; top: 270px; width: 860px; display: flex; justify-content: flex-start;' : `left: 56px; top: ${letterbox16x9 ? '156px' : '44px'}; max-width: 960px;`}
  }
  .player-bubble {
    background: #FFFFFF;
    color: #111111;
    border: 5px solid #111111;
    box-shadow: 7px 7px 0 #111111;
    border-radius: 14px;
    padding: ${isVertical ? '15px 24px' : '16px 28px'};
    font-size: ${isVertical ? '31px' : '34px'};
    font-weight: 700;
    line-height: 1.18;
  }
  .game-wrap {
    position: absolute;
    ${isVertical ? 'left: 52px; top: 1148px; width: 860px; display: flex; justify-content: flex-end;' : `right: 56px; bottom: ${letterbox16x9 ? '156px' : '48px'}; max-width: 960px;`}
  }
  .game-bubble {
    background: #F04438;
    color: #FFFFFF;
    border: 5px solid #111111;
    box-shadow: 7px 7px 0 #111111;
    border-radius: 14px;
    padding: ${isVertical ? '16px 26px' : '18px 30px'};
    font-size: ${isVertical ? '33px' : '36px'};
    font-weight: 700;
    line-height: 1.18;
    transform: rotate(-1.5deg);
  }
  .tag-lbl {
    font-family: 'JetBrains Mono', monospace;
    font-size: ${isVertical ? '17px' : '19px'};
    font-weight: 800;
    letter-spacing: 0.08em;
    opacity: 0.85;
    margin-bottom: 4px;
    text-transform: uppercase;
  }
  .stamp-wrap {
    position: absolute;
    ${isVertical ? 'left: 52px; top: 1150px; width: 860px;' : `left: 0; bottom: ${letterbox16x9 ? '156px' : '54px'}; width: 100%;`}
    display: flex;
    justify-content: center;
  }
  .stamp-card {
    background: #F04438;
    color: #FFFFFF;
    border: 5px solid #111111;
    box-shadow: 8px 8px 0 #111111;
    border-radius: 12px;
    padding: 16px 30px;
    font-size: ${isVertical ? '36px' : '42px'};
    font-weight: 700;
    text-transform: uppercase;
    transform: rotate(-2.5deg);
  }
</style>
</head>
<body>
  <div class="bezel"></div>
  <div class="lb-top"></div>
  <div class="lb-bot"></div>
  ${badgeText ? `<div class="badge">${escapeHtml(badgeText)}</div>` : ''}
  ${playerLine ? `
    <div class="player-wrap">
      <div class="player-bubble">
        <div class="tag-lbl">PLAYER</div>
        <div>${escapeHtml(playerLine)}</div>
      </div>
    </div>` : ''}
  ${gameLine ? `
    <div class="game-wrap">
      <div class="game-bubble">
        <div class="tag-lbl">THE GAME</div>
        <div>${escapeHtml(gameLine)}</div>
      </div>
    </div>` : ''}
  ${stampText ? `<div class="stamp-wrap"><div class="stamp-card">${escapeHtml(stampText)}</div></div>` : ''}
</body>
</html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath, omitBackground: true });
}

async function encodeStillMp4(pngPath, durationSec, outMp4) {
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
    '19',
    '-movflags',
    '+faststart',
    '-an',
    outMp4,
  ]);
}

async function muxMasterAudio(videoOnlyMp4, outFinalMp4, durationSec, cues) {
  const valid = cues.filter((c) => c.path && fs.existsSync(c.path));
  if (valid.length === 0) throw new Error('Audio mux called with zero valid cues');
  const inputs = ['-y', '-i', videoOnlyMp4];
  for (const c of valid) inputs.push('-i', c.path);

  const parts = [`anullsrc=channel_layout=stereo:sample_rate=48000:d=${durationSec.toFixed(3)}[base]`];
  const labels = ['[base]'];

  valid.forEach((cue, i) => {
    const idx = i + 1;
    const delayMs = Math.max(0, Math.round(cue.delaySec * 1000));
    const rem = Math.max(0.18, durationSec - cue.delaySec);
    const durCap = Math.max(0.15, Math.min(cue.maxDurSec ?? 2.8, rem));
    const fadeSt = Math.max(0.03, durCap - 0.12);
    const vol = cue.gain ?? 1.0;
    const lbl = `[s${i}]`;
    parts.push(
      `[${idx}:a]aformat=channel_layouts=stereo:sample_rates=48000,atrim=0:${durCap.toFixed(
        3
      )},afade=t=out:st=${fadeSt.toFixed(3)}:d=0.12,volume=${vol.toFixed(
        2
      )},adelay=${delayMs}|${delayMs}${lbl}`
    );
    labels.push(lbl);
  });

  parts.push(
    `${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,dynaudnorm=f=150:g=9:p=0.92,alimiter=limit=0.95,loudnorm=I=-13:TP=-1.0:LRA=8[aout]`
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

// ─── Playwright Deterministic 1920x1080 Capture Harness ────────────────────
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
        canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX, clientY }));
        canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX, clientY }));
        return levelManager.level?.getLevelState?.() || null;
      },

      step(keys = [], capture = true, zoom = 1.0) {
        const { input, renderer, levelManager, feverMetaTrolls } = window.__engine;
        const actions = Array.isArray(keys) ? keys : keys ? [keys] : [];
        input.setVirtualKeys(actions);

        window.__bots.stepSimulation(1 / 60);

        renderer.roastBubble = null;
        renderer.skipPromptText = '';
        renderer.grayscaleFactor = 0;
        renderer.targetGrayscale = 0;
        feverMetaTrolls?.reset?.();

        const p = levelManager.player;
        const lvState = levelManager.level?.getLevelState?.() || null;
        const px = p.x + p.w * 0.5;
        const py = p.y + p.h * 0.5;

        if (!capture) {
          return { state: levelManager.state, x_t: p.x / 32, y_t: (440 - (p.y + p.h)) / 32, px, py, grounded: p.grounded, lvState };
        }

        levelManager.render();
        const gameCanvas = document.getElementById('game-canvas');
        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';
        if (zoom > 1.001) {
          const fx = Math.max(0.2, Math.min(0.8, px / 960));
          const fy = Math.max(0.2, Math.min(0.8, py / 540));
          const cw = gameCanvas.width / zoom;
          const ch = gameCanvas.height / zoom;
          const sx = Math.max(0, Math.min(gameCanvas.width - cw, fx * gameCanvas.width - cw * fx));
          const sy = Math.max(0, Math.min(gameCanvas.height - ch, fy * gameCanvas.height - ch * fy));
          compCtx.drawImage(gameCanvas, sx, sy, cw, ch, 0, 0, 1920, 1080);
        } else {
          compCtx.drawImage(gameCanvas, 0, 0, gameCanvas.width, gameCanvas.height, 0, 0, 1920, 1080);
        }

        return {
          state: levelManager.state,
          x_t: p.x / 32,
          y_t: (440 - (p.y + p.h)) / 32,
          px,
          py,
          grounded: p.grounded,
          lvState,
          b64: compCanvas.toDataURL('image/png').split(',')[1],
        };
      },

      renderImpactSnapshot({ zoom = 1.16, focusX = 480, focusY = 270, shakeX = 0, shakeY = 0, flashAlpha = 0, confettiTick = -1 } = {}) {
        const gameCanvas = document.getElementById('game-canvas');
        compCtx.save();
        compCtx.fillStyle = '#F7F5EE';
        compCtx.fillRect(0, 0, 1920, 1080);

        const fx = Math.max(0.18, Math.min(0.82, focusX / 960));
        const fy = Math.max(0.18, Math.min(0.82, focusY / 540));
        const cw = gameCanvas.width / zoom;
        const ch = gameCanvas.height / zoom;
        const sx = Math.max(0, Math.min(gameCanvas.width - cw, fx * gameCanvas.width - cw * fx - shakeX * 1.45));
        const sy = Math.max(0, Math.min(gameCanvas.height - ch, fy * gameCanvas.height - ch * fy - shakeY * 1.45));

        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';
        compCtx.drawImage(gameCanvas, sx, sy, cw, ch, 0, 0, 1920, 1080);

        if (confettiTick >= 0) {
          const colors = ['#F04438', '#10B981', '#FFD60A', '#38BDF8', '#111111'];
          for (let i = 0; i < 48; i++) {
            const seed = (i * 7919 + 104729) % 1000;
            const cx = ((seed * 2.1 + (i % 2 === 0 ? 1 : -1) * confettiTick * 3.2) % 1920 + 1920) % 1920;
            const cy = ((seed * 0.8 + confettiTick * (7.2 + (i % 4) * 2.1)) % 1140) - 30;
            compCtx.save();
            compCtx.translate(cx, cy);
            compCtx.rotate((confettiTick * 0.12 + i) * (i % 2 ? 1 : -1));
            compCtx.fillStyle = colors[i % colors.length];
            compCtx.strokeStyle = '#111111';
            compCtx.lineWidth = 3;
            compCtx.fillRect(-11, -6, 22, 12);
            compCtx.strokeRect(-11, -6, 22, 12);
            compCtx.restore();
          }
        }

        if (flashAlpha > 0) {
          compCtx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(3)})`;
          compCtx.fillRect(0, 0, 1920, 1080);
        }
        compCtx.restore();
        return compCanvas.toDataURL('image/png').split(',')[1];
      },
    };
  });
}

async function openPreparedPage(browser, baseUrl) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });
  await installCaptureHarness(page);
  return { ctx, page };
}

/** Record raw 1920x1080 gameplay clip at 60 FPS with exact millisecond impact/trigger telemetry. */
async function captureMasterGameplayClip(
  page,
  kind,
  outMp4,
  { freezeTicks = 30, postFreezeFrames = 90, minTotalFrames = 0, doFreeze = true } = {}
) {
  const enc = startPipeEncoder(outMp4, LAND_W, LAND_H);
  let frameCount = 0;
  let trapTriggerFrame = null;
  let silenceStartFrame = null;
  let deathFrame = null;
  let winFrame = null;

  const stepAndWrite = async (keys, capture = true, zoom = 1.0) => {
    const res = await page.evaluate(({ k, cap, z }) => window.__mk.step(k, cap, z), { k: keys, cap: capture, z: zoom });
    if (capture) {
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(res.b64, 'base64'));
      frameCount += 1;
    }
    return res;
  };

  const pauseCaptured = async (ticks, zoom = 1.0) => {
    for (let i = 0; i < ticks; i++) await stepAndWrite([], true, zoom);
  };

  const triggerDeathFreezeImpact = async (snap) => {
    deathFrame = frameCount;
    if (!doFreeze) return;
    for (let f = 0; f < freezeTicks; f++) {
      const flashAlpha = f === 0 ? 0.94 : f === 1 ? 0.54 : 0;
      const [sx, sy] = f < SHAKE_OFFSETS.length ? SHAKE_OFFSETS[f] : [0, 0];
      const b64 = await page.evaluate(
        ({ fx, fy, shx, shy, fa }) =>
          window.__mk.renderImpactSnapshot({ zoom: 1.16, focusX: fx, focusY: fy, shakeX: shx, shakeY: shy, flashAlpha: fa }),
        { fx: snap.px, fy: snap.py, shx: sx, shy: sy, fa: flashAlpha }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
    const targetPost = minTotalFrames ? Math.max(postFreezeFrames, minTotalFrames - frameCount) : postFreezeFrames;
    for (let f = 0; f < targetPost; f++) {
      const b64 = await page.evaluate(
        ({ fx, fy, allowTick }) => {
          const lm = window.__engine.levelManager;
          if (allowTick && (lm.state === 'HIT_STOP' || (lm.state === 'RESPAWNING' && lm.respawnTimer > 0.14))) {
            window.__mk.step([], false, 1.0);
          }
          lm.render();
          return window.__mk.renderImpactSnapshot({ zoom: 1.11, focusX: fx, focusY: fy });
        },
        { fx: snap.px, fy: snap.py, allowTick: f < 8 }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
  };

  try {
    if (kind === 'sandbox_calm_slowmo') {
      // Fast-forward sandbox up to yellow moving platform arrival -> capture slow-mo 0.6x walk to glowing green exit door!
      await page.evaluate(() => window.__mk.prepareLevel('sandbox'));
      for (let i = 0; i < 24; i++) await stepAndWrite(['right'], false);
      for (let i = 0; i < 14; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 10; i++) await stepAndWrite(['right'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], false);
        if (s.grounded && s.px >= 265) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.px >= 365) break;
      }
      for (let i = 0; i < 300; i++) {
        const platX = await page.evaluate(() => window.__engine.levelManager.level.platforms[3].x);
        if (platX <= 460) break;
        await stepAndWrite([], false);
      }
      for (let i = 0; i < 20; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 14; i++) await stepAndWrite(['right'], false);
      for (let i = 0; i < 120; i++) {
        const ok = await page.evaluate(() => {
          const lm = window.__engine.levelManager;
          const p3 = lm.level.platforms[3];
          return lm.player.grounded && lm.player.y + 34 <= p3.y + 4;
        });
        if (ok) break;
        await stepAndWrite([], false);
      }
      for (let i = 0; i < 300; i++) {
        const platX = await page.evaluate(() => window.__engine.levelManager.level.platforms[3].x);
        if (platX >= 595) break;
        await stepAndWrite([], false);
      }
      for (let i = 0; i < 90; i++) {
        const ok = await page.evaluate(() => {
          const lm = window.__engine.levelManager;
          return lm.player.x >= lm.level.platforms[3].x + 70;
        });
        if (ok) break;
        await stepAndWrite(['right'], false);
      }
      for (let i = 0; i < 20; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.px >= 755) break;
      }
      // Now capture 0.6x slow-mo calm walk right up toward the glowing Exit Door (stop short of clearing so drama peaks!)
      let slowAcc = 0;
      let curPx = 755;
      for (let t = 0; t < 180; t++) {
        const keys = curPx < 826 ? ['right'] : [];
        const z = 1.0 + Math.min(0.05, t * 0.0006);
        const res = await page.evaluate(({ k, zVal }) => window.__mk.step(k, true, zVal), { k: keys, zVal: z });
        curPx = res.px;
        const bBuf = Buffer.from(res.b64, 'base64');
        const nextAcc = slowAcc + 1 / 0.6;
        const copies = Math.floor(nextAcc) - Math.floor(slowAcc);
        slowAcc = nextAcc;
        for (let c = 0; c < copies && frameCount < 180; c++) {
          await writeStreamBuffer(enc.proc.stdin, bBuf);
          frameCount += 1;
        }
        if (frameCount >= 180) break;
      }
    } else if (kind === 'sandbox_cold_open_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('sandbox'));
      await pauseCaptured(28);
      let dieSnap = null;
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true, 1.0 + Math.min(0.04, i * 0.0008));
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('sandbox_cold_open_fail did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'shy_door_suspense_turn') {
      // Slow creeping zoom onto Exit Door + 0.35s dead silence -> door runs away & spikes kill Guddu!
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 13.0) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true, 1.0 + Math.min(0.04, i * 0.001));
        if (s.x_t >= 18.8) break;
      }
      silenceStartFrame = frameCount;
      await pauseCaptured(22, 1.045); // 0.37s dead silence beat before the record scratch!
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true, 1.05);
        if (trapTriggerFrame === null && s.lvState?.doorRan) trapTriggerFrame = frameCount;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('shy_door_suspense_turn did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'shy_door_banter') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 13.0) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true);
        if (trapTriggerFrame === null && s.lvState?.doorRan) trapTriggerFrame = frameCount;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('shy_door_banter did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'floor_slide_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 7.2) break;
      }
      for (let i = 0; i < 4; i++) await stepAndWrite(['right', 'jump'], true);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('floor_slide_fail did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'vip_cardboard_fail') {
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
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 240; i++) {
        const s = await stepAndWrite([], i >= 125);
        if (s.lvState?.ferryPhase === 'docked_right') break;
      }
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('vip_cardboard_fail did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'low_battery_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('rang_badalta_duniya'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.3) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 14.7) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 16.5 && s.lvState?.magentaZoneActive) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['left'], false);
        if (s.x_t >= 20.1) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['left', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['left'], true);
        if (s.x_t >= 22.85) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.grounded && s.x_t >= 23.4 && s.y_t <= 0.6) break;
      }
      let batCued = false;
      let dieSnap = null;
      for (let i = 0; i < 150; i++) {
        const s = await stepAndWrite(batCued ? [] : ['right'], true);
        if (!batCued && s.lvState?.batteryAmbushActive) {
          batCued = true;
          trapTriggerFrame = frameCount;
        }
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap || !batCued) throw new Error(`low_battery_fail failed: bat=${batCued}`);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'emi_bounce_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('jump_ka_emi'));
      for (let j = 0; j < 7; j++) {
        const cap = j >= 5;
        for (let f = 0; f < 4; f++) await stepAndWrite(['jump'], cap);
        for (let f = 0; f < 90; f++) {
          const s = await stepAndWrite([], cap);
          if (s.grounded || s.state !== 'PLAYING') break;
        }
      }
      for (let f = 0; f < 3; f++) await stepAndWrite(['jump'], true);
      await pauseCaptured(4);
      let dieSnap = null;
      for (let f = 0; f < 45; f++) {
        const s = await stepAndWrite(f < 3 ? ['jump'] : [], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('emi_bounce_fail did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'empty_floor_stinger_fail') {
      // aawaz_aa_gayi: empty-looking "100% SOLID FLOOR [OK]" -> Guddu steps gently -> collapses into pit!
      await page.evaluate(() => window.__mk.prepareLevel('aawaz_aa_gayi'));
      await pauseCaptured(36); // tense quiet pause -> "Okay... safe."
      let dieSnap = null;
      for (let i = 0; i < 180; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('empty_floor_stinger_fail did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'volume_overload_banter') {
      await page.evaluate(() => window.__mk.prepareLevel('breaking_kalesh'));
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
      await pauseCaptured(16);
      const vb = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().volBtn);
      let dieSnap = null;
      for (let hit = 1; hit <= 5; hit++) {
        for (let w = 0; w < 30; w++) {
          const s = await stepAndWrite([], true);
          if (!s.lvState?.volDebounceActive) break;
        }
        await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), { x: vb.x + vb.w * 0.5, y: vb.y + vb.h * 0.5 });
        if (hit === 4) trapTriggerFrame = frameCount;
        for (let t = 0; t < 15; t++) {
          const s = await stepAndWrite([], true);
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
        if (dieSnap) break;
      }
      if (!dieSnap) throw new Error('volume_overload_banter did not explode');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'pause_saw_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('pause'));
      let dieSnap = null;
      for (let i = 0; i < 200; i++) {
        const s = await stepAndWrite(['right'], i >= 45);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('pause_saw_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'say_cheese_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('say_cheese'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], i >= 20);
        if (s.x_t >= 9.1) break;
      }
      for (let i = 0; i < 24; i++) await stepAndWrite(['right', 'jump'], true);
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('say_cheese_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'kyc_laser_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('aadat_ka_aadhaar'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 5.8) break;
      }
      for (let i = 0; i < 8; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 9.6) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 14; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 15.6) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['left'], false);
        if (s.x_t <= 16.9) break;
      }
      for (let i = 0; i < 13; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 110; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.y_t >= 1.5 && s.x_t >= 19.6) break;
      }
      for (let i = 0; i < 14; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.lvState?.kycGrabbed) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['left'], i >= 20);
        if (s.x_t <= 17.0) break;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) {
        for (let i = 0; i < 180; i++) {
          const s = await stepAndWrite([], true);
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
      }
      if (!dieSnap) throw new Error('kyc_laser_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'magenta_reverse_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('rang_badalta_duniya'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.3) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 14.7) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 16.5 && s.lvState?.magentaZoneActive) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('magenta_reverse_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'coin_crush_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('budget_khatam'));
      let curX = 0;
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], i >= 18);
        curX = s.x_t;
        if (s.x_t >= 6.8) break;
      }
      await pauseCaptured(8);
      curX = await page.evaluate(() => window.__engine.levelManager.player.x / 32);
      if (curX < 7.25) {
        for (let i = 0; i < 30; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 7.35) break;
        }
      }
      for (let i = 0; i < 14; i++) await stepAndWrite(['jump'], true);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('coin_crush_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'hunter_door_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('darwaza_bhadak_gaya'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.y_t >= 1.5 && s.x_t >= 10.6) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 13.0) break;
      }
      for (let i = 0; i < 14; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 110; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.y_t >= 3.1) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 22.8) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], false);
        if (s.grounded && s.y_t >= 2.0) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['left'], false);
        if (!s.grounded || s.y_t < 1.2) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], false);
        if (s.grounded && s.y_t < 0.8) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('hunter_door_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'mummy_decline_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('signal_gaya'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.75) break;
      }
      for (let i = 0; i < 11; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.lvState?.declineBtn && s.grounded && s.y_t <= 0.6 && s.x_t >= 11.2) break;
      }
      await pauseCaptured(8);
      const btn = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().declineBtn);
      await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), { x: btn.x + btn.w * 0.5, y: btn.y + btn.h * 0.5 });
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('mummy_decline_fast did not die');
      await triggerDeathFreezeImpact(dieSnap);
    } else if (kind === 'free_trial_win_fast') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 100; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 12.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 20.6) break;
      }
      for (let i = 0; i < 6; i++) await stepAndWrite(['right', 'jump'], true);
      let wonSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          wonSnap = s;
          break;
        }
      }
      if (!wonSnap) throw new Error('free_trial_win_fast did not clear');
      winFrame = frameCount;
      const winPost = minTotalFrames ? Math.max(postFreezeFrames, minTotalFrames - frameCount) : postFreezeFrames;
      for (let f = 0; f < winPost; f++) {
        const b64 = await page.evaluate(
          ({ cTick }) => window.__mk.renderImpactSnapshot({ zoom: 1.07, focusX: 840, focusY: 400, confettiTick: cTick }),
          { cTick: f }
        );
        await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
        frameCount += 1;
      }
    } else {
      throw new Error(`Unknown capture kind: ${kind}`);
    }

    enc.proc.stdin.end();
    await enc.donePromise;
    return {
      totalFrames: frameCount,
      durationSec: Number((frameCount / 60).toFixed(4)),
      trapTriggerFrame,
      silenceStartFrame,
      deathFrame,
      winFrame,
    };
  } finally {
    try {
      enc.proc.stdin.end();
    } catch {}
    await Promise.allSettled([enc.donePromise]);
  }
}

/**
 * Render one gameplay segment in BOTH `9:16` (`1080x1920`) and `16:9` (`1920x1080`)
 * using the single master `raw16x9Mp4` capture!
 */
async function renderGameplayDualFormat({
  browser,
  baseUrl,
  tmpDir,
  prefix,
  seg,
  raw16x9Mp4,
  out9x16,
  out16x9,
  darkMatte = false,
  topTitle9x16 = '',
  cta9x16 = 'PLAY FREE IN BROWSER · KALESH-THEGAME.PAGES.DEV',
  overlays = [], // [{ startSec, endSec, badgeText, badgeBg, badgeColor, playerLine, gameLine, stampText }]
  letterbox16x9 = false,
}) {
  const dur = seg.durationSec.toFixed(3);

  // Build 9:16 Composite
  {
    const bg9 = path.join(tmpDir, `${prefix}_bg9.png`);
    await renderVerticalStageBgPng(browser, baseUrl, {
      darkMatte,
      topTitle: topTitle9x16,
      ctaText: cta9x16,
      outPath: bg9,
    });

    const baseOverlay9 = path.join(tmpDir, `${prefix}_ov9_base.png`);
    await renderDialogueOverlayPng(browser, baseUrl, {
      width: REEL_W,
      height: REEL_H,
      showBezel: true,
      outPath: baseOverlay9,
    });

    const inputs = ['-y', '-loop', '1', '-t', dur, '-i', bg9, '-i', raw16x9Mp4, '-loop', '1', '-t', dur, '-i', baseOverlay9];
    const filters = [
      `[1:v]scale=${GAME_BOX_W}:${GAME_BOX_H}:flags=lanczos[g9]`,
      `[0:v][g9]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1]`,
      `[v1][2:v]overlay=0:0[vbase]`,
    ];
    let cur = '[vbase]';
    let idx = 3;
    for (let i = 0; i < overlays.length; i++) {
      const ov = overlays[i];
      if (ov.endSec <= ov.startSec + 0.04) continue;
      const ovPng = path.join(tmpDir, `${prefix}_ov9_${i}.png`);
      await renderDialogueOverlayPng(browser, baseUrl, {
        width: REEL_W,
        height: REEL_H,
        showBezel: false,
        badgeText: ov.badgeText || '',
        badgeBg: ov.badgeBg || '#FFD60A',
        badgeColor: ov.badgeColor || '#111111',
        playerLine: ov.playerLine || '',
        gameLine: ov.gameLine || '',
        stampText: ov.stampText || '',
        outPath: ovPng,
      });
      inputs.push('-loop', '1', '-t', dur, '-i', ovPng);
      const next = `[vo9_${i}]`;
      filters.push(`${cur}[${idx}:v]overlay=0:0:enable='between(t,${ov.startSec.toFixed(4)},${ov.endSec.toFixed(4)})'${next}`);
      cur = next;
      idx++;
    }
    filters.push(`${cur}copy[vout]`);
    await runProcess('ffmpeg', [
      ...inputs,
      '-filter_complex',
      filters.join(';'),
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
      '19',
      '-an',
      out9x16,
    ]);
  }

  // Build 16:9 Composite
  {
    const baseOverlay16 = path.join(tmpDir, `${prefix}_ov16_base.png`);
    await renderDialogueOverlayPng(browser, baseUrl, {
      width: LAND_W,
      height: LAND_H,
      letterbox16x9,
      outPath: baseOverlay16,
    });
    const inputs = ['-y', '-i', raw16x9Mp4, '-loop', '1', '-t', dur, '-i', baseOverlay16];
    const filters = [`[0:v][1:v]overlay=0:0:shortest=1[vbase]`];
    let cur = '[vbase]';
    let idx = 2;
    for (let i = 0; i < overlays.length; i++) {
      const ov = overlays[i];
      if (ov.endSec <= ov.startSec + 0.04) continue;
      const ovPng = path.join(tmpDir, `${prefix}_ov16_${i}.png`);
      await renderDialogueOverlayPng(browser, baseUrl, {
        width: LAND_W,
        height: LAND_H,
        letterbox16x9,
        badgeText: ov.badgeText || '',
        badgeBg: ov.badgeBg || '#FFD60A',
        badgeColor: ov.badgeColor || '#111111',
        playerLine: ov.playerLine || '',
        gameLine: ov.gameLine || '',
        stampText: ov.stampText || '',
        outPath: ovPng,
      });
      inputs.push('-loop', '1', '-t', dur, '-i', ovPng);
      const next = `[vo16_${i}]`;
      filters.push(`${cur}[${idx}:v]overlay=0:0:enable='between(t,${ov.startSec.toFixed(4)},${ov.endSec.toFixed(4)})'${next}`);
      cur = next;
      idx++;
    }
    filters.push(`${cur}copy[vout]`);
    await runProcess('ffmpeg', [
      ...inputs,
      '-filter_complex',
      filters.join(';'),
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
      '19',
      '-an',
      out16x9,
    ]);
  }
}

async function renderCardDualFormat(browser, baseUrl, tmpDir, prefix, durationSec, cardCfg, out9x16, out16x9) {
  const png9 = path.join(tmpDir, `${prefix}_card9.png`);
  const png16 = path.join(tmpDir, `${prefix}_card16.png`);
  await renderCinemaCardPng(browser, baseUrl, { ...cardCfg, width: REEL_W, height: REEL_H, badgeLeft: '', outPath: png9 });
  await renderCinemaCardPng(browser, baseUrl, { ...cardCfg, width: LAND_W, height: LAND_H, outPath: png16 });
  await encodeStillMp4(png9, durationSec, out9x16);
  await encodeStillMp4(png16, durationSec, out16x9);
}

// ─── TRAILER 1: "THE BETRAYAL" (Hollywood Horror-Suspense Parody · 32-38s) ──
async function buildTrailer01(browser, baseUrl, tmpDir) {
  const f9 = 'trailer01_hollywood_suspense_9x16.mp4';
  const f16 = 'trailer01_hollywood_suspense_16x9.mp4';
  const out9 = path.join(OUT_DIR, f9);
  const out16 = path.join(OUT_DIR, f16);

  const { ctx, page } = await openPreparedPage(browser, baseUrl);
  const segs9 = [];
  const segs16 = [];
  const cues = [];
  let cursor = 0;

  const pushCard = async (id, dur, cardCfg, cardAudioFn) => {
    const s9 = path.join(tmpDir, `${id}_9.mp4`);
    const s16 = path.join(tmpDir, `${id}_16.mp4`);
    await renderCardDualFormat(browser, baseUrl, tmpDir, id, dur, cardCfg, s9, s16);
    if (cardAudioFn) cardAudioFn(cursor);
    cursor += dur;
    segs9.push(s9);
    segs16.push(s16);
  };

  try {
    // ACT 1 — Cold Open & Dread (0 .. ~6.6s)
    cues.push({ path: cinemaWav('heartbeat_slow'), delaySec: 0, maxDurSec: 3.9, gain: 0.95 });
    await pushCard(
      'act1_c1',
      1.8,
      { theme: 'thriller', lines: [['EVERY PLATFORMER MAKES YOU ', { text: 'ONE PROMISE...', red: true }]] },
      (t0) => cues.push({ path: cinemaWav('trailer_boom'), delaySec: t0 + 0.04, maxDurSec: 1.35, gain: 1.0 })
    );

    const rawCalm = path.join(tmpDir, 'raw_calm.mp4');
    const segCalm = await captureMasterGameplayClip(page, 'sandbox_calm_slowmo', rawCalm, { doFreeze: false });
    const calm9 = path.join(tmpDir, 'act1_calm_9.mp4');
    const calm16 = path.join(tmpDir, 'act1_calm_16.mp4');
    await renderGameplayDualFormat({
      browser,
      baseUrl,
      tmpDir,
      prefix: 'act1_calm',
      seg: segCalm,
      raw16x9Mp4: rawCalm,
      out9x16: calm9,
      out16x9: calm16,
      darkMatte: true,
      topTitle9x16: 'ACT I · LEVEL 01',
      cta9x16: '',
      letterbox16x9: true,
      overlays: [
        { startSec: 0.2, endSec: segCalm.durationSec - 0.1, badgeText: '0.6x SLOW-MO · SAFE SO FAR', badgeBg: '#18181B', badgeColor: '#F5F2EA' },
      ],
    });
    cursor += segCalm.durationSec;
    segs9.push(calm9);
    segs16.push(calm16);

    await pushCard(
      'act1_c2',
      1.8,
      { theme: 'thriller', lines: [['REACH THE ', { text: 'DOOR.', red: false }], ['WIN THE ', { text: 'GAME.', red: true }]] },
      (t0) => cues.push({ path: cinemaWav('trailer_boom'), delaySec: t0 + 0.02, maxDurSec: 1.35, gain: 1.0 })
    );

    // ACT 2 — The Suspense Turn (~6.6s .. ~13.8s)
    await pushCard(
      'act2_c3',
      1.75,
      { theme: 'thriller-red', lines: [[{ text: 'THIS GAME LIED.', red: true }]], subtitle: 'TRUST NOBODY' },
      (t0) => cues.push({ path: cinemaWav('cinema_braaam'), delaySec: t0 + 0.02, maxDurSec: 2.15, gain: 1.05 })
    );

    const rawShy = path.join(tmpDir, 'raw_shy.mp4');
    const segShy = await captureMasterGameplayClip(page, 'shy_door_suspense_turn', rawShy, {
      freezeTicks: 30,
      postFreezeFrames: 120,
      minTotalFrames: 245,
    });
    const silStartSec = (segShy.silenceStartFrame ?? 45) / 60;
    const deathSec = (segShy.deathFrame ?? 100) / 60;
    const trapSec = (segShy.trapTriggerFrame ?? 78) / 60;

    cues.push({ path: cinemaWav('tension_riser'), delaySec: cursor, maxDurSec: Math.max(0.4, silStartSec), gain: 0.92 });
    // 0.35s DEAD SILENCE (no audio!) -> record_scratch right at betrayal -> bonk + emotional_damage!
    cues.push({ path: cinemaWav('record_scratch'), delaySec: cursor + trapSec, maxDurSec: 0.45, gain: 1.0 });
    cues.push({ path: sharedSfx('cartoon_tiptoe'), delaySec: cursor + trapSec + 0.05, maxDurSec: 0.9, gain: 0.78 });
    cues.push({ path: sharedSfx('bonk'), delaySec: cursor + deathSec, maxDurSec: 0.38, gain: 1.0 });
    cues.push({ path: memeSfx('emotional_damage'), delaySec: cursor + deathSec + 0.04, maxDurSec: 2.4, gain: 1.0 });

    const shy9 = path.join(tmpDir, 'act2_shy_9.mp4');
    const shy16 = path.join(tmpDir, 'act2_shy_16.mp4');
    await renderGameplayDualFormat({
      browser,
      baseUrl,
      tmpDir,
      prefix: 'act2_shy',
      seg: segShy,
      raw16x9Mp4: rawShy,
      out9x16: shy9,
      out16x9: shy16,
      darkMatte: false,
      letterbox16x9: false,
      topTitle9x16: '',
      overlays: [
        { startSec: 0.05, endSec: Math.max(0.2, deathSec - 0.04), badgeText: 'WAIT FOR THE EXIT...', badgeBg: '#FFD60A', badgeColor: '#111111' },
        { startSec: deathSec, endSec: segShy.durationSec, playerLine: 'BRO— DID THE DOOR JUST RUN?!' },
      ],
    });
    cursor += segShy.durationSec;
    segs9.push(shy9);
    segs16.push(shy16);

    // ACT 3 — Escalating Chaos Montage (~13.8s .. ~25.0s)
    // 1. THE FLOORS LIE.
    await pushCard(
      'act3_c1',
      0.95,
      { theme: 'thriller', lines: [['THE ', { text: 'FLOORS LIE.', red: true }]] },
      (t0) => cues.push({ path: cinemaWav('trailer_boom'), delaySec: t0, maxDurSec: 1.2, gain: 1.0 })
    );
    const rawFl = path.join(tmpDir, 'raw_fl.mp4');
    const segFl = await captureMasterGameplayClip(page, 'floor_slide_fail', rawFl, { freezeTicks: 24, postFreezeFrames: 42 });
    const dFl = (segFl.deathFrame ?? 60) / 60;
    cues.push({ path: memeSfx('wrong'), delaySec: cursor + dFl, maxDurSec: 1.0, gain: 0.95 });
    cues.push({ path: memeSfx('eh_frustrated'), delaySec: cursor + dFl + 0.18, maxDurSec: 1.4, gain: 0.92 });
    const fl9 = path.join(tmpDir, 'act3_fl_9.mp4');
    const fl16 = path.join(tmpDir, 'act3_fl_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 'act3_fl', seg: segFl, raw16x9Mp4: rawFl, out9x16: fl9, out16x9: fl16,
      topTitle9x16: 'ACT III · CHAOS ESCALATION',
      overlays: [{ startSec: dFl, endSec: segFl.durationSec, gameLine: 'Zameen bhi bharose layak nahi 💀' }],
    });
    cursor += segFl.durationSec;
    segs9.push(fl9);
    segs16.push(fl16);

    // 2. THE EXITS SCAM YOU.
    await pushCard(
      'act3_c2',
      0.95,
      { theme: 'thriller', lines: [['THE ', { text: 'EXITS SCAM YOU.', red: true }]] },
      (t0) => cues.push({ path: cinemaWav('trailer_boom'), delaySec: t0, maxDurSec: 1.2, gain: 1.0 })
    );
    const rawVip = path.join(tmpDir, 'raw_vip.mp4');
    const segVip = await captureMasterGameplayClip(page, 'vip_cardboard_fail', rawVip, { freezeTicks: 24, postFreezeFrames: 46 });
    const dVip = (segVip.deathFrame ?? 80) / 60;
    cues.push({ path: sharedSfx('goofy_clown_horn'), delaySec: cursor + dVip, maxDurSec: 1.1, gain: 0.96 });
    cues.push({ path: memeSfx('faaah'), delaySec: cursor + dVip + 0.12, maxDurSec: 1.4, gain: 0.95 });
    cues.push({ path: sharedSfx('sarcastic_claps'), delaySec: cursor + dVip + 0.5, maxDurSec: 1.3, gain: 0.8 });
    const vip9 = path.join(tmpDir, 'act3_vip_9.mp4');
    const vip16 = path.join(tmpDir, 'act3_vip_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 'act3_vip', seg: segVip, raw16x9Mp4: rawVip, out9x16: vip9, out16x9: vip16,
      topTitle9x16: 'FREE VIP SHORTCUT?!',
      overlays: [{ startSec: dVip, endSec: segVip.durationSec, gameLine: "Cardboard door. Should've read 🤡" }],
    });
    cursor += segVip.durationSec;
    segs9.push(vip9);
    segs16.push(vip16);

    // 3. EVEN THE SCREEN BETRAYS YOU.
    await pushCard(
      'act3_c3',
      0.95,
      { theme: 'thriller-red', lines: [['EVEN THE ', { text: 'SCREEN', red: true }, ' BETRAYS YOU.']] },
      (t0) => cues.push({ path: cinemaWav('trailer_boom'), delaySec: t0, maxDurSec: 1.2, gain: 1.0 })
    );
    const rawBat = path.join(tmpDir, 'raw_bat.mp4');
    const segBat = await captureMasterGameplayClip(page, 'low_battery_fail', rawBat, { freezeTicks: 24, postFreezeFrames: 42 });
    const tBat = (segBat.trapTriggerFrame ?? 70) / 60;
    const dBat = (segBat.deathFrame ?? 100) / 60;
    cues.push({ path: sharedSfx('glitch_error_pop'), delaySec: cursor + tBat, maxDurSec: 0.9, gain: 0.95 });
    cues.push({ path: memeSfx('dramatic_serial_sting'), delaySec: cursor + dBat, maxDurSec: 1.5, gain: 0.95 });
    const bat9 = path.join(tmpDir, 'act3_bat_9.mp4');
    const bat16 = path.join(tmpDir, 'act3_bat_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 'act3_bat', seg: segBat, raw16x9Mp4: rawBat, out9x16: bat9, out16x9: bat16,
      topTitle9x16: 'WAIT... 1% BATTERY?! 🪫',
      overlays: [{ startSec: dBat, endSec: segBat.durationSec, gameLine: 'Fake OS popup. Real gravity 💀' }],
    });
    cursor += segBat.durationSec;
    segs9.push(bat9);
    segs16.push(bat16);

    const rawEmi = path.join(tmpDir, 'raw_emi.mp4');
    const segEmi = await captureMasterGameplayClip(page, 'emi_bounce_fail', rawEmi, { freezeTicks: 20, postFreezeFrames: 30 });
    const dEmi = (segEmi.deathFrame ?? 55) / 60;
    cues.push({ path: sharedSfx('kyc_rejected_buzzer'), delaySec: cursor + dEmi, maxDurSec: 1.1, gain: 0.95 });
    cues.push({ path: memeSfx('meri_jung_sad'), delaySec: cursor + dEmi + 0.12, maxDurSec: 1.3, gain: 0.92 });
    const emi9 = path.join(tmpDir, 'act3_emi_9.mp4');
    const emi16 = path.join(tmpDir, 'act3_emi_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 'act3_emi', seg: segEmi, raw16x9Mp4: rawEmi, out9x16: emi9, out16x9: emi16,
      topTitle9x16: '0 JUMPS LEFT ON EMI 💸',
      overlays: [{ startSec: dEmi, endSec: segEmi.durationSec, gameLine: 'Bank seized your spacebar.' }],
    });
    cursor += segEmi.durationSec;
    segs9.push(emi9);
    segs16.push(emi16);

    // ACT 4 — Giant Hollywood Title Slam (~5.2s)
    await pushCard(
      'act4_riser',
      1.15,
      { theme: 'thriller', lines: [['CHECK YOUR ', { text: 'BLOOD PRESSURE...', red: true }]] },
      (t0) => cues.push({ path: cinemaWav('tension_riser'), delaySec: Math.max(0, t0 - 2.3), maxDurSec: 3.45, gain: 0.9 })
    );
    await pushCard(
      'act4_slam',
      4.2,
      {
        theme: 'kalesh-end',
        lines: ['26 LEVELS. ZERO MERCY.', [{ text: 'TRUST NOBODY.', red: true }]],
        ctaTop: 'PLAY FREE IN BROWSER · NO DOWNLOAD · PHONE & PC',
        ctaBottom: 'KALESH-THEGAME.PAGES.DEV',
        badgeLeft: 'ALSO PLAYABLE ON ITCH.IO',
      },
      (t0) => {
        cues.push({ path: cinemaWav('cinema_braaam'), delaySec: t0, maxDurSec: 2.2, gain: 1.05 });
        cues.push({ path: sharedSfx('title_slam_hit'), delaySec: t0 + 0.04, maxDurSec: 1.8, gain: 0.95 });
      }
    );

    // ACT 5 — Post-Credits Comedy Stinger (~4.2s)
    await pushCard('act5_gap', 0.45, { theme: 'thriller', lines: ['...'] }, null);
    const rawStinger = path.join(tmpDir, 'raw_stinger.mp4');
    const segStinger = await captureMasterGameplayClip(page, 'empty_floor_stinger_fail', rawStinger, {
      freezeTicks: 24,
      postFreezeFrames: 82,
      minTotalFrames: 215,
    });
    const dSt = (segStinger.deathFrame ?? 100) / 60;
    cues.push({ path: memeSfx('ammi_bacha'), delaySec: cursor + dSt, maxDurSec: 1.35, gain: 0.95 });
    cues.push({ path: cinemaWav('ecg_flatline'), delaySec: cursor + dSt + 0.9, maxDurSec: 1.2, gain: 0.98 });
    const st9 = path.join(tmpDir, 'act5_st_9.mp4');
    const st16 = path.join(tmpDir, 'act5_st_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 'act5_st', seg: segStinger, raw16x9Mp4: rawStinger, out9x16: st9, out16x9: st16,
      topTitle9x16: '',
      overlays: [
        { startSec: 0.15, endSec: Math.max(0.25, dSt - 0.05), badgeText: 'ONE STEP LEFT...', badgeBg: '#FFFFFF', badgeColor: '#111111', playerLine: 'Okay... safe.' },
        { startSec: dSt, endSec: segStinger.durationSec, badgeText: 'BP: 240/160 💀', badgeBg: '#F04438', badgeColor: '#FFFFFF', gameLine: 'Psych. Nothing is safe.' },
      ],
    });
    cursor += segStinger.durationSec;
    segs9.push(st9);
    segs16.push(st16);

    // Concat + Mix both 9:16 & 16:9 Trailer 1 MP4s
    const c9 = path.join(tmpDir, 'concat9.txt');
    const m9 = path.join(tmpDir, 'merged9.mp4');
    fs.writeFileSync(c9, segs9.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', c9, '-c', 'copy', m9]);
    await muxMasterAudio(m9, out9, cursor, cues);

    const c16 = path.join(tmpDir, 'concat16.txt');
    const m16 = path.join(tmpDir, 'merged16.mp4');
    fs.writeFileSync(c16, segs16.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', c16, '-c', 'copy', m16]);
    await muxMasterAudio(m16, out16, cursor, cues);

    return [
      { id: 't1_9x16', filename: f9, expectedW: REEL_W, expectedH: REEL_H, minDur: 32, maxDur: 38 },
      { id: 't1_16x9', filename: f16, expectedW: LAND_W, expectedH: LAND_H, minDur: 32, maxDur: 38 },
    ];
  } finally {
    await ctx.close();
  }
}

// ─── TRAILER 2: "26 WAYS TO LOSE YOUR MIND" (Action-Comedy · 28-34s) ────────
async function buildTrailer02(browser, baseUrl, tmpDir) {
  const f9 = 'trailer02_comedy_death_trailer_9x16.mp4';
  const f16 = 'trailer02_comedy_death_trailer_16x9.mp4';
  const out9 = path.join(OUT_DIR, f9);
  const out16 = path.join(OUT_DIR, f16);

  const { ctx, page } = await openPreparedPage(browser, baseUrl);
  const segs9 = [];
  const segs16 = [];
  const cues = [];
  let cursor = 0;

  try {
    // ACT 1 — Overconfident Cold Open directly in gameplay (~4.9s)
    const rawCold = path.join(tmpDir, 'raw_cold.mp4');
    const segCold = await captureMasterGameplayClip(page, 'sandbox_cold_open_fail', rawCold, {
      freezeTicks: 24,
      postFreezeFrames: 118,
      minTotalFrames: 280,
    });
    const dCold = (segCold.deathFrame ?? 65) / 60;
    cues.push({ path: sharedSfx('bonk'), delaySec: cursor + dCold, maxDurSec: 0.38, gain: 1.0 });
    cues.push({ path: memeSfx('faaah'), delaySec: cursor + dCold + 0.05, maxDurSec: 1.8, gain: 1.0 });
    const c9_1 = path.join(tmpDir, 't2_a1_9.mp4');
    const c16_1 = path.join(tmpDir, 't2_a1_16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 't2_a1', seg: segCold, raw16x9Mp4: rawCold, out9x16: c9_1, out16x9: c16_1,
      topTitle9x16: '',
      overlays: [
        { startSec: 0.05, endSec: Math.max(0.2, dCold - 0.04), playerLine: 'A 2D browser game? Easy. First try.' },
        { startSec: dCold, endSec: segCold.durationSec, playerLine: 'A 2D browser game? Easy. First try.', gameLine: 'First try? Cute.' },
      ],
    });
    cursor += segCold.durationSec;
    segs9.push(c9_1);
    segs16.push(c16_1);

    // ACT 2 — Comedy Argument (Shy Door, VIP Exit, Volume Overload · ~8.2s)
    const banterDefs = [
      {
        id: 't2_bA',
        kind: 'shy_door_banter',
        postFreeze: 62,
        minFrames: 160,
        playerLine: "Okay I'll just jump to the exit—",
        gameLine: 'Catch me first 🏃',
        sfxFn: (seg, t0) => {
          cues.push({ path: sharedSfx('cartoon_tiptoe'), delaySec: t0 + (seg.trapTriggerFrame ?? 45) / 60, maxDurSec: 0.85, gain: 0.82 });
          cues.push({ path: sharedSfx('goofy_clown_horn'), delaySec: t0 + (seg.deathFrame ?? 85) / 60, maxDurSec: 1.0, gain: 0.95 });
          cues.push({ path: memeSfx('aayein'), delaySec: t0 + (seg.deathFrame ?? 85) / 60 + 0.25, maxDurSec: 0.61, gain: 0.94 });
        },
      },
      {
        id: 't2_bB',
        kind: 'vip_cardboard_fail',
        postFreeze: 56,
        minFrames: 162,
        playerLine: "Fine, I'll take the VIP exit!",
        gameLine: 'Reading is free, bro.',
        sfxFn: (seg, t0) => {
          cues.push({ path: sharedSfx('sarcastic_claps'), delaySec: t0 + (seg.deathFrame ?? 80) / 60, maxDurSec: 1.5, gain: 0.92 });
          cues.push({ path: memeSfx('alag_level'), delaySec: t0 + (seg.deathFrame ?? 80) / 60 + 0.2, maxDurSec: 1.2, gain: 0.94 });
        },
      },
      {
        id: 't2_bC',
        kind: 'volume_overload_banter',
        postFreeze: 56,
        minFrames: 168,
        playerLine: 'WHO CODED THIS?!',
        gameLine: 'Skill issue.',
        sfxFn: (seg, t0) => {
          cues.push({ path: sharedSfx('click'), delaySec: t0 + 0.3, maxDurSec: 0.2, gain: 0.8 });
          cues.push({ path: memeSfx('vine_boom'), delaySec: t0 + (seg.deathFrame ?? 90) / 60, maxDurSec: 1.15, gain: 1.0 });
          cues.push({ path: memeSfx('tehelka'), delaySec: t0 + (seg.deathFrame ?? 90) / 60 + 0.14, maxDurSec: 1.4, gain: 0.96 });
        },
      },
    ];

    for (const b of banterDefs) {
      const rawB = path.join(tmpDir, `${b.id}_raw.mp4`);
      const segB = await captureMasterGameplayClip(page, b.kind, rawB, {
        freezeTicks: 22,
        postFreezeFrames: b.postFreeze,
        minTotalFrames: b.minFrames,
      });
      const dB = (segB.deathFrame ?? 70) / 60;
      b.sfxFn(segB, cursor);
      const b9 = path.join(tmpDir, `${b.id}_9.mp4`);
      const b16 = path.join(tmpDir, `${b.id}_16.mp4`);
      await renderGameplayDualFormat({
        browser, baseUrl, tmpDir, prefix: b.id, seg: segB, raw16x9Mp4: rawB, out9x16: b9, out16x9: b16,
        topTitle9x16: '',
        overlays: [
          { startSec: 0.05, endSec: Math.max(0.2, dB - 0.04), playerLine: b.playerLine },
          { startSec: dB, endSec: segB.durationSec, playerLine: b.playerLine, gameLine: b.gameLine },
        ],
      });
      cursor += segB.durationSec;
      segs9.push(b9);
      segs16.push(b16);
    }

    // ACT 3 — Machine-Gun Death-Counter Rampage across 7 traps (~8.6s)
    const rampDefs = [
      { kind: 'pause_saw_fast', preCount: 'DEATHS: 01', hitCount: 'DEATHS: 02 💀', meme: 'takleef', preSfx: 'challan_whistle' },
      { kind: 'say_cheese_fast', preCount: 'DEATHS: 02 💀', hitCount: 'DEATHS: 07 💀', meme: 'shakal_dekhi', preSfx: 'aadhaar_scan_beep' },
      { kind: 'kyc_laser_fast', preCount: 'DEATHS: 07 💀', hitCount: 'DEATHS: 14 💀', meme: 'kanchana_jumpscare', preSfx: 'kyc_rejected_buzzer' },
      { kind: 'magenta_reverse_fast', preCount: 'DEATHS: 14 💀', hitCount: 'DEATHS: 19 💀', meme: 'meri_jung_sad', preSfx: 'glitch_error_pop' },
      { kind: 'coin_crush_fast', preCount: 'DEATHS: 19 💀', hitCount: 'DEATHS: 27 💀', meme: 'curb_credits', preSfx: 'bonk' },
      { kind: 'hunter_door_fast', preCount: 'DEATHS: 27 💀', hitCount: 'DEATHS: 38 💀', meme: 'gta_wasted', preSfx: 'rajpal_shock' },
      { kind: 'mummy_decline_fast', preCount: 'DEATHS: 38 💀', hitCount: 'DEATHS: 48 💀', meme: 'chappal_slap', preSfx: 'chicken_scream' },
    ];

    for (let i = 0; i < rampDefs.length; i++) {
      const r = rampDefs[i];
      const rawR = path.join(tmpDir, `r_${i}.mp4`);
      const segR = await captureMasterGameplayClip(page, r.kind, rawR, {
        freezeTicks: 14,
        postFreezeFrames: 8,
        minTotalFrames: 72,
      });
      const dR = (segR.deathFrame ?? 42) / 60;
      const prePath = sharedSfx(r.preSfx);
      cues.push({ path: fs.existsSync(prePath) ? prePath : memeSfx(r.preSfx), delaySec: cursor + 0.05, maxDurSec: 0.65, gain: 0.8 });
      cues.push({ path: cinemaWav('trailer_boom'), delaySec: cursor + dR, maxDurSec: 0.9, gain: 0.95 });
      cues.push({ path: memeSfx(r.meme), delaySec: cursor + dR + 0.04, maxDurSec: 0.9, gain: 0.95 });

      const r9 = path.join(tmpDir, `r_${i}_9.mp4`);
      const r16 = path.join(tmpDir, `r_${i}_16.mp4`);
      await renderGameplayDualFormat({
        browser, baseUrl, tmpDir, prefix: `t2_r${i}`, seg: segR, raw16x9Mp4: rawR, out9x16: r9, out16x9: r16,
        topTitle9x16: '26 WAYS TO LOSE YOUR MIND',
        overlays: [
          { startSec: 0, endSec: Math.max(0.08, dR - 0.02), badgeText: r.preCount, badgeBg: '#FFD60A', badgeColor: '#111111' },
          { startSec: dR, endSec: segR.durationSec, badgeText: r.hitCount, badgeBg: '#F04438', badgeColor: '#FFFFFF' },
        ],
      });
      cursor += segR.durationSec;
      segs9.push(r9);
      segs16.push(r16);
    }

    // ACT 4 — "Think It's Impossible?" Beatable Bot Clear Flex (~4.7s)
    const slam9 = path.join(tmpDir, 't2_a4_slam9.mp4');
    const slam16 = path.join(tmpDir, 't2_a4_slam16.mp4');
    await renderCardDualFormat(
      browser, baseUrl, tmpDir, 't2_a4_slam', 1.25,
      { theme: 'thriller', lines: [['THINK IT IS ', { text: 'IMPOSSIBLE?', red: true }]], subtitle: 'WATCH THIS.' },
      slam9, slam16
    );
    cues.push({ path: cinemaWav('record_scratch'), delaySec: cursor, maxDurSec: 0.45, gain: 1.0 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.2, maxDurSec: 1.0, gain: 0.9 });
    cursor += 1.25;
    segs9.push(slam9);
    segs16.push(slam16);

    const rawWin = path.join(tmpDir, 'raw_win.mp4');
    const segWin = await captureMasterGameplayClip(page, 'free_trial_win_fast', rawWin, {
      postFreezeFrames: 68,
      minTotalFrames: 215,
      doFreeze: false,
    });
    const wSec = (segWin.winFrame ?? 140) / 60;
    cues.push({ path: sharedSfx('vault_unlock_clank'), delaySec: cursor + 0.9, maxDurSec: 0.8, gain: 0.8 });
    cues.push({ path: memeSfx('win_gta'), delaySec: cursor + wSec, maxDurSec: 1.8, gain: 0.96 });
    const win9 = path.join(tmpDir, 't2_a4_win9.mp4');
    const win16 = path.join(tmpDir, 't2_a4_win16.mp4');
    await renderGameplayDualFormat({
      browser, baseUrl, tmpDir, prefix: 't2_a4_win', seg: segWin, raw16x9Mp4: rawWin, out9x16: win9, out16x9: win16,
      topTitle9x16: 'ACTUALLY 100% BEATABLE 👇',
      overlays: [
        { startSec: 0.05, endSec: Math.max(0.2, wSec - 0.04), badgeText: 'GOD-MODE BOT 🤖', badgeBg: '#38BDF8', badgeColor: '#111111' },
        { startSec: wSec, endSec: segWin.durationSec, badgeText: 'CLEARED ✅ · 0 DEATHS', badgeBg: '#10B981', badgeColor: '#111111' },
      ],
    });
    cursor += segWin.durationSec;
    segs9.push(win9);
    segs16.push(win16);

    // ACT 5 — High-Energy Challenge End Card (~4.6s)
    const end9 = path.join(tmpDir, 't2_end9.mp4');
    const end16 = path.join(tmpDir, 't2_end16.mp4');
    await renderCardDualFormat(
      browser, baseUrl, tmpDir, 't2_end', 4.6,
      {
        theme: 'kalesh-end',
        lines: ['26 HANDCRAFTED TROLL LEVELS', [{ text: 'BEAT LEVEL 5 IN UNDER 10 DEATHS.', red: true }]],
        ctaTop: 'PROVE IT · NO DOWNLOAD · PHONE & PC',
        ctaBottom: 'PLAY FREE NOW · KALESH-THEGAME.PAGES.DEV',
        badgeLeft: 'ALSO ON ITCH.IO',
      },
      end9, end16
    );
    cues.push({ path: cinemaWav('cinema_braaam'), delaySec: cursor, maxDurSec: 2.2, gain: 1.05 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.04, maxDurSec: 1.7, gain: 0.96 });
    cues.push({ path: sharedSfx('sarcastic_claps'), delaySec: cursor + 0.4, maxDurSec: 2.0, gain: 0.8 });
    cursor += 4.6;
    segs9.push(end9);
    segs16.push(end16);

    // Concat + Mix both 9:16 & 16:9 Trailer 2 MP4s
    const c9 = path.join(tmpDir, 'concat9.txt');
    const m9 = path.join(tmpDir, 'merged9.mp4');
    fs.writeFileSync(c9, segs9.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', c9, '-c', 'copy', m9]);
    await muxMasterAudio(m9, out9, cursor, cues);

    const c16 = path.join(tmpDir, 'concat16.txt');
    const m16 = path.join(tmpDir, 'merged16.mp4');
    fs.writeFileSync(c16, segs16.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', c16, '-c', 'copy', m16]);
    await muxMasterAudio(m16, out16, cursor, cues);

    return [
      { id: 't2_9x16', filename: f9, expectedW: REEL_W, expectedH: REEL_H, minDur: 28, maxDur: 34 },
      { id: 't2_16x9', filename: f16, expectedW: LAND_W, expectedH: LAND_H, minDur: 28, maxDur: 34 },
    ];
  } finally {
    await ctx.close();
  }
}

function writeTrailerPostingGuide(reportsByFile) {
  const info = (f) => {
    const r = reportsByFile[f];
    return r ? `${r.durationSec.toFixed(2)}s · ${r.sizeMb} MB` : '—';
  };
  const md = `# KALESH — Hollywood Launch Trailers Posting Guide

All 4 launch trailers live in \`exports/final_trailers/\` with normalized master stereo AAC audio and native \`9:16\` (\`1080×1920\`) / \`16:9\` (\`1920×1080\`) 60 FPS framing.

---

## Trailer 1 — "THE BETRAYAL" (Hollywood Horror-Suspense Parody)
- **Vertical (Reels / Shorts):** \`trailer01_hollywood_suspense_9x16.mp4\` (${info('trailer01_hollywood_suspense_9x16.mp4')})
- **Widescreen (YouTube / Reddit / itch.io):** \`trailer01_hollywood_suspense_16x9.mp4\` (${info('trailer01_hollywood_suspense_16x9.mp4')})
- **Video Title:** \`KALESH — Official "The Betrayal" Launch Trailer (Free Browser Rage Platformer)\`
- **Reels / Shorts Caption:** \`Thought this was a normal platformer until the exit door ran away 💀 Watch till the post-credits scene 😭 #indiegame #browsergame #ragegame #leveldevil #kalesh\`
- **Reddit / YouTube Description:** \`I built KALESH — a 26-level Paper-Ink rage-bait platformer in pure vanilla JS & HTML5 Canvas where the floors, doors, and even fake system popups lie to you. Plays free instantly in phone portrait, landscape, and desktop browsers (zero downloads): https://kalesh-thegame.pages.dev | itch.io: https://kalesh-thegame.itch.io/kalesh\`
- **Pinned Comment:** \`Did you survive past Level 2? Play all 26 levels free right in your phone browser: https://kalesh-thegame.pages.dev 🎮🔥\`

---

## Trailer 2 — "26 WAYS TO LOSE YOUR MIND" (Action-Comedy Death Countdown)
- **Vertical (Reels / Shorts):** \`trailer02_comedy_death_trailer_9x16.mp4\` (${info('trailer02_comedy_death_trailer_9x16.mp4')})
- **Widescreen (YouTube / Reddit / itch.io):** \`trailer02_comedy_death_trailer_16x9.mp4\` (${info('trailer02_comedy_death_trailer_16x9.mp4')})
- **Video Title:** \`KALESH — "26 Ways To Lose Your Mind" | Official Action-Comedy Trailer\`
- **Reels / Shorts Caption:** \`"A 2D browser game? Easy. First try." -> 48 deaths later 💀 Beat Level 5 in under 10 deaths and drop your proof 👇 #indiegame #gamingindia #trollgame #browsergame #funnygaming\`
- **Reddit / YouTube Description:** \`Think KALESH is unfair? Wait for the deterministic QA bot to clear it with 0 deaths in 3 seconds 🤖 Challenge: clear Level 5 in under 10 deaths in your browser: https://kalesh-thegame.pages.dev | itch.io: https://kalesh-thegame.itch.io/kalesh\`
- **Pinned Comment:** \`Can you beat Level 5 in under 10 deaths? Screenshot your BP Medical Report from the game 👇 https://kalesh-thegame.pages.dev\`

---

### Core Hashtags
\`#indiegame #browsergame #ragegame #leveldevil #gamingindia #trollgame #funnygaming #html5game #kalesh\`
`;
  fs.writeFileSync(path.join(OUT_DIR, 'TRAILER_POSTING_GUIDE.md'), md, 'utf8');
}

async function main() {
  const selected = parseTrailerFilter(process.argv.slice(2));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(TMP_ROOT)) fs.rmSync(TMP_ROOT, { recursive: true, force: true });

  // Synthesize procedural Hollywood cinema WAVs cleanly into .tmp_trailer_work/sfx/
  synthAllCinemaSfx();

  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable(chromium);
  const server = await startStaticServer();
  let browser;
  const reports = {};

  async function validateAndWipeTrailerTmp(outputs, trailerTmpDir) {
    for (const meta of outputs) {
      const fullPath = path.join(OUT_DIR, meta.filename);
      const probe = await probeMedia(fullPath);
      const v = probe.streams?.find((s) => s.codec_type === 'video') || {};
      const a = probe.streams?.find((s) => s.codec_type === 'audio') || {};
      const dur = Number(probe.format?.duration || 0);
      const sizeBytes = Number(probe.format?.size || fs.statSync(fullPath).size);
      const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
      const meanDb = await detectMeanVolumeDb(fullPath);

      console.log(
        `  ✓ ${meta.filename}: ${v.width}x${v.height} @ ${v.r_frame_rate} (${v.codec_name}/${v.pix_fmt}) + ${a.codec_name} | ${dur.toFixed(
          2
        )}s | meanVol=${meanDb}dB | ${sizeMb} MB`
      );

      if (v.width !== meta.expectedW || v.height !== meta.expectedH || v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' || a.codec_name !== 'aac') {
        throw new Error(`Stream mismatch on ${meta.filename}: ${JSON.stringify({ v, a })}`);
      }
      if (meanDb < -24 || meanDb > -11) {
        throw new Error(`Audio mean volume ${meanDb} dB out of [-24 .. -11 dB] on ${meta.filename}`);
      }
      if (dur < meta.minDur || dur > meta.maxDur) {
        throw new Error(`Duration ${dur.toFixed(2)}s out of [${meta.minDur}..${meta.maxDur}s] on ${meta.filename}`);
      }
      reports[meta.filename] = { ...meta, durationSec: dur, sizeMb, meanDb };
    }
    fs.rmSync(trailerTmpDir, { recursive: true, force: true });
    console.log(`  🧹 Wiped temp dir ${path.relative(ROOT_DIR, trailerTmpDir).replace(/\\/g, '/')}`);
  }

  try {
    browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

    if (selected.has('1')) {
      const t1Tmp = path.join(TMP_ROOT, 't1');
      fs.mkdirSync(t1Tmp, { recursive: true });
      console.log('\n🎬 Producing Trailer 1: "THE BETRAYAL" (9:16 + 16:9)...');
      const res1 = await buildTrailer01(browser, server.url, t1Tmp);
      await validateAndWipeTrailerTmp(res1, t1Tmp);
    }

    if (selected.has('2')) {
      const t2Tmp = path.join(TMP_ROOT, 't2');
      fs.mkdirSync(t2Tmp, { recursive: true });
      console.log('\n🎬 Producing Trailer 2: "26 WAYS TO LOSE YOUR MIND" (9:16 + 16:9)...');
      const res2 = await buildTrailer02(browser, server.url, t2Tmp);
      await validateAndWipeTrailerTmp(res2, t2Tmp);
    }

    // Backfill durations for any unselected trailer files already present before writing guide
    for (const fn of [
      'trailer01_hollywood_suspense_9x16.mp4',
      'trailer01_hollywood_suspense_16x9.mp4',
      'trailer02_comedy_death_trailer_9x16.mp4',
      'trailer02_comedy_death_trailer_16x9.mp4',
    ]) {
      const p = path.join(OUT_DIR, fn);
      if (!reports[fn] && fs.existsSync(p)) {
        const pr = await probeMedia(p);
        reports[fn] = {
          durationSec: Number(pr.format?.duration || 0),
          sizeMb: (Number(pr.format?.size || fs.statSync(p).size) / (1024 * 1024)).toFixed(2),
        };
      }
    }
    writeTrailerPostingGuide(reports);
    console.log('\n✓ Wrote exports/final_trailers/TRAILER_POSTING_GUIDE.md');
  } finally {
    await closeAllOverlayPages();
    if (browser) await browser.close().catch(() => {});
    await server.close();
    try {
      if (fs.existsSync(TMP_ROOT)) fs.rmSync(TMP_ROOT, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('HOLLYWOOD TRAILER GENERATION FAILED:', err);
  process.exit(1);
});
