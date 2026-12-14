import { COLORS, LOGICAL_WIDTH } from '../config.js';

export const CHAOS_STATE = Object.freeze({
  IDLE: 'IDLE',
  TELEGRAPH: 'TELEGRAPH',
  ACTIVE: 'ACTIVE',
  COOLDOWN: 'COOLDOWN',
});

const MIN_TELEGRAPH_S = 1.2;

export const BASE_CHAOS_EVENTS = Object.freeze({
  JIO_LAG_999MS: Object.freeze({
    id: 'JIO_LAG_999MS',
    label: 'JIO 999MS PING SPIKE',
    accent: '#F04E36',
    telegraphSec: 1.35,
    activeSec: 2.0,
    cooldownSec: 2.2,
    inputDelayMs: 260,
  }),
  HALF_GRAVITY: Object.freeze({
    id: 'HALF_GRAVITY',
    label: 'CHANDRAYAAN GRAVITY',
    accent: '#38BDF8',
    telegraphSec: 1.25,
    activeSec: 3.0,
    cooldownSec: 2.0,
    gravityScale: 0.5,
  }),
  ULTA_ZONE: Object.freeze({
    id: 'ULTA_ZONE',
    label: 'ULTA CONTROLS ZONE',
    accent: '#F2A33A',
    telegraphSec: 1.4,
    activeSec: 2.5,
    cooldownSec: 2.2,
    reverseControls: true,
  }),
  CEILING_PRESSURE: Object.freeze({
    id: 'CEILING_PRESSURE',
    label: 'SARKARI CEILING DROP',
    accent: '#F04E36',
    telegraphSec: 1.3,
    activeSec: 2.6,
    cooldownSec: 2.4,
    ceilingDropPx: 84,
  }),
  FAKE_WIN_CONFETTI: Object.freeze({
    id: 'FAKE_WIN_CONFETTI',
    label: 'FAKE CONGRATULATIONS',
    accent: '#10B981',
    telegraphSec: 1.2,
    activeSec: 1.8,
    cooldownSec: 2.5,
    fakeWinBanner: true,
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

export class ChaosDirector {
  constructor() {
    this._registry = new Map();
    for (const [id, def] of Object.entries(BASE_CHAOS_EVENTS)) {
      this._registry.set(id, { ...def });
    }
    this.disarm();
  }

  registerEvent(id, def) {
    if (!id || !def || typeof def !== 'object') return;
    const cleanId = String(id).trim().toUpperCase();
    this._registry.set(cleanId, {
      id: cleanId,
      label: String(def.label || cleanId),
      accent: String(def.accent || COLORS.HAZARD_VERMILION),
      telegraphSec: Math.max(MIN_TELEGRAPH_S, Number(def.telegraphSec) || MIN_TELEGRAPH_S),
      activeSec: Math.max(0.25, Number(def.activeSec) || 2.0),
      cooldownSec: Math.max(0.25, Number(def.cooldownSec) || 2.0),
      ...def,
    });
  }

  getRegisteredEventIds() {
    return [...this._registry.keys()];
  }

  disarm() {
    this.armed = false;
    this.state = CHAOS_STATE.IDLE;
    this.seed = 0;
    this._prng = null;
    this._pool = [];
    this._idleDelaySec = 1.0;
    this._stateTimer = 0;
    this._telegraphDuration = MIN_TELEGRAPH_S;
    this._activeDuration = 2.0;
    this._cooldownDuration = 2.0;
    this._activeEvent = null;
    this._maxEvents = Infinity;
    this._eventsTriggered = 0;
    this._sequenceHistory = [];
    this._callbacks = {};
    this._lastCtx = null;
  }

  /**
   * Explicitly opt-in an active Chapter 2 level attempt into telegraphed chaos events.
   * Chapter 1 levels never call `arm()`, keeping ChaosDirector completely inert.
   */
  arm(levelConfig = {}) {
    this.disarm();

    const poolIds =
      Array.isArray(levelConfig.events) && levelConfig.events.length > 0
        ? levelConfig.events
        : this.getRegisteredEventIds();
    this._pool = poolIds
      .map((id) => this._registry.get(String(id).toUpperCase()))
      .filter(Boolean);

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
    this._callbacks = {
      onTelegraph: levelConfig.onTelegraph || null,
      onEventStart: levelConfig.onEventStart || null,
      onEventEnd: levelConfig.onEventEnd || null,
    };

    this.armed = true;
    this.state = CHAOS_STATE.IDLE;
    this._stateTimer = this._idleDelaySec;
    return true;
  }

  _pickNextEvent() {
    if (!this._prng || this._pool.length === 0) return null;
    const idx = Math.floor(this._prng() * this._pool.length) % this._pool.length;
    return this._pool[idx];
  }

  update(dt, ctx = null) {
    if (!this.armed) return;
    this._lastCtx = ctx;

    this._stateTimer -= dt;
    while (this._stateTimer <= 0 && this.armed) {
      const carry = -this._stateTimer;

      if (this.state === CHAOS_STATE.IDLE) {
        if (this._eventsTriggered >= this._maxEvents) {
          this._stateTimer = 999;
          return;
        }
        const nextEvent = this._pickNextEvent();
        if (!nextEvent) {
          this.disarm();
          return;
        }
        this._activeEvent = nextEvent;
        this._telegraphDuration = Math.max(MIN_TELEGRAPH_S, Number(nextEvent.telegraphSec) || MIN_TELEGRAPH_S);
        this._activeDuration = Math.max(0.25, Number(nextEvent.activeSec) || 2.0);
        this._cooldownDuration = Math.max(0.25, Number(nextEvent.cooldownSec) || 2.0);
        this.state = CHAOS_STATE.TELEGRAPH;
        // Preserve full >= 1.2s fair reaction window without subtracting prior-state carry overshoot
        this._stateTimer = this._telegraphDuration;
        this._callbacks.onTelegraph?.(nextEvent, this._telegraphDuration, ctx);
        continue;
      }

      if (this.state === CHAOS_STATE.TELEGRAPH) {
        this.state = CHAOS_STATE.ACTIVE;
        this._eventsTriggered += 1;
        this._sequenceHistory.push(this._activeEvent.id);
        this._stateTimer = this._activeDuration - carry;
        this._applyEventModifiers(this._activeEvent, true, ctx);
        this._callbacks.onEventStart?.(this._activeEvent, this.getModifiers(), ctx);
        continue;
      }

      if (this.state === CHAOS_STATE.ACTIVE) {
        this._applyEventModifiers(this._activeEvent, false, ctx);
        this._callbacks.onEventEnd?.(this._activeEvent, ctx);
        this.state = CHAOS_STATE.COOLDOWN;
        this._stateTimer = this._cooldownDuration - carry;
        continue;
      }

      if (this.state === CHAOS_STATE.COOLDOWN) {
        this._activeEvent = null;
        this.state = CHAOS_STATE.IDLE;
        // Deterministic gap between 0.8s and 1.8s via PRNG
        const jitter = this._prng ? this._prng() : 0;
        this._stateTimer = 0.8 + jitter * 1.0 - carry;
      }
    }
  }

  _applyEventModifiers(eventDef, enabled, ctx) {
    if (!eventDef || !ctx) return;
    if (eventDef.id === 'JIO_LAG_999MS' && ctx.input?.setInputDelay) {
      ctx.input.setInputDelay(enabled ? Number(eventDef.inputDelayMs || 260) : 0);
    }
  }

  getModifiers() {
    const active = this.armed && this.state === CHAOS_STATE.ACTIVE ? this._activeEvent : null;
    return {
      gravityScale: active?.gravityScale ?? 1,
      reverseControls: Boolean(active?.reverseControls),
      inputDelayMs: active?.inputDelayMs ?? 0,
      ceilingDropPx: active?.ceilingDropPx ?? 0,
      fakeWinBanner: Boolean(active?.fakeWinBanner),
      activeEventId: active?.id || null,
    };
  }

  getState() {
    return {
      armed: this.armed,
      state: this.state,
      seed: this.seed,
      activeEventId: this._activeEvent?.id || null,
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
   * Clean top-center Paper-Ink telegraph banner inside 960x540 safe top band.
   * Zero ctx.filter calls, zero allocations.
   */
  drawTelegraph(ctx) {
    if (!ctx || !this.armed || !this._activeEvent) return;
    if (this.state !== CHAOS_STATE.TELEGRAPH && this.state !== CHAOS_STATE.ACTIVE) return;

    const isTelegraph = this.state === CHAOS_STATE.TELEGRAPH;
    const total = isTelegraph ? this._telegraphDuration : this._activeDuration;
    const ratio = Math.max(0, Math.min(1, this._stateTimer / Math.max(0.01, total)));

    const pillW = 368;
    const pillH = 44;
    const x = Math.round((LOGICAL_WIDTH - pillW) * 0.5);
    const y = 12;

    ctx.save();
    // Hard Paper-Ink offset shadow
    ctx.fillStyle = '#1E1D1A';
    ctx.fillRect(x + 4, y + 4, pillW, pillH);

    // Card surface
    ctx.fillStyle = isTelegraph ? '#FFFDF8' : '#1E1D1A';
    ctx.fillRect(x, y, pillW, pillH);
    ctx.strokeStyle = '#1E1D1A';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, pillW, pillH);

    // Accent badge dot/strip
    ctx.fillStyle = this._activeEvent.accent || '#F04E36';
    ctx.fillRect(x + 4, y + 4, 8, pillH - 14);

    // Headline
    ctx.fillStyle = isTelegraph ? '#1E1D1A' : '#FFD60A';
    ctx.font = '800 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const title = isTelegraph
      ? `⚡ CHAOS INCOMING: ${this._activeEvent.label}`
      : `⚡ ACTIVE: ${this._activeEvent.label}`;
    ctx.fillText(title, x + 18, y + 15);

    // Seconds badge right
    ctx.textAlign = 'right';
    ctx.fillStyle = isTelegraph ? '#F04E36' : '#FFFDF8';
    ctx.font = '800 11px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.max(0, this._stateTimer).toFixed(1)}s`, x + pillW - 10, y + 15);

    // Shrinking countdown bar
    const barX = x + 18;
    const barY = y + 31;
    const barW = pillW - 28;
    const barH = 6;
    ctx.fillStyle = isTelegraph ? '#E2DCCE' : '#33312C';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = isTelegraph ? '#F04E36' : '#10B981';
    ctx.fillRect(barX, barY, Math.round(barW * ratio), barH);

    ctx.restore();
  }
}

export const chaosDirector = new ChaosDirector();
