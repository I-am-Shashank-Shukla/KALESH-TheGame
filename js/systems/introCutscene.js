import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config.js';

export const INTRO_TOTAL_TICKS = 1080; // 18.0s @ 60Hz deterministic
export const INTRO_FPS = 60;
const LETTERBOX_H = 54; // 2.39:1 widescreen bar height inside 960x540

const ACT_BOUNDS = Object.freeze({
  ACT1_END: 210, // 3.5s
  ACT2_END: 408, // 6.8s
  ACT3_END: 588, // 9.8s
  ACT4_END: 768, // 12.8s
  ACT5_END: 948, // 15.8s
  ACT6_END: 1080, // 18.0s
});

const C_NOIR_BG = '#0E0E12';
const C_PAPER = '#F2EEE4';
const C_WHITE = '#FFFDF8';
const C_INK = '#111111';
const C_VERMILION = '#F04438';
const C_GREEN = '#16A34A';
const C_GREEN_LIGHT = '#22C55E';
const C_AMBER = '#FFD60A';

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * clamp01(t);
}

function easeOutCubic(t) {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInOutCubic(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function easeOutBack(t) {
  const u = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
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

function drawGraphArena(ctx, floorY = 408) {
  ctx.fillStyle = C_PAPER;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Subtle deterministic paper-ink grid matching main renderer
  ctx.strokeStyle = 'rgba(30, 29, 26, 0.085)';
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

  // Solid Paper-Ink ground slab
  ctx.fillStyle = '#E6DFCF';
  ctx.fillRect(0, floorY, LOGICAL_WIDTH, LOGICAL_HEIGHT - floorY);
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, floorY);
  ctx.lineTo(LOGICAL_WIDTH, floorY);
  ctx.stroke();
}

function drawGuddu(ctx, cx, bottomY, {
  size = 44,
  squashX = 1,
  squashY = 1,
  eyeOffsetX = 0,
  eyeOffsetY = 0,
  blink = false,
  happy = false,
  shocked = false,
  brows = false,
  browDrop = 0,
  browShake = 0,
} = {}) {
  const w = size * squashX;
  const h = size * squashY;
  const x = cx - w * 0.5;
  const y = bottomY - h;

  ctx.save();
  // Ground offset shadow
  ctx.fillStyle = C_INK;
  drawRoundedRectPath(ctx, x + 4, y + 4, w, h, 8);
  ctx.fill();

  // Red square Guddu body
  ctx.fillStyle = C_VERMILION;
  drawRoundedRectPath(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 3.6;
  drawRoundedRectPath(ctx, x, y, w, h, 8);
  ctx.stroke();

  const lx = cx - w * 0.21;
  const rx = cx + w * 0.21;
  const ey = y + h * 0.42;

  if (blink) {
    ctx.strokeStyle = C_INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(lx - 4, ey);
    ctx.lineTo(lx + 4, ey);
    ctx.moveTo(rx - 4, ey);
    ctx.lineTo(rx + 4, ey);
    ctx.stroke();
  } else {
    const eyeR = shocked ? size * 0.145 : size * 0.125;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = C_INK;
    ctx.lineWidth = 2.2;
    for (const ex of [lx, rx]) {
      ctx.beginPath();
      ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const pr = shocked ? size * 0.042 : size * 0.055;
      ctx.fillStyle = C_INK;
      ctx.beginPath();
      ctx.arc(ex + eyeOffsetX, ey + eyeOffsetY, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
    }
  }

  // Mouth expression
  const my = y + h * 0.72;
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (brows) {
    // Angry grimace
    ctx.moveTo(cx - w * 0.18, my + 2);
    ctx.quadraticCurveTo(cx, my - 4, cx + w * 0.18, my + 2);
  } else if (shocked) {
    ctx.ellipse(cx, my, 4.5, 5.8, 0, 0, Math.PI * 2);
  } else if (happy) {
    ctx.arc(cx, my - 2, w * 0.15, 0.12 * Math.PI, 0.88 * Math.PI);
  } else {
    // Nervous slight line
    ctx.moveTo(cx - w * 0.12, my);
    ctx.quadraticCurveTo(cx, my + 2, cx + w * 0.12, my - 1);
  }
  ctx.stroke();

  // Iconic thick V angry eyebrows
  if (brows) {
    const by = y + h * 0.25 + browDrop + browShake;
    ctx.strokeStyle = C_INK;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(lx - 7, by - 5);
    ctx.lineTo(lx + 6, by + 2);
    ctx.moveTo(rx + 7, by - 5);
    ctx.lineTo(rx - 6, by + 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawExitDoor(ctx, cx, bottomY, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  const dw = 50;
  const dh = 76;
  const x = cx - dw * 0.5;
  const y = bottomY - dh;

  ctx.fillStyle = C_INK;
  ctx.fillRect(x + 4, y + 4, dw, dh);
  ctx.fillStyle = C_GREEN;
  ctx.fillRect(x, y, dw, dh);
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(x, y, dw, dh);

  // Inner arch panel & golden knob
  ctx.strokeStyle = '#064E3B';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 7, y + 9, dw - 14, dh - 14);
  ctx.fillStyle = C_AMBER;
  ctx.beginPath();
  ctx.arc(x + dw - 11, y + dh * 0.54, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C_INK;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = C_INK;
  ctx.font = '800 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, y - 8);
  ctx.restore();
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
  }

  start({ onComplete, onSkip } = {}) {
    if (typeof onComplete === 'function') this.onComplete = onComplete;
    if (typeof onSkip === 'function') this.onSkip = onSkip;
    this.active = true;
    this.tick = 0;
    this.completed = false;
    this.skipped = false;
    this._firedCues.clear();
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

  _playCueOnce(cueId, soundKey) {
    if (this._firedCues.has(cueId)) return;
    this._firedCues.add(cueId);
    this.audio?.play?.(soundKey);
  }

  _evaluateAudioCues(t) {
    if (t === 153) this._playCueOnce('act1_click', 'click');
    if (t === 210) this._playCueOnce('act2_sting', 'dramatic_serial_sting');
    if (t === 275) this._playCueOnce('act2_vortex', 'vortex_suck_in');
    if (t === 378) this._playCueOnce('act2_crush', 'eyebrow_slam_boom');
    if (t === 442) this._playCueOnce('act3_bonk1', 'bonk');
    if (t === 472) this._playCueOnce('act3_bonk2', 'bonk');
    if (t === 588) this._playCueOnce('act4_door', 'yaad_aya');
    if (t === 666) this._playCueOnce('act4_step1', 'cartoon_tiptoe');
    if (t === 690) this._playCueOnce('act4_step2', 'cartoon_tiptoe');
    if (t === 714) this._playCueOnce('act4_step3', 'cartoon_tiptoe');
    if (t === 738) this._playCueOnce('act4_step4', 'cartoon_tiptoe');
    if (t === 768) this._playCueOnce('act5_rip', 'fake_win_rip');
    if (t === 904) this._playCueOnce('act5_slam', 'eyebrow_slam_boom');
    if (t === 948) this._playCueOnce('act6_title', 'vine_boom');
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
    this.onSkip?.();
    return true;
  }

  draw(ctx) {
    if (!this.active || !ctx) return;

    const t = this.tick;
    const act = this.getAct(t);

    // Final 0.8s (ticks 1032..1080) fades title card cleanly into live LVL 01 beneath
    const wipeT = t >= 1032 ? clamp01((t - 1032) / 48) : 0;
    const overlayAlpha = 1 - easeInOutCubic(wipeT);

    ctx.save();
    if (act === 1) {
      this._drawAct1(ctx, t);
    } else if (act === 2) {
      this._drawAct2(ctx, t);
    } else if (act === 3) {
      this._drawAct3(ctx, t);
    } else if (act === 4) {
      this._drawAct4(ctx, t);
    } else if (act === 5) {
      this._drawAct5(ctx, t);
    } else {
      ctx.globalAlpha = overlayAlpha;
      this._drawAct6(ctx, t);
    }
    ctx.restore();

    // Widescreen 2.39:1 black cinema letterbox bars (slide off during final 0.8s)
    const barSlide = easeInOutCubic(wipeT);
    const barOffset = LETTERBOX_H * barSlide;
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, -barOffset, LOGICAL_WIDTH, LETTERBOX_H);
    ctx.fillRect(0, LOGICAL_HEIGHT - LETTERBOX_H + barOffset, LOGICAL_WIDTH, LETTERBOX_H);
    ctx.restore();
  }

  _drawAct1(ctx, t) {
    const p = t / ACT_BOUNDS.ACT1_END;
    ctx.fillStyle = C_NOIR_BG;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle noir vignette lines
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += 48) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
    }
    ctx.stroke();

    // Top-left 02:14 AM digital clock + blinking red 2% battery
    ctx.fillStyle = C_GREEN_LIGHT;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('02:14 AM', 26, 90);

    const battBlink = Math.floor(t / 14) % 2 === 0;
    ctx.strokeStyle = battBlink ? C_VERMILION : '#7F1D1D';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(128, 75, 28, 15);
    ctx.fillStyle = battBlink ? C_VERMILION : '#7F1D1D';
    ctx.fillRect(156, 79, 4, 7);
    ctx.fillRect(131, 78, 5, 9);
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.fillText('2%', 165, 87);

    // Smooth camera zoom 0.85 -> 1.08 onto phone
    const zoom = lerp(0.85, 1.08, easeOutCubic(p));
    ctx.save();
    ctx.translate(480, 274);
    ctx.scale(zoom, zoom);

    // Phone chassis
    drawPaperBox(ctx, -118, -172, 236, 344, '#1F2026', C_INK, 4, 8, 22);
    drawPaperBox(ctx, -104, -148, 208, 288, C_PAPER, C_INK, 3, 0, 10);
    // Home pill at bottom of bezel
    ctx.fillStyle = '#4B5563';
    drawRoundedRectPath(ctx, -28, 151, 56, 6, 3);
    ctx.fill();

    // Sketchy green bait popup pulsing inside screen
    const pulse = 1 + 0.025 * Math.sin(t * 0.22);
    ctx.save();
    ctx.scale(pulse, pulse);
    drawPaperBox(ctx, -88, -108, 176, 206, C_WHITE, C_INK, 3.2, 5, 8);
    ctx.fillStyle = C_GREEN;
    ctx.fillRect(-82, -102, 164, 34);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FREE GTA 6 (1.4 MB)', 0, -81);

    ctx.fillStyle = C_AMBER;
    drawPaperBox(ctx, -50, -56, 100, 24, C_AMBER, C_INK, 2, 2, 4);
    ctx.fillStyle = C_INK;
    ctx.font = '900 12px "JetBrains Mono", monospace';
    ctx.fillText('100% REAL ✓', 0, -40);

    // Button depresses on click at tick 153
    const clicked = t >= 153;
    const btnOff = clicked && t < 166 ? 3 : 0;
    drawPaperBox(ctx, -72 + btnOff, -14 + btnOff, 144, 48, C_GREEN_LIGHT, C_INK, 3, clicked ? 2 : 5, 6);
    ctx.fillStyle = C_INK;
    ctx.font = '900 13px "Space Grotesk", "JetBrains Mono", sans-serif';
    ctx.fillText('DOWNLOAD NOW', btnOff, 14 + btnOff);

    ctx.fillStyle = '#6B7280';
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.fillText('T&C: Click karne par tera BP', 0, 62);
    ctx.fillText('aur aatma humari.', 0, 74);

    if (t >= 153 && t <= 185) {
      const rp = (t - 153) / 32;
      ctx.strokeStyle = C_VERMILION;
      ctx.lineWidth = 3 * (1 - rp);
      ctx.beginPath();
      ctx.arc(0, 10, 18 + rp * 95, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cracks starting at tick 174 bridging into Act 2
    if (t >= 174) {
      const cp = clamp01((t - 174) / 36);
      ctx.strokeStyle = C_INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(-42 * cp, -64 * cp);
      ctx.moveTo(0, 10);
      ctx.lineTo(54 * cp, -48 * cp);
      ctx.moveTo(0, 10);
      ctx.lineTo(-34 * cp, 72 * cp);
      ctx.stroke();
    }
    ctx.restore();

    // Cursor glides in, pauses 0.3s (135..153), then clicks
    let curX = 135;
    let curY = 115;
    if (t < 135) {
      const mt = easeInOutCubic(t / 135);
      curX = lerp(135, 18, mt);
      curY = lerp(115, 16, mt);
    } else if (t < 153) {
      curX = 18 + Math.sin(t * 0.9) * 1.2;
      curY = 16;
    } else {
      curX = 18;
      curY = 18;
    }
    const cScale = t >= 153 && t < 163 ? 1.05 : 1.35;
    drawCursorArrow(ctx, curX, curY, cScale);
    ctx.restore();
  }

  _drawAct2(ctx, t) {
    const local = t - ACT_BOUNDS.ACT1_END; // 0..198
    const shakeAmp = local < 65 ? (1 - local / 65) * 9 : local > 155 ? 7 : 2;
    const sx = Math.sin(local * 1.9) * shakeAmp;
    const sy = Math.cos(local * 2.3) * shakeAmp * 0.7;

    ctx.fillStyle = C_NOIR_BG;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Plunge zoom into phone / vortex
    const plungeT = clamp01((local - 60) / 110);
    const camScale = local < 60 ? 1.08 : lerp(1.08, 2.5, plungeT * plungeT);

    ctx.save();
    ctx.translate(480 + sx, 270 + sy);
    ctx.scale(camScale, camScale);

    // Phone screen + cascading error modals before vortex engulfs
    if (local < 120) {
      drawPaperBox(ctx, -118, -172, 236, 344, '#1F2026', C_INK, 4, 8, 22);
      drawPaperBox(ctx, -104, -148, 208, 288, '#2B0909', C_INK, 3, 0, 10);

      const modals = [
        { at: 2, x: -135, y: -115, title: 'SYSTEM ALERT', body: 'SOUL_UPLOAD.EXE' },
        { at: 22, x: -75, y: -52, title: 'CRITICAL WARN', body: 'BP_ENGINE_CONNECTED' },
        { at: 42, x: -20, y: 12, title: 'FATAL ERROR', body: 'GOODBYE, GUDDU' },
      ];
      for (const m of modals) {
        if (local >= m.at) {
          const mt = easeOutBack(clamp01((local - m.at) / 14));
          ctx.save();
          ctx.translate(m.x + 95, m.y + 38);
          ctx.scale(mt, mt);
          drawPaperBox(ctx, -95, -38, 190, 76, C_WHITE, C_INK, 3, 5, 4);
          ctx.fillStyle = C_VERMILION;
          ctx.fillRect(-92, -35, 184, 22);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(m.title, -84, -20);
          ctx.fillStyle = C_INK;
          ctx.font = '900 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(m.body, 0, 14);
          ctx.restore();
        }
      }
    }

    // Ink Vortex suck-in (local 58..178)
    if (local >= 58 && local < 178) {
      const vt = clamp01((local - 58) / 115);
      const rot = local * 0.24;
      const rings = 9;
      for (let r = rings; r >= 1; r--) {
        const rad = (r / rings) * lerp(70, 320, vt);
        ctx.save();
        ctx.rotate(rot * (r % 2 === 0 ? 1 : -1.2));
        ctx.fillStyle = r % 2 === 0 ? C_VERMILION : C_INK;
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const wobble = i % 2 === 0 ? rad : rad * 0.82;
          const px = Math.cos(ang) * wobble;
          const py = Math.sin(ang) * wobble;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Panicked stick-figure boy yanked into center
      if (local < 168) {
        const orbitR = lerp(190, 2, vt * vt);
        const angle = local * 0.28;
        const bx = Math.cos(angle) * orbitR;
        const by = Math.sin(angle) * orbitR * 0.72;
        const bScale = lerp(1.1, 0.22, vt);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angle * 1.8);
        ctx.scale(bScale, bScale);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -22, 10, 0, Math.PI * 2);
        ctx.moveTo(0, -12);
        ctx.lineTo(0, 14);
        ctx.moveTo(0, -4);
        ctx.lineTo(-15, -16);
        ctx.moveTo(0, -4);
        ctx.lineTo(15, -16);
        ctx.moveTo(0, 14);
        ctx.lineTo(-10, 30);
        ctx.moveTo(0, 14);
        ctx.lineTo(10, 30);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Impact crush frame at local >= 168 (t >= 378) -> red square & comic flash into Act 3
    if (local >= 168) {
      const ft = clamp01((local - 168) / 30);
      ctx.fillStyle = `rgba(255, 253, 248, ${lerp(0.95, 1, ft)})`;
      ctx.fillRect(-LOGICAL_WIDTH, -LOGICAL_HEIGHT, LOGICAL_WIDTH * 2, LOGICAL_HEIGHT * 2);
      const sq = lerp(18, 22, easeOutBack(ft));
      drawPaperBox(ctx, -sq, -sq, sq * 2, sq * 2, C_VERMILION, C_INK, 2.5, 3, 5);
    }
    ctx.restore();
  }

  _drawAct3(ctx, t) {
    const local = t - ACT_BOUNDS.ACT2_END; // 0..180 (6.8s..9.8s)
    const floorY = 408;

    drawGraphArena(ctx, floorY);

    // Seamless incoming flash dissipation from Act 2
    if (local < 24) {
      ctx.fillStyle = `rgba(255, 253, 248, ${1 - local / 24})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // Guddu drop + 2 bounces (ticks 415..490 -> local 7..82)
    let gy = floorY;
    let sx = 1;
    let sy = 1;
    if (local < 34) {
      const p = clamp01(local / 34);
      gy = lerp(80, floorY, p * p);
    } else if (local < 44) {
      const sq = Math.sin(((local - 34) / 10) * Math.PI);
      sx = 1 + sq * 0.24;
      sy = 1 - sq * 0.22;
    } else if (local < 64) {
      const p = (local - 44) / 20;
      gy = floorY - Math.sin(p * Math.PI) * 52;
    } else if (local < 72) {
      const sq = Math.sin(((local - 64) / 8) * Math.PI);
      sx = 1 + sq * 0.14;
      sy = 1 - sq * 0.12;
    }

    let eyeOX = 0;
    if (local >= 95 && local < 122) eyeOX = -2.6;
    else if (local >= 124 && local < 152) eyeOX = 2.6;
    const blink = (local >= 158 && local <= 163) || (local >= 85 && local <= 88);

    drawGuddu(ctx, 250, gy, {
      size: 46,
      squashX: sx,
      squashY: sy,
      eyeOffsetX: eyeOX,
      blink,
      brows: false,
    });

    // Typewriter title text + dust puffs
    const str1 = 'WELCOME, GUDDU.';
    const str2 = 'BAHAR JAANA HAI? BAS GREEN DOOR TAK CHAL.';
    const c1 = Math.floor(clamp01((local - 45) / 36) * str1.length);
    const c2 = Math.floor(clamp01((local - 95) / 52) * str2.length);

    ctx.textAlign = 'center';
    if (c1 > 0) {
      ctx.fillStyle = C_INK;
      ctx.font = '900 32px "Space Grotesk", sans-serif';
      ctx.fillText(str1.slice(0, c1), 480, 148);
    }
    if (c2 > 0) {
      ctx.fillStyle = C_VERMILION;
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText(str2.slice(0, c2), 480, 190);
    }

    if (local >= 34 && local <= 52) {
      const dp = (local - 34) / 18;
      ctx.fillStyle = `rgba(30, 29, 26, ${0.35 * (1 - dp)})`;
      ctx.beginPath();
      ctx.arc(224 - dp * 18, floorY - 6, 7 + dp * 6, 0, Math.PI * 2);
      ctx.arc(276 + dp * 18, floorY - 6, 7 + dp * 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawAct4(ctx, t) {
    const local = t - ACT_BOUNDS.ACT3_END; // 0..180 (9.8s..12.8s)
    const floorY = 408;

    drawGraphArena(ctx, floorY);

    // Golden spotlight sweeping rightward
    const spotP = easeOutCubic(clamp01(local / 46));
    const spotX = lerp(420, 740, spotP);
    const grad = ctx.createRadialGradient(spotX, 260, 18, spotX, 340, 210);
    grad.addColorStop(0, 'rgba(255, 214, 10, 0.38)');
    grad.addColorStop(1, 'rgba(255, 214, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Floating Green EXIT Door descends onto floor
    const doorDrop = easeOutCubic(clamp01((local - 6) / 52));
    const doorY = lerp(190, floorY, doorDrop);
    drawExitDoor(ctx, 740, doorY, clamp01(local / 18));

    // Twinkling stars + warm HOME tag
    if (local >= 42) {
      const tagA = clamp01((local - 42) / 18);
      ctx.save();
      ctx.globalAlpha = tagA;
      drawPaperBox(ctx, 622, 240, 236, 30, C_AMBER, C_INK, 2.5, 3, 4);
      ctx.fillStyle = C_INK;
      ctx.font = '800 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HOME (CHAI THANDI HO RAHI HAI)', 740, 259);

      for (let i = 0; i < 4; i++) {
        const ang = local * 0.08 + i * 1.57;
        const sx = 740 + Math.cos(ang) * 56;
        const sy = 342 + Math.sin(ang * 1.5) * 28;
        const sr = 3.5 + Math.sin(local * 0.25 + i) * 1.8;
        ctx.fillStyle = C_AMBER;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1, sr), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Happy Guddu trots rightward from x=250 -> x=655
    const trotP = clamp01((local - 72) / 106);
    const gx = lerp(250, 655, trotP);
    const stepBob = local >= 72 ? Math.abs(Math.sin(local * 0.28)) * 7 : 0;

    drawGuddu(ctx, gx, floorY - stepBob, {
      size: 46,
      eyeOffsetX: 2.2,
      happy: local >= 40,
      brows: false,
    });
  }

  _drawAct5(ctx, t) {
    const local = t - ACT_BOUNDS.ACT4_END; // 0..180 (12.8s..15.8s)
    const floorY = 408;
    const gx = 655;

    // Camera tight push-in onto Guddu's face (ticks 835..888 -> local 67..120)
    const zoomP = easeInOutCubic(clamp01((local - 67) / 53));
    const camScale = lerp(1.0, 2.3, zoomP);
    const camX = lerp(LOGICAL_WIDTH * 0.5, gx, zoomP);
    const camY = lerp(LOGICAL_HEIGHT * 0.5, floorY - 24, zoomP);

    const slamShake = local >= 136 && local < 156 ? Math.sin(local * 2.4) * (156 - local) * 0.45 : 0;

    ctx.save();
    ctx.translate(LOGICAL_WIDTH * 0.5 + slamShake, LOGICAL_HEIGHT * 0.5 + slamShake * 0.6);
    ctx.scale(camScale, camScale);
    ctx.translate(-camX, -camY);

    drawGraphArena(ctx, floorY);

    // Jagged black ink spikes snapping straight out in front of Guddu (local >= 4)
    const spikeGrowth = easeOutBack(clamp01((local - 4) / 12));
    if (local >= 4) {
      const sh = 36 * spikeGrowth;
      ctx.fillStyle = C_INK;
      for (let i = 0; i < 4; i++) {
        const bx = 684 + i * 16;
        ctx.beginPath();
        ctx.moveTo(bx, floorY);
        ctx.lineTo(bx + 8, floorY - sh);
        ctx.lineTo(bx + 16, floorY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Giant mouse cursor grabs Green EXIT door & drags it upward off-screen (local 18..80)
    const grabP = easeInOutCubic(clamp01((local - 28) / 50));
    const doorY = lerp(floorY, -160, grabP);
    drawExitDoor(ctx, 740, doorY, 1);

    if (local >= 16 && local < 84) {
      const swoopIn = easeOutCubic(clamp01((local - 16) / 14));
      const curX = lerp(830, 746, swoopIn);
      const curY = local < 28 ? lerp(120, floorY - 56, swoopIn) : doorY - 56;
      drawCursorArrow(ctx, curX, curY, 1.85);
    }

    // Eyebrow SLAM at local >= 136 (t === 904)
    const hasBrows = local >= 136;
    const browT = hasBrows ? easeOutBack(clamp01((local - 136) / 10)) : 0;
    const browDrop = hasBrows ? lerp(-24, 0, browT) : 0;

    drawGuddu(ctx, gx, floorY, {
      size: 46,
      shocked: !hasBrows,
      brows: hasBrows,
      browDrop,
      eyeOffsetX: 2,
      squashX: hasBrows && local < 146 ? 1.12 : 1,
      squashY: hasBrows && local < 146 ? 0.9 : 1,
    });

    ctx.restore();

    // Screen-space BP gauge slamming to 190/120 DANGER before zoom takes over
    if (local < 110) {
      ctx.save();
      ctx.globalAlpha = clamp01(1 - (local - 75) / 35);
      drawPaperBox(ctx, 668, 72, 260, 58, C_WHITE, C_INK, 3, 5, 6);
      ctx.fillStyle = C_VERMILION;
      ctx.font = '900 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(local >= 12 ? '〰️ 190/120 DANGER' : '〰️ 120/80 NORMAL', 798, 108);
      ctx.restore();
    }

    // Freeze flash on initial snap (local 0..10) & slam flash (local 136..144)
    if (local < 8) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * (1 - local / 8)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    } else if (local >= 136 && local <= 144) {
      ctx.fillStyle = `rgba(255, 253, 248, ${0.45 * (1 - (local - 136) / 8)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // Lower third vermilion stamp: ITNA AASAAN THODI HAI, BHAI.
    if (local >= 146) {
      const stP = easeOutBack(clamp01((local - 146) / 14));
      ctx.save();
      ctx.translate(480, 444);
      ctx.scale(stP, stP);
      drawPaperBox(ctx, -238, -24, 476, 48, C_VERMILION, C_INK, 3.5, 5, 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ITNA AASAAN THODI HAI, BHAI.', 0, 7);
      ctx.restore();
    }
  }

  _drawAct6(ctx, t) {
    const local = t - ACT_BOUNDS.ACT5_END; // 0..132 (15.8s..18.0s)
    ctx.fillStyle = C_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle paper grid
    ctx.strokeStyle = 'rgba(30, 29, 26, 0.06)';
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

    const slamP = easeOutBack(clamp01(local / 16));
    ctx.save();
    ctx.translate(480, 274);
    ctx.scale(slamP, slamP);

    // Angry Guddu mascot perched right atop the KALESH logo block
    drawGuddu(ctx, 0, -48, { size: 78, brows: true });

    // Bold Paper-Ink KALESH title slam
    ctx.save();
    ctx.rotate(-0.02);
    drawPaperBox(ctx, -184, -46, 368, 108, C_AMBER, C_INK, 5, 8, 4);
    ctx.fillStyle = C_VERMILION;
    ctx.font = '900 66px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KALESH', 4, 34);
    ctx.fillStyle = C_INK;
    ctx.fillText('KALESH', 0, 30);
    ctx.restore();

    ctx.restore();

    if (local < 12) {
      ctx.fillStyle = `rgba(255, 253, 248, ${0.7 * (1 - local / 12)})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }
  }
}
