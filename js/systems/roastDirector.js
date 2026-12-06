/**
 * Context-aware deterministic Roast & Narrator Pack 02 Director.
 * Evaluates player death context, repeat mistakes, late-night sessions, idle stalls,
 * rapid jump spam, victory roasts, and the 300ms deadpan silence + quiet bonk trick
 * without mutating any level module (zero Math.random, zero Date.now/setTimeout).
 */
import {
  NARRATOR_PACK_02,
  NARRATOR_PACK_02_BY_CATEGORY,
  PACK02_CATEGORIES,
} from '../data/narratorPack02.js';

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
  PACK02_CATEGORIES.TRAP_FAILURE,
  PACK02_CATEGORIES.GENERAL,
  PACK02_CATEGORIES.DEATH_HATER,
  PACK02_CATEGORIES.PETTY_INTERRUPT,
]);

const AMBIENT_CATEGORIES = Object.freeze([
  PACK02_CATEGORIES.DESI_CHAOS,
  PACK02_CATEGORIES.GENERAL,
  PACK02_CATEGORIES.PETTY_INTERRUPT,
]);

const AMBIENT_COOLDOWN_TICKS = 360; // 6.0s @ 60Hz
const JUMP_WINDOW_TICKS = 180; // 3.0s @ 60Hz
const DEADPAN_SILENCE_TICKS = 18; // 300ms @ 60Hz
const DEADPAN_BONK_VOLUME = 0.45;
const PACK2_DEFAULT_DISPLAY_TICKS = 135;

export { NARRATOR_PACK_02, NARRATOR_PACK_02_BY_CATEGORY, PACK02_CATEGORIES };

export class RoastDirector {
  constructor({ audio = null, voiceDirector = null, ui = null } = {}) {
    this.audio = audio;
    this.voiceDirector = voiceDirector;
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

  setDependencies({ audio, voiceDirector, ui } = {}) {
    if (audio !== undefined) this.audio = audio;
    if (voiceDirector !== undefined) this.voiceDirector = voiceDirector;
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

  _isLevelScriptedVoiceActive() {
    const vs = this.voiceDirector?.getState?.();
    return Boolean(vs?.active && vs.key && !String(vs.key).startsWith('np2_'));
  }

  nextPack2Line(category) {
    const pool = NARRATOR_PACK_02_BY_CATEGORY[category];
    if (!pool || pool.length === 0) return null;
    const idx = this._catIdx[category] || 0;
    this._catIdx[category] = (idx + 1) % pool.length;
    return pool[idx];
  }

  _speakCategory(category, durationTicks = PACK2_DEFAULT_DISPLAY_TICKS) {
    if (this._isLevelScriptedVoiceActive()) return null;
    const entry = this.nextPack2Line(category);
    if (!entry) return null;
    this.voiceDirector?.speak?.(entry.key, entry.subtitle, durationTicks, entry.mood);
    return entry;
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
      const voice = this._speakCategory(PACK02_CATEGORIES.NEAR_MISS);
      return {
        text,
        sfxKey: 'dramatic_serial_sting',
        code: 'choke_99',
        ...(voice && {
          voiceKey: voice.key,
          voiceSubtitle: voice.subtitle,
          voiceMood: voice.mood,
          voiceCategory: voice.category,
        }),
      };
    }

    // 300ms Deadpan Silence + quiet bonk Trick on every 6th non-near-miss death (when no level voice is active)
    if (
      this.sessionDeaths > 0 &&
      this.sessionDeaths % 6 === 0 &&
      !this._isLevelScriptedVoiceActive()
    ) {
      this.voiceDirector?.stop?.();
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
          ? PACK02_CATEGORIES.TRAP_FAILURE
          : PACK02_CATEGORIES.PETTY_INTERRUPT;
      this._instantCatIdx += 1;
      const voice = this._speakCategory(cat);
      return {
        text,
        sfxKey: 'sarcastic_claps',
        code: 'instant_spawn_death',
        ...(voice && {
          voiceKey: voice.key,
          voiceSubtitle: voice.subtitle,
          voiceMood: voice.mood,
          voiceCategory: voice.category,
        }),
      };
    }

    // Priority 3: Same-Spot Repeat Victim (>= 3 deaths within 1.2 tiles) -> alternates repeated_death & ai_profiling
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
            ? PACK02_CATEGORIES.REPEATED_DEATH
            : PACK02_CATEGORIES.AI_PROFILING;
        this._repeatModeIdx += 1;
        const voice = this._speakCategory(cat);
        return {
          text,
          sfxKey: 'meri_jung_sad',
          code: 'repeat_spot',
          ...(voice && {
            voiceKey: voice.key,
            voiceSubtitle: voice.subtitle,
            voiceMood: voice.mood,
            voiceCategory: voice.category,
          }),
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

    // Priority 5: Standard Death Pack 02 Rotation (trap_failure / general / death_hater / petty_interrupt)
    const stdCategory =
      STANDARD_DEATH_CATEGORIES[this._stdDeathCatIdx % STANDARD_DEATH_CATEGORIES.length];
    this._stdDeathCatIdx += 1;
    const voice = this._speakCategory(stdCategory);
    if (!voice) return null;

    return {
      text: voice.subtitle,
      sfxKey: null,
      code: 'narrator_pack2',
      voiceKey: voice.key,
      voiceSubtitle: voice.subtitle,
      voiceMood: voice.mood,
      voiceCategory: voice.category,
    };
  }

  onLevelClear({ levelSlug = this.activeLevelSlug, deathCount = 0 } = {}) {
    if (levelSlug && levelSlug !== this.activeLevelSlug) {
      this.activeLevelSlug = levelSlug;
    }
    this.sessionClears += 1;

    if (this._isLevelScriptedVoiceActive()) {
      return null;
    }

    const shouldSpeakVictory = this.sessionClears % 2 === 0 || Number(deathCount) >= 3;
    if (!shouldSpeakVictory) {
      return null;
    }

    const voice = this._speakCategory(PACK02_CATEGORIES.VICTORY);
    if (!voice) return null;

    return {
      text: voice.subtitle,
      sfxKey: null,
      code: 'victory_roast',
      voiceKey: voice.key,
      voiceSubtitle: voice.subtitle,
      voiceMood: voice.mood,
      voiceCategory: voice.category,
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
      if (
        !firedEvent &&
        this._jumpWindow.length >= 4 &&
        this.ambientCooldownTicks === 0 &&
        !this._isLevelScriptedVoiceActive()
      ) {
        const startX = this._jumpWindow[0].x;
        const curX = Number(context.heroX) || 0;
        if (Math.abs(curX - startX) <= 64) {
          this._jumpWindow.length = 0;
          this.ambientCooldownTicks = AMBIENT_COOLDOWN_TICKS;
          const voice = this._speakCategory(PACK02_CATEGORIES.JUMPING);
          if (voice) {
            firedEvent = {
              text: voice.subtitle,
              sfxKey: null,
              code: 'ambient_jumping',
              voiceKey: voice.key,
              voiceSubtitle: voice.subtitle,
              voiceMood: voice.mood,
              voiceCategory: voice.category,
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
      let voice = null;
      if (this.ambientCooldownTicks === 0 && !this._isLevelScriptedVoiceActive()) {
        this.ambientCooldownTicks = AMBIENT_COOLDOWN_TICKS;
        const cat = AMBIENT_CATEGORIES[this._ambientCatIdx % AMBIENT_CATEGORIES.length];
        this._ambientCatIdx += 1;
        voice = this._speakCategory(cat);
      }
      return {
        ...IDLE_RESULT,
        ...(voice && {
          voiceKey: voice.key,
          voiceSubtitle: voice.subtitle,
          voiceMood: voice.mood,
          voiceCategory: voice.category,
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
