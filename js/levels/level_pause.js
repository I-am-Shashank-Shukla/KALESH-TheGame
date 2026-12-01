import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { getForgivingHazardBox, rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, rectTiles } = tiles;

const MAX_BATTERY_FRAMES = Math.round(3.0 * 60); // 180 frames (3.0s)
const LOW_BATTERY_FRAMES = Math.round(0.6 * 60); // 36 frames (0.6s)

const SWEEPER_W_TILES = 2.0;
const SWEEPER_MIN_CX_TILES = 9.0;
const SWEEPER_MAX_CX_TILES = 19.0;
const SWEEPER_SPEED_TILES_S = 5.0;

const BALL_RADIUS_TILES = 0.4;
const BALL_DIAM_TILES = BALL_RADIUS_TILES * 2; // 0.8t
const BALL_MIN_X_TILES = 22.0;
const BALL_MAX_X_TILES = 27.0;
const BALL_SPEED_TILES_S = 4.0;
const BALL_BOUNCE_FRAMES = 30; // 0.5s deterministic bounce cycle
const BALL_PEAK_BOTTOM_TILES = 1.2;

const FLOOR_RECT = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(1),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.5, y: 0, w: 1.3, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

let cachedScanlinePattern = null;
function getScanlinePattern(g) {
  if (cachedScanlinePattern) return cachedScanlinePattern;
  if (typeof document === 'undefined' || typeof g?.createPattern !== 'function') {
    return null;
  }
  const tile = document.createElement('canvas');
  tile.width = 4;
  tile.height = 6;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = 'rgba(30, 29, 26, 0.055)';
  tctx.fillRect(0, 0, 4, 2);
  cachedScanlinePattern = g.createPattern(tile, 'repeat');
  return cachedScanlinePattern;
}

function buildSweeperHazard() {
  const cx = SWEEPER_MIN_CX_TILES;
  return {
    id: 'pause-sweeper',
    x: tx(cx - SWEEPER_W_TILES * 0.5),
    y: 0,
    w: tw(SWEEPER_W_TILES),
    h: FLOOR_Y,
    type: 'saw',
    direction: 'up', // Anchored at floor bottom (y + h = FLOOR_Y) so forgiving box never hovers above floor!
    customRender: true,
    disabled: false,
    sound: 'bonk',
    reason: 'sweeper',
    roast: 'Break lena seekho, bhai.',
  };
}

function buildBallHazard() {
  return {
    id: 'pause-bunty-ball',
    x: tx(BALL_MAX_X_TILES - BALL_RADIUS_TILES),
    y: FLOOR_Y - th(BALL_DIAM_TILES),
    w: tw(BALL_DIAM_TILES),
    h: th(BALL_DIAM_TILES),
    type: 'ball',
    direction: 'center',
    customRender: true,
    disabled: false,
    sound: 'bonk',
    reason: 'ball',
    roast: 'Bunty ki ball pause nahi hoti.',
  };
}

function makeState() {
  return {
    paused: false,
    batteryFrames: MAX_BATTERY_FRAMES,
    pauseAnimFrames: 0,
    hasPausedOnce: false,
    passThroughTriggered: false,
    sawRotFrames: 0,
    sweeperCxTiles: SWEEPER_MIN_CX_TILES,
    sweeperDir: 1, // starts heading right at frame 0
    sweeperHazard: buildSweeperHazard(),
    ballCxTiles: BALL_MAX_X_TILES,
    ballDir: -1, // starts heading left at frame 0
    ballBottomTiles: 0,
    ballBounceFrame: 0,
    ballTrail: [],
    ballHazard: buildBallHazard(),
    pauseBtn: null,
    batteryBar: null,
    disposed: false,
  };
}

let state = makeState();

function updateSweeperHazardBox() {
  const h = state.sweeperHazard;
  h.x = tx(state.sweeperCxTiles - SWEEPER_W_TILES * 0.5);
  h.y = 0;
  h.w = tw(SWEEPER_W_TILES);
  h.h = FLOOR_Y;
  h.disabled = state.paused;
}

function updateBallHazardBox() {
  const h = state.ballHazard;
  const cx = tx(state.ballCxTiles);
  const bottomY = FLOOR_Y - th(state.ballBottomTiles);
  h.x = cx - tw(BALL_RADIUS_TILES);
  h.y = bottomY - th(BALL_DIAM_TILES);
  h.w = tw(BALL_DIAM_TILES);
  h.h = th(BALL_DIAM_TILES);
  h.disabled = false;
}

function resolveDeathSound(ctx, optKey, fallbackKey) {
  if (ctx.audio.hasSound(optKey)) return optKey;
  ctx.audio.warnWishlistOnce(optKey);
  return fallbackKey;
}

function syncHudWidgets() {
  const btn = state.pauseBtn;
  const bar = state.batteryBar;
  const sec = state.batteryFrames / 60;

  if (btn) {
    const outOfJuice = state.batteryFrames <= 0;
    if (state.paused) {
      btn.setLabel('▶ RESUME (P)');
      btn.setDisabled(false);
      btn.element.classList.remove('pause-btn--pulse');
      btn.element.classList.add('ink-btn--emerald');
      btn.element.classList.remove('ink-btn--yellow');
    } else if (outOfJuice) {
      btn.setLabel('🪫 DEAD (0.0s)');
      btn.setDisabled(true);
      btn.element.classList.remove('pause-btn--pulse', 'ink-btn--emerald', 'ink-btn--yellow');
    } else {
      btn.setLabel('⏸ PAUSE (P)');
      btn.setDisabled(false);
      btn.element.classList.add('pause-btn--pulse', 'ink-btn--yellow');
      btn.element.classList.remove('ink-btn--emerald');
    }
  }

  if (bar) {
    bar.setValue(sec, `PAUSE ${sec.toFixed(1)}s`);
    const trackFill = bar.element?.querySelector('.ui-bar-fill');
    const isLow = state.batteryFrames > 0 && state.batteryFrames <= LOW_BATTERY_FRAMES;
    const isDead = state.batteryFrames <= 0;
    const blinkOn = (isLow && state.paused && Math.floor(state.batteryFrames / 4) % 2 === 0) || isDead;

    if (trackFill) {
      trackFill.classList.toggle('ui-bar-fill--danger', isLow || isDead);
      trackFill.classList.toggle('ui-bar-fill--yellow', !isLow && !isDead);
      trackFill.classList.toggle('ui-bar-fill--blink', Boolean(blinkOn));
    }
    bar.setDangerShake(state.paused && isLow);
  }
}

function togglePauseState(ctx, forceValue = null) {
  if (state.disposed) return false;
  const nextPaused = forceValue === null ? !state.paused : Boolean(forceValue);
  if (nextPaused === state.paused) return false;

  // Cannot enable pause if battery is depleted
  if (nextPaused && state.batteryFrames <= 0) {
    ctx.audio.sfx('wrong', { volume: 0.65 });
    syncHudWidgets();
    return false;
  }

  state.paused = nextPaused;
  updateSweeperHazardBox();
  syncHudWidgets();

  if (state.paused) {
    ctx.audio.playOptionalOrFallback('record_scratch', 'click', {
      channel: AUDIO_CHANNELS.SFX,
    });
    if (!state.hasPausedOnce) {
      state.hasPausedOnce = true;
      ctx.narrator.roast('Pause? Cheating? Allowed hai.', { duration: 2.0 });
    }
    return true;
  }

  // Unpaused (manual or battery auto-end): immediately check Resume-Inside-Saw trap!
  ctx.audio.sfx('click', { volume: 0.75 });
  const sawBox = getForgivingHazardBox(state.sweeperHazard);
  if (rectsOverlap(ctx.hero, sawBox) || rectsOverlap(ctx.hero, state.sweeperHazard)) {
    const soundKey = resolveDeathSound(ctx, 'gta_wasted', 'tehelka');
    ctx.die('Resume karte hi kat gaye.', soundKey, { reason: 'resume_in_saw' });
  }
  return true;
}

function mountPauseHudWidgets(ctx) {
  ctx.hud.clearWidgets('attempt');

  state.pauseBtn = ctx.hud.button({
    id: 'pause-toggle-btn',
    label: '⏸ PAUSE',
    keyHint: 'P',
    keyAlias: 'KeyP',
    title: 'Freeze badged hazards for up to 3.0s (P)',
    variant: 'yellow',
    stack: 'top-right',
    scope: 'attempt',
    silent: true,
    onTrigger: () => {
      togglePauseState(ctx);
    },
  });

  state.batteryBar = ctx.hud.bar({
    id: 'pause-battery-bar',
    label: 'PAUSE 3.0s',
    min: 0,
    max: 3.0,
    value: 3.0,
    showValue: false,
    variant: 'yellow',
    stack: 'top-right',
    scope: 'attempt',
    iconSvg: `
      <svg width="16" height="14" viewBox="0 0 18 14" aria-hidden="true">
        <rect x="1" y="2" width="14" height="10" rx="2" fill="#FFD60A" stroke="#141414" stroke-width="2"/>
        <rect x="15" y="5" width="2" height="4" fill="#141414"/>
      </svg>`.trim(),
  });

  syncHudWidgets();
}

function clearCanvasFilter() {
  // Zero ctx.filter used; kept as no-op helper for clean hook symmetry.
}

// ─── Pure Canvas Tactile Paper-Ink Drawing ───────────────────────────────────

function drawRoundedRect(g, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function drawGullyChalkBackdrop(g, monoPalette) {
  g.save();
  // Subtle gully brick/wall zone on right half x = 21..28 tiles
  const wallX = tx(21.2);
  const wallW = tw(7.0);
  const wallY = FLOOR_Y - th(5.4);
  const wallH = th(5.4);

  g.fillStyle = monoPalette ? '#E5E5E5' : '#EFECE4';
  g.strokeStyle = monoPalette ? '#737373' : 'rgba(20,20,20,0.22)';
  g.lineWidth = 2;
  g.fillRect(wallX, wallY, wallW, wallH);
  g.strokeRect(wallX, wallY, wallW, wallH);

  // Staggered chalk brick lines
  g.beginPath();
  for (let row = 1; row <= 3; row++) {
    const ry = wallY + row * (wallH / 4);
    g.moveTo(wallX, ry);
    g.lineTo(wallX + wallW, ry);
  }
  g.stroke();

  // "BUNTY" playful chalk graffiti tag + mini wicket doodle
  g.save();
  g.translate(tx(24.5), FLOOR_Y - th(3.6));
  g.rotate(-0.06);
  g.fillStyle = monoPalette ? '#737373' : '#DC2626';
  g.font = '800 18px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('BUNTY WAS HERE 🏏', 0, 0);

  g.fillStyle = monoPalette ? '#8A8A8A' : '#64748B';
  g.font = '700 10px "JetBrains Mono", monospace';
  g.fillText('(NO RULES. NO PAUSE.)', 0, 20);
  g.restore();

  // Chalk wicket stumps sketched near x = 27.6
  g.strokeStyle = monoPalette ? '#666666' : 'rgba(20, 20, 20, 0.34)';
  g.lineWidth = 3;
  const stumpX = tx(27.3);
  for (let s = 0; s < 3; s++) {
    g.beginPath();
    g.moveTo(stumpX + s * 7, FLOOR_Y);
    g.lineTo(stumpX + s * 7, FLOOR_Y - 38);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(stumpX - 2, FLOOR_Y - 38);
  g.lineTo(stumpX + 16, FLOOR_Y - 38);
  g.stroke();

  g.restore();
}

function drawSweeperColumn(g, monoPalette) {
  const h = state.sweeperHazard;
  const phasePx = ((state.sawRotFrames * 2.5) % 24);
  const toothH = 24;
  const toothDepth = 10;

  g.save();

  // Caution striped floor track from x = 8..20 showing sweeper patrol range
  g.fillStyle = monoPalette ? '#D4D4D4' : '#FEF08A';
  g.fillRect(tx(8), FLOOR_Y - 4, tw(12), 4);
  g.fillStyle = '#141414';
  for (let cx = tx(8); cx < tx(20); cx += 16) {
    g.fillRect(cx, FLOOR_Y - 4, 8, 4);
  }

  // Serrated metallic saw teeth on BOTH vertical edges (animating vertically when unpaused)
  g.fillStyle = monoPalette ? '#B5B5B5' : '#E2E8F0';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath();
  for (let y = -toothH + phasePx; y < h.h; y += toothH) {
    // Left serrated edge pointing outward left
    g.moveTo(h.x + 4, y);
    g.lineTo(h.x - toothDepth + 4, y + toothH * 0.5);
    g.lineTo(h.x + 4, y + toothH);
  }
  for (let y = -toothH + (toothH - phasePx); y < h.h; y += toothH) {
    // Right serrated edge pointing outward right
    g.moveTo(h.x + h.w - 4, y);
    g.lineTo(h.x + h.w + toothDepth - 4, y + toothH * 0.5);
    g.lineTo(h.x + h.w - 4, y + toothH);
  }
  g.fill();
  g.stroke();

  // Main column shaft + diagonal industrial hazard stripes
  const bodyX = h.x + 4;
  const bodyW = h.w - 8;
  g.save();
  g.beginPath();
  g.rect(bodyX, 0, bodyW, h.h);
  g.clip();

  g.fillStyle = monoPalette ? '#808080' : '#FFD60A';
  g.fillRect(bodyX, 0, bodyW, h.h);

  g.fillStyle = COLORS.INK;
  for (let sy = -60 + (state.sawRotFrames % 36); sy < h.h + 60; sy += 36) {
    g.beginPath();
    g.moveTo(bodyX - 8, sy);
    g.lineTo(bodyX + bodyW + 8, sy + 28);
    g.lineTo(bodyX + bodyW + 8, sy + 44);
    g.lineTo(bodyX - 8, sy + 16);
    g.closePath();
    g.fill();
  }
  g.restore();

  // Column heavy ink frame
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(bodyX, 0, bodyW, h.h);

  // Crisp unmistakable "⏸" Pause-Compatible badge stamped centered on the Sweeper
  const badgeCx = h.x + h.w * 0.5;
  const badgeCy = FLOOR_Y - th(2.6);
  g.fillStyle = COLORS.INK;
  drawRoundedRect(g, badgeCx - 17, badgeCy - 17, 38, 38, 8);
  g.fill();

  g.fillStyle = monoPalette ? '#D4D4D4' : state.paused ? '#E5E7EB' : '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, badgeCx - 19, badgeCy - 19, 38, 38, 8);
  g.fill();
  g.stroke();

  // Crisp two vertical pause bars inside badge
  g.fillStyle = monoPalette ? '#404040' : state.paused ? '#4B5563' : '#2563EB';
  g.fillRect(badgeCx - 8, badgeCy - 10, 5.5, 20);
  g.fillRect(badgeCx + 2.5, badgeCy - 10, 5.5, 20);

  g.restore();
}

function drawWorldFloorAndDoor(g, monoPalette) {
  g.save();

  // Floor fill + thick Paper-Ink top line
  g.fillStyle = monoPalette ? '#E5E5E5' : COLORS.PLATFORM_FILL;
  g.fillRect(FLOOR_RECT.x, FLOOR_RECT.y, FLOOR_RECT.w, FLOOR_RECT.h);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, FLOOR_Y);
  g.lineTo(960, FLOOR_Y);
  g.stroke();

  // Emerald Exit Door (turns monochrome cleanly inside paused layer!)
  const ex = EXIT_DOOR;
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.roundRect(ex.x + 4, ex.y + 4, ex.w, ex.h, [8, 8, 0, 0]);
  g.fill();

  g.fillStyle = monoPalette ? '#A3A3A3' : COLORS.EXIT_EMERALD;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(ex.x, ex.y, ex.w, ex.h, [8, 8, 0, 0]);
  g.fill();
  g.stroke();

  g.fillStyle = monoPalette ? '#525252' : '#065F46';
  g.beginPath();
  g.roundRect(ex.x + 8, ex.y + 9, ex.w - 16, ex.h - 14, [5, 5, 0, 0]);
  g.fill();

  g.fillStyle = monoPalette ? '#D4D4D4' : COLORS.MOVING_FILL;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(ex.x + ex.w - 11, ex.y + ex.h * 0.56, 3.2, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.font = '700 11px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillStyle = COLORS.INK;
  g.fillText('EXIT', ex.x + ex.w * 0.5, ex.y - 7);

  g.restore();
}

function drawVcrPausedOverlay(g, animFrames) {
  g.save();

  // Single-draw cached VCR scanline pattern (zero per-frame 90-rect loops!)
  const pattern = getScanlinePattern(g);
  if (pattern) {
    g.fillStyle = pattern;
    g.fillRect(0, 0, 960, 540);
  }

  // Clean muted vignette border tint
  g.strokeStyle = 'rgba(30, 29, 26, 0.35)';
  g.lineWidth = 10;
  g.strokeRect(5, 5, 950, 530);

  // Vintage top-left VCR stamp ("⏸ PAUSED")
  const blinkDot = Math.floor(animFrames / 15) % 2 === 0;
  g.fillStyle = '#141414';
  drawRoundedRect(g, 18, 16, 134, 34, 6);
  g.fill();

  g.fillStyle = '#FFFFFF';
  g.strokeStyle = '#141414';
  g.lineWidth = 2.5;
  drawRoundedRect(g, 15, 13, 134, 34, 6);
  g.fill();
  g.stroke();

  if (blinkDot) {
    g.fillStyle = '#141414';
    g.fillRect(27, 22, 5, 16);
    g.fillRect(35, 22, 5, 16);
  }

  g.fillStyle = '#141414';
  g.font = '800 13px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('PAUSED', 50, 31);

  g.restore();
}

function drawBuntysBallFullColor(g) {
  const h = state.ballHazard;
  const cx = h.x + h.w * 0.5;
  const cy = h.y + h.h * 0.5;
  const r = h.w * 0.5;

  g.save();

  // Energetic orange-red motion trail (vivid against frozen greyscale background!)
  for (let i = 0; i < state.ballTrail.length; i++) {
    const pt = state.ballTrail[i];
    const ratio = (i + 1) / (state.ballTrail.length + 1);
    g.globalAlpha = ratio * 0.36;
    g.fillStyle = '#FB923C';
    g.beginPath();
    g.arc(pt.x, pt.y, r * (0.42 + 0.45 * ratio), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  // Dynamic bounce shadow on floor beneath ball (scales softly with height)
  const heightNorm = Math.min(1, state.ballBottomTiles / BALL_PEAK_BOTTOM_TILES);
  const shadowRx = r * (1.0 - 0.38 * heightNorm);
  g.fillStyle = 'rgba(20, 20, 20, 0.24)';
  g.beginPath();
  g.ellipse(cx, FLOOR_Y - 2, shadowRx, 4, 0, 0, Math.PI * 2);
  g.fill();

  // Classic vibrant Vermilion/Orange Indian rubber gully-cricket ball (NO ⏸ badge!)
  g.fillStyle = '#FF3B30';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Crisp stitched white/cream cricket seam stripe rotating subtly with motion
  const seamAngle = state.ballCxTiles * 1.4;
  g.save();
  g.translate(cx, cy);
  g.rotate(seamAngle);
  g.strokeStyle = '#FFF7ED';
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(0, 0, r * 0.72, -0.9, 0.9);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r * 0.72, Math.PI - 0.9, Math.PI + 0.9);
  g.stroke();
  g.restore();

  // Crisp specular shine dot
  g.fillStyle = '#FED7AA';
  g.beginPath();
  g.arc(cx - r * 0.34, cy - r * 0.34, r * 0.24, 0, Math.PI * 2);
  g.fill();

  g.restore();
}

// ─── Exported Modular Level Descriptor ───────────────────────────────────────

const levelPause = {
  slug: 'pause',
  slot: 7,
  id: 7,
  code: 'LVL 07',
  name: 'Pause Allowed. Bunty Not.',
  narratorIntro: 'Saw rukegi... par kya sab kuch rukega?',
  narratorShame: 'Behold: every un-paused saw slice and Bunty wicket.',
  narratorZeroDeath: 'Break lena bhi skill hai.',
  clearTitle: 'Break lena bhi skill hai. ⏸️🏏',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'PAUSE (P) dabake saw ke aar-paar nikal jao, par Bunty ki laal ball kabhi rukti nahi — uske upar se FULL jump maaro!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...FLOOR_RECT }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Break lena seekho, bhai.',
    'Bunty ki ball pause nahi hoti.',
    'Resume karte hi kat gaye.',
  ],

  /** Exposed read-only telemetry for condition-based bot verification. */
  getBallState() {
    return {
      cxTiles: state.ballCxTiles,
      bottomTiles: state.ballBottomTiles,
      dir: state.ballDir,
      paused: state.paused,
      batteryS: state.batteryFrames / 60,
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    clearCanvasFilter(ctx);
    ctx.world.hazards.length = 0;
    ctx.world.hazards.push(state.sweeperHazard, state.ballHazard);
    updateSweeperHazardBox();
    updateBallHazardBox();
    mountPauseHudWidgets(ctx);
    ctx.narrator.say('Saw rukegi... par kya sab kuch rukega?');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    clearCanvasFilter(ctx);
    ctx.world.hazards.length = 0;
    ctx.world.hazards.push(state.sweeperHazard, state.ballHazard);
    updateSweeperHazardBox();
    updateBallHazardBox();
    mountPauseHudWidgets(ctx);
    ctx.narrator.say('Saw rukegi... par kya sab kuch rukega?');
  },

  update(ctx, dt) {
    // 1. Always advance Bunty's Ball unconditionally (NEVER freezes on Pause!)
    const ballStep = BALL_SPEED_TILES_S * dt * state.ballDir;
    state.ballCxTiles += ballStep;
    if (state.ballCxTiles <= BALL_MIN_X_TILES) {
      state.ballCxTiles = BALL_MIN_X_TILES + (BALL_MIN_X_TILES - state.ballCxTiles);
      state.ballDir = 1;
    } else if (state.ballCxTiles >= BALL_MAX_X_TILES) {
      state.ballCxTiles = BALL_MAX_X_TILES - (state.ballCxTiles - BALL_MAX_X_TILES);
      state.ballDir = -1;
    }

    state.ballBounceFrame = (state.ballBounceFrame + 1) % BALL_BOUNCE_FRAMES;
    const u = state.ballBounceFrame / BALL_BOUNCE_FRAMES;
    state.ballBottomTiles = BALL_PEAK_BOTTOM_TILES * 4 * u * (1 - u);
    updateBallHazardBox();

    state.ballTrail.push({
      x: state.ballHazard.x + state.ballHazard.w * 0.5,
      y: state.ballHazard.y + state.ballHazard.h * 0.5,
    });
    if (state.ballTrail.length > 7) {
      state.ballTrail.shift();
    }

    // 2. Sweeper & Battery update
    if (!state.paused) {
      state.sawRotFrames += 1;
      state.sweeperCxTiles += SWEEPER_SPEED_TILES_S * dt * state.sweeperDir;
      if (state.sweeperCxTiles >= SWEEPER_MAX_CX_TILES) {
        state.sweeperCxTiles = SWEEPER_MAX_CX_TILES - (state.sweeperCxTiles - SWEEPER_MAX_CX_TILES);
        state.sweeperDir = -1;
      } else if (state.sweeperCxTiles <= SWEEPER_MIN_CX_TILES) {
        state.sweeperCxTiles = SWEEPER_MIN_CX_TILES + (SWEEPER_MIN_CX_TILES - state.sweeperCxTiles);
        state.sweeperDir = 1;
      }
      updateSweeperHazardBox();
    } else {
      state.pauseAnimFrames += 1;
      state.batteryFrames = Math.max(0, state.batteryFrames - 1);
      syncHudWidgets();

      // Non-lethal pass-through gag once per attempt while walking through frozen saw
      if (!state.passThroughTriggered && rectsOverlap(ctx.hero, state.sweeperHazard)) {
        state.passThroughTriggered = true;
        ctx.audio.playOptionalOrFallback('saw_gasp', 'aayein', {
          channel: AUDIO_CHANNELS.MEME,
        });
        ctx.narrator.roast('Saw bhi sochne lagi.', { duration: 1.9 });
      }

      if (state.batteryFrames === 0) {
        togglePauseState(ctx, false);
      }
    }
  },

  onDeath(ctx, cause) {
    clearCanvasFilter(ctx);
    if (cause?.reason === 'sweeper') {
      return {
        roast: 'Break lena seekho, bhai.',
        reason: 'sweeper',
        soundKey: 'bonk',
      };
    }
    if (cause?.reason === 'ball') {
      return {
        roast: 'Bunty ki ball pause nahi hoti.',
        reason: 'ball',
        soundKey: 'bonk',
      };
    }
    if (cause?.reason === 'resume_in_saw') {
      return {
        roast: 'Resume karte hi kat gaye.',
        reason: 'resume_in_saw',
        soundKey: resolveDeathSound(ctx, 'gta_wasted', 'tehelka'),
      };
    }
    return null;
  },

  onExit(ctx) {
    clearCanvasFilter(ctx);
    ctx.narrator.roast('Break lena bhi skill hai.', { duration: 2.8 });
    return true;
  },

  dispose(ctx) {
    state.disposed = true;
    state.paused = false;
    state.pauseBtn = null;
    state.batteryBar = null;
    state.ballTrail.length = 0;
    clearCanvasFilter(ctx);
  },

  getDebugInfo() {
    const batS = (state.batteryFrames / 60).toFixed(2);
    return [
      `Paused: ${state.paused ? 'YES' : 'NO'} | Battery: ${batS}s`,
      `SawCx: ${state.sweeperCxTiles.toFixed(2)}t | Ball: x=${state.ballCxTiles.toFixed(2)}t dir=${state.ballDir > 0 ? 'R' : 'L'}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    if (state.paused) {
      // Zero-allocation direct monochrome Paper-Ink pass (zero ctx.filter GPU/CPU readback!)
      g.save();
      g.fillStyle = '#E8E5DD';
      g.fillRect(0, 0, 960, 540);
      drawGullyChalkBackdrop(g, true);
      drawWorldFloorAndDoor(g, true);
      drawSweeperColumn(g, true);
      drawVcrPausedOverlay(g, state.pauseAnimFrames);
      g.restore();
      return;
    }

    drawGullyChalkBackdrop(g, false);
    drawWorldFloorAndDoor(g, false);
    drawSweeperColumn(g, false);
  },

  draw(ctx, g) {
    void ctx;
    // Rendered AFTER monochrome frozen backdrop so Bunty's red cricket ball stays full-saturated
    drawBuntysBallFullColor(g);
  },
};

export default levelPause;
