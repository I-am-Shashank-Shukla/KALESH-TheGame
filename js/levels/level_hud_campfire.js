import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawOvermindBanner } from './chapter3Common.js';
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

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw } = tiles;

// Enforce <= 78% jump physics budget for campfire approach, offering bonk, and shockwave/ambush hops
assertJumpBudget(50 / TILE, 0); // Start -> S_Step
assertJumpBudget(38 / TILE, 0); // S_Step -> Camp Deck
assertJumpBudget(48 / TILE, 0); // Camp Deck -> Offering Card bonk
assertJumpBudget(0, 1.5);       // Upper Corridor hazard hops

const SPAWN_POS = Object.freeze({
  x: tx(1.4),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const START_FLOOR = Object.freeze({
  id: 'hc_start',
  x: tx(0),
  y: FLOOR_Y,
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const APPROACH_STEP = Object.freeze({
  id: 'hc_step',
  x: tx(3.8),
  y: 394,
  w: tw(2.2),
  h: 18,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const CAMP_DECK = Object.freeze({
  id: 'hc_camp_deck',
  x: tx(6.0),
  y: 356,
  w: tw(17.8), // 192..761.6px
  h: 24,
  type: 'solid',
  customRender: true,
});

const RIGHT_WALL = Object.freeze({
  id: 'hc_wall_r',
  x: tx(27.2),
  y: 120,
  w: tw(2.8),
  h: FLOOR_Y - 120,
  type: 'solid',
  customRender: true,
});

const UPPER_CORRIDOR = Object.freeze({
  id: 'hc_upper',
  x: tx(0.8),
  y: 148,
  w: tw(23.2), // 25.6..768px -> meets Lift cleanly at 768
  h: 18,
  type: 'solid',
  customRender: true,
});

const LIFT_X = tx(24.0);
const LIFT_W = tw(3.15);
const LIFT_START_Y = 356;
const LIFT_TOP_Y = 148;

const EXIT_DOOR = Object.freeze({
  x: tx(1.5),
  y: UPPER_CORRIDOR.y - 62,
  w: 42,
  h: 62,
  fake: false,
  hidden: false,
  disabled: false,
});

// All 4 Offering Cards sit strictly inside top 55% of 540px Canvas (y = 228..274 <= 297px)
const CARDS = Object.freeze([
  { id: 'sound', x: 206, y: 228, w: 96, h: 46, icon: '🔊', en: 'SOUND', hi: 'AAWAZ' },
  { id: 'pause', x: 332, y: 228, w: 96, h: 46, icon: '⏸', en: 'PAUSE', hi: 'PAUSE' },
  { id: 'clue', x: 458, y: 228, w: 96, h: 46, icon: '?', en: 'CLUE', hi: 'CLUE' },
  { id: 'restart', x: 584, y: 228, w: 108, h: 46, icon: '↺', en: 'RESTART', hi: 'RESTART', isTrap: true },
]);

let persistentState = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('hud_campfire', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Burn Offering, 2=Fake Free Restart Fuel, 3=Upper Corridor Memories
    burned: { sound: false, pause: false, clue: false, restart: false },
    fuelCount: 0,
    liftUnlocked: false,
    liftY: LIFT_START_Y,
    liftDy: 0,
    liftRiding: false,
    respawnDelayFrames: 14,
    restartPenaltyShown: false,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'FREE FUEL? CAREFUL.', hi: 'FREE FUEL? SOCH LE.' },
    seedSpark: rng(),
  };
}

function getLiftPlat() {
  return {
    id: 'hc_lift',
    x: LIFT_X,
    y: persistentState.liftY,
    w: LIFT_W,
    h: 18,
    dy: persistentState.liftDy,
    dx: 0,
    type: 'solid',
    oneWay: true,
    passThrough: true,
    customRender: true,
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  lvl.platforms = [
    { ...START_FLOOR },
    { ...APPROACH_STEP },
    { ...CAMP_DECK },
    { ...RIGHT_WALL },
    { ...UPPER_CORRIDOR },
    getLiftPlat(),
  ];
  lvl.hazards = [];
  lvl.exit = { ...EXIT_DOOR, disabled: persistentState.act < 3 };
}

function burnCard(ctx, cardId) {
  if (!persistentState || persistentState.burned[cardId]) return false;
  persistentState.burned[cardId] = true;
  persistentState.fuelCount += 1;
  ctx.hud?.setBurnedHudControls?.({ [cardId]: true });
  ctx.audio?.play?.('dhol_roll_hit', { volume: 0.85 });
  ctx.audio?.playSynthNoise?.(1400, 140);

  if (cardId === 'restart') {
    persistentState.respawnDelayFrames = 180; // Secret 3s (180-frame) respawn penalty for rest of level!
    persistentState.restartPenaltyShown = true;
    ctx.narrator.say(
      i18n.pick('Free fuel. Nothing is free. (+3s Respawn)', 'Free fuel? Kuch free nahi hota. (+3s Respawn)')
    );
  } else if (persistentState.act === 1) {
    persistentState.act = 2;
    persistentState.actBannerFrames = 0;
    persistentState.actBanner = { act: 'ACT II', en: 'FREE FUEL TRAP READY', hi: 'FREE FUEL JAAL' };
    playActBannerAudio(ctx.audio);
    ctx.narrator.say(
      i18n.pick('Burn 1 more button to fuel the lift. Avoid "FREE FUEL"!', 'Lift ke liye 1 aur jala — FREE FUEL se bachke!')
    );
  }

  if (persistentState.fuelCount >= 2 && !persistentState.liftUnlocked) {
    persistentState.liftUnlocked = true;
    ctx.audio?.play?.('marks_ding', { volume: 0.9 });
    if (!persistentState.burned.restart) {
      ctx.narrator.say(
        i18n.pick('Lift fueled! Ride up on the right.', 'Lift chalu ho gayi! Right se upar chadh!')
      );
    }
  }
  return true;
}

const levelHudCampfire = {
  id: 39,
  slot: 39,
  slug: 'hud_campfire',
  code: 'LVL 40',
  name: 'BURN THE HUD',
  narratorIntro: 'Burn any 2 HUD cards to power the campfire lift.',
  narratorShame: 'Everything you threw into the fire was waiting upstairs.',
  narratorZeroDeath: 'Sacrificed two buttons, skipped the free trap, and dodged their ghosts!',
  clearTitle: 'LVL 40 CLEARED — ASHES & MEMORIES!',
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
    text: 'Burn any TWO of SOUND, PAUSE, or CLUE (by tapping them or jumping beneath them) to unlock the right-side lift. NEVER burn RESTART (it adds a 3s respawn penalty)! Upstairs, jump the sound wave, cross Pause bars when open, and dodge the falling Clue block.',
  },
  roasts: [
    'You burned it. It remembers.',
    'Free fuel. Nothing is free.',
  ],

  getRespawnDelayFrames() {
    return persistentState?.respawnDelayFrames || 14;
  },

  init(ctx) {
    persistentState = createState(ctx.attempt);
    ctx.hud?.setBurnedHudControls?.({ sound: false, pause: false, clue: false, restart: false });
    syncPlatforms(ctx);
    ctx.narrator.say(
      i18n.pick('Tap or jump-bonk any 2 HUD cards over the campfire.', 'Campfire ke upar koi 2 HUD buttons jala!')
    );
  },

  onRespawn(ctx) {
    if (!persistentState) {
      persistentState = createState(ctx.attempt);
    }
    // Burned HUD sacrifices and the 180f RESTART penalty persist for the rest of the level!
    persistentState.attempt = ctx.attempt;
    persistentState.liftY = LIFT_START_Y;
    persistentState.liftDy = 0;
    persistentState.liftRiding = false;
    ctx.hud?.setBurnedHudControls?.(persistentState.burned);
    syncPlatforms(ctx);
    ctx.hero.x = tx(7.0);
    ctx.hero.y = CAMP_DECK.y - PHYSICS.PLAYER_HEIGHT;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  dispose(ctx) {
    ctx.hud?.setBurnedHudControls?.({ sound: false, pause: false, clue: false, restart: false });
  },

  onPointerDown(ctx, coords) {
    if (!persistentState || !coords) return;
    // All cards strictly inside top 55% (< 297px)
    for (const c of CARDS) {
      if (
        !persistentState.burned[c.id] &&
        coords.x >= c.x &&
        coords.x <= c.x + c.w &&
        coords.y >= c.y &&
        coords.y <= c.y + c.h
      ) {
        burnCard(ctx, c.id);
        return;
      }
    }
  },

  update(ctx, dt) {
    if (!persistentState) return;
    persistentState.frame += 1;
    persistentState.liftDy = 0;

    if (persistentState.actBannerFrames >= 0) {
      persistentState.actBannerFrames += 1;
      if (persistentState.actBannerFrames >= ACT_BANNER_FRAMES) {
        persistentState.actBannerFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;

    // Keyboard / mobile jump-bonk trigger under any Offering Card (100% mouse-optional)
    for (const c of CARDS) {
      if (!persistentState.burned[c.id] && rectsOverlap(hero, c)) {
        burnCard(ctx, c.id);
      }
    }

    // Lift carriage once fueled (>= 2 burned) and hero is cleanly standing atop Lift
    if (persistentState.liftUnlocked) {
      const heroOnLift =
        hero.grounded && hero.standingPlatform?.id === 'hc_lift' && hero.x >= LIFT_X - 4;
      if (heroOnLift || persistentState.liftRiding) {
        persistentState.liftRiding = true;
        if (persistentState.liftY > LIFT_TOP_Y) {
          const prevY = persistentState.liftY;
          persistentState.liftY = Math.max(LIFT_TOP_Y, persistentState.liftY - 155 * dt);
          persistentState.liftDy = persistentState.liftY - prevY;
        }
      }
    }

    // Sync lift position & carry delta before stepPlayerPhysics runs
    const lvl = ctx.world?.level;
    if (lvl) {
      const liftEntry = lvl.platforms.find((p) => p.id === 'hc_lift');
      if (liftEntry) {
        liftEntry.y = persistentState.liftY;
        liftEntry.dy = persistentState.liftDy;
      }
    }

    // Enter Act III upper corridor (either atop Lift or onto UPPER_CORRIDOR)
    if (persistentState.act < 3 && hero.y + hero.h <= LIFT_TOP_Y + 6 && hero.x <= tx(27.2)) {
      persistentState.act = 3;
      persistentState.actBannerFrames = 0;
      persistentState.actBanner = { act: 'ACT III', en: 'IT REMEMBERS YOUR SACRIFICE', hi: 'JALA DIYA? YAAD HAI USKO' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('You burned it. It remembers.', 'Jala diya? Yaad hai usko.')
      );
      syncPlatforms(ctx);
    }

    // Act III Telegraphed Corridor Hazards matching each burned HUD card
    if (persistentState.act >= 3 && hero.y <= UPPER_CORRIDOR.y + 8) {
      const f = persistentState.frame;

      // 1. SOUND -> expanding shockwave ring every 4s (240f), 60f telegraph at 180..239
      if (persistentState.burned.sound) {
        const mod = f % 240;
        if (mod === 180) ctx.audio?.playSynthBlip?.(680, 120);
        if (mod < 54) {
          const r = 10 + (mod / 54) * 52;
          const sx = tx(16.8);
          const sy = UPPER_CORRIDOR.y;
          const box = { x: sx - r, y: sy - 22, w: r * 2, h: 22 };
          if (hero.y + hero.h > UPPER_CORRIDOR.y - 20 && rectsOverlap(hero, box)) {
            ctx.triggerDeath(
              i18n.pick('You burned SOUND. It remembers.', 'SOUND jala diya? Yaad hai usko.'),
              'wrong',
              { reason: persistentState.burned.restart ? 'slow_respawn' : 'shockwave_hit', cause: 'spike' }
            );
            return;
          }
        }
      }

      // 2. PAUSE -> twin vertical pause bars clamp every 3s (180f), 60f warn [75..134], active [135..179]
      if (persistentState.burned.pause) {
        const mod = f % 180;
        if (mod === 75) ctx.audio?.playSynthBlip?.(540, 100);
        if (mod >= 135) {
          const clampBox = { x: tx(11.0), y: UPPER_CORRIDOR.y - 84, w: 34, h: 84 };
          if (rectsOverlap(hero, clampBox)) {
            ctx.triggerDeath(
              i18n.pick('You burned PAUSE. Now it stops you.', 'PAUSE jala diya? Ab yeh tujhe rokega.'),
              'stamp_thud',
              { reason: persistentState.burned.restart ? 'slow_respawn' : 'clamp_hit', cause: 'crusher' }
            );
            return;
          }
        }
      }

      // 3. CLUE -> ambushing ? block dropping from above every 3s (180f), 60f warn [60..119], drop [120..158]
      if (persistentState.burned.clue) {
        const mod = f % 180;
        if (mod === 60) ctx.audio?.playSynthBlip?.(760, 100);
        if (mod >= 120 && mod <= 158) {
          const dropY = UPPER_CORRIDOR.y - 34;
          const clueBox = { x: tx(6.0), y: dropY, w: 34, h: 34 };
          if (rectsOverlap(hero, clueBox)) {
            ctx.triggerDeath(
              i18n.pick('You burned CLUE. Surprise!', 'CLUE jala diya? Le surprise!'),
              'bonk',
              { reason: persistentState.burned.restart ? 'slow_respawn' : 'ambush_hit', cause: 'crusher' }
            );
            return;
          }
        }
      }
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (persistentState?.burned?.restart && reason === 'slow_respawn') {
      return {
        reason: 'slow_respawn',
        soundKey: 'emotional_damage',
        roast: i18n.pick('Free fuel. Nothing is free.', 'Free fuel? Kuch free nahi hota.'),
      };
    }
    return {
      reason: reason || 'shockwave_hit',
      soundKey: 'wrong',
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, START_FLOOR.x, START_FLOOR.w);

    // Animated Paper-Ink Campfire hearth in center of lower deck
    const fx = 440;
    const fy = CAMP_DECK.y;
    const pulse = (persistentState.frame % 16) < 8 ? 1 : -1;
    g.save();
    g.fillStyle = '#451A03';
    g.fillRect(fx - 28, fy - 10, 56, 10);
    g.fillStyle = CH3_PALETTE.RED;
    g.beginPath();
    g.moveTo(fx - 22, fy - 10);
    g.lineTo(fx - 8, fy - 34 + pulse * 3);
    g.lineTo(fx, fy - 18);
    g.lineTo(fx + 10, fy - 38 - pulse * 3);
    g.lineTo(fx + 22, fy - 10);
    g.closePath();
    g.fill();
    g.fillStyle = CH3_PALETTE.AMBER;
    g.beginPath();
    g.moveTo(fx - 12, fy - 10);
    g.lineTo(fx, fy - 28 + pulse * 2);
    g.lineTo(fx + 12, fy - 10);
    g.closePath();
    g.fill();
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    const drawSlab = (r, fill = CH3_PALETTE.PLATFORM) => {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(r.x + 3, r.y + 3, r.w, r.h);
      g.fillStyle = fill;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.restore();
    };

    drawSlab(APPROACH_STEP, CH3_PALETTE.CARD);
    drawSlab(CAMP_DECK, CH3_PALETTE.PLATFORM);
    drawSlab(RIGHT_WALL, CH3_PALETTE.INK);
    drawSlab(UPPER_CORRIDOR, CH3_PALETTE.PLATFORM);

    // Draw Lift Pad + Guide Rail
    g.save();
    g.strokeStyle = 'rgba(17,17,17,0.35)';
    g.setLineDash([4, 4]);
    g.strokeRect(LIFT_X + 4, LIFT_TOP_Y, LIFT_W - 8, LIFT_START_Y - LIFT_TOP_Y);
    g.setLineDash([]);
    g.restore();
    drawSlab(getLiftPlat(), persistentState.liftUnlocked ? '#ECFDF5' : '#D8D1C2');
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(
      persistentState.liftUnlocked ? 'LIFT ▲ READY' : `FUEL ${persistentState.fuelCount}/2`,
      LIFT_X + LIFT_W * 0.5,
      persistentState.liftY + 12
    );
    g.restore();

    // Draw 4 Offering Cards in Top 55% (clickable OR jump-bonkable)
    for (const c of CARDS) {
      const dead = persistentState.burned[c.id];
      const highlightTrap = c.isTrap && persistentState.act >= 2;
      g.save();
      g.globalAlpha = dead ? 0.35 : 1;
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(c.x + 3, c.y + 3, c.w, c.h);
      g.fillStyle = dead ? '#D8D1C2' : highlightTrap ? CH3_PALETTE.AMBER : CH3_PALETTE.CARD;
      g.fillRect(c.x, c.y, c.w, c.h);
      g.strokeStyle = c.isTrap ? CH3_PALETTE.RED : CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(c.x, c.y, c.w, c.h);
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 10.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${c.icon} ${i18n.pick(c.en, c.hi)}`, c.x + c.w * 0.5, c.y + (c.isTrap ? 16 : 23));
      if (c.isTrap) {
        g.fillStyle = CH3_PALETTE.RED;
        g.font = '800 7.5px "JetBrains Mono", monospace';
        g.fillText(dead ? 'PENALTY +3s!' : 'FREE FUEL — SAFE', c.x + c.w * 0.5, c.y + 34);
      }
      g.restore();
    }

    // Draw Act III Telegraphed & Active Sacrificed-HUD Hazards
    if (persistentState.act >= 3) {
      const f = persistentState.frame;
      if (persistentState.burned.sound) {
        const mod = f % 240;
        const sx = tx(16.8);
        const sy = UPPER_CORRIDOR.y;
        if (mod >= 180) {
          drawRegistrationMarkTell(g, {
            x: sx - 40,
            y: sy - 28,
            w: 80,
            h: 28,
            frame: mod - 180,
            totalFrames: REG_TELL_FRAMES,
            label: 'SOUND WAVE!',
          });
        }
        if (mod < 54) {
          const r = 10 + (mod / 54) * 52;
          g.save();
          g.strokeStyle = CH3_PALETTE.RED;
          g.lineWidth = 4;
          g.beginPath();
          g.arc(sx, sy, r, Math.PI, 0);
          g.stroke();
          g.restore();
        }
      }

      if (persistentState.burned.pause) {
        const mod = f % 180;
        const px = tx(11.0);
        if (mod >= 75 && mod < 135) {
          drawRegistrationMarkTell(g, {
            x: px,
            y: UPPER_CORRIDOR.y - 84,
            w: 34,
            h: 84,
            frame: mod - 75,
            totalFrames: REG_TELL_FRAMES,
            label: 'PAUSE ||',
          });
        }
        if (mod >= 135) {
          g.save();
          g.fillStyle = CH3_PALETTE.RED;
          g.fillRect(px + 2, UPPER_CORRIDOR.y - 84, 11, 84);
          g.fillRect(px + 21, UPPER_CORRIDOR.y - 84, 11, 84);
          g.strokeStyle = CH3_PALETTE.INK;
          g.lineWidth = 2;
          g.strokeRect(px + 2, UPPER_CORRIDOR.y - 84, 11, 84);
          g.strokeRect(px + 21, UPPER_CORRIDOR.y - 84, 11, 84);
          g.restore();
        }
      }

      if (persistentState.burned.clue) {
        const mod = f % 180;
        const cx = tx(6.0);
        if (mod >= 60 && mod < 120) {
          drawRegistrationMarkTell(g, {
            x: cx,
            y: UPPER_CORRIDOR.y - 38,
            w: 34,
            h: 38,
            frame: mod - 60,
            totalFrames: REG_TELL_FRAMES,
            label: 'CLUE DROP!',
          });
        }
        if (mod >= 120 && mod <= 158) {
          g.save();
          g.fillStyle = CH3_PALETTE.AMBER;
          g.fillRect(cx, UPPER_CORRIDOR.y - 34, 34, 34);
          g.strokeStyle = CH3_PALETTE.INK;
          g.lineWidth = 2.5;
          g.strokeRect(cx, UPPER_CORRIDOR.y - 34, 34, 34);
          g.fillStyle = CH3_PALETTE.INK;
          g.font = '800 18px "JetBrains Mono", monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('?', cx + 17, UPPER_CORRIDOR.y - 17);
          g.restore();
        }
      }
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
        persistentState.act < 3
          ? 'Burn any 2 buttons to power the lift.'
          : 'You burned it. It remembers.',
      textHi:
        persistentState.act < 3
          ? 'Lift chalu karne ke liye 2 buttons jala.'
          : 'Jala diya? Yaad hai usko.',
      accent: persistentState.burned.restart ? CH3_PALETTE.RED : CH3_PALETTE.AMBER,
    });

    // Top-right Campfire Fuel / Penalty Status (strictly y < 55%)
    const w = 196;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = persistentState.burned.restart ? '#FEF2F2' : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`🔥 FUEL: ${persistentState.fuelCount}/2`, x + w * 0.5, y + 15);
    g.font = '800 9px "JetBrains Mono", monospace';
    g.fillStyle = persistentState.burned.restart ? CH3_PALETTE.RED : CH3_PALETTE.MUTED;
    g.fillText(
      persistentState.burned.restart ? 'RESPAWN PENALTY: 180f' : 'TAP OR JUMP TO BURN',
      x + w * 0.5,
      y + 32
    );
    g.restore();

    if (persistentState.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: persistentState.actBanner.act,
        subtitleEn: persistentState.actBanner.en,
        subtitleHi: persistentState.actBanner.hi,
        frame: persistentState.actBannerFrames,
        y: 66,
      });
    }
  },

  getLevelState() {
    if (!persistentState) return null;
    return {
      act: persistentState.act,
      burned: { ...persistentState.burned },
      fuelCount: persistentState.fuelCount,
      liftUnlocked: persistentState.liftUnlocked,
      liftY: Math.round(persistentState.liftY),
      respawnDelayFrames: persistentState.respawnDelayFrames,
    };
  },
};

export default levelHudCampfire;
