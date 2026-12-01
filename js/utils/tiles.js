import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config.js';

/** Canonical tile size in logical pixels (`960x540` = `30 x 16.875` tiles). */
export const TILE = 32;

/** Standard floor top Y aligned cleanly with Levels 01 & 02 (`FLOOR_Y = 440`). */
export const FLOOR_Y = 440;
export const FLOOR_H = LOGICAL_HEIGHT - FLOOR_Y;

export const STAGE_TILES_X = LOGICAL_WIDTH / TILE;
export const STAGE_TILES_Y = LOGICAL_HEIGHT / TILE;

/**
 * Convert horizontal tile count from the left stage edge into logical pixels.
 * @param {number} tiles
 * @returns {number}
 */
export function tx(tiles) {
  return tiles * TILE;
}

/**
 * Convert vertical placement measured UP from `floorY` into canvas top-left Y pixels.
 * `tilesUp` is the elevation of the object's BOTTOM edge above the floor (`0` = resting
 * on floor); `heightTiles` is the object's vertical height in tiles.
 * Example: a platform with `top = 0.8` and `height = 0.8` rests on the floor (`tilesUp = 0`),
 * so `tyFromFloor(0, 0.8) = floorY - 0.8 * 32` and `bottomY = floorY`.
 * @param {number} [tilesUp=0]
 * @param {number} [heightTiles=0]
 * @param {number} [floorY=FLOOR_Y]
 * @returns {number}
 */
export function tyFromFloor(tilesUp = 0, heightTiles = 0, floorY = FLOOR_Y) {
  return floorY - (tilesUp + heightTiles) * TILE;
}

/**
 * Convert width in tiles to logical pixels.
 * @param {number} tiles
 * @returns {number}
 */
export function tw(tiles) {
  return tiles * TILE;
}

/**
 * Convert height in tiles to logical pixels.
 * @param {number} tiles
 * @returns {number}
 */
export function th(tiles) {
  return tiles * TILE;
}

/**
 * Build a pixel rectangle `{ x, y, w, h }` from tile coordinates measured from left & floor top.
 * @param {{ x?: number, y?: number, w?: number, h?: number, floorY?: number }} spec
 */
export function rectTiles({ x = 0, y = 0, w = 1, h = 1, floorY = FLOOR_Y } = {}) {
  return {
    x: tx(x),
    y: tyFromFloor(y, h, floorY),
    w: tw(w),
    h: th(h),
  };
}

/**
 * Convert pixel X to fractional tile column index.
 * @param {number} px
 * @returns {number}
 */
export function pxToTileX(px) {
  return px / TILE;
}

/**
 * Convert canvas pixel Y to tile elevation UP from `floorY`.
 * @param {number} py
 * @param {number} [floorY=FLOOR_Y]
 * @returns {number}
 */
export function pxToTileYFromFloor(py, floorY = FLOOR_Y) {
  return (floorY - py) / TILE;
}

export const tiles = Object.freeze({
  TILE,
  FLOOR_Y,
  FLOOR_H,
  STAGE_TILES_X,
  STAGE_TILES_Y,
  tx,
  tyFromFloor,
  tw,
  th,
  rectTiles,
  pxToTileX,
  pxToTileYFromFloor,
});

export default tiles;
