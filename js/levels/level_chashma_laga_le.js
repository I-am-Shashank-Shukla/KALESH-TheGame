import { AUDIO_CHANNELS } from '../audio.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { THEME_ERAS, themeDirector } from '../systems/themeDirector.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, pxToTileYFromFloor, rectTiles } =
  tiles;

// ─── MS Paint Era Colors (Zero ctx.filter, Zero Math.random) ──────────────
const PAINT_BLACK = '#000000';
const PAINT_WHITE = '#FFFFFF';
const PAINT_GREY = '#C0C0C0';
const PAINT_GREY_DARK = '#808080';
const PAINT_WORKSPACE = '#E5E7EB';
const PAINT_NAVY = '#000080';
const PAINT_BLUE_HANDLE = '#2563EB';
const PAINT_RED = '#FF1E1E';
const PAINT_CYAN_FLOOD = '#00D2FF';
const PAINT_CYAN_WAVE = '#7CE8FF';
const PAINT_YELLOW = '#FFF200';
const PAINT_GREEN = '#00A859';
const PAINT_GREEN_DARK = '#00703C';

const CRAYON_JITTER = Object.freeze([-1.3, 1.2, -1.0, 1.4, -0.8, 1.1, -1.2, 0.9]);

// ─── Arena Constants (30 x 16.875 Tile Grid) ────────────────────────────────
const TOOLBAR_H = 34;
const WORKSPACE_H = LOGICAL_HEIGHT - TOOLBAR_H; // 506px below toolbar

const SPAWN_X_T = 1.4;
const PIT_1_START_T = 6.2;
const PIT_1_END_T = 8.2;
const MID_END_T = 15.0;
const FLOOD_TRIGGER_X_T = 14.4;
const FLOOD_END_T = 24.4;
const FLOOR_RIGHT_END_T = 29.8;

const ZOOM_IN_BAIT_RECT = Object.freeze(rectTiles({ x: 10.45, y: 2.1, w: 1.5, h: 0.78 }));
const BLIND_SPIKE_X_T = 13.0;
const BLIND_SPIKE_W_T = 1.0;
const BLIND_SPIKE_H_T = 0.85;

const STAIR_1_SPEC = Object.freeze({ x: 15.4, topT: 1.6, w: 2.4, h: 0.45 });
const STAIR_2_SPEC = Object.freeze({ x: 18.8, topT: 3.1, w: 2.6, h: 0.45 });
const STAIR_3_SPEC = Object.freeze({ x: 22.2, topT: 4.6, w: 2.8, h: 0.45 });
const FLOOD_CAP_T = 2.55;
const FLOOD_RISE_RATE_T_S = 0.75;

const RESET_100_RECT = Object.freeze(rectTiles({ x: 23.8, y: 4.65, w: 1.2, h: 0.78 }));

const EXIT_DOOR_X_T = 28.0;
const EXIT_DOOR_FULL = Object.freeze({
  ...rectTiles({ x: EXIT_DOOR_X_T, y: 0, w: 1.5, h: 2.2 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});
const TINY_DOOR_HITBOX = Object.freeze(rectTiles({ x: EXIT_DOOR_X_T - 0.1, y: 0, w: 0.7, h: 0.9 }));

const SPAWN_POS = Object.freeze({
  x: tx(SPAWN_X_T),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

function buildCrayonPlat(id, spec) {
  return {
    id,
    ...rectTiles({
      x: spec.x,
      y: spec.topT - spec.h,
      w: spec.w,
      h: spec.h,
    }),
    type: 'solid',
    oneWay: true,
    passThrough: true,
    broken: false,
    customRender: true,
  };
}

let state = null;

function createInitialState() {
  const floorLeft = {
    id: 'cl-floor-left',
    x: tx(0),
    y: FLOOR_Y,
    w: tw(PIT_1_START_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const midAndRightFloor = {
    id: 'cl-floor-mid-right',
    x: tx(PIT_1_END_T),
    y: FLOOR_Y,
    w: tw(FLOOR_RIGHT_END_T - PIT_1_END_T),
    h: FLOOR_H,
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const basinLipWall = {
    id: 'cl-basin-lip',
    ...rectTiles({ x: FLOOD_END_T - 0.1, y: 0, w: 0.38, h: 0.6 }),
    type: 'solid',
    broken: false,
    customRender: true,
  };
  const stair1 = buildCrayonPlat('cl-stair-1', STAIR_1_SPEC);
  const stair2 = buildCrayonPlat('cl-stair-2', STAIR_2_SPEC);
  const stair3 = buildCrayonPlat('cl-stair-3', STAIR_3_SPEC);

  return {
    disposed: false,
    animFrames: 0,
    activeTool: 'RESIZE',
    prevGrounded: true,

    // Shrinking Viewport State
    viewScale: 1.0,
    targetScale: 1.0,
    jumpCount: 0,
    zoomResetDone: false,

    // Beat 1 Over-Zoom Bait
    midGroundTouched: false,
    overZoomTriggered: false,
    overZoomTimer: 0,
    overZoomScale: 1.85,
    blindSpikesActive: false,

    // Beat 2 Flood
    floodStarted: false,
    floodLevelT: 0,

    // Hero Center (tracked cleanly for 1.85x zoom focus)
    heroFocusX: SPAWN_POS.x + 14,
    heroFocusY: SPAWN_POS.y + 17,

    // Platforms
    floorLeft,
    midAndRightFloor,
    basinLipWall,
    stair1,
    stair2,
    stair3,
  };
}

function syncPlatforms(ctx) {
  if (!state || !ctx.world?.level) return;
  ctx.world.level.platforms = [
    state.floorLeft,
    state.midAndRightFloor,
    state.basinLipWall,
    state.stair1,
    state.stair2,
    state.stair3,
  ];
}

function resetAttempt(ctx) {
  const td = ctx.themeDirector || themeDirector;
  td.setEra(THEME_ERAS.MSPAINT);
  td.setDetailLevel(1);
  state = createInitialState();
  syncPlatforms(ctx);
  ctx.narrator.say('Har jump pe MS Paint canvas chhota hoga! Upar 100% dhoondh!');
}

function computeShrinkBox(scale) {
  const s = Math.max(0.4, Math.min(1.0, scale));
  const boxX = Math.round(28 * (1 - s));
  const boxY = Math.round(TOOLBAR_H + 24 * (1 - s));
  const boxW = Math.round(LOGICAL_WIDTH * s);
  const boxH = Math.round(WORKSPACE_H * s);
  return { x: boxX, y: boxY, w: boxW, h: boxH, scale: s };
}

function drawCrayonRect(g, x, y, w, h, fill, stroke = PAINT_BLACK, lineWidth = 3, step = 18) {
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);

  g.strokeStyle = stroke;
  g.lineWidth = lineWidth;
  g.lineJoin = 'round';
  g.beginPath();
  const cols = Math.max(2, Math.round(w / step));
  const rows = Math.max(2, Math.round(h / step));
  g.moveTo(x, y);
  for (let i = 1; i <= cols; i++) {
    const px = x + (w * i) / cols;
    const jy = i === cols ? 0 : CRAYON_JITTER[i % CRAYON_JITTER.length];
    g.lineTo(px, y + jy);
  }
  for (let j = 1; j <= rows; j++) {
    const py = y + (h * j) / rows;
    const jx = j === rows ? 0 : CRAYON_JITTER[(j + 2) % CRAYON_JITTER.length];
    g.lineTo(x + w + jx, py);
  }
  for (let i = cols - 1; i >= 0; i--) {
    const px = x + (w * i) / cols;
    const jy = i === 0 ? 0 : CRAYON_JITTER[(i + 5) % CRAYON_JITTER.length];
    g.lineTo(px, y + h + jy);
  }
  for (let j = rows - 1; j >= 0; j--) {
    const py = y + (h * j) / rows;
    const jx = j === 0 ? 0 : CRAYON_JITTER[(j + 7) % CRAYON_JITTER.length];
    g.lineTo(x + jx, py);
  }
  g.closePath();
  g.stroke();
}

// ─── Background Margin Workspace (Drawn OUTSIDE arenaTf) ───────────────────
function drawWorkspaceMargins(g) {
  g.save();

  // Fill stark MS Paint pasteboard behind the shrunk game viewport
  g.fillStyle = PAINT_WORKSPACE;
  g.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const box =
    state.overZoomTimer > 0
      ? { x: 0, y: TOOLBAR_H, w: LOGICAL_WIDTH, h: WORKSPACE_H, scale: 1 }
      : computeShrinkBox(state.viewScale);

  // Clean pure #FFFFFF inside the active canvas box
  g.fillStyle = PAINT_WHITE;
  g.fillRect(box.x, box.y, box.w, box.h);

  // Escalating sarcastic margin doodles when shrunk (exposed white/grey area)
  if (state.overZoomTimer <= 0 && box.scale <= 0.92) {
    const zoomPct = Math.round(box.scale * 100);
    const marginLeft = box.x + box.w + 18;
    const marginCenterY = box.y + box.h * 0.46;

    // Right margin roast doodles (multiline compact wrap so zero clipping even at 88%)
    const availW = LOGICAL_WIDTH - marginLeft;
    if (availW >= 90) {
      const rightLines =
        box.scale <= 0.54
          ? [`ZOOM: ${zoomPct}%`, 'MICROSCOPE', 'MANGWAUN? 🔬']
          : box.scale <= 0.66
            ? [`ZOOM: ${zoomPct}%`, 'PHONE AANKH', 'KE PAAS LA! 📱']
            : [`ZOOM: ${zoomPct}%`, 'CHASHMA', 'LAGA LE 👓'];
      g.font = availW < 180 ? '900 11px "JetBrains Mono", monospace' : '900 13px "JetBrains Mono", monospace';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      rightLines.forEach((line, idx) => {
        g.fillStyle = idx === 0 ? PAINT_RED : PAINT_BLACK;
        g.fillText(line, marginLeft, marginCenterY - 22 + idx * 18);
      });

      // Doodle magnifying glass in exposed lower-right corner
      if (box.scale <= 0.78 && availW >= 150) {
        const mx = Math.min(LOGICAL_WIDTH - 64, marginLeft + 62);
        const my = Math.min(LOGICAL_HEIGHT - 54, box.y + box.h - 24);
        g.strokeStyle = PAINT_BLACK;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(mx, my, 16, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.moveTo(mx + 12, my + 12);
        g.lineTo(mx + 25, my + 25);
        g.stroke();
      }
    }

    // Bottom margin message when shrunk further
    const bottomY = box.y + box.h + 26;
    if (bottomY < LOGICAL_HEIGHT - 16) {
      g.fillStyle = PAINT_RED;
      g.font = '900 13px "JetBrains Mono", monospace';
      g.textAlign = 'left';
      const bottomMsg =
        box.scale <= 0.54
          ? `ZOOM: ${zoomPct}% — MICROSCOPE MANGWAUN? 🔬`
          : box.scale <= 0.66
            ? `ZOOM: ${zoomPct}% — PHONE AANKH KE PAAS LA! 📱`
            : `ZOOM: ${zoomPct}% — CHASHMA LAGA LE BHAI 👓`;
      g.fillText(bottomMsg, box.x + 8, bottomY);
    }
  }

  g.restore();
}

// ─── World Geometry & Traps (Drawn INSIDE arenaTf) ─────────────────────────
function drawWorldInsideTransform(g) {
  g.save();

  // Floor Left (0..6.2t) & Mid+Right Floor (8.2..29.8t)
  drawCrayonRect(
    g,
    state.floorLeft.x,
    state.floorLeft.y,
    state.floorLeft.w,
    state.floorLeft.h,
    '#FAFAFA',
    PAINT_BLACK,
    3.5
  );
  drawCrayonRect(
    g,
    state.midAndRightFloor.x,
    state.midAndRightFloor.y,
    state.midAndRightFloor.w,
    state.midAndRightFloor.h,
    '#FAFAFA',
    PAINT_BLACK,
    3.5
  );

  // 0.6t Crayon Lip at x = 24.4 holding back Cyan Paint Flood
  const lip = state.basinLipWall;
  drawCrayonRect(g, lip.x, lip.y, lip.w, lip.h, PAINT_YELLOW, PAINT_BLACK, 2.5, 10);

  // Pit 1 Red Spikes recessed inside Pit (6.2..8.2t) so ledge standing is 100% fair
  const p1X = tx(PIT_1_START_T);
  const p1W = tw(PIT_1_END_T - PIT_1_START_T);
  const p1TopY = FLOOR_Y + 2;
  const p1BotY = FLOOR_Y + 34;
  g.fillStyle = PAINT_RED;
  g.strokeStyle = PAINT_BLACK;
  g.lineWidth = 2.2;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const bx = p1X + (i * p1W) / 4;
    g.moveTo(bx, p1BotY);
    g.lineTo(bx + p1W / 8, p1TopY);
    g.lineTo(bx + p1W / 4, p1BotY);
  }
  g.closePath();
  g.fill();
  g.stroke();

  // Stairs above Flood Basin
  for (const st of [state.stair1, state.stair2, state.stair3]) {
    drawCrayonRect(g, st.x, st.y, st.w, st.h, PAINT_WHITE, PAINT_BLACK, 3);
  }

  // Beat 1 [ 🔍+ ZOOM IN ] Floating Bait Icon (10.6..11.8t, y = 2.1t)
  if (!state.overZoomTriggered) {
    const bob = Math.sin(state.animFrames * 0.12) * 3;
    const zx = ZOOM_IN_BAIT_RECT.x;
    const zy = ZOOM_IN_BAIT_RECT.y + bob;
    const zw = ZOOM_IN_BAIT_RECT.w;
    const zh = ZOOM_IN_BAIT_RECT.h;

    g.fillStyle = PAINT_GREY;
    g.fillRect(zx, zy, zw, zh);
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2;
    g.strokeRect(zx, zy, zw, zh);
    g.fillStyle = PAINT_BLUE_HANDLE;
    g.font = '900 8px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🔍+ ZOOM', zx + zw * 0.5, zy + zh * 0.5);
  }

  // Armed Blind-Zoom Spikes (13.0..14.0t, y = 0)
  if (state.blindSpikesActive) {
    const bsX = tx(BLIND_SPIKE_X_T);
    const bsW = tw(BLIND_SPIKE_W_T);
    const bsH = th(BLIND_SPIKE_H_T);
    const bsY = FLOOR_Y - bsH;
    g.fillStyle = PAINT_RED;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.2;
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const bx = bsX + (i * bsW) / 3;
      g.moveTo(bx, FLOOR_Y);
      g.lineTo(bx + bsW / 6, bsY);
      g.lineTo(bx + bsW / 3, FLOOR_Y);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Beat 2 Rising Neon-Cyan Paint Flood in Basin (15.0..24.4t)
  if (state.floodLevelT > 0.02) {
    const fx = tx(MID_END_T);
    const fw = tw(FLOOD_END_T - MID_END_T - 0.1);
    const fh = th(state.floodLevelT);
    const fy = FLOOR_Y - fh;

    g.fillStyle = PAINT_CYAN_FLOOD;
    g.fillRect(fx, fy, fw, fh);

    // Pixelated highlight foam strip along flood crest
    g.fillStyle = PAINT_CYAN_WAVE;
    const cols = 12;
    const cw = fw / cols;
    for (let i = 0; i < cols; i++) {
      const bump = (i + Math.floor(state.animFrames / 5)) % 2 === 0 ? 4 : 1;
      g.fillRect(fx + i * cw, fy - bump, cw - 1, bump + 2);
    }
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.2;
    g.strokeRect(fx, fy, fw, fh);
  }

  // Top Tipped Paint Bucket Warning Icon over Flood Basin
  if (state.floodStarted && !state.zoomResetDone) {
    const bx = tx(19.0);
    const by = tyFromFloor(6.0, 0);
    g.save();
    g.translate(bx, by);
    g.rotate(0.45);
    g.fillStyle = PAINT_GREY;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.2;
    g.fillRect(-12, -12, 24, 24);
    g.strokeRect(-12, -12, 24, 24);
    g.fillStyle = PAINT_CYAN_FLOOD;
    g.fillRect(6, 4, 8, 12);
    g.restore();
  }

  // Beat 3 [ ⛶ 100% ] Switch on STAIR_3 (x = 23.6, y = 4.6t)
  if (!state.zoomResetDone) {
    const bob = Math.sin(state.animFrames * 0.14) * 2.5;
    const rx = RESET_100_RECT.x;
    const ry = RESET_100_RECT.y + bob;
    const rw = RESET_100_RECT.w;
    const rh = RESET_100_RECT.h;

    g.fillStyle = PAINT_BLUE_HANDLE;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.fillRect(rx, ry, rw, rh);
    g.strokeRect(rx, ry, rw, rh);
    g.fillStyle = PAINT_WHITE;
    g.font = '900 8.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('⛶ 100%', rx + rw * 0.5, ry + rh * 0.5);
  }

  // Beat 3 Exit Door: Microscopic (0.45t x 0.55t) until zoomResetDone -> Full-Size Emerald Door!
  if (!state.zoomResetDone) {
    const dx = tx(EXIT_DOOR_X_T);
    const dw = tw(0.45);
    const dh = th(0.55);
    const dy = FLOOR_Y - dh;
    drawCrayonRect(g, dx, dy, dw, dh, PAINT_GREEN, PAINT_BLACK, 2, 8);
    g.fillStyle = PAINT_BLACK;
    g.font = '900 7.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('EXIT (SIZE: XS)', dx + dw * 0.5, dy - 10);
  } else {
    const ex = EXIT_DOOR_FULL.x;
    const ey = EXIT_DOOR_FULL.y;
    const ew = EXIT_DOOR_FULL.w;
    const eh = EXIT_DOOR_FULL.h;
    drawCrayonRect(g, ex, ey, ew, eh, PAINT_GREEN, PAINT_BLACK, 3);
    g.fillStyle = PAINT_GREEN_DARK;
    g.fillRect(ex + 7, ey + 8, ew - 14, eh - 12);
    g.fillStyle = PAINT_YELLOW;
    g.beginPath();
    g.arc(ex + ew - 11, ey + eh * 0.55, 3.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PAINT_BLACK;
    g.font = '900 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText('EXIT 100%', ex + ew * 0.5, ey - 9);
  }

  g.restore();
}

// ─── Overlay UI: Resize Handles & Unscaled MS Paint Toolbar (DrawForeground) ──
function drawMsPaintForeground(g) {
  g.save();

  // 1. MS Paint Resize Handle Bounding Frame around shrunk box
  if (state.overZoomTimer <= 0 && !state.zoomResetDone && state.viewScale < 0.995) {
    const box = computeShrinkBox(state.viewScale);
    g.strokeStyle = PAINT_BLUE_HANDLE;
    g.lineWidth = 2;
    g.setLineDash([6, 4]);
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.setLineDash([]);

    // 8 Solid Blue Square Resize Handles
    const hs = 7;
    const half = Math.floor(hs * 0.5);
    const pts = [
      [box.x, box.y],
      [box.x + box.w * 0.5, box.y],
      [box.x + box.w, box.y],
      [box.x, box.y + box.h * 0.5],
      [box.x + box.w, box.y + box.h * 0.5],
      [box.x, box.y + box.h],
      [box.x + box.w * 0.5, box.y + box.h],
      [box.x + box.w, box.y + box.h],
    ];
    for (const [hx, hy] of pts) {
      g.fillStyle = PAINT_BLUE_HANDLE;
      g.strokeStyle = PAINT_WHITE;
      g.lineWidth = 1.5;
      g.fillRect(hx - half, hy - half, hs, hs);
      g.strokeRect(hx - half, hy - half, hs, hs);
    }

    // Animated diagonal double-headed resize arrow pulling bottom-right handle inward
    const cx = box.x + box.w + Math.sin(state.animFrames * 0.25) * 3;
    const cy = box.y + box.h + Math.sin(state.animFrames * 0.25) * 3;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx + 2, cy + 2);
    g.lineTo(cx + 16, cy + 16);
    // NW arrowhead
    g.moveTo(cx + 2, cy + 2);
    g.lineTo(cx + 9, cy + 3);
    g.moveTo(cx + 2, cy + 2);
    g.lineTo(cx + 3, cy + 9);
    // SE arrowhead
    g.moveTo(cx + 16, cy + 16);
    g.lineTo(cx + 9, cy + 15);
    g.moveTo(cx + 16, cy + 16);
    g.lineTo(cx + 15, cy + 9);
    g.stroke();
  }

  // 2. Over-Zoom 185% Prank Warning Badge
  if (state.overZoomTimer > 0) {
    g.fillStyle = PAINT_RED;
    g.strokeStyle = PAINT_BLACK;
    g.lineWidth = 2.5;
    g.fillRect(LOGICAL_WIDTH * 0.5 - 140, TOOLBAR_H + 8, 280, 26);
    g.strokeRect(LOGICAL_WIDTH * 0.5 - 140, TOOLBAR_H + 8, 280, 26);
    g.fillStyle = PAINT_WHITE;
    g.font = '900 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('185% OVER-ZOOM!! AANKH MEIN GHUSA DIYA!', LOGICAL_WIDTH * 0.5, TOOLBAR_H + 21);
  }

  // 3. Unscaled Crisp MS Paint Top Toolbar (height = 34px)
  g.fillStyle = PAINT_GREY;
  g.fillRect(0, 0, LOGICAL_WIDTH, TOOLBAR_H);
  g.fillStyle = PAINT_WHITE;
  g.fillRect(0, 0, LOGICAL_WIDTH, 2);
  g.fillStyle = PAINT_GREY_DARK;
  g.fillRect(0, TOOLBAR_H - 2, LOGICAL_WIDTH, 2);
  g.fillStyle = PAINT_BLACK;
  g.fillRect(0, TOOLBAR_H - 1, LOGICAL_WIDTH, 1);

  g.fillStyle = PAINT_NAVY;
  g.fillRect(8, 5, 134, 24);
  g.fillStyle = PAINT_WHITE;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('untitled - Paint', 15, 17);

  const tools = [
    { id: 'RESIZE', label: 'RESIZE', badge: '⤡' },
    { id: 'ZOOMIN', label: 'ZOOM+', badge: '🔍' },
    { id: 'BUCKET', label: 'BUCKET', badge: '🪣' },
    { id: 'FULL100', label: '100% HD', badge: '⛶' },
  ];
  let bx = 152;
  for (const t of tools) {
    const active = state.activeTool === t.id;
    g.fillStyle = active ? PAINT_WHITE : PAINT_GREY;
    g.fillRect(bx, 5, 104, 24);
    g.strokeStyle = active ? PAINT_RED : PAINT_BLACK;
    g.lineWidth = active ? 2 : 1.5;
    g.strokeRect(bx, 5, 104, 24);
    g.fillStyle = active ? PAINT_RED : PAINT_BLACK;
    g.font = active ? '900 9.5px "JetBrains Mono", monospace' : '700 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`${t.badge} ${t.label}`, bx + 52, 17.5);
    bx += 110;
  }

  // Live Zoom Percentage Indicator in Toolbar
  const pct =
    state.overZoomTimer > 0 ? 185 : Math.round(state.viewScale * 100);
  g.fillStyle = pct === 100 ? '#DCFCE7' : pct > 100 || pct <= 64 ? '#FEE2E2' : PAINT_WHITE;
  g.strokeStyle = PAINT_BLACK;
  g.lineWidth = 2;
  g.fillRect(LOGICAL_WIDTH - 134, 5, 124, 24);
  g.strokeRect(LOGICAL_WIDTH - 134, 5, 124, 24);
  g.fillStyle = pct === 100 ? PAINT_GREEN_DARK : PAINT_BLACK;
  g.font = '900 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(`🔍 ZOOM: ${pct}%`, LOGICAL_WIDTH - 72, 17.5);

  g.restore();
}

export default {
  id: 19,
  slot: 19,
  slug: 'chashma_laga_le',
  code: 'LVL 20',
  name: 'CHASHMA LAGA LE',
  adapter: true,
  narratorIntro: 'Har jump pe screen chhoti hogi! Upar 100% dhoondh!',
  narratorShame: 'Screen itni chhoti ho gayi ki microscope bhi haar maan gaya!',
  narratorZeroDeath: 'Eagle eyes! Bin chashme ke seedha 100% HD reset maar diya! 👓✅',
  clearTitle: 'LVL 20 CLEARED — 100% VISION RESTORED! 👓✨',
  clue: {
    afterDeaths: 3,
    sound: 'yaad_aya',
    text: "Har jump pe screen chhoti hogi! Beech wale 'ZOOM IN' icon ko mat chhoo (warna zyada zoom ho jaayega). Paint flood se bach ke seedhi upar chadh, sabse upar neela '100%' button dabaa taaki darwaza bada ho jaaye, phir neeche kood!",
  },

  spawn: SPAWN_POS,
  exit: EXIT_DOOR_FULL,
  platforms: [],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Zoom maanga tha, aankh mein ghusa diya! 🔍💀',
    'Cyan paint mein doob gaya! 🎨',
    'Itne chhote darwaze mein chinti ghusegi! Upar 100% dabaa! 🐜',
    'Gaddhe mein gir gaya!',
  ],

  getLevelState() {
    if (!state) return null;
    return {
      era: themeDirector.getEra(),
      activeTool: state.activeTool,
      viewScale: Number(state.viewScale.toFixed(3)),
      targetScale: Number(state.targetScale.toFixed(2)),
      jumpCount: state.jumpCount,
      zoomResetDone: state.zoomResetDone,
      overZoomActive: state.overZoomTimer > 0,
      overZoomScale: state.overZoomScale,
      floodStarted: state.floodStarted,
      floodLevelT: Number(state.floodLevelT.toFixed(2)),
      blindSpikesActive: state.blindSpikesActive,
    };
  },

  getArenaTransform() {
    if (!state) return null;
    if (state.overZoomTimer > 0) {
      return {
        clipRect: { x: 0, y: TOOLBAR_H, w: LOGICAL_WIDTH, h: WORKSPACE_H },
        cx: state.heroFocusX,
        cy: state.heroFocusY,
        translateX: LOGICAL_WIDTH * 0.5 - state.heroFocusX,
        translateY: TOOLBAR_H + WORKSPACE_H * 0.5 - state.heroFocusY,
        scale: state.overZoomScale,
      };
    }
    const box = computeShrinkBox(state.viewScale);
    return {
      clipRect: { x: box.x, y: box.y, w: box.w, h: box.h },
      cx: 0,
      cy: TOOLBAR_H,
      translateX: box.x,
      translateY: box.y - TOOLBAR_H,
      scale: box.scale,
    };
  },

  init(ctx) {
    resetAttempt(ctx);
  },

  onRespawn(ctx) {
    resetAttempt(ctx);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;

    state.animFrames += 1;
    const hero = ctx.hero;
    state.heroFocusX = hero.x + hero.w * 0.5;
    state.heroFocusY = hero.y + hero.h * 0.5;

    const heroCenterT = pxToTileX(state.heroFocusX);
    const heroBottomUpT = pxToTileYFromFloor(hero.y + hero.h);

    // Track genuine takeoff on tick following jump
    if (state.prevGrounded && !hero.grounded && hero.vy < -100) {
      state.jumpCount += 1;
      if (!state.zoomResetDone) {
        const nextScale = Math.max(0.4, Number((state.targetScale - 0.12).toFixed(2)));
        if (nextScale < state.targetScale) {
          state.targetScale = nextScale;
          ctx.audio.play('viewport_shrink_zip', { channel: AUDIO_CHANNELS.SFX });
          if (state.jumpCount === 1) {
            ctx.narrator.roast('Arre screen chhoti ho gayi? 👓', {
              duration: 1.8,
              syncHud: true,
            });
          }
        }
      }
    }
    state.prevGrounded = Boolean(hero.grounded);

    // Deterministic exponential lerp for crisp viewport resize
    const alpha = 1 - Math.exp(-12 * dt);
    state.viewScale += (state.targetScale - state.viewScale) * alpha;
    if (Math.abs(state.targetScale - state.viewScale) < 0.002) {
      state.viewScale = state.targetScale;
    }

    if (state.overZoomTimer > 0) {
      state.overZoomTimer = Math.max(0, state.overZoomTimer - dt);
    }

    // Pit 1 Spikes (6.2 .. 8.2t — only lethal once descending below ledge FLOOR_Y + 4)
    const inPit1 = heroCenterT >= PIT_1_START_T && heroCenterT <= PIT_1_END_T;
    if (inPit1 && hero.y + hero.h > FLOOR_Y + 4) {
      ctx.triggerDeath('MS Paint ke gaddhe mein gir gaya!', 'bonk', {
        reason: 'mspaint_pit',
      });
      return;
    }

    if (!state.midGroundTouched && hero.grounded && heroCenterT >= PIT_1_END_T && heroCenterT <= MID_END_T) {
      state.midGroundTouched = true;
    }

    // Beat 1: [ 🔍+ ZOOM IN ] Bait Trap (10.6 .. 11.8t, y = 2.1t)
    if (!state.overZoomTriggered && state.midGroundTouched && rectsOverlap(hero, ZOOM_IN_BAIT_RECT)) {
      state.overZoomTriggered = true;
      state.overZoomTimer = 2.4;
      state.blindSpikesActive = true;
      state.activeTool = 'ZOOMIN';
      ctx.audio.play('magnifier_pop_ding', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(7, 0.16);
      ctx.narrator.roast('LE! AB TOO CLOSE HAI! 😵💫', {
        duration: 2.0,
        syncHud: true,
      });
    }

    if (state.blindSpikesActive) {
      const blindBox = {
        x: tx(BLIND_SPIKE_X_T) + 4,
        y: FLOOR_Y - th(BLIND_SPIKE_H_T) + 3,
        w: tw(BLIND_SPIKE_W_T) - 8,
        h: th(BLIND_SPIKE_H_T) - 3,
      };
      if (rectsOverlap(hero, blindBox)) {
        ctx.triggerDeath('Zoom maanga tha, aankh mein ghusa diya! 🔍💀', 'bonk', {
          reason: 'zoom_blind_spike',
        });
        return;
      }
    }

    // Beat 2: Paint Bucket Flood Rising (x >= 14.4t)
    if (!state.floodStarted && heroCenterT >= FLOOD_TRIGGER_X_T) {
      state.floodStarted = true;
      state.activeTool = 'BUCKET';
      ctx.audio.play('paint_flood_alarm', { channel: AUDIO_CHANNELS.SFX });
      ctx.narrator.roast('PAINT BUCKET LEAK! UPAR BHAAG!', {
        duration: 2.2,
        syncHud: true,
      });
    }

    if (state.floodStarted && !state.zoomResetDone) {
      state.floodLevelT = Math.min(FLOOD_CAP_T, state.floodLevelT + FLOOD_RISE_RATE_T_S * dt);
    }

    if (
      state.floodLevelT > 0.15 &&
      heroCenterT >= MID_END_T &&
      heroCenterT <= FLOOD_END_T - 0.1 &&
      heroBottomUpT < state.floodLevelT - 0.08
    ) {
      ctx.triggerDeath('Cyan paint mein doob gaya! 🎨', 'paint_flood_alarm', {
        reason: 'paint_flood',
      });
      return;
    }

    // Beat 3: [ ⛶ 100% ] Switch on STAIR_3 (x = 23.6, y = 4.6t)
    if (!state.zoomResetDone && rectsOverlap(hero, RESET_100_RECT)) {
      state.zoomResetDone = true;
      state.overZoomTimer = 0;
      state.targetScale = 1.0;
      state.activeTool = 'FULL100';
      ctx.audio.play('resize_snap_full', { channel: AUDIO_CHANNELS.SFX });
      ctx.renderer.triggerShake(8, 0.2);
      ctx.ui.showToast?.('100% HD RESTORED! AB NEECHE KOOD! ✨', 2400);
      ctx.narrator.roast('100% HD RESTORED! AB NEECHE KOOD! ✨', {
        duration: 2.2,
        syncHud: true,
      });
    }

    // Beat 3: Microscopic Door Bonk while !zoomResetDone
    if (!state.zoomResetDone && rectsOverlap(hero, TINY_DOOR_HITBOX)) {
      ctx.triggerDeath(
        'Itne chhote darwaze mein chinti ghusegi! Upar 100% dabaa! 🐜',
        'bonk',
        { reason: 'tiny_door_bonk' }
      );
      return;
    }
  },

  onExit() {
    if (!state || !state.zoomResetDone) return false;
    return true;
  },

  dispose(ctx) {
    (ctx?.themeDirector || themeDirector).reset();
    if (state) state.disposed = true;
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    const hx = pxToTileX(ctx.hero.x).toFixed(2);
    return [
      `L20 Zoom=${Math.round(state.viewScale * 100)}% Jumps=${state.jumpCount} HeroX=${hx}t`,
      `Flood=${state.floodLevelT.toFixed(2)}t Reset100=${state.zoomResetDone} OverZoom=${state.overZoomTimer > 0}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawWorkspaceMargins(g);
  },

  draw(ctx, g) {
    void ctx;
    drawWorldInsideTransform(g);
  },

  drawForeground(ctx, g) {
    void ctx;
    drawMsPaintForeground(g);
  },
};
