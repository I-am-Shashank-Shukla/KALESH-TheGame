import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, rectTiles, pxToTileYFromFloor } = tiles;

// Physics-adjusted 1.45 * k step heights (+2.90t rise vs 3.651t max apex guarantees fair full-jump clearance)
const STEP_INC_TILES = 1.45;
const RIGHT_WALL_TOP_TILES = Number((STEP_INC_TILES * 5).toFixed(2)); // 7.25 tiles (flush with Slot 5)
const TELEGRAPH_FRAMES = Math.round(0.8 * 60); // 48 frames (0.8s)
const UNREAD_FRAMES = Math.round(2.0 * 60); // 120 frames (2.0s)
const GOOD_NIGHT_WARN_FRAMES = Math.round(11.0 * 60); // 660 frames (11.0s)
const GOOD_NIGHT_SLAM_FRAMES = Math.round(12.0 * 60); // 720 frames (12.0s)
const THORN_H_TILES = 0.5;

const CONTACTS_CONFIG = Object.freeze([
  { id: 1, xTiles: 3.0, name: '1: Bua Ji', initials: 'BJ', bg: '#FDE68A' },
  { id: 2, xTiles: 5.5, name: '2: Family Grp', initials: 'FG', bg: '#BBF7D0' },
  {
    id: 3,
    xTiles: 8.0,
    name: '3: Sharma Uncle',
    initials: 'SU',
    bg: '#BFDBFE',
    isSharma: true,
    subLabel: 'last seen: 2019',
  },
  { id: 4, xTiles: 10.5, name: '4: Chintu', initials: 'CH', bg: '#FBCFE8' },
  { id: 5, xTiles: 13.0, name: '5: Boss Ji', initials: 'BS', bg: '#FED7AA' },
]);

const CONTACT_Y_TILES = 1.2;
const CONTACT_RADIUS_TILES = 0.6;

const FLOOR_RECT = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
});

const RIGHT_WALL_RECT = Object.freeze({
  ...rectTiles({ x: 24.5, y: 0, w: 1.5, h: RIGHT_WALL_TOP_TILES }),
  type: 'solid',
  customRender: true,
  label: 'wall',
});

const SPAWN_POS = Object.freeze({
  x: tx(1),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.5, y: 0, w: 1.4, h: 2 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function buildSlotSpecs() {
  return [1, 2, 3, 4, 5].map((k) => {
    const xStartTiles = 12.5 + 2 * k;
    const widthTiles = 2.0;
    const heightTiles = Number((STEP_INC_TILES * k).toFixed(2));
    return {
      k,
      isGhost: k === 3,
      xStartTiles,
      widthTiles,
      heightTiles,
      rect: rectTiles({ x: xStartTiles, y: 0, w: widthTiles, h: heightTiles }),
    };
  });
}

const SLOT_SPECS = Object.freeze(buildSlotSpecs());
const GOOD_NIGHT_MIN_X = tx(14);
const GOOD_NIGHT_MAX_X = tx(26);

function makeState() {
  return {
    contacts: CONTACTS_CONFIG.map((cfg) => ({
      ...cfg,
      cx: tx(cfg.xTiles),
      cy: tyFromFloor(CONTACT_Y_TILES, 0),
      r: tw(CONTACT_RADIUS_TILES),
      touched: false,
      touchElapsed: 0,
    })),
    slots: SLOT_SPECS.map((spec) => ({
      ...spec,
      phase: 'empty', // 'empty' | 'telegraph' | 'landed'
      telegraphFrames: 0,
      unreadFrames: 0,
      isRead: false,
      bluePopProgress: 0,
      slamPopProgress: 0,
      thornHazard: null,
      platformRef: null,
      ghostFallCount: 0,
      wasInGhostBody: false,
    })),
    curseStarted: false,
    curseFrames: 0,
    warned11s: false,
    goodNightTelegraph: false,
    goodNightSlammed: false,
    goodNightDropProgress: 0,
    timerBar: null,
  };
}

let state = makeState();

function circleOverlapsRect(cx, cy, r, rect) {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= r * r;
}

function setupHudTimer(ctx) {
  state.timerBar = ctx.hud.bar({
    id: 'forward-badluck-bar',
    label: 'BURA LUCK IN',
    min: 0,
    max: GOOD_NIGHT_SLAM_FRAMES,
    value: GOOD_NIGHT_SLAM_FRAMES,
    variant: 'yellow',
    stack: 'top-right',
    formatValue: (v) => `${(Math.max(0, v) / 60).toFixed(1)}s`,
  });
}

function triggerContact(ctx, contact) {
  if (contact.touched) return;
  contact.touched = true;

  // Start the 12.0s Bura Luck clock on the very first contact touched
  if (!state.curseStarted) {
    state.curseStarted = true;
    state.curseFrames = 0;
  }

  if (contact.isSharma) {
    ctx.audio.playOptionalOrFallback('seen_zone', 'aayein', {
      channel: AUDIO_CHANNELS.MEME,
    });
    ctx.narrator.roast('Sharma Uncle ne seen nahi kiya.', { duration: 1.8 });
  } else {
    ctx.audio.playOptionalOrFallback('whatsapp_ping', 'click', {
      channel: AUDIO_CHANNELS.SFX,
    });
  }

  const slot = state.slots[contact.id - 1];
  if (!slot || slot.phase !== 'empty') return;

  slot.phase = 'telegraph';
  slot.telegraphFrames = 0;

  ctx.timers.after(TELEGRAPH_FRAMES, () => {
    landPosterSlot(ctx, slot);
  });
}

function landPosterSlot(ctx, slot) {
  if (slot.phase !== 'telegraph') return;
  slot.phase = 'landed';
  slot.slamPopProgress = 0;
  ctx.audio.sfx('vine_boom');
  ctx.renderer.triggerShake(5, 0.14);

  if (slot.isGhost) {
    // Sharma Uncle: dotted hollow ghost frame only — NO solid platform, NO thorns, eternal grey ticks!
    slot.isRead = false;
    return;
  }

  // Crush check against hero before making column solid
  if (rectsOverlap(ctx.hero, slot.rect)) {
    ctx.die('Good Morning ne hi good night kar diya.', 'bone_crack', {
      reason: 'crush',
    });
    return;
  }

  const plat = {
    ...slot.rect,
    type: 'solid',
    customRender: true,
    label: `slot${slot.k}`,
    slotIndex: slot.k,
  };
  slot.platformRef = plat;
  ctx.world.platforms.push(plat);

  const thornH = th(THORN_H_TILES);
  const thorn = {
    id: `forward-thorns-${slot.k}`,
    x: slot.rect.x,
    y: slot.rect.y - thornH,
    w: slot.rect.w,
    h: thornH,
    type: 'spikes',
    direction: 'up',
    hidden: true,
    disabled: false,
    sound: 'ghop_ghop',
    reason: 'thorns',
    roast: 'Blue tick ka sabr nahi tha.',
  };
  slot.thornHazard = thorn;
  ctx.world.hazards.push(thorn);

  slot.unreadFrames = 0;
  ctx.timers.after(UNREAD_FRAMES, () => {
    if (slot.phase !== 'landed' || slot.isRead) return;
    slot.isRead = true;
    slot.bluePopProgress = 1;
    if (slot.thornHazard) {
      slot.thornHazard.disabled = true;
    }
    ctx.audio.sfx('click', { volume: 0.7 });
  });
}

function triggerGoodNightSlam(ctx) {
  if (state.goodNightSlammed) return;
  state.goodNightSlammed = true;
  state.goodNightDropProgress = 1;
  ctx.renderer.triggerShake(10, 0.22);

  if (
    ctx.hero.x + ctx.hero.w > GOOD_NIGHT_MIN_X &&
    ctx.hero.x < GOOD_NIGHT_MAX_X
  ) {
    ctx.die('Bura luck confirmed. 7 saal.', 'khatam_tata', { reason: 'badluck' });
  }
}

// ─── Pure Canvas Paper-Ink Art Renderers ──────────────────────────────────────

function drawSubtleForwardBg(g) {
  g.save();
  g.strokeStyle = 'rgba(20, 20, 20, 0.08)';
  g.fillStyle = 'rgba(226, 219, 203, 0.45)';
  g.lineWidth = 1.5;

  // Faint comic WhatsApp wallpaper motifs (cups, suns, chat bubbles) on drafting paper
  const badges = [
    { x: tx(2.5), y: tyFromFloor(9.5), label: 'GM!' },
    { x: tx(7.2), y: tyFromFloor(12.2), label: '☀' },
    { x: tx(12.0), y: tyFromFloor(10.0), label: '✓✓' },
    { x: tx(18.5), y: tyFromFloor(12.6), label: '☕' },
    { x: tx(25.2), y: tyFromFloor(11.4), label: '🙏' },
  ];

  g.font = '700 13px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const b of badges) {
    g.beginPath();
    g.roundRect(b.x - 18, b.y - 12, 36, 24, 6);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(20, 20, 20, 0.22)';
    g.fillText(b.label, b.x, b.y + 0.5);
    g.fillStyle = 'rgba(226, 219, 203, 0.45)';
  }

  g.restore();
}

function drawRightWall(g) {
  const w = RIGHT_WALL_RECT;
  g.save();

  g.fillStyle = COLORS.INK;
  g.fillRect(w.x + 4, w.y + 4, w.w, w.h);

  g.fillStyle = '#E5DFD2';
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.fillRect(w.x, w.y, w.w, w.h);
  g.strokeRect(w.x, w.y, w.w, w.h);

  // Subtle brick seams
  g.strokeStyle = 'rgba(20, 20, 20, 0.22)';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let by = w.y + 24; by < w.y + w.h - 10; by += 24) {
    g.moveTo(w.x + 3, by);
    g.lineTo(w.x + w.w - 3, by);
  }
  g.stroke();

  g.restore();
}

function drawSlotOutlinesAndTelegraphs(g, elapsed) {
  g.save();
  for (const slot of state.slots) {
    if (slot.phase === 'empty' || slot.phase === 'telegraph') {
      const r = slot.rect;
      g.save();
      g.strokeStyle = slot.phase === 'telegraph' ? COLORS.HAZARD_VERMILION : 'rgba(20, 20, 20, 0.28)';
      g.lineWidth = slot.phase === 'telegraph' ? 2.5 : 2;
      g.setLineDash([6, 5]);
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.setLineDash([]);

      g.fillStyle = slot.phase === 'telegraph' ? COLORS.HAZARD_VERMILION : 'rgba(20, 20, 20, 0.42)';
      g.font = '700 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const label = slot.isGhost ? `SLOT ${slot.k} (?)` : `SLOT ${slot.k}`;
      g.fillText(label, r.x + r.w * 0.5, r.y + Math.min(20, r.h * 0.5));
      g.restore();
    }

    if (slot.phase === 'telegraph') {
      const r = slot.rect;
      const p = Math.min(1, slot.telegraphFrames / TELEGRAPH_FRAMES);
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 20);
      // Dark floor shadow telegraph
      g.fillStyle = `rgba(20, 20, 20, ${(0.22 + 0.45 * p).toFixed(2)})`;
      g.fillRect(r.x + 2, FLOOR_Y - 10, r.w - 4, 10);

      // Dropping target indicator
      const ringY = Math.max(20, r.y - 44 * (1 - p));
      g.fillStyle = COLORS.HAZARD_VERMILION;
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(r.x + r.w * 0.5, ringY + 14 + pulse * 4);
      g.lineTo(r.x + r.w * 0.5 - 9, ringY + pulse * 4);
      g.lineTo(r.x + r.w * 0.5 + 9, ringY + pulse * 4);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
  g.restore();
}

function drawDoubleTicks(g, x, y, blue, scale = 1) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.strokeStyle = blue ? '#0EA5E9' : '#64748B';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  // First check
  g.moveTo(-10, 0);
  g.lineTo(-6.5, 3.5);
  g.lineTo(0, -4);
  // Second check
  g.moveTo(-4, 0.5);
  g.lineTo(-0.5, 3.5);
  g.lineTo(6.5, -4);
  g.stroke();
  g.restore();
}

function drawThornsOrFlowers(g, slot, elapsed) {
  const r = slot.rect;
  const x0 = r.x;
  const topY = r.y;
  const w = r.w;
  const thornH = th(THORN_H_TILES);

  g.save();
  if (!slot.isRead) {
    // Lethal thorny rose vines sticking up across top face
    const count = 4;
    const segW = w / count;
    for (let i = 0; i < count; i++) {
      const sx = x0 + i * segW;
      const midX = sx + segW * 0.5;
      // Sharp thorn triangles
      g.fillStyle = '#15803D';
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx + 2, topY);
      g.lineTo(midX, topY - thornH);
      g.lineTo(sx + segW - 2, topY);
      g.closePath();
      g.fill();
      g.stroke();

      // Crimson spiky rose bud tip
      g.fillStyle = COLORS.HAZARD_VERMILION;
      g.beginPath();
      g.arc(midX, topY - thornH + 4, 4.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  } else {
    // Retracted harmless smiling blooms flush on top lip
    const bloomPop = Math.sin(slot.bluePopProgress * Math.PI) * 5;
    const count = 3;
    for (let i = 0; i < count; i++) {
      const bx = x0 + ((i + 0.5) * w) / count;
      const by = topY - 4 - bloomPop;
      g.fillStyle = '#10B981';
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(bx - 5, topY - 2, 4, 2, -0.3, 0, Math.PI * 2);
      g.ellipse(bx + 5, topY - 2, 4, 2, 0.3, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.fillStyle = i % 2 === 0 ? '#F472B6' : '#FACC15';
      g.beginPath();
      g.arc(bx, by, 4.2 + Math.sin(elapsed * 4 + i) * 0.3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }
  g.restore();
}

function drawLandedPosters(g, elapsed) {
  g.save();
  for (const slot of state.slots) {
    if (slot.phase !== 'landed') continue;
    const r = slot.rect;

    if (slot.isGhost) {
      // Sharma Uncle dotted ghost frame — hollow non-solid, eternal grey ticks!
      g.save();
      g.fillStyle = 'rgba(255, 255, 255, 0.48)';
      g.fillRect(r.x, r.y, r.w, r.h);

      g.strokeStyle = '#64748B';
      g.lineWidth = 2.5;
      g.setLineDash([7, 5]);
      g.strokeRect(r.x, r.y, r.w, r.h);
      g.setLineDash([]);

      g.fillStyle = '#475569';
      g.font = '700 10px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('GHOST', r.x + r.w * 0.5, r.y + 22);
      g.fillText('UNREAD', r.x + r.w * 0.5, r.y + 36);

      drawDoubleTicks(g, r.x + r.w - 13, r.y + r.h - 11, false, 1);
      g.restore();
      continue;
    }

    // Solid Good Morning Poster Column
    const squash = slot.slamPopProgress < 1 ? Math.sin(slot.slamPopProgress * Math.PI) * 3 : 0;
    const drawY = r.y + squash;
    const drawH = r.h - squash;

    g.fillStyle = COLORS.INK;
    g.fillRect(r.x + 4, drawY + 4, r.w, drawH);

    // Card background
    g.fillStyle = '#FFFBEB';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.fillRect(r.x, drawY, r.w, drawH);

    // Golden sunrise rays inside top half of card
    g.save();
    g.beginPath();
    g.rect(r.x + 2, drawY + 2, r.w - 4, drawH - 4);
    g.clip();

    const sunCx = r.x + r.w * 0.5;
    const sunCy = drawY + Math.min(46, drawH * 0.65);
    g.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    g.lineWidth = 2;
    for (let a = -Math.PI; a <= 0; a += Math.PI / 5) {
      g.beginPath();
      g.moveTo(sunCx, sunCy);
      g.lineTo(sunCx + Math.cos(a) * 32, sunCy + Math.sin(a) * 32);
      g.stroke();
    }
    g.fillStyle = '#FACC15';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(sunCx, sunCy, 11, Math.PI, 0);
    g.fill();
    g.stroke();

    // Small decorative corner rose in poster card
    g.fillStyle = '#FB7185';
    g.beginPath();
    g.arc(r.x + 12, drawY + drawH - 12, 5, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Micro "Forwarded many times" pill at top
    g.fillStyle = '#FEF3C7';
    g.fillRect(r.x + 4, drawY + 4, r.w - 8, 13);
    g.fillStyle = COLORS.INK;
    g.font = '700 7.5px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('↪ FORWARDED', r.x + r.w * 0.5, drawY + 11);

    if (drawH >= 64) {
      g.font = '800 9.5px "Space Grotesk", sans-serif';
      g.fillStyle = '#B45309';
      g.fillText('GOOD', r.x + r.w * 0.5, drawY + 56);
      g.fillText('MORNING', r.x + r.w * 0.5, drawY + 68);
    }

    g.restore();

    // Outer crisp 3px ink border
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 3;
    g.strokeRect(r.x, drawY, r.w, drawH);

    // Bottom-right WhatsApp double ticks (Grey while unread, popping Blue when read)
    const popScale = slot.bluePopProgress > 0 ? 1 + Math.sin(slot.bluePopProgress * Math.PI) * 0.4 : 1;
    drawDoubleTicks(g, r.x + r.w - 13, drawY + drawH - 11, slot.isRead, popScale);

    // Thorns vs Flowers on top surface
    drawThornsOrFlowers(g, slot, elapsed);
  }
  g.restore();
}

function drawContacts(g, elapsed) {
  g.save();
  for (const c of state.contacts) {
    const bob = c.touched ? 0 : Math.sin(elapsed * 4 + c.id * 1.1) * 3;
    const cy = c.cy + bob;
    const radius = 15;

    g.save();
    g.globalAlpha = c.touched ? 0.45 : 1;

    // Offset ink shadow
    g.fillStyle = COLORS.INK;
    g.beginPath();
    g.arc(c.cx + 2.5, cy + 2.5, radius, 0, Math.PI * 2);
    g.fill();

    // Avatar circle
    g.fillStyle = c.touched ? '#D1FAE5' : c.bg;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(c.cx, cy, radius, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Initials / Checkmark
    g.fillStyle = COLORS.INK;
    g.font = '800 10px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(c.touched ? '✓' : c.initials, c.cx, cy + 0.5);

    // Contact name pill underneath
    const labelW = c.isSharma ? 86 : 68;
    const lx = c.cx - labelW * 0.5;
    const ly = cy + radius + 5;
    g.fillStyle = COLORS.CARD_WHITE;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 1.8;
    g.fillRect(lx, ly, labelW, 14);
    g.strokeRect(lx, ly, labelW, 14);

    g.fillStyle = COLORS.INK;
    g.font = '700 8px "JetBrains Mono", monospace';
    g.fillText(c.name, c.cx, ly + 7.5);

    if (c.isSharma) {
      // Micro label "last seen: 2019" neatly below name pill
      g.fillStyle = '#475569';
      g.font = '700 7.5px "JetBrains Mono", monospace';
      g.fillText(c.subLabel, c.cx, ly + 21);

      // Animated "typing..." bubble above Sharma Uncle
      const dots = '.'.repeat(1 + (Math.floor(elapsed * 3.5) % 3));
      const bx = c.cx - 32;
      const by = cy - radius - 26;
      g.fillStyle = '#DCFCE7';
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 1.8;
      g.beginPath();
      g.roundRect(bx, by, 64, 18, 5);
      g.fill();
      g.stroke();

      g.fillStyle = '#15803D';
      g.font = '700 8.5px "JetBrains Mono", monospace';
      g.fillText(`typing${dots}`, c.cx, by + 9.5);
    }

    g.restore();
  }
  g.restore();
}

function drawGoodNightOverlay(g, elapsed) {
  const x = GOOD_NIGHT_MIN_X;
  const w = GOOD_NIGHT_MAX_X - GOOD_NIGHT_MIN_X;

  if (state.goodNightTelegraph && !state.goodNightSlammed) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 24);
    g.save();
    g.fillStyle = `rgba(255, 59, 48, ${(0.12 + 0.14 * pulse).toFixed(2)})`;
    g.fillRect(x, 0, w, FLOOR_Y);

    g.strokeStyle = COLORS.HAZARD_VERMILION;
    g.lineWidth = 3;
    g.setLineDash([10, 6]);
    g.strokeRect(x, 4, w, FLOOR_Y - 8);
    g.setLineDash([]);

    g.fillStyle = COLORS.INK;
    g.fillRect(x + w * 0.5 - 122, 42, 248, 28);
    g.fillStyle = COLORS.HAZARD_VERMILION;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    g.fillRect(x + w * 0.5 - 124, 40, 248, 28);
    g.strokeRect(x + w * 0.5 - 124, 40, 248, 28);
    g.fillStyle = COLORS.CARD_WHITE;
    g.font = '800 13px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('⚠ GOOD NIGHT SLAM INCOMING!', x + w * 0.5, 54);
    g.restore();
  }

  if (state.goodNightSlammed) {
    const t = Math.min(1, state.goodNightDropProgress);
    const h = FLOOR_Y * t;
    g.save();
    g.fillStyle = COLORS.INK;
    g.fillRect(x + 5, 5, w, h);

    g.fillStyle = '#1E1B4B';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 4;
    g.fillRect(x, 0, w, h);
    g.strokeRect(x, 0, w, h);

    if (t > 0.35) {
      const cx = x + w * 0.5;
      const cy = Math.min(FLOOR_Y * 0.44, h * 0.5);
      // Bright yellow crescent moon
      g.fillStyle = '#FDE047';
      g.beginPath();
      g.arc(cx - 8, cy - 42, 24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1E1B4B';
      g.beginPath();
      g.arc(cx + 2, cy - 48, 20, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = '#FDE047';
      g.font = '800 28px "Space Grotesk", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('GOOD NIGHT 🌙', cx, cy + 10);

      g.fillStyle = '#E0E7FF';
      g.font = '700 14px "JetBrains Mono", monospace';
      g.fillText('Sweet Dreams — 7 Saal Bura Luck!', cx, cy + 40);
    }
    g.restore();
  }
}

const levelForward = {
  slug: 'forward',
  slot: 5,
  id: 5,
  code: 'LVL 05',
  name: 'Forward Karo, Warna Bura Luck',
  narratorIntro: 'FORWARD TO 5 CONTACTS IN 12s OR 7 YEARS BAD LUCK 🙏',
  narratorShame: 'Behold: every unread rose and Sharma Uncle ghost trap.',
  narratorZeroDeath: 'Good Morning. Forward Champion certified.',
  clearTitle: 'Good Morning. Aap Jeet Gaye! ☀️',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Grey tick pe kaante hain — blue tick hone ka wait karo! Aur Sharma Uncle (Slot 3) kabhi seen nahi karenge, Slot 2 se seedha Slot 4 pe FULL jump maaro!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...FLOOR_RECT }, { ...RIGHT_WALL_RECT }],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'Blue tick ka sabr nahi tha.',
    'Good Morning ne hi good night kar diya.',
    'Bura luck confirmed. 7 saal.',
  ],

  init(ctx) {
    state = makeState();
    ctx.narrator.say('FORWARD TO 5 CONTACTS IN 12s OR 7 YEARS BAD LUCK 🙏');
    setupHudTimer(ctx);
  },

  onRespawn(ctx) {
    ctx.audio.stopMeme('ammi_bacha');
    state = makeState();
    ctx.narrator.say('FORWARD TO 5 CONTACTS IN 12s OR 7 YEARS BAD LUCK 🙏');
    setupHudTimer(ctx);
  },

  update(ctx, dt) {
    // 1. Check 5 floating contact triggers
    for (const c of state.contacts) {
      if (!c.touched && circleOverlapsRect(c.cx, c.cy, c.r, ctx.hero)) {
        triggerContact(ctx, c);
      }
    }

    // 2. Advance slot visual animations deterministically
    for (const slot of state.slots) {
      if (slot.phase === 'telegraph') {
        slot.telegraphFrames += 1;
      } else if (slot.phase === 'landed') {
        slot.slamPopProgress = Math.min(1, slot.slamPopProgress + dt * 5);
        if (slot.bluePopProgress > 0) {
          slot.bluePopProgress = Math.max(0, slot.bluePopProgress - dt * 2.8);
        }
        if (slot.phase === 'landed' && !slot.isGhost && !slot.isRead) {
          slot.unreadFrames += 1;
        }
      }
    }

    // 3. Slot 3 Sharma Uncle non-lethal ghost fall-through detection
    const slot3 = state.slots[2];
    if (slot3 && slot3.phase === 'landed') {
      const r = slot3.rect;
      const heroCenterX = ctx.hero.x + ctx.hero.w * 0.5;
      const feetYUp = pxToTileYFromFloor(ctx.hero.y + ctx.hero.h);
      const insideGhostCols = heroCenterX >= r.x && heroCenterX <= r.x + r.w;
      const insideGhostBody =
        insideGhostCols &&
        !ctx.hero.grounded &&
        feetYUp <= slot3.heightTiles + 0.1 &&
        feetYUp >= 0.4;

      if (insideGhostBody && !slot3.wasInGhostBody && ctx.hero.vy > 20) {
        slot3.wasInGhostBody = true;
        slot3.ghostFallCount += 1;
        ctx.audio.meme('sad_violin');
        ctx.narrator.roast('Typing... aur neeche gir gaye.', { duration: 2.1 });
      } else if (!insideGhostCols || ctx.hero.grounded) {
        slot3.wasInGhostBody = false;
      }
    }

    // 4. Advance Bura Luck 12.0s frame-counted countdown once first contact touched
    if (state.curseStarted && !state.goodNightSlammed) {
      state.curseFrames += 1;
      const remaining = Math.max(0, GOOD_NIGHT_SLAM_FRAMES - state.curseFrames);
      state.timerBar?.setValue(
        remaining,
        state.curseFrames >= GOOD_NIGHT_WARN_FRAMES
          ? 'GOOD NIGHT!'
          : 'BURA LUCK IN'
      );

      if (state.curseFrames >= GOOD_NIGHT_WARN_FRAMES && !state.warned11s) {
        state.warned11s = true;
        state.goodNightTelegraph = true;
        ctx.audio.playOptionalOrFallback('ammi_bacha', 'bhag_arjun', {
          channel: AUDIO_CHANNELS.MEME,
        });
      }

      if (state.curseFrames >= GOOD_NIGHT_SLAM_FRAMES) {
        triggerGoodNightSlam(ctx);
      }
    } else if (state.goodNightSlammed) {
      state.goodNightDropProgress = Math.min(1, state.goodNightDropProgress + dt * 7);
    }
  },

  onDeath(ctx, cause) {
    ctx.audio.stopMeme('ammi_bacha');
    if (cause?.reason === 'crush') {
      return {
        roast: 'Good Morning ne hi good night kar diya.',
        reason: 'crush',
        soundKey: 'bone_crack',
      };
    }
    if (cause?.reason === 'thorns') {
      return {
        roast: 'Blue tick ka sabr nahi tha.',
        reason: 'thorns',
        soundKey: 'ghop_ghop',
      };
    }
    if (cause?.reason === 'badluck') {
      return {
        roast: 'Bura luck confirmed. 7 saal.',
        reason: 'badluck',
        soundKey: 'khatam_tata',
      };
    }
    void ctx;
    return null;
  },

  onExit(ctx) {
    ctx.audio.stopMeme('ammi_bacha');
    ctx.narrator.roast('Good Morning. Aap jeet gaye.', { duration: 2.8 });
    return true;
  },

  dispose(ctx) {
    ctx?.audio?.stopMeme('ammi_bacha');
    state.timerBar = null;
  },

  getDebugInfo() {
    const slotSummary = state.slots
      .map((s) => `${s.k}:${s.phase === 'landed' ? (s.isGhost ? 'ghost' : s.isRead ? 'blue' : 'grey') : s.phase}`)
      .join(' ');
    const remS = Math.max(0, (GOOD_NIGHT_SLAM_FRAMES - state.curseFrames) / 60).toFixed(1);
    return [`Luck: ${remS}s | ${slotSummary}`];
  },

  drawBackground(ctx, g) {
    drawSubtleForwardBg(g);
    void ctx;
  },

  draw(ctx, g) {
    drawRightWall(g);
    drawSlotOutlinesAndTelegraphs(g, ctx.elapsed);
    drawLandedPosters(g, ctx.elapsed);
    drawContacts(g, ctx.elapsed);
    drawGoodNightOverlay(g, ctx.elapsed);
  },
};

export default levelForward;
