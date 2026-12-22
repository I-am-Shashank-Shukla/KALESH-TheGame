import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, LOGICAL_HEIGHT, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, pxToTileX, rectTiles } = tiles;

// ─── Verified Tile Geometry (30 x 16.875 grid, 32px/tile) ───────────────────
// Backtested with KALESH locked jump physics:
// - Max jump apex = 3.651t (>= 3.1t), so liftHeight increased to 6.0t (> maxApex + 0.7t):
//   - 0–20% (0.0t) and 21–34% (35% * 6.0t = 2.10t, max jump apex 5.75t < 6.0t) strictly CANNOT reach Destination.
// - At 40% full lift (6.0t), jumping from speaker (x = 13.7..15.4t) reaches x = 20.43..22.13t >= DEST (20.3125t).

const START_END_X = 9.375;
const SPEAKER_X = 9.375;
const SPEAKER_W = 6.25; // 9.375 .. 15.625
const TRIGGER_CENTER_X = 10.625;
const DEST_START_X = 20.3125; // 20.3125 .. 30.0
const LIFT_HEIGHT_TILES = 6.0;
const LOW_POWER_HEIGHT_TILES = LIFT_HEIGHT_TILES * 0.35; // 2.10t

const DEFAULT_AMP = 100;
const LIFT_TRANSITION_FRAMES = Math.round(0.55 * 60); // 33 frames (0.55s)
const BLAST_TELEGRAPH_FRAMES = Math.round(0.18 * 60); // 11 frames (~183ms)

const INK_DARK = '#1E1D1A';
const DANGER_RED = '#F04E36';
const SLIDER_ID = 'bass-world-amp';

// Deterministic horizontal offsets & velocities for paper-dust rim puffs (no Math.random)
const RIM_PUFF_PRESETS = Object.freeze([
  { side: -1, dx: -0.1, vx: -58, vy: -52, size: 5.5 },
  { side: 1, dx: 0.1, vx: 58, vy: -52, size: 5.5 },
  { side: -1, dx: 0.35, vx: -42, vy: -70, size: 4.5 },
  { side: 1, dx: -0.35, vx: 42, vy: -70, size: 4.5 },
]);

const START_FLOOR = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(START_END_X),
  h: FLOOR_H,
  type: 'solid',
  label: 'START FLOOR',
});

const DEST_FLOOR = Object.freeze({
  x: tx(DEST_START_X),
  y: tyFromFloor(0, LIFT_HEIGHT_TILES),
  w: tw(30.0 - DEST_START_X),
  h: FLOOR_H + th(LIFT_HEIGHT_TILES),
  type: 'solid',
  label: 'DEST FLOOR',
});

const SPAWN_POS = Object.freeze({
  x: tx(2.5),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.125, y: LIFT_HEIGHT_TILES, w: 1.5, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function buildSpeakerPlatform() {
  return {
    id: 'bass-speaker',
    label: 'SUBWOOFER LIFT',
    x: tx(SPEAKER_X),
    y: FLOOR_Y,
    w: tw(SPEAKER_W),
    h: FLOOR_H + 4,
    dx: 0,
    dy: 0,
    type: 'solid',
    customRender: true,
  };
}

function makeState() {
  return {
    worldAmp: DEFAULT_AMP,
    muteQuipPlayed: false,
    sweetLockTriggered: false,
    engaged: false,
    speakerUpTiles: 0,
    liftBand: 'overload',
    liftFromTiles: 0,
    liftTargetTiles: 0,
    liftProgressFrames: 0,
    unstablePhaseFrames: 0,
    blastTelegraphFrames: -1, // -1 idle, 0..BLAST_TELEGRAPH_FRAMES active
    blastFired: false,
    animFrames: 0,
    bassRings: [],
    rimPuffs: [],
    speakerPlat: buildSpeakerPlatform(),
    sliderWidget: null,
    keyUnbinders: [],
    disposed: false,
    reticleX: tx(DEST_START_X) + tw(0.75),
    reticleY: DEST_FLOOR.y - 16,
    reticleState: 'tracking', // 'tracking' | 'outsmarted'
    reticleRecorded: false,
  };
}

let state = makeState();

function getBandForAmp(amp) {
  if (amp <= 20) return 'dead';
  if (amp <= 34) return 'low';
  if (amp <= 45) return 'sweet';
  if (amp <= 59) return 'unstable';
  return 'overload';
}

function easeOutCubic(t) {
  const u = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - u, 3);
}

function playSubBassPulse(ctx, startHz, endHz, durationS, peakGain = 0.24) {
  const ac = ctx?.audio?.ctx;
  if (!ac || !ctx.audio.unlocked || ctx.audio.muted) return;
  try {
    const dest = ctx.audio.masterGain || ac.destination;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + durationS);
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationS);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + durationS + 0.02);
  } catch {
    // Ignore optional synth failure when audio backend is busy
  }
}

function unbindKeys() {
  while (state.keyUnbinders.length > 0) {
    const off = state.keyUnbinders.pop();
    try {
      off?.();
    } catch {
      // Already unbound
    }
  }
}

function buildAmpBadgeSvg(amp, frames) {
  const band = getBandForAmp(amp);
  const pulse = amp > 0 ? Math.sin(frames * 0.25) * 1.4 : 0;
  const color =
    band === 'sweet'
      ? '#10B981'
      : band === 'overload'
        ? DANGER_RED
        : band === 'unstable'
          ? '#F59E0B'
          : '#64748B';
  return `<svg width="20" height="16" viewBox="0 0 22 16" aria-hidden="true">
    <rect x="2" y="2" width="11" height="12" rx="1.5" fill="${color}" stroke="#141414" stroke-width="1.6"/>
    <circle cx="7.5" cy="8" r="${(3.2 + (amp / 100) * 1.2 + pulse * 0.25).toFixed(2)}" fill="#141414"/>
    <path d="M15.5 4.5 Q19 8 15.5 11.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

function applyWorldAmp(ctx, nextAmp) {
  const clamped = Math.max(0, Math.min(100, Math.round(nextAmp)));
  const prevAmp = state.worldAmp;
  state.worldAmp = clamped;
  state.liftBand = getBandForAmp(clamped);

  if (state.sliderWidget) {
    state.sliderWidget.setValue(clamped, true);
    state.sliderWidget.setBadgeHtml(buildAmpBadgeSvg(clamped, state.animFrames));
    state.sliderWidget.element?.classList?.toggle('ui-widget--danger-shake', clamped >= 60);
    state.sliderWidget.setSafeHint(clamped >= 35 && clamped <= 45);
  }

  // Twist 2 edge quip when hitting 0% for the first time cleanly in an attempt
  if (clamped === 0 && prevAmp !== 0 && !state.muteQuipPlayed) {
    state.muteQuipPlayed = true;
    ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
    ctx.narrator.say('Mute kar diya, lift bhi.');
  }

  // Retarget smooth elevation transition if already engaged on the speaker
  if (state.engaged && !state.blastFired) {
    retargetSpeakerBand();
  }
}

function retargetSpeakerBand() {
  const band = state.liftBand;
  if (band === 'dead') {
    state.liftFromTiles = state.speakerUpTiles;
    state.liftTargetTiles = 0;
    state.liftProgressFrames = 0;
    state.blastTelegraphFrames = -1;
  } else if (band === 'low') {
    state.liftFromTiles = state.speakerUpTiles;
    state.liftTargetTiles = LOW_POWER_HEIGHT_TILES;
    state.liftProgressFrames = 0;
    state.blastTelegraphFrames = -1;
  } else if (band === 'sweet') {
    state.liftFromTiles = state.speakerUpTiles;
    state.liftTargetTiles = LIFT_HEIGHT_TILES;
    state.liftProgressFrames = 0;
    state.blastTelegraphFrames = -1;
  } else if (band === 'unstable') {
    state.blastTelegraphFrames = -1;
  } else if (band === 'overload') {
    if (state.blastTelegraphFrames < 0) {
      state.blastTelegraphFrames = 0;
    }
  }
}

function mountWorldAmpSlider(ctx) {
  unbindKeys();
  ctx.hud.clearWidgets?.();

  state.sliderWidget = ctx.hud.slider({
    id: SLIDER_ID,
    label: 'WORLD AMP',
    min: 0,
    max: 100,
    step: 1,
    value: DEFAULT_AMP,
    safeZone: { min: 35, max: 45, tickLabel: '40%' },
    stack: 'top-right',
    widthPx: 192,
    formatValue: (v) => `${Math.round(v)}%`,
    onInput: (v) => applyWorldAmp(ctx, v),
    onChange: (v) => applyWorldAmp(ctx, v),
  });
  state.sliderWidget?.setSafeTickVisible(ctx.deaths >= 1 || ctx.isClueRevealed());

  for (let digit = 0; digit <= 9; digit++) {
    const targetPct = digit * 10;
    const handler = (e) => {
      if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
      ctx.audio.unlock();
      applyWorldAmp(ctx, targetPct);
    };
    state.keyUnbinders.push(ctx.input.registerKeyAlias(`Digit${digit}`, handler));
    state.keyUnbinders.push(ctx.input.registerKeyAlias(`Numpad${digit}`, handler));
  }

  const stepUp = (e) => {
    if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
    ctx.audio.unlock();
    applyWorldAmp(ctx, state.worldAmp + 10);
  };
  const stepDown = (e) => {
    if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
    ctx.audio.unlock();
    applyWorldAmp(ctx, state.worldAmp - 10);
  };
  state.keyUnbinders.push(ctx.input.registerKeyAlias('Equal', stepUp));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('NumpadAdd', stepUp));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('Minus', stepDown));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('NumpadSubtract', stepDown));

  applyWorldAmp(ctx, DEFAULT_AMP);
}

function spawnRimPuffs(plat) {
  const idx = state.animFrames % RIM_PUFF_PRESETS.length;
  const preset = RIM_PUFF_PRESETS[idx];
  const originX = preset.side < 0 ? plat.x + 8 : plat.x + plat.w - 8;
  state.rimPuffs.push({
    x: originX + preset.dx * 16,
    y: plat.y - 2,
    vx: preset.vx,
    vy: preset.vy,
    size: preset.size,
    lifeFrames: 18,
    maxFrames: 18,
  });
}

function triggerBassBlast(ctx) {
  state.blastFired = true;
  const plat = state.speakerPlat;
  const cx = plat.x + plat.w * 0.5;
  const cy = plat.y + Math.min(48, plat.h * 0.48);

  // Three deterministic expanding paper-ink bass rings
  state.bassRings = [
    { x: cx, y: cy, radius: 114, maxRadius: 230, speed: 460, lineWidth: 5, life: 0.42, maxLife: 0.42 },
    { x: cx, y: cy, radius: 68, maxRadius: 185, speed: 400, lineWidth: 4, life: 0.38, maxLife: 0.38 },
    { x: cx, y: cy, radius: 26, maxRadius: 140, speed: 340, lineWidth: 3, life: 0.34, maxLife: 0.34 },
  ];

  // Blasts hero backward smoothly
  const hero = ctx.hero;
  hero.vx = -460;
  hero.vy = -340;
  hero.grounded = false;
  hero.standingPlatform = null;

  ctx.renderer.triggerShake(11, 0.24);
  playSubBassPulse(ctx, 108, 30, 0.5, 0.28);
  ctx.triggerDeath('Volume full, brain empty.', 'vine_boom', { reason: 'bass_blast' });
}

// ─── Paper-Ink Tactile Art Rendering ─────────────────────────────────────────

function drawStudioBackdrop(g) {
  g.save();
  // Acoustic foam acoustic-panel accent wall behind the speaker bay (subtle cream/ink framing)
  const bayX = tx(SPEAKER_X - 0.35);
  const bayW = tw(SPEAKER_W + 0.7);
  const bayTop = tyFromFloor(7.8, 0);
  const bayBottom = FLOOR_Y;

  g.fillStyle = '#EFECE4';
  g.strokeStyle = 'rgba(20, 20, 20, 0.16)';
  g.lineWidth = 2;
  g.fillRect(bayX, bayTop, bayW, bayBottom - bayTop);
  g.strokeRect(bayX, bayTop, bayW, bayBottom - bayTop);

  // Acoustic diamond ribs inside bay
  g.beginPath();
  for (let gx = bayX + 20; gx < bayX + bayW; gx += 24) {
    g.moveTo(gx, bayTop + 6);
    g.lineTo(gx, bayBottom - 6);
  }
  g.strokeStyle = 'rgba(20, 20, 20, 0.06)';
  g.stroke();

  // Height reference ticks showing elevator lift travel from y=0 up to DEST_FLOOR (6t)
  g.strokeStyle = 'rgba(20, 20, 20, 0.32)';
  g.lineWidth = 1.8;
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(tx(SPEAKER_X + SPEAKER_W), tyFromFloor(LIFT_HEIGHT_TILES, 0));
  g.lineTo(tx(DEST_START_X), tyFromFloor(LIFT_HEIGHT_TILES, 0));
  g.stroke();
  g.setLineDash([]);

  // Muted chasm edge ticks
  g.strokeStyle = INK_DARK;
  g.lineWidth = 2;
  g.setLineDash([5, 5]);
  g.beginPath();
  g.moveTo(tx(DEST_START_X), tyFromFloor(LIFT_HEIGHT_TILES, 0) + 12);
  g.lineTo(tx(DEST_START_X), LOGICAL_HEIGHT);
  g.stroke();
  g.setLineDash([]);

  g.restore();
}

function drawSubwooferTower(g) {
  const p = state.speakerPlat;
  const band = state.liftBand;
  const ampRatio = state.worldAmp / 100;
  const isTelegraphFlash =
    state.blastTelegraphFrames >= 0 && Math.floor(state.blastTelegraphFrames / 2) % 2 === 0;
  const isArmedRed = band === 'overload' && !state.blastFired;

  g.save();

  // Solid dark piston/cabinet housing shaft down to bottom of canvas
  g.fillStyle = '#252320';
  g.fillRect(p.x + 10, p.y + 12, p.w - 20, LOGICAL_HEIGHT - p.y + 8);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(p.x + 10, p.y + 12, p.w - 20, LOGICAL_HEIGHT - p.y + 8);

  // Hard offset ink drop-shadow under main speaker deck
  const headH = Math.min(138, Math.max(88, p.h));
  g.fillStyle = COLORS.INK;
  g.fillRect(p.x + 4, p.y + 4, p.w, headH);

  // Main Subwoofer Cabinet Box
  g.fillStyle = isTelegraphFlash ? '#FFE4E0' : '#D9D3C4';
  g.fillRect(p.x, p.y, p.w, headH);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(p.x, p.y, p.w, headH);

  // Corner ink bolts
  const bolts = [
    [p.x + 10, p.y + 10],
    [p.x + p.w - 10, p.y + 10],
    [p.x + 10, p.y + headH - 10],
    [p.x + p.w - 10, p.y + headH - 10],
  ];
  g.fillStyle = INK_DARK;
  for (const [bx, by] of bolts) {
    g.beginPath();
    g.arc(bx, by, 3, 0, Math.PI * 2);
    g.fill();
  }

  // Animated Central Woofer Cone scaled with WORLD AMP
  const cx = p.x + p.w * 0.5;
  const cy = p.y + 42;
  const beat = ampRatio > 0 ? Math.sin(state.animFrames * (0.24 + ampRatio * 0.24)) * (2.5 * ampRatio) : 0;
  const outerR = Math.max(18, 22 + ampRatio * 6 + beat);
  const dustCapR = Math.max(7, outerR * 0.36);

  // Outer rubber surround
  g.fillStyle = '#2B2926';
  g.beginPath();
  g.arc(cx, cy, outerR + 4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.stroke();

  // Inner cone paper membrane
  if (isTelegraphFlash || (isArmedRed && Math.sin(state.animFrames * 0.32) > 0.15)) {
    g.fillStyle = DANGER_RED;
  } else if (band === 'sweet') {
    g.fillStyle = '#10B981';
  } else if (band === 'unstable') {
    g.fillStyle = '#F59E0B';
  } else {
    g.fillStyle = '#4A463F';
  }
  g.beginPath();
  g.arc(cx, cy, outerR - 2, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Concentric rib + dust cap
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(cx, cy, outerR * 0.65, 0, Math.PI * 2);
  g.stroke();

  g.fillStyle = isArmedRed ? '#991B1B' : INK_DARK;
  g.beginPath();
  g.arc(cx, cy, dustCapR, 0, Math.PI * 2);
  g.fill();

  // Fair visual clue stencil on cabinet nameplate: "40% = LIFT"
  const badgeW = 112;
  const badgeH = 19;
  const bx = cx - badgeW * 0.5;
  const by = p.y + headH - 28;
  g.fillStyle = band === 'sweet' ? '#10B981' : COLORS.CARD_WHITE;
  g.fillRect(bx, by, badgeW, badgeH);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.strokeRect(bx, by, badgeW, badgeH);
  g.fillStyle = band === 'sweet' ? COLORS.CARD_WHITE : INK_DARK;
  g.font = '800 11px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('40% = LIFT', cx, by + badgeH * 0.5 + 0.5);

  // Live Status Band Pill above speaker deck during engaged states
  if (state.engaged && band === 'low') {
    drawCabinetStatusTag(g, cx, p.y - 16, 'LOW POWER', '#F59E0B', COLORS.INK);
  } else if (state.engaged && band === 'unstable') {
    drawCabinetStatusTag(g, cx, p.y - 16, '⚠ UNSTABLE', '#FB923C', COLORS.INK);
  } else if (isArmedRed && state.blastTelegraphFrames >= 0) {
    drawCabinetStatusTag(g, cx, p.y - 16, 'OVERLOAD!', DANGER_RED, COLORS.CARD_WHITE);
  }

  g.restore();
}

function drawCabinetStatusTag(g, cx, cy, label, bgColor, fgColor) {
  g.save();
  g.font = '800 10px "JetBrains Mono", monospace';
  const w = Math.max(82, g.measureText(label).width + 16);
  const h = 18;
  const x = cx - w * 0.5;
  const y = cy - h * 0.5;
  g.fillStyle = COLORS.INK;
  g.fillRect(x + 2, y + 2, w, h);
  g.fillStyle = bgColor;
  g.fillRect(x, y, w, h);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.strokeRect(x, y, w, h);
  g.fillStyle = fgColor;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, cx, cy + 0.5);
  g.restore();
}

function drawParticlesAndRings(g) {
  g.save();

  // Paper-dust rim puffs along speaker sides during lift
  for (const pf of state.rimPuffs) {
    const a = Math.max(0, pf.lifeFrames / pf.maxFrames);
    g.globalAlpha = a;
    g.fillStyle = '#E5E0D5';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(pf.x, pf.y, pf.size * a, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  // Three expanding paper-ink bass rings on overload blast
  for (const ring of state.bassRings) {
    const a = Math.max(0, ring.life / ring.maxLife);
    g.globalAlpha = a;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = ring.lineWidth + 2.5;
    g.beginPath();
    g.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = DANGER_RED;
    g.lineWidth = ring.lineWidth;
    g.beginPath();
    g.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    g.stroke();
  }

  g.restore();
}

const levelBassBadla = {
  slug: 'bass_badla',
  slot: 9,
  id: 9,
  code: 'LVL 09',
  name: 'BASS KA BADLA',
  narratorIntro: 'Full bass set hai. Speaker pe chadh ke dekho!',
  narratorShame: '100% bass peeche hi fekta hai, har baar.',
  narratorZeroDeath: 'Okay, that was actually smart.',
  clearTitle: 'Full bass nahi, sahi bass. 🔊✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: "100% pe bass peeche uda deta hai aur 0% pe lift hi nahi chalti — speaker pe likha hai '40% = LIFT', WORLD AMP ko 40% pe set karo!",
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...START_FLOOR }, state.speakerPlat, { ...DEST_FLOOR }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Volume full, brain empty.',
    'Gravity ko mute nahi kar sakte.',
    '40% likha tha bhai speaker pe.',
  ],

  /** Set WORLD AMP directly for deterministic bots/tests cleanly. */
  setWorldAmp(val) {
    applyWorldAmp(
      {
        audio: window.__engine?.audio || {
          play: () => {},
          unlock: () => {},
          muted: false,
          unlocked: false,
        },
        narrator: {
          say: (t) => window.__engine?.levelManager?._sayNarrator?.(t),
        },
      },
      val
    );
  },

  /** Exposed read-only telemetry for bots and debug tools. */
  getLevelState() {
    return {
      worldAmp: state.worldAmp,
      liftBand: state.liftBand,
      speakerUpTiles: Number(state.speakerUpTiles.toFixed(3)),
      liftHeightTiles: LIFT_HEIGHT_TILES,
      engaged: state.engaged,
      sweetLockTriggered: state.sweetLockTriggered,
      blastTelegraphFrames: state.blastTelegraphFrames,
      blastFired: state.blastFired,
      bassRingCount: state.bassRings.length,
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.speakerPlat;
    mountWorldAmpSlider(ctx);
    ctx.narrator.say('Full bass set hai. Speaker pe chadh ke dekho!');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.speakerPlat;
    mountWorldAmpSlider(ctx);
    ctx.narrator.say('Full bass set hai. Speaker pe chadh ke dekho!');
  },

  update(ctx, dt) {
    if (state.disposed) return;

    state.animFrames += 1;

    // Advance rim dust puffs deterministically
    for (let i = state.rimPuffs.length - 1; i >= 0; i--) {
      const pf = state.rimPuffs[i];
      pf.lifeFrames -= 1;
      if (pf.lifeFrames <= 0) {
        state.rimPuffs.splice(i, 1);
        continue;
      }
      pf.x += pf.vx * dt;
      pf.y += pf.vy * dt;
      pf.vx *= 0.92;
      pf.vy *= 0.94;
    }

    // Advance bass rings smoothly
    for (let i = state.bassRings.length - 1; i >= 0; i--) {
      const r = state.bassRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        state.bassRings.splice(i, 1);
        continue;
      }
      r.radius = Math.min(r.maxRadius, r.radius + r.speed * dt);
    }

    if (state.sliderWidget) {
      state.sliderWidget.setBadgeHtml(buildAmpBadgeSvg(state.worldAmp, state.animFrames));
    }

    const hero = ctx.hero;
    const plat = state.speakerPlat;
    const prevTopY = plat.y;
    const heroCenterTileX = pxToTileX(hero.x + hero.w * 0.5);
    const overSpeakerHoriz = hero.x + hero.w > plat.x && hero.x < plat.x + plat.w;
    const wasOnSpeaker =
      hero.grounded &&
      overSpeakerHoriz &&
      Math.abs(hero.y + hero.h - prevTopY) <= 4 &&
      (hero.standingPlatform === plat || hero.standingPlatform?.id === 'bass-speaker');

    // Engage speaker trigger once hero reaches >= 10.625t on speaker deck
    if (
      !state.engaged &&
      heroCenterTileX >= TRIGGER_CENTER_X &&
      overSpeakerHoriz &&
      hero.y + hero.h <= prevTopY + 12
    ) {
      state.engaged = true;
      retargetSpeakerBand();
    }

    // Advance speaker dynamics by active WORLD AMP band
    if (state.engaged && !state.blastFired) {
      const band = state.liftBand;

      if (band === 'overload') {
        if (state.blastTelegraphFrames < 0) {
          state.blastTelegraphFrames = 0;
        }
        state.blastTelegraphFrames += 1;
        if (state.blastTelegraphFrames >= BLAST_TELEGRAPH_FRAMES) {
          triggerBassBlast(ctx);
          return;
        }
      } else {
        state.blastTelegraphFrames = -1;

        if (band === 'unstable') {
          state.unstablePhaseFrames += 1;
          const wobble = 0.26 * LIFT_HEIGHT_TILES + Math.sin(state.unstablePhaseFrames * 0.22) * (0.1 * LIFT_HEIGHT_TILES);
          state.speakerUpTiles += (wobble - state.speakerUpTiles) * 0.28;
        } else {
          // Smooth 0.55s easeOutCubic ramp to target elevation (dead=0, low=35%, sweet=100%)
          if (state.liftProgressFrames < LIFT_TRANSITION_FRAMES) {
            state.liftProgressFrames += 1;
            const t = state.liftProgressFrames / LIFT_TRANSITION_FRAMES;
            state.speakerUpTiles =
              state.liftFromTiles + (state.liftTargetTiles - state.liftFromTiles) * easeOutCubic(t);

            if (band === 'sweet') {
              if (state.animFrames % 3 === 0) {
                spawnRimPuffs(plat);
              }
              if (wasOnSpeaker) {
                const vib = Math.sin(state.animFrames * 1.9) * 0.05;
                hero.scaleX = 1 + vib;
                hero.scaleY = 1 - vib * 0.8;
              }
            }
          } else {
            state.speakerUpTiles = state.liftTargetTiles;
            if (band === 'sweet' && !state.sweetLockTriggered) {
              state.sweetLockTriggered = true;
              ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
              playSubBassPulse(ctx, 64, 38, 0.2, 0.2);
              ctx.narrator.say('Okay, that was actually smart.');
            }
          }
        }
      }
    }

    // Update speaker top Y & full solid housing height to canvas bottom (zero under-clip!)
    const nextTopY = FLOOR_Y - th(state.speakerUpTiles);
    plat.y = nextTopY;
    plat.h = LOGICAL_HEIGHT - nextTopY + 4;
    plat.dx = 0;
    plat.dy = 0;

    // Track baitable dotted crosshair reticle on DEST_FLOOR edge (purely non-blocking callback)
    if (
      state.reticleState === 'tracking' &&
      hero.grounded &&
      hero.x + hero.w * 0.5 >= tx(DEST_START_X) &&
      hero.y + hero.h <= DEST_FLOOR.y + 8
    ) {
      const heroCx = hero.x + hero.w * 0.5;
      if (Math.abs(heroCx - state.reticleX) >= 14) {
        state.reticleState = 'outsmarted';
        if (!state.reticleRecorded) {
          state.reticleRecorded = true;
          ctx.recordPredictionBroken?.(1);
        }
      }
    }

    // Zero-slip vertical carry: update hero cleanly with speaker top without double-applying dy
    if (wasOnSpeaker && hero.vy >= 0) {
      hero.y = nextTopY - hero.h;
      hero.grounded = true;
      hero.vy = 0;
      hero.standingPlatform = plat;
    }
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'bass_blast') {
      ctx.narrator.say('Speaker pe chhota likha hai, bhai.');
      return {
        roast: 'Volume full, brain empty.',
        soundKey: 'vine_boom',
        reason: 'bass_blast',
      };
    }
    if (cause?.reason === 'pit') {
      return {
        roast: 'Gravity ko mute nahi kar sakte.',
        soundKey: 'faaah',
        reason: 'pit',
      };
    }
    return null;
  },

  onExit(ctx) {
    ctx.narrator.say('Okay, that was actually smart.');
    ctx.narrator.roast('Full bass nahi, sahi bass.', { duration: 2.6 });
    return true;
  },

  dispose() {
    state.disposed = true;
    unbindKeys();
    state.sliderWidget = null;
    state.bassRings.length = 0;
    state.rimPuffs.length = 0;
  },

  getDebugInfo() {
    return [
      `Amp: ${state.worldAmp}% (${state.liftBand.toUpperCase()}) | Engaged: ${state.engaged ? 'YES' : 'NO'}`,
      `Lift: ${state.speakerUpTiles.toFixed(2)}t / ${LIFT_HEIGHT_TILES.toFixed(2)}t | Tele: ${state.blastTelegraphFrames}`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawStudioBackdrop(g);
  },

  draw(ctx, g) {
    void ctx;
    drawSubwooferTower(g);
  },

  drawForeground(ctx, g) {
    void ctx;
    drawParticlesAndRings(g);
    const rx = state.reticleX;
    const ry = state.reticleY;
    const out = state.reticleState === 'outsmarted';
    g.save();
    g.strokeStyle = out ? '#10B981' : '#F04438';
    g.lineWidth = 2;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.arc(rx, ry, 13, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(rx - 17, ry);
    g.lineTo(rx - 6, ry);
    g.moveTo(rx + 6, ry);
    g.lineTo(rx + 17, ry);
    g.moveTo(rx, ry - 17);
    g.lineTo(rx, ry - 6);
    g.moveTo(rx, ry + 6);
    g.lineTo(rx, ry + 17);
    g.stroke();
    if (out) {
      g.fillStyle = '#065F46';
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillText(i18n.pick('OUTSMARTED', 'CHAKMA!'), rx, ry - 19);
    }
    g.restore();
  },
};

export default levelBassBadla;
