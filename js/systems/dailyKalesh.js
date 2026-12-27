import { hashSeed, mulberry32 } from '../levels/chapter3Helpers.js';
import { i18n } from './i18n.js';

export const DAILY_MODIFIERS = Object.freeze({
  NO_HINTS: Object.freeze({
    id: 'NO_HINTS',
    labelEn: 'NO HINTS',
    labelHi: 'BINA CLUE',
    descEn: 'Clue button disabled across all 3 stages.',
    descHi: 'Teeno stages mein Clue button band rahega.',
  }),
  SPEED_PAR: Object.freeze({
    id: 'SPEED_PAR',
    labelEn: 'SPEED PAR: 45s',
    labelHi: 'SPEED PAR: 45s',
    descEn: 'Target total clear time under 45 seconds.',
    descHi: 'Teeno levels 45 seconds ke andar paar kar.',
  }),
});

const MODIFIER_ORDER = Object.freeze(['NO_HINTS', 'SPEED_PAR']);
export const DAILY_PAR_TIME_SEC = 45;

/** Read current UTC YYYY-MM-DD key strictly outside gameplay simulation loops. */
export function getUtcDateKey(explicitDateStr = null) {
  if (typeof explicitDateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(explicitDateStr.trim())) {
    return explicitDateStr.trim();
  }
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEligiblePool(levels = []) {
  const ch1 = [];
  const ch2 = [];
  const ch3 = [];
  const all = [];
  levels.forEach((lvl, idx) => {
    // Skip placeholder stub slot (`chhod_de_bhai`) from Daily gauntlets
    if (!lvl || lvl.slug === 'chhod_de_bhai') return;
    all.push(idx);
    if (idx < 15) ch1.push(idx);
    else if (idx < 30) ch2.push(idx);
    else ch3.push(idx);
  });
  return { ch1, ch2, ch3, all };
}

function pickFromPool(pool, rng, pickedSet) {
  const candidates = pool.filter((idx) => !pickedSet.has(idx));
  if (candidates.length === 0) return null;
  const pickIdx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[pickIdx];
}

/**
 * Deterministically generate today's 3-level Daily Kalesh gauntlet from UTC YYYY-MM-DD.
 * Uses version-tagged FNV-1a seed `K1-YYYY-MM-DD` -> mulberry32 deterministic PRNG.
 */
export function generateDailyGauntlet(utcDateStr = null, levels = []) {
  const dateKey = getUtcDateKey(utcDateStr);
  const seed = hashSeed(`K1-${dateKey}`, 1);
  const rng = mulberry32(seed);
  const pools = buildEligiblePool(levels);
  const pickedSet = new Set();
  const levelIndices = [];

  for (const bucket of [pools.ch1, pools.ch2, pools.ch3]) {
    const choice = pickFromPool(bucket, rng, pickedSet);
    if (choice !== null) {
      pickedSet.add(choice);
      levelIndices.push(choice);
    }
  }
  while (levelIndices.length < 3 && pickedSet.size < pools.all.length) {
    const choice = pickFromPool(pools.all, rng, pickedSet);
    if (choice === null) break;
    pickedSet.add(choice);
    levelIndices.push(choice);
  }

  const modId = MODIFIER_ORDER[Math.floor(rng() * MODIFIER_ORDER.length) % MODIFIER_ORDER.length];
  const modCfg = DAILY_MODIFIERS[modId] || DAILY_MODIFIERS.SPEED_PAR;

  return {
    dateKey,
    seed,
    modifierId: modCfg.id,
    modifierLabelEn: modCfg.labelEn,
    modifierLabelHi: modCfg.labelHi,
    modifierDescEn: modCfg.descEn,
    modifierDescHi: modCfg.descHi,
    parTimeSec: DAILY_PAR_TIME_SEC,
    levelIndices,
    levelCodes: levelIndices.map((idx) => levels[idx]?.code || `LVL ${String(idx + 1).padStart(2, '0')}`),
    levelSlugs: levelIndices.map((idx) => levels[idx]?.slug || `lvl_${idx}`),
  };
}

export function formatDailyDuration(sec = 0) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function buildDailyCardText({
  dateKey,
  modifierId = 'SPEED_PAR',
  deaths = 0,
  elapsedSec = 0,
  parMet = true,
} = {}) {
  const cleanDate = getUtcDateKey(dateKey);
  const modCfg = DAILY_MODIFIERS[modifierId] || DAILY_MODIFIERS.SPEED_PAR;
  const modText = i18n.pick(modCfg.labelEn, modCfg.labelHi);
  const timeStr = formatDailyDuration(elapsedSec);
  const verdict =
    modifierId === 'SPEED_PAR'
      ? parMet
        ? 'PAR MET ⚡'
        : 'OVERTIME 🐢'
      : Number(deaths) === 0
        ? 'FLAWLESS NO-HINT 🏆'
        : 'NO-HINT SURVIVED ✓';
  return `DAILY KALESH // ${cleanDate} · [${modText}] · 💀 ${deaths} · ⏱ ${timeStr} · ${verdict} — https://kalesh-thegame.pages.dev`;
}
