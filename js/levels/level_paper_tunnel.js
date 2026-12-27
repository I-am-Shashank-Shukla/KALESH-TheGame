import { COLORS, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import {
  computeCameraBasis,
  createCamera3D,
  drawBox3D,
  drawFloorQuad3D,
  drawGuddu3D,
  drawPaperConfetti3D,
  drawShadow3D,
  lerpCamera3D,
  projectPoint,
  renderScene3D,
} from '../systems/paper3D.js';
import { tiles } from '../utils/tiles.js';
import {
  REG_TELL_FRAMES,
  assertJumpBudget,
  hashSeed,
  mulberry32,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE } = tiles;

// Enforce <= 78% jump reach over tunnel hurdles (`h = 54px <= 90px` max safe hop)
assertJumpBudget(54 / TILE, 0);

const LANE_WIDTH = 96;
const LANE_CENTERS = Object.freeze({ '-1': -LANE_WIDTH, 0: 0, 1: LANE_WIDTH });
const RUN_SPEED = 450; // 7.5 px/frame -> crisp ~27s runway to exit portal
const TRACK_END_Z = 12000;
const SEG_LEN = 220;

// Beat 1 + 2 + 3 Deterministic Track Layout
const HURDLES = Object.freeze([
  { id: 'h1', z: 1480, d: 34, h: 52, lanes: [0] },
  { id: 'h2', z: 2400, d: 34, h: 50, lanes: [-1, 0, 1] }, // 3-lane jump hurdle
  { id: 'h3', z: 4250, d: 34, h: 54, lanes: [-1, 0] },
]);

const CRUMBLE_GAPS = Object.freeze([
  { z0: 3220, z1: 3640, missingLanes: [-1, 1] }, // Side lanes crumble -> Center lane stays solid
  { z0: 6160, z1: 6680, missingLanes: [0, 1] }, // Post-cardboard-trap track shifts Left (-1)!
]);

const CARDBOARD_ARCH_Z = 6020;
const CARDBOARD_SPIKE_Z0 = 6090;
const CARDBOARD_SPIKE_Z1 = 6210;
const RAMP_Z0 = 10900;
const RAMP_Z1 = 11420;
const PORTAL_Z = 11920;

const SPAWN_POS = Object.freeze({
  x: LOGICAL_WIDTH * 0.5 - PHYSICS.PLAYER_WIDTH * 0.5,
  y: FLOOR_Y - PHYSICS.PLAYER_HEIGHT,
});

// Flat solid backing floor so stepPlayerPhysics handles crisp jump/coyote/buffer/land sounds identically
const RUNWAY_FLOOR = Object.freeze({
  id: 'pt_floor',
  x: 0,
  y: FLOOR_Y,
  w: LOGICAL_WIDTH,
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('paper_tunnel', attempt));
  const speedParticles = [];
  for (let i = 0; i < 18; i++) {
    speedParticles.push({
      x: (i % 2 === 0 ? -1 : 1) * (175 + rng() * 140),
      y: FLOOR_Y - 220 + rng() * 200,
      z: 200 + rng() * 1400,
      w: 14,
      h: 4,
      rx: 0,
      ry: 0,
      rz: 0,
      color: i % 3 === 0 ? '#FFD60A' : i % 3 === 1 ? '#10B981' : '#FFFDF8',
      tri: false,
    });
  }
  return {
    frame: 0,
    lane: 0,
    xWorld: 0, // interpolated world X in [-96 .. +96]
    zRunner: 140,
    laneTimeFrames: { '-1': 0, 0: 0, 1: 0 },
    bufferedShift: 0,
    cardboardTipping: false,
    cardboardTilt: 0, // 0 upright -> 1 flat on ground
    cardboardNoticePlayed: false,
    stamps: [
      { id: 0, triggerZ: 7600, landZ: 8050, triggered: false, timer: 0, targetLane: 0, hit: false },
      { id: 1, triggerZ: 9100, landZ: 9550, triggered: false, timer: 0, targetLane: 0, hit: false },
    ],
    rampLaunched: false,
    portalCleared: false,
    speedParticles,
    cam: createCamera3D({
      yaw: 0,
      pitch: 0.28,
      roll: 0,
      fovDeg: 62,
      dist: 420,
      perspective: 1,
      camPos: { x: 0, y: FLOOR_Y - 134, z: -120 },
      lookAt: { x: 0, y: FLOOR_Y - 40, z: 580 },
    }),
  };
}

function getPreferredHabitLane(st) {
  let best = 0;
  let bestCount = -1;
  for (const lid of [-1, 0, 1]) {
    if (st.laneTimeFrames[lid] > bestCount) {
      bestCount = st.laneTimeFrames[lid];
      best = lid;
    }
  }
  return best;
}

function isLaneMissingFloor(z, laneId) {
  for (const gap of CRUMBLE_GAPS) {
    if (z >= gap.z0 && z <= gap.z1 && gap.missingLanes.includes(laneId)) {
      return true;
    }
  }
  if (z > RAMP_Z1 && z < PORTAL_Z + 200) return true; // Final ramp launch chasm into portal!
  return false;
}

const levelPaperTunnel = {
  slug: 'paper_tunnel',
  id: 43,
  code: 'LVL 44',
  name: 'INTO THE SCREEN',
  spawn: { ...SPAWN_POS },
  platforms: [{ ...RUNWAY_FLOOR }],
  hazards: [],
  entities: [],
  triggers: [],
  exit: {
    x: LOGICAL_WIDTH * 0.5 - 30,
    y: 0,
    w: 60,
    h: 540,
    disabled: true, // Triggered smoothly when runner reaches Z >= PORTAL_Z
    hidden: true,
    customRender: true,
  },
  customRender: true,
  customHeroRender: true,
  hide2dScars: true,
  action3dMode: 'none',
  narratorIntro: 'Use Left / Right to weave lanes and Space to jump into the screen!',
  narratorShame: 'Fell for the cardboard finish prop.',
  narratorZeroDeath: 'Dodged cardboard lies, out-baited the stamps, and launched cleanly through the portal!',
  clearTitle: 'LVL 44 CLEARED — NO CARDBOARD CUTOUTS!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Tap Left/Right to weave 3 lanes and Space/Jump over red hurdles! Before the glowing FINISH arch, dodge LEFT to avoid the spikes behind the cardboard prop. Bait one lane then cut clear during Beat 3 red stamp telegraphs!',
    sound: 'yaad_aya',
  },
  roasts: [
    'Center track stops right after the fake FINISH sign!',
    'Red 60-frame squares mark which lane gets stamped.',
    'Jump earlier over wide red barriers.',
  ],

  init(ctx) {
    state = createState(ctx.attempt || 1);
    ctx.ui?.setAction3dButton?.('none');
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt || 1);
    ctx.ui?.setAction3dButton?.('none');
  },

  dispose(ctx) {
    ctx.ui?.setAction3dButton?.('none');
  },

  getLevelState() {
    if (!state) return null;
    return {
      lane: state.lane,
      xWorld: state.xWorld,
      zRunner: state.zRunner,
      trackEndZ: TRACK_END_Z,
      cardboardTipping: state.cardboardTipping,
      cardboardTilt: state.cardboardTilt,
      rampLaunched: state.rampLaunched,
      portalCleared: state.portalCleared,
      stamps: state.stamps.map((s) => ({ ...s })),
      hurdles: HURDLES.map((h) => ({ ...h })),
      gaps: CRUMBLE_GAPS.map((g) => ({ ...g })),
      cardboardArchZ: CARDBOARD_ARCH_Z,
    };
  },

  update(ctx, dt) {
    if (!state) state = createState(ctx.attempt || 1);
    state.frame += 1;
    const hero = ctx.hero;

    // 1. Snappy 3-lane switching via Left/Right edges
    const stepLeft = Boolean(ctx.input?.leftJustPressed);
    const stepRight = Boolean(ctx.input?.rightJustPressed);
    if (stepLeft && !stepRight) {
      state.lane = Math.max(-1, state.lane - 1);
      ctx.audio.play('mouse_click', { volume: 0.7 });
    } else if (stepRight && !stepLeft) {
      state.lane = Math.min(1, state.lane + 1);
      ctx.audio.play('mouse_click', { volume: 0.7 });
    }

    // Smooth 8-frame slide toward target lane
    const targetX = LANE_CENTERS[state.lane] ?? 0;
    state.xWorld += (targetX - state.xWorld) * 0.34;
    if (Math.abs(targetX - state.xWorld) < 0.8) state.xWorld = targetX;

    // Keep internal 2D hero anchored horizontally to visual lane (so 2D jump/cut/squash works untouched!)
    hero.vx = 0;
    hero.x = LOGICAL_WIDTH * 0.5 + state.xWorld - hero.w * 0.5;
    hero.facing = stepLeft ? -1 : 1;

    // Track runner forward down +Z highway
    state.zRunner += RUN_SPEED * dt;
    state.laneTimeFrames[state.lane] += 1;

    // Animate speed paper confetti streaks scrolling past camera
    for (const sp of state.speedParticles) {
      sp.z -= RUN_SPEED * 1.4 * dt;
      sp.rz += 0.08;
      if (sp.z < 0) sp.z += 1600;
    }

    // Update 3rd-person Chase Camera & Beat 3 dramatic highway roll banking
    let targetRoll = 0;
    if (state.zRunner >= 7400 && state.zRunner < 9000) targetRoll = (13.5 * Math.PI) / 180;
    else if (state.zRunner >= 9000 && state.zRunner < 10800) targetRoll = (-13.5 * Math.PI) / 180;

    state.cam.camPos = {
      x: state.xWorld * 0.36,
      y: FLOOR_Y - 134 - Math.max(0, FLOOR_Y - (hero.y + hero.h)) * 0.25,
      z: state.zRunner - 265,
    };
    state.cam.lookAt = {
      x: state.xWorld * 0.14,
      y: FLOOR_Y - 40,
      z: state.zRunner + 430,
    };
    lerpCamera3D(state.cam, { roll: targetRoll }, 0.11);

    const heroHeightAboveFloor = FLOOR_Y - (hero.y + hero.h);

    // Beat 1 Hurdle collision
    for (const hd of HURDLES) {
      if (
        Math.abs(state.zRunner - hd.z) <= hd.d * 0.5 + 10 &&
        heroHeightAboveFloor < hd.h - 10
      ) {
        const hitLane = hd.lanes.some(
          (l) => Math.abs(state.xWorld - LANE_CENTERS[l]) <= LANE_WIDTH * 0.44
        );
        if (hitLane) {
          ctx.die(
            i18n.pick('Tripped over a 3D red hurdle!', '3D hurdle se takra gaya!'),
            'bonk',
            { reason: 'hurdle_3d', cause: 'spike' }
          );
          return;
        }
      }
    }

    // Beat 2: Cardboard Finish Prop Reveal & Tipping (45f before impact!)
    if (!state.cardboardNoticePlayed && state.zRunner >= 5050) {
      state.cardboardNoticePlayed = true;
      ctx.narrator.say(
        i18n.pick('Whoa! Huge emerald FINISH line ahead!', 'Arre waah! FINISH gate saamne aa gaya!'),
        2200
      );
    }
    if (!state.cardboardTipping && state.zRunner >= CARDBOARD_ARCH_Z - 45 * (RUN_SPEED / 60)) {
      state.cardboardTipping = true;
      ctx.audio.play('record_scratch');
      ctx.narrator.say(
        i18n.pick('Cardboard cutout. Classic! Track goes LEFT!', 'Gatte ka gate tha! Track LEFT gaya!'),
        2600
      );
      ctx.notifyPredictionOutsmarted?.({ heroX: hero.x, heroY: hero.y });
    }
    if (state.cardboardTipping && state.cardboardTilt < 1) {
      state.cardboardTilt = Math.min(1, state.cardboardTilt + 1 / 16);
    }

    // Cardboard Spikes directly behind prop in Center & Right lanes
    if (
      state.zRunner >= CARDBOARD_SPIKE_Z0 &&
      state.zRunner <= CARDBOARD_SPIKE_Z1 &&
      heroHeightAboveFloor < 38 &&
      state.xWorld > LANE_CENTERS[-1] + LANE_WIDTH * 0.46
    ) {
      ctx.die(
        i18n.pick('Cardboard cutout hid real spikes!', 'Gatte ke peeche asli spikes the!'),
        'wrong',
        { reason: 'cardboard_finish_spike', cause: 'spike' }
      );
      return;
    }

    // Crumbling Tile Gaps & Post-Finish Track Shift Check
    if (heroHeightAboveFloor <= 6 && !state.rampLaunched) {
      const nearestLane = Math.abs(state.xWorld - LANE_CENTERS[-1]) < 40
        ? -1
        : Math.abs(state.xWorld - LANE_CENTERS[1]) < 40
          ? 1
          : 0;
      if (isLaneMissingFloor(state.zRunner, nearestLane)) {
        ctx.die(
          i18n.pick('Fell through a missing tunnel lane!', 'Tunnel ke khali gap mein gir gaya!'),
          'faaah',
          { reason: 'tunnel_gap', cause: 'pit' }
        );
        return;
      }
    }

    // Beat 3: Habit Lane Stamps (`60`-frame red square telegraph!)
    for (const st of state.stamps) {
      if (!st.triggered && state.zRunner >= st.triggerZ) {
        st.triggered = true;
        st.targetLane = getPreferredHabitLane(state);
        st.timer = 0;
        ctx.audio.play('siren_ticker');
        ctx.narrator.say(
          i18n.pick('Your favorite lane is marked! Cut left or right!', 'Teri favorite lane pe stamp aane wala hai! Side kat!'),
          2200
        );
      }
      if (st.triggered && !st.hit) {
        st.timer += 1;
        if (st.timer === REG_TELL_FRAMES) {
          ctx.audio.play('stamp_thud');
        }
        if (st.timer >= REG_TELL_FRAMES && st.timer <= REG_TELL_FRAMES + 18) {
          if (
            Math.abs(state.zRunner - st.landZ) <= 56 &&
            Math.abs(state.xWorld - LANE_CENTERS[st.targetLane]) <= LANE_WIDTH * 0.45 &&
            heroHeightAboveFloor < 64
          ) {
            ctx.die(
              i18n.pick('Predicted your favorite lane and stamped you flat.', 'Pasandida lane pe hi 3D stamp maar diya!'),
              'chappal_slap',
              { reason: 'lane_stamp_3d', cause: 'crusher' }
            );
            return;
          }
        }
        if (st.timer >= REG_TELL_FRAMES + 24) st.hit = true;
      }
    }

    // Finale Emerald Launch Ramp -> Soar into 3D Exit Portal!
    if (!state.rampLaunched && state.zRunner >= RAMP_Z0 + 360) {
      state.rampLaunched = true;
      hero.vy = -780;
      hero.grounded = false;
      ctx.audio.play('phys_jump');
      ctx.audio.play('marks_ding');
      ctx.notifyPredictionOutsmarted?.({ heroX: hero.x, heroY: hero.y });
      ctx.narrator.say(
        i18n.pick('FULL SEND INTO THE PORTAL!', 'SEEDHA PORTAL KE ANDAR!'),
        2200
      );
    }

    if (!state.portalCleared && state.zRunner >= PORTAL_Z) {
      state.portalCleared = true;
      ctx.win();
    }
  },

  draw(_ctx, g) {
    if (!state) return;
    const basis = computeCameraBasis(state.cam);

    // 1. Track Ribbon Segments (`FLOOR` pass: sorted far -> near for crisp vanishing highway)
    const minSeg = Math.max(0, Math.floor((state.zRunner - 180) / SEG_LEN));
    const maxSeg = Math.min(Math.ceil(TRACK_END_Z / SEG_LEN), minSeg + 18);

    for (let sIdx = maxSeg; sIdx >= minSeg; sIdx--) {
      const z0 = sIdx * SEG_LEN;
      const z1 = z0 + SEG_LEN;
      const zMid = (z0 + z1) * 0.5;
      for (const lid of [-1, 0, 1]) {
        const missing = isLaneMissingFloor(zMid, lid);
        const upcomingGap = isLaneMissingFloor(zMid, lid);
        const x0 = LANE_CENTERS[lid] - LANE_WIDTH * 0.48;
        const w = LANE_WIDTH * 0.96;

        if (missing) {
          // Subtle 60f+ warning outline for crumbled gaps ahead
          if (zMid > RAMP_Z1) continue;
          drawFloorQuad3D(g, basis, {
            x: x0,
            y: FLOOR_Y + 4,
            z: z0 + 6,
            w,
            d: SEG_LEN - 12,
            fill: 'rgba(240, 68, 56, 0.16)',
            stroke: '#F04438',
            lineWidth: 2,
            hatchDanger: true,
          });
          continue;
        }

        const isLaunchRamp = z0 >= RAMP_Z0 && z0 <= RAMP_Z1;
        const isCurrent = state.lane === lid;
        const fill = isLaunchRamp
          ? '#10B981'
          : isCurrent
            ? '#FFFDF8'
            : (sIdx + Math.abs(lid)) % 2 === 0
              ? '#F2EEE4'
              : '#E6E0D3';
        drawFloorQuad3D(g, basis, {
          x: x0,
          y: FLOOR_Y,
          z: z0,
          w,
          d: SEG_LEN,
          fill,
          stroke: upcomingGap ? '#F04438' : '#111111',
          lineWidth: 2,
        });
      }
    }

    // 60-frame red stamp floor previews
    for (const st of state.stamps) {
      if (st.triggered && !st.hit) {
        const warnAlpha = st.timer >= REG_TELL_FRAMES ? 0.55 : 0.18 + 0.3 * (st.timer / REG_TELL_FRAMES);
        drawFloorQuad3D(g, basis, {
          x: LANE_CENTERS[st.targetLane] - LANE_WIDTH * 0.46,
          y: FLOOR_Y - 1,
          z: st.landZ - 55,
          w: LANE_WIDTH * 0.92,
          d: 110,
          fill: `rgba(240, 68, 56, ${warnAlpha.toFixed(3)})`,
          stroke: '#F04438',
          lineWidth: 2.5,
          hatchDanger: true,
          label: 'STAMP!',
        });
      }
    }

    // Cardboard Arch Flat-Tipped Prop when tilted on floor
    if (state.cardboardTipping) {
      const tipFrac = state.cardboardTilt;
      if (tipFrac > 0.75) {
        drawFloorQuad3D(g, basis, {
          x: LANE_CENTERS[0] - 46,
          y: FLOOR_Y - 2,
          z: CARDBOARD_ARCH_Z,
          w: 92,
          d: 115,
          fill: '#D8C7A8',
          stroke: '#111111',
          lineWidth: 2,
          label: 'CARDBOARD',
        });
      }
    }

    // Guddu Contact Shadow
    drawShadow3D(g, basis, state.xWorld, FLOOR_Y, state.zRunner, 16, 0.32);

    // 2. World Objects Painter Sort
    const sceneItems = [];
    const maxDrawZ = state.zRunner + 3200;
    const minDrawZ = state.zRunner - 140;

    // Speed paper confetti in periphery
    const speedWorld = state.speedParticles.map((sp) => ({
      ...sp,
      z: state.zRunner + sp.z,
      y: FLOOR_Y - 190 + (sp.y % 180),
    }));
    sceneItems.push({
      cx: 0,
      cy: FLOOR_Y - 90,
      cz: state.zRunner + 700,
      draw: (b) => drawPaperConfetti3D(g, b, speedWorld),
    });

    // Hurdles
    for (const hd of HURDLES) {
      if (hd.z < minDrawZ || hd.z > maxDrawZ) continue;
      for (const lid of hd.lanes) {
        const lx = LANE_CENTERS[lid] - LANE_WIDTH * 0.44;
        sceneItems.push({
          cx: LANE_CENTERS[lid],
          cy: FLOOR_Y - hd.h * 0.5,
          cz: hd.z,
          draw: (b) =>
            drawBox3D(
              g,
              b,
              {
                x: lx,
                y: FLOOR_Y - hd.h,
                z: hd.z - hd.d * 0.5,
                w: LANE_WIDTH * 0.88,
                h: hd.h,
                d: hd.d,
                stamp: 'JUMP',
              },
              'danger'
            ),
        });
      }
    }

    // Cardboard "FINISH" Arch (`CARDBOARD_ARCH_Z`) + Spikes behind it!
    if (CARDBOARD_ARCH_Z >= minDrawZ && CARDBOARD_ARCH_Z <= maxDrawZ && state.cardboardTilt < 0.78) {
      const shrinkH = Math.max(12, 128 * (1 - state.cardboardTilt));
      sceneItems.push({
        cx: 0,
        cy: FLOOR_Y - shrinkH * 0.5,
        cz: CARDBOARD_ARCH_Z,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            {
              x: -56,
              y: FLOOR_Y - shrinkH,
              z: CARDBOARD_ARCH_Z - 6,
              w: 112,
              h: shrinkH,
              d: 12,
              stamp: 'FINISH',
              stampColor: '#FFFDF8',
            },
            'emerald'
          ),
      });
    }

    if (CARDBOARD_SPIKE_Z1 >= minDrawZ && CARDBOARD_SPIKE_Z0 <= maxDrawZ) {
      for (const lid of [0, 1]) {
        sceneItems.push({
          cx: LANE_CENTERS[lid],
          cy: FLOOR_Y - 22,
          cz: (CARDBOARD_SPIKE_Z0 + CARDBOARD_SPIKE_Z1) * 0.5,
          draw: (b) =>
            drawBox3D(
              g,
              b,
              {
                x: LANE_CENTERS[lid] - LANE_WIDTH * 0.44,
                y: FLOOR_Y - 44,
                z: CARDBOARD_SPIKE_Z0,
                w: LANE_WIDTH * 0.88,
                h: 44,
                d: CARDBOARD_SPIKE_Z1 - CARDBOARD_SPIKE_Z0,
                stamp: 'SPIKE',
              },
              'danger'
            ),
        });
      }
    }

    // Beat 3 Habit Stamp Slams
    for (const st of state.stamps) {
      if (!st.triggered || st.hit) continue;
      if (st.landZ < minDrawZ || st.landZ > maxDrawZ) continue;
      const slamT =
        st.timer < REG_TELL_FRAMES
          ? 0
          : Math.min(1, (st.timer - REG_TELL_FRAMES) / 6);
      const yTop = FLOOR_Y - 260 + slamT * 170;
      sceneItems.push({
        cx: LANE_CENTERS[st.targetLane],
        cy: yTop + 45,
        cz: st.landZ,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            {
              x: LANE_CENTERS[st.targetLane] - 42,
              y: yTop,
              z: st.landZ - 42,
              w: 84,
              h: 90,
              d: 84,
              stamp: 'KALESH',
            },
            'danger'
          ),
      });
    }

    // Emerald 3D Exit Portal at end of runway (`PORTAL_Z`)
    if (PORTAL_Z >= minDrawZ && PORTAL_Z <= maxDrawZ) {
      sceneItems.push({
        cx: 0,
        cy: FLOOR_Y - 110,
        cz: PORTAL_Z,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            {
              x: -140,
              y: FLOOR_Y - 210,
              z: PORTAL_Z - 18,
              w: 280,
              h: 190,
              d: 36,
              stamp: '3D EXIT',
              stampColor: '#FFFDF8',
            },
            'emerald'
          ),
      });
    }

    // 3D Guddu in Behind-the-Back perspective!
    const hero = _ctx.hero;
    const hYWorld = FLOOR_Y - hero.h - Math.max(0, FLOOR_Y - (hero.y + hero.h));
    sceneItems.push({
      cx: state.xWorld,
      cy: hYWorld + hero.h * 0.5,
      cz: state.zRunner,
      draw: (b) =>
        drawGuddu3D(g, b, {
          x: state.xWorld - hero.w * 0.5,
          y: hYWorld,
          z: state.zRunner,
          w: hero.w,
          h: hero.h,
          d: 24,
          facing: hero.facing,
          vx: hero.vx,
          vy: hero.vy,
          scaleX: hero.scaleX,
          scaleY: hero.scaleY,
          bodyColor: hero.getBodyColor?.() || COLORS.PLAYER_CALM,
          squintLand: hero.landingSquintFrames > 0,
          glanceUp: hero.narratorGlanceTimer > 0,
          isDead: Boolean(hero.dead),
          hideBackEyes: true,
        }),
    });

    renderScene3D(g, state.cam, sceneItems);

    // Progress Meter Pill in top-left safe margin
    const pct = Math.max(0, Math.min(100, Math.round((state.zRunner / PORTAL_Z) * 100)));
    g.save();
    g.fillStyle = '#111111';
    g.fillRect(18, 16, 210, 30);
    g.fillStyle = '#FFFDF8';
    g.strokeStyle = '#111111';
    g.lineWidth = 2.5;
    g.fillRect(15, 13, 210, 30);
    g.strokeRect(15, 13, 210, 30);
    g.fillStyle = '#10B981';
    g.fillRect(19, 17, Math.round(1.98 * pct), 22);
    g.fillStyle = '#111111';
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`RUNWAY: ${pct}% · [◀/▶/▲]`, 120, 28);
    g.restore();

    // Subtle speedlines on screen edges when dashing into screen
    if (state.rampLaunched) {
      const pTop = projectPoint(basis, 0, FLOOR_Y - 110, PORTAL_Z);
      if (!pTop.behind) {
        g.save();
        g.strokeStyle = '#10B981';
        g.lineWidth = 3;
        g.strokeRect(14, 52, LOGICAL_WIDTH - 28, 464);
        g.restore();
      }
    }
  },
};

export default levelPaperTunnel;
