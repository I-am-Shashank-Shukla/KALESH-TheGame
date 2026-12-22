import { AUDIO_DURATION_ESTIMATES, SOUND_KEYS } from './config.js';

export const AUDIO_CHANNELS = Object.freeze({
  SFX: 'sfx',
  MEME: 'meme',
  THEME: 'theme',
});

// Shared royalty-free SFX in assets/sounds/.
export const PACK3_SOUND_PATHS = Object.freeze({
  aadhaar_scan_beep: 'assets/sounds/aadhaar_scan_beep.mp3',
  title_slam_hit: 'assets/sounds/title_slam_hit.mp3',
  glitch_error_pop: 'assets/sounds/glitch_error_pop.mp3',
  vault_unlock_clank: 'assets/sounds/vault_unlock_clank.mp3',
  goofy_clown_horn: 'assets/sounds/goofy_clown_horn.mp3',
  challan_whistle: 'assets/sounds/challan_whistle.mp3',
  sarcastic_claps: 'assets/sounds/sarcastic_claps.mp3',
  kyc_rejected_buzzer: 'assets/sounds/kyc_rejected_buzzer.mp3',
  paint_bucket_splash: 'assets/sounds/paint_bucket_splash.mp3',
  cartoon_tiptoe: 'assets/sounds/cartoon_tiptoe.mp3',
});

export const MEME_SOUND_KEYS = Object.freeze([
  ...SOUND_KEYS.filter((k) => k !== 'bonk' && k !== 'click'),
  'dramatic_serial_sting',
  'kanchana_jumpscare',
  'meri_jung_sad',
]);

export const MEME_SOUND_PATHS = Object.freeze(
  Object.fromEntries(MEME_SOUND_KEYS.map((k) => [k, `assets/sounds/meme/${k}.mp3`]))
);

/**
 * Unconditionally resolve all audio keys -> relative MP3 URLs (`assets/sounds/` and `assets/sounds/meme/`).
 */
export function getResolvedSoundPaths() {
  return {
    bonk: 'assets/sounds/bonk.mp3',
    click: 'assets/sounds/click.mp3',
    ...PACK3_SOUND_PATHS,
    ...MEME_SOUND_PATHS,
  };
}

const ACTIVE_SOUND_PATHS = Object.freeze(getResolvedSoundPaths());

export const PACK3_DURATION_ESTIMATES = Object.freeze({
  aadhaar_scan_beep: 0.83,
  title_slam_hit: 2.02,
  glitch_error_pop: 1.32,
  vault_unlock_clank: 1.89,
  goofy_clown_horn: 2.62,
  challan_whistle: 0.80,
  dramatic_serial_sting: 2.42,
  kanchana_jumpscare: 2.22,
  meri_jung_sad: 2.62,
  sarcastic_claps: 2.22,
  kyc_rejected_buzzer: 2.57,
  paint_bucket_splash: 2.42,
  cartoon_tiptoe: 2.42,
});

const LONG_MEME_STING_KEYS = new Set([
  'dramatic_serial_sting',
  'kanchana_jumpscare',
  'meri_jung_sad',
  'sarcastic_claps',
]);

// Chapter 2 Wishlist Sound Aliases -> upgraded to real Pack 3 SFX / meme MP3s / portal stings (zero 404s)
export const CH2_SOUND_ALIASES = Object.freeze({
  emi_bounce_siren: 'kyc_rejected_buzzer',
  matka_crack_drop: 'bonk',
  loan_chain_clang: 'vault_unlock_clank',
  anvil_smash_free: 'tehelka',
  budget_cut_snap: 'wrong',
  budget_expired_stamp: 'title_slam_hit',
  coin_tax_crush: 'bonk',
  investor_saved: 'yaad_aya',
  eraser_rub_squeak: 'saw_gasp',
  pencil_scribble_zip: 'whatsapp_ping',
  door_rage_roar: 'kanchana_jumpscare',
  viewport_shrink_zip: 'record_scratch',
  magnifier_pop_ding: 'aadhaar_scan_beep',
  paint_flood_alarm: 'paint_bucket_splash',
  resize_snap_full: 'yaad_aya',
  browser_popup_ding: 'glitch_error_pop',
  windows_freeze_buzz: 'glitch_error_pop',
  phone_ring_mummy: 'whatsapp_ping',
  tv_static_snap: 'record_scratch',
});

// Cinematic Intro & RoastDirector Sound Aliases -> upgraded to real Pack 3 SFX / meme MP3s / portal stings (zero 404s)
export const CINEMATIC_SOUND_ALIASES = Object.freeze({
  mouse_click_bait: 'click',
  vortex_suck_in: 'saw_gasp',
  bp_thump_fast: 'click',
  whip_pan_whoosh: 'record_scratch',
  fake_win_rip: 'record_scratch',
  eyebrow_slam_boom: 'title_slam_hit',
  abbe_yaar_sigh: 'meri_jung_sad',
  fake_ping_bait: 'whatsapp_ping',
});

// Chapter 3 zero-KB procedural Web Audio synths
export const CHAPTER3_SYNTH_KEYS = Object.freeze([
  'stamp_thud',
  'mouse_click',
  'parrot_squawk',
  'card_slap',
  'cooker_whistle',
  'dhol_roll_hit',
  'marks_ding',
  'ai_ping',
]);

export const CHAPTER3_SYNTH_DURATIONS = Object.freeze({
  stamp_thud: 0.24,
  mouse_click: 0.06,
  parrot_squawk: 0.34,
  card_slap: 0.14,
  cooker_whistle: 0.62,
  dhol_roll_hit: 0.56,
  marks_ding: 0.48,
  ai_ping: 0.38,
});

export const CHAPTER4_SYNTH_KEYS = Object.freeze([
  'breaker_pop',
  'modem_lag',
  'phone_ring',
  'siren_ticker',
  'projector_whir',
  'crt_glitch',
  'bsod_crash',
]);

export const CHAPTER4_SYNTH_DURATIONS = Object.freeze({
  breaker_pop: 0.44,
  modem_lag: 0.34,
  phone_ring: 0.56,
  siren_ticker: 0.42,
  projector_whir: 0.52,
  crt_glitch: 0.36,
  bsod_crash: 0.72,
});

export const PHYSICAL_SYNTH_KEYS = Object.freeze([
  'phys_jump',
  'phys_land_soft',
  'phys_land_heavy',
  'phys_ink_crack',
  'phys_respawn',
]);

export const PHYSICAL_SYNTH_DURATIONS = Object.freeze({
  phys_jump: 0.14,
  phys_land_soft: 0.12,
  phys_land_heavy: 0.18,
  phys_ink_crack: 0.18,
  phys_respawn: 0.16,
});

// Pure procedural Web Audio keys (engine/Chapter 3/Chapter 4/physical feedback synths without MP3 files)
const SYNTH_ONLY_KEYS = new Set([
  'fake_win',
  'footstep',
  ...CHAPTER3_SYNTH_KEYS,
  ...CHAPTER4_SYNTH_KEYS,
  ...PHYSICAL_SYNTH_KEYS,
]);

const REGISTERED_KEY_SET = new Set([
  ...SOUND_KEYS,
  ...Object.keys(PACK3_SOUND_PATHS),
  ...MEME_SOUND_KEYS,
  ...SYNTH_ONLY_KEYS,
]);

const SOUND_CHANNEL_MAP = new Map([
  // sfx: overlapping short tactile feedback & impacts
  ['jump', AUDIO_CHANNELS.SFX],
  ['click', AUDIO_CHANNELS.SFX],
  ['bonk', AUDIO_CHANNELS.SFX],
  ['wrong', AUDIO_CHANNELS.SFX],
  ['vine_boom', AUDIO_CHANNELS.SFX],
  ['bone_crack', AUDIO_CHANNELS.SFX],
  ['chappal_slap', AUDIO_CHANNELS.SFX],
  ['whatsapp_ping', AUDIO_CHANNELS.SFX],
  ['record_scratch', AUDIO_CHANNELS.SFX],

  // meme: single-instance voice lines & comic reactions
  ['aayein', AUDIO_CHANNELS.MEME],
  ['faaah', AUDIO_CHANNELS.MEME],
  ['kaun_hai_re', AUDIO_CHANNELS.MEME],
  ['huss_huss', AUDIO_CHANNELS.MEME],
  ['chalo', AUDIO_CHANNELS.MEME],
  ['itna_sannata', AUDIO_CHANNELS.MEME],
  ['saw_gasp', AUDIO_CHANNELS.MEME],
  ['yaad_aya', AUDIO_CHANNELS.MEME],
  ['captcha_fail', AUDIO_CHANNELS.MEME],
  ['takleef', AUDIO_CHANNELS.MEME],
  ['ghop_ghop', AUDIO_CHANNELS.MEME],
  ['emotional_damage', AUDIO_CHANNELS.MEME],
  ['tehelka', AUDIO_CHANNELS.MEME],
  ['kuchh_to_gadbad', AUDIO_CHANNELS.MEME],
  ['mummy_scream', AUDIO_CHANNELS.MEME],
  ['seen_zone', AUDIO_CHANNELS.MEME],
  ['computer_virus', AUDIO_CHANNELS.MEME],
  ['shakal_dekhi', AUDIO_CHANNELS.MEME],
  ['abhi_maza', AUDIO_CHANNELS.MEME],
  ['chicken_scream', AUDIO_CHANNELS.MEME],
  ['evil_laugh', AUDIO_CHANNELS.MEME],
  ['bhag_arjun', AUDIO_CHANNELS.MEME],
  ['eh_frustrated', AUDIO_CHANNELS.MEME],
  ['dukh_khatam', AUDIO_CHANNELS.MEME],
  ['khatam_tata', AUDIO_CHANNELS.MEME],
  ['rajpal_shock', AUDIO_CHANNELS.MEME],
  ['ammi_bacha', AUDIO_CHANNELS.MEME],
  ['mistri_man_jao', AUDIO_CHANNELS.MEME],
  ['gta_wasted', AUDIO_CHANNELS.MEME],
  ['sad_violin', AUDIO_CHANNELS.MEME],

  // theme: loopable/stoppable background & end-of-level clips
  ['sheru_money', AUDIO_CHANNELS.THEME],
  ['wedding_band', AUDIO_CHANNELS.THEME],
  ['curb_credits', AUDIO_CHANNELS.THEME],
  ['win_gta', AUDIO_CHANNELS.THEME],
  ['alag_level', AUDIO_CHANNELS.THEME],

  // Pack 3 real SFX & meme stings
  ['aadhaar_scan_beep', AUDIO_CHANNELS.SFX],
  ['title_slam_hit', AUDIO_CHANNELS.SFX],
  ['glitch_error_pop', AUDIO_CHANNELS.SFX],
  ['vault_unlock_clank', AUDIO_CHANNELS.SFX],
  ['goofy_clown_horn', AUDIO_CHANNELS.SFX],
  ['challan_whistle', AUDIO_CHANNELS.SFX],
  ['kyc_rejected_buzzer', AUDIO_CHANNELS.SFX],
  ['paint_bucket_splash', AUDIO_CHANNELS.SFX],
  ['cartoon_tiptoe', AUDIO_CHANNELS.SFX],
  ['dramatic_serial_sting', AUDIO_CHANNELS.MEME],
  ['kanchana_jumpscare', AUDIO_CHANNELS.MEME],
  ['meri_jung_sad', AUDIO_CHANNELS.MEME],
  ['sarcastic_claps', AUDIO_CHANNELS.MEME],

  // Chapter 3 zero-KB procedural Web Audio synths
  ['stamp_thud', AUDIO_CHANNELS.SFX],
  ['mouse_click', AUDIO_CHANNELS.SFX],
  ['parrot_squawk', AUDIO_CHANNELS.SFX],
  ['card_slap', AUDIO_CHANNELS.SFX],
  ['cooker_whistle', AUDIO_CHANNELS.SFX],
  ['dhol_roll_hit', AUDIO_CHANNELS.SFX],
  ['marks_ding', AUDIO_CHANNELS.SFX],
  ['ai_ping', AUDIO_CHANNELS.SFX],

  // Chapter 4 zero-KB procedural Web Audio synths
  ['breaker_pop', AUDIO_CHANNELS.SFX],
  ['modem_lag', AUDIO_CHANNELS.SFX],
  ['phone_ring', AUDIO_CHANNELS.SFX],
  ['siren_ticker', AUDIO_CHANNELS.SFX],
  ['projector_whir', AUDIO_CHANNELS.SFX],
  ['crt_glitch', AUDIO_CHANNELS.SFX],
  ['bsod_crash', AUDIO_CHANNELS.SFX],

  // Layer 1 procedural physical feedback synths (frame-0 tactile grounding)
  ['phys_jump', AUDIO_CHANNELS.SFX],
  ['phys_land_soft', AUDIO_CHANNELS.SFX],
  ['phys_land_heavy', AUDIO_CHANNELS.SFX],
  ['phys_ink_crack', AUDIO_CHANNELS.SFX],
  ['phys_respawn', AUDIO_CHANNELS.SFX],
]);

const DEFAULT_KEY_OPTIONS = Object.freeze({
  sheru_money: { loop: true, volume: 0.85 },
  wedding_band: { loop: true, volume: 0.85 },
  curb_credits: { loop: false, volume: 0.90 },
  win_gta: { loop: false, volume: 0.95 },
  alag_level: { loop: false, volume: 0.95 },
});

export class AudioManager {
  constructor() {
    defaultAudioManagerInstance = this;
    this.ctx = null;
    this.masterGain = null;
    this.channelGains = {
      [AUDIO_CHANNELS.SFX]: null,
      [AUDIO_CHANNELS.MEME]: null,
      [AUDIO_CHANNELS.THEME]: null,
    };
    this._channelGainValues = {
      [AUDIO_CHANNELS.SFX]: 1,
      [AUDIO_CHANNELS.MEME]: 1,
      [AUDIO_CHANNELS.THEME]: 1,
    };

    this.muted = false;
    this.unlocked = false;

    // Map<soundKey, AudioBuffer | 'probing' | 'missing'>
    this.cache = new Map();
    this._preloaded = false;

    this.activeNodes = {
      [AUDIO_CHANNELS.SFX]: new Set(),
      [AUDIO_CHANNELS.MEME]: new Set(),
      [AUDIO_CHANNELS.THEME]: new Set(),
    };
    this._nodeOutGains = {
      [AUDIO_CHANNELS.SFX]: new Map(),
      [AUDIO_CHANNELS.MEME]: new Map(),
      [AUDIO_CHANNELS.THEME]: new Map(),
    };
    this.activeKeys = {
      [AUDIO_CHANNELS.SFX]: null,
      [AUDIO_CHANNELS.MEME]: null,
      [AUDIO_CHANNELS.THEME]: null,
    };
    this.activeMeta = {
      [AUDIO_CHANNELS.SFX]: null,
      [AUDIO_CHANNELS.MEME]: null,
      [AUDIO_CHANNELS.THEME]: null,
    };
    this._channelTokens = {
      [AUDIO_CHANNELS.SFX]: 0,
      [AUDIO_CHANNELS.MEME]: 0,
      [AUDIO_CHANNELS.THEME]: 0,
    };
    // Map<playbackId, { cancelled: boolean, callbacks: Array<Function>, resolved: boolean }>
    this._playbackRecords = new Map();
    this._nextPlaybackId = 1;
    this._pendingChannelPlay = new Map();
    this._pendingSfxPlays = [];
    this._warnedWishlist = new Set();
    this._silentPrimed = false;
    this._lastMemeAtMs = 0;
    this._scheduledMemeTimer = null;
    this._scheduledMemeToken = 0;
    this._bindGlobalUnlockListeners();
  }

  _bindGlobalUnlockListeners() {
    if (typeof document === 'undefined') return;
    const events = ['pointerdown', 'touchstart', 'touchend', 'keydown', 'click'];
    const onGesture = () => {
      this.unlock();
      if (this.ctx?.state === 'running' && this._silentPrimed) {
        for (const ev of events) {
          document.removeEventListener(ev, onGesture, true);
        }
      }
    };
    for (const ev of events) {
      document.addEventListener(ev, onGesture, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  _primeSilentBuffer() {
    if (!this.ctx || this._silentPrimed || this.ctx.state !== 'running') return;
    try {
      const sampleRate = this.ctx.sampleRate || 22050;
      const silentBuf = this.ctx.createBuffer(1, 1, sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(this.ctx.destination);
      src.start(0);
      this._silentPrimed = true;
    } catch {
      // Ignore WebKit pre-resume restrictions; will retry on running state
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.95;
      this.masterGain.connect(this.ctx.destination);

      for (const ch of Object.values(AUDIO_CHANNELS)) {
        const gainNode = this.ctx.createGain();
        gainNode.gain.value = this._channelGainValues[ch] ?? 1;
        gainNode.connect(this.masterGain);
        this.channelGains[ch] = gainNode;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          this._primeSilentBuffer();
        })
        .catch((err) => {
          console.warn('[AUDIO] AudioContext resume rejected:', err);
        });
    } else {
      this._primeSilentBuffer();
    }
    this.unlocked = true;

    if (!this._preloaded) {
      this._preloaded = true;
      this.preloadAll();
    }
  }

  preloadAll() {
    if (!this.ctx) return;
    const priorityOrder = [
      'chalo',
      'bonk',
      'click',
      'jump',
      'faaah',
      'ghop_ghop',
      'wrong',
      'yaad_aya',
      'cartoon_tiptoe',
      'abhi_maza',
      'chicken_scream',
      'evil_laugh',
      'vine_boom',
      'bone_crack',
      'aayein',
      'emotional_damage',
      'sad_violin',
      'curb_credits',
      'win_gta',
      'alag_level',
    ];
    const allKeys = Object.keys(ACTIVE_SOUND_PATHS).filter(
      (key) => !SYNTH_ONLY_KEYS.has(key) && !this.cache.has(key)
    );
    const prioritySet = new Set(priorityOrder);
    const queue = [
      ...priorityOrder.filter((k) => allKeys.includes(k)),
      ...allKeys.filter((k) => !prioritySet.has(k)),
    ];

    const maxConcurrent = 6;
    let cursor = 0;
    const pump = () => {
      while (cursor < queue.length) {
        const key = queue[cursor++];
        if (this.cache.has(key)) continue;
        return this._probeAndDecode(key).finally(pump);
      }
      return Promise.resolve();
    };
    const workerCount = Math.min(maxConcurrent, queue.length);
    for (let i = 0; i < workerCount; i++) {
      void pump();
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(t);
      if (this.muted) {
        this.masterGain.gain.setValueAtTime(0, t);
      } else {
        this.masterGain.gain.setTargetAtTime(0.95, t, 0.015);
      }
    }
    if (this.muted) {
      this._pendingChannelPlay.clear();
      this._pendingSfxPlays.length = 0;
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  pauseForAd() {
    const prevMuted = this.muted;
    this.setMuted(true);
    try {
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } catch {}
    return prevMuted;
  }

  resumeFromAd(prevMuted = false) {
    try {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {}
    this.setMuted(Boolean(prevMuted));
    return this.muted;
  }

  setChannelGain(channel, gainValue) {
    const clamped = Math.max(0, Math.min(1.5, Number(gainValue) ?? 1));
    if (channel in this._channelGainValues) {
      this._channelGainValues[channel] = clamped;
    }
    const node = this.channelGains[channel];
    if (node && this.ctx) {
      const t = this.ctx.currentTime;
      node.gain.cancelScheduledValues(t);
      node.gain.setValueAtTime(clamped, t);
      node.gain.value = clamped;
    }
  }

  resetChannelGains() {
    this.setChannelGain(AUDIO_CHANNELS.SFX, 1);
    this.setChannelGain(AUDIO_CHANNELS.MEME, 1);
    this.setChannelGain(AUDIO_CHANNELS.THEME, 1);
  }

  resolveSoundKey(key) {
    if (!key) return key;
    if (REGISTERED_KEY_SET.has(key)) return key;
    return CINEMATIC_SOUND_ALIASES[key] || CH2_SOUND_ALIASES[key] || key;
  }

  hasSound(key) {
    if (typeof key === 'string' && key.startsWith('syn:')) {
      const kind = key.split(':')[1];
      return kind === 'sweep' || kind === 'noise' || kind === 'blip' || kind === 'thud';
    }
    const resolved = this.resolveSoundKey(key);
    return (
      (REGISTERED_KEY_SET.has(resolved) || SYNTH_ONLY_KEYS.has(resolved)) &&
      this.cache.get(resolved) !== 'missing'
    );
  }

  warnWishlistOnce(key) {
    if (key && !this._warnedWishlist.has(key)) {
      this._warnedWishlist.add(key);
      console.warn(`[AUDIO WISHLIST] Missing optional MP3: assets/sounds/${key}.mp3`);
    }
  }

  playOptionalOrFallback(optionalKey, fallbackKey, options = {}) {
    if (this.hasSound(optionalKey)) {
      return this.play(optionalKey, options);
    }
    this.warnWishlistOnce(optionalKey);
    return this.play(fallbackKey, options);
  }

  getChannelForKey(key) {
    const resolved = this.resolveSoundKey(key);
    return SOUND_CHANNEL_MAP.get(resolved) || AUDIO_CHANNELS.SFX;
  }

  /**
   * Returns exact decoded AudioBuffer duration in seconds when cached,
   * or accurate ffprobe fallback duration if still decoding or synth fallback.
   */
  getDuration(key) {
    if (!key) return 0;
    const resolved = this.resolveSoundKey(key);
    const cached = this.cache.get(resolved);
    if (cached && typeof cached === 'object' && typeof cached.duration === 'number') {
      return cached.duration;
    }
    return (
      AUDIO_DURATION_ESTIMATES[resolved] ??
      PACK3_DURATION_ESTIMATES[resolved] ??
      CHAPTER3_SYNTH_DURATIONS[resolved] ??
      CHAPTER4_SYNTH_DURATIONS[resolved] ??
      0.6
    );
  }

  isPlaying(channel, key = null) {
    const resolved = this.resolveSoundKey(key);
    const nodes = this.activeNodes[channel];
    if (nodes && nodes.size > 0) {
      return resolved === null ? true : this.activeKeys[channel] === resolved;
    }
    const pending = this._pendingChannelPlay.get(channel);
    if (pending) {
      return resolved === null ? true : pending.key === resolved;
    }
    return false;
  }

  getActiveRemaining(channel, expectedKey = null) {
    const resolved = this.resolveSoundKey(expectedKey);
    const pending = this._pendingChannelPlay.get(channel);
    if (pending && (resolved === null || pending.key === resolved)) {
      return this.getDuration(pending.key);
    }
    const meta = this.activeMeta[channel];
    if (!meta || (resolved !== null && meta.key !== resolved)) return 0;
    if (!this.activeNodes[channel] || this.activeNodes[channel].size === 0) return 0;
    if (meta.loop) return Infinity;
    const elapsed = (performance.now() - meta.startedAtMs) / 1000;
    return Math.max(0, meta.durationS - elapsed);
  }

  /**
   * Attaches a completion listener to an already-playing (or queued) sound
   * on the given channel without restarting or clipping audio.
   */
  attachOnEnded(channel, expectedKey, callback) {
    if (typeof callback !== 'function') return { attached: false, remaining: 0, duration: 0 };
    const resolved = this.resolveSoundKey(expectedKey);

    const pending = this._pendingChannelPlay.get(channel);
    if (pending && (!resolved || pending.key === resolved)) {
      pending.callbacks.push(callback);
      const dur = this.getDuration(pending.key);
      return { attached: true, remaining: dur, duration: dur };
    }

    const meta = this.activeMeta[channel];
    if (
      meta &&
      (!resolved || meta.key === resolved) &&
      this.activeNodes[channel]?.size > 0
    ) {
      const rec = this._playbackRecords.get(meta.playbackId);
      if (rec && !rec.cancelled && !rec.resolved) {
        rec.callbacks.push(callback);
        return {
          attached: true,
          remaining: this.getActiveRemaining(channel, meta.key),
          duration: meta.durationS,
        };
      }
    }

    return { attached: false, remaining: 0, duration: 0 };
  }

  stopChannel(channel, onlyKey = null) {
    const resolvedOnly = this.resolveSoundKey(onlyKey);
    if (resolvedOnly && this.activeKeys[channel] !== resolvedOnly) {
      const pending = this._pendingChannelPlay.get(channel);
      if (pending && pending.key === resolvedOnly) {
        this._pendingChannelPlay.delete(channel);
      }
      if (channel === AUDIO_CHANNELS.SFX && this._pendingSfxPlays.length > 0) {
        this._pendingSfxPlays = this._pendingSfxPlays.filter((p) => p.key !== resolvedOnly);
      }
      return;
    }

    this._channelTokens[channel] = (this._channelTokens[channel] || 0) + 1;
    this._pendingChannelPlay.delete(channel);
    if (channel === AUDIO_CHANNELS.SFX) {
      this._pendingSfxPlays.length = 0;
    }
    if (channel === AUDIO_CHANNELS.MEME && this._scheduledMemeTimer !== null) {
      clearTimeout(this._scheduledMemeTimer);
      this._scheduledMemeTimer = null;
      this._scheduledMemeToken += 1;
    }

    const meta = this.activeMeta[channel];
    if (meta) {
      const rec = this._playbackRecords.get(meta.playbackId);
      if (rec) {
        rec.cancelled = true;
        rec.callbacks.length = 0;
        this._playbackRecords.delete(meta.playbackId);
      }
    }

    this.activeKeys[channel] = null;
    this.activeMeta[channel] = null;

    const nodes = this.activeNodes[channel];
    const gains = this._nodeOutGains[channel];
    if (gains) gains.clear();
    if (!nodes) return;
    for (const node of nodes) {
      try {
        if (typeof node.stop === 'function') {
          node.stop();
        }
        node.disconnect();
      } catch {
        // Node already stopped or disconnected
      }
    }
    nodes.clear();
  }

  /**
   * Smoothly ramps down per-clip gain on `channel` over `durationMs`, stops old nodes,
   * and keeps `channelGains[channel]` intact so immediately starting new audio stays full volume.
   */
  fadeOut(channel, durationMs = 120) {
    const ch = channel || AUDIO_CHANNELS.MEME;
    const durS = Math.max(0.01, (Number(durationMs) || 120) / 1000);

    this._channelTokens[ch] = (this._channelTokens[ch] || 0) + 1;
    this._pendingChannelPlay.delete(ch);

    const meta = this.activeMeta[ch];
    if (meta) {
      const rec = this._playbackRecords.get(meta.playbackId);
      if (rec) {
        rec.cancelled = true;
        rec.callbacks.length = 0;
        this._playbackRecords.delete(meta.playbackId);
      }
    }
    this.activeKeys[ch] = null;
    this.activeMeta[ch] = null;

    const nodes = this.activeNodes[ch];
    const gains = this._nodeOutGains[ch];
    if (!nodes || nodes.size === 0) {
      if (gains) gains.clear();
      return;
    }

    const fadingNodes = [...nodes];
    nodes.clear();
    const gainPairs = [];
    if (gains) {
      for (const node of fadingNodes) {
        const g = gains.get(node);
        if (g) gainPairs.push({ node, gainNode: g });
        gains.delete(node);
      }
    }

    if (!this.ctx || this.muted) {
      for (const node of fadingNodes) {
        try {
          if (typeof node.stop === 'function') node.stop();
          node.disconnect();
        } catch {}
      }
      return;
    }

    const now = this.ctx.currentTime;
    const stopAt = now + durS + 0.01;
    for (const { gainNode } of gainPairs) {
      try {
        gainNode.gain.cancelScheduledValues(now);
        const cur = Math.max(0.0001, gainNode.gain.value);
        gainNode.gain.setValueAtTime(cur, now);
        gainNode.gain.linearRampToValueAtTime(0.0001, now + durS);
      } catch {}
    }

    for (const node of fadingNodes) {
      try {
        node.onended = null;
        if (typeof node.stop === 'function') {
          node.stop(stopAt);
        }
      } catch {}
    }

    setTimeout(() => {
      for (const node of fadingNodes) {
        try {
          node.disconnect();
        } catch {}
      }
      for (const { gainNode } of gainPairs) {
        try {
          gainNode.disconnect();
        } catch {}
      }
    }, Math.ceil(durS * 1000) + 40);
  }

  stopMeme(onlyKey = null) {
    this.stopChannel(AUDIO_CHANNELS.MEME, onlyKey);
  }

  stopLongMemeStings() {
    const activeMeme = this.activeKeys[AUDIO_CHANNELS.MEME];
    const pendingMeme = this._pendingChannelPlay.get(AUDIO_CHANNELS.MEME)?.key;
    if (
      (activeMeme && LONG_MEME_STING_KEYS.has(activeMeme)) ||
      (pendingMeme && LONG_MEME_STING_KEYS.has(pendingMeme))
    ) {
      this.stopMeme();
    }
  }

  stopTheme(onlyKey = null) {
    this.stopChannel(AUDIO_CHANNELS.THEME, onlyKey);
  }

  stopDeathChannel() {
    this.stopMeme();
  }

  stopAll() {
    this.stopChannel(AUDIO_CHANNELS.SFX);
    this.stopChannel(AUDIO_CHANNELS.MEME);
    this.stopChannel(AUDIO_CHANNELS.THEME);
  }

  play(rawKey, optionsOrVolume = {}) {
    if (typeof rawKey === 'string' && rawKey.startsWith('syn:')) {
      const parts = rawKey.split(':');
      const kind = parts[1];
      if (!this.ctx || !this.unlocked || this.muted) {
        return { key: rawKey, channel: AUDIO_CHANNELS.SFX, duration: 0.25, started: false, synth: true };
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (kind === 'sweep') {
        this.playSynthSweep(Number(parts[2]) || 220, Number(parts[3]) || 660, Number(parts[4]) || 180, parts[5] || 'triangle');
      } else if (kind === 'noise') {
        this.playSynthNoise(Number(parts[2]) || 1800, Number(parts[3]) || 140);
      } else if (kind === 'blip') {
        this.playSynthBlip(Number(parts[2]) || 880, Number(parts[3]) || 90);
      } else if (kind === 'thud') {
        this.playSynthThud(Number(parts[2]) || 110, Number(parts[3]) || 160);
      }
      return { key: rawKey, channel: AUDIO_CHANNELS.SFX, duration: 0.25, started: true, synth: true };
    }

    const options =
      typeof optionsOrVolume === 'number'
        ? { volume: optionsOrVolume }
        : optionsOrVolume || {};
    const key = this.resolveSoundKey(rawKey);
    const isRegistered = REGISTERED_KEY_SET.has(key);
    const isSynthOnly = SYNTH_ONLY_KEYS.has(key);
    const isOptionalWishlist = !isRegistered && !isSynthOnly;

    if (isOptionalWishlist) {
      this.warnWishlistOnce(key);
    }

    const defaults = DEFAULT_KEY_OPTIONS[key] || {};
    const channel = options.channel || this.getChannelForKey(key);
    const loop = options.loop ?? defaults.loop ?? false;
    const volume = Math.max(0, Math.min(1.5, options.volume ?? defaults.volume ?? 1));
    const onEnded = typeof options.onEnded === 'function' ? options.onEnded : null;
    const fallbackEst =
      key === 'wedding_band'
        ? 3.2
        : channel === AUDIO_CHANNELS.MEME
          ? 1.15
          : channel === AUDIO_CHANNELS.THEME
            ? 2.0
            : 0.35;
    const estDuration = isOptionalWishlist
      ? options.duration ?? fallbackEst
      : this.getDuration(key);

    if (!this.ctx || !this.unlocked || this.muted) {
      return {
        key,
        channel,
        duration: estDuration,
        started: false,
        wishlist: isOptionalWishlist,
      };
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    // Single-instance channels replace whatever was playing on that channel
    if (channel === AUDIO_CHANNELS.MEME || channel === AUDIO_CHANNELS.THEME) {
      this.stopChannel(channel);
    }
    if (channel === AUDIO_CHANNELS.MEME && typeof performance !== 'undefined') {
      this._lastMemeAtMs = performance.now();
    }

    const playbackId = this._nextPlaybackId++;
    const callbacks = onEnded ? [onEnded] : [];
    const token = (this._channelTokens[channel] = (this._channelTokens[channel] || 0) + 1);

    if (isOptionalWishlist) {
      if (key === 'wedding_band') {
        const bandBuf = this._getOrBuildWeddingBandBuffer();
        this._playBuffer(bandBuf, key, channel, {
          loop: options.loop ?? true,
          volume,
          playbackId,
          callbacks,
        });
        return {
          key,
          channel,
          duration: bandBuf.duration,
          started: true,
          wishlist: true,
        };
      }
      this._playOptionalFallbackSynth(
        key,
        channel,
        volume,
        playbackId,
        callbacks,
        estDuration
      );
      return {
        key,
        channel,
        duration: estDuration,
        started: true,
        wishlist: true,
      };
    }

    if (isSynthOnly) {
      if (key === 'wedding_band') {
        const bandBuf = this._getOrBuildWeddingBandBuffer();
        this._playBuffer(bandBuf, key, channel, {
          loop: options.loop ?? true,
          volume,
          playbackId,
          callbacks,
        });
        return { key, channel, duration: bandBuf.duration, started: true };
      }
      if (key === 'sheru_money') {
        const grooveBuf = this._getOrBuildBassGrooveBuffer();
        this._playBuffer(grooveBuf, key, channel, {
          loop: options.loop ?? true,
          volume,
          playbackId,
          callbacks,
        });
        return { key, channel, duration: grooveBuf.duration, started: true };
      }
      this._playSynth(key, channel, volume, playbackId, callbacks);
      return { key, channel, duration: estDuration, started: true };
    }

    const cached = this.cache.get(key);

    if (cached && cached !== 'probing' && cached !== 'missing') {
      this._playBuffer(cached, key, channel, { loop, volume, playbackId, callbacks });
      return { key, channel, duration: cached.duration, started: true };
    }

    if (cached === 'missing') {
      this._playSynth(key, channel, volume, playbackId, callbacks);
      return { key, channel, duration: estDuration, started: true };
    }

    // Key still downloading/decoding:
    // - Meme SFX queue briefly so real MP3 plays with zero synth override (~10-30ms)
    // - Core SFX play synth immediately for zero-latency press feedback
    // - MEME/THEME queue briefly so real uncut MP3 starts once decoded
    if (channel === AUDIO_CHANNELS.SFX) {
      if (Object.hasOwn(MEME_SOUND_PATHS, key)) {
        this._pendingSfxPlays.push({
          key,
          channel,
          loop,
          volume,
          token,
          playbackId,
          callbacks,
          queuedAt: performance.now(),
        });
      } else {
        this._playSynth(key, channel, volume, playbackId, callbacks);
      }
    } else {
      this._pendingChannelPlay.set(channel, {
        key,
        channel,
        loop,
        volume,
        token,
        playbackId,
        callbacks,
        queuedAt: performance.now(),
      });
    }

    if (cached === undefined) {
      this._probeAndDecode(key);
    }

    return { key, channel, duration: estDuration, started: true };
  }

  scheduleMeme(
    rawKey,
    { delayMs = 120, priority = false, throttleMs = 1600, ...playOpts } = {}
  ) {
    const key = this.resolveSoundKey(rawKey);
    if (!key) return null;

    if (this._scheduledMemeTimer !== null) {
      if (!priority) return null;
      clearTimeout(this._scheduledMemeTimer);
      this._scheduledMemeTimer = null;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const elapsedSinceLast = nowMs - (this._lastMemeAtMs || 0);
    const activeMeme = this.activeKeys[AUDIO_CHANNELS.MEME];
    if (!priority && (activeMeme || elapsedSinceLast < throttleMs)) {
      return null;
    }

    const token = ++this._scheduledMemeToken;
    const waitMs = Math.max(0, Number(delayMs) || 0);
    if (waitMs === 0) {
      return this.play(key, { ...playOpts, channel: AUDIO_CHANNELS.MEME });
    }

    this._scheduledMemeTimer = setTimeout(() => {
      this._scheduledMemeTimer = null;
      if (token !== this._scheduledMemeToken) return;
      if (this.muted || !this.unlocked) return;
      if (!priority && this.activeKeys[AUDIO_CHANNELS.MEME]) return;
      this.play(key, { ...playOpts, channel: AUDIO_CHANNELS.MEME });
    }, waitMs);

    return { scheduled: true, key, delayMs: waitMs };
  }

  sfx(tag, options = {}) {
    return this.play(tag, { ...options, channel: AUDIO_CHANNELS.SFX });
  }

  meme(tag, options = {}) {
    return this.play(tag, { ...options, channel: AUDIO_CHANNELS.MEME });
  }

  theme(tag, options = {}) {
    return this.play(tag, { ...options, channel: AUDIO_CHANNELS.THEME });
  }

  _playOptionalFallbackSynth(key, channel, volume, playbackId, callbacks, estDuration) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const parentBus = this.channelGains[channel] || this.channelGains[AUDIO_CHANNELS.SFX];
    const bus = volume === 1 ? parentBus : ctx.createGain();
    if (bus !== parentBus) {
      bus.gain.value = volume;
      bus.connect(parentBus);
    }

    const rec = { cancelled: false, resolved: false, callbacks: [...callbacks] };
    this._playbackRecords.set(playbackId, rec);

    if (key === 'chappal_slap') {
      // Crisp rubber-leather slipper thwack (filtered impulse + low pitch pop)
      const dur = 0.19;
      const sampleRate = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const u = i / data.length;
        const white = ((i * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff - 1;
        data[i] = white * Math.exp(-u * 14);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, t);
      bp.Q.value = 1.4;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.75, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(bus);
      this._registerSynthNode(noise, key, channel, playbackId, true, dur, rec);
      noise.start(t);

      const thump = ctx.createOscillator();
      const tGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(320, t);
      thump.frequency.exponentialRampToValueAtTime(75, t + 0.11);
      tGain.gain.setValueAtTime(0.42, t);
      tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      thump.connect(tGain);
      tGain.connect(bus);
      this._registerSynthNode(thump, key, channel, playbackId, false, 0.12, rec);
      thump.start(t);
      thump.stop(t + 0.12);
      return;
    }

    // Deterministic pitch signature from tag characters so each missing sound feels distinct
    let hash = 0;
    for (let i = 0; i < String(key).length; i++) {
      hash = (hash * 31 + String(key).charCodeAt(i)) >>> 0;
    }
    const baseFreq = 240 + (hash % 280);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (channel === AUDIO_CHANNELS.MEME) {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.linearRampToValueAtTime(baseFreq * 1.35, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, t + 0.34);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(bus);
      this._registerSynthNode(osc, key, channel, playbackId, true, Math.max(0.36, estDuration), rec);
      osc.start(t);
      osc.stop(t + 0.37);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.6, t + 0.16);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(bus);
      this._registerSynthNode(osc, key, channel, playbackId, true, Math.max(0.18, estDuration), rec);
      osc.start(t);
      osc.stop(t + 0.19);
    }
  }

  _getOrBuildWeddingBandBuffer() {
    const cached = this.cache.get('__synth_wedding_band');
    if (cached) return cached;

    // Synthesize a bouncy 3.2s seamless loop: desi dhol rhythm + cheeky brass horn baraat motif
    const sampleRate = this.ctx.sampleRate;
    const duration = 3.2; // 8 beats at 150 BPM (0.4s/beat)
    const length = Math.floor(sampleRate * duration);
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const out = buf.getChannelData(0);

    // Celebratory Hijaz/Khamaj-style baraat brass melody notes (16 sixteenth/eighth slots per 3.2s)
    const motif = [
      523.25, 659.25, 698.46, 783.99, // C5 E5 F5 G5
      698.46, 659.25, 554.37, 523.25, // F5 E5 C#5 C5
      523.25, 554.37, 659.25, 783.99, // C5 C#5 E5 G5
      880.00, 783.99, 698.46, 659.25, // A5 G5 F5 E5
    ];
    const stepDur = duration / motif.length; // 0.2s per 8th note

    // Dhol kick & slap triggers within each 0.4s beat
    const beatDur = 0.4;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const stepIdx = Math.min(motif.length - 1, Math.floor(t / stepDur));
      const stepT = t - stepIdx * stepDur;
      const freq = motif[stepIdx];

      // Brass lead (rich odd+even harmonic buzz + slight vibrato)
      const vibrato = 1 + Math.sin(t * 28) * 0.007;
      const phase = 2 * Math.PI * freq * vibrato * t;
      const brassRaw =
        0.58 * Math.sin(phase) +
        0.28 * Math.sin(2 * phase) +
        0.14 * Math.sin(3 * phase);
      const brassEnv = Math.min(1, stepT / 0.014) * Math.exp(-stepT * 7.5);
      const brass = brassRaw * brassEnv * 0.22;

      // Bouncy Tuba / Bassline alternating octave every beat
      const beatIdx = Math.floor(t / beatDur);
      const beatT = t - beatIdx * beatDur;
      const bassFreq = beatIdx % 2 === 0 ? 130.81 : 196.0;
      const bassEnv = Math.exp(-beatT * 9.0);
      const bass = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv * 0.26;

      // Dhol low thump ("DHUM") on downbeats + high offbeat snap ("DHAK")
      const dholFreq = 155 * Math.exp(-beatT * 18) + 62;
      const dholKick = Math.sin(2 * Math.PI * dholFreq * beatT) * Math.exp(-beatT * 14) * 0.28;
      const halfT = beatT >= 0.2 ? beatT - 0.2 : -1;
      const dholSlap =
        halfT >= 0
          ? (((i * 2654435761) & 0xff) / 128 - 1) * Math.exp(-halfT * 26) * 0.14
          : 0;

      // Seamless loop micro-fade on edge 8ms to guarantee zero click
      const edgeFade = Math.min(1, i / (sampleRate * 0.008), (length - 1 - i) / (sampleRate * 0.008));
      out[i] = Math.max(-0.9, Math.min(0.9, (brass + bass + dholKick + dholSlap) * edgeFade));
    }

    this.cache.set('__synth_wedding_band', buf);
    return buf;
  }

  _getOrBuildBassGrooveBuffer() {
    const cached = this.cache.get('__synth_bass_groove');
    if (cached) return cached;

    // 1.6s seamless procedural retro tension groove (100% developer-owned Web Audio PCM)
    const sampleRate = this.ctx.sampleRate;
    const duration = 1.6;
    const length = Math.floor(sampleRate * duration);
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const out = buf.getChannelData(0);
    const bassNotes = [110.0, 110.0, 130.81, 146.83, 110.0, 98.0, 130.81, 164.81];
    const stepDur = duration / bassNotes.length;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const stepIdx = Math.min(bassNotes.length - 1, Math.floor(t / stepDur));
      const stepT = t - stepIdx * stepDur;
      const freq = bassNotes[stepIdx];
      const wave = 0.65 * Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(4 * Math.PI * freq * t);
      const env = Math.min(1, stepT / 0.01) * Math.exp(-stepT * 8.0);
      const hat = stepIdx % 2 === 1 ? (((i * 1103515245) & 0x7f) / 64 - 1) * Math.exp(-stepT * 28) * 0.1 : 0;
      const edgeFade = Math.min(1, i / (sampleRate * 0.008), (length - 1 - i) / (sampleRate * 0.008));
      out[i] = Math.max(-0.85, Math.min(0.85, (wave * env * 0.34 + hat) * edgeFade));
    }

    this.cache.set('__synth_bass_groove', buf);
    return buf;
  }

  _probeAndDecode(key) {
    const url = ACTIVE_SOUND_PATHS[key];
    if (!url || !REGISTERED_KEY_SET.has(key) || SYNTH_ONLY_KEYS.has(key) || !this.ctx) {
      if (SYNTH_ONLY_KEYS.has(key)) this._fallbackPendingKey(key);
      return Promise.resolve(null);
    }
    if (this.cache.has(key)) {
      return Promise.resolve(this.cache.get(key));
    }
    this.cache.set(key, 'probing');

    const safeUrl = encodeURI(url);
    return fetch(safeUrl)
      .then((res) => {
        const ct = (res.headers?.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.includes('text/html')) {
          console.warn(
            `[AUDIO] Failed to fetch "${key}" (${safeUrl}): HTTP ${res.status} (${ct || 'unknown content-type'})`
          );
          this.cache.set(key, 'missing');
          return null;
        }
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (!buf || !this.ctx) return null;
        return this.ctx.decodeAudioData(buf);
      })
      .then((decoded) => {
        if (decoded) {
          this.cache.set(key, decoded);
          this._flushPendingKey(key, decoded);
          return decoded;
        }
        if (this.cache.get(key) === 'probing') {
          this.cache.set(key, 'missing');
          console.warn(`[AUDIO] Empty decode result for "${key}" (${safeUrl}); falling back to synth.`);
        }
        this._fallbackPendingKey(key);
        return null;
      })
      .catch((err) => {
        console.warn(`[AUDIO] Failed to fetch/decode "${key}" (${safeUrl}):`, err);
        this.cache.set(key, 'missing');
        this._fallbackPendingKey(key);
        return null;
      });
  }

  _flushPendingKey(key, buffer) {
    for (const [channel, pending] of this._pendingChannelPlay.entries()) {
      if (pending.key !== key) continue;
      this._pendingChannelPlay.delete(channel);
      if (this.muted || this._channelTokens[channel] !== pending.token) continue;
      const maxWaitMs =
        channel === AUDIO_CHANNELS.THEME
          ? 5000
          : channel === AUDIO_CHANNELS.MEME
            ? 4500
            : 2500;
      const waitMs = performance.now() - pending.queuedAt;
      if (waitMs <= maxWaitMs) {
        this._playBuffer(buffer, key, channel, {
          loop: pending.loop,
          volume: pending.volume,
          playbackId: pending.playbackId,
          callbacks: pending.callbacks,
        });
      } else {
        console.warn(
          `[AUDIO] Timed out waiting ${Math.round(waitMs)}ms to decode "${key}" on channel "${channel}".`
        );
        this._playSynth(key, channel, pending.volume, pending.playbackId, pending.callbacks);
      }
    }

    if (this._pendingSfxPlays.length > 0) {
      const remaining = [];
      const now = performance.now();
      for (const pending of this._pendingSfxPlays) {
        if (pending.key !== key) {
          remaining.push(pending);
          continue;
        }
        if (!this.muted && now - pending.queuedAt <= 2500) {
          this._playBuffer(buffer, key, pending.channel, {
            loop: pending.loop,
            volume: pending.volume,
            playbackId: pending.playbackId,
            callbacks: pending.callbacks,
          });
        } else if (!this.muted) {
          this._playSynth(key, pending.channel, pending.volume, pending.playbackId, pending.callbacks);
        }
      }
      this._pendingSfxPlays = remaining;
    }
  }

  _fallbackPendingKey(key) {
    for (const [channel, pending] of this._pendingChannelPlay.entries()) {
      if (pending.key !== key) continue;
      this._pendingChannelPlay.delete(channel);
      if (!this.muted && this._channelTokens[channel] === pending.token) {
        this._playSynth(
          key,
          channel,
          pending.volume,
          pending.playbackId,
          pending.callbacks
        );
      }
    }

    if (this._pendingSfxPlays.length > 0) {
      const remaining = [];
      for (const pending of this._pendingSfxPlays) {
        if (pending.key !== key) {
          remaining.push(pending);
          continue;
        }
        if (!this.muted) {
          this._playSynth(
            key,
            pending.channel,
            pending.volume,
            pending.playbackId,
            pending.callbacks
          );
        }
      }
      this._pendingSfxPlays = remaining;
    }
  }

  _resolvePlayback(playbackId, key, channel) {
    const rec = this._playbackRecords.get(playbackId);
    if (!rec) return;
    this._playbackRecords.delete(playbackId);

    const meta = this.activeMeta[channel];
    if (meta && meta.playbackId === playbackId) {
      this.activeMeta[channel] = null;
      this.activeKeys[channel] = null;
    }

    if (rec.cancelled || rec.resolved) return;
    rec.resolved = true;
    const cbs = [...rec.callbacks];
    rec.callbacks.length = 0;
    for (const fn of cbs) {
      fn(key);
    }
  }

  _playBuffer(buffer, key, channel, { loop = false, volume = 1, playbackId, callbacks = [] } = {}) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const bus = this.channelGains[channel] || this.channelGains[AUDIO_CHANNELS.SFX];
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(loop);

    const outGain = this.ctx.createGain();
    outGain.gain.value = volume;
    source.connect(outGain);
    outGain.connect(bus);

    const rec = { cancelled: false, resolved: false, callbacks: [...callbacks] };
    this._playbackRecords.set(playbackId, rec);

    const nodeSet = this.activeNodes[channel];
    const gainMap = this._nodeOutGains[channel];
    nodeSet.add(source);
    if (gainMap) gainMap.set(source, outGain);
    if (channel === AUDIO_CHANNELS.MEME || channel === AUDIO_CHANNELS.THEME) {
      this.activeKeys[channel] = key;
      this.activeMeta[channel] = {
        key,
        playbackId,
        startedAtMs: performance.now(),
        durationS: buffer.duration,
        loop: Boolean(loop),
      };
    }

    source.onended = () => {
      nodeSet.delete(source);
      if (gainMap) gainMap.delete(source);
      try {
        outGain.disconnect();
      } catch {
        // Already disconnected
      }
      this._resolvePlayback(playbackId, key, channel);
    };

    source.start(0);
  }

  _registerSynthNode(node, key, channel, playbackId = null, isLastPartial = false, durationS = 0.35, rec = null) {
    const nodeSet = this.activeNodes[channel];
    if (!nodeSet) return;
    nodeSet.add(node);
    if (
      (channel === AUDIO_CHANNELS.MEME || channel === AUDIO_CHANNELS.THEME) &&
      playbackId !== null &&
      !this.activeMeta[channel]
    ) {
      this.activeKeys[channel] = key;
      this.activeMeta[channel] = {
        key,
        playbackId,
        startedAtMs: performance.now(),
        durationS,
        loop: false,
      };
    }

    node.onended = () => {
      nodeSet.delete(node);
      if (isLastPartial && playbackId !== null) {
        this._resolvePlayback(playbackId, key, channel);
      } else if (nodeSet.size === 0 && this.activeKeys[channel] === key) {
        this.activeKeys[channel] = null;
      }
      void rec;
    };
  }

  _createDeterministicNoiseBuffer(durationS, decayExp = 10, seed = 12345) {
    const sampleRate = this.ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sampleRate * durationS));
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    let state = (seed >>> 0) || 1;
    for (let i = 0; i < len; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const white = (state / 2147483648) - 1;
      const u = i / len;
      data[i] = decayExp > 0 ? white * Math.exp(-u * decayExp) : white;
    }
    return buf;
  }

  _playSynth(key, channel = AUDIO_CHANNELS.SFX, volume = 1, playbackId = this._nextPlaybackId++, callbacks = []) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const parentBus = this.channelGains[channel] || this.channelGains[AUDIO_CHANNELS.SFX];
    const bus = volume === 1 ? parentBus : ctx.createGain();
    if (bus !== parentBus) {
      bus.gain.value = volume;
      bus.connect(parentBus);
    }

    const estDur = this.getDuration(key);
    const rec = { cancelled: false, resolved: false, callbacks: [...callbacks] };
    this._playbackRecords.set(playbackId, rec);

    switch (key) {
      case 'jump': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, t);
        osc.frequency.exponentialRampToValueAtTime(540, t + 0.11);
        gain.gain.setValueAtTime(0.24, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.13, rec);
        osc.start(t);
        osc.stop(t + 0.13);
        break;
      }

      case 'click': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1150, t);
        osc.frequency.exponentialRampToValueAtTime(450, t + 0.035);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.045, rec);
        osc.start(t);
        osc.stop(t + 0.045);
        break;
      }

      case 'wrong': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, t);
        osc.frequency.setValueAtTime(145, t + 0.08);
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.23, rec);
        osc.start(t);
        osc.stop(t + 0.23);
        break;
      }

      case 'fake_win':
      case 'win_gta':
      case 'alag_level': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const start = t + idx * 0.075;
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.2, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
          osc.connect(gain);
          gain.connect(bus);
          const isLast = idx === notes.length - 1;
          this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.42, rec);
          osc.start(start);
          osc.stop(start + 0.19);
        });
        break;
      }

      case 'vine_boom':
      case 'title_slam_hit':
      case 'rajpal_shock':
      case 'tehelka': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = key === 'title_slam_hit' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(key === 'tehelka' ? 140 : 118, t);
        osc.frequency.exponentialRampToValueAtTime(32, t + 0.42);
        gain.gain.setValueAtTime(0.65, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.5, rec);
        osc.start(t);
        osc.stop(t + 0.5);
        break;
      }

      case 'whatsapp_ping':
      case 'yaad_aya':
      case 'chalo': {
        const freqs = key === 'chalo' ? [523.25, 659.25] : [880, 1318.51];
        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const st = t + idx * 0.055;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, st);
          gain.gain.setValueAtTime(0.24, st);
          gain.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === freqs.length - 1, 0.24, rec);
          osc.start(st);
          osc.stop(st + 0.17);
        });
        break;
      }

      case 'chappal_slap':
      case 'ghop_ghop': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(360, t);
        osc.frequency.exponentialRampToValueAtTime(72, t + 0.13);
        gain.gain.setValueAtTime(0.55, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.18, rec);
        osc.start(t);
        osc.stop(t + 0.18);
        break;
      }

      case 'record_scratch':
      case 'saw_gasp': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(key === 'saw_gasp' ? 280 : 920, t);
        osc.frequency.exponentialRampToValueAtTime(key === 'saw_gasp' ? 760 : 180, t + 0.18);
        gain.gain.setValueAtTime(0.26, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.23, rec);
        osc.start(t);
        osc.stop(t + 0.23);
        break;
      }

      case 'evil_laugh':
      case 'abhi_maza':
      case 'chicken_scream':
      case 'mummy_scream':
      case 'bhag_arjun': {
        const steps = [0, 0.1, 0.2, 0.3];
        steps.forEach((off, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const st = t + off;
          osc.type = key === 'chicken_scream' ? 'sawtooth' : 'square';
          const baseF = key === 'evil_laugh' ? 320 - idx * 32 : 420 + (idx % 2) * 180;
          osc.frequency.setValueAtTime(baseF, st);
          osc.frequency.exponentialRampToValueAtTime(baseF * 0.72, st + 0.08);
          gain.gain.setValueAtTime(0.2, st);
          gain.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === steps.length - 1, 0.42, rec);
          osc.start(st);
          osc.stop(st + 0.095);
        });
        break;
      }

      case 'gta_wasted':
      case 'emotional_damage':
      case 'dukh_khatam':
      case 'khatam_tata':
      case 'ammi_bacha': {
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sawtooth';
        sub.frequency.setValueAtTime(196, t);
        sub.frequency.exponentialRampToValueAtTime(68, t + 0.55);
        subGain.gain.setValueAtTime(0.32, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
        sub.connect(subGain);
        subGain.connect(bus);
        this._registerSynthNode(sub, key, channel, playbackId, true, 0.64, rec);
        sub.start(t);
        sub.stop(t + 0.64);
        break;
      }

      case 'bonk': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.exponentialRampToValueAtTime(145, t + 0.11);
        gain.gain.setValueAtTime(0.42, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.16, rec);
        osc.start(t);
        osc.stop(t + 0.16);
        break;
      }

      case 'footstep': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, t);
        osc.frequency.exponentialRampToValueAtTime(65, t + 0.045);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.055, rec);
        osc.start(t);
        osc.stop(t + 0.055);
        break;
      }

      case 'bone_crack': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(720, t);
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.09);
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.12, rec);
        osc.start(t);
        osc.stop(t + 0.12);
        break;
      }

      case 'phys_jump': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(195, t);
        osc.frequency.exponentialRampToValueAtTime(450, t + 0.09);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.12, rec);
        osc.start(t);
        osc.stop(t + 0.12);

        const snapBuf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.032)), ctx.sampleRate);
        const snapData = snapBuf.getChannelData(0);
        let s = 0x517cc1b7;
        for (let i = 0; i < snapData.length; i++) {
          s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
          snapData[i] = ((s / 4294967296) * 2 - 1) * (1 - i / snapData.length);
        }
        const snapSrc = ctx.createBufferSource();
        snapSrc.buffer = snapBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2200, t);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.11, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
        snapSrc.connect(bp);
        bp.connect(sg);
        sg.connect(bus);
        this._registerSynthNode(snapSrc, key, channel, playbackId, false, 0.04, rec);
        snapSrc.start(t);
        break;
      }

      case 'phys_land_soft': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(155, t);
        osc.frequency.exponentialRampToValueAtTime(64, t + 0.075);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.09, rec);
        osc.start(t);
        osc.stop(t + 0.09);
        break;
      }

      case 'phys_land_heavy': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(140, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.16, rec);
        osc.start(t);
        osc.stop(t + 0.16);
        break;
      }

      case 'phys_ink_crack': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(860, t);
        osc.frequency.exponentialRampToValueAtTime(115, t + 0.11);
        gain.gain.setValueAtTime(0.28, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.14, rec);
        osc.start(t);
        osc.stop(t + 0.14);

        const tearBuf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.075)), ctx.sampleRate);
        const tearData = tearBuf.getChannelData(0);
        let ts = 0x2f6e2b1;
        for (let i = 0; i < tearData.length; i++) {
          ts = (Math.imul(ts, 1664525) + 1013904223) >>> 0;
          tearData[i] = ((ts / 4294967296) * 2 - 1) * Math.pow(1 - i / tearData.length, 1.4);
        }
        const tearSrc = ctx.createBufferSource();
        tearSrc.buffer = tearBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2800, t);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.18, t);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        tearSrc.connect(hp);
        hp.connect(tg);
        tg.connect(bus);
        this._registerSynthNode(tearSrc, key, channel, playbackId, false, 0.085, rec);
        tearSrc.start(t);
        break;
      }

      case 'phys_respawn': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.09);
        gain.gain.setValueAtTime(0.17, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, 0.12, rec);
        osc.start(t);
        osc.stop(t + 0.12);
        break;
      }

      case 'dramatic_serial_sting': {
        // Classic 3-hit dramatic minor orchestral synth stab (dhoom-tana comedic cadence)
        const hits = [
          { start: 0.0, freqs: [293.66, 587.33], dur: 0.14 },
          { start: 0.16, freqs: [349.23, 698.46], dur: 0.14 },
          { start: 0.32, freqs: [233.08, 466.16], dur: 0.4 },
        ];
        hits.forEach((h, hIdx) => {
          const hitT = t + h.start;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2400, hitT);
          filter.frequency.exponentialRampToValueAtTime(620, hitT + h.dur);
          const hGain = ctx.createGain();
          hGain.gain.setValueAtTime(0.001, hitT);
          hGain.gain.linearRampToValueAtTime(0.28, hitT + 0.014);
          hGain.gain.exponentialRampToValueAtTime(0.001, hitT + h.dur);
          filter.connect(hGain);
          hGain.connect(bus);

          h.freqs.forEach((f, fIdx) => {
            const osc = ctx.createOscillator();
            osc.type = fIdx === 0 ? 'sawtooth' : 'square';
            osc.frequency.setValueAtTime(f, hitT);
            osc.connect(filter);
            const isLast = hIdx === hits.length - 1 && fIdx === h.freqs.length - 1;
            this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.72, rec);
            osc.start(hitT);
            osc.stop(hitT + h.dur + 0.01);
          });
        });
        break;
      }

      case 'kanchana_jumpscare': {
        // Punchy low-bass horror drop + dissonant metallic screech burst (0.65s)
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(145, t);
        sub.frequency.exponentialRampToValueAtTime(34, t + 0.55);
        subGain.gain.setValueAtTime(0.62, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
        sub.connect(subGain);
        subGain.connect(bus);
        this._registerSynthNode(sub, key, channel, playbackId, false, 0.65, rec);
        sub.start(t);
        sub.stop(t + 0.59);

        [587.33, 830.61].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === 0 ? 'sawtooth' : 'square';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.linearRampToValueAtTime(freq * 0.92, t + 0.62);
          gain.gain.setValueAtTime(0.18, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.63);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, false, 0.65, rec);
          osc.start(t);
          osc.stop(t + 0.64);
        });

        // Deterministic metallic screech noise burst
        const nDur = 0.64;
        const nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * nDur), ctx.sampleRate);
        const nData = nBuf.getChannelData(0);
        for (let i = 0; i < nData.length; i++) {
          const u = i / nData.length;
          const white = ((i * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff - 1;
          nData[i] = white * Math.exp(-u * 4.5);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = nBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1950, t);
        bp.Q.value = 2.4;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.32, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(bus);
        this._registerSynthNode(noise, key, channel, playbackId, true, 0.65, rec);
        noise.start(t);
        break;
      }

      case 'meri_jung_sad': {
        // Comedic descending "sad trombone / violin sigh" pitch-bend (0.90s)
        const steps = [
          { start: 0.0, freq: 246.94, endFreq: 242.0, dur: 0.17 },
          { start: 0.19, freq: 233.08, endFreq: 228.0, dur: 0.17 },
          { start: 0.38, freq: 220.0, endFreq: 214.0, dur: 0.16 },
          { start: 0.56, freq: 207.65, endFreq: 142.0, dur: 0.34 },
        ];
        steps.forEach((st, idx) => {
          const start = t + st.start;
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(st.freq, start);
          osc.frequency.exponentialRampToValueAtTime(st.endFreq, start + st.dur);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1080, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.24, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, start + st.dur);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(bus);
          const isLast = idx === steps.length - 1;
          this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.9, rec);
          osc.start(start);
          osc.stop(start + st.dur + 0.01);
        });
        break;
      }

      case 'sad_violin':
      case 'curb_credits': {
        const notes = [329.63, 311.13, 293.66];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          const start = t + idx * 0.16;
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, start);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(950, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.18, start + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(bus);
          const isLast = idx === notes.length - 1;
          this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.49, rec);
          osc.start(start);
          osc.stop(start + 0.17);
        });
        break;
      }

      case 'stamp_thud': {
        // Heavy rubber-stamp thump + crisp paper slap
        const noise = ctx.createBufferSource();
        noise.buffer = this._createDeterministicNoiseBuffer(0.085, 18, 9101);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1900, t);
        bp.Q.value = 1.6;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.55, t);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(bus);
        this._registerSynthNode(noise, key, channel, playbackId, false, 0.24, rec);
        noise.start(t);

        const thump = ctx.createOscillator();
        const tGain = ctx.createGain();
        thump.type = 'triangle';
        thump.frequency.setValueAtTime(165, t);
        thump.frequency.exponentialRampToValueAtTime(42, t + 0.19);
        tGain.gain.setValueAtTime(0.001, t);
        tGain.gain.linearRampToValueAtTime(0.62, t + 0.004);
        tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        thump.connect(tGain);
        tGain.connect(bus);
        this._registerSynthNode(thump, key, channel, playbackId, true, 0.24, rec);
        thump.start(t);
        thump.stop(t + 0.23);
        break;
      }

      case 'mouse_click': {
        // Sharp dual-transient mechanical click
        const transients = [
          { offset: 0, bpFreq: 3200, oscStart: 1850, oscEnd: 680, nAmp: 0.42, oAmp: 0.14 },
          { offset: 0.022, bpFreq: 2400, oscStart: 1420, oscEnd: 510, nAmp: 0.36, oAmp: 0.12 },
        ];
        transients.forEach((tr, idx) => {
          const st = t + tr.offset;
          const noise = ctx.createBufferSource();
          noise.buffer = this._createDeterministicNoiseBuffer(0.016, 22, 3001 + idx * 97);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(tr.bpFreq, st);
          bp.Q.value = 2.0;
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(tr.nAmp, st);
          nGain.gain.exponentialRampToValueAtTime(0.001, st + 0.015);
          noise.connect(bp);
          bp.connect(nGain);
          nGain.connect(bus);
          this._registerSynthNode(noise, key, channel, playbackId, idx === transients.length - 1, 0.06, rec);
          noise.start(st);

          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(tr.oscStart, st);
          osc.frequency.exponentialRampToValueAtTime(tr.oscEnd, st + 0.014);
          gain.gain.setValueAtTime(tr.oAmp, st);
          gain.gain.exponentialRampToValueAtTime(0.001, st + 0.015);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, false, 0.06, rec);
          osc.start(st);
          osc.stop(st + 0.017);
        });
        break;
      }

      case 'parrot_squawk': {
        // Comedic pitch-swept nasal FM squawk
        const carrier = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const formant = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        carrier.type = 'sawtooth';
        carrier.frequency.setValueAtTime(760, t);
        carrier.frequency.exponentialRampToValueAtTime(1420, t + 0.07);
        carrier.frequency.exponentialRampToValueAtTime(1240, t + 0.16);
        carrier.frequency.exponentialRampToValueAtTime(620, t + 0.32);

        mod.type = 'sine';
        mod.frequency.setValueAtTime(190, t);
        mod.frequency.linearRampToValueAtTime(290, t + 0.16);
        modGain.gain.setValueAtTime(340, t);
        modGain.gain.exponentialRampToValueAtTime(110, t + 0.32);

        formant.type = 'bandpass';
        formant.frequency.setValueAtTime(1550, t);
        formant.Q.value = 3.2;

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.28, t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(formant);
        formant.connect(gain);
        gain.connect(bus);

        this._registerSynthNode(mod, key, channel, playbackId, false, 0.34, rec);
        this._registerSynthNode(carrier, key, channel, playbackId, true, 0.34, rec);
        mod.start(t);
        carrier.start(t);
        mod.stop(t + 0.34);
        carrier.stop(t + 0.34);
        break;
      }

      case 'card_slap': {
        // Snappy filtered-noise card snap
        const body = ctx.createOscillator();
        const bGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(290, t);
        body.frequency.exponentialRampToValueAtTime(105, t + 0.055);
        bGain.gain.setValueAtTime(0.22, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        body.connect(bGain);
        bGain.connect(bus);
        this._registerSynthNode(body, key, channel, playbackId, false, 0.14, rec);
        body.start(t);
        body.stop(t + 0.065);

        const noise = ctx.createBufferSource();
        noise.buffer = this._createDeterministicNoiseBuffer(0.125, 16, 4421);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2600, t);
        bp.frequency.exponentialRampToValueAtTime(950, t + 0.11);
        bp.Q.value = 1.8;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, t);
        nGain.gain.linearRampToValueAtTime(0.6, t + 0.003);
        nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(bus);
        this._registerSynthNode(noise, key, channel, playbackId, true, 0.14, rec);
        noise.start(t);
        break;
      }

      case 'cooker_whistle': {
        // High-pitched pressurized steam whistle
        const steam = ctx.createBufferSource();
        steam.buffer = this._createDeterministicNoiseBuffer(0.60, 2.2, 7717);
        const sBp = ctx.createBiquadFilter();
        sBp.type = 'bandpass';
        sBp.frequency.setValueAtTime(3100, t);
        sBp.Q.value = 4.2;
        const sGain = ctx.createGain();
        sGain.gain.setValueAtTime(0.001, t);
        sGain.gain.linearRampToValueAtTime(0.24, t + 0.04);
        sGain.gain.setValueAtTime(0.19, t + 0.40);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.60);
        steam.connect(sBp);
        sBp.connect(sGain);
        sGain.connect(bus);
        this._registerSynthNode(steam, key, channel, playbackId, false, 0.62, rec);
        steam.start(t);

        const whistle = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const wGain = ctx.createGain();
        const oGain = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();

        whistle.type = 'sine';
        whistle.frequency.setValueAtTime(2380, t);
        whistle.frequency.exponentialRampToValueAtTime(2520, t + 0.12);
        whistle.frequency.exponentialRampToValueAtTime(2260, t + 0.58);

        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(4760, t);
        overtone.frequency.exponentialRampToValueAtTime(5040, t + 0.12);
        overtone.frequency.exponentialRampToValueAtTime(4520, t + 0.58);

        wGain.gain.setValueAtTime(0.001, t);
        wGain.gain.linearRampToValueAtTime(0.22, t + 0.035);
        wGain.gain.setValueAtTime(0.20, t + 0.38);
        wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.60);

        oGain.gain.setValueAtTime(0.001, t);
        oGain.gain.linearRampToValueAtTime(0.06, t + 0.04);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.58);

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(24, t);
        lfoGain.gain.setValueAtTime(0.04, t);
        lfo.connect(lfoGain);
        lfoGain.connect(wGain.gain);

        whistle.connect(wGain);
        overtone.connect(oGain);
        wGain.connect(bus);
        oGain.connect(bus);

        this._registerSynthNode(lfo, key, channel, playbackId, false, 0.62, rec);
        this._registerSynthNode(overtone, key, channel, playbackId, false, 0.62, rec);
        this._registerSynthNode(whistle, key, channel, playbackId, true, 0.62, rec);
        lfo.start(t);
        overtone.start(t);
        whistle.start(t);
        lfo.stop(t + 0.61);
        overtone.stop(t + 0.61);
        whistle.stop(t + 0.61);
        break;
      }

      case 'dhol_roll_hit': {
        // Fast low-tom roll into deep punch impact
        const rollOffsets = [0, 0.075, 0.145];
        rollOffsets.forEach((off, idx) => {
          const st = t + off;
          const tom = ctx.createOscillator();
          const tGain = ctx.createGain();
          tom.type = 'triangle';
          tom.frequency.setValueAtTime(165 + idx * 14, st);
          tom.frequency.exponentialRampToValueAtTime(78, st + 0.065);
          tGain.gain.setValueAtTime(0.28 + idx * 0.06, st);
          tGain.gain.exponentialRampToValueAtTime(0.001, st + 0.07);
          tom.connect(tGain);
          tGain.connect(bus);
          this._registerSynthNode(tom, key, channel, playbackId, false, 0.56, rec);
          tom.start(st);
          tom.stop(st + 0.072);
        });

        const hitT = t + 0.22;
        const skin = ctx.createBufferSource();
        skin.buffer = this._createDeterministicNoiseBuffer(0.09, 14, 5509);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1200, hitT);
        bp.Q.value = 1.4;
        const sGain = ctx.createGain();
        sGain.gain.setValueAtTime(0.35, hitT);
        sGain.gain.exponentialRampToValueAtTime(0.001, hitT + 0.085);
        skin.connect(bp);
        bp.connect(sGain);
        sGain.connect(bus);
        this._registerSynthNode(skin, key, channel, playbackId, false, 0.56, rec);
        skin.start(hitT);

        const punch = ctx.createOscillator();
        const pGain = ctx.createGain();
        punch.type = 'sine';
        punch.frequency.setValueAtTime(190, hitT);
        punch.frequency.exponentialRampToValueAtTime(44, hitT + 0.26);
        pGain.gain.setValueAtTime(0.001, hitT);
        pGain.gain.linearRampToValueAtTime(0.62, hitT + 0.006);
        pGain.gain.exponentialRampToValueAtTime(0.001, hitT + 0.32);
        punch.connect(pGain);
        pGain.connect(bus);
        this._registerSynthNode(punch, key, channel, playbackId, true, 0.56, rec);
        punch.start(hitT);
        punch.stop(hitT + 0.33);
        break;
      }

      case 'marks_ding': {
        // Bright school-bell / grade-update chime
        const steps = [
          { offset: 0, dur: 0.28, partials: [[1046.5, 0.22], [2093.0, 0.1], [3136.0, 0.04]] },
          { offset: 0.09, dur: 0.38, partials: [[1318.51, 0.24], [2637.02, 0.11]] },
        ];
        steps.forEach((step, sIdx) => {
          const st = t + step.offset;
          step.partials.forEach(([freq, amp], pIdx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, st);
            gain.gain.setValueAtTime(0.001, st);
            gain.gain.linearRampToValueAtTime(amp, st + 0.005);
            gain.gain.exponentialRampToValueAtTime(0.001, st + step.dur);
            osc.connect(gain);
            gain.connect(bus);
            const isLast = sIdx === steps.length - 1 && pIdx === 0;
            this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.48, rec);
            osc.start(st);
            osc.stop(st + step.dur + 0.01);
          });
        });
        break;
      }

      case 'ai_ping': {
        // Pompous 2-note sci-fi chime for OVERMIND.AI / BAAP.AI narrator banners
        const notes = [
          { offset: 0, freq: 783.99, dur: 0.22 },
          { offset: 0.11, freq: 1174.66, dur: 0.26 },
        ];
        notes.forEach((note, nIdx) => {
          const st = t + note.offset;
          [0, 4].forEach((detuneHz, lIdx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = lIdx === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(note.freq + detuneHz, st);
            gain.gain.setValueAtTime(0.001, st);
            gain.gain.linearRampToValueAtTime(lIdx === 0 ? 0.22 : 0.09, st + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.001, st + note.dur);
            osc.connect(gain);
            gain.connect(bus);
            const isLast = nIdx === notes.length - 1 && lIdx === 0;
            this._registerSynthNode(osc, key, channel, playbackId, isLast, 0.38, rec);
            osc.start(st);
            osc.stop(st + note.dur + 0.01);
          });
        });
        break;
      }

      case 'breaker_pop': {
        // Power-cut electrical snap + mains hum brownout drop
        const spark = ctx.createBufferSource();
        spark.buffer = this._createDeterministicNoiseBuffer(0.09, 20, 4101);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2400, t);
        bp.Q.value = 1.9;
        const sGain = ctx.createGain();
        sGain.gain.setValueAtTime(0.6, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        spark.connect(bp);
        bp.connect(sGain);
        sGain.connect(bus);
        this._registerSynthNode(spark, key, channel, playbackId, false, 0.44, rec);
        spark.start(t);

        const hum = ctx.createOscillator();
        const hGain = ctx.createGain();
        hum.type = 'sawtooth';
        hum.frequency.setValueAtTime(120, t + 0.02);
        hum.frequency.exponentialRampToValueAtTime(26, t + 0.41);
        hGain.gain.setValueAtTime(0.001, t);
        hGain.gain.linearRampToValueAtTime(0.28, t + 0.03);
        hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        hum.connect(hGain);
        hGain.connect(bus);
        this._registerSynthNode(hum, key, channel, playbackId, true, 0.44, rec);
        hum.start(t + 0.02);
        hum.stop(t + 0.43);
        break;
      }

      case 'modem_lag': {
        // 1-bar stutter lag triple beep
        const blips = [
          { off: 0, freq: 1480, dur: 0.065 },
          { off: 0.09, freq: 1120, dur: 0.065 },
          { off: 0.19, freq: 640, dur: 0.12 },
        ];
        blips.forEach((b, idx) => {
          const st = t + b.off;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(b.freq, st);
          gain.gain.setValueAtTime(0.18, st);
          gain.gain.exponentialRampToValueAtTime(0.001, st + b.dur);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === blips.length - 1, 0.34, rec);
          osc.start(st);
          osc.stop(st + b.dur + 0.01);
        });
        break;
      }

      case 'phone_ring': {
        // Comedic 2-tone mobile ringtone trill
        const notes = [1318.5, 1661.2, 1318.5, 1661.2];
        notes.forEach((freq, idx) => {
          const st = t + idx * 0.11;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, st);
          gain.gain.setValueAtTime(0.001, st);
          gain.gain.linearRampToValueAtTime(0.26, st + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, st + 0.10);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === notes.length - 1, 0.56, rec);
          osc.start(st);
          osc.stop(st + 0.105);
        });
        break;
      }

      case 'siren_ticker': {
        // News BREAKING alert chime
        const steps = [
          { off: 0, freq: 880, dur: 0.14 },
          { off: 0.12, freq: 1174.66, dur: 0.26 },
        ];
        steps.forEach((s, idx) => {
          const st = t + s.off;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(s.freq, st);
          gain.gain.setValueAtTime(0.001, st);
          gain.gain.linearRampToValueAtTime(0.24, st + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.001, st + s.dur);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === steps.length - 1, 0.42, rec);
          osc.start(st);
          osc.stop(st + s.dur + 0.01);
        });
        break;
      }

      case 'projector_whir': {
        // Cinema reel sprocket clicks + motor whir
        for (let i = 0; i < 6; i++) {
          const st = t + i * 0.072;
          const tick = ctx.createBufferSource();
          tick.buffer = this._createDeterministicNoiseBuffer(0.018, 18, 6100 + i * 31);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2200, st);
          bp.Q.value = 2.4;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.32, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.016);
          tick.connect(bp);
          bp.connect(g);
          g.connect(bus);
          this._registerSynthNode(tick, key, channel, playbackId, i === 5, 0.52, rec);
          tick.start(st);
        }
        const motor = ctx.createOscillator();
        const mGain = ctx.createGain();
        motor.type = 'triangle';
        motor.frequency.setValueAtTime(140, t);
        motor.frequency.linearRampToValueAtTime(195, t + 0.45);
        mGain.gain.setValueAtTime(0.09, t);
        mGain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        motor.connect(mGain);
        mGain.connect(bus);
        this._registerSynthNode(motor, key, channel, playbackId, false, 0.52, rec);
        motor.start(t);
        motor.stop(t + 0.49);
        break;
      }

      case 'crt_glitch': {
        // Boss static burst + sawtooth glitch sweep
        const burst = ctx.createBufferSource();
        burst.buffer = this._createDeterministicNoiseBuffer(0.32, 8, 8821);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3400, t);
        bp.frequency.exponentialRampToValueAtTime(750, t + 0.30);
        bp.Q.value = 1.5;
        const bGain = ctx.createGain();
        bGain.gain.setValueAtTime(0.45, t);
        bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.33);
        burst.connect(bp);
        bp.connect(bGain);
        bGain.connect(bus);
        this._registerSynthNode(burst, key, channel, playbackId, true, 0.36, rec);
        burst.start(t);
        break;
      }

      case 'bsod_crash': {
        // Dramatic low dissonant error chord + power-down drop
        const chord = [110.0, 116.54, 155.56, 207.65];
        chord.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.58, t + 0.68);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.69);
          osc.connect(gain);
          gain.connect(bus);
          this._registerSynthNode(osc, key, channel, playbackId, idx === 0, 0.72, rec);
          osc.start(t);
          osc.stop(t + 0.7);
        });
        break;
      }

      default: {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.exponentialRampToValueAtTime(160, t + 0.24);
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(gain);
        gain.connect(bus);
        this._registerSynthNode(osc, key, channel, playbackId, true, Math.min(0.45, estDur), rec);
        osc.start(t);
        osc.stop(t + 0.27);
        break;
      }
    }
  }

  _prepDirectSynth(channel = AUDIO_CHANNELS.SFX) {
    if (!this.ctx || !this.unlocked || this.muted) return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const bus = this.channelGains[channel] || this.masterGain;
    return bus ? { ctx: this.ctx, t: this.ctx.currentTime, bus } : null;
  }

  playSynthSweep(f0 = 220, f1 = 660, ms = 180, wave = 'triangle', channel = AUDIO_CHANNELS.SFX) {
    const prep = this._prepDirectSynth(channel);
    if (!prep) return false;
    const { ctx, t, bus } = prep;
    const dur = Math.max(0.02, Math.min(2.0, (Number(ms) || 180) / 1000));
    const startHz = Math.max(25, Number(f0) || 220);
    const endHz = Math.max(25, Number(f1) || 660);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ['sine', 'triangle', 'square', 'sawtooth'].includes(wave) ? wave : 'triangle';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + dur);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + Math.min(0.015, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.01);
    return true;
  }

  playSynthNoise(bandpassHz = 1800, ms = 140, channel = AUDIO_CHANNELS.SFX) {
    const prep = this._prepDirectSynth(channel);
    if (!prep) return false;
    const { ctx, t, bus } = prep;
    const dur = Math.max(0.02, Math.min(1.5, (Number(ms) || 140) / 1000));
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = (0x9e3779b9 ^ Math.round(bandpassHz * 31) ^ sampleCount) >>> 0;
    for (let i = 0; i < sampleCount; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = ((seed / 4294967296) * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(80, Number(bandpassHz) || 1800), t);
    filter.Q.setValueAtTime(1.4, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(t);
    return true;
  }

  playSynthBlip(hz = 880, ms = 90, channel = AUDIO_CHANNELS.SFX) {
    const prep = this._prepDirectSynth(channel);
    if (!prep) return false;
    const { ctx, t, bus } = prep;
    const dur = Math.max(0.02, Math.min(1.0, (Number(ms) || 90) / 1000));
    const freq = Math.max(40, Number(hz) || 880);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18, t + Math.min(0.008, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.01);
    return true;
  }

  playSynthThud(hz = 110, ms = 160, channel = AUDIO_CHANNELS.SFX) {
    const prep = this._prepDirectSynth(channel);
    if (!prep) return false;
    const { ctx, t, bus } = prep;
    const dur = Math.max(0.03, Math.min(1.2, (Number(ms) || 160) / 1000));
    const freq = Math.max(35, Number(hz) || 110);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, freq * 0.42), t + dur);
    gain.gain.setValueAtTime(0.36, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.01);
    return true;
  }
}

let defaultAudioManagerInstance = null;

export function playSynthSweep(f0 = 220, f1 = 660, ms = 180, wave = 'triangle', audio = defaultAudioManagerInstance) {
  return audio?.playSynthSweep?.(f0, f1, ms, wave) ?? false;
}

export function playSynthNoise(bandpassHz = 1800, ms = 140, audio = defaultAudioManagerInstance) {
  return audio?.playSynthNoise?.(bandpassHz, ms) ?? false;
}

export function playSynthBlip(hz = 880, ms = 90, audio = defaultAudioManagerInstance) {
  return audio?.playSynthBlip?.(hz, ms) ?? false;
}

export function playSynthThud(hz = 110, ms = 160, audio = defaultAudioManagerInstance) {
  return audio?.playSynthThud?.(hz, ms) ?? false;
}
