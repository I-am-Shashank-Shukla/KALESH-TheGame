/**
 * Automated Playwright + FFmpeg Gameplay Clip & 9:16 Paper-Ink Reel Generator
 *
 * Launches a local static HTTP server, executes deterministic KALESH bots inside
 * headless Chromium via Playwright, trims initial loading frames (0.3s+ clean cut)
 * while holding 1.5s after death/roast, and exports:
 *   1. Clean 960x540 @ 60 FPS H.264 MP4 clips -> exports/raw/<preset>.mp4
 *   2. 1080x1920 9:16 Paper-Ink framed Reels   -> exports/reels/<preset>.mp4
 *
 * Usage:
 *   node scripts/generate_reels.mjs --preset=all
 *   node scripts/generate_reels.mjs --preset=lvl02_shy_door
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const EXPORTS_DIR = path.join(ROOT_DIR, 'exports');
const RAW_DIR = path.join(EXPORTS_DIR, 'raw');
const REELS_DIR = path.join(EXPORTS_DIR, 'reels');
const TMP_DIR = path.join(EXPORTS_DIR, '_tmp');

const VIEWPORT_WIDTH = 960;
const VIEWPORT_HEIGHT = 540;
const REEL_WIDTH = 1080;
const REEL_HEIGHT = 1920;
const GAME_BOX_WIDTH = 1024;
const GAME_BOX_HEIGHT = 576;
const GAME_BOX_X = 28;
const GAME_BOX_Y = 660;
const BORDER_PX = 6;

const TRIM_INITIAL_SEC = 0.3;
const POST_OUTCOME_HOLD_MS = 1500;
const PRE_ACTION_SETTLE_MS = 250;

/** Built-in deterministic fail-bot showcase presets. */
const PRESETS = Object.freeze({
  lvl02_shy_door: {
    id: 'lvl02_shy_door',
    slug: 'free_trial',
    botName: 'shyDoorSpikeFail',
    levelLabel: 'LVL 02 · BHAROSA MAT KAR',
    hook: '99% LOG LEVEL 2 PE RAGE QUIT KARTE HAIN 🚪',
  },
  lvl22_mummy: {
    id: 'lvl22_mummy',
    slug: 'signal_gaya',
    botName: 'mummyDeclineFail',
    levelLabel: 'LVL 22 · SIGNAL GAYA',
    hook: 'MUMMY KA CALL KAAT DIYA 🩴🔥',
  },
  lvl25_lie: {
    id: 'lvl25_lie',
    slug: 'aawaz_aa_gayi',
    botName: 'pitLieFail',
    levelLabel: 'LVL 25 · AAWAZ AA GAYI',
    hook: 'NARRATOR NE BOLA FLOOR SAFE HAI 💀',
  },
  lvl24_volume: {
    id: 'lvl24_volume',
    slug: 'breaking_kalesh',
    botName: 'volumeOverloadFail',
    levelLabel: 'LVL 24 · BREAKING KALESH',
    hook: 'VOLUME 100% SE ZYADA MAT KARNA 🔊💥',
  },
});

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
});

/**
 * Load Playwright dynamically from local or global npm node_modules without
 * requiring a committed package.json.
 */
async function loadPlaywright() {
  for (const pkg of ['playwright', 'playwright-core']) {
    try {
      return await import(pkg);
    } catch {
      // Try next package name or global resolution
    }
  }

  try {
    const require = createRequire(import.meta.url);
    const { execFileSync } = await import('node:child_process');
    const globalRoot = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], {
      encoding: 'utf8',
    }).trim();
    for (const pkg of ['playwright', 'playwright-core']) {
      const candidate = path.join(globalRoot, pkg, 'index.mjs');
      if (fs.existsSync(candidate)) {
        return await import(pathToFileURL(candidate).href);
      }
      const cjsCandidate = path.join(globalRoot, pkg, 'index.js');
      if (fs.existsSync(cjsCandidate)) {
        return require(cjsCandidate);
      }
    }
  } catch {
    // Fall through to descriptive install error
  }

  throw new Error(
    'Playwright package not found. Install locally (gitignored) with: npm install --no-save --no-package-lock playwright'
  );
}

/** Resolve Playwright bundled Chromium first, then system Chrome/Edge fallbacks. */
function resolveBrowserExecutable(chromium) {
  try {
    const pwExec = chromium.executablePath();
    if (pwExec && fs.existsSync(pwExec)) {
      return pwExec;
    }
  } catch {
    // Ignore when executablePath isn't resolvable
  }

  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'];

  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }

  return null;
}

/** Parse `--preset=...` or `--preset ...` CLI flags cleanly. */
function parseCliArgs(argv) {
  let presetArg = null;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg.startsWith('--preset=')) {
      presetArg = arg.slice('--preset='.length).trim();
    } else if (arg === '--preset' && i + 1 < argv.length) {
      presetArg = argv[++i].trim();
    }
  }

  if (help) {
    printUsage();
    process.exit(0);
  }

  const selected = presetArg || 'all';
  if (selected === 'all') {
    return Object.values(PRESETS);
  }

  const preset = PRESETS[selected];
  if (!preset) {
    console.error(`Unknown preset "${selected}". Valid presets: all, ${Object.keys(PRESETS).join(', ')}`);
    printUsage();
    process.exit(1);
  }
  return [preset];
}

function printUsage() {
  console.log(`Usage:
  node scripts/generate_reels.mjs --preset=all
  node scripts/generate_reels.mjs --preset=<name>

Presets:
${Object.values(PRESETS)
  .map((p) => `  - ${p.id.padEnd(16)} (${p.slug} / ${p.botName}) -> "${p.hook}"`)
  .join('\n')}`);
}

/** Start a minimal static HTTP server bound to 127.0.0.1:0. */
function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    const relPath = reqUrl === '/' ? 'index.html' : decodeURIComponent(reqUrl.replace(/^\/+/, ''));
    const fullPath = path.resolve(ROOT_DIR, relPath);

    if (!fullPath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

/** Escape HTML entities cleanly for overlay templates. */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Run an external CLI command (ffmpeg / ffprobe) and capture stdout/stderr. */
function runProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${cmd} exited with code ${code}:\n${stderr.trim()}`));
      }
    });
  });
}

/** Probe video stream metadata via ffprobe. */
async function probeVideo(filePath) {
  const { stdout } = await runProcess('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,r_frame_rate:format=duration,size',
    '-of',
    'json',
    filePath,
  ]);
  const parsed = JSON.parse(stdout);
  const stream = parsed.streams?.[0] || {};
  const format = parsed.format || {};
  return {
    width: Number(stream.width || 0),
    height: Number(stream.height || 0),
    frameRate: stream.r_frame_rate || '0/0',
    durationSec: Number(format.duration || 0),
    sizeBytes: Number(format.size || fs.statSync(filePath).size),
  };
}

/** Build a crisp 1080x1920 Paper-Ink framing PNG template via Playwright. */
async function renderPaperInkFrameTemplate(browser, baseUrl, preset, outPngPath) {
  const ctx = await browser.newContext({
    viewport: { width: REEL_WIDTH, height: REEL_HEIGHT },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  const html = `<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="UTF-8" />
  <base href="${escapeHtml(baseUrl)}/" />
  <link rel="stylesheet" href="css/fonts.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${REEL_WIDTH}px;
      height: ${REEL_HEIGHT}px;
      overflow: hidden;
      background-color: #F2EEE4;
      background-image:
        linear-gradient(to right, rgba(17, 17, 17, 0.065) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(17, 17, 17, 0.065) 1px, transparent 1px);
      background-size: 36px 36px;
      font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif;
      color: #111111;
      position: relative;
    }

    .top-zone {
      position: absolute;
      top: 164px;
      left: 44px;
      right: 44px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
    }

    .brand-row {
      display: flex;
      align-items: center;
      gap: 14px;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 800;
      font-size: 22px;
      letter-spacing: 0.06em;
    }

    .brand-badge {
      background: #111111;
      color: #F2A33A;
      padding: 10px 20px;
      border: 4px solid #111111;
      box-shadow: 6px 6px 0 #F04E36;
    }

    .level-badge {
      background: #FFD60A;
      color: #111111;
      padding: 10px 20px;
      border: 4px solid #111111;
      box-shadow: 6px 6px 0 #111111;
    }

    .hook-card {
      width: 100%;
      background: #FFFDF8;
      border: ${BORDER_PX}px solid #111111;
      box-shadow: 12px 12px 0 #111111;
      padding: 34px 36px;
      text-align: center;
    }

    .hook-text {
      font-size: 56px;
      line-height: 1.16;
      font-weight: 800;
      letter-spacing: -0.015em;
      color: #111111;
      word-break: break-word;
    }

    /* Exact 6px #111111 outer frame around the 1024x576 gameplay overlay at (28, 660) */
    .game-frame {
      position: absolute;
      left: ${GAME_BOX_X - BORDER_PX}px;
      top: ${GAME_BOX_Y - BORDER_PX}px;
      width: ${GAME_BOX_WIDTH + BORDER_PX * 2}px;
      height: ${GAME_BOX_HEIGHT + BORDER_PX * 2}px;
      background: #111111;
      box-shadow: 12px 12px 0 #111111;
    }

    .game-well {
      position: absolute;
      left: ${BORDER_PX}px;
      top: ${BORDER_PX}px;
      width: ${GAME_BOX_WIDTH}px;
      height: ${GAME_BOX_HEIGHT}px;
      background: #F7F5EE;
    }

    .bottom-zone {
      position: absolute;
      top: ${GAME_BOX_Y + GAME_BOX_HEIGHT + 72}px;
      left: 56px;
      right: 56px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 24px;
    }

    .cta-pill {
      background: #F04E36;
      color: #FFFDF8;
      border: ${BORDER_PX}px solid #111111;
      box-shadow: 10px 10px 0 #111111;
      padding: 26px 52px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 38px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-align: center;
    }

    .sub-cta {
      background: #FFFDF8;
      color: #111111;
      border: 4px solid #111111;
      box-shadow: 6px 6px 0 #111111;
      padding: 12px 26px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 0.06em;
    }
  </style>
</head>
<body>
  <div class="top-zone">
    <div class="brand-row">
      <span class="brand-badge">KALESH</span>
      <span class="level-badge">${escapeHtml(preset.levelLabel)}</span>
    </div>
    <div class="hook-card">
      <div class="hook-text">${escapeHtml(preset.hook)}</div>
    </div>
  </div>

  <div class="game-frame">
    <div class="game-well"></div>
  </div>

  <div class="bottom-zone">
    <div class="cta-pill">PLAY FREE · LINK IN BIO</div>
    <div class="sub-cta">TRUST NOBODY // 60 FPS TROLL PLATFORMER</div>
  </div>
</body>
</html>`;

  try {
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts?.ready);
    await page.screenshot({ path: outPngPath });
  } finally {
    await ctx.close();
  }
}

/**
 * Record one deterministic bot preset in headless Chromium via Playwright,
 * trimming initial loading frames (>= 0.3s) and holding 1.5s post-death/roast.
 */
async function recordPresetGameplay(browser, baseUrl, preset, tmpDir) {
  const ctx = await browser.newContext({
    viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    deviceScaleFactor: 1,
    hasTouch: false,
    isMobile: false,
    recordVideo: {
      dir: tmpDir,
      size: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    },
  });

  const page = await ctx.newPage();

  let botResult = null;

  try {
    await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: '#touch-controls, .touch-controls { display: none !important; }' });
    await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), null, {
      timeout: 15000,
    });

    await page.evaluate((slug) => {
      const { audio, ui, levelManager } = window.__engine;
      document.body.classList.add('is-touch-hidden');
      audio?.unlock?.();
      ui?.hideTitleScreen?.();
      levelManager.loadBySlug(slug);
      levelManager.render();
    }, preset.slug);

    // Let 2 painted frames settle on the loaded chamber, then brief pre-action hold
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    );
    await page.waitForTimeout(PRE_ACTION_SETTLE_MS);

    botResult = await page.evaluate(async ({ slug, botName }) => {
      return await window.__bots.run(slug, botName, {
        framesPerYield: 1,
        loadFresh: true,
      });
    }, preset);

    // Hold 1.5s after death/roast so the freeze-frame, roast bubble, and punchline play out cleanly
    await page.waitForTimeout(POST_OUTCOME_HOLD_MS);

    const video = page.video();
    await page.close();
    const webmPath = video ? await video.path() : null;
    await ctx.close();
    if (!webmPath || !fs.existsSync(webmPath)) {
      throw new Error(`Failed to capture .webm recording for preset "${preset.id}"`);
    }
    return { webmPath, botResult };
  } catch (err) {
    await ctx.close().catch(() => {});
    throw err;
  }
}

/** Encode clean 960x540 @ 60 FPS H.264 MP4 from recorded .webm using frame-accurate seek. */
async function encodeRawMp4(webmPath, trimStartSec, outRawPath) {
  await runProcess('ffmpeg', [
    '-y',
    '-i',
    webmPath,
    '-ss',
    trimStartSec.toFixed(3),
    '-vf',
    `scale=${VIEWPORT_WIDTH}:${VIEWPORT_HEIGHT}:flags=lanczos`,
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
    outRawPath,
  ]);
}

/** Composite 960x540 gameplay MP4 inside 1080x1920 Paper-Ink template -> 9:16 Reel MP4. */
async function encodeReelMp4(rawMp4Path, framePngPath, outReelPath) {
  const filterGraph = [
    `[1:v]setpts=PTS-STARTPTS,scale=${GAME_BOX_WIDTH}:${GAME_BOX_HEIGHT}:flags=lanczos[game]`,
    `[0:v][game]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[outv]`,
  ].join(';');

  await runProcess('ffmpeg', [
    '-y',
    '-loop',
    '1',
    '-i',
    framePngPath,
    '-i',
    rawMp4Path,
    '-filter_complex',
    filterGraph,
    '-map',
    '[outv]',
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
    outReelPath,
  ]);
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function processPreset(browser, baseUrl, preset) {
  const presetTmpDir = path.join(TMP_DIR, preset.id);
  fs.mkdirSync(presetTmpDir, { recursive: true });

  console.log(`\n▶ Recording preset [${preset.id}] (${preset.slug} :: ${preset.botName})...`);
  const { webmPath, botResult } = await recordPresetGameplay(
    browser,
    baseUrl,
    preset,
    presetTmpDir
  );

  const webmMeta = await probeVideo(webmPath);
  const trimStartSec =
    webmMeta.durationSec > TRIM_INITIAL_SEC + 1.0 ? TRIM_INITIAL_SEC : 0;

  const rawOutPath = path.join(RAW_DIR, `${preset.id}.mp4`);
  const reelOutPath = path.join(REELS_DIR, `${preset.id}.mp4`);
  const framePngPath = path.join(presetTmpDir, `${preset.id}_frame.png`);

  try {
    await encodeRawMp4(webmPath, trimStartSec, rawOutPath);
    await renderPaperInkFrameTemplate(browser, baseUrl, preset, framePngPath);
    await encodeReelMp4(rawOutPath, framePngPath, reelOutPath);
  } finally {
    // Delete temporary .webm and frame PNG artifacts immediately after encoding
    fs.rmSync(presetTmpDir, { recursive: true, force: true });
  }

  const rawMeta = await probeVideo(rawOutPath);
  const reelMeta = await probeVideo(reelOutPath);

  console.log(
    `  ✓ Bot outcome : ${botResult?.actual || 'ok'} (${botResult?.simSeconds ?? '?'}s sim)`
  );
  console.log(
    `  ✓ Trim applied: ${trimStartSec.toFixed(2)}s (captured ${webmMeta.durationSec.toFixed(2)}s)`
  );
  console.log(
    `  ✓ Raw 16:9 MP4: ${path.relative(ROOT_DIR, rawOutPath)} | ${rawMeta.width}x${rawMeta.height} | ${rawMeta.durationSec.toFixed(2)}s | ${formatMb(rawMeta.sizeBytes)}`
  );
  console.log(
    `  ✓ Reel 9:16   : ${path.relative(ROOT_DIR, reelOutPath)} | ${reelMeta.width}x${reelMeta.height} | ${reelMeta.durationSec.toFixed(2)}s | ${formatMb(reelMeta.sizeBytes)}`
  );

  return { preset: preset.id, botResult, rawOutPath, rawMeta, reelOutPath, reelMeta };
}

async function main() {
  const presets = parseCliArgs(process.argv.slice(2));
  const { chromium } = await loadPlaywright();

  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(REELS_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  const executablePath = resolveBrowserExecutable(chromium);
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
  };
  if (executablePath) {
    launchOpts.executablePath = executablePath;
  }

  const { server, baseUrl } = await startStaticServer();
  const browser = await chromium.launch(launchOpts);

  const results = [];
  try {
    for (const preset of presets) {
      results.push(await processPreset(browser, baseUrl, preset));
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }

  console.log(`\n✅ Completed ${results.length} preset(s).`);
}

main().catch((err) => {
  console.error('✖ Reel generation failed:', err);
  process.exit(1);
});
