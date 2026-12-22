import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROFILER_ARCHETYPES,
  createProfiler,
  similarity,
} from '../js/systems/playstyleProfiler.js';
import {
  CHAPTER3_SYNTH_KEYS,
  MEME_SOUND_PATHS,
  getResolvedSoundPaths,
} from '../js/audio.js';
import {
  ROAST_EMOTIONS,
  RoastDirector,
  getEmotionPhaseForSlot,
} from '../js/systems/roastDirector.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
} from '../js/levels/chapter3Helpers.js';

function assertNoNaN(obj, label = 'value') {
  if (typeof obj === 'number') {
    assert.ok(Number.isFinite(obj), `${label} is not finite: ${obj}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => assertNoNaN(v, `${label}[${i}]`));
    return;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      assertNoNaN(v, `${label}.${k}`);
    }
  }
}

// 1. Source hygiene: zero Math.random() / Date.now()
const profilerSrc = fs.readFileSync(path.resolve('js/systems/playstyleProfiler.js'), 'utf8');
assert.equal(/Math\.random\s*\(/.test(profilerSrc), false, 'playstyleProfiler.js must not call Math.random()');
assert.equal(/Date\.now\s*\(/.test(profilerSrc), false, 'playstyleProfiler.js must not call Date.now()');

// 2. Default AAM_AADMI + zero NaN on fresh profiler
const save0 = {};
const p0 = createProfiler(save0);
assert.equal(p0.getArchetype().id, 'AAM_AADMI');
assertNoNaN(p0.getMetrics(), 'fresh.metrics');
assertNoNaN(p0.getLive(), 'fresh.live');
assertNoNaN(p0.getTraits(), 'fresh.traits');
assertNoNaN(p0.getArchetype(), 'fresh.archetype');
assert.deepEqual(Object.keys(p0.getTraits()).sort(), ['hold', 'jumps', 'pace', 'turns', 'ui']);

// 3. Archetype Rule #1: BUTTON_MASHER (4 clicks OR 3 clicks within 60 frames)
{
  const p = createProfiler({});
  p.beginAttempt({ levelId: 'lvl27', attempt: 1 });
  p.onFrame(0, { keys: {} });
  p.onUiClick('clue');
  p.onUiClick('sound');
  p.onUiClick('pause');
  assert.equal(p.getArchetype().id, 'BUTTON_MASHER', '3 clicks within 60 frames -> BUTTON_MASHER');

  const pFour = createProfiler({});
  pFour.beginAttempt({ levelId: 'lvl27', attempt: 1 });
  for (let i = 0; i < 4; i++) {
    pFour.onFrame(i * 100, { keys: { right: true }, xNorm: i * 0.1 });
    pFour.onUiClick('sound');
  }
  assert.equal(pFour.getArchetype().id, 'BUTTON_MASHER', '4 clicks in attempt -> BUTTON_MASHER');
}

// 4. Archetype Rule #2: JUMP_ADDICT (unnecessaryGroundJumps >= 3 OR jumpsPerSec >= 1.8)
{
  const pUnnec = createProfiler({});
  pUnnec.beginAttempt({ levelId: 'lvl27', attempt: 1 });
  pUnnec.onFrame(0, { keys: { right: true }, grounded: true, xNorm: 0.1 });
  pUnnec.onJumpPress(10, { grounded: true, useful: false });
  pUnnec.onJumpRelease(16);
  pUnnec.onJumpPress(30, { grounded: true, useful: false });
  pUnnec.onJumpRelease(36);
  pUnnec.onJumpPress(50, { grounded: true, useful: false });
  pUnnec.onJumpRelease(56);
  pUnnec.onFrame(60, { keys: { right: true }, grounded: true, xNorm: 0.3 });
  assert.equal(pUnnec.getArchetype().id, 'JUMP_ADDICT');
  assert.equal(pUnnec.getMetrics().unnecessaryGroundJumps, 3);
  assert.ok(Math.abs(pUnnec.getMetrics().preferredJumpHoldMs - 6 * 16.667) < 0.05);

  const pRate = createProfiler({});
  pRate.beginAttempt({ levelId: 'lvl27', attempt: 1 });
  for (let f = 0; f < 60; f++) {
    pRate.onFrame(f, { keys: { right: true }, grounded: f % 20 === 0, xNorm: f / 120 });
    if (f === 5 || f === 25 || f === 45) pRate.onJumpPress(f, { grounded: true, useful: true });
  }
  assert.equal(pRate.getArchetype().id, 'JUMP_ADDICT');
  assert.ok(pRate.getMetrics().jumpsPerSec >= 1.8);
}

// 5. Archetype Rule #3: OVERTHINKER (dirChangesPerSec >= 1.2 AND startReactionMs >= 900)
{
  const p = createProfiler({});
  p.beginAttempt({ levelId: 'lvl28', attempt: 1 });
  for (let f = 0; f < 60; f++) {
    p.onFrame(f, { keys: {}, grounded: true, vx: 0, xNorm: 0.1 });
  }
  for (let f = 60; f < 120; f++) {
    const dirRight = Math.floor((f - 60) / 10) % 2 === 0;
    p.onFrame(f, { keys: { right: dirRight, left: !dirRight }, grounded: true, vx: dirRight ? 120 : -120, xNorm: 0.15 });
  }
  p.endAttempt('death');
  const m = p.getMetrics();
  assert.ok(m.startReactionMs >= 900, `Expected startReactionMs >= 900, got ${m.startReactionMs}`);
  assert.ok(m.dirChangesPerSec >= 1.2, `Expected dirChangesPerSec >= 1.2, got ${m.dirChangesPerSec}`);
  assert.equal(p.getArchetype().id, 'OVERTHINKER');
}

// 6. Archetype Rule #4: SPEEDRUNNER (startReactionMs < 300 AND dirChangesPerSec < 0.6)
{
  const p = createProfiler({});
  p.beginAttempt({ levelId: 'lvl29', attempt: 1 });
  for (let f = 0; f < 60; f++) {
    p.onFrame(f, { keys: { right: true }, grounded: true, vx: 315, xNorm: f / 100 });
  }
  p.onExit(59);
  p.endAttempt('win');
  assert.equal(p.getArchetype().id, 'SPEEDRUNNER');
  assert.equal(p.getMetrics().streakDeaths, 0);
}

// 7. Archetype Rule #5: COPYCAT (last 3 route-tag sets similarity >= 0.8) + similarity()
{
  assert.equal(similarity(['a', 'b', 'c'], ['a', 'b', 'c']), 1);
  assert.equal(similarity(['a', 'b'], ['c', 'd']), 0);
  assert.equal(similarity([], []), 0);
  assert.ok(similarity(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'f']) < 0.8);

  const p = createProfiler({});
  for (let att = 1; att <= 3; att++) {
    p.beginAttempt({ levelId: 'lvl30', attempt: att });
    for (let f = 0; f < 25; f++) {
      p.onFrame(f, { keys: {}, grounded: true, xNorm: 0.1 });
    }
    for (let f = 25; f < 60; f++) {
      p.onFrame(f, { keys: { right: true }, grounded: true, vx: 200, xNorm: 0.1 + (f - 25) * 0.015 });
      if (f === 35) p.onJumpPress(f, { grounded: true, useful: true });
      if (f === 42) p.onJumpRelease(f);
      if (f === 50) p.onLanding(f, { x: 450, platformId: 'platA', offsetU: 0.75 });
    }
    p.onDeath('spikes', { x: 520, y: 400, f: 59 });
    p.endAttempt('death');
  }
  assert.equal(p.getArchetype().id, 'COPYCAT');
  assert.equal(p.getMetrics().streakDeaths, 3);
  assert.equal(p.getMetrics().lastDeathReason, 'spikes');
  assert.equal(p.getMetrics().lastDeathX, 520);
}

// 8. EMA alpha = 0.35 verification & rolling history of 5 attempts + trace quantization
{
  const save = {};
  const p = createProfiler(save);
  p.beginAttempt({ levelId: 'ema_lvl', attempt: 1 });
  for (let f = 0; f < 60; f++) p.onFrame(f, { keys: { right: true }, xNorm: f / 60 });
  p.endAttempt('win');
  const firstAvgMs = p.getMetrics().avgAttemptMs; // 1000.02

  p.beginAttempt({ levelId: 'ema_lvl', attempt: 2 });
  for (let f = 0; f < 120; f++) p.onFrame(f, { keys: { right: true }, xNorm: f / 120 });
  p.endAttempt('win');
  const secondAvgMs = p.getMetrics().avgAttemptMs;
  const expected = firstAvgMs * 0.65 + (120 * 16.667) * 0.35;
  assert.ok(Math.abs(secondAvgMs - expected) < 0.1, `EMA alpha=0.35 mismatch: ${secondAvgMs} vs ${expected}`);

  // Long run trace cap 300 (every 6 frames)
  p.beginAttempt({ levelId: 'long_lvl', attempt: 3 });
  for (let f = 0; f < 2400; f++) p.onFrame(f, { keys: { right: true }, xNorm: (f % 600) / 600 });
  p.endAttempt('win');
  const tr = p.getLastAttemptTrace('long_lvl');
  assert.equal(tr.x.length, 300, 'Trace x samples must cap at 300');
  assert.equal(save.profiler.v, 1);
  assert.ok(save.profiler.history.length <= 5, 'History must cap at 5');
}

// 9. mem(levelId) <= 512 B + <= 8 KB save cap + __inject() + reset()
{
  const save = {};
  const p = createProfiler(save);
  const m = p.mem('lvl27');
  m.visits = 3;
  m.huge = 'Z'.repeat(2000);
  assert.ok(JSON.stringify(p.mem('lvl27')).length <= 512, 'mem(levelId) exceeded 512 bytes');

  const pReloaded = createProfiler(save);
  assert.equal(pReloaded.mem('lvl27').visits, 3, 'mem(levelId) must persist across reloads');

  for (let i = 0; i < 40; i++) {
    const ml = p.mem(`lvl_${i}`);
    ml.blob = 'X'.repeat(450);
  }
  assert.ok(JSON.stringify(save.profiler).length <= 8192, `save.profiler exceeded 8192 bytes: ${JSON.stringify(save.profiler).length}`);

  p.__inject({
    archetype: 'OVERTHINKER',
    traits: { pace: 0.11 },
    metrics: { clueUses: 9 },
    lastTrace: { levelId: 'inj', attempt: 1, outcome: 'win', x: [0.1, 0.5], events: [], tags: ['x:1'] },
  });
  assert.equal(p.getArchetype().id, 'OVERTHINKER');
  assert.equal(p.getTraits().pace, 0.11);
  assert.equal(p.getMetrics().clueUses, 9);
  assert.equal(p.getLastAttemptTrace().levelId, 'inj');

  p.reset();
  assert.equal(p.getArchetype().id, 'AAM_AADMI');
  assert.equal(p.getMetrics().clueUses, 0);
  assert.equal(p.getMetrics().streakDeaths, 0);
  assert.equal(p.getLastAttemptTrace(), null);
  assert.deepEqual(p.mem('lvl27'), {});
  assert.ok(PROFILER_ARCHETYPES.includes('COPYCAT'));
}

// 10. Unconditional audio routing check for 8 Chapter 3 zero-KB synths & meme MP3s
assert.equal(CHAPTER3_SYNTH_KEYS.length, 8);
const resolvedPaths = getResolvedSoundPaths();
for (const k of CHAPTER3_SYNTH_KEYS) {
  assert.equal(resolvedPaths[k], undefined, `${k} must be 0-KB synth, not MP3 path`);
}
for (const [k, url] of Object.entries(MEME_SOUND_PATHS)) {
  assert.equal(resolvedPaths[k], url, `${k} must unconditionally resolve to ${url}`);
}

// 11. Checkpoint 2+3: frozen profileSnapshot, similarFailures Mercy Arc (3/5/7), RoastDirector arc & Chapter 3 jump budget
{
  const p = createProfiler({});
  p.beginAttempt({ levelId: 'warmup_hist', attempt: 1 });
  for (let f = 0; f < 40; f++) p.onFrame(f, { keys: { right: true }, xNorm: f / 40 });
  p.endAttempt('win');

  const snap = p.beginEncounter('sandbox');
  assert.equal(snap.levelId, 'sandbox');
  const snapStartAvg = snap.metrics.avgAttemptMs;

  for (let i = 1; i <= 7; i++) {
    p.beginAttempt({ levelId: 'sandbox', attempt: i });
    for (let f = 0; f < 60; f++) p.onFrame(f, { keys: { right: true }, xNorm: f / 60 });
    p.onDeath('spike_gap', { x: 420 + ((i % 3) - 1) * 16, y: 400, f: 59 });
    p.endAttempt('death');
    // Snapshot stays frozen within encounter regardless of retries
    assert.equal(p.getProfileSnapshot().metrics.avgAttemptMs, snapStartAvg);
  }

  assert.equal(p.getSimilarFailures(), 7);
  let mercy = p.getMercyState();
  assert.equal(mercy.showCuePulse, true);
  assert.equal(mercy.showTakeoffCue, true);
  assert.equal(mercy.offerToggle, true);
  assert.equal(p.isAssisted(), false);

  mercy = p.acceptMercy();
  assert.equal(mercy.mercyOptIn, true);
  assert.equal(mercy.offerToggle, false);
  assert.equal(p.isAssisted(), true);

  // RoastDirector 3-chapter emotional arc + outsmarted self-deleting bubble
  assert.equal(getEmotionPhaseForSlot(0), ROAST_EMOTIONS.AMUSED);
  assert.equal(getEmotionPhaseForSlot(15), ROAST_EMOTIONS.SCIENTIFICALLY_CONFIDENT);
  assert.equal(getEmotionPhaseForSlot(30), ROAST_EMOTIONS.DEFENSIVE);
  let lastBubble = null;
  const rd = new RoastDirector({
    renderer: {
      showSelfDeletingBubble: (x, y, text, frames) => {
        lastBubble = { x, y, text, frames };
      },
    },
  });
  rd.setActiveChapter(0);
  const out = rd.onPredictionOutsmarted({ heroX: 500, heroY: 280 });
  assert.equal(out.selfDeleting, true);
  assert.ok(lastBubble && lastBubble.frames === 72);

  // Chapter 3 shared helpers invariants
  assert.equal(REG_TELL_FRAMES, 60);
  assert.equal(ACT_BANNER_FRAMES, 60);
  const okBudget = assertJumpBudget(1.7, 1.4);
  assert.equal(okBudget.ok, true);
  assert.throws(() => assertJumpBudget(4.0, 1.0), /exceeds absolute apex|Jump budget/);
}

console.log('ALL playstyleProfiler, Mercy Arc, RoastDirector & Chapter 3 helper checks PASSED!');
