import { COLORS, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config.js';

export const DEG_TO_RAD = Math.PI / 180;

export const PAPER3D_STYLES = Object.freeze({
  paper: Object.freeze({
    top: '#F2EEE4',
    front: '#FFFDF8',
    back: '#E3DDD0',
    left: '#DDD6C7',
    right: '#C9C0AE',
    bottom: '#B8AF9E',
    ink: '#111111',
    lineWidth: 2,
  }),
  platform: Object.freeze({
    top: '#F2EEE4',
    front: '#EFECE4',
    back: '#DDD6C7',
    left: '#DDD6C7',
    right: '#C9C0AE',
    bottom: '#B8AF9E',
    ink: '#111111',
    lineWidth: 2,
  }),
  danger: Object.freeze({
    top: '#FF6B5B',
    front: '#F04438',
    back: '#C82820',
    left: '#D92D20',
    right: '#B42318',
    bottom: '#912018',
    ink: '#111111',
    lineWidth: 2.2,
  }),
  emerald: Object.freeze({
    top: '#34D399',
    front: '#10B981',
    back: '#059669',
    left: '#059669',
    right: '#047857',
    bottom: '#065F46',
    ink: '#111111',
    lineWidth: 2.2,
  }),
  amber: Object.freeze({
    top: '#FFE45E',
    front: '#FFD60A',
    back: '#EAB308',
    left: '#FACC15',
    right: '#CA8A04',
    bottom: '#A16207',
    ink: '#111111',
    lineWidth: 2,
  }),
  dark: Object.freeze({
    top: '#3E3C38',
    front: '#2A2825',
    back: '#1F1E1C',
    left: '#242220',
    right: '#1A1917',
    bottom: '#111111',
    ink: '#111111',
    lineWidth: 2,
  }),
  hero: Object.freeze({
    top: '#7DD3FC',
    front: '#38BDF8',
    back: '#0EA5E9',
    left: '#38BDF8',
    right: '#0284C7',
    bottom: '#0369A1',
    ink: '#111111',
    lineWidth: 2.4,
  }),
});

export function resolvePaperStyle(styleOrName = 'paper') {
  if (typeof styleOrName === 'string') {
    return PAPER3D_STYLES[styleOrName] || PAPER3D_STYLES.paper;
  }
  const base = PAPER3D_STYLES[styleOrName?.preset || 'paper'] || PAPER3D_STYLES.paper;
  return {
    top: styleOrName.top || base.top,
    front: styleOrName.front || base.front,
    back: styleOrName.back || base.back,
    left: styleOrName.left || base.left,
    right: styleOrName.right || base.right,
    bottom: styleOrName.bottom || base.bottom,
    ink: styleOrName.ink || base.ink,
    lineWidth: Number.isFinite(styleOrName.lineWidth) ? styleOrName.lineWidth : base.lineWidth,
  };
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalize3(v) {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Create a deterministic 3D camera supporting seamless 2D<->3D morphing,
 * 90-degree FEZ cube orbiting, and 3rd-person perspective chase views.
 */
export function createCamera3D(opts = {}) {
  const fovDeg = Number.isFinite(opts.fovDeg) ? opts.fovDeg : 53;
  const dist = Number.isFinite(opts.dist)
    ? opts.dist
    : (LOGICAL_WIDTH * 0.5) / Math.tan((fovDeg * DEG_TO_RAD) * 0.5);
  return {
    yaw: Number.isFinite(opts.yaw) ? opts.yaw : 0, // radians
    pitch: Number.isFinite(opts.pitch) ? opts.pitch : 0, // radians
    roll: Number.isFinite(opts.roll) ? opts.roll : 0, // radians
    fovDeg,
    dist,
    perspective: Number.isFinite(opts.perspective) ? clamp(opts.perspective, 0, 1) : 1,
    nearPlane: Number.isFinite(opts.nearPlane) ? Math.max(8, opts.nearPlane) : 24,
    lookAt: {
      x: opts.lookAt?.x ?? LOGICAL_WIDTH * 0.5,
      y: opts.lookAt?.y ?? LOGICAL_HEIGHT * 0.5,
      z: opts.lookAt?.z ?? 0,
    },
    camPos: opts.camPos
      ? { x: opts.camPos.x, y: opts.camPos.y, z: opts.camPos.z }
      : null,
    screenCenter: {
      x: opts.screenCenter?.x ?? LOGICAL_WIDTH * 0.5,
      y: opts.screenCenter?.y ?? LOGICAL_HEIGHT * 0.5,
    },
  };
}

export function lerpAngleRad(from, to, t) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

export function lerpCamera3D(cam, target, alpha = 0.16) {
  const t = clamp(alpha, 0, 1);
  if (Number.isFinite(target.yaw)) cam.yaw = lerp(cam.yaw, target.yaw, t);
  if (Number.isFinite(target.pitch)) cam.pitch = lerp(cam.pitch, target.pitch, t);
  if (Number.isFinite(target.roll)) cam.roll = lerp(cam.roll, target.roll, t);
  if (Number.isFinite(target.fovDeg)) cam.fovDeg = lerp(cam.fovDeg, target.fovDeg, t);
  if (Number.isFinite(target.dist)) cam.dist = lerp(cam.dist, target.dist, t);
  if (Number.isFinite(target.perspective)) cam.perspective = lerp(cam.perspective, target.perspective, t);
  if (target.lookAt) {
    cam.lookAt.x = lerp(cam.lookAt.x, target.lookAt.x, t);
    cam.lookAt.y = lerp(cam.lookAt.y, target.lookAt.y, t);
    cam.lookAt.z = lerp(cam.lookAt.z, target.lookAt.z, t);
  }
  if (target.camPos) {
    if (!cam.camPos) cam.camPos = { ...target.camPos };
    else {
      cam.camPos.x = lerp(cam.camPos.x, target.camPos.x, t);
      cam.camPos.y = lerp(cam.camPos.y, target.camPos.y, t);
      cam.camPos.z = lerp(cam.camPos.z, target.camPos.z, t);
    }
  } else if (target.camPos === null) {
    cam.camPos = null;
  }
  if (target.screenCenter) {
    cam.screenCenter.x = lerp(cam.screenCenter.x, target.screenCenter.x, t);
    cam.screenCenter.y = lerp(cam.screenCenter.y, target.screenCenter.y, t);
  }
}

export function computeCameraBasis(cam) {
  const lookAt = cam.lookAt || { x: LOGICAL_WIDTH * 0.5, y: LOGICAL_HEIGHT * 0.5, z: 0 };
  const fovRad = clamp((cam.fovDeg || 53) * DEG_TO_RAD, 0.12, 2.35);
  const focalPx = (LOGICAL_WIDTH * 0.5) / Math.tan(fovRad * 0.5);
  const dist = Number.isFinite(cam.dist) && cam.dist > 10 ? cam.dist : focalPx;

  let eye;
  if (cam.camPos) {
    eye = { x: cam.camPos.x, y: cam.camPos.y, z: cam.camPos.z };
  } else {
    const yaw = cam.yaw || 0;
    const pitch = clamp(cam.pitch || 0, -1.35, 1.35);
    const cosP = Math.cos(pitch);
    eye = {
      x: lookAt.x - Math.sin(yaw) * cosP * dist,
      y: lookAt.y - Math.sin(pitch) * dist,
      z: lookAt.z - Math.cos(yaw) * cosP * dist,
    };
  }

  const forward = normalize3({
    x: lookAt.x - eye.x,
    y: lookAt.y - eye.y,
    z: lookAt.z - eye.z,
  });

  // World UP is (0, -1, 0) because Canvas +Y points down.
  const upWorld = { x: 0, y: -1, z: 0 };
  let right = cross3(forward, upWorld);
  if (Math.hypot(right.x, right.y, right.z) < 1e-5) {
    right = { x: 1, y: 0, z: 0 };
  } else {
    right = normalize3(right);
  }
  let down = normalize3(cross3(forward, right));

  if (cam.roll) {
    const c = Math.cos(cam.roll);
    const s = Math.sin(cam.roll);
    const r0 = right;
    const d0 = down;
    right = {
      x: r0.x * c + d0.x * s,
      y: r0.y * c + d0.y * s,
      z: r0.z * c + d0.z * s,
    };
    down = {
      x: d0.x * c - r0.x * s,
      y: d0.y * c - r0.y * s,
      z: d0.z * c - r0.z * s,
    };
  }

  return {
    eye,
    right,
    down,
    forward,
    focalPx,
    dist,
    perspective: clamp(cam.perspective ?? 1, 0, 1),
    nearPlane: Math.max(8, cam.nearPlane || 24),
    screenCenter: cam.screenCenter || { x: LOGICAL_WIDTH * 0.5, y: LOGICAL_HEIGHT * 0.5 },
  };
}

export function toCameraSpace(basis, x, y, z) {
  const rx = x - basis.eye.x;
  const ry = y - basis.eye.y;
  const rz = z - basis.eye.z;
  return {
    cx: rx * basis.right.x + ry * basis.right.y + rz * basis.right.z,
    cy: rx * basis.down.x + ry * basis.down.y + rz * basis.down.z,
    cz: rx * basis.forward.x + ry * basis.forward.y + rz * basis.forward.z,
  };
}

export function projectCamPoint(basis, camPt) {
  const p = basis.perspective;
  const effZ = basis.dist * (1 - p) + Math.max(basis.nearPlane, camPt.cz) * p;
  const scale = basis.focalPx / Math.max(basis.nearPlane, effZ);
  return {
    sx: basis.screenCenter.x + camPt.cx * scale,
    sy: basis.screenCenter.y + camPt.cy * scale,
    viewZ: camPt.cz,
    scale,
    behind: camPt.cz <= basis.nearPlane,
  };
}

export function projectPoint(camOrBasis, x, y, z) {
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  return projectCamPoint(basis, toCameraSpace(basis, x, y, z));
}

/**
 * Sutherland-Hodgman clip of a polygon in camera space against `cz >= nearPlane`
 * so 3D surfaces passing behind the camera never invert or tear across the screen.
 */
export function clipPolyToNearPlane(camPts, nearPlane = 24) {
  if (!camPts || camPts.length < 3) return [];
  const out = [];
  const len = camPts.length;
  for (let i = 0; i < len; i++) {
    const a = camPts[i];
    const b = camPts[(i + 1) % len];
    const aIn = a.cz >= nearPlane;
    const bIn = b.cz >= nearPlane;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const denom = a.cz - b.cz;
      const t = Math.abs(denom) > 1e-6 ? (a.cz - nearPlane) / denom : 0;
      out.push({
        cx: a.cx + (b.cx - a.cx) * t,
        cy: a.cy + (b.cy - a.cy) * t,
        cz: nearPlane,
      });
    } else if (!aIn && bIn) {
      const denom = b.cz - a.cz;
      const t = Math.abs(denom) > 1e-6 ? (nearPlane - a.cz) / denom : 0;
      out.push({
        cx: a.cx + (b.cx - a.cx) * t,
        cy: a.cy + (b.cy - a.cy) * t,
        cz: nearPlane,
      });
      out.push(b);
    }
  }
  return out;
}

function drawProjectedPoly(ctx, basis, worldVerts, fillStyle, strokeStyle, lineWidth = 2, alpha = 1) {
  const camPts = worldVerts.map((v) => toCameraSpace(basis, v.x, v.y, v.z));
  const clipped = clipPolyToNearPlane(camPts, basis.nearPlane);
  if (clipped.length < 3) return null;

  const screenPts = clipped.map((cp) => projectCamPoint(basis, cp));
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.beginPath();
  ctx.moveTo(screenPts[0].sx, screenPts[0].sy);
  for (let i = 1; i < screenPts.length; i++) {
    ctx.lineTo(screenPts[i].sx, screenPts[i].sy);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle && lineWidth > 0) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
  return screenPts;
}

function drawStampDecalOnQuad(ctx, pts, text = 'KALESH', inkColor = '#F04438') {
  if (!pts || pts.length < 4) return;
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.sx;
    cy += p.sy;
  }
  cx /= pts.length;
  cy /= pts.length;
  const dx = pts[1].sx - pts[0].sx;
  const dy = pts[1].sy - pts[0].sy;
  const w = Math.hypot(dx, dy);
  const h = Math.hypot(pts[3].sx - pts[0].sx, pts[3].sy - pts[0].sy);
  if (w < 26 || h < 14) return;

  const angle = Math.atan2(dy, dx) - 0.14;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const padW = Math.min(w * 0.78, Math.max(38, text.length * 8.5));
  const padH = Math.min(h * 0.65, 22);
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(-padW * 0.5, -padH * 0.5, padW, padH);
  ctx.fillStyle = inkColor;
  ctx.font = `800 ${Math.max(8, Math.min(13, Math.floor(padH * 0.56)))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5, padW - 6);
  ctx.restore();
}

/**
 * Draw a 3D Paper-Ink axis-aligned box with back-face culling, internal face depth sort,
 * and optional crooked red `KALESH` stamp or face badge decal.
 */
export function drawBox3D(ctx, camOrBasis, box, style = 'paper') {
  if (!box) return;
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const pal = resolvePaperStyle(style);
  const alpha = Number.isFinite(box.alpha) ? box.alpha : 1;
  const doubleSided = Boolean(box.doubleSided);

  const x0 = box.x;
  const x1 = box.x + (box.w ?? 32);
  const y0 = box.y;
  const y1 = box.y + (box.h ?? 32);
  const d = box.d ?? 32;
  const z0 = box.z !== undefined ? box.z : (box.zCenter ?? 0) - d * 0.5;
  const z1 = z0 + d;

  const faces = [
    {
      name: 'top',
      normal: { x: 0, y: -1, z: 0 },
      center: { x: (x0 + x1) * 0.5, y: y0, z: (z0 + z1) * 0.5 },
      color: pal.top,
      verts: [
        { x: x0, y: y0, z: z1 },
        { x: x1, y: y0, z: z1 },
        { x: x1, y: y0, z: z0 },
        { x: x0, y: y0, z: z0 },
      ],
    },
    {
      name: 'bottom',
      normal: { x: 0, y: 1, z: 0 },
      center: { x: (x0 + x1) * 0.5, y: y1, z: (z0 + z1) * 0.5 },
      color: pal.bottom,
      verts: [
        { x: x0, y: y1, z: z0 },
        { x: x1, y: y1, z: z0 },
        { x: x1, y: y1, z: z1 },
        { x: x0, y: y1, z: z1 },
      ],
    },
    {
      name: 'front',
      normal: { x: 0, y: 0, z: -1 },
      center: { x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, z: z0 },
      color: pal.front,
      verts: [
        { x: x0, y: y0, z: z0 },
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y1, z: z0 },
        { x: x0, y: y1, z: z0 },
      ],
    },
    {
      name: 'back',
      normal: { x: 0, y: 0, z: 1 },
      center: { x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, z: z1 },
      color: pal.back,
      verts: [
        { x: x1, y: y0, z: z1 },
        { x: x0, y: y0, z: z1 },
        { x: x0, y: y1, z: z1 },
        { x: x1, y: y1, z: z1 },
      ],
    },
    {
      name: 'left',
      normal: { x: -1, y: 0, z: 0 },
      center: { x: x0, y: (y0 + y1) * 0.5, z: (z0 + z1) * 0.5 },
      color: pal.left,
      verts: [
        { x: x0, y: y0, z: z1 },
        { x: x0, y: y0, z: z0 },
        { x: x0, y: y1, z: z0 },
        { x: x0, y: y1, z: z1 },
      ],
    },
    {
      name: 'right',
      normal: { x: 1, y: 0, z: 0 },
      center: { x: x1, y: (y0 + y1) * 0.5, z: (z0 + z1) * 0.5 },
      color: pal.right,
      verts: [
        { x: x1, y: y0, z: z0 },
        { x: x1, y: y0, z: z1 },
        { x: x1, y: y1, z: z1 },
        { x: x1, y: y1, z: z0 },
      ],
    },
  ];

  const visibleFaces = [];
  for (const f of faces) {
    const toEye = {
      x: basis.eye.x - f.center.x,
      y: basis.eye.y - f.center.y,
      z: basis.eye.z - f.center.z,
    };
    const facingDot = dot3(f.normal, toEye);
    if (!doubleSided && basis.perspective > 0.05 && facingDot <= -1) continue;
    // In near-2D flat ortho mode, only draw front (-Z) and top (-Y) cleanly to avoid edge overlap
    if (basis.perspective <= 0.05 && f.name !== 'front' && f.name !== 'top') continue;
    const camCenter = toCameraSpace(basis, f.center.x, f.center.y, f.center.z);
    visibleFaces.push({ ...f, depth: camCenter.cz, facingDot });
  }

  visibleFaces.sort((a, b) => b.depth - a.depth);

  let decalFace = null;
  let bestFacing = -Infinity;
  for (const f of visibleFaces) {
    const spts = drawProjectedPoly(
      ctx,
      basis,
      f.verts,
      f.color,
      pal.ink,
      pal.lineWidth,
      alpha
    );
    if (
      spts &&
      (f.name === 'front' || f.name === 'back' || f.name === 'left' || f.name === 'right') &&
      f.facingDot > bestFacing
    ) {
      bestFacing = f.facingDot;
      decalFace = { name: f.name, pts: spts };
    }
  }

  if (decalFace && (box.stamp || box.label)) {
    const inkColor = box.stampColor || (style === 'danger' ? '#FFFDF8' : '#F04438');
    drawStampDecalOnQuad(ctx, decalFace.pts, box.stamp || box.label, inkColor);
  }
}

/**
 * Project a crisp dark ink contact oval onto the floor plane (Y = floorY)
 * so 3D lane depth of Guddu and falling hazards stays unmistakable.
 */
export function drawShadow3D(ctx, camOrBasis, x, floorY, z, radius = 16, alpha = 0.28) {
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const segs = 14;
  const rx = Math.max(6, radius);
  const rz = Math.max(6, radius * 0.72);
  const camPts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    camPts.push(
      toCameraSpace(basis, x + Math.cos(a) * rx, floorY - 0.5, z + Math.sin(a) * rz)
    );
  }
  const clipped = clipPolyToNearPlane(camPts, basis.nearPlane);
  if (clipped.length < 3) return;
  const spts = clipped.map((cp) => projectCamPoint(basis, cp));

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 0.85);
  ctx.fillStyle = COLORS.INK;
  ctx.beginPath();
  ctx.moveTo(spts[0].sx, spts[0].sy);
  for (let i = 1; i < spts.length; i++) {
    ctx.lineTo(spts[i].sx, spts[i].sy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draw crisp flat floor quad or target lane zone in 3D space (painter-safe for floor pass).
 */
export function drawFloorQuad3D(ctx, camOrBasis, {
  x,
  y,
  z,
  w,
  d,
  fill = '#EFECE4',
  stroke = '#111111',
  lineWidth = 2,
  alpha = 1,
  hatchDanger = false,
  label = null,
} = {}) {
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const verts = [
    { x, y, z },
    { x: x + w, y, z },
    { x: x + w, y, z: z + d },
    { x, y, z: z + d },
  ];
  const pts = drawProjectedPoly(ctx, basis, verts, fill, stroke, lineWidth, alpha);
  if (!pts) return;

  if (hatchDanger && pts.length >= 4) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha * 0.72, 0.15, 0.9);
    ctx.strokeStyle = '#F04438';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    ctx.lineTo(pts[2].sx, pts[2].sy);
    ctx.moveTo(pts[1].sx, pts[1].sy);
    ctx.lineTo(pts[3].sx, pts[3].sy);
    ctx.stroke();
    ctx.restore();
  }

  if (label && pts.length >= 3) {
    let cx = 0;
    let cy = 0;
    for (const p of pts) {
      cx += p.sx;
      cy += p.sy;
    }
    cx /= pts.length;
    cy /= pts.length;
    ctx.save();
    ctx.fillStyle = stroke;
    ctx.font = '800 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy);
    ctx.restore();
  }
}

function shadeHex(hex, factor = 0.85) {
  if (typeof hex !== 'string' || !hex.startsWith('#') || hex.length !== 7) return hex;
  const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
  return `rgb(${clamp(r, 0, 255)}, ${clamp(g, 0, 255)}, ${clamp(b, 0, 255)})`;
}

/**
 * Render Guddu as an extruded 3D Paper-Ink cube with squash-stretch and camera-facing
 * expressive tracking eyes (`O_O`, `>_<`, upward roast glance).
 */
export function drawGuddu3D(ctx, camOrBasis, playerState = {}) {
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const {
    x = 0,
    y = 0,
    z = 0,
    w = 28,
    h = 34,
    d = 24,
    facing = 1,
    vx = 0,
    vy = 0,
    scaleX = 1,
    scaleY = 1,
    bodyColor = COLORS.PLAYER_CALM,
    panicFactor = 0,
    squintLand = false,
    glanceUp = false,
    isDead = false,
    hideBackEyes = false,
  } = playerState;

  const ew = w * scaleX;
  const eh = h * scaleY;
  const ed = d * (0.9 + 0.1 * scaleX);
  const cx = x + w * 0.5;
  const bottomY = y + h;

  const heroBox = {
    x: cx - ew * 0.5,
    y: bottomY - eh,
    z: z - ed * 0.5,
    w: ew,
    h: eh,
    d: ed,
  };

  const heroStyle = {
    top: '#93E2FE',
    front: bodyColor,
    back: shadeHex(bodyColor, 0.78),
    left: shadeHex(bodyColor, 0.9),
    right: shadeHex(bodyColor, 0.74),
    bottom: shadeHex(bodyColor, 0.62),
    ink: '#111111',
    lineWidth: 2.4,
  };

  drawBox3D(ctx, basis, heroBox, heroStyle);

  // Pick which face holds Guddu's eyes (front by default, or back/side toward camera)
  const centerWorld = { x: cx, y: bottomY - eh * 0.5, z };
  const dirToEye = normalize3({
    x: basis.eye.x - centerWorld.x,
    y: basis.eye.y - centerWorld.y,
    z: basis.eye.z - centerWorld.z,
  });

  // Evaluate candidate eye plane aligned with facing direction / front-facing face
  let faceNormal;
  let faceOrigin;
  let uAxis;
  const vAxis = { x: 0, y: 1, z: 0 };
  if (Math.abs(dirToEye.z) >= Math.abs(dirToEye.x)) {
    if (dirToEye.z <= 0) {
      faceNormal = { x: 0, y: 0, z: -1 };
      faceOrigin = { x: cx, y: heroBox.y, z: z - ed * 0.5 - 0.8 };
      uAxis = { x: 1, y: 0, z: 0 };
    } else {
      faceNormal = { x: 0, y: 0, z: 1 };
      faceOrigin = { x: cx, y: heroBox.y, z: z + ed * 0.5 + 0.8 };
      uAxis = { x: -1, y: 0, z: 0 };
    }
  } else if (dirToEye.x < 0) {
    faceNormal = { x: -1, y: 0, z: 0 };
    faceOrigin = { x: heroBox.x - 0.8, y: heroBox.y, z };
    uAxis = { x: 0, y: 0, z: -1 };
  } else {
    faceNormal = { x: 1, y: 0, z: 0 };
    faceOrigin = { x: heroBox.x + ew + 0.8, y: heroBox.y, z };
    uAxis = { x: 0, y: 0, z: 1 };
  }

  // Behind-the-back chase camera: draw cute side/headband + peeking side eyes so personality reads!
  const pEyeCenter = projectPoint(
    basis,
    faceOrigin.x,
    faceOrigin.y + eh * 0.4,
    faceOrigin.z
  );
  if (pEyeCenter.behind || pEyeCenter.scale < 0.25) return;

  const sc = pEyeCenter.scale;
  const lookX = glanceUp
    ? 0
    : facing * 1.9 + clamp(vx / 220, -1.5, 1.5);
  const lookY = glanceUp
    ? -2.0
    : clamp(vy / 380, -1.2, 1.5);

  const eyeOffU = 5.4;
  const pLeft = projectPoint(
    basis,
    faceOrigin.x + uAxis.x * (-eyeOffU + lookX * 0.4),
    faceOrigin.y + eh * 0.36 * vAxis.y,
    faceOrigin.z + uAxis.z * (-eyeOffU + lookX * 0.4)
  );
  const pRight = projectPoint(
    basis,
    faceOrigin.x + uAxis.x * (eyeOffU + lookX * 0.4),
    faceOrigin.y + eh * 0.36 * vAxis.y,
    faceOrigin.z + uAxis.z * (eyeOffU + lookX * 0.4)
  );
  const pMouth = projectPoint(
    basis,
    faceOrigin.x + uAxis.x * (lookX * 0.35),
    faceOrigin.y + eh * 0.69,
    faceOrigin.z + uAxis.z * (lookX * 0.35)
  );

  // If behind-back mode explicitly wants side/glancing eyes instead of back face full eyes:
  if (hideBackEyes && faceNormal.z < 0 && dirToEye.z < -0.5) {
    // Behind-the-back 3rd-person view (camera is at -Z looking +Z): draw headband & side-glance eyes on top/side!
    ctx.save();
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = Math.max(1.5, 2.2 * sc);
    ctx.beginPath();
    ctx.moveTo(pLeft.sx - 6 * sc, pLeft.sy - 2 * sc);
    ctx.lineTo(pRight.sx + 6 * sc, pRight.sy - 2 * sc);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const eyeR = clamp((panicFactor > 0.35 && !isDead ? 4.4 : 3.4) * sc, 2, 10);
  ctx.save();
  if (isDead || squintLand) {
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = clamp(2.3 * sc, 1.5, 4);
    ctx.lineCap = 'round';
    for (const [pt, dir] of [[pLeft, 1], [pRight, -1]]) {
      ctx.beginPath();
      ctx.moveTo(pt.sx - 3 * sc * dir, pt.sy - 2.6 * sc);
      ctx.lineTo(pt.sx + 2.2 * sc * dir, pt.sy);
      ctx.lineTo(pt.sx - 3 * sc * dir, pt.sy + 2.6 * sc);
      ctx.stroke();
    }
  } else {
    for (const pt of [pLeft, pRight]) {
      ctx.fillStyle = COLORS.CARD_WHITE;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = clamp(1.7 * sc, 1.2, 3);
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = COLORS.INK;
      ctx.beginPath();
      ctx.arc(
        pt.sx + lookX * 0.45 * sc,
        pt.sy + lookY * 0.85 * sc,
        clamp((panicFactor > 0.35 ? 1.3 : 1.75) * sc, 1, 5),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Mouth
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = clamp(1.9 * sc, 1.2, 3.2);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isDead) {
    ctx.moveTo(pMouth.sx - 4 * sc, pMouth.sy + 1 * sc);
    ctx.lineTo(pMouth.sx + 4 * sc, pMouth.sy - 1 * sc);
  } else {
    ctx.moveTo(pMouth.sx - 4 * sc, pMouth.sy);
    ctx.quadraticCurveTo(pMouth.sx, pMouth.sy + 2.8 * sc, pMouth.sx + 4 * sc, pMouth.sy);
  }
  ctx.stroke();
  ctx.restore();
}

function rotatePointXYZ(v, rx, ry, rz) {
  let { x, y, z } = v;
  if (rx) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const y1 = y * c - z * s;
    const z1 = y * s + z * c;
    y = y1;
    z = z1;
  }
  if (ry) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const x1 = x * c + z * s;
    const z1 = -x * s + z * c;
    x = x1;
    z = z1;
  }
  if (rz) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const x1 = x * c - y * s;
    const y1 = x * s + y * c;
    x = x1;
    y = y1;
  }
  return { x, y, z };
}

/**
 * Draw OVERMIND's floating 3D Paper-Ink Octahedron Eye-Prism Boss (`LVL 45`).
 */
export function drawOctahedron3D(ctx, camOrBasis, octa = {}) {
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const {
    cx = 480,
    cy = 240,
    cz = 0,
    rx = 52,
    ry = 60,
    rz = 52,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
    faceColor = '#FFFDF8',
    accentColor = '#F04438',
    coreColor = '#10B981',
    eyeLookX = 0,
    eyeLookY = 0,
    angry = false,
    weakSpotBack = false,
    shieldFront = false,
  } = octa;

  const rawVerts = [
    { x: 0, y: -ry, z: 0 }, // 0 top
    { x: rx, y: 0, z: 0 },  // 1 +x
    { x: 0, y: 0, z: rz },  // 2 +z
    { x: -rx, y: 0, z: 0 }, // 3 -x
    { x: 0, y: 0, z: -rz }, // 4 -z
    { x: 0, y: ry, z: 0 },  // 5 bottom
  ];

  const worldVerts = rawVerts.map((v) => {
    const r = rotatePointXYZ(v, rotX, rotY, rotZ);
    return { x: cx + r.x, y: cy + r.y, z: cz + r.z };
  });

  const triDefs = [
    [0, 4, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 4],
    [5, 1, 4],
    [5, 2, 1],
    [5, 3, 2],
    [5, 4, 3],
  ];

  const tris = [];
  for (let i = 0; i < triDefs.length; i++) {
    const [ia, ib, ic] = triDefs[i];
    const va = worldVerts[ia];
    const vb = worldVerts[ib];
    const vc = worldVerts[ic];
    const triCenter = {
      x: (va.x + vb.x + vc.x) / 3,
      y: (va.y + vb.y + vc.y) / 3,
      z: (va.z + vb.z + vc.z) / 3,
    };
    const camC = toCameraSpace(basis, triCenter.x, triCenter.y, triCenter.z);
    const shade = i < 4 ? (i % 2 === 0 ? faceColor : '#EBE4D4') : (i % 2 === 0 ? '#DDD4C2' : '#CFC5B1');
    tris.push({
      verts: [va, vb, vc],
      depth: camC.cz,
      color: angry && i % 2 === 1 ? '#FFE4E0' : shade,
    });
  }

  tris.sort((a, b) => b.depth - a.depth);
  for (const t of tris) {
    drawProjectedPoly(ctx, basis, t.verts, t.color, '#111111', 2.4, 0.96);
  }

  // Orbiting wireframe ring
  const ringSegs = 12;
  const ringPts = [];
  for (let i = 0; i < ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2 + rotY * 0.7;
    const p = projectPoint(basis, cx + Math.cos(a) * (rx + 18), cy + Math.sin(a * 2) * 8, cz + Math.sin(a) * (rz + 18));
    if (!p.behind) ringPts.push(p);
  }
  if (ringPts.length >= 3) {
    ctx.save();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ringPts[0].sx, ringPts[0].sy);
    for (let i = 1; i < ringPts.length; i++) ctx.lineTo(ringPts[i].sx, ringPts[i].sy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Expressive Eye Core / Weak Spot Sticky Note
  const centerProj = projectPoint(basis, cx, cy, cz);
  if (centerProj.behind) return;
  const s = clamp(centerProj.scale, 0.35, 2.2);

  if (weakSpotBack) {
    ctx.save();
    const w = 68 * s;
    const h = 42 * s;
    ctx.translate(centerProj.sx, centerProj.sy);
    ctx.rotate(-0.08);
    ctx.fillStyle = '#111111';
    ctx.fillRect(-w * 0.5 + 3, -h * 0.5 + 3, w, h);
    ctx.fillStyle = '#FFD60A';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.4;
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    ctx.fillStyle = '#111111';
    ctx.font = `800 ${Math.max(8, Math.round(9 * s))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WEAK SPOT', 0, -5 * s);
    ctx.fillStyle = '#F04438';
    ctx.fillText('(DO NOT HIT)', 0, 7 * s);
    ctx.restore();
    return;
  }

  ctx.save();
  const eyeW = 24 * s;
  const eyeH = 15 * s;
  ctx.fillStyle = '#FFFDF8';
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(centerProj.sx, centerProj.sy, eyeW, eyeH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const px = clamp(eyeLookX, -1, 1) * eyeW * 0.4;
  const py = clamp(eyeLookY, -1, 1) * eyeH * 0.35;
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(centerProj.sx + px, centerProj.sy + py, 7.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.arc(centerProj.sx + px, centerProj.sy + py, 3.2 * s, 0, Math.PI * 2);
  ctx.fill();

  if (shieldFront) {
    ctx.fillStyle = 'rgba(240, 68, 56, 0.88)';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.6;
    const sw = 88 * s;
    const sh = 66 * s;
    ctx.fillRect(centerProj.sx - sw * 0.5, centerProj.sy - sh * 0.5, sw, sh);
    ctx.strokeRect(centerProj.sx - sw * 0.5, centerProj.sy - sh * 0.5, sw, sh);
    ctx.fillStyle = '#FFFDF8';
    ctx.font = `800 ${Math.max(8, Math.round(10 * s))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHIELD 100%', centerProj.sx, centerProj.sy);
  }
  ctx.restore();
}

/**
 * Draw deterministic tumbling 3D Paper-Ink victory confetti shards (`LVL 45` shatter beat).
 */
export function drawPaperConfetti3D(ctx, camOrBasis, shards = []) {
  if (!shards || shards.length === 0) return;
  const basis = camOrBasis.right ? camOrBasis : computeCameraBasis(camOrBasis);
  const projected = [];
  for (const s of shards) {
    const camC = toCameraSpace(basis, s.x, s.y, s.z);
    if (camC.cz <= basis.nearPlane) continue;
    projected.push({ shard: s, depth: camC.cz });
  }
  projected.sort((a, b) => b.depth - a.depth);

  for (const { shard } of projected) {
    const hw = (shard.w || 14) * 0.5;
    const hh = (shard.h || 10) * 0.5;
    const local = shard.tri
      ? [
          { x: 0, y: -hh, z: 0 },
          { x: hw, y: hh, z: 0 },
          { x: -hw, y: hh, z: 0 },
        ]
      : [
          { x: -hw, y: -hh, z: 0 },
          { x: hw, y: -hh, z: 0 },
          { x: hw, y: hh, z: 0 },
          { x: -hw, y: hh, z: 0 },
        ];
    const world = local.map((v) => {
      const r = rotatePointXYZ(v, shard.rx || 0, shard.ry || 0, shard.rz || 0);
      return { x: shard.x + r.x, y: shard.y + r.y, z: shard.z + r.z };
    });
    drawProjectedPoly(ctx, basis, world, shard.color || '#FFD60A', '#111111', 1.8, shard.alpha ?? 1);
  }
}

/**
 * Sort and execute a list of 3D render items back-to-front via Painter's Algorithm.
 * Each item: `{ cx, cy, cz, depthBias = 0, draw(basis) }`.
 */
export function renderScene3D(ctx, cam, items = []) {
  const basis = computeCameraBasis(cam);
  const sorted = items.map((item) => {
    const camPt = toCameraSpace(basis, item.cx ?? 0, item.cy ?? 0, item.cz ?? 0);
    return {
      item,
      depth: camPt.cz + (item.depthBias || 0),
    };
  });
  sorted.sort((a, b) => b.depth - a.depth);
  for (const entry of sorted) {
    entry.item.draw(basis, ctx);
  }
  return basis;
}
