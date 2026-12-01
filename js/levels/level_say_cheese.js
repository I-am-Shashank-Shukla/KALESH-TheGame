import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// ─── Calibrated Variable-Jump Geometry (30 x 16.875 tiles) ──────────────────
// Backtested with KALESH locked jump curve from takeoff x = 9.15t:
// - Micro-tap (2-3f = 33-50ms): headTop <= 80.4px, front reach <= 14.01t -> pits (< DEST 14.125t).
// - Golden window (4-7f = 67-117ms, 50ms wide): headTop = 87.7..106.8px < 115px, lands on DEST.
// - Full jump (>= 10f / continuous): headTop = 122..145.3px -> overlaps CCTV [3.6..5.9t up = 115.2..188.8px]
//   at x ≈ 10.88t -> 400ms vx freeze drops hero straight into pit (dropX ≈ 13.37t < 14.125t).

const START_END_X = 9.375;
const DEST_START_X = 14.125; // 4.75t (152px) gap
const SENSOR_X_TILES = 10.3;
const SENSOR_W_TILES = 3.2; // 10.3 .. 13.5
const SENSOR_BOTTOM_TILES = 3.6; // 115.2px above floor
const SENSOR_TOP_TILES = 5.9; // 188.8px above floor
const MAX_SAFE_PX_TEXT = 115;

const SWEET_MIN_MS = 67; // 4 frames @ 60Hz
const SWEET_MAX_MS = 117; // 7 frames @ 60Hz
const METER_MAX_MS = 200;

const STUN_FRAMES = Math.round(0.4 * 60); // 24 frames (400ms)

const INK_DARK = '#1E1D1A';
const GOLD_SWEET = '#F2A33A';
const DANGER_RED = '#F04E36';

const START_FLOOR = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(START_END_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'START FLOOR',
});

const DEST_FLOOR = Object.freeze({
  id: 'saycheese-dest',
  x: tx(DEST_START_X),
  y: tyFromFloor(0, 0),
  w: tw(30.0 - DEST_START_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'DEST FLOOR',
});

const SPAWN_POS = Object.freeze({
  x: tx(6.5),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.125, y: 0, w: 1.5, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const SENSOR_RECT = Object.freeze(
  rectTiles({
    x: SENSOR_X_TILES,
    y: SENSOR_BOTTOM_TILES,
    w: SENSOR_W_TILES,
    h: SENSOR_TOP_TILES - SENSOR_BOTTOM_TILES,
  })
);

function makeState() {
  return {
    blinkFrames: 0,
    caughtOnCamera: false,
    stunFrames: 0,
    frozenX: 0,
    flashAlpha: 0,
    polaroidPopFrames: 0,
    polaroidHeroFacing: 1,
    wasGrounded: true,
    jumpHoldActive: false,
    jumpHoldFrames: 0,
    lastHoldMs: 0,
    meterVisibleFrames: 0,
    landedSafe: false,
    cctvConfusedFrames: 0,
    lensPanOffset: 0,
    disposed: false,
  };
}

let state = makeState();

function playShutterClick(ctx) {
  const ac = ctx?.audio?.ctx;
  if (!ac || !ctx.audio.unlocked || ctx.audio.muted) return;
  try {
    const dest = ctx.audio.masterGain || ac.destination;
    const now = ac.currentTime;

    // Mechanical shutter transient burst + high click
    const len = Math.floor(ac.sampleRate * 0.045);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const white = ((i * 1664525 + 1013904223) & 0x7fffffff) / 0x3fffffff - 1;
      ch[i] = white * Math.exp(-u * 18);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.value = 1.6;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(now);
  } catch {
    // Ignore optional synth failure
  }
}

// ─── Pure Canvas Paper-Ink Surveillance Artwork ──────────────────────────────

function drawPitWallsAndLaserZone(g) {
  const s = SENSOR_RECT;
  const flashTint = state.caughtOnCamera ? 0.24 : 0.11;

  g.save();

  // Translucent red laser surveillance zone (exact AABB scan hitbox)
  g.fillStyle = `rgba(240, 78, 54, ${flashTint})`;
  g.fillRect(s.x, s.y, s.w, s.h);

  // Subtle horizontal scanlines inside laser zone
  g.strokeStyle = 'rgba(240, 78, 54, 0.26)';
  g.lineWidth = 1;
  g.beginPath();
  for (let ly = s.y + 8; ly < s.y + s.h; ly += 10) {
    g.moveTo(s.x, ly);
    g.lineTo(s.x + s.w, ly);
  }
  g.stroke();

  // Crisp dashed sensor boundary
  g.strokeStyle = DANGER_RED;
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.strokeRect(s.x, s.y, s.w, s.h);
  g.setLineDash([]);

  // Solid chasm depth marks on floor faces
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
}

function drawCctvCameraAndStencil(g, hero) {
  const camCx = tx(11.9);
  const ceilY = tyFromFloor(8.2, 0);
  const boxW = 148;
  const boxH = 54;

  // Compute lens angle (confused L/R sweep on privacy restore, otherwise tracks hero subtly)
  let aimDx = (hero.x + hero.w * 0.5 - camCx) * 0.04;
  if (state.cctvConfusedFrames > 0) {
    aimDx = Math.sin(state.cctvConfusedFrames * 0.22) * 14;
  }
  aimDx = Math.max(-14, Math.min(14, aimDx));

  g.save();

  // Ceiling steel arm mounting bracket
  g.fillStyle = INK_DARK;
  g.fillRect(camCx - 6, 0, 12, ceilY);

  // Paper-ink CCTV camera box
  const bx = camCx - boxW * 0.5;
  const by = ceilY;
  g.fillStyle = COLORS.INK;
  g.fillRect(bx + 4, by + 4, boxW, boxH);
  g.fillStyle = '#D9D3C4';
  g.fillRect(bx, by, boxW, boxH);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(bx, by, boxW, boxH);

  // Blinking REC ● dot
  const recOn = Math.floor(state.blinkFrames / 20) % 2 === 0;
  g.fillStyle = recOn ? DANGER_RED : '#7F1D1D';
  g.beginPath();
  g.arc(bx + 14, by + 13, 4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = INK_DARK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(state.cctvConfusedFrames > 0 ? 'ERR?' : 'REC', bx + 22, by + 13.5);

  // Circular lens turret panning smoothly
  const lensX = camCx + 42 + aimDx * 0.35;
  const lensY = by + 15;
  g.fillStyle = '#27272A';
  g.beginPath();
  g.arc(lensX, lensY, 9, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = state.caughtOnCamera ? DANGER_RED : '#38BDF8';
  g.beginPath();
  g.arc(lensX + aimDx * 0.14, lensY, 3.5, 0, Math.PI * 2);
  g.fill();

  // Crisp Stencil Clue Plate right on the camera housing: "MAX SUBJECT HEIGHT: 115 PX"
  g.fillStyle = COLORS.CARD_WHITE;
  g.fillRect(bx + 6, by + boxH - 22, boxW - 12, 16);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.6;
  g.strokeRect(bx + 6, by + boxH - 22, boxW - 12, 16);
  g.fillStyle = INK_DARK;
  g.font = '800 7.6px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(`MAX SUBJECT HEIGHT: ${MAX_SAFE_PX_TEXT} PX`, camCx, by + boxH - 13.5);

  // Confused "??" above camera after successful low hop
  if (state.cctvConfusedFrames > 0) {
    g.fillStyle = '#047857';
    g.font = '800 13px "JetBrains Mono", monospace';
    g.fillText('?!', camCx + aimDx * 0.7, by - 12);
  }

  g.restore();
}

function drawJumpHoldMeter(g, hero) {
  // Always show near hero when holding or recently released jump, plus soft guide near jump edge
  const active = state.jumpHoldActive || state.meterVisibleFrames > 0;
  const currentMs = state.jumpHoldActive
    ? Math.round((state.jumpHoldFrames / 60) * 1000)
    : state.lastHoldMs;

  const gaugeW = 92;
  const gaugeH = 14;
  // Track near hero smoothly (clamped nicely above floor)
  const gx = Math.max(tx(4.5), Math.min(tx(16.0), hero.x + hero.w * 0.5 - gaugeW * 0.5));
  const gy = Math.min(FLOOR_Y - 62, hero.y - 26);

  const ratio = Math.max(0, Math.min(1, currentMs / METER_MAX_MS));
  const goldL = (SWEET_MIN_MS / METER_MAX_MS) * gaugeW;
  const goldW = ((SWEET_MAX_MS - SWEET_MIN_MS) / METER_MAX_MS) * gaugeW;
  const inSweet = currentMs >= SWEET_MIN_MS && currentMs <= SWEET_MAX_MS;

  g.save();
  g.globalAlpha = active ? 1 : 0.78;

  // Hard offset shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(gx + 2, gy + 2, gaugeW, gaugeH);

  // Bar background
  g.fillStyle = COLORS.CARD_WHITE;
  g.fillRect(gx, gy, gaugeW, gaugeH);

  // Verified golden sweet-spot zone (#F2A33A)
  g.fillStyle = GOLD_SWEET;
  g.fillRect(gx + goldL, gy, goldW, gaugeH);

  // Current hold needle / fill
  if (currentMs > 0) {
    g.fillStyle = currentMs > SWEET_MAX_MS ? DANGER_RED : inSweet ? '#10B981' : '#38BDF8';
    g.fillRect(gx, gy + 2, Math.max(2, ratio * gaugeW), gaugeH - 4);
  }

  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.strokeRect(gx, gy, gaugeW, gaugeH);

  // Vertical needle tick
  const nx = gx + ratio * gaugeW;
  g.beginPath();
  g.moveTo(nx, gy - 3);
  g.lineTo(nx, gy + gaugeH + 3);
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.stroke();

  g.fillStyle = INK_DARK;
  g.font = '800 8.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.fillText(
    active ? `HOLD: ${currentMs}ms` : 'HOP METER (GOLDEN)',
    gx + gaugeW * 0.5,
    gy - 3
  );

  g.restore();
}

function drawWantedPolaroid(g) {
  if (!state.caughtOnCamera) return;
  const pw = 88;
  const ph = 104;
  const px = tx(15.2);
  const py = tyFromFloor(8.2, 0);

  g.save();
  g.translate(px + pw * 0.5, py + ph * 0.5);
  g.rotate(0.08);

  // Hard shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(-pw * 0.5 + 4, -ph * 0.5 + 4, pw, ph);

  // Polaroid white card
  g.fillStyle = COLORS.CARD_WHITE;
  g.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.strokeRect(-pw * 0.5, -ph * 0.5, pw, ph);

  // Photo inner frame
  g.fillStyle = '#E2E8F0';
  g.fillRect(-pw * 0.5 + 8, -ph * 0.5 + 8, pw - 16, 62);
  g.strokeRect(-pw * 0.5 + 8, -ph * 0.5 + 8, pw - 16, 62);

  // Shocked hero mugshot
  g.fillStyle = '#FB923C';
  g.fillRect(-13, -ph * 0.5 + 22, 26, 32);
  g.strokeRect(-13, -ph * 0.5 + 22, 26, 32);
  g.fillStyle = COLORS.CARD_WHITE;
  g.beginPath();
  g.arc(-5, -ph * 0.5 + 34, 4.5, 0, Math.PI * 2);
  g.arc(5, -ph * 0.5 + 34, 4.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.arc(-5, -ph * 0.5 + 34, 2, 0, Math.PI * 2);
  g.arc(5, -ph * 0.5 + 34, 2, 0, Math.PI * 2);
  g.fill();

  // "WANTED" red stencil footer
  g.fillStyle = DANGER_RED;
  g.font = '800 13px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('WANTED', 0, ph * 0.5 - 16);

  g.restore();
}

function drawHeroExtraExpressions(g, hero) {
  if (state.caughtOnCamera && state.stunFrames > 0) {
    // Shocked wide eyes & zig-zag zap marks around frozen hero
    g.save();
    g.strokeStyle = DANGER_RED;
    g.lineWidth = 2.2;
    const cx = hero.x + hero.w * 0.5;
    const cy = hero.y + hero.h * 0.5;
    g.beginPath();
    g.moveTo(cx - 20, cy - 10);
    g.lineTo(cx - 15, cy - 6);
    g.lineTo(cx - 21, cy - 2);
    g.moveTo(cx + 20, cy - 10);
    g.lineTo(cx + 15, cy - 6);
    g.lineTo(cx + 21, cy - 2);
    g.stroke();
    g.restore();
  }

  if (state.landedSafe && !state.caughtOnCamera) {
    // Smug cool shades drawn cleanly on hero eyes
    g.save();
    const ey = hero.y + 9;
    const cx = hero.x + hero.w * 0.5;
    g.fillStyle = COLORS.INK;
    g.fillRect(cx - 11, ey, 9, 5);
    g.fillRect(cx + 2, ey, 9, 5);
    g.fillRect(cx - 2, ey + 1, 4, 2);
    g.restore();
  }
}

function buildCampaignCompleteOverlay({ levels, deaths, onReplayKalesh }) {
  const wrap = document.createElement('div');
  wrap.id = 'campaign-complete';
  wrap.className = 'campaign-overlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', 'KALESH Campaign Complete');

  const card = document.createElement('div');
  card.className = 'campaign-card';

  const eyebrow = document.createElement('span');
  eyebrow.className = 'banner-eyebrow';
  eyebrow.textContent = '100% HONEST CAMPAIGN FINISHED';

  const title = document.createElement('h2');
  title.className = 'campaign-title';
  title.textContent = 'KALESH — CAMPAIGN COMPLETE';

  const quote = document.createElement('p');
  quote.className = 'campaign-quote';
  quote.textContent = 'Well, that was unnecessarily difficult.';

  const list = document.createElement('div');
  list.className = 'campaign-levels-grid';
  for (const lvl of levels) {
    const item = document.createElement('div');
    item.className = 'campaign-level-pill';
    item.textContent = `✓ ${lvl.code}: ${lvl.name}`;
    list.appendChild(item);
  }

  const stats = document.createElement('p');
  stats.className = 'banner-stats';
  stats.textContent = `Final Chamber Deaths: ${String(deaths).padStart(2, '0')} | Chambers Cleared: ${levels.length}/${levels.length}`;

  const btn = document.createElement('button');
  btn.id = 'btn-replay-kalesh';
  btn.type = 'button';
  btn.className = 'ink-btn ink-btn--yellow campaign-replay-btn';
  btn.textContent = 'REPLAY KALESH';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof onReplayKalesh === 'function') onReplayKalesh();
  });

  card.append(eyebrow, title, quote, list, stats, btn);
  wrap.appendChild(card);
  return wrap;
}

const levelSayCheese = {
  slug: 'say_cheese',
  slot: 12,
  id: 12,
  code: 'LVL 12',
  name: 'SAY CHEESE, GENIUS',
  narratorIntro: 'CCTV chalu hai. Zyada uchhalna mat.',
  narratorShame: 'Har ek caught-on-camera blunder 2x pe replay.',
  narratorZeroDeath: 'Privacy restored. Somehow.',
  clearTitle: 'Privacy restored. Somehow. 📸✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Full jump pe CCTV pakad leta hai aur chhote tap pe gadhe mein giroge — jump meter ke GOLDEN zone (halka short-hop) pe Space chhod do!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...START_FLOOR }, { ...DEST_FLOOR }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Spacebar ko gym mat bhejo.',
    'Tap thoda, socha zyada.',
    'Cheese bolke gir gaye bhai.',
  ],

  /** Telemetry for automated bots & debugging. */
  getLevelState() {
    return {
      destStartX: DEST_START_X,
      sensorX: SENSOR_X_TILES,
      sensorW: SENSOR_W_TILES,
      sensorBottomTiles: SENSOR_BOTTOM_TILES,
      sensorTopTiles: SENSOR_TOP_TILES,
      maxSafePx: MAX_SAFE_PX_TEXT,
      sweetMinMs: SWEET_MIN_MS,
      sweetMaxMs: SWEET_MAX_MS,
      caughtOnCamera: state.caughtOnCamera,
      stunFrames: state.stunFrames,
      landedSafe: state.landedSafe,
      lastHoldMs: state.lastHoldMs,
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.hud.removeTrap?.('campaign-complete');
    ctx.narrator.say('CCTV chalu hai. Zyada uchhalna mat.');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.hud.removeTrap?.('campaign-complete');
    ctx.narrator.say('CCTV chalu hai. Zyada uchhalna mat.');
  },

  update(ctx) {
    if (state.disposed) return;

    state.blinkFrames += 1;
    if (state.flashAlpha > 0) state.flashAlpha = Math.max(0, state.flashAlpha - 0.14);
    if (state.polaroidPopFrames > 0) state.polaroidPopFrames -= 1;
    if (state.cctvConfusedFrames > 0) state.cctvConfusedFrames -= 1;
    if (state.meterVisibleFrames > 0) state.meterVisibleFrames -= 1;

    const hero = ctx.hero;

    // Live Jump-Hold Meter tracking
    if (state.wasGrounded && !hero.grounded && hero.vy < 0) {
      state.jumpHoldActive = true;
      state.jumpHoldFrames = 1;
      state.lastHoldMs = Math.round((1 / 60) * 1000);
      state.meterVisibleFrames = 75;
    } else if (state.jumpHoldActive) {
      if (ctx.input.jumpHeld && !hero.grounded && hero.vy < 0) {
        state.jumpHoldFrames += 1;
        state.lastHoldMs = Math.round((state.jumpHoldFrames / 60) * 1000);
        state.meterVisibleFrames = 75;
      } else {
        state.jumpHoldActive = false;
        state.meterVisibleFrames = 65;
      }
    }
    state.wasGrounded = Boolean(hero.grounded);

    // Maintain horizontal freeze cleanly during 400ms CCTV stun (gravity remains normal!)
    if (state.stunFrames > 0) {
      state.stunFrames -= 1;
      hero.x = state.frozenX;
      hero.vx = 0;
    }

    // Real AABB check against CCTV surveillance laser zone
    if (!state.caughtOnCamera && rectsOverlap(hero, SENSOR_RECT)) {
      state.caughtOnCamera = true;
      state.stunFrames = STUN_FRAMES;
      state.frozenX = hero.x;
      hero.vx = 0;
      state.flashAlpha = 0.9;
      state.polaroidPopFrames = 14;
      hero.facing = -1;
      playShutterClick(ctx);
      ctx.renderer.triggerShake(6, 0.14);
    }

    // Detect safe medium-hop landing on Destination Floor without triggering camera
    if (
      !state.landedSafe &&
      !state.caughtOnCamera &&
      hero.grounded &&
      hero.standingPlatform?.id === 'saycheese-dest'
    ) {
      state.landedSafe = true;
      state.cctvConfusedFrames = 90;
      hero.facing = -1;
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.say('Privacy restored. Somehow.');
    }
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'pit') {
      if (state.caughtOnCamera) {
        ctx.narrator.say('CCTV mein pakde gaye, star hero!');
        return {
          roast: 'Spacebar ko gym mat bhejo.',
          soundKey: 'rajpal_shock',
          reason: 'caught_on_camera',
        };
      }
      ctx.narrator.say('Itna bhi darr ke mat koodo.');
      return {
        roast: 'Tap thoda, socha zyada.',
        soundKey: 'sad_violin',
        reason: 'short_tap',
      };
    }
    return null;
  },

  onExit(ctx) {
    ctx.narrator.say('Privacy restored. Somehow.');
    ctx.narrator.roast('Low-key legend.', { duration: 2.2 });
    return true;
  },

  onCampaignClear(ctx, info) {
    ctx.ui.hideClearBanner();
    ctx.narrator.say('Well, that was unnecessarily difficult.');
    const overlay = buildCampaignCompleteOverlay(info);
    ctx.ui.mountTrapElement('campaign-complete', overlay);
    return true;
  },

  dispose(ctx) {
    state.disposed = true;
    ctx?.hud?.removeTrap?.('campaign-complete');
  },

  getDebugInfo(ctx) {
    const headUp = Math.round(FLOOR_Y - ctx.hero.y);
    return [
      `Hold: ${state.lastHoldMs}ms [Gold ${SWEET_MIN_MS}..${SWEET_MAX_MS}ms] | HeadUp: ${headUp}px`,
      `CCTV: Caught=${state.caughtOnCamera ? 'YES' : 'NO'} Stun=${state.stunFrames}f | Dest=${DEST_START_X}t`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawPitWallsAndLaserZone(g);
  },

  draw(ctx, g) {
    drawCctvCameraAndStencil(g, ctx.hero);
    drawWantedPolaroid(g);
  },

  drawForeground(ctx, g) {
    drawJumpHoldMeter(g, ctx.hero);
    drawHeroExtraExpressions(g, ctx.hero);

    if (state.flashAlpha > 0.01) {
      g.save();
      g.fillStyle = `rgba(255, 255, 255, ${state.flashAlpha.toFixed(2)})`;
      g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      g.restore();
    }
  },
};

export default levelSayCheese;
