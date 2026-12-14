import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Paper-Ink Studio Palette (Zero ctx.filter, Zero Math.random) ─────────
const INK = '#141414';
const PAPER_CREAM = '#F7F5EE';
const PAPER_PLATFORM = '#EFECE4';
const GOLD = '#FACC15';
const GOLD_DEEP = '#D97706';
const CHAI_DARK = '#78350F';
const CHAI_MILK = '#D97706';
const CHAI_FROTH = '#FEF3C7';
const EMERALD = '#10B981';
const EMERALD_DEEP = '#065F46';
const CRIMSON = '#EF4444';
const WHITE = '#FFFFFF';

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const SPAWN_X_T = 1.6;

const FLOOR_START_END_T = 10.5;
const PIT_CHAI_START_T = 10.5;
const PIT_CHAI_END_T = 18.0; // 7.5t warm tea pit
const FLOOR_END_RIGHT_T = 29.8;

// Beat 1: Garam Chai Kettle (x = 7.0t, yUp = 4.6t, pour x = 6.4..7.6t)
const KETTLE_CENTER_X_T = 7.0;
const KETTLE_BOTTOM_Y_T = 4.6;
const KETTLE_TRIGGER_X_T = 5.2;
const POUR_START_X_T = 6.4;
const POUR_END_X_T = 7.6;
const KETTLE_WARN_TICKS = 39; // 0.65s @ 60Hz
const KETTLE_POUR_TICKS = 54; // 0.90s @ 60Hz

// Beat 2: Chai Express (3.4t wide moving ferry docked at 10.6..14.0 -> stops at 12.6 -> docks 14.55)
const CHAI_PLAT_W_T = 3.4;
const CHAI_PLAT_H_T = 0.65;
const CHAI_PLAT_START_X_T = 10.6;
const CHAI_PLAT_STOP_X_T = 12.6;
const CHAI_PLAT_DOCK_X_T = 14.55; // Right edge 17.95t kisses FLOOR_END at 18.0t
const CHAI_PLAT_SPEED_T_S = 4.5;
const CHAI_BREAK_TICKS = 90; // 1.5s @ 60Hz

// Beat 3: Giant Fake VIP Exit (22.4..23.6t trigger) vs Normal Green Exit (27.6t)
const VIP_DOOR_SPEC = Object.freeze({ x: 22.0, y: 0, w: 2.0, h: 2.75 });
const VIP_TRIG_START_T = 22.4;
const VIP_TRIG_END_T = 23.6;
const VIP_TRIG_MAX_UP_T = 1.5;
const VIP_ROOF_SPEC = Object.freeze({ x: 22.1, y: 1.65, w: 1.8, h: 0.3 });

const EXIT_DOOR_SPEC = Object.freeze({ x: 27.6, y: 0, w: 1.35, h: 2.0 });
const EXIT_DOOR = Object.freeze({
  ...rectTiles(EXIT_DOOR_SPEC),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const POUR_HAZARD_BOX = Object.freeze({
  x: tx(POUR_START_X_T) + 4,
  y: FLOOR_Y - th(4.2),
  w: tw(POUR_END_X_T - POUR_START_X_T) - 8,
  h: th(4.2) - 2,
});

// Deterministic steam curl offsets (no Math.random)
const STEAM_X_OFFSETS = Object.freeze([-14, 0, 14]);
const TEA_RIPPLE_OFFSETS = Object.freeze([0.6, 1.8, 3.1, 4.4, 5.7, 6.8]);

let state = null;

function buildAttemptState() {
  const floorStart = {
    id: 'l26_floor_start',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(FLOOR_START_END_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };

  const chaiPlat = {
    id: 'l26_chai_express',
    type: 'solid',
    x: tx(CHAI_PLAT_START_X_T),
    y: FLOOR_Y,
    w: tw(CHAI_PLAT_W_T),
    h: th(CHAI_PLAT_H_T),
    dx: 0,
    dy: 0,
    solid: true,
    customRender: true,
  };

  const floorEnd = {
    id: 'l26_floor_end',
    x: tx(PIT_CHAI_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_END_RIGHT_T - PIT_CHAI_END_T),
    h: FLOOR_H,
    solid: true,
    customRender: true,
  };

  const vipRoof = {
    id: 'l26_vip_roof',
    x: tx(VIP_ROOF_SPEC.x),
    y: FLOOR_Y - th(VIP_ROOF_SPEC.y),
    w: tw(VIP_ROOF_SPEC.w),
    h: th(VIP_ROOF_SPEC.h),
    oneWay: true,
    solid: true,
    customRender: true,
  };

  return {
    tick: 0,
    elapsed: 0,
    disposed: false,
    platforms: [floorStart, chaiPlat, floorEnd, vipRoof],
    chaiPlat,
    vipRoof,

    // Beat 1: Garam Chai Kettle
    kettlePhase: 'idle', // 'idle' | 'warning' | 'pouring' | 'done'
    kettleTicks: 0,

    // Beat 2: Chai Express Ferry
    ferryPhase: 'docked_left', // 'docked_left' | 'moving_1' | 'break' | 'moving_2' | 'docked_right'
    ferryBreakTicks: 0,

    // Beat 3: Fake VIP Cardboard Exit
    vipTriggered: false,
    vipFlapTimer: 0,
  };
}

function getThemeDir(ctx) {
  return ctx?.themeDirector || themeDirector;
}

function syncPlatforms(ctx) {
  if (!ctx?.world?.level || !state) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = { ...EXIT_DOOR };
}

function drawPaperFloor(g, x, w, title = null, titleX = null) {
  g.save();
  // Hard Paper-Ink shadow
  g.fillStyle = INK;
  g.fillRect(x + 4, FLOOR_Y + 4, w, FLOOR_H);

  // Cream floor slab
  g.fillStyle = PAPER_PLATFORM;
  g.fillRect(x, FLOOR_Y, w, FLOOR_H);

  // Crisp top crust band
  g.fillStyle = '#E2DDD1';
  g.fillRect(x, FLOOR_Y, w, 10);

  // Subtle tile dividers
  g.strokeStyle = 'rgba(20, 20, 20, 0.14)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = Math.ceil(x / TILE) * TILE; gx < x + w; gx += TILE) {
    g.moveTo(gx, FLOOR_Y + 10);
    g.lineTo(gx, FLOOR_Y + FLOOR_H);
  }
  g.stroke();

  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, FLOOR_Y, w, FLOOR_H);

  if (title) {
    g.fillStyle = 'rgba(20, 20, 20, 0.45)';
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(title, titleX ?? x + w * 0.5, FLOOR_Y + 26);
  }
  g.restore();
}

function drawChaiKettleBeat1(g) {
  const cx = tx(KETTLE_CENTER_X_T);
  const ky = FLOOR_Y - th(KETTLE_BOTTOM_Y_T);
  const phase = state.kettlePhase;

  const wobbleAngle =
    phase === 'warning'
      ? Math.sin(state.tick * 0.65) * 0.16 - 0.12
      : phase === 'pouring'
        ? -0.42
        : 0;

  // Overhead sign box ("GARAM CHAI ☕") clear above kettle steam
  g.save();
  const signW = 122;
  const signH = 22;
  const signX = cx - signW * 0.5;
  const signY = ky - 78;

  g.fillStyle = INK;
  g.fillRect(signX + 3, signY + 3, signW, signH);
  g.fillStyle = phase === 'warning' || phase === 'pouring' ? GOLD : WHITE;
  g.fillRect(signX, signY, signW, signH);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.strokeRect(signX, signY, signW, signH);

  g.fillStyle = INK;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(
    phase === 'warning'
      ? i18n.pick('SPILLING HOT TEA!', 'CHAI GIR RAHI HAI!')
      : i18n.pick('HOT TEA ☕', 'GARAM CHAI ☕'),
    cx,
    signY + signH * 0.5 + 0.5
  );

  // Offset kettle body slightly right (+14px) so spout tips directly over pour center
  g.translate(cx + 14, ky - 18);
  g.rotate(wobbleAngle);

  // Rising steam wisps when hot
  if (phase !== 'done') {
    g.strokeStyle = 'rgba(120, 53, 15, 0.38)';
    g.lineWidth = 2;
    for (let i = 0; i < STEAM_X_OFFSETS.length; i++) {
      const sx = STEAM_X_OFFSETS[i];
      const wave = Math.sin(state.tick * 0.12 + i * 1.6) * 4;
      g.beginPath();
      g.moveTo(sx, -20);
      g.quadraticCurveTo(sx + wave, -29, sx - wave * 0.5, -36);
      g.stroke();
    }
  }

  // Kettle handle
  g.strokeStyle = INK;
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(14, -4, 11, -Math.PI * 0.45, Math.PI * 0.45);
  g.stroke();

  // Kettle spout (points down-left during pour)
  g.fillStyle = '#D97706';
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-16, -2);
  g.lineTo(-30, -10);
  g.lineTo(-27, -2);
  g.lineTo(-15, 8);
  g.closePath();
  g.fill();
  g.stroke();

  // Kettle body
  g.fillStyle = '#F59E0B';
  g.beginPath();
  g.roundRect(-18, -14, 36, 28, 8);
  g.fill();
  g.stroke();

  // Kettle lid
  g.fillStyle = '#B45309';
  g.fillRect(-12, -18, 24, 5);
  g.strokeRect(-12, -18, 24, 5);
  g.restore();

  // Warning floor dashed guide while tilting
  if (phase === 'warning') {
    const px = tx(POUR_START_X_T);
    const pw = tw(POUR_END_X_T - POUR_START_X_T);
    g.save();
    g.fillStyle = state.tick % 10 < 5 ? 'rgba(239, 68, 68, 0.25)' : 'rgba(250, 204, 21, 0.35)';
    g.fillRect(px, FLOOR_Y - 6, pw, 6);
    g.strokeStyle = CRIMSON;
    g.lineWidth = 1.5;
    g.strokeRect(px, FLOOR_Y - 6, pw, 6);
    g.restore();
  }

  // Vertical hot tea pour column + splash puddle
  if (phase === 'pouring') {
    const px = tx(POUR_START_X_T);
    const pw = tw(POUR_END_X_T - POUR_START_X_T);
    const progress = Math.min(1, state.kettleTicks / 8);
    const colTop = ky - 8;
    const colBottom = FLOOR_Y;
    const drawH = (colBottom - colTop) * progress;

    g.save();
    g.fillStyle = CHAI_MILK;
    g.fillRect(px + 3, colTop, pw - 6, drawH);
    g.fillStyle = CHAI_FROTH;
    g.fillRect(px + pw * 0.42, colTop, 5, drawH);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(px + 3, colTop, pw - 6, drawH);

    // Puddle splash ripples on floor
    if (progress > 0.75) {
      const rippleW = Math.sin(state.tick * 0.45) * 4;
      g.fillStyle = CHAI_MILK;
      g.fillRect(px - 4 - rippleW * 0.5, FLOOR_Y - 10, pw + 8 + rippleW, 10);
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.strokeRect(px - 4 - rippleW * 0.5, FLOOR_Y - 10, pw + 8 + rippleW, 10);
    }
    g.restore();
  }
}

function drawChaiPitAndExpress(g) {
  const pitX = tx(PIT_CHAI_START_T);
  const pitW = tw(PIT_CHAI_END_T - PIT_CHAI_START_T);

  // Bubbly warm chai pond along pit bottom
  g.save();
  const pondY = FLOOR_Y + 48;
  g.fillStyle = CHAI_DARK;
  g.fillRect(pitX, pondY, pitW, LOGICAL_HEIGHT - pondY);
  g.fillStyle = CHAI_MILK;
  g.fillRect(pitX, pondY, pitW, 12);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(pitX, pondY);
  g.lineTo(pitX + pitW, pondY);
  g.stroke();

  g.fillStyle = CHAI_FROTH;
  for (let i = 0; i < TEA_RIPPLE_OFFSETS.length; i++) {
    const rx = pitX + tw(TEA_RIPPLE_OFFSETS[i]) + Math.sin(state.tick * 0.08 + i) * 6;
    g.fillRect(rx, pondY + 3, 14, 4);
  }

  // Chai Express Platform
  const p = state.chaiPlat;
  const onBreak = state.ferryPhase === 'break';

  g.fillStyle = INK;
  g.fillRect(p.x + 4, p.y + 4, p.w, p.h);

  g.fillStyle = onBreak ? '#FDE68A' : GOLD;
  g.fillRect(p.x, p.y, p.w, p.h);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.strokeRect(p.x, p.y, p.w, p.h);

  g.fillStyle = INK;
  g.font = '900 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(i18n.pick('TEA EXPRESS', 'CHAI EXPRESS'), p.x + p.w * 0.5, p.y + p.h * 0.5 + 0.5);

  // "TEA BREAK — 2 SEC ☕" comic bubble right above platform during pause
  if (onBreak) {
    const bw = 158;
    const bh = 28;
    const bx = Math.round(p.x + p.w * 0.5 - bw * 0.5);
    const by = p.y - 78;
    const bob = Math.sin(state.tick * 0.25) * 2;

    g.fillStyle = INK;
    g.fillRect(bx + 3, by + 3 + bob, bw, bh);
    g.fillStyle = WHITE;
    g.fillRect(bx, by + bob, bw, bh);
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(bx, by + bob, bw, bh);

    // Little pointer tick
    g.fillStyle = WHITE;
    g.fillRect(bx + bw * 0.5 - 4, by + bh - 1 + bob, 8, 6);
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(bx + bw * 0.5 - 4, by + bh + bob);
    g.lineTo(bx + bw * 0.5, by + bh + 6 + bob);
    g.lineTo(bx + bw * 0.5 + 4, by + bh + bob);
    g.stroke();

    g.fillStyle = CHAI_DARK;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.fillText(i18n.pick('TEA BREAK — 2 SEC ☕', 'CHAI BREAK — 2 SEC ☕'), bx + bw * 0.5, by + bh * 0.5 + bob + 0.5);
  }
  g.restore();
}

function drawVipAndRealExitDoors(g) {
  // 1. Giant Fake VIP Cardboard Cutout (x = 22.0..24.0)
  const vipRect = rectTiles(VIP_DOOR_SPEC);
  const flapAngle = state.vipTriggered ? Math.min(1.2, state.vipFlapTimer * 5) : 0;

  g.save();
  // Cardboard prop easel behind doorway so players notice it's cardboard on close look
  g.fillStyle = '#92400E';
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(vipRect.x + vipRect.w - 4, vipRect.y + 18);
  g.lineTo(vipRect.x + vipRect.w + 14, FLOOR_Y);
  g.lineTo(vipRect.x + vipRect.w + 6, FLOOR_Y);
  g.lineTo(vipRect.x + vipRect.w - 4, vipRect.y + 30);
  g.closePath();
  g.fill();
  g.stroke();

  g.translate(vipRect.x + vipRect.w * 0.5, vipRect.y + vipRect.h);
  g.rotate(flapAngle);
  g.translate(-(vipRect.x + vipRect.w * 0.5), -(vipRect.y + vipRect.h));

  // Hard ink shadow
  g.fillStyle = INK;
  g.fillRect(vipRect.x + 5, vipRect.y + 5, vipRect.w, vipRect.h);

  // Flashy gold cardboard door
  g.fillStyle = GOLD;
  g.fillRect(vipRect.x, vipRect.y, vipRect.w, vipRect.h);
  g.fillStyle = '#FEF08A';
  g.fillRect(vipRect.x + 8, vipRect.y + 10, vipRect.w - 16, vipRect.h - 14);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.strokeRect(vipRect.x, vipRect.y, vipRect.w, vipRect.h);

  // Walkable cardboard top roof rail accent
  g.fillStyle = GOLD_DEEP;
  g.fillRect(vipRect.x - 2, vipRect.y + vipRect.h - th(VIP_ROOF_SPEC.y), vipRect.w + 4, 6);
  g.strokeRect(vipRect.x - 2, vipRect.y + vipRect.h - th(VIP_ROOF_SPEC.y), vipRect.w + 4, 6);

  // Banner on top of VIP Door
  const bannerW = 104;
  const bannerH = 22;
  const bx = vipRect.x + vipRect.w * 0.5 - bannerW * 0.5;
  const by = vipRect.y - 28;
  g.fillStyle = INK;
  g.fillRect(bx + 3, by + 3, bannerW, bannerH);
  g.fillStyle = state.tick % 20 < 10 ? GOLD : '#FEF08A';
  g.fillRect(bx, by, bannerW, bannerH);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.strokeRect(bx, by, bannerW, bannerH);

  g.fillStyle = INK;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('⭐ VIP EXIT ⭐', bx + bannerW * 0.5, by + bannerH * 0.5 + 0.5);

  g.fillStyle = INK;
  g.font = '900 10px "JetBrains Mono", monospace';
  g.fillText('FREE', vipRect.x + vipRect.w * 0.5, vipRect.y + vipRect.h * 0.56);
  g.restore();

  // 2. Real Smaller Normal Green Exit Door (x = 27.6)
  const ex = EXIT_DOOR;
  g.save();
  g.fillStyle = INK;
  g.fillRect(ex.x + 4, ex.y + 4, ex.w, ex.h);

  g.fillStyle = EMERALD;
  g.fillRect(ex.x, ex.y, ex.w, ex.h);
  g.fillStyle = EMERALD_DEEP;
  g.fillRect(ex.x + 5, ex.y + 14, ex.w - 10, ex.h - 18);
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  g.strokeRect(ex.x, ex.y, ex.w, ex.h);

  g.fillStyle = GOLD;
  g.beginPath();
  g.arc(ex.x + ex.w - 9, ex.y + ex.h * 0.58, 3, 0, Math.PI * 2);
  g.fill();

  // Crisp Paper-Ink pill above Normal Exit (well clear of mobile bottom-right JUMP button)
  const normW = 80;
  const normH = 18;
  const normX = Math.min(LOGICAL_WIDTH - normW - 8, ex.x + ex.w * 0.5 - normW * 0.5);
  const normY = ex.y - 26;
  g.fillStyle = INK;
  g.fillRect(normX + 2, normY + 2, normW, normH);
  g.fillStyle = WHITE;
  g.fillRect(normX, normY, normW, normH);
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.strokeRect(normX, normY, normW, normH);

  g.fillStyle = EMERALD_DEEP;
  g.font = '900 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('NORMAL EXIT', normX + normW * 0.5, normY + normH * 0.5 + 0.5);
  g.restore();
}

export default {
  id: 25,
  slot: 25,
  slug: 'chai_break',
  code: 'LVL 26',
  name: 'CHAI BREAK',
  title: 'LVL 26 — CHAI BREAK',
  clearTitle: 'LVL 26 CLEARED!',
  chapter: 2,
  isChapter2: true,
  hideThemeOsd: true,
  narratorIntro: 'Thak gaya hoga na? Ek cup garam chai pi le!',
  narratorZeroDeath: 'Bina chai jalaye nikal gaya? Sabar ka phal meetha!',
  spawn: SPAWN_POS,
  exit: { ...EXIT_DOOR },
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: "1) Chai girne se pehle ruk jaa ya tez nikal jaa. 2) Platform beech mein 'Chai Break' lega — koodna mat, bas 2 second ruk jaa woh khud aage le jaayega! 3) Bada VIP Exit nakli hai, uske upar se kood ke aage wale chhote Green Door mein jaa!",
  },
  roasts: [
    'Chai se jal gaya ya sabar toot gaya? ☕😂',
    'VIP dekh ke laalach aa gaya na? 🚪🤡',
    'Chai Break mein jaldi kiska kaam banta hai bhai!',
  ],

  init(ctx) {
    state = buildAttemptState();
    syncPlatforms(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
  },

  onRespawn(ctx) {
    state = buildAttemptState();
    syncPlatforms(ctx);
    getThemeDir(ctx).setEra(THEME_ERAS.PAPER, { forceImmediate: true });
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.tick += 1;
    state.elapsed += dt;
    if (state.vipTriggered) {
      state.vipFlapTimer += dt;
    }

    const hero = ctx.hero;
    const heroCenterT = pxToTileX(hero.x + hero.w * 0.5);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // ─── BEAT 1: Garam Chai Kettle (wobble 0.65s -> pour 0.90s -> vanish) ───
    if (state.kettlePhase === 'idle' && heroCenterT >= KETTLE_TRIGGER_X_T) {
      state.kettlePhase = 'warning';
      state.kettleTicks = 0;
      ctx.audio?.play?.('cartoon_tiptoe');
      ctx.setNarrator?.(i18n.pick('HOT TEA POURING!', 'CHAI GIR RAHI HAI!'), 1200);
    } else if (state.kettlePhase === 'warning') {
      state.kettleTicks += 1;
      if (state.kettleTicks >= KETTLE_WARN_TICKS) {
        state.kettlePhase = 'pouring';
        state.kettleTicks = 0;
        ctx.audio?.play?.('paint_bucket_splash');
      }
    } else if (state.kettlePhase === 'pouring') {
      state.kettleTicks += 1;
      if (rectsOverlap(hero, POUR_HAZARD_BOX)) {
        ctx.triggerDeath(
          i18n.pick('The tea was boiling! Wait 1 second! ☕😂', 'Chai garam thi bhai! 1 second ruk jaata! ☕😂'),
          'sarcastic_claps',
          { reason: 'garam_chai' }
        );
        return;
      }
      if (state.kettleTicks >= KETTLE_POUR_TICKS) {
        state.kettlePhase = 'done';
      }
    }

    // ─── BEAT 2: Lazy Tea Express Platform ───────────────────────────────
    const plat = state.chaiPlat;
    plat.dx = 0;
    plat.dy = 0;

    if (state.ferryPhase === 'docked_left') {
      const onPlat =
        hero.standingPlatform === plat ||
        (hero.grounded &&
          heroBottomUpT <= 0.15 &&
          heroCenterT >= CHAI_PLAT_START_X_T + 0.5 &&
          heroCenterT <= CHAI_PLAT_START_X_T + CHAI_PLAT_W_T);
      if (onPlat) {
        state.ferryPhase = 'moving_1';
      }
    } else if (state.ferryPhase === 'moving_1') {
      const targetX = tx(CHAI_PLAT_STOP_X_T);
      const stepPx = tw(CHAI_PLAT_SPEED_T_S) * dt;
      const nextX = Math.min(targetX, plat.x + stepPx);
      plat.dx = nextX - plat.x;
      plat.x = nextX;
      if (plat.x >= targetX - 0.5) {
        plat.x = targetX;
        state.ferryPhase = 'break';
        state.ferryBreakTicks = 0;
        ctx.audio?.play?.('goofy_clown_horn');
        ctx.setNarrator?.(i18n.pick('TEA BREAK — 2 SEC ☕', 'CHAI BREAK — 2 SEC ☕'), 1800);
      }
    } else if (state.ferryPhase === 'break') {
      state.ferryBreakTicks += 1;
      if (state.ferryBreakTicks >= CHAI_BREAK_TICKS) {
        state.ferryPhase = 'moving_2';
        ctx.audio?.play?.('yaad_aya');
        ctx.setNarrator?.(i18n.pick('BREAK OVER — LET’S ROLL!', 'CHALO BHAI!'), 1400);
      }
    } else if (state.ferryPhase === 'moving_2') {
      const targetX = tx(CHAI_PLAT_DOCK_X_T);
      const stepPx = tw(CHAI_PLAT_SPEED_T_S) * dt;
      const nextX = Math.min(targetX, plat.x + stepPx);
      plat.dx = nextX - plat.x;
      plat.x = nextX;
      if (plat.x >= targetX - 0.5) {
        plat.x = targetX;
        state.ferryPhase = 'docked_right';
      }
    }

    // Panic drop into Chai Pit (10.5 .. 18.0t)
    if (
      heroCenterT > PIT_CHAI_START_T &&
      heroCenterT < PIT_CHAI_END_T &&
      hero.y + hero.h > FLOOR_Y + 26
    ) {
      ctx.triggerDeath(
        i18n.pick('Should have waited! The ferry moves again after its tea break! ☕🤡', 'Arre ruk jaata! Platform chai pee ke aage jaata hai! ☕🤡'),
        'sarcastic_claps',
        { reason: 'chai_panic_pit' }
      );
      return;
    }

    // ─── BEAT 3: Giant VIP Exit Cardboard Trap (22.4..23.6t, yUp < 1.5t) ────
    if (
      !state.vipTriggered &&
      heroCenterT >= VIP_TRIG_START_T &&
      heroCenterT <= VIP_TRIG_END_T &&
      heroBottomUpT < VIP_TRIG_MAX_UP_T
    ) {
      state.vipTriggered = true;
      state.vipFlapTimer = 0;
      ctx.audio?.play?.('goofy_clown_horn');
      ctx.triggerDeath(
        i18n.pick('That VIP Exit was cardboard! Jump over it to the small green Exit! 🚪😂', 'VIP Exit nakli tha! Upar se kood ke chhote Green Door mein jaa! 🚪😂'),
        'sarcastic_claps',
        { reason: 'vip_cardboard' }
      );
      return;
    }
  },

  onExit(ctx) {
    ctx.audio?.play?.('yaad_aya');
    return true;
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'pit') {
      return {
        reason: 'chai_panic_pit',
        soundKey: 'sarcastic_claps',
        roast: i18n.pick('Should have waited! The ferry moves again after its tea break! ☕🤡', 'Arre ruk jaata! Platform chai pee ke aage jaata hai! ☕🤡'),
      };
    }
    return null;
  },

  dispose(ctx) {
    getThemeDir(ctx).reset();
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    return {
      kettlePhase: state.kettlePhase,
      kettleTicks: state.kettleTicks,
      ferryPhase: state.ferryPhase,
      ferryBreakTicks: state.ferryBreakTicks,
      chaiPlatX: pxToTileX(state.chaiPlat.x),
      vipTriggered: state.vipTriggered,
    };
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5).toFixed(2);
    return [
      `L26 X=${hx}t Kettle=${state.kettlePhase} Ferry=${state.ferryPhase} VIP=${state.vipTriggered}`,
    ];
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    drawPaperFloor(g, tx(0), tw(FLOOR_START_END_T), i18n.pick('TEA BREAK CAFE', 'CHAI BREAK CAFE'), tx(8.4));
    drawChaiKettleBeat1(g);
    drawChaiPitAndExpress(g);
    drawPaperFloor(
      g,
      tx(PIT_CHAI_END_T),
      tw(FLOOR_END_RIGHT_T - PIT_CHAI_END_T),
      'VIP SECTION',
      tx(22.8)
    );
    drawVipAndRealExitDoors(g);
  },
};
