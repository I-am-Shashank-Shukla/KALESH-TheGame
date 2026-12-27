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

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, rectTiles } = tiles;

// Drone hop along flat floor is trivially inside KALESH physics jump budget
assertJumpBudget(0, 1.5);

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const MAIN_FLOOR = Object.freeze({
  id: 'tm_floor',
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
});

// 3 Blue vertical saws on fixed W-frame period (150 W-frames, staggered 25, 75, 125)
const SAWS_DEF = Object.freeze([
  { id: 0, x: tx(6.0), w: 28, h: 28, phaseOffset: 25 },
  { id: 1, x: tx(9.8), w: 28, h: 28, phaseOffset: 75 },
  { id: 2, x: tx(13.6), w: 28, h: 28, phaseOffset: 125 },
]);

const W_SAW_PERIOD = 150;
const GATE_W_REQUIRED = 90;
const DRONE_CYCLE_FRAMES = 300;
const DRONE_SPEED_PX_S = 80; // 2.5 tiles/s real simulation time

const ACT3_GATE = Object.freeze({
  id: 'tm_gate',
  ...rectTiles({ x: 26.8, y: 0, w: 0.9, h: 4.5 }),
  type: 'solid',
  customRender: true,
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.4, y: 0, w: 1.2, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('time_moves', attempt));
  return {
    attempt,
    realFrames: 0,
    worldFrames: 0,
    timeMoving: false,
    act: 1, // 1=Blue W-Saws, 2=Green Real-Time Drone, 3=W-Gate + Periodic Drone
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'STILLNESS IS UNSAFE', hi: 'RUKNA MANA HAI' },
    act3StartW: 0,
    gateChargeW: 0,
    gateOpen: false,
    // Green drone runs strictly on real simulation frames (2.5t/s = 80 px/s, hits grounded targets)
    drone: {
      active: false,
      x: tx(24.0),
      y: FLOOR_Y - 26,
      w: 28,
      h: 24,
      dir: -1,
      warnFrames: -1,
      warnBlipPlayed: false,
      cycleTimer: 0,
    },
    seedDot: rng(),
  };
}

function getSawY(phaseOffset) {
  const phase = (state.worldFrames + phaseOffset) % W_SAW_PERIOD;
  // Open (high) around middle of period, lethal down at floor level near phase 0
  const lift = 0.5 - 0.5 * Math.cos((2 * Math.PI * phase) / W_SAW_PERIOD);
  // Bottom edge goes from FLOOR_Y (lift=0) up to FLOOR_Y - 84 (lift=1)
  return FLOOR_Y - 28 - lift * 84;
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const plats = [{ ...MAIN_FLOOR }];
  if (!state.gateOpen) {
    plats.push({ ...ACT3_GATE });
  }
  lvl.platforms = plats;
  lvl.hazards = [];
  lvl.exit = { ...EXIT_DOOR, disabled: !state.gateOpen };
}

const levelTimeMoves = {
  id: 37,
  slot: 37,
  slug: 'time_moves',
  code: 'LVL 38',
  name: 'TIME MOVES WHEN YOU DO',
  narratorIntro: 'Blue saws tick only while you move. Stop to read.',
  narratorShame: 'Panicked into the blue saws — or waited idle in the green drone lane.',
  narratorZeroDeath: 'Froze time on the saws, hopped the drone, and charged the gate!',
  clearTitle: 'LVL 38 CLEARED — TIME OUTWITTED!',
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
    text: 'Wait still to freeze blue saws and shuffle-step carefully to pass them. Once the green drone enters (Act II & III), stopping is fatal—jump over it! In Act III, shuffle in the 2-tile pocket until the Blue Gate charges 90 moving W-frames.',
  },
  roasts: [
    'Time moves when you panic.',
    "Stillness isn't safe here.",
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.narrator.say(i18n.pick('Stop to freeze blue saws. Walk to turn time.', 'Ruk jaa toh aari ruk jaati hai.'));
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  update(ctx, dt) {
    if (!state) return;
    state.realFrames += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;

    // World Clock W advances strictly while hero is moving horizontally or airborne!
    const moving = Math.abs(hero.vx) > 2 || !hero.grounded;
    state.timeMoving = moving;
    if (moving) {
      state.worldFrames += 1;
    }

    // Evaluate Act I Blue Saws collision (always synchronized with W)
    for (const s of SAWS_DEF) {
      const sy = getSawY(s.phaseOffset);
      const box = { x: s.x + 4, y: sy + 4, w: s.w - 8, h: s.h - 8 };
      if (rectsOverlap(hero, box)) {
        ctx.triggerDeath(
          i18n.pick('Time moves when you panic.', 'Bhaagna mat, waqt bhi bhaagta hai.'),
          'saw_gasp',
          { reason: 'blue_saw_move', cause: 'spike' }
        );
        return;
      }
    }

    // Act I -> Act II when passing the 3rd blue saw (x >= 15.2t)
    if (state.act === 1 && hero.x >= tx(15.2)) {
      state.act = 2;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'DRONE IGNORES YOUR CLOCK', hi: 'GREEN DRONE NAHI RUKTA' };
      playActBannerAudio(ctx.audio);
      state.drone.active = true;
      state.drone.x = tx(23.5);
      state.drone.dir = -1;
      state.drone.warnFrames = -1;
      ctx.narrator.say(
        i18n.pick('The green drone runs in REAL TIME — hop it!', 'Green drone asli time mein chal raha hai — kood!')
      );
    }

    // Act II -> Act III when entering the Blue Gate charge zone (x >= 21.5t)
    if (state.act === 2 && hero.x >= tx(21.5)) {
      state.act = 3;
      state.act3StartW = state.worldFrames;
      state.gateChargeW = 0;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'SHUFFLE TO OPEN GATE', hi: 'HIL KE BLUE GATE KHOL' };
      playActBannerAudio(ctx.audio);
      // Configure periodic Act III drone wave (every 300 real frames with 60f telegraph)
      state.drone.active = false;
      state.drone.cycleTimer = 180; // First Act III wave warns cleanly at 240, enters at 300
      state.drone.warnFrames = -1;
      state.drone.warnBlipPlayed = false;
      ctx.narrator.say(
        i18n.pick('Charge 90 W-frames to open the gate — watch for the drone!', '90 W-frames chal ke gate khol — drone se bach!')
      );
    }

    // Act III Blue Gate opens strictly via moving W-frames
    if (state.act === 3 && !state.gateOpen) {
      state.gateChargeW = Math.min(GATE_W_REQUIRED, state.worldFrames - state.act3StartW);
      if (state.gateChargeW >= GATE_W_REQUIRED) {
        state.gateOpen = true;
        ctx.audio?.play?.('marks_ding', { volume: 0.9 });
        ctx.narrator.say(i18n.pick('Blue Gate unlocked! Sprint out!', 'Gate khul gaya! Bhaag!'));
        syncPlatforms(ctx);
      }
    }

    // Real-time Time-Immune Green Drone logic (Act II patrol & Act III periodic 300f wave)
    const d = state.drone;
    if (state.act === 2) {
      d.x += d.dir * DRONE_SPEED_PX_S * dt;
      if (d.x <= tx(14.6)) {
        d.x = tx(14.6);
        d.dir = 1;
      } else if (d.x >= tx(26.2)) {
        d.x = tx(26.2);
        d.dir = -1;
      }
    } else if (state.act === 3) {
      d.cycleTimer = (d.cycleTimer + 1) % DRONE_CYCLE_FRAMES;
      if (!d.active) {
        if (d.cycleTimer >= DRONE_CYCLE_FRAMES - REG_TELL_FRAMES) {
          d.warnFrames = d.cycleTimer - (DRONE_CYCLE_FRAMES - REG_TELL_FRAMES);
          if (!d.warnBlipPlayed) {
            d.warnBlipPlayed = true;
            ctx.audio?.playSynthBlip?.(660, 120);
          }
        } else {
          d.warnFrames = -1;
        }
        if (d.cycleTimer === 0) {
          d.active = true;
          d.x = tx(26.2);
          d.dir = -1;
          d.warnFrames = -1;
          d.warnBlipPlayed = false;
        }
      } else {
        d.x += d.dir * DRONE_SPEED_PX_S * dt;
        if (d.x <= tx(19.6)) {
          d.active = false;
        }
      }
    }

    // Drone hits grounded / low-jumping targets cleanly
    if (d.active) {
      const heroFeet = hero.y + hero.h;
      const droneBox = { x: d.x + 3, y: d.y + 4, w: d.w - 6, h: d.h - 4 };
      if (heroFeet > FLOOR_Y - 26 && rectsOverlap(hero, droneBox)) {
        ctx.triggerDeath(
          i18n.pick("Stillness isn't safe here.", 'Ruk jaana yahan safe nahi.'),
          'faaah',
          { reason: 'green_drone_idle', cause: 'crusher' }
        );
      }
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    return {
      reason: reason || 'blue_saw_move',
      soundKey: reason === 'green_drone_idle' ? 'faaah' : 'saw_gasp',
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, MAIN_FLOOR.x, MAIN_FLOOR.w);

    // Shuffle pocket floor marker in Act III
    g.save();
    g.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    g.lineWidth = 2;
    g.setLineDash([5, 4]);
    g.strokeRect(tx(21.8), FLOOR_Y - 10, tw(3.2), 10);
    g.setLineDash([]);
    g.fillStyle = CH3_PALETTE.MUTED;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(i18n.pick('SHUFFLE ZONE (CHARGES W)', 'SHUFFLE KARKE W CHARGE KAR'), tx(23.4), FLOOR_Y - 16);
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    // Draw 3 Blue W-frame Saws + vertical track rail
    for (const s of SAWS_DEF) {
      const sy = getSawY(s.phaseOffset);
      g.save();
      g.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(s.x + s.w * 0.5, FLOOR_Y - 115);
      g.lineTo(s.x + s.w * 0.5, FLOOR_Y);
      g.stroke();

      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(s.x + 2, sy + 2, s.w, s.h);
      g.fillStyle = CH3_PALETTE.BLUE;
      g.fillRect(s.x, sy, s.w, s.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(s.x, sy, s.w, s.h);
      // Center hub dot
      g.fillStyle = '#FFFFFF';
      g.fillRect(s.x + s.w * 0.5 - 3, sy + s.h * 0.5 - 3, 6, 6);
      g.restore();
    }

    // Draw Act III Blue Gate & progress bar above it
    if (!state.gateOpen) {
      g.save();
      g.fillStyle = '#1E3A8A';
      g.fillRect(ACT3_GATE.x, ACT3_GATE.y, ACT3_GATE.w, ACT3_GATE.h);
      g.strokeStyle = CH3_PALETTE.BLUE;
      g.lineWidth = 3;
      g.strokeRect(ACT3_GATE.x, ACT3_GATE.y, ACT3_GATE.w, ACT3_GATE.h);

      // Gate charge progress bar
      const bx = ACT3_GATE.x - 24;
      const by = ACT3_GATE.y - 22;
      const bw = 76;
      const bh = 12;
      const frac = Math.min(1, state.gateChargeW / GATE_W_REQUIRED);
      g.fillStyle = CH3_PALETTE.CARD;
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = CH3_PALETTE.BLUE;
      g.fillRect(bx + 2, by + 2, (bw - 4) * frac, bh - 4);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.strokeRect(bx, by, bw, bh);
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`${state.gateChargeW}/${GATE_W_REQUIRED} W`, bx + bw * 0.5, by - 6);
      g.restore();
    }

    // Draw Real-Time Green Drone
    if (state.drone.active) {
      const d = state.drone;
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(d.x + 2, d.y + 2, d.w, d.h);
      g.fillStyle = CH3_PALETTE.EMERALD;
      g.fillRect(d.x, d.y, d.w, d.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(d.x, d.y, d.w, d.h);
      g.fillStyle = '#FFFFFF';
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('REAL', d.x + d.w * 0.5, d.y - 5);
      g.restore();
    }

    // Act III 60-frame Warning Arrow for incoming Drone
    if (state.act === 3 && state.drone.warnFrames >= 0) {
      drawRegistrationMarkTell(g, {
        x: tx(25.6),
        y: FLOOR_Y - 34,
        w: 36,
        h: 32,
        frame: state.drone.warnFrames,
        totalFrames: REG_TELL_FRAMES,
        alertColor: CH3_PALETTE.EMERALD_DARK,
        label: '◀ DRONE!',
      });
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
          ? 'Stop to freeze time. Rush at your own risk.'
          : state.act === 2
            ? 'Standing still? Green Drone loves statues.'
            : 'Charge Blue Gate 90 W-frames without getting zapped!',
      textHi:
        state.act === 1
          ? 'Rukne se waqt rukta hai. Bhaag ke dekh!'
          : state.act === 2
            ? 'Statue ban gaya? Green Drone aa raha hai!'
            : '90 W-frames chal ke gate khol — drone bacha ke!',
      accent: state.act >= 2 ? CH3_PALETTE.EMERALD : CH3_PALETTE.BLUE,
    });

    // Top-right Hourglass World Clock W Pill (strictly y < 55%)
    const w = 186;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = state.timeMoving ? '#E0F2FE' : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`⏳ W: ${state.worldFrames}`, x + w * 0.5, y + 16);
    g.font = '800 9px "JetBrains Mono", monospace';
    g.fillStyle = state.timeMoving ? '#0369A1' : CH3_PALETTE.MUTED;
    g.fillText(
      state.timeMoving ? 'CLOCK RUNNING ▶' : 'CLOCK FROZEN ⏸',
      x + w * 0.5,
      y + 33
    );
    g.restore();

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
      realFrames: state.realFrames,
      worldFrames: state.worldFrames,
      timeMoving: state.timeMoving,
      gateChargeW: state.gateChargeW,
      gateOpen: state.gateOpen,
      drone: {
        active: state.drone.active,
        x: Math.round(state.drone.x),
        warnFrames: state.drone.warnFrames,
      },
    };
  },
};

export default levelTimeMoves;
