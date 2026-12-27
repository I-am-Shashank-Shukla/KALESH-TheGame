import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { getForgivingHazardBox, rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  drawRegistrationMarkTell,
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw } = tiles;

// Enforce <= 78% jump physics budget across step perches and shortcut hops
assertJumpBudget(58 / TILE, 0);          // Floor -> Act II Step perches (1.81t)
assertJumpBudget(74 / TILE, 0);          // Floor -> Act III Seam Perch (2.31t)
assertJumpBudget(0, 1.5);                // Shortcut spike hops

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const MAIN_FLOOR = Object.freeze({
  id: 'bk_floor',
  x: 0,
  y: FLOOR_Y,
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const STEP_L = Object.freeze({
  id: 'bk_step_l',
  x: tx(7.5),
  y: FLOOR_Y - 62,
  w: tw(2.6),
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const STEP_R = Object.freeze({
  id: 'bk_step_r',
  x: tx(14.8),
  y: FLOOR_Y - 62,
  w: tw(2.6),
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const PERCH_3 = Object.freeze({
  id: 'bk_perch_3',
  x: tx(23.5),
  y: FLOOR_Y - 76, // 364px -> strictly above charging door (376..440)
  w: tw(2.2),
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

// Paper Seam barrier tall enough not to jump over until smashed twice by chasing door
const SEAM_BARRIER = Object.freeze({
  id: 'bk_seam_barrier',
  x: tx(26.2),
  y: 260,
  w: tw(0.85),
  h: FLOOR_Y - 260,
  type: 'solid',
  customRender: true,
});

const BRIBE_DOOR = Object.freeze({ x: tx(4.5), y: FLOOR_Y - 76, w: 60, h: 76 });
const SHORTCUT_1 = Object.freeze({ x: tx(11.0), y: FLOOR_Y - 22, w: tw(1.5), h: 22 });
const SHORTCUT_2 = Object.freeze({ x: tx(19.0), y: FLOOR_Y - 22, w: tw(1.5), h: 22 });

const TRUE_EXIT = Object.freeze({
  x: tx(27.8),
  y: FLOOR_Y - 62,
  w: 44,
  h: 62,
  fake: false,
  hidden: true,
  disabled: true,
});

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('bas_kar', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Bribe Door, 2=Chasing EXIT RUSH, 3=Paper Seam Smash
    bribeBounced: false,
    chaser: {
      x: tx(22.5),
      y: FLOOR_Y - 64,
      w: 46,
      h: 64,
      mode: 'parked', // 'parked' | 'rush' | 'lockon' | 'charging' | 'stunned' | 'calm'
      lockFrame: 0,
      chargeFrame: 0,
      stunFrame: 0,
      chargeDir: 1,
    },
    jukePassedDoor: false,
    seamHp: 2,
    seamBroken: false,
    shortcuts: [
      { ...SHORTCUT_1, armed: false, tellFrame: 0, active: false },
      { ...SHORTCUT_2, armed: false, tellFrame: 0, active: false },
    ],
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'EXIT RUSH', hi: 'DARWAZA PEECHE PADA HAI' },
    seedNoise: rng(),
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const plats = [{ ...MAIN_FLOOR }, { ...STEP_L }, { ...STEP_R }, { ...PERCH_3 }];
  if (!state.seamBroken) {
    plats.push({ ...SEAM_BARRIER });
  }
  lvl.platforms = plats;
}

const levelBasKar = {
  slug: 'bas_kar',
  id: 43,
  code: 'LVL 44',
  name: 'PLEASE LEAVE',
  spawn: { ...SPAWN_POS },
  platforms: [{ ...MAIN_FLOOR }, { ...STEP_L }, { ...STEP_R }, { ...PERCH_3 }, { ...SEAM_BARRIER }],
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...TRUE_EXIT },
  customRender: true,
  narratorIntro: 'Look! A big shiny win door right in front of you. Just touch it and leave.',
  narratorShame: 'Slammed straight into a fake congratulations loop.',
  narratorZeroDeath: 'You made the exit door break its own wall to let you through.',
  clearTitle: 'LVL 44 CLEARED — NO BRIBE ACCEPTED!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Touch the giant bribe door first, then sprint right and hop cleanly over the angry red EXIT door! In Act III, stand in front of the locked Paper Seam until the red lock-on hits 60 frames, then hop onto the high perch so the charging door smashes the barrier TWICE!',
    sound: 'yaad_aya',
  },
  roasts: [
    'Caught by the exit door? Wait until it calms down!',
    'Those glowing SHORTCUT spikes had a full 60-frame warning.',
    'Lure the charging door into the Paper Seam twice!',
  ],

  init(ctx) {
    state = createState(ctx.attempt || 1);
    syncPlatforms(ctx);
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt || 1);
    syncPlatforms(ctx);
    const exit = ctx.world?.exit;
    if (exit) {
      exit.disabled = true;
      exit.hidden = true;
    }
  },

  getLevelState() {
    return state
      ? {
          act: state.act,
          bribeBounced: state.bribeBounced,
          chaser: { ...state.chaser },
          jukePassedDoor: state.jukePassedDoor,
          seamHp: state.seamHp,
          seamBroken: state.seamBroken,
        }
      : null;
  },

  update(ctx, dt) {
    if (!state) state = createState(ctx.attempt || 1);
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }

    const hero = ctx.hero;
    const ch = state.chaser;

    // ── ACT I: Bribe Door Bounce ─────────────────────────────────────────────
    if (state.act === 1) {
      if (rectsOverlap(hero, BRIBE_DOOR)) {
        state.bribeBounced = true;
        hero.vx = -220;
        hero.vy = -260;
        hero.grounded = false;
        ctx.audio.play('goofy_clown_horn');
        ctx.notifyPredictionOutsmarted?.();
        ctx.narrator.say(
          i18n.pick('Just take the win and close the tab.', 'Jeet gaya bhai, ab band kar.'),
          2800
        );
        state.act = 2;
        ch.mode = 'rush';
        state.actBanner = { act: 'ACT II', en: 'EXIT RUSH', hi: 'DARWAZA PEECHE HAI' };
        state.actBannerFrames = 0;
        playActBannerAudio(ctx.audio);
      }
      return;
    }

    // ── Shortcut Spike Traps (60-frame telegraph before active) ───────────────
    for (const sc of state.shortcuts) {
      if (!sc.armed && hero.x + 120 >= sc.x) {
        sc.armed = true;
        sc.tellFrame = 0;
        ctx.audio.play('siren_ticker');
      }
      if (sc.armed && !sc.active) {
        sc.tellFrame += 1;
        if (sc.tellFrame >= REG_TELL_FRAMES) {
          sc.active = true;
          ctx.audio.play('card_slap');
        }
      }
      if (sc.active) {
        const box = getForgivingHazardBox(sc);
        if (rectsOverlap(hero, box)) {
          ctx.die(
            i18n.pick('Trusted a shortcut sign right next to spikes.', 'Shortcut board dekh ke kood gaya.'),
            'bonk',
            { reason: 'shortcut_spikes', cause: 'spike' }
          );
          return;
        }
      }
    }

    // ── ACT II: Desperate Chasing Exit Door ───────────────────────────────────
    if (state.act === 2) {
      const heroCx = hero.x + hero.w * 0.5;
      const chCx = ch.x + ch.w * 0.5;
      const dir = heroCx >= chCx ? 1 : -1;
      ch.x += dir * 130 * dt;

      if (hero.x > ch.x + ch.w + 18) {
        state.jukePassedDoor = true;
      }

      if (rectsOverlap(hero, getForgivingHazardBox({ ...ch, type: 'crush' }))) {
        ctx.die(
          i18n.pick('Caught in a fake CONGRATULATIONS win loop!', 'Nakli Jeet mein phans gaya!'),
          'title_slam_hit',
          { reason: 'forced_exit', cause: 'crusher' }
        );
        return;
      }

      if (hero.x >= tx(19.6) && state.jukePassedDoor) {
        state.act = 3;
        ch.x = Math.min(ch.x, tx(17.5));
        ch.mode = 'lockon';
        ch.lockFrame = 0;
        ch.chargeDir = 1;
        ctx.audio.play('siren_ticker');
        state.actBanner = { act: 'ACT III', en: 'PAPER SEAM SMASH', hi: 'DEEWAR TOD' };
        state.actBannerFrames = 0;
        playActBannerAudio(ctx.audio);
      }
      return;
    }

    // ── ACT III: Lure Charging Door into Paper Seam Twice ─────────────────────
    if (state.seamBroken) return;

    if (ch.mode === 'lockon') {
      ch.lockFrame += 1;
      if (ch.lockFrame === 1) {
        ctx.audio.play('ai_ping');
      }
      if (ch.lockFrame >= REG_TELL_FRAMES) {
        ch.mode = 'charging';
        ch.chargeFrame = 0;
        ch.chargeDir = 1;
        ctx.audio.play('stamp_thud');
      }
    } else if (ch.mode === 'charging') {
      ch.chargeFrame += 1;
      ch.x += ch.chargeDir * 390 * dt;

      if (rectsOverlap(hero, getForgivingHazardBox({ ...ch, type: 'crush' }))) {
        ctx.die(
          i18n.pick('Hop onto the perch before the charging door hits!', 'Charge se pehle upar perch pe kood!'),
          'title_slam_hit',
          { reason: 'forced_exit', cause: 'crusher' }
        );
        return;
      }

      if (ch.x + ch.w >= SEAM_BARRIER.x) {
        ch.x = SEAM_BARRIER.x - ch.w - 4;
        state.seamHp = Math.max(0, state.seamHp - 1);
        ctx.audio.play('stamp_thud');
        ctx.renderer?.triggerImpactPunch?.(6, 8);
        ctx.notifyPredictionOutsmarted?.();

        if (state.seamHp <= 0) {
          state.seamBroken = true;
          syncPlatforms(ctx);
          ch.mode = 'calm';
          ctx.audio.play('vault_unlock_clank');
          const exit = ctx.world.exit;
          if (exit) {
            exit.disabled = false;
            exit.hidden = false;
          }
          ctx.narrator.say(
            i18n.pick(
              'Paper seam shattered. Door cooled down — walk out peacefully.',
              'Deewar toot gayi. Darwaza thanda ho gaya — aaram se jaa.'
            ),
            2800
          );
        } else {
          ch.mode = 'stunned';
          ch.stunFrame = 0;
          ctx.narrator.say(
            i18n.pick('CRACKED 1/2! Lure it into the Paper Seam once more!', '1/2 TOOTA! Ek baar aur takra!'),
            2200
          );
        }
      }
    } else if (ch.mode === 'stunned') {
      ch.stunFrame += 1;
      ch.x = Math.max(tx(17.8), ch.x - 190 * dt);
      if (ch.stunFrame >= 52) {
        ch.mode = 'lockon';
        ch.lockFrame = 0;
        ctx.audio.play('siren_ticker');
      }
    }
  },

  draw(ctx, g) {
    drawCh3Floor(g, 0, LOGICAL_WIDTH, state.seamBroken ? 'EXIT CORRIDOR OPEN' : 'SEAM LOCKED');

    for (const p of [STEP_L, STEP_R, PERCH_3]) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(p.x + 3, p.y + 3, p.w, p.h);
      g.fillStyle = CH3_PALETTE.CARD;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.restore();
    }

    // Draw Bribe Door (rubber-stamped card in Act I -> collapsed tag afterward)
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(BRIBE_DOOR.x + 4, BRIBE_DOOR.y + 4, BRIBE_DOOR.w, BRIBE_DOOR.h);
    g.fillStyle = state.bribeBounced ? '#E5DFD0' : CH3_PALETTE.AMBER;
    g.fillRect(BRIBE_DOOR.x, BRIBE_DOOR.y, BRIBE_DOOR.w, BRIBE_DOOR.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(BRIBE_DOOR.x, BRIBE_DOOR.y, BRIBE_DOOR.w, BRIBE_DOOR.h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(state.bribeBounced ? 'JUST LEAVE.' : 'YOU WIN!', BRIBE_DOOR.x + 30, BRIBE_DOOR.y - 8);
    g.restore();

    // Draw Spiked Shortcuts
    for (const sc of state.shortcuts) {
      if (sc.armed && !sc.active) {
        drawRegistrationMarkTell(g, {
          x: sc.x,
          y: sc.y,
          w: sc.w,
          h: sc.h,
          frame: sc.tellFrame,
          totalFrames: REG_TELL_FRAMES,
          label: 'SHORTCUT?',
        });
      } else if (sc.active) {
        const cnt = 3;
        const twSpike = sc.w / cnt;
        g.save();
        g.fillStyle = CH3_PALETTE.RED;
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2;
        for (let i = 0; i < cnt; i++) {
          const sx = sc.x + i * twSpike;
          g.beginPath();
          g.moveTo(sx, FLOOR_Y);
          g.lineTo(sx + twSpike * 0.5, sc.y);
          g.lineTo(sx + twSpike, FLOOR_Y);
          g.closePath();
          g.fill();
          g.stroke();
        }
        g.restore();
      }
    }

    // Draw Paper Seam Barrier
    if (!state.seamBroken) {
      const r = SEAM_BARRIER;
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(r.x + 3, r.y + 3, r.w, r.h);
      g.fillStyle = state.seamHp === 1 ? '#57534E' : '#1F2937';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = CH3_PALETTE.RED;
      g.lineWidth = 2.5;
      g.strokeRect(r.x, r.y, r.w, r.h);
      if (state.seamHp === 1) {
        g.strokeStyle = CH3_PALETTE.AMBER;
        g.beginPath();
        g.moveTo(r.x + 2, r.y + 40);
        g.lineTo(r.x + r.w - 2, r.y + 92);
        g.lineTo(r.x + 4, r.y + 152);
        g.stroke();
      }
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`SEAM ${state.seamHp}/2`, r.x + r.w * 0.5, r.y - 8);
      g.restore();
    }

    // Draw Chasing / Charging FINISH Door (until calm exit takes over)
    if (!state.seamBroken && state.act >= 2) {
      const ch = state.chaser;
      if (ch.mode === 'lockon') {
        drawRegistrationMarkTell(g, {
          x: ch.x,
          y: ch.y,
          w: SEAM_BARRIER.x - ch.x,
          h: ch.h,
          frame: ch.lockFrame,
          totalFrames: REG_TELL_FRAMES,
          label: 'LOCKED ON — HOP TO PERCH!',
        });
      }
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(ch.x + 4, ch.y + 4, ch.w, ch.h);
      g.fillStyle = ch.mode === 'stunned' ? CH3_PALETTE.AMBER : CH3_PALETTE.RED;
      g.fillRect(ch.x, ch.y, ch.w, ch.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(ch.x, ch.y, ch.w, ch.h);
      g.fillStyle = CH3_PALETTE.CARD;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(ch.mode === 'stunned' ? 'STUNNED' : 'EXIT!', ch.x + ch.w * 0.5, ch.y + 24);
      g.fillText('RUSH', ch.x + ch.w * 0.5, ch.y + 40);
      g.restore();
    }

    // Fake "EXIT THIS WAY" top-55% detour sign during Act II
    if (state.act === 2) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(540, 68, 224, 28);
      g.fillStyle = CH3_PALETTE.AMBER;
      g.font = '800 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('EXIT THIS WAY →→→ (TRUST)', 652, 86);
      g.restore();
    }

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 444,
      h: 44,
      text:
        state.act === 1
          ? 'Congrats! You won! Take this door and leave!'
          : state.act === 2
            ? 'JUST STAND STILL AND LET ME DECLARE YOU WINNER!'
            : 'STOP DODGING INTO THE PAPER SEAM!',
      textHi:
        state.act === 1
          ? 'Jeet gaya! Ab ye darwaza le aur nikal!'
          : state.act === 2
            ? 'RUK JAA BHAI, NAKLI JEET LE LE!'
            : 'SEAM PE MAT CHAKMA DE!',
    });

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBanner.act,
        subtitleEn: state.actBanner.en,
        subtitleHi: state.actBanner.hi,
        frame: state.actBannerFrames,
      });
    }
  },
};

export default levelBasKar;
