import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { profiler } from '../systems/playstyleProfiler.js';
import { tiles } from '../utils/tiles.js';
import {
  CH4_PALETTE,
  drawCh4ActBadge,
  drawCh4Banner,
  drawCh4Floor,
  drawCh4LoadSheddingOverlay,
  drawCh4PlatformBox,
  drawCh4SpikedPit,
} from './chapter4Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tw, tyFromFloor, pxToTileX, rectTiles } = tiles;

const HERO_H_T = PHYSICS.PLAYER_HEIGHT / TILE;
const SPAWN_X = tx(1.1);
const SPAWN_Y = tyFromFloor(0, HERO_H_T);

let state = null;

function setupPhase(ctx, phaseNum) {
  state.phase = phaseNum;
  state.phaseTimer = 0;
  state.bugButtons = [];
  state.phase1WaveTimer = 0;
  state.phase1Wave = null;
  state.medleyStep = 0; // Phase 2: 0=load_shedding -> 1=half_gravity+btn -> 2=bijli_bill
  state.medleyTimer = 0;
  state.bsodCollapseTimer = 0;
  state.floorCollapsed = false;
  state.pauseDecoyTriggered = false;

  ctx.hero.x = SPAWN_X;
  ctx.hero.y = SPAWN_Y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = true;
  ctx.hero.standingPlatform = null;
  ctx.hero.modifiers.gravityScale = 1;
  ctx.hero.modifiers.controlsReversed = false;

  ctx.chaos?.disarm?.(ctx);

  if (phaseNum === 1) {
    state.bossHp = 100;
    const bug1 = { id: 'l36_p1_bug1', x: tx(6.0), y: tyFromFloor(2.1, 0.48), w: tw(4.6), h: tw(0.48), type: 'solid', oneWay: true, passThrough: true, pressed: false, customRender: true };
    const bug2 = { id: 'l36_p1_bug2', x: tx(19.0), y: tyFromFloor(2.1, 0.48), w: tw(4.6), h: tw(0.48), type: 'solid', oneWay: true, passThrough: true, pressed: false, customRender: true };
    state.bugButtons = [bug1, bug2];
    state.platforms = [
      { id: 'l36_p1_floor', x: tx(0), y: FLOOR_Y, w: tw(30.0), h: FLOOR_H, type: 'solid', customRender: true },
      bug1,
      bug2,
    ];
    state.phase1Wave = {
      id: 'l36_p1_sweep',
      x: tx(12.2),
      y: tyFromFloor(0, 0.9),
      w: tw(3.2),
      h: tw(0.9),
      type: 'spikes',
      direction: 'up',
      disabled: true,
      sound: 'crt_glitch',
      reason: 'boss_archetype_attack',
      roast: i18n.pick(`OVERMIND read your ${state.archetypeId} habits!`, `BAAP.AI ne teri ${state.archetypeId} aadat padh li!`),
    };
    state.hazards = [state.phase1Wave];
  } else if (phaseNum === 2) {
    state.unlockedPhase = Math.max(state.unlockedPhase, 2);
    state.bossHp = 66;
    const bugHigh = {
      id: 'l36_p2_bughigh',
      x: tx(12.6),
      y: tyFromFloor(4.1, 0.48),
      w: tw(4.8),
      h: tw(0.48),
      type: 'solid',
      oneWay: true,
      passThrough: true,
      broken: true,
      pressed: false,
      customRender: true,
    };
    state.bugButtons = [bugHigh];
    state.platforms = [
      { id: 'l36_p2_floor', x: tx(0), y: FLOOR_Y, w: tw(30.0), h: FLOOR_H, type: 'solid', customRender: true },
      bugHigh,
    ];
    state.medleyBeam = {
      id: 'l36_p2_beam',
      x: tx(12.8),
      y: tyFromFloor(0, 0.85),
      w: tw(4.0),
      h: tw(0.85),
      type: 'spikes',
      direction: 'up',
      disabled: true,
      sound: 'breaker_pop',
      reason: 'boss_medley_hazard',
      roast: i18n.pick('Medley beam roasted you mid-monologue!', 'Power cut mein boss ke beam se bhid gaya!'),
    };
    state.hazards = [state.medleyBeam];

    ctx.audio?.play?.('breaker_pop');
    ctx.chaos?.arm?.({
      slug: 'baap_boss_finale',
      attempt: ctx.attempt || 1,
      seed: 3602,
      autoPick: false,
      events: ['load_shedding', 'half_gravity', 'bijli_bill'],
      onInteract: (_ev, actionId) => {
        if (actionId === 'pay_bill' && state && state.phase === 2) {
          state.bossHp = 33;
          ctx.audio?.play?.('marks_ding');
          setupPhase(ctx, 3);
        }
      },
    });
  } else {
    state.unlockedPhase = 3;
    state.bossHp = 33;
    state.floorLeft = { id: 'l36_p3_fleft', x: tx(0), y: FLOOR_Y, w: tw(10.5), h: FLOOR_H, type: 'solid', broken: false, customRender: true };
    state.floorMid = { id: 'l36_p3_fmid', x: tx(10.5), y: FLOOR_Y, w: tw(11.5), h: FLOOR_H, type: 'solid', broken: false, customRender: true };
    const step1 = { id: 'l36_p3_s1', x: tx(8.0), y: tyFromFloor(1.8, 0.45), w: tw(3.8), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true };
    const step2 = { id: 'l36_p3_s2', x: tx(13.2), y: tyFromFloor(3.0, 0.45), w: tw(4.0), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true };
    const step3 = { id: 'l36_p3_s3', x: tx(18.6), y: tyFromFloor(1.8, 0.45), w: tw(4.2), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true };
    const rightEnd = { id: 'l36_p3_end', x: tx(24.0), y: FLOOR_Y, w: tw(6.0), h: FLOOR_H, type: 'solid', customRender: true };

    state.pauseTrapSpike = {
      id: 'l36_p3_pausespike',
      x: tx(24.2),
      y: tyFromFloor(0, 1.5),
      w: tw(2.0),
      h: tw(1.5),
      type: 'spikes',
      direction: 'up',
      disabled: true,
      sound: 'bsod_crash',
      reason: 'pause_bait',
      roast: i18n.pick('Never pause for a boss begging for mercy!', 'Boss ke kehne pe Pause dabaya? RESUME spike!'),
    };

    state.platforms = [state.floorLeft, state.floorMid, step1, step2, step3, rightEnd];
    state.hazards = [state.pauseTrapSpike];
    ctx.audio?.play?.('bsod_crash');
  }

  syncWorld(ctx);
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = state.hazards;
  const realExit = rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 });
  const canExit = state.phase === 3;
  ctx.world.level.exit = {
    ...realExit,
    fake: false,
    hidden: !canExit,
    disabled: !canExit,
  };
}

function getDecoyPauseRect() {
  if (!state || state.phase !== 3 || state.pauseDecoyTriggered) return null;
  // Strictly inside top 55% safe zone (y = 148..184 <= 297)
  return { x: 392, y: 148, w: 176, h: 36 };
}

function getBannerText() {
  if (!state) return { en: '', hi: '' };
  if (state.phase === 1) {
    return {
      en: `PHASE 1 (${state.archetypeId}): Jump onto both SUBMIT BUG REPORT pads!`,
      hi: `PHASE 1 (${state.archetypeId}): Dono SUBMIT BUG REPORT buttons pe kood!`,
    };
  }
  if (state.phase === 2) {
    if (state.medleyStep === 0) return { en: 'PHASE 2: Power cut medley! Stay clear of center beam.', hi: 'PHASE 2: Power cut! Beech wale beam se bach.' };
    if (state.medleyStep === 1) return { en: '50% Gravity active! Jump up onto SUBMIT BUG REPORT!', hi: '50% Gravity! Upar SUBMIT BUG REPORT pe kood!' };
    return { en: 'Tap PAY ₹14,999 above to shatter the Boss firewall!', hi: 'Upar PAY ₹14,999 dabaa ke Boss ka shield tod!' };
  }
  return {
    en: 'BSOD DELETING FLOOR! Climb blue blocks — DO NOT hit Pause!',
    hi: 'BSOD FLOOR GIR RAHA! Blue blocks pe bhaag — PAUSE mat dabana!',
  };
}

export default {
  id: 35,
  slot: 35,
  slug: 'baap_boss_finale',
  code: 'LVL 36',
  name: 'FINAL EXAM: OVERMIND',
  title: 'LVL 36 — FINAL EXAM: OVERMIND',
  clearTitle: 'LVL 36 CLEARED — OVERMIND DEFEATED!',
  theme: 'boss',
  narratorIntro: 'Final Exam begins now. All your habits belong to me.',
  narratorShame: 'Promised extra credit, hit Pause, and walked straight into a BSOD trap.',
  narratorZeroDeath: 'Defeated OVERMIND.AI with zero deaths! Chapter 3 Boss Conquered!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Phase 1: Jump onto both SUBMIT BUG REPORT platforms. Phase 2: Wait 1.6s through Load Shedding, jump onto the high button in Half Gravity, then tap PAY on the bill HUD. Phase 3: Cross the blue BSOD stairs and ignore the fake Pause Game button!',
    sound: 'yaad_aya',
  },
  spawn: { x: SPAWN_X, y: SPAWN_Y },
  platforms: [],
  hazards: [],
  exit: rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 }),

  init(ctx) {
    const prof = ctx?.profiler || profiler;
    const archInfo = prof.getArchetype?.();
    state = {
      tick: 0,
      disposed: false,
      archetypeId: archInfo?.id || 'AAM_AADMI',
      phase: 1,
      unlockedPhase: 1,
      phaseTimer: 0,
      bossHp: 100,
      platforms: [],
      hazards: [],
      bugButtons: [],
      phase1WaveTimer: 0,
      phase1Wave: null,
      medleyStep: 0,
      medleyTimer: 0,
      medleyBeam: null,
      bsodCollapseTimer: 0,
      floorCollapsed: false,
      floorLeft: null,
      floorMid: null,
      pauseDecoyTriggered: false,
      pauseTrapSpike: null,
    };
    setupPhase(ctx, 1);
  },

  onRespawn(ctx) {
    if (!state) return;
    setupPhase(ctx, Math.max(1, state.unlockedPhase || 1));
  },

  onPointerDown(ctx, coords) {
    if (!state || !coords) return false;
    const r = getDecoyPauseRect();
    if (
      r &&
      coords.x >= r.x &&
      coords.x <= r.x + r.w &&
      coords.y >= r.y &&
      coords.y <= r.y + r.h
    ) {
      state.pauseDecoyTriggered = true;
      ctx.audio?.play?.('bsod_crash');
      ctx.renderer?.triggerShake?.(9, 0.2);
      if (state.pauseTrapSpike) state.pauseTrapSpike.disabled = false;
      ctx.triggerDeath(
        i18n.pick('Never hit Pause when the boss begs!', 'Boss ke kehne pe Pause dabaya? BSOD TRAP!'),
        'bsod_crash',
        { reason: 'pause_bait' }
      );
      return true;
    }
    return false;
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;
    state.phaseTimer += dt;

    const hero = ctx.hero;

    if (state.phase === 1) {
      state.phase1WaveTimer += dt;
      // Telegraph 1.0s..2.0s -> active sweep -> cooldown
      const cyc = state.phase1WaveTimer % 3.4;
      if (state.phase1Wave) {
        state.phase1Wave.disabled = cyc < 1.8;
      }

      for (const btn of state.bugButtons) {
        if (!btn.pressed && hero.standingPlatform === btn) {
          btn.pressed = true;
          state.bossHp = Math.max(66, state.bossHp - 17);
          ctx.audio?.play?.('dhol_roll_hit');
          ctx.renderer?.triggerShake?.(6, 0.14);
        }
      }

      if (state.bugButtons.every((b) => b.pressed)) {
        setupPhase(ctx, 2);
        return;
      }
    } else if (state.phase === 2) {
      state.medleyTimer += dt;

      if (state.medleyStep === 0) {
        if (state.medleyBeam) {
          state.medleyBeam.disabled = state.medleyTimer < 1.0 || state.medleyTimer > 2.2;
        }
        if (state.medleyTimer >= 2.3) {
          state.medleyStep = 1;
          state.medleyTimer = 0;
          if (state.medleyBeam) state.medleyBeam.disabled = true;
          hero.modifiers.gravityScale = 0.55;
          if (state.bugButtons[0]) state.bugButtons[0].broken = false;
          state.bossHp = 55;
          ctx.audio?.play?.('ai_ping');
        }
      } else if (state.medleyStep === 1) {
        const highBtn = state.bugButtons[0];
        if (highBtn && !highBtn.pressed && hero.standingPlatform === highBtn) {
          highBtn.pressed = true;
          state.medleyStep = 2;
          state.medleyTimer = 0;
          hero.modifiers.gravityScale = 1;
          state.bossHp = 44;
          ctx.audio?.play?.('dhol_roll_hit');
          ctx.chaos?.force?.('bijli_bill', 0);
        }
      } else if (state.medleyStep === 2) {
        // Keep forcing bijli_bill if player hasn't clicked PAY yet
        const cState = ctx.chaos?.getState?.();
        if (cState?.state === 'IDLE' && cState?.queuedCount === 0) {
          ctx.chaos?.force?.('bijli_bill', 0);
        }
      }
    } else if (state.phase === 3) {
      state.bsodCollapseTimer += dt;
      if (!state.floorCollapsed && state.bsodCollapseTimer >= 1.15) {
        state.floorCollapsed = true;
        if (state.floorLeft) state.floorLeft.broken = true;
        if (state.floorMid) state.floorMid.broken = true;
        ctx.audio?.play?.('stamp_thud');
        ctx.renderer?.triggerShake?.(8, 0.2);
      }
    }

    if (hero.y + hero.h > FLOOR_Y + 40) {
      ctx.triggerDeath(
        i18n.pick('BSOD erased the floor right beneath your feet!', 'BSOD ne floor delete kar diya!'),
        'bsod_crash',
        { reason: 'bsod_pit' }
      );
    }
  },

  onExit() {
    if (state) {
      state.bossHp = 0;
    }
    return true;
  },

  draw(ctx, g) {
    if (!state) return;

    // Giant CRT Boss Chassis strictly in top 55% (y = 60..140)
    const bossX = 290;
    const bossY = 60;
    const bossW = 380;
    const bossH = 78;
    g.save();
    g.fillStyle = CH4_PALETTE.INK;
    g.fillRect(bossX + 4, bossY + 4, bossW, bossH);
    g.fillStyle = state.phase === 3 ? '#1D4ED8' : '#1E1D1A';
    g.fillRect(bossX, bossY, bossW, bossH);
    g.strokeStyle = CH4_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(bossX, bossY, bossW, bossH);

    g.fillStyle = '#FFFFFF';
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.fillText(
      state.phase === 3 ? 'BSOD: DELETING LEVEL 99% — HIT PAUSE!' : `OVERMIND.AI · PHASE ${state.phase}/3`,
      bossX + 14,
      bossY + 22
    );
    g.textAlign = 'right';
    g.fillStyle = CH4_PALETTE.AMBER;
    g.fillText(`HP ${state.bossHp}%`, bossX + bossW - 14, bossY + 22);

    // Boss HP Bar
    g.fillStyle = '#33312C';
    g.fillRect(bossX + 14, bossY + 34, bossW - 28, 12);
    g.fillStyle = state.bossHp > 50 ? CH4_PALETTE.RED : CH4_PALETTE.EMERALD;
    g.fillRect(bossX + 14, bossY + 34, Math.round(((bossW - 28) * state.bossHp) / 100), 12);

    g.fillStyle = '#E5E0D5';
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(
      state.phase === 3
        ? i18n.pick('"WAIT — HIT PAUSE FOR EXTRA CREDIT!"', '"RUK — PAUSE DABAA DE!"')
        : `TARGET ARCHETYPE: ${state.archetypeId}`,
      bossX + bossW * 0.5,
      bossY + 62
    );
    g.restore();

    if (state.phase === 1) {
      drawCh4Floor(g, tx(0), tw(30.0), 'BOSS ARENA · PHASE 1');
      if (state.phase1Wave && state.phase1Wave.disabled) {
        g.save();
        g.strokeStyle = CH4_PALETTE.RED;
        g.lineWidth = 2;
        g.setLineDash([5, 4]);
        g.strokeRect(state.phase1Wave.x, state.phase1Wave.y, state.phase1Wave.w, state.phase1Wave.h);
        g.restore();
      }
      for (const btn of state.bugButtons) {
        drawCh4PlatformBox(g, btn, {
          fill: btn.pressed ? CH4_PALETTE.EMERALD : CH4_PALETTE.AMBER,
          label: btn.pressed ? 'BUG SUBMITTED ✓' : 'SUBMIT BUG REPORT',
        });
      }
    } else if (state.phase === 2) {
      drawCh4Floor(g, tx(0), tw(30.0), `CHAOS MEDLEY · STEP ${state.medleyStep + 1}/3`);
      if (state.medleyStep >= 1 && state.bugButtons[0]) {
        drawCh4PlatformBox(g, state.bugButtons[0], {
          fill: state.bugButtons[0].pressed ? CH4_PALETTE.EMERALD : CH4_PALETTE.AMBER,
          label: state.bugButtons[0].pressed ? 'PATCHED ✓' : 'SUBMIT BUG REPORT',
        });
      }
      if (state.medleyStep === 0 && state.medleyBeam?.disabled) {
        g.save();
        g.strokeStyle = CH4_PALETTE.RED;
        g.lineWidth = 2;
        g.setLineDash([4, 4]);
        g.strokeRect(state.medleyBeam.x, state.medleyBeam.y, state.medleyBeam.w, state.medleyBeam.h);
        g.restore();
      }
      if (state.medleyStep === 0) {
        drawCh4LoadSheddingOverlay(g, ctx.hero, [state.medleyBeam]);
      }
    } else {
      if (!state.floorCollapsed) {
        drawCh4Floor(g, tx(0), tw(22.0), 'DELETING FLOOR...', { fill: '#DBEAFE', crust: '#EF4444' });
      } else {
        drawCh4SpikedPit(g, tx(0), tw(24.0));
      }
      drawCh4Floor(g, tx(24.0), tw(6.0), 'REAL EXIT');
      for (let i = 2; i <= 4; i++) {
        drawCh4PlatformBox(g, state.platforms[i], {
          fill: CH4_PALETTE.BLUE,
          label: `BSOD ${i - 1}`,
        });
      }

      const decoy = getDecoyPauseRect();
      if (decoy) {
        g.save();
        g.fillStyle = CH4_PALETTE.INK;
        g.fillRect(decoy.x + 3, decoy.y + 3, decoy.w, decoy.h);
        g.fillStyle = CH4_PALETTE.AMBER;
        g.fillRect(decoy.x, decoy.y, decoy.w, decoy.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(decoy.x, decoy.y, decoy.w, decoy.h);
        g.fillStyle = CH4_PALETTE.INK;
        g.font = '800 10.5px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('⏸ PAUSE GAME (FAKE)', decoy.x + decoy.w * 0.5, decoy.y + decoy.h * 0.5);
        g.restore();
      }
    }

    const banner = getBannerText();
    drawCh4Banner(g, { textEn: banner.en, textHi: banner.hi });
    drawCh4ActBadge(g, state.phase, 3, 'FINAL BOSS', 'AAKHRI EXAM', {
      extraRight: `HP ${state.bossHp}%`,
    });
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    return [
      `L36 Phase=${state.phase} HP=${state.bossHp} Medley=${state.medleyStep} X=${pxToTileX(ctx.hero.x).toFixed(2)}t Collapsed=${state.floorCollapsed}`,
    ];
  },

  dispose(ctx) {
    if (ctx?.hero) {
      ctx.hero.modifiers.gravityScale = 1;
      ctx.hero.modifiers.controlsReversed = false;
    }
    if (state) state.disposed = true;
  },
};
