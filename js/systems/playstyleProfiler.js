export * from './playstyleLegacy.js';

/** Chapter 3 deterministic player-habit archetypes in exact classification priority order. */
export const PROFILER_ARCHETYPES = Object.freeze([
  'AAM_AADMI',
  'BUTTON_MASHER',
  'JUMP_ADDICT',
  'OVERTHINKER',
  'SPEEDRUNNER',
  'COPYCAT',
]);

const ARCHETYPE_SET = new Set(PROFILER_ARCHETYPES);
const EMA_ALPHA = 0.35;
const FRAME_MS = 16.667;
const TRACE_STRIDE_FRAMES = 6;
const MAX_TRACE_SAMPLES = 300;
const MAX_EVENTS = 32;
const MAX_TAGS = 24;
const MAX_HISTORY = 5;
const MAX_TRACES_STORED = 5;
const MAX_MEM_BYTES = 512;
const MAX_SAVE_BYTES = 8192;

const EMA_KEYS = Object.freeze([
  'startReactionMs',
  'jumpsPerSec',
  'unnecessaryGroundJumps',
  'preferredJumpHoldMs',
  'landingOffsetU',
  'dirChangesPerSec',
  'uiClicks',
  'avgAttemptMs',
]);

const num = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
const clamp01 = (v) => Math.max(0, Math.min(1, num(v, 0)));
const round = (v, d = 2) => {
  const f = 10 ** d;
  return Math.round(num(v, 0) * f) / f;
};
const jsonBytes = (obj) => JSON.stringify(obj).length;

function createDefaultProfilerData() {
  const ema = Object.fromEntries(EMA_KEYS.map((k) => [k, k === 'landingOffsetU' ? 0.5 : 0]));
  return {
    v: 1,
    attempts: 0,
    ema,
    clueUses: 0,
    streakDeaths: 0,
    lastDeathReason: null,
    lastDeathX: 0,
    history: [],
    lastLevelId: null,
    lastTraceByLevel: {},
    mem: {},
  };
}

function setBoundedMemKey(target, key, val) {
  const hadPrev = Object.prototype.hasOwnProperty.call(target, key);
  const prev = target[key];
  target[key] = val;
  if (jsonBytes(target) <= MAX_MEM_BYTES) return;

  if (hadPrev) target[key] = prev;
  else delete target[key];

  if (typeof val === 'string') {
    let end = Math.max(0, MAX_MEM_BYTES - jsonBytes(target) - String(key).length - 8);
    while (end > 0) {
      target[key] = val.slice(0, end);
      if (jsonBytes(target) <= MAX_MEM_BYTES) return;
      end = Math.floor(end * 0.8);
    }
    if (hadPrev) target[key] = prev;
    else delete target[key];
  }
}

function enforceSaveCap(data) {
  if (jsonBytes(data) <= MAX_SAVE_BYTES) return data;

  for (const k of Object.keys(data.lastTraceByLevel).slice(0, -1)) {
    if (jsonBytes(data) <= MAX_SAVE_BYTES) break;
    delete data.lastTraceByLevel[k];
  }
  const lastKey = Object.keys(data.lastTraceByLevel)[0];
  if (jsonBytes(data) > MAX_SAVE_BYTES && lastKey) {
    const tr = data.lastTraceByLevel[lastKey];
    if (Array.isArray(tr?.x)) tr.x = tr.x.filter((_, idx) => idx % 2 === 0);
    if (Array.isArray(tr?.events)) tr.events = tr.events.slice(-8);
  }
  while (data.history.length > 3 && jsonBytes(data) > MAX_SAVE_BYTES) {
    data.history.shift();
  }
  for (const k of Object.keys(data.mem)) {
    if (jsonBytes(data) <= MAX_SAVE_BYTES) break;
    delete data.mem[k];
  }
  while (data.history.length > 0 && jsonBytes(data) > MAX_SAVE_BYTES) {
    data.history.shift();
  }
  if (jsonBytes(data) > MAX_SAVE_BYTES) {
    data.lastTraceByLevel = {};
  }
  return data;
}

/** Sanitize and hard-cap persisted `profiler` (`v: 1`, <= 8 KB) payload. */
export function sanitizeProfilerData(raw) {
  const base = createDefaultProfilerData();
  if (!raw || typeof raw !== 'object') return base;

  const e = raw.ema || {};
  base.attempts = Math.max(0, Math.floor(num(raw.attempts, 0)));
  for (const k of EMA_KEYS) {
    base.ema[k] = k === 'landingOffsetU' ? clamp01(num(e[k], 0.5)) : Math.max(0, round(e[k], 3));
  }
  base.clueUses = Math.max(0, Math.floor(num(raw.clueUses, 0)));
  base.streakDeaths = Math.max(0, Math.floor(num(raw.streakDeaths, 0)));
  base.lastDeathReason = raw.lastDeathReason ? String(raw.lastDeathReason).slice(0, 64) : null;
  base.lastDeathX = round(num(raw.lastDeathX, 0), 2);
  base.lastLevelId = raw.lastLevelId ? String(raw.lastLevelId) : null;

  if (Array.isArray(raw.history)) {
    base.history = raw.history.slice(-MAX_HISTORY).map((h) => ({
      l: String(h?.l || 'unknown'),
      a: Math.max(1, Math.floor(num(h?.a, 1))),
      o: String(h?.o || 'end'),
      t: Array.isArray(h?.t) ? h.t.slice(0, MAX_TAGS).map(String) : [],
      b: h?.b ? 1 : 0,
      m: h?.m === 0 ? 0 : 1,
    }));
  }

  if (raw.lastTraceByLevel && typeof raw.lastTraceByLevel === 'object') {
    for (const k of Object.keys(raw.lastTraceByLevel).slice(-MAX_TRACES_STORED)) {
      const tr = raw.lastTraceByLevel[k];
      if (!tr || typeof tr !== 'object') continue;
      base.lastTraceByLevel[k] = {
        levelId: String(tr.levelId || k),
        attempt: Math.max(1, Math.floor(num(tr.attempt, 1))),
        outcome: String(tr.outcome || 'end'),
        x: Array.isArray(tr.x) ? tr.x.slice(0, MAX_TRACE_SAMPLES).map((v) => round(clamp01(v), 3)) : [],
        events: Array.isArray(tr.events) ? tr.events.slice(0, MAX_EVENTS) : [],
        tags: Array.isArray(tr.tags) ? tr.tags.slice(0, MAX_TAGS).map(String) : [],
      };
    }
  }

  if (raw.mem && typeof raw.mem === 'object') {
    for (const k of Object.keys(raw.mem)) {
      const src = raw.mem[k];
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      const out = {};
      for (const mk of Object.keys(src)) {
        if (src[mk] !== undefined) setBoundedMemKey(out, mk, src[mk]);
      }
      base.mem[String(k)] = out;
    }
  }
  return enforceSaveCap(base);
}

/** Deterministic Jaccard similarity in [0, 1] for two route-tag sets. */
export function similarity(tagsA, tagsB) {
  const toSet = (arr) =>
    new Set(Array.isArray(arr) ? arr.map((s) => String(s || '').trim()).filter(Boolean) : []);
  const a = toSet(tagsA);
  const b = toSet(tagsB);
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const s of a) if (b.has(s)) inter += 1;
  return round(inter / (a.size + b.size - inter), 4);
}

/**
 * Create a deterministic, frame-based Chapter 3 player-habit profiler.
 * Pure deterministic fixed 1/60s frames, hard-capped <= 8 KB save.
 */
export function createProfiler(saveRef = null) {
  let ref = saveRef;
  let persistEnabled = true;
  let data = createDefaultProfilerData();
  let injected = null;
  let uiTimelineFrame = 0;
  let prevFrame = null;
  let recentClickFrames = [];
  let everMoved = false;

  const newLiveState = (levelId = 'unknown', attempt = 1) => ({
    active: false,
    closed: false,
    levelId: String(levelId || 'unknown'),
    attempt: Math.max(1, Math.floor(num(attempt, 1))),
    startFrame: null,
    lastFrame: 0,
    firstMoveFrame: null,
    pressFrame: null,
    holdSumMs: 0,
    holdCount: 0,
    jumps: 0,
    unnecessaryGroundJumps: 0,
    landingOffsetSum: 0,
    landingOffsetCount: 0,
    dirChanges: 0,
    lastDir: 0,
    uiClicks: 0,
    rapidUiBurst: false,
    lastXNorm: 0,
    died: false,
    exited: false,
    xSamples: [],
    events: [],
    tags: [],
    tagSet: new Set(),
  });
  let live = newLiveState();

  const createInitialEncounter = (levelId = null) => ({
    levelId: levelId ? String(levelId) : null,
    snapshot: null,
    similarFailures: 0,
    activeCluster: null,
    failureClusters: [],
    mercyOptIn: false,
    assisted: false,
  });
  let encounter = createInitialEncounter();

  const isStorageAdapter = () =>
    typeof ref?.loadSaveData === 'function' && typeof ref?.persistSaveData === 'function';
  const isCustomAdapter = () => typeof ref?.load === 'function' && typeof ref?.save === 'function';

  const readSave = () => {
    if (!ref || typeof ref !== 'object') return null;
    if (isStorageAdapter()) return ref.loadSaveData()?.profiler;
    if (isCustomAdapter()) return ref.load()?.profiler;
    return ref.profiler;
  };

  const saveNow = () => {
    data = enforceSaveCap(data);
    if (!persistEnabled || !ref || typeof ref !== 'object') return;
    if (isStorageAdapter()) {
      const save = ref.loadSaveData();
      save.profiler = data;
      ref.persistSaveData(save);
    } else if (isCustomAdapter()) {
      const save = ref.load() || {};
      save.profiler = data;
      ref.save(save);
    } else {
      ref.profiler = data;
    }
  };

  const syncFromStorage = () => {
    data = sanitizeProfilerData(readSave());
    return data;
  };

  const pushTag = (t) => {
    if (t && !live.tagSet.has(t) && live.tags.length < MAX_TAGS) {
      live.tagSet.add(t);
      live.tags.push(t);
    }
  };
  const pushEvent = (ev) => {
    if (live.events.length < MAX_EVENTS) live.events.push(ev);
  };
  const zoneOf = (xNorm) => Math.min(9, Math.max(0, Math.floor(clamp01(xNorm) * 10)));
  const buildTrace = (outcome) => ({
    levelId: live.levelId,
    attempt: live.attempt,
    outcome,
    x: live.xSamples.slice(0, MAX_TRACE_SAMPLES),
    events: live.events.slice(0, MAX_EVENTS),
    tags: live.tags.slice(0, MAX_TAGS),
  });
  const hasRecentUiBurst = () => {
    if (recentClickFrames.length < 3) return false;
    const latest = recentClickFrames[recentClickFrames.length - 1];
    const third = recentClickFrames[recentClickFrames.length - 3];
    return latest - third <= 60 && uiTimelineFrame - latest <= 60;
  };

  syncFromStorage();

  const freezeEncounterSnapshot = (levelId) => {
    const m = getMetrics();
    const tr = getTraits();
    const arch = getArchetype();
    encounter = {
      levelId: String(levelId || 'unknown'),
      snapshot: Object.freeze({
        levelId: String(levelId || 'unknown'),
        attempts: data.attempts,
        archetype: Object.freeze({ ...arch }),
        traits: Object.freeze({ ...tr }),
        metrics: Object.freeze({ ...m }),
      }),
      similarFailures: 0,
      activeCluster: null,
      failureClusters: [],
      mercyOptIn: false,
      assisted: false,
    };
    return encounter.snapshot;
  };

  const beginEncounter = (levelId = 'unknown') => freezeEncounterSnapshot(levelId);

  const beginAttempt = ({ levelId = 'unknown', attempt = 1 } = {}) => {
    if (prevFrame !== null) uiTimelineFrame += 1;
    const cleanId = String(levelId || 'unknown');
    if (encounter.levelId !== cleanId) {
      freezeEncounterSnapshot(cleanId);
    }
    live = newLiveState(cleanId, attempt);
    live.active = true;
    prevFrame = null;
  };

  const onFrame = (f, { keys = null, hero = null, vx = 0, vy = 0, xNorm } = {}) => {
    if (!live.active) beginAttempt({ levelId: live.levelId, attempt: live.attempt });
    const frame = Math.max(0, Math.floor(num(f, 0)));
    if (prevFrame !== null && frame > prevFrame) {
      uiTimelineFrame += frame - prevFrame;
    }
    prevFrame = frame;
    if (live.startFrame === null) live.startFrame = frame;
    live.lastFrame = frame;

    live.lastXNorm = clamp01(xNorm !== undefined ? xNorm : hero ? num(hero.x, 0) / 960 : live.lastXNorm);
    pushTag(`x:${zoneOf(live.lastXNorm)}`);

    let dir = (keys?.right ? 1 : 0) - (keys?.left ? 1 : 0);
    if (dir === 0 && !keys && Math.abs(num(vx, 0)) > 20) dir = vx > 0 ? 1 : -1;
    if (dir !== 0) {
      if (live.lastDir !== 0 && dir !== live.lastDir) live.dirChanges += 1;
      live.lastDir = dir;
    }

    const active =
      dir !== 0 ||
      Boolean(keys?.jump || keys?.jumpHeld || keys?.jumpJustPressed) ||
      Math.abs(num(vx, 0)) > 5 ||
      Math.abs(num(vy, 0)) > 5;
    if (active && live.firstMoveFrame === null) {
      live.firstMoveFrame = frame;
      everMoved = true;
    }

    if ((frame - live.startFrame) % TRACE_STRIDE_FRAMES === 0 && live.xSamples.length < MAX_TRACE_SAMPLES) {
      live.xSamples.push(round(live.lastXNorm, 3));
    }
  };

  const onJumpPress = (f, { grounded = false, useful = true } = {}) => {
    if (!live.active) beginAttempt({ levelId: live.levelId, attempt: live.attempt });
    const frame = Math.max(0, Math.floor(num(f, live.lastFrame)));
    if (live.startFrame === null) live.startFrame = frame;
    if (live.firstMoveFrame === null) {
      live.firstMoveFrame = frame;
      everMoved = true;
    }
    if (frame > live.lastFrame) live.lastFrame = frame;

    live.jumps += 1;
    live.pressFrame = frame;
    if (grounded && useful === false) {
      live.unnecessaryGroundJumps += 1;
      pushTag(`uj:${zoneOf(live.lastXNorm)}`);
    } else {
      pushTag(`j:${zoneOf(live.lastXNorm)}`);
    }
    pushEvent({ t: 'j', f: frame, g: grounded ? 1 : 0, u: useful ? 1 : 0 });
  };

  const onJumpRelease = (f) => {
    if (!live.active || live.pressFrame === null) return;
    const frame = Math.max(live.pressFrame, Math.floor(num(f, live.pressFrame)));
    live.holdSumMs += (frame - live.pressFrame) * FRAME_MS;
    live.holdCount += 1;
    live.pressFrame = null;
  };

  const onLanding = (f, { x = 0, platformId = null, offsetU = 0.5 } = {}) => {
    if (!live.active) return;
    const frame = Math.max(0, Math.floor(num(f, live.lastFrame)));
    const u = clamp01(num(offsetU, 0.5));
    live.landingOffsetSum += u;
    live.landingOffsetCount += 1;
    const zone = zoneOf(num(x, live.lastXNorm * 960) / 960);
    pushTag(`p:${platformId != null ? String(platformId) : 'z' + zone}`);
    pushEvent({ t: 'l', f: frame, p: platformId ?? null, u: round(u, 3) });
  };

  const onUiClick = (kind = 'menu', meta = null) => {
    const k = String(kind || 'menu');
    const clickFrame = meta?.f !== undefined ? Math.max(0, Math.floor(num(meta.f, 0))) : uiTimelineFrame;
    live.uiClicks += 1;
    if (k === 'clue') data.clueUses += 1;
    pushEvent({ t: 'ui', f: live.lastFrame, k });
    recentClickFrames.push(clickFrame);
    if (recentClickFrames.length > 8) recentClickFrames.shift();
    if (
      recentClickFrames.length >= 3 &&
      recentClickFrames[recentClickFrames.length - 1] - recentClickFrames[recentClickFrames.length - 3] <= 60
    ) {
      live.rapidUiBurst = true;
    }
  };

  const onDeath = (reason = 'death', { x = 0, y = 0, f } = {}) => {
    const cleanReason = String(reason || 'death').slice(0, 64);
    const rx = round(num(x, 0), 2);
    if (!live.died) data.streakDeaths += 1;
    data.lastDeathReason = cleanReason;
    data.lastDeathX = rx;
    live.died = true;

    // Track deterministic same-cause failure clusters within +/- 48px for voluntary Mercy Arc
    let cluster = encounter.failureClusters.find(
      (c) => c.reason === cleanReason && Math.abs(c.x - rx) <= 48
    );
    if (!cluster) {
      cluster = { reason: cleanReason, x: rx, y: Math.round(num(y, 0)), count: 0 };
      encounter.failureClusters.push(cluster);
      if (encounter.failureClusters.length > 16) encounter.failureClusters.shift();
    }
    cluster.count += 1;
    cluster.x = round((cluster.x * (cluster.count - 1) + rx) / cluster.count, 1);
    encounter.activeCluster = { ...cluster };
    let maxSimilar = encounter.similarFailures;
    for (const c of encounter.failureClusters) {
      if (c.count > maxSimilar) maxSimilar = c.count;
    }
    encounter.similarFailures = maxSimilar;

    pushTag(`d:${cleanReason}`);
    pushEvent({
      t: 'd',
      f: Math.max(0, Math.floor(num(f, live.lastFrame))),
      r: cleanReason,
      x: Math.round(data.lastDeathX),
      y: Math.round(num(y, 0)),
    });
  };

  const onExit = (f) => {
    data.streakDeaths = 0;
    live.exited = true;
    pushTag('exit');
    pushEvent({ t: 'e', f: Math.max(0, Math.floor(num(f, live.lastFrame))) });
  };

  const getLive = () => {
    const frames = live.startFrame !== null ? Math.max(1, live.lastFrame - live.startFrame + 1) : 0;
    const sec = frames / 60;
    const rxMs =
      live.startFrame === null
        ? 0
        : ((live.firstMoveFrame !== null ? live.firstMoveFrame : live.lastFrame + 1) - live.startFrame) * FRAME_MS;
    return {
      levelId: live.levelId,
      attempt: live.attempt,
      frames,
      elapsedMs: round(frames * FRAME_MS, 2),
      startReactionMs: round(rxMs, 2),
      jumps: live.jumps,
      jumpsPerSec: sec > 0 ? round(live.jumps / sec, 3) : 0,
      unnecessaryGroundJumps: live.unnecessaryGroundJumps,
      preferredJumpHoldMs:
        live.holdCount > 0 ? round(live.holdSumMs / live.holdCount, 2) : data.ema.preferredJumpHoldMs,
      landingOffsetU:
        live.landingOffsetCount > 0 ? round(live.landingOffsetSum / live.landingOffsetCount, 3) : data.ema.landingOffsetU,
      dirChanges: live.dirChanges,
      dirChangesPerSec: sec > 0 ? round(live.dirChanges / sec, 3) : 0,
      uiClicks: live.uiClicks,
      rapidUiBurst: live.rapidUiBurst || hasRecentUiBurst(),
      clueUses: data.clueUses,
      firstMoveFrame: live.firstMoveFrame,
      avgAttemptMs: round(frames * FRAME_MS, 2),
      tags: [...live.tags],
    };
  };

  const getMetrics = () => {
    const src = data.attempts === 0 && live.active ? getLive() : data.ema;
    const metrics = Object.fromEntries(
      EMA_KEYS.map((k) => [k, k === 'landingOffsetU' ? clamp01(num(src[k], 0.5)) : num(src[k], 0)])
    );
    Object.assign(metrics, {
      clueUses: num(data.clueUses, 0),
      streakDeaths: num(data.streakDeaths, 0),
      lastDeathReason: data.lastDeathReason,
      lastDeathX: num(data.lastDeathX, 0),
    });
    return injected?.metrics ? { ...metrics, ...injected.metrics } : metrics;
  };

  const getTraits = () => {
    const m = getMetrics();
    const traits = {
      pace: round(1 - clamp01(m.startReactionMs / 1500), 3),
      hold: round(clamp01(m.preferredJumpHoldMs / 400), 3),
      jumps: round(clamp01(m.jumpsPerSec / 2.5), 3),
      turns: round(clamp01(m.dirChangesPerSec / 2.0), 3),
      ui: round(clamp01(m.uiClicks / 6), 3),
    };
    return injected?.traits ? { ...traits, ...injected.traits } : traits;
  };

  const getArchetype = () => {
    if (injected?.archetype) {
      const id = typeof injected.archetype === 'string' ? injected.archetype : injected.archetype.id;
      const conf = typeof injected.archetype === 'object' ? injected.archetype.confidence : 0.95;
      return { id: ARCHETYPE_SET.has(id) ? id : 'AAM_AADMI', confidence: round(clamp01(conf ?? 0.95), 2) };
    }

    const snap = getLive();
    const useLive = live.active && data.attempts === 0;
    const src = useLive ? snap : getMetrics();
    const burst = snap.rapidUiBurst || data.history.slice(-1)[0]?.b === 1;
    const result = (id, conf) => ({ id, confidence: round(clamp01(conf), 2) });

    // 1. BUTTON_MASHER
    if (snap.uiClicks >= 4 || snap.rapidUiBurst || (!useLive && (src.uiClicks >= 4 || burst))) {
      const clicks = Math.max(snap.uiClicks, src.uiClicks);
      return result('BUTTON_MASHER', 0.65 + Math.min(0.33, Math.max(0, clicks - 3) * 0.08 + (burst ? 0.15 : 0)));
    }
    // 2. JUMP_ADDICT
    const liveJump = snap.unnecessaryGroundJumps >= 3 || (snap.jumpsPerSec >= 1.8 && (snap.frames >= 15 || snap.jumps >= 2));
    if (liveJump || (!useLive && (src.unnecessaryGroundJumps >= 3 || src.jumpsPerSec >= 1.8))) {
      const ugj = Math.max(snap.unnecessaryGroundJumps, src.unnecessaryGroundJumps);
      const jps = Math.max(snap.jumpsPerSec, src.jumpsPerSec);
      return result('JUMP_ADDICT', 0.65 + Math.min(0.33, Math.max((ugj - 2) * 0.08, (jps - 1.5) * 0.12)));
    }
    if ((useLive && snap.frames === 0) || (!live.active && data.attempts === 0)) {
      return result('AAM_AADMI', 0.5);
    }
    // 3. OVERTHINKER
    if (src.dirChangesPerSec >= 1.2 && src.startReactionMs >= 900) {
      return result('OVERTHINKER', 0.6 + Math.min(0.35, (src.dirChangesPerSec - 1) * 0.15 + (src.startReactionMs - 900) / 3000));
    }
    // 4. SPEEDRUNNER
    const movedReady = useLive
      ? snap.firstMoveFrame !== null && snap.frames >= 12
      : everMoved || (data.attempts > 0 && src.avgAttemptMs > 0 && data.history.some((h) => h.m !== 0));
    if (movedReady && src.startReactionMs < 300 && src.dirChangesPerSec < 0.6) {
      return result('SPEEDRUNNER', 0.65 + Math.min(0.33, (300 - src.startReactionMs) / 900 + (0.6 - src.dirChangesPerSec) * 0.2));
    }
    // 5. COPYCAT
    if (data.history.length >= 3) {
      const [a, b, c] = data.history.slice(-3);
      const minSim = Math.min(similarity(a.t, b.t), similarity(b.t, c.t), similarity(a.t, c.t));
      if (minSim >= 0.8) return result('COPYCAT', 0.6 + (minSim - 0.8) * 1.9);
    }
    return result('AAM_AADMI', 0.55);
  };

  const endAttempt = (outcome = 'end') => {
    if (live.closed) return getArchetype();
    live.closed = true;
    live.active = false;
    const out = String(outcome || 'end');
    const st = getLive();

    if (out === 'win' || live.exited) data.streakDeaths = 0;
    else if (!live.died && (out === 'death' || out === 'fail')) data.streakDeaths += 1;

    const first = data.attempts === 0;
    for (const k of EMA_KEYS) {
      const next = first ? st[k] : data.ema[k] * (1 - EMA_ALPHA) + st[k] * EMA_ALPHA;
      data.ema[k] = k === 'landingOffsetU' ? round(clamp01(next), 3) : round(next, 3);
    }
    data.attempts += 1;
    data.lastLevelId = live.levelId;
    data.history = [
      ...data.history,
      {
        l: live.levelId,
        a: live.attempt,
        o: out,
        t: live.tags.slice(0, MAX_TAGS),
        b: st.rapidUiBurst ? 1 : 0,
        m: live.firstMoveFrame !== null ? 1 : 0,
      },
    ].slice(-MAX_HISTORY);

    data.lastTraceByLevel[live.levelId] = buildTrace(out);
    for (const k of Object.keys(data.lastTraceByLevel).slice(0, -MAX_TRACES_STORED)) {
      delete data.lastTraceByLevel[k];
    }
    saveNow();
    return getArchetype();
  };

  const lvAlive = () => Boolean(live && (live.xSamples.length || live.events.length));
  const getLastAttemptTrace = (levelId) => {
    if (
      injected?.lastTrace &&
      (!levelId || !injected.lastTrace.levelId || injected.lastTrace.levelId === String(levelId))
    ) {
      return injected.lastTrace;
    }
    const id = levelId ? String(levelId) : data.lastLevelId;
    if (id && data.lastTraceByLevel[id]) return data.lastTraceByLevel[id];
    if (lvAlive() && (!levelId || live.levelId === String(levelId))) {
      return buildTrace(live.closed ? 'end' : 'live');
    }
    return null;
  };

  const mem = (levelId, patch = null) => {
    const id = String(levelId || live.levelId || 'global');
    if (!data.mem[id] || typeof data.mem[id] !== 'object') data.mem[id] = {};
    if (patch && typeof patch === 'object') {
      for (const p of Object.keys(patch)) {
        if (patch[p] !== undefined) setBoundedMemKey(data.mem[id], p, patch[p]);
      }
      saveNow();
    }
    return new Proxy(data.mem[id], {
      set(target, prop, val) {
        setBoundedMemKey(target, prop, val);
        saveNow();
        return true;
      },
      deleteProperty(target, prop) {
        delete target[prop];
        saveNow();
        return true;
      },
    });
  };

  const __inject = (spec = null) => {
    if (!spec) {
      injected = null;
      return;
    }
    injected = { ...(injected || {}) };
    for (const k of ['archetype', 'traits', 'metrics', 'lastTrace']) {
      if (k in spec) {
        injected[k] = k === 'traits' || k === 'metrics' ? { ...(injected[k] || {}), ...spec[k] } : spec[k];
      }
    }
  };

  const reset = () => {
    data = createDefaultProfilerData();
    injected = null;
    uiTimelineFrame = 0;
    prevFrame = null;
    recentClickFrames = [];
    everMoved = false;
    live = newLiveState();
    encounter = createInitialEncounter();
    saveNow();
  };

  const getProfileSnapshot = () => encounter.snapshot;
  const getSimilarFailures = () => encounter.similarFailures;
  const getMercyState = () => ({
    similarFailures: encounter.similarFailures,
    activeCluster: encounter.activeCluster,
    showCuePulse: encounter.similarFailures >= 3,
    showTakeoffCue: encounter.similarFailures >= 5,
    offerToggle: encounter.similarFailures >= 7 && !encounter.mercyOptIn,
    mercyOptIn: encounter.mercyOptIn,
    assisted: encounter.assisted,
  });
  const acceptMercy = () => {
    encounter.mercyOptIn = true;
    encounter.assisted = true;
    return getMercyState();
  };
  const isAssisted = () => Boolean(encounter.assisted);

  return {
    beginEncounter,
    beginAttempt,
    onFrame,
    onJumpPress,
    onJumpRelease,
    onLanding,
    onUiClick,
    onDeath,
    onExit,
    endAttempt,
    getMetrics,
    getLive,
    getTraits,
    getArchetype,
    getProfileSnapshot,
    getSimilarFailures,
    getMercyState,
    acceptMercy,
    isAssisted,
    getLastAttemptTrace,
    mem,
    similarity,
    __inject,
    reset,
    syncFromStorage,
    bindSave(nextRef) {
      ref = nextRef;
      return syncFromStorage();
    },
    setPersistEnabled(enabled) {
      persistEnabled = Boolean(enabled);
    },
  };
}

export const profiler = createProfiler(null);
