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
const PAPER_RULE = '#DFD9CA';
const TERRACOTTA = '#C86442';
const TERRACOTTA_DARK = '#934128';
const ROYAL_AMBER = '#F2A33A';
const GOLD_BRIGHT = '#FFD60A';
const VERMILION = '#F04E36';
const EMERALD = '#10B981';
const STEEL_GRAY = '#64748B';
const STEEL_LIGHT = '#CBD5E1';

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const INITIAL_EMI_JUMPS = 7;
const ZERO_JUMP_STUCK_LIMIT_S = 2.2;

const SPAWN_X_T = 1.6;
const PIT_1_START_T = 8.6;
const PIT_1_END_T = 10.8; // 2.2t wide
const PIT_2_START_T = 15.5;
const PIT_2_END_T = 17.8; // 2.3t wide

const LED_1_SPEC = Object.freeze({ x: 18.2, topT: 2.1, w: 3.0, h: 0.5 });
const LED_2_SPEC = Object.freeze({ x: 20.4, topT: 4.1, w: 2.5, h: 0.5 });
const LED_3_SPEC = Object.freeze({ x: 24.0, topT: 5.6, w: 3.0, h: 0.5 });
const VAULT_ROOF_SPEC = Object.freeze({ x: 25.5, bottomT: 3.2, h: 0.6, w: 4.5 });

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.2, y: 0, w: 1.5, h: 2.4 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

// Beat 1: Fake chalk & dropping terracotta Matkas
const CHALK_SIGN_X_T = 4.35;
const MATKA_XS_T = Object.freeze([3.6, 5.1, 6.6]);
const MATKA_W_T = 0.85;
const MATKA_H_T = 0.85;
const MATKA_START_BOTTOM_T = 3.3;
const MATKA_DROP_PER_JUMP_T = 0.55;

// Beat 2: +5 FREE JUMPS (36% APR Loan Chain) + FORECLOSE ANVIL
const LOAN_CHEST_RECT = Object.freeze(rectTiles({ x: 13.65, y: 3.78, w: 1.45, h: 0.84 }));
const ANVIL_RECT = Object.freeze(rectTiles({ x: 11.35, y: 0, w: 0.9, h: 0.78 }));
const CHAIN_GRACE_S = 0.35;

// Beat 3: Processing Fee edge spike on LED_2 + NOC Stamp on LED_3
const PROCESSING_TRIGGER_X_T = 21.5;
const PROCESSING_ZONE_X_T = 22.2;
const PROCESSING_ZONE_W_T = 0.7;
const PROCESSING_TELEGRAPH_S = 0.28;
const NOC_RECT = Object.freeze(rectTiles({ x: 25.85, y: 5.65, w: 0.9, h: 0.88 }));

// Beat 4: +18% GST slamming rubber stamp under Exit Vault Roof (x = 26.0..27.1)
const GST_ZONE_X_T = 26.0;
const GST_ZONE_W_T = 1.1;
const GST_STAMP_H_T = 1.12;
const GST_OPEN_BOTTOM_T = 2.08; // Leaves 66.5px clear headroom (< 3.2t roof underside)
const GST_CYCLE_OPEN_S = 0.7;
const GST_CYCLE_TELEGRAPH_S = 0.3;
const GST_CYCLE_SLAM_S = 0.75;
const GST_CYCLE_TOTAL_S = GST_CYCLE_OPEN_S + GST_CYCLE_TELEGRAPH_S + GST_CYCLE_SLAM_S; // 1.75s
const GST_ON_NOC_PHASE_S = 0.2;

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

function buildArchetypeBankTag(archetype) {
  switch (archetype) {
    case 'JUMP_ADDICT':
      return 'CIBIL: KANGAROO — NO FREE BOUNCE';
    case 'SPEEDRUNNER':
      return 'BRAKE-FAIL EMI — MAX 7 JUMPS';
    case 'OVERTHINKER':
      return 'OVERTHINK TAX — ZERO GRACE PERIOD';
    case 'EDGE_CAMPER':
      return 'KINARA ACCOUNT — GST EXTRA';
    default:
      return 'SANCTIONED QUOTA: 7 JUMPS ONLY';
  }
}

let state = null;

function createInitialState(ctx) {
  const archetype = ctx.playstyle?.getArchetype?.() || playstyleProfiler.getArchetype();

  const floorLeft = {
    id: 'emi-floor-left',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(PIT_1_START_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorMid = {
    id: 'emi-floor-mid',
    x: tx(PIT_1_END_T),
    y: FLOOR_Y,
    w: tw(PIT_2_START_T - PIT_1_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorRight = {
    id: 'emi-floor-right',
    x: tx(PIT_2_END_T),
    y: FLOOR_Y,
    w: tw(30.0 - PIT_2_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const led1 = buildFloatingPlat('emi-led-1', LED_1_SPEC);
  const led2 = buildFloatingPlat('emi-led-2', LED_2_SPEC);
  const led3 = buildFloatingPlat('emi-led-3', LED_3_SPEC);
  const vaultRoof = {
    id: 'emi-vault-roof',
    ...rectTiles({
      x: VAULT_ROOF_SPEC.x,
      y: VAULT_ROOF_SPEC.bottomT,
      w: VAULT_ROOF_SPEC.w,
      h: VAULT_ROOF_SPEC.h,
    }),
    type: 'solid',
    oneWay: false,
    broken: false,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,
    archetype,
    bankTag: buildArchetypeBankTag(archetype),

    floorLeft,
    floorMid,
    floorRight,
    led1,
    led2,
    led3,
    vaultRoof,

    // EMI Budget & jump lock tracking
    emiJumps: INITIAL_EMI_JUMPS,
    usedJumps: 0,
    prevGrounded: true,
    emiLocked: false,
    lockedJumpAttempts: 0,
    zeroJumpStuckTimer: 0,
    pillFlashTimer: 0,
    pillFlashColor: EMERALD,

    // Beat 1: Matkas
    matkaDropT: 0,
    matkaTargetDropT: 0,

    // Beat 2: Loan & Foreclose Anvil
    loanChestGrabbed: false,
    loanChained: false,
    loanElapsed: 0,
    foreclosed: false,
    anvilSparks: [],

    // Beat 3: Processing Fee & NOC
    processingTriggered: false,
    processingTimer: 0,
    processingSpikesActive: false,
    nocGrabbed: false,
    doorUnlocked: false,
    nocBannerTimer: 0,
    lockedDoorToastCd: 0,

    // Beat 4: +18% GST Stamp
    gstCycleTimer: 0,
    gstPhase: 'OPEN',
    gstBottomT: GST_OPEN_BOTTOM_T,
    gstDangerous: false,
    gstImpactCooldown: 0,
    gstDust: [],
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorLeft,
    state.floorMid,
    state.floorRight,
    state.led1,
    state.led2,
    state.led3,
    state.vaultRoof,
  ];
}

function resetAttempt(ctx) {
  ctx.input?.setJumpLocked?.(false);
  state = createInitialState(ctx);
  syncPlatforms(ctx);
  ctx.narrator.say('Sirf 7 Jumps sanction hue hain. Chalk pe mat bharosa karna.');
}

function spawnAnvilSparks() {
  state.anvilSparks = [];
  const cx = ANVIL_RECT.x + ANVIL_RECT.w * 0.5;
  const cy = ANVIL_RECT.y + 8;
  for (let i = 0; i < 12; i++) {
    const angle = (-Math.PI * 0.9) + (i / 11) * (Math.PI * 0.8);
    const speed = 110 + (i % 3) * 55;
    state.anvilSparks.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      life: 0.48,
      maxLife: 0.48,
      size: i % 2 === 0 ? 5 : 3.5,
    });
  }
}

function spawnGstDust() {
  state.gstDust = [];
  const cx = tx(GST_ZONE_X_T + GST_ZONE_W_T * 0.5);
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const mag = 50 + (i % 4) * 35;
    state.gstDust.push({
      x: cx + side * 14,
      y: FLOOR_Y - 4,
      vx: side * mag,
      vy: -25 - (i % 3) * 18,
      life: 0.36,
      maxLife: 0.36,
      r: 4 + (i % 2) * 2,
    });
  }
}

// ─── Canvas Drawing Helpers (Strict Paper-Ink, Zero ctx.filter) ────────────
function drawRuledPaperOverlay(g) {
  // Subtle ledger ruling lines across background walls
  g.save();
  g.strokeStyle = PAPER_RULE;
  g.lineWidth = 1;
  for (let y = 52; y < FLOOR_Y; y += 28) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(LOGICAL_WIDTH, y);
    g.stroke();
  }
  // Vertical passbook red margin line
  g.strokeStyle = 'rgba(240, 78, 54, 0.28)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(tx(2.6), 0);
  g.lineTo(tx(2.6), FLOOR_Y);
  g.stroke();

  // Pit caution edges
  const drawPitEdge = (startT, endT) => {
    const px = tx(startT);
    const pw = tw(endT - startT);
    g.fillStyle = 'rgba(240, 78, 54, 0.14)';
    g.fillRect(px, FLOOR_Y, pw, FLOOR_H);
    g.fillStyle = VERMILION;
    g.fillRect(px - 4, FLOOR_Y, 6, 12);
    g.fillRect(px + pw - 2, FLOOR_Y, 6, 12);
  };
  drawPitEdge(PIT_1_START_T, PIT_1_END_T);
  drawPitEdge(PIT_2_START_T, PIT_2_END_T);

  // Floating step platforms (Paper-Ink cream planks)
  const plats = [
    { plat: state.led1, label: 'STEP 1' },
    { plat: state.led2, label: 'STEP 2' },
    { plat: state.led3, label: 'NOC DESK' },
  ];
  for (const item of plats) {
    const p = item.plat;
    g.fillStyle = INK_DARK;
    g.fillRect(p.x + 3, p.y + 4, p.w, p.h);
    g.fillStyle = PAPER_CREAM;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(p.x, p.y, p.w, p.h);
    g.strokeRect(p.x, p.y, p.w, p.h);

    g.fillStyle = ROYAL_AMBER;
    g.fillRect(p.x + 2, p.y + 2, p.w - 4, 4);

    g.fillStyle = INK_DARK;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(item.label, p.x + p.w * 0.5, p.y + p.h * 0.62);
  }

  // Exit Vault Roof (heavy solid reinforced concrete bank beam)
  const vr = state.vaultRoof;
  g.fillStyle = INK_DARK;
  g.fillRect(vr.x + 4, vr.y + 4, vr.w, vr.h);
  g.fillStyle = STEEL_LIGHT;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.fillRect(vr.x, vr.y, vr.w, vr.h);
  g.strokeRect(vr.x, vr.y, vr.w, vr.h);

  g.fillStyle = INK_DARK;
  g.font = '900 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('VAULT ROOF • NO DROP', vr.x + vr.w * 0.5, vr.y + vr.h * 0.5);

  // Fake "⚠ DANGER! JUMP!" Chalk Signboard on floor background (hero walks cleanly in front)
  const signX = tx(CHALK_SIGN_X_T);
  const signW = 94;
  const signH = 42;
  const signY = FLOOR_Y - signH - 12;

  g.fillStyle = INK_DARK;
  g.fillRect(signX - 3, signY + signH - 2, 6, 14);
  g.fillRect(signX - signW * 0.5 + 3, signY + 3, signW, signH);
  g.fillStyle = '#2B3331';
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.fillRect(signX - signW * 0.5, signY, signW, signH);
  g.strokeRect(signX - signW * 0.5, signY, signW, signH);

  g.fillStyle = '#FEF3C7';
  g.font = '900 10px "JetBrains Mono", monospace';
  g.fillText('! DANGER !', signX, signY + 13);
  g.fillStyle = VERMILION;
  g.font = '900 11px "JetBrains Mono", monospace';
  g.fillText('JUMP HERE ↑', signX, signY + 29);

  g.strokeStyle = '#94A3B8';
  g.setLineDash([4, 4]);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(signX - 38, FLOOR_Y - 2);
  g.lineTo(signX + 38, FLOOR_Y - 2);
  g.stroke();
  g.setLineDash([]);

  g.restore();
}

function drawFakeChalkAndMatkas(g) {
  g.save();

  // Three Terracotta Matkas (drop 0.55t per jump)
  const dropBottomT = Math.max(0.25, MATKA_START_BOTTOM_T - state.matkaDropT);
  const mW = tw(MATKA_W_T);
  const mH = th(MATKA_H_T);
  const mY = tyFromFloor(dropBottomT, MATKA_H_T);

  for (let i = 0; i < MATKA_XS_T.length; i++) {
    const mx = tx(MATKA_XS_T[i]);
    const centerX = mx + mW * 0.5;

    // Hanging taut rope from ceiling
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(centerX, 0);
    g.lineTo(centerX, mY + 2);
    g.stroke();

    // Knot collar
    g.fillStyle = ROYAL_AMBER;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(centerX - 6, mY - 3, 12, 6);
    g.strokeRect(centerX - 6, mY - 3, 12, 6);

    // Clay pot shadow + rounded pot body
    const rx = mW * 0.48;
    const ry = mH * 0.44;
    const cy = mY + mH * 0.56;

    g.fillStyle = INK_DARK;
    g.beginPath();
    g.ellipse(centerX + 3, cy + 3, rx, ry, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = TERRACOTTA;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.ellipse(centerX, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Terracotta neck rim
    g.fillStyle = TERRACOTTA_DARK;
    g.fillRect(centerX - 8, mY + 2, 16, 6);
    g.strokeRect(centerX - 8, mY + 2, 16, 6);

    // Cream chalk stripe & crack marks when lowered
    g.strokeStyle = PAPER_CREAM;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(centerX - rx * 0.72, cy);
    g.lineTo(centerX + rx * 0.72, cy);
    g.stroke();

    if (state.usedJumps > 0) {
      g.strokeStyle = INK_DARK;
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(centerX - 3, cy - 8);
      g.lineTo(centerX + 3, cy - 1);
      g.lineTo(centerX - 2, cy + 6);
      g.stroke();
    }
  }

  g.restore();
}

function drawLoanChestAndAnvil(ctx, g) {
  g.save();

  // 1. "+5 FREE JUMPS (0% EMI*)" Chest
  if (!state.loanChestGrabbed) {
    const bob = Math.sin(state.animFrames * 0.11) * 3;
    const x = LOAN_CHEST_RECT.x;
    const y = LOAN_CHEST_RECT.y + bob;
    const w = LOAN_CHEST_RECT.w;
    const h = LOAN_CHEST_RECT.h;

    g.fillStyle = INK_DARK;
    g.fillRect(x + 3, y + 3, w, h);
    g.fillStyle = GOLD_BRIGHT;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);

    // Chest band
    g.fillStyle = ROYAL_AMBER;
    g.fillRect(x + 2, y + h * 0.42, w - 4, 6);

    g.fillStyle = INK_DARK;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('+5 LOAN', x + w * 0.5, y + 9);
    g.font = '800 7px "JetBrains Mono", monospace';
    g.fillText('0% EMI*', x + w * 0.5, y + h - 6);

    // Banner floating above chest
    const tagW = 96;
    const tagX = Math.round(x + w * 0.5 - tagW * 0.5);
    g.fillStyle = INK_DARK;
    g.fillRect(tagX + 2, y - 20, tagW, 16);
    g.fillStyle = EMERALD;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(tagX, y - 22, tagW, 16);
    g.strokeRect(tagX, y - 22, tagW, 16);
    g.fillStyle = INK_DARK;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.fillText('+5 FREE JUMPS!', x + w * 0.5, y - 14);
  }

  // 2. FORECLOSE ANVIL @ x = 11.15t
  const ax = ANVIL_RECT.x;
  const ay = ANVIL_RECT.y;
  const aw = ANVIL_RECT.w;
  const ah = ANVIL_RECT.h;
  const anvilArmed = state.loanChained;
  const pulse = anvilArmed && (Math.floor(state.animFrames / 10) % 2 === 0);

  // Base shadow
  g.fillStyle = INK_DARK;
  g.fillRect(ax + 3, ay + 6, aw, ah - 3);
  // Horn + Anvil body
  g.fillStyle = anvilArmed ? (pulse ? GOLD_BRIGHT : ROYAL_AMBER) : STEEL_GRAY;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(ax - 5, ay + 6);
  g.lineTo(ax + aw + 3, ay + 6);
  g.lineTo(ax + aw - 2, ay + 14);
  g.lineTo(ax + aw - 5, ay + ah);
  g.lineTo(ax + 5, ay + ah);
  g.lineTo(ax + 3, ay + 14);
  g.closePath();
  g.fill();
  g.stroke();

  g.fillStyle = INK_DARK;
  g.font = '900 7.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const anvilLabel = anvilArmed
    ? 'FORECLOSE HERE'
    : state.foreclosed
      ? 'LOAN CLOSED ✓'
      : 'ANVIL [SLEEP]';
  g.fillStyle = anvilArmed ? INK_DARK : '#475569';
  g.fillText(anvilLabel, ax + aw * 0.5, ay - 9);

  // 3. Ball-and-chain attached to hero while loanChained
  if (state.loanChained && ctx.hero) {
    const h = ctx.hero;
    const ankleX = h.x + h.w * 0.25;
    const ankleY = h.y + h.h - 4;
    const dragDir = h.facing >= 0 ? -1 : 1;
    const ballX = ankleX + dragDir * 22;
    const ballY = Math.min(FLOOR_Y - 8, h.y + h.h - 7 + Math.abs(Math.sin(state.animFrames * 0.22)) * 3);

    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(ankleX, ankleY);
    g.lineTo(ballX, ballY);
    g.stroke();
    g.setLineDash([]);

    g.fillStyle = INK_DARK;
    g.beginPath();
    g.arc(ballX, ballY, 8.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = VERMILION;
    g.font = '900 7.5px "JetBrains Mono", monospace';
    g.fillText('36%', ballX, ballY + 0.5);
  }

  // 4. Anvil shatter sparks
  for (const sp of state.anvilSparks) {
    const alpha = Math.max(0, sp.life / sp.maxLife);
    g.globalAlpha = alpha;
    g.fillStyle = GOLD_BRIGHT;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 1.5;
    g.fillRect(sp.x - sp.size * 0.5, sp.y - sp.size * 0.5, sp.size, sp.size);
    g.strokeRect(sp.x - sp.size * 0.5, sp.y - sp.size * 0.5, sp.size, sp.size);
  }
  g.globalAlpha = 1;

  g.restore();
}

function drawProcessingAndNocAndGst(g) {
  g.save();

  // 1. Beat 3 Processing Fee spike zone on LED_2 (x = 22.4..23.1, top = 4.1t)
  const spX = tx(PROCESSING_ZONE_X_T);
  const spW = tw(PROCESSING_ZONE_W_T);
  const led2TopY = tyFromFloor(LED_2_SPEC.topT, 0);

  if (state.processingSpikesActive) {
    const spH = th(0.76);
    const count = 3;
    const triW = spW / count;
    for (let i = 0; i < count; i++) {
      const bx = spX + i * triW;
      g.fillStyle = VERMILION;
      g.strokeStyle = INK_DARK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(bx, led2TopY);
      g.lineTo(bx + triW * 0.5, led2TopY - spH);
      g.lineTo(bx + triW, led2TopY);
      g.closePath();
      g.fill();
      g.stroke();
    }
    g.fillStyle = VERMILION;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('PROC. FEE!', spX + spW * 0.5, led2TopY - spH - 8);
  } else if (state.processingTriggered) {
    // Active telegraph stripe
    g.fillStyle = GOLD_BRIGHT;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(spX, led2TopY - 8, spW, 8);
    g.strokeRect(spX, led2TopY - 8, spW, 8);
    g.fillStyle = VERMILION;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('⚠ FEE!', spX + spW * 0.5, led2TopY - 14);
  }

  // 2. NOC Stamp Collectible @ x = 25.85, 5.65t on LED_3
  if (!state.nocGrabbed) {
    const floatY = Math.sin(state.animFrames * 0.1) * 3;
    const nx = NOC_RECT.x;
    const ny = NOC_RECT.y + floatY;
    const nw = NOC_RECT.w;
    const nh = NOC_RECT.h;

    g.fillStyle = INK_DARK;
    g.fillRect(nx + 3, ny + 3, nw, nh);
    g.fillStyle = EMERALD;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(nx, ny, nw, nh);
    g.strokeRect(nx, ny, nw, nh);

    g.fillStyle = PAPER_CREAM;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('NOC', nx + nw * 0.5, ny + nh * 0.38);
    g.font = '800 7.5px "JetBrains Mono", monospace';
    g.fillText('STAMP', nx + nw * 0.5, ny + nh * 0.72);
  } else if (state.nocBannerTimer > 0) {
    g.fillStyle = EMERALD;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('NOC APPROVED ✓', NOC_RECT.x + NOC_RECT.w * 0.5, NOC_RECT.y - 6);
  }

  // 3. Beat 4: "+18% GST" Slamming Rubber Stamp (x = 26.0..27.1 under Vault Roof)
  const gx = tx(GST_ZONE_X_T);
  const gw = tw(GST_ZONE_W_T);
  const gh = th(GST_STAMP_H_T);
  const gy = tyFromFloor(state.gstBottomT, GST_STAMP_H_T);
  const roofUndersideY = tyFromFloor(VAULT_ROOF_SPEC.bottomT, 0);

  // Piston rod connecting stamp top to Vault Roof underside
  const pistonTop = roofUndersideY;
  const pistonH = Math.max(0, gy - pistonTop);
  if (pistonH > 0) {
    g.fillStyle = STEEL_GRAY;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(gx + gw * 0.5 - 5, pistonTop, 10, pistonH);
    g.strokeRect(gx + gw * 0.5 - 5, pistonTop, 10, pistonH);
  }

  // Floor warning pad
  g.fillStyle =
    state.gstPhase === 'SLAMMED'
      ? 'rgba(240, 78, 54, 0.35)'
      : state.gstPhase === 'TELEGRAPH'
        ? 'rgba(255, 214, 10, 0.45)'
        : 'rgba(100, 116, 139, 0.2)';
  g.fillRect(gx, FLOOR_Y - 5, gw, 5);

  // Rubber stamp block (wooden handle + crimson rubber base)
  const shakeX =
    state.gstPhase === 'TELEGRAPH' ? (state.animFrames % 2 === 0 ? -2 : 2) : 0;
  g.fillStyle = INK_DARK;
  g.fillRect(gx + shakeX + 3, gy + 3, gw, gh);
  g.fillStyle = state.gstPhase === 'TELEGRAPH' ? GOLD_BRIGHT : ROYAL_AMBER;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.fillRect(gx + shakeX, gy, gw, gh - 8);
  g.strokeRect(gx + shakeX, gy, gw, gh - 8);

  // Crimson ink rubber pad at bottom of stamp
  g.fillStyle = VERMILION;
  g.fillRect(gx + shakeX, gy + gh - 9, gw, 9);
  g.strokeRect(gx + shakeX, gy + gh - 9, gw, 9);

  g.fillStyle = INK_DARK;
  g.font = '900 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('+18%', gx + shakeX + gw * 0.5, gy + 10);
  g.fillText('GST!', gx + shakeX + gw * 0.5, gy + 21);

  // GST Slam dust puffs
  for (const d of state.gstDust) {
    g.globalAlpha = Math.max(0, d.life / d.maxLife) * 0.85;
    g.fillStyle = PAPER_CREAM;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.globalAlpha = 1;

  // Exit lock indicator
  if (!state.doorUnlocked) {
    g.fillStyle = INK_DARK;
    g.fillRect(EXIT_DOOR.x - 10, EXIT_DOOR.y - 22, EXIT_DOOR.w + 24, 16);
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(EXIT_DOOR.x - 12, EXIT_DOOR.y - 24, EXIT_DOOR.w + 24, 16);
    g.strokeRect(EXIT_DOOR.x - 12, EXIT_DOOR.y - 24, EXIT_DOOR.w + 24, 16);
    g.fillStyle = PAPER_CREAM;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.fillText('NEED NOC 🔒', EXIT_DOOR.x + EXIT_DOOR.w * 0.5, EXIT_DOOR.y - 16);
  }

  g.restore();
}

function drawPassbookHud(g) {
  g.save();

  // Top-Center RBI / Bank Passbook EMI Pill
  const pillW = 296;
  const pillH = 38;
  const pillX = Math.round((LOGICAL_WIDTH - pillW) * 0.5);
  const pillY = 12;

  let fill = PAPER_CREAM;
  let fg = INK_DARK;
  let mainText = `JUMP EMI: ${state.emiJumps} LEFT`;
  if (state.emiJumps === 0) {
    fill = VERMILION;
    fg = PAPER_CREAM;
    mainText = 'EMI ZERO! JUMP LOCKED!';
  } else if (state.emiJumps <= 2) {
    fill = ROYAL_AMBER;
    fg = INK_DARK;
    mainText = `! JUMP EMI: ${state.emiJumps} LEFT !`;
  }

  if (state.pillFlashTimer > 0 && Math.floor(state.animFrames / 4) % 2 === 0) {
    fill = state.pillFlashColor;
    fg = INK_DARK;
  }

  g.fillStyle = INK_DARK;
  g.fillRect(pillX + 4, pillY + 4, pillW, pillH);
  g.fillStyle = fill;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.fillRect(pillX, pillY, pillW, pillH);
  g.strokeRect(pillX, pillY, pillW, pillH);

  g.fillStyle = fg;
  g.font = '900 13.5px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(mainText, pillX + pillW * 0.5, pillY + 14);

  g.font = '800 8.5px "JetBrains Mono", monospace';
  const subText = state.emiJumps === 0
    ? 'NEXT JUMP = BANK SEIZURE!'
    : state.loanChained
      ? '36% APR ACTIVE (-35% JUMP)'
      : state.bankTag;
  g.fillText(subText, pillX + pillW * 0.5, pillY + 29);

  g.restore();
}

export default {
  id: 16,
  slot: 16,
  slug: 'jump_ka_emi',
  code: 'LVL 17',
  name: 'JUMP KA EMI',
  adapter: true,
  narratorIntro: 'Sirf 7 Jumps sanction hue hain. Har jump pe EMI kategi — aur Matka bhi girega!',
  narratorShame: '7 jumps bhi bacha nahi paaye? CIBIL score minus mein chala gaya!',
  narratorZeroDeath: 'Exact EMI calculation, ZERO loan default! Pakka CA hai kya? 🏦',
  clearTitle: 'LVL 17 CLEARED — LOAN CLOSED (NOC)! 🏦✅',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: 'Pehle chalk sign pe mat kood—woh sirf jhooth hai! Pit 1 & Pit 2 paar karke +5 FREE JUMPS se door reh (warna Anvil pe foreclose kar), LED_2 spike se pehle kood, NOC utha, aur +18% GST hatne pe nikal!',
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Jump ka EMI bounce ho gaya! Bank ne pair zabt kar liye! 🏦💀',
    'Chalk pe bharosa kiya? Matka phoot gaya sar pe! 🏺💀',
    'Free jumps ke chhakkar mein 36% APR chain lag gayi!',
    'Exit gate pe +18% GST lag gaya! Account nil! 🧾💀',
  ],

  /** Deterministic telemetry for F3 overlay & verification bots. */
  getLevelState() {
    if (!state) return null;
    return {
      archetype: state.archetype,
      emiJumps: state.emiJumps,
      usedJumps: state.usedJumps,
      emiLocked: state.emiLocked,
      lockedJumpAttempts: state.lockedJumpAttempts,
      matkaDropT: Number(state.matkaDropT.toFixed(2)),
      loanChestGrabbed: state.loanChestGrabbed,
      loanChained: state.loanChained,
      foreclosed: state.foreclosed,
      processingTriggered: state.processingTriggered,
      processingSpikesActive: state.processingSpikesActive,
      nocGrabbed: state.nocGrabbed,
      doorUnlocked: state.doorUnlocked,
      gstPhase: state.gstPhase,
      gstDangerous: state.gstDangerous,
      gstBottomT: Number(state.gstBottomT.toFixed(2)),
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
    if (state.pillFlashTimer > 0) state.pillFlashTimer = Math.max(0, state.pillFlashTimer - dt);
    if (state.nocBannerTimer > 0) state.nocBannerTimer = Math.max(0, state.nocBannerTimer - dt);
    if (state.lockedDoorToastCd > 0) {
      state.lockedDoorToastCd = Math.max(0, state.lockedDoorToastCd - dt);
    }
    if (state.gstImpactCooldown > 0) {
      state.gstImpactCooldown = Math.max(0, state.gstImpactCooldown - dt);
    }

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // Update FX particles
    for (let i = state.anvilSparks.length - 1; i >= 0; i--) {
      const sp = state.anvilSparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 420 * dt;
      sp.life -= dt;
      if (sp.life <= 0) state.anvilSparks.splice(i, 1);
    }
    for (let i = state.gstDust.length - 1; i >= 0; i--) {
      const d = state.gstDust[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 90 * dt;
      d.life -= dt;
      if (d.life <= 0) state.gstDust.splice(i, 1);
    }

    // ── Pit 1 & Pit 2 Falls ─────────────────────────────────────────────────
    const inPit1 = heroCenterT >= PIT_1_START_T && heroCenterT <= PIT_1_END_T;
    const inPit2 = heroCenterT >= PIT_2_START_T && heroCenterT <= PIT_2_END_T;
    if ((inPit1 || inPit2) && hero.y + hero.h > FLOOR_Y + 20) {
      ctx.input?.setJumpLocked?.(false);
      ctx.triggerDeath('EMI skip karke seedha khaai mein?!', 'faaah', {
        reason: 'emi_pit',
      });
      return;
    }

    // ── Track Genuine Takeoff on Tick Following Grounded Jump ─────────────
    if (state.prevGrounded && !hero.grounded && hero.vy < -100) {
      // Genuine jump started in previous physics step
      if (state.emiJumps > 0) {
        state.emiJumps -= 1;
        state.usedJumps += 1;
        state.matkaTargetDropT = state.usedJumps * MATKA_DROP_PER_JUMP_T;
        state.pillFlashTimer = 0.25;
        state.pillFlashColor = state.emiJumps <= 2 ? ROYAL_AMBER : GOLD_BRIGHT;
        ctx.audio.play('matka_crack_drop', { channel: AUDIO_CHANNELS.SFX });

        if (state.emiJumps === 0) {
          state.emiLocked = true;
          ctx.input?.setJumpLocked?.(true);
          ctx.narrator.roast('JUMP EMI KHATAM! Ek aur jump dabaya toh Bank Seizure!', {
            duration: 2.3,
            syncHud: true,
          });
        }
      }

      // Apply exact -35% jump impulse while 36% APR Loan Chain is active
      if (state.loanChained) {
        const chainedLaunchVy = PHYSICS.JUMP_VELOCITY * 0.65;
        const fullLaunchMove = (PHYSICS.JUMP_VELOCITY + PHYSICS.GRAVITY * dt) * dt;
        const chainedMove = (chainedLaunchVy + PHYSICS.GRAVITY * dt) * dt;
        hero.y += chainedMove - fullLaunchMove;
        hero.vy = chainedLaunchVy + PHYSICS.GRAVITY * dt;
      }
    }
    state.prevGrounded = Boolean(hero.grounded);

    // ── EMI Bounce / Anti-Softlock at Zero Jumps ────────────────────────────
    if (state.emiJumps === 0) {
      if (!state.emiLocked) {
        state.emiLocked = true;
        ctx.input?.setJumpLocked?.(true);
      }
      if (ctx.input?.lockedJumpJustPressed) {
        state.lockedJumpAttempts += 1;
        if (state.lockedJumpAttempts >= 2) {
          ctx.input?.setJumpLocked?.(false);
          ctx.triggerDeath(
            'Jump ka EMI bounce ho gaya! Bank ne pair zabt kar liye! 🏦💀',
            'emi_bounce_siren',
            { reason: 'emi_bounce' },
          );
          return;
        }
        ctx.audio.play('emi_bounce_siren', { channel: AUDIO_CHANNELS.SFX });
        ctx.renderer.triggerShake(5, 0.14);
        ctx.narrator.roast('🚨 EMI ZERO! 1 more jump = BANK SEIZURE!', {
          duration: 1.8,
          syncHud: true,
        });
      }

      // Auto Bank Seizure if stranded where remaining path strictly requires a jump
      const needsClimb = !state.nocGrabbed && (heroCenterT < 23.8 || heroBottomUpT < 4.0);
      const beforePit2 = heroCenterT < PIT_2_END_T;
      if (hero.grounded && (beforePit2 || needsClimb)) {
        state.zeroJumpStuckTimer += dt;
        if (state.zeroJumpStuckTimer >= ZERO_JUMP_STUCK_LIMIT_S) {
          ctx.input?.setJumpLocked?.(false);
          ctx.triggerDeath(
            'Zero jumps bache hain — Bank ne EMI default declare kar diya! 🏦💀',
            'emi_bounce_siren',
            { reason: 'emi_bounce' },
          );
          return;
        }
      } else {
        state.zeroJumpStuckTimer = 0;
      }
    }

    // ── Beat 1: Matka Drop & Bonk Hitbox ────────────────────────────────────
    if (state.matkaDropT < state.matkaTargetDropT) {
      state.matkaDropT = Math.min(state.matkaTargetDropT, state.matkaDropT + dt * 5.0);
    }
    const matkaBottomT = Math.max(0.25, MATKA_START_BOTTOM_T - state.matkaDropT);
    const matkaY = tyFromFloor(matkaBottomT, MATKA_H_T);
    for (let i = 0; i < MATKA_XS_T.length; i++) {
      const mBox = {
        x: tx(MATKA_XS_T[i]) + 4,
        y: matkaY + 4,
        w: tw(MATKA_W_T) - 8,
        h: th(MATKA_H_T) - 6,
      };
      if (rectsOverlap(hero, mBox)) {
        ctx.input?.setJumpLocked?.(false);
        ctx.triggerDeath('Chalk pe bharosa kiya? Matka phoot gaya sar pe! 🏺💀', 'bonk', {
          reason: 'matka_bonk',
        });
        return;
      }
    }

    // ── Beat 2: +5 FREE JUMPS Chest & FORECLOSE ANVIL ───────────────────────
    if (!state.loanChestGrabbed && rectsOverlap(hero, LOAN_CHEST_RECT)) {
      state.loanChestGrabbed = true;
      state.loanChained = true;
      state.loanElapsed = 0;
      state.emiJumps += 5;
      state.emiLocked = false;
      state.lockedJumpAttempts = 0;
      state.zeroJumpStuckTimer = 0;
      ctx.input?.setJumpLocked?.(false);
      state.pillFlashTimer = 0.45;
      state.pillFlashColor = VERMILION;
      ctx.audio.play('loan_chain_clang', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(8, 0.22);
      ctx.narrator.roast('36% APR HIDDEN FEE! Ab Anvil pe foreclose kar!', {
        duration: 2.8,
        syncHud: true,
      });
    }

    if (state.loanChained) {
      state.loanElapsed += dt;
      if (state.loanElapsed >= CHAIN_GRACE_S && rectsOverlap(hero, ANVIL_RECT)) {
        state.loanChained = false;
        state.foreclosed = true;
        state.pillFlashTimer = 0.4;
        state.pillFlashColor = EMERALD;
        spawnAnvilSparks();
        ctx.audio.play('anvil_smash_free', { channel: AUDIO_CHANNELS.SFX });
        ctx.renderer.triggerShake(9, 0.22);
        ctx.narrator.roast('LOAN FORECLOSED! Zanjeer toot gayi, ab bhaag!', {
          duration: 2.2,
          syncHud: true,
        });
      }
    }

    // ── Beat 3: Processing Fee Spike on LED_2 Edge (22.2..22.9, y = 4.1t) ───
    if (
      !state.nocGrabbed &&
      !state.processingTriggered &&
      hero.grounded &&
      heroBottomUpT >= 3.85 &&
      heroBottomUpT <= 5.4 &&
      heroCenterT >= PROCESSING_TRIGGER_X_T &&
      heroCenterT <= LED_2_SPEC.x + LED_2_SPEC.w + 0.3
    ) {
      state.processingTriggered = true;
      state.processingTimer = 0;
      ctx.audio.play('challan_whistle', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('PROCESSING FEE SPIKE! Pehle se kood!', {
        duration: 1.6,
        syncHud: true,
      });
    }

    if (state.processingTriggered && !state.processingSpikesActive) {
      state.processingTimer += dt;
      if (state.processingTimer >= PROCESSING_TELEGRAPH_S) {
        state.processingSpikesActive = true;
        ctx.renderer.triggerShake(4, 0.1);
      }
    }

    if (state.processingSpikesActive) {
      const spikeBox = {
        x: tx(PROCESSING_ZONE_X_T) + 4,
        y: tyFromFloor(LED_2_SPEC.topT, 0.72),
        w: tw(PROCESSING_ZONE_W_T) - 8,
        h: th(0.72),
      };
      if (rectsOverlap(hero, spikeBox)) {
        ctx.input?.setJumpLocked?.(false);
        ctx.triggerDeath('LED_2 edge pe Processing Fee kat gayi! 💸💀', 'bonk', {
          reason: 'processing_spike',
        });
        return;
      }
    }

    // ── Collect NOC STAMP on LED_3 ──────────────────────────────────────────
    if (!state.nocGrabbed && rectsOverlap(hero, NOC_RECT)) {
      state.nocGrabbed = true;
      state.doorUnlocked = true;
      state.processingTriggered = false;
      state.processingSpikesActive = false;
      state.nocBannerTimer = 2.4;
      state.gstCycleTimer = GST_ON_NOC_PHASE_S;
      ctx.audio.play('vault_unlock_clank', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      ctx.narrator.roast('NOC STAMPED! +18% GST bacha ke Exit Vault jaa!', {
        duration: 2.3,
        syncHud: true,
      });
    }

    // ── Beat 4: "+18% GST" Slamming Stamp Cycle & Hazard ────────────────────
    state.gstCycleTimer = (state.gstCycleTimer + dt) % GST_CYCLE_TOTAL_S;
    const cyc = state.gstCycleTimer;
    const prevPhase = state.gstPhase;
    if (cyc < GST_CYCLE_OPEN_S) {
      state.gstPhase = 'OPEN';
      state.gstBottomT = GST_OPEN_BOTTOM_T;
      state.gstDangerous = false;
    } else if (cyc < GST_CYCLE_OPEN_S + GST_CYCLE_TELEGRAPH_S) {
      state.gstPhase = 'TELEGRAPH';
      state.gstBottomT = 1.94;
      state.gstDangerous = false;
    } else {
      state.gstPhase = 'SLAMMED';
      const slamT = Math.min(1, (cyc - (GST_CYCLE_OPEN_S + GST_CYCLE_TELEGRAPH_S)) / 0.08);
      state.gstBottomT = 1.94 * (1 - slamT);
      state.gstDangerous = state.gstBottomT <= 1.15;
    }

    if (prevPhase !== 'SLAMMED' && state.gstPhase === 'SLAMMED' && state.gstImpactCooldown <= 0) {
      state.gstImpactCooldown = 0.25;
      spawnGstDust();
      if (heroCenterT >= 20.0) {
        ctx.renderer.triggerShake(5, 0.1);
      }
    }

    if (state.gstDangerous) {
      const gstBox = {
        x: tx(GST_ZONE_X_T) + 4,
        y: tyFromFloor(state.gstBottomT, GST_STAMP_H_T) + 4,
        w: tw(GST_ZONE_W_T) - 8,
        h: th(GST_STAMP_H_T) - 6,
      };
      if (rectsOverlap(hero, gstBox)) {
        ctx.input?.setJumpLocked?.(false);
        ctx.triggerDeath('Exit gate pe +18% GST lag gaya! Account nil! 🧾💀', 'bonk', {
          reason: 'gst_stamp',
        });
        return;
      }
    }
  },

  onExit(ctx) {
    if (!state) return false;
    if (!state.doorUnlocked) {
      ctx.hero.x = Math.min(ctx.hero.x, tx(27.2));
      ctx.hero.vx = -250;
      ctx.hero.vy = -170;
      ctx.hero.grounded = false;
      if (state.lockedDoorToastCd <= 0) {
        state.lockedDoorToastCd = 1.1;
        ctx.audio.play('wrong', { channel: AUDIO_CHANNELS.SFX });
        ctx.ui.showToast?.('Bina NOC ke bank darwaza nahi khulega!', 2200);
        ctx.narrator.roast('Bina NOC ke bank darwaza nahi khulega!', {
          duration: 1.8,
          syncHud: true,
        });
      }
      return false;
    }
    ctx.input?.setJumpLocked?.(false);
    return true;
  },

  dispose(ctx) {
    ctx?.input?.setJumpLocked?.(false);
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `L17 EMI=${state.emiJumps} Used=${state.usedJumps} HeroX=${hx}t`,
      `Chain=${state.loanChained} NOC=${state.nocGrabbed} GST=${state.gstPhase}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawRuledPaperOverlay(g);
  },

  draw(ctx, g) {
    drawFakeChalkAndMatkas(g);
    drawLoanChestAndAnvil(ctx, g);
    drawProcessingAndNocAndGst(g);
    drawPassbookHud(g);
  },
};
