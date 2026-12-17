import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { getForgivingHazardBox, rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { profiler } from '../systems/playstyleProfiler.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// ─── Arena & Bar Chart Geometry (30 x 16.875 Tile Grid) ─────────────────────
// Max jump height = 3.65t; 70% cap = 2.55t. We clamp neighbor deltas <= 2.30t.
const START_PAD_W_T = 3.4;
const BAR_SLOTS = Object.freeze([
  { idx: 0, id: 'B1', metricKey: 'jumps', en: 'JUMPS', hi: 'KOOD', xT: 4.6, wT: 3.2, defaultScore: 0.42 },
  { idx: 1, id: 'B2', metricKey: 'pace', en: 'REACTION', hi: 'SPEED', xT: 9.0, wT: 3.2, defaultScore: 0.88 },
  { idx: 2, id: 'B3', metricKey: 'turns', en: 'U-TURNS', hi: 'PALTI', xT: 13.4, wT: 3.2, defaultScore: 0.50 },
  { idx: 3, id: 'B4', metricKey: 'ui', en: 'CLICKS', hi: 'CLICKS', xT: 17.8, wT: 3.2, defaultScore: 0.14 },
  { idx: 4, id: 'B5', metricKey: 'hold', en: 'PATIENCE', hi: 'SABAR', xT: 22.2, wT: 7.6, defaultScore: 0.58 },
]);

const SKINNY_BAR_W_T = 1.55; // Narrowed shortest bar (~50px vs 28px hero)
const SPIKE_PATCH_W_T = 1.05;
const SPIKE_PATCH_H_T = 0.58;
const MAX_STEP_DELTA_T = 2.25;
const MIN_BAR_H_T = 0.65;
const MAX_BAR_H_T = 2.85;

const DOOR_X_T = 27.6;
const DOOR_W_T = 1.35;
const DOOR_H_T = 2.0;

const REGRADE_TELEGRAPH_S = 1.2;
const REGRADE_MORPH_S = 0.35;

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function getProfiler(ctx) {
  return ctx?.profiler || profiler;
}

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function computeNormalizedHeights(ctx) {
  const prof = getProfiler(ctx);
  const metrics = prof.getMetrics();
  const traits = prof.getTraits();

  const hasCustomSignal =
    Number(metrics.avgAttemptMs) > 0 ||
    Number(metrics.jumpsPerSec) > 0 ||
    Number(metrics.dirChangesPerSec) > 0 ||
    Number(metrics.uiClicks) > 0 ||
    Number(metrics.preferredJumpHoldMs) > 0;

  // On clean Attempt 1 with zero history, B2 is guaranteed tallest and B4 shortest
  const rawScores = BAR_SLOTS.map((slot, idx) => {
    const tieOffsets = [0.002, 0.004, 0.001, 0, 0.003];
    if (!hasCustomSignal) {
      return slot.defaultScore + tieOffsets[idx];
    }
    const tv = Number(traits[slot.metricKey]);
    const safeTv = Number.isFinite(tv) ? clamp(tv, 0, 1) : slot.defaultScore;
    return safeTv + tieOffsets[idx];
  });

  // Identify unique tallest and shortest indexes
  let tallestIdx = 0;
  let shortestIdx = 0;
  for (let i = 1; i < rawScores.length; i++) {
    if (rawScores[i] > rawScores[tallestIdx]) tallestIdx = i;
    if (rawScores[i] < rawScores[shortestIdx]) shortestIdx = i;
  }

  // Map [0..1] -> bar elevation above floor [0.65t .. 2.85t]
  const heightsT = rawScores.map((s) => clamp(MIN_BAR_H_T + s * (MAX_BAR_H_T - MIN_BAR_H_T), MIN_BAR_H_T, MAX_BAR_H_T));

  // Ensure B1 is <= 2.25t above spawn floor and neighbor deltas <= MAX_STEP_DELTA_T (<= 70% max jump height)
  heightsT[0] = Math.min(heightsT[0], MAX_STEP_DELTA_T);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < heightsT.length - 1; i++) {
      const diff = heightsT[i + 1] - heightsT[i];
      if (diff > MAX_STEP_DELTA_T) {
        heightsT[i + 1] = heightsT[i] + MAX_STEP_DELTA_T;
      } else if (diff < -MAX_STEP_DELTA_T) {
        heightsT[i + 1] = Math.max(MIN_BAR_H_T, heightsT[i] - MAX_STEP_DELTA_T);
      }
    }
  }

  // Recompute tallest & shortest after clamping cleanly
  tallestIdx = 0;
  shortestIdx = 0;
  for (let i = 1; i < heightsT.length; i++) {
    if (heightsT[i] > heightsT[tallestIdx]) tallestIdx = i;
    if (heightsT[i] < heightsT[shortestIdx]) shortestIdx = i;
  }

  return { heightsT, tallestIdx, shortestIdx };
}

function buildBarPlatform(slot, heightT, isTallest, isShortest) {
  const isSkinny = Boolean(isShortest);
  const wT = isSkinny && slot.idx !== 4 ? SKINNY_BAR_W_T : slot.wT;
  const xT = isSkinny && slot.idx !== 4 ? slot.xT + (slot.wT - SKINNY_BAR_W_T) * 0.5 : slot.xT;
  const topY = FLOOR_Y - heightT * TILE;
  return {
    id: `l31_${slot.id}`,
    slotIdx: slot.idx,
    labelEn: slot.en,
    labelHi: slot.hi,
    x: tx(xT),
    y: topY,
    w: tw(wT),
    h: FLOOR_Y + FLOOR_H - topY,
    heightT,
    type: 'solid',
    customRender: true,
    isTallest,
    isShortest: isSkinny,
    dx: 0,
    dy: 0,
  };
}

function computeTallestSpikeBox(bar) {
  const w = tw(SPIKE_PATCH_W_T);
  const h = tw(SPIKE_PATCH_H_T);
  return {
    x: bar.x + (bar.w - w) * 0.5,
    y: bar.y - h,
    w,
    h,
    direction: 'up',
  };
}

function createInitialState(ctx) {
  const { heightsT, tallestIdx, shortestIdx } = computeNormalizedHeights(ctx);
  const startPad = {
    id: 'l31_START',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(START_PAD_W_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };

  const bars = BAR_SLOTS.map((slot, i) =>
    buildBarPlatform(slot, heightsT[i], i === tallestIdx, i === shortestIdx)
  );

  return {
    tick: 0,
    disposed: false,
    startPad,
    bars,
    platforms: [startPad, ...bars],
    tallestIdx,
    shortestIdx,

    // Re-grading sequence triggered upon landing on B3
    regradePhase: 'idle', // 'idle' | 'telegraph' | 'morphing' | 'done'
    regradeTimer: 0,
    morphStartB4Y: bars[3].y,
    morphStartB5Y: bars[4].y,
    morphTargetB4Y: bars[3].y,
    morphTargetB5Y: bars[4].y,

    bannerOverrideEn: null,
    bannerOverrideHi: null,
  };
}

function makeExitForB5(b5) {
  const doorW = tw(DOOR_W_T);
  const doorH = tw(DOOR_H_T);
  return {
    x: tx(DOOR_X_T),
    y: b5.y - doorH,
    w: doorW,
    h: doorH,
    fake: false,
    hidden: false,
    disabled: false,
  };
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = makeExitForB5(state.bars[4]);
}

function beginRegradeMorph(ctx) {
  const live = getProfiler(ctx).getLive();
  const b3H = state.bars[2].heightT;
  const b4H = state.bars[3].heightT;
  const b5H = state.bars[4].heightT;

  // Deterministically adjust B4 & B5 based on live attempt metrics cleanly within <= 70% max jump height
  const liveBoost4 = clamp(live.jumps * 0.14 + live.uiClicks * 0.12 - (live.dirChanges > 2 ? 0.35 : 0.25), -0.45, 0.75);
  let target4H = clamp(b4H + (Math.abs(liveBoost4) < 0.25 ? 0.55 : liveBoost4), MIN_BAR_H_T, MAX_BAR_H_T);
  target4H = clamp(target4H, Math.max(MIN_BAR_H_T, b3H - MAX_STEP_DELTA_T), Math.min(MAX_BAR_H_T, b3H + MAX_STEP_DELTA_T));

  let target5H = clamp(b5H + (live.jumps >= 3 ? -0.45 : 0.45), MIN_BAR_H_T + 0.35, MAX_BAR_H_T - 0.15);
  target5H = clamp(target5H, Math.max(MIN_BAR_H_T, target4H - MAX_STEP_DELTA_T), Math.min(MAX_BAR_H_T, target4H + MAX_STEP_DELTA_T));

  state.regradePhase = 'telegraph';
  state.regradeTimer = 0;
  state.morphStartB4Y = state.bars[3].y;
  state.morphStartB5Y = state.bars[4].y;
  state.morphTargetB4Y = FLOOR_Y - target4H * TILE;
  state.morphTargetB5Y = FLOOR_Y - target5H * TILE;
  state.bannerOverrideEn = 'RE-GRADING REPORT CARD...';
  state.bannerOverrideHi = 'DOBARA CHECK HO RAHA HAI...';
  ctx.audio?.play?.('marks_ding');
}

function drawBarPlatform(g, bar, idx) {
  const colors = [CH3_PALETTE.BLUE, CH3_PALETTE.AMBER, '#A7F3D0', '#FDE68A', CH3_PALETTE.EMERALD];
  const fill = bar.isTallest ? '#FED7AA' : bar.isShortest ? '#FEE2E2' : colors[idx];

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(bar.x + 4, bar.y + 4, bar.w, bar.h);

  g.fillStyle = fill;
  g.fillRect(bar.x, bar.y, bar.w, bar.h);
  g.fillStyle = 'rgba(17, 17, 17, 0.10)';
  g.fillRect(bar.x, bar.y, bar.w, 8);

  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(bar.x, bar.y, bar.w, bar.h);

  // Axis bar header tag + vertical grade stripe
  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const metricLbl = i18n.pick(bar.labelEn, bar.labelHi);
  g.fillText(`${BAR_SLOTS[idx].id}·${metricLbl}`, bar.x + bar.w * 0.5, bar.y + 20, bar.w - 8);

  if (bar.isShortest) {
    g.fillStyle = CH3_PALETTE.RED;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.fillText('THIN', bar.x + bar.w * 0.5, bar.y + 34);
  }
  g.restore();

  // Tallest bar centered red-labeled spike patch
  if (bar.isTallest) {
    const sb = computeTallestSpikeBox(bar);
    const toothCount = 3;
    const twEach = sb.w / toothCount;
    g.save();
    g.fillStyle = CH3_PALETTE.RED;
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    for (let t = 0; t < toothCount; t++) {
      const sx = sb.x + t * twEach;
      g.beginPath();
      g.moveTo(sx, sb.y + sb.h);
      g.lineTo(sx + twEach * 0.5, sb.y);
      g.lineTo(sx + twEach, sb.y + sb.h);
      g.closePath();
      g.fill();
      g.stroke();
    }
    // Red label tag above tallest spike patch
    const tagW = 46;
    g.fillStyle = CH3_PALETTE.RED;
    g.fillRect(sb.x + (sb.w - tagW) * 0.5, sb.y - 16, tagW, 13);
    g.strokeRect(sb.x + (sb.w - tagW) * 0.5, sb.y - 16, tagW, 13);
    g.fillStyle = CH3_PALETTE.CARD;
    g.font = '800 7.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SPIKE', sb.x + sb.w * 0.5, sb.y - 9.5);
    g.restore();
  }
}

export default {
  id: 30,
  slot: 30,
  slug: 'report_card',
  code: 'LVL 31',
  name: 'YOUR REPORT CARD',
  title: 'LVL 31 — YOUR REPORT CARD',
  clearTitle: 'LVL 31 CLEARED — GRADUATED WITH HONORS!',
  chapter: 3,
  hideThemeOsd: true,
  narratorIntro: 'Relax, I already know your next move.',
  narratorShame: 'Turned your own gameplay stats into deadly architecture.',
  narratorZeroDeath: 'A+ Honor Roll across your own bad habits! Bring on the gauntlet.',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'Jump over the red spike on the tallest bar. On B3, wait briefly for RE-GRADING to finish morphing B4 and B5 before jumping to the skinny B4 pillar.',
  },

  spawn: SPAWN_POS,
  exit: { ...rectTiles({ x: DOOR_X_T, y: 1.5, w: DOOR_W_T, h: DOOR_H_T }), fake: false, hidden: false, disabled: false },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Your highest stat spawned its own spike.',
    'Skipped that skill so hard the pillar got skinny.',
    'Report card re-graded mid-run!',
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

    // Trigger RE-GRADING morph when landing on B3
    if (state.regradePhase === 'idle' && hero.standingPlatform === state.bars[2]) {
      beginRegradeMorph(ctx);
    }

    // Advance telegraph -> smooth morph of B4 & B5 (carrying player if somehow on them)
    if (state.regradePhase === 'telegraph') {
      state.regradeTimer += dt;
      if (state.regradeTimer >= REGRADE_TELEGRAPH_S) {
        state.regradePhase = 'morphing';
        state.regradeTimer = 0;
      }
    } else if (state.regradePhase === 'morphing') {
      state.regradeTimer += dt;
      const u = Math.min(1, state.regradeTimer / REGRADE_MORPH_S);
      const ease = 1 - (1 - u) * (1 - u);

      const b4 = state.bars[3];
      const prev4Y = b4.y;
      b4.y = state.morphStartB4Y + (state.morphTargetB4Y - state.morphStartB4Y) * ease;
      b4.dy = b4.y - prev4Y;
      b4.h = FLOOR_Y + FLOOR_H - b4.y;
      b4.heightT = (FLOOR_Y - b4.y) / TILE;

      const b5 = state.bars[4];
      const prev5Y = b5.y;
      b5.y = state.morphStartB5Y + (state.morphTargetB5Y - state.morphStartB5Y) * ease;
      b5.dy = b5.y - prev5Y;
      b5.h = FLOOR_Y + FLOOR_H - b5.y;
      b5.heightT = (FLOOR_Y - b5.y) / TILE;

      if (ctx.world?.level) {
        ctx.world.level.exit = makeExitForB5(b5);
      }
      if (u >= 1) {
        b4.dy = 0;
        b5.dy = 0;
        state.regradePhase = 'done';
        state.bannerOverrideEn = 'GRADES UPDATED! WATCH B4 & B5!';
        state.bannerOverrideHi = 'NUMBER BADAL GAYE! B4 AUR B5 DEKH!';
      }
    } else {
      state.bars[3].dy = 0;
      state.bars[4].dy = 0;
    }

    // Tallest bar centered spike hazard collision
    const tallestBar = state.bars[state.tallestIdx];
    const spikeBox = getForgivingHazardBox(computeTallestSpikeBox(tallestBar));
    if (rectsOverlap(hero, spikeBox)) {
      ctx.triggerDeath(
        i18n.pick(
          'Your strongest habit grew a red spike.',
          'Teri sabse badi aadat pe hi laal spike ug aaya!'
        ),
        'bonk',
        { reason: 'report_spike' }
      );
      return;
    }

    // Spiked pit / skinny pillar fall check
    if (hero.y + hero.h > FLOOR_Y + 26 && heroCenterX > tx(START_PAD_W_T)) {
      const b4SlotLeft = tx(BAR_SLOTS[3].xT - 1.1);
      const b4SlotRight = tx(BAR_SLOTS[4].xT);
      if (heroCenterX >= b4SlotLeft && heroCenterX <= b4SlotRight) {
        ctx.triggerDeath(
          i18n.pick(
            'Low score shrank that pillar! Missed the skinny bar.',
            'Kam marks se pillar patla pad gaya! Seedha neeche!'
          ),
          'faaah',
          { reason: 'report_pillar' }
        );
      } else {
        ctx.triggerDeath(
          i18n.pick('Failed the Report Card mid-jump.', 'Report Card mein fail ho gaya!'),
          'faaah',
          { reason: 'pit' }
        );
      }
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
      tallestIdx: state.tallestIdx,
      shortestIdx: state.shortestIdx,
      regradePhase: state.regradePhase,
      regradeTimer: Number(state.regradeTimer.toFixed(2)),
      bars: state.bars.map((b) => ({
        id: BAR_SLOTS[b.slotIdx].id,
        y: Math.round(b.y),
        w: Math.round(b.w),
        heightT: Number(b.heightT.toFixed(2)),
        isTallest: b.isTallest,
        isShortest: b.isShortest,
      })),
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `L31 X=${hx}t Tall=B${state.tallestIdx + 1} Thin=B${state.shortestIdx + 1} Phase=${state.regradePhase}`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    // Pit floor beneath bars
    drawCh3SpikedPit(g, tx(START_PAD_W_T), tw(30.0 - START_PAD_W_T), FLOOR_Y + 46);
    drawCh3Floor(g, state.startPad.x, state.startPad.w, 'START');

    // Draw dashed ghost target when RE-GRADING telegraph is active
    if (state.regradePhase === 'telegraph') {
      g.save();
      g.strokeStyle = CH3_PALETTE.RED;
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      const b4 = state.bars[3];
      const b5 = state.bars[4];
      g.strokeRect(b4.x, state.morphTargetB4Y, b4.w, FLOOR_Y + FLOOR_H - state.morphTargetB4Y);
      g.strokeRect(b5.x, state.morphTargetB5Y, b5.w, FLOOR_Y + FLOOR_H - state.morphTargetB5Y);
      g.setLineDash([]);
      g.restore();
    }

    // Draw all 5 bar-chart platforms
    for (let i = 0; i < state.bars.length; i++) {
      drawBarPlatform(g, state.bars[i], i);
    }

    // Top 55% Banner & Report Card Scoreboard pill
    drawOvermindBanner(g, {
      w: 428,
      text: state.bannerOverrideEn,
      textHi: state.bannerOverrideHi,
    });

    const w = 324;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    const isWarning = state.regradePhase === 'telegraph';
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = isWarning ? CH3_PALETTE.AMBER : '#FFF9DB';
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = isWarning ? CH3_PALETTE.RED : CH3_PALETTE.INK;
    g.font = '800 10.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cardMsg =
      state.regradePhase === 'telegraph'
        ? i18n.pick(
            `RE-GRADING REPORT CARD... ${Math.max(0, REGRADE_TELEGRAPH_S - state.regradeTimer).toFixed(1)}s`,
            `RE-GRADING... ${Math.max(0, REGRADE_TELEGRAPH_S - state.regradeTimer).toFixed(1)}s`
          )
        : i18n.pick(
            `PEAK: B${state.tallestIdx + 1} (SPIKE) · LOW: B${state.shortestIdx + 1} (THIN)`,
            `TOP: B${state.tallestIdx + 1} (SPIKE) · LOW: B${state.shortestIdx + 1} (PATLA)`
          );
    g.fillText(cardMsg, x + w * 0.5, y + h * 0.5 + 0.5, w - 16);
    g.restore();
  },
};
