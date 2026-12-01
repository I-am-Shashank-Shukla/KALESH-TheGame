import { tiles } from '../utils/tiles.js';

function drawStubSign(canvasCtx, label, subtitle) {
  canvasCtx.save();
  canvasCtx.fillStyle = '#141414';
  canvasCtx.fillRect(304, 154, 360, 76);
  canvasCtx.fillStyle = '#FFFFFF';
  canvasCtx.strokeStyle = '#141414';
  canvasCtx.lineWidth = 3;
  canvasCtx.fillRect(300, 150, 360, 76);
  canvasCtx.strokeRect(300, 150, 360, 76);

  canvasCtx.fillStyle = '#141414';
  canvasCtx.textAlign = 'center';
  canvasCtx.font = '800 16px "Space Grotesk", sans-serif';
  canvasCtx.fillText(label, 480, 182);
  canvasCtx.font = '700 12px "JetBrains Mono", monospace';
  canvasCtx.fillText(subtitle, 480, 206);
  canvasCtx.restore();
}

/** Create a lightweight placeholder stub descriptor for an upcoming level slug. */
export function createStubLevel({ slug, id, code, title }) {
  return {
    slug,
    id,
    code,
    name: `${title} [STUB]`,
    isStub: true,
    narratorIntro: `${code} (${slug}) placeholder slot loaded. Ready for implementation.`,
    clearTitle: `${title} Stub Cleared`,

    spawn: { x: tiles.tx(2), y: tiles.tyFromFloor(0, 1.1) },
    exit: {
      ...tiles.rectTiles({ x: 26, y: 0, w: 1.5, h: 2 }),
      fake: false,
      hidden: false,
      disabled: false,
    },
    platforms: [
      { x: 0, y: tiles.FLOOR_Y, w: 960, h: tiles.FLOOR_H, type: 'solid' },
    ],
    hazards: [],
    entities: [],
    triggers: [],
    roasts: ['Placeholder trap unavailable.'],

    draw(ctx, canvasCtx) {
      drawStubSign(
        canvasCtx,
        `SLOT ${String(id).padStart(2, '0')} // ${slug.toUpperCase()}`,
        `Attempt #${ctx.attempt} — Stub Ready`
      );
    },
  };
}
