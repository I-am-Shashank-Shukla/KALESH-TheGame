import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import {
  CH4_PALETTE,
  drawCh4ActBadge,
  drawCh4Banner,
  drawCh4Floor,
  drawCh4PlatformBox,
  drawCh4SpikedPit,
  drawCh4TransitionCurtain,
} from './chapter4Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tw, tyFromFloor, pxToTileX, rectTiles } = tiles;

const HERO_H_T = PHYSICS.PLAYER_HEIGHT / TILE;
const SPAWN_X = tx(1.1);
const SPAWN_Y = tyFromFloor(0, HERO_H_T);
const TRANSITION_DUR_S = 0.34;

let state = null;

function setupAct(ctx, actNum, withCurtain = false) {
  state.act = actNum;
  state.actTimer = 0;
  state.clapperTriggered = false;
  state.swapTimer = 0;
  state.swapState = 'idle'; // 'idle' | 'telegraph' | 'spiked' | 'clean'
  state.retakeStarted = false;
  state.retakeTimer = 0;
  state.retakeDone = false;
  state.clapperPlatforms = [];
  state.platBSpike = null;

  if (withCurtain) state.transitionTimer = TRANSITION_DUR_S;

  ctx.hero.x = SPAWN_X;
  ctx.hero.y = SPAWN_Y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = true;
  ctx.hero.standingPlatform = null;

  ctx.chaos?.disarm?.(ctx);

  if (actNum === 1) {
    state.platforms = [
      { id: 'l35_a1_f1', x: tx(0), y: FLOOR_Y, w: tw(8.4), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l35_a1_f2', x: tx(10.0), y: FLOOR_Y, w: tw(7.5), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l35_a1_f3', x: tx(19.1), y: FLOOR_Y, w: tw(10.9), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    // Letterbox ceiling blades at y = 314..342 (3.06t above floor -> 4-frame hops clear cleanly, full hold bonks!)
    state.hazards = [
      {
        id: 'l35_a1_ceil1',
        x: tx(6.0),
        y: 314,
        w: tw(6.0),
        h: 28,
        type: 'spikes',
        direction: 'down',
        sound: 'projector_whir',
        reason: 'letterbox_bonk',
        roast: i18n.pick('CUT! Head hit the 2.39:1 cinema letterbox ceiling!', 'CUT! Sar cinema bar se takra gaya! Tap-jump maar!'),
      },
      {
        id: 'l35_a1_ceil2',
        x: tx(15.2),
        y: 314,
        w: tw(6.0),
        h: 28,
        type: 'spikes',
        direction: 'down',
        sound: 'projector_whir',
        reason: 'letterbox_bonk',
        roast: i18n.pick('Full jump ruined the cinema framing!', 'Full jump se framing kharab ho gayi!'),
      },
    ];
    ctx.audio?.play?.('projector_whir');
  } else if (actNum === 2) {
    state.unlockedAct = Math.max(state.unlockedAct, 2);
    const platA = { id: 'l35_a2_pA', x: tx(10.0), y: tyFromFloor(1.5, 0.45), w: tw(5.4), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true };
    const platB = { id: 'l35_a2_pB', x: tx(16.8), y: tyFromFloor(1.5, 0.45), w: tw(5.4), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true };
    state.platforms = [
      { id: 'l35_a2_start', x: tx(0), y: FLOOR_Y, w: tw(8.6), h: FLOOR_H, type: 'solid', customRender: true },
      platA,
      platB,
      { id: 'l35_a2_end', x: tx(23.6), y: FLOOR_Y, w: tw(6.4), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.platBSpike = {
      id: 'l35_a2_bspike',
      x: tx(17.2),
      y: tyFromFloor(1.95, 0.65),
      w: tw(4.6),
      h: tw(0.65),
      type: 'spikes',
      direction: 'up',
      disabled: true,
      sound: 'crt_glitch',
      reason: 'angle_swap_spike',
      roast: i18n.pick('CUT! Platform swapped from SAFE to SPIKE right before landing!', 'CUT! SAFE likha tha, spike nikla! 1s wait kar.'),
    };
    state.hazards = [state.platBSpike];
    ctx.chaos?.arm?.({
      slug: 'director_cut',
      attempt: ctx.attempt || 1,
      seed: 3502,
      autoPick: false,
      events: ['autocorrect_swap'],
    });
  } else {
    state.unlockedAct = 3;
    const c1 = { id: 'l35_a3_c1', x: tx(8.8), y: tyFromFloor(1.9, 0.45), baseY: tyFromFloor(1.9, 0.45), w: tw(4.2), h: tw(0.45), type: 'solid', customRender: true };
    const c2 = { id: 'l35_a3_c2', x: tx(14.5), y: tyFromFloor(2.5, 0.45), baseY: tyFromFloor(2.5, 0.45), w: tw(4.2), h: tw(0.45), type: 'solid', customRender: true };
    state.clapperPlatforms = [c1, c2];
    state.platforms = [
      { id: 'l35_a3_start', x: tx(0), y: FLOOR_Y, w: tw(7.5), h: FLOOR_H, type: 'solid', customRender: true },
      c1,
      c2,
      { id: 'l35_a3_stage', x: tx(20.1), y: FLOOR_Y, w: tw(9.9), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.retakeHazard = {
      id: 'l35_a3_retake',
      x: tx(24.6),
      y: tyFromFloor(0, 1.8),
      w: tw(1.9),
      h: tw(1.8),
      disabled: true,
      customRender: true,
      sound: 'crt_glitch',
      reason: 'retake_ghost',
      roast: i18n.pick('Walked into the RETAKE ghost loop! Wait 3s for WRAP!', 'RETAKE chal raha tha! 3 second wait kar.'),
    };
    state.hazards = [state.retakeHazard];
    ctx.audio?.play?.('cooker_whistle');
    ctx.chaos?.arm?.({
      slug: 'director_cut',
      attempt: ctx.attempt || 1,
      seed: 3503,
      autoPick: false,
      events: ['cooker_seeti'],
    });
  }

  syncWorld(ctx);
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = state.hazards;
  const realExit = rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 });
  const canExit = state.act === 3 && state.retakeDone;
  ctx.world.level.exit = {
    ...realExit,
    fake: false,
    hidden: !canExit,
    disabled: !canExit,
  };
}

function getBannerText() {
  if (!state) return { en: '', hi: '' };
  if (state.act === 1) {
    return { en: '2.39:1 Widescreen Set! Short tap-hops ONLY under ceiling spikes.', hi: 'Cinema bars niche hain! Chhote tap-jump maarna.' };
  }
  if (state.act === 2) {
    if (state.swapState === 'telegraph') {
      return { en: 'CUT! WRONG ANGLE! Platform B turning SPIKE in 1.0s — HOLD!', hi: 'CUT! Platform B pe SPIKE aa raha hai — RUK!' };
    }
    if (state.swapState === 'spiked') {
      return { en: 'SPIKE LIVE on Platform B! Wait cleanly on Platform A!', hi: 'Platform B pe SPIKE chalu hai! Platform A pe ruk!' };
    }
    if (state.swapState === 'clean') {
      return { en: 'CLEAN TAKE! Cross Platform B into Scene 3!', hi: 'TAKE CLEAN HAI! Ab aage nikal!' };
    }
    return { en: 'Hit the ACTION clapperboard and watch the SAFE ↔ SPIKE labels.', hi: 'ACTION clapperboard cross kar, SAFE aur SPIKE dekh ke chal.' };
  }
  if (!state.retakeStarted) {
    return { en: 'Ride the steam clapperboards cleanly to the Finale Set.', hi: 'Steam clapperboards se Finale Set tak pahunch.' };
  }
  if (!state.retakeDone) {
    return {
      en: `RETAKE! Ghost reel hazard active (${Math.max(0, 3.0 - state.retakeTimer).toFixed(1)}s left)!`,
      hi: `RETAKE! Ghost hazard chalu (${Math.max(0, 3.0 - state.retakeTimer).toFixed(1)}s ruk)!`,
    };
  }
  return { en: "IT'S A WRAP! Step cleanly through the unlocked Exit Door!", hi: 'PACK UP! Seedha Exit Door mein jaa!' };
}

export default {
  id: 34,
  slot: 34,
  slug: 'director_cut',
  code: 'LVL 35',
  name: "THE DIRECTOR'S CUT",
  title: "LVL 35 — THE DIRECTOR'S CUT",
  clearTitle: 'LVL 35 CLEARED — FINAL CUT APPROVED!',
  theme: 'cinema',
  narratorIntro: 'Silence on set! Mind the 2.39:1 ceiling blades.',
  narratorShame: 'Cut on the first take. The studio wants another retake.',
  narratorZeroDeath: 'One-take wonder! Even the angry director dropped the megaphone.',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Act 1: Use quick tap-jumps across pits so your head stays below ceiling spikes. Act 2: Wait on Platform A during the 1.0s telegraph + 1.8s spike swap before crossing Platform B. Act 3: Cross moving steam platforms, then wait 3.0s at the RETAKE stage until the ghost fades.',
    sound: 'yaad_aya',
  },
  spawn: { x: SPAWN_X, y: SPAWN_Y },
  platforms: [],
  hazards: [],
  exit: rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 }),

  init(ctx) {
    state = {
      tick: 0,
      disposed: false,
      act: 1,
      unlockedAct: 1,
      actTimer: 0,
      transitionTimer: 0,
      platforms: [],
      hazards: [],
      clapperTriggered: false,
      swapTimer: 0,
      swapState: 'idle',
      platBSpike: null,
      clapperPlatforms: [],
      retakeStarted: false,
      retakeTimer: 0,
      retakeDone: false,
      retakeHazard: null,
    };
    setupAct(ctx, 1, false);
  },

  onRespawn(ctx) {
    if (!state) return;
    setupAct(ctx, Math.max(1, state.unlockedAct || 1), false);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;
    state.actTimer += dt;
    if (state.transitionTimer > 0) {
      state.transitionTimer = Math.max(0, state.transitionTimer - dt);
    }

    const hero = ctx.hero;
    const hCenterT = pxToTileX(hero.x + hero.w * 0.5);

    if (state.act === 1) {
      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 2, true);
        return;
      }
    } else if (state.act === 2) {
      if (!state.clapperTriggered && hCenterT >= 5.2) {
        state.clapperTriggered = true;
        state.swapState = 'telegraph';
        state.swapTimer = 0;
        ctx.audio?.play?.('siren_ticker');
        ctx.narrator?.roast?.(
          i18n.pick('CUT! WRONG ANGLE! Swap in 1.0s!', 'CUT! WRONG ANGLE! 1s mein trap!'),
          { duration: 1.8, syncHud: true }
        );
      }

      if (state.clapperTriggered && state.swapState !== 'clean') {
        state.swapTimer += dt;
        if (state.swapState === 'telegraph' && state.swapTimer >= 1.0) {
          state.swapState = 'spiked';
          state.swapTimer = 0;
          ctx.audio?.play?.('crt_glitch');
          if (state.platBSpike) state.platBSpike.disabled = false;
        } else if (state.swapState === 'spiked' && state.swapTimer >= 1.8) {
          state.swapState = 'clean';
          if (state.platBSpike) state.platBSpike.disabled = true;
          ctx.audio?.play?.('marks_ding');
        }
      }

      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 3, true);
        return;
      }
    } else if (state.act === 3) {
      for (let i = 0; i < state.clapperPlatforms.length; i++) {
        const p = state.clapperPlatforms[i];
        const prevY = p.y;
        p.y = p.baseY + Math.sin(state.actTimer * 2.1 + i * 1.4) * 26;
        p.dy = p.y - prevY;
        p.dx = 0;
      }

      if (!state.retakeStarted && hCenterT >= 20.8 && hero.grounded) {
        state.retakeStarted = true;
        state.retakeTimer = 0;
        if (state.retakeHazard) state.retakeHazard.disabled = false;
        ctx.audio?.play?.('projector_whir');
      }

      if (state.retakeStarted && !state.retakeDone) {
        state.retakeTimer += dt;
        if (state.retakeTimer >= 3.0) {
          state.retakeDone = true;
          if (state.retakeHazard) state.retakeHazard.disabled = true;
          ctx.audio?.play?.('marks_ding');
          syncWorld(ctx);
        }
      }
    }

    if (hero.y + hero.h > FLOOR_Y + 40) {
      ctx.triggerDeath(
        i18n.pick('Fell off the soundstage! Director is furious.', 'Soundstage se neeche gir gaya!'),
        'faaah',
        { reason: 'pit' }
      );
    }
  },

  draw(ctx, g) {
    if (!state) return;

    if (state.act === 1) {
      // Crisp 2.39:1 black cinema letterbox framing (keeps HUD banner readable above!)
      g.save();
      g.fillStyle = CH4_PALETTE.INK;
      g.fillRect(0, 290, LOGICAL_WIDTH, 24);
      g.fillRect(0, 520, LOGICAL_WIDTH, 20);
      g.restore();

      drawCh4Floor(g, tx(0), tw(8.4), 'SCENE 1 · 2.39:1');
      drawCh4SpikedPit(g, tx(8.4), tw(1.6));
      drawCh4Floor(g, tx(10.0), tw(7.5), 'TAP-JUMP LANE');
      drawCh4SpikedPit(g, tx(17.5), tw(1.6));
      drawCh4Floor(g, tx(19.1), tw(10.9), 'TAKE 1');

      const gate = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      drawCh4PlatformBox(g, gate, { fill: CH4_PALETTE.AMBER, label: 'SCENE 2 →' });
    } else if (state.act === 2) {
      drawCh4Floor(g, tx(0), tw(8.6), 'ACTION!');
      drawCh4SpikedPit(g, tx(8.6), tw(15.0));
      drawCh4Floor(g, tx(23.6), tw(6.4), 'CUT COMPLETE');

      // Clapperboard sign
      const clap = rectTiles({ x: 4.8, y: 0, w: 1.1, h: 1.1 });
      drawCh4PlatformBox(g, clap, { fill: CH4_PALETTE.INK, label: 'ACTION!', labelColor: '#FFFFFF' });

      drawCh4PlatformBox(g, state.platforms[1], { fill: CH4_PALETTE.CARD, label: 'A · SAFE ✓' });
      const bIsTelegraph = state.swapState === 'telegraph';
      const bIsSpiked = state.swapState === 'spiked';
      drawCh4PlatformBox(g, state.platforms[2], {
        fill: bIsSpiked ? CH4_PALETTE.RED : bIsTelegraph ? CH4_PALETTE.AMBER : CH4_PALETTE.EMERALD,
        label: bIsSpiked ? 'B · SPIKE!' : bIsTelegraph ? 'B · SWAP 1s' : 'B · SAFE ✓',
        labelColor: bIsSpiked ? '#FFFFFF' : CH4_PALETTE.INK,
      });

      const gate = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      drawCh4PlatformBox(g, gate, { fill: CH4_PALETTE.EMERALD, label: 'SCENE 3 →', labelColor: '#FFFFFF' });
    } else {
      drawCh4Floor(g, tx(0), tw(7.5), 'STEAM VENTS');
      drawCh4SpikedPit(g, tx(7.5), tw(12.6));
      drawCh4Floor(g, tx(20.1), tw(9.9), state.retakeDone ? 'WRAP ✓' : 'RETAKE STAGE');

      for (let i = 0; i < state.clapperPlatforms.length; i++) {
        drawCh4PlatformBox(g, state.clapperPlatforms[i], {
          fill: CH4_PALETTE.BLUE,
          label: `CLAPPER ${i + 1}`,
        });
      }

      if (state.retakeStarted && !state.retakeDone && state.retakeHazard) {
        const pulse = 0.65 + 0.35 * Math.sin(state.actTimer * 12);
        g.save();
        g.globalAlpha = pulse;
        drawCh4PlatformBox(g, state.retakeHazard, {
          fill: CH4_PALETTE.RED,
          label: 'RETAKE GHOST',
          labelColor: '#FFFFFF',
        });
        g.restore();
      }
    }

    const banner = getBannerText();
    drawCh4Banner(g, { textEn: banner.en, textHi: banner.hi });
    drawCh4ActBadge(g, state.act, 3, "DIRECTOR'S CUT", 'CINEMA KALESH', {
      extraRight: state.act === 2 && state.swapState !== 'idle' ? state.swapState.toUpperCase() : null,
    });
    drawCh4TransitionCurtain(
      g,
      state.transitionTimer,
      TRANSITION_DUR_S,
      state.act,
      state.act === 2 ? 'WRONG ANGLE' : 'FINAL RETAKE',
      state.act === 2 ? 'GALAT ANGLE' : 'RETAKE SCENE'
    );
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    return [
      `L35 Act=${state.act} X=${pxToTileX(ctx.hero.x).toFixed(2)}t Swap=${state.swapState} Retake=${state.retakeDone}`,
    ];
  },

  dispose() {
    if (state) state.disposed = true;
  },
};
