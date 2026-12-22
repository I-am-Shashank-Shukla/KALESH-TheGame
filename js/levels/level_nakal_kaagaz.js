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

// Enforce <= 78% jump physics budget on Act III drop step & deliberate Blade Lane gap
assertJumpBudget(48 / TILE, 0);          // Upper mid-step (y=248) back to runway (y=200)
assertJumpBudget(0, 72 / TILE);          // Blade Lane intentional jump gap (3 cells = 72px = 2.25t)

const CELL_W = 24;
const CELL_COUNT = 36; // 36 * 24 = 864px spanning x = 48..912
const STRIP_X0 = 48;
const UPPER_Y = 200;
const UPPER_H = 14;
const LOWER_Y = 396;
const LOWER_H = 18;

const BLADE_CELL_START = 21; // x = 552..624 (3 cells = 72px)
const BLADE_CELL_END = 23;
const BLADE_X = STRIP_X0 + BLADE_CELL_START * CELL_W;
const BLADE_W = (BLADE_CELL_END - BLADE_CELL_START + 1) * CELL_W;

const UPPER_SPAWN = Object.freeze({ x: 68, y: UPPER_Y - PHYSICS.PLAYER_HEIGHT });
const REDRAW_BTN = Object.freeze({ x: 774, y: 12, w: 172, h: 36 }); // Top-55% safe RE-DRAW button
const RERECORD_PAD = Object.freeze({ x: 902, y: LOWER_Y - 36, w: 28, h: 36 });
const LEFT_BOUND_WALL = Object.freeze({ id: 'nk_wall_l', x: 32, y: 148, w: 16, h: 266, type: 'solid', customRender: true });
const DROP_GUIDE_WALL = Object.freeze({ id: 'nk_guide_r', x: 896, y: 172, w: 16, h: 174, type: 'solid', customRender: true });

const ACT2_BUMPS = Object.freeze([264, 468, 672]); // Harmless visual speedbumps in Act II

const EXIT_GATE = Object.freeze({
  x: 62,
  y: LOWER_Y - 64,
  w: 44,
  h: 64,
  fake: false,
  hidden: false,
  disabled: false,
});

let state = null;

function createActCells() {
  const arr = new Array(CELL_COUNT).fill(false);
  // Fixed safe anchor pads on Left (0..2) and Right Drop Landing (33..35)
  for (let i = 0; i <= 2; i++) arr[i] = true;
  for (let i = 33; i < CELL_COUNT; i++) arr[i] = true;
  return arr;
}

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('nakal_kaagaz', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Leave a Mark, 2=Good Habits Become Holes, 3=Blade + Exit
    printed: createActCells(),
    prevCell: 1,
    wasGroundedUpper: true,
    airborneFromJump: false,
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'GOOD HABITS = HOLES', hi: 'TERI AADAT HI GADDHA HAI' },
    dropletY: 140,
    dropletLanded: false,
    lowerReached: false,
    bladeState: 'patrol', // 'patrol' | 'fallen_safe' | 'telegraph' | 'charging'
    bladeX: BLADE_X + BLADE_W * 0.5 - 12,
    bladeY: 280,
    bladeVy: 195,
    bladeChargeTellFrames: 0,
    selfBuiltWarned: false,
    seedDot: rng(),
  };
}

function resetActStrip(ctx) {
  state.printed = createActCells();
  state.prevCell = 1;
  state.wasGroundedUpper = true;
  state.airborneFromJump = false;
  state.lowerReached = false;
  state.bladeState = 'patrol';
  state.bladeX = BLADE_X + BLADE_W * 0.5 - 12;
  state.bladeY = 280;
  state.bladeVy = 195;
  state.bladeChargeTellFrames = 0;
  state.selfBuiltWarned = false;
  ctx.hero.x = UPPER_SPAWN.x;
  ctx.hero.y = UPPER_SPAWN.y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  syncPlatforms(ctx);
}

function syncPlatforms(ctx) {
  const lvl = ctx.world?.level;
  if (!lvl) return;

  const plats = [{ ...LEFT_BOUND_WALL }, { ...DROP_GUIDE_WALL }];
  if (state.act < 3) {
    // Continuous flat Upper Strip (ends at 840 so hero drops through 840..896 chute onto Lower Right Safe Anchor)
    plats.push({ id: 'nk_up_main', x: STRIP_X0, y: UPPER_Y, w: 33 * CELL_W, h: UPPER_H, type: 'solid', customRender: true });
  } else {
    // Act III Upper Strip with mid lower-step bridge (cells 10..16), overlapping one-way riser (cell 16), + solid runway segments
    plats.push({ id: 'nk_up_l', x: STRIP_X0, y: UPPER_Y, w: 10 * CELL_W, h: UPPER_H, type: 'solid', customRender: true });
    plats.push({ id: 'nk_up_step', x: STRIP_X0 + 10 * CELL_W, y: UPPER_Y + 48, w: 7 * CELL_W, h: UPPER_H, type: 'solid', customRender: true });
    plats.push({ id: 'nk_up_riser', x: STRIP_X0 + 16 * CELL_W, y: UPPER_Y + 24, w: CELL_W, h: 24, type: 'solid', oneWay: true, passThrough: true, customRender: true });
    plats.push({ id: 'nk_up_r', x: STRIP_X0 + 17 * CELL_W, y: UPPER_Y, w: 16 * CELL_W, h: UPPER_H, type: 'solid', oneWay: true, passThrough: true, customRender: true });
  }

  // Right extension slab under Re-Record Pad so hero can walk cleanly into 902..930 when retrying
  plats.push({ id: 'nk_low_ext_r', x: STRIP_X0 + 35 * CELL_W, y: LOWER_Y, w: 48, h: LOWER_H, type: 'solid', customRender: true });

  // Lower Traversal Strip built strictly from player's printed carbon cells
  let runStart = -1;
  for (let i = 0; i <= CELL_COUNT; i++) {
    const on = i < CELL_COUNT && state.printed[i];
    if (on && runStart < 0) {
      runStart = i;
    } else if (!on && runStart >= 0) {
      plats.push({
        id: `nk_low_${runStart}`,
        x: STRIP_X0 + runStart * CELL_W,
        y: LOWER_Y,
        w: (i - runStart) * CELL_W,
        h: LOWER_H,
        type: 'solid',
        customRender: true,
      });
      runStart = -1;
    }
  }

  lvl.platforms = plats;
  lvl.hazards = [];
  // Exit door only active on Lower Strip in Act III
  lvl.exit = { ...EXIT_GATE, disabled: state.act < 3 || !state.lowerReached };
}

const levelNakalKaagaz = {
  id: 35,
  slot: 35,
  slug: 'nakal_kaagaz',
  code: 'LVL 36',
  name: 'THE CARBON COPY',
  narratorIntro: 'Your footprints draw the floor beneath.',
  narratorShame: 'Fell through the hole your own unnecessary jump left behind.',
  narratorZeroDeath: 'Printed the runway, built the bridge, and left an exact gap for the blade!',
  clearTitle: 'LVL 36 CLEARED — CARBON MASTERED!',
  spawn: { ...UPPER_SPAWN },
  exit: { ...EXIT_GATE },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'ai_ping',
    buttonLabel: 'CLUE? 🤡',
    text: 'Act 1 & 2: Walk WITHOUT jumping over the tiny bumps so your lower floor has zero holes! Act 3: Walk the lower bridge step, jump ONCE over the red BLADE LANE so the saw drops through the hole you left, then hop back across to Exit!',
  },
  roasts: [
    'YOU BUILT THIS.',
    'Blocked your own escape route.',
  ],

  init(ctx) {
    state = createState(ctx.attempt);
    syncPlatforms(ctx);
    ctx.narrator.say(i18n.pick('Run cleanly. Carbon copies everything.', 'Seedha chal. Carbon sab chaap raha hai.'));
  },

  onRespawn(ctx) {
    if (!state) state = createState(ctx.attempt);
    resetActStrip(ctx);
  },

  onPointerDown(ctx, coords) {
    if (!state || !coords) return false;
    if (
      coords.x >= REDRAW_BTN.x &&
      coords.x <= REDRAW_BTN.x + REDRAW_BTN.w &&
      coords.y >= REDRAW_BTN.y &&
      coords.y <= REDRAW_BTN.y + REDRAW_BTN.h
    ) {
      ctx.audio?.play?.('mouse_click', { volume: 0.8 });
      resetActStrip(ctx);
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

    if (!state.dropletLanded) {
      state.dropletY = Math.min(LOWER_Y - 4, state.dropletY + 280 * dt);
      if (state.dropletY >= LOWER_Y - 4) state.dropletLanded = true;
    }

    const hero = ctx.hero;
    if (!hero) return;

    const heroCx = hero.x + hero.w * 0.5;
    const onUpperBand = hero.y + hero.h <= 280;

    // Only intentional jumps (vy < -50) create air gaps; walking down drop-ledges prints seamlessly
    if (hero.grounded) {
      state.airborneFromJump = false;
    } else if (hero.vy < -50) {
      state.airborneFromJump = true;
    }

    // Stamp grounded carbon cells (and non-jump drop steps) across Upper Strip
    if (onUpperBand && (hero.grounded || (!state.airborneFromJump && hero.vy >= 0 && heroCx < 840))) {
      const idx = Math.max(0, Math.min(32, Math.floor((heroCx - STRIP_X0) / CELL_W)));
      let dirty = false;
      if (state.wasGroundedUpper && Math.abs(idx - state.prevCell) <= 3) {
        const lo = Math.min(state.prevCell, idx);
        const hi = Math.max(state.prevCell, idx);
        for (let c = lo; c <= hi; c++) {
          if (!state.printed[c]) {
            state.printed[c] = true;
            dirty = true;
          }
        }
      } else if (!state.printed[idx]) {
        state.printed[idx] = true;
        dirty = true;
      }
      state.prevCell = idx;
      state.wasGroundedUpper = true;
      if (dirty) syncPlatforms(ctx);
    } else {
      state.wasGroundedUpper = false;
    }

    // Track drop onto Lower Traversal Strip
    if (!state.lowerReached && hero.y + hero.h >= LOWER_Y - 10 && hero.x >= STRIP_X0 + 32 * CELL_W) {
      state.lowerReached = true;
      syncPlatforms(ctx);
      if (state.act === 2 && !state.selfBuiltWarned) {
        const hasHole = state.printed.slice(3, 33).some((v) => !v);
        if (hasHole) {
          state.selfBuiltWarned = true;
          ctx.narrator.say(i18n.pick('YOU BUILT THIS.', 'Tune hi banaya hai.'));
        }
      }
    }

    // Re-Record Pad touch on Lower Right returns hero cleanly to Upper Strip when intentionally walked into
    if (state.lowerReached && hero.grounded && rectsOverlap(hero, RERECORD_PAD)) {
      ctx.audio?.play?.('click', { volume: 0.7 });
      resetActStrip(ctx);
      return;
    }

    // Act I & II completion: traverse Lower Strip back to Left Gate
    if (state.lowerReached && state.act < 3 && rectsOverlap(hero, EXIT_GATE)) {
      state.act += 1;
      state.actBannerFrames = 0;
      state.actBanner =
        state.act === 2
          ? { act: 'ACT II', en: 'GOOD HABITS = HOLES', hi: 'TERI AADAT HI GADDHA HAI' }
          : { act: 'ACT III', en: 'DRAW YOUR OWN ESCAPE', hi: 'APNA RASTA KHUD CHHAAP' };
      playActBannerAudio(ctx.audio);
      resetActStrip(ctx);
      return;
    }

    // Falling into any self-made void gap triggers self_made_hole
    if (hero.y > LOWER_Y + 34) {
      ctx.triggerDeath(
        i18n.pick('Fell through a hole you jumped over!', 'Apne hi banaye gaddhe mein gir gaya!'),
        'faaah',
        { reason: 'self_made_hole', cause: 'pit' }
      );
      return;
    }

    // Act III Sweeping Vertical Red Blade
    if (state.act === 3) {
      if (state.bladeState === 'patrol') {
        if (!state.lowerReached) {
          // Gentle patrol oscillate on lower strip band prior to player drop
          state.bladeY += state.bladeVy * dt;
          if (state.bladeY >= LOWER_Y + 12) {
            state.bladeY = LOWER_Y + 12;
            state.bladeVy = -195;
          } else if (state.bladeY <= 300) {
            state.bladeY = 300;
            state.bladeVy = 195;
          }
        } else {
          // Evaluate whether Blade Lane [21..23] was left open or blocked
          const laneBlocked =
            state.printed[21] || state.printed[22] || state.printed[23];
          if (!laneBlocked) {
            // Drops harmlessly straight down through the intentional gap!
            state.bladeY += 320 * dt;
            if (state.bladeY > LOGICAL_HEIGHT + 40) {
              state.bladeState = 'fallen_safe';
              ctx.audio?.play?.('marks_ding', { volume: 0.85 });
              ctx.narrator.say(i18n.pick('Blade fell through your gap! Hop across!', 'Blade nikal gaya! Ab kood ke Exit jaa!'));
            }
          } else {
            // Blocked by solid floor -> 60-frame telegraph then sweeps horizontally across Lower Strip
            state.bladeY = LOWER_Y - 34;
            state.bladeState = 'telegraph';
            state.bladeChargeTellFrames = 0;
            ctx.audio?.play?.('stamp_thud', { volume: 0.8 });
          }
        }
      } else if (state.bladeState === 'telegraph') {
        state.bladeChargeTellFrames += 1;
        if (state.bladeChargeTellFrames >= REG_TELL_FRAMES) {
          state.bladeState = 'charging';
          ctx.audio?.playSynthSweep?.(300, 120, 260);
        }
      } else if (state.bladeState === 'charging') {
        // Sweep across Lower Strip toward Guddu
        const dir = heroCx >= state.bladeX + 12 ? 1 : -1;
        state.bladeX += dir * 270 * dt;
        const bladeHit = { x: state.bladeX + 2, y: state.bladeY + 2, w: 20, h: 30 };
        if (rectsOverlap(hero, bladeHit)) {
          ctx.triggerDeath(
            i18n.pick('Left no gap for the blade to pass!', 'Blade ke liye rasta nahi chhoda!'),
            'emotional_damage',
            { reason: 'carbon_blade', cause: 'crusher' }
          );
          return;
        }
      }
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'carbon_blade') {
      return {
        reason: 'carbon_blade',
        soundKey: 'emotional_damage',
        roast: i18n.pick('Blocked the blade? Nice wall.', 'Blade ko rasta nahi diya?'),
      };
    }
    return {
      reason: 'self_made_hole',
      soundKey: 'faaah',
      roast: i18n.pick('YOU BUILT THIS.', 'Tune hi banaya hai.'),
    };
  },

  drawBackground(ctx, g) {
    void ctx;
    g.save();
    g.fillStyle = '#F2EEE4';
    g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle divider between Upper Recording Sheet and Lower Carbon Sheet
    g.strokeStyle = 'rgba(17, 17, 17, 0.2)';
    g.setLineDash([8, 6]);
    g.beginPath();
    g.moveTo(24, 290);
    g.lineTo(LOGICAL_WIDTH - 24, 290);
    g.stroke();
    g.setLineDash([]);

    g.fillStyle = 'rgba(17, 17, 17, 0.42)';
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.fillText('STRIP A // RECORDING SHEET (WALK = PRINT)', 52, 188);
    g.fillText('STRIP B // CARBON COPY FLOOR (TRAVERSAL)', 52, 386);

    // Ink droplet intro cue falling onto carbon copy line
    if (!state.dropletLanded || state.act === 1) {
      g.fillStyle = CH3_PALETTE.INK;
      g.beginPath();
      g.arc(92, state.dropletY, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  },

  draw(ctx, g) {
    void ctx;
    const lvl = ctx.world?.level;
    for (const p of lvl?.platforms || []) {
      const isUpper = p.id.startsWith('nk_up_');
      g.save();
      g.fillStyle = isUpper ? CH3_PALETTE.CARD : CH3_PALETTE.INK;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = isUpper ? CH3_PALETTE.INK : '#374151';
      g.lineWidth = isUpper ? 2.5 : 1.5;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.restore();
    }

    // Harmless Act II speedbumps that tempt players into jumping
    if (state.act === 2) {
      g.save();
      g.fillStyle = CH3_PALETTE.AMBER;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2;
      for (const bx of ACT2_BUMPS) {
        g.beginPath();
        g.moveTo(bx - 12, UPPER_Y);
        g.lineTo(bx, UPPER_Y - 12);
        g.lineTo(bx + 12, UPPER_Y);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.restore();
    }

    // Act III BLADE LANE markers + Vertical Red Saw Blade
    if (state.act === 3) {
      g.save();
      g.strokeStyle = CH3_PALETTE.RED;
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.strokeRect(BLADE_X, UPPER_Y - 26, BLADE_W, LOWER_Y - UPPER_Y + 46);
      g.setLineDash([]);
      g.fillStyle = CH3_PALETTE.RED;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('BLADE LANE (JUMP ONCE!)', BLADE_X + BLADE_W * 0.5, UPPER_Y - 30);

      if (state.bladeState !== 'fallen_safe') {
        const bx = state.bladeX;
        const by = state.bladeY;
        g.fillStyle = CH3_PALETTE.RED;
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2.5;
        g.fillRect(bx, by, 24, 34);
        g.strokeRect(bx, by, 24, 34);
        g.fillStyle = '#FFFFFF';
        g.font = '800 9px "JetBrains Mono", monospace';
        g.fillText('✂', bx + 12, by + 20);
      }
      if (state.bladeState === 'telegraph') {
        drawRegistrationMarkTell(g, {
          x: state.bladeX - 6,
          y: state.bladeY - 6,
          w: 36,
          h: 46,
          frame: state.bladeChargeTellFrames,
          totalFrames: REG_TELL_FRAMES,
          label: 'BLOCKED!',
        });
      }
      g.restore();
    }

    // Left Gate (Act I & II advance gate) & Re-Record Pad
    if (state.act < 3) {
      g.save();
      g.fillStyle = CH3_PALETTE.EMERALD;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.fillRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
      g.strokeRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
      g.fillStyle = '#FFFFFF';
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText(`ACT ${state.act + 1}`, EXIT_GATE.x + EXIT_GATE.w * 0.5, EXIT_GATE.y + 34);
      g.restore();
    }

    g.save();
    g.fillStyle = CH3_PALETTE.AMBER;
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2;
    g.fillRect(RERECORD_PAD.x, RERECORD_PAD.y, RERECORD_PAD.w, RERECORD_PAD.h);
    g.strokeRect(RERECORD_PAD.x, RERECORD_PAD.y, RERECORD_PAD.w, RERECORD_PAD.h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('↺', RERECORD_PAD.x + RERECORD_PAD.w * 0.5, RERECORD_PAD.y + 22);
    g.restore();
  },

  drawForeground(ctx, g) {
    void ctx;
    const msg =
      state.act === 1
        ? { en: 'Walk Strip A cleanly, then cross Strip B.', hi: 'Upar chal, neeche tera rasta chhapega.' }
        : state.act === 2
          ? { en: 'YOU BUILT THIS.', hi: 'Tune hi banaya hai.' }
          : { en: 'Step down, leave ONE gap for Blade Lane.', hi: 'Step pe chal, BLADE LANE pe EK jump maar!' };

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 292,
      h: 44,
      text: msg.en,
      textHi: msg.hi,
      accent: state.act === 3 ? CH3_PALETTE.EMERALD : CH3_PALETTE.RED,
    });

    // Top-55% RE-DRAW button so players never softlock
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(REDRAW_BTN.x + 3, REDRAW_BTN.y + 3, REDRAW_BTN.w, REDRAW_BTN.h);
    g.fillStyle = CH3_PALETTE.AMBER;
    g.fillRect(REDRAW_BTN.x, REDRAW_BTN.y, REDRAW_BTN.w, REDRAW_BTN.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 2.5;
    g.strokeRect(REDRAW_BTN.x, REDRAW_BTN.y, REDRAW_BTN.w, REDRAW_BTN.h);
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 10.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(i18n.pick('↺ RE-DRAW STRIP', '↺ DOBARA CHHAAP'), REDRAW_BTN.x + REDRAW_BTN.w * 0.5, REDRAW_BTN.y + REDRAW_BTN.h * 0.5);
    g.restore();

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
      lowerReached: state.lowerReached,
      bladeState: state.bladeState,
      printed: [...state.printed],
    };
  },
};

export default levelNakalKaagaz;
