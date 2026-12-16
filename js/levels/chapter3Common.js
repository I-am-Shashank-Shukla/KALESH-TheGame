import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE } = tiles;

export const CH3_PALETTE = Object.freeze({
  PAPER: '#F2EEE4',
  CARD: '#FFFDF8',
  PLATFORM: '#EFECE4',
  CRUST: '#E2DDD1',
  INK: '#111111',
  RED: '#F04438',
  EMERALD: '#10B981',
  EMERALD_DARK: '#065F46',
  AMBER: '#FFD60A',
  BLUE: '#38BDF8',
  MUTED: '#5C584F',
});

/** Returns localized OVERMIND.AI / BAAP.AI narrator banner title and line. */
export function getOvermindBannerText(overrideEn = null, overrideHi = null) {
  const speaker = i18n.pick('OVERMIND.AI', 'BAAP.AI');
  const line = overrideEn
    ? i18n.pick(overrideEn, overrideHi || overrideEn)
    : i18n.pick('Relax, I already know your next move.', 'Beta, mujhe sab pata hai.');
  return { speaker, line };
}

/**
 * Draw crisp Paper-Ink OVERMIND.AI / BAAP.AI narrator banner strictly in the top 55% band.
 * Zero ctx.filter calls, zero allocations.
 */
export function drawOvermindBanner(
  g,
  { x = 14, y = 10, w = 428, h = 44, text = null, textHi = null, accent = CH3_PALETTE.RED } = {}
) {
  const { speaker, line } = getOvermindBannerText(text, textHi);
  g.save();

  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 4, y + 4, w, h);

  g.fillStyle = CH3_PALETTE.CARD;
  g.fillRect(x, y, w, h);
  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);

  // Left accent strip
  g.fillStyle = accent;
  g.fillRect(x + 5, y + 5, 7, h - 10);

  // Speaker pill
  g.fillStyle = CH3_PALETTE.INK;
  const tagW = speaker.length > 8 ? 104 : 78;
  g.fillRect(x + 18, y + 7, tagW, 15);
  g.fillStyle = CH3_PALETTE.AMBER;
  g.font = '800 9.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(speaker, x + 18 + tagW * 0.5, y + 14.5);

  // Subtitle line
  g.fillStyle = CH3_PALETTE.INK;
  g.font = '800 11px "Space Grotesk", "JetBrains Mono", sans-serif';
  g.textAlign = 'left';
  g.fillText(line, x + 18, y + 32.5, w - 28);

  g.restore();
}

/** Draw a Paper-Ink ground floor slab cleanly matching Chapters 1 & 2. */
export function drawCh3Floor(g, x, w, label = null, labelX = null) {
  g.save();
  g.fillStyle = CH3_PALETTE.INK;
  g.fillRect(x + 4, FLOOR_Y + 4, w, FLOOR_H);

  g.fillStyle = CH3_PALETTE.PLATFORM;
  g.fillRect(x, FLOOR_Y, w, FLOOR_H);

  g.fillStyle = CH3_PALETTE.CRUST;
  g.fillRect(x, FLOOR_Y, w, 9);

  g.strokeStyle = 'rgba(17, 17, 17, 0.14)';
  g.lineWidth = 1;
  g.beginPath();
  for (let gx = Math.ceil(x / TILE) * TILE; gx < x + w; gx += TILE) {
    g.moveTo(gx, FLOOR_Y + 9);
    g.lineTo(gx, FLOOR_Y + FLOOR_H);
  }
  g.stroke();

  g.strokeStyle = CH3_PALETTE.INK;
  g.lineWidth = 2.5;
  g.strokeRect(x, FLOOR_Y, w, FLOOR_H);

  if (label) {
    g.fillStyle = CH3_PALETTE.MUTED;
    g.font = '800 9.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, labelX ?? x + w * 0.5, FLOOR_Y + 24);
  }
  g.restore();
}

/** Draw a spiked pit floor strip deterministically. */
export function drawCh3SpikedPit(g, x, w, pitTopY = FLOOR_Y + 46, pitBottomY = FLOOR_Y + FLOOR_H) {
  g.save();
  g.fillStyle = '#E5DFCE';
  g.fillRect(x, FLOOR_Y, w, pitBottomY - FLOOR_Y);

  g.strokeStyle = CH3_PALETTE.INK;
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
  g.fillStyle = CH3_PALETTE.RED;
  g.strokeStyle = CH3_PALETTE.INK;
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
