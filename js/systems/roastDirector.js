/**
 * Context-aware deterministic Roast & Text Commentary Director.
 * Evaluates player death context, repeat mistakes, late-night sessions, idle stalls,
 * rapid jump spam, victory roasts, and the 300ms deadpan silence + quiet bonk trick
 * using crisp on-screen Hinglish text + real meme SFX (zero TTS, zero Math.random, zero Date.now/setTimeout).
 */

export const ROAST_CATEGORIES = Object.freeze({
  GENERAL: 'general',
  JUMPING: 'jumping',
  TRAP_FAILURE: 'trap_failure',
  AI_PROFILING: 'ai_profiling',
  DESI_CHAOS: 'desi_chaos',
  NEAR_MISS: 'near_miss',
  REPEATED_DEATH: 'repeated_death',
  DEATH_HATER: 'death_hater',
  VICTORY: 'victory',
  PETTY_INTERRUPT: 'petty_interrupt',
});

const TEXT_ROAST_PACK_BY_CATEGORY = Object.freeze({
  [ROAST_CATEGORIES.GENERAL]: Object.freeze([
    'Itna confidence kis EMI pe?',
    'Movement dekh ke dukh hua.',
    'Seedha chalna premium feature hai?',
    'Character bhi confuse ho gaya.',
    'Aankhein khuli hain na?',
  ]),
  [ROAST_CATEGORIES.JUMPING]: Object.freeze([
    'Jump ka audition chal raha hai?',
    'Zameen se personal attachment hai?',
    'Hawa mein bas ummeedein thin.',
    'Landing ka plan kal banega?',
    'Uupar gaya, izzat neeche.',
  ]),
  [ROAST_CATEGORIES.TRAP_FAILURE]: Object.freeze([
    'Warning padhi thi, ya nahi?',
    'Trap ne attendance laga di.',
    'Aaj phir wahi practical.',
    'Confidence ka post-mortem karna padega.',
    'Yeh toh demo bhi nahi tha.',
  ]),
  [ROAST_CATEGORIES.AI_PROFILING]: Object.freeze([
    'Teri aadat ka screenshot le liya.',
    'Game ne tera biodata bana diya.',
    'Tu predictable nahi, timetable hai.',
    'Engine bhi bore ho gaya.',
    'Pattern samajh ke bhi wahi?',
  ]),
  [ROAST_CATEGORIES.DESI_CHAOS]: Object.freeze([
    'Mohalla meeting shuru ho gayi.',
    'Aaj hawa bhi personal hai.',
    'Kalesh ka mausam khul gaya.',
    'Traffic rules ne chhutti le li.',
    'Scene control se baahar hai.',
  ]),
  [ROAST_CATEGORIES.NEAR_MISS]: Object.freeze([
    'Bas itna sa reh gaya tha.',
    'Exit ne aankh maari, phir...',
    'Jeet ka screenshot reh gaya.',
    'Darwaze se bas hello hua.',
    'Kismat bhi buffering pe thi.',
  ]),
  [ROAST_CATEGORIES.REPEATED_DEATH]: Object.freeze([
    'Phir wahi? Nostalgia ho raha?',
    'Tera respawn toh salaried hai.',
    'Iss trap ka monthly pass hai?',
    'Galti ko ghar bana liya.',
    'Respawn button tera dost hai.',
  ]),
  [ROAST_CATEGORIES.DEATH_HATER]: Object.freeze([
    'Ant mein zameen hi jeeti.',
    'Shanti se girna bhi nahi aata.',
  ]),
  [ROAST_CATEGORIES.VICTORY]: Object.freeze([
    'Chalo, iss baar insaan lage.',
    'Victory accidental lag rahi hai.',
    'Mujhe bhi yakeen nahi hua.',
  ]),
  [ROAST_CATEGORIES.PETTY_INTERRUPT]: Object.freeze([
    'Main hota toh nahi girta.',
    'Bas dekh raha hoon main.',
    'Teri planning kaafi personal hai.',
    'Itna bhi kya bharosa khud pe?',
    'Chupchaap checkpoint tak jaa.',
    'Yeh confidence udhaar ka hai?',
    'Mujhe pehle se pata tha.',
    'Aaj phir entertainment mil gaya.',
    'Main kuch nahi bolunga. Bas.',
    'Teri kahani lambi hone waali hai.',
  ]),
});

const CHOKE_ROASTS = Object.freeze([
  '99% pe fail hone ki aadat purani lagti hai. 🚪💀',
  'Darwaza chhoo ke waapas aa gaya — legend!',
]);

const INSTANT_ROASTS = Object.freeze([
  'Waah bhai waah! Respawn hote hi marne ka talent! 👏🤡',
  'Speedrun kar raha hai ya suicide run? 💀',
  'Respawn hote hi marne ka world record tod diya.',
]);

const REPEAT_SPOT_ROASTS = Object.freeze([
  'Meri Jung chal rahi hai kya? Ek hi gaddhe mein 3 baar! 🎻😭',
  'Uss trap ko ab tera naam aur pata dono yaad ho gaya hai.',
  'Ek hi gaddhe mein 3 baar? Bhai tu bot se bhi zyada predictable hai.',
]);

const SKIP_INTRO_RESULT = Object.freeze({
  text: 'Intro skip kar diya? Exams mein bhi syllabus skip karta hai na? 🤡',
  sfxKey: 'fake_ping_bait',
  code: 'intro_skipped',
});

const MANUAL_RESTART_RESULT = Object.freeze({
  text: 'Khud hi haar maan li? Zero respect. 🏳️',
  sfxKey: 'meri_jung_sad',
  code: 'manual_restart',
});

const LATE_NIGHT_RESULT = Object.freeze({
  text: 'Raat ke baj gaye bhai, so jaa — kal bhi haarna hai. 🌙',
  sfxKey: 'fake_ping_bait',
  code: 'late_night',
});

const IDLE_RESULT = Object.freeze({
  text: 'Soch mat bhai, UPSC ka paper nahi hai — aage chal! ⏳',
  sfxKey: 'fake_ping_bait',
  code: 'idle_stall',
});

const STANDARD_DEATH_CATEGORIES = Object.freeze([
  ROAST_CATEGORIES.TRAP_FAILURE,
  ROAST_CATEGORIES.GENERAL,
  ROAST_CATEGORIES.DEATH_HATER,
  ROAST_CATEGORIES.PETTY_INTERRUPT,
]);

const AMBIENT_CATEGORIES = Object.freeze([
  ROAST_CATEGORIES.DESI_CHAOS,
  ROAST_CATEGORIES.GENERAL,
  ROAST_CATEGORIES.PETTY_INTERRUPT,
]);

const AMBIENT_COOLDOWN_TICKS = 360; // 6.0s @ 60Hz
const JUMP_WINDOW_TICKS = 180; // 3.0s @ 60Hz
const DEADPAN_SILENCE_TICKS = 18; // 300ms @ 60Hz
const DEADPAN_BONK_VOLUME = 0.45;

export class RoastDirector {
  constructor({ audio = null, ui = null } = {}) {
    this.audio = audio;
    this.ui = ui;

    this.activeLevelSlug = null;
    this.deathSpots = [];
    this.idleSec = 0;
    this.idleFiredThisAttempt = false;
    this.lateNightFiredThisSession = false;
    this.lastBpPulseTime = -Infinity;

    this.sessionDeaths = 0;
    this.sessionClears = 0;
    this.silenceTicksLeft = 0;
    this.ambientCooldownTicks = 0;

    this._simTick = 0;
    this._jumpWindow = [];
    this._catIdx = {};

    this._chokeIdx = 0;
    this._instantIdx = 0;
    this._repeatIdx = 0;
    this._repeatModeIdx = 0;
    this._stdDeathCatIdx = 0;
    this._instantCatIdx = 0;
    this._ambientCatIdx = 0;
  }

  setDependencies({ audio, ui } = {}) {
    if (audio !== undefined) this.audio = audio;
    if (ui !== undefined) this.ui = ui;
  }

  resetSession() {
    this.lateNightFiredThisSession = false;
    this.lastBpPulseTime = -Infinity;
    this.sessionDeaths = 0;
    this.sessionClears = 0;
    this.silenceTicksLeft = 0;
    this.ambientCooldownTicks = 0;
    this._simTick = 0;
    this._jumpWindow = [];
    this._catIdx = {};
    this._chokeIdx = 0;
    this._instantIdx = 0;
    this._repeatIdx = 0;
    this._repeatModeIdx = 0;
    this._stdDeathCatIdx = 0;
    this._instantCatIdx = 0;
    this._ambientCatIdx = 0;
    this.resetLevel(null);
  }

  resetLevel(levelSlug) {
    this.activeLevelSlug = levelSlug || null;
    this.deathSpots = [];
    this.lastBpPulseTime = -Infinity;
    this.resetAttempt();
  }

  resetAttempt() {
    this.idleSec = 0;
    this.idleFiredThisAttempt = false;
    this._jumpWindow = [];
  }

  nextTextRoast(category) {
    const pool = TEXT_ROAST_PACK_BY_CATEGORY[category];
    if (!pool || pool.length === 0) return null;
    const idx = this._catIdx[category] || 0;
    this._catIdx[category] = (idx + 1) % pool.length;
    return {
      text: pool[idx],
      category,
      index: idx,
    };
  }

  onIntroSkipped() {
    return { ...SKIP_INTRO_RESULT };
  }

  onManualRestart() {
    return { ...MANUAL_RESTART_RESULT };
  }

  onDeath({
    levelSlug = this.activeLevelSlug,
    deathX = NaN,
    doorX = NaN,
    attemptAgeSec = Infinity,
    deathCount = 1,
    localHour = new Date().getHours(),
  } = {}) {
    if (levelSlug && levelSlug !== this.activeLevelSlug) {
      this.resetLevel(levelSlug);
    }

    this.sessionDeaths += 1;

    const hasDeathX = Number.isFinite(deathX);
    if (hasDeathX) {
      this.deathSpots.push(deathX);
    }

    const isNearMiss = hasDeathX && Number.isFinite(doorX) && Math.abs(deathX - doorX) <= 1.8;

    // Priority 1: 99% Heartbreak Death (near_miss <= 1.8 tiles from exit door)
    if (isNearMiss) {
      this.silenceTicksLeft = 0;
      const text = CHOKE_ROASTS[this._chokeIdx % CHOKE_ROASTS.length];
      this._chokeIdx += 1;
      const tagline = this.nextTextRoast(ROAST_CATEGORIES.NEAR_MISS);
      return {
        text,
        sfxKey: 'dramatic_serial_sting',
        code: 'choke_99',
        category: ROAST_CATEGORIES.NEAR_MISS,
        tagline: tagline?.text || null,
      };
    }

    // 300ms Deadpan Silence + quiet bonk Trick on every 6th non-near-miss death
    if (this.sessionDeaths > 0 && this.sessionDeaths % 6 === 0) {
      this.silenceTicksLeft = DEADPAN_SILENCE_TICKS;
      return {
        text: null,
        sfxKey: null,
        code: 'deadpan_silence',
        deadpanSilence: true,
        silenceTicks: DEADPAN_SILENCE_TICKS,
      };
    }

    // Priority 2: Instant Spawn Death (<= 1.1s into attempt)
    if (Number.isFinite(attemptAgeSec) && attemptAgeSec <= 1.1) {
      const text = INSTANT_ROASTS[this._instantIdx % INSTANT_ROASTS.length];
      this._instantIdx += 1;
      const cat =
        this._instantCatIdx % 2 === 0
          ? ROAST_CATEGORIES.TRAP_FAILURE
          : ROAST_CATEGORIES.PETTY_INTERRUPT;
      this._instantCatIdx += 1;
      const tagline = this.nextTextRoast(cat);
      return {
        text,
        sfxKey: 'sarcastic_claps',
        code: 'instant_spawn_death',
        category: cat,
        tagline: tagline?.text || null,
      };
    }

    // Priority 3: Same-Spot Repeat Victim (>= 3 deaths within 1.2 tiles)
    if (hasDeathX) {
      let sameSpotCount = 0;
      for (let i = 0; i < this.deathSpots.length; i++) {
        if (Math.abs(this.deathSpots[i] - deathX) <= 1.2) {
          sameSpotCount += 1;
        }
      }
      if (sameSpotCount >= 3) {
        const text = REPEAT_SPOT_ROASTS[this._repeatIdx % REPEAT_SPOT_ROASTS.length];
        this._repeatIdx += 1;
        const cat =
          this._repeatModeIdx % 2 === 0
            ? ROAST_CATEGORIES.REPEATED_DEATH
            : ROAST_CATEGORIES.AI_PROFILING;
        this._repeatModeIdx += 1;
        const tagline = this.nextTextRoast(cat);
        return {
          text,
          sfxKey: 'meri_jung_sad',
          code: 'repeat_spot',
          category: cat,
          tagline: tagline?.text || null,
        };
      }
    }

    // Priority 4: Late-Night Player (00:00..03:59, once per session on death #2)
    if (
      !this.lateNightFiredThisSession &&
      localHour >= 0 &&
      localHour < 4 &&
      Number(deathCount) === 2
    ) {
      this.lateNightFiredThisSession = true;
      return { ...LATE_NIGHT_RESULT };
    }

    // Priority 5: Standard Deterministic Hinglish Text Roast Rotation
    const stdCategory =
      STANDARD_DEATH_CATEGORIES[this._stdDeathCatIdx % STANDARD_DEATH_CATEGORIES.length];
    this._stdDeathCatIdx += 1;
    const entry = this.nextTextRoast(stdCategory);
    if (!entry) return null;

    return {
      text: entry.text,
      sfxKey: null,
      code: 'text_roast',
      category: entry.category,
    };
  }

  onLevelClear({ levelSlug = this.activeLevelSlug, deathCount = 0 } = {}) {
    if (levelSlug && levelSlug !== this.activeLevelSlug) {
      this.activeLevelSlug = levelSlug;
    }
    this.sessionClears += 1;

    const shouldRoastVictory = this.sessionClears % 2 === 0 || Number(deathCount) >= 3;
    if (!shouldRoastVictory) {
      return null;
    }

    const entry = this.nextTextRoast(ROAST_CATEGORIES.VICTORY);
    if (!entry) return null;

    return {
      text: entry.text,
      sfxKey: null,
      code: 'victory_roast',
      category: entry.category,
    };
  }

  update(dt = 1 / 60, context = {}) {
    const stepTicks =
      typeof dt === 'number' && Number.isFinite(dt)
        ? dt <= 0
          ? 0
          : Math.max(1, Math.round(dt * 60))
        : 1;
    if (stepTicks <= 0) return null;

    this._simTick += stepTicks;
    if (this.ambientCooldownTicks > 0) {
      this.ambientCooldownTicks = Math.max(0, this.ambientCooldownTicks - stepTicks);
    }

    let firedEvent = null;

    // 1. Deterministic 18-tick (300ms) Deadpan Silence -> quiet bonk + "..." toast
    if (this.silenceTicksLeft > 0) {
      this.silenceTicksLeft = Math.max(0, this.silenceTicksLeft - stepTicks);
      if (this.silenceTicksLeft === 0) {
        this.audio?.play?.('bonk', DEADPAN_BONK_VOLUME);
        this.ui?.showToast?.('...', 1500);
        firedEvent = {
          text: '...',
          sfxKey: 'bonk',
          volume: DEADPAN_BONK_VOLUME,
          code: 'deadpan_bonk',
        };
      }
    }

    // 2. Rapid Jumping Spam Without Progressing (>= 4 jumps within 180 ticks / 3.0s)
    if (context && context.isPlaying) {
      while (
        this._jumpWindow.length > 0 &&
        this._simTick - this._jumpWindow[0].tick > JUMP_WINDOW_TICKS
      ) {
        this._jumpWindow.shift();
      }
      if (context.jumpJustPressed) {
        this._jumpWindow.push({ tick: this._simTick, x: Number(context.heroX) || 0 });
      }
      if (!firedEvent && this._jumpWindow.length >= 4 && this.ambientCooldownTicks === 0) {
        const startX = this._jumpWindow[0].x;
        const curX = Number(context.heroX) || 0;
        if (Math.abs(curX - startX) <= 64) {
          this._jumpWindow.length = 0;
          this.ambientCooldownTicks = AMBIENT_COOLDOWN_TICKS;
          const entry = this.nextTextRoast(ROAST_CATEGORIES.JUMPING);
          if (entry) {
            this.ui?.showToast?.(entry.text, 2200);
            firedEvent = {
              text: entry.text,
              sfxKey: null,
              code: 'ambient_jumping',
              category: entry.category,
            };
          }
        }
      }
    }

    return firedEvent;
  }

  updateIdle(dt, { isPlaying = true, isGrounded = false, isMoving = false } = {}) {
    if (!isPlaying || !isGrounded || isMoving || this.idleFiredThisAttempt) {
      if (!isPlaying || !isGrounded || isMoving) {
        this.idleSec = 0;
      }
      return null;
    }

    this.idleSec += Math.max(0, Number(dt) || 0);
    if (this.idleSec >= 4.5) {
      this.idleFiredThisAttempt = true;
      let ambientTag = null;
      if (this.ambientCooldownTicks === 0) {
        this.ambientCooldownTicks = AMBIENT_COOLDOWN_TICKS;
        const cat = AMBIENT_CATEGORIES[this._ambientCatIdx % AMBIENT_CATEGORIES.length];
        this._ambientCatIdx += 1;
        ambientTag = this.nextTextRoast(cat);
      }
      return {
        ...IDLE_RESULT,
        ...(ambientTag && {
          tagline: ambientTag.text,
          category: ambientTag.category,
        }),
      };
    }
    return null;
  }

  onRespawn({ deathCount = 0, simSeconds = 0 } = {}) {
    this.resetAttempt();
    if (Number(deathCount) >= 8 && simSeconds - this.lastBpPulseTime >= 4.0) {
      this.lastBpPulseTime = simSeconds;
      return { sfxKey: 'bp_thump_fast', code: 'high_bp_pulse' };
    }
    return null;
  }
}
