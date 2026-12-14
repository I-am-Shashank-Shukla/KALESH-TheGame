import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── 24x7 TV News Studio Colors (Zero ctx.filter, Zero Math.random) ─────────
const CRT_NEON = '#22FF66';
const CRT_INNER = '#0B3D1A';
const CRT_DARK = '#111318';

const NEWS_RED = '#DC2626';
const NEWS_RED_DARK = '#7F1D1D';
const NEWS_YELLOW = '#FACC15';
const STUDIO_STEEL = '#334155';
const STUDIO_INK = '#0F172A';
const WHITE = '#F8FAFC';

function getTickerHeadline() {
  return i18n.pick(
    'BREAKING: PLAYER ABOUT TO FAIL AGAIN • LIVE • EXCLUSIVE • RATINGS THROUGH THE ROOF • ',
    'BREAKING: GUDDU PHIR HAAREGA • LIVE • EXCLUSIVE • DESH JAANNA CHAHTA HAI • '
  );
}

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_X_T = 1.2;

const SAFE_START_END_T = 2.2;
const BACK_SPIKE_START_T = 2.2;
const BACK_SPIKE_END_T = 3.0;
const TICKER_END_T = 11.8;
const CONVEYOR_PUSH_T_S = 2.4;

const MIC_SPIKES = Object.freeze([
  { x: 6.0, w: 0.6, h: 0.65 },
  { x: 9.0, w: 0.6, h: 0.65 },
]);

const MID_END_T = 19.8;
const PIT_TRP_START_T = 19.8;
const PIT_TRP_END_T = 25.0; // 5.2t broadcast void
const FLOOR_END_RIGHT_T = 29.8;
const EXIT_DOOR_X_T = 28.2;

// Headline Crushers above STUDIO_FLOOR_MID (x = 12.6..15.0 & 16.0..18.4, resting bottom y = 4.6t)
const CRUSHER_REST_T = 4.6;
const CRUSHER_H_T = 1.25;
const CRUSHER_SLAM_RATE_T_S = 20.0;
const CRUSHER_HOLD_S = 0.45;
const CRUSHER_RISE_RATE_T_S = 4.5;

// Physical CRT Volume Bar Bridge & Remote Button
const VOL_BTN_RECT = Object.freeze(rectTiles({ x: 18.4, y: 2.2, w: 1.2, h: 0.85 }));
const VOL_BTN_TAP_PAD = 10;
const VOL_DEBOUNCE_S = 0.2;
const VOL_STEP_TILES = Object.freeze([0, 1.3, 2.6, 3.9, 5.2]); // 25%, 50%, 75%, 100%

const SHARD_VECTORS = Object.freeze([
  { vx: -360, vy: -420 },
  { vx: -220, vy: -520 },
  { vx: -90, vy: -460 },
  { vx: 80, vy: -490 },
  { vx: 210, vy: -440 },
  { vx: 340, vy: -390 },
  { vx: -150, vy: -310 },
  { vx: 160, vy: -330 },
]);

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

function createCrusher(id, x, w, triggerX, shakeDurationS, label) {
  return {
    id,
    x,
    w,
    h: CRUSHER_H_T,
    triggerX,
    shakeDurationS,
    label,
    bottomT: CRUSHER_REST_T,
    phase: 'IDLE', // 'IDLE' | 'SHAKE' | 'SLAM' | 'HOLD' | 'RISE'
    timer: 0,
  };
}

function createInitialState() {
  const floorLeft = {
    id: 'bk24-floor-left',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(MID_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const volBridge = {
    id: 'bk24-vol-bridge',
    x: tx(PIT_TRP_START_T),
    y: FLOOR_Y - th(0.05),
    w: 0,
    h: th(0.55),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: true,
    customRender: true,
  };
  const floorEnd = {
    id: 'bk24-floor-end',
    x: tx(PIT_TRP_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_END_RIGHT_T - PIT_TRP_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,

    // Beat 2 Headline Crushers
    crushers: [
      createCrusher('c1', 12.6, 2.4, 12.3, 0.4, '⚡ BREAKING NEWS ⚡'),
      createCrusher('c2', 16.0, 2.4, 15.8, 0.36, '⚡ SUPER EXCLUSIVE ⚡'),
    ],

    // Beat 3 Volume Bar Bridge
    volLevel: 0, // 0..5
    volDebounceTimer: 0,
    overloadActive: false,
    overloadTimer: 0,
    overloadShards: [],

    // Platforms
    floorLeft,
    volBridge,
    floorEnd,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [state.floorLeft, state.volBridge, state.floorEnd];
}

function syncVolumeBridgeGeometry() {
  if (!state) return;
  if (state.overloadActive || state.volLevel <= 0 || state.volLevel >= 5) {
    state.volBridge.broken = true;
    state.volBridge.w = 0;
    return;
  }
  const lenTiles = VOL_STEP_TILES[Math.min(4, state.volLevel)] || 0;
  state.volBridge.w = tw(lenTiles);
  state.volBridge.broken = lenTiles <= 0;
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.BROKENTV);
  td.setDetailLevel(1);
  state = createInitialState();
  syncPlatforms(ctx);
  syncVolumeBridgeGeometry();
  ctx.narrator.say(
    i18n.pick(
      'KALESH TV LIVE! The News Ticker pushes you left — RUN!',
      'KALESH TAK LIVE! News Ticker peeche dhakelta hai — bhaag!'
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

function pointInPaddedRect(px, py, r, padX = 0, padY = 0) {
  return (
    px >= r.x - padX &&
    px <= r.x + r.w + padX &&
    py >= r.y - padY &&
    py <= r.y + r.h + padY
  );
}

function spawnOverloadShards() {
  const baseX = tx(PIT_TRP_START_T + 2.6);
  const baseY = FLOOR_Y - 10;
  state.overloadShards = SHARD_VECTORS.map((v, i) => ({
    x: baseX + ((i - 3.5) * 28),
    y: baseY,
    vx: v.vx,
    vy: v.vy,
    size: 10 + (i % 3) * 4,
  }));
}

function triggerVolumeUp(ctx) {
  if (!state || state.overloadActive || state.volDebounceTimer > 0) return false;
  state.volDebounceTimer = VOL_DEBOUNCE_S;
  state.volLevel = Math.min(5, state.volLevel + 1);

  if (state.volLevel < 4) {
    syncVolumeBridgeGeometry();
    ctx.audio.play('cartoon_tiptoe', { channel: AUDIO_CHANNELS.SFX });
    const pct = state.volLevel * 25;
    ctx.narrator.say(
      i18n.pick(
        `🔊 VOL ${pct}%! Hit it again to extend the bridge!`,
        `🔊 VOL ${pct}%! Bridge aur badhaane ke liye phir dabaa!`
      ),
      1600
    );
    return true;
  }

  if (state.volLevel === 4) {
    syncVolumeBridgeGeometry();
    ctx.audio.play('yaad_aya', { channel: AUDIO_CHANNELS.MEME });
    ctx.renderer.triggerShake(6, 0.16);
    ctx.ui.showToast?.(
      i18n.pick(
        'VOL 100% · BRIDGE READY ✅ Do NOT overload it!',
        'VOL 100% · BRIDGE READY ✅ Ab OVERLOAD mat karna!'
      ),
      2400
    );
    ctx.narrator.say(
      i18n.pick('VOL 100% · BRIDGE READY ✅ Now run to EXIT!', 'VOL 100% · BRIDGE READY ✅ Ab EXIT mein bhaag!'),
      2400
    );
    return true;
  }

  // Hit 5 -> SPEAKER OVERLOAD!
  state.overloadActive = true;
  state.overloadTimer = 0;
  syncVolumeBridgeGeometry();
  spawnOverloadShards();
  ctx.audio.play('kanchana_jumpscare', { channel: AUDIO_CHANNELS.MEME });
  ctx.renderer.triggerShake(12, 0.3);
  const overloadMsg = i18n.pick('SPEAKER BLOWN UP! 🔊💥', 'SPEAKER PHAT GAYA! 🔊💥');
  ctx.ui.showToast?.(overloadMsg, 2200);
  ctx.narrator.say(overloadMsg, 2000);
  return true;
}

// ─── Canvas Primitives (Zero ctx.filter, Zero Math.random) ─────────────────
function drawSpikesUp(g, x, yBot, w, h, fill, stroke) {
  const count = Math.max(2, Math.round(w / 11));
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
  void ctx;
  g.save();

  // 1. SAFE_START (0..2.2t), BACK_SPIKE base (2.2..3.0t), TICKER_CONVEYOR (3.0..11.8t), STUDIO_FLOOR_MID (11.8..19.8t)
  // Draw SAFE_START
  g.fillStyle = '#1E293B';
  g.fillRect(tx(0), FLOOR_Y, tw(SAFE_START_END_T), FLOOR_H);
  g.fillStyle = '#64748B';
  g.fillRect(tx(0), FLOOR_Y, tw(SAFE_START_END_T), 6);
  g.strokeStyle = '#94A3B8';
  g.lineWidth = 2;
  g.strokeRect(tx(0), FLOOR_Y, tw(SAFE_START_END_T), FLOOR_H);

  // Draw BACK_SPIKE_TRAP floor bay + red spikes
  g.fillStyle = NEWS_RED_DARK;
  g.fillRect(tx(BACK_SPIKE_START_T), FLOOR_Y, tw(BACK_SPIKE_END_T - BACK_SPIKE_START_T), FLOOR_H);
  drawSpikesUp(
    g,
    tx(BACK_SPIKE_START_T),
    FLOOR_Y,
    tw(BACK_SPIKE_END_T - BACK_SPIKE_START_T),
    th(0.55),
    NEWS_RED,
    '#FCA5A5'
  );

  // Draw TICKER_CONVEYOR (3.0..11.8t) — Glowing crimson & yellow leftward scrolling ticker
  const tkX = tx(BACK_SPIKE_END_T);
  const tkW = tw(TICKER_END_T - BACK_SPIKE_END_T);
  g.fillStyle = NEWS_RED_DARK;
  g.fillRect(tkX, FLOOR_Y, tkW, FLOOR_H);
  g.fillStyle = NEWS_RED;
  g.fillRect(tkX, FLOOR_Y, tkW, 28);
  g.fillStyle = NEWS_YELLOW;
  g.fillRect(tkX, FLOOR_Y, tkW, 5);
  g.strokeStyle = NEWS_YELLOW;
  g.lineWidth = 2.5;
  g.strokeRect(tkX, FLOOR_Y, tkW, FLOOR_H);

  // Animated chevron conveyor arrows moving leftward + clipped scrolling headline marquee
  g.save();
  g.beginPath();
  g.rect(tkX + 2, FLOOR_Y + 5, tkW - 4, 24);
  g.clip();
  const scrollPx = (state.animFrames * 2) % 360;
  g.fillStyle = NEWS_YELLOW;
  g.font = '900 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const headline = getTickerHeadline();
  const marquee = headline + headline;
  g.fillText(marquee, tkX - scrollPx, FLOOR_Y + 17);
  g.restore();

  // Bottom leftward push arrows along ticker floor
  const arrowOffset = (state.animFrames * 2) % 32;
  g.fillStyle = 'rgba(250, 204, 21, 0.72)';
  g.font = '900 12px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  for (let ax = tkX + 28 - arrowOffset; ax < tkX + tkW - 16; ax += 32) {
    g.fillText('◀', ax, FLOOR_Y + 46);
  }

  // Two narrow News Mic Spikes on ticker conveyor (6.0..6.6t & 9.0..9.6t)
  for (const ms of MIC_SPIKES) {
    const mx = tx(ms.x);
    const mw = tw(ms.w);
    const mh = th(ms.h);
    g.fillStyle = STUDIO_STEEL;
    g.fillRect(mx + mw * 0.3, FLOOR_Y - mh + 6, mw * 0.4, mh - 6);
    drawSpikesUp(g, mx, FLOOR_Y, mw, mh, NEWS_YELLOW, NEWS_RED);
  }

  // Draw STUDIO_FLOOR_MID (11.8..19.8t)
  const midX = tx(TICKER_END_T);
  const midW = tw(MID_END_T - TICKER_END_T);
  g.fillStyle = '#0F172A';
  g.fillRect(midX, FLOOR_Y, midW, FLOOR_H);
  g.fillStyle = '#38BDF8';
  g.fillRect(midX, FLOOR_Y, midW, 6);
  g.strokeStyle = '#38BDF8';
  g.lineWidth = 2.5;
  g.strokeRect(midX, FLOOR_Y, midW, FLOOR_H);
  g.fillStyle = '#94A3B8';
  g.font = '800 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('NEWSROOM DESK // BAIT THE HEADLINES', midX + midW * 0.5, FLOOR_Y + 26);

  // Beat 2 Falling Headline Crushers
  for (const c of state.crushers) {
    const shakX = c.phase === 'SHAKE' ? (state.animFrames % 4 < 2 ? -2.5 : 2.5) : 0;
    const cx = tx(c.x) + shakX;
    const cw = tw(c.w);
    const ch = th(c.h);
    const cy = tyFromFloor(c.bottomT, c.h);

    // Rail stem down from ceiling top
    g.fillStyle = STUDIO_STEEL;
    g.fillRect(cx + cw * 0.5 - 5, 0, 10, cy);

    g.fillStyle = c.phase === 'SHAKE' && state.animFrames % 8 < 4 ? NEWS_YELLOW : NEWS_RED;
    g.fillRect(cx, cy, cw, ch);
    g.strokeStyle = c.phase === 'SHAKE' ? WHITE : NEWS_YELLOW;
    g.lineWidth = 3;
    g.strokeRect(cx, cy, cw, ch);

    g.fillStyle = c.phase === 'SHAKE' && state.animFrames % 8 < 4 ? STUDIO_INK : WHITE;
    g.font = '900 6.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      c.phase === 'SHAKE' ? i18n.pick('INCOMING REPORT...', 'SOOTRON KE HAWALE...') : c.label,
      cx + cw * 0.5,
      cy + ch * 0.5,
      cw - 6
    );
  }

  // PIT_TRP_VOID (19.8..25.0t)
  const pitX = tx(PIT_TRP_START_T);
  const pitW = tw(PIT_TRP_END_T - PIT_TRP_START_T);
  g.fillStyle = '#07090D';
  g.fillRect(pitX, FLOOR_Y + 4, pitW, FLOOR_H);
  g.fillStyle = NEWS_RED;
  g.font = '900 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('5.2t VOID · HIT VOL+ 4x', pitX + pitW * 0.5, FLOOR_Y + 54);

  // Beat 3 Chunky [ 🔊 VOL + ] Remote Button (x = 18.4..19.6t, y = 2.2t)
  const vb = VOL_BTN_RECT;
  const pressOff = state.volDebounceTimer > 0 ? 2 : 0;
  g.fillStyle = state.volLevel >= 5 ? NEWS_RED : state.volLevel === 4 ? CRT_INNER : '#1E293B';
  g.fillRect(vb.x, vb.y + pressOff, vb.w, vb.h);
  g.strokeStyle = state.volLevel >= 5 ? '#FCA5A5' : CRT_NEON;
  g.lineWidth = 2.5;
  g.strokeRect(vb.x, vb.y + pressOff, vb.w, vb.h);
  g.fillStyle = state.volLevel >= 5 ? WHITE : CRT_NEON;
  g.font = '900 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('🔊 VOL+', vb.x + vb.w * 0.5, vb.y + pressOff + vb.h * 0.5);

  // Giant Retro CRT OSD Volume Bar across PIT_TRP_VOID
  const maxBarW = tw(5.2);
  const barY = FLOOR_Y - th(0.05);
  const barH = th(0.55);
  // Subtle outline slot showing 0% -> 100% track
  g.strokeStyle = 'rgba(34, 255, 102, 0.25)';
  g.lineWidth = 1.5;
  g.setLineDash([5, 5]);
  g.strokeRect(pitX, barY, maxBarW, barH);
  g.setLineDash([]);

  if (!state.overloadActive && state.volLevel > 0) {
    const bw = state.volBridge.w;
    g.fillStyle = 'rgba(34, 255, 102, 0.22)';
    g.fillRect(pitX - 2, barY - 2, bw + 4, barH + 4);
    g.fillStyle = CRT_INNER;
    g.fillRect(pitX, barY, bw, barH);

    // Segmented CRT OSD Volume Bricks
    const bricks = state.volLevel * 4;
    const stepPx = maxBarW / 16;
    for (let i = 0; i < bricks; i++) {
      g.fillStyle = CRT_NEON;
      g.fillRect(pitX + 3 + i * stepPx, barY + 3, stepPx - 3, barH - 6);
    }
    g.strokeStyle = CRT_NEON;
    g.lineWidth = 2.5;
    g.strokeRect(pitX, barY, bw, barH);

    g.fillStyle = CRT_NEON;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.fillText(
      state.volLevel === 4 ? 'VOL 100% · BRIDGE READY ✅' : `VOL ${state.volLevel * 25}%`,
      pitX + 4,
      barY - 10
    );
  } else if (state.overloadActive) {
    // Speaker Overload Crimson Shards
    for (const sh of state.overloadShards) {
      g.fillStyle = NEWS_RED;
      g.fillRect(sh.x - sh.size * 0.5, sh.y - sh.size * 0.5, sh.size, sh.size);
      g.strokeStyle = NEWS_YELLOW;
      g.lineWidth = 2;
      g.strokeRect(sh.x - sh.size * 0.5, sh.y - sh.size * 0.5, sh.size, sh.size);
    }
    g.fillStyle = NEWS_RED;
    g.font = '900 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(
      i18n.pick('VOL 120% · SPEAKER BLOWN UP! 🔊💥', 'VOL 120% · SPEAKER PHAT GAYA! 🔊💥'),
      pitX + pitW * 0.5,
      barY - 14
    );
  }

  // FLOOR_END (25.0..29.8t) & Exit Door (28.2t)
  const fe = state.floorEnd;
  g.fillStyle = 'rgba(34, 255, 102, 0.16)';
  g.fillRect(fe.x - 2, fe.y - 2, fe.w + 4, fe.h + 4);
  g.fillStyle = CRT_INNER;
  g.fillRect(fe.x, fe.y, fe.w, fe.h);
  g.fillStyle = CRT_NEON;
  g.fillRect(fe.x, fe.y, fe.w, 6);
  g.strokeStyle = CRT_NEON;
  g.lineWidth = 2.5;
  g.strokeRect(fe.x, fe.y, fe.w, fe.h);

  const ex = EXIT_DOOR.x;
  const ey = EXIT_DOOR.y;
  const ew = EXIT_DOOR.w;
  const eh = EXIT_DOOR.h;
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
  g.fillStyle = NEWS_YELLOW;
  g.beginPath();
  g.arc(ex + ew - 11, ey + eh * 0.55, 3.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = CRT_NEON;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('EXIT', ex + ew * 0.5, ey - 9);

  g.restore();
}

function drawStudioHudOverlays(ctx, g) {
  void ctx;
  g.save();

  // Upper-Left Safe Canvas Pill (below mobile HUD home/restart/LVL 24 buttons at y = 108px)
  const pulse = state.animFrames % 28 < 14;
  const liveW = 190;
  const liveH = 26;
  const liveX = 16;
  const liveY = 108;
  g.fillStyle = pulse ? NEWS_RED : NEWS_RED_DARK;
  g.fillRect(liveX, liveY, liveW, liveH);
  g.strokeStyle = WHITE;
  g.lineWidth = 2;
  g.strokeRect(liveX, liveY, liveW, liveH);
  g.fillStyle = WHITE;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(
    pulse
      ? i18n.pick('🔴 LIVE · KALESH TV', '🔴 LIVE · KALESH TAK')
      : i18n.pick('⚪ LIVE · KALESH TV', '⚪ LIVE · KALESH TAK'),
    liveX + 10,
    liveY + liveH * 0.5
  );

  // Upper-Right Studio TRP Ticker (below skip area, cleanly right of clue slot)
  const trpW = 290;
  const trpH = 28;
  const trpX = LOGICAL_WIDTH - trpW - 16;
  const trpY = 68;
  g.fillStyle = STUDIO_INK;
  g.fillRect(trpX, trpY, trpW, trpH);
  g.strokeStyle = NEWS_YELLOW;
  g.lineWidth = 2;
  g.strokeRect(trpX, trpY, trpW, trpH);
  g.fillStyle = NEWS_YELLOW;
  g.font = '900 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(
    i18n.pick('TRP: 999% (BREAKING COVERAGE)', 'TRP: 999% (DESH JAANNA CHAHTA HAI)'),
    trpX + trpW * 0.5,
    trpY + trpH * 0.5
  );

  // Blinding Crimson Flash when Speaker Overload triggers
  if (state.overloadActive) {
    const a = state.animFrames % 4 < 2 ? '0.32' : '0.16';
    g.fillStyle = `rgba(220, 38, 38, ${a})`;
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  g.restore();
}

export default {
  id: 23,
  slot: 23,
  slug: 'breaking_kalesh',
  code: 'LVL 24',
  name: 'BREAKING KALESH',
  adapter: true,
  hideThemeOsd: true,
  narratorIntro: 'KALESH TAK LIVE! Breaking News peeche dhakel rahi hai — bhaag!',
  narratorShame: 'TRP 999% pahunch gayi teri haar dekh ke! Headline ke neeche dab gaya!',
  narratorZeroDeath: 'Prime Time Debate jeet li! Bina speaker phaade 100% bridge cross! 📺🎤',
  clearTitle: 'LVL 24 CLEARED — TRP RECORD SHATTERED! 📺🔥',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: 'News Ticker peeche dhakelta hai — rukna mat aur mic spikes ke upar kood! Aage dono BREAKING NEWS boards pehle girne de, phir unke uthte hi nikal jaa. Aakhir mein [VOL+] button theek 4 baar dabaa (100%) toh hara Volume Bar bridge banega — 5vi baar dabaya toh speaker phat jaayega!',
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Breaking News ne peeche dhakel diya! Chalta reh bhai! 📺🏃',
    'Headline ke neeche dab gaya! TRP aasmaan chhoo gayi! 📺💥',
    '5 tile ka gaddha! Pehle upar VOL+ dabaa ke bridge bana! 🔊🕳️',
    '100% pe ruk jaana tha bhai! Speaker phaad diya! 🔊💀',
  ],

  getLevelState() {
    if (!state) return null;
    return {
      era: themeDirector.getEra(),
      volLevel: state.volLevel,
      volDebounceActive: state.volDebounceTimer > 0,
      overloadActive: state.overloadActive,
      bridgeWidthTiles: Number((state.volBridge.w / TILE).toFixed(2)),
      volBtn: { ...VOL_BTN_RECT },
      crushers: state.crushers.map((c) => ({
        id: c.id,
        phase: c.phase,
        bottomT: Number(c.bottomT.toFixed(2)),
      })),
    };
  },

  onPointerDown(ctx, coords, event) {
    if (!state || state.disposed || state.overloadActive) return false;
    const pt =
      event && ctx?.input?.canvas
        ? getLogicalCanvasPoint(ctx.input.canvas, event.clientX, event.clientY)
        : coords;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return false;

    if (pointInPaddedRect(pt.x, pt.y, VOL_BTN_RECT, VOL_BTN_TAP_PAD, VOL_BTN_TAP_PAD)) {
      return triggerVolumeUp(ctx);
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
    const heroLeftT = pxToTileX(hero.x);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    if (state.volDebounceTimer > 0) {
      state.volDebounceTimer = Math.max(0, state.volDebounceTimer - dt);
    }

    // ─── Speaker Overload Explosion Shockwave -> die:volume_overload ───────
    if (state.overloadActive) {
      state.overloadTimer += dt;
      for (const sh of state.overloadShards) {
        sh.vy += 1200 * dt;
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
      }
      if (state.overloadTimer >= 0.1) {
        ctx.triggerDeath(
          i18n.pick(
            'Should have stopped at 100%! You blew up the speaker! 🔊💀',
            '100% pe ruk jaana tha bhai! Speaker phaad diya! 🔊💀'
          ),
          'kanchana_jumpscare',
          { reason: 'volume_overload' }
        );
        return;
      }
    }

    // ─── 1. BACK_SPIKE_TRAP (2.2..3.0t) ───────────────────────────────────
    const backSpikeBox = {
      x: tx(BACK_SPIKE_START_T) + 4,
      y: FLOOR_Y - th(0.42),
      w: tw(BACK_SPIKE_END_T - BACK_SPIKE_START_T) - 8,
      h: th(0.42),
    };
    if (rectsOverlap(hero, backSpikeBox)) {
      ctx.triggerDeath(
        i18n.pick(
          'Breaking News pushed you backward! Keep running! 📺🏃',
          'Breaking News ne peeche dhakel diya! Chalta reh bhai! 📺🏃'
        ),
        'goofy_clown_horn',
        { reason: 'ticker_shred' }
      );
      return;
    }

    // ─── 2. TICKER_CONVEYOR (-2.4t/s Push) & Mic Spikes (6.0..6.6, 9.0..9.6) ──
    if (hero.grounded && heroCenterT >= BACK_SPIKE_END_T && heroCenterT <= TICKER_END_T) {
      hero.x = Math.max(0, hero.x - tw(CONVEYOR_PUSH_T_S) * dt);
    }

    for (const ms of MIC_SPIKES) {
      const mBox = {
        x: tx(ms.x) + 4,
        y: FLOOR_Y - th(ms.h * 0.8),
        w: tw(ms.w) - 8,
        h: th(ms.h * 0.8),
      };
      if (rectsOverlap(hero, mBox)) {
        ctx.triggerDeath(
          i18n.pick(
            'Breaking News pushed you backward! Keep running! 📺🏃',
            'Breaking News ne peeche dhakel diya! Chalta reh bhai! 📺🏃'
          ),
          'goofy_clown_horn',
          { reason: 'ticker_shred' }
        );
        return;
      }
    }

    // ─── 3. STUDIO_FLOOR_MID Headline Crushers (CRUSHER_1 & CRUSHER_2) ─────
    for (const c of state.crushers) {
      if (c.phase === 'IDLE') {
        if (heroLeftT >= c.triggerX && heroLeftT <= c.x + c.w - 0.5) {
          c.phase = 'SHAKE';
          c.timer = 0;
          ctx.audio.play('dramatic_serial_sting', { channel: AUDIO_CHANNELS.MEME });
        }
      } else if (c.phase === 'SHAKE') {
        c.timer += dt;
        if (c.timer >= c.shakeDurationS - 1e-6) {
          c.phase = 'SLAM';
          c.timer = 0;
        }
      } else if (c.phase === 'SLAM') {
        c.bottomT = Math.max(0, c.bottomT - CRUSHER_SLAM_RATE_T_S * dt);
        if (c.bottomT <= 0) {
          c.bottomT = 0;
          c.phase = 'HOLD';
          c.timer = 0;
          ctx.renderer.triggerShake(6, 0.14);
        }
      } else if (c.phase === 'HOLD') {
        c.timer += dt;
        if (c.timer >= CRUSHER_HOLD_S - 1e-6) {
          c.phase = 'RISE';
          c.timer = 0;
        }
      } else if (c.phase === 'RISE') {
        c.bottomT = Math.min(CRUSHER_REST_T, c.bottomT + CRUSHER_RISE_RATE_T_S * dt);
        if (c.bottomT >= CRUSHER_REST_T) {
          c.bottomT = CRUSHER_REST_T;
          c.phase = 'IDLE';
          c.timer = 0;
        }
      }

      const cBox = {
        x: tx(c.x) + 4,
        y: tyFromFloor(c.bottomT, c.h) + 4,
        w: tw(c.w) - 8,
        h: th(c.h) - 6,
      };
      if (rectsOverlap(hero, cBox)) {
        ctx.triggerDeath(
          i18n.pick(
            'Crushed under the headline! Ratings just skyrocketed! 📺💥',
            'Headline ke neeche dab gaya! TRP aasmaan chhoo gayi! 📺💥'
          ),
          'title_slam_hit',
          { reason: 'breaking_crushed' }
        );
        return;
      }
    }

    // ─── 4. [ 🔊 VOL + ] Physical Headbutt Trigger (0.20s Debounce) ────────
    if (
      !state.overloadActive &&
      state.volDebounceTimer <= 0 &&
      !hero.grounded &&
      hero.vy <= 80 &&
      rectsOverlap(hero, VOL_BTN_RECT)
    ) {
      triggerVolumeUp(ctx);
    }

    // ─── 5. PIT_TRP_VOID (19.8..25.0t) -> die:trp_pit ───────────────────────
    const inTrpVoid = heroCenterT > PIT_TRP_START_T && heroCenterT < PIT_TRP_END_T;
    if (inTrpVoid && hero.y + hero.h > FLOOR_Y + 12) {
      ctx.triggerDeath(
        i18n.pick(
          '5-tile studio void! Hit VOL+ above to build the bridge first! 🔊🕳️',
          '5 tile ka gaddha! Pehle upar VOL+ dabaa ke bridge bana! 🔊🕳️'
        ),
        'meri_jung_sad',
        { reason: 'trp_pit' }
      );
      return;
    }
    void heroBottomUpT;
  },

  onDeath(ctx, { reason, soundKey, roast }) {
    if (reason === 'pit') {
      return {
        reason: 'trp_pit',
        soundKey: 'meri_jung_sad',
        roast: i18n.pick(
          '5-tile studio void! Hit VOL+ above to build the bridge first! 🔊🕳️',
          '5 tile ka gaddha! Pehle upar VOL+ dabaa ke bridge bana! 🔊🕳️'
        ),
      };
    }
    if (reason === 'volume_overload' && ctx.audio.isPlaying('meme', 'kanchana_jumpscare')) {
      return { roast, soundKey, reason, continuePlayingKey: 'kanchana_jumpscare' };
    }
    return null;
  },

  dispose(ctx) {
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    const c1 = state.crushers[0];
    const c2 = state.crushers[1];
    return [
      `L24 Vol=${state.volLevel * 25}% Over=${state.overloadActive} HeroX=${hx}t`,
      `C1=${c1.phase}(${c1.bottomT.toFixed(1)}t) C2=${c2.phase}(${c2.bottomT.toFixed(1)}t)`,
    ];
  },

  draw(ctx, g) {
    drawArenaWorld(ctx, g);
  },

  drawForeground(ctx, g) {
    drawStudioHudOverlays(ctx, g);
  },
};
