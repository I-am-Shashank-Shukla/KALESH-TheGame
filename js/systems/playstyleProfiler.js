const TILE_PX = 32;
const SAMPLE_EVERY_TICKS = 4; // Exact 15Hz at 60Hz FIXED_DT
const MAX_RECENT_TRACES = 2;
const MAX_POINTS_PER_TRACE = 90; // 15Hz * 60s strided cleanly -> compact localStorage payload
const EDGE_PROXIMITY_PX = 28;
const DOUBLE_CLICK_WINDOW_S = 0.6;

export const PLAYSTYLE_ARCHETYPES = Object.freeze([
  'SPEEDRUNNER',
  'JUMP_ADDICT',
  'OVERTHINKER',
  'EDGE_CAMPER',
  'PANIC_CLICKER',
  'BALANCED',
]);

const ALLOWED_ARCHETYPE_SET = new Set(PLAYSTYLE_ARCHETYPES);

const ARCHETYPE_BADGES = Object.freeze({
  SPEEDRUNNER: { title: 'HOLD-RIGHT SPEEDRUNNER', tagline: 'Brake pad delete kar diya kya?' },
  JUMP_ADDICT: { title: 'FROG-MODE JUMP ADDICT', tagline: 'Zameen pe pair tikte nahi?' },
  OVERTHINKER: { title: 'CERTIFIED OVERTHINKER', tagline: 'Exam paper nahi hai bhai, chal!' },
  EDGE_CAMPER: { title: 'PIT-EDGE PHILOSOPHER', tagline: 'Kinare pe baith ke kya soch raha hai?' },
  PANIC_CLICKER: { title: 'PANIC-CLICK WARRIOR', tagline: 'Mouse todne se door nahi khulega.' },
  BALANCED: { title: 'UNPREDICTABLE CHAOS', tagline: 'AI bhi confuse ho gaya tujhe dekh ke.' },
});

export function sanitizeArchetype(value) {
  const clean = String(value || '').trim().toUpperCase();
  return ALLOWED_ARCHETYPE_SET.has(clean) ? clean : null;
}

export function createDefaultPlaystyleData() {
  return {
    version: 1,
    archetype: 'BALANCED',
    holdRightRatio: 0,
    jumpSpamRate: 0,
    hesitationSec: 0,
    edgePauseCount: 0,
    doubleClickRate: 0,
    avgDeathX: 0,
    totalAttemptsCh2: 0,
    lastTraces: [],
    _activeSamples: 0,
    _holdRightSamples: 0,
    _totalJumps: 0,
    _hesitationSumSec: 0,
    _hesitationAttempts: 0,
    _clickCount: 0,
    _doubleClicks: 0,
    _deathCount: 0,
    _deathXSum: 0,
  };
}

export function sanitizePlaystyleData(raw) {
  const base = createDefaultPlaystyleData();
  if (!raw || typeof raw !== 'object') return base;

  const num = (v, min = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, n) : min;
  };
  const int = (v, min = 0) => Math.floor(num(v, min));

  const traces = Array.isArray(raw.lastTraces)
    ? raw.lastTraces.slice(-MAX_RECENT_TRACES).map((tr) => ({
        slug: String(tr?.slug || 'unknown'),
        archetype: sanitizeArchetype(tr?.archetype) || 'BALANCED',
        durationSec: Number(num(tr?.durationSec, 0).toFixed(2)),
        samples: Array.isArray(tr?.samples) ? tr.samples.slice(0, MAX_POINTS_PER_TRACE) : [],
      }))
    : [];

  return {
    version: 1,
    archetype: sanitizeArchetype(raw.archetype) || 'BALANCED',
    holdRightRatio: Number(Math.min(1, num(raw.holdRightRatio, 0)).toFixed(4)),
    jumpSpamRate: Number(num(raw.jumpSpamRate, 0).toFixed(3)),
    hesitationSec: Number(num(raw.hesitationSec, 0).toFixed(3)),
    edgePauseCount: int(raw.edgePauseCount, 0),
    doubleClickRate: Number(Math.min(1, num(raw.doubleClickRate, 0)).toFixed(4)),
    avgDeathX: Number(num(raw.avgDeathX, 0).toFixed(2)),
    totalAttemptsCh2: int(raw.totalAttemptsCh2, 0),
    lastTraces: traces,
    _activeSamples: int(raw._activeSamples, 0),
    _holdRightSamples: int(raw._holdRightSamples, 0),
    _totalJumps: int(raw._totalJumps, 0),
    _hesitationSumSec: Number(num(raw._hesitationSumSec, 0).toFixed(3)),
    _hesitationAttempts: int(raw._hesitationAttempts, 0),
    _clickCount: int(raw._clickCount, 0),
    _doubleClicks: int(raw._doubleClicks, 0),
    _deathCount: int(raw._deathCount, 0),
    _deathXSum: Number(num(raw._deathXSum, 0).toFixed(2)),
  };
}

function readArchetypeQueryOverride() {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const params = new URLSearchParams(window.location.search);
    return sanitizeArchetype(params.get('archetype'));
  } catch {
    return null;
  }
}

function isNearSolidEdge(player, platforms) {
  if (!player?.grounded || !Array.isArray(platforms) || platforms.length === 0) return false;
  const feetY = player.y + player.h;
  const heroCenterX = player.x + player.w * 0.5;

  let standing = null;
  for (const p of platforms) {
    if (!p || p.broken || p.passThrough) continue;
    const onTopY = Math.abs(feetY - p.y) <= 6;
    const overlapX = player.x + player.w > p.x && player.x < p.x + p.w;
    if (onTopY && overlapX) {
      standing = p;
      break;
    }
  }
  if (!standing) return false;

  const distLeftEdge = heroCenterX - standing.x;
  const distRightEdge = standing.x + standing.w - heroCenterX;
  const nearRightDrop =
    distRightEdge <= EDGE_PROXIMITY_PX &&
    !hasAdjacentSupport(platforms, standing.x + standing.w + 8, standing.y);
  const nearLeftDrop =
    distLeftEdge <= EDGE_PROXIMITY_PX &&
    !hasAdjacentSupport(platforms, standing.x - 8, standing.y);

  return nearRightDrop || nearLeftDrop;
}

function hasAdjacentSupport(platforms, probeX, probeY) {
  for (const p of platforms) {
    if (!p || p.broken || p.passThrough) continue;
    if (Math.abs(p.y - probeY) <= 8 && probeX >= p.x && probeX <= p.x + p.w) {
      return true;
    }
  }
  return false;
}

export class PlaystyleProfiler {
  constructor() {
    this._storage = null;
    this.data = createDefaultPlaystyleData();
    this._runtimeOverride = null;
    this._resetPerAttemptRuntime();
  }

  _resetPerAttemptRuntime() {
    this._tickCount = 0;
    this._attemptSimSec = 0;
    this._attemptSlug = '';
    this._pendingJumpCount = 0;
    this._hesitationTimerSec = 0;
    this._hasMovedThisAttempt = false;
    this._hesitationCommitted = false;
    this._wasMovingLastSample = false;
    this._edgeStopCooldownSamples = 0;
    this._lastClickSimTime = -Infinity;
    this._currentTrace = [];
    this._traceStride = 1;
  }

  init(storage) {
    this._storage = storage || null;
    this.syncFromStorage();
    return this.data;
  }

  syncFromStorage() {
    if (this._storage && typeof this._storage.loadSaveData === 'function') {
      const save = this._storage.loadSaveData();
      this.data = sanitizePlaystyleData(save?.playstyle_v1);
    } else {
      this.data = createDefaultPlaystyleData();
    }
    this.data.archetype = this.getArchetype();
    return this.data;
  }

  persist() {
    this.data.archetype = this._classifyComputedArchetype();
    if (!this._storage || typeof this._storage.loadSaveData !== 'function') return this.data;
    const save = this._storage.loadSaveData();
    save.playstyle_v1 = sanitizePlaystyleData(this.data);
    this._storage.persistSaveData(save);
    return this.data;
  }

  setRuntimeOverride(archetypeId) {
    this._runtimeOverride = archetypeId === null ? null : sanitizeArchetype(archetypeId);
  }

  resetAttempt({ slug = '', isChapter2 = false, finalizePrevious = false, clearAllStats = false } = {}) {
    if (clearAllStats) {
      this.data = createDefaultPlaystyleData();
    } else if (finalizePrevious) {
      this._finalizeAttemptTrace();
    }

    this._resetPerAttemptRuntime();
    this._attemptSlug = String(slug || '');
    if (isChapter2) {
      this.data.totalAttemptsCh2 += 1;
    }
  }

  _finalizeAttemptTrace() {
    if (this._currentTrace.length > 0) {
      const entry = {
        slug: this._attemptSlug || 'unknown',
        archetype: this.getArchetype(),
        durationSec: Number(this._attemptSimSec.toFixed(2)),
        samples: this._currentTrace.slice(0, MAX_POINTS_PER_TRACE),
      };
      this.data.lastTraces.push(entry);
      if (this.data.lastTraces.length > MAX_RECENT_TRACES) {
        this.data.lastTraces.splice(0, this.data.lastTraces.length - MAX_RECENT_TRACES);
      }
    }
    this._commitHesitationIfPending();
    this.data.archetype = this._classifyComputedArchetype();
    if (this._currentTrace.length > 0 && this._storage) {
      this.persist();
    }
  }

  _commitHesitationIfPending() {
    if (this._hesitationCommitted) return;
    if (this._attemptSimSec <= 0) return;
    this._hesitationCommitted = true;
    this.data._hesitationAttempts += 1;
    this.data._hesitationSumSec = Number((this.data._hesitationSumSec + this._hesitationTimerSec).toFixed(3));
    this.data.hesitationSec = Number(
      (this.data._hesitationSumSec / Math.max(1, this.data._hesitationAttempts)).toFixed(3)
    );
  }

  tick(player, input, dt = 1 / 60, world = null) {
    if (!player) return;

    this._tickCount += 1;
    this._attemptSimSec += dt;

    if (input?.jumpJustPressed) {
      this._pendingJumpCount += 1;
    }

    const activeInputNow =
      Boolean(input?.left) ||
      Boolean(input?.right) ||
      Boolean(input?.jumpHeld) ||
      Boolean(input?.jumpJustPressed) ||
      Math.abs(player.vx || 0) > 5;

    if (!this._hasMovedThisAttempt) {
      if (activeInputNow) {
        this._hasMovedThisAttempt = true;
        this._commitHesitationIfPending();
      } else {
        this._hesitationTimerSec += dt;
        // Live hesitation preview before first move completes
        const prevSum = this.data._hesitationSumSec;
        const prevCount = this.data._hesitationAttempts;
        this.data.hesitationSec = Number(
          ((prevSum + this._hesitationTimerSec) / (prevCount + 1)).toFixed(3)
        );
      }
    }

    // Strict deterministic 15Hz sampling (every 4th fixed simulation tick)
    if (this._tickCount % SAMPLE_EVERY_TICKS !== 0) {
      return;
    }

    this.data._activeSamples += 1;
    if (input?.right && !input?.left) {
      this.data._holdRightSamples += 1;
    }
    this.data.holdRightRatio = Number(
      (this.data._holdRightSamples / Math.max(1, this.data._activeSamples)).toFixed(4)
    );

    if (this._pendingJumpCount > 0) {
      this.data._totalJumps += this._pendingJumpCount;
      this._pendingJumpCount = 0;
    }
    const activeSeconds = Math.max(0.25, this.data._activeSamples / 15);
    this.data.jumpSpamRate = Number((this.data._totalJumps / activeSeconds).toFixed(3));

    if (this._edgeStopCooldownSamples > 0) {
      this._edgeStopCooldownSamples -= 1;
    }

    const movingHoriz = Math.abs(player.vx || 0) >= 65 || Boolean(input?.left || input?.right);
    const stoppedHoriz = Math.abs(player.vx || 0) < 25 && !input?.left && !input?.right;
    if (
      stoppedHoriz &&
      this._wasMovingLastSample &&
      this._edgeStopCooldownSamples === 0 &&
      isNearSolidEdge(player, world?.platforms)
    ) {
      this.data.edgePauseCount += 1;
      this._edgeStopCooldownSamples = 6; // >= 0.4s hysteresis per edge pause
    }
    this._wasMovingLastSample = movingHoriz;

    // Compact strided trace buffer (never grows unbounded)
    const sampleIndex = this._tickCount / SAMPLE_EVERY_TICKS;
    if (sampleIndex % this._traceStride === 0) {
      if (this._currentTrace.length >= MAX_POINTS_PER_TRACE) {
        // Halve stored points in-place and double stride cleanly
        const compacted = [];
        for (let i = 0; i < this._currentTrace.length; i += 2) {
          compacted.push(this._currentTrace[i]);
        }
        this._currentTrace = compacted;
        this._traceStride *= 2;
      }
      const actMask =
        (input?.left ? 1 : 0) |
        (input?.right ? 2 : 0) |
        (input?.jumpHeld ? 4 : 0);
      this._currentTrace.push({
        t: Number(this._attemptSimSec.toFixed(2)),
        xT: Number((player.x / TILE_PX).toFixed(2)),
        yT: Number((player.y / TILE_PX).toFixed(2)),
        g: player.grounded ? 1 : 0,
        a: actMask,
      });
    }

    this.data.archetype = this._classifyComputedArchetype();
  }

  recordClick(simTime = this._attemptSimSec) {
    const t = Math.max(0, Number(simTime) || 0);
    this.data._clickCount += 1;
    if (
      this._lastClickSimTime >= 0 &&
      t >= this._lastClickSimTime &&
      t - this._lastClickSimTime <= DOUBLE_CLICK_WINDOW_S
    ) {
      this.data._doubleClicks += 1;
    }
    this._lastClickSimTime = t;
    const intervals = Math.max(1, this.data._clickCount - 1);
    this.data.doubleClickRate = Number(
      Math.min(1, this.data._doubleClicks / intervals).toFixed(4)
    );
    this.data.archetype = this._classifyComputedArchetype();
    return this.data.doubleClickRate;
  }

  recordDeath(xTile = 0, _reason = 'death') {
    const cleanX = Math.max(0, Number(xTile) || 0);
    this.data._deathCount += 1;
    this.data._deathXSum = Number((this.data._deathXSum + cleanX).toFixed(2));
    this.data.avgDeathX = Number((this.data._deathXSum / this.data._deathCount).toFixed(2));
    this._finalizeAttemptTrace();
    this.persist();
  }

  recordWin() {
    this._finalizeAttemptTrace();
    this.persist();
  }

  _classifyComputedArchetype() {
    const d = this.data;
    const hasMotionSample = d._activeSamples >= 6;
    const hasClickSample = d._clickCount >= 4 && d._doubleClicks >= 2;
    if (!hasMotionSample && !hasClickSample && d.edgePauseCount < 2 && d.hesitationSec < 1.8) {
      return 'BALANCED';
    }

    if (d._clickCount >= 4 && d.doubleClickRate >= 0.35) {
      return 'PANIC_CLICKER';
    }
    if (hasMotionSample && d._totalJumps >= 3 && d.jumpSpamRate >= 1.65) {
      return 'JUMP_ADDICT';
    }
    if (d.edgePauseCount >= 2) {
      return 'EDGE_CAMPER';
    }
    if (d.hesitationSec >= 1.8) {
      return 'OVERTHINKER';
    }
    if (hasMotionSample && d.holdRightRatio >= 0.68 && d.hesitationSec < 1.2) {
      return 'SPEEDRUNNER';
    }
    return 'BALANCED';
  }

  getArchetype() {
    if (this._runtimeOverride) return this._runtimeOverride;
    const queryOverride = readArchetypeQueryOverride();
    if (queryOverride) return queryOverride;
    return this._classifyComputedArchetype();
  }

  getSummaryCardData() {
    const archetype = this.getArchetype();
    const meta = ARCHETYPE_BADGES[archetype] || ARCHETYPE_BADGES.BALANCED;
    return {
      archetype,
      badgeTitle: meta.title,
      tagline: meta.tagline,
      holdRightPct: Math.round(this.data.holdRightRatio * 100),
      jumpSpamRate: this.data.jumpSpamRate,
      hesitationSec: this.data.hesitationSec,
      edgePauseCount: this.data.edgePauseCount,
      doubleClickPct: Math.round(this.data.doubleClickRate * 100),
      avgDeathX: this.data.avgDeathX,
      totalAttemptsCh2: this.data.totalAttemptsCh2,
    };
  }
}

export const playstyleProfiler = new PlaystyleProfiler();
