# DEV_RULES.md — KALESH Architecture, Level Contract & Engineering Protocol

## 1. Strict 3-Step Engineering Discipline
Every future feature or level MUST follow this workflow:
1. **Think & Architect First:** Outline module changes, edge cases, and trap interactions before editing code.
2. **Zero Shortcuts:** Complete, clean ES6 modules only. No `// TODO` placeholders, no silent empty `catch` blocks hiding real failures, no giant single-file dumps.
3. **Self-Audit & Verify:** Serve over HTTP (`python -m http.server 8000`), inspect DevTools for zero JS errors, verify 60 FPS stability, test controls, deaths, Rage Meter, Shame Replay, and mobile responsive sizing.

---

## 2. Folder Map

- `index.html` — Semantic shell (`Space Grotesk`, `JetBrains Mono`, `canvas-confetti` CDN), HUD bar, 16:9 stage, `#ui-trap-layer`, touch controls.
- `css/style.css` — Paper-Ink Neobrutalist theme (`#F7F5EE` paper, `#141414` 3px borders, `4px 4px 0 #141414` shadows, responsive `100dvh` layout).
- `js/config.js` — Logical resolution (`960x540`), fixed timestep (`1/60s`, `MAX_FRAME_DT = 0.05s`), physics constants, palette tokens, state enums, sound keys.
- `js/input.js` — Keyboard (`WASD`, Arrows, `Space`, `R`, `M`), multi-touch pointer buttons, stage click coordinates, and `inputDelayMs` lag queue.
- `js/audio.js` — Hybrid 3-channel Audio Manager (`sfx`, `meme`, `theme`) over 44 zero-cut normalized MP3s in `assets/sounds/` exposing exact `getDuration(key)`, tokenized `onEnded` callbacks, `fadeOut(channel, durationMs)`, preload-on-unlock, and Web Audio synth fallback.
- `js/physics.js` — Fixed 60 FPS kinematics, coyote time, jump buffer, variable jump cut, axis-separated AABB resolution, moving platform carry, 20% shrunk forgiving hazard hitboxes, entity/trigger hooks.
- `js/player.js` — Procedural ink hero, squash/stretch, eye tracking & `(O_O)` hazard panic, Live Rage Meter (color shift + angry eyebrows + 3+ death steam puffs), furious knocked-out spotlight pose, shatter particles.
- `js/renderer.js` — HiDPI `devicePixelRatio` Canvas renderer, drafting grid, hit-stop/shake, 1.18x Comedy Death Spotlight camera zoom + comic vignette + Choke grayscale tint, comic speech bubbles, Shame Replay ghost clones.
- `js/ui.js` — `KALESH` Title Screen & Top HUD, Level Select drawer, Level Clear banner, Tactile `SKIP ⏭` button, Clue Pill, and `#ui-trap-layer` widgets.
- `js/levels/levelManager.js` — Level registry, attempt recording (`MAX_ATTEMPTS = 35`, `MAX_FRAMES_PER_ATTEMPT = 3600`), Audio-Synced Death Spotlight (`>= 0.55s`, muted `0.95s`, `SKIP ⏭` > `1.8s` after `0.65s`), Audio-Synced Shame Replay (`curb_credits`), and clear auto-advance (`alag_level` / `win_gta`).
- `js/levels/level0_sandbox.js` — Level 00 calibration sandbox.
- `js/main.js` — Entry point & fixed-timestep `requestAnimationFrame` loop.

---

## 3. Physics & Timing Constants (`js/config.js`)

| Constant | Value | Purpose |
| --- | --- | --- |
| `LOGICAL_WIDTH x LOGICAL_HEIGHT` | `960 x 540` | Fixed 16:9 world coordinate space |
| `FIXED_DT` | `1 / 60` (`16.67ms`) | Deterministic 60Hz simulation step |
| `MAX_FRAME_DT` | `0.05s` | Prevents tunneling on tab-switch |
| `GRAVITY` | `1950 px/s²` | Snappy platformer arc |
| `MAX_RUN_SPEED` | `315 px/s` | Horizontal top speed |
| `JUMP_VELOCITY` | `-675 px/s` | ~116px max jump apex |
| `JUMP_CUT_MULTIPLIER` | `0.46` | Short-hop velocity cut on release |
| `COYOTE_TIME_S` | `0.09s` (`90ms`) | Ledge grace window |
| `JUMP_BUFFER_S` | `0.10s` (`100ms`) | Early jump press buffer |
| `HAZARD_SHRINK_RATIO` | `0.20` (`20%`) | Forgiving hazard hitbox shrink |
| `HIT_STOP_S` | `0.06s` (`60ms`) | Freeze-frame impact on death |
| `DEATH_MIN_HOLD_S` | `0.55s` | Minimum Death Spotlight hold floor |
| `DEATH_MUTED_HOLD_S` | `0.95s` | Clean comedic pause when muted |
| `DEATH_SKIP_THRESHOLD_S` | `1.8s` | Memes longer than 1.8s expose tactile `SKIP ⏭` (`SPACE`) after `0.65s` |

---

## 4. Level Module Interface Contract

Every level file in `js/levels/` MUST export a default level descriptor object matching this shape:

```js
export default {
  id: 1,                          // Unique numeric level ID
  code: 'LVL 01',                 // HUD badge label
  name: 'Level Name',             // Shown in Level Select drawer
  narratorIntro: '...',           // Initial HUD narrator line
  narratorShame: '...',           // Optional Shame Replay narrator line
  narratorZeroDeath: '...',       // Optional 0-death clear narrator line
  clearTitle: '...',              // Clear banner headline

  spawn: { x: 75, y: 396 },       // Player spawn coordinates (top-left of 28x34 hero)
  exit: { x: 855, y: 236, w: 46, h: 64, fake: false, hidden: false, disabled: false },

  platforms: [
    // Static solid:
    { x: 20, y: 430, w: 210, h: 110, type: 'solid' },
    // Moving platform (automatically carries player):
    { x: 435, y: 320, w: 120, h: 24, type: 'moving', startX: 435, endX: 605, startY: 320, endY: 320, speed: 95, phase: 0 },
  ],

  hazards: [
    { x: 325, y: 452, w: 108, h: 24, type: 'spikes', direction: 'up', sound: 'bonk', roast: 'Optional 3-6 word roast' },
  ],

  entities: [],                   // Optional trampolines: { x, y, w, h, type: 'trampoline', bounceSpeed: 860, onBounce(api) }
  triggers: [],                   // Optional invisible zones: { id, x, y, w, h, type: 'trigger', once: true, onEnter(api) }
  roasts: ['3-6 word roast'],     // Fallback roast pool

  // Optional lifecycle hooks (never mutate physics.js directly; use `api`):
  onLoad(api) {},
  onReset(api) {},
  onUpdate(dt, api) {},
  onRender(ctx, api) {},
  onDeath(cause, api) { return { roast: '...', soundKey: 'bonk' }; },
  onExit(api) { return true; },   // Return false to intercept exit for a fake-win troll!
};
```

### `api` Facade Available Inside Level Hooks
- `api.player` — Current `Player` instance (`x, y, vx, vy, grounded, facing, rageLevel`)
- `api.input` — `InputManager` (use `api.input.setInputDelay(ms)` for lag trolls)
- `api.audio` — `AudioManager` (`api.audio.play(key, { channel, loop, volume })`, `stopTheme(key?)`, `stopMeme(key?)`)
- `api.ui` — `UIManager`:
  - `api.ui.spawnTrapPopup({ id, xPct, yPct, title, body, buttons })`
  - `api.ui.removeTrap(id)` / `api.ui.clearTraps()`
  - `api.ui.setHudMode({ detached, flipped, hidden, narratorText })`
- `api.setNarrator(text)` — Updates the HUD narrator line
- `api.triggerDeath(roast, soundKey)` — Triggers immediate death sequence
- `api.triggerWin({ fake })` — Triggers real win (or `fake: true` chime)
- `api.getElapsed()` / `api.getDeaths()` — Current attempt time & level death count

---

## 5. Audio-First Comedy Law (KALESH — Mandatory for All Levels)

Every level, trap, and sequence in `KALESH` MUST obey the **Audio-First Comedy Law**:
1. **Zero Audio Truncation:** Never cap or slice meme dialogues or themes mid-sentence. All 44 MP3 assets in `assets/sounds/` are zero-cut normalized (`~-14 LUFS`, 44.1 kHz stereo) with only dead air (`< -45 dB`) trimmed.
2. **Audio-Synced Death Spotlight & Tactile `SKIP ⏭`:** Deaths trigger a `1.18x` camera spotlight + comic vignette + furious hero face + roast bubble and hold respawn for the full natural clip (`Math.max(clipDuration, 0.55)s`, `duration + 0.15s` safety fallback, or `0.95s` when muted). For any death meme longer than `1.8s`, display a clickable/tappable Neobrutalist **`SKIP ⏭`** button (`SPACE` / `ENTER` / `R` / tap) after `0.65s` that runs `fadeOut('meme', 120)` and respawns cleanly (consuming `Space` so no frame-0 jump occurs and never conflicting with `R` while alive in `"rotate"`); shorter clips (`<= 1.8s`) stay uncluttered.
3. **Preserve Ongoing Screams & Telegraph Timing:** Do not cut off an ongoing comedic cue with another low-priority sound; return `{ continuePlayingKey: '<key>', soundKey: null }` from `onDeath` when riding out an active cue. Sync trap telegraphs cleanly so openings land fairly.
4. **Audio-Synced Replays & Clears:** Shame Replay (`curb_credits.mp3`, `10.094s`) and Level Clear (`alag_level.mp3` / `win_gta.mp3`) play full uncut by default, exposing `SKIP ⏭` / `NEXT LEVEL →` after `0.65s` that runs `fadeOut('theme', 120)` and advances immediately.

## 6. Registered Sound Keys (44 Zero-Cut MP3s in `assets/sounds/`)

Use ONLY these keys (`SOUND_KEYS` in `js/config.js`), queried dynamically at runtime via `audio.getDuration(key)`:

| Channel | Sound Key | Duration | Role / Default Use |
| --- | --- | ---: | --- |
| `sfx` | `jump` | `0.335s` | Player jump action |
| `sfx` | `click` | `0.141s` | UI / real button click |
| `sfx` | `bonk` | `0.377s` | Generic hazard / Bunty ball / spike hit |
| `sfx` | `wrong` | `1.051s` | Locked key / denied action |
| `sfx` | `vine_boom` | `1.155s` | Sudden trap / popup / drop shock |
| `sfx` | `bone_crack` | `0.791s` | Heavy crusher block / ceiling slab death |
| `sfx` | `chappal_slap` | `1.856s` | Sannata Chacha / Mummy slipper thwack |
| `sfx` | `whatsapp_ping` | `0.051s` | Forward contact touch ping |
| `sfx` | `record_scratch` | `0.570s` | Rotate / Pause activation sting |
| `meme` | `aayein` | `0.607s` | Confused / fake-button / plot-twist bait |
| `meme` | `faaah` | `1.828s` | Falling into pit / void death |
| `meme` | `kaun_hai_re` | `1.460s` | Guard / Chacha awake death alert |
| `meme` | `huss_huss` | `2.283s` | Locked door bump / shooing player away |
| `meme` | `chalo` | `1.236s` | Fresh level load / KALESH entry cue |
| `meme` | `itna_sannata` | `1.800s` | Sannata meter / eerie silence reveal |
| `meme` | `saw_gasp` | `1.460s` | Pause level walking through frozen saw |
| `meme` | `yaad_aya` | `1.679s` | Global `CLUE? 🤡 (H)` button trigger |
| `meme` | `captcha_fail` | `2.236s` | Robot R1 reCAPTCHA troll reject |
| `meme` | `takleef` | `2.969s` | Global Rage-Streak Death #6 milestone |
| `meme` | `ghop_ghop` | `4.829s` | Spike / ceiling teeth impalement death |
| `meme` | `emotional_damage` | `2.540s` | Paywall / balance / scam troll death |
| `meme` | `tehelka` | `2.292s` | Explosive / chain-reaction / chaos gag |
| `meme` | `kuchh_to_gadbad` | `2.556s` | Suspicious room cue |
| `meme` | `mummy_scream` | `4.075s` | Sannata silence Mummy death |
| `meme` | `seen_zone` | `4.284s` | Forward Sharma Uncle ghost fall |
| `meme` | `computer_virus` | `4.381s` | Robot empty reCAPTCHA death |
| `meme` | `shakal_dekhi` | `5.230s` | Robot wrong Round 2 submission death |
| `meme` | `abhi_maza` | `13.310s` | Enemy / boss betrayal telegraph |
| `meme` | `chicken_scream` | `5.354s` | Shove / yeet / panic knockback |
| `meme` | `evil_laugh` | `5.470s` | Troll NPC locking door / Patch 1.0.1 laugh |
| `meme` | `bhag_arjun` | `5.302s` | Urgent run-away warning |
| `meme` | `eh_frustrated` | `6.632s` | Global Rage-Streak Death #3 milestone |
| `meme` | `dukh_khatam` | `2.271s` | Global Rage-Streak Death #5 milestone |
| `meme` | `khatam_tata` | `7.283s` | Global Rage-Streak Death #8 / Good Night slam |
| `meme` | `rajpal_shock` | `7.334s` | Robot Round 2 refresh reveal |
| `meme` | `ammi_bacha` | `11.368s` | Forward 11.0s Good Night warning telegraph |
| `meme` | `mistri_man_jao` | `16.741s` | Rotate Attempt >= 2 patched spike death |
| `meme` | `gta_wasted` | `6.928s` | Pause resume-inside-saw death |
| `meme` | `sad_violin` | `14.784s` | Global Choke Detector (`<= 90px` unlocked door) |
| `theme` | `sheru_money` | `12.499s` | Looping paywall / money trap music (`volume: 0.55`) |
| `theme` | `wedding_band` | `5.312s` | Sannata looping volume-linked band (`volume: 0.72`) |
| `theme` | `curb_credits` | `10.094s` | Uncut Shame Replay theme |
| `theme` | `win_gta` | `10.006s` | Uncut level clear theme (`deaths >= 2`) |
| `theme` | `alag_level` | `1.938s` | Uncut level clear theme (`deaths <= 1`) |
