import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Doordarshan SMPTE Colour-Bar Palette (Zero ctx.filter, Zero Math.random) ─
const CRT_NEON = '#22FF66';
const CRT_INNER = '#0B3D1A';
const CRT_DARK = '#111318';

const COLOR_GREY = '#94A3B8';
const COLOR_YELLOW = '#FACC15';
const COLOR_CYAN = '#22D3EE';
const COLOR_MAGENTA = '#E879F9';
const COLOR_RED = '#EF4444';
const COLOR_GREEN = '#22FF66';

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_X_T = 1.4;

const GREY_END_T = 4.5;
const YELLOW_END_T = 9.6;
const PIT_OIL_END_T = 11.4;
const CYAN_END_T = 16.2;

const MAGENTA_SPEC = Object.freeze({ x: 16.4, topT: 2.6, w: 5.0, h: 0.5 });
const PIT_MAGENTA_START_T = 21.4;
const PIT_MAGENTA_END_T = 23.4;

const RED_START_T = 23.4;
const RED_TILE_W_T = 0.9;
const RED_TILE_COUNT = 4; // 23.4 .. 27.0t
const RED_END_T = RED_START_T + RED_TILE_W_T * RED_TILE_COUNT; // 27.0t
const RED_MELT_S = 0.55; // 33 fixed ticks @ 60Hz

const FLOOR_EXIT_END_T = 29.8;
const EXIT_DOOR_X_T = 28.2;

// Cyan Ceiling Spike Trap (11.8..14.2t, spikes pointing down to y = 3.9t)
const SPIKE_CEIL_BAR = Object.freeze({ x: 11.8, bottomT: 4.35, w: 2.4, h: 0.4 });
const SPIKE_CEIL_TIP_BOTTOM_T = 3.9;

// Fake 1% Low Battery Dialog Geometry (purely visual non-blocking ambush)
const BATTERY_TRIGGER_X_T = 24.3;
const BATTERY_MODAL_RECT = Object.freeze({
  x: Math.round((LOGICAL_WIDTH - 268) * 0.5),
  y: 164,
  w: 268,
  h: 118,
});
const BATTERY_OK_RECT = Object.freeze({
  x: Math.round((LOGICAL_WIDTH - 268) * 0.5) + 84,
  y: 238,
  w: 100,
  h: 30,
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: EXIT_DOOR_X_T, y: 0, w: 1.5, h: 2.2 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function createInitialState() {
  const floorGrey = {
    id: 'rbd-floor-grey',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(GREY_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const floorYellow = {
    id: 'rbd-floor-yellow',
    x: tx(GREY_END_T),
    y: FLOOR_Y,
    w: tw(YELLOW_END_T - GREY_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const floorCyan = {
    id: 'rbd-floor-cyan',
    x: tx(PIT_OIL_END_T),
    y: FLOOR_Y,
    w: tw(CYAN_END_T - PIT_OIL_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const magentaLedge = {
    id: 'rbd-magenta-ledge',
    ...rectTiles({
      x: MAGENTA_SPEC.x,
      y: MAGENTA_SPEC.topT - MAGENTA_SPEC.h,
      w: MAGENTA_SPEC.w,
      h: MAGENTA_SPEC.h,
    }),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: false,
    customRender: true,
  };

  const redTiles = [];
  for (let i = 0; i < RED_TILE_COUNT; i++) {
    redTiles.push({
      id: `rbd-red-${i}`,
      index: i,
      x: tx(RED_START_T + i * RED_TILE_W_T),
      y: FLOOR_Y,
      w: tw(RED_TILE_W_T),
      h: FLOOR_H,
      type: 'solid',
      broken: false,
      customRender: true,
      touched: false,
      meltTimer: 0,
      melted: false,
    });
  }

  const floorExit = {
    id: 'rbd-floor-exit',
    x: tx(RED_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_EXIT_END_T - RED_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,

    // Yellow Oil tracking
    oilSkidCuePlayed: false,
    prevGroundedOnOil: false,
    prevVxOnOil: 0,

    // Cyan Zero-G Jump Boost tracking
    cyanArmed: false,
    cyanBoostApplied: false,

    // Magenta Inverted Controls tracking
    magentaLanded: false,
    magentaZoneActive: false,
    magentaRestored: false,
    magentaSoundFired: false,
    rawInputLeft: false,
    rawInputRight: false,

    // Fake 1% Battery Blackout Ambush tracking
    batteryAmbushActive: false,
    batteryFakeOkClicks: 0,

    // Platforms
    floorGrey,
    floorYellow,
    floorCyan,
    magentaLedge,
    redTiles,
    floorExit,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorGrey,
    state.floorYellow,
    state.floorCyan,
    state.magentaLedge,
    ...state.redTiles,
    state.floorExit,
  ];
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.BROKENTV);
  td.setDetailLevel(1);
  td.setTvOsd({
    channel: 'CH-23',
    subtitle: 'COLOR PHYSICS',
    danger: false,
    hidden: false,
  });
  state = createInitialState();
  syncPlatforms(ctx);
  ctx.narrator.say('Doordarshan Test Card! Har rang ka alag physics rule hai!');
}

function getLogicalCanvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
    y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
  };
}

function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

// ─── Doordarshan SMPTE Colour-Bar & Prop Rendering (Zero ctx.filter) ────────
function drawBackgroundColumns(g) {
  g.save();
  const cols = [
    { start: 0, end: GREY_END_T, color: COLOR_GREY, label: 'NORMAL' },
    { start: GREY_END_T, end: YELLOW_END_T, color: COLOR_YELLOW, label: 'TEL / OIL' },
    { start: PIT_OIL_END_T, end: CYAN_END_T, color: COLOR_CYAN, label: 'ZERO-G' },
    { start: MAGENTA_SPEC.x, end: PIT_MAGENTA_START_T, color: COLOR_MAGENTA, label: 'REVERSE' },
    { start: RED_START_T, end: RED_END_T, color: COLOR_RED, label: 'MELT' },
    { start: RED_END_T, end: FLOOR_EXIT_END_T, color: COLOR_GREEN, label: 'SAFE EXIT' },
  ];

  for (const col of cols) {
    const cx = tx(col.start);
    const cw = tw(col.end - col.start);
    g.fillStyle = col.color;
    g.globalAlpha = 0.085;
    g.fillRect(cx, 0, cw, FLOOR_Y);

    // Crisp vertical color-bar seam lines
    g.globalAlpha = 0.24;
    g.fillRect(cx, 0, 2, FLOOR_Y);

    // Clean vertical zone header tag safely below mobile floating HUD & legend pill
    g.globalAlpha = 0.68;
    g.fillStyle = col.color;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(col.label, cx + cw * 0.5, 128);
  }
  g.restore();
}

function drawColoredFloorBlock(g, x, y, w, h, topAccent, innerFill, tag = '') {
  g.fillStyle = 'rgba(255, 255, 255, 0.06)';
  g.fillRect(x - 2, y - 2, w + 4, h + 4);

  g.fillStyle = innerFill;
  g.fillRect(x, y, w, h);

  // Glowing SMPTE top rim
  g.fillStyle = topAccent;
  g.fillRect(x, y, w, 7);

  g.strokeStyle = topAccent;
  g.lineWidth = 2.5;
  g.strokeRect(x, y, w, h);

  if (tag) {
    g.fillStyle = topAccent;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(tag, x + w * 0.5, y + 24);
  }
}

function drawSpikesUp(g, x, yBot, w, h, fill, stroke) {
  const count = Math.max(3, Math.round(w / 18));
  const twEach = w / count;
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < count; i++) {
    const sx = x + i * twEach;
    g.moveTo(sx, yBot);
    g.lineTo(sx + twEach * 0.5, yBot - h);
    g.lineTo(sx + twEach, yBot);
  }
  g.closePath();
  g.fill();
  g.stroke();
}

function drawArenaWorld(ctx, g) {
  g.save();

  // 1. Safe & Colour-Zone Floors
  drawColoredFloorBlock(g, state.floorGrey.x, state.floorGrey.y, state.floorGrey.w, state.floorGrey.h, COLOR_GREY, '#1E2430', 'GRIP OK');
  drawColoredFloorBlock(g, state.floorYellow.x, state.floorYellow.y, state.floorYellow.w, state.floorYellow.h, COLOR_YELLOW, '#3A2E07', '🛢️ TEL / SLIDE');
  drawColoredFloorBlock(g, state.floorCyan.x, state.floorCyan.y, state.floorCyan.w, state.floorCyan.h, COLOR_CYAN, '#083344', '🚀 BOUNCE 1.38x');
  drawColoredFloorBlock(g, state.floorExit.x, state.floorExit.y, state.floorExit.w, state.floorExit.h, COLOR_GREEN, CRT_INNER, 'EXIT');

  // 2. PIT_OIL Spikes (9.6..11.4t)
  drawSpikesUp(
    g,
    tx(YELLOW_END_T) + 2,
    FLOOR_Y + 34,
    tw(PIT_OIL_END_T - YELLOW_END_T) - 4,
    30,
    COLOR_YELLOW,
    CRT_DARK
  );

  // 3. SPIKE_CEIL_CYAN Ceiling Trap (11.8..14.2t, y = 3.9t)
  const cbX = tx(SPIKE_CEIL_BAR.x);
  const cbW = tw(SPIKE_CEIL_BAR.w);
  const cbH = th(SPIKE_CEIL_BAR.h);
  const cbY = tyFromFloor(SPIKE_CEIL_BAR.bottomT, SPIKE_CEIL_BAR.h);
  g.fillStyle = '#083344';
  g.fillRect(cbX, cbY, cbW, cbH);
  g.strokeStyle = COLOR_CYAN;
  g.lineWidth = 2.5;
  g.strokeRect(cbX, cbY, cbW, cbH);

  // Downward spikes hanging from y = 3.9t down to 3.45t
  const tipBotY = tyFromFloor(SPIKE_CEIL_TIP_BOTTOM_T, 0);
  const ceilBarBotY = cbY + cbH;
  const cCount = 5;
  const cStep = cbW / cCount;
  g.fillStyle = COLOR_RED;
  g.strokeStyle = '#FCA5A5';
  g.lineWidth = 1.8;
  g.beginPath();
  for (let i = 0; i < cCount; i++) {
    const sx = cbX + i * cStep;
    g.moveTo(sx, ceilBarBotY);
    g.lineTo(sx + cStep * 0.5, tipBotY);
    g.lineTo(sx + cStep, ceilBarBotY);
  }
  g.closePath();
  g.fill();
  g.stroke();

  // 4. MAGENTA_LEDGE (16.4..21.4t, top 2.6t)
  const ml = state.magentaLedge;
  g.fillStyle = 'rgba(232, 121, 249, 0.25)';
  g.fillRect(ml.x - 3, ml.y - 3, ml.w + 6, ml.h + 6);
  g.fillStyle = '#4A044E';
  g.fillRect(ml.x, ml.y, ml.w, ml.h);
  g.strokeStyle = COLOR_MAGENTA;
  g.lineWidth = 2.5;
  g.strokeRect(ml.x, ml.y, ml.w, ml.h);
  g.fillStyle = '#F5D0FE';
  g.font = '900 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('← ↔ → REVERSE MAGENTA', ml.x + ml.w * 0.5, ml.y + ml.h * 0.5);

  // Armed reverse-fail barrier spikes below Magenta left side once landed on Magenta
  if (state.magentaLanded) {
    drawSpikesUp(g, tx(15.2), FLOOR_Y, tw(1.0), 22, COLOR_MAGENTA, '#FAE8FF');
  }

  // 5. PIT_MAGENTA Bottom Spikes (21.4..23.4t)
  drawSpikesUp(
    g,
    tx(PIT_MAGENTA_START_T) + 2,
    FLOOR_Y + 34,
    tw(PIT_MAGENTA_END_T - PIT_MAGENTA_START_T) - 4,
    32,
    COLOR_MAGENTA,
    CRT_DARK
  );

  // 6. RED_MELT_FLOOR 4 Contiguous Collapsing CRT Tiles (23.4..27.0t)
  for (const rt of state.redTiles) {
    if (rt.melted) continue;
    const prog = Math.min(1, rt.meltTimer / RED_MELT_S);
    const vibX = rt.touched ? ((state.animFrames % 4) - 1.5) * 1.8 : 0;
    const sinkY = rt.touched ? Math.round(prog * 8) : 0;
    const rx = rt.x + vibX;
    const ry = rt.y + sinkY;

    g.fillStyle = rt.touched ? '#7F1D1D' : '#450A0A';
    g.fillRect(rx, ry, rt.w - 2, rt.h);
    g.fillStyle = rt.touched && state.animFrames % 6 < 3 ? '#FCA5A5' : COLOR_RED;
    g.fillRect(rx, ry, rt.w - 2, 7);
    g.strokeStyle = COLOR_RED;
    g.lineWidth = 2;
    g.strokeRect(rx, ry, rt.w - 2, rt.h);

    if (rt.touched) {
      // Melt timer fuse bar
      const barW = Math.max(2, Math.round((rt.w - 8) * (1 - prog)));
      g.fillStyle = '#FACC15';
      g.fillRect(rx + 4, ry + 12, barW, 4);
    }
  }

  // 7. Real Glowing Green Exit Door (drawn dimly underneath veil, re-highlighted cleanly above veil too)
  drawExitDoorShape(g, false);

  g.restore();
}

function drawExitDoorShape(g, outlineOnly = false) {
  const ex = EXIT_DOOR.x;
  const ey = EXIT_DOOR.y;
  const ew = EXIT_DOOR.w;
  const eh = EXIT_DOOR.h;

  if (!outlineOnly) {
    g.fillStyle = 'rgba(34, 255, 102, 0.24)';
    g.beginPath();
    g.roundRect(ex - 4, ey - 4, ew + 8, eh + 4, [10, 10, 0, 0]);
    g.fill();

    g.fillStyle = CRT_NEON;
    g.strokeStyle = '#99FFBB';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(ex, ey, ew, eh, [8, 8, 0, 0]);
    g.fill();
    g.stroke();

    g.fillStyle = CRT_INNER;
    g.beginPath();
    g.roundRect(ex + 7, ey + 8, ew - 14, eh - 12, [5, 5, 0, 0]);
    g.fill();

    g.fillStyle = '#FFF200';
    g.beginPath();
    g.arc(ex + ew - 11, ey + eh * 0.55, 3.5, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = CRT_NEON;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('EXIT', ex + ew * 0.5, ey - 9);
    return;
  }

  // Glowing emerald beacon outline shining cleanly through the 1% Low Battery blackout veil
  g.save();
  g.fillStyle = 'rgba(34, 255, 102, 0.16)';
  g.beginPath();
  g.roundRect(ex - 6, ey - 6, ew + 12, eh + 8, [12, 12, 0, 0]);
  g.fill();
  g.strokeStyle = CRT_NEON;
  g.lineWidth = 3.5;
  g.beginPath();
  g.roundRect(ex, ey, ew, eh, [8, 8, 0, 0]);
  g.stroke();
  g.fillStyle = CRT_NEON;
  g.font = '900 11px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('EXIT →', ex + ew * 0.5, ey - 10);
  g.restore();
}

function drawScreenOverlays(ctx, g) {
  g.save();

  // 1. Fake 1% LOW BATTERY Blackout Veil & Non-Blocking OS Modal
  if (state.batteryAmbushActive) {
    g.fillStyle = 'rgba(6, 8, 12, 0.84)';
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Keep Exit Door emerald beacon clearly visible on the right
    drawExitDoorShape(g, true);

    const m = BATTERY_MODAL_RECT;
    g.fillStyle = '#000000';
    g.fillRect(m.x + 5, m.y + 5, m.w, m.h);

    g.fillStyle = '#181C24';
    g.strokeStyle = state.animFrames % 16 < 8 ? '#EF4444' : '#64748B';
    g.lineWidth = 3;
    g.fillRect(m.x, m.y, m.w, m.h);
    g.strokeRect(m.x, m.y, m.w, m.h);

    g.fillStyle = '#EF4444';
    g.font = '900 13px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🪫 LOW BATTERY — 1%', m.x + m.w * 0.5, m.y + 26);

    g.fillStyle = '#CBD5E1';
    g.font = '700 10.5px "JetBrains Mono", monospace';
    g.fillText('Shutting down in 2 seconds...', m.x + m.w * 0.5, m.y + 52);

    const ok = BATTERY_OK_RECT;
    g.fillStyle = '#334155';
    g.strokeStyle = '#94A3B8';
    g.lineWidth = 2;
    g.fillRect(ok.x, ok.y, ok.w, ok.h);
    g.strokeRect(ok.x, ok.y, ok.w, ok.h);
    g.fillStyle = '#F8FAFC';
    g.font = '900 11px "JetBrains Mono", monospace';
    g.fillText('[ OK ]', ok.x + ok.w * 0.5, ok.y + ok.h * 0.5);
  }

  // 2. Top-Center Tiny CRT Legend Badge (safely below mobile floating HUD & clue pill)
  const pillW = 248;
  const pillH = 22;
  const pillX = Math.round((LOGICAL_WIDTH - pillW) * 0.5);
  const pillY = 92;
  g.fillStyle = 'rgba(11, 61, 26, 0.88)';
  g.fillRect(pillX, pillY, pillW, pillH);
  g.strokeStyle = state.magentaZoneActive ? COLOR_MAGENTA : CRT_NEON;
  g.lineWidth = 2;
  g.strokeRect(pillX, pillY, pillW, pillH);
  g.fillStyle = state.magentaZoneActive ? '#F5D0FE' : CRT_NEON;
  g.font = '900 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(
    state.magentaZoneActive ? 'COLOR ERROR: ← ↔ →' : 'TEST CARD · COLOR PHYSICS ON',
    pillX + pillW * 0.5,
    pillY + pillH * 0.5
  );

  g.restore();
}

export default {
  id: 22,
  slot: 22,
  slug: 'rang_badalta_duniya',
  code: 'LVL 23',
  name: 'RANG BADALTA DUNIYA',
  adapter: true,
  narratorIntro: 'Doordarshan Test Card! Har rang ka apna physics kalesh hai!',
  narratorShame: 'Yellow mein phisla, Cyan mein chhat todi, Magenta mein ulta bhaag gaya — full spectrum roast!',
  narratorZeroDeath: 'SMPTE Master! Saare rangon aur 1% nakli battery ko aaram se beat kar diya! 📺🌈',
  clearTitle: 'LVL 23 CLEARED — TEST CARD MASTERED! 🌈✅',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: 'Har rang ka apna kalesh hai: Yellow fisalta hai (jaldi jump maar), Cyan pe aage chalke bounce kar warna chhat ke spikes lagenge, Magenta pe Left-Right ulta hai, aur aakhir mein Red floor pighalta hai — 1% Battery nakli hai, ruk mat, seedha daudta reh!',
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Tel laga ke aaya tha kya? Break maarna seekh! 🛢️🤡',
    'Chand pe jaa raha tha, chhat se takra gaya! 🚀💀',
    'Magenta ne dimaag ulta kar diya! Ulta button dabaa! 🟣🧠',
    'Laal rang pe rukna mana hai! 🟥🔥',
    'Battery 1% nahi thi bhai, tera bharosa 1% tha! 🪫😂',
  ],

  getLevelState() {
    if (!state) return null;
    return {
      era: themeDirector.getEra(),
      oilSkidCuePlayed: state.oilSkidCuePlayed,
      cyanBoostApplied: state.cyanBoostApplied,
      magentaLanded: state.magentaLanded,
      magentaZoneActive: state.magentaZoneActive,
      magentaRestored: state.magentaRestored,
      batteryAmbushActive: state.batteryAmbushActive,
      meltedTilesCount: state.redTiles.filter((t) => t.melted).length,
      batteryOkRect: { ...BATTERY_OK_RECT },
    };
  },

  onPointerDown(ctx, coords, event) {
    if (!state || state.disposed || !state.batteryAmbushActive) return false;
    const pt =
      event && ctx?.input?.canvas
        ? getLogicalCanvasPoint(ctx.input.canvas, event.clientX, event.clientY)
        : coords;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return false;

    if (pointInRect(pt.x, pt.y, BATTERY_OK_RECT)) {
      state.batteryFakeOkClicks += 1;
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.say('Nakli OK dabaa raha hai?! Bhaag seedha Right! 🪫', 1500);
      return true;
    }
    return false;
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
    const hero = ctx.hero;
    const td = ctx.themeDirector || themeDirector;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroLeftT = pxToTileX(hero.x);
    const heroRightT = pxToTileX(hero.x + hero.w);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // ─── 1. ZONE_YELLOW (4.5..9.6t): Severe Low-Friction Tel (Oil) Slide ───
    const onYellowGround = hero.grounded && heroCenterT >= GREY_END_T && heroCenterT <= YELLOW_END_T;
    const moveDir = (ctx.input.right ? 1 : 0) - (ctx.input.left ? 1 : 0);

    if (onYellowGround) {
      if (state.prevGroundedOnOil && Math.abs(state.prevVxOnOil) > 40) {
        if (moveDir === 0) {
          // Neutral coast: retain ~94% of speed against stepPlayerPhysics 3800*dt braking -> smooth oil glide
          const oilDecay = Math.max(0, Math.abs(state.prevVxOnOil) - 240 * dt);
          const sign = Math.sign(state.prevVxOnOil);
          hero.vx = sign * Math.min(PHYSICS.MAX_RUN_SPEED, oilDecay + PHYSICS.MOVE_DECEL_GROUND * dt);
          if (!state.oilSkidCuePlayed) {
            state.oilSkidCuePlayed = true;
            ctx.audio.play('goofy_clown_horn', { channel: AUDIO_CHANNELS.SFX, volume: 0.65 });
          }
        } else if (Math.sign(moveDir) !== Math.sign(state.prevVxOnOil)) {
          // Opposite-key braking on oil feels sluggish (net ~900 px/s^2 skid instead of instant 3400 stop)
          const sign = Math.sign(state.prevVxOnOil);
          hero.vx = state.prevVxOnOil + sign * 2500 * dt;
          if (!state.oilSkidCuePlayed) {
            state.oilSkidCuePlayed = true;
            ctx.audio.play('goofy_clown_horn', { channel: AUDIO_CHANNELS.SFX, volume: 0.65 });
          }
        }
      }
      state.prevGroundedOnOil = true;
      state.prevVxOnOil = moveDir === 0 ? hero.vx : Math.sign(moveDir) * Math.min(PHYSICS.MAX_RUN_SPEED, Math.abs(hero.vx) + 120);
    } else {
      state.prevGroundedOnOil = false;
      state.prevVxOnOil = hero.vx;
    }

    // PIT_OIL Spikes (9.6..11.4t) -> die:oil_slide
    const inPitOil = heroCenterT > YELLOW_END_T && heroCenterT < PIT_OIL_END_T;
    if (inPitOil && hero.y + hero.h > FLOOR_Y + 4) {
      ctx.triggerDeath(
        'Tel laga ke aaya tha kya? Break maarna seekh! 🛢️🤡',
        'kyc_rejected_buzzer',
        { reason: 'oil_slide' }
      );
      return;
    }

    // ─── 2. ZONE_CYAN (11.4..16.2t): Zero-G Bounce Floor (1.38x jump) ──────
    const onCyanGround = hero.grounded && heroCenterT >= PIT_OIL_END_T && heroCenterT <= CYAN_END_T;
    if (onCyanGround && ctx.input.jumpJustPressed) {
      state.cyanArmed = true;
      state.cyanBoostApplied = false;
    } else if (state.cyanArmed && !hero.grounded && hero.vy < 0 && !state.cyanBoostApplied) {
      hero.vy *= 1.38;
      state.cyanBoostApplied = true;
      state.cyanArmed = false;
      ctx.audio.play('tv_static_snap', { channel: AUDIO_CHANNELS.SFX, volume: 0.65 });
    } else if (hero.grounded && !onCyanGround) {
      state.cyanArmed = false;
    }

    // SPIKE_CEIL_CYAN Ceiling Trap (11.8..14.2t, y = 3.45..4.35t) -> die:moon_bonk
    const ceilBox = {
      x: tx(SPIKE_CEIL_BAR.x) + 4,
      y: tyFromFloor(SPIKE_CEIL_BAR.bottomT, SPIKE_CEIL_BAR.h) + 4,
      w: tw(SPIKE_CEIL_BAR.w) - 8,
      h: tyFromFloor(SPIKE_CEIL_TIP_BOTTOM_T, 0) - tyFromFloor(SPIKE_CEIL_BAR.bottomT, SPIKE_CEIL_BAR.h) - 6,
    };
    if (rectsOverlap(hero, ceilBox)) {
      ctx.triggerDeath(
        'Chand pe jaa raha tha, chhat se takra gaya! 🚀💀',
        'sarcastic_claps',
        { reason: 'moon_bonk' }
      );
      return;
    }

    // ─── 3. MAGENTA_LEDGE (16.4..21.4t, top 2.6t): Inverted Controls ────────
    const onMagentaLedge =
      hero.grounded &&
      heroCenterT >= MAGENTA_SPEC.x &&
      heroCenterT <= MAGENTA_SPEC.x + MAGENTA_SPEC.w &&
      heroBottomUpT >= MAGENTA_SPEC.topT - 0.15;

    if (onMagentaLedge && !state.magentaRestored) {
      if (!state.magentaLanded) {
        state.magentaLanded = true;
      }
      state.magentaZoneActive = true;
      if (!state.magentaSoundFired) {
        state.magentaSoundFired = true;
        ctx.audio.play('glitch_error_pop', { channel: AUDIO_CHANNELS.SFX });
        td.setTvOsd({
          channel: 'ERR-04',
          subtitle: 'COLOR ERROR: ← ↔ →',
          danger: true,
          hidden: false,
        });
        ctx.narrator.say('COLOR ERROR: ← ↔ → Ulta dabaa ke aage badh! 🟣', 2200);
      }
    }

    // Restore controls immediately once hero.x >= 22.8t
    if (state.magentaZoneActive && heroLeftT >= 22.8) {
      state.magentaZoneActive = false;
      state.magentaRestored = true;
      td.setTvOsd({
        channel: 'CH-23',
        subtitle: 'COLOR PHYSICS',
        danger: false,
        hidden: false,
      });
    }

    // Apply idempotent per-step input swap inside level update (zero global config.js mutations)
    const rawState = ctx.input._rawState;
    if (state.magentaZoneActive && !state.magentaRestored) {
      const srcL = rawState ? rawState.left : ctx.input.left;
      const srcR = rawState ? rawState.right : ctx.input.right;
      ctx.input.left = srcR;
      ctx.input.right = srcL;
    } else if (state.magentaRestored && rawState) {
      ctx.input.left = rawState.left;
      ctx.input.right = rawState.right;
    }

    // Walking off left side of Magenta (x < 16.2) after landing on it -> die:magenta_brain_lag
    if (state.magentaLanded && !state.magentaRestored && heroCenterT < 16.2) {
      ctx.triggerDeath(
        'Magenta ne dimaag ulta kar diya! Ulta button dabaa! 🟣🧠',
        'meri_jung_sad',
        { reason: 'magenta_brain_lag' }
      );
      return;
    }

    // PIT_MAGENTA Spikes (21.4..23.4t) -> die:magenta_brain_lag
    const inPitMagenta = heroCenterT > PIT_MAGENTA_START_T && heroCenterT < PIT_MAGENTA_END_T;
    if (inPitMagenta && hero.y + hero.h > FLOOR_Y + 4) {
      ctx.triggerDeath(
        'Magenta ne dimaag ulta kar diya! Ulta button dabaa! 🟣🧠',
        'meri_jung_sad',
        { reason: 'magenta_brain_lag' }
      );
      return;
    }

    // ─── 4. RED_MELT_FLOOR (23.4..27.0t) + Fake 1% Battery Ambush ──────────
    for (const rt of state.redTiles) {
      if (rt.melted) continue;
      if (
        hero.grounded &&
        heroRightT > pxToTileX(rt.x) + 0.06 &&
        heroLeftT < pxToTileX(rt.x + rt.w) - 0.06 &&
        Math.abs(hero.y + hero.h - FLOOR_Y) <= 4
      ) {
        if (!rt.touched) {
          rt.touched = true;
          ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX, volume: 0.55 });
        }
      }
      if (rt.touched) {
        rt.meltTimer += dt;
        if (rt.meltTimer >= RED_MELT_S - 1e-6) {
          rt.melted = true;
          rt.broken = true;
        }
      }
    }

    // Beat 3 Fake 1% Low Battery Blackout Ambush @ hero.x >= 24.3t
    if (!state.batteryAmbushActive && heroLeftT >= BATTERY_TRIGGER_X_T && heroLeftT < RED_END_T) {
      state.batteryAmbushActive = true;
      ctx.audio.play('glitch_error_pop', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.18);
      ctx.narrator.say('🪫 BATTERY 1%! Ruk mat — Exit aage hi hai!', 2200);
    }

    // Falling through melted red tiles (23.4..27.0t)
    const inRedZone = heroCenterT >= RED_START_T && heroCenterT <= RED_END_T;
    if (inRedZone && hero.y + hero.h > FLOOR_Y + 12) {
      if (state.batteryAmbushActive) {
        ctx.triggerDeath(
          'Battery 1% nahi thi bhai, tera bharosa 1% tha! 🪫😂',
          'dramatic_serial_sting',
          { reason: 'battery_panic' }
        );
      } else {
        ctx.triggerDeath(
          'Laal rang pe rukna mana hai! 🟥🔥',
          'kyc_rejected_buzzer',
          { reason: 'red_melt' }
        );
      }
      return;
    }
  },

  onDeath(ctx, { reason }) {
    if (reason === 'pit') {
      const heroCenterT = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5);
      if (heroCenterT >= RED_START_T && heroCenterT <= RED_END_T) {
        return state?.batteryAmbushActive
          ? {
              reason: 'battery_panic',
              soundKey: 'dramatic_serial_sting',
              roast: 'Battery 1% nahi thi bhai, tera bharosa 1% tha! 🪫😂',
            }
          : {
              reason: 'red_melt',
              soundKey: 'kyc_rejected_buzzer',
              roast: 'Laal rang pe rukna mana hai! 🟥🔥',
            };
      }
      if (heroCenterT >= PIT_MAGENTA_START_T && heroCenterT <= PIT_MAGENTA_END_T) {
        return {
          reason: 'magenta_brain_lag',
          soundKey: 'meri_jung_sad',
          roast: 'Magenta ne dimaag ulta kar diya! Ulta button dabaa! 🟣🧠',
        };
      }
      return {
        reason: 'oil_slide',
        soundKey: 'kyc_rejected_buzzer',
        roast: 'Tel laga ke aaya tha kya? Break maarna seekh! 🛢️🤡',
      };
    }
    return null;
  },

  dispose(ctx) {
    if (ctx?.input?._rawState) {
      ctx.input.left = ctx.input._rawState.left;
      ctx.input.right = ctx.input._rawState.right;
    }
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    const melted = state.redTiles.filter((t) => t.melted).length;
    return [
      `L23 OilCue=${state.oilSkidCuePlayed} CyanBoost=${state.cyanBoostApplied} MagInv=${state.magentaZoneActive}`,
      `Bat1Pct=${state.batteryAmbushActive} Melted=${melted}/4 HeroX=${hx}t`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawBackgroundColumns(g);
  },

  draw(ctx, g) {
    drawArenaWorld(ctx, g);
  },

  drawForeground(ctx, g) {
    drawScreenOverlays(ctx, g);
  },
};
