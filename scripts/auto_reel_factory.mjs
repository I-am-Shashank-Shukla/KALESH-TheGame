#!/usr/bin/env node
/**
 * KALESH — Fully Automated Rage-Bait Reel Factory (8 Ready-to-Post 9:16 Reels)
 *
 * Exports 8 MP4s + READY_TO_POST.md into `exports/final_reels/`:
 *   01_99_percent_fail_lvl02.mp4          (9-11s)
 *   02_vip_door_scam.mp4                  (9-11s)
 *   03_rage_spiral_3_deaths.mp4           (12-15s)
 *   04_fake_system_troll.mp4              (10-12s)
 *   05_spot_the_trap_comment_bait.mp4     (9-11s)
 *   06_impossible_vs_skill_issue.mp4      (13-16s)
 *   07_volume_or_greed_trap.mp4           (9-11s)
 *   08_all_meme_sounds_chaos_montage.mp4  (15-18s)
 *
 * Guarantees:
 *   - ZERO gameplay edits; BUILD_MODE remains 'direct'.
 *   - 100% coverage of every `.mp3` in `assets/sounds/` + `assets/sounds/meme/`.
 *   - Aggressive SSD safety: `.tmp_reel_work/<id>/` is wiped immediately after
 *     each reel passes ffprobe + volumedetect, and `.tmp_reel_work/` is always
 *     removed in `finally`. Preserves `exports/kalesh-crazygames.zip` and
 *     `exports/crazygames_media/`.
 *
 * Usage:
 *   node scripts/auto_reel_factory.mjs --reel=all
 *   node scripts/auto_reel_factory.mjs --reel=01
 *   node scripts/auto_reel_factory.mjs --reel=03,08
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'exports', 'final_reels');
const TMP_ROOT = path.join(ROOT_DIR, '.tmp_reel_work');

const REEL_W = 1080;
const REEL_H = 1920;
const GAME_BOX_X = 40;
const GAME_BOX_Y = 540;
const GAME_BOX_W = 1000;
const GAME_BOX_H = 562;

const DEATH_FREEZE_TICKS = 39; // 0.65s @ 60 FPS
const VIOLENT_SHAKE_OFFSETS = Object.freeze([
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

function relSoundKey(absPath) {
  return path.relative(ROOT_DIR, absPath).replace(/\\/g, '/');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseReelFilter(argv) {
  let argVal = 'all';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--reel=')) argVal = a.slice('--reel='.length).trim();
    else if (a === '--reel' && i + 1 < argv.length) argVal = argv[++i].trim();
  }
  if (argVal === 'all') return new Set(['01', '02', '03', '04', '05', '06', '07', '08']);
  return new Set(
    argVal
      .split(',')
      .map((s) => s.trim().padStart(2, '0'))
      .filter(Boolean)
  );
}

/** Scan BOTH assets/sounds/*.mp3 and assets/sounds/meme/*.mp3 so zero MP3s are missed. */
function discoverAllMp3Assets() {
  const dirs = [
    path.join(ROOT_DIR, 'assets', 'sounds'),
    path.join(ROOT_DIR, 'assets', 'sounds', 'meme'),
  ];
  const files = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.mp3')) {
        files.push(relSoundKey(path.join(dir, entry.name)));
      }
    }
  }
  return files.sort();
}

/**
 * Deterministic 100% Audio Usage Ledger mapping all 57 MP3s cleanly across Reels 01..08.
 * Every MP3 is verified against disk before encoding begins AND tracked per rendered reel.
 */
const PLANNED_REEL_AUDIO_MAP = Object.freeze({
  '01': [
    relSoundKey(memeSfx('jump')),
    relSoundKey(sharedSfx('cartoon_tiptoe')),
    relSoundKey(memeSfx('record_scratch')),
    relSoundKey(sharedSfx('bonk')),
    relSoundKey(memeSfx('emotional_damage')),
    relSoundKey(sharedSfx('sarcastic_claps')),
  ],
  '02': [
    relSoundKey(sharedSfx('goofy_clown_horn')),
    relSoundKey(memeSfx('yaad_aya')),
    relSoundKey(memeSfx('bone_crack')),
    relSoundKey(memeSfx('faaah')),
    relSoundKey(memeSfx('alag_level')),
  ],
  '03': [
    relSoundKey(memeSfx('wrong')),
    relSoundKey(memeSfx('chalo')),
    relSoundKey(memeSfx('eh_frustrated')),
    relSoundKey(sharedSfx('paint_bucket_splash')),
    relSoundKey(memeSfx('chicken_scream')),
    relSoundKey(memeSfx('dukh_khatam')),
    relSoundKey(memeSfx('saw_gasp')),
    relSoundKey(memeSfx('dramatic_serial_sting')),
    relSoundKey(memeSfx('ammi_bacha')),
    relSoundKey(memeSfx('khatam_tata')),
  ],
  '04': [
    relSoundKey(sharedSfx('glitch_error_pop')),
    relSoundKey(memeSfx('whatsapp_ping')),
    relSoundKey(sharedSfx('aadhaar_scan_beep')),
    relSoundKey(memeSfx('computer_virus')),
    relSoundKey(memeSfx('kanchana_jumpscare')),
    relSoundKey(memeSfx('seen_zone')),
  ],
  '05': [
    relSoundKey(memeSfx('kuchh_to_gadbad')),
    relSoundKey(memeSfx('itna_sannata')),
    relSoundKey(memeSfx('rajpal_shock')),
    relSoundKey(memeSfx('gta_wasted')),
    relSoundKey(memeSfx('aayein')),
  ],
  '06': [
    relSoundKey(memeSfx('mummy_scream')),
    relSoundKey(memeSfx('chappal_slap')),
    relSoundKey(memeSfx('sad_violin')),
    relSoundKey(sharedSfx('title_slam_hit')),
    relSoundKey(sharedSfx('vault_unlock_clank')),
    relSoundKey(memeSfx('win_gta')),
  ],
  '07': [
    relSoundKey(sharedSfx('click')),
    relSoundKey(memeSfx('huss_huss')),
    relSoundKey(memeSfx('vine_boom')),
    relSoundKey(memeSfx('tehelka')),
    relSoundKey(memeSfx('ghop_ghop')),
  ],
  '08': [
    relSoundKey(sharedSfx('challan_whistle')),
    relSoundKey(memeSfx('takleef')),
    relSoundKey(memeSfx('evil_laugh')),
    relSoundKey(memeSfx('captcha_fail')),
    relSoundKey(memeSfx('shakal_dekhi')),
    relSoundKey(sharedSfx('kyc_rejected_buzzer')),
    relSoundKey(memeSfx('kaun_hai_re')),
    relSoundKey(memeSfx('abhi_maza')),
    relSoundKey(memeSfx('meri_jung_sad')),
    relSoundKey(memeSfx('sheru_money')),
    relSoundKey(memeSfx('curb_credits')),
    relSoundKey(memeSfx('wedding_band')),
    relSoundKey(memeSfx('mistri_man_jao')),
    relSoundKey(memeSfx('bhag_arjun')),
  ],
});

/** Clean leftover raw/temp dumps from earlier scripts while strictly preserving portal zip & CrazyGames assets. */
function cleanLegacyTempDumps() {
  if (fs.existsSync(TMP_ROOT)) {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  }
  const removed = [];
  for (const entry of fs.readdirSync(ROOT_DIR, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('.tmp_')) {
      const target = path.join(ROOT_DIR, entry.name);
      fs.rmSync(target, { recursive: true, force: true });
      removed.push(entry.name);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.webm')) {
      const target = path.join(ROOT_DIR, entry.name);
      fs.rmSync(target, { force: true });
      removed.push(entry.name);
    }
  }
  const exportsDir = path.join(ROOT_DIR, 'exports');
  if (fs.existsSync(exportsDir)) {
    for (const entry of fs.readdirSync(exportsDir, { withFileTypes: true })) {
      const target = path.join(exportsDir, entry.name);
      // Preserve exports/kalesh-crazygames.zip, exports/crazygames_media/, final_reels/, marketing_clips/, reels/, kalesh-reel-02/
      if (entry.isDirectory() && (entry.name === 'raw' || entry.name.startsWith('.tmp_') || entry.name === '_tmp')) {
        fs.rmSync(target, { recursive: true, force: true });
        removed.push(`exports/${entry.name}`);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.webm')) {
        fs.rmSync(target, { force: true });
        removed.push(`exports/${entry.name}`);
      }
    }
    const mcTmp = path.join(exportsDir, 'marketing_clips', '_tmp');
    if (fs.existsSync(mcTmp)) {
      fs.rmSync(mcTmp, { recursive: true, force: true });
      removed.push('exports/marketing_clips/_tmp');
    }
  }
  if (removed.length > 0) {
    console.log(`🧹 Cleaned legacy raw/temp dumps: ${removed.join(', ')}`);
  }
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

let sharedOverlayState = null;

async function getOverlayPage(browser, baseUrl) {
  if (!sharedOverlayState || sharedOverlayState.page.isClosed()) {
    const ctx = await browser.newContext({ viewport: { width: REEL_W, height: REEL_H }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/_overlay_blank.html`, { waitUntil: 'domcontentloaded' });
    sharedOverlayState = { ctx, page };
  }
  return sharedOverlayState.page;
}

async function closeOverlayPage() {
  if (sharedOverlayState) {
    try {
      await sharedOverlayState.ctx.close();
    } catch {}
    sharedOverlayState = null;
  }
}

/**
 * Render Paper-Ink Background + Hook + Game Well + Bottom 2-Line CTA (strictly inside IG/YT safe zones).
 *   Top Hook:    y = 250..445, x <= 912 (keeps right 168px > 150px empty)
 *   Game Box:    x = 40..1040, y = 540..1102
 *   Bottom CTA:  y = 1425..1525, x <= 912 (keeps bottom 395px > 350px empty)
 */
async function renderBaseFramePng(
  browser,
  baseUrl,
  { hookText, outPath, ctaTop = 'PLAY FREE IN PHONE BROWSER · NO DOWNLOAD', ctaSub = 'LINK IN BIO — KALESH-THEGAME.PAGES.DEV' }
) {
  const page = await getOverlayPage(browser, baseUrl);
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
    top: 250px;
    width: 856px;
    height: 195px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hook-card {
    background: #FFFFFF;
    border: 5px solid #111111;
    box-shadow: 8px 8px 0 #111111;
    border-radius: 14px;
    padding: 18px 26px;
    color: #111111;
    font-size: 44px;
    font-weight: 700;
    line-height: 1.14;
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
    top: 1425px;
    width: 856px;
    height: 100px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cta-pill {
    background: #111111;
    border: 4px solid #111111;
    box-shadow: 6px 6px 0 #F04438;
    border-radius: 12px;
    padding: 11px 24px;
    text-align: center;
    line-height: 1.28;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
  }
  .cta-top {
    color: #FFFFFF;
    font-size: 19px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .cta-sub {
    color: #FFD60A;
    font-size: 18px;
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
  <div class="cta-wrap">
    <div class="cta-pill">
      <div class="cta-top">${escapeHtml(ctaTop)}</div>
      <div class="cta-sub">${escapeHtml(ctaSub)}</div>
    </div>
  </div>
</body>
</html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

/**
 * Render transparent 1080x1920 layer:
 *   - Optional 6px Gameplay Border (`includeBorder`)
 *   - Optional Left Badge (e.g. BP meter or Chaos # pill)
 *   - Optional Micro-Caption bubble at y = 472 (right of badge, <= 912px)
 *   - Optional Tilted (-3deg) Death/Win Stamp at y = 1150..1340
 *   - Optional Pause-and-Guess Red Arrow callout pointing inside gameplay bezel
 */
async function renderTransparentOverlayPng(
  browser,
  baseUrl,
  {
    outPath,
    includeBorder = true,
    badgeText = '',
    badgeBg = '#FFD60A',
    badgeColor = '#111111',
    microCaption = '',
    alignCaptionRight = false,
    stampText = '',
    stampBg = '#F04438',
    stampColor = '#FFFFFF',
    pauseArrow = null, // { label, fromX, fromY, toX, toY }
  }
) {
  const page = await getOverlayPage(browser, baseUrl);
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
  .bar-row {
    position: absolute;
    left: 52px;
    top: 472px;
    width: 860px;
    height: 54px;
    display: flex;
    align-items: center;
    justify-content: ${badgeText && microCaption ? 'space-between' : alignCaptionRight ? 'flex-end' : badgeText ? 'flex-start' : 'center'};
    gap: 14px;
  }
  .badge {
    background: ${badgeBg};
    color: ${badgeColor};
    border: 4px solid #111111;
    box-shadow: 4px 4px 0 #111111;
    border-radius: 8px;
    padding: 6px 16px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .micro-cap {
    background: #FFFDF7;
    color: #111111;
    border: 4px solid #111111;
    box-shadow: 4px 4px 0 #111111;
    border-radius: 999px;
    padding: 6px 20px;
    font-size: 25px;
    font-weight: 700;
    white-space: nowrap;
  }
  .stamp-wrap {
    position: absolute;
    left: 56px;
    top: 1150px;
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
    transform: rotate(-3deg);
    font-size: 40px;
    font-weight: 700;
    line-height: 1.15;
    text-align: center;
    text-transform: uppercase;
    letter-spacing: -0.01em;
  }
  .guess-box {
    position: absolute;
    left: 110px;
    top: 635px;
    background: #FFD60A;
    color: #111111;
    border: 5px solid #111111;
    box-shadow: 7px 7px 0 #111111;
    border-radius: 12px;
    padding: 14px 22px;
    font-size: 32px;
    font-weight: 700;
    text-transform: uppercase;
    transform: rotate(-2deg);
  }
  svg.arrow-svg {
    position: absolute;
    left: 0;
    top: 0;
    width: ${REEL_W}px;
    height: ${REEL_H}px;
    pointer-events: none;
  }
</style>
</head>
<body>
  ${includeBorder ? '<div class="game-border"></div>' : ''}
  ${badgeText || microCaption ? `
    <div class="bar-row">
      ${badgeText ? `<div class="badge">${escapeHtml(badgeText)}</div>` : ''}
      ${microCaption ? `<div class="micro-cap">${escapeHtml(microCaption)}</div>` : ''}
    </div>` : ''}
  ${stampText ? `<div class="stamp-wrap"><div class="stamp-card">${escapeHtml(stampText)}</div></div>` : ''}
  ${pauseArrow ? `
    <div class="guess-box">${escapeHtml(pauseArrow.label)}</div>
    <svg class="arrow-svg" viewBox="0 0 ${REEL_W} ${REEL_H}">
      <defs>
        <marker id="arrowhead" markerWidth="12" markerHeight="10" refX="8" refY="5" orient="auto">
          <polygon points="0 0, 12 5, 0 10" fill="#F04438" stroke="#111111" stroke-width="1.5" />
        </marker>
      </defs>
      <path d="M ${pauseArrow.fromX} ${pauseArrow.fromY} Q ${(pauseArrow.fromX + pauseArrow.toX) * 0.52} ${pauseArrow.fromY - 40} ${pauseArrow.toX} ${pauseArrow.toY}"
            fill="none" stroke="#111111" stroke-width="14" stroke-linecap="round" />
      <path d="M ${pauseArrow.fromX} ${pauseArrow.fromY} Q ${(pauseArrow.fromX + pauseArrow.toX) * 0.52} ${pauseArrow.fromY - 40} ${pauseArrow.toX} ${pauseArrow.toY}"
            fill="none" stroke="#F04438" stroke-width="8" stroke-linecap="round" marker-end="url(#arrowhead)" />
    </svg>` : ''}
</body>
</html>`;
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath, omitBackground: true });
}

/** Render a standalone 1080x1920 Paper-Ink Slam or End Card. */
async function renderFullScreenCardPng(browser, baseUrl, { headline, subline, accent = '#FFD60A', mode = 'slam', outPath }) {
  const page = await getOverlayPage(browser, baseUrl);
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
    width: 820px;
    margin-right: 70px;
    margin-bottom: 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 28px;
    text-align: center;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .logo {
    background: ${accent};
    color: #111111;
    border: 6px solid #111111;
    box-shadow: 10px 10px 0 #111111;
    border-radius: 16px;
    padding: 16px 34px;
    font-size: 64px;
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
    font-size: 48px;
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
    padding: 16px 30px;
    font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
    font-size: 24px;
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
        <svg viewBox="0 0 88 88" width="96" height="96">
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
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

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
    '20',
    '-movflags',
    '+faststart',
    '-an',
    outMp4,
  ]);
}

/** Multi-track delayed SFX/Meme audio mix using adelay + amix + dynaudnorm + alimiter + loudnorm (-13 LUFS). */
async function muxAudioOntoVideo(videoOnlyMp4, outFinalMp4, durationSec, cues) {
  const valid = cues.filter((c) => c.path && fs.existsSync(c.path));
  if (valid.length === 0) throw new Error('Audio mux called with zero valid cues');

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
    const remaining = Math.max(0.2, durationSec - cue.delaySec);
    const durCap = Math.max(0.15, Math.min(cue.maxDurSec ?? 2.4, remaining));
    const fadeOutSt = Math.max(0.04, durCap - 0.12);
    const vol = cue.gain ?? 1.0;
    const lbl = `[s${i}]`;
    parts.push(
      `[${idx}:a]aformat=channel_layouts=stereo:sample_rates=48000,atrim=0:${durCap.toFixed(
        3
      )},afade=t=out:st=${fadeOutSt.toFixed(3)}:d=0.12,volume=${vol.toFixed(
        2
      )},adelay=${delayMs}|${delayMs}${lbl}`
    );
    labels.push(lbl);
  });

  parts.push(
    `${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,dynaudnorm=f=150:g=9:p=0.92,alimiter=limit=0.95,loudnorm=I=-13:TP=-1.0:LRA=9[aout]`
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

/** Install deterministic canvas capture + creep-zoom / impact-zoom / flash / shake / confetti compositor. */
async function installCaptureHarness(page) {
  await page.evaluate(() => {
    const compCanvas = document.createElement('canvas');
    compCanvas.width = 1000;
    compCanvas.height = 562;
    const compCtx = compCanvas.getContext('2d');

    window.__mk = {
      prepareLevel(slug, archetype = null) {
        const { input, ui, audio, levelManager, renderer, feverMetaTrolls } = window.__engine;
        window.__bots.onBusyChange?.(true);
        input?.clearAll?.();
        audio?.setMuted?.(true);
        ui?.hideTitleScreen?.();
        ui?.setDrawerOpen?.(false);
        ui?.hideClearBanner?.();
        if (archetype) {
          window.history.replaceState(null, '', `?bot=1&archetype=${encodeURIComponent(archetype)}`);
        } else if (window.location.search.includes('archetype=')) {
          window.history.replaceState(null, '', '?bot=1');
        }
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

      step(keys = [], capture = true, outW = 1000, outH = 562, zoom = 1.0) {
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
          return {
            state: levelManager.state,
            x_t: p.x / 32,
            y_t: (440 - (p.y + p.h)) / 32,
            px,
            py,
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

        if (zoom > 1.001) {
          const fxRatio = Math.max(0.2, Math.min(0.8, px / 960));
          const fyRatio = Math.max(0.2, Math.min(0.8, py / 540));
          const cropW = gameCanvas.width / zoom;
          const cropH = gameCanvas.height / zoom;
          const sx = Math.max(0, Math.min(gameCanvas.width - cropW, fxRatio * gameCanvas.width - cropW * fxRatio));
          const sy = Math.max(0, Math.min(gameCanvas.height - cropH, fyRatio * gameCanvas.height - cropH * fyRatio));
          compCtx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);
        } else {
          compCtx.drawImage(gameCanvas, 0, 0, gameCanvas.width, gameCanvas.height, 0, 0, outW, outH);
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

      renderImpactSnapshot(
        outW,
        outH,
        { zoom = 1.18, focusX = 480, focusY = 270, shakeX = 0, shakeY = 0, flashAlpha = 0, confettiTick = -1 } = {}
      ) {
        const gameCanvas = document.getElementById('game-canvas');
        if (compCanvas.width !== outW || compCanvas.height !== outH) {
          compCanvas.width = outW;
          compCanvas.height = outH;
        }
        compCtx.save();
        compCtx.fillStyle = '#F7F5EE';
        compCtx.fillRect(0, 0, outW, outH);

        const fxRatio = Math.max(0.18, Math.min(0.82, focusX / 960));
        const fyRatio = Math.max(0.18, Math.min(0.82, focusY / 540));
        const cropW = gameCanvas.width / zoom;
        const cropH = gameCanvas.height / zoom;
        const sx = Math.max(
          0,
          Math.min(gameCanvas.width - cropW, fxRatio * gameCanvas.width - cropW * fxRatio - shakeX * 1.45)
        );
        const sy = Math.max(
          0,
          Math.min(gameCanvas.height - cropH, fyRatio * gameCanvas.height - cropH * fyRatio - shakeY * 1.45)
        );

        compCtx.imageSmoothingEnabled = true;
        compCtx.imageSmoothingQuality = 'high';
        compCtx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);

        if (confettiTick >= 0) {
          const colors = ['#F04438', '#10B981', '#FFD60A', '#38BDF8', '#111111'];
          for (let i = 0; i < 40; i++) {
            const seed = (i * 7919 + 104729) % 1000;
            const cx = ((seed * 1.37 + (i % 2 === 0 ? 1 : -1) * confettiTick * 1.9) % outW + outW) % outW;
            const cy = ((seed * 0.45 + confettiTick * (4.4 + (i % 4) * 1.35)) % (outH + 40)) - 20;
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
 * Deterministic choreography library streaming raw frames directly into ffmpeg stdin.
 * Returns { totalFrames, durationSec, trapTriggerFrame, deathFrame, winFrame, pauseStartFrame, pauseEndFrame, cues }.
 */
async function recordTrapSegment(
  page,
  spec,
  outVideoOnlyMp4,
  {
    freezeTicks = DEATH_FREEZE_TICKS,
    postFreezeFrames = 175,
    minTotalFrames = 0,
    impactZoom = 1.18,
    doFreeze = true,
  } = {}
) {
  const enc = startPipeEncoder(outVideoOnlyMp4, GAME_BOX_W, GAME_BOX_H);
  let frameCount = 0;
  let trapTriggerFrame = null;
  let deathFrame = null;
  let winFrame = null;
  let pauseStartFrame = null;
  let pauseEndFrame = null;
  const localCues = [];

  const addCue = (pathStr, frameIdx, maxDurSec = 2.4, gain = 1.0) => {
    localCues.push({
      path: pathStr,
      delaySec: Number((Math.max(0, frameIdx) / 60).toFixed(4)),
      maxDurSec,
      gain,
    });
  };

  const stepAndWrite = async (keys, capture = true, zoom = 1.0) => {
    const res = await page.evaluate(
      ({ k, cap, w, h, z }) => window.__mk.step(k, cap, w, h, z),
      { k: keys, cap: capture, w: GAME_BOX_W, h: GAME_BOX_H, z: zoom }
    );
    if (capture) {
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(res.b64, 'base64'));
      frameCount += 1;
    }
    return res;
  };

  const pauseCaptured = async (ticks, zoom = 1.0) => {
    for (let i = 0; i < ticks; i++) {
      await stepAndWrite([], true, zoom);
    }
  };

  const freezeVisualHold = async (ticks, snap, zoom = 1.04) => {
    for (let i = 0; i < ticks; i++) {
      const b64 = await page.evaluate(
        ({ w, h, z, fx, fy }) => window.__mk.renderImpactSnapshot(w, h, { zoom: z, focusX: fx, focusY: fy }),
        { w: GAME_BOX_W, h: GAME_BOX_H, z: zoom, fx: snap.px, fy: snap.py }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
  };

  const triggerDeathFreezeImpact = async (snap) => {
    deathFrame = frameCount;
    if (!doFreeze) return;
    // 2-frame white flash + 1.18x zoom on Guddu + 6-frame violent shake + 0.65s freeze-frame hold
    for (let f = 0; f < freezeTicks; f++) {
      const flashAlpha = f === 0 ? 0.94 : f === 1 ? 0.55 : 0;
      const [sx, sy] = f < VIOLENT_SHAKE_OFFSETS.length ? VIOLENT_SHAKE_OFFSETS[f] : [0, 0];
      const b64 = await page.evaluate(
        ({ w, h, z, fx, fy, shx, shy, fa }) =>
          window.__mk.renderImpactSnapshot(w, h, {
            zoom: z,
            focusX: fx,
            focusY: fy,
            shakeX: shx,
            shakeY: shy,
            flashAlpha: fa,
          }),
        { w: GAME_BOX_W, h: GAME_BOX_H, z: impactZoom, fx: snap.px, fy: snap.py, shx: sx, shy: sy, fa: flashAlpha }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
    // Step up to 8 death ticks (never letting auto-respawn revert back to spawn!) then hold zoomed impact
    const targetPost = minTotalFrames
      ? Math.max(postFreezeFrames, minTotalFrames - frameCount)
      : postFreezeFrames;
    for (let f = 0; f < targetPost; f++) {
      const b64 = await page.evaluate(
        ({ w, h, z, fx, fy, allowTick }) => {
          const lm = window.__engine.levelManager;
          if (
            allowTick &&
            (lm.state === 'HIT_STOP' || (lm.state === 'RESPAWNING' && lm.respawnTimer > 0.14))
          ) {
            window.__mk.step([], false, w, h, 1.0);
          }
          lm.render();
          return window.__mk.renderImpactSnapshot(w, h, { zoom: z, focusX: fx, focusY: fy });
        },
        { w: GAME_BOX_W, h: GAME_BOX_H, z: 1.12, fx: snap.px, fy: snap.py, allowTick: f < 8 }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      frameCount += 1;
    }
  };

  try {
    if (spec.kind === 'shy_door_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      if (spec.fastPace) {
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
      } else {
        for (let i = 0; i < 90; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 8.15) break;
        }
        await pauseCaptured(24);
        addCue(memeSfx('jump'), frameCount, 0.35, 0.85);
        for (let i = 0; i < 18; i++) await stepAndWrite(['right', 'jump'], true);
        for (let i = 0; i < 100; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.grounded && s.x_t >= 13.0) break;
        }
        await pauseCaptured(16);
        for (let i = 0; i < 8; i++) await stepAndWrite(['left'], true);
        await pauseCaptured(16);
        for (let i = 0; i < 90; i++) {
          const s = await stepAndWrite(['right'], true);
          if (s.x_t >= 18.6) break;
        }
        await pauseCaptured(26);
      }

      let dieSnap = null;
      let doorStep = 0;
      for (let i = 0; i < 160; i++) {
        const zoomVal = doorStep > 0 ? Math.min(1.045, 1.0 + doorStep * 0.002) : 1.0;
        const s = await stepAndWrite(['right'], true, zoomVal);
        if (trapTriggerFrame === null && s.lvState?.doorRan) {
          trapTriggerFrame = frameCount;
          addCue(sharedSfx('cartoon_tiptoe'), Math.max(0, frameCount - 2), 1.0, 0.9);
          addCue(memeSfx('record_scratch'), frameCount + 1, 0.57, 0.85);
        }
        if (trapTriggerFrame !== null) doorStep++;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('shy_door_fail did not die');
      addCue(sharedSfx('bonk'), frameCount, 0.4, 1.0);
      addCue(memeSfx('emotional_damage'), frameCount + 2, 2.54, 1.0);
      addCue(sharedSfx('sarcastic_claps'), frameCount + 34, 1.8, 0.78);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'early_floor_slide_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 7.2) break;
      }
      trapTriggerFrame = frameCount;
      for (let i = 0; i < 4; i++) await stepAndWrite(['right', 'jump'], true, 1.02);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true, Math.min(1.045, 1.01 + i * 0.001));
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('early_floor_slide_fail did not die');
      addCue(memeSfx('wrong'), frameCount, 1.05, 0.95);
      addCue(memeSfx('chalo'), frameCount + 8, 1.24, 0.95);
      addCue(memeSfx('eh_frustrated'), frameCount + 22, 1.6, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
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
        const capNow = !spec.fastPace || i >= 130;
        const s = await stepAndWrite([], capNow);
        if (capNow && !breakCued && s.lvState?.ferryPhase === 'break') {
          breakCued = true;
          addCue(sharedSfx('goofy_clown_horn'), frameCount, 0.7, 0.8);
        }
        if (s.lvState?.ferryPhase === 'docked_right') {
          trapTriggerFrame = frameCount;
          addCue(memeSfx('yaad_aya'), frameCount, 1.2, 0.88);
          break;
        }
      }
      if (!spec.fastPace) await pauseCaptured(16);
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        if (!spec.fastPace && i === 38) await pauseCaptured(16);
        const z = i > 38 ? Math.min(1.045, 1.0 + (i - 38) * 0.002) : 1.0;
        const s = await stepAndWrite(['right'], true, z);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('vip_cardboard_fail did not die');
      addCue(memeSfx('bone_crack'), frameCount, 0.79, 0.95);
      addCue(memeSfx('faaah'), frameCount + 3, 1.83, 1.0);
      addCue(memeSfx('alag_level'), frameCount + 42, 1.94, 0.92);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'chai_panic_pit_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('chai_break'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 5.1) break;
      }
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite([], false);
        if (s.lvState?.kettlePhase === 'done') break;
      }
      // Capture stepping onto CHAI EXPRESS -> sudden brake -> panic jump into pit!
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true);
        if (s.lvState?.ferryPhase === 'break') {
          trapTriggerFrame = frameCount;
          break;
        }
      }
      await pauseCaptured(18);
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], true, 1.02);
        if (s.x_t >= 15.4) break;
      }
      await pauseCaptured(6, 1.03);
      for (let i = 0; i < 5; i++) await stepAndWrite(['right', 'jump'], true, 1.04);
      let dieSnap = null;
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true, 1.045);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('chai_panic_pit_fail did not die');
      addCue(sharedSfx('paint_bucket_splash'), frameCount, 1.2, 0.92);
      addCue(memeSfx('chicken_scream'), frameCount + 3, 1.6, 0.96);
      addCue(memeSfx('dukh_khatam'), frameCount + 36, 1.6, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'spike_lie_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('aawaz_aa_gayi'));
      // Jump Beat 1 fake pit cleanly (off-camera fast forward), capture crossing safe floor into lie trap
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.9) break;
      }
      for (let i = 0; i < 6; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 8.2) break;
      }
      trapTriggerFrame = frameCount;
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], true, Math.min(1.045, 1.0 + i * 0.001));
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('spike_lie_fail did not die');
      addCue(memeSfx('saw_gasp'), frameCount, 1.1, 0.95);
      addCue(memeSfx('dramatic_serial_sting'), frameCount + 2, 1.5, 0.9);
      addCue(memeSfx('ammi_bacha'), frameCount + 20, 1.8, 0.92);
      addCue(memeSfx('khatam_tata'), frameCount + 52, 2.2, 0.95);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'low_battery_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('rang_badalta_duniya'));
      for (let i = 0; i < 60; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.0) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 8.3) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 11.4) break;
      }
      await pauseCaptured(12);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 14.7) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 16.5 && s.lvState?.magentaZoneActive) break;
      }
      addCue(sharedSfx('glitch_error_pop'), frameCount, 1.2, 0.92);
      await pauseCaptured(14);
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['left'], true);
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
      let ambStep = 0;
      for (let i = 0; i < 150; i++) {
        const z = batCued ? Math.min(1.045, 1.0 + ambStep * 0.0018) : 1.0;
        const s = await stepAndWrite(batCued ? [] : ['right'], true, z);
        if (!batCued && s.lvState?.batteryAmbushActive) {
          batCued = true;
          trapTriggerFrame = frameCount;
          addCue(memeSfx('whatsapp_ping'), frameCount, 0.2, 0.9);
          addCue(sharedSfx('aadhaar_scan_beep'), frameCount + 3, 0.83, 0.9);
          addCue(memeSfx('computer_virus'), frameCount + 8, 1.4, 0.9);
        }
        if (batCued) ambStep++;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap || !batCued) throw new Error(`low_battery_fail invalid outcome: batCued=${batCued}, die=${Boolean(dieSnap)}`);
      addCue(memeSfx('kanchana_jumpscare'), frameCount, 2.1, 1.0);
      addCue(memeSfx('seen_zone'), frameCount + 40, 2.0, 0.92);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'hunter_door_pause_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('darwaza_bhadak_gaya'));
      // Fast-forward climb onto upperDeck -> balcony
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
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 22.8) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.grounded && s.y_t >= 2.0) break;
      }
      // Capture cleanly dropping left from balcony onto floorRight & approaching Exit Door
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['left'], true);
        if (!s.grounded || s.y_t < 1.2) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.grounded && s.y_t < 0.8) break;
      }
      let pauseSnap = null;
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        pauseSnap = s;
        if (s.x_t >= 23.0) break;
      }
      // 0.8s Intentional Pause & Guess Comment Bait!
      pauseStartFrame = frameCount;
      addCue(memeSfx('kuchh_to_gadbad'), frameCount, 0.82, 0.95);
      addCue(memeSfx('itna_sannata'), frameCount + 10, 0.7, 0.78);
      await freezeVisualHold(48, pauseSnap, 1.03);
      pauseEndFrame = frameCount;

      let doorAwoke = false;
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const z = doorAwoke ? Math.min(1.045, 1.02 + i * 0.001) : 1.02;
        const s = await stepAndWrite(['right'], true, z);
        if (!doorAwoke && (s.lvState?.doorState === 'FREEZE' || s.lvState?.doorState === 'CHASING')) {
          doorAwoke = true;
          trapTriggerFrame = frameCount;
          addCue(memeSfx('rajpal_shock'), frameCount, 1.6, 0.95);
        }
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('hunter_door_pause_fail did not die');
      addCue(memeSfx('gta_wasted'), frameCount, 2.2, 1.0);
      addCue(memeSfx('aayein'), frameCount + 44, 0.61, 0.92);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'mummy_decline_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('signal_gaya'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.75) break;
      }
      for (let i = 0; i < 11; i++) await stepAndWrite(['right', 'jump'], false);
      let callShown = false;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (!callShown && s.lvState?.declineBtn) {
          callShown = true;
          trapTriggerFrame = frameCount;
          addCue(memeSfx('mummy_scream'), frameCount, 1.5, 0.9);
        }
        if (callShown && s.x_t >= 11.2) break;
      }
      await pauseCaptured(20, 1.02);
      const btn = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().declineBtn);
      await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), {
        x: btn.x + btn.w * 0.5,
        y: btn.y + btn.h * 0.5,
      });
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true, 1.04);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('mummy_decline_fail did not die');
      addCue(memeSfx('chappal_slap'), frameCount, 1.7, 1.0);
      addCue(memeSfx('sad_violin'), frameCount + 22, 1.8, 0.86);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'signal_gaya_win') {
      await page.evaluate(() => window.__mk.prepareLevel('signal_gaya'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 4.75) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 6.4 && s.y_t >= 1.5) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.lvState?.callActive && s.grounded && s.y_t <= 0.6) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 13.3) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['jump'], true);
      let unlocked = false;
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (!unlocked && s.lvState?.callChoice === 'ACCEPT') {
          unlocked = true;
          addCue(sharedSfx('vault_unlock_clank'), frameCount, 1.6, 0.92);
        }
        if (s.lvState?.callChoice === 'ACCEPT' && s.grounded) break;
      }
      for (let i = 0; i < 90; i++) {
        const cur = (await stepAndWrite([], false)).x_t;
        if (cur >= 14.05 && cur <= 14.25) break;
        const dir = cur < 14.05 ? ['right'] : ['left'];
        await stepAndWrite(dir, true);
      }
      for (let i = 0; i < 9; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.grounded && s.x_t >= 15.8 && s.y_t >= 1.0) break;
      }
      for (let i = 0; i < 9; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.grounded && s.x_t >= 18.2 && s.y_t >= 1.8) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 20.8 && s.y_t <= 0.6) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 23.55) break;
      }
      for (let i = 0; i < 10; i++) await stepAndWrite(['jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite([], true);
        if (s.lvState?.channel === 2 && !s.lvState?.exitFake && s.grounded && !s.lvState?.transitionActive) break;
      }
      let wonSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.state !== 'PLAYING') {
          wonSnap = s;
          break;
        }
      }
      if (!wonSnap) throw new Error('signal_gaya_win did not win');
      winFrame = frameCount;
      addCue(memeSfx('win_gta'), winFrame, 2.4, 0.95);
      const winPost = minTotalFrames ? Math.max(postFreezeFrames, minTotalFrames - frameCount) : postFreezeFrames;
      for (let f = 0; f < winPost; f++) {
        const b64 = await page.evaluate(
          ({ w, h, cTick }) =>
            window.__mk.renderImpactSnapshot(w, h, {
              zoom: 1.08,
              focusX: 845,
              focusY: 400,
              confettiTick: cTick,
            }),
          { w: GAME_BOX_W, h: GAME_BOX_H, cTick: f }
        );
        await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
        frameCount += 1;
      }
    } else if (spec.kind === 'volume_overload_fail') {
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
        const s = await stepAndWrite(['right'], true);
        if (s.lvState?.crushers?.[1]?.phase === 'SHAKE') break;
      }
      for (let i = 0; i < 45; i++) {
        const cur = await page.evaluate(() => window.__engine.levelManager.player.x / 32);
        if (cur <= 15.38) break;
        await stepAndWrite(['left'], true);
      }
      for (let i = 0; i < 120; i++) {
        const c1 = (await stepAndWrite([], true)).lvState?.crushers?.[1];
        if (c1?.phase === 'RISE' && c1.bottomT >= 1.6) break;
      }
      // Capture walking calmly past Crusher 2 up to [VOL+] button & staring before disobeying!
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true);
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

      await pauseCaptured(42);
      trapTriggerFrame = frameCount;
      const vb = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().volBtn);
      let dieSnap = null;
      for (let hit = 1; hit <= 5; hit++) {
        for (let w = 0; w < 30; w++) {
          const s = await stepAndWrite([], true, hit >= 4 ? 1.035 : 1.015);
          if (!s.lvState?.volDebounceActive) break;
        }
        await page.evaluate(({ x, y }) => window.__mk.clickLogical(x, y), {
          x: vb.x + vb.w * 0.5,
          y: vb.y + vb.h * 0.5,
        });
        addCue(sharedSfx('click'), frameCount, 0.2, 0.92);
        if (hit === 4) addCue(memeSfx('huss_huss'), frameCount, 0.85, 0.88);
        for (let t = 0; t < 15; t++) {
          const s = await stepAndWrite([], true, hit >= 4 ? 1.04 : 1.02);
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
        if (dieSnap) break;
      }
      if (!dieSnap) throw new Error('volume_overload_fail did not explode');
      addCue(memeSfx('vine_boom'), frameCount, 1.16, 1.0);
      addCue(memeSfx('tehelka'), frameCount + 3, 2.29, 0.96);
      addCue(memeSfx('ghop_ghop'), frameCount + 46, 2.2, 0.92);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'pause_saw_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('pause'));
      let dieSnap = null;
      for (let i = 0; i < 200; i++) {
        const s = await stepAndWrite(['right'], true, i > 45 ? 1.03 : 1.0);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('pause_saw_fail did not die');
      addCue(sharedSfx('challan_whistle'), 6, 0.8, 0.82);
      addCue(memeSfx('takleef'), frameCount, 1.1, 0.95);
      addCue(memeSfx('evil_laugh'), frameCount + 18, 1.2, 0.88);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'say_cheese_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('say_cheese'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 9.1) break;
      }
      for (let i = 0; i < 24; i++) await stepAndWrite(['right', 'jump'], true, 1.03);
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['right'], true, 1.04);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('say_cheese_fail did not die');
      addCue(memeSfx('captcha_fail'), frameCount, 1.15, 0.96);
      addCue(memeSfx('shakal_dekhi'), frameCount + 16, 1.2, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'kyc_laser_fail') {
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
      // Capture walking back into Biometric Laser!
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['left'], true);
        if (s.x_t <= 17.0) break;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) {
        for (let i = 0; i < 180; i++) {
          const s = await stepAndWrite([], true, 1.03);
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
      }
      if (!dieSnap) throw new Error('kyc_laser_fail did not die');
      addCue(sharedSfx('kyc_rejected_buzzer'), frameCount, 0.85, 0.94);
      addCue(memeSfx('kaun_hai_re'), frameCount + 6, 1.1, 0.94);
      addCue(memeSfx('abhi_maza'), frameCount + 22, 1.15, 0.88);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'emi_bounce_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('jump_ka_emi'));
      // Fast-forward first 5 jumps, capture burning last 2 jumps -> 0 LEFT -> Bank Seizure!
      for (let j = 0; j < 7; j++) {
        const cap = j >= 5;
        for (let f = 0; f < 4; f++) await stepAndWrite(['jump'], cap);
        for (let f = 0; f < 90; f++) {
          const s = await stepAndWrite([], cap);
          if (s.grounded || s.state !== 'PLAYING') break;
        }
      }
      for (let f = 0; f < 3; f++) await stepAndWrite(['jump'], true, 1.02);
      await pauseCaptured(3, 1.03);
      let dieSnap = null;
      for (let f = 0; f < 45; f++) {
        const s = await stepAndWrite(f < 3 ? ['jump'] : [], true, 1.04);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('emi_bounce_fail did not die');
      addCue(memeSfx('meri_jung_sad'), frameCount, 1.0, 0.94);
      addCue(memeSfx('sheru_money'), frameCount + 16, 1.2, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'coin_crush_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('budget_khatam'));
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 6.8) break;
      }
      await pauseCaptured(8, 1.02);
      for (let i = 0; i < 30; i++) {
        const s = await stepAndWrite(['right'], true, 1.03);
        if (s.x_t >= 7.35) break;
      }
      for (let i = 0; i < 14; i++) await stepAndWrite(['jump'], true, 1.04);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite([], true, 1.045);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('coin_crush_fail did not die');
      addCue(memeSfx('curb_credits'), frameCount, 1.1, 0.94);
      addCue(memeSfx('wedding_band'), frameCount + 16, 1.15, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'sharma_copycat_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('sharma_ji'));
      await pauseCaptured(20);
      for (let i = 0; i < 80; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 7.2) break;
      }
      for (let i = 0; i < 4; i++) await stepAndWrite(['right', 'jump'], true, 1.03);
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], true, 1.04);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('sharma_copycat_fail did not die');
      addCue(memeSfx('mistri_man_jao'), frameCount, 1.1, 0.94);
      addCue(memeSfx('bhag_arjun'), frameCount + 14, 1.15, 0.9);
      await triggerDeathFreezeImpact(dieSnap);
    } else if (spec.kind === 'door_bluff_fail') {
      await page.evaluate(() => window.__mk.prepareLevel('aawaz_aa_gayi'));
      for (let i = 0; i < 120; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 4.9) break;
      }
      for (let i = 0; i < 6; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 8.2) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 10.8) break;
      }
      for (let i = 0; i < 5; i++) await stepAndWrite(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.grounded && s.x_t >= 14.0) break;
      }
      for (let i = 0; i < 160; i++) {
        const s = await stepAndWrite(['right'], false);
        if (s.x_t >= 18.6) break;
      }
      // Capture jumping PIT_REAL -> getting gaslit at Exit Door -> backing into pit!
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.x_t >= 19.62) break;
      }
      for (let i = 0; i < 6; i++) await stepAndWrite(['right', 'jump'], true);
      for (let i = 0; i < 90; i++) {
        const s = await stepAndWrite(['right'], true);
        if (s.grounded && s.x_t >= 23.4) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepAndWrite(['left'], true, 1.03);
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('door_bluff_fail did not die');
      addCue(memeSfx('dramatic_serial_sting'), frameCount, 1.0, 0.92);
      addCue(sharedSfx('sarcastic_claps'), frameCount + 12, 1.1, 0.85);
      await triggerDeathFreezeImpact(dieSnap);
    } else {
      throw new Error(`Unknown choreo spec.kind: ${spec.kind}`);
    }

    enc.proc.stdin.end();
    await enc.donePromise;
    return {
      totalFrames: frameCount,
      durationSec: Number((frameCount / 60).toFixed(4)),
      trapTriggerFrame,
      deathFrame,
      winFrame,
      pauseStartFrame,
      pauseEndFrame,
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
 * Composite single gameplay segment onto base background with optional timed micro-captions,
 * Pause-and-Guess overlay, and Death Stamp.
 */
async function compositeTimedSegment({
  browser,
  baseUrl,
  tmpDir,
  prefix,
  seg,
  rawMp4,
  outMp4,
  hook,
  badge = '',
  badgeBg = '#FFD60A',
  badgeColor = '#111111',
  deathBadge = '',
  deathBadgeBg = '#F04438',
  deathBadgeColor = '#FFFFFF',
  stamp = '',
  stampBg = '#F04438',
  stampColor = '#FFFFFF',
  ctaTop = 'PLAY FREE IN PHONE BROWSER · NO DOWNLOAD',
  ctaSub = 'LINK IN BIO — KALESH-THEGAME.PAGES.DEV',
  preCaptions = [], // [{ startSec, endSec, text }]
  pauseArrow = null,
}) {
  const bgPng = path.join(tmpDir, `${prefix}_bg.png`);
  const baseBorderPng = path.join(tmpDir, `${prefix}_border.png`);
  const stampPng = path.join(tmpDir, `${prefix}_stamp.png`);

  await renderBaseFramePng(browser, baseUrl, { hookText: hook, outPath: bgPng, ctaTop, ctaSub });
  await renderTransparentOverlayPng(browser, baseUrl, {
    outPath: baseBorderPng,
    includeBorder: true,
    badgeText: badge,
    badgeBg,
    badgeColor,
  });
  await renderTransparentOverlayPng(browser, baseUrl, {
    outPath: stampPng,
    includeBorder: true,
    badgeText: deathBadge || badge,
    badgeBg: deathBadge ? deathBadgeBg : badgeBg,
    badgeColor: deathBadge ? deathBadgeColor : badgeColor,
    stampText: stamp,
    stampBg,
    stampColor,
  });

  const endEventFrame = seg.deathFrame ?? seg.winFrame ?? 0;
  const endEventSec = Math.max(0.1, endEventFrame / 60);
  const pauseStartSec = seg.pauseStartFrame !== null ? seg.pauseStartFrame / 60 : null;
  const pauseEndSec = seg.pauseEndFrame !== null ? seg.pauseEndFrame / 60 : null;

  const extraInputs = [];
  const filterSteps = [];
  const inputs = [
    '-y',
    '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', bgPng,
    '-i', rawMp4,
    '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', baseBorderPng,
    '-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', stampPng,
  ];

  filterSteps.push(`[0:v][1:v]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1]`);
  filterSteps.push(`[v1][2:v]overlay=0:0:enable='lt(t,${endEventSec.toFixed(4)})'[v2]`);
  filterSteps.push(`[v2][3:v]overlay=0:0:enable='gte(t,${endEventSec.toFixed(4)})'[vcur0]`);

  let curLabel = '[vcur0]';
  let inputIdx = 4;

  // Timed micro-caption overlays cleanly clamped before death/pause
  for (let i = 0; i < preCaptions.length; i++) {
    const cap = preCaptions[i];
    const startSec = typeof cap.startSec === 'function' ? cap.startSec(seg) : cap.startSec;
    const rawEndSec = typeof cap.endSec === 'function' ? cap.endSec(seg) : cap.endSec;
    const endSec = Math.min(rawEndSec, endEventSec - 0.02);
    if (endSec <= startSec + 0.08) continue;

    const capPng = path.join(tmpDir, `${prefix}_cap_${i}.png`);
    await renderTransparentOverlayPng(browser, baseUrl, {
      outPath: capPng,
      includeBorder: false,
      microCaption: cap.text,
      alignCaptionRight: Boolean(badge || deathBadge),
    });
    extraInputs.push('-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', capPng);
    const nextLbl = `[vcap${i}]`;
    filterSteps.push(
      `${curLabel}[${inputIdx}:v]overlay=0:0:enable='between(t,${startSec.toFixed(4)},${endSec.toFixed(4)})'${nextLbl}`
    );
    curLabel = nextLbl;
    inputIdx += 1;
  }

  // Optional 0.8s Pause-and-Guess Red Arrow callout
  if (pauseArrow && pauseStartSec !== null && pauseEndSec !== null) {
    const arrowPng = path.join(tmpDir, `${prefix}_arrow.png`);
    await renderTransparentOverlayPng(browser, baseUrl, {
      outPath: arrowPng,
      includeBorder: false,
      pauseArrow,
    });
    extraInputs.push('-loop', '1', '-t', seg.durationSec.toFixed(3), '-i', arrowPng);
    const arrowLbl = '[varrow]';
    filterSteps.push(
      `${curLabel}[${inputIdx}:v]overlay=0:0:enable='between(t,${pauseStartSec.toFixed(4)},${pauseEndSec.toFixed(4)})'${arrowLbl}`
    );
    curLabel = arrowLbl;
    inputIdx += 1;
  }

  filterSteps.push(`${curLabel}copy[vout]`);

  await runProcess('ffmpeg', [
    ...inputs,
    ...extraInputs,
    '-filter_complex',
    filterSteps.join(';'),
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
    '20',
    '-movflags',
    '+faststart',
    '-an',
    outMp4,
  ]);
}

async function openPreparedPage(browser, baseUrl) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });
  await installCaptureHarness(page);
  return { ctx, page };
}

/** Build Reel 01, 02, 04, 05, 07 (single-level featured reels with full comedy timing). */
async function buildFeaturedSingleReel(browser, baseUrl, reelTmp, cfg) {
  const { ctx, page } = await openPreparedPage(browser, baseUrl);
  const rawMp4 = path.join(reelTmp, 'raw.mp4');
  const compMp4 = path.join(reelTmp, 'comp.mp4');
  const finalOut = path.join(OUT_DIR, cfg.filename);

  try {
    const seg = await recordTrapSegment(page, { kind: cfg.choreoKind, fastPace: Boolean(cfg.fastPace) }, rawMp4, {
      postFreezeFrames: cfg.postFreezeFrames,
      minTotalFrames: cfg.minTotalFrames || 0,
    });
    await compositeTimedSegment({
      browser,
      baseUrl,
      tmpDir: reelTmp,
      prefix: `r${cfg.id}`,
      seg,
      rawMp4,
      outMp4: compMp4,
      hook: cfg.hook,
      badge: cfg.badge || '',
      stamp: cfg.stamp,
      preCaptions: cfg.preCaptions || [],
      pauseArrow: cfg.pauseArrow || null,
    });
    await muxAudioOntoVideo(compMp4, finalOut, seg.durationSec, seg.cues);
    return { id: cfg.id, filename: cfg.filename, durationSec: seg.durationSec, cues: seg.cues };
  } finally {
    await ctx.close();
  }
}

/** Build Reel 03: Rage Spiral (3 stupid deaths + live escalating BP meter). */
async function buildRageSpiralReel(browser, baseUrl, reelTmp) {
  const filename = '03_rage_spiral_3_deaths.mp4';
  const finalOut = path.join(OUT_DIR, filename);
  const { ctx, page } = await openPreparedPage(browser, baseUrl);

  const beats = [
    {
      kind: 'early_floor_slide_fail',
      postFreezeFrames: 105,
      minTotalFrames: 235,
      badge: 'BP: 120/80 · CHILL 😌',
      badgeBg: '#10B981',
      badgeColor: '#111111',
      deathBadge: 'BP: 160/105 · RISING 📈',
      deathBadgeBg: '#FFD60A',
      deathBadgeColor: '#111111',
      stamp: 'FLOOR LEFT ME?! 🕳️',
      preCaptions: [{ startSec: 0.4, endSec: (s) => (s.deathFrame || 90) / 60, text: 'easy first gap...' }],
    },
    {
      kind: 'chai_panic_pit_fail',
      postFreezeFrames: 95,
      minTotalFrames: 245,
      badge: 'BP: 160/105 · RISING 📈',
      badgeBg: '#FFD60A',
      badgeColor: '#111111',
      deathBadge: 'BP: 200/135 · RAGING 💢',
      deathBadgeBg: '#F97316',
      deathBadgeColor: '#FFFFFF',
      stamp: 'TEA BREAK BAITED ME ☕💀',
      preCaptions: [{ startSec: 0.6, endSec: (s) => (s.deathFrame || 120) / 60, text: 'WHY DID FERRY STOP?!' }],
    },
    {
      kind: 'spike_lie_fail',
      postFreezeFrames: 145,
      minTotalFrames: 295,
      badge: 'BP: 200/135 · RAGING 💢',
      badgeBg: '#F97316',
      badgeColor: '#FFFFFF',
      deathBadge: 'BP: 240/160 · CRITICAL 💀',
      deathBadgeBg: '#F04438',
      deathBadgeColor: '#FFFFFF',
      stamp: 'PHONE ALMOST FLEW 📱💨',
      preCaptions: [{ startSec: 0.15, endSec: (s) => (s.deathFrame || 90) / 60, text: 'safe floor?? NOPE' }],
    },
  ];

  const segFiles = [];
  const allCues = [];
  let cursorSec = 0;

  try {
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      const rawMp4 = path.join(reelTmp, `b${i}_raw.mp4`);
      const compMp4 = path.join(reelTmp, `b${i}_comp.mp4`);
      const seg = await recordTrapSegment(page, { kind: b.kind }, rawMp4, {
        postFreezeFrames: b.postFreezeFrames,
        minTotalFrames: b.minTotalFrames,
      });
      await compositeTimedSegment({
        browser,
        baseUrl,
        tmpDir: reelTmp,
        prefix: `r03_${i}`,
        seg,
        rawMp4,
        outMp4: compMp4,
        hook: 'MY BLOOD PRESSURE AFTER 10 SECONDS 🩸',
        badge: b.badge,
        badgeBg: b.badgeBg,
        badgeColor: b.badgeColor,
        deathBadge: b.deathBadge,
        deathBadgeBg: b.deathBadgeBg,
        deathBadgeColor: b.deathBadgeColor,
        stamp: b.stamp,
        preCaptions: b.preCaptions,
      });
      for (const c of seg.cues) {
        allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
      }
      cursorSec += seg.durationSec;
      segFiles.push(compMp4);
    }

    const concatList = path.join(reelTmp, 'concat.txt');
    const mergedVideo = path.join(reelTmp, 'merged.mp4');
    fs.writeFileSync(concatList, segFiles.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { id: '03', filename, durationSec: Number(cursorSec.toFixed(2)), cues: allCues };
  } finally {
    await ctx.close();
  }
}

/** Build Reel 06: Impossible Trap vs Skill Issue God-Mode Bot Clear. */
async function buildImpossibleVsSkillReel(browser, baseUrl, reelTmp) {
  const filename = '06_impossible_vs_skill_issue.mp4';
  const finalOut = path.join(OUT_DIR, filename);
  const { ctx, page } = await openPreparedPage(browser, baseUrl);
  const allCues = [];
  let cursorSec = 0;

  try {
    // Part 1: Brutal Trap Fail (declines Mom's Call -> flying Chappal)
    const raw1 = path.join(reelTmp, 'p1_raw.mp4');
    const mp4_1 = path.join(reelTmp, 'p1_comp.mp4');
    const seg1 = await recordTrapSegment(page, { kind: 'mummy_decline_fail' }, raw1, {
      postFreezeFrames: 75,
      minTotalFrames: 280,
    });
    await compositeTimedSegment({
      browser,
      baseUrl,
      tmpDir: reelTmp,
      prefix: 'r06_1',
      seg: seg1,
      rawMp4: raw1,
      outMp4: mp4_1,
      hook: 'BRO SAID THIS LEVEL IS IMPOSSIBLE 💀',
      badge: 'ATTEMPT #1 ❌',
      stamp: 'REJECTED MOM -> CHAPPAL 🩴',
      preCaptions: [{ startSec: 0.25, endSec: (s) => (s.deathFrame || 100) / 60, text: 'nah skip mom call...' }],
    });
    for (const c of seg1.cues) allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
    cursorSec += seg1.durationSec;

    // Smash Cut (0.75s): SKILL ISSUE. WATCH THIS
    const slamPng = path.join(reelTmp, 'slam.png');
    const mp4_slam = path.join(reelTmp, 'slam.mp4');
    await renderFullScreenCardPng(browser, baseUrl, {
      headline: 'SKILL ISSUE. WATCH THIS 👇',
      subline: 'DETERMINISTIC BOT TAKEOVER 🤖',
      mode: 'slam',
      outPath: slamPng,
    });
    await encodeStillSegmentMp4(slamPng, 0.75, mp4_slam);
    allCues.push({ path: sharedSfx('title_slam_hit'), delaySec: Number(cursorSec.toFixed(4)), maxDurSec: 0.75, gain: 1.0 });
    cursorSec += 0.75;

    // Part 2: Clean Bot Win + Confetti Celebration
    const raw2 = path.join(reelTmp, 'p2_raw.mp4');
    const mp4_2 = path.join(reelTmp, 'p2_comp.mp4');
    const seg2 = await recordTrapSegment(page, { kind: 'signal_gaya_win' }, raw2, {
      postFreezeFrames: 110,
      minTotalFrames: 495,
      doFreeze: false,
    });
    await compositeTimedSegment({
      browser,
      baseUrl,
      tmpDir: reelTmp,
      prefix: 'r06_2',
      seg: seg2,
      rawMp4: raw2,
      outMp4: mp4_2,
      hook: 'BRO SAID THIS LEVEL IS IMPOSSIBLE 💀',
      badge: 'BOT ROUTE 🤖',
      badgeBg: '#38BDF8',
      deathBadge: 'CLEARED ✅ · 0 DEATHS',
      deathBadgeBg: '#10B981',
      deathBadgeColor: '#111111',
      stamp: "BEAT THIS IN UNDER 5 TRIES 👇",
      stampBg: '#10B981',
      stampColor: '#111111',
      preCaptions: [{ startSec: 1.4, endSec: (s) => (s.winFrame || 300) / 60, text: 'answer mom -> switch CH-02!' }],
    });
    for (const c of seg2.cues) allCues.push({ ...c, delaySec: Number((cursorSec + c.delaySec).toFixed(4)) });
    cursorSec += seg2.durationSec;

    const concatList = path.join(reelTmp, 'concat.txt');
    const mergedVideo = path.join(reelTmp, 'merged.mp4');
    fs.writeFileSync(
      concatList,
      [mp4_1, mp4_slam, mp4_2].map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n')
    );
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { id: '06', filename, durationSec: Number(cursorSec.toFixed(2)), cues: allCues };
  } finally {
    await ctx.close();
  }
}

/** Build Reel 08: Pinned Profile Trailer — 7 Rapid Betrayals firing ALL remaining Indian Meme MP3s + 1.5s End Card. */
async function buildAllMemeChaosMontage(browser, baseUrl, reelTmp) {
  const filename = '08_all_meme_sounds_chaos_montage.mp4';
  const finalOut = path.join(OUT_DIR, filename);
  const { ctx, page } = await openPreparedPage(browser, baseUrl);

  const cuts = [
    { kind: 'pause_saw_fail', badge: 'MEME #1 · LVL 08', stamp: 'DID NOT PAUSE IN TIME 🪚' },
    { kind: 'say_cheese_fail', badge: 'MEME #2 · LVL 13', stamp: 'CAUGHT ON CCTV 📸' },
    { kind: 'kyc_laser_fail', badge: 'MEME #3 · LVL 16', stamp: 'KYC LASER REJECTED 🚨' },
    { kind: 'emi_bounce_fail', badge: 'MEME #4 · LVL 17', stamp: 'JUMP EMI SEIZED 💸' },
    { kind: 'coin_crush_fail', badge: 'MEME #5 · LVL 18', stamp: 'DEV TAX STAMP SLAM 🪙💥' },
    { kind: 'sharma_copycat_fail', badge: 'MEME #6 · LVL 14', stamp: "SHARMA JI'S SON PASSED 😭" },
    { kind: 'door_bluff_fail', badge: 'MEME #7 · LVL 25', stamp: 'NARRATOR GASLIT ME 💀' },
  ];

  const segFiles = [];
  const allCues = [];
  let cursorSec = 0;

  try {
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      const rawMp4 = path.join(reelTmp, `c${i}_raw.mp4`);
      const compMp4 = path.join(reelTmp, `c${i}_comp.mp4`);
      const seg = await recordTrapSegment(page, { kind: c.kind, fastPace: true }, rawMp4, {
        freezeTicks: 18,
        postFreezeFrames: 12,
        minTotalFrames: 126,
        impactZoom: 1.18,
        doFreeze: true,
      });
      await compositeTimedSegment({
        browser,
        baseUrl,
        tmpDir: reelTmp,
        prefix: `r08_${i}`,
        seg,
        rawMp4,
        outMp4: compMp4,
        hook: 'I PUT EVERY INDIAN MEME INTO ONE TROLL GAME 💀',
        badge: c.badge,
        stamp: c.stamp,
        ctaTop: '26 LEVELS OF PURE CHAOS · NO DOWNLOAD',
        ctaSub: 'PLAY FREE IN BIO — KALESH-THEGAME.PAGES.DEV',
      });
      for (const cue of seg.cues) {
        allCues.push({ ...cue, delaySec: Number((cursorSec + cue.delaySec).toFixed(4)) });
      }
      cursorSec += seg.durationSec;
      segFiles.push(compMp4);
    }

    // 1.5s Crisp Paper-Ink End Slam Card
    const endPng = path.join(reelTmp, 'endcard.png');
    const endMp4 = path.join(reelTmp, 'endcard.mp4');
    await renderFullScreenCardPng(browser, baseUrl, {
      headline: '26 LEVELS OF PURE CHAOS',
      subline: 'PLAY FREE IN BIO · kalesh-thegame.pages.dev',
      mode: 'endcard',
      outPath: endPng,
    });
    await encodeStillSegmentMp4(endPng, 1.5, endMp4);
    allCues.push({ path: sharedSfx('title_slam_hit'), delaySec: Number(cursorSec.toFixed(4)), maxDurSec: 1.45, gain: 0.96 });
    allCues.push({ path: sharedSfx('sarcastic_claps'), delaySec: Number((cursorSec + 0.14).toFixed(4)), maxDurSec: 1.3, gain: 0.8 });
    cursorSec += 1.5;
    segFiles.push(endMp4);

    const concatList = path.join(reelTmp, 'concat.txt');
    const mergedVideo = path.join(reelTmp, 'merged.mp4');
    fs.writeFileSync(concatList, segFiles.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', mergedVideo]);
    await muxAudioOntoVideo(mergedVideo, finalOut, cursorSec, allCues);
    return { id: '08', filename, durationSec: Number(cursorSec.toFixed(2)), cues: allCues };
  } finally {
    await ctx.close();
  }
}

function writeReadyToPostSheet(reportsById) {
  const d = (id) => (reportsById[id]?.durationSec ? `${reportsById[id].durationSec.toFixed(2)}s` : '—');
  const md = `# KALESH — Ready-To-Post Reels & Shorts Cheat-Sheet

Upload any MP4 directly from \`exports/final_reels/\` — already framed in 9:16 \`1080×1920\` (60 FPS H.264 + normalized AAC) with Instagram/Shorts UI safe zones respected.

---

| # | Filename | Duration | Hook Concept | Caption (Copy-Paste) | Pinned Comment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **01** | \`01_99_percent_fail_lvl02.mp4\` | ${d('01')} | LVL 02 door sprints into hidden spike | Bro why did the exit door literally sprout legs on Level 2 💀 | Play free in your phone browser (no download): https://kalesh-thegame.pages.dev 🎮🔥 |
| **02** | \`02_vip_door_scam.mp4\` | ${d('02')} | LVL 26 greedy VIP Exit cardboard scam | Ignored the normal exit for a shiny VIP door and got humbled immediately 😭🤡 | Would you fall for the VIP door? Try Level 26 free: https://kalesh-thegame.pages.dev |
| **03** | \`03_rage_spiral_3_deaths.mp4\` | ${d('03')} | 3 back-to-back deaths + live BP spike meter | My blood pressure went from 120 to 240 in 12 seconds flat 💀🩸 | Comment your highest BP score on Level 2 👇 Play free: https://kalesh-thegame.pages.dev |
| **04** | \`04_fake_system_troll.mp4\` | ${d('04')} | Fake 1% Battery OS popup over melting floor | The dev actually coded a fake 1% Low Battery alert right before the exit 😭🪫 | Tell me this wouldn't make you drop your phone 💀 https://kalesh-thegame.pages.dev |
| **05** | \`05_spot_the_trap_comment_bait.mp4\` | ${d('05')} | 0.8s Pause & Guess before Hunter Door stabs | Pause before it happens — did you spot how he dies? 👇👀 | 99% guessed spikes and got it wrong 😂 Play free: https://kalesh-thegame.pages.dev |
| **06** | \`06_impossible_vs_skill_issue.mp4\` | ${d('06')} | Ignored Mom fail vs deterministic bot clear | Everyone said Mom's Call was unfair so the bot beat it with 0 deaths 🤖🩴 | Can you clear Level 22 in under 5 tries? Drop your count 👇 https://kalesh-thegame.pages.dev |
| **07** | \`07_volume_or_greed_trap.mp4\` | ${d('07')} | Pressing VOL+ 5x until speaker explodes | I literally put "DO NOT HIT VOL+ 5x" and nobody listened 🔊💥 | How many clicks before you exploded? 😭 https://kalesh-thegame.pages.dev |
| **08** | \`08_all_meme_sounds_chaos_montage.mp4\` | ${d('08')} | **PIN THIS:** 7 betrayals + all Indian meme SFX | Put every cursed Indian meme into one free browser rage game 💀🔥 (Pinning this!) | Play all 26 trust-destroying levels right now (no install): https://kalesh-thegame.pages.dev 🎮 |

---

### Hashtags (Copy-Paste)
\`#indiegame #browsergame #ragegame #leveldevil #gamingindia #trollgame #funnygaming\`
`;
  fs.writeFileSync(path.join(OUT_DIR, 'READY_TO_POST.md'), md, 'utf8');
}

async function main() {
  const selected = parseReelFilter(process.argv.slice(2));
  const diskMp3s = discoverAllMp3Assets();

  // Verify 100% pre-flight coverage across PLANNED_REEL_AUDIO_MAP and disk existence
  const plannedByMp3 = new Map();
  for (const mp3 of diskMp3s) plannedByMp3.set(mp3, []);
  for (const [reelId, list] of Object.entries(PLANNED_REEL_AUDIO_MAP)) {
    for (const mp3 of list) {
      if (!fs.existsSync(path.join(ROOT_DIR, mp3))) {
        throw new Error(`Missing planned MP3 on disk: ${mp3} (reel ${reelId})`);
      }
      if (!plannedByMp3.has(mp3)) plannedByMp3.set(mp3, []);
      plannedByMp3.get(mp3).push(reelId);
    }
  }
  const missingFromPlan = [...plannedByMp3.entries()].filter(([, rIds]) => rIds.length === 0).map(([k]) => k);
  if (missingFromPlan.length > 0) {
    throw new Error(`Unused MP3s detected in plan (${missingFromPlan.length}): ${missingFromPlan.join(', ')}`);
  }
  console.log(`🎵 Audio Ledger Check: ${diskMp3s.length}/${diskMp3s.length} repo MP3s mapped across Reels 01–08.`);

  cleanLegacyTempDumps();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_ROOT, { recursive: true });

  const singleReelDefs = [
    {
      id: '01',
      filename: '01_99_percent_fail_lvl02.mp4',
      choreoKind: 'shy_door_fail',
      hook: '99% QUIT ON LEVEL 2 💀',
      stamp: 'TRUST ISSUES UNLOCKED 🚪🏃',
      minDur: 9.0,
      maxDur: 11.0,
      postFreezeFrames: 280,
      minTotalFrames: 575,
      preCaptions: [
        { startSec: 0.4, endSec: 2.35, text: 'easy level...' },
        { startSec: 2.55, endSec: 3.9, text: 'wait... why did floor slide?' },
        { startSec: 4.1, endSec: (s) => ((s.deathFrame || 290) / 60) - 0.04, text: 'WHY IS THE DOOR RUNNING?!' },
      ],
    },
    {
      id: '02',
      filename: '02_vip_door_scam.mp4',
      choreoKind: 'vip_cardboard_fail',
      hook: 'ONLY GREEDY PLAYERS DIE HERE 😭',
      stamp: 'IT WAS CARDBOARD 🤡',
      minDur: 9.0,
      maxDur: 11.0,
      postFreezeFrames: 275,
      minTotalFrames: 575,
      preCaptions: [
        { startSec: 0.3, endSec: 2.1, text: 'tea break ferry?? 😭' },
        { startSec: 2.3, endSec: 3.95, text: 'ooh shiny VIP exit!! 👀' },
        { startSec: 4.05, endSec: (s) => ((s.deathFrame || 310) / 60) - 0.04, text: 'SCAMMED.' },
      ],
    },
    {
      id: '04',
      filename: '04_fake_system_troll.mp4',
      choreoKind: 'low_battery_fail',
      hook: 'THIS GAME FAKED A 1% BATTERY POPUP TO KILL ME 😭',
      stamp: 'EVIL DEV BEHAVIOR 💀',
      minDur: 10.0,
      maxDur: 12.0,
      postFreezeFrames: 245,
      minTotalFrames: 635,
      preCaptions: [
        { startSec: 1.5, endSec: 4.0, text: 'bro inverted my keys?! 🔁' },
        { startSec: 4.1, endSec: (s) => ((s.trapTriggerFrame || 295) / 60) - 0.05, text: 'almost at exit...' },
        { startSec: (s) => (s.trapTriggerFrame || 295) / 60, endSec: (s) => ((s.deathFrame || 360) / 60) - 0.03, text: 'WAIT 1% BATTERY?! 🪫' },
      ],
    },
    {
      id: '05',
      filename: '05_spot_the_trap_comment_bait.mp4',
      choreoKind: 'hunter_door_pause_fail',
      hook: 'ONLY 1% SPOT THE TRAP BEFORE IT HAPPENS 👀',
      stamp: 'YOU GUESSED WRONG 😂',
      minDur: 9.0,
      maxDur: 11.0,
      postFreezeFrames: 270,
      minTotalFrames: 575,
      preCaptions: [
        { startSec: 0.35, endSec: (s) => ((s.pauseStartFrame || 120) / 60) - 0.05, text: 'clear run to exit door...' },
        { startSec: (s) => (s.pauseEndFrame || 170) / 60, endSec: (s) => ((s.deathFrame || 280) / 60) - 0.03, text: 'DOOR WOKE UP?! 🏃🗡️' },
      ],
      pauseArrow: {
        label: 'PAUSE & GUESS HOW HE DIES 👇',
        fromX: 690,
        fromY: 710,
        toX: 965,
        toY: 910,
      },
    },
    {
      id: '07',
      filename: '07_volume_or_greed_trap.mp4',
      choreoKind: 'volume_overload_fail',
      hook: 'TOLD PLAYERS NOT TO PRESS IT... 💀',
      stamp: 'ZERO SELF CONTROL 🤡',
      minDur: 9.0,
      maxDur: 11.0,
      postFreezeFrames: 185,
      minTotalFrames: 575,
      preCaptions: [
        { startSec: 0.4, endSec: (s) => ((s.trapTriggerFrame || 160) / 60) - 0.04, text: 'DO NOT HIT VOL+ 5x 🚫' },
        { startSec: (s) => (s.trapTriggerFrame || 160) / 60, endSec: (s) => ((s.deathFrame || 275) / 60) - 0.03, text: 'pressing it anyway 😈' },
      ],
    },
  ];

  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable(chromium);
  const server = await startStaticServer();
  let browser;

  const actualCoverage = new Map();
  for (const mp3 of diskMp3s) actualCoverage.set(mp3, new Set());
  const reports = {};

  /** Validate final MP4 immediately and wipe its temp directory before next reel touches disk. */
  async function verifyAndCleanupReel(res, reelTmp, expectedRange) {
    const fullPath = path.join(OUT_DIR, res.filename);
    const probe = await probeMedia(fullPath);
    const v = probe.streams?.find((s) => s.codec_type === 'video') || {};
    const a = probe.streams?.find((s) => s.codec_type === 'audio') || {};
    const dur = Number(probe.format?.duration || 0);
    const sizeBytes = Number(probe.format?.size || fs.statSync(fullPath).size);
    const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
    const meanDb = await detectMeanVolumeDb(fullPath);

    console.log(
      `  ✓ ${res.filename}: ${v.width}x${v.height} @ ${v.r_frame_rate} (${v.codec_name}/${v.pix_fmt}) + ${a.codec_name} | ${dur.toFixed(
        2
      )}s | meanVol=${meanDb}dB | ${sizeMb} MB`
    );

    if (v.width !== REEL_W || v.height !== REEL_H || v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' || a.codec_name !== 'aac') {
      throw new Error(`Invalid media format on ${res.filename}: ${JSON.stringify({ v, a })}`);
    }
    if (meanDb <= -24) {
      throw new Error(`Audio volume too quiet (${meanDb} dB <= -24 dB) on ${res.filename}`);
    }
    if (dur < expectedRange.minDur || dur > expectedRange.maxDur) {
      throw new Error(`Duration ${dur.toFixed(2)}s out of [${expectedRange.minDur}..${expectedRange.maxDur}s] for ${res.filename}`);
    }

    for (const cue of res.cues || []) {
      const k = relSoundKey(cue.path);
      if (actualCoverage.has(k)) actualCoverage.get(k).add(res.id);
    }

    // Immediate SSD cleanup per reel
    fs.rmSync(reelTmp, { recursive: true, force: true });
    console.log(`  🧹 Wiped temp dir .tmp_reel_work/${res.id}`);

    reports[res.id] = { ...res, durationSec: dur, sizeMb, sizeBytes, meanDb };
  }

  try {
    browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

    const runSingleById = async (id) => {
      const cfg = singleReelDefs.find((c) => c.id === id);
      if (!cfg) return;
      const reelTmp = path.join(TMP_ROOT, cfg.id);
      fs.mkdirSync(reelTmp, { recursive: true });
      console.log(`\n▶ Building Reel ${cfg.id}: ${cfg.filename}...`);
      const res = await buildFeaturedSingleReel(browser, server.url, reelTmp, cfg);
      await verifyAndCleanupReel(res, reelTmp, { minDur: cfg.minDur, maxDur: cfg.maxDur });
    };

    if (selected.has('01')) await runSingleById('01');
    if (selected.has('02')) await runSingleById('02');

    if (selected.has('03')) {
      const reelTmp = path.join(TMP_ROOT, '03');
      fs.mkdirSync(reelTmp, { recursive: true });
      console.log('\n▶ Building Reel 03: 03_rage_spiral_3_deaths.mp4...');
      const res = await buildRageSpiralReel(browser, server.url, reelTmp);
      await verifyAndCleanupReel(res, reelTmp, { minDur: 12.0, maxDur: 15.0 });
    }

    if (selected.has('04')) await runSingleById('04');
    if (selected.has('05')) await runSingleById('05');

    if (selected.has('06')) {
      const reelTmp = path.join(TMP_ROOT, '06');
      fs.mkdirSync(reelTmp, { recursive: true });
      console.log('\n▶ Building Reel 06: 06_impossible_vs_skill_issue.mp4...');
      const res = await buildImpossibleVsSkillReel(browser, server.url, reelTmp);
      await verifyAndCleanupReel(res, reelTmp, { minDur: 13.0, maxDur: 16.0 });
    }

    if (selected.has('07')) await runSingleById('07');

    if (selected.has('08')) {
      const reelTmp = path.join(TMP_ROOT, '08');
      fs.mkdirSync(reelTmp, { recursive: true });
      console.log('\n▶ Building Reel 08: 08_all_meme_sounds_chaos_montage.mp4...');
      const res = await buildAllMemeChaosMontage(browser, server.url, reelTmp);
      await verifyAndCleanupReel(res, reelTmp, { minDur: 15.0, maxDur: 18.0 });
    }

    // Write READY_TO_POST.md preserving any already-probed durations if run partially
    for (const [id, fn] of [
      ['01', '01_99_percent_fail_lvl02.mp4'],
      ['02', '02_vip_door_scam.mp4'],
      ['03', '03_rage_spiral_3_deaths.mp4'],
      ['04', '04_fake_system_troll.mp4'],
      ['05', '05_spot_the_trap_comment_bait.mp4'],
      ['06', '06_impossible_vs_skill_issue.mp4'],
      ['07', '07_volume_or_greed_trap.mp4'],
      ['08', '08_all_meme_sounds_chaos_montage.mp4'],
    ]) {
      const p = path.join(OUT_DIR, fn);
      if (!reports[id] && fs.existsSync(p)) {
        const pr = await probeMedia(p);
        reports[id] = { id, filename: fn, durationSec: Number(pr.format?.duration || 0) };
      }
    }
    writeReadyToPostSheet(reports);
    console.log(`\n✓ Wrote exports/final_reels/READY_TO_POST.md`);

    // Print Audio-to-Reel Coverage Map & Assert 100% when running full batch
    console.log('\n=== AUDIO COVERAGE LEDGER (ALL REPO MP3s) ===');
    let usedCount = 0;
    const missedRuntime = [];
    for (const mp3 of diskMp3s) {
      const actualReels = [...(actualCoverage.get(mp3) || [])].sort();
      const plannedReels = plannedByMp3.get(mp3) || [];
      if (actualReels.length > 0) usedCount++;
      else if (selected.size === 8) missedRuntime.push(mp3);
      const displayReels = actualReels.length > 0 ? `Mixed -> Reel [${actualReels.join(', ')}]` : `Planned -> Reel [${plannedReels.join(', ')}]`;
      console.log(`  • ${mp3.padEnd(44)} ${displayReels}`);
    }
    if (selected.size === 8) {
      console.log(`\n🎵 Runtime MP3 Coverage: ${usedCount}/${diskMp3s.length} used in generated MP4s.`);
      if (missedRuntime.length > 0) {
        throw new Error(`Runtime missed MP3s (${missedRuntime.length}): ${missedRuntime.join(', ')}`);
      }
    }
  } finally {
    await closeOverlayPage();
    if (browser) await browser.close().catch(() => {});
    await server.close();
    try {
      if (fs.existsSync(TMP_ROOT)) fs.rmSync(TMP_ROOT, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('AUTO REEL FACTORY FAILED:', err);
  process.exit(1);
});
