import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { TILE } = tiles;

export const REG_TELL_FRAMES = 60;
export const ACT_BANNER_FRAMES = 60;

/**
 * Verify a jump arc (`riseTiles`, `gapTiles`) fits strictly within 78% of KALESH's
 * locked physics envelope (`GRAVITY`, `JUMP_VELOCITY`, `MAX_RUN_SPEED`).
 * Throws immediately if a level platform gap/step exceeds 78% physical reach.
 */
export function assertJumpBudget(riseTiles = 0, gapTiles = 0) {
  const g = PHYSICS.GRAVITY;
  const v0 = Math.abs(PHYSICS.JUMP_VELOCITY);
  const vRun = PHYSICS.MAX_RUN_SPEED;
  const rise = Number(riseTiles) || 0;
  const gap = Math.max(0, Number(gapTiles) || 0);

  const maxRisePx = (v0 * v0) / (2 * g);
  const maxRiseTiles = maxRisePx / TILE;
  const risePx = rise * TILE;
  const disc = v0 * v0 - 2 * g * risePx;

  if (disc < 0) {
    throw new Error(
      `Jump budget exceeded: riseTiles=${rise.toFixed(2)}t exceeds absolute apex ${maxRiseTiles.toFixed(2)}t`
    );
  }

  const airTimeS = (v0 + Math.sqrt(disc)) / g;
  const maxGapAtRiseTiles = (vRun * airTimeS) / TILE;
  const riseRatio = Math.max(0, rise) / maxRiseTiles;
  const gapRatio = maxGapAtRiseTiles > 0 ? gap / maxGapAtRiseTiles : Infinity;

  if (riseRatio > 0.78 || gapRatio > 0.78) {
    throw new Error(
      `Jump budget (>78%) violated: rise=${rise.toFixed(2)}t/${maxRiseTiles.toFixed(2)}t (${Math.round(
        riseRatio * 100
      )}%), gap=${gap.toFixed(2)}t/${maxGapAtRiseTiles.toFixed(2)}t (${Math.round(gapRatio * 100)}%)`
    );
  }

  return {
    ok: true,
    riseRatio: Number(riseRatio.toFixed(4)),
    gapRatio: Number(gapRatio.toFixed(4)),
    maxRiseTiles: Number(maxRiseTiles.toFixed(3)),
    maxGapAtRiseTiles: Number(maxGapAtRiseTiles.toFixed(3)),
  };
}

/**
 * Standardized 60-frame red registration-mark tell (`frame` in 0..60):
 * - Frame 0..14: top-left L registration corner mark
 * - Frame 15..29: opposite bottom-right L registration corner mark
 * - Frame 30..44: dotted connector perimeter linking all 4 marks
 * - Frame 45..59: red diagonal warning hatching across the impact zone
 * - Frame 60+: solid slam fill emphasis
 * Strictly deterministic, zero ctx.filter, zero allocations.
 */
export function drawRegistrationMarkTell(
  g,
  {
    x,
    y,
    w,
    h,
    frame = 0,
    totalFrames = REG_TELL_FRAMES,
    inkColor = '#111111',
    alertColor = '#F04438',
    label = null,
  } = {}
) {
  const f = Math.max(0, Number(frame) || 0);
  const progress = Math.min(1, f / Math.max(1, totalFrames));
  const arm = Math.min(12, Math.max(7, Math.min(w, h) * 0.28));

  g.save();
  // Stage 1 (Frame 0+): Top-left red L registration corner mark
  g.strokeStyle = alertColor;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x, y + arm);
  g.lineTo(x, y);
  g.lineTo(x + arm, y);
  g.stroke();

  // Subtle registration tick at center
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  g.beginPath();
  g.moveTo(cx - 4, cy);
  g.lineTo(cx + 4, cy);
  g.moveTo(cx, cy - 4);
  g.lineTo(cx, cy + 4);
  g.stroke();

  // Stage 2 (Frame 15+): Opposite corner registration marks
  if (f >= 15) {
    g.beginPath();
    g.moveTo(x + w - arm, y + h);
    g.lineTo(x + w, y + h);
    g.lineTo(x + w, y + h - arm);
    // Faint secondary alignment brackets
    g.moveTo(x + w - arm * 0.7, y);
    g.lineTo(x + w, y);
    g.lineTo(x + w, y + arm * 0.7);
    g.moveTo(x, y + h - arm * 0.7);
    g.lineTo(x, y + h);
    g.lineTo(x + arm * 0.7, y + h);
    g.stroke();
  }

  // Stage 3 (Frame 30+): Dotted connector perimeter + dashed ink ghost frame
  if (f >= 30) {
    g.strokeStyle = alertColor;
    g.lineWidth = 2;
    g.setLineDash([5, 4]);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
  }

  // Stage 4 (Frame 45+): Red diagonal warning hatching inside the rect
  if (f >= 45) {
    const hatchAlpha = f >= totalFrames ? 0.42 : 0.16 + ((f - 45) / Math.max(1, totalFrames - 45)) * 0.22;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = `rgba(240, 68, 56, ${(hatchAlpha * 0.55).toFixed(3)})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = `rgba(240, 68, 56, ${Math.min(0.92, hatchAlpha + 0.35).toFixed(3)})`;
    g.lineWidth = 2;
    g.beginPath();
    const step = 10;
    for (let sx = -h; sx < w + h; sx += step) {
      g.moveTo(x + sx, y + h);
      g.lineTo(x + sx + h, y);
    }
    g.stroke();
    g.restore();
  }

  // Frame 60 slam flash accent
  if (f >= totalFrames && f < totalFrames + 6) {
    g.fillStyle = 'rgba(240, 68, 56, 0.35)';
    g.fillRect(x, y, w, h);
  }

  if (label) {
    g.fillStyle = inkColor;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText(label, cx, y - 4);
  } else if (progress >= 0.5 && progress < 1) {
    g.fillStyle = alertColor;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText('!', cx, y - 3);
  }
  g.restore();
}

/**
 * Reusable 60-frame Paper-Ink Act Banner Stamp (`ACT II`, `ACT III`) positioned strictly
 * inside the upper 55% safe margin (`y <= 140`).
 */
export function drawActBannerStamp(
  g,
  {
    act = 'ACT II',
    subtitleEn = 'ADAPTIVE PROTOCOL',
    subtitleHi = null,
    frame = 0,
    totalFrames = ACT_BANNER_FRAMES,
    y = 74,
    accent = '#F04438',
  } = {}
) {
  if (frame < 0 || frame >= totalFrames) return;
  const sub = subtitleHi ? i18n.pick(subtitleEn, subtitleHi) : subtitleEn;
  const enterT = Math.min(1, frame / 8);
  const exitT = frame > totalFrames - 10 ? Math.max(0, (totalFrames - frame) / 10) : 1;
  const scale = enterT < 1 ? 1.18 - enterT * 0.18 : 1;
  const alpha = Math.min(1, enterT * 1.4, exitT);

  const bw = 276;
  const bh = 46;
  const cx = LOGICAL_WIDTH * 0.5;
  const safeY = Math.min(200, Math.max(12, y));
  const cy = safeY + bh * 0.5;

  g.save();
  g.globalAlpha = alpha;
  g.translate(cx, cy);
  g.scale(scale, scale);

  g.fillStyle = '#111111';
  g.fillRect(-bw * 0.5 + 4, -bh * 0.5 + 4, bw, bh);

  g.fillStyle = '#FFFDF8';
  g.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
  g.strokeStyle = '#111111';
  g.lineWidth = 3;
  g.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);

  g.fillStyle = accent;
  g.fillRect(-bw * 0.5 + 5, -bh * 0.5 + 5, 76, bh - 10);
  g.fillStyle = '#FFFFFF';
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(act, -bw * 0.5 + 43, 0);

  g.fillStyle = '#111111';
  g.font = '800 11.5px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.textAlign = 'left';
  g.fillText(sub, -bw * 0.5 + 90, 0, bw - 100);
  g.restore();
}

/** Play canonical `stamp_thud` + chime cue when launching a 60-frame Act Banner. */
export function playActBannerAudio(audio) {
  if (!audio) return;
  audio.play?.('stamp_thud', { volume: 0.9 });
  audio.playSynthBlip?.(880, 110);
}

/** Deterministic 32-bit FNV-1a hash combining `levelId` and `attemptIndex`. */
export function hashSeed(levelId = 'ch3', attemptIndex = 1) {
  const input = `${String(levelId || 'ch3')}#${Math.max(1, Math.floor(Number(attemptIndex) || 1))}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic `mulberry32` PRNG returning floats in `[0, 1)`. */
export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
