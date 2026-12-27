import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawOvermindBanner } from './chapter3Common.js';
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

// Enforce <= 78% jump physics budget on Act II step & drop
assertJumpBudget(1.5, 0.8); // Safe step up onto Act II Front Ledger

const SPAWN_POS = Object.freeze({
  x: tx(4.6),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

// Pre-authored structural paper segments (zero per-pixel getImageData)
// Act I Front Ink: Left bridge (0..4.5t erased into void) + Demo Barrier Wall (7.6t)
const ACT1_FRONT_FLOOR_L = Object.freeze({
  id: 'md_a1_fl_l',
  x: tx(0),
  y: FLOOR_Y,
  w: tw(4.3),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const ACT1_UNDER_FLOOR = Object.freeze({
  id: 'md_a1_under',
  x: tx(4.3),
  y: FLOOR_Y,
  w: tw(9.8), // spans up to 14.1t cleanly
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const ACT1_DEMO_WALL = Object.freeze({
  id: 'md_demo_wall',
  x: tx(7.6),
  y: FLOOR_Y - 96,
  w: 24,
  h: 96,
  type: 'solid',
  customRender: true,
});

// Act II Front vs Revealed Emerald Underlayer
const ACT2_STEP = Object.freeze({
  id: 'md_a2_step',
  x: tx(11.0),
  y: FLOOR_Y - 48,
  w: tw(1.8),
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const ACT2_FRONT_LEDGER_L = Object.freeze({
  id: 'md_a2_fl_l',
  x: tx(11.5),
  y: FLOOR_Y - 96,
  w: tw(6.0), // 11.5..17.5t: wiped away by Act II Eraser to expose gap down to emerald underlayer
  h: 18,
  type: 'solid',
  customRender: true,
});

const ACT2_FRONT_LEDGER_R = Object.freeze({
  id: 'md_a2_fl_r',
  x: tx(17.5),
  y: FLOOR_Y - 96,
  w: tw(3.0), // 17.5..20.5t: dead end holding Guddu before backing into erased emerald zone
  h: 18,
  type: 'solid',
  customRender: true,
});

const ACT2_DEAD_WALL = Object.freeze({
  id: 'md_a2_deadwall',
  x: tx(20.5),
  y: FLOOR_Y - 196,
  w: 26,
  h: 120, // Stops at FLOOR_Y - 76 so hero walks freely beneath on emerald underlayer!
  type: 'solid',
  customRender: true,
});

const ACT2_UNDER_FLOOR = Object.freeze({
  id: 'md_a2_under',
  x: tx(14.1),
  y: FLOOR_Y,
  w: tw(8.4), // 14.1..22.5t: emerald dotted second drawing revealed when erased
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

// Act III Arena + 3 Exit Chains
const ACT3_FLOOR = Object.freeze({
  id: 'md_a3_floor',
  x: tx(21.4),
  y: FLOOR_Y,
  w: tw(8.6),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const EXIT_PLATFORM_REST_Y = FLOOR_Y - 22;
const EXIT_PLATFORM_SUSPEND_Y = 236;
const EXIT_PLATFORM_RECT = Object.freeze({ x: tx(22.6), w: tw(6.4), h: 18 });
const CHAINS_DEF = Object.freeze([
  { id: 0, x: 742, yTop: 108, w: 12 },
  { id: 1, x: 814, yTop: 108, w: 12 },
  { id: 2, x: 886, yTop: 108, w: 12 },
]);

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('mita_de', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Demo Eraser, 2=Emerald Underlayer, 3=Bait 3 Exit Chains
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'STEP INTO ERASED SPACE', hi: 'MITAYI JAGAH DEKH' },
    act1Phase: 'wait', // 'wait' -> 'warn' -> 'sweep' -> 'done'
    act1Timer: 0,
    act1LeftErased: false,
    demoWallErased: false,
    act2Phase: 'idle', // 'idle' -> 'warn' -> 'sweep' -> 'under_revealed'
    act2Timer: 0,
    act2LeftErased: false,
    underRevealed: false,
    // Act III Eraser Lock-on state machine
    act3Phase: 'idle', // 'idle' -> 'telegraph' -> 'sweep' -> 'dropped'
    act3Timer: 0,
    targetX: 742,
    eraser: { active: false, x: -90, y: FLOOR_Y - 90, w: 66, h: 90 },
    chainsSevered: [false, false, false],
    exitPlatY: EXIT_PLATFORM_SUSPEND_Y,
    exitDropped: false,
    seedSpeck: rng(),
  };
}

function getExitDoorRect() {
  return {
    x: tx(27.6),
    y: state.exitPlatY - 62,
    w: 42,
    h: 62,
    fake: false,
    hidden: false,
    disabled: !state.exitDropped,
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const list = [];
  if (!state.act1LeftErased) list.push({ ...ACT1_FRONT_FLOOR_L });
  list.push({ ...ACT1_UNDER_FLOOR });
  if (!state.demoWallErased) list.push({ ...ACT1_DEMO_WALL });

  if (state.act >= 2 || true) {
    list.push({ ...ACT2_STEP });
    if (!state.act2LeftErased) list.push({ ...ACT2_FRONT_LEDGER_L });
    list.push({ ...ACT2_FRONT_LEDGER_R });
    list.push({ ...ACT2_DEAD_WALL });
    if (state.underRevealed || state.act >= 2) {
      list.push({ ...ACT2_UNDER_FLOOR });
    }
  }

  list.push({ ...ACT3_FLOOR });
  list.push({
    id: 'md_exit_plat',
    x: EXIT_PLATFORM_RECT.x,
    y: state.exitPlatY,
    w: EXIT_PLATFORM_RECT.w,
    h: EXIT_PLATFORM_RECT.h,
    type: 'solid',
    oneWay: true,
    passThrough: true,
    customRender: true,
  });

  lvl.platforms = list;
  lvl.hazards = [];
  lvl.exit = getExitDoorRect();
}

const levelMitaDe = {
  id: 38,
  slot: 38,
  slug: 'mita_de',
  code: 'LVL 39',
  name: 'THE ERASER',
  narratorIntro: 'Watch the black ink vanish into bare paper.',
  narratorShame: 'Trust erased front ink or dodge late — the Eraser keeps neither.',
  narratorZeroDeath: 'Walked the emerald underlayer and turned my own Eraser on the chains!',
  clearTitle: 'LVL 39 CLEARED — ERASED THE TRAP!',
  spawn: { ...SPAWN_POS },
  exit: { x: tx(27.6), y: EXIT_PLATFORM_SUSPEND_Y - 62, w: 42, h: 62, disabled: true },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'ai_ping',
    buttonLabel: 'CLUE? 🤡',
    text: 'Wait safely for the Act I Eraser to erase the black demo wall. In Act II climb to the right dead-end ledge, let the Eraser wipe behind you to expose the emerald underlayer, then drop down and walk under! In Act III stand under each of the 3 Exit chains, wait for the red target lock, dodge aside, and let the Eraser cut all 3 chains!',
  },
  roasts: [
    'STOP HELPING YOURSELF.',
    'That floor was deleted two seconds ago.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.narrator.say(i18n.pick('Wait—watch what the Eraser deletes.', 'Ruk ke dekh Eraser kya mitaata hai.'));
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  update(ctx, dt) {
    if (!state) return;
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;
    const heroCx = hero.x + hero.w * 0.5;

    // ── ACT I: 60f warning band -> Eraser wipes 0..4.3t front floor & arcs through Demo Wall (7.6t)
    if (state.act === 1) {
      state.act1Timer += 1;
      if (state.act1Phase === 'wait' && state.act1Timer >= 20) {
        state.act1Phase = 'warn';
        state.act1Timer = 0;
        ctx.audio?.playSynthBlip?.(540, 120);
      } else if (state.act1Phase === 'warn' && state.act1Timer >= REG_TELL_FRAMES) {
        state.act1Phase = 'sweep';
        state.act1Timer = 0;
        state.eraser.active = true;
        state.eraser.x = -70;
        state.eraser.y = FLOOR_Y - 82;
        ctx.audio?.playSynthSweep?.(480, 180, 260);
      } else if (state.act1Phase === 'sweep') {
        state.eraser.x += 280 * dt;
        // Wipe left floor 0..4.3t behind spawn
        if (!state.act1LeftErased && state.eraser.x >= tx(3.4)) {
          state.act1LeftErased = true;
          ctx.audio?.play?.('phys_ink_crack', { volume: 0.75 });
          syncPlatforms(ctx);
        }
        // Hop cleanly overhead BEFORE leading edge reaches spawn pocket (4.4..6.9t) then slam DEMO_WALL
        if (state.eraser.x + state.eraser.w >= tx(3.9) && state.eraser.x <= tx(6.8)) {
          state.eraser.y = FLOOR_Y - 160;
        } else {
          state.eraser.y = FLOOR_Y - 94;
        }
        if (!state.demoWallErased && state.eraser.x + state.eraser.w >= ACT1_DEMO_WALL.x) {
          state.demoWallErased = true;
          ctx.audio?.play?.('card_slap', { volume: 0.9 });
          ctx.narrator.say(i18n.pick('Barrier erased! Walk right through!', 'Deewar mit gayi! Seedha nikal!'));
          syncPlatforms(ctx);
        }
        if (state.eraser.x > tx(10.0)) {
          state.act1Phase = 'done';
          state.eraser.active = false;
        }
      }
    }

    // ── Transition Act I -> Act II
    if (state.act === 1 && hero.x >= tx(11.6)) {
      state.act = 2;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'STEP INTO ERASED SPACE', hi: 'MITAYI JAGAH DEKH' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('Dead end ahead! Climb up and let the Eraser reveal the underside.', 'Aage band hai! Upar chadh ke neeche ka rasta khulwa!')
      );
    }

    // ── ACT II: Stepping onto right dead-end ledger triggers 60f warn -> wipes 11.5..17.5t & reveals emerald underlayer
    if (state.act === 2) {
      if (state.act2Phase === 'idle' && hero.x >= tx(17.6) && hero.y <= FLOOR_Y - 96) {
        state.act2Phase = 'warn';
        state.act2Timer = 0;
        ctx.audio?.playSynthBlip?.(620, 120);
      } else if (state.act2Phase === 'warn') {
        state.act2Timer += 1;
        if (state.act2Timer >= REG_TELL_FRAMES) {
          state.act2Phase = 'sweep';
          state.act2Timer = 0;
          state.eraser.active = true;
          state.eraser.x = tx(10.8);
          state.eraser.y = FLOOR_Y - 120;
          ctx.audio?.playSynthSweep?.(520, 200, 260);
        }
      } else if (state.act2Phase === 'sweep') {
        state.eraser.x += 280 * dt;
        if (!state.act2LeftErased && state.eraser.x + state.eraser.w >= tx(16.2)) {
          state.act2LeftErased = true;
          state.underRevealed = true;
          ctx.audio?.play?.('marks_ding', { volume: 0.85 });
          ctx.narrator.say(
            i18n.pick('Step BACK left onto the emerald underlayer!', 'Peeche emerald floor pe kood ke neeche se nikal!')
          );
          syncPlatforms(ctx);
        }
        if (state.eraser.x + state.eraser.w >= tx(17.2)) {
          state.act2LeftErased = true;
          state.underRevealed = true;
          state.act2Phase = 'under_revealed';
          state.eraser.active = false;
          syncPlatforms(ctx);
        }
      }
    }

    // ── Transition Act II -> Act III (pass under DEAD_WALL into 21.8t+)
    if (state.act === 2 && hero.x >= tx(21.8)) {
      state.act = 3;
      state.act3Phase = 'idle';
      state.act3Timer = 0;
      state.eraser.active = false;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'WEAPONIZE THE ERASER', hi: 'ERASER KO APNA HATHIYAR BANA' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('STOP HELPING YOURSELF.', 'Mera eraser hai woh — chains mat katwa!')
      );
    }

    // ── ACT III: Locked Prediction Sweep targeting Guddu -> severs all 3 exit chains!
    if (state.act === 3 && !state.exitDropped) {
      const chainsRemaining = state.chainsSevered.some((s) => !s);
      if (chainsRemaining) {
        if (state.act3Phase === 'idle') {
          state.act3Timer += 1;
          if (state.act3Timer >= 24) {
            state.act3Phase = 'telegraph';
            state.act3Timer = 0;
            state.targetX = Math.max(tx(22.2), Math.min(tx(29.2), Math.round(heroCx)));
            state.eraser.active = true;
            state.eraser.x = state.targetX - state.eraser.w * 0.5;
            state.eraser.y = 86;
            ctx.audio?.play?.('ai_ping', { volume: 0.8 });
          }
        } else if (state.act3Phase === 'telegraph') {
          state.act3Timer += 1;
          if (state.act3Timer >= REG_TELL_FRAMES) {
            state.act3Phase = 'sweep';
            state.act3Timer = 0;
            ctx.audio?.playSynthSweep?.(640, 140, 220);
          }
        } else if (state.act3Phase === 'sweep') {
          state.eraser.y += 1200 * dt;
          // Analytic collision against each intact exit chain
          for (let i = 0; i < CHAINS_DEF.length; i++) {
            if (!state.chainsSevered[i] && Math.abs(CHAINS_DEF[i].x - state.targetX) <= 36 && state.eraser.y >= 220) {
              state.chainsSevered[i] = true;
              ctx.audio?.play?.('phys_ink_crack', { volume: 0.9 });
              ctx.audio?.play?.('marks_ding', { volume: 0.75 });
            }
          }
          if (state.eraser.y >= FLOOR_Y) {
            state.eraser.active = false;
            state.act3Phase = 'idle';
            state.act3Timer = 0;
            if (state.chainsSevered.every(Boolean)) {
              state.act3Phase = 'dropped';
              ctx.narrator.say(i18n.pick('All 3 chains cut! Exit dropped!', 'Teeno chains kat gayi! Exit neeche aa gaya!'));
            }
          }
        }
      }

      if (state.chainsSevered.every(Boolean) && !state.exitDropped) {
        state.exitPlatY = Math.min(EXIT_PLATFORM_REST_Y, state.exitPlatY + 340 * dt);
        if (state.exitPlatY >= EXIT_PLATFORM_REST_Y) {
          state.exitPlatY = EXIT_PLATFORM_REST_Y;
          state.exitDropped = true;
          ctx.audio?.play?.('stamp_thud', { volume: 0.95 });
        }
        syncPlatforms(ctx);
      }
    }

    // Analytic Eraser contact check
    if (state.eraser.active) {
      const eBox = {
        x: state.eraser.x + 6,
        y: state.eraser.y + 6,
        w: state.eraser.w - 12,
        h: state.eraser.h - 10,
      };
      if (rectsOverlap(hero, eBox)) {
        ctx.triggerDeath(
          i18n.pick('Erased into blank cream paper!', 'Paper pe se hi mita diya!'),
          'emotional_damage',
          { reason: 'eraser_contact', cause: 'crusher' }
        );
        return;
      }
    }

    // Falling into erased void -> front_layer_fall
    if (hero.y > FLOOR_Y + 46) {
      ctx.triggerDeath(
        i18n.pick('That black ink floor is gone!', 'Woh purana ink floor mit chuka hai!'),
        'faaah',
        { reason: 'front_layer_fall', cause: 'pit' }
      );
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    return {
      reason: reason || 'eraser_contact',
      soundKey: reason === 'front_layer_fall' ? 'faaah' : 'emotional_damage',
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    // Draw subtle void chasm label where erased ink disappears
    g.save();
    g.fillStyle = 'rgba(17, 17, 17, 0.25)';
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('VOID // ERASED PAPER', tx(2.1), FLOOR_Y + 34);
    g.fillText('VOID // READ EMERALD MARKS', tx(12.2), FLOOR_Y + 34);
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    const drawSolidInk = (r) => {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = '#FFFDF8';
      g.lineWidth = 1.5;
      g.strokeRect(r.x + 1.5, r.y + 1.5, Math.max(2, r.w - 3), Math.max(2, r.h - 3));
      g.restore();
    };

    const drawEmeraldUnder = (r) => {
      g.save();
      g.fillStyle = '#ECFDF5';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = CH3_PALETTE.EMERALD;
      g.lineWidth = 3;
      g.setLineDash([7, 5]);
      g.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3);
      g.setLineDash([]);
      // Emerald registration alignment ticks
      g.fillStyle = CH3_PALETTE.EMERALD_DARK;
      for (let rx = r.x + 16; rx < r.x + r.w - 8; rx += 42) {
        g.fillRect(rx - 4, r.y + 7, 8, 2);
        g.fillRect(rx - 1, r.y + 4, 2, 8);
      }
      g.restore();
    };

    // Act I
    if (!state.act1LeftErased) drawSolidInk(ACT1_FRONT_FLOOR_L);
    drawEmeraldUnder(ACT1_UNDER_FLOOR);
    if (!state.demoWallErased) {
      drawSolidInk(ACT1_DEMO_WALL);
    }

    // Act II
    g.save();
    g.fillStyle = CH3_PALETTE.CARD;
    g.fillRect(ACT2_STEP.x, ACT2_STEP.y, ACT2_STEP.w, ACT2_STEP.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(ACT2_STEP.x, ACT2_STEP.y, ACT2_STEP.w, ACT2_STEP.h);
    g.restore();

    if (!state.act2LeftErased) {
      drawSolidInk(ACT2_FRONT_LEDGER_L);
    }
    drawSolidInk(ACT2_FRONT_LEDGER_R);
    drawSolidInk(ACT2_DEAD_WALL);
    drawEmeraldUnder(ACT2_UNDER_FLOOR);

    // Act III Floor & suspended Exit platform + chains
    drawSolidInk(ACT3_FLOOR);

    for (let i = 0; i < CHAINS_DEF.length; i++) {
      const c = CHAINS_DEF[i];
      const cut = state.chainsSevered[i];
      g.save();
      if (!cut) {
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 5;
        g.setLineDash([7, 4]);
        g.beginPath();
        g.moveTo(c.x, c.yTop);
        g.lineTo(c.x, state.exitPlatY);
        g.stroke();
        // Faint bait guide to floor
        g.strokeStyle = 'rgba(240, 68, 56, 0.28)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(c.x, state.exitPlatY + 18);
        g.lineTo(c.x, FLOOR_Y);
        g.stroke();
        g.setLineDash([]);
      } else {
        g.strokeStyle = CH3_PALETTE.EMERALD;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(c.x, c.yTop);
        g.lineTo(c.x, c.yTop + 26);
        g.stroke();
      }
      g.restore();
    }

    drawEmeraldUnder({
      x: EXIT_PLATFORM_RECT.x,
      y: state.exitPlatY,
      w: EXIT_PLATFORM_RECT.w,
      h: EXIT_PLATFORM_RECT.h,
    });

    // Act I / II / III 60-frame Warning Bands
    if (state.act === 1 && state.act1Phase === 'warn') {
      drawRegistrationMarkTell(g, {
        x: 0,
        y: FLOOR_Y - 104,
        w: tx(9.0),
        h: 108,
        frame: state.act1Timer,
        totalFrames: REG_TELL_FRAMES,
        label: 'ERASER INCOMING!',
      });
    }
    if (state.act === 2 && state.act2Phase === 'warn') {
      drawRegistrationMarkTell(g, {
        x: tx(11.3),
        y: FLOOR_Y - 120,
        w: tx(6.2),
        h: 44,
        frame: state.act2Timer,
        totalFrames: REG_TELL_FRAMES,
        label: 'ERASING INK!',
      });
    }
    if (state.act === 3 && state.act3Phase === 'telegraph') {
      drawRegistrationMarkTell(g, {
        x: state.targetX - 28,
        y: 120,
        w: 56,
        h: FLOOR_Y - 120,
        frame: state.act3Timer,
        totalFrames: REG_TELL_FRAMES,
        label: 'LOCKED TARGET!',
      });
    }

    // Paper-Ink Pink/Red Eraser Block
    if (state.eraser.active) {
      const er = state.eraser;
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(er.x + 4, er.y + 4, er.w, er.h);
      g.fillStyle = '#FECDD3';
      g.fillRect(er.x, er.y, er.w, er.h);
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(er.x, er.y, er.w, 16);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(er.x, er.y, er.w, er.h);
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('ERASER', er.x + er.w * 0.5, er.y + er.h * 0.58);
      g.restore();
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    const cutCount = state.chainsSevered.filter(Boolean).length;
    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text:
        state.act === 1
          ? 'Watch the front ink vanish before walking!'
          : state.act === 2
            ? 'Erased ink exposes the emerald underlayer.'
            : `STOP HELPING YOURSELF. (${cutCount}/3 chains cut)`,
      textHi:
        state.act === 1
          ? 'Pehle ink mitne de, phir aage chal!'
          : state.act === 2
            ? 'Mitne ke baad emerald rasta dikhega.'
            : `Mera eraser hai woh! (${cutCount}/3 chains kati)`,
      accent: state.act === 3 ? CH3_PALETTE.RED : CH3_PALETTE.INK,
    });

    // Top-right Chains Counter Badge (strictly y < 55%)
    const w = 186;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = cutCount >= 3 ? '#ECFDF5' : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`ACT ${state.act} // ERASER`, x + w * 0.5, y + 15);
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.fillStyle = cutCount >= 3 ? CH3_PALETTE.EMERALD_DARK : CH3_PALETTE.RED;
    g.fillText(`CHAINS CUT: ${cutCount}/3`, x + w * 0.5, y + 32);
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
      act1Phase: state.act1Phase,
      demoWallErased: state.demoWallErased,
      act2Phase: state.act2Phase,
      underRevealed: state.underRevealed,
      act3Phase: state.act3Phase,
      chainsSevered: [...state.chainsSevered],
      exitDropped: state.exitDropped,
      eraserX: Math.round(state.eraser.x),
      eraserY: Math.round(state.eraser.y),
      eraserActive: state.eraser.active,
    };
  },
};

export default levelMitaDe;
