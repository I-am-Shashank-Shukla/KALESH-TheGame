import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, rectTiles, pxToTileX } = tiles;

const CHARPAI_START_X = 12;
const CHARPAI_END_X = 16;
const CHARPAI_TOP_TILES = 0.8;

const VOLUME_DEFAULT = 10;
const CHACHA_ZONE_MIN_X = 6;
const CHACHA_ZONE_MAX_X = 20;
const CHACHA_FILL_PER_S = 1.0;
const BAR_DRAIN_PER_S = 2.0;
const SANNATA_FILL_PER_S = 1 / 1.2;
const CHACHA_CHAPPAL_FLIGHT_S = 0.35;
const MUMMY_CHAPPAL_FLIGHT_S = 0.15;

const FLOOR_RECT = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
});

const CHARPAI_RECT = Object.freeze({
  ...rectTiles({
    x: CHARPAI_START_X,
    y: 0,
    w: CHARPAI_END_X - CHARPAI_START_X,
    h: CHARPAI_TOP_TILES,
  }),
  type: 'solid',
  customRender: true,
  label: 'charpai',
});

const SPAWN_POS = Object.freeze({
  x: tx(1),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28, y: 0, w: 1.5, h: 2 }),
  fake: false,
  hidden: false,
  disabled: false,
});

const MUMMY_ICON_SVG = `
<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
  <circle cx="15" cy="4" r="2.6" fill="#141414"/>
  <circle cx="10" cy="11" r="7" fill="#F3C69F" stroke="#141414" stroke-width="2"/>
  <path d="M4 9 C6 5, 14 5, 16 9" fill="#141414"/>
  <path d="M5.5 9.2 L9 10.6 M14.5 9.2 L11 10.6" stroke="#141414" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="7.4" cy="11.6" r="1.1" fill="#141414"/>
  <circle cx="12.6" cy="11.6" r="1.1" fill="#141414"/>
  <path d="M7.5 15 Q10 13.6 12.5 15" fill="none" stroke="#141414" stroke-width="1.7" stroke-linecap="round"/>
</svg>`.trim();

function makeState() {
  return {
    volume: VOLUME_DEFAULT,
    noise: VOLUME_DEFAULT,
    bandActive: true,
    bandStarted: false,
    chachaBar: 0,
    chachaState: 'sleeping',
    chachaThrown: false,
    sannataShown: false,
    sannataBar: 0,
    mummyThrown: false,
    footstepCooldown: 0,
    edgePauseFrames: 0,
    edgeCalloutFrames: 0,
    edgeCalloutDone: false,
    chappal: null,
    widgets: {
      slider: null,
      chacha: null,
      sannata: null,
    },
    keyUnbinders: [],
  };
}

let state = makeState();

function unbindKeys() {
  for (const unbind of state.keyUnbinders) {
    unbind();
  }
  state.keyUnbinders.length = 0;
}

function buildVolumeWaveSvg(volume, elapsed) {
  // Animated speaker/dhol wave icon synced deterministically to volume 0..10
  const pulse = Math.sin(elapsed * 14);
  if (volume >= 8) {
    const j1 = (pulse * 1.6).toFixed(1);
    const j2 = (-pulse * 1.8).toFixed(1);
    return `<svg width="24" height="16" viewBox="0 0 26 16" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="#FF3B30" stroke="#141414" stroke-width="1.6"/>
      <path d="M12 ${3 + Number(j1)} L15 6 L12 9 L15 ${13 + Number(j2)}" fill="none" stroke="#FF3B30" stroke-width="2" stroke-linecap="round"/>
      <path d="M18 ${2 - Number(j1)} L22 6 L18 10 L22 ${14 + Number(j2)}" fill="none" stroke="#FF3B30" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (volume >= 3 && volume <= 5) {
    const r = (4 + pulse * 0.6).toFixed(1);
    return `<svg width="24" height="16" viewBox="0 0 26 16" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="#10B981" stroke="#141414" stroke-width="1.6"/>
      <path d="M12 5 Q15 8 12 11" fill="none" stroke="#10B981" stroke-width="2" stroke-linecap="round"/>
      <path d="M16 ${4 - (Number(r) - 4)} Q20 8 16 ${12 + (Number(r) - 4)}" fill="none" stroke="#10B981" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }
  if (volume >= 6) {
    return `<svg width="24" height="16" viewBox="0 0 26 16" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="#F59E0B" stroke="#141414" stroke-width="1.6"/>
      <path d="M12 4 Q16 8 12 12" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"/>
      <path d="M16 2 Q21 8 16 14" fill="none" stroke="#F59E0B" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }
  // Quiet / Silence 0..2: dotted hush line
  return `<svg width="24" height="16" viewBox="0 0 26 16" aria-hidden="true">
    <path d="M2 6h3l4-3v10l-4-3H2z" fill="#94A3B8" stroke="#141414" stroke-width="1.6"/>
    <circle cx="13" cy="8" r="1.3" fill="#64748B"/>
    <circle cx="17" cy="8" r="1.3" fill="#64748B"/>
    <circle cx="21" cy="8" r="1.3" fill="#64748B"/>
  </svg>`;
}

function applyVolume(ctx, nextVal) {
  const clamped = Math.max(0, Math.min(10, Math.round(nextVal)));
  state.volume = clamped;
  state.widgets.slider?.setValue(clamped, true);
  state.widgets.slider?.setBadgeHtml(buildVolumeWaveSvg(clamped, ctx.elapsed));

  const scale = clamped / 10;
  ctx.audio.setChannelGain(AUDIO_CHANNELS.THEME, scale);
  ctx.audio.setChannelGain(AUDIO_CHANNELS.SFX, scale);
  ctx.audio.setChannelGain(AUDIO_CHANNELS.MEME, 1);
}

function startWeddingBand(ctx) {
  const scale = state.volume / 10;
  ctx.audio.setChannelGain(AUDIO_CHANNELS.THEME, scale);
  ctx.audio.setChannelGain(AUDIO_CHANNELS.SFX, scale);
  const res = ctx.audio.theme('wedding_band', { loop: true, volume: 0.72 });
  if (res?.started) {
    state.bandStarted = true;
  }
}

function stopWeddingBandAndRestoreAudio(ctx) {
  state.bandActive = false;
  state.bandStarted = false;
  ctx.audio.stopTheme('wedding_band');
  ctx.audio.resetChannelGains();
}

function setupWidgetsAndControls(ctx) {
  unbindKeys();

  state.widgets.slider = ctx.hud.slider({
    id: 'sannata-vol',
    label: 'VOL',
    min: 0,
    max: 10,
    step: 1,
    value: VOLUME_DEFAULT,
    safeZone: { min: 3, max: 5, tickLabel: 'SAFE' },
    stack: 'top-right',
    formatValue: (v) => String(v),
    onInput: (v) => applyVolume(ctx, v),
    onChange: (v) => applyVolume(ctx, v),
  });
  // Reveal the tiny SAFE tick once the player has died at least once (or revealed Clue)
  state.widgets.slider?.setSafeTickVisible(ctx.deaths >= 1 || ctx.isClueRevealed());

  state.widgets.chacha = ctx.hud.bar({
    id: 'sannata-chacha',
    label: 'CHACHA',
    max: 100,
    value: 0,
    variant: 'danger',
    stack: 'top-right',
  });

  state.widgets.sannata = null;

  for (let digit = 0; digit <= 9; digit++) {
    const val = digit;
    const guard = (e) => {
      if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
      ctx.audio.unlock();
      applyVolume(ctx, val);
    };
    state.keyUnbinders.push(ctx.input.registerKeyAlias(`Digit${digit}`, guard));
    state.keyUnbinders.push(ctx.input.registerKeyAlias(`Numpad${digit}`, guard));
  }

  const stepUp = (e) => {
    if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
    ctx.audio.unlock();
    applyVolume(ctx, state.volume + 1);
  };
  const stepDown = (e) => {
    if (e?.ctrlKey || e?.metaKey || e?.altKey) return;
    ctx.audio.unlock();
    applyVolume(ctx, state.volume - 1);
  };
  state.keyUnbinders.push(ctx.input.registerKeyAlias('Equal', stepUp));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('NumpadAdd', stepUp));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('Minus', stepDown));
  state.keyUnbinders.push(ctx.input.registerKeyAlias('NumpadSubtract', stepDown));

  applyVolume(ctx, VOLUME_DEFAULT);
  startWeddingBand(ctx);
}

// ─── Paper-Ink Tactile Art Renderers ──────────────────────────────────────────

function drawShamianaBackground(g) {
  g.save();

  const tents = [
    { x: tx(1.2), w: tw(7.5), peakH: th(7.6), bodyH: th(5.8), tint: '#EFEAD9' },
    { x: tx(10.5), w: tw(9.0), peakH: th(8.4), bodyH: th(6.4), tint: '#ECE6D3' },
    { x: tx(20.6), w: tw(7.2), peakH: th(7.3), bodyH: th(5.5), tint: '#EFEAD9' },
  ];

  for (const t of tents) {
    const baseY = FLOOR_Y;
    const roofY = baseY - t.bodyH;
    const peakY = baseY - t.peakH;
    const midX = t.x + t.w * 0.5;

    g.fillStyle = t.tint;
    g.strokeStyle = 'rgba(20, 20, 20, 0.16)';
    g.lineWidth = 1.5;

    g.fillRect(t.x, roofY, t.w, t.bodyH);
    g.strokeRect(t.x, roofY, t.w, t.bodyH);

    const stripes = 5;
    g.beginPath();
    for (let i = 1; i < stripes; i++) {
      const sx = t.x + (t.w / stripes) * i;
      g.moveTo(sx, roofY);
      g.lineTo(sx, baseY);
    }
    g.stroke();

    g.fillStyle = '#E6DEC8';
    g.beginPath();
    g.moveTo(t.x - 8, roofY);
    g.lineTo(midX, peakY);
    g.lineTo(t.x + t.w + 8, roofY);
    g.closePath();
    g.fill();
    g.stroke();

    g.beginPath();
    g.moveTo(midX, peakY);
    g.lineTo(midX, peakY - 12);
    g.stroke();
  }

  g.strokeStyle = 'rgba(20, 20, 20, 0.14)';
  g.lineWidth = 2;
  g.strokeRect(tx(2.2), FLOOR_Y - th(4.2), tw(2.6), th(4.2));

  g.restore();
}

function drawMarigoldToran(g) {
  g.save();
  const swagCount = 6;
  const swagW = tw(30) / swagCount;
  const ceilingY = 4;
  const dipY = th(1.35);

  g.strokeStyle = 'rgba(20, 20, 20, 0.42)';
  g.lineWidth = 2;
  for (let i = 0; i < swagCount; i++) {
    const x0 = i * swagW;
    const x1 = x0 + swagW;
    const midX = x0 + swagW * 0.5;

    g.beginPath();
    g.moveTo(x0, ceilingY);
    g.quadraticCurveTo(midX, dipY, x1, ceilingY);
    g.stroke();

    const items = 7;
    for (let j = 1; j < items; j++) {
      const u = j / items;
      const omt = 1 - u;
      const px = omt * omt * x0 + 2 * omt * u * midX + u * u * x1;
      const py = omt * omt * ceilingY + 2 * omt * u * dipY + u * u * ceilingY;

      if (j % 2 === 1) {
        g.fillStyle = 'rgba(110, 211, 154, 0.55)';
        g.strokeStyle = 'rgba(20, 20, 20, 0.35)';
        g.lineWidth = 1.25;
        g.beginPath();
        g.moveTo(px - 4, py);
        g.lineTo(px + 4, py);
        g.lineTo(px, py + 11);
        g.closePath();
        g.fill();
        g.stroke();
      } else {
        g.fillStyle = j % 4 === 0 ? 'rgba(249, 115, 22, 0.65)' : 'rgba(250, 204, 21, 0.72)';
        g.strokeStyle = 'rgba(20, 20, 20, 0.38)';
        g.lineWidth = 1.25;
        g.beginPath();
        g.arc(px, py + 5, 5.5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
  }
  g.restore();
}

function drawCharpai(g) {
  const x = CHARPAI_RECT.x;
  const y = CHARPAI_RECT.y;
  const w = CHARPAI_RECT.w;
  const h = CHARPAI_RECT.h;
  const frameH = 11;
  const legW = 8;
  const legH = h - frameH;

  g.save();

  // Back-pair wooden legs slightly inset & shaded so all 4 sturdy legs touch FLOOR_Y
  const backLegs = [x + 16, x + w - legW - 16];
  g.fillStyle = '#78350F';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  for (const bx of backLegs) {
    g.fillRect(bx, y + frameH - 1, legW - 1, legH + 1);
    g.strokeRect(bx, y + frameH - 1, legW - 1, legH + 1);
  }

  // Offset ink shadows for frame & front legs
  g.fillStyle = COLORS.INK;
  g.fillRect(x + 4, y + 4, w, frameH);
  g.fillRect(x + 8, y + frameH + 2, legW, legH - 2);
  g.fillRect(x + w - legW - 2, y + frameH + 2, legW, legH - 2);

  // Front-pair thick wooden legs flush with FLOOR_Y
  g.fillStyle = '#B45309';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  const frontLegs = [x + 4, x + w - legW - 4];
  for (const lx of frontLegs) {
    g.fillRect(lx, y + frameH - 1, legW, legH + 1);
    g.strokeRect(lx, y + frameH - 1, legW, legH + 1);
  }

  // Woven khatiya cot mattress bed + diagonal rope cross-hatch pattern
  g.fillStyle = '#FACC15';
  g.fillRect(x, y, w, frameH);
  g.strokeRect(x, y, w, frameH);

  g.strokeStyle = '#92400E';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let rx = x + 12; rx < x + w - 8; rx += 12) {
    g.moveTo(rx - 6, y + 2);
    g.lineTo(rx + 6, y + frameH - 2);
    g.moveTo(rx + 6, y + 2);
    g.lineTo(rx - 6, y + frameH - 2);
  }
  g.stroke();

  // Thick wooden corner posts & frame rails
  g.fillStyle = '#92400E';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.fillRect(x - 2, y - 3, 10, frameH + 5);
  g.strokeRect(x - 2, y - 3, 10, frameH + 5);
  g.fillRect(x + w - 8, y - 3, 10, frameH + 5);
  g.strokeRect(x + w - 8, y - 3, 10, frameH + 5);

  // Plump white bolster pillow (takiya) centered at x = 15.1 tiles
  const pillowX = tx(15.1) - 16;
  const pillowY = y - 13;
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.roundRect(pillowX + 2, pillowY + 2, 32, 13, 6);
  g.fill();
  g.fillStyle = '#FFFDF7';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.roundRect(pillowX, pillowY, 32, 13, 6);
  g.fill();
  g.stroke();

  // Bolster side seam accent
  g.strokeStyle = '#CBD5E1';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(pillowX + 6, pillowY + 6.5, 4, -Math.PI * 0.4, Math.PI * 0.4);
  g.arc(pillowX + 26, pillowY + 6.5, 4, Math.PI * 0.6, Math.PI * 1.4);
  g.stroke();

  g.restore();
}

function drawSleepingChacha(g, elapsed, angerRatio = 0) {
  const bedY = CHARPAI_RECT.y;
  const isTense = angerRatio >= 0.6;
  const rumbleX = isTense ? Math.sin(elapsed * 44) * 1.6 : 0;
  const rumbleY = isTense ? Math.cos(elapsed * 38) * 0.8 : 0;
  const breathe = Math.sin(elapsed * 2.2) * 1.5;

  g.save();
  g.translate(rumbleX, rumbleY);

  // Chacha lies horizontally across x = 12.6..15.2 resting on topY (head at pillow x = 15.0, feet at 12.6)
  const feetX = tx(12.6);
  const hipX = tx(13.35);
  const chestX = tx(14.05);
  const headX = tx(15.05);
  const headY = bedY - 21;

  // Bare toes sticking out at left end (x ≈ 12.6)
  g.fillStyle = '#F3C69F';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.roundRect(feetX, bedY - 10, 12, 10, 4);
  g.fill();
  g.stroke();

  // Dhoti lower body (warm cream) from x=12.8..13.8
  g.fillStyle = '#FEF3C7';
  g.beginPath();
  g.roundRect(feetX + 8, bedY - 16, hipX - feetX + 18, 16, [6, 4, 2, 2]);
  g.fill();
  g.stroke();

  // White baniyan vest torso with breathing rise-and-fall
  const vestY = bedY - 20 - breathe * 0.7;
  const vestH = 20 + breathe * 0.7;
  g.fillStyle = COLORS.CARD_WHITE;
  g.beginPath();
  g.roundRect(chestX - 8, vestY, headX - chestX + 2, vestH, [8, 10, 3, 3]);
  g.fill();
  g.stroke();

  // Signature striped red/white gamcha cloth draped across torso
  g.fillStyle = '#FB7185';
  g.fillRect(chestX - 2, vestY + 2, 13, vestH - 4);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.5;
  g.strokeRect(chestX - 2, vestY + 2, 13, vestH - 4);
  g.beginPath();
  g.moveTo(chestX + 2, vestY + 2);
  g.lineTo(chestX + 2, bedY - 2);
  g.moveTo(chestX + 7, vestY + 2);
  g.lineTo(chestX + 7, bedY - 2);
  g.stroke();

  // Chacha head resting on the bolster pillow at x = 15.1
  g.fillStyle = '#F3C69F';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(headX, headY, 12, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Grey hair fringe on pillow side
  g.fillStyle = '#E5E7EB';
  g.beginPath();
  g.arc(headX + 4, headY - 2, 10, -Math.PI * 0.45, Math.PI * 0.35);
  g.fill();
  g.stroke();

  // Eyebrows: peaceful vs twitching annoyed when Chacha bar >= 60%
  if (isTense) {
    const twitch = Math.sin(elapsed * 32) * 1.5;
    g.strokeStyle = COLORS.HAZARD_VERMILION;
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(headX - 8, headY - 7 + twitch);
    g.lineTo(headX - 1, headY - 4);
    g.stroke();
    // Crisp vector comic anger vein cross
    const vx = headX - 13;
    const vy = headY - 14;
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(vx - 3, vy - 1);
    g.lineTo(vx - 1, vy - 1);
    g.lineTo(vx - 1, vy - 3);
    g.moveTo(vx + 3, vy + 1);
    g.lineTo(vx + 1, vy + 1);
    g.lineTo(vx + 1, vy + 3);
    g.stroke();
  } else {
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(headX - 3, headY - 4, 3, 0.2, Math.PI - 0.2);
    g.stroke();
  }

  // Thick white handlebar moustache
  g.fillStyle = COLORS.CARD_WHITE;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(headX + 2, headY + 3);
  g.quadraticCurveTo(headX - 5, headY - 1, headX - 12, headY + 4);
  g.quadraticCurveTo(headX - 4, headY + 7, headX + 2, headY + 3);
  g.fill();
  g.stroke();

  // Staggered animated floating "ZZZ" bubbles rising upward deterministically
  for (let i = 0; i < 3; i++) {
    const prog = (elapsed * 0.55 + i / 3) % 1;
    const bx = headX - 6 + Math.sin(elapsed * 6 + i * 2) * 4 - prog * 10;
    const by = bedY - 38 - prog * 36;
    const alpha = Math.max(0, Math.min(1, (1 - prog) * 1.35));
    const size = 10 + i * 2;

    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = isTense ? '#FEE2E2' : COLORS.CARD_WHITE;
    g.strokeStyle = isTense ? COLORS.HAZARD_VERMILION : COLORS.INK;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(bx - 11, by - 9, 22, 18, 5);
    g.fill();
    g.stroke();

    g.fillStyle = isTense ? COLORS.HAZARD_VERMILION : COLORS.INK;
    g.font = `800 ${size}px "JetBrains Mono", monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Z', bx, by + 0.5);
    g.restore();
  }

  g.restore();
}

function drawAngryAwakeChacha(g, elapsed) {
  const bedX = CHARPAI_RECT.x;
  const bedY = CHARPAI_RECT.y;
  // Chacha snaps bolt upright right at x ≈ 14 on the charpai
  const cx = tx(14);
  const hop = Math.abs(Math.sin(elapsed * 14)) * 3;
  const baseY = bedY - hop;

  g.save();

  // Bunched dhoti/gamcha on left end of charpai
  g.fillStyle = '#FEF3C7';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.roundRect(bedX + 10, bedY - 12, 34, 12, 4);
  g.fill();
  g.stroke();

  // Upright furious kurta/vest torso + gamcha scarf
  g.fillStyle = COLORS.CARD_WHITE;
  g.lineWidth = 2.5;
  g.beginPath();
  g.roundRect(cx - 15, baseY - 28, 30, 28, 6);
  g.fill();
  g.stroke();

  g.fillStyle = '#FB7185';
  g.fillRect(cx - 5, baseY - 27, 10, 26);
  g.strokeRect(cx - 5, baseY - 27, 10, 26);

  // Head
  const headY = baseY - 40;
  g.fillStyle = '#F3C69F';
  g.beginPath();
  g.arc(cx, headY, 13, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Hair tufts + furious brows
  g.fillStyle = '#E5E7EB';
  g.beginPath();
  g.arc(cx, headY - 3, 12, Math.PI * 1.15, Math.PI * 1.85);
  g.fill();
  g.stroke();

  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(cx - 8, headY - 5);
  g.lineTo(cx - 2, headY - 2);
  g.moveTo(cx + 8, headY - 5);
  g.lineTo(cx + 2, headY - 2);
  g.stroke();

  // Wide glowing angry eyes + shouting mouth
  g.fillStyle = COLORS.HAZARD_VERMILION;
  g.beginPath();
  g.arc(cx - 4.5, headY - 1, 2.2, 0, Math.PI * 2);
  g.arc(cx + 4.5, headY - 1, 2.2, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.ellipse(cx, headY + 6.5, 4.5, 3, 0, 0, Math.PI * 2);
  g.fill();

  // Raised throwing arm
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(cx - 12, baseY - 20);
  g.lineTo(cx - 22, baseY - 36);
  g.stroke();

  // Shattered angry '!' comic badge
  const shakeX = Math.sin(elapsed * 40) * 1.8;
  const ex = cx + shakeX;
  const ey = headY - 36;
  g.fillStyle = COLORS.INK;
  g.fillRect(ex - 11, ey - 11, 26, 24);
  g.fillStyle = COLORS.HAZARD_VERMILION;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.fillRect(ex - 13, ey - 13, 26, 24);
  g.strokeRect(ex - 13, ey - 13, 26, 24);
  g.fillStyle = COLORS.CARD_WHITE;
  g.font = '800 16px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('!', ex, ey - 1);

  g.restore();
}

function drawFlyingChappal(g, proj) {
  g.save();

  // Supersonic speed lines for Mummy's lethal missile
  if (proj.kind === 'mummy') {
    g.strokeStyle = COLORS.HAZARD_VERMILION;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(proj.x + 14, proj.y - 6);
    g.lineTo(proj.x + 58, proj.y - 6);
    g.moveTo(proj.x + 18, proj.y + 4);
    g.lineTo(proj.x + 70, proj.y + 4);
    g.stroke();
  }

  g.translate(proj.x, proj.y);
  g.rotate(proj.angle);

  // Drop shadow
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.ellipse(3, 3, 15, 7.5, 0, 0, Math.PI * 2);
  g.fill();

  // Hawai chappal sole
  g.fillStyle = proj.kind === 'mummy' ? '#6D28D9' : '#0284C7';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.beginPath();
  g.ellipse(0, 0, 15, 7.5, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Cream top footbed + V-strap
  g.fillStyle = '#FFFDF7';
  g.beginPath();
  g.ellipse(0, 0, 11.5, 4.8, 0, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = proj.kind === 'mummy' ? COLORS.MOVING_FILL : COLORS.HAZARD_VERMILION;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-5, -4);
  g.lineTo(4, 0);
  g.lineTo(-5, 4);
  g.stroke();

  g.restore();
}

function drawRightEdgeMummyWarning(g, elapsed, hero) {
  const flash = Math.floor(elapsed * 14) % 2 === 0;
  const wy = Math.max(85, Math.min(FLOOR_Y - 38, hero.y + hero.h * 0.5));
  const wx = tx(29.8);
  g.save();
  g.fillStyle = COLORS.INK;
  g.fillRect(wx - 162, wy - 13, 160, 26);

  g.fillStyle = flash ? COLORS.HAZARD_VERMILION : COLORS.MOVING_FILL;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  g.fillRect(wx - 165, wy - 16, 160, 26);
  g.strokeRect(wx - 165, wy - 16, 160, 26);

  g.fillStyle = flash ? COLORS.CARD_WHITE : COLORS.INK;
  g.font = '800 10.5px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('← CHAPPAL INCOMING', wx - 85, wy - 3);
  g.restore();
}

const levelSannata = {
  slug: 'sannata',
  slot: 3,
  id: 3,
  code: 'LVL 03',
  name: 'Itna Sannata Kyun Hai?',
  narratorIntro: 'Wedding band full volume pe hai. Enjoy!',
  narratorShame: 'Behold: every noisy step that woke up the Mohalla.',
  narratorZeroDeath: 'Goldilocks bhi proud hai. Chacha didn’t even blink.',
  clearTitle: 'Goldilocks Level Shanti! 🤫',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Band bahut tez hai aur 0 pe Mummy aa jaati hain — volume ko 3 se 5 (green zone) pe rakho!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...FLOOR_RECT }, { ...CHARPAI_RECT }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: ['Chacha ki neend, tumhara shor.', 'Mummy ko sab pata hota hai.'],

  init(ctx) {
    state = makeState();
    ctx.narrator.say('Wedding band full volume pe hai. Enjoy!');
    setupWidgetsAndControls(ctx);
  },

  onRespawn(ctx) {
    unbindKeys();
    state = makeState();
    ctx.narrator.say('Wedding band full volume pe hai. Enjoy!');
    setupWidgetsAndControls(ctx);
  },

  update(ctx, dt) {
    // Keep live speaker wave animation & Clue/SAFE tick synced every frame
    state.widgets.slider?.setBadgeHtml(buildVolumeWaveSvg(state.volume, ctx.elapsed));
    state.widgets.slider?.setSafeHint(ctx.isClueRevealed());
    state.widgets.slider?.setSafeTickVisible(ctx.deaths >= 1 || ctx.isClueRevealed());

    // Ensure wedding band starts if browser audio unlocked after initial frame
    if (state.bandActive && !state.bandStarted) {
      startWeddingBand(ctx);
    }

    const movingH = Math.abs(ctx.hero.vx) > 5 || Boolean(ctx.input.left ^ ctx.input.right);
    state.noise = state.volume + (movingH ? 2 : 0);

    // Non-blocking profiler callback: brief top-55% edge-hesitation callout near charpai edge
    if (state.edgeCalloutFrames > 0) {
      state.edgeCalloutFrames -= 1;
    }
    const pauseTileX = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5);
    if (!state.edgeCalloutDone && ctx.hero.grounded && !movingH && pauseTileX >= 4.2 && pauseTileX <= 9.6) {
      state.edgePauseFrames += 1;
      if (state.edgePauseFrames >= 16) {
        state.edgeCalloutDone = true;
        state.edgeCalloutFrames = 110;
      }
    } else if (movingH) {
      state.edgePauseFrames = 0;
    }

    // Deterministic scaled footstep taps so SFX gain modulation is directly audible
    if (ctx.hero.grounded && movingH) {
      if (state.footstepCooldown <= 0) {
        ctx.audio.sfx('footstep', { volume: 0.45 });
        state.footstepCooldown = 14;
      } else {
        state.footstepCooldown -= 1;
      }
    } else {
      state.footstepCooldown = 0;
    }

    // Active lethal chappal projectile flight (deterministic frame progress)
    if (state.chappal) {
      const p = state.chappal;
      p.elapsed += dt;
      const u = Math.min(1, p.elapsed / p.duration);
      const targetX = ctx.hero.x + ctx.hero.w * 0.5;
      const targetY = ctx.hero.y + ctx.hero.h * 0.5;

      p.x = p.startX + (targetX - p.startX) * u;
      const arcLift = p.kind === 'chacha' ? Math.sin(u * Math.PI) * 28 : 0;
      p.y = p.startY + (targetY - p.startY) * u - arcLift;
      p.angle += p.spinRate * dt;

      const dist = Math.hypot(p.x - targetX, p.y - targetY);
      if (u >= 1 || (u >= 0.45 && dist <= 16)) {
        if (p.kind === 'chacha') {
          ctx.die('Chacha ki neend, tumhara shor.', 'kaun_hai_re', { reason: 'chacha' });
        } else {
          ctx.die('Mummy ko sab pata hota hai.', 'mummy_scream', { reason: 'mummy' });
        }
      }
      return;
    }

    // 1. Chacha wake meter: x in [6, 20] & N >= 8 -> +1.0/s, else -2.0/s
    const heroTileX = pxToTileX(ctx.hero.x + ctx.hero.w * 0.5);
    if (heroTileX >= CHACHA_ZONE_MIN_X && heroTileX <= CHACHA_ZONE_MAX_X && state.noise >= 8) {
      state.chachaBar = Math.min(1, state.chachaBar + CHACHA_FILL_PER_S * dt);
    } else {
      state.chachaBar = Math.max(0, state.chachaBar - BAR_DRAIN_PER_S * dt);
    }
    state.widgets.chacha?.setValue(state.chachaBar * 100);

    if (state.chachaBar >= 1 && !state.chachaThrown) {
      state.chachaThrown = true;
      state.chachaState = 'awake';
      ctx.audio.meme('kaun_hai_re');

      const startX = tx(14) - 22;
      const startY = CHARPAI_RECT.y - 34;
      state.chappal = {
        kind: 'chacha',
        startX,
        startY,
        x: startX,
        y: startY,
        elapsed: 0,
        duration: CHACHA_CHAPPAL_FLIGHT_S,
        angle: 0,
        spinRate: 24,
      };
      return;
    }

    // 2. Sannata bar: appears on first N <= 2, fills at 1/1.2 per s while N <= 2, else drains 2.0/s
    if (state.noise <= 2) {
      if (!state.sannataShown) {
        state.sannataShown = true;
        state.widgets.sannata = ctx.hud.bar({
          id: 'sannata-mummy',
          label: 'SANNATA',
          iconSvg: MUMMY_ICON_SVG,
          max: 100,
          value: 0,
          variant: 'sannata',
          slideIn: true,
          stack: 'top-right',
        });
        // Play on meme channel so it lands with full comic punch even when band slider is at 0
        ctx.audio.playOptionalOrFallback('itna_sannata', 'vine_boom', {
          channel: AUDIO_CHANNELS.MEME,
        });
        ctx.narrator.roast('Itna sannata kyun hai, beta?', { duration: 2.0 });
      }
      state.sannataBar = Math.min(1, state.sannataBar + SANNATA_FILL_PER_S * dt);
    } else if (state.sannataShown) {
      state.sannataBar = Math.max(0, state.sannataBar - BAR_DRAIN_PER_S * dt);
    }
    state.widgets.sannata?.setValue(state.sannataBar * 100);
    state.widgets.sannata?.setDangerShake(state.sannataBar >= 0.6 && !state.mummyThrown);

    if (state.sannataBar >= 1 && !state.mummyThrown) {
      state.mummyThrown = true;
      const startX = tx(30) + 28;
      const startY = Math.max(70, ctx.hero.y + ctx.hero.h * 0.45);
      state.chappal = {
        kind: 'mummy',
        startX,
        startY,
        x: startX,
        y: startY,
        elapsed: 0,
        duration: MUMMY_CHAPPAL_FLIGHT_S,
        angle: 0,
        spinRate: -38,
      };
    }
  },

  onDeath(ctx, cause) {
    stopWeddingBandAndRestoreAudio(ctx);
    unbindKeys();

    if (cause?.reason === 'chacha') {
      ctx.audio.sfx('chappal_slap');
      return {
        roast: 'Chacha ki neend, tumhara shor.',
        reason: 'chacha',
        soundKey: 'kaun_hai_re',
        continuePlayingKey: 'kaun_hai_re',
      };
    }

    if (cause?.reason === 'mummy') {
      ctx.audio.sfx('chappal_slap');
      return {
        roast: 'Mummy ko sab pata hota hai.',
        reason: 'mummy',
        soundKey: 'mummy_scream',
      };
    }

    return null;
  },

  onExit(ctx) {
    stopWeddingBandAndRestoreAudio(ctx);
    unbindKeys();
    ctx.narrator.roast('Goldilocks bhi proud hai.', { duration: 2.8 });
    return true;
  },

  dispose(ctx) {
    stopWeddingBandAndRestoreAudio(ctx);
    unbindKeys();
    state.chappal = null;
  },

  getDebugInfo() {
    const zone = state.noise >= 8 ? 'LOUD>=8' : state.noise <= 2 ? 'SILENT<=2' : 'SAFE';
    return [
      `Vol: ${state.volume}/10 | Noise N=${state.noise} (${zone})`,
      `Chacha: ${Math.round(state.chachaBar * 100)}% | Sannata: ${
        state.sannataShown ? `${Math.round(state.sannataBar * 100)}%` : 'hidden'
      }`,
    ];
  },

  drawBackground(ctx, g) {
    drawShamianaBackground(g);
    drawMarigoldToran(g);
    void ctx;
  },

  draw(ctx, g) {
    drawCharpai(g);
    if (state.chachaState === 'awake') {
      drawAngryAwakeChacha(g, ctx.elapsed);
    } else {
      drawSleepingChacha(g, ctx.elapsed, state.chachaBar);
    }
    if (state.sannataShown && state.sannataBar >= 0.6 && !state.mummyThrown) {
      drawRightEdgeMummyWarning(g, ctx.elapsed, ctx.hero);
    }
    if (state.chappal) {
      drawFlyingChappal(g, state.chappal);
    }
  },

  drawForeground(ctx, g) {
    void ctx;
    if (state.edgeCalloutFrames > 0) {
      const x = 290;
      const y = 102;
      const w = 380;
      const h = 28;
      g.save();
      g.fillStyle = COLORS.INK;
      g.fillRect(x + 3, y + 3, w, h);
      g.fillStyle = '#FFFDF8';
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 2.5;
      g.fillRect(x, y, w, h);
      g.strokeRect(x, y, w, h);
      g.fillStyle = COLORS.HAZARD_VERMILION;
      g.fillRect(x + 5, y + 5, 6, h - 10);
      g.fillStyle = COLORS.INK;
      g.font = '800 10.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(
        i18n.pick('HESITATING AT THE EDGE?', 'KINARE PE SOCH RAHA HAI?'),
        x + w * 0.5 + 3,
        y + h * 0.5 + 0.5
      );
      g.restore();
    }
  },
};

export default levelSannata;
