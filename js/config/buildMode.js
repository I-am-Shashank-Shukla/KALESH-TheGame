/**
 * Build target configuration for KALESH dual-audio routing.
 * - 'direct': Direct web release (main / Cloudflare Pages / localhost) — plays all restored meme MP3s in assets/sounds/meme/.
 * - 'portal': Portal ZIP release (CrazyGames / Poki) — assets/sounds/meme/ is stripped completely by build_portal_zip.mjs;
 *   routes meme keys cleanly to assets/sounds/portal/ overrides or procedural Web Audio stings with zero 404s.
 */
export const BUILD_MODE = 'direct';

/**
 * Sound keys present as royalty-free `.mp3` overrides inside `assets/sounds/portal/`.
 * Automatically populated in staged Portal builds by `scripts/build_portal_zip.mjs`.
 */
export const PORTAL_SOUND_MANIFEST = Object.freeze([]);
