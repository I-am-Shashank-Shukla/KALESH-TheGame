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
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw } = tiles;

// Enforce <= 78% jump physics budget on optional step/dodge hops
assertJumpBudget(0, 2.5);
assertJumpBudget(1.5, 0);

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const MAIN_FLOOR = Object.freeze({
  id: 'gs_floor',
  x: 0,
  y: FLOOR_Y,
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

// Barriers exceed jump apex (`y = 260`, `h = 212` -> top well above peak feet `355`)
const WALL_1 = Object.freeze({ id: 'gs_wall_1', x: tx(7.0), y: 260, w: tw(0.8), h: FLOOR_Y - 260, type: 'solid', customRender: true });
const WALL_2 = Object.freeze({ id: 'gs_wall_2', x: tx(17.6), y: 260, w: tw(0.9), h: FLOOR_Y - 260, type: 'solid', customRender: true });
const WALL_3A = Object.freeze({ id: 'gs_wall_3a', x: tx(22.6), y: 260, w: tw(0.8), h: FLOOR_Y - 260, type: 'solid', customRender: true });
const WALL_3B = Object.freeze({ id: 'gs_wall_3b', x: tx(27.0), y: 260, w: tw(0.8), h: FLOOR_Y - 260, type: 'solid', customRender: true });

const ZONE_1 = Object.freeze({ x: tx(4.6), w: tw(2.2), punchX: tx(4.6), punchW: tw(2.75), safeLeftX: tx(4.3) });
const ZONE_2 = Object.freeze({ x: tx(14.8), w: tw(2.6), punchX: tx(14.8), punchW: tw(3.15), safeLeftX: tx(14.4) });
const ZONE_3A = Object.freeze({ x: tx(19.9), w: tw(2.5), punchX: tx(19.9), punchW: tw(3.05), safeLeftX: tx(19.5) });
const ZONE_3B = Object.freeze({ x: tx(24.4), w: tw(2.4), punchX: tx(24.4), punchW: tw(2.95), safeLeftX: tx(24.0) });

const EXIT_DOOR = Object.freeze({
  x: tx(28.3),
  y: FLOOR_Y - 62,
  w: 42,
  h: 62,
  fake: false,
  hidden: false,
  disabled: false,
});

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('galat_sikha', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Calibration, 2=Shielded Wall, 3=Double-Bluff
    stage: 'act1', // 'act1' | 'act2' | 'act3a' | 'act3b' | 'done'
    beats: 0,
    insideZonePrev: false,
    wasGrounded: true,
    confidence: 0,
    punchState: 'idle', // 'idle' | 'telegraph' | 'slam' | 'retract'
    punchFrame: 0,
    punchBox: null,
    wallsBroken: { w1: false, w2: false, w3a: false, w3b: false },
    currentZoneBaitDir: 'right',
    lastBaitDir: null,
    repeatWarnState: 'idle', // 'idle' | 'telegraph' | 'sweep'
    repeatWarnFrame: 0,
    sameDirCount: 0,
    narratorMsg: null,
    narratorTimer: 0,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'THE SHIELDED WALL', hi: 'MAJBOOT DEEWAR' },
    seedNoise: rng(),
  };
}

function getActiveConfig() {
  if (state.stage === 'act1') {
    return { zone: ZONE_1, wallKey: 'w1', wall: WALL_1 };
  }
  if (state.stage === 'act2') {
    return { zone: ZONE_2, wallKey: 'w2', wall: WALL_2 };
  }
  if (state.stage === 'act3a') {
    return { zone: ZONE_3A, wallKey: 'w3a', wall: WALL_3A };
  }
  if (state.stage === 'act3b') {
    return { zone: ZONE_3B, wallKey: 'w3b', wall: WALL_3B };
  }
  return null;
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const plats = [{ ...MAIN_FLOOR }];
  if (!state.wallsBroken.w1) plats.push({ ...WALL_1 });
  if (!state.wallsBroken.w2) plats.push({ ...WALL_2 });
  if (!state.wallsBroken.w3a) plats.push({ ...WALL_3A });
  if (!state.wallsBroken.w3b) plats.push({ ...WALL_3B });
  lvl.platforms = plats;
}

function triggerActBanner(act, en, hi, ctx) {
  state.actBanner = { act, en, hi };
  state.actBannerFrames = 0;
  playActBannerAudio(ctx.audio);
}

function startPunch(zone, ctx) {
  state.punchState = 'telegraph';
  state.punchFrame = 0;
  state.punchBox = { x: zone.punchX, y: 268, w: zone.punchW, h: FLOOR_Y - 268 };
  ctx.audio.play('ai_ping');
  ctx.audio.play('siren_ticker');
}

const levelGalatSikha = {
  slug: 'galat_sikha',
  id: 41,
  code: 'LVL 42',
  name: 'TRAIN THE ENEMY',
  spawn: { ...SPAWN_POS },
  platforms: [{ ...MAIN_FLOOR }, { ...WALL_1 }, { ...WALL_2 }, { ...WALL_3A }, { ...WALL_3B }],
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...EXIT_DOOR },
  customRender: true,
  narratorIntro: 'Jump cleanly onto the target lane so OVERMIND locks onto your pattern.',
  narratorShame: 'OVERMIND learned your favorite landing spot.',
  narratorZeroDeath: 'You taught the machine to wreck its own walls.',
  clearTitle: 'LVL 42 CLEARED — PATTERN WEAPONIZED!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Jump/land 3 times in each dotted zone to charge Prediction Confidence to 100%, then dodge left during the 60-frame red warning so the punch smashes the barrier! In Act III, approach the final zone from the OPPOSITE side (step past it & turn left) before baiting.',
    sound: 'yaad_aya',
  },
  roasts: [
    'You trained the punch... and then stood inside it.',
    'Same bait direction twice? OVERMIND read that in 4 frames.',
    'Wait for 100% lock, then step out cleanly!',
  ],

  init(ctx) {
    state = createState(ctx.attempt || 1);
    syncPlatforms(ctx);
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt || 1);
    syncPlatforms(ctx);
  },

  getLevelState() {
    return state
      ? {
          act: state.act,
          stage: state.stage,
          beats: state.beats,
          confidence: state.confidence,
          punchState: state.punchState,
          punchFrame: state.punchFrame,
          wallsBroken: { ...state.wallsBroken },
          lastBaitDir: state.lastBaitDir,
          repeatWarnState: state.repeatWarnState,
          repeatWarnFrame: state.repeatWarnFrame,
        }
      : null;
  },

  update(ctx) {
    if (!state) state = createState(ctx.attempt || 1);
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }
    if (state.narratorTimer > 0) {
      state.narratorTimer -= 1;
      if (state.narratorTimer === 0) state.narratorMsg = null;
    }

    const hero = ctx.hero;
    const heroCx = hero.x + hero.w * 0.5;
    const cfg = getActiveConfig();
    const groundedNow = Boolean(hero.grounded);

    // Handle active Adaptive Counter-Sweep in Act III Wall B
    if (state.repeatWarnState === 'telegraph') {
      state.repeatWarnFrame += 1;
      if (state.repeatWarnFrame >= REG_TELL_FRAMES) {
        state.repeatWarnState = 'sweep';
        state.repeatWarnFrame = 0;
        ctx.audio.play('crt_glitch');
      }
    } else if (state.repeatWarnState === 'sweep') {
      state.repeatWarnFrame += 1;
      const sweepBox = { x: tx(23.2), y: FLOOR_Y - 120, w: tw(3.8), h: 120 };
      if (rectsOverlap(hero, sweepBox)) {
        ctx.die(
          i18n.pick(
            'Same bait direction twice! OVERMIND countered cleanly.',
            'Ek hi side se do baar bait? OVERMIND ne pakad liya.'
          ),
          'stamp_thud',
          { reason: 'bait_repeat_sweep', cause: 'crusher' }
        );
        return;
      }
      if (state.repeatWarnFrame >= 30) {
        state.repeatWarnState = 'idle';
        state.repeatWarnFrame = 0;
        state.beats = 0;
        state.confidence = 0;
        state.sameDirCount = 0;
      }
    }

    // Handle Mechanical Red Punch State Machine (60-frame tell -> slam -> wall shatter)
    if (state.punchState === 'telegraph') {
      state.punchFrame += 1;
      if (state.punchFrame >= REG_TELL_FRAMES) {
        state.punchState = 'slam';
        state.punchFrame = 0;
        ctx.audio.play('stamp_thud');
        ctx.renderer?.triggerImpactPunch?.(5, 7);
      }
    } else if (state.punchState === 'slam') {
      state.punchFrame += 1;
      const hitHero = state.punchBox && rectsOverlap(hero, state.punchBox);
      if (hitHero) {
        ctx.die(
          i18n.pick(
            'Trained the enemy fist straight onto your own head.',
            'Dushman ko sikhaya aur khud hi neeche aa gaya!'
          ),
          'bonk',
          { reason: 'trained_punch', cause: 'crusher' }
        );
        return;
      }
      if (state.punchFrame === 4 && cfg && !state.wallsBroken[cfg.wallKey]) {
        state.wallsBroken[cfg.wallKey] = true;
        syncPlatforms(ctx);
        ctx.audio.play('vault_unlock_clank');
        ctx.notifyPredictionOutsmarted?.();

        if (state.stage === 'act1') {
          state.act = 2;
          state.stage = 'act2';
          triggerActBanner('ACT II', 'THE SHIELDED WALL', 'MAJBOOT DEEWAR', ctx);
        } else if (state.stage === 'act2') {
          state.act = 3;
          state.stage = 'act3a';
          state.narratorMsg = {
            en: 'WAIT. YOU DID THAT ON PURPOSE.',
            hi: 'Ruk. Tune jaan-bujh ke kiya.',
          };
          state.narratorTimer = 210;
          ctx.narrator.say(i18n.pick(state.narratorMsg.en, state.narratorMsg.hi), 2600);
          triggerActBanner('ACT III', 'DOUBLE-BLUFF', 'DOOSRI CHAAL', ctx);
        } else if (state.stage === 'act3a') {
          state.lastBaitDir = state.currentZoneBaitDir || 'right';
          state.stage = 'act3b';
        } else if (state.stage === 'act3b') {
          state.stage = 'done';
        }
      }
      if (state.punchFrame >= 24) {
        state.punchState = 'retract';
        state.punchFrame = 0;
      }
    } else if (state.punchState === 'retract') {
      state.punchFrame += 1;
      if (state.punchFrame >= 16) {
        state.punchState = 'idle';
        state.punchFrame = 0;
        state.punchBox = null;
        state.beats = 0;
        state.confidence = 0;
        state.insideZonePrev = false;
      }
    } else if (cfg && state.repeatWarnState === 'idle') {
      // Bait / Habit Training Detection inside active zone
      const z = cfg.zone;
      const inZone = heroCx >= z.x && heroCx <= z.x + z.w;
      const landedInZone = inZone && groundedNow && !state.wasGrounded;
      const enteredZone = inZone && !state.insideZonePrev && groundedNow;

      if (landedInZone || enteredZone) {
        const approachDir = hero.facing < 0 || ctx.input.left ? 'left' : 'right';
        if (state.stage === 'act3b' && state.lastBaitDir && approachDir === state.lastBaitDir) {
          state.sameDirCount += 1;
          if (state.sameDirCount >= 2) {
            state.repeatWarnState = 'telegraph';
            state.repeatWarnFrame = 0;
            ctx.audio.play('siren_ticker');
            ctx.narrator.say(
              i18n.pick(
                'SAME SIDE TWICE? LEARNED THAT TOO.',
                'EK HI SIDE DO BAAR? YE BHI SEEKH LIYA.'
              ),
              2200
            );
            state.wasGrounded = groundedNow;
            state.insideZonePrev = inZone;
            return;
          }
        } else if (state.stage === 'act3b') {
          state.sameDirCount = 0;
        }

        state.currentZoneBaitDir = approachDir;
        state.beats = Math.min(3, state.beats + 1);
        state.confidence = state.beats === 1 ? 34 : state.beats === 2 ? 67 : 100;
        ctx.audio.play('ai_ping');
        if (state.beats >= 3) {
          startPunch(z, ctx);
        }
      }
      state.insideZonePrev = inZone;
    }

    state.wasGrounded = groundedNow;
  },

  draw(ctx, g) {
    void ctx;
    drawCh3Floor(g, 0, LOGICAL_WIDTH, 'BEHAVIORAL TRAINING CHAMBER');

    // Draw Target Bait Lanes
    const zones = [
      { z: ZONE_1, broken: state.wallsBroken.w1, tag: 'TRAIN ×3' },
      { z: ZONE_2, broken: state.wallsBroken.w2, tag: 'BAIT ×3' },
      { z: ZONE_3A, broken: state.wallsBroken.w3a, tag: 'BAIT A ×3' },
      { z: ZONE_3B, broken: state.wallsBroken.w3b, tag: state.lastBaitDir ? 'ALT SIDE ×3' : 'BAIT B ×3' },
    ];
    for (const item of zones) {
      g.save();
      g.strokeStyle = item.broken ? 'rgba(16,185,129,0.55)' : CH3_PALETTE.RED;
      g.lineWidth = 2.5;
      g.setLineDash([6, 4]);
      g.strokeRect(item.z.x, FLOOR_Y - 10, item.z.w, 10);
      g.setLineDash([]);
      g.fillStyle = item.broken ? CH3_PALETTE.EMERALD_DARK : CH3_PALETTE.INK;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(item.broken ? 'BROKEN ✓' : item.tag, item.z.x + item.z.w * 0.5, FLOOR_Y - 14);
      g.restore();
    }

    // Draw intact Reinforced Walls
    const wallEntries = [
      { w: WALL_1, broken: state.wallsBroken.w1, tag: 'TEST' },
      { w: WALL_2, broken: state.wallsBroken.w2, tag: 'SHIELD' },
      { w: WALL_3A, broken: state.wallsBroken.w3a, tag: 'SEAL A' },
      { w: WALL_3B, broken: state.wallsBroken.w3b, tag: 'SEAL B' },
    ];
    for (const entry of wallEntries) {
      if (entry.broken) continue;
      const r = entry.w;
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(r.x + 3, r.y + 3, r.w, r.h);
      g.fillStyle = '#2B2927';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = CH3_PALETTE.RED;
      g.lineWidth = 2.5;
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.fillStyle = CH3_PALETTE.AMBER;
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(entry.tag, r.x + r.w * 0.5, r.y + 18);
      g.restore();
    }

    // Draw Mechanical Punch Telegraph & Slam Fist
    if (state.punchBox && state.punchState !== 'idle') {
      const b = state.punchBox;
      if (state.punchState === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          frame: state.punchFrame,
          totalFrames: REG_TELL_FRAMES,
          label: 'CONFIDENCE 100% — DODGE!',
        });
      } else {
        const dropFrac =
          state.punchState === 'slam'
            ? Math.min(1, state.punchFrame / 4)
            : Math.max(0, 1 - state.punchFrame / 16);
        const fistH = Math.round(b.h * dropFrac);
        g.save();
        g.fillStyle = CH3_PALETTE.RED;
        g.fillRect(b.x, b.y, b.w, fistH);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 3;
        g.strokeRect(b.x, b.y, b.w, fistH);
        g.fillStyle = CH3_PALETTE.CARD;
        g.font = '800 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        if (fistH > 32) {
          g.fillText('100% PUNCH', b.x + b.w * 0.5, b.y + fistH - 12);
        }
        g.restore();
      }
    }

    // Draw Adaptive Repeat-Direction Counter Sweep Warning/Beam
    if (state.repeatWarnState !== 'idle') {
      const sx = tx(23.2);
      const sw = tw(3.8);
      const sy = FLOOR_Y - 120;
      if (state.repeatWarnState === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: sx,
          y: sy,
          w: sw,
          h: 120,
          frame: state.repeatWarnFrame,
          totalFrames: REG_TELL_FRAMES,
          label: 'SAME SIDE PREDICTED!',
        });
      } else {
        g.save();
        g.fillStyle = 'rgba(240, 68, 56, 0.85)';
        g.fillRect(sx, sy, sw, 120);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 3;
        g.strokeRect(sx, sy, sw, 120);
        g.restore();
      }
    }

    // Top-55% Overmind Banner & Live Prediction Confidence Meter (y <= 116 < 297px)
    const bannerCopy = state.narratorMsg
      ? state.narratorMsg
      : state.stage === 'act1'
        ? { en: 'Jump 3 times in the zone so I can calibrate.', hi: 'Target zone mein 3 baar kood, main lock karun.' }
        : state.stage === 'act2'
          ? { en: 'Reinforced wall ahead. Too bad my punch hits that lane.', hi: 'Aage deewar hai. Kaash meri punch usse tod paati.' }
          : state.stage === 'act3b'
            ? {
                en: 'Repeat that bait direction again. I dare you.',
                hi: 'Wahi direction dobara try kar. Dekhta hoon.',
              }
            : { en: 'Two barriers left. Break the pattern.', hi: 'Do deewarein bachi hain. Chaal badal.' };

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 470,
      h: 44,
      text: bannerCopy.en,
      textHi: bannerCopy.hi,
      accent: state.narratorMsg ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED,
    });

    // Confidence Meter Card (Top-Right Safe Band, y = 10..56)
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(508, 14, 436, 44);
    g.fillStyle = CH3_PALETTE.CARD;
    g.fillRect(504, 10, 436, 44);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(504, 10, 436, 44);

    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.fillText(`PREDICTION CONFIDENCE: ${state.confidence}%`, 516, 25);

    // Fill Bar
    g.fillStyle = '#DCD6C7';
    g.fillRect(516, 32, 300, 13);
    g.fillStyle = state.confidence >= 100 ? CH3_PALETTE.RED : CH3_PALETTE.AMBER;
    g.fillRect(516, 32, Math.round(300 * (state.confidence / 100)), 13);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.strokeRect(516, 32, 300, 13);

    g.fillStyle = CH3_PALETTE.INK;
    g.textAlign = 'right';
    g.fillText(`BEAT ${state.beats}/3`, 928, 42);
    g.restore();

    if (state.stage === 'act3b' && state.lastBaitDir) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(504, 64, 436, 24);
      g.fillStyle = CH3_PALETTE.AMBER;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(
        i18n.pick(
          'ADAPTIVE LOCK: LAST BAIT = → RIGHT · APPROACH FROM ← LEFT',
          'ADAPTIVE CHECK: PICHLA = → RIGHT · AB ← LEFT SE AA'
        ),
        722,
        79
      );
      g.restore();
    }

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

export default levelGalatSikha;
