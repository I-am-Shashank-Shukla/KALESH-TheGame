import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Classic MS Paint Colors (Zero ctx.filter, Zero Math.random) ───────────
const PAINT_BLACK = '#000000';
const PAINT_WHITE = '#FFFFFF';
const PAINT_GREY = '#C0C0C0';
const PAINT_GREY_DARK = '#808080';
const PAINT_NAVY = '#000080';
const PAINT_FAKE_GREY = '#C8C8C8';
const PAINT_PINK = '#FF9EC7';
const PAINT_PINK_BAND = '#E64980';
const PAINT_LAVA_RED = '#FF1E1E';
const PAINT_YELLOW = '#FFF200';
const PAINT_CYAN = '#00B7EF';
const PAINT_GREEN = '#00A859';
const PAINT_GREEN_DARK = '#00703C';

// Deterministic wobbly crayon vertex offsets (cycles seamlessly, no Math.random)
const CRAYON_JITTER = Object.freeze([-1.4, 1.3, -1.0, 1.5, -0.8, 1.1, -1.3, 0.9]);

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const TOOLBAR_H = 34;

const SPAWN_X_T = 1.4;
const FLOOR_LEFT_SPLIT_T = 6.0;
const FLOOR_LEFT_END_T = 9.2;
const LAVA_END_T = 17.5;
const FLOOR_RIGHT_END_T = 29.8;

const FAKE_STEP_SPEC = Object.freeze({ x: 6.0, topT: 1.6, w: 2.0, h: 0.45 });
const STEP_MID_SPEC = Object.freeze({ x: 10.6, topT: 1.8, w: 3.6, h: 0.5 });
const UPPER_DECK_SPEC = Object.freeze({ x: 15.6, topT: 3.4, w: 7.0, h: 0.5 });
const BALCONY_SPEC = Object.freeze({ x: 20.2, topT: 2.3, w: 4.8, h: 0.45 });

const ERASER_TRIGGER_X_T = 2.2;
const ERASER_SPEED_T_S = 3.4;

const CTRL_Z_RECT = Object.freeze(rectTiles({ x: 18.0, y: 5.0, w: 2.0, h: 0.72 }));
const ERASER_PAD_RECT = Object.freeze(rectTiles({ x: 22.0, y: 2.3, w: 1.4, h: 0.36 }));

const DOOR_SPAWN_X_T = 27.8;
const DOOR_TRIGGER_X_T = 25.2;
const DOOR_MIN_X_T = 18.2;
const DOOR_MAX_X_T = 28.2;
const DOOR_SPEED_T_S = 6.2;
const DOOR_FREEZE_S = 0.26;
const DOOR_W_T = 1.5;

const EXIT_DOOR_INIT = Object.freeze({
  ...rectTiles({ x: DOOR_SPAWN_X_T, y: 0, w: DOOR_W_T, h: 2.2 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

function buildCrayonPlat(id, spec) {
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

function createInitialState() {
  const floorLeftA = {
    id: 'paint-floor-left-a',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(FLOOR_LEFT_SPLIT_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const floorLeftB = {
    id: 'paint-floor-left-b',
    x: tx(FLOOR_LEFT_SPLIT_T),
    y: FLOOR_Y,
    w: tw(FLOOR_LEFT_END_T - FLOOR_LEFT_SPLIT_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const floorRight = {
    id: 'paint-floor-right',
    x: tx(LAVA_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_RIGHT_END_T - LAVA_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const stepMid = buildCrayonPlat('paint-step-mid', STEP_MID_SPEC);
  const upperDeck = buildCrayonPlat('paint-upper-deck', UPPER_DECK_SPEC);
  const balcony = buildCrayonPlat('paint-balcony', BALCONY_SPEC);

  return {
    disposed: false,
    animFrames: 0,
    activeTool: 'PENCIL',
    prevHeroBottomUpT: 0,

    // Beat 1: Live Eraser & Fake Layer Step
    eraserTriggered: false,
    eraserRightT: 0,
    fakeLayerBroken: false,

    // Beat 2: Paint Bucket Lava & CTRL+Z Self-Own
    lavaFilled: false,
    ctrlZVisible: false,
    ctrlZTriggered: false,
    ctrlZSpikesActive: false,

    // Beat 3: Hunter Door Chase & Eraser Stomp
    doorState: 'CALM', // 'CALM' | 'FREEZE' | 'CHASING' | 'STUNNED'
    doorFreezeTimer: 0,
    doorX: DOOR_SPAWN_X_T,
    doorDir: -1,
    doorStunned: false,
    stompEraserTimer: 0,
    eraserCrumbs: [],

    // Platforms
    floorLeftA,
    floorLeftB,
    floorRight,
    stepMid,
    upperDeck,
    balcony,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorLeftA,
    state.floorLeftB,
    state.floorRight,
    state.stepMid,
    state.upperDeck,
    state.balcony,
  ];
}

function syncExitRect(ctx) {
  if (!state || !ctx.world?.level) return;
  const doorH = state.doorState === 'CHASING' ? 1.62 : 2.2;
  ctx.world.level.exit = {
    x: tx(state.doorX),
    y: tyFromFloor(0, doorH),
    w: tw(DOOR_W_T),
    h: th(doorH),
    fake: false,
    hidden: false,
    disabled: false,
    customRender: true,
  };
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.MSPAINT);
  td.setDetailLevel(1);
  state = createInitialState();
  syncPlatforms(ctx);
  syncExitRect(ctx);
  ctx.narrator.say('MS Paint khul gaya! Eraser chalne se pehle bhaag!');
}

function spawnEraserCrumbs(xT, yUpT) {
  const cx = tx(xT);
  const cy = tyFromFloor(yUpT, 0);
  for (let i = 0; i < 10; i++) {
    const dir = i % 2 === 0 ? -1 : 1;
    const speed = 55 + (i % 4) * 32;
    state.eraserCrumbs.push({
      x: cx + dir * (i % 5) * 3,
      y: cy,
      vx: dir * speed,
      vy: -75 - (i % 3) * 40,
      life: 0.45,
      maxLife: 0.45,
      w: 5 + (i % 2) * 3,
    });
  }
}

// ─── Deterministic MS Paint Crayon Primitives ──────────────────────────────
function drawCrayonRect(g, x, y, w, h, fill, stroke = PAINT_BLACK, lineWidth = 3, step = 18) {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);

  g.strokeStyle = stroke;
  g.lineWidth = lineWidth;
  g.lineJoin = 'round';
  g.beginPath();

  const cols = Math.max(2, Math.round(w / step));
  const rows = Math.max(2, Math.round(h / step));
  g.moveTo(x, y);
  for (let i = 1; i <= cols; i++) {
    const px = x + (w * i) / cols;
    const jy = i === cols ? 0 : CRAYON_JITTER[i % CRAYON_JITTER.length];
    g.lineTo(px, y + jy);
  }
  for (let j = 1; j <= rows; j++) {
    const py = y + (h * j) / rows;
    const jx = j === rows ? 0 : CRAYON_JITTER[(j + 2) % CRAYON_JITTER.length];
    g.lineTo(x + w + jx, py);
  }
  for (let i = cols - 1; i >= 0; i--) {
    const px = x + (w * i) / cols;
    const jy = i === 0 ? 0 : CRAYON_JITTER[(i + 5) % CRAYON_JITTER.length];
    g.lineTo(px, y + h + jy);
  }
  for (let j = rows - 1; j >= 0; j--) {
    const py = y + (h * j) / rows;
    const jx = j === 0 ? 0 : CRAYON_JITTER[(j + 7) % CRAYON_JITTER.length];
    g.lineTo(x + jx, py);
  }
  g.closePath();
  g.stroke();
}

function drawMsPaintToolbar(g) {
  g.save();

  // Classic Win95/98 #C0C0C0 toolbar bar at very top of 960x540 canvas (height = 34px)
  g.fillStyle = PAINT_GREY;
  g.fillRect(0, 0, LOGICAL_WIDTH, TOOLBAR_H);
  g.fillStyle = PAINT_WHITE;
  g.fillRect(0, 0, LOGICAL_WIDTH, 2);
  g.fillStyle = PAINT_GREY_DARK;
  g.fillRect(0, TOOLBAR_H - 2, LOGICAL_WIDTH, 2);
  g.fillStyle = PAINT_BLACK;
  g.fillRect(0, TOOLBAR_H - 1, LOGICAL_WIDTH, 1);

  // Title chip on left
  g.fillStyle = PAINT_NAVY;
  g.fillRect(8, 5, 134, 24);
  g.fillStyle = PAINT_WHITE;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('untitled - Paint', 15, 17);

  // Interactive Tool Buttons highlighting whichever tool is currently trolling player
  const tools = [
    { id: 'PENCIL', label: 'PENCIL', badge: '✎' },
    { id: 'ERASER', label: 'ERASER', badge: '🧽' },
    { id: 'BUCKET', label: 'BUCKET', badge: '🪣' },
    { id: 'UNDO', label: 'CTRL+Z', badge: '↶' },
    { id: 'HUNTER', label: 'DOOR.AI', badge: '🚪' },
  ];

  let bx = 152;
  const bw = 96;
  const bh = 24;
  const by = 5;
  for (const tool of tools) {
    const active = state.activeTool === tool.id;
    // Bevel fill
    g.fillStyle = active ? PAINT_WHITE : PAINT_GREY;
    g.fillRect(bx, by, bw, bh);

    // Classic 3D Windows button bevel
    g.strokeStyle = active ? PAINT_LAVA_RED : PAINT_BLACK;
    g.lineWidth = active ? 2 : 1.5;
    g.strokeRect(bx, by, bw, bh);
    if (!active) {
      g.fillStyle = PAINT_WHITE;
      g.fillRect(bx + 1, by + 1, bw - 3, 1.5);
    }

    g.fillStyle = active ? PAINT_LAVA_RED : PAINT_BLACK;
    g.font = active ? '900 9.5px "JetBrains Mono", monospace' : '700 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${tool.badge} ${tool.label}`, bx + bw * 0.5, by + bh * 0.5 + 0.5);

    bx += bw + 6;
  }

  // Right Classic Paint Swatch Strip
  const swatches = [
    PAINT_BLACK,
    PAINT_LAVA_RED,
    PAINT_YELLOW,
    PAINT_GREEN,
    PAINT_CYAN,
    PAINT_PINK_BAND,
    PAINT_FAKE_GREY,
  ];
  let sx = LOGICAL_WIDTH - swatches.length * 22 - 14;
  for (const col of swatches) {
    g.fillStyle = col;
    g.fillRect(sx, 8, 18, 18);
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 1.5;
    g.strokeRect(sx, 8, 18, 18);
    sx += 22;
  }

  g.restore();
}

function drawArenaCrayonGeometry(g) {
  g.save();

  // Floor Left A & B (draw one unified outline until Fake Layer breaks open 6.0..9.2)
  if (!state.fakeLayerBroken && !state.floorLeftA.broken && !state.floorLeftB.broken) {
    drawCrayonRect(
      g,
      state.floorLeftA.x,
      FLOOR_Y,
      state.floorLeftA.w + state.floorLeftB.w,
      FLOOR_H,
      '#FAFAFA',
      PAINT_BLACK,
      3.5
    );
  } else {
    if (!state.floorLeftA.broken && state.floorLeftA.w > 1) {
      drawCrayonRect(
        g,
        state.floorLeftA.x,
        state.floorLeftA.y,
        state.floorLeftA.w,
        state.floorLeftA.h,
        '#FAFAFA',
        PAINT_BLACK,
        3.5
      );
    }
    if (!state.floorLeftB.broken && state.floorLeftB.w > 1) {
      drawCrayonRect(
        g,
        state.floorLeftB.x,
        state.floorLeftB.y,
        state.floorLeftB.w,
        state.floorLeftB.h,
        '#FAFAFA',
        PAINT_BLACK,
        3.5
      );
    }
  }

  // Right Chase Arena Floor (17.5 .. 29.8t)
  drawCrayonRect(
    g,
    state.floorRight.x,
    state.floorRight.y,
    state.floorRight.w,
    state.floorRight.h,
    '#FAFAFA',
    PAINT_BLACK,
    3.5
  );

  // Floating Solid Crayon Platforms
  const mid = state.stepMid;
  drawCrayonRect(g, mid.x, mid.y, mid.w, mid.h, PAINT_WHITE, PAINT_BLACK, 3);

  if (!state.upperDeck.broken) {
    const up = state.upperDeck;
    drawCrayonRect(g, up.x, up.y, up.w, up.h, PAINT_WHITE, PAINT_BLACK, 3);
  }

  const bal = state.balcony;
  drawCrayonRect(g, bal.x, bal.y, bal.w, bal.h, '#FFFDF0', PAINT_BLACK, 3);

  // Pale-Grey Fake Background Layer Step (x = 6.0 .. 8.0, top = 1.6t)
  const fs = rectTiles({
    x: FAKE_STEP_SPEC.x,
    y: FAKE_STEP_SPEC.topT - FAKE_STEP_SPEC.h,
    w: FAKE_STEP_SPEC.w,
    h: FAKE_STEP_SPEC.h,
  });
  g.save();
  g.setLineDash([5, 4]);
  drawCrayonRect(g, fs.x, fs.y, fs.w, fs.h, '#F4F4F5', PAINT_FAKE_GREY, 2.5);
  g.restore();

  // Sloppy pencil label + arrow pointing to Fake Layer Step
  g.fillStyle = '#9E9E9E';
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SAFE STEP ↓', fs.x + fs.w * 0.5, fs.y - 10);

  g.restore();
}

function drawBeat1EraserAndBeat2Bucket(g) {
  g.save();

  // 1. Beat 1 Giant Pink MS Paint Eraser Scrubbing Across FLOOR_LEFT
  if (state.eraserTriggered && state.eraserRightT < FLOOR_LEFT_END_T) {
    const eW = tw(1.35);
    const eH = th(1.1);
    const ex = tx(state.eraserRightT) - eW * 0.45;
    const ey = FLOOR_Y - eH;
    const wobbleY = Math.sin(state.animFrames * 0.45) * 2.5;

    // Pink rubber eraser + cardboard sleeve
    drawCrayonRect(g, ex, ey + wobbleY, eW, eH, PAINT_PINK, PAINT_BLACK, 2.5);
    g.fillStyle = PAINT_PINK_BAND;
    g.fillRect(ex + 2, ey + wobbleY + 2, eW - 4, eH * 0.42);
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2;
    g.strokeRect(ex + 2, ey + wobbleY + 2, eW - 4, eH * 0.42);

    g.fillStyle = PAINT_BLACK;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ERASER', ex + eW * 0.5, ey + wobbleY + eH * 0.72);
  }

  // 2. Beat 2 Neon Red Paint Bucket Lava Basin (9.2 .. 17.5t)
  if (state.lavaFilled) {
    const lx = tx(FLOOR_LEFT_END_T);
    const lw = tw(LAVA_END_T - FLOOR_LEFT_END_T);
    const lh = th(0.95);
    const ly = FLOOR_Y - lh;

    g.fillStyle = PAINT_LAVA_RED;
    g.fillRect(lx, ly, lw, lh + 40);

    // Jagged Paint Bucket pixel wave top
    g.fillStyle = PAINT_YELLOW;
    const waveCols = 14;
    const colW = lw / waveCols;
    for (let i = 0; i < waveCols; i++) {
      const hBump = ((i + Math.floor(state.animFrames / 6)) % 2 === 0 ? 5 : 2);
      g.fillRect(lx + i * colW, ly - hBump, colW - 1, hBump);
    }
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.strokeRect(lx, ly, lw, lh + 40);

    g.fillStyle = PAINT_WHITE;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('BUCKET FILL: GARAM LAVA!', lx + lw * 0.5, ly + lh * 0.55);
  }

  // 3. Floating [ CTRL + Z ] Trap Button Above UPPER_PAINT_DECK
  if (state.ctrlZVisible && !state.ctrlZTriggered) {
    const bob = Math.sin(state.animFrames * 0.12) * 3;
    const cx = CTRL_Z_RECT.x;
    const cy = CTRL_Z_RECT.y + bob;
    const cw = CTRL_Z_RECT.w;
    const ch = CTRL_Z_RECT.h;

    g.fillStyle = PAINT_GREY;
    g.fillRect(cx, cy, cw, ch);
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2;
    g.strokeRect(cx, cy, cw, ch);
    g.fillStyle = PAINT_WHITE;
    g.fillRect(cx + 2, cy + 2, cw - 4, 2);

    g.fillStyle = PAINT_NAVY;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('↶ CTRL+Z', cx + cw * 0.5, cy + 10);
    g.fillStyle = PAINT_BLACK;
    g.font = '700 7px "JetBrains Mono", monospace';
    g.fillText('UNDO LAVA?', cx + cw * 0.5, cy + ch - 6);
  }

  // 4. CTRL + Z Self-Own Red Crayon Pit Spikes (17.5 .. 20.6t)
  if (state.ctrlZSpikesActive) {
    const sx = tx(LAVA_END_T);
    const sw = tw(3.1);
    const sh = th(0.95);
    const sy = FLOOR_Y - sh;
    const teeth = 5;
    const twEach = sw / teeth;
    g.fillStyle = PAINT_LAVA_RED;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.beginPath();
    for (let i = 0; i < teeth; i++) {
      const bx = sx + i * twEach;
      g.moveTo(bx, FLOOR_Y);
      g.lineTo(bx + twEach * 0.5, sy);
      g.lineTo(bx + twEach, FLOOR_Y);
    }
    g.closePath();
    g.fill();
    g.stroke();

    g.fillStyle = PAINT_LAVA_RED;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('FLOOR UNDONE!', sx + sw * 0.5, sy - 9);
  }

  g.restore();
}

function drawBeat3HunterDoorAndBalconyPad(g) {
  g.save();

  // 1. [ ERASER ] Stomp Pad on BALCONY_ERASER (x = 22.0 .. 23.4, y = 2.3t)
  const px = ERASER_PAD_RECT.x;
  const py = ERASER_PAD_RECT.y;
  const pw = ERASER_PAD_RECT.w;
  const ph = ERASER_PAD_RECT.h;
  const padPressed = state.doorStunned;

  drawCrayonRect(
    g,
    px,
    padPressed ? py + 4 : py,
    pw,
    padPressed ? ph - 4 : ph,
    padPressed ? PAINT_GREY : PAINT_PINK,
    PAINT_BLACK,
    2.5
  );
  g.fillStyle = PAINT_BLACK;
  g.font = '900 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(padPressed ? 'ERASED!' : 'ERASER', px + pw * 0.5, py + ph * 0.52);

  // 2. Slamming Giant Pink MS Paint Eraser VFX when Stomp triggers
  if (state.stompEraserTimer > 0) {
    const progress = 1 - state.stompEraserTimer / 0.42;
    const dropBottomT = 2.3 * (1 - Math.min(1, progress * 1.4));
    const gx = tx(state.doorX);
    const gw = tw(DOOR_W_T);
    const gh = th(0.95);
    const gy = tyFromFloor(dropBottomT, 0.95);
    drawCrayonRect(g, gx, gy, gw, gh, PAINT_PINK, PAINT_BLACK, 3);
    g.fillStyle = PAINT_BLACK;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.fillText('RUB!', gx + gw * 0.5, gy + gh * 0.5);
  }

  // 3. Exit Door / Hunter Door
  const dx = tx(state.doorX);
  const dw = tw(DOOR_W_T);
  const isChasing = state.doorState === 'CHASING' || state.doorState === 'FREEZE';
  const dh = th(isChasing ? 1.55 : 2.2);
  // While chasing, lift torso 0.35t so stick-legs kick visibly underneath within 1.85t balcony gap!
  const torsoBottomT = isChasing ? 0.35 : 0;
  const dy = tyFromFloor(torsoBottomT, isChasing ? 1.2 : 2.2);
  const torsoH = th(isChasing ? 1.2 : 2.2);

  // Animated MS Paint stick-legs underneath armed Hunter Door
  if (isChasing) {
    const stride = state.doorState === 'CHASING' ? Math.sin(state.animFrames * 0.45) * 9 : 4;
    const legTopY = dy + torsoH - 2;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(dx + dw * 0.32, legTopY);
    g.lineTo(dx + dw * 0.32 - stride, FLOOR_Y - 1);
    g.moveTo(dx + dw * 0.68, legTopY);
    g.lineTo(dx + dw * 0.68 + stride, FLOOR_Y - 1);
    g.stroke();

    // Jagged Red Crayon Spike-Sword thrust forward in facing direction!
    const dir = state.doorDir;
    const hiltX = dir < 0 ? dx + 2 : dx + dw - 2;
    const swordY = dy + torsoH * 0.55;
    g.fillStyle = PAINT_LAVA_RED;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(hiltX, swordY - 7);
    g.lineTo(hiltX + dir * tw(0.68), swordY);
    g.lineTo(hiltX, swordY + 7);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Door torso body (crooked MS Paint crayon green frame)
  drawCrayonRect(
    g,
    dx,
    dy,
    dw,
    torsoH,
    state.doorStunned ? PAINT_GREEN : isChasing ? '#EF4444' : PAINT_GREEN,
    PAINT_BLACK,
    3
  );
  g.fillStyle = isChasing ? '#991B1B' : PAINT_GREEN_DARK;
  g.fillRect(dx + 7, dy + 8, dw - 14, torsoH - 12);

  // Doorknob / Furious Eyes
  if (isChasing) {
    g.fillStyle = PAINT_WHITE;
    g.fillRect(dx + 11, dy + 11, 9, 8);
    g.fillRect(dx + dw - 20, dy + 11, 9, 8);
    g.fillStyle = PAINT_BLACK;
    g.fillRect(dx + 14, dy + 14, 4, 4);
    g.fillRect(dx + dw - 17, dy + 14, 4, 4);
    // Furious V-eyebrows
    g.strokeStyle = PAINT_YELLOW;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(dx + 8, dy + 8);
    g.lineTo(dx + dw * 0.5 - 2, dy + 13);
    g.moveTo(dx + dw - 8, dy + 8);
    g.lineTo(dx + dw * 0.5 + 2, dy + 13);
    g.stroke();
  } else {
    g.fillStyle = PAINT_YELLOW;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(dx + dw - 11, dy + torsoH * 0.56, 3.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Labels above Door (spinning crayon stars if stunned, comic roar if chasing!)
  if (state.doorStunned) {
    const orbit = state.animFrames * 0.14;
    for (let s = 0; s < 3; s++) {
      const a = orbit + (s * Math.PI * 2) / 3;
      const sx = dx + dw * 0.5 + Math.cos(a) * 18;
      const sy = dy - 14 + Math.sin(a) * 5;
      g.fillStyle = PAINT_YELLOW;
      g.strokeStyle = PAINT_BLACK;
      g.lineWidth = 1.5;
      g.fillRect(sx - 3, sy - 3, 6, 6);
      g.strokeRect(sx - 3, sy - 3, 6, 6);
    }
    g.fillStyle = PAINT_GREEN_DARK;
    g.font = '900 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('LEGS ERASED! ✓', dx + dw * 0.5, dy - 26);
  } else if (isChasing) {
    g.fillStyle = PAINT_WHITE;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2;
    const bw = 128;
    const bh = 20;
    const bx = Math.max(8, Math.min(LOGICAL_WIDTH - bw - 8, dx + dw * 0.5 - bw * 0.5));
    const by = dy - 28;
    g.fillRect(bx, by, bw, bh);
    g.strokeRect(bx, by, bw, bh);
    g.fillStyle = PAINT_LAVA_RED;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('BAS! BAHUT HO GAYA!', bx + bw * 0.5, by + bh * 0.5 + 0.5);
  } else {
    g.fillStyle = PAINT_BLACK;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('EXIT', dx + dw * 0.5, dy - 8);
  }

  // Pink rubber eraser crumbs
  for (const c of state.eraserCrumbs) {
    g.globalAlpha = Math.max(0, c.life / c.maxLife);
    g.fillStyle = PAINT_PINK_BAND;
    g.fillRect(c.x - c.w * 0.5, c.y - c.w * 0.5, c.w, c.w);
  }
  g.globalAlpha = 1;

  void dh;
  g.restore();
}

export default {
  id: 18,
  slot: 18,
  slug: 'darwaza_bhadak_gaya',
  code: 'LVL 19',
  name: 'DARWAZA BHADAK GAYA',
  adapter: true,
  narratorIntro: 'MS Paint khul gaya! Eraser chalne se pehle bhaag!',
  narratorShame: 'Darwaze aur Eraser dono ne mil ke MS Paint mein dho diya!',
  narratorZeroDeath: 'Seedha Door ke pair erase kar diye! True MS Paint Picasso! 🎨',
  clearTitle: 'LVL 19 CLEARED — ARTIST DEFEATED! 🎨🚪',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: "Eraser se bhaag ke seedha black platform pe kood (halka grey step nakli hai)! Upar 'CTRL+Z' ko mat chhoona warna tera hi floor undo ho jaayega. Aakhir mein Darwaza talwar leke daudega — upar balcony pe chadh ke ERASER button dabaa!",
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR_INIT,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Floor hi erase kar diya! Speed pakad bhai! 🧽',
    'Background layer pe draw kiya tha, solid nahi hai! 🎨',
    'CTRL+Z dabaya toh tera hi floor undo ho gaya! 🧠💀',
    'Exit Door ne hi tujhe chaaku maar diya! 🚪🔪',
  ],

  /** Deterministic telemetry for F3 overlay & verification bots. */
  getLevelState() {
    if (!state) return null;
    return {
      era: themeDirector.getEra(),
      activeTool: state.activeTool,
      eraserTriggered: state.eraserTriggered,
      eraserRightT: Number(state.eraserRightT.toFixed(2)),
      fakeLayerBroken: state.fakeLayerBroken,
      lavaFilled: state.lavaFilled,
      ctrlZVisible: state.ctrlZVisible,
      ctrlZTriggered: state.ctrlZTriggered,
      ctrlZSpikesActive: state.ctrlZSpikesActive,
      doorState: state.doorState,
      doorX: Number(state.doorX.toFixed(2)),
      doorDir: state.doorDir,
      doorStunned: state.doorStunned,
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
    if (state.stompEraserTimer > 0) {
      state.stompEraserTimer = Math.max(0, state.stompEraserTimer - dt);
    }

    for (let i = state.eraserCrumbs.length - 1; i >= 0; i--) {
      const c = state.eraserCrumbs[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 420 * dt;
      c.life -= dt;
      if (c.life <= 0) state.eraserCrumbs.splice(i, 1);
    }

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // ── Beat 1: Progressive Live Eraser on FLOOR_LEFT (0.0 .. 9.2t) ─────────
    if (!state.eraserTriggered && heroCenterT >= ERASER_TRIGGER_X_T) {
      state.eraserTriggered = true;
      state.activeTool = 'ERASER';
      ctx.audio.play('eraser_rub_squeak', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('ARTIST KO TERA GAMEPLAY PASAND NAHI AAYA!', {
        duration: 2.2,
        syncHud: true,
      });
    }

    if (state.eraserTriggered && state.eraserRightT < FLOOR_LEFT_END_T) {
      state.eraserRightT = Math.min(FLOOR_LEFT_END_T, state.eraserRightT + ERASER_SPEED_T_S * dt);
      const erT = state.eraserRightT;

      if (erT < FLOOR_LEFT_SPLIT_T) {
        state.floorLeftA.x = tx(erT);
        state.floorLeftA.w = Math.max(0, tw(FLOOR_LEFT_SPLIT_T - erT));
      } else {
        state.floorLeftA.broken = true;
        state.floorLeftA.w = 0;
        if (!state.fakeLayerBroken) {
          state.floorLeftB.x = tx(erT);
          state.floorLeftB.w = Math.max(0, tw(FLOOR_LEFT_END_T - erT));
        }
      }

      if (erT >= FLOOR_LEFT_END_T) {
        state.floorLeftB.broken = true;
        state.floorLeftB.w = 0;
      }
    }

    // ── Beat 1: Pale-Grey Fake Background Layer Step (x = 6.0 .. 8.0, y = 1.6t)
    if (
      !state.fakeLayerBroken &&
      hero.vy > 20 &&
      heroCenterT >= FAKE_STEP_SPEC.x &&
      heroCenterT <= FAKE_STEP_SPEC.x + FAKE_STEP_SPEC.w &&
      state.prevHeroBottomUpT >= FAKE_STEP_SPEC.topT - 0.12 &&
      heroBottomUpT >= 0.85 &&
      heroBottomUpT <= FAKE_STEP_SPEC.topT + 0.18
    ) {
      state.fakeLayerBroken = true;
      state.activeTool = 'PENCIL';
      state.floorLeftB.broken = true;
      state.floorLeftB.w = 0;
      ctx.audio.play('pencil_scribble_zip', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('Background layer pe draw kiya tha!', { duration: 1.5, syncHud: true });
    }

    // Fall into Erased Void OR Fake Layer Drop-Through
    if (heroCenterT < FLOOR_LEFT_END_T && hero.y + hero.h > FLOOR_Y + 18) {
      if (state.fakeLayerBroken) {
        ctx.triggerDeath(
          'Background layer pe draw kiya tha, solid nahi hai! 🎨',
          'pencil_scribble_zip',
          { reason: 'fake_layer' }
        );
      } else {
        ctx.triggerDeath(
          'Floor hi erase kar diya! Speed pakad bhai! 🧽',
          'eraser_rub_squeak',
          { reason: 'erased_void' }
        );
      }
      return;
    }

    // ── Beat 2: Paint Bucket Lava & CTRL+Z Self-Own ─────────────────────────
    if (
      !state.lavaFilled &&
      !state.ctrlZTriggered &&
      hero.grounded &&
      heroCenterT >= UPPER_DECK_SPEC.x &&
      heroCenterT <= UPPER_DECK_SPEC.x + UPPER_DECK_SPEC.w &&
      heroBottomUpT >= UPPER_DECK_SPEC.topT - 0.2
    ) {
      state.lavaFilled = true;
      state.ctrlZVisible = true;
      state.activeTool = 'BUCKET';
      ctx.audio.play('paint_bucket_splash', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(6, 0.15);
      ctx.narrator.roast('BUCKET FILL: GARAM LAVA! (CTRL+Z dabaayega kya?)', {
        duration: 2.2,
        syncHud: true,
      });
    }

    if (state.ctrlZVisible && !state.ctrlZTriggered && rectsOverlap(hero, CTRL_Z_RECT)) {
      state.ctrlZTriggered = true;
      state.lavaFilled = false;
      state.upperDeck.broken = true;
      state.ctrlZSpikesActive = true;
      state.activeTool = 'UNDO';
      ctx.audio.play('pencil_scribble_zip', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      ctx.narrator.roast('UNDO COMPLETE — TERA FLOOR BHI DELETE! ↶', {
        duration: 2.0,
        syncHud: true,
      });
    }

    if (state.ctrlZSpikesActive) {
      const spikeBox = {
        x: tx(LAVA_END_T) + 4,
        y: FLOOR_Y - th(0.9),
        w: tw(3.1) - 8,
        h: th(0.9),
      };
      if (rectsOverlap(hero, spikeBox)) {
        ctx.triggerDeath(
          'CTRL+Z dabaya toh tera hi floor undo ho gaya! 🧠💀',
          'pencil_scribble_zip',
          { reason: 'ctrl_z_self_own' }
        );
        return;
      }
    }

    // Paint Bucket Lava Basin Check (x = 9.2 .. 17.5t)
    if (heroCenterT >= FLOOR_LEFT_END_T && heroCenterT <= LAVA_END_T) {
      if (state.lavaFilled && hero.y + hero.h >= FLOOR_Y - th(0.92)) {
        ctx.triggerDeath('MS Paint Bucket ne tera aachaar bana diya! 🪣🔥', 'paint_bucket_splash', {
          reason: 'paint_lava',
        });
        return;
      }
      if (!state.lavaFilled && hero.y + hero.h > FLOOR_Y + 18) {
        ctx.triggerDeath('Gap miss ho gaya — white canvas void mein gira!', 'faaah', {
          reason: 'erased_void',
        });
        return;
      }
    }

    // ── Beat 3: "DARWAZA BHADAK GAYA" Hunter Door Bosslet ───────────────────
    if (state.doorState === 'CALM' && heroCenterT >= DOOR_TRIGGER_X_T && heroBottomUpT < 2.2) {
      state.doorState = 'FREEZE';
      state.doorFreezeTimer = DOOR_FREEZE_S;
      state.activeTool = 'HUNTER';
      ctx.audio.play('door_rage_roar', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(9, 0.24);
      ctx.narrator.roast('BAS! BAHUT HO GAYA! DARWAZA BHADAK GAYA!', {
        duration: 2.4,
        syncHud: true,
      });
    } else if (state.doorState === 'FREEZE') {
      state.doorFreezeTimer -= dt;
      if (state.doorFreezeTimer <= 0) {
        state.doorState = 'CHASING';
      }
    } else if (state.doorState === 'CHASING') {
      const targetDoorX = Math.max(
        DOOR_MIN_X_T,
        Math.min(DOOR_MAX_X_T, heroCenterT - DOOR_W_T * 0.5)
      );
      const dx = targetDoorX - state.doorX;
      if (Math.abs(dx) > 0.05) {
        state.doorDir = dx < 0 ? -1 : 1;
        const stepT = Math.min(Math.abs(dx), DOOR_SPEED_T_S * dt);
        state.doorX += state.doorDir * stepT;
      }
      syncExitRect(ctx);

      // Armed Door + Jagged Crayon Sword Hazard Box
      const swordReachT = 0.62;
      const bodyLeftT = state.doorX + (state.doorDir < 0 ? -swordReachT : 0.1);
      const totalWidthT = DOOR_W_T + swordReachT - 0.1;
      const doorHazard = {
        x: tx(bodyLeftT) + 3,
        y: tyFromFloor(0, 1.52) + 4,
        w: tw(totalWidthT) - 6,
        h: th(1.52) - 4,
      };
      if (rectsOverlap(hero, doorHazard)) {
        ctx.triggerDeath('Exit Door ne hi tujhe chaaku maar diya! 🚪🔪', 'door_rage_roar', {
          reason: 'hunter_door_stab',
        });
        return;
      }

      // Bait & Erase: Stomp [ ERASER ] pad on BALCONY_ERASER while Hunter Door runs below!
      const onPadX = rectsOverlap(hero, ERASER_PAD_RECT);
      const onBalcony = hero.grounded && heroBottomUpT >= BALCONY_SPEC.topT - 0.25;
      const doorUnderBalcony = state.doorX >= 19.6 && state.doorX <= 25.4;
      if (onPadX && onBalcony && doorUnderBalcony) {
        state.doorState = 'STUNNED';
        state.doorStunned = true;
        state.stompEraserTimer = 0.42;
        state.activeTool = 'ERASER';
        spawnEraserCrumbs(state.doorX + DOOR_W_T * 0.5, 1.4);
        syncExitRect(ctx);
        ctx.audio.play('eraser_rub_squeak', { channel: AUDIO_CHANNELS.SFX });
        ctx.renderer.triggerShake(8, 0.2);
        ctx.narrator.roast('LEGS ERASED! 😭 Ab bechara legless Exit Door bacha hai!', {
          duration: 2.5,
          syncHud: true,
        });
      }
    }

    state.prevHeroBottomUpT = heroBottomUpT;
  },

  onExit(ctx) {
    if (!state) return false;
    if (state.doorState === 'STUNNED') {
      return true;
    }
    if (state.doorState === 'CALM' || state.doorState === 'FREEZE') {
      ctx.hero.x = Math.min(ctx.hero.x, tx(DOOR_SPAWN_X_T - 1.1));
    }
    return false;
  },

  dispose(ctx) {
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `L19 Tool=${state.activeTool} EraserX=${state.eraserRightT.toFixed(1)}t HeroX=${hx}t`,
      `Door=${state.doorState}@${state.doorX.toFixed(1)}t Lava=${state.lavaFilled} CtrlZ=${state.ctrlZTriggered}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawArenaCrayonGeometry(g);
  },

  draw(ctx, g) {
    void ctx;
    drawBeat1EraserAndBeat2Bucket(g);
    drawBeat3HunterDoorAndBalconyPad(g);
    drawMsPaintToolbar(g);
  },
};
