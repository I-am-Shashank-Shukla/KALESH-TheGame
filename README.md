<div align="center">

<img src="./assets/images/og-cover.png" alt="KALESH — Free Paper-Ink Rage-Bait Platformer" width="100%" />

<br />

# KALESH

**Trust Nobody. Read Everything. Regret Jumping.**

A 26-level **Indian Paper-Ink rage-bait puzzle platformer** built with pure Vanilla ES6 + HTML5 Canvas (`960×540` fixed `60Hz` deterministic simulation), **106** automated Playwright QA bots, live in-browser **Deterministic AI Bot Replay**, dual Portrait/Landscape mobile ergonomics, procedural Web Audio + normalized MP3 sound design, and **zero runtime dependencies**.

### 👉 [**PLAY LIVE: https://kalesh-thegame.pages.dev/**](https://kalesh-thegame.pages.dev/)

<p>
  <img src="https://img.shields.io/badge/Levels-26%20Stages%20(Ch%201%20%2B%20Ch%202)-F2A33A?style=for-the-badge&labelColor=1E1D1A" alt="26 Levels" />
  <img src="https://img.shields.io/badge/Stack-Vanilla%20ES6%20%2B%20Canvas-10B981?style=for-the-badge&labelColor=1E1D1A" alt="Vanilla ES6 + Canvas" />
  <img src="https://img.shields.io/badge/Runtime%20Deps-0%20Packages-38BDF8?style=for-the-badge&labelColor=1E1D1A" alt="Zero Runtime Dependencies" />
  <img src="https://img.shields.io/badge/QA%20Automation-106%20Deterministic%20Bots-FFD60A?style=for-the-badge&labelColor=1E1D1A" alt="106 Deterministic Bots" />
</p>

[Key Metrics](#-key-metrics) • [Architecture & Systems](#-architecture--systems) • [Live AI Bot Demo](#-interactive-ai-bot-demo-mode) • [AI-Assisted Workflow](#-ai-assisted-engineering-workflow) • [Level Roster](#-level-roster-lvl-01--lvl-26) • [Run & Verify Locally](#-local-setup--qa-verification)

</div>

---

## 📊 Key Metrics

| Metric | Verified Value | Notes |
| --- | --- | --- |
| **Runtime Dependencies** | **0** | Pure Vanilla ES6 Modules + Browser Canvas / Web Audio APIs (no React, no Phaser, no bundler required) |
| **Simulation Loop** | **`60Hz` Fixed Timestep (`1/60s`)** | Decoupled accumulator + capped `MAX_FRAME_DT = 0.05` & deterministic `TimerRegistry` |
| **Content Scope** | **26 Levels** (`Ch 1: 01–15`, `Ch 2: 16–26`) | 25 handcrafted chambers + `LVL 21` Chapter 2 intermission preview stub across 3 visual eras |
| **Automated QA Suite** | **106 Deterministic Bots & System Tests** | Every clear route (`winBot`), trap failure (`failBot`), audio check, and engine system verified in headless Chromium |
| **Static Bundle Weight** | **~5.18 MB total (`~3.91 MB` assets)** | Compressed WebP comic panels + PNG icons (`647.3 KB`), self-hosted `.woff2` fonts (`104.6 KB`), 55 Mono MP3 cues (`~3.18 MB`), plus Web Audio synths |
| **Copyright Compliance** | **100% Clean Audio & Visuals** | Procedural Web Audio comic stings + royalty-free MP3 SFX for portal distribution |

---

## 🧠 Architecture & Systems

KALESH is structured cleanly as decoupled systems around a deterministic physics core so levels never mutate global physics constants or leak per-frame GC allocations:

| System / Module | Responsibility | Key Implementation Details |
| --- | --- | --- |
| **Fixed-Timestep Sim & Physics** | [`js/main.js`](js/main.js), [`js/physics.js`](js/physics.js), [`js/config.js`](js/config.js) | `60Hz` (`FIXED_DT = 1/60`) accumulator loop, coyote time (`90ms`), jump buffer (`100ms`), forgiving hazard shrink ratio (`20%`), moving platform carry deltas. |
| **Tile-Grid Coordinate Engine** | [`js/utils/tiles.js`](js/utils/tiles.js), [`js/utils/timers.js`](js/utils/timers.js) | `30 × 16.875` logical tile grid (`32px/tile`) mapping cleanly onto `960×540` canvas with upward floor-relative placement and tick-accurate `TimerRegistry`. |
| **Portrait / Landscape Renderer** | [`js/renderer.js`](js/renderer.js), [`js/ui.js`](js/ui.js), [`css/style.css`](css/style.css) | HiDPI DPR-capped rendering; seamless switching between **Game-Boy Portrait Handheld Deck** (`◀ ▶` slide-dpad + `JUMP`, zero canvas occlusion) and fullscreen Landscape touch controls. |
| **Multi-Era Theme Director** | [`js/systems/themeDirector.js`](js/systems/themeDirector.js) | Switches live between Paper-Ink, `ai` (Cyber-Scam Scan), `mspaint` (MS Paint Canvas), and `brokentv` (Broken Doordarshan CRT Static) using zero `ctx.filter` calls. |
| **3-Channel Audio & Procedural Synth** | [`js/audio.js`](js/audio.js) | Independent `sfx`, `meme`, and `theme` buses, `SKIP ⏭` support, instant long-sting interruption on respawn, and Web Audio synthesized dramatic/jumpscare/sad-trombone stings (`0` external fetches). |
| **Viral BP Share Card PNG** | [`js/systems/shareCard.js`](js/systems/shareCard.js) | Generates a `1080×1350` Paper-Ink diagnostic medical report offscreen PNG strictly on click (`navigator.share({ files })` on mobile + automatic PNG download fallback). |
| **Portal SDK Adapter** | [`js/systems/platformAdapter.js`](js/systems/platformAdapter.js) | Zero-dependency auto-detector for `standalone`, `window.PokiSDK`, and `window.CrazyGames.SDK` (`gameplayStart/Stop`, `happyTime`, cooldown-gated interstitials, rewarded clues). |
| **Analytics & Player Systems** | [`js/systems/telemetry.js`](js/systems/telemetry.js), [`roastDirector.js`](js/systems/roastDirector.js), [`feverMetaTrolls.js`](js/systems/feverMetaTrolls.js), [`playstyleProfiler.js`](js/systems/playstyleProfiler.js) | Local funnel stats (`kalesh_stats_v1` via `window.__kaleshStats()`), deterministic 4th-wall achievements, HUD gaslighting, escaping `EASY MODE` bait, and adaptive trap profiling. |

---

## 🤖 Interactive AI Bot Demo Mode

Stuck on a chamber — or reviewing engineering quality? Watch the **exact deterministic Playwright verification bot** execute live frame-by-frame inside the real browser canvas:

1. **Main Menu Footer:** Click **`🤖 AI QA`** to launch a real-time `60Hz` AI bot demo on your current level.
2. **In-Level Clue Card (3+ Deaths):** Press `H` / tap **`CLUE? 🤡`** and click **`🤖 AI BOT DEMO`**.
3. **Zero Unfair Unlocks:** While running, a crisp top-right badge displays **`🤖 DETERMINISTIC QA BOT ACTIVE · [ STOP ]`**. Clicking `[ STOP ]`, restarting (`R`), or completing the demo cleanly resets to manual player control without marking the level cleared or polluting `kalesh_save_v1`.

---

## ⚡ AI-Assisted Engineering Workflow

AI tooling was integrated into this codebase as a **disciplined engineering force multiplier** rather than unverified code generation:

- **Deterministic Verification First (`106` Bots):** Every level pairs a canonical clear bot (`winBot` / `trivialWin` / `attempt1Bot`) with trap-specific failure bots (`failBot`) executed in headless Chromium via [`js/utils/bots.js`](js/utils/bots.js). No level is considered done without deterministic state assertions passing across all branches.
- **Asset & Audio Pipeline Compression:** The 6-act comic intro ([`introCutscene.js`](js/systems/introCutscene.js)) uses style-locked Paper-Ink panels compressed to WebP; sound cues were processed via Python/FFmpeg (`silenceremove`, `-14 LUFS` loudness normalization, mono `24kHz`) into lightweight MP3s, while copyrighted serial/movie clips were replaced cleanly with procedural Web Audio synths.
- **Strict Engine Invariants Before Every Commit:**
  - **Determinism:** Zero `Math.random()`, `Date.now()`, or `setTimeout()` inside simulation loops or system modules tested by bots (`utils/timers.js` fixed-tick scheduling instead).
  - **60 FPS Budget:** Zero `ctx.filter`, zero CSS `filter:`, and zero per-frame offscreen canvas allocations inside `draw()`.
  - **Relative Hosting Safety:** Relative `./` asset URLs (`assets/...`, no leading `/`) and zero HTTP 404 checks for effortless deploy on Cloudflare Pages, GitHub Pages, or itch.io.

---

## 🗺 Level Roster (`LVL 01` – `LVL 26`)

| Chapter | Range | Highlights & Mechanics |
| --- | --- | --- |
| **Chapter 1: Paper-Ink Classics** | `LVL 01` – `LVL 15` | `sandbox`, `free_trial` (**Bharosa Mat Kar** — sliding landing floor + shy fleeing exit door), `gaddari` (BRO ferry betrayal), `sannata`, `robot` (live reCAPTCHA trap), `forward`, `rotate` (90° gravity turn), `pause` (`P` freezer), `fine_print`, `bass_badla`, `office_hours`, `rage_quit`, `say_cheese`, `sharma_ji`, and 3-phase boss **`bhag_darwaza`** (`45.0s` timer). |
| **Chapter 2: Cyber-Scam → Paint → CRT** | `LVL 16` – `LVL 26` | `aadat_ka_aadhaar` (profiler traps + KYC laser), `jump_ka_emi`, `budget_khatam` (`Theme: ai`), `darwaza_bhadak_gaya`, `chashma_laga_le` (`Theme: mspaint` tools), `chhod_de_bhai` (intermission stub), `signal_gaya` (Mummy incoming call + Doordarshan CRT switch), `rang_badalta_duniya` (SMPTE colour-physics floors + fake 1% battery blackout), `breaking_kalesh` (news ticker + VOL+ overload), `aawaz_aa_gayi` (gaslighting narrator traps), and **`chai_break`** (all-ages Garam Chai + CHAI EXPRESS pause + fake VIP door). |

---

## 🛠 Local Setup & QA Verification

### 1. Run Locally (Zero Build Step)

```bash
git clone https://github.com/I-am-Shashank-Shukla/KALESH-TheGame.git
cd KALESH-TheGame
python -m http.server 8000
```

Open **http://localhost:8000** (or **http://localhost:8000?bot=1** for automated harnesses).

### 2. Syntax & Static Checks

```bash
node --check js/main.js js/audio.js js/ui.js js/physics.js js/levels/levelManager.js js/utils/bots.js
```

### 3. Run Deterministic Playwright Bot Suite in Browser / Headless Chromium

Inside browser DevTools console:

```js
// Inspect registered levels & bots (106 total)
window.__bots.list()

// Run any single bot deterministically
await window.__bots.run('chai_break', 'winBot')

// Trigger live interactive 60Hz AI Bot Demo
await window.__engine.startAiDemo({ slug: 'free_trial' })

// View per-level local funnel telemetry & drop-off %
window.__kaleshStats()
```

Optional dev-only Playwright CLI utilities live in [`scripts/`](scripts/) (requires Playwright + FFmpeg installed if rendering 9:16 gameplay Reels via `node scripts/generate_reels.mjs --preset=all`).

---

## 🌐 Deployment

All paths are relative (`assets/...`, `css/...`, `js/...`), requiring zero build step on **Cloudflare Pages** (`.`), **GitHub Pages**, or **itch.io**.
