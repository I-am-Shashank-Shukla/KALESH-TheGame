import { COLORS, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import {
  computeCameraBasis,
  createCamera3D,
  drawBox3D,
  drawGuddu3D,
  drawShadow3D,
  lerpCamera3D,
  projectPoint,
  renderScene3D,
  toCameraSpace,
} from '../systems/paper3D.js';
import { tiles } from '../utils/tiles.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { TILE } = tiles;

// Enforce <= 78% jump physics budget across ascending tower tiers (`y=400 -> 336 -> 272 -> 212`)
assertJumpBudget(64 / TILE, 0.8); // 2.0t step climb
assertJumpBudget(60 / TILE, 0.8); // 1.875t final climb

const TOWER_CENTER = Object.freeze({ x: 480, y: 310, z: 0 });
const SPAWN_POS = Object.freeze({ x: 256, y: 400 - PHYSICS.PLAYER_HEIGHT });

// 3D Tower Platforms: orthogonal world geometry projected cleanly at each 90-deg face!
const TOWER_PLATFORMS_3D = Object.freeze([
  // Beat 1: Starting ledge (Face 0 left) + Perpendicular bridges (Face 1 & 3) + Right ledge (Face 0 disconnected by 7.8t chasm)
  {
    id: 'fk_start',
    x: 204,
    y: 400,
    z: -62,
    w: 148,
    h: 18,
    d: 124,
    style: 'paper',
    stamp: 'START',
    stampColor: '#111111',
  },
  {
    id: 'fk_bridge_cw', // On Face 0 hidden under start (`220..340`), on Face 1 (`right = -Z`) stretches `sx = 480 - (-190..-50) = 530..670`!
    x: 226,
    y: 400,
    z: -195,
    w: 110,
    h: 18,
    d: 145,
    style: 'emerald',
    stamp: '90°',
    stampColor: '#FFFDF8',
  },
  {
    id: 'fk_bridge_ccw', // Mirror on +Z so pressing Q (`Face 3`) OR E (`Face 1`) bridges cleanly!
    x: 226,
    y: 400,
    z: 50,
    w: 110,
    h: 18,
    d: 145,
    style: 'emerald',
    stamp: '90°',
    stampColor: '#FFFDF8',
  },
  {
    id: 'fk_dest_1', // Unreachable at Face 0 (`600..736`, gap=248px=7.75t), seamlessly overlaps on Face 1 (`sx = 610..730`) & Face 3!
    x: 604,
    y: 400,
    z: -245,
    w: 132,
    h: 18,
    d: 120,
    style: 'paper',
  },
  {
    id: 'fk_dest_1_mir',
    x: 604,
    y: 400,
    z: 125,
    w: 132,
    h: 18,
    d: 120,
    style: 'paper',
  },

  // Beat 2: Rising Steps (`y = 336` -> `y = 272`)
  {
    id: 'fk_step_2a', // Aligns right above dest_1 on Face 1/3 and wraps cleanly to Face 0
    x: 520,
    y: 336,
    z: -190,
    w: 130,
    h: 18,
    d: 130,
    style: 'paper',
  },
  {
    id: 'fk_step_2a_mir',
    x: 520,
    y: 336,
    z: 60,
    w: 130,
    h: 18,
    d: 130,
    style: 'paper',
  },
  {
    id: 'fk_hijack_ledge', // Mid perch centered near tower (`y = 272`) accessible from all faces
    x: 416,
    y: 272,
    z: -74,
    w: 136,
    h: 18,
    d: 148,
    style: 'amber',
    stamp: 'HOLD',
    stampColor: '#111111',
  },

  // Beat 3: Summit Approach + Crown (`y = 212`)
  {
    id: 'fk_step_3_safe', // Side step safe on Face 1 & Face 3 (spikes appear on Face 2!)
    x: 438,
    y: 212,
    z: -186,
    w: 92,
    h: 18,
    d: 112,
    style: 'emerald',
  },
  {
    id: 'fk_step_3_mir',
    x: 438,
    y: 212,
    z: 74,
    w: 92,
    h: 18,
    d: 112,
    style: 'emerald',
  },
  {
    id: 'fk_summit_crown', // Wide summit crown shared across all 4 faces (`380..580`)
    x: 382,
    y: 212,
    z: -98,
    w: 196,
    h: 20,
    d: 196,
    style: 'paper',
  },
]);

// Rotating Spikes placed on Face 2 climb (`y = 214..236`), lethal ONLY when jumping straight up from `fk_hijack_ledge` on Face 2!
// Completely below `fk_summit_crown` (`y = 212`) so the Face 2 Summit Back Door stays unobstructed,
// and completely above grounded hero on `fk_hijack_ledge` (`y = 238..272`) so OVERMIND's forced spin never unfair-kills on impact.
const FACE2_SPIKE_BLOCK = Object.freeze({
  x: 392,
  y: 214,
  z: 74,
  w: 176,
  h: 22,
  d: 34,
  activeFace: 2,
});

const ROTATE_PAD = Object.freeze({ x: 300, y: 384, w: 34, h: 16, z: 0 });

const EXIT_BOOTH = Object.freeze({ x: 458, y: 150, z: -26, w: 44, h: 62, d: 52 });
const EXIT_DOOR = Object.freeze({
  x: 458,
  y: 150,
  w: 44,
  h: 62,
  fake: false,
  hidden: false,
  disabled: true, // Only enabled on Face 2 (the unlocked Back Door!)
  customRender: true,
});

let state = null;

function createState() {
  return {
    frame: 0,
    faceTurns: 0, // Unbounded integer so smooth camera spins never snap across 0 <-> 2pi
    spinFrames: 0,
    anchorPlatformId: 'fk_start',
    hijackTriggered: false,
    hijackTimer: 0,
    hijackDone: false,
    rotatePadCooldown: 0,
    lockedWarnCooldown: 0,
    bridgeHintGiven: false,
    actBannerFrames: -1,
    actBanner: { act: 'TURN', en: 'ROTATE 90° TO BUILD', hi: '90° GHUMA KE RASTA BANA' },
    cam: createCamera3D({
      yaw: 0,
      pitch: (8 * Math.PI) / 180,
      roll: 0,
      fovDeg: 22,
      dist: 2450,
      perspective: 0.92,
      lookAt: { ...TOWER_CENTER },
    }),
  };
}

function getCurrentFace(faceTurns) {
  return ((faceTurns % 4) + 4) % 4;
}

function projectBoxSpanOnFace(box, faceIdx) {
  const yaw = faceIdx * (Math.PI * 0.5);
  const basis = computeCameraBasis(
    createCamera3D({
      yaw,
      pitch: 0,
      fovDeg: 22,
      dist: 2450,
      perspective: 0.05,
      lookAt: { ...TOWER_CENTER },
    })
  );
  const corners = [
    { x: box.x, y: box.y, z: box.z },
    { x: box.x + box.w, y: box.y, z: box.z },
    { x: box.x, y: box.y, z: box.z + box.d },
    { x: box.x + box.w, y: box.y, z: box.z + box.d },
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  for (const c of corners) {
    const camPt = toCameraSpace(basis, c.x, c.y, c.z);
    const sx = 480 + camPt.cx;
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
  }
  return {
    id: box.id,
    x: minX,
    y: box.y,
    w: maxX - minX,
    h: box.h,
    type: 'solid',
    oneWay: true,
    passThrough: true,
    customRender: true,
  };
}

function buildProjectedPlatforms(faceIdx) {
  return TOWER_PLATFORMS_3D.map((b) => projectBoxSpanOnFace(b, faceIdx));
}

function triggerRotate(st, delta, hero, platformsList, audio, world) {
  if (st.spinFrames > 0) return false;
  const oldPlat = hero?.standingPlatform || platformsList.find((p) => p.id === st.anchorPlatformId);
  let relU = 0.5;
  if (oldPlat && oldPlat.w > 0) {
    st.anchorPlatformId = oldPlat.id;
    relU = Math.max(0.15, Math.min(0.85, (hero.x + hero.w * 0.5 - oldPlat.x) / oldPlat.w));
  }
  st.faceTurns += delta;
  st.spinFrames = 24;
  const nextFace = getCurrentFace(st.faceTurns);
  const nextPlatforms = buildProjectedPlatforms(nextFace);
  world.level.platforms = nextPlatforms;

  // Keep hero anchored cleanly to rotated platform (`FEZ` projection cohesion!)
  const newPlat = nextPlatforms.find((p) => p.id === st.anchorPlatformId);
  if (newPlat && hero && oldPlat) {
    hero.x = Math.max(60, Math.min(LOGICAL_WIDTH - 60 - hero.w, newPlat.x + newPlat.w * relU - hero.w * 0.5));
    hero.vx = 0;
  }
  audio?.play?.('card_slap', { volume: 0.85 });
  return true;
}

const levelFezKalesh = {
  slug: 'fez_kalesh',
  id: 42,
  code: 'LVL 43',
  name: 'TURN THE PAGE',
  spawn: { ...SPAWN_POS },
  platforms: buildProjectedPlatforms(0),
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...EXIT_DOOR },
  customRender: true,
  customHeroRender: true,
  action3dMode: 'rotate',
  narratorIntro: 'Press Q / E (or [↻ 90°] on mobile) to turn the 3D tower!',
  narratorShame: 'Forgot to turn the page before jumping.',
  narratorZeroDeath: 'Turned the tower and walked straight through the unlocked back door.',
  clearTitle: 'LVL 43 CLEARED — WHO LEFT THE BACK OPEN?!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Press Q/E (or tap [↻ 90°]) at the start chasm to rotate 90° so the green side bridge connects across! When OVERMIND counter-spins at the yellow perch, rotate away from spikes—then rotate to Face 2 (Back Door) at the summit!',
    sound: 'yaad_aya',
  },
  roasts: [
    'Gravity ignores invisible bridges when you stay on Face 0.',
    'Wait for the 60-frame spin warning, then counter-rotate!',
    'Front door has bars. Did you check the BACK?',
  ],

  init(ctx) {
    state = createState();
    ctx.world.level.platforms = buildProjectedPlatforms(0);
    ctx.world.exit.disabled = true;
    ctx.ui?.setAction3dButton?.('rotate');
  },

  onRespawn(ctx) {
    state = createState();
    ctx.world.level.platforms = buildProjectedPlatforms(0);
    ctx.world.exit.disabled = true;
    ctx.ui?.setAction3dButton?.('rotate');
  },

  dispose(ctx) {
    ctx.ui?.setAction3dButton?.('none');
  },

  getLevelState() {
    if (!state) return null;
    const face = getCurrentFace(state.faceTurns);
    return {
      face,
      faceTurns: state.faceTurns,
      spinFrames: state.spinFrames,
      hijackTriggered: state.hijackTriggered,
      hijackTimer: state.hijackTimer,
      hijackDone: state.hijackDone,
      exitDisabled: Boolean(face !== 2),
      spikeFace: FACE2_SPIKE_BLOCK.activeFace,
    };
  },

  update(ctx) {
    if (!state) state = createState();
    state.frame += 1;
    const hero = ctx.hero;
    const heroCx = hero.x + hero.w * 0.5;
    const heroBottom = hero.y + hero.h;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }
    if (state.rotatePadCooldown > 0) state.rotatePadCooldown -= 1;
    if (state.lockedWarnCooldown > 0) state.lockedWarnCooldown -= 1;

    if (state.spinFrames > 0) {
      state.spinFrames -= 1;
      // Pause vertical drop mid-rotation so spinning around ledges feels ultra-fair
      hero.vy = Math.min(hero.vy, 0);
    }

    // Track most recent stood platform so Q/E keeps hero anchored to their tower face
    if (hero.standingPlatform) {
      state.anchorPlatformId = hero.standingPlatform.id;
    }

    // Input rotation (`Q` CCW, `E` / mobile `[↻ 90°]` CW)
    const rotCw = Boolean(ctx.input?.rotateRightJustPressed || ctx.input?.action3dJustPressed);
    const rotCcw = Boolean(ctx.input?.rotateLeftJustPressed);
    if (rotCw) {
      if (triggerRotate(state, 1, hero, ctx.world.platforms, ctx.audio, ctx.world)) {
        if (!state.bridgeHintGiven && getCurrentFace(state.faceTurns) !== 0) {
          state.bridgeHintGiven = true;
          ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
          ctx.narrator.say(
            i18n.pick('Wait—did perpendicular air just become a floor?!', 'Side wali hawa floor kaise ban gayi?!'),
            2400
          );
        }
      }
    } else if (rotCcw) {
      if (triggerRotate(state, -1, hero, ctx.world.platforms, ctx.audio, ctx.world)) {
        if (!state.bridgeHintGiven && getCurrentFace(state.faceTurns) !== 0) {
          state.bridgeHintGiven = true;
          ctx.notifyPredictionOutsmarted?.({ heroX: heroCx, heroY: hero.y });
        }
      }
    }

    // Optional emerald Rotate Pad bonk on Face 0
    if (
      getCurrentFace(state.faceTurns) === 0 &&
      state.rotatePadCooldown === 0 &&
      heroCx >= ROTATE_PAD.x &&
      heroCx <= ROTATE_PAD.x + ROTATE_PAD.w &&
      Math.abs(heroBottom - 400) < 12
    ) {
      state.rotatePadCooldown = 45;
      triggerRotate(state, 1, hero, ctx.world.platforms, ctx.audio, ctx.world);
    }

    // Smooth camera orbit interpolation
    const targetYaw = state.faceTurns * (Math.PI * 0.5);
    const midSpin = state.spinFrames > 0;
    lerpCamera3D(
      state.cam,
      {
        yaw: targetYaw,
        pitch: ((midSpin ? 13 : 8) * Math.PI) / 180,
        lookAt: { ...TOWER_CENTER },
      },
      0.22
    );

    const curFace = getCurrentFace(state.faceTurns);

    // Beat 2: OVERMIND Counter-Spin hijack when player reaches the yellow perch (`y <= 274`)
    if (!state.hijackTriggered && hero.grounded && hero.y <= 246 && heroCx >= 412 && heroCx <= 556) {
      state.hijackTriggered = true;
      state.hijackTimer = 0;
      ctx.audio.play('siren_ticker');
      ctx.narrator.say(
        i18n.pick('My turn to spin! Watch the ↻ arrow!', 'Ab main ghumaunga! ↻ arrow dekh!'),
        2800
      );
    }

    if (state.hijackTriggered && !state.hijackDone) {
      state.hijackTimer += 1;
      if (state.hijackTimer >= REG_TELL_FRAMES) {
        state.hijackDone = true;
        // Spin straight to Face 2 (which carries spikes right across the climb path!)
        const needed = (2 - curFace + 4) % 4 || 1;
        triggerRotate(state, needed, hero, ctx.world.platforms, ctx.audio, ctx.world);
        ctx.audio.play('stamp_thud');
        ctx.narrator.say(
          i18n.pick('Rotated spikes in your path! Spin back with Q / E!', 'Spikes ghuma diye! Q / E se wapas ghumaa!'),
          2800
        );
      }
    }

    // Active spike collision ONLY when standing on Face 2 AND below summit crown
    if (curFace === FACE2_SPIKE_BLOCK.activeFace && state.spinFrames === 0 && state.hijackDone) {
      const spProj = projectBoxSpanOnFace(FACE2_SPIKE_BLOCK, curFace);
      if (
        hero.x + hero.w > spProj.x + 8 &&
        hero.x < spProj.x + spProj.w - 8 &&
        heroBottom > spProj.y + 8 &&
        hero.y < spProj.y + spProj.h - 4
      ) {
        ctx.die(
          i18n.pick('Spikes rotated straight into your lane.', 'Ghoomte spikes mein kood gaya.'),
          'wrong',
          { reason: 'rotated_spike', cause: 'spike' }
        );
        return;
      }
    }

    // Beat 3: Exit Door locked on Face 0/1/3, UNLOCKED on Face 2 ("BACK DOOR")!
    const atSummit = hero.y <= 190 && heroCx >= 440 && heroCx <= 520;
    ctx.world.exit.disabled = curFace !== 2;

    if (atSummit && curFace !== 2 && state.lockedWarnCooldown === 0) {
      state.lockedWarnCooldown = 75;
      ctx.audio.play('wrong');
      ctx.narrator.say(
        i18n.pick('LOCKED ON THIS SIDE. Rotate 180° to check the BACK DOOR!', 'TAALA LAGA HAI! 180° ghumaa ke PEECHE DEKH!'),
        2800
      );
    }

    // Fall off the floating 3D tower
    if (hero.y > 495) {
      ctx.die(
        i18n.pick('Fell off the floating 3D tower.', 'Hawa wale 3D tower se neeche gir gaya.'),
        'faaah',
        { reason: 'tower_fall', cause: 'pit' }
      );
    }
  },

  onExit(ctx) {
    const face = state ? getCurrentFace(state.faceTurns) : 0;
    if (face !== 2) return false;
    ctx.audio.play('vault_unlock_clank');
    ctx.notifyPredictionOutsmarted?.();
    ctx.narrator.say(
      i18n.pick('WHO LEFT THE BACK OPEN?!', 'Peeche ka darwaza kisne khula chhoda?!'),
      2600
    );
    return true;
  },

  draw(_ctx, g) {
    if (!state) return;
    const basis = computeCameraBasis(state.cam);
    const curFace = getCurrentFace(state.faceTurns);

    const sceneItems = [];

    // Central Floating Tower Spine
    sceneItems.push({
      cx: TOWER_CENTER.x,
      cy: TOWER_CENTER.y,
      cz: 0,
      draw: (b) =>
        drawBox3D(
          g,
          b,
          { x: 452, y: 152, z: -28, w: 56, h: 300, d: 56, doubleSided: true },
          'paper'
        ),
    });

    // Tower Platforms
    for (const p3 of TOWER_PLATFORMS_3D) {
      sceneItems.push({
        cx: p3.x + p3.w * 0.5,
        cy: p3.y + p3.h * 0.5,
        cz: p3.z + p3.d * 0.5,
        draw: (b) => drawBox3D(g, b, p3, p3.style),
      });
    }

    // Rotate Pad visual indicator (`x = 300, y = 384`)
    sceneItems.push({
      cx: ROTATE_PAD.x + ROTATE_PAD.w * 0.5,
      cy: ROTATE_PAD.y + 8,
      cz: 0,
      draw: (b) =>
        drawBox3D(
          g,
          b,
          { x: ROTATE_PAD.x, y: ROTATE_PAD.y, z: -18, w: ROTATE_PAD.w, h: 16, d: 36, stamp: '↻' },
          'emerald'
        ),
    });

    // Rotating Hazard Block (only dangerous/armed after hijack, sits on Face 2 side)
    if (state.hijackDone) {
      sceneItems.push({
        cx: FACE2_SPIKE_BLOCK.x + FACE2_SPIKE_BLOCK.w * 0.5,
        cy: FACE2_SPIKE_BLOCK.y + FACE2_SPIKE_BLOCK.h * 0.5,
        cz: FACE2_SPIKE_BLOCK.z + FACE2_SPIKE_BLOCK.d * 0.5,
        draw: (b) =>
          drawBox3D(
            g,
            b,
            { ...FACE2_SPIKE_BLOCK, stamp: 'SPIKES' },
            'danger'
          ),
      });
    }

    // Exit Booth (Locked Bars on -Z Front, Open Emerald Back Door on +Z Face 2!)
    sceneItems.push({
      cx: EXIT_BOOTH.x + EXIT_BOOTH.w * 0.5,
      cy: EXIT_BOOTH.y + EXIT_BOOTH.h * 0.5,
      cz: 0,
      draw: (b) => {
        drawBox3D(g, b, EXIT_BOOTH, 'paper');
        // Front Red Lock Bars (-Z side -> Face 0)
        drawBox3D(
          g,
          b,
          {
            x: EXIT_BOOTH.x + 2,
            y: EXIT_BOOTH.y + 4,
            z: EXIT_BOOTH.z - 8,
            w: EXIT_BOOTH.w - 4,
            h: EXIT_BOOTH.h - 4,
            d: 8,
            stamp: 'LOCKED',
          },
          'danger'
        );
        // Back Emerald Open Door (+Z side -> Face 2!)
        drawBox3D(
          g,
          b,
          {
            x: EXIT_BOOTH.x + 4,
            y: EXIT_BOOTH.y + 6,
            z: EXIT_BOOTH.z + EXIT_BOOTH.d,
            w: EXIT_BOOTH.w - 8,
            h: EXIT_BOOTH.h - 6,
            d: 10,
            stamp: 'OPEN',
            stampColor: '#FFFDF8',
          },
          'emerald'
        );
      },
    });

    // 3D Guddu mapped smoothly onto current viewing depth plane (never clipping inside central Tower Spine!)
    const hero = _ctx.hero;
    const heroCxWorld = hero.x + hero.w * 0.5;
    const standingBox = hero.standingPlatform
      ? TOWER_PLATFORMS_3D.find((b) => b.id === hero.standingPlatform.id)
      : null;
    const clampRange = (val, lo, hi) => Math.max(lo, Math.min(hi, val));
    let hxWorld = 480;
    let hzWorld = 0;
    if (curFace === 0) {
      hxWorld = heroCxWorld;
      hzWorld = standingBox
        ? clampRange(-72, standingBox.z + 14, standingBox.z + standingBox.d - 14)
        : -72;
    } else if (curFace === 2) {
      hxWorld = 960 - heroCxWorld;
      hzWorld = standingBox
        ? clampRange(72, standingBox.z + 14, standingBox.z + standingBox.d - 14)
        : 72;
    } else if (curFace === 1) {
      hzWorld = 480 - heroCxWorld;
      hxWorld = standingBox
        ? clampRange(410, standingBox.x + 14, standingBox.x + standingBox.w - 14)
        : 410;
    } else {
      hzWorld = heroCxWorld - 480;
      hxWorld = standingBox
        ? clampRange(550, standingBox.x + 14, standingBox.x + standingBox.w - 14)
        : 550;
    }

    if (hero.standingPlatform) {
      drawShadow3D(g, basis, hxWorld, hero.standingPlatform.y, hzWorld, 14, 0.28);
    }

    sceneItems.push({
      cx: hxWorld,
      cy: hero.y + hero.h * 0.5,
      cz: hzWorld,
      draw: (b) =>
        drawGuddu3D(g, b, {
          x: hxWorld - hero.w * 0.5,
          y: hero.y,
          z: hzWorld,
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

    // Floating Crooked "BACK DOOR" sticky note over Face 2 booth
    if (curFace === 2) {
      const sp = projectPoint(basis, EXIT_BOOTH.x + 22, EXIT_BOOTH.y - 16, 40);
      if (!sp.behind) {
        g.save();
        g.translate(sp.sx, sp.sy);
        g.rotate(-0.08);
        g.fillStyle = '#111111';
        g.fillRect(-44 + 3, -12 + 3, 88, 24);
        g.fillStyle = '#FFD60A';
        g.strokeStyle = '#111111';
        g.lineWidth = 2;
        g.fillRect(-44, -12, 88, 24);
        g.strokeRect(-44, -12, 88, 24);
        g.fillStyle = '#111111';
        g.font = '800 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('BACK DOOR', 0, 0);
        g.restore();
      }
    }

    // 60-frame OVERMIND Spin Warning Arrow strictly inside top-55% safe zone
    if (state.hijackTriggered && !state.hijackDone) {
      const pct = Math.min(1, state.hijackTimer / REG_TELL_FRAMES);
      g.save();
      g.fillStyle = '#111111';
      g.fillRect(356 + 4, 62 + 4, 248, 46);
      g.fillStyle = '#F04438';
      g.strokeStyle = '#111111';
      g.lineWidth = 3;
      g.fillRect(356, 62, 248, 46);
      g.strokeRect(356, 62, 248, 46);
      g.fillStyle = '#FFFDF8';
      g.font = '800 13px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        `↻ OVERMIND SPIN IN ${Math.max(0, REG_TELL_FRAMES - state.hijackTimer)}f`,
        480,
        85
      );
      g.fillStyle = '#FFD60A';
      g.fillRect(360, 102, 240 * pct, 4);
      g.restore();
    }

    // Top-left Face Compass Badge
    g.save();
    g.fillStyle = '#111111';
    g.fillRect(18, 16, 224, 30);
    g.fillStyle = curFace === 2 ? '#ECFDF5' : '#FFFDF8';
    g.strokeStyle = '#111111';
    g.lineWidth = 2.5;
    g.fillRect(15, 13, 224, 30);
    g.strokeRect(15, 13, 224, 30);
    g.fillStyle = '#111111';
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const faceTag = curFace === 0 ? 'FRONT' : curFace === 2 ? 'BACK' : `SIDE ${curFace}`;
    g.fillText(`FACE ${curFace} (${faceTag}) · Q/E`, 24, 28);
    g.restore();

    drawActBannerStamp(g, {
      act: state.actBanner.act,
      subtitleEn: state.actBanner.en,
      subtitleHi: state.actBanner.hi,
      frame: state.actBannerFrames,
      totalFrames: ACT_BANNER_FRAMES,
      y: 56,
      accent: '#10B981',
    });
  },
};

export default levelFezKalesh;
