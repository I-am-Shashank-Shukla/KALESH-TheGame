import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  drawRegistrationMarkTell,
  playActBannerAudio,
  hashSeed,
  mulberry32,
} from './chapter3Helpers.js';

const { TILE } = tiles;

// Enforce <= 78% KALESH physics jump budget on all interior & exterior margin hops
assertJumpBudget(80 / TILE, 0);        // Floor -> Step 1
assertJumpBudget(80 / TILE, 40 / TILE); // Step 1 -> Step 2
assertJumpBudget(80 / TILE, 12 / TILE); // Step 2 -> Step 3
assertJumpBudget(80 / TILE, 16 / TILE); // Step 3 -> Exterior Top Roof through Seam
assertJumpBudget(0, 58 / TILE);        // Top exterior margin registration gap

// Inset Paper-Ink level frame inside 960x540 sheet
const FRAME = Object.freeze({ left: 96, right: 864, top: 140, bottom: 444 });
const SPAWN_POS = Object.freeze({ x: 124, y: FRAME.bottom - PHYSICS.PLAYER_HEIGHT });
const EXIT_DOOR = Object.freeze({
  x: 800,
  y: FRAME.bottom - 64,
  w: 44,
  h: 64,
  fake: false,
  hidden: false,
  disabled: false,
});

// Interior & frame geometry
const FLOOR_IN = Object.freeze({ id: 'bn_floor', x: 80, y: FRAME.bottom, w: 794, h: 48, type: 'solid', customRender: true });
const WALL_L = Object.freeze({ id: 'bn_wl', x: 80, y: 124, w: 16, h: 320, type: 'solid', customRender: true });
const WALL_DIVIDER = Object.freeze({ id: 'bn_div', x: 760, y: 140, w: 18, h: 304, type: 'solid', customRender: true });
const WALL_R = Object.freeze({ id: 'bn_wr', x: 860, y: 140, w: 14, h: 304, type: 'solid', customRender: true });

const STEP_1 = Object.freeze({ id: 'bn_s1', x: 112, y: 364, w: 92, h: 16, type: 'solid', oneWay: true, passThrough: true, customRender: true });
const STEP_2 = Object.freeze({ id: 'bn_s2', x: 244, y: 284, w: 92, h: 16, type: 'solid', oneWay: true, passThrough: true, customRender: true });
const STEP_3 = Object.freeze({ id: 'bn_s3', x: 140, y: 204, w: 102, h: 16, type: 'solid', oneWay: true, passThrough: true, customRender: true });

const ROOF_L = Object.freeze({ id: 'bn_rl', x: 80, y: 124, w: 148, h: 16, type: 'solid', customRender: true });
const SEAM_BLOCK = Object.freeze({ id: 'bn_seam', x: 228, y: 124, w: 72, h: 16, type: 'solid', customRender: true });
const ROOF_M1 = Object.freeze({ id: 'bn_rm1', x: 300, y: 124, w: 220, h: 16, type: 'solid', customRender: true });
const ROOF_M2 = Object.freeze({ id: 'bn_rm2', x: 578, y: 124, w: 200, h: 16, type: 'solid', customRender: true });
const EXIT_SEAL = Object.freeze({ id: 'bn_seal', x: 778, y: 124, w: 86, h: 16, type: 'solid', customRender: true });
const MARGIN_TAB_R = Object.freeze({ id: 'bn_tab_r', x: 864, y: 152, w: 44, h: 16, type: 'solid', customRender: true });

const CROP_STAGE_1_BOX = Object.freeze({ x: 904, y: 72, w: 56, h: 380 });
const CROP_STAGE_2_BOX = Object.freeze({ x: 786, y: 72, w: 174, h: 380 });

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('bahar_nikal', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Inside Frame, 2=Outside Margin, 3=Crop Marks Closing
    seamBroken: false,
    seamFlex: 0,
    sealCut: false,
    camScale: 1.0,
    targetCamScale: 1.0,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'OUTSIDE THE FRAME', hi: 'FRAME SE BAHAR' },
    // Silent droplet tutorial state inside Act I
    droplet: {
      x: 520,
      y: 434,
      vx: 135,
      vy: 0,
      phase: 'bounce', // 'bounce' -> 'climb' -> 'escaped'
      timer: 0,
    },
    cropStage: 0, // 0=idle, 1=outer warn, 2=outer sliced, 3=seal warn, 4=seal sliced open
    cropTellFrames: 0,
    cropSliceFlash: 0,
    seedBlotX: Math.round(rng() * 24),
  };
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;
  const list = [
    { ...FLOOR_IN },
    { ...WALL_L },
    { ...WALL_DIVIDER },
    { ...WALL_R },
    { ...STEP_1 },
    { ...STEP_2 },
    { ...STEP_3 },
    { ...ROOF_L },
    { ...SEAM_BLOCK, broken: state.seamBroken },
    { ...ROOF_M1 },
    { ...ROOF_M2 },
    { ...EXIT_SEAL, broken: state.sealCut },
    { ...MARGIN_TAB_R },
  ];
  lvl.platforms = list;
  lvl.hazards = [];
  lvl.exit = { ...EXIT_DOOR };
}

const levelBaharNikal = {
  id: 34,
  slot: 34,
  slug: 'bahar_nikal',
  code: 'LVL 35',
  name: 'THE MARGIN',
  narratorIntro: 'Stay cleanly inside the inked frame.',
  narratorShame: 'Sliced by the paper trim — or stepped off the edge of the sheet.',
  narratorZeroDeath: 'Tore open the border, walked the crop margin, and used the guillotine against itself!',
  clearTitle: 'LVL 35 CLEARED — OUT OF BOUNDS!',
  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'card_slap',
    buttonLabel: 'CLUE? 🤡',
    text: 'Climb the interior steps and jump up into the flexing dashed top border seam (x ~ 260) to tear out! Walk the exterior top margin to the right edge (WAIT left of x=778), let the 2nd crop slice open the ceiling seal above the Exit, then drop down!',
  },
  roasts: [
    'THAT AREA ISN\'T FOR YOU.',
    'Trimmed cleanly along the bleed line.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.narrator.say(i18n.pick('Stay inside the frame border.', 'Frame ke andar hi reh, hero.'));
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.hero.x = SPAWN_POS.x;
    ctx.hero.y = SPAWN_POS.y;
    ctx.hero.vx = 0;
    ctx.hero.vy = 0;
  },

  getArenaTransform() {
    if (!state) return null;
    if (Math.abs(state.camScale - 1) < 0.002) return null;
    return {
      scale: state.camScale,
      cx: LOGICAL_WIDTH * 0.5,
      cy: LOGICAL_HEIGHT * 0.47,
    };
  },

  update(ctx, dt) {
    if (!state) return;
    state.frame += 1;
    state.seamFlex = Math.max(0, state.seamFlex - dt * 6);
    if (state.cropSliceFlash > 0) state.cropSliceFlash -= 1;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) {
        state.actBannerFrames = -1;
      }
    }

    // Silent ink droplet visual tutorial in Act I (no text needed)
    const drop = state.droplet;
    if (drop.phase !== 'escaped') {
      drop.timer += 1;
      if (drop.phase === 'bounce') {
        drop.x += drop.vx * dt;
        if (drop.x >= WALL_DIVIDER.x - 10) {
          drop.x = WALL_DIVIDER.x - 10;
          drop.vx = -135;
        } else if (drop.x <= 240) {
          drop.phase = 'climb';
          drop.timer = 0;
        }
      } else if (drop.phase === 'climb') {
        const u = Math.min(1, drop.timer / 48);
        drop.x = 240 + (276 - 240) * u;
        drop.y = 434 - Math.sin(u * Math.PI * 0.65) * 320;
        if (u >= 1) {
          drop.phase = 'escaped';
        }
      }
    }

    const hero = ctx.hero;
    if (!hero) return;

    // Act I -> Break weakened seam from below when jumping under [228..300]
    if (!state.seamBroken && hero.x + hero.w > SEAM_BLOCK.x && hero.x < SEAM_BLOCK.x + SEAM_BLOCK.w) {
      if (hero.y <= SEAM_BLOCK.y + SEAM_BLOCK.h + 24 && hero.vy < 0) {
        state.seamBroken = true;
        ctx.audio?.play?.('card_slap', { volume: 0.9 });
        ctx.audio?.play?.('phys_ink_crack', { volume: 0.85 });
        syncPlatforms(ctx);
      } else if (hero.y <= 185) {
        state.seamFlex = 1;
      }
    }

    // Act II: stepping onto exterior top margin pulls camera smoothly back when safely grounded
    const heroOutsideTop = hero.y + hero.h <= FRAME.top - 10;
    if (state.act === 1 && heroOutsideTop && hero.grounded) {
      state.act = 2;
      state.targetCamScale = 0.86;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT II', en: "THAT AREA ISN'T FOR YOU", hi: 'OYE, BAHAR KAISE GAYA?' };
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(i18n.pick("THAT AREA ISN'T FOR YOU.", 'Oye. Bahar kaise gaya?'));
    }

    // Smoothly pull camera back once exterior is reached (never during mid-air)
    if (hero.grounded || state.act >= 2) {
      state.camScale += (state.targetCamScale - state.camScale) * 0.12;
    }

    // Falling off right chasm / below sheet in exterior margin triggers margin_fall
    if (hero.y > FRAME.bottom + 8 && hero.x > WALL_R.x) {
      ctx.triggerDeath(
        i18n.pick('Stepped right off the margin sheet!', 'Paper ke bahar gir gaya!'),
        'faaah',
        { reason: 'margin_fall', cause: 'pit' }
      );
      return;
    }

    // Act III: moving onto right upper exterior margin starts closing crop marks
    if (state.act === 2 && hero.x >= 590 && hero.y + hero.h <= 140) {
      state.act = 3;
      state.cropStage = 1;
      state.cropTellFrames = 0;
      state.actBannerFrames = 0;
      state.actBanner = { act: 'ACT III', en: 'CROP LINES CLOSING', hi: 'CROP BLADE CHALU' };
      playActBannerAudio(ctx.audio);
      ctx.audio?.playSynthBlip?.(960, 120);
      ctx.narrator.say(i18n.pick('Bait the crop edge to cut the seal!', 'Crop blade se upar ka seal katwa!'));
    }

    if (state.act === 3 && state.cropStage > 0) {
      if (state.cropStage === 1) {
        state.cropTellFrames += 1;
        if (state.cropTellFrames >= REG_TELL_FRAMES) {
          state.cropStage = 2;
          state.cropTellFrames = 0;
          state.cropSliceFlash = 10;
          ctx.audio?.play?.('stamp_thud', { volume: 0.85 });
          // Slice far-right dead-end crop zone
          if (rectsOverlap(hero, CROP_STAGE_1_BOX)) {
            ctx.triggerDeath(
              i18n.pick('Cropped right off the dead end.', 'Dead end pe crop ho gaya!'),
              'emotional_damage',
              { reason: 'crop_sliced', cause: 'crusher' }
            );
            return;
          }
        }
      } else if (state.cropStage === 2) {
        state.cropTellFrames += 1;
        if (state.cropTellFrames >= 24) {
          state.cropStage = 3;
          state.cropTellFrames = 0;
          ctx.audio?.playSynthBlip?.(1080, 120);
        }
      } else if (state.cropStage === 3) {
        state.cropTellFrames += 1;
        if (state.cropTellFrames >= REG_TELL_FRAMES) {
          state.cropStage = 4;
          state.cropTellFrames = 0;
          state.cropSliceFlash = 12;
          // Crop slices across Exterior Seal -> cuts open path down beside Exit!
          state.sealCut = true;
          syncPlatforms(ctx);
          ctx.audio?.play?.('card_slap', { volume: 0.95 });
          ctx.audio?.play?.('marks_ding', { volume: 0.8 });

          if (rectsOverlap(hero, CROP_STAGE_2_BOX)) {
            ctx.triggerDeath(
              i18n.pick('Trimmed neatly along the crop line!', 'Crop line pe kat gaya!'),
              'emotional_damage',
              { reason: 'crop_sliced', cause: 'crusher' }
            );
            return;
          }
          ctx.narrator.say(i18n.pick('Seal sliced! Drop in beside the Exit!', 'Seal kat gaya! Seedha Exit pe kood!'));
        }
      }
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'crop_sliced') {
      return {
        reason: 'crop_sliced',
        soundKey: 'emotional_damage',
        roast: i18n.pick('Cropped along the bleed line!', 'Trim marks pe kat gaya!'),
      };
    }
    return {
      reason: reason || 'margin_fall',
      soundKey: 'faaah',
      roast: i18n.pick('Fell outside the paper boundary!', 'Page ke bahar gir gaya!'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    g.save();
    // Outer craft desk / dark bleed backing beyond sheet bounds
    g.fillStyle = '#2A2824';
    g.fillRect(-160, -100, LOGICAL_WIDTH + 320, LOGICAL_HEIGHT + 200);

    // Trimmed Paper-Ink sheet
    g.fillStyle = '#F6F2E7';
    g.fillRect(-16, -8, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 16);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.strokeRect(-16, -8, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 16);

    // Exterior Print Shop Crop Marks & Registration Targets
    const regSpots = [
      [40, 88],
      [460, 84],
      [920, 88],
      [40, 480],
    ];
    for (const [rx, ry] of regSpots) {
      g.strokeStyle = 'rgba(17, 17, 17, 0.35)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(rx, ry, 8, 0, Math.PI * 2);
      g.moveTo(rx - 12, ry);
      g.lineTo(rx + 12, ry);
      g.moveTo(rx, ry - 12);
      g.lineTo(rx, ry + 12);
      g.stroke();
    }

    // Subtle margin label
    g.fillStyle = 'rgba(17, 17, 17, 0.36)';
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.fillText('PRINT BLEED MARGIN // DO NOT ENTER', 350, 108);
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    // Draw interior level walls & floors
    const solids = [FLOOR_IN, WALL_L, WALL_DIVIDER, WALL_R, ROOF_L, ROOF_M1, ROOF_M2, MARGIN_TAB_R];
    for (const p of solids) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = '#FFFDF8';
      g.lineWidth = 1;
      g.strokeRect(p.x + 1, p.y + 1, Math.max(2, p.w - 2), Math.max(2, p.h - 2));
      g.restore();
    }

    // Interior steps
    for (const s of [STEP_1, STEP_2, STEP_3]) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(s.x + 3, s.y + 3, s.w, s.h);
      g.fillStyle = CH3_PALETTE.CARD;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.fillRect(s.x, s.y, s.w, s.h);
      g.strokeRect(s.x, s.y, s.w, s.h);
      g.restore();
    }

    // Weakened Top Border Seam
    if (!state.seamBroken) {
      const fy = SEAM_BLOCK.y - state.seamFlex * 2;
      g.save();
      g.fillStyle = '#EAB308';
      g.fillRect(SEAM_BLOCK.x, fy, SEAM_BLOCK.w, SEAM_BLOCK.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.setLineDash([6, 4]);
      g.strokeRect(SEAM_BLOCK.x, fy, SEAM_BLOCK.w, SEAM_BLOCK.h);
      g.setLineDash([]);
      g.restore();
    } else {
      // Torn paper flap stubs on either side of opening
      g.save();
      g.fillStyle = '#FFFDF8';
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(SEAM_BLOCK.x, SEAM_BLOCK.y);
      g.lineTo(SEAM_BLOCK.x + 12, SEAM_BLOCK.y - 12);
      g.lineTo(SEAM_BLOCK.x + 16, SEAM_BLOCK.y + 12);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }

    // Tearable Exterior Seal over Exit Chamber
    if (!state.sealCut) {
      g.save();
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(EXIT_SEAL.x, EXIT_SEAL.y, EXIT_SEAL.w, EXIT_SEAL.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      g.strokeRect(EXIT_SEAL.x, EXIT_SEAL.y, EXIT_SEAL.w, EXIT_SEAL.h);
      g.fillStyle = '#FFFFFF';
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('SEAL', EXIT_SEAL.x + EXIT_SEAL.w * 0.5, EXIT_SEAL.y + 11);
      g.restore();
    }

    // Loose ink droplet visual cue in Act I
    if (state.droplet.phase !== 'escaped') {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.beginPath();
      g.arc(state.droplet.x, state.droplet.y, 5.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // Act III crop marks & 60-frame red registration telegraphs
    if (state.cropStage === 1) {
      drawRegistrationMarkTell(g, {
        ...CROP_STAGE_1_BOX,
        frame: state.cropTellFrames,
        totalFrames: REG_TELL_FRAMES,
        label: 'CROP!',
      });
    } else if (state.cropStage === 3) {
      drawRegistrationMarkTell(g, {
        ...CROP_STAGE_2_BOX,
        frame: state.cropTellFrames,
        totalFrames: REG_TELL_FRAMES,
        label: 'CROP SLICE!',
      });
    }

    if (state.cropSliceFlash > 0) {
      g.save();
      g.fillStyle = 'rgba(240, 68, 56, 0.36)';
      g.fillRect(CROP_STAGE_2_BOX.x, CROP_STAGE_2_BOX.y, CROP_STAGE_2_BOX.w, CROP_STAGE_2_BOX.h);
      g.restore();
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    const msg =
      state.act === 1
        ? { en: 'Stay inside the frame border.', hi: 'Frame ke andar hi reh, hero.' }
        : state.act === 2
          ? { en: "THAT AREA ISN'T FOR YOU.", hi: 'Oye. Bahar kaise gaya?' }
          : state.sealCut
            ? { en: 'Seal sliced open! Drop to Exit!', hi: 'Seal kat gaya! Neeche Exit pe kood!' }
            : { en: 'Bait the crop cut onto the RED SEAL.', hi: 'Crop blade se RED SEAL katwa!' };

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text: msg.en,
      textHi: msg.hi,
      accent: state.sealCut ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED,
    });

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBanner.act,
        subtitleEn: state.actBanner.en,
        subtitleHi: state.actBanner.hi,
        frame: state.actBannerFrames,
        y: 64,
      });
    }
  },

  getLevelState() {
    if (!state) return null;
    return {
      act: state.act,
      seamBroken: state.seamBroken,
      sealCut: state.sealCut,
      cropStage: state.cropStage,
      cropTellFrames: state.cropTellFrames,
      camScale: Number(state.camScale.toFixed(3)),
    };
  },
};

export default levelBaharNikal;
