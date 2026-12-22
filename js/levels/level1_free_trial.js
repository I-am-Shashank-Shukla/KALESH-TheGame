import { COLORS, LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// ─── Arena Constants (30 x 16.875 Paper-Ink Tile Grid) ───────────────────────
const SPAWN_X_T = 1.6;
const HERO_H_T = PHYSICS.PLAYER_HEIGHT / TILE; // 1.0625t (34px)

const FLOOR_START_END_T = 9.0;

// Beat 1: SLIDING_LANDING (11.0 .. 14.5t -> slides +1.4t right to 12.4 .. 15.9t @ 10t/s)
const GAP_1_START_T = 9.0;
const SLIDE_INIT_X_T = 11.0;
const SLIDE_W_T = 3.5;
const SLIDE_DELTA_T = 1.4;
const SLIDE_TARGET_X_T = SLIDE_INIT_X_T + SLIDE_DELTA_T; // 12.4t (gap widens 2.0t -> 3.4t)
const SLIDE_SPEED_T_S = 10.0;
const SLIDE_TRIGGER_X_T = 9.2;

const FLOOR_MID_START_T = 15.9;
const FLOOR_MID_END_T = 29.8;

// Beat 2: Shy Exit Door (starts 22.0t -> scoots +4.8t to 26.8t @ 14t/s, drops spike 21.8..22.8t)
const DOOR_INIT_X_T = 22.0;
const DOOR_TARGET_X_T = 26.8;
const DOOR_W_T = 1.5;
const DOOR_H_T = 2.25;
const DOOR_SPEED_T_S = 14.0;
const DOOR_TRIGGER_X_T = 19.8;

const SHY_SPIKE_X_T = 21.8;
const SHY_SPIKE_W_T = 1.0; // 21.8 .. 22.8t
const SHY_SPIKE_H_T = 0.72;

const SHY_SPIKE_HAZARD_BOX = Object.freeze({
  x: tx(SHY_SPIKE_X_T) + 4,
  y: FLOOR_Y - th(SHY_SPIKE_H_T) + 4,
  w: tw(SHY_SPIKE_W_T) - 8,
  h: th(SHY_SPIKE_H_T) - 4,
});

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, HERO_H_T),
});

let state = null;

function buildAttemptState() {
  const floorStart = {
    id: 'l02_floor_start',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(FLOOR_START_END_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const slidingLanding = {
    id: 'l02_sliding_landing',
    x: tx(SLIDE_INIT_X_T),
    y: FLOOR_Y,
    w: tw(SLIDE_W_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const floorMid = {
    id: 'l02_floor_mid',
    x: tx(FLOOR_MID_START_T),
    y: FLOOR_Y,
    w: tw(FLOOR_MID_END_T - FLOOR_MID_START_T),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };

  return {
    tick: 0,
    elapsed: 0,
    disposed: false,
    platforms: [floorStart, slidingLanding, floorMid],
    slidingLanding,
    floorSlid: false,
    slidingActive: false,
    doorRan: false,
    doorRunning: false,
    doorX_t: DOOR_INIT_X_T,
    spikePopped: false,
    spikeAnim: 0,
    wasGrounded: true,
    jump1Recorded: false,
    echoGhost: null,
  };
}

function makeExitDescriptor(doorX_t, running) {
  return {
    ...rectTiles({ x: doorX_t, y: 0, w: DOOR_W_T, h: DOOR_H_T }),
    fake: false,
    hidden: false,
    disabled: Boolean(running),
    customRender: true,
  };
}

function syncWorld(ctx) {
  if (!ctx?.world?.level || !state) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = [];
  ctx.world.level.exit = makeExitDescriptor(state.doorX_t, state.doorRunning);
}

function drawPaperFloorBlock(g, x, w, { sliding = false, skidActive = false } = {}) {
  // Paper-Ink base block
  g.fillStyle = COLORS.PLATFORM_FILL;
  g.fillRect(x, FLOOR_Y, w, FLOOR_H);

  // Subtle vertical drafting tile lines inside slab
  g.strokeStyle = 'rgba(20, 20, 20, 0.08)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = Math.ceil(x / TILE) * TILE; gx < x + w; gx += TILE) {
    g.moveTo(gx + 0.5, FLOOR_Y + 6);
    g.lineTo(gx + 0.5, FLOOR_Y + FLOOR_H);
  }
  g.stroke();

  // Crisp top ink crust
  g.fillStyle = sliding ? '#FFE853' : '#DCD6C8';
  g.fillRect(x, FLOOR_Y, w, 7);

  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(x, FLOOR_Y, w, FLOOR_H);

  if (sliding) {
    g.fillStyle = COLORS.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(
      i18n.pick(skidActive ? 'SLIPPED AWAY >>' : '100% SOLID?', skidActive ? 'KHISAK GAYA >>' : '100% PAKKA?'),
      x + w * 0.5,
      FLOOR_Y + 24
    );
  }
}

function drawGap1PitAndSpikes(g) {
  const gx = tx(GAP_1_START_T);
  const rightWallX = state.slidingLanding.x;
  const pitW = Math.max(tw(2.0), rightWallX - gx);

  // Recessed chasm backdrop (draws cleanly beneath overhanging sliding block)
  const pitMaxEnd = tx(SLIDE_TARGET_X_T);
  const fullSpanW = pitMaxEnd - gx;

  g.fillStyle = '#E6E0D2';
  g.fillRect(gx, FLOOR_Y + 2, fullSpanW, FLOOR_H - 2);

  // Crisp pit border lines
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(gx, FLOOR_Y);
  g.lineTo(gx, LOGICAL_HEIGHT);
  g.stroke();

  // Sharp Paper-Ink Vermilion spikes along pit floor (y = 486..540)
  const spikeTopY = FLOOR_Y + 46;
  const spikeBaseY = FLOOR_Y + FLOOR_H;
  const spikeW = 18;
  const count = Math.ceil(fullSpanW / spikeW);
  for (let i = 0; i < count; i++) {
    const sx = gx + i * spikeW;
    if (sx >= pitMaxEnd) break;
    const sw = Math.min(spikeW, pitMaxEnd - sx);
    g.fillStyle = COLORS.HAZARD_VERMILION;
    g.beginPath();
    g.moveTo(sx, spikeBaseY);
    g.lineTo(sx + sw * 0.5, spikeTopY);
    g.lineTo(sx + sw, spikeBaseY);
    g.closePath();
    g.fill();
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    g.stroke();
  }

  // Skid motion marks inside widened gap once slid
  if (state.floorSlid) {
    g.fillStyle = 'rgba(20, 20, 20, 0.35)';
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${(pitW / TILE).toFixed(1)}t`, gx + pitW * 0.5, FLOOR_Y + 22);
  }
}

function drawShySpike(g) {
  if (!state.spikePopped) return;

  const sx = tx(SHY_SPIKE_X_T);
  const sw = tw(SHY_SPIKE_W_T);
  const fullH = th(SHY_SPIKE_H_T);
  const curH = Math.max(4, fullH * Math.min(1, state.spikeAnim));

  g.save();
  // Drop base highlight
  g.fillStyle = COLORS.INK;
  g.fillRect(sx - 2, FLOOR_Y - 2, sw + 4, 4);

  // Single sharp Paper-Ink spike
  g.fillStyle = COLORS.HAZARD_VERMILION;
  g.beginPath();
  g.moveTo(sx + 1, FLOOR_Y);
  g.lineTo(sx + sw * 0.5, FLOOR_Y - curH);
  g.lineTo(sx + sw - 1, FLOOR_Y);
  g.closePath();
  g.fill();

  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.stroke();

  // Inner sharp comic shine
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.moveTo(sx + sw * 0.44, FLOOR_Y - 4);
  g.lineTo(sx + sw * 0.5, FLOOR_Y - curH * 0.72);
  g.lineTo(sx + sw * 0.54, FLOOR_Y - 4);
  g.closePath();
  g.fill();
  g.restore();
}

function drawShyExitDoor(g) {
  const doorRect = rectTiles({ x: state.doorX_t, y: 0, w: DOOR_W_T, h: DOOR_H_T });
  const { x, y, w, h } = doorRect;

  g.save();

  // Faint Paper-Ink ghost footprint left behind at 22.0t when door scoots away
  if (state.doorRan) {
    const ghostRect = rectTiles({ x: DOOR_INIT_X_T, y: 0, w: DOOR_W_T, h: DOOR_H_T });
    g.setLineDash([5, 4]);
    g.strokeStyle = 'rgba(20, 20, 20, 0.28)';
    g.lineWidth = 2;
    g.strokeRect(ghostRect.x, ghostRect.y, ghostRect.w, ghostRect.h);
    g.setLineDash([]);
  }

  // Animated comic motion lines behind scooting door
  if (state.doorRunning) {
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const ly = y + 16 + i * 20;
      const lx = x - 10 - ((state.tick * 4 + i * 9) % 18);
      g.beginPath();
      g.moveTo(lx - 18, ly);
      g.lineTo(lx, ly);
      g.stroke();
    }
  }

  // Hard Paper-Ink drop shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(x + 5, y + 5, w, h);

  // Emerald door frame & inner panel
  g.fillStyle = COLORS.EXIT_EMERALD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  g.fillStyle = '#059669';
  g.fillRect(x + 8, y + 20, w - 16, h - 24);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.strokeRect(x + 8, y + 20, w - 16, h - 24);

  // Brass knob
  g.fillStyle = '#FFE853';
  g.beginPath();
  g.arc(x + w - 11, y + h * 0.56, 3.8, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Top "EXIT" badge
  g.fillStyle = COLORS.INK;
  g.fillRect(x + 4, y + 4, w - 8, 13);
  g.fillStyle = '#FFFFFF';
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('EXIT', x + w * 0.5, y + 11);

  if (state.doorRan) {
    const bubbleY = y - 22;
    g.fillStyle = COLORS.CARD_WHITE;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    const tagW = 86;
    const tagX = Math.min(LOGICAL_WIDTH - tagW - 6, x + w * 0.5 - tagW * 0.5);
    g.fillRect(tagX, bubbleY, tagW, 18);
    g.strokeRect(tagX, bubbleY, tagW, 18);
    g.fillStyle = COLORS.INK;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.fillText(
      state.doorRunning ? i18n.pick('RUN AWAY!! 💨', 'BHAAGO!! 💨') : i18n.pick('MADE IT? 👀', 'AA GAYA? 👀'),
      tagX + tagW * 0.5,
      bubbleY + 9.5
    );
  }

  g.restore();
}

const level2BharosaMatKar = {
  id: 1,
  slot: 1,
  slug: 'free_trial',
  code: 'LVL 02',
  name: 'Bharosa Mat Kar',
  title: 'LVL 02 — BHAROSA MAT KAR',
  clearTitle: 'LVL 02 CLEARED!',
  narratorIntro: 'Bilkul aasaan jump hai bhai... zameen pe bharosa rakh.',
  narratorShame: 'Pehle zameen khiski, phir darwaza bhaaga. Sab dekha humne.',
  narratorZeroDeath: 'Zero deaths? Lagta hai tumne pehle hi sab kuch dekh rakha tha.',
  spawn: SPAWN_POS,
  exit: makeExitDescriptor(DOOR_INIT_X_T, false),
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    buttonLabel: 'CLUE? 🤡',
    text: 'Pehla floor jump maarte hi thoda aage khisak jaata hai — bilkul kinare se daud ke jump maar! Aage darwaza paas jaate hi bhaag jaayega aur apni jagah spike chhod dega — uss spike ke upar kood ke aage darwaze mein ghus jaa!',
  },
  roasts: [
    'Zameen ne hi saath chhod diya! 🕳️',
    'Darwaza bhaag gaya aur spike chhod gaya! 🌵😂',
    'Bharosa mat kar bhai, KALESH hai yeh! 🤡',
  ],

  init(ctx) {
    state = buildAttemptState();
    syncWorld(ctx);
  },

  onRespawn(ctx) {
    state = buildAttemptState();
    syncWorld(ctx);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.tick += 1;
    state.elapsed += dt;

    const hero = ctx.hero;
    const heroX_t = pxToTileX(hero.x);
    const groundedNow = Boolean(hero.grounded);
    if (!state.jump1Recorded && !state.wasGrounded && groundedNow && heroX_t >= 2.2) {
      state.jump1Recorded = true;
      state.echoGhost = {
        x: hero.x,
        y: hero.y,
        w: hero.w,
        h: hero.h,
      };
    }
    state.wasGrounded = groundedNow;

    // ─── BEAT 1: Sliding Landing Floor (hero.x >= 9.2t -> +1.4t rightward) ───
    if (!state.floorSlid && heroX_t >= SLIDE_TRIGGER_X_T) {
      state.floorSlid = true;
      state.slidingActive = true;
      const slideSfx = ctx.audio?.hasSound?.('cartoon_tiptoe') ? 'cartoon_tiptoe' : 'click';
      ctx.audio?.play?.(slideSfx);
      ctx.ui?.showToast?.(
        i18n.pick('The floor just slid forward! 😂', 'Floor thoda aage khisak gaya! 😂'),
        2200
      );
    }

    if (state.slidingActive) {
      const targetPx = tx(SLIDE_TARGET_X_T);
      state.slidingLanding.x = Math.min(targetPx, state.slidingLanding.x + SLIDE_SPEED_T_S * TILE * dt);
      if (state.slidingLanding.x >= targetPx) {
        state.slidingLanding.x = targetPx;
        state.slidingActive = false;
      }
    }

    // ─── Pit Fall / Spikes inside GAP_1 (x = 9.0 .. state.slidingLanding.x) ─
    const heroCenterX = hero.x + hero.w * 0.5;
    if (
      heroCenterX >= tx(GAP_1_START_T) &&
      heroCenterX <= state.slidingLanding.x + 2 &&
      hero.y + hero.h > FLOOR_Y + 14
    ) {
      if (state.floorSlid) {
        ctx.triggerDeath(
          i18n.pick('Even the ground abandoned you! 🕳️', 'Zameen ne hi saath chhod diya! 🕳️'),
          'faaah',
          { reason: 'floor_slide' }
        );
      } else {
        ctx.triggerDeath(
          i18n.pick('Could not even clear a 2-tile pit?! 🕳️', '2 tile ka gaddha bhi cross nahi hua?! 🕳️'),
          'ghop_ghop',
          { reason: 'pit_1' }
        );
      }
      return;
    }

    // ─── BEAT 2: Shy Exit Door (hero.x >= 19.8t -> scoots to 26.8t + spike) ─
    if (!state.doorRan && heroX_t >= DOOR_TRIGGER_X_T) {
      state.doorRan = true;
      state.doorRunning = true;
      state.spikePopped = true;
      state.spikeAnim = 0.25;

      const scootSfx = ctx.audio?.hasSound?.('cartoon_tiptoe') ? 'cartoon_tiptoe' : 'record_scratch';
      ctx.audio?.play?.(scootSfx);
      ctx.audio?.play?.('bonk');
      ctx.ui?.showToast?.(
        i18n.pick('What is the rush? Walk a bit more! 🚪💨', 'Itni jaldi kya hai? Thoda aur chal! 🚪💨'),
        2300
      );
    }

    if (state.doorRunning) {
      state.doorX_t = Math.min(DOOR_TARGET_X_T, state.doorX_t + DOOR_SPEED_T_S * dt);
      if (state.doorX_t >= DOOR_TARGET_X_T) {
        state.doorX_t = DOOR_TARGET_X_T;
        state.doorRunning = false;
      }
      if (ctx.world?.level?.exit) {
        ctx.world.level.exit = makeExitDescriptor(state.doorX_t, state.doorRunning);
      }
    }

    if (state.spikePopped && state.spikeAnim < 1) {
      state.spikeAnim = Math.min(1, state.spikeAnim + dt * 16);
    }

    if (state.spikePopped && rectsOverlap(hero, SHY_SPIKE_HAZARD_BOX)) {
      ctx.triggerDeath(
        i18n.pick('The door bolted and left a spike! 🌵😂', 'Darwaza bhaag gaya aur spike chhod gaya! 🌵😂'),
        'wrong',
        { reason: 'shy_door_spike' }
      );
      return;
    }
  },

  onDeath(ctx, { reason }) {
    void ctx;
    if (reason === 'pit') {
      if (state?.floorSlid) {
        return {
          reason: 'floor_slide',
          soundKey: 'faaah',
          roast: i18n.pick('Even the ground abandoned you! 🕳️', 'Zameen ne hi saath chhod diya! 🕳️'),
        };
      }
      return {
        reason: 'pit_1',
        soundKey: 'ghop_ghop',
        roast: i18n.pick('Could not even clear a 2-tile pit?! 🕳️', '2 tile ka gaddha bhi cross nahi hua?! 🕳️'),
      };
    }
    return null;
  },

  dispose(ctx) {
    void ctx;
    if (state) state.disposed = true;
  },

  getLevelState() {
    if (!state) return null;
    return {
      floorSlid: state.floorSlid,
      slidingActive: state.slidingActive,
      slidingX_t: pxToTileX(state.slidingLanding.x),
      doorRan: state.doorRan,
      doorRunning: state.doorRunning,
      doorX_t: state.doorX_t,
      spikePopped: state.spikePopped,
    };
  },

  draw(ctx, g) {
    if (!state) return;
    void ctx;

    // 1. Recessed GAP_1 bottom & spikes (partially under overhanging block before slide)
    drawGap1PitAndSpikes(g);

    // 2. Paper-Ink floor blocks
    drawPaperFloorBlock(g, tx(0), tw(FLOOR_START_END_T));
    drawPaperFloorBlock(g, state.slidingLanding.x, state.slidingLanding.w, {
      sliding: true,
      skidActive: state.floorSlid,
    });
    drawPaperFloorBlock(g, tx(FLOOR_MID_START_T), tw(FLOOR_MID_END_T - FLOOR_MID_START_T));

    // 3. Beat 2 Shy Exit Door + pop-up doormat spike
    drawShySpike(g);
    drawShyExitDoor(g);

    // 4. Harmless Jump 1 profiler echo silhouette (no hitbox/physics effect)
    if (state.echoGhost) {
      const eg = state.echoGhost;
      g.save();
      g.strokeStyle = 'rgba(17, 17, 17, 0.36)';
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      g.strokeRect(eg.x, eg.y, eg.w, eg.h);
      g.setLineDash([]);
      g.fillStyle = 'rgba(17, 17, 17, 0.5)';
      g.font = '800 8px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillText('ECHO', eg.x + eg.w * 0.5, eg.y - 3);
      g.restore();
    }
  },
};

export default level2BharosaMatKar;
