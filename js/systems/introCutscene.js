import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config.js';

export const INTRO_TOTAL_TICKS = 1200; // 20.0s @ 60Hz deterministic
export const INTRO_FPS = 60;
const LETTERBOX_H = 54; // 2.39:1 theatrical widescreen bar inside 960x540

const ACT_BOUNDS = Object.freeze({
  ACT1_END: 228, // 0.0s - 3.8s
  ACT2_END: 444, // 3.8s - 7.4s
  ACT3_END: 636, // 7.4s - 10.6s
  ACT4_END: 828, // 10.6s - 13.8s
  ACT5_END: 1044, // 13.8s - 17.4s
  ACT6_END: 1200, // 17.4s - 20.0s
});

const ACT_SUBTITLES = Object.freeze({
  1: "02:14 AM. Guddu ne 'Free GTA 6 (1.4 MB)' pe click kar diya...",
  2: 'Terms & Conditions padha nahi — aatma aur BP dono zapt!',
  3: 'Ab Guddu is Cursed Rage Engine mein phans chuka hai.',
  4: 'Bahar jaane ka ek hi rasta — woh Green Exit Door.',
  5: 'Par yeh game tera BP choosne ke liye bana hai. ITNA AASAAN THODI HAI!',
  6: '',
});

export const INTRO_PANEL_PATHS = Object.freeze([
  'assets/images/intro/act1.webp',
  'assets/images/intro/act2.webp',
  'assets/images/intro/act3.webp',
  'assets/images/intro/act4.webp',
  'assets/images/intro/act5.webp',
  'assets/images/intro/act6.webp',
]);

// Watermark-safe focal lock: keep scale >= 1.09 anchored slightly upper-left/center
const CAMERA_PIVOT_X = 0.47;
const CAMERA_PIVOT_Y = 0.46;
const MIN_SAFE_SCALE = 1.09;

const C_CINEMA_BAR = '#09090C';
const C_NOIR_BG = '#0E0E12';
const C_PAPER = '#F2EEE4';
const C_WHITE = '#FFFDF8';
const C_INK = '#111111';
const C_VERMILION = '#F04438';
const C_CYAN = '#00D8FF';
const C_GREEN = '#16A34A';
const C_GREEN_LIGHT = '#22C55E';
const C_AMBER = '#FFD60A';

const PARTICLE_COUNT = 36;
const PARTICLE_SLOTS = Object.freeze(
  Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const phi = (i * 0.61803398875) % 1;
    const psi = ((i * 7 + 3) * 0.38196601125) % 1;
    return Object.freeze({
      index: i,
      seedX: phi,
      seedY: psi,
      phase: (i * 1.37) % (Math.PI * 2),
      speed: 0.55 + ((i * 5) % 11) * 0.11,
      size: 1.6 + (i % 4) * 0.9,
      angle: ((i * 137.5) * Math.PI) / 180,
      orbitR: 0.25 + ((i * 13) % 17) / 22,
      isCyan: i % 3 === 0,
    });
  })
);

function clamp(v, min, max) {
  return v <= min ? min : v >= max ? max : v;
}

function clamp01(v) {
  return clamp(v, 0, 1);
}

function lerp(a, b, t) {
  return a + (b - a) * clamp01(t);
}

function easeInOutCubic(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function easeOutExpo(t) {
  const u = clamp01(t);
  return u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
}

function easeOutBack(t) {
  const u = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

function easeInQuart(t) {
  const u = clamp01(t);
  return u * u * u * u;
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function drawRoundedRectPath(ctx, x, y, w, h, r = 6) {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPaperBox(ctx, x, y, w, h, fill, border = C_INK, lw = 3.5, shadowOff = 5, radius = 4) {
  if (shadowOff > 0) {
    ctx.fillStyle = border;
    drawRoundedRectPath(ctx, x + shadowOff, y + shadowOff, w, h, radius);
    ctx.fill();
  }
  ctx.fillStyle = fill;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = lw;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.stroke();
}

function drawCursorArrow(ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 26);
  ctx.lineTo(7, 20);
  ctx.lineTo(13, 30);
  ctx.lineTo(17, 27);
  ctx.lineTo(11, 17);
  ctx.lineTo(20, 17);
  ctx.closePath();
  ctx.fillStyle = C_WHITE;
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = C_INK;
  ctx.stroke();
  ctx.restore();
}

function drawSparkleDiamond(ctx, cx, cy, r, fill = C_AMBER) {
  if (r <= 0.4) return;
  const inner = r * 0.24;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + inner, cy - inner, cx + r, cy);
  ctx.quadraticCurveTo(cx + inner, cy + inner, cx, cy + r);
  ctx.quadraticCurveTo(cx - inner, cy + inner, cx - r, cy);
  ctx.quadraticCurveTo(cx - inner, cy - inner, cx, cy - r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();
}

function drawFallbackBackdrop(ctx, actNum) {
  const isNoir = actNum <= 2;
  ctx.fillStyle = isNoir ? C_NOIR_BG : C_PAPER;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.strokeStyle = isNoir ? 'rgba(255,255,255,0.04)' : 'rgba(30,29,26,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 0; gx <= LOGICAL_WIDTH; gx += 32) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, LOGICAL_HEIGHT);
  }
  for (let gy = 0; gy <= LOGICAL_HEIGHT; gy += 32) {
    ctx.moveTo(0, gy);
    ctx.lineTo(LOGICAL_WIDTH, gy);
  }
  ctx.stroke();
  if (!isNoir) {
    ctx.strokeStyle = C_INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 424);
    ctx.lineTo(LOGICAL_WIDTH, 424);
    ctx.stroke();
  }
}

export class IntroCutscene {
  constructor({ audio = null, onComplete = null, onSkip = null } = {}) {
    this.audio = audio;
    this.onComplete = onComplete;
    this.onSkip = onSkip;

    this.active = false;
    this.tick = 0;
    this.completed = false;
    this.skipped = false;
    this._firedCues = new Set();

    this._panels = this._initPanelAssets();
  }

  _initPanelAssets() {
    if (typeof Image === 'undefined') {
      return INTRO_PANEL_PATHS.map((src) => ({ src, img: null, loaded: false, error: false }));
    }
    return INTRO_PANEL_PATHS.map((src) => {
      const rec = { src, img: new Image(), loaded: false, error: false };
      rec.img.decoding = 'async';
      rec.img.addEventListener('load', () => {
        rec.loaded = true;
      });
      rec.img.addEventListener('error', () => {
        rec.error = true;
      });
      rec.img.src = src;
      return rec;
    });
  }

  async preload() {
    if (typeof Image === 'undefined') return true;
    await Promise.all(
      this._panels.map(
        (rec) =>
          new Promise((resolve) => {
            if (rec.error || (rec.img && rec.img.complete && rec.img.naturalWidth > 0)) {
              rec.loaded = !rec.error;
              resolve();
              return;
            }
            const done = () => resolve();
            rec.img.addEventListener('load', done, { once: true });
            rec.img.addEventListener('error', done, { once: true });
          })
      )
    );
    return this._panels.every((p) => !p.error && p.img?.naturalWidth > 0);
  }

  isPanelReady(actNum) {
    const rec = this._panels[actNum - 1];
    return Boolean(rec && rec.img && !rec.error && rec.img.complete && rec.img.naturalWidth > 0);
  }

  start({ onComplete, onSkip } = {}) {
    if (typeof onComplete === 'function') this.onComplete = onComplete;
    if (typeof onSkip === 'function') this.onSkip = onSkip;
    this.active = true;
    this.tick = 0;
    this.completed = false;
    this.skipped = false;
    this._firedCues.clear();
    this.audio?.stopVoice?.();
    this.audio?.preloadIntroVoices?.();
  }

  getAct(t = this.tick) {
    if (t < ACT_BOUNDS.ACT1_END) return 1;
    if (t < ACT_BOUNDS.ACT2_END) return 2;
    if (t < ACT_BOUNDS.ACT3_END) return 3;
    if (t < ACT_BOUNDS.ACT4_END) return 4;
    if (t < ACT_BOUNDS.ACT5_END) return 5;
    return 6;
  }

  getState() {
    return {
      active: this.active,
      tick: this.tick,
      totalTicks: INTRO_TOTAL_TICKS,
      act: this.getAct(this.tick),
      seconds: Number((this.tick / INTRO_FPS).toFixed(2)),
      skipped: this.skipped,
      completed: this.completed,
    };
  }

  handlePointerDown(logicalX, logicalY) {
    if (!this.active) return false;
    if (logicalX >= LOGICAL_WIDTH - 124 && logicalY <= LETTERBOX_H + 8) {
      return this.skip();
    }
    return false;
  }

  _playCueOnce(cueId, soundKey, volume = 1.0) {
    if (this._firedCues.has(cueId)) return;
    this._firedCues.add(cueId);
    if (volume !== 1.0) {
      this.audio?.play?.(soundKey, { volume });
    } else {
      this.audio?.play?.(soundKey);
    }
  }

  _playVoiceOnce(cueId, voiceKey, volume = 1.0) {
    if (this._firedCues.has(cueId)) return;
    this._firedCues.add(cueId);
    this.audio?.playVoice?.(voiceKey, volume);
  }

  _evaluateAudioCues(t) {
    // Act 1: 02:14 AM narration -> cursor slams DOWNLOAD NOW
    if (t === 12) this._playVoiceOnce('vo_act1', 'vo_act1', 1.0);
    if (t === 189) this._playCueOnce('act1_click', 'mouse_click_bait', 0.85);

    // Act 2: breach sting, vortex & narration, 3 error pops, white crunch flash
    if (t === 228) this._playCueOnce('act2_sting', 'dramatic_serial_sting', 0.8);
    if (t === 240) {
      this._playCueOnce('act2_vortex', 'vortex_suck_in', 0.42);
      this._playVoiceOnce('vo_act2', 'vo_act2', 1.0);
    }
    if (t === 264) this._playCueOnce('act2_err1', 'glitch_error_pop', 0.44);
    if (t === 306) this._playCueOnce('act2_err2', 'glitch_error_pop', 0.44);
    if (t === 348) this._playCueOnce('act2_err3', 'glitch_error_pop', 0.44);
    if (t === 435) this._playCueOnce('act2_crunch', 'eyebrow_slam_boom', 0.85);

    // Act 3: Rage Engine narration + soft ECG heartbeat thumps
    if (t === 456) this._playVoiceOnce('vo_act3', 'vo_act3', 1.0);
    if (t === 480) this._playCueOnce('act3_bp_1', 'bp_thump_fast', 0.36);
    if (t === 540) this._playCueOnce('act3_bp_2', 'bp_thump_fast', 0.36);
    if (t === 600) this._playCueOnce('act3_bp_3', 'bp_thump_fast', 0.36);

    // Act 4: whip-pan whoosh, Exit Door narration, soft tiptoe hop
    if (t === 636) this._playCueOnce('act4_whip', 'whip_pan_whoosh', 0.72);
    if (t === 654) this._playVoiceOnce('vo_act4', 'vo_act4', 1.0);
    if (t === 672) this._playCueOnce('act4_tiptoe', 'cartoon_tiptoe', 0.38);

    // Act 5: abrupt door-snatch cutoff, impact flash + eyebrows slam & narration
    if (t === 828) this._playCueOnce('act5_rip', 'fake_win_rip', 0.8);
    if (t === 849) {
      this._playCueOnce('act5_slam', 'eyebrow_slam_boom', 0.62);
      this._playVoiceOnce('vo_act5', 'vo_act5', 1.0);
    }

    // Act 6: KALESH title slam + final sting narration
    if (t === 1044) this._playCueOnce('act6_title', 'title_slam_hit', 0.88);
    if (t === 1052) this._playVoiceOnce('vo_act6', 'vo_act6', 1.0);
  }

  step(ticks = 1) {
    if (!this.active) return this.getState();
    const count = Math.max(1, Math.floor(ticks));
    for (let i = 0; i < count; i++) {
      if (!this.active) break;
      this._evaluateAudioCues(this.tick);
      this.tick += 1;
      if (this.tick >= INTRO_TOTAL_TICKS) {
        this.tick = INTRO_TOTAL_TICKS;
        this.active = false;
        this.completed = true;
        this.onComplete?.();
        break;
      }
    }
    return this.getState();
  }

  skip() {
    if (!this.active) return false;
    this.active = false;
    this.skipped = true;
    this.audio?.stopVoice?.();
    this.audio?.playVoice?.('vo_skip', 1.0);
    this.onSkip?.();
    return true;
  }

  _applyCameraTransform(ctx, globalTick, cam = {}) {
    const tSec = globalTick / INTRO_FPS;
    const scale = Math.max(MIN_SAFE_SCALE, cam.scale ?? MIN_SAFE_SCALE);
    const breatheAmp = cam.breathe ?? 1;
    const breatheX = Math.sin(tSec * 1.9) * 1.6 * breatheAmp;
    const breatheY = Math.cos(tSec * 1.3) * 1.1 * breatheAmp;
    const shakeAmp = cam.shakeAmp ?? 0;
    const shakeX = shakeAmp > 0 ? shakeAmp * Math.sin(globalTick * 2.7) : 0;
    const shakeY = shakeAmp > 0 ? shakeAmp * 0.72 * Math.cos(globalTick * 3.1) : 0;

    // Guarantee edges stay covered & watermark remains off-frame while preserving intended pan
    const rawPanX = (cam.panX ?? 0) + breatheX + shakeX;
    const rawPanY = (cam.panY ?? 0) + breatheY + shakeY;
    const maxPanPosX = scale * CAMERA_PIVOT_X * LOGICAL_WIDTH - LOGICAL_WIDTH * 0.5;
    const minPanNegX = -(scale * (0.935 - CAMERA_PIVOT_X) * LOGICAL_WIDTH - LOGICAL_WIDTH * 0.5);
    const maxPanPosY = scale * CAMERA_PIVOT_Y * LOGICAL_HEIGHT - LOGICAL_HEIGHT * 0.5;
    const minPanNegY = -(scale * (1 - CAMERA_PIVOT_Y) * LOGICAL_HEIGHT - LOGICAL_HEIGHT * 0.5);
    const clampedPanX = clamp(rawPanX, Math.min(minPanNegX, 0), Math.max(0, maxPanPosX));
    const clampedPanY = clamp(rawPanY, Math.min(minPanNegY, 0), Math.max(0, maxPanPosY));

    const ox = -CAMERA_PIVOT_X * LOGICAL_WIDTH;
    const oy = -CAMERA_PIVOT_Y * LOGICAL_HEIGHT;

    ctx.translate(LOGICAL_WIDTH * 0.5 + clampedPanX + (cam.whipOffsetX ?? 0), LOGICAL_HEIGHT * 0.5 + clampedPanY);
    if (cam.rotDeg) {
      ctx.rotate(degToRad(cam.rotDeg));
    }
    ctx.scale(scale, scale);
    return { ox, oy };
  }

  renderPanelWithCamera(ctx, actNum, globalTick, cam = {}) {
    ctx.save();
    const { ox, oy } = this._applyCameraTransform(ctx, globalTick, cam);
    if (this.isPanelReady(actNum)) {
      ctx.drawImage(this._panels[actNum - 1].img, ox, oy, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    } else {
      ctx.save();
      ctx.translate(ox, oy);
      drawFallbackBackdrop(ctx, actNum);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawGlitchSlices(ctx, actNum, globalTick, cam, glitchAmp, glitchBands = 5) {
    if (!this.isPanelReady(actNum) || glitchAmp <= 0.1) return;
    const img = this._panels[actNum - 1].img;
    ctx.save();
    const { ox, oy } = this._applyCameraTransform(ctx, globalTick, cam);
    for (let i = 0; i < glitchBands; i++) {
      const slot = PARTICLE_SLOTS[(i * 7 + (globalTick >> 1)) % PARTICLE_COUNT];
      const yFrac = 0.12 + ((i * 0.17 + Math.floor(globalTick / 3) * 0.07) % 0.72);
      const hFrac = 0.032 + slot.seedY * 0.042;
      const sy = Math.floor(yFrac * LOGICAL_HEIGHT);
      const sh = Math.max(12, Math.floor(hFrac * LOGICAL_HEIGHT));
      const sign = (i + globalTick) % 2 === 0 ? 1 : -1;
      const shiftX = sign * glitchAmp * (0.55 + slot.seedX * 0.65);

      const dx = ox + shiftX;
      const dy = oy + sy;
      ctx.drawImage(img, 0, sy, LOGICAL_WIDTH, sh, dx, dy, LOGICAL_WIDTH, sh);

      ctx.fillStyle = sign > 0 ? C_CYAN : C_VERMILION;
      ctx.fillRect(dx, dy, LOGICAL_WIDTH, 2);
      ctx.fillStyle = sign > 0 ? C_VERMILION : C_CYAN;
      ctx.fillRect(dx, dy + sh - 2, LOGICAL_WIDTH, 2);
    }
    ctx.restore();
  }

  _renderActToContext(ctx, actNum, t) {
    if (actNum === 1) this._drawAct1(ctx, t);
    else if (actNum === 2) this._drawAct2(ctx, t);
    else if (actNum === 3) this._drawAct3(ctx, t);
    else if (actNum === 4) this._drawAct4(ctx, t);
    else if (actNum === 5) this._drawAct5(ctx, t);
    else this._drawAct6(ctx, t);
  }

  draw(ctx) {
    if (!this.active || !ctx) return;

    const t = this.tick;
    const act = this.getAct(t);

    // Seamless Act 6 final dissolve + curtain retraction during 19.2s..20.0s (ticks 1152..1200)
    const wipeT = t >= 1152 ? clamp01((t - 1152) / 48) : 0;
    const curtainEase = easeInOutCubic(wipeT);
    const overlayAlpha = 1 - curtainEase;

    ctx.save();
    if (act === 6) {
      ctx.globalAlpha = overlayAlpha;
    }
    this._renderActToContext(ctx, act, t);
    ctx.restore();

    if (overlayAlpha <= 0.01) return;

    this._drawLetterboxChrome(ctx, act, t, curtainEase, overlayAlpha);
  }

  _drawLetterboxChrome(ctx, act, t, curtainEase, overlayAlpha) {
    const barOffset = LETTERBOX_H * curtainEase;
    const topY = -barOffset;
    const botY = LOGICAL_HEIGHT - LETTERBOX_H + barOffset;

    ctx.save();
    ctx.globalAlpha = overlayAlpha;

    // 2.39:1 Theatrical #09090C Top & Bottom Bars
    ctx.fillStyle = C_CINEMA_BAR;
    ctx.fillRect(0, topY, LOGICAL_WIDTH, LETTERBOX_H);
    ctx.fillRect(0, botY, LOGICAL_WIDTH, LETTERBOX_H);

    // Ultra-thin 2px vermilion timeline scrubber along top seam of bottom bar
    const progress = clamp01(t / INTRO_TOTAL_TICKS);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, botY, LOGICAL_WIDTH, 2);
    ctx.fillStyle = C_VERMILION;
    ctx.fillRect(0, botY, LOGICAL_WIDTH * progress, 2);

    // Cinema-tracked Hinglish subtitle with smooth 0.25s fade-in/out per act
    const subtitle = ACT_SUBTITLES[act] || '';
    if (subtitle) {
      const subAlpha = this._computeSubtitleAlpha(act, t);
      if (subAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha *= subAlpha;
        ctx.font = '700 15.5px "Space Grotesk", "JetBrains Mono", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const subY = botY + LETTERBOX_H * 0.54;
        ctx.fillStyle = '#000000';
        ctx.fillText(subtitle, LOGICAL_WIDTH * 0.5 + 1.5, subY + 1.5);
        ctx.fillStyle = C_WHITE;
        ctx.fillText(subtitle, LOGICAL_WIDTH * 0.5, subY);
        ctx.restore();
      }
    }

    // Fallback [ SKIP >> ] button in top bar only if DOM #btn-intro-skip isn't actively visible
    const domSkipEl = typeof document !== 'undefined' ? document.getElementById('btn-intro-skip') : null;
    const domSkipVisible = Boolean(domSkipEl && domSkipEl.isConnected && !domSkipEl.classList.contains('hidden'));
    if (!domSkipVisible) {
      const bx = LOGICAL_WIDTH - 108;
      const by = topY + 10;
      drawPaperBox(ctx, bx, by, 92, 34, C_AMBER, C_INK, 2.5, 3, 3);
      ctx.fillStyle = C_INK;
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SKIP >>', bx + 46, by + 18);
    }

    ctx.restore();
  }

  _computeSubtitleAlpha(act, t) {
    const bounds = [
      [0, ACT_BOUNDS.ACT1_END],
      [ACT_BOUNDS.ACT1_END, ACT_BOUNDS.ACT2_END],
      [ACT_BOUNDS.ACT2_END, ACT_BOUNDS.ACT3_END],
      [ACT_BOUNDS.ACT3_END, ACT_BOUNDS.ACT4_END],
      [ACT_BOUNDS.ACT4_END, ACT_BOUNDS.ACT5_END],
      [ACT_BOUNDS.ACT5_END, ACT_BOUNDS.ACT6_END],
    ];
    const [start, end] = bounds[act - 1];
    const fadeTicks = 15; // 0.25s
    const fadeIn = clamp01((t - start) / fadeTicks);
    const fadeOut = clamp01((end - t) / fadeTicks);
    return Math.min(fadeIn, fadeOut);
  }

  _drawAct1(ctx, t) {
    const dur = ACT_BOUNDS.ACT1_END;
    const p = t / dur;

    ctx.fillStyle = C_CINEMA_BAR;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Slow ominous dolly push-in (1.09 -> 1.18) toward face & glowing phone
    const pushEase = easeInOutCubic(p);
    const cam = {
      scale: lerp(1.09, 1.18, pushEase),
      panX: lerp(4, -6, pushEase),
      panY: lerp(4, 5, pushEase),
      breathe: 1,
      shakeAmp: t >= 189 && t < 198 ? (198 - t) * 0.45 : 0,
    };
    this.renderPanelWithCamera(ctx, 1, t, cam);

    // Accelerating horizontal micro-glitches during final 0.45s (ticks 201..227)
    if (t >= 201) {
      const gp = (t - 201) / (dur - 201);
      const glitchPulse = Math.abs(Math.sin(t * (0.9 + gp * 1.4)));
      this._drawGlitchSlices(ctx, 1, t, cam, (3 + gp * 9) * glitchPulse, 4);
    }

    // Flickering warm phone screen-glow wash over hands & tired face
    const flicker = 0.24 + 0.08 * Math.sin(t * 0.43) + 0.05 * Math.cos(t * 0.89);
    const glowX = lerp(588, 594, pushEase);
    const glowY = lerp(294, 298, pushEase);
    const glowGrad = ctx.createRadialGradient(glowX, glowY, 12, glowX, glowY, 165);
    glowGrad.addColorStop(0, `rgba(255, 240, 185, ${flicker})`);
    glowGrad.addColorStop(0.55, `rgba(255, 214, 120, ${flicker * 0.38})`);
    glowGrad.addColorStop(1, 'rgba(255, 214, 120, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Pre-allocated dust motes drifting across bedroom light cone (slots 0..15)
    for (let i = 0; i < 16; i++) {
      const s = PARTICLE_SLOTS[i];
      const mx = 220 + ((s.seedX * 520 + t * s.speed * 0.35) % 520);
      const my = 96 + s.seedY * 320 - ((t * s.speed * 0.22) % 60);
      const ma = 0.22 + 0.18 * Math.sin(t * 0.09 + s.phase);
      ctx.fillStyle = `rgba(255, 242, 200, ${ma})`;
      ctx.beginPath();
      ctx.arc(mx, my, s.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Top-left safe-frame: blinking 02:14 AM + flashing crimson 2% battery pill
    ctx.save();
    drawPaperBox(ctx, 22, 68, 178, 34, C_CINEMA_BAR, C_INK, 2.5, 3, 4);
    const colonOn = Math.floor(t / 18) % 2 === 0;
    ctx.fillStyle = C_GREEN_LIGHT;
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(colonOn ? '02:14 AM' : '02 14 AM', 33, 86);

    const battOn = Math.floor(t / 12) % 2 === 0;
    const battCol = battOn ? C_VERMILION : '#7F1D1D';
    ctx.strokeStyle = battCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(126, 78, 24, 13);
    ctx.fillStyle = battCol;
    ctx.fillRect(150, 81, 3, 7);
    ctx.fillRect(129, 81, 4, 7);
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.fillText('2%', 160, 86);
    ctx.restore();

    // At 1.1s (tick 66), Paper-Ink FREE GTA 6 popup springs cleanly into dark right space
    if (t >= 66) {
      const popP = easeOutBack(clamp01((t - 66) / 18));
      const popX = 796;
      const popY = 232;
      ctx.save();
      ctx.translate(popX, popY);
      ctx.scale(popP, popP);

      drawPaperBox(ctx, -112, -84, 224, 168, C_WHITE, C_INK, 3.5, 6, 6);
      ctx.fillStyle = C_GREEN;
      ctx.fillRect(-109, -81, 218, 34);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FREE GTA 6 (1.4 MB)', 0, -64);

      ctx.fillStyle = C_AMBER;
      drawPaperBox(ctx, -64, -38, 128, 22, C_AMBER, C_INK, 2, 2, 4);
      ctx.fillStyle = C_INK;
      ctx.font = '800 10.5px "JetBrains Mono", monospace';
      ctx.fillText('100% VIRUS FREE ✓', 0, -27);

      // Pulsing DOWNLOAD NOW button
      const clicked = t >= 189;
      const pulse = clicked ? (t < 198 ? 0.94 : 1) : 1 + 0.03 * Math.sin(t * 0.28);
      const btnOff = clicked && t < 199 ? 2.5 : 0;
      ctx.save();
      ctx.translate(0, 18);
      ctx.scale(pulse, pulse);
      drawPaperBox(
        ctx,
        -88 + btnOff,
        -22 + btnOff,
        176,
        44,
        clicked && t < 196 ? C_AMBER : C_GREEN_LIGHT,
        C_INK,
        3,
        clicked ? 2 : 5,
        6
      );
      ctx.fillStyle = C_INK;
      ctx.font = '900 13.5px "Space Grotesk", "JetBrains Mono", sans-serif';
      ctx.fillText('DOWNLOAD NOW', btnOff, btnOff);
      ctx.restore();

      ctx.fillStyle = '#52525B';
      ctx.font = '700 8.8px "JetBrains Mono", monospace';
      ctx.fillText('T&C: BP & Aatma Non-Refundable', 0, 62);

      // Crisp click ripple ring after 3.15s slam (ticks 189..222)
      if (t >= 189 && t < 224) {
        const rp = (t - 189) / 35;
        ctx.strokeStyle = `rgba(240, 68, 56, ${1 - rp})`;
        ctx.lineWidth = 3.2 * (1 - rp);
        ctx.beginPath();
        ctx.arc(0, 18, 16 + rp * 86, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Smooth cubic Bezier cursor glide from 2.4s (144) -> hover 2.9s (174) -> slam 3.15s (189)
      if (t >= 144) {
        const targetX = popX + 46;
        const targetY = popY + 26;
        let curX = targetX;
        let curY = targetY;
        if (t < 174) {
          const u = easeInOutCubic((t - 144) / 30);
          const p0 = { x: 928, y: 422 };
          const p1 = { x: 868, y: 392 };
          const p2 = { x: 855, y: 274 };
          const p3 = { x: targetX, y: targetY };
          const iu = 1 - u;
          curX = iu * iu * iu * p0.x + 3 * iu * iu * u * p1.x + 3 * iu * u * u * p2.x + u * u * u * p3.x;
          curY = iu * iu * iu * p0.y + 3 * iu * iu * u * p1.y + 3 * iu * u * u * p2.y + u * u * u * p3.y;
        } else if (t < 189) {
          curX = targetX + Math.sin(t * 0.85) * 1.1;
          curY = targetY + Math.cos(t * 0.7) * 0.8;
        } else {
          curX = targetX + 2;
          curY = targetY + 3;
        }
        const curScale = t >= 189 && t < 199 ? 1.02 : 1.32;
        drawCursorArrow(ctx, curX, curY, curScale);
      }
    }

    // 0.45s fade-in from pure cinema black (ticks 0..27)
    if (t < 27) {
      ctx.fillStyle = `rgba(9, 9, 12, ${1 - easeInOutCubic(t / 27)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }

  _drawAct2(ctx, t) {
    const start = ACT_BOUNDS.ACT1_END;
    const local = t - start; // 0..215
    const p = local / (ACT_BOUNDS.ACT2_END - start);

    ctx.fillStyle = C_NOIR_BG;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // High-energy zoom surge (1.09 -> 1.24 with easeInQuart ramp) + Dutch tilt (0 -> -2.4 deg) + trauma shake
    const surge = easeInQuart(p);
    const snapDecay = local < 22 ? (22 - local) / 22 : 0;
    const endDecay = local > 175 ? (local - 175) / 40 : 0;
    const cam = {
      scale: lerp(1.09, 1.24, lerp(p * 0.45, surge, 0.72)),
      panX: lerp(-4, -14, p),
      panY: lerp(2, -4, p),
      rotDeg: lerp(0, -2.4, easeInOutCubic(p)),
      breathe: 1.2,
      shakeAmp: snapDecay * 11 + endDecay * 7 + 1.6,
    };

    this.renderPanelWithCamera(ctx, 2, t, cam);

    // Violent snap glitch in + rhythmic RGB horizontal slice tears
    const glitchWindow =
      local < 18
        ? (1 - local / 18) * 14
        : (local >= 34 && local <= 46) || (local >= 76 && local <= 88) || (local >= 118 && local <= 130)
          ? 8
          : local >= 170
            ? lerp(4, 11, (local - 170) / 46)
            : 0;
    if (glitchWindow > 0) {
      this._drawGlitchSlices(ctx, 2, t, cam, glitchWindow, 5);
    }

    // 24 deterministic ink & cyan spark vortex embers spiraling toward cracked phone core
    ctx.save();
    const { ox, oy } = this._applyCameraTransform(ctx, t, cam);
    const coreX = ox + 655;
    const coreY = oy + 240;
    for (let i = 0; i < 24; i++) {
      const s = PARTICLE_SLOTS[i];
      const cycle = (p * s.speed * 1.45 + s.seedX) % 1;
      const dist = (1 - cycle) * (95 + s.orbitR * 280);
      const theta = s.angle + cycle * 6.8 + local * 0.08 * s.speed;
      const px = coreX + Math.cos(theta) * dist;
      const py = coreY + Math.sin(theta) * dist * 0.72;
      const alpha = clamp01(Math.sin(cycle * Math.PI) * 1.15);
      ctx.fillStyle = s.isCyan ? `rgba(0, 216, 255, ${alpha})` : `rgba(17, 17, 17, ${alpha})`;
      ctx.strokeStyle = s.isCyan ? C_INK : C_VERMILION;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, s.size * (1.15 - cycle * 0.45), 0, Math.PI * 2);
      ctx.fill();
      if (!s.isCyan) ctx.stroke();
    }
    ctx.restore();

    // Three staccato tilted Paper-Ink crimson alerts along top/left margins (ticks 264, 306, 348 -> local 36, 78, 120)
    const stamps = [
      { at: 36, x: 132, y: 92, deg: -3.2, tag: 'ALERT // 01', text: 'SOUL_UPLOAD.EXE' },
      { at: 78, x: 146, y: 152, deg: 2.1, tag: 'LINKED // BP', text: 'BP_ENGINE_CONNECTED' },
      { at: 120, x: 136, y: 212, deg: -1.8, tag: 'FATAL // 00', text: 'GOODBYE, GUDDU' },
    ];
    for (const st of stamps) {
      if (local >= st.at) {
        const sp = easeOutBack(clamp01((local - st.at) / 11));
        ctx.save();
        ctx.translate(st.x, st.y);
        ctx.rotate(degToRad(st.deg));
        ctx.scale(sp, sp);
        drawPaperBox(ctx, -104, -22, 208, 44, C_WHITE, C_INK, 3, 4, 4);
        ctx.fillStyle = C_VERMILION;
        ctx.fillRect(-101, -19, 202, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.tag, -93, -11);
        ctx.fillStyle = C_INK;
        ctx.font = '900 12.5px "JetBrains Mono", monospace';
        ctx.fillText(st.text, -93, 11);
        ctx.restore();
      }
    }

    // 7.25s (local >= 207): 2-tick blinding pure white comic crunch flash bridging into Act 3
    if (local >= 207) {
      const ft = clamp01((local - 207) / 8);
      const flashAlpha = local < 209 ? 1 : lerp(0.92, 1, ft);
      ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }

  _drawAct3(ctx, t) {
    const start = ACT_BOUNDS.ACT2_END;
    const local = t - start; // 0..191
    const p = local / (ACT_BOUNDS.ACT3_END - start);

    ctx.fillStyle = C_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Cushioned vertical drop bounce on entry -> slow unsettling dolly pull-back (1.18 -> 1.09)
    const bounceP = clamp01(local / 24);
    const dropBounce = -14 * (1 - easeOutBack(bounceP));
    const cam = {
      scale: lerp(1.18, 1.09, easeInOutCubic(p)),
      panX: lerp(-2, 4, p),
      panY: lerp(-28, -22, easeInOutCubic(p)) + dropBounce,
      breathe: 0.75,
    };
    this.renderPanelWithCamera(ctx, 3, t, cam);

    // Subtle floating paper dust motes + live glowing ECG heartbeat pulse across artwork wave
    ctx.save();
    const { ox, oy } = this._applyCameraTransform(ctx, t, cam);

    for (let i = 0; i < 18; i++) {
      const s = PARTICLE_SLOTS[i];
      const dx = ox + ((s.seedX * 920 + t * 0.28 * s.speed) % 920);
      const dy = oy + 70 + s.seedY * 360 + Math.sin(t * 0.04 + s.phase) * 8;
      ctx.fillStyle = `rgba(30, 29, 26, ${0.14 + 0.08 * Math.sin(t * 0.07 + s.phase)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, s.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing red ECG tracer synchronized over the right-side drawn ECG wave (x: 525..930, baseline y: 243)
    const sweepPeriod = 60; // matches bp_thump_fast 60-tick interval (t = 480, 540, 600)
    const sweepU = ((local + 46) % sweepPeriod) / sweepPeriod;
    const sampleEcgY = (x) => {
      if (x > 612 && x < 640) return 243 - Math.sin(((x - 612) / 28) * Math.PI) * 52;
      if (x >= 640 && x < 668) return 243 + Math.sin(((x - 640) / 28) * Math.PI) * 44;
      if (x > 668 && x < 692) return 243 - Math.sin(((x - 668) / 24) * Math.PI) * 112;
      if (x > 840 && x < 878) return 243 - Math.sin(((x - 840) / 38) * Math.PI) * 124;
      return 243 + Math.sin(x * 0.06) * 2;
    };

    const headX = lerp(526, 922, sweepU);
    const tailX = Math.max(526, headX - 96);
    ctx.strokeStyle = 'rgba(240, 68, 56, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let sx = tailX; sx <= headX; sx += 4) {
      const px = ox + sx;
      const py = oy + sampleEcgY(sx);
      if (sx === tailX) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    const dotX = ox + headX;
    const dotY = oy + sampleEcgY(headX);
    ctx.fillStyle = 'rgba(240, 68, 56, 0.34)';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C_VERMILION;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // At 8.2s (local >= 48): clean typewriter ink stamp in upper-right sky
    if (local >= 48) {
      const str = 'WELCOME, GUDDU.';
      const chars = Math.min(str.length, Math.floor((local - 48) / 2.2) + 1);
      const boxPop = easeOutBack(clamp01((local - 48) / 10));
      ctx.save();
      ctx.translate(744, 92);
      ctx.scale(boxPop, boxPop);
      drawPaperBox(ctx, -148, -21, 296, 42, C_WHITE, C_INK, 3.2, 5, 4);
      ctx.fillStyle = C_INK;
      ctx.font = '900 22px "Space Grotesk", "JetBrains Mono", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(str.slice(0, chars), 0, 1);
      ctx.restore();
    }

    // White incoming flash melts cleanly over first 0.35s (ticks 0..21)
    if (local < 21) {
      ctx.fillStyle = `rgba(255, 255, 255, ${1 - easeOutExpo(local / 21)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }

  _drawAct4(ctx, t) {
    const start = ACT_BOUNDS.ACT3_END;
    const local = t - start; // 0..191
    const p = local / (ACT_BOUNDS.ACT4_END - start);

    ctx.fillStyle = C_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 0.22s horizontal whip-pan (local 0..13) sweeping Act 3 off-left as Act 4 glides in
    const whipTicks = 13;
    const whipP = local < whipTicks ? easeOutExpo(local / whipTicks) : 1;

    if (local < whipTicks) {
      const act3EndCam = { scale: 1.09, panX: 4, panY: -22, breathe: 0, whipOffsetX: -LOGICAL_WIDTH * whipP };
      this.renderPanelWithCamera(ctx, 3, start, act3EndCam);
    }

    // Hopeful dolly pan creeping rightward (1.09 -> 1.16) toward glowing Green Exit Door
    const cam = {
      scale: lerp(1.09, 1.16, easeInOutCubic(p)),
      panX: lerp(6, -10, easeInOutCubic(p)),
      panY: lerp(2, 0, p),
      breathe: 0.7,
      whipOffsetX: LOGICAL_WIDTH * (1 - whipP),
    };
    this.renderPanelWithCamera(ctx, 4, t, cam);

    // Crisp comic horizontal motion-streak lines during 0.22s whip-pan
    if (local < whipTicks) {
      const streakAlpha = 0.72 * (1 - local / whipTicks);
      ctx.save();
      ctx.globalAlpha = streakAlpha;
      for (let i = 0; i < 10; i++) {
        const s = PARTICLE_SLOTS[i + 6];
        const sy = 76 + s.seedY * 370;
        const sw = 180 + s.seedX * 260;
        const sx = LOGICAL_WIDTH * (1 - whipP) - sw * 0.4 + s.phase * 30;
        ctx.fillStyle = i % 3 === 0 ? C_PAPER : C_INK;
        ctx.fillRect(sx, sy, sw, i % 2 === 0 ? 3 : 2);
      }
      ctx.restore();
    }

    // Animated golden sparkle diamonds along the diagonal mustard spotlight beam
    ctx.save();
    const { ox, oy } = this._applyCameraTransform(ctx, t, cam);
    for (let i = 0; i < 8; i++) {
      const s = PARTICLE_SLOTS[i + 20];
      const spX = ox + 635 + s.seedX * 225;
      const spY = oy + 122 + s.seedY * 290 + Math.sin(t * 0.05 + s.phase) * 7;
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.14 * s.speed + s.phase);
      const radius = 3.5 + pulse * 6.5;
      ctx.globalAlpha = clamp01(0.35 + pulse * 0.65) * whipP;
      drawSparkleDiamond(ctx, spX, spY, radius, i % 2 === 0 ? C_AMBER : C_WHITE);
    }

    // Warm floating Paper-Ink tag hovering above the Green Door
    if (local >= 10) {
      const tagIn = easeOutBack(clamp01((local - 10) / 14));
      const bobY = Math.sin(t * 0.09) * 3.5;
      const tagX = ox + 738;
      const tagY = oy + 144 + bobY;
      ctx.save();
      ctx.globalAlpha = clamp01((local - 10) / 10);
      ctx.translate(tagX, tagY);
      ctx.scale(tagIn, tagIn);
      drawPaperBox(ctx, -112, -17, 224, 34, C_AMBER, C_INK, 2.8, 4, 4);
      ctx.fillStyle = C_INK;
      ctx.font = '900 11.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HOME · CHAI GARAM HAI', 0, 1);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawAct5(ctx, t) {
    const start = ACT_BOUNDS.ACT4_END;
    const local = t - start; // 0..215

    // 0.10s (ticks 0..5) sudden dead-stop beat holding shocked cut before 2-frame inverted flash
    if (local < 6) {
      this.renderPanelWithCamera(ctx, 4, start, {
        scale: 1.16,
        panX: -10,
        panY: 0,
        breathe: 0,
      });
      ctx.fillStyle = 'rgba(17, 17, 17, 0.28)';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      return;
    }

    // Explosive recoil zoom punch (1.30 -> 1.09 via easeOutExpo) + heavy decaying screen shake
    const recoilT = clamp01((local - 6) / 36);
    const recoilScale = lerp(1.3, 1.09, easeOutExpo(recoilT));
    const cam = {
      scale: recoilScale + lerp(0, 0.04, clamp01((local - 36) / 180)),
      panX: 0,
      panY: 2,
      breathe: 0.9,
      shakeAmp: local < 56 ? 13 * Math.exp(-(local - 6) * 0.085) : 0,
    };

    ctx.fillStyle = C_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    this.renderPanelWithCamera(ctx, 5, t, cam);

    // Animated radial ink speedlines pulsing near outer borders only (center sharp & clear)
    ctx.save();
    const cx = 468;
    const cy = 272;
    const rayCount = 22;
    for (let i = 0; i < rayCount; i++) {
      const ang = (i / rayCount) * Math.PI * 2 + Math.sin(t * 0.11 + i) * 0.025;
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.25 + i * 1.9);
      const rIn = 320 + pulse * 55;
      const rOut = 580;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(240, 68, 56, 0.45)' : 'rgba(17, 17, 17, 0.55)';
      ctx.lineWidth = 2 + (i % 2) * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
      ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
      ctx.stroke();
    }
    ctx.restore();

    // Border anger specks (slots 24..35)
    for (let i = 24; i < PARTICLE_COUNT; i++) {
      const s = PARTICLE_SLOTS[i];
      const angle = s.angle + t * 0.015;
      const r = 275 + ((t * 2.2 * s.speed + s.orbitR * 180) % 210);
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r * 0.72;
      ctx.fillStyle = i % 2 === 0 ? C_INK : C_VERMILION;
      ctx.fillRect(px, py, s.size * 1.4, s.size * 1.4);
    }

    // Flashing vermilion telemetry pill near top-center (below 54px top bar)
    const pillPulse = Math.floor(t / 10) % 2 === 0;
    const pillScale = local < 20 ? easeOutBack(clamp01((local - 6) / 12)) : 1;
    ctx.save();
    ctx.translate(480, 82);
    ctx.scale(pillScale, pillScale);
    drawPaperBox(
      ctx,
      -156,
      -17,
      312,
      34,
      pillPulse ? C_VERMILION : C_INK,
      C_INK,
      3,
      4,
      4
    );
    ctx.fillStyle = pillPulse ? C_WHITE : C_AMBER;
    ctx.font = '900 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BP: 210/130 · RAGE ENGINE CHARGING', 0, 1);
    ctx.restore();

    // 2-frame inverted high-contrast comic impact flash (local 6..7) + quick crisp decay (8..11)
    if (local === 6) {
      ctx.fillStyle = C_INK;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = C_WHITE;
      ctx.fillRect(36, 70, LOGICAL_WIDTH - 72, LOGICAL_HEIGHT - 140);
    } else if (local === 7) {
      ctx.fillStyle = C_WHITE;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    } else if (local <= 12) {
      ctx.fillStyle = `rgba(255, 253, 248, ${0.5 * (1 - (local - 7) / 5)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // At 15.2s (local >= 84, global 912): vermilion-and-ink slam cleanly above bottom bar
    if (local >= 84) {
      const stP = easeOutBack(clamp01((local - 84) / 14));
      const microShakeY = local < 96 ? Math.sin((local - 84) * 2.1) * (96 - local) * 0.25 : 0;
      ctx.save();
      ctx.translate(480, 444 + microShakeY);
      ctx.scale(stP, stP);
      drawPaperBox(ctx, -234, -22, 468, 44, C_VERMILION, C_INK, 3.5, 5, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 18.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ITNA AASAAN THODI HAI, BHAI.', 0, 1);
      ctx.restore();
    }
  }

  _drawAct6(ctx, t) {
    const start = ACT_BOUNDS.ACT5_END;
    const local = t - start; // 0..156
    const p = local / (ACT_BOUNDS.ACT6_END - start);

    ctx.fillStyle = C_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Smooth settle (scale 1.16 -> 1.10) with panY lifting angry Guddu cleanly above bottom bar
    const settleP = easeOutExpo(clamp01(local / 42));
    const cam = {
      scale: lerp(1.16, 1.10, settleP),
      panX: lerp(-2, 2, settleP),
      panY: lerp(-22, -27, settleP),
      breathe: 0.45,
      shakeAmp: local >= 8 && local < 22 ? (22 - local) * 0.45 : 0,
    };
    this.renderPanelWithCamera(ctx, 6, t, cam);

    // Explosive ink-droplet burst particles radiating from center on title slam
    if (local >= 6) {
      const bp = clamp01((local - 6) / 68);
      const burstEase = easeOutExpo(bp);
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const s = PARTICLE_SLOTS[i];
        const dist = (38 + s.orbitR * 235) * burstEase;
        const px = 480 + Math.cos(s.angle) * dist;
        const py = 248 + Math.sin(s.angle) * dist * 0.56;
        const alpha = 1 - easeInOutCubic(p);
        if (alpha <= 0.02) continue;
        ctx.fillStyle = i % 3 === 0 ? `rgba(240, 68, 56, ${alpha})` : `rgba(17, 17, 17, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, s.size * 1.45 * (1 - bp * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hero Paper-Ink KALESH title slam in wide open center graph-paper canvas
    const slamP = easeOutBack(clamp01((local - 4) / 16));
    if (local >= 4) {
      ctx.save();
      ctx.translate(480, 248);
      ctx.scale(slamP, slamP);

      ctx.save();
      ctx.rotate(-0.022);
      drawPaperBox(ctx, -182, -52, 364, 102, C_AMBER, C_INK, 5.5, 9, 4);

      ctx.font = '900 72px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C_VERMILION;
      ctx.fillText('KALESH', 4, 5);
      ctx.fillStyle = C_INK;
      ctx.fillText('KALESH', 0, 1);
      ctx.restore();

      // Sharp sub-tag TRUST NOBODY
      if (local >= 14) {
        const tagP = easeOutBack(clamp01((local - 14) / 12));
        ctx.save();
        ctx.translate(0, 74);
        ctx.scale(tagP, tagP);
        drawPaperBox(ctx, -104, -17, 208, 34, C_INK, C_INK, 2.5, 4, 3);
        ctx.fillStyle = C_AMBER;
        ctx.font = '900 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TRUST NOBODY', 0, 1);
        ctx.restore();
      }

      ctx.restore();
    }

    // Crisp 0.15s (9 ticks) white comic flash on entry
    if (local < 9) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * (1 - local / 9)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }
}
