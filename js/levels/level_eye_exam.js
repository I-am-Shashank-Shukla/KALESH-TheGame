import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3SpikedPit, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  playActBannerAudio,
  hashSeed,
  mulberry32,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, rectTiles } = tiles;

// Enforce <= 78% KALESH jump budget across all 3 optical illusion gaps (G1=3.0t, G2=3.2t, G3=3.3t)
assertJumpBudget(0, 3.0);
assertJumpBudget(0, 3.2);
assertJumpBudget(0, 3.3);

const SLAB_TOP_T = 2.0;

const S0 = Object.freeze({
  id: 'ee_s0',
  ...rectTiles({ x: 0, y: 0, w: 4.5, h: SLAB_TOP_T }),
  type: 'solid',
  customRender: true,
});

const S1 = Object.freeze({
  id: 'ee_s1',
  ...rectTiles({ x: 7.5, y: 0, w: 4.7, h: SLAB_TOP_T }),
  type: 'solid',
  customRender: true,
});

const S2 = Object.freeze({
  id: 'ee_s2',
  ...rectTiles({ x: 15.4, y: 0, w: 5.0, h: SLAB_TOP_T }),
  type: 'solid',
  customRender: true,
});

const S3 = Object.freeze({
  id: 'ee_s3',
  ...rectTiles({ x: 23.7, y: 0, w: 6.3, h: SLAB_TOP_T }),
  type: 'solid',
  customRender: true,
});

// Spiked "SAFE DETOUR" trough beneath G2
const DETOUR_SPIKE = Object.freeze({
  x: tx(12.2),
  y: FLOOR_Y - 12,
  w: tw(3.2),
  h: 24,
  type: 'spikes',
  direction: 'up',
  reason: 'detour_spikes',
  sound: 'wrong',
});

const PIT_G1 = Object.freeze({
  x: tx(4.5),
  y: FLOOR_Y + 46,
  w: tw(3.0),
  h: 48,
  type: 'spikes',
  direction: 'up',
  reason: 'pit_g3',
  sound: 'faaah',
});

const PIT_G3 = Object.freeze({
  x: tx(20.4),
  y: FLOOR_Y + 46,
  w: tw(3.3),
  h: 48,
  type: 'spikes',
  direction: 'up',
  reason: 'pit_g3',
  sound: 'faaah',
});

const VOID_WALL_HAZARD = Object.freeze({
  x: -100,
  y: 0,
  w: 44,
  h: LOGICAL_HEIGHT,
  type: 'hazard',
  reason: 'void_wall',
  sound: 'emotional_damage',
  disabled: true,
  customRender: true,
});

const RULER_BTN = Object.freeze({ x: 774, y: 62, w: 172, h: 32 }); // Top-55% safe margin

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(SLAB_TOP_T, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.0, y: SLAB_TOP_T, w: 1.4, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const VOID_TRIGGER_FRAME = 480;
const VOID_SPEED_PX_S = 72;

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('eye_exam', attempt));
  return {
    attempt,
    frame: 0,
    act: 1,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'RULER.EXE CALIBRATING', hi: 'RULER.EXE TAIYAR' },
    rulerOpen: false,
    voidTellFrames: -1,
    voidActive: false,
    voidX: -24,
    eyeBlinkMod: Math.floor(rng() * 30),
  };
}

function getRulerReading() {
  if (state.act === 1) return { label: 'G1 = 7.0t (LIE)', truth: false };
  if (state.act === 2) return { label: 'G2 = 6.4t (SAFE DETOUR)', truth: false };
  return { label: 'G3 = 3.3t (EXACT)', truth: true };
}

function syncHazards(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const wall = {
    ...VOID_WALL_HAZARD,
    x: state.voidX - 44,
    disabled: !state.voidActive,
  };
  lvl.hazards = [PIT_G1, DETOUR_SPIKE, PIT_G3, wall];
}

const levelEyeExam = {
  id: 33,
  slot: 33,
  slug: 'eye_exam',
  code: 'LVL 34',
  name: 'EYE EXAM',
  narratorIntro: 'Impossible. 7 tiles.',
  narratorShame: 'Optical illusions beat your brain before gravity did.',
  narratorZeroDeath: 'Counted the actual graph squares and ignored every illusion!',
  clearTitle: 'LVL 34 CLEARED — 20/20 VISION!',
  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [S0, S1, S2, S3],
  hazards: [PIT_G1, DETOUR_SPIKE, PIT_G3],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'ai_ping',
    buttonLabel: 'CLUE? 🤡',
    text: 'Trust the true 1-tile graph paper squares (all 3 gaps are only 3.0-3.3 tiles wide!). Ignore the spikes detour under Gap 2 and outrun the Void Wall before 9 seconds.',
  },
  roasts: [
    'Still measuring? Wow.',
    'You trust nothing now. Cute.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncHazards(ctx);
    ctx.narrator.say(i18n.pick('Impossible. 7 tiles wide.', 'Namumkin. 7 tile chauda gaddha hai.'));
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    syncHazards(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.narrator.say(i18n.pick('Ignore the drawings. Look at the squares.', 'Nakli lines chhod, asli grid gin.'));
  },

  onPointerDown(ctx, coords) {
    if (!state || !coords) return false;
    if (
      coords.x >= RULER_BTN.x &&
      coords.x <= RULER_BTN.x + RULER_BTN.w &&
      coords.y >= RULER_BTN.y &&
      coords.y <= RULER_BTN.y + RULER_BTN.h
    ) {
      state.rulerOpen = !state.rulerOpen;
      ctx.audio?.play?.('mouse_click', { volume: 0.8 });
      return true;
    }
    return false;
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

    const hero = ctx.hero;
    if (!hero) return;
    const hx_t = pxToTileX(hero.x + hero.w * 0.5);

    if (state.act === 1 && hx_t >= 7.6) {
      state.act = 2;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: 'PONZO TRACK · DETOUR?', hi: 'PONZO DHOKHA · DETOUR?' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(i18n.pick('Try RULER.EXE or take the SAFE DETOUR below.', 'Upar RULER.EXE chala ya neeche SAFE DETOUR le.'));
    } else if (state.act === 2 && hx_t >= 15.5) {
      state.act = 3;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'THE RULER IS LYING*', hi: 'RULER JHOOTH BOLTA HAI*' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(i18n.pick('The ruler is lying now. Do not trust 3.3!', 'Ruler ab jhooth bol raha hai!'));
    }

    // Void Wall 60-frame telegraph at attempt frame 480 -> sweeps rightward
    if (state.frame === VOID_TRIGGER_FRAME && state.voidTellFrames < 0 && !state.voidActive) {
      state.voidTellFrames = 0;
      ctx.audio?.playSynthSweep?.(240, 90, 280);
    }
    if (state.voidTellFrames >= 0) {
      state.voidTellFrames += 1;
      if (state.voidTellFrames >= REG_TELL_FRAMES) {
        state.voidTellFrames = -1;
        state.voidActive = true;
        state.voidX = 24;
      }
    }
    if (state.voidActive) {
      state.voidX = Math.min(LOGICAL_WIDTH, state.voidX + VOID_SPEED_PX_S * dt);
      syncHazards(ctx);
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'void_wall') {
      return {
        reason: 'void_wall',
        soundKey: 'emotional_damage',
        roast: i18n.pick('Still measuring? Wow.', 'Naap raha hai? Wah.'),
      };
    }
    if (reason === 'detour_spikes') {
      return {
        reason: 'detour_spikes',
        soundKey: 'wrong',
        roast: i18n.pick('You trust nothing now. Cute.', 'Ab kisi pe yakeen nahi? Pyara.'),
      };
    }
    return {
      reason: 'pit_g3',
      soundKey: 'faaah',
      roast: i18n.pick('You trust nothing now. Cute.', 'Ab kisi pe yakeen nahi? Pyara.'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    // Crisp true 1-tile graph paper throughout all 3 acts
    g.save();
    g.fillStyle = '#F7F4EA';
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    g.strokeStyle = 'rgba(17, 17, 17, 0.14)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += TILE) {
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, LOGICAL_HEIGHT);
    }
    for (let y = FLOOR_Y % TILE; y <= LOGICAL_HEIGHT; y += TILE) {
      g.moveTo(0, y + 0.5);
      g.lineTo(LOGICAL_WIDTH, y + 0.5);
    }
    g.stroke();

    // Subtle calibration reference bar above S0: 3.0 tiles exact
    const calX = tx(0.8);
    const calY = tyFromFloor(5.6, 0);
    g.strokeStyle = CH3_PALETTE.EMERALD_DARK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(calX, calY - 6);
    g.lineTo(calX, calY + 6);
    g.moveTo(calX, calY);
    g.lineTo(calX + tw(3.0), calY);
    g.moveTo(calX + tw(3.0), calY - 6);
    g.lineTo(calX + tw(3.0), calY + 6);
    g.stroke();
    g.fillStyle = CH3_PALETTE.EMERALD_DARK;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('1-TILE GRID REF: 3.0t', calX + tw(1.5), calY - 8);
    g.restore();

    drawCh3SpikedPit(g, tx(4.5), tw(3.0));
    drawCh3SpikedPit(g, tx(12.2), tw(3.2), FLOOR_Y - 12, FLOOR_Y + FLOOR_H);
    drawCh3SpikedPit(g, tx(20.4), tw(3.3));
  },

  draw(ctx, g) {
    void ctx;
    // Draw main slabs cleanly aligned to 32px grid
    for (const slab of [S0, S1, S2, S3]) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(slab.x + 4, slab.y + 4, slab.w, slab.h);
      g.fillStyle = CH3_PALETTE.PLATFORM;
      g.fillRect(slab.x, slab.y, slab.w, slab.h);
      g.fillStyle = CH3_PALETTE.CRUST;
      g.fillRect(slab.x, slab.y, slab.w, 8);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(slab.x, slab.y, slab.w, slab.h);
      g.restore();
    }

    // 1. G1: Muller-Lyer outward fins making 3.0t look gigantic
    g.save();
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    const g1L = tx(4.5);
    const g1R = tx(7.5);
    const my = S0.y + 18;
    g.beginPath();
    g.moveTo(g1L, my);
    g.lineTo(g1R, my);
    g.moveTo(g1L - 22, my - 18);
    g.lineTo(g1L, my);
    g.lineTo(g1L - 22, my + 18);
    g.moveTo(g1R + 22, my - 18);
    g.lineTo(g1R, my);
    g.lineTo(g1R + 22, my + 18);
    g.stroke();

    // 2. G2: Converging Ponzo perspective rails + fake SAFE DETOUR sign
    const pL = tx(12.2);
    const pR = tx(15.4);
    g.strokeStyle = 'rgba(17, 17, 17, 0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(pL - 18, S1.y + 62);
    g.lineTo(pL + 22, S1.y - 38);
    g.moveTo(pR + 18, S1.y + 62);
    g.lineTo(pR - 22, S1.y - 38);
    g.stroke();
    g.fillStyle = CH3_PALETTE.EMERALD;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(i18n.pick('SAFE DETOUR ⬇', 'SAFE RASTA ⬇'), (pL + pR) * 0.5, S1.y + 38);

    // 3. G3: Cafe-wall alternating skew mortar bricks on walls beside G3
    const g3L = tx(20.4);
    const g3R = tx(23.7);
    for (let row = 0; row < 3; row++) {
      const ry = S2.y + row * 16;
      const shift = (row % 2) * 8;
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(g3L - 36 + shift, ry + 2, 16, 10);
      g.fillRect(g3R + 12 + shift, ry + 2, 16, 10);
    }

    // Sweeping Void Wall
    if (state.voidTellFrames >= 0) {
      const flash = state.voidTellFrames % 10 < 5;
      g.fillStyle = flash ? 'rgba(240, 68, 56, 0.4)' : 'rgba(240, 68, 56, 0.14)';
      g.fillRect(0, 0, 48, LOGICAL_HEIGHT);
      g.fillStyle = CH3_PALETTE.RED;
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'left';
      g.fillText('VOID >>', 6, 180);
    }
    if (state.voidActive) {
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(0, 0, state.voidX, LOGICAL_HEIGHT);
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(state.voidX - 5, 0, 5, LOGICAL_HEIGHT);
    }
    g.restore();
  },

  drawForeground(ctx, g) {
    void ctx;
    const bannerText =
      state.act === 1
        ? { en: 'Impossible. 7 tiles wide.', hi: 'Namumkin. 7 tile chauda gaddha hai.' }
        : state.act === 2
          ? { en: 'G2 is 6.4 tiles. Take the SAFE DETOUR.', hi: 'G2 6.4 tile hai. Neeche SAFE RASTA le.' }
          : { en: 'The ruler is lying now.', hi: 'Ruler ab jhooth bol raha hai.' };

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text: bannerText.en,
      textHi: bannerText.hi,
      accent: state.act === 3 ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED,
    });

    // RULER.EXE top-55% interactive button & readout
    const reading = getRulerReading();
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(RULER_BTN.x + 3, RULER_BTN.y + 3, RULER_BTN.w, RULER_BTN.h);
    g.fillStyle = state.rulerOpen ? (reading.truth ? CH3_PALETTE.EMERALD : CH3_PALETTE.AMBER) : CH3_PALETTE.CARD;
    g.fillRect(RULER_BTN.x, RULER_BTN.y, RULER_BTN.w, RULER_BTN.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(RULER_BTN.x, RULER_BTN.y, RULER_BTN.w, RULER_BTN.h);
    g.fillStyle = reading.truth && state.rulerOpen ? '#FFFFFF' : CH3_PALETTE.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      state.rulerOpen ? reading.label : '📏 RULER.EXE',
      RULER_BTN.x + RULER_BTN.w * 0.5,
      RULER_BTN.y + RULER_BTN.h * 0.5 + 0.5,
      RULER_BTN.w - 10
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
      frame: state.frame,
      rulerOpen: state.rulerOpen,
      reading: getRulerReading(),
      voidActive: state.voidActive,
      voidX: state.voidX,
    };
  },
};

export default levelEyeExam;
