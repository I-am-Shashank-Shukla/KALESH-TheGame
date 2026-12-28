import { FIXED_DT, GAME_STATE, MAX_FRAME_DT } from './config.js';
import { AudioManager } from './audio.js';
import { InputManager } from './input.js';
import { Renderer } from './renderer.js';
import { UIManager, tryForceLandscape } from './ui.js';
import { markIntroSeen, summarizeProgress } from './storage.js';
import { IntroCutscene } from './systems/introCutscene.js';
import { RoastDirector } from './systems/roastDirector.js';
import { feverMetaTrolls } from './systems/feverMetaTrolls.js';
import * as dailyKalesh from './systems/dailyKalesh.js';
import { i18n } from './systems/i18n.js';
import { OrientationGate } from './systems/orientationGate.js';
import { shareCard } from './systems/shareCard.js';
import { telemetry } from './systems/telemetry.js';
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
import levelChaiBreak from './levels/level_chai_break.js';
import levelChoriChecker from './levels/level_chori_checker.js';
import levelPadosiMouse from './levels/level_padosi_mouse.js';
import levelTotaJyotish from './levels/level_tota_jyotish.js';
import levelAbTuTroll from './levels/level_ab_tu_troll.js';
import levelReportCard from './levels/level_report_card.js';
import levelPhantomSave from './levels/level_phantom_save.js';
import levelTombLadder from './levels/level_tomb_ladder.js';
import levelEyeExam from './levels/level_eye_exam.js';
import levelBaharNikal from './levels/level_bahar_nikal.js';
import levelNakalKaagaz from './levels/level_nakal_kaagaz.js';
import levelThiefTrail from './levels/level_thief_trail.js';
import levelTimeMoves from './levels/level_time_moves.js';
import levelMitaDe from './levels/level_mita_de.js';
import levelHudCampfire from './levels/level_hud_campfire.js';
import levelLongShadow from './levels/level_long_shadow.js';
import levelZAxisScam from './levels/level_z_axis_scam.js';
import levelFezKalesh from './levels/level_fez_kalesh.js';
import levelPaperTunnel from './levels/level_paper_tunnel.js';
import levelOrigamiOvermind from './levels/level_origami_overmind.js';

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
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          void reg.unregister();
        }
      })
      .catch(() => {});
  }
  const canvas = document.getElementById('game-canvas');
  const touchButtons = {
    left: document.getElementById('btn-left'),
    right: document.getElementById('btn-right'),
    jump: document.getElementById('btn-jump'),
    action3d: document.getElementById('btn-action-3d'),
  };

  const audio = new AudioManager();
  audio.setMuted(false);
  let userToggledMute = false;
  const input = new InputManager({ canvas, touchButtons });
  const renderer = new Renderer(canvas);

  input.onFirstGesture(() => {
    audio.unlock();
  });

  let levelManager = null;
  let bots = null;
  let lastTime = performance.now();
  let accumulator = 0;
  let botBusy = false;
  let demoRunning = false;
  let demoStopRequested = false;
  let demoSkipReload = false;
  let demoSessionId = 0;
  let portraitPaused = false;
  const searchParams = new URLSearchParams(window.location.search);
  const isAutomatedMode = () => botBusy || searchParams.has('bot') || searchParams.has('level');

  const roastDirector = new RoastDirector({ audio });
  const introCutscene = new IntroCutscene({ audio });

  let ui = null;
  let orientationGate = null;

  const isActiveGameplaySession = () => Boolean(
    levelManager &&
    ui &&
    !ui.isTitleScreenVisible() &&
    !ui.isDrawerOpen?.() &&
    !ui.isSettingsOpen?.() &&
    (introCutscene.active || levelManager.state === GAME_STATE.PLAYING)
  );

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
    if (orientationGate?.isPortraitBlocked) return false;
    audio.unlock();
    audio.stopMeme?.();
    audio.stopTheme?.();
    levelManager.exitDailyKalesh?.();
    ui.setDrawerOpen(false);
    ui.hideClearBanner?.();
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
    if (orientationGate?.isPortraitBlocked) return false;
    audio.unlock();
    input.suppressSpaceJumpUntilRelease?.();
    levelManager.exitDailyKalesh?.();
    levelManager.load(targetIndex ?? 0);
    roastDirector.resetLevel(levelManager.level?.slug);
    return true;
  };

  const stopAiBotDemo = ({ silent = false, skipReload = false } = {}) => {
    if (!demoRunning) return false;
    demoStopRequested = true;
    demoSkipReload = Boolean(skipReload);
    bots?.stop?.();
    if (!silent) {
      ui?.showToast?.('AI DEMO STOPPED · YOUR TURN 👆', 2000);
    }
    return true;
  };

  const startAiBotDemo = async ({ fromMenu = false, slug = null } = {}) => {
    if (!bots || demoRunning || bots._running || orientationGate?.isPortraitBlocked) {
      return { started: false, reason: orientationGate?.isPortraitBlocked ? 'portrait_blocked' : 'busy' };
    }

    let targetIndex = levelManager.activeIndex;
    if (slug && levelManager.slugToIndex?.has(slug)) {
      targetIndex = levelManager.slugToIndex.get(slug);
    } else if (fromMenu) {
      targetIndex = summarizeProgress(
        levelManager.levels,
        levelManager.activeIndex
      ).continueIndex;
    }

    const resolvedSlug = slug || levelManager.levels[targetIndex]?.slug;
    const demoBotName = bots.resolveDemoBot(resolvedSlug, levelManager.attempt || 1);
    if (!demoBotName) {
      ui?.showToast?.('No AI demo available for this level yet.', 2200);
      return { started: false, reason: 'no_bot' };
    }

    const sessionId = ++demoSessionId;
    demoRunning = true;
    demoStopRequested = false;
    demoSkipReload = false;

    audio.unlock();
    ui.hideTitleScreen?.();
    ui.setDrawerOpen?.(false);
    ui.hideClearBanner?.();
    ui.hideClueHint?.();
    ui.hideClueButton?.();
    ui.setAiDemoActive?.(true);

    let result = null;
    try {
      try {
        result = await bots.run(resolvedSlug, demoBotName, {
          demoMode: true,
          realTimeDemo: true,
        });
      } catch (err) {
        console.error('[AI Demo Error]', err);
      }

      if (
        sessionId === demoSessionId &&
        !demoStopRequested &&
        !demoSkipReload &&
        result?.ok &&
        !result?.aborted &&
        !ui.isTitleScreenVisible?.()
      ) {
        ui.showToast?.('🤖 AI BOT CLEARED! YOUR TURN NOW 👆', 2600);
        for (let i = 0; i < 18; i++) {
          if (
            demoStopRequested ||
            demoSkipReload ||
            sessionId !== demoSessionId ||
            ui.isTitleScreenVisible?.()
          ) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }

      levelManager.setDemoMode(false);
      if (!demoSkipReload && !ui.isTitleScreenVisible?.()) {
        levelManager.load(targetIndex);
        roastDirector.resetLevel(levelManager.level?.slug);
        ui.syncCareerUi?.();
      }
    } finally {
      levelManager.setDemoMode(false);
      if (sessionId === demoSessionId) {
        demoRunning = false;
        demoStopRequested = false;
        demoSkipReload = false;
        ui.setAiDemoActive?.(false);
      }
    }

    return { started: true, slug: resolvedSlug, botName: demoBotName, result };
  };

  const syncPortraitGate = () => {
    if (!orientationGate) {
      portraitPaused = false;
      return false;
    }
    const blocked = orientationGate.sync({ isPlaying: isActiveGameplaySession() });
    portraitPaused = Boolean(blocked || orientationGate.isGraceActive);
    ui?.setPortraitLocked?.(blocked);
    return blocked;
  };

  ui = new UIManager({
    audio,
    input,
    onSelectLevel: (index) => {
      stopAiBotDemo({ silent: true, skipReload: true });
      levelManager.exitDailyKalesh?.();
      levelManager.load(index);
      roastDirector.resetLevel(levelManager.level?.slug);
    },
    onRestart: () => {
      if (demoRunning) {
        stopAiBotDemo();
        return;
      }
      const wasPlaying = levelManager.state === GAME_STATE.PLAYING;
      levelManager.profiler?.onUiClick?.('restart');
      if (wasPlaying) {
        levelManager.profiler?.endAttempt?.('restart');
      }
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
    onPortraitLockChange: () => {},
    onReplayIntro: () => startIntroCutscene(0),
    onWatchOriginStory: () => startIntroCutscene(Math.min(3, (levelManager.levels?.length || 1) - 1)),
    onSkipIntro: () => introCutscene.skip(),
    onEasyModeTap: () => feverMetaTrolls.onEasyModeTap(),
    onMenuAiQa: () => {
      void startAiBotDemo({ fromMenu: true });
    },
    onStopAiDemo: () => stopAiBotDemo(),
    onStartDailyKalesh: () => {
      if (orientationGate?.isPortraitBlocked) return;
      stopAiBotDemo({ silent: true, skipReload: true });
      audio.unlock();
      input.suppressSpaceJumpUntilRelease?.();
      ui.hideTitleScreen?.();
      ui.setDrawerOpen?.(false);
      levelManager.startDailyKalesh();
      roastDirector.resetLevel(levelManager.level?.slug);
    },
    onToggleMute: () => {
      userToggledMute = true;
      levelManager.profiler?.onUiClick?.('sound');
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
      if (!muted) audio.play('click');
    },
    onUiClick: (kind) => {
      levelManager.profiler?.onUiClick?.(kind);
    },
    onResetAiProfile: () => {
      levelManager.profiler?.reset?.();
      levelManager.profiler?.beginEncounter?.(levelManager.level?.slug || '');
      levelManager.playstyleProfiler?.resetAttempt?.({
        slug: levelManager.level?.slug || '',
        isChapter2: levelManager.activeIndex >= 15,
        finalizePrevious: false,
        clearAllStats: true,
      });
      levelManager.playstyleProfiler?.persist?.();
    },
    onGoHome: () => {
      levelManager.profiler?.onUiClick?.('menu');
      levelManager.exitDailyKalesh?.();
      stopAiBotDemo({ silent: true, skipReload: true });
      if (introCutscene.active) {
        introCutscene.active = false;
        ui.setIntroActive(false);
      }
      audio.stopMeme();
      audio.stopTheme();
      ui.showTitleScreen({
        onStart: (targetIndex) => handlePlayStart(targetIndex),
      });
    },
    onSettingsChange: (s) => {
      renderer.setReducedMotion(Boolean(s?.reducedMotion));
    },
  });
  renderer.setReducedMotion(Boolean(ui.settings?.reducedMotion));

  roastDirector.setDependencies({ ui, renderer });
  feverMetaTrolls.setDependencies({ audio, ui });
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

  levelManager = new LevelManager({
    input,
    audio,
    renderer,
    ui,
    roastDirector,
    isBotMode: isAutomatedMode,
    canRunAiDemo: (slug) => Boolean(bots?.resolveDemoBot(slug, levelManager?.attempt || 1)),
    onRequestAiDemo: ({ slug }) => {
      void startAiBotDemo({ slug });
    },
  });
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
    levelChaiBreak,
    levelChoriChecker,
    levelPadosiMouse,
    levelTotaJyotish,
    levelAbTuTroll,
    levelReportCard,
    levelPhantomSave,
    levelTombLadder,
    levelEyeExam,
    levelBaharNikal,
    levelNakalKaagaz,
    levelThiefTrail,
    levelTimeMoves,
    levelMitaDe,
    levelHudCampfire,
    levelLongShadow,
    levelZAxisScam,
    levelFezKalesh,
    levelPaperTunnel,
    levelOrigamiOvermind,
  ]);
  levelManager.load(0);
  orientationGate = new OrientationGate({
    i18n,
    audio,
    onLockChange: (blocked) => {
      ui?.setPortraitLocked?.(blocked);
      if (blocked) {
        input.clearAll();
        audio.stopMeme?.();
        audio.stopTheme?.();
        audio.setChannelGain?.('meme', 0);
        audio.setChannelGain?.('sfx', 0);
        audio.setChannelGain?.('theme', 0);
        stopAiBotDemo({ silent: true, skipReload: true });
      } else {
        audio.resetChannelGains?.();
        lastTime = performance.now();
        accumulator = 0;
        renderer.syncSize();
        ui.syncStageLayout();
      }
      portraitPaused = Boolean(blocked || orientationGate?.isGraceActive);
    },
    onGraceComplete: () => {
      portraitPaused = Boolean(orientationGate?.isPortraitBlocked);
      lastTime = performance.now();
      accumulator = 0;
    },
  });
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
    if (input.restartJustPressed && !ui.isTitleScreenVisible() && !ui.isHudControlDisabled?.('restart')) {
      if (demoRunning) {
        stopAiBotDemo();
      } else {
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
    }
    if (input.muteJustPressed && (ui.isTitleScreenVisible() || !ui.isHudControlDisabled?.('sound'))) {
      userToggledMute = true;
      levelManager.profiler?.onUiClick?.('sound');
      const muted = audio.toggleMute();
      ui.setMutedState(muted);
    }
    if (input.debugToggleJustPressed) {
      levelManager.toggleDebugOverlay();
    }
    if (input.clueJustPressed && !ui.isTitleScreenVisible() && !ui.isHudControlDisabled?.('clue')) {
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

  bots = new BotHarness({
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

  i18n.onChange(() => {
    ui.applyLocale?.();
    levelManager.applyLocale?.();
    orientationGate?.applyLocale?.();
  });

  window.__bots = bots;
  window.__kaleshStats = () => telemetry.getStats();
  window.__engine = {
    levelManager,
    input,
    audio,
    ui,
    renderer,
    orientationGate,
    introCutscene,
    roastDirector,
    feverMetaTrolls,
    dailyKalesh,
    i18n,
    shareCard,
    telemetry,
    startIntro: (idx = 0) => startIntroCutscene(idx),
    startAiDemo: (opts) => startAiBotDemo(opts),
    stopAiDemo: () => stopAiBotDemo(),
    isAiDemoRunning: () => demoRunning,
    playstyleProfiler: levelManager.playstyleProfiler,
    profiler: levelManager.profiler,
    chaosDirector: levelManager.chaosDirector,
    isPortraitPaused: () => portraitPaused,
    isPortraitBlocked: () => Boolean(orientationGate?.isPortraitBlocked),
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
    if (levelManager.demoMode) return;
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

  // Immediate orientation gate check + debounced visualViewport resize layout sync
  let viewportSyncTimer = null;
  const scheduleViewportSync = () => {
    syncPortraitGate();
    clearTimeout(viewportSyncTimer);
    viewportSyncTimer = setTimeout(() => {
      syncPortraitGate();
      renderer.syncSize();
      ui.syncStageLayout();
      ui.syncResponsiveHints();
    }, 32);
  };
  window.visualViewport?.addEventListener('resize', scheduleViewportSync);
  window.visualViewport?.addEventListener('scroll', scheduleViewportSync);
  window.addEventListener('resize', scheduleViewportSync);
  window.addEventListener('orientationchange', scheduleViewportSync);
  window.screen?.orientation?.addEventListener?.('change', scheduleViewportSync);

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

    const gateBlocked = Boolean(orientationGate?.isPortraitBlocked);
    const gateGrace = !gateBlocked && Boolean(orientationGate?.isGraceActive);
    const modalPaused = Boolean(ui.isSettingsOpen?.());
    portraitPaused = gateBlocked || gateGrace || ui.isPortraitLocked?.();

    if (gateBlocked || modalPaused) {
      lastTime = now;
      accumulator = 0;
      input.consumeGlobalEdges();
      input.consumeStepEdges();
      levelManager.render();
      requestAnimationFrame(frame);
      return;
    }

    if (gateGrace) {
      const rawDt = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;
      accumulator += Math.min(rawDt, MAX_FRAME_DT);
      while (accumulator >= FIXED_DT && orientationGate?.isGraceActive) {
        orientationGate.stepGraceFrame();
        accumulator -= FIXED_DT;
      }
      portraitPaused = Boolean(orientationGate?.isGraceActive);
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
