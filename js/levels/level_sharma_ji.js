import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, LOGICAL_HEIGHT, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// ─── Geometry (30 x 16.875 Tiles) ────────────────────────────────────────────
const START_END_X = 8.0;
const DEST_START_X = 22.0; // 14.0t wide unjumpable pit

const SHARMA_W_TILES = 1.0;
const SHARMA_H_TILES = 1.6;
const SHARMA_SPAWN_X = 4.5;
const SHARMA_GOAL_X = 24.5;

// Exact deterministic frame timeline (60Hz fixed step, zero Math.random)
const PAD1_TOUCH_F = 48; // 0.80s
const PAD1_RIG_F = 54; // 0.90s
const PAD2_TOUCH_F = 90; // 1.50s
const PAD2_RIG_F = 96; // 1.60s
const PAD3_TOUCH_F = 132; // 2.20s
const PAD3_RIG_F = 138; // 2.30s
const SHARMA_ARRIVE_F = 180; // 3.00s
const ROPE_SNAP_F = 228; // 3.80s
const BANNER_LAND_F = 252; // 4.20s (0.40s slam)

const BANNER_HANG_X = 8.2;
const BANNER_HANG_W = 13.6;
const BANNER_HANG_TOP_T = 9.0;
const BANNER_H_TILES = 1.6;

const INK_DARK = '#1E1D1A';
const GOLD_FILL = '#FACC15';
const DANGER_RED = '#F04E36';

// Deterministic dust puff presets along banner edges on slam impact
const SLAM_PUFFS = Object.freeze([
  { xT: 8.2, vx: -65, vy: -85, size: 7 },
  { xT: 10.5, vx: -35, vy: -95, size: 6 },
  { xT: 15.0, vx: 0, vy: -105, size: 8 },
  { xT: 19.5, vx: 35, vy: -95, size: 6 },
  { xT: 21.8, vx: 65, vy: -85, size: 7 },
]);

const START_FLOOR = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(START_END_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'START FLOOR',
});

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
  ...rectTiles({ x: 28.5, y: 0, w: 1.4, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function buildPads() {
  return [
    {
      id: 'sharma-pad-1',
      label: 'PAD 1',
      ...rectTiles({ x: 9.5, y: 0.8 - 0.6, w: 2.0, h: 0.6 }),
      type: 'solid',
      customRender: true,
      broken: false,
      rigged: false,
      crushed: false,
      collapsing: false,
      collapseOffsetPx: 0,
      rigFrame: PAD1_RIG_F,
    },
    {
      id: 'sharma-pad-2',
      label: 'PAD 2',
      ...rectTiles({ x: 13.5, y: 0.8 - 0.6, w: 2.0, h: 0.6 }),
      type: 'solid',
      customRender: true,
      broken: false,
      rigged: false,
      crushed: false,
      collapsing: false,
      collapseOffsetPx: 0,
      rigFrame: PAD2_RIG_F,
    },
    {
      id: 'sharma-pad-3',
      label: 'PAD 3',
      ...rectTiles({ x: 17.5, y: 0.8 - 0.6, w: 2.0, h: 0.6 }),
      type: 'solid',
      customRender: true,
      broken: false,
      rigged: false,
      crushed: false,
      collapsing: false,
      collapseOffsetPx: 0,
      rigFrame: PAD3_RIG_F,
    },
  ];
}

function buildBannerBridge() {
  return {
    id: 'sharma-banner-bridge',
    label: 'TOPPER BRIDGE',
    x: tx(START_END_X),
    y: tyFromFloor(0, 0),
    w: tw(DEST_START_X - START_END_X),
    h: FLOOR_H,
    broken: true, // solid only once banner slams flat across pit at t=4.2s
    type: 'solid',
    customRender: true,
  };
}

function makeState() {
  return {
    frameCount: 0,
    sharmaX: SHARMA_SPAWN_X,
    sharmaYUp: 0,
    sharmaArrived: false,
    sharmaSquashed: false,
    sharmaFlexing: false,
    ropesSnapped: false,
    bannerLanded: false,
    bannerX: tx(BANNER_HANG_X),
    bannerY: FLOOR_Y - th(BANNER_HANG_TOP_T),
    bannerW: tw(BANNER_HANG_W),
    bannerH: th(BANNER_H_TILES),
    pads: buildPads(),
    bannerBridge: buildBannerBridge(),
    dustPuffs: [],
    squashBounceFrames: 0,
    disposed: false,
  };
}

let state = makeState();

function lerp(a, b, u) {
  return a + (b - a) * Math.max(0, Math.min(1, u));
}

function quadArcYUp(startYUp, endYUp, peakLift, u) {
  const linear = lerp(startYUp, endYUp, u);
  return linear + peakLift * 4 * u * (1 - u);
}

function computeSharmaPos(f) {
  if (f <= 27) {
    // Run across Starting Floor: 4.5 -> 7.8
    return { x: lerp(SHARMA_SPAWN_X, 7.8, f / 27), yUp: 0 };
  }
  if (f <= PAD1_TOUCH_F) {
    // Hop 1: (7.8, 0) -> Pad 1 (10.0, 0.8)
    const u = (f - 27) / (PAD1_TOUCH_F - 27);
    return { x: lerp(7.8, 10.0, u), yUp: quadArcYUp(0, 0.8, 1.9, u) };
  }
  if (f <= PAD1_RIG_F) {
    // Step on Pad 1: 10.0 -> 10.8
    const u = (f - PAD1_TOUCH_F) / (PAD1_RIG_F - PAD1_TOUCH_F);
    return { x: lerp(10.0, 10.8, u), yUp: 0.8 };
  }
  if (f <= PAD2_TOUCH_F) {
    // Hop 2: Pad 1 (10.8, 0.8) -> Pad 2 (14.0, 0.8)
    const u = (f - PAD1_RIG_F) / (PAD2_TOUCH_F - PAD1_RIG_F);
    return { x: lerp(10.8, 14.0, u), yUp: quadArcYUp(0.8, 0.8, 2.2, u) };
  }
  if (f <= PAD2_RIG_F) {
    const u = (f - PAD2_TOUCH_F) / (PAD2_RIG_F - PAD2_TOUCH_F);
    return { x: lerp(14.0, 14.8, u), yUp: 0.8 };
  }
  if (f <= PAD3_TOUCH_F) {
    // Hop 3: Pad 2 (14.8, 0.8) -> Pad 3 (18.0, 0.8)
    const u = (f - PAD2_RIG_F) / (PAD3_TOUCH_F - PAD2_RIG_F);
    return { x: lerp(14.8, 18.0, u), yUp: quadArcYUp(0.8, 0.8, 2.2, u) };
  }
  if (f <= PAD3_RIG_F) {
    const u = (f - PAD3_TOUCH_F) / (PAD3_RIG_F - PAD3_TOUCH_F);
    return { x: lerp(18.0, 18.8, u), yUp: 0.8 };
  }
  if (f < SHARMA_ARRIVE_F) {
    // Final triumph leap: Pad 3 (18.8, 0.8) -> Dest Floor (24.5, 0.0)
    const u = (f - PAD3_RIG_F) / (SHARMA_ARRIVE_F - PAD3_RIG_F);
    return { x: lerp(18.8, SHARMA_GOAL_X, u), yUp: quadArcYUp(0.8, 0.0, 2.8, u) };
  }
  return { x: SHARMA_GOAL_X, yUp: 0 };
}

function getSharmaBox() {
  const x = tx(state.sharmaX);
  const w = tw(SHARMA_W_TILES);
  const h = th(state.sharmaSquashed ? 0.35 : SHARMA_H_TILES);
  const y = FLOOR_Y - th(state.sharmaYUp) - h;
  return { x, y, w, h };
}

// ─── Pure Canvas Paper-Ink Artwork ───────────────────────────────────────────

function drawHangingAndSlammedBanner(g) {
  const bx = state.bannerX;
  const by = state.bannerY;
  const bw = state.bannerW;
  const bh = state.bannerH;

  g.save();

  // Snapping red ropes from ceiling down to banner corners (fair visual clue from frame 0!)
  if (!state.bannerLanded) {
    const leftAnchorX = bx + 26;
    const rightAnchorX = bx + bw - 26;
    const strainX =
      state.frameCount >= 180 && !state.ropesSnapped
        ? Math.sin(state.frameCount * 1.3) * 2.5
        : 0;

    if (!state.ropesSnapped) {
      g.strokeStyle = DANGER_RED;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(leftAnchorX, 0);
      g.lineTo(leftAnchorX + strainX, by);
      g.moveTo(rightAnchorX, 0);
      g.lineTo(rightAnchorX - strainX, by);
      g.stroke();

      // Snap stress spark ticks near t=3.2..3.8s
      if (state.frameCount >= 190) {
        g.strokeStyle = COLORS.INK;
        g.lineWidth = 2;
        for (const rx of [leftAnchorX, rightAnchorX]) {
          g.beginPath();
          g.moveTo(rx - 8, by * 0.45);
          g.lineTo(rx - 2, by * 0.45 - 5);
          g.moveTo(rx + 8, by * 0.55);
          g.lineTo(rx + 2, by * 0.55 + 5);
          g.stroke();
        }
      }
    } else {
      // Torn dangling rope stubs near ceiling
      g.strokeStyle = DANGER_RED;
      g.lineWidth = 3.5;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(leftAnchorX, 0);
      g.lineTo(leftAnchorX - 6, 36);
      g.moveTo(rightAnchorX, 0);
      g.lineTo(rightAnchorX + 6, 36);
      g.stroke();
      g.setLineDash([]);
    }
  }

  // Banner body (renders as golden honour board overhead AND solid gold-rimmed bridge at y=0!)
  g.fillStyle = COLORS.INK;
  g.fillRect(bx + 4, by + 4, bw, bh);

  g.fillStyle = GOLD_FILL;
  g.fillRect(bx, by, bw, bh);

  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(bx, by, bw, bh);

  // Inner honour frame
  const inset = 6;
  g.strokeStyle = INK_DARK;
  g.lineWidth = 1.6;
  g.strokeRect(bx + inset, by + inset, bw - inset * 2, bh - inset * 2);

  // Title engraving inside banner
  g.fillStyle = INK_DARK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cx = bx + bw * 0.5;
  const cy = state.bannerLanded ? FLOOR_Y + Math.min(28, bh * 0.35) : by + bh * 0.5;
  g.font = '800 13px "Space Grotesk", sans-serif';
  g.fillText('SHARMA JI KA BETA', cx, cy - 9);
  g.font = '800 11px "JetBrains Mono", monospace';
  g.fillText('★ 99.9% TOPPER ★', cx, cy + 9);

  g.restore();
}

function drawRiggedPads(g) {
  for (const pad of state.pads) {
    if (pad.crushed) continue;
    const x = pad.x + pad.collapseOffsetPx;
    const y = pad.y + (pad.collapsing ? Math.abs(pad.collapseOffsetPx) * 0.6 : 0);

    g.save();
    // Spring coil beneath pad
    g.strokeStyle = pad.rigged ? DANGER_RED : '#64748B';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(x + pad.w * 0.35, y + pad.h);
    g.lineTo(x + pad.w * 0.65, y + pad.h + 10);
    g.lineTo(x + pad.w * 0.35, y + pad.h + 18);
    g.stroke();

    // Hard shadow
    g.fillStyle = COLORS.INK;
    g.fillRect(x + 3, y + 3, pad.w, pad.h);

    // Pad fill & outline
    g.fillStyle = pad.rigged ? '#FFE4E0' : COLORS.PLATFORM_FILL;
    g.fillRect(x, y, pad.w, pad.h);
    g.strokeStyle = pad.rigged ? DANGER_RED : COLORS.INK;
    g.lineWidth = 3;
    g.strokeRect(x, y, pad.w, pad.h);

    if (pad.rigged) {
      // Jagged crack lines + tiny red warning icon
      g.strokeStyle = DANGER_RED;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + 14, y + 2);
      g.lineTo(x + 22, y + 10);
      g.lineTo(x + 17, y + pad.h - 2);
      g.moveTo(x + pad.w - 16, y + 2);
      g.lineTo(x + pad.w - 24, y + 12);
      g.stroke();

      g.fillStyle = DANGER_RED;
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillText('⚠', x + pad.w * 0.5, y - 3);
    }

    g.restore();
  }
}

function drawSharmaNpc(g) {
  const box = getSharmaBox();
  const cx = box.x + box.w * 0.5;

  g.save();

  if (state.sharmaSquashed) {
    // Pancake-flat golden topper with crooked broken glasses
    g.fillStyle = COLORS.INK;
    g.fillRect(box.x + 2, box.y + 2, box.w + 8, box.h);
    g.fillStyle = GOLD_FILL;
    g.fillRect(box.x - 4, box.y, box.w + 8, box.h);
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    g.strokeRect(box.x - 4, box.y, box.w + 8, box.h);

    // Squished X glasses
    g.strokeStyle = INK_DARK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx - 6, box.y + box.h * 0.48, 3.5, 0, Math.PI * 2);
    g.arc(cx + 6, box.y + box.h * 0.48, 3.5, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    return;
  }

  // Hard shadow
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.roundRect(box.x + 4, box.y + 4, box.w, box.h, 6);
  g.fill();

  // Golden Topper Body
  g.fillStyle = GOLD_FILL;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(box.x, box.y, box.w, box.h, 6);
  g.fill();
  g.stroke();

  // Flexing arms when posing at goal or shoving
  if (state.sharmaArrived || state.sharmaFlexing) {
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(box.x, box.y + 24);
    g.lineTo(box.x - 9, box.y + 16);
    g.lineTo(box.x - 7, box.y + 9);
    g.moveTo(box.x + box.w, box.y + 24);
    g.lineTo(box.x + box.w + 9, box.y + 16);
    g.lineTo(box.x + box.w + 7, box.y + 9);
    g.stroke();
  }

  // Round nerd glasses
  const eyeY = box.y + 16;
  const gR = 5.2;
  g.fillStyle = COLORS.CARD_WHITE;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx - 6.5, eyeY, gR, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(cx + 6.5, eyeY, gR, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // Glasses bridge
  g.beginPath();
  g.moveTo(cx - 1.5, eyeY);
  g.lineTo(cx + 1.5, eyeY);
  g.stroke();

  // Pupils & smug eyebrows
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.arc(cx - 5.5, eyeY, 2, 0, Math.PI * 2);
  g.arc(cx + 7.5, eyeY, 2, 0, Math.PI * 2);
  g.fill();

  // Smug grin
  g.beginPath();
  g.arc(cx, box.y + 27, 5, 0.1 * Math.PI, 0.9 * Math.PI);
  g.stroke();

  // Tiny floating "99.9%" topper tag above head
  const tagY = box.y - 16 + Math.sin(state.frameCount * 0.14) * 2;
  g.fillStyle = COLORS.INK;
  g.fillRect(cx - 20 + 2, tagY - 7 + 2, 40, 14);
  g.fillStyle = COLORS.CARD_WHITE;
  g.fillRect(cx - 20, tagY - 7, 40, 14);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.6;
  g.strokeRect(cx - 20, tagY - 7, 40, 14);
  g.fillStyle = INK_DARK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('99.9%', cx, tagY + 0.5);

  g.restore();
}

function drawSlamDust(g) {
  if (state.dustPuffs.length === 0) return;
  g.save();
  for (const pf of state.dustPuffs) {
    const a = Math.max(0, pf.life / pf.maxLife);
    g.globalAlpha = a;
    g.fillStyle = '#E5E0D5';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(pf.x, pf.y, pf.size * a, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}

const levelSharmaJi = {
  slug: 'sharma_ji',
  slot: 13,
  id: 13,
  code: 'LVL 13',
  name: 'Sharma Ji Ka Beta',
  narratorIntro: 'Dekh Sharma ji ke bete ko, seekh kuch usse!',
  narratorShame: 'Copycat & rank-flex blunders replayed at 2x.',
  narratorZeroDeath: 'Relative meetup cancelled.',
  clearTitle: 'Relative meetup cancelled. 🏆✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: "Sharma ji ke bete ke peeche mat koodo — saare pads rigged hain! 4 second ruko, uska '99.9% TOPPER' banner neeche gir ke bridge ban jayega, phir uske sar pe kood ke aage niklo!",
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...START_FLOOR }, ...state.pads, state.bannerBridge, { ...DEST_FLOOR }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Sharma ji ke bete ki copy mat kar.',
    'Rank 1 ke saamne aukaat mein reh.',
    'Comparison mein hi doob gaye.',
  ],

  /** Telemetry for automated bots & debugging. */
  getLevelState() {
    return {
      frameCount: state.frameCount,
      elapsedS: Number((state.frameCount / 60).toFixed(3)),
      sharmaX: Number(state.sharmaX.toFixed(2)),
      sharmaArrived: state.sharmaArrived,
      sharmaSquashed: state.sharmaSquashed,
      ropesSnapped: state.ropesSnapped,
      bannerLanded: state.bannerLanded,
      padsRigged: state.pads.map((p) => p.rigged),
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.pads[0];
    ctx.world.platforms[2] = state.pads[1];
    ctx.world.platforms[3] = state.pads[2];
    ctx.world.platforms[4] = state.bannerBridge;
    ctx.narrator.say('Dekh Sharma ji ke bete ko, seekh kuch usse!');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.pads[0];
    ctx.world.platforms[2] = state.pads[1];
    ctx.world.platforms[3] = state.pads[2];
    ctx.world.platforms[4] = state.bannerBridge;
    ctx.narrator.say('Dekh Sharma ji ke bete ko, seekh kuch usse!');
  },

  update(ctx, dt) {
    if (state.disposed) return;

    state.frameCount += 1;
    const f = state.frameCount;

    // Advance dust puffs & pad collapse animation deterministically
    for (let i = state.dustPuffs.length - 1; i >= 0; i--) {
      const pf = state.dustPuffs[i];
      pf.life -= dt;
      if (pf.life <= 0) {
        state.dustPuffs.splice(i, 1);
        continue;
      }
      pf.x += pf.vx * dt;
      pf.y += pf.vy * dt;
      pf.vx *= 0.92;
      pf.vy *= 0.94;
    }
    for (const pad of state.pads) {
      if (pad.collapsing) {
        pad.collapseOffsetPx += 10;
      }
    }

    // 1. Update Sharma Ji deterministic NPC path (t = 0.0 .. 3.0s)
    const pos = computeSharmaPos(f);
    state.sharmaX = pos.x;
    state.sharmaYUp = pos.yUp;

    // Rig each pad bright Danger Vermilion the instant Sharma Ji leaves it
    for (const pad of state.pads) {
      if (!pad.rigged && f >= pad.rigFrame) {
        pad.rigged = true;
      }
    }

    // At t = 3.0s (frame 180): Sharma Ji gloats at x = 24.5
    if (!state.sharmaArrived && f >= SHARMA_ARRIVE_F) {
      state.sharmaArrived = true;
      ctx.narrator.say('99.9%! Tumse na ho payega.');
      ctx.audio.play('abhi_maza', { channel: AUDIO_CHANNELS.MEME });
    }

    // 2. Ego-Banner drop sequence (t = 3.8s .. 4.2s)
    if (!state.ropesSnapped && f >= ROPE_SNAP_F) {
      state.ropesSnapped = true;
      ctx.audio.play('record_scratch', { channel: AUDIO_CHANNELS.SFX });
    }

    if (state.ropesSnapped && !state.bannerLanded) {
      const u = Math.min(1, (f - ROPE_SNAP_F) / (BANNER_LAND_F - ROPE_SNAP_F));
      const eased = u * u;
      state.bannerX = lerp(tx(BANNER_HANG_X), tx(START_END_X), eased);
      state.bannerW = lerp(tw(BANNER_HANG_W), tw(DEST_START_X - START_END_X), eased);
      state.bannerY = lerp(FLOOR_Y - th(BANNER_HANG_TOP_T), FLOOR_Y, eased);
      state.bannerH = lerp(th(BANNER_H_TILES), FLOOR_H, eased);

      if (f >= BANNER_LAND_F) {
        state.bannerLanded = true;
        state.bannerX = tx(START_END_X);
        state.bannerY = FLOOR_Y;
        state.bannerW = tw(DEST_START_X - START_END_X);
        state.bannerH = FLOOR_H;
        state.bannerBridge.broken = false;

        for (const pad of state.pads) {
          pad.crushed = true;
          pad.broken = true;
        }
        for (const preset of SLAM_PUFFS) {
          state.dustPuffs.push({
            x: tx(preset.xT),
            y: FLOOR_Y - 2,
            vx: preset.vx,
            vy: preset.vy,
            size: preset.size,
            life: 0.42,
            maxLife: 0.42,
          });
        }

        ctx.renderer.triggerShake(9, 0.22);
        ctx.audio.play('vine_boom', { channel: AUDIO_CHANNELS.SFX });
        ctx.narrator.roast('Ego itna bhaari tha, bridge ban gaya.', { duration: 2.2 });
      }
    }

    // 3. Twist 1: Check rigged pad step before banner flattens them
    const hero = ctx.hero;
    if (!state.bannerLanded) {
      for (const pad of state.pads) {
        if (!pad.rigged || pad.broken || pad.crushed) continue;
        const onTop = hero.grounded && hero.standingPlatform?.id === pad.id;
        const touchingSurface =
          hero.vy >= 0 &&
          hero.x + hero.w > pad.x + 2 &&
          hero.x < pad.x + pad.w - 2 &&
          hero.y + hero.h >= pad.y - 1 &&
          hero.y + hero.h <= pad.y + pad.h;
        if (onTop || touchingSurface) {
          pad.broken = true;
          pad.collapsing = true;
          hero.grounded = false;
          hero.standingPlatform = null;
          ctx.triggerDeath('Sharma ji ke bete ki copy mat kar.', 'emotional_damage', {
            reason: 'copied_sharma',
          });
          return;
        }
      }
    }

    // 4. Sharma Ji Head-Stomp vs Front/Side Shove
    if (!state.sharmaSquashed) {
      const box = getSharmaBox();
      const stompLeft = box.x - 10;
      const stompRight = box.x + box.w + 10;
      const sharmaMidY = box.y + box.h * 0.55;
      const heroFeet = hero.y + hero.h;

      const stompAllowed = state.sharmaArrived;
      const overlapStomp = hero.x + hero.w > stompLeft && hero.x < stompRight;
      if (
        stompAllowed &&
        overlapStomp &&
        hero.vy > 0 &&
        heroFeet <= sharmaMidY &&
        heroFeet >= box.y - 10
      ) {
        state.sharmaSquashed = true;
        hero.y = box.y - hero.h;
        hero.vy = -520;
        hero.vx = Math.max(hero.vx, 250);
        hero.grounded = false;
        ctx.audio.stopMeme?.('abhi_maza');
        ctx.audio.play('bonk', { channel: AUDIO_CHANNELS.SFX });
        ctx.renderer.triggerShake(6, 0.16);
        ctx.narrator.roast('Tera 99.9% flat ho gaya!', { duration: 1.9 });
        ctx.narrator.say('Finally, mental peace.');
        return;
      }

      if (rectsOverlap(hero, box)) {
        state.sharmaFlexing = true;
        hero.vx = -420;
        hero.vy = -260;
        hero.grounded = false;
        ctx.audio.stopMeme?.('abhi_maza');
        ctx.narrator.say('Meri IIT confirm hai');
        ctx.triggerDeath('Rank 1 ke saamne aukaat mein reh.', 'shakal_dekhi', {
          reason: 'sharma_shove',
        });
      }
    }
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'copied_sharma') {
      return {
        roast: 'Sharma ji ke bete ki copy mat kar.',
        soundKey: 'emotional_damage',
        reason: 'copied_sharma',
      };
    }
    if (cause?.reason === 'sharma_shove') {
      return {
        roast: 'Rank 1 ke saamne aukaat mein reh.',
        soundKey: 'shakal_dekhi',
        reason: 'sharma_shove',
      };
    }
    if (cause?.reason === 'pit') {
      return {
        roast: 'Comparison mein hi doob gaye.',
        soundKey: 'faaah',
        reason: 'pit',
      };
    }
    return null;
  },

  onExit(ctx) {
    ctx.audio.stopMeme?.('abhi_maza');
    ctx.narrator.roast('Relative meetup cancelled.', { duration: 2.6 });
    return true;
  },

  dispose(ctx) {
    state.disposed = true;
    ctx?.audio?.stopMeme?.('abhi_maza');
    state.dustPuffs.length = 0;
  },

  getDebugInfo() {
    const tS = (state.frameCount / 60).toFixed(2);
    return [
      `Time: ${tS}s (f=${state.frameCount}) | Bridge: ${state.bannerLanded ? 'SOLID' : state.ropesSnapped ? 'FALLING' : 'HANGING'}`,
      `Sharma: x=${state.sharmaX.toFixed(2)}t Squashed=${state.sharmaSquashed ? 'YES' : 'NO'}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    // Chasm edge guide lines
    g.save();
    g.strokeStyle = 'rgba(30, 29, 26, 0.35)';
    g.lineWidth = 2;
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(tx(START_END_X), FLOOR_Y + 6);
    g.lineTo(tx(START_END_X), LOGICAL_HEIGHT);
    g.moveTo(tx(DEST_START_X), FLOOR_Y + 6);
    g.lineTo(tx(DEST_START_X), LOGICAL_HEIGHT);
    g.stroke();
    g.setLineDash([]);
    g.restore();

    drawHangingAndSlammedBanner(g);
  },

  draw(ctx, g) {
    void ctx;
    drawRiggedPads(g);
    if (state.bannerLanded) {
      // Draw fallen banner bridge seamlessly atop pit
      drawHangingAndSlammedBanner(g);
    }
    drawSharmaNpc(g);
    drawSlamDust(g);
  },
};

export default levelSharmaJi;
