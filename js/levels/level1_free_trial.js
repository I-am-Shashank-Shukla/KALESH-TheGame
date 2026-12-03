import { COLORS, PHYSICS } from '../config.js';

// ─── Layout Constants ────────────────────────────────────────────
const FLOOR_Y = 440;
const FLOOR_H = 100;
const PLAYER_W = PHYSICS.PLAYER_WIDTH;  // 28
const PLAYER_H = PHYSICS.PLAYER_HEIGHT; // 34

// Fake painted pit (cosmetic only — floor is solid underneath)
const FAKE_PIT_X = 280;
const FAKE_PIT_W = 120; // 280..400
const PAINT_BUCKET_X = 265;

// Tutorial signboard (Twist 1)
const SIGN_X = 245;
const SIGN_Y = 308;
const SIGN_W = 190;
const SIGN_H = 44;
const SIGN_CRUSH_TRIGGER_Y = 362;
const SIGN_FALL_SPEED = 950;

// Hidden recessed spike slot (x = 684..744, recessed 32px to y = 472)
const HATCH_X = 684;
const HATCH_W = 60;
const RECESS_Y = 472;
const SPIKE_TIP_Y = 424;
const SPIKE_H = RECESS_Y - SPIKE_TIP_Y; // 48px rooted at y=472 -> tips at y=424
const TRIGGER_X = 535;

// Fixed-position paywall drop hazard/platform (CLOSED AD block)
const DROP_X = 500;
const DROP_W = 110; // x = 500..610
const DROP_H = 52;  // rests at y = 388..440
const DROP_START_Y = 40;
const DROP_TELEGRAPH_S = 0.55;
const DROP_FALL_VY = 1150;
const REAL_X_REVEAL_TICKS = 180; // 3.0s @ 60Hz deterministic fixed sim ticks

// UPI FAILED stamp (Twist 3)
const STAMP_W = 184;
const STAMP_H = 82;
const STAMP_SPAWN_Y = -96;
const STAMP_FALL_SPEED_INIT = 1200;

// ─── Roast Pool ──────────────────────────────────────────────────
const ROASTS = [
  'Tutorial claimed another one.',
  'The sign literally warned you.',
  'Walk into spikes = skill issue.',
  'Spacebar not included.',
  'Ad hataya, par khud neeche dab gaya.',
];

// ─── Default State Factory ───────────────────────────────────────
function makeState() {
  return {
    // Twist 1: signboard
    signTriggered: false,
    signFalling: false,
    signY: SIGN_Y,
    signVy: 0,

    // Twist 2: hatch, spikes & paywall overlay
    hatchOpen: false,
    jumpLocked: false,
    paywallActive: false,
    paywallTicks: 0,
    countdownSeconds: 9,
    realXRevealed: false,
    paywallEl: null,
    cardEl: null,
    realCloseBtn: null,
    countdownEl: null,
    toastEl: null,
    toastTicks: 0,
    shakeTicks: 0,

    // Fixed-position CLOSED AD drop
    dropActive: false,
    dropTelegraphTimer: 0,
    dropElapsed: 0,
    dropFalling: false,
    dropLanded: false,
    dropY: DROP_START_Y,

    // Twist 3: UPI FAILED stamp
    stampActive: false,
    stampLanded: false,
    stampX: 0,
    stampY: STAMP_SPAWN_Y,
    stampVy: 0,

    // Cosmetic flags & particles
    fakePitWalked: false,
    sparks: [],
  };
}

// ─── Timer / Overlay / Lock Cleanup ──────────────────────────────
function removePaywallWalls(platforms) {
  if (!platforms) return;
  for (let i = platforms.length - 1; i >= 0; i--) {
    if (platforms[i]._isPaywallWall) {
      platforms.splice(i, 1);
    }
  }
}

function cleanupPaywall(api, s, { keepJumpLocked = false } = {}) {
  if (!s) return;

  s.paywallActive = false;
  s.paywallTicks = 0;
  s.realXRevealed = false;
  s.toastTicks = 0;
  s.shakeTicks = 0;
  api?.audio?.stopTheme('sheru_money');
  if (api?.ui) {
    api.ui.removeTrap('paywall');
  } else if (s.paywallEl) {
    s.paywallEl.remove();
  }

  s.paywallEl = null;
  s.cardEl = null;
  s.realCloseBtn = null;
  s.countdownEl = null;
  s.toastEl = null;

  removePaywallWalls(api?._levelPlatforms);

  if (!keepJumpLocked) {
    s.jumpLocked = false;
    api?.input?.setJumpLocked(false);
  }
}

// ─── Level Descriptor ────────────────────────────────────────────
const level1FreeTrial = {
  id: 1,
  code: 'LVL 01',
  name: 'Free Trial Ended',
  narratorIntro: 'Easy warm-up bhai. Just jump over the pit.',
  narratorShame: 'Every single embarrassing death, replayed at 2x. Enjoy.',
  narratorZeroDeath: 'Zero deaths? Either you read the code or closed ads professionally.',
  clearTitle: 'LVL 01 CLEARED',

  spawn: { x: 80, y: FLOOR_Y - PLAYER_H },

  exit: { x: 835, y: FLOOR_Y - 72, w: 48, h: 72 },

  platforms: [
    // Continuous left floor (extends solidly under painted fake pit)
    { x: 0, y: FLOOR_Y, w: HATCH_X, h: FLOOR_H, type: 'solid' },
    // Recessed slot floor bottom (32px recessed down to y = 472)
    { x: HATCH_X, y: RECESS_Y, w: HATCH_W, h: 540 - RECESS_Y, type: 'solid' },
    // Seamless floor hatch over the spike recess (removed when Twist 2 triggers)
    { x: HATCH_X, y: FLOOR_Y, w: HATCH_W, h: RECESS_Y - FLOOR_Y, type: 'solid', invisible: true, _isHatch: true },
    // Right floor past the recessed spikes
    { x: HATCH_X + HATCH_W, y: FLOOR_Y, w: 960 - (HATCH_X + HATCH_W), h: FLOOR_H, type: 'solid' },
  ],

  hazards: [
    // 3 sharp Vermilion spikes inside the recessed slot
    {
      x: HATCH_X,
      y: SPIKE_TIP_Y,
      w: HATCH_W,
      h: SPIKE_H,
      type: 'spikes',
      direction: 'up',
      hidden: true,
      disabled: true,
      sound: 'ghop_ghop',
      roast: 'Bro really walked onto open spikes',
    },
  ],

  entities: [],

  triggers: [
    // Trigger at x = 535 spanning full vertical airspace so jumping cannot bypass it
    {
      id: 'twist2_trigger',
      x: TRIGGER_X,
      y: 0,
      w: 6,
      h: FLOOR_Y,
      type: 'trigger',
      once: true,
      onEnter(api) {
        const s = api._levelState;
        if (!s || s.hatchOpen) return;
        s.hatchOpen = true;

        // Snap open the floor hatch
        const platforms = api._levelPlatforms;
        for (let i = platforms.length - 1; i >= 0; i--) {
          if (platforms[i]._isHatch) {
            platforms[i].broken = true;
            platforms[i].invisible = true;
            break;
          }
        }

        // Reveal the 3 recessed Vermilion spikes
        for (const h of api._levelHazards) {
          if (h.x === HATCH_X && h.type === 'spikes') {
            h.hidden = false;
            h.disabled = false;
          }
        }

        // Lock Jump across both keyboard and mobile touch buttons
        s.jumpLocked = true;
        api.input.setJumpLocked(true);

        // Anchor horizontal movement inside the drop zone while the full-screen ad is open
        // so players cannot blindly run into spikes behind the opaque overlay.
        const player = api.player;
        const clampedX = Math.max(508, Math.min(556, Math.round(player.x)));
        player.x = clampedX;
        player.vx = 0;
        if (player.vy < 0) player.vy = 0;

        platforms.push(
          {
            x: clampedX - 8,
            y: 0,
            w: 8,
            h: FLOOR_Y,
            type: 'solid',
            invisible: true,
            _isPaywallWall: true,
          },
          {
            x: clampedX + PLAYER_W,
            y: 0,
            w: 8,
            h: FLOOR_Y,
            type: 'solid',
            invisible: true,
            _isPaywallWall: true,
          }
        );

        api.audio.play('vine_boom');
        api.audio.play('sheru_money', { channel: 'theme', loop: true, volume: 0.55 });
        showFullPaywall(api, s);
      },
    },
  ],

  roasts: ROASTS,

  // ─── Lifecycle Hooks ─────────────────────────────────────────

  onLoad(api) {
    cleanupPaywall(api, this._state, { keepJumpLocked: false });
    api._levelState = this._state = makeState();
    api._levelPlatforms = this.platforms;
    api._levelHazards = this.hazards;
  },

  onReset(api) {
    cleanupPaywall(api, this._state, { keepJumpLocked: false });
    api._levelState = this._state = makeState();
    api._levelPlatforms = this.platforms;
    api._levelHazards = this.hazards;
  },

  onCleanup(api) {
    cleanupPaywall(api, this._state, { keepJumpLocked: false });
  },

  onUpdate(dt, api) {
    const s = this._state;
    if (!s) return;
    const player = api.player;

    // ── Deterministic Paywall Timers (180 ticks / 3.0s real [X] reveal, countdown, toast) ──
    if (s.paywallActive) {
      s.paywallTicks += 1;

      if (s.countdownEl && s.paywallTicks % 60 === 0) {
        s.countdownSeconds = s.countdownSeconds <= 1 ? 9 : s.countdownSeconds - 1;
        s.countdownEl.textContent = `Offer expires in 00:0${s.countdownSeconds}`;
      }

      if (!s.realXRevealed && s.paywallTicks >= REAL_X_REVEAL_TICKS) {
        s.realXRevealed = true;
        if (s.realCloseBtn) {
          s.realCloseBtn.classList.remove('is-concealed');
          s.realCloseBtn.classList.add('is-revealed', 'pw-pulse');
          s.realCloseBtn.removeAttribute('aria-hidden');
          s.realCloseBtn.tabIndex = 0;
        }
        api.audio?.play?.('click');
      }

      if (s.shakeTicks > 0) {
        s.shakeTicks -= 1;
        if (s.shakeTicks === 0 && s.cardEl) {
          s.cardEl.classList.remove('pw-shaking');
        }
      }

      if (s.toastTicks > 0) {
        s.toastTicks -= 1;
        if (s.toastTicks === 0 && s.toastEl) {
          s.toastEl.classList.remove('is-visible');
        }
      }
    }

    // ── Paywall jump-lock feedback (keyboard & mobile Jump button) ──
    if (s.paywallActive && api.input.lockedJumpJustPressed) {
      api.audio.play('wrong');
      flashPaywallWarning(s, 'SPACEBAR LOCKED — PAY KARO BHAI');
    }

    // ── Twist 1: falling tutorial signboard ──
    if (s.signFalling && !s.signTriggered) {
      s.signVy += 2800 * dt;
      s.signY += s.signVy * dt;

      for (const h of this.hazards) {
        if (h._isSign) {
          h.y = s.signY;
        }
      }

      if (s.signY + SIGN_H >= FLOOR_Y) {
        s.signY = FLOOR_Y - SIGN_H;
        s.signFalling = false;
        s.signTriggered = true;
        api.audio.play('bonk');
        for (const h of this.hazards) {
          if (h._isSign) {
            h.y = s.signY;
            h.disabled = true;
          }
        }
      }
    }

    // Check sign crush trigger when jumping beneath the signboard
    if (
      !s.signTriggered &&
      !s.signFalling &&
      !player.grounded &&
      player.vy < 0 &&
      player.y <= SIGN_CRUSH_TRIGGER_Y &&
      player.x + player.w > SIGN_X - 10 &&
      player.x < SIGN_X + SIGN_W + 10
    ) {
      s.signFalling = true;
      s.signVy = SIGN_FALL_SPEED;
      this.hazards.push({
        x: SIGN_X,
        y: s.signY,
        w: SIGN_W,
        h: SIGN_H,
        type: 'rect',
        direction: 'down',
        hidden: true,
        _isSign: true,
        sound: 'bonk',
        roast: 'Bro really trusted the tutorial',
      });
    }

    // ── Painted fake pit smirk ──
    if (
      !s.fakePitWalked &&
      player.grounded &&
      player.x + player.w > FAKE_PIT_X &&
      player.x < FAKE_PIT_X + FAKE_PIT_W
    ) {
      s.fakePitWalked = true;
      api.setNarrator("Wait... you didn't jump?");
    }

    // ── Fixed-position CLOSED AD drop sequence (triggered by Real [X]) ──
    if (s.dropActive && !s.dropLanded) {
      s.dropElapsed += dt;

      if (!s.dropFalling) {
        s.dropTelegraphTimer -= dt;
        if (s.dropTelegraphTimer <= 0) {
          s.dropTelegraphTimer = 0;
          s.dropFalling = true;
        }
      } else {
        s.dropY += DROP_FALL_VY * dt;

        // Backward dodge rule: player.x + player.w <= 500 is 100% safe;
        // anywhere overlapping x = 500..610 beneath the falling block crushes immediately.
        if (
          player.x + player.w > DROP_X &&
          player.x < DROP_X + DROP_W &&
          s.dropY + DROP_H > player.y &&
          s.dropY < player.y + player.h
        ) {
          api.triggerDeath('Ad hataya, par khud neeche dab gaya', 'bone_crack');
          return;
        }

        // Slam impact on floor
        if (s.dropY + DROP_H >= FLOOR_Y) {
          s.dropY = FLOOR_Y - DROP_H; // 388
          s.dropFalling = false;
          s.dropLanded = true;

          // Convert landed block into a normal solid platform
          this.platforms.push({
            x: DROP_X,
            y: FLOOR_Y - DROP_H,
            w: DROP_W,
            h: DROP_H,
            type: 'solid',
            fill: COLORS.MOVING_FILL,
            _isDroppedAd: true,
          });

          api.renderer.triggerShake(6, 0.16);
          spawnImpactDust(s.sparks, DROP_X, DROP_W, FLOOR_Y);
          api.setNarrator('Bach gaya! Ab block aur spikes kood ke nikal!');
        }
      }
    }

    // ── Twist 3: UPI FAILED stamp falling ──
    if (s.stampActive && !s.stampLanded) {
      s.stampVy += 3200 * dt;
      s.stampY += s.stampVy * dt;

      for (const h of this.hazards) {
        if (h._isStamp) {
          h.y = s.stampY;
        }
      }

      if (s.stampY + STAMP_H >= FLOOR_Y) {
        s.stampY = FLOOR_Y - STAMP_H;
        s.stampLanded = true;
        for (const h of this.hazards) {
          if (h._isStamp) {
            h.y = s.stampY;
            h.disabled = true;
          }
        }
      }
    }

    // ── Advance impact dust / spark puffs ──
    for (let i = s.sparks.length - 1; i >= 0; i--) {
      const sp = s.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        s.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 650 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }
  },

  onRender(ctx) {
    const s = this._state;
    if (!s) return;

    // ── Painted fake pit & paint bucket clue ──
    drawFakePit(ctx);
    drawPaintBucket(ctx);

    // ── Seamless floor patch over hidden spike recess until hatch opens ──
    if (!s.hatchOpen) {
      drawSeamlessHatchCover(ctx);
    }

    // ── Tutorial signboard (until crushed onto floor and replaced/hidden) ──
    if (!s.signTriggered || s.signFalling) {
      drawSignboard(ctx, s.signY, s.signFalling);
    }

    // ── Fixed-position CLOSED AD telegraph & falling block ──
    if (s.dropActive && !s.dropLanded) {
      if (!s.dropFalling) {
        drawDropZoneTelegraph(ctx, s.dropElapsed);
      }
      const shakeOffset = !s.dropFalling ? Math.sin(s.dropElapsed * 75) * 3 : 0;
      drawClosedAdBlock(ctx, DROP_X + shakeOffset, s.dropY);
    } else if (s.dropLanded) {
      // Label on top of the landed solid CLOSED AD platform
      drawClosedAdSurfaceDetail(ctx);
    }

    // ── UPI FAILED stamp ──
    if (s.stampActive) {
      drawStamp(ctx, s.stampX, s.stampY);
    }

    // ── Dust / spark particles ──
    for (const sp of s.sparks) {
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  },
};

// ─── Full-Screen Paywall Builder ─────────────────────────────────
function showFullPaywall(api, s) {
  s.paywallActive = true;
  s.paywallTicks = 0;
  s.countdownSeconds = 9;
  s.realXRevealed = false;
  s.toastTicks = 0;
  s.shakeTicks = 0;

  const overlay = document.createElement('div');
  overlay.id = 'paywall-full';
  overlay.className = 'paywall-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Spacebar Pro Paywall');

  // Flashing top ticker bar
  const ticker = document.createElement('div');
  ticker.className = 'paywall-ticker';
  ticker.textContent = '⚠️ JUMP LICENSE EXPIRED • FREE TRIAL ENDED ⚠️';
  overlay.appendChild(ticker);

  // Centered inner promo card
  const card = document.createElement('div');
  card.id = 'paywall-card';
  card.className = 'paywall-card';

  // Real [X] inside top-left corner of center banner (opposite fake [X]), concealed for first 3.0s (180 ticks)
  const realCloseBtn = document.createElement('button');
  realCloseBtn.id = 'paywall-outer-close';
  realCloseBtn.type = 'button';
  realCloseBtn.className = 'paywall-real-close is-concealed';
  realCloseBtn.textContent = '✕';
  realCloseBtn.setAttribute('aria-label', 'Close Paywall');
  realCloseBtn.setAttribute('aria-hidden', 'true');
  realCloseBtn.tabIndex = -1;
  realCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!s.paywallActive || !s.realXRevealed) return;
    api.audio.unlock();
    api.audio.play('click');
    handleRealClose(api, s);
  });
  card.appendChild(realCloseBtn);

  // Fake [X] bait inside top-right corner of inner card
  const fakeCloseBtn = document.createElement('button');
  fakeCloseBtn.id = 'paywall-fake-close';
  fakeCloseBtn.type = 'button';
  fakeCloseBtn.className = 'paywall-fake-close';
  fakeCloseBtn.textContent = '✕';
  fakeCloseBtn.setAttribute('aria-label', 'Fake Close');
  fakeCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    api.audio.unlock();
    api.audio.play('aayein');
    flashPaywallWarning(s, 'WO FAKE X THA BHAI 😂');
    api.setNarrator('Classic mobile ad trap.');
  });
  card.appendChild(fakeCloseBtn);

  // Headline
  const title = document.createElement('h2');
  title.className = 'paywall-title';
  title.textContent = 'UNLOCK SPACEBAR PRO™';
  card.appendChild(title);

  // Mocking subtitle
  const subtitle = document.createElement('p');
  subtitle.className = 'paywall-subtitle';
  subtitle.textContent =
    'You have used 0/0 free jumps. Pay to jump like a normal person.';
  card.appendChild(subtitle);

  // Pricing block + fake resetting countdown
  const pricing = document.createElement('div');
  pricing.className = 'paywall-pricing';

  const oldPrice = document.createElement('span');
  oldPrice.className = 'paywall-price-old';
  oldPrice.textContent = '₹19,999';

  const newPrice = document.createElement('span');
  newPrice.className = 'paywall-price-new';
  newPrice.textContent = '₹199 ONLY';

  const countdownBadge = document.createElement('span');
  countdownBadge.id = 'paywall-countdown';
  countdownBadge.className = 'paywall-countdown';
  countdownBadge.textContent = 'Offer expires in 00:09';

  pricing.appendChild(oldPrice);
  pricing.appendChild(newPrice);
  pricing.appendChild(countdownBadge);
  card.appendChild(pricing);

  // Social proof pill
  const social = document.createElement('div');
  social.className = 'paywall-social';
  social.textContent = '🔥 4,269 players already paid (Skill Issue Plan)';
  card.appendChild(social);

  // Big yellow CTA button
  const payBtn = document.createElement('button');
  payBtn.id = 'paywall-pay-btn';
  payBtn.type = 'button';
  payBtn.className = 'ink-btn ink-btn--yellow paywall-cta';
  payBtn.textContent = 'PAY ₹199 VIA UPI';
  payBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    api.audio.unlock();
    handlePayClick(api, s);
  });
  card.appendChild(payBtn);

  overlay.appendChild(card);

  // Floating feedback toast for fake [X] & locked Spacebar shakes
  const toast = document.createElement('div');
  toast.id = 'paywall-toast';
  toast.className = 'paywall-toast';
  toast.setAttribute('role', 'status');
  overlay.appendChild(toast);

  // Mount inside #ui-trap-layer (100% covers 16:9 stage without obscuring mobile touch controls)
  api.ui.mountTrapElement('paywall', overlay);

  s.paywallEl = overlay;
  s.cardEl = card;
  s.realCloseBtn = realCloseBtn;
  s.countdownEl = countdownBadge;
  s.toastEl = toast;
}

function flashPaywallWarning(s, message) {
  if (!s.paywallActive) return;

  if (s.cardEl) {
    s.cardEl.classList.remove('pw-shaking');
    void s.cardEl.offsetWidth;
    s.cardEl.classList.add('pw-shaking');
    s.shakeTicks = 22;
  }

  if (s.toastEl) {
    s.toastEl.textContent = message;
    s.toastEl.classList.add('is-visible');
    s.toastTicks = 87;
  }
}

// ─── Real [X] Close → Fixed-Position CLOSED AD Drop ──────────────
function handleRealClose(api, s) {
  cleanupPaywall(api, s, { keepJumpLocked: false });

  s.dropActive = true;
  s.dropTelegraphTimer = DROP_TELEGRAPH_S;
  s.dropElapsed = 0;
  s.dropFalling = false;
  s.dropLanded = false;
  s.dropY = DROP_START_Y;

  api.audio.play('bhag_arjun');
  api.setNarrator('BHAG PEECHE! AD GIR RAHA HAI!');
}

// ─── PAY ₹199 VIA UPI → Stamp Death (Jump Remains Locked) ────────
function handlePayClick(api, s) {
  cleanupPaywall(api, s, { keepJumpLocked: true });
  api.audio.play('emotional_damage');

  const player = api.player;
  s.stampActive = true;
  s.stampX = Math.max(
    12,
    Math.min(960 - STAMP_W - 12, player.x + PLAYER_W * 0.5 - STAMP_W * 0.5)
  );
  s.stampY = STAMP_SPAWN_Y;
  s.stampVy = STAMP_FALL_SPEED_INIT;

  api._levelHazards.push({
    x: s.stampX,
    y: s.stampY,
    w: STAMP_W,
    h: STAMP_H,
    type: 'rect',
    direction: 'down',
    hidden: true,
    _isStamp: true,
    sound: 'emotional_damage',
    roast: 'Account mein sirf ₹0.42 hain bhai',
  });

  api.setNarrator('UPI FAILED — insufficient balance.');
}

// ─── Particle Helper ─────────────────────────────────────────────
function spawnImpactDust(sparks, x, w, floorY) {
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const originX = side < 0 ? x + 6 : x + w - 6;
    sparks.push({
      x: originX + (Math.random() - 0.5) * 14,
      y: floorY - 3,
      vx: side * (70 + Math.random() * 140),
      vy: -(90 + Math.random() * 160),
      size: 4 + Math.random() * 3.5,
      life: 0.28 + Math.random() * 0.18,
      maxLife: 0.46,
      color: i % 3 === 0 ? COLORS.MOVING_FILL : '#E5E0D5',
    });
  }
}

// ─── Canvas Drawing Helpers ──────────────────────────────────────
function drawFakePit(ctx) {
  ctx.save();
  ctx.fillStyle = '#2A2520';
  ctx.fillRect(FAKE_PIT_X, FLOOR_Y, FAKE_PIT_W, 48);

  // Messy paint-roller drip edges
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(FAKE_PIT_X - 3 + i * 2.5, FLOOR_Y, 2, 6 + (i % 3) * 4);
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(FAKE_PIT_X + FAKE_PIT_W - 1 + i * 2, FLOOR_Y, 2, 4 + (i % 2) * 5);
  }

  ctx.fillStyle = '#1A1510';
  ctx.fillRect(FAKE_PIT_X + 4, FLOOR_Y + 2, FAKE_PIT_W - 8, 10);
  ctx.restore();
}

function drawPaintBucket(ctx) {
  ctx.save();
  ctx.translate(PAINT_BUCKET_X, FLOOR_Y - 2);
  ctx.rotate(0.45);

  ctx.fillStyle = '#8B7355';
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 2;
  ctx.fillRect(-6, -12, 12, 14);
  ctx.strokeRect(-6, -12, 12, 14);

  ctx.fillStyle = '#2A2520';
  ctx.beginPath();
  ctx.ellipse(8, 2, 8, 4, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5C4A32';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -12, 7, Math.PI, 0);
  ctx.stroke();

  ctx.restore();
}

function drawSeamlessHatchCover(ctx) {
  // Hides platform joint lines over x = 684..744 so the floor looks 100% flat before trigger
  ctx.save();
  ctx.fillStyle = COLORS.BG_PAPER;
  ctx.fillRect(HATCH_X - 3, FLOOR_Y - 2.5, HATCH_W + 6, 3);

  ctx.fillStyle = COLORS.PLATFORM_FILL;
  ctx.fillRect(HATCH_X - 3, FLOOR_Y + 1.5, HATCH_W + 6, FLOOR_H - 3);

  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(HATCH_X - 4, FLOOR_Y);
  ctx.lineTo(HATCH_X + HATCH_W + 4, FLOOR_Y);
  ctx.stroke();
  ctx.restore();
}

function drawSignboard(ctx, signY, isFalling) {
  ctx.save();

  ctx.fillStyle = COLORS.INK;
  ctx.beginPath();
  ctx.roundRect(SIGN_X + 4, signY + 4, SIGN_W, SIGN_H, 4);
  ctx.fill();

  ctx.fillStyle = isFalling ? '#FFE4E1' : COLORS.CARD_WHITE;
  ctx.strokeStyle = isFalling ? COLORS.HAZARD_VERMILION : COLORS.INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(SIGN_X, signY, SIGN_W, SIGN_H, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = COLORS.INK;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PRESS SPACE TO JUMP →', SIGN_X + SIGN_W * 0.5, signY + SIGN_H * 0.5);

  if (!isFalling) {
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(SIGN_X + 20, signY + SIGN_H);
    ctx.lineTo(SIGN_X + 20, FLOOR_Y);
    ctx.moveTo(SIGN_X + SIGN_W - 20, signY + SIGN_H);
    ctx.lineTo(SIGN_X + SIGN_W - 20, FLOOR_Y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDropZoneTelegraph(ctx, elapsed) {
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * 26);

  ctx.save();
  // Vertical danger beam
  ctx.fillStyle = `rgba(255, 59, 48, ${0.10 + pulse * 0.14})`;
  ctx.fillRect(DROP_X, DROP_START_Y + DROP_H, DROP_W, FLOOR_Y - (DROP_START_Y + DROP_H));

  // Pulsing dashed red zone outline on floor
  ctx.strokeStyle = COLORS.HAZARD_VERMILION;
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(DROP_X + 1.5, FLOOR_Y - 26, DROP_W - 3, 26);
  ctx.setLineDash([]);

  // Thick floor danger strip & DROP ZONE label
  ctx.fillStyle = pulse > 0.4 ? COLORS.HAZARD_VERMILION : COLORS.INK;
  ctx.fillRect(DROP_X, FLOOR_Y - 6, DROP_W, 6);

  ctx.fillStyle = COLORS.HAZARD_VERMILION;
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DROP ZONE', DROP_X + DROP_W * 0.5, FLOOR_Y - 15);
  ctx.restore();
}

function drawClosedAdBlock(ctx, x, y) {
  ctx.save();

  ctx.fillStyle = COLORS.INK;
  ctx.fillRect(x + 4, y + 4, DROP_W, DROP_H);

  ctx.fillStyle = COLORS.MOVING_FILL;
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 3;
  ctx.fillRect(x, y, DROP_W, DROP_H);
  ctx.strokeRect(x, y, DROP_W, DROP_H);

  drawClosedAdMarkings(ctx, x, y);
  ctx.restore();
}

function drawClosedAdSurfaceDetail(ctx) {
  ctx.save();
  drawClosedAdMarkings(ctx, DROP_X, FLOOR_Y - DROP_H);
  ctx.restore();
}

function drawClosedAdMarkings(ctx, x, y) {
  ctx.fillStyle = COLORS.INK;
  ctx.font = '800 13px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CLOSED AD', x + DROP_W * 0.5, y + DROP_H * 0.5);

  // Corner rivet details
  const pad = 8;
  for (const [rx, ry] of [
    [x + pad, y + pad],
    [x + DROP_W - pad, y + pad],
    [x + pad, y + DROP_H - pad],
    [x + DROP_W - pad, y + DROP_H - pad],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStamp(ctx, stampX, stampY) {
  ctx.save();

  ctx.fillStyle = COLORS.INK;
  ctx.beginPath();
  ctx.roundRect(stampX + 5, stampY + 5, STAMP_W, STAMP_H, 6);
  ctx.fill();

  ctx.fillStyle = COLORS.HAZARD_VERMILION;
  ctx.strokeStyle = COLORS.INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(stampX, stampY, STAMP_W, STAMP_H, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = COLORS.CARD_WHITE;
  ctx.font = '800 13px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('UPI FAILED —', stampX + STAMP_W * 0.5, stampY + STAMP_H * 0.36);

  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('₹0.42 BALANCE', stampX + STAMP_W * 0.5, stampY + STAMP_H * 0.65);

  ctx.restore();
}

export default level1FreeTrial;
