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
    en: 'Personal report cards, 3-Act chaos gauntlets & the OVERMIND.AI boss.',
    hinglish: 'Tera Report Card, 3-Act chaos gauntlets aur BAAP.AI ka aakhri boss fight.',
  },
  drawer_s3_badge: { en: 'LVL 31–{last} LIVE', hinglish: 'LVL 31–{last} LIVE' },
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
  banner_enter_ch2: { en: 'ENTER CHAPTER 2 →', hinglish: 'ENTER CHAPTER 2 →' },
  banner_replay: { en: 'Replay', hinglish: 'Replay' },
  banner_next: { en: 'NEXT →', hinglish: 'NEXT →' },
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
  sarkari_server: Object.freeze({
    name: { en: '404: PATIENCE NOT FOUND', hinglish: 'Lunch Ke Baad Aana' },
    clearTitle: { en: 'LVL 32 CLEARED — FILE APPROVED!', hinglish: 'LVL 32 CLEARED — FILE PASS HO GAYI!' },
    narratorIntro: {
      en: 'Counter 1 is closed. Please queue cleanly.',
      hinglish: 'Counter 1 band hai. Line mein lag jaa, beta.',
    },
    narratorShame: {
      en: 'Queued through lag, server timeouts, and a 2-5 PM lunch break just to get trolled.',
      hinglish: 'Itni der line mein khada reh ke bhi lunch break pe atka raha.',
    },
    narratorZeroDeath: {
      en: 'Zero deaths at the government office?! Impossible bribe suspected.',
      hinglish: 'Sarkari daftar mein bina mare kaam nikalwa liya? Setting hai kya?',
    },
    clueText: {
      en: 'Act 1: Jump laggy swaps cleanly to Counter 2. Act 2: Ignore the fake sliding green checkpoint and tap PAY on the electricity bill HUD before crossing. Act 3: Ride the 3-whistle steam lift, then ride the falling LUNCH BREAK sign into the back door.',
      hinglish: 'Act 1: Counter 2 tak kood ke jaa. Act 2: Nakli sliding checkpoint chhod aur upar PAY button dabaa ke bijli bill bhar. Act 3: 3-seeti steam lift se upar jaa, phir girte LUNCH BREAK board pe chadh ke pichhle darwaze se nikal!',
    },
  }),
  log_kya_kahenge: Object.freeze({
    name: { en: 'NEIGHBORHOOD WATCH', hinglish: 'Sharma Ji Ka CCTV' },
    clearTitle: { en: 'LVL 33 CLEARED — GOSSIP SURVIVED!', hinglish: 'LVL 33 CLEARED — MOHALLE SE BACH NIKLA!' },
    narratorIntro: {
      en: 'Smile! Four neighbors are already filming your jumps.',
      hinglish: 'Muskuraiye! Chaar padosi khidki se dekh rahe hain.',
    },
    narratorShame: {
      en: 'Three neighborhood reports and a flying slipper ended your reputation.',
      hinglish: 'Teen gossip reports ke baad seedha flying chappal aayi.',
    },
    narratorZeroDeath: {
      en: 'Not a single neighbor caught you slipping. Legendary stealth.',
      hinglish: 'Sharma ji ko kuch kehne ka mauka hi nahi diya!',
    },
    clueText: {
      en: 'Act 1: Freeze when the window eye turns RED (3 jumps while watched = slipper). Act 2: Follow glowing red hazard outlines during the power cut; skip the whispering fake exit. Act 3: Tap DECLINE on Mom\'s incoming call, pause cleanly for 3s inverted controls on safe ground, then cross the crumbling balcony.',
      hinglish: 'Act 1: Jab khidki ki aankh LAAL ho toh ruk jaa (3 baar kooda toh chappal!). Act 2: Power cut mein laal glow dekh ke chal, nakli door chhod. Act 3: Mummy ka call DECLINE dabaa, safe jagah ruk ke ulte controls khatam hone de, phir nikal!',
    },
  }),
  flash_sale_scam: Object.freeze({
    name: { en: 'TERMS & CONDITIONS APPLY', hinglish: 'Sabse Bada Mega Sale' },
    clearTitle: { en: 'LVL 34 CLEARED — NO-COST EMI PAID!', hinglish: 'LVL 34 CLEARED — SALE SCAM PASS!' },
    narratorIntro: {
      en: '50% OFF Gravity! Hurry before terms apply.',
      hinglish: 'Gravity pe 50% OFF! Jaldi le le, offer khatam hone wala hai.',
    },
    narratorShame: {
      en: 'Bought the 1% battery charger and fell for the fake trophy credits.',
      hinglish: 'Sasta offer aur fake trophy ke chakkar mein phir gir gaya.',
    },
    narratorZeroDeath: {
      en: 'Read every single asterisk in the fine print and still cleared it cleanly!',
      hinglish: 'Saare Terms & Conditions padh ke Mega Sale jeet gaya!',
    },
    clueText: {
      en: 'Act 1: Cross in 50% low gravity; when 3-2-1 SALE ENDED hits, land squarely on the narrow EMI PAID ledge. Act 2: Skip the green CHARGER PICKUP (it speeds saws to 160%). Act 3: Grab the fake Golden Trophy, then climb up the falling credits blocks into the real exit above.',
      hinglish: 'Act 1: Half-gravity mein aage kood aur 3-2-1 offer khatam hone par EMI PAID ledge pe utar. Act 2: Green CHARGER mat chhoo warna saws 160% tez ho jaayenge. Act 3: Fake Trophy leke girte credits blocks pe chadh aur upar wale real Exit mein ghus!',
    },
  }),
  director_cut: Object.freeze({
    name: { en: "THE DIRECTOR'S CUT", hinglish: 'Cinema Ka Asli Kalesh' },
    clearTitle: { en: 'LVL 35 CLEARED — FINAL CUT APPROVED!', hinglish: 'LVL 35 CLEARED — BLOCKBUSTER CLEAR!' },
    narratorIntro: {
      en: 'Silence on set! Mind the 2.39:1 ceiling blades.',
      hinglish: 'Silence on set! Cinema bars ke spikes se sar bacha.',
    },
    narratorShame: {
      en: 'Cut on the first take. The studio wants another retake.',
      hinglish: 'Director ne pehle hi take mein CUT bol diya.',
    },
    narratorZeroDeath: {
      en: 'One-take wonder! Even the angry director dropped the megaphone.',
      hinglish: 'Ek hi take mein blockbuster! Director khud shocked hai.',
    },
    clueText: {
      en: 'Act 1: Use tap-jumps (short hops) under the cinema letterbox ceiling spikes. Act 2: Wait out the 1.0s telegraph when SAFE and SPIKE signs swap at the clapperboard. Act 3: Ride the steam-vent clapperboards, then wait 3s for the final RETAKE ghost-path hazard to fade before stepping through the exit.',
      hinglish: 'Act 1: Cinema bars ke niche chhote tap-jumps maar. Act 2: Clapperboard pe CUT aate hi SAFE/SPIKE swap ka 1s wait kar. Act 3: Steam lift cross karke RETAKE wale 3s ghost hazard ko hatne de, phir seedha Exit!',
    },
  }),
  baap_boss_finale: Object.freeze({
    name: { en: 'FINAL EXAM: OVERMIND', hinglish: 'Aakhri Pariksha: BAAP.AI' },
    clearTitle: { en: 'LVL 36 CLEARED — OVERMIND DEFEATED!', hinglish: 'LVL 36 CLEARED — BAAP.AI FAIL HO GAYA!' },
    narratorIntro: {
      en: 'Final Exam begins now. All your habits belong to me.',
      hinglish: 'Aakhri pariksha shuru. Teri har aadat ab mera hathiyar hai.',
    },
    narratorShame: {
      en: 'Promised extra credit, hit Pause, and walked straight into a BSOD trap.',
      hinglish: 'Boss ki baaton mein aake Pause dabaya aur BSOD mein phans gaya.',
    },
    narratorZeroDeath: {
      en: 'Defeated OVERMIND.AI with zero deaths! Chapter 3 Boss Conquered!',
      hinglish: 'BAAP.AI ko bina ek baar mare hara diya! Asli KALESH Legend!',
    },
    clueText: {
      en: 'Phase 1: Dodge archetype attacks and jump on top of floating SUBMIT BUG REPORT buttons to crack the CRT boss. Phase 2: Survive the Load Shedding -> Half Gravity -> Electricity Bill (tap PAY!) medley. Phase 3: Escape the collapsing BSOD floor and do NOT trust the boss telling you to hit Pause before entering the unlocked exit.',
      hinglish: 'Phase 1: Boss ke attacks se bach aur SUBMIT BUG REPORT buttons pe kood ke HP kam kar. Phase 2: Power cut, Half Gravity, aur Bijli Bill (PAY dabaa!) paar kar. Phase 3: BSOD floor collapse se bhaag aur boss ke Pause bolne par mat ruk — seedha real Exit mein jaa!',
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
