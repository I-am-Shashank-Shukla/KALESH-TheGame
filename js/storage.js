import { i18n } from './systems/i18n.js';
import {
  createDefaultPlaystyleData,
  sanitizePlaystyleData,
  sanitizeProfilerData,
} from './systems/playstyleProfiler.js';

const STORAGE_KEY = 'kalesh_save_v1';
const SETTINGS_KEY = 'kalesh_settings_v1';
const saveResetListeners = new Set();

export function onSaveReset(listener) {
  if (typeof listener !== 'function') return () => {};
  saveResetListeners.add(listener);
  return () => saveResetListeners.delete(listener);
}

export const DEFAULT_SETTINGS = Object.freeze({
  controlMode: 'auto', // 'auto' | 'outside' | 'overlay'
  leftHanded: false,
  reducedMotion: false,
});

export function loadSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const mode = parsed?.controlMode;
    return {
      controlMode: mode === 'outside' || mode === 'overlay' || mode === 'auto' ? mode : 'auto',
      leftHanded: Boolean(parsed?.leftHanded),
      reducedMotion: Boolean(parsed?.reducedMotion),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function persistSettings(nextSettings = {}) {
  const clean = {
    controlMode:
      nextSettings.controlMode === 'outside' ||
      nextSettings.controlMode === 'overlay' ||
      nextSettings.controlMode === 'auto'
        ? nextSettings.controlMode
        : 'auto',
    leftHanded: Boolean(nextSettings.leftHanded),
    reducedMotion: Boolean(nextSettings.reducedMotion),
  };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage denial
  }
  return clean;
}

export const ROAST_RANKS = Object.freeze([
  { min: 0, max: 0, title: 'FRESH BAKRA' },
  { min: 1, max: 15, title: 'THODA DIMAAG HAI' },
  { min: 16, max: 40, title: 'TRUST ISSUES PRO' },
  { min: 41, max: 80, title: 'CHAPPAL MAGNET' },
  { min: 81, max: 149, title: 'CERTIFIED CLOWN 🤡' },
  { min: 150, max: Infinity, title: 'UNINSTALL KAR DE BHAI' },
]);

function createDefaultSave() {
  return {
    careerDeaths: 0,
    unlockedIndex: 0,
    lastPlayedIndex: 0,
    cluesUsed: 0,
    introSeen_v1: false,
    cleared: {},
    deathsBySlug: {},
    cluesBySlug: {},
    daily: {},
    totalCampaignTimeSec: 0,
    totalPredictionsBroken: 0,
    playstyle_v1: createDefaultPlaystyleData(),
  };
}

let memoryFallback = createDefaultSave();

export function getRoastRankTitle(careerDeaths = 0) {
  const n = Math.max(0, Math.floor(Number(careerDeaths) || 0));
  for (let i = 0; i < ROAST_RANKS.length; i++) {
    const tier = ROAST_RANKS[i];
    if (n >= tier.min && n <= tier.max) {
      return i18n.getRankTitle(i);
    }
  }
  return i18n.getRankTitle(ROAST_RANKS.length - 1);
}

export function loadSaveData() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryFallback = createDefaultSave();
      return {
        ...createDefaultSave(),
        cleared: {},
        deathsBySlug: {},
      };
    }
    const parsed = JSON.parse(raw);
    const merged = {
      ...createDefaultSave(),
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
    };
    // Non-destructive migration: strip removed legacy unlockAll flag if present
    delete merged.unlockAll;
    merged.careerDeaths = Math.max(0, Math.floor(Number(merged.careerDeaths) || 0));
    merged.unlockedIndex = Math.max(0, Math.floor(Number(merged.unlockedIndex) || 0));
    merged.lastPlayedIndex = Math.max(0, Math.floor(Number(merged.lastPlayedIndex) || 0));
    merged.cluesUsed = Math.max(0, Math.floor(Number(merged.cluesUsed) || 0));
    merged.introSeen_v1 = Boolean(merged.introSeen_v1);
    merged.cleared = merged.cleared && typeof merged.cleared === 'object' ? merged.cleared : {};
    merged.deathsBySlug =
      merged.deathsBySlug && typeof merged.deathsBySlug === 'object' ? merged.deathsBySlug : {};
    merged.cluesBySlug =
      merged.cluesBySlug && typeof merged.cluesBySlug === 'object' ? merged.cluesBySlug : {};
    merged.daily = merged.daily && typeof merged.daily === 'object' ? merged.daily : {};
    merged.totalCampaignTimeSec = Math.max(0, Number(merged.totalCampaignTimeSec) || 0);
    merged.totalPredictionsBroken = Math.max(0, Math.floor(Number(merged.totalPredictionsBroken) || 0));
    merged.playstyle_v1 = sanitizePlaystyleData(merged.playstyle_v1);
    if (merged.profiler != null) {
      merged.profiler = sanitizeProfilerData(merged.profiler);
    } else {
      delete merged.profiler;
    }
    memoryFallback = merged;
    return merged;
  } catch {
    const out = {
      ...createDefaultSave(),
      ...memoryFallback,
      cleared: { ...memoryFallback.cleared },
      deathsBySlug: { ...memoryFallback.deathsBySlug },
      cluesBySlug: { ...memoryFallback.cluesBySlug },
      daily: { ...(memoryFallback.daily || {}) },
      playstyle_v1: sanitizePlaystyleData(memoryFallback.playstyle_v1),
    };
    if (memoryFallback.profiler != null) {
      out.profiler = sanitizeProfilerData(memoryFallback.profiler);
    } else {
      delete out.profiler;
    }
    return out;
  }
}

export function persistSaveData(nextSave) {
  const sanitized = {
    ...createDefaultSave(),
    ...nextSave,
    introSeen_v1: Boolean(nextSave?.introSeen_v1),
    cleared: { ...(nextSave?.cleared || {}) },
    deathsBySlug: { ...(nextSave?.deathsBySlug || {}) },
    cluesBySlug: { ...(nextSave?.cluesBySlug || {}) },
    daily: { ...(nextSave?.daily || {}) },
    totalCampaignTimeSec: Math.max(0, Number(nextSave?.totalCampaignTimeSec) || 0),
    totalPredictionsBroken: Math.max(0, Math.floor(Number(nextSave?.totalPredictionsBroken) || 0)),
    playstyle_v1: sanitizePlaystyleData(nextSave?.playstyle_v1 ?? memoryFallback.playstyle_v1),
  };
  const nextProf = nextSave && 'profiler' in nextSave ? nextSave.profiler : memoryFallback.profiler;
  if (nextProf != null) {
    sanitized.profiler = sanitizeProfilerData(nextProf);
  } else {
    delete sanitized.profiler;
  }
  delete sanitized.unlockAll;
  memoryFallback = sanitized;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryFallback));
  } catch {
    // Ignore storage quota / privacy-mode denial; memoryFallback remains live for session
  }
  return memoryFallback;
}

export function resetSaveData() {
  const fresh = createDefaultSave();
  memoryFallback = fresh;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage denial
  }
  const loaded = loadSaveData();
  for (const listener of saveResetListeners) {
    try {
      listener(loaded);
    } catch {
      // Ignore observer error
    }
  }
  return loaded;
}

export function isIntroSeen() {
  return Boolean(loadSaveData().introSeen_v1);
}

export function markIntroSeen() {
  const save = loadSaveData();
  if (save.introSeen_v1) return save;
  save.introSeen_v1 = true;
  return persistSaveData(save);
}

export function recordCareerDeath(slug) {
  const save = loadSaveData();
  save.careerDeaths += 1;
  if (slug) {
    save.deathsBySlug[slug] = (Number(save.deathsBySlug[slug]) || 0) + 1;
  }
  return persistSaveData(save);
}

export function recordClueUsed(slug) {
  const save = loadSaveData();
  save.cluesUsed = Math.max(0, Number(save.cluesUsed) || 0) + 1;
  if (slug) {
    save.cluesBySlug[slug] = (Number(save.cluesBySlug[slug]) || 0) + 1;
  }
  return persistSaveData(save);
}

export function recordLevelStarted(index, totalLevels = 1) {
  const save = loadSaveData();
  const maxIdx = Math.max(0, (Number(totalLevels) || 1) - 1);
  const clamped = Math.max(0, Math.min(maxIdx, index | 0));
  save.lastPlayedIndex = clamped;
  save.unlockedIndex = Math.max(save.unlockedIndex, clamped);
  return persistSaveData(save);
}

export function recordLevelCleared(lvl, index, levelDeaths, totalLevels = 1, meta = {}) {
  const save = loadSaveData();
  const maxIdx = Math.max(0, (Number(totalLevels) || 1) - 1);
  const slug = lvl?.slug || `level_${index}`;
  const prev = save.cleared[slug];
  const d = Math.max(0, Math.floor(Number(levelDeaths) || 0));
  const elapsedSec = Math.max(0, Number(meta?.elapsedSec) || 0);
  const broken = Math.max(0, Math.floor(Number(meta?.predictionsBroken) || 0));

  save.cleared[slug] = {
    bestDeaths: prev ? Math.min(prev.bestDeaths, d) : d,
    bestTimeSec:
      prev && typeof prev.bestTimeSec === 'number'
        ? Math.min(prev.bestTimeSec, Number(elapsedSec.toFixed(2)))
        : Number(elapsedSec.toFixed(2)),
    clears: (prev?.clears || 0) + 1,
    code: lvl?.code || `LVL ${String(index + 1).padStart(2, '0')}`,
    name: lvl?.name || slug,
  };

  if (!prev) {
    save.totalCampaignTimeSec = Number((save.totalCampaignTimeSec + elapsedSec).toFixed(2));
  } else {
    save.totalCampaignTimeSec = Math.max(
      save.totalCampaignTimeSec,
      Object.values(save.cleared).reduce((acc, row) => acc + (Number(row?.bestTimeSec) || 0), 0)
    );
  }
  save.totalPredictionsBroken += broken;

  if (index + 1 <= maxIdx) {
    save.unlockedIndex = Math.max(save.unlockedIndex, index + 1);
    save.lastPlayedIndex = Math.max(save.lastPlayedIndex, Math.min(maxIdx, index));
  }
  return persistSaveData(save);
}

export function getDailyRecord(dateKey) {
  if (!dateKey) return null;
  const save = loadSaveData();
  return save.daily?.[dateKey] || null;
}

export function recordDailyClear(dateKey, { deaths = 0, elapsedSec = 0, modifierId = 'SPEED_PAR', parMet = true, verdict = '' } = {}) {
  if (!dateKey) return null;
  const save = loadSaveData();
  const prev = save.daily?.[dateKey];
  const d = Math.max(0, Math.floor(Number(deaths) || 0));
  const t = Number(Math.max(0, Number(elapsedSec) || 0).toFixed(2));
  save.daily[dateKey] = {
    bestDeaths: prev ? Math.min(prev.bestDeaths, d) : d,
    bestTimeSec: prev ? Math.min(prev.bestTimeSec, t) : t,
    clears: (prev?.clears || 0) + 1,
    parMet: Boolean(parMet || prev?.parMet),
    modifierId: String(modifierId || prev?.modifierId || 'SPEED_PAR'),
    verdict: String(verdict || prev?.verdict || ''),
  };
  return persistSaveData(save).daily[dateKey];
}

export function summarizeProgress(levels = [], activeIndex = 0) {
  const save = loadSaveData();
  const totalPlayable = levels.length;
  const maxIdx = Math.max(0, totalPlayable - 1);
  const unlockedIndex = Math.min(maxIdx, save.unlockedIndex);

  let clearedCount = 0;
  let hardestSlug = null;
  let hardestDeaths = -1;

  for (const lvl of levels) {
    const slug = lvl.slug;
    if (save.cleared[slug]) clearedCount += 1;
    const d = Number(save.deathsBySlug[slug]) || 0;
    if (d > hardestDeaths) {
      hardestDeaths = d;
      hardestSlug = slug;
    }
  }

  const season1Levels = levels.slice(0, 15);
  const s1TotalPlayable = season1Levels.length;
  const s1ClearedCount = season1Levels.filter((l) => Boolean(save.cleared[l.slug])).length;
  const ch2Levels = levels.slice(15, 30);
  const s2TotalPlayable = ch2Levels.length;
  const s2ClearedCount = ch2Levels.filter((l) => Boolean(save.cleared[l.slug])).length;
  const ch3Levels = levels.slice(30, 45);
  const s3TotalPlayable = ch3Levels.length;
  const s3ClearedCount = ch3Levels.filter((l) => Boolean(save.cleared[l.slug])).length;

  const hardestLvl = levels.find((l) => l.slug === hardestSlug) || levels[activeIndex] || levels[1] || levels[0];
  const currentLvl = levels[activeIndex] || levels[0];
  const continueIndex = Math.min(maxIdx, Math.max(0, save.lastPlayedIndex || unlockedIndex));
  const continueLevel = levels[continueIndex] || levels[0];
  const hasProgress =
    save.careerDeaths > 0 ||
    unlockedIndex > 0 ||
    save.lastPlayedIndex > 0 ||
    clearedCount > 0;

  return {
    save,
    totalPlayable,
    clearedCount,
    s1TotalPlayable,
    s1ClearedCount,
    s2TotalPlayable,
    s2ClearedCount,
    s3TotalPlayable,
    s3ClearedCount,
    season1Cleared: s1TotalPlayable > 0 && s1ClearedCount >= s1TotalPlayable,
    careerDeaths: save.careerDeaths,
    cluesUsed: save.cluesUsed || 0,
    totalCampaignTimeSec: save.totalCampaignTimeSec || 0,
    totalPredictionsBroken: save.totalPredictionsBroken || 0,
    rankTitle: getRoastRankTitle(save.careerDeaths),
    unlockedIndex,
    hasProgress,
    continueIndex,
    continueLevel,
    hardestLevelName: i18n.getLevelField(hardestLvl?.slug, 'name', hardestLvl?.name || 'TRUST NOBODY'),
    currentLevelName: i18n.getLevelField(currentLvl?.slug, 'name', currentLvl?.name || 'KALESH'),
  };
}

export function buildRoastShareText({ levels = [], activeIndex = 0, url = window.location.href } = {}) {
  const summary = summarizeProgress(levels, activeIndex);
  const tail = ` 👉 ${url}`;
  if (summary.season1Cleared) {
    return i18n.pick(
      `I cleared all ${summary.totalPlayable} KALESH stages in ${summary.careerDeaths} deaths 💀 '${summary.hardestLevelName}' broke my sanity! Beat my death count if you dare.${tail}`,
      `Maine KALESH ke saare ${summary.totalPlayable} levels ${summary.careerDeaths} deaths mein paar kiye 💀 '${summary.hardestLevelName}' ne dimaag kharab kar diya! Agar dum hai toh mujhse kam deaths mein jeet ke dikha${tail}`
    );
  }
  return i18n.pick(
    `KALESH has killed me ${summary.careerDeaths} times already 😭 Bet you can't beat '${summary.currentLevelName}' without rage-quitting!${tail}`,
    `Bhai ye KALESH game mujhe ${summary.careerDeaths} baar maar chuka hai 😭 '${summary.currentLevelName}' bina rage-quit kiye paar karke dikha${tail}`
  );
}
