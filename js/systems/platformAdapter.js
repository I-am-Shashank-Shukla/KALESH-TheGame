/**
 * Zero-dependency Web Portal Monetization & Lifecycle SDK Adapter.
 * Automatically detects Poki (`window.PokiSDK`), CrazyGames (`window.CrazyGames.SDK`),
 * or defaults cleanly to `standalone` web deployment with zero blocking delays.
 */

export const PLATFORMS = Object.freeze({
  STANDALONE: 'standalone',
  POKI: 'poki',
  CRAZYGAMES: 'crazygames',
});

const DEFAULT_INTERSTITIAL_COOLDOWN_MS = 90000;

export class PlatformAdapter {
  constructor() {
    this.platform = this.detectPlatform();
    this.initialized = false;
    this.gameplayActive = false;
    this.adPaused = false;
    this.happyTimeCount = 0;
    this.interstitialAttempts = 0;
    this.rewardedAttempts = 0;
    this._lastInterstitialAt = -Infinity;
    this._adHandlers = { onAdStarted: null, onAdFinished: null };
    this._settingsChangeHandler = null;
    this._wasPlayingBeforeAd = false;
    this._nowFn = () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0;
  }

  setAdHandlers({ onAdStarted = null, onAdFinished = null } = {}) {
    this._adHandlers = {
      onAdStarted: typeof onAdStarted === 'function' ? onAdStarted : null,
      onAdFinished: typeof onAdFinished === 'function' ? onAdFinished : null,
    };
  }

  setSettingsChangeHandler(fn) {
    this._settingsChangeHandler = typeof fn === 'function' ? fn : null;
  }

  shouldMuteAudio(win = typeof window !== 'undefined' ? window : null) {
    if (this.platform !== PLATFORMS.CRAZYGAMES) {
      return false;
    }
    try {
      const sdkGame = win?.CrazyGames?.SDK?.game;
      const settings =
        sdkGame?.settings ||
        (typeof sdkGame?.getSettings === 'function' ? sdkGame.getSettings() : null);
      return settings?.muteAudio === true;
    } catch {
      return false;
    }
  }

  isPortalRestricted() {
    return this.platform !== PLATFORMS.STANDALONE;
  }

  isAdPaused() {
    return Boolean(this.adPaused);
  }

  handleAdStarted() {
    if (this.adPaused) return;
    this._wasPlayingBeforeAd = this.gameplayActive;
    if (this.gameplayActive) this.gameplayStop();
    this.adPaused = true;
    try {
      this._adHandlers.onAdStarted?.();
    } catch {}
  }

  handleAdFinished() {
    if (!this.adPaused) return;
    this.adPaused = false;
    try {
      this._adHandlers.onAdFinished?.();
    } catch {}
    if (this._wasPlayingBeforeAd) {
      this._wasPlayingBeforeAd = false;
      this.gameplayStart();
    }
  }

  detectPlatform(win = typeof window !== 'undefined' ? window : null) {
    try {
      const search = win?.location?.search || '';
      const params = new URLSearchParams(search);
      const forced = String(params.get('platform') || '').trim().toLowerCase();
      if (forced === PLATFORMS.CRAZYGAMES) return PLATFORMS.CRAZYGAMES;
      if (forced === PLATFORMS.POKI) return PLATFORMS.POKI;
      if (forced === PLATFORMS.STANDALONE) return PLATFORMS.STANDALONE;
    } catch {}
    if (win?.CrazyGames?.SDK) return PLATFORMS.CRAZYGAMES;
    if (win?.PokiSDK) return PLATFORMS.POKI;
    try {
      const host = String(win?.location?.hostname || '').toLowerCase();
      if (host.endsWith('crazygames.com') || host.endsWith('crazygames.io')) {
        return PLATFORMS.CRAZYGAMES;
      }
      if (host.endsWith('poki.com') || host.endsWith('poki-gdn.com')) {
        return PLATFORMS.POKI;
      }
    } catch {}
    return PLATFORMS.STANDALONE;
  }

  _tryLoadCrazyGamesScript(win) {
    try {
      const host = String(win?.location?.hostname || '').toLowerCase();
      const onRealCgHost = host.endsWith('crazygames.com') || host.endsWith('crazygames.io');
      if (!onRealCgHost || win?.CrazyGames?.SDK || typeof document === 'undefined') {
        return Promise.resolve(false);
      }
      return new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
        s.async = true;
        s.onload = () => resolve(true);
        s.onerror = () => resolve(false);
        document.head?.appendChild(s);
      });
    } catch {
      return Promise.resolve(false);
    }
  }

  async init(win = typeof window !== 'undefined' ? window : null) {
    this.platform = this.detectPlatform(win);
    try {
      if (this.platform === PLATFORMS.CRAZYGAMES && !win?.CrazyGames?.SDK) {
        await this._tryLoadCrazyGamesScript(win);
      }
      if (this.platform === PLATFORMS.POKI && typeof win?.PokiSDK?.init === 'function') {
        await win.PokiSDK.init();
      } else if (
        this.platform === PLATFORMS.CRAZYGAMES &&
        typeof win?.CrazyGames?.SDK?.init === 'function'
      ) {
        await win.CrazyGames.SDK.init();
        if (typeof win?.CrazyGames?.SDK?.game?.addSettingsChangeListener === 'function') {
          win.CrazyGames.SDK.game.addSettingsChangeListener((newSettings) => {
            try {
              this._settingsChangeHandler?.(newSettings);
            } catch {}
          });
        }
      }
    } catch {
      // Never block boot if offline or an ad-blocker disables external portal SDKs
    }
    this.initialized = true;
    return this.platform;
  }

  gameplayStart() {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      if (this.platform === PLATFORMS.POKI) {
        window.PokiSDK?.gameplayStart?.();
      } else if (this.platform === PLATFORMS.CRAZYGAMES) {
        window.CrazyGames?.SDK?.game?.gameplayStart?.();
      }
    } catch {
      // Ignore portal SDK errors cleanly
    }
  }

  gameplayStop() {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      if (this.platform === PLATFORMS.POKI) {
        window.PokiSDK?.gameplayStop?.();
      } else if (this.platform === PLATFORMS.CRAZYGAMES) {
        window.CrazyGames?.SDK?.game?.gameplayStop?.();
      }
    } catch {
      // Ignore portal SDK errors cleanly
    }
  }

  happyTime(intensity = 0.75) {
    this.happyTimeCount += 1;
    try {
      if (this.platform === PLATFORMS.POKI) {
        window.PokiSDK?.happyTime?.(intensity);
      } else if (this.platform === PLATFORMS.CRAZYGAMES) {
        window.CrazyGames?.SDK?.game?.happytime?.();
      }
    } catch {
      // Ignore portal SDK errors cleanly
    }
  }

  async showInterstitial({
    cooldownMs = DEFAULT_INTERSTITIAL_COOLDOWN_MS,
    isBot = false,
    onPause = null,
    onResume = null,
  } = {}) {
    this.interstitialAttempts += 1;
    if (isBot || this.platform === PLATFORMS.STANDALONE) {
      return { shown: false, platform: this.platform, reason: 'skipped' };
    }

    const now = this._nowFn();
    if (now - this._lastInterstitialAt < cooldownMs) {
      return { shown: false, platform: this.platform, reason: 'cooldown' };
    }

    let shown = false;
    this.handleAdStarted();
    onPause?.();
    try {
      if (
        this.platform === PLATFORMS.POKI &&
        typeof window.PokiSDK?.commercialBreak === 'function'
      ) {
        await window.PokiSDK.commercialBreak();
        shown = true;
      } else if (
        this.platform === PLATFORMS.CRAZYGAMES &&
        typeof window.CrazyGames?.SDK?.ad?.requestAd === 'function'
      ) {
        await window.CrazyGames.SDK.ad.requestAd('midgame', {
          adStarted: () => this.handleAdStarted(),
          adFinished: () => this.handleAdFinished(),
          adError: () => this.handleAdFinished(),
        });
        shown = true;
      }
      if (shown) {
        this._lastInterstitialAt = this._nowFn();
      }
    } catch {
      shown = false;
    } finally {
      this.handleAdFinished();
      onResume?.();
    }

    return { shown, platform: this.platform };
  }

  async showRewarded(onReward, { isBot = false, onPause = null, onResume = null } = {}) {
    this.rewardedAttempts += 1;
    if (isBot || this.platform === PLATFORMS.STANDALONE) {
      return { rewarded: false, platform: this.platform, reason: 'standalone_or_bot' };
    }

    let rewarded = false;
    this.handleAdStarted();
    onPause?.();
    try {
      if (
        this.platform === PLATFORMS.POKI &&
        typeof window.PokiSDK?.rewardedBreak === 'function'
      ) {
        rewarded = Boolean(await window.PokiSDK.rewardedBreak());
      } else if (
        this.platform === PLATFORMS.CRAZYGAMES &&
        typeof window.CrazyGames?.SDK?.ad?.requestAd === 'function'
      ) {
        await window.CrazyGames.SDK.ad.requestAd('rewarded', {
          adStarted: () => this.handleAdStarted(),
          adFinished: () => {
            rewarded = true;
            this.handleAdFinished();
          },
          adError: () => {
            rewarded = false;
            this.handleAdFinished();
          },
        });
        rewarded = true;
      }
      if (rewarded && typeof onReward === 'function') {
        onReward();
      }
    } catch {
      rewarded = false;
    } finally {
      this.handleAdFinished();
      onResume?.();
    }

    return { rewarded, platform: this.platform };
  }

  getState() {
    return {
      platform: this.platform,
      initialized: this.initialized,
      gameplayActive: this.gameplayActive,
      adPaused: this.adPaused,
      happyTimeCount: this.happyTimeCount,
      interstitialAttempts: this.interstitialAttempts,
      rewardedAttempts: this.rewardedAttempts,
    };
  }
}

export const platformAdapter = new PlatformAdapter();
