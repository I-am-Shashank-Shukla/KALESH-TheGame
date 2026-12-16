import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { profiler } from '../systems/playstyleProfiler.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_FLOOR_END_T = 3.4;
const EXIT_FLOOR_START_T = 26.4;

// 3 equal-width islands (w = 4.6t, gaps = 2.3t = 34% max distance)
const ISLAND_W_T = 4.6;
const ISLAND_H_T = 0.65;
const ISLAND_SPECS = Object.freeze([
  { idx: 0, id: 'I1', x: 5.7, yUp: 0.45 },
  { idx: 1, id: 'I2', x: 12.6, yUp: 0.90 },
  { idx: 2, id: 'I3', x: 19.5, yUp: 0.45 },
]);

const LEFT_ANCHOR_U = 0.23;
const RIGHT_ANCHOR_U = 0.77;
const GAMLA_W = 34;
const GAMLA_H = 36;
const GAMLA_FALL_SPEED = 660;

const CURSOR_RAIL_Y = 78;
const TELEGRAPH_S = 1.15; // >= 1.1s guaranteed telegraph
const ISLAND_IDLE_TRIGGER_S = 1.3;
const CURSOR_RACE_S = 0.24;
const RESTART_HOVER_S = 1.2;

// Stationary in-canvas RESTART button in top-right safe zone (never a DOM element)
const RESTART_BTN_RECT = Object.freeze({ x: 816, y: 12, w: 128, h: 36 });

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 27.9, y: 0, w: 1.35, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const SPAWN_POS = Object.freeze({
  x: tx(1.0),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function getProfiler(ctx) {
  return ctx?.profiler || profiler;
}

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function predictIslandSide(ctx, islandIdx, localSides) {
  const prof = getProfiler(ctx);
  const metrics = prof.getMetrics();
  const live = prof.getLive();
  const mem = prof.mem('padosi_mouse');

  // If bot or profiler injected explicit metrics, honor those deterministically
  const memSides = Array.isArray(mem.recentSides) ? mem.recentSides : [];
  const combinedSides = [...memSides, ...localSides];

  if (metrics.landingOffsetU !== undefined && Math.abs(metrics.landingOffsetU - 0.5) >= 0.04) {
    // Check if live landing data already shifted away from default
    if (localSides.length === 0) {
      return metrics.landingOffsetU >= 0.5 ? 'RIGHT' : 'LEFT';
    }
  }

  // Rule: if last two landings alternated sides, anchor on the most recent side
  if (combinedSides.length >= 2) {
    const last = combinedSides[combinedSides.length - 1];
    const prev = combinedSides[combinedSides.length - 2];
    if (last !== prev) {
      return last;
    }
    return last;
  }
  if (combinedSides.length === 1) {
    return combinedSides[0];
  }

  const u = live.landingOffsetU !== 0.5 ? live.landingOffsetU : metrics.landingOffsetU;
  if (u < 0.48) return 'LEFT';
  if (u > 0.52) return 'RIGHT';

  const holdMs = live.preferredJumpHoldMs > 0 ? live.preferredJumpHoldMs : metrics.preferredJumpHoldMs;
  if (holdMs > 0) {
    return holdMs >= 165 ? 'RIGHT' : 'LEFT';
  }

  return islandIdx % 2 === 0 ? 'LEFT' : 'RIGHT';
}

function anchorXForSide(island, side) {
  const u = side === 'RIGHT' ? RIGHT_ANCHOR_U : LEFT_ANCHOR_U;
  return island.x + island.w * u;
}

function createInitialState(ctx) {
  const prof = getProfiler(ctx);
  const mem = prof.mem('padosi_mouse');
  const priorDots = Array.isArray(mem.dots) ? mem.dots.slice(-9) : [];

  const floorStart = {
    id: 'l28_floor_start',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(SPAWN_FLOOR_END_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const floorEnd = {
    id: 'l28_floor_end',
    x: tx(EXIT_FLOOR_START_T),
    y: FLOOR_Y,
    w: tw(30.0 - EXIT_FLOOR_START_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const islands = ISLAND_SPECS.map((spec) => ({
    id: spec.id,
    idx: spec.idx,
    ...rectTiles({ x: spec.x, y: spec.yUp - ISLAND_H_T, w: ISLAND_W_T, h: ISLAND_H_T }),
    type: 'solid',
    customRender: true,
    sidePredicted: null,
    gamlaDropped: false,
  }));

  const firstSide = predictIslandSide(ctx, 0, []);
  islands[0].sidePredicted = firstSide;

  return {
    tick: 0,
    disposed: false,
    platforms: [floorStart, ...islands, floorEnd],
    floorStart,
    floorEnd,
    islands,
    priorDots,
    localSides: [],
    lastLandedIslandIdx: -1,

    // Cursor state machine: 'TRACKING' | 'IDLE_RACE' | 'IDLE_HOVER' | 'DONE'
    cursorMode: 'TRACKING',
    cursorX: anchorXForSide(islands[0], firstSide),
    cursorY: CURSOR_RAIL_Y,
    targetIslandIdx: 0,
    targetSide: firstSide,
    telegraphTimer: 0,

    // Twist 2: idle > 1.3s on any island -> chase in-canvas RESTART button
    islandIdleTimer: 0,
    raceTimer: 0,
    raceStartX: 0,
    raceStartY: CURSOR_RAIL_Y,
    hoverTimer: 0,

    // Active flowerpots (gamlas)
    gamlas: [],
    bannerOverrideEn: null,
    bannerOverrideHi: null,
  };
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = { ...EXIT_DOOR };
}

function recordIslandLanding(ctx, islandIdx, offsetU) {
  const side = offsetU >= 0.5 ? 'RIGHT' : 'LEFT';
  state.localSides.push(side);

  const prof = getProfiler(ctx);
  const mem = prof.mem('padosi_mouse');
  const nextDots = Array.isArray(mem.dots) ? [...mem.dots] : [];
  nextDots.push({ i: islandIdx, u: Number(offsetU.toFixed(2)) });
  mem.dots = nextDots.slice(-9);

  const nextSides = Array.isArray(mem.recentSides) ? [...mem.recentSides] : [];
  nextSides.push(side);
  mem.recentSides = nextSides.slice(-6);

  state.priorDots = mem.dots;
}

function spawnGamlaOnIsland(ctx, islandIdx, side) {
  const island = state.islands[islandIdx];
  if (!island || island.gamlaDropped) return;
  island.gamlaDropped = true;
  const cx = anchorXForSide(island, side);
  state.gamlas.push({
    islandIdx,
    side,
    x: cx - GAMLA_W * 0.5,
    y: CURSOR_RAIL_Y + 10,
    w: GAMLA_W,
    h: GAMLA_H,
    targetY: island.y - GAMLA_H,
    landed: false,
  });
  ctx.audio?.play?.('mouse_click');
}

function advanceCursorTarget(ctx, nextIdx) {
  if (nextIdx >= state.islands.length) {
    state.cursorMode = 'DONE';
    return;
  }
  const island = state.islands[nextIdx];
  const side = island.sidePredicted || predictIslandSide(ctx, nextIdx, state.localSides);
  island.sidePredicted = side;
  state.targetIslandIdx = nextIdx;
  state.targetSide = side;
  state.telegraphTimer = 0;
}

function drawMouseCursor(g, x, y, clicking = false, alertFlag = false) {
  g.save();
  g.translate(x, y);
  if (clicking) g.scale(0.88, 0.88);

  // Drop shadow
  g.fillStyle = CH3_PALETTE.INK;
  g.beginPath();
  g.moveTo(3, 3);
  g.lineTo(3, 25);
  g.lineTo(9, 20);
  g.lineTo(13, 28);
  g.lineTo(17, 26);
  g.lineTo(13, 18);
  g.lineTo(20, 18);
  g.closePath();
  g.fill();

  // Crisp Paper-Ink white cursor arrow
  g.fillStyle = CH3_PALETTE.CARD;
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 22);
  g.lineTo(6, 17);
  g.lineTo(10, 25);
  g.lineTo(14, 23);
  g.lineTo(10, 15);
  g.lineTo(17, 15);
  g.closePath();
  g.fill();
  g.stroke();

  if (alertFlag) {
    g.fillStyle = CH3_PALETTE.RED;
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.fillRect(16, -12, 18, 18);
    g.strokeRect(16, -12, 18, 18);
    g.fillStyle = CH3_PALETTE.CARD;
    g.font = '900 12px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('!', 25, -3);
  }
  g.restore();
}

function drawGamla(g, pot) {
  g.save();
  const x = pot.x;
  const y = pot.y;
  const w = pot.w;
  const h = pot.h;

  // Spiky cactus/thorns on top of pot
  g.fillStyle = CH3_PALETTE.RED;
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const sx = x + 4 + i * ((w - 8) / 3);
    const sw = (w - 8) / 3;
    g.beginPath();
    g.moveTo(sx, y + 14);
    g.lineTo(sx + sw * 0.5, y);
    g.lineTo(sx + sw, y + 14);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Clay terracotta flowerpot (gamla)
  g.fillStyle = CH3_PALETTE.INK;
  g.beginPath();
  g.moveTo(x + 6, y + 16);
  g.lineTo(x + w, y + 16);
  g.lineTo(x + w - 4, y + h + 3);
  g.lineTo(x + 10, y + h + 3);
  g.closePath();
  g.fill();

  g.fillStyle = '#D97706';
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(x + 3, y + 14);
  g.lineTo(x + w - 3, y + 14);
  g.lineTo(x + w - 7, y + h);
  g.lineTo(x + 7, y + h);
  g.closePath();
  g.fill();
  g.stroke();

  // Rim
  g.fillStyle = '#F59E0B';
  g.fillRect(x + 1, y + 11, w - 2, 6);
  g.strokeRect(x + 1, y + 11, w - 2, 6);
  g.restore();
}

function drawRestartButton(g) {
  const b = RESTART_BTN_RECT;
  const hovered = state.cursorMode === 'IDLE_HOVER' || state.cursorMode === 'IDLE_RACE';
  const pulse = hovered && state.tick % 10 < 5;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(b.x + 4, b.y + 4, b.w, b.h);

  g.fillStyle = pulse ? CH3_PALETTE.RED : CH3_PALETTE.AMBER;
  g.fillRect(b.x, b.y, b.w, b.h);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(b.x, b.y, b.w, b.h);

  g.fillStyle = pulse ? CH3_PALETTE.CARD : CH3_PALETTE.INK;
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('↺ RESTART', b.x + b.w * 0.5, b.y + b.h * 0.5 + 0.5);
  g.restore();
}

export default {
  id: 27,
  slot: 27,
  slug: 'padosi_mouse',
  code: 'LVL 28',
  name: 'ROGUE CURSOR',
  title: 'LVL 28 — ROGUE CURSOR',
  clearTitle: 'LVL 28 CLEARED — CURSOR OUTPLAYED!',
  chapter: 3,
  hideThemeOsd: true,
  narratorIntro: 'Relax, I already know your next move.',
  narratorShame: 'Uncle predicted every single landing before your shoes left the ledge.',
  narratorZeroDeath: 'Juked the cursor cleanly with zero deaths!',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'Watch the cursor. Land on the opposite side of the island and keep moving.',
  },

  spawn: SPAWN_POS,
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    "I knew you'd land right there.",
    'Too slow! I pressed Restart for you.',
    'Uncle controls the mouse now.',
  ],

  init(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  onRespawn(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;

    const hero = ctx.hero;
    const heroCenterX = hero.x + hero.w * 0.5;
    const activeInput = Boolean(
      ctx.input?.left ||
      ctx.input?.right ||
      ctx.input?.jumpHeld ||
      ctx.input?.jumpJustPressed ||
      Math.abs(hero.vx) > 8
    );

    // Check which island hero is currently standing on
    const standingIslandIdx = state.islands.findIndex((isl) => hero.standingPlatform === isl);
    if (standingIslandIdx >= 0 && standingIslandIdx !== state.lastLandedIslandIdx) {
      state.lastLandedIslandIdx = standingIslandIdx;
      const isl = state.islands[standingIslandIdx];
      const offsetU = Math.max(0, Math.min(1, (heroCenterX - isl.x) / isl.w));
      recordIslandLanding(ctx, standingIslandIdx, offsetU);

      // If current island already dropped its gamla or hero jumped ahead, queue next island
      if (standingIslandIdx === state.targetIslandIdx && isl.gamlaDropped) {
        advanceCursorTarget(ctx, standingIslandIdx + 1);
      } else if (standingIslandIdx > state.targetIslandIdx) {
        advanceCursorTarget(ctx, standingIslandIdx + 1);
      }
    }

    // Track idle time on any island for Twist 2 (uncle_restart)
    if (standingIslandIdx >= 0 && !activeInput) {
      state.islandIdleTimer += dt;
    } else {
      state.islandIdleTimer = 0;
      if (state.cursorMode === 'IDLE_RACE' || state.cursorMode === 'IDLE_HOVER') {
        // Flinch back cleanly on any movement!
        state.cursorMode = state.targetIslandIdx < state.islands.length ? 'TRACKING' : 'DONE';
        state.raceTimer = 0;
        state.hoverTimer = 0;
        state.bannerOverrideEn = null;
        state.bannerOverrideHi = null;
      }
    }

    // Enter IDLE_RACE when idle > 1.3s on any island
    if (
      state.cursorMode !== 'IDLE_RACE' &&
      state.cursorMode !== 'IDLE_HOVER' &&
      state.islandIdleTimer > ISLAND_IDLE_TRIGGER_S
    ) {
      state.cursorMode = 'IDLE_RACE';
      state.raceTimer = 0;
      state.hoverTimer = 0;
      state.raceStartX = state.cursorX;
      state.raceStartY = state.cursorY;
      state.bannerOverrideEn = 'HOLDING STILL? LET ME HELP!';
      state.bannerOverrideHi = 'SOCH MAT, RESTART DABATA HOON!';
    }

    // Update Cursor State Machine
    const btnCenterX = RESTART_BTN_RECT.x + RESTART_BTN_RECT.w * 0.5;
    const btnCenterY = RESTART_BTN_RECT.y + RESTART_BTN_RECT.h * 0.5;

    if (state.cursorMode === 'IDLE_RACE') {
      state.raceTimer += dt;
      const u = Math.min(1, state.raceTimer / CURSOR_RACE_S);
      state.cursorX = state.raceStartX + (btnCenterX - state.raceStartX) * u;
      state.cursorY = state.raceStartY + (btnCenterY - state.raceStartY) * u;
      if (u >= 1) {
        state.cursorMode = 'IDLE_HOVER';
        state.hoverTimer = 0;
      }
    } else if (state.cursorMode === 'IDLE_HOVER') {
      state.cursorX = btnCenterX;
      state.cursorY = btnCenterY;
      state.hoverTimer += dt;
      if (state.hoverTimer >= RESTART_HOVER_S) {
        ctx.triggerDeath(
          i18n.pick('Too slow! I pressed Restart for you.', 'Soch mat, kud! Restart main daba deta hoon.'),
          'mouse_click',
          { reason: 'uncle_restart' }
        );
        return;
      }
    } else if (state.cursorMode === 'TRACKING' && state.targetIslandIdx < state.islands.length) {
      const targetIsland = state.islands[state.targetIslandIdx];
      const desiredX = anchorXForSide(targetIsland, state.targetSide);
      const step = 420 * dt;
      const dx = desiredX - state.cursorX;
      state.cursorX = Math.abs(dx) <= step ? desiredX : state.cursorX + Math.sign(dx) * step;
      state.cursorY += (CURSOR_RAIL_Y - state.cursorY) * Math.min(1, 14 * dt);

      state.telegraphTimer += dt;
      if (state.telegraphTimer >= TELEGRAPH_S && !targetIsland.gamlaDropped) {
        spawnGamlaOnIsland(ctx, state.targetIslandIdx, state.targetSide);
        if (standingIslandIdx >= state.targetIslandIdx) {
          advanceCursorTarget(ctx, state.targetIslandIdx + 1);
        }
      }
    }

    // Advance dropped gamlas & evaluate collision
    for (const pot of state.gamlas) {
      if (!pot.landed) {
        pot.y = Math.min(pot.targetY, pot.y + GAMLA_FALL_SPEED * dt);
        if (pot.y >= pot.targetY) {
          pot.y = pot.targetY;
          pot.landed = true;
        }
      }
      const box = {
        x: pot.x + 4,
        y: pot.y + 4,
        w: pot.w - 8,
        h: pot.h - 4,
      };
      if (rectsOverlap(hero, box)) {
        ctx.triggerDeath(
          i18n.pick("I knew you'd land right there.", 'Tu yahin girta hai, pata hai mujhe.'),
          'bonk',
          { reason: 'gamla' }
        );
        return;
      }
    }

    // Spiked pit check
    if (
      heroCenterX > tx(SPAWN_FLOOR_END_T) &&
      heroCenterX < tx(EXIT_FLOOR_START_T) &&
      hero.y + hero.h > FLOOR_Y + 36
    ) {
      ctx.triggerDeath(
        i18n.pick('Missed the island completely.', 'Island pe utarna tha, gaddhe mein nahi.'),
        'faaah',
        { reason: 'pit' }
      );
    }
  },

  onExit(ctx) {
    ctx.audio?.play?.('marks_ding');
    return true;
  },

  dispose(ctx) {
    getThemeDir(ctx).reset();
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    return {
      cursorMode: state.cursorMode,
      targetIslandIdx: state.targetIslandIdx,
      targetSide: state.targetSide,
      telegraphTimer: Number(state.telegraphTimer.toFixed(2)),
      islandIdleTimer: Number(state.islandIdleTimer.toFixed(2)),
      hoverTimer: Number(state.hoverTimer.toFixed(2)),
      gamlas: state.gamlas.map((g) => ({
        islandIdx: g.islandIdx,
        side: g.side,
        landed: g.landed,
      })),
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `L28 X=${hx}t Mode=${state.cursorMode} Target=I${state.targetIslandIdx + 1}:${state.targetSide} Idle=${state.islandIdleTimer.toFixed(2)}s`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    // Spiked pit between Spawn and Exit
    drawCh3SpikedPit(
      g,
      tx(SPAWN_FLOOR_END_T),
      tw(EXIT_FLOOR_START_T - SPAWN_FLOOR_END_T),
      FLOOR_Y + 46
    );

    drawCh3Floor(g, state.floorStart.x, state.floorStart.w, 'START');
    drawCh3Floor(g, state.floorEnd.x, state.floorEnd.w, 'SAFE');

    // Top rail bar for cursor patrol
    g.save();
    g.strokeStyle = 'rgba(17, 17, 17, 0.28)';
    g.lineWidth = 2;
    g.setLineDash([6, 6]);
    g.beginPath();
    g.moveTo(tx(4.8), CURSOR_RAIL_Y);
    g.lineTo(tx(25.2), CURSOR_RAIL_Y);
    g.stroke();
    g.restore();

    // 3 equal-width islands + prior landing dots + pulsing target ring
    for (const isl of state.islands) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(isl.x + 4, isl.y + 4, isl.w, isl.h);
      g.fillStyle = CH3_PALETTE.PLATFORM;
      g.fillRect(isl.x, isl.y, isl.w, isl.h);
      g.fillStyle = CH3_PALETTE.CRUST;
      g.fillRect(isl.x, isl.y, isl.w, 6);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(isl.x, isl.y, isl.w, isl.h);

      g.fillStyle = CH3_PALETTE.MUTED;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(isl.id, isl.x + isl.w * 0.5, isl.y + isl.h * 0.62);
      g.restore();
    }

    // Faint ink dots for prior landings
    g.save();
    g.fillStyle = 'rgba(17, 17, 17, 0.42)';
    for (const dot of state.priorDots) {
      const isl = state.islands[dot.i];
      if (!isl) continue;
      const dx = isl.x + isl.w * Math.max(0.08, Math.min(0.92, dot.u));
      g.beginPath();
      g.arc(dx, isl.y - 4, 3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // Active pulsing telegraph ring & drop guide on target island
    if (state.cursorMode === 'TRACKING' && state.targetIslandIdx < state.islands.length) {
      const isl = state.islands[state.targetIslandIdx];
      if (!isl.gamlaDropped) {
        const ax = anchorXForSide(isl, state.targetSide);
        const ratio = Math.min(1, state.telegraphTimer / TELEGRAPH_S);
        const ringR = 10 + (1 - ratio) * 14;
        g.save();
        g.strokeStyle = CH3_PALETTE.RED;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(ax, CURSOR_RAIL_Y + 4, ringR, 0, Math.PI * 2);
        g.stroke();

        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(ax, CURSOR_RAIL_Y + 14);
        g.lineTo(ax, isl.y - 4);
        g.stroke();
        g.setLineDash([]);

        g.fillStyle = state.tick % 8 < 4 ? 'rgba(240, 68, 56, 0.25)' : 'rgba(255, 214, 10, 0.35)';
        g.fillRect(ax - GAMLA_W * 0.5, isl.y - 6, GAMLA_W, 6);
        g.restore();
      }
    }

    // Dropped spiky gamlas
    for (const pot of state.gamlas) {
      drawGamla(g, pot);
    }

    // Top 55% Banner + stationary in-canvas RESTART button + Cursor
    drawOvermindBanner(g, {
      w: 428,
      text: state.bannerOverrideEn,
      textHi: state.bannerOverrideHi,
    });

    // Prediction status pill (middle-top)
    g.save();
    const px = 456;
    const py = 12;
    const pw = 342;
    const ph = 36;
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(px + 3, py + 3, pw, ph);
    g.fillStyle = '#FFF9DB';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(px, py, pw, ph);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const targetTxt =
      state.targetIslandIdx < state.islands.length
        ? i18n.pick(
            `CURSOR TARGET: ${state.islands[state.targetIslandIdx].id} (${state.targetSide})`,
            `NISHANA: ${state.islands[state.targetIslandIdx].id} (${state.targetSide})`
          )
        : i18n.pick('CURSOR: OUT OF ISLANDS!', 'CURSOR: BHAAG NIKLA!');
    g.fillText(targetTxt, px + pw * 0.5, py + ph * 0.5 + 0.5);
    g.restore();

    drawRestartButton(g);

    const flashExclaim = state.cursorMode === 'IDLE_HOVER' && state.tick % 10 < 5;
    drawMouseCursor(
      g,
      state.cursorX,
      state.cursorY,
      state.cursorMode === 'IDLE_HOVER' && state.hoverTimer > RESTART_HOVER_S - 0.15,
      flashExclaim
    );
  },
};
