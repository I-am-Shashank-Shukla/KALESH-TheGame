import { COLORS, PHYSICS, LOGICAL_WIDTH, LOGICAL_HEIGHT } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';

// ─── Layout Constants ────────────────────────────────────────────────────────
const FLOOR_Y    = 440;
const FLOOR_H    = 100;
const PW         = PHYSICS.PLAYER_WIDTH;   // 28
const PH         = PHYSICS.PLAYER_HEIGHT;  // 34

// Ledges
const LEFT_LEDGE_W  = 220;
const RIGHT_LEDGE_X = 680;
const RIGHT_LEDGE_W = 280;

// Trench & spikes
const TRENCH_X      = 220;
const TRENCH_W      = 460;   // 220..680
const TRENCH_FLOOR  = 516;
const SPIKE_X       = 224;
const SPIKE_W       = 452;   // 224..676
const SPIKE_H       = 20;

// Ferry
const FERRY_START_X = 226;
const FERRY_W       = 120;
const FERRY_H       = 22;
const FERRY_Y       = FLOOR_Y;            // 440, top-flush with floor (extends y=440..462 inside trench)
const FERRY_VX_BASE = 130;                // normal cruise px/s
const FERRY_VX_SLOW = 45;                 // telegraph crawl
const FERRY_X_TELE  = 465;               // trigger TELEGRAPH here
const FERRY_X_MAX   = 640;               // clamp; never overshoots right ledge

// BRO dimensions and initial position (resting on ferry top)
const BRO_W = 34;
const BRO_H = 34;
const BRO_START_REL_X = 76; // BRO_X = ferry.x + BRO_START_REL_X (centre of ferry)

// Telegraph + stun timings
const TELE_DURATION  = 0.85;  // s (allows fair window for 0.69s jump arc to land)
const STUN_DURATION  = 3.0;   // s
const BRO_SPRINT_VX  = 750;   // px/s DOOR_STEAL sprint speed (bullet-fast troll)
const SLAB_DELAY     = 0.20;  // s after BRO reaches door before slab drops
const SLAB_VY        = 1100;  // px/s fall speed

// Door (exit)
const EXIT_X = 855;
const EXIT_Y = 368;
const EXIT_W = 48;
const EXIT_H = 72;

// Ceiling slab (DOOR_STEAL crush)
const SLAB_X = 680;
const SLAB_Y_START = -80;
const SLAB_W = 280;
const SLAB_H = 80;

// Stomp launch velocities
const STOMP_VY = -560;
const STOMP_VX_MIN = 340;

// Star orbit params for dizzy anim
const STAR_COUNT  = 5;
const STAR_RADIUS = 24;
const STAR_SPEED  = 3.2;  // rad/s

// ─── BRO state enum ──────────────────────────────────────────────────────────
const BS = Object.freeze({
  WAITING:      'WAITING',
  RIDING:       'RIDING',
  TELEGRAPH:    'TELEGRAPH',
  SHOVE_BETRAY: 'SHOVE_BETRAY',
  STUNNED:      'STUNNED',
  DOOR_STEAL:   'DOOR_STEAL',
  LANDED:       'LANDED',
});

// ─── Narrator lines ──────────────────────────────────────────────────────────
const NAR = {
  get INTRO() {
    return i18n.pick(
      "Don't worry pal, your BRO will carry you across.",
      "Don't worry bhai, your BRO will carry you across."
    );
  },
  get RIDING() {
    return i18n.pick('True friendship right here ❤️', 'True friendship right here ❤️');
  },
  get TELEGRAPH() {
    return i18n.pick(
      'Wait... why is BRO looking at you like that? 👀',
      'Wait... why is BRO looking at you like that? 👀'
    );
  },
  get SHOVE() {
    return i18n.pick(
      "BRO said 'nah bro' and yeeted you.",
      "BRO said 'nahi yaar' and yeeted you."
    );
  },
  get DOOR_STEAL() {
    return i18n.pick(
      'Too slow, BRO stole the door!',
      'Too slow bhai, BRO took the door!'
    );
  },
  get STUNNED() {
    return 'UNO REVERSE! Run to the door before he wakes up! 🏃';
  },
  get SHAME() {
    return 'Behold: every time BRO played you.';
  },
  get ZERO() {
    return 'Zero deaths? BRO would never betray someone this good.';
  },
};

// ─── Roast pool ──────────────────────────────────────────────────────────────
function getRoasts() {
  return i18n.pick(
    [
      'BRO was a double agent.',
      'Never trust anyone. Not even BRO.',
      'Friendship ended with BRO.',
      'Sold out for $0.',
      'You got played all along.',
    ],
    [
      'BRO was a double agent.',
      'Never trust anyone. Not even BRO.',
      'Friendship ended with BRO.',
      'Sold out for ₹0.',
      'You were the gaddaar all along.',
    ]
  );
}

// ─── Default mutable state factory ───────────────────────────────────────────
function makeState() {
  return {
    // Ferry control
    ferryVx:        0,
    ferryStarted:   false,

    // BRO
    broState:       BS.WAITING,
    broFacing:      1,
    broX:           FERRY_START_X + BRO_START_REL_X,
    broY:           FERRY_Y - BRO_H,         // resting on ferry top

    // Timers
    telegraphTimer:     0,
    stunTimer:          0,
    slabDelayTimer:     0,
    starAngle:          0,
    shoveLockTimer:     0,
    stompLaunchTimer:   0,
    lockedDoorCooldown: 0,

    // Ceiling slab
    slabActive:     false,
    slabY:          SLAB_Y_START,
    slabVy:         0,

    // Padlock (decorative overlay on door when DOOR_STEAL)
    padlockShown:   false,

    // prev player bottom for stomp detection
    prevPlayerBottom: 0,

    // Narrated once guards
    saidRiding:     false,
    saidTele:       false,
    saidStunned:    false,
    saidDoorSteal:  false,

    // Win path: unlock door once BRO is stunned and player enters
    doorUnlocked:   false,
  };
}

// ─── Ferry platform reference (mutated each frame in onUpdate) ────────────────
// We keep a module-level ref so onUpdate and onRender can share it cleanly.
let _ferryRef = null;

function _buildFerryPlatform() {
  return {
    x:    FERRY_START_X,
    y:    FERRY_Y,
    w:    FERRY_W,
    h:    FERRY_H,
    type: 'solid',   // physics engine treats it as solid; we update .dx manually
    dx:   0,
    dy:   0,
  };
}

// ─── Helper: draw a star shape ───────────────────────────────────────────────
function _drawStar(ctx, cx, cy, r, points, fill) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = (Math.PI / points) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// ─── Helper: draw a heart (normal or broken) ─────────────────────────────────
function _drawHeart(ctx, cx, cy, size, broken) {
  const s = size;
  ctx.save();
  ctx.translate(cx, cy);
  if (broken) {
    // Left half — cracked
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.bezierCurveTo(-s * 1.1, -s * 0.1, -s * 1.1, -s * 0.9, 0, -s * 0.5);
    ctx.lineTo(-s * 0.1, 0);
    ctx.lineTo(0, s * 0.3);
    ctx.closePath();
    ctx.fillStyle = '#FF3B30';
    ctx.fill();
    // Right half — cracked
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.bezierCurveTo(s * 1.1, -s * 0.1, s * 1.1, -s * 0.9, 0, -s * 0.5);
    ctx.lineTo(s * 0.15, -s * 0.1);
    ctx.lineTo(0, s * 0.3);
    ctx.closePath();
    ctx.fillStyle = '#FF6B6B';
    ctx.fill();
    // Crack line
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.lineTo(-s * 0.08, 0);
    ctx.lineTo(s * 0.1, s * 0.1);
    ctx.lineTo(0, s * 0.3);
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.bezierCurveTo(-s * 1.1, -s * 0.1, -s * 1.1, -s * 0.9, 0, -s * 0.5);
    ctx.bezierCurveTo(s * 1.1, -s * 0.9, s * 1.1, -s * 0.1, 0, s * 0.3);
    ctx.closePath();
    ctx.fillStyle = '#10B981';
    ctx.fill();
  }
  ctx.restore();
}

// ─── Helper: round-rect ───────────────────────────────────────────────────────
function _roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ─── BRO draw function ────────────────────────────────────────────────────────
function _drawBRO(ctx, s, elapsed) {
  const { broState, broX, broY, starAngle } = s;
  const bx = broX;
  const by = broY;

  // Idle bounce when RIDING (sinusoidal vertical bob)
  let offsetY = 0;
  if (broState === BS.RIDING) {
    offsetY = Math.sin(elapsed * 7) * 2.5;
  }

  const drawX = bx;
  const drawY = by + offsetY;

  // Shadow
  ctx.fillStyle = 'rgba(20,20,20,0.18)';
  ctx.beginPath();
  ctx.ellipse(drawX + BRO_W * 0.5, drawY + BRO_H + 2, BRO_W * 0.42, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body — yellow rounded rect with ink border + hard shadow
  const bodyColor = broState === BS.STUNNED ? '#E8E8E8' : '#FFD60A';
  ctx.save();
  ctx.translate(drawX + BRO_W * 0.5, drawY + BRO_H * 0.5);
  if (s.broFacing === -1) ctx.scale(-1, 1);
  ctx.translate(-BRO_W * 0.5, -BRO_H * 0.5);

  // Hard ink shadow
  _roundRect(ctx, 3, 3, BRO_W, BRO_H, 7);
  ctx.fillStyle = COLORS.INK;
  ctx.fill();

  // Body
  _roundRect(ctx, 0, 0, BRO_W, BRO_H, 7);
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Chest tag "BRO"
  ctx.fillStyle = COLORS.INK;
  ctx.font = 'bold 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BRO', BRO_W * 0.5, BRO_H * 0.65);

  // Eyes
  const eyeY = BRO_H * 0.33;
  if (broState === BS.STUNNED) {
    // X_X eyes
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2;
    const ex = [BRO_W * 0.3, BRO_W * 0.7];
    for (const ex0 of ex) {
      ctx.beginPath(); ctx.moveTo(ex0 - 4, eyeY - 3); ctx.lineTo(ex0 + 4, eyeY + 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ex0 + 4, eyeY - 3); ctx.lineTo(ex0 - 4, eyeY + 3); ctx.stroke();
    }
  } else if (broState === BS.TELEGRAPH || broState === BS.SHOVE_BETRAY || broState === BS.DOOR_STEAL) {
    // Angry red eyes
    ctx.fillStyle = '#FF3B30';
    ctx.beginPath(); ctx.arc(BRO_W * 0.3, eyeY, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(BRO_W * 0.7, eyeY, 3.5, 0, Math.PI * 2); ctx.fill();
    // Angry eyebrows (angled inward)
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(BRO_W * 0.18, eyeY - 7); ctx.lineTo(BRO_W * 0.42, eyeY - 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(BRO_W * 0.82, eyeY - 7); ctx.lineTo(BRO_W * 0.58, eyeY - 5); ctx.stroke();
  } else {
    // Normal happy dots
    ctx.fillStyle = COLORS.INK;
    ctx.beginPath(); ctx.arc(BRO_W * 0.3, eyeY, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(BRO_W * 0.7, eyeY, 3, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();

  // ── Floating heart (above BRO) ──
  const heartBroken = (broState === BS.TELEGRAPH || broState === BS.SHOVE_BETRAY ||
                        broState === BS.DOOR_STEAL);
  const heartVisible = broState !== BS.STUNNED && broState !== BS.LANDED;
  if (heartVisible) {
    const hx = drawX + BRO_W * 0.5;
    const hy = drawY - 18 + Math.sin(elapsed * 4) * 3;
    _drawHeart(ctx, hx, hy, 10, heartBroken);
    // Ink outline stroke over heart
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // ── RED "!" pop during TELEGRAPH ──
  if (broState === BS.TELEGRAPH) {
    ctx.font = 'bold 20px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#FF3B30';
    ctx.textAlign = 'center';
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 3;
    const popScale = 1 + 0.08 * Math.sin(elapsed * 12);
    ctx.save();
    ctx.translate(drawX + BRO_W * 0.5, drawY - 36);
    ctx.scale(popScale, popScale);
    ctx.strokeText('!', 0, 0);
    ctx.fillText('!', 0, 0);
    ctx.restore();
  }

  // ── Dizzy stars orbiting during STUNNED ──
  if (broState === BS.STUNNED) {
    const cx = drawX + BRO_W * 0.5;
    const cy = drawY + BRO_H * 0.3;
    for (let i = 0; i < STAR_COUNT; i++) {
      const ang = starAngle + (Math.PI * 2 * i) / STAR_COUNT;
      const sx = cx + Math.cos(ang) * STAR_RADIUS;
      const sy = cy - 20 + Math.sin(ang) * 10; // slightly elliptical orbit
      _drawStar(ctx, sx, sy, 6, 5, '#FFD60A');
    }
  }
}

// ─── Ferry draw function ──────────────────────────────────────────────────────
function _drawFerry(ctx, ferry, elapsed) {
  const { x, y, w, h } = ferry;

  // Hard ink shadow
  ctx.fillStyle = COLORS.INK;
  ctx.fillRect(x + 3, y + 3, w, h);

  // Ferry body — golden yellow
  ctx.fillStyle = COLORS.MOVING_FILL;
  ctx.fillRect(x, y, w, h);

  // Ink border
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x, y, w, h);

  // "FERRY" label
  ctx.fillStyle = COLORS.INK;
  ctx.font = 'bold 9px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FERRY', x + w * 0.5, y + h * 0.72);

  // Rolling wheels (decorative circles on bottom)
  const wheelY = y + h - 1;
  const wheelXs = [x + 14, x + w * 0.5, x + w - 14];
  for (const wx of wheelXs) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(wx, wheelY, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(wx, wheelY, 7, 0, Math.PI * 2); ctx.stroke();
    // Rotating spoke
    const spoke = elapsed * 4;
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(spoke) * 5, wheelY + Math.sin(spoke) * 5);
    ctx.lineTo(wx - Math.cos(spoke) * 5, wheelY - Math.sin(spoke) * 5);
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// ─── Padlock draw function ────────────────────────────────────────────────────
function _drawPadlock(ctx, x, y) {
  // "OCCUPIED 🔒" warning badge above door
  ctx.save();
  ctx.fillStyle = COLORS.INK;
  ctx.fillRect(x - 16 + 2, y - 24 + 2, 82, 20);
  ctx.fillStyle = '#FF3B30';
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2;
  ctx.fillRect(x - 16, y - 24, 82, 20);
  ctx.strokeRect(x - 16, y - 24, 82, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('OCCUPIED 🔒', x + 25, y - 14);
  ctx.restore();

  // Shackle
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x + 12, y + 10, 8, Math.PI, 0);
  ctx.stroke();
  // Body
  ctx.fillStyle = '#FFD60A';
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 14, 20, 16, 3);
  ctx.fill();
  ctx.stroke();
  // Keyhole
  ctx.fillStyle = COLORS.INK;
  ctx.beginPath(); ctx.arc(x + 12, y + 20, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(x + 10.5, y + 22, 3, 5);
}

// ─── Ceiling Slab draw function ───────────────────────────────────────────────
function _drawSlab(ctx, slabY) {
  // Hard shadow
  ctx.fillStyle = COLORS.INK;
  ctx.fillRect(SLAB_X + 4, slabY + 4, SLAB_W, SLAB_H);
  // Slab body — dark vermilion
  ctx.fillStyle = '#CC2A20';
  ctx.fillRect(SLAB_X, slabY, SLAB_W, SLAB_H);
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(SLAB_X, slabY, SLAB_W, SLAB_H);
  // "CEILING GO BRRRR" label
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CEILING GO BRRR', SLAB_X + SLAB_W * 0.5, slabY + SLAB_H * 0.62);
}

// ─── onLoad & onReset shared setup ───────────────────────────────────────────
function _initLevel(api) {
  const ferry = _buildFerryPlatform();
  _ferryRef = ferry;

  // Push ferry into live platforms array
  api._levelPlatforms.push(ferry);

  // Push spikes into live hazards array
  const hazardRoasts = getRoasts();
  api._levelHazards.push({
    x: SPIKE_X,
    y: TRENCH_FLOOR - SPIKE_H,
    w: SPIKE_W,
    h: SPIKE_H,
    type: 'spikes',
    direction: 'up',
    sound: 'ghop_ghop',
    roast: hazardRoasts[0],
  });

  // Reset BRO state on api
  api._levelState = makeState();
  api._levelState.broX = FERRY_START_X + BRO_START_REL_X;
  api._levelState.broY = FERRY_Y - BRO_H;
}

// ─── Main level update ────────────────────────────────────────────────────────
function _update(dt, api) {
  const s   = api._levelState;
  const p   = api.player;
  const inp = api.input;

  if (!s || !_ferryRef) return;

  const ferry = _ferryRef;
  const elapsed = api.getElapsed();

  // ─ Record prev bottom BEFORE physics (called after us in levelManager) ─
  s.prevPlayerBottom = p.y + p.h;

  // Shove knockback input lock (prevents canceling knockback by holding ArrowRight)
  if (s.shoveLockTimer > 0) {
    s.shoveLockTimer -= dt;
    api.input.left = false;
    api.input.right = false;
  }
  // Stomp forward launch boost (guarantees player reaches right ledge)
  if (s.stompLaunchTimer > 0) {
    s.stompLaunchTimer -= dt;
    p.vx = Math.max(p.vx, 300);
  }
  if (s.lockedDoorCooldown > 0) {
    s.lockedDoorCooldown -= dt;
  }

  // Bumping into the locked exit door plays huss_huss
  const exitRect = { x: EXIT_X, y: EXIT_Y, w: EXIT_W, h: EXIT_H };
  const playerDoorRect = { x: p.x, y: p.y, w: PW, h: PH };
  if (!s.doorUnlocked && rectsOverlap(playerDoorRect, exitRect)) {
    if (s.lockedDoorCooldown <= 0) {
      s.lockedDoorCooldown = 0.9;
      api.audio.play('huss_huss');
      api.setNarrator(
        s.padlockShown
          ? i18n.pick('OCCUPIED 🔒 BRO is inside!', 'OCCUPIED 🔒 BRO is inside!')
          : i18n.pick('Door locked! Stomp BRO first.', 'Door locked! Stomp BRO first.')
      );
    }
  }

  // ─── BRO: Update star angle ───────────────────────────────────────────
  if (s.broState === BS.STUNNED) {
    s.starAngle += STAR_SPEED * dt;
  }

  // ─── State: WAITING → RIDING ─────────────────────────────────────────
  if (s.broState === BS.WAITING) {
    // Start ferry when player boards it
    if (p.standingPlatform === ferry && p.grounded) {
      s.broState = BS.RIDING;
      s.ferryStarted = true;
      s.ferryVx = FERRY_VX_BASE;
      if (!s.saidRiding) {
        s.saidRiding = true;
        api.setNarrator(NAR.RIDING);
        api.audio.play('click');
      }
    }
  }

  // ─── DOOR_STEAL: check at any non-STUNNED state before TELEGRAPH ──────
  // Player sneaks to right ledge on foot (can only happen if BRO is not stunned)
  if (
    s.broState !== BS.STUNNED &&
    s.broState !== BS.DOOR_STEAL &&
    s.broState !== BS.SHOVE_BETRAY &&
    s.broState !== BS.LANDED
  ) {
    const playerRight = p.x + PW;
    if (playerRight >= RIGHT_LEDGE_X + 2 && p.grounded) {
      // Player reached the right side — BRO door-steal triggered
      s.broState    = BS.DOOR_STEAL;
      s.ferryVx     = 0;
      s.broFacing   = 1;
      if (!s.saidDoorSteal) {
        s.saidDoorSteal = true;
        api.setNarrator(NAR.DOOR_STEAL);
      }
    }
  }

  // ─── State: RIDING → TELEGRAPH ───────────────────────────────────────
  if (s.broState === BS.RIDING) {
    if (ferry.x >= FERRY_X_TELE) {
      s.broState       = BS.TELEGRAPH;
      s.telegraphTimer = TELE_DURATION;
      s.ferryVx        = FERRY_VX_SLOW;
      if (!s.saidTele) {
        s.saidTele = true;
        api.setNarrator(NAR.TELEGRAPH);
        api.audio.play('abhi_maza');
      }
    }
  }

  // ─── State: TELEGRAPH ────────────────────────────────────────────────
  if (s.broState === BS.TELEGRAPH) {
    s.telegraphTimer -= dt;

    // ── Telegraph expires → SHOVE (only if player is grounded or near floor level) ──
    const broTop = s.broY;
    if (s.telegraphTimer <= 0 && (p.grounded || p.y + PH >= broTop)) {
      _doShove(p, s, api);
    }
  }

  // ─── Stomp check (active during TELEGRAPH or near end of RIDING) ─────
  const canStomp = (
    s.broState === BS.TELEGRAPH ||
    (s.broState === BS.RIDING && ferry.x >= 420)
  );
  if (canStomp) {
    const broTop = s.broY;
    // Generous stomp box with 14px horizontal tolerance on both sides
    const stompLeft  = s.broX - 14;
    const stompRight = s.broX + BRO_W + 14;
    const playerOverlapH = p.x < stompRight && p.x + PW > stompLeft;
    const landedOnBro = (
      playerOverlapH &&
      p.vy > 0 &&
      s.prevPlayerBottom <= broTop + BRO_H * 0.65 &&
      p.y + PH >= broTop - 4
    );
    if (landedOnBro) {
      _doStomp(p, s, api);
      return;
    }
  }

  // ─── State: SHOVE_BETRAY ─────────────────────────────────────────────
  if (s.broState === BS.SHOVE_BETRAY) {
    // Player is flying — just wait for physics to handle spike death
    // Freeze ferry in place (BRO cackles)
    s.ferryVx = 0;
  }

  // ─── State: STUNNED ──────────────────────────────────────────────────
  if (s.broState === BS.STUNNED) {
    s.stunTimer -= dt;
    s.ferryVx = 0;    // ferry stops while BRO is dazed

    // Unlock door so player can win
    if (!s.doorUnlocked) {
      s.doorUnlocked = true;
      api._levelExit.disabled = false;
      if (!s.saidStunned) {
        s.saidStunned = true;
        api.setNarrator(NAR.STUNNED);
      }
    }

    // Stun expired — BRO recovers & immediately goes DOOR_STEAL
    if (s.stunTimer <= 0) {
      s.broState    = BS.DOOR_STEAL;
      s.ferryVx     = 0;
      s.broFacing   = 1;
      s.doorUnlocked = false;
      api._levelExit.disabled = true;
      if (!s.saidDoorSteal) {
        s.saidDoorSteal = true;
        api.setNarrator(NAR.DOOR_STEAL);
      }
    }
  }

  // ─── State: DOOR_STEAL ───────────────────────────────────────────────
  if (s.broState === BS.DOOR_STEAL) {
    // BRO sprints rightward to door
    if (s.broX + BRO_W < EXIT_X + EXIT_W * 0.5) {
      s.broX    += BRO_SPRINT_VX * dt;
      s.broFacing = 1;
    } else {
      // BRO reached door — slam OCCUPIED padlock, start slab delay
      s.padlockShown = true;
      s.broState = BS.LANDED;
      s.slabDelayTimer = SLAB_DELAY;
      api._levelExit.disabled = true;
      api.audio.play('evil_laugh');
    }
  }

  // ─── State: LANDED — waiting for slab ────────────────────────────────
  if (s.broState === BS.LANDED) {
    if (!s.slabActive) {
      s.slabDelayTimer -= dt;
      if (s.slabDelayTimer <= 0) {
        s.slabActive = true;
        s.slabY      = SLAB_Y_START;
        s.slabVy     = SLAB_VY;
        api.audio.play('vine_boom');
      }
    }
  }

  // ─── Ferry physics ────────────────────────────────────────────────────
  if (s.ferryStarted && s.ferryVx > 0) {
    const rawDx = s.ferryVx * dt;
    const newX  = Math.min(ferry.x + rawDx, FERRY_X_MAX);
    const actualDx = newX - ferry.x;
    ferry.x  = newX;
    ferry.dx = actualDx;
    ferry.dy = 0;

    // Keep BRO glued to ferry when not in mid-action
    if (
      s.broState === BS.WAITING ||
      s.broState === BS.RIDING  ||
      s.broState === BS.TELEGRAPH
    ) {
      s.broX = ferry.x + BRO_START_REL_X;
      s.broY = ferry.y - BRO_H;
    }
  } else {
    ferry.dx = 0;
    ferry.dy = 0;
  }

  // ─── Ceiling slab physics ─────────────────────────────────────────────
  if (s.slabActive) {
    s.slabY += s.slabVy * dt;

    // Slab landed — check if player is crushed
    const slabRect  = { x: SLAB_X, y: s.slabY, w: SLAB_W, h: SLAB_H };
    const playerRect = { x: p.x, y: p.y, w: PW, h: PH };

    if (rectsOverlap(slabRect, playerRect)) {
      api.triggerDeath('Ceiling said goodbye.', 'bone_crack');
      return;
    }

    // Once slab hits floor level, freeze it and prevent further drops
    if (s.slabY + SLAB_H >= FLOOR_Y) {
      s.slabY  = FLOOR_Y - SLAB_H;
      s.slabVy = 0;
    }
  }
}

// ─── Stomp bounce handler ─────────────────────────────────────────────────────
function _doStomp(p, s, api) {
  // Bounce player upward with strong rightward momentum onto the right ledge
  p.vy               = STOMP_VY;
  p.vx               = Math.max(p.vx, STOMP_VX_MIN);
  p.grounded         = false;
  p.standingPlatform = null;

  // BRO goes STUNNED — bonk abruptly cuts off his gloat!
  s.broState         = BS.STUNNED;
  s.stunTimer        = STUN_DURATION;
  s.stompLaunchTimer = 0.25;
  s.broFacing        = -1; // BRO faces away in shame
  s.starAngle        = 0;
  s.ferryVx          = 0;

  api.audio.stopMeme('abhi_maza');
  api.audio.play('bonk');
  api.renderer.triggerShake(5, 0.14);
}

// ─── Shove betrayal handler ───────────────────────────────────────────────────
function _doShove(p, s, api) {
  p.vx           = -500;
  p.vy           = -250;
  p.grounded     = false;
  p.standingPlatform = null;

  s.broState       = BS.SHOVE_BETRAY;
  s.shoveLockTimer = 0.40;
  s.ferryVx        = 0;

  api.setNarrator(NAR.SHOVE);
  api.audio.play('chicken_scream');
  api.renderer.triggerShake(7, 0.16);
}

// ─── Main render ──────────────────────────────────────────────────────────────
function _render(ctx, api) {
  const s = api._levelState;
  if (!s || !_ferryRef) return;

  const ferry   = _ferryRef;
  const elapsed = api.getElapsed();

  // ── Trench visual: dark recessed background above spikes ──
  // Note: Fill only down to spike tips (SPIKE_TIP_Y = 496) so we never paint over spikes
  const trenchAirH = (TRENCH_FLOOR - SPIKE_H) - FLOOR_Y;
  ctx.fillStyle = '#2A2420';
  ctx.fillRect(TRENCH_X, FLOOR_Y, TRENCH_W, trenchAirH);

  // ── Trench inner depth shadow ──
  const grad = ctx.createLinearGradient(TRENCH_X, FLOOR_Y, TRENCH_X, FLOOR_Y + 40);
  grad.addColorStop(0, 'rgba(0,0,0,0.5)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(TRENCH_X, FLOOR_Y, TRENCH_W, 40);

  // ── Ceiling slab ──
  if (s.slabActive) {
    _drawSlab(ctx, s.slabY);
  }

  // ── Ferry ──
  _drawFerry(ctx, ferry, elapsed);

  // ── BRO ──
  _drawBRO(ctx, s, elapsed);

  // ── Non-invasive Clue Visual Assist: bobbing "↓ STOMP" tag above BRO ──
  if (
    typeof api.isClueRevealed === 'function' &&
    api.isClueRevealed() &&
    (s.broState === BS.WAITING || s.broState === BS.RIDING || s.broState === BS.TELEGRAPH)
  ) {
    _drawClueStompPointer(ctx, s.broX + BRO_W * 0.5, s.broY, elapsed);
  }

  // ── Padlock over exit door ──
  if (s.padlockShown) {
    _drawPadlock(ctx, EXIT_X - 2, EXIT_Y - 32);
  }

  // ── Stomp "BOUNCED!" flash ──
  if (s.broState === BS.STUNNED && s.stunTimer > STUN_DURATION - 0.4) {
    const alpha = Math.min(1, (STUN_DURATION - 0.0 - s.stunTimer) / 0.15);
    const textAlpha = Math.max(0, 1 - (STUN_DURATION - s.stunTimer) / 0.4);
    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.fillStyle = '#FF3B30';
    ctx.font = 'bold 28px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 4;
    ctx.strokeText('BOUNCED!', s.broX + BRO_W * 0.5, s.broY - 46);
    ctx.fillText('BOUNCED!', s.broX + BRO_W * 0.5, s.broY - 46);
    ctx.restore();
  }

  // ── Stun countdown above BRO ──
  if (s.broState === BS.STUNNED && s.stunTimer > 0) {
    const secsLeft = Math.ceil(s.stunTimer);
    ctx.fillStyle = '#10B981';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`KO: ${secsLeft}s`, s.broX + BRO_W * 0.5, s.broY - 10);
  }
}

function _drawClueStompPointer(ctx, cx, broTopY, elapsed) {
  const bobY = Math.sin(elapsed * 6) * 4;
  const tagW = 76;
  const tagH = 22;
  const x = cx - tagW * 0.5;
  const y = broTopY - 62 + bobY;

  ctx.save();
  ctx.fillStyle = COLORS.INK;
  ctx.fillRect(x + 3, y + 3, tagW, tagH);

  ctx.fillStyle = COLORS.MOVING_FILL;
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2.5;
  ctx.fillRect(x, y, tagW, tagH);
  ctx.strokeRect(x, y, tagW, tagH);

  ctx.fillStyle = COLORS.INK;
  ctx.font = '800 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('↓ STOMP', cx, y + tagH * 0.5 + 0.5);
  ctx.restore();
}

// ─── Level Descriptor ─────────────────────────────────────────────────────────
const level2Gaddari = {
  slug: 'gaddari',
  id:   2,
  code: 'LVL 02',
  name: 'Gaddari Korbe?',
  narratorIntro: NAR.INTRO,
  narratorShame: NAR.SHAME,
  narratorZeroDeath: NAR.ZERO,
  clearTitle: 'BRO Got Clapped! 👊',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Bhai bhaichara chhod... BRO ke sar pe kood ja (Mario style) jab wo aankh laal kare! 👟',
    sound: 'yaad_aya',
  },

  spawn: { x: 70, y: FLOOR_Y - PH - 2 },  // y = 404, cleanly on left ledge

  exit: {
    x: EXIT_X,
    y: EXIT_Y,
    w: EXIT_W,
    h: EXIT_H,
    fake: false,
    hidden: false,
    disabled: true,   // locked until BRO is stomped
  },

  // Static platforms — left ledge and right ledge only
  // Ferry and spikes are injected dynamically in onLoad/onReset
  platforms: [
    { x: 0,            y: FLOOR_Y, w: LEFT_LEDGE_W,  h: FLOOR_H, type: 'solid' },
    { x: RIGHT_LEDGE_X, y: FLOOR_Y, w: RIGHT_LEDGE_W, h: FLOOR_H, type: 'solid' },
    // Recessed trench floor
    { x: TRENCH_X, y: TRENCH_FLOOR, w: TRENCH_W, h: FLOOR_H, type: 'solid' },
  ],

  hazards: [],   // Spikes injected in onLoad/onReset via _initLevel

  entities: [],
  triggers: [],

  get roasts() {
    return getRoasts();
  },

  onLoad(api) {
    // Wire live cloned arrays (levelManager ran cloneLevelData before calling us,
    // so this.platforms / this.hazards / this.exit are the fresh clones).
    api._levelPlatforms = this.platforms;
    api._levelHazards   = this.hazards;
    api._levelExit      = this.exit;
    // Ensure exit starts locked
    this.exit.disabled  = true;
    _initLevel(api);
  },

  onReset(api) {
    // levelManager already called cloneLevelData, giving us fresh arrays.
    api._levelPlatforms = this.platforms;
    api._levelHazards   = this.hazards;
    api._levelExit      = this.exit;
    // Re-lock exit
    this.exit.disabled  = true;
    _initLevel(api);
  },

  onCleanup(_api) {
    // No DOM elements, no intervals — just null the ferry ref
    _ferryRef = null;
  },

  onUpdate(dt, api) {
    _update(dt, api);
  },

  onRender(ctx, api) {
    _render(ctx, api);
  },

  onDeath(cause, api) {
    // Pick a contextual roast based on BRO state
    const s = api._levelState;
    if (!s) return {};
    if (cause?.soundKey === 'bone_crack') {
      return { roast: 'Too slow. BRO wins again.', soundKey: 'bone_crack' };
    }
    if (s.broState === BS.SHOVE_BETRAY) {
      if (typeof api.audio.isPlaying === 'function' && api.audio.isPlaying('meme', 'chicken_scream')) {
        return {
          roast: 'BRO said "see ya" and dipped.',
          soundKey: null,
          continuePlayingKey: 'chicken_scream',
        };
      }
      return { roast: 'BRO said "see ya" and dipped.', soundKey: 'ghop_ghop' };
    }
    if (s.broState === BS.DOOR_STEAL || s.broState === BS.LANDED) {
      return { roast: 'Too slow. BRO wins again.', soundKey: 'evil_laugh' };
    }
    const roasts = getRoasts();
    return { roast: roasts[Math.floor(Math.random() * roasts.length)] };
  },

  onExit(api) {
    const s = api._levelState;
    if (!s) return true;
    // Door is locked if BRO not stunned
    if (this.exit.disabled) {
      api.audio.play('huss_huss');
      api.setNarrator(
        i18n.pick(
          'No chance. BRO locked the door. Stomp him first.',
          'Nahi bhai. BRO locked the door. Stomp him first.'
        )
      );
      return false;
    }
    return true;
  },
};

export default level2Gaddari;
