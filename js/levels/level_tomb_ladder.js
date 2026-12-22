import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  drawRegistrationMarkTell,
  playActBannerAudio,
  hashSeed,
  mulberry32,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// Enforce <= 78% jump physics budget across tombstone stair climb & Act III corridor
assertJumpBudget(1.8, 0.8); // Floor -> Tomb 1
assertJumpBudget(1.8, 1.5); // Tomb 1 -> Tomb 2
assertJumpBudget(1.8, 1.5); // Tomb 2 -> Tomb 3
assertJumpBudget(1.8, 1.2); // Tomb 3 -> Tall Wall Top
assertJumpBudget(0.0, 1.1); // Act III corridor spike hops

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const FLOOR_ACT1 = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(15.2),
  h: FLOOR_H,
  type: 'solid',
});

const TALL_WALL = Object.freeze({
  id: 'tl_wall',
  x: tx(15.2),
  y: tyFromFloor(0, 7.2),
  w: tw(2.2),
  h: tiles.th(7.2) + FLOOR_H,
  type: 'solid',
});

const BENCH_TOP = Object.freeze({
  id: 'tl_bench',
  x: tx(17.4),
  y: tyFromFloor(0, 7.2),
  w: tw(3.2),
  h: tiles.th(7.2) + FLOOR_H,
  type: 'solid',
});

const CORRIDOR_FLOOR = Object.freeze({
  id: 'tl_corridor',
  x: tx(20.6),
  y: tyFromFloor(0, 7.2),
  w: tw(9.4),
  h: tiles.th(7.2) + FLOOR_H,
  type: 'solid',
});

const SLOTS = Object.freeze([
  { idx: 0, xT: 4.6, wT: 1.7, heightT: 1.8 },
  { idx: 1, xT: 8.2, wT: 1.7, heightT: 3.6 },
  { idx: 2, xT: 11.8, wT: 1.7, heightT: 5.4 },
]);

const CORRIDOR_SPIKES = Object.freeze([
  { ...rectTiles({ x: 22.0, y: 7.2, w: 0.9, h: 0.45 }), type: 'spikes', direction: 'up', reason: 'corridor_spike', sound: 'bonk' },
  { ...rectTiles({ x: 24.4, y: 7.2, w: 0.9, h: 0.45 }), type: 'spikes', direction: 'up', reason: 'corridor_spike', sound: 'bonk' },
  { ...rectTiles({ x: 26.8, y: 7.2, w: 0.9, h: 0.45 }), type: 'spikes', direction: 'up', reason: 'corridor_spike', sound: 'bonk' },
]);

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.4, y: 7.2, w: 1.4, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const BENCH_IDLE_LIMIT = 240; // 4.0s @ 60Hz

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('tomb_ladder', attempt));
  return {
    attempt,
    tombstones: [], // Array of slot indexes built (e.g. [0, 1, 2])
    act: 1,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'DEATH DISABLED — REST', hi: 'MAUT BAND — AARAM KAR' },
    benchIdleFrames: 0,
    cleanupTellFrames: -1,
    cleanupIntervalFrames: 0,
    cleanupWarningBox: null,
    cleanupPendingRespawnAtBench: false,
    seedDot: rng(),
  };
}

function buildTombstoneRect(slotIdx) {
  const s = SLOTS[slotIdx];
  return {
    id: `tl_tomb_${slotIdx}`,
    ...rectTiles({ x: s.xT, y: 0, w: s.wT, h: s.heightT }),
    slotIdx,
    type: 'solid',
    oneWay: true,
    passThrough: true,
    customRender: true,
  };
}

function buildSlotHazard(slotIdx) {
  const s = SLOTS[slotIdx];
  return {
    id: `tl_slot_spike_${slotIdx}`,
    ...rectTiles({ x: s.xT + 0.15, y: 0, w: s.wT - 0.3, h: 0.38 }),
    slotIdx,
    type: 'spikes',
    direction: 'up',
    reason: `slot_${slotIdx}`,
    sound: 'stamp_thud',
    customRender: true,
  };
}

function syncWorld(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;

  const builtSet = new Set(state.tombstones);
  const tombPlatforms = state.tombstones.map((idx) => buildTombstoneRect(idx));
  lvl.platforms = [
    { ...FLOOR_ACT1 },
    { ...TALL_WALL },
    { ...BENCH_TOP },
    { ...CORRIDOR_FLOOR },
    ...tombPlatforms,
  ];

  const slotHazards = [];
  for (let i = 0; i < SLOTS.length; i++) {
    if (!builtSet.has(i)) {
      slotHazards.push(buildSlotHazard(i));
    }
  }
  lvl.hazards = [...slotHazards, ...CORRIDOR_SPIKES.map((h) => ({ ...h }))];
  lvl.exit = { ...EXIT_DOOR };
}

const levelTombLadder = {
  id: 32,
  slot: 32,
  slug: 'tomb_ladder',
  code: 'LVL 33',
  name: 'DO NOT DIE. (PLEASE DIE.)',
  narratorIntro: 'DEATHS 🔒 — Good luck jumping a 7-tile wall.',
  narratorShame: 'Wrong place to die. Highest tombstone erased.',
  narratorZeroDeath: 'Built the staircase from yourself and walked right past the trap.',
  clearTitle: 'LVL 33 CLEARED — BUILT YOUR OWN STAIRS!',
  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [FLOOR_ACT1, TALL_WALL, BENCH_TOP, CORRIDOR_FLOOR],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'card_slap',
    buttonLabel: 'CLUE? 🤡',
    text: 'Step onto the 3 dotted RIP slots in order (1 -> 2 -> 3) to build tombstone stairs up the wall. Do NOT rest on the top bench (>4s) and avoid dying in the final spike corridor!',
  },
  roasts: [
    'Resting? In THIS economy?',
    'Wrong place to die.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncWorld(ctx);
    ctx.narrator.say(i18n.pick('DEATHS 🔒 — Dying is strictly disabled.', 'MAUT BAND 🔒 — Marna mana hai.'));
  },

  onRespawn(ctx) {
    if (!state) state = createState(ctx.attempt);
    state.attempt = ctx.attempt;
    state.benchIdleFrames = 0;
    state.cleanupTellFrames = -1;
    state.cleanupIntervalFrames = 0;
    state.cleanupWarningBox = null;

    syncWorld(ctx);
    if (state.cleanupPendingRespawnAtBench && state.act >= 2) {
      state.cleanupPendingRespawnAtBench = false;
      ctx.hero.x = tx(18.0);
      ctx.hero.y = tyFromFloor(7.2, PHYSICS.PLAYER_HEIGHT / TILE);
      ctx.hero.vx = 0;
      ctx.hero.vy = 0;
    } else {
      state.act = 1;
      ctx.hero.x = SPAWN_POS.x;
      ctx.hero.y = SPAWN_POS.y;
      ctx.hero.vx = 0;
      ctx.hero.vy = 0;
    }
  },

  update(ctx) {
    if (!state) return;
    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;
    const heroCx_t = pxToTileX(hero.x + hero.w * 0.5);
    const onWallLevel = hero.grounded && hero.y + hero.h <= tyFromFloor(7.0, 0);

    // Act I -> Act II when stepping onto the Bench atop the wall
    if (state.act === 1 && onWallLevel && heroCx_t >= 17.4 && heroCx_t < 20.6) {
      state.act = 2;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'DEATH DISABLED — REST', hi: 'MAUT BAND — AARAM KAR' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(i18n.pick('Sit back and catch your breath.', 'Thodi der aaram kar le, bhai.'));
    }

    // Act II Bench idle cleanup mechanic (4s idle -> 60f flicker -> erases highest tombstone)
    if (state.act === 2 && onWallLevel && heroCx_t >= 17.2 && heroCx_t <= 20.5 && Math.abs(hero.vx) < 8) {
      state.benchIdleFrames += 1;
      if (state.benchIdleFrames >= BENCH_IDLE_LIMIT && state.cleanupTellFrames < 0) {
        state.cleanupTellFrames = 0;
        state.cleanupWarningBox = {
          x: tx(17.4),
          y: tyFromFloor(7.2, 2.0),
          w: tw(3.1),
          h: tiles.th(2.0),
        };
        ctx.audio?.play?.('ai_ping', { volume: 0.85 });
      }
    } else if (Math.abs(hero.vx) >= 8 || heroCx_t >= 20.6) {
      state.benchIdleFrames = 0;
      state.cleanupTellFrames = -1;
      state.cleanupWarningBox = null;
    }

    if (state.cleanupTellFrames >= 0) {
      state.cleanupTellFrames += 1;
      if (state.cleanupTellFrames >= REG_TELL_FRAMES) {
        state.cleanupTellFrames = -1;
        state.cleanupWarningBox = null;
        if (state.tombstones.length > 0) {
          state.tombstones.pop();
          syncWorld(ctx);
        }
        state.cleanupPendingRespawnAtBench = false;
        ctx.triggerDeath(
          i18n.pick('Resting? In THIS economy?', 'Aaram? Is mehngai mein?'),
          'stamp_thud',
          { reason: 'cleanup_erase', cause: 'crusher' }
        );
        return;
      }
    }

    // Act III transition when entering spike corridor
    if (state.act < 3 && heroCx_t >= 20.6) {
      state.act = 3;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'DEATHS RE-ENABLED', hi: 'MAUT CHALU HO GAYI' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(i18n.pick('DEATHS RE-ENABLED! Do not slip now.', 'MAUT CHALU! Ab mat marna!'));
    }
  },

  onDeath(ctx, { reason }) {
    const hero = ctx.hero;
    const groundedNearFloor = hero && hero.y + hero.h >= FLOOR_Y - 18;
    const heroCenter = hero ? hero.x + hero.w * 0.5 : -1;

    // Grounded death inside any built slot spawns its permanent black tombstone
    if (String(reason).startsWith('slot_') || (state.act === 1 && groundedNearFloor)) {
      const slotMatch = String(reason).startsWith('slot_')
        ? Number(String(reason).replace('slot_', ''))
        : SLOTS.findIndex((s) => heroCenter >= tx(s.xT) - 10 && heroCenter <= tx(s.xT + s.wT) + 10);

      if (slotMatch >= 0 && !state.tombstones.includes(slotMatch)) {
        state.tombstones.push(slotMatch);
        state.tombstones.sort((a, b) => a - b);
        syncWorld(ctx);
        return {
          reason,
          soundKey: 'stamp_thud',
          roast: i18n.pick(`Tombstone ${slotMatch + 1}/3 raised!`, `Qabr ${slotMatch + 1}/3 khadi ho gayi!`),
        };
      }
    }

    if (reason === 'cleanup_erase') {
      return {
        reason: 'cleanup_erase',
        soundKey: 'stamp_thud',
        roast: i18n.pick('Resting? In THIS economy?', 'Aaram? Is mehngai mein?'),
      };
    }

    // Dying anywhere outside slots (Act III corridor) erases highest tombstone
    if (state.tombstones.length > 0) {
      state.tombstones.pop();
      syncWorld(ctx);
    }
    return {
      reason: 'corridor_spike',
      soundKey: 'emotional_damage',
      roast: i18n.pick('Wrong place to die.', 'Galat jagah mara, bhai.'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, FLOOR_ACT1.x, FLOOR_ACT1.w);
    // Faint dotted RIP column outlines above the 3 slots
    g.save();
    for (let i = 0; i < SLOTS.length; i++) {
      const s = SLOTS[i];
      if (state.tombstones.includes(i)) continue;
      const r = rectTiles({ x: s.xT, y: 0, w: s.wT, h: s.heightT });
      g.strokeStyle = 'rgba(17, 17, 17, 0.35)';
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.setLineDash([]);
      g.fillStyle = 'rgba(17, 17, 17, 0.48)';
      g.font = '800 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`RIP ${i + 1}`, r.x + r.w * 0.5, r.y + 18);
    }
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    // Draw solid black built tombstones
    for (const idx of state.tombstones) {
      const r = buildTombstoneRect(idx);
      const flashing =
        state.cleanupTellFrames >= 0 &&
        idx === state.tombstones[state.tombstones.length - 1] &&
        state.cleanupTellFrames % 10 < 5;
      g.save();
      g.fillStyle = flashing ? CH3_PALETTE.RED : CH3_PALETTE.INK;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = '#FFFDF8';
      g.lineWidth = 2;
      g.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      g.fillStyle = '#FFFDF8';
      g.font = '800 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('R.I.P', r.x + r.w * 0.5, r.y + 20);
      g.restore();
    }

    // Draw visible slot spike strips for unbuilt slots
    const builtSet = new Set(state.tombstones);
    for (let i = 0; i < SLOTS.length; i++) {
      if (builtSet.has(i)) continue;
      const hz = buildSlotHazard(i);
      g.save();
      g.fillStyle = CH3_PALETTE.RED;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 1.5;
      const teeth = 3;
      const twEach = hz.w / teeth;
      for (let t = 0; t < teeth; t++) {
        const sx = hz.x + t * twEach;
        g.beginPath();
        g.moveTo(sx, hz.y + hz.h);
        g.lineTo(sx + twEach * 0.5, hz.y);
        g.lineTo(sx + twEach, hz.y + hz.h);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.restore();
    }

    // Draw Bench zone sign atop the wall
    g.save();
    const bx = tx(17.8);
    const by = BENCH_TOP.y;
    g.fillStyle = '#D97706';
    g.fillRect(bx, by - 12, tw(2.4), 6);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.strokeRect(bx, by - 12, tw(2.4), 6);
    g.fillRect(bx + 6, by - 6, 4, 6);
    g.fillRect(bx + tw(2.4) - 10, by - 6, 4, 6);
    g.fillStyle = CH3_PALETTE.MUTED;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(
      i18n.pick('DEATH DISABLED — REST', 'MAUT BAND — BAITH JAA'),
      bx + tw(1.2),
      by - 18
    );
    g.restore();

    if (state.cleanupWarningBox && state.cleanupTellFrames >= 0) {
      drawRegistrationMarkTell(g, {
        ...state.cleanupWarningBox,
        frame: state.cleanupTellFrames,
        totalFrames: REG_TELL_FRAMES,
        label: i18n.pick('CLEANUP!', 'SAFAI!'),
      });
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    const isAct3 = state.act >= 3;
    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text: isAct3 ? 'DEATHS RE-ENABLED — Watch every step.' : 'Climb the wall. If you can.',
      textHi: isAct3 ? 'MAUT CHALU — Ab sambhal ke!' : 'Deewar chadh ke dikha, hero.',
      accent: isAct3 ? CH3_PALETTE.RED : CH3_PALETTE.INK,
    });

    // Top-right HUD Death Lock Status Pill (y < 55%)
    const w = 220;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = isAct3 ? CH3_PALETTE.RED : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = isAct3 ? '#FFFFFF' : CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      isAct3
        ? i18n.pick('DEATHS RE-ENABLED', 'MAUT CHALU HAI')
        : i18n.pick('DEATHS 🔒', 'MAUT 🔒'),
      x + w * 0.5,
      y + 15
    );
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.fillText(`TOMBS: ${state.tombstones.length}/3`, x + w * 0.5, y + 32);
    g.restore();

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBanner.act,
        subtitleEn: state.actBanner.en,
        subtitleHi: state.actBanner.hi,
        frame: state.actBannerFrames,
        y: 66,
      });
    }
  },

  getLevelState() {
    if (!state) return null;
    return {
      act: state.act,
      tombstones: [...state.tombstones],
      benchIdleFrames: state.benchIdleFrames,
      cleanupTellFrames: state.cleanupTellFrames,
    };
  },
};

export default levelTombLadder;
