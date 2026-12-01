import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── Room Geometry (30 x 16.875 Tiles) ───────────────────────────────────────
const START_END_X = 9.375;
const DEST_START_X = 20.625; // 11.25t (360px) unjumpable pit gap
const APPEAR_CENTER_X = 6.875; // 220px trigger

const DIALOG_W_TILES = 11.25; // 360px
const DIALOG_H_TILES = 3.125; // 100px
const DIALOG_INIT_X_TILES = 9.375;
const DIALOG_INIT_TOP_TILES = 9.6875; // floating high above pit
const TITLE_BAR_H_TILES = 0.85; // ~27.2px title bar

const SHUTDOWN_FRAMES = Math.round(0.3 * 60); // 18 frames (300ms)
const MAXIMIZE_FRAMES = Math.round(0.6 * 60); // 36 frames (600ms)

const INK_DARK = '#1E1D1A';
const WINDOW_PAPER = '#F2EEE4';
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
  x: tx(DEST_START_X),
  y: tyFromFloor(0, 0),
  w: tw(30.0 - DEST_START_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'DEST FLOOR',
});

const SPAWN_POS = Object.freeze({
  x: tx(2.5),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.125, y: 0, w: 1.5, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function buildDialogPlatform() {
  return {
    id: 'rage-quit-dialog',
    label: 'GAME.exe BRIDGE',
    x: tx(DIALOG_INIT_X_TILES),
    y: FLOOR_Y - th(DIALOG_INIT_TOP_TILES),
    w: tw(DIALOG_W_TILES),
    h: th(DIALOG_H_TILES),
    dx: 0,
    dy: 0,
    broken: true, // hidden until heroCenterTileX >= 6.875
    type: 'solid',
    customRender: true,
  };
}

function makeState() {
  return {
    visible: false,
    popFrames: 0,
    blinkFrames: 0,
    crossedBridge: false,
    wasGrounded: false,
    dragging: false,
    dragPointerId: null,
    dragOffsetX: 0,
    dragOffsetY: 0,
    dragWobbleFrames: 0,
    lastScrapeAtMs: 0,
    lastDragPtX: 0,
    lastDragPtY: 0,
    maximizedFrames: 0,
    shutdownFrames: -1, // -1 idle, 0..SHUTDOWN_FRAMES running fake BSOD/uninstall
    dialogPlat: buildDialogPlatform(),
    boundCanvas: null,
    prevTouchAction: '',
    listeners: null,
    disposed: false,
  };
}

let state = makeState();

function getButtonRects(plat) {
  const titleH = th(TITLE_BAR_H_TILES);
  const padX = 14;
  const btnH = 26;
  const btnW = 148;
  const btnY = plat.y + plat.h - btnH - 10;
  return {
    titleBar: {
      x: plat.x,
      y: plat.y - 6, // extra thumb grab room upward
      w: plat.w,
      h: titleH + 10,
    },
    quitBtn: {
      x: plat.x + padX,
      y: btnY,
      w: btnW,
      h: btnH,
    },
    keepBtn: {
      x: plat.x + plat.w - padX - btnW,
      y: btnY,
      w: btnW,
      h: btnH,
    },
  };
}

function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function getLogicalPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
    y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
  };
}

function clampDialogPos(nextX, nextY, plat) {
  const minX = tx(0.5);
  const maxX = LOGICAL_WIDTH - plat.w - tx(0.5);
  const minY = 8;
  const maxY = FLOOR_Y + th(0.35);
  return {
    x: Math.max(minX, Math.min(maxX, nextX)),
    y: Math.max(minY, Math.min(maxY, nextY)),
  };
}

function playOsSynth(ctx, kind) {
  const ac = ctx?.audio?.ctx;
  if (!ac || !ctx.audio.unlocked || ctx.audio.muted) return;
  try {
    const dest = ctx.audio.masterGain || ac.destination;
    const now = ac.currentTime;

    if (kind === 'shutdown') {
      // Classic 4-note descending OS shutdown chime
      [587.33, 523.25, 392.0, 261.63].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        const t0 = now + idx * 0.065;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.18, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    } else if (kind === 'scrape') {
      // Tiny paper-scrape tick while dragging dialog
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.025);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.032);
    }
  } catch {
    // Ignore optional synth error
  }
}

function startFakeShutdown(ctx) {
  if (state.shutdownFrames >= 0 || state.disposed) return;
  state.dragging = false;
  state.dragPointerId = null;
  state.shutdownFrames = 0;
  ctx.hero.vx = 0;
  ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
  playOsSynth(ctx, 'shutdown');
}

function triggerKeepPlayingMaximize(ctx) {
  if (state.maximizedFrames > 0 || state.shutdownFrames >= 0 || state.disposed) return;
  state.dragging = false;
  state.dragPointerId = null;
  state.maximizedFrames = MAXIMIZE_FRAMES;
  state.dialogPlat.broken = true; // Temporarily full-screen troll overlay, no bridge collision
  ctx.audio.play('captcha_fail', { channel: AUDIO_CHANNELS.MEME });
  ctx.narrator.roast('Popup ko ignore? Nice try.', { duration: 1.6 });
}

function cleanupCanvasListeners() {
  const canvas = state.boundCanvas;
  const L = state.listeners;
  if (canvas && L) {
    canvas.removeEventListener('pointerdown', L.onPointerDown);
    canvas.removeEventListener('pointermove', L.onPointerMove);
    canvas.removeEventListener('pointerup', L.onPointerUp);
    canvas.removeEventListener('pointercancel', L.onPointerUp);
    canvas.style.cursor = '';
    canvas.style.touchAction = state.prevTouchAction || '';
  }
  state.listeners = null;
  state.boundCanvas = null;
  state.dragging = false;
  state.dragPointerId = null;
}

function attachCanvasPointerListeners(ctx) {
  cleanupCanvasListeners();
  const canvas = ctx?.renderer?.canvas;
  if (!canvas) return;

  state.boundCanvas = canvas;
  state.prevTouchAction = canvas.style.touchAction || '';
  canvas.style.touchAction = 'none';

  const onPointerDown = (e) => {
    if (
      state.disposed ||
      !state.visible ||
      state.maximizedFrames > 0 ||
      state.shutdownFrames >= 0
    ) {
      return;
    }

    const pt = getLogicalPoint(canvas, e.clientX, e.clientY);
    const plat = state.dialogPlat;
    const rects = getButtonRects(plat);

    if (pointInRect(pt.x, pt.y, rects.quitBtn)) {
      e.preventDefault();
      e.stopPropagation();
      ctx.audio.unlock();
      startFakeShutdown(ctx);
      return;
    }

    if (pointInRect(pt.x, pt.y, rects.keepBtn)) {
      e.preventDefault();
      e.stopPropagation();
      ctx.audio.unlock();
      triggerKeepPlayingMaximize(ctx);
      return;
    }

    if (pointInRect(pt.x, pt.y, rects.titleBar)) {
      e.preventDefault();
      e.stopPropagation();
      ctx.audio.unlock();
      state.dragging = true;
      state.dragPointerId = e.pointerId;
      state.dragOffsetX = pt.x - plat.x;
      state.dragOffsetY = pt.y - plat.y;
      state.lastDragPtX = pt.x;
      state.lastDragPtY = pt.y;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = 'grabbing';
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
    }
  };

  const onPointerMove = (e) => {
    if (state.disposed || !state.visible) return;
    const pt = getLogicalPoint(canvas, e.clientX, e.clientY);
    const plat = state.dialogPlat;

    if (state.dragging && e.pointerId === state.dragPointerId) {
      const clamped = clampDialogPos(pt.x - state.dragOffsetX, pt.y - state.dragOffsetY, plat);
      plat.x = clamped.x;
      plat.y = clamped.y;

      const moved = Math.hypot(pt.x - state.lastDragPtX, pt.y - state.lastDragPtY);
      if (moved >= 8) {
        state.dragWobbleFrames = 5;
        state.lastDragPtX = pt.x;
        state.lastDragPtY = pt.y;
        const nowMs = performance.now();
        if (nowMs - state.lastScrapeAtMs >= 75) {
          state.lastScrapeAtMs = nowMs;
          playOsSynth(ctx, 'scrape');
        }
      }

      // Anti-pinch guard: if user drags dialog horizontally across grounded hero, step hero onto its roof cleanly
      const hero = ctx.hero;
      if (
        !plat.broken &&
        hero.x + hero.w > plat.x &&
        hero.x < plat.x + plat.w &&
        hero.y + hero.h > plat.y &&
        hero.y < plat.y + plat.h &&
        plat.y >= hero.y - 42
      ) {
        hero.y = plat.y - hero.h;
        hero.vy = 0;
        hero.grounded = true;
        hero.standingPlatform = plat;
      }
      return;
    }

    if (e.pointerType === 'mouse' && state.maximizedFrames === 0 && state.shutdownFrames < 0) {
      const rects = getButtonRects(plat);
      if (pointInRect(pt.x, pt.y, rects.quitBtn) || pointInRect(pt.x, pt.y, rects.keepBtn)) {
        canvas.style.cursor = 'pointer';
      } else if (pointInRect(pt.x, pt.y, rects.titleBar)) {
        canvas.style.cursor = 'grab';
      } else {
        canvas.style.cursor = '';
      }
    }
  };

  const onPointerUp = (e) => {
    if (!state.dragging || e.pointerId !== state.dragPointerId) return;
    state.dragging = false;
    state.dragPointerId = null;
    try {
      canvas.releasePointerCapture?.(e.pointerId);
    } catch {
      // Capture may already be released
    }
    canvas.style.cursor = '';
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  state.listeners = { onPointerDown, onPointerMove, onPointerUp };
}

// ─── Tactile Paper-Ink OS Window Drawing ──────────────────────────────────────

function drawPitChasmLines(g) {
  g.save();
  g.strokeStyle = 'rgba(30, 29, 26, 0.36)';
  g.lineWidth = 2;
  g.setLineDash([5, 5]);
  g.beginPath();
  g.moveTo(tx(START_END_X), FLOOR_Y + 6);
  g.lineTo(tx(START_END_X), LOGICAL_HEIGHT);
  g.moveTo(tx(DEST_START_X), FLOOR_Y + 6);
  g.lineTo(tx(DEST_START_X), LOGICAL_HEIGHT);
  g.stroke();
  g.setLineDash([]);

  // Muted OS desktop background hint grid faintly behind pit
  g.fillStyle = 'rgba(128, 121, 110, 0.25)';
  g.font = '700 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('[ DESKTOP PROCESS: LEVEL_11.bin • PIT WIDTH: 11.25t ]', tx(15.0), tyFromFloor(1.0, 0));
  g.restore();
}

function drawOsDialogWindow(g) {
  if (!state.visible) return;

  // Twist 2 maximized troll screen (~92% of 960x540 canvas)
  if (state.maximizedFrames > 0) {
    const mw = LOGICAL_WIDTH * 0.92;
    const mh = LOGICAL_HEIGHT * 0.92;
    const mx = (LOGICAL_WIDTH - mw) * 0.5;
    const my = (LOGICAL_HEIGHT - mh) * 0.5;

    g.save();
    g.fillStyle = COLORS.INK;
    g.fillRect(mx + 6, my + 6, mw, mh);
    g.fillStyle = WINDOW_PAPER;
    g.fillRect(mx, my, mw, mh);
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 4;
    g.strokeRect(mx, my, mw, mh);

    // Maximized red/amber bar
    g.fillStyle = DANGER_RED;
    g.fillRect(mx, my, mw, 36);
    g.strokeRect(mx, my, mw, 36);
    g.fillStyle = COLORS.CARD_WHITE;
    g.font = '800 14px "JetBrains Mono", monospace';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('GAME.exe — MAXIMIZED PANIC MODE', mx + 16, my + 18);

    // Giant absurd error text
    g.fillStyle = DANGER_RED;
    g.font = '800 28px "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.fillText('CRITICAL ERROR:', mx + mw * 0.5, my + mh * 0.42);
    g.fillStyle = INK_DARK;
    g.font = '800 20px "JetBrains Mono", monospace';
    g.fillText('PLAYER REFUSES TO GIVE UP — TRYING HARDER...', mx + mw * 0.5, my + mh * 0.54);
    g.restore();
    return;
  }

  const p = state.dialogPlat;
  const titleH = th(TITLE_BAR_H_TILES);
  const popOffsetY = state.popFrames > 0 ? Math.sin((state.popFrames / 14) * Math.PI) * -5 : 0;
  const wobbleX = state.dragWobbleFrames > 0 ? (state.dragWobbleFrames % 2 === 0 ? 1 : -1) : 0;
  const x = p.x + wobbleX;
  const y = p.y + popOffsetY;
  const w = p.w;
  const h = p.h;
  const shadowOff = state.dragging ? 7 : 5;

  g.save();

  // Dynamic hard offset ink drop-shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(x + shadowOff, y + shadowOff, w, h);

  // Paper window body
  g.fillStyle = WINDOW_PAPER;
  g.fillRect(x, y, w, h);

  // Distinct Amber/Dark Title Bar
  g.fillStyle = state.dragging ? '#F59E0B' : COLORS.MOVING_FILL;
  g.fillRect(x, y, w, titleH);

  // Outer 3px border + title separator line
  g.strokeStyle = INK_DARK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);
  g.beginPath();
  g.moveTo(x, y + titleH);
  g.lineTo(x + w, y + titleH);
  g.stroke();

  // Fair visual clue: six crisp vertical grip dots (⋮⋮) in title bar left edge
  g.fillStyle = INK_DARK;
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 3; row++) {
      const gx = x + 10 + col * 5;
      const gy = y + 7 + row * 6;
      g.beginPath();
      g.arc(gx, gy, 1.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Title text
  g.font = '800 11.5px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('GAME.exe — ERROR', x + 26, y + titleH * 0.5 + 0.5);

  // Mirror grip dots + decorative window close square on right of title bar
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 3; row++) {
      const gx = x + w - 28 + col * 5;
      const gy = y + 7 + row * 6;
      g.beginPath();
      g.arc(gx, gy, 1.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Tiny flashing cursor icon next to headline
  const cursorOn = Math.floor(state.blinkFrames / 16) % 2 === 0;
  g.fillStyle = INK_DARK;
  g.font = '800 13px "Space Grotesk", sans-serif';
  g.textAlign = 'left';
  g.fillText('RAGE QUIT?', x + 14, y + titleH + 14);
  if (cursorOn) {
    g.fillRect(x + 96, y + titleH + 7, 7, 13);
  }

  g.fillStyle = '#57534E';
  g.font = '700 9px "JetBrains Mono", monospace';
  g.fillText('This level appears to be causing emotional damage.', x + 14, y + titleH + 28);

  // Two distinct Neobrutalist clickable buttons
  const { quitBtn, keepBtn } = getButtonRects({ x, y, w, h });

  // [ QUIT GAME ] (Danger Red outline)
  g.fillStyle = COLORS.INK;
  g.fillRect(quitBtn.x + 2, quitBtn.y + 2, quitBtn.w, quitBtn.h);
  g.fillStyle = '#FFF1F0';
  g.fillRect(quitBtn.x, quitBtn.y, quitBtn.w, quitBtn.h);
  g.strokeStyle = DANGER_RED;
  g.lineWidth = 2.5;
  g.strokeRect(quitBtn.x, quitBtn.y, quitBtn.w, quitBtn.h);
  g.fillStyle = DANGER_RED;
  g.font = '800 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('QUIT GAME', quitBtn.x + quitBtn.w * 0.5, quitBtn.y + quitBtn.h * 0.5 + 0.5);

  // [ KEEP PLAYING ] (Ink outline)
  g.fillStyle = COLORS.INK;
  g.fillRect(keepBtn.x + 2, keepBtn.y + 2, keepBtn.w, keepBtn.h);
  g.fillStyle = COLORS.CARD_WHITE;
  g.fillRect(keepBtn.x, keepBtn.y, keepBtn.w, keepBtn.h);
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2.5;
  g.strokeRect(keepBtn.x, keepBtn.y, keepBtn.w, keepBtn.h);
  g.fillStyle = INK_DARK;
  g.fillText('KEEP PLAYING', keepBtn.x + keepBtn.w * 0.5, keepBtn.y + keepBtn.h * 0.5 + 0.5);

  g.restore();
}

function drawFakeShutdownOverlay(g) {
  if (state.shutdownFrames < 0) return;
  const pct = Math.min(1, state.shutdownFrames / SHUTDOWN_FRAMES);

  g.save();
  g.fillStyle = 'rgba(18, 22, 34, 0.94)';
  g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const bw = 420;
  const bh = 130;
  const bx = (LOGICAL_WIDTH - bw) * 0.5;
  const by = (LOGICAL_HEIGHT - bh) * 0.5;

  g.fillStyle = COLORS.INK;
  g.fillRect(bx + 6, by + 6, bw, bh);
  g.fillStyle = '#1E293B';
  g.fillRect(bx, by, bw, bh);
  g.strokeStyle = COLORS.MOVING_FILL;
  g.lineWidth = 3;
  g.strokeRect(bx, by, bw, bh);

  g.fillStyle = COLORS.CARD_WHITE;
  g.font = '800 18px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('UNINSTALLING YOUR SKILLS...', LOGICAL_WIDTH * 0.5, by + 40);

  // Progress bar
  const barX = bx + 34;
  const barY = by + 74;
  const barW = bw - 68;
  const barH = 22;
  g.fillStyle = '#0F172A';
  g.fillRect(barX, barY, barW, barH);
  g.fillStyle = DANGER_RED;
  g.fillRect(barX + 2, barY + 2, Math.max(4, (barW - 4) * pct), barH - 4);
  g.strokeStyle = COLORS.CARD_WHITE;
  g.lineWidth = 2;
  g.strokeRect(barX, barY, barW, barH);

  g.restore();
}

const levelRageQuit = {
  slug: 'rage_quit',
  slot: 11,
  id: 11,
  code: 'LVL 11',
  name: 'RAGE QUIT?',
  narratorIntro: 'Simple jump hai bhai. Seedha paar kar ja!',
  narratorShame: 'Buttons dabate raho, IT support banne tak.',
  narratorZeroDeath: 'Dragged your way out of trauma.',
  clearTitle: 'Task Manager bhi darr gaya. 🪟✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Buttons mat dabao! Error popup ke upar wale title bar (grip dots) ko mouse ya ungli se pakad ke neeche khich lao — wahi tumhara pull (bridge) ban jayega!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...START_FLOOR }, state.dialogPlat, { ...DEST_FLOOR }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Rage quit mat kar, bhai.',
    'Popup ko ignore? Nice try.',
    'Buttons sirf dhokha hain.',
  ],

  /** Deterministic helper for automated bots & debugging. */
  dragDialogTo(xTile, topAboveFloorTile) {
    const plat = state.dialogPlat;
    const clamped = clampDialogPos(tx(xTile), FLOOR_Y - th(topAboveFloorTile), plat);
    plat.x = clamped.x;
    plat.y = clamped.y;
    state.visible = true;
    plat.broken = false;
  },

  /** Expose dialog geometry & button hitboxes in logical 960x540 space. */
  getDialogLayout() {
    const p = state.dialogPlat;
    return {
      visible: state.visible,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      xTile: Number(pxToTileX(p.x).toFixed(3)),
      topUpTile: Number(pxToTileYFromFloor(p.y).toFixed(3)),
      maximized: state.maximizedFrames > 0,
      shutdownActive: state.shutdownFrames >= 0,
      ...getButtonRects(p),
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.dialogPlat;
    attachCanvasPointerListeners(ctx);
    ctx.narrator.say('Simple jump hai bhai. Seedha paar kar ja!');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.dialogPlat;
    attachCanvasPointerListeners(ctx);
    ctx.narrator.say('Simple jump hai bhai. Seedha paar kar ja!');
  },

  update(ctx) {
    if (state.disposed) return;

    state.blinkFrames += 1;
    if (state.popFrames > 0) state.popFrames -= 1;
    if (state.dragWobbleFrames > 0) state.dragWobbleFrames -= 1;

    const hero = ctx.hero;
    const plat = state.dialogPlat;

    // Appearance Trigger once hero reaches x >= 6.875t
    if (!state.visible && pxToTileX(hero.x + hero.w * 0.5) >= APPEAR_CENTER_X) {
      state.visible = true;
      state.popFrames = 14;
      plat.broken = false;
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.say('We need to talk.');
    }

    // Twist 1: Fake OS shutdown timer -> lethal die:rage_quit at 300ms
    if (state.shutdownFrames >= 0) {
      hero.vx = 0;
      state.shutdownFrames += 1;
      if (state.shutdownFrames >= SHUTDOWN_FRAMES) {
        state.shutdownFrames = -1;
        ctx.triggerDeath('Rage quit mat kar, bhai.', 'khatam_tata', { reason: 'rage_quit' });
        return;
      }
    }

    // Twist 2: Keep Playing maximize countdown (600ms) -> snap back to initial sky spot
    if (state.maximizedFrames > 0) {
      state.maximizedFrames -= 1;
      if (state.maximizedFrames === 0 && state.visible) {
        plat.x = tx(DIALOG_INIT_X_TILES);
        plat.y = FLOOR_Y - th(DIALOG_INIT_TOP_TILES);
        plat.broken = false;
      }
    }

    // Detect first step onto dragged dialog bridge
    if (
      !state.crossedBridge &&
      !state.wasGrounded &&
      hero.grounded &&
      !plat.broken &&
      hero.standingPlatform?.id === 'rage-quit-dialog'
    ) {
      state.crossedBridge = true;
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.say('Bro became IT support.');
    }
    state.wasGrounded = Boolean(hero.grounded);
  },

  onDeath(ctx, cause) {
    cleanupCanvasListeners();
    if (cause?.reason === 'rage_quit') {
      ctx.narrator.say('Uninstall bhi nahi ho raha tumse.');
      return {
        roast: 'Rage quit mat kar, bhai.',
        soundKey: 'khatam_tata',
        reason: 'rage_quit',
      };
    }
    if (cause?.reason === 'pit') {
      return {
        roast: 'Popup ko ignore? Nice try.',
        soundKey: 'faaah',
        reason: 'pit',
      };
    }
    return null;
  },

  onExit(ctx) {
    cleanupCanvasListeners();
    ctx.narrator.say('Dragged your way out of trauma.');
    ctx.narrator.roast('Task Manager bhi darr gaya.', { duration: 2.6 });
    return true;
  },

  dispose() {
    state.disposed = true;
    cleanupCanvasListeners();
  },

  getDebugInfo() {
    const topUp = pxToTileYFromFloor(state.dialogPlat.y).toFixed(2);
    const leftX = pxToTileX(state.dialogPlat.x).toFixed(2);
    return [
      `Dialog: ${state.visible ? 'SHOWN' : 'HIDDEN'} | Pos=(${leftX}t, top=${topUp}t)`,
      `Max=${state.maximizedFrames}f | Shutdown=${state.shutdownFrames}f | Drag=${state.dragging}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawPitChasmLines(g);
  },

  draw(ctx, g) {
    void ctx;
    if (state.maximizedFrames === 0 && state.shutdownFrames < 0) {
      drawOsDialogWindow(g);
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    if (state.maximizedFrames > 0) {
      drawOsDialogWindow(g);
    }
    drawFakeShutdownOverlay(g);
  },
};

export default levelRageQuit;
