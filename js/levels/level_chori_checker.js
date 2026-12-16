import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { profiler } from '../systems/playstyleProfiler.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const PAD_SPECS = Object.freeze([
  { id: 'J0', x: 0.0, w: 2.3 },
  { id: 'J1', x: 7.5, w: 1.3 },
  { id: 'J2', x: 14.0, w: 1.3 },
  { id: 'J3', x: 20.5, w: 1.3 },
  { id: 'J4', x: 27.0, w: 3.0 },
]);

// 4 sequential pits S1..S4 (each 5.2t wide): A lower-left (-0.35t), B higher-right (+2.05t, oneWay)
const PIT_SPECS = Object.freeze([
  { idx: 0, label: 'S1', startT: 2.3, endT: 7.5 },
  { idx: 1, label: 'S2', startT: 8.8, endT: 14.0 },
  { idx: 2, label: 'S3', startT: 15.3, endT: 20.5 },
  { idx: 3, label: 'S4', startT: 21.8, endT: 27.0 },
]);

const PLAT_A_OFF_T = 0.45;
const PLAT_A_W_T = 1.80;
const PLAT_A_TOP_T = -0.35;
const PLAT_A_H_T = 0.42;

const PLAT_B_OFF_T = 2.50;
const PLAT_B_W_T = 2.00;
const PLAT_B_TOP_T = 2.05;
const PLAT_B_H_T = 0.40;

const SCAN_PLATE_SPEC = Object.freeze({ x: 27.05, y: 0, w: 1.25, h: 0.25 });
const EXIT_DOOR_SPEC = Object.freeze({ x: 28.38, y: 0, w: 1.35, h: 2.0 });
const EXIT_DOOR = Object.freeze({
  ...rectTiles(EXIT_DOOR_SPEC),
  fake: false,
  hidden: false,
  disabled: false,
});

const SPAWN_POS = Object.freeze({
  x: tx(0.75),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const STAMP_TELEGRAPH_S = 1.2;

let state = null;

function getProfiler(ctx) {
  return ctx?.profiler || profiler;
}

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function extractRouteFromTags(tags) {
  if (!Array.isArray(tags)) return null;
  const route = [null, null, null, null];
  let count = 0;
  for (const raw of tags) {
    const m = /^S([1-4]):([AB])$/i.exec(String(raw || '').trim());
    if (m) {
      const idx = Number(m[1]) - 1;
      route[idx] = m[2].toUpperCase();
      count += 1;
    }
  }
  return count >= 2 ? route : null;
}

function normalizeRouteArray(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const clean = arr.slice(0, 4).map((v) => (v === 'B' || v === 'A' ? v : null));
  const validCount = clean.filter(Boolean).length;
  return validCount >= 2 ? clean : null;
}

function computeRouteSimilarity(prevRoute, curRoute) {
  if (!prevRoute || !curRoute) return { compared: 0, matches: 0, ratio: 0 };
  let compared = 0;
  let matches = 0;
  for (let i = 0; i < 4; i++) {
    if (prevRoute[i] && curRoute[i]) {
      compared += 1;
      if (prevRoute[i] === curRoute[i]) matches += 1;
    }
  }
  return {
    compared,
    matches,
    ratio: compared >= 2 ? matches / compared : 0,
  };
}

function buildWallRoast(archetypeId) {
  switch (archetypeId) {
    case 'JUMP_ADDICT':
      return i18n.pick(
        'WALL MEMO: Even frogs take breaks, champ.',
        'DEEWAR NOTICE: Mendhak bhi thoda rukta hai, bhai.'
      );
    case 'SPEEDRUNNER':
      return i18n.pick(
        "WALL MEMO: Holding Right won't pass Turnitin.",
        'DEEWAR NOTICE: Seedha bhaagne se copy pass nahi hoti.'
      );
    case 'OVERTHINKER':
      return i18n.pick(
        "WALL MEMO: Overthinking won't hide the copy-paste.",
        'DEEWAR NOTICE: Zyada sochne se chori chhupti nahi.'
      );
    case 'BUTTON_MASHER':
      return i18n.pick(
        "WALL MEMO: Mashing buttons won't edit the paper.",
        'DEEWAR NOTICE: Button todne se paper original nahi hota.'
      );
    case 'COPYCAT':
      return i18n.pick(
        'WALL MEMO: CTRL+C / CTRL+V legend spotted!',
        'DEEWAR NOTICE: Asli CTRL+C / CTRL+V ustad mil gaya!'
      );
    default:
      return i18n.pick(
        "WALL MEMO: Originality scan active. Don't clone runs.",
        'DEEWAR NOTICE: Originality scan chalu hai. Copy mat maar.'
      );
  }
}

function createInitialState(ctx) {
  const prof = getProfiler(ctx);
  const archInfo = prof.getArchetype();
  const archetypeId = archInfo?.id || 'AAM_AADMI';
  const mem = prof.mem('chori_checker');
  const injectedTrace = prof.getLastAttemptTrace('chori_checker');
  const injectedRoute = extractRouteFromTags(injectedTrace?.tags);
  const injectedPrev2 = extractRouteFromTags(injectedTrace?.prev2Tags);

  const lastRoute = injectedRoute || normalizeRouteArray(mem.lastRoute);
  const prev2Route = injectedPrev2 || normalizeRouteArray(mem.prev2Route);

  const platforms = [];
  for (const pad of PAD_SPECS) {
    platforms.push({
      id: `l27_${pad.id}`,
      x: tx(pad.x),
      y: FLOOR_Y,
      w: tw(pad.w),
      h: FLOOR_H,
      type: 'solid',
      customRender: true,
    });
  }

  const pitPlats = PIT_SPECS.map((pit) => {
    const platA = {
      id: `l27_${pit.label}_A`,
      x: tx(pit.startT + PLAT_A_OFF_T),
      y: FLOOR_Y - PLAT_A_TOP_T * TILE,
      w: tw(PLAT_A_W_T),
      h: tw(PLAT_A_H_T),
      type: 'solid',
      oneWay: false,
      customRender: true,
    };
    const platB = {
      id: `l27_${pit.label}_B`,
      x: tx(pit.startT + PLAT_B_OFF_T),
      y: tyFromFloor(PLAT_B_TOP_T, PLAT_B_H_T),
      w: tw(PLAT_B_W_T),
      h: tw(PLAT_B_H_T),
      type: 'solid',
      oneWay: true,
      passThrough: true,
      customRender: true,
    };
    platforms.push(platA, platB);
    return { ...pit, platA, platB };
  });

  return {
    tick: 0,
    disposed: false,
    archetypeId,
    wallRoast: buildWallRoast(archetypeId),
    platforms,
    pitPlats,
    touchedB: [false, false, false, false],
    segments: [null, null, null, null],
    routeCommitted: false,
    lastRoute,
    prev2Route,
    hasInjectedTrace: Boolean(injectedRoute),
    similarityPct: 0,
    comparedCount: 0,

    // Stamp slam sequence
    stampPhase: 'idle', // 'idle' | 'rising' | 'slammed'
    stampTimer: 0,
    stampReason: 'plagiarism',
    stampRoast: '',
    bannerOverrideEn: null,
    bannerOverrideHi: null,
  };
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = {
    ...EXIT_DOOR,
    disabled: state.stampPhase !== 'idle',
  };
}

function commitCompletedRoute(ctx) {
  if (!state || state.routeCommitted) return;
  const completed = state.segments.filter(Boolean);
  if (completed.length < 2) return;
  state.routeCommitted = true;

  const prof = getProfiler(ctx);
  const mem = prof.mem('chori_checker');
  const prevLast = normalizeRouteArray(mem.lastRoute);
  const cleanRoute = state.segments.map((v) => v || 'A');
  if (prevLast) {
    mem.prev2Route = prevLast;
  }
  mem.lastRoute = cleanRoute;
}

function updateLiveSimilarity() {
  if (!state) return;
  const activeCount = state.segments.filter(Boolean).length;
  if (!state.lastRoute || activeCount === 0) {
    state.similarityPct = 0;
    state.comparedCount = activeCount;
    return;
  }
  const sim = computeRouteSimilarity(state.lastRoute, state.segments);
  state.comparedCount = sim.compared;
  state.similarityPct = sim.compared >= 1
    ? Math.round((sim.matches / Math.max(1, sim.compared)) * 100)
    : 0;
}

function triggerStampSequence(ctx, reason, roastEn, roastHi) {
  state.stampPhase = 'rising';
  state.stampTimer = 0;
  state.stampReason = reason;
  state.stampRoast = i18n.pick(roastEn, roastHi);
  state.bannerOverrideEn = 'PLAGIARISM SCAN FAILED!';
  state.bannerOverrideHi = 'CHORI PAKDI GAYI!';
  if (ctx.world?.level?.exit) {
    ctx.world.level.exit.disabled = true;
  }
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.audio?.play?.('ai_ping');
}

function checkScanPlate(ctx) {
  if (state.stampPhase !== 'idle') return;

  // Finalize all 4 segments once player reaches J4 scan zone
  for (let i = 0; i < 4; i++) {
    if (!state.segments[i]) {
      state.segments[i] = state.touchedB[i] ? 'B' : 'A';
    }
  }
  updateLiveSimilarity();

  const isFreeAttempt1 = ctx.attempt === 1 && !state.lastRoute && !state.hasInjectedTrace;
  if (isFreeAttempt1) {
    return;
  }

  // Twist 1: similarity(last, now) >= 0.75 (>= 2 compared segments)
  if (state.lastRoute) {
    const sim = computeRouteSimilarity(state.lastRoute, state.segments);
    if (sim.compared >= 2 && sim.ratio >= 0.75) {
      commitCompletedRoute(ctx);
      triggerStampSequence(
        ctx,
        'plagiarism',
        'Plagiarism caught red-handed.',
        'Chori pakdi gayi, beta.'
      );
      return;
    }
  }

  // Twist 2: COPYCAT archetype checked against 2 attempts back (exact 2-back repeat)
  if (state.archetypeId === 'COPYCAT' && state.prev2Route) {
    const sim2 = computeRouteSimilarity(state.prev2Route, state.segments);
    if (sim2.compared === 4 && sim2.ratio === 1) {
      commitCompletedRoute(ctx);
      triggerStampSequence(
        ctx,
        'plagiarism_copycat',
        'Flipped it and STILL copied yourself.',
        'Ulta-seedha karke bhi wahi pattern!'
      );
    }
  }
}

function drawPreviousRouteTrace(g) {
  if (!state.lastRoute) return;
  g.save();
  g.strokeStyle = 'rgba(17, 17, 17, 0.38)';
  g.lineWidth = 2.5;
  g.setLineDash([5, 6]);
  g.beginPath();

  const startX = tx(PAD_SPECS[0].x + PAD_SPECS[0].w * 0.65);
  const startY = FLOOR_Y - 14;
  g.moveTo(startX, startY);

  for (let i = 0; i < PIT_SPECS.length; i++) {
    const choice = state.lastRoute[i];
    const pit = state.pitPlats[i];
    if (choice === 'B') {
      g.lineTo(pit.platB.x + pit.platB.w * 0.5, pit.platB.y - 12);
    } else if (choice === 'A') {
      g.lineTo(pit.platA.x + pit.platA.w * 0.5, pit.platA.y - 12);
    }
    const nextPad = PAD_SPECS[i + 1];
    g.lineTo(tx(nextPad.x + nextPad.w * 0.5), FLOOR_Y - 14);
  }
  g.stroke();

  // Small ghost markers on last attempt platforms
  g.setLineDash([]);
  g.fillStyle = 'rgba(17, 17, 17, 0.45)';
  g.font = '800 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  for (let i = 0; i < PIT_SPECS.length; i++) {
    const choice = state.lastRoute[i];
    if (!choice) continue;
    const plat = choice === 'B' ? state.pitPlats[i].platB : state.pitPlats[i].platA;
    g.beginPath();
    g.arc(plat.x + plat.w * 0.5, plat.y - 11, 3.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawTurnitinMeter(g) {
  const w = 310;
  const h = 44;
  const x = LOGICAL_WIDTH - w - 14;
  const y = 10;

  const pct = state.similarityPct;
  const barColor =
    pct >= 75 ? CH3_PALETTE.RED : pct >= 50 ? CH3_PALETTE.AMBER : CH3_PALETTE.EMERALD;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 4, y + 4, w, h);

  g.fillStyle = CH3_PALETTE.CARD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  const label = i18n.pick(`SIMILARITY: ${pct}%`, `COPY? ${pct}%`);
  g.fillStyle = pct >= 75 ? CH3_PALETTE.RED : CH3_PALETTE.INK;
  g.font = '800 11px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(label, x + 10, y + 14);

  // Live 4-segment pills [A/B]
  for (let i = 0; i < 4; i++) {
    const px = x + 158 + i * 35;
    const py = y + 6;
    const seg = state.segments[i];
    g.fillStyle = seg === 'B' ? CH3_PALETTE.AMBER : seg === 'A' ? CH3_PALETTE.BLUE : '#E5E0D5';
    g.fillRect(px, py, 30, 16);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 1.5;
    g.strokeRect(px, py, 30, 16);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`${i + 1}:${seg || '?'}`, px + 15, py + 8.5);
  }

  // Similarity bar
  const barX = x + 10;
  const barY = y + 29;
  const barW = w - 20;
  const barH = 8;
  g.fillStyle = '#E2DDD1';
  g.fillRect(barX, barY, barW, barH);
  g.fillStyle = barColor;
  g.fillRect(barX, barY, Math.round((barW * Math.min(100, pct)) / 100), barH);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 1.5;
  g.strokeRect(barX, barY, barW, barH);

  // 75% threshold tick
  const threshX = Math.round(barX + barW * 0.75);
  g.fillStyle = CH3_PALETTE.RED;
  g.fillRect(threshX - 1, barY - 2, 2, barH + 4);

  g.restore();
}

function drawWallRoastCard(g) {
  const x = 14;
  const y = 62;
  const w = 428;
  const h = 34;

  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 3, y + 3, w, h);

  g.fillStyle = '#FFF9DB';
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, y, w, h);

  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(state.wallRoast, x + 10, y + h * 0.5 + 0.5, w - 20);
  g.restore();
}

function drawPlagiarismStamp(g) {
  if (state.stampPhase === 'idle') return;
  const u = Math.min(1, state.stampTimer / STAMP_TELEGRAPH_S);
  const slammed = state.stampPhase === 'slammed';

  const cx = tx(27.8);
  const stampW = 280;
  const stampH = 68;
  const hoverY = 128 + u * 36;
  const cy = slammed ? FLOOR_Y - 56 : hoverY;
  const scale = slammed ? 1.0 : 1.08 + Math.sin(u * Math.PI * 6) * 0.04;

  g.save();
  // Target shadow on scan plate
  g.fillStyle = 'rgba(240, 68, 56, 0.28)';
  g.fillRect(cx - 110, FLOOR_Y - 8, 220, 8);

  g.translate(cx, cy);
  g.rotate(-0.08);
  g.scale(scale, scale);

  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(-stampW * 0.5 + 5, -stampH * 0.5 + 5, stampW, stampH);

  g.fillStyle = '#FEE2E2';
  g.fillRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
  g.strokeStyle = CH3_PALETTE.RED;
  g.lineWidth = 5;
  g.strokeRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
  g.lineWidth = 2;
  g.strokeRect(-stampW * 0.5 + 6, -stampH * 0.5 + 6, stampW - 12, stampH - 12);

  g.fillStyle = CH3_PALETTE.RED;
  g.font = '900 19px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('PLAGIARISM DETECTED', 0, -6);

  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.fillText(
    slammed
      ? 'STAMPED!'
      : i18n.pick(`SCANNING... ${(STAMP_TELEGRAPH_S - state.stampTimer).toFixed(1)}s`, `PAKDA GAYA... ${(STAMP_TELEGRAPH_S - state.stampTimer).toFixed(1)}s`),
    0,
    17
  );
  g.restore();
}

export default {
  id: 26,
  slot: 26,
  slug: 'chori_checker',
  code: 'LVL 27',
  name: 'COPYCAT DETECTOR',
  title: 'LVL 27 — COPYCAT DETECTOR',
  clearTitle: 'LVL 27 CLEARED — 100% ORIGINAL!',
  chapter: 3,
  hideThemeOsd: true,
  narratorIntro: 'Relax, I already know your next move.',
  narratorShame: 'Turnitin flagged your jumps as 100% copy-paste.',
  narratorZeroDeath: 'Zero plagiarism on the first draft! Rare genius.',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'Take the opposite path in at least 2 of the 4 pits.',
  },

  spawn: SPAWN_POS,
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Plagiarism caught red-handed.',
    'Turnitin called: 100% copied from last attempt.',
    'CTRL+C, CTRL+V into the pit.',
  ],

  init(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  onRespawn(ctx) {
    state = createInitialState(ctx);
    syncWorld(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
    ctx.audio?.play?.('ai_ping');
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);

    if (state.stampPhase === 'rising') {
      hero.vx = 0;
      hero.vy = 0;
      state.stampTimer += dt;
      if (state.stampTimer >= STAMP_TELEGRAPH_S) {
        state.stampPhase = 'slammed';
        ctx.renderer?.triggerShake?.(9, 0.22);
        ctx.triggerDeath(state.stampRoast, 'stamp_thud', {
          reason: state.stampReason,
        });
      }
      return;
    }

    // Track B platform touches and finalize segment upon reaching each safe pad
    for (let i = 0; i < PIT_SPECS.length; i++) {
      const pit = state.pitPlats[i];
      if (!state.touchedB[i] && hero.standingPlatform === pit.platB) {
        state.touchedB[i] = true;
        state.segments[i] = 'B';
        ctx.profiler?.onLanding?.(state.tick, {
          x: hero.x + hero.w * 0.5,
          platformId: `S${i + 1}:B`,
          offsetU: 0.5,
        });
        updateLiveSimilarity();
      }
      const nextPad = PAD_SPECS[i + 1];
      if (!state.segments[i] && heroCenterT >= nextPad.x) {
        state.segments[i] = state.touchedB[i] ? 'B' : 'A';
        updateLiveSimilarity();
      }
    }

    // Pitfall check cleanly triggers route commit for >= 2 completed segments
    if (hero.y + hero.h > FLOOR_Y + 34) {
      commitCompletedRoute(ctx);
      ctx.triggerDeath(
        i18n.pick('Copied yourself straight into the pit.', 'Copy karte-karte gaddhe mein gir gaya.'),
        'faaah',
        { reason: 'pit' }
      );
      return;
    }

    // Scan plate trigger on J4
    const scanBox = rectTiles(SCAN_PLATE_SPEC);
    const expandedScan = {
      x: scanBox.x,
      y: scanBox.y - 28,
      w: scanBox.w + 48,
      h: scanBox.h + 32,
    };
    if (rectsOverlap(hero, expandedScan)) {
      checkScanPlate(ctx);
    }
  },

  onExit(ctx) {
    if (!state) return true;
    checkScanPlate(ctx);
    if (state.stampPhase !== 'idle') {
      return false;
    }
    commitCompletedRoute(ctx);
    ctx.audio?.play?.('marks_ding');
    return true;
  },

  onDeath(ctx, { reason }) {
    commitCompletedRoute(ctx);
    void reason;
    return null;
  },

  dispose(ctx) {
    getThemeDir(ctx).reset();
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    return {
      archetypeId: state.archetypeId,
      segments: [...state.segments],
      lastRoute: state.lastRoute ? [...state.lastRoute] : null,
      prev2Route: state.prev2Route ? [...state.prev2Route] : null,
      similarityPct: state.similarityPct,
      stampPhase: state.stampPhase,
      stampReason: state.stampReason,
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `L27 X=${hx}t Arch=${state.archetypeId} Seg=${state.segments.map((s) => s || '-').join('')} Sim=${state.similarityPct}%`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    // Spiked pit backdrops across S1..S4
    for (const pit of PIT_SPECS) {
      drawCh3SpikedPit(g, tx(pit.startT), tw(pit.endT - pit.startT), FLOOR_Y + 52);
    }

    // Safe pads J0..J4
    for (const pad of PAD_SPECS) {
      drawCh3Floor(g, tx(pad.x), tw(pad.w), pad.id);
    }

    // Previous attempt dotted ink trace
    drawPreviousRouteTrace(g);

    // Platforms A & B inside each pit
    for (const pit of state.pitPlats) {
      for (const [plat, tag, fill] of [
        [pit.platA, 'A', CH3_PALETTE.BLUE],
        [pit.platB, 'B', CH3_PALETTE.AMBER],
      ]) {
        g.save();
        g.fillStyle = CH3_PALETTE.INK;
        g.fillRect(plat.x + 3, plat.y + 3, plat.w, plat.h);
        g.fillStyle = fill;
        g.fillRect(plat.x, plat.y, plat.w, plat.h);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(plat.x, plat.y, plat.w, plat.h);

        g.fillStyle = CH3_PALETTE.INK;
        g.font = '900 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(tag, plat.x + plat.w * 0.5, plat.y + plat.h * 0.5 + 0.5);
        g.restore();
      }
    }

    // Scan plate on J4
    const scanBox = rectTiles(SCAN_PLATE_SPEC);
    g.save();
    g.fillStyle = state.stampPhase !== 'idle' ? CH3_PALETTE.RED : CH3_PALETTE.EMERALD;
    g.fillRect(scanBox.x, FLOOR_Y - 6, scanBox.w, 6);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.strokeRect(scanBox.x, FLOOR_Y - 6, scanBox.w, 6);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('SCAN', scanBox.x + scanBox.w * 0.5, FLOOR_Y - 12);
    g.restore();

    // Top 55% UI banners & meters
    drawOvermindBanner(g, {
      text: state.bannerOverrideEn,
      textHi: state.bannerOverrideHi,
    });
    drawTurnitinMeter(g);
    drawWallRoastCard(g);
    drawPlagiarismStamp(g);
  },
};
