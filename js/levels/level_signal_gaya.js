import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Colors (Zero ctx.filter, Zero Math.random) ────────────────────────────
const PAINT_BLACK = '#000000';
const PAINT_WHITE = '#FFFFFF';
const PAINT_GREY = '#C0C0C0';
const PAINT_GREY_DARK = '#808080';
const PAINT_NAVY = '#000080';
const PAINT_RED = '#FF1E1E';
const PAINT_YELLOW = '#FFF200';
const PAINT_GREEN = '#00A859';

const CRT_DARK = '#111318';
const CRT_NEON = '#22FF66';
const CRT_INNER = '#0B3D1A';
const CRT_DANGER = '#FF2E4C';
const PAPER_INK = '#1E1D1A';
const PAPER_CREAM = '#FFFDF8';

const CRAYON_JITTER = Object.freeze([-1.3, 1.2, -1.0, 1.4, -0.8, 1.1, -1.2, 0.9]);
const STATIC_ABYSS_OFFSETS = Object.freeze([4, 18, 9, 27, 13, 32, 6, 22, 15, 29, 8, 24]);

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const TOOLBAR_H = 34;

const SPAWN_X_T = 1.4;
const FLOOR_1_END_T = 14.8;
const PIT_SIGNAL_START_T = 14.8;
const PIT_SIGNAL_END_T = 20.6;
const FLOOR_TV_END_T = 29.8;

const CLOWN_ROOF_SPEC = Object.freeze({ x: 6.2, topT: 1.9, w: 3.4, h: 0.45 });
const CLOWN_TRIGGER_X_T = 7.4;

const BAR_1_SPEC = Object.freeze({ x: 15.8, topT: 1.3, w: 1.6, h: 0.45 });
const BAR_2_SPEC = Object.freeze({ x: 18.4, topT: 2.2, w: 1.6, h: 0.45 });

// Beat 2 Phone Call Card (x = 9.2..15.6, yUp = 2.1..5.2)
const CALL_TRIGGER_X_T = 11.2;
const CALL_CARD_RECT = Object.freeze(rectTiles({ x: 9.2, y: 2.1, w: 6.4, h: 3.1 }));
const DECLINE_BTN_RECT = Object.freeze(rectTiles({ x: 9.6, y: 2.1, w: 2.5, h: 0.95 }));
const ACCEPT_BTN_RECT = Object.freeze(rectTiles({ x: 12.6, y: 2.1, w: 2.5, h: 0.95 }));

// Beat 3 Retro [ CH+ ] & Exit Door
const CH_BTN_RECT = Object.freeze(rectTiles({ x: 23.4, y: 2.1, w: 1.2, h: 0.85 }));
const CH_BTN_TAP_PAD = 10; // >= 48x44 logical tap area on mobile landscape
const EXIT_DOOR_X_T = 28.0;
const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: EXIT_DOOR_X_T, y: 0, w: 1.5, h: 2.2 }),
  fake: true,
  hidden: false,
  disabled: false,
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function createSignalBar(id, spec) {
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
    broken: true,
    customRender: true,
  };
}

function createInitialState() {
  const floor1 = {
    id: 'sg-floor-1',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(FLOOR_1_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const clownRoof = {
    id: 'sg-clown-roof',
    ...rectTiles({
      x: CLOWN_ROOF_SPEC.x,
      y: CLOWN_ROOF_SPEC.topT - CLOWN_ROOF_SPEC.h,
      w: CLOWN_ROOF_SPEC.w,
      h: CLOWN_ROOF_SPEC.h,
    }),
    type: 'solid',
    oneWay: false,
    passThrough: false,
    broken: false,
    customRender: true,
  };
  const bar1 = createSignalBar('sg-bar-1', BAR_1_SPEC);
  const bar2 = createSignalBar('sg-bar-2', BAR_2_SPEC);
  const floorTv = {
    id: 'sg-floor-tv',
    x: tx(PIT_SIGNAL_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_TV_END_T - PIT_SIGNAL_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,

    // Beat 1: Fake Safe Shortcut Tunnel
    clownTrapTriggered: false,
    clownSpringTimer: 0,
    clownGloveProgress: 0,

    // Beat 2: Mummy Calling & Transition
    callTriggered: false,
    callActive: false,
    callHandled: false,
    callChoice: null, // 'ACCEPT' | 'DECLINE' | null
    callDropT: 0,
    ringPulseTimer: 0,
    declineFlashTimer: 0,
    chappalVolleyActive: false,
    chappals: [],
    signalBarsActive: false,

    // Beat 3: CRT Channel State
    landedFloorTv: false,
    channel: 1, // 1 = KANCHANA HORROR, 2 = DOORDARSHAN EXIT
    ghostScareActive: false,

    // Platforms
    floor1,
    clownRoof,
    bar1,
    bar2,
    floorTv,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floor1,
    state.clownRoof,
    state.bar1,
    state.bar2,
    state.floorTv,
  ];
}

function syncExit(ctx) {
  if (!state || !ctx.world?.level?.exit) return;
  ctx.world.level.exit.fake = state.channel !== 2;
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.MSPAINT);
  td.setDetailLevel(1);
  td.setTvOsd({
    channel: 'CH-01',
    subtitle: i18n.pick('HORROR CHANNEL', 'HORROR CHANNEL'),
    danger: true,
    hidden: false,
  });
  state = createInitialState();
  syncPlatforms(ctx);
  syncExit(ctx);
  ctx.narrator.say(
    i18n.pick(
      "Don't fall for the SketchPad shortcut — Mom's phone call is coming up next!",
      'SketchPad shortcut dekh ke mat pighalna — aage Mom ka phone bhi aayega!'
    )
  );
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

function getCallDropOffsetY() {
  if (!state) return 0;
  const t = Math.min(1, state.callDropT);
  const eased = 1 - (1 - t) * (1 - t);
  return Math.round((1 - eased) * -155);
}

function getLiveCallRects() {
  const dy = getCallDropOffsetY();
  return {
    card: { ...CALL_CARD_RECT, y: CALL_CARD_RECT.y + dy },
    declineBtn: { ...DECLINE_BTN_RECT, y: DECLINE_BTN_RECT.y + dy },
    acceptBtn: { ...ACCEPT_BTN_RECT, y: ACCEPT_BTN_RECT.y + dy },
  };
}

function pointInPaddedRect(px, py, r, padX = 0, padY = 0) {
  return (
    px >= r.x - padX &&
    px <= r.x + r.w + padX &&
    py >= r.y - padY &&
    py <= r.y + r.h + padY
  );
}

function spawnChappalVolley(hero) {
  const hx = hero.x + hero.w * 0.5;
  const hy = hero.y + hero.h * 0.5;
  const specs = [
    { x: CALL_CARD_RECT.x + CALL_CARD_RECT.w * 0.35, y: CALL_CARD_RECT.y + CALL_CARD_RECT.h - 10, delay: 0 },
    { x: tx(15.2), y: FLOOR_Y - 26, delay: 0.04 },
    { x: tx(8.6), y: FLOOR_Y - 46, delay: 0.06 },
    { x: tx(14.9), y: FLOOR_Y - 64, delay: 0.1 },
    { x: CALL_CARD_RECT.x + CALL_CARD_RECT.w * 0.72, y: CALL_CARD_RECT.y + 40, delay: 0.12 },
  ];
  state.chappals = specs.map((sp, idx) => {
    const dx = hx - sp.x;
    const dy = hy - sp.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    const speed = 760 + idx * 65;
    return {
      x: sp.x,
      y: sp.y,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      delay: sp.delay,
      angle: idx % 2 === 0 ? -0.35 : 0.35,
      spin: (idx % 2 === 0 ? 1 : -1) * 14,
    };
  });
}

function triggerMummyDecline(ctx) {
  if (!state || state.callHandled) return;
  state.callHandled = true;
  state.callActive = false;
  state.callChoice = 'DECLINE';
  state.declineFlashTimer = 0.75;
  state.chappalVolleyActive = true;
  spawnChappalVolley(ctx.hero);

  ctx.audio.play('kanchana_jumpscare', { channel: AUDIO_CHANNELS.MEME });
  ctx.renderer.triggerShake(10, 0.25);
  const msg = i18n.pick(
    'YOU HUNG UP ON MOM?! GET OVER HERE! 🩴🔥',
    'MOM KA CALL KAAT DIYA?! GHAR AA TU! 🩴🔥'
  );
  ctx.ui.showToast?.(msg, 2400);
  ctx.narrator.roast(msg, {
    duration: 2.0,
    syncHud: true,
  });
}

function triggerMummyAccept(ctx) {
  if (!state || state.callHandled) return;
  state.callHandled = true;
  state.callActive = false;
  state.callChoice = 'ACCEPT';
  state.signalBarsActive = true;
  state.bar1.broken = false;
  state.bar2.broken = false;
  syncExit(ctx);

  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.BROKENTV, {
    transition: true,
    fromEra: THEME_ERAS.MSPAINT,
    durationTicks: 45,
  });
  td.setTvOsd({
    channel: 'CH-01',
    subtitle: 'HORROR CHANNEL',
    danger: true,
    hidden: false,
  });

  ctx.audio.play('tv_static_snap', { channel: AUDIO_CHANNELS.SFX });
  ctx.renderer.triggerShake(8, 0.22);
  const msg = i18n.pick(
    'Mom: Pick up groceries on the way... krrrr... SIGNAL LOST! 📺',
    'Mom: Beta dhaniya lete aana... krrrrr... SIGNAL GAYA! 📺'
  );
  ctx.ui.showToast?.(msg, 2800);
  ctx.narrator.say(msg, 2600);
}

function triggerChannelPlus(ctx) {
  if (!state || state.channel === 2 || state.callChoice !== 'ACCEPT') return;
  state.channel = 2;
  state.ghostScareActive = false;
  syncExit(ctx);

  const td = ctx.themeDirector || themeDirector;
  td.setTvOsd({
    channel: 'CH-02',
    subtitle: 'RETROTV EXIT',
    danger: false,
    hidden: false,
  });

  ctx.audio.play('tv_static_snap', { channel: AUDIO_CHANNELS.SFX });
  ctx.audio.play('yaad_aya', { channel: AUDIO_CHANNELS.MEME });
  ctx.renderer.triggerShake(6, 0.16);
  ctx.ui.showToast?.(
    i18n.pick(
      'CH-02: RETROTV EXIT! Door is safe now — RUN! 📺✅',
      'CH-02: RETROTV EXIT! Darwaza safe hai — bhaag! 📺✅'
    ),
    2400
  );
  ctx.narrator.say(
    i18n.pick('CH-02 RETROTV! Exit door unlocked safely! 📺✅', 'CH-02 RETROTV! Ab darwaza safe hai! 📺✅'),
    2000
  );
}

// ─── Deterministic Drawing Primitives (Zero ctx.filter, Zero Math.random) ──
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

function drawCrtPlatform(g, x, y, w, h, tag = '') {
  g.fillStyle = 'rgba(34, 255, 102, 0.22)';
  g.fillRect(x - 3, y - 3, w + 6, h + 6);

  g.fillStyle = CRT_NEON;
  g.fillRect(x, y, w, h);

  if (w >= 12 && h >= 10) {
    g.fillStyle = CRT_INNER;
    g.fillRect(x + 4, y + 4, w - 8, h - 8);
  }

  g.strokeStyle = '#99FFBB';
  g.lineWidth = 2;
  g.strokeRect(x, y, w, h);

  if (tag && h >= 14) {
    g.fillStyle = CRT_NEON;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(tag, x + w * 0.5, y + h * 0.5);
  }
}

function drawArenaFloorAndProps(ctx, g) {
  const td = ctx.themeDirector || themeDirector;
  const brokenTv = td.isBrokenTv();

  g.save();

  // 1. FLOOR_1 (0..14.8t) & FLOOR_TV (20.6..29.8t)
  if (brokenTv) {
    drawCrtPlatform(g, state.floor1.x, state.floor1.y, state.floor1.w, state.floor1.h);
    drawCrtPlatform(g, state.floorTv.x, state.floorTv.y, state.floorTv.w, state.floorTv.h);
    drawCrtPlatform(g, state.clownRoof.x, state.clownRoof.y, state.clownRoof.w, state.clownRoof.h);
  } else {
    drawCrayonRect(g, state.floor1.x, state.floor1.y, state.floor1.w, state.floor1.h, '#FAFAFA', PAINT_BLACK, 3.5);
    drawCrayonRect(g, state.floorTv.x, state.floorTv.y, state.floorTv.w, state.floorTv.h, '#FAFAFA', PAINT_BLACK, 3.5);
    drawCrayonRect(
      g,
      state.clownRoof.x,
      state.clownRoof.y,
      state.clownRoof.w,
      state.clownRoof.h,
      PAINT_YELLOW,
      PAINT_BLACK,
      3
    );
  }

  // 2. PIT_SIGNAL (14.8..20.6t) Static Void Abyss
  const pitX = tx(PIT_SIGNAL_START_T);
  const pitW = tw(PIT_SIGNAL_END_T - PIT_SIGNAL_START_T);
  g.fillStyle = brokenTv ? '#07090D' : '#18181B';
  g.fillRect(pitX, FLOOR_Y + 4, pitW, FLOOR_H);
  for (let i = 0; i < STATIC_ABYSS_OFFSETS.length; i++) {
    const off = (STATIC_ABYSS_OFFSETS[i] + Math.floor(state.animFrames / 3) * 19) % (pitW - 22);
    const py = FLOOR_Y + 14 + (i % 5) * 16;
    g.fillStyle = brokenTv
      ? i % 3 === 0
        ? 'rgba(34, 255, 102, 0.35)'
        : 'rgba(255, 255, 255, 0.28)'
      : 'rgba(255, 255, 255, 0.25)';
    g.fillRect(pitX + 4 + off, py, 16, 3);
  }
  g.fillStyle = brokenTv ? CRT_DANGER : '#F87171';
  g.font = '900 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(state.signalBarsActive ? 'STATIC VOID' : 'NO SIGNAL VOID ⚡', pitX + pitW * 0.5, FLOOR_Y + 54);

  // 3. Beat 1 Tunnel Spikes, Neon "100% SAFE SHORTCUT" Sign & Red Crayon Boxing Glove
  const spX = tx(CLOWN_ROOF_SPEC.x + 0.25);
  const spW = tw(CLOWN_ROOF_SPEC.w - 0.5);
  const ceilY = state.clownRoof.y + state.clownRoof.h;
  const spikeLen = th(0.24);
  const teeth = 7;
  const toothW = spW / teeth;
  g.fillStyle = brokenTv ? CRT_DANGER : PAINT_RED;
  g.strokeStyle = brokenTv ? '#FF9AA8' : PAINT_BLACK;
  g.lineWidth = 1.8;
  g.beginPath();
  for (let i = 0; i < teeth; i++) {
    const sx = spX + i * toothW;
    g.moveTo(sx, ceilY);
    g.lineTo(sx + toothW * 0.5, ceilY + spikeLen);
    g.lineTo(sx + toothW, ceilY);
  }
  g.closePath();
  g.fill();
  g.stroke();

  // Neon arrow signboard inside tunnel (6.7..9.1t)
  const signPulse = state.animFrames % 30 < 15;
  const sgX = tx(6.65);
  const sgY = FLOOR_Y - th(0.92);
  const sgW = tw(2.5);
  const sgH = th(0.84);
  g.fillStyle = brokenTv ? CRT_INNER : signPulse ? '#111827' : '#1E293B';
  g.fillRect(sgX, sgY, sgW, sgH);
  g.strokeStyle = CRT_NEON;
  g.lineWidth = 2;
  g.strokeRect(sgX, sgY, sgW, sgH);
  g.fillStyle = signPulse ? CRT_NEON : '#99FFBB';
  g.font = '900 7.2px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('100% SAFE', sgX + sgW * 0.5, sgY + sgH * 0.32);
  g.fillText('SHORTCUT 👉', sgX + sgW * 0.5, sgY + sgH * 0.7);

  // Giant Red Crayon Boxing Glove springing up on Clown Trap
  if (state.clownTrapTriggered) {
    const gx = tx(CLOWN_TRIGGER_X_T + 0.15);
    const lift = Math.round(state.clownGloveProgress * th(1.12));
    const gy = FLOOR_Y - lift;
    g.fillStyle = '#B45309';
    g.fillRect(gx + 10, gy + 14, 12, Math.max(4, lift));
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.strokeRect(gx + 10, gy + 14, 12, Math.max(4, lift));

    g.fillStyle = PAINT_RED;
    g.beginPath();
    g.roundRect(gx - 2, gy - 14, 36, 30, 10);
    g.fill();
    g.stroke();
    g.fillStyle = PAINT_WHITE;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.fillText('BOINK!', gx + 16, gy + 1);
  }

  // 4. Signal Bar Platforms (BAR_1 & BAR_2) — Visible ONLY after Accepting Mummy's Call
  if (state.signalBarsActive) {
    drawCrtPlatform(g, state.bar1.x, state.bar1.y, state.bar1.w, state.bar1.h, '📶 BAR 1');
    drawCrtPlatform(g, state.bar2.x, state.bar2.y, state.bar2.w, state.bar2.h, '📶 BAR 2');
  }

  // 5. Beat 3 Retro [ 📺 CH+ ] Button (x = 23.4..24.6t, y = 2.1t)
  const chBob = state.channel === 1 ? Math.round(Math.sin(state.animFrames * 0.14) * 2) : 0;
  const cx = CH_BTN_RECT.x;
  const cy = CH_BTN_RECT.y + chBob;
  const cw = CH_BTN_RECT.w;
  const ch = CH_BTN_RECT.h;

  if (state.channel === 2) {
    g.fillStyle = CRT_INNER;
    g.strokeStyle = CRT_NEON;
  } else {
    g.fillStyle = brokenTv ? '#1F2937' : PAINT_GREY;
    g.strokeStyle = brokenTv ? CRT_NEON : PAINT_BLACK;
  }
  g.lineWidth = 2.5;
  g.fillRect(cx, cy, cw, ch);
  g.strokeRect(cx, cy, cw, ch);
  g.fillStyle = state.channel === 2 ? CRT_NEON : brokenTv ? '#FFFFFF' : PAINT_BLACK;
  g.font = '900 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('📺 CH+', cx + cw * 0.5, cy + ch * 0.5);

  // 6. Beat 3 Exit Door (x = 28.0t)
  const ex = EXIT_DOOR.x;
  const ey = EXIT_DOOR.y;
  const ew = EXIT_DOOR.w;
  const eh = EXIT_DOOR.h;
  if (state.channel === 1) {
    const jitter = state.animFrames % 10 < 5 ? -1.5 : 1.5;
    g.fillStyle = brokenTv ? '#1A0A12' : '#450A0A';
    g.strokeStyle = CRT_DANGER;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(ex + jitter, ey, ew, eh, [8, 8, 0, 0]);
    g.fill();
    g.stroke();

    // Eerie crimson static eyes inside CH-01 Horror door
    if (state.animFrames % 18 < 14) {
      g.fillStyle = CRT_DANGER;
      g.fillRect(ex + jitter + 12, ey + 24, 7, 5);
      g.fillRect(ex + jitter + ew - 19, ey + 24, 7, 5);
    }
    if (state.ghostScareActive) {
      g.fillStyle = '#FFFFFF';
      g.fillRect(ex + 6, ey + 6, ew - 12, eh - 12);
      g.fillStyle = CRT_DANGER;
      g.font = '900 18px "Space Grotesk", sans-serif';
      g.fillText('👻', ex + ew * 0.5, ey + eh * 0.5);
    }
    g.fillStyle = CRT_DANGER;
    g.font = '900 9px "JetBrains Mono", monospace';
    g.fillText('CH-01 👻', ex + ew * 0.5, ey - 9);
  } else {
    g.fillStyle = 'rgba(34, 255, 102, 0.25)';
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
    g.fillText('EXIT', ex + ew * 0.5, ey - 9);
  }

  // 7. Beat 2 Incoming Call Card ("📞 INCOMING CALL — MUMMY ❤️")
  if (state.callActive && !state.callHandled) {
    const { card, declineBtn, acceptBtn } = getLiveCallRects();

    // Drop shadow
    g.fillStyle = PAINT_BLACK;
    g.fillRect(card.x + 4, card.y + 4, card.w, card.h);

    // Card frame
    g.fillStyle = PAPER_CREAM;
    g.strokeStyle = PAPER_INK;
    g.lineWidth = 3;
    g.fillRect(card.x, card.y, card.w, card.h);
    g.strokeRect(card.x, card.y, card.w, card.h);

    // Header strip
    const headerPulse = state.animFrames % 20 < 10;
    g.fillStyle = headerPulse ? '#DC2626' : '#1E293B';
    g.fillRect(card.x, card.y, card.w, 26);
    g.strokeRect(card.x, card.y, card.w, 26);
    g.fillStyle = PAPER_CREAM;
    g.font = '900 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(i18n.pick('📞 INCOMING CALL — MOM ❤️', '📞 INCOMING CALL — MOM ❤️'), card.x + card.w * 0.5, card.y + 13);

    // Subtext
    g.fillStyle = PAPER_INK;
    g.font = '800 7.2px "JetBrains Mono", monospace';
    g.fillText(
      i18n.pick('2 Missed Calls · Answer or face the slipper!', '2 Missed Calls · Utha le warna chappal padegi'),
      card.x + card.w * 0.5,
      card.y + 43,
      card.w - 14
    );

    // [ 🔴 DECLINE ] Button
    g.fillStyle = PAINT_BLACK;
    g.fillRect(declineBtn.x + 2, declineBtn.y + 2, declineBtn.w, declineBtn.h);
    g.fillStyle = '#EF4444';
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.fillRect(declineBtn.x, declineBtn.y, declineBtn.w, declineBtn.h);
    g.strokeRect(declineBtn.x, declineBtn.y, declineBtn.w, declineBtn.h);
    g.fillStyle = '#FFFFFF';
    g.font = '900 9.5px "JetBrains Mono", monospace';
    g.fillText('🔴 DECLINE', declineBtn.x + declineBtn.w * 0.5, declineBtn.y + declineBtn.h * 0.5);

    // [ 🟢 ACCEPT ] Button
    g.fillStyle = PAINT_BLACK;
    g.fillRect(acceptBtn.x + 2, acceptBtn.y + 2, acceptBtn.w, acceptBtn.h);
    g.fillStyle = '#10B981';
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.fillRect(acceptBtn.x, acceptBtn.y, acceptBtn.w, acceptBtn.h);
    g.strokeRect(acceptBtn.x, acceptBtn.y, acceptBtn.w, acceptBtn.h);
    g.fillStyle = '#FFFFFF';
    g.fillText('🟢 ACCEPT', acceptBtn.x + acceptBtn.w * 0.5, acceptBtn.y + acceptBtn.h * 0.5);
  }

  // 8. Flying Chappal Express Volley after Declining Mummy's Call
  if (state.chappalVolleyActive) {
    for (const ch of state.chappals) {
      if (ch.delay > 0) continue;
      g.save();
      g.translate(ch.x, ch.y);
      g.rotate(ch.angle);
      g.fillStyle = '#DC2626';
      g.strokeStyle = PAINT_BLACK;
      g.lineWidth = 2.2;
      g.beginPath();
      g.roundRect(-14, -7, 28, 14, 6);
      g.fill();
      g.stroke();
      g.strokeStyle = '#FACC15';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(-4, -5);
      g.lineTo(4, 0);
      g.lineTo(-4, 5);
      g.stroke();
      g.restore();
    }
  }

  g.restore();
}

function drawOverlayForeground(ctx, g) {
  const td = ctx.themeDirector || themeDirector;
  g.save();

  // MS Paint Top Toolbar while still in MS Paint era
  if (!td.isBrokenTv()) {
    g.fillStyle = PAINT_GREY;
    g.fillRect(0, 0, LOGICAL_WIDTH, TOOLBAR_H);
    g.fillStyle = PAINT_WHITE;
    g.fillRect(0, 0, LOGICAL_WIDTH, 2);
    g.fillStyle = PAINT_GREY_DARK;
    g.fillRect(0, TOOLBAR_H - 2, LOGICAL_WIDTH, 2);
    g.fillStyle = PAINT_BLACK;
    g.fillRect(0, TOOLBAR_H - 1, LOGICAL_WIDTH, 1);

    g.fillStyle = PAINT_NAVY;
    g.fillRect(8, 5, 160, 24);
    g.fillStyle = PAINT_WHITE;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('signal_gaya.bmp - SketchPad', 15, 17);

    g.fillStyle = PAINT_WHITE;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 1.5;
    g.fillRect(LOGICAL_WIDTH - 156, 5, 146, 24);
    g.strokeRect(LOGICAL_WIDTH - 156, 5, 146, 24);
    g.fillStyle = state.callActive ? '#DC2626' : PAINT_BLACK;
    g.font = '900 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(state.callActive ? '📶 CALL: MOM ❤️' : '📶 SIGNAL: 100%', LOGICAL_WIDTH - 83, 17.5);
  }

  // Crimson Chappal Rage Flash after Declining Mummy's Call
  if (state.declineFlashTimer > 0) {
    const a = Math.min(0.45, state.declineFlashTimer * 0.65).toFixed(2);
    g.fillStyle = `rgba(220, 38, 38, ${a})`;
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  g.restore();
}

export default {
  id: 21,
  slot: 21,
  slug: 'signal_gaya',
  code: 'LVL 22',
  name: 'SIGNAL LOST',
  adapter: true,
  narratorIntro: 'That "100% SAFE SHORTCUT" in SketchPad looks totally legit... right?',
  narratorShame: 'Hung up on Mom AND opened the exit on a horror channel — double chaos!',
  narratorZeroDeath: 'Picked up groceries AND tuned RetroTV CH-02 cleanly! Pro move! 📺✅',
  clearTitle: 'LVL 22 CLEARED — RETROTV TUNED! 📺✅',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: "The first 'Safe Shortcut' is a trap — jump over its roof! Next, Mom calls: do NOT hit DECLINE or slippers fly, tap GREEN ACCEPT (or headbutt it) to spawn signal bars! Finally the door is on the horror channel — hit [CH+] first to switch!",
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Fell for the free shortcut? Jump OVER the roof instead! 🤡🥊',
    'Dared to reject Mom’s call?! The Flying Slipper arrived! 🩴💀',
    'Jumped into the static void before picking up the signal! 📺⚡',
    'Opened the exit on a Horror Channel! Hit CH+ to switch first! 👻📺',
  ],

  getLevelState() {
    if (!state) return null;
    const callRects = getLiveCallRects();
    return {
      era: themeDirector.getEra(),
      transitionActive: themeDirector.isTransitioning(),
      clownTrapTriggered: state.clownTrapTriggered,
      callTriggered: state.callTriggered,
      callActive: state.callActive,
      callHandled: state.callHandled,
      callChoice: state.callChoice,
      signalBarsActive: state.signalBarsActive,
      channel: state.channel,
      declineBtn: callRects.declineBtn,
      acceptBtn: callRects.acceptBtn,
      chBtn: { ...CH_BTN_RECT },
      exitFake: state.channel !== 2,
    };
  },

  onPointerDown(ctx, coords, event) {
    if (!state || state.disposed) return false;
    const pt =
      event && ctx?.input?.canvas
        ? getLogicalCanvasPoint(ctx.input.canvas, event.clientX, event.clientY)
        : coords;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return false;

    if (state.callActive && !state.callHandled) {
      const { declineBtn, acceptBtn } = getLiveCallRects();
      if (pointInPaddedRect(pt.x, pt.y, declineBtn, 6, 12)) {
        triggerMummyDecline(ctx);
        return true;
      }
      if (pointInPaddedRect(pt.x, pt.y, acceptBtn, 6, 12)) {
        triggerMummyAccept(ctx);
        return true;
      }
    }

    if (state.callChoice === 'ACCEPT' && state.channel === 1) {
      if (pointInPaddedRect(pt.x, pt.y, CH_BTN_RECT, CH_BTN_TAP_PAD, CH_BTN_TAP_PAD)) {
        triggerChannelPlus(ctx);
        return true;
      }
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
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // Beat 1: Fake "100% SAFE SHORTCUT" Tunnel under CLOWN_TUNNEL_ROOF
    if (
      !state.clownTrapTriggered &&
      heroCenterT >= CLOWN_TRIGGER_X_T &&
      heroCenterT <= CLOWN_ROOF_SPEC.x + CLOWN_ROOF_SPEC.w &&
      heroBottomUpT < 1.3
    ) {
      state.clownTrapTriggered = true;
      state.clownSpringTimer = 0;
      ctx.audio.play('goofy_clown_horn', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      hero.vx = 0;
      hero.vy = -520;
      hero.grounded = false;
      hero.standingPlatform = null;
    }

    if (state.clownTrapTriggered) {
      state.clownSpringTimer += dt;
      state.clownGloveProgress = Math.min(1, state.clownSpringTimer / 0.08);
      hero.vx = 0;
      hero.vy = Math.min(hero.vy, -360);
      const roofBotY = state.clownRoof.y + state.clownRoof.h;
      if ((hero.y <= roofBotY + 3 && state.clownSpringTimer >= 0.08) || state.clownSpringTimer >= 0.14) {
        ctx.triggerDeath(
          i18n.pick(
            'Fell for the "free shortcut"? Jump OVER the roof instead! 🤡🥊',
            'Free shortcut dekh ke fisal gaya? Upar se kood bhai! 🤡🥊'
          ),
          'sarcastic_claps',
          { reason: 'clown_shortcut' }
        );
        return;
      }
    }

    // Beat 2: Mom Calling Hijack @ x >= 11.2t
    if (!state.callTriggered && heroCenterT >= CALL_TRIGGER_X_T) {
      state.callTriggered = true;
      state.callActive = true;
      state.callDropT = 0;
      state.ringPulseTimer = 0;
      ctx.audio.play('phone_ring_mummy', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.say(
        i18n.pick('📞 MOM CALLING! DECLINE or ACCEPT?', '📞 MOM CALLING! DECLINE ya ACCEPT?'),
        2400
      );
    }

    if (state.callActive && !state.callHandled) {
      state.callDropT = Math.min(1, state.callDropT + dt / 0.14);
      state.ringPulseTimer += dt;
      if (state.ringPulseTimer >= 0.9) {
        state.ringPulseTimer = 0;
        ctx.audio.play('phone_ring_mummy', { channel: AUDIO_CHANNELS.SFX });
      }

      // Physical jump headbutt interaction from FLOOR_1
      if (!hero.grounded && hero.vy <= 80) {
        const { declineBtn, acceptBtn } = getLiveCallRects();
        const hitDecline = rectsOverlap(hero, declineBtn);
        const hitAccept = rectsOverlap(hero, acceptBtn);
        if (hitDecline && hitAccept) {
          const hCx = hero.x + hero.w * 0.5;
          const dDist = Math.abs(hCx - (declineBtn.x + declineBtn.w * 0.5));
          const aDist = Math.abs(hCx - (acceptBtn.x + acceptBtn.w * 0.5));
          if (aDist <= dDist) {
            triggerMummyAccept(ctx);
          } else {
            triggerMummyDecline(ctx);
          }
          return;
        }
        if (hitAccept) {
          triggerMummyAccept(ctx);
          return;
        }
        if (hitDecline) {
          triggerMummyDecline(ctx);
          return;
        }
      }
    }

    // Crimson Decline Flash & Flying Slipper Express Volley
    if (state.declineFlashTimer > 0) {
      state.declineFlashTimer = Math.max(0, state.declineFlashTimer - dt);
    }

    if (state.chappalVolleyActive) {
      const hCx = hero.x + hero.w * 0.5;
      const hCy = hero.y + hero.h * 0.5;
      for (const ch of state.chappals) {
        if (ch.delay > 0) {
          ch.delay = Math.max(0, ch.delay - dt);
          continue;
        }
        // Subtle homing pull toward hero so dodging across FLOOR_1 never stalls death
        const dx = hCx - ch.x;
        const dy = hCy - ch.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const speed = Math.hypot(ch.vx, ch.vy);
        ch.vx = ch.vx * 0.78 + ((dx / len) * speed) * 0.22;
        ch.vy = ch.vy * 0.78 + ((dy / len) * speed) * 0.22;
        ch.x += ch.vx * dt;
        ch.y += ch.vy * dt;
        ch.angle += ch.spin * dt;

        const chBox = { x: ch.x - 12, y: ch.y - 7, w: 24, h: 14 };
        if (rectsOverlap(hero, chBox)) {
          ctx.triggerDeath(
            i18n.pick(
              'Dared to reject Mom’s call?! The Flying Slipper arrived! 🩴💀',
              'Mom ka call kaatne ki himmat?! Chappal Express pahunch gayi! 🩴💀'
            ),
            'kanchana_jumpscare',
            { reason: 'mummy_chappal' }
          );
          return;
        }
      }
    }

    // PIT_SIGNAL Static Void (14.8..20.6t)
    const inPitSignal = heroCenterT > PIT_SIGNAL_START_T && heroCenterT < PIT_SIGNAL_END_T;
    if (inPitSignal && hero.y + hero.h > FLOOR_Y + 12) {
      ctx.triggerDeath(
        i18n.pick(
          'Jumped into the static void before picking up the signal! 📺⚡',
          'Signal aane se pehle hi static void mein kood gaya! 📺⚡'
        ),
        'tv_static_snap',
        { reason: 'static_void' }
      );
      return;
    }

    // Beat 3 Arrival on FLOOR_TV -> announce Horror channel
    if (!state.landedFloorTv && hero.grounded && heroCenterT >= PIT_SIGNAL_END_T) {
      state.landedFloorTv = true;
      if (state.channel === 1) {
        ctx.narrator.say(
          i18n.pick(
            '📺 CH-01: HORROR CHANNEL! Hit [CH+] above to switch channels!',
            '📺 CH-01: HORROR CHANNEL! Upar [CH+] dabaa ke channel badal!'
          ),
          2400
        );
      }
    }

    // Beat 3 [ 📺 CH+ ] Jump Headbutt Interaction from underneath (x = 23.4..24.6t, y = 2.1t)
    if (
      state.callChoice === 'ACCEPT' &&
      state.channel === 1 &&
      !hero.grounded &&
      hero.vy <= 80 &&
      rectsOverlap(hero, CH_BTN_RECT)
    ) {
      triggerChannelPlus(ctx);
    }
  },

  onDeath(ctx, { reason, soundKey, roast }) {
    if (reason === 'pit') {
      return {
        reason: 'static_void',
        soundKey: 'tv_static_snap',
        roast: i18n.pick(
          'Jumped into the static void before picking up the signal! 📺⚡',
          'Signal aane se pehle hi static void mein kood gaya! 📺⚡'
        ),
      };
    }
    if (reason === 'mummy_chappal' && ctx.audio.isPlaying('meme', 'kanchana_jumpscare')) {
      return { roast, soundKey, reason, continuePlayingKey: 'kanchana_jumpscare' };
    }
    return null;
  },

  onExit(ctx) {
    if (!state) return false;
    if (state.channel !== 2) {
      state.ghostScareActive = true;
      ctx.triggerDeath(
        i18n.pick(
          'Opened the exit on a Horror Channel! Hit CH+ to switch first! 👻📺',
          'Horror channel pe Exit khol diya! Upar CH+ dabaa ke channel badal! 👻📺'
        ),
        'kanchana_jumpscare',
        { reason: 'wrong_channel_ghost' }
      );
      return false;
    }
    return true;
  },

  dispose(ctx) {
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `L22 Era=${themeDirector.getEra()} Call=${state.callChoice || (state.callActive ? 'RING' : 'WAIT')} Bars=${state.signalBarsActive}`,
      `Channel=CH-0${state.channel} HeroX=${hx}t`,
    ];
  },

  draw(ctx, g) {
    drawArenaFloorAndProps(ctx, g);
  },

  drawForeground(ctx, g) {
    drawOverlayForeground(ctx, g);
  },
};
