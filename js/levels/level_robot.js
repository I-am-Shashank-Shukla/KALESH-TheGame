import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, rectTiles } = tiles;

const REFRESH_FRAMES = Math.round(1.2 * 60); // 72 frames (1.2s deterministic)
const LOCK_WARN_FRAMES = 45;
const BANNER_FLASH_FRAMES = 96; // 1.6s banner highlight after Round 1 fail

const PAD_WIDTH_TILES = 1.2;
const PAD_SENSOR_H_TILES = 0.6;
const PAD_VISUAL_H_TILES = 0.5;
const PAD_CENTERS_TILES = Object.freeze([5, 15, 25]);

const FLOOR_RECT = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
});

const SPAWN_POS = Object.freeze({
  x: tx(1),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const VERIFY_RECT = Object.freeze({
  ...rectTiles({ x: 27, y: 0, w: 1.5, h: 0.5 }),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 29, y: 0, w: 1.0, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: true,
});

// Canvas reCAPTCHA layout bounds (keeps 960x540 Paper-Ink crisp above floor pads)
const WIDGET_X = 16;
const WIDGET_W = 928;
const HEADER_Y = 12;
const HEADER_H = 64;
const CARD_Y = 84;
const CARD_H = 268;
const CARD_BOTTOM = CARD_Y + CARD_H; // 352px (cleanly above EXIT label, door, hero & floor pads)

function buildPadList() {
  return PAD_CENTERS_TILES.map((centerX, idx) => {
    const id = idx + 1;
    const xTiles = centerX - PAD_WIDTH_TILES * 0.5;
    return {
      id,
      label: `P${id}`,
      cardLabel: `T${id}`,
      centerX,
      sensorRect: rectTiles({
        x: xTiles,
        y: 0,
        w: PAD_WIDTH_TILES,
        h: PAD_SENSOR_H_TILES,
      }),
      visualRect: rectTiles({
        x: xTiles,
        y: 0,
        w: PAD_WIDTH_TILES,
        h: PAD_VISUAL_H_TILES,
      }),
      selected: false,
      inside: false,
      cooldownFrames: 0,
      pressAnim: 0,
    };
  });
}

function makeState() {
  return {
    round: 1, // 1 = Auto-Rickshaw (T1), Cow (T2 + 1.5t tail in T3); 2 = Cow (T1 + 1.5t tail in T2), Cow-Print Sofa (T3)
    pads: buildPadList(),
    refreshActive: false,
    refreshFrames: 0,
    slideProgress: 0, // 0 = Round 1 positions, 1 = Round 2 positions (-10 tiles slide)
    bannerFlashFrames: 0,
    bannerMsg: '',
    bannerIsError: false,
    verifyInside: false,
    verifyFlashFrames: 0,
    verifySuccess: false,
    doorUnlocked: false,
    unlockPopProgress: 0,
    lockShakeFrames: 0,
    lockWarnCooldownFrames: 0,
    zap: null,
  };
}

let state = makeState();

function easeInOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function setExitLocked(ctx, locked) {
  const exitObj = ctx.world?.exit || ctx.raw?.level?.exit;
  if (exitObj) {
    exitObj.disabled = Boolean(locked);
  }
}

function resolveDeathSound(ctx, optKey, fallbackKey) {
  if (ctx.audio.hasSound(optKey)) return optKey;
  ctx.audio.warnWishlistOnce(optKey);
  return fallbackKey;
}

function getSelectionSignature() {
  const ids = state.pads.filter((p) => p.selected).map((p) => p.id);
  return {
    ids,
    has1: state.pads[0].selected,
    has2: state.pads[1].selected,
    has3: state.pads[2].selected,
    isEmpty: ids.length === 0,
    isRound2Valid:
      state.pads[0].selected &&
      state.pads[1].selected &&
      !state.pads[2].selected,
    label: ids.length ? ids.map((id) => `P${id}`).join(',') : 'EMPTY',
  };
}

function clearPadSelection() {
  for (const pad of state.pads) {
    pad.selected = false;
    pad.pressAnim = 0.6;
  }
}

function triggerElectricZap(ctx, roast, soundKey, reason) {
  state.zap = {
    x: ctx.hero.x + ctx.hero.w * 0.5,
    y: ctx.hero.y + ctx.hero.h * 0.4,
    elapsed: 0,
    roast,
  };
  state.verifyFlashFrames = 36;
  ctx.audio.sfx('wrong', { volume: 0.72 });
  ctx.renderer.triggerShake(9, 0.22);
  ctx.die(roast, soundKey, { reason });
}

function handleVerifyPressed(ctx) {
  if (state.refreshActive || state.doorUnlocked) return;

  const sel = getSelectionSignature();
  state.verifyFlashFrames = 30;

  // Empty selection always electrocutes immediately (both Round 1 and Round 2)
  if (sel.isEmpty) {
    const soundKey = resolveDeathSound(ctx, 'computer_virus', 'khatam_tata');
    triggerElectricZap(
      ctx,
      'Khali dabba? Robot pakda gaya.',
      soundKey,
      'bot_empty'
    );
    return;
  }

  // Round 1 non-empty submission: non-lethal troll -> "Please try again." + 1.2s refresh slide
  if (state.round === 1) {
    state.round = 2;
    state.refreshActive = true;
    state.refreshFrames = REFRESH_FRAMES;
    state.bannerMsg = 'Please try again.';
    state.bannerIsError = true;
    state.bannerFlashFrames = BANNER_FLASH_FRAMES;
    clearPadSelection();

    ctx.audio.sfx('wrong');
    ctx.audio.playOptionalOrFallback('captcha_fail', 'aayein', {
      channel: AUDIO_CHANNELS.MEME,
    });
    ctx.narrator.say('Please try again. Select all squares with COWS.');
    ctx.narrator.roast('Please try again. Phir se dekh dhyan se!', {
      duration: 2.6,
    });
    ctx.renderer.triggerShake(4, 0.14);
    return;
  }

  // Round 2 submission: only {P1, P2} (Cow body in T1 + 1.5t tail in T2; NOT T3 sofa) unlocks exit
  if (sel.isRound2Valid) {
    state.doorUnlocked = true;
    state.verifySuccess = true;
    state.unlockPopProgress = 1;
    state.bannerMsg = 'HUMAN VERIFIED ✓';
    state.bannerIsError = false;
    state.bannerFlashFrames = BANNER_FLASH_FRAMES;
    setExitLocked(ctx, false);

    ctx.audio.sfx('click', { volume: 1.0 });
    ctx.renderer.triggerShake(3, 0.1);
    ctx.narrator.say('HUMAN VERIFIED ✓ — Head to the exit door!');
    ctx.narrator.roast('Human verified! Door unlock ho gaya, nikal lo.', {
      duration: 2.6,
    });
    return;
  }

  // Wrong Round 2 non-empty submission -> lethal electric zap!
  if (sel.has3) {
    const soundKey = resolveDeathSound(ctx, 'shakal_dekhi', 'emotional_damage');
    triggerElectricZap(
      ctx,
      'Sofa ko gai samajh liya? ROBOT DETECTED.',
      soundKey,
      'robot'
    );
    return;
  }

  const soundKey = resolveDeathSound(ctx, 'shakal_dekhi', 'emotional_damage');
  triggerElectricZap(
    ctx,
    'ROBOT DETECTED. Chhutti kar.',
    soundKey,
    'robot'
  );
}

// ─── Paper-Ink Pure Canvas Drawing Helpers ──────────────────────────────────

function drawRoundedRect(g, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function drawRecaptchaHeader(g, elapsed) {
  g.save();

  // Offset tactile ink drop shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(WIDGET_X + 5, HEADER_Y + 5, WIDGET_W, HEADER_H);

  // Header fill flips briefly to Vermilion on Round 1 reject or Emerald on verify
  let headerFill = '#1D63ED';
  if (state.bannerFlashFrames > 0 && state.bannerIsError) {
    headerFill = Math.floor(state.bannerFlashFrames / 6) % 2 === 0 ? '#DC2626' : '#1D63ED';
  } else if (state.doorUnlocked) {
    headerFill = '#059669';
  }

  g.fillStyle = headerFill;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.fillRect(WIDGET_X, HEADER_Y, WIDGET_W, HEADER_H);
  g.strokeRect(WIDGET_X, HEADER_Y, WIDGET_W, HEADER_H);

  // Left instructions
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#DBEAFE';
  g.font = '700 12px "JetBrains Mono", monospace';
  g.fillText('Select all squares with', WIDGET_X + 18, HEADER_Y + 20);

  g.fillStyle = '#FFFFFF';
  g.font = '800 26px "Space Grotesk", sans-serif';
  g.fillText('COWS', WIDGET_X + 18, HEADER_Y + 46);

  // Center dynamic feedback pill ("Please try again." / Round badge / Verified)
  const centerMsg = state.refreshActive
    ? 'PLEASE TRY AGAIN. REFRESHING...'
    : state.bannerFlashFrames > 0
      ? state.bannerMsg.toUpperCase()
      : state.doorUnlocked
        ? 'VERIFIED HUMAN — PROCEED TO EXIT'
        : `ROUND ${state.round}/2 — WALK PADS TO TOGGLE T1–T3, STEP ON VERIFY`;

  g.fillStyle =
    state.refreshActive || (state.bannerFlashFrames > 0 && state.bannerIsError)
      ? '#FEE2E2'
      : state.doorUnlocked
        ? '#D1FAE5'
        : 'rgba(15, 23, 42, 0.28)';
  drawRoundedRect(g, WIDGET_X + 206, HEADER_Y + 17, 578, 32, 6);
  g.fill();
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle =
    state.refreshActive || (state.bannerFlashFrames > 0 && state.bannerIsError)
      ? '#991B1B'
      : state.doorUnlocked
        ? '#065F46'
        : '#FFFFFF';
  g.font = '700 13px "JetBrains Mono", monospace';
  g.fillText(centerMsg, WIDGET_X + 206 + 289, HEADER_Y + 34);

  // Right white reCAPTCHA emblem card with rotating arrows
  const badgeX = WIDGET_X + WIDGET_W - 62;
  const badgeY = HEADER_Y + 8;
  g.fillStyle = '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  drawRoundedRect(g, badgeX, badgeY, 50, 50, 6);
  g.fill();
  g.stroke();

  // Spinning double arrows inside emblem
  const spin = state.refreshActive
    ? (1 - state.refreshFrames / REFRESH_FRAMES) * Math.PI * 6
    : elapsed * 0.25;
  g.save();
  g.translate(badgeX + 25, badgeY + 20);
  g.rotate(spin);
  g.lineWidth = 3;
  g.strokeStyle = '#2563EB';
  g.beginPath();
  g.arc(0, 0, 10, 0.25, Math.PI * 1.15);
  g.stroke();
  g.strokeStyle = '#64748B';
  g.beginPath();
  g.arc(0, 0, 10, Math.PI + 0.25, Math.PI * 2.15);
  g.stroke();
  g.restore();

  g.fillStyle = COLORS.INK;
  g.font = '700 8px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.fillText('reCAPTCHA', badgeX + 25, badgeY + 42);

  // Deterministic refresh progress bar along header bottom edge
  if (state.refreshActive) {
    const pct = 1 - state.refreshFrames / REFRESH_FRAMES;
    g.fillStyle = '#FFD60A';
    g.fillRect(WIDGET_X + 2, HEADER_Y + HEADER_H - 6, (WIDGET_W - 4) * pct, 4);
  }

  g.restore();
}

function drawCardBackdropsAndScenery(g, elapsed) {
  const cardRegions = [
    { x: tx(0), w: tw(10), id: 1, sky: '#EFF6FF', meadow: '#DCFCE7' },
    { x: tx(10), w: tw(10), id: 2, sky: '#F0FDF4', meadow: '#BBF7D0' },
    { x: tx(20), w: tw(10), id: 3, sky: '#FEFCE8', meadow: '#FEF08A' },
  ];

  // Outer shadow behind entire 3-card container
  g.save();
  g.fillStyle = COLORS.INK;
  g.fillRect(WIDGET_X + 5, CARD_Y + 5, WIDGET_W, CARD_H);

  // Fill individual tile backgrounds
  for (let i = 0; i < cardRegions.length; i++) {
    const reg = cardRegions[i];
    const xStart = i === 0 ? WIDGET_X : reg.x;
    const xEnd = i === 2 ? WIDGET_X + WIDGET_W : reg.x + reg.w;
    const w = xEnd - xStart;

    g.fillStyle = reg.sky;
    g.fillRect(xStart, CARD_Y, w, CARD_H);

    // Subtle meadow horizon ground inside each card
    const groundY = CARD_Y + 190;
    g.fillStyle = reg.meadow;
    g.fillRect(xStart, groundY, w, CARD_BOTTOM - groundY);

    // Distant paper-ink clouds & horizon line
    g.fillStyle = '#FFFFFF';
    g.strokeStyle = 'rgba(20,20,20,0.22)';
    g.lineWidth = 1.5;
    const cloudDrift = Math.sin(elapsed * 0.4 + i * 2) * 5;
    drawRoundedRect(g, reg.x + 175 + cloudDrift, CARD_Y + 18, 74, 22, 11);
    g.fill();
    g.stroke();

    g.strokeStyle = 'rgba(20,20,20,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(xStart, groundY);
    g.lineTo(xEnd, groundY);
    g.stroke();
  }

  // Crisp vertical divider lines at exact tile borders x=10t (320px) & x=20t (640px)
  for (const splitX of [tx(10), tx(20)]) {
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(splitX, CARD_Y);
    g.lineTo(splitX, CARD_BOTTOM);
    g.stroke();

    // Subtle blue column guide continuing down to the floor
    g.save();
    g.setLineDash([5, 5]);
    g.strokeStyle = 'rgba(37, 99, 235, 0.36)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(splitX, CARD_BOTTOM + 2);
    g.lineTo(splitX, FLOOR_Y);
    g.stroke();
    g.restore();
  }

  g.restore();
}

function drawAutoRickshaw(g, cx, groundY, elapsed) {
  const rumble = Math.sin(elapsed * 18) * 1.1;
  g.save();
  g.translate(cx, groundY + rumble);

  // Soft ground shadow
  g.fillStyle = 'rgba(20, 20, 20, 0.18)';
  g.beginPath();
  g.ellipse(0, 6, 86, 10, 0, 0, Math.PI * 2);
  g.fill();

  // Rear engine tail puff
  g.fillStyle = '#E2E8F0';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  const puff = ((elapsed * 2) % 1);
  g.beginPath();
  g.arc(88 + puff * 18, -18 - puff * 10, 6 + puff * 5, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Main emerald lower body
  g.fillStyle = '#10B981';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(-72, -16);
  g.lineTo(-68, -66);
  g.lineTo(-22, -66);
  g.lineTo(-10, -48);
  g.lineTo(74, -48);
  g.quadraticCurveTo(84, -48, 82, -16);
  g.closePath();
  g.fill();
  g.stroke();

  // Bright marigold yellow canopy top
  g.fillStyle = '#FFD60A';
  g.beginPath();
  g.moveTo(-66, -66);
  g.quadraticCurveTo(-50, -124, -10, -126);
  g.lineTo(66, -124);
  g.quadraticCurveTo(80, -122, 80, -96);
  g.lineTo(76, -48);
  g.lineTo(50, -48);
  g.lineTo(50, -98);
  g.lineTo(-26, -98);
  g.lineTo(-32, -66);
  g.closePath();
  g.fill();
  g.stroke();

  // Open passenger cabin backdrop
  g.fillStyle = '#1F2937';
  g.fillRect(-16, -98, 66, 50);
  g.strokeRect(-16, -98, 66, 50);

  // Driver seat & backrest
  g.fillStyle = '#92400E';
  g.fillRect(10, -76, 36, 26);
  g.strokeRect(10, -76, 36, 26);

  // Windshield pane
  g.fillStyle = '#BAE6FD';
  g.beginPath();
  g.moveTo(-62, -68);
  g.lineTo(-50, -112);
  g.lineTo(-24, -112);
  g.lineTo(-30, -68);
  g.closePath();
  g.fill();
  g.stroke();

  // Front mudguard + round headlight
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.arc(-72, -44, 10, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Tiny "AUTO-420" yellow plate centered cleanly between both wheels
  g.fillStyle = '#FEF08A';
  g.fillRect(-26, -39, 52, 16);
  g.strokeRect(-26, -39, 52, 16);
  g.fillStyle = COLORS.INK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('AUTO-420', 0, -31);

  // Two visible chunky tires (front + rear)
  for (const wx of [-54, 52]) {
    g.fillStyle = '#1F2937';
    g.beginPath();
    g.arc(wx, -12, 18, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = '#E5E7EB';
    g.beginPath();
    g.arc(wx, -12, 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  g.restore();
}

/**
 * Draw our iconic spotted Cow anchored at `rearX` (in R1: ~19.7t, tail crossing x=20t to 21.5t;
 * in R2 after -10t slide: ~9.7t, tail crossing x=10t to 11.5t!).
 */
function drawSpottedCow(g, rearX, groundY, elapsed) {
  const sway = Math.sin(elapsed * 4.4) * 5;
  const chew = Math.sin(elapsed * 6.0) * 1.5;
  const blink = (elapsed % 3.4) > 3.24;

  g.save();
  g.translate(rearX, groundY);

  // Soft shadow under hooves (extends smoothly beneath cow body on left of rearX)
  g.fillStyle = 'rgba(20, 20, 20, 0.16)';
  g.beginPath();
  g.ellipse(-108, 6, 102, 10, 0, 0, Math.PI * 2);
  g.fill();

  // PROTRUDING TAIL — explicitly reaches +1.8t past rearX (+1.5t PAST the T2|T3 or T1|T2 card divider!)
  g.save();
  g.lineCap = 'round';
  // Tail shadow
  g.strokeStyle = 'rgba(20,20,20,0.16)';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(-6, -86);
  g.quadraticCurveTo(30, -84 + sway * 0.5, 50, -52 + sway);
  g.stroke();

  // Crisp ink-outlined tail rope
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(-6, -90);
  g.quadraticCurveTo(30, -90 + sway * 0.4, 52, -56 + sway);
  g.stroke();

  g.strokeStyle = '#FEFCE8';
  g.lineWidth = 4.5;
  g.beginPath();
  g.moveTo(-6, -90);
  g.quadraticCurveTo(30, -90 + sway * 0.4, 52, -56 + sway);
  g.stroke();

  // Puffy black ink tuft at exact tip (+56px right of rearX -> reaches +1.5t past card border)
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.ellipse(54, -54 + sway, 12, 7.5, 0.65, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.arc(52, -56 + sway, 2.6, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 4 sturdy legs & hooves
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3.5;
  const legXs = [-164, -140, -50, -24];
  for (let i = 0; i < legXs.length; i++) {
    const lx = legXs[i];
    g.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F3F4F6';
    g.fillRect(lx, -52, 16, 46);
    g.strokeRect(lx, -52, 16, 46);
    g.fillStyle = '#334155';
    g.fillRect(lx - 1, -12, 18, 12);
    g.strokeRect(lx - 1, -12, 18, 12);
  }

  // Pink udder peeking underneath belly
  g.fillStyle = '#FDA4AF';
  g.beginPath();
  g.ellipse(-66, -42, 20, 12, 0, 0, Math.PI);
  g.fill();
  g.stroke();

  // Chunky oblong cow body (rear at x=-4, shoulder at x=-188)
  g.fillStyle = '#FFFFFF';
  drawRoundedRect(g, -188, -126, 184, 84, 34);
  g.fill();
  g.stroke();

  // Bold organic Holstein black patches
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.ellipse(-122, -104, 24, 15, 0.25, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(-56, -80, 26, 18, -0.35, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(-16, -102, 12, 14, 0.2, 0, Math.PI * 2);
  g.fill();

  // Collar + brass cowbell
  g.fillStyle = '#EF4444';
  g.fillRect(-192, -108, 14, 42);
  g.strokeRect(-192, -108, 14, 42);
  g.fillStyle = '#FFD60A';
  g.beginPath();
  g.arc(-186, -60, 9, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Expressive head facing LEFT (well inside T2 in R1, well inside T1 in R2!)
  g.save();
  g.translate(-214, -106 + chew * 0.4);

  // Curved golden horns
  g.fillStyle = '#FDE68A';
  for (const hy of [-24, -14]) {
    g.beginPath();
    g.moveTo(4, hy);
    g.quadraticCurveTo(16, hy - 18, 28, hy - 10);
    g.quadraticCurveTo(18, hy - 4, 8, hy + 6);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Floppy side ear
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.ellipse(18, -8, 15, 7, -0.25, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Face skull
  g.fillStyle = '#FFFFFF';
  drawRoundedRect(g, -30, -24, 52, 50, 18);
  g.fill();
  g.stroke();

  // Black eye patch + big eye
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.ellipse(-6, -8, 12, 10, -0.2, 0, Math.PI * 2);
  g.fill();

  if (blink) {
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-12, -8);
    g.lineTo(-2, -8);
    g.stroke();
  } else {
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(-8, -9, 4.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.arc(-9, -9, 2.2, 0, Math.PI * 2);
    g.fill();
  }

  // Big pink snout + smile
  g.fillStyle = '#FBCFE8';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, -42, 6, 42, 26, 12);
  g.fill();
  g.stroke();

  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.arc(-30, 16, 2.6, 0, Math.PI * 2);
  g.arc(-14, 16, 2.6, 0, Math.PI * 2);
  g.fill();

  g.beginPath();
  g.arc(-22, 24, 6, 0.15, Math.PI - 0.15);
  g.stroke();

  g.restore();
  g.restore();
}

function drawCowPrintSofa(g, cx, groundY) {
  g.save();
  g.translate(cx, groundY);

  // Soft furniture shadow
  g.fillStyle = 'rgba(20, 20, 20, 0.18)';
  g.beginPath();
  g.ellipse(0, 6, 114, 10, 0, 0, Math.PI * 2);
  g.fill();

  // 4 angled oak wood legs (unmistakably furniture!)
  g.fillStyle = '#D97706';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  for (const [lx, skew] of [[-92, -6], [-50, -2], [44, 2], [86, 6]]) {
    g.beginPath();
    g.moveTo(lx, -18);
    g.lineTo(lx + 10, -18);
    g.lineTo(lx + 10 + skew, 0);
    g.lineTo(lx + skew, 0);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Backrest frame in white cow-print fabric
  g.fillStyle = '#FFFFFF';
  drawRoundedRect(g, -104, -112, 208, 76, 18);
  g.fill();
  g.stroke();

  // Cow spots on sofa backrest
  g.fillStyle = COLORS.INK;
  for (const [sx, sy, rx, ry, rot] of [
    [-64, -84, 18, 12, 0.3],
    [-12, -92, 14, 16, -0.2],
    [32, -80, 20, 12, 0.4],
    [72, -90, 14, 11, -0.4],
  ]) {
    g.beginPath();
    g.ellipse(sx, sy, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  }

  // Left & Right rolled armrests
  for (const ax of [-114, 84]) {
    g.fillStyle = '#F9FAFB';
    drawRoundedRect(g, ax, -78, 30, 62, 12);
    g.fill();
    g.stroke();
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.ellipse(ax + 15, -52, 7, 10, 0.25, 0, Math.PI * 2);
    g.fill();
  }

  // Two plush seat cushions
  for (const cxOffset of [-42, 42]) {
    g.fillStyle = '#FFFFFF';
    drawRoundedRect(g, cxOffset - 42, -50, 84, 26, 8);
    g.fill();
    g.stroke();
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.ellipse(cxOffset + (cxOffset < 0 ? -12 : 14), -37, 12, 7, -0.2, 0, Math.PI * 2);
    g.fill();
  }

  // Base skirt bar
  g.fillStyle = '#F3F4F6';
  g.fillRect(-98, -26, 196, 12);
  g.strokeRect(-98, -26, 196, 12);

  // Cute Vermilion throw pillow on right cushion
  g.save();
  g.translate(58, -68);
  g.rotate(0.18);
  g.fillStyle = '#FF3B30';
  drawRoundedRect(g, -20, -18, 40, 36, 8);
  g.fill();
  g.stroke();
  g.restore();

  // Tiny sofa tag badge
  g.fillStyle = '#FEF08A';
  drawRoundedRect(g, -46, -128, 92, 18, 5);
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  g.fillStyle = COLORS.INK;
  g.font = '800 9px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LUXE SOFA™', 0, -119);

  g.restore();
}

function drawSceneContent(g, elapsed) {
  const slideEase = easeInOutCubic(state.slideProgress);
  const shiftX = -slideEase * tw(10); // Smooth -10 tile shift from Round 1 -> Round 2
  const groundY = CARD_Y + 190;

  g.save();
  g.beginPath();
  g.rect(WIDGET_X + 2, CARD_Y + 2, WIDGET_W - 4, CARD_H - 4);
  g.clip();

  // Auto-rickshaw starts in T1 (cx = 5t), slides out left edge to -5t
  drawAutoRickshaw(g, tx(5) + shiftX, groundY, elapsed);

  // Cow rear sits at x = 19.7t in Round 1 (tail crosses 20t -> 21.5t into T3),
  // slides -10t to 9.7t in Round 2 (tail crosses 10t -> 11.5t into T2)!
  drawSpottedCow(g, tx(19.7) + shiftX, groundY, elapsed);

  // Cow-print sofa starts offscreen right (35t), slides -10t into T3 (cx = 25t)
  drawCowPrintSofa(g, tx(35) + shiftX, groundY);

  g.restore();
}

function drawCardForegroundOverlays(g) {
  g.save();

  // Draw crisp card selection border + mirrored top-left checkbox + bottom badge
  for (let i = 0; i < state.pads.length; i++) {
    const pad = state.pads[i];
    const xStart = i === 0 ? WIDGET_X : tx(i * 10);
    const xEnd = i === 2 ? WIDGET_X + WIDGET_W : tx((i + 1) * 10);
    const w = xEnd - xStart;

    if (pad.selected) {
      g.strokeStyle = '#2563EB';
      g.lineWidth = 6;
      g.strokeRect(xStart + 4, CARD_Y + 4, w - 8, CARD_H - 8);
    }

    // Top-left checkbox corner (mirrors Floor Pad state)
    const cbX = xStart + 12;
    const cbY = CARD_Y + 12;
    g.fillStyle = pad.selected ? '#2563EB' : '#FFFFFF';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    drawRoundedRect(g, cbX, cbY, 28, 28, 5);
    g.fill();
    g.stroke();

    if (pad.selected) {
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 3.5;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(cbX + 6, cbY + 15);
      g.lineTo(cbX + 12, cbY + 21);
      g.lineTo(cbX + 22, cbY + 8);
      g.stroke();
    }

    // Card corner label pill next to checkbox ("T1", "T2", "T3")
    g.fillStyle = pad.selected ? '#DBEAFE' : '#FFFFFF';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    drawRoundedRect(g, cbX + 34, cbY + 2, 34, 24, 5);
    g.fill();
    g.stroke();

    g.fillStyle = COLORS.INK;
    g.font = '800 12px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(pad.cardLabel, cbX + 51, cbY + 14);

    // Bottom mirrored checkbox pill aligned directly above floor pad center
    const mirrorX = tx(pad.centerX) - 24;
    const mirrorY = CARD_BOTTOM - 30;
    g.fillStyle = pad.selected ? '#2563EB' : '#FFFFFF';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    drawRoundedRect(g, mirrorX, mirrorY, 48, 22, 5);
    g.fill();
    g.stroke();

    g.fillStyle = pad.selected ? '#FFFFFF' : COLORS.INK;
    g.font = '700 11px "JetBrains Mono", monospace';
    g.fillText(pad.selected ? `☑ P${pad.id}` : `☐ P${pad.id}`, tx(pad.centerX), mirrorY + 11);
  }

  // Outer card frame ink outline
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(WIDGET_X, CARD_Y, WIDGET_W, CARD_H);

  g.restore();
}

function drawPadsAndVerify(g, elapsed) {
  g.save();

  for (const pad of state.pads) {
    const r = pad.visualRect;
    const sink = (pad.inside ? 4 : 0) + pad.pressAnim * 3;
    const plateY = r.y + sink;
    const plateH = Math.max(8, r.h - sink);

    // Base recessed socket
    g.fillStyle = COLORS.INK;
    g.fillRect(r.x - 2, FLOOR_Y - 5, r.w + 4, 5);

    // Pressure plate body
    g.fillStyle = pad.selected ? '#2563EB' : '#EFECE4';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    drawRoundedRect(g, r.x, plateY, r.w, plateH, 4);
    g.fill();
    g.stroke();

    // Label directly on plate
    g.fillStyle = pad.selected ? '#FFFFFF' : COLORS.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(pad.label, r.x + r.w * 0.5, plateY + plateH * 0.55);
  }

  // VERIFY button pad (x=27..28.5, h=0.5t)
  const vSink = state.verifyInside ? 4 : 0;
  const vy = VERIFY_RECT.y + vSink;
  const vh = Math.max(8, VERIFY_RECT.h - vSink);

  let vFill = '#2563EB';
  if (state.doorUnlocked) {
    vFill = '#10B981';
  } else if (state.verifyFlashFrames > 0) {
    vFill = Math.floor(state.verifyFlashFrames / 4) % 2 === 0 ? '#FF3B30' : '#FFD60A';
  }

  g.fillStyle = COLORS.INK;
  g.fillRect(VERIFY_RECT.x - 2, FLOOR_Y - 5, VERIFY_RECT.w + 4, 5);

  g.fillStyle = vFill;
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  drawRoundedRect(g, VERIFY_RECT.x, vy, VERIFY_RECT.w, vh, 4);
  g.fill();
  g.stroke();

  // Floating crisp "VERIFY" flag above button pad so it never clips
  const flagBob = state.doorUnlocked ? 0 : Math.sin(elapsed * 4.5) * 2;
  const flagCx = VERIFY_RECT.x + VERIFY_RECT.w * 0.5;
  const flagY = VERIFY_RECT.y - 22 + flagBob;
  g.fillStyle = state.doorUnlocked ? '#D1FAE5' : '#FFFFFF';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  drawRoundedRect(g, flagCx - 26, flagY, 52, 17, 4);
  g.fill();
  g.stroke();

  g.fillStyle = state.doorUnlocked ? '#065F46' : COLORS.INK;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(state.doorUnlocked ? 'OK ✓' : 'VERIFY', flagCx, flagY + 8.5);

  g.restore();
}

function drawDoorLockOverlay(g, elapsed) {
  const door = EXIT_DOOR;
  const cx = door.x + door.w * 0.5;
  const cy = door.y + door.h * 0.5;

  g.save();
  if (!state.doorUnlocked) {
    const shake =
      state.lockShakeFrames > 0
        ? Math.sin(elapsed * 48) * 3
        : 0;

    // Crossed barrier bars across locked door
    g.strokeStyle = '#FF3B30';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(door.x + 4, door.y + 8);
    g.lineTo(door.x + door.w - 4, door.y + door.h - 8);
    g.moveTo(door.x + door.w - 4, door.y + 8);
    g.lineTo(door.x + 4, door.y + door.h - 8);
    g.stroke();

    // Padlock icon centered on door
    g.translate(cx + shake, cy);
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, -8, 6.5, Math.PI, 0);
    g.stroke();

    g.fillStyle = '#FFD60A';
    drawRoundedRect(g, -9, -4, 18, 15, 3);
    g.fill();
    g.stroke();

    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.arc(0, 3, 2, 0, Math.PI * 2);
    g.fill();
  } else if (state.unlockPopProgress > 0) {
    const spread = (1 - state.unlockPopProgress) * 28;
    const alpha = state.unlockPopProgress;
    g.globalAlpha = alpha;
    g.fillStyle = '#FFD60A';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const ang = (Math.PI * 0.5) * i + 0.4;
      const sx = cx + Math.cos(ang) * (10 + spread);
      const sy = cy + Math.sin(ang) * (10 + spread);
      g.fillRect(sx - 3, sy - 3, 6, 6);
      g.strokeRect(sx - 3, sy - 3, 6, 6);
    }
  }
  g.restore();
}

function drawElectricZap(g, zap) {
  if (!zap) return;
  const vCx = VERIFY_RECT.x + VERIFY_RECT.w * 0.5;
  const vTop = VERIFY_RECT.y;
  const t = zap.elapsed;
  const flicker = Math.floor(t * 24) % 2 === 0;

  g.save();
  // Soft cyan flash halo on hero
  g.fillStyle = flicker ? 'rgba(250, 204, 21, 0.35)' : 'rgba(56, 189, 248, 0.32)';
  g.beginPath();
  g.arc(zap.x, zap.y, 44, 0, Math.PI * 2);
  g.fill();

  // Jagged comic electric bolts from header & VERIFY to hero
  const sources = [
    { sx: vCx, sy: vTop },
    { sx: WIDGET_X + WIDGET_W - 60, sy: HEADER_Y + HEADER_H },
  ];
  for (let sIdx = 0; sIdx < sources.length; sIdx++) {
    const src = sources[sIdx];
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(src.sx, src.sy);
    for (let seg = 1; seg <= 4; seg++) {
      const ratio = seg / 5;
      const jx = src.sx + (zap.x - src.sx) * ratio + Math.sin(t * 36 + seg * 2.1 + sIdx) * 14;
      const jy = src.sy + (zap.y - src.sy) * ratio + Math.cos(t * 32 + seg * 1.7 + sIdx) * 12;
      g.lineTo(jx, jy);
    }
    g.lineTo(zap.x, zap.y);
    g.stroke();

    g.strokeStyle = flicker ? '#FACC15' : '#38BDF8';
    g.lineWidth = 3.5;
    g.stroke();
  }

  // Comic "ZAP!" pill
  g.fillStyle = '#FEF08A';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2.5;
  drawRoundedRect(g, zap.x - 28, zap.y - 54, 56, 22, 6);
  g.fill();
  g.stroke();
  g.fillStyle = COLORS.INK;
  g.font = '800 12px "Space Grotesk", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('ZAP! ⚡', zap.x, zap.y - 43);

  g.restore();
}

const levelRobot = {
  slug: 'robot',
  slot: 4,
  id: 4,
  code: 'LVL 04',
  name: 'Main Robot Nahi Hoon',
  narratorIntro: 'reCAPTCHA: Select all squares with COWS.',
  narratorShame: 'Behold your captcha fails. Even a toaster passed.',
  narratorZeroDeath: 'Human verified! AI could never spot that tail.',
  clearTitle: 'HUMAN VERIFIED! 🤖❌',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Gai ki poonch agle dabbe mein ghus rahi hai! Full jump maar ke pads bachaao — khali ya galat dabba dabaya toh VERIFY bijli marega!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...FLOOR_RECT }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Khali dabba? Robot pakda gaya.',
    'ROBOT DETECTED. Chhutti kar.',
    'Sofa ko gai samajh liya? ROBOT DETECTED.',
  ],

  init(ctx) {
    state = makeState();
    setExitLocked(ctx, true);
    ctx.narrator.say('reCAPTCHA: Select all squares with COWS.');
  },

  onRespawn(ctx) {
    state = makeState();
    setExitLocked(ctx, true);
    ctx.narrator.say('reCAPTCHA: Select all squares with COWS.');
  },

  update(ctx, dt) {
    if (state.zap) {
      state.zap.elapsed += dt;
    }

    if (state.bannerFlashFrames > 0) state.bannerFlashFrames -= 1;
    if (state.verifyFlashFrames > 0) state.verifyFlashFrames -= 1;
    if (state.lockShakeFrames > 0) state.lockShakeFrames -= 1;
    if (state.lockWarnCooldownFrames > 0) state.lockWarnCooldownFrames -= 1;
    if (state.unlockPopProgress > 0) {
      state.unlockPopProgress = Math.max(0, state.unlockPopProgress - dt * 3.5);
    }

    // Advance deterministic 1.2s (72-frame) refresh slide from Round 1 to Round 2
    if (state.refreshActive) {
      state.refreshFrames = Math.max(0, state.refreshFrames - 1);
      state.slideProgress = 1 - state.refreshFrames / REFRESH_FRAMES;
      if (state.refreshFrames === 0) {
        state.refreshActive = false;
        state.slideProgress = 1;
        ctx.audio.playOptionalOrFallback('rajpal_shock', 'vine_boom', {
          channel: AUDIO_CHANNELS.MEME,
        });
      }
    }

    // One-way latched pad triggers P1 (5), P2 (15), P3 (25) — full jump clears 0.6t sensor!
    for (const pad of state.pads) {
      if (pad.cooldownFrames > 0) pad.cooldownFrames -= 1;
      if (pad.pressAnim > 0) pad.pressAnim = Math.max(0, pad.pressAnim - dt * 6);

      const overlapping = rectsOverlap(ctx.hero, pad.sensorRect);
      if (overlapping) {
        if (!pad.inside && pad.cooldownFrames === 0 && !state.refreshActive) {
          pad.selected = !pad.selected;
          pad.pressAnim = 1;
          ctx.audio.sfx('click', { volume: 0.78 });
        }
        pad.inside = true;
      } else {
        if (pad.inside) {
          pad.cooldownFrames = 2;
        }
        pad.inside = false;
      }
    }

    // Edge-triggered VERIFY trigger pad at x=27..28.5
    const overlapsVerify = rectsOverlap(ctx.hero, VERIFY_RECT);
    if (overlapsVerify) {
      if (!state.verifyInside) {
        state.verifyInside = true;
        handleVerifyPressed(ctx);
      }
    } else {
      state.verifyInside = false;
    }

    // Gentle non-lethal rattle if hero reaches door before unlocking it
    if (!state.doorUnlocked && rectsOverlap(ctx.hero, EXIT_DOOR)) {
      state.lockShakeFrames = 14;
      if (state.lockWarnCooldownFrames === 0) {
        state.lockWarnCooldownFrames = LOCK_WARN_FRAMES;
        ctx.audio.sfx('click', { volume: 0.55 });
        ctx.narrator.roast('Door locked! Pehle VERIFY pad pe jaao.', { duration: 1.8 });
      }
    }
  },

  onDeath(ctx, cause) {
    void ctx;
    if (cause?.reason === 'bot_empty' || cause?.reason === 'robot') {
      return {
        roast: cause.roast,
        reason: cause.reason,
        soundKey: cause.soundKey,
      };
    }
    return null;
  },

  onExit(ctx) {
    if (!state.doorUnlocked) {
      return false;
    }
    ctx.narrator.roast('Human verified! Certified not a toaster.', { duration: 2.8 });
    return true;
  },

  dispose() {
    state.zap = null;
  },

  getDebugInfo() {
    const sel = getSelectionSignature();
    const remS = (state.refreshFrames / 60).toFixed(2);
    return [
      `Round: ${state.round}/2 | Selected: {${sel.label}}`,
      `Refresh: ${state.refreshActive ? `${remS}s` : 'idle'} | Door: ${
        state.doorUnlocked ? 'UNLOCKED' : 'LOCKED'
      }`,
    ];
  },

  drawBackground(ctx, g) {
    drawRecaptchaHeader(g, ctx.elapsed);
    drawCardBackdropsAndScenery(g, ctx.elapsed);
    drawSceneContent(g, ctx.elapsed);
    drawCardForegroundOverlays(g);
  },

  draw(ctx, g) {
    drawPadsAndVerify(g, ctx.elapsed);
    drawDoorLockOverlay(g, ctx.elapsed);
    drawElectricZap(g, state.zap);
  },
};

export default levelRobot;
