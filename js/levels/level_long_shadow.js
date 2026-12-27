import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, rectTiles } = tiles;

// Enforce <= 78% jump physics budget on Act III 2.0t stone climb & final valid 1.6t gap
assertJumpBudget(2.0, 0.4); // Floor -> 2.0t Stone Block
assertJumpBudget(0, 1.6);   // Pit 3 sprint hop into Exit

const SPAWN_POS = Object.freeze({
  x: tx(2.6),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

// Section floors across 30t canvas
const FLOOR_1 = Object.freeze({ id: 'ls_fl1', x: tx(0), y: FLOOR_Y, w: tw(8.0), h: FLOOR_H, type: 'solid', customRender: true });
const FLOOR_2 = Object.freeze({ id: 'ls_fl2', x: tx(12.6), y: FLOOR_Y, w: tw(5.0), h: FLOOR_H, type: 'solid', customRender: true });
const FLOOR_3 = Object.freeze({ id: 'ls_fl3', x: tx(20.6), y: FLOOR_Y, w: tw(5.0), h: FLOOR_H, type: 'solid', customRender: true });
const FLOOR_4 = Object.freeze({ id: 'ls_fl4', x: tx(27.2), y: FLOOR_Y, w: tw(2.8), h: FLOOR_H, type: 'solid', customRender: true });

// Bridges latched by green pressure plates for 240 frames
const BRIDGE_1_DEF = Object.freeze({ id: 'ls_br1', x: tx(8.0), y: FLOOR_Y, w: tw(4.6), h: 16, type: 'solid', customRender: true });
const BRIDGE_2_DEF = Object.freeze({ id: 'ls_br2', x: tx(17.6), y: FLOOR_Y, w: tw(3.0), h: 16, type: 'solid', customRender: true });

// Act III 2.0-tile tall Stone Block
const STONE_BLOCK = Object.freeze({
  id: 'ls_stone',
  ...rectTiles({ x: 22.4, y: 0, w: 1.6, h: 2.0 }),
  type: 'solid',
  customRender: true,
});

// Pressure Plates & Painted Lie Decal
const GREEN_PLATE_1 = Object.freeze({ x: tx(12.8), y: FLOOR_Y - 10, w: tw(1.2), h: 10 });
const RED_PLATE_2L = Object.freeze({ x: tx(20.9), y: FLOOR_Y - 10, w: tw(0.9), h: 10 });
const GREEN_PLATE_2 = Object.freeze({ x: tx(22.1), y: FLOOR_Y - 10, w: tw(1.1), h: 10 });
const RED_PLATE_2R = Object.freeze({ x: tx(23.5), y: FLOOR_Y - 10, w: tw(0.9), h: 10 });
const FAKE_PAINT_X = tx(15.6); // Hero center 15.6t projects shadow from Lamp 2 (11.8t) straight onto RED_PLATE_2L!

// Act III High Vertical Wall Plate (hit when projecting upward from 2.0t Stone Block via Lamp 3)
const WALL_PLATE = Object.freeze({ x: tx(29.2), y: 220, w: 16, h: 90 });

const LAMP_Y = FLOOR_Y - 1.5 * TILE; // 396px (1.5 tiles above floor)
const LAMPS = Object.freeze({
  1: { x: tx(1.2), y: LAMP_Y },
  2: { x: tx(11.8), y: LAMP_Y },
  3: { x: tx(20.6), y: LAMP_Y },
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.0, y: 0, w: 1.2, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const PIT_SPIKE_ZONES = Object.freeze([
  { x: tx(8.05), y: FLOOR_Y + 42, w: tw(4.5), h: 48, type: 'spikes', direction: 'up', reason: 'pit_fall', sound: 'faaah' },
  { x: tx(17.65), y: FLOOR_Y + 42, w: tw(2.9), h: 48, type: 'spikes', direction: 'up', reason: 'pit_fall', sound: 'faaah' },
  { x: tx(25.65), y: FLOOR_Y + 42, w: tw(1.5), h: 48, type: 'spikes', direction: 'up', reason: 'pit_fall', sound: 'faaah' },
]);

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('long_shadow', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Bridge1 Plate, 2=Decal Lie + Red Plates, 3=Block Diagonal Wall Plate
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'PAINTED SPOTS LIE', hi: 'PAINT WALA SPOT JHOOTHA' },
    bridge1Frames: 0,
    bridge2Frames: 0,
    act3DoorFrames: 0,
    act3EverLatched: false,
    // Crisp cast shadow geometry; freezes cleanly when airborne
    shadow: {
      tipX: tx(5.5),
      tipY: FLOOR_Y,
      baseX: tx(2.6),
      baseY: FLOOR_Y,
      frozen: false,
    },
    seedFlicker: rng(),
  };
}

function getActiveLamp() {
  return LAMPS[state.act] || LAMPS[1];
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const list = [
    { ...FLOOR_1 },
    { ...FLOOR_2 },
    { ...FLOOR_3 },
    { ...FLOOR_4 },
    { ...STONE_BLOCK },
  ];
  if (state.bridge1Frames > 0) list.push({ ...BRIDGE_1_DEF });
  if (state.bridge2Frames > 0) list.push({ ...BRIDGE_2_DEF });
  lvl.platforms = list;
  lvl.hazards = PIT_SPIKE_ZONES.map((h) => ({ ...h }));
  lvl.exit = { ...EXIT_DOOR, disabled: state.act3DoorFrames <= 0 };
}

const levelLongShadow = {
  id: 40,
  slot: 40,
  slug: 'long_shadow',
  code: 'LVL 41',
  name: 'YOUR SHADOW HAS A JOB',
  narratorIntro: 'Stand in front of the lamp. Make your shadow press the green plate.',
  narratorShame: 'Followed the painted SAFE SPOT or dawdled after the door unlatched.',
  narratorZeroDeath: 'Ignored the fake paint, read every sightline, and beat the timer!',
  clearTitle: 'LVL 41 CLEARED — SHADOW MASTERED!',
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
    text: 'Stand right of each active Lamp so your black shadow touches the GREEN plate across the pit (bridge holds 4s). Ignore the painted SAFE SPOT in Act II—step slightly further right for Green! In Act III jump atop the 2-tile stone block to project diagonally onto the far wall plate, then sprint through the door within 2s.',
  },
  roasts: [
    'You followed the paint.',
    "Shadows don't wait.",
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.narrator.say(
      i18n.pick('Aim your black shadow onto the green pressure plate.', 'Apni parchhai se green button daba!')
    );
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  update(ctx) {
    if (!state) return;
    state.frame += 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }

    const hero = ctx.hero;
    if (!hero) return;
    const heroCx = hero.x + hero.w * 0.5;
    const heroCy = hero.y + hero.h * 0.5;

    // Transitions between Acts I -> II -> III
    if (state.act === 1 && hero.x >= tx(12.8)) {
      state.act = 2;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'READ LIGHT, NOT PAINT', hi: 'PAINT JHOOTHA HAI' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('Trust the lamp beam, NOT the painted SAFE SPOT!', 'Paint wala spot nakli hai — lamp ki roshni dekh!')
      );
    } else if (state.act === 2 && hero.x >= tx(20.6)) {
      state.act = 3;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'CLIMB TO CAST HIGH', hi: 'CHADH KE PARCHHAI UPAR MAAR' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('Climb the 2-tile block to aim your shadow up the far wall!', 'Stone block pe chadh ke parchhai upar plate pe maar!')
      );
    }

    // Shadow update: active & sharp while grounded; freezes cleanly while airborne!
    const lamp = getActiveLamp();
    if (hero.grounded) {
      state.shadow.frozen = false;
      const bodyTopY = hero.y;
      if (state.act === 3 && hero.y + hero.h <= STONE_BLOCK.y + 4 && heroCx > lamp.x) {
        // Elevated diagonal ray upward to vertical wall plate!
        const dx = heroCx - lamp.x;
        const dy = heroCy - lamp.y; // Negative since heroCy (363) < lamp.y (396)!
        const targetWallX = WALL_PLATE.x;
        const wallY = lamp.y + (dy / Math.max(8, dx)) * (targetWallX - lamp.x);
        state.shadow.baseX = heroCx;
        state.shadow.baseY = hero.y + hero.h;
        state.shadow.tipX = targetWallX + 4;
        state.shadow.tipY = wallY;
      } else if (heroCx > lamp.x) {
        // Grounded floor formula: shadowTipX = x + 1.5 * (x - lampX)
        const shadowTipX = heroCx + 1.5 * (heroCx - lamp.x);
        state.shadow.baseX = heroCx;
        state.shadow.baseY = hero.y + hero.h;
        state.shadow.tipX = shadowTipX;
        state.shadow.tipY = FLOOR_Y;
      } else {
        state.shadow.baseX = heroCx;
        state.shadow.baseY = hero.y + hero.h;
        state.shadow.tipX = heroCx - 24;
        state.shadow.tipY = FLOOR_Y;
      }
      void bodyTopY;
    } else {
      state.shadow.frozen = true;
    }

    // Check shadow tip overlaps against Act plates ONLY while grounded (exact visual contact!)
    let bridgesDirty = false;
    const tipX = state.shadow.tipX;
    const tipY = state.shadow.tipY;

    const hitFloorPlate = (p) => tipY >= FLOOR_Y - 12 && tipX >= p.x && tipX <= p.x + p.w;

    if (!state.shadow.frozen) {
      if (state.act === 1 && hitFloorPlate(GREEN_PLATE_1)) {
        if (state.bridge1Frames === 0) ctx.audio?.play?.('marks_ding', { volume: 0.8 });
        state.bridge1Frames = 240;
        bridgesDirty = true;
      }
      if (state.act === 2) {
        if (hitFloorPlate(RED_PLATE_2L) || hitFloorPlate(RED_PLATE_2R)) {
          ctx.triggerDeath(
            i18n.pick('You followed the paint.', 'Paint ke peeche chal diya.'),
            'wrong',
            { reason: 'red_plate_spikes', cause: 'spike' }
          );
          return;
        }
        if (hitFloorPlate(GREEN_PLATE_2)) {
          if (state.bridge2Frames === 0) ctx.audio?.play?.('marks_ding', { volume: 0.8 });
          state.bridge2Frames = 240;
          bridgesDirty = true;
        }
      }
      if (state.act === 3 && hero.grounded && hero.y + hero.h <= STONE_BLOCK.y + 4) {
        if (tipX >= WALL_PLATE.x && tipY >= WALL_PLATE.y && tipY <= WALL_PLATE.y + WALL_PLATE.h) {
          if (state.act3DoorFrames === 0) {
            ctx.audio?.play?.('marks_ding', { volume: 0.9 });
            ctx.narrator.say(i18n.pick('Door latched 2s! Sprint now!', 'Door 2s ke liye khula! Bhaag!'));
          }
          state.act3DoorFrames = 120;
          state.act3EverLatched = true;
          bridgesDirty = true;
        }
      }
    }

    // Countdown timers for bridges & Act III exit door
    if (state.bridge1Frames > 0) {
      state.bridge1Frames -= 1;
      if (state.bridge1Frames === 0) bridgesDirty = true;
    }
    if (state.bridge2Frames > 0) {
      state.bridge2Frames -= 1;
      if (state.bridge2Frames === 0) bridgesDirty = true;
    }
    if (state.act3DoorFrames > 0) {
      state.act3DoorFrames -= 1;
      if (state.act3DoorFrames === 0) {
        bridgesDirty = true;
        ctx.audio?.play?.('stamp_thud', { volume: 0.85 });
      }
    }

    if (bridgesDirty) syncPlatforms(ctx);

    // Act III timeout trap if player dawdles and touches closed exit door after it slammed shut
    if (state.act === 3 && state.act3EverLatched && state.act3DoorFrames <= 0 && rectsOverlap(hero, EXIT_DOOR)) {
      ctx.triggerDeath(
        i18n.pick("Shadows don't wait.", 'Parchhai intezaar nahi karti.'),
        'wrong',
        { reason: 'door_closed', cause: 'crusher' }
      );
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    return {
      reason: reason || 'pit_fall',
      soundKey: reason === 'pit_fall' ? 'faaah' : 'wrong',
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    drawCh3Floor(g, FLOOR_1.x, FLOOR_1.w);
    drawCh3Floor(g, FLOOR_2.x, FLOOR_2.w);
    drawCh3Floor(g, FLOOR_3.x, FLOOR_3.w);
    drawCh3Floor(g, FLOOR_4.x, FLOOR_4.w);

    drawCh3SpikedPit(g, tx(8.0), tw(4.6), FLOOR_Y + 34, FLOOR_Y + FLOOR_H);
    drawCh3SpikedPit(g, tx(17.6), tw(3.0), FLOOR_Y + 34, FLOOR_Y + FLOOR_H);
    drawCh3SpikedPit(g, tx(25.6), tw(1.6), FLOOR_Y + 34, FLOOR_Y + FLOOR_H);

    // Subtle Lamp light cone ray
    const lamp = getActiveLamp();
    g.save();
    g.fillStyle = 'rgba(255, 214, 10, 0.16)';
    g.beginPath();
    g.moveTo(lamp.x, lamp.y);
    g.lineTo(state.shadow.tipX, state.shadow.tipY);
    g.lineTo(state.shadow.tipX, FLOOR_Y);
    g.lineTo(lamp.x, FLOOR_Y);
    g.closePath();
    g.fill();
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    // Draw Bridges when latched
    const drawBridge = (b, rem) => {
      if (rem <= 0) return;
      const blink = rem < 45 && rem % 8 < 4;
      g.save();
      g.fillStyle = blink ? CH3_PALETTE.AMBER : CH3_PALETTE.EMERALD;
      g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(b.x, b.y, b.w, b.h);
      g.restore();
    };
    drawBridge(BRIDGE_1_DEF, state.bridge1Frames);
    drawBridge(BRIDGE_2_DEF, state.bridge2Frames);

    // Draw 2.0-tile Stone Block in Act III
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(STONE_BLOCK.x + 3, STONE_BLOCK.y + 3, STONE_BLOCK.w, STONE_BLOCK.h);
    g.fillStyle = CH3_PALETTE.CRUST;
    g.fillRect(STONE_BLOCK.x, STONE_BLOCK.y, STONE_BLOCK.w, STONE_BLOCK.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(STONE_BLOCK.x, STONE_BLOCK.y, STONE_BLOCK.w, STONE_BLOCK.h);
    g.restore();

    // Draw fake painted "SAFE SPOT" decal on Mid Floor (Act II trap)
    g.save();
    g.fillStyle = CH3_PALETTE.AMBER;
    g.fillRect(FAKE_PAINT_X - 18, FLOOR_Y - 5, 36, 5);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 1.5;
    g.strokeRect(FAKE_PAINT_X - 18, FLOOR_Y - 5, 36, 5);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 7.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('SAFE SPOT', FAKE_PAINT_X, FLOOR_Y + 14);
    g.restore();

    // Draw Floor & Wall Pressure Plates
    const drawPlate = (p, color) => {
      g.save();
      g.fillStyle = color;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.restore();
    };
    drawPlate(GREEN_PLATE_1, CH3_PALETTE.EMERALD);
    drawPlate(RED_PLATE_2L, CH3_PALETTE.RED);
    drawPlate(GREEN_PLATE_2, CH3_PALETTE.EMERALD);
    drawPlate(RED_PLATE_2R, CH3_PALETTE.RED);
    drawPlate(WALL_PLATE, state.act3DoorFrames > 0 ? CH3_PALETTE.EMERALD : CH3_PALETTE.AMBER);

    // Draw Active Paper-Ink Lamp & standby Lamps
    for (const [actId, l] of Object.entries(LAMPS)) {
      const active = Number(actId) === state.act;
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(l.x - 3, l.y + 8, 6, FLOOR_Y - l.y - 8);
      g.fillStyle = active ? CH3_PALETTE.AMBER : '#D8D1C2';
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(l.x, l.y, 9, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    }

    // Crisp Black Cast Shadow Silhouette
    g.save();
    g.fillStyle = state.shadow.frozen ? 'rgba(17, 17, 17, 0.35)' : 'rgba(17, 17, 17, 0.85)';
    if (state.shadow.tipY < FLOOR_Y - 12) {
      // Diagonal silhouette beam onto high wall plate
      g.beginPath();
      g.moveTo(state.shadow.baseX - 8, state.shadow.baseY);
      g.lineTo(state.shadow.tipX, state.shadow.tipY - 14);
      g.lineTo(state.shadow.tipX, state.shadow.tipY + 14);
      g.lineTo(state.shadow.baseX + 8, state.shadow.baseY);
      g.closePath();
      g.fill();
    } else {
      const x1 = Math.min(state.shadow.baseX, state.shadow.tipX);
      const x2 = Math.max(state.shadow.baseX, state.shadow.tipX);
      g.fillRect(x1, FLOOR_Y - 4, Math.max(12, x2 - x1), 8);
      // Silhouette head tip dot for crystal-clear aiming
      g.beginPath();
      g.arc(state.shadow.tipX, FLOOR_Y - 4, 6, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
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
          ? 'Your shadow presses plates across the pit.'
          : state.act === 2
            ? 'Painted marks lie. Read the real lamp!'
            : 'Cast high onto the wall, then sprint!',
      textHi:
        state.act === 1
          ? 'Parchhai se door ka green button daba.'
          : state.act === 2
            ? 'Paint jhooth bolta hai — lamp dekh!'
            : 'Block se parchhai upar maar aur bhaag!',
      accent: state.act === 2 ? CH3_PALETTE.RED : CH3_PALETTE.EMERALD,
    });

    // Top-right Timer Latch Status (strictly y < 55%)
    const activeTimer =
      state.act === 1
        ? state.bridge1Frames
        : state.act === 2
          ? state.bridge2Frames
          : state.act3DoorFrames;
    const w = 188;
    const h = 44;
    const x = LOGICAL_WIDTH - w - 14;
    const y = 10;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(x + 4, y + 4, w, h);
    g.fillStyle = activeTimer > 0 ? '#ECFDF5' : CH3_PALETTE.CARD;
    g.fillRect(x, y, w, h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`ACT ${state.act} // SHADOW`, x + w * 0.5, y + 15);
    g.font = '800 9px "JetBrains Mono", monospace';
    g.fillStyle = activeTimer > 0 ? CH3_PALETTE.EMERALD_DARK : CH3_PALETTE.MUTED;
    g.fillText(
      activeTimer > 0 ? `LATCHED: ${(activeTimer / 60).toFixed(1)}s` : 'ALIGN SHADOW TIP',
      x + w * 0.5,
      y + 32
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
      bridge1Frames: state.bridge1Frames,
      bridge2Frames: state.bridge2Frames,
      act3DoorFrames: state.act3DoorFrames,
      shadowTipX: Number((state.shadow.tipX / TILE).toFixed(2)),
      shadowTipY: Math.round(state.shadow.tipY),
      shadowFrozen: state.shadow.frozen,
    };
  },
};

export default levelLongShadow;
