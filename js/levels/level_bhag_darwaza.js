import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Arena Geometry (30 x 16.875 grid via js/utils/tiles.js) ───────────────────
const LEFT_END_T = 11.0;
const RIGHT_START_T = 14.0; // 3.0t center pit
const SPAWN_X_T = 2.5;
const INTRO_AWAKE_X_T = 15.0;
const INTRO_STALL_S = 3.5;

const INTERVAL_LIMIT_S = 45.0;

const BOSS_W_T = 1.8;
const BOSS_H_T = 2.5;
const BOSS_INTRO_X_T = 25.0;
const BOSS_P1_HOME_X_T = 25.5;
const BOSS_P1_STUN_X_T = 14.8;
const BOSS_P2_HOME_X_T = 4.5;
const BOSS_P3_HOME_X_T = 25.0;

const FAKE_CLONE_X_T = 24.5;

// Platform Specs (oneWay: true prevents underside head-bonk lockouts)
const P_LEFT_SPEC = Object.freeze({ x: 3.5, topT: 2.4, w: 4.5, h: 0.6 });
const P_RIGHT_SPEC = Object.freeze({ x: 18.0, topT: 2.4, w: 4.5, h: 0.6 });
const P_MID_SPEC = Object.freeze({ x: 10.5, topT: 4.4, w: 4.0, h: 0.6 });

// Phase Timing Constants (seconds, 60Hz deterministic)
const P1_TRANS_S = 0.9;
const P1_SPEAR_STATE_S = 2.6;
const P1_SPEAR_1_TIME_S = 0.7;
const P1_SPEAR_2_TIME_S = 1.65;
const P1_CHARGE_STATE_S = 1.6;
const P1_CHARGE_TELEGRAPH_S = 0.6;
const P1_CHARGE_SPEED_T_S = 11.5;
const P1_STUN_STATE_S = 2.4;
const P1_RETURN_STATE_S = 0.48;

const P2_TRANS_S = 1.0;
const P2_MIRAGE_STATE_S = 2.2;
const P2_LIGHTNING_STATE_S = 2.8;
const P2_LIGHTNING_WARN_S = 1.0;
const P2_LIGHTNING_STRIKE_END_S = 1.6;
const P2_CAPE_STUCK_S = 2.5;

const LIGHTNING_SLOTS = Object.freeze([
  { id: 'bolt-1', x: 1.5, w: 2.0 },
  { id: 'bolt-2', x: 15.0, w: 2.5 },
  { id: 'bolt-3', x: 21.5, w: 2.5 },
]);

const P3_TRANS_S = 0.9;
const P3_SHOCK_INTERVAL_S = 2.2;
const P3_SHOCK_TELEGRAPH_S = 0.45;
const SHOCKWAVE_SPEED_T_S = 10.5;

const DEFEAT_SLOWMO_S = 0.55;

// Colors (Strict Tactile Paper-Ink Neobrutalism)
const INK_DARK = '#1E1D1A';
const VERMILION = '#F04E36';
const ROYAL_AMBER = '#F2A33A';
const GOLD_BRIGHT = '#FFD60A';
const EMERALD = '#10B981';

const LEFT_FLOOR = Object.freeze({
  id: 'maharaj-left-floor',
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(LEFT_END_T),
  h: FLOOR_H,
  type: 'solid',
});

const RIGHT_FLOOR = Object.freeze({
  id: 'maharaj-right-floor',
  x: tx(RIGHT_START_T),
  y: tyFromFloor(0, 0),
  w: tw(30.0 - RIGHT_START_T),
  h: FLOOR_H,
  type: 'solid',
});

function buildIntroCarpetPlatform() {
  return {
    id: 'maharaj-intro-carpet',
    x: tx(LEFT_END_T),
    y: FLOOR_Y,
    w: tw(RIGHT_START_T - LEFT_END_T),
    h: th(0.45),
    type: 'solid',
    oneWay: true,
    broken: false,
    customRender: true,
  };
}

function buildFloatingPlatform(id, spec) {
  return {
    id,
    ...rectTiles({
      x: spec.x,
      y: spec.topT - spec.h,
      w: spec.w,
      h: spec.h,
    }),
    targetY: tyFromFloor(spec.topT - spec.h, spec.h),
    riseProgress: 0,
    active: false,
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: true,
    customRender: true,
  };
}

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: BOSS_INTRO_X_T, y: 0, w: BOSS_W_T, h: BOSS_H_T }),
  fake: false,
  hidden: true,
  disabled: true,
});

// Deterministic tear particles on Phase 3 wall/carpet bursts
const PAPER_BURST_DELTAS = Object.freeze([
  { vx: 70, vy: -95, size: 7 },
  { vx: 110, vy: -45, size: 6 },
  { vx: 55, vy: 20, size: 6 },
  { vx: 90, vy: -130, size: 5 },
]);

function makeState() {
  return {
    phase: 0, // 0=Intro, 1=Phase1, 2=Phase2, 3=Phase3
    subState: 'INTRO_WAIT',
    subTimer: 0,
    phaseTime: 0,
    introWaitTimer: 0,
    intervalRemaining: INTERVAL_LIMIT_S,
    intervalExpired: false,

    hp: 3,
    maxHp: 3,
    bossX: BOSS_INTRO_X_T,
    bossOriginX: BOSS_INTRO_X_T,
    bossH: BOSS_H_T,
    bossFacing: -1, // -1 looking left

    carpetActive: true,
    traitBadgeFrames: 150,
    traitSummary: 'AAM_AADMI · STEADY · MED',
    carpetBurnTimer: 0,
    carpetPlatform: buildIntroCarpetPlatform(),

    pLeft: buildFloatingPlatform('maharaj-p-left', P_LEFT_SPEC),
    pRight: buildFloatingPlatform('maharaj-p-right', P_RIGHT_SPEC),
    pMid: buildFloatingPlatform('maharaj-p-mid', P_MID_SPEC),

    spears: [], // { x, yUp, fired, active }
    spear1Fired: false,
    spear2Fired: false,
    chargeRoared: false,
    spearGaspPlayed: false,

    fakeCloneActive: false,
    lightningState: 'IDLE', // 'IDLE' | 'WARN' | 'STRIKE'
    lightningBoltBoomed: false,

    shockwaveCooldown: 0.45,
    shockTelegraphActive: false,
    shockwaves: [], // { x, echoed, fizzleFrames }
    phase3Wrapped: false,
    earlyWrapAttemptsBlocked: 0,
    wrapCooldownFrames: 0,
    tearFlashFrames: 0,

    defeated: false,
    defeatTimer: 0,
    winTriggered: false,
    hurtFlashFrames: 0,
    animFrames: 0,
    particles: [],
    disposed: false,
  };
}

let state = makeState();

function syncWorldPlatforms(ctx) {
  if (!ctx?.world?.platforms) return;
  ctx.world.platforms[0] = { ...LEFT_FLOOR };
  ctx.world.platforms[1] = { ...RIGHT_FLOOR };
  ctx.world.platforms[2] = state.carpetPlatform;
  ctx.world.platforms[3] = state.pLeft;
  ctx.world.platforms[4] = state.pRight;
  ctx.world.platforms[5] = state.pMid;
}

function resetState(ctx) {
  state = makeState();
  state.disposed = false;
  const snap = ctx?.profiler?.getProfileSnapshot?.();
  const traits = snap?.traits || ctx?.profiler?.getTraits?.() || {};
  const arch = snap?.archetype?.name || ctx?.profiler?.getArchetype?.()?.name || 'AAM_AADMI';
  const pace = String(traits.pace || 'STEADY').toUpperCase();
  const hold = String(traits.jumpHold || 'MED').toUpperCase();
  state.traitBadgeFrames = 150;
  state.traitSummary = `${arch} · ${pace} · ${hold}`;
  syncWorldPlatforms(ctx);
  if (ctx?.world?.exit) {
    ctx.world.exit.hidden = true;
    ctx.world.exit.disabled = true;
  }
  ctx?.narrator?.say('Darwaza shant khada hai... seedha chal ke dekh.');
}

function stopBossVoices(ctx) {
  ctx?.audio?.stopMeme?.('abhi_maza');
  ctx?.audio?.stopMeme?.('bhag_arjun');
  ctx?.audio?.stopMeme?.('evil_laugh');
  ctx?.audio?.stopMeme?.('mistri_man_jao');
}

function spawnParticles(xPx, yPx, color = ROYAL_AMBER) {
  for (const d of PAPER_BURST_DELTAS) {
    state.particles.push({
      x: xPx,
      y: yPx,
      vx: d.vx,
      vy: d.vy,
      size: d.size,
      life: 0.42,
      maxLife: 0.42,
      color,
    });
  }
}

function advancePlatformsAndParticles(dt) {
  const plats = [state.pLeft, state.pRight, state.pMid];
  for (const p of plats) {
    if (!p.active) continue;
    if (p.riseProgress < 1) {
      p.riseProgress = Math.min(1, p.riseProgress + dt / 0.4);
      const startY = FLOOR_Y + 6;
      const eased = 1 - (1 - p.riseProgress) * (1 - p.riseProgress);
      const jitterX = p.riseProgress < 1 ? Math.sin(state.animFrames * 1.4) * 2.5 : 0;
      p.x = tx(p === state.pLeft ? P_LEFT_SPEC.x : p === state.pRight ? P_RIGHT_SPEC.x : P_MID_SPEC.x) + jitterX;
      p.y = startY + (p.targetY - startY) * eased;
      p.broken = p.riseProgress < 0.45;
    } else {
      p.x = tx(p === state.pLeft ? P_LEFT_SPEC.x : p === state.pRight ? P_RIGHT_SPEC.x : P_MID_SPEC.x);
      p.y = p.targetY;
      p.broken = false;
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pf = state.particles[i];
    pf.life -= dt;
    if (pf.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    pf.x += pf.vx * dt;
    pf.y += pf.vy * dt;
    pf.vy += 260 * dt;
  }
}

function triggerAwakening(ctx) {
  state.phase = 1;
  state.subState = 'P1_TRANS';
  state.subTimer = 0;
  state.bossX = BOSS_P1_HOME_X_T;
  state.bossH = BOSS_H_T;
  state.carpetActive = false;
  state.carpetBurnTimer = 0.5;
  state.carpetPlatform.broken = true;

  state.pLeft.active = true;
  state.pLeft.riseProgress = 0;
  state.pRight.active = true;
  state.pRight.riseProgress = 0;

  spawnParticles(tx(12.5), FLOOR_Y - 4, VERMILION);
  ctx.renderer.triggerShake(8, 0.25);
  ctx.audio.play('tehelka', { channel: AUDIO_CHANNELS.SFX });
  ctx.audio.play('abhi_maza', { channel: AUDIO_CHANNELS.MEME });
  ctx.narrator.roast('PICTURE ABHI BAAKI HAI, MERE DOST!', { duration: 2.2, syncHud: true });
}

function startPhase1Cycle(subState) {
  state.subState = subState;
  state.subTimer = 0;
  if (subState === 'P1_SPEARS') {
    state.bossX = BOSS_P1_HOME_X_T;
    state.bossH = BOSS_H_T;
    state.spear1Fired = false;
    state.spear2Fired = false;
    state.spearGaspPlayed = false;
  } else if (subState === 'P1_CHARGE') {
    state.bossH = 1.65; // Lowered crown posture cleanly clears underneath P_RIGHT (bottom 1.8t)
    state.chargeRoared = false;
  } else if (subState === 'P1_STUNNED') {
    state.bossX = BOSS_P1_STUN_X_T;
    state.bossH = BOSS_H_T;
  } else if (subState === 'P1_RETURN') {
    state.bossOriginX = state.bossX;
    state.bossH = BOSS_H_T;
  }
}

function checkPitDeath(ctx) {
  if (state.carpetActive) return false;
  const hero = ctx.hero;
  const centerT = pxToTileX(hero.x + hero.w * 0.5);
  if (centerT >= LEFT_END_T && centerT <= RIGHT_START_T && hero.y + hero.h > FLOOR_Y + 14) {
    stopBossVoices(ctx);
    ctx.triggerDeath('Red carpet kat gaya, hero!', 'faaah', { reason: 'pit' });
    return true;
  }
  return false;
}

function getBossHitboxPx(customX = state.bossX, customH = state.bossH) {
  return {
    x: tx(customX),
    y: FLOOR_Y - th(customH),
    w: tw(BOSS_W_T),
    h: th(customH),
  };
}

function triggerBossKick(ctx, roarText, soundKey) {
  stopBossVoices(ctx);
  ctx.hero.vx = -360;
  ctx.hero.vy = -220;
  ctx.hero.grounded = false;
  ctx.renderer.triggerShake(8, 0.2);
  ctx.triggerDeath(roarText, soundKey, { reason: 'boss_kick' });
}

function enterPhase2(ctx) {
  state.hp = 2;
  state.phase = 2;
  state.subState = 'P2_TRANS';
  state.subTimer = 0;
  state.spears.length = 0;
  state.hurtFlashFrames = 22;
  state.bossOriginX = state.bossX;
  state.bossH = BOSS_H_T;

  state.pMid.active = true;
  state.pMid.riseProgress = 0;

  // Bounce hero cleanly right onto P_RIGHT / safe gap (away from Pillar 2 15..17.5t and pit)
  ctx.hero.vy = -580;
  ctx.hero.vx = Math.max(ctx.hero.vx, 285);
  ctx.hero.grounded = false;

  stopBossVoices(ctx);
  ctx.renderer.triggerShake(10, 0.25);
  ctx.audio.play('bonk', { channel: AUDIO_CHANNELS.SFX });
  ctx.audio.play('tehelka', { channel: AUDIO_CHANNELS.MEME });
  ctx.narrator.roast('SAR PE KYUN CHADHA?!', { duration: 1.9, syncHud: true });
}

function enterPhase3(ctx) {
  state.hp = 1;
  state.phase = 3;
  state.subState = 'P3_TRANS';
  state.subTimer = 0;
  state.fakeCloneActive = false;
  state.lightningState = 'IDLE';
  state.hurtFlashFrames = 24;
  state.bossOriginX = state.bossX;
  state.bossH = BOSS_H_T;
  state.shockwaveCooldown = 0.4;
  state.shockwaves.length = 0;

  // Bounce hero cleanly upward/right onto P_LEFT / P_MID safety
  ctx.hero.vy = -540;
  ctx.hero.vx = Math.max(120, ctx.hero.vx);
  ctx.hero.grounded = false;

  stopBossVoices(ctx);
  ctx.renderer.triggerShake(11, 0.28);
  ctx.audio.play('bone_crack', { channel: AUDIO_CHANNELS.SFX });
  ctx.audio.play('rajpal_shock', { channel: AUDIO_CHANNELS.MEME });
  ctx.narrator.roast('DO BAAR?! AB MAIN CHEAT KARUNGA!', { duration: 2.1, syncHud: true });
}

function updatePhase1(ctx, dt) {
  const hero = ctx.hero;
  const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
  const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

  state.subTimer += dt;

  // Move and evaluate Chappal Spears
  for (let i = state.spears.length - 1; i >= 0; i--) {
    const sp = state.spears[i];
    sp.x -= sp.speed * dt;
    const spBox = {
      x: tx(sp.x) + 4,
      y: FLOOR_Y - th(sp.yUp + 0.22) + 3,
      w: tw(1.05) - 8,
      h: th(0.44) - 6,
    };
    if (rectsOverlap(hero, spBox)) {
      stopBossVoices(ctx);
      ctx.triggerDeath('Shahi Chappal Astra seedha muh pe!', 'chappal_slap', {
        reason: 'chappal_spear',
      });
      return;
    }
    if (sp.x < -1.5) {
      state.spears.splice(i, 1);
    }
  }

  if (state.subState === 'P1_TRANS') {
    if (state.subTimer >= P1_TRANS_S) {
      startPhase1Cycle('P1_SPEARS');
    }
    return;
  }

  if (state.subState === 'P1_SPEARS') {
    if (!state.spearGaspPlayed && state.subTimer >= 0.08) {
      state.spearGaspPlayed = true;
      ctx.audio.play('saw_gasp', { channel: AUDIO_CHANNELS.SFX });
    }
    if (!state.spear1Fired && state.subTimer >= P1_SPEAR_1_TIME_S) {
      state.spear1Fired = true;
      state.spears.push({ x: state.bossX - 0.7, yUp: 0.85, speed: 11.5 });
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
    }
    if (!state.spear2Fired && state.subTimer >= P1_SPEAR_2_TIME_S) {
      state.spear2Fired = true;
      state.spears.push({ x: state.bossX - 0.7, yUp: 2.65, speed: 12.0 });
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
    }
    if (state.subTimer >= P1_SPEAR_STATE_S) {
      startPhase1Cycle('P1_CHARGE');
    }
  } else if (state.subState === 'P1_CHARGE') {
    if (!state.chargeRoared) {
      state.chargeRoared = true;
      ctx.audio.play('bhag_arjun', { channel: AUDIO_CHANNELS.MEME });
      ctx.narrator.roast('HAT SAAMNE SE!', { duration: 1.5, syncHud: true });
    }
    if (state.subTimer >= P1_CHARGE_TELEGRAPH_S) {
      state.bossX = Math.max(BOSS_P1_STUN_X_T, state.bossX - P1_CHARGE_SPEED_T_S * dt);
    }
    if (state.subTimer >= P1_CHARGE_STATE_S || state.bossX <= BOSS_P1_STUN_X_T) {
      startPhase1Cycle('P1_STUNNED');
      ctx.narrator.say('Huff... puff... paani laao!');
    }
  } else if (state.subState === 'P1_STUNNED') {
    const stompXOk =
      pxToTileX(hero.x + hero.w) >= state.bossX - 0.15 &&
      pxToTileX(hero.x) <= state.bossX + BOSS_W_T + 0.15;
    if (stompXOk && hero.vy >= -120 && heroBottomUpT >= 1.7 && heroBottomUpT <= 3.15) {
      enterPhase2(ctx);
      return;
    }
    if (state.subTimer >= P1_STUN_STATE_S) {
      startPhase1Cycle('P1_RETURN');
    }
  } else if (state.subState === 'P1_RETURN') {
    const u = Math.min(1, state.subTimer / P1_RETURN_STATE_S);
    state.bossX = state.bossOriginX + (BOSS_P1_HOME_X_T - state.bossOriginX) * u;
    if (u >= 1) {
      startPhase1Cycle('P1_SPEARS');
    }
  }

  // Non-stomp body collision during Phase 1
  const bossBox = getBossHitboxPx();
  const isReturning = state.subState === 'P1_RETURN';
  const vulnerableLowCutoff = state.subState === 'P1_STUNNED' ? 1.65 : state.bossH;
  if (!isReturning && rectsOverlap(hero, bossBox) && (heroBottomUpT < vulnerableLowCutoff || state.subState !== 'P1_STUNNED')) {
    triggerBossKick(ctx, 'Maharaj se direct haath milayega?', 'chappal_slap');
  }
}

function updatePhase2(ctx, dt) {
  const hero = ctx.hero;
  const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);
  state.subTimer += dt;

  if (state.subState === 'P2_TRANS') {
    const u = Math.min(1, state.subTimer / P2_TRANS_S);
    state.bossX = state.bossOriginX + (BOSS_P2_HOME_X_T - state.bossOriginX) * u;
    if (state.subTimer >= 0.12 && state.lightningState === 'IDLE' && !state.lightningBoltBoomed) {
      state.lightningBoltBoomed = true;
      ctx.audio.play('evil_laugh', { channel: AUDIO_CHANNELS.MEME });
      ctx.narrator.roast('AB DEKH TERA REAL KALESH!', { duration: 1.8, syncHud: true });
    }
    if (u >= 1) {
      state.bossX = BOSS_P2_HOME_X_T;
      state.subState = 'P2_MIRAGE';
      state.subTimer = 0;
      state.bossH = 2.15; // Clear below P_LEFT (2.4t) during mirage & lightning
      state.fakeCloneActive = true;
      state.lightningState = 'IDLE';
      state.lightningBoltBoomed = false;
    }
    return;
  }

  // Check Fake Cursed Clone hazard whenever visible
  if (state.fakeCloneActive) {
    const fakeBox = getBossHitboxPx(FAKE_CLONE_X_T, BOSS_H_T);
    if (rectsOverlap(hero, fakeBox)) {
      stopBossVoices(ctx);
      ctx.triggerDeath('Nakli darwaze pe fida ho gaya! 🤡', 'captcha_fail', {
        reason: 'mirage_trap',
      });
      return;
    }
  }

  if (state.subState === 'P2_MIRAGE') {
    if (state.subTimer >= P2_MIRAGE_STATE_S) {
      state.subState = 'P2_LIGHTNING';
      state.subTimer = 0;
      state.lightningState = 'WARN';
      state.lightningBoltBoomed = false;
    }
  } else if (state.subState === 'P2_LIGHTNING') {
    if (state.subTimer >= P2_LIGHTNING_WARN_S && state.subTimer < P2_LIGHTNING_STRIKE_END_S) {
      state.lightningState = 'STRIKE';
      if (!state.lightningBoltBoomed) {
        state.lightningBoltBoomed = true;
        ctx.audio.play('vine_boom', { channel: AUDIO_CHANNELS.SFX });
        ctx.renderer.triggerShake(7, 0.22);
      }
      for (const slot of LIGHTNING_SLOTS) {
        const boltBox = {
          x: tx(slot.x) + tw(slot.w) * 0.15,
          y: 0,
          w: tw(slot.w) * 0.7,
          h: FLOOR_Y,
        };
        if (rectsOverlap(hero, boltBox)) {
          stopBossVoices(ctx);
          ctx.triggerDeath('Aakash se seedha chalan gira!', 'rajpal_shock', {
            reason: 'lightning_strike',
          });
          return;
        }
      }
    } else if (state.subTimer >= P2_LIGHTNING_STRIKE_END_S) {
      state.lightningState = 'IDLE';
    }

    if (state.subTimer >= P2_LIGHTNING_STATE_S) {
      state.subState = 'P2_CAPE_STUCK';
      state.subTimer = 0;
      state.fakeCloneActive = false;
      state.bossH = 2.6; // Snagged cape stretches glowing crown slightly above P_LEFT for clear drop/floor stomp
      spawnParticles(tx(FAKE_CLONE_X_T + BOSS_W_T * 0.5), FLOOR_Y - th(1.2), VERMILION);
      ctx.audio.play('mistri_man_jao', { channel: AUDIO_CHANNELS.MEME });
      ctx.narrator.roast('Mera cape phans gaya! RUK!', { duration: 2.0, syncHud: true });
    }
  } else if (state.subState === 'P2_CAPE_STUCK') {
    const stompXOk =
      pxToTileX(hero.x + hero.w) >= state.bossX - 0.15 &&
      pxToTileX(hero.x) <= state.bossX + BOSS_W_T + 0.15;
    if (stompXOk && hero.vy >= -120 && heroBottomUpT >= 2.0 && heroBottomUpT <= 3.35) {
      enterPhase3(ctx);
      return;
    }
    if (state.subTimer >= P2_CAPE_STUCK_S) {
      state.subState = 'P2_MIRAGE';
      state.subTimer = 0;
      state.bossH = 2.15;
      state.fakeCloneActive = true;
    }
  }

  // Real Boss body collision on ground (below P_LEFT)
  const bossBox = getBossHitboxPx();
  const safeCutoffT = state.subState === 'P2_CAPE_STUCK' ? 1.55 : state.bossH;
  if (rectsOverlap(hero, bossBox) && heroBottomUpT < safeCutoffT) {
    triggerBossKick(ctx, 'Maharaj se direct haath milayega?', 'chappal_slap');
  }
}

function updatePhase3(ctx, dt) {
  const hero = ctx.hero;
  const heroLeftT = pxToTileX(hero.x);
  const heroRightT = pxToTileX(hero.x + hero.w);
  const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
  const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

  if (state.defeated) {
    state.defeatTimer += dt;
    hero.vx = 0;
    hero.vy = 0;
    if (!state.winTriggered && state.defeatTimer >= DEFEAT_SLOWMO_S) {
      state.winTriggered = true;
      ctx.triggerWin();
    }
    return;
  }

  state.subTimer += dt;

  // Transition vault to x = 25.0 with Front+Top Golden Shield
  if (state.subState === 'P3_TRANS') {
    const u = Math.min(1, state.subTimer / P3_TRANS_S);
    state.bossX = state.bossOriginX + (BOSS_P3_HOME_X_T - state.bossOriginX) * u;
    if (u >= 1) {
      state.bossX = BOSS_P3_HOME_X_T;
      state.subState = 'P3_ACTIVE';
      state.subTimer = 0;
      state.shockwaveCooldown = 0.45;
      ctx.narrator.say('Aage shield, upar shield! Peechhe toh deewar hai!');
    }
    return;
  }

  // 1. Secret Unmarked Left-Edge Tear Wrap (ONLY active in Phase 3!)
  if (state.wrapCooldownFrames <= 0 && heroLeftT <= 0.25 && (ctx.input.left || hero.vx < -10)) {
    const destX = Math.min(tx(29.0), (ctx.world?.width ?? LOGICAL_WIDTH) - hero.w - 2);
    spawnParticles(tx(0.3), hero.y + hero.h * 0.5, ROYAL_AMBER);
    hero.x = destX;
    hero.vx = Math.min(hero.vx, -220);
    state.phase3Wrapped = true;
    state.wrapCooldownFrames = 20;
    state.tearFlashFrames = 22;
    spawnParticles(hero.x + hero.w * 0.5, hero.y + hero.h * 0.5, ROYAL_AMBER);
    ctx.audio.play('record_scratch', { channel: AUDIO_CHANNELS.SFX });
    ctx.narrator.roast('WAIT—LEFT WALL KAB TOOTA?!', { duration: 1.9, syncHud: true });
  }

  const nextLeftT = pxToTileX(hero.x);
  const nextRightT = pxToTileX(hero.x + hero.w);
  const nextCenterT = pxToTileX(hero.x + hero.w * 0.5);
  const bossCenterT = state.bossX + BOSS_W_T * 0.5;

  // 2. Rhythmic Floor Shockwaves + Diegetic Wrap Discovery Clue
  state.shockwaveCooldown -= dt;
  state.shockTelegraphActive = state.shockwaveCooldown > 0 && state.shockwaveCooldown <= P3_SHOCK_TELEGRAPH_S;
  if (state.shockwaveCooldown <= 0) {
    state.shockwaveCooldown = P3_SHOCK_INTERVAL_S;
    state.shockwaves.push({ x: state.bossX - 0.65, isEcho: false, fizzleFrames: 0 });
    ctx.audio.play('evil_laugh', { channel: AUDIO_CHANNELS.MEME });
    ctx.audio.play('bonk', { channel: AUDIO_CHANNELS.SFX });
    ctx.renderer.triggerShake(5, 0.14);
  }

  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    const w = state.shockwaves[i];
    w.x -= SHOCKWAVE_SPEED_T_S * dt;

    if (!w.isEcho) {
      const waveBox = {
        x: tx(w.x) + 4,
        y: FLOOR_Y - th(1.0) + 5,
        w: tw(0.9) - 8,
        h: th(1.0) - 5,
      };
      if (rectsOverlap(hero, waveBox)) {
        stopBossVoices(ctx);
        ctx.triggerDeath('Shockwave pe nachne lag gaya!', 'bonk', { reason: 'shockwave' });
        return;
      }

      // Pass cleanly through the torn left paper wall -> re-emerge behind Boss at x = 30.0 -> 27.2!
      if (w.x <= 0.1) {
        w.isEcho = true;
        w.x = 29.95;
        state.tearFlashFrames = 14;
        spawnParticles(tx(0.2), FLOOR_Y - 14, EMERALD);
        spawnParticles(tx(29.7), FLOOR_Y - 14, EMERALD);
        ctx.audio.play('seen_zone', { channel: AUDIO_CHANNELS.SFX });
      }
    } else {
      // Pure visual echo fizzling visibly behind Maharaj's bare back (fairness: never cheap-shots right wrap!)
      if (w.x <= 27.2) {
        state.shockwaves.splice(i, 1);
      }
    }
  }

  // 3. Killing Blow from Behind after Torn-Left Flank!
  if (
    state.phase3Wrapped &&
    nextCenterT > bossCenterT &&
    nextLeftT <= state.bossX + BOSS_W_T + 0.25 &&
    heroBottomUpT <= BOSS_H_T + 0.35
  ) {
    state.defeated = true;
    state.hp = 0;
    state.defeatTimer = 0;
    state.shockwaves.length = 0;
    spawnParticles(tx(bossCenterT), FLOOR_Y - th(2.3), GOLD_BRIGHT);
    stopBossVoices(ctx);
    ctx.audio.play('record_scratch', { channel: AUDIO_CHANNELS.SFX });
    ctx.renderer.triggerShake(11, 0.28);
    ctx.narrator.roast('PEECHHE SE DHOKHA?! INTERMISSION!', { duration: 2.2, syncHud: true });
    return;
  }

  // 4. Phase 3 Top & Front Shield Punishments (cannot cheese-jump over Maharaj from front!)
  if (nextCenterT <= state.bossX + BOSS_W_T + 0.1) {
    const shieldSpanX = nextRightT >= state.bossX - 0.5 && nextLeftT <= state.bossX + BOSS_W_T + 0.1;
    const withinShieldHeight = !state.phase3Wrapped ? heroBottomUpT > 1.55 : heroBottomUpT > 1.55 && heroBottomUpT <= 3.35;
    if (shieldSpanX && !hero.grounded && withinShieldHeight) {
      stopBossVoices(ctx);
      ctx.hero.vx = -300;
      ctx.hero.vy = -260;
      ctx.triggerDeath('Upar bhi shield hai! Dimag laga, jump nahi!', 'wrong', {
        reason: 'shield_zap',
      });
      return;
    }

    const frontKickBox = {
      x: tx(state.bossX - 0.55),
      y: FLOOR_Y - th(2.2),
      w: tw(BOSS_W_T * 0.65 + 0.55),
      h: th(2.2),
    };
    if (nextCenterT < bossCenterT && rectsOverlap(hero, frontKickBox) && heroBottomUpT <= 1.55) {
      triggerBossKick(ctx, 'Saamne shield hai, bhai—deewar mein sar mat maar.', 'gta_wasted');
    }
  }
}

// ─── Canvas Drawing Primitives (Strict Paper-Ink, Pure Deterministic) ─────
function drawArenaAndPit(g) {
  g.save();

  // Pit inner dashed chasm borders + deadly ink spikes at bottom of center pit (11.0 .. 14.0)
  const pitLeftPx = tx(LEFT_END_T);
  const pitRightPx = tx(RIGHT_START_T);
  g.strokeStyle = 'rgba(30, 29, 26, 0.35)';
  g.lineWidth = 2;
  g.setLineDash([5, 4]);
  g.beginPath();
  g.moveTo(pitLeftPx, FLOOR_Y + 6);
  g.lineTo(pitLeftPx, LOGICAL_HEIGHT);
  g.moveTo(pitRightPx, FLOOR_Y + 6);
  g.lineTo(pitRightPx, LOGICAL_HEIGHT);
  g.stroke();
  g.setLineDash([]);

  // Dark pit spikes drawn inside the bottom trough
  const spikeCount = 6;
  const spikeW = (pitRightPx - pitLeftPx) / spikeCount;
  g.fillStyle = VERMILION;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2;
  for (let i = 0; i < spikeCount; i++) {
    const sx = pitLeftPx + i * spikeW;
    const baseY = LOGICAL_HEIGHT - 12;
    g.beginPath();
    g.moveTo(sx + 1, baseY);
    g.lineTo(sx + spikeW * 0.5, baseY - 22);
    g.lineTo(sx + spikeW - 1, baseY);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Intro Red Carpet Bridge across 11.0..14.0 (burns away in Phase 1!)
  if (state.carpetActive || state.carpetBurnTimer > 0) {
    const alpha = state.carpetActive ? 1 : Math.max(0, state.carpetBurnTimer / 0.5);
    const shrink = state.carpetActive ? 0 : (1 - alpha) * 16;
    g.globalAlpha = alpha;
    const cx = pitLeftPx + shrink;
    const cw = Math.max(4, pitRightPx - pitLeftPx - shrink * 2);
    g.fillStyle = INK_DARK;
    g.fillRect(cx + 3, FLOOR_Y + 3, cw, 14);
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(cx, FLOOR_Y, cw, 14);
    g.strokeRect(cx, FLOOR_Y, cw, 14);
    g.fillStyle = GOLD_BRIGHT;
    g.fillRect(cx + 4, FLOOR_Y + 4, Math.max(0, cw - 8), 3);
    g.globalAlpha = 1;
  }

  // Subtle Torn Left Paper Wall Edge ONLY in Phase 3 (ZERO text, ZERO labels, ZERO arrows!)
  if (state.phase === 3) {
    const tearHeight = th(3.1);
    const tearTopY = FLOOR_Y - tearHeight;
    const flutter = Math.sin(state.animFrames * 0.16) * 2.2;

    if (state.tearFlashFrames > 0) {
      g.fillStyle = 'rgba(242, 163, 58, 0.35)';
      g.fillRect(0, tearTopY, 16, tearHeight);
    }

    // Jagged torn paper teeth opening at x=0 revealing subtle cream shadow gap behind page
    g.fillStyle = '#D6D0C2';
    g.beginPath();
    g.moveTo(0, tearTopY);
    for (let i = 0; i <= 10; i++) {
      const py = tearTopY + (i / 10) * tearHeight;
      const tooth = i % 2 === 0 ? 9 + flutter : 3;
      g.lineTo(tooth, py);
    }
    g.lineTo(0, FLOOR_Y);
    g.closePath();
    g.fill();

    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(0, tearTopY);
    for (let i = 0; i <= 10; i++) {
      const py = tearTopY + (i / 10) * tearHeight;
      const tooth = i % 2 === 0 ? 9 + flutter : 3;
      g.lineTo(tooth, py);
    }
    g.stroke();
  }

  g.restore();
}

function drawFloatingScrollPlatforms(g) {
  const plats = [
    { plat: state.pLeft, accent: ROYAL_AMBER },
    { plat: state.pRight, accent: ROYAL_AMBER },
    { plat: state.pMid, accent: GOLD_BRIGHT },
  ];
  g.save();
  for (const { plat, accent } of plats) {
    if (!plat.active && plat.riseProgress <= 0) continue;
    g.fillStyle = INK_DARK;
    g.fillRect(plat.x + 4, plat.y + 4, plat.w, plat.h);

    g.fillStyle = '#EFECE4';
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.fillRect(plat.x, plat.y, plat.w, plat.h);
    g.strokeRect(plat.x, plat.y, plat.w, plat.h);

    // Ornate fantasy scroll side caps & top trim
    g.fillStyle = accent;
    g.fillRect(plat.x + 3, plat.y + 3, plat.w - 6, 5);
    g.fillStyle = INK_DARK;
    g.fillRect(plat.x - 4, plat.y - 2, 8, plat.h + 4);
    g.fillRect(plat.x + plat.w - 4, plat.y - 2, 8, plat.h + 4);
  }
  g.restore();
}

function drawLightningColumns(g) {
  if (state.phase !== 2 || state.lightningState === 'IDLE') return;
  g.save();
  for (const slot of LIGHTNING_SLOTS) {
    const xPx = tx(slot.x);
    const wPx = tw(slot.w);
    if (state.lightningState === 'WARN') {
      const pulse = 0.16 + 0.12 * Math.sin(state.animFrames * 0.45);
      g.fillStyle = `rgba(242, 163, 58, ${pulse.toFixed(2)})`;
      g.fillRect(xPx, 64, wPx, FLOOR_Y - 64);

      g.strokeStyle = INK_DARK;
      g.lineWidth = 2;
      g.setLineDash([6, 6]);
      g.strokeRect(xPx + 2, 64, wPx - 4, FLOOR_Y - 64);
      g.setLineDash([]);

      g.fillStyle = VERMILION;
      g.font = '800 18px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('⚡', xPx + wPx * 0.5, FLOOR_Y - 14);
    } else if (state.lightningState === 'STRIKE') {
      g.fillStyle = 'rgba(240, 78, 54, 0.28)';
      g.fillRect(xPx, 0, wPx, FLOOR_Y);

      // Jagged comic ink lightning zigzag down center
      const cx = xPx + wPx * 0.5;
      g.fillStyle = GOLD_BRIGHT;
      g.strokeStyle = INK_DARK;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx - 10, 0);
      g.lineTo(cx + 14, 110);
      g.lineTo(cx - 8, 210);
      g.lineTo(cx + 16, 330);
      g.lineTo(cx - 6, FLOOR_Y);
      g.lineTo(cx + 8, FLOOR_Y);
      g.lineTo(cx + 26, 330);
      g.lineTo(cx + 4, 210);
      g.lineTo(cx + 24, 110);
      g.lineTo(cx + 4, 0);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
  g.restore();
}

function drawChappalSpears(g) {
  if (!state.spears.length) return;
  g.save();
  for (const sp of state.spears) {
    const sx = tx(sp.x);
    const sy = FLOOR_Y - th(sp.yUp);
    const sw = tw(1.05);

    g.fillStyle = INK_DARK;
    g.fillRect(sx + 2, sy - 6, sw, 12);
    g.fillStyle = ROYAL_AMBER;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.fillRect(sx, sy - 7, sw, 12);
    g.strokeRect(sx, sy - 7, sw, 12);

    // Chappal spearhead pointing LEFT
    g.fillStyle = VERMILION;
    g.beginPath();
    g.moveTo(sx - 12, sy - 1);
    g.lineTo(sx + 6, sy - 11);
    g.lineTo(sx + 6, sy + 9);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

function drawShockwaves(g) {
  if (!state.shockwaves.length) return;
  g.save();
  for (const w of state.shockwaves) {
    const wx = tx(w.x);
    const ww = tw(0.9);
    const wh = th(1.0);
    const wy = FLOOR_Y - wh;

    if (w.isEcho) {
      const fade = Math.max(0.25, Math.min(0.85, (w.x - 27.1) / 2.8));
      g.globalAlpha = fade;
    }

    g.fillStyle = w.isEcho ? EMERALD : VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(wx, FLOOR_Y);
    g.lineTo(wx + ww * 0.35, wy);
    g.lineTo(wx + ww, FLOOR_Y);
    g.closePath();
    g.fill();
    g.stroke();

    // Inner core arc
    g.fillStyle = GOLD_BRIGHT;
    g.beginPath();
    g.moveTo(wx + 6, FLOOR_Y);
    g.lineTo(wx + ww * 0.35, wy + 12);
    g.lineTo(wx + ww - 8, FLOOR_Y);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
  g.restore();
}

function drawCrown(g, cx, topY, crackedCount = 0) {
  g.save();
  g.fillStyle = GOLD_BRIGHT;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx - 18, topY + 2);
  g.lineTo(cx - 21, topY - 14);
  g.lineTo(cx - 9, topY - 6);
  g.lineTo(cx, topY - 18);
  g.lineTo(cx + 9, topY - 6);
  g.lineTo(cx + 21, topY - 14);
  g.lineTo(cx + 18, topY + 2);
  g.closePath();
  g.fill();
  g.stroke();

  if (crackedCount > 0) {
    g.strokeStyle = VERMILION;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - 6, topY - 10);
    g.lineTo(cx - 1, topY - 2);
    g.lineTo(cx + 5, topY - 8);
    g.stroke();
  }
  g.restore();
}

function drawDoorCharacter(g, { xT, hT, isFake = false }) {
  const doorPxX = tx(xT);
  const doorPxW = tw(BOSS_W_T);
  const doorPxH = th(hT);
  const jitterX = isFake && state.animFrames % 8 < 2 ? 2.5 : 0;
  const pxX = doorPxX + jitterX;
  const pxY = FLOOR_Y - doorPxH;
  const cx = pxX + doorPxW * 0.5;

  g.save();

  // Fluttering Red Royal Cape behind Boss during Phases 1..3
  if (state.phase >= 1 && !isFake) {
    const capeWave = Math.sin(state.animFrames * 0.22) * 5;
    const snagSpread = state.subState === 'P2_CAPE_STUCK' ? 18 : 10;
    g.fillStyle = VERMILION;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(pxX + 8, pxY + 18);
    g.lineTo(pxX + doorPxW + snagSpread, FLOOR_Y - 2 + (state.subState === 'P2_CAPE_STUCK' ? 0 : capeWave * 0.4));
    g.lineTo(pxX + doorPxW - 4, pxY + 18);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Offset Shadow
  g.fillStyle = INK_DARK;
  g.fillRect(pxX + 4, pxY + 4, doorPxW, doorPxH);

  // Door Slab
  g.fillStyle = isFake ? '#FFE4E1' : state.hurtFlashFrames > 0 ? GOLD_BRIGHT : EMERALD;
  g.strokeStyle = isFake ? VERMILION : INK_DARK;
  g.lineWidth = 3;
  g.fillRect(pxX, pxY, doorPxW, doorPxH);
  g.strokeRect(pxX, pxY, doorPxW, doorPxH);

  if (isFake) {
    // Glitch crosshatch & FAKE flicker badge
    g.strokeStyle = 'rgba(240, 78, 54, 0.45)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(pxX + 4, pxY + 4);
    g.lineTo(pxX + doorPxW - 4, pxY + doorPxH - 4);
    g.moveTo(pxX + doorPxW - 4, pxY + 4);
    g.lineTo(pxX + 4, pxY + doorPxH - 4);
    g.stroke();
  } else if (state.phase === 0) {
    // Golden sheen border during peaceful intro
    g.strokeStyle = GOLD_BRIGHT;
    g.lineWidth = 2;
    g.strokeRect(pxX + 5, pxY + 5, doorPxW - 10, doorPxH - 10);
  }

  // Cartoon eyes
  const eyeY = pxY + 26;
  const ex1 = pxX + doorPxW * 0.34;
  const ex2 = pxX + doorPxW * 0.68;
  for (const ex of [ex1, ex2]) {
    g.fillStyle = '#FFFFFF';
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(ex, eyeY, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = isFake ? VERMILION : state.defeated ? VERMILION : INK_DARK;
    const lookDx = state.defeated ? 3 : -2.5;
    g.beginPath();
    g.arc(ex + lookDx, eyeY, state.defeated ? 3.5 : 3, 0, Math.PI * 2);
    g.fill();
  }

  if (isFake) {
    g.fillStyle = VERMILION;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('FAKE!', cx, pxY - 6);
  } else if (state.phase >= 1) {
    drawCrown(g, cx, pxY, state.maxHp - state.hp);
  }

  // Vulnerable Stomp Crown Target Indicator
  if (!isFake && (state.subState === 'P1_STUNNED' || state.subState === 'P2_CAPE_STUCK')) {
    const bob = Math.sin(state.animFrames * 0.25) * 4;
    g.fillStyle = ROYAL_AMBER;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.fillRect(cx - 26, pxY - 40 + bob, 52, 18);
    g.strokeRect(cx - 26, pxY - 40 + bob, 52, 18);
    g.fillStyle = INK_DARK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('STOMP!', cx, pxY - 31 + bob);
  }

  // Phase 3 Front + Top Magic Golden Shield (bare back at right!)
  if (!isFake && state.phase === 3 && !state.defeated) {
    const shimmer = 0.65 + 0.25 * Math.sin(state.animFrames * 0.2);

    // Full-height anti-vault golden sky-barrier preventing front jump-over cheese (zero allocations)
    g.fillStyle = `rgba(255, 214, 10, ${(shimmer * 0.08).toFixed(2)})`;
    g.fillRect(pxX - 10, 72, doorPxW + 6, Math.max(0, pxY - 84));
    g.fillStyle = `rgba(255, 214, 10, ${(shimmer * 0.14).toFixed(2)})`;
    g.fillRect(pxX - 10, pxY - 72, doorPxW + 6, 60);
    g.strokeStyle = `rgba(255, 214, 10, ${(shimmer * 0.55).toFixed(2)})`;
    g.lineWidth = 2;
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(pxX - 10, pxY - 12);
    g.lineTo(pxX - 10, 72);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = `rgba(255, 214, 10, ${shimmer.toFixed(2)})`;
    g.lineWidth = 7;
    g.beginPath();
    // Shield covers left front wall + roof top, leaving RIGHT BACK open!
    g.moveTo(pxX - 10, FLOOR_Y);
    g.lineTo(pxX - 10, pxY - 12);
    g.lineTo(pxX + doorPxW - 4, pxY - 12);
    g.stroke();

    g.strokeStyle = INK_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(pxX - 13, FLOOR_Y);
    g.lineTo(pxX - 13, pxY - 15);
    g.lineTo(pxX + doorPxW - 2, pxY - 15);
    g.stroke();

    g.fillStyle = GOLD_BRIGHT;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('SHIELDED', cx - 6, pxY - 24);
  }

  g.restore();
}

function drawBossHud(g) {
  if (state.phase === 0) return;
  g.save();

  const barW = 396;
  const barH = 44;
  const barX = (LOGICAL_WIDTH - barW) * 0.5;
  const barY = 10;

  // Hard Paper-Ink box
  g.fillStyle = INK_DARK;
  g.fillRect(barX + 4, barY + 4, barW, barH);
  g.fillStyle = '#FFFDF8';
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.fillRect(barX, barY, barW, barH);
  g.strokeRect(barX, barY, barW, barH);

  // Boss Title & Hearts
  g.fillStyle = INK_DARK;
  g.font = '800 12px "Space Grotesk", sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  const hearts = [0, 1, 2].map((i) => (i < state.hp ? '❤️' : '🖤')).join(' ');
  g.fillText(`👑 DARWAZA MAHARAJ  ${hearts}`, barX + 12, barY + barH * 0.5 + 1);

  // 45.0s Interval Timer Pill (Pulses Vermilion under 10s)
  const lowTime = state.intervalRemaining <= 10.0;
  const timeStr = `⏱ ${Math.max(0, state.intervalRemaining).toFixed(1)}s`;
  const pillW = 94;
  const pillX = barX + barW - pillW - 8;
  const pillY = barY + 8;
  g.fillStyle = lowTime && state.animFrames % 16 < 8 ? VERMILION : INK_DARK;
  g.fillRect(pillX, pillY, pillW, 28);
  g.fillStyle = lowTime ? '#FFFDF8' : GOLD_BRIGHT;
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(timeStr, pillX + pillW * 0.5, pillY + 14.5);

  // Bollywood Curtains on Timeout OR Victory!
  if (state.intervalExpired) {
    g.fillStyle = 'rgba(240, 78, 54, 0.9)';
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT * 0.52);
    g.fillStyle = INK_DARK;
    g.fillRect(180, 130, 600, 90);
    g.fillStyle = GOLD_BRIGHT;
    g.font = '800 30px "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.fillText('INTERVAL OVER! SEAT CHHOD!', LOGICAL_WIDTH * 0.5, 176);
  } else if (state.defeated) {
    const stampW = 460;
    const stampH = 58;
    const sx = (LOGICAL_WIDTH - stampW) * 0.5;
    const sy = 148;
    g.save();
    g.translate(LOGICAL_WIDTH * 0.5, sy + stampH * 0.5);
    g.rotate(-0.04);
    g.fillStyle = INK_DARK;
    g.fillRect(-stampW * 0.5 + 5, -stampH * 0.5 + 5, stampW, stampH);
    g.fillStyle = ROYAL_AMBER;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 4;
    g.fillRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
    g.strokeRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
    g.fillStyle = INK_DARK;
    g.font = '800 22px "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('INTERVAL — SEASON 1 COMPLETE', 0, 1);
    g.restore();
  }

  g.restore();
}

const levelBhagDarwaza = {
  slug: 'bhag_darwaza',
  slot: 14,
  id: 14,
  code: 'LVL 15',
  name: 'INTERVAL BLOCK: DARWAZA MAHARAJ',
  narratorIntro: 'Darwaza shant khada hai... seedha chal ke dekh.',
  narratorShame: 'Maharaj ke saath ki gayi galtiyan 2x pe replay.',
  narratorZeroDeath: 'PEECHHE SE DHOKHA?! INTERMISSION!',
  clearTitle: 'INTERVAL — SEASON 1 COMPLETE',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Phase 1 & 2 mein Maharaj ke thakne ya cape phansne pe unke SAR PE KOOD! Phase 3 mein aage-upar shield hai — unki shockwave ko dhyan se dekh, LEFT deewar phat chuki hai!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [
    LEFT_FLOOR,
    RIGHT_FLOOR,
    buildIntroCarpetPlatform(),
    buildFloatingPlatform('maharaj-p-left', P_LEFT_SPEC),
    buildFloatingPlatform('maharaj-p-right', P_RIGHT_SPEC),
    buildFloatingPlatform('maharaj-p-mid', P_MID_SPEC),
  ],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Maharaj se direct haath milayega?',
    'Shahi Chappal Astra seedha muh pe!',
    'Nakli darwaze pe fida ho gaya! 🤡',
    '45 second mein bhi darwaza nahi khula?',
  ],

  /** Telemetry for automated regression bots & F3 debug overlay. */
  getLevelState() {
    return {
      phase: state.phase,
      subState: state.subState,
      hp: state.hp,
      bossX: Number(state.bossX.toFixed(3)),
      intervalRemaining: Number(state.intervalRemaining.toFixed(2)),
      carpetActive: state.carpetActive,
      fakeCloneActive: state.fakeCloneActive,
      lightningState: state.lightningState,
      spearCount: state.spears.length,
      spears: state.spears.map((sp) => ({ x: Number(sp.x.toFixed(2)), yUp: sp.yUp })),
      shockwaveCount: state.shockwaves.length,
      shockwaves: state.shockwaves.map((w) => ({ x: Number(w.x.toFixed(2)), isEcho: w.isEcho })),
      echoedWaveActive: state.shockwaves.some((w) => w.isEcho),
      phase3Wrapped: state.phase3Wrapped,
      earlyWrapAttemptsBlocked: state.earlyWrapAttemptsBlocked,
      defeated: state.defeated,
    };
  },

  init(ctx) {
    resetState(ctx);
  },

  onRespawn(ctx) {
    resetState(ctx);
  },

  update(ctx, dt) {
    if (state.disposed) return;

    state.animFrames += 1;
    if (state.traitBadgeFrames > 0) state.traitBadgeFrames -= 1;
    if (state.hurtFlashFrames > 0) state.hurtFlashFrames -= 1;
    if (state.wrapCooldownFrames > 0) state.wrapCooldownFrames -= 1;
    if (state.tearFlashFrames > 0) state.tearFlashFrames -= 1;
    if (state.carpetBurnTimer > 0) state.carpetBurnTimer = Math.max(0, state.carpetBurnTimer - dt);

    advancePlatformsAndParticles(dt);

    // Track blocked early-wrap contact checks cleanly during Intro / Phase 1 / Phase 2
    if (state.phase < 3 && pxToTileX(ctx.hero.x) <= 0.05 && ctx.input.left) {
      state.earlyWrapAttemptsBlocked += 1;
    }

    if (state.phase === 0) {
      state.introWaitTimer += dt;
      if (pxToTileX(ctx.hero.x) >= INTRO_AWAKE_X_T || state.introWaitTimer >= INTRO_STALL_S) {
        triggerAwakening(ctx);
      }
      return;
    }

    state.phaseTime += dt;

    // 45.0s Interval Countdown Timer
    if (!state.defeated && !state.intervalExpired) {
      state.intervalRemaining -= dt;
      if (state.intervalRemaining <= 0) {
        state.intervalRemaining = 0;
        state.intervalExpired = true;
        stopBossVoices(ctx);
        ctx.audio.play('khatam_tata', { channel: AUDIO_CHANNELS.MEME });
        ctx.triggerDeath('45 second mein bhi darwaza nahi khula?', 'khatam_tata', {
          reason: 'interval_timeout',
        });
        return;
      }
    }

    if (checkPitDeath(ctx)) return;

    if (state.phase === 1) {
      updatePhase1(ctx, dt);
    } else if (state.phase === 2) {
      updatePhase2(ctx, dt);
    } else if (state.phase === 3) {
      updatePhase3(ctx, dt);
    }
  },

  onDeath(ctx, cause) {
    stopBossVoices(ctx);
    const reason = cause?.reason || 'death';
    if (reason === 'pit') {
      return { roast: 'Red carpet kat gaya, hero!', soundKey: 'faaah', reason: 'pit' };
    }
    if (reason === 'chappal_spear') {
      return {
        roast: 'Shahi Chappal Astra seedha muh pe!',
        soundKey: 'chappal_slap',
        reason: 'chappal_spear',
      };
    }
    if (reason === 'boss_kick') {
      return {
        roast:
          state.phase === 3
            ? 'Saamne shield hai, bhai—deewar mein sar mat maar.'
            : 'Maharaj se direct haath milayega?',
        soundKey: state.phase === 3 ? 'gta_wasted' : 'chappal_slap',
        reason: 'boss_kick',
      };
    }
    if (reason === 'mirage_trap') {
      return {
        roast: 'Nakli darwaze pe fida ho gaya! 🤡',
        soundKey: 'captcha_fail',
        reason: 'mirage_trap',
      };
    }
    if (reason === 'lightning_strike') {
      return {
        roast: 'Aakash se seedha chalan gira!',
        soundKey: 'rajpal_shock',
        reason: 'lightning_strike',
      };
    }
    if (reason === 'shield_zap') {
      return {
        roast: 'Upar bhi shield hai! Dimag laga, jump nahi!',
        soundKey: 'wrong',
        reason: 'shield_zap',
      };
    }
    if (reason === 'shockwave') {
      return {
        roast: 'Shockwave pe nachne lag gaya!',
        soundKey: 'bonk',
        reason: 'shockwave',
      };
    }
    if (reason === 'interval_timeout') {
      return {
        roast: '45 second mein bhi darwaza nahi khula?',
        soundKey: 'khatam_tata',
        reason: 'interval_timeout',
      };
    }
    return null;
  },

  dispose(ctx) {
    state.disposed = true;
    state.spears.length = 0;
    state.shockwaves.length = 0;
    state.particles.length = 0;
    stopBossVoices(ctx);
  },

  getDebugInfo(ctx) {
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `Boss Ph=${state.phase} (${state.subState}) HP=${state.hp}/3 Timer=${state.intervalRemaining.toFixed(1)}s`,
      `HeroX=${hx}t BossX=${state.bossX.toFixed(2)}t EarlyWrapBlocked=${state.earlyWrapAttemptsBlocked}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawArenaAndPit(g);
    drawLightningColumns(g);
  },

  draw(ctx, g) {
    void ctx;
    drawFloatingScrollPlatforms(g);
    if (state.fakeCloneActive) {
      drawDoorCharacter(g, { xT: FAKE_CLONE_X_T, hT: BOSS_H_T, isFake: true });
    }
    drawDoorCharacter(g, { xT: state.bossX, hT: state.bossH, isFake: false });
    drawChappalSpears(g);
    drawShockwaves(g);

    // Deterministic particles
    for (const pf of state.particles) {
      const a = Math.max(0, Math.min(1, pf.life / pf.maxLife));
      g.save();
      g.globalAlpha = a;
      g.fillStyle = pf.color;
      g.strokeStyle = INK_DARK;
      g.lineWidth = 1.5;
      g.fillRect(pf.x - pf.size * 0.5, pf.y - pf.size * 0.5, pf.size, pf.size);
      g.strokeRect(pf.x - pf.size * 0.5, pf.y - pf.size * 0.5, pf.size, pf.size);
      g.restore();
    }

    drawBossHud(g);

    if (state.traitBadgeFrames > 0 && state.traitSummary) {
      const bx = 290;
      const by = 62;
      const bw = 380;
      const bh = 28;
      g.save();
      g.fillStyle = INK_DARK;
      g.fillRect(bx + 3, by + 3, bw, bh);
      g.fillStyle = '#FFFDF8';
      g.strokeStyle = INK_DARK;
      g.lineWidth = 2.5;
      g.fillRect(bx, by, bw, bh);
      g.strokeRect(bx, by, bw, bh);
      g.fillStyle = VERMILION;
      g.fillRect(bx + 5, by + 5, 6, bh - 10);
      g.fillStyle = INK_DARK;
      g.font = '800 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const prefix = i18n.pick('HABITS:', 'AADAT:');
      g.fillText(`${prefix} ${state.traitSummary}`, bx + bw * 0.5 + 3, by + bh * 0.5 + 0.5, bw - 20);
      g.restore();
    }
  },
};

export default levelBhagDarwaza;
