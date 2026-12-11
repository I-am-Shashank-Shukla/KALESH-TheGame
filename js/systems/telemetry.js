/**
 * Lightweight localStorage Funnel Telemetry (`kalesh_stats_v1`).
 * Tracks per-level starts, deaths, clears, best clear time, and BP card shares,
 * plus an optional analytics hook for Cloudflare Web Analytics or custom beacons.
 * Zero Math.random().
 */

const STATS_STORAGE_KEY = 'kalesh_stats_v1';

function createEmptyStats() {
  return {
    version: 1,
    totalStarts: 0,
    totalDeaths: 0,
    totalClears: 0,
    totalShares: 0,
    levels: {},
  };
}

function ensureLevelEntry(stats, slug) {
  if (!slug) return null;
  if (!stats.levels[slug] || typeof stats.levels[slug] !== 'object') {
    stats.levels[slug] = {
      starts: 0,
      deaths: 0,
      clears: 0,
      bestTimeMs: null,
      shares: 0,
    };
  }
  return stats.levels[slug];
}

export class TelemetryTracker {
  constructor() {
    this._memory = createEmptyStats();
    this._analyticsHook = null;
    this._load();
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      this._memory = {
        version: 1,
        totalStarts: Math.max(0, Number(parsed.totalStarts) || 0),
        totalDeaths: Math.max(0, Number(parsed.totalDeaths) || 0),
        totalClears: Math.max(0, Number(parsed.totalClears) || 0),
        totalShares: Math.max(0, Number(parsed.totalShares) || 0),
        levels: {},
      };
      if (parsed.levels && typeof parsed.levels === 'object') {
        for (const [slug, row] of Object.entries(parsed.levels)) {
          if (!row || typeof row !== 'object') continue;
          this._memory.levels[slug] = {
            starts: Math.max(0, Number(row.starts) || 0),
            deaths: Math.max(0, Number(row.deaths) || 0),
            clears: Math.max(0, Number(row.clears) || 0),
            bestTimeMs:
              typeof row.bestTimeMs === 'number' && Number.isFinite(row.bestTimeMs)
                ? Math.max(0, Math.round(row.bestTimeMs))
                : null,
            shares: Math.max(0, Number(row.shares) || 0),
          };
        }
      }
    } catch {
      // Keep clean in-memory fallback if storage is blocked
    }
  }

  _save() {
    try {
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(this._memory));
    } catch {
      // Ignore storage quota or private browsing denial
    }
  }

  setAnalyticsHook(fn) {
    this._analyticsHook = typeof fn === 'function' ? fn : null;
  }

  _emitBeacon(eventName, payload) {
    try {
      if (this._analyticsHook) {
        this._analyticsHook(eventName, payload);
      } else if (typeof window !== 'undefined' && typeof window.kaleshAnalyticsHook === 'function') {
        window.kaleshAnalyticsHook(eventName, payload);
      }
    } catch {
      // Analytics hooks are strictly non-blocking
    }
  }

  recordStart(slug) {
    if (!slug) return;
    this._memory.totalStarts += 1;
    const row = ensureLevelEntry(this._memory, slug);
    if (row) row.starts += 1;
    this._save();
    this._emitBeacon('level_start', { slug });
  }

  recordDeath(slug, reason = 'death') {
    if (!slug) return;
    this._memory.totalDeaths += 1;
    const row = ensureLevelEntry(this._memory, slug);
    if (row) row.deaths += 1;
    this._save();
    this._emitBeacon('level_death', { slug, reason });
  }

  recordClear(slug, elapsedSec = null) {
    if (!slug) return;
    this._memory.totalClears += 1;
    const row = ensureLevelEntry(this._memory, slug);
    if (row) {
      row.clears += 1;
      if (typeof elapsedSec === 'number' && Number.isFinite(elapsedSec) && elapsedSec >= 0) {
        const ms = Math.round(elapsedSec * 1000);
        if (row.bestTimeMs === null || ms < row.bestTimeMs) {
          row.bestTimeMs = ms;
        }
      }
    }
    this._save();
    this._emitBeacon('level_clear', { slug, elapsedSec });
  }

  recordShare(slug = null) {
    this._memory.totalShares += 1;
    const row = ensureLevelEntry(this._memory, slug);
    if (row) row.shares += 1;
    this._save();
    this._emitBeacon('bp_share', { slug });
  }

  getStats() {
    const levelsOut = {};
    for (const [slug, row] of Object.entries(this._memory.levels)) {
      const starts = row.starts || 0;
      const clears = row.clears || 0;
      const dropOffPct =
        starts > 0 ? Math.max(0, Math.min(100, Math.round((1 - clears / starts) * 100))) : 0;
      levelsOut[slug] = {
        ...row,
        dropOffPct,
      };
    }
    return {
      version: this._memory.version,
      totalStarts: this._memory.totalStarts,
      totalDeaths: this._memory.totalDeaths,
      totalClears: this._memory.totalClears,
      totalShares: this._memory.totalShares,
      levels: levelsOut,
    };
  }

  reset() {
    this._memory = createEmptyStats();
    this._save();
  }
}

export const telemetry = new TelemetryTracker();
