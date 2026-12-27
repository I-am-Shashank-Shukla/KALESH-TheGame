import { COLORS, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import {
  computeCameraBasis,
  createCamera3D,
  drawBox3D,
  drawFloorQuad3D,
  drawGuddu3D,
  drawOctahedron3D,
  drawPaperConfetti3D,
  drawShadow3D,
  lerpCamera3D,
  projectPoint,
  renderScene3D,
} from '../systems/paper3D.js';
import { tiles } from '../utils/tiles.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor } = tiles;

// Enforce <= 78% jump physics budget across Stuck Stamp, Phase 2 Ramp, Phase 3 Ramp, and Finale 2.5t Gap
assertJumpBudget(70 / TILE, 0);   // 2.18t Stuck Stamp climb (59.9% reach)
assertJumpBudget(48 / TILE, 1.0); // 1.5t ramp steps
assertJumpBudget(0, 2.5);         // Honest flat-2D final 2.5t gap (`36.7%` horizontal reach)

const DESK_X0 = 76;
const DESK_X1 = 884;
const LANE_CYCLE = Object.freeze([0, 1, -1]);
const LANE_Z = Object.freeze({ '-1': -84, 0: 0, 1: 84 });
const LANE_DEPTH = 68;
const LANE_NAME = Object.freeze({ '-1': 'FRONT', 0: 'MID', 1: 'BACK' });

const BOSS_POS = Object.freeze({ cx: 480, cy: 242, cz: 0 });
const BOSS_CORE_HITBOX = Object.freeze({ x: 434, y: 196, w: 92, h: 92 });

const ROTATE_PAD_P2 = Object.freeze({ x: 204, y: FLOOR_Y - 16, w: 40, h: 16 });

const SPAWN_POS = Object.freeze({
  x: tx(4.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const FINALE_GAP_X0 = tx(21.0); // 672
const FINALE_GAP_X1 = tx(23.5); // 752 (2.5t honest gap!)

const FLAT_EXIT = Object.freeze({
  x: tx(26.6),
  y: FLOOR_Y - 64,
  w: 44,
  h: 64,
  fake: false,
  hidden: true,
  disabled: true,
});

function buildArenaPlatforms(phase = 1) {
  if (phase === 4) {
    return [
      { id: 'oo_flat_left', x: 0, y: FLOOR_Y, w: FINALE_GAP_X0, h: FLOOR_H, type: 'solid' },
      { id: 'oo_flat_right', x: FINALE_GAP_X1, y: FLOOR_Y, w: LOGICAL_WIDTH - FINALE_GAP_X1, h: FLOOR_H, type: 'solid' },
    ];
  }
  return [
    { id: 'oo_desk', x: DESK_X0, y: FLOOR_Y, w: DESK_X1 - DESK_X0, h: FLOOR_H, type: 'solid', customRender: true },
    { id: 'oo_stamp_plat', x: 420, y: FLOOR_Y - 70, w: 90, h: 70, type: 'solid', oneWay: true, passThrough: true, broken: true, customRender: true },
    { id: 'oo_p2_step1', x: 266, y: FLOOR_Y - 48, w: 80, h: 16, type: 'solid', oneWay: true, passThrough: true, broken: true, customRender: true },
    { id: 'oo_p2_step2', x: 356, y: FLOOR_Y - 96, w: 92, h: 16, type: 'solid', oneWay: true, passThrough: true, broken: true, customRender: true },
    { id: 'oo_p3_step1', x: 260, y: FLOOR_Y - 48, w: 84, h: 16, type: 'solid', oneWay: true, passThrough: true, broken: true, customRender: true },
    { id: 'oo_p3_step2', x: 356, y: FLOOR_Y - 96, w: 96, h: 16, type: 'solid', oneWay: true, passThrough: true, broken: true, customRender: true },
  ];
}

function pickHabitSafeLane(snapshot) {
  const id = snapshot?.archetype?.id || 'AAM_AADMI';
  if (id === 'SPEEDRUNNER') return { habitLanes: [-1, 0], safeLane: 1, label: 'SPEEDRUNNER' };
  if (id === 'JUMP_ADDICT') return { habitLanes: [0, 1], safeLane: -1, label: 'JUMP_ADDICT' };
  if (id === 'OVERTHINKER') return { habitLanes: [-1, 1], safeLane: 0, label: 'OVERTHINKER' };
  if (id === 'BUTTON_MASHER') return { habitLanes: [0, 1], safeLane: -1, label: 'BUTTON_MASHER' };
  return { habitLanes: [-1, 0], safeLane: 1, label: 'AAM_AADMI' };
}

let state = null;

function createState(snapshot, attempt = 1) {
  const rng = mulberry32(hashSeed('origami_overmind', attempt));
  const confetti = [];
  const palette = ['#38BDF8', '#FFD60A', '#F04438', '#10B981', '#FFFDF8'];
  for (let i = 0; i < 48; i++) {
    const ang = (i / 48) * Math.PI * 2 + rng() * 0.4;
    const spd = 95 + rng() * 210;
    confetti.push({
      x: BOSS_POS.cx,
      y: BOSS_POS.cy,
      z: BOSS_POS.cz,
      vx: Math.cos(ang) * spd,
      vy: -120 - rng() * 220,
      vz: Math.sin(ang) * spd * 0.7,
      rx: rng() * 6,
      ry: rng() * 6,
      rz: rng() * 6,
      vrx: (rng() - 0.5) * 0.25,
      vry: (rng() - 0.5) * 0.25,
      w: 16,
      h: 11,
      tri: i % 2 === 0,
      color: palette[i % palette.length],
    });
  }

  const p3Plan = pickHabitSafeLane(snapshot);
  return {
    frame: 0,
    phase: 1, // 1=Climb Stamp, 2=Flip Behind Shield, 3=Unclassified Ramp, 4=Explode + Flatten 2D Honest Exit
    bossHp: 3,
    lane: 0,
    zWorld: 0,
    arenaFlipped: false, // Phase 2 rotated behind shield (yaw = 180 deg)
    rotAngleDeg: 28,
    p1Stamp: { phase: 'telegraph', timer: 0, x: 435, lane: 0, stuckFrames: 0 },
    p3Stamp: { phase: 'telegraph', timer: 0, activeSafeLane: p3Plan.safeLane, habitLanes: p3Plan.habitLanes },
    p3PlanLabel: p3Plan.label,
    phase4FlattenFrames: 0,
    confettiActive: false,
    confetti,
    actBannerFrames: -1,
    actBanner: { act: 'FINAL BOSS', en: 'BREAK THE 3D PRISM!', hi: '3D PRISM TOD DE!' },
    cam: createCamera3D({
      yaw: (28 * Math.PI) / 180,
      pitch: (16 * Math.PI) / 180,
      roll: 0,
      fovDeg: 50,
      dist: 1020,
      perspective: 1,
      lookAt: { x: 480, y: 315, z: 0 },
    }),
  };
}

const levelOrigamiOvermind = {
  slug: 'origami_overmind',
  id: 44,
  code: 'LVL 45',
  name: 'THE 3D OVERMIND',
  spawn: { ...SPAWN_POS },
  platforms: buildArenaPlatforms(1),
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...FLAT_EXIT },
  customRender: true,
  action3dMode: 'zshift',
  narratorIntro: 'Dodging its stamp is only half the trick—climb it to strike the eye!',
  narratorShame: 'Stamped out of existence by 3D paperwork.',
  narratorZeroDeath: 'Climbed the stamp, spun behind the shield, broke the final prediction, and left in 2D.',
  clearTitle: 'FINAL PROOF OF KALESH — ALL 45 CHAMBERS SURVIVED!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Hit 1: Z-shift [S/▼/⇄ 3D] off the red stamp shadow, then hop ONTO the stuck stamp to bonk the Eye! Hit 2: Press [Q/E/↻ 90°] to flip behind Front Shield, then climb the yellow side steps! Hit 3: Shift into the green UNCLASSIFIED lane and run up the ramp!',
    sound: 'yaad_aya',
  },
  roasts: [
    'Do not stand where the 60-frame red stamp shadow glows!',
    'Front Shield stops face hits—SPIN BEHIND IT with Q / E!',
    'Stay out of YOUR USUAL MOVE lanes on Phase 3.',
  ],

  shouldHide2dHero() {
    if (!state) return true;
    // Seamlessly hand back to crisp flat 2D Guddu once camera flattens in Phase 4!
    return state.phase < 4 || state.phase4FlattenFrames < 42;
  },

  init(ctx) {
    const injected = typeof window !== 'undefined' ? window.__profileSnapshot : null;
    const snap = injected || ctx.profiler?.getProfileSnapshot?.() || null;
    state = createState(snap, ctx.attempt || 1);
    ctx.world.level.platforms = buildArenaPlatforms(1);
    ctx.world.exit.hidden = true;
    ctx.world.exit.disabled = true;
    if (ctx.hero?.modifiers) ctx.hero.modifiers.controlsReversed = false;
    ctx.ui?.setAction3dButton?.('zshift');
  },

  onRespawn(ctx) {
    const injected = typeof window !== 'undefined' ? window.__profileSnapshot : null;
    const snap = injected || ctx.profiler?.getProfileSnapshot?.() || null;
    state = createState(snap, ctx.attempt || 1);
    ctx.world.level.platforms = buildArenaPlatforms(1);
    ctx.world.exit.hidden = true;
    ctx.world.exit.disabled = true;
    if (ctx.hero?.modifiers) ctx.hero.modifiers.controlsReversed = false;
    ctx.ui?.setAction3dButton?.('zshift');
  },

  dispose(ctx) {
    if (ctx.hero?.modifiers) ctx.hero.modifiers.controlsReversed = false;
    ctx.ui?.setAction3dButton?.('none');
  },

  getLevelState() {
    if (!state) return null;
    return {
      phase: state.phase,
      bossHp: state.bossHp,
      lane: state.lane,
      zWorld: state.zWorld,
      arenaFlipped: state.arenaFlipped,
      p1Stamp: { ...state.p1Stamp },
      p3Stamp: { ...state.p3Stamp },
      p3PlanLabel: state.p3PlanLabel,
      confettiActive: state.confettiActive,
      phase4FlattenFrames: state.phase4FlattenFrames,
    };
  },

  update(ctx, dt) {
    if (!state) state = createState(null, ctx.attempt || 1);
    state.frame += 1;
    const hero = ctx.hero;
    const heroCx = hero.x + hero.w * 0.5;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }

    // Phase 4: Flatten seamlessly into calm 2D + honest 2.5t gap
    if (state.phase === 4) {
      if (hero.modifiers) hero.modifiers.controlsReversed = false;
      state.phase4FlattenFrames += 1;
      state.zWorld += (0 - state.zWorld) * 0.2;
      lerpCamera3D(
        state.cam,
        { yaw: 0, pitch: 0, roll: 0, perspective: 0, lookAt: { x: 480, y: 270, z: 0 } },
        0.14
      );
      if (state.confettiActive) {
        for (const c of state.confetti) {
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          c.vy += 420 * dt;
          c.rx += c.vrx;
          c.ry += c.vry;
        }
      }
      return;
    }

    // Z-Shift allowed in Phase 1 & Phase 3
    if (state.phase === 1 || state.phase === 3) {
      if (ctx.input?.zShiftJustPressed || ctx.input?.action3dJustPressed) {
        const idx = LANE_CYCLE.indexOf(state.lane);
        state.lane = LANE_CYCLE[(idx + 1) % LANE_CYCLE.length];
        ctx.audio.play('card_slap', { volume: 0.78 });
      }
    }

    // Rotate 180 / 90 deg allowed in Phase 2 (`Q`/`E` or `[↻ 90°]` or Rotate Pad)
    if (state.phase === 2) {
      const wantsRotate = Boolean(
        ctx.input?.rotateLeftJustPressed ||
          ctx.input?.rotateRightJustPressed ||
          ctx.input?.action3dJustPressed
      );
      const touchedPad =
        !state.arenaFlipped &&
        rectsOverlap(hero, ROTATE_PAD_P2);
      if (wantsRotate || touchedPad) {
        state.arenaFlipped = !state.arenaFlipped;
        ctx.audio.play('card_slap', { volume: 0.85 });
        if (state.arenaFlipped) {
          ctx.narrator.say(
            i18n.pick('Wait—HOW DID YOU SEE THE YELLOW STICKY NOTE?!', 'Arre PEELI PARCHI kisne dikhayi?!'),
            2600
          );
        }
      }
    }

    const targetZ = LANE_Z[state.lane] ?? 0;
    state.zWorld += (targetZ - state.zWorld) * 0.3;

    // Keep Left/Right aligned with SCREEN direction even when Phase 2 camera flips 180 deg behind the boss!
    if (hero.modifiers) {
      hero.modifiers.controlsReversed = Boolean(state.phase === 2 && state.cam.yaw > Math.PI * 0.5);
    }

    // Camera targets per Boss Phase
    const targetYaw =
      state.phase === 2 && state.arenaFlipped
        ? (208 * Math.PI) / 180
        : (28 * Math.PI) / 180;
    lerpCamera3D(
      state.cam,
      {
        yaw: targetYaw,
        pitch: (17 * Math.PI) / 180,
        perspective: 1,
        lookAt: { x: 480, y: 315, z: 0 },
      },
      0.14
    );

    // Arena desk fall-off check
    if (hero.y > FLOOR_Y + 60) {
      ctx.die(
        i18n.pick('Walked right off the Origami Desk!', 'Origami desk se neeche gir gaya!'),
        'faaah',
        { reason: 'arena_fall_3d', cause: 'pit' }
      );
      return;
    }

    // ── PHASE 1: Climb OVERMIND's Own Stuck Stamp (Hit 1/3) ────────────────
    if (state.phase === 1) {
      const st1 = state.p1Stamp;
      const stampPlat = ctx.world.platforms.find((p) => p.id === 'oo_stamp_plat');
      st1.timer += 1;

      if (st1.phase === 'telegraph') {
        if (st1.timer === 1) {
          st1.lane = state.lane;
          st1.x = Math.max(290, Math.min(580, heroCx - 45));
          ctx.audio.play('siren_ticker');
        }
        if (stampPlat) stampPlat.broken = true;
        if (st1.timer >= REG_TELL_FRAMES) {
          st1.phase = 'slam';
          st1.timer = 0;
          ctx.audio.play('stamp_thud');
        }
      } else if (st1.phase === 'slam') {
        const dropFrac = Math.min(1, st1.timer / 6);
        const topY = FLOOR_Y - 260 + dropFrac * 190;
        if (stampPlat) stampPlat.broken = true;
        if (
          Math.abs(state.zWorld - LANE_Z[st1.lane]) < 36 &&
          hero.x + hero.w > st1.x + 6 &&
          hero.x < st1.x + 84 &&
          hero.y + hero.h > topY + 6
        ) {
          ctx.die(
            i18n.pick('Crushed directly beneath the 3D Stamp!', '3D Stamp ke neeche papad ban gaya!'),
            'chappal_slap',
            { reason: 'boss_stamp_3d', cause: 'crusher' }
          );
          return;
        }
        if (st1.timer >= 8) {
          st1.phase = 'stuck';
          st1.timer = 0;
          if (stampPlat) {
            stampPlat.x = st1.x;
            stampPlat.y = FLOOR_Y - 70;
            stampPlat.w = 90;
            stampPlat.h = 70;
            stampPlat.broken = false;
          }
          ctx.narrator.say(
            i18n.pick('Stamp stuck! Jump ON TOP of it and bonk the Eye!', 'Stamp atak gaya! Upar chadh ke AANKH phod!'),
            2400
          );
        }
      } else if (st1.phase === 'stuck') {
        if (stampPlat) {
          // Walkable from ANY lane close to stamp (`Mid` or adjacent Z so climbing feels super responsive!)
          stampPlat.broken = Math.abs(state.zWorld - LANE_Z[st1.lane]) > 96;
        }
        if (rectsOverlap(hero, BOSS_CORE_HITBOX)) {
          // Hit 1/3 -> Advance to Phase 2!
          state.bossHp = 2;
          state.phase = 2;
          state.lane = 0;
          state.arenaFlipped = false;
          if (stampPlat) stampPlat.broken = true;
          const s1 = ctx.world.platforms.find((p) => p.id === 'oo_p2_step1');
          const s2 = ctx.world.platforms.find((p) => p.id === 'oo_p2_step2');
          if (s1) s1.broken = false;
          if (s2) s2.broken = false;
          // Crisp knockback bounce safely clear of Front Shield hitbox (`x = 434..526`)
          hero.x = Math.min(hero.x, BOSS_CORE_HITBOX.x - hero.w - 44);
          hero.vx = -180;
          hero.vy = -240;
          hero.grounded = false;
          ctx.audio.play('marks_ding');
          ctx.renderer?.triggerImpactPunch?.(4, 5);
          ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
          ctx.ui?.setAction3dButton?.('rotate');
          state.actBanner = { act: 'PHASE 2', en: 'FRONT SHIELD UP — ROTATE!', hi: 'FRONT SHIELD ON — 90° GHUMA!' };
          state.actBannerFrames = 0;
          playActBannerAudio(ctx.audio);
          ctx.narrator.say(
            i18n.pick('FRONT SHIELD: 100%! Spin behind me with Q / E / [↻ 90°]!', 'AAGE SHIELD HAI! Q / E / [↻ 90°] se peeche aa!'),
            3000
          );
          return;
        }
        if (st1.timer >= 180) {
          // Stamp pulls back up cleanly if timer expires -> new telegraph immediately
          st1.phase = 'telegraph';
          st1.timer = 0;
          if (stampPlat) stampPlat.broken = true;
        }
      }
      return;
    }

    // ── PHASE 2: Flip Behind Front Shield (Hit 2/3) ────────────────────────
    if (state.phase === 2) {
      const s1 = ctx.world.platforms.find((p) => p.id === 'oo_p2_step1');
      const s2 = ctx.world.platforms.find((p) => p.id === 'oo_p2_step2');
      if (s1) s1.broken = !state.arenaFlipped;
      if (s2) s2.broken = !state.arenaFlipped;

      if (rectsOverlap(hero, BOSS_CORE_HITBOX)) {
        if (!state.arenaFlipped) {
          ctx.die(
            i18n.pick('FRONT SHIELD: 100%! Spin behind it first!', 'Front Shield se takra ke wapas gira! Peeche se maar!'),
            'wrong',
            { reason: 'front_shield_bounce', cause: 'crusher' }
          );
          return;
        }
        // Weak Spot Back Hit -> Hit 2/3! Advance to Phase 3!
        state.bossHp = 1;
        state.phase = 3;
        state.arenaFlipped = false;
        if (hero.modifiers) hero.modifiers.controlsReversed = false;
        state.lane = 0;
        if (s1) s1.broken = true;
        if (s2) s2.broken = true;
        const p3s1 = ctx.world.platforms.find((p) => p.id === 'oo_p3_step1');
        const p3s2 = ctx.world.platforms.find((p) => p.id === 'oo_p3_step2');
        if (p3s1) p3s1.broken = false;
        if (p3s2) p3s2.broken = false;
        state.p3Stamp.phase = 'telegraph';
        state.p3Stamp.timer = 0;
        // Drop cleanly onto left side of desk for the final Phase 3 ramp run
        hero.x = Math.min(hero.x, 310);
        hero.vx = -160;
        hero.vy = -220;
        hero.grounded = false;
        ctx.audio.play('marks_ding');
        ctx.renderer?.triggerImpactPunch?.(5, 6);
        ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
        ctx.ui?.setAction3dButton?.('zshift');
        state.actBanner = { act: 'FINAL HIT', en: 'TAKE THE UNCLASSIFIED LANE!', hi: 'GREEN UNCLASSIFIED LANE LE!' };
        state.actBannerFrames = 0;
        playActBannerAudio(ctx.audio);
        ctx.narrator.say(
          i18n.pick('Shift into the green UNCLASSIFIED lane and smash the Prism!', 'Green UNCLASSIFIED lane mein jaa ke Prism phod!'),
          3000
        );
      }
      return;
    }

    // ── PHASE 3: Shatter Final Prediction (Hit 3/3 -> 3D Confetti -> Honest 2D!) ─
    if (state.phase === 3) {
      const p3 = state.p3Stamp;
      const ramp1 = ctx.world.platforms.find((p) => p.id === 'oo_p3_step1');
      const ramp2 = ctx.world.platforms.find((p) => p.id === 'oo_p3_step2');
      const inSafeLane = Math.abs(state.zWorld - LANE_Z[p3.activeSafeLane]) < 36;
      if (ramp1) ramp1.broken = !inSafeLane;
      if (ramp2) ramp2.broken = !inSafeLane;

      p3.timer += 1;
      if (p3.phase === 'telegraph') {
        if (p3.timer === 1) ctx.audio.play('siren_ticker');
        if (p3.timer >= REG_TELL_FRAMES) {
          p3.phase = 'slam';
          p3.timer = 0;
          ctx.audio.play('stamp_thud');
        }
      } else if (p3.phase === 'slam') {
        if (p3.timer <= 16) {
          const hitTargeted = p3.habitLanes.some(
            (hl) => Math.abs(state.zWorld - LANE_Z[hl]) < 34
          );
          if (hitTargeted && heroCx >= 210 && heroCx <= 760) {
            ctx.die(
              i18n.pick('YOUR USUAL MOVE predicted down to the lane!', 'Teri purani aadat ke 2 lanes pe stamp gir gaya!'),
              'emotional_damage',
              { reason: 'usual_move_3d', cause: 'crusher' }
            );
            return;
          }
        }
        if (p3.timer >= 32) {
          p3.phase = 'telegraph';
          p3.timer = 0;
        }
      }

      if (rectsOverlap(hero, BOSS_CORE_HITBOX)) {
        // Shatter OVERMIND into tumbling 3D confetti & flatten world back to quiet honest 2D!
        state.bossHp = 0;
        state.phase = 4;
        state.confettiActive = true;
        state.phase4FlattenFrames = 0;
        ctx.world.level.platforms = buildArenaPlatforms(4);
        ctx.world.exit.hidden = false;
        ctx.world.exit.disabled = false;
        ctx.ui?.setAction3dButton?.('none');
        hero.x = tx(12.5);
        hero.y = FLOOR_Y - hero.h;
        hero.vx = 0;
        hero.vy = 0;
        ctx.audio.play('vault_unlock_clank');
        ctx.audio.play('marks_ding');
        ctx.renderer?.triggerImpactPunch?.(6, 7);
        ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
        ctx.narrator.say(
          i18n.pick('Okay. You win. Now go outside.', 'Theek hai. Jeet gaya. Ab bahar ja.'),
          4000
        );
      }
    }
  },

  draw(_ctx, g) {
    if (!state) return;
    const hero = _ctx.hero;

    // In Phase 4 after flatten completes, draw crisp flat 2D celebration confetti + exit signs alongside standard Renderer 2D platforms/exit
    if (state.phase === 4 && state.phase4FlattenFrames >= 42) {
      drawPaperConfetti3D(g, state.cam, state.confetti);
      g.save();
      g.fillStyle = '#111111';
      g.fillRect(0, FLOOR_Y, FINALE_GAP_X0, 4);
      g.fillRect(FINALE_GAP_X1, FLOOR_Y, LOGICAL_WIDTH - FINALE_GAP_X1, 4);
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillStyle = '#047857';
      g.fillText('ONE HONEST GAP (2.5T)', (FINALE_GAP_X0 + FINALE_GAP_X1) * 0.5, FLOOR_Y + 26);
      g.restore();
      return;
    }

    const basis = computeCameraBasis(state.cam);

    // 0. Origami Desk Thickness Skirt rendered BEFORE top lane strips so UNCLASSIFIED / USUAL MOVE / STAMP previews stay sharp on top!
    drawBox3D(
      g,
      basis,
      { x: DESK_X0, y: FLOOR_Y + 2, z: -118, w: DESK_X1 - DESK_X0, h: 42, d: 236 },
      'paper'
    );

    // 1. Floor Desk Lanes (`-1 Front, 0 Mid, +1 Back`)
    for (const lid of [-1, 0, 1]) {
      const active = state.lane === lid || state.phase === 2 || state.phase === 4;
      const isP3Safe = state.phase === 3 && state.p3Stamp.activeSafeLane === lid;
      drawFloorQuad3D(g, basis, {
        x: DESK_X0,
        y: FLOOR_Y,
        z: LANE_Z[lid] - LANE_DEPTH * 0.5,
        w: DESK_X1 - DESK_X0,
        d: LANE_DEPTH,
        fill: isP3Safe ? '#D1FAE5' : active ? '#FFFDF8' : '#EFECE4',
        stroke: isP3Safe ? '#10B981' : '#111111',
        lineWidth: isP3Safe || state.lane === lid ? 2.4 : 1.5,
        label: state.phase === 3 ? (isP3Safe ? 'UNCLASSIFIED' : 'USUAL MOVE') : null,
      });
    }

    // Phase 1 Red Stamp Shadow Telegraph
    if (state.phase === 1 && state.p1Stamp.phase === 'telegraph') {
      const st1 = state.p1Stamp;
      const alpha = 0.16 + 0.34 * (st1.timer / REG_TELL_FRAMES);
      drawFloorQuad3D(g, basis, {
        x: st1.x,
        y: FLOOR_Y - 1,
        z: LANE_Z[st1.lane] - LANE_DEPTH * 0.46,
        w: 90,
        d: LANE_DEPTH * 0.92,
        fill: `rgba(240, 68, 56, ${alpha.toFixed(3)})`,
        stroke: '#F04438',
        lineWidth: 2.5,
        hatchDanger: true,
        label: 'STAMP!',
      });
    }

    // Phase 3 Habit Lane 2-Lane Telegraph
    if (state.phase === 3 && (state.p3Stamp.phase === 'telegraph' || state.p3Stamp.phase === 'slam')) {
      const p3 = state.p3Stamp;
      const alpha = p3.phase === 'slam' ? 0.5 : 0.15 + 0.32 * (p3.timer / REG_TELL_FRAMES);
      for (const hl of p3.habitLanes) {
        drawFloorQuad3D(g, basis, {
          x: 210,
          y: FLOOR_Y - 1,
          z: LANE_Z[hl] - LANE_DEPTH * 0.45,
          w: 540,
          d: LANE_DEPTH * 0.9,
          fill: `rgba(240, 68, 56, ${alpha.toFixed(3)})`,
          stroke: '#F04438',
          lineWidth: 2.2,
          hatchDanger: true,
          label: 'YOUR USUAL MOVE',
        });
      }
    }

    drawShadow3D(g, basis, hero.x + hero.w * 0.5, FLOOR_Y, state.zWorld, 15, 0.3);

    // 2. Painter-Sorted 3D Objects
    const sceneItems = [];

    // Phase 1 Falling / Stuck 3D Stamp Platform
    if (state.phase === 1 && state.p1Stamp.phase !== 'telegraph') {
      const st1 = state.p1Stamp;
      const topY =
        st1.phase === 'stuck'
          ? FLOOR_Y - 70
          : FLOOR_Y - 260 + Math.min(1, st1.timer / 6) * 190;
      const sz = LANE_Z[st1.lane];
      sceneItems.push({
        cx: st1.x + 45,
        cy: topY + 35,
        cz: sz,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            {
              x: st1.x,
              y: topY,
              z: sz - 32,
              w: 90,
              h: 70,
              d: 64,
              stamp: st1.phase === 'stuck' ? 'CLIMB!' : 'KALESH',
              stampColor: '#FFFDF8',
            },
            st1.phase === 'stuck' ? 'amber' : 'danger'
          ),
      });
    }

    // Phase 2 Rotate Pad & Flip Paper Steps (`s1, s2`)
    if (state.phase === 2) {
      sceneItems.push({
        cx: ROTATE_PAD_P2.x + 20,
        cy: FLOOR_Y - 8,
        cz: 0,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            { x: ROTATE_PAD_P2.x, y: FLOOR_Y - 16, z: -22, w: 40, h: 16, d: 44, stamp: '↻' },
            'emerald'
          ),
      });
      if (state.arenaFlipped) {
        sceneItems.push({
          cx: 306,
          cy: FLOOR_Y - 24,
          cz: 0,
          draw: (b) =>
            drawBox3D(g, b, { x: 266, y: FLOOR_Y - 48, z: -32, w: 80, h: 48, d: 64 }, 'amber'),
        });
        sceneItems.push({
          cx: 402,
          cy: FLOOR_Y - 48,
          cz: 0,
          draw: (b) =>
            drawBox3D(g, b, { x: 356, y: FLOOR_Y - 96, z: -32, w: 92, h: 96, d: 64, stamp: 'HIT!' }, 'emerald'),
        });
      }
    }

    // Phase 3 Emerald Unclassified Launch Steps + Falling Habit Stamp
    if (state.phase === 3) {
      const sz = LANE_Z[state.p3Stamp.activeSafeLane];
      sceneItems.push({
        cx: 302,
        cy: FLOOR_Y - 24,
        cz: sz,
        draw: (b) =>
          drawBox3D(g, b, { x: 260, y: FLOOR_Y - 48, z: sz - 28, w: 84, h: 48, d: 56 }, 'emerald'),
      });
      sceneItems.push({
        cx: 404,
        cy: FLOOR_Y - 48,
        cz: sz,
        draw: (b) =>
          drawBox3D(g, b, { x: 356, y: FLOOR_Y - 96, z: sz - 28, w: 96, h: 96, d: 56, stamp: 'BREAK!' }, 'emerald'),
      });
      if (state.p3Stamp.phase === 'slam' && state.p3Stamp.timer <= 20) {
        for (const hl of state.p3Stamp.habitLanes) {
          sceneItems.push({
            cx: 480,
            cy: FLOOR_Y - 45,
            cz: LANE_Z[hl],
            draw: (b) =>
              drawBox3D(
                g,
                b,
                {
                  x: 220,
                  y: FLOOR_Y - 90,
                  z: LANE_Z[hl] - 30,
                  w: 520,
                  h: 90,
                  d: 60,
                  stamp: 'USUAL MOVE',
                },
                'danger'
              ),
          });
        }
      }
    }

    // Floating 3D OVERMIND Octahedron Prism Boss (or exploding shards in early Phase 4)
    if (state.phase < 4) {
      sceneItems.push({
        cx: BOSS_POS.cx,
        cy: BOSS_POS.cy,
        cz: BOSS_POS.cz,
        draw: (b) =>
          drawOctahedron3D(g, b, {
            cx: BOSS_POS.cx,
            cy: BOSS_POS.cy,
            cz: BOSS_POS.cz,
            rx: 54,
            ry: 64,
            rz: 54,
            rotX: state.frame * 0.014,
            rotY: state.frame * 0.024,
            rotZ: Math.sin(state.frame * 0.02) * 0.14,
            eyeLookX: (hero.x - BOSS_POS.cx) / 300,
            eyeLookY: (hero.y - BOSS_POS.cy) / 220,
            angry: state.phase >= 2,
            shieldFront: state.phase === 2 && !state.arenaFlipped,
            weakSpotBack: state.phase === 2 && state.arenaFlipped,
            coreColor: state.phase === 1 ? '#10B981' : state.phase === 2 ? '#F04438' : '#10B981',
          }),
      });
    } else if (state.confettiActive) {
      sceneItems.push({
        cx: BOSS_POS.cx,
        cy: BOSS_POS.cy,
        cz: 0,
        draw: (b) => drawPaperConfetti3D(g, b, state.confetti),
      });
    }

    // 3D Guddu
    sceneItems.push({
      cx: hero.x + hero.w * 0.5,
      cy: hero.y + hero.h * 0.5,
      cz: state.zWorld,
      draw: (b) =>
        drawGuddu3D(g, b, {
          x: hero.x,
          y: hero.y,
          z: state.zWorld,
          w: hero.w,
          h: hero.h,
          d: 26,
          facing: hero.facing,
          vx: hero.vx,
          vy: hero.vy,
          scaleX: hero.scaleX,
          scaleY: hero.scaleY,
          bodyColor: hero.getBodyColor?.() || COLORS.PLAYER_CALM,
          squintLand: hero.landingSquintFrames > 0,
          glanceUp: hero.narratorGlanceTimer > 0,
          isDead: Boolean(hero.dead),
        }),
    });

    renderScene3D(g, state.cam, sceneItems);

    // Top Safe-Zone Boss HP + 3D Control Pill (`y < 100px`)
    g.save();
    g.fillStyle = '#111111';
    g.fillRect(18, 16, 260, 34);
    g.fillStyle = '#FFFDF8';
    g.strokeStyle = '#111111';
    g.lineWidth = 2.5;
    g.fillRect(15, 13, 260, 34);
    g.strokeRect(15, 13, 260, 34);
    g.fillStyle = '#111111';
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const modeCue =
      state.phase === 2
        ? 'Q/E/↻ 90° FLIP'
        : `${LANE_NAME[state.lane]} [S/▼/⇄ 3D]`;
    g.fillText(`3D OVERMIND · HP ${state.bossHp}/3 · ${modeCue}`, 23, 30);

    // Profile Snapshot badge top-right inside top-55% safe margin
    g.fillStyle = '#111111';
    g.fillRect(LOGICAL_WIDTH - 244, 16, 228, 34);
    g.fillStyle = '#FFD60A';
    g.fillRect(LOGICAL_WIDTH - 247, 13, 228, 34);
    g.strokeRect(LOGICAL_WIDTH - 247, 13, 228, 34);
    g.fillStyle = '#111111';
    g.textAlign = 'center';
    g.fillText(`HABIT: ${state.p3PlanLabel}`, LOGICAL_WIDTH - 133, 30);

    const hPt = projectPoint(basis, hero.x + hero.w * 0.5, hero.y - 10, state.zWorld);
    if (!hPt.behind && state.phase !== 2) {
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.fillText(LANE_NAME[state.lane], hPt.sx, Math.max(58, hPt.sy));
    }
    g.restore();

    drawActBannerStamp(g, {
      act: state.actBanner.act,
      subtitleEn: state.actBanner.en,
      subtitleHi: state.actBanner.hi,
      frame: state.actBannerFrames,
      totalFrames: ACT_BANNER_FRAMES,
      y: 58,
      accent: '#F04438',
    });
  },
};

export default levelOrigamiOvermind;
