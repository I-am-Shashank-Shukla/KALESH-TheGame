import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// ─── Colors ────────────────────────────────────────────────────────────────
const INK_DARK = '#1E1D1A';
const WIRE_BLUE = '#1D4ED8';
const WIRE_BG_LIGHT = '#EFF6FF';
const PAPER_CREAM = '#FFFDF8';
const ROYAL_AMBER = '#F2A33A';
const GOLD_BRIGHT = '#FFD60A';
const VERMILION = '#F04E36';
const EMERALD = '#10B981';

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_X_T = 1.6;
const PIT_1_START_T = 9.6;
const PIT_1_END_T = 11.8;
const PIT_2_START_T = 19.6;
const PIT_2_END_T = 22.0;

const PLAT_FUNDING_SPEC = Object.freeze({ x: 22.4, topT: 2.0, w: 2.0, h: 0.5 });

const BAIT_COIN_RECT = Object.freeze(rectTiles({ x: 7.2, y: 2.45, w: 0.9, h: 0.85 }));
const ANVIL_X_T = 6.9;
const ANVIL_W_T = 1.5;
const ANVIL_H_T = 0.9;
const ANVIL_START_BOTTOM_T = 5.4;

const WIRE_SPIKE_X_T = 16.2;
const WIRE_SPIKE_W_T = 1.3;
const WIRE_SPIKE_H_T = 0.82;

const INVESTOR_RECT = Object.freeze(rectTiles({ x: 23.2, y: 2.05, w: 0.95, h: 0.9 }));

const AUDIT_ZONE_X_T = 26.4;
const AUDIT_ZONE_W_T = 0.95;
const AUDIT_H_T = 1.1;
const AUDIT_OPEN_BOTTOM_T = 2.2;
const AUDIT_OPEN_S = 0.65;
const AUDIT_TELEGRAPH_S = 0.3;
const AUDIT_SLAM_S = 0.7;
const AUDIT_CYCLE_TOTAL_S = AUDIT_OPEN_S + AUDIT_TELEGRAPH_S + AUDIT_SLAM_S;

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.0, y: 0, w: 1.5, h: 2.4 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

let state = null;

function createInitialState() {
  const floorL = {
    id: 'bk-floor-l',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(PIT_1_START_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorM = {
    id: 'bk-floor-m',
    x: tx(PIT_1_END_T),
    y: FLOOR_Y,
    w: tw(PIT_2_START_T - PIT_1_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const floorR = {
    id: 'bk-floor-r',
    x: tx(PIT_2_END_T),
    y: FLOOR_Y,
    w: tw(30.0 - PIT_2_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
  };
  const platFunding = {
    id: 'bk-plat-funding',
    ...rectTiles({
      x: PLAT_FUNDING_SPEC.x,
      y: PLAT_FUNDING_SPEC.topT - PLAT_FUNDING_SPEC.h,
      w: PLAT_FUNDING_SPEC.w,
      h: PLAT_FUNDING_SPEC.h,
    }),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: false,
    customRender: true,
  };

  return {
    disposed: false,
    animFrames: 0,
    budget: 100,
    artCutTriggered: false,
    detailZeroTriggered: false,
    coinBaitTriggered: false,
    anvilBottomT: ANVIL_START_BOTTOM_T,
    anvilCrushed: false,
    fundingGrabbed: false,
    doorFixed: false,
    lockedDoorToastCd: 0,
    auditCycleTimer: 0,
    auditPhase: 'OPEN',
    auditBottomT: AUDIT_OPEN_BOTTOM_T,
    auditDangerous: false,

    floorL,
    floorM,
    floorR,
    platFunding,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorL,
    state.floorM,
    state.floorR,
    state.platFunding,
  ];
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.PAPER);
  td.setDetailLevel(1);
  state = createInitialState();
  syncPlatforms(ctx);
  ctx.narrator.say('Studio ke paas sirf ₹100 bache hain... kuch mehenga mat chhoona!');
}

function drawBudgetProps(ctx, g) {
  const td = ctx.themeDirector || themeDirector;
  const wireframe = td.isWireframe();
  const detail = td.getDetailLevel();
  const ink = wireframe ? WIRE_BLUE : INK_DARK;

  g.save();

  // Funding Platform
  const pf = state.platFunding;
  if (!wireframe) {
    g.fillStyle = INK_DARK;
    g.fillRect(pf.x + 4, pf.y + 4, pf.w, pf.h);
    g.fillStyle = PAPER_CREAM;
  } else {
    g.fillStyle = '#FFFFFF';
  }
  g.strokeStyle = ink;
  g.lineWidth = wireframe ? 2 : 3;
  if (wireframe) g.setLineDash([5, 3]);
  g.fillRect(pf.x, pf.y, pf.w, pf.h);
  g.strokeRect(pf.x, pf.y, pf.w, pf.h);
  g.setLineDash([]);
  g.fillStyle = ink;
  g.font = '800 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(wireframe ? '[FUND.obj]' : 'FUNDING DECK', pf.x + pf.w * 0.5, pf.y + pf.h * 0.5);

  // Beat 1 Bait Coin & Crushing Weight
  if (!state.coinBaitTriggered) {
    const bob = Math.sin(state.animFrames * 0.12) * 3;
    const cx = BAIT_COIN_RECT.x;
    const cy = BAIT_COIN_RECT.y + bob;
    const cw = BAIT_COIN_RECT.w;
    const ch = BAIT_COIN_RECT.h;

    if (!wireframe) {
      g.fillStyle = INK_DARK;
      g.fillRect(cx + 3, cy + 3, cw, ch);
      g.fillStyle = GOLD_BRIGHT;
    } else {
      g.fillStyle = '#FEF9C3';
    }
    g.strokeStyle = ink;
    g.lineWidth = 2.5;
    g.fillRect(cx, cy, cw, ch);
    g.strokeRect(cx, cy, cw, ch);
    g.fillStyle = ink;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.fillText('+₹50', cx + cw * 0.5, cy + ch * 0.5);
  } else {
    const ax = tx(ANVIL_X_T);
    const aw = tw(ANVIL_W_T);
    const ah = th(ANVIL_H_T);
    const ay = tyFromFloor(state.anvilBottomT, ANVIL_H_T);
    g.fillStyle = wireframe ? '#FFFFFF' : VERMILION;
    g.strokeStyle = ink;
    g.lineWidth = 2.5;
    g.fillRect(ax, ay, aw, ah);
    g.strokeRect(ax, ay, aw, ah);
    g.fillStyle = wireframe ? ink : PAPER_CREAM;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.fillText('DEV TAX!', ax + aw * 0.5, ay + ah * 0.5);
  }

  // Beat 2 Wireframe Floor Spikes [TODO: SPIKES]
  const sx = tx(WIRE_SPIKE_X_T);
  const sw = tw(WIRE_SPIKE_W_T);
  const sh = th(WIRE_SPIKE_H_T);
  const sy = FLOOR_Y - sh;
  const teeth = 3;
  const twEach = sw / teeth;
  g.fillStyle = wireframe && detail === 0 ? WIRE_BG_LIGHT : VERMILION;
  g.strokeStyle = wireframe ? WIRE_BLUE : INK_DARK;
  g.lineWidth = 2.2;
  g.beginPath();
  for (let i = 0; i < teeth; i++) {
    const bx = sx + i * twEach;
    g.moveTo(bx, FLOOR_Y);
    g.lineTo(bx + twEach * 0.5, sy);
    g.lineTo(bx + twEach, FLOOR_Y);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = ink;
  g.font = '800 8px "JetBrains Mono", monospace';
  g.fillText(detail === 0 ? '[TODO: SPIKE]' : 'SPIKES!', sx + sw * 0.5, sy - 9);

  // Beat 3 Angel Investor Collectible
  if (!state.fundingGrabbed) {
    const bob = Math.sin(state.animFrames * 0.1) * 3;
    const ix = INVESTOR_RECT.x;
    const iy = INVESTOR_RECT.y + bob;
    const iw = INVESTOR_RECT.w;
    const ih = INVESTOR_RECT.h;
    g.fillStyle = '#DCFCE7';
    g.strokeStyle = EMERALD;
    g.lineWidth = 2.5;
    g.fillRect(ix, iy, iw, ih);
    g.strokeRect(ix, iy, iw, ih);
    g.fillStyle = '#065F46';
    g.font = '900 8px "JetBrains Mono", monospace';
    g.fillText('FUND', ix + iw * 0.5, iy + 10);
    g.fillText('+₹100', ix + iw * 0.5, iy + ih - 7);
  }

  // Beat 3 Tax Audit Stamp (x = 26.2..27.15t)
  const gx = tx(AUDIT_ZONE_X_T);
  const gw = tw(AUDIT_ZONE_W_T);
  const gh = th(AUDIT_H_T);
  const gy = tyFromFloor(state.auditBottomT, AUDIT_H_T);
  if (!wireframe) {
    g.fillStyle = INK_DARK;
    g.fillRect(gx + 3, gy + 3, gw, gh);
    g.fillStyle = state.auditPhase === 'TELEGRAPH' ? GOLD_BRIGHT : VERMILION;
  } else {
    g.fillStyle = '#FFFFFF';
  }
  g.strokeStyle = ink;
  g.lineWidth = 2.5;
  g.fillRect(gx, gy, gw, gh);
  g.strokeRect(gx, gy, gw, gh);
  g.fillStyle = wireframe ? ink : PAPER_CREAM;
  g.font = '900 8px "JetBrains Mono", monospace';
  g.fillText('AUDIT', gx + gw * 0.5, gy + gh * 0.5);

  // Custom Exit Door (Wireframe 404 Placeholder until funded -> Full Emerald Door)
  const ex = EXIT_DOOR.x;
  const ey = EXIT_DOOR.y;
  const ew = EXIT_DOOR.w;
  const eh = EXIT_DOOR.h;
  if (!state.doorFixed) {
    g.fillStyle = '#FFFFFF';
    g.strokeStyle = wireframe ? WIRE_BLUE : INK_DARK;
    g.lineWidth = 2.5;
    g.setLineDash([6, 4]);
    g.fillRect(ex, ey, ew, eh);
    g.strokeRect(ex, ey, ew, eh);
    g.setLineDash([]);
    g.fillStyle = wireframe ? WIRE_BLUE : VERMILION;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.fillText('EXIT.png', ex + ew * 0.5, ey + eh * 0.42);
    g.fillText('404', ex + ew * 0.5, ey + eh * 0.62);
  } else {
    g.fillStyle = INK_DARK;
    g.fillRect(ex + 4, ey + 4, ew, eh);
    g.fillStyle = EMERALD;
    g.strokeStyle = INK_DARK;
    g.lineWidth = 3;
    g.fillRect(ex, ey, ew, eh);
    g.strokeRect(ex, ey, ew, eh);
    g.fillStyle = '#065F46';
    g.fillRect(ex + 8, ey + 9, ew - 16, eh - 14);
    g.fillStyle = GOLD_BRIGHT;
    g.beginPath();
    g.arc(ex + ew - 12, ey + eh * 0.56, 3.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK_DARK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.fillText('EXIT', ex + ew * 0.5, ey - 8);
  }

  // Top-Center Studio Budget Pill
  const pillW = 280;
  const pillH = 34;
  const pillX = Math.round((LOGICAL_WIDTH - pillW) * 0.5);
  const pillY = 12;
  if (!wireframe) {
    g.fillStyle = INK_DARK;
    g.fillRect(pillX + 4, pillY + 4, pillW, pillH);
    g.fillStyle = state.doorFixed ? '#DCFCE7' : PAPER_CREAM;
  } else {
    g.fillStyle = '#FFFFFF';
  }
  g.strokeStyle = ink;
  g.lineWidth = wireframe ? 2 : 3;
  if (wireframe) g.setLineDash([5, 3]);
  g.fillRect(pillX, pillY, pillW, pillH);
  g.strokeRect(pillX, pillY, pillW, pillH);
  g.setLineDash([]);
  g.fillStyle = state.budget === 0 && !state.doorFixed ? VERMILION : ink;
  g.font = '900 12.5px "JetBrains Mono", monospace';
  g.fillText(
    state.doorFixed
      ? 'STUDIO BUDGET: ₹100 FUNDED!'
      : `DEV BUDGET: ₹${state.budget}`,
    pillX + pillW * 0.5,
    pillY + pillH * 0.5
  );

  g.restore();
}

export default {
  id: 17,
  slot: 17,
  slug: 'budget_khatam',
  code: 'LVL 18',
  name: 'BUDGET KHATAM',
  adapter: true,
  narratorIntro: 'Studio ke paas sirf ₹100 bache hain... kuch mehenga mat chhoona!',
  narratorShame: 'Itna mehnga khela ki poora game wireframe ho gaya!',
  narratorZeroDeath: 'Zero over-budget! Seedha Angel Investor funding mil gayi!',
  clearTitle: 'LVL 18 CLEARED — FUNDINGSECURED! 💸✅',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: 'Upar wale +₹50 coin ko mat chhoona warna Dev Tax gir jaayega! Wireframe spikes kood ke right platform se ANGEL INVESTOR utha, aur Audit hatne par EXIT mein bhaag!',
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Textures ka paisa khatam! Wireframe mein khel ab!',
    '+₹50 ke laalach mein Dev Tax sar pe gir gaya! 💸',
    '[TODO: SPIKES] pe pair rakh diya — placeholder bhi jaanleva hai!',
    'Final Tax Audit ne pakad liya! ✂💀',
  ],

  getLevelState() {
    if (!state) return null;
    return {
      era: themeDirector.getEra(),
      detailLevel: themeDirector.getDetailLevel(),
      budget: state.budget,
      artCutTriggered: state.artCutTriggered,
      detailZeroTriggered: state.detailZeroTriggered,
      coinBaitTriggered: state.coinBaitTriggered,
      anvilCrushed: state.anvilCrushed,
      fundingGrabbed: state.fundingGrabbed,
      doorFixed: state.doorFixed,
      auditPhase: state.auditPhase,
      auditDangerous: state.auditDangerous,
    };
  },

  init(ctx) {
    resetAttempt(ctx);
  },

  onRespawn(ctx) {
    resetAttempt(ctx);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.animFrames += 1;
    if (state.lockedDoorToastCd > 0) {
      state.lockedDoorToastCd = Math.max(0, state.lockedDoorToastCd - dt);
    }

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const td = ctx.themeDirector || themeDirector;

    // Pits
    const inPit1 = heroCenterT >= PIT_1_START_T && heroCenterT <= PIT_1_END_T;
    const inPit2 = heroCenterT >= PIT_2_START_T && heroCenterT <= PIT_2_END_T;
    if ((inPit1 || inPit2) && hero.y + hero.h > FLOOR_Y + 20) {
      ctx.triggerDeath('Paisa bachaane ke chakkar mein gaddhe mein gira!', 'faaah', {
        reason: 'budget_pit',
      });
      return;
    }

    // Beat 1: Art Budget Cut @ 4.2t
    if (!state.artCutTriggered && heroCenterT >= 4.2) {
      state.artCutTriggered = true;
      state.budget = 50;
      td.setEra(THEME_ERAS.WIREFRAME);
      td.setDetailLevel(0.5);
      ctx.audio.play('budget_cut_snap', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(5, 0.14);
      ctx.narrator.roast('ART BUDGET CUT! Shaders & shadows deleted!', {
        duration: 2.0,
        syncHud: true,
      });
    }

    // Beat 1: +₹50 HD Coin Bait -> Over-Budget Anvil Crush
    if (!state.coinBaitTriggered && rectsOverlap(hero, BAIT_COIN_RECT)) {
      state.coinBaitTriggered = true;
      ctx.audio.play('wrong', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('OVER-BUDGET! Dev Tax aa raha hai!', { duration: 1.5, syncHud: true });
    }
    if (state.coinBaitTriggered) {
      state.anvilBottomT = Math.max(0, state.anvilBottomT - dt * 16.0);
      const anvilBox = {
        x: tx(ANVIL_X_T) + 4,
        y: tyFromFloor(state.anvilBottomT, ANVIL_H_T) + 4,
        w: tw(ANVIL_W_T) - 8,
        h: th(ANVIL_H_T) - 4,
      };
      if (rectsOverlap(hero, anvilBox)) {
        state.anvilCrushed = true;
        ctx.triggerDeath('+₹50 ke laalach mein Dev Tax sar pe gir gaya! 💸💀', 'coin_tax_crush', {
          reason: 'coin_tax_crush',
        });
        return;
      }
    }

    // Beat 2: Zero Budget Cut @ 13.4t + Wireframe Spikes
    if (!state.detailZeroTriggered && heroCenterT >= 13.4) {
      state.detailZeroTriggered = true;
      state.budget = 0;
      td.setDetailLevel(0);
      ctx.audio.play('budget_cut_snap', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('BUDGET ₹0! Ab pure wireframe pe chal!', { duration: 2.0, syncHud: true });
    }

    const wireSpikeBox = {
      x: tx(WIRE_SPIKE_X_T) + 4,
      y: FLOOR_Y - th(WIRE_SPIKE_H_T) + 4,
      w: tw(WIRE_SPIKE_W_T) - 8,
      h: th(WIRE_SPIKE_H_T) - 4,
    };
    if (rectsOverlap(hero, wireSpikeBox)) {
      ctx.triggerDeath('[TODO: SPIKES] placeholder ne hi kaat diya! 💀', 'bonk', {
        reason: 'wireframe_spike',
      });
      return;
    }

    // Beat 3: Collect Angel Investor -> Restore Era + Enable Door + Start Audit Cycle
    if (!state.fundingGrabbed && rectsOverlap(hero, INVESTOR_RECT)) {
      state.fundingGrabbed = true;
      state.doorFixed = true;
      state.budget = 100;
      state.auditCycleTimer = 0.25;
      td.setEra(THEME_ERAS.PAPER);
      td.setDetailLevel(1);
      ctx.audio.play('investor_saved', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      ctx.narrator.roast('FUNDING AA GAYI! Audit bacha ke EXIT mein bhaag!', {
        duration: 2.2,
        syncHud: true,
      });
    }

    // Beat 3 Tax Audit Guillotine Cycle
    state.auditCycleTimer = (state.auditCycleTimer + dt) % AUDIT_CYCLE_TOTAL_S;
    const cyc = state.auditCycleTimer;
    if (cyc < AUDIT_OPEN_S) {
      state.auditPhase = 'OPEN';
      state.auditBottomT = AUDIT_OPEN_BOTTOM_T;
      state.auditDangerous = false;
    } else if (cyc < AUDIT_OPEN_S + AUDIT_TELEGRAPH_S) {
      state.auditPhase = 'TELEGRAPH';
      state.auditBottomT = 2.0;
      state.auditDangerous = false;
    } else {
      state.auditPhase = 'SLAMMED';
      const u = Math.min(1, (cyc - (AUDIT_OPEN_S + AUDIT_TELEGRAPH_S)) / 0.08);
      state.auditBottomT = 2.0 * (1 - u);
      state.auditDangerous = state.auditBottomT <= 1.15;
    }

    if (state.auditDangerous) {
      const auditBox = {
        x: tx(AUDIT_ZONE_X_T) + 4,
        y: tyFromFloor(state.auditBottomT, AUDIT_H_T) + 4,
        w: tw(AUDIT_ZONE_W_T) - 8,
        h: th(AUDIT_H_T) - 6,
      };
      if (rectsOverlap(hero, auditBox)) {
        ctx.triggerDeath('Final Tax Audit ne pakad liya! ✂💀', 'bonk', {
          reason: 'tax_audit',
        });
        return;
      }
    }
  },

  onExit(ctx) {
    if (!state) return false;
    if (!state.doorFixed) {
      ctx.hero.x = Math.min(ctx.hero.x, tx(27.0));
      ctx.hero.vx = -250;
      ctx.hero.vy = -170;
      ctx.hero.grounded = false;
      if (state.lockedDoorToastCd <= 0) {
        state.lockedDoorToastCd = 1.1;
        ctx.audio.play('wrong', { channel: AUDIO_CHANNELS.SFX });
        ctx.ui.showToast?.('EXIT.png 404! Upar se Angel Investor funding uthao!', 2200);
        ctx.narrator.roast('EXIT.png 404! Pehle Angel Investor uthao!', {
          duration: 1.8,
          syncHud: true,
        });
      }
      return false;
    }
    return true;
  },

  dispose(ctx) {
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  draw(ctx, g) {
    drawBudgetProps(ctx, g);
  },
};
