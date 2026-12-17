import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE } = tiles;

export const CH4_PALETTE = Object.freeze({
  PAPER: '#F2EEE4',
  CARD: '#FFFDF8',
  PLATFORM: '#EFECE4',
  CRUST: '#E2DDD1',
  INK: '#111111',
  RED: '#F04438',
  EMERALD: '#10B981',
  EMERALD_DARK: '#065F46',
  AMBER: '#FFD60A',
  ORANGE: '#FB923C',
  BLUE: '#38BDF8',
  MUTED: '#5C584F',
});

/**
 * Draw crisp Paper-Ink OVERMIND.AI / BAAP.AI narrator banner + Act tag strictly in top 55%.
 * Zero ctx.filter calls, zero allocations.
 */
export function drawCh4Banner(
  g,
  {
    x = 14,
    y = 10,
    w = 436,
    h = 44,
    textEn = '',
    textHi = '',
    accent = CH4_PALETTE.RED,
  } = {}
) {
  const speaker = i18n.pick('OVERMIND.AI', 'BAAP.AI');
  const line = i18n.pick(textEn, textHi || textEn);

  g.save();
  g.fillStyle = CH4_PALETTE.INK;
  g.fillRect(x + 4, y + 4, w, h);

  g.fillStyle = CH4_PALETTE.CARD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  g.fillStyle = accent;
  g.fillRect(x + 5, y + 5, 7, h - 10);

  g.fillStyle = CH4_PALETTE.INK;
  const tagW = speaker.length > 8 ? 104 : 78;
  g.fillRect(x + 18, y + 7, tagW, 15);
  g.fillStyle = CH4_PALETTE.AMBER;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(speaker, x + 18 + tagW * 0.5, y + 14.5);

  g.fillStyle = CH4_PALETTE.INK;
  g.font = '800 11px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.textAlign = 'left';
  g.fillText(line, x + 18, y + 32.5, w - 28);
  g.restore();
}

/**
 * Top-right Act progress badge (`ACT 1/3 · QUEUE`, etc.), always inside top 55% safe band.
 */
export function drawCh4ActBadge(
  g,
  actNum = 1,
  totalActs = 3,
  titleEn = '',
  titleHi = '',
  { accent = CH4_PALETTE.AMBER, extraRight = null } = {}
) {
  const w = 238;
  const h = 44;
  const x = LOGICAL_WIDTH - w - 14;
  const y = 10;
  const label = i18n.pick(titleEn, titleHi || titleEn);

  g.save();
  g.fillStyle = CH4_PALETTE.INK;
  g.fillRect(x + 4, y + 4, w, h);

  g.fillStyle = CH4_PALETTE.CARD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  g.fillStyle = accent;
  g.fillRect(x + 4, y + 4, 62, 18);
  g.fillStyle = CH4_PALETTE.INK;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`ACT ${actNum}/${totalActs}`, x + 35, y + 13.5);

  if (extraRight) {
    g.textAlign = 'right';
    g.fillStyle = CH4_PALETTE.RED;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.fillText(extraRight, x + w - 10, y + 13.5);
  }

  g.textAlign = 'left';
  g.fillStyle = CH4_PALETTE.INK;
  g.font = '800 10.5px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.fillText(label, x + 10, y + 32, w - 20);
  g.restore();
}

export function drawCh4Floor(g, x, w, label = null, { fill = CH4_PALETTE.PLATFORM, crust = CH4_PALETTE.CRUST } = {}) {
  g.save();
  g.fillStyle = CH4_PALETTE.INK;
  g.fillRect(x + 4, FLOOR_Y + 4, w, FLOOR_H);

  g.fillStyle = fill;
  g.fillRect(x, FLOOR_Y, w, FLOOR_H);
  g.fillStyle = crust;
  g.fillRect(x, FLOOR_Y, w, 9);

  g.strokeStyle = 'rgba(17, 17, 17, 0.14)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = Math.ceil(x / TILE) * TILE; gx < x + w; gx += TILE) {
    g.moveTo(gx, FLOOR_Y + 9);
    g.lineTo(gx, FLOOR_Y + FLOOR_H);
  }
  g.stroke();

  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, FLOOR_Y, w, FLOOR_H);

  if (label) {
    g.fillStyle = CH4_PALETTE.MUTED;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, x + w * 0.5, FLOOR_Y + 25, w - 10);
  }
  g.restore();
}

export function drawCh4SpikedPit(g, x, w, pitTopY = FLOOR_Y + 48, pitBottomY = FLOOR_Y + FLOOR_H) {
  g.save();
  g.fillStyle = '#E5DFCE';
  g.fillRect(x, FLOOR_Y, w, pitBottomY - FLOOR_Y);

  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(x, FLOOR_Y);
  g.lineTo(x, pitBottomY);
  g.moveTo(x + w, FLOOR_Y);
  g.lineTo(x + w, pitBottomY);
  g.stroke();

  const toothW = 20;
  const count = Math.max(2, Math.round(w / toothW));
  const actualW = w / count;
  g.fillStyle = CH4_PALETTE.RED;
  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    const sx = x + i * actualW;
    g.beginPath();
    g.moveTo(sx, pitBottomY);
    g.lineTo(sx + actualW * 0.5, pitTopY);
    g.lineTo(sx + actualW, pitBottomY);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

export function drawCh4PlatformBox(g, p, { fill = CH4_PALETTE.CARD, label = null, labelColor = CH4_PALETTE.INK } = {}) {
  if (!p || p.broken || p.invisible) return;
  g.save();
  g.fillStyle = CH4_PALETTE.INK;
  g.fillRect(p.x + 3, p.y + 3, p.w, p.h);
  g.fillStyle = fill;
  g.fillRect(p.x, p.y, p.w, p.h);
  g.strokeStyle = CH4_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(p.x, p.y, p.w, p.h);
  if (label) {
    g.fillStyle = labelColor;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, p.x + p.w * 0.5, p.y + p.h * 0.5 + 0.5, p.w - 8);
  }
  g.restore();
}

export function drawCh4TransitionCurtain(g, transitionTimer, transitionDuration, actNum, titleEn, titleHi) {
  if (transitionTimer <= 0 || transitionDuration <= 0) return;
  const u = Math.max(0, Math.min(1, 1 - transitionTimer / transitionDuration));
  const slideX = (1 - u) * LOGICAL_WIDTH;
  g.save();
  g.fillStyle = CH4_PALETTE.INK;
  g.fillRect(slideX, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  g.fillStyle = CH4_PALETTE.AMBER;
  g.fillRect(slideX + 20, LOGICAL_HEIGHT * 0.44 - 28, LOGICAL_WIDTH - 40, 56);
  g.fillStyle = CH4_PALETTE.INK;
  g.font = '800 20px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const txt = `ACT ${actNum} — ${i18n.pick(titleEn, titleHi || titleEn)}`;
  g.fillText(txt, slideX + LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.44);
  g.restore();
}

/**
 * Even-odd Canvas spotlight darkness for Load Shedding (zero ctx.filter, zero allocations).
 * Highlights hazards as 40% outlines so players can read silhouettes fairly.
 */
export function drawCh4LoadSheddingOverlay(g, hero, hazards = [], { alpha = 0.88, radius = 122 } = {}) {
  const cx = hero ? hero.x + hero.w * 0.5 : LOGICAL_WIDTH * 0.5;
  const cy = hero ? hero.y + hero.h * 0.5 : LOGICAL_HEIGHT * 0.5;

  g.save();
  g.fillStyle = `rgba(17, 17, 17, ${alpha})`;
  g.beginPath();
  g.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  g.arc(cx, cy, radius, 0, Math.PI * 2, true);
  g.fill('evenodd');

  // Subtle Paper-Ink spotlight ring
  g.strokeStyle = 'rgba(255, 214, 10, 0.72)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, radius, 0, Math.PI * 2);
  g.stroke();

  // Glow hazards as crisp 40% danger outlines inside darkness
  g.strokeStyle = 'rgba(240, 68, 56, 0.45)';
  g.lineWidth = 2.5;
  for (const h of hazards) {
    if (!h || h.disabled) continue;
    g.strokeRect(h.x, h.y, h.w, h.h);
  }
  g.restore();
}
