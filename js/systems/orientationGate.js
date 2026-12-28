/**
 * Hard Mobile Landscape Orientation Gate + Smart Auto-Rotate/Fullscreen Attempt.
 * Blocks game start and freezes mid-level simulation whenever a mobile touch device
 * is held in Portrait, then grants a brief "READY!" grace freeze upon returning to Landscape.
 *
 * Strictly zero Math.random(), zero Date.now(), zero desktop lockouts.
 */

const PREGAME_ROASTS = Object.freeze({
  en: Object.freeze([
    'Playing vertical? What is this, Reels? Rotate your phone.',
    'This game refuses to start sideways. Twist it.',
    'Turn it sideways, hero. Gravity needs room to embarrass you.',
  ]),
  hinglish: Object.freeze([
    'Seedha pakad ke Reels dekh raha hai kya? Phone ghuma.',
    'Jab tak phone tedha nahi hoga, game start nahi hoga.',
    'Reels band kar, phone tedha kar — kalesh landscape mein hoga.',
  ]),
});

const MIDGAME_ROASTS = Object.freeze({
  en: Object.freeze([
    'Paused. Did you drop your phone or rage-twist it?',
    'Wait... why did you rotate mid-jump? Flip back to resume!',
    'Hold steady! Flip sideways to continue.',
  ]),
  hinglish: Object.freeze([
    'Ruk gaya! Gusse mein phone ghumaya kya?',
    'Arre koodte-koodte phone kaun ghumata hai? Tedha kar wapas!',
    'Ruk ja bhai, seedha dekhna band kar — wapas landscape kar!',
  ]),
});

export function isMobileTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const hoverNone = Boolean(window.matchMedia?.('(hover: none)')?.matches);
  const maxTp = Number(navigator?.maxTouchPoints) || 0;
  const minScreen = Math.min(window.screen?.width || 9999, window.screen?.height || 9999);
  const minVw = Math.min(window.innerWidth || 9999, window.innerHeight || 9999);
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator?.userAgent || ''
  );

  if (coarse && (hoverNone || mobileUa || minScreen <= 900 || minVw <= 900)) {
    return true;
  }
  if (maxTp > 0 && (mobileUa || (minScreen <= 900 && hoverNone))) {
    return true;
  }
  return false;
}

export function isPortraitViewport() {
  if (typeof window === 'undefined') return false;
  const iw = window.innerWidth || document.documentElement?.clientWidth || 1280;
  const ih = window.innerHeight || document.documentElement?.clientHeight || 720;
  const vv = window.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0) {
    return vv.height > vv.width || ih > iw;
  }
  return ih > iw;
}

export class OrientationGate {
  constructor({ i18n, audio = null, onLockChange = null, onGraceComplete = null } = {}) {
    this.i18n = i18n;
    this.audio = audio;
    this.onLockChange = typeof onLockChange === 'function' ? onLockChange : null;
    this.onGraceComplete = typeof onGraceComplete === 'function' ? onGraceComplete : null;

    this.rootEl = document.getElementById('portrait-gate');
    this.stampEl = document.getElementById('gate-stamp');
    this.roastTagEl = document.getElementById('gate-roast-tag');
    this.roastTextEl = document.getElementById('gate-roast-text');
    this.fullscreenBtn = document.getElementById('btn-gate-fullscreen');
    this.helperTextEl = document.getElementById('gate-helper-text');
    this.langBtn = document.getElementById('btn-gate-lang');
    this.gracePillEl = document.getElementById('resume-grace-pill');
    this.graceTitleEl = document.getElementById('resume-grace-title');

    this._blocked = false;
    this._wasInGameplay = false;
    this._lockFailed = false;
    this._roastCounter = 0;
    this._roastIndex = 0;
    this._graceFramesLeft = 0;
    this._tryingLock = false;

    this._bindEvents();
    this.applyLocale();
    this.sync({ isPlaying: false, initial: true });
  }

  get isPortraitBlocked() {
    return this._blocked;
  }

  get isGraceActive() {
    return this._graceFramesLeft > 0;
  }

  get isPausedByGate() {
    return this._blocked || this._graceFramesLeft > 0;
  }

  getState() {
    return {
      isPortraitBlocked: this._blocked,
      isGraceActive: this.isGraceActive,
      graceFramesLeft: this._graceFramesLeft,
      wasInGameplay: this._wasInGameplay,
      lockFailed: this._lockFailed,
      isMobileTouch: isMobileTouchDevice(),
      isPortrait: isPortraitViewport(),
    };
  }

  _bindEvents() {
    if (this.fullscreenBtn) {
      this.fullscreenBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void this.tryFlipAndFullscreen();
      });
    }
    if (this.langBtn) {
      this.langBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.audio?.unlock?.();
        this.audio?.play?.('click');
        this.i18n?.toggleLang?.();
        this.applyLocale();
      });
    }
  }

  async tryFlipAndFullscreen() {
    if (this._tryingLock) return false;
    this._tryingLock = true;
    this.audio?.unlock?.();
    this.audio?.play?.('click');

    let succeeded = false;
    try {
      const docEl = document.documentElement;
      const reqFs =
        docEl?.requestFullscreen ||
        docEl?.webkitRequestFullscreen ||
        docEl?.msRequestFullscreen;
      if (typeof reqFs === 'function' && !document.fullscreenElement) {
        try {
          await reqFs.call(docEl);
        } catch {
          // Some iOS / in-app browsers disallow fullscreen cleanly without throwing fatal errors
        }
      }

      if (window.screen?.orientation && typeof window.screen.orientation.lock === 'function') {
        try {
          await window.screen.orientation.lock('landscape');
          succeeded = true;
        } catch {
          succeeded = false;
        }
      }
    } finally {
      this._tryingLock = false;
    }

    // Re-evaluate immediately; if OS rotation lock kept viewport portrait, show fallback helper copy
    this.sync({ isPlaying: this._wasInGameplay });
    if (!succeeded || this._blocked) {
      this._lockFailed = true;
      this.applyLocale();
      this.rootEl?.classList.remove('is-shaking');
      void this.rootEl?.offsetWidth;
      this.rootEl?.classList.add('is-shaking');
      return false;
    }
    return true;
  }

  sync({ isPlaying = false, initial = false } = {}) {
    const mobile = isMobileTouchDevice();
    const portrait = isPortraitViewport();
    const nextBlocked = Boolean(mobile && portrait);
    const prevBlocked = this._blocked;

    this._blocked = nextBlocked;
    document.body.classList.toggle('is-portrait-blocked', nextBlocked);

    if (nextBlocked) {
      if (!prevBlocked) {
        this._wasInGameplay = Boolean(isPlaying);
        this._lockFailed = false;
        this._graceFramesLeft = 0;
        this._roastCounter += 1;
        this._roastIndex = this._roastCounter;
      } else if (isPlaying) {
        this._wasInGameplay = true;
      }
    } else if (prevBlocked) {
      const resumeWithGrace = Boolean(this._wasInGameplay || isPlaying);
      this._lockFailed = false;
      if (resumeWithGrace) {
        this._graceFramesLeft = 24; // ~400ms calm "READY!" safety buffer on rotation return
      } else {
        this._graceFramesLeft = 0;
      }
      this._wasInGameplay = false;
    } else if (initial) {
      this._graceFramesLeft = 0;
    }

    if (this.rootEl) {
      this.rootEl.classList.toggle('hidden', !nextBlocked);
      this.rootEl.setAttribute('aria-hidden', String(!nextBlocked));
    }

    this._syncGraceUi();
    this.applyLocale();

    if (prevBlocked !== nextBlocked) {
      this.onLockChange?.(nextBlocked, this.getState());
    }
    return nextBlocked;
  }

  stepGraceFrame() {
    if (this._blocked || this._graceFramesLeft <= 0) return false;
    this._graceFramesLeft -= 1;
    this._syncGraceUi();
    if (this._graceFramesLeft === 0) {
      this.onGraceComplete?.();
    }
    return true;
  }

  clearGrace() {
    this._graceFramesLeft = 0;
    this._syncGraceUi();
  }

  _syncGraceUi() {
    const show = !this._blocked && this._graceFramesLeft > 0;
    if (this.gracePillEl) {
      this.gracePillEl.classList.toggle('hidden', !show);
    }
    if (this.graceTitleEl && show) {
      this.graceTitleEl.textContent = this.i18n?.isHinglish?.() ? 'TAYYAR! 💪' : 'READY!';
    }
  }

  applyLocale() {
    const hi = Boolean(this.i18n?.isHinglish?.());
    if (this.langBtn) {
      for (const span of this.langBtn.querySelectorAll('.lang-opt')) {
        const langAttr = span.dataset.lang;
        span.classList.toggle('is-active', hi ? langAttr === 'hinglish' : langAttr === 'en');
      }
    }
    if (this.stampEl) {
      this.stampEl.textContent = hi ? 'PHONE TEDHA KAR BHAI' : 'TURN PHONE SIDEWAYS';
    }
    if (this.roastTagEl) {
      this.roastTagEl.textContent = hi ? 'BAAP.AI' : 'OVERMIND.AI';
    }
    if (this.roastTextEl) {
      const pool = this._wasInGameplay
        ? (hi ? MIDGAME_ROASTS.hinglish : MIDGAME_ROASTS.en)
        : (hi ? PREGAME_ROASTS.hinglish : PREGAME_ROASTS.en);
      this.roastTextEl.textContent = pool[this._roastIndex % pool.length];
    }
    if (this.fullscreenBtn) {
      this.fullscreenBtn.textContent = hi ? '⛶ FULLSCREEN + GHUMA' : '⛶ FLIP & GO FULLSCREEN';
    }
    if (this.helperTextEl) {
      if (this._lockFailed) {
        this.helperTextEl.textContent = hi
          ? 'Tera phone ka Auto-Rotate band hai bhai. Upar se ON karke phone tedha kar!'
          : "Your phone's Portrait Lock is stubborn. Unlock Auto-Rotate & turn it sideways!";
        this.helperTextEl.classList.add('is-warning');
      } else {
        this.helperTextEl.textContent = hi
          ? 'Landscape mein 100% screen aur aasaan controls milenge.'
          : 'Landscape gives full-width Paper-Ink view & crisp arcade controls.';
        this.helperTextEl.classList.remove('is-warning');
      }
    }
    this._syncGraceUi();
  }
}
