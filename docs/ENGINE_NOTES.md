# ENGINE_NOTES.md — KALESH Engine Architecture Snapshot

Architectural snapshot of `c:\Troll_game` (`KALESH — Trust Nobody`).

---

## (a) Current File Map & Registered Levels

### Workspace File Map
- `index.html` — Semantic shell (Space Grotesk / JetBrains Mono fonts, `canvas-confetti` CDN, `#top-hud`, `#level-drawer`, `#stage-wrapper`, `960x540` `#game-canvas`, `#ui-trap-layer`, `#shame-badge`, `#clear-banner`, `#touch-controls`).
- `css/style.css` — Tactile Paper-Ink Neobrutalist theme (`#F7F5EE` paper, `#141414` 3px borders, `4px 4px 0 #141414` shadows, responsive `100dvh` stage scaling, Paywall container queries, mobile touch buttons).
- `DEV_RULES.md` — Strict 3-step engineering discipline, level contract, **Audio-First Comedy Law**, and 27 registered MP3 durations.
- `scripts/process_audio.py` — Zero-cut FFmpeg normalizer extracting `troll_sound.zip` → `assets/sounds/*.mp3`.
- `assets/sounds/` — 27 zero-cut stereo 44.1 kHz MP3 files + `README.txt`.
- `js/config.js` — Logical canvas size, `FIXED_DT`, `PHYSICS`, `TIMING`, `REPLAY_LIMITS`, `COLORS`, `GAME_STATE`, `SOUND_KEYS` (27 keys), and `AUDIO_DURATION_ESTIMATES`.
- `js/input.js` — Keyboard (`WASD`, Arrows, `Space`, `R`, `M`), multi-touch pointer buttons, stage click callbacks, `inputDelayMs` queue, and `jumpLocked` input gating (`lockedJumpJustPressed`).
- `js/audio.js` — 3-channel Web Audio engine (`sfx`, `meme`, `theme`) with preload-on-unlock, `getDuration(key)`, `getActiveRemaining()`, `attachOnEnded()`, tokenized `onEnded` callbacks, and Web Audio synth fallback.
- `js/physics.js` — Fixed 60 Hz kinematics, coyote time, jump buffer, variable jump cut, axis-separated AABB resolution, moving-platform `(dx, dy)` carry, 20% shrunk forgiving hazard boxes, and entity/trigger evaluators.
- `js/player.js` — Procedural ink hero, squash/stretch, eye tracking & hazard panic `(O_O)`, Live Rage Meter (color ramp + tilted eyebrows + steam puffs at rage ≥ 3), shatter shards, and furious knocked-out Death Spotlight pose.
- `js/renderer.js` — HiDPI canvas renderer (`dpr <= 2.5`), drafting grid, shake, `1.18x` Comedy Death Spotlight zoom + vignette + Choke grayscale filter, viewport-clamped speech bubbles, `Press R to skip` pill, and Shame Replay ghost rendering.
- `js/ui.js` — Top HUD (`hud-level-code`, `hud-narrator-text`, `hud-death-count`), Level Select drawer, Clear Banner, and `#ui-trap-layer` (`spawnTrapPopup`, `mountTrapElement`, `removeTrap`, `clearTraps`).
- `js/main.js` — Entry point (`bootstrap()`) wiring `AudioManager`, `InputManager`, `Renderer`, `UIManager`, `LevelManager`, and fixed-timestep `requestAnimationFrame` loop.
- `js/levels/levelManager.js` — Level registry, state machine (`PLAYING`, `HIT_STOP`, `RESPAWNING`, `SHAME_REPLAY`, `LEVEL_CLEAR`), Rage-Streak Ladder (`#3`, `#5`, `#8`), Choke Detector (`<= 90px`), Audio-Synced Death Spotlight, and audio-synced Shame Replay / Clear auto-advance.
- `js/levels/level0_sandbox.js` — Calibration sandbox (`id: 0`, `LVL 00`).
- `js/levels/level1_free_trial.js` — Full-screen Paywall level (`id: 1`, `LVL 01`).
- `js/levels/level2_gaddari.js` — Companion `BRO` betrayal & stomp level (`id: 2`, `LVL 02`).

### Existing Registered Levels (`js/main.js` → `levelManager.registerLevels([...])`)
| Slot Index | `id` | `code` | `name` | Module |
| ---: | ---: | --- | --- | --- |
| `0` | `0` | `LVL 00` | Physics & Rage Calibration Sandbox | `js/levels/level0_sandbox.js` |
| `1` | `1` | `LVL 01` | Free Trial Ended | `js/levels/level1_free_trial.js` |
| `2` | `2` | `LVL 02` | Gaddari Korbe? | `js/levels/level2_gaddari.js` |

*(No slug field or `LEVEL_SLOT_MAP` exists yet; registration is positional array order.)*

---

## (b) Current Engine Physics Constants (`js/config.js` & `js/physics.js`)

Using `1 tile = 32 px` across the `960 x 540` logical canvas (`30 x 16.875` tiles):

| Constant / Metric | Raw Engine Value | Tile Equivalent (`32px = 1 tile`) | Notes / Source |
| --- | --- | --- | --- |
| Canvas dimensions | `960 x 540 px` | `30.0 x 16.875 tiles` | `LOGICAL_WIDTH`, `LOGICAL_HEIGHT` |
| Timestep (`FIXED_DT`) | `1/60 s` (`16.67 ms`) | — | `MAX_FRAME_DT = 0.05 s` |
| Player hitbox | `28 x 34 px` | `0.875 x 1.0625 tiles` | `PHYSICS.PLAYER_WIDTH`, `PLAYER_HEIGHT` |
| Standard Floor Top `y` | `y = 440 px` (`LVL 01/02`) | `100 px` (`3.125 tiles`) up from `y = 540` | `LVL 00` uses `y = 430` start ledge |
| Max run speed | `315 px/s` | `9.84375 tiles/s` (~`9.84 tiles/s`) | `PHYSICS.MAX_RUN_SPEED` |
| Ground accel / decel | `3400` / `3800 px/s²` | `106.25` / `118.75 tiles/s²` | Reaches top speed in `~0.093s` (`~6` frames) |
| Air accel / decel | `2200` / `1100 px/s²` | `68.75` / `34.375 tiles/s²` | `PHYSICS.MOVE_ACCEL_AIR`, `MOVE_DECEL_AIR` |
| Gravity / Max Fall | `1950 px/s²` / `980 px/s` | `60.94 tiles/s²` / `30.625 tiles/s` | `PHYSICS.GRAVITY`, `MAX_FALL_SPEED` |
| Jump initial velocity | `-675 px/s` | `-21.09375 tiles/s` | `PHYSICS.JUMP_VELOCITY` |
| Full jump apex height | `v² / 2g = 116.83 px` | `3.651 tiles` (~`3.65 tiles`) | Time to apex: `0.346 s` (`~21` frames) |
| Flat jump airtime | `2 * 0.346 = 0.692 s` | — | ~`41.5` frames |
| Max flat jump distance | `315 * 0.692 = 218.1 px` | `6.815 tiles` (~`6.82 tiles`) | From standstill/full run before coyote off ledge |
| Variable jump cut | `vy *= 0.46` on release | Min tap apex `~25 px` (`~0.78 tiles`) | `PHYSICS.JUMP_CUT_MULTIPLIER` |
| Coyote time | `0.09 s` (`90 ms`) | `+0.89 tiles` grace at max run | `PHYSICS.COYOTE_TIME_S` (~5.4 frames) |
| Jump buffer | `0.10 s` (`100 ms`) | — | `PHYSICS.JUMP_BUFFER_S` (6 frames) |
| Hazard hitbox shrink | `0.20` (`20%`) | — | `getForgivingHazardBox` (upward spikes anchor bottom) |
| Pitfall boundary | `y > 568 px` | `LOGICAL_HEIGHT + 28` | Triggers `fellOut` (`faaah`) |

---

## (c) Existing APIs to REUSE (Do Not Rebuild)

- **`LevelManager` (`js/levels/levelManager.js`):**
  - Core lifecycle & state machine: `registerLevels`, `load`, `reset`, `update`, `render`, `handleRestartInput`, `triggerDeath`, `triggerWin`.
  - `_buildLevelApi()` facade: `player`, `input`, `audio`, `ui`, `renderer`, `deaths` getter, `setNarrator`, `triggerDeath`, `triggerWin`, `getElapsed`, `getDeaths`.
  - Global comedy mechanics: Rage-Streak Ladder (`#3 eh_frustrated`, `#5 dukh_khatam`, `#8 khatam_tata`), Choke Detector (`<= 90px` unlocked door → `sad_violin` + grayscale + `0.45x` particle slow-mo), Audio-Synced Death Spotlight (`>= 0.45s`, `1.0s` muted, `> 4.5s` skippable with `R` after `2.5s` while preserving `deaths` & ghosts), and Audio-Synced Shame Replay (`curb_credits`) + clear auto-advance (`alag_level` / `win_gta`).
- **`AudioManager` (`js/audio.js`):**
  - 3-channel routing (`sfx`, `meme`, `theme`), `preloadAll()` on first user gesture, `play(key, { channel, loop, volume, onEnded })`, `getDuration(key)`, `getActiveRemaining()`, `attachOnEnded()`, `isPlaying()`, `stopChannel()`, `stopMeme()`, `stopTheme()`, `stopAll()`, `setMuted()`, `toggleMute()`.
- **`UIManager` (`js/ui.js`):**
  - `setLevelCode`, `setDeaths`, `setNarrator`, `setMutedState`, `setShameReplayVisible`, `showClearBanner` / `hideClearBanner`, `setHudMode({ detached, flipped, hidden, narratorText })`, and `#ui-trap-layer` (`spawnTrapPopup`, `mountTrapElement`, `removeTrap`, `clearTraps`).
- **`Renderer` (`js/renderer.js`) & `Player` (`js/player.js`):**
  - Paper-ink drafting grid, moving-platform rail + bolt rendering, forgiving spike paths, exit door arch, `showRoastBubble` / `clearRoastBubble`, `triggerShake`, `setDeathSpotlight`, `setSkipPrompt`, `resetCameraInstant`, and `Player.drawCharacter`.
- **`InputManager` (`js/input.js`):**
  - `onFirstGesture`, `onStageClick`, `setInputDelay`, `setJumpLocked` (with `lockedJumpJustPressed`), `clearAll`, `getStageCoordinates`.

---

## (d) Phase 1 Gaps List & Level 2 Clue Hook Strategy

### Phase 1 Gap Analysis (1.1 – 1.10)
| Item | Status | Gap Details |
| --- | --- | --- |
| **1.1** `LEVEL_SLOT_MAP` + stubs | **MISSING** | `levelManager` has no slug mapping or ordered `LEVEL_SLOT_MAP`; no stubs exist for `sannata`, `robot`, `forward`, `rotate`, `pause`. |
| **1.2** `js/utils/tiles.js` | **MISSING** | `js/utils/` does not exist; Levels 0–2 use raw pixel coordinates. |
| **1.3** 1-based `ctx.attempt` | **MISSING** | Only 0-based `deaths` is exposed on `api`. Needs `attempt = deaths + 1`. |
| **1.4** Adapter Level `ctx` | **MISSING** | Modular hooks `init(ctx)`, `update(ctx, dt)`, `draw(ctx)`, `onDeath(ctx, reason)`, `onRespawn(ctx)`, `dispose()` with `hero`, `world`, `hud`, `narrator`, `audio`, `timers`, `tiles`, `attempt` are absent; adapter needed alongside legacy `onLoad`/`onReset`/`onUpdate`/`onRender` compatibility. |
| **1.5** Interactive HUD Widgets | **PARTIAL** | `#ui-trap-layer` + `spawnTrapPopup` / `mountTrapElement` exist in `ui.js`, but reusable Paper-Ink `button`, `slider`, `toggle`, and `bar` widgets with unified mouse/touch + non-blocking keyboard alias binding & auto-cleanup are missing. |
| **1.6** Unified Facade Wrappers + `[AUDIO WISHLIST]` | **PARTIAL** | `ui.setNarrator`, `renderer.showRoastBubble`, and `audio.play` exist, but `ctx.narrator.say(text, ms)` (timed restore), `ctx.narrator.roast(text)`, `ctx.audio.sfx(tag)` are absent, AND `audio.js` currently drops unregistered sound keys silently instead of playing synth fallback + logging a once-per-key `console.warn('[AUDIO WISHLIST] Missing optional MP3: assets/sounds/<tag>.mp3')`. |
| **1.7** Frame-Counted `js/utils/timers.js` | **MISSING** | No deterministic `after(frames, fn)`, `every(frames, fn)`, `sequence(steps)` stepped in `FIXED_DT` and auto-cleared on respawn/dispose. |
| **1.8** Debug Overlay (`F3`) | **MISSING** | No `F3` shortcut in `input.js` and no tile-grid / hitbox / trigger / attempt / timer overlay in `renderer.js`. |
| **1.9** Bot Test Harness (`js/utils/bots.js`) | **MISSING** | No `window.__bots.run(slug, botName)` runner exists in-browser; only external CDP scripts exist in scratch. |
| **1.10** Reusable Clue System + Level 2 Hook | **MISSING** | No `clue` descriptor handling, no `CLUE? 🤡 (H)` HUD button, no `H` keyboard shortcut, no Hinglish hint pill, and no `clueRevealed` / `↓ STOMP` visual assist in `level2_gaddari.js`. |

### Cleanest Non-Invasive Clue Hook in `js/levels/level2_gaddari.js`
1. **Descriptor Config (`level2Gaddari` around line 821):** Add optional `clue` property:
   ```js
   clue: {
     afterDeaths: 3,
     buttonLabel: 'CLUE? 🤡',
     text: 'Bhai bhaichara chhod... BRO ke sar pe kood ja (Mario style) jab wo aankh laal kare! 👟',
     sound: 'kuchh_to_gadbad',
   }
   ```
   Handled centrally by `levelManager.js` + `ui.js` (appears on respawn into Attempt #4+ after Death #3 finishes; `H` or click triggers `kuchh_to_gadbad` on `meme` channel and renders a non-blocking Paper-Ink Hinglish pill; cleans up on level switch/clear).
2. **Visual Assist Hook in `_render(ctx, api)` (right after `_drawBRO(ctx, s, elapsed)` around line 788):**
   Expose `api.isClueRevealed()` (boolean from `LevelManager`). When `true` and `s.broState` is `BS.WAITING`, `BS.RIDING`, or `BS.TELEGRAPH`, draw a cheeks-y bobbing Paper-Ink yellow pointer pill **`↓ STOMP`** positioned cleanly above `BRO` (`s.broX + BRO_W * 0.5`, above his floating heart / `!` badge) without touching `BRO` state transitions, ferry movement, hitboxes, or audio timing.

---

### Level `"forward"` Stair Jump Physics Verification (`js/levels/level_forward.js`)
- Step increment adjusted from `1.6 * k` to **`1.45 * k`** (`1.45, 2.90, 4.35, 5.80, 7.25` tiles); Right Wall (`x = 24.5..26`) joins flush with Slot 5 at **`7.25` tiles**.
- **Why `1.6 * k` failed continuous running takeoff:** Although `3.651t` apex clears `+3.2t`, reaching `+3.2t` takes `t1 = 0.2245s` (`2.21` tiles at `315 px/s`), so a player running into the right half of Slot 2 (`x = 17.5..18.5`) hits Slot 4's vertical face (`x = 20.5`) at `t <= 0.21s` before rising `+3.2t`.
- **Verified `1.45 * k` window:** Slot 2 (`2.90t`) -> Slot 4 (`5.80t`) rise is `+2.90 tiles (92.8 px)` (`+0.751t / +24.0 px` headroom below `3.651t` apex). Height `>= +2.90t` spans `t in [0.189s, 0.503s]` (`0.314s` landing window), clearing cleanly across Slot 3 onto Slot 4 (`x = 20.5..22.5, yUp = 5.80`) from both continuous run (`x = 17.3..17.75`) and standing takeoff (`x = 17.3..18.2`).

---

### Level `"fine_print"` Typographic Platform Physics Verification (`js/levels/level_fine_print.js`)
- Registered at `LEVEL_SLOT_MAP.fine_print = 8` (`LVL 08`: `"READ THE FINE PRINT"`).
- **Verified Tile Coordinates (within `±0.6875` tiles of base spec to eliminate `jx = 7.5` overshoot dead-spot):**
  - **Starting Floor:** `x = 0 .. 9.375` (`top = 0`, Hero Spawn at `x = 2.5`).
  - **Word Platform 1 (`"BUT"`):** `x = 10.0 .. 13.50` (`width = 3.50` tiles, `+0.6875t` right-edge widening from `12.8125`), `top = 2.1875` tiles above floor, slab thickness `0.7` tiles.
  - **Word Platform 2 (`"ALSO"`):** `x = 14.75 .. 17.875` (`width = 3.125` tiles, shifted `+0.6875t` keeping the exact `1.25t` hop gap from `"BUT"`), `top = 2.1875` tiles above floor, slab thickness `0.7` tiles.
  - **Destination Floor:** `x = 19.125 .. 30.0` (shifted `+0.6875t` keeping the `1.25t` gap after `"ALSO"`, Exit Door at `x = 28.125`, `2.0t` tall).
- **4-Trajectory Deterministic Backtest Results (`FIXED_DT = 1/60s`):**
  1. Direct jump from Starting Floor edge / coyote max (`x <= 10.1`): reaches `<= 17.43t < 19.125t` -> **cannot cross pit directly**.
  2. Early takeoff (`x = 6.8 .. 8.6`, e.g. `x = 7.8`) -> lands cleanly on `"BUT"` with zero dead spots.
  3. Greedy jump (`x ≈ 8.8 .. 9.2`, before `9.375` bait) and late coyote jump (`x ≈ 9.5 .. 9.9`, after `x >= 9.375` bait) -> **both miss `"BUT"` and pit** (`die:ignored_fine_print` / `die:believed_narrator`).
  4. `~50ms` (`3`-frame) short hop from `"BUT"` (`x = 11.2`) crosses the `1.25t` gap onto `"ALSO"`; full jump from `"ALSO"` lands on Destination Floor (`x ≈ 24.25 >= 19.125`).

---

### Level `"bass_badla"` Subwoofer Elevator Physics Verification (`js/levels/level_bass_badla.js`)
- Registered at `LEVEL_SLOT_MAP.bass_badla = 9` (`LVL 09`: `"BASS KA BADLA"`).
- **Verified Tile Coordinates (`liftHeight` bumped from `3.4375t` -> `6.0t` because `maxApex = 3.651t >= 3.1t`):**
  - **Starting Floor:** `x = 0 .. 9.375` (`top = 0`, Hero Spawn at `x = 2.5`).
  - **Speaker Elevator (`bass-speaker`):** `x = 9.375 .. 15.625` (`width = 6.25t`, solid housing shaft extends to canvas bottom `544px` to prevent under-clipping, initial top `y = 0`).
  - **Open Pit Gap:** `x = 15.625 .. 20.3125` (`4.6875t` wide).
  - **Destination Platform:** `x = 20.3125 .. 30.0`, top surface **`liftHeight = 6.0` tiles (`192 px`)** above floor; Exit Door at `x = 28.125` (`2.0t` tall).
- **Deterministic Reachability & 5-Band Verification (`FIXED_DT = 1/60s`):**
  1. At **`0–20%` (`0.0t`)** and **`21–34%` (`35% * 6.0t = 2.10t`)**, even maximum coyote jumps reach `<= 5.75t < 6.0t` vertical / `19.49t < 20.3125t` -> **strictly unreachable**.
  2. At **`35–45%` (`40%`)**, speaker rises (`easeOutCubic`, `0.55s` = `33 frames`) to `6.0t` with zero-slip carry; jumping from `x = 13.7..15.4t` lands cleanly on Destination (`x = 20.43..22.13t >= 20.3125t`).
  3. **`46–59%` (Overdrive):** Deterministic `Math.sin` wobble (`0.16*L .. 0.36*L`, `⚠ UNSTABLE`), unreachable to Destination.
  4. **`60–100%` (Overload):** `180ms` (`11 frames`) red telegraph at `heroCenterTileX >= 10.625` -> 3 expanding bass rings + backwards knockback + `vine_boom` (`die:bass_blast`), independent of global Master Mute.

---

### Level `"office_hours"` Corporate Turnstile Timing Calibration (`js/levels/level_office_hours.js`)
- Registered at `LEVEL_SLOT_MAP.office_hours = 10` (`LVL 10`: `"OFFICE HOURS"`).
- **Calibrated Run Geometry & Exact Schedule (`FIXED_DT = 1/60s`, `MAX_RUN_SPEED = 315 px/s = 9.84375t/s`):**
  - **Solid Floor:** `x = 0 .. 30.0`, Hero Spawn at `x = 2.5`, Exit Door at `x = 28.125` (`2.0t` tall).
  - **Turnstile Gate (`office-turnstile-gate`):** `turnstileX = 25.0 .. 25.4` (full-height security barrier while closed).
  - **`T_run`:** **`2.25s` (`135 frames`)** = exact `9 × 0.25s` running strides from `x = 2.5` to `frontX >= 25.0`.
  - **`T_open`:** `T_run + 0.25s` = **`2.50s` (`150 frames`)** = `10 × 0.25s` beat timing notches (`#1` highlighted `[1 BEAT]` pause).
  - **`T_close`:** `T_open + 0.75s` = **`3.25s` (`195 frames`)** -> permanently closed (`CLOSED — COME TOMORROW`).
  - **Verified Invariants:** Wait `0.00s` -> arrives at `2.25s` (`die:too_early`, `bonk`); Wait until green (`2.50s`) -> arrives at `4.75s` (`die:too_late`, `captcha_fail`); Wait `0.30s` (`0.25s..0.82s` window) -> passes open turnstile cleanly in `[2.50s, 3.25s)` and exits in `~2.9s`.

---

### Level `"rage_quit"` In-Canvas OS Dialog Bridge Verification (`js/levels/level_rage_quit.js`)
- Registered at `LEVEL_SLOT_MAP.rage_quit = 11` (`LVL 11`: `"RAGE QUIT?"`).
- **Geometry (`30 × 16.875` tiles):** Starting Floor `0..9.375` (`spawn = 2.5`), Pit Gap `9.375..20.625` (`11.25t = 360px` wide; max direct coyote reach `18.69t < 20.625t`), Destination Floor `20.625..30.0`, Exit Door `28.125`.
- **Draggable OS Window:** Appears when `heroCenterTileX >= 6.875` at `(9.375, top = 9.6875t)`, size `11.25t × 3.125t` (`360 × 100 px`), title bar (`0.85t`) draggable via canvas pointer events without pausing simulation.
- **Bridge Landing Backtest (`FIXED_DT = 1/60s`):** When dragged to `(9.375, top = 0 .. 2.1875t)`, takeoffs `jx = 6.5..8.5` land cleanly atop dialog (`x = 11.97..15.25t`) and walk directly across onto Destination Floor (`>= 20.625t`). All canvas pointer listeners cleanly removed on `dispose()`.

---

### Level `"say_cheese"` Variable-Jump & CCTV Calibration (`js/levels/level_say_cheese.js`)
- Registered as final chamber at `LEVEL_SLOT_MAP.say_cheese = 12` (`LVL 12`: `"SAY CHEESE, GENIUS"`).
- **Geometry (`30 × 16.875` tiles):** Starting Floor `0..9.375` (`spawn = 6.5`), Pit Gap `9.375..14.125` (`4.75t = 152 px` wide), Destination Floor `14.125..30.0`, Exit Door `28.125`.
- **Calibrated Variable-Jump Curves (Takeoff `x ≈ 9.15t` @ `315 px/s`):**
  - **Micro-Tap (`2–3f` = `33–50ms`):** `headTop = 72.8..80.4 px`, max reach `<= 14.01t < 14.125t` -> pits safely below sensor (`die:short_tap`, `sad_violin`).
  - **Golden Medium Hop (`4–7f` = `67–117ms`, `50ms` wide):** `headTop = 87.7..106.8 px < 115 px`, reaches `13.51..14.16t` -> clears underneath laser & lands cleanly on Destination Floor.
  - **Full Jump (`>= 10f` / continuous):** `headTop = 122.0..145.3 px` -> overlaps CCTV laser (`x = 10.3..13.5`, `3.6..5.9t up = 115.2..188.8 px`, stencil `"MAX SUBJECT HEIGHT: 115 PX"`) at `x ≈ 10.88t`, freezing `vx = 0` for `400ms` (`24f`) -> drops into pit (`die:caught_on_camera`, `rajpal_shock`).
- **Campaign Finale:** After clearing `"say_cheese"` (and Shame Replay if deaths > 0), displays **KALESH — CAMPAIGN COMPLETE** listing all 13 completed chambers, `"Well, that was unnecessarily difficult."`, and `REPLAY KALESH` button returning cleanly to Level 0.

---

### Level `"sharma_ji"` Deterministic NPC & Banner Bridge (`js/levels/level_sharma_ji.js`)
- Registered at `LEVEL_SLOT_MAP.sharma_ji = 13` (`LVL 13`: `"Sharma Ji Ka Beta"`).
- **Geometry (`30 × 16.875` tiles):** Starting Floor `0..8.0` (`spawn = 2.0`), Pit `8.0..22.0` (`14.0t`), Rigged Pads (`9.5..11.5`, `13.5..15.5`, `17.5..19.5`, `top = 0.8t`, `thick = 0.6t`), Destination Floor `22.0..30.0`, Exit Door `28.5`.
- **Deterministic Timeline (`60Hz`):**
  - `t = 0.0..3.0s` (`0..180f`): Golden Sharma Ji NPC (`x = 4.5 -> 24.5`) hops cleanly across `Pad 1` (`0.80s`), `Pad 2` (`1.50s`), `Pad 3` (`2.20s`), turning each pad Danger Vermilion upon exit (`0.90s`, `1.60s`, `2.30s`; stepping onto any rigged pad -> `die:copied_sharma`, `emotional_damage`).
  - `t = 3.0s`: Sharma Ji arrives at `x = 24.5` (`abhi_maza`, `"99.9%! Tumse na ho payega."`).
  - `t = 3.8..4.2s`: Red ropes snap (`record_scratch`), `"99.9% TOPPER"` honour board slams down (`vine_boom`) across `8.0..22.0` at `y = 0` (`sharma-banner-bridge`), crushing all 3 rigged pads safely beneath.
  - **Head-Stomp vs Front Shove (`x = 24.5`, `w = 1.0t`, `h = 1.6t`):** Stomping head (`jx ≈ 22.8, 4f` hop -> `feet = 386.5 <= 388.8`) flattens Sharma Ji permanently (`bonk`, `"Tera 99.9% flat ho gaya!"`, `"Finally, mental peace."`); front/mid-run touch shoves hero back (`die:sharma_shove`, `shakal_dekhi`).
