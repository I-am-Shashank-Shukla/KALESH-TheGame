/**
 * Context-aware deterministic Roast & Troll Audio Director.
 * Evaluates player death context, repeat mistakes, late-night sessions, idle stalls,
 * manual restarts, and high-BP respawns without mutating any level module.
 */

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

export class RoastDirector {
  constructor() {
    this.activeLevelSlug = null;
    this.deathSpots = [];
    this.idleSec = 0;
    this.idleFiredThisAttempt = false;
    this.lateNightFiredThisSession = false;
    this.lastBpPulseTime = -Infinity;

    this._chokeIdx = 0;
    this._instantIdx = 0;
    this._repeatIdx = 0;
  }

  resetSession() {
    this.lateNightFiredThisSession = false;
    this.lastBpPulseTime = -Infinity;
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

    const hasDeathX = Number.isFinite(deathX);
    if (hasDeathX) {
      this.deathSpots.push(deathX);
    }

    // Priority 1: 99% Heartbreak Death (within 1.8 tiles of exit door)
    if (hasDeathX && Number.isFinite(doorX) && Math.abs(deathX - doorX) <= 1.8) {
      const text = CHOKE_ROASTS[this._chokeIdx % CHOKE_ROASTS.length];
      this._chokeIdx += 1;
      return { text, sfxKey: 'dramatic_serial_sting', code: 'choke_99' };
    }

    // Priority 2: Instant Spawn Death (<= 1.1s into attempt)
    if (Number.isFinite(attemptAgeSec) && attemptAgeSec <= 1.1) {
      const text = INSTANT_ROASTS[this._instantIdx % INSTANT_ROASTS.length];
      this._instantIdx += 1;
      return { text, sfxKey: 'sarcastic_claps', code: 'instant_spawn_death' };
    }

    // Priority 3: Same-Spot Repeat Victim (>= 3 deaths within 1.2 tiles of deathX)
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
        return { text, sfxKey: 'meri_jung_sad', code: 'repeat_spot' };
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

    return null;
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
      return { ...IDLE_RESULT };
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
