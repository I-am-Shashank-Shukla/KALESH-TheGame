import { FIXED_DT, GAME_STATE, SOUND_KEYS } from '../config.js';
import {
  MEME_SOUND_PATHS,
  PACK3_SOUND_PATHS,
  getResolvedSoundPaths,
} from '../audio.js';
import * as storageApi from '../storage.js';
import { ChaosDirector, CHAOS_STATE } from '../systems/chaosDirector.js';
import { PlaystyleProfiler, PLAYSTYLE_ARCHETYPES } from '../systems/playstyleProfiler.js';
import { THEME_ERAS, ThemeDirector } from '../systems/themeDirector.js';
import { INTRO_PANEL_PATHS, INTRO_TOTAL_TICKS, IntroCutscene } from '../systems/introCutscene.js';
import { ROAST_CATEGORIES, RoastDirector } from '../systems/roastDirector.js';
import { FeverMetaTrolls } from '../systems/feverMetaTrolls.js';
import { BP_CARD_HEIGHT, BP_CARD_WIDTH, ShareCardGenerator, computeMedicalDiagnosis } from '../systems/shareCard.js';
import { TelemetryTracker } from '../systems/telemetry.js';
import { i18n, LANGS } from '../systems/i18n.js';
import { tiles } from './tiles.js';

const KEY_TO_ACTION = new Map([
  ['left', 'left'],
  ['a', 'left'],
  ['keya', 'left'],
  ['arrowleft', 'left'],
  ['right', 'right'],
  ['d', 'right'],
  ['keyd', 'right'],
  ['arrowright', 'right'],
  ['jump', 'jump'],
  ['up', 'jump'],
  ['w', 'jump'],
  ['keyw', 'jump'],
  ['arrowup', 'jump'],
  ['space', 'jump'],
]);

function normalizeActions(keys) {
  const list = Array.isArray(keys) ? keys : [keys];
  const actions = [];
  for (const k of list) {
    if (!k) continue;
    const mapped = KEY_TO_ACTION.get(String(k).toLowerCase());
    if (mapped) actions.push(mapped);
  }
  return actions;
}

function outcomeMatches(manager, expected) {
  const state = manager.state;
  const lastDeath = manager.lastDeath;
  const target = String(expected || '').trim();

  if (target === 'win') {
    if (state === GAME_STATE.SHAME_REPLAY || state === GAME_STATE.LEVEL_CLEAR) {
      return {
        matched: true,
        actual: 'win',
        state,
        reason: null,
      };
    }
    return { matched: false };
  }

  if (target.startsWith('die')) {
    const isDead =
      state === GAME_STATE.HIT_STOP ||
      state === GAME_STATE.RESPAWNING ||
      Boolean(lastDeath && manager.deaths > 0);
    if (!isDead || !lastDeath) {
      return { matched: false };
    }

    const parts = target.split(':');
    const wantedReason = parts.length > 1 ? parts.slice(1).join(':').trim().toLowerCase() : '';
    const actualReason = String(lastDeath.reason || lastDeath.soundKey || 'death').toLowerCase();
    const soundKey = String(lastDeath.soundKey || '').toLowerCase();
    const roast = String(lastDeath.roast || '').toLowerCase();

    if (
      !wantedReason ||
      wantedReason === '*' ||
      wantedReason === 'any' ||
      actualReason === wantedReason ||
      soundKey === wantedReason ||
      roast.includes(wantedReason)
    ) {
      return {
        matched: true,
        actual: `die:${actualReason}`,
        reason: actualReason,
      };
    }
    return { matched: false };
  }

  return { matched: false };
}

/**
 * Deterministic in-browser Bot Test Runner exposed at `window.__bots`.
 */
class BotAbortedError extends Error {}

export class BotHarness {
  constructor({ levelManager, input, stepSimulation, onBusyChange = null }) {
    this.levelManager = levelManager;
    this.input = input;
    this.stepSimulation = stepSimulation;
    this.onBusyChange = onBusyChange;

    this._registry = new Map();
    this._running = false;
    this._stopRequested = false;
  }

  /** Abort an active interactive bot demo cleanly on the next simulation tick. */
  stop() {
    if (!this._running) return false;
    this._stopRequested = true;
    this.input.clearVirtualKeys();
    return true;
  }

  /** Resolve the canonical winning demo bot name registered for a level slug. */
  resolveDemoBot(slug, attempt = 1) {
    const map = this._registry.get(slug);
    if (!map || map.size === 0) return null;
    if (slug === 'sandbox' && map.has('trivialWin')) return 'trivialWin';
    if (slug === 'rotate') {
      if (attempt >= 2 && map.has('attempt2Bot')) return 'attempt2Bot';
      if (map.has('attempt1Bot')) return 'attempt1Bot';
    }
    if (map.has('winBot')) return 'winBot';
    for (const name of map.keys()) {
      if (name.toLowerCase().includes('win')) return name;
    }
    return null;
  }

  /**
   * Register a named deterministic bot script for a level slug.
   * @param {string} slug
   * @param {string} botName
   * @param {(bot: object) => Promise<any>} fn
   */
  register(slug, botName, fn) {
    if (!this._registry.has(slug)) {
      this._registry.set(slug, new Map());
    }
    this._registry.get(slug).set(botName, fn);
  }

  /** List all registered `(slug, botName)` pairs. */
  list() {
    const out = {};
    for (const [slug, bots] of this._registry.entries()) {
      out[slug] = [...bots.keys()];
    }
    return out;
  }

  /**
   * Load `slug`, run `botName` deterministically in browser, and return assertion summary.
   * @param {string} slug
   * @param {string | Function} botNameOrFn
   * @param {{ framesPerYield?: number, loadFresh?: boolean }} [options]
   */
  async run(slug, botNameOrFn, options = {}) {
    if (this._running) {
      throw new Error('Another bot run is already active.');
    }

    const botFn =
      typeof botNameOrFn === 'function'
        ? botNameOrFn
        : this._registry.get(slug)?.get(botNameOrFn);

    if (typeof botFn !== 'function') {
      throw new Error(
        `Unknown bot "${String(botNameOrFn)}" for level slug "${slug}". Available: ${JSON.stringify(
          this.list()
        )}`
      );
    }

    const botName = typeof botNameOrFn === 'function' ? 'inlineBot' : botNameOrFn;
    const framesPerYield = Math.max(1, options.framesPerYield ?? 16);
    const realTimeDemo = Boolean(options.realTimeDemo);
    const demoMode = Boolean(options.demoMode);

    this._running = true;
    this._stopRequested = false;
    this.onBusyChange?.(true);

    let savedBeforeBot = null;
    try {
      savedBeforeBot = window.localStorage.getItem('kalesh_save_v1');
    } catch {
      savedBeforeBot = null;
    }

    let framesRun = 0;
    let outcomeObserved = null;
    let yieldedCount = 0;
    let demoFrameTargetMs = typeof performance !== 'undefined' ? performance.now() : 0;

    const snapshot = () => ({
      slug: this.levelManager.level?.slug || slug,
      state: this.levelManager.state,
      attempt: this.levelManager.attempt,
      deaths: this.levelManager.deaths,
      frame: framesRun,
      simSeconds: Number((framesRun * FIXED_DT).toFixed(3)),
      hero: {
        x: this.levelManager.player.x,
        y: this.levelManager.player.y,
        w: this.levelManager.player.w,
        h: this.levelManager.player.h,
        vx: this.levelManager.player.vx,
        vy: this.levelManager.player.vy,
        grounded: this.levelManager.player.grounded,
        facing: this.levelManager.player.facing,
      },
      lastDeath: this.levelManager.lastDeath,
      clueVisible: this.levelManager.isClueButtonVisible?.() ?? false,
      clueRevealed: this.levelManager.isClueRevealed?.() ?? false,
      tiles,
    });

    const stepOne = async () => {
      if (this._stopRequested) {
        throw new BotAbortedError('AI Demo stopped by user');
      }
      this.stepSimulation(FIXED_DT);
      framesRun += 1;
      yieldedCount += 1;
      if (realTimeDemo) {
        demoFrameTargetMs += 1000 / 60;
        let safety = 0;
        while (safety < 4) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          if (this._stopRequested) {
            throw new BotAbortedError('AI Demo stopped by user');
          }
          if (performance.now() >= demoFrameTargetMs - 2) break;
          safety += 1;
        }
      } else if (yieldedCount >= framesPerYield) {
        yieldedCount = 0;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (this._stopRequested) {
          throw new BotAbortedError('AI Demo stopped by user');
        }
      }
    };

    const botCtx = {
      snapshot,
      profiler: this.levelManager.profiler,
      press: async (keys, frames = 1) => {
        const actions = normalizeActions(keys);
        const total = Math.max(0, Math.round(frames));
        this.input.setVirtualKeys(actions);
        try {
          for (let i = 0; i < total; i++) {
            await stepOne();
          }
        } finally {
          this.input.clearVirtualKeys();
        }
      },
      wait: async (frames = 1) => {
        const total = Math.max(0, Math.round(frames));
        this.input.clearVirtualKeys();
        for (let i = 0; i < total; i++) {
          await stepOne();
        }
      },
      until: async (predicate, maxFrames = 600) => {
        const limit = Math.max(1, Math.round(maxFrames));
        for (let i = 0; i < limit; i++) {
          if (this._stopRequested) {
            throw new BotAbortedError('AI Demo stopped by user');
          }
          const snap = snapshot();
          if (predicate(snap)) return snap;
          await stepOne();
        }
        const snap = snapshot();
        throw new Error(
          `Bot "${botName}" timed out in until() after ${limit} frames on "${slug}". hero=(${Math.round(
            snap.hero.x
          )},${Math.round(snap.hero.y)}) state=${snap.state}`
        );
      },
      tapKey: (code) => {
        this.input.triggerKey?.(code);
      },
      click: (selector) => {
        const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!el) {
          throw new Error(`Bot click target not found: ${selector}`);
        }
        el.click();
      },
      assertOutcome: async (expected, maxSeconds = 12) => {
        // First inspect current live state in case earlier press/until already crossed finish/death
        const pre = outcomeMatches(this.levelManager, expected);
        if (pre.matched) {
          outcomeObserved = {
            ok: true,
            slug,
            botName,
            expected,
            actual: pre.actual,
            state: pre.state || this.levelManager.state,
            reason: pre.reason,
            frames: framesRun,
            simSeconds: Number((framesRun * FIXED_DT).toFixed(3)),
            attempt: this.levelManager.attempt,
            deaths: this.levelManager.deaths,
          };
          return outcomeObserved;
        }

        const maxFrames = Math.max(1, Math.round(maxSeconds * 60));
        for (let i = 0; i < maxFrames; i++) {
          await stepOne();
          const res = outcomeMatches(this.levelManager, expected);
          if (res.matched) {
            outcomeObserved = {
              ok: true,
              slug,
              botName,
              expected,
              actual: res.actual,
              state: res.state || this.levelManager.state,
              reason: res.reason,
              frames: framesRun,
              simSeconds: Number((framesRun * FIXED_DT).toFixed(3)),
              attempt: this.levelManager.attempt,
              deaths: this.levelManager.deaths,
            };
            return outcomeObserved;
          }
        }

        throw new Error(
          `Bot "${botName}" assertion failed on "${slug}": expected "${expected}" within ${maxSeconds}s, got state="${this.levelManager.state}", lastDeath=${JSON.stringify(
            this.levelManager.lastDeath
          )}, hero=(${Math.round(this.levelManager.player.x)}, ${Math.round(
            this.levelManager.player.y
          )})`
        );
      },
    };

    try {
      this.input.clearAll();
      if (demoMode) {
        this.levelManager.setDemoMode?.(true);
      }
      if (options.loadFresh !== false) {
        this.levelManager.loadBySlug(slug);
      }
      const result = await botFn(botCtx);
      // Allow Shame Replay / Clear audio if any only during live interactive play; clean up virtual keys
      this.input.clearVirtualKeys();
      return result || outcomeObserved || { ok: true, slug, botName, frames: framesRun };
    } catch (err) {
      if (err instanceof BotAbortedError) {
        return {
          ok: true,
          aborted: true,
          slug,
          botName,
          frames: framesRun,
          simSeconds: Number((framesRun * FIXED_DT).toFixed(3)),
        };
      }
      throw err;
    } finally {
      this.levelManager.setDemoMode?.(false);
      this._stopRequested = false;
      this.input.clearVirtualKeys();
      try {
        if (savedBeforeBot === null) {
          window.localStorage.removeItem('kalesh_save_v1');
        } else {
          window.localStorage.setItem('kalesh_save_v1', savedBeforeBot);
        }
      } catch {
        // Ignore storage error
      }
      this.levelManager.chaosDirector?.disarm?.();
      this.levelManager.playstyleProfiler?.setRuntimeOverride?.(null);
      this.levelManager.playstyleProfiler?.syncFromStorage?.();
      this.levelManager.playstyleProfiler?.resetAttempt?.({
        slug: this.levelManager.level?.slug || '',
        isChapter2: this.levelManager.activeIndex >= 15,
        finalizePrevious: false,
      });
      this.levelManager.profiler?.__inject?.(null);
      this.levelManager.profiler?.syncFromStorage?.();
      this.levelManager.profiler?.beginAttempt?.({
        levelId: this.levelManager.level?.slug || '',
        attempt: this.levelManager.attempt,
      });
      this.levelManager.ui.syncCareerUi?.();
      this._running = false;
      this.onBusyChange?.(false);
    }
  }
}

export function registerDefaultBots(harness) {
  // Trivial spike death verification bot on Level 0 ('sandbox')
  harness.register('sandbox', 'dieOnSpikes', async (bot) => {
    await bot.press('right', 55);
    return bot.assertOutcome('die:bonk', 4);
  });

  // Trivial clear verification bot on Level 0 ('sandbox')
  harness.register('sandbox', 'trivialWin', async (bot) => {
    const getPlat = () => harness.levelManager.level?.platforms?.[3];

    // 1. Run toward first gap edge (x=230), jump and steer onto calibration step (x=265..390, y=376)
    await bot.press('right', 24);
    await bot.press(['right', 'jump'], 14);
    await bot.press('right', 10);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 265, 120);

    // 2. Walk to right edge of calibration step (x ~ 358)
    while (bot.snapshot().hero.x < 358) {
      await bot.press('right', 2);
    }

    // 3. Wait until moving platform is near left side (x <= 460) and jump onto it
    await bot.until(() => {
      const p = getPlat();
      return p && p.x <= 460;
    }, 300);

    await bot.press(['right', 'jump'], 20);
    await bot.press('right', 14);
    await bot.until((s) => {
      const p = getPlat();
      return s.hero.grounded && p && s.hero.y + 34 <= p.y + 4;
    }, 120);

    // 4. Walk toward right edge of platform, wait until p.x >= 595 (next to x=755 ledge), then jump
    await bot.until(() => {
      const p = getPlat();
      return p && p.x >= 595;
    }, 300);

    while (bot.snapshot().hero.x < getPlat().x + 70) {
      await bot.press('right', 2);
    }
    await bot.press(['right', 'jump'], 20);
    await bot.press('right', 14);
    await bot.until(
      (s) =>
        (s.hero.grounded && s.hero.x >= 755) ||
        s.state === GAME_STATE.LEVEL_CLEAR ||
        s.state === GAME_STATE.SHAME_REPLAY,
      120
    );

    // 5. Walk into exit door (x=855) if not already cleared mid-jump
    if (bot.snapshot().state === GAME_STATE.PLAYING) {
      await bot.press('right', 45);
    }
    return bot.assertOutcome('win', 12);
  });

  // First Betrayal stamp fail bot on LVL 01 ('sandbox'): lands directly inside Jump 3 predicted box and waits for slam
  harness.register('sandbox', 'stampHitFail', async (bot) => {
    const getPlat = () => harness.levelManager.level?.platforms?.[3];
    await bot.press('right', 24);
    await bot.press(['right', 'jump'], 14);
    await bot.press('right', 10);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 265, 120);
    while (bot.snapshot().hero.x < 358) {
      await bot.press('right', 2);
    }
    await bot.until(() => {
      const p = getPlat();
      return p && p.x <= 460;
    }, 300);
    await bot.press(['right', 'jump'], 20);
    await bot.press('right', 14);
    await bot.until((s) => {
      const p = getPlat();
      return s.hero.grounded && p && s.hero.y + 34 <= p.y + 4;
    }, 120);
    await bot.until(() => {
      const p = getPlat();
      return p && p.x >= 595;
    }, 300);
    while (bot.snapshot().hero.x < getPlat().x + 62) {
      await bot.press('right', 2);
    }
    await bot.press(['right', 'jump'], 15);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 755, 120);
    const box = harness.levelManager.level?.getLevelState?.()?.predBox;
    const targetX = box ? box.x + (box.w - 28) * 0.5 : 802;
    while (bot.snapshot().state === GAME_STATE.PLAYING && bot.snapshot().hero.x < targetX - 2) {
      await bot.press('right', 1);
    }
    await bot.wait(85);
    return bot.assertOutcome('die:first_betrayal_stamp', 6);
  });

  // First Betrayal outsmart win bot on LVL 01 ('sandbox'): triggers Jump 3 tell, stays left of stamp until avoided, then clears
  harness.register('sandbox', 'predictionDodgeWin', async (bot) => {
    const getPlat = () => harness.levelManager.level?.platforms?.[3];
    await bot.press('right', 24);
    await bot.press(['right', 'jump'], 14);
    await bot.press('right', 10);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 265, 120);
    while (bot.snapshot().hero.x < 358) {
      await bot.press('right', 2);
    }
    await bot.until(() => {
      const p = getPlat();
      return p && p.x <= 460;
    }, 300);
    await bot.press(['right', 'jump'], 20);
    await bot.press('right', 14);
    await bot.until((s) => {
      const p = getPlat();
      return s.hero.grounded && p && s.hero.y + 34 <= p.y + 4;
    }, 120);
    await bot.until(() => {
      const p = getPlat();
      return p && p.x >= 595;
    }, 300);
    while (bot.snapshot().hero.x < getPlat().x + 62) {
      await bot.press('right', 2);
    }
    await bot.press(['right', 'jump'], 15);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 755, 120);
    // Step back slightly left if momentum carried close to predBox, keeping safely left of [794..840]
    while (bot.snapshot().state === GAME_STATE.PLAYING && bot.snapshot().hero.x > 760) {
      await bot.press('left', 1);
    }
    await bot.until(
      () => harness.levelManager.level?.getLevelState?.()?.predPhase === 'avoided',
      95
    );
    await bot.press('right', 48);
    return bot.assertOutcome('win', 12);
  });

  // Level "sannata" Bot 1: set volume 4 at frame 0, tap-jump onto charpai at x=10.4, reach door in <= 6s
  harness.register('sannata', 'winBot', async (bot) => {
    bot.tapKey('Digit4');
    while (bot.snapshot().hero.x < tiles.tx(10.4)) {
      await bot.press('right', 2);
    }
    await bot.press(['right', 'jump'], 10);
    await bot.press('right', 22);
    await bot.until(
      (s) => s.hero.grounded && s.hero.x >= tiles.tx(12) && s.hero.x <= tiles.tx(16),
      90
    );
    while (bot.snapshot().state === GAME_STATE.PLAYING && bot.snapshot().frame < 340) {
      await bot.press('right', 2);
    }
    return bot.assertOutcome('win', 6);
  });

  // Level "sannata" Bot 2: default volume 10, run right into Chacha's noise zone -> die:chacha <= 3s after x=6
  harness.register('sannata', 'chachaFail', async (bot) => {
    while (bot.snapshot().hero.x < tiles.tx(6)) {
      await bot.press('right', 2);
    }
    await bot.press('right', 95);
    return bot.assertOutcome('die:chacha', 3);
  });

  // Level "sannata" Bot 3: set volume 0, stand/move slightly until SANNATA summons Mummy (~1.2-1.4s)
  harness.register('sannata', 'mummyFail', async (bot) => {
    bot.tapKey('Digit0');
    await bot.press('right', 15);
    await bot.wait(85);
    return bot.assertOutcome('die:mummy', 2.5);
  });

  // ── Level "forward" Bots (condition-based via until()) ──────────────────────
  const forwardHasPlat = (k) =>
    Boolean(harness.levelManager.level?.platforms?.some((p) => p.slotIndex === k));
  const forwardSlotBlue = (k) => {
    const plat = harness.levelManager.level?.platforms?.find((p) => p.slotIndex === k);
    const haz = harness.levelManager.level?.hazards?.find((h) => h.id === `forward-thorns-${k}`);
    return Boolean(plat && haz && haz.disabled);
  };

  async function forwardClimbToSlot2(bot) {
    let firstTouchFrame = null;
    while (
      bot.snapshot().hero.x < tiles.tx(13.25) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 240
    ) {
      await bot.press('right', 2);
      if (firstTouchFrame === null && bot.snapshot().hero.x >= tiles.tx(2.4)) {
        firstTouchFrame = bot.snapshot().frame;
      }
    }
    firstTouchFrame = firstTouchFrame ?? 15;

    // Hop cleanly onto Slot 1 (x=14.5..16.5, height=1.45t)
    await bot.until(() => forwardSlotBlue(1), 240);
    await bot.press(['right', 'jump'], 9);
    await bot.press('right', 4);
    await bot.until((s) => s.hero.grounded && s.hero.x >= tiles.tx(14.5), 90);

    // Hop cleanly onto Slot 2 (x=16.5..18.5, height=2.90t)
    while (
      bot.snapshot().hero.x < tiles.tx(15.2) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 360
    ) {
      await bot.press('right', 1);
    }
    await bot.until(() => forwardSlotBlue(2), 180);
    await bot.press(['right', 'jump'], 9);
    await bot.press('right', 4);
    await bot.until((s) => s.hero.grounded && s.hero.x >= tiles.tx(16.5), 90);
    return firstTouchFrame;
  }

  // Bot 1: winBot — trigger contacts 1-5, climb Slot 1 -> 2, full-jump Slot 2 -> 4, hop Slot 5, exit <= 9s after Contact 1
  harness.register('forward', 'winBot', async (bot) => {
    const firstTouchFrame = await forwardClimbToSlot2(bot);

    // Position in Slot 2 takeoff window x in [17.35..17.7], wait until Slot 4 turns blue
    while (
      bot.snapshot().hero.x < tiles.tx(17.4) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 420
    ) {
      await bot.press('right', 1);
    }
    await bot.until(() => forwardSlotBlue(4), 180);

    // Clean full jump from Slot 2 over Slot 3 ghost onto Slot 4 (x=20.5..22.5, yUp=5.80)
    await bot.press(['right', 'jump'], 24);
    await bot.press('right', 8);
    await bot.until((s) => s.hero.grounded && s.hero.x >= tiles.tx(20.5), 90);

    // Position on Slot 4 (x=21.2..21.5), wait if needed for Slot 5 blue, hop onto Slot 5 (7.25t)
    while (
      bot.snapshot().hero.x < tiles.tx(21.25) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 500
    ) {
      await bot.press('right', 1);
    }
    await bot.until(() => forwardSlotBlue(5), 180);
    await bot.press(['right', 'jump'], 9);
    await bot.press('right', 4);
    await bot.until((s) => s.hero.grounded && s.hero.x >= tiles.tx(22.5), 90);

    // Run straight across Slot 5 & Right Wall top (x=24.5..26), fall to floor & enter x=28.5 door!
    while (bot.snapshot().state === GAME_STATE.PLAYING && bot.snapshot().frame < 560) {
      await bot.press('right', 2);
    }
    const res = await bot.assertOutcome('win', 4);
    const elapsedAfterFirstTouchS = Number(
      ((res.frames - firstTouchFrame) * FIXED_DT).toFixed(3)
    );
    return { ...res, elapsedAfterFirstTouchS };
  });

  // Bot 2: rushFail — touch contacts and climb Slot 1 immediately while ticks are still grey & thorny
  harness.register('forward', 'rushFail', async (bot) => {
    while (
      bot.snapshot().hero.x < tiles.tx(13.25) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 240
    ) {
      await bot.press('right', 2);
    }
    await bot.until(() => forwardHasPlat(1), 120);
    await bot.press(['right', 'jump'], 14);
    await bot.press('right', 12);
    return bot.assertOutcome('die:thorns', 3);
  });

  // Bot 3: patientFail — trigger contacts, climb Slot 1 -> 2, wait on Slot 2 for Slot 3 until 12.0s Good Night slam
  harness.register('forward', 'patientFail', async (bot) => {
    await forwardClimbToSlot2(bot);
    return bot.assertOutcome('die:badluck', 12);
  });

  // Bot 4: ghostFall — climb Slot 1 -> 2, step off into Slot 3 ghost frame & verify clean non-lethal fall to floor
  harness.register('forward', 'ghostFall', async (bot) => {
    await forwardClimbToSlot2(bot);

    // Step off right lip of Slot 2 into Slot 3 ghost frame (x=18.5..20.5) & fall to floor unharmed
    while (
      bot.snapshot().hero.x < tiles.tx(18.9) &&
      bot.snapshot().state === GAME_STATE.PLAYING &&
      bot.snapshot().frame < 460
    ) {
      await bot.press('right', 1);
    }
    await bot.until(
      (s) => s.hero.grounded && s.tiles.pxToTileYFromFloor(s.hero.y + 34) < 0.05,
      120
    );
    const afterFall = bot.snapshot();
    if (afterFall.deaths !== 0 || afterFall.state !== GAME_STATE.PLAYING) {
      throw new Error(`Expected clean non-lethal ghost fall, got deaths=${afterFall.deaths} state=${afterFall.state}`);
    }
    // Continue standing under x=14..26 until 12.0s Good Night confirms full run
    return bot.assertOutcome('die:badluck', 12);
  });

  // ── Level 4: robot ("Main Robot Nahi Hoon") ─────────────────────────────────

  const holdUntil = async (bot, keys, predicate, maxFrames = 240) => {
    for (let i = 0; i < maxFrames; i++) {
      const snap = bot.snapshot();
      if (predicate(snap)) return snap;
      await bot.press(keys, 1);
    }
    const snap = bot.snapshot();
    throw new Error(
      `holdUntil timed out at x=${Math.round(snap.hero.x)} state=${snap.state}`
    );
  };

  // Skip all 3 pads via full jumps -> submit empty set on VERIFY -> die:bot_empty
  harness.register('robot', 'emptyFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 2.0 * 32, 60);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.8 * 32, 100);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 19.8 * 32, 100);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 90);
    return bot.assertOutcome('die:bot_empty', 6);
  });

  // Fail Round 1 -> wait 1.2s refresh -> Round 2 select only {P1} (misses 1.5t tail in T2) -> die:robot
  harness.register('robot', 'wrongR2', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 28.1 * 32, 240);
    await bot.wait(76);
    // Run left & full jump over P3 (24.4..25.6)
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 27.1 * 32, 50);
    await bot.press(['left', 'jump'], 24);
    // Full jump left over P2 (14.4..15.6)
    await holdUntil(bot, ['left'], (s) => s.hero.grounded && s.hero.x <= 18.2 * 32, 110);
    await bot.press(['left', 'jump'], 24);
    // Step on P1 (5t) leaving selection={P1}
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 2.0 * 32, 120);
    // Turn right, full-jump cleanly over P1, P2, and P3 into VERIFY with {P1}
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 2.3 * 32, 40);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.8 * 32, 110);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 19.8 * 32, 110);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 90);
    return bot.assertOutcome('die:robot', 8);
  });

  // Win route: Round 1 submit non-empty -> wait 1.2s refresh -> Round 2 select {P1, P2} (cow body + 1.5t tail) -> jump P1, P2, P3 -> VERIFY -> exit
  harness.register('robot', 'winBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 28.1 * 32, 240);
    await bot.wait(76);
    // Run left & jump over P3 (leaving P3 unselected), then step across P2 and P1 ({P1, P2})
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 27.1 * 32, 50);
    await bot.press(['left', 'jump'], 24);
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 2.0 * 32, 220);
    // Turn right, jump over P1, P2, and P3 so {P1, P2} remains latched -> hit VERIFY -> walk into unlocked door
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 2.3 * 32, 40);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.8 * 32, 110);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 19.8 * 32, 110);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 27.2 * 32, 90);
    await bot.press(['right'], 35);
    return bot.assertOutcome('win', 6);
  });

  // ── Level 6: rotate ("Auto-Rotate Lock Hai") ────────────────────────────────

  const ARENA_ORIGIN_X = 224;
  const ARENA_FLOOR_CANVAS_Y = 526;

  // Attempt 1: press R right at spawn -> drops onto rotated floor near x=0 -> walk right to door (<= 5s)
  harness.register('rotate', 'attempt1Bot', async (bot) => {
    bot.tapKey('KeyR');
    await holdUntil(bot, [], (s) => s.hero.grounded && s.hero.y + s.hero.h >= ARENA_FLOOR_CANVAS_Y - 2, 90);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= ARENA_ORIGIN_X + 10.5 * 32, 180);
    return bot.assertOutcome('win', 5);
  });

  // Attempt >= 2 fail: press R right at spawn -> drops onto patched x_new=0..3 floor spikes -> die:spikes
  harness.register('rotate', 'spawnRotateFail', async (bot) => {
    if (bot.snapshot().attempt < 2) {
      harness.levelManager.deaths = 1;
      harness.levelManager.reset(false);
    }
    bot.tapKey('KeyR');
    await holdUntil(bot, [], (s) => s.state !== 'PLAYING', 90);
    return bot.assertOutcome('die:spikes', 4);
  });

  // Attempt >= 2 win: climb Step (3..5, top 2) -> Ledge (6..10, top 4.5) at x≈8 -> press R -> land at x_new≈4.5 -> walk right to door (<= 6s)
  harness.register('rotate', 'attempt2Bot', async (bot) => {
    if (bot.snapshot().attempt < 2) {
      harness.levelManager.deaths = 1;
      harness.levelManager.reset(false);
    }
    // Jump directly from spawn area onto Step (ax=3..5, top ay=2.0 -> canvas bottom <= 526 - 64 = 462)
    await bot.press(['right', 'jump'], 9);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && (ARENA_FLOOR_CANVAS_Y - (s.hero.y + s.hero.h)) >= 1.9 * 32 && (s.hero.x - ARENA_ORIGIN_X) >= 3.9 * 32,
      80
    );
    // Jump from Step onto Ledge (ax=6..10, top ay=4.5 -> canvas bottom = 526 - 144 = 382)
    await bot.press(['right', 'jump'], 20);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && (ARENA_FLOOR_CANVAS_Y - (s.hero.y + s.hero.h)) >= 4.4 * 32 && (s.hero.x - ARENA_ORIGIN_X) >= 7.7 * 32,
      100
    );
    // Wait a moment so vx settles near 0 at ax≈8, then press R to rotate!
    await bot.wait(10);
    bot.tapKey('KeyR');
    // Drop straight down onto new floor y_new=0 around x_new≈4.5 (safely past x=0..3 spikes)
    const landed = await holdUntil(
      bot,
      [],
      (s) => s.hero.grounded && ARENA_FLOOR_CANVAS_Y - (s.hero.y + s.hero.h) <= 4,
      90
    );
    const landedArenaX = (landed.hero.x - ARENA_ORIGIN_X) / 32;
    if (landedArenaX < 4.2 || landedArenaX > 5.0) {
      throw new Error(`Expected attempt2Bot rotated landing at x_new≈4.5, got ${landedArenaX.toFixed(2)}`);
    }
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= ARENA_ORIGIN_X + 10.5 * 32, 120);
    return bot.assertOutcome('win', 6);
  });

  // ── Level 7: pause ("Pause Allowed. Bunty Not.") ────────────────────────────

  // Run continuously without ever pausing -> blocked & sliced by Sweeper -> die:sweeper
  harness.register('pause', 'noPauseFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 240);
    return bot.assertOutcome('die:sweeper', 4);
  });

  // Pause past Sweeper, keep running blindly without jumping Bunty's ball -> die:ball
  harness.register('pause', 'blindRunFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.5 * 32, 120);
    bot.tapKey('KeyP');
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 240);
    return bot.assertOutcome('die:ball', 4);
  });

  // Pause at saw approach, stand inside frozen Sweeper column until 3.0s battery hits 0 -> die:resume_in_saw
  harness.register('pause', 'lateResumeFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.5 * 32, 120);
    bot.tapKey('KeyP');
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 12.2 * 32, 90);
    await holdUntil(bot, [], (s) => s.state !== 'PLAYING', 210);
    return bot.assertOutcome('die:resume_in_saw', 4);
  });

  // Win route: pause past Sweeper (7.5..20.8t), unpause to conserve battery, time FULL jump over Bunty's ball heading left 4..5t ahead -> exit <= 6s with >= 0.3s battery
  harness.register('pause', 'winBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.5 * 32, 120);
    bot.tapKey('KeyP');
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 20.8 * 32, 140);
    bot.tapKey('KeyP'); // Conserve remaining battery (~1.6s >= 0.3s)
    // Wait condition-based until Bunty's ball is heading left and 4..5 tiles ahead of hero
    await bot.until(() => {
      const ball = harness.levelManager.level?.getBallState?.();
      const hx = bot.snapshot().hero.x / 32;
      if (!ball) return false;
      const dist = ball.cxTiles - hx;
      return ball.dir < 0 && dist >= 3.8 && dist <= 5.2;
    }, 180);
    await bot.press(['right', 'jump'], 22);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 29.0 * 32, 120);
    const batAfter = harness.levelManager.level?.getBallState?.()?.batteryS ?? 0;
    if (batAfter < 0.3) {
      throw new Error(`Expected battery >= 0.3s on clear, got ${batAfter.toFixed(2)}s`);
    }
    return bot.assertOutcome('win', 6);
  });

  // ── LVL 03: gaddari ("Gaddari Korbe?") ─────────────────────────────────────
  harness.register('gaddari', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.api?._levelState;
    // Walk from left ledge onto the BRO ferry, then stop & ride
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 232, 120);
    await bot.until(() => getSt()?.broState === 'TELEGRAPH', 240);
    // Hop onto BRO's head during TELEGRAPH window to stomp & stun him
    await bot.press(['right', 'jump'], 5);
    for (let f = 0; f < 60; f++) {
      if (getSt()?.broState === 'STUNNED') break;
      const snap = bot.snapshot();
      const targetX = (getSt()?.broX ?? 540) + 4;
      if (snap.hero.x < targetX - 6) {
        await bot.press(['right'], 1);
      } else {
        await bot.wait(1);
      }
    }
    await holdUntil(
      bot,
      ['right'],
      (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 870,
      180
    );
    return bot.assertOutcome('win', 6);
  });

  // ── Level 1: free_trial ("Bharosa Mat Kar") ────────────────────────────────
  const bharosaClearGap1 = async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.35 * 32, 120);
    await bot.press(['right', 'jump'], 18);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 12.6 * 32, 100);
  };

  harness.register('free_trial', 'winBot', async (bot) => {
    await bharosaClearGap1(bot);
    if (!harness.levelManager.level?.getLevelState?.()?.floorSlid) {
      throw new Error('Expected Beat 1 sliding floor to trigger during GAP_1 jump.');
    }
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 20.6 * 32, 140);
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 27.6 * 32, 160);
    return bot.assertOutcome('win', 6);
  });

  harness.register('free_trial', 'floorSlideFail', async (bot) => {
    // Early short hop from 7.2t crosses x=9.2t midair to trigger slide, then falls into widened 3.4t gap
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.2 * 32, 120);
    await bot.press(['right', 'jump'], 4);
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:floor_slide', 4);
  });

  harness.register('free_trial', 'shyDoorSpikeFail', async (bot) => {
    await bharosaClearGap1(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 160);
    return bot.assertOutcome('die:shy_door_spike', 4);
  });

  // ── Level 8: fine_print ("READ THE FINE PRINT") ─────────────────────────────

  // Route across 3-word sentence ("BUT" -> "ALSO" -> "*T&C") underneath "FREE PASS*" -> Exit (<= 8s)
  harness.register('fine_print', 'winBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.8 * 32, 120);
    await bot.press(['right', 'jump'], 5);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && Boolean(harness.levelManager.level?.getLevelState?.()?.touchedBut),
      100
    );
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 11.3 * 32, 80);
    await bot.press(['right', 'jump'], 5);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && Boolean(harness.levelManager.level?.getLevelState?.()?.touchedAlso),
      100
    );
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 15.6 * 32, 80);
    await bot.press(['right', 'jump'], 5);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && Boolean(harness.levelManager.level?.getLevelState?.()?.touchedTc),
      100
    );
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 19.9 * 32, 80);
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 160);
    return bot.assertOutcome('win', 8);
  });

  // Run right until narrator bait fires, keep running off lip (~8.5t post-coyote) and late-jump panic -> die:believed_narrator
  harness.register('fine_print', 'narratorFail', async (bot) => {
    await holdUntil(
      bot,
      ['right'],
      (s) => Boolean(harness.levelManager.level?.getLevelState?.()?.baitedByNarrator),
      150
    );
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.5 * 32 || s.state !== 'PLAYING', 40);
    await bot.press(['right', 'jump'], 18);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 150);
    return bot.assertOutcome('die:believed_narrator', 4);
  });

  // Full-arc jump from x >= 6.9 directly onto shiny yellow "FREE PASS*" -> slam CLAUSE 4.2 VIOLATED -> die:clause_violated
  harness.register('fine_print', 'clauseTrapFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.9 * 32, 120);
    await bot.press(['right', 'jump'], 22);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:clause_violated', 4);
  });

  // Run right and attempt greedy early jump around x ~ 5.4 (before 7.45 bait) -> fall into pit -> die:ignored_fine_print
  harness.register('fine_print', 'greedyJumpFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.6 * 32, 120);
    await bot.press(['right', 'jump'], 5);
    const baited = harness.levelManager.level?.getLevelState?.()?.baitedByNarrator;
    if (baited) {
      throw new Error('greedyJumpFail unexpectedly triggered narrator bait before 7.45');
    }
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 150);
    return bot.assertOutcome('die:ignored_fine_print', 4);
  });

  // ── Level 9: bass_badla ("BASS KA BADLA") ───────────────────────────────────

  const runBassWinRoute = async (bot) => {
    harness.levelManager.level?.setWorldAmp?.(40);
    await holdUntil(bot, ['right'], (s) => s.hero.x + s.hero.w * 0.5 >= 10.8 * 32, 140);
    await bot.until(() => {
      const st = harness.levelManager.level?.getLevelState?.();
      return Boolean(st && st.speakerUpTiles >= 5.99 && st.sweetLockTriggered);
    }, 90);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.9 * 32, 90);
    await bot.press(['right', 'jump'], 30);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 160);
    return bot.assertOutcome('win', 7);
  };

  // Sweet-spot 40% WORLD AMP elevates speaker cleanly to 6.0t -> full jump to Destination -> Exit (<= 7s)
  harness.register('bass_badla', 'winBot', async (bot) => runBassWinRoute(bot));

  // Default 100% WORLD AMP triggers 180ms red telegraph -> 3 bass rings knockback -> die:bass_blast
  harness.register('bass_badla', 'maxBassFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:bass_blast', 4);
  });

  // 0% WORLD AMP keeps speaker dead flat at y=0 -> full jump from 15.2t edge cannot clear 6.0t Destination -> die:pit
  harness.register('bass_badla', 'muteFail', async (bot) => {
    harness.levelManager.level?.setWorldAmp?.(0);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 15.2 * 32, 160);
    await bot.press(['right', 'jump'], 30);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:pit', 4);
  });

  // Master Mute enabled does NOT disable 40% WORLD AMP lift or level clear! Restores mute cleanly afterwards.
  harness.register('bass_badla', 'muteIndependentWinBot', async (bot) => {
    const audio = harness.levelManager.audio;
    const ui = harness.levelManager.ui;
    const prevMuted = Boolean(audio.muted);
    audio.setMuted(true);
    ui.setMutedState(true);
    try {
      return await runBassWinRoute(bot);
    } finally {
      audio.setMuted(prevMuted);
      ui.setMutedState(prevMuted);
    }
  });

  // ── Level 10: office_hours ("OFFICE HOURS") ─────────────────────────────────

  // Wait 0.30s (inside 0.25s..0.82s beat-1 wait window), sprint continuously through open gate [2.50s, 3.25s) -> Exit <= 5.5s
  harness.register('office_hours', 'winBot', async (bot) => {
    await bot.wait(18); // exact 0.30s @ 60Hz
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 220);
    return bot.assertOutcome('win', 5.5);
  });

  // Immediate sprint from t=0 -> arrives at T_run (2.25s < T_open 2.50s) -> die:too_early
  harness.register('office_hours', 'earlyFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:too_early', 4);
  });

  // Wait until gate turns green (t >= 2.50s), then sprint -> arrives at ~4.75s > T_close (3.25s) -> die:too_late
  harness.register('office_hours', 'lateFail', async (bot) => {
    await bot.until(() => Boolean(harness.levelManager.level?.getLevelState?.()?.isOpen), 200);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 220);
    return bot.assertOutcome('die:too_late', 4);
  });

  // ── Level 11: rage_quit ("RAGE QUIT?") ──────────────────────────────────────

  const dispatchLogicalPointer = (type, lx, ly) => {
    const canvas = document.getElementById('game-canvas');
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + (lx / 960) * rect.width;
    const clientY = rect.top + (ly / 540) * rect.height;
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX,
        clientY,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
        cancelable: true,
      })
    );
  };

  // Drag title bar down into 11.25t pit via real pointer drag (9.375, top=2.1875t), jump across bridge to Exit <= 8s
  harness.register('rage_quit', 'winBot', async (bot) => {
    await holdUntil(
      bot,
      ['right'],
      () => Boolean(harness.levelManager.level?.getDialogLayout?.()?.visible),
      120
    );
    const dlg = harness.levelManager.level.getDialogLayout();
    const startCx = dlg.titleBar.x + dlg.titleBar.w * 0.5;
    const startCy = dlg.y + 12;
    const targetCx = 9.375 * 32 + dlg.w * 0.5;
    const targetCy = 440 - 2.1875 * 32 + 12;

    dispatchLogicalPointer('pointerdown', startCx, startCy);
    dispatchLogicalPointer('pointermove', (startCx + targetCx) * 0.5, (startCy + targetCy) * 0.5);
    dispatchLogicalPointer('pointermove', targetCx, targetCy);
    dispatchLogicalPointer('pointerup', targetCx, targetCy);

    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.8 * 32, 90);
    await bot.press(['right', 'jump'], 28);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 240);
    return bot.assertOutcome('win', 8);
  });

  // Click QUIT GAME -> 300ms fake shutdown -> die:rage_quit
  harness.register('rage_quit', 'quitButtonFail', async (bot) => {
    await holdUntil(
      bot,
      ['right'],
      () => Boolean(harness.levelManager.level?.getDialogLayout?.()?.visible),
      120
    );
    const dlg = harness.levelManager.level.getDialogLayout();
    dispatchLogicalPointer('pointerdown', dlg.quitBtn.x + dlg.quitBtn.w * 0.5, dlg.quitBtn.y + dlg.quitBtn.h * 0.5);
    dispatchLogicalPointer('pointerup', dlg.quitBtn.x + dlg.quitBtn.w * 0.5, dlg.quitBtn.y + dlg.quitBtn.h * 0.5);
    await bot.until((s) => s.state !== 'PLAYING', 60);
    return bot.assertOutcome('die:rage_quit', 4);
  });

  // Click KEEP PLAYING -> 600ms full maximize -> restores cleanly -> direct full jump fails 11.25t pit -> die:pit
  harness.register('rage_quit', 'keepPlayingAndJumpFail', async (bot) => {
    await holdUntil(
      bot,
      ['right'],
      () => Boolean(harness.levelManager.level?.getDialogLayout?.()?.visible),
      120
    );
    const dlg = harness.levelManager.level.getDialogLayout();
    dispatchLogicalPointer('pointerdown', dlg.keepBtn.x + dlg.keepBtn.w * 0.5, dlg.keepBtn.y + dlg.keepBtn.h * 0.5);
    dispatchLogicalPointer('pointerup', dlg.keepBtn.x + dlg.keepBtn.w * 0.5, dlg.keepBtn.y + dlg.keepBtn.h * 0.5);
    if (!harness.levelManager.level.getDialogLayout().maximized) {
      throw new Error('Expected KEEP PLAYING to maximize dialog');
    }
    await bot.wait(40);
    const restored = harness.levelManager.level.getDialogLayout();
    if (restored.maximized || Math.abs(restored.topUpTile - 9.6875) > 0.05) {
      throw new Error(`Expected dialog restore to top=9.6875t, got ${JSON.stringify(restored)}`);
    }
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.0 * 32, 90);
    await bot.press(['right', 'jump'], 30);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:pit', 5);
  });

  // Ignore floating popup and jump straight across 11.25t pit -> die:pit
  harness.register('rage_quit', 'ignorePopupPitFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.0 * 32, 140);
    await bot.press(['right', 'jump'], 30);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:pit', 5);
  });

  // ── Level 12: say_cheese ("SAY CHEESE, GENIUS") ─────────────────────────────

  // Medium controlled short-hop (~100ms = 6 frames inside 67-117ms golden band) clears under CCTV onto DEST -> Exit <= 6s
  harness.register('say_cheese', 'winBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.1 * 32, 90);
    await bot.press(['right', 'jump'], 6); // 100ms controlled hop
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.5 * 32, 180);
    const st = harness.levelManager.level?.getLevelState?.();
    if (st?.caughtOnCamera) {
      throw new Error('winBot unexpectedly triggered CCTV camera during golden hop');
    }
    return bot.assertOutcome('win', 6);
  });

  // Full jump overlaps CCTV laser scan band (115.2..188.8px up) -> 400ms vx freeze -> die:caught_on_camera
  harness.register('say_cheese', 'fullJumpFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.1 * 32, 90);
    await bot.press(['right', 'jump'], 24);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:caught_on_camera', 4);
  });

  // Ultra-short micro-tap (~50ms = 3 frames) clears CCTV laser but falls short of 14.125t DEST -> die:short_tap
  harness.register('say_cheese', 'microTapFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.1 * 32, 90);
    await bot.press(['right', 'jump'], 3);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:short_tap', 4);
  });

  // ── Level 13: sharma_ji ("Sharma Ji Ka Beta") ───────────────────────────────

  // Wait >= 4.25s for banner bridge drop -> run to x ≈ 21.8 -> stomp Sharma Ji head -> Exit <= 8s
  harness.register('sharma_ji', 'winBot', async (bot) => {
    await bot.until(() => {
      const st = harness.levelManager.level?.getLevelState?.();
      return Boolean(st && st.elapsedS >= 4.25 && st.bannerLanded);
    }, 300);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 21.8 * 32, 180);
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.8 * 32, 160);
    if (!harness.levelManager.level?.getLevelState?.()?.sharmaSquashed) {
      throw new Error('Expected Sharma Ji to be squashed by winBot');
    }
    return bot.assertOutcome('win', 8);
  });

  // Run and jump onto Pad 1 right after Sharma Ji turns it red (t ≈ 1.3s) -> die:copied_sharma
  harness.register('sharma_ji', 'copycatFail', async (bot) => {
    await bot.wait(24);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.2 * 32, 80);
    await bot.press(['right', 'jump'], 4);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:copied_sharma', 4);
  });

  // Wait for banner bridge (t >= 4.25s), run straight into Sharma Ji at x=24.5 without jumping -> die:sharma_shove
  harness.register('sharma_ji', 'frontBumpFail', async (bot) => {
    await bot.until(() => {
      const st = harness.levelManager.level?.getLevelState?.();
      return Boolean(st && st.elapsedS >= 4.25 && st.bannerLanded);
    }, 300);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 200);
    return bot.assertOutcome('die:sharma_shove', 7);
  });

  // ── Level 14: bhag_darwaza ("INTERVAL BLOCK: DARWAZA MAHARAJ") ───────────────

  const runBhagPhase1ToStomp1 = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // 1. Prove left wall is SOLID in Intro (early wrap blocked!)
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 2, 60);
    await bot.press('left', 4);
    const introSt = getSt();
    if (!introSt || introSt.phase !== 0 || introSt.earlyWrapAttemptsBlocked <= 0) {
      throw new Error(`Expected solid left wall in Phase 0, got: ${JSON.stringify(introSt)}`);
    }

    // 2. Run across Intro Red Carpet to awaken Boss (x >= 15.0) -> climb onto P_RIGHT (18.0..22.5t)
    await holdUntil(bot, ['right'], () => getSt()?.phase === 1, 180);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 16.5 * 32, 60);
    await bot.wait(12); // Let P_RIGHT lock in cleanly while safe on floor
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 18.8 * 32 && s.hero.y + s.hero.h <= 368, 90);

    // 3. Wait on P_RIGHT (~19.5t) cleanly dodging Spear 2 (y=2.65t) & letting Crouch Charge pass underneath
    while (getSt()?.phase === 1 && getSt()?.subState !== 'P1_STUNNED') {
      const spears = getSt()?.spears || [];
      const threat = spears.find((sp) => sp.yUp > 2.0 && sp.x > 18.5 && sp.x < 22.8);
      if (threat && harness.levelManager.player.grounded) {
        await bot.press('jump', 14);
      } else {
        await bot.wait(2);
      }
    }

    // 4. Stomp Boss #1 cleanly while stunned at x=14.8..16.6t
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 18.3 * 32, 60);
    await bot.press(['left', 'jump'], 10);
    await bot.until(() => getSt()?.phase === 2, 120);
  };

  const runBhagPhase2ToStomp2 = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // Guide rebound cleanly onto P_RIGHT / safe gap [18.5..20.2t] -> climb P_MID -> P_LEFT (7.1t)
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 18.8 * 32, 140);
    if (harness.levelManager.player.x > 20.2 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 19.6 * 32, 60);
    }
    await bot.until(() => getSt()?.subState === 'P2_LIGHTNING' && getSt()?.lightningState === 'IDLE', 340);
    if (harness.levelManager.player.y + harness.levelManager.player.h > 380) {
      await holdUntil(
        bot,
        harness.levelManager.player.x > 19.2 * 32 ? ['left'] : ['right'],
        (s) => Math.abs(s.hero.x - 18.4 * 32) <= 18,
        90
      );
      await bot.press(['right', 'jump'], 14);
      await bot.until((s) => s.hero.grounded && s.hero.y + s.hero.h <= 368, 90);
    }
    // Hop left onto P_MID (10.5..14.5t, y=4.4t)
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 18.5 * 32, 60);
    await bot.press(['left', 'jump'], 16);
    await holdUntil(bot, ['left'], (s) => s.hero.grounded && s.hero.y + s.hero.h <= 305, 110);
    // Walk left off P_MID (drops cleanly onto P_LEFT ~7.1t, right of Boss 4.5..6.3t)
    await holdUntil(bot, ['left'], (s) => !s.hero.grounded && s.hero.x <= 10.2 * 32, 80);
    await holdUntil(bot, ['left'], (s) => s.hero.grounded && s.hero.y + s.hero.h <= 368, 110);
    if (harness.levelManager.player.x < 6.8 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.8 * 32, 60);
    }

    // Wait for P2_CAPE_STUCK and stomp Boss #2 at x=4.5..6.3t
    await bot.until(() => getSt()?.subState === 'P2_CAPE_STUCK', 260);
    await bot.press(['left', 'jump'], 5);
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 5.2 * 32 || getSt()?.phase === 3, 60);
    await bot.until(() => getSt()?.phase === 3, 90);
  };

  // 1. Full 3-Phase Boss Clear (Early wrap blocked -> Stomp #1 -> Stomp #2 -> Shockwave Echo -> Tear Wrap -> Boss Flank WIN)
  harness.register('bhag_darwaza', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await runBhagPhase1ToStomp1(bot);
    await runBhagPhase2ToStomp2(bot);

    // Phase 3: Settle on P_LEFT / floor, wait for Shockwave #1 to cross left and prove tear echo behind Boss
    await bot.until((s) => s.hero.grounded, 120);
    await bot.until(() => getSt()?.subState === 'P3_ACTIVE', 90);
    // Keep hero elevated on P_LEFT if not already, or hop onto P_LEFT cleanly while shockwave passes under
    if (harness.levelManager.player.y + harness.levelManager.player.h > 380) {
      await bot.press(['jump'], 14);
      await bot.until((s) => s.hero.grounded, 90);
    }
    // Wait until Shockwave #1 reaches torn left wall and visibly echoes behind Boss
    await bot.until(() => Boolean(getSt()?.echoedWaveActive), 220);

    // Drop left off torn wall -> emerge at x=29.0 behind shielded Maharaj -> strike bare back!
    await holdUntil(bot, ['left'], (s) => Boolean(getSt()?.defeated) || s.state !== 'PLAYING', 240);
    if (!getSt()?.phase3Wrapped) {
      throw new Error(`Expected phase3Wrapped=true before win, got: ${JSON.stringify(getSt())}`);
    }
    return bot.assertOutcome('win', 8);
  });

  // 2. Phase 1 Front Kick: Run right into Boss front without dodging -> die:boss_kick
  harness.register('bhag_darwaza', 'phase1KickFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 260);
    return bot.assertOutcome('die:boss_kick', 6);
  });

  // 3. Phase 2 Fake Cursed Clone: Clear Phase 1 -> walk into Fake Clone at x=24.5t -> die:mirage_trap
  harness.register('bhag_darwaza', 'phase2MirageFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await runBhagPhase1ToStomp1(bot);
    await bot.until(() => getSt()?.phase === 2 && getSt()?.fakeCloneActive, 120);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:mirage_trap', 6);
  });

  // 4. Phase 3 Magic Top Shield Zap: Clear Phase 1 & 2 -> dodge shockwaves -> jump onto Maharaj's golden shield -> die:shield_zap
  harness.register('bhag_darwaza', 'phase3ShieldFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await runBhagPhase1ToStomp1(bot);
    await runBhagPhase2ToStomp2(bot);
    await bot.until((s) => s.hero.grounded && getSt()?.subState === 'P3_ACTIVE', 140);

    // Drop cleanly off P_LEFT onto LEFT_FLOOR (~8.6t), brake air drift, wait for clear crossing window
    if (harness.levelManager.player.y + harness.levelManager.player.h < 430) {
      await holdUntil(bot, ['right'], (s) => !s.hero.grounded || s.hero.x >= 8.1 * 32, 90);
      await bot.press(['left'], 12);
      await bot.until((s) => s.hero.grounded && s.hero.y + s.hero.h >= 430, 80);
    }
    if (harness.levelManager.player.x < 9.7 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 9.7 * 32, 60);
    }
    for (let step = 0; step < 180; step++) {
      const s = bot.snapshot();
      if (s.state !== 'PLAYING' || getSt()?.phase !== 3) {
        throw new Error(`Unexpected state at pit edge: state=${s.state} phase=${getSt()?.phase}`);
      }
      const hxT = s.hero.x / 32;
      const waves = (getSt()?.shockwaves || []).filter((w) => !w.isEcho);
      const waveBlocking = waves.some((w) => w.x >= hxT - 0.2);
      if (!waveBlocking) break;
      if (s.hero.grounded && waves.some((w) => w.x >= hxT - 0.2 && w.x <= hxT + 4.0)) {
        await bot.press(['jump'], 14);
        await bot.until((st) => st.hero.grounded || st.state !== 'PLAYING', 60);
      } else {
        await bot.wait(2);
      }
    }
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 14.4 * 32, 120);

    // Advance to x ~ 21.8..22.6t while hopping straight UP over any approaching shockwaves
    for (let step = 0; step < 180; step++) {
      const s = bot.snapshot();
      if (s.state !== 'PLAYING' || getSt()?.phase !== 3) {
        throw new Error(`Unexpected state before shield jump: state=${s.state} phase=${getSt()?.phase}`);
      }
      const hxT = s.hero.x / 32;
      const hrT = (s.hero.x + s.hero.w) / 32;
      if (s.hero.grounded && hxT >= 21.6) break;
      const waveAhead = (getSt()?.shockwaves || []).some(
        (w) => !w.isEcho && w.x >= hxT - 0.3 && w.x - hrT <= 4.2
      );
      if (s.hero.grounded && waveAhead) {
        await bot.press(['jump'], 14);
        await bot.until((st) => st.hero.grounded || st.state !== 'PLAYING', 60);
      } else {
        await bot.press(['right'], 2);
      }
    }
    if (harness.levelManager.player.x > 22.8 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 22.4 * 32, 60);
    }

    await bot.press(['right', 'jump'], 16);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 80);
    return bot.assertOutcome('die:shield_zap', 6);
  });

  // 5. Interval Countdown Timeout: Awaken Boss -> stall safely on P_LEFT dodging Spear 2 until 45.0s expires -> die:interval_timeout
  harness.register('bhag_darwaza', 'intervalTimeoutFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await bot.until(() => getSt()?.phase === 1, 260);
    await bot.wait(15);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 3.8 * 32, 60);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.hero.grounded && s.hero.y + s.hero.h <= 368, 90);
    // Sit at x ~ 5.5t on P_LEFT and hop over Spear 2 until intervalRemaining === 0
    while (harness.levelManager.state === 'PLAYING') {
      const st = getSt();
      const spears = st?.spears || [];
      const threat = spears.find((sp) => sp.yUp > 2.0 && sp.x > 5.0 && sp.x < 9.2);
      if (threat && harness.levelManager.player.grounded) {
        await bot.press('jump', 14);
      } else {
        await bot.wait(2);
      }
    }
    return bot.assertOutcome('die:interval_timeout', 5);
  });

  // ── Chapter 2 Step 1 System Tests ───────────────────────────────────────────

  harness.register('sandbox', 'profilerSystemTest', async (bot) => {
    const dt = FIXED_DT;
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`profilerSystemTest failed: ${msg}`);
    };

    // 1. Live 15Hz deterministic sampling on sandbox (12 ticks = exact 3 samples)
    const live = harness.levelManager.playstyleProfiler;
    live.resetAttempt({ slug: 'sandbox', isChapter2: false, finalizePrevious: false, clearAllStats: true });
    await bot.press('right', 12);
    assert(live.data._activeSamples === 3, `expected 3 samples after 12 ticks, got ${live.data._activeSamples}`);
    assert(live.data._holdRightSamples === 3, `expected 3 right samples, got ${live.data._holdRightSamples}`);

    // 2. All 6 archetypes deterministically classified
    const simPlat = [{ x: 0, y: 440, w: 320, h: 100, broken: false, passThrough: false }];
    const makePlayer = (x = 80, vx = 0, grounded = true) => ({ x, y: 406, w: 28, h: 34, vx, grounded });

    // BALANCED (1.0s mixed movement, 1 jump -> low jumpSpamRate, ~0.5 holdRightRatio)
    const pBal = new PlaystyleProfiler();
    pBal.resetAttempt({ slug: 'sys_bal', isChapter2: true });
    for (let i = 0; i < 60; i++) {
      const goRight = i < 24;
      const goLeft = i >= 24 && i < 48;
      pBal.tick(makePlayer(80, goRight ? 180 : goLeft ? -180 : 0), { right: goRight, left: goLeft, jumpHeld: false, jumpJustPressed: i === 30 }, dt);
    }
    assert(pBal.getArchetype() === 'BALANCED', `expected BALANCED, got ${pBal.getArchetype()}`);

    // SPEEDRUNNER
    const pSpeed = new PlaystyleProfiler();
    pSpeed.resetAttempt({ slug: 'sys_speed', isChapter2: true });
    for (let i = 0; i < 32; i++) {
      pSpeed.tick(makePlayer(80 + i * 5, 315), { right: true, left: false, jumpHeld: false, jumpJustPressed: false }, dt);
    }
    assert(pSpeed.getArchetype() === 'SPEEDRUNNER', `expected SPEEDRUNNER, got ${pSpeed.getArchetype()}`);

    // JUMP_ADDICT
    const pJump = new PlaystyleProfiler();
    pJump.resetAttempt({ slug: 'sys_jump', isChapter2: true });
    for (let i = 0; i < 40; i++) {
      pJump.tick(makePlayer(80 + i * 3, 200, i % 10 === 0), { right: true, left: false, jumpHeld: i % 10 < 4, jumpJustPressed: i % 10 === 0 }, dt);
    }
    assert(pJump.getArchetype() === 'JUMP_ADDICT', `expected JUMP_ADDICT, got ${pJump.getArchetype()}`);

    // OVERTHINKER
    const pThink = new PlaystyleProfiler();
    pThink.resetAttempt({ slug: 'sys_think', isChapter2: true });
    for (let i = 0; i < 120; i++) {
      pThink.tick(makePlayer(80, 0, true), { right: false, left: false, jumpHeld: false, jumpJustPressed: false }, dt);
    }
    assert(pThink.getArchetype() === 'OVERTHINKER', `expected OVERTHINKER, got ${pThink.getArchetype()}`);

    // EDGE_CAMPER (two distinct pauses right before x=320 pit edge)
    const pEdge = new PlaystyleProfiler();
    pEdge.resetAttempt({ slug: 'sys_edge', isChapter2: true });
    for (let pauseRun = 0; pauseRun < 2; pauseRun++) {
      for (let i = 0; i < 8; i++) {
        pEdge.tick(makePlayer(280, 180, true), { right: true, left: false }, dt, { platforms: simPlat });
      }
      for (let i = 0; i < 28; i++) {
        pEdge.tick(makePlayer(296, 0, true), { right: false, left: false }, dt, { platforms: simPlat });
      }
    }
    assert(pEdge.data.edgePauseCount >= 2, `expected >= 2 edge pauses, got ${pEdge.data.edgePauseCount}`);
    assert(pEdge.getArchetype() === 'EDGE_CAMPER', `expected EDGE_CAMPER, got ${pEdge.getArchetype()}`);

    // PANIC_CLICKER
    const pClick = new PlaystyleProfiler();
    pClick.resetAttempt({ slug: 'sys_click', isChapter2: true });
    pClick.recordClick(0.2);
    pClick.recordClick(0.5);
    pClick.recordClick(0.8);
    pClick.recordClick(1.1);
    assert(pClick.data.doubleClickRate >= 0.35, `expected doubleClickRate >= 0.35, got ${pClick.data.doubleClickRate}`);
    assert(pClick.getArchetype() === 'PANIC_CLICKER', `expected PANIC_CLICKER, got ${pClick.getArchetype()}`);

    // 3. URL query ?archetype=SPEEDRUNNER override + sanitization
    const prevHref = window.location.href;
    try {
      window.history.replaceState(null, '', '?archetype=SPEEDRUNNER');
      assert(pThink.getArchetype() === 'SPEEDRUNNER', `expected URL override SPEEDRUNNER, got ${pThink.getArchetype()}`);
      window.history.replaceState(null, '', '?archetype=INVALID_FAKE');
      assert(pThink.getArchetype() === 'OVERTHINKER', `expected sanitized fallback OVERTHINKER, got ${pThink.getArchetype()}`);
    } finally {
      window.history.replaceState(null, '', prevHref);
    }

    // 4. Additive kalesh_save_v1.playstyle_v1 persistence preserving Chapter 1 clears
    const seededSave = {
      careerDeaths: 7,
      unlockedIndex: 3,
      lastPlayedIndex: 2,
      cluesUsed: 1,
      cleared: { free_trial: { bestDeaths: 2, clears: 1, code: 'LVL 02', name: 'Free Trial Ended' } },
      deathsBySlug: { free_trial: 2 },
      cluesBySlug: {},
    };
    storageApi.persistSaveData(seededSave);
    const pSave = new PlaystyleProfiler();
    pSave.init(storageApi);
    pSave.resetAttempt({ slug: 'ch2_mock', isChapter2: true });
    for (let i = 0; i < 24; i++) {
      pSave.tick(makePlayer(80 + i * 5, 315), { right: true, left: false }, dt);
    }
    pSave.recordDeath(14.5, 'bonk');

    const rawAfter = JSON.parse(window.localStorage.getItem('kalesh_save_v1') || '{}');
    assert(rawAfter.cleared?.free_trial?.bestDeaths === 2, 'Chapter 1 cleared data wiped!');
    assert(rawAfter.unlockedIndex === 3 && rawAfter.careerDeaths === 7, 'Chapter 1 progression wiped!');
    assert(rawAfter.playstyle_v1?.avgDeathX === 14.5, `expected avgDeathX 14.5, got ${rawAfter.playstyle_v1?.avgDeathX}`);
    assert(rawAfter.playstyle_v1?.totalAttemptsCh2 === 1, `expected totalAttemptsCh2=1, got ${rawAfter.playstyle_v1?.totalAttemptsCh2}`);
    assert(rawAfter.playstyle_v1?.lastTraces?.length === 1, 'expected compacted trace saved');
    assert(PLAYSTYLE_ARCHETYPES.includes(pSave.getSummaryCardData().archetype), 'summary card invalid');

    return { ok: true, slug: 'sandbox', botName: 'profilerSystemTest', actual: 'pass', simSeconds: 0.2 };
  });

  harness.register('sandbox', 'chaosDirectorSystemTest', async (bot) => {
    const dt = FIXED_DT;
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`chaosDirectorSystemTest failed: ${msg}`);
    };

    // 1. Verify completely inert on Chapter 1 levels (sandbox + bhag_darwaza)
    await bot.press('right', 15);
    assert(harness.levelManager.chaosDirector.armed === false, 'ChaosDirector must be unarmed on Chapter 1 sandbox');
    assert(harness.levelManager.chaosDirector.state === CHAOS_STATE.IDLE, 'ChaosDirector must remain IDLE on Chapter 1');

    // 2. Identical Mulberry32 sequences for identical seeds; distinct for different seeds
    const runSequence = (seed) => {
      const cd = new ChaosDirector();
      const transitions = [];
      let simT = 0;
      let teleStart = -1;
      let minTeleObserved = Infinity;
      cd.arm({
        slug: 'ch2_sim',
        attempt: 2,
        seed,
        initialDelaySec: 0.3,
        onTelegraph: () => {
          teleStart = simT;
          transitions.push({ type: 'TELEGRAPH', t: Number(simT.toFixed(3)) });
        },
        onEventStart: (ev) => {
          const waited = simT - teleStart;
          if (waited < minTeleObserved) minTeleObserved = waited;
          transitions.push({ type: 'ACTIVE', id: ev.id, t: Number(simT.toFixed(3)) });
        },
      });
      for (let i = 0; i < 900; i++) {
        simT += dt;
        cd.update(dt, null);
      }
      return { seq: cd.getState().sequenceHistory, transitions, minTeleObserved };
    };

    const runA = runSequence(424242);
    const runB = runSequence(424242);
    const runC = runSequence(987654);
    assert(runA.seq.length >= 2, `expected >= 2 events in 15s, got ${runA.seq.length}`);
    assert(JSON.stringify(runA) === JSON.stringify(runB), 'identical seeds produced divergent chaos sequences!');
    assert(JSON.stringify(runA.seq) !== JSON.stringify(runC.seq), 'distinct seeds should diverge');
    assert(runA.minTeleObserved >= 1.2 - 1e-6, `telegraph too short: ${runA.minTeleObserved}`);

    // 3. Enforce >= 1.2s minimum telegraph even if custom event requests < 1.2s
    const cdMin = new ChaosDirector();
    cdMin.registerEvent('SHORT_REQ_TEST', { label: 'SHORT TEST', telegraphSec: 0.2, activeSec: 1.0, cooldownSec: 1.0 });
    cdMin.arm({ slug: 'ch2_min', attempt: 1, seed: 111, events: ['SHORT_REQ_TEST'], initialDelaySec: 0.1 });
    let teleTicks = 0;
    let sawActive = false;
    for (let i = 0; i < 150; i++) {
      cdMin.update(dt, null);
      const st = cdMin.getState().state;
      if (st === CHAOS_STATE.TELEGRAPH) teleTicks += 1;
      if (st === CHAOS_STATE.ACTIVE) {
        sawActive = true;
        break;
      }
    }
    assert(sawActive && teleTicks >= 72, `expected >= 72 ticks (>=1.2s) in TELEGRAPH, got ${teleTicks}`);

    // 4. Verify ?chaosSeed query override + Paper-Ink drawTelegraph() renders cleanly
    const prevHref = window.location.href;
    try {
      window.history.replaceState(null, '', '?chaosSeed=7777');
      const cdQuery = new ChaosDirector();
      cdQuery.arm({ slug: 'ch2_query', attempt: 1 });
      assert(cdQuery.seed === 7777, `expected query seed 7777, got ${cdQuery.seed}`);
      for (let i = 0; i < 70; i++) cdQuery.update(dt, null);
      assert(cdQuery.state === CHAOS_STATE.TELEGRAPH, `expected TELEGRAPH state for draw check, got ${cdQuery.state}`);
      const offCanvas = document.createElement('canvas');
      offCanvas.width = 960;
      offCanvas.height = 540;
      const offCtx = offCanvas.getContext('2d');
      cdQuery.drawTelegraph(offCtx);
    } finally {
      window.history.replaceState(null, '', prevHref);
    }

    return { ok: true, slug: 'sandbox', botName: 'chaosDirectorSystemTest', actual: 'pass', simSeconds: 0.25 };
  });

  harness.register('sandbox', 'chaosDirectorCh4SystemTest', async () => {
    const dt = FIXED_DT;
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`chaosDirectorCh4SystemTest failed: ${msg}`);
    };

    const cd = new ChaosDirector();
    const desiKeys = [
      'load_shedding', 'jio_rubberband', 'fake_mummy_call', 'half_gravity', 'ulte_kaam',
      'battery_1pct', 'padosi_peek', 'autocorrect_swap', 'bijli_bill', 'cooker_seeti',
    ];
    for (const k of desiKeys) {
      assert(cd.getRegisteredEventIds().includes(k), `missing desi event "${k}"`);
    }

    const mockHero = { x: 100, y: 400, w: 28, h: 34, modifiers: { controlsReversed: false, gravityScale: 1, inputDelayF: 0 } };
    const mockExit = { x: 860, y: 380, w: 42, h: 60, disabled: true, hidden: false, fake: false };
    let delaySet = 0;
    const mockCtx = {
      hero: mockHero,
      world: { exit: mockExit },
      input: { setInputDelayFrames: (f) => { delaySet = f; }, setInputDelay: () => {} },
      audio: harness.levelManager.audio,
    };

    cd.arm({
      slug: 'ch4_fairness_test',
      attempt: 1,
      seed: 12345,
      autoPick: false,
      events: desiKeys,
    });

    // Force half_gravity at frame 30 -> MUST be blocked during first 120 frames
    assert(cd.force('half_gravity', 30) === true, 'force() should accept valid event');
    for (let f = 1; f < 120; f++) {
      cd.update(dt, mockCtx);
      assert(cd.state === CHAOS_STATE.QUEUED, `event bypassed opening 120f window at frame ${f} (state=${cd.state})`);
    }
    // Frame 120 unlocks QUEUED -> TELEGRAPH (min 60f telegraph before ACTIVE)
    cd.update(dt, mockCtx);
    assert(cd.state === CHAOS_STATE.TELEGRAPH, `expected TELEGRAPH at frame 120, got ${cd.state}`);
    let teleF = 1;
    while (cd.state === CHAOS_STATE.TELEGRAPH && teleF < 120) {
      cd.update(dt, mockCtx);
      if (cd.state === CHAOS_STATE.TELEGRAPH) teleF += 1;
    }
    assert(teleF >= 60, `min telegraph < 60f (${teleF})`);
    assert(cd.state === CHAOS_STATE.ACTIVE && cd.getModifiers().gravityScale === 0.55, 'expected half_gravity active modifier');
    assert(Object.keys(mockHero.modifiers).length === 3 && mockHero.modifiers.gravityScale === 0.55, 'hero.modifiers not strictly allow-listed');

    // Cooldown auto-reverts modifiers
    for (let f = 0; f < 260 && cd.state === CHAOS_STATE.ACTIVE; f++) {
      cd.update(dt, mockCtx);
    }
    assert(mockHero.modifiers.gravityScale === 1 && mockHero.modifiers.controlsReversed === false && mockHero.modifiers.inputDelayF === 0, 'modifiers did not auto-revert on cooldown');

    // Wait out cooldown -> test validate(ctx) skip + inputDelayF <= 7 + respawn 90f block + exit 120f block
    while (cd.state !== CHAOS_STATE.IDLE && cd.state !== CHAOS_STATE.QUEUED) cd.update(dt, mockCtx);
    cd.registerEvent('validate_fail_test', { label: 'SKIP ME', isDesi: true, validate: () => false });
    cd.force('validate_fail_test', 0);
    cd.update(dt, mockCtx);
    assert(cd.getLog().some((e) => e.state === 'SKIPPED' && e.eventId === 'validate_fail_test'), 'validate(ctx)=false was not skipped');

    // Interactive bijli_bill in top 55% + click resolution
    cd.force('bijli_bill', 0);
    while (cd.state !== CHAOS_STATE.ACTIVE) cd.update(dt, mockCtx);
    const btn = cd.getActionButtonRect();
    assert(btn && btn.y + btn.h <= 540 * 0.55, `interactive chaos btn outside top 55%: y=${btn?.y}`);
    assert(cd.handlePointerDown({ x: btn.x + 8, y: btn.y + 8 }, mockCtx) === true, 'clicking PAY button should resolve active bill');
    assert(cd.state === CHAOS_STATE.COOLDOWN, 'expected COOLDOWN right after PAY interaction');

    // Exit proximity 120f block
    while (cd.state !== CHAOS_STATE.IDLE) cd.update(dt, mockCtx);
    mockExit.disabled = false;
    mockHero.x = 760; // within 120f of exit at 860
    cd.force('ulte_kaam', 0);
    for (let i = 0; i < 15; i++) cd.update(dt, mockCtx);
    assert(cd.state !== CHAOS_STATE.TELEGRAPH && cd.state !== CHAOS_STATE.ACTIVE, 'event triggered inside 120f exit zone');
    mockExit.disabled = true;

    // Respawn 90f safe block + jio_rubberband <= 7f delay
    cd.notifyRespawn(mockCtx);
    cd.force('jio_rubberband', 0);
    for (let f = 0; f < 89; f++) {
      cd.update(dt, mockCtx);
      assert(cd.state !== CHAOS_STATE.TELEGRAPH && cd.state !== CHAOS_STATE.ACTIVE, `bypassed respawn 90f block at ${f}`);
    }
    cd.update(dt, mockCtx);
    assert(cd.state === CHAOS_STATE.TELEGRAPH, 'expected TELEGRAPH right after 90f respawn window');
    while (cd.state === CHAOS_STATE.TELEGRAPH) cd.update(dt, mockCtx);
    assert(delaySet > 0 && delaySet <= 7 && mockHero.modifiers.inputDelayF === delaySet, 'invalid inputDelayF');
    cd.disarm(mockCtx);
    assert(delaySet === 0 && mockHero.modifiers.inputDelayF === 0, 'disarm must revert inputDelayF');

    // Verify all 7 Chapter 4 synths exist cleanly in AudioManager
    const realAudio = harness.levelManager.audio;
    for (const sk of ['breaker_pop', 'modem_lag', 'phone_ring', 'siren_ticker', 'projector_whir', 'crt_glitch', 'bsod_crash']) {
      assert(realAudio.hasSound(sk), `missing Chapter 4 synth "${sk}"`);
      assert(realAudio.getDuration(sk) > 0.1, `invalid duration for "${sk}"`);
    }

    return { ok: true, slug: 'sandbox', botName: 'chaosDirectorCh4SystemTest', actual: 'pass', simSeconds: 1.0 };
  });

  harness.register('sandbox', 'themeDirectorSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`themeDirectorSystemTest failed: ${msg}`);
    };
    const td = new ThemeDirector();
    assert(td.getEra() === THEME_ERAS.PAPER, 'default era must be paper');
    assert(td.getPalette().shadowOffset === 4, 'paper era shadowOffset must be 4');

    td.setEra('wireframe');
    td.setDetailLevel(0.25);
    assert(td.isWireframe() && td.getDetailLevel() === 0.25, 'wireframe state mismatch');
    assert(td.getPalette().bg === '#FFFFFF' && td.getPalette().shadowOffset === 0, 'wireframe palette mismatch');

    td.setEra('mspaint');
    assert(td.isMsPaint() && td.getPalette().drawGrid === false, 'mspaint palette must disable drafting grid');

    td.setEra('NON_EXISTENT_ERA');
    assert(td.getEra() === THEME_ERAS.PAPER, 'invalid era must sanitize back to paper');

    td.reset();
    assert(td.getEra() === THEME_ERAS.PAPER && td.getDetailLevel() === 1, 'reset must restore paper + full detail');

    return { ok: true, slug: 'sandbox', botName: 'themeDirectorSystemTest', actual: 'pass', simSeconds: 0.05 };
  });

  // ── Level 15 (slot 15 / LVL 16): aadat_ka_aadhaar ("AADAT KA AADHAAR") ─────

  const withQueryArchetype = async (archetypeId, fn) => {
    const prevHref = window.location.href;
    window.history.replaceState(null, '', `?archetype=${encodeURIComponent(archetypeId)}`);
    try {
      harness.levelManager.loadBySlug('aadat_ka_aadhaar');
      return await fn();
    } finally {
      window.history.replaceState(null, '', prevHref);
    }
  };

  const aadhaarClimbToKycKey = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // Beat 1 (SPEED/BALANCED): cross 5.2t -> short hop at 5.8t cleanly over Challan bumper [7.6..9.0t]
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.8 * 32, 120);
    await bot.press(['right', 'jump'], 8);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 9.6 * 32, 90);

    // Jump cleanly across Lower Pit [12.5..15.0t] over "EASY" bait (13.75t, 1.6t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 11.4 * 32, 60);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 15.6 * 32, 100);
    if (harness.levelManager.player.x > 17.2 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 16.9 * 32, 60);
    }

    // Climb STEP_1 (17.5..20.5t, y=2.2t) -> UPPER_RIGHT (16.0..26.8t, y=4.4t) -> KYC KEY (25.0t)
    await bot.press(['right', 'jump'], 13);
    await holdUntil(
      bot,
      ['right'],
      (s) => s.hero.grounded && s.hero.y + s.hero.h <= 376 && s.hero.x >= 19.6 * 32,
      110
    );
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => Boolean(getSt()?.kycGrabbed), 140);
  };

  // 1. Full 4-Beat Clear
  harness.register('aadat_ka_aadhaar', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await aadhaarClimbToKycKey(bot);

    // Beat 3: Return left across Upper Balcony (25.0 -> 6.0t), jumping Biometric Laser & 16.0..13.5t gap
    for (let step = 0; step < 320; step++) {
      const st = getSt();
      if (!st || st.overridePulled) break;
      const s = bot.snapshot();
      if (s.state !== 'PLAYING') {
        throw new Error(`Unexpected state returning left in LVL 16: state=${s.state} lastDeath=${JSON.stringify(harness.levelManager.lastDeath)}`);
      }
      const hxT = s.hero.x / 32;
      const hcT = (s.hero.x + s.hero.w * 0.5) / 32;
      const nearUpperGap = s.hero.grounded && hxT >= 15.6 && hxT <= 16.7;
      const teleNear = st.laserTelegraphing && hcT >= st.laserX - 0.8 && hcT <= st.laserX + 2.4;
      const laserThreat = s.hero.grounded && st.laserActive && Math.abs(st.laserX - hcT) <= 2.3;
      if (teleNear) {
        await bot.wait(2);
      } else if (laserThreat) {
        await bot.press(['jump'], 12);
        await bot.until((sn) => sn.hero.grounded || sn.state !== 'PLAYING', 60);
      } else if (nearUpperGap) {
        const landingUnsafe = st.laserActive && st.laserX >= 9.5 && st.laserX <= 15.2;
        if (landingUnsafe) {
          await bot.wait(4);
        } else {
          await bot.press(['left', 'jump'], 13);
          await holdUntil(bot, ['left'], (sn) => sn.hero.grounded || sn.state !== 'PLAYING', 70);
        }
      } else {
        await bot.press(['left'], 2);
      }
    }
    if (!getSt()?.overridePulled) {
      throw new Error(`Failed to reach Override Lever at x=6.0t: ${JSON.stringify(getSt())}`);
    }

    // Drop safely left off UPPER_LEFT (4.8t) to lower floor (Beat 1 traps now disabled)
    await holdUntil(bot, ['left'], (s) => !s.hero.grounded || s.hero.x <= 4.3 * 32, 90);
    await bot.until((s) => s.hero.grounded && s.hero.y + s.hero.h >= 430, 90);

    // Sprint back right across Lower Pit [12.5..15.0t]
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 11.4 * 32, 140);
    await bot.press(['right', 'jump'], 16);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 16.5 * 32, 100);

    // Beat 4: Trigger OTP trap (>= 20.4t) and jump cleanly over [24.2..25.4t] into Exit Door (27.6t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 22.8 * 32, 120);
    await bot.press(['right', 'jump'], 15);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 100);
    return bot.assertOutcome('win', 8);
  });

  // 2. Speedrunner Challan Trap (?archetype=SPEEDRUNNER) -> die:challan_trap
  harness.register('aadat_ka_aadhaar', 'speedrunnerChallanFail', async (bot) => {
    return withQueryArchetype('SPEEDRUNNER', async () => {
      await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
      return bot.assertOutcome('die:challan_trap', 5);
    });
  });

  // 3. Jump Addict Spike Canopy (?archetype=JUMP_ADDICT) -> die:canopy_spikes
  harness.register('aadat_ka_aadhaar', 'jumpAddictCanopyFail', async (bot) => {
    return withQueryArchetype('JUMP_ADDICT', async () => {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.6 * 32, 90);
      await bot.press(['right', 'jump'], 12);
      await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 60);
      return bot.assertOutcome('die:canopy_spikes', 5);
    });
  });

  // 4. Overthinker Crumbling Floor (?archetype=OVERTHINKER) -> die:overthink_pit
  harness.register('aadat_ka_aadhaar', 'overthinkerFloorFail', async (bot) => {
    return withQueryArchetype('OVERTHINKER', async () => {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 3.6 * 32, 80);
      await bot.until((s) => s.state !== 'PLAYING', 180);
      return bot.assertOutcome('die:overthink_pit', 5);
    });
  });

  // 5. KYC Biometric Laser Failure -> die:biometric_laser
  harness.register('aadat_ka_aadhaar', 'kycLaserFail', async (bot) => {
    await aadhaarClimbToKycKey(bot);
    // Position cleanly at x ~ 17.0t on UPPER_RIGHT directly in the path of the sweeping Biometric Laser
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 17.0 * 32 || s.state !== 'PLAYING', 120);
    await bot.until((s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:biometric_laser', 6);
  });

  // ── Level 16 (slot 16 / LVL 17): jump_ka_emi ("JUMP KA EMI") ──────────────

  const emiClimbToNoc = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // Beat 1: Walk cleanly past fake chalk & overhead Matkas (0 jumps spent)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.85 * 32, 120);

    // Jump #1 across Pit 1 [8.6..10.8t]
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.2 * 32, 90);

    // Beat 2: Walk past +5 FREE JUMPS chest without grabbing loan, to Pit 2 takeoff
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.8 * 32, 90);

    // Jump #2 across Pit 2 [15.5..17.8t], land cleanly on floorRight or directly onto LED_1
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 18.6 * 32, 90);

    // Jump #3 straight up onto LED_1 [18.2..21.2t, top 2.1t] if still below LED_1
    if (bot.snapshot().hero.y > 350) {
      await bot.press(['jump'], 14);
      await bot.until((s) => s.hero.grounded && s.hero.y <= 350, 90);
    }

    // Walk under LED_2 [20.4..23.2t, top 4.1t] & Jump #4 straight up if still below LED_2
    if (bot.snapshot().hero.y > 285) {
      if (bot.snapshot().hero.x < 20.6 * 32) {
        await holdUntil(bot, ['right'], (s) => s.hero.x >= 20.6 * 32, 60);
      }
      await bot.press(['jump'], 14);
      await bot.until((s) => s.hero.grounded && s.hero.y <= 285, 90);
    }

    // Jump #5 early BEFORE Processing Fee edge spike [22.2..22.9t] onto LED_3 [24.0..27.0t, top 5.6t]
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 21.45 * 32, 60);
    await bot.press(['right', 'jump'], 15);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 24.4 * 32, 90);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 236, 90);

    // Collect NOC STAMP @ 25.85..26.75t
    await holdUntil(bot, ['right'], (s) => Boolean(getSt()?.nocGrabbed), 90);
    return getSt();
  };

  const emiDropOffNocLeft = async (bot) => {
    // Walk left off LED_3 edge (24.0t) cleanly down the 22.9..24.0t chimney to floorRight
    await holdUntil(bot, ['left'], (s) => !s.hero.grounded || s.hero.y >= 390, 90);
    if (bot.snapshot().hero.y < 390) {
      await bot.until((s) => s.hero.grounded || s.hero.y >= 390, 90);
      if (bot.snapshot().hero.grounded && bot.snapshot().hero.y < 390) {
        await holdUntil(bot, ['right'], (s) => !s.hero.grounded || s.hero.y >= 390, 60);
      }
    }
    await bot.until((s) => s.hero.grounded && s.hero.y >= 390, 120);
  };

  // 1. Clean Win Bot (<= 7 jumps used, 0 deaths)
  harness.register('jump_ka_emi', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await emiClimbToNoc(bot);
    await emiDropOffNocLeft(bot);

    // Wait safely well left of GST Stamp [26.0..27.1t] until stamp phase is OPEN & safe
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 24.3 * 32, 60);
    await bot.until(() => {
      const st = getSt();
      return st?.gstPhase === 'OPEN' && !st?.gstDangerous;
    }, 180);

    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 29.2 * 32, 90);
    const st = getSt();
    if (!st || st.usedJumps > 7 || st.emiJumps < 0) {
      throw new Error(`Invalid jump budget telemetry at finish: ${JSON.stringify(st)}`);
    }
    return bot.assertOutcome('win', 6);
  });

  // 2. EMI Bounce / Jump Exhaustion -> die:emi_bounce
  harness.register('jump_ka_emi', 'emiBounceFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    // Stay safely at x ~ 1.6t (clear of Beat 1 Matkas) and spend all 7 jumps
    for (let j = 0; j < 7; j++) {
      await bot.press(['jump'], 4);
      await bot.until((s) => s.hero.grounded || s.state !== 'PLAYING', 90);
    }
    const after7 = getSt();
    if (!after7 || after7.emiJumps !== 0 || !after7.emiLocked) {
      throw new Error(`Expected 0 jumps & emiLocked=true after 7 jumps, got ${JSON.stringify(after7)}`);
    }
    await bot.wait(2);
    // Locked attempt #1 (warning) + locked attempt #2 (Bank Seizure)
    await bot.press(['jump'], 3);
    await bot.wait(3);
    await bot.press(['jump'], 3);
    return bot.assertOutcome('die:emi_bounce', 4);
  });

  // 3. Beat 1 Fake Chalk & Dropping Matka Bonk -> die:matka_bonk
  harness.register('jump_ka_emi', 'matkaDropFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.75 * 32, 90);
    for (let i = 0; i < 4; i++) {
      const snap = bot.snapshot();
      if (snap.state !== 'PLAYING') break;
      await bot.press(['jump'], 10);
      await bot.until((s) => s.hero.grounded || s.state !== 'PLAYING', 60);
    }
    return bot.assertOutcome('die:matka_bonk', 6);
  });

  // 4. +5 FREE JUMPS 36% APR Loan Chain Trap -> proves reduced jump fails LED_1 -> die:emi_pit
  harness.register('jump_ka_emi', 'loanChainFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.85 * 32, 120);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.2 * 32, 90);

    // Deliberately position beneath "+5 FREE JUMPS" golden chest @ 13.75..15.0t (y=3.78t) and jump into it
    if (bot.snapshot().hero.x > 14.35 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 14.1 * 32, 60);
    } else if (bot.snapshot().hero.x < 13.8 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.0 * 32, 60);
    }
    await bot.press(['jump'], 18);
    await bot.until((s) => s.hero.grounded && Boolean(getSt()?.loanChestGrabbed), 90);

    const chainedSt = getSt();
    if (!chainedSt?.loanChained || chainedSt.emiJumps <= 5) {
      throw new Error(`Expected loanChained=true & bonus jumps, got ${JSON.stringify(chainedSt)}`);
    }

    // Cross Pit 2 while chained and attempt to climb LED_1 (2.1t) -> reduced 35% jump maxes ~1.54t
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.8 * 32, 60);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 18.2 * 32, 90);

    // Hold full jump beneath LED_1 & measure exact peak pixel Y across every frame
    let minY = 999;
    let leftGround = false;
    await holdUntil(bot, ['jump'], (s) => {
      minY = Math.min(minY, s.hero.y);
      if (!s.hero.grounded) leftGround = true;
      return leftGround && s.hero.grounded;
    }, 90);
    if (minY <= 345) {
      throw new Error(`36% APR chained jump unexpectedly reached LED_1 height (minY=${minY})`);
    }

    // Walk left off floorRight into Pit 2 without Foreclose -> die:emi_pit
    await holdUntil(bot, ['left'], (s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:emi_pit', 6);
  });

  // 5. Final +18% GST Stamp Slam -> die:gst_stamp
  harness.register('jump_ka_emi', 'gstStampFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await emiClimbToNoc(bot);
    await emiDropOffNocLeft(bot);
    // Approach GST Stamp staging spot & walk right straight into active slammed stamp
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 25.0 * 32 || s.state !== 'PLAYING', 60);
    if (bot.snapshot().state === 'PLAYING') {
      await bot.until(() => Boolean(getSt()?.gstDangerous) || bot.snapshot().state !== 'PLAYING', 180);
      if (bot.snapshot().state === 'PLAYING') {
        await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 90);
      }
    }
    return bot.assertOutcome('die:gst_stamp', 6);
  });

  // ── Level 17 (slot 17 / LVL 18): budget_khatam ("BUDGET KHATAM") ───────────

  const budgetClimbToInvestor = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // Beat 1: Cross x=4.2t -> artCutTriggered & wireframe, skip +₹50 bait, cross Pit 1 [9.6..11.8t]
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.3 * 32, 120);
    const beat1St = getSt();
    if (!beat1St?.artCutTriggered || beat1St.era !== 'wireframe') {
      throw new Error(`Expected art cut wireframe era by x=8.3t, got ${JSON.stringify(beat1St)}`);
    }
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 13.7 * 32, 100);

    // Beat 2: Zero budget at 13.4t -> position safely before [TODO: SPIKES] [16.2..17.5t] and clear cleanly
    if (bot.snapshot().hero.x > 14.9 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 14.6 * 32, 60);
    } else if (bot.snapshot().hero.x < 14.3 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.6 * 32, 60);
    }
    await bot.press(['right', 'jump'], 8);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 18.8 * 32, 100);

    // Cross Pit 2 [19.6..22.0t], land on FLOOR_R or PLAT_FUNDING [22.6..25.0t]
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 22.8 * 32, 100);

    if (bot.snapshot().hero.y > 350) {
      await bot.press(['jump'], 14);
      await bot.until((s) => s.hero.grounded && s.hero.y <= 350, 90);
    }

    await holdUntil(bot, ['right'], (s) => Boolean(getSt()?.fundingGrabbed), 90);
    const fundedSt = getSt();
    if (!fundedSt?.doorFixed || fundedSt.era !== 'paper') {
      throw new Error(`Expected paper era & doorFixed after Investor, got ${JSON.stringify(fundedSt)}`);
    }

    // Drop cleanly off right edge of PLAT_FUNDING [25.0t] onto FLOOR_R safely left of Tax Audit [26.2t]
    await holdUntil(bot, ['right'], (s) => !s.hero.grounded || s.hero.y >= 390, 60);
    await bot.until((s) => s.hero.grounded && s.hero.y >= 390, 90);
    return getSt();
  };

  // 1. Clean Win Bot
  harness.register('budget_khatam', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await budgetClimbToInvestor(bot);
    await bot.until(() => getSt()?.auditPhase === 'OPEN' && !getSt()?.auditDangerous, 180);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.8 * 32, 90);
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 +₹50 Coin Bait -> Dev Tax Crush
  harness.register('budget_khatam', 'coinCrushFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.8 * 32, 90);
    await bot.wait(8);
    if (bot.snapshot().hero.x < 7.25 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.35 * 32, 30);
    }
    await bot.press(['jump'], 14);
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:coin_tax_crush', 6);
  });

  // 3. Beat 2 Wireframe Spike Fail
  harness.register('budget_khatam', 'wireframeSpikeFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.9 * 32, 120);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 13.7 * 32, 100);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 90);
    return bot.assertOutcome('die:wireframe_spike', 6);
  });

  // 4. Beat 3 Tax Audit Stamp Fail
  harness.register('budget_khatam', 'taxAuditFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await budgetClimbToInvestor(bot);
    await bot.until(() => Boolean(getSt()?.auditDangerous), 180);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 90);
    return bot.assertOutcome('die:tax_audit', 6);
  });

  // ── Level 18 (slot 18 / LVL 19): darwaza_bhadak_gaya ("DARWAZA BHADAK GAYA") ──

  const paintClimbToUpperDeck = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();

    // Beat 1: Outrun live MS Paint Eraser along FLOOR_LEFT & jump onto STEP_MID [10.6..14.2t, 1.8t]
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.35 * 32, 120);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.y <= 355 && s.hero.x >= 10.6 * 32, 100);

    // Jump from STEP_MID to UPPER_PAINT_DECK [15.6..22.6t, top 3.4t]
    if (bot.snapshot().hero.x < 12.9 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 13.0 * 32, 60);
    }
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.y <= 310, 110);
    await bot.until(() => Boolean(getSt()?.lavaFilled), 30);
    return getSt();
  };

  const paintDropOffUpperDeckToWakeDoor = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    // Run right off UPPER_PAINT_DECK onto BALCONY_ERASER, drop left onto FLOOR_RIGHT, then approach x >= 25.2t cleanly
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 22.8 * 32, 90);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 345, 90);
    await holdUntil(bot, ['left'], (s) => !s.hero.grounded || s.hero.y >= 395, 90);
    await bot.until((s) => s.hero.grounded && s.hero.y >= 395, 90);
    await holdUntil(
      bot,
      ['right'],
      () => {
        const ds = getSt()?.doorState;
        return ds === 'FREEZE' || ds === 'CHASING';
      },
      120
    );
  };

  // 1. Clean Win Bot (Bait Hunter Door -> Climb BALCONY_ERASER -> Stomp ERASER -> Clear Stunned Door)
  harness.register('darwaza_bhadak_gaya', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await paintClimbToUpperDeck(bot);
    await paintDropOffUpperDeckToWakeDoor(bot);

    // Bait chasing Hunter Door leftward & climb onto BALCONY_ERASER [20.2..25.0t, 2.3t]
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 19.3 * 32, 120);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 345, 90);

    // Position onto [ERASER] stomp pad [22.0..23.4t] and wait until Hunter Door runs under to get stunned
    if (bot.snapshot().hero.x < 22.3 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 22.4 * 32, 60);
    } else if (bot.snapshot().hero.x > 23.0 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 22.8 * 32, 60);
    }
    await bot.until(() => Boolean(getSt()?.doorStunned), 180);

    // Drop left off BALCONY_ERASER cleanly onto FLOOR_RIGHT and enter stunned legless Exit Door
    await holdUntil(bot, ['left'], (s) => !s.hero.grounded || s.hero.y >= 395, 90);
    await bot.until((s) => s.hero.grounded && s.hero.y >= 395, 90);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 Stall -> Erased Void Fail
  harness.register('darwaza_bhadak_gaya', 'erasedVoidFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 2.5 * 32, 40);
    await bot.until((s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:erased_void', 6);
  });

  // 3. Beat 1 Pale-Grey Fake Layer Step Fail
  harness.register('darwaza_bhadak_gaya', 'fakeLayerFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.45 * 32, 90);
    await bot.wait(8);
    if (bot.snapshot().state === 'PLAYING') {
      await bot.press(['jump'], 14);
      await bot.until((s) => s.state !== 'PLAYING', 140);
    }
    return bot.assertOutcome('die:fake_layer', 6);
  });

  // 4. Beat 2 CTRL + Z Self-Own Trap
  harness.register('darwaza_bhadak_gaya', 'ctrlZSelfOwnFail', async (bot) => {
    await paintClimbToUpperDeck(bot);
    if (bot.snapshot().hero.x < 18.4 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 18.5 * 32, 60);
    } else if (bot.snapshot().hero.x > 19.3 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 19.0 * 32, 60);
    }
    await bot.wait(8);
    await bot.press(['jump'], 14);
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:ctrl_z_self_own', 6);
  });

  // 5. Beat 3 Hunter Door Stab Fail
  harness.register('darwaza_bhadak_gaya', 'hunterDoorStabFail', async (bot) => {
    await paintClimbToUpperDeck(bot);
    await paintDropOffUpperDeckToWakeDoor(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:hunter_door_stab', 6);
  });

  // ── Level 19 (slot 19 / LVL 20): chashma_laga_le ("CHASHMA LAGA LE") ───────

  const chashmaCrossToStairs = async (bot) => {
    // Jump Pit 1 [6.2..8.2t] -> triggers 1st shrink (1.0 -> 0.88)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.65 * 32, 90);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 8.5 * 32, 90);

    // Walk calmly beneath [ZOOM IN] bait [10.6..11.8t, y=2.1t] to STAIR_1 takeoff @ 14.5t
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.5 * 32, 120);
  };

  const chashmaClimbStair2 = async (bot) => {
    // Hop onto STAIR_1 [15.4..17.8t, 1.6t] releasing right cleanly over center [16.2t]
    await bot.press(['right', 'jump'], 8);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 16.2 * 32, 60);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 366, 90);

    // Hop onto STAIR_2 [18.8..21.4t, 3.1t]
    if (bot.snapshot().hero.x < 17.0 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 17.1 * 32, 60);
    }
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 19.4 * 32, 60);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 318, 90);
  };

  // 1. Clean Win Bot: climbs to [100%] switch -> restores 1.0 scale -> enters full-size Exit Door
  harness.register('chashma_laga_le', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await chashmaCrossToStairs(bot);
    await chashmaClimbStair2(bot);

    // Jump onto STAIR_3 [22.2..25.0t, 4.6t]
    if (bot.snapshot().hero.x < 20.6 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 20.7 * 32, 60);
    }
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 22.8 * 32, 60);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 270, 90);

    // Touch [ 100% ] switch @ 23.05..24.15t
    await holdUntil(bot, ['right'], (s) => Boolean(getSt()?.zoomResetDone), 90);
    await bot.until(() => getSt()?.viewScale >= 0.99, 60);
    const resetSt = getSt();
    if (!resetSt?.zoomResetDone || resetSt.targetScale !== 1) {
      throw new Error(`Expected targetScale 1.0 & zoomResetDone after [100%], got ${JSON.stringify(resetSt)}`);
    }

    // Walk straight right off STAIR_3 (25.0t) onto RIGHT_FLOOR & enter full-size Exit Door
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 150);
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 Over-Zoom 185% + Blind Spike Fail -> die:zoom_blind_spike
  harness.register('chashma_laga_le', 'zoomBlindFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.65 * 32, 90);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 9.9 * 32, 90);

    // Small jump into [ZOOM IN] bait @ 10.45..11.95t so we land before BLIND_SPIKE (13.0..14.0t)
    await bot.press(['right', 'jump'], 6);
    await bot.until(() => Boolean(getSt()?.overZoomActive), 60);
    await bot.until((s) => s.hero.grounded || s.state !== 'PLAYING', 60);
    if (bot.snapshot().state === 'PLAYING') {
      await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    }
    return bot.assertOutcome('die:zoom_blind_spike', 6);
  });

  // 3. Beat 2 Cyan Paint Flood Fail -> die:paint_flood
  harness.register('chashma_laga_le', 'paintFloodFail', async (bot) => {
    await chashmaCrossToStairs(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 16.5 * 32 || s.state !== 'PLAYING', 90);
    await bot.until((s) => s.state !== 'PLAYING', 240);
    return bot.assertOutcome('die:paint_flood', 6);
  });

  // 4. Beat 3 Microscopic Exit Door Bonk Fail -> die:tiny_door_bonk
  harness.register('chashma_laga_le', 'tinyDoorBonkFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await chashmaCrossToStairs(bot);
    await chashmaClimbStair2(bot);

    // Reposition near 19.7t on STAIR_2 so 9-frame jump lands cleanly on STAIR_3 left side (~22.1t, < 23.8t)
    if (bot.snapshot().hero.x > 19.75 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 19.75 * 32, 60);
    } else if (bot.snapshot().hero.x < 19.5 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 19.55 * 32, 60);
    }
    await bot.wait(6);
    await bot.press(['right', 'jump'], 9);
    await bot.until((s) => s.hero.grounded && s.hero.y <= 270, 90);
    if (getSt()?.zoomResetDone) {
      throw new Error(`tinyDoorBonkFail accidentally touched [100%] at x=${bot.snapshot().hero.x}`);
    }
    // Full single continuous 16-frame jump (no JUMP_CUT) vaults high over [100%] past 25.3t, then drops onto RIGHT_FLOOR
    await bot.press(['right', 'jump'], 16);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 25.3 * 32 || s.state !== 'PLAYING', 40);
    await bot.until((s) => s.hero.grounded || s.state !== 'PLAYING', 60);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    if (getSt()?.zoomResetDone) {
      throw new Error(`tinyDoorBonkFail hit [100%] during vault at x=${bot.snapshot().hero.x}, y=${bot.snapshot().hero.y}`);
    }
    return bot.assertOutcome('die:tiny_door_bonk', 6);
  });

  // 5. Shrink Clamp 0.40 & Clean Reset Check
  harness.register('chashma_laga_le', 'shrinkClampCheck', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    for (let i = 0; i < 8; i++) {
      await bot.press(['jump'], 4);
      await bot.until((s) => s.hero.grounded, 90);
    }
    await bot.until(() => getSt()?.viewScale <= 0.405, 60);
    const clamped = getSt();
    if (!clamped || clamped.targetScale !== 0.4 || clamped.viewScale < 0.399 || clamped.viewScale > 0.41) {
      throw new Error(`Expected clamp at 0.40, got ${JSON.stringify(clamped)}`);
    }

    harness.levelManager.reset(false);
    const afterReset = getSt();
    if (!afterReset || afterReset.viewScale !== 1 || afterReset.targetScale !== 1) {
      throw new Error(`Expected 1.0 reset on retry, got ${JSON.stringify(afterReset)}`);
    }
    return {
      ok: true,
      slug: 'chashma_laga_le',
      botName: 'shrinkClampCheck',
      actual: 'pass',
      state: harness.levelManager.state,
      frames: bot.snapshot().frame,
      simSeconds: bot.snapshot().simSeconds,
    };
  });

  // ── Level 21 (slot 21 / LVL 22): signal_gaya ("SIGNAL GAYA") ───────────────

  const signalClimbOverRoof = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    // Run to x = 4.75t and jump cleanly up onto CLOWN_TUNNEL_ROOF (6.2..9.6t, yUp = 1.9t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.75 * 32, 90);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 6.4 * 32 && s.hero.y <= 355, 90);

    // Drop off right side of CLOWN_TUNNEL_ROOF (9.6t) onto FLOOR_1 and trigger Mummy Calling @ 11.2t
    await holdUntil(bot, ['right'], (s) => Boolean(getSt()?.callActive) && s.hero.grounded && s.hero.y >= 395, 120);
    await bot.wait(10); // Let card finish quick drop settle
    return getSt();
  };

  const signalCrossBarsToFloorTv = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    // Approach PIT_SIGNAL takeoff (14.15t)
    if (bot.snapshot().hero.x < 14.0 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.05 * 32, 90);
    } else if (bot.snapshot().hero.x > 14.35 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 14.25 * 32, 60);
    }

    // Jump onto BAR_1 (15.8..17.4t, top 1.3t) & coast squarely onto center (~16.3t)
    await bot.press(['right', 'jump'], 9);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 15.8 * 32 && s.hero.y <= 400, 90);

    // Jump onto BAR_2 (18.4..20.0t, top 2.2t) & coast squarely onto center (~18.9t)
    await bot.press(['right', 'jump'], 9);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 18.2 * 32 && s.hero.y <= 372, 90);

    // Walk right off BAR_2 (20.0t) onto FLOOR_TV (20.6..29.8t, y = 0)
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 20.8 * 32 && s.hero.y >= 395, 120);
    return getSt();
  };

  // 1. Clean Win Bot: Roof jump -> headbutt ACCEPT -> brokentv + bars -> [CH+] -> CH-02 Exit -> WIN
  harness.register('signal_gaya', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await signalClimbOverRoof(bot);

    // Position on FLOOR_1 directly under [ 🟢 ACCEPT ] (12.6..15.1t) and jump headbutt it
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 13.3 * 32, 90);
    await bot.press(['jump'], 10);
    await bot.until((s) => Boolean(getSt()?.callChoice === 'ACCEPT') && s.hero.grounded, 90);

    const acceptedSt = getSt();
    if (!acceptedSt?.signalBarsActive || acceptedSt.era !== 'brokentv') {
      throw new Error(`Expected brokentv era & signalBarsActive after ACCEPT, got ${JSON.stringify(acceptedSt)}`);
    }

    await signalCrossBarsToFloorTv(bot);
    if (getSt()?.channel !== 1 || !getSt()?.exitFake) {
      throw new Error(`Expected initial CH-01 Horror Door on FLOOR_TV, got ${JSON.stringify(getSt())}`);
    }

    // Position under [ 📺 CH+ ] (23.4..24.6t, y = 2.1t) and jump to flip channel to CH-02
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 23.55 * 32, 90);
    await bot.press(['jump'], 10);
    await bot.until(() => getSt()?.channel === 2 && !getSt()?.exitFake, 60);
    await bot.until((s) => s.hero.grounded, 90);

    // Confirm Movie Transition #2 finishes cleanly & walk into CH-02 Exit Door -> WIN
    await bot.until(() => !getSt()?.transitionActive, 60);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.8 * 32, 120);
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 Walk under CLOWN_TUNNEL_ROOF into "100% SAFE SHORTCUT" -> die:clown_shortcut
  harness.register('signal_gaya', 'clownShortcutFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:clown_shortcut', 4);
  });

  // 3. Beat 2 Trigger Mummy's Call & Click [ 🔴 DECLINE ] -> die:mummy_chappal
  harness.register('signal_gaya', 'mummyDeclineFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await signalClimbOverRoof(bot);
    const btn = getSt()?.declineBtn;
    if (!btn) throw new Error('Missing declineBtn layout');
    dispatchLogicalPointer('pointerdown', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);
    dispatchLogicalPointer('pointerup', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);
    if (getSt()?.callChoice !== 'DECLINE') {
      throw new Error(`Expected DECLINE via pointer tap, got ${JSON.stringify(getSt())}`);
    }
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:mummy_chappal', 4);
  });

  // 4. Beat 2 Ignore Mummy's Call & drop straight into PIT_SIGNAL -> die:static_void
  harness.register('signal_gaya', 'staticVoidFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await signalClimbOverRoof(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 150);
    if (getSt()?.signalBarsActive) {
      throw new Error('staticVoidFail should not activate signal bars');
    }
    return bot.assertOutcome('die:static_void', 4);
  });

  // 5. Beat 3 Click ACCEPT, cross Signal Bars, skip [ CH+ ] & walk into CH-01 Door -> die:wrong_channel_ghost
  harness.register('signal_gaya', 'wrongChannelGhostFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await signalClimbOverRoof(bot);
    const btn = getSt()?.acceptBtn;
    if (!btn) throw new Error('Missing acceptBtn layout');
    dispatchLogicalPointer('pointerdown', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);
    dispatchLogicalPointer('pointerup', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);
    if (getSt()?.callChoice !== 'ACCEPT' || getSt()?.era !== 'brokentv') {
      throw new Error(`Expected brokentv after clicking ACCEPT, got ${JSON.stringify(getSt())}`);
    }
    await signalCrossBarsToFloorTv(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:wrong_channel_ghost', 6);
  });

  // ── Level 22 (slot 22 / LVL 23): rang_badalta_duniya ───────────────────────

  const rangCrossToCyan = async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 8.3 * 32, 120);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.4 * 32, 90);
  };

  const rangCrossToMagenta = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await rangCrossToCyan(bot);

    // Walk safely past SPIKE_CEIL_CYAN (11.8..14.2t) then super-bounce onto MAGENTA_LEDGE (16.4..21.4t, 2.6t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 14.7 * 32, 90);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 16.5 * 32, 90);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 16.4 * 32 && s.hero.y <= 360, 120);
    await bot.until(() => Boolean(getSt()?.magentaZoneActive), 10);

    const magSt = getSt();
    if (!magSt?.cyanBoostApplied || !magSt?.magentaZoneActive) {
      throw new Error(`Expected Cyan boost & Magenta invert active, got ${JSON.stringify(magSt)}`);
    }
    return magSt;
  };

  const rangCrossMagentaToRed = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await rangCrossToMagenta(bot);

    // Inverted controls on Magenta: hold LEFT to move RIGHT toward PIT_MAGENTA (21.4..23.4t)
    await holdUntil(bot, ['left'], (s) => s.hero.x >= 20.1 * 32, 120);
    await bot.press(['left', 'jump'], 10);
    await holdUntil(bot, ['left'], (s) => s.hero.x >= 22.85 * 32, 90);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 23.4 * 32 && s.hero.y >= 395, 90);

    const redSt = getSt();
    if (!redSt?.magentaRestored || redSt?.magentaZoneActive) {
      throw new Error(`Expected controls restored past x=22.8t, got ${JSON.stringify(redSt)}`);
    }
    return redSt;
  };

  // 1. Clean Win Bot: Yellow jump -> Cyan bounce -> Magenta inverse LEFT -> sprint through 1% Battery -> WIN
  harness.register('rang_badalta_duniya', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await rangCrossMagentaToRed(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.8 * 32, 140);
    if (!getSt()?.batteryAmbushActive) {
      throw new Error('Expected fake 1% Low Battery ambush to trigger along RED_MELT_FLOOR run');
    }
    return bot.assertOutcome('win', 6);
  });

  // 2. Skid on Yellow Oil floor into PIT_OIL without early jump -> die:oil_slide
  harness.register('rang_badalta_duniya', 'oilSlideFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 180);
    return bot.assertOutcome('die:oil_slide', 4);
  });

  // 3. Jump early at x = 12.6 on Cyan into SPIKE_CEIL_CYAN -> die:moon_bonk
  harness.register('rang_badalta_duniya', 'moonBonkFail', async (bot) => {
    await rangCrossToCyan(bot);
    if (bot.snapshot().hero.x > 13.5 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 12.8 * 32, 90);
    } else if (bot.snapshot().hero.x < 12.4 * 32) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 12.6 * 32, 60);
    }
    await bot.press(['jump'], 14);
    await bot.until((s) => s.state !== 'PLAYING', 90);
    return bot.assertOutcome('die:moon_bonk', 4);
  });

  // 4. Hold Right on Magenta inverted ledge (walks left off edge into spikes) -> die:magenta_brain_lag
  harness.register('rang_badalta_duniya', 'magentaReverseFail', async (bot) => {
    await rangCrossToMagenta(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 140);
    return bot.assertOutcome('die:magenta_brain_lag', 4);
  });

  // 5. Stop at x = 24.5 when Fake 1% Battery hits & fall through melting red tile -> die:battery_panic
  harness.register('rang_badalta_duniya', 'batteryPanicFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await rangCrossMagentaToRed(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 24.4 * 32 && Boolean(getSt()?.batteryAmbushActive), 90);
    await bot.wait(65);
    return bot.assertOutcome('die:battery_panic', 4);
  });

  // ── Level 23 (slot 23 / LVL 24): breaking_kalesh ("BREAKING KALESH") ──────

  const breakingCrossTickerToMid = async (bot) => {
    // Jump BACK_SPIKE_TRAP (2.2..3.0t) cleanly from spawn (x = 1.2t) onto ~3.8t of TICKER_CONVEYOR
    await bot.press(['right', 'jump'], 8);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 3.1 * 32, 60);

    // Hop Mic Spike 1 (6.0..6.6t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.9 * 32, 90);
    await bot.press(['right', 'jump'], 8);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 6.8 * 32, 90);

    // Hop Mic Spike 2 (9.0..9.6t) & land cleanly around 10.8..11.6t before CRUSHER_1 trigger (12.3t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 7.95 * 32, 90);
    await bot.press(['right', 'jump'], 8);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 9.9 * 32, 90);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 11.8 * 32, 60);
  };

  const breakingPassCrushersToVolBtn = async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    const getC = (idx) => getSt()?.crushers?.[idx];
    await breakingCrossTickerToMid(bot);

    // Bait CRUSHER_1 (trigger @ 12.3t), step back onto 11.9t, wait until RISE >= 1.6t
    await holdUntil(bot, ['right'], () => getC(0)?.phase === 'SHAKE', 60);
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 11.9 * 32, 45);
    await bot.until(() => getC(0)?.phase === 'RISE' && getC(0).bottomT >= 1.6, 120);

    // Cross into pocket (15.0..16.0t), trigger CRUSHER_2 (@ 15.8t), step back cleanly into pocket center, wait for RISE >= 1.6t
    await holdUntil(bot, ['right'], () => getC(1)?.phase === 'SHAKE', 120);
    if (bot.snapshot().hero.x > 15.38 * 32) {
      await holdUntil(bot, ['left'], (s) => s.hero.x <= 15.38 * 32, 45);
    }
    await bot.until(() => getC(1)?.phase === 'RISE' && getC(1).bottomT >= 1.6, 120);

    // Position calmly below [ 🔊 VOL + ] button (18.4..19.6t center ~18.7t after decel)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 18.3 * 32, 120);
    return getSt();
  };

  // 1. Clean Win Bot: Cross ticker + crushers + hit [VOL+] 4x -> cross VOL 100% bridge -> WIN
  harness.register('breaking_kalesh', 'winBot', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await breakingPassCrushersToVolBtn(bot);

    // Trigger [ 🔊 VOL + ] 4 times cleanly (2x headbutt + 2x click, or 4x headbutt with >= 0.20s debounce)
    for (let hit = 1; hit <= 4; hit++) {
      await bot.until(() => !getSt()?.volDebounceActive, 30);
      await bot.press(['jump'], 9);
      await bot.until((s) => getSt()?.volLevel === hit && s.hero.grounded, 90);
    }

    const bridgeSt = getSt();
    if (bridgeSt?.volLevel !== 4 || bridgeSt.bridgeWidthTiles < 5.1) {
      throw new Error(`Expected VOL 100% full bridge (5.2t), got ${JSON.stringify(bridgeSt)}`);
    }

    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING' || s.hero.x >= 28.8 * 32, 160);
    return bot.assertOutcome('win', 6);
  });

  // 2. Step onto TICKER_CONVEYOR (x = 4.2t) & stop until shoved into BACK_SPIKE_TRAP -> die:ticker_shred
  harness.register('breaking_kalesh', 'tickerShredFail', async (bot) => {
    await bot.press(['right', 'jump'], 8);
    await bot.until((s) => s.hero.grounded && s.hero.x >= 3.1 * 32, 60);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.2 * 32, 60);
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:ticker_shred', 4);
  });

  // 3. Stand still at x = 13.6t under CRUSHER_1 until flattened -> die:breaking_crushed
  harness.register('breaking_kalesh', 'breakingCrushedFail', async (bot) => {
    await breakingCrossTickerToMid(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 13.5 * 32, 60);
    await bot.until((s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:breaking_crushed', 4);
  });

  // 4. Skip [VOL+] and jump straight into 5.2t PIT_TRP_VOID -> die:trp_pit
  harness.register('breaking_kalesh', 'trpPitFail', async (bot) => {
    await breakingPassCrushersToVolBtn(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== 'PLAYING', 120);
    return bot.assertOutcome('die:trp_pit', 4);
  });

  // 5. Hit [ 🔊 VOL + ] 5 times (using real canvas pointer tap) -> die:volume_overload
  harness.register('breaking_kalesh', 'volumeOverloadFail', async (bot) => {
    const getSt = () => harness.levelManager.level?.getLevelState?.();
    await breakingPassCrushersToVolBtn(bot);
    const vb = getSt()?.volBtn;
    if (!vb) throw new Error('Missing volBtn layout');
    for (let hit = 1; hit <= 5; hit++) {
      await bot.until(() => !getSt()?.volDebounceActive, 30);
      dispatchLogicalPointer('pointerdown', vb.x + vb.w * 0.5, vb.y + vb.h * 0.5);
      dispatchLogicalPointer('pointerup', vb.x + vb.w * 0.5, vb.y + vb.h * 0.5);
      await bot.wait(14);
    }
    if (getSt()?.volLevel !== 5) {
      throw new Error(`Expected volLevel=5 overload, got ${JSON.stringify(getSt())}`);
    }
    await bot.until((s) => s.state !== 'PLAYING', 60);
    return bot.assertOutcome('die:volume_overload', 4);
  });

  // ── System Tests: IntroCutscene & RoastDirector ────────────────────────────
  harness.register('sandbox', 'introCutsceneSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`introCutsceneSystemTest failed: ${msg}`);
    };
    const realAudio = harness.levelManager.audio;
    assert(INTRO_TOTAL_TICKS === 1200, `Expected INTRO_TOTAL_TICKS=1200, got ${INTRO_TOTAL_TICKS}`);
    assert(INTRO_PANEL_PATHS.length === 6, `Expected 6 intro panels, got ${INTRO_PANEL_PATHS.length}`);

    for (const src of INTRO_PANEL_PATHS) {
      assert(!src.startsWith('/'), `Asset path must be relative: ${src}`);
      const resp = await fetch(src);
      assert(resp.status === 200, `Expected HTTP 200 for ${src}, got ${resp.status}`);
    }

    const playedCues = [];
    const cueTicks = {};
    let currentTick = 0;

    const mockAudio = {
      play: (key) => {
        playedCues.push(key);
        cueTicks[key] = cueTicks[key] || [];
        cueTicks[key].push(currentTick);
        const resolved = realAudio.resolveSoundKey(key);
        assert(Boolean(resolved), `Unresolved audio key: ${key}`);
        assert(realAudio.hasSound(key), `Missing sound fallback for: ${key}`);
      },
    };

    let completedCount = 0;
    let skipCount = 0;
    const cutscene = new IntroCutscene({
      audio: mockAudio,
      onComplete: () => {
        completedCount += 1;
      },
      onSkip: () => {
        skipCount += 1;
      },
    });

    const preloaded = await cutscene.preload();
    assert(preloaded === true, 'Expected all 6 WebP panels to preload cleanly');

    cutscene.start();
    const ctx = harness.levelManager.renderer.ctx;
    const actsSeen = new Set();
    for (let i = 0; i < INTRO_TOTAL_TICKS; i++) {
      currentTick = i;
      const st = cutscene.step(1);
      assert(Number.isFinite(st.tick) && Number.isFinite(st.act) && Number.isFinite(st.seconds), `NaN state at tick ${i}`);
      actsSeen.add(st.act);
      if (
        i % 60 === 0 ||
        i === 168 ||
        i === 227 ||
        i === 228 ||
        i === 324 ||
        i === 435 ||
        i === 444 ||
        i === 636 ||
        i === 732 ||
        i === 828 ||
        i === 912 ||
        i === 936 ||
        i === 1044 ||
        i === 1104 ||
        i === 1170 ||
        i === 1199
      ) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        cutscene.draw(ctx);
        ctx.restore();
      }
    }

    const endSt = cutscene.getState();
    assert(actsSeen.size === 6, `Expected 6 acts, saw ${[...actsSeen].join(',')}`);
    assert(endSt.completed === true && endSt.active === false, `Expected completed state, got ${JSON.stringify(endSt)}`);
    assert(endSt.tick === INTRO_TOTAL_TICKS, `Expected tick=${INTRO_TOTAL_TICKS}, got ${endSt.tick}`);
    assert(completedCount === 1, `Expected 1 onComplete callback, got ${completedCount}`);

    // Verify all 10 Intro SFX cues fired deterministically on expected ticks
    const expectedSfx = [
      'mouse_click_bait',
      'dramatic_serial_sting',
      'vortex_suck_in',
      'glitch_error_pop',
      'bp_thump_fast',
      'whip_pan_whoosh',
      'cartoon_tiptoe',
      'fake_win_rip',
      'eyebrow_slam_boom',
      'title_slam_hit',
    ];
    for (const cue of expectedSfx) {
      assert(playedCues.includes(cue), `Expected intro SFX cue "${cue}" to fire`);
    }
    assert(cueTicks.glitch_error_pop?.join(',') === '264,306,348', `Unexpected glitch_error_pop ticks: ${cueTicks.glitch_error_pop}`);
    assert(cueTicks.bp_thump_fast?.join(',') === '480,540,600', `Unexpected bp_thump_fast ticks: ${cueTicks.bp_thump_fast}`);

    // Test mid-cutscene SKIP >> skips cleanly
    cutscene.start();
    cutscene.step(120);
    const didSkip = cutscene.skip();
    assert(didSkip === true && skipCount === 1, 'Expected SKIP >> to trigger onSkip cleanly');
    assert(cutscene.getState().active === false && cutscene.getState().skipped === true, 'Expected skipped=true & inactive');

    cutscene.start();
    cutscene.step(60);
    assert(cutscene.handlePointerDown(900, 24) === true && skipCount === 2, 'Expected top-right bar tap to trigger skip');

    return { ok: true, slug: 'sandbox', botName: 'introCutsceneSystemTest', actual: 'pass', simSeconds: 0.1 };
  });

  harness.register('sandbox', 'roastDirectorSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`roastDirectorSystemTest failed: ${msg}`);
    };
    const realAudio = harness.levelManager.audio;
    const rd = new RoastDirector();

    // 1. Intro skipped
    const skipRes = rd.onIntroSkipped();
    assert(skipRes?.code === 'intro_skipped' && skipRes?.sfxKey === 'fake_ping_bait', 'Intro skip roast mismatch');

    // 2. 99% fail takes priority over instant spawn death
    const chokeRes = rd.onDeath({ levelSlug: 'sandbox', deathX: 26.5, doorX: 27.5, attemptAgeSec: 0.5, deathCount: 1, localHour: 14 });
    assert(chokeRes?.sfxKey === 'dramatic_serial_sting' && chokeRes?.code === 'choke_99', `Expected 99% choke, got ${JSON.stringify(chokeRes)}`);

    // 3. Instant <= 1.1s spawn death -> sarcastic_claps
    const fastRes = rd.onDeath({ levelSlug: 'sandbox', deathX: 4.0, doorX: 27.5, attemptAgeSec: 0.85, deathCount: 1, localHour: 14 });
    assert(
      fastRes?.sfxKey === 'sarcastic_claps' && fastRes?.code === 'instant_spawn_death',
      `Expected sarcastic_claps instant death, got ${JSON.stringify(fastRes)}`
    );

    // 4. 3x same-spot victim within 1.2 tiles -> text roast on #1/#2, meri_jung_sad + repeat_spot on #3
    rd.resetLevel('trap_test');
    const r1 = rd.onDeath({ levelSlug: 'trap_test', deathX: 12.1, doorX: 28.0, attemptAgeSec: 3.0, deathCount: 1, localHour: 14 });
    const r2 = rd.onDeath({ levelSlug: 'trap_test', deathX: 12.6, doorX: 28.0, attemptAgeSec: 3.0, deathCount: 2, localHour: 14 });
    const r3 = rd.onDeath({ levelSlug: 'trap_test', deathX: 12.3, doorX: 28.0, attemptAgeSec: 3.0, deathCount: 3, localHour: 14 });
    assert(
      r1?.code === 'text_roast' && r2?.code === 'text_roast',
      `Expected text_roast before 3rd hit, got r1=${JSON.stringify(r1)} r2=${JSON.stringify(r2)}`
    );
    assert(
      r3?.code === 'repeat_spot' && r3?.sfxKey === 'meri_jung_sad',
      `Expected repeat spot meri_jung_sad on 3rd hit, got ${JSON.stringify(r3)}`
    );

    // 5. Late-night player roast on death #2 once per session
    rd.resetSession();
    rd.resetLevel('night_test');
    rd.onDeath({ levelSlug: 'night_test', deathX: 5.0, doorX: 28.0, attemptAgeSec: 3.0, deathCount: 1, localHour: 2 });
    const ln1 = rd.onDeath({ levelSlug: 'night_test', deathX: 8.0, doorX: 28.0, attemptAgeSec: 3.0, deathCount: 2, localHour: 2 });
    assert(ln1?.code === 'late_night' && ln1?.sfxKey === 'fake_ping_bait', `Expected late night roast, got ${JSON.stringify(ln1)}`);

    // 6. Idle >= 4.5s once per attempt
    let idleRes = null;
    for (let i = 0; i < 280; i++) {
      const hit = rd.updateIdle(FIXED_DT, { isPlaying: true, isGrounded: true, isMoving: false });
      if (hit) idleRes = hit;
    }
    assert(idleRes?.code === 'idle_stall', `Expected idle_stall roast at 4.5s, got ${JSON.stringify(idleRes)}`);

    // 7. Manual restart -> meri_jung_sad & High-BP pulse rate limit
    const mrRes = rd.onManualRestart();
    assert(mrRes?.code === 'manual_restart' && mrRes?.sfxKey === 'meri_jung_sad', `Expected meri_jung_sad on manual_restart, got ${JSON.stringify(mrRes)}`);
    const p1 = rd.onRespawn({ deathCount: 8, simSeconds: 10.0 });
    const p2 = rd.onRespawn({ deathCount: 9, simSeconds: 11.0 });
    assert(p1?.sfxKey === 'bp_thump_fast' && !p2, 'Expected rate-limited bp_thump_fast');

    // 8. Verify all 10 copyright-safe Pack 3 shared MP3 files return HTTP 200 and register cleanly
    const pack3Entries = Object.entries(PACK3_SOUND_PATHS);
    assert(pack3Entries.length === 10, `Expected 10 Pack 3 shared MP3 entries, got ${pack3Entries.length}`);
    for (const [key, url] of pack3Entries) {
      assert(!url.startsWith('/'), `Asset path must be relative: ${url}`);
      assert(realAudio.resolveSoundKey(key) === key, `Real Pack 3 sound "${key}" shadowed by alias: ${realAudio.resolveSoundKey(key)}`);
      assert(realAudio.hasSound(key), `Missing Pack 3 registration for ${key}`);
      const resp = await fetch(url);
      assert(resp.status === 200, `Expected HTTP 200 for ${url}, got ${resp.status}`);
    }

    // 9. Verify upgraded wishlist aliases resolve cleanly with zero warnings
    const upgradedAliases = {
      eyebrow_slam_boom: 'title_slam_hit',
      budget_expired_stamp: 'title_slam_hit',
      door_rage_roar: 'kanchana_jumpscare',
      abbe_yaar_sigh: 'meri_jung_sad',
      browser_popup_ding: 'glitch_error_pop',
      windows_freeze_buzz: 'glitch_error_pop',
      emi_bounce_siren: 'kyc_rejected_buzzer',
      loan_chain_clang: 'vault_unlock_clank',
      paint_flood_alarm: 'paint_bucket_splash',
      magnifier_pop_ding: 'aadhaar_scan_beep',
      phone_ring_mummy: 'whatsapp_ping',
      tv_static_snap: 'record_scratch',
    };
    for (const [alias, target] of Object.entries(upgradedAliases)) {
      assert(realAudio.resolveSoundKey(alias) === target, `Expected alias "${alias}" -> "${target}", got "${realAudio.resolveSoundKey(alias)}"`);
      assert(realAudio.hasSound(alias), `Missing audio target for upgraded alias ${alias}`);
    }

    // 10. Existing roast & meme channel helpers work cleanly
    for (const k of ['fake_win_rip', 'dramatic_serial_sting', 'abbe_yaar_sigh', 'cartoon_tiptoe', 'fake_ping_bait', 'bp_thump_fast', 'vortex_suck_in', 'eyebrow_slam_boom']) {
      assert(realAudio.hasSound(k), `Missing audio fallback for ${k}`);
    }
    assert(realAudio.getChannelForKey('dramatic_serial_sting') === 'meme', 'dramatic_serial_sting should use meme channel');
    assert(realAudio.getChannelForKey('kanchana_jumpscare') === 'meme', 'kanchana_jumpscare should use meme channel');
    assert(realAudio.getChannelForKey('meri_jung_sad') === 'meme', 'meri_jung_sad should use meme channel');
    assert(realAudio.getChannelForKey('sarcastic_claps') === 'meme', 'sarcastic_claps should use meme channel');
    realAudio.stopLongMemeStings?.();

    // 11. Verify BUILT_LEVEL_COUNT === 45, slots 20..44, & Era 3 brokentv transition
    const lvls = harness.levelManager.levels;
    assert(lvls.length === 45, `Expected 45 built levels, got ${lvls.length}`);
    assert(lvls[20]?.slug === 'chhod_de_bhai' && lvls[20]?.isStub === true, `Expected LVL 21 chhod_de_bhai stub at slot 20, got ${lvls[20]?.slug}`);
    assert(lvls[21]?.slug === 'signal_gaya' && lvls[21]?.code === 'LVL 22', `Expected LVL 22 signal_gaya at slot 21, got ${lvls[21]?.slug}`);
    assert(lvls[22]?.slug === 'rang_badalta_duniya' && lvls[22]?.code === 'LVL 23', `Expected LVL 23 rang_badalta_duniya at slot 22, got ${lvls[22]?.slug}`);
    assert(lvls[23]?.slug === 'breaking_kalesh' && lvls[23]?.code === 'LVL 24', `Expected LVL 24 breaking_kalesh at slot 23, got ${lvls[23]?.slug}`);
    assert(lvls[24]?.slug === 'aawaz_aa_gayi' && lvls[24]?.code === 'LVL 25', `Expected LVL 25 aawaz_aa_gayi at slot 24, got ${lvls[24]?.slug}`);
    assert(lvls[25]?.slug === 'chai_break' && lvls[25]?.code === 'LVL 26', `Expected LVL 26 chai_break at slot 25, got ${lvls[25]?.slug}`);
    assert(lvls[26]?.slug === 'chori_checker' && lvls[26]?.code === 'LVL 27', `Expected LVL 27 chori_checker at slot 26, got ${lvls[26]?.slug}`);
    assert(lvls[27]?.slug === 'padosi_mouse' && lvls[27]?.code === 'LVL 28', `Expected LVL 28 padosi_mouse at slot 27, got ${lvls[27]?.slug}`);
    assert(lvls[28]?.slug === 'tota_jyotish' && lvls[28]?.code === 'LVL 29', `Expected LVL 29 tota_jyotish at slot 28, got ${lvls[28]?.slug}`);
    assert(lvls[29]?.slug === 'ab_tu_troll' && lvls[29]?.code === 'LVL 30', `Expected LVL 30 ab_tu_troll at slot 29, got ${lvls[29]?.slug}`);
    assert(lvls[30]?.slug === 'report_card' && lvls[30]?.code === 'LVL 31', `Expected LVL 31 report_card at slot 30, got ${lvls[30]?.slug}`);
    assert(lvls[31]?.slug === 'phantom_save' && lvls[31]?.code === 'LVL 32', `Expected LVL 32 phantom_save at slot 31, got ${lvls[31]?.slug}`);
    assert(lvls[32]?.slug === 'tomb_ladder' && lvls[32]?.code === 'LVL 33', `Expected LVL 33 tomb_ladder at slot 32, got ${lvls[32]?.slug}`);
    assert(lvls[33]?.slug === 'eye_exam' && lvls[33]?.code === 'LVL 34', `Expected LVL 34 eye_exam at slot 33, got ${lvls[33]?.slug}`);
    assert(lvls[34]?.slug === 'bahar_nikal' && lvls[34]?.code === 'LVL 35', `Expected LVL 35 bahar_nikal at slot 34, got ${lvls[34]?.slug}`);
    assert(lvls[35]?.slug === 'nakal_kaagaz' && lvls[35]?.code === 'LVL 36', `Expected LVL 36 nakal_kaagaz at slot 35, got ${lvls[35]?.slug}`);
    assert(lvls[36]?.slug === 'thief_trail' && lvls[36]?.code === 'LVL 37', `Expected LVL 37 thief_trail at slot 36, got ${lvls[36]?.slug}`);
    assert(lvls[37]?.slug === 'time_moves' && lvls[37]?.code === 'LVL 38', `Expected LVL 38 time_moves at slot 37, got ${lvls[37]?.slug}`);
    assert(lvls[38]?.slug === 'mita_de' && lvls[38]?.code === 'LVL 39', `Expected LVL 39 mita_de at slot 38, got ${lvls[38]?.slug}`);
    assert(lvls[39]?.slug === 'hud_campfire' && lvls[39]?.code === 'LVL 40', `Expected LVL 40 hud_campfire at slot 39, got ${lvls[39]?.slug}`);
    assert(lvls[40]?.slug === 'long_shadow' && lvls[40]?.code === 'LVL 41', `Expected LVL 41 long_shadow at slot 40, got ${lvls[40]?.slug}`);
    assert(lvls[41]?.slug === 'galat_sikha' && lvls[41]?.code === 'LVL 42', `Expected LVL 42 galat_sikha at slot 41, got ${lvls[41]?.slug}`);
    assert(lvls[42]?.slug === 'heist_phase' && lvls[42]?.code === 'LVL 43', `Expected LVL 43 heist_phase at slot 42, got ${lvls[42]?.slug}`);
    assert(lvls[43]?.slug === 'bas_kar' && lvls[43]?.code === 'LVL 44', `Expected LVL 44 bas_kar at slot 43, got ${lvls[43]?.slug}`);
    assert(lvls[44]?.slug === 'tu_kaun_hai' && lvls[44]?.code === 'LVL 45', `Expected LVL 45 tu_kaun_hai at slot 44, got ${lvls[44]?.slug}`);

    const td = new ThemeDirector();
    td.setEra(THEME_ERAS.MSPAINT);
    td.setEra(THEME_ERAS.BROKENTV, { transition: true, fromEra: THEME_ERAS.MSPAINT, durationTicks: 45 });
    assert(td.getEra() === 'brokentv' && td.isBrokenTv() && td.isTransitioning(), 'Expected active 45-tick brokentv transition');
    assert(td.getPalette().bg === '#111318' && td.getPalette().ink === '#22FF66' && td.getPalette().innerShade === '#0B3D1A', 'Broken TV palette mismatch');
    for (let i = 0; i < 45; i++) td.update(FIXED_DT);
    assert(!td.isTransitioning(), 'Expected Movie Transition #2 to finish at tick 45');

    // 12. Deterministic text roast category rotation, 360-tick ambient cooldown, & 300ms silence bonk
    const isoPlayLog = [];
    const isoToastLog = [];
    const isoRd = new RoastDirector({
      audio: {
        play: (k, v) => isoPlayLog.push({ type: 'sfx', key: k, vol: v }),
      },
      ui: {
        showToast: (txt) => isoToastLog.push(txt),
      },
    });

    // 12a. near_miss rotation + non-repeating taglines
    const nm1 = isoRd.onDeath({ levelSlug: 'nm_test', deathX: 27.0, doorX: 28.0, attemptAgeSec: 3.0 });
    const nm2 = isoRd.onDeath({ levelSlug: 'nm_test', deathX: 27.1, doorX: 28.0, attemptAgeSec: 3.0 });
    const nm3 = isoRd.onDeath({ levelSlug: 'nm_test', deathX: 27.2, doorX: 28.0, attemptAgeSec: 3.0 });
    assert(
      nm1?.sfxKey === 'dramatic_serial_sting' &&
        nm1?.tagline &&
        nm2?.tagline &&
        nm3?.tagline &&
        nm1.tagline !== nm2.tagline &&
        nm2.tagline !== nm3.tagline,
      `Expected sequential near_miss taglines, got ${JSON.stringify([nm1, nm2, nm3])}`
    );

    // 12b. repeated_death <-> ai_profiling alternation on 3x repeat spot
    isoRd.resetSession();
    isoRd.resetLevel('rep_test');
    isoRd.onDeath({ levelSlug: 'rep_test', deathX: 10.0, doorX: 28.0, attemptAgeSec: 3.0 }); // 1
    isoRd.onDeath({ levelSlug: 'rep_test', deathX: 10.2, doorX: 28.0, attemptAgeSec: 3.0 }); // 2
    const repA = isoRd.onDeath({ levelSlug: 'rep_test', deathX: 10.1, doorX: 28.0, attemptAgeSec: 3.0 }); // 3
    const repB = isoRd.onDeath({ levelSlug: 'rep_test', deathX: 10.1, doorX: 28.0, attemptAgeSec: 3.0 }); // 4
    assert(
      repA?.category === ROAST_CATEGORIES.REPEATED_DEATH &&
        repB?.category === ROAST_CATEGORIES.AI_PROFILING &&
        repA?.sfxKey === 'meri_jung_sad',
      `Expected repeat alternation repeated_death -> ai_profiling, got ${repA?.category} -> ${repB?.category}`
    );

    // 12c. 6th death -> 18-tick (300ms) Deadpan Silence + quiet bonk (0.45) + "..."
    isoRd.onDeath({ levelSlug: 'rep_test', deathX: 18.0, doorX: 28.0, attemptAgeSec: 3.0 }); // 5
    isoPlayLog.length = 0;
    isoToastLog.length = 0;
    const silenceDeath = isoRd.onDeath({ levelSlug: 'rep_test', deathX: 22.0, doorX: 28.0, attemptAgeSec: 3.0 }); // 6th!
    assert(
      silenceDeath?.deadpanSilence === true && silenceDeath?.silenceTicks === 18,
      `Expected 18-tick deadpan silence on 6th death, got ${JSON.stringify(silenceDeath)}`
    );
    for (let t = 0; t < 17; t++) {
      isoRd.update(FIXED_DT, { isPlaying: true, heroX: 100 });
    }
    assert(
      isoPlayLog.length === 0 && isoToastLog.length === 0,
      `Expected pure silence for first 17 ticks, got logs=${JSON.stringify(isoPlayLog)}`
    );
    const bonkEvt = isoRd.update(FIXED_DT, { isPlaying: true, heroX: 100 }); // Tick 18!
    assert(
      bonkEvt?.code === 'deadpan_bonk' &&
        isoPlayLog.some((e) => e.type === 'sfx' && e.key === 'bonk' && Math.abs(e.vol - 0.45) < 0.01) &&
        isoToastLog.includes('...'),
      `Expected quiet bonk (0.45) + "..." toast on 18th tick, got evt=${JSON.stringify(bonkEvt)} log=${JSON.stringify(isoPlayLog)}`
    );

    // 12d. Jumping spam (>= 4 rapid jumps within 3.0s) + 360-tick ambient cooldown
    isoToastLog.length = 0;
    let jumpEvt1 = null;
    for (let j = 0; j < 4; j++) {
      const ev = isoRd.update(FIXED_DT, { isPlaying: true, jumpJustPressed: true, heroX: 200 });
      if (ev) jumpEvt1 = ev;
    }
    assert(
      jumpEvt1?.code === 'ambient_jumping' && jumpEvt1?.text && isoToastLog.includes(jumpEvt1.text),
      `Expected ambient_jumping text roast, got ${JSON.stringify(jumpEvt1)}`
    );
    let jumpEvt2 = null;
    for (let j = 0; j < 4; j++) {
      const ev = isoRd.update(FIXED_DT, { isPlaying: true, jumpJustPressed: true, heroX: 200 });
      if (ev) jumpEvt2 = ev;
    }
    assert(!jumpEvt2, 'Expected 360-tick ambient cooldown to block repeat jumping roast');

    // 12e. Victory roasts (on 2nd clear or >=3 deaths)
    const v1 = isoRd.onLevelClear({ levelSlug: 'any_lvl', deathCount: 0 }); // 1st clear -> skipped
    const v2 = isoRd.onLevelClear({ levelSlug: 'any_lvl', deathCount: 0 }); // 2nd clear -> fires
    const v3 = isoRd.onLevelClear({ levelSlug: 'any_lvl', deathCount: 3 }); // >=3 deaths -> fires
    assert(
      !v1 &&
        v2?.code === 'victory_roast' &&
        v2?.text &&
        v3?.code === 'victory_roast' &&
        v3?.text &&
        v2.text !== v3.text,
      `Expected sequential victory text roasts, got v1=${JSON.stringify(v1)} v2=${JSON.stringify(v2)} v3=${JSON.stringify(v3)}`
    );

    return { ok: true, slug: 'sandbox', botName: 'roastDirectorSystemTest', actual: 'pass', simSeconds: 0.1 };
  });

  // ── System Test: FeverMetaTrolls (5 Achievements, Lying HUD, Easy Mode Bait) ─
  harness.register('sandbox', 'feverMetaTrollsSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`feverMetaTrollsSystemTest failed: ${msg}`);
    };

    const playedSounds = [];
    const toasts = [];
    let currentGlitch = null;
    let baitState = { visible: false, dodged: false, label: '' };

    const meta = new FeverMetaTrolls({
      audio: {
        play: (k) => playedSounds.push(k),
      },
      ui: {
        setDeathCounterGlitch: (lbl) => {
          currentGlitch = lbl;
        },
        setEasyModeBaitState: (st) => {
          baitState = { ...st };
        },
        showToast: (msg) => {
          toasts.push(msg);
        },
      },
    });

    // 1. Death #1 -> 'gravity_works' (180 ticks) + yaad_aya
    meta.onDeath({ levelDeaths: 1, deathX: 5.0, doorX: 28.0 });
    let st = meta.getState();
    assert(
      st.activeAchievement?.id === 'gravity_works' &&
        st.activeAchievement.ticksLeft === 180 &&
        playedSounds.includes('yaad_aya'),
      `Expected gravity_works on death #1, got ${JSON.stringify(st)}`
    );

    // Verify deterministic expiry after 180 ticks
    for (let i = 0; i < 180; i++) meta.update(FIXED_DT);
    assert(meta.getState().activeAchievement === null, 'Expected achievement to expire after 180 ticks');

    // 2. Deaths #2 & #3 within <12s -> 'respawn_speedrunner'
    meta.onDeath({ levelDeaths: 2, deathX: 6.0, doorX: 28.0 });
    for (let i = 0; i < 60; i++) meta.update(FIXED_DT);
    meta.onDeath({ levelDeaths: 3, deathX: 7.0, doorX: 28.0 });
    assert(
      meta.getState().activeAchievement?.id === 'respawn_speedrunner',
      `Expected respawn_speedrunner on rapid 3rd death, got ${JSON.stringify(meta.getState())}`
    );

    // 3. Death #4 -> Lying Death Counter glitch for exactly 45 ticks
    meta.onDeath({ levelDeaths: 4, deathX: 8.0, doorX: 28.0 });
    st = meta.getState();
    assert(
      st.glitchTicksLeft === 45 && Boolean(currentGlitch),
      `Expected 45-tick HUD glitch on death #4, got ${JSON.stringify(st)} glitch=${currentGlitch}`
    );
    for (let i = 0; i < 44; i++) meta.update(FIXED_DT);
    assert(currentGlitch !== null && meta.getState().glitchTicksLeft === 1, 'Expected glitch active through tick 44');
    meta.update(FIXED_DT); // Tick 45!
    assert(currentGlitch === null && meta.getState().glitchTicksLeft === 0, 'Expected HUD counter restored cleanly at tick 45');

    // 4. Death #5 + Near Exit -> 'rent_free_failure' & 'professional_choker' queued once per session
    meta.onDeath({ levelDeaths: 5, deathX: 27.2, doorX: 28.0 });
    st = meta.getState();
    assert(
      st.unlockedIds.includes('rent_free_failure') && st.unlockedIds.includes('professional_choker'),
      `Expected rent_free_failure & professional_choker unlocked on death #5 near exit, got ${JSON.stringify(st.unlockedIds)}`
    );

    // 5. Death #6 -> [ ✨ EASY MODE ] visible -> Tap 1 dodges (+120px) -> Tap 2 dismisses with toast
    meta.onDeath({ levelDeaths: 6, deathX: 10.0, doorX: 28.0 });
    assert(
      baitState.visible === true && baitState.dodged === false && baitState.label === '✨ EASY MODE',
      `Expected Easy Mode bait on death #6, got ${JSON.stringify(baitState)}`
    );
    const prevMetaLang = i18n.getLang();
    try {
      i18n.setLang(LANGS.EN, { persist: false });
      const tap1 = meta.onEasyModeTap();
      assert(
        tap1 === 'dodged' &&
          baitState.visible === true &&
          baitState.dodged === true &&
          baitState.label === 'CATCH ME FIRST' &&
          playedSounds.includes('cartoon_tiptoe'),
        `Expected Tap 1 dodge, got ${tap1} ${JSON.stringify(baitState)}`
      );
      const tap2 = meta.onEasyModeTap();
      assert(
        tap2 === 'dismissed' &&
          baitState.visible === false &&
          meta.getState().easyModeDismissedThisLevel === true &&
          playedSounds.includes('goofy_clown_horn') &&
          toasts.includes('Easy mode? Life does not have one either.'),
        `Expected Tap 2 dismiss + toast, got ${tap2} ${JSON.stringify(baitState)}`
      );
    } finally {
      i18n.setLang(prevMetaLang, { persist: false });
    }

    // 6. Level Clear after 5+ deaths -> 'accidental_victory' once per session
    meta.onLevelClear({ levelDeaths: 6 });
    assert(
      meta.getState().unlockedIds.includes('accidental_victory'),
      `Expected accidental_victory unlock, got ${JSON.stringify(meta.getState().unlockedIds)}`
    );
    const unlockedCountBefore = meta.getState().unlockedIds.length;
    meta.onDeath({ levelDeaths: 1, deathX: 27.5, doorX: 28.0 });
    assert(meta.getState().unlockedIds.length === unlockedCountBefore, 'Expected achievements to stay unlocked once per session');

    return { ok: true, slug: 'sandbox', botName: 'feverMetaTrollsSystemTest', actual: 'pass', simSeconds: 0.1 };
  });

  // ── Growth: ShareCard + Audio Paths + Telemetry Test ─────────────────────────
  harness.register('sandbox', 'shareCardAndAudioSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(msg);
    };
    const realAudio = harness.levelManager.audio;
    assert(realAudio, 'Expected AudioManager instance on levelManager');

    // 1. Comic stings registered on meme channel with unconditional meme MP3 paths + procedural fallback
    const stingKeys = ['dramatic_serial_sting', 'kanchana_jumpscare', 'meri_jung_sad'];
    for (const k of stingKeys) {
      assert(!Object.hasOwn(PACK3_SOUND_PATHS, k), `Meme sting "${k}" must live in MEME_SOUND_PATHS, not PACK3_SOUND_PATHS`);
      assert(realAudio.resolveSoundKey(k) === k, `Sting "${k}" must resolve directly, got ${realAudio.resolveSoundKey(k)}`);
      assert(realAudio.hasSound(k), `Sting "${k}" must remain registered in AudioManager`);
      assert(realAudio.getChannelForKey(k) === 'meme', `Sting "${k}" should route to meme channel`);
      const prevMuted = realAudio.muted;
      realAudio.muted = true;
      const playRes = realAudio.play(k);
      realAudio.muted = prevMuted;
      assert(playRes && playRes.key === k && playRes.wishlist === false, `Expected clean play result for ${k}, got ${JSON.stringify(playRes)}`);
    }
    if (typeof realAudio.unlock === 'function' && realAudio.ctx) {
      for (const k of stingKeys) {
        realAudio._playSynth(k, 'meme', 0.25, 9000, []);
      }
      realAudio.stopMeme?.();
    }

    // 2. 1-Tap Viral BP Medical Report Share Card (1080x1350 pure Paper-Ink canvas)
    const diagLow = computeMedicalDiagnosis(3);
    const diagMid = computeMedicalDiagnosis(12);
    const diagHigh = computeMedicalDiagnosis(24);
    const diagCrit = computeMedicalDiagnosis(34);
    assert(diagLow.bpReading === '120/80 · NORMAL' && diagLow.diagnosis === 'LEGENDARY SURVIVOR', `Unexpected diagLow: ${JSON.stringify(diagLow)}`);
    assert(diagMid.bpReading === '156/100 · ELEVATED' && diagMid.diagnosis === 'TRUST ISSUES DETECTED', `Unexpected diagMid: ${JSON.stringify(diagMid)}`);
    assert(diagHigh.bpReading === '198/130 · HIGH ALERT', `Unexpected diagHigh: ${JSON.stringify(diagHigh)}`);
    assert(diagCrit.bpReading === '240/160 · CRITICAL' && diagCrit.diagnosis === 'CERTIFIED RAGE QUITTER', `Unexpected diagCrit: ${JSON.stringify(diagCrit)}`);

    const cardGen = new ShareCardGenerator();
    const bpCanvas = cardGen.renderToCanvas({
      levelCode: 'LVL 05',
      levelName: 'ROBOT',
      chapterLabel: 'CHAPTER 1',
      clearedCount: 5,
      totalLevels: harness.levelManager.levels.length,
      totalDeaths: 34,
      rankTitle: 'CERTIFIED RAGE QUITTER',
    });
    assert(bpCanvas.width === BP_CARD_WIDTH && bpCanvas.height === BP_CARD_HEIGHT, `Expected 1080x1350 BP canvas, got ${bpCanvas.width}x${bpCanvas.height}`);
    const dataUrl = bpCanvas.toDataURL('image/png');
    assert(dataUrl.startsWith('data:image/png;base64,') && dataUrl.length > 5000, 'Expected non-empty rendered PNG dataUrl');

    // 3. Lightweight localStorage Funnel Telemetry (restore cleanly after test)
    const prevStatsRaw = window.localStorage.getItem('kalesh_stats_v1');
    try {
      const tracker = new TelemetryTracker();
      tracker.reset();
      tracker.recordStart('gaddari');
      tracker.recordStart('gaddari');
      tracker.recordDeath('gaddari', 'spike');
      tracker.recordClear('gaddari', 4.25);
      tracker.recordShare('gaddari');
      const snap = tracker.getStats();
      assert(
        snap.totalStarts === 2 &&
          snap.totalDeaths === 1 &&
          snap.totalClears === 1 &&
          snap.totalShares === 1 &&
          snap.levels.gaddari?.bestTimeMs === 4250 &&
          snap.levels.gaddari?.dropOffPct === 50,
        `Unexpected telemetry snapshot: ${JSON.stringify(snap)}`
      );
      assert(typeof window.__kaleshStats === 'function', 'Expected window.__kaleshStats helper to be exposed');
      const liveStats = window.__kaleshStats();
      assert(liveStats && typeof liveStats === 'object' && typeof liveStats.totalStarts === 'number', 'Expected valid live telemetry object');
    } finally {
      if (prevStatsRaw === null) {
        window.localStorage.removeItem('kalesh_stats_v1');
      } else {
        window.localStorage.setItem('kalesh_stats_v1', prevStatsRaw);
      }
      window.__engine?.telemetry?._load?.();
    }

    return { ok: true, slug: 'sandbox', botName: 'shareCardAndAudioSystemTest', actual: 'pass', simSeconds: 0.1 };
  });

  // ── LVL 25 ("aawaz_aa_gayi") Bots ──────────────────────────────────────────
  const aawazJumpBeat1 = async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.9 * 32, 120);
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 8.2 * 32, 90);
  };

  const aawazJumpBeat2 = async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 10.8 * 32, 90);
    await bot.press(['right', 'jump'], 5);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 14.0 * 32, 90);
  };

  // 1. Clean Win Bot: ignores all 4 narrator lies, clears beats 1-4, enters real Exit -> WIN (win banner fired)
  harness.register('aawaz_aa_gayi', 'winBot', async (bot) => {
    await aawazJumpBeat1(bot);
    await aawazJumpBeat2(bot);
    // Run flat underneath CEIL_SPIKES_3 (16.4..19.6t) without jumping
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 19.62 * 32, 160);
    // Jump open PIT_REAL (20.6..22.6t)
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 23.0 * 32, 90);
    // Walk straight into real Exit Door despite FAKE EXIT gaslight
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.5 * 32, 160);
    const lState = harness.levelManager.level.getLevelState();
    if (lState?.bannerKey !== 'win') {
      throw new Error(`Expected bannerKey 'win' on clear, got ${JSON.stringify(lState)}`);
    }
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 Pit Lie Fail: trusts "floor bilkul safe hai" and walks onto FAKE_FLOOR_1
  harness.register('aawaz_aa_gayi', 'pitLieFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 180);
    const lState = harness.levelManager.level.getLevelState();
    if (lState?.bannerKey !== 'trap1_die') {
      throw new Error(`Expected 'trap1_die', got ${JSON.stringify(lState)}`);
    }
    return bot.assertOutcome('die:narrator_pit_lie', 4);
  });

  // 3. Beat 2 Spike Lie Fail: trusts "jump mat maarna" and runs into TRAP_2 pop-up spikes
  harness.register('aawaz_aa_gayi', 'spikeLieFail', async (bot) => {
    await aawazJumpBeat1(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    const lState = harness.levelManager.level.getLevelState();
    if (lState?.bannerKey !== 'trap2_die') {
      throw new Error(`Expected 'trap2_die', got ${JSON.stringify(lState)}`);
    }
    return bot.assertOutcome('die:narrator_spike_lie', 4);
  });

  // 4. Beat 3 Ceiling Lie Fail: trusts "jaldi jump maar!" under CEIL_SPIKES_3
  harness.register('aawaz_aa_gayi', 'ceilingLieFail', async (bot) => {
    await aawazJumpBeat1(bot);
    await aawazJumpBeat2(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 17.2 * 32, 120);
    await bot.press(['right', 'jump'], 12);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 60);
    const lState = harness.levelManager.level.getLevelState();
    if (lState?.bannerKey !== 'trap3_die') {
      throw new Error(`Expected 'trap3_die', got ${JSON.stringify(lState)}`);
    }
    return bot.assertOutcome('die:narrator_ceiling_lie', 4);
  });

  // 5. Beat 4 Door Bluff Fail: triggers door_gaslight banner on FLOOR_END, turns left into PIT_REAL
  harness.register('aawaz_aa_gayi', 'doorBluffFail', async (bot) => {
    await aawazJumpBeat1(bot);
    await aawazJumpBeat2(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 19.62 * 32, 160);
    await bot.press(['right', 'jump'], 6);
    await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= 23.4 * 32, 90);
    await bot.until(() => harness.levelManager.level.getLevelState()?.bannerKey === 'door_gaslight', 15);
    const gasState = harness.levelManager.level.getLevelState();
    if (gasState?.bannerKey !== 'door_gaslight') {
      throw new Error(`Expected 'door_gaslight', got ${JSON.stringify(gasState)}`);
    }
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    return bot.assertOutcome('die:narrator_door_bluff', 4);
  });

  // ── LVL 26 ("chai_break") Bots ─────────────────────────────────────────────
  const chaiCrossFerryCleanly = async (bot) => {
    // Walk to trigger kettle at 5.2t, pause briefly until tea pour vanishes cleanly
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.1 * 32, 90);
    await bot.wait(2);
    await bot.until(() => harness.levelManager.level.getLevelState()?.kettlePhase === 'done', 140);
    // Walk onto docked CHAI EXPRESS
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 11.4 * 32, 120);
    // Confirm CHAI BREAK pause triggers cleanly, wait calmly until ferry docks right
    await bot.until(() => harness.levelManager.level.getLevelState()?.ferryPhase === 'break', 100);
    await bot.until(() => harness.levelManager.level.getLevelState()?.ferryPhase === 'docked_right', 180);
  };

  // 1. Clean Win Bot: waits out Garam Chai, rides Chai Express through break, hops over VIP Exit -> WIN
  harness.register('chai_break', 'winBot', async (bot) => {
    await chaiCrossFerryCleanly(bot);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 20.8 * 32, 120);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.0 * 32, 160);
    return bot.assertOutcome('win', 6);
  });

  // 2. Beat 1 Garam Chai Fail: steps under pouring kettle at 6.4..7.6t right as tea pours
  harness.register('chai_break', 'garamChaiFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.1 * 32, 90);
    await bot.wait(12);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 6.8 * 32 || s.state !== GAME_STATE.PLAYING, 60);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 90);
    return bot.assertOutcome('die:garam_chai', 4);
  });

  // 3. Beat 2 Chai Panic Pit Fail: panics during CHAI BREAK and jumps off ferry into PIT_CHAI
  harness.register('chai_break', 'chaiPanicPitFail', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 5.1 * 32, 90);
    await bot.wait(2);
    await bot.until(() => harness.levelManager.level.getLevelState()?.kettlePhase === 'done', 140);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 11.4 * 32, 150);
    await bot.until(() => harness.levelManager.level.getLevelState()?.ferryPhase === 'break', 120);
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 15.4 * 32, 60);
    await bot.wait(6);
    await bot.press(['right', 'jump'], 5);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 90);
    return bot.assertOutcome('die:chai_panic_pit', 4);
  });

  // ── LVL 21 Stub ("chhod_de_bhai") Demo Bot ──────────────────────────────────
  harness.register('chhod_de_bhai', 'winBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 26.5 * 32, 240);
    return bot.assertOutcome('win', 4);
  });

  // ── Interactive AI Bot Demo System Verification ──────────────────────────────
  harness.register('sandbox', 'aiDemoSystemTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(msg);
    };

    // 1. Canonical demo bot resolution covers all registered levels (including special slugs)
    for (const lvl of harness.levelManager.levels) {
      const resolved = harness.resolveDemoBot(lvl.slug, 1);
      assert(Boolean(resolved), `Missing AI demo win bot for slug "${lvl.slug}"`);
    }
    assert(harness.resolveDemoBot('sandbox', 1) === 'trivialWin', 'sandbox should resolve trivialWin');
    assert(harness.resolveDemoBot('chai_break', 1) === 'winBot', 'chai_break should resolve winBot');
    assert(harness.resolveDemoBot('rotate', 1) === 'attempt1Bot', 'rotate attempt 1 should resolve attempt1Bot');
    assert(harness.resolveDemoBot('rotate', 2) === 'attempt2Bot', 'rotate attempt 2 should resolve attempt2Bot');

    // 2. Demo mode isolation: clearing a level in demoMode MUST NOT unlock next levels or write save data
    const prevSaveRaw = window.localStorage.getItem('kalesh_save_v1');
    try {
      storageApi.resetSaveData();
      const before = storageApi.loadSaveData();
      assert(!before.cleared?.sandbox, 'Expected fresh save to not have sandbox cleared');
      harness.levelManager.setDemoMode(true);
      harness.levelManager.loadBySlug('sandbox');
      harness.levelManager.triggerWin();
      assert(harness.levelManager.state === GAME_STATE.LEVEL_CLEAR, 'Expected demo triggerWin to reach LEVEL_CLEAR');
      const after = storageApi.loadSaveData();
      assert(!after.cleared?.sandbox && after.unlockedIndex === 0, `Demo clear polluted save data: ${JSON.stringify(after)}`);
    } finally {
      harness.levelManager.setDemoMode(false);
      if (prevSaveRaw === null) {
        window.localStorage.removeItem('kalesh_save_v1');
      } else {
        window.localStorage.setItem('kalesh_save_v1', prevSaveRaw);
      }
      harness.levelManager.load(0);
    }

    return { ok: true, slug: 'sandbox', botName: 'aiDemoSystemTest', actual: 'pass', simSeconds: 0.1 };
  });

  // 4. Beat 3 VIP Cardboard Fail: walks blindly into flashy fake VIP EXIT cutout
  harness.register('chai_break', 'vipCardboardFail', async (bot) => {
    await chaiCrossFerryCleanly(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 140);
    return bot.assertOutcome('die:vip_cardboard', 4);
  });

  // ── Architecture & Audio Compliance Test (i18n EN Default, Unconditional Meme MP3s, 3-Chapter Layout) ──
  harness.register('sandbox', 'i18nAndAudioArchitectureTest', async () => {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(msg);
    };
    const realAudio = harness.levelManager.audio;
    assert(realAudio, 'Expected live AudioManager instance');

    // 1. Unconditional meme MP3s + 10 shared Pack 3 SFX
    const pack3Urls = Object.values(PACK3_SOUND_PATHS);
    assert(pack3Urls.length === 10, `Expected 10 Pack 3 SFX MP3s, got ${pack3Urls.length}`);

    const resolvedPaths = getResolvedSoundPaths();
    assert(Object.keys(MEME_SOUND_PATHS).length === 45, `Expected 45 meme SFX entries, got ${Object.keys(MEME_SOUND_PATHS).length}`);
    for (const k of Object.keys(MEME_SOUND_PATHS)) {
      assert(resolvedPaths[k] === `assets/sounds/meme/${k}.mp3`, `Resolved path must map "${k}" -> assets/sounds/meme/${k}.mp3`);
    }

    for (const key of SOUND_KEYS) {
      assert(realAudio.hasSound(key), `Missing sound registration for "${key}"`);
      const resKey = realAudio.resolveSoundKey(key);
      assert(typeof resKey === 'string' && resKey.length > 0, `Invalid resolveSoundKey for "${key}"`);
    }

    // 2. i18n EN Default & EN | HINGLISH persistence
    const prevSavedLang = window.localStorage.getItem('kalesh_lang_v1');
    const prevLang = i18n.getLang();
    try {
      window.localStorage.removeItem('kalesh_lang_v1');
      assert(
        i18n._loadInitialLang() === LANGS.EN,
        'Expected fresh load without localStorage key to default strictly to EN'
      );
      i18n.setLang(LANGS.EN);
      assert(i18n.getLang() === LANGS.EN, 'Expected lang === en');
      assert(i18n.pick('Mom', 'Mummy') === 'Mom', 'Expected EN pick result');
      assert(
        i18n.getLevelField('free_trial', 'name') === 'TRUST NOBODY' &&
          i18n.getLevelField('signal_gaya', 'name') === 'SIGNAL LOST' &&
          i18n.getLevelField('chai_break', 'name') === 'TEA BREAK',
        'Expected EN default localized level titles'
      );

      i18n.setLang(LANGS.HINGLISH);
      assert(window.localStorage.getItem('kalesh_lang_v1') === 'hinglish', 'Expected kalesh_lang_v1 persisted as hinglish');
      assert(i18n.pick('Mom', 'Mummy') === 'Mummy', 'Expected Hinglish pick result');
      assert(i18n.getLevelField('free_trial', 'name') === 'Bharosa Mat Kar', 'Expected Hinglish level name toggle');
    } finally {
      i18n.setLang(prevLang);
      if (prevSavedLang === null) {
        window.localStorage.removeItem('kalesh_lang_v1');
      } else {
        window.localStorage.setItem('kalesh_lang_v1', prevSavedLang);
      }
    }

    // 3. Strict 3-Chapter architecture (CH1: 1-15, CH2: 16-30, CH3: 31-45; no CH4 tab)
    const bpCanvas = new ShareCardGenerator().renderToCanvas({
      levelCode: 'LVL 02',
      levelName: 'TRUST NOBODY',
      chapterLabel: 'CHAPTER 1',
      clearedCount: 2,
      totalLevels: harness.levelManager.levels.length,
      totalDeaths: 4,
    });
    assert(bpCanvas.width === BP_CARD_WIDTH && bpCanvas.height === BP_CARD_HEIGHT, 'BP card render failed');

    const progress = storageApi.summarizeProgress(harness.levelManager.levels, 30);
    assert(progress.s1TotalPlayable === 15, `Expected 15 CH1 levels, got ${progress.s1TotalPlayable}`);
    assert(progress.s2TotalPlayable === 15, `Expected 15 CH2 levels, got ${progress.s2TotalPlayable}`);
    assert(progress.s3TotalPlayable === 15, `Expected 15 live CH3 levels (LVL 31-45), got ${progress.s3TotalPlayable}`);
    assert(document.getElementById('tab-page-1') !== null, 'Missing CH1 tab');
    assert(document.getElementById('tab-page-2') !== null, 'Missing CH2 tab');
    assert(document.getElementById('tab-page-3') !== null, 'Missing CH3 tab');
    assert(document.getElementById('tab-page-4') === null, 'CH4 tab must not exist in 3-Chapter layout');
    assert(document.getElementById('level-page-4') === null, 'CH4 page must not exist in 3-Chapter layout');

    return { ok: true, slug: 'sandbox', botName: 'i18nAndAudioArchitectureTest', actual: 'pass', simSeconds: 0.1 };
  });

  // ── LVL 27 ("chori_checker") Bots ──────────────────────────────────────────
  const CHORI_PIT_STARTS = [2.3, 8.8, 15.3, 21.8];
  const CHORI_NEXT_PADS = [7.5, 14.0, 20.5, 27.0];

  const choriCrossPit = async (bot, pitIdx, takeB) => {
    const pitStart = CHORI_PIT_STARTS[pitIdx];
    const nextPad = CHORI_NEXT_PADS[pitIdx];
    if (takeB) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= (pitStart - 0.88) * 32, 120);
      if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
      await bot.press(['right', 'jump'], 16);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= (pitStart + 2.4) * 32 && s.hero.y < 400), 90);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= (nextPad + 0.1) * 32), 120);
    } else {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= (pitStart + 1.85) * 32), 140);
      if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
      await bot.press(['right', 'jump'], 5);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= (nextPad + 0.1) * 32), 120);
    }
  };

  harness.register('chori_checker', 'winBot', async (bot) => {
    const lState = harness.levelManager.level.getLevelState();
    const last = lState?.lastRoute;
    const prev2 = lState?.prev2Route;
    // Flip at least 2 (here all 4 if last exists) so similarity < 0.75 and != prev2
    let route = last ? last.map((v) => (v === 'B' ? 'A' : 'B')) : ['A', 'B', 'A', 'B'];
    if (prev2 && route.every((v, idx) => v === prev2[idx])) {
      route[0] = route[0] === 'B' ? 'A' : 'B';
    }
    for (let i = 0; i < 4; i++) {
      await choriCrossPit(bot, i, route[i] === 'B');
    }
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.4 * 32, 120);
    return bot.assertOutcome('win', 6);
  });

  harness.register('chori_checker', 'copyBot', async (bot) => {
    bot.profiler.__inject({
      lastTrace: {
        levelId: 'chori_checker',
        tags: ['S1:A', 'S2:A', 'S3:A', 'S4:A'],
      },
    });
    harness.levelManager.reset(false);
    // Copy 3 of 4 segments (75% similarity >= 0.75) -> PLAGIARISM DETECTED
    const route = ['A', 'A', 'A', 'B'];
    for (let i = 0; i < 4; i++) {
      await choriCrossPit(bot, i, route[i] === 'B');
    }
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 27.15 * 32 || s.state !== GAME_STATE.PLAYING, 90);
    return bot.assertOutcome('die:plagiarism', 4);
  });

  harness.register('chori_checker', 'patternBot', async (bot) => {
    bot.profiler.__inject({
      archetype: 'COPYCAT',
      lastTrace: {
        levelId: 'chori_checker',
        tags: ['S1:B', 'S2:B', 'S3:B', 'S4:B'],
        prev2Tags: ['S1:A', 'S2:A', 'S3:A', 'S4:A'],
      },
    });
    harness.levelManager.reset(false);
    // Opposite of lastTrace (0% vs B-B-B-B), exact repeat of 2-back (A-A-A-A) under COPYCAT
    const route = ['A', 'A', 'A', 'A'];
    for (let i = 0; i < 4; i++) {
      await choriCrossPit(bot, i, route[i] === 'B');
    }
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 27.15 * 32 || s.state !== GAME_STATE.PLAYING, 90);
    return bot.assertOutcome('die:plagiarism_copycat', 4);
  });

  // ── LVL 28 ("padosi_mouse") Bots ───────────────────────────────────────────
  const PADOSI_ISLAND_STARTS = [5.7, 12.6, 19.5];

  const padosiHopToIsland = async (bot, islandIdx, landRight) => {
    const islStart = PADOSI_ISLAND_STARTS[islandIdx];
    const takeoffT = landRight ? islStart - 2.3 - 0.55 : islStart - 2.3 - 0.35;
    await holdUntil(bot, ['right'], (s) => s.hero.x >= takeoffT * 32, 120);
    if (landRight) {
      await bot.press(['right', 'jump'], 16);
      await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= (islStart + 2.4) * 32, 100);
    } else {
      await bot.press(['right', 'jump'], 7);
      await holdUntil(bot, ['right'], (s) => s.hero.grounded && s.hero.x >= (islStart + 0.35) * 32, 100);
    }
  };

  harness.register('padosi_mouse', 'winBot', async (bot) => {
    for (let i = 0; i < 3; i++) {
      const lState = harness.levelManager.level.getLevelState();
      const trappedSide = lState?.targetSide || 'LEFT';
      const landRight = trappedSide === 'LEFT';
      await padosiHopToIsland(bot, i, landRight);
    }
    // Jump from I3 (19.5..24.1t) onto Exit pad (26.4..30.0t)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 23.4 * 32, 120);
    await bot.press(['right', 'jump'], 10);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.0 * 32, 120);
    return bot.assertOutcome('win', 6);
  });

  harness.register('padosi_mouse', 'habitBot', async (bot) => {
    bot.profiler.__inject({
      metrics: { landingOffsetU: 0.22, preferredJumpHoldMs: 100 },
    });
    harness.levelManager.reset(false);
    // Land squarely on LEFT anchor of I1 (anchor x ~ 216px) and stay lightly active until gamla drops!
    await holdUntil(bot, ['right'], (s) => s.hero.x >= (5.7 - 2.3 - 0.22) * 32, 120);
    await bot.press(['right', 'jump'], 6);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 5.7 * 32), 90);
    for (let k = 0; k < 18; k++) {
      if (bot.snapshot().state !== GAME_STATE.PLAYING) break;
      const center = bot.snapshot().hero.x + 14;
      await bot.press(center > 217 ? 'left' : 'right', 2);
      await bot.wait(5);
    }
    return bot.assertOutcome('die:gamla', 4);
  });

  harness.register('padosi_mouse', 'idleBot', async (bot) => {
    bot.profiler.__inject({
      metrics: { landingOffsetU: 0.22, preferredJumpHoldMs: 100 },
    });
    harness.levelManager.reset(false);
    // Lands on safe RIGHT half of I1 (avoiding LEFT gamla), then freezes until cursor clicks RESTART
    await padosiHopToIsland(bot, 0, true);
    await bot.wait(195);
    return bot.assertOutcome('die:uncle_restart', 5);
  });

  // ── LVL 29 ("tota_jyotish") Bots ───────────────────────────────────────────
  const totaJumpPit = async (bot, pitStartT, nextFloorT) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= (pitStartT - 0.55) * 32, 160);
    if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
    await bot.press(['right', 'jump'], 12);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= (nextFloorT + 0.1) * 32), 100);
  };

  harness.register('tota_jyotish', 'winBot', async (bot) => {
    const stepSmartRight = async (targetX) => {
      for (let f = 0; f < 280; f++) {
        const snap = bot.snapshot();
        if (snap.state !== GAME_STATE.PLAYING || snap.hero.x >= targetX) break;
        const st = harness.levelManager.level.getLevelState();
        const heroX = snap.hero.x + 14;
        const dangerCard = st?.cycles?.find(
          (c) =>
            c.phase === 'active' &&
            ((c.predX > heroX - 18 && c.predX - heroX < 74) ||
              (c.secondX !== null && c.secondX > heroX - 18 && c.secondX - heroX < 74))
        );
        if (dangerCard && snap.hero.grounded) {
          await bot.press(['right', 'jump'], 14);
        } else {
          await bot.press('right', 2);
        }
      }
    };

    // Sprint across F0 & Pit 1 before Draw 1 slams -> Draw 1 targets far ahead on F2 while we stop safely on F1!
    await totaJumpPit(bot, 7.2, 10.4);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 12.2 * 32, 90);
    // Stop cleanly on F1 until Draw 1 completes warning (predX was far ahead on F2!)
    await bot.until(() => {
      const st = harness.levelManager.level.getLevelState();
      return st && st.drawCount >= 1 && st.cycles?.every((c) => c.phase !== 'warning');
    }, 180);
    // Clear Pit 2 and finish F2 while hopping any active Fate Cards cleanly
    await stepSmartRight((16.6 - 0.55) * 32);
    if (bot.snapshot().state === GAME_STATE.PLAYING) {
      await bot.press(['right', 'jump'], 12);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 19.9 * 32), 100);
    }
    await stepSmartRight(28.5 * 32);
    return bot.assertOutcome('win', 6);
  });

  harness.register('tota_jyotish', 'tunnelBot', async (bot) => {
    // Blind hold-right runner jumping P1 & P2 straight into predicted Fate Card
    await totaJumpPit(bot, 7.2, 10.4);
    await totaJumpPit(bot, 16.6, 19.8);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.5 * 32, 240);
    return bot.assertOutcome('die:kismat_card', 4);
  });

  harness.register('tota_jyotish', 'stopperBot', async (bot) => {
    // Cycle 1: stand still on F0 at x~140px through t=1.9s (dodge class 'STOP' locked), step left out of Slam 1,
    // then hold STILL through Draw 2 (3.8s -> 'STOP' twice triggers double_card directly on hero!)
    await holdUntil(bot, ['right'], (s) => s.hero.x >= 4.4 * 32, 90);
    await bot.until(() => harness.levelManager.level.getLevelState()?.drawCount >= 1, 140);
    await bot.wait(32); // pass DODGE_CHECK_OFFSET_S (0.45s) with STOP locked in
    await holdUntil(bot, ['left'], (s) => s.hero.x <= 2.1 * 32, 60);
    await bot.until(() => harness.levelManager.level.getLevelState()?.drawCount >= 2, 180);
    await bot.wait(90);
    return bot.assertOutcome('die:double_card', 5);
  });

  // ── LVL 30 ("ab_tu_troll") Bots ────────────────────────────────────────────
  harness.register('ab_tu_troll', 'winBot', async (bot) => {
    // Wait until futureCloneCenterX advances smoothly onto solid Floor CF1 (12.8..17.6t), keep cursor aligned, press Jump to drop cooker!
    for (let t = 0; t < 300; t++) {
      const st = harness.levelManager.level.getLevelState();
      if (bot.snapshot().state !== GAME_STATE.PLAYING) break;
      const fx = st?.futureCloneCenterX ?? 450;
      const cx = st?.cursorX ?? 464;
      const onSolidMid = fx >= 13.0 * 32 && fx <= 17.6 * 32;
      if (onSolidMid && Math.abs(cx - fx) <= 10 && st?.cookersLeft > 0 && st?.dropCooldown <= 0) {
        await bot.press('jump', 2);
        break;
      }
      if (cx < fx - 6) {
        await bot.press('right', 2);
      } else if (cx > fx + 6) {
        await bot.press('left', 2);
      } else {
        await bot.wait(1);
      }
    }
    return bot.assertOutcome('win', 8);
  });

  harness.register('ab_tu_troll', 'sameSpotBot', async (bot) => {
    // Drop Cooker #1 at default cursor x (14.5t = 464px) ahead of clone -> plants "REMEMBER?" spot,
    // wait for cooldown and drop Cooker #2 at the exact same spot; clone remembers & hops over it!
    await bot.press('jump', 2);
    await bot.wait(96);
    await bot.press('jump', 2);
    return bot.assertOutcome('die:clone_dodged', 10);
  });

  harness.register('ab_tu_troll', 'afkBot', async (bot) => {
    await bot.wait(10);
    return bot.assertOutcome('die:clone_escaped', 10);
  });

  // ── LVL 31 ("report_card") Bots ────────────────────────────────────────────
  const reportCrossBar = async (bot, takeoffT, jumpFrames, landMinX) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= takeoffT * 32, 160);
    if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
    await bot.press(['right', 'jump'], jumpFrames);
    await bot.until(
      (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= landMinX),
      120
    );
  };

  harness.register('report_card', 'winBot', async (bot) => {
    bot.profiler.__inject({
      traits: { pace: 0.88, jumps: 0.42, turns: 0.50, ui: 0.14, hold: 0.58 },
      metrics: { avgAttemptMs: 1200, jumpsPerSec: 0.8, dirChangesPerSec: 0.4, uiClicks: 0, preferredJumpHoldMs: 220 },
    });
    harness.levelManager.reset(false);
    // START -> B1 (4.6..7.8t)
    await reportCrossBar(bot, 2.75, 17, 4.7 * 32);

    // B1 -> B2 left shoulder (9.0..9.8t, stopping safely left of centered B2 red spike @ 10.6t)
    await reportCrossBar(bot, 7.15, 16, 9.05 * 32);

    // Jump cleanly OVER B2's center spike (10.6t) straight onto B3 (13.4..16.6t)!
    await reportCrossBar(bot, 9.55, 17, 13.45 * 32);

    // Wait cleanly on B3 while RE-GRADING telegraph & morph finish on B4 & B5
    await bot.until(
      (s) => s.state !== GAME_STATE.PLAYING || harness.levelManager.level.getLevelState()?.regradePhase === 'done',
      140
    );

    // Hop cleanly from B3 (16.0t) onto skinny B4 pillar (18.625..20.175t) -> brake mid-air cleanly
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 16.0 * 32, 120);
    if (bot.snapshot().state === GAME_STATE.PLAYING) {
      await bot.press(['right', 'jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 18.85 * 32, 90);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
    }

    // Hop cleanly from B4 onto B5 (22.2t+) & walk into Exit Door (27.6t)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 19.65 * 32, 90);
    if (bot.snapshot().state === GAME_STATE.PLAYING) {
      await bot.press(['right', 'jump'], 15);
      await holdUntil(
        bot,
        ['right'],
        (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 22.3 * 32),
        100
      );
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.0 * 32, 140);
    }
    return bot.assertOutcome('win', 12);
  });

  harness.register('report_card', 'spikeBot', async (bot) => {
    bot.profiler.__inject({
      traits: { pace: 0.90, jumps: 0.42, turns: 0.50, ui: 0.14, hold: 0.58 },
      metrics: { avgAttemptMs: 1200, jumpsPerSec: 0.8, dirChangesPerSec: 0.4, uiClicks: 0, preferredJumpHoldMs: 220 },
    });
    harness.levelManager.reset(false);
    // START -> B1 -> hop short onto B2 left shoulder -> walk straight into B2's centered red spike patch!
    await reportCrossBar(bot, 2.75, 17, 4.7 * 32);
    await reportCrossBar(bot, 7.15, 10, 9.02 * 32);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 11.4 * 32, 120);
    return bot.assertOutcome('die:report_spike', 8);
  });

  harness.register('report_card', 'pillarBot', async (bot) => {
    bot.profiler.__inject({
      traits: { pace: 0.88, jumps: 0.42, turns: 0.50, ui: 0.14, hold: 0.58 },
      metrics: { avgAttemptMs: 1200, jumpsPerSec: 0.8, dirChangesPerSec: 0.4, uiClicks: 0, preferredJumpHoldMs: 220 },
    });
    harness.levelManager.reset(false);
    await reportCrossBar(bot, 2.75, 17, 4.7 * 32);
    await reportCrossBar(bot, 7.15, 16, 9.05 * 32);
    await reportCrossBar(bot, 9.55, 17, 13.45 * 32);
    await bot.until(
      (s) => s.state !== GAME_STATE.PLAYING || harness.levelManager.level.getLevelState()?.regradePhase === 'done',
      140
    );
    // Walk straight off B3 edge without full jump -> plunges into B4 skinny pillar pit
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 18.4 * 32, 140);
    return bot.assertOutcome('die:report_pillar', 8);
  });

  // ── LVL 32 ("phantom_save") Bots ───────────────────────────────────────────
  const phantomHopTo = async (bot, takeoffTile, jumpFrames, landMinTile) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= takeoffTile * 32, 120);
    if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
    await bot.press(['right', 'jump'], jumpFrames);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= landMinTile * 32), 90);
  };

  const phantomReachAct3 = async (bot) => {
    // Start (0..4.5t) -> P1 (5.8..8.4t) -> P2 (9.8..12.4t) -> FLAG_PAD (13.8..18.4t) -> BENCH_PAD (19.6..24.4t)
    await phantomHopTo(bot, 3.8, 12, 5.8);
    await phantomHopTo(bot, 7.6, 11, 9.8);
    await phantomHopTo(bot, 11.6, 11, 13.8);
    await phantomHopTo(bot, 17.6, 8, 19.6);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 23.3 * 32, 100);
  };

  harness.register('phantom_save', 'winBot', async (bot) => {
    await phantomReachAct3(bot);
    // Bench (23.3t) -> C1 (25.6..29.2t, y=2.5t)
    await phantomHopTo(bot, 23.8, 14, 25.8);
    // C1 -> C2 left safe shoulder (21.2..22.2t, y=3.9t), stopping air-drift early so we don't overshoot
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 26.0 * 32, 60);
    await bot.press(['left', 'jump'], 18);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 22.1 * 32, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    // C2 -> C3 (16.8..20.0t, y=5.3t)
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 21.6 * 32, 40);
    await bot.press(['left', 'jump'], 16);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 18.8 * 32, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    // C3 -> C4 (12.4..15.6t, y=6.5t)
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 17.2 * 32, 40);
    await bot.press(['left', 'jump'], 16);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 14.5 * 32, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    // C4 -> C5 (16.8..20.0t, y=7.5t) -> C6 (21.2..24.4t) -> C7 (25.6..29.6t) -> Exit (27.9t)
    await phantomHopTo(bot, 14.9, 15, 16.9);
    await phantomHopTo(bot, 19.3, 14, 21.3);
    await phantomHopTo(bot, 23.7, 13, 25.7);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.0 * 32, 100);
    return bot.assertOutcome('win', 15);
  });

  harness.register('phantom_save', 'saveLostBot', async (bot) => {
    const lm = harness.levelManager;
    await phantomReachAct3(bot);
    // Burn true save completely down to ash, then drop into pit spikes
    await bot.until(() => lm.level.getLevelState()?.flagBurned === true, 820);
    await bot.press(['right'], 40);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 120);
    const out = await bot.assertOutcome('die:save_lost', 6);
    await bot.until((s) => s.state === GAME_STATE.PLAYING, 30);
    const afterState = lm.level.getLevelState();
    if (afterState?.act !== 1 || lm.player.x > 160) {
      throw new Error(`Expected save_lost to wipe checkpoint back to Act I, got act=${afterState?.act} x=${lm.player.x}`);
    }
    return out;
  });

  // ── LVL 33 ("tomb_ladder") Bots ────────────────────────────────────────────
  const tombClimbTo = async (bot, targetCount) => {
    const built = () => harness.levelManager.level.getLevelState()?.tombstones || [];
    // Slots at xT = 4.6..6.3 (1.8t), 8.2..9.9 (3.6t), 11.8..13.5 (5.4t); TALL_WALL at 15.2t (7.2t)
    if (targetCount >= 1) {
      if (!built().includes(0)) {
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 4.8 * 32, 120);
        return;
      }
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 2.2 * 32, 100);
      await bot.press(['right', 'jump'], 13);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    }
    if (targetCount >= 2) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 5.6 * 32, 80);
      if (!built().includes(1)) {
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 7.8 * 32, 90);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 8.8 * 32, 60);
        return;
      }
      await bot.press(['right', 'jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    }
    if (targetCount >= 3) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 9.2 * 32, 80);
      if (!built().includes(2)) {
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 10.6 * 32, 80);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 12.2 * 32, 60);
        return;
      }
      await bot.press(['right', 'jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    }
    if (targetCount >= 4) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 12.7 * 32, 80);
      await bot.press(['right', 'jump'], 15);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 15.2 * 32), 100);
    }
  };

  const tombBuildAll3AndClimb = async (bot) => {
    const lm = harness.levelManager;
    for (let slot = 0; slot < 3; slot++) {
      await tombClimbTo(bot, slot);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
      await bot.until((s) => s.state === GAME_STATE.PLAYING, 30);
      if ((lm.level.getLevelState()?.tombstones?.length || 0) !== slot + 1) {
        throw new Error(`Expected ${slot + 1} tombstones after slot ${slot} death`);
      }
    }
    await tombClimbTo(bot, 4);
  };

  harness.register('tomb_ladder', 'winBot', async (bot) => {
    await tombBuildAll3AndClimb(bot);
    // Run swiftly across Bench without resting -> hop 3 corridor spikes (22.0t, 24.4t, 26.8t) -> Exit
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 20.4 * 32, 120);
    for (const [idx, jumpX] of [20.9, 23.2, 25.6].entries()) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= jumpX * 32), 90);
      if (idx === 0) {
        await bot.press(['right', 'jump'], 7);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
      } else if (idx === 1) {
        await bot.press(['right', 'jump'], 9);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
      } else {
        await bot.press(['right', 'jump'], 10);
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.4 * 32, 100);
      }
    }
    return bot.assertOutcome('win', 15);
  });

  harness.register('tomb_ladder', 'cleanupFailBot', async (bot) => {
    const lm = harness.levelManager;
    await tombBuildAll3AndClimb(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 18.2 * 32, 90);
    await bot.wait(310);
    const out = await bot.assertOutcome('die:cleanup_erase', 6);
    if ((lm.level.getLevelState()?.tombstones?.length || 0) !== 2) {
      throw new Error('Expected cleanup_erase to remove highest tombstone');
    }
    return out;
  });

  harness.register('tomb_ladder', 'corridorFailBot', async (bot) => {
    const lm = harness.levelManager;
    await tombBuildAll3AndClimb(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    const out = await bot.assertOutcome('die:corridor_spike', 6);
    if ((lm.level.getLevelState()?.tombstones?.length || 0) !== 2) {
      throw new Error('Expected corridor_spike to remove highest tombstone');
    }
    return out;
  });

  // ── LVL 34 ("eye_exam") Bots ───────────────────────────────────────────────
  harness.register('eye_exam', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Hop G1 (3.0t)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 3.8 * 32, 90);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 7.8 * 32), 100);
    // Toggle RULER.EXE in Act II (lies 6.4t) and hop G2 (3.2t)
    lm.level.onPointerDown(lm.ctxAdapter, { x: 820, y: 76 });
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 11.4 * 32, 100);
    await bot.press(['right', 'jump'], 15);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 15.8 * 32), 100);
    // Verify RULER.EXE flips to TRUTH in Act III, hop G3 (3.3t) -> Exit
    if (!lm.level.getLevelState()?.reading?.truth) {
      throw new Error('Expected RULER.EXE to report true measurement in Act III');
    }
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 19.6 * 32, 100);
    await bot.press(['right', 'jump'], 16);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 28.0 * 32, 120);
    return bot.assertOutcome('win', 12);
  });

  harness.register('eye_exam', 'voidWallBot', async (bot) => {
    await bot.wait(620);
    return bot.assertOutcome('die:void_wall', 10);
  });

  harness.register('eye_exam', 'detourFailBot', async (bot) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 3.8 * 32, 90);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 7.8 * 32), 100);
    // Walk right off S1 into spiked "SAFE DETOUR" trough
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('die:detour_spikes', 6);
  });

  // ── LVL 35 ("bahar_nikal") Bots ────────────────────────────────────────────
  const marginEscapeOutside = async (bot) => {
    const lm = harness.levelManager;
    // Step 1 (112..204, y=364)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 134, 60);
    await bot.press(['jump'], 17);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 360), 90);
    // Step 2 (244..336, y=284): wait until landed, then step left-center before leftward jump
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 180, 60);
    await bot.press(['right', 'jump'], 17);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 254, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 290), 90);
    // Step 3 (140..242, y=204): walk left to ~262 before jumping left with full 18f hold
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 262, 60);
    await bot.press(['left', 'jump'], 18);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 200, 60);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 212), 90);
    // Break Seam (228..300) and climb onto exterior top margin ROOF_M1 (300..520, y=124)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 224, 70);
    await bot.press(['right', 'jump'], 19);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 312, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 110), 100);
    if (!lm.level.getLevelState()?.seamBroken) {
      throw new Error('Expected weakened border seam to break');
    }
  };

  harness.register('bahar_nikal', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    await marginEscapeOutside(bot);
    // Hop exterior registration gap (520..578) onto ROOF_M2 (578..778)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 492, 90);
    await bot.press(['right', 'jump'], 12);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 590), 90);
    // Wait safely LEFT of Seal (x <= 750) while crop marks slice open the ceiling seal!
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 725, 60);
    await bot.until(() => lm.level.getLevelState()?.sealCut === true, 240);
    // Step right across cut opening & drop straight onto Exit Door (800, 380)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 798, 80);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('win', 12);
  });

  harness.register('bahar_nikal', 'cropSlicedBot', async (bot) => {
    await marginEscapeOutside(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 492, 90);
    await bot.press(['right', 'jump'], 12);
    // Run straight into far-right dead-end margin corner and wait inside closing crop cut
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 895, 160);
    await bot.wait(120);
    return bot.assertOutcome('die:crop_sliced', 8);
  });

  harness.register('bahar_nikal', 'marginFallBot', async (bot) => {
    const lm = harness.levelManager;
    await marginEscapeOutside(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 492, 90);
    await bot.press(['right', 'jump'], 12);
    // Let crop cycles finish while waiting safely at x <= 740, then jump OVER open seal (778..864) onto MARGIN_TAB_R and fall off edge!
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 725, 90);
    await bot.until(() => lm.level.getLevelState()?.sealCut === true, 240);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 752, 60);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 918, 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    return bot.assertOutcome('die:margin_fall', 8);
  });

  // ── LVL 36 ("nakal_kaagaz") Bots ───────────────────────────────────────────
  const carbonPassStrip = async (bot, jumpAtList = []) => {
    const lm = harness.levelManager;
    const sorted = [...jumpAtList].sort((a, b) => a - b);
    for (const jx of sorted) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= jx, 160);
      if (bot.snapshot().state !== GAME_STATE.PLAYING) return;
      await bot.press(['right', 'jump'], 12);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
    }
    // Finish right runway and drop onto Lower Right Safe Anchor
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.lowerReached === true, 240);
  };

  const carbonClimbAct3Riser = async (bot) => {
    // Walk Act III Left Runway (32..272) -> drop onto Mid-Step (272..440, y=248) -> hop straight onto cell 17..19 (x ~ 448..480)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 412, 140);
    await bot.press(['jump'], 11);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 446, 40);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 170 && s.hero.x >= 440), 90);
  };

  harness.register('nakal_kaagaz', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Act I: clean walk across Strip A -> traverse Strip B back to Act 2 gate
    await carbonPassStrip(bot, []);
    await holdUntil(bot, ['left'], (s) => lm.level.getLevelState()?.act === 2, 240);

    // Act II: clean walk over harmless speedbumps -> traverse Strip B back to Act 3 gate
    await carbonPassStrip(bot, []);
    await holdUntil(bot, ['left'], (s) => lm.level.getLevelState()?.act === 3, 240);

    // Act III: cross Mid-Step + Riser without missing any cell -> intentional ONE jump over BLADE LANE (536..608, cells 21..23)
    await carbonClimbAct3Riser(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 488, 60);
    await bot.press(['right', 'jump'], 12);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 638), 90);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.lowerReached === true, 160);

    // Wait for vertical blade to drop harmlessly through the gap we left -> hop gap on way left -> Exit
    await bot.until(() => lm.level.getLevelState()?.bladeState === 'fallen_safe', 120);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 688, 140);
    await bot.press(['left', 'jump'], 16);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x <= 496), 90);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 220);
    return bot.assertOutcome('win', 18);
  });

  harness.register('nakal_kaagaz', 'selfMadeHoleBot', async (bot) => {
    const lm = harness.levelManager;
    await carbonPassStrip(bot, []);
    await holdUntil(bot, ['left'], (s) => lm.level.getLevelState()?.act === 2, 240);
    // Instinctively jump over Act II speedbump #1 -> drops onto Strip B -> falls through own hole!
    await carbonPassStrip(bot, [242]);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 220);
    return bot.assertOutcome('die:self_made_hole', 10);
  });

  harness.register('nakal_kaagaz', 'carbonBladeBot', async (bot) => {
    const lm = harness.levelManager;
    await carbonPassStrip(bot, []);
    await holdUntil(bot, ['left'], (s) => lm.level.getLevelState()?.act === 2, 240);
    await carbonPassStrip(bot, []);
    await holdUntil(bot, ['left'], (s) => lm.level.getLevelState()?.act === 3, 240);
    // Act III: cross mid-step + riser & walk straight across BLADE LANE without jumping (seals blade's path!)
    await carbonClimbAct3Riser(bot);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.lowerReached === true, 220);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 180);
    return bot.assertOutcome('die:carbon_blade', 10);
  });

  // ── LVL 37 ("thief_trail") Bots ────────────────────────────────────────────
  const thiefEnterAct2 = async (bot) => {
    const lm = harness.levelManager;
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 2.0 * 32, 90);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 3.9 * 32), 90);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 4.6 * 32, 60);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 6.4 * 32), 90);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 7.2 * 32, 60);
    await bot.press(['right', 'jump'], 13);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 120);
  };

  harness.register('thief_trail', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    await thiefEnterAct2(bot);
    // Plank 0
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 10.6 * 32, 60);
    await bot.until(() => lm.level.getLevelState()?.planks?.[0]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 13.6 * 32, 100);
    // Plank 1
    await bot.until(() => lm.level.getLevelState()?.planks?.[1]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 16.8 * 32, 100);
    // Plank 2 (FAST DRY 90f -> cross promptly!)
    await bot.until(() => lm.level.getLevelState()?.planks?.[2]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 3, 180);
    // Act III Vault: walk onto conveyor & hold Charge Jump >= 15f cleanly while moving right
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 22.8 * 32, 120);
    await bot.press(['right', 'jump'], 20);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 28.4 * 32), 100);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 80);
    return bot.assertOutcome('win', 18);
  });

  harness.register('thief_trail', 'fail_pit_ahead', async (bot) => {
    await thiefEnterAct2(bot);
    // Sprint straight past Thief BEFORE plank 0 finishes drawing!
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('die:pit_ahead', 8);
  });

  harness.register('thief_trail', 'fail_tap_hop_pit', async (bot) => {
    const lm = harness.levelManager;
    await thiefEnterAct2(bot);
    await bot.until(() => lm.level.getLevelState()?.planks?.[0]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 13.6 * 32, 100);
    await bot.until(() => lm.level.getLevelState()?.planks?.[1]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 16.8 * 32, 100);
    await bot.until(() => lm.level.getLevelState()?.planks?.[2]?.state === 'solid', 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 3, 180);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 90);
    // Walk to vault edge and perform weak short-tap (< 15f)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 25.0 * 32, 120);
    await bot.press(['right', 'jump'], 3);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('die:tap_hop_pit', 10);
  });

  // ── LVL 38 ("time_moves") Bots ─────────────────────────────────────────────
  const timeMoveSafeStep = async (bot, targetX, maxFrames = 720) => {
    const lm = harness.levelManager;
    const saws = [
      { x: 6.0 * 32, offset: 25 },
      { x: 9.8 * 32, offset: 75 },
      { x: 13.6 * 32, offset: 125 },
    ];
    let shuffleDir = 'left';
    for (let f = 0; f < maxFrames; f++) {
      const s = bot.snapshot();
      if (s.state !== GAME_STATE.PLAYING) return;
      if (s.hero.x >= targetX) return;
      const ls = lm.level.getLevelState();
      const d = ls?.drone;
      if (d?.active && Math.abs(d.x - s.hero.x) < 92 && s.hero.grounded) {
        await bot.press(['right', 'jump'], 16);
        await bot.until((st) => st.state !== GAME_STATE.PLAYING || st.hero.grounded, 60);
        continue;
      }
      // Shuffle strictly LEFT of any upcoming saw outside open window [54..96] (never step into saw!)
      let waitSaw = false;
      for (const saw of saws) {
        if (s.hero.x + 28 >= saw.x - 30 && s.hero.x <= saw.x + 30) {
          const wMod = ((ls?.worldFrames || 0) + saw.offset) % 150;
          if (wMod < 54 || wMod > 96) {
            waitSaw = true;
            // Back clear left of the saw before shuffling W!
            if (s.hero.x + 28 >= saw.x - 24) {
              await bot.press(['left'], 8);
              waitSaw = true;
              break;
            }
            break;
          }
        }
      }
      if (waitSaw) {
        const sNow = bot.snapshot();
        if (shuffleDir === 'right' && saws.some((saw) => sNow.hero.x + 28 >= saw.x - 32 && sNow.hero.x <= saw.x + 28)) {
          shuffleDir = 'left';
        }
        await bot.press([shuffleDir], 4);
        shuffleDir = shuffleDir === 'left' ? 'right' : 'left';
        continue;
      }
      await bot.press(['right'], 2);
    }
  };

  harness.register('time_moves', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    await timeMoveSafeStep(bot, 15.6 * 32, 420);
    // Cross Act II hopping green drone safely
    await timeMoveSafeStep(bot, 22.0 * 32, 360);
    // Act III: shuffle safely between 22.2t and 24.4t hopping periodic drone until Blue Gate opens (>= 90 W-frames)
    let dir = 'right';
    for (let tick = 0; tick < 260; tick++) {
      const s = bot.snapshot();
      const ls = lm.level.getLevelState();
      if (s.state !== GAME_STATE.PLAYING) break;
      if (ls?.gateOpen) break;
      const d = ls?.drone;
      if (d?.active && Math.abs(d.x - s.hero.x) < 92 && s.hero.grounded) {
        await bot.press([dir, 'jump'], 16);
        await bot.until((st) => st.state !== GAME_STATE.PLAYING || st.hero.grounded, 60);
        continue;
      }
      if (s.hero.x >= 24.4 * 32) dir = 'left';
      else if (s.hero.x <= 22.4 * 32) dir = 'right';
      await bot.press([dir], 3);
    }
    await timeMoveSafeStep(bot, 29.0 * 32, 360);
    return bot.assertOutcome('win', 18);
  });

  harness.register('time_moves', 'fail_green_drone_idle', async (bot) => {
    const lm = harness.levelManager;
    await timeMoveSafeStep(bot, 15.6 * 32, 420);
    if (lm.level.getLevelState()?.act !== 2) {
      throw new Error('Expected Act II before drone idle test');
    }
    // Stand dead still in green drone lane
    await bot.wait(360);
    return bot.assertOutcome('die:green_drone_idle', 10);
  });

  // ── LVL 39 ("mita_de") Bots ────────────────────────────────────────────────
  harness.register('mita_de', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Wait safely at spawn while Act I Eraser clears Demo Wall
    await bot.until(() => lm.level.getLevelState()?.demoWallErased === true, 240);
    // Climb Act II step -> front dead-end ledger (18.6t)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 9.6 * 32, 140);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 370), 90);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 12.2 * 32, 60);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x >= 18.4 * 32 && s.hero.y <= 325), 140);
    // Wait for Act II Eraser to wipe left ledger and reveal emerald underlayer -> drop backward into erased zone!
    await bot.until(() => lm.level.getLevelState()?.underRevealed === true, 200);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 15.6 * 32, 120);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y >= 400), 90);
    // Walk right cleanly underneath DEAD_WALL into Act III
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 3, 200);
    // Bait locked Eraser onto all 3 chains: [742, 814, 886]
    const chainXs = [742, 814, 886];
    for (let i = 0; i < 3; i++) {
      if (lm.level.getLevelState()?.chainsSevered?.[i]) continue;
      const cx = chainXs[i] - 14;
      await bot.until(() => {
        const s = bot.snapshot();
        return s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act3Phase === 'idle';
      }, 140);
      if (bot.snapshot().hero.x < cx - 6) {
        await holdUntil(bot, ['right'], (s) => s.hero.x >= cx - 6, 80);
      } else if (bot.snapshot().hero.x > cx + 6) {
        await holdUntil(bot, ['left'], (s) => s.hero.x <= cx + 6, 80);
      }
      // Hold position until 60f target locks onto this chain
      await bot.until(() => lm.level.getLevelState()?.act3Phase === 'telegraph', 90);
      // Dodge safely left out of 56px sweep box
      await holdUntil(bot, ['left'], (s) => s.hero.x <= Math.max(690, cx - 58), 60);
      await bot.until(() => lm.level.getLevelState()?.chainsSevered?.[i] === true, 140);
    }
    await bot.until(() => lm.level.getLevelState()?.exitDropped === true, 120);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    return bot.assertOutcome('win', 22);
  });

  harness.register('mita_de', 'fail_eraser_contact', async (bot) => {
    const lm = harness.levelManager;
    await bot.until(() => lm.level.getLevelState()?.eraserActive === true, 120);
    // Run directly toward Demo Wall as Act I Eraser descends through it
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 7.0 * 32, 100);
    await bot.wait(80);
    return bot.assertOutcome('die:eraser_contact', 8);
  });

  harness.register('mita_de', 'fail_front_layer_fall', async (bot) => {
    const lm = harness.levelManager;
    await bot.until(() => lm.level.getLevelState()?.demoWallErased === true, 240);
    // Walk backward left into erased Act I front floor void (< 4.3t) after Eraser finishes
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 200);
    return bot.assertOutcome('die:front_layer_fall', 8);
  });

  // ── LVL 40 ("hud_campfire") Bots ───────────────────────────────────────────
  const campfireClimbAndBurn = async (bot, cardTargetXs = [240, 366]) => {
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 2.8 * 32, 100);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 370), 80);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 5.2 * 32, 60);
    await bot.press(['right', 'jump'], 12);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 330), 80);

    for (const txPx of cardTargetXs) {
      if (bot.snapshot().hero.x < txPx) {
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= txPx, 120);
      } else if (bot.snapshot().hero.x > txPx + 20) {
        await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= txPx + 10, 120);
      }
      await bot.press(['jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    }
  };

  harness.register('hud_campfire', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Burn SOUND (240) + PAUSE (366), skip RESTART trap
    await campfireClimbAndBurn(bot, [240, 366]);
    if (!lm.level.getLevelState()?.liftUnlocked) {
      throw new Error('Expected liftUnlocked after burning 2 cards');
    }
    // Ride right-side Lift onto Upper Corridor
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 24.8 * 32, 180);
    await bot.until(() => (lm.level.getLevelState()?.liftY || 999) <= 152, 200);
    // Hop smoothly over SOUND emitter (16.8t) then walk cleanly across open PAUSE clamp window
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 18.8 * 32, 140);
    await bot.press(['left', 'jump'], 15);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 14.0 * 32, 90);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 12.6 * 32, 80);
    // Wait until frame % 180 < 50 (safe open PAUSE clamp window) before sprinting through 11.0t into Exit
    await bot.until(() => (harness.levelManager._attemptFrame % 180) < 50, 200);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING, 240);
    return bot.assertOutcome('win', 20);
  });

  harness.register('hud_campfire', 'fail_burn_restart', async (bot) => {
    const lm = harness.levelManager;
    // Burn SOUND (240) + RESTART trap (624)
    await campfireClimbAndBurn(bot, [240, 624]);
    const lvlState = lm.level.getLevelState();
    if (!lvlState?.burned?.restart || lvlState?.respawnDelayFrames !== 180) {
      throw new Error(`Expected respawnDelayFrames === 180, got ${lvlState?.respawnDelayFrames}`);
    }
    if (lm.getEffectiveRespawnFrames() !== 180) {
      throw new Error(`Expected engine getEffectiveRespawnFrames() === 180, got ${lm.getEffectiveRespawnFrames()}`);
    }
    // Ride Lift upstairs and walk directly into SOUND shockwave emitter (16.8t) to confirm slow_respawn (180f)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 24.8 * 32, 180);
    await bot.until(() => (lm.level.getLevelState()?.liftY || 999) <= 152, 200);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 16.8 * 32, 160);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING, 300);
    return bot.assertOutcome('die:slow_respawn', 18);
  });

  // ── LVL 41 ("long_shadow") Bots ────────────────────────────────────────────
  harness.register('long_shadow', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Act I: align shadow onto Green Plate 1 (heroCx ~ 6.1t -> hero.x ~ 181)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 178, 120);
    await bot.until(() => (lm.level.getLevelState()?.bridge1Frames || 0) >= 120, 60);
    // Sprint across Bridge 1 into Act II (12.8t+)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 140);
    // Act II starts at hero.x ~ 416: 8f hop lands cleanly around 496..504 (GREEN_PLATE_2 = 22.1..23.2t)!
    await bot.press(['right', 'jump'], 8);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);
    if (bot.snapshot().hero.x < 495) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 496, 60);
    }
    await bot.until(() => (lm.level.getLevelState()?.bridge2Frames || 0) >= 120, 60);
    // Jump onto Bridge 2 so shadow freezes cleanly while crossing past Red Plate R sightline!
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 3, 140);
    // Hop onto 2.0t STONE_BLOCK (22.4..24.0t)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 21.1 * 32, 90);
    await bot.press(['right', 'jump'], 16);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 355 && s.hero.x >= 22.4 * 32), 90);
    await bot.until(() => (lm.level.getLevelState()?.act3DoorFrames || 0) >= 90, 60);
    // Sprint off block and hop Pit 3 (25.6..27.2t) into Exit!
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 25.0 * 32, 80);
    await bot.press(['right', 'jump'], 12);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('win', 20);
  });

  harness.register('long_shadow', 'fail_painted_spot', async (bot) => {
    const lm = harness.levelManager;
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 178, 120);
    await bot.until(() => (lm.level.getLevelState()?.bridge1Frames || 0) >= 120, 60);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 140);
    // Walk obediently onto painted SAFE SPOT (15.6t -> hero.x ~ 485)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 484, 120);
    return bot.assertOutcome('die:red_plate_spikes', 10);
  });

  // ── LVL 42 ("galat_sikha") Bots ────────────────────────────────────────────
  const trainAndBreakGalatWall = async (bot, targetX, safeLeftX, wallKey, alternateLeft = false) => {
    const lm = harness.levelManager;
    if (alternateLeft) {
      // Walk to WALL_3B (max hero.x = 836px), turn left briefly to stop inside center of ZONE_3B (780.8..857.6px)
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 830, 140);
      await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 822, 40);
      await bot.wait(10);
    } else {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= targetX, 160);
      await bot.wait(8);
    }
    for (let h = 0; h < 4; h++) {
      const ls = lm.level.getLevelState();
      if (ls?.punchState === 'telegraph' || ls?.wallsBroken?.[wallKey]) break;
      await bot.press(['jump'], 10);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
      await bot.wait(4);
    }
    await bot.until(() => lm.level.getLevelState()?.punchState === 'telegraph', 60);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x + s.hero.w <= safeLeftX, 90);
    await bot.until(() => lm.level.getLevelState()?.wallsBroken?.[wallKey] === true && lm.level.getLevelState()?.punchState === 'idle', 120);
  };

  harness.register('galat_sikha', 'winBot', async (bot) => {
    await trainAndBreakGalatWall(bot, 5.2 * 32, 4.3 * 32, 'w1', false);
    await trainAndBreakGalatWall(bot, 15.6 * 32, 14.3 * 32, 'w2', false);
    await trainAndBreakGalatWall(bot, 20.6 * 32, 19.4 * 32, 'w3a', false);
    await trainAndBreakGalatWall(bot, 25.0 * 32, 23.9 * 32, 'w3b', true);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    return bot.assertOutcome('win', 28);
  });

  harness.register('galat_sikha', 'fail_trained_punch', async (bot) => {
    const lm = harness.levelManager;
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 5.2 * 32, 120);
    for (let h = 0; h < 3; h++) {
      if (lm.level.getLevelState()?.punchState === 'telegraph') break;
      await bot.press(['jump'], 10);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
    }
    // Stand still inside your own trained punch box
    await bot.wait(100);
    return bot.assertOutcome('die:trained_punch', 10);
  });

  harness.register('galat_sikha', 'fail_bait_repeat_sweep', async (bot) => {
    const lm = harness.levelManager;
    await trainAndBreakGalatWall(bot, 5.2 * 32, 4.3 * 32, 'w1', false);
    await trainAndBreakGalatWall(bot, 15.6 * 32, 14.3 * 32, 'w2', false);
    await trainAndBreakGalatWall(bot, 20.6 * 32, 19.4 * 32, 'w3a', false);
    // Repeat moving RIGHT into Bait 3B twice without reversing bait direction
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 25.0 * 32, 120);
    await bot.press(['right', 'jump'], 10);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
    await bot.wait(110);
    return bot.assertOutcome('die:bait_repeat_sweep', 26);
  });

  // ── LVL 43 ("heist_phase") Bots ────────────────────────────────────────────
  harness.register('heist_phase', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Hop onto Plat A (`y=364` -> `hero.y=330`)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 96, 60);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 340), 80);
    // Reclaim CLUE ? from circular orbit while staying on Plat A (80..288)
    for (let k = 0; k < 220; k++) {
      const ls = lm.level.getLevelState();
      if (!ls || ls.clueReclaimed || bot.snapshot().state !== GAME_STATE.PLAYING) break;
      const curX = bot.snapshot().hero.x;
      const targetX = Math.max(100, Math.min(244, ls.clueIcon.x));
      if (curX < targetX - 10) await bot.press(['right'], 3);
      else if (curX > targetX + 10) await bot.press(['left'], 3);
      else await bot.wait(3);
      const ls2 = lm.level.getLevelState();
      const snap2 = bot.snapshot();
      if (ls2 && !ls2.clueReclaimed && Math.abs(ls2.clueIcon.x - snap2.hero.x) < 48 && ls2.clueIcon.y < snap2.hero.y && snap2.hero.grounded) {
        await bot.press(['jump'], 10);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
      }
    }
    if (!lm.level.getLevelState()?.clueReclaimed) {
      throw new Error('Failed to reclaim CLUE on Plat A');
    }

    // Move across Plat B (368..592, y=310 -> hero.y=276) -> Plat C (672..880, y=364 -> hero.y=330)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 244, 80);
    await bot.press(['right', 'jump'], 14);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 286), 90);
    // Walk to safe takeoff point on Plat B (552 < 592 - 28 = 564), then jump right onto Plat C!
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 548, 100);
    await bot.press(['right', 'jump'], 12);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.x + s.hero.w >= 676 && s.hero.y <= 340), 90);

    for (let k = 0; k < 240; k++) {
      const ls = lm.level.getLevelState();
      if (!ls || ls.deathsReclaimed || bot.snapshot().state !== GAME_STATE.PLAYING) break;
      const curX = bot.snapshot().hero.x;
      const targetX = Math.max(684, Math.min(836, ls.deathsIcon.x));
      if (curX < targetX - 10) await bot.press(['right'], 3);
      else if (curX > targetX + 10) await bot.press(['left'], 3);
      else await bot.wait(3);
      const ls2 = lm.level.getLevelState();
      const snap2 = bot.snapshot();
      if (ls2 && !ls2.deathsReclaimed && Math.abs(ls2.deathsIcon.x - snap2.hero.x) < 48 && ls2.deathsIcon.y < snap2.hero.y && snap2.hero.grounded) {
        await bot.press(['jump'], 10);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 60);
      }
    }
    if (!lm.level.getLevelState()?.deathsReclaimed) {
      throw new Error('Failed to reclaim DEATHS on Plat C');
    }

    // Wait safely on Plat C (`y=330`, safely above Floor/Spinner) through Act II calm until Act III
    await bot.until(() => lm.level.getLevelState()?.act === 3, 400);
    // Drop off right edge of Plat C (`x >= 884`, strictly outside 880 edge & 300..660 Spinner!)
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 884, 120);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y >= 390), 90);
    await bot.until(() => (lm.level.getLevelState()?.restartIcon?.x || 999) < 620, 260);
    await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 755, 90);

    // Act III: Wait near x=745..785 on the floor and stomp RESTART cleanly from strictly above 3 times
    for (let tick = 0; tick < 950; tick++) {
      const s = bot.snapshot();
      const ls = lm.level.getLevelState();
      if (s.state !== GAME_STATE.PLAYING || ls?.bossShattered) break;
      if (s.hero.grounded && s.hero.y < 380) {
        // Stomp bounce carried us onto Plat C: step cleanly off right edge (`884`) back to safe floor lane
        await holdUntil(bot, ['right'], (st) => st.state !== GAME_STATE.PLAYING || st.hero.x >= 884, 120);
        await bot.until((st) => st.state !== GAME_STATE.PLAYING || (st.hero.grounded && st.hero.y >= 390), 90);
        await bot.until(() => (lm.level.getLevelState()?.restartIcon?.x || 999) < 620, 260);
        await holdUntil(bot, ['left'], (st) => st.state !== GAME_STATE.PLAYING || st.hero.x <= 765, 90);
        continue;
      }
      const ri = ls.restartIcon;
      if (ri.flyingToEye) {
        await bot.wait(4);
        continue;
      }
      const heroCx = s.hero.x + s.hero.w * 0.5;
      const riCx = ri.x + ri.w * 0.5;
      const dx = riCx - heroCx;
      const approaching = (dx > 0 && ri.vx < 0) || (dx < 0 && ri.vx > 0);
      if (approaching && Math.abs(dx) >= 42 && Math.abs(dx) <= 78 && s.hero.grounded && s.hero.y >= 390) {
        await bot.press(['jump'], 6);
        await bot.until((st) => {
          const lsNow = lm.level.getLevelState();
          return st.state !== GAME_STATE.PLAYING || lsNow?.restartIcon?.flyingToEye || st.hero.grounded;
        }, 60);
        continue;
      }
      if (heroCx < 740) await bot.press(['right'], 3);
      else if (heroCx > 785) await bot.press(['left'], 3);
      else await bot.wait(2);
    }

    await bot.until(() => lm.level.getLevelState()?.bossShattered === true, 120);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 220);
    return bot.assertOutcome('win', 35);
  });

  harness.register('heist_phase', 'fail_own_restart', async (bot) => {
    const lm = harness.levelManager;
    await bot.until(() => {
      const ls = lm.level.getLevelState();
      return Boolean(ls && bot.snapshot().hero.x < ls.restartIcon.x);
    }, 60);
    // Run directly on the floor into RESTART icon side
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 200);
    return bot.assertOutcome('die:own_restart', 10);
  });

  harness.register('heist_phase', 'fail_beam_hit', async (bot) => {
    // Stay cleanly at x=38px on floor (outside RESTART turn at 80px and outside 404 lanes) until Ctrl+Z Beam fires
    await bot.wait(220);
    return bot.assertOutcome('die:beam_hit', 10);
  });

  // ── LVL 44 ("bas_kar") Bots ────────────────────────────────────────────────
  harness.register('bas_kar', 'winBot', async (bot) => {
    const lm = harness.levelManager;
    // Act I: Touch Bribe Door (4.5t) -> bounce -> Act II
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 160);
    await bot.until((s) => s.state !== GAME_STATE.PLAYING || s.hero.grounded, 80);

    // Act II: Sprint right, jump cleanly over SHORTCUT_1, chasing EXIT RUSH door, and SHORTCUT_2
    let hoppedDoor = false;
    for (let tick = 0; tick < 360; tick++) {
      const s = bot.snapshot();
      const ls = lm.level.getLevelState();
      if (s.state !== GAME_STATE.PLAYING || ls?.act === 3) break;
      const inShort1 = s.hero.x >= 9.6 * 32 && s.hero.x <= 12.2 * 32;
      const inShort2 = s.hero.x >= 17.6 * 32 && s.hero.x <= 20.2 * 32;
      const nearChaser = ls.chaser.x - (s.hero.x + s.hero.w) < 88 && s.hero.x <= ls.chaser.x + ls.chaser.w;
      if ((inShort1 || inShort2 || (nearChaser && !hoppedDoor)) && s.hero.grounded) {
        if (nearChaser) hoppedDoor = true;
        await bot.press(['right', 'jump'], 16);
        await bot.until((st) => st.state !== GAME_STATE.PLAYING || st.hero.grounded, 60);
        continue;
      }
      await bot.press(['right'], 3);
    }

    // Act III: Stand near Seam (24.5t) until chaser locks on twice, jumping immediately onto PERCH_3 (y=364 -> hero.y=330)
    for (let slam = 0; slam < 2; slam++) {
      if (lm.level.getLevelState()?.seamBroken) break;
      if (bot.snapshot().hero.y < 380) {
        await holdUntil(bot, ['left'], (s) => s.hero.x <= 22.8 * 32, 60);
        await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y >= 390), 80);
      }
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 24.1 * 32, 80);
      await bot.until(() => {
        const ch = lm.level.getLevelState()?.chaser;
        return !ch || ch.mode === 'lockon' || ch.mode === 'charging';
      }, 140);
      // Hop onto PERCH_3 immediately on lock-on (`50+` frames before impact)
      await bot.press(['jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 340), 70);
      await bot.until(() => lm.level.getLevelState()?.chaser?.mode === 'stunned' || lm.level.getLevelState()?.seamBroken === true, 140);
    }

    await bot.until(() => lm.level.getLevelState()?.seamBroken === true, 120);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 160);
    return bot.assertOutcome('win', 28);
  });

  harness.register('bas_kar', 'fail_forced_exit', async (bot) => {
    const lm = harness.levelManager;
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 160);
    // Stand still waiting for charging red EXIT RUSH door
    await bot.wait(360);
    return bot.assertOutcome('die:forced_exit', 12);
  });

  harness.register('bas_kar', 'fail_shortcut_spikes', async (bot) => {
    const lm = harness.levelManager;
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || lm.level.getLevelState()?.act === 2, 160);
    await bot.until((s) => s.hero.grounded, 60);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 11.4 * 32, 200);
    await bot.wait(100);
    return bot.assertOutcome('die:shortcut_spikes', 12);
  });

  // ── LVL 45 ("tu_kaun_hai" Finale) + Daily Kalesh & Certificate Bots ────────
  const runFinaleToVictory = async (bot) => {
    const lm = harness.levelManager;
    // Phase 1: Break 3 predicted habits dynamically using p1StampBox
    for (let tick = 0; tick < 520; tick++) {
      const s = bot.snapshot();
      const ls = lm.level.getLevelState();
      if (s.state !== GAME_STATE.PLAYING || ls?.phase !== 1) break;
      if (ls.p1StampPhase === 'telegraph' && ls.p1StampBox) {
        const b = ls.p1StampBox;
        // If air stamp (`b.y + b.h < 400`), grounded hero (406..440) is completely safe underneath!
        if (b.y + b.h < 400) {
          await bot.wait(4);
          continue;
        }
        const insideX = s.hero.x + s.hero.w > b.x - 10 && s.hero.x < b.x + b.w + 10;
        if (insideX) {
          const goLeft = b.x > 260;
          await bot.press([goLeft ? 'left' : 'right'], 4);
        } else {
          await bot.wait(4);
        }
      } else {
        await bot.wait(4);
      }
    }

    if (lm.level.getLevelState()?.phase !== 2) {
      throw new Error(`Expected Phase 2 after breaking 3 habits, got ${lm.level.getLevelState()?.phase}`);
    }

    // Phase 2: Cut both bottom Tethers (x=240, x=592) safely around any active telegraph stamp + chaos modifiers
    const moveSmartX = async (targetX, dodgeActiveStamp = true, maxTicks = 220) => {
      for (let t = 0; t < maxTicks; t++) {
        const s = bot.snapshot();
        const ls = lm.level.getLevelState();
        if (s.state !== GAME_STATE.PLAYING || ls?.phase !== 2) return;
        const heroCx = s.hero.x + s.hero.w * 0.5;
        let goalX = targetX;
        if (dodgeActiveStamp && (ls.p2StampPhase === 'telegraph' || ls.p2StampPhase === 'slam') && ls.p2StampBox) {
          const b = ls.p2StampBox;
          const overlapsDanger = s.hero.x + s.hero.w > b.x - 10 && s.hero.x < b.x + b.w + 10;
          const wouldCrossStamp =
            (heroCx < b.x && targetX > b.x - 10) || (heroCx > b.x + b.w && targetX < b.x + b.w + 10);
          if (overlapsDanger) {
            const goLeft = (heroCx <= b.x + b.w * 0.5 && b.x >= 56) || b.x + b.w > 760;
            goalX = goLeft ? Math.max(22, b.x - 36) : Math.min(760, b.x + b.w + 36);
          } else if (wouldCrossStamp) {
            await bot.wait(3);
            continue;
          }
        }
        if (Math.abs(heroCx - goalX) <= 8 && (!dodgeActiveStamp || ls.p2StampPhase !== 'telegraph')) return;
        if (Math.abs(heroCx - goalX) <= 8) {
          await bot.wait(3);
          continue;
        }
        const reversed = Boolean(s.hero.modifiers?.controlsReversed);
        const wantRight = heroCx < goalX;
        const key = reversed ? (wantRight ? 'left' : 'right') : wantRight ? 'right' : 'left';
        const overVanishZone = s.hero.x >= 11.2 * 32 && s.hero.x <= 14.3 * 32;
        if (overVanishZone && s.hero.grounded) {
          await bot.press([key, 'jump'], 14);
        } else {
          await bot.press([key], 3);
        }
      }
    };

    for (let ti = 0; ti < 2; ti++) {
      const tetherTargetX = ti === 0 ? 7.5 * 32 + 19 : 18.5 * 32 + 19;
      while (lm.level.getLevelState()?.phase === 2 && !lm.level.getLevelState()?.tethers?.[ti]?.cut) {
        await moveSmartX(tetherTargetX, true, 240);
        if (lm.level.getLevelState()?.phase !== 2 || lm.level.getLevelState()?.tethers?.[ti]?.cut) break;
        await bot.until(() => {
          const ls = lm.level.getLevelState();
          return !ls || ls.phase !== 2 || ls.p2StampPhase === 'telegraph';
        }, 120);
        const b = lm.level.getLevelState()?.p2StampBox;
        const dodgeX = b ? (b.x >= 56 ? Math.max(22, b.x - 36) : Math.min(760, b.x + b.w + 36)) : tetherTargetX - 90;
        await moveSmartX(dodgeX, false, 90);
        await bot.until(() => {
          const ls = lm.level.getLevelState();
          return !ls || ls.phase !== 2 || ls.p2StampPhase === 'cooldown';
        }, 100);
      }
    }

    await bot.until(() => lm.level.getLevelState()?.phase === 3, 120);

    // Phase 3: Take quiet faint UNCLASSIFIED route tuned against injected archetype
    const counterLower = Boolean(lm.level.getLevelState()?.counterRouteIsLower);
    if (counterLower) {
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 22.0 * 32, 260);
    } else {
      // Position horizontally cleanly underneath PHASE3_SHELF (`11.4t..21.6t` = `364..691px`), then hop vertically onto it
      const curX = bot.snapshot().hero.x;
      if (curX < 12.0 * 32) {
        await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 12.0 * 32, 160);
      } else if (curX > 20.4 * 32) {
        await holdUntil(bot, ['left'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x <= 20.4 * 32, 120);
      }
      await bot.press(['jump'], 14);
      await bot.until((s) => s.state !== GAME_STATE.PLAYING || (s.hero.grounded && s.hero.y <= 350), 80);
      await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 22.0 * 32, 220);
    }

    // Wait for APPROVED stamp to misfire & Ending Beat line ("I don't know.")
    await bot.until(() => lm.level.getLevelState()?.approvedMisfired === true, 140);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 24.1 * 32, 90);
    await bot.press(['right', 'jump'], 14);
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING, 120);
    return bot.assertOutcome('win', 35);
  };

  harness.register('tu_kaun_hai', 'winBot', async (bot) => {
    const res = await runFinaleToVictory(bot);
    // Advance shame replay if any and check Grand Victory banner opens on CLEAR
    if (harness.levelManager.state === GAME_STATE.SHAME_REPLAY) {
      harness.levelManager.skipShameReplay();
    }
    if (harness.levelManager.state === GAME_STATE.LEVEL_CLEAR) {
      const ui = harness.levelManager.ui;
      if (ui?.bannerEyebrow && !ui.bannerEyebrow.textContent.includes('FINAL PROOF OF KALESH')) {
        throw new Error(`Expected FINAL PROOF OF KALESH eyebrow, got ${ui.bannerEyebrow.textContent}`);
      }
    }
    return res;
  });

  harness.register('tu_kaun_hai', 'win_jump_addict_archetype', async (bot) => {
    const prevPersist = true;
    try {
      bot.profiler.__inject({
        archetype: 'JUMP_ADDICT',
        metrics: { jumpsPerSec: 2.3, startReactionMs: 500, dirChangesPerSec: 0.4, landingOffsetU: 0.5 },
      });
      harness.levelManager.load('tu_kaun_hai');
      const ls = harness.levelManager.level.getLevelState();
      if (ls?.dominantHabit !== 'jumpsPerSec' || !ls?.counterRouteIsLower) {
        throw new Error(`Expected JUMP_ADDICT -> jumpsPerSec + lower UNCLASSIFIED, got ${JSON.stringify(ls)}`);
      }
      return await runFinaleToVictory(bot);
    } finally {
      void prevPersist;
      bot.profiler.__inject(null);
    }
  });

  harness.register('tu_kaun_hai', 'win_speedrunner_archetype', async (bot) => {
    try {
      bot.profiler.__inject({
        archetype: 'SPEEDRUNNER',
        metrics: { startReactionMs: 120, jumpsPerSec: 0.6, dirChangesPerSec: 0.2, landingOffsetU: 0.6 },
      });
      harness.levelManager.load('tu_kaun_hai');
      const ls = harness.levelManager.level.getLevelState();
      if (ls?.dominantHabit !== 'startReactionMs' || ls?.counterRouteIsLower !== false) {
        throw new Error(`Expected SPEEDRUNNER -> startReactionMs + upper UNCLASSIFIED, got ${JSON.stringify(ls)}`);
      }
      return await runFinaleToVictory(bot);
    } finally {
      bot.profiler.__inject(null);
    }
  });

  harness.register('tu_kaun_hai', 'fail_usual_move_trap', async (bot) => {
    const lm = harness.levelManager;
    // Play through Phases 1 & 2, then intentionally walk down YOUR USUAL MOVE trap route in Phase 3
    for (let tick = 0; tick < 520; tick++) {
      const s = bot.snapshot();
      const ls = lm.level.getLevelState();
      if (s.state !== GAME_STATE.PLAYING || ls?.phase !== 1) break;
      if (ls.p1StampPhase === 'telegraph' && ls.p1StampBox && ls.p1StampBox.y + ls.p1StampBox.h >= 436) {
        const insideX = s.hero.x + s.hero.w > ls.p1StampBox.x - 10 && s.hero.x < ls.p1StampBox.x + ls.p1StampBox.w + 10;
        if (insideX) {
          await bot.press([ls.p1StampBox.x > 260 ? 'left' : 'right'], 4);
          continue;
        }
      }
      await bot.wait(4);
    }
    const moveP2 = async (targetX, dodgeActiveStamp = true, maxTicks = 220) => {
      for (let t = 0; t < maxTicks; t++) {
        const s = bot.snapshot();
        const ls = lm.level.getLevelState();
        if (s.state !== GAME_STATE.PLAYING || ls?.phase !== 2) return;
        const heroCx = s.hero.x + s.hero.w * 0.5;
        let goalX = targetX;
        if (dodgeActiveStamp && (ls.p2StampPhase === 'telegraph' || ls.p2StampPhase === 'slam') && ls.p2StampBox) {
          const b = ls.p2StampBox;
          const overlapsDanger = s.hero.x + s.hero.w > b.x - 10 && s.hero.x < b.x + b.w + 10;
          const wouldCrossStamp =
            (heroCx < b.x && targetX > b.x - 10) || (heroCx > b.x + b.w && targetX < b.x + b.w + 10);
          if (overlapsDanger) {
            const goLeft = (heroCx <= b.x + b.w * 0.5 && b.x >= 56) || b.x + b.w > 760;
            goalX = goLeft ? Math.max(22, b.x - 36) : Math.min(760, b.x + b.w + 36);
          } else if (wouldCrossStamp) {
            await bot.wait(3);
            continue;
          }
        }
        if (Math.abs(heroCx - goalX) <= 8 && (!dodgeActiveStamp || ls.p2StampPhase !== 'telegraph')) return;
        if (Math.abs(heroCx - goalX) <= 8) {
          await bot.wait(3);
          continue;
        }
        const rev = Boolean(s.hero.modifiers?.controlsReversed);
        const wantR = heroCx < goalX;
        const key = rev ? (wantR ? 'left' : 'right') : wantR ? 'right' : 'left';
        const overVanishZone = s.hero.x >= 11.2 * 32 && s.hero.x <= 14.3 * 32;
        if (overVanishZone && s.hero.grounded) await bot.press([key, 'jump'], 14);
        else await bot.press([key], 3);
      }
    };
    for (let ti = 0; ti < 2; ti++) {
      const tt = ti === 0 ? 7.5 * 32 + 19 : 18.5 * 32 + 19;
      while (lm.level.getLevelState()?.phase === 2 && !lm.level.getLevelState()?.tethers?.[ti]?.cut) {
        await moveP2(tt, true, 240);
        if (lm.level.getLevelState()?.phase !== 2 || lm.level.getLevelState()?.tethers?.[ti]?.cut) break;
        await bot.until(() => lm.level.getLevelState()?.phase !== 2 || lm.level.getLevelState()?.p2StampPhase === 'telegraph', 120);
        const b = lm.level.getLevelState()?.p2StampBox;
        await moveP2(b ? (b.x >= 56 ? Math.max(22, b.x - 36) : Math.min(760, b.x + b.w + 36)) : tt - 90, false, 90);
        await bot.until(() => lm.level.getLevelState()?.phase !== 2 || lm.level.getLevelState()?.p2StampPhase === 'cooldown', 100);
      }
    }
    await bot.until(() => lm.level.getLevelState()?.phase === 3, 120);
    // Intentionally walk down bold YOUR USUAL MOVE trap route
    if (lm.level.getLevelState()?.counterRouteIsLower) {
      await holdUntil(bot, ['right'], (s) => s.hero.x >= 10.6 * 32, 160);
      await bot.press(['right', 'jump'], 14);
      await bot.until((s) => s.hero.grounded && s.hero.y <= 350, 80);
    }
    await holdUntil(bot, ['right'], (s) => s.state !== GAME_STATE.PLAYING || s.hero.x >= 15.0 * 32, 180);
    await bot.wait(90);
    return bot.assertOutcome('die:usual_move_trap', 32);
  });

  harness.register('tu_kaun_hai', 'dailyKaleshSystemTest', async () => {
    const { generateDailyGauntlet, buildDailyCardText } = window.__engine.dailyKalesh;
    const lvls = harness.levelManager.levels;
    const assert = (cond, msg) => {
      if (!cond) throw new Error(msg);
    };

    const g1 = generateDailyGauntlet('2026-12-27', lvls);
    const g2 = generateDailyGauntlet('2026-12-27', lvls);
    const g3 = generateDailyGauntlet('2026-12-28', lvls);

    assert(g1.seed === g2.seed, 'Daily seed must be deterministic per UTC date');
    assert(JSON.stringify(g1.levelIndices) === JSON.stringify(g2.levelIndices), 'Daily picks must match across calls');
    assert(g1.modifierId === g2.modifierId, 'Daily modifier must match across calls');
    assert(g1.levelIndices.length === 3 && new Set(g1.levelIndices).size === 3, 'Daily must pick 3 distinct levels');
    assert(!g1.levelSlugs.includes('chhod_de_bhai'), 'Daily must exclude unfinished stub slot');
    assert(g1.seed !== g3.seed, 'Adjacent UTC dates must yield distinct seeds');

    const card = buildDailyCardText({
      dateKey: '2026-12-27',
      modifierId: g1.modifierId,
      deaths: 2,
      elapsedSec: 27.4,
      parMet: true,
    });
    assert(card.includes('DAILY KALESH // 2026-12-27'), `Unexpected card text: ${card}`);

    const run = harness.levelManager.startDailyKalesh({ dateKey: '2026-12-27' });
    assert(run && harness.levelManager.dailyRun?.levelIndices?.length === 3, 'startDailyKalesh failed to initialize run');
    if (run.modifierId === 'NO_HINTS') {
      assert(harness.levelManager.activateClue({ bypassDeathGate: true }) === false, 'NO_HINTS daily modifier must block clues');
    }
    harness.levelManager.exitDailyKalesh();
    assert(harness.levelManager.dailyRun === null, 'exitDailyKalesh failed to clear run');

    return { ok: true, slug: 'tu_kaun_hai', botName: 'dailyKaleshSystemTest', actual: 'pass', simSeconds: 0.1 };
  });
}
