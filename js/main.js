import { FIXED_DT, GAME_STATE, MAX_FRAME_DT } from './config.js';
import { AudioManager } from './audio.js';
import { InputManager } from './input.js';
import { Renderer } from './renderer.js';
import { UIManager, tryForceLandscape } from './ui.js';
import { isIntroSeen, markIntroSeen } from './storage.js';
import { IntroCutscene } from './systems/introCutscene.js';
import { RoastDirector } from './systems/roastDirector.js';
import { voiceDirector } from './systems/voiceDirector.js';
import { feverMetaTrolls } from './systems/feverMetaTrolls.js';
import { BotHarness, registerDefaultBots } from './utils/bots.js';
import { LevelManager } from './levels/levelManager.js';
import level0Sandbox from './levels/level0_sandbox.js';
import level1FreeTrial from './levels/level1_free_trial.js';
import level2Gaddari from './levels/level2_gaddari.js';
import levelSannata from './levels/level_sannata.js';
import levelRobot from './levels/level_robot.js';
import levelForward from './levels/level_forward.js';
import levelRotate from './levels/level_rotate.js';
import levelPause from './levels/level_pause.js';
import levelFinePrint from './levels/level_fine_print.js';
import levelBassBadla from './levels/level_bass_badla.js';
import levelOfficeHours from './levels/level_office_hours.js';
import levelRageQuit from './levels/level_rage_quit.js';
import levelSayCheese from './levels/level_say_cheese.js';
import levelSharmaJi from './levels/level_sharma_ji.js';
import levelBhagDarwaza from './levels/level_bhag_darwaza.js';
import levelAadatKaAadhaar from './levels/level_aadat_ka_aadhaar.js';
import levelJumpKaEmi from './levels/level_jump_ka_emi.js';
import levelBudgetKhatam from './levels/level_budget_khatam.js';
import levelDarwazaBhadakGaya from './levels/level_darwaza_bhadak_gaya.js';
import levelChashmaLagaLe from './levels/level_chashma_laga_le.js';
import { createStubLevel } from './levels/stubFactory.js';
import levelSignalGaya from './levels/level_signal_gaya.js';
import levelRangBadaltaDuniya from './levels/level_rang_badalta_duniya.js';
import levelBreakingKalesh from './levels/level_breaking_kalesh.js';
import levelAawazAaGayi from './levels/level_aawaz_aa_gayi.js';

function applyQuerySafeAreaOverrides() {
  try {
    const params = new URLSearchParams(window.location.search);
    const safeParam = params.get('safe');
    if (!safeParam) return;
    const parts = safeParam.split(',').map((v) => Math.max(0, Number(v.trim()) || 0));
    const [top = 0, right = 0, bottom = 0, left = 0] = parts;
    const root = document.documentElement.style;
    root.setProperty('--safe-top', `${top}px`);
    root.setProperty('--safe-right', `${right}px`);
    root.setProperty('--safe-bottom', `${bottom}px`);
    root.setProperty('--safe-left', `${left}px`);
  } catch {
    // Ignore malformed query string
  }
}

function bootstrap() {
  applyQuerySafeAreaOverrides();
  const canvas = document.getElementById('game-canvas');
  const touchButtons = {
    left: document.getElementById('btn-left'),
    right: document.getElementById('btn-right'),
    jump: document.getElementById('btn-jump'),
  };

  const audio = new AudioManager();
  const input = new InputManager({ canvas, touchButtons });
  const renderer = new Renderer(canvas);

  input.onFirstGesture(() => {
    audio.unlock();
  });

  let levelManager = null;
  let lastTime = performance.now();
  let accumulator = 0;
  let botBusy = false;
  let portraitPaused = false;
  const searchParams = new URLSearchParams(window.location.search);
  const isAutomatedMode = () => botBusy || searchParams.has('bot') || searchParams.has('level');

  const roastDirector = new RoastDirector({ audio, voiceDirector });
  const introCutscene = new IntroCutscene({ audio });

  let ui = null;

  const finishIntroPlayback = (wasSkipped) => {
    markIntroSeen();
    ui?.setIntroActive?.(false);
    input.clearAll();
    input.suppressSpaceJumpUntilRelease?.();
    lastTime = performance.now();
    accumulator = 0;
    roastDirector.resetAttempt();
    if (wasSkipped) {
      const roast = roastDirector.onIntroSkipped();
      if (roast) {
        if (roast.sfxKey) audio.play(roast.sfxKey);
        ui?.showToast?.(roast.text, 3200);
      }
    }
  };

  const startIntroCutscene = (targetIndex = 0) => {
    if (syncPortraitGate()) return false;
    audio.unlock();
    audio.stopMeme?.();
    audio.stopTheme?.();
    ui.setDrawerOpen(false);
    ui.hideTitleScreen();
    levelManager.load(targetIndex ?? 0);
    roastDirector.resetLevel(levelManager.level?.slug);
    input.clearAll();
    ui.setIntroActive(true);
    introCutscene.start({
      onComplete: () => finishIntroPlayback(false),
      onSkip: () => finishIntroPlayback(true),
    });
    lastTime = performance.now();
    accumulator = 0;
    return true;
  };

  const handlePlayStart = (targetIndex = 0) => {
    void tryForceLandscape();
    if (syncPortraitGate()) return;
    audio.unlock();
    input.suppressSpaceJumpUntilRelease?.();
    if (!isAutomatedMode() && !isIntroSeen()) {
      startIntroCutscene(targetIndex ?? 0);
      return;
    }
    levelManager.load(targetIndex ?? 0);
    roastDirector.resetLevel(levelManager.level?.slug);
  };

  const syncPortraitGate = (locked) => {
    const nextLocked = typeof locked === 'boolean' ? locked : Boolean(ui?.syncPortraitLock?.());
    if (nextLocked && !portraitPaused) {
      input.clearAll();
      accumulator = 0;
    } else if (!nextLocked && portraitPaused) {
      lastTime = performance.now();
      accumulator = 0;
    }
    portraitPaused = nextLocked;
    return portraitPaused;
  };

  ui = new UIManager({
    audio,
    input,
    onSelectLevel: (index) => {
      if (syncPortraitGate()) return;
      levelManager.load(index);
      roastDirector.resetLevel(levelManager.level?.slug);
    },
    onRestart: () => {
      if (syncPortraitGate()) return;
      const wasPlaying = levelManager.state === GAME_STATE.PLAYING;
      levelManager.load(levelManager.activeIndex);
      if (wasPlaying) {
        const roast = roastDirector.onManualRestart();
        if (roast) {
          if (roast.sfxKey) audio.play(roast.sfxKey);
          ui.showToast?.(roast.text, 2400);
        }
      }
    },
    onFakeSkip: () => levelManager.triggerFakeSkipPrank(),
    onPortraitLockChange: (locked) => syncPortraitGate(locked),
    onReplayIntro: () => startIntroCutscene(0),
    onSkipIntro: () => introCutscene.skip(),
    onEasyModeTap: () => feverMetaTrolls.onEasyModeTap(),
    onToggleMute: () => {
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
      if (!muted) audio.play('click');
    },
    onGoHome: () => {
      if (introCutscene.active) {
        introCutscene.active = false;
        ui.setIntroActive(false);
      }
      audio.stopMeme();
      audio.stopTheme();
      voiceDirector.stop();
      audio.stopVoice?.();
      ui.showTitleScreen({
        onStart: (targetIndex) => handlePlayStart(targetIndex),
      });
    },
  });

  roastDirector.setDependencies({ ui });
  feverMetaTrolls.setDependencies({ audio, ui, voiceDirector });
  renderer.setMetaOverlay(feverMetaTrolls);

  const level21Stub = {
    ...createStubLevel({
      slug: 'chhod_de_bhai',
      id: 20,
      code: 'LVL 21',
      title: 'CHHOD DE BHAI',
    }),
    slot: 20,
  };

  levelManager = new LevelManager({ input, audio, renderer, ui });
  levelManager.registerLevels([
    level0Sandbox,
    level1FreeTrial,
    level2Gaddari,
    levelSannata,
    levelRobot,
    levelForward,
    levelRotate,
    levelPause,
    levelFinePrint,
    levelBassBadla,
    levelOfficeHours,
    levelRageQuit,
    levelSayCheese,
    levelSharmaJi,
    levelBhagDarwaza,
    levelAadatKaAadhaar,
    levelJumpKaEmi,
    levelBudgetKhatam,
    levelDarwazaBhadakGaya,
    levelChashmaLagaLe,
    level21Stub,
    levelSignalGaya,
    levelRangBadaltaDuniya,
    levelBreakingKalesh,
    levelAawazAaGayi,
  ]);
  levelManager.load(0);
  syncPortraitGate();
  ui.showTitleScreen({
    onStart: (targetIndex) => handlePlayStart(targetIndex),
  });

  function processGlobalEdges() {
    if (introCutscene.active) {
      if (input.skipJustPressed) {
        input.suppressSpaceJumpUntilRelease?.();
        introCutscene.skip();
      }
      input.consumeGlobalEdges();
      return;
    }
    if (input.skipJustPressed) {
      if (ui.isTitleScreenVisible()) {
        input.suppressSpaceJumpUntilRelease?.();
        ui.triggerTitleStart();
      } else {
        levelManager.handleSkipInput();
      }
    }
    if (input.restartJustPressed && !ui.isTitleScreenVisible()) {
      const wasPlaying = levelManager.state === GAME_STATE.PLAYING;
      levelManager.handleRestartInput();
      if (wasPlaying) {
        const roast = roastDirector.onManualRestart();
        if (roast) {
          if (roast.sfxKey) audio.play(roast.sfxKey);
          ui.showToast?.(roast.text, 2400);
        }
      }
    }
    if (input.muteJustPressed) {
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
    }
    if (input.debugToggleJustPressed) {
      levelManager.toggleDebugOverlay();
    }
    if (input.clueJustPressed && !ui.isTitleScreenVisible()) {
      levelManager.activateClue();
    }
    input.consumeGlobalEdges();
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && introCutscene.active && !portraitPaused) {
      e.preventDefault();
      introCutscene.skip();
    }
  });

  function stepSimulation(dt = FIXED_DT) {
    input.update(performance.now());
    processGlobalEdges();
    levelManager.update(dt);
    input.consumeStepEdges();
  }

  const bots = new BotHarness({
    levelManager,
    input,
    stepSimulation,
    onBusyChange: (busy) => {
      botBusy = busy;
      if (!busy) {
        lastTime = performance.now();
        accumulator = 0;
      }
    },
  });
  registerDefaultBots(bots);

  window.__bots = bots;
  window.__engine = {
    levelManager,
    input,
    audio,
    ui,
    renderer,
    introCutscene,
    roastDirector,
    feverMetaTrolls,
    startIntro: (idx = 0) => startIntroCutscene(idx),
    playstyleProfiler: levelManager.playstyleProfiler,
    chaosDirector: levelManager.chaosDirector,
    isPortraitPaused: () => portraitPaused,
    tryForceLandscape,
  };

  // Lightweight fixed-step observer for RoastDirector (zero level modifications)
  let obsLevelSlug = levelManager.level?.slug || null;
  let obsAttempt = levelManager.attempt || 1;
  let obsDeaths = levelManager.deaths || 0;
  let obsAttemptAgeSec = 0;
  let obsSimSeconds = 0;
  let obsClearedThisAttempt = false;

  function stepRoastObserver(dt) {
    const slug = levelManager.level?.slug || null;
    if (slug !== obsLevelSlug) {
      obsLevelSlug = slug;
      obsAttempt = levelManager.attempt || 1;
      obsDeaths = levelManager.deaths || 0;
      obsAttemptAgeSec = 0;
      obsClearedThisAttempt = false;
      roastDirector.resetLevel(slug);
      feverMetaTrolls.onLevelLoad({ deaths: obsDeaths });
    }

    obsSimSeconds += dt;
    const state = levelManager.state;
    const curAttempt = levelManager.attempt || 1;
    const curDeaths = levelManager.deaths || 0;

    if (curAttempt < obsAttempt || curDeaths < obsDeaths) {
      const fullReset = curDeaths < obsDeaths;
      obsAttempt = curAttempt;
      obsDeaths = curDeaths;
      obsAttemptAgeSec = 0;
      obsClearedThisAttempt = false;
      roastDirector.resetAttempt();
      if (fullReset) {
        feverMetaTrolls.onLevelLoad({ deaths: curDeaths });
      }
    }

    const p = levelManager.player;
    if (state !== GAME_STATE.PAUSED) {
      feverMetaTrolls.update(dt);
      const isMovingNow = Boolean(
        input.left ||
          input.right ||
          input.jumpHeld ||
          (p && (Math.abs(p.vx) > 8 || Math.abs(p.vy) > 8))
      );
      roastDirector.update(dt, {
        isPlaying: state === GAME_STATE.PLAYING,
        isGrounded: Boolean(p?.grounded),
        isMoving: isMovingNow,
        jumpJustPressed: state === GAME_STATE.PLAYING && Boolean(input.jumpJustPressed),
        heroX: p ? p.x : 0,
      });
    }

    if (curDeaths > obsDeaths) {
      obsDeaths = curDeaths;
      const deathX = p ? (p.x + p.w * 0.5) / 32 : NaN;
      const exitObj = levelManager.level?.exit;
      const doorX = exitObj ? (exitObj.x + (exitObj.w || 44) * 0.5) / 32 : NaN;
      const cutMidSentence = feverMetaTrolls.interruptMidSentenceVoice();
      feverMetaTrolls.onDeath({ levelDeaths: curDeaths, deathX, doorX });
      const roast = roastDirector.onDeath({
        levelSlug: slug,
        deathX,
        doorX,
        attemptAgeSec: obsAttemptAgeSec,
        deathCount: curDeaths,
      });
      if (roast?.text && !roast.deadpanSilence) {
        if (roast.sfxKey) audio.play(roast.sfxKey);
        ui.showToast?.(roast.text, 2800);
      } else if (cutMidSentence && !roast?.deadpanSilence && !roast?.voiceKey) {
        audio.play('bonk');
      }
    }

    if (curAttempt > obsAttempt && state === GAME_STATE.PLAYING) {
      obsAttempt = curAttempt;
      obsAttemptAgeSec = 0;
      obsClearedThisAttempt = false;
      const pulse = roastDirector.onRespawn({
        deathCount: curDeaths,
        simSeconds: obsSimSeconds,
      });
      if (pulse?.sfxKey) {
        audio.play(pulse.sfxKey);
      }
    }

    if (state === GAME_STATE.LEVEL_CLEAR && !obsClearedThisAttempt) {
      obsClearedThisAttempt = true;
      feverMetaTrolls.onLevelClear({ levelDeaths: curDeaths });
      const winRoast = roastDirector.onLevelClear({ levelSlug: slug, deathCount: curDeaths });
      if (winRoast?.text) {
        ui.showToast?.(winRoast.text, 2600);
      }
    }

    if (state === GAME_STATE.PLAYING) {
      obsAttemptAgeSec += dt;
      const isMoving = Boolean(
        input.left ||
          input.right ||
          input.jumpHeld ||
          (p && (Math.abs(p.vx) > 8 || Math.abs(p.vy) > 8))
      );
      const idleRoast = roastDirector.updateIdle(dt, {
        isPlaying: true,
        isGrounded: Boolean(p?.grounded),
        isMoving,
      });
      if (idleRoast?.text) {
        if (idleRoast.sfxKey) audio.play(idleRoast.sfxKey);
        ui.showToast?.(idleRoast.text, 2600);
      }
    }
  }

  input.onStageClick?.(() => {
    if (!ui.isTitleScreenVisible()) {
      levelManager.playstyleProfiler?.recordClick(levelManager.elapsed);
    }
  });
  document.getElementById('ui-trap-layer')?.addEventListener('pointerdown', () => {
    if (!ui.isTitleScreenVisible()) {
      levelManager.playstyleProfiler?.recordClick(levelManager.elapsed);
    }
  });

  // Debounced visualViewport & window resize layout synchronization (iOS/Android Safari)
  let viewportSyncTimer = null;
  const scheduleViewportSync = () => {
    clearTimeout(viewportSyncTimer);
    viewportSyncTimer = setTimeout(() => {
      syncPortraitGate();
      renderer.syncSize();
      ui.syncStageLayout();
      ui.syncResponsiveHints();
    }, 60);
  };
  window.visualViewport?.addEventListener('resize', scheduleViewportSync);
  window.visualViewport?.addEventListener('scroll', scheduleViewportSync);
  window.addEventListener('resize', scheduleViewportSync);
  window.addEventListener('orientationchange', scheduleViewportSync);

  // Tab-Switch Roast: fires once per attempt upon returning mid-level
  let leftMidLevel = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (
        !botBusy &&
        !portraitPaused &&
        !ui.isTitleScreenVisible() &&
        !ui.isDrawerOpen?.() &&
        !ui.isSettingsOpen?.()
      ) {
        leftMidLevel = true;
      }
      return;
    }
    if (
      leftMidLevel &&
      !botBusy &&
      !portraitPaused &&
      !ui.isTitleScreenVisible() &&
      !ui.isDrawerOpen?.() &&
      !ui.isSettingsOpen?.()
    ) {
      leftMidLevel = false;
      levelManager.triggerTabSwitchRoast?.();
    } else {
      leftMidLevel = false;
    }
  });

  function frame(now) {
    if (botBusy) {
      lastTime = now;
      accumulator = 0;
      levelManager.render();
      requestAnimationFrame(frame);
      return;
    }

    if (portraitPaused || ui.isPortraitLocked?.()) {
      lastTime = now;
      accumulator = 0;
      input.consumeGlobalEdges();
      input.consumeStepEdges();
      levelManager.render();
      requestAnimationFrame(frame);
      return;
    }

    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;

    // Clamp dt to prevent tunneling after tab switches
    const frameDt = Math.min(rawDt, MAX_FRAME_DT);
    accumulator += frameDt;

    input.update(now);
    processGlobalEdges();

    if (introCutscene.active) {
      while (accumulator >= FIXED_DT && introCutscene.active) {
        introCutscene.step(1);
        input.consumeStepEdges();
        accumulator -= FIXED_DT;
      }
      levelManager.render();
      if (introCutscene.active) {
        renderer.ctx.save();
        renderer.ctx.setTransform(renderer.dpr, 0, 0, renderer.dpr, 0, 0);
        introCutscene.draw(renderer.ctx);
        renderer.ctx.restore();
      }
      requestAnimationFrame(frame);
      return;
    }

    if (ui.isTitleScreenVisible() || ui.isDrawerOpen?.()) {
      feverMetaTrolls.onMenuVisibilityChange(true);
      accumulator = 0;
      input.consumeStepEdges();
      levelManager.render();
      requestAnimationFrame(frame);
      return;
    }

    feverMetaTrolls.onMenuVisibilityChange(false);

    while (accumulator >= FIXED_DT) {
      levelManager.update(FIXED_DT);
      stepRoastObserver(FIXED_DT);
      input.consumeStepEdges();
      accumulator -= FIXED_DT;
    }

    levelManager.render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
