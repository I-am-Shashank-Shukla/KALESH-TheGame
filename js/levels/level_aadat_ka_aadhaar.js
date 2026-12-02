import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { playstyleProfiler } from '../systems/playstyleProfiler.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Colors (Strict Paper-Ink Neobrutalism) ─────────────────────────────────
const INK_DARK = '#1E1D1A';
const PAPER_CREAM = '#FFFDF8';
const PAPER_FILL = '#EFECE4';
const ROYAL_AMBER = '#F2A33A';
const GOLD_BRIGHT = '#FFD60A';
const VERMILION = '#F04E36';
const EMERALD = '#10B981';
const CYAN_HERO = '#38BDF8';

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_X_T = 1.8;
const PIT_START_T = 12.5;
const PIT_END_T = 15.0;
const EASY_BRICK_X_T = 13.75;
const EASY_BRICK_W_T = 1.2;
const EASY_BRICK_TOP_T = 1.6;
const EASY_DROP_DELAY_S = 0.15;

const STEP_1_SPEC = Object.freeze({ x: 17.5, topT: 2.2, w: 3.0, h: 0.6 });
const UPPER_RIGHT_SPEC = Object.freeze({ x: 16.0, topT: 4.4, w: 10.8, h: 0.6 }); // Includes STEP_2 22.0..26.8
const UPPER_LEFT_SPEC = Object.freeze({ x: 4.8, topT: 4.4, w: 8.7, h: 0.6 });

const KYC_KEY_X_T = 25.0;
const OVERRIDE_LEVER_X_T = 6.0;
const EXIT_DOOR_X_T = 27.6;

// Beat 1 Constants
const CHALLAN_TRIGGER_X_T = 5.2;
const CHALLAN_ZONE_X_T = 7.6;
const CHALLAN_ZONE_W_T = 1.4;
const CHALLAN_TELEGRAPH_S = 0.30;
const CHALLAN_HEIGHT_T = 1.35;

const CANOPY_X_T = 5.0;
const CANOPY_W_T = 6.2;
const CANOPY_TIP_Y_T = 2.15;
const CANOPY_BEAM_TOP_T = 2.75;

const THINK_START_T = 2.0;
const THINK_END_T = 7.5;
const THINK_LIMIT_S = 1.5;

// Beat 2 & 3 Laser Constants
const LASER_START_X_T = 17.5;
const LASER_MIN_X_T = 7.5;
const LASER_MAX_X_T = 24.5;
const LASER_SPEED_T_S = 5.2;
const LASER_TELEGRAPH_S = 0.85;

// Beat 4 OTP Trap Constants
const OTP_TRIGGER_X_T = 20.4;
const OTP_ZONE_X_T = 24.2;
const OTP_ZONE_W_T = 1.2;
const OTP_TELEGRAPH_S = 0.45;

const BIOMETRIC_CARD_DURATION_S = 2.4;

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: EXIT_DOOR_X_T, y: 0, w: 1.6, h: 2.4 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function resolveTrapMode(archetype) {
  if (archetype === 'JUMP_ADDICT') return 'JUMP';
  if (archetype === 'OVERTHINKER' || archetype === 'EDGE_CAMPER' || archetype === 'PANIC_CLICKER') {
    return 'THINK';
  }
  return 'SPEED'; // SPEEDRUNNER / BALANCED
}

function buildBiometricHeadline(archetype, trapMode) {
  if (trapMode === 'JUMP') {
    return 'KANGAROO DETECTED — Pair zameen pe rakh!';
  }
  if (trapMode === 'THINK') {
    return `${archetype === 'OVERTHINKER' ? 'OVERTHINKER' : archetype} DETECTED — PhD mat kar, chal!`;
  }
  const tag = archetype === 'BALANCED' ? 'SPEEDRUNNER' : archetype;
  return `${tag} DETECTED — Brake fail hai kya?`;
}

function buildFloatingPlat(id, spec) {
  return {
    id,
    ...rectTiles({
      x: spec.x,
      y: spec.topT - spec.h,
      w: spec.w,
      h: spec.h,
    }),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: false,
    customRender: true,
  };
}

let state = null;

function createInitialState(ctx) {
  const archetype = ctx.playstyle?.getArchetype?.() || playstyleProfiler.getArchetype();
  const trapMode = resolveTrapMode(archetype);

  const floorL0 = {
    id: 'aadhaar-floor-l0',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(THINK_START_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorMidTrap = {
    id: 'aadhaar-floor-mid',
    x: tx(THINK_START_T),
    y: FLOOR_Y,
    w: tw(THINK_END_T - THINK_START_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: trapMode === 'THINK',
  };
  const floorL1 = {
    id: 'aadhaar-floor-l1',
    x: tx(THINK_END_T),
    y: FLOOR_Y,
    w: tw(PIT_START_T - THINK_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorR = {
    id: 'aadhaar-floor-r',
    x: tx(PIT_END_T),
    y: FLOOR_Y,
    w: tw(30.0 - PIT_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const easyBrick = {
    id: 'aadhaar-easy-brick',
    ...rectTiles({
      x: EASY_BRICK_X_T - EASY_BRICK_W_T * 0.5,
      y: EASY_BRICK_TOP_T - 0.45,
      w: EASY_BRICK_W_T,
      h: 0.45,
    }),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: false,
    customRender: true,
  };
  const step1 = buildFloatingPlat('aadhaar-step1', STEP_1_SPEC);
  const upperRight = buildFloatingPlat('aadhaar-upper-right', UPPER_RIGHT_SPEC);
  const upperLeft = buildFloatingPlat('aadhaar-upper-left', UPPER_LEFT_SPEC);
  const rightGateWall = {
    id: 'aadhaar-right-gate',
    ...rectTiles({ x: 26.8, y: 4.4, w: 0.45, h: 3.6 }),
    type: 'solid',
    broken: true,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,
    archetype,
    trapMode,
    biometricRoast: buildBiometricHeadline(archetype, trapMode),
    cardTimer: BIOMETRIC_CARD_DURATION_S,

    // Platforms
    floorL0,
    floorMidTrap,
    floorL1,
    floorR,
    easyBrick,
    step1,
    upperRight,
    upperLeft,
    rightGateWall,

    // Beat 1
    beat1Disabled: false,
    challanTriggered: false,
    challanTimer: 0,
    challanPopped: false,
    overthinkTimer: 0,
    overthinkCollapsed: false,
    easyTriggered: false,
    easyDropTimer: 0,
    easyOffsetY: 0,

    // Beat 2 & 3
    kycGrabbed: false,
    rightGateClosed: false,
    kycBannerTimer: 0,
    laserTelegraphTimer: 0,
    laserActive: false,
    laserX: LASER_START_X_T,
    laserDir: -1,
    overridePulled: false,
    doorUnlocked: false,
    unlockBannerTimer: 0,
    lockedDoorToastCd: 0,

    // Beat 4
    otpTriggered: false,
    otpTimer: 0,
    otpSpikesActive: false,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorL0,
    state.floorMidTrap,
    state.floorL1,
    state.floorR,
    state.easyBrick,
    state.step1,
    state.upperRight,
    state.upperLeft,
    state.rightGateWall,
  ];
}

function resetAttempt(ctx) {
  state = createInitialState(ctx);
  syncPlatforms(ctx);
  ctx.audio.play('aadhaar_scan_beep', { channel: AUDIO_CHANNELS.SFX });
  ctx.narrator.say(state.biometricRoast);
}

// ─── Canvas Drawing Helpers (Strict Paper-Ink, Zero ctx.filter) ────────────
function drawBiometricCard(g) {
  if (state.cardTimer <= 0) return;

  const tShown = BIOMETRIC_CARD_DURATION_S - state.cardTimer;
  let slideY = 12;
  if (tShown < 0.18) {
    const u = tShown / 0.18;
    slideY = -58 + 70 * (1 - (1 - u) * (1 - u));
  } else if (state.cardTimer < 0.18) {
    const u = state.cardTimer / 0.18;
    slideY = -58 + 70 * u * u;
  }

  const cardW = 424;
  const cardH = 50;
  const cardX = Math.round((LOGICAL_WIDTH - cardW) * 0.5);
  const cardY = Math.round(slideY);

  g.save();
  g.fillStyle = INK_DARK;
  g.fillRect(cardX + 4, cardY + 4, cardW, cardH);

  g.fillStyle = PAPER_CREAM;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.fillRect(cardX, cardY, cardW, cardH);
  g.strokeRect(cardX, cardY, cardW, cardH);

  // Mini Aadhaar Tricolor Ink Accent Strip
  g.fillStyle = ROYAL_AMBER;
  g.fillRect(cardX + 6, cardY + 6, 8, 12);
  g.fillStyle = PAPER_FILL;
  g.fillRect(cardX + 6, cardY + 18, 8, 13);
  g.fillStyle = EMERALD;
  g.fillRect(cardX + 6, cardY + 31, 8, 13);

  // Header Badge
  g.fillStyle = VERMILION;
  g.font = '800 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('🪪 KALESH AADHAAR SCAN', cardX + 22, cardY + 15);

  g.fillStyle = INK_DARK;
  g.font = '800 11.5px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.fillText(state.biometricRoast, cardX + 22, cardY + 34);
  g.restore();
}

function drawArenaAndPlatforms(g) {
  g.save();

  // Crumbling floor highlight or collapsed pit under [2.0..7.5] when THINK trap active
  if (state.trapMode === 'THINK' && !state.beat1Disabled) {
    const mx = tx(THINK_START_T);
    const mw = tw(THINK_END_T - THINK_START_T);
    if (!state.overthinkCollapsed) {
      g.fillStyle = INK_DARK;
      g.fillRect(mx + 4, FLOOR_Y + 4, mw, FLOOR_H);
      g.fillStyle = PAPER_FILL;
      g.fillRect(mx, FLOOR_Y, mw, FLOOR_H);
      g.strokeStyle = INK_DARK;
      g.lineWidth = 3;
      g.strokeRect(mx, FLOOR_Y, mw, FLOOR_H);

      const ratio = Math.min(1, state.overthinkTimer / THINK_LIMIT_S);
      g.fillStyle = ratio > 0.6 ? VERMILION : ROYAL_AMBER;
      g.fillRect(mx + 2, FLOOR_Y + 2, mw - 4, 8);

      // Crack lines & gauge bar
      g.strokeStyle = INK_DARK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mx + 22, FLOOR_Y + 4);
      g.lineTo(mx + 48, FLOOR_Y + 18);
      g.moveTo(mx + mw - 36, FLOOR_Y + 4);
      g.lineTo(mx + mw - 58, FLOOR_Y + 20);
      g.stroke();

      g.fillStyle = INK_DARK;
      g.fillRect(mx + mw * 0.5 - 48, FLOOR_Y + 20, 96, 16);
      g.fillStyle = PAPER_CREAM;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SOCH MAT!', mx + mw * 0.5, FLOOR_Y + 28);

      if (ratio > 0.02) {
        g.fillStyle = VERMILION;
        g.fillRect(mx, FLOOR_Y - 5, Math.round(mw * ratio), 5);
      }
    } else {
      // Dark chasm + bottom spikes inside [2.0..7.5]
      g.fillStyle = '#E5DFCE';
      g.fillRect(mx, FLOOR_Y, mw, FLOOR_H);
      g.fillStyle = VERMILION;
      g.strokeStyle = INK_DARK;
      g.lineWidth = 2;
      const toothW = 22;
      const cnt = Math.floor(mw / toothW);
      const actW = mw / cnt;
      for (let i = 0; i < cnt; i++) {
        const sx = mx + i * actW;
        g.beginPath();
        g.moveTo(sx, FLOOR_Y + 56);
        g.lineTo(sx + actW * 0.5, FLOOR_Y + 26);
        g.lineTo(sx + actW, FLOOR_Y + 56);
        g.closePath();
        g.fill();
        g.stroke();
      }
    }
  }

  // Lower Pit (12.5 .. 15.0)
  const px = tx(PIT_START_T);
  const pw = tw(PIT_END_T - PIT_START_T);
  g.fillStyle = '#E6DFCE';
  g.fillRect(px, FLOOR_Y, pw, FLOOR_H);
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px, FLOOR_Y);
  g.lineTo(px, FLOOR_Y + FLOOR_H);
  g.moveTo(px + pw, FLOOR_Y);
  g.lineTo(px + pw, FLOOR_Y + FLOOR_H);
  g.stroke();

  g.fillStyle = VERMILION;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const sx = px + (i * pw) / 4;
    const sw = pw / 4;
    g.beginPath();
    g.moveTo(sx, FLOOR_Y + 58);
    g.lineTo(sx + sw * 0.5, FLOOR_Y + 26);
    g.lineTo(sx + sw, FLOOR_Y + 58);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Easy Pit Bait Brick (13.75t, 1.6t)
  if (!state.easyBrick.broken || state.easyOffsetY < 96) {
    const bx = state.easyBrick.x;
    const by = state.easyBrick.y + state.easyOffsetY;
    const bw = state.easyBrick.w;
    const bh = state.easyBrick.h;
    g.fillStyle = INK_DARK;
    g.fillRect(bx + 3, by + 3, bw, bh);
    g.fillStyle = GOLD_BRIGHT;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(bx, by, bw, bh);
    g.strokeRect(bx, by, bw, bh);
    g.fillStyle = INK_DARK;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('EASY', bx + bw * 0.5, by + bh * 0.5 + 0.5);
  }

  // Floating Ascent & Balcony Platforms
  for (const p of [state.step1, state.upperRight, state.upperLeft]) {
    g.fillStyle = INK_DARK;
    g.fillRect(p.x + 4, p.y + 4, p.w, p.h);
    g.fillStyle = PAPER_FILL;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.fillRect(p.x, p.y, p.w, p.h);
    g.strokeRect(p.x, p.y, p.w, p.h);
    g.fillStyle = ROYAL_AMBER;
    g.fillRect(p.x + 4, p.y + 3, p.w - 8, 4);
  }

  // Right Drop-Trap Gate (closed after KYC Key until Override pulled)
  if (state.rightGateClosed) {
    const w = state.rightGateWall;
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(w.x, w.y, w.w, w.h);
    g.strokeRect(w.x, w.y, w.w, w.h);
    g.fillStyle = PAPER_CREAM;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'right';
    g.fillText('← OVERRIDE LEFT', w.x - 6, w.y + 18);
  }

  g.restore();
}

function drawBeat1Traps(g) {
  if (state.beat1Disabled) return;
  g.save();

  if (state.trapMode === 'SPEED') {
    const zx = tx(CHALLAN_ZONE_X_T);
    const zw = tw(CHALLAN_ZONE_W_T);
    const signY = FLOOR_Y - th(3.0);

    // Overhead Challan Sign
    g.fillStyle = INK_DARK;
    g.fillRect(zx + zw * 0.5 - 2, signY + 24, 4, th(3.0) - 24);
    g.fillStyle = state.challanTriggered ? ROYAL_AMBER : PAPER_CREAM;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(zx - 22, signY, zw + 44, 24);
    g.strokeRect(zx - 22, signY, zw + 44, 24);
    g.fillStyle = INK_DARK;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(state.challanTriggered ? 'CHALLAN ₹2000!' : 'SPEED CAM', zx + zw * 0.5, signY + 12);

    // Rising Speed Bumper / Flush Strip
    if (!state.challanTriggered) {
      g.fillStyle = ROYAL_AMBER;
      g.fillRect(zx, FLOOR_Y - 5, zw, 5);
    } else if (!state.challanPopped) {
      const blink = state.animFrames % 6 < 3 ? GOLD_BRIGHT : VERMILION;
      g.fillStyle = blink;
      g.fillRect(zx, FLOOR_Y - 10, zw, 10);
    } else {
      const bh = th(CHALLAN_HEIGHT_T);
      const by = FLOOR_Y - bh;
      g.fillStyle = INK_DARK;
      g.fillRect(zx + 3, by + 3, zw, bh);
      g.fillStyle = VERMILION;
      g.strokeStyle = INK_DARK;
      g.lineWidth = 3;
      g.fillRect(zx, by, zw, bh);
      g.strokeRect(zx, by, zw, bh);
      g.fillStyle = PAPER_CREAM;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.fillText('₹2000', zx + zw * 0.5, by + bh * 0.5);
    }
  } else if (state.trapMode === 'JUMP') {
    const cx = tx(CANOPY_X_T);
    const cw = tw(CANOPY_W_T);
    const beamTop = FLOOR_Y - th(CANOPY_BEAM_TOP_T);
    const beamH = th(CANOPY_BEAM_TOP_T - CANOPY_TIP_Y_T - 0.35);
    const spikeBaseY = beamTop + beamH;
    const spikeTipY = FLOOR_Y - th(CANOPY_TIP_Y_T);

    g.fillStyle = INK_DARK;
    g.fillRect(cx + 4, beamTop + 4, cw, beamH);
    g.fillStyle = PAPER_FILL;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.fillRect(cx, beamTop, cw, beamH);
    g.strokeRect(cx, beamTop, cw, beamH);
    g.fillStyle = VERMILION;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('NO JUMP ZONE', cx + cw * 0.5, beamTop + beamH * 0.5);

    // Downward spikes pointing cleanly at yUp = 2.15t
    const count = 11;
    const toothW = cw / count;
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    for (let i = 0; i < count; i++) {
      const sx = cx + i * toothW;
      g.beginPath();
      g.moveTo(sx, spikeBaseY);
      g.lineTo(sx + toothW * 0.5, spikeTipY);
      g.lineTo(sx + toothW, spikeBaseY);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }

  g.restore();
}

function drawObjectivePropsAndLaser(g) {
  g.save();

  // KYC Key on Upper Balcony Right (x = 25.0, y = 4.4t)
  const kx = tx(KYC_KEY_X_T);
  const ky = FLOOR_Y - th(4.4);
  if (!state.kycGrabbed) {
    const bob = Math.sin(state.animFrames * 0.14) * 3;
    g.fillStyle = INK_DARK;
    g.fillRect(kx - 15 + 3, ky - 34 + bob + 3, 30, 26);
    g.fillStyle = EMERALD;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(kx - 15, ky - 34 + bob, 30, 26);
    g.strokeRect(kx - 15, ky - 34 + bob, 30, 26);
    g.fillStyle = PAPER_CREAM;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('KYC', kx, ky - 24 + bob);
    g.fillText('KEY', kx, ky - 14 + bob);
  }

  // Override Lever on Upper Balcony Left (x = 6.0, y = 4.4t)
  const lx = tx(OVERRIDE_LEVER_X_T);
  const ly = FLOOR_Y - th(4.4);
  g.fillStyle = INK_DARK;
  g.fillRect(lx - 18, ly - 10, 36, 10);
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(lx, ly - 10);
  g.lineTo(lx + (state.overridePulled ? 14 : -14), ly - 32);
  g.stroke();
  g.fillStyle = state.overridePulled ? EMERALD : VERMILION;
  g.beginPath();
  g.arc(lx + (state.overridePulled ? 14 : -14), ly - 32, 7, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.fillStyle = state.overridePulled ? EMERALD : INK_DARK;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(state.overridePulled ? 'UNLOCKED ✓' : 'OVERRIDE', lx, ly - 48);

  // Sweeping Biometric Red Laser (y = 4.45t .. 5.35t across 7.5..24.5t)
  if (state.laserTelegraphTimer > 0) {
    const lxPx = tx(state.laserX);
    const botY = FLOOR_Y - th(4.45);
    const topY = FLOOR_Y - th(5.4);
    const blink = state.animFrames % 8 < 4;
    g.strokeStyle = blink ? VERMILION : GOLD_BRIGHT;
    g.lineWidth = 2.5;
    g.setLineDash([4, 4]);
    g.strokeRect(lxPx - 10, topY, 20, botY - topY);
    g.setLineDash([]);
    g.fillStyle = VERMILION;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('SCANNING...', lxPx, topY - 8);
  } else if (state.laserActive) {
    const lxPx = tx(state.laserX);
    const topY = FLOOR_Y - th(5.38);
    const botY = FLOOR_Y - th(4.45);
    const lw = tw(0.6);
    g.fillStyle = INK_DARK;
    g.fillRect(lxPx - lw * 0.5 + 3, topY + 3, lw, botY - topY);
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(lxPx - lw * 0.5, topY, lw, botY - topY);
    g.strokeRect(lxPx - lw * 0.5, topY, lw, botY - topY);
    g.fillStyle = GOLD_BRIGHT;
    g.fillRect(lxPx - 3, topY + 4, 6, botY - topY - 8);
  }

  // Exit Vault Steel Bars when locked (x = 27.6, y = 0)
  if (!state.doorUnlocked) {
    const dx = EXIT_DOOR.x;
    const dy = EXIT_DOOR.y;
    g.fillStyle = '#4A463F';
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const bx = dx + 6 + i * 12;
      g.fillRect(bx, dy, 5, EXIT_DOOR.h);
      g.strokeRect(bx, dy, 5, EXIT_DOOR.h);
    }
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(dx - 8, dy - 22, EXIT_DOOR.w + 16, 18);
    g.strokeRect(dx - 8, dy - 22, EXIT_DOOR.w + 16, 18);
    g.fillStyle = PAPER_CREAM;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('KYC LOCKED', dx + EXIT_DOOR.w * 0.5, dy - 13);
  }

  // Beat 4 OTP Trap Zone (24.2 .. 25.4, y = 0)
  const ox = tx(OTP_ZONE_X_T);
  const ow = tw(OTP_ZONE_W_T);
  if (state.otpTriggered && !state.otpSpikesActive) {
    const ratio = Math.max(0, 1 - state.otpTimer / OTP_TELEGRAPH_S);
    g.fillStyle = state.animFrames % 6 < 3 ? GOLD_BRIGHT : VERMILION;
    g.fillRect(ox, FLOOR_Y - 8, ow, 8);
    g.fillStyle = VERMILION;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`OTP! ${Math.max(0, OTP_TELEGRAPH_S - state.otpTimer).toFixed(2)}s`, ox + ow * 0.5, FLOOR_Y - 18);
    g.fillStyle = INK_DARK;
    g.fillRect(ox, FLOOR_Y - 3, Math.round(ow * ratio), 3);
  } else if (state.otpSpikesActive) {
    const sw = ow / 3;
    const tipY = FLOOR_Y - th(1.05);
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const sx = ox + i * sw;
      g.beginPath();
      g.moveTo(sx, FLOOR_Y);
      g.lineTo(sx + sw * 0.5, tipY);
      g.lineTo(sx + sw, FLOOR_Y);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }

  // KYC Rejection or Door Unlock Banner inside upper safe margin (only after Biometric Card clears or stacked cleanly)
  const statusBanner =
    state.unlockBannerTimer > 0
      ? { text: 'DOOR UNLOCKED — AB BHAAG!', bg: EMERALD, fg: INK_DARK }
      : state.kycBannerTimer > 0
        ? { text: 'KYC REJECTED! OVERRIDE LEFT PE HAI! 🤡', bg: VERMILION, fg: PAPER_CREAM }
        : null;
  if (statusBanner) {
    const bw = 386;
    const bh = 32;
    const bx = Math.round((LOGICAL_WIDTH - bw) * 0.5);
    const by = state.cardTimer > 0 ? 68 : 14;
    g.fillStyle = INK_DARK;
    g.fillRect(bx + 4, by + 4, bw, bh);
    g.fillStyle = statusBanner.bg;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.fillRect(bx, by, bw, bh);
    g.strokeRect(bx, by, bw, bh);
    g.fillStyle = statusBanner.fg;
    g.font = '800 11.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(statusBanner.text, bx + bw * 0.5, by + bh * 0.5);
  }

  g.restore();
}

export default {
  id: 15,
  slot: 15,
  slug: 'aadat_ka_aadhaar',
  code: 'LVL 16',
  name: 'AADAT KA AADHAAR',
  adapter: true,
  narratorIntro: 'Biometric scan chal raha hai... apni aadat chhupa ke dikhao.',
  narratorShame: 'Aadhaar verify karne mein itni laashein bicha di?',
  narratorZeroDeath: 'Seedha Aadhaar-to-Bank link! Pakka robot hai kya? 🤖',
  clearTitle: 'LVL 16 CLEARED — AADHAAR LINKED! 🪪✅',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: 'Apna Aadhaar Card padh ke pehle trap se bach! Upar KYC Key uthaa, laser kood ke left Override Lever dabaa, aur aakhri darwaze se pehle OTP spike pe ek aur jump maar!',
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Over-speeding ka ₹2000 challan kat gaya!',
    'Bola tha na kangaroo mat ban!',
    'Biometric scan mein nakli nikla!',
    'Door se 2 inch pehle OTP expire ho gaya! 💀',
  ],

  /** Deterministic telemetry for F3 overlay & verification bots. */
  getLevelState() {
    if (!state) return null;
    return {
      archetype: state.archetype,
      trapMode: state.trapMode,
      cardVisible: state.cardTimer > 0,
      beat1Disabled: state.beat1Disabled,
      challanTriggered: state.challanTriggered,
      challanPopped: state.challanPopped,
      overthinkTimer: Number(state.overthinkTimer.toFixed(2)),
      overthinkCollapsed: state.overthinkCollapsed,
      easyTriggered: state.easyTriggered,
      kycGrabbed: state.kycGrabbed,
      laserActive: state.laserActive,
      laserTelegraphing: state.laserTelegraphTimer > 0,
      laserX: Number(state.laserX.toFixed(2)),
      overridePulled: state.overridePulled,
      doorUnlocked: state.doorUnlocked,
      otpTriggered: state.otpTriggered,
      otpSpikesActive: state.otpSpikesActive,
    };
  },

  init(ctx) {
    resetAttempt(ctx);
  },

  onRespawn(ctx) {
    resetAttempt(ctx);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.animFrames += 1;
    if (state.cardTimer > 0) state.cardTimer = Math.max(0, state.cardTimer - dt);
    if (state.kycBannerTimer > 0) state.kycBannerTimer = Math.max(0, state.kycBannerTimer - dt);
    if (state.unlockBannerTimer > 0) state.unlockBannerTimer = Math.max(0, state.unlockBannerTimer - dt);
    if (state.lockedDoorToastCd > 0) state.lockedDoorToastCd = Math.max(0, state.lockedDoorToastCd - dt);

    const hero = ctx.hero;
    const heroLeftT = pxToTileX(hero.x);
    const heroRightT = pxToTileX(hero.x + hero.w);
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // ── Lower Pit & Overthink Collapsed Spikes ────────────────────────────
    if (heroCenterT >= PIT_START_T && heroCenterT <= PIT_END_T && hero.y + hero.h > FLOOR_Y + 20) {
      ctx.triggerDeath('Shortcut ya jaldi baazi? Pit mein swagat hai!', 'faaah', {
        reason: 'lower_pit',
      });
      return;
    }

    if (
      state.overthinkCollapsed &&
      heroRightT > THINK_START_T &&
      heroLeftT < THINK_END_T &&
      hero.y + hero.h > FLOOR_Y + 20
    ) {
      ctx.triggerDeath('Itna sochne mein exam khatam ho jaata!', 'faaah', {
        reason: 'overthink_pit',
      });
      return;
    }

    // ── Bonus Pit Bait Brick ("EASY" @ 13.75t, 1.6t) ──────────────────────
    if (!state.easyTriggered && hero.standingPlatform === state.easyBrick) {
      state.easyTriggered = true;
      state.easyDropTimer = 0;
      ctx.narrator.roast('Shortcut ka nateeja!', { duration: 1.3, syncHud: true });
    }
    if (state.easyTriggered && !state.easyBrick.broken) {
      state.easyDropTimer += dt;
      if (state.easyDropTimer >= EASY_DROP_DELAY_S) {
        state.easyBrick.broken = true;
        ctx.audio.play('bonk', { channel: AUDIO_CHANNELS.SFX });
      }
    } else if (state.easyBrick.broken && state.easyOffsetY < 100) {
      state.easyOffsetY += 420 * dt;
    }

    // ── Beat 1: Archetype Counter-Trap ─────────────────────────────────────
    if (!state.beat1Disabled) {
      if (state.trapMode === 'SPEED') {
        if (!state.challanTriggered && heroCenterT >= CHALLAN_TRIGGER_X_T && heroBottomUpT <= 1.8) {
          state.challanTriggered = true;
          state.challanTimer = 0;
          ctx.audio.play('challan_whistle', { channel: AUDIO_CHANNELS.SFX });
          ctx.narrator.roast('SPEED CAM ON! BRAKE MAR!', { duration: 1.4, syncHud: true });
        }
        if (state.challanTriggered) {
          state.challanTimer += dt;
          if (!state.challanPopped && state.challanTimer >= CHALLAN_TELEGRAPH_S) {
            state.challanPopped = true;
            ctx.renderer.triggerShake(6, 0.14);
          }
          if (state.challanPopped && state.challanTimer <= CHALLAN_TELEGRAPH_S + 2.4) {
            const bumperBox = {
              x: tx(CHALLAN_ZONE_X_T),
              y: FLOOR_Y - th(CHALLAN_HEIGHT_T),
              w: tw(CHALLAN_ZONE_W_T),
              h: th(CHALLAN_HEIGHT_T),
            };
            if (rectsOverlap(hero, bumperBox)) {
              ctx.triggerDeath('Over-speeding ka ₹2000 challan kat gaya!', 'challan_whistle', {
                reason: 'challan_trap',
              });
              return;
            }
          } else if (state.challanPopped) {
            state.challanPopped = false;
          }
        }
      } else if (state.trapMode === 'JUMP') {
        const canopyBox = {
          x: tx(CANOPY_X_T) + 4,
          y: FLOOR_Y - th(CANOPY_BEAM_TOP_T),
          w: tw(CANOPY_W_T) - 8,
          h: th(CANOPY_BEAM_TOP_T - CANOPY_TIP_Y_T),
        };
        if (rectsOverlap(hero, canopyBox)) {
          ctx.triggerDeath('Bola tha na kangaroo mat ban!', 'chappal_slap', {
            reason: 'canopy_spikes',
          });
          return;
        }
      } else if (state.trapMode === 'THINK' && !state.overthinkCollapsed) {
        const inZone = heroRightT > THINK_START_T && heroLeftT < THINK_END_T && heroBottomUpT <= 0.4;
        if (inZone) {
          state.overthinkTimer += dt;
          if (state.overthinkTimer >= THINK_LIMIT_S) {
            state.overthinkCollapsed = true;
            state.floorMidTrap.broken = true;
            ctx.audio.play('bone_crack', { channel: AUDIO_CHANNELS.SFX });
            ctx.renderer.triggerShake(7, 0.18);
          }
        } else {
          state.overthinkTimer = Math.max(0, state.overthinkTimer - dt * 0.5);
        }
      }
    }

    // ── Beat 2: Grab KYC Key @ (25.0, 4.4t) ───────────────────────────────
    if (
      !state.kycGrabbed &&
      heroCenterT >= KYC_KEY_X_T - 0.75 &&
      heroCenterT <= KYC_KEY_X_T + 0.75 &&
      heroBottomUpT >= 4.0 &&
      heroBottomUpT <= 5.8
    ) {
      state.kycGrabbed = true;
      state.rightGateClosed = true;
      state.rightGateWall.broken = false;
      state.kycBannerTimer = 2.6;
      state.laserTelegraphTimer = LASER_TELEGRAPH_S;
      state.laserX = LASER_START_X_T;
      state.laserDir = -1;
      ctx.audio.play('kyc_rejected_buzzer', { channel: AUDIO_CHANNELS.MEME });
      ctx.audio.play('saw_gasp', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(6, 0.16);
      ctx.narrator.roast('KYC REJECTED! OVERRIDE LEFT PE HAI! 🤡', {
        duration: 2.3,
        syncHud: true,
      });
    }

    // ── Biometric Red Laser Sweeper ───────────────────────────────────────
    if (state.laserTelegraphTimer > 0) {
      state.laserTelegraphTimer = Math.max(0, state.laserTelegraphTimer - dt);
      if (state.laserTelegraphTimer <= 0 && !state.overridePulled) {
        state.laserActive = true;
      }
    } else if (state.laserActive) {
      state.laserX += state.laserDir * LASER_SPEED_T_S * dt;
      if (state.laserX <= LASER_MIN_X_T) {
        state.laserX = LASER_MIN_X_T;
        state.laserDir = 1;
      } else if (state.laserX >= LASER_MAX_X_T) {
        state.laserX = LASER_MAX_X_T;
        state.laserDir = -1;
      }

      const laserBox = {
        x: tx(state.laserX - 0.24),
        y: FLOOR_Y - th(5.38),
        w: tw(0.48),
        h: th(0.92),
      };
      if (rectsOverlap(hero, laserBox)) {
        ctx.triggerDeath('Biometric scan mein nakli nikla!', 'rajpal_shock', {
          reason: 'biometric_laser',
        });
        return;
      }
    }

    // ── Beat 3: Pull Override Lever @ (6.0, 4.4t) ─────────────────────────
    if (
      state.kycGrabbed &&
      !state.overridePulled &&
      heroCenterT >= OVERRIDE_LEVER_X_T - 0.8 &&
      heroCenterT <= OVERRIDE_LEVER_X_T + 0.8 &&
      heroBottomUpT >= 4.0 &&
      heroBottomUpT <= 5.8
    ) {
      state.overridePulled = true;
      state.laserActive = false;
      state.laserTelegraphTimer = 0;
      state.rightGateClosed = false;
      state.rightGateWall.broken = true;
      state.beat1Disabled = true;
      state.floorMidTrap.broken = false;
      state.doorUnlocked = true;
      state.unlockBannerTimer = 2.2;
      ctx.audio.play('vault_unlock_clank', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      ctx.narrator.roast('DOOR UNLOCKED — AB BHAAG!', { duration: 2.0, syncHud: true });
    }

    // ── Beat 4: Final "OTP EXPIRED" Spike Trap (24.2 .. 25.4t, y = 0) ──────
    if (state.overridePulled && !state.otpTriggered && heroCenterT >= OTP_TRIGGER_X_T) {
      state.otpTriggered = true;
      state.otpTimer = 0;
      ctx.audio.play('challan_whistle', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('OTP EXPIRED! EK AUR JUMP!', { duration: 1.8, syncHud: true });
    }
    if (state.otpTriggered && !state.otpSpikesActive) {
      state.otpTimer += dt;
      if (state.otpTimer >= OTP_TELEGRAPH_S) {
        state.otpSpikesActive = true;
        ctx.renderer.triggerShake(6, 0.12);
      }
    }
    if (state.otpSpikesActive) {
      const otpBox = {
        x: tx(OTP_ZONE_X_T) + 4,
        y: FLOOR_Y - th(1.02),
        w: tw(OTP_ZONE_W_T) - 8,
        h: th(1.02),
      };
      if (rectsOverlap(hero, otpBox)) {
        ctx.triggerDeath('Door se 2 inch pehle OTP expire ho gaya! 💀', 'emotional_damage', {
          reason: 'otp_spike',
        });
      }
    }
  },

  onExit(ctx) {
    if (!state) return false;
    if (!state.doorUnlocked) {
      // Bounce hero back cleanly when attempting locked KYC vault door
      ctx.hero.x = Math.min(ctx.hero.x, tx(26.4));
      ctx.hero.vx = -260;
      ctx.hero.vy = -190;
      ctx.hero.grounded = false;
      if (state.lockedDoorToastCd <= 0) {
        state.lockedDoorToastCd = 1.1;
        ctx.audio.play('wrong', { channel: AUDIO_CHANNELS.SFX });
        ctx.ui.showToast?.('Bina KYC ke entry nahi, Sharma Ji ke bete!', 2200);
        ctx.narrator.roast('Bina KYC ke entry nahi, Sharma Ji ke bete!', {
          duration: 1.8,
          syncHud: true,
        });
      }
      return false;
    }
    return true;
  },

  dispose() {
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `L16 Arch=${state.archetype} Mode=${state.trapMode} HeroX=${hx}t`,
      `KYC=${state.kycGrabbed} Laser=${state.laserActive ? state.laserX.toFixed(1) : 'OFF'} Over=${state.overridePulled} OTP=${state.otpSpikesActive}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawArenaAndPlatforms(g);
  },

  draw(ctx, g) {
    void ctx;
    drawBeat1Traps(g);
    drawObjectivePropsAndLaser(g);
    drawBiometricCard(g);
  },
};
