import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  playActBannerAudio,
  hashSeed,
  mulberry32,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// Enforce <= 78% KALESH jump physics budget on every required jump
assertJumpBudget(0.9, 1.3);  // Act I: Start -> P1
assertJumpBudget(0.7, 1.4);  // Act I: P1 -> P2
assertJumpBudget(0.4, 1.4);  // Act I: P2 -> Flag Pad
assertJumpBudget(1.0, 1.2);  // Act II Bench -> Act III C1
assertJumpBudget(1.4, 1.0);  // Act III: C1 -> C2 (switchback left)
assertJumpBudget(1.4, 1.2);  // Act III: C2 -> C3 (switchback left)
assertJumpBudget(1.2, 1.2);  // Act III: C3 -> C4 (switchback left)
assertJumpBudget(1.0, 1.2);  // Act III: C4 -> C5 (turn right)
assertJumpBudget(0.6, 1.2);  // Act III: C5 -> C6
assertJumpBudget(0.2, 1.2);  // Act III: C6 -> C7 (Exit Ledge)

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const START_FLOOR = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(4.5),
  h: FLOOR_H,
  type: 'solid',
});

const P1 = Object.freeze({
  id: 'ps_p1',
  ...rectTiles({ x: 5.8, y: 0.4, w: 2.6, h: 0.5 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

const P2 = Object.freeze({
  id: 'ps_p2',
  ...rectTiles({ x: 9.8, y: 1.1, w: 2.6, h: 0.5 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

const FLAG_PAD = Object.freeze({
  id: 'ps_flag_pad',
  ...rectTiles({ x: 13.8, y: 1.5, w: 4.6, h: 0.55 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

const BENCH_PAD = Object.freeze({
  id: 'ps_bench_pad',
  ...rectTiles({ x: 19.6, y: 1.5, w: 4.8, h: 0.55 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

// 7-platform Act III climb + leftward switchback + exit ledge
const CLIMB_PLATS = Object.freeze([
  { id: 'ps_c1', ...rectTiles({ x: 25.6, y: 2.5, w: 3.6, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c2', ...rectTiles({ x: 21.2, y: 3.9, w: 3.4, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c3', ...rectTiles({ x: 16.8, y: 5.3, w: 3.2, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c4', ...rectTiles({ x: 12.4, y: 6.5, w: 3.2, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c5', ...rectTiles({ x: 16.8, y: 7.5, w: 3.2, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c6', ...rectTiles({ x: 21.2, y: 8.1, w: 3.2, h: 0.55 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
  { id: 'ps_c7', ...rectTiles({ x: 25.6, y: 8.3, w: 4.0, h: 0.6 }), type: 'solid', oneWay: true, passThrough: true, customRender: true },
]);

const C2_SPIKE_HAZARD = Object.freeze({
  ...rectTiles({ x: 22.3, y: 4.45, w: 1.0, h: 0.45 }),
  type: 'spikes',
  direction: 'up',
  reason: 'c2_spikes',
  sound: 'bonk',
});

const PIT_HAZARD = Object.freeze({
  x: tx(4.6),
  y: FLOOR_Y + 48,
  w: tw(25.4),
  h: 48,
  type: 'spikes',
  direction: 'up',
  reason: 'pit_burn',
  sound: 'faaah',
});

const FLAG_ZONE = Object.freeze(rectTiles({ x: 15.1, y: 2.05, w: 1.6, h: 2.4 }));
const BENCH_ZONE = Object.freeze(rectTiles({ x: 20.6, y: 2.05, w: 2.8, h: 2.0 }));
const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 27.9, y: 8.9, w: 1.4, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const BASE_DRAIN_PER_S = 8.0;
const LEFT_DRAIN_PER_S = 16.0;

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('phantom_save', attempt));
  const sparks = [];
  for (let i = 0; i < 8; i++) {
    sparks.push({
      dx: Math.round((rng() - 0.5) * 22),
      dy: Math.round(rng() * 14),
      phase: i * 9,
    });
  }
  return {
    attempt,
    act: 1, // 1=Setup, 2=Bench Fake Safety, 3=Betrayal Climb
    actBannerFrames: -1,
    actBannerLabel: { act: 'ACT II', en: 'SAFE ROOM · 100%', hi: 'SAFE ROOM · 100%' },
    saveClaimed: false,
    trueSave: 100,
    hudFreezeSave: 100,
    burnTriggered25: false,
    corruptTelegraphTriggered: false,
    corruptTickerFrames: 0,
    flagBurned: false,
    switchbackIdleFrames: 0,
    hudLieRoastShown: false,
    animFrames: 0,
    sparks,
  };
}

function syncLevelGeometry(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const climbActive = state.act >= 3;
  lvl.platforms = [
    { ...START_FLOOR },
    { ...P1 },
    { ...P2 },
    { ...FLAG_PAD },
    { ...BENCH_PAD },
  ];
  if (climbActive) {
    for (const cp of CLIMB_PLATS) {
      lvl.platforms.push({ ...cp });
    }
  }
  lvl.hazards = [
    { ...PIT_HAZARD },
    ...(climbActive ? [{ ...C2_SPIKE_HAZARD }] : []),
  ];
  lvl.exit = { ...EXIT_DOOR, disabled: state.act < 3 };
}

const levelPhantomSave = {
  id: 31,
  slot: 31,
  slug: 'phantom_save',
  code: 'LVL 32',
  name: 'SAVED. (PROBABLY.)',
  narratorIntro: 'It saves your progress forever.',
  narratorShame: 'The bar stayed at 50%. The cloth did not.',
  narratorZeroDeath: 'Climbed out before your own save turned to ash.',
  clearTitle: 'LVL 32 CLEARED — SAVED FOR REAL!',
  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [START_FLOOR, P1, P2, FLAG_PAD, BENCH_PAD],
  hazards: [PIT_HAZARD],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'ai_ping',
    buttonLabel: 'CLUE? 🤡',
    text: 'Reach the emerald flag and bench, then climb Act III fast without idling or moving left more than necessary — ignore the frozen 50% bar and watch the actual burning flag!',
  },
  roasts: [
    'You rested. Bold.',
    "The bar lied. The flag didn't.",
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncLevelGeometry(ctx);
    ctx.narrator.say(i18n.pick('It saves your progress forever.', 'Hamesha ke liye save ho gaya.'));
  },

  onRespawn(ctx) {
    if (!state) {
      state = createState(ctx.attempt);
    }
    state.attempt = ctx.attempt;
    state.switchbackIdleFrames = 0;

    if (state.saveClaimed && state.trueSave > 0 && !state.flagBurned) {
      // Cozy bench checkpoint respawn while true save still burns above 0
      syncLevelGeometry(ctx);
      ctx.hero.x = tx(21.2);
      ctx.hero.y = tyFromFloor(2.05, PHYSICS.PLAYER_HEIGHT / TILE);
      ctx.hero.vx = 0;
      ctx.hero.vy = 0;
      ctx.hero.grounded = true;
      ctx.narrator.say(i18n.pick('Respawned at your cozy bench. Keep climbing!', 'Bench se wapas aaya. Jaldi chadh!'));
    } else {
      // Save corrupted / burned out -> total reset back to Act I
      state = createState(ctx.attempt);
      syncLevelGeometry(ctx);
      ctx.hero.x = SPAWN_POS.x;
      ctx.hero.y = SPAWN_POS.y;
      ctx.hero.vx = 0;
      ctx.hero.vy = 0;
      ctx.narrator.say(i18n.pick('Progress wiped. Back to square one.', 'Save jal gaya. Wapas shuru se!'));
    }
  },

  update(ctx, dt) {
    if (!state) return;
    state.animFrames += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }
    if (state.corruptTickerFrames > 0) {
      state.corruptTickerFrames -= 1;
    }

    const hero = ctx.hero;
    if (!hero) return;

    // Act I -> Act II transition when touching emerald Flag
    if (!state.saveClaimed && rectsOverlap(hero, FLAG_ZONE)) {
      state.saveClaimed = true;
      state.act = 2;
      state.trueSave = 100;
      state.hudFreezeSave = 100;
      state.actBannerFrames = 0;
      state.actBannerLabel = { act: 'ACT II', en: 'PROGRESS SAVED ✓', hi: 'SAVE PAKKA ✓' };
      playActBannerAudio(ctx.audio);
      ctx.audio?.play?.('marks_ding', { volume: 0.75 });
      ctx.narrator.say(i18n.pick('Cozy bench ahead. Totally safe forever.', 'Bench pe aaram kar. Bilkul safe hai.'));
      syncLevelGeometry(ctx);
    }

    // Act II -> Act III transition when stepping past Bench toward C1
    if (state.act === 2 && (hero.x >= tx(22.6) || rectsOverlap(hero, BENCH_ZONE))) {
      if (hero.x >= tx(23.1)) {
        state.act = 3;
        state.actBannerFrames = 0;
        state.actBannerLabel = { act: 'ACT III', en: 'CLIMB BEFORE ASHES', hi: 'RAKH HONE SE PEHLE' };
        playActBannerAudio(ctx.audio);
        ctx.narrator.say(i18n.pick('Save file stability: 100%*. (*Terms apply)', 'Save file 100% stable hai. (*Shayad)'));
        syncLevelGeometry(ctx);
      }
    }

    // Act III Save Burn Drain: 8%/s base, 16%/s moving left
    if (state.act === 3 && !state.flagBurned) {
      const movingLeft = Boolean(ctx.input.left) || hero.vx < -14;
      const drainRate = movingLeft ? LEFT_DRAIN_PER_S : BASE_DRAIN_PER_S;
      state.trueSave = Math.max(0, state.trueSave - drainRate * dt);
      state.hudFreezeSave = Math.max(50, Math.round(state.trueSave));

      // Sparks cue at 25% remaining
      if (!state.burnTriggered25 && state.trueSave <= 25) {
        state.burnTriggered25 = true;
        ctx.audio?.playSynthNoise?.(2200, 180);
      }

      // 60-frame SAVE CORRUPTING ticker + record_scratch right before hitting 0%
      if (!state.corruptTelegraphTriggered && state.trueSave <= 12) {
        state.corruptTelegraphTriggered = true;
        state.corruptTickerFrames = REG_TELL_FRAMES;
        ctx.audio?.play?.('record_scratch', { volume: 0.85 });
      }

      if (state.trueSave <= 0) {
        state.trueSave = 0;
        state.flagBurned = true;
        ctx.audio?.play?.('phys_ink_crack', { volume: 0.9 });
      }

      // Roast when idling on leftward switchback (C2..C4)
      const heroX_t = pxToTileX(hero.x + hero.w * 0.5);
      const onSwitchback = hero.grounded && hero.y <= tyFromFloor(3.5, 0) + 8 && heroX_t >= 12.0 && heroX_t <= 25.0;
      if (onSwitchback && Math.abs(hero.vx) < 8) {
        state.switchbackIdleFrames += 1;
        if (!state.hudLieRoastShown && state.switchbackIdleFrames >= 60) {
          state.hudLieRoastShown = true;
          ctx.narrator.roast(
            i18n.pick("The bar lied. The flag didn't.", 'Bar jhootha tha, jhanda nahi.'),
            { duration: 2.2, hud: true, syncHud: true }
          );
        }
      } else {
        state.switchbackIdleFrames = 0;
      }
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (state && (state.flagBurned || state.trueSave <= 0)) {
      return {
        reason: 'save_lost',
        soundKey: 'emotional_damage',
        roast: i18n.pick('You rested. Bold.', 'Aaram kiya? Himmat hai.'),
      };
    }
    if (reason === 'c2_spikes') {
      return {
        reason: 'c2_spikes',
        soundKey: 'bonk',
        roast: i18n.pick("Switchback spikes say hi. Hurry before 0%!", 'Switchback spike lag gaya. Flag jal raha hai!'),
      };
    }
    return {
      reason: reason || 'pit_burn',
      soundKey: 'faaah',
      roast: state?.hudLieRoastShown
        ? i18n.pick("The bar lied. The flag didn't.", 'Bar jhootha tha, jhanda nahi.')
        : i18n.pick('Watch the flag, not the frozen meter!', 'Bar chhod, jhanda dekh!'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, START_FLOOR.x, START_FLOOR.w, 'START');
    drawCh3SpikedPit(g, tx(4.5), tw(25.5));
  },

  draw(ctx, g) {
    void ctx;
    // Draw climb platforms in Act III
    if (state.act >= 3) {
      for (let i = 0; i < CLIMB_PLATS.length; i++) {
        const p = CLIMB_PLATS[i];
        g.save();
        g.fillStyle = CH3_PALETTE.INK;
        g.fillRect(p.x + 3, p.y + 3, p.w, p.h);
        g.fillStyle = i >= 1 && i <= 3 ? '#FFF7ED' : CH3_PALETTE.CARD;
        g.fillRect(p.x, p.y, p.w, p.h);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(p.x, p.y, p.w, p.h);
        g.restore();
      }
    }

    // Physical Checkpoint Flag on FLAG_PAD (visibly burns down in Act III)
    const fx = tx(15.6);
    const fyBase = FLAG_PAD.y;
    const poleTop = fyBase - 68;
    const pct = state.flagBurned ? 0 : Math.max(0, state.trueSave) / 100;

    g.save();
    // Pole
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(fx, fyBase);
    g.lineTo(fx, poleTop);
    g.stroke();

    if (pct > 0) {
      const clothW = Math.max(4, Math.round(38 * pct));
      const clothH = 22;
      g.fillStyle = state.saveClaimed ? (pct > 0.35 ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED) : '#94A3B8';
      g.fillRect(fx + 2, poleTop + 2, clothW, clothH);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.strokeRect(fx + 2, poleTop + 2, clothW, clothH);

      // Flame & burning sparks at right edge of cloth during Act III
      if (state.act >= 3 && pct < 0.99) {
        const edgeX = fx + 2 + clothW;
        g.fillStyle = CH3_PALETTE.AMBER;
        g.beginPath();
        g.arc(edgeX, poleTop + 12, 6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = CH3_PALETTE.RED;
        for (const sp of state.sparks) {
          const tick = (state.animFrames + sp.phase) % 24;
          const sx = edgeX + sp.dx * 0.45;
          const sy = poleTop + 12 - tick * 0.8 + sp.dy * 0.3;
          g.fillRect(sx, sy, 3, 3);
        }
      }
    } else {
      // Pile of gray ash at base of pole
      g.fillStyle = '#6B7280';
      g.beginPath();
      g.ellipse(fx + 6, fyBase - 2, 16, 4.5, 0, 0, Math.PI * 2);
      g.fill();
    }

    // Cozy Save Bench prop on BENCH_PAD
    const bx = tx(20.9);
    const by = BENCH_PAD.y;
    g.fillStyle = '#D97706';
    g.fillRect(bx, by - 14, tw(2.3), 7);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.strokeRect(bx, by - 14, tw(2.3), 7);
    g.fillRect(bx + 6, by - 7, 5, 7);
    g.fillRect(bx + tw(2.3) - 11, by - 7, 5, 7);
    g.fillStyle = CH3_PALETTE.EMERALD_DARK;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(
      state.flagBurned ? i18n.pick('ASHES', 'RAKH') : i18n.pick('SAFE BENCH', 'SAFE BENCH'),
      bx + tw(1.15),
      by - 20
    );
    g.restore();
  },

  drawForeground(ctx, g) {
    void ctx;
    // Top-55% OVERMIND/BAAP banner + lying SAVE HUD bar
    const lineEn =
      state.act === 1
        ? 'It saves your progress forever.'
        : state.flagBurned
          ? 'Save corrupted. Good luck!'
          : state.act === 2
            ? 'Bench ready. Rest a while.'
            : 'Climb cleanly. Save is 100% healthy.';
    const lineHi =
      state.act === 1
        ? 'Hamesha ke liye save ho gaya.'
        : state.flagBurned
          ? 'Save jal ke rakh ho gaya!'
          : state.act === 2
            ? 'Bench pe baith jaa, bilkul safe.'
            : 'Chadh jaa, save abhi bhi zinda hai.';
    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text: lineEn,
      textHi: lineHi,
      accent: state.flagBurned ? CH3_PALETTE.RED : CH3_PALETTE.EMERALD,
    });

    // Lying HUD Save Bar in top-right safe area (y < 55%)
    const barW = 240;
    const barH = 44;
    const barX = LOGICAL_WIDTH - barW - 14;
    const barY = 10;
    const shownPct = state.saveClaimed ? state.hudFreezeSave : 0;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(barX + 4, barY + 4, barW, barH);
    g.fillStyle = CH3_PALETTE.CARD;
    g.fillRect(barX, barY, barW, barH);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(barX, barY, barW, barH);

    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(`SAVE ${shownPct}%`, barX + 10, barY + 13);
    g.fillStyle = '#E5E0D5';
    g.fillRect(barX + 10, barY + 23, barW - 20, 12);
    g.fillStyle = state.saveClaimed ? CH3_PALETTE.EMERALD : '#9CA3AF';
    g.fillRect(barX + 10, barY + 23, Math.round(((barW - 20) * shownPct) / 100), 12);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 1.5;
    g.strokeRect(barX + 10, barY + 23, barW - 20, 12);
    g.restore();

    if (state.corruptTickerFrames > 0) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(313, 65, 340, 28);
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(310, 62, 340, 28);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(310, 62, 340, 28);
      g.fillStyle = '#FFFFFF';
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        i18n.pick('⚠ SAVE CORRUPTING ⚠', '⚠ SAVE KHATAM HO RAHA HAI ⚠'),
        480,
        76.5
      );
      g.restore();
    }

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBannerLabel.act,
        subtitleEn: state.actBannerLabel.en,
        subtitleHi: state.actBannerLabel.hi,
        frame: state.actBannerFrames,
        y: 66,
      });
    }
  },

  getLevelState() {
    if (!state) return null;
    return {
      act: state.act,
      saveClaimed: state.saveClaimed,
      trueSave: Number(state.trueSave.toFixed(2)),
      hudFreezeSave: state.hudFreezeSave,
      flagBurned: state.flagBurned,
      hudLieRoastShown: state.hudLieRoastShown,
    };
  },
};

export default levelPhantomSave;
