import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { TILE } = tiles;

// Playable 16x16 square arena centered inside 960x540 stage
export const ARENA_TILES = 16;
export const ARENA_PX = ARENA_TILES * TILE; // 512px
export const ARENA_X = 7 * TILE; // 224px (7 tiles)
export const ARENA_Y = 14; // 0.4375 tiles -> leaves 14px bottom bezel inside 540px
export const ARENA_FLOOR_Y = ARENA_Y + ARENA_PX; // 526px
export const ARENA_CX = ARENA_X + ARENA_PX * 0.5; // 480px
export const ARENA_CY = ARENA_Y + ARENA_PX * 0.5; // 270px

const SPIN_FRAMES = Math.round(0.6 * 60); // 36 frames (0.6s)
const PATCH_BANNER_FRAMES = Math.round(2.5 * 60); // 150 frames (2.5s)
const ANTI_SNAG_TILES = 0.02;

const HERO_W_TILES = PHYSICS.PLAYER_WIDTH / TILE; // 0.875t
const HERO_H_TILES = PHYSICS.PLAYER_HEIGHT / TILE; // 1.0625t

export function arenaRectToCanvas({ ax, ay, aw, ah }) {
  return {
    x: ARENA_X + ax * TILE,
    y: ARENA_FLOOR_Y - (ay + ah) * TILE,
    w: aw * TILE,
    h: ah * TILE,
  };
}

export function canvasRectToArena({ x, y, w, h }) {
  return {
    ax: (x - ARENA_X) / TILE,
    ay: (ARENA_FLOOR_Y - (y + h)) / TILE,
    aw: w / TILE,
    ah: h / TILE,
  };
}

export function rotateArenaPoint90CW(ax, ay) {
  return { ax: ay, ay: ARENA_TILES - ax };
}

export function rotateArenaRect90CW({ ax, ay, aw, ah }) {
  return {
    ax: ay,
    ay: ARENA_TILES - ax - aw,
    aw: ah,
    ah: aw,
  };
}

function nextDirectionCW(dir) {
  if (dir === 'down') return 'left';
  if (dir === 'left') return 'up';
  if (dir === 'up') return 'right';
  if (dir === 'right') return 'down';
  return dir;
}

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function buildInitialPlatforms() {
  const defs = [
    { ax: 0, ay: -2, aw: 16, ah: 2, kind: 'wall', isGrassWall: false, label: 'floor' },
    { ax: 0, ay: 16, aw: 16, ah: 2, kind: 'wall', isGrassWall: false, label: 'ceiling' },
    { ax: -2, ay: 0, aw: 2, ah: 16, kind: 'wall', isGrassWall: false, label: 'leftWall' },
    { ax: 16, ay: 0, aw: 2, ah: 16, kind: 'wall', isGrassWall: true, label: 'grassWall' },
    { ax: 3, ay: 1.2, aw: 2, ah: 0.8, kind: 'step', label: 'step' },
    { ax: 6, ay: 1.2, aw: 4, ah: 3.3, kind: 'ledge', label: 'ledge' },
  ];
  return defs.map((d) => ({
    ...arenaRectToCanvas(d),
    arena: { ax: d.ax, ay: d.ay, aw: d.aw, ah: d.ah },
    type: 'solid',
    customRender: true,
    kind: d.kind,
    isGrassWall: Boolean(d.isGrassWall),
    label: d.label,
  }));
}

function buildInitialHazards(attempt) {
  const list = [
    {
      ...arenaRectToCanvas({ ax: 0, ay: 15.4, aw: 16, ah: 0.6 }),
      arena: { ax: 0, ay: 15.4, aw: 16, ah: 0.6 },
      type: 'spikes',
      direction: 'down',
      kind: 'ceiling',
      customRender: true,
      sound: 'ghop_ghop',
      reason: 'ceiling',
      roast: 'Chhat pe daant lag gaye.',
    },
  ];

  if (attempt >= 2) {
    list.push({
      ...arenaRectToCanvas({ ax: 15.4, ay: 0, aw: 0.6, ah: 3 }),
      arena: { ax: 15.4, ay: 0, aw: 0.6, ah: 3 },
      type: 'spikes',
      direction: 'left',
      kind: 'patch_spikes',
      customRender: true,
      sound: 'bonk',
      reason: 'spikes',
      roast: 'Exploit patch ho gaya, bhai.',
    });
  }

  return list;
}

const INITIAL_SPAWN = Object.freeze(
  arenaRectToCanvas({ ax: 1.5, ay: 0, aw: HERO_W_TILES, ah: HERO_H_TILES })
);

const INITIAL_EXIT = Object.freeze({
  ...arenaRectToCanvas({ ax: 15.0, ay: 9.0, aw: 1.0, ah: 1.9 }),
  fake: false,
  hidden: false,
  disabled: false,
  customRender: true,
});

function makeState(attempt = 1) {
  return {
    rotated: false,
    spinFrames: 0,
    camAngle: 0,
    exitArena: { ax: 15.0, ay: 9.0, aw: 1.0, ah: 1.9 },
    exitDir: 'left',
    patchBannerFrames: attempt >= 2 ? PATCH_BANNER_FRAMES : 0,
    patchBannerTotal: PATCH_BANNER_FRAMES,
    rotateBtn: null,
    disposed: false,
    habitU: 0.5,
    lastHeroArena: { ax: 1.5, ay: 0 },
  };
}

let state = makeState(1);

function restoreHeroSize(hero) {
  if (!hero) return;
  hero.w = PHYSICS.PLAYER_WIDTH;
  hero.h = PHYSICS.PLAYER_HEIGHT;
}

function resetWorldGeometry(ctx, attempt) {
  const lvl = ctx.world?.level;
  if (!lvl) return;

  lvl.platforms = buildInitialPlatforms();
  lvl.hazards = buildInitialHazards(attempt);
  lvl.exit = {
    ...INITIAL_EXIT,
  };
  restoreHeroSize(ctx.hero);
  ctx.hero.x = INITIAL_SPAWN.x;
  ctx.hero.y = INITIAL_SPAWN.y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = false;
  ctx.hero.standingPlatform = null;
}

function syncRotateButton() {
  const btn = state.rotateBtn;
  if (!btn) return;
  if (state.rotated) {
    btn.setLabel('🔒 LOCKED');
    btn.setDisabled(true);
  } else {
    btn.setLabel('🔄 AUTO-ROTATE (R)');
    btn.setDisabled(false);
  }
}

function mountRotateWidget(ctx) {
  ctx.hud.removeWidget('rotate-toggle-btn');
  state.rotateBtn = ctx.hud.button({
    id: 'rotate-toggle-btn',
    label: '🔄 AUTO-ROTATE',
    keyHint: 'R',
    title: 'Rotate room 90° clockwise once per attempt (R)',
    variant: 'yellow',
    stack: 'top-right',
    scope: 'attempt',
    silent: true,
    onTrigger: () => {
      if (state.disposed) return;
      triggerArenaRotate(ctx);
    },
  });
  syncRotateButton();
}

function applyAntiSnagClearance(hero, platforms) {
  // Clamp slightly inside horizontal arena bounds first
  const minCanvasX = ARENA_X + ANTI_SNAG_TILES * TILE;
  const maxCanvasX = ARENA_X + ARENA_PX - hero.w - ANTI_SNAG_TILES * TILE;
  if (hero.x < minCanvasX) {
    hero.x = minCanvasX;
  } else if (hero.x > maxCanvasX) {
    hero.x = maxCanvasX;
  }

  // Nudge out of any flush/slightly overlapping solid edge along X so drop is crisp
  for (let pass = 0; pass < 4; pass++) {
    let pushed = false;
    for (const p of platforms) {
      if (p.broken || p.passThrough) continue;
      const touchX = hero.x <= p.x + p.w + 0.01 && hero.x + hero.w >= p.x - 0.01;
      const touchY = hero.y < p.y + p.h - 0.5 && hero.y + hero.h > p.y + 0.5;
      if (!touchX || !touchY) continue;

      if (rectsOverlap(hero, p) || Math.abs(hero.x - (p.x + p.w)) < ANTI_SNAG_TILES * TILE) {
        const heroCenter = hero.x + hero.w * 0.5;
        const platCenter = p.x + p.w * 0.5;
        if (heroCenter >= platCenter) {
          hero.x = p.x + p.w + ANTI_SNAG_TILES * TILE;
        } else {
          hero.x = p.x - hero.w - ANTI_SNAG_TILES * TILE;
        }
        pushed = true;
      }
    }
    if (!pushed) break;
  }
}

export function triggerArenaRotate(ctx) {
  if (state.rotated || state.disposed) return false;
  state.rotated = true;
  state.spinFrames = SPIN_FRAMES;
  state.camAngle = -Math.PI * 0.5;
  syncRotateButton();

  const lvl = ctx.world?.level;
  if (!lvl) return false;

  // 1. Re-base all solid platforms immediately
  for (const p of lvl.platforms) {
    const src = p.arena || canvasRectToArena(p);
    const rot = rotateArenaRect90CW(src);
    p.arena = rot;
    const c = arenaRectToCanvas(rot);
    p.x = c.x;
    p.y = c.y;
    p.w = c.w;
    p.h = c.h;
    p.dx = 0;
    p.dy = 0;
  }

  // 2. Re-base all hazards & pointing direction
  for (const h of lvl.hazards) {
    const src = h.arena || canvasRectToArena(h);
    const rot = rotateArenaRect90CW(src);
    h.arena = rot;
    const c = arenaRectToCanvas(rot);
    h.x = c.x;
    h.y = c.y;
    h.w = c.w;
    h.h = c.h;
    h.direction = nextDirectionCW(h.direction);
  }

  // 3. Re-base Exit Door onto new floor (y=9..10.9 -> x_new=9..10.9, y_new=0)
  const rotExit = rotateArenaRect90CW(state.exitArena);
  state.exitArena = rotExit;
  state.exitDir = nextDirectionCW(state.exitDir);
  if (lvl.exit) {
    const ec = arenaRectToCanvas(rotExit);
    lvl.exit.x = ec.x;
    lvl.exit.y = ec.y;
    lvl.exit.w = ec.w;
    lvl.exit.h = ec.h;
  }

  // 4. Re-base Hero bbox, swap (w, h), and convert (vx, vy_up) -> (vy_up, -vx) in canvas Y-down
  const hero = ctx.hero;
  const oldArena = canvasRectToArena(hero);
  const rotHero = rotateArenaRect90CW(oldArena);
  const newCanvasHero = arenaRectToCanvas(rotHero);

  const oldVx = hero.vx;
  const oldVy = hero.vy; // canvas y-down -> vy_up = -oldVy
  hero.x = newCanvasHero.x;
  hero.y = newCanvasHero.y;
  hero.w = newCanvasHero.w;
  hero.h = newCanvasHero.h;
  hero.vx = -oldVy;
  hero.vy = oldVx;
  hero.grounded = false;
  hero.standingPlatform = null;
  hero.coyoteTimer = 0;
  hero.jumpBufferTimer = 0;

  applyAntiSnagClearance(hero, lvl.platforms);

  state.lastHeroArena = {
    ax: canvasRectToArena(hero).ax,
    ay: canvasRectToArena(hero).ay,
  };

  // 5. Audio + Comic Roast + Subtle Shake
  ctx.audio.sfx('click', { volume: 0.7 });
  ctx.audio.playOptionalOrFallback('record_scratch', 'aayein', {
    channel: AUDIO_CHANNELS.MEME,
  });
  ctx.narrator.roast('Phone ghuma ke dekho.', { duration: 2.0 });
  ctx.renderer.triggerShake(5, 0.14);
  return true;
}

// ─── Pure Canvas Paper-Ink Art Helpers ───────────────────────────────────────

function drawRoundedRect(g, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function drawPhoneBezelsAndMargins(g, attempt) {
  g.save();

  // Outer sleek dark smartphone chassis framing the central 512x512 square viewport
  g.fillStyle = '#EAE6DB';
  g.fillRect(0, 0, ARENA_X, 540);
  g.fillRect(ARENA_X + ARENA_PX, 0, 960 - (ARENA_X + ARENA_PX), 540);
  g.fillRect(ARENA_X, 0, ARENA_PX, ARENA_Y);
  g.fillRect(ARENA_X, ARENA_FLOOR_Y, ARENA_PX, 540 - ARENA_FLOOR_Y);

  // Drafting dots / lines subtly inside side margins
  g.strokeStyle = 'rgba(20, 20, 20, 0.08)';
  g.lineWidth = 1;
  for (let gx = 32; gx < 960; gx += 32) {
    if (gx > ARENA_X && gx < ARENA_X + ARENA_PX) continue;
    g.beginPath();
    g.moveTo(gx, 0);
    g.lineTo(gx, 540);
    g.stroke();
  }

  // Chunky Neobrutalist Smartphone Frame around the 16x16 Arena
  g.fillStyle = COLORS.INK;
  g.fillRect(ARENA_X - 8, ARENA_Y - 4, ARENA_PX + 20, ARENA_PX + 12);

  g.fillStyle = '#1E293B';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, ARENA_X - 12, ARENA_Y - 10, ARENA_PX + 24, ARENA_PX + 20, 14);
  g.fill();
  g.stroke();

  // Top & bottom thin speaker grille notch lines on bezel
  g.fillStyle = '#475569';
  drawRoundedRect(g, ARENA_CX - 34, ARENA_Y - 6, 68, 4, 2);
  g.fill();
  drawRoundedRect(g, ARENA_CX - 28, ARENA_FLOOR_Y + 3, 56, 4, 2);
  g.fill();

  // LEFT PHONE STATUS PANEL (5G Signal, Clock, Speaker Notch, Orientation Pill)
  const cardX = 16;
  const cardW = ARENA_X - 38;
  g.fillStyle = COLORS.INK;
  drawRoundedRect(g, cardX + 4, 22, cardW, 132, 10);
  g.fill();

  g.fillStyle = '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, cardX, 18, cardW, 132, 10);
  g.fill();
  g.stroke();

  // Status bar strip (9:41 + 5G + bars)
  g.fillStyle = COLORS.INK;
  g.fillRect(cardX, 18, cardW, 26);

  g.fillStyle = '#FFFFFF';
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('09:41', cardX + 10, 31);

  // 5G + ascending signal bars
  g.fillStyle = '#10B981';
  g.font = '800 11px "JetBrains Mono", monospace';
  g.textAlign = 'right';
  g.fillText('5G', cardX + cardW - 32, 31);
  for (let b = 0; b < 4; b++) {
    const bh = 4 + b * 3;
    g.fillStyle = '#FFFFFF';
    g.fillRect(cardX + cardW - 26 + b * 4.5, 37 - bh, 3, bh);
  }

  // Rotation Lock badge inside left panel
  g.textAlign = 'left';
  g.fillStyle = COLORS.INK;
  g.font = '800 11px "JetBrains Mono", monospace';
  g.fillText('SCREEN ORIENTATION', cardX + 12, 62);

  g.fillStyle = state.rotated ? '#FEE2E2' : '#DCFCE7';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  drawRoundedRect(g, cardX + 12, 74, cardW - 24, 30, 6);
  g.fill();
  g.stroke();

  g.fillStyle = state.rotated ? '#991B1B' : '#065F46';
  g.font = '800 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText(
    state.rotated ? '🔒 LOCKED (ROTATED)' : '📱 PORTRAIT MODE',
    cardX + cardW * 0.5,
    89
  );

  // Battery & Attempt pill
  g.fillStyle = '#FEF08A';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  drawRoundedRect(g, cardX + 12, 114, 72, 24, 5);
  g.fill();
  g.stroke();
  g.fillStyle = COLORS.INK;
  g.font = '800 11px "JetBrains Mono", monospace';
  g.fillText(`ATT #${attempt}`, cardX + 48, 126);

  // Battery graphic
  const bx = cardX + cardW - 62;
  g.fillStyle = '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.fillRect(bx, 117, 42, 18);
  g.strokeRect(bx, 117, 42, 18);
  g.fillStyle = COLORS.INK;
  g.fillRect(bx + 42, 122, 4, 8);
  g.fillStyle = state.rotated ? '#EF4444' : '#10B981';
  g.fillRect(bx + 3, 120, state.rotated ? 14 : 34, 12);

  // Controls reminder card below left status card
  g.fillStyle = COLORS.INK;
  drawRoundedRect(g, cardX + 4, 174, cardW, 74, 8);
  g.fill();
  g.fillStyle = '#F7F5EE';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  drawRoundedRect(g, cardX, 170, cardW, 74, 8);
  g.fill();
  g.stroke();

  g.fillStyle = COLORS.INK;
  g.font = '700 11px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.fillText('[R] or Tap Button:', cardX + 12, 190);
  g.font = '800 12px "Space Grotesk", sans-serif';
  g.fillText('Rotate 90° Clockwise', cardX + 12, 210);
  g.font = '700 10px "JetBrains Mono", monospace';
  g.fillStyle = '#475569';
  g.fillText('Gravity stays downward.', cardX + 12, 229);

  // Right smartphone side bezel status strip (below Auto-Rotate widget stack)
  const rCardX = ARENA_X + ARENA_PX + 22;
  const rCardW = 960 - rCardX - 16;
  g.fillStyle = COLORS.INK;
  drawRoundedRect(g, rCardX + 4, 102, rCardW, 88, 10);
  g.fill();
  g.fillStyle = '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, rCardX, 98, rCardW, 88, 10);
  g.fill();
  g.stroke();

  g.fillStyle = COLORS.INK;
  g.font = '800 11px "JetBrains Mono", monospace';
  g.textAlign = 'left';
  g.fillText(attempt >= 2 ? 'BUILD: v1.0.1' : 'BUILD: v1.0.0', rCardX + 12, 118);
  g.fillStyle = attempt >= 2 ? '#059669' : '#B91C1C';
  g.font = '700 11px "JetBrains Mono", monospace';
  g.fillText(
    attempt >= 2 ? 'PATCH: EXPLOIT FIXED' : 'KNOWN BUG: SPAWN CHEESE',
    rCardX + 12,
    138
  );

  // Tiny arrow clue hinting Grass Wall -> Floor
  g.fillStyle = '#141414';
  g.font = '700 10px "JetBrains Mono", monospace';
  g.fillText('↻ Right Grass Wall →', rCardX + 12, 160);
  g.fillText('   becomes new Floor!', rCardX + 12, 174);

  g.restore();
}

function drawArenaBackgroundSurface(g) {
  g.save();
  g.fillStyle = COLORS.BG_PAPER;
  g.fillRect(ARENA_X, ARENA_Y, ARENA_PX, ARENA_PX);

  // Subtle tile grid inside the arena (will spin alongside world!)
  g.strokeStyle = 'rgba(20, 20, 20, 0.08)';
  g.lineWidth = 1;
  g.beginPath();
  for (let t = 1; t < ARENA_TILES; t++) {
    const px = ARENA_X + t * TILE;
    const py = ARENA_Y + t * TILE;
    g.moveTo(px + 0.5, ARENA_Y);
    g.lineTo(px + 0.5, ARENA_FLOOR_Y);
    g.moveTo(ARENA_X, py + 0.5);
    g.lineTo(ARENA_X + ARENA_PX, py + 0.5);
  }
  g.stroke();

  g.restore();
}

function drawDirtAndGrassSurface(g, p) {
  // Determine whether grass edge faces left (pre-rotate right wall) or up (post-rotate floor)
  const grassFacesUp = state.rotated;
  g.save();

  // Earthy brown dirt fill inside arena border strip
  g.fillStyle = '#A16207';
  g.fillRect(p.x, p.y, p.w, p.h);

  // Pebble / soil grain dots (deterministic positions)
  g.fillStyle = '#713F12';
  for (let i = 0; i < 12; i++) {
    const px = p.x + ((i * 47 + 15) % Math.max(12, p.w - 10));
    const py = p.y + ((i * 61 + 19) % Math.max(12, p.h - 10));
    g.fillRect(px, py, 5, 4);
  }

  // Lush emerald grass strip & individual blades pointing inward toward the arena!
  g.fillStyle = '#10B981';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;

  if (!grassFacesUp) {
    // Inner face of Right Wall (points LEFT into arena across p.x)
    g.fillRect(p.x, p.y, 12, p.h);
    g.beginPath();
    for (let y = p.y + 8; y < p.y + p.h - 4; y += 16) {
      g.moveTo(p.x, y - 5);
      g.lineTo(p.x - 10, y);
      g.lineTo(p.x, y + 5);
    }
    g.closePath();
    g.fillStyle = '#10B981';
    g.fill();
    g.stroke();
    g.strokeRect(p.x, p.y, p.w, p.h);
  } else {
    // Now rotated onto Bottom Floor (points UP into arena across p.y!)
    g.fillRect(p.x, p.y, p.w, 12);
    g.beginPath();
    for (let x = p.x + 8; x < p.x + p.w - 4; x += 16) {
      g.moveTo(x - 5, p.y);
      g.lineTo(x, p.y - 10);
      g.lineTo(x + 5, p.y);
    }
    g.closePath();
    g.fillStyle = '#10B981';
    g.fill();
    g.stroke();
    g.strokeRect(p.x, p.y, p.w, p.h);
  }

  g.restore();
}

function drawArenaPlatforms(g, platforms) {
  g.save();
  for (const p of platforms) {
    if (p.broken) continue;

    if (p.isGrassWall) {
      drawDirtAndGrassSurface(g, p);
      continue;
    }

    if (p.kind === 'wall') {
      g.fillStyle = '#D6D3CB';
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 3;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeRect(p.x, p.y, p.w, p.h);
      continue;
    }

    // Subtle non-solid dashed drafting struts connecting floating step/ledge to their original floor datum
    if ((p.kind === 'step' || p.kind === 'ledge') && !state.rotated) {
      const floorCanvasY = ARENA_FLOOR_Y;
      g.save();
      g.setLineDash([4, 4]);
      g.strokeStyle = 'rgba(20, 20, 20, 0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(p.x + 10, p.y + p.h);
      g.lineTo(p.x + 10, floorCanvasY);
      g.moveTo(p.x + p.w - 10, p.y + p.h);
      g.lineTo(p.x + p.w - 10, floorCanvasY);
      g.stroke();
      g.restore();
    }

    // Step (3..5) and Ledge (6..10): tactile Paper-Ink blocks with offset shadow
    g.fillStyle = COLORS.INK;
    g.fillRect(p.x + 4, p.y + 4, p.w, p.h);

    g.fillStyle = p.kind === 'ledge' ? '#FDE68A' : COLORS.PLATFORM_FILL;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.fillRect(p.x, p.y, p.w, p.h);
    g.strokeRect(p.x, p.y, p.w, p.h);

    // Subtle platform height label
    if (p.arena) {
      g.fillStyle = COLORS.INK;
      g.font = '800 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const labelTxt =
        p.kind === 'step' ? '2t' : p.kind === 'ledge' ? '4.5t' : '';
      if (labelTxt) {
        g.fillText(labelTxt, p.x + p.w * 0.5, p.y + Math.min(20, p.h * 0.5));
      }
    }
  }
  g.restore();
}

function drawDirectionalSpikes(g, h) {
  const dir = h.direction || 'up';
  const isVertical = dir === 'left' || dir === 'right';
  const span = isVertical ? h.h : h.w;
  const toothSize = h.kind === 'ceiling' ? 22 : 16;
  const count = Math.max(1, Math.round(span / toothSize));
  const step = span / count;

  const fillColor = h.kind === 'ceiling' ? '#FB923C' : COLORS.HAZARD_VERMILION;

  g.save();
  g.fillStyle = fillColor;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.beginPath();

  for (let i = 0; i < count; i++) {
    if (dir === 'up') {
      const sx = h.x + i * step;
      g.moveTo(sx, h.y + h.h);
      g.lineTo(sx + step * 0.5, h.y);
      g.lineTo(sx + step, h.y + h.h);
    } else if (dir === 'down') {
      const sx = h.x + i * step;
      g.moveTo(sx, h.y);
      g.lineTo(sx + step * 0.5, h.y + h.h);
      g.lineTo(sx + step, h.y);
    } else if (dir === 'left') {
      const sy = h.y + i * step;
      g.moveTo(h.x + h.w, sy);
      g.lineTo(h.x, sy + step * 0.5);
      g.lineTo(h.x + h.w, sy + step);
    } else if (dir === 'right') {
      const sy = h.y + i * step;
      g.moveTo(h.x, sy);
      g.lineTo(h.x + h.w, sy + step * 0.5);
      g.lineTo(h.x, sy + step);
    }
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawArenaExitDoor(g, exit) {
  if (!exit || exit.hidden) return;
  g.save();

  const isSideways = state.exitDir === 'left';
  if (isSideways) {
    // Sideways door mounted flush onto the right grass wall (arch extends leftward into room)
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.roundRect(exit.x + 3, exit.y + 3, exit.w, exit.h, [8, 0, 0, 8]);
    g.fill();

    g.fillStyle = COLORS.EXIT_EMERALD;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(exit.x, exit.y, exit.w, exit.h, [8, 0, 0, 8]);
    g.fill();
    g.stroke();

    g.fillStyle = '#065F46';
    g.beginPath();
    g.roundRect(exit.x + 8, exit.y + 8, exit.w - 13, exit.h - 16, [5, 0, 0, 5]);
    g.fill();

    // Door knob
    g.fillStyle = COLORS.MOVING_FILL;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(exit.x + exit.w * 0.44, exit.y + exit.h - 12, 3.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.font = '800 10px "JetBrains Mono", monospace';
    g.fillStyle = COLORS.INK;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillText('EXIT', exit.x - 6, exit.y + exit.h * 0.5);
  } else {
    // Post-rotate upright door resting flush on new floor (x_new = 9..10.9, y_new = 0)
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.roundRect(exit.x + 3, exit.y + 3, exit.w, exit.h, [8, 8, 0, 0]);
    g.fill();

    g.fillStyle = COLORS.EXIT_EMERALD;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(exit.x, exit.y, exit.w, exit.h, [8, 8, 0, 0]);
    g.fill();
    g.stroke();

    g.fillStyle = '#065F46';
    g.beginPath();
    g.roundRect(exit.x + 8, exit.y + 7, exit.w - 16, exit.h - 11, [5, 5, 0, 0]);
    g.fill();

    g.fillStyle = COLORS.MOVING_FILL;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(exit.x + exit.w - 12, exit.y + exit.h * 0.56, 3.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.font = '800 10px "JetBrains Mono", monospace';
    g.fillStyle = COLORS.INK;
    g.textAlign = 'center';
    g.fillText('EXIT', exit.x + exit.w * 0.5, exit.y - 8);
  }

  g.restore();
}

function drawArenaF3Grid(g) {
  g.save();
  g.strokeStyle = 'rgba(217, 70, 239, 0.34)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= ARENA_TILES; i++) {
    const px = ARENA_X + i * TILE;
    const py = ARENA_Y + i * TILE;
    g.moveTo(px + 0.5, ARENA_Y);
    g.lineTo(px + 0.5, ARENA_FLOOR_Y);
    g.moveTo(ARENA_X, py + 0.5);
    g.lineTo(ARENA_X + ARENA_PX, py + 0.5);
  }
  g.stroke();

  g.font = '700 9px "JetBrains Mono", monospace';
  g.fillStyle = '#A21CAF';
  g.textAlign = 'left';
  g.textBaseline = 'top';
  for (let i = 0; i <= 14; i += 2) {
    g.fillText(`a${i}`, ARENA_X + i * TILE + 2, ARENA_FLOOR_Y - 12);
    g.fillText(`${i}y`, ARENA_X + 3, ARENA_FLOOR_Y - i * TILE - 11);
  }
  g.restore();
}

function drawPatchBanner(g) {
  if (state.patchBannerFrames <= 0) return;

  const elapsedFrames = state.patchBannerTotal - state.patchBannerFrames;
  let slideT = 1;
  if (elapsedFrames < 14) {
    slideT = easeOutCubic(elapsedFrames / 14);
  } else if (state.patchBannerFrames < 14) {
    slideT = easeOutCubic(state.patchBannerFrames / 14);
  }

  const w = 472;
  const h = 38;
  const x = ARENA_CX - w * 0.5;
  const targetY = ARENA_Y + 12;
  const y = -h + (targetY + h) * slideT;

  g.save();
  g.fillStyle = COLORS.INK;
  drawRoundedRect(g, x + 4, y + 4, w, h, 6);
  g.fill();

  g.fillStyle = '#141414';
  g.strokeStyle = COLORS.MOVING_FILL;
  g.lineWidth = 2.5;
  drawRoundedRect(g, x, y, w, h, 6);
  g.fill();
  g.stroke();

  g.fillStyle = '#10B981';
  g.font = '800 12px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('PATCH 1.0.1: spawn-rotate exploit fixed ✅', x + w * 0.5, y + h * 0.5 + 0.5);
  g.restore();
}

// ─── Exported Modular Level Descriptor ───────────────────────────────────────

const levelRotate = {
  slug: 'rotate',
  slot: 6,
  id: 6,
  code: 'LVL 06',
  name: 'Auto-Rotate Lock Hai',
  narratorIntro: 'Darwaza upar hai. Jump karke dikhao.',
  narratorShame: 'Behold every failed orientation attempt.',
  narratorZeroDeath: 'Auto-rotate ON. Dimaag OFF.',
  clearTitle: 'Auto-rotate ON. Dimaag OFF. 📱',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Spawn se rotate karoge toh seedha spikes pe giroge! Pehle upar ledge (x=6..10) pe chadho, phir AUTO-ROTATE (R) dabao!',
    sound: 'yaad_aya',
  },

  spawn: { ...INITIAL_SPAWN },
  exit: { ...INITIAL_EXIT },
  platforms: buildInitialPlatforms(),
  hazards: buildInitialHazards(1),
  entities: [],
  triggers: [],
  roasts: [
    'Exploit patch ho gaya, bhai.',
    'Chhat pe daant lag gaye.',
  ],

  init(ctx) {
    state = makeState(ctx.attempt);
    const snapU = ctx.profiler?.getProfileSnapshot?.()?.metrics?.landingOffsetU ?? ctx.profiler?.getMetrics?.()?.landingOffsetU;
    if (Number.isFinite(Number(snapU))) {
      state.habitU = Math.max(0.1, Math.min(0.9, Number(snapU)));
    }
    state.disposed = false;
    resetWorldGeometry(ctx, ctx.attempt);
    mountRotateWidget(ctx);
    ctx.narrator.say('Darwaza upar hai. Jump karke dikhao.');
  },

  onRespawn(ctx) {
    state = makeState(ctx.attempt);
    const snapU = ctx.profiler?.getProfileSnapshot?.()?.metrics?.landingOffsetU ?? ctx.profiler?.getMetrics?.()?.landingOffsetU;
    if (Number.isFinite(Number(snapU))) {
      state.habitU = Math.max(0.1, Math.min(0.9, Number(snapU)));
    }
    state.disposed = false;
    resetWorldGeometry(ctx, ctx.attempt);
    mountRotateWidget(ctx);

    if (ctx.attempt >= 2) {
      ctx.audio.meme('evil_laugh');
      ctx.narrator.say('PATCH 1.0.1 live hai. Ab upar se rotate karo!');
      ctx.narrator.roast('Level ne update le liya.', { duration: 2.5 });
    } else {
      ctx.narrator.say('Darwaza upar hai. Jump karke dikhao.');
    }
  },

  onRestartInput(ctx) {
    if (state.disposed) return false;
    triggerArenaRotate(ctx);
    return true;
  },

  update(ctx) {
    if (state.spinFrames > 0) {
      state.spinFrames -= 1;
      const t = 1 - state.spinFrames / SPIN_FRAMES;
      state.camAngle = -Math.PI * 0.5 * (1 - easeOutCubic(t));
      if (state.spinFrames === 0) {
        state.camAngle = 0;
      }
    }

    if (state.patchBannerFrames > 0) {
      state.patchBannerFrames -= 1;
    }

    const arenaPos = canvasRectToArena(ctx.hero);
    state.lastHeroArena = { ax: arenaPos.ax, ay: arenaPos.ay };
  },

  getArenaTransform() {
    return {
      clipRect: { x: ARENA_X, y: ARENA_Y, w: ARENA_PX, h: ARENA_PX },
      cx: ARENA_CX,
      cy: ARENA_CY,
      angle: state.camAngle,
    };
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'spikes') {
      return {
        roast: 'Exploit patch ho gaya, bhai.',
        reason: 'spikes',
        soundKey: ctx.attempt >= 2 ? 'mistri_man_jao' : 'bonk',
      };
    }
    if (cause?.reason === 'ceiling') {
      return {
        roast: 'Chhat pe daant lag gaye.',
        reason: 'ceiling',
        soundKey: 'ghop_ghop',
      };
    }
    return null;
  },

  onExit(ctx) {
    restoreHeroSize(ctx.hero);
    ctx.narrator.roast('Auto-rotate ON. Dimaag OFF.', { duration: 2.8 });
    return true;
  },

  dispose(ctx) {
    state.disposed = true;
    state.camAngle = 0;
    state.spinFrames = 0;
    state.rotateBtn = null;
    restoreHeroSize(ctx?.hero);
  },

  getDebugInfo(ctx) {
    const a = canvasRectToArena(ctx.hero);
    return [
      `Arena: ax=${a.ax.toFixed(2)} ay=${a.ay.toFixed(2)} | Rotated: ${
        state.rotated ? 'YES(LOCKED)' : 'NO'
      }`,
      `SpinAngle: ${((state.camAngle * 180) / Math.PI).toFixed(1)}deg | Attempt: #${ctx.attempt}`,
    ];
  },

  drawBackground(ctx, g) {
    drawPhoneBezelsAndMargins(g, ctx.attempt);
  },

  draw(ctx, g) {
    drawArenaBackgroundSurface(g);
    drawArenaPlatforms(g, ctx.world.platforms);
    drawArenaExitDoor(g, ctx.world.exit);
    for (const h of ctx.world.hazards) {
      if (!h.disabled) drawDirectionalSpikes(g, h);
    }
    // Subtle habitual-landing ink ring in arena ledge space (zero hitbox impact)
    const ringRect = arenaRectToCanvas({
      ax: 6.2 + state.habitU * 2.7,
      ay: 4.5,
      aw: 0.9,
      ah: 0.2,
    });
    g.save();
    g.strokeStyle = 'rgba(17, 17, 17, 0.45)';
    g.lineWidth = 2;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.ellipse(ringRect.x + ringRect.w * 0.5, ringRect.y + ringRect.h, 15, 4, 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    if (ctx.debug) {
      drawArenaF3Grid(g);
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    drawPatchBanner(g);
  },
};

export default levelRotate;
