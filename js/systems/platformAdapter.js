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
    this.platform = PLATFORMS.STANDALONE;
    this.initialized = false;
    this.gameplayActive = false;
    this.happyTimeCount = 0;
    this.interstitialAttempts = 0;
    this.rewardedAttempts = 0;
    this._lastInterstitialAt = -Infinity;
    this._nowFn = () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0;
  }

  detectPlatform(win = typeof window !== 'undefined' ? window : null) {
    if (win?.PokiSDK) return PLATFORMS.POKI;
    if (win?.CrazyGames?.SDK) return PLATFORMS.CRAZYGAMES;
    return PLATFORMS.STANDALONE;
  }

  async init(win = typeof window !== 'undefined' ? window : null) {
    this.platform = this.detectPlatform(win);
    try {
      if (this.platform === PLATFORMS.POKI && typeof win.PokiSDK.init === 'function') {
        await win.PokiSDK.init();
      } else if (
        this.platform === PLATFORMS.CRAZYGAMES &&
        typeof win.CrazyGames.SDK.init === 'function'
      ) {
        await win.CrazyGames.SDK.init();
      }
    } catch {
      // Never block boot if an ad-blocker disables external portal SDKs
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

    const wasPlaying = this.gameplayActive;
    if (wasPlaying) this.gameplayStop();
    onPause?.();

    let shown = false;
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
        await window.CrazyGames.SDK.ad.requestAd('midgame');
        shown = true;
      }
      if (shown) {
        this._lastInterstitialAt = this._nowFn();
      }
    } catch {
      shown = false;
    } finally {
      onResume?.();
      if (wasPlaying) this.gameplayStart();
    }

    return { shown, platform: this.platform };
  }

  async showRewarded(onReward, { isBot = false, onPause = null, onResume = null } = {}) {
    this.rewardedAttempts += 1;
    if (isBot || this.platform === PLATFORMS.STANDALONE) {
      return { rewarded: false, platform: this.platform, reason: 'standalone_or_bot' };
    }

    const wasPlaying = this.gameplayActive;
    if (wasPlaying) this.gameplayStop();
    onPause?.();

    let rewarded = false;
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
        await window.CrazyGames.SDK.ad.requestAd('rewarded');
        rewarded = true;
      }
      if (rewarded && typeof onReward === 'function') {
        onReward();
      }
    } catch {
      rewarded = false;
    } finally {
      onResume?.();
      if (wasPlaying) this.gameplayStart();
    }

    return { rewarded, platform: this.platform };
  }

  getState() {
    return {
      platform: this.platform,
      initialized: this.initialized,
      gameplayActive: this.gameplayActive,
      happyTimeCount: this.happyTimeCount,
      interstitialAttempts: this.interstitialAttempts,
      rewardedAttempts: this.rewardedAttempts,
    };
  }
}

export const platformAdapter = new PlatformAdapter();
