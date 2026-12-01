<div align="center">

<img src="./assets/images/og-kalesh.png" alt="KALESH — Free Indian Rage-Bait Platformer" width="100%" />

<br />

# KALESH

**Trust Nobody. Read Everything. Regret Jumping.**

A 15-chamber **Indian Paper-Ink rage-bait puzzle platformer** built with pure Vanilla ES6 + HTML5 Canvas (`960×540` fixed `1/60s` deterministic physics), **44** normalized meme audio cues, Shame Replay ghost theater, and mobile-first responsive touch controls — with **zero build tools and zero runtime CDN dependencies**.

<p>
  <img src="https://img.shields.io/badge/Season%201-15%20Chambers-F2A33A?style=for-the-badge&labelColor=1E1D1A" alt="15 Chambers" />
  <img src="https://img.shields.io/badge/Stack-Vanilla%20ES6%20%2B%20Canvas-10B981?style=for-the-badge&labelColor=1E1D1A" alt="Vanilla ES6 + Canvas" />
  <img src="https://img.shields.io/badge/Audio-44%20Normalized%20MP3s-F04E36?style=for-the-badge&labelColor=1E1D1A" alt="44 Normalized MP3s" />
  <img src="https://img.shields.io/badge/Bots-46%20%2F%2046%20Deterministic-FFD60A?style=for-the-badge&labelColor=1E1D1A" alt="46 Deterministic Bots" />
</p>

[Features](#-signature-chaos--mechanics) • [All 15 Chambers](#-season-1-chambers-lvl-01--lvl-15) • [Controls](#-controls--accessibility) • [Play Locally](#-run-locally) • [Architecture](#-project-architecture) • [Deploy](#-deployment)

</div>

---

## 🎯 Why KALESH?

Most rage games just drop invisible spikes. **KALESH traps the browser UI, the volume slider, the pause button, your mobile screen orientation, the fine print, and your own muscle memory.** Every level subverts platformer expectations in classic **Tactile Paper-Ink Neobrutalism** (`#F2EEE4` drafting paper, heavy `#1E1D1A` ink borders, `#F2A33A` amber, `#F04E36` danger vermilion, and `#10B981` emerald exits).

---

## 🔥 Signature Chaos & Mechanics

| Feature | How It Works |
| --- | --- |
| **Audio-Synced Death Spotlight** | Dying triggers a `60ms` hit-stop, screen shake, `1.18x` comic camera zoom, and plays one of **44** `-14 LUFS` MP3 audio reactions (with a tactile `SKIP ⏭` button / `Space` shortcut on long cues). |
| **Shame Replay (`curb_credits`)** | Choking within `90px` of the exit or dying `3+` times triggers a playback of your most recent failed attempts as transparent ghost clones alongside your winning run. |
| **Live Rage Meter & Career Rank** | Escalates your hero's stress, angry eyebrows, steam puffs, and HUD blood-pressure vibe (`120/80 NORMAL` onward) plus tracks lifetime deaths (`FRESH BAKRA` upward) across sessions. |
| **Tactile Editorial Menu & Level Select** | Animated peeking Paper-Ink hero over the tilted `KALESH` stamp, rotating Hinglish roasts, **Easy Mode** option, **3-page Level Select** (`LVL 01–15` playable; Pages 2–3 reserved for upcoming seasons), and **Report Bug** modal. |
| **Dhaba Thermal Receipt Generator** | Clearing Season 1 unlocks a downloadable **PNG thermal receipt** (`kalesh-season1-receipt.png`) tallying your cleared chambers, career deaths, and worst trauma. |
| **Cross-Device Responsive Stage** | Locked 16:9 `960×540` canvas inside a `100dvh` / `visualViewport` shell with `safe-area-inset-*` support, portrait deck, **Auto / Outside / Overlay** landscape touch layouts, Left-Handed swap, and Reduced Motion mode. |
| **Offline-Safe Self-Hosted Assets** | Local `.woff2` fonts (`Space Grotesk`, `JetBrains Mono`), local `canvas-confetti`, relative `./` asset URLs, PWA `manifest.webmanifest`, and Web Audio synth fallback if muted or blocked. |

---

## 🗺 Season 1 Chambers (`LVL 01` – `LVL 15`)

Every chamber uses a deterministic `30 × 16.875` tile grid (`32px/tile`) compiled cleanly onto `960×540`. A progressive clue toggle (`H` / Clue Pill) unlocks after 3 deaths per chamber.

| Code | Title | Slug | Concept Tease |
| --- | --- | --- | --- |
| `LVL 01` | **Physics & Rage Calibration Sandbox** | `sandbox` | Calibration room — learn movement and spot the first betrayal early. |
| `LVL 02` | **Free Trial Ended** | `free_trial` | Easy warm-up jump... until your free platforming trial expires mid-run. |
| `LVL 03` | **Gaddari Korbe?** | `gaddari` | Even the exit door has trust issues. |
| `LVL 04` | **Itna Sannata Kyun Hai?** | `sannata` | Wedding band blaring at full volume — manage your audio slider to survive. |
| `LVL 05` | **Main Robot Nahi Hoon** | `robot` | Platforming under a hostile `reCAPTCHA: Select all squares with COWS` grid. |
| `LVL 06` | **3: Sharma Uncle** | `forward` | `FORWARD TO 5 CONTACTS IN 12s OR 7 YEARS BAD LUCK 🙏` |
| `LVL 07` | **Auto-Rotate Lock Hai** | `rotate` | The door is sideways on the ceiling — rotate gravity carefully (`R` / button). |
| `LVL 08` | **Pause Allowed. Bunty Not.** | `pause` | Freezing badged hazards works (`P`)... except when Bunty refuses to pause. |
| `LVL 09` | **READ THE FINE PRINT** | `fine_print` | Read Section 4.2 before leaping — yes, there is a hidden clause. |
| `LVL 10` | **BASS KA BADLA** | `bass_badla` | Crank or dial the bass EQ just right to ride the soundwaves safely. |
| `LVL 11` | **OFFICE HOURS** | `office_hours` | Clock in on exact corporate time — neither early nor late. |
| `LVL 12` | **RAGE QUIT?** | `rage_quit` | A suspiciously simple jump disrupted by draggable OS popup windows. |
| `LVL 13` | **SAY CHEESE, GENIUS** | `say_cheese` | Dodge live CCTV sweep cones — jumping at the wrong time gets you framed. |
| `LVL 14` | **Sharma Ji Ka Beta** | `sharma_ji` | Let the golden topper flex across rigged pads until his own ego becomes your bridge. |
| `LVL 15` | **INTERVAL BLOCK: DARWAZA MAHARAJ** | `bhag_darwaza` | **3-Phase Season 1 Finale Boss** under a live **45.0s** countdown: Chappal Spears, Mirage Clones + Lightning, Golden Front/Top Shield, Floor Shockwave Echoes, and an unmarked Paper-Tear Flank. |

---

## 🎮 Controls & Accessibility

| Input | Desktop | Mobile / Touch |
| --- | --- | --- |
| **Move Left / Right** | `A` / `D` or `←` / `→` | On-screen `◀` / `▶` buttons |
| **Jump (Variable Height)** | `W` / `↑` / `Space` *(hold for high arc)* | On-screen `JUMP` button |
| **Skip Long Death Audio** | `Space` *(after 0.65s)* | Tap `SKIP ⏭` pill |
| **Quick Restart** | `R` | Top HUD `↺` button |
| **Mute / Unmute Audio** | `M` | HUD / Menu `🔊` button |
| **Clue Hint** | `H` *(unlocks after 3 deaths)* | HUD `CLUE` pill |
| **Debug Tile Grid Overlay** | `F3` | — |
| **Touch Customization** | — | **⚙️ Settings:** `AUTO` / `OUTSIDE` / `OVERLAY`, Left-Handed swap, Reduced Motion |

> Progress persists locally via `kalesh_save_v1` and preferences via `kalesh_settings_v1`.

---

## 🚀 Run Locally

Zero npm install or bundler required — any static HTTP server works (ES6 modules require HTTP rather than `file://`).

```bash
# 1. Clone the repository
git clone https://github.com/I-am-Shashank-Shukla/KALESH-TheGame.git
cd KALESH-TheGame

# 2. Serve with Python (or any static file server)
python -m http.server 8000
```

Then open **http://localhost:8000** in your browser.

---

## 🧪 Automated QA & Regression Bots

KALESH exposes a built-in headless deterministic bot harness (`window.__bots`) in [`js/utils/bots.js`](js/utils/bots.js) covering all 15 chambers (**46 total bots**: win routes, trap deaths, UI interactions, boss phases, and timeout/shield checks):

- List all registered bots in browser DevTools console:
  ```js
  window.__bots.list()
  ```
- Run a specific level bot deterministically at 60Hz:
  ```js
  await window.__bots.run('bhag_darwaza', 'winBot')
  ```
- Toggle the tile coordinate & entity state overlay anytime during gameplay with **`F3`**.

---

## 📁 Project Architecture

```text
KALESH-TheGame/
├── index.html                  # Semantic Paper-Ink shell, SEO/OG tags, HUD, menus, modals
├── manifest.webmanifest        # PWA install metadata (standalone, icons, en-IN)
├── site.config.json            # Single-source domain/OG URL config for production deploy
├── css/
│   ├── fonts.css               # Local @font-face declarations (Space Grotesk + JetBrains Mono)
│   └── style.css               # Paper-Ink Neobrutalist styling & responsive mobile/desktop decks
├── js/
│   ├── main.js                 # Entry point, fixed-timestep rAF loop & tab-visibility handling
│   ├── config.js               # 960x540 world, 60Hz physics/timing constants, 44 SOUND_KEYS
│   ├── input.js                # Keyboard, multi-touch pointers & pointer-to-canvas coordinate map
│   ├── audio.js                # 3-channel audio engine (sfx/meme/theme) + Web Audio fallback
│   ├── physics.js              # Deterministic kinematics, coyote time, jump buffer, moving platforms
│   ├── player.js               # Procedural inked hero, Rage Meter expressions & death shatter VFX
│   ├── renderer.js             # HiDPI DPR-capped renderer, camera spotlight zoom & Shame Replay
│   ├── storage.js              # kalesh_save_v1 & kalesh_settings_v1 persistence helpers
│   ├── ui.js                   # Main Menu, 3-page Level Select, Settings, Receipt PNG & share/roasts
│   ├── vendor/                 # Self-hosted canvas-confetti bundle
│   ├── utils/
│   │   ├── tiles.js            # 30 x 16.875 tile-to-pixel conversion helpers
│   │   ├── timers.js           # Deterministic frame-counted TimerRegistry
│   │   └── bots.js             # 46 automated deterministic QA regression bots
│   └── levels/                 # levelManager.js + 15 modular level scripts (LVL 01–15)
├── assets/
│   ├── fonts/                  # Local woff2 fonts (Space Grotesk 700–900, JetBrains Mono 600–800)
│   ├── images/                 # App icons (32, 180, 192, 512, maskable-512) & 1200x630 og-kalesh.png
│   └── sounds/                 # 44 zero-cut -14 LUFS normalized MP3s
├── docs/
│   └── ENGINE_NOTES.md         # Engineering notes & level architecture details
├── DEV_RULES.md                # Contributor contract & strict physics/coordinate rules
└── scripts/                    # Audio normalization & OG artwork generation utilities
```

---

## 🌐 Deployment

All runtime URLs inside [`index.html`](index.html), [`css/fonts.css`](css/fonts.css), and [`manifest.webmanifest`](manifest.webmanifest) are relative (`./`), so the exact same directory deploys cleanly on:

- **GitHub Pages** (root domain or `/<repo>/` subpath)
- **Cloudflare Pages** (set build output directly to `.` with no build step)
- **itch.io** HTML5 zip upload

> Before going live on a custom domain, swap `https://kalesh.example.com` in [`site.config.json`](site.config.json), [`index.html`](index.html), [`sitemap.xml`](sitemap.xml), [`robots.txt`](robots.txt), and [`llms.txt`](llms.txt) with your production URL so OpenGraph previews (`og-kalesh.png`) resolve over HTTPS.
