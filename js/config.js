export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 540;

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05; // Clamp 50ms max to prevent tab-switch tunneling

export const PHYSICS = Object.freeze({
  GRAVITY: 1950,
  MAX_FALL_SPEED: 980,
  MOVE_ACCEL_GROUND: 3400,
  MOVE_DECEL_GROUND: 3800,
  MOVE_ACCEL_AIR: 2200,
  MOVE_DECEL_AIR: 1100,
  MAX_RUN_SPEED: 315,
  JUMP_VELOCITY: -675,
  JUMP_CUT_MULTIPLIER: 0.46,
  COYOTE_FRAMES: 6,
  JUMP_BUFFER_FRAMES: 7,
  COYOTE_TIME_S: 6 / 60,   // 6 frames coyote time
  JUMP_BUFFER_S: 7 / 60,   // 7 frames jump buffer
  APEX_VY_THRESHOLD: 135,  // Near-apex air control band
  APEX_AIR_ACCEL_BOOST: 1.12, // +12% air steering near apex
  CORNER_CORRECTION_PX: 5, // 4-6px safe ceiling corner nudge
  HAZARD_SHRINK_RATIO: 0.20, // 20% forgiving hitbox reduction
  PLAYER_WIDTH: 28,
  PLAYER_HEIGHT: 34,
});

export const TIMING = Object.freeze({
  HIT_STOP_S: 2 / 60,        // 2-frame presentation hitstop on death
  DEATH_HITSTOP_FRAMES: 2,   // Frames 1-2 freeze live hazards
  DEATH_TOTAL_FRAMES: 14,    // 14 frames (~233ms) total instant-revenge death recovery
  DEATH_RETRY_MIN_FRAME: 3,  // Intentional retry enabled from Frame 3 onward
  PAPER_WIPE_MS: 210,        // Crisp < 250ms diagonal paper wipe transition
  RESPAWN_DELAY_S: 0.25,     // Legacy fallback floor
  DEATH_MIN_HOLD_S: 0.233,   // 14 frames @ 60Hz
  DEATH_MUTED_HOLD_S: 0.233,
  DEATH_SAFETY_PAD_S: 0.15,  // Hard fallback pad if audio ended event fails
  DEATH_SKIP_THRESHOLD_S: 1.8, // Memes > 1.8s expose tactile SKIP ⏭ button
  DEATH_SKIP_DELAY_S: 0.65,  // Delay before SKIP ⏭ appears
  SHAME_SKIP_DELAY_S: 0.65,  // Delay before SKIP ⏭ appears on Shame Replay
  CLEAR_SKIP_DELAY_S: 0.65,  // Delay before SKIP ⏭ appears on Clear theme
  SHAME_REPLAY_SPEED: 2,     // 2x fallback ghost speed when muted
  SHAME_REPLAY_MIN_S: 2.0,   // Minimum Shame Replay showcase
  SHAME_REPLAY_SAFETY_PAD_S: 0.15,
  SHAME_NO_GHOST_PAUSE_S: 1.4,
});

export const REPLAY_LIMITS = Object.freeze({
  MAX_ATTEMPTS: 35,
  MAX_FRAMES_PER_ATTEMPT: 3600, // 60s @ 60fps
});

export const COLORS = Object.freeze({
  BG_PAPER: '#F7F5EE',
  GRID_LINE: '#E5E0D5',
  INK: '#141414',
  CARD_WHITE: '#FFFFFF',
  PLATFORM_FILL: '#EFECE4',
  MOVING_FILL: '#FFD60A',
  HAZARD_VERMILION: '#FF3B30',
  EXIT_EMERALD: '#10B981',
  PLAYER_CALM: '#38BDF8',
  PLAYER_MID: '#FB923C',
  PLAYER_RAGE: '#FF3B30',
  SHADOW_ALPHA: 1,
});

export const GAME_STATE = Object.freeze({
  PLAYING: 'PLAYING',
  HIT_STOP: 'HIT_STOP',
  RESPAWNING: 'RESPAWNING',
  SHAME_REPLAY: 'SHAME_REPLAY',
  LEVEL_CLEAR: 'LEVEL_CLEAR',
  PAUSED: 'PAUSED',
});

export const SOUND_KEYS = Object.freeze([
  // Group 1 — Ultra-Crisp SFX
  'jump',
  'click',
  'bonk',
  'wrong',
  'vine_boom',
  'bone_crack',
  'chappal_slap',
  'whatsapp_ping',
  'record_scratch',

  // Group 2 — Snappy & Full Uncut Memes
  'aayein',
  'faaah',
  'kaun_hai_re',
  'huss_huss',
  'chalo',
  'itna_sannata',
  'saw_gasp',
  'yaad_aya',
  'captcha_fail',
  'takleef',
  'ghop_ghop',
  'emotional_damage',
  'tehelka',
  'kuchh_to_gadbad',
  'mummy_scream',
  'seen_zone',
  'computer_virus',
  'shakal_dekhi',
  'abhi_maza',
  'chicken_scream',
  'evil_laugh',
  'bhag_arjun',
  'eh_frustrated',
  'dukh_khatam',
  'khatam_tata',
  'rajpal_shock',
  'ammi_bacha',
  'mistri_man_jao',
  'gta_wasted',
  'sad_violin',

  // Group 3 — Themes & Loops
  'sheru_money',
  'wedding_band',
  'curb_credits',
  'win_gta',
  'alag_level',
]);

// Exact ffprobe durations (seconds) across all 44 zero-cut MP3s in assets/sounds/
export const AUDIO_DURATION_ESTIMATES = Object.freeze({
  jump: 0.335,
  click: 0.141,
  bonk: 0.377,
  wrong: 1.051,
  vine_boom: 1.155,
  bone_crack: 0.791,
  chappal_slap: 1.856,
  whatsapp_ping: 0.051,
  record_scratch: 0.570,
  aayein: 0.607,
  faaah: 1.828,
  kaun_hai_re: 1.460,
  huss_huss: 2.283,
  chalo: 1.236,
  itna_sannata: 1.800,
  saw_gasp: 1.460,
  yaad_aya: 1.679,
  captcha_fail: 2.236,
  takleef: 2.969,
  ghop_ghop: 4.829,
  emotional_damage: 2.540,
  tehelka: 2.292,
  kuchh_to_gadbad: 2.556,
  mummy_scream: 4.075,
  seen_zone: 4.284,
  computer_virus: 4.381,
  shakal_dekhi: 5.230,
  abhi_maza: 13.310,
  chicken_scream: 5.354,
  evil_laugh: 5.470,
  bhag_arjun: 5.302,
  eh_frustrated: 6.632,
  dukh_khatam: 2.271,
  khatam_tata: 7.283,
  rajpal_shock: 7.334,
  ammi_bacha: 11.368,
  mistri_man_jao: 16.741,
  gta_wasted: 6.928,
  sad_violin: 14.784,
  sheru_money: 12.499,
  wedding_band: 5.312,
  curb_credits: 10.094,
  win_gta: 10.006,
  alag_level: 1.938,
  fake_win: 0.45,
});
