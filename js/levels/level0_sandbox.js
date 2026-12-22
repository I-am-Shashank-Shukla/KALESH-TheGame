import { i18n } from '../systems/i18n.js';
import { CH3_PALETTE, drawOvermindBanner } from './chapter3Common.js';
import { REG_TELL_FRAMES, assertJumpBudget, drawRegistrationMarkTell } from './chapter3Helpers.js';
import { tiles } from '../utils/tiles.js';

const { TILE } = tiles;

// Enforce KALESH <= 78% jump physics budget on all 3 required LVL 01 jumps
assertJumpBudget(54 / TILE, 35 / TILE); // Jump 1: Start ledge -> Step
assertJumpBudget(56 / TILE, 45 / TILE); // Jump 2: Step -> Moving platform (leftmost travel)
assertJumpBudget(20 / TILE, 30 / TILE); // Jump 3: Moving platform (rightmost travel) -> Exit ledge

const LEVEL1_ROASTS_EN = [
  'Tutorial spikes? Really?',
  'Your hitbox excuse is invalid.',
  'Walked right into it.',
  'Calibration: still questionable.',
];

const LEVEL1_ROASTS_HI = [
  'Tutorial spikes pe out? Wah bhai.',
  'Hitbox ka bahana mat bana.',
  'Seedha andar chala gaya.',
  'Calibration: abhi bhi bharosa nahi.',
];

const STAMP_W = 46;
const STAMP_H = 44;
const SLAM_ACTIVE_END = 68;

function pickLandingSurface(predX, movingPlat) {
  if (predX >= 755) {
    // Exit ledge spans 755..940, exit door starts at 855. Keep stamp inside 794..852
    // so >=39px safe landing space remains to the left AND the exit door to the right stays clear.
    const clampedX = Math.max(794, Math.min(806, predX));
    return { x: clampedX, y: 300, platIndex: 4 };
  }
  if (movingPlat && predX >= movingPlat.x - 16 && predX <= movingPlat.x + movingPlat.w + 16) {
    const clampedX = Math.max(movingPlat.x + 12, Math.min(movingPlat.x + movingPlat.w - STAMP_W - 8, predX));
    return { x: clampedX, y: movingPlat.y, platIndex: 3 };
  }
  if (predX >= 265 && predX <= 390) {
    const clampedX = Math.max(300, Math.min(342, predX));
    return { x: clampedX, y: 376, platIndex: 1 };
  }
  const clampedX = Math.max(125, Math.min(180, predX));
  return { x: clampedX, y: 430, platIndex: 0 };
}

function makeBetrayalState() {
  return {
    wasGrounded: true,
    jumpCount: 0,
    footMarks: [],
    predPhase: 'idle', // 'idle' | 'telegraph' | 'slam' | 'avoided' | 'hit'
    predFrame: 0,
    predBox: null, // { x, y, w, h, platIndex }
    bannerTimer: 0,
    bannerTextEn: null,
    bannerTextHi: null,
    bannerAccent: CH3_PALETTE.RED,
  };
}

let state = makeBetrayalState();

function resetBetrayalState(ctx) {
  state = makeBetrayalState();
  state.wasGrounded = Boolean(ctx?.hero?.grounded ?? true);
}

const level0Sandbox = {
  id: 0,
  code: 'LVL 01',
  name: 'Warmup? Trust Me',
  narratorIntro: 'Warmup room. Jump normally — I am definitely not taking notes.',
  narratorShame: 'Look at that jump pattern again in slow motion.',
  narratorZeroDeath: 'Attempt-1 clear? Noted. Next chamber adjusts.',
  clearTitle: 'Warmup Cleared — Trust Broken',

  spawn: { x: 75, y: 396 },

  exit: { x: 855, y: 236, w: 46, h: 64 },

  platforms: [
    // Starting paper ledge
    { x: 20, y: 430, w: 210, h: 110, type: 'solid' },
    // Variable-jump calibration step
    { x: 265, y: 376, w: 125, h: 24, type: 'solid' },
    // Lower pit floor containing spike patch (100px below step so player is never soft-locked)
    { x: 230, y: 476, w: 340, h: 64, type: 'solid' },
    // Electric Yellow moving platform carrying player to exit ledge
    {
      x: 435,
      y: 320,
      w: 120,
      h: 24,
      type: 'moving',
      startX: 435,
      endX: 605,
      startY: 320,
      endY: 320,
      speed: 95,
      phase: 0,
    },
    // Right elevated exit ledge
    { x: 755, y: 300, w: 185, h: 240, type: 'solid' },
  ],

  hazards: [
    {
      x: 325,
      y: 452,
      w: 108,
      h: 24,
      type: 'spikes',
      direction: 'up',
      sound: 'bonk',
    },
  ],

  entities: [],
  triggers: [],
  roasts: LEVEL1_ROASTS_EN,

  init(ctx) {
    resetBetrayalState(ctx);
  },

  onRespawn(ctx) {
    resetBetrayalState(ctx);
    const count = ctx.deaths;
    if (count >= 3) {
      ctx.narrator.say(
        i18n.pick(
          `Attempt #${count + 1}. Jump over the spikes — and watch the Jump 3 ink outline.`,
          `Attempt #${count + 1}. Spikes se bach, aur Jump 3 waala daag dekh ke utar.`
        )
      );
    }
  },

  update(ctx) {
    const hero = ctx.hero;
    if (!hero) return;

    if (state.bannerTimer > 0) {
      state.bannerTimer = Math.max(0, state.bannerTimer - 1);
    }

    const groundedNow = Boolean(hero.grounded);
    const movingPlat = ctx.world?.platforms?.[3] || null;

    // Detect jump takeoff edges deterministically
    if (state.wasGrounded && !groundedNow && hero.vy < 0) {
      state.jumpCount += 1;

      if (state.jumpCount === 3 && state.predPhase === 'idle') {
        const snap = ctx.profiler?.getProfileSnapshot?.();
        const metrics = snap?.metrics || ctx.profiler?.getMetrics?.() || {};
        const rawU = Number(metrics.landingOffsetU);
        const clampedU = Number.isFinite(rawU) ? Math.max(0.15, Math.min(0.85, rawU)) : 0.5;
        const heroCenter = hero.x + hero.w * 0.5;
        const rawTargetX =
          heroCenter >= 415
            ? 800 + Math.round((clampedU - 0.5) * 16)
            : heroCenter + 110 + Math.round((clampedU - 0.5) * 28);
        const surf = pickLandingSurface(rawTargetX, movingPlat);
        state.predBox = {
          x: surf.x,
          y: surf.y - STAMP_H,
          w: STAMP_W,
          h: STAMP_H,
          groundY: surf.y,
          platIndex: surf.platIndex,
        };
        state.predPhase = 'telegraph';
        state.predFrame = 0;
      }
    }

    // Jump 2 landing: silent ink smudge under Guddu's feet (zero text, zero audio)
    if (!state.wasGrounded && groundedNow && state.jumpCount === 2) {
      const fx = hero.x + hero.w * 0.5;
      const fy = hero.y + hero.h;
      const onMoving =
        movingPlat &&
        fx >= movingPlat.x - 4 &&
        fx <= movingPlat.x + movingPlat.w + 4 &&
        Math.abs(fy - movingPlat.y) <= 10;
      state.footMarks.push({
        x: fx,
        y: fy,
        platIndex: onMoving ? 3 : -1,
        localOffsetX: onMoving ? fx - movingPlat.x : 0,
      });
    }

    state.wasGrounded = groundedNow;

    // Advance Jump 3 First Betrayal 60-frame tell -> slam
    if (state.predPhase === 'telegraph' || state.predPhase === 'slam') {
      state.predFrame += 1;
      const box = state.predBox;
      if (box) {
        if (state.predFrame === REG_TELL_FRAMES) {
          state.predPhase = 'slam';
          ctx.audio?.play?.('stamp_thud', { volume: 0.9 });
          ctx.renderer?.shake?.(6, 0.16);
        }

        if (state.predFrame >= REG_TELL_FRAMES && state.predFrame <= SLAM_ACTIVE_END) {
          const hit =
            hero.x < box.x + box.w - 4 &&
            hero.x + hero.w > box.x + 4 &&
            hero.y < box.y + box.h &&
            hero.y + hero.h > box.y + 6;
          if (hit) {
            state.predPhase = 'hit';
            state.bannerTextEn = 'YOU LAND THERE A LOT.';
            state.bannerTextHi = 'Har baar wahin utarta hai.';
            state.bannerAccent = CH3_PALETTE.RED;
            state.bannerTimer = 120;
            const msg = i18n.pick(state.bannerTextEn, state.bannerTextHi);
            ctx.triggerDeath(msg, 'stamp_thud', {
              reason: 'first_betrayal_stamp',
              cause: 'crusher',
            });
            return;
          }
        } else if (state.predFrame > SLAM_ACTIVE_END && state.predPhase === 'slam') {
          state.predPhase = 'avoided';
          state.bannerTextEn = '...YOU NOTICED.';
          state.bannerTextHi = 'Accha. Samajh gaya tu.';
          state.bannerAccent = CH3_PALETTE.EMERALD;
          state.bannerTimer = 110;
          ctx.notifyPredictionOutsmarted?.({ heroX: hero.x + hero.w * 0.5, heroY: hero.y });
        }
      }
    }
  },

  onDeath(ctx, { reason }) {
    if (reason === 'first_betrayal_stamp') {
      const msg = i18n.pick('YOU LAND THERE A LOT.', 'Har baar wahin utarta hai.');
      ctx.narrator.say(msg);
      return { roast: msg, soundKey: 'stamp_thud', reason };
    }
    const count = ctx.deaths + 1;
    if (count === 1) {
      ctx.narrator.say(
        i18n.pick(
          'That spike was completely stationary. Impressive.',
          'Woh spike hil bhi nahi raha tha. Kamaal kar diya.'
        )
      );
    } else if (count === 2) {
      ctx.narrator.say(
        i18n.pick(
          'Are you testing hitboxes or is this a lifestyle?',
          'Hitbox test kar raha hai ya yahi routine hai?'
        )
      );
    } else if (count === 3) {
      ctx.narrator.say(
        i18n.pick(
          'Steam detected. Your blood pressure is now visible from orbit.',
          'Bhaap nikal rahi hai. BP space se dikh raha hai.'
        )
      );
    } else {
      ctx.narrator.say(
        i18n.pick(`Death #${count}. The tutorial is winning.`, `Death #${count}. Tutorial jeet raha hai.`)
      );
    }

    const pool = i18n.isHinglish() ? LEVEL1_ROASTS_HI : LEVEL1_ROASTS_EN;
    const roast = pool[(count - 1) % pool.length];
    return { roast, soundKey: 'bonk' };
  },

  draw(ctx, g) {
    const movingPlat = ctx.world?.platforms?.[3] || null;

    // 1. Jump 2 silent black ink smudge(s) under Guddu's feet
    for (const mark of state.footMarks) {
      const mx = mark.platIndex === 3 && movingPlat ? movingPlat.x + mark.localOffsetX : mark.x;
      const my = mark.platIndex === 3 && movingPlat ? movingPlat.y : mark.y;
      g.save();
      g.fillStyle = 'rgba(17, 17, 17, 0.78)';
      g.beginPath();
      g.ellipse(mx, my - 1.5, 13, 3.8, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(mx - 10, my - 3.5, 2.2, 0, Math.PI * 2);
      g.arc(mx + 11, my - 2.5, 1.8, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // 2. Jump 3 predicted dotted outline + 60-frame red registration-mark tell + overhead plunger
    const box = state.predBox;
    if (box && state.predPhase !== 'idle') {
      g.save();
      // Faint dotted silhouette inside predicted landing box
      const silX = box.x + (box.w - 28) * 0.5;
      const silY = box.groundY - 34;
      g.strokeStyle = 'rgba(17, 17, 17, 0.55)';
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      g.strokeRect(silX, silY, 28, 34);
      g.setLineDash([]);

      if (state.predFrame <= SLAM_ACTIVE_END + 8) {
        drawRegistrationMarkTell(g, {
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          frame: state.predFrame,
          totalFrames: REG_TELL_FRAMES,
        });
      }

      // Overhead mechanical stamp block lowering & slamming onto predicted spot
      const dropProgress =
        state.predFrame < REG_TELL_FRAMES
          ? (state.predFrame / REG_TELL_FRAMES) * 0.16
          : state.predFrame <= SLAM_ACTIVE_END
            ? 1
            : Math.max(0.25, 1 - (state.predFrame - SLAM_ACTIVE_END) / 14);
      const restTop = 18;
      const slamBottom = box.groundY;
      const headH = 26;
      const headY = restTop + (slamBottom - headH - restTop) * dropProgress;

      // Piston rod
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(box.x + box.w * 0.5, 0);
      g.lineTo(box.x + box.w * 0.5, headY);
      g.stroke();

      // Stamp block
      g.fillStyle = state.predPhase === 'slam' || state.predPhase === 'hit' ? CH3_PALETTE.RED : '#1F2937';
      g.fillRect(box.x, headY, box.w, headH);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(box.x, headY, box.w, headH);
      g.fillStyle = '#FFFDF8';
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('STAMP', box.x + box.w * 0.5, headY + headH * 0.5);
      g.restore();
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    if (state.bannerTimer > 0 && state.bannerTextEn) {
      drawOvermindBanner(g, {
        x: 266,
        y: 66,
        w: 428,
        h: 44,
        text: state.bannerTextEn,
        textHi: state.bannerTextHi,
        accent: state.bannerAccent,
      });
    }
  },

  getLevelState() {
    return {
      jumpCount: state.jumpCount,
      footMarkCount: state.footMarks.length,
      predPhase: state.predPhase,
      predFrame: state.predFrame,
      predBox: state.predBox ? { ...state.predBox } : null,
    };
  },
};

export default level0Sandbox;
