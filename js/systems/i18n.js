/**
 * Bilingual i18n Manager (`'en'` default, `'hinglish'` optional).
 * Persists user preference in localStorage under `kalesh_lang_v1`.
 * Zero Math.random(), zero ctx.filter.
 */

export const LANGS = Object.freeze({
  EN: 'en',
  HINGLISH: 'hinglish',
});

export const LANG_STORAGE_KEY = 'kalesh_lang_v1';

const RANK_TITLES = Object.freeze({
  en: Object.freeze([
    'FRESH TARGET',
    'BARELY LEARNING',
    'TRUST ISSUES PRO',
    'TRAP MAGNET',
    'CERTIFIED CLOWN 🤡',
    'UNINSTALL RECOMMENDED',
  ]),
  hinglish: Object.freeze([
    'FRESH BAKRA',
    'THODA DIMAAG HAI',
    'TRUST ISSUES PRO',
    'CHAPPAL MAGNET',
    'CERTIFIED CLOWN 🤡',
    'UNINSTALL KAR DE BHAI',
  ]),
});

const UI_STRINGS = Object.freeze({
  menu_send_victim: { en: '📲 SEND TO A FRIEND', hinglish: '📲 SEND TO A VICTIM' },
  menu_intro_btn: { en: '🎬 STORY', hinglish: '🎬 STORY' },
  menu_ai_qa: { en: '🤖 AI QA', hinglish: '🤖 AI QA' },
  menu_report_bug: { en: 'REPORT BUG', hinglish: 'REPORT BUG' },
  menu_bottom_note: {
    en: 'Trust Nobody // Press SPACE or Tap ▶ to begin suffering',
    hinglish: 'Trust Nobody // Press SPACE or Tap ▶ to begin suffering',
  },
  menu_faq_summary: {
    en: 'About KALESH / Controls / FAQ',
    hinglish: 'About KALESH / Controls / FAQ',
  },
  menu_faq_about: {
    en: '<strong>About:</strong> KALESH is a {count}-stage Paper-Ink rage-bait puzzle platformer where every rule, UI button, and narrator promise is suspicious.',
    hinglish:
      '<strong>About:</strong> KALESH is a {count}-stage Indian Paper-Ink rage-bait puzzle platformer where every rule, UI button, and narrator promise is suspicious.',
  },
  menu_faq_controls: {
    en: '<strong>Controls:</strong> Move with <code>A/D</code> or <code>←/→</code> (or Left/Right touch buttons), hold <code>W / ↑ / SPACE / JUMP</code> for higher arcs, <code>R</code> to restart, <code>M</code> to mute, and <code>H</code> for clues after 3 deaths.',
    hinglish:
      '<strong>Controls:</strong> Move with <code>A/D</code> or <code>←/→</code> (or Left/Right touch buttons), hold <code>W / ↑ / SPACE / JUMP</code> for higher arcs, <code>R</code> to restart, <code>M</code> to mute, and <code>H</code> for clues after 3 deaths.',
  },
  menu_faq_faq: {
    en: '<strong>FAQ:</strong> Progress saves automatically in your browser (<code>kalesh_save_v1</code>). Switch between Auto/Outside/Overlay touch controls or Left-Handed layout anytime via <strong>⚙️ Settings</strong>.',
    hinglish:
      '<strong>FAQ:</strong> Progress saves automatically in your browser (<code>kalesh_save_v1</code>). Switch between Auto/Outside/Overlay touch controls or Left-Handed layout anytime via <strong>⚙️ Settings</strong>.',
  },
  drawer_eyebrow: { en: '3 CHAPTERS OF KALESH', hinglish: '3 CHAPTERS OF KALESH' },
  drawer_heading: { en: 'SELECT YOUR TRAUMA', hinglish: 'SELECT YOUR TRAUMA' },
  drawer_s1_title: { en: 'CHAPTER 1: TRUST NOBODY', hinglish: 'CHAPTER 1: BHAROSA MAT KAR' },
  drawer_s1_sub: { en: 'Simple sequential traps. Zero mercy.', hinglish: 'Simple sequential traps. Zero mercy.' },
  drawer_s2_title: { en: 'CHAPTER 2: ENGINE BETRAYAL', hinglish: 'CHAPTER 2: AI TERA BAAP' },
  drawer_s2_sub: {
    en: 'Adaptive traps, chaos events, and habit-reading mind games.',
    hinglish: 'Adaptive traps, live chaos events aur dimaag padhne wale levels.',
  },
  drawer_s2_badge: { en: 'LVL 16–30 LIVE', hinglish: 'LVL 16–30 LIVE' },
  drawer_s3_title: { en: 'CHAPTER 3: OVERMIND.AI', hinglish: 'CHAPTER 3: BAAP.AI' },
  drawer_s3_sub: {
    en: 'Habit report cards, 3-Act chaos gauntlets & THE EDITOR finale (45/45 LIVE).',
    hinglish: 'Tera Report Card, 3-Act chaos gauntlets aur THE EDITOR finale (SAARE 45 LIVE).',
  },
  drawer_s3_badge: { en: 'LVL 31–45 LIVE', hinglish: 'LVL 31–45 LIVE' },
  drawer_s3_stamp: { en: 'COMING SOON — BRING A SPARE KEYBOARD', hinglish: 'COMING SOON — EXTRA PHONE LEKE AANA' },
  drawer_cleared: { en: 'CLEARED', hinglish: 'CLEARED' },
  drawer_locked: { en: 'STAGE LOCKED', hinglish: 'STAGE LOCKED' },
  drawer_ready: { en: 'READY', hinglish: 'READY' },
  drawer_playable_now: { en: 'PLAYABLE NOW', hinglish: 'PLAYABLE NOW' },
  drawer_100_cleared: { en: '100% CLEARED ✓', hinglish: '100% CLEARED ✓' },
  toast_level_locked: {
    en: 'Clear the previous stage first, legend 🔒',
    hinglish: 'Pehle pichhla level paar kar le, legend 🔒',
  },
  toast_easy_mode_troll: {
    en: 'Nice try 🤡 Easy Mode does not exist here.',
    hinglish: 'Nice try 🤡 Easy Mode yahaan exist nahi karta.',
  },
  toast_reset_confirm: {
    en: 'Tap Reset once more to wipe all progress!',
    hinglish: 'Progress reset karne ke liye dobara Reset dabao!',
  },
  toast_reset_done: {
    en: 'Progress reset! Fresh Target once again 💀',
    hinglish: 'Progress reset! Fresh Bakra once again 💀',
  },
  toast_share_ok: {
    en: 'ROAST SHARED! SEND IT TO A FRIEND ✅',
    hinglish: 'ROAST SHARED! PINGCHAT PE BHEJ DE ✅',
  },
  toast_copy_ok: {
    en: 'ROAST COPIED! CHALLENGE A FRIEND ✅',
    hinglish: 'ROAST COPIED! PINGCHAT PE BHEJ DE ✅',
  },
  toast_bp_shared: {
    en: 'BP REPORT SHARED! 📲',
    hinglish: 'BP REPORT SHARED! 📲',
  },
  toast_bp_saved: {
    en: 'BP REPORT SAVED! SHARE YOUR DIAGNOSIS 📤',
    hinglish: 'BP REPORT SAVED! REELS / CHAT PE DAAL DE 📤',
  },
  toast_bug_report: {
    en: 'Not a bug. Certified Skill Issue.',
    hinglish: 'Not a bug. Certified Skill Issue.',
  },
  toast_s2_unlocked: {
    en: 'Chapter 2 is live now! Play LVL 16–30 🤖',
    hinglish: 'Chapter 2 live hai! LVL 16–30 khel 🤖',
  },
  toast_s2_locked: {
    en: 'Clear all 15 Chapter 1 levels to unlock Chapter 2!',
    hinglish: 'Pehle Chapter 1 ke 15 levels toh paar kar le!',
  },
  toast_roast_copied: {
    en: 'ROAST COPIED TO CLIPBOARD 📋',
    hinglish: 'ROAST COPIED! PINGCHAT PE DAAL 📋',
  },
  death_share_pill: {
    en: 'Trap a friend too 🤡 📲',
    hinglish: 'Apne dost ko bhi fasao 🤡 📲',
  },
  skip_50_pill: {
    en: 'SKIP LEVEL ($99)',
    hinglish: 'SKIP LEVEL (₹50)',
  },
  banner_eyebrow_clear: { en: 'STAGE CLEAR', hinglish: 'STAGE CLEAR' },
  stage_clear_eyebrow: { en: 'STAGE CLEAR', hinglish: 'STAGE CLEAR' },
  proof_deaths: { en: 'DEATHS', hinglish: 'MAUT' },
  proof_time: { en: 'TIME', hinglish: 'WAQT' },
  proof_broken: { en: 'TRAPS DODGED', hinglish: 'TRAPS FAIL' },
  proof_assisted_badge: { en: 'ASSISTED', hinglish: 'ASSISTED' },
  mercy_help_btn: { en: 'HELP REQUESTED?', hinglish: 'MADAD CHAHIYE?' },
  btn_copy_roast: { en: '📋 COPY ROAST', hinglish: '📋 COPY ROAST' },
  pause_stats_title: { en: 'PAUSE & STATS', hinglish: 'PAUSE & STATS' },
  banner_eyebrow_s1: { en: 'CHAPTER 1 COMPLETE 🎉', hinglish: 'CHAPTER 1 COMPLETE 🎉' },
  banner_title_s1: { en: 'KALESH CHAPTER 1 CLEARED!', hinglish: 'KALESH CHAPTER 1 CLEARED!' },
  banner_eyebrow_victory: {
    en: 'FINAL PROOF OF KALESH · CAMPAIGN COMPLETE 🏆',
    hinglish: 'FINAL PROOF OF KALESH · SAARE 45 PAAR 🏆',
  },
  banner_title_victory: {
    en: 'ALL 45 CHAMBERS SURVIVED!',
    hinglish: 'POORA KALESH KHATAM! CHAMPION!',
  },
  btn_copy_full_roast: { en: '📋 COPY FULL ROAST', hinglish: '📋 COPY FULL ROAST' },
  btn_play_daily_kalesh: { en: '📅 DAILY KALESH →', hinglish: '📅 DAILY KALESH →' },
  banner_eyebrow_daily: { en: 'DAILY KALESH COMPLETE 📅', hinglish: 'DAILY KALESH COMPLETE 📅' },
  banner_title_daily: { en: 'TODAY’S GAUNTLET CLEARED!', hinglish: 'AAJ KA DAILY KALESH PAAR!' },
  btn_copy_daily_card: { en: '📋 COPY DAILY CARD', hinglish: '📋 COPY DAILY CARD' },
  toast_daily_copied: {
    en: 'DAILY CARD COPIED TO CLIPBOARD 📋',
    hinglish: 'DAILY CARD COPIED! DOSTON KO BHEJ 📋',
  },
  banner_enter_ch2: { en: 'ENTER CHAPTER 2 →', hinglish: 'ENTER CHAPTER 2 →' },
  banner_replay: { en: 'Replay', hinglish: 'Replay' },
  banner_next: { en: 'NEXT LEVEL →', hinglish: 'AGLA LEVEL →' },
  banner_next_level: { en: 'NEXT LEVEL →', hinglish: 'AGLA LEVEL →' },
  pause_resume: { en: '▶ RESUME', hinglish: '▶ KHEL JAARI' },
  pause_sound_on: { en: '🔊 SOUND: ON', hinglish: '🔊 AAWAZ: ON' },
  pause_sound_off: { en: '🔇 SOUND: OFF', hinglish: '🔇 AAWAZ: BAND' },
  banner_replay_all: { en: 'REPLAY KALESH', hinglish: 'REPLAY KALESH' },
  ticker_1: { en: '100% Honest Game. Promise.', hinglish: '100% Honest Game. Promise.' },
  ticker_2: { en: 'Skill issue, but respectfully.', hinglish: 'Skill issue, but respectfully.' },
  ticker_3: { en: 'Send it to friends, spike their blood pressure.', hinglish: 'Doston ko bhejo, unka bhi BP badhao.' },
  ticker_4: { en: 'Not responsible for smashed screens.', hinglish: 'Phone todne ki zimmedari hamari nahi.' },
  demo_stopped_toast: { en: 'AI DEMO STOPPED · YOUR TURN 👆', hinglish: 'AI DEMO STOPPED · YOUR TURN 👆' },
  demo_cleared_toast: { en: '🤖 AI BOT CLEARED! YOUR TURN NOW 👆', hinglish: '🤖 AI BOT CLEARED! YOUR TURN NOW 👆' },
  settings_reset_ai_label: { en: 'AI HABIT PROFILE', hinglish: 'AI HABIT PROFILE' },
  settings_reset_ai_sub: {
    en: 'Clears tracked playstyle traits & level memory',
    hinglish: 'Aadat traits aur level memory clear karta hai',
  },
  btn_reset_ai_profile: { en: 'Reset AI Profile', hinglish: 'AI Profile Reset Kar' },
  toast_ai_profile_reset: {
    en: 'AI Profile reset! Back to Aam Aadmi.',
    hinglish: 'AI Profile reset! Phir se Aam Aadmi.',
  },
});

const LEVEL_LOCALE = Object.freeze({
  sandbox: Object.freeze({
    name: { en: 'Warmup? Trust Me', hinglish: 'Warmup? Trust Me' },
    clearTitle: { en: 'Warmup Cleared — Trust Broken', hinglish: 'Warmup Cleared — Bharosa Toot Gaya' },
    narratorIntro: {
      en: 'Warmup room. Jump normally — I am definitely not taking notes.',
      hinglish: 'Warmup room. Normal khel — main bilkul kuch note nahi kar raha.',
    },
    narratorShame: {
      en: 'Look at that jump pattern again in slow motion.',
      hinglish: 'Apna jump pattern phir se slow-motion mein dekh le.',
    },
    narratorZeroDeath: {
      en: 'Attempt-1 clear? Noted. Next chamber adjusts.',
      hinglish: 'Pehli koshish mein paar? Noted. Agla kamra hisaab lega.',
    },
    clueText: {
      en: 'Stuck? Tap AI BOT DEMO to watch the deterministic bot clear this level!',
      hinglish: 'Atak gaya? AI BOT DEMO dabaa ke deterministic bot ka clear dekh!',
    },
  }),
  free_trial: Object.freeze({
    name: { en: 'TRUST NOBODY', hinglish: 'Bharosa Mat Kar' },
    clearTitle: { en: 'LVL 02 CLEARED — TRUST ISSUES EARNED!', hinglish: 'LVL 02 CLEARED!' },
    narratorIntro: {
      en: 'Super easy jump ahead... just trust the solid ground.',
      hinglish: 'Bilkul aasaan jump hai bhai... zameen pe bharosa rakh.',
    },
    narratorShame: {
      en: 'First the floor slid away, then the door bolted. We saw all of it.',
      hinglish: 'Pehle zameen khiski, phir darwaza bhaaga. Sab dekha humne.',
    },
    narratorZeroDeath: {
      en: 'Zero deaths? You clearly studied the blueprint beforehand.',
      hinglish: 'Zero deaths? Lagta hai tumne pehle hi sab kuch dekh rakha tha.',
    },
    clueText: {
      en: 'The landing block slides right mid-jump — sprint to the very edge before leaping! Ahead, the Exit Door runs away and leaves a spike behind — hop the spike to reach the door!',
      hinglish: 'Pehla floor jump maarte hi thoda aage khisak jaata hai — bilkul kinare se daud ke jump maar! Aage darwaza paas jaate hi bhaag jaayega aur apni jagah spike chhod dega — uss spike ke upar kood ke aage darwaze mein ghus jaa!',
    },
  }),
  gaddari: Object.freeze({
    name: { en: 'Double Agent', hinglish: 'Gaddari Korbe?' },
    clearTitle: { en: 'BRO Outsmarted! 👊', hinglish: 'BRO Got Clapped! 👊' },
    narratorIntro: {
      en: "Don't worry, your buddy will ferry you safely across.",
      hinglish: "Don't worry bhai, your BRO will carry you across.",
    },
    clueText: {
      en: 'Wait on the ferry until your buddy eyes you suspiciously, then jump on his head to stun him and bounce to the exit before he locks it!',
      hinglish: 'Ferry pe ruko jab tak BRO ghoorne na lage, phir uske sar pe kood ke usse stun kar aur darwaze mein bhaag!',
    },
  }),
  sannata: Object.freeze({
    name: { en: 'Silence Please!', hinglish: 'Itna Sannata Kyun Hai?' },
    clearTitle: { en: 'Goldilocks Quiet Achieved! 🤫', hinglish: 'Goldilocks Level Shanti! 🤫' },
    narratorIntro: {
      en: 'The brass band is blaring at 100%! Lower the volume slider — gently.',
      hinglish: 'Wedding band 100% baj raha hai! Volume slider neeche lao — pyaar se.',
    },
    clueText: {
      en: 'Do not keep volume at 100% (spikes pop) and do not mute to 0% (monster wakes). Set volume between 20% and 55% and walk cleanly across!',
      hinglish: 'Volume 100% pe spikes nikalte hain aur 0% pe mummy jaag jaati hai — 20% se 55% ke beech rakh ke nikal jaa!',
    },
  }),
  robot: Object.freeze({
    name: { en: 'I Am Not A Robot', hinglish: 'Main Robot Nahi Hoon' },
    clearTitle: { en: 'HUMAN VERIFIED! 🤖❌', hinglish: 'HUMAN VERIFIED! 🤖❌' },
    narratorIntro: {
      en: 'BOT-CHECK: Select all squares with COWS.',
      hinglish: 'BOT-CHECK: Select all squares with COWS.',
    },
    clueText: {
      en: 'Read carefully before tapping squares — bots blindly click traps, humans check the safe tiles!',
      hinglish: 'Dhyan se tiles dekh ke click kar — blind click karega toh thorns lag jaayenge!',
    },
  }),
  forward: Object.freeze({
    name: { en: 'Forward To 5 Contacts', hinglish: 'Forward Karo, Warna Bura Luck' },
    clearTitle: { en: 'Chain Message Forwarded! ☀️', hinglish: 'Good Morning. Aap Jeet Gaye! ☀️' },
    clueText: {
      en: 'Hit the 5 family chat avatars before time expires — wait on contact #3 until the drop clears before forwarding!',
      hinglish: 'Time khatam hone se pehle 5 contacts pe forward kar — #3 pe thoda sabr rakh!',
    },
  }),
  rotate: Object.freeze({
    name: { en: 'Rotation Locked', hinglish: 'Auto-Rotate Lock Hai' },
    clearTitle: { en: 'Auto-Rotate ON. Logic OFF. 📱', hinglish: 'Auto-rotate ON. Dimaag OFF. 📱' },
    clueText: {
      en: 'Rotate the chamber (`R` / button) from the upper right ledge so you drop safely past the floor spikes!',
      hinglish: 'Upar ledge pe jaake Rotate (`R`) dabaa taaki neeche wale spikes se bach sake!',
    },
  }),
  pause: Object.freeze({
    name: { en: 'Pause Allowed. Him Not.', hinglish: 'Pause Allowed. Bunty Not.' },
    clearTitle: { en: 'Taking a Break Is a Skill Too. ⏸️', hinglish: 'Break lena bhi skill hai. ⏸️🏏' },
    clueText: {
      en: 'Press P to freeze badged saws, walk past before resuming, and dodge the rogue ball that ignores pause!',
      hinglish: 'P dabaa ke saw freeze kar, par rogue ball pause nahi maanti — uske upar se kood!',
    },
  }),
  fine_print: Object.freeze({
    name: { en: 'READ THE FINE PRINT', hinglish: 'READ THE FINE PRINT' },
    clearTitle: { en: 'Fine. You Can Read. 📜✅', hinglish: 'Fine. You can read. 📜✅' },
    clueText: {
      en: 'Follow the fine print platform clause carefully — only jump where the contract actually permits!',
      hinglish: 'Contract ki fine print dhyan se padh — galat word pe paer rakha toh trap!',
    },
  }),
  bass_badla: Object.freeze({
    name: { en: 'BASS REVENGE', hinglish: 'BASS KA BADLA' },
    clearTitle: { en: 'Not Max Bass — Right Bass. 🔊✅', hinglish: 'Full bass nahi, sahi bass. 🔊✅' },
    clueText: {
      en: 'Tune the Bass EQ slider high enough to lift your jump wave without shattering the room at 100%!',
      hinglish: 'Bass EQ ko medium-high pe set kar taaki soundwave jump mile bina blast hue!',
    },
  }),
  office_hours: Object.freeze({
    name: { en: 'OFFICE HOURS', hinglish: 'OFFICE HOURS' },
    clearTitle: { en: 'Employee of the Month. 🏢✅', hinglish: 'Punctual employee of the month. 🏢✅' },
  }),
  rage_quit: Object.freeze({
    name: { en: 'RAGE QUIT?', hinglish: 'RAGE QUIT?' },
    clearTitle: { en: 'Even Task Manager Is Scared. 🪟✅', hinglish: 'Task Manager bhi darr gaya. 🪟✅' },
  }),
  say_cheese: Object.freeze({
    name: { en: 'SAY CHEESE, GENIUS', hinglish: 'SAY CHEESE, GENIUS' },
    clearTitle: { en: 'Privacy Restored. Somehow. 📸✅', hinglish: 'Privacy restored. Somehow. 📸✅' },
  }),
  sharma_ji: Object.freeze({
    name: { en: 'The Topper Kid', hinglish: 'Sharma Ji Ka Beta' },
    clearTitle: { en: 'Family Comparison Cancelled. 🏆✅', hinglish: 'Relative meetup cancelled. 🏆✅' },
  }),
  bhag_darwaza: Object.freeze({
    name: { en: 'BOSS BATTLE: DOOR OVERLORD', hinglish: 'INTERVAL BLOCK: DARWAZA MAHARAJ' },
    clearTitle: { en: 'INTERVAL — CHAPTER 1 COMPLETE', hinglish: 'INTERVAL — CHAPTER 1 COMPLETE' },
  }),
  aadat_ka_aadhaar: Object.freeze({
    name: { en: 'ID SCAN PROTOCOL', hinglish: 'AADAT KA ID SCAN' },
    clearTitle: { en: 'LVL 16 CLEARED — ID VERIFIED! 🪪✅', hinglish: 'LVL 16 CLEARED — ID LINKED! 🪪✅' },
    narratorShame: {
      en: 'How many lives just to pass one ID verification?',
      hinglish: 'ID verify karne mein itni laashein bicha di?',
    },
    narratorZeroDeath: {
      en: 'Zero deaths? Straight ID-to-Exit speedrun! 🤖',
      hinglish: 'Seedha ID-to-Exit link! Pakka robot hai kya? 🤖',
    },
    clueText: {
      en: 'Read your ID Scan card to dodge Trap 1! Grab the KYC Key above, stay calm past the laser scanner, and exit!',
      hinglish: 'Apna ID Scan Card padh ke pehle trap se bach! Upar KYC Key uthaa aur laser ke neeche se nikal jaa!',
    },
  }),
  jump_ka_emi: Object.freeze({
    name: { en: 'JUMP ON INSTALLMENTS', hinglish: 'JUMP KA EMI' },
    clearTitle: { en: 'LVL 17 CLEARED — LOAN PAID IN FULL! 🏦✅', hinglish: 'LVL 17 CLEARED — LOAN CLOSED (NOC)! 🏦✅' },
  }),
  budget_khatam: Object.freeze({
    name: { en: 'BUDGET DEPLETED', hinglish: 'BUDGET KHATAM' },
    clearTitle: { en: 'LVL 18 CLEARED — FUNDING SECURED! 💸✅', hinglish: 'LVL 18 CLEARED — FUNDING SECURED! 💸✅' },
  }),
  darwaza_bhadak_gaya: Object.freeze({
    name: { en: 'THE DOOR SNAP-BACK', hinglish: 'DARWAZA BHADAK GAYA' },
    clearTitle: { en: 'LVL 19 CLEARED — SKETCH ARTIST BEATEN! 🎨🚪', hinglish: 'LVL 19 CLEARED — ARTIST DEFEATED! 🎨🚪' },
    narratorIntro: {
      en: 'SketchPad is open! Run before the pink eraser scrubs your floor!',
      hinglish: 'SketchPad khul gaya! Eraser chalne se pehle bhaag!',
    },
    narratorShame: {
      en: 'The Hunter Door and Eraser both wiped you off the canvas!',
      hinglish: 'Darwaze aur Eraser dono ne mil ke SketchPad mein dho diya!',
    },
    narratorZeroDeath: {
      en: 'Erased the Hunter Door clean in zero deaths! True SketchPad Picasso!',
      hinglish: 'Seedha Door ke pair erase kar diye! True SketchPad Picasso!',
    },
  }),
  chashma_laga_le: Object.freeze({
    name: { en: 'GET GLASSES ALREADY', hinglish: 'CHASHMA LAGA LE' },
    clearTitle: { en: 'LVL 20 CLEARED — 100% VISION RESTORED! 👓✨', hinglish: 'LVL 20 CLEARED — 100% VISION RESTORED! 👓✨' },
  }),
  chhod_de_bhai: Object.freeze({
    name: { en: 'JUST QUIT', hinglish: 'CHHOD DE BHAI' },
    clearTitle: { en: 'JUST QUIT Preview Cleared', hinglish: 'CHHOD DE BHAI Stub Cleared' },
    narratorIntro: {
      en: 'LVL 21 (chhod_de_bhai) breather room loaded — walk right through!',
      hinglish: 'LVL 21 (chhod_de_bhai) breather room loaded — seedha aage chal!',
    },
  }),
  signal_gaya: Object.freeze({
    name: { en: 'SIGNAL LOST', hinglish: 'SIGNAL GAYA' },
    clearTitle: { en: 'LVL 22 CLEARED — RETROTV TUNED! 📺✅', hinglish: 'LVL 22 CLEARED — RETROTV TUNED! 📺✅' },
    narratorIntro: {
      en: 'Suspicious "100% SAFE SHORTCUT" ahead in SketchPad... definitely a trap.',
      hinglish: 'SketchPad mein "100% SAFE SHORTCUT" dikh raha hai... pakka saazish hai!',
    },
    narratorZeroDeath: {
      en: 'Picked up groceries AND tuned RetroTV CH-02 with zero deaths!',
      hinglish: 'Dhaniya bhi le aaya aur RetroTV CH-02 bhi laga diya! Zero deaths!',
    },
    clueText: {
      en: 'That "Safe Shortcut" is fake — jump OVER its roof! When MOM calls, DO NOT Decline (slipper barrage!) — tap/headbutt GREEN ACCEPT to spawn signal bars, then hit [CH+] at the end to switch off Horror Channel!',
      hinglish: 'Pehla "Safe Shortcut" nakli hai — uski chhat ke upar se kood! Aage Mom ka call aayega: DECLINE mat karna warna chappal padegi, GREEN ACCEPT dabaa (ya neeche se headbutt maar) tab signal bars banenge! Aakhir mein darwaza Horror channel pe hai — pehle [CH+] dabaake channel badal!',
    },
  }),
  rang_badalta_duniya: Object.freeze({
    name: { en: 'COLOR CHAOS', hinglish: 'RANG BADALTA DUNIYA' },
    clearTitle: { en: 'LVL 23 CLEARED — TEST CARD MASTERED! 🌈✅', hinglish: 'LVL 23 CLEARED — TEST CARD MASTERED! 🌈✅' },
    narratorIntro: {
      en: 'RetroTV Test Card! Every color bar changes physics!',
      hinglish: 'RetroTV Test Card! Har rang ka apna physics kalesh hai!',
    },
    clueText: {
      en: 'Yellow is slick oil (jump early!), Cyan super-bounces (walk past ceiling spikes first!), Magenta swaps Left/Right controls, and Red melts fast — the 1% Low Battery popup is fake, keep running right!',
      hinglish: 'Har rang ka apna kalesh hai: Yellow fisalta hai (jaldi jump maar), Cyan pe aage chalke bounce kar warna chhat ke spikes lagenge, Magenta pe Left-Right ulta hai, aur aakhir mein Red floor pighalta hai — 1% Battery nakli hai, ruk mat, seedha daudta reh!',
    },
  }),
  breaking_kalesh: Object.freeze({
    name: { en: 'BREAKING NEWS', hinglish: 'BREAKING KALESH' },
    clearTitle: { en: 'LVL 24 CLEARED — RATINGS RECORD SHATTERED! 📺🔥', hinglish: 'LVL 24 CLEARED — TRP RECORD SHATTERED! 📺🔥' },
    clueText: {
      en: 'The News Ticker pushes you left — keep moving and hop the mic spikes! Bait both Falling Headlines before dashing under, then hit [VOL+] strictly 4 times (100%) to build the bridge (a 5th hit explodes the speaker!).',
      hinglish: 'News Ticker peeche dhakelta hai — rukna mat aur mic spikes ke upar kood! Aage dono BREAKING NEWS boards pehle girne de, phir unke uthte hi nikal jaa. Aakhir mein [VOL+] button theek 4 baar dabaa (100%) toh hara Volume Bar bridge banega — 5vi baar dabaya toh speaker phat jaayega!',
    },
  }),
  aawaz_aa_gayi: Object.freeze({
    name: { en: 'LYING NARRATOR', hinglish: 'AAWAZ AA GAYI' },
    clearTitle: { en: 'LVL 25 CLEARED — LIAR SILENCED!', hinglish: 'LVL 25 CLEARED!' },
    clueText: {
      en: 'Do the EXACT opposite of whatever the Narrator promises! Jump the "100% Safe" floor, leap early over the "Do not jump" pop-up spikes, run flat under the ceiling spikes, jump the real pit, and walk into the Door!',
      hinglish: 'Narrator jo bole uska ULTA kar! "100% Safe" floor ke upar se kood, "Jump mat maarna" pe jaldi kood, aage "Jaldi jump maar!" bole toh chhat ke spikes se bachne ke liye zameen pe daud, phir real pit kood ke seedha Exit Door mein ghus jaa!',
    },
  }),
  chai_break: Object.freeze({
    name: { en: 'TEA BREAK', hinglish: 'CHAI BREAK' },
    clearTitle: { en: 'LVL 26 CLEARED!', hinglish: 'LVL 26 CLEARED!' },
    narratorIntro: {
      en: 'Feeling tired? Grab a steaming cup of Tea!',
      hinglish: 'Thak gaya hoga na? Ek cup garam chai pi le!',
    },
    clueText: {
      en: '1) Pause or sprint before the hot tea pours. 2) Wait 1.5s when TEA EXPRESS stops for its break — do NOT jump off! 3) Hop over the flashy fake VIP Door into the real green Normal Exit.',
      hinglish: '1) Chai girne se pehle ruk jaa ya tez nikal jaa. 2) Platform beech mein "Chai Break" lega — koodna mat, bas 2 second ruk jaa woh khud aage le jaayega! 3) Bada VIP Exit nakli hai, uske upar se kood ke aage wale chhote Green Door mein jaa!',
    },
  }),
  chori_checker: Object.freeze({
    name: { en: 'COPYCAT DETECTOR', hinglish: 'Copy Mat Kar, Beta' },
    clearTitle: { en: 'LVL 27 CLEARED — 100% ORIGINAL!', hinglish: 'LVL 27 CLEARED — ZERO PLAGIARISM!' },
    narratorIntro: {
      en: 'Relax, I already know your next move.',
      hinglish: 'Beta, mujhe sab pata hai.',
    },
    narratorShame: {
      en: 'Turnitin flagged your jumps as 100% copy-paste.',
      hinglish: 'Copy-paste karke bhi pakda gaya, ustad.',
    },
    narratorZeroDeath: {
      en: 'Zero plagiarism on the first draft! Rare genius.',
      hinglish: 'Pehli baar mein original nikla! Kamaal hai.',
    },
    clueText: {
      en: 'Take the opposite path in at least 2 of the 4 pits.',
      hinglish: 'Pichhli baar jo raasta liya, uska ulta le. Kam se kam 2 jagah.',
    },
  }),
  padosi_mouse: Object.freeze({
    name: { en: 'ROGUE CURSOR', hinglish: 'Padosi Uncle Ka Mouse' },
    clearTitle: { en: 'LVL 28 CLEARED — CURSOR OUTPLAYED!', hinglish: 'LVL 28 CLEARED — UNCLE KA MOUSE FAIL!' },
    narratorIntro: {
      en: 'Relax, I already know your next move.',
      hinglish: 'Beta, mujhe sab pata hai.',
    },
    narratorShame: {
      en: 'Uncle predicted every single landing before your shoes left the ledge.',
      hinglish: 'Uncle ne teri har landing pehle hi bhaanp li thi.',
    },
    narratorZeroDeath: {
      en: 'Juked the cursor cleanly with zero deaths!',
      hinglish: 'Uncle ka mouse ghumata reh gaya, tu nikal gaya!',
    },
    clueText: {
      en: 'Watch the cursor. Land on the opposite side of the island and keep moving.',
      hinglish: 'Cursor ko dekh. Jahan wo jaaye, wahan mat utar.',
    },
  }),
  tota_jyotish: Object.freeze({
    name: { en: 'FORTUNE PARROT', hinglish: 'Tota Jyotish Ki Bhavishyavani' },
    clearTitle: { en: 'LVL 29 CLEARED — FATE REWRITTEN!', hinglish: 'LVL 29 CLEARED — KISMAT BADAL DI!' },
    narratorIntro: {
      en: 'Relax, I already know your next move.',
      hinglish: 'Beta, mujhe sab pata hai.',
    },
    narratorShame: {
      en: 'The Fortune Parrot read your horoscope before you even jumped.',
      hinglish: 'Tote ne teri kismat pehle hi padh li thi, beta.',
    },
    narratorZeroDeath: {
      en: 'Even the Fortune Parrot ran out of cards for you!',
      hinglish: 'Tota Jyotish bhi teri chaal dekh ke confuse ho gaya!',
    },
    clueText: {
      en: 'The parrot predicts your current move. Mix up Run, Stop, and Reverse.',
      hinglish: 'Jo tu abhi kar raha hai, wahi tota bata dega. Ruk ya palat — par ek hi chaal mat chal.',
    },
  }),
  ab_tu_troll: Object.freeze({
    name: { en: 'PLAY THE TROLL', hinglish: 'Ab Tu Troll Kar' },
    clearTitle: { en: 'LVL 30 CLEARED — ARCHITECT CERTIFIED!', hinglish: 'LVL 30 CLEARED — ASLI TROLL MASTER!' },
    narratorIntro: {
      en: 'Relax, I already know your next move.',
      hinglish: 'Beta, mujhe sab pata hai.',
    },
    narratorShame: {
      en: 'Turns out dropping traps on a smart clone is harder than it looks.',
      hinglish: 'Trap girana aasaan lagta tha na? Ab khud try karke dekha!',
    },
    narratorZeroDeath: {
      en: 'First-try squash! You think like the Architect.',
      hinglish: 'Pehli baar mein hi cooker maar diya! Tujhse bachna mushkil hai.',
    },
    clueText: {
      en: 'Move the ceiling cursor with Left/Right ahead of the FUTURE CLONE marker, then press Jump to drop the cooker (0.7s fall).',
      hinglish: 'Left/Right se upar cooker cursor hilaa, FUTURE CLONE nishaan ke aage le jaa, aur Jump dabaa ke cooker gira (0.7s mein girega)!',
    },
  }),
  report_card: Object.freeze({
    name: { en: 'YOUR REPORT CARD', hinglish: 'Tera Report Card, Beta' },
    clearTitle: { en: 'LVL 31 CLEARED — GRADUATED WITH HONORS!', hinglish: 'LVL 31 CLEARED — REPORT CARD PASS!' },
    narratorIntro: {
      en: 'Relax, I already know your next move.',
      hinglish: 'Beta, mujhe sab pata hai.',
    },
    narratorShame: {
      en: 'Turned your own gameplay stats into deadly architecture.',
      hinglish: 'Teri hi galtiyon ka chart banake tujhe gira diya.',
    },
    narratorZeroDeath: {
      en: 'A+ Honor Roll across your own bad habits! Bring on the gauntlet.',
      hinglish: 'Apne hi Report Card pe top kar gaya! Ab asli kalesh shuru.',
    },
    clueText: {
      en: 'Jump over the red spike on the tallest bar. On B3, wait briefly for RE-GRADING to finish morphing B4 and B5 before jumping to the skinny B4 pillar.',
      hinglish: 'Sabse lambe bar ke laal spike ke upar se kood! B3 pe thoda ruk ke RE-GRADING khatam hone de, phir patle B4 pillar pe kood!',
    },
  }),
  phantom_save: Object.freeze({
    name: { en: 'SAVED. (PROBABLY.)', hinglish: 'Save Ho Gaya. (Shayad.)' },
    clearTitle: { en: 'LVL 32 CLEARED — SAVED FOR REAL!', hinglish: 'LVL 32 CLEARED — SAVE PAKKA!' },
    narratorIntro: {
      en: 'It saves your progress forever.',
      hinglish: 'Hamesha ke liye save ho gaya.',
    },
    narratorShame: {
      en: 'The bar stayed at 50%. The cloth did not.',
      hinglish: 'Bar 50% pe atka raha, par jhanda jal ke rakh ho gaya.',
    },
    narratorZeroDeath: {
      en: 'Climbed out before your own checkpoint turned to ash.',
      hinglish: 'Checkpoint rakh hone se pehle nikal liya. Chalu nikla!',
    },
    clueText: {
      en: 'Touch the emerald flag, pass the cozy bench, then climb Act III fast without idling or moving left more than needed — watch the actual burning flag instead of the frozen 50% bar!',
      hinglish: 'Emerald flag chhoo ke bench se upar chadh aur bina ruke tezi se Act III paar kar — jhoothe 50% bar ko nahi, asali jalte jhande ko dekh!',
    },
  }),
  tomb_ladder: Object.freeze({
    name: { en: 'DO NOT DIE. (PLEASE DIE.)', hinglish: 'Marna Mana Hai. (Mar Ja.)' },
    clearTitle: { en: 'LVL 33 CLEARED — BUILT YOUR OWN STAIRS!', hinglish: 'LVL 33 CLEARED — KHUD KI SEEDHI!' },
    narratorIntro: {
      en: 'DEATHS 🔒 — Good luck jumping a 7-tile wall.',
      hinglish: 'MAUT BAND 🔒 — 7 tile ki deewar kood ke dikha.',
    },
    narratorShame: {
      en: 'Wrong place to die. Highest tombstone erased.',
      hinglish: 'Galat jagah mara, bhai. Sabse upari qabr gayab!',
    },
    narratorZeroDeath: {
      en: 'Used deaths as architecture and never rested for free.',
      hinglish: 'Maut ki seedhi banayi aur bench ke dhokhe se bhi bach gaya.',
    },
    clueText: {
      en: 'Step onto the 3 dotted RIP slots in order (1 -> 2 -> 3) to build solid tombstone stairs up the wall. Do NOT rest on the top bench (>= 4s) and avoid dying in the Act III spike corridor!',
      hinglish: 'Teeno dotted RIP slots pe ek-ek karke mar taaki qabron ki seedhi bane. Upar bench pe 4s se zyada mat baithna aur aakhri corridor mein mat marna!',
    },
  }),
  eye_exam: Object.freeze({
    name: { en: 'EYE EXAM', hinglish: 'Aankhon Ka Dhokha' },
    clearTitle: { en: 'LVL 34 CLEARED — 20/20 VISION!', hinglish: 'LVL 34 CLEARED — TEZ NAZAR!' },
    narratorIntro: {
      en: 'Impossible. 7 tiles wide.',
      hinglish: 'Namumkin. 7 tile chauda gaddha hai.',
    },
    narratorShame: {
      en: 'Optical illusions beat your eyes before gravity did.',
      hinglish: 'Nakli lakiron ne tera bharosa tod diya.',
    },
    narratorZeroDeath: {
      en: 'Counted the true 1-tile graph grid and beat the Void Wall.',
      hinglish: 'Asli grid squares gin ke Void Wall se pehle nikal gaya!',
    },
    clueText: {
      en: 'Trust the true 1-tile graph paper grid (gaps are only 3.0-3.3 tiles!). Ignore the spiked SAFE DETOUR under Gap 2 and outrun the Void Wall before 9 seconds.',
      hinglish: 'Asli 1-tile graph grid pe bharosa rakh (saare gaddhe sirf 3.0-3.3 tile ke hain). Neeche wala nakli detour chhod aur 9s se pehle bhaag!',
    },
  }),
  bahar_nikal: Object.freeze({
    name: { en: 'THE MARGIN', hinglish: 'Bahar Nikal' },
    clearTitle: { en: 'LVL 35 CLEARED — OUT OF BOUNDS!', hinglish: 'LVL 35 CLEARED — FRAME TOD DIYA!' },
    narratorIntro: {
      en: 'Stay cleanly inside the inked frame.',
      hinglish: 'Frame ke andar hi reh, hero.',
    },
    narratorShame: {
      en: 'Sliced along the trim marks — or stepped off the edge.',
      hinglish: 'Crop blade ne kaat diya ya margin se neeche gir gaya.',
    },
    narratorZeroDeath: {
      en: 'Tore the seam, walked outside the game, and baited the guillotine!',
      hinglish: 'Border faad ke bahar gaya aur crop blade se seal katwa di!',
    },
    clueText: {
      en: 'Climb the interior ledges and jump through the flexing dashed top border seam. Walk the top exterior margin to the right edge (stay left of the RED SEAL!), wait for the 2nd crop cut to slice the seal open, then drop right to the Exit!',
      hinglish: 'Andar ki seedhi se upar dashed border seam tod ke bahar nikal. Top margin pe right mein jaa (RED SEAL ke left ruk!), 2nd crop cut se seal katne de, phir seedha neeche Exit mein kood!',
    },
  }),
  nakal_kaagaz: Object.freeze({
    name: { en: 'THE CARBON COPY', hinglish: 'Nakal Kaagaz' },
    clearTitle: { en: 'LVL 36 CLEARED — CARBON MASTERED!', hinglish: 'LVL 36 CLEARED — CARBON PASS!' },
    narratorIntro: {
      en: 'Your footprints draw the floor beneath.',
      hinglish: 'Seedha chal. Carbon sab chaap raha hai.',
    },
    narratorShame: {
      en: 'Fell through a hole your own unnecessary jump left behind.',
      hinglish: 'Apni hi faltu jump ke banaye gaddhe mein gir gaya.',
    },
    narratorZeroDeath: {
      en: 'Built every runway and left one deliberate gap for the saw!',
      hinglish: 'Apna rasta khud chhaapa aur blade ko gaddhe mein gira diya!',
    },
    clueText: {
      en: 'In Acts 1 & 2, walk straight WITHOUT jumping over tiny bumps so the floor beneath stays solid. In Act 3, drop onto the middle bridge, hop ONCE over the red BLADE LANE so the saw falls harmlessly through your gap, then cross to Exit (tap RE-DRAW anytime if stuck!).',
      hinglish: 'Act 1-2 mein chhote bumps pe mat kood warna neeche gaddha banega. Act 3 mein mid-step pe chal, sirf BLADE LANE pe EK jump maar taaki blade neeche gir jaaye, phir Exit paar kar!',
    },
  }),
  thief_trail: Object.freeze({
    name: { en: 'STOLEN: JUMP', hinglish: 'Chori Hua: Jump' },
    clearTitle: { en: 'LVL 37 CLEARED — JUMP RECLAIMED!', hinglish: 'LVL 37 CLEARED — JUMP WAPAS MILA!' },
    narratorIntro: {
      en: 'Grab the Jump Upgrade in the booth ahead.',
      hinglish: 'Aage booth se naya Jump Upgrade le le.',
    },
    narratorShame: {
      en: 'Overtaking the thief or short-tapping Jump v2.0 ends the same way.',
      hinglish: 'Chor se aage bhagna aur half-charge koodna dono bekaar gaye.',
    },
    narratorZeroDeath: {
      en: 'Tailed the thief smoothly and charged Jump v2.0 right past the conveyor!',
      hinglish: 'Chor ke pichhe chala aur Jump v2.0 full charge karke vault paar kar diya!',
    },
    clueText: {
      en: 'When Jump is stolen in Act II, stay 0.5-2 tiles BEHIND the Thief so each ink plank draws before you step (sprint across the 90f FAST DRY plank!). In the Act III vault, HOLD jump >= 15 frames as you run off the conveyor.',
      hinglish: 'Act II mein jump chori hone par Chor se 0.5-2 tile PEECHE reh taaki plank ban jaaye (FAST DRY pe tej bhaag!). Act III vault mein JUMP >= 15 frames hold karke chhod!',
    },
  }),
  time_moves: Object.freeze({
    name: { en: 'TIME MOVES WHEN YOU DO', hinglish: 'Jab Tu Chale, Tab Waqt Chale' },
    clearTitle: { en: 'LVL 38 CLEARED — TIME OUTWITTED!', hinglish: 'LVL 38 CLEARED — WAQT KO HARA DIYA!' },
    narratorIntro: {
      en: 'Blue saws tick only while you move. Stop to read.',
      hinglish: 'Jab tu rukta hai, aari bhi ruk jaati hai.',
    },
    narratorShame: {
      en: 'Panicked into the blue saws — or waited still in the green drone lane.',
      hinglish: 'Aari mein ghus gaya ya green drone ke saamne statue ban ke khada raha.',
    },
    narratorZeroDeath: {
      en: 'Controlled the world clock, hopped every drone, and charged the Blue Gate cleanly!',
      hinglish: 'Apni chaal se waqt roka, drone kooda, aur Blue Gate khol liya!',
    },
    clueText: {
      en: 'Stop to freeze blue saws and shuffle-step cleanly under gaps. In Act II & III, stillness lets the real-time Green Drone hit you—hop over it! In Act III, shuffle in the pocket to charge 90 moving W-frames.',
      hinglish: 'Rukne pe blue saws rukti hain. Act II-III mein Green Drone asli time mein aata hai, uspe kood! Act III mein pocket mein shuffle karke Blue Gate ke 90 W-frames charge kar.',
    },
  }),
  mita_de: Object.freeze({
    name: { en: 'THE ERASER', hinglish: 'Mita De' },
    clearTitle: { en: 'LVL 39 CLEARED — ERASED THE TRAP!', hinglish: 'LVL 39 CLEARED — TRAP MITA DIYA!' },
    narratorIntro: {
      en: 'Watch the black ink vanish into bare paper.',
      hinglish: 'Dekh kaise kaali syahi safed kaagaz ban jaati hai.',
    },
    narratorShame: {
      en: 'Trusted vanished front ink or stood inside the red lock box too long.',
      hinglish: 'Miti hui zameen pe bharosa kiya ya red lock mein atka raha.',
    },
    narratorZeroDeath: {
      en: 'Read the emerald underlayer and weaponized my own Eraser against all 3 chains!',
      hinglish: 'Emerald underlayer padh liya aur mera hi Eraser chains pe chala diya!',
    },
    clueText: {
      en: 'Let the Act I Eraser wipe the black barrier. In Act II climb to the right dead end, let the Eraser reveal the emerald underlayer behind you, drop down and walk under. In Act III bait the locked Eraser onto all 3 chains!',
      hinglish: 'Act I mein Eraser ko deewar mitaane de. Act II mein upar jaa, pichhe mitne pe neeche emerald rasta dekh ke nikal. Act III mein teeno chains ke neeche bait deke cut karwa!',
    },
  }),
  hud_campfire: Object.freeze({
    name: { en: 'BURN THE HUD', hinglish: 'HUD Jalao' },
    clearTitle: { en: 'LVL 40 CLEARED — ASHES & MEMORIES!', hinglish: 'LVL 40 CLEARED — HUD BHI JALAYA!' },
    narratorIntro: {
      en: 'Burn any 2 HUD cards to power the campfire lift.',
      hinglish: 'Lift chalu karne ke liye koi 2 HUD cards aag mein daal.',
    },
    narratorShame: {
      en: 'Every HUD button you threw into the campfire waited for you upstairs.',
      hinglish: 'Jo jo button tu ne jalaya, upar badla lene baitha tha.',
    },
    narratorZeroDeath: {
      en: 'Sacrificed two controls, ignored the FREE FUEL trap, and cleared every hazard!',
      hinglish: 'Do buttons jalaye, FREE FUEL se bacha, aur upar ke saare traps nikal liye!',
    },
    clueText: {
      en: 'Burn any TWO of SOUND, PAUSE, or CLUE (tap them or jump underneath). NEVER burn RESTART (it adds a hidden 3s respawn penalty). Upstairs, dodge every hazard matching what you burned!',
      hinglish: 'SOUND, PAUSE, ya CLUE mein se koi DO jala (tap kar ya neeche se kood). RESTART bilkul mat jalana warna 3s respawn saza milegi! Upar jalaye huye buttons ke traps se bach!',
    },
  }),
  long_shadow: Object.freeze({
    name: { en: 'YOUR SHADOW HAS A JOB', hinglish: 'Parchhai Ka Kaam' },
    clearTitle: { en: 'LVL 41 CLEARED — SHADOW MASTERED!', hinglish: 'LVL 41 CLEARED — PARCHHAI PRO!' },
    narratorIntro: {
      en: 'Stand before the lamp. Make your shadow press the green plate.',
      hinglish: 'Lamp ke aage khada ho aur parchhai se green button daba.',
    },
    narratorShame: {
      en: 'Followed the painted SAFE SPOT or dawdled after unlatching the door.',
      hinglish: 'Paint ke dhokhe mein aaya ya gate khulne pe slow pad gaya.',
    },
    narratorZeroDeath: {
      en: 'Ignored every painted lie, tracked true light geometry, and cleared the gate in time!',
      hinglish: 'Har jhootha paint ignore kiya aur parchhai ki geometry se nikal liya!',
    },
    clueText: {
      en: 'Stand right of each active lamp so your shadow tip touches the GREEN plate across the pit (bridge stays 4s). Ignore the painted SAFE SPOT in Act II! In Act III stand atop the 2-tile block to hit the wall plate, then sprint within 2s.',
      hinglish: 'Lamp ke right khada hoke parchhai ko GREEN plate pe rakh. Act II ka SAFE SPOT paint jhootha hai! Act III mein 2-tile stone pe chadh ke wall plate daba, phir 2s mein bhaag!',
    },
  }),
  z_axis_scam: Object.freeze({
    name: { en: "WAIT... IT'S 3D?!", hinglish: 'Abe... Ye 3D Hai?!' },
    clearTitle: { en: 'LVL 42 CLEARED — Z-AXIS SCAM BROKEN!', hinglish: 'LVL 42 CLEARED — 3D RASTA NIKAL LIYA!' },
    narratorIntro: {
      en: 'Dead end? Or are you missing a dimension?',
      hinglish: 'Rasta band hai... ya ek dimension kam pad raha hai?',
    },
    narratorShame: {
      en: 'Stuck in 2D thinking again.',
      hinglish: 'Abhi bhi 2D soch mein atka hua hai.',
    },
    narratorZeroDeath: {
      en: 'Found the hidden Z-axis and strolled straight around the scam.',
      hinglish: 'Chhupa Z-axis pakad ke seedha 3D scam ke aage nikal gaya!',
    },
    clueText: {
      en: 'Press S / Down / Shift (or tap [⇄ 3D] on mobile) to shift depth lanes! Walk behind the wall in Back lane, step Front -> Mid on the real bridge slabs, and weave Mid -> Front -> Back past the cutters.',
      hinglish: 'Depth lane badalne ke liye S / Down / Shift (ya mobile pe [⇄ 3D]) daba! Back lane se deewar paar kar, Front -> Mid bridge pe chal, aur cutters se Mid -> Front -> Back bach ke nikal.',
    },
  }),
  fez_kalesh: Object.freeze({
    name: { en: 'TURN THE PAGE', hinglish: 'Panna Palat' },
    clearTitle: { en: 'LVL 43 CLEARED — WHO LEFT THE BACK OPEN?!', hinglish: 'LVL 43 CLEARED — PEECHE KA DARWAZA KHULA THA!' },
    narratorIntro: {
      en: 'Press Q / E (or [↻ 90°] on mobile) to turn the 3D tower!',
      hinglish: 'Q / E (ya mobile pe [↻ 90°]) daba ke 3D tower ghumaa!',
    },
    narratorShame: {
      en: 'Forgot to turn the page before jumping.',
      hinglish: 'Koodne se pehle duniya ghumana bhool gaya.',
    },
    narratorZeroDeath: {
      en: 'Turned the tower and walked straight through the unlocked back door.',
      hinglish: 'Tower ghumaya aur khule back door se chupchaap nikal gaya!',
    },
    clueText: {
      en: 'Press Q/E (or tap [↻ 90°]) at the start chasm to rotate 90° so the green side bridge connects across! When OVERMIND counter-spins at the yellow perch, rotate away from spikes—then rotate to Face 2 (Back Door) at the summit!',
      hinglish: 'Shuru ke chasm pe Q/E (ya [↻ 90°]) daba ke 90° ghumaa taaki green bridge jud jaaye! Yellow perch pe OVERMIND ghumaye toh wapas ghumaa—phir upar Face 2 ke BACK DOOR se nikal!',
    },
  }),
  paper_tunnel: Object.freeze({
    name: { en: 'INTO THE SCREEN', hinglish: 'Screen Ke Andar' },
    clearTitle: { en: 'LVL 44 CLEARED — NO CARDBOARD CUTOUTS!', hinglish: 'LVL 44 CLEARED — GATTE KA GATE TOD DIYA!' },
    narratorIntro: {
      en: 'Use Left / Right to weave lanes and Space to jump into the screen!',
      hinglish: 'Left / Right se lane badal aur Space se screen ke andar kood!',
    },
    narratorShame: {
      en: 'Fell for the cardboard finish prop.',
      hinglish: 'Gatte ke nakli finish gate se ullu ban gaya.',
    },
    narratorZeroDeath: {
      en: 'Dodged cardboard lies, out-baited the stamps, and launched cleanly through the portal!',
      hinglish: 'Nakli finish, stamps aur khali lanes sab tod ke seedha portal mein ud gaya!',
    },
    clueText: {
      en: 'Tap Left/Right to weave 3 lanes and Space/Jump over red hurdles! Before the glowing FINISH arch, dodge LEFT to avoid the spikes behind the cardboard prop. Bait one lane then cut clear during Beat 3 red stamp telegraphs!',
      hinglish: 'Left/Right dabaa ke 3 lanes badal aur laal hurdles ke upar Space se kood! FINISH gate ke paas LEFT lane mein kat jaa taaki spikes se bache, aur Beat 3 mein red stamp warning pe side hat!',
    },
  }),
  origami_overmind: Object.freeze({
    name: { en: 'THE 3D OVERMIND', hinglish: '3D Baap Ka Kalesh' },
    clearTitle: { en: 'FINAL PROOF OF KALESH — ALL 45 CHAMBERS SURVIVED!', hinglish: 'FINAL PROOF OF KALESH — SAARE 45 LEVELS PAAR!' },
    narratorIntro: {
      en: 'Dodging its stamp is only half the trick—climb it to strike the eye!',
      hinglish: 'Stamp se bachna kaafi nahi—uske upar chadh ke aankh phod!',
    },
    narratorShame: {
      en: 'Stamped out of existence by 3D paperwork.',
      hinglish: '3D kagazi stamp ke neeche papad ban gaya.',
    },
    narratorZeroDeath: {
      en: 'Climbed the stamp, spun behind the shield, broke the final prediction, and left in 2D.',
      hinglish: 'Stamp pe chadha, shield ke peeche ghuma, aakhri prediction todi, aur seedha 2D mein jeet gaya!',
    },
    clueText: {
      en: 'Hit 1: Z-shift [S/▼/⇄ 3D] off the red stamp shadow, then hop ONTO the stuck stamp to bonk the Eye! Hit 2: Press [Q/E/↻ 90°] to flip behind Front Shield, then climb the yellow side steps! Hit 3: Shift into the green UNCLASSIFIED lane and run up the ramp!',
      hinglish: 'Hit 1: Red stamp shadow se hat ke stuck stamp pe chadh aur aankh phod! Hit 2: [Q/E/↻ 90°] se Shield ke peeche ghumaa aur steps chadh! Hit 3: Green UNCLASSIFIED lane mein jaa ke ramp se Prism tod!',
    },
  }),
});

export class I18nManager {
  constructor() {
    this._lang = this._loadInitialLang();
    this._listeners = new Set();
  }

  _loadInitialLang() {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === LANGS.HINGLISH ? LANGS.HINGLISH : LANGS.EN;
    } catch {
      return LANGS.EN;
    }
  }

  getLang() {
    return this._lang;
  }

  isEnglish() {
    return this._lang === LANGS.EN;
  }

  isHinglish() {
    return this._lang === LANGS.HINGLISH;
  }

  setLang(nextLang) {
    const clean = nextLang === LANGS.HINGLISH ? LANGS.HINGLISH : LANGS.EN;
    const changed = clean !== this._lang;
    this._lang = clean;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, clean);
    } catch {
      // Ignore storage denial in restricted contexts
    }
    if (changed) {
      for (const fn of this._listeners) {
        try {
          fn(clean);
        } catch {}
      }
    }
    return this._lang;
  }

  toggleLang() {
    return this.setLang(this._lang === LANGS.EN ? LANGS.HINGLISH : LANGS.EN);
  }

  onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  pick(enText, hinglishText) {
    return this._lang === LANGS.HINGLISH ? hinglishText : enText;
  }

  t(key, vars = null) {
    const entry = UI_STRINGS[key];
    let raw = entry ? entry[this._lang] ?? entry.en : String(key || '');
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        raw = raw.replaceAll(`{${k}}`, String(v));
      }
    }
    return raw;
  }

  getRankTitle(tierIndex = 0) {
    const table = RANK_TITLES[this._lang] || RANK_TITLES.en;
    const idx = Math.max(0, Math.min(table.length - 1, tierIndex | 0));
    return table[idx];
  }

  getLevelField(slug, field, fallback = '') {
    const loc = LEVEL_LOCALE[slug];
    const entry = loc?.[field];
    if (!entry) return fallback;
    return entry[this._lang] ?? entry.en ?? fallback;
  }
}

export const i18n = new I18nManager();
