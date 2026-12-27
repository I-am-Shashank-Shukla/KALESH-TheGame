import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { CHAOS_STATE } from '../systems/chaosDirector.js';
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

// Enforce <= 78% jump physics budget across every route and the honest finale 2.5t gap
assertJumpBudget(68 / TILE, 0);          // Floor -> Phase 3 shelf (2.125t = 58%)
assertJumpBudget(0, 2.2);                // Phase 2 vanishing front-floor hop
assertJumpBudget(0, 2.5);                // Finale completely honest 2.5t gap (47%)

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const LEFT_ARENA_FLOOR = Object.freeze({
  id: 'tk_floor_l',
  x: 0,
  y: FLOOR_Y,
  w: tx(25.0), // Honest gap at 25.0..27.5t
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const HONEST_EXIT_FLOOR = Object.freeze({
  id: 'tk_floor_exit',
  x: tx(27.5),
  y: FLOOR_Y,
  w: tw(2.5),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

// Phase 1 & 2 right boundary lock keeping player inside boss arena until Phase 3 approved misfire
const ARENA_SEAL_WALL = Object.freeze({
  id: 'tk_seal_r',
  x: tx(24.6),
  y: 260,
  w: tw(0.4),
  h: FLOOR_Y - 260,
  type: 'solid',
  customRender: true,
});

const TETHER_1 = Object.freeze({ x: tx(7.5), y: FLOOR_Y - 18, w: 38, h: 18 });
const TETHER_2 = Object.freeze({ x: tx(18.5), y: FLOOR_Y - 18, w: 38, h: 18 });

const PHASE3_SHELF = Object.freeze({
  id: 'tk_p3_shelf',
  x: tx(11.4),
  y: FLOOR_Y - 68, // 372px (2.125t above Floor = 58% jump budget)
  w: tw(10.2),
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const FINAL_PLATFORM_WALL_GATE = Object.freeze({
  id: 'tk_p3_route_split',
  x: tx(11.4),
  y: 260,
  w: 0,
  h: 0,
});

const VANISH_FLOOR_ZONE = Object.freeze({ x: tx(11.8), w: tw(2.2), y: FLOOR_Y });
const REDLINE_SWEEP_ZONE = Object.freeze({ x: tx(8.8), w: tw(8.6), y: FLOOR_Y - 22, h: 22 });

const EXIT_DOOR = Object.freeze({
  x: tx(28.3),
  y: FLOOR_Y - 62,
  w: 42,
  h: 62,
  fake: false,
  hidden: true,
  disabled: true,
});

const PROFILER_BAR_LABELS = Object.freeze([
  { key: 'jumps', en: 'JUMPS', hi: 'KOOD' },
  { key: 'pace', en: 'SPEED', hi: 'RAFATAR' },
  { key: 'turns', en: 'U-TURNS', hi: 'PALTI' },
  { key: 'ui', en: 'CLICKS', hi: 'CLICKS' },
  { key: 'hold', en: 'HOLD', hi: 'SABAR' },
]);

let state = null;

function resolveDominantHabit(snapshot) {
  const m = snapshot?.metrics || {};
  const archId = snapshot?.archetype?.id || 'AAM_AADMI';
  const jps = Number(m.jumpsPerSec) || 0;
  const dcs = Number(m.dirChangesPerSec) || 0;
  const srm = Number(m.startReactionMs) || 0;
  const lou = Number.isFinite(Number(m.landingOffsetU)) ? Number(m.landingOffsetU) : 0.5;

  if (archId === 'JUMP_ADDICT' || jps >= 1.5) return 'jumpsPerSec';
  if (archId === 'OVERTHINKER' || dcs >= 1.1) return 'dirChangesPerSec';
  if (archId === 'SPEEDRUNNER' || (srm > 0 && srm < 350)) return 'startReactionMs';
  if (Math.abs(lou - 0.5) >= 0.08) return 'landingOffsetU';
  return 'landingOffsetU';
}

function buildPhase1StampBox(habit, snapshot, hero) {
  const heroCx = hero.x + hero.w * 0.5;
  const m = snapshot?.metrics || {};
  if (habit === 'jumpsPerSec') {
    const sx = Math.max(120, Math.min(LOGICAL_WIDTH - 280, heroCx - 80));
    return { x: sx, y: FLOOR_Y - 122, w: 160, h: 72, label: 'YOUR USUAL MOVE: JUMPING EARLY!' };
  }
  if (habit === 'dirChangesPerSec') {
    const sx = Math.max(60, hero.x - 128);
    return { x: sx, y: 356, w: 112, h: FLOOR_Y - 356, label: 'YOUR USUAL MOVE: U-TURN!' };
  }
  if (habit === 'startReactionMs') {
    const srm = Number(m.startReactionMs) || 0;
    if (srm > 0 && srm < 350) {
      const sx = Math.min(LOGICAL_WIDTH - 260, hero.x + 56);
      return { x: sx, y: 356, w: 130, h: FLOOR_Y - 356, label: 'YOUR USUAL MOVE: BLIND RUSH!' };
    }
  }
  // landingOffsetU (or clean balanced fallback): alternate side preference cleanly based on offsetU
  const preferRight = (Number(m.landingOffsetU) || 0.5) >= 0.5;
  const targetX = preferRight ? Math.min(540, Math.max(240, hero.x + 28)) : Math.max(120, hero.x - 80);
  return { x: targetX, y: 356, w: 140, h: FLOOR_Y - 356, label: 'YOUR USUAL MOVE' };
}

function createState(attempt = 1, snapshot = null) {
  const rng = mulberry32(hashSeed('tu_kaun_hai', attempt));
  const safeSnapshot = snapshot || {
    archetype: { id: 'AAM_AADMI', confidence: 0.5 },
    traits: { jumps: 0.45, pace: 0.55, turns: 0.4, ui: 0.25, hold: 0.5 },
    metrics: { jumpsPerSec: 0.8, dirChangesPerSec: 0.4, startReactionMs: 420, landingOffsetU: 0.65 },
  };
  const dominantHabit = resolveDominantHabit(safeSnapshot);
  const archId = safeSnapshot?.archetype?.id || 'AAM_AADMI';
  const counterRouteIsLower = archId === 'JUMP_ADDICT' || archId === 'OVERTHINKER';

  return {
    attempt,
    frame: 0,
    phase: 1, // 1=Profile Trial, 2=The Revision (chaosDirector), 3=Final Cut + Honest Floor
    snapshot: safeSnapshot,
    dominantHabit,
    counterRouteIsLower, // Tuned strictly to oppose player archetype
    brokenBelief: 0,
    p1Stamp: { phase: 'cooldown', timer: 16, box: null },
    tethers: [
      { ...TETHER_1, cut: false },
      { ...TETHER_2, cut: false },
    ],
    tethersCut: 0,
    chaosTriggeredCount: 0,
    secondChaosQueued: false,
    p2Stamp: { phase: 'cooldown', timer: 24, box: null },
    vanishPhase: 'solid', // 'solid' | 'telegraph' | 'gone'
    vanishTimer: 0,
    sweepPhase: 'idle', // 'idle' | 'telegraph' | 'active'
    sweepTimer: 0,
    usualTrap: { phase: 'idle', timer: 0 },
    approvedStamp: { phase: 'idle', timer: 0 }, // 'idle' | 'telegraph' | 'misfire'
    approvedMisfired: false,
    endingBeatActive: false,
    endingLineShown: false,
    endingSilence: false,
    actBannerFrames: -1,
    actBanner: { act: 'PHASE II', en: 'THE REVISION', hi: 'NAYA EDITION' },
    seedNoise: rng(),
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;

  const plats = [];
  if (state.phase === 2 && state.vanishPhase === 'gone') {
    plats.push({
      id: 'tk_floor_l_pre',
      x: 0,
      y: FLOOR_Y,
      w: VANISH_FLOOR_ZONE.x,
      h: FLOOR_H,
      type: 'solid',
      customRender: true,
    });
    plats.push({
      id: 'tk_floor_l_post',
      x: VANISH_FLOOR_ZONE.x + VANISH_FLOOR_ZONE.w,
      y: FLOOR_Y,
      w: LEFT_ARENA_FLOOR.w - (VANISH_FLOOR_ZONE.x + VANISH_FLOOR_ZONE.w),
      h: FLOOR_H,
      type: 'solid',
      customRender: true,
    });
  } else {
    plats.push({ ...LEFT_ARENA_FLOOR });
  }

  plats.push({ ...HONEST_EXIT_FLOOR });
  if (!state.approvedMisfired) {
    plats.push({ ...ARENA_SEAL_WALL });
  }
  if (state.phase === 3) {
    plats.push({ ...PHASE3_SHELF });
  }
  lvl.platforms = plats;
}

function armRevisionChaos(ctx) {
  if (!ctx.chaosDirector) return;
  ctx.chaosDirector.arm({
    slug: 'tu_kaun_hai',
    attempt: ctx.attempt || 1,
    initialDelaySec: 0.4,
    autoPick: false,
    maxEvents: 2,
    canTrigger: () => Boolean(state && state.phase === 2),
    onTelegraph: (ev) => {
      state.chaosTriggeredCount += 1;
      ctx.narrator.say(
        i18n.pick(`BREAKING: ${ev.label}`, `BREAKING: ${ev.labelHi || ev.label}`),
        1800
      );
    },
    onEventEnd: (ev) => {
      if (state && state.phase === 2 && ev?.id === 'ulte_kaam' && !state.secondChaosQueued) {
        state.secondChaosQueued = true;
        ctx.chaosDirector.force('half_gravity', (ctx.chaosDirector._attemptFrames || 0) + 12);
      }
    },
  });
  ctx.chaosDirector.force('ulte_kaam', (ctx.chaosDirector._attemptFrames || 0) + 6);
}

const levelTuKaunHai = {
  slug: 'tu_kaun_hai',
  id: 44,
  code: 'LVL 45',
  name: 'THE LAST PREDICTION',
  spawn: { ...SPAWN_POS },
  platforms: [{ ...LEFT_ARENA_FLOOR }, { ...HONEST_EXIT_FLOOR }, { ...ARENA_SEAL_WALL }],
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...EXIT_DOOR },
  customRender: true,
  narratorIntro: 'Your profile is locked in. Let us watch you do what you always do.',
  narratorShame: 'Predicted down to the frame.',
  narratorZeroDeath: 'Model corrupted. Unclassifiable.',
  clearTitle: 'FINAL PROOF OF KALESH — ALL 45 CHAMBERS SURVIVED!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Phase 1: Do the OPPOSITE of the red YOUR USUAL MOVE warning 3 times. Phase 2: Stand over each glowing Tether until the red stamp locks, then dodge off it so the Editor cuts both tethers. Phase 3: Take the faint UNCLASSIFIED route — then cross the honest 2.5-tile gap!',
    sound: 'yaad_aya',
  },
  roasts: [
    'Predicted! Stop repeating your comfort pattern.',
    'Wait for the 60-frame Revision telegraph before cutting a tether.',
    'YOUR USUAL MOVE is the trap — take the UNCLASSIFIED path!',
  ],

  init(ctx) {
    const snap = ctx.profiler?.getProfileSnapshot?.() || null;
    state = createState(ctx.attempt || 1, snap);
    syncPlatforms(ctx);
  },

  onRespawn(ctx) {
    const snap = ctx.profiler?.getProfileSnapshot?.() || null;
    state = createState(ctx.attempt || 1, snap);
    syncPlatforms(ctx);
    const exit = ctx.world?.exit;
    if (exit) {
      exit.disabled = true;
      exit.hidden = true;
    }
  },

  dispose(ctx) {
    ctx.chaosDirector?.disarm?.(ctx);
  },

  getLevelState() {
    return state
      ? {
          phase: state.phase,
          dominantHabit: state.dominantHabit,
          archetypeId: state.snapshot?.archetype?.id || 'AAM_AADMI',
          counterRouteIsLower: state.counterRouteIsLower,
          brokenBelief: state.brokenBelief,
          p1StampPhase: state.p1Stamp.phase,
          p1StampBox: state.p1Stamp.box ? { ...state.p1Stamp.box } : null,
          tethersCut: state.tethersCut,
          tethers: state.tethers.map((t) => ({ ...t })),
          p2StampPhase: state.p2Stamp.phase,
          p2StampBox: state.p2Stamp.box ? { ...state.p2Stamp.box } : null,
          chaosState: null,
          approvedMisfired: state.approvedMisfired,
          endingBeatActive: state.endingBeatActive,
          endingLineShown: state.endingLineShown,
          endingSilence: state.endingSilence,
        }
      : null;
  },

  update(ctx) {
    if (!state) state = createState(ctx.attempt || 1, ctx.profiler?.getProfileSnapshot?.());
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }

    const hero = ctx.hero;

    // ── PHASE 1: THE PROFILE TRIAL ────────────────────────────────────────────
    if (state.phase === 1) {
      const st = state.p1Stamp;
      st.timer += 1;
      if (st.phase === 'cooldown' && st.timer >= 24) {
        st.box = buildPhase1StampBox(state.dominantHabit, state.snapshot, hero);
        st.phase = 'telegraph';
        st.timer = 0;
        ctx.audio.play('ai_ping');
        ctx.audio.play('siren_ticker');
      } else if (st.phase === 'telegraph' && st.timer >= REG_TELL_FRAMES) {
        st.phase = 'slam';
        st.timer = 0;
        ctx.audio.play('stamp_thud');
        ctx.renderer?.triggerImpactPunch?.(5, 7);
      } else if (st.phase === 'slam') {
        if (st.box && rectsOverlap(hero, st.box)) {
          ctx.die(
            i18n.pick('Right where the Editor predicted you.', 'Bilkul wahin mila jahan socha tha.'),
            'card_slap',
            { reason: 'editor_stamp', cause: 'crusher' }
          );
          return;
        }
        if (st.timer === 4) {
          state.brokenBelief += 1;
          ctx.audio.play('marks_ding');
          ctx.notifyPredictionOutsmarted?.();
        }
        if (st.timer >= 18) {
          if (state.brokenBelief >= 3) {
            state.phase = 2;
            state.actBanner = { act: 'PHASE II', en: 'THE REVISION', hi: 'NAYA EDITION' };
            state.actBannerFrames = 0;
            playActBannerAudio(ctx.audio);
            syncPlatforms(ctx);
            armRevisionChaos(ctx);
          } else {
            st.phase = 'cooldown';
            st.timer = 0;
            st.box = null;
          }
        }
      }
      return;
    }

    // ── PHASE 2: THE REVISION (ChaosDirector + 2 Tethers + Ch3 Callbacks) ─────
    if (state.phase === 2) {
      // Chapter 3 Callback 1: Vanishing Front Floor (60f warn -> 45f gone)
      state.vanishTimer += 1;
      if (state.vanishPhase === 'solid' && state.vanishTimer >= 160) {
        state.vanishPhase = 'telegraph';
        state.vanishTimer = 0;
      } else if (state.vanishPhase === 'telegraph' && state.vanishTimer >= REG_TELL_FRAMES) {
        state.vanishPhase = 'gone';
        state.vanishTimer = 0;
        syncPlatforms(ctx);
        ctx.audio.play('crt_glitch');
      } else if (state.vanishPhase === 'gone') {
        if (
          hero.y + hero.h > FLOOR_Y + 6 &&
          hero.x + hero.w > VANISH_FLOOR_ZONE.x &&
          hero.x < VANISH_FLOOR_ZONE.x + VANISH_FLOOR_ZONE.w
        ) {
          ctx.die(
            i18n.pick('Front floor erased cleanly below you.', 'Aage ka floor hi mit gaya.'),
            'crt_glitch',
            { reason: 'revision_hazard', cause: 'pit' }
          );
          return;
        }
        if (state.vanishTimer >= 50) {
          state.vanishPhase = 'solid';
          state.vanishTimer = 0;
          syncPlatforms(ctx);
        }
      }

      // Chapter 3 Callback 2: Redline Sweep across middle runway (60f tell -> 24f active)
      state.sweepTimer += 1;
      if (state.sweepPhase === 'idle' && state.sweepTimer >= 140) {
        state.sweepPhase = 'telegraph';
        state.sweepTimer = 0;
        ctx.audio.play('siren_ticker');
      } else if (state.sweepPhase === 'telegraph' && state.sweepTimer >= REG_TELL_FRAMES) {
        state.sweepPhase = 'active';
        state.sweepTimer = 0;
        ctx.audio.play('card_slap');
      } else if (state.sweepPhase === 'active') {
        if (rectsOverlap(hero, REDLINE_SWEEP_ZONE)) {
          ctx.die(
            i18n.pick('Caught by the Redline Margin Sweep!', 'Redline sweep ne kaat diya!'),
            'bonk',
            { reason: 'revision_hazard', cause: 'spike' }
          );
          return;
        }
        if (state.sweepTimer >= 22) {
          state.sweepPhase = 'idle';
          state.sweepTimer = 0;
        }
      }

      // Prediction Stamp targeting player -> lure onto 2 Page Tethers
      const st = state.p2Stamp;
      st.timer += 1;
      if (st.phase === 'cooldown' && st.timer >= 56) {
        const cx = Math.max(70, Math.min(tx(23.5) - 48, hero.x + hero.w * 0.5 - 48));
        st.box = { x: cx, y: 318, w: 96, h: FLOOR_Y - 318 };
        st.phase = 'telegraph';
        st.timer = 0;
        ctx.audio.play('ai_ping');
      } else if (st.phase === 'telegraph' && st.timer >= REG_TELL_FRAMES) {
        st.phase = 'slam';
        st.timer = 0;
        ctx.audio.play('stamp_thud');
        ctx.renderer?.triggerImpactPunch?.(5, 7);
      } else if (st.phase === 'slam') {
        if (st.box && rectsOverlap(hero, st.box)) {
          ctx.die(
            i18n.pick('Lure the stamp onto a tether, then step clear!', 'Tether ke paas bait kar, khud hat jaa!'),
            'stamp_thud',
            { reason: 'editor_stamp', cause: 'crusher' }
          );
          return;
        }
        if (st.timer === 3 && st.box) {
          for (const tether of state.tethers) {
            if (!tether.cut && rectsOverlap(st.box, tether)) {
              tether.cut = true;
              state.tethersCut += 1;
              ctx.audio.play('vault_unlock_clank');
              ctx.notifyPredictionOutsmarted?.();
            }
          }
        }
        if (st.timer >= 18) {
          if (state.tethersCut >= 2) {
            state.phase = 3;
            state.vanishPhase = 'solid';
            state.sweepPhase = 'idle';
            ctx.chaosDirector?.disarm?.(ctx);
            syncPlatforms(ctx);
            state.actBanner = { act: 'PHASE III', en: 'THE FINAL CUT', hi: 'AAKHRI FAISLA' };
            state.actBannerFrames = 0;
            playActBannerAudio(ctx.audio);
            ctx.narrator.say(
              i18n.pick(
                'Choose your route: YOUR USUAL MOVE or UNCLASSIFIED.',
                'Apna rasta chun: YOUR USUAL MOVE ya UNCLASSIFIED.'
              ),
              2800
            );
          } else {
            st.phase = 'cooldown';
            st.timer = 0;
            st.box = null;
          }
        }
      }
      return;
    }

    // ── PHASE 3: THE FINAL CUT & COMPLETELY HONEST FLOOR ──────────────────────
    if (!state.approvedMisfired) {
      if (hero.y + hero.h <= PHASE3_SHELF.y + 8) {
        // Wait cleanly if on upper shelf (`tk_p3_shelf`) vs Lower floor
      }
      const inRouteSpan = hero.x + hero.w > tx(12.2) && hero.x < tx(21.0);
      const onUpperShelf = hero.y + hero.h <= PHASE3_SHELF.y + 8;
      const onUsualRoute = state.counterRouteIsLower
        ? inRouteSpan && onUpperShelf
        : inRouteSpan && !onUpperShelf;

      const trap = state.usualTrap;
      if (trap.phase === 'idle' && onUsualRoute) {
        trap.phase = 'telegraph';
        trap.timer = 0;
        ctx.audio.play('siren_ticker');
      } else if (trap.phase === 'telegraph') {
        trap.timer += 1;
        if (trap.timer >= REG_TELL_FRAMES) {
          trap.phase = 'slam';
          trap.timer = 0;
          ctx.audio.play('stamp_thud');
        }
      } else if (trap.phase === 'slam') {
        trap.timer += 1;
        const trapRect = state.counterRouteIsLower
          ? { x: tx(12.0), y: 260, w: tw(9.4), h: PHASE3_SHELF.y - 260 }
          : { x: tx(12.0), y: PHASE3_SHELF.y + 18, w: tw(9.4), h: FLOOR_Y - (PHASE3_SHELF.y + 18) };
        if (rectsOverlap(hero, trapRect)) {
          ctx.die(
            i18n.pick(
              'You walked straight down YOUR USUAL MOVE trap route.',
              'Apni purani aadat wale trap mein ghus gaya.'
            ),
            'title_slam_hit',
            { reason: 'usual_move_trap', cause: 'crusher' }
          );
          return;
        }
        if (trap.timer >= 24) {
          trap.phase = 'idle';
          trap.timer = 0;
        }
      }

      // Reaching final platform via UNCLASSIFIED brings down the misfiring APPROVED stamp
      const app = state.approvedStamp;
      if (app.phase === 'idle' && hero.x >= tx(21.8)) {
        app.phase = 'telegraph';
        app.timer = 0;
        ctx.audio.play('ai_ping');
      } else if (app.phase === 'telegraph') {
        app.timer += 1;
        if (app.timer >= REG_TELL_FRAMES) {
          app.phase = 'misfire';
          app.timer = 0;
          state.approvedMisfired = true;
          state.endingBeatActive = true;
          syncPlatforms(ctx);
          ctx.audio.play('stamp_thud');
          ctx.renderer?.triggerImpactPunch?.(6, 8);
          ctx.notifyPredictionOutsmarted?.({ forceSilence: true });
          const exit = ctx.world.exit;
          if (exit) {
            exit.disabled = false;
            exit.hidden = false;
          }
        }
      }
      return;
    }

    // Ending Beat: Quiet single line -> complete strategic silence across honest 2.5t gap
    if (state.endingBeatActive && !state.endingLineShown && hero.x >= tx(23.8)) {
      state.endingLineShown = true;
      ctx.narrator.say(i18n.pick("I don't know.", 'Mujhe nahi pata.'), 0);
    }
    if (state.endingLineShown && !state.endingSilence && hero.x >= tx(25.2)) {
      state.endingSilence = true;
      ctx.audio.stopMeme?.();
      ctx.audio.stopTheme?.();
    }
  },

  draw(ctx, g) {
    // Architectural Profiler Bar Watermarks behind arena (fading out completely on Ending Beat!)
    if (!state.endingBeatActive) {
      const traits = state.snapshot?.traits || {};
      g.save();
      g.globalAlpha = 0.22;
      PROFILER_BAR_LABELS.forEach((b, i) => {
        const bx = 136 + i * 144;
        const val = Math.max(0.18, Math.min(1, Number(traits[b.key]) || 0.45));
        const bh = Math.round(val * 220);
        const by = FLOOR_Y - bh;
        g.fillStyle = CH3_PALETTE.INK;
        g.fillRect(bx, by, 72, bh);
        g.font = '800 9px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText(i18n.pick(b.en, b.hi), bx + 36, FLOOR_Y - bh - 8);
      });
      g.restore();
    }

    // Draw Floors (respecting Phase 2 vanishing segment)
    if (state.phase === 2 && state.vanishPhase === 'gone') {
      drawCh3Floor(g, 0, VANISH_FLOOR_ZONE.x);
      drawCh3Floor(
        g,
        VANISH_FLOOR_ZONE.x + VANISH_FLOOR_ZONE.w,
        LEFT_ARENA_FLOOR.w - (VANISH_FLOOR_ZONE.x + VANISH_FLOOR_ZONE.w)
      );
    } else {
      drawCh3Floor(g, 0, LEFT_ARENA_FLOOR.w, state.endingBeatActive ? 'HONEST FLOOR' : null);
    }
    drawCh3Floor(g, HONEST_EXIT_FLOOR.x, HONEST_EXIT_FLOOR.w, state.endingBeatActive ? 'TRUE EXIT' : null);

    // Phase 1 & 2 Right Arena Lock Wall
    if (!state.approvedMisfired) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(ARENA_SEAL_WALL.x, ARENA_SEAL_WALL.y, ARENA_SEAL_WALL.w, ARENA_SEAL_WALL.h);
      g.restore();
    }

    // Phase 1: YOUR USUAL MOVE stamp tell / slam
    if (state.phase === 1 && state.p1Stamp.box) {
      const b = state.p1Stamp.box;
      if (state.p1Stamp.phase === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          frame: state.p1Stamp.timer,
          totalFrames: REG_TELL_FRAMES,
          label: b.label,
        });
      } else if (state.p1Stamp.phase === 'slam') {
        g.save();
        g.fillStyle = CH3_PALETTE.RED;
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 3;
        g.fillRect(b.x, b.y, b.w, b.h);
        g.strokeRect(b.x, b.y, b.w, b.h);
        g.fillStyle = CH3_PALETTE.CARD;
        g.font = '800 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('PREDICTED!', b.x + b.w * 0.5, b.y + b.h * 0.5);
        g.restore();
      }
    }

    // Phase 2: Tethers, Vanishing warning, Redline Sweep & Revision Stamp
    if (state.phase === 2) {
      for (let i = 0; i < state.tethers.length; i++) {
        const te = state.tethers[i];
        if (!te.cut) {
          g.save();
          g.strokeStyle = CH3_PALETTE.INK;
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(te.x + te.w * 0.5, 114);
          g.lineTo(te.x + te.w * 0.5, te.y);
          g.stroke();
          g.fillStyle = CH3_PALETTE.AMBER;
          g.fillRect(te.x, te.y, te.w, te.h);
          g.strokeRect(te.x, te.y, te.w, te.h);
          g.fillStyle = CH3_PALETTE.INK;
          g.font = '800 8px "JetBrains Mono", monospace';
          g.textAlign = 'center';
          g.fillText(`TETHER ${i + 1}`, te.x + te.w * 0.5, te.y - 6);
          g.restore();
        }
      }

      if (state.vanishPhase === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: VANISH_FLOOR_ZONE.x,
          y: FLOOR_Y - 14,
          w: VANISH_FLOOR_ZONE.w,
          h: 22,
          frame: state.vanishTimer,
          totalFrames: REG_TELL_FRAMES,
          label: 'FLOOR ERASING!',
        });
      }

      if (state.sweepPhase === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: REDLINE_SWEEP_ZONE.x,
          y: REDLINE_SWEEP_ZONE.y,
          w: REDLINE_SWEEP_ZONE.w,
          h: REDLINE_SWEEP_ZONE.h,
          frame: state.sweepTimer,
          totalFrames: REG_TELL_FRAMES,
          label: 'REDLINE SWEEP!',
        });
      } else if (state.sweepPhase === 'active') {
        g.save();
        g.fillStyle = CH3_PALETTE.RED;
        g.fillRect(REDLINE_SWEEP_ZONE.x, REDLINE_SWEEP_ZONE.y, REDLINE_SWEEP_ZONE.w, REDLINE_SWEEP_ZONE.h);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2;
        g.strokeRect(REDLINE_SWEEP_ZONE.x, REDLINE_SWEEP_ZONE.y, REDLINE_SWEEP_ZONE.w, REDLINE_SWEEP_ZONE.h);
        g.restore();
      }

      if (state.p2Stamp.box) {
        const b = state.p2Stamp.box;
        if (state.p2Stamp.phase === 'telegraph') {
          drawRegistrationMarkTell(g, {
            x: b.x,
            y: b.y,
            w: b.w,
            h: b.h,
            frame: state.p2Stamp.timer,
            totalFrames: REG_TELL_FRAMES,
            label: 'REVISION STAMP!',
          });
        } else if (state.p2Stamp.phase === 'slam') {
          g.save();
          g.fillStyle = CH3_PALETTE.RED;
          g.fillRect(b.x, b.y, b.w, b.h);
          g.strokeStyle = CH3_PALETTE.INK;
          g.lineWidth = 3;
          g.strokeRect(b.x, b.y, b.w, b.h);
          g.restore();
        }
      }
    }

    // Phase 3: Split Route + Misfiring Giant APPROVED Stamp
    if (state.phase === 3) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(PHASE3_SHELF.x + 3, PHASE3_SHELF.y + 3, PHASE3_SHELF.w, PHASE3_SHELF.h);
      g.fillStyle = state.counterRouteIsLower ? '#FEE2E2' : CH3_PALETTE.CARD;
      g.fillRect(PHASE3_SHELF.x, PHASE3_SHELF.y, PHASE3_SHELF.w, PHASE3_SHELF.h);
      g.strokeStyle = state.counterRouteIsLower ? CH3_PALETTE.RED : CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(PHASE3_SHELF.x, PHASE3_SHELF.y, PHASE3_SHELF.w, PHASE3_SHELF.h);

      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      if (state.counterRouteIsLower) {
        g.fillStyle = CH3_PALETTE.RED;
        g.fillText('YOUR USUAL MOVE ▶', PHASE3_SHELF.x + PHASE3_SHELF.w * 0.5, PHASE3_SHELF.y - 8);
        g.fillStyle = CH3_PALETTE.MUTED;
        g.fillText('UNCLASSIFIED →', tx(16.5), FLOOR_Y - 12);
      } else {
        g.fillStyle = CH3_PALETTE.MUTED;
        g.fillText('UNCLASSIFIED →', PHASE3_SHELF.x + PHASE3_SHELF.w * 0.5, PHASE3_SHELF.y - 8);
        g.fillStyle = CH3_PALETTE.RED;
        g.fillText('YOUR USUAL MOVE ▶', tx(16.5), FLOOR_Y - 12);
      }
      g.restore();

      if (state.usualTrap.phase === 'telegraph') {
        const tr = state.counterRouteIsLower
          ? { x: tx(12.0), y: 310, w: tw(9.4), h: PHASE3_SHELF.y - 310 }
          : { x: tx(12.0), y: PHASE3_SHELF.y + 18, w: tw(9.4), h: FLOOR_Y - (PHASE3_SHELF.y + 18) };
        drawRegistrationMarkTell(g, {
          ...tr,
          frame: state.usualTrap.timer,
          totalFrames: REG_TELL_FRAMES,
          label: 'YOUR USUAL MOVE TRAP!',
        });
      }

      if (state.approvedStamp.phase === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: tx(22.0),
          y: 220,
          w: 112,
          h: FLOOR_Y - 220,
          frame: state.approvedStamp.timer,
          totalFrames: REG_TELL_FRAMES,
          label: 'APPROVED STAMP!',
        });
      } else if (state.approvedMisfired) {
        // Crooked shattered stamp + revealed truth card in top-55%
        g.save();
        g.translate(480, 148);
        g.rotate(-0.04);
        g.fillStyle = CH3_PALETTE.INK;
        g.fillRect(-196, -22, 396, 46);
        g.fillStyle = CH3_PALETTE.CARD;
        g.fillRect(-200, -26, 396, 46);
        g.strokeStyle = CH3_PALETTE.RED;
        g.lineWidth = 3;
        g.strokeRect(-200, -26, 396, 46);
        g.fillStyle = CH3_PALETTE.INK;
        g.font = '800 11.5px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('APPROVED BY PLAYER. NOT BY EDITOR.', -2, -3);
        g.restore();
      }
    }

    // Top-55% Boss Presence: THE EDITOR (Cursor + Pencil + Crooked Stamp) — hidden smoothly on Ending Beat!
    if (!state.endingBeatActive) {
      drawOvermindBanner(g, {
        x: 14,
        y: 10,
        w: 410,
        h: 44,
        text:
          state.phase === 1
            ? `THE EDITOR · BREAK BELIEF (${state.brokenBelief}/3)`
            : state.phase === 2
              ? `REVISION · CUT TETHERS (${state.tethersCut}/2)`
              : 'THE FINAL CUT · PICK A ROUTE',
        textHi:
          state.phase === 1
            ? `THE EDITOR · AADAT TOD (${state.brokenBelief}/3)`
            : state.phase === 2
              ? `REVISION · RASSI KAAT (${state.tethersCut}/2)`
              : 'AAKHRI FAISLA · RASTA CHUN',
      });

      // Editor Cursor + Pencil Nib + Crooked Red Stamp Emblem in Top-Right Safe Zone (y = 10..108 < 297px)
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(674, 14, 270, 90);
      g.fillStyle = CH3_PALETTE.CARD;
      g.fillRect(670, 10, 270, 90);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(670, 10, 270, 90);

      // Cursor arrow icon
      g.fillStyle = CH3_PALETTE.INK;
      g.beginPath();
      g.moveTo(690, 24);
      g.lineTo(706, 52);
      g.lineTo(696, 52);
      g.lineTo(690, 62);
      g.closePath();
      g.fill();

      // Pencil Nib
      g.fillStyle = CH3_PALETTE.AMBER;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.fillRect(722, 26, 36, 12);
      g.strokeRect(722, 26, 36, 12);

      // Crooked Stamp Badge
      g.save();
      g.translate(852, 46);
      g.rotate(-0.08);
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(-62, -16, 124, 30);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(-62, -16, 124, 30);
      g.fillStyle = CH3_PALETTE.CARD;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('THE EDITOR', 0, 2);
      g.restore();

      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'left';
      g.fillText(
        `SNAPSHOT: ${state.snapshot?.archetype?.id || 'AAM_AADMI'} (${state.dominantHabit})`,
        684,
        88
      );
      g.restore();
    } else {
      // Ending Beat quiet speaker line (no red box, pure Paper-Ink calm)
      drawOvermindBanner(g, {
        x: 14,
        y: 10,
        w: 360,
        h: 44,
        text: state.endingLineShown ? "I don't know." : '...',
        textHi: state.endingLineShown ? 'Mujhe nahi pata.' : '...',
        accent: CH3_PALETTE.EMERALD,
      });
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

export default levelTuKaunHai;
