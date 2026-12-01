import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Verified Tile Geometry (30 x 16.875 grid, 32px/tile) ───────────────────
// Backtested with KALESH locked jump physics (FIXED_DT = 1/60s):
// - START_FLOOR: 0 .. 7.5t (spawn at 2.0t)
// - Wide Pit: 7.5 .. 22.1t (14.6t wide; max direct coyote jump reaches <= 15.21t < 22.1t)
// - Fake Giant Bait: "JUMP NOW! 100% SAFE" hovering at y = 7.9t (NO collision, NO underline, NO shadow)
// - Mid-Air Legal Trap: "FREE PASS*" shiny yellow clause block at x = 11.8..16.2t, top = 3.25t (thick 0.65t)
//   -> Full jump from START_FLOOR (x ≈ 6.9t, hold 22f) lands dead-on FREE PASS* -> CLAUSE 4.2 VIOLATED!
// - Real Fine-Print Bridge ("BUT" -> "ALSO" -> "*T&C"):
//   "BUT":  x = 9.2..12.2t, top = 1.0t (thick 0.65t)
//   "ALSO": x = 13.5..16.5t, top = 1.0t (thick 0.65t)
//   "*T&C": x = 17.8..20.8t, top = 1.0t (thick 0.65t)
//   -> Every hold 4f..10f clears cleanly underneath FREE PASS* onto DEST_FLOOR (22.1..30.0t)

const START_END_X = 7.5;
const DEST_START_X = 22.1;

const WORD_TOP_Y = 1.0;
const WORD_THICK_T = 0.65;
const WORD_BOTTOM_Y = WORD_TOP_Y - WORD_THICK_T; // 0.35t up from floor

const BUT_START_X = 9.2;
const BUT_WIDTH_T = 3.0; // 9.2 .. 12.2
const ALSO_START_X = 13.5;
const ALSO_WIDTH_T = 3.0; // 13.5 .. 16.5
const TC_START_X = 17.8;
const TC_WIDTH_T = 3.0; // 17.8 .. 20.8

const FREE_PASS_X = 11.8;
const FREE_PASS_W = 4.4; // 11.8 .. 16.2
const FREE_PASS_TOP_T = 3.25;
const FREE_PASS_THICK_T = 0.65;
const FREE_PASS_BOTTOM_T = FREE_PASS_TOP_T - FREE_PASS_THICK_T; // 2.60t

const INK_DARK = '#1E1D1A';
const FAKE_VERMILION = '#F04E36';
const AMBER_HIGHLIGHT = 'rgba(242, 163, 58, 0.35)';
const UNDERLINE_H_PX = 4;
const SHADOW_OFFSET_PX = 4;
const BOUNCE_TOTAL_FRAMES = 14;

const START_FLOOR = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(START_END_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'START FLOOR',
});

const BUT_PLATFORM = Object.freeze({
  id: 'fineprint-but',
  label: 'BUT',
  ...rectTiles({ x: BUT_START_X, y: WORD_BOTTOM_Y, w: BUT_WIDTH_T, h: WORD_THICK_T }),
  type: 'solid',
  customRender: true,
});

const ALSO_PLATFORM = Object.freeze({
  id: 'fineprint-also',
  label: 'ALSO',
  ...rectTiles({ x: ALSO_START_X, y: WORD_BOTTOM_Y, w: ALSO_WIDTH_T, h: WORD_THICK_T }),
  type: 'solid',
  customRender: true,
});

const TC_PLATFORM = Object.freeze({
  id: 'fineprint-tc',
  label: '*T&C',
  ...rectTiles({ x: TC_START_X, y: WORD_BOTTOM_Y, w: TC_WIDTH_T, h: WORD_THICK_T }),
  type: 'solid',
  customRender: true,
});

function buildFreePassPlatform() {
  return {
    id: 'fineprint-free-pass',
    label: 'FREE PASS*',
    ...rectTiles({
      x: FREE_PASS_X,
      y: FREE_PASS_BOTTOM_T,
      w: FREE_PASS_W,
      h: FREE_PASS_THICK_T,
    }),
    type: 'solid',
    customRender: true,
    broken: false,
  };
}

const DEST_FLOOR = Object.freeze({
  x: tx(DEST_START_X),
  y: tyFromFloor(0, 0),
  w: tw(30.0 - DEST_START_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'DEST FLOOR',
});

const SPAWN_POS = Object.freeze({
  x: tx(2.0),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.0, y: 0, w: 1.5, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function makeState() {
  return {
    baitedByNarrator: false,
    landedOnAnyWord: false,
    touchedBut: false,
    touchedAlso: false,
    touchedTc: false,
    clauseViolated: false,
    clauseDropOffsetPx: 0,
    stampAnimFrames: 0,
    freePassPlat: buildFreePassPlatform(),
    wasGrounded: true,
    animFrames: 0,
    arrowPulseFrames: 0,
    butBounceFrames: 0,
    alsoBounceFrames: 0,
    tcBounceFrames: 0,
    disposed: false,
  };
}

let state = makeState();

function bounceOffsetPx(frames) {
  if (frames <= 0) return 0;
  const u = 1 - frames / BOUNCE_TOTAL_FRAMES;
  return Math.sin(u * Math.PI) * 4.5;
}

function drawContractBackdrop(g) {
  g.save();

  // Outer legal document page frame inside the stage
  const docX = tx(0.7);
  const docY = 12;
  const docW = tw(28.6);
  const docH = FLOOR_Y - 22;

  g.fillStyle = 'rgba(255, 253, 248, 0.56)';
  g.strokeStyle = 'rgba(30, 29, 26, 0.28)';
  g.lineWidth = 2;
  g.fillRect(docX, docY, docW, docH);
  g.strokeRect(docX, docY, docW, docH);

  // Subtle ruled contract lines across the page
  g.strokeStyle = 'rgba(30, 29, 26, 0.08)';
  g.lineWidth = 1;
  g.beginPath();
  for (let row = 1; row <= 8; row++) {
    const ry = docY + 46 + row * 40;
    if (ry < FLOOR_Y - 16) {
      g.moveTo(docX + 12, ry);
      g.lineTo(docX + docW - 12, ry);
    }
  }
  g.stroke();

  // Contract Header Strip
  g.fillStyle = INK_DARK;
  g.fillRect(docX, docY, docW, 30);
  g.fillStyle = '#F2EEE4';
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('KALESH USER AGREEMENT // SECTION 4.2 — RIGHT TO JUMP', docX + 12, docY + 15);
  g.textAlign = 'right';
  g.fillStyle = '#F2A33A';
  g.fillText('FORM KB-420', docX + docW - 12, docY + 15);

  // Bold amber highlighter strokes marking legal focus points
  g.fillStyle = AMBER_HIGHLIGHT;
  g.fillRect(tx(1.1), docY + 42, tw(6.4), 16);
  g.fillRect(tx(21.1), docY + 42, tw(7.8), 16);

  g.fillStyle = 'rgba(30, 29, 26, 0.56)';
  g.font = '700 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.fillText('§4.2(a) VERBAL ADVICE IS NON-BINDING.', tx(1.25), docY + 50);
  g.fillText('§4.2(b) READ BOLD FOOTNOTES BEFORE LEAPING.', tx(1.25), docY + 68);
  g.fillText('§4.2(c) SOLID BLACK INK = SAFE GROUND.', tx(21.25), docY + 50);
  g.fillText('§4.2(d) PROMISES WITH (*) ARE VOID.', tx(21.25), docY + 68);

  // Rotated red "LEGALLY BINDING" seal near upper-right document corner
  g.save();
  g.translate(tx(25.3), docY + 114);
  g.rotate(-0.18);
  g.strokeStyle = 'rgba(240, 78, 54, 0.72)';
  g.lineWidth = 2.5;
  g.strokeRect(-62, -14, 124, 28);
  g.fillStyle = 'rgba(240, 78, 54, 0.80)';
  g.font = '800 11px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LEGALLY BINDING', 0, 1);
  g.restore();

  // Chasm boundary caution dashes beneath pit lip
  g.strokeStyle = 'rgba(30, 29, 26, 0.45)';
  g.lineWidth = 2;
  g.setLineDash([5, 5]);
  g.beginPath();
  g.moveTo(tx(START_END_X), FLOOR_Y + 6);
  g.lineTo(tx(START_END_X), 540);
  g.moveTo(tx(DEST_START_X), FLOOR_Y + 6);
  g.lineTo(tx(DEST_START_X), 540);
  g.stroke();
  g.setLineDash([]);

  g.restore();
}

function drawFakeGiantPrompt(g) {
  // Massive Vermilion bait lettering — ZERO collision, ZERO underline, ZERO drop-shadow
  g.save();
  g.fillStyle = FAKE_VERMILION;
  g.font = '800 48px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('JUMP NOW! 100% SAFE', tx(14.5), tyFromFloor(8.2, 0));

  g.fillStyle = 'rgba(240, 78, 54, 0.78)';
  g.font = '700 11px "JetBrains Mono", monospace';
  g.fillText('[PROMISE BRO — NO COLLISION GUARANTEE]', tx(14.5), tyFromFloor(6.95, 0));
  g.restore();
}

function drawBaitArrow(g) {
  if (!state.baitedByNarrator) return;
  const bob = Math.sin(state.arrowPulseFrames * 0.28) * 5;
  const x0 = tx(8.05);
  const y0 = tyFromFloor(3.8, 0) + bob * 0.5;
  const x1 = tx(10.1);
  const y1 = tyFromFloor(6.4, 0) + bob;

  g.save();
  g.strokeStyle = FAKE_VERMILION;
  g.fillStyle = FAKE_VERMILION;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();

  const angle = Math.atan2(y1 - y0, x1 - x0);
  const headLen = 14;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - headLen * Math.cos(angle - 0.52), y1 - headLen * Math.sin(angle - 0.52));
  g.lineTo(x1 - headLen * Math.cos(angle + 0.52), y1 - headLen * Math.sin(angle + 0.52));
  g.closePath();
  g.fill();
  g.restore();
}

function drawFreePassTrap(g) {
  const plat = state.freePassPlat;
  const x = plat.x;
  const y = plat.y + state.clauseDropOffsetPx;
  const w = plat.w;
  const h = plat.h;

  if (y > 550) return;

  g.save();

  // Overly shiny yellow highlight block with ZERO black offset drop-shadow!
  g.fillStyle = '#FEF08A';
  g.fillRect(x, y, w, h);

  // Amber highlighter gleam band across top edge
  g.fillStyle = 'rgba(242, 163, 58, 0.42)';
  g.fillRect(x, y, w, 6);

  // Dashed Vermilion "VOID" border outline (clear non-solid visual clue)
  g.strokeStyle = FAKE_VERMILION;
  g.lineWidth = 2.5;
  g.setLineDash([6, 4]);
  g.strokeRect(x, y, w, h);
  g.setLineDash([]);

  // Tiny corner "VOID" tag
  g.fillStyle = FAKE_VERMILION;
  g.font = '800 8px "JetBrains Mono", monospace';
  g.textAlign = 'right';
  g.textBaseline = 'top';
  g.fillText('VOID', x + w - 4, y + 2);

  // Centered tempting "FREE PASS*" label
  g.fillStyle = INK_DARK;
  g.font = '800 14px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('FREE PASS*', x + w * 0.5, y + h * 0.5 + 1);

  // Giant red "CLAUSE 4.2 VIOLATED" stamp slammed across block when triggered
  if (state.clauseViolated) {
    g.save();
    g.translate(x + w * 0.5, y + h * 0.5);
    g.rotate(-0.14);
    g.fillStyle = '#FFE4E0';
    g.strokeStyle = FAKE_VERMILION;
    g.lineWidth = 3;
    g.fillRect(-86, -15, 172, 30);
    g.strokeRect(-86, -15, 172, 30);
    g.fillStyle = FAKE_VERMILION;
    g.font = '800 12px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('CLAUSE 4.2 VIOLATED', 0, 1);
    g.restore();
  }

  g.restore();
}

function drawTypographicWordPlatform(g, plat, word, bounceFrames, clueRevealed) {
  const dy = bounceOffsetPx(bounceFrames);
  const x = plat.x;
  const y = plat.y + dy;
  const w = plat.w;
  const h = plat.h;

  g.save();

  // 1. Crisp hard offset ink drop-shadow matching solid floor shading
  g.fillStyle = COLORS.INK;
  g.fillRect(x + SHADOW_OFFSET_PX, y + SHADOW_OFFSET_PX, w, h);

  // 2. Solid contract paper backing
  g.fillStyle = COLORS.PLATFORM_FILL;
  g.fillRect(x, y, w, h - UNDERLINE_H_PX);

  // 3. Thick black ink underline anchoring the solid platform base
  g.fillStyle = INK_DARK;
  g.fillRect(x, y + h - UNDERLINE_H_PX, w, UNDERLINE_H_PX);

  g.fillStyle = 'rgba(30, 29, 26, 0.25)';
  g.fillRect(x, y, w, 1.5);

  // 4. Deep ink typography with hard ink shadow copy
  g.font = '800 17px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const textCx = x + w * 0.5;
  const textCy = y + (h - UNDERLINE_H_PX) * 0.5 + 0.5;

  g.fillStyle = '#C9C2B4';
  g.fillText(word, textCx + 1.5, textCy + 1.5);
  g.fillStyle = INK_DARK;
  g.fillText(word, textCx, textCy);

  // Clue marker when CLUE? 🤡 (H) is revealed
  if (clueRevealed) {
    g.fillStyle = INK_DARK;
    g.fillRect(textCx - 25, y - 20, 54, 16);
    g.fillStyle = '#FFD60A';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    g.fillRect(textCx - 27, y - 22, 54, 16);
    g.strokeRect(textCx - 27, y - 22, 54, 16);
    g.fillStyle = COLORS.INK;
    g.font = '800 8.5px "JetBrains Mono", monospace';
    g.fillText('SOLID ✓', textCx, y - 13.5);
  }

  g.restore();
}

const levelFinePrint = {
  slug: 'fine_print',
  slot: 8,
  id: 8,
  code: 'LVL 09',
  name: 'READ THE FINE PRINT',
  narratorIntro: 'Section 4.2 padh ke hi koodna bhai.',
  narratorShame: 'Every confident clause violation, replayed at 2x speed.',
  narratorZeroDeath: 'Certified Supreme Court lawyer.',
  clearTitle: 'Fine. You can read. 📜✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: "Laal 'JUMP NOW!' aur chamkeela 'FREE PASS*' dono dhokha hain! Neeche shadow + moti black underline wale chhote shabd 'BUT' → 'ALSO' → '*T&C' pe short-hop karke paar jao!",
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [
    { ...START_FLOOR },
    { ...BUT_PLATFORM },
    { ...ALSO_PLATFORM },
    { ...TC_PLATFORM },
    buildFreePassPlatform(),
    { ...DEST_FLOOR },
  ],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'I said jump, not believe.',
    'Star (*) ke neeche kaun padhega, tera chacha?',
    'Ignore me, fall faster.',
  ],

  /** Telemetry for automated bots & debugging. */
  getLevelState() {
    return {
      baitedByNarrator: state.baitedByNarrator,
      landedOnAnyWord: state.landedOnAnyWord,
      touchedBut: state.touchedBut,
      touchedAlso: state.touchedAlso,
      touchedTc: state.touchedTc,
      clauseViolated: state.clauseViolated,
      butBoundsT: { x: BUT_START_X, w: BUT_WIDTH_T, top: WORD_TOP_Y },
      alsoBoundsT: { x: ALSO_START_X, w: ALSO_WIDTH_T, top: WORD_TOP_Y },
      tcBoundsT: { x: TC_START_X, w: TC_WIDTH_T, top: WORD_TOP_Y },
      freePassBoundsT: { x: FREE_PASS_X, w: FREE_PASS_W, top: FREE_PASS_TOP_T },
      destStartT: DEST_START_X,
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[4] = state.freePassPlat;
    ctx.narrator.say('Section 4.2 padh ke hi koodna bhai.');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[4] = state.freePassPlat;
    ctx.narrator.say('Section 4.2 padh ke hi koodna bhai.');
  },

  update(ctx) {
    if (state.disposed) return;

    state.animFrames += 1;
    if (state.baitedByNarrator) state.arrowPulseFrames += 1;
    if (state.butBounceFrames > 0) state.butBounceFrames -= 1;
    if (state.alsoBounceFrames > 0) state.alsoBounceFrames -= 1;
    if (state.tcBounceFrames > 0) state.tcBounceFrames -= 1;

    if (state.clauseViolated) {
      state.clauseDropOffsetPx += 11;
      state.stampAnimFrames += 1;
    }

    const hero = ctx.hero;
    const heroCenterTileX = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomTilesUp = pxToTileYFromFloor(hero.y + hero.h);

    // Beat 2: Mid-Air Legal Trap "FREE PASS*" collapsing check
    const fp = state.freePassPlat;
    if (!state.clauseViolated && !fp.broken) {
      const landedOnFreePass = hero.grounded && hero.standingPlatform === fp;
      const touchingFreePassTop =
        hero.vy >= 0 &&
        hero.x + hero.w > fp.x + 2 &&
        hero.x < fp.x + fp.w - 2 &&
        hero.y + hero.h >= fp.y - 2 &&
        hero.y + hero.h <= fp.y + 12;

      if (landedOnFreePass || touchingFreePassTop) {
        state.clauseViolated = true;
        fp.broken = true;
        hero.grounded = false;
        hero.standingPlatform = null;
        hero.vx = 0;
        ctx.narrator.say('CLAUSE 4.2 VIOLATED!');
        ctx.triggerDeath('Star (*) ke neeche kaun padhega, tera chacha?', 'captcha_fail', {
          reason: 'clause_violated',
        });
        return;
      }
    }

    // Beat 3: Solid landings onto real fine-print sentence words ("BUT" -> "ALSO" -> "*T&C")
    if (!state.wasGrounded && hero.grounded && hero.standingPlatform) {
      const platId = hero.standingPlatform.id;
      if (platId === BUT_PLATFORM.id) {
        state.landedOnAnyWord = true;
        state.butBounceFrames = BOUNCE_TOTAL_FRAMES;
        hero.scaleX = 1.22;
        hero.scaleY = 0.8;
        ctx.audio.play('click');
        if (!state.touchedBut) {
          state.touchedBut = true;
          ctx.narrator.say("Wait, you saw 'BUT'?", 2000);
        }
      } else if (platId === ALSO_PLATFORM.id) {
        state.landedOnAnyWord = true;
        state.alsoBounceFrames = BOUNCE_TOTAL_FRAMES;
        hero.scaleX = 1.22;
        hero.scaleY = 0.8;
        ctx.audio.play('click');
        if (!state.touchedAlso) {
          state.touchedAlso = true;
          ctx.narrator.say('Oh, reading comprehension!', 2000);
        }
      } else if (platId === TC_PLATFORM.id) {
        state.landedOnAnyWord = true;
        state.tcBounceFrames = BOUNCE_TOTAL_FRAMES;
        hero.scaleX = 1.22;
        hero.scaleY = 0.8;
        ctx.audio.play('click');
        if (!state.touchedTc) {
          state.touchedTc = true;
          ctx.narrator.say('Lawyer banega kya?', 2200);
        }
      }
    }
    state.wasGrounded = Boolean(hero.grounded);

    // Beat 1: Narrator's panicky bait at starting lip (only near floor lip before touching any word)
    const nearStartLip = heroCenterTileX >= START_END_X - 0.05 && heroCenterTileX <= START_END_X + 1.1;
    const atOrNearLipHeight = hero.grounded || (heroBottomTilesUp >= -0.6 && heroBottomTilesUp <= 0.6 && hero.vy >= -80);
    if (!state.baitedByNarrator && !state.landedOnAnyWord && nearStartLip && atOrNearLipHeight) {
      state.baitedByNarrator = true;
      ctx.narrator.say('JUMP NOW! TRUST ME!');
      ctx.audio.play('record_scratch', { channel: AUDIO_CHANNELS.SFX });
    }
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'clause_violated') {
      return {
        roast: 'Star (*) ke neeche kaun padhega, tera chacha?',
        soundKey: 'captcha_fail',
        reason: 'clause_violated',
      };
    }
    if (cause?.reason === 'pit') {
      if (state.baitedByNarrator && !state.landedOnAnyWord) {
        ctx.narrator.say('That was a confident mistake.');
        return {
          roast: 'I said jump, not believe.',
          soundKey: 'gta_wasted',
          reason: 'believed_narrator',
        };
      }
      ctx.narrator.say('Arey bhai, fine print toh padh le.');
      return {
        roast: 'Ignore me, fall faster.',
        soundKey: 'vine_boom',
        reason: 'ignored_fine_print',
      };
    }
    return null;
  },

  onExit(ctx) {
    ctx.narrator.say('Fine. You can read.');
    ctx.narrator.roast('Lawyer banega kya?', { duration: 2.5 });
    return true;
  },

  dispose() {
    state.disposed = true;
  },

  getDebugInfo(ctx) {
    const hcx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `HeroCx: ${hcx}t | Baited: ${state.baitedByNarrator ? 'YES' : 'NO'} | Clause: ${
        state.clauseViolated ? 'VIOLATED' : 'TRAP'
      }`,
      `Words: BUT=${state.touchedBut ? '✓' : '-'} ALSO=${state.touchedAlso ? '✓' : '-'} *T&C=${
        state.touchedTc ? '✓' : '-'
      }`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawContractBackdrop(g);
    drawFakeGiantPrompt(g);
    drawBaitArrow(g);
  },

  draw(ctx, g) {
    const clueOn = Boolean(ctx?.clueRevealed);
    drawFreePassTrap(g);
    drawTypographicWordPlatform(g, BUT_PLATFORM, 'BUT', state.butBounceFrames, clueOn);
    drawTypographicWordPlatform(g, ALSO_PLATFORM, 'ALSO', state.alsoBounceFrames, clueOn);
    drawTypographicWordPlatform(g, TC_PLATFORM, '*T&C', state.tcBounceFrames, clueOn);
  },
};

export default levelFinePrint;
