import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  drawRegistrationMarkTell,
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, rectTiles } = tiles;

// Enforce <= 78% KALESH jump physics budget on every required jump
assertJumpBudget(0.9, 1.1); // Act I: Start -> P1
assertJumpBudget(0.9, 1.1); // Act I: P1 -> P2
assertJumpBudget(0.5, 1.1); // Act I: P2 -> Booth Pad
assertJumpBudget(0.8, 2.8); // Act III: Vault Conveyor -> Exit Ledge (Jump v2.0)

const SPAWN_POS = Object.freeze({
  x: tx(1.0),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

// Act I platforms
const START_FLOOR = Object.freeze({
  id: 'tt_start',
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(2.8),
  h: FLOOR_H,
  type: 'solid',
});

const P1 = Object.freeze({
  id: 'tt_p1',
  ...rectTiles({ x: 3.9, y: 0.9, w: 1.4, h: 0.5 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

const P2 = Object.freeze({
  id: 'tt_p2',
  ...rectTiles({ x: 6.4, y: 1.8, w: 1.4, h: 0.5 }),
  type: 'solid',
  oneWay: true,
  passThrough: true,
});

const BOOTH_PAD = Object.freeze({
  id: 'tt_booth',
  ...rectTiles({ x: 8.9, y: 2.3, w: 2.5, h: 0.55 }),
  type: 'solid',
  customRender: true,
});

const BOOTH_ZONE = Object.freeze(rectTiles({ x: 9.7, y: 2.85, w: 1.4, h: 1.8 }));

// Act II islands at y = 2.3t (jump is locked while Thief paints planks over 3 pits)
const CHASE_ISLAND_1 = Object.freeze({
  id: 'tt_isl1',
  ...rectTiles({ x: 12.8, y: 2.3, w: 1.7, h: 0.55 }),
  type: 'solid',
  customRender: true,
});

const CHASE_ISLAND_2 = Object.freeze({
  id: 'tt_isl2',
  ...rectTiles({ x: 15.9, y: 2.3, w: 1.7, h: 0.55 }),
  type: 'solid',
  customRender: true,
});

const VAULT_ENTRY = Object.freeze({
  id: 'tt_vault_entry',
  ...rectTiles({ x: 19.1, y: 2.3, w: 1.9, h: 0.55 }),
  type: 'solid',
  customRender: true,
});

// Vault floor: leftward conveyor (~2 tiles/s = 64 px/s) before 2.8t gap + 0.8t rise
const VAULT_CONVEYOR = Object.freeze({
  id: 'tt_conveyor',
  ...rectTiles({ x: 20.8, y: 0.4, w: 4.8, h: 0.6 }),
  type: 'solid',
  customRender: true,
});

const EXIT_LEDGE = Object.freeze({
  id: 'tt_exit_ledge',
  ...rectTiles({ x: 28.4, y: 1.2, w: 1.6, h: 0.8 }),
  type: 'solid',
  customRender: true,
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.8, y: 1.2, w: 1.1, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

// Pit definitions across Act II chase (top matches BOOTH_PAD / CHASE_ISLAND top = tyFromFloor(2.3, 0.55))
const CHASE_PLANK_Y = tyFromFloor(2.3, 0.55);
const CHASE_PITS = Object.freeze([
  { idx: 0, x: tx(11.35), y: CHASE_PLANK_Y, w: tw(1.5), h: 18, lifeFrames: 180, lipX: tx(11.15), fastDry: false },
  { idx: 1, x: tx(14.45), y: CHASE_PLANK_Y, w: tw(1.5), h: 18, lifeFrames: 180, lipX: tx(14.25), fastDry: false },
  { idx: 2, x: tx(17.55), y: CHASE_PLANK_Y, w: tw(1.6), h: 18, lifeFrames: 90, lipX: tx(17.35), fastDry: true },
]);

const PIT_SPIKES = Object.freeze([
  {
    x: tx(2.9),
    y: FLOOR_Y + 40,
    w: tw(27.1),
    h: 48,
    type: 'spikes',
    direction: 'up',
    reason: 'chase_pit',
    sound: 'bonk',
  },
]);

const THIEF_SPEED_PX_S = 160; // ~5 tiles/s
const CONVEYOR_PULL_PX_S = 64; // ~2 tiles/s leftward
const THIEF_PAUSE_FRAMES = 45;
const PLANK_DRAW_FRAMES = 30;
const PATCH_NOTES_DURATION = 110;

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('thief_trail', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Booth setup, 2=Stolen Jump chase, 3=Vault Jump v2.0
    jumpStolen: false,
    jumpV2: false,
    patchNotesFrames: -1,
    holdFrames: 0,
    chargingJump: false,
    chargePower: 0.4,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'JUMP: NULL (STOLEN)', hi: 'JUMP CHORI HO GAYA' },
    thief: {
      active: false,
      done: false,
      x: tx(10.8),
      y: tyFromFloor(2.3, PHYSICS.PLAYER_HEIGHT / TILE),
      pitIdx: 0,
      pausing: false,
      pauseFrames: 0,
    },
    planks: CHASE_PITS.map((p) => ({
      idx: p.idx,
      state: 'unlaid', // 'unlaid' -> 'drawing' -> 'solid' -> 'expired'
      drawFrames: 0,
      remainingFrames: p.lifeFrames,
      maxLife: p.lifeFrames,
    })),
    glitchOffset: Math.round((rng() - 0.5) * 4),
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const list = [
    { ...START_FLOOR },
    { ...P1 },
    { ...P2 },
    { ...BOOTH_PAD },
    { ...CHASE_ISLAND_1 },
    { ...CHASE_ISLAND_2 },
    { ...VAULT_ENTRY },
    { ...VAULT_CONVEYOR },
    { ...EXIT_LEDGE },
  ];
  for (let i = 0; i < CHASE_PITS.length; i++) {
    const pl = state.planks[i];
    if (pl.state === 'solid') {
      const def = CHASE_PITS[i];
      list.push({
        id: `tt_plank_${i}`,
        x: def.x,
        y: def.y,
        w: def.w,
        h: def.h,
        type: 'solid',
        oneWay: true,
        passThrough: true,
        customRender: true,
      });
    }
  }
  lvl.platforms = list;
  lvl.hazards = [{ ...PIT_SPIKES[0] }];
  lvl.exit = { ...EXIT_DOOR, disabled: state.act < 3 };
}

const levelThiefTrail = {
  id: 36,
  slot: 36,
  slug: 'thief_trail',
  code: 'LVL 37',
  name: 'STOLEN: JUMP',
  narratorIntro: 'Grab the Jump Upgrade in the booth ahead.',
  narratorShame: 'Overtaking the thief or short-tapping Jump v2.0 ends the same way.',
  narratorZeroDeath: 'Tailed the thief, beat the fast-dry ink, and fully charged Jump v2.0!',
  clearTitle: 'LVL 37 CLEARED — JUMP RECLAIMED!',
  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'ai_ping',
    buttonLabel: 'CLUE? 🤡',
    text: 'In Act II your jump is stolen—stay 0.5-2 tiles BEHIND the Thief so his planks draw before you step (sprint across the 90f FAST DRY plank!). In the Act III vault, HOLD jump >= 15 frames as you run off the conveyor to clear the 2.8-tile gap.',
  },
  roasts: [
    'Overtook the thief. Sure.',
    'Charge it, genius.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    ctx.input?.setJumpLocked?.(false);
    syncPlatforms(ctx);
    ctx.narrator.say(i18n.pick('Step into the JUMP UPGRADE booth.', 'Aage JUMP UPGRADE booth mein jaa.'));
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    ctx.input?.setJumpLocked?.(false);
    syncPlatforms(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  dispose(ctx) {
    ctx.input?.setJumpLocked?.(false);
  },

  update(ctx, dt) {
    if (!state) return;
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }
    if (state.patchNotesFrames >= 0) {
      state.patchNotesFrames += 1;
      if (state.patchNotesFrames >= PATCH_NOTES_DURATION) {
        state.patchNotesFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;

    // Act I -> Act II: reach booth -> Thief steals Jump!
    if (state.act === 1 && rectsOverlap(hero, BOOTH_ZONE)) {
      state.act = 2;
      state.jumpStolen = true;
      state.thief.active = true;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'JUMP: NULL · TAIL HIM', hi: 'JUMP CHORI · PEECHA KAR' };
      ctx.input?.setJumpLocked?.(true);
      ctx.audio?.play?.('tehelka', { volume: 0.9 });
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('JUMP: NULL! Follow the thief across his ink planks!', 'JUMP CHORI! Chor ke pichhe chalke paar kar!')
      );
      syncPlatforms(ctx);
    }

    // Act II Thief AI + ink planks lifecycle
    if (state.thief.active && !state.thief.done) {
      const th = state.thief;
      if (th.pausing) {
        th.pauseFrames += 1;
        const pl = state.planks[th.pitIdx];
        if (pl && pl.state === 'unlaid') {
          pl.state = 'drawing';
          ctx.audio?.playSynthBlip?.(520, 80);
        }
        if (pl && pl.state === 'drawing') {
          pl.drawFrames += 1;
          if (pl.drawFrames >= PLANK_DRAW_FRAMES) {
            pl.state = 'solid';
            ctx.audio?.play?.('card_slap', { volume: 0.75 });
            syncPlatforms(ctx);
          }
        }
        if (th.pauseFrames >= THIEF_PAUSE_FRAMES) {
          th.pausing = false;
          th.pauseFrames = 0;
          th.pitIdx += 1;
        }
      } else {
        th.x += THIEF_SPEED_PX_S * dt;
        const nextPit = CHASE_PITS[th.pitIdx];
        if (nextPit && th.x >= nextPit.lipX) {
          th.x = nextPit.lipX;
          th.pausing = true;
          th.pauseFrames = 0;
        } else if (th.x >= tx(20.6)) {
          th.done = true;
          th.active = false;
        }
      }
    }

    // Count down solid planks (180f normal, 90f FAST DRY final plank)
    let platformsChanged = false;
    for (let i = 0; i < state.planks.length; i++) {
      const pl = state.planks[i];
      if (pl.state === 'solid') {
        pl.remainingFrames -= 1;
        if (pl.remainingFrames <= 0) {
          pl.remainingFrames = 0;
          pl.state = 'expired';
          ctx.audio?.play?.('phys_ink_crack', { volume: 0.6 });
          platformsChanged = true;
        }
      }
    }
    if (platformsChanged) syncPlatforms(ctx);

    // Act II -> Act III: Enter Vault lower conveyor
    const onVaultFloor = hero.grounded && hero.standingPlatform?.id === 'tt_conveyor';
    if (state.act === 2 && hero.x >= tx(20.8) && (onVaultFloor || hero.y >= FLOOR_Y - 64)) {
      state.act = 3;
      state.jumpV2 = true;
      state.patchNotesFrames = 0;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'JUMP v2.0: HOLD CHARGE', hi: 'JUMP v2.0: HOLD KARKE KOOD' };
      ctx.audio?.play?.('marks_ding', { volume: 0.85 });
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('Jump v2.0 installed! Hold JUMP >= 15f to clear the vault gap.', 'Jump v2.0 mila! Koodne ke liye JUMP dabake charge kar!')
      );
      syncPlatforms(ctx);
    }

    // Act III: Leftward conveyor drag while grounded on VAULT_CONVEYOR + Hold-to-Charge Jump v2.0
    if (state.act === 3 && state.jumpV2) {
      if (onVaultFloor) {
        hero.x = Math.max(tx(20.8), hero.x - CONVEYOR_PULL_PX_S * dt);
      }

      if (ctx.input.rawJumpHeld && (hero.grounded || hero.coyoteFrames > 0)) {
        state.chargingJump = true;
        state.holdFrames += 1;
        state.chargePower = Math.min(1.0, Math.max(0.4, 0.4 + 0.02 * state.holdFrames));
      } else if (state.chargingJump && !ctx.input.rawJumpHeld) {
        // Release launches charged Jump v2.0!
        const launchPower = Math.min(1.0, Math.max(0.4, 0.4 + 0.02 * state.holdFrames));
        if (hero.grounded || hero.coyoteFrames > 0) {
          hero.vy = PHYSICS.JUMP_VELOCITY * launchPower;
          hero.grounded = false;
          hero.standingPlatform = null;
          hero.coyoteFrames = 0;
          ctx.audio?.play?.('phys_jump');
        }
        state.chargingJump = false;
        state.holdFrames = 0;
        state.chargePower = 0.4;
      } else if (!ctx.input.rawJumpHeld) {
        state.chargingJump = false;
        state.holdFrames = 0;
        state.chargePower = 0.4;
      }
    }
  },

  onDeath(ctx, { reason }) {
    const hero = ctx.hero;
    const hx = hero ? hero.x + hero.w * 0.5 : 0;
    ctx.input?.setJumpLocked?.(false);

    if (state?.act === 3 || hx >= tx(24.5)) {
      return {
        reason: 'tap_hop_pit',
        soundKey: 'wrong',
        roast: i18n.pick('Charge it, genius.', 'Charge kar, genius.'),
      };
    }

    if (state?.act === 2) {
      let matchedPit = -1;
      for (let i = 0; i < CHASE_PITS.length; i++) {
        if (hx >= CHASE_PITS[i].x - 20 && hx <= CHASE_PITS[i].x + CHASE_PITS[i].w + 24) {
          matchedPit = i;
          break;
        }
      }
      const pl = matchedPit >= 0 ? state.planks[matchedPit] : null;
      if (pl && pl.state === 'expired') {
        return {
          reason: 'plank_expired',
          soundKey: 'faaah',
          roast: i18n.pick('Fast-dry ink vanished under your feet!', 'Fast-dry ink sookh gayi, ustad!'),
        };
      }
      return {
        reason: 'pit_ahead',
        soundKey: 'faaah',
        roast: i18n.pick('Overtook the thief. Sure.', 'Chor se aage nikla? Haan haan.'),
      };
    }

    return {
      reason: reason || 'pit_fall',
      soundKey: 'bonk',
      roast: i18n.pick('Missed a basic Act I jump?', 'Act I ka easy jump bhi chhoot gaya?'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, START_FLOOR.x, START_FLOOR.w);
    drawCh3SpikedPit(g, tx(2.8), tw(27.2), FLOOR_Y + 34, FLOOR_Y + FLOOR_H);
  },

  draw(ctx, g) {
    void ctx;
    // Render BOOTH_PAD, chase islands, vault entry, conveyor, exit ledge
    const drawSlab = (p, fill = CH3_PALETTE.CARD) => {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(p.x + 3, p.y + 3, p.w, p.h);
      g.fillStyle = fill;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.restore();
    };

    drawSlab(BOOTH_PAD, CH3_PALETTE.PLATFORM);
    drawSlab(CHASE_ISLAND_1, CH3_PALETTE.PLATFORM);
    drawSlab(CHASE_ISLAND_2, CH3_PALETTE.PLATFORM);
    drawSlab(VAULT_ENTRY, CH3_PALETTE.PLATFORM);
    drawSlab(EXIT_LEDGE, '#ECFDF5');

    // Vault Leftward Conveyor Strip with scrolling chevrons
    drawSlab(VAULT_CONVEYOR, '#1E1D1A');
    g.save();
    g.beginPath();
    g.rect(VAULT_CONVEYOR.x + 2, VAULT_CONVEYOR.y + 2, VAULT_CONVEYOR.w - 4, VAULT_CONVEYOR.h - 4);
    g.clip();
    g.strokeStyle = CH3_PALETTE.AMBER;
    g.lineWidth = 2;
    const shift = (state.frame * 2) % 20;
    for (let cx = VAULT_CONVEYOR.x - 10; cx < VAULT_CONVEYOR.x + VAULT_CONVEYOR.w + 20; cx += 20) {
      const px = cx - shift;
      const py = VAULT_CONVEYOR.y + VAULT_CONVEYOR.h * 0.5;
      g.beginPath();
      g.moveTo(px + 6, py - 5);
      g.lineTo(px, py);
      g.lineTo(px + 6, py + 5);
      g.stroke();
    }
    g.restore();

    // Draw "JUMP UPGRADE" Booth
    g.save();
    g.fillStyle = state.act === 1 ? '#ECFDF5' : '#EFECE4';
    g.fillRect(BOOTH_ZONE.x, BOOTH_ZONE.y, BOOTH_ZONE.w, BOOTH_ZONE.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(BOOTH_ZONE.x, BOOTH_ZONE.y, BOOTH_ZONE.w, BOOTH_ZONE.h);
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(BOOTH_ZONE.x, BOOTH_ZONE.y - 14, BOOTH_ZONE.w, 14);
    g.fillStyle = CH3_PALETTE.AMBER;
    g.font = '800 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      state.act === 1 ? 'INSTALL 100%' : 'EMPTY BOOTH',
      BOOTH_ZONE.x + BOOTH_ZONE.w * 0.5,
      BOOTH_ZONE.y - 7
    );
    g.restore();

    // Draw Ink Planks & FAST DRY tags
    for (let i = 0; i < CHASE_PITS.length; i++) {
      const def = CHASE_PITS[i];
      const pl = state.planks[i];
      if (pl.state === 'unlaid') {
        g.save();
        g.strokeStyle = 'rgba(17,17,17,0.35)';
        g.setLineDash([4, 4]);
        g.strokeRect(def.x, def.y, def.w, 10);
        g.setLineDash([]);
        if (def.fastDry) {
          g.fillStyle = CH3_PALETTE.RED;
          g.font = '800 8.5px "JetBrains Mono", monospace';
          g.textAlign = 'center';
          g.fillText('FAST DRY', def.x + def.w * 0.5, def.y - 8);
        }
        g.restore();
      } else if (pl.state === 'drawing' || pl.state === 'solid') {
        const frac = pl.state === 'drawing' ? Math.min(1, pl.drawFrames / PLANK_DRAW_FRAMES) : 1;
        const lifeFrac = pl.state === 'solid' ? pl.remainingFrames / pl.maxLife : 1;
        const alpha = lifeFrac < 0.25 ? 0.45 + (pl.remainingFrames % 6) * 0.08 : 1;
        g.save();
        g.globalAlpha = alpha;
        g.fillStyle = def.fastDry ? CH3_PALETTE.RED : CH3_PALETTE.INK;
        g.fillRect(def.x, def.y, def.w * frac, def.h);
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2;
        g.strokeRect(def.x, def.y, def.w * frac, def.h);
        if (def.fastDry && pl.state === 'solid') {
          g.fillStyle = '#FFFFFF';
          g.font = '800 8px "JetBrains Mono", monospace';
          g.textAlign = 'center';
          g.fillText(`${Math.ceil(pl.remainingFrames / 60 * 10) / 10}s`, def.x + def.w * 0.5, def.y + 11);
        }
        g.restore();
      }
    }

    // Draw Thief Glitch Ink Silhouette
    if (state.thief.active && !state.thief.done) {
      const th = state.thief;
      const gx = state.frame % 12 < 6 ? 1 : -1;
      g.save();
      g.fillStyle = 'rgba(240, 68, 56, 0.28)';
      g.fillRect(th.x + gx * 3, th.y + 2, 26, 32);
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(th.x, th.y, 26, 32);
      g.strokeStyle = CH3_PALETTE.RED;
      g.lineWidth = 2;
      g.strokeRect(th.x, th.y, 26, 32);
      // Glowing eye slits
      g.fillStyle = CH3_PALETTE.AMBER;
      g.fillRect(th.x + 14, th.y + 8, 4, 4);
      g.fillRect(th.x + 20, th.y + 8, 4, 4);
      g.fillStyle = CH3_PALETTE.RED;
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('THIEF', th.x + 13, th.y - 6);
      g.restore();
    }

    // Charge Meter over Guddu in Act III
    if (state.act === 3 && state.chargingJump && ctx.hero) {
      const bx = ctx.hero.x - 10;
      const by = ctx.hero.y - 18;
      const bw = 48;
      const bh = 8;
      const pct = (state.chargePower - 0.4) / 0.6;
      const ready = state.holdFrames >= 15;
      g.save();
      g.fillStyle = '#FFFFFF';
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = ready ? CH3_PALETTE.EMERALD : CH3_PALETTE.AMBER;
      g.fillRect(bx + 1, by + 1, (bw - 2) * pct, bh - 2);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.strokeRect(bx, by, bw, bh);
      g.restore();
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text:
        state.act === 1
          ? 'Step inside for FREE Jump Upgrade!'
          : state.act === 2
            ? 'JUMP: NULL! Follow the thief closely!'
            : 'HOLD JUMP >= 15f to charge Jump v2.0!',
      textHi:
        state.act === 1
          ? 'Free Jump Upgrade andar mil raha hai!'
          : state.act === 2
            ? 'JUMP CHORI! Chor ke peeche chal!'
            : 'JUMP dabake rakh (>=15f) — Jump v2.0!',
      accent: state.act === 2 ? CH3_PALETTE.RED : CH3_PALETTE.EMERALD,
    });

    // Top-right HUD Jump Status Indicator (strictly y < 55%)
    const w = 196;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = state.jumpStolen && !state.jumpV2 ? '#E2DDD1' : state.jumpV2 ? '#ECFDF5' : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = state.jumpStolen && !state.jumpV2 ? '#7C7568' : CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const statusText = state.jumpV2
      ? 'JUMP v2.0: CHARGE ⚡'
      : state.jumpStolen
        ? 'JUMP: NULL ❌'
        : 'JUMP v1.0 ✓';
    g.fillText(statusText, x + w * 0.5, y + 16);
    g.font = '800 9px "JetBrains Mono", monospace';
    g.fillText(
      state.jumpV2 ? `HOLD: ${state.holdFrames}f (REQ 15f)` : state.jumpStolen ? 'TAIL THIEF PLANK' : 'UPGRADE AHEAD',
      x + w * 0.5,
      y + 33
    );
    g.restore();

    // Compact 110f Patch Notes banner in Act III (strictly y < 55%)
    if (state.patchNotesFrames >= 0) {
      g.save();
      const px = LOGICAL_WIDTH * 0.5 - 148;
      const py = 122;
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(px + 3, py + 3, 296, 36);
      g.fillStyle = CH3_PALETTE.AMBER;
      g.fillRect(px, py, 296, 36);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(px, py, 296, 36);
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        i18n.pick('PATCH v2.0: HOLD JUMP >= 15f TO CHARGE!', 'PATCH v2.0: JUMP DABAKE CHARGE KAR (>=15f)!'),
        px + 148,
        py + 18
      );
      g.restore();
    }

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBanner.act,
        subtitleEn: state.actBanner.en,
        subtitleHi: state.actBanner.hi,
        frame: state.actBannerFrames,
        y: 66,
      });
    }
  },

  getLevelState() {
    if (!state) return null;
    return {
      act: state.act,
      jumpStolen: state.jumpStolen,
      jumpV2: state.jumpV2,
      holdFrames: state.holdFrames,
      chargePower: Number(state.chargePower.toFixed(2)),
      thiefX: Math.round(state.thief.x),
      thiefDone: state.thief.done,
      planks: state.planks.map((p) => ({
        idx: p.idx,
        state: p.state,
        remainingFrames: p.remainingFrames,
      })),
    };
  },
};

export default levelThiefTrail;
