import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Broken RetroTV CRT Palette (Zero ctx.filter, Zero Math.random) ─────────
const CRT_NEON = '#22FF66';
const CRT_NEON_SOFT = '#99FFBB';
const CRT_INNER = '#0B3D1A';
const CRT_DARK = '#0E1116';
const CRT_SLATE = '#1E293B';
const INK = '#111111';
const CRIMSON = '#FF3B4E';
const CRIMSON_DARK = '#7F1D1D';
const AMBER = '#FACC15';
const WHITE = '#F8FAFC';

// ─── Arena Tile Constants (30 x 16.875 Grid) ───────────────────────────────
const SPAWN_X_T = 1.4;

const FLOOR_1_END_T = 5.8;
const FAKE_FLOOR_START_T = 5.8;
const FAKE_FLOOR_END_T = 8.0; // 2.2t jumpable gap once collapsed

const FLOOR_MID_START_T = 8.0;
const FLOOR_MID_END_T = 20.6;

const TRAP2_SPIKE_X_T = 12.2;
const TRAP2_SPIKE_W_T = 1.1; // 12.2 .. 13.3
const TRAP2_SPIKE_H_T = 0.72;

const CEIL_BEAM_X_T = 16.4;
const CEIL_BEAM_W_T = 3.2; // 16.4 .. 19.6
const HERO_H_T = PHYSICS.PLAYER_HEIGHT / TILE; // 1.0625t (34px)
const CEIL_SPIKE_TIP_UP_T = HERO_H_T + 0.42; // 1.4825t -> 13.44px headroom walking flat
const CEIL_BEAM_BOTTOM_UP_T = 2.2;
const CEIL_BEAM_TOP_UP_T = 3.05;

const PIT_REAL_START_T = 20.6;
const PIT_REAL_END_T = 22.6; // 2.0t open CRT pit

const FLOOR_END_START_T = 22.6;
const FLOOR_END_RIGHT_T = 29.8;
const EXIT_DOOR_X_T = 28.0;

// Pit collapse shards (deterministic initial trajectories)
const SHARD_VECTORS = Object.freeze([
  Object.freeze({ offT: 0.25, vx: -70, vy: -110 }),
  Object.freeze({ offT: 0.7, vx: -20, vy: -140 }),
  Object.freeze({ offT: 1.25, vx: 35, vy: -125 }),
  Object.freeze({ offT: 1.8, vx: 80, vy: -95 }),
]);

const TRAP2_HAZARD_BOX = Object.freeze({
  x: tx(TRAP2_SPIKE_X_T) + 4,
  y: FLOOR_Y - th(TRAP2_SPIKE_H_T) + 4,
  w: tw(TRAP2_SPIKE_W_T) - 8,
  h: th(TRAP2_SPIKE_H_T) - 4,
});

const CEIL_SPIKE_TIP_Y = FLOOR_Y - th(CEIL_SPIKE_TIP_UP_T);
const CEIL_BEAM_TOP_Y = FLOOR_Y - th(CEIL_BEAM_TOP_UP_T);
const CEIL_HAZARD_BOX = Object.freeze({
  x: tx(CEIL_BEAM_X_T) + 4,
  y: CEIL_BEAM_TOP_Y,
  w: tw(CEIL_BEAM_W_T) - 8,
  h: CEIL_SPIKE_TIP_Y - CEIL_BEAM_TOP_Y,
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
  y: tyFromFloor(0, HERO_H_T),
});

let state = null;

function buildAttemptState() {
  const floor1 = {
    id: 'l25_floor_1',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(FLOOR_1_END_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };
  const fakeFloor1 = {
    id: 'l25_fake_floor_1',
    x: tx(FAKE_FLOOR_START_T),
    y: FLOOR_Y,
    w: tw(FAKE_FLOOR_END_T - FAKE_FLOOR_START_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };
  const floorMid = {
    id: 'l25_floor_mid',
    x: tx(FLOOR_MID_START_T),
    y: FLOOR_Y,
    w: tw(FLOOR_MID_END_T - FLOOR_MID_START_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };
  const floorEnd = {
    id: 'l25_floor_end',
    x: tx(FLOOR_END_START_T),
    y: FLOOR_Y,
    w: tw(FLOOR_END_RIGHT_T - FLOOR_END_START_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };

  return {
    tick: 0,
    elapsed: 0,
    disposed: false,
    platforms: [floor1, fakeFloor1, floorMid, floorEnd],
    fakeFloor1,

    // One-shot narrative & trap flags per attempt
    startLineFired: false,
    baitWalkFired: false,
    trap1Collapsed: false,
    trap1CollapseTimer: 0,
    trap1DodgeFired: false,

    baitNoJumpFired: false,
    trap2Popped: false,
    trap2Anim: 0,

    baitReverseFired: false,

    doorGaslightFired: false,
    idleOnEndTicks: 0,
    idleFired: false,

    narratorBanner: {
      active: false,
      key: '',
      text: '',
      ticksLeft: 0,
      mood: 'calm',
      phase: 0,
    },
  };
}

const BANNER_MOOD_COLORS = Object.freeze({
  calm: CRT_NEON,
  urgent: AMBER,
  mock: CRIMSON,
  salty: CRIMSON,
});

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function setNarratorBanner(ctx, key, text, durationTicks = 140, mood = 'calm', sfxKey = null) {
  if (!state) return;
  state.narratorBanner = {
    active: true,
    key,
    text,
    ticksLeft: Math.max(1, Math.round(durationTicks)),
    mood,
    phase: state.narratorBanner?.phase || 0,
  };
  if (sfxKey) {
    ctx?.audio?.play?.(sfxKey);
  }
}

function syncPlatforms(ctx) {
  if (!ctx?.world?.level || !state) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = { ...EXIT_DOOR };
}

function drawBackgroundOscilloscope(ctx, g) {
  void ctx;
  const nb = state?.narratorBanner;
  const active = Boolean(nb?.active);
  const phase = nb?.phase || 0;
  const mood = nb?.mood || 'calm';

  const waveColor =
    mood === 'urgent' ? AMBER : mood === 'mock' || mood === 'salty' ? CRIMSON : CRT_NEON;

  const bandY = 148;
  const bandH = 118;
  const midY = bandY + bandH * 0.5;

  g.save();

  // Subtle upper-sky oscilloscope frame
  g.fillStyle = 'rgba(8, 22, 14, 0.48)';
  g.fillRect(24, bandY, LOGICAL_WIDTH - 48, bandH);
  g.strokeStyle = active ? 'rgba(34, 255, 102, 0.24)' : 'rgba(34, 255, 102, 0.12)';
  g.lineWidth = 1.5;
  g.strokeRect(24, bandY, LOGICAL_WIDTH - 48, bandH);

  // Graticule grid lines
  g.strokeStyle = 'rgba(34, 255, 102, 0.08)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = 64; gx < LOGICAL_WIDTH - 32; gx += 48) {
    g.moveTo(gx, bandY + 4);
    g.lineTo(gx, bandY + bandH - 4);
  }
  for (let gy = bandY + 24; gy < bandY + bandH; gy += 34) {
    g.moveTo(28, gy);
    g.lineTo(LOGICAL_WIDTH - 28, gy);
  }
  g.stroke();

  // Oscilloscope trace
  g.strokeStyle = active ? waveColor : 'rgba(34, 255, 102, 0.36)';
  g.lineWidth = active ? 2.5 : 1.5;
  g.globalAlpha = active ? 0.58 : 0.45;
  g.beginPath();

  const xStart = 32;
  const xEnd = LOGICAL_WIDTH - 32;
  for (let x = xStart; x <= xEnd; x += 6) {
    let dy = 0;
    if (active) {
      const env = Math.sin(((x - xStart) / (xEnd - xStart)) * Math.PI);
      const h1 = Math.sin(x * 0.062 + phase * 1.85);
      const h2 = Math.cos(x * 0.029 - phase * 1.15);
      const h3 = Math.sin(x * 0.145 + phase * 3.1) * 0.45;
      const amp = mood === 'urgent' ? 42 : mood === 'calm' ? 30 : 38;
      dy = (h1 * 0.5 + h2 * 0.3 + h3 * 0.2) * amp * (0.35 + 0.65 * env);
    } else {
      dy = Math.sin(x * 0.03 + state.tick * 0.04) * 1.1;
    }
    const y = midY + dy;
    if (x === xStart) {
      g.moveTo(x, y);
    } else {
      g.lineTo(x, y);
    }
  }
  g.stroke();

  // Tiny monitor tag inside top-left corner of scope
  g.globalAlpha = active ? 0.78 : 0.42;
  g.fillStyle = active ? waveColor : CRT_NEON_SOFT;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText(active ? `SCOPE // TX LIVE [${mood.toUpperCase()}]` : 'SCOPE // CARRIER IDLE', 34, bandY + 7);

  g.restore();
}

function drawCrtSolidFloor(g, x, w, label = null) {
  g.fillStyle = '#0D2114';
  g.fillRect(x, FLOOR_Y, w, FLOOR_H);

  // Inner circuit grid
  g.strokeStyle = 'rgba(34, 255, 102, 0.14)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = Math.ceil(x / 32) * 32; gx < x + w; gx += 32) {
    g.moveTo(gx, FLOOR_Y + 6);
    g.lineTo(gx, FLOOR_Y + FLOOR_H);
  }
  g.moveTo(x, FLOOR_Y + 34);
  g.lineTo(x + w, FLOOR_Y + 34);
  g.stroke();

  // Crisp glowing top rail
  g.fillStyle = CRT_INNER;
  g.fillRect(x, FLOOR_Y, w, 7);
  g.fillStyle = CRT_NEON;
  g.fillRect(x, FLOOR_Y, w, 2.5);

  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.strokeRect(x, FLOOR_Y, w, FLOOR_H);

  if (label) {
    g.fillStyle = 'rgba(153, 255, 187, 0.55)';
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x + w * 0.5, FLOOR_Y + 20);
  }
}

function drawFakeFloorBeat1(g) {
  const fx = tx(FAKE_FLOOR_START_T);
  const fw = tw(FAKE_FLOOR_END_T - FAKE_FLOOR_START_T);

  if (!state.trap1Collapsed) {
    // Disguised bright solid emerald CRT deck + reassuring sign below
    g.fillStyle = '#124923';
    g.fillRect(fx, FLOOR_Y, fw, FLOOR_H);

    // Top phosphor stripes
    g.fillStyle = CRT_NEON;
    g.fillRect(fx, FLOOR_Y, fw, 4);
    g.strokeStyle = '#6EE7B7';
    g.lineWidth = 2;
    g.strokeRect(fx + 1, FLOOR_Y + 1, fw - 2, FLOOR_H - 2);

    // Reassuring sign right underneath deck surface
    g.fillStyle = '#062611';
    g.fillRect(fx + 4, FLOOR_Y + 14, fw - 8, 28);
    g.strokeStyle = CRT_NEON;
    g.lineWidth = 1.5;
    g.strokeRect(fx + 4, FLOOR_Y + 14, fw - 8, 28);

    g.fillStyle = CRT_NEON;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('100% SOLID', fx + fw * 0.5, FLOOR_Y + 23);
    g.fillText('FLOOR [OK]', fx + fw * 0.5, FLOOR_Y + 34);
  } else {
    // Collapsed crimson pit + shards + glowing spikes!
    g.fillStyle = '#20050A';
    g.fillRect(fx, FLOOR_Y, fw, FLOOR_H);
    g.strokeStyle = CRIMSON;
    g.lineWidth = 2;
    g.strokeRect(fx, FLOOR_Y, fw, FLOOR_H);

    // Crimson spikes across pit floor
    const spikeBaseY = FLOOR_Y + 38;
    const count = 4;
    const step = fw / count;
    for (let i = 0; i < count; i++) {
      const sx = fx + i * step;
      g.fillStyle = CRIMSON;
      g.beginPath();
      g.moveTo(sx + 2, spikeBaseY);
      g.lineTo(sx + step * 0.5, FLOOR_Y + 4);
      g.lineTo(sx + step - 2, spikeBaseY);
      g.closePath();
      g.fill();
      g.strokeStyle = WHITE;
      g.lineWidth = 1;
      g.stroke();
    }

    // Falling broken emerald shards
    const t = state.trap1CollapseTimer;
    if (t < 1.2) {
      g.fillStyle = CRT_NEON;
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      for (const sh of SHARD_VECTORS) {
        const sx = fx + tx(sh.offT) + sh.vx * t;
        const sy = FLOOR_Y + 4 + sh.vy * t + 0.5 * 980 * t * t;
        g.fillRect(sx - 6, sy - 4, 12, 8);
        g.strokeRect(sx - 6, sy - 4, 12, 8);
      }
    }

    // Sarcastic label inside broken pit
    g.fillStyle = AMBER;
    g.font = '900 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(i18n.pick('IT WAS A LIE 🤡', 'JHOOTH THA 🤡'), fx + fw * 0.5, FLOOR_Y + 62);
  }
}

function drawBeat2TapeAndSpikes(g) {
  const tapeX = tx(11.35);
  const tapeW = tw(2.7);
  const popped = state.trap2Popped;

  // Reassuring green (turns crimson once sprung) floor tape
  g.fillStyle = popped ? CRIMSON_DARK : '#0D4420';
  g.fillRect(tapeX, FLOOR_Y + 10, tapeW, 22);
  g.strokeStyle = popped ? CRIMSON : CRT_NEON;
  g.lineWidth = 1.5;
  g.strokeRect(tapeX, FLOOR_Y + 10, tapeW, 22);

  g.fillStyle = popped ? '#FCA5A5' : CRT_NEON;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(popped ? 'SURPRISE! ▲' : 'NO JUMP ZONE', tapeX + tapeW * 0.5, FLOOR_Y + 21);

  // Pop-up CRT crimson spikes
  if (popped) {
    const sx = tx(TRAP2_SPIKE_X_T);
    const sw = tw(TRAP2_SPIKE_W_T);
    const fullH = th(TRAP2_SPIKE_H_T);
    const curH = Math.max(4, fullH * Math.min(1, state.trap2Anim));
    const count = 3;
    const step = sw / count;

    for (let i = 0; i < count; i++) {
      const bx = sx + i * step;
      g.fillStyle = CRIMSON;
      g.beginPath();
      g.moveTo(bx + 1.5, FLOOR_Y);
      g.lineTo(bx + step * 0.5, FLOOR_Y - curH);
      g.lineTo(bx + step - 1.5, FLOOR_Y);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.stroke();

      // Inner bright core highlight
      g.fillStyle = '#FDA4AF';
      g.beginPath();
      g.moveTo(bx + step * 0.35, FLOOR_Y);
      g.lineTo(bx + step * 0.5, FLOOR_Y - curH * 0.72);
      g.lineTo(bx + step * 0.65, FLOOR_Y);
      g.closePath();
      g.fill();
    }
  }
}

function drawBeat3CeilingAndFloorBait(g) {
  const bx = tx(CEIL_BEAM_X_T);
  const bw = tw(CEIL_BEAM_W_T);
  const beamBottomY = FLOOR_Y - th(CEIL_BEAM_BOTTOM_UP_T);
  const beamTopY = CEIL_BEAM_TOP_Y;
  const beamH = beamBottomY - beamTopY;

  // Low dark CRT overhead girder
  g.fillStyle = '#182230';
  g.fillRect(bx, beamTopY, bw, beamH);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.strokeRect(bx, beamTopY, bw, beamH);

  // Caution stripe along top/bottom rim of girder
  g.fillStyle = AMBER;
  g.fillRect(bx + 2, beamTopY + 2, bw - 4, 4);
  g.fillStyle = CRIMSON;
  g.fillRect(bx + 2, beamBottomY - 5, bw - 4, 4);

  g.fillStyle = WHITE;
  g.font = '900 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('CRT BEAM // 220V', bx + bw * 0.5, beamTopY + beamH * 0.5);

  // Downward spikes extending down to CEIL_SPIKE_TIP_Y
  const count = 8;
  const step = bw / count;
  for (let i = 0; i < count; i++) {
    const sx = bx + i * step;
    g.fillStyle = CRIMSON;
    g.beginPath();
    g.moveTo(sx + 1, beamBottomY);
    g.lineTo(sx + step * 0.5, CEIL_SPIKE_TIP_Y);
    g.lineTo(sx + step - 1, beamBottomY);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
  }

  // Flashing fake red caution chevrons on 100% solid floor underneath
  const cautionText = '⚠️ GADDHA! JUMP NOW! ⚠️';
  g.font = '900 9.5px "JetBrains Mono", monospace';
  const tapeW = Math.max(tw(2.8), Math.ceil(g.measureText(cautionText).width + 14));
  const tapeX = Math.round(bx + bw * 0.5 - tapeW * 0.5);
  const blink = state.baitReverseFired && state.tick % 18 < 10;

  g.fillStyle = blink ? '#7F1D1D' : '#2C0A0F';
  g.fillRect(tapeX, FLOOR_Y + 9, tapeW, 24);
  g.strokeStyle = blink ? AMBER : CRIMSON;
  g.lineWidth = 1.5;
  g.strokeRect(tapeX, FLOOR_Y + 9, tapeW, 24);

  g.fillStyle = blink ? WHITE : AMBER;
  g.fillText(cautionText, tapeX + tapeW * 0.5, FLOOR_Y + 21);
}

function drawRealPitVoid(g) {
  const px = tx(PIT_REAL_START_T);
  const pw = tw(PIT_REAL_END_T - PIT_REAL_START_T);

  g.fillStyle = '#07090C';
  g.fillRect(px, FLOOR_Y, pw, FLOOR_H);

  // Faint vertical CRT void scanlines
  g.fillStyle = 'rgba(255, 59, 78, 0.16)';
  for (let y = FLOOR_Y + 8; y < LOGICAL_HEIGHT; y += 12) {
    g.fillRect(px + 4, y, pw - 8, 2);
  }

  g.strokeStyle = CRIMSON;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px + 1, FLOOR_Y);
  g.lineTo(px + 1, LOGICAL_HEIGHT);
  g.moveTo(px + pw - 1, FLOOR_Y);
  g.lineTo(px + pw - 1, LOGICAL_HEIGHT);
  g.stroke();

  g.fillStyle = 'rgba(255, 92, 119, 0.72)';
  g.font = '900 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('REAL PIT', px + pw * 0.5, FLOOR_Y + 26);
}

function drawExitDoorAndGaslight(g) {
  const { x, y, w, h } = EXIT_DOOR;

  // True Exit Door (CRT emerald glow underneath)
  g.save();
  g.fillStyle = INK;
  g.fillRect(x + 4, y + 4, w, h);

  g.fillStyle = '#073018';
  g.fillRect(x, y, w, h);
  g.strokeStyle = CRT_NEON;
  g.lineWidth = 2.5;
  g.strokeRect(x, y, w, h);

  // Inner door panel & handle
  g.fillStyle = '#0D4F27';
  g.fillRect(x + 6, y + 18, w - 12, h - 22);
  g.fillStyle = AMBER;
  g.beginPath();
  g.arc(x + w - 10, y + h * 0.58, 3.5, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = CRT_NEON;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('EXIT', x + w * 0.5, y + 10);

  // Beat 4 Gaslight Blinking Fake Red Tape over the real Exit Door
  if (state.doorGaslightFired) {
    const flash = state.tick % 16 < 9;
    const bannerText = '⚠️ FAKE EXIT — TURN BACK! ⚠️';
    g.font = '900 9.5px "JetBrains Mono", monospace';
    const tagW = Math.max(164, Math.ceil(g.measureText(bannerText).width + 16));
    const tagH = 26;
    const tagX = Math.min(LOGICAL_WIDTH - tagW - 8, x + w * 0.5 - tagW * 0.5);
    const tagY = y - 34;

    g.fillStyle = INK;
    g.fillRect(tagX + 3, tagY + 3, tagW, tagH);
    g.fillStyle = flash ? CRIMSON : '#7F1D1D';
    g.fillRect(tagX, tagY, tagW, tagH);
    g.strokeStyle = flash ? AMBER : WHITE;
    g.lineWidth = 2;
    g.strokeRect(tagX, tagY, tagW, tagH);

    g.fillStyle = WHITE;
    g.fillText(bannerText, tagX + tagW * 0.5, tagY + tagH * 0.5);

    // Diagonal warning tape slapped right across the doorway
    g.save();
    g.translate(x + w * 0.5, y + h * 0.54);
    g.rotate(-0.32);
    g.fillStyle = flash ? AMBER : CRIMSON;
    g.fillRect(-34, -8, 68, 16);
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.strokeRect(-34, -8, 68, 16);
    g.fillStyle = INK;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.fillText(i18n.pick('FAKE DOOR!', 'NAKLI DOOR!'), 0, 0.5);
    g.restore();
  }

  g.restore();
}

function drawNarratorBanner(g) {
  const nb = state?.narratorBanner;
  if (!nb || !nb.active || nb.ticksLeft <= 0 || !nb.text) return;

  const accent = BANNER_MOOD_COLORS[nb.mood] || CRT_NEON;
  const barY = 66;
  const barH = 38;

  g.save();
  g.font = '800 14px "JetBrains Mono", monospace';
  const textW = Math.ceil(g.measureText(nb.text).width);
  const badgeW = 104;
  const totalW = Math.min(LOGICAL_WIDTH - 40, Math.max(320, badgeW + textW + 44));
  const barX = Math.round((LOGICAL_WIDTH - totalW) * 0.5);

  g.fillStyle = INK;
  g.fillRect(barX + 4, barY + 4, totalW, barH);

  g.fillStyle = CRT_DARK;
  g.fillRect(barX, barY, totalW, barH);
  g.strokeStyle = accent;
  g.lineWidth = 2;
  g.strokeRect(barX, barY, totalW, barH);

  g.fillStyle = accent;
  g.fillRect(barX, barY, 5, barH);

  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('NARRATOR', barX + 14, barY + 13);

  const eqX = barX + 14;
  const eqBaseY = barY + 28;
  for (let i = 0; i < 7; i++) {
    const amp = 0.25 + 0.75 * Math.abs(Math.sin(nb.phase * 1.4 + i * 0.85));
    const h = Math.round(2 + amp * 7);
    g.fillRect(eqX + i * 8, eqBaseY - h, 4, h);
  }

  g.fillStyle = 'rgba(248, 250, 252, 0.16)';
  g.fillRect(barX + badgeW - 6, barY + 6, 1.5, barH - 12);

  g.fillStyle = WHITE;
  g.font = '800 14px "JetBrains Mono", monospace';
  g.fillText(nb.text, barX + badgeW + 6, barY + barH * 0.5 + 0.5);

  g.restore();
}

export default {
  id: 24,
  slot: 24,
  slug: 'aawaz_aa_gayi',
  code: 'LVL 25',
  name: 'AAWAZ AA GAYI',
  title: 'LVL 25 — AAWAZ AA GAYI',
  clearTitle: 'LVL 25 CLEARED!',
  chapter: 2,
  isChapter2: true,
  hideThemeOsd: false,
  narratorIntro: 'Relax... iss level mein main help karunga.',
  narratorZeroDeath: 'Sab ulta karke bina mare nikal gaya? Suspicious.',
  spawn: SPAWN_POS,
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: "Narrator har ek baat JHOOTH bolta hai — bas uska ulta kar! 1) 'Floor safe hai' = kood jaa; 2) 'Jump mat maar' = kood jaa; 3) 'Jaldi jump maar' = bilkul mat kood, neeche se seedha chal; 4) 'Darwaza nakli hai' = woh ASLI hai, seedha andar ghus jaa!",
  },
  roasts: [
    'Narrator ki meethi baaton mein phans gaya! 🎙️🤡',
    'Trust issues free mein mil rahe hain yahaan! 📺💀',
    'Jhooth ka broadcast LIVE chal raha hai! 🔊',
  ],

  init(ctx) {
    state = buildAttemptState();
    syncPlatforms(ctx);

    const td = getThemeDir(ctx);
    td.setEra(THEME_ERAS.BROKENTV, { forceImmediate: true });
    td.setTvOsd({ channel: 'CH-25', subtitle: '', danger: false });
  },

  onRespawn(ctx) {
    state = buildAttemptState();
    syncPlatforms(ctx);

    const td = getThemeDir(ctx);
    td.setEra(THEME_ERAS.BROKENTV, { forceImmediate: true });
    td.setTvOsd({ channel: 'CH-25', subtitle: '', danger: false });
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.tick += 1;
    state.elapsed += dt;

    if (state.narratorBanner.active) {
      state.narratorBanner.phase += dt * 11;
      state.narratorBanner.ticksLeft = Math.max(0, state.narratorBanner.ticksLeft - 1);
      if (state.narratorBanner.ticksLeft === 0) {
        state.narratorBanner.active = false;
      }
    }

    if (state.trap1Collapsed) {
      state.trap1CollapseTimer += dt;
    }
    if (state.trap2Popped && state.trap2Anim < 1) {
      state.trap2Anim = Math.min(1, state.trap2Anim + dt * 14);
    }

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // ─── Opening Line (tick >= 12) ────────────────────────────────────────
    if (!state.startLineFired && state.tick >= 12 && !state.narratorBanner.active) {
      state.startLineFired = true;
      setNarratorBanner(
        ctx,
        'start',
        i18n.pick(
          "Relax... I'll help you beat this level.",
          'Relax... iss level mein main help karunga.'
        ),
        145,
        'calm',
        'click'
      );
    }

    // ─── BEAT 1: The Lying Safe Floor (5.8 .. 8.0t) ────────────────────────
    if (!state.baitWalkFired && heroCenterT >= 3.0) {
      state.startLineFired = true;
      state.baitWalkFired = true;
      setNarratorBanner(
        ctx,
        'bait_walk',
        i18n.pick('Keep walking... the floor is 100% safe.', 'Seedha chal... floor bilkul safe hai.'),
        140,
        'calm',
        'click'
      );
    }

    if (
      !state.trap1Collapsed &&
      heroCenterT >= 6.0 &&
      heroCenterT <= 7.8 &&
      heroBottomUpT <= 0.15 &&
      hero.grounded
    ) {
      state.trap1Collapsed = true;
      state.trap1CollapseTimer = 0;
      state.fakeFloor1.solid = false;
      setNarratorBanner(
        ctx,
        'trap1_die',
        i18n.pick('See? ...Just kidding, I lied.', 'Maine kaha tha na? ...Achha, jhooth tha.'),
        150,
        'mock'
      );
      ctx.triggerDeath(
        i18n.pick(
          'Trusted the Narrator? "100% Solid Floor", right? 🤡',
          'Narrator pe bharosa? 100% Solid Floor tha na? 🤡'
        ),
        'sarcastic_claps',
        { reason: 'narrator_pit_lie' }
      );
      return;
    }

    if (
      !state.trap1DodgeFired &&
      !state.trap1Collapsed &&
      heroCenterT >= 8.4 &&
      hero.grounded &&
      heroBottomUpT <= 0.15
    ) {
      state.trap1DodgeFired = true;
      setNarratorBanner(
        ctx,
        'trap1_dodge',
        i18n.pick('Oh... stopped trusting me already?', 'Ohho... bharosa uth gaya mujhse?'),
        125,
        'mock',
        'click'
      );
    }

    // ─── BEAT 2: "Don't Jump" Pop-Up Spikes (12.2 .. 13.3t) ─────────────────
    if (!state.baitNoJumpFired && heroCenterT >= 9.6) {
      state.baitNoJumpFired = true;
      setNarratorBanner(
        ctx,
        'bait_nojump',
        i18n.pick('Do NOT jump here. I swear.', 'Yahaan jump mat maarna. Kasam se.'),
        135,
        'urgent',
        'click'
      );
    }

    if (!state.trap2Popped && heroCenterT >= 11.4) {
      state.trap2Popped = true;
      state.trap2Anim = 0.25;
      ctx.audio?.play?.('glitch_error_pop');
    }

    if (state.trap2Popped && rectsOverlap(hero, TRAP2_HAZARD_BOX)) {
      setNarratorBanner(
        ctx,
        'trap2_die',
        i18n.pick('Listened to me and died? Zero braincells?', 'Mera sun ke mar gaya? Akal kahaan hai?'),
        150,
        'mock'
      );
      ctx.triggerDeath(
        i18n.pick(
          'Narrator said don’t jump... and you actually obeyed?! 💀',
          'Narrator bola jump mat maar... aur tu maan gaya?! 💀'
        ),
        'goofy_clown_horn',
        { reason: 'narrator_spike_lie' }
      );
      return;
    }

    // ─── BEAT 3: Reverse-Psychology Ceiling Spikes (16.4 .. 19.6t) ─────────
    if (!state.baitReverseFired && heroCenterT >= 14.5) {
      state.baitReverseFired = true;
      setNarratorBanner(
        ctx,
        'bait_reverse',
        i18n.pick('Pit ahead... JUMP NOW!', 'Ab aage gaddha hai... jaldi jump maar!'),
        130,
        'urgent',
        'click'
      );
    }

    if (rectsOverlap(hero, CEIL_HAZARD_BOX)) {
      setNarratorBanner(
        ctx,
        'trap3_die',
        i18n.pick('Yes, please inspect the ceiling spikes too.', 'Haan, uupar waale spikes bhi dekh lete.'),
        145,
        'mock'
      );
      ctx.triggerDeath(
        i18n.pick(
          'Fell for reverse psychology! Just walk straight under! 🔼🤡',
          'Reverse psychology mein aa gaya! Neeche se seedha chalna tha! 🔼🤡'
        ),
        'meri_jung_sad',
        { reason: 'narrator_ceiling_lie' }
      );
      return;
    }

    // ─── PIT_REAL (20.6 .. 22.6t) -> real_pit OR narrator_door_bluff ────────
    if (heroCenterT > PIT_REAL_START_T && heroCenterT < PIT_REAL_END_T && hero.y + hero.h > FLOOR_Y + 12) {
      if (state.doorGaslightFired) {
        ctx.triggerDeath(
          i18n.pick(
            'Seriously left the real door and jumped backward?! 🚪🤡',
            'Sacchi darwaza chhod ke peeche kood gaya?! 🚪🤡'
          ),
          'sarcastic_claps',
          { reason: 'narrator_door_bluff' }
        );
      } else {
        ctx.triggerDeath(
          i18n.pick('Missed a literal 2-tile open pit?! 🕳️', '2 tile ka khula gaddha bhi nahi dekha?! 🕳️'),
          'faaah',
          { reason: 'real_pit' }
        );
      }
      return;
    }

    // ─── BEAT 4: Exit Door Gaslight (FLOOR_END 22.6 .. 29.8t) ──────────────
    if (!state.doorGaslightFired && heroCenterT >= 23.0 && hero.grounded) {
      state.doorGaslightFired = true;
      setNarratorBanner(
        ctx,
        'door_gaslight',
        i18n.pick("WAIT! That door is FAKE! Don't go!", 'Ruk! Woh darwaza nakli hai! Mat jaa!'),
        155,
        'urgent',
        'click'
      );
      ctx.renderer?.triggerShake?.(5, 0.25);
    }

    if (
      state.doorGaslightFired &&
      !state.idleFired &&
      heroCenterT >= 23.0 &&
      heroCenterT < 27.6 &&
      hero.grounded &&
      Math.abs(hero.vx) < 0.05
    ) {
      state.idleOnEndTicks += 1;
      if (state.idleOnEndTicks >= 150) {
        state.idleFired = true;
        setNarratorBanner(
          ctx,
          'idle',
          i18n.pick('Keep overthinking... sunset is free.', 'Haan, sochte reh... shaam ho jaayegi.'),
          140,
          'mock',
          'click'
        );
      }
    } else {
      state.idleOnEndTicks = 0;
    }
  },

  onExit() {
    setNarratorBanner(
      null,
      'win',
      i18n.pick("Won? Pure fluke. Let's see the next one.", 'Jeet gaya? Tukka tha. Dekhta hoon aage.'),
      150,
      'salty'
    );
    return true;
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'pit') {
      if (state?.doorGaslightFired) {
        return {
          reason: 'narrator_door_bluff',
          soundKey: 'sarcastic_claps',
          roast: i18n.pick(
            'Seriously left the real door and jumped backward?! 🚪🤡',
            'Sacchi darwaza chhod ke peeche kood gaya?! 🚪🤡'
          ),
        };
      }
      return {
        reason: 'real_pit',
        soundKey: 'faaah',
        roast: i18n.pick('Missed a literal 2-tile open pit?! 🕳️', '2 tile ka khula gaddha bhi nahi dekha?! 🕳️'),
      };
    }
    return null;
  },

  dispose(ctx) {
    getThemeDir(ctx).reset();
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    const nb = state.narratorBanner;
    return {
      bannerActive: Boolean(nb?.active),
      bannerKey: nb?.key || '',
      bannerText: nb?.text || '',
      bannerMood: nb?.mood || 'calm',
      trap1Collapsed: state.trap1Collapsed,
      trap2Popped: state.trap2Popped,
      doorGaslightFired: state.doorGaslightFired,
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    const nb = state.narratorBanner;
    return [
      `L25 X=${hx}t T1Col=${state.trap1Collapsed} T2Pop=${state.trap2Popped} Gas=${state.doorGaslightFired}`,
      `Banner active=${Boolean(nb?.active)} key=${nb?.key || 'none'} left=${nb?.ticksLeft || 0} mood=${nb?.mood || 'calm'}`,
    ];
  },

  drawBackground(ctx, g) {
    if (!state) return;
    drawBackgroundOscilloscope(ctx, g);
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    drawCrtSolidFloor(g, tx(0), tw(FLOOR_1_END_T), 'CH-25 // TRUST ME');
    drawFakeFloorBeat1(g);
    drawCrtSolidFloor(g, tx(FLOOR_MID_START_T), tw(FLOOR_MID_END_T - FLOOR_MID_START_T));
    drawBeat2TapeAndSpikes(g);
    drawBeat3CeilingAndFloorBait(g);
    drawRealPitVoid(g);
    drawCrtSolidFloor(g, tx(FLOOR_END_START_T), tw(FLOOR_END_RIGHT_T - FLOOR_END_START_T), 'SAFE?');
    drawExitDoorAndGaslight(g);
    drawNarratorBanner(g);
  },
};
