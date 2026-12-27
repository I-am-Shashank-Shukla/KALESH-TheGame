import { COLORS, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import {
  computeCameraBasis,
  createCamera3D,
  drawBox3D,
  drawFloorQuad3D,
  drawGuddu3D,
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
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor } = tiles;

// Enforce <= 78% jump physics budget across Beat 2 staggered 3D bridge slabs
assertJumpBudget(0, 1.0); // Safe 0.75t..1.0t lane transitions across Beat 2 pit
assertJumpBudget(0, 1.8);

const SPAWN_POS = Object.freeze({
  x: tx(1.3),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const LANE_CYCLE = Object.freeze([0, 1, -1]); // Mid (0) -> Back (+1) -> Front (-1) -> Mid (0)
const LANE_Z = Object.freeze({ '-1': -82, 0: 0, 1: 82 });
const LANE_DEPTH = 66;
const LANE_NAME = Object.freeze({ '-1': 'FRONT', 0: 'MID', 1: 'BACK' });

const SPIKE_WALL = Object.freeze({ x: 196, y: FLOOR_Y - 196, w: 26, h: 196, z: -22, d: 44 });
const PIT_X0 = 312;
const PIT_X1 = 532;
const SLAB_A = Object.freeze({ x: 328, w: 108, lane: -1, y: FLOOR_Y, h: 20 });
const SLAB_B = Object.freeze({ x: 416, w: 108, lane: 0, y: FLOOR_Y, h: 20 });

const CUTTERS = Object.freeze([
  { id: 0, x: 584, w: 54, safeLane: 0, phaseOffset: 0 },
  { id: 1, x: 676, w: 54, safeLane: -1, phaseOffset: 24 },
  { id: 2, x: 768, w: 54, safeLane: 1, phaseOffset: 48 },
]);

const EXIT_DOOR = Object.freeze({
  x: 874,
  y: FLOOR_Y - 64,
  w: 44,
  h: 64,
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

function buildCollisionPlatforms() {
  return [
    { id: 'za_floor_start', x: 0, y: FLOOR_Y, w: PIT_X0, h: FLOOR_H, type: 'solid', customRender: true },
    { id: 'za_slab_a', x: SLAB_A.x, y: FLOOR_Y, w: SLAB_A.w, h: FLOOR_H, type: 'solid', broken: true, customRender: true },
    { id: 'za_slab_b', x: SLAB_B.x, y: FLOOR_Y, w: SLAB_B.w, h: FLOOR_H, type: 'solid', broken: true, customRender: true },
    { id: 'za_floor_end', x: PIT_X1, y: FLOOR_Y, w: LOGICAL_WIDTH - PIT_X1, h: FLOOR_H, type: 'solid', customRender: true },
  ];
}

let state = null;

function createState() {
  return {
    frame: 0,
    lane: 0,
    zWorld: 0,
    perspectiveRevealed: false,
    tiltFrames: 0,
    beat1Cleared: false,
    beat2ScamShown: false,
    beat2ScamFrames: 0,
    beat2Cleared: false,
    beat3Active: false,
    cutterPeriod: 100, // 60f red shadow telegraph + 24f active slam + 16f lift
    actBannerFrames: -1,
    actBanner: { act: '3D BREAK', en: 'Z-AXIS UNLOCKED!', hi: 'Z-AXIS KHUL GAYA!' },
    cam: createCamera3D({
      yaw: 0,
      pitch: 0,
      roll: 0,
      fovDeg: 52,
      dist: 980,
      perspective: 0,
      lookAt: { x: 480, y: 315, z: 0 },
    }),
  };
}

function getTargetCamera(st, hero) {
  if (!st.perspectiveRevealed) {
    return {
      yaw: 0,
      pitch: 0,
      perspective: 0,
      lookAt: { x: 480, y: 315, z: 0 },
    };
  }
  if (st.beat2ScamFrames > 0 && st.beat2ScamFrames <= 26) {
    // Brief flat 0-deg scam snapshot before tilting back to reveal the painted bridge lie!
    return {
      yaw: 0.06,
      pitch: 0.05,
      perspective: 0.18,
      lookAt: { x: 440, y: 325, z: 0 },
    };
  }
  const heroCenter = hero ? hero.x + hero.w * 0.5 : 300;
  const followX = 430 + (heroCenter - 480) * 0.22;
  return {
    yaw: (32 * Math.PI) / 180,
    pitch: (18 * Math.PI) / 180,
    perspective: 1,
    lookAt: { x: followX, y: 325, z: 0 },
  };
}

function shiftLane(st, audio) {
  const idx = LANE_CYCLE.indexOf(st.lane);
  st.lane = LANE_CYCLE[(idx + 1) % LANE_CYCLE.length];
  audio?.play?.('card_slap', { volume: 0.75 });
}

function getCutterState(st, cutter) {
  if (!st.beat3Active) return { phase: 'idle', timer: 0, dropY: FLOOR_Y - 190 };
  const f = (st.frame + cutter.phaseOffset) % st.cutterPeriod;
  if (f < REG_TELL_FRAMES) {
    return { phase: 'telegraph', timer: f, dropY: FLOOR_Y - 190 };
  }
  if (f < REG_TELL_FRAMES + 24) {
    const slamT = Math.min(1, (f - REG_TELL_FRAMES) / 5);
    const topY = FLOOR_Y - 190 + slamT * 114;
    return { phase: 'slam', timer: f - REG_TELL_FRAMES, dropY: topY };
  }
  const liftT = (f - REG_TELL_FRAMES - 24) / 16;
  return { phase: 'lift', timer: f - REG_TELL_FRAMES - 24, dropY: FLOOR_Y - 76 - liftT * 114 };
}

const levelZAxisScam = {
  slug: 'z_axis_scam',
  id: 41,
  code: 'LVL 42',
  name: "WAIT... IT'S 3D?!",
  spawn: { ...SPAWN_POS },
  platforms: buildCollisionPlatforms(),
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...EXIT_DOOR },
  customRender: true,
  customHeroRender: true,
  action3dMode: 'zshift',
  narratorIntro: 'Dead end? Or are you missing a dimension?',
  narratorShame: 'Stuck in 2D thinking again.',
  narratorZeroDeath: 'Found the hidden Z-axis and strolled straight around the scam.',
  clearTitle: 'LVL 42 CLEARED — Z-AXIS SCAM BROKEN!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Press S / Down / Shift (or tap [⇄ 3D] on mobile) to shift depth lanes! Walk behind the wall in Back lane, step Front -> Mid on the real bridge slabs, and weave Mid -> Front -> Back past the cutters.',
    sound: 'yaad_aya',
  },
  roasts: [
    'Paper-thin wall beat you because you stayed flat.',
    'Painted bridge had zero depth behind it!',
    'Watch the 60-frame red floor shadow before cutting across.',
  ],

  init(ctx) {
    state = createState();
    ctx.world.level.platforms = buildCollisionPlatforms();
    ctx.ui?.setAction3dButton?.('zshift');
  },

  onRespawn(ctx) {
    state = createState();
    ctx.world.level.platforms = buildCollisionPlatforms();
    ctx.ui?.setAction3dButton?.('zshift');
  },

  dispose(ctx) {
    ctx.ui?.setAction3dButton?.('none');
  },

  getLevelState() {
    if (!state) return null;
    return {
      lane: state.lane,
      zWorld: state.zWorld,
      perspectiveRevealed: state.perspectiveRevealed,
      beat1Cleared: state.beat1Cleared,
      beat2Cleared: state.beat2Cleared,
      beat3Active: state.beat3Active,
      cutters: CUTTERS.map((c) => {
        const cs = getCutterState(state, c);
        return { id: c.id, x: c.x, w: c.w, safeLane: c.safeLane, phase: cs.phase };
      }),
    };
  },

  update(ctx) {
    if (!state) state = createState();
    state.frame += 1;
    const hero = ctx.hero;
    const heroCx = hero.x + hero.w * 0.5;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }

    // Trigger 3D dimension reveal once hero nears the unjumpable wall
    if (!state.perspectiveRevealed && heroCx >= 104) {
      state.perspectiveRevealed = true;
      state.actBannerFrames = 0;
      playActBannerAudio(ctx.audio);
      ctx.audio.play('record_scratch');
      ctx.narrator.say(
        i18n.pick('Dead end. Go home. Wait... press S / ▼ / ⇄ 3D!', 'Rasta band. Ghar ja. S / ▼ / ⇄ 3D daba!'),
        3000
      );
    }

    // Z-Lane shift input (desktop S / Down / Shift OR mobile [⇄ 3D] button)
    const wantsShift = Boolean(ctx.input?.zShiftJustPressed || ctx.input?.action3dJustPressed);
    if (wantsShift && state.perspectiveRevealed) {
      shiftLane(state, ctx.audio);
    }

    // Smooth depth transition
    const targetZ = LANE_Z[state.lane] ?? 0;
    state.zWorld += (targetZ - state.zWorld) * 0.3;

    // Beat 2 camera brief flat tease right as player leaves the wall
    if (!state.beat2ScamShown && heroCx >= 278) {
      state.beat2ScamShown = true;
      state.beat2ScamFrames = 1;
      ctx.narrator.say(
        i18n.pick('Nice solid bridge ahead. Definitely real.', 'Aage pakka bridge hai. Bilkul asli.'),
        2200
      );
    }
    if (state.beat2ScamFrames > 0 && state.beat2ScamFrames <= 30) {
      state.beat2ScamFrames += 1;
      if (state.beat2ScamFrames === 27) {
        ctx.audio.play('aayein');
        ctx.narrator.say(
          i18n.pick('Fake painted wall bridge! Shift Front -> Mid!', 'Deewar pe paint tha! Front -> Mid pe aa!'),
          2600
        );
      }
    }

    // Activate lane-specific bridge slabs cleanly BEFORE stepPlayerPhysics
    const slabA = ctx.world.platforms.find((p) => p.id === 'za_slab_a');
    const slabB = ctx.world.platforms.find((p) => p.id === 'za_slab_b');
    if (slabA) slabA.broken = Math.abs(state.zWorld - LANE_Z[SLAB_A.lane]) > 34;
    if (slabB) slabB.broken = Math.abs(state.zWorld - LANE_Z[SLAB_B.lane]) > 34;

    // Smooth camera morph
    const targetCam = getTargetCamera(state, hero);
    const lerpRate = !state.perspectiveRevealed ? 0.16 : state.beat2ScamFrames <= 26 ? 0.24 : 0.12;
    lerpCamera3D(state.cam, targetCam, lerpRate);

    // Beat 1: paper-thin Spike Wall check in Mid lane (Z = 0), forgiving once player starts shifting out (`lane !== 0`)
    if (
      state.lane === 0 &&
      Math.abs(state.zWorld) < 32 &&
      hero.x + hero.w > SPIKE_WALL.x + 4 &&
      hero.x < SPIKE_WALL.x + SPIKE_WALL.w - 4 &&
      hero.y + hero.h > SPIKE_WALL.y + 8
    ) {
      ctx.die(
        i18n.pick('Ran straight into a flat 2D wall.', 'Seedha 2D deewar mein ghus gaya.'),
        'bonk',
        { reason: 'wall_spike_2d', cause: 'spike' }
      );
      return;
    }

    if (!state.beat1Cleared && heroCx > SPIKE_WALL.x + SPIKE_WALL.w + 18 && state.lane !== 0) {
      state.beat1Cleared = true;
      ctx.audio.play('marks_ding');
      ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
      ctx.narrator.say(
        i18n.pick('WAIT. YOU HAVE A Z-AXIS?!', 'Ruk. Tere paas Z-axis kahan se aaya?!'),
        2400
      );
    }

    // Beat 2: painted bridge pit check
    if (hero.y + hero.h > FLOOR_Y + 28 && heroCx >= PIT_X0 - 8 && heroCx <= PIT_X1 + 8) {
      ctx.die(
        i18n.pick('That bridge was painted on the back wall.', 'Woh bridge sirf peeche painting thi.'),
        'faaah',
        { reason: 'fake_painted_bridge', cause: 'pit' }
      );
      return;
    }

    if (!state.beat2Cleared && heroCx >= PIT_X1 + 16) {
      state.beat2Cleared = true;
      state.beat3Active = true;
      ctx.audio.play('marks_ding');
      ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
      ctx.narrator.say(
        i18n.pick('Watch the red lane shadows: Mid -> Front -> Back!', 'Red shadow dekh ke lane badal: Mid -> Front -> Back!'),
        2800
      );
    }

    // Beat 3: 3D Paper-Cutter slams
    if (state.beat3Active) {
      for (const c of CUTTERS) {
        const cs = getCutterState(state, c);
        if (cs.phase === 'telegraph' && cs.timer === 1 && Math.abs(heroCx - c.x) < 220) {
          ctx.audio.play('siren_ticker');
        }
        if (cs.phase === 'slam' && cs.timer === 2 && Math.abs(heroCx - c.x) < 240) {
          ctx.audio.play('stamp_thud');
        }
        if (cs.phase === 'slam' && cs.dropY + 76 >= FLOOR_Y - 34) {
          const hitX = hero.x + hero.w > c.x + 6 && hero.x < c.x + c.w - 6;
          if (hitX) {
            const safeCenterZ = LANE_Z[c.safeLane];
            if (Math.abs(state.zWorld - safeCenterZ) > 34 && hero.y + hero.h > cs.dropY + 8) {
              ctx.die(
                i18n.pick('Sliced by a 3D paper cutter!', '3D paper cutter ne kaat diya!'),
                'chappal_slap',
                { reason: 'cutter_3d', cause: 'crusher' }
              );
              return;
            }
          }
        }
      }
    }
  },

  draw(_ctx, g) {
    if (!state) return;
    const basis = computeCameraBasis(state.cam);

    // 0. 3D Floor Thickness Skirts rendered BEFORE top lane strips so lane quads & cutter shadows stay 100% visible!
    drawBox3D(
      g,
      basis,
      { x: 0, y: FLOOR_Y + 2, z: -115, w: PIT_X0, h: 46, d: 230 },
      'paper'
    );
    drawBox3D(
      g,
      basis,
      { x: PIT_X1, y: FLOOR_Y + 2, z: -115, w: LOGICAL_WIDTH - PIT_X1, h: 46, d: 230 },
      'paper'
    );

    // 1. Floor Lanes Pass (Front -1, Mid 0, Back +1) drawn cleanly first
    for (const laneId of [-1, 0, 1]) {
      const z0 = LANE_Z[laneId] - LANE_DEPTH * 0.5;
      const activeLane = state.lane === laneId;
      const laneTint = activeLane ? '#FFFDF8' : '#EFECE4';
      const border = activeLane ? '#111111' : '#8C8476';

      // Start floor deck
      drawFloorQuad3D(g, basis, {
        x: 0,
        y: FLOOR_Y,
        z: z0,
        w: PIT_X0,
        d: LANE_DEPTH,
        fill: laneTint,
        stroke: border,
        lineWidth: activeLane ? 2.4 : 1.5,
      });

      // End floor deck
      drawFloorQuad3D(g, basis, {
        x: PIT_X1,
        y: FLOOR_Y,
        z: z0,
        w: LOGICAL_WIDTH - PIT_X1,
        d: LANE_DEPTH,
        fill: laneTint,
        stroke: border,
        lineWidth: activeLane ? 2.4 : 1.5,
      });
    }

    // Back-wall fake painted 2D bridge poster (clearly flat at Z = +124)
    drawFloorQuad3D(g, basis, {
      x: PIT_X0,
      y: FLOOR_Y,
      z: 118,
      w: PIT_X1 - PIT_X0,
      d: 14,
      fill: '#FFD60A',
      stroke: '#111111',
      lineWidth: 2,
      label: state.perspectiveRevealed ? 'PAINTED FAKE' : 'BRIDGE',
    });

    // Bridge gap 3D guide warning outline + lane depth rails
    if (state.perspectiveRevealed) {
      drawShadow3D(g, basis, ctxHeroCx(), FLOOR_Y, state.zWorld, 15, 0.3);
      for (const c of CUTTERS) {
        const cs = getCutterState(state, c);
        if (cs.phase === 'telegraph' || cs.phase === 'slam') {
          const pulse = cs.phase === 'slam' ? 0.52 : 0.16 + 0.25 * (cs.timer / REG_TELL_FRAMES);
          for (const lid of [-1, 0, 1]) {
            if (lid === c.safeLane) continue;
            drawFloorQuad3D(g, basis, {
              x: c.x,
              y: FLOOR_Y - 1,
              z: LANE_Z[lid] - LANE_DEPTH * 0.45,
              w: c.w,
              d: LANE_DEPTH * 0.9,
              fill: `rgba(240, 68, 56, ${pulse.toFixed(3)})`,
              stroke: '#F04438',
              lineWidth: 2,
              hatchDanger: true,
              label: cs.phase === 'telegraph' ? '!' : null,
            });
          }
          // Emerald safe-lane indicator
          drawFloorQuad3D(g, basis, {
            x: c.x,
            y: FLOOR_Y - 1,
            z: LANE_Z[c.safeLane] - LANE_DEPTH * 0.42,
            w: c.w,
            d: LANE_DEPTH * 0.84,
            fill: 'rgba(16, 185, 129, 0.22)',
            stroke: '#10B981',
            lineWidth: 2,
            label: 'SAFE',
          });
        }
      }
    }

    // 2. Painter-Sorted 3D World Objects (Real bridge slabs, Spike Wall, Cutters, Exit Door, Guddu!)
    const sceneItems = [];

    // Real Beat 2 Slabs
    sceneItems.push({
      cx: SLAB_A.x + SLAB_A.w * 0.5,
      cy: FLOOR_Y + 12,
      cz: LANE_Z[SLAB_A.lane],
      draw: (b) =>
        drawBox3D(
          g,
          b,
          {
            x: SLAB_A.x,
            y: FLOOR_Y,
            z: LANE_Z[SLAB_A.lane] - LANE_DEPTH * 0.45,
            w: SLAB_A.w,
            h: 24,
            d: LANE_DEPTH * 0.9,
            stamp: state.perspectiveRevealed ? 'FRONT' : null,
            stampColor: '#047857',
          },
          'emerald'
        ),
    });
    sceneItems.push({
      cx: SLAB_B.x + SLAB_B.w * 0.5,
      cy: FLOOR_Y + 12,
      cz: LANE_Z[SLAB_B.lane],
      draw: (b) =>
        drawBox3D(
          g,
          b,
          {
            x: SLAB_B.x,
            y: FLOOR_Y,
            z: LANE_Z[SLAB_B.lane] - LANE_DEPTH * 0.45,
            w: SLAB_B.w,
            h: 24,
            d: LANE_DEPTH * 0.9,
            stamp: state.perspectiveRevealed ? 'MID' : null,
            stampColor: '#047857',
          },
          'emerald'
        ),
    });

    // Paper-thin Spike Wall in Mid Lane (`Z = 0`)
    sceneItems.push({
      cx: SPIKE_WALL.x + SPIKE_WALL.w * 0.5,
      cy: SPIKE_WALL.y + SPIKE_WALL.h * 0.5,
      cz: 0,
      draw: (b) =>
        drawBox3D(
          g,
          b,
          {
            x: SPIKE_WALL.x,
            y: SPIKE_WALL.y,
            z: SPIKE_WALL.z,
            w: SPIKE_WALL.w,
            h: SPIKE_WALL.h,
            d: SPIKE_WALL.d,
            stamp: 'NOPE',
          },
          'danger'
        ),
    });

    // 3D Guillotine Cutters
    for (const c of CUTTERS) {
      const cs = getCutterState(state, c);
      for (const lid of [-1, 0, 1]) {
        if (lid === c.safeLane) continue;
        const cz = LANE_Z[lid];
        sceneItems.push({
          cx: c.x + c.w * 0.5,
          cy: cs.dropY + 38,
          cz,
          draw: (b) =>
            drawBox3D(
              g,
              b,
              {
                x: c.x + 2,
                y: cs.dropY,
                z: cz - LANE_DEPTH * 0.42,
                w: c.w - 4,
                h: 76,
                d: LANE_DEPTH * 0.84,
                stamp: 'CUT',
              },
              'danger'
            ),
        });
      }
    }

    // 3D Emerald Exit Door spanning end lanes cleanly
    sceneItems.push({
      cx: EXIT_DOOR.x + EXIT_DOOR.w * 0.5,
      cy: EXIT_DOOR.y + EXIT_DOOR.h * 0.5,
      cz: 0,
      draw: (b) =>
        drawBox3D(
          g,
          b,
          {
            x: EXIT_DOOR.x,
            y: EXIT_DOOR.y,
            z: -86,
            w: EXIT_DOOR.w,
            h: EXIT_DOOR.h,
            d: 172,
            stamp: 'EXIT',
            stampColor: '#FFFDF8',
          },
          'emerald'
        ),
    });

    // 3D Guddu!
    const p = _ctx.hero;
    sceneItems.push({
      cx: p.x + p.w * 0.5,
      cy: p.y + p.h * 0.5,
      cz: state.zWorld,
      draw: (b) =>
        drawGuddu3D(g, b, {
          x: p.x,
          y: p.y,
          z: state.zWorld,
          w: p.w,
          h: p.h,
          d: 26,
          facing: p.facing,
          vx: p.vx,
          vy: p.vy,
          scaleX: p.scaleX,
          scaleY: p.scaleY,
          bodyColor: p.getBodyColor?.() || COLORS.PLAYER_CALM,
          panicFactor: p.panicFactor || 0,
          squintLand: p.landingSquintFrames > 0,
          glanceUp: p.narratorGlanceTimer > 0,
          isDead: Boolean(p.dead),
        }),
    });

    renderScene3D(g, state.cam, sceneItems);

    // Compact 3D Lane Indicator Pill in safe zone (top-left)
    if (state.perspectiveRevealed) {
      g.save();
      g.fillStyle = '#111111';
      g.fillRect(18, 16, 250, 30);
      g.fillStyle = '#FFFDF8';
      g.strokeStyle = '#111111';
      g.lineWidth = 2.5;
      g.fillRect(15, 13, 250, 30);
      g.strokeRect(15, 13, 250, 30);
      g.fillStyle = '#111111';
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(`Z-LANE: ${LANE_NAME[state.lane]} [S / ▼ / ⇄ 3D]`, 24, 28);

      const hPt = projectPoint(basis, p.x + p.w * 0.5, p.y - 10, state.zWorld);
      if (!hPt.behind) {
        g.fillStyle = '#111111';
        g.font = '800 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText(LANE_NAME[state.lane], hPt.sx, Math.max(54, hPt.sy));
      }
      g.restore();
    }

    drawActBannerStamp(g, {
      act: state.actBanner.act,
      subtitleEn: state.actBanner.en,
      subtitleHi: state.actBanner.hi,
      frame: state.actBannerFrames,
      totalFrames: ACT_BANNER_FRAMES,
      y: 56,
      accent: '#10B981',
    });

    function ctxHeroCx() {
      return _ctx.hero.x + _ctx.hero.w * 0.5;
    }
  },
};

export default levelZAxisScam;
