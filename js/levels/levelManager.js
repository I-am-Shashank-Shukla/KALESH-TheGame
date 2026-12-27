import {
  FIXED_DT,
  GAME_STATE,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PHYSICS,
  REPLAY_LIMITS,
  TIMING,
} from '../config.js';
import {
  evaluateEntityHooks,
  evaluateHazards,
  rectsOverlap,
  stepPlayerPhysics,
  updatePlatforms,
} from '../physics.js';
import { Player } from '../player.js';
import {
  loadSaveData,
  onSaveReset,
  persistSaveData,
  recordCareerDeath,
  recordClueUsed,
  recordDailyClear,
  recordLevelCleared,
  recordLevelStarted,
} from '../storage.js';
import { chaosDirector } from '../systems/chaosDirector.js';
import { generateDailyGauntlet } from '../systems/dailyKalesh.js';
import { i18n } from '../systems/i18n.js';
import { playstyleProfiler, profiler } from '../systems/playstyleProfiler.js';
import { telemetry } from '../systems/telemetry.js';
import { themeDirector } from '../systems/themeDirector.js';
import { FLOOR_Y, tiles } from '../utils/tiles.js';
import { MERCY_PILL_RECT } from '../renderer.js';
import { TimerRegistry } from '../utils/timers.js';

export const LEVEL_SLOT_MAP = Object.freeze({
  sandbox: 0,
  free_trial: 1,
  gaddari: 2,
  sannata: 3,
  robot: 4,
  forward: 5,
  rotate: 6,
  pause: 7,
  fine_print: 8,
  bass_badla: 9,
  office_hours: 10,
  rage_quit: 11,
  say_cheese: 12,
  sharma_ji: 13,
  bhag_darwaza: 14,
  aadat_ka_aadhaar: 15,
  jump_ka_emi: 16,
  budget_khatam: 17,
  darwaza_bhadak_gaya: 18,
  chashma_laga_le: 19,
  chhod_de_bhai: 20,
  signal_gaya: 21,
  rang_badalta_duniya: 22,
  breaking_kalesh: 23,
  aawaz_aa_gayi: 24,
  chai_break: 25,
  chori_checker: 26,
  padosi_mouse: 27,
  tota_jyotish: 28,
  ab_tu_troll: 29,
  report_card: 30,
  phantom_save: 31,
  tomb_ladder: 32,
  eye_exam: 33,
  bahar_nikal: 34,
  nakal_kaagaz: 35,
  thief_trail: 36,
  time_moves: 37,
  mita_de: 38,
  hud_campfire: 39,
  long_shadow: 40,
  z_axis_scam: 41,
  fez_kalesh: 42,
  paper_tunnel: 43,
  origami_overmind: 44,
});

const DEFAULT_SLUG_BY_ID = new Map([
  [0, 'sandbox'],
  [1, 'free_trial'],
  [2, 'gaddari'],
  [3, 'sannata'],
  [4, 'robot'],
  [5, 'forward'],
  [6, 'rotate'],
  [7, 'pause'],
  [8, 'fine_print'],
  [9, 'bass_badla'],
  [10, 'office_hours'],
  [11, 'rage_quit'],
  [12, 'say_cheese'],
  [13, 'sharma_ji'],
  [14, 'bhag_darwaza'],
  [15, 'aadat_ka_aadhaar'],
  [16, 'jump_ka_emi'],
  [17, 'budget_khatam'],
  [18, 'darwaza_bhadak_gaya'],
  [19, 'chashma_laga_le'],
  [20, 'chhod_de_bhai'],
  [21, 'signal_gaya'],
  [22, 'rang_badalta_duniya'],
  [23, 'breaking_kalesh'],
  [24, 'aawaz_aa_gayi'],
  [25, 'chai_break'],
  [26, 'chori_checker'],
  [27, 'padosi_mouse'],
  [28, 'tota_jyotish'],
  [29, 'ab_tu_troll'],
  [30, 'report_card'],
  [31, 'phantom_save'],
  [32, 'tomb_ladder'],
  [33, 'eye_exam'],
  [34, 'bahar_nikal'],
  [35, 'nakal_kaagaz'],
  [36, 'thief_trail'],
  [37, 'time_moves'],
  [38, 'mita_de'],
  [39, 'hud_campfire'],
  [40, 'long_shadow'],
  [41, 'z_axis_scam'],
  [42, 'fez_kalesh'],
  [43, 'paper_tunnel'],
  [44, 'origami_overmind'],
]);

const RAGE_LADDER_SOUNDS = new Map([
  [3, 'eh_frustrated'],
  [5, 'dukh_khatam'],
  [6, 'takleef'],
  [8, 'khatam_tata'],
]);

const CHOKE_DISTANCE_PX = 90;
const IDLE_DISRESPECT_SECONDS = 8.0;
const TIMED_LEVEL_SLUGS = new Set(['forward', 'office_hours']);

export let BUILT_LEVEL_COUNT = Object.keys(LEVEL_SLOT_MAP).length;

export function formatLevelCode(slotIndex = 0) {
  return `LVL ${String(Math.max(0, Number(slotIndex) || 0) + 1).padStart(2, '0')}`;
}

function resolveLevelSlug(def, fallbackIndex = 0) {
  if (def.slug) return def.slug;
  if (DEFAULT_SLUG_BY_ID.has(def.id)) return DEFAULT_SLUG_BY_ID.get(def.id);
  return `level_${def.id ?? fallbackIndex}`;
}

function isModularLevel(def) {
  return Boolean(
    def &&
      (def.adapter ||
        typeof def.init === 'function' ||
        typeof def.update === 'function' ||
        typeof def.draw === 'function' ||
        typeof def.onRespawn === 'function')
  );
}

function cloneLevelData(def) {
  return {
    ...def,
    slug: resolveLevelSlug(def),
    spawn: { ...def.spawn },
    exit: def.exit ? { ...def.exit } : null,
    platforms: (def.platforms || []).map((p) => ({ ...p })),
    hazards: (def.hazards || []).map((h) => ({ ...h })),
    entities: (def.entities || []).map((e) => ({ ...e })),
    triggers: (def.triggers || []).map((t) => ({ ...t })),
    roasts: def.roasts ? [...def.roasts] : [],
  };
}

export class LevelManager {
  constructor({
    input,
    audio,
    renderer,
    ui,
    roastDirector = null,
    isBotMode = null,
    canRunAiDemo = null,
    onRequestAiDemo = null,
  }) {
    this.input = input;
    this.audio = audio;
    this.renderer = renderer;
    this.ui = ui;
    this.roastDirector = roastDirector;
    this.isBotMode = typeof isBotMode === 'function' ? isBotMode : () => false;
    this.canRunAiDemo = typeof canRunAiDemo === 'function' ? canRunAiDemo : () => false;
    this.onRequestAiDemo = typeof onRequestAiDemo === 'function' ? onRequestAiDemo : null;
    this.demoMode = false;

    this.levels = [];
    this.slugToIndex = new Map();
    this.activeIndex = 0;
    this.level = null;
    this.player = new Player();

    this.state = GAME_STATE.PLAYING;
    this.elapsed = 0;
    this.stateTimer = 0;
    this.deaths = 0;
    this.lastDeath = null;
    this.debugOverlay = false;
    this._rageMilestonesHit = new Set();

    // Deterministic frame-counted timers & timed narrator revert state
    this.timers = new TimerRegistry();
    this.dailyRun = null;
    this._baseNarratorText = 'Good luck. You will need it.';
    this._narratorRevertFrames = 0;

    // Reusable per-level-session Clue state (1.10)
    this.clueRevealed = false;
    this.clueHintOpen = false;

    // Dynamic 14-Frame Instant-Revenge Death & 3-Fade Scar State
    this.deathSpotlight = null;
    this.deathFrame = 0;
    this._deathCause = 'default';
    this._heldJumpAtDeath = false;
    this._heldLeftAtDeath = false;
    this._heldRightAtDeath = false;
    this.scarsBySlug = new Map();
    this.predictionsBroken = 0;
    this._countedTriggers = new Set();
    this._countedClearedHazards = new Set();
    this._countedChaosEvents = 0;

    // Audio-Synced Shame Replay buffers & state
    this.currentAttempt = [];
    this.failedAttempts = [];
    this.replayElapsed = 0;
    this.replayDuration = TIMING.SHAME_REPLAY_MIN_S;
    this.replaySafetyDuration = TIMING.SHAME_REPLAY_MIN_S;
    this.replayProgress = 0;
    this._shameAudioEnded = false;
    this._shameClickSkip = false;

    // Clear auto-advance safety & cancellation token
    this._clearToken = 0;
    this._clearElapsed = 0;
    this._clearSafetyDuration = 0;
    this._clearCanAutoAdvance = false;

    // Non-blocking Phase 3 comedy trackers
    this._idleSeconds = 0;
    this._idleQuipFired = false;
    this._tabRoastShownThisAttempt = false;
    this._fakeSkipDeclinedThisAttempt = false;

    this.playstyleProfiler = playstyleProfiler;
    this.playstyleProfiler.init({ loadSaveData, persistSaveData });
    this.profiler = profiler;
    this.profiler.bindSave({ loadSaveData, persistSaveData });
    this._attemptFrame = 0;
    this.chaosDirector = chaosDirector;
    this.themeDirector = themeDirector;
    onSaveReset(() => {
      this.playstyleProfiler.syncFromStorage();
      this.playstyleProfiler.resetAttempt({
        slug: this.level?.slug || '',
        isChapter2: this.activeIndex >= 15,
        finalizePrevious: false,
      });
      this._attemptFrame = 0;
      this.profiler.syncFromStorage();
      this.profiler.beginEncounter?.(this.level?.slug || '');
      this.profiler.beginAttempt({
        levelId: this.level?.slug || '',
        attempt: this.attempt,
      });
    });

    this.api = this._buildLevelApi();
    this.ctxAdapter = this._buildAdapterContext();

    if (typeof this.input.onStageClick === 'function') {
      this.input.onStageClick((coords, e) => {
        if (this.state === GAME_STATE.SHAME_REPLAY && this.replayElapsed >= 0.35) {
          this._shameClickSkip = true;
          return;
        }
        if (
          this.state === GAME_STATE.PLAYING &&
          !this.ui?.isTitleScreenVisible?.() &&
          !this.ui?.isDrawerOpen?.() &&
          !this.ui?.isPortraitLocked?.() &&
          !this.ui?.isSettingsOpen?.()
        ) {
          if (
            !this.demoMode &&
            coords &&
            this.profiler?.getMercyState?.()?.offerToggle &&
            coords.x >= MERCY_PILL_RECT.x &&
            coords.x <= MERCY_PILL_RECT.x + MERCY_PILL_RECT.w &&
            coords.y >= MERCY_PILL_RECT.y &&
            coords.y <= MERCY_PILL_RECT.y + MERCY_PILL_RECT.h
          ) {
            this.profiler.acceptMercy();
            this.audio.play('click');
            return;
          }
          if (this.chaosDirector?.handlePointerDown?.(coords, this.ctxAdapter)) {
            return;
          }
          if (typeof this.level?.onPointerDown === 'function') {
            this.level.onPointerDown(this.ctxAdapter, coords, e);
          }
        }
      });
    }
  }

  get attempt() {
    return this.deaths + 1;
  }

  getSlotForSlug(slug) {
    if (this.slugToIndex.has(slug)) {
      return this.slugToIndex.get(slug);
    }
    return LEVEL_SLOT_MAP[slug] ?? -1;
  }

  toggleDebugOverlay() {
    this.debugOverlay = !this.debugOverlay;
    return this.debugOverlay;
  }

  setDebugOverlay(enabled) {
    this.debugOverlay = Boolean(enabled);
  }

  isClueRevealed() {
    return this.clueRevealed;
  }

  isClueButtonVisible() {
    return typeof this.ui.isClueButtonVisible === 'function' && this.ui.isClueButtonVisible();
  }

  registerLevels(levelDefs) {
    // Place entries according to explicit slot or LEVEL_SLOT_MAP without overwriting colliding slots
    const ordered = [];
    const deferred = [];

    levelDefs.forEach((def, rawIdx) => {
      const slug = resolveLevelSlug(def, rawIdx);
      const tagged = def.slug === slug ? def : { ...def, slug };
      const requestedSlot = tagged.slot ?? LEVEL_SLOT_MAP[slug];
      if (typeof requestedSlot === 'number' && Number.isFinite(requestedSlot)) {
        const idx = Math.max(0, Math.round(requestedSlot));
        ordered.splice(Math.min(idx, ordered.length), 0, tagged);
      } else {
        deferred.push(tagged);
      }
    });

    this.levels = [...ordered, ...deferred];
    BUILT_LEVEL_COUNT = this.levels.length;
    this.slugToIndex.clear();
    this.levels.forEach((lvl, idx) => {
      const slug = resolveLevelSlug(lvl, idx);
      lvl.displayNumber = idx + 1;
      lvl.code = formatLevelCode(idx);
      if (slug === 'sandbox') {
        lvl.name = 'Warmup? Trust Me';
      }
      this.slugToIndex.set(slug, idx);
    });
    this.ui.populateLevels(this.levels, this.activeIndex);
  }

  loadBySlug(slug) {
    const idx = this.slugToIndex.get(slug);
    if (idx === undefined) {
      throw new Error(`Unknown level slug: "${slug}"`);
    }
    this.load(idx);
  }

  startDailyKalesh({ dateKey = null } = {}) {
    if (!this.levels?.length) return null;
    const gauntlet = generateDailyGauntlet(dateKey, this.levels);
    if (!gauntlet.levelIndices?.length) return null;
    this.dailyRun = {
      ...gauntlet,
      stageIdx: 0,
      totalDeaths: 0,
      totalTimeSec: 0,
      active: true,
    };
    this.load(gauntlet.levelIndices[0]);
    return this.dailyRun;
  }

  exitDailyKalesh() {
    this.dailyRun = null;
  }

  load(indexOrSlug, opts = {}) {
    const index =
      typeof indexOrSlug === 'string' ? this.slugToIndex.get(indexOrSlug) : indexOrSlug;
    if (typeof index !== 'number' || index < 0 || index >= this.levels.length) return;
    if (opts?.exitDaily) {
      this.dailyRun = null;
    }

    if (this.level) {
      if (!this.ui.isTitleScreenVisible?.() && !this.demoMode) {
        this.ui.triggerPaperWipe?.();
      }
      this.timers.clear();
      if (typeof this.level.onCleanup === 'function') {
        this.level.onCleanup(this.api);
      }
      if (typeof this.level.dispose === 'function') {
        this.level.dispose(this.ctxAdapter);
      }
    }

    this.activeIndex = index;
    const def = this.levels[index];
    this.level = cloneLevelData(def);

    this.deaths = 0;
    this.lastDeath = null;
    this.elapsed = 0;
    this.stateTimer = 0;
    this._rageMilestonesHit.clear();
    this.deathSpotlight = null;
    this.deathFrame = 0;
    this.predictionsBroken = 0;
    this._countedTriggers.clear();
    this._countedClearedHazards.clear();
    this._countedChaosEvents = 0;
    this.failedAttempts = [];
    this.currentAttempt = [];
    this.replayElapsed = 0;
    this.replayProgress = 0;
    this._shameAudioEnded = false;
    this._shameClickSkip = false;
    this._clearToken += 1;
    this._clearElapsed = 0;
    this._clearSkipShown = false;
    this._clearCanAutoAdvance = false;
    this._narratorRevertFrames = 0;
    this.clueRevealed = false;
    this.clueHintOpen = false;
    this._idleSeconds = 0;
    this._idleQuipFired = false;
    this._tabRoastShownThisAttempt = false;
    this._fakeSkipDeclinedThisAttempt = false;
    this.ui.hideTitleScreen?.();
    this.ui.setDrawerOpen?.(false);
    this.ui.setRoastPopoverOpen?.(false);
    this.ui.hideSkipButton?.();
    this.ui.setFakeSkipPillVisible?.(false);
    if (!this.demoMode && !this.dailyRun) {
      recordLevelStarted(this.activeIndex, this.levels.length);
      telemetry.recordStart(this.level.slug);
    } else if (!this.demoMode) {
      telemetry.recordStart(this.level.slug);
    }

    this.state = GAME_STATE.PLAYING;
    this.player.clearParticles();
    this.player.setRageLevel(0);
    this.player.reset(this.level.spawn.x, this.level.spawn.y);

    this.input.setInputDelay(0);
    this.input.setInputDelayFrames?.(0);
    this.input.setJumpLocked(false);
    this.audio.stopLongMemeStings?.();
    this.audio.stopMeme();
    this.audio.stopTheme();
    this.audio.resetChannelGains?.();
    if (typeof this.ui.clearLevelUi === 'function') {
      this.ui.clearLevelUi();
    } else {
      this.ui.clearTraps();
    }
    this.ui.hideClearBanner();
    this.ui.setShameReplayVisible(false);

    const baseIntro = i18n.getLevelField(
      this.level.slug,
      'narratorIntro',
      this.level.narratorIntro || 'Good luck. You will need it.'
    );
    const intro = this.dailyRun
      ? `[DAILY ${this.dailyRun.stageIdx + 1}/${this.dailyRun.levelIndices.length} · ${i18n.pick(
          this.dailyRun.modifierLabelEn,
          this.dailyRun.modifierLabelHi
        )}] ${baseIntro}`
      : baseIntro;
    this._baseNarratorText = intro;
    this.ui.setHudMode({
      detached: false,
      flipped: false,
      hidden: false,
      narratorText: intro,
    });
    if (this.activeIndex >= 26) {
      this.player?.triggerNarratorGlance?.(1.6);
    }
    this.ui.setLevelCode(this.level.code, this.activeIndex, this.levels.length);
    this.ui.setTimer?.(0);
    this.ui.setDeaths(0);
    this.ui.populateLevels(this.levels, this.activeIndex);
    this.renderer.clearRoastBubble();
    if (typeof this.renderer.resetCameraInstant === 'function') {
      this.renderer.resetCameraInstant();
    }

    this.chaosDirector.disarm(this.ctxAdapter);
    this.themeDirector.reset();
    this.playstyleProfiler.syncFromStorage();
    this.playstyleProfiler.resetAttempt({
      slug: this.level.slug,
      isChapter2: this.activeIndex >= 15,
      finalizePrevious: false,
    });
    this._attemptFrame = 0;
    this.profiler.syncFromStorage();
    this.profiler.beginEncounter?.(this.level.slug);
    this.profiler.beginAttempt({
      levelId: this.level.slug,
      attempt: this.attempt,
    });
    this.roastDirector?.setActiveChapter?.(this.activeIndex);

    if (typeof this.level.init === 'function') {
      this.level.init(this.ctxAdapter);
    }
    if (typeof this.level.onLoad === 'function') {
      this.level.onLoad(this.api);
    }
    this.ui.setAction3dButton?.(this.level?.action3dMode || 'none');
    this._syncClueUi();
    this.audio.play('chalo');
  }

  reset(fullReset = false) {
    if (fullReset) {
      this.profiler.onUiClick('restart');
    if (this.state === GAME_STATE.PLAYING) {
      this.profiler.endAttempt('restart');
    }
    this.load(this.activeIndex);
      return;
    }

    this.timers.clear();
    this._narratorRevertFrames = 0;
    if (this.level && typeof this.level.onCleanup === 'function') {
      this.level.onCleanup(this.api);
    }

    const def = this.levels[this.activeIndex];
    this.level = cloneLevelData(def);
    this.elapsed = 0;
    this.stateTimer = 0;
    this.deathSpotlight = null;
    this.deathFrame = 0;
    this.predictionsBroken = 0;
    this._countedTriggers.clear();
    this._countedClearedHazards.clear();
    this._countedChaosEvents = 0;
    this.currentAttempt = [];
    this.state = GAME_STATE.PLAYING;

    this.player.setRageLevel(this.deaths);
    this.player.reset(this.level.spawn.x, this.level.spawn.y);
    this.ui.setTimer?.(0);
    this._idleSeconds = 0;
    this._idleQuipFired = false;
    this._tabRoastShownThisAttempt = false;
    this._fakeSkipDeclinedThisAttempt = false;

    this.input.setInputDelay(0);
    this.input.setInputDelayFrames?.(0);
    this.input.setJumpLocked(false);
    this.ui.clearTraps();
    this.ui.hideSkipButton?.();
    this.ui.setShameReplayVisible(false);
    this.ui.setDeathSharePillVisible?.(this.deaths >= 10);
    this.ui.setFakeSkipPillVisible?.(this.deaths >= 12);
    this.renderer.clearRoastBubble();
    if (typeof this.renderer.resetCameraInstant === 'function') {
      this.renderer.resetCameraInstant();
    }

    const wasManualRestart = this.state === GAME_STATE.PLAYING && this.elapsed > 0;
    this.chaosDirector.disarm(this.ctxAdapter);
    this.themeDirector.reset();
    this.playstyleProfiler.resetAttempt({
      slug: this.level?.slug || '',
      isChapter2: this.activeIndex >= 15,
      finalizePrevious: wasManualRestart,
    });
    this._attemptFrame = 0;
    this.profiler.beginAttempt({
      levelId: this.level?.slug || '',
      attempt: this.attempt,
    });

    if (typeof this.level.onRespawn === 'function') {
      this.level.onRespawn(this.ctxAdapter);
    }
    if (typeof this.level.onReset === 'function') {
      this.level.onReset(this.api);
    }
    this.ui.setAction3dButton?.(this.level?.action3dMode || 'none');
    if (this.chaosDirector.armed) {
      this.chaosDirector.notifyRespawn(this.ctxAdapter);
    }
    this._syncClueUi();
  }

  getEffectiveRespawnFrames() {
    const custom =
      typeof this.level?.getRespawnDelayFrames === 'function'
        ? this.level.getRespawnDelayFrames()
        : this.level?.respawnDelayFrames;
    const numeric = Number(custom) || 0;
    return Math.max(TIMING.DEATH_TOTAL_FRAMES, numeric);
  }

  canSkipDeathSpotlight() {
    const targetFrames = this.getEffectiveRespawnFrames();
    if (targetFrames > TIMING.DEATH_TOTAL_FRAMES) return false;
    return Boolean(
      (this.state === GAME_STATE.HIT_STOP || this.state === GAME_STATE.RESPAWNING) &&
      this.deathFrame >= TIMING.DEATH_RETRY_MIN_FRAME
    );
  }

  skipDeathSpotlight() {
    if (this.state !== GAME_STATE.HIT_STOP && this.state !== GAME_STATE.RESPAWNING) {
      return false;
    }
    this.ui.hideSkipButton?.();
    this.input.suppressJumpUntilRelease?.();
    this.audio.play('phys_respawn');
    this.reset(false);
    return true;
  }

  skipShameReplay() {
    if (this.state !== GAME_STATE.SHAME_REPLAY) return false;
    this._shameClickSkip = false;
    this.audio.fadeOut?.('theme', 120);
    this.ui.hideSkipButton?.();
    this.input.suppressSpaceJumpUntilRelease?.();
    this._finishLevelClear();
    return true;
  }

  skipClearAndAdvance() {
    if (this.state !== GAME_STATE.LEVEL_CLEAR) return false;
    this.audio.fadeOut?.('theme', 120);
    this.ui.hideSkipButton?.();
    this.input.suppressSpaceJumpUntilRelease?.();
    if (this.activeIndex < this.levels.length - 1) {
      this._autoAdvanceNextLevel();
    } else {
      this._clearCanAutoAdvance = false;
    }
    return true;
  }

  handleSkipInput() {
    if (this.state === GAME_STATE.HIT_STOP || this.state === GAME_STATE.RESPAWNING) {
      if (this.canSkipDeathSpotlight()) {
        return this.skipDeathSpotlight();
      }
      return false;
    }
    if (this.state === GAME_STATE.SHAME_REPLAY) {
      if (this.replayElapsed >= TIMING.SHAME_SKIP_DELAY_S) {
        return this.skipShameReplay();
      }
      return false;
    }
    if (this.state === GAME_STATE.LEVEL_CLEAR) {
      if (this._clearElapsed >= TIMING.CLEAR_SKIP_DELAY_S) {
        return this.skipClearAndAdvance();
      }
      return false;
    }
    return false;
  }

  handleRestartInput() {
    if (this.state === GAME_STATE.HIT_STOP || this.state === GAME_STATE.RESPAWNING) {
      if (this.canSkipDeathSpotlight()) {
        this.skipDeathSpotlight();
      }
      // Short clips (<= 1.8s) and first 0.65s stay clean and unskippable
      return;
    }

    if (
      this.state === GAME_STATE.PLAYING &&
      typeof this.level?.onRestartInput === 'function' &&
      this.level.onRestartInput(this.ctxAdapter) === true
    ) {
      return;
    }

    this.profiler.onUiClick('restart');
    if (this.state === GAME_STATE.PLAYING) {
      this.profiler.endAttempt('restart');
    }
    this.load(this.activeIndex);
  }

  update(dt) {
    if (!this.level) return;

    this.renderer.update(dt, { player: this.player, gameState: this.state });
    this.themeDirector?.update?.(dt);

    this.ui.setPausedModalState?.(this.state === GAME_STATE.PAUSED);

    switch (this.state) {
      case GAME_STATE.PLAYING:
        this._updatePlaying(dt);
        break;

      case GAME_STATE.HIT_STOP:
        this.deathFrame += 1;
        this.player.advanceDeathFrame?.();
        if (this.deathSpotlight) {
          this.deathSpotlight.elapsed += dt;
        }
        this.stateTimer -= dt;
        if (this.deathFrame >= TIMING.DEATH_HITSTOP_FRAMES || this.stateTimer <= 0) {
          this.state = GAME_STATE.RESPAWNING;
        }
        break;

      case GAME_STATE.RESPAWNING:
        this._updateDeathSpotlight(dt);
        break;

      case GAME_STATE.SHAME_REPLAY:
        this._updateShameReplay(dt);
        break;

      case GAME_STATE.LEVEL_CLEAR:
        this.player.updateVisuals(dt);
        this._clearElapsed += dt;
        this.ui.hideSkipButton?.();
        if (this._clearCanAutoAdvance && this._clearElapsed >= this._clearSafetyDuration) {
          this._autoAdvanceNextLevel();
        }
        break;

      case GAME_STATE.PAUSED:
        this.ui.hideSkipButton?.();
        this.player.updateVisuals(dt);
        break;

      default:
        break;
    }
  }

  _updateDeathSpotlight(dt) {
    const sp = this.deathSpotlight;
    this.deathFrame += 1;
    this.player.advanceDeathFrame?.();
    if (sp) {
      sp.elapsed += dt;
    }
    this.player.updateVisuals(dt);

    // Clear stale held flags from before death once player releases them
    if (!this.input.jumpHeld) this._heldJumpAtDeath = false;
    if (!this.input.left) this._heldLeftAtDeath = false;
    if (!this.input.right) this._heldRightAtDeath = false;

    const targetRespawnFrames = this.getEffectiveRespawnFrames();
    const canEarlySkip = targetRespawnFrames <= TIMING.DEATH_TOTAL_FRAMES;

    // Enable intentional retry input from Frame 3 onward (never auto-trigger on held dead jump)
    if (!this.demoMode && canEarlySkip && this.deathFrame >= TIMING.DEATH_RETRY_MIN_FRAME) {
      const freshJumpRetry =
        this.input.jumpJustPressed || (this.input.jumpHeld && !this._heldJumpAtDeath);
      const freshMoveRetry =
        this.input.leftJustPressed ||
        this.input.rightJustPressed ||
        (this.input.left && !this._heldLeftAtDeath) ||
        (this.input.right && !this._heldRightAtDeath);

      if (freshJumpRetry || freshMoveRetry) {
        if (this.input.jumpHeld || this._heldJumpAtDeath) {
          this.input.suppressJumpUntilRelease?.();
        }
        this.ui.hideSkipButton?.();
        this.audio.play('phys_respawn');
        this.reset(false);
        return;
      }
    }

    // Never wait for meme audio: wait until effective respawn frame ceiling (14f normal, 180f if RESTART burned)
    if (this.deathFrame >= targetRespawnFrames) {
      if (this.input.jumpHeld || this._heldJumpAtDeath) {
        this.input.suppressJumpUntilRelease?.();
      }
      this.ui.hideSkipButton?.();
      this.audio.play('phys_respawn');
      this.reset(false);
    }
  }

  _updateShameReplay(dt) {
    this.player.updateVisuals(dt);
    this.replayElapsed += dt;
    this.replayProgress =
      this.replayDuration > 0
        ? Math.min(1, this.replayElapsed / this.replayDuration)
        : 1;

    if (!this._shameSkipShown && this.replayElapsed >= TIMING.SHAME_SKIP_DELAY_S) {
      this._shameSkipShown = true;
      this.ui.showSkipButton?.({
        label: 'SKIP ⏭',
        keyTag: 'SPACE',
        onSkip: () => this.skipShameReplay(),
      });
    }

    if (this.replayElapsed >= TIMING.SHAME_SKIP_DELAY_S && this._shameClickSkip) {
      this.skipShameReplay();
      return;
    }

    if (this._shameAudioEnded || this.replayElapsed >= this.replaySafetyDuration) {
      this.ui.hideSkipButton?.();
      this._finishLevelClear();
    }
  }

  render() {
    let ghosts = [];
    if (this.state === GAME_STATE.SHAME_REPLAY && this.failedAttempts.length > 0) {
      const validAttempts = this.failedAttempts.filter((a) => a.length > 0);
      const maxFrames = validAttempts.length
        ? Math.max(...validAttempts.map((a) => a.length))
        : 1;
      const globalCursor = Math.floor(this.replayProgress * Math.max(0, maxFrames - 1));

      ghosts = validAttempts.map((attempt) => {
        const idx = Math.min(attempt.length - 1, globalCursor);
        const frame = attempt[idx];
        return {
          x: frame.x,
          y: frame.y,
          w: PHYSICS.PLAYER_WIDTH,
          h: PHYSICS.PLAYER_HEIGHT,
          facing: frame.facing,
          scaleX: frame.scaleX,
          scaleY: frame.scaleY,
        };
      });
    }

    this.renderer.render({
      state: this.state,
      level: this.level,
      player: this.player,
      ghosts,
      scars: !this.demoMode && this.level?.slug ? this.scarsBySlug.get(this.level.slug) || [] : [],
      api: this.api,
      ctxAdapter: this.ctxAdapter,
      debug: this.debugOverlay,
      attempt: this.attempt,
      attemptFrame: this._attemptFrame,
      timers: this.timers.getActive(),
      chaosDirector: this.chaosDirector,
      themeDirector: this.themeDirector,
      profiler: !this.demoMode ? this.profiler : null,
    });
  }

  _updatePlaying(dt) {
    this.elapsed += dt;
    this.ui.setTimer?.(this.elapsed);

    if (this._narratorRevertFrames > 0) {
      this._narratorRevertFrames -= 1;
      if (this._narratorRevertFrames === 0) {
        this.ui.setNarrator(this._baseNarratorText);
      }
    }

    this.timers.step(1);
    this.chaosDirector.update(dt, this.ctxAdapter);
    updatePlatforms(this.level.platforms, dt, this.elapsed);

    const frameIdx = this._attemptFrame;
    this.profiler.onFrame(frameIdx, {
      keys: {
        left: Boolean(this.input.left),
        right: Boolean(this.input.right),
        jump: Boolean(this.input.jumpHeld),
        jumpJustPressed: Boolean(this.input.jumpJustPressed),
        jumpJustReleased: Boolean(this.input.jumpJustReleased),
      },
      hero: this.player,
      grounded: Boolean(this.player.grounded),
      vx: this.player.vx,
      vy: this.player.vy,
      xNorm: Math.max(0, Math.min(1, (this.player.x + this.player.w * 0.5) / LOGICAL_WIDTH)),
    });
    if (this.input.jumpJustPressed) {
      this.profiler.onJumpPress(frameIdx, {
        grounded: Boolean(this.player.grounded || this.player.coyoteTimer > 0),
        useful: this._isJumpUsefulNearPlayer(),
      });
    }
    if (this.input.jumpJustReleased) {
      this.profiler.onJumpRelease(frameIdx);
    }

    if (typeof this.level.update === 'function') {
      this.level.update(this.ctxAdapter, dt);
    }
    if (typeof this.level.onUpdate === 'function') {
      this.level.onUpdate(dt, this.api);
    }

    this._updateIdleDisrespect(dt);

    const wasGroundedBeforeStep = Boolean(this.player.grounded);
    const { fellOut } = stepPlayerPhysics(
      this.player,
      this.input,
      this.level.platforms,
      dt,
      () => {
        this.player.onJump();
        this.audio.play('phys_jump');
      },
      (impactVy) => {
        this.player.onLand(impactVy);
        if (impactVy >= 380) {
          this.audio.play('phys_land_heavy');
          this.renderer.triggerImpactPunch?.(2, 3);
        } else {
          this.audio.play('phys_land_soft');
        }
      },
      this.level.hazards
    );
    if (this.state === GAME_STATE.PLAYING && !wasGroundedBeforeStep && this.player.grounded) {
      const plat = this.player.standingPlatform;
      const centerX = this.player.x + this.player.w * 0.5;
      const offsetU =
        plat && plat.w > 0
          ? Math.max(0, Math.min(1, (centerX - plat.x) / plat.w))
          : 0.5;
      this.profiler.onLanding(frameIdx, {
        x: centerX,
        platformId: plat?.id ?? null,
        offsetU,
      });
    }

    this.playstyleProfiler.tick(this.player, this.input, dt, {
      platforms: this.level?.platforms || [],
    });
    this._attemptFrame += 1;

    if (this.level.entities?.length) {
      evaluateEntityHooks(this.player, this.level.entities, this.api);
    }
    if (this.level.triggers?.length) {
      evaluateEntityHooks(this.player, this.level.triggers, this.api);
      for (const trig of this.level.triggers) {
        if (trig?.triggered && !this._countedTriggers.has(trig)) {
          this._countedTriggers.add(trig);
          this.predictionsBroken += 1;
        }
      }
    }

    // Track predictions broken via chaosDirector events survived, cleared hazards, & dissolved death scars
    const chaosLogLen = this.chaosDirector?.getLog?.()?.length || 0;
    if (chaosLogLen > this._countedChaosEvents) {
      this._countedChaosEvents = chaosLogLen;
      this.predictionsBroken += 1;
    }
    for (let hi = 0; hi < (this.level.hazards || []).length; hi++) {
      const h = this.level.hazards[hi];
      if (!h || h.disabled || this._countedClearedHazards.has(h)) continue;
      if (this.player.x > h.x + h.w + 20) {
        this._countedClearedHazards.add(h);
        this.predictionsBroken += 1;
      }
    }
    if (!this.demoMode && this.level?.slug) {
      const scars = this.scarsBySlug.get(this.level.slug);
      if (scars && scars.length > 0) {
        for (let i = scars.length - 1; i >= 0; i--) {
          const sc = scars[i];
          if (!sc.dissolving && this.player.x > sc.x + 24) {
            sc.dissolving = true;
            sc.dissolveProgress = 0;
            this.predictionsBroken += 1;
          } else if (sc.dissolving) {
            sc.dissolveProgress += dt * 2.2;
            if (sc.dissolveProgress >= 1) {
              scars.splice(i, 1);
            }
          }
        }
      }
    }

    const { hitHazard, panicFactor } = evaluateHazards(
      this.player,
      this.level.hazards
    );
    this.player.panicFactor = panicFactor;
    this.player.updateVisuals(dt);

    // Record frame for Shame Replay
    if (this.currentAttempt.length < REPLAY_LIMITS.MAX_FRAMES_PER_ATTEMPT) {
      this.currentAttempt.push({
        x: this.player.x,
        y: this.player.y,
        facing: this.player.facing,
        scaleX: this.player.scaleX,
        scaleY: this.player.scaleY,
      });
    }

    if (hitHazard) {
      const roast = hitHazard.roast || this._pickRoast();
      const soundKey = hitHazard.sound || 'bonk';
      const reason = hitHazard.reason || hitHazard.sound || 'hazard';
      this.triggerDeath(roast, soundKey, { reason, cause: 'hazard', hazard: hitHazard });
      return;
    }

    if (fellOut) {
      this.triggerDeath('Gravity: 1. You: 0.', 'faaah', { reason: 'pit', cause: 'pit' });
      return;
    }

    if (this.level.exit && !this.level.exit.disabled && rectsOverlap(this.player, this.level.exit)) {
      if (typeof this.level.onExit === 'function') {
        const allowClear = isModularLevel(this.level)
          ? this.level.onExit(this.ctxAdapter)
          : this.level.onExit(this.api);
        if (allowClear === false) return;
      }
      this.triggerWin();
    }
  }

  _classifyDeathCause(reason = '', meta = {}) {
    if (meta?.cause === 'pit') return 'pit';
    const r = String(reason || '').toLowerCase();
    const hType = String(meta?.hazard?.type || '').toLowerCase();
    if (/crusher|stamp|wall|chappal|plagiarism|gamla|cooker|bill|erase|slap|thwack/.test(r)) {
      return 'crusher';
    }
    if (/cursor|mouse|restart|delete|timeout|virus|popup|captcha|bsod/.test(r)) {
      return 'cursor';
    }
    if (/pit|fall|gravity|oil/.test(r)) {
      return 'pit';
    }
    if (hType === 'spikes' || /spike|thorn|laser|blade|scissors|chop/.test(r)) {
      return 'spike';
    }
    return 'default';
  }

  _recordDeathScar(cause) {
    if (this.demoMode || !this.level?.slug) return;
    const slug = this.level.slug;
    const list = this.scarsBySlug.get(slug) || [];
    list.unshift({
      x: Math.max(16, Math.min(LOGICAL_WIDTH - 16, this.player.x + this.player.w * 0.5)),
      y: Math.max(36, Math.min(FLOOR_Y - 8, this.player.y + this.player.h * 0.5)),
      cause,
      facing: this.player.facing,
      dissolving: false,
      dissolveProgress: 0,
    });
    if (list.length > 3) {
      list.length = 3;
    }
    this.scarsBySlug.set(slug, list);
  }

  triggerDeath(roast, soundKey = 'bonk', meta = {}) {
    if (this.state !== GAME_STATE.PLAYING) return;

    let reason =
      typeof meta === 'string'
        ? meta
        : meta?.reason || soundKey || 'death';

    let continuePlayingKey = null;
    if (typeof this.level.onDeath === 'function') {
      const custom = isModularLevel(this.level)
        ? this.level.onDeath(this.ctxAdapter, { roast, soundKey, reason })
        : this.level.onDeath({ roast, soundKey, reason }, this.api);
      if (custom?.roast) roast = custom.roast;
      if (custom && 'soundKey' in custom) soundKey = custom.soundKey;
      if (custom?.reason) reason = custom.reason;
      if (custom?.continuePlayingKey) continuePlayingKey = custom.continuePlayingKey;
    }

    if (this.currentAttempt.length > 0) {
      if (this.failedAttempts.length >= REPLAY_LIMITS.MAX_ATTEMPTS) {
        this.failedAttempts.splice(1, 1);
      }
      this.failedAttempts.push(this.currentAttempt);
      this.currentAttempt = [];
    }

    const cause = this._classifyDeathCause(reason, meta);
    this._recordDeathScar(cause);

    this.deaths += 1;
    if (!this.demoMode) {
      recordCareerDeath(this.level?.slug);
      telemetry.recordDeath(this.level?.slug, reason);
    }
    this.playstyleProfiler.recordDeath((this.player.x + this.player.w * 0.5) / 32, reason);
    this.profiler.onDeath(reason, {
      x: this.player.x + this.player.w * 0.5,
      y: this.player.y + this.player.h * 0.5,
      f: this._attemptFrame,
    });
    this.profiler.endAttempt('death');
    this.chaosDirector.disarm(this.ctxAdapter);
    this.lastDeath = {
      roast,
      soundKey,
      reason,
      cause,
      deaths: this.deaths,
      attempt: this.attempt,
    };
    this.player.setRageLevel(this.deaths);
    this.ui.setDeaths(this.deaths);
    this.ui.syncCareerUi?.();
    this.player.startDeathAnimation(cause);
    this.renderer.triggerImpactPunch?.(2, 3);
    this.renderer.triggerShake(4.5, 0.12);

    // Synchronous Frame-0 crisp dry ink-crack physical impact SFX
    this.audio.play('phys_ink_crack');

    const action = this._resolveDeathAction(soundKey, continuePlayingKey);
    const isMuted = Boolean(this.audio.muted);

    // Layer meme sting cleanly 120ms after physical crack (with one-voice comedy throttle, zero blocking!)
    if (!isMuted && action.mode === 'play' && action.key) {
      const ch =
        typeof this.audio.getChannelForKey === 'function'
          ? this.audio.getChannelForKey(action.key)
          : 'sfx';
      if (ch === 'meme') {
        if (typeof this.audio.scheduleMeme === 'function') {
          this.audio.scheduleMeme(action.key, { delayMs: 120, priority: action.isChoke });
        } else {
          this.audio.play(action.key);
        }
      } else {
        this.audio.play(action.key);
      }
    }

    this.deathSpotlight = {
      elapsed: 0,
      minHold: TIMING.DEATH_MIN_HOLD_S,
      audioEnded: true,
      safetyDuration: TIMING.DEATH_MIN_HOLD_S,
      canSkip: false,
      skipPromptShown: false,
      isChoke: action.isChoke,
      key: action.key,
    };

    // Guard against held jump/movement from dead attempt firing frame 0 on intentional retry or respawn
    this._heldJumpAtDeath = Boolean(this.input.jumpHeld);
    this._heldLeftAtDeath = Boolean(this.input.left);
    this._heldRightAtDeath = Boolean(this.input.right);
    this.deathFrame = 0;
    this.state = GAME_STATE.HIT_STOP;
    this.stateTimer = TIMING.HIT_STOP_S;
  }

  _resolveDeathAction(levelSoundKey, continuePlayingKey) {
    // 1. Global Rage-Streak Escalation (deaths #3, #5, #8 in current level)
    const milestoneKey = RAGE_LADDER_SOUNDS.get(this.deaths);
    if (milestoneKey && !this._rageMilestonesHit.has(this.deaths)) {
      this._rageMilestonesHit.add(this.deaths);
      return { mode: 'play', key: milestoneKey, isChoke: false };
    }

    // 2. Global Choke Detector (<= 90px horizontally from an unlocked Exit Door)
    if (this._isChokeNearExit()) {
      return { mode: 'play', key: 'sad_violin', isChoke: true };
    }

    // 3. Preserve ongoing meme screams (Level 2 chicken_scream, Level 1 emotional_damage)
    if (
      continuePlayingKey &&
      typeof this.audio.isPlaying === 'function' &&
      this.audio.isPlaying('meme', continuePlayingKey)
    ) {
      return { mode: 'continue', key: continuePlayingKey, isChoke: false };
    }
    if (
      levelSoundKey === 'emotional_damage' &&
      typeof this.audio.isPlaying === 'function' &&
      this.audio.isPlaying('meme', 'emotional_damage')
    ) {
      return { mode: 'continue', key: 'emotional_damage', isChoke: false };
    }

    // 4. Level / hazard-specific sound
    return { mode: 'play', key: levelSoundKey || 'bonk', isChoke: false };
  }

  _isChokeNearExit() {
    const exit = this.level?.exit;
    if (!exit || exit.disabled || exit.hidden || exit.fake) {
      return false;
    }
    const p = this.player;
    const horizDist = Math.max(
      0,
      exit.x - (p.x + p.w),
      p.x - (exit.x + exit.w)
    );
    return horizDist <= CHOKE_DISTANCE_PX;
  }

  setDemoMode(active) {
    this.demoMode = Boolean(active);
    this.profiler?.setPersistEnabled?.(!this.demoMode);
  }

  _isJumpUsefulNearPlayer() {
    const margin = 2.5 * 32;
    const p = this.player;
    const leftX = p.x - margin;
    const rightX = p.x + p.w + margin;
    const feetY = p.y + p.h;
    const topY = p.y;
    const spanX = (box) => box && box.x + box.w >= leftX && box.x <= rightX;

    for (const h of this.level?.hazards || []) {
      if (!h || h.disabled) continue;
      if (spanX(h) && h.y + h.h >= topY - 120 && h.y <= feetY + 48) return true;
    }

    const platforms = this.level?.platforms || [];
    for (const pl of platforms) {
      if (!pl || pl.broken || pl === p.standingPlatform) continue;
      if (spanX(pl) && pl.y < feetY - 8 && pl.y >= feetY - 150) return true;
    }

    for (const ent of this.level?.entities || []) {
      if (!ent || ent.disabled) continue;
      if (spanX(ent) && ent.y + ent.h >= topY - 120 && ent.y <= feetY + 48) return true;
    }

    const ex = this.level?.exit;
    if (ex && !ex.disabled && !ex.hidden && spanX(ex) && ex.y + ex.h < feetY - 8) {
      return true;
    }

    const sp = p.standingPlatform;
    if (sp) {
      const hasAbut = (xStart, xEnd) =>
        platforms.some(
          (o) =>
            o &&
            !o.broken &&
            o !== sp &&
            Math.abs(o.y - sp.y) <= 12 &&
            o.x <= xEnd &&
            o.x + o.w >= xStart
        );
      if (sp.x + sp.w < LOGICAL_WIDTH - 4 && sp.x + sp.w <= rightX && !hasAbut(sp.x + sp.w, sp.x + sp.w + 10)) {
        return true;
      }
      if (sp.x > 4 && sp.x >= leftX && !hasAbut(sp.x - 10, sp.x)) {
        return true;
      }
    }
    return false;
  }

  triggerWin({ fake = false } = {}) {
    if (fake) {
      this.audio.play('fake_win');
      return;
    }
    if (this.state !== GAME_STATE.PLAYING) return;

    this.timers.clear();
    this.chaosDirector.disarm(this.ctxAdapter);
    this.profiler.onExit(this._attemptFrame);
    this.profiler.endAttempt('win');
    if (!this.demoMode) {
      this.playstyleProfiler.recordWin();
    }
    this.clueRevealed = false;
    this.clueHintOpen = false;
    this.ui.hideClueButton?.();
    this.ui.hideClueHint?.();
    this.ui.setFakeSkipPillVisible?.(false);
    this.ui.clearTraps();
    this.audio.stopMeme();
    this.audio.stopTheme();
    this.audio.resetChannelGains?.();
    this.input.clearAll();
    if (typeof this.renderer.resetCameraInstant === 'function') {
      this.renderer.resetCameraInstant();
    }

    if (!this.demoMode && typeof window.confetti === 'function') {
      window.confetti({
        particleCount: 95,
        spread: 75,
        origin: { y: 0.62 },
      });
    }

    const validAttempts = this.failedAttempts.filter((a) => a.length > 0);
    const hasGhosts = !this.demoMode && this.deaths > 0 && validAttempts.length > 0;
    const maxFrames = hasGhosts
      ? Math.max(...validAttempts.map((a) => a.length))
      : 0;

    if (hasGhosts) {
      this.state = GAME_STATE.SHAME_REPLAY;
      this.replayElapsed = 0;
      this.replayProgress = 0;
      this._shameAudioEnded = false;
      this._shameClickSkip = false;
      this._shameSkipShown = false;
      this.ui.setShameReplayVisible(true);
      this.ui.setNarrator(
        i18n.getLevelField(
          this.level.slug,
          'narratorShame',
          this.level.narratorShame || 'Behold: every terrible choice you just made.'
        )
      );

      if (this.audio.muted) {
        const playbackS = maxFrames / (60 * TIMING.SHAME_REPLAY_SPEED);
        this.replayDuration = Math.max(TIMING.SHAME_REPLAY_MIN_S, playbackS);
        this.replaySafetyDuration = this.replayDuration;
      } else {
        const playRes = this.audio.play('curb_credits', {
          channel: 'theme',
          loop: false,
          onEnded: () => {
            if (this.state === GAME_STATE.SHAME_REPLAY) {
              this._shameAudioEnded = true;
            }
          },
        });
        const clipDur =
          playRes?.duration ||
          (typeof this.audio.getDuration === 'function'
            ? this.audio.getDuration('curb_credits')
            : 10.0);
        this.replayDuration = Math.max(TIMING.SHAME_REPLAY_MIN_S, clipDur);
        this.replaySafetyDuration = playRes?.started
          ? this.replayDuration + TIMING.SHAME_REPLAY_SAFETY_PAD_S
          : Math.max(TIMING.SHAME_REPLAY_MIN_S, maxFrames / (60 * TIMING.SHAME_REPLAY_SPEED));
      }
      return;
    }

    // Zero deaths -> show clear banner + play full fanfare right away
    this.ui.setNarrator(
      i18n.getLevelField(
        this.level.slug,
        'narratorZeroDeath',
        this.level.narratorZeroDeath || 'Zero deaths? Suspicious. Enjoy the confetti anyway.'
      )
    );
    this._finishLevelClear();
  }

  _finishLevelClear() {
    this.state = GAME_STATE.LEVEL_CLEAR;
    this.ui.setShameReplayVisible(false);
    this.ui.setDeathSharePillVisible?.(false);
    this.audio.stopMeme();
    if (this.demoMode) {
      return;
    }

    const isDailyMode = Boolean(this.dailyRun);
    if (!isDailyMode) {
      recordLevelCleared(this.level, this.activeIndex, this.deaths, this.levels.length, {
        elapsedSec: this.elapsed,
        predictionsBroken: this.predictionsBroken,
      });
    }
    telemetry.recordClear(this.level?.slug, this.elapsed);
    this.ui.syncCareerUi?.();

    const clearToken = ++this._clearToken;
    const isGrandFinale = !isDailyMode && (this.level?.slug === 'origami_overmind' || this.activeIndex === this.levels.length - 1);
    const hasNext = isDailyMode
      ? this.dailyRun.stageIdx < this.dailyRun.levelIndices.length - 1
      : this.activeIndex < this.levels.length - 1;
    const isSeason1Finale = !isDailyMode && this.level?.slug === 'bhag_darwaza';
    const clearTrack = this.deaths <= 1 ? 'alag_level' : 'win_gta';

    this._clearElapsed = 0;
    this._clearSkipShown = false;
    this._clearCanAutoAdvance = false;

    if (!this.audio.muted) {
      const playRes = this.audio.play(clearTrack, {
        channel: 'theme',
        loop: false,
        onEnded: () => {
          this.ui.hideSkipButton?.();
          if (hasNext && !isSeason1Finale && !isGrandFinale && !isDailyMode && this._clearToken === clearToken && this.state === GAME_STATE.LEVEL_CLEAR) {
            this._autoAdvanceNextLevel();
          }
        },
      });
      if (hasNext && !isSeason1Finale && !isGrandFinale && !isDailyMode && playRes?.started) {
        const clipDur =
          playRes.duration ||
          (typeof this.audio.getDuration === 'function' ? this.audio.getDuration(clearTrack) : 2.0);
        this._clearCanAutoAdvance = true;
        this._clearSafetyDuration = clipDur + TIMING.SHAME_REPLAY_SAFETY_PAD_S;
      }
    }

    if (isDailyMode) {
      this.dailyRun.totalDeaths += this.deaths;
      this.dailyRun.totalTimeSec += this.elapsed;
      const stageNum = this.dailyRun.stageIdx + 1;
      const stageTotal = this.dailyRun.levelIndices.length;

      if (hasNext) {
        const nextIndex = this.dailyRun.levelIndices[stageNum];
        this.ui.showClearBanner({
          title: `DAILY ${stageNum}/${stageTotal} — ${this.level.code}`,
          deaths: this.deaths,
          ghosts: this.failedAttempts.length,
          elapsedSec: this.elapsed,
          predictionsBroken: this.predictionsBroken,
          verdict: i18n.pick(
            `Stage ${stageNum}/${stageTotal} cleared (${this.dailyRun.modifierLabelEn}). Keep running.`,
            `Daily ${stageNum}/${stageTotal} paar! Aakhri stages baaki hain.`
          ),
          levelCode: `DAILY ${stageNum}/${stageTotal}`,
          hasNext: true,
          hasBpReport: false,
          assisted: Boolean(this.profiler?.isAssisted?.()),
          levelSlug: this.level?.slug || null,
          onReplay: () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.load(this.activeIndex);
          },
          onNext: () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.dailyRun.stageIdx = stageNum;
            this.load(nextIndex);
          },
        });
      } else {
        const parMet =
          this.dailyRun.modifierId === 'SPEED_PAR'
            ? this.dailyRun.totalTimeSec <= this.dailyRun.parTimeSec
            : true;
        const verdict =
          this.dailyRun.modifierId === 'SPEED_PAR'
            ? parMet
              ? 'PAR MET ⚡'
              : 'OVERTIME 🐢'
            : this.dailyRun.totalDeaths === 0
              ? 'FLAWLESS NO-HINT 🏆'
              : 'NO-HINT SURVIVED ✓';
        const savedDaily = recordDailyClear(this.dailyRun.dateKey, {
          deaths: this.dailyRun.totalDeaths,
          elapsedSec: this.dailyRun.totalTimeSec,
          modifierId: this.dailyRun.modifierId,
          parMet,
          verdict,
        });
        const runSnap = { ...this.dailyRun, parMet, verdict, savedDaily };
        this.ui.syncCareerUi?.();
        this.ui.showDailyComplete?.({
          dailyRun: runSnap,
          onReplayDaily: () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.startDailyKalesh({ dateKey: runSnap.dateKey });
          },
          onBackToCampaign: () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.exitDailyKalesh();
            this.load(0);
          },
          onOpenLevels: () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.exitDailyKalesh();
            this.ui.setDrawerOpen(true);
          },
        });
      }
      return;
    }

    if (isSeason1Finale && typeof this.level.onCampaignClear === 'function') {
      const handled = this.level.onCampaignClear(this.ctxAdapter, {
        levels: this.levels,
        deaths: this.deaths,
        ghosts: this.failedAttempts.length,
        hasNext,
        onNext: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.ui.removeTrap('campaign-complete');
          this.load(this.activeIndex + 1);
        },
        onReplayKalesh: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.ui.removeTrap('campaign-complete');
          this.load(0);
        },
        onReplayLevel: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.ui.removeTrap('campaign-complete');
          this.profiler.onUiClick('restart');
    if (this.state === GAME_STATE.PLAYING) {
      this.profiler.endAttempt('restart');
    }
    this.load(this.activeIndex);
        },
      });
      if (handled === true) return;
    }

    const assisted = Boolean(this.profiler?.isAssisted?.());
    if (isGrandFinale && typeof this.ui.showGrandVictory === 'function') {
      this.ui.showGrandVictory({
        levels: this.levels,
        deaths: this.deaths,
        ghosts: this.failedAttempts.length,
        elapsedSec: this.elapsed,
        predictionsBroken: this.predictionsBroken,
        archetype: this.profiler?.getArchetype?.()?.id || 'AAM_AADMI',
        assisted,
        onStartDaily: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.startDailyKalesh();
        },
        onReplay: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.profiler.onUiClick('restart');
          if (this.state === GAME_STATE.PLAYING) {
            this.profiler.endAttempt('restart');
          }
          this.load(this.activeIndex);
        },
        onReplayKalesh: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.load(0);
        },
        onOpenLevels: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.ui.setDrawerOpen(true);
        },
      });
      return;
    }

    if (isSeason1Finale && typeof this.ui.showSeasonComplete === 'function') {
      this.ui.showSeasonComplete({
        levels: this.levels,
        deaths: this.deaths,
        ghosts: this.failedAttempts.length,
        assisted,
        hasNext,
        onNext: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.load(this.activeIndex + 1);
        },
        onReplay: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.profiler.onUiClick('restart');
    if (this.state === GAME_STATE.PLAYING) {
      this.profiler.endAttempt('restart');
    }
    this.load(this.activeIndex);
        },
        onReplayKalesh: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.load(0);
        },
        onOpenLevels: () => {
          this.audio.fadeOut?.('theme', 120);
          this.ui.hideSkipButton?.();
          this.ui.setDrawerOpen(true);
        },
      });
      return;
    }

    const localizedRaw = i18n.getLevelField(
      this.level?.slug,
      'clearTitle',
      this.level.clearTitle || 'Stage Cleared!'
    );
    const clearTitle = /^LVL \d+\b/.test(localizedRaw)
      ? localizedRaw.replace(/^LVL \d+\b/, this.level.code)
      : localizedRaw;

    const isLevel03 = this.activeIndex === 2 || this.level?.slug === 'gaddari';
    const isMilestone5 = (this.activeIndex + 1) % 5 === 0;
    const verdict = this.deaths === 0
      ? i18n.getLevelField(this.level?.slug, 'narratorZeroDeath', 'No deaths? Suspiciously optimal.')
      : this.predictionsBroken > 0
        ? i18n.pick(
            `Outsmarted ${this.predictionsBroken} trap prediction${this.predictionsBroken === 1 ? '' : 's'}. Barely acceptable.`,
            `${this.predictionsBroken} chaal fail kar di? Agli baar nahi bachega.`
          )
        : i18n.getLevelField(this.level?.slug, 'narratorShame', 'Pure luck. Try that again without sweating.');

    this.ui.showClearBanner({
      title: clearTitle,
      deaths: this.deaths,
      ghosts: this.failedAttempts.length,
      elapsedSec: this.elapsed,
      predictionsBroken: this.predictionsBroken,
      verdict,
      levelCode: this.level?.code || formatLevelCode(this.activeIndex),
      hasNext,
      hasBpReport: isMilestone5,
      assisted,
      levelSlug: this.level?.slug || null,
      onWatchStory: isLevel03
        ? () => {
            this.audio.fadeOut?.('theme', 120);
            this.ui.hideSkipButton?.();
            this.ui.onWatchOriginStory?.();
          }
        : null,
      onReplay: () => {
        this.audio.fadeOut?.('theme', 120);
        this.ui.hideSkipButton?.();
        this.profiler.onUiClick('restart');
    if (this.state === GAME_STATE.PLAYING) {
      this.profiler.endAttempt('restart');
    }
    this.load(this.activeIndex);
      },
      onNext: () => {
        this._advanceToLevel(this.activeIndex + 1);
      },
    });
  }

  _advanceToLevel(targetIndex) {
    this.audio.fadeOut?.('theme', 120);
    this.ui.hideSkipButton?.();
    this.load(targetIndex);
  }

  _autoAdvanceNextLevel() {
    if (this.activeIndex >= this.levels.length - 1) return;
    this._clearToken += 1;
    this._clearCanAutoAdvance = false;
    this.ui.hideSkipButton?.();
    this.ui.hideClearBanner();
    this._advanceToLevel(this.activeIndex + 1);
  }

  _pickRoast() {
    const pool = this.level?.roasts;
    if (pool && pool.length > 0) {
      return pool[(this.deaths + this.attempt) % pool.length];
    }
    return 'Skill issue detected.';
  }

  _getEffectiveClueConfig() {
    if (this.dailyRun?.modifierId === 'NO_HINTS') return null;
    const slug = this.level?.slug;
    if (this.level?.clue) {
      return {
        ...this.level.clue,
        text: i18n.getLevelField(slug, 'clueText', this.level.clue.text || ''),
      };
    }
    if (this.canRunAiDemo?.(slug)) {
      return {
        afterDeaths: 3,
        buttonLabel: 'CLUE? 🤡',
        text: i18n.getLevelField(
          slug,
          'clueText',
          'Stuck? Tap AI BOT DEMO to watch the deterministic bot clear this level!'
        ),
        sound: 'yaad_aya',
      };
    }
    return null;
  }

  applyLocale() {
    if (!this.level) return;
    if (this.state === GAME_STATE.PLAYING) {
      const intro = i18n.getLevelField(
        this.level.slug,
        'narratorIntro',
        this.level.narratorIntro || 'Good luck. You will need it.'
      );
      this._baseNarratorText = intro;
      this.ui.setNarrator?.(intro);
      this._syncClueUi();
    }
    this.ui.populateLevels?.(this.levels, this.activeIndex);
  }

  _syncClueUi() {
    const clueCfg = this._getEffectiveClueConfig();
    const minDeaths = clueCfg?.afterDeaths ?? 3;
    const eligible =
      Boolean(clueCfg) &&
      !this.demoMode &&
      this.state === GAME_STATE.PLAYING &&
      this.deaths >= minDeaths;

    if (!eligible) {
      this.ui.hideClueButton?.();
      this.ui.hideClueHint?.();
      return;
    }

    const demoHandler = this.canRunAiDemo?.(this.level?.slug)
      ? () => this.onRequestAiDemo?.({ slug: this.level?.slug })
      : null;

    this.ui.showClueButton?.({
      label: clueCfg.buttonLabel || 'CLUE? 🤡',
      keyHint: 'H',
      revealed: this.clueRevealed,
      onTrigger: () => this.activateClue(),
    });

    if (this.clueHintOpen) {
      this.ui.showClueHint?.({
        text: clueCfg.text || '',
        onDismiss: () => {
          this.clueHintOpen = false;
        },
        onWatchAiDemo: demoHandler,
      });
    }
  }

  activateClue({ bypassDeathGate = false } = {}) {
    if (this.dailyRun?.modifierId === 'NO_HINTS') return false;
    const clueCfg = this._getEffectiveClueConfig();
    const minDeaths = clueCfg?.afterDeaths ?? 3;
    if (
      !clueCfg ||
      this.demoMode ||
      this.state !== GAME_STATE.PLAYING ||
      this.ui.isHudControlDisabled?.('clue') ||
      (!bypassDeathGate && this.deaths < minDeaths)
    ) {
      return false;
    }

    this.audio.unlock();
    this.profiler.onUiClick('clue');
    const soundKey = clueCfg.sound || 'yaad_aya';
    this.audio.play(soundKey, { channel: 'meme' });

    if (!this.clueRevealed) {
      recordClueUsed(this.level?.slug);
      this.ui.syncCareerUi?.();
    }

    this.clueRevealed = true;
    this.clueHintOpen = true;

    const demoHandler = this.canRunAiDemo?.(this.level?.slug)
      ? () => this.onRequestAiDemo?.({ slug: this.level?.slug })
      : null;

    this.ui.showClueButton?.({
      label: clueCfg.buttonLabel || 'CLUE? 🤡',
      keyHint: 'H',
      revealed: true,
      onTrigger: () => this.activateClue(),
    });
    this.ui.showClueHint?.({
      text: clueCfg.text || '',
      onDismiss: () => {
        this.clueHintOpen = false;
      },
      onWatchAiDemo: demoHandler,
    });
    return true;
  }

  async unlockClueWithRewardedAd() {
    this.activateClue({ bypassDeathGate: true });
    return { rewarded: true };
  }

  _updateIdleDisrespect(dt) {
    const slug = this.level?.slug || '';
    if (this.level?.isTimedLevel || TIMED_LEVEL_SLUGS.has(slug)) {
      this._idleSeconds = 0;
      this.player.setIdleDisrespect?.(false);
      return;
    }

    const activeInput =
      this.input.left ||
      this.input.right ||
      this.input.jumpHeld ||
      this.input.jumpJustPressed ||
      Math.abs(this.player.vx) > 2 ||
      !this.player.grounded;

    if (activeInput) {
      this._idleSeconds = 0;
      this._idleQuipFired = false;
      if (this.player.idleDisrespect) {
        this.player.setIdleDisrespect(false);
      }
      return;
    }

    this._idleSeconds += dt;
    if (this._idleSeconds >= IDLE_DISRESPECT_SECONDS) {
      this.player.setIdleDisrespect?.(true, this._idleSeconds - IDLE_DISRESPECT_SECONDS);
      if (!this._idleQuipFired) {
        this._idleQuipFired = true;
        this._sayNarrator('Bhai khelna hai ya sirf ghoorna hai?', 2600);
        this._roastNarrator('Bhai khelna hai ya sirf ghoorna hai?', { duration: 2.2 });
      }
    }
  }

  triggerTabSwitchRoast() {
    if (this.state !== GAME_STATE.PLAYING || this._tabRoastShownThisAttempt) return false;
    this._tabRoastShownThisAttempt = true;
    this.audio.play('aayein', { channel: 'meme' });
    this._roastNarrator('YouTube pe solution dekh ke aaya na? 🤡', {
      duration: 2.6,
      syncHud: true,
    });
    return true;
  }

  triggerFakeSkipPrank() {
    if (this._fakeSkipDeclinedThisAttempt) return false;
    this._fakeSkipDeclinedThisAttempt = true;
    this.audio.unlock();
    this.audio.play('emotional_damage', { channel: 'meme' });
    this.ui.setFakeSkipPillVisible?.(false);
    this.ui.showToast?.('UPI DECLINED: GAREEB DETECTED', 2800);
    this._roastNarrator('UPI DECLINED: GAREEB DETECTED', { duration: 2.4 });
    return true;
  }

  _sayNarrator(text, ms = 0) {
    this.ui.setNarrator(text);
    this.player?.triggerNarratorGlance?.(1.6);
    if (ms > 0) {
      this._narratorRevertFrames = Math.max(1, Math.round((ms / 1000) / FIXED_DT));
    } else {
      this._baseNarratorText = text;
      this._narratorRevertFrames = 0;
    }
  }

  _roastNarrator(text, opts = {}) {
    const px = opts.x ?? (this.player.x + this.player.w * 0.5);
    const py = opts.y ?? this.player.y;
    const duration = opts.duration ?? 1.8;
    this.renderer.showRoastBubble(px, py, text, duration);
    this.player?.triggerNarratorGlance?.(1.6);
    if (opts.hud !== false && opts.syncHud) {
      this.ui.setNarrator(text);
    }
  }

  _buildLevelApi() {
    const manager = this;
    return {
      player: this.player,
      input: this.input,
      audio: this.audio,
      ui: this.ui,
      renderer: this.renderer,
      tiles,
      timers: this.timers,
      playstyle: this.playstyleProfiler,
      profiler: this.profiler,
      chaos: this.chaosDirector,
      chaosDirector: this.chaosDirector,
      theme: this.themeDirector,
      themeDirector: this.themeDirector,
      get deaths() {
        return manager.deaths;
      },
      get attempt() {
        return manager.attempt;
      },
      setNarrator: (text, ms = 0) => this._sayNarrator(text, ms),
      triggerDeath: (roast, soundKey, meta) => this.triggerDeath(roast, soundKey, meta),
      triggerWin: (opts) => this.triggerWin(opts),
      recordPredictionBroken: (n = 1) => { this.predictionsBroken += Math.max(1, n | 0); },
      notifyPredictionOutsmarted: (opts = {}) => {
        this.predictionsBroken += 1;
        return this.roastDirector?.onPredictionOutsmarted?.({
          heroX: opts?.heroX ?? (this.player.x + this.player.w * 0.5),
          heroY: opts?.heroY ?? this.player.y,
          forceSilence: Boolean(opts?.forceSilence),
        }) || null;
      },
      getElapsed: () => this.elapsed,
      getDeaths: () => this.deaths,
      getAttempt: () => this.attempt,
      isClueRevealed: () => this.clueRevealed,
    };
  }

  _buildAdapterContext() {
    const manager = this;
    const narratorFacade = {
      say: (text, ms = 0) => manager._sayNarrator(text, ms),
      roast: (text, opts = {}) => manager._roastNarrator(text, opts),
      clearRoast: () => manager.renderer.clearRoastBubble(),
    };
    const audioFacade = {
      play: (key, opts) => manager.audio.play(key, opts),
      sfx: (tag, opts) => manager.audio.sfx(tag, opts),
      meme: (tag, opts) => manager.audio.meme(tag, opts),
      theme: (tag, opts) => manager.audio.theme(tag, opts),
      stopMeme: (key) => manager.audio.stopMeme(key),
      stopTheme: (key) => manager.audio.stopTheme(key),
      stopChannel: (ch, key) => manager.audio.stopChannel(ch, key),
      stopAll: () => manager.audio.stopAll(),
      setChannelGain: (ch, gain) => manager.audio.setChannelGain(ch, gain),
      resetChannelGains: () => manager.audio.resetChannelGains(),
      hasSound: (key) => manager.audio.hasSound(key),
      warnWishlistOnce: (key) => manager.audio.warnWishlistOnce(key),
      playOptionalOrFallback: (optKey, fbKey, opts) =>
        manager.audio.playOptionalOrFallback(optKey, fbKey, opts),
      getDuration: (key) => manager.audio.getDuration(key),
      isPlaying: (ch, key) => manager.audio.isPlaying(ch, key),
      getActiveRemaining: (ch, key) => manager.audio.getActiveRemaining(ch, key),
      unlock: () => manager.audio.unlock(),
      playSynthSweep: (s, e, ms, t) => manager.audio.playSynthSweep?.(s, e, ms, t),
      playSynthNoise: (cutoff, ms) => manager.audio.playSynthNoise?.(cutoff, ms),
      playSynthBlip: (f, ms) => manager.audio.playSynthBlip?.(f, ms),
      playSynthThud: (f, ms) => manager.audio.playSynthThud?.(f, ms),
    };
    const hudFacade = {
      setMode: (opts) => manager.ui.setHudMode(opts),
      button: (cfg) => manager.ui.createButton(cfg),
      slider: (cfg) => manager.ui.createSlider(cfg),
      toggle: (cfg) => manager.ui.createToggle(cfg),
      bar: (cfg) => manager.ui.createBar(cfg),
      addWidget: (type, cfg) => manager.ui.addWidget(type, cfg),
      removeWidget: (id) => manager.ui.removeWidget(id),
      clearWidgets: (scope) => manager.ui.clearWidgets(scope),
      spawnTrapPopup: (cfg) => manager.ui.spawnTrapPopup(cfg),
      removeTrap: (id) => manager.ui.removeTrap(id),
      clearTraps: () => manager.ui.clearTraps(),
      setBurnedHudControls: (cfg) => manager.ui.setBurnedHudControls?.(cfg),
      setAction3dButton: (mode) => manager.ui.setAction3dButton?.(mode),
      setNarrator: (text, ms) => manager._sayNarrator(text, ms),
    };
    const worldFacade = {
      get level() {
        return manager.level;
      },
      get platforms() {
        return manager.level?.platforms || [];
      },
      get hazards() {
        return manager.level?.hazards || [];
      },
      get entities() {
        return manager.level?.entities || [];
      },
      get triggers() {
        return manager.level?.triggers || [];
      },
      get exit() {
        return manager.level?.exit || null;
      },
      get spawn() {
        return manager.level?.spawn || { x: 0, y: 0 };
      },
      width: LOGICAL_WIDTH,
      height: LOGICAL_HEIGHT,
      floorY: FLOOR_Y,
    };

    return {
      hero: this.player,
      player: this.player,
      world: worldFacade,
      hud: hudFacade,
      ui: this.ui,
      input: this.input,
      narrator: narratorFacade,
      audio: audioFacade,
      renderer: this.renderer,
      timers: this.timers,
      tiles,
      playstyle: this.playstyleProfiler,
      profiler: this.profiler,
      chaos: this.chaosDirector,
      chaosDirector: this.chaosDirector,
      theme: this.themeDirector,
      themeDirector: this.themeDirector,
      gfx: null,
      canvasCtx: null,
      get attempt() {
        return manager.attempt;
      },
      get deaths() {
        return manager.deaths;
      },
      get elapsed() {
        return manager.elapsed;
      },
      get debug() {
        return manager.debugOverlay;
      },
      get clueRevealed() {
        return manager.clueRevealed;
      },
      isClueRevealed: () => manager.clueRevealed,
      triggerDeath: (roast, soundKey, meta) => manager.triggerDeath(roast, soundKey, meta),
      die: (roast, soundKey, meta) => manager.triggerDeath(roast, soundKey, meta),
      triggerWin: (opts) => manager.triggerWin(opts),
      win: (opts) => manager.triggerWin(opts),
      recordPredictionBroken: (n = 1) => { manager.predictionsBroken += Math.max(1, n | 0); },
      notifyPredictionOutsmarted: (opts = {}) => {
        manager.predictionsBroken += 1;
        return manager.roastDirector?.onPredictionOutsmarted?.({
          heroX: opts?.heroX ?? (manager.player.x + manager.player.w * 0.5),
          heroY: opts?.heroY ?? manager.player.y,
          forceSilence: Boolean(opts?.forceSilence),
        }) || null;
      },
    };
  }
}
