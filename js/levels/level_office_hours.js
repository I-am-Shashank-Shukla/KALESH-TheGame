import { AUDIO_CHANNELS } from '../audio.js';
import { COLORS, PHYSICS } from '../config.js';
import { tiles } from '../utils/tiles.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw, th, rectTiles } = tiles;

// ─── Calibrated Corporate Turnstile Schedule (30 x 16.875 tiles) ────────────
// Backtested with KALESH locked run speed (MAX_RUN_SPEED = 315 px/s = 9.84375t/s):
// - From spawnX = 2.5t (front = 3.375t), continuous Right sprint hits gate front (25.0t)
//   at exact frame 135 -> T_run = 2.25s (9 x 0.25s strides).
// - Gate opens at T_open = T_run + 0.25s = 2.50s (150 frames = 10 x 0.25s beats).
// - Gate closes permanently at T_close = T_open + 0.75s = 3.25s (195 frames).

const TURNSTILE_X = 25.0;
const TURNSTILE_W = 0.4; // 25.0 .. 25.4
const BEAT_FRAMES = 15; // 0.25s @ 60Hz
const TOTAL_BEATS_BEFORE_OPEN = 10; // 10 x 0.25s = 2.50s
const T_RUN_FRAMES = 135; // 2.25s (9 x 0.25s)
const T_OPEN_FRAMES = 150; // 2.50s
const T_CLOSE_FRAMES = 195; // 3.25s (0.75s open window)

const INK_DARK = '#1E1D1A';
const DANGER_RED = '#F04E36';

// Exact deterministic 0.25s running stride positions (frames 15..135) measured from physics.js
const STRIDE_PRINT_X_TILES = Object.freeze([
  4.583, 7.044, 9.505, 11.966, 14.427, 16.888, 19.349, 21.81, 24.271,
]);

const FLOOR_RECT = Object.freeze({
  x: tx(0),
  y: tyFromFloor(0, 0),
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  label: 'OFFICE LOBBY FLOOR',
});

const SPAWN_POS = Object.freeze({
  x: tx(2.5),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const EXIT_DOOR = Object.freeze({
  ...rectTiles({ x: 28.125, y: 0, w: 1.5, h: 2.0 }),
  fake: false,
  hidden: false,
  disabled: false,
});

function buildTurnstileGate() {
  return {
    id: 'office-turnstile-gate',
    label: 'TURNSTILE GATE',
    x: tx(TURNSTILE_X),
    y: 0,
    w: tw(TURNSTILE_W),
    h: FLOOR_Y,
    broken: false,
    type: 'solid',
    customRender: true,
  };
}

function makeState() {
  return {
    frameCount: 0,
    isOpen: false,
    permanentlyClosed: false,
    openCuePlayed: false,
    openBadgeFrames: 0,
    armAngle: 0,
    armSpinVel: 0,
    stampText: '',
    stampX: 0,
    stampY: 0,
    rejectedType: null, // 'early' | 'late' | null
    gatePlat: buildTurnstileGate(),
    disposed: false,
  };
}

let state = makeState();

function playCorporateChime(ctx, kind) {
  const ac = ctx?.audio?.ctx;
  if (!ac || !ctx.audio.unlocked || ctx.audio.muted) return;
  try {
    const dest = ctx.audio.masterGain || ac.destination;
    const now = ac.currentTime;

    if (kind === 'open') {
      // Crisp 2-note corporate approval chime (A5 -> E6)
      [880, 1318.5].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        const t0 = now + idx * 0.085;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.18, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t0);
        osc.stop(t0 + 0.24);
      });
    } else if (kind === 'boing') {
      // Bouncy spring boing for early turnstile bump
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.26);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (kind === 'cutoff') {
      // Crisp corporate desk buzz for arrived late
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.setValueAtTime(125, now + 0.1);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  } catch {
    // Ignore optional synth failure
  }
}

function triggerTurnstileReject(ctx, isLate) {
  state.rejectedType = isLate ? 'late' : 'early';
  state.armSpinVel = isLate ? -26 : -18;

  const hero = ctx.hero;
  hero.vx = isLate ? -220 : -260;
  hero.vy = isLate ? -210 : -220;
  hero.grounded = false;

  state.stampText = isLate ? 'REJECTED — LATE' : 'REJECTED — EARLY';
  state.stampX = Math.max(tx(10), Math.min(tx(23.5), hero.x - 36));
  state.stampY = tyFromFloor(4.4, 0);

  ctx.renderer.triggerShake(9, 0.2);

  if (isLate) {
    playCorporateChime(ctx, 'cutoff');
    ctx.triggerDeath('You arrived after the party.', 'captcha_fail', { reason: 'too_late' });
  } else {
    playCorporateChime(ctx, 'boing');
    ctx.triggerDeath('Bro arrived before opening.', 'bonk', { reason: 'too_early' });
  }
}

// ─── Tactile Paper-Ink Corporate Visuals ─────────────────────────────────────

function drawLobbyBackdropAndClues(g) {
  g.save();

  // Subtle corporate glass lobby panels & wall trim
  g.strokeStyle = 'rgba(20, 20, 20, 0.08)';
  g.lineWidth = 2;
  for (let wx = tx(4); wx <= tx(22); wx += tw(4.5)) {
    g.strokeRect(wx, tyFromFloor(8.0, 0), tw(3.8), th(8.0));
  }

  // 10 Quarter-Second Beat Timing Notches (10 x 0.25s = 2.50s = T_open)
  // Positioned cleanly below F3 box & Clue Pill, left of NEXT OPENING board
  const barX = tx(4.2);
  const notchW = 46;
  const gap = 8;
  const notchY = tyFromFloor(9.5, 0);
  const notchH = 26;
  const elapsedBeats = Math.floor(state.frameCount / BEAT_FRAMES);

  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  for (let b = 0; b < TOTAL_BEATS_BEFORE_OPEN; b++) {
    const nx = barX + b * (notchW + gap);
    const isBeatOne = b === 0;
    const ticked = state.frameCount >= (b + 1) * BEAT_FRAMES;
    const activeBeat = !state.isOpen && !state.permanentlyClosed && elapsedBeats === b;

    if (isBeatOne) {
      // Highlighted empty opening pause slot [ 1 BEAT ]
      const pulse = activeBeat && Math.floor(state.frameCount / 4) % 2 === 0;
      g.fillStyle = ticked ? '#FEF08A' : pulse ? '#FFE8A3' : '#FAF6E8';
      g.fillRect(nx, notchY, notchW, notchH);

      g.strokeStyle = '#D97706';
      g.lineWidth = 2.2;
      g.setLineDash([4, 3]);
      g.strokeRect(nx, notchY, notchW, notchH);
      g.setLineDash([]);

      // Tiny pause dot + "1 BEAT" micro-tag
      g.fillStyle = activeBeat ? '#B45309' : '#92400E';
      g.beginPath();
      g.arc(nx + notchW * 0.5, notchY + notchH * 0.5, 4, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = '#92400E';
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.fillText('1 BEAT', nx + notchW * 0.5, notchY - 8);
    } else {
      // Notches 2..10 match the 9 floor stride beats!
      g.fillStyle = ticked ? '#10B981' : activeBeat ? '#FDE047' : COLORS.CARD_WHITE;
      g.fillRect(nx, notchY, notchW, notchH);
      g.strokeStyle = COLORS.INK;
      g.lineWidth = 2;
      g.strokeRect(nx, notchY, notchW, notchH);

      g.fillStyle = ticked ? COLORS.CARD_WHITE : INK_DARK;
      g.font = '800 10px "JetBrains Mono", monospace';
      g.fillText(String(b + 1), nx + notchW * 0.5, notchY + notchH * 0.5 + 0.5);
    }
  }

  g.restore();
}

function drawFloorShoeprints(g) {
  g.save();
  // 9 Floor Shoeprints rendered over solid floor surface showing exact 0.25s strides (2.25s total)
  for (let i = 0; i < STRIDE_PRINT_X_TILES.length; i++) {
    const sx = tx(STRIDE_PRINT_X_TILES[i]);
    const stepSide = i % 2 === 0 ? -1 : 1;
    const sy = FLOOR_Y + (stepSide < 0 ? 13 : 23);

    g.fillStyle = 'rgba(30, 29, 26, 0.34)';
    g.strokeStyle = 'rgba(30, 29, 26, 0.65)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(sx + 6, sy, 7.5, 3.6, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.ellipse(sx - 4, sy, 4, 3.2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}

function drawCorporateTurnstile(g) {
  const gx = tx(TURNSTILE_X);
  const gw = tw(TURNSTILE_W);
  const cx = gx + gw * 0.5;
  const bodyTop = FLOOR_Y - th(3.2);
  const bodyH = th(3.2);

  g.save();

  // Full-height subtle corporate laser scanner beam from ceiling y=0 down to turnstile pedestal
  if (!state.isOpen) {
    g.fillStyle = state.permanentlyClosed
      ? 'rgba(240, 78, 54, 0.14)'
      : 'rgba(240, 78, 54, 0.1)';
    g.fillRect(gx + 2, 0, gw - 4, bodyTop);
    g.strokeStyle = DANGER_RED;
    g.lineWidth = 2;
    g.setLineDash([7, 5]);
    g.beginPath();
    g.moveTo(cx, 0);
    g.lineTo(cx, bodyTop);
    g.stroke();
    g.setLineDash([]);
  } else {
    g.strokeStyle = 'rgba(16, 185, 129, 0.35)';
    g.lineWidth = 2;
    g.setLineDash([5, 7]);
    g.beginPath();
    g.moveTo(cx, 0);
    g.lineTo(cx, bodyTop);
    g.stroke();
    g.setLineDash([]);
  }

  // Turnstile Metallic/Paper-Ink Pedestal Housing
  g.fillStyle = COLORS.INK;
  g.fillRect(gx - 2 + 4, bodyTop + 4, gw + 4, bodyH);
  g.fillStyle = '#D4CFC3';
  g.fillRect(gx - 2, bodyTop, gw + 4, bodyH);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(gx - 2, bodyTop, gw + 4, bodyH);

  // Glowing ID-Card Scanner Pad
  g.fillStyle = state.isOpen ? '#10B981' : DANGER_RED;
  g.fillRect(gx - 1, bodyTop + 12, gw + 2, 14);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 2;
  g.strokeRect(gx - 1, bodyTop + 12, gw + 2, 14);

  // Tiny "STRICTLY ON TIME" / "LUNCH BREAK IN 0.75s" corporate sticker on pedestal side
  g.save();
  g.translate(gx - 38, FLOOR_Y - 46);
  g.rotate(-0.08);
  g.fillStyle = '#FEF08A';
  g.fillRect(-34, -14, 68, 28);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 1.8;
  g.strokeRect(-34, -14, 68, 28);
  g.fillStyle = INK_DARK;
  g.font = '800 7px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LUNCH BREAK', 0, -5);
  g.fillText('IN 0.75s ONLY', 0, 5);
  g.restore();

  // Metallic Tripod Barrier Arms (folded neatly up when OPEN, blocking across path when CLOSED)
  const hubX = cx;
  const hubY = FLOOR_Y - 48;
  const armLen = 36;
  const targetAngle = state.isOpen ? -Math.PI * 0.45 : 0;
  const baseAngle = state.rejectedType ? state.armAngle : targetAngle;

  g.save();
  g.translate(hubX, hubY);
  for (let arm = 0; arm < 2; arm++) {
    const a = baseAngle + arm * (state.isOpen ? -0.25 : 0.42);
    const x2 = Math.cos(a) * -armLen;
    const y2 = Math.sin(a) * -armLen;
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(x2, y2);
    g.stroke();

    g.strokeStyle = state.isOpen ? '#A7F3D0' : '#F1F5F9';
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(x2, y2);
    g.stroke();
  }
  // Hub bolt
  g.fillStyle = COLORS.INK;
  g.beginPath();
  g.arc(0, 0, 6.5, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // World-space Corporate Display Board ("NEXT OPENING") cleanly pinned above gate track
  drawTurnstileHeaderBoard(g, cx);

  // Brief floating green checkmark badge when gate opens
  if (state.openBadgeFrames > 0) {
    const floatY = bodyTop - 32 - (36 - state.openBadgeFrames) * 0.4;
    g.fillStyle = '#10B981';
    g.strokeStyle = COLORS.INK;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(cx, floatY, 15, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = COLORS.CARD_WHITE;
    g.font = '800 16px "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('✓', cx, floatY + 1);
  }

  g.restore();
}

function drawTurnstileHeaderBoard(g, gateCx) {
  const boardW = 216;
  const boardH = 54;
  const bx = Math.min(tx(29.3) - boardW, gateCx - boardW * 0.5);
  const by = tyFromFloor(8.7, 0);

  g.save();
  // Hard offset shadow
  g.fillStyle = COLORS.INK;
  g.fillRect(bx + 4, by + 4, boardW, boardH);

  // Board surface
  g.fillStyle = state.isOpen
    ? '#ECFDF5'
    : state.permanentlyClosed
      ? '#FEF2F2'
      : COLORS.CARD_WHITE;
  g.fillRect(bx, by, boardW, boardH);
  g.strokeStyle = COLORS.INK;
  g.lineWidth = 3;
  g.strokeRect(bx, by, boardW, boardH);

  // Dark corporate title bar
  g.fillStyle = COLORS.INK;
  g.fillRect(bx, by, boardW, 18);
  g.fillStyle = COLORS.MOVING_FILL;
  g.font = '800 10px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('NEXT OPENING', bx + boardW * 0.5, by + 9.5);

  // Live Status Readout
  const statusCy = by + 36;
  if (state.isOpen) {
    const remS = Math.max(0, (T_CLOSE_FRAMES - state.frameCount) / 60).toFixed(2);
    g.fillStyle = '#047857';
    g.font = '800 16px "JetBrains Mono", monospace';
    g.fillText(`OPEN! ✓ (${remS}s)`, bx + boardW * 0.5, statusCy);
  } else if (state.permanentlyClosed) {
    g.fillStyle = '#DC2626';
    g.font = '800 11px "JetBrains Mono", monospace';
    g.fillText('CLOSED — COME TOMORROW', bx + boardW * 0.5, statusCy);
  } else {
    const remS = Math.max(0, (T_OPEN_FRAMES - state.frameCount) / 60).toFixed(2);
    g.fillStyle = INK_DARK;
    g.font = '800 19px "JetBrains Mono", monospace';
    g.fillText(`${remS.padStart(5, '0')}s`, bx + boardW * 0.5, statusCy);
  }

  g.restore();
}

function drawRejectStamp(g) {
  if (!state.stampText) return;
  g.save();
  g.translate(state.stampX + 90, state.stampY + 22);
  g.rotate(-0.12);

  g.fillStyle = COLORS.INK;
  g.fillRect(-88 + 4, -20 + 4, 176, 40);
  g.fillStyle = '#FFE4E0';
  g.fillRect(-88, -20, 176, 40);
  g.strokeStyle = DANGER_RED;
  g.lineWidth = 3.5;
  g.strokeRect(-88, -20, 176, 40);

  g.fillStyle = DANGER_RED;
  g.font = '800 14px "JetBrains Mono", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(state.stampText, 0, 1);

  g.restore();
}

const levelOfficeHours = {
  slug: 'office_hours',
  slot: 10,
  id: 10,
  code: 'LVL 10',
  name: 'OFFICE HOURS',
  narratorIntro: 'Time pe aana. Na jaldi, na late.',
  narratorShame: 'Corporate turnstile vs patience.',
  narratorZeroDeath: 'HR is shocked.',
  clearTitle: 'Punctual employee of the month. 🏢✅',

  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Zameen pe 9 kadam (2.25s) hain aur gate 2.50s pe khulta hai! Green ka wait karoge toh late, turant bhaagoge toh jaldi — sirf 1 beat (0.25s) ruk ke bhaago!',
    sound: 'yaad_aya',
  },

  spawn: { ...SPAWN_POS },
  exit: { ...EXIT_DOOR },
  platforms: [{ ...FLOOR_RECT }, state.gatePlat],
  hazards: [],
  entities: [],
  triggers: [],
  roasts: [
    'You arrived after the party.',
    'Bro arrived before opening.',
    'HR has rejected your entry.',
  ],

  /** Exposed read-only timing telemetry for bots and debugging. */
  getLevelState() {
    return {
      frameCount: state.frameCount,
      elapsedS: Number((state.frameCount / 60).toFixed(3)),
      turnstileX: TURNSTILE_X,
      tRunS: T_RUN_FRAMES / 60,
      tOpenS: T_OPEN_FRAMES / 60,
      tCloseS: T_CLOSE_FRAMES / 60,
      isOpen: state.isOpen,
      permanentlyClosed: state.permanentlyClosed,
      openCuePlayed: state.openCuePlayed,
      rejectedType: state.rejectedType,
      stampText: state.stampText,
    };
  },

  init(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.gatePlat;
    ctx.narrator.say('Time pe aana. Na jaldi, na late.');
  },

  onRespawn(ctx) {
    state = makeState();
    state.disposed = false;
    ctx.world.platforms[1] = state.gatePlat;
    ctx.narrator.say('Time pe aana. Na jaldi, na late.');
  },

  update(ctx) {
    if (state.disposed) return;

    // Advance deterministic frame clock unconditionally (NEVER waits for first input!)
    state.frameCount += 1;
    if (state.openBadgeFrames > 0) state.openBadgeFrames -= 1;
    if (Math.abs(state.armSpinVel) > 0.1) {
      state.armAngle += state.armSpinVel * (1 / 60);
      state.armSpinVel *= 0.88;
    }

    const nowOpen = state.frameCount >= T_OPEN_FRAMES && state.frameCount < T_CLOSE_FRAMES;
    const nowPermClosed = state.frameCount >= T_CLOSE_FRAMES;
    state.isOpen = nowOpen;
    state.permanentlyClosed = nowPermClosed;
    state.gatePlat.broken = nowOpen;

    // Non-blocking opening notification at exact T_open frame
    if (nowOpen && !state.openCuePlayed) {
      state.openCuePlayed = true;
      state.openBadgeFrames = 36;
      ctx.audio.play('click', { channel: AUDIO_CHANNELS.SFX });
      playCorporateChime(ctx, 'open');
      ctx.narrator.say('Approved. Barely.', 1300);
    }

    // Check turnstile collision against closed gate (either before opening or after closing)
    if (!nowOpen) {
      const hero = ctx.hero;
      const gateX = tx(TURNSTILE_X);
      const gateRight = tx(TURNSTILE_X + TURNSTILE_W);
      if (hero.x + hero.w >= gateX - 1 && hero.x < gateRight) {
        triggerTurnstileReject(ctx, nowPermClosed);
      }
    }
  },

  onDeath(ctx, cause) {
    if (cause?.reason === 'too_late') {
      ctx.narrator.say('Office band ho gaya, bhai.');
      return {
        roast: 'You arrived after the party.',
        soundKey: 'captcha_fail',
        reason: 'too_late',
      };
    }
    if (cause?.reason === 'too_early') {
      ctx.narrator.say('Security uncle ne gate nahi khola abhi.');
      return {
        roast: 'Bro arrived before opening.',
        soundKey: 'bonk',
        reason: 'too_early',
      };
    }
    return null;
  },

  onExit(ctx) {
    ctx.narrator.say('HR is shocked.');
    ctx.narrator.roast('Punctual employee of the month.', { duration: 2.6 });
    return true;
  },

  dispose() {
    state.disposed = true;
  },

  getDebugInfo() {
    const tS = (state.frameCount / 60).toFixed(2);
    const gateStatus = state.isOpen ? 'OPEN' : state.permanentlyClosed ? 'PERM_CLOSED' : 'CLOSED';
    return [
      `Clock: ${tS}s (f=${state.frameCount}) | Gate: ${gateStatus}`,
      `Open: [${(T_OPEN_FRAMES / 60).toFixed(2)}s .. ${(T_CLOSE_FRAMES / 60).toFixed(2)}s)`,
    ];
  },

  drawBackground(ctx, g) {
    void ctx;
    drawLobbyBackdropAndClues(g);
  },

  draw(ctx, g) {
    void ctx;
    drawFloorShoeprints(g);
    drawCorporateTurnstile(g);
  },

  drawForeground(ctx, g) {
    void ctx;
    drawRejectStamp(g);
  },
};

export default levelOfficeHours;
