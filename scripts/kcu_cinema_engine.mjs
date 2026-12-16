#!/usr/bin/env node
/**
 * KALESH CINEMATIC UNIVERSE (KCU) — Marvel / Avengers-Grade Faceless Video Studio
 *
 * Outputs 7 complete, upload-ready marketing MP4s into `exports/kcu_cinema/`
 * plus `exports/kcu_cinema/KCU_LAUNCH_PLAYBOOK.md`:
 *   - Ep 1 ("Infinity Trap"):     01_kcu_infinity_trap_9x16.mp4 & _16x9.mp4 (30-34s)
 *   - Ep 2 ("Civil War"):         02_kcu_civil_war_player_vs_dev_9x16.mp4    (20-24s)
 *   - Ep 3 ("14 Million Futures"):03_kcu_14_million_futures_9x16.mp4 & _16x9.mp4 (18-22s)
 *   - Ep 4 ("Bullet-Time Loop"):  04_kcu_bullet_time_betrayal_9x16.mp4       (11-14s)
 *   - Ep 5 ("Villain Challenge"): 05_kcu_villain_dev_challenge_9x16.mp4      (15-18s)
 *
 * Features:
 *   - Read-only telemetry observer injected via Playwright `page.addInitScript`
 *     logging `{ frame, tMs, playerX, playerY, vx, vy, died, levelId }` to `.tmp_kcu_work/<ep>/telemetry.json`.
 *   - Virtual Camera Engine: 1.6x-2.2x Hero Tracking, 6-frame 1.0x->2.4x Crash-Zoom,
 *     0.25x Bullet-Time slow-mo, 2-frame inverted comic impact flash + radial speed-lines
 *     + 6-frame shake + 0.5s freeze, 14-FPS Marvel Comic Flip Intro, and diagonal Split-Screen.
 *   - Neural VO (`edge-tts` Narrator + Architect) with FFmpeg silence-trim & EQ (graceful fallback),
 *     procedural 48kHz stereo Avengers WAV SFX, and real restored meme MP3s.
 *   - Zero-bloat SSD guard: deletes `.tmp_kcu_work/<ep>` immediately after validation
 *     and removes `.tmp_kcu_work` unconditionally in `finally`.
 *
 * Usage:
 *   node scripts/kcu_cinema_engine.mjs --ep=all
 *   node scripts/kcu_cinema_engine.mjs --ep=1
 *   node scripts/kcu_cinema_engine.mjs --ep=2,4
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, 'exports', 'kcu_cinema');
const TMP_ROOT = path.join(ROOT_DIR, '.tmp_kcu_work');
const SFX_TMP = path.join(TMP_ROOT, 'sfx');
const VO_TMP = path.join(TMP_ROOT, 'vo');

const REEL_W = 1080;
const REEL_H = 1920;
const GAME_BOX_X = 40;
const GAME_BOX_Y = 530;
const GAME_BOX_W = 1000;
const GAME_BOX_H = 562;

const LAND_W = 1920;
const LAND_H = 1080;

const SHAKE_OFFSETS = Object.freeze([
  [-20, 14],
  [18, -15],
  [-15, 11],
  [12, -9],
  [-8, 6],
  [5, -3],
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

function voFile(key) {
  return path.join(VO_TMP, `${key}.mp3`);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseEpisodeFilter(argv) {
  let argVal = 'all';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--ep=')) argVal = a.slice('--ep='.length).trim();
    else if (a === '--ep' && i + 1 < argv.length) argVal = argv[++i].trim();
  }
  if (argVal === 'all') return new Set(['1', '2', '3', '4', '5']);
  return new Set(
    argVal
      .split(',')
      .map((s) => s.trim().replace(/^0+/, ''))
      .filter(Boolean)
  );
}

/** Verify all MP3 paths referenced exist on disk before building anything. */
function verifyAllRepoAudioAssets() {
  const dirs = [path.join(ROOT_DIR, 'assets', 'sounds'), path.join(ROOT_DIR, 'assets', 'sounds', 'meme')];
  let count = 0;
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.isFile() && ent.name.toLowerCase().endsWith('.mp3')) count++;
    }
  }
  const required = [
    sharedSfx('bonk'),
    sharedSfx('cartoon_tiptoe'),
    sharedSfx('goofy_clown_horn'),
    sharedSfx('sarcastic_claps'),
    sharedSfx('title_slam_hit'),
    sharedSfx('glitch_error_pop'),
    sharedSfx('kyc_rejected_buzzer'),
    sharedSfx('vault_unlock_clank'),
    sharedSfx('challan_whistle'),
    sharedSfx('aadhaar_scan_beep'),
    sharedSfx('paint_bucket_splash'),
    sharedSfx('click'),
    memeSfx('emotional_damage'),
    memeSfx('faaah'),
    memeSfx('kanchana_jumpscare'),
    memeSfx('meri_jung_sad'),
    memeSfx('dramatic_serial_sting'),
    memeSfx('chappal_slap'),
    memeSfx('vine_boom'),
    memeSfx('tehelka'),
    memeSfx('gta_wasted'),
    memeSfx('rajpal_shock'),
    memeSfx('aayein'),
    memeSfx('eh_frustrated'),
    memeSfx('ammi_bacha'),
    memeSfx('curb_credits'),
    memeSfx('sad_violin'),
    memeSfx('khatam_tata'),
    memeSfx('win_gta'),
    memeSfx('wrong'),
    memeSfx('shakal_dekhi'),
    memeSfx('takleef'),
  ];
  for (const p of required) {
    if (!fs.existsSync(p)) throw new Error(`Missing required audio asset: ${p}`);
  }
  console.log(`🎵 Audited ${count} repo MP3s (${required.length} mapped KCU cues verified on disk).`);
}

// ─── Procedural 48kHz Stereo Avengers Sound Design Synthesizer ──────────────
function writeStereoWav(outPath, durationSec, sampleRate, sampleFn) {
  const numSamples = Math.max(1, Math.round(durationSec * sampleRate));
  const dataBytes = numSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  const lArr = new Float32Array(numSamples);
  const rArr = new Float32Array(numSamples);
  let peak = 1e-6;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const [l, r] = sampleFn(t, i, durationSec, sampleRate);
    lArr[i] = l;
    rArr[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
  }

  const norm = peak > 0.92 ? 0.92 / peak : 0.9 / Math.max(peak, 0.2);
  for (let i = 0; i < numSamples; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, lArr[i] * norm)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, rArr[i] * norm)) * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(outPath, buf);
}

function synthAvengersSoundDesign() {
  fs.mkdirSync(SFX_TMP, { recursive: true });
  const SR = 48000;
  let detSeed = 20261215;
  const nextNoise = () => {
    detSeed = (detSeed * 1664525 + 1013904223) >>> 0;
    return detSeed / 0x7fffffff - 1.0;
  };
  const saw = (ph) => 2 * (ph - Math.floor(ph + 0.5));

  // 1. avengers_braaam.wav (2.3s): Low brass triad + sub growl
  let p1 = 0, p2 = 0, p3 = 0, p4 = 0, pSub = 0, lpL = 0, lpR = 0;
  writeStereoWav(cinemaWav('avengers_braaam'), 2.3, SR, (t, _i, dur) => {
    const bend = 1 - 0.035 * (t / dur);
    p1 += (55 * bend) / SR;
    p2 += (82.41 * bend) / SR;
    p3 += (110 * bend) / SR;
    p4 += (130.81 * bend) / SR;
    pSub += (27.5 * bend) / SR;
    const att = Math.min(1, t / 0.08);
    const dec = Math.exp(-t * 1.1);
    const fade = t > dur - 0.3 ? Math.max(0, (dur - t) / 0.3) : 1;
    const rawL = (saw(p1) * 0.45 + saw(p2 + 0.1) * 0.3 + saw(p3) * 0.25 + saw(p4) * 0.16 + Math.sin(pSub * Math.PI * 2) * 0.52) * att * dec;
    const rawR = (saw(p1 + 0.12) * 0.45 + saw(p2) * 0.3 + saw(p3 + 0.18) * 0.25 + saw(p4 + 0.07) * 0.16 + Math.sin((pSub + 0.04) * Math.PI * 2) * 0.52) * att * dec;
    const cut = 0.05 + 0.14 * Math.exp(-t * 1.3);
    lpL += (rawL - lpL) * cut;
    lpR += (rawR - lpR) * cut;
    return [Math.tanh(lpL * 2.5) * fade, Math.tanh(lpR * 2.5) * fade];
  });

  // 2. cinema_boom.wav (1.4s): Deep sub-bass impact drop
  let bPh = 0, bLp = 0;
  writeStereoWav(cinemaWav('cinema_boom'), 1.4, SR, (t, _i, dur) => {
    const freq = 32 + 98 * Math.exp(-t * 17);
    bPh += freq / SR;
    const sub = Math.sin(bPh * Math.PI * 2) * Math.min(1, t / 0.006) * Math.exp(-t * 3.0);
    bLp += (nextNoise() - bLp) * 0.24;
    const snap = bLp * Math.exp(-t * 42) * 0.7;
    const fade = t > dur - 0.18 ? Math.max(0, (dur - t) / 0.18) : 1;
    const v = Math.tanh((sub * 1.4 + snap) * 1.25) * fade;
    return [v, v * 0.98];
  });

  // 3. whip_pan_whoosh.wav (0.42s): Directional stereo L->R air sweep
  let wLpL = 0, wLpR = 0, wHp = 0, wPrev = 0;
  writeStereoWav(cinemaWav('whip_pan_whoosh'), 0.42, SR, (t, _i, dur) => {
    const u = t / dur;
    const n = nextNoise();
    wHp = 0.9 * (wHp + n - wPrev);
    wPrev = n;
    const env = Math.sin(u * Math.PI) * 1.1;
    const panL = Math.cos(u * Math.PI * 0.45);
    const panR = Math.sin(u * Math.PI * 0.45 + 0.12);
    const cut = 0.08 + 0.45 * Math.sin(u * Math.PI);
    wLpL += (wHp - wLpL) * cut;
    wLpR += (wHp - wLpR) * cut;
    return [Math.tanh(wLpL * env * panL * 2.2), Math.tanh(wLpR * env * panR * 2.2)];
  });

  // 4. riser_tension.wav (3.2s): Accelerating metallic riser cutting to 0.3s dead silence
  let rPh = 0, rHp = 0, rPrev = 0, rLp = 0;
  writeStereoWav(cinemaWav('riser_tension'), 3.2, SR, (t, _i, dur) => {
    if (t >= dur - 0.3) return [0, 0];
    const activeDur = dur - 0.3;
    const p = t / activeDur;
    rPh += (150 * Math.pow(15, p)) / SR;
    const env = Math.pow(p, 1.8);
    const n = nextNoise();
    rHp = 0.94 * (rHp + n - rPrev);
    rPrev = n;
    rLp += (rHp - rLp) * (0.04 + 0.44 * p);
    const pulse = Math.pow(Math.max(0, Math.sin(t * (2.5 + 12 * p * p) * Math.PI * 2)), 6) * env * 0.36;
    const s = Math.tanh((rLp * 0.55 + Math.sin(rPh * Math.PI * 2) * 0.32 + pulse) * env * 1.4);
    return [s, s * 0.95];
  });

  // 5. bullet_time_bass.wav (2.6s): Low muffled underwater time-warp drone
  let btPh = 0;
  writeStereoWav(cinemaWav('bullet_time_bass'), 2.6, SR, (t, _i, dur) => {
    const f = 44 - 16 * (t / dur);
    btPh += f / SR;
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.2 * Math.PI * 2);
    const att = Math.min(1, t / 0.14);
    const fade = t > dur - 0.18 ? Math.max(0, (dur - t) / 0.18) : 1;
    const v = Math.tanh((Math.sin(btPh * Math.PI * 2) * 0.95 + Math.sin(btPh * 4 * Math.PI) * 0.25) * pulse) * att * fade;
    return [v, v];
  });

  // 6. record_scratch.wav (0.42s): Instant comedic tonal whiplash
  let rsPh = 0;
  writeStereoWav(cinemaWav('record_scratch'), 0.42, SR, (t, _i, dur) => {
    const u = t / dur;
    const f = u < 0.32 ? 980 - 740 * (u / 0.32) : u < 0.68 ? 240 + 1080 * ((u - 0.32) / 0.36) : 1320 - 1180 * ((u - 0.68) / 0.32);
    rsPh += f / SR;
    const grit = Math.sin(u * 40) * 0.22 + nextNoise() * 0.07;
    const env = Math.min(1, t / 0.01) * (u > 0.84 ? (1 - u) / 0.16 : 1);
    const v = Math.tanh((saw(rsPh) * 0.72 + grit) * env * 1.35);
    return [v, v * 0.94];
  });

  console.log('🔊 Synthesized 6 procedural 48kHz Avengers WAV SFX into .tmp_kcu_work/sfx/');
}

// ─── Faceless Neural Voiceover (edge-tts + Trim/EQ, Graceful Fallback) ─────
async function prepareNeuralVoiceovers() {
  fs.mkdirSync(VO_TMP, { recursive: true });
  const specs = [
    // Episode 1
    { key: 'ep1_vo1', voice: 'en-US-ChristopherNeural', rate: '+8%', pitch: '-5Hz', text: 'Twenty-six levels. One tiny hero. Reach the door.' },
    { key: 'ep1_vo2', voice: 'en-US-ChristopherNeural', rate: '+4%', pitch: '-6Hz', text: 'He thought he had won.' },
    { key: 'ep1_vo3', voice: 'en-IN-PrabhatNeural', rate: '+12%', pitch: '-2Hz', text: 'Spoiler alert. Doors lie.' },
    { key: 'ep1_vo4', voice: 'en-US-ChristopherNeural', rate: '+2%', pitch: '-7Hz', text: 'Trust nobody.' },
    // Episode 2
    { key: 'ep2_vo1', voice: 'en-IN-PrabhatNeural', rate: '+12%', pitch: '-1Hz', text: 'Cute jump. Catch the door.' },
    { key: 'ep2_vo2', voice: 'en-IN-PrabhatNeural', rate: '+12%', pitch: '-1Hz', text: 'V-I-P? You really fell for cardboard?' },
    { key: 'ep2_vo3', voice: 'en-IN-PrabhatNeural', rate: '+12%', pitch: '-2Hz', text: 'Even your screen works for me.' },
    // Episode 3
    { key: 'ep3_vo1', voice: 'en-US-ChristopherNeural', rate: '+8%', pitch: '-5Hz', text: 'I saw fourteen million runs of Level two.' },
    { key: 'ep3_vo2', voice: 'en-US-ChristopherNeural', rate: '+0%', pitch: '-7Hz', text: 'One.' },
    // Episode 5
    { key: 'ep5_vo1', voice: 'en-IN-PrabhatNeural', rate: '+10%', pitch: '-2Hz', text: "Easy? Let's test your blood pressure." },
    { key: 'ep5_vo2', voice: 'en-IN-PrabhatNeural', rate: '+8%', pitch: '-3Hz', text: 'Admit defeat.' },
  ];

  const voMeta = {};
  let okCount = 0;
  for (const sp of specs) {
    const rawMp3 = path.join(VO_TMP, `${sp.key}_raw.mp3`);
    const outMp3 = voFile(sp.key);
    try {
      let ttsErr = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await runProcess('python', [
            '-m', 'edge_tts',
            '--voice', sp.voice,
            '--rate', sp.rate,
            '--pitch', sp.pitch,
            '--text', sp.text,
            '--write-media', rawMp3,
          ]);
          ttsErr = null;
          break;
        } catch (e) {
          ttsErr = e;
          if (attempt < 2) await new Promise((r) => setTimeout(r, 600));
        }
      }
      if (ttsErr) throw ttsErr;
      // Trim silence & broadcast EQ
      await runProcess('ffmpeg', [
        '-y', '-i', rawMp3,
        '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:stop_periods=-1:stop_duration=0.09:stop_threshold=-42dB,highpass=f=85,equalizer=f=180:t=q:w=1.2:g=3,equalizer=f=3000:t=q:w=1.3:g=2.5,acompressor=threshold=-16dB:ratio=4:attack=5:release=60,loudnorm=I=-14:TP=-1.0',
        '-ar', '48000', '-ac', '2', '-b:a', '128k', outMp3,
      ]);
      try { fs.rmSync(rawMp3, { force: true }); } catch {}
      const pr = await probeMedia(outMp3);
      voMeta[sp.key] = { available: true, durationSec: Number(pr.format?.duration || 1.5), text: sp.text };
      okCount++;
    } catch (err) {
      console.warn(`⚠️ VO fallback (no TTS for ${sp.key}): ${err.message?.split('\n')[0] || err}`);
      voMeta[sp.key] = { available: false, durationSec: 0, text: sp.text };
    }
  }
  console.log(`🎙️ Neural VO Status: ${okCount}/${specs.length} lines synthesized cleanly into .tmp_kcu_work/vo/`);
  return voMeta;
}

// ─── Infrastructure & FFmpeg Helpers ─────────────────────────────────────
async function loadPlaywright() {
  for (const pkg of ['playwright', 'playwright-core']) {
    try { return await import(pkg); } catch {}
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
  for (const exe of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) {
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
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) });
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
    '-v', 'error',
    '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration,size',
    '-of', 'json',
    filePath,
  ]);
  return JSON.parse(stdout);
}

async function detectMeanVolumeDb(filePath) {
  const { stderr } = await runProcess('ffmpeg', [
    '-y', '-i', filePath,
    '-af', 'volumedetect',
    '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null',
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
      '-y', '-f', 'image2pipe', '-vcodec', 'png', '-r', '60', '-i', 'pipe:0',
      '-vf', `scale=${width}:${height}:flags=lanczos`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18',
      '-movflags', '+faststart', '-an', outPath,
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

async function encodeStillMp4(pngPath, durationSec, outMp4) {
  await runProcess('ffmpeg', [
    '-y', '-loop', '1', '-t', durationSec.toFixed(3), '-i', pngPath,
    '-vf', 'fps=60', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18',
    '-movflags', '+faststart', '-an', outMp4,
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
    const durCap = Math.max(0.15, Math.min(cue.maxDurSec ?? 3.2, rem));
    const fadeSt = Math.max(0.03, durCap - 0.11);
    const vol = cue.gain ?? 1.0;
    const lbl = `[s${i}]`;
    parts.push(
      `[${idx}:a]aformat=channel_layouts=stereo:sample_rates=48000,atrim=0:${durCap.toFixed(
        3
      )},afade=t=out:st=${fadeSt.toFixed(3)}:d=0.11,volume=${vol.toFixed(
        2
      )},adelay=${delayMs}|${delayMs}${lbl}`
    );
    labels.push(lbl);
  });

  parts.push(
    `${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,dynaudnorm=f=150:g=9:p=0.92,alimiter=limit=0.95,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`
  );

  await runProcess('ffmpeg', [
    ...inputs, '-filter_complex', parts.join(';'),
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-shortest', outFinalMp4,
  ]);
}

// ─── Reusable Overlay Renderers (9:16 + 16:9 Strict Safe Zones) ───────────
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
    try { await ctx.close(); } catch {}
  }
  overlayPages.clear();
}

function renderRichSegments(parts) {
  return parts
    .map((p) => (typeof p === 'string' ? escapeHtml(p) : p.red ? `<span class="red">${escapeHtml(p.text)}</span>` : escapeHtml(p.text)))
    .join('');
}

/**
 * 1. Marvel Paper-Ink Comic Flip Intro (1.6s @ 14 FPS)
 * Streams 22 rapid panel flips directly via pipe encoder across 10 real captured Paper-Ink gameplay strips,
 * sweeping vermilion #F04438 comic wash, resolving via zoom-out into KALESH STUDIOS / KALESH!
 */
async function buildMarvelComicFlipIntroMp4(browser, baseUrl, panelB64List, outMp4, width, height) {
  const page = await getOverlayPage(browser, baseUrl, width, height);
  const totalFrames = 96; // 1.60s @ 60 FPS
  const flipHold = 4; // ~15 FPS comic flip rate -> rapid 14-15 FPS montage!
  const enc = startPipeEncoder(outMp4, width, height);

  try {
    await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
      @font-face { font-family: 'Space Grotesk'; font-weight: 700; src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2'); }
      @font-face { font-family: 'JetBrains Mono'; font-weight: 800; src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2'); }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #111111; position: relative; font-family: 'Space Grotesk', sans-serif; }
      #panel { position: absolute; inset: 0; object-fit: cover; width: 100%; height: 100%; opacity: 0.92; }
      #wash { position: absolute; inset: 0; background: #F04438; mix-blend-mode: multiply; opacity: 0.55; }
      #halftone { position: absolute; inset: 0; background-image: repeating-linear-gradient(45deg, rgba(17,17,17,0.16) 0 2px, transparent 2px 8px); }
      .brand-box { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
      .safe { ${height > width ? 'width: 820px; margin-right: 70px; margin-bottom: 120px;' : 'width: 1400px;'} display: flex; flex-direction: column; align-items: center; gap: 18px; }
      #kalesh-slab {
        background: #F04438; color: #FFFFFF; border: 7px solid #111111;
        box-shadow: 10px 10px 0 #111111; border-radius: 14px;
        padding: ${height > width ? '18px 40px' : '22px 58px'};
        font-size: ${height > width ? '72px' : '108px'};
        font-weight: 700; letter-spacing: 0.14em; line-height: 1.02;
        transform-origin: center center;
      }
      #studios-sub {
        background: #111111; color: #FFD60A; border: 4px solid #111111;
        box-shadow: 6px 6px 0 #111111; border-radius: 8px;
        padding: 10px 24px; font-family: 'JetBrains Mono', monospace;
        font-size: ${height > width ? '22px' : '28px'}; font-weight: 800; letter-spacing: 0.22em;
      }
    </style></head><body>
      <img id="panel" />
      <div id="wash"></div>
      <div id="halftone"></div>
      <div class="brand-box"><div class="safe">
        <div id="kalesh-slab">K A L E S H</div>
        <div id="studios-sub">KALESH STUDIOS</div>
      </div></div>
    </body></html>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts?.ready);

    for (let f = 0; f < totalFrames; f++) {
      const panelIdx = Math.floor(f / flipHold) % panelB64List.length;
      const zoomOut = f < 54 ? 1.55 - (f / 54) * 0.55 : 1.0;
      const slabAlpha = f < 22 ? 0.4 + (f / 22) * 0.6 : 1.0;
      const panelAlpha = f >= 68 ? Math.max(0, 1 - (f - 68) / 20) : 0.92;
      const washAlpha = f >= 72 ? 0.85 : 0.56;

      await page.evaluate(
        ({ src, z, sa, pa, wa }) => {
          const img = document.getElementById('panel');
          img.src = `data:image/png;base64,${src}`;
          img.style.opacity = String(pa);
          img.style.transform = `scale(${(1.08 + z * 0.08).toFixed(3)})`;
          document.getElementById('wash').style.opacity = String(wa);
          const slab = document.getElementById('kalesh-slab');
          slab.style.transform = `scale(${z.toFixed(3)})`;
          slab.style.opacity = String(sa);
        },
        { src: panelB64List[panelIdx], z: zoomOut, sa: slabAlpha, pa: panelAlpha, wa: washAlpha }
      );
      const buf = await page.screenshot();
      await writeStreamBuffer(enc.proc.stdin, buf);
    }

    enc.proc.stdin.end();
    await enc.donePromise;
  } finally {
    try { enc.proc.stdin.end(); } catch {}
    await Promise.allSettled([enc.donePromise]);
  }
}

/** Render Cinema Title Cards / Civil War VS Cards / End Slams. */
async function renderKcuCardPng(
  browser,
  baseUrl,
  {
    width,
    height,
    theme = 'thriller', // 'thriller' | 'vs-civilwar' | 'end-slam' | 'villain-cta'
    lines = [],
    subtitle = '',
    ctaTop = '',
    ctaBottom = '',
    postCredits = '',
    outPath,
  }
) {
  const page = await getOverlayPage(browser, baseUrl, width, height);
  const isV = height > width;
  const isDark = theme === 'thriller' || theme === 'vs-civilwar';
  const bgCss = isDark
    ? 'background: radial-gradient(circle at 50% 45%, #1F1F24 0%, #09090B 78%);'
    : `background-color: #F2EEE4;
       background-image: linear-gradient(to right, rgba(17,17,17,0.065) 1px, transparent 1px),
                         linear-gradient(to bottom, rgba(17,17,17,0.065) 1px, transparent 1px);
       background-size: 36px 36px;`;

  const linesHtml = lines.map((ln) => `<div>${Array.isArray(ln) ? renderRichSegments(ln) : escapeHtml(ln)}</div>`).join('');

  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
    @font-face { font-family: 'Space Grotesk'; font-weight: 700; src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2'); }
    @font-face { font-family: 'JetBrains Mono'; font-weight: 800; src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2'); }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: ${width}px; height: ${height}px; overflow: hidden; ${bgCss} position: relative; font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif; }
    .safe {
      position: absolute;
      ${isV ? 'left: 52px; top: 250px; width: 860px; height: 1230px;' : 'left: 140px; top: 140px; width: 1640px; height: 800px;'}
      display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: ${isV ? '24px' : '28px'};
    }
    .thriller-txt { color: #F8FAFC; font-size: ${isV ? '54px' : '68px'}; font-weight: 700; line-height: 1.14; letter-spacing: 0.06em; text-transform: uppercase; }
    .thriller-txt .red { color: #F04438; }
    .vs-row { display: flex; flex-direction: ${isV ? 'column' : 'row'}; align-items: center; gap: 24px; width: 100%; justify-content: center; }
    .vs-hero { background: #F2EEE4; color: #111111; border: 6px solid #111111; box-shadow: 9px 9px 0 #38BDF8; border-radius: 16px; padding: 24px 36px; display: flex; align-items: center; gap: 20px; }
    .vs-badge { background: #FFD60A; color: #111111; border: 6px solid #111111; border-radius: 999px; padding: 14px 26px; font-size: 46px; font-weight: 700; transform: rotate(-6deg); }
    .vs-dev { background: #F04438; color: #FFFFFF; border: 6px solid #111111; box-shadow: 9px 9px 0 #000000; border-radius: 16px; padding: 24px 36px; display: flex; align-items: center; gap: 20px; }
    .vs-name { font-size: ${isV ? '44px' : '50px'}; font-weight: 700; letter-spacing: 0.04em; }
    .logo { background: #FFD60A; color: #111111; border: 6px solid #111111; box-shadow: 10px 10px 0 #111111; border-radius: 16px; padding: ${isV ? '16px 40px' : '20px 56px'}; font-size: ${isV ? '72px' : '106px'}; font-weight: 700; letter-spacing: 0.14em; transform: rotate(-1.5deg); }
    .card { background: #FFFFFF; color: #111111; border: 5px solid #111111; box-shadow: 9px 9px 0 #111111; border-radius: 14px; padding: 22px 32px; font-size: ${isV ? '38px' : '46px'}; font-weight: 700; line-height: 1.16; text-transform: uppercase; }
    .card .red { color: #F04438; }
    .cta { background: #111111; color: #FFD60A; border: 4px solid #111111; box-shadow: 7px 7px 0 #F04438; border-radius: 12px; padding: 14px 26px; font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace; font-size: ${isV ? '21px' : '25px'}; font-weight: 800; line-height: 1.35; text-transform: uppercase; }
    .cta-t { color: #FFFFFF; margin-bottom: 4px; }
    .post { margin-top: 8px; background: #09090B; color: #FFD60A; border: 3px solid #111111; border-radius: 8px; padding: 10px 20px; font-family: 'JetBrains Mono', monospace; font-size: ${isV ? '18px' : '21px'}; font-weight: 800; letter-spacing: 0.04em; }
    .comment-bait { background: #FFFFFF; color: #111111; border: 5px solid #111111; box-shadow: 8px 8px 0 #111111; border-radius: 14px; padding: 22px 30px; text-align: left; width: ${isV ? '820px' : '1100px'}; }
    .cm-user { font-family: 'JetBrains Mono', monospace; font-size: 24px; font-weight: 800; color: #F04438; margin-bottom: 8px; }
    .cm-body { font-size: ${isV ? '40px' : '48px'}; font-weight: 700; line-height: 1.15; }
  </style></head><body><div class="safe">
    ${theme === 'vs-civilwar' ? `
      <div class="vs-row">
        <div class="vs-hero">
          <svg viewBox="0 0 88 88" width="76" height="76">
            <rect x="4" y="4" width="68" height="72" rx="10" fill="#38BDF8" stroke="#111111" stroke-width="6"/>
            <circle cx="28" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/><circle cx="50" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
            <circle cx="30" cy="30" r="3.6" fill="#111111"/><circle cx="52" cy="30" r="3.6" fill="#111111"/>
            <path d="M18 19 L34 24 M60 19 L44 24" stroke="#111111" stroke-width="5.5" stroke-linecap="round"/>
          </svg>
          <div class="vs-name">GUDDU</div>
        </div>
        <div class="vs-badge">VS</div>
        <div class="vs-dev">
          <svg viewBox="0 0 88 88" width="76" height="76">
            <path d="M16 74 Q44 12 72 74 Z" fill="#111111" stroke="#FFFFFF" stroke-width="4"/>
            <circle cx="35" cy="48" r="5" fill="#F04438"/><circle cx="53" cy="48" r="5" fill="#F04438"/>
          </svg>
          <div class="vs-name">THE ARCHITECT</div>
        </div>
      </div>` : ''}
    ${theme === 'end-slam' ? `
      <div style="display:flex;align-items:center;gap:22px;">
        <svg viewBox="0 0 88 88" width="${isV ? 92 : 120}" height="${isV ? 92 : 120}">
          <rect x="10" y="10" width="68" height="72" rx="10" fill="#111111"/>
          <rect x="4" y="4" width="68" height="72" rx="10" fill="#38BDF8" stroke="#111111" stroke-width="6"/>
          <circle cx="28" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/><circle cx="50" cy="30" r="8" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
          <circle cx="30" cy="30" r="3.6" fill="#111111"/><circle cx="52" cy="30" r="3.6" fill="#111111"/>
          <path d="M18 19 L34 24 M60 19 L44 24" stroke="#111111" stroke-width="5.5" stroke-linecap="round"/>
          <rect x="24" y="47" width="30" height="12" rx="4" fill="#FFFFFF" stroke="#111111" stroke-width="4"/>
        </svg>
        <div class="logo">KALESH</div>
      </div>` : ''}
    ${theme === 'villain-cta' && subtitle ? `
      <div class="comment-bait">
        <div class="cm-user">${escapeHtml(subtitle)}</div>
        <div class="cm-body">${linesHtml}</div>
      </div>` : `<div class="${isDark ? 'thriller-txt' : 'card'}">${linesHtml}</div>`}
    ${theme !== 'villain-cta' && subtitle ? `<div class="card" style="background:#111111;color:#FFD60A;font-size:${isV ? '26px' : '32px'};">${escapeHtml(subtitle)}</div>` : ''}
    ${ctaTop || ctaBottom ? `<div class="cta">${ctaTop ? `<div class="cta-t">${escapeHtml(ctaTop)}</div>` : ''}${ctaBottom ? `<div>${escapeHtml(ctaBottom)}</div>` : ''}</div>` : ''}
    ${postCredits ? `<div class="post">${escapeHtml(postCredits)}</div>` : ''}
  </div></body></html>`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

/** Render 9:16 vertical framing stage background (safe margins strictly between y=240 and y=1520, right 150px clear). */
async function renderVerticalStageBgPng(browser, baseUrl, { darkMatte = false, boxX = GAME_BOX_X, boxY = GAME_BOX_Y, boxW = GAME_BOX_W, boxH = GAME_BOX_H, ctaText = 'PLAY FREE IN BIO · KALESH-THEGAME.PAGES.DEV', outPath }) {
  const page = await getOverlayPage(browser, baseUrl, REEL_W, REEL_H);
  const bgCss = darkMatte
    ? 'background: #09090B;'
    : `background-color: #F2EEE4;
       background-image: linear-gradient(to right, rgba(17,17,17,0.06) 1px, transparent 1px),
                         linear-gradient(to bottom, rgba(17,17,17,0.06) 1px, transparent 1px);
       background-size: 36px 36px;`;

  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
    @font-face { font-family: 'JetBrains Mono'; font-weight: 800; src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2'); }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: ${REEL_W}px; height: ${REEL_H}px; overflow: hidden; ${bgCss} position: relative; }
    .sh { position: absolute; left: ${boxX + 12}px; top: ${boxY + 12}px; width: ${boxW}px; height: ${boxH}px; background: #111111; display: ${darkMatte ? 'none' : 'block'}; }
    .well { position: absolute; left: ${boxX}px; top: ${boxY}px; width: ${boxW}px; height: ${boxH}px; background: ${darkMatte ? '#09090B' : '#F7F5EE'}; }
    .cta-wrap { position: absolute; left: 52px; top: 1418px; width: 860px; height: 96px; display: flex; align-items: center; justify-content: center; }
    .cta { background: #111111; color: #FFD60A; border: 4px solid #111111; box-shadow: 6px 6px 0 #F04438; border-radius: 10px; padding: 13px 22px; font-family: 'JetBrains Mono', monospace; font-size: 20px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; white-space: nowrap; }
  </style></head><body>
    <div class="sh"></div><div class="well"></div>
    ${ctaText ? `<div class="cta-wrap"><div class="cta">${escapeHtml(ctaText)}</div></div>` : ''}
  </body></html>`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath });
}

/** Transparent overlay PNG for kinetic words, Narrator/Architect dialogue bubbles, BP/Future counters, and split-screen divider. */
async function renderTransparentOverlayPng(
  browser,
  baseUrl,
  {
    width,
    height,
    outPath,
    showBezel = false,
    boxX = GAME_BOX_X,
    boxY = GAME_BOX_Y,
    boxW = GAME_BOX_W,
    boxH = GAME_BOX_H,
    letterbox16x9 = false,
    badgeText = '',
    badgeBg = '#FFD60A',
    badgeColor = '#111111',
    topBubble = null, // { speaker: 'PLAYER' | 'THE ARCHITECT' | 'NARRATOR', text, bg?, color? }
    bottomBubble = null, // { speaker, text, bg?, color? }
    kineticWord = '',
    splitDivider = false,
    ecgPercent = 0, // 0..100 for Episode 5 BP strip
  }
) {
  const page = await getOverlayPage(browser, baseUrl, width, height);
  const isV = height > width;

  await page.setContent(`<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
    @font-face { font-family: 'Space Grotesk'; font-weight: 700; src: url('${baseUrl}/assets/fonts/space-grotesk-700.woff2') format('woff2'); }
    @font-face { font-family: 'JetBrains Mono'; font-weight: 800; src: url('${baseUrl}/assets/fonts/jetbrains-mono-800.woff2') format('woff2'); }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: transparent; font-family: 'Space Grotesk', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif; }
    .bezel { position: absolute; left: ${boxX}px; top: ${boxY}px; width: ${boxW}px; height: ${boxH}px; border: 6px solid #111111; display: ${isV && showBezel ? 'block' : 'none'}; }
    .lb-top, .lb-bot { position: absolute; left: 0; width: 100%; height: 132px; background: #050505; display: ${!isV && letterbox16x9 ? 'block' : 'none'}; }
    .lb-top { top: 0; } .lb-bot { bottom: 0; }
    .badge {
      position: absolute;
      ${isV ? `left: 52px; top: ${boxY - 64}px;` : `left: 48px; top: ${letterbox16x9 ? '152px' : '40px'};`}
      background: ${badgeBg}; color: ${badgeColor}; border: 4px solid #111111; box-shadow: 5px 5px 0 #111111;
      border-radius: 10px; padding: 8px 20px; font-family: 'JetBrains Mono', 'Segoe UI Emoji', monospace;
      font-size: ${isV ? '22px' : '29px'}; font-weight: 800; text-transform: uppercase;
    }
    .ecg-wrap {
      position: absolute; left: 370px; top: ${boxY - 58}px; width: 540px; height: 34px;
      background: #111111; border: 4px solid #111111; border-radius: 8px; overflow: hidden;
      display: ${isV && ecgPercent > 0 ? 'block' : 'none'};
    }
    .ecg-fill { height: 100%; width: ${ecgPercent}%; background: ${ecgPercent > 75 ? '#F04438' : ecgPercent > 45 ? '#F97316' : '#FFD60A'}; }
    .top-wrap { position: absolute; ${isV ? `left: 52px; top: 256px; width: 860px;` : `left: 56px; top: ${letterbox16x9 ? '152px' : '42px'}; max-width: 960px;`} display: flex; justify-content: flex-start; }
    .bot-wrap { position: absolute; ${isV ? `left: 52px; top: ${boxY + boxH + 34}px; width: 860px;` : `right: 56px; bottom: ${letterbox16x9 ? '152px' : '48px'}; max-width: 960px;`} display: flex; justify-content: ${isV ? 'flex-end' : 'flex-end'}; }
    .bub {
      border: 5px solid #111111; box-shadow: 7px 7px 0 #111111; border-radius: 14px;
      padding: ${isV ? '15px 24px' : '16px 28px'}; font-size: ${isV ? '31px' : '34px'}; font-weight: 700; line-height: 1.18;
    }
    .sp { font-family: 'JetBrains Mono', monospace; font-size: 16px; font-weight: 800; letter-spacing: 0.08em; opacity: 0.85; margin-bottom: 4px; text-transform: uppercase; }
    .kin-wrap { position: absolute; ${isV ? `left: 52px; top: ${boxY + boxH + 36}px; width: 860px;` : 'left: 0; bottom: 58px; width: 100%;'} display: flex; justify-content: center; }
    .kin-card { background: #F04438; color: #FFFFFF; border: 6px solid #111111; box-shadow: 9px 9px 0 #111111; border-radius: 12px; padding: 14px 30px; font-size: ${isV ? '44px' : '54px'}; font-weight: 700; transform: rotate(-2.5deg); text-transform: uppercase; }
    .split-frame {
      position: absolute; left: 40px; top: 380px; width: 1000px; height: 840px;
      border: 8px solid #111111; pointer-events: none; display: ${isV && splitDivider ? 'block' : 'none'};
    }
    .split-bar {
      position: absolute; left: 26px; top: 794px; width: 1028px; height: 14px;
      background: #111111; border-top: 3px solid #F04438; border-bottom: 3px solid #FFD60A;
      transform: rotate(-2.6deg); display: ${isV && splitDivider ? 'block' : 'none'};
    }
    .split-lbl-top { position: absolute; left: 56px; top: 396px; background: #38BDF8; color: #111111; border: 4px solid #111111; padding: 5px 14px; font-family: 'JetBrains Mono', monospace; font-size: 20px; font-weight: 800; border-radius: 6px; display: ${isV && splitDivider ? 'block' : 'none'}; }
    .split-lbl-bot { position: absolute; right: 160px; top: 1152px; background: #F04438; color: #FFFFFF; border: 4px solid #111111; padding: 5px 14px; font-family: 'JetBrains Mono', monospace; font-size: 20px; font-weight: 800; border-radius: 6px; display: ${isV && splitDivider ? 'block' : 'none'}; }
  </style></head><body>
    <div class="bezel"></div><div class="lb-top"></div><div class="lb-bot"></div>
    <div class="split-frame"></div><div class="split-bar"></div>
    <div class="split-lbl-top">HERO · GUDDU</div>
    <div class="split-lbl-bot">VILLAIN · THE ARCHITECT</div>
    ${badgeText ? `<div class="badge">${escapeHtml(badgeText)}</div>` : ''}
    <div class="ecg-wrap"><div class="ecg-fill"></div></div>
    ${topBubble ? `<div class="top-wrap"><div class="bub" style="background:${topBubble.bg || '#FFFFFF'};color:${topBubble.color || '#111111'};"><div class="sp">${escapeHtml(topBubble.speaker)}</div><div>${escapeHtml(topBubble.text)}</div></div></div>` : ''}
    ${bottomBubble ? `<div class="bot-wrap"><div class="bub" style="background:${bottomBubble.bg || '#F04438'};color:${bottomBubble.color || '#FFFFFF'};transform:rotate(-1.5deg);"><div class="sp">${escapeHtml(bottomBubble.speaker)}</div><div>${escapeHtml(bottomBubble.text)}</div></div></div>` : ''}
    ${kineticWord ? `<div class="kin-wrap"><div class="kin-card">${escapeHtml(kineticWord)}</div></div>` : ''}
  </body></html>`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts?.ready);
  await page.screenshot({ path: outPath, omitBackground: true });
}

// ─── Read-Only Telemetry Observer + Virtual Camera Master Take Capture ────
async function openTelemetryPage(browser, baseUrl) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  // Read-only telemetry tap injected cleanly via addInitScript (zero repo edits)
  await ctx.addInitScript(() => {
    window.__kcuTelemetry = [];
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/index.html?bot=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__bots && window.__engine?.levelManager), { timeout: 15000 });

  await page.evaluate(() => {
    const camCanvas = document.createElement('canvas');
    camCanvas.width = 1920;
    camCanvas.height = 1080;
    const camCtx = camCanvas.getContext('2d');

    const drawRadialSpeedLines = (g, w, h, cx, cy, tick) => {
      g.save();
      g.strokeStyle = tick % 2 === 0 ? '#111111' : '#F04438';
      g.lineWidth = 6;
      const numRays = 24;
      for (let i = 0; i < numRays; i++) {
        const ang = (i / numRays) * Math.PI * 2 + (tick % 3) * 0.05;
        const rInner = 190 + (i % 3) * 45;
        const rOuter = 1300;
        g.beginPath();
        g.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
        g.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
        g.stroke();
      }
      g.restore();
    };

    let smoothCamX = 480;
    let smoothCamY = 270;

    window.__kcu = {
      prepareLevel(slug) {
        const { input, ui, audio, levelManager, renderer, feverMetaTrolls } = window.__engine;
        window.__bots.onBusyChange?.(true);
        window.__kcuTelemetry = [];
        input?.clearAll?.();
        audio?.setMuted?.(true);
        ui?.hideTitleScreen?.();
        ui?.setDrawerOpen?.(false);
        ui?.hideClearBanner?.();
        levelManager.loadBySlug(slug);
        renderer?.resetCameraInstant?.();
        feverMetaTrolls?.reset?.();
        const p = levelManager.player;
        smoothCamX = p.x + p.w * 0.5;
        smoothCamY = p.y + p.h * 0.5;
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

      stepAndRenderCam(
        keys = [],
        capture = true,
        { zoom = 1.0, outW = 1920, outH = 1080, lockX = null, lockY = null, simFrame = 0, outFrame = 0 } = {}
      ) {
        const { input, renderer, levelManager, feverMetaTrolls } = window.__engine;
        input.setVirtualKeys(Array.isArray(keys) ? keys : keys ? [keys] : []);
        window.__bots.stepSimulation(1 / 60);

        renderer.roastBubble = null;
        renderer.skipPromptText = '';
        renderer.grayscaleFactor = 0;
        renderer.targetGrayscale = 0;
        feverMetaTrolls?.reset?.();

        const p = levelManager.player;
        const lvState = levelManager.level?.getLevelState?.() || null;
        const cx = p.x + p.w * 0.5;
        const cy = p.y + p.h * 0.5;
        const died = levelManager.state === 'HIT_STOP' || levelManager.state === 'RESPAWNING';

        const tele = {
          frame: simFrame,
          outFrame,
          tMs: Math.round((outFrame / 60) * 1000),
          playerX: Number(p.x.toFixed(2)),
          playerY: Number(p.y.toFixed(2)),
          vx: Number(p.vx.toFixed(2)),
          vy: Number(p.vy.toFixed(2)),
          died,
          levelId: levelManager.activeIndex,
          x_t: p.x / 32,
          y_t: (440 - (p.y + p.h)) / 32,
          cx,
          cy,
        };
        if (capture) window.__kcuTelemetry.push(tele);

        if (!capture) return { state: levelManager.state, grounded: p.grounded, lvState, ...tele };

        // Smooth camera tracking locked to telemetry player coordinates (or trap focus coordinate)
        const tgtX = lockX !== null ? lockX : cx;
        const tgtY = lockY !== null ? lockY : cy;
        smoothCamX += (tgtX - smoothCamX) * 0.2;
        smoothCamY += (tgtY - smoothCamY) * 0.2;

        levelManager.render();
        const gameCanvas = document.getElementById('game-canvas');
        if (camCanvas.width !== outW || camCanvas.height !== outH) {
          camCanvas.width = outW;
          camCanvas.height = outH;
        }
        camCtx.imageSmoothingEnabled = true;
        camCtx.imageSmoothingQuality = 'high';

        const srcW = gameCanvas.width;
        const srcH = gameCanvas.height;
        const cropW = srcW / zoom;
        const cropH = cropW * (outH / outW);
        const focusPx = (smoothCamX / 960) * srcW;
        const focusPy = (smoothCamY / 540) * srcH;
        const sx = Math.max(0, Math.min(srcW - cropW, focusPx - cropW * 0.5));
        const sy = Math.max(0, Math.min(srcH - cropH, focusPy - cropH * 0.54));

        camCtx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);
        return {
          state: levelManager.state,
          grounded: p.grounded,
          lvState,
          ...tele,
          b64: camCanvas.toDataURL('image/png').split(',')[1],
        };
      },

      renderImpactCam({
        outW = 1920,
        outH = 1080,
        zoom = 2.2,
        focusX = 480,
        focusY = 270,
        shakeX = 0,
        shakeY = 0,
        invertFlash = false,
        speedLinesTick = -1,
        confettiTick = -1,
      } = {}) {
        const gameCanvas = document.getElementById('game-canvas');
        if (camCanvas.width !== outW || camCanvas.height !== outH) {
          camCanvas.width = outW;
          camCanvas.height = outH;
        }
        camCtx.save();
        camCtx.fillStyle = '#F7F5EE';
        camCtx.fillRect(0, 0, outW, outH);

        const srcW = gameCanvas.width;
        const srcH = gameCanvas.height;
        const cropW = srcW / zoom;
        const cropH = cropW * (outH / outW);
        const focusPx = (focusX / 960) * srcW;
        const focusPy = (focusY / 540) * srcH;
        const sx = Math.max(0, Math.min(srcW - cropW, focusPx - cropW * 0.5 - shakeX * 1.4));
        const sy = Math.max(0, Math.min(srcH - cropH, focusPy - cropH * 0.54 - shakeY * 1.4));

        camCtx.imageSmoothingEnabled = true;
        camCtx.imageSmoothingQuality = 'high';
        camCtx.drawImage(gameCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);

        // High-contrast inverted comic impact flash (using composite difference — ZERO ctx.filter!)
        if (invertFlash) {
          camCtx.save();
          camCtx.globalCompositeOperation = 'difference';
          camCtx.fillStyle = '#FFFFFF';
          camCtx.fillRect(0, 0, outW, outH);
          camCtx.restore();
        }

        if (speedLinesTick >= 0) {
          drawRadialSpeedLines(camCtx, outW, outH, outW * 0.5, outH * 0.5, speedLinesTick);
        }

        if (confettiTick >= 0) {
          const colors = ['#F04438', '#10B981', '#FFD60A', '#38BDF8', '#111111'];
          for (let i = 0; i < 48; i++) {
            const seed = (i * 7919 + 104729) % 1000;
            const px = ((seed * 2.1 + (i % 2 === 0 ? 1 : -1) * confettiTick * 3.1) % outW + outW) % outW;
            const py = ((seed * 0.8 + confettiTick * (7 + (i % 4) * 2)) % (outH + 60)) - 30;
            camCtx.save();
            camCtx.translate(px, py);
            camCtx.rotate((confettiTick * 0.12 + i) * (i % 2 ? 1 : -1));
            camCtx.fillStyle = colors[i % colors.length];
            camCtx.strokeStyle = '#111111';
            camCtx.lineWidth = 3;
            camCtx.fillRect(-10, -5, 20, 10);
            camCtx.strokeRect(-10, -5, 20, 10);
            camCtx.restore();
          }
        }
        camCtx.restore();
        return camCanvas.toDataURL('image/png').split(',')[1];
      },
    };
  });

  return { ctx, page };
}

/**
 * Capture a virtual-camera take with exact Hero Tracking, Bullet-Time Slow-Mo (0.25x),
 * 6-frame Crash-Zoom (1.0 -> 2.4x), 2-frame inverted comic impact + radial speed-lines + 0.5s freeze!
 * Logs per-frame telemetry to `telemetryOutJson` (if provided).
 */
async function captureKcuTake(
  page,
  kind,
  outMp4,
  {
    outW = LAND_W,
    outH = LAND_H,
    heroZoom = 1.65,
    freezeTicks = 30, // 0.50s freeze slam
    postFreezeFrames = 60,
    minTotalFrames = 0,
    doFreeze = true,
    telemetryOutJson = null,
    collectPanelOutArr = null,
  } = {}
) {
  const enc = startPipeEncoder(outMp4, outW, outH);
  let simFrame = 0;
  let outFrame = 0;
  let bulletStartFrame = null;
  let silenceStartFrame = null;
  let trapTriggerFrame = null;
  let deathFrame = null;
  let winFrame = null;

  const stepCam = async (keys, capture = true, opts = {}) => {
    const res = await page.evaluate(
      ({ k, cap, o }) => window.__kcu.stepAndRenderCam(k, cap, o),
      { k: keys, cap: capture, o: { zoom: heroZoom, outW, outH, simFrame, outFrame, ...opts } }
    );
    simFrame++;
    if (capture) {
      if (collectPanelOutArr && collectPanelOutArr.length < 10 && outFrame % 6 === 0) {
        collectPanelOutArr.push(res.b64);
      }
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(res.b64, 'base64'));
      outFrame++;
    }
    return res;
  };

  /** Emit 1 sim tick duplicated 4x = exact 0.25x Bullet-Time slow-motion! */
  const stepBulletTime = async (keys, opts = {}) => {
    const res = await page.evaluate(
      ({ k, o }) => window.__kcu.stepAndRenderCam(k, true, o),
      { k: keys, o: { zoom: 1.85, outW, outH, simFrame, outFrame, ...opts } }
    );
    simFrame++;
    const buf = Buffer.from(res.b64, 'base64');
    for (let c = 0; c < 4; c++) {
      await writeStreamBuffer(enc.proc.stdin, buf);
      outFrame++;
    }
    return res;
  };

  const pauseCam = async (ticks, opts = {}) => {
    for (let i = 0; i < ticks; i++) await stepCam([], true, opts);
  };

  const emitDeathImpact = async (snap, crashFocus = null) => {
    deathFrame = outFrame;
    if (!doFreeze) return;
    const fx = crashFocus ? crashFocus.x : snap.cx;
    const fy = crashFocus ? crashFocus.y : snap.cy;

    // 6-frame Crash-Zoom (1.5 -> 2.35x) + 2-frame inverted comic impact flash + radial speed lines + shake + 0.5s freeze
    for (let f = 0; f < freezeTicks; f++) {
      const z = f < 6 ? 1.5 + (f / 5) * 0.85 : 2.35;
      const [sx, sy] = f < SHAKE_OFFSETS.length ? SHAKE_OFFSETS[f] : [0, 0];
      const invertFlash = f === 0 || f === 1;
      const speedLinesTick = f < 10 ? f : -1;
      const b64 = await page.evaluate(
        ({ w, h, zVal, fxVal, fyVal, shx, shy, inv, sl }) =>
          window.__kcu.renderImpactCam({
            outW: w, outH: h, zoom: zVal, focusX: fxVal, focusY: fyVal,
            shakeX: shx, shakeY: shy, invertFlash: inv, speedLinesTick: sl,
          }),
        { w: outW, h: outH, zVal: z, fxVal: fx, fyVal: fy, shx: sx, shy: sy, inv: invertFlash, sl: speedLinesTick }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      outFrame++;
    }

    const postCount = minTotalFrames ? Math.max(postFreezeFrames, minTotalFrames - outFrame) : postFreezeFrames;
    for (let f = 0; f < postCount; f++) {
      const b64 = await page.evaluate(
        ({ w, h, fxVal, fyVal, allowTick }) => {
          const lm = window.__engine.levelManager;
          if (allowTick && (lm.state === 'HIT_STOP' || (lm.state === 'RESPAWNING' && lm.respawnTimer > 0.14))) {
            window.__kcu.stepAndRenderCam([], false, { zoom: 2.0, outW: w, outH: h });
          }
          lm.render();
          return window.__kcu.renderImpactCam({ outW: w, outH: h, zoom: 1.95, focusX: fxVal, focusY: fyVal });
        },
        { w: outW, h: outH, fxVal: fx, fyVal: fy, allowTick: f < 7 }
      );
      await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
      outFrame++;
    }
  };

  try {
    if (kind === 'sandbox_calm_hero_track') {
      await page.evaluate(() => window.__kcu.prepareLevel('sandbox'));
      for (let i = 0; i < 24; i++) await stepCam(['right'], false);
      for (let i = 0; i < 14; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 10; i++) await stepCam(['right'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepCam([], false);
        if (s.grounded && s.cx >= 265) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.cx >= 365) break;
      }
      for (let i = 0; i < 300; i++) {
        const px = await page.evaluate(() => window.__engine.levelManager.level.platforms[3].x);
        if (px <= 460) break;
        await stepCam([], false);
      }
      // Capture dramatic 1.85x Hero Tracking riding moving platform & jumping cleanly onto Exit ledge!
      for (let i = 0; i < 20; i++) await stepCam(['right', 'jump'], true, { zoom: 1.75 });
      for (let i = 0; i < 14; i++) await stepCam(['right'], true, { zoom: 1.75 });
      for (let i = 0; i < 110; i++) {
        const s = await stepCam([], true, { zoom: 1.8 });
        if (s.grounded && s.cx >= 510) break;
      }
      for (let i = 0; i < 100; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.85 });
        if (s.cx >= 795) break;
      }
      const holdRest = Math.max(20, (minTotalFrames || 200) - outFrame);
      await pauseCam(holdRest, { zoom: 1.9 });
    } else if (kind === 'shy_door_bullet_time_betrayal') {
      // Mid-air 0.25x Avengers bullet-time leap toward exit -> 0.3s dead silence -> door bolts -> crash zoom death!
      await page.evaluate(() => window.__kcu.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.x_t >= 13.0) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.75 });
        if (s.x_t >= 18.0) break;
      }
      // Bullet-time 0.25x mid-air leap!
      bulletStartFrame = outFrame;
      for (let i = 0; i < 10; i++) await stepBulletTime(['right', 'jump']);
      for (let i = 0; i < 8; i++) await stepBulletTime(['right']);
      // Snap back to 1.0x -> 0.3s silence pause -> door runs away & spikes obliterate Guddu!
      for (let i = 0; i < 60; i++) {
        const s = await stepCam([], true, { zoom: 1.8 });
        if (s.grounded) break;
      }
      silenceStartFrame = outFrame;
      await pauseCam(18, { zoom: 1.9 });
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepCam(['right'], true, { zoom: 2.0 });
        if (trapTriggerFrame === null && s.lvState?.doorRan) trapTriggerFrame = outFrame;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('shy_door_bullet_time_betrayal did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'bullet_time_floor_loop') {
      // Episode 4: Opens Frame-1 mid-jump in 0.25x bullet-time over Gap 1 -> floor slides out -> crash-zoom spike impact!
      await page.evaluate(() => window.__kcu.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 7.2) break;
      }
      for (let i = 0; i < 4; i++) await stepCam(['right', 'jump'], false);
      bulletStartFrame = outFrame;
      for (let i = 0; i < 16; i++) {
        const s = await stepBulletTime([]);
        if (s.state !== 'PLAYING') break;
      }
      trapTriggerFrame = outFrame;
      let dieSnap = null;
      for (let i = 0; i < 100; i++) {
        const s = await stepCam([], true, { zoom: 2.0 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('bullet_time_floor_loop did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'shy_door_fail_tracked' || kind === 'shy_door_villain_focus') {
      await page.evaluate(() => window.__kcu.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepCam(['right'], true, kind === 'shy_door_villain_focus' ? { zoom: 1.85, lockX: 735, lockY: 400 } : { zoom: 1.7 });
        if (s.grounded && s.x_t >= 13.0) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepCam(['right'], true, kind === 'shy_door_villain_focus' ? { zoom: 2.0, lockX: 760, lockY: 400 } : { zoom: 1.8 });
        if (trapTriggerFrame === null && s.lvState?.doorRan) trapTriggerFrame = outFrame;
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error(`${kind} did not die`);
      await emitDeathImpact(dieSnap, kind === 'shy_door_villain_focus' ? { x: 750, y: 400 } : null);
    } else if (kind === 'vip_cardboard_tracked' || kind === 'vip_cardboard_villain_focus') {
      await page.evaluate(() => window.__kcu.prepareLevel('chai_break'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 5.1) break;
      }
      for (let i = 0; i < 160; i++) {
        const s = await stepCam([], false);
        if (s.lvState?.kettlePhase === 'done') break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 240; i++) {
        const capNow = i >= 120;
        const s = await stepCam([], capNow, kind === 'vip_cardboard_villain_focus' ? { zoom: 1.85, lockX: 720, lockY: 390 } : { zoom: 1.7 });
        if (s.lvState?.ferryPhase === 'docked_right') break;
      }
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepCam(['right'], true, kind === 'vip_cardboard_villain_focus' ? { zoom: 1.95, lockX: 735, lockY: 395 } : { zoom: 1.8 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error(`${kind} did not die`);
      await emitDeathImpact(dieSnap, kind === 'vip_cardboard_villain_focus' ? { x: 735, y: 395 } : null);
    } else if (kind === 'low_battery_tracked' || kind === 'low_battery_villain_focus') {
      await page.evaluate(() => window.__kcu.prepareLevel('rang_badalta_duniya'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 8.3) break;
      }
      for (let i = 0; i < 10; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 14.7) break;
      }
      for (let i = 0; i < 10; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.x_t >= 16.5 && s.lvState?.magentaZoneActive) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['left'], false);
        if (s.x_t >= 20.1) break;
      }
      for (let i = 0; i < 10; i++) await stepCam(['left', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['left'], false);
        if (s.x_t >= 22.85) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam([], true, kind === 'low_battery_villain_focus' ? { zoom: 1.5, lockX: 480, lockY: 260 } : { zoom: 1.55 });
        if (s.grounded && s.x_t >= 23.4 && s.y_t <= 0.6) break;
      }
      let batCued = false;
      let dieSnap = null;
      for (let i = 0; i < 150; i++) {
        const s = await stepCam(batCued ? [] : ['right'], true, kind === 'low_battery_villain_focus' ? { zoom: 1.55, lockX: 480, lockY: 250 } : { zoom: 1.6 });
        if (!batCued && s.lvState?.batteryAmbushActive) {
          batCued = true;
          trapTriggerFrame = outFrame;
        }
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap || !batCued) throw new Error(`${kind} invalid: bat=${batCued}`);
      await emitDeathImpact(dieSnap, kind === 'low_battery_villain_focus' ? { x: 480, y: 240 } : null);
    } else if (kind === 'floor_slide_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.7 });
        if (s.x_t >= 7.2) break;
      }
      for (let i = 0; i < 4; i++) await stepCam(['right', 'jump'], true, { zoom: 1.8 });
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepCam([], true, { zoom: 1.85 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('floor_slide_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'chai_panic_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('chai_break'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 5.1) break;
      }
      for (let i = 0; i < 160; i++) {
        const s = await stepCam([], false);
        if (s.lvState?.kettlePhase === 'done') break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 11.4) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam([], true, { zoom: 1.7 });
        if (s.lvState?.ferryPhase === 'break') break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.8 });
        if (s.x_t >= 15.4) break;
      }
      await pauseCam(6, { zoom: 1.8 });
      for (let i = 0; i < 5; i++) await stepCam(['right', 'jump'], true, { zoom: 1.85 });
      let dieSnap = null;
      for (let i = 0; i < 90; i++) {
        const s = await stepCam([], true, { zoom: 1.9 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('chai_panic_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'emi_bounce_tracked') {
      await page.evaluate(() => window.__kcu.prepareLevel('jump_ka_emi'));
      for (let j = 0; j < 7; j++) {
        const cap = j >= 5;
        for (let f = 0; f < 4; f++) await stepCam(['jump'], cap, { zoom: 1.65 });
        for (let f = 0; f < 90; f++) {
          const s = await stepCam([], cap, { zoom: 1.65 });
          if (s.grounded || s.state !== 'PLAYING') break;
        }
      }
      for (let f = 0; f < 3; f++) await stepCam(['jump'], true, { zoom: 1.75 });
      await pauseCam(4, { zoom: 1.8 });
      let dieSnap = null;
      for (let f = 0; f < 45; f++) {
        const s = await stepCam(f < 3 ? ['jump'] : [], true, { zoom: 1.85 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('emi_bounce_tracked did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'mummy_decline_tracked') {
      await page.evaluate(() => window.__kcu.prepareLevel('signal_gaya'));
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 4.75) break;
      }
      for (let i = 0; i < 11; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.5 });
        if (s.lvState?.declineBtn && s.grounded && s.y_t <= 0.6 && s.x_t >= 11.2) break;
      }
      await pauseCam(8, { zoom: 1.5 });
      const btn = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().declineBtn);
      await page.evaluate(({ x, y }) => window.__kcu.clickLogical(x, y), { x: btn.x + btn.w * 0.5, y: btn.y + btn.h * 0.5 });
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepCam([], true, { zoom: 1.65 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('mummy_decline_tracked did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'pause_saw_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('pause'));
      let dieSnap = null;
      for (let i = 0; i < 200; i++) {
        const s = await stepCam(['right'], i >= 50, { zoom: 1.75 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('pause_saw_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'say_cheese_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('say_cheese'));
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], i >= 22, { zoom: 1.65 });
        if (s.x_t >= 9.1) break;
      }
      for (let i = 0; i < 24; i++) await stepCam(['right', 'jump'], true, { zoom: 1.75 });
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.85 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('say_cheese_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'coin_crush_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('budget_khatam'));
      let curX = 0;
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], i >= 20, { zoom: 1.65 });
        curX = s.x_t;
        if (curX >= 6.8) break;
      }
      await pauseCam(8, { zoom: 1.75 });
      curX = await page.evaluate(() => window.__engine.levelManager.player.x / 32);
      if (curX < 7.25) {
        for (let i = 0; i < 30; i++) {
          const s = await stepCam(['right'], true, { zoom: 1.75 });
          if (s.x_t >= 7.35) break;
        }
      }
      for (let i = 0; i < 14; i++) await stepCam(['jump'], true, { zoom: 1.8 });
      let dieSnap = null;
      for (let i = 0; i < 120; i++) {
        const s = await stepCam([], true, { zoom: 1.85 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('coin_crush_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'spike_lie_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('aawaz_aa_gayi'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 4.9) break;
      }
      for (let i = 0; i < 6; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.65 });
        if (s.grounded && s.x_t >= 8.2) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.75 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('spike_lie_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'hunter_door_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('darwaza_bhadak_gaya'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 10; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 100; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.y_t >= 1.5 && s.x_t >= 10.6) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 13.0) break;
      }
      for (let i = 0; i < 14; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 110; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.y_t >= 3.1) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 22.8) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam([], false);
        if (s.grounded && s.y_t >= 2.0) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['left'], false);
        if (!s.grounded || s.y_t < 1.2) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam([], false);
        if (s.grounded && s.y_t < 0.8) break;
      }
      let dieSnap = null;
      for (let i = 0; i < 140; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.7 });
        if (s.state !== 'PLAYING') {
          dieSnap = s;
          break;
        }
      }
      if (!dieSnap) throw new Error('hunter_door_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'volume_overload_fast') {
      await page.evaluate(() => window.__kcu.prepareLevel('breaking_kalesh'));
      for (let i = 0; i < 8; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 60; i++) {
        const s = await stepCam([], false);
        if (s.grounded && s.x_t >= 3.1) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 4.9) break;
      }
      for (let i = 0; i < 8; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.x_t >= 6.8) break;
      }
      for (let i = 0; i < 90; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 7.95) break;
      }
      for (let i = 0; i < 8; i++) await stepCam(['right', 'jump'], false);
      for (let i = 0; i < 90; i++) {
        const s = await stepCam([], false);
        if (s.grounded && s.x_t >= 9.9) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepCam(['right'], false);
        if (s.grounded && s.x_t >= 11.8) break;
      }
      for (let i = 0; i < 60; i++) {
        const s = await stepCam(['right'], false);
        if (s.lvState?.crushers?.[0]?.phase === 'SHAKE') break;
      }
      for (let i = 0; i < 45; i++) {
        const s = await stepCam(['left'], false);
        if (s.x_t <= 11.9) break;
      }
      for (let i = 0; i < 120; i++) {
        const c0 = (await stepCam([], false)).lvState?.crushers?.[0];
        if (c0?.phase === 'RISE' && c0.bottomT >= 1.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.lvState?.crushers?.[1]?.phase === 'SHAKE') break;
      }
      for (let i = 0; i < 45; i++) {
        const cur = await page.evaluate(() => window.__engine.levelManager.player.x / 32);
        if (cur <= 15.38) break;
        await stepCam(['left'], false);
      }
      for (let i = 0; i < 120; i++) {
        const c1 = (await stepCam([], false)).lvState?.crushers?.[1];
        if (c1?.phase === 'RISE' && c1.bottomT >= 1.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], false);
        if (s.x_t >= 18.3) break;
      }
      const vb = await page.evaluate(() => window.__engine.levelManager.level.getLevelState().volBtn);
      let dieSnap = null;
      for (let hit = 1; hit <= 5; hit++) {
        for (let w = 0; w < 30; w++) {
          const s = await stepCam([], true, { zoom: 1.75 });
          if (!s.lvState?.volDebounceActive) break;
        }
        await page.evaluate(({ x, y }) => window.__kcu.clickLogical(x, y), { x: vb.x + vb.w * 0.5, y: vb.y + vb.h * 0.5 });
        for (let t = 0; t < 15; t++) {
          const s = await stepCam([], true, { zoom: 1.85 });
          if (s.state !== 'PLAYING') {
            dieSnap = s;
            break;
          }
        }
        if (dieSnap) break;
      }
      if (!dieSnap) throw new Error('volume_overload_fast did not die');
      await emitDeathImpact(dieSnap);
    } else if (kind === 'free_trial_win_hero_track') {
      await page.evaluate(() => window.__kcu.prepareLevel('free_trial'));
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.7 });
        if (s.x_t >= 8.35) break;
      }
      for (let i = 0; i < 18; i++) await stepCam(['right', 'jump'], true, { zoom: 1.75 });
      for (let i = 0; i < 100; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.75 });
        if (s.grounded && s.x_t >= 12.6) break;
      }
      for (let i = 0; i < 120; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.8 });
        if (s.x_t >= 20.6) break;
      }
      for (let i = 0; i < 6; i++) await stepCam(['right', 'jump'], true, { zoom: 1.85 });
      let wonSnap = null;
      for (let i = 0; i < 160; i++) {
        const s = await stepCam(['right'], true, { zoom: 1.8 });
        if (s.state !== 'PLAYING') {
          wonSnap = s;
          break;
        }
      }
      if (!wonSnap) throw new Error('free_trial_win_hero_track did not clear');
      winFrame = outFrame;
      const winPost = minTotalFrames ? Math.max(postFreezeFrames, minTotalFrames - outFrame) : postFreezeFrames;
      for (let f = 0; f < winPost; f++) {
        const b64 = await page.evaluate(
          ({ w, h, cTick }) => window.__kcu.renderImpactCam({ outW: w, outH: h, zoom: 1.65, focusX: 830, focusY: 400, confettiTick: cTick }),
          { w: outW, h: outH, cTick: f }
        );
        await writeStreamBuffer(enc.proc.stdin, Buffer.from(b64, 'base64'));
        outFrame++;
      }
    } else {
      throw new Error(`Unknown capture kind: ${kind}`);
    }

    if (telemetryOutJson) {
      const tel = await page.evaluate(() => window.__kcuTelemetry || []);
      fs.writeFileSync(telemetryOutJson, JSON.stringify({ kind, outFrames: outFrame, deathFrame, winFrame, samples: tel }, null, 2));
    }

    enc.proc.stdin.end();
    await enc.donePromise;
    return {
      totalFrames: outFrame,
      durationSec: Number((outFrame / 60).toFixed(4)),
      bulletStartFrame,
      silenceStartFrame,
      trapTriggerFrame,
      deathFrame,
      winFrame,
    };
  } finally {
    try { enc.proc.stdin.end(); } catch {}
    await Promise.allSettled([enc.donePromise]);
  }
}

/** Dual-format segment compositor (`9:16` scaled camera window inside safe vertical stage; `16:9` full-bleed). */
async function compositeKcuDual({
  browser,
  baseUrl,
  tmpDir,
  prefix,
  seg,
  masterMp4,
  out9x16,
  out16x9 = null,
  darkMatte = false,
  letterbox16x9 = false,
  overlays = [], // [{ startSec, endSec, badgeText, badgeBg, badgeColor, topBubble, bottomBubble, kineticWord, ecgPercent }]
}) {
  const dur = seg.durationSec.toFixed(3);

  // 9:16
  {
    const bg9 = path.join(tmpDir, `${prefix}_bg9.png`);
    await renderVerticalStageBgPng(browser, baseUrl, { darkMatte, outPath: bg9 });
    const baseOv9 = path.join(tmpDir, `${prefix}_bov9.png`);
    await renderTransparentOverlayPng(browser, baseUrl, { width: REEL_W, height: REEL_H, showBezel: true, outPath: baseOv9 });

    const inputs = ['-y', '-loop', '1', '-t', dur, '-i', bg9, '-i', masterMp4, '-loop', '1', '-t', dur, '-i', baseOv9];
    const filters = [
      `[1:v]scale=${GAME_BOX_W}:${GAME_BOX_H}:flags=lanczos[g9]`,
      `[0:v][g9]overlay=${GAME_BOX_X}:${GAME_BOX_Y}:shortest=1[v1]`,
      `[v1][2:v]overlay=0:0[vb]`,
    ];
    let cur = '[vb]';
    let idx = 3;
    for (let i = 0; i < overlays.length; i++) {
      const ov = overlays[i];
      if (ov.endSec <= ov.startSec + 0.04) continue;
      const ovPng = path.join(tmpDir, `${prefix}_ov9_${i}.png`);
      await renderTransparentOverlayPng(browser, baseUrl, { width: REEL_W, height: REEL_H, outPath: ovPng, ...ov });
      inputs.push('-loop', '1', '-t', dur, '-i', ovPng);
      const nxt = `[v9_${i}]`;
      filters.push(`${cur}[${idx}:v]overlay=0:0:enable='between(t,${ov.startSec.toFixed(4)},${ov.endSec.toFixed(4)})'${nxt}`);
      cur = nxt;
      idx++;
    }
    filters.push(`${cur}copy[vout]`);
    await runProcess('ffmpeg', [
      ...inputs, '-filter_complex', filters.join(';'),
      '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', out9x16,
    ]);
  }

  // Optional 16:9
  if (out16x9) {
    const baseOv16 = path.join(tmpDir, `${prefix}_bov16.png`);
    await renderTransparentOverlayPng(browser, baseUrl, { width: LAND_W, height: LAND_H, letterbox16x9, outPath: baseOv16 });
    const inputs = ['-y', '-i', masterMp4, '-loop', '1', '-t', dur, '-i', baseOv16];
    const filters = [`[0:v][1:v]overlay=0:0:shortest=1[vb]`];
    let cur = '[vb]';
    let idx = 2;
    for (let i = 0; i < overlays.length; i++) {
      const ov = overlays[i];
      if (ov.endSec <= ov.startSec + 0.04) continue;
      const ovPng = path.join(tmpDir, `${prefix}_ov16_${i}.png`);
      await renderTransparentOverlayPng(browser, baseUrl, { width: LAND_W, height: LAND_H, letterbox16x9, outPath: ovPng, ...ov });
      inputs.push('-loop', '1', '-t', dur, '-i', ovPng);
      const nxt = `[v16_${i}]`;
      filters.push(`${cur}[${idx}:v]overlay=0:0:enable='between(t,${ov.startSec.toFixed(4)},${ov.endSec.toFixed(4)})'${nxt}`);
      cur = nxt;
      idx++;
    }
    filters.push(`${cur}copy[vout]`);
    await runProcess('ffmpeg', [
      ...inputs, '-filter_complex', filters.join(';'),
      '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', out16x9,
    ]);
  }
}

async function renderCardDual(browser, baseUrl, tmpDir, prefix, durationSec, cardCfg, out9x16, out16x9 = null) {
  const png9 = path.join(tmpDir, `${prefix}_c9.png`);
  await renderKcuCardPng(browser, baseUrl, { ...cardCfg, width: REEL_W, height: REEL_H, outPath: png9 });
  await encodeStillMp4(png9, durationSec, out9x16);
  if (out16x9) {
    const png16 = path.join(tmpDir, `${prefix}_c16.png`);
    await renderKcuCardPng(browser, baseUrl, { ...cardCfg, width: LAND_W, height: LAND_H, outPath: png16 });
    await encodeStillMp4(png16, durationSec, out16x9);
  }
}

function addVoCue(cues, voMeta, key, delaySec, gain = 1.25) {
  const info = voMeta[key];
  if (info?.available) {
    cues.push({ path: voFile(key), delaySec, maxDurSec: info.durationSec + 0.1, gain });
  }
}

// ─── EPISODE 1: "THE INFINITY TRAP" (9:16 + 16:9 · 30-34s) ──────────────────
async function buildEpisode01(browser, baseUrl, tmpDir, voMeta, panelCache) {
  const f9 = '01_kcu_infinity_trap_9x16.mp4';
  const f16 = '01_kcu_infinity_trap_16x9.mp4';
  const out9 = path.join(OUT_DIR, f9);
  const out16 = path.join(OUT_DIR, f16);

  const { ctx, page } = await openTelemetryPage(browser, baseUrl);
  const segs9 = [], segs16 = [], cues = [];
  let cursor = 0;

  try {
    // Capture calm LVL 01 first while harvesting real comic-flip panels for the Marvel Intro!
    const rawCalm = path.join(tmpDir, 'ep1_calm.mp4');
    const segCalm = await captureKcuTake(page, 'sandbox_calm_hero_track', rawCalm, {
      minTotalFrames: 240,
      doFreeze: false,
      telemetryOutJson: path.join(tmpDir, 'ep1_calm_telemetry.json'),
      collectPanelOutArr: panelCache,
    });

    // Harvest a few more crisp colored panels from LVL 02, 23, 24 so Marvel Flip spans all eras!
    for (const [slug, k] of [['free_trial', 'floor_slide_fast'], ['rang_badalta_duniya', 'low_battery_tracked']]) {
      const dummy = path.join(tmpDir, `panel_src_${slug}.mp4`);
      await captureKcuTake(page, k, dummy, { freezeTicks: 8, postFreezeFrames: 2, collectPanelOutArr: panelCache });
      try { fs.rmSync(dummy, { force: true }); } catch {}
    }

    // 1. 0..1.6s Marvel Paper-Ink Comic Flip Intro
    const intro9 = path.join(tmpDir, 'ep1_intro9.mp4');
    const intro16 = path.join(tmpDir, 'ep1_intro16.mp4');
    await buildMarvelComicFlipIntroMp4(browser, baseUrl, panelCache, intro9, REEL_W, REEL_H);
    await buildMarvelComicFlipIntroMp4(browser, baseUrl, panelCache, intro16, LAND_W, LAND_H);
    cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: 0, maxDurSec: 0.42, gain: 0.85 });
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: 0.7, maxDurSec: 2.3, gain: 1.05 });
    cursor += 1.6;
    segs9.push(intro9);
    segs16.push(intro16);

    // 2. 1.6..7.8s Dark letterboxed hero tracking shot on LVL 01 + Deep Narrator VO
    const c1_9 = path.join(tmpDir, 'ep1_c1_9.mp4');
    const c1_16 = path.join(tmpDir, 'ep1_c1_16.mp4');
    await renderCardDual(browser, baseUrl, tmpDir, 'ep1_c1', 1.8, { theme: 'thriller', lines: [['26 LEVELS. ', { text: 'ONE TINY HERO.', red: true }]] }, c1_9, c1_16);
    cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor, maxDurSec: 1.35, gain: 0.95 });
    addVoCue(cues, voMeta, 'ep1_vo1', cursor + 0.1, 1.3);
    cursor += 1.8;
    segs9.push(c1_9);
    segs16.push(c1_16);

    const calm9 = path.join(tmpDir, 'ep1_calm9.mp4');
    const calm16 = path.join(tmpDir, 'ep1_calm16.mp4');
    await compositeKcuDual({
      browser, baseUrl, tmpDir, prefix: 'ep1_calm', seg: segCalm, masterMp4: rawCalm, out9x16: calm9, out16x9: calm16,
      darkMatte: true, letterbox16x9: true,
      overlays: [
        { startSec: 0.15, endSec: segCalm.durationSec - 0.1, topBubble: { speaker: 'NARRATOR', text: 'One simple goal — reach the door.', bg: '#18181B', color: '#F8FAFC' } },
      ],
    });
    cursor += segCalm.durationSec;
    segs9.push(calm9);
    segs16.push(calm16);

    // 3. ~6.4s Bullet-Time 0.25x mid-air leap -> dead silence -> record scratch -> crash-zoom door sprints away & spikes!
    const rawShy = path.join(tmpDir, 'ep1_shy.mp4');
    const segShy = await captureKcuTake(page, 'shy_door_bullet_time_betrayal', rawShy, {
      freezeTicks: 30,
      postFreezeFrames: 80,
      minTotalFrames: 360,
      telemetryOutJson: path.join(tmpDir, 'ep1_shy_telemetry.json'),
    });
    const btSec = (segShy.bulletStartFrame ?? 30) / 60;
    const silSec = (segShy.silenceStartFrame ?? 120) / 60;
    const trSec = (segShy.trapTriggerFrame ?? 150) / 60;
    const dShy = (segShy.deathFrame ?? 180) / 60;

    cues.push({ path: cinemaWav('bullet_time_bass'), delaySec: cursor + btSec, maxDurSec: Math.max(0.5, silSec - btSec), gain: 0.96 });
    addVoCue(cues, voMeta, 'ep1_vo2', cursor + btSec + 0.1, 1.32);
    // 0.3s dead silence -> record_scratch right at door sprint -> bonk + emotional_damage + ep1_vo3!
    cues.push({ path: cinemaWav('record_scratch'), delaySec: cursor + trSec, maxDurSec: 0.42, gain: 1.0 });
    cues.push({ path: sharedSfx('cartoon_tiptoe'), delaySec: cursor + trSec + 0.05, maxDurSec: 0.75, gain: 0.78 });
    cues.push({ path: sharedSfx('bonk'), delaySec: cursor + dShy, maxDurSec: 0.38, gain: 1.0 });
    cues.push({ path: memeSfx('emotional_damage'), delaySec: cursor + dShy + 0.05, maxDurSec: 1.9, gain: 0.95 });
    addVoCue(cues, voMeta, 'ep1_vo3', cursor + dShy + 0.65, 1.32);

    const shy9 = path.join(tmpDir, 'ep1_shy9.mp4');
    const shy16 = path.join(tmpDir, 'ep1_shy16.mp4');
    await compositeKcuDual({
      browser, baseUrl, tmpDir, prefix: 'ep1_shy', seg: segShy, masterMp4: rawShy, out9x16: shy9, out16x9: shy16,
      overlays: [
        { startSec: btSec, endSec: Math.max(btSec + 0.2, trSec - 0.04), badgeText: '0.25x BULLET-TIME', topBubble: { speaker: 'NARRATOR', text: 'He thought he had won...', bg: '#18181B', color: '#F8FAFC' } },
        { startSec: dShy, endSec: segShy.durationSec, kineticWord: 'DOORS RUN?! 💀', bottomBubble: null },
      ],
    });
    cursor += segShy.durationSec;
    segs9.push(shy9);
    segs16.push(shy16);

    // 4. Avengers Action Montage (5 quick betrayals with huge kinetic red words)
    const montageSpecs = [
      { id: 'fl', kind: 'floor_slide_fast', word: 'FLOORS LIE.', meme: 'wrong', pre: 'challan_whistle' },
      { id: 'vip', kind: 'vip_cardboard_tracked', word: 'DOORS SCAM.', meme: 'faaah', pre: 'goofy_clown_horn' },
      { id: 'bat', kind: 'low_battery_tracked', word: 'SCREEN LIES.', meme: 'kanchana_jumpscare', pre: 'glitch_error_pop' },
      { id: 'chai', kind: 'chai_panic_fast', word: 'NO MERCY.', meme: 'dramatic_serial_sting', pre: 'paint_bucket_splash' },
      { id: 'emi', kind: 'emi_bounce_tracked', word: 'TRUST NOBODY.', meme: 'meri_jung_sad', pre: 'kyc_rejected_buzzer' },
    ];
    for (let i = 0; i < montageSpecs.length; i++) {
      const m = montageSpecs[i];
      const rawM = path.join(tmpDir, `ep1_m_${m.id}.mp4`);
      const segM = await captureKcuTake(page, m.kind, rawM, {
        freezeTicks: 18,
        postFreezeFrames: 18,
        minTotalFrames: 146,
        telemetryOutJson: path.join(tmpDir, `ep1_m_${m.id}_telemetry.json`),
      });
      const dM = (segM.deathFrame ?? 65) / 60;
      cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: cursor, maxDurSec: 0.42, gain: 0.85 });
      cues.push({ path: sharedSfx(m.pre), delaySec: cursor + Math.max(0.05, dM - 0.35), maxDurSec: 0.65, gain: 0.82 });
      cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor + dM, maxDurSec: 0.9, gain: 0.95 });
      cues.push({ path: memeSfx(m.meme), delaySec: cursor + dM + 0.04, maxDurSec: 1.05, gain: 0.94 });

      const m9 = path.join(tmpDir, `ep1_m_${m.id}_9.mp4`);
      const m16 = path.join(tmpDir, `ep1_m_${m.id}_16.mp4`);
      await compositeKcuDual({
        browser, baseUrl, tmpDir, prefix: `ep1_m_${m.id}`, seg: segM, masterMp4: rawM, out9x16: m9, out16x9: m16,
        overlays: [{ startSec: dM, endSec: segM.durationSec, kineticWord: m.word }],
      });
      cursor += segM.durationSec;
      segs9.push(m9);
      segs16.push(m16);
    }

    // 5. Giant Title Slam + Post-Credits Tease (6.2s)
    const end9 = path.join(tmpDir, 'ep1_end9.mp4');
    const end16 = path.join(tmpDir, 'ep1_end16.mp4');
    await renderCardDual(
      browser, baseUrl, tmpDir, 'ep1_end', 6.2,
      {
        theme: 'end-slam',
        lines: ['TRUST NOBODY.'],
        ctaTop: 'PLAY FREE IN BROWSER · NO DOWNLOAD',
        ctaBottom: 'LINK IN BIO — KALESH-THEGAME.PAGES.DEV',
        postCredits: 'GUDDU WILL RETURN... (IF HE SURVIVES LEVEL 2)',
      },
      end9, end16
    );
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: cursor, maxDurSec: 2.3, gain: 1.05 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.05, maxDurSec: 1.8, gain: 0.95 });
    addVoCue(cues, voMeta, 'ep1_vo4', cursor + 0.75, 1.3);
    cues.push({ path: sharedSfx('sarcastic_claps'), delaySec: cursor + 2.8, maxDurSec: 2.0, gain: 0.78 });
    cursor += 6.2;
    segs9.push(end9);
    segs16.push(end16);

    const concat = async (list, mOut, fOut) => {
      const cTxt = path.join(tmpDir, `concat_${path.basename(fOut)}.txt`);
      fs.writeFileSync(cTxt, list.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
      await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', cTxt, '-c', 'copy', mOut]);
      await muxMasterAudio(mOut, fOut, cursor, cues);
    };
    await concat(segs9, path.join(tmpDir, 'ep1_m9.mp4'), out9);
    await concat(segs16, path.join(tmpDir, 'ep1_m16.mp4'), out16);

    return [
      { id: 'ep1_9x16', filename: f9, expectedW: REEL_W, expectedH: REEL_H, minDur: 30, maxDur: 34 },
      { id: 'ep1_16x9', filename: f16, expectedW: LAND_W, expectedH: LAND_H, minDur: 30, maxDur: 34 },
    ];
  } finally {
    await ctx.close();
  }
}

// ─── EPISODE 2: "CIVIL WAR — GUDDU VS. THE ARCHITECT" (Split-Screen · 20-24s) ─
async function buildEpisode02(browser, baseUrl, tmpDir, voMeta, panelCache) {
  const filename = '02_kcu_civil_war_player_vs_dev_9x16.mp4';
  const out9 = path.join(OUT_DIR, filename);
  const { ctx, page } = await openTelemetryPage(browser, baseUrl);
  const segs = [], cues = [];
  let cursor = 0;

  try {
    // 1. 1.5s Marvel Flip Intro + 1.6s Civil War Split Title Card (~3.1s)
    if (panelCache.length < 4) {
      const dummy = path.join(tmpDir, 'ep2_panel_seed.mp4');
      await captureKcuTake(page, 'shy_door_fail_tracked', dummy, { freezeTicks: 8, postFreezeFrames: 2, collectPanelOutArr: panelCache });
      try { fs.rmSync(dummy, { force: true }); } catch {}
    }
    const intro9 = path.join(tmpDir, 'ep2_intro.mp4');
    await buildMarvelComicFlipIntroMp4(browser, baseUrl, panelCache, intro9, REEL_W, REEL_H);
    cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: 0, maxDurSec: 0.42, gain: 0.85 });
    cursor += 1.6;
    segs.push(intro9);

    const vsCard = path.join(tmpDir, 'ep2_vs.mp4');
    await renderCardDual(browser, baseUrl, tmpDir, 'ep2_vs', 1.6, { theme: 'vs-civilwar', lines: [['CIVIL ', { text: 'KALESH', red: true }]], subtitle: 'HERO VS. ANONYMOUS ARCHITECT' }, vsCard);
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: cursor, maxDurSec: 2.0, gain: 1.02 });
    cursor += 1.6;
    segs.push(vsCard);

    // 2. Three Diagonal Split-Screen Marvel Comic Panels (Hero Top vs Villain Bottom!)
    const splitDefs = [
      {
        id: 'sp1',
        heroKind: 'shy_door_fail_tracked',
        vilKind: 'shy_door_villain_focus',
        voKey: 'ep2_vo1',
        archLine: 'Cute jump. Catch the door.',
        meme: 'aayein',
        sfx: 'goofy_clown_horn',
      },
      {
        id: 'sp2',
        heroKind: 'vip_cardboard_tracked',
        vilKind: 'vip_cardboard_villain_focus',
        voKey: 'ep2_vo2',
        archLine: 'VIP? You fell for cardboard?!',
        meme: 'faaah',
        sfx: 'sarcastic_claps',
      },
      {
        id: 'sp3',
        heroKind: 'low_battery_tracked',
        vilKind: 'low_battery_villain_focus',
        voKey: 'ep2_vo3',
        archLine: 'Even your screen works for me.',
        meme: 'gta_wasted',
        sfx: 'glitch_error_pop',
      },
    ];

    const splitBg = path.join(tmpDir, 'ep2_split_bg.png');
    await renderVerticalStageBgPng(browser, baseUrl, { darkMatte: false, boxX: 40, boxY: 380, boxW: 1000, boxH: 840, ctaText: 'HUMBLE THE DEV · KALESH-THEGAME.PAGES.DEV', outPath: splitBg });
    const splitFrameOv = path.join(tmpDir, 'ep2_split_frame.png');
    await renderTransparentOverlayPng(browser, baseUrl, { width: REEL_W, height: REEL_H, splitDivider: true, outPath: splitFrameOv });

    for (let i = 0; i < splitDefs.length; i++) {
      const sp = splitDefs[i];
      const topMp4 = path.join(tmpDir, `${sp.id}_top.mp4`);
      const botMp4 = path.join(tmpDir, `${sp.id}_bot.mp4`);
      const segTop = await captureKcuTake(page, sp.heroKind, topMp4, {
        outW: 1000, outH: 410, freezeTicks: 24, postFreezeFrames: 82, minTotalFrames: 260,
        telemetryOutJson: path.join(tmpDir, `${sp.id}_telemetry.json`),
      });
      const segBot = await captureKcuTake(page, sp.vilKind, botMp4, {
        outW: 1000, outH: 410, freezeTicks: 24, postFreezeFrames: 82, minTotalFrames: 260,
      });

      // Match exact duration of shorter panel (`minFrames`)
      const dur = Math.min(segTop.durationSec, segBot.durationSec);
      const dSec = Math.min((segTop.deathFrame ?? 100) / 60, dur - 0.6);

      cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: cursor, maxDurSec: 0.42, gain: 0.88 });
      cues.push({ path: sharedSfx(sp.sfx), delaySec: cursor + Math.max(0.05, dSec - 0.25), maxDurSec: 1.0, gain: 0.85 });
      cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor + dSec, maxDurSec: 1.0, gain: 0.95 });
      cues.push({ path: memeSfx(sp.meme), delaySec: cursor + dSec + 0.04, maxDurSec: 1.3, gain: 0.92 });
      addVoCue(cues, voMeta, sp.voKey, cursor + dSec + 0.25, 1.32);

      const dialPng = path.join(tmpDir, `${sp.id}_dial.png`);
      await renderTransparentOverlayPng(browser, baseUrl, {
        width: REEL_W, height: REEL_H,
        boxX: 40, boxY: 380, boxW: 1000, boxH: 840,
        topBubble: { speaker: 'THE ARCHITECT (DEV)', text: sp.archLine, bg: '#F04438', color: '#FFFFFF' },
        outPath: dialPng,
      });

      const compMp4 = path.join(tmpDir, `${sp.id}_comp.mp4`);
      await runProcess('ffmpeg', [
        '-y',
        '-loop', '1', '-t', dur.toFixed(3), '-i', splitBg,
        '-t', dur.toFixed(3), '-i', topMp4,
        '-t', dur.toFixed(3), '-i', botMp4,
        '-loop', '1', '-t', dur.toFixed(3), '-i', splitFrameOv,
        '-loop', '1', '-t', dur.toFixed(3), '-i', dialPng,
        '-filter_complex',
        `[0:v][1:v]overlay=40:380:shortest=1[vt];[vt][2:v]overlay=40:808:shortest=1[vb];[vb][3:v]overlay=0:0[vf];[vf][4:v]overlay=0:0:enable='gte(t,${Math.max(0.1, dSec - 0.1).toFixed(3)})'[vout]`,
        '-map', '[vout]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-fps_mode', 'cfr', '-crf', '18', '-an', compMp4,
      ]);
      cursor += dur;
      segs.push(compMp4);
    }

    // 3. End Challenge Card (~5.0s -> total ~21.3s inside [20..24s])
    const endCard = path.join(tmpDir, 'ep2_end.mp4');
    await renderCardDual(
      browser, baseUrl, tmpDir, 'ep2_end', 5.0,
      { theme: 'end-slam', lines: [['WHO ', { text: 'WINS?', red: true }]], ctaTop: 'PLAY FREE & HUMBLE THE DEV', ctaBottom: 'KALESH-THEGAME.PAGES.DEV' },
      endCard
    );
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: cursor, maxDurSec: 2.2, gain: 1.02 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.04, maxDurSec: 1.8, gain: 0.94 });
    cursor += 5.0;
    segs.push(endCard);

    const cTxt = path.join(tmpDir, 'concat_ep2.txt');
    const merged = path.join(tmpDir, 'ep2_merged.mp4');
    fs.writeFileSync(cTxt, segs.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', cTxt, '-c', 'copy', merged]);
    await muxMasterAudio(merged, out9, cursor, cues);

    return [{ id: 'ep2_9x16', filename, expectedW: REEL_W, expectedH: REEL_H, minDur: 20, maxDur: 24 }];
  } finally {
    await ctx.close();
  }
}

// ─── EPISODE 3: "14,000,605 FUTURES" (Doctor Strange Parody · 9:16 + 16:9 · 18-22s) ─
async function buildEpisode03(browser, baseUrl, tmpDir, voMeta) {
  const f9 = '03_kcu_14_million_futures_9x16.mp4';
  const f16 = '03_kcu_14_million_futures_16x9.mp4';
  const out9 = path.join(OUT_DIR, f9);
  const out16 = path.join(OUT_DIR, f16);

  const { ctx, page } = await openTelemetryPage(browser, baseUrl);
  const segs9 = [], segs16 = [], cues = [];
  let cursor = 0;

  try {
    // 1. 0..4.6s Slow zoom staring at Level 2 -> "I saw 14M runs" -> "IN HOW MANY DO WE WIN?" -> "ONE."
    const rawOpen = path.join(tmpDir, 'ep3_open.mp4');
    const segOpen = await captureKcuTake(page, 'shy_door_bullet_time_betrayal', rawOpen, { freezeTicks: 8, postFreezeFrames: 2, minTotalFrames: 185, telemetryOutJson: path.join(tmpDir, 'ep3_open_tel.json') });
    // Actually use cleaner slow pause opening on sandbox/free_trial: clip first 165 frames = ~2.75s!
    const openTrim = path.join(tmpDir, 'ep3_open_trim.mp4');
    await runProcess('ffmpeg', ['-y', '-i', rawOpen, '-t', '2.75', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-crf', '18', '-an', openTrim]);
    const openSeg = { durationSec: 2.75 };
    cues.push({ path: cinemaWav('riser_tension'), delaySec: 0, maxDurSec: 2.9, gain: 0.9 });
    addVoCue(cues, voMeta, 'ep3_vo1', 0.15, 1.32);

    const o9 = path.join(tmpDir, 'ep3_o9.mp4');
    const o16 = path.join(tmpDir, 'ep3_o16.mp4');
    await compositeKcuDual({
      browser, baseUrl, tmpDir, prefix: 'ep3_o', seg: openSeg, masterMp4: openTrim, out9x16: o9, out16x9: o16,
      darkMatte: true, letterbox16x9: true,
      overlays: [
        { startSec: 0.1, endSec: 2.7, topBubble: { speaker: 'DOCTOR STRANGE MODE', text: '14,000,605 runs of Level 2...', bg: '#18181B', color: '#F8FAFC' }, kineticWord: 'HOW MANY DO WE WIN?' },
      ],
    });
    cursor += 2.75;
    segs9.push(o9);
    segs16.push(o16);

    const one9 = path.join(tmpDir, 'ep3_one9.mp4');
    const one16 = path.join(tmpDir, 'ep3_one16.mp4');
    await renderCardDual(browser, baseUrl, tmpDir, 'ep3_one', 1.45, { theme: 'thriller', lines: [[{ text: 'ONE.', red: true }]] }, one9, one16);
    cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor, maxDurSec: 1.35, gain: 1.05 });
    addVoCue(cues, voMeta, 'ep3_vo2', cursor + 0.1, 1.35);
    cursor += 1.45;
    segs9.push(one9);
    segs16.push(one16);

    // 2. Accelerating Chaos Montage — 8 rapid deaths (#1 -> #14,000,604!)
    const futures = [
      { kind: 'floor_slide_fast', label: 'FUTURE #1 💀', meme: 'bonk', shared: true, frames: 62 },
      { kind: 'pause_saw_fast', label: 'FUTURE #402 💀', meme: 'takleef', frames: 56 },
      { kind: 'say_cheese_fast', label: 'FUTURE #8,912 💀', meme: 'shakal_dekhi', frames: 54 },
      { kind: 'vip_cardboard_tracked', label: 'FUTURE #124,000 💀', meme: 'goofy_clown_horn', shared: true, frames: 50 },
      { kind: 'coin_crush_fast', label: 'FUTURE #1,940,210 💀', meme: 'curb_credits', frames: 48 },
      { kind: 'spike_lie_fast', label: 'FUTURE #5,802,444 💀', meme: 'ammi_bacha', frames: 46 },
      { kind: 'hunter_door_fast', label: 'FUTURE #11,209,881 💀', meme: 'rajpal_shock', frames: 45 },
      { kind: 'volume_overload_fast', label: 'FUTURE #14,000,604 💀', meme: 'tehelka', frames: 54 },
    ];
    for (let i = 0; i < futures.length; i++) {
      const f = futures[i];
      const rawF = path.join(tmpDir, `ep3_f_${i}.mp4`);
      const segF = await captureKcuTake(page, f.kind, rawF, {
        freezeTicks: i === 7 ? 20 : 10,
        postFreezeFrames: 4,
        telemetryOutJson: i === 7 ? path.join(tmpDir, 'ep3_f7_tel.json') : null,
      });
      // Trim tail so each future hits exact escalating tempo!
      const trimSec = Math.min(segF.durationSec, f.frames / 60);
      const trimMp4 = path.join(tmpDir, `ep3_ft_${i}.mp4`);
      await runProcess('ffmpeg', ['-y', '-sseof', `-${trimSec.toFixed(3)}`, '-i', rawF, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '60', '-crf', '18', '-an', trimMp4]);
      const pDur = Number((await probeMedia(trimMp4)).format.duration || trimSec);

      cues.push({ path: f.shared ? sharedSfx(f.meme) : memeSfx(f.meme), delaySec: cursor + Math.max(0, pDur * 0.45), maxDurSec: 0.72, gain: 0.94 });
      cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor + pDur * 0.45, maxDurSec: 0.65, gain: 0.85 });

      const f9p = path.join(tmpDir, `ep3_f9_${i}.mp4`);
      const f16p = path.join(tmpDir, `ep3_f16_${i}.mp4`);
      await compositeKcuDual({
        browser, baseUrl, tmpDir, prefix: `ep3_f_${i}`, seg: { durationSec: pDur }, masterMp4: trimMp4, out9x16: f9p, out16x9: f16p,
        overlays: [{ startSec: 0, endSec: pDur, badgeText: f.label, badgeBg: '#F04438', badgeColor: '#FFFFFF' }],
      });
      cursor += pDur;
      segs9.push(f9p);
      segs16.push(f16p);
    }

    // 3. Record scratch + FUTURE #14,000,605 -> Clean 60 FPS Bot Clear with Confetti!
    const rawWin = path.join(tmpDir, 'ep3_win.mp4');
    const segWin = await captureKcuTake(page, 'free_trial_win_hero_track', rawWin, {
      postFreezeFrames: 82,
      minTotalFrames: 265,
      doFreeze: false,
      telemetryOutJson: path.join(tmpDir, 'ep3_win_tel.json'),
    });
    const wSec = (segWin.winFrame ?? 150) / 60;
    cues.push({ path: cinemaWav('record_scratch'), delaySec: cursor, maxDurSec: 0.42, gain: 1.0 });
    cues.push({ path: sharedSfx('vault_unlock_clank'), delaySec: cursor + 0.5, maxDurSec: 1.0, gain: 0.85 });
    cues.push({ path: memeSfx('win_gta'), delaySec: cursor + wSec, maxDurSec: 2.1, gain: 0.96 });

    const w9 = path.join(tmpDir, 'ep3_w9.mp4');
    const w16 = path.join(tmpDir, 'ep3_w16.mp4');
    await compositeKcuDual({
      browser, baseUrl, tmpDir, prefix: 'ep3_w', seg: segWin, masterMp4: rawWin, out9x16: w9, out16x9: w16,
      overlays: [
        { startSec: 0.05, endSec: Math.max(0.2, wSec - 0.05), badgeText: 'FUTURE #14,000,605 ⚡', badgeBg: '#38BDF8', badgeColor: '#111111' },
        { startSec: wSec, endSec: segWin.durationSec, badgeText: 'THE ONE VICTORY ✅', badgeBg: '#10B981', badgeColor: '#111111' },
      ],
    });
    cursor += segWin.durationSec;
    segs9.push(w9);
    segs16.push(w16);

    // 4. Slam CTA (~3.6s -> Total ~19.8-20.8s inside [18..22s])
    const end9 = path.join(tmpDir, 'ep3_end9.mp4');
    const end16 = path.join(tmpDir, 'ep3_end16.mp4');
    await renderCardDual(
      browser, baseUrl, tmpDir, 'ep3_end', 3.6,
      { theme: 'end-slam', lines: [['CAN YOU FIND THE ', { text: '1 FUTURE?', red: true }]], ctaTop: 'PLAY FREE IN BIO · NO DOWNLOAD', ctaBottom: 'KALESH-THEGAME.PAGES.DEV' },
      end9, end16
    );
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: cursor, maxDurSec: 2.2, gain: 1.02 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.05, maxDurSec: 1.8, gain: 0.94 });
    cursor += 3.6;
    segs9.push(end9);
    segs16.push(end16);

    const concat = async (list, mOut, fOut) => {
      const cTxt = path.join(tmpDir, `concat_${path.basename(fOut)}.txt`);
      fs.writeFileSync(cTxt, list.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
      await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', cTxt, '-c', 'copy', mOut]);
      await muxMasterAudio(mOut, fOut, cursor, cues);
    };
    await concat(segs9, path.join(tmpDir, 'ep3_m9.mp4'), out9);
    await concat(segs16, path.join(tmpDir, 'ep3_m16.mp4'), out16);

    return [
      { id: 'ep3_9x16', filename: f9, expectedW: REEL_W, expectedH: REEL_H, minDur: 18, maxDur: 22 },
      { id: 'ep3_16x9', filename: f16, expectedW: LAND_W, expectedH: LAND_H, minDur: 18, maxDur: 22 },
    ];
  } finally {
    await ctx.close();
  }
}

// ─── EPISODE 4: "BULLET-TIME BETRAYAL" (11-14s Seamless Action Loop) ─────────
async function buildEpisode04(browser, baseUrl, tmpDir) {
  const filename = '04_kcu_bullet_time_betrayal_9x16.mp4';
  const out9 = path.join(OUT_DIR, filename);
  const { ctx, page } = await openTelemetryPage(browser, baseUrl);

  try {
    const rawBt = path.join(tmpDir, 'ep4_bt.mp4');
    const segBt = await captureKcuTake(page, 'bullet_time_floor_loop', rawBt, {
      freezeTicks: 30,
      postFreezeFrames: 340,
      minTotalFrames: 720, // 12.0s crisp loopable short inside [11..14s]
      telemetryOutJson: path.join(tmpDir, 'ep4_telemetry.json'),
    });
    const dSec = (segBt.deathFrame ?? 170) / 60;
    const tSec = (segBt.trapTriggerFrame ?? 70) / 60;

    const cues = [
      { path: cinemaWav('bullet_time_bass'), delaySec: 0, maxDurSec: Math.max(0.5, tSec), gain: 1.0 },
      { path: cinemaWav('whip_pan_whoosh'), delaySec: tSec, maxDurSec: 0.42, gain: 0.95 },
      { path: cinemaWav('cinema_boom'), delaySec: dSec, maxDurSec: 1.35, gain: 1.02 },
      { path: memeSfx('emotional_damage'), delaySec: dSec + 0.05, maxDurSec: 2.5, gain: 1.0 },
      { path: memeSfx('sad_violin'), delaySec: dSec + 2.3, maxDurSec: 2.8, gain: 0.85 },
      { path: sharedSfx('sarcastic_claps'), delaySec: dSec + 4.8, maxDurSec: 2.0, gain: 0.82 },
    ];

    const comp9 = path.join(tmpDir, 'ep4_comp9.mp4');
    await compositeKcuDual({
      browser, baseUrl, tmpDir, prefix: 'ep4', seg: segBt, masterMp4: rawBt, out9x16: comp9,
      overlays: [
        { startSec: 0.05, endSec: Math.max(0.2, tSec - 0.03), badgeText: '0.25x BULLET-TIME', topBubble: { speaker: 'WATCH CLOSELY', text: 'Wait for the landing... 👀', bg: '#18181B', color: '#F8FAFC' } },
        { startSec: dSec, endSec: segBt.durationSec, badgeText: '2.4x CRASH ZOOM 💀', badgeBg: '#F04438', badgeColor: '#FFFFFF', kineticWord: 'THANOS WAS FAIRER 💀' },
      ],
    });
    await muxMasterAudio(comp9, out9, segBt.durationSec, cues);

    return [{ id: 'ep4_9x16', filename, expectedW: REEL_W, expectedH: REEL_H, minDur: 11, maxDur: 14 }];
  } finally {
    await ctx.close();
  }
}

// ─── EPISODE 5: "THE ARCHITECT'S CHALLENGE" (15-18s Villain Manifesto) ──────
async function buildEpisode05(browser, baseUrl, tmpDir, voMeta) {
  const filename = '05_kcu_villain_dev_challenge_9x16.mp4';
  const out9 = path.join(OUT_DIR, filename);
  const { ctx, page } = await openTelemetryPage(browser, baseUrl);
  const segs = [], cues = [];
  let cursor = 0;

  try {
    // 1. 2.8s Comment Slam + Smug Architect VO
    const cmMp4 = path.join(tmpDir, 'ep5_cm.mp4');
    await renderCardDual(
      browser, baseUrl, tmpDir, 'ep5_cm', 2.8,
      { theme: 'villain-cta', subtitle: '@gamer_99 commented:', lines: ['"Bro this browser game looks easy lol"'], ctaBottom: 'ARCHITECT: LET US TEST YOUR BP.' },
      cmMp4
    );
    cues.push({ path: sharedSfx('aadhaar_scan_beep'), delaySec: 0, maxDurSec: 0.8, gain: 0.85 });
    cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: 0.8, maxDurSec: 0.42, gain: 0.92 });
    addVoCue(cues, voMeta, 'ep5_vo1', 0.4, 1.32);
    cursor += 2.8;
    segs.push(cmMp4);

    // 2. Rapid 3-Trap Hero-Tracked Execution with Live BP ECG Bar (120 -> 190 -> 260!)
    const traps = [
      { id: 't1', kind: 'emi_bounce_tracked', preBp: 'PLAYER BP: 120 💀', hitBp: 'PLAYER BP: 155 💀', pct: 45, meme: 'meri_jung_sad', sfx: 'kyc_rejected_buzzer' },
      { id: 't2', kind: 'mummy_decline_tracked', preBp: 'PLAYER BP: 155 💀', hitBp: 'PLAYER BP: 195 💀', pct: 75, meme: 'chappal_slap', sfx: 'goofy_clown_horn' },
      { id: 't3', kind: 'shy_door_fail_tracked', preBp: 'PLAYER BP: 195 💀', hitBp: 'PLAYER BP: 260 💀', pct: 100, meme: 'khatam_tata', sfx: 'bonk' },
    ];
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      const rawT = path.join(tmpDir, `ep5_${t.id}.mp4`);
      const segT = await captureKcuTake(page, t.kind, rawT, {
        freezeTicks: 22,
        postFreezeFrames: 26,
        minTotalFrames: 190,
        telemetryOutJson: path.join(tmpDir, `ep5_${t.id}_tel.json`),
      });
      const dT = (segT.deathFrame ?? 90) / 60;
      cues.push({ path: cinemaWav('whip_pan_whoosh'), delaySec: cursor, maxDurSec: 0.42, gain: 0.86 });
      cues.push({ path: sharedSfx(t.sfx), delaySec: cursor + dT, maxDurSec: 0.8, gain: 0.9 });
      cues.push({ path: cinemaWav('cinema_boom'), delaySec: cursor + dT, maxDurSec: 1.0, gain: 0.95 });
      cues.push({ path: memeSfx(t.meme), delaySec: cursor + dT + 0.04, maxDurSec: 1.4, gain: 0.95 });

      const t9 = path.join(tmpDir, `ep5_${t.id}_9.mp4`);
      await compositeKcuDual({
        browser, baseUrl, tmpDir, prefix: `ep5_${t.id}`, seg: segT, masterMp4: rawT, out9x16: t9,
        overlays: [
          { startSec: 0, endSec: Math.max(0.1, dT - 0.03), badgeText: t.preBp, badgeBg: '#FFD60A', badgeColor: '#111111', ecgPercent: t.pct - 20 },
          { startSec: dT, endSec: segT.durationSec, badgeText: t.hitBp, badgeBg: '#F04438', badgeColor: '#FFFFFF', ecgPercent: t.pct },
        ],
      });
      cursor += segT.durationSec;
      segs.push(t9);
    }

    // 3. Villain Manifesto Slam End Card (~4.0s -> Total ~16.4s inside [15..18s])
    const endCard = path.join(tmpDir, 'ep5_end.mp4');
    await renderCardDual(
      browser, baseUrl, tmpDir, 'ep5_end', 4.1,
      {
        theme: 'end-slam',
        lines: [['BEAT LEVEL 5 IN ', { text: 'UNDER 10 DEATHS.', red: true }]],
        subtitle: 'DROP YOUR BP REPORT OR ADMIT DEFEAT.',
        ctaTop: 'NO DOWNLOAD · PHONE & PC',
        ctaBottom: 'KALESH-THEGAME.PAGES.DEV',
      },
      endCard
    );
    cues.push({ path: cinemaWav('avengers_braaam'), delaySec: cursor, maxDurSec: 2.2, gain: 1.02 });
    cues.push({ path: sharedSfx('title_slam_hit'), delaySec: cursor + 0.04, maxDurSec: 1.6, gain: 0.94 });
    addVoCue(cues, voMeta, 'ep5_vo2', cursor + 0.65, 1.32);
    cursor += 4.1;
    segs.push(endCard);

    const cTxt = path.join(tmpDir, 'concat_ep5.txt');
    const merged = path.join(tmpDir, 'ep5_merged.mp4');
    fs.writeFileSync(cTxt, segs.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    await runProcess('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', cTxt, '-c', 'copy', merged]);
    await muxMasterAudio(merged, out9, cursor, cues);

    return [{ id: 'ep5_9x16', filename, expectedW: REEL_W, expectedH: REEL_H, minDur: 15, maxDur: 18 }];
  } finally {
    await ctx.close();
  }
}

function writeKcuLaunchPlaybook(reportsByFile) {
  const info = (f) => (reportsByFile[f] ? `${reportsByFile[f].durationSec.toFixed(2)}s · ${reportsByFile[f].sizeMb} MB` : '—');
  const md = `# KALESH CINEMATIC UNIVERSE (KCU) — Launch Playbook

Upload any of the 7 ready-to-post MP4s directly from \`exports/kcu_cinema/\` (all 60 FPS H.264 + normalized 48kHz stereo AAC with neural VO, procedural cinema SFX & desi meme stings).

---

| Upload # | File | Format | Duration / Size | Concept | Title / Caption | Pinned Comment |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | \`01_kcu_infinity_trap_9x16.mp4\` | 9:16 | ${info('01_kcu_infinity_trap_9x16.mp4')} | Flagship Endgame Parody (Reels/Shorts) | Wait for the 0.25x Bullet-Time leap on Level 2 💀 No downloads — plays straight in phone portrait! | Can Guddu survive Level 2? Play free now: https://kalesh-thegame.pages.dev 🎮🔥 |
| **2** | \`01_kcu_infinity_trap_16x9.mp4\` | 16:9 | ${info('01_kcu_infinity_trap_16x9.mp4')} | Widescreen Launch Trailer (YouTube/Reddit/itch) | KALESH — Official "Infinity Trap" KCU Trailer (26 Handcrafted Troll Levels, Pure Vanilla HTML5) | Try all 26 trust-destroying levels free (r/WebGames edition): https://kalesh-thegame.itch.io/kalesh |
| **3** | \`03_kcu_14_million_futures_9x16.mp4\` | 9:16 | ${info('03_kcu_14_million_futures_9x16.mp4')} | 14,000,605 Futures Parody (Highest Shareability) | "How many futures do we beat Level 2?" "ONE." 😭 Can you find Future #14,000,605? | Drop your attempt count below 👇 https://kalesh-thegame.pages.dev |
| **4** | \`03_kcu_14_million_futures_16x9.mp4\` | 16:9 | ${info('03_kcu_14_million_futures_16x9.mp4')} | Widescreen Doctor Strange Parody | 14,000,604 rage quits vs. 1 deterministic bot clear in 60 FPS 💀 | Play instant browser build on itch.io: https://kalesh-thegame.itch.io/kalesh |
| **5** | \`02_kcu_civil_war_player_vs_dev_9x16.mp4\` | 9:16 | ${info('02_kcu_civil_war_player_vs_dev_9x16.mp4')} | Civil War Diagonal Split-Screen | Hero Guddu vs. The Architect 😈 Every time you adapt, the game plays dirtier. | Humble the dev in your browser 👇 https://kalesh-thegame.pages.dev |
| **6** | \`04_kcu_bullet_time_betrayal_9x16.mp4\` | 9:16 | ${info('04_kcu_bullet_time_betrayal_9x16.mp4')} | Ultra-Retention Bullet-Time Loop | Even Thanos was fairer than Level 2's sliding floor 💀 Wait for the landing... | Play free (zero install): https://kalesh-thegame.pages.dev |
| **7** | \`05_kcu_villain_dev_challenge_9x16.mp4\` | 9:16 | ${info('05_kcu_villain_dev_challenge_9x16.mp4')} | Anonymous Dev Manifesto Challenge | Beat Level 5 in under 10 deaths and post your in-game BP Medical Report... or admit defeat 😭🩸 | Accept the challenge: https://kalesh-thegame.pages.dev |

---

### Core Hashtags
- **Instagram Reels / YT Shorts:** \`#indiegame #browsergame #ragegame #leveldevil #gamingindia #trollgame #marvelparody #funnygaming #kalesh #shorts\`
- **Reddit Subreddits:** \`r/WebGames\`, \`r/Indiangamers\`, \`r/IndieGaming\`, \`r/playmygame\`
`;
  fs.writeFileSync(path.join(OUT_DIR, 'KCU_LAUNCH_PLAYBOOK.md'), md, 'utf8');
}

async function main() {
  const selected = parseEpisodeFilter(process.argv.slice(2));
  verifyAllRepoAudioAssets();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(TMP_ROOT)) fs.rmSync(TMP_ROOT, { recursive: true, force: true });

  synthAvengersSoundDesign();
  const voMeta = await prepareNeuralVoiceovers();

  const { chromium } = await loadPlaywright();
  const executablePath = resolveBrowserExecutable(chromium);
  const server = await startStaticServer();
  let browser;
  const reports = {};
  const panelCache = [];

  async function validateAndCleanEpTmp(outputs, epTmpDir, expectedVoUsed) {
    for (const meta of outputs) {
      const fullPath = path.join(OUT_DIR, meta.filename);
      const probe = await probeMedia(fullPath);
      const v = probe.streams?.find((s) => s.codec_type === 'video') || {};
      const a = probe.streams?.find((s) => s.codec_type === 'audio') || {};
      const dur = Number(probe.format?.duration || 0);
      const sizeMb = (Number(probe.format?.size || fs.statSync(fullPath).size) / (1024 * 1024)).toFixed(2);
      const meanDb = await detectMeanVolumeDb(fullPath);

      console.log(
        `  ✓ ${meta.filename}: ${v.width}x${v.height} @ ${v.r_frame_rate} (${v.codec_name}/${v.pix_fmt}) + ${a.codec_name} | ${dur.toFixed(
          2
        )}s | meanVol=${meanDb}dB | ${sizeMb} MB | VO=${expectedVoUsed ? 'neural+sfx' : 'sfx-only'}`
      );

      if (v.width !== meta.expectedW || v.height !== meta.expectedH || v.codec_name !== 'h264' || v.pix_fmt !== 'yuv420p' || a.codec_name !== 'aac') {
        throw new Error(`Stream mismatch on ${meta.filename}`);
      }
      if (meanDb < -22 || meanDb > -11) {
        throw new Error(`Audio volume ${meanDb} dB out of [-22 .. -11 dB] on ${meta.filename}`);
      }
      if (dur < meta.minDur || dur > meta.maxDur) {
        throw new Error(`Duration ${dur.toFixed(2)}s out of [${meta.minDur}..${meta.maxDur}s] on ${meta.filename}`);
      }
      reports[meta.filename] = { ...meta, durationSec: dur, sizeMb, meanDb, voActive: expectedVoUsed };
    }
    fs.rmSync(epTmpDir, { recursive: true, force: true });
    console.log(`  🧹 Wiped temp dir ${path.relative(ROOT_DIR, epTmpDir).replace(/\\/g, '/')}`);
  }

  try {
    browser = await chromium.launch({ headless: true, executablePath, args: ['--no-sandbox'] });

    if (selected.has('1')) {
      const epTmp = path.join(TMP_ROOT, 'ep1');
      fs.mkdirSync(epTmp, { recursive: true });
      console.log('\n🎬 KCU Episode 1: "THE INFINITY TRAP" (9:16 + 16:9)...');
      const res = await buildEpisode01(browser, server.url, epTmp, voMeta, panelCache);
      await validateAndCleanEpTmp(res, epTmp, voMeta.ep1_vo1?.available);
    }

    if (selected.has('2')) {
      const epTmp = path.join(TMP_ROOT, 'ep2');
      fs.mkdirSync(epTmp, { recursive: true });
      console.log('\n🎬 KCU Episode 2: "CIVIL WAR — GUDDU VS. THE ARCHITECT" (9:16)...');
      const res = await buildEpisode02(browser, server.url, epTmp, voMeta, panelCache);
      await validateAndCleanEpTmp(res, epTmp, voMeta.ep2_vo1?.available);
    }

    if (selected.has('3')) {
      const epTmp = path.join(TMP_ROOT, 'ep3');
      fs.mkdirSync(epTmp, { recursive: true });
      console.log('\n🎬 KCU Episode 3: "14,000,605 FUTURES" (9:16 + 16:9)...');
      const res = await buildEpisode03(browser, server.url, epTmp, voMeta);
      await validateAndCleanEpTmp(res, epTmp, voMeta.ep3_vo1?.available);
    }

    if (selected.has('4')) {
      const epTmp = path.join(TMP_ROOT, 'ep4');
      fs.mkdirSync(epTmp, { recursive: true });
      console.log('\n🎬 KCU Episode 4: "BULLET-TIME BETRAYAL" (9:16)...');
      const res = await buildEpisode04(browser, server.url, epTmp);
      await validateAndCleanEpTmp(res, epTmp, false);
    }

    if (selected.has('5')) {
      const epTmp = path.join(TMP_ROOT, 'ep5');
      fs.mkdirSync(epTmp, { recursive: true });
      console.log('\n🎬 KCU Episode 5: "THE ARCHITECT CHALLENGE" (9:16)...');
      const res = await buildEpisode05(browser, server.url, epTmp, voMeta);
      await validateAndCleanEpTmp(res, epTmp, voMeta.ep5_vo1?.available);
    }

    for (const fn of [
      '01_kcu_infinity_trap_9x16.mp4',
      '01_kcu_infinity_trap_16x9.mp4',
      '02_kcu_civil_war_player_vs_dev_9x16.mp4',
      '03_kcu_14_million_futures_9x16.mp4',
      '03_kcu_14_million_futures_16x9.mp4',
      '04_kcu_bullet_time_betrayal_9x16.mp4',
      '05_kcu_villain_dev_challenge_9x16.mp4',
    ]) {
      const p = path.join(OUT_DIR, fn);
      if (!reports[fn] && fs.existsSync(p)) {
        const pr = await probeMedia(p);
        reports[fn] = { durationSec: Number(pr.format?.duration || 0), sizeMb: (Number(pr.format?.size || fs.statSync(p).size) / (1024 * 1024)).toFixed(2) };
      }
    }
    writeKcuLaunchPlaybook(reports);
    console.log('\n✓ Wrote exports/kcu_cinema/KCU_LAUNCH_PLAYBOOK.md');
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
  console.error('KCU CINEMA ENGINE FAILED:', err);
  process.exit(1);
});
