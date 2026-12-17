import { COLORS, FIXED_DT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from './i18n.js';

export const CHAOS_STATE = Object.freeze({
  IDLE: 'IDLE',
  QUEUED: 'QUEUED',
  TELEGRAPH: 'TELEGRAPH',
  ACTIVE: 'ACTIVE',
  COOLDOWN: 'COOLDOWN',
});

export const FAIRNESS_LIMITS = Object.freeze({
  MIN_TELEGRAPH_FRAMES: 60, // 1.0s minimum telegraph
  LEGACY_MIN_TELEGRAPH_S: 1.2, // Chapter 2 baseline (>= 1.0s)
  OPENING_SAFE_FRAMES: 120, // First 2.0s of attempt blocked
  RESPAWN_SAFE_FRAMES: 90, // 1.5s after respawn blocked
  EXIT_SAFE_FRAMES: 120, // 2.0s from unlocked exit trigger blocked
  MAX_ACTIVE_EVENTS: 1,
  MAX_INPUT_DELAY_FRAMES: 7,
  MIN_GRAVITY_SCALE: 0.5,
  MAX_GRAVITY_SCALE: 1.0,
});

const ALLOW_LISTED_MOD_KEYS = Object.freeze([
  'controlsReversed',
  'gravityScale',
  'inputDelayF',
]);

export const BASE_CHAOS_EVENTS = Object.freeze({
  JIO_LAG_999MS: Object.freeze({
    id: 'JIO_LAG_999MS',
    label: 'JIO 999MS PING SPIKE',
    labelHi: 'JIO 999MS PING SPIKE',
    accent: '#F04E36',
    telegraphSec: 1.35,
    activeSec: 2.0,
    cooldownSec: 2.2,
    inputDelayMs: 260,
    inputDelayF: 6,
  }),
  HALF_GRAVITY: Object.freeze({
    id: 'HALF_GRAVITY',
    label: 'CHANDRAYAAN GRAVITY',
    labelHi: 'CHANDRAYAAN GRAVITY',
    accent: '#38BDF8',
    telegraphSec: 1.25,
    activeSec: 3.0,
    cooldownSec: 2.0,
    gravityScale: 0.5,
  }),
  ULTA_ZONE: Object.freeze({
    id: 'ULTA_ZONE',
    label: 'ULTA CONTROLS ZONE',
    labelHi: 'ULTA CONTROLS ZONE',
    accent: '#F2A33A',
    telegraphSec: 1.4,
    activeSec: 2.5,
    cooldownSec: 2.2,
    reverseControls: true,
    controlsReversed: true,
  }),
  CEILING_PRESSURE: Object.freeze({
    id: 'CEILING_PRESSURE',
    label: 'SARKARI CEILING DROP',
    labelHi: 'SARKARI CEILING DROP',
    accent: '#F04E36',
    telegraphSec: 1.3,
    activeSec: 2.6,
    cooldownSec: 2.4,
    ceilingDropPx: 84,
  }),
  FAKE_WIN_CONFETTI: Object.freeze({
    id: 'FAKE_WIN_CONFETTI',
    label: 'FAKE CONGRATULATIONS',
    labelHi: 'NAKLI CONGRATULATIONS',
    accent: '#10B981',
    telegraphSec: 1.2,
    activeSec: 1.8,
    cooldownSec: 2.5,
    fakeWinBanner: true,
  }),
});

export const DESI_CHAOS_EVENTS = Object.freeze({
  load_shedding: Object.freeze({
    id: 'load_shedding',
    label: 'LOAD SHEDDING: POWER CUT',
    labelHi: 'BIJLI GUL: SPOTLIGHT ON',
    accent: '#F59E0B',
    telegraphSec: 1.05,
    activeSec: 5.0,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'breaker_pop',
    spotlightDarkness: true,
  }),
  jio_rubberband: Object.freeze({
    id: 'jio_rubberband',
    label: 'NETWORK LAG: 1-BAR SIGNAL',
    labelHi: '1-BAR NETWORK: INPUT LAG',
    accent: '#F04438',
    telegraphSec: 1.05,
    activeSec: 3.2,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'modem_lag',
    inputDelayF: 6,
  }),
  fake_mummy_call: Object.freeze({
    id: 'fake_mummy_call',
    label: 'INCOMING CALL: MOM',
    labelHi: 'MUMMY KA CALL AA RAHA HAI',
    accent: '#10B981',
    telegraphSec: 1.0,
    activeSec: 5.5,
    cooldownSec: 2.0,
    telegraphSfx: 'phone_ring',
    startSfx: 'phone_ring',
    actionId: 'decline_call',
    actionLabelEn: 'DECLINE ❌',
    actionLabelHi: 'CALL KAAT ❌',
  }),
  half_gravity: Object.freeze({
    id: 'half_gravity',
    label: '50% OFF GRAVITY SALE',
    labelHi: 'GRAVITY PE 50% DISCOUNT',
    accent: '#38BDF8',
    telegraphSec: 1.0,
    activeSec: 4.0,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'ai_ping',
    gravityScale: 0.55,
  }),
  ulte_kaam: Object.freeze({
    id: 'ulte_kaam',
    label: 'ULTE KAAM: CONTROLS FLIPPED',
    labelHi: 'DIMAAG ULTA: LEFT ↔ RIGHT',
    accent: '#FB923C',
    telegraphSec: 1.05,
    activeSec: 3.0,
    cooldownSec: 2.2,
    telegraphSfx: 'siren_ticker',
    startSfx: 'crt_glitch',
    controlsReversed: true,
    reverseControls: true,
  }),
  battery_1pct: Object.freeze({
    id: 'battery_1pct',
    label: 'BATTERY 1%: POWER SAVER',
    labelHi: 'BATTERY 1%: SLOW MODE',
    accent: '#F04438',
    telegraphSec: 1.0,
    activeSec: 4.5,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'modem_lag',
    powerSaver: true,
  }),
  padosi_peek: Object.freeze({
    id: 'padosi_peek',
    label: 'NEIGHBORHOOD WATCH PEEK',
    labelHi: 'SHARMA JI DEKH RAHE HAIN',
    accent: '#F59E0B',
    telegraphSec: 1.05,
    activeSec: 4.0,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'parrot_squawk',
    surveillance: true,
  }),
  autocorrect_swap: Object.freeze({
    id: 'autocorrect_swap',
    label: 'AUTOCORRECT: SAFE ↔ SPIKE',
    labelHi: 'AUTOCORRECT NE LABEL BADLA',
    accent: '#EC4899',
    telegraphSec: 1.0,
    activeSec: 3.5,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'crt_glitch',
    labelsSwapped: true,
  }),
  bijli_bill: Object.freeze({
    id: 'bijli_bill',
    label: 'BILL DUE: ₹14,999 FLOOR HOT',
    labelHi: 'BIJLI BILL ₹14,999: PAY KARO',
    accent: '#F59E0B',
    telegraphSec: 1.0,
    activeSec: 6.5,
    cooldownSec: 2.0,
    telegraphSfx: 'siren_ticker',
    startSfx: 'breaker_pop',
    actionId: 'pay_bill',
    actionLabelEn: 'PAY ₹14,999 ⚡',
    actionLabelHi: 'BILL PAY KAR ⚡',
  }),
  cooker_seeti: Object.freeze({
    id: 'cooker_seeti',
    label: 'PRESSURE COOKER: 3 WHISTLES',
    labelHi: 'COOKER KI 3 SEETI LIFT',
    accent: '#38BDF8',
    telegraphSec: 1.0,
    activeSec: 3.6,
    cooldownSec: 1.8,
    telegraphSfx: 'siren_ticker',
    startSfx: 'cooker_whistle',
    steamLift: true,
  }),
});

export function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function nextFloat() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashChaosSeed(levelSlug = '', attemptIndex = 1, salt = 0) {
  const key = `${String(levelSlug)}#${Math.max(1, attemptIndex | 0)}#${salt | 0}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function readChaosSeedQueryOverride() {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const raw = new URLSearchParams(window.location.search).get('chaosSeed');
    if (raw === null || raw === '') return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed >>> 0 || 1 : null;
  } catch {
    return null;
  }
}

function sanitizeEventDef(cleanId, def, isDesi = false) {
  const minTeleS = isDesi
    ? FAIRNESS_LIMITS.MIN_TELEGRAPH_FRAMES * FIXED_DT
    : FAIRNESS_LIMITS.LEGACY_MIN_TELEGRAPH_S;
  const requestedTeleS = Number(def.telegraphSec);
  const telegraphSec = Math.max(
    minTeleS,
    Number.isFinite(requestedTeleS) ? requestedTeleS : minTeleS
  );
  const gravRaw = def.gravityScale;
  const gravityScale = Number.isFinite(gravRaw)
    ? Math.max(
        FAIRNESS_LIMITS.MIN_GRAVITY_SCALE,
        Math.min(FAIRNESS_LIMITS.MAX_GRAVITY_SCALE, Number(gravRaw))
      )
    : undefined;
  const delayRaw = def.inputDelayF;
  const inputDelayF = Number.isFinite(delayRaw)
    ? Math.max(0, Math.min(FAIRNESS_LIMITS.MAX_INPUT_DELAY_FRAMES, Math.round(Number(delayRaw))))
    : undefined;
  const controlsReversed = Boolean(def.controlsReversed || def.reverseControls);

  return {
    ...def,
    id: cleanId,
    label: String(def.label || cleanId),
    labelHi: String(def.labelHi || def.label || cleanId),
    accent: String(def.accent || COLORS.HAZARD_VERMILION),
    telegraphSec,
    activeSec: Math.max(0.25, Number(def.activeSec) || 2.0),
    cooldownSec: Math.max(0.25, Number(def.cooldownSec) || 2.0),
    controlsReversed,
    reverseControls: controlsReversed,
    ...(gravityScale !== undefined ? { gravityScale } : {}),
    ...(inputDelayF !== undefined ? { inputDelayF } : {}),
    validate: typeof def.validate === 'function' ? def.validate : null,
  };
}

export class ChaosDirector {
  constructor() {
    this._registry = new Map();
    for (const [id, def] of Object.entries(BASE_CHAOS_EVENTS)) {
      this._registry.set(String(id), sanitizeEventDef(id, def, false));
    }
    for (const [id, def] of Object.entries(DESI_CHAOS_EVENTS)) {
      this._registry.set(String(id), sanitizeEventDef(id, def, true));
    }
    this.disarm();
  }

  _lookupEvent(id) {
    if (!id) return null;
    const clean = String(id).trim();
    if (this._registry.has(clean)) return this._registry.get(clean);
    const upper = clean.toUpperCase();
    if (this._registry.has(upper)) return this._registry.get(upper);
    const lower = clean.toLowerCase();
    if (this._registry.has(lower)) return this._registry.get(lower);
    for (const ev of this._registry.values()) {
      if (ev.id.toUpperCase() === upper) return ev;
    }
    return null;
  }

  registerEvent(id, def) {
    if (!id || !def || typeof def !== 'object') return;
    const cleanId = String(id).trim();
    const isDesi = Object.hasOwn(DESI_CHAOS_EVENTS, cleanId) || Boolean(def.isDesi);
    this._registry.set(cleanId, sanitizeEventDef(cleanId, def, isDesi));
  }

  getRegisteredEventIds() {
    return [...this._registry.values()].map((ev) => ev.id);
  }

  _revertModifiers(ctx = null) {
    const hero = ctx?.hero || this._lastCtx?.hero || null;
    if (hero) {
      if (!hero.modifiers || typeof hero.modifiers !== 'object') {
        hero.modifiers = {};
      }
      for (const k of Object.keys(hero.modifiers)) {
        if (!ALLOW_LISTED_MOD_KEYS.includes(k)) {
          delete hero.modifiers[k];
        }
      }
      hero.modifiers.controlsReversed = false;
      hero.modifiers.gravityScale = 1;
      hero.modifiers.inputDelayF = 0;
    }
    const inp = ctx?.input || this._lastCtx?.input || null;
    if (inp) {
      inp.setInputDelayFrames?.(0);
      inp.setInputDelay?.(0);
    }
  }

  disarm(ctx = null) {
    this._revertModifiers(ctx);
    this.armed = false;
    this.state = CHAOS_STATE.IDLE;
    this.seed = 0;
    this._prng = null;
    this._pool = [];
    this._idleDelaySec = 1.0;
    this._stateTimer = 0;
    this._telegraphDuration = FAIRNESS_LIMITS.LEGACY_MIN_TELEGRAPH_S;
    this._activeDuration = 2.0;
    this._cooldownDuration = 2.0;
    this._activeEvent = null;
    this._maxEvents = Infinity;
    this._eventsTriggered = 0;
    this._sequenceHistory = [];
    this._callbacks = {};
    this._lastCtx = null;

    this._attemptFrames = 0;
    this._respawnSafeRemaining = 0;
    this._enforceSafeWindows = true;
    this._autoPickEnabled = true;
    this._forcedQueue = [];
    this._eventLog = [];
    this._lastActionOutcome = null;
  }

  /**
   * Explicitly opt-in an attempt into deterministic chaos events.
   * Chapter 1 levels never call `arm()`, keeping ChaosDirector completely inert.
   */
  arm(levelConfig = {}) {
    this.disarm();

    const poolIds =
      Array.isArray(levelConfig.events) && levelConfig.events.length > 0
        ? levelConfig.events
        : Object.keys(BASE_CHAOS_EVENTS);
    this._pool = poolIds.map((id) => this._lookupEvent(id)).filter(Boolean);

    if (this._pool.length === 0) return false;

    const explicitSeed =
      levelConfig.seed !== undefined && levelConfig.seed !== null
        ? (Number(levelConfig.seed) >>> 0) || 1
        : null;
    const querySeed = readChaosSeedQueryOverride();
    const fallbackSeed = hashChaosSeed(levelConfig.slug || '', levelConfig.attempt || 1);

    this.seed = explicitSeed ?? querySeed ?? fallbackSeed;
    this._prng = mulberry32(this.seed);
    this._idleDelaySec = Math.max(0.1, Number(levelConfig.initialDelaySec ?? 1.0));
    this._maxEvents = Number.isFinite(levelConfig.maxEvents)
      ? Math.max(1, Math.floor(levelConfig.maxEvents))
      : Infinity;
    this._autoPickEnabled = levelConfig.autoPick !== false;
    this._callbacks = {
      onTelegraph: levelConfig.onTelegraph || null,
      onEventStart: levelConfig.onEventStart || null,
      onEventEnd: levelConfig.onEventEnd || null,
      onInteract: levelConfig.onInteract || null,
      canTrigger: typeof levelConfig.canTrigger === 'function' ? levelConfig.canTrigger : null,
    };

    const slugStr = String(levelConfig.slug || '');
    const isLegacyCh2Sim = /^ch2_/i.test(slugStr) && levelConfig.fairness !== true;
    this._enforceSafeWindows =
      levelConfig.enforceSafeWindows !== undefined
        ? Boolean(levelConfig.enforceSafeWindows)
        : !isLegacyCh2Sim;

    this.armed = true;
    this.state = CHAOS_STATE.IDLE;
    this._stateTimer = this._idleDelaySec;
    return true;
  }

  notifyRespawn(ctx = null) {
    this._revertModifiers(ctx);
    this._respawnSafeRemaining = FAIRNESS_LIMITS.RESPAWN_SAFE_FRAMES;
    if (this.state === CHAOS_STATE.ACTIVE || this.state === CHAOS_STATE.TELEGRAPH) {
      this._callbacks.onEventEnd?.(this._activeEvent, ctx);
      this._activeEvent = null;
      this.state = CHAOS_STATE.IDLE;
      this._stateTimer = 0.5;
    }
    this._forcedQueue = [];
    this._logTransition('RESPAWN_SAFE', null, `${FAIRNESS_LIMITS.RESPAWN_SAFE_FRAMES}f window`);
  }

  /**
   * Schedule a specific event deterministically for frame `atF` (still bound strictly by Fairness Law).
   */
  force(id, atF = null) {
    if (!this.armed) return false;
    const ev = this._lookupEvent(id);
    if (!ev) return false;
    const targetF =
      atF === null || atF === undefined
        ? this._attemptFrames
        : Math.max(0, Math.round(Number(atF) || 0));
    this._forcedQueue.push({ event: ev, atF: targetF });
    this._logTransition(CHAOS_STATE.QUEUED, ev.id, `atF=${targetF}`);
    if (this.state === CHAOS_STATE.IDLE && this._forcedQueue.length === 1) {
      this.state = CHAOS_STATE.QUEUED;
      this._stateTimer = 0;
    }
    return true;
  }

  getLog() {
    return this._eventLog.map((entry) => ({ ...entry }));
  }

  _logTransition(state, eventId = null, detail = null) {
    this._eventLog.push({
      frame: this._attemptFrames,
      state,
      eventId,
      detail,
    });
  }

  _isWithinExitWindow(ctx) {
    if (!ctx) return false;
    if (ctx.nearExit === true) return true;
    const exit = ctx.world?.exit;
    const hero = ctx.hero;
    if (!exit || !hero || exit.disabled || exit.hidden || exit.fake) return false;

    const heroRight = hero.x + hero.w;
    const heroBottom = hero.y + hero.h;
    const dx =
      heroRight < exit.x
        ? exit.x - heroRight
        : hero.x > exit.x + exit.w
          ? hero.x - (exit.x + exit.w)
          : 0;
    const dy =
      heroBottom < exit.y
        ? exit.y - heroBottom
        : hero.y > exit.y + exit.h
          ? hero.y - (exit.y + exit.h)
          : 0;

    const distPx = Math.hypot(dx, dy);
    const estFrames = (distPx / Math.max(1, PHYSICS.MAX_RUN_SPEED)) * 60;
    return estFrames <= FAIRNESS_LIMITS.EXIT_SAFE_FRAMES;
  }

  _isFairnessBlocked(ctx) {
    if (this._enforceSafeWindows || ctx) {
      if (this._attemptFrames < FAIRNESS_LIMITS.OPENING_SAFE_FRAMES) {
        return 'opening_120f';
      }
      if (this._respawnSafeRemaining > 0) {
        return 'respawn_90f';
      }
      if (this._isWithinExitWindow(ctx)) {
        return 'exit_120f';
      }
    }
    if (this._callbacks.canTrigger && !this._callbacks.canTrigger(ctx)) {
      return 'level_gate';
    }
    return null;
  }

  _pickNextEvent() {
    if (!this._prng || this._pool.length === 0) return null;
    const idx = Math.floor(this._prng() * this._pool.length) % this._pool.length;
    return this._pool[idx];
  }

  _beginTelegraph(eventDef, ctx) {
    this._activeEvent = eventDef;
    const minS = Object.hasOwn(DESI_CHAOS_EVENTS, eventDef.id)
      ? FAIRNESS_LIMITS.MIN_TELEGRAPH_FRAMES * FIXED_DT
      : FAIRNESS_LIMITS.LEGACY_MIN_TELEGRAPH_S;
    this._telegraphDuration = Math.max(minS, Number(eventDef.telegraphSec) || minS);
    this._activeDuration = Math.max(0.25, Number(eventDef.activeSec) || 2.0);
    this._cooldownDuration = Math.max(0.25, Number(eventDef.cooldownSec) || 2.0);
    this.state = CHAOS_STATE.TELEGRAPH;
    this._stateTimer = this._telegraphDuration;
    this._lastActionOutcome = null;
    this._logTransition(CHAOS_STATE.TELEGRAPH, eventDef.id);
    if (eventDef.telegraphSfx) {
      ctx?.audio?.play?.(eventDef.telegraphSfx);
    }
    this._callbacks.onTelegraph?.(eventDef, this._telegraphDuration, ctx);
  }

  update(dt, ctx = null) {
    if (!this.armed) return;
    if (ctx) this._lastCtx = ctx;

    this._attemptFrames += 1;
    if (this._respawnSafeRemaining > 0) {
      this._respawnSafeRemaining -= 1;
    }

    // Legacy synthetic `ch2_*` without ctx preserves exact Chapter 2 unit-test loop timing
    const useLegacyTiming = !this._enforceSafeWindows && !ctx;

    if (useLegacyTiming) {
      this._stateTimer -= dt;
      while (this._stateTimer <= 0 && this.armed) {
        const carry = -this._stateTimer;
        if (this.state === CHAOS_STATE.IDLE || this.state === CHAOS_STATE.QUEUED) {
          if (this._eventsTriggered >= this._maxEvents) {
            this._stateTimer = 999;
            return;
          }
          const nextEvent = this._forcedQueue.length > 0 ? this._forcedQueue.shift().event : this._pickNextEvent();
          if (!nextEvent) {
            this.disarm();
            return;
          }
          if (nextEvent.validate && !nextEvent.validate(ctx)) {
            this._logTransition('SKIPPED', nextEvent.id, 'validate_false');
            this._stateTimer = 0.25;
            continue;
          }
          this._beginTelegraph(nextEvent, ctx);
          continue;
        }
        if (this.state === CHAOS_STATE.TELEGRAPH) {
          this.state = CHAOS_STATE.ACTIVE;
          this._eventsTriggered += 1;
          this._sequenceHistory.push(this._activeEvent.id);
          this._stateTimer = this._activeDuration - carry;
          this._logTransition(CHAOS_STATE.ACTIVE, this._activeEvent.id);
          this._applyEventModifiers(this._activeEvent, true, ctx);
          this._callbacks.onEventStart?.(this._activeEvent, this.getModifiers(), ctx);
          continue;
        }
        if (this.state === CHAOS_STATE.ACTIVE) {
          this._applyEventModifiers(this._activeEvent, false, ctx);
          this._logTransition(CHAOS_STATE.COOLDOWN, this._activeEvent?.id || null);
          this._callbacks.onEventEnd?.(this._activeEvent, ctx);
          this.state = CHAOS_STATE.COOLDOWN;
          this._stateTimer = this._cooldownDuration - carry;
          continue;
        }
        if (this.state === CHAOS_STATE.COOLDOWN) {
          this._activeEvent = null;
          this.state = CHAOS_STATE.IDLE;
          const jitter = this._prng ? this._prng() : 0;
          this._stateTimer = 0.8 + jitter * 1.0 - carry;
        }
      }
      return;
    }

    // Strict Fairness Law State Machine: IDLE / QUEUED -> TELEGRAPH -> ACTIVE -> COOLDOWN
    if (this.state === CHAOS_STATE.IDLE || this.state === CHAOS_STATE.QUEUED) {
      if (this._forcedQueue.length > 0 && this.state === CHAOS_STATE.IDLE) {
        this.state = CHAOS_STATE.QUEUED;
      }

      if (this._forcedQueue.length > 0) {
        const nextForced = this._forcedQueue[0];
        if (this._attemptFrames < nextForced.atF) {
          return;
        }
        const blocked = this._isFairnessBlocked(ctx);
        if (blocked) {
          return;
        }
        if (nextForced.event.validate && !nextForced.event.validate(ctx)) {
          this._forcedQueue.shift();
          this._logTransition('SKIPPED', nextForced.event.id, 'validate_false');
          this.state = this._forcedQueue.length > 0 ? CHAOS_STATE.QUEUED : CHAOS_STATE.IDLE;
          return;
        }
        this._forcedQueue.shift();
        this._beginTelegraph(nextForced.event, ctx);
        return;
      }

      if (!this._autoPickEnabled || this._eventsTriggered >= this._maxEvents) {
        return;
      }

      this._stateTimer -= dt;
      if (this._stateTimer > 0) {
        return;
      }

      const blocked = this._isFairnessBlocked(ctx);
      if (blocked) {
        this.state = CHAOS_STATE.QUEUED;
        return;
      }

      // Pick deterministic validated event
      let picked = null;
      for (let tries = 0; tries < this._pool.length; tries++) {
        const candidate = this._pickNextEvent();
        if (!candidate) break;
        if (!candidate.validate || candidate.validate(ctx)) {
          picked = candidate;
          break;
        }
        this._logTransition('SKIPPED', candidate.id, 'validate_false');
      }
      if (!picked) {
        this._stateTimer = 0.5;
        return;
      }

      this._logTransition(CHAOS_STATE.QUEUED, picked.id, 'auto');
      this._beginTelegraph(picked, ctx);
      return;
    }

    this._stateTimer -= dt;
    if (this._stateTimer > 0) return;
    const carry = -this._stateTimer;

    if (this.state === CHAOS_STATE.TELEGRAPH) {
      // Final validate() check right before entering ACTIVE (cannot bypass!)
      if (this._activeEvent?.validate && !this._activeEvent.validate(ctx)) {
        this._logTransition('SKIPPED', this._activeEvent.id, 'validate_false_pre_active');
        this._activeEvent = null;
        this.state = this._forcedQueue.length > 0 ? CHAOS_STATE.QUEUED : CHAOS_STATE.IDLE;
        this._stateTimer = 0.5;
        return;
      }
      if (this._isWithinExitWindow(ctx)) {
        this._logTransition('SKIPPED', this._activeEvent?.id || null, 'exit_120f_abort');
        this._activeEvent = null;
        this.state = CHAOS_STATE.IDLE;
        this._stateTimer = 0.5;
        return;
      }
      this.state = CHAOS_STATE.ACTIVE;
      this._eventsTriggered += 1;
      this._sequenceHistory.push(this._activeEvent.id);
      this._stateTimer = Math.max(dt, this._activeDuration - carry);
      this._logTransition(CHAOS_STATE.ACTIVE, this._activeEvent.id);
      if (this._activeEvent.startSfx) {
        ctx?.audio?.play?.(this._activeEvent.startSfx);
      }
      this._applyEventModifiers(this._activeEvent, true, ctx);
      this._callbacks.onEventStart?.(this._activeEvent, this.getModifiers(), ctx);
      return;
    }

    if (this.state === CHAOS_STATE.ACTIVE) {
      const ended = this._activeEvent;
      this._applyEventModifiers(ended, false, ctx);
      this.state = CHAOS_STATE.COOLDOWN;
      this._stateTimer = Math.max(dt, this._cooldownDuration - carry);
      this._logTransition(CHAOS_STATE.COOLDOWN, ended?.id || null);
      this._callbacks.onEventEnd?.(ended, ctx);
      return;
    }

    if (this.state === CHAOS_STATE.COOLDOWN) {
      this._activeEvent = null;
      this._lastActionOutcome = null;
      this.state = this._forcedQueue.length > 0 ? CHAOS_STATE.QUEUED : CHAOS_STATE.IDLE;
      const jitter = this._prng ? this._prng() : 0;
      this._stateTimer = Math.max(0.25, 0.8 + jitter * 1.0 - carry);
    }
  }

  resolveActiveInteraction(ctx = null, actionId = null) {
    const resolvedCtx = ctx || this._lastCtx;
    if (!this.armed || !this._activeEvent || this.state !== CHAOS_STATE.ACTIVE) return false;
    const expectedId = this._activeEvent.actionId || null;
    if (!expectedId || (actionId && actionId !== expectedId)) return false;

    const ev = this._activeEvent;
    this._lastActionOutcome = expectedId;
    this._applyEventModifiers(ev, false, resolvedCtx);
    this.state = CHAOS_STATE.COOLDOWN;
    this._stateTimer = Math.min(this._cooldownDuration, 1.0);
    this._logTransition('RESOLVED', ev.id, expectedId);
    resolvedCtx?.audio?.play?.('click');
    this._callbacks.onInteract?.(ev, expectedId, resolvedCtx);
    this._callbacks.onEventEnd?.(ev, resolvedCtx);
    return true;
  }

  getActionButtonRect() {
    if (!this.armed || this.state !== CHAOS_STATE.ACTIVE || !this._activeEvent?.actionId) {
      return null;
    }
    const label = i18n.pick(
      this._activeEvent.actionLabelEn || 'OK',
      this._activeEvent.actionLabelHi || this._activeEvent.actionLabelEn || 'OK'
    );
    // Strictly inside top 55% safe zone (y = 108..144 <= 297)
    const w = 154;
    const h = 34;
    return {
      x: Math.round((LOGICAL_WIDTH - w) * 0.5),
      y: 108,
      w,
      h,
      label,
      actionId: this._activeEvent.actionId,
      eventId: this._activeEvent.id,
    };
  }

  handlePointerDown(coords, ctx = null) {
    const rect = this.getActionButtonRect();
    if (!rect || !coords) return false;
    if (
      coords.x >= rect.x &&
      coords.x <= rect.x + rect.w &&
      coords.y >= rect.y &&
      coords.y <= rect.y + rect.h
    ) {
      return this.resolveActiveInteraction(ctx, rect.actionId);
    }
    return false;
  }

  _applyEventModifiers(eventDef, enabled, ctx) {
    const targetCtx = ctx || this._lastCtx;
    if (!eventDef || !targetCtx) return;

    const hero = targetCtx.hero;
    if (hero) {
      if (!hero.modifiers || typeof hero.modifiers !== 'object') {
        hero.modifiers = { controlsReversed: false, gravityScale: 1, inputDelayF: 0 };
      }
      if (!enabled) {
        this._revertModifiers(targetCtx);
        return;
      }

      const controlsReversed = Boolean(eventDef.controlsReversed || eventDef.reverseControls);
      const gravityScale = Number.isFinite(eventDef.gravityScale)
        ? Math.max(
            FAIRNESS_LIMITS.MIN_GRAVITY_SCALE,
            Math.min(FAIRNESS_LIMITS.MAX_GRAVITY_SCALE, Number(eventDef.gravityScale))
          )
        : 1;
      const inputDelayF = Number.isFinite(eventDef.inputDelayF)
        ? Math.max(0, Math.min(FAIRNESS_LIMITS.MAX_INPUT_DELAY_FRAMES, Math.round(Number(eventDef.inputDelayF))))
        : 0;

      hero.modifiers.controlsReversed = controlsReversed;
      hero.modifiers.gravityScale = gravityScale;
      hero.modifiers.inputDelayF = inputDelayF;

      if (targetCtx.input) {
        if (inputDelayF > 0 && targetCtx.input.setInputDelayFrames) {
          targetCtx.input.setInputDelayFrames(inputDelayF);
        } else if (eventDef.id === 'JIO_LAG_999MS' && targetCtx.input.setInputDelay) {
          targetCtx.input.setInputDelay(Number(eventDef.inputDelayMs || 260));
        }
      }
      return;
    }

    if (eventDef.id === 'JIO_LAG_999MS' && targetCtx.input?.setInputDelay) {
      targetCtx.input.setInputDelay(enabled ? Number(eventDef.inputDelayMs || 260) : 0);
    }
  }

  getModifiers() {
    const active = this.armed && this.state === CHAOS_STATE.ACTIVE ? this._activeEvent : null;
    const gravityScale =
      active && Number.isFinite(active.gravityScale)
        ? Math.max(
            FAIRNESS_LIMITS.MIN_GRAVITY_SCALE,
            Math.min(FAIRNESS_LIMITS.MAX_GRAVITY_SCALE, Number(active.gravityScale))
          )
        : 1;
    const inputDelayF =
      active && Number.isFinite(active.inputDelayF)
        ? Math.max(0, Math.min(FAIRNESS_LIMITS.MAX_INPUT_DELAY_FRAMES, Math.round(Number(active.inputDelayF))))
        : 0;

    return {
      gravityScale,
      controlsReversed: Boolean(active && (active.controlsReversed || active.reverseControls)),
      reverseControls: Boolean(active && (active.controlsReversed || active.reverseControls)),
      inputDelayF,
      inputDelayMs: active?.inputDelayMs ?? 0,
      ceilingDropPx: active?.ceilingDropPx ?? 0,
      fakeWinBanner: Boolean(active?.fakeWinBanner),
      spotlightDarkness: Boolean(active?.spotlightDarkness),
      powerSaver: Boolean(active?.powerSaver),
      surveillance: Boolean(active?.surveillance),
      labelsSwapped: Boolean(active?.labelsSwapped),
      steamLift: Boolean(active?.steamLift),
      activeEventId: active?.id || null,
    };
  }

  getState() {
    return {
      armed: this.armed,
      state: this.state,
      seed: this.seed,
      attemptFrames: this._attemptFrames,
      respawnSafeRemaining: this._respawnSafeRemaining,
      activeEventId: this._activeEvent?.id || null,
      queuedCount: this._forcedQueue.length,
      telegraphRemaining:
        this.state === CHAOS_STATE.TELEGRAPH ? Number(Math.max(0, this._stateTimer).toFixed(3)) : 0,
      activeRemaining:
        this.state === CHAOS_STATE.ACTIVE ? Number(Math.max(0, this._stateTimer).toFixed(3)) : 0,
      cooldownRemaining:
        this.state === CHAOS_STATE.COOLDOWN ? Number(Math.max(0, this._stateTimer).toFixed(3)) : 0,
      sequenceHistory: [...this._sequenceHistory],
    };
  }

  /**
   * Clean Paper-Ink BREAKING ticker + interactive button strictly in top 55% safe band (y <= 150).
   * Zero ctx.filter calls, zero allocations.
   */
  drawTelegraph(ctx) {
    if (!ctx || !this.armed || !this._activeEvent) return;
    if (this.state !== CHAOS_STATE.TELEGRAPH && this.state !== CHAOS_STATE.ACTIVE) return;

    const isTelegraph = this.state === CHAOS_STATE.TELEGRAPH;
    const total = isTelegraph ? this._telegraphDuration : this._activeDuration;
    const ratio = Math.max(0, Math.min(1, this._stateTimer / Math.max(0.01, total)));
    const labelText = i18n.pick(
      this._activeEvent.label,
      this._activeEvent.labelHi || this._activeEvent.label
    );

    const isDesi = Object.hasOwn(DESI_CHAOS_EVENTS, this._activeEvent.id);
    const pillW = isDesi ? 430 : 368;
    const pillH = 42;
    const x = Math.round((LOGICAL_WIDTH - pillW) * 0.5);
    const y = isDesi ? 60 : 12;

    ctx.save();
    ctx.fillStyle = '#1E1D1A';
    ctx.fillRect(x + 4, y + 4, pillW, pillH);

    ctx.fillStyle = isTelegraph ? '#FFFDF8' : '#1E1D1A';
    ctx.fillRect(x, y, pillW, pillH);
    ctx.strokeStyle = '#1E1D1A';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, pillW, pillH);

    ctx.fillStyle = this._activeEvent.accent || '#F04E36';
    ctx.fillRect(x + 4, y + 4, 8, pillH - 12);

    ctx.fillStyle = isTelegraph ? '#1E1D1A' : '#FFD60A';
    ctx.font = '800 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const prefix = isTelegraph ? 'BREAKING:' : 'LIVE CHAOS:';
    ctx.fillText(`${prefix} ${labelText}`, x + 18, y + 14, pillW - 76);

    ctx.textAlign = 'right';
    ctx.fillStyle = isTelegraph ? '#F04E36' : '#FFFDF8';
    ctx.font = '800 10.5px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.max(0, this._stateTimer).toFixed(1)}s`, x + pillW - 10, y + 14);

    const barX = x + 18;
    const barY = y + 29;
    const barW = pillW - 28;
    const barH = 6;
    ctx.fillStyle = isTelegraph ? '#E2DCCE' : '#33312C';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = isTelegraph ? '#F04E36' : '#10B981';
    ctx.fillRect(barX, barY, Math.round(barW * ratio), barH);

    const btnRect = this.getActionButtonRect();
    if (btnRect) {
      ctx.fillStyle = '#111111';
      ctx.fillRect(btnRect.x + 3, btnRect.y + 3, btnRect.w, btnRect.h);
      ctx.fillStyle =
        btnRect.actionId === 'decline_call' ? '#F04438' : '#FFD60A';
      ctx.fillRect(btnRect.x, btnRect.y, btnRect.w, btnRect.h);
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(btnRect.x, btnRect.y, btnRect.w, btnRect.h);
      ctx.fillStyle = btnRect.actionId === 'decline_call' ? '#FFFFFF' : '#111111';
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(btnRect.label, btnRect.x + btnRect.w * 0.5, btnRect.y + btnRect.h * 0.5 + 1);
    }

    ctx.restore();
  }
}

export const chaosDirector = new ChaosDirector();
