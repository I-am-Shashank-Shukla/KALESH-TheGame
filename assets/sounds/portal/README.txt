Portal Royalty-Free Audio Override Directory
===========================================

Drop any 100% copyright-safe, royalty-free `.mp3` file here matching a key in
`js/audio.js` (for example: `meri_jung_sad.mp3`, `kanchana_jumpscare.mp3`,
`dramatic_serial_sting.mp3`) to automatically override its Web Audio procedural
fallback inside Portal ZIP builds (`exports/kalesh-crazygames.zip`).

When `node scripts/build_portal_zip.mjs` runs:
1. `assets/sounds/meme/` is stripped completely from the Portal package.
2. Any `.mp3` files present in `assets/sounds/portal/` are auto-registered
   into staged `js/config/buildMode.js` (`PORTAL_SOUND_MANIFEST`).
3. All un-overridden meme keys fall back cleanly to procedural Web Audio stings
   with zero HTTP 404 requests.
