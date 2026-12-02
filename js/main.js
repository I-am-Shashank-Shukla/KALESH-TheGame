import { FIXED_DT, MAX_FRAME_DT } from './config.js';
import { AudioManager } from './audio.js';
import { InputManager } from './input.js';
import { Renderer } from './renderer.js';
import { UIManager, tryForceLandscape } from './ui.js';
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

  const ui = new UIManager({
    audio,
    input,
    onSelectLevel: (index) => {
      if (syncPortraitGate()) return;
      levelManager.load(index);
    },
    onRestart: () => {
      if (syncPortraitGate()) return;
      levelManager.load(levelManager.activeIndex);
    },
    onFakeSkip: () => levelManager.triggerFakeSkipPrank(),
    onPortraitLockChange: (locked) => syncPortraitGate(locked),
    onToggleMute: () => {
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
      if (!muted) audio.play('click');
    },
    onGoHome: () => {
      audio.stopMeme();
      audio.stopTheme();
      ui.showTitleScreen({
        onStart: (targetIndex) => {
          void tryForceLandscape();
          if (syncPortraitGate()) return;
          audio.unlock();
          input.suppressSpaceJumpUntilRelease?.();
          levelManager.load(targetIndex ?? 0);
        },
      });
    },
  });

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
  ]);
  levelManager.load(0);
  syncPortraitGate();
  ui.showTitleScreen({
    onStart: (targetIndex) => {
      void tryForceLandscape();
      if (syncPortraitGate()) return;
      audio.unlock();
      input.suppressSpaceJumpUntilRelease?.();
      levelManager.load(targetIndex ?? 0);
    },
  });

  function processGlobalEdges() {
    if (input.skipJustPressed) {
      if (ui.isTitleScreenVisible()) {
        input.suppressSpaceJumpUntilRelease?.();
        ui.triggerTitleStart();
      } else {
        levelManager.handleSkipInput();
      }
    }
    if (input.restartJustPressed && !ui.isTitleScreenVisible()) {
      levelManager.handleRestartInput();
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
    playstyleProfiler: levelManager.playstyleProfiler,
    chaosDirector: levelManager.chaosDirector,
    isPortraitPaused: () => portraitPaused,
    tryForceLandscape,
  };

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

    if (ui.isTitleScreenVisible() || ui.isDrawerOpen?.()) {
      accumulator = 0;
      input.consumeStepEdges();
      levelManager.render();
      requestAnimationFrame(frame);
      return;
    }

    while (accumulator >= FIXED_DT) {
      levelManager.update(FIXED_DT);
      input.consumeStepEdges();
      accumulator -= FIXED_DT;
    }

    levelManager.render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap();
