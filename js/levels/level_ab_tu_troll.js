import { FIXED_DT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { profiler } from '../systems/playstyleProfiler.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// ─── Arena & Role-Reversal Constants (30 x 16.875 Tile Grid) ────────────────
const CLONE_W = 28;
const CLONE_H = 34;

const BOOTH_PAD = Object.freeze({ x: 0.0, w: 2.35 });
const BOOTH_WALL_L = Object.freeze({ x: 0.55, y: 0, w: 0.25, h: 2.6 });
const BOOTH_WALL_R = Object.freeze({ x: 1.98, y: 0, w: 0.25, h: 2.6 });

const CLONE_FLOORS = Object.freeze([
  { id: 'CF0', startT: 3.1, endT: 10.2 },
  { id: 'CF1', startT: 12.2, endT: 18.6 },
  { id: 'CF2', startT: 20.6, endT: 30.0 },
]);
const CLONE_PITS = Object.freeze([
  { id: 'CP1', startT: 10.2, endT: 12.2 }, // 2.0t pit (<= 78% max distance)
  { id: 'CP2', startT: 18.6, endT: 20.6 },
]);

const CLONE_START_X = tx(3.6);
const CLONE_EXIT_X = tx(27.6);
const CLONE_EXIT_SPEC = Object.freeze({ x: 27.6, y: 0, w: 1.35, h: 2.0 });

const CURSOR_MIN_X = tx(3.6);
const CURSOR_MAX_X = tx(27.3);
const CURSOR_START_X = tx(16.2);
const CURSOR_Y = 104;
const CURSOR_SPEED = 420;

const COOKER_W = 34;
const COOKER_H = 32;
const COOKER_FALL_S = 0.7;
const COOKER_TARGET_Y = FLOOR_Y - COOKER_H;
const COOKER_FALL_SPEED = (COOKER_TARGET_Y - (CURSOR_Y + 12)) / COOKER_FALL_S;
const MAX_COOKERS = 3;
const COOKER_COOLDOWN_S = 1.5;

const CLONE_JUMP_VY = -440;
const CLONE_GRAVITY = 2100; // ~0.419s flight -> guarantees <= 0.5s/s airtime
const CLONE_MIN_GROUND_COOLDOWN_S = 0.52;

const ONBOARD_BADGE_S = 1.8;

const SPAWN_POS = Object.freeze({
  x: tx(0.95),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function getProfiler(ctx) {
  return ctx?.profiler || profiler;
}

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function createStaticPlatforms() {
  const boothFloor = {
    id: 'l30_booth_floor',
    x: tx(BOOTH_PAD.x),
    y: FLOOR_Y,
    w: tw(BOOTH_PAD.w),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const wallL = {
    id: 'l30_booth_wall_l',
    ...rectTiles(BOOTH_WALL_L),
    type: 'solid',
    customRender: true,
  };
  const wallR = {
    id: 'l30_booth_wall_r',
    ...rectTiles(BOOTH_WALL_R),
    type: 'solid',
    customRender: true,
  };
  const arenaFloors = CLONE_FLOORS.map((seg) => ({
    id: `l30_${seg.id}`,
    x: tx(seg.startT),
    y: FLOOR_Y,
    w: tw(seg.endT - seg.startT),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  }));
  return [boothFloor, wallL, wallR, ...arenaFloors];
}

function computeCloneTargetSpeed(traceXSamples, pathTick) {
  if (!Array.isArray(traceXSamples) || traceXSamples.length < 2) {
    // Deterministic AAM_AADMI default script on Attempt 1
    return 172 + Math.sin(pathTick * 0.06) * 18;
  }
  const idx = Math.min(traceXSamples.length - 1, Math.floor(pathTick / 6));
  const nextIdx = Math.min(traceXSamples.length - 1, idx + 3);
  const delta = traceXSamples[nextIdx] - traceXSamples[idx];
  const base = 152 + Math.max(-0.08, Math.min(0.18, delta)) * 340;
  return Math.max(138, Math.min(220, base));
}

function hasFloorUnder(centerX) {
  for (const seg of CLONE_FLOORS) {
    if (centerX >= tx(seg.startT) - 6 && centerX <= tx(seg.endT) + 6) {
      return true;
    }
  }
  return false;
}

function stepCloneState(clone, dt, traceXSamples, memorizedDropX, isPrediction = false) {
  clone.pathTick += 1;
  if (clone.grounded) {
    clone.groundCooldown = Math.max(0, clone.groundCooldown - dt);
  }

  const targetVx = computeCloneTargetSpeed(traceXSamples, clone.pathTick);
  clone.vx = targetVx;

  const cloneCenterX = clone.x + CLONE_W * 0.5;
  if (clone.grounded && clone.groundCooldown <= 0) {
    let shouldJump = false;
    let jumpForMemory = false;

    for (const pit of CLONE_PITS) {
      const pitLeft = tx(pit.startT);
      if (clone.x + CLONE_W >= pitLeft - 14 && clone.x <= pitLeft + 10) {
        shouldJump = true;
        break;
      }
    }

    if (
      !shouldJump &&
      memorizedDropX !== null &&
      !clone.dodgedDrop &&
      cloneCenterX >= memorizedDropX - 46 &&
      cloneCenterX <= memorizedDropX - 10
    ) {
      shouldJump = true;
      jumpForMemory = true;
    }

    if (shouldJump) {
      clone.vy = CLONE_JUMP_VY;
      clone.grounded = false;
      clone.groundCooldown = CLONE_MIN_GROUND_COOLDOWN_S;
      if (jumpForMemory) {
        clone.dodgedDrop = true;
        if (!isPrediction && state) {
          state.cloneDodged = true;
          state.bannerOverrideEn = 'REMEMBER? CLONE JUMPED YOUR LAST SPOT!';
          state.bannerOverrideHi = 'YAAD HAI? CLONE WAHI PURANA TRAP KUD GAYA!';
          state.dodgeToastFrames = 90;
        }
      }
    }
  }

  clone.x += clone.vx * dt;
  clone.vy = Math.min(760, clone.vy + CLONE_GRAVITY * dt);
  clone.y += clone.vy * dt;

  const nextCenterX = clone.x + CLONE_W * 0.5;
  const floorTop = FLOOR_Y - CLONE_H;
  if (clone.y >= floorTop && clone.vy >= 0 && hasFloorUnder(nextCenterX)) {
    clone.y = floorTop;
    clone.vy = 0;
    clone.grounded = true;
  }
}

function predictCloneAfterCookerFall(clone, traceXSamples, memorizedDropX) {
  const sim = { ...clone };
  const steps = Math.round(COOKER_FALL_S / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    stepCloneState(sim, FIXED_DT, traceXSamples, memorizedDropX, true);
  }
  return sim.x + CLONE_W * 0.5;
}

function createInitialState(ctx) {
  const prof = getProfiler(ctx);
  const trace = prof.getLastAttemptTrace();
  const traceXSamples = Array.isArray(trace?.x) && trace.x.length >= 2 ? trace.x : null;
  const mem = prof.mem('ab_tu_troll');
  const priorDrop =
    typeof mem.lastDropX === 'number' && Number.isFinite(mem.lastDropX)
      ? Math.max(CURSOR_MIN_X, Math.min(CURSOR_MAX_X, mem.lastDropX))
      : null;

  return {
    tick: 0,
    elapsed: 0,
    disposed: false,
    platforms: createStaticPlatforms(),
    traceXSamples,
    usingDefaultScript: !traceXSamples,
    clone: {
      x: CLONE_START_X,
      y: FLOOR_Y - CLONE_H,
      vx: 170,
      vy: 0,
      grounded: true,
      groundCooldown: 0.4,
      pathTick: 0,
      dodgedDrop: false,
    },
    futureCloneCenterX: CLONE_START_X + CLONE_W * 0.5 + 120,
    cursorX: CURSOR_START_X,
    cookersLeft: MAX_COOKERS,
    dropCooldown: 0,
    cookers: [],
    memorizedDropX: priorDrop,
    lastDropX: priorDrop,
    cloneDodged: false,
    dodgeToastFrames: 0,
    squashed: false,
    bannerOverrideEn: null,
    bannerOverrideHi: null,
  };
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = {
    ...rectTiles(CLONE_EXIT_SPEC),
    fake: false,
    hidden: false,
    disabled: true,
  };
}

function drawBoothStation(g) {
  const bx = tx(BOOTH_WALL_L.x);
  const bw = tx(BOOTH_WALL_R.x + BOOTH_WALL_R.w) - bx;
  const bh = tw(BOOTH_WALL_L.h);
  const by = FLOOR_Y - bh;

  g.save();
  // Control booth background frame
  g.fillStyle = 'rgba(255, 253, 248, 0.72)';
  g.fillRect(bx, by, bw, bh);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(bx, by, bw, bh);

  // Top sign: DEV DESK
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(bx - 4, by - 18, bw + 8, 18);
  g.fillStyle = CH3_PALETTE.AMBER;
  g.font = '800 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(i18n.pick('ARCHITECT', 'TROLL DESK'), bx + bw * 0.5, by - 9);
  g.restore();
}

function drawCloneCharacter(g, clone) {
  const { x, y } = clone;
  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 3, y + 3, CLONE_W, CLONE_H);

  g.fillStyle = CH3_PALETTE.EMERALD;
  g.fillRect(x, y, CLONE_W, CLONE_H);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, y, CLONE_W, CLONE_H);

  // Clone visor / smirk
  g.fillStyle = CH3_PALETTE.CARD;
  g.fillRect(x + 6, y + 8, 6, 7);
  g.fillRect(x + 16, y + 8, 6, 7);
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 9, y + 10, 3, 4);
  g.fillRect(x + 19, y + 10, 3, 4);
  g.fillRect(x + 9, y + 22, 10, 3);

  // Label tag above clone
  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(
    state.usingDefaultScript ? 'CLONE (AI)' : 'YOU (REPLAY)',
    x + CLONE_W * 0.5,
    y - 8
  );
  g.restore();
}

function drawFutureCloneMarker(g, predCenterX) {
  const fx = predCenterX - CLONE_W * 0.5;
  const fy = FLOOR_Y - CLONE_H;
  g.save();
  g.strokeStyle = CH3_PALETTE.BLUE;
  g.fillStyle = 'rgba(56, 189, 248, 0.20)';
  g.lineWidth = 2;
  g.setLineDash([4, 3]);
  g.fillRect(fx, fy, CLONE_W, CLONE_H);
  g.strokeRect(fx, fy, CLONE_W, CLONE_H);
  g.setLineDash([]);

  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(predCenterX - 48, fy - 24, 96, 16);
  g.fillStyle = CH3_PALETTE.BLUE;
  g.font = '800 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('FUTURE CLONE 0.7s', predCenterX, fy - 16);
  g.restore();
}

function drawRememberMarker(g, memX) {
  if (memX === null) return;
  g.save();
  g.fillStyle = 'rgba(240, 68, 56, 0.25)';
  g.fillRect(memX - 20, FLOOR_Y - 8, 40, 8);
  g.strokeStyle = CH3_PALETTE.RED;
  g.lineWidth = 2;
  g.strokeRect(memX - 20, FLOOR_Y - 8, 40, 8);

  g.fillStyle = CH3_PALETTE.RED;
  g.fillRect(memX - 36, FLOOR_Y + 12, 72, 16);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 1.5;
  g.strokeRect(memX - 36, FLOOR_Y + 12, 72, 16);
  g.fillStyle = CH3_PALETTE.CARD;
  g.font = '800 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(i18n.pick('REMEMBER?', 'YAAD HAI?'), memX, FLOOR_Y + 20);
  g.restore();
}

function drawPressureCooker(g, x, y, w, h, hasAlert = false) {
  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 3, y + 3, w, h);

  // Steel pot body
  g.fillStyle = '#D1D5DB';
  g.fillRect(x, y + 8, w, h - 8);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, y + 8, w, h - 8);

  // Lid + whistle valve
  g.fillStyle = '#9CA3AF';
  g.fillRect(x - 2, y + 5, w + 4, 5);
  g.strokeRect(x - 2, y + 5, w + 4, 5);

  g.fillStyle = hasAlert ? CH3_PALETTE.RED : CH3_PALETTE.AMBER;
  g.fillRect(x + w * 0.5 - 4, y - 2, 8, 7);
  g.strokeRect(x + w * 0.5 - 4, y - 2, 8, 7);

  // Side handle
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x - 9, y + 10, 9, 5);
  g.fillRect(x + w, y + 10, 9, 5);
  g.restore();
}

function drawHudPills(g) {
  // Cooker Ammo & Cooldown HUD pill (top-right safe zone)
  const w = 310;
  const h = 44;
  const x = LOGICAL_WIDTH - w - 14;
  const y = 10;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 4, y + 4, w, h);
  g.fillStyle = CH3_PALETTE.CARD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(
    i18n.pick(`COOKERS: ${state.cookersLeft}/${MAX_COOKERS}`, `COOKER: ${state.cookersLeft}/${MAX_COOKERS}`),
    x + 12,
    y + 15
  );

  // 3 little cooker pips
  for (let i = 0; i < MAX_COOKERS; i++) {
    const px = x + 132 + i * 24;
    const py = y + 8;
    g.fillStyle = i < state.cookersLeft ? CH3_PALETTE.AMBER : '#E2DDD1';
    g.fillRect(px, py, 16, 14);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 1.5;
    g.strokeRect(px, py, 16, 14);
  }

  const ready = state.dropCooldown <= 0 && state.cookersLeft > 0;
  g.fillStyle = ready ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.fillText(
    state.cookersLeft <= 0
      ? i18n.pick('EMPTY! CLONE ESCAPING...', 'KHATAM! CLONE BHAAG RAHA HAI...')
      : ready
        ? i18n.pick('JUMP = DROP COOKER (0.7s FALL)', 'JUMP = COOKER GIRA (0.7s)')
        : i18n.pick(`RELOADING... ${state.dropCooldown.toFixed(1)}s`, `RUK... ${state.dropCooldown.toFixed(1)}s`),
    x + 12,
    y + 33
  );
  g.restore();

  // Frame-1 1.8s pulsing onboarding arrow/badge in top 55%
  if (state.elapsed <= ONBOARD_BADGE_S) {
    const bw = 468;
    const bh = 34;
    const bx = (LOGICAL_WIDTH - bw) * 0.5;
    const by = 62;
    const flash = state.tick % 12 < 6;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(bx + 4, by + 4, bw, bh);
    g.fillStyle = flash ? CH3_PALETTE.AMBER : CH3_PALETTE.CARD;
    g.fillRect(bx, by, bw, bh);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(bx, by, bw, bh);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '900 11.5px "Space Grotesk", "JetBrains Mono", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      i18n.pick(
        'YOU ARE THE TRAP! ◀ ▶ AIM · JUMP = DROP',
        'AB TU TROLL HAI! ◀ ▶ AIM · JUMP = GIRA'
      ),
      bx + bw * 0.5,
      by + bh * 0.5 + 0.5
    );
    g.restore();
  }
}

export default {
  id: 29,
  slot: 29,
  slug: 'ab_tu_troll',
  code: 'LVL 30',
  name: 'PLAY THE TROLL',
  title: 'LVL 30 — PLAY THE TROLL',
  clearTitle: 'LVL 30 CLEARED — ARCHITECT CERTIFIED!',
  chapter: 3,
  hideThemeOsd: true,
  narratorIntro: 'Relax, I already know your next move.',
  narratorShame: 'Turns out dropping traps on a smart clone is harder than it looks.',
  narratorZeroDeath: 'First-try squash! You think like the Architect.',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'Move the ceiling cursor with Left/Right ahead of the FUTURE CLONE marker, then press Jump to drop the cooker (0.7s fall).',
  },

  spawn: SPAWN_POS,
  exit: { ...rectTiles(CLONE_EXIT_SPEC), fake: false, hidden: false, disabled: true },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'The clone outplayed the Architect.',
    'Missed all 3 cookers?! Hand over your dev badge.',
    'Same spot again? Your clone has eyes!',
  ],

  init(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    ctx.input?.setJumpLocked?.(true);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  onRespawn(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    ctx.input?.setJumpLocked?.(true);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  update(ctx, dt) {
    if (!state || state.disposed || state.squashed) return;
    state.tick += 1;
    state.elapsed += dt;
    if (state.dropCooldown > 0) {
      state.dropCooldown = Math.max(0, state.dropCooldown - dt);
    }
    if (state.dodgeToastFrames > 0) {
      state.dodgeToastFrames -= 1;
    }

    // Read remapped controls cleanly without mutating ctx.input.left/right
    const moveDir = (ctx.input?.right ? 1 : 0) - (ctx.input?.left ? 1 : 0);
    if (moveDir !== 0) {
      state.cursorX = Math.max(
        CURSOR_MIN_X,
        Math.min(CURSOR_MAX_X, state.cursorX + moveDir * CURSOR_SPEED * dt)
      );
    }

    // Jump button drops a Pressure Cooker onto the clone arena
    if (ctx.input?.lockedJumpJustPressed && state.cookersLeft > 0 && state.dropCooldown <= 0) {
      state.cookersLeft -= 1;
      state.dropCooldown = COOKER_COOLDOWN_S;
      const dropX = state.cursorX;
      state.lastDropX = dropX;
      state.cookers.push({
        x: dropX - COOKER_W * 0.5,
        y: CURSOR_Y + 12,
        w: COOKER_W,
        h: COOKER_H,
        centerX: dropX,
        landed: false,
      });
      ctx.audio?.play?.('cooker_whistle');
    }

    // Step AI Clone along arena & compute exact 0.7s forward prediction marker
    stepCloneState(state.clone, dt, state.traceXSamples, state.memorizedDropX, false);
    state.futureCloneCenterX = predictCloneAfterCookerFall(
      state.clone,
      state.traceXSamples,
      state.memorizedDropX
    );

    // Advance dropped cookers and check grounded squash!
    const cloneBox = {
      x: state.clone.x,
      y: state.clone.y,
      w: CLONE_W,
      h: CLONE_H,
    };
    const cloneCenterX = state.clone.x + CLONE_W * 0.5;

    for (const c of state.cookers) {
      if (c.landed) continue;
      c.y = Math.min(COOKER_TARGET_Y, c.y + COOKER_FALL_SPEED * dt);

      if (
        state.clone.grounded &&
        rectsOverlap(c, cloneBox) &&
        Math.abs(c.centerX - cloneCenterX) <= 30
      ) {
        state.squashed = true;
        ctx.audio?.play?.('dhol_roll_hit');
        ctx.renderer?.triggerShake?.(9, 0.24);
        ctx.input?.setJumpLocked?.(false);
        ctx.triggerWin();
        return;
      }

      if (c.y >= COOKER_TARGET_Y) {
        c.y = COOKER_TARGET_Y;
        c.landed = true;
        ctx.audio?.play?.('bonk');
        state.memorizedDropX = c.centerX;
        const mem = getProfiler(ctx).mem('ab_tu_troll');
        mem.lastDropX = Math.round(c.centerX);
      }
    }

    // If Clone walks into Exit Door -> player failed troll duty!
    if (cloneCenterX >= CLONE_EXIT_X) {
      ctx.input?.setJumpLocked?.(false);
      if (state.cloneDodged) {
        ctx.triggerDeath(
          i18n.pick(
            'Dropped in the same spot? Your clone remembered and hopped it!',
            'Same jagah phir? Tera clone yaad rakhta hai!'
          ),
          'faaah',
          { reason: 'clone_dodged' }
        );
      } else {
        ctx.triggerDeath(
          i18n.pick(
            'You sat at the desk while the clone walked right out!',
            'Tu desk pe baitha reh gaya, clone nikal gaya!'
          ),
          'faaah',
          { reason: 'clone_escaped' }
        );
      }
    }
  },

  dispose(ctx) {
    ctx.input?.setJumpLocked?.(false);
    getThemeDir(ctx).reset();
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    return {
      elapsed: Number(state.elapsed.toFixed(2)),
      cursorX: Math.round(state.cursorX),
      cookersLeft: state.cookersLeft,
      dropCooldown: Number(state.dropCooldown.toFixed(2)),
      cloneX: Math.round(state.clone.x),
      cloneGrounded: state.clone.grounded,
      futureCloneCenterX: Math.round(state.futureCloneCenterX),
      memorizedDropX: state.memorizedDropX !== null ? Math.round(state.memorizedDropX) : null,
      cloneDodged: state.cloneDodged,
      squashed: state.squashed,
    };
  },

  getDebugInfo() {
    if (!state) return [];
    return [
      `L30 Cursor=${Math.round(state.cursorX)} Clone=${Math.round(state.clone.x)} Future=${Math.round(state.futureCloneCenterX)} Cookers=${state.cookersLeft}`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    // Clone pits & floor segments
    for (const pit of CLONE_PITS) {
      drawCh3SpikedPit(g, tx(pit.startT), tw(pit.endT - pit.startT), FLOOR_Y + 46);
    }
    drawCh3Floor(g, tx(BOOTH_PAD.x), tw(BOOTH_PAD.w), 'DESK');
    for (const seg of CLONE_FLOORS) {
      drawCh3Floor(g, tx(seg.startT), tw(seg.endT - seg.startT));
    }

    drawBoothStation(g);
    drawRememberMarker(g, state.memorizedDropX);
    drawFutureCloneMarker(g, state.futureCloneCenterX);
    drawCloneCharacter(g, state.clone);

    // Ceiling aim rail & cooker cursor
    g.save();
    g.strokeStyle = 'rgba(17, 17, 17, 0.28)';
    g.lineWidth = 2;
    g.setLineDash([6, 6]);
    g.beginPath();
    g.moveTo(CURSOR_MIN_X, CURSOR_Y);
    g.lineTo(CURSOR_MAX_X, CURSOR_Y);
    g.stroke();

    // Vertical drop guide line
    g.strokeStyle = 'rgba(240, 68, 56, 0.35)';
    g.beginPath();
    g.moveTo(state.cursorX, CURSOR_Y + 14);
    g.lineTo(state.cursorX, FLOOR_Y - 4);
    g.stroke();
    g.setLineDash([]);
    g.restore();

    // Hanging cooker ready under cursor
    if (state.cookersLeft > 0) {
      const ready = state.dropCooldown <= 0;
      g.save();
      if (!ready) g.globalAlpha = 0.45;
      drawPressureCooker(g, state.cursorX - COOKER_W * 0.5, CURSOR_Y - 12, COOKER_W, COOKER_H, ready);
      g.restore();
    }

    // Active falling/landed cookers
    for (const c of state.cookers) {
      drawPressureCooker(g, c.x, c.y, c.w, c.h, !c.landed);
    }

    drawOvermindBanner(g, {
      w: 428,
      text: state.bannerOverrideEn,
      textHi: state.bannerOverrideHi,
    });
    drawHudPills(g);
  },
};
