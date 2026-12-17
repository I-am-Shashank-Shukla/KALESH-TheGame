import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const FLOOR_SEGMENTS = Object.freeze([
  { id: 'F0', startT: 0.0, endT: 7.2 },
  { id: 'F1', startT: 10.4, endT: 16.6 },
  { id: 'F2', startT: 19.8, endT: 30.0 },
]);
const PITS = Object.freeze([
  { id: 'P1', startT: 7.2, endT: 10.4 },
  { id: 'P2', startT: 16.6, endT: 19.8 },
]);

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 27.6, y: 0, w: 1.35, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const FIRST_DRAW_S = 1.4;
const DRAW_INTERVAL_S = 2.4;
const WARNING_DUR_S = 1.2;
const CARD_SOLID_DUR_S = 1.3;
const DODGE_CHECK_OFFSET_S = 0.45;
const VEL_WINDOW_SAMPLES = 18; // 0.3s @ 60Hz

const CARD_W = 38;
const CARD_H = 58; // ~52% of 111.25px max jump apex -> cleanly hoppable

let state = null;

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function classifyVelocity(avgVx) {
  const spd = Math.abs(avgVx);
  if (spd < 45) return 'STOP';
  if (spd < 210) return 'SLOW';
  return 'RUN';
}

function snapCenterToSolidGround(rawCenterX) {
  let x = Math.max(CARD_W * 0.5 + 16, Math.min(LOGICAL_WIDTH - CARD_W * 0.5 - 16, rawCenterX));
  for (const pit of PITS) {
    const pLeft = tx(pit.startT);
    const pRight = tx(pit.endT);
    if (x > pLeft - CARD_W * 0.3 && x < pRight + CARD_W * 0.3) {
      const distLeft = Math.abs(x - (pLeft - CARD_W * 0.5 - 2));
      const distRight = Math.abs(x - (pRight + CARD_W * 0.5 + 2));
      x = distLeft <= distRight ? pLeft - CARD_W * 0.5 - 2 : pRight + CARD_W * 0.5 + 2;
    }
  }
  return Math.max(CARD_W * 0.5 + 16, Math.min(LOGICAL_WIDTH - CARD_W * 0.5 - 16, x));
}

function createInitialState() {
  const floors = FLOOR_SEGMENTS.map((seg) => ({
    id: `l29_${seg.id}`,
    x: tx(seg.startT),
    y: FLOOR_Y,
    w: tw(seg.endT - seg.startT),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  }));

  return {
    tick: 0,
    elapsed: 0,
    disposed: false,
    floors,
    velBuffer: [],
    avgVx: 0,
    currentClass: 'STOP',
    prevCycleDodge: null,
    nextDrawAtS: FIRST_DRAW_S,
    drawCount: 0,
    cycles: [], // Active warning / slammed cards
    bannerOverrideEn: null,
    bannerOverrideHi: null,
  };
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.floors;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = { ...EXIT_DOOR };
}

function startNewDraw(ctx) {
  state.drawCount += 1;
  const hero = ctx.hero;
  const heroCenterX = hero.x + hero.w * 0.5;
  const clampedVx = Math.max(-PHYSICS.MAX_RUN_SPEED, Math.min(PHYSICS.MAX_RUN_SPEED, state.avgVx));
  const rawPredX = heroCenterX + clampedVx * 1.2;
  const predX = snapCenterToSolidGround(rawPredX);

  state.cycles.push({
    id: state.drawCount,
    phase: 'warning', // 'warning' | 'active' | 'done'
    timer: 0,
    predX,
    secondX: null,
    isDouble: false,
    dodgeChecked: false,
    windowDodge: state.currentClass,
  });

  ctx.audio?.play?.('parrot_squawk');
}

function drawParrotBooth(g) {
  const bx = 758;
  const by = 10;
  const bw = 188;
  const bh = 90;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(bx + 4, by + 4, bw, bh);

  g.fillStyle = CH3_PALETTE.CARD;
  g.fillRect(bx, by, bw, bh);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(bx, by, bw, bh);

  // Striped canopy awning
  for (let i = 0; i < 6; i++) {
    const sx = bx + i * (bw / 6);
    const sw = bw / 6;
    g.fillStyle = i % 2 === 0 ? CH3_PALETTE.RED : CH3_PALETTE.AMBER;
    g.fillRect(sx, by, sw, 16);
    g.strokeRect(sx, by, sw, 16);
  }

  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(i18n.pick('FORTUNE PARROT', 'TOTA JYOTISH'), bx + 10, by + 29);

  // Stylized Paper-Ink green parrot
  const px = bx + 150;
  const py = by + 56;
  const bob = Math.sin(state.tick * 0.14) * 2;
  g.fillStyle = CH3_PALETTE.EMERALD;
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.ellipse(px, py + bob, 14, 17, 0.15, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Beak
  g.fillStyle = CH3_PALETTE.AMBER;
  g.beginPath();
  g.moveTo(px - 12, py - 5 + bob);
  g.lineTo(px - 22, py - 1 + bob);
  g.lineTo(px - 12, py + 4 + bob);
  g.closePath();
  g.fill();
  g.stroke();

  // Eye
  g.fillStyle = CH3_PALETTE.CARD;
  g.beginPath();
  g.arc(px - 5, py - 6 + bob, 4, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = CH3_PALETTE.INK;
  g.beginPath();
  g.arc(px - 6, py - 6 + bob, 1.8, 0, Math.PI * 2);
  g.fill();

  // Live dodge class readout inside booth
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(bx + 10, by + 42, 108, 18);
  g.fillStyle = CH3_PALETTE.AMBER;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(`MOVE: ${state.currentClass}`, bx + 64, by + 51.5);

  const prevTxt = state.prevCycleDodge ? `LAST: ${state.prevCycleDodge}` : 'LAST: NONE';
  g.fillStyle = CH3_PALETTE.MUTED;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.fillText(prevTxt, bx + 10, by + 74);

  g.restore();
}

function drawFutureSilhouette(g, centerX, timeLeft, isDoubleSlot = false) {
  const heroW = PHYSICS.PLAYER_WIDTH;
  const heroH = PHYSICS.PLAYER_HEIGHT;
  const hx = centerX - heroW * 0.5;
  const hy = FLOOR_Y - heroH;
  const blink = state.tick % 8 < 4;

  g.save();
  // Ground shadow target
  g.fillStyle = isDoubleSlot
    ? blink
      ? 'rgba(240, 68, 56, 0.45)'
      : 'rgba(255, 214, 10, 0.45)'
    : 'rgba(17, 17, 17, 0.25)';
  g.fillRect(centerX - CARD_W * 0.5, FLOOR_Y - 7, CARD_W, 7);

  // Faint "Future You" silhouette
  g.strokeStyle = isDoubleSlot ? CH3_PALETTE.RED : CH3_PALETTE.INK;
  g.lineWidth = 2;
  g.setLineDash([4, 3]);
  g.fillStyle = isDoubleSlot ? 'rgba(240, 68, 56, 0.16)' : 'rgba(56, 189, 248, 0.18)';
  g.fillRect(hx, hy, heroW, heroH);
  g.strokeRect(hx, hy, heroW, heroH);
  g.setLineDash([]);

  // Overhead countdown badge
  g.fillStyle = isDoubleSlot ? CH3_PALETTE.RED : CH3_PALETTE.INK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(
    isDoubleSlot
      ? `2X! ${Math.max(0, timeLeft).toFixed(1)}s`
      : `${i18n.pick('FUTURE YOU', 'AGLA KADAM')} ${Math.max(0, timeLeft).toFixed(1)}s`,
    centerX,
    hy - 10
  );
  g.restore();
}

function drawFateCard(g, centerX, activeElapsed, isDouble) {
  const x = centerX - CARD_W * 0.5;
  const slamDrop = Math.min(1, activeElapsed / 0.08);
  const y = FLOOR_Y - CARD_H - (1 - slamDrop) * 28;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 4, y + 4, CARD_W, CARD_H);

  g.fillStyle = isDouble ? '#FEE2E2' : CH3_PALETTE.CARD;
  g.fillRect(x, y, CARD_W, CARD_H);
  g.strokeStyle = isDouble ? CH3_PALETTE.RED : CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, CARD_W, CARD_H);

  // Inner Tarot ornament frame
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 1.5;
  g.strokeRect(x + 5, y + 5, CARD_W - 10, CARD_H - 10);

  g.fillStyle = isDouble ? CH3_PALETTE.RED : CH3_PALETTE.INK;
  g.font = '900 11px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(isDouble ? '2X' : 'FATE', centerX, y + 20);
  g.font = '900 14px "Space Grotesk", sans-serif';
  g.fillText('💀', centerX, y + 40);
  g.restore();
}

export default {
  id: 28,
  slot: 28,
  slug: 'tota_jyotish',
  code: 'LVL 29',
  name: 'FORTUNE PARROT',
  title: 'LVL 29 — FORTUNE PARROT',
  clearTitle: 'LVL 29 CLEARED — FATE REWRITTEN!',
  chapter: 2,
  hideThemeOsd: true,
  narratorIntro: 'Relax, I already know your next move.',
  narratorShame: 'The Fortune Parrot read your horoscope before you even jumped.',
  narratorZeroDeath: 'Even the Fortune Parrot ran out of cards for you!',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'The parrot predicts your current move. Mix up Run, Stop, and Reverse.',
  },

  spawn: SPAWN_POS,
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Your future: straight up.',
    'Same dodge twice? Double destiny!',
    'The parrot does not lie.',
  ],

  init(ctx) {
    state = createInitialState();
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  onRespawn(ctx) {
    state = createInitialState();
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;
    state.elapsed += dt;

    const hero = ctx.hero;
    const heroCenterX = hero.x + hero.w * 0.5;

    // 0.3s velocity window (18 frames)
    state.velBuffer.push(hero.vx || 0);
    if (state.velBuffer.length > VEL_WINDOW_SAMPLES) {
      state.velBuffer.shift();
    }
    const sumVx = state.velBuffer.reduce((acc, v) => acc + v, 0);
    state.avgVx = state.velBuffer.length ? sumVx / state.velBuffer.length : 0;
    state.currentClass = classifyVelocity(state.avgVx);

    // Continuous 2.4s Fate Card cycle from t = 1.4s until exit
    if (state.elapsed >= state.nextDrawAtS) {
      startNewDraw(ctx);
      state.nextDrawAtS += DRAW_INTERVAL_S;
    }

    // Advance active cycles
    for (const cyc of state.cycles) {
      if (cyc.phase === 'done') continue;
      cyc.timer += dt;

      if (cyc.phase === 'warning') {
        if (!cyc.dodgeChecked && cyc.timer >= DODGE_CHECK_OFFSET_S) {
          cyc.dodgeChecked = true;
          cyc.windowDodge = state.currentClass;
          if (state.prevCycleDodge && cyc.windowDodge === state.prevCycleDodge) {
            cyc.isDouble = true;
            const curSnap = snapCenterToSolidGround(heroCenterX);
            cyc.secondX =
              Math.abs(curSnap - cyc.predX) < CARD_W + 6
                ? snapCenterToSolidGround(cyc.predX + (curSnap >= cyc.predX ? CARD_W + 10 : -(CARD_W + 10)))
                : curSnap;
            state.bannerOverrideEn = 'SAME DODGE TWICE? DOUBLE DESTINY!';
            state.bannerOverrideHi = 'EK HI CHAAL BAAR BAAR? DOUBLE KISMAT!';
          }
        }

        if (cyc.timer >= WARNING_DUR_S) {
          cyc.phase = 'active';
          cyc.timer = 0;
          state.prevCycleDodge = cyc.dodgeChecked ? cyc.windowDodge : state.currentClass;
          ctx.audio?.play?.('card_slap');
        }
      } else if (cyc.phase === 'active') {
        const cardPositions = cyc.isDouble && cyc.secondX !== null
          ? [cyc.predX, cyc.secondX]
          : [cyc.predX];

        for (const cx of cardPositions) {
          const box = {
            x: cx - CARD_W * 0.5 + 3,
            y: FLOOR_Y - CARD_H + 6,
            w: CARD_W - 6,
            h: CARD_H - 6,
          };
          if (rectsOverlap(hero, box)) {
            if (cyc.isDouble) {
              ctx.triggerDeath(
                i18n.pick('Same dodge twice? Double destiny!', 'Ek hi chaal baar baar? Double kismat!'),
                'card_slap',
                { reason: 'double_card' }
              );
            } else {
              ctx.triggerDeath(
                i18n.pick('Your future: straight up.', 'Tera bhavishya: seedha upar.'),
                'card_slap',
                { reason: 'kismat_card' }
              );
            }
            return;
          }
        }

        if (cyc.timer >= CARD_SOLID_DUR_S) {
          cyc.phase = 'done';
        }
      }
    }

    // Cleanup completed cycles
    if (state.cycles.length > 6) {
      state.cycles = state.cycles.filter((c) => c.phase !== 'done');
    }

    // Pitfall check
    if (hero.y + hero.h > FLOOR_Y + 34) {
      ctx.triggerDeath(
        i18n.pick('Forgot the pit while staring at the parrot.', 'Tote ko dekhte-dekhte gaddhe mein gir gaya.'),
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
      elapsed: Number(state.elapsed.toFixed(2)),
      avgVx: Number(state.avgVx.toFixed(1)),
      currentClass: state.currentClass,
      prevCycleDodge: state.prevCycleDodge,
      drawCount: state.drawCount,
      cycles: state.cycles
        .filter((c) => c.phase !== 'done')
        .map((c) => ({
          id: c.id,
          phase: c.phase,
          predX: Math.round(c.predX),
          secondX: c.secondX !== null ? Math.round(c.secondX) : null,
          isDouble: c.isDouble,
          timer: Number(c.timer.toFixed(2)),
        })),
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `L29 X=${hx}t Class=${state.currentClass} Prev=${state.prevCycleDodge || '-'} Draws=${state.drawCount}`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    for (const pit of PITS) {
      drawCh3SpikedPit(g, tx(pit.startT), tw(pit.endT - pit.startT), FLOOR_Y + 46);
    }
    for (const seg of FLOOR_SEGMENTS) {
      drawCh3Floor(g, tx(seg.startT), tw(seg.endT - seg.startT));
    }

    // Draw active warnings and Fate Cards
    for (const cyc of state.cycles) {
      if (cyc.phase === 'warning') {
        const left = Math.max(0, WARNING_DUR_S - cyc.timer);
        drawFutureSilhouette(g, cyc.predX, left, false);
        if (cyc.isDouble && cyc.secondX !== null) {
          drawFutureSilhouette(g, cyc.secondX, left, true);
        }
      } else if (cyc.phase === 'active') {
        drawFateCard(g, cyc.predX, cyc.timer, cyc.isDouble);
        if (cyc.isDouble && cyc.secondX !== null) {
          drawFateCard(g, cyc.secondX, cyc.timer, true);
        }
      }
    }

    // Top 55% Banner + Next Card countdown + Parrot Booth
    drawOvermindBanner(g, {
      w: 430,
      text: state.bannerOverrideEn,
      textHi: state.bannerOverrideHi,
    });

    // Next card countdown pill
    const nextIn = Math.max(0, state.nextDrawAtS - state.elapsed);
    g.save();
    const px = 458;
    const py = 10;
    const pw = 284;
    const ph = 44;
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(px + 4, py + 4, pw, ph);
    g.fillStyle = '#FFF9DB';
    g.fillRect(px, py, pw, ph);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(px, py, pw, ph);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      i18n.pick(`NEXT FATE CARD: ${nextIn.toFixed(1)}s`, `AGLI PARCHI: ${nextIn.toFixed(1)}s`),
      px + pw * 0.5,
      py + ph * 0.5 + 0.5
    );
    g.restore();

    drawParrotBooth(g);
  },
};
