import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './config.js';
import { BUILT_LEVEL_COUNT } from './levels/levelManager.js';
import { generateDailyGauntlet, formatDailyDuration, buildDailyCardText, getUtcDateKey } from './systems/dailyKalesh.js';
import { i18n } from './systems/i18n.js';
import { shareCard } from './systems/shareCard.js';
import { telemetry } from './systems/telemetry.js';
import {
  buildRoastShareText,
  getDailyRecord,
  loadSettings,
  persistSettings,
  resetSaveData,
  summarizeProgress,
} from './storage.js';

const MENU_TICKER_KEYS = Object.freeze(['ticker_1', 'ticker_2', 'ticker_3', 'ticker_4']);

const SEASON2_TEASERS = Object.freeze([
  'ID Scan Protocol',
  'Jump On Installments',
  'Budget Depleted',
  'The Door Snap-Back',
  'Get Glasses Already',
  'Just Quit',
  'Signal Lost',
  'Color Chaos',
  'Breaking News',
  'Lying Narrator',
  'Tea Break',
  'Copycat Detector',
  'Rogue Cursor',
  'Fortune Parrot',
  'Play The Troll',
]);

const SEASON3_TEASERS = Object.freeze([
  'Your Report Card',
  'Saved. (Probably.)',
  'The Last Step Was A Lie',
  'Eye Exam',
  'The Margin',
  'The Carbon Copy',
  'Stolen: Jump',
  'Time Moves When You Do',
  'The Eraser',
  'Burn the HUD',
  'Your Shadow Has a Job',
  "WAIT... IT'S 3D?!",
  'TURN THE PAGE',
  'INTO THE SCREEN',
  'THE 3D OVERMIND',
]);

function getSeason3LockedRoast(idx) {
  return idx % 2 === 0
    ? i18n.pick('All 45 Chapter 3 chambers are now unlocked!', 'Chapter 3 ke saare 45 levels khul chuke hain!')
    : i18n.pick('Clear the previous level first.', 'Pehle pichhla level paar kar le.');
}

export function isMobilePortraitViewport() {
  const w = window.innerWidth || document.documentElement?.clientWidth || 1280;
  const h = window.innerHeight || document.documentElement?.clientHeight || 720;
  return h >= w && w <= 900;
}

export async function tryForceLandscape() {
  return false;
}

export class UIManager {
  constructor({
    audio,
    input = null,
    onSelectLevel,
    onRestart,
    onToggleMute,
    onGoHome = null,
    onFakeSkip = null,
    onPortraitLockChange = null,
    onReplayIntro = null,
    onWatchOriginStory = null,
    onSkipIntro = null,
    onEasyModeTap = null,
    onMenuAiQa = null,
    onStopAiDemo = null,
    onStartDailyKalesh = null,
    onResetAiProfile = null,
    onUiClick = null,
    onSettingsChange = null,
  }) {
    this.audio = audio;
    this.input = input;
    this.onSelectLevel = onSelectLevel;
    this.onRestart = onRestart;
    this.onToggleMute = onToggleMute;
    this.onGoHome = onGoHome;
    this.onFakeSkip = onFakeSkip;
    this.onPortraitLockChange = onPortraitLockChange;
    this.onReplayIntro = onReplayIntro;
    this.onWatchOriginStory = onWatchOriginStory;
    this.onSkipIntro = onSkipIntro;
    this.onEasyModeTap = onEasyModeTap;
    this.onMenuAiQa = onMenuAiQa;
    this.onStopAiDemo = onStopAiDemo;
    this.onStartDailyKalesh = onStartDailyKalesh;
    this.onResetAiProfile = onResetAiProfile;
    this.onUiClick = onUiClick;
    this.onSettingsChange = onSettingsChange;
    this._realDeaths = 0;
    this._deathGlitchLabel = null;

    this.stageRoot = document.getElementById('stage');
    this.stageArea = document.getElementById('stage-area');
    this.stageWrapper = document.getElementById('stage-wrapper');
    this.touchControlsEl = document.getElementById('touch-controls');
    this.btnAction3d = document.getElementById('btn-action-3d');
    this.topHud = document.getElementById('top-hud');
    this.hudRightEl = this.topHud?.querySelector('.hud-right') || null;
    this.btnHome = document.getElementById('btn-home');
    this.brandHomeBtn = document.getElementById('hud-brand-home');
    this.levelCodeEl = document.getElementById('hud-level-code');
    this.chapterPillEl = document.getElementById('hud-chapter-pill');
    this.timerTextEl = document.getElementById('hud-timer-text');
    this.paperWipeEl = document.getElementById('paper-wipe-overlay');
    this.narratorBoxEl = document.getElementById('hud-narrator-box');
    this.narratorTagEl = this.narratorBoxEl?.querySelector('.narrator-tag') || null;
    this.narratorTextEl = document.getElementById('hud-narrator-text');
    this.btnNarratorAiDemo = document.getElementById('btn-narrator-ai-demo');
    this.btnHudMute = document.getElementById('btn-hud-mute');
    this._baseNarratorLine = this.narratorTextEl?.textContent || '';
    this._tickerRevertTimer = null;
    this.deathPillEl = document.getElementById('hud-death-pill');
    this.deathCountEl = document.getElementById('hud-death-count');
    this.bpPillEl = document.getElementById('hud-bp-pill');
    this.bpTextEl = document.getElementById('hud-bp-text');
    this.clueSlotEl = document.getElementById('hud-clue-slot');

    this.btnLevelSelect = document.getElementById('btn-level-select');
    this.btnCloseDrawer = document.getElementById('btn-close-drawer');
    this.btnDrawerBp = document.getElementById('btn-drawer-bp');
    this.btnDrawerShare = document.getElementById('btn-drawer-share');
    this.levelDrawer = document.getElementById('level-drawer');
    this.levelListEl = document.getElementById('level-list');
    this.levelListS2El = document.getElementById('level-list-s2');
    this.levelListS3El = document.getElementById('level-list-s3');
    this.levelPagesViewport = document.getElementById('level-pages-viewport');
    this.tabButtons = [...document.querySelectorAll('.level-tab-btn')];
    this.levelPages = [...document.querySelectorAll('.level-page')];
    this.tabPage1MetaEl = document.getElementById('tab-page-1-meta');
    this.tabPage2MetaEl = document.getElementById('tab-page-2-meta');
    this.tabPage3MetaEl = document.getElementById('tab-page-3-meta');
    this.drawerEyebrowEl = document.getElementById('drawer-eyebrow');
    this.season1StatusPill = document.getElementById('season1-status-pill');
    this.btnNotifyS2 = document.getElementById('btn-notify-s2');

    this.btnRestart = document.getElementById('btn-restart');
    this.btnSettings = document.getElementById('btn-settings');
    this.btnRoastPill = document.getElementById('btn-roast-pill');
    this.roastPopover = document.getElementById('roast-popover');
    this.btnCloseRoast = document.getElementById('btn-close-roast');
    this.popoverCareerDeathsEl = document.getElementById('popover-career-deaths');
    this.popoverRankTitleEl = document.getElementById('popover-rank-title');
    this.btnPopoverBp = document.getElementById('btn-popover-bp');
    this.btnPopoverShare = document.getElementById('btn-popover-share');
    this.btnPopoverLevels = document.getElementById('btn-popover-levels');
    this.settingsModalTitleEl = document.getElementById('settings-modal-title');

    this.trapLayer = document.getElementById('ui-trap-layer');
    this.clueHintEl = document.getElementById('clue-hint-pill');
    this.shameBadge = document.getElementById('shame-badge');
    this.aiDemoBadge = document.getElementById('ai-demo-badge');
    this.btnAiDemoStop = document.getElementById('btn-ai-demo-stop');
    this.deathSharePill = document.getElementById('death-share-pill');
    this.btnFakeSkip = document.getElementById('btn-fake-skip');
    this.btnEasyModeBait = document.getElementById('btn-easy-mode-bait');
    this.rotateHintPill = document.getElementById('rotate-hint-pill');
    this.btnDismissRotateHint = document.getElementById('btn-dismiss-rotate-hint');

    this.clearBanner = document.getElementById('clear-banner');
    this.bannerEyebrow = document.getElementById('banner-eyebrow');
    this.bannerTitle = document.getElementById('banner-title');
    this.bannerStats = document.getElementById('banner-stats');
    this.proofAssistedTagEl = document.getElementById('proof-assisted-tag');
    this.proofLevelTagEl = document.getElementById('proof-level-tag');
    this.proofLabelDeathsEl = document.getElementById('proof-label-deaths');
    this.proofLabelTimeEl = document.getElementById('proof-label-time');
    this.proofLabelBrokenEl = document.getElementById('proof-label-broken');
    this.proofDeathsEl = document.getElementById('proof-deaths');
    this.proofTimeEl = document.getElementById('proof-time');
    this.proofBrokenEl = document.getElementById('proof-broken');
    this.proofVerdictTagEl = document.getElementById('proof-verdict-tag');
    this.proofVerdictTextEl = document.getElementById('proof-verdict-text');
    this.seasonCompleteBox = document.getElementById('season-complete-box');
    this.btnBannerCopyRoast = document.getElementById('btn-banner-copy-roast');
    this.btnBannerBp = document.getElementById('btn-banner-bp');
    this.btnBannerShare = document.getElementById('btn-banner-share');
    this.btnBannerReceipt = document.getElementById('btn-banner-receipt');
    this.btnBannerLevels = document.getElementById('btn-banner-levels');
    this.btnBannerStory = document.getElementById('btn-banner-story');
    this.btnBannerReplay = document.getElementById('btn-banner-replay');
    this.btnBannerNext = document.getElementById('btn-banner-next');

    this.titleScreen = document.getElementById('title-screen');
    this.mainMenuCard = document.getElementById('main-menu-card');
    this.menuTickerEl = document.getElementById('menu-ticker-text');
    this.menuCareerDeathsEl = document.getElementById('menu-career-deaths');
    this.menuRankTitleEl = document.getElementById('menu-rank-title');
    this.btnLangToggle = document.getElementById('btn-lang-toggle');
    this.btnMenuMute = document.getElementById('btn-menu-mute');
    this.btnMenuSettings = document.getElementById('btn-menu-settings');
    this.btnMenuReset = document.getElementById('btn-menu-reset');
    this.btnFakeSkip = document.getElementById('btn-fake-skip');
    this.s1BannerTitleEl = document.getElementById('s1-banner-title');
    this.s2BannerTitleEl = document.getElementById('s2-banner-title');
    this.s2BannerSubEl = document.getElementById('s2-banner-sub');
    this.s2BannerBadgeEl = document.getElementById('s2-banner-badge');
    this.s3BannerTitleEl = document.getElementById('s3-banner-title');
    this.s3BannerSubEl = document.getElementById('s3-banner-sub');
    this.s3BannerBadgeEl = document.getElementById('s3-banner-badge');
    this.s3SlantedStampEl = document.getElementById('s3-slanted-stamp');
    this.faqAboutEl = document.getElementById('faq-about');

    this.settingsModal = document.getElementById('settings-modal');
    this.btnCloseSettings = document.getElementById('btn-close-settings');
    this.ctrlModeBtns = [...document.querySelectorAll('[data-control-mode]')];
    this.btnLeftHanded = document.getElementById('btn-left-handed');
    this.btnReducedMotion = document.getElementById('btn-reduced-motion');
    this.resetAiLabelEl = document.getElementById('reset-ai-label');
    this.resetAiSubEl = document.getElementById('reset-ai-sub');
    this.btnResetAiProfile = document.getElementById('btn-reset-ai-profile');

    this.receiptModal = document.getElementById('receipt-modal');
    this.btnCloseReceipt = document.getElementById('btn-close-receipt');
    this.btnReceiptDone = document.getElementById('btn-receipt-done');
    this.receiptPreviewImg = document.getElementById('receipt-preview-img');
    this.btnDownloadReceiptLink = document.getElementById('btn-download-receipt-link');

    this.settings = loadSettings();
    this._layoutState = { mode: 'desktop', showTouch: false, stageWidth: 960, stageHeight: 540 };
    this.btnStartGame = document.getElementById('btn-start-game');
    this.btnMenuDaily = document.getElementById('btn-menu-daily');
    this.menuDailyMetaEl = document.getElementById('menu-daily-meta');
    this.btnMenuLevels = document.getElementById('btn-menu-levels');
    this.btnMenuShare = document.getElementById('btn-menu-share');
    this.btnMenuIntro = document.getElementById('btn-menu-intro');
    this.btnEasyMode = document.getElementById('btn-easy-mode');
    this.easyModeLabelEl = document.getElementById('easy-mode-label');
    this.btnMenuAiQa = document.getElementById('btn-menu-ai-qa');
    this.btnReportBug = document.getElementById('btn-report-bug');

    this.btnSkipMeme = document.getElementById('btn-skip-meme');
    this.btnIntroSkip = document.getElementById('btn-intro-skip');
    this.skipKeyTagEl = document.getElementById('skip-key-tag');
    this.toastEl = document.getElementById('kalesh-toast');
    this.inkFlashEl = document.getElementById('ink-flash-overlay');
    this._inkFlashTimer = null;
    this._lastUiClickAt = 0;

    this.portraitLockOverlay = null;
    this._portraitLocked = false;

    this._onTitleStart = null;
    this._onSkipTrigger = null;
    this._levelsCache = [];
    this._activeIndexCache = 0;
    this._activePage = 1;
    this._tickerIndex = 0;
    this._tickerTimer = null;
    this._tickerSwapTimer = null;
    this._easyModePranked = false;
    this._easyModeBusy = false;
    this._easyModeTimer = null;
    this._resetConfirmPending = false;
    this._resetConfirmTimer = null;
    this._toastTimer = null;
    this._s3RoastClicks = 0;
    this._portraitBaitClicks = 0;
    this._portraitLocked = false;
    this._externalPaused = false;
    this._rotateHintDismissed = false;
    this._teaserBuilt = false;

    this._activeTraps = new Map();
    this._widgets = new Map();
    this._burnedHud = { sound: false, pause: false, clue: false, restart: false };
    this._bindEvents();
    this._buildTeaserGrids();
    this.applySettings();
    this.applyLocale();
    this.syncPortraitLock();
    this.syncStageLayout();
    this.syncResponsiveHints();
  }

  _bindEvents() {
    const goHomeHandler = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.setRoastPopoverOpen(false);
      this.setDrawerOpen(false);
      if (typeof this.onGoHome === 'function') {
        this.onGoHome();
      } else {
        this.showTitleScreen({ onStart: this._onTitleStart });
      }
    };

    if (this.btnHome) {
      this.btnHome.addEventListener('click', goHomeHandler);
    }
    if (this.brandHomeBtn) {
      this.brandHomeBtn.addEventListener('click', goHomeHandler);
    }

    this.btnLevelSelect.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.play('click');
      this.onUiClick?.('menu');
      this.setRoastPopoverOpen(false);
      const isOpen = !this.levelDrawer.classList.contains('hidden');
      this.setDrawerOpen(!isOpen);
    });

    this.btnCloseDrawer.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.play('click');
      this.setDrawerOpen(false);
    });

    if (this.btnDrawerBp) {
      this.btnDrawerBp.addEventListener('click', () => {
        this.shareBpReport();
      });
    }

    if (this.btnDrawerShare) {
      this.btnDrawerShare.addEventListener('click', () => {
        this.shareRoast();
      });
    }

    if (this.btnRestart) {
      this.btnRestart.addEventListener('click', () => {
        if (this.isHudControlDisabled('restart')) return;
        this.audio.unlock();
        this.audio.play('click');
        this.setSettingsOpen(false);
        if (typeof this.onRestart === 'function') this.onRestart();
      });
    }

    if (this.btnMenuMute) {
      this.btnMenuMute.addEventListener('click', () => {
        this.audio.unlock();
        if (typeof this.onToggleMute === 'function') this.onToggleMute();
      });
    }

    if (this.btnPopoverBp) {
      this.btnPopoverBp.addEventListener('click', () => {
        this.setSettingsOpen(false);
        this.shareBpReport();
      });
    }
    if (this.btnPopoverShare) {
      this.btnPopoverShare.addEventListener('click', () => {
        this.setSettingsOpen(false);
        this.shareRoast();
      });
    }
    if (this.btnPopoverLevels) {
      this.btnPopoverLevels.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this.setSettingsOpen(false);
        this.setDrawerOpen(true);
      });
    }

    if (this.deathSharePill) {
      this.deathSharePill.addEventListener('click', (e) => {
        e.stopPropagation();
        this.shareRoast();
      });
    }

    if (this.btnFakeSkip) {
      this.btnFakeSkip.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.btnFakeSkip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnFakeSkip.blur();
        if (typeof this.onFakeSkip === 'function') {
          this.onFakeSkip();
        }
      });
    }

    if (this.btnEasyModeBait) {
      this.btnEasyModeBait.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.btnEasyModeBait.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnEasyModeBait.blur();
        this.audio?.unlock?.();
        if (typeof this.onEasyModeTap === 'function') {
          this.onEasyModeTap();
        }
      });
    }

    const openSettingsHandler = (e) => {
      if (e?.currentTarget === this.btnSettings && this.isHudControlDisabled('pause')) return;
      e?.stopPropagation?.();
      this.audio.unlock();
      this.audio.play('click');
      this.onUiClick?.('pause');
      this.setRoastPopoverOpen(false);
      this.setSettingsOpen(true);
    };
    if (this.btnSettings) this.btnSettings.addEventListener('click', openSettingsHandler);
    if (this.btnMenuSettings) this.btnMenuSettings.addEventListener('click', openSettingsHandler);
    if (this.btnCloseSettings) {
      this.btnCloseSettings.addEventListener('click', () => {
        this.audio.play('click');
        this.setSettingsOpen(false);
      });
    }
    if (this.settingsModal) {
      this.settingsModal.addEventListener('click', (e) => {
        if (e.target === this.settingsModal) {
          this.setSettingsOpen(false);
        }
      });
    }
    for (const btn of this.ctrlModeBtns) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.controlMode || 'auto';
        this.audio.unlock();
        this.audio.play('click');
        this.settings = persistSettings({ ...this.settings, controlMode: mode });
        this.applySettings();
        this.syncStageLayout();
      });
    }
    if (this.btnLeftHanded) {
      this.btnLeftHanded.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this.settings = persistSettings({
          ...this.settings,
          leftHanded: !this.settings.leftHanded,
        });
        this.applySettings();
        this.syncStageLayout();
      });
    }
    if (this.btnReducedMotion) {
      this.btnReducedMotion.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this.settings = persistSettings({
          ...this.settings,
          reducedMotion: !this.settings.reducedMotion,
        });
        this.applySettings();
      });
    }
    if (this.btnResetAiProfile) {
      this.btnResetAiProfile.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this.onResetAiProfile?.();
        this.showToast(i18n.t('toast_ai_profile_reset'), 2400);
      });
    }

    const closeReceipt = () => {
      this.audio.play('click');
      this.setReceiptOpen(false);
    };
    if (this.btnCloseReceipt) this.btnCloseReceipt.addEventListener('click', closeReceipt);
    if (this.btnReceiptDone) this.btnReceiptDone.addEventListener('click', closeReceipt);
    if (this.receiptModal) {
      this.receiptModal.addEventListener('click', (e) => {
        if (e.target === this.receiptModal) this.setReceiptOpen(false);
      });
    }

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'Escape') {
          if (this.isReceiptOpen()) {
            e.preventDefault();
            this.setReceiptOpen(false);
          } else if (this.isSettingsOpen()) {
            e.preventDefault();
            this.setSettingsOpen(false);
          } else if (this.isDrawerOpen()) {
            e.preventDefault();
            this.setDrawerOpen(false);
          }
          return;
        }
        if (
          (e.code === 'Space' || e.code === 'Enter') &&
          !e.repeat &&
          this.isClearBannerOpen() &&
          !this.isTitleScreenVisible() &&
          !this.isDrawerOpen() &&
          !this.isSettingsOpen() &&
          !this.isReceiptOpen() &&
          !this.isIntroActive()
        ) {
          e.preventDefault();
          e.stopPropagation();
          this.input?.suppressSpaceJumpUntilRelease?.();
          if (this.btnBannerNext && !this.btnBannerNext.classList.contains('hidden')) {
            this.btnBannerNext.click();
          } else if (this.btnBannerReplay) {
            this.btnBannerReplay.click();
          }
        }
      },
      { capture: true }
    );

    if (this.btnDismissRotateHint) {
      this.btnDismissRotateHint.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this._rotateHintDismissed = true;
        this.syncResponsiveHints();
      });
    }

    window.addEventListener('resize', () => {
      this.syncStageLayout();
      this.syncResponsiveHints();
    });
    window.addEventListener('orientationchange', () => {
      this.syncStageLayout();
      this.syncResponsiveHints();
    });
    document.addEventListener('fullscreenchange', () => {
      this.syncStageLayout();
    });

    if (this.btnHudMute) {
      this.btnHudMute.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.isHudControlDisabled('sound')) return;
        this.audio.unlock();
        if (typeof this.onToggleMute === 'function') {
          this.onToggleMute();
        }
      });
    }

    // Main Menu CTA + Secondary + Troll Gags
    if (this.btnStartGame) {
      this.btnStartGame.addEventListener('mousedown', (e) => e.preventDefault());
      this.btnStartGame.addEventListener('click', (e) => {
        e.stopPropagation();
        this.btnStartGame.blur();
        this.audio?.unlock?.();
        this.audio?.play?.('click');
        this.triggerTitleStart();
      });
    }

    const faqSummaryEl = document.getElementById('faq-summary');
    if (faqSummaryEl) {
      faqSummaryEl.addEventListener('click', () => {
        this.audio?.unlock?.();
        this.audio?.play?.('click');
      });
    }

    if (this.btnMenuLevels) {
      this.btnMenuLevels.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        this.setActiveSeasonPage(1);
        this.setDrawerOpen(true);
      });
    }

    if (this.btnMenuDaily) {
      this.btnMenuDaily.addEventListener('click', (e) => {
        e.stopPropagation();
        this.btnMenuDaily.blur();
        this.audio.unlock();
        this.audio.play('click');
        this.onStartDailyKalesh?.();
      });
    }

    if (this.btnMenuShare) {
      this.btnMenuShare.addEventListener('click', (e) => {
        e.stopPropagation();
        this.shareRoast();
      });
    }

    if (this.btnMenuIntro) {
      this.btnMenuIntro.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        this.onReplayIntro?.();
      });
    }

    if (this.btnIntroSkip) {
      this.btnIntroSkip.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      this.btnIntroSkip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnIntroSkip.blur();
        this.audio.unlock();
        this.onSkipIntro?.();
      });
    }

    if (this.btnEasyMode) {
      this.btnEasyMode.addEventListener('click', () => this._triggerEasyModeTroll());
    }

    if (this.btnMenuAiQa) {
      this.btnMenuAiQa.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        this.onMenuAiQa?.();
      });
    }

    if (this.btnAiDemoStop) {
      this.btnAiDemoStop.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        this.onStopAiDemo?.();
      });
    }

    if (this.btnLangToggle) {
      this.btnLangToggle.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('click');
        const next = i18n.toggleLang();
        this.applyLocale();
        this.showToast(
          next === 'hinglish' ? 'Hinglish Mode ON 🇮🇳' : 'English Mode ON 🌐',
          1800
        );
      });
    }

    if (this.btnReportBug) {
      this.btnReportBug.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('wrong');
        this.showToast(i18n.t('toast_bug_report'), 2600);
      });
    }

    if (this.btnMenuReset) {
      this.btnMenuReset.addEventListener('click', () => this._handleResetSaveTap());
    }

    // 3-Page Tabs & Horizontal Swipe
    for (const tabBtn of this.tabButtons) {
      tabBtn.addEventListener('click', () => {
        const page = Number(tabBtn.dataset.page || 1);
        this.audio.unlock();
        this.audio.play('click');
        this.setActiveSeasonPage(page);
      });
    }

    if (this.levelPagesViewport) {
      let swipeStartX = 0;
      let swipeStartY = 0;
      let swipeActive = false;
      this.levelPagesViewport.addEventListener('pointerdown', (e) => {
        swipeStartX = e.clientX;
        swipeStartY = e.clientY;
        swipeActive = true;
      });
      this.levelPagesViewport.addEventListener('pointerup', (e) => {
        if (!swipeActive) return;
        swipeActive = false;
        const dx = e.clientX - swipeStartX;
        const dy = e.clientY - swipeStartY;
        if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          const nextPage = dx < 0 ? Math.min(3, this._activePage + 1) : Math.max(1, this._activePage - 1);
          if (nextPage !== this._activePage) {
            this.audio.unlock();
            this.audio.play('click');
            this.setActiveSeasonPage(nextPage);
          }
        }
      });
      this.levelPagesViewport.addEventListener('pointercancel', () => {
        swipeActive = false;
      });
    }

    if (this.btnNotifyS2) {
      this.btnNotifyS2.addEventListener('click', () => {
        this.audio.unlock();
        const summary = summarizeProgress(this._levelsCache, this._activeIndexCache);
        if (summary.unlockedIndex >= 15 || summary.season1Cleared) {
          this.audio.play('alag_level');
          this.showToast(i18n.t('toast_s2_unlocked'), 3200);
        } else {
          this.audio.play('shakal_dekhi');
          this.showToast(i18n.t('toast_s2_locked'), 3200);
        }
      });
    }

    if (this.btnSkipMeme) {
      this.btnSkipMeme.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.btnSkipMeme.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnSkipMeme.blur();
        if (typeof this._onSkipTrigger === 'function') {
          this._onSkipTrigger();
        }
      });
    }
  }

  _buildTeaserGrids() {
    if (this._teaserBuilt) return;
    this._teaserBuilt = true;

    this._renderPage2Grid();
    this._renderPage3Grid();
  }

  _triggerEasyModeTroll() {
    if (this._easyModeBusy) return;
    this.audio.unlock();
    this.audio.play('aayein');

    if (this._easyModePranked) {
      this._shakeMenuCard();
      this.showToast(i18n.t('toast_easy_mode_troll'), 2200);
      return;
    }

    this._easyModeBusy = true;
    const thumb = this.btnEasyMode?.querySelector('.easy-mode-thumb');
    this.btnEasyMode?.setAttribute('aria-pressed', 'true');
    if (thumb) thumb.textContent = 'ON';

    clearTimeout(this._easyModeTimer);
    this._easyModeTimer = setTimeout(() => {
      this._easyModeBusy = false;
      this._easyModePranked = true;
      this.btnEasyMode?.setAttribute('aria-pressed', 'false');
      this.btnEasyMode?.classList.add('is-rejected');
      if (thumb) thumb.textContent = 'NOPE';
      if (this.easyModeLabelEl) {
        this.easyModeLabelEl.textContent = 'NICE TRY 🤡';
      }
      this._shakeMenuCard();
      this.showToast(i18n.pick('NICE TRY 🤡 Easy Mode denied by HQ.', 'NICE TRY 🤡 Easy Mode removed by Sarkar.'), 2500);
    }, 250);
  }

  _shakeMenuCard() {
    if (!this.mainMenuCard) return;
    this.mainMenuCard.classList.remove('is-shaking');
    void this.mainMenuCard.offsetWidth;
    this.mainMenuCard.classList.add('is-shaking');
  }

  _handleResetSaveTap() {
    this.audio.unlock();
    if (!this._resetConfirmPending) {
      this._resetConfirmPending = true;
      if (this.btnMenuReset) {
        this.btnMenuReset.textContent = 'SURE?';
        this.btnMenuReset.classList.add('is-confirm');
      }
      this.audio.play('click');
      clearTimeout(this._resetConfirmTimer);
      this._resetConfirmTimer = setTimeout(() => {
        this._clearResetConfirm();
      }, 3000);
      return;
    }

    clearTimeout(this._resetConfirmTimer);
    this._clearResetConfirm();
    resetSaveData();
    this.audio.play('record_scratch');
    this.syncCareerUi();
    this.populateLevels(this._levelsCache, 0);
    this.showToast(i18n.t('toast_reset_done'), 2400);
  }

  _clearResetConfirm() {
    this._resetConfirmPending = false;
    if (this.btnMenuReset) {
      this.btnMenuReset.textContent = '↺';
      this.btnMenuReset.classList.remove('is-confirm');
    }
  }

  applyLocale() {
    const activeLang = i18n.getLang();
    if (this.btnLangToggle) {
      for (const span of this.btnLangToggle.querySelectorAll('.lang-opt')) {
        span.classList.toggle('is-active', span.dataset.lang === activeLang);
      }
    }
    if (this.menuTickerEl) {
      const key = MENU_TICKER_KEYS[this._tickerIndex % MENU_TICKER_KEYS.length];
      this.menuTickerEl.textContent = i18n.t(key);
    }
    if (this.btnMenuShare) {
      this.btnMenuShare.textContent = i18n.t('menu_send_victim');
    }
    if (this.deathSharePill) {
      this.deathSharePill.textContent = i18n.t('death_share_pill');
    }
    if (this.btnFakeSkip) {
      this.btnFakeSkip.textContent = i18n.t('skip_50_pill');
    }
    if (this.s1BannerTitleEl) {
      this.s1BannerTitleEl.textContent = i18n.t('drawer_s1_title');
    }
    if (this.s2BannerTitleEl) {
      this.s2BannerTitleEl.textContent = i18n.t('drawer_s2_title');
    }
    if (this.s2BannerSubEl) {
      this.s2BannerSubEl.textContent = i18n.t('drawer_s2_sub');
    }
    if (this.s3BannerTitleEl) {
      this.s3BannerTitleEl.textContent = i18n.t('drawer_s3_title');
    }
    if (this.s3BannerSubEl) {
      this.s3BannerSubEl.textContent = i18n.t('drawer_s3_sub');
    }
    if (this.drawerEyebrowEl) {
      this.drawerEyebrowEl.textContent = i18n.t('drawer_eyebrow');
    }
    if (this.s3SlantedStampEl) {
      this.s3SlantedStampEl.textContent = i18n.t('drawer_s3_stamp');
    }
    if (this.faqAboutEl) {
      const count = this._levelsCache?.length || BUILT_LEVEL_COUNT;
      this.faqAboutEl.innerHTML = i18n.t('menu_faq_about', { count });
    }
    if (this.resetAiLabelEl) {
      this.resetAiLabelEl.textContent = i18n.t('settings_reset_ai_label');
    }
    if (this.resetAiSubEl) {
      this.resetAiSubEl.textContent = i18n.t('settings_reset_ai_sub');
    }
    if (this.btnResetAiProfile) {
      this.btnResetAiProfile.textContent = i18n.t('btn_reset_ai_profile');
    }
    if (this.settingsModalTitleEl) {
      this.settingsModalTitleEl.textContent = i18n.t('pause_stats_title');
    }
    if (this.proofLabelDeathsEl) {
      this.proofLabelDeathsEl.textContent = i18n.t('proof_deaths');
    }
    if (this.proofLabelTimeEl) {
      this.proofLabelTimeEl.textContent = i18n.t('proof_time');
    }
    if (this.proofLabelBrokenEl) {
      this.proofLabelBrokenEl.textContent = i18n.t('proof_broken');
    }
    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_roast');
    }
    if (this.btnBannerReplay) {
      this.btnBannerReplay.textContent = i18n.t('banner_replay');
    }
    this.syncCareerUi();
    if (this._levelsCache?.length > 0) {
      this.populateLevels(this._levelsCache, this._activeIndexCache);
    }
  }

  _startMenuTicker() {
    this._stopMenuTicker();
    if (!this.menuTickerEl) return;
    this.menuTickerEl.textContent = i18n.t(MENU_TICKER_KEYS[this._tickerIndex % MENU_TICKER_KEYS.length]);
    this._tickerTimer = setInterval(() => {
      if (!this.isTitleScreenVisible()) return;
      this.menuTickerEl.classList.add('is-switching');
      clearTimeout(this._tickerSwapTimer);
      this._tickerSwapTimer = setTimeout(() => {
        this._tickerIndex = (this._tickerIndex + 1) % MENU_TICKER_KEYS.length;
        if (this.menuTickerEl) {
          this.menuTickerEl.textContent = i18n.t(MENU_TICKER_KEYS[this._tickerIndex]);
          this.menuTickerEl.classList.remove('is-switching');
        }
      }, 170);
    }, 3500);
  }

  _stopMenuTicker() {
    clearInterval(this._tickerTimer);
    clearTimeout(this._tickerSwapTimer);
    this._tickerTimer = null;
    this._tickerSwapTimer = null;
  }

  syncCareerUi() {
    const summary = summarizeProgress(this._levelsCache, this._activeIndexCache);
    if (this.menuCareerDeathsEl) {
      this.menuCareerDeathsEl.textContent = String(summary.careerDeaths);
    }
    if (this.menuRankTitleEl) {
      this.menuRankTitleEl.textContent = summary.rankTitle;
    }
    if (this.popoverCareerDeathsEl) {
      this.popoverCareerDeathsEl.textContent = String(summary.careerDeaths);
    }
    if (this.popoverRankTitleEl) {
      this.popoverRankTitleEl.textContent = summary.rankTitle;
    }
    if (this.btnStartGame) {
      this.btnStartGame.textContent = summary.hasProgress
        ? `▶ CONTINUE (${summary.continueLevel?.code || 'LVL 01'})`
        : '▶ PLAY';
    }
    if (this.btnMenuLevels) {
      this.btnMenuLevels.textContent = `🗺 LEVELS (${summary.clearedCount} / ${summary.totalPlayable || BUILT_LEVEL_COUNT})`;
    }
    if (this.menuDailyMetaEl) {
      const todayKey = getUtcDateKey();
      const rec = getDailyRecord(todayKey);
      const gauntlet = generateDailyGauntlet(todayKey, this._levelsCache || []);
      const modText = i18n.pick(gauntlet.modifierLabelEn, gauntlet.modifierLabelHi);
      this.menuDailyMetaEl.textContent = rec
        ? `${todayKey} · ✓ ${rec.bestDeaths}💀`
        : `${todayKey} · ${modText}`;
    }
    if (this.tabPage1MetaEl) {
      this.tabPage1MetaEl.textContent = '01–15';
    }
    if (this.tabPage2MetaEl) {
      this.tabPage2MetaEl.textContent = '16–30';
    }
    if (this.s2BannerBadgeEl) {
      this.s2BannerBadgeEl.textContent = i18n.t('drawer_s2_badge');
    }
    if (this.tabPage3MetaEl) {
      this.tabPage3MetaEl.textContent = '31–45';
    }
    if (this.s3BannerBadgeEl) {
      this.s3BannerBadgeEl.textContent = i18n.t('drawer_s3_badge');
    }
    if (this.faqAboutEl) {
      const count = summary.totalPlayable || BUILT_LEVEL_COUNT;
      this.faqAboutEl.innerHTML = i18n.t('menu_faq_about', { count });
    }
    if (this.season1StatusPill) {
      this.season1StatusPill.textContent = summary.season1Cleared
        ? i18n.t('drawer_100_cleared')
        : i18n.t('drawer_playable_now');
    }
  }

  async shareRoast() {
    this.audio.unlock();
    this.audio.play('click');
    const shareText = buildRoastShareText({
      levels: this._levelsCache,
      activeIndex: this._activeIndexCache,
      url: window.location.href,
    });

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const sharePayload = {
          title: 'KALESH — Trust Nobody',
          text: shareText,
          url: window.location.href,
        };
        await navigator.share(sharePayload);
        this.audio.play('whatsapp_ping');
        this.showToast(i18n.t('toast_share_ok'), 3000);
        return { method: 'share', text: shareText };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { method: 'cancelled', text: shareText };
        }
        // Desktop / WebView fallback to clipboard below
      }
    }

    await this._copyTextSafe(shareText);
    this.audio.play('whatsapp_ping');
    this.showToast(i18n.t('toast_copy_ok'), 3000);
    return { method: 'clipboard', text: shareText };
  }

  async shareBpReport(overrides = {}) {
    this.audio.unlock();
    const levels = this._levelsCache || [];
    const activeIdx = Math.max(
      0,
      Math.min(Math.max(0, levels.length - 1), this._activeIndexCache || 0)
    );
    const summary = summarizeProgress(levels, activeIdx);
    const curLvl = levels[activeIdx] || summary.continueLevel || null;
    const chapterLabel =
      activeIdx >= 30 ? 'CHAPTER 3' : activeIdx >= 15 ? 'CHAPTER 2' : 'CHAPTER 1';

    return shareCard.shareReport(
      {
        levelCode:
          overrides.levelCode ||
          curLvl?.code ||
          `LVL ${String(activeIdx + 1).padStart(2, '0')}`,
        levelName:
          overrides.levelName ||
          i18n.getLevelField(curLvl?.slug, 'name', curLvl?.name || summary.currentLevelName) ||
          'KALESH',
        levelSlug: overrides.levelSlug || curLvl?.slug || null,
        chapterLabel: overrides.chapterLabel || chapterLabel,
        clearedCount: overrides.clearedCount ?? summary.clearedCount,
        totalLevels: overrides.totalLevels ?? (summary.totalPlayable || BUILT_LEVEL_COUNT),
        totalDeaths: overrides.totalDeaths ?? summary.careerDeaths,
        rankTitle: overrides.rankTitle || summary.rankTitle,
      },
      {
        telemetry,
        onNotify: (msg, sfx) => {
          if (sfx) this.audio.play(sfx);
          this.showToast(msg, 3000);
        },
      }
    );
  }

  async _copyTextSafe(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback to hidden textarea selection copy
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch {
      return false;
    }
  }

  showToast(message, durationMs = 2600) {
    if (
      this._layoutState?.mode === 'portrait' &&
      !this.isTitleScreenVisible() &&
      this.narratorBoxEl &&
      this.narratorTextEl
    ) {
      clearTimeout(this._tickerRevertTimer);
      if (this.narratorTagEl) this.narratorTagEl.textContent = 'ROAST:';
      this.narratorTextEl.textContent = message;
      this.narratorBoxEl.classList.add('narrator-box--roast');
      this.narratorBoxEl.classList.remove('narrator-pop');
      void this.narratorBoxEl.offsetWidth;
      this.narratorBoxEl.classList.add('narrator-pop');
      this._tickerRevertTimer = setTimeout(() => {
        if (this.narratorTagEl) this.narratorTagEl.textContent = 'NARRATOR:';
        this.narratorBoxEl?.classList.remove('narrator-box--roast');
        if (this.narratorTextEl && this._baseNarratorLine) {
          this.narratorTextEl.textContent = this._baseNarratorLine;
        }
      }, durationMs);
      return;
    }
    if (!this.toastEl) return;
    clearTimeout(this._toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    void this.toastEl.offsetWidth;
    this._toastTimer = setTimeout(() => {
      this.toastEl?.classList.add('hidden');
    }, durationMs);
  }

  showTitleScreen({ onStart } = {}) {
    if (typeof onStart === 'function') {
      this._onTitleStart = onStart;
    }
    this.setDrawerOpen(false);
    this.setRoastPopoverOpen(false);
    this.syncCareerUi();
    if (this.titleScreen) {
      this.titleScreen.classList.remove('hidden');
      this._startMenuTicker();
    }
    this._syncModalOpenClass();
    this.syncStageLayout();
    this.syncResponsiveHints();
  }

  hideTitleScreen() {
    this._stopMenuTicker();
    this._clearResetConfirm();
    clearTimeout(this._toastTimer);
    this.toastEl?.classList.add('hidden');
    if (this.titleScreen) {
      this.titleScreen.classList.add('hidden');
    }
    this._syncModalOpenClass();
    this.syncStageLayout();
    this.syncResponsiveHints();
  }

  isTitleScreenVisible() {
    return Boolean(this.titleScreen && !this.titleScreen.classList.contains('hidden'));
  }

  isDrawerOpen() {
    return Boolean(this.levelDrawer && !this.levelDrawer.classList.contains('hidden'));
  }

  isClearBannerOpen() {
    return Boolean(this.clearBanner && !this.clearBanner.classList.contains('hidden'));
  }

  isCampaignOverlayOpen() {
    return Boolean(this.trapLayer && this.trapLayer.querySelector('.campaign-overlay'));
  }

  isPortraitLocked() {
    return Boolean(this._portraitLocked);
  }

  isIntroActive() {
    return Boolean(this._introActive);
  }

  setIntroActive(active) {
    this._introActive = Boolean(active);
    document.body.classList.toggle('is-intro-active', this._introActive);
    if (this.btnIntroSkip) {
      this.btnIntroSkip.classList.toggle('hidden', !this._introActive);
    }
    this._syncModalOpenClass();
  }

  isSkipBlockedByModal() {
    return Boolean(
      this.isPortraitLocked() ||
        this.isIntroActive() ||
        this.isTitleScreenVisible() ||
        this.isDrawerOpen() ||
        this.isSettingsOpen() ||
        this.isReceiptOpen() ||
        this.isClearBannerOpen() ||
        this.isCampaignOverlayOpen() ||
        this._externalPaused
    );
  }

  setPausedModalState(paused) {
    this._externalPaused = Boolean(paused);
    this._syncModalOpenClass();
  }

  _syncModalOpenClass() {
    const blocked = this.isSkipBlockedByModal();
    document.body.classList.toggle('is-modal-open', blocked);
    if (blocked) {
      this.hideSkipButton();
    }
    return blocked;
  }

  syncPortraitLock() {
    this._portraitLocked = false;
    document.body.classList.remove('is-portrait-locked');
    this._syncModalOpenClass();
    if (typeof this.onPortraitLockChange === 'function') {
      this.onPortraitLockChange(false);
    }
    return false;
  }

  setRoastPopoverOpen(open) {
    if (!this.roastPopover) return;
    this.roastPopover.classList.toggle('hidden', !open);
    if (this.btnRoastPill) {
      this.btnRoastPill.setAttribute('aria-expanded', String(open));
    }
  }

  triggerTitleStart() {
    if (!this.isTitleScreenVisible()) return false;
    const summary = summarizeProgress(this._levelsCache, this._activeIndexCache);
    const targetIdx = summary.hasProgress ? summary.continueIndex : 0;
    this.hideTitleScreen();
    if (typeof this._onTitleStart === 'function') {
      this._onTitleStart(targetIdx);
    }
    return true;
  }

  showSkipButton({ label = 'SKIP ⏭', keyTag = 'SPACE', onSkip } = {}) {
    if (!this.btnSkipMeme) return;
    if (this.isSkipBlockedByModal()) {
      this.hideSkipButton();
      return;
    }
    this._onSkipTrigger = typeof onSkip === 'function' ? onSkip : null;
    const textSpan = this.btnSkipMeme.querySelector('span:first-child');
    if (textSpan) textSpan.textContent = label;
    if (this.skipKeyTagEl) {
      this.skipKeyTagEl.textContent = keyTag || '';
      this.skipKeyTagEl.classList.toggle('hidden', !keyTag);
    }
    this.btnSkipMeme.classList.remove('hidden');
  }

  hideSkipButton() {
    this._onSkipTrigger = null;
    if (this.btnSkipMeme) {
      this.btnSkipMeme.classList.add('hidden');
    }
  }

  isSkipButtonVisible() {
    return Boolean(this.btnSkipMeme && !this.btnSkipMeme.classList.contains('hidden'));
  }

  setDeathSharePillVisible(_visible) {
    // Keep Layer-1/2 live stage clean; share options stay in Pause/Stats & Proof Card
    if (this.deathSharePill) {
      this.deathSharePill.classList.add('hidden');
    }
  }

  setActiveSeasonPage(pageNum = 1) {
    const target = Math.max(1, Math.min(3, Number(pageNum) || 1));
    this._activePage = target;
    for (const btn of this.tabButtons) {
      const p = Number(btn.dataset.page);
      const active = p === target;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const section of this.levelPages) {
      const p = Number(section.dataset.page);
      section.classList.toggle('hidden', p !== target);
    }
    if (this.levelPagesViewport) {
      this.levelPagesViewport.scrollTop = 0;
    }
  }

  setDrawerOpen(open) {
    if (open) {
      this.populateLevels(this._levelsCache, this._activeIndexCache);
      this.syncCareerUi();
    }
    this.levelDrawer.classList.toggle('hidden', !open);
    this.btnLevelSelect.setAttribute('aria-expanded', String(open));
    this._syncModalOpenClass();
    this.syncResponsiveHints();
  }

  syncResponsiveHints() {
    if (this.rotateHintPill) {
      this.rotateHintPill.classList.add('hidden');
    }
  }

  _createPlayableLevelButton(lvl, idx, summary) {
    const clearedInfo = summary.save.cleared?.[lvl.slug];
    const isCleared = Boolean(clearedInfo);
    const isLocked = idx > summary.unlockedIndex && !isCleared;
    const isActive = idx === this._activeIndexCache;
    const displayCode = lvl.code || `LVL ${String(idx + 1).padStart(2, '0')}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'ink-btn',
      'level-item',
      isActive ? 'is-active' : '',
      isCleared ? 'is-cleared' : '',
      isLocked ? 'is-locked' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.dataset.levelIndex = String(idx);
    btn.dataset.levelSlug = lvl.slug || `lvl_${idx}`;

    let statusHtml = '';
    if (isLocked) {
      statusHtml = '<span class="check-stamp" style="background:#5C584F">🔒</span>';
    } else if (isCleared && clearedInfo.bestDeaths === 0) {
      statusHtml = '<span class="flawless-stamp">0💀 FLAWLESS</span>';
    } else if (isCleared) {
      statusHtml = '<span class="check-stamp">✓</span>';
    }

    const bestDeaths = typeof clearedInfo?.bestDeaths === 'number' ? clearedInfo.bestDeaths : null;
    const rightMeta = isActive
      ? 'ACTIVE'
      : isLocked
        ? 'LOCKED'
        : isCleared
          ? bestDeaths !== null
            ? `BEST ${bestDeaths}💀`
            : 'DONE ✓'
          : 'PLAY';

    const localizedLvlName = i18n.getLevelField(lvl.slug, 'name', lvl.name);
    btn.innerHTML = `
      <div class="level-item-top">
        <span class="level-code-tag">${displayCode}</span>
        ${statusHtml}
      </div>
      <span class="level-item-name">${localizedLvlName}</span>
      <div class="level-item-meta">
        <span>${isCleared ? i18n.t('drawer_cleared') : isLocked ? i18n.t('drawer_locked') : i18n.t('drawer_ready')}</span>
        <span>${rightMeta}</span>
      </div>
    `;

    btn.addEventListener('click', () => {
      this.audio.unlock();
      if (isLocked) {
        this.audio.play('wrong');
        this.showToast(i18n.t('toast_level_locked'), 2400);
        return;
      }
      this.audio.play('click');
      this.setDrawerOpen(false);
      this.hideTitleScreen();
      if (typeof this.onSelectLevel === 'function') this.onSelectLevel(idx);
    });
    return btn;
  }

  _renderPage2Grid(summary = null) {
    if (!this.levelListS2El) return;
    const resolvedSummary = summary || summarizeProgress(this._levelsCache, this._activeIndexCache);
    this.levelListS2El.innerHTML = '';

    SEASON2_TEASERS.forEach((teaserName, offset) => {
      const idx = 15 + offset;
      const liveLvl = this._levelsCache?.[idx];
      if (liveLvl) {
        this.levelListS2El.appendChild(this._createPlayableLevelButton(liveLvl, idx, resolvedSummary));
        return;
      }
      const num = 16 + offset;
      const card = document.createElement('div');
      card.className = 'ink-btn level-item teaser-card';
      card.innerHTML = `
        <div class="level-item-top">
          <span class="level-code-tag">LVL ${num}</span>
          <span>🔒</span>
        </div>
        <span class="level-item-name">${teaserName}</span>
        <div class="level-item-meta"><span>COMING SOON</span><span>🤖</span></div>
      `;
      this.levelListS2El.appendChild(card);
    });
  }

  _renderPage3Grid(summary = null) {
    if (!this.levelListS3El) return;
    const resolvedSummary = summary || summarizeProgress(this._levelsCache, this._activeIndexCache);
    this.levelListS3El.innerHTML = '';

    const ch3SlotCount = Math.max(SEASON3_TEASERS.length, Math.max(0, (this._levelsCache?.length || 0) - 30));
    for (let offset = 0; offset < ch3SlotCount; offset++) {
      const idx = 30 + offset;
      const liveLvl = this._levelsCache?.[idx];
      if (liveLvl) {
        this.levelListS3El.appendChild(this._createPlayableLevelButton(liveLvl, idx, resolvedSummary));
        continue;
      }
      const num = 31 + offset;
      const teaserName = SEASON3_TEASERS[offset] || `Chapter 3 Stage ${num}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ink-btn level-item teaser-card teaser-card--boss';
      card.innerHTML = `
        <div class="level-item-top">
          <span class="level-code-tag">LVL ${num}</span>
          <span>🔒</span>
        </div>
        <span class="level-item-name">${teaserName}</span>
        <div class="level-item-meta"><span>COMING SOON</span><span>🧠</span></div>
      `;
      card.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.play('evil_laugh');
        const msg = getSeason3LockedRoast(this._s3RoastClicks);
        this._s3RoastClicks += 1;
        this.showToast(msg, 2800);
      });
      this.levelListS3El.appendChild(card);
    }
  }

  populateLevels(levels, activeIndex) {
    this._levelsCache = levels || [];
    this._activeIndexCache = activeIndex ?? 0;

    const summary = summarizeProgress(this._levelsCache, this._activeIndexCache);

    if (this.levelListEl) {
      this.levelListEl.innerHTML = '';
      this._levelsCache.slice(0, 15).forEach((lvl, idx) => {
        this.levelListEl.appendChild(this._createPlayableLevelButton(lvl, idx, summary));
      });
    }

    this._renderPage2Grid(summary);
    this._renderPage3Grid(summary);
    this.syncCareerUi();
  }

  setLevelCode(code, activeIndex = null, _totalLevels = 45) {
    const raw = String(code || 'LVL 01').trim();
    const match = raw.match(/(\d+)/);
    const idx =
      typeof activeIndex === 'number' && Number.isFinite(activeIndex)
        ? activeIndex
        : match
          ? Math.max(0, Number(match[1]) - 1)
          : 0;
    const shortCode = raw || `LVL ${String(idx + 1).padStart(2, '0')}`;
    if (this.levelCodeEl) {
      this.levelCodeEl.textContent = `${shortCode} / 45`;
    }
    if (this.chapterPillEl) {
      this.chapterPillEl.textContent = idx >= 30 ? 'CH 3' : idx >= 15 ? 'CH 2' : 'CH 1';
    }
  }

  setTimer(seconds = 0) {
    if (!this.timerTextEl) return;
    const s = Math.max(0, Number(seconds) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    const mm = String(mins).padStart(2, '0');
    const ss = rem.toFixed(1).padStart(4, '0');
    this.timerTextEl.textContent = `${mm}:${ss}`;
  }

  triggerPaperWipe() {
    if (!this.paperWipeEl || this.settings?.reducedMotion) return;
    clearTimeout(this._paperWipeTimer);
    this.paperWipeEl.classList.add('hidden');
    void this.paperWipeEl.offsetWidth;
    this.paperWipeEl.classList.remove('hidden');
    this._paperWipeTimer = setTimeout(() => {
      this.paperWipeEl?.classList.add('hidden');
    }, 215);
  }

  triggerInkFlash() {
    if (!this.inkFlashEl || this.settings?.reducedMotion) return;
    clearTimeout(this._inkFlashTimer);
    this.inkFlashEl.classList.add('hidden');
    void this.inkFlashEl.offsetWidth;
    this.inkFlashEl.classList.remove('hidden');
    this._inkFlashTimer = setTimeout(() => {
      this.inkFlashEl?.classList.add('hidden');
    }, 145);
  }

  setDeaths(count) {
    const deaths = Math.max(0, Number(count) || 0);
    const incremented = deaths > this._realDeaths;
    this._realDeaths = deaths;
    const padded = String(deaths).padStart(2, '0');
    this.deathCountEl.textContent = this._deathGlitchLabel ?? padded;
    this.deathPillEl.classList.toggle('death-hot', deaths >= 3);
    if (incremented && this.deathPillEl && !this.settings?.reducedMotion) {
      this.deathPillEl.classList.remove('death-pop');
      void this.deathPillEl.offsetWidth;
      this.deathPillEl.classList.add('death-pop');
    }
    this._syncBpMonitor(deaths);
  }

  setDeathCounterGlitch(labelOrNull) {
    this._deathGlitchLabel = labelOrNull ? String(labelOrNull) : null;
    if (this.deathCountEl) {
      this.deathCountEl.textContent =
        this._deathGlitchLabel ?? String(this._realDeaths).padStart(2, '0');
    }
    this.deathPillEl?.classList?.toggle('death-glitching', Boolean(this._deathGlitchLabel));
  }

  setEasyModeBaitState(_opts = {}) {
    if (this.btnEasyModeBait) {
      this.btnEasyModeBait.classList.add('hidden');
    }
  }

  _syncBpMonitor(deaths) {
    if (!this.bpPillEl || !this.bpTextEl) return;
    this.bpPillEl.classList.remove('bp-normal', 'bp-garam', 'bp-ambulance', 'bp-critical');
    if (deaths >= 10) {
      this.bpPillEl.classList.add('bp-critical');
      this.bpTextEl.textContent = '240/180 PHONE TOD DE';
    } else if (deaths >= 6) {
      this.bpPillEl.classList.add('bp-ambulance');
      this.bpTextEl.textContent = '190/120 AMBULANCE BULA';
    } else if (deaths >= 3) {
      this.bpPillEl.classList.add('bp-garam');
      this.bpTextEl.textContent = '150/100 GARAM';
    } else {
      this.bpPillEl.classList.add('bp-normal');
      this.bpTextEl.textContent = '120/80 NORMAL';
    }
  }

  setFakeSkipPillVisible(_visible) {
    if (this.btnFakeSkip) {
      this.btnFakeSkip.classList.add('hidden');
    }
  }

  isSettingsOpen() {
    return Boolean(this.settingsModal && !this.settingsModal.classList.contains('hidden'));
  }

  setSettingsOpen(open) {
    if (!this.settingsModal) return;
    if (open) {
      this.syncCareerUi();
    }
    this.settingsModal.classList.toggle('hidden', !open);
    if (this.btnSettings) {
      this.btnSettings.setAttribute('aria-expanded', String(Boolean(open)));
    }
    this._syncModalOpenClass();
    if (open) {
      this.btnCloseSettings?.focus?.();
    }
  }

  isReceiptOpen() {
    return Boolean(this.receiptModal && !this.receiptModal.classList.contains('hidden'));
  }

  setReceiptOpen(open) {
    if (!this.receiptModal) return;
    this.receiptModal.classList.toggle('hidden', !open);
    this._syncModalOpenClass();
    if (open) {
      this.btnCloseReceipt?.focus?.();
    }
  }

  applySettings() {
    this.settings = loadSettings();
    const { controlMode, leftHanded, reducedMotion } = this.settings;
    document.body.classList.toggle('is-left-handed', Boolean(leftHanded));
    document.body.classList.toggle('reduced-motion', Boolean(reducedMotion));

    for (const btn of this.ctrlModeBtns) {
      const active = (btn.dataset.controlMode || 'auto') === controlMode;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (this.btnLeftHanded) {
      this.btnLeftHanded.textContent = leftHanded ? 'ON' : 'OFF';
      this.btnLeftHanded.classList.toggle('is-selected', Boolean(leftHanded));
      this.btnLeftHanded.setAttribute('aria-pressed', String(Boolean(leftHanded)));
    }
    if (this.btnReducedMotion) {
      this.btnReducedMotion.textContent = reducedMotion ? 'ON' : 'OFF';
      this.btnReducedMotion.classList.toggle('is-selected', Boolean(reducedMotion));
      this.btnReducedMotion.setAttribute('aria-pressed', String(Boolean(reducedMotion)));
    }
    this.onSettingsChange?.(this.settings);
  }

  syncStageLayout() {
    if (!this.stageRoot || !this.stageWrapper || !this.stageArea) return;
    const vv = window.visualViewport;
    const vw = Math.round(vv ? vv.width : window.innerWidth || 1280);
    const vh = Math.round(vv ? vv.height : window.innerHeight || 720);
    document.documentElement.style.setProperty('--vv-height', `${vh}px`);

    const rootStyle = getComputedStyle(this.stageRoot);
    const safeLeft = parseFloat(rootStyle.paddingLeft) || 0;
    const safeRight = parseFloat(rootStyle.paddingRight) || 0;
    const safeTop = parseFloat(rootStyle.paddingTop) || 0;
    const safeBottom = parseFloat(rootStyle.paddingBottom) || 0;

    const coarsePrimary = window.matchMedia?.('(pointer: coarse)')?.matches;
    const finePrimary = window.matchMedia?.('(pointer: fine)')?.matches;
    const isPortrait = vh >= vw;
    const isShortLandscape = !isPortrait && vh <= 540;
    const isPhoneSize = vw <= 900 || isShortLandscape;
    const showTouch = Boolean(
      coarsePrimary || (!finePrimary && isPhoneSize) || isShortLandscape || (isPortrait && vw <= 900)
    );

    document.body.classList.toggle('is-touch-enabled', showTouch);
    document.body.classList.toggle('is-touch-hidden', !showTouch);
    document.body.classList.toggle('is-portrait-touch', showTouch && isPortrait);
    document.body.classList.toggle('is-landscape-touch', showTouch && !isPortrait);

    // Dock Middle Ticker Strip (#hud-narrator-box) cleanly below Canvas in Portrait Handheld
    if (this.narratorBoxEl && this.stageRoot && this.touchControlsEl && this.topHud) {
      if (showTouch && isPortrait) {
        if (this.narratorBoxEl.parentElement !== this.stageRoot) {
          this.stageRoot.insertBefore(this.narratorBoxEl, this.touchControlsEl);
        }
      } else if (this.narratorBoxEl.parentElement !== this.topHud) {
        this.topHud.insertBefore(this.narratorBoxEl, this.hudRightEl || null);
      }
    }

    if (showTouch && !isPortrait && isShortLandscape) {
      document.body.classList.remove('touch-mode-outside');
      document.body.classList.add('touch-mode-overlay');
      const availW = Math.max(200, vw - safeLeft - safeRight);
      const availH = Math.max(160, vh - safeTop - safeBottom);
      const fitW = Math.min(availW, Math.floor((availH * 16) / 9));
      const canvasW = Math.max(200, Math.floor(fitW));
      const canvasH = Math.max(120, Math.floor((canvasW * 9) / 16));
      this.stageWrapper.style.width = `${canvasW}px`;
      this.stageWrapper.style.height = `${canvasH}px`;
      this._layoutState = {
        mode: 'landscape-centered',
        showTouch: true,
        vw,
        vh,
        stageWidth: canvasW,
        stageHeight: canvasH,
      };
      return;
    }

    if (showTouch && isPortrait) {
      document.body.classList.remove('touch-mode-outside', 'touch-mode-overlay');
      const hudH =
        this.topHud && !this.topHud.classList.contains('hidden')
          ? this.topHud.getBoundingClientRect().height
          : 44;
      const tickerH = this.narratorBoxEl
        ? Math.max(46, this.narratorBoxEl.getBoundingClientRect().height)
        : 48;
      const availW = Math.max(200, vw - safeLeft - safeRight);
      const minDeckH = Math.min(126, Math.max(92, Math.round(vh * 0.155)));
      const maxPortraitH = Math.max(120, vh - safeTop - safeBottom - hudH - tickerH - minDeckH - 22);
      const fitW = Math.min(availW, Math.floor((maxPortraitH * 16) / 9));
      const canvasW = Math.max(200, Math.floor(fitW));
      const canvasH = Math.max(112, Math.floor((canvasW * 9) / 16));
      this.stageWrapper.style.width = `${canvasW}px`;
      this.stageWrapper.style.height = `${canvasH}px`;
      this._layoutState = {
        mode: 'portrait',
        showTouch: true,
        vw,
        vh,
        stageWidth: canvasW,
        stageHeight: canvasH,
      };
      return;
    }

    const hudH = this.topHud && !this.topHud.classList.contains('hidden') ? this.topHud.getBoundingClientRect().height : 0;
    const hintEl = document.getElementById('controls-hint');
    const hintH = !showTouch && hintEl ? hintEl.getBoundingClientRect().height + 8 : 0;

    const effectiveW = Math.min(vw, 1180);
    const availW = Math.max(180, effectiveW - safeLeft - safeRight - 8);
    const availH = Math.max(120, vh - safeTop - safeBottom - hudH - hintH - 18);
    const maxFitW = Math.min(availW, (availH * 16) / 9);

    let activeTouchMode = 'desktop';
    let fitW = maxFitW;

    if (showTouch && !isPortrait) {
      const leftGutter = this.settings.leftHanded ? 92 : 164;
      const rightGutter = this.settings.leftHanded ? 164 : 92;
      const outsideAvailW = availW - leftGutter - rightGutter;
      const outsideFitW = Math.min(outsideAvailW, (availH * 16) / 9);
      const pref = this.settings.controlMode || 'auto';
      const useOutside =
        pref === 'outside' ||
        (pref === 'auto' && outsideFitW >= maxFitW * 0.85 && outsideFitW >= 300);

      if (useOutside && outsideAvailW >= 240) {
        activeTouchMode = 'outside';
        fitW = Math.max(240, outsideFitW);
      } else {
        activeTouchMode = 'overlay';
        fitW = maxFitW;
      }
    }

    document.body.classList.toggle('touch-mode-outside', activeTouchMode === 'outside');
    document.body.classList.toggle('touch-mode-overlay', activeTouchMode === 'overlay');

    const canvasW = Math.max(180, Math.floor(fitW));
    const canvasH = Math.max(101, Math.floor((canvasW * 9) / 16));
    this.stageWrapper.style.width = `${canvasW}px`;
    this.stageWrapper.style.height = `${canvasH}px`;
    this._layoutState = {
      mode: activeTouchMode,
      showTouch,
      vw,
      vh,
      stageWidth: canvasW,
      stageHeight: canvasH,
    };
  }

  getLayoutState() {
    return { ...this._layoutState, settings: { ...this.settings } };
  }

  setNarrator(text) {
    this._baseNarratorLine = text || '';
    clearTimeout(this._tickerRevertTimer);
    if (this.narratorTagEl) this.narratorTagEl.textContent = 'NARRATOR:';
    this.narratorBoxEl?.classList.remove('narrator-box--roast', 'narrator-box--clue');
    if (this.narratorTextEl.textContent === text) return;
    this.narratorTextEl.textContent = text;
    this.narratorBoxEl.classList.remove('narrator-pop');
    void this.narratorBoxEl.offsetWidth;
    this.narratorBoxEl.classList.add('narrator-pop');
  }

  setMutedState(muted) {
    const icon = muted ? '🔇' : '🔊';
    if (this.btnMenuMute) {
      this.btnMenuMute.textContent = icon;
      this.btnMenuMute.setAttribute('aria-pressed', String(muted));
    }
    if (this.btnHudMute) {
      this.btnHudMute.textContent = icon;
      this.btnHudMute.setAttribute('aria-pressed', String(muted));
    }
  }

  setShameReplayVisible(visible) {
    this.shameBadge.classList.toggle('hidden', !visible);
  }

  setAiDemoActive(active) {
    this.aiDemoBadge?.classList.toggle('hidden', !active);
  }

  _formatProofTime(seconds = 0) {
    const s = Math.max(0, Number(seconds) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
  }

  _setNextBtnMarkup(labelText) {
    if (!this.btnBannerNext) return;
    this.btnBannerNext.innerHTML = `${labelText} <span class="next-key-badge">SPACE</span>`;
  }

  showClearBanner({
    title,
    deaths,
    ghosts,
    elapsedSec = 0,
    predictionsBroken = 0,
    verdict = '',
    levelCode = '',
    hasNext,
    hasBpReport = false,
    assisted = false,
    levelSlug = null,
    onReplay,
    onNext,
    onWatchStory = null,
  }) {
    const paddedDeaths = String(Math.max(0, Number(deaths) || 0)).padStart(2, '0');
    const formattedTime = this._formatProofTime(elapsedSec);
    const brokenStr = String(Math.max(0, Number(predictionsBroken) || 0)).padStart(2, '0');
    const tagCode = levelCode || this.levelCodeEl?.textContent?.split('/')?.[0]?.trim() || 'LVL';
    const verdictText =
      verdict ||
      (i18n.isHinglish()
        ? 'Paar toh kar liya, par agla kamra itna seedha nahi hai.'
        : 'Survived. Next chamber already learned your rhythm.');

    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('stage_clear_eyebrow');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.textContent = i18n.t('proof_assisted_badge');
      this.proofAssistedTagEl.classList.toggle('hidden', !assisted);
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = tagCode;
    }
    this.bannerTitle.textContent = title;
    this.bannerStats.textContent = `Deaths: ${paddedDeaths} | Time: ${formattedTime} | Shame Ghosts: ${String(
      ghosts
    ).padStart(2, '0')}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = formattedTime;
    if (this.proofBrokenEl) this.proofBrokenEl.textContent = brokenStr;
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = i18n.isHinglish() ? 'BAAP.AI' : 'OVERMIND.AI';
    }
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent = verdictText;
    }

    if (this.seasonCompleteBox) {
      this.seasonCompleteBox.classList.add('hidden');
      this.seasonCompleteBox.innerHTML = '';
    }
    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_roast');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        const copyText = `PROOF OF KALESH [${tagCode}] — ${title} | 💀 ${paddedDeaths} | ⏱ ${formattedTime} | "${verdictText}" — Play KALESH: https://kalesh-thegame.pages.dev`;
        try {
          navigator.clipboard?.writeText?.(copyText)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_roast_copied'), 2200);
      };
    }
    if (this.btnBannerBp) {
      if (hasBpReport) {
        this.btnBannerBp.classList.remove('hidden');
        this.btnBannerBp.onclick = (e) => {
          e.stopPropagation();
          this.shareBpReport({ levelSlug });
        };
      } else {
        this.btnBannerBp.classList.add('hidden');
        this.btnBannerBp.onclick = null;
      }
    }
    if (this.btnBannerShare) {
      this.btnBannerShare.classList.add('hidden');
      this.btnBannerShare.onclick = null;
    }
    if (this.btnBannerReceipt) {
      this.btnBannerReceipt.classList.add('hidden');
      this.btnBannerReceipt.onclick = null;
    }
    if (this.btnBannerStory) {
      if (typeof onWatchStory === 'function') {
        this.btnBannerStory.classList.remove('hidden');
        this.btnBannerStory.onclick = (e) => {
          e.stopPropagation();
          this.audio.unlock();
          this.audio.play('click');
          this.hideClearBanner();
          onWatchStory();
        };
      } else {
        this.btnBannerStory.classList.add('hidden');
        this.btnBannerStory.onclick = null;
      }
    }
    if (this.btnBannerLevels) {
      if (!hasNext) {
        this.btnBannerLevels.classList.remove('hidden');
        this.btnBannerLevels.onclick = () => {
          this.audio.unlock();
          this.audio.play('click');
          this.hideClearBanner();
          this.setDrawerOpen(true);
        };
      } else {
        this.btnBannerLevels.classList.add('hidden');
      }
    }

    this.btnBannerReplay.textContent = i18n.t('banner_replay');
    this.btnBannerNext.classList.toggle('hidden', !hasNext);
    this._setNextBtnMarkup(i18n.t('banner_next'));

    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplay === 'function') onReplay();
    };
    this.btnBannerNext.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onNext === 'function') onNext();
    };

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  showGrandVictory({
    levels = [],
    deaths = 0,
    ghosts = 0,
    elapsedSec = 0,
    predictionsBroken = 0,
    archetype = 'AAM_AADMI',
    assisted = false,
    onStartDaily = null,
    onReplay,
    onReplayKalesh,
    onOpenLevels,
  }) {
    const summary = summarizeProgress(levels, Math.max(0, levels.length - 1));
    const paddedDeaths = String(Math.max(0, Number(summary.careerDeaths) || 0)).padStart(2, '0');
    const campaignTimeSec = Math.max(Number(elapsedSec) || 0, Number(summary.totalCampaignTimeSec) || 0);
    const formattedCampaignTime = this._formatProofTime(campaignTimeSec);
    const totalBroken = Math.max(Number(predictionsBroken) || 0, Number(summary.totalPredictionsBroken) || 0);

    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('banner_eyebrow_victory');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.textContent = i18n.t('proof_assisted_badge');
      this.proofAssistedTagEl.classList.toggle('hidden', !assisted);
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = '45 / 45';
    }
    this.bannerTitle.textContent = i18n.t('banner_title_victory');
    this.bannerStats.textContent = `Campaign Deaths: ${paddedDeaths} | Time: ${formattedCampaignTime} | Archetype: ${archetype}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = formattedCampaignTime;
    if (this.proofBrokenEl) this.proofBrokenEl.textContent = String(totalBroken).padStart(2, '0');
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = i18n.isHinglish() ? 'BAAP.AI' : 'OVERMIND.AI';
    }
    const signOff = i18n.isHinglish()
      ? 'System hang ho gaya bhai. Tu sach mein unpredictable nikla — ab Daily Kalesh khel!'
      : 'Model corrupted. Pattern unclassifiable. I cannot predict you anymore — go try Daily Kalesh.';
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent = signOff;
    }

    if (this.seasonCompleteBox) {
      this.seasonCompleteBox.innerHTML = `
        <div><strong>FINAL PROOF OF KALESH:</strong> ${summary.clearedCount} / ${summary.totalPlayable} Chambers</div>
        <div><strong>Final Archetype:</strong> ${archetype} (${summary.rankTitle})</div>
        <div><strong>LVL 45 Clear:</strong> ${deaths}💀 · ${this._formatProofTime(elapsedSec)} · Ghosts: ${ghosts}</div>
      `;
      this.seasonCompleteBox.classList.remove('hidden');
    }

    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_full_roast');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        const copyText = `FINAL PROOF OF KALESH (45/45) | 💀 ${summary.careerDeaths} Deaths | ⏱ ${formattedCampaignTime} | Archetype: ${archetype} | Predictions Broken: ${totalBroken} | "${signOff}" — https://kalesh-thegame.pages.dev`;
        try {
          navigator.clipboard?.writeText?.(copyText)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_roast_copied'), 2400);
      };
    }
    if (this.btnBannerBp) {
      this.btnBannerBp.classList.remove('hidden');
      this.btnBannerBp.onclick = (e) => {
        e.stopPropagation();
        this.shareBpReport({ levelSlug: 'origami_overmind' });
      };
    }
    if (this.btnBannerShare) this.btnBannerShare.classList.add('hidden');
    if (this.btnBannerReceipt) this.btnBannerReceipt.classList.add('hidden');
    if (this.btnBannerStory) this.btnBannerStory.classList.add('hidden');
    if (this.btnBannerLevels) {
      this.btnBannerLevels.classList.remove('hidden');
      this.btnBannerLevels.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        if (typeof onOpenLevels === 'function') onOpenLevels();
        else this.setDrawerOpen(true);
      };
    }

    this.btnBannerReplay.textContent = i18n.t('banner_replay');
    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplay === 'function') onReplay();
    };

    if (this.btnBannerNext) {
      this.btnBannerNext.classList.remove('hidden');
      this._setNextBtnMarkup(i18n.t('btn_play_daily_kalesh'));
      this.btnBannerNext.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        this._setNextBtnMarkup(i18n.t('banner_next'));
        if (typeof onStartDaily === 'function') onStartDaily();
        else if (typeof onReplayKalesh === 'function') onReplayKalesh();
      };
    }

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  showDailyComplete({
    dailyRun,
    onReplayDaily,
    onBackToCampaign,
    onOpenLevels,
  }) {
    const d = dailyRun || {};
    const paddedDeaths = String(Math.max(0, Number(d.totalDeaths) || 0)).padStart(2, '0');
    const timeStr = formatDailyDuration(d.totalTimeSec || 0);
    const modLabel = i18n.pick(d.modifierLabelEn || d.modifierId, d.modifierLabelHi || d.modifierId);
    const copyCardStr = buildDailyCardText({
      dateKey: d.dateKey,
      modifierId: d.modifierId,
      deaths: d.totalDeaths || 0,
      elapsedSec: d.totalTimeSec || 0,
      parMet: d.parMet,
    });

    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('banner_eyebrow_daily');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.classList.add('hidden');
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = d.dateKey || 'DAILY';
    }
    this.bannerTitle.textContent = i18n.t('banner_title_daily');
    this.bannerStats.textContent = `Daily Deaths: ${paddedDeaths} | Time: ${timeStr} | ${d.verdict || ''}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = timeStr;
    if (this.proofBrokenEl) this.proofBrokenEl.textContent = '03';
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = modLabel;
    }
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent =
        d.verdict || (i18n.isHinglish() ? 'Aaj ka Daily Kalesh khatam!' : 'Daily gauntlet cleared!');
    }

    if (this.seasonCompleteBox) {
      const best = d.savedDaily;
      this.seasonCompleteBox.innerHTML = `
        <div><strong>Gauntlet:</strong> ${(d.levelCodes || []).join(' → ')}</div>
        <div><strong>Modifier:</strong> ${modLabel} (${d.verdict || 'CLEARED'})</div>
        <div><strong>Today's Best:</strong> ${best ? `${best.bestDeaths}💀 · ${formatDailyDuration(best.bestTimeSec)}` : `${d.totalDeaths || 0}💀 · ${timeStr}`}</div>
      `;
      this.seasonCompleteBox.classList.remove('hidden');
    }

    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_daily_card');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        try {
          navigator.clipboard?.writeText?.(copyCardStr)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_daily_copied'), 2400);
      };
    }
    if (this.btnBannerBp) this.btnBannerBp.classList.add('hidden');
    if (this.btnBannerShare) this.btnBannerShare.classList.add('hidden');
    if (this.btnBannerReceipt) this.btnBannerReceipt.classList.add('hidden');
    if (this.btnBannerStory) this.btnBannerStory.classList.add('hidden');
    if (this.btnBannerLevels) {
      this.btnBannerLevels.classList.remove('hidden');
      this.btnBannerLevels.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        if (typeof onOpenLevels === 'function') onOpenLevels();
        else this.setDrawerOpen(true);
      };
    }

    this.btnBannerReplay.textContent = i18n.pick('Replay Daily', 'Phir Se Daily');
    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplayDaily === 'function') onReplayDaily();
    };

    if (this.btnBannerNext) {
      this.btnBannerNext.classList.remove('hidden');
      this._setNextBtnMarkup(i18n.pick('CAMPAIGN →', 'CAMPAIGN →'));
      this.btnBannerNext.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        this._setNextBtnMarkup(i18n.t('banner_next'));
        if (typeof onBackToCampaign === 'function') onBackToCampaign();
      };
    }

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  showSeasonComplete({
    levels = [],
    deaths = 0,
    ghosts = 0,
    elapsedSec = 0,
    predictionsBroken = 0,
    assisted = false,
    hasNext = false,
    onNext = null,
    onReplay,
    onReplayKalesh,
    onOpenLevels,
  }) {
    const summary = summarizeProgress(levels, Math.max(0, levels.length - 1));
    const paddedDeaths = String(Math.max(0, Number(deaths) || 0)).padStart(2, '0');
    const formattedTime = this._formatProofTime(elapsedSec);
    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('banner_eyebrow_s1');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.textContent = i18n.t('proof_assisted_badge');
      this.proofAssistedTagEl.classList.toggle('hidden', !assisted);
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = 'CH 1 · LVL 15';
    }
    this.bannerTitle.textContent = i18n.t('banner_title_s1');
    this.bannerStats.textContent = `Final Room Deaths: ${paddedDeaths} | Shame Ghosts: ${String(
      ghosts
    ).padStart(2, '0')}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = formattedTime;
    if (this.proofBrokenEl) {
      this.proofBrokenEl.textContent = String(Math.max(0, Number(predictionsBroken) || 0)).padStart(2, '0');
    }
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = i18n.isHinglish() ? 'BAAP.AI' : 'OVERMIND.AI';
    }
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent = i18n.isHinglish()
        ? 'Chapter 1 toh nikal liya... ab Chapter 2 mein engine khud dhokha dega.'
        : 'Chapter 1 survived. Chapter 2 rewires the rules against you.';
    }

    if (this.seasonCompleteBox) {
      this.seasonCompleteBox.innerHTML = `
        <div><strong>Cleared:</strong> ${summary.clearedCount} / ${summary.totalPlayable} Chambers</div>
        <div><strong>Career Deaths:</strong> ☠ ${summary.careerDeaths} (${summary.rankTitle})</div>
        <div><strong>Hardest Trauma:</strong> ${summary.hardestLevelName}</div>
      `;
      this.seasonCompleteBox.classList.remove('hidden');
    }

    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_roast');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        const copyText = `KALESH CHAPTER 1 CLEARED! Career Deaths: ☠ ${summary.careerDeaths} (${summary.rankTitle}) — Play KALESH: https://kalesh-thegame.pages.dev`;
        try {
          navigator.clipboard?.writeText?.(copyText)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_roast_copied'), 2200);
      };
    }
    if (this.btnBannerBp) {
      this.btnBannerBp.classList.remove('hidden');
      this.btnBannerBp.onclick = (e) => {
        e.stopPropagation();
        this.shareBpReport();
      };
    }
    if (this.btnBannerShare) {
      this.btnBannerShare.classList.add('hidden');
      this.btnBannerShare.onclick = null;
    }
    if (this.btnBannerReceipt) {
      this.btnBannerReceipt.classList.add('hidden');
      this.btnBannerReceipt.onclick = null;
    }
    if (this.btnBannerLevels) {
      this.btnBannerLevels.classList.remove('hidden');
      this.btnBannerLevels.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        if (typeof onOpenLevels === 'function') onOpenLevels();
        else this.setDrawerOpen(true);
      };
    }
    if (this.btnBannerStory) {
      this.btnBannerStory.classList.add('hidden');
      this.btnBannerStory.onclick = null;
    }

    this.btnBannerReplay.textContent = i18n.t('banner_replay');
    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplay === 'function') onReplay();
    };

    if (this.btnBannerNext) {
      this.btnBannerNext.classList.remove('hidden');
      if (hasNext && typeof onNext === 'function') {
        this._setNextBtnMarkup(i18n.t('banner_enter_ch2'));
        this.btnBannerNext.onclick = () => {
          this.audio.unlock();
          this.audio.play('click');
          this.hideClearBanner();
          this._setNextBtnMarkup(i18n.t('banner_next'));
          onNext();
        };
      } else {
        this._setNextBtnMarkup(i18n.t('banner_replay_all'));
        this.btnBannerNext.onclick = () => {
          this.audio.unlock();
          this.audio.play('click');
          this.hideClearBanner();
          this._setNextBtnMarkup(i18n.t('banner_next'));
          if (typeof onReplayKalesh === 'function') onReplayKalesh();
        };
      }
    }

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  showGrandVictory({
    levels = [],
    deaths = 0,
    ghosts = 0,
    elapsedSec = 0,
    predictionsBroken = 0,
    archetype = 'AAM_AADMI',
    assisted = false,
    onStartDaily = null,
    onReplay,
    onReplayKalesh,
    onOpenLevels,
  }) {
    const summary = summarizeProgress(levels, Math.max(0, levels.length - 1));
    const paddedDeaths = String(Math.max(0, Number(summary.careerDeaths) || 0)).padStart(2, '0');
    const campaignTimeSec = Math.max(Number(elapsedSec) || 0, Number(summary.totalCampaignTimeSec) || 0);
    const formattedCampaignTime = this._formatProofTime(campaignTimeSec);
    const totalBroken = Math.max(Number(predictionsBroken) || 0, Number(summary.totalPredictionsBroken) || 0);

    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('banner_eyebrow_victory');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.textContent = i18n.t('proof_assisted_badge');
      this.proofAssistedTagEl.classList.toggle('hidden', !assisted);
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = '45 / 45';
    }
    this.bannerTitle.textContent = i18n.t('banner_title_victory');
    this.bannerStats.textContent = `Campaign Deaths: ${paddedDeaths} | Time: ${formattedCampaignTime} | Archetype: ${archetype}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = formattedCampaignTime;
    if (this.proofBrokenEl) this.proofBrokenEl.textContent = String(totalBroken).padStart(2, '0');
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = i18n.isHinglish() ? 'BAAP.AI' : 'OVERMIND.AI';
    }
    const signOff = i18n.isHinglish()
      ? 'System hang ho gaya bhai. Tu sach mein unpredictable nikla — ab Daily Kalesh khel!'
      : 'Model corrupted. Pattern unclassifiable. I cannot predict you anymore — go try Daily Kalesh.';
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent = signOff;
    }

    if (this.seasonCompleteBox) {
      this.seasonCompleteBox.innerHTML = `
        <div><strong>FINAL PROOF OF KALESH:</strong> ${summary.clearedCount} / ${summary.totalPlayable} Chambers</div>
        <div><strong>Final Archetype:</strong> ${archetype} (${summary.rankTitle})</div>
        <div><strong>LVL 45 Clear:</strong> ${deaths}💀 · ${this._formatProofTime(elapsedSec)} · Ghosts: ${ghosts}</div>
      `;
      this.seasonCompleteBox.classList.remove('hidden');
    }

    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_full_roast');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        const copyText = `FINAL PROOF OF KALESH (45/45) | 💀 ${summary.careerDeaths} Deaths | ⏱ ${formattedCampaignTime} | Archetype: ${archetype} | Predictions Broken: ${totalBroken} | "${signOff}" — https://kalesh-thegame.pages.dev`;
        try {
          navigator.clipboard?.writeText?.(copyText)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_roast_copied'), 2400);
      };
    }
    if (this.btnBannerBp) {
      this.btnBannerBp.classList.remove('hidden');
      this.btnBannerBp.onclick = (e) => {
        e.stopPropagation();
        this.shareBpReport({ levelSlug: 'origami_overmind' });
      };
    }
    if (this.btnBannerShare) this.btnBannerShare.classList.add('hidden');
    if (this.btnBannerReceipt) this.btnBannerReceipt.classList.add('hidden');
    if (this.btnBannerStory) this.btnBannerStory.classList.add('hidden');
    if (this.btnBannerLevels) {
      this.btnBannerLevels.classList.remove('hidden');
      this.btnBannerLevels.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        if (typeof onOpenLevels === 'function') onOpenLevels();
        else this.setDrawerOpen(true);
      };
    }

    this.btnBannerReplay.textContent = i18n.t('banner_replay');
    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplay === 'function') onReplay();
    };

    if (this.btnBannerNext) {
      this.btnBannerNext.classList.remove('hidden');
      this._setNextBtnMarkup(i18n.t('btn_play_daily_kalesh'));
      this.btnBannerNext.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        this._setNextBtnMarkup(i18n.t('banner_next'));
        if (typeof onStartDaily === 'function') onStartDaily();
        else if (typeof onReplayKalesh === 'function') onReplayKalesh();
      };
    }

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  showDailyComplete({
    dailyRun,
    onReplayDaily,
    onBackToCampaign,
    onOpenLevels,
  }) {
    const d = dailyRun || {};
    const paddedDeaths = String(Math.max(0, Number(d.totalDeaths) || 0)).padStart(2, '0');
    const timeStr = formatDailyDuration(d.totalTimeSec || 0);
    const modLabel = i18n.pick(d.modifierLabelEn || d.modifierId, d.modifierLabelHi || d.modifierId);
    const copyCardStr = buildDailyCardText({
      dateKey: d.dateKey,
      modifierId: d.modifierId,
      deaths: d.totalDeaths || 0,
      elapsedSec: d.totalTimeSec || 0,
      parMet: d.parMet,
    });

    if (this.bannerEyebrow) {
      this.bannerEyebrow.textContent = i18n.t('banner_eyebrow_daily');
    }
    if (this.proofAssistedTagEl) {
      this.proofAssistedTagEl.classList.add('hidden');
    }
    if (this.proofLevelTagEl) {
      this.proofLevelTagEl.textContent = d.dateKey || 'DAILY';
    }
    this.bannerTitle.textContent = i18n.t('banner_title_daily');
    this.bannerStats.textContent = `Daily Deaths: ${paddedDeaths} | Time: ${timeStr} | ${d.verdict || ''}`;
    if (this.proofDeathsEl) this.proofDeathsEl.textContent = paddedDeaths;
    if (this.proofTimeEl) this.proofTimeEl.textContent = timeStr;
    if (this.proofBrokenEl) this.proofBrokenEl.textContent = '03';
    if (this.proofVerdictTagEl) {
      this.proofVerdictTagEl.textContent = modLabel;
    }
    if (this.proofVerdictTextEl) {
      this.proofVerdictTextEl.textContent =
        d.verdict || (i18n.isHinglish() ? 'Aaj ka Daily Kalesh khatam!' : 'Daily gauntlet cleared!');
    }

    if (this.seasonCompleteBox) {
      const best = d.savedDaily;
      this.seasonCompleteBox.innerHTML = `
        <div><strong>Gauntlet:</strong> ${(d.levelCodes || []).join(' → ')}</div>
        <div><strong>Modifier:</strong> ${modLabel} (${d.verdict || 'CLEARED'})</div>
        <div><strong>Today's Best:</strong> ${best ? `${best.bestDeaths}💀 · ${formatDailyDuration(best.bestTimeSec)}` : `${d.totalDeaths || 0}💀 · ${timeStr}`}</div>
      `;
      this.seasonCompleteBox.classList.remove('hidden');
    }

    if (this.btnBannerCopyRoast) {
      this.btnBannerCopyRoast.textContent = i18n.t('btn_copy_daily_card');
      this.btnBannerCopyRoast.onclick = (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        try {
          navigator.clipboard?.writeText?.(copyCardStr)?.catch?.(() => {});
        } catch {}
        this.showToast(i18n.t('toast_daily_copied'), 2400);
      };
    }
    if (this.btnBannerBp) this.btnBannerBp.classList.add('hidden');
    if (this.btnBannerShare) this.btnBannerShare.classList.add('hidden');
    if (this.btnBannerReceipt) this.btnBannerReceipt.classList.add('hidden');
    if (this.btnBannerStory) this.btnBannerStory.classList.add('hidden');
    if (this.btnBannerLevels) {
      this.btnBannerLevels.classList.remove('hidden');
      this.btnBannerLevels.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        if (typeof onOpenLevels === 'function') onOpenLevels();
        else this.setDrawerOpen(true);
      };
    }

    this.btnBannerReplay.textContent = i18n.pick('Replay Daily', 'Phir Se Daily');
    this.btnBannerReplay.onclick = () => {
      this.audio.unlock();
      this.audio.play('click');
      this.hideClearBanner();
      if (typeof onReplayDaily === 'function') onReplayDaily();
    };

    if (this.btnBannerNext) {
      this.btnBannerNext.classList.remove('hidden');
      this._setNextBtnMarkup(i18n.pick('CAMPAIGN →', 'CAMPAIGN →'));
      this.btnBannerNext.onclick = () => {
        this.audio.unlock();
        this.audio.play('click');
        this.hideClearBanner();
        this._setNextBtnMarkup(i18n.t('banner_next'));
        if (typeof onBackToCampaign === 'function') onBackToCampaign();
      };
    }

    this.clearBanner.classList.remove('hidden');
    this._syncModalOpenClass();
  }

  hideClearBanner() {
    this.clearBanner.classList.add('hidden');
    this._setNextBtnMarkup(i18n.t('banner_next'));
    this._syncModalOpenClass();
  }

  /**
   * Fourth-wall HUD manipulation API for future troll levels.
   */
  setHudMode({ detached = false, flipped = false, hidden = false, narratorText } = {}) {
    this.topHud.classList.toggle('hud-detached', Boolean(detached));
    this.topHud.classList.toggle('hud-flipped', Boolean(flipped));
    this.topHud.classList.toggle('hud-hidden', Boolean(hidden));
    if (typeof narratorText === 'string') {
      this.setNarrator(narratorText);
    }
  }

  /**
   * Spawns a fourth-wall HTML popup inside the 16:9 stage overlay.
   */
  spawnTrapPopup({ id, xPct = 50, yPct = 50, title, body, buttons = [] }) {
    this.removeTrap(id);

    const card = document.createElement('div');
    card.className = 'ui-trap-popup';
    card.style.left = `${xPct}%`;
    card.style.top = `${yPct}%`;

    const h = document.createElement('h3');
    h.className = 'ui-trap-title';
    h.textContent = title || 'SYSTEM NOTICE';
    card.appendChild(h);

    if (body) {
      const p = document.createElement('p');
      p.className = 'ui-trap-body';
      p.textContent = body;
      card.appendChild(p);
    }

    const actions = document.createElement('div');
    actions.className = 'ui-trap-actions';

    for (const btnCfg of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const variantClass = btnCfg.variant ? `ink-btn--${btnCfg.variant}` : '';
      btn.className = `ink-btn ${variantClass}`.trim();
      btn.textContent = btnCfg.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        if (typeof btnCfg.onClick === 'function') {
          btnCfg.onClick({ id, element: card });
        }
      });
      actions.appendChild(btn);
    }

    card.appendChild(actions);
    this.trapLayer.appendChild(card);
    this._activeTraps.set(id, card);
    return card;
  }

  mountTrapElement(id, element) {
    this.removeTrap(id);
    this.trapLayer.appendChild(element);
    this._activeTraps.set(id, element);
    this._syncModalOpenClass();
    return element;
  }

  removeTrap(id) {
    const existing = this._activeTraps.get(id);
    if (existing) {
      existing.remove();
      this._activeTraps.delete(id);
    }
    this._syncModalOpenClass();
  }

  clearTraps() {
    this.trapLayer.innerHTML = '';
    this._activeTraps.clear();
    this._widgetStacks = null;
    this.clearWidgets('attempt');
    this._syncModalOpenClass();
  }

  isHudControlDisabled(key) {
    return Boolean(this._burnedHud?.[key]);
  }

  setBurnedHudControls(partial = {}) {
    this._burnedHud = {
      ...this._burnedHud,
      ...(partial || {}),
    };
    const syncEl = (el, disabled) => {
      if (!el) return;
      el.disabled = Boolean(disabled);
      el.classList.toggle('is-hud-burned', Boolean(disabled));
      el.setAttribute('aria-disabled', String(Boolean(disabled)));
    };
    syncEl(this.btnHudMute, this._burnedHud.sound);
    syncEl(this.btnSettings, this._burnedHud.pause);
    syncEl(this.btnRestart, this._burnedHud.restart);
    const clueBtn = this.clueSlotEl?.querySelector('#btn-clue');
    syncEl(clueBtn, this._burnedHud.clue);
  }

  clearLevelUi() {
    this.setHudMode({ detached: false, flipped: false, hidden: false });
    this.setBurnedHudControls({ sound: false, pause: false, clue: false, restart: false });
    this.clearTraps();
    this.clearWidgets();
    this.hideClueButton();
    this.hideClueHint();
    this.hideSkipButton();
    this.setDeathSharePillVisible(false);
    this.setDeathCounterGlitch(null);
    this.setEasyModeBaitState({ visible: false });
    this.setAction3dButton('none');
  }

  setAction3dButton(mode = 'none') {
    const btn = this.btnAction3d;
    if (!btn) return;
    btn.classList.remove('is-mode-zshift', 'is-mode-rotate', 'is-pressed');
    if (mode === 'zshift') {
      btn.textContent = '⇄ 3D';
      btn.setAttribute('aria-label', i18n.pick('Shift Z-Lane (S / Down / Shift)', 'Lane Badal (S / Down / Shift)'));
      btn.classList.add('is-mode-zshift');
      btn.classList.remove('hidden');
    } else if (mode === 'rotate') {
      btn.textContent = '↻ 90°';
      btn.setAttribute('aria-label', i18n.pick('Rotate World 90 degrees (Q / E)', 'Duniya 90° Ghumaa (Q / E)'));
      btn.classList.add('is-mode-rotate');
      btn.classList.remove('hidden');
    } else {
      btn.classList.add('hidden');
    }
  }

  // =========================================================
  // REUSABLE CLUE HUD BUTTON & HINGLISH HINT PILL (1.10)
  // =========================================================
  showClueButton({ label = 'CLUE? 🤡', keyHint = 'H', revealed = false, onTrigger } = {}) {
    if (!this.clueSlotEl) return null;
    let btn = this.clueSlotEl.querySelector('#btn-clue');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'btn-clue';
      btn.type = 'button';
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      this.clueSlotEl.prepend(btn);
    }

    btn.className = `ink-btn ink-btn--clue ${revealed ? 'is-revealed' : ''}`.trim();
    btn.textContent = keyHint ? `${label} (${keyHint})` : label;
    btn.title = 'Reveal Hint (H)';
    btn.disabled = Boolean(this._burnedHud?.clue);
    btn.classList.toggle('is-hud-burned', Boolean(this._burnedHud?.clue));
    btn.setAttribute('aria-disabled', String(Boolean(this._burnedHud?.clue)));
    btn.onclick = (e) => {
      e.stopPropagation();
      if (this.isHudControlDisabled('clue')) return;
      this.audio.unlock();
      btn.blur();
      if (typeof onTrigger === 'function') onTrigger();
    };

    this.clueSlotEl.classList.remove('hidden');
    return btn;
  }

  hideClueButton() {
    if (!this.clueSlotEl) return;
    const btn = this.clueSlotEl.querySelector('#btn-clue');
    if (btn) btn.remove();
    if (this.clueSlotEl.children.length === 0) {
      this.clueSlotEl.classList.add('hidden');
    }
  }

  isClueButtonVisible() {
    return Boolean(
      this.clueSlotEl &&
      !this.clueSlotEl.classList.contains('hidden') &&
      this.clueSlotEl.querySelector('#btn-clue')
    );
  }

  showClueHint({ text, badge = 'CLUE', onDismiss, onWatchAiDemo = null } = {}) {
    if (!this.clueHintEl) return null;
    this.clueHintEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'clue-hint-card';

    const tag = document.createElement('span');
    tag.className = 'clue-hint-badge';
    tag.textContent = badge;
    card.appendChild(tag);

    const msg = document.createElement('span');
    msg.className = 'clue-hint-text';
    msg.textContent = text || '';
    card.appendChild(msg);

    if (typeof onWatchAiDemo === 'function') {
      const demoBtn = document.createElement('button');
      demoBtn.type = 'button';
      demoBtn.className = 'clue-hint-demo-btn';
      demoBtn.textContent = '🤖 AI BOT DEMO';
      demoBtn.setAttribute('aria-label', 'Watch deterministic AI bot clear this level');
      demoBtn.addEventListener('mousedown', (e) => e.preventDefault());
      demoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.audio.play('click');
        demoBtn.blur();
        this.hideClueHint();
        onWatchAiDemo();
      });
      card.appendChild(demoBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'clue-hint-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Dismiss clue');
    closeBtn.addEventListener('mousedown', (e) => e.preventDefault());
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.audio.play('click');
      closeBtn.blur();
      this.hideClueHint();
      if (typeof onDismiss === 'function') onDismiss();
    });
    card.appendChild(closeBtn);

    this.clueHintEl.appendChild(card);
    this.clueHintEl.classList.remove('hidden');

    if (this._layoutState?.mode === 'portrait' && this.narratorBoxEl && this.narratorTextEl) {
      clearTimeout(this._tickerRevertTimer);
      if (this.narratorTagEl) this.narratorTagEl.textContent = `${badge}:`;
      this.narratorTextEl.textContent = text || '';
      this.narratorBoxEl.classList.remove('narrator-box--roast');
      this.narratorBoxEl.classList.add('narrator-box--clue');
      if (this.btnNarratorAiDemo) {
        if (typeof onWatchAiDemo === 'function') {
          this.btnNarratorAiDemo.classList.remove('hidden');
          this.btnNarratorAiDemo.onclick = (e) => {
            e.stopPropagation();
            this.audio.unlock();
            this.audio.play('click');
            this.hideClueHint();
            onWatchAiDemo();
          };
        } else {
          this.btnNarratorAiDemo.classList.add('hidden');
          this.btnNarratorAiDemo.onclick = null;
        }
      }
    } else if (this.btnNarratorAiDemo) {
      this.btnNarratorAiDemo.classList.add('hidden');
      this.btnNarratorAiDemo.onclick = null;
    }
    return card;
  }

  hideClueHint() {
    if (!this.clueHintEl) return;
    this.clueHintEl.innerHTML = '';
    this.clueHintEl.classList.add('hidden');
    if (this.btnNarratorAiDemo) {
      this.btnNarratorAiDemo.classList.add('hidden');
      this.btnNarratorAiDemo.onclick = null;
    }
    if (this.narratorBoxEl?.classList.contains('narrator-box--clue')) {
      this.narratorBoxEl.classList.remove('narrator-box--clue');
      if (this.narratorTagEl) this.narratorTagEl.textContent = 'NARRATOR:';
      if (this.narratorTextEl && this._baseNarratorLine) {
        this.narratorTextEl.textContent = this._baseNarratorLine;
      }
    }
  }

  isClueHintVisible() {
    return Boolean(
      this.clueHintEl &&
      !this.clueHintEl.classList.contains('hidden') &&
      this.clueHintEl.querySelector('.clue-hint-card')
    );
  }

  // =========================================================
  // REUSABLE PAPER-INK INTERACTIVE WIDGETS (1.5)
  // =========================================================
  createButton(cfg) {
    return this.addWidget('button', cfg);
  }

  createSlider(cfg) {
    return this.addWidget('slider', cfg);
  }

  createToggle(cfg) {
    return this.addWidget('toggle', cfg);
  }

  createBar(cfg) {
    return this.addWidget('bar', cfg);
  }

  addWidget(type, cfg = {}) {
    const id = cfg.id || `widget_${type}_${this._widgets.size + 1}`;
    const scope = cfg.scope === 'level' ? 'level' : 'attempt';
    this.removeWidget(id);

    const cleanups = [];
    let controller = null;

    if (type === 'button') {
      controller = this._buildButtonWidget(id, cfg, cleanups);
    } else if (type === 'slider') {
      controller = this._buildSliderWidget(id, cfg, cleanups);
    } else if (type === 'toggle') {
      controller = this._buildToggleWidget(id, cfg, cleanups);
    } else if (type === 'bar') {
      controller = this._buildBarWidget(id, cfg);
    } else {
      throw new Error(`Unsupported widget type: ${type}`);
    }

    const root = controller.element;
    this._mountWidgetElement(root, cfg);

    if (cfg.keyAlias && typeof controller.trigger === 'function') {
      cleanups.push(
        this._bindKeyAlias(cfg.keyAlias, () => {
          if (!root.disabled) controller.trigger();
        })
      );
    }

    const record = {
      id,
      type,
      scope,
      dock: cfg.dock || null,
      element: root,
      controller,
      dispose: () => {
        for (const fn of cleanups) fn();
        root.remove();
        if (this.clueSlotEl && this.clueSlotEl.children.length === 0) {
          this.clueSlotEl.classList.add('hidden');
        }
      },
    };
    this._widgets.set(id, record);
    return controller;
  }

  removeWidget(id) {
    const rec = this._widgets.get(id);
    if (!rec) return;
    rec.dispose();
    this._widgets.delete(id);
  }

  clearWidgets(scope = null) {
    for (const [id, rec] of [...this._widgets.entries()]) {
      if (scope && rec.scope !== scope) continue;
      rec.dispose();
      this._widgets.delete(id);
    }
    if (this._widgetStacks) {
      for (const [stackKey, container] of [...this._widgetStacks.entries()]) {
        if (container.children.length === 0) {
          container.remove();
          this._widgetStacks.delete(stackKey);
        }
      }
    }
  }

  _mountWidgetElement(el, cfg) {
    if (cfg.dock === 'hud' && this.clueSlotEl) {
      el.classList.add('ui-widget--docked');
      this.clueSlotEl.appendChild(el);
      this.clueSlotEl.classList.remove('hidden');
      return;
    }

    if (cfg.stack === 'top-right') {
      if (!this._widgetStacks) this._widgetStacks = new Map();
      let stackEl = this._widgetStacks.get('top-right');
      if (!stackEl || !stackEl.isConnected) {
        stackEl = document.createElement('div');
        stackEl.className = 'ui-stack-tr';
        this.trapLayer.appendChild(stackEl);
        this._widgetStacks.set('top-right', stackEl);
      }
      el.classList.add('ui-widget--stacked');
      if (cfg.slideIn) el.classList.add('ui-widget--slide-in');
      stackEl.appendChild(el);
      return;
    }

    el.classList.add('ui-widget');
    if (cfg.slideIn) el.classList.add('ui-widget--slide-in');
    const coords = this._resolveStagePercent(cfg);
    el.style.left = `${coords.xPct}%`;
    el.style.top = `${coords.yPct}%`;
    if (cfg.zIndex != null) {
      el.style.zIndex = String(cfg.zIndex);
    }
    this.trapLayer.appendChild(el);
  }

  _resolveStagePercent(cfg) {
    const dockPresets = {
      'top-left': { xPct: 14, yPct: 12 },
      'top-right': { xPct: 86, yPct: 12 },
      'bottom-left': { xPct: 14, yPct: 86 },
      'bottom-right': { xPct: 86, yPct: 86 },
    };
    const preset = dockPresets[cfg.dock] || { xPct: 50, yPct: 50 };
    const xPct =
      cfg.xPct != null
        ? cfg.xPct
        : cfg.x != null
          ? (cfg.x / LOGICAL_WIDTH) * 100
          : preset.xPct;
    const yPct =
      cfg.yPct != null
        ? cfg.yPct
        : cfg.y != null
          ? (cfg.y / LOGICAL_HEIGHT) * 100
          : preset.yPct;
    return { xPct, yPct };
  }

  _bindKeyAlias(code, handler) {
    if (this.input && typeof this.input.registerKeyAlias === 'function') {
      return this.input.registerKeyAlias(code, handler);
    }
    const listener = (e) => {
      if (!e.repeat && e.code === code) handler(e);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }

  _buildButtonWidget(id, cfg, cleanups) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const variantClass = cfg.variant ? `ink-btn--${cfg.variant}` : '';
    btn.className = `ink-btn ui-widget--button ${variantClass}`.trim();
    const aliasText = cfg.keyHint ? ` (${cfg.keyHint})` : '';
    btn.textContent = `${cfg.label || 'PRESS'}${aliasText}`;
    if (cfg.title) btn.title = cfg.title;
    if (cfg.disabled) btn.disabled = true;

    const trigger = () => {
      if (btn.disabled) return;
      this.audio.unlock();
      if (cfg.silent !== true) this.audio.play(cfg.sound || 'click');
      btn.blur();
      const cb = cfg.onTrigger || cfg.onClick;
      if (typeof cb === 'function') cb({ id, element: btn });
    };

    const onMouseDown = (e) => e.preventDefault();
    const onClick = (e) => {
      e.stopPropagation();
      trigger();
    };
    btn.addEventListener('mousedown', onMouseDown);
    btn.addEventListener('click', onClick);
    cleanups.push(() => {
      btn.removeEventListener('mousedown', onMouseDown);
      btn.removeEventListener('click', onClick);
    });

    return {
      id,
      type: 'button',
      element: btn,
      trigger,
      setLabel: (text) => {
        btn.textContent = text;
      },
      setDisabled: (disabled) => {
        btn.disabled = Boolean(disabled);
      },
      remove: () => this.removeWidget(id),
    };
  }

  _buildSliderWidget(id, cfg, cleanups) {
    const min = cfg.min ?? 0;
    const max = cfg.max ?? 100;
    const step = cfg.step ?? 1;
    let value = Math.max(min, Math.min(max, cfg.value ?? min));

    const panel = document.createElement('div');
    panel.className = 'ui-widget-panel ui-widget--slider';
    if (cfg.widthPx != null) {
      panel.style.width = `${cfg.widthPx}px`;
    }

    const header = document.createElement('div');
    header.className = 'ui-widget-header';
    const titleWrap = document.createElement('span');
    titleWrap.className = 'ui-widget-title-wrap';
    const waveBadgeEl = document.createElement('span');
    waveBadgeEl.className = 'ui-slider-wave-badge hidden';
    const labelEl = document.createElement('span');
    labelEl.className = 'ui-widget-label';
    labelEl.textContent = cfg.label || 'SLIDER';
    titleWrap.append(waveBadgeEl, labelEl);
    const readoutEl = document.createElement('span');
    readoutEl.className = 'ui-widget-readout';
    header.append(titleWrap, readoutEl);
    if (cfg.showValue === false) readoutEl.classList.add('hidden');

    const track = document.createElement('div');
    track.className = 'ui-slider-track';
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-valuemin', String(min));
    track.setAttribute('aria-valuemax', String(max));

    let safeZoneEl = null;
    let safeTickEl = null;
    if (cfg.safeZone && typeof cfg.safeZone.min === 'number' && typeof cfg.safeZone.max === 'number') {
      const span = Math.max(0.0001, max - min);
      const leftPct = Math.max(0, Math.min(100, ((cfg.safeZone.min - min) / span) * 100));
      const rightPct = Math.max(leftPct, Math.min(100, ((cfg.safeZone.max - min) / span) * 100));
      safeZoneEl = document.createElement('div');
      safeZoneEl.className = 'ui-slider-safezone';
      safeZoneEl.style.left = `${leftPct}%`;
      safeZoneEl.style.width = `${Math.max(4, rightPct - leftPct)}%`;

      safeTickEl = document.createElement('span');
      safeTickEl.className = 'ui-slider-safe-tick hidden';
      safeTickEl.textContent = cfg.safeZone.tickLabel || 'SAFE';
      safeZoneEl.appendChild(safeTickEl);

      track.appendChild(safeZoneEl);
    }

    const fill = document.createElement('div');
    fill.className = 'ui-slider-fill';
    const thumb = document.createElement('div');
    thumb.className = 'ui-slider-thumb';
    track.append(fill, thumb);
    panel.append(header, track);

    let disabled = Boolean(cfg.disabled);

    const syncVisual = () => {
      const span = Math.max(0.0001, max - min);
      const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
      fill.style.width = `${pct}%`;
      thumb.style.left = `${pct}%`;
      readoutEl.textContent = cfg.formatValue ? cfg.formatValue(value) : String(value);
      track.setAttribute('aria-valuenow', String(value));
      if (cfg.safeZone) {
        const isSafe = value >= cfg.safeZone.min && value <= cfg.safeZone.max;
        panel.classList.toggle('is-safe', isSafe);
      }
    };

    const setValue = (next, silent = false) => {
      const snapped = step > 0 ? min + Math.round((next - min) / step) * step : next;
      const clamped = Math.max(min, Math.min(max, Number(snapped.toFixed(4))));
      if (clamped === value) return;
      value = clamped;
      syncVisual();
      if (!silent && typeof cfg.onInput === 'function') cfg.onInput(value);
    };

    const updateFromClientX = (clientX) => {
      const rect = track.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      setValue(min + ratio * (max - min), false);
    };

    let dragging = false;
    const onPointerDown = (e) => {
      if (disabled) return;
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      dragging = true;
      track.setPointerCapture?.(e.pointerId);
      updateFromClientX(e.clientX);
    };
    const onPointerMove = (e) => {
      if (!dragging || disabled) return;
      updateFromClientX(e.clientX);
    };
    const onPointerUp = (e) => {
      if (!dragging) return;
      dragging = false;
      track.releasePointerCapture?.(e.pointerId);
      if (typeof cfg.onChange === 'function') cfg.onChange(value);
    };

    track.addEventListener('pointerdown', onPointerDown);
    track.addEventListener('pointermove', onPointerMove);
    track.addEventListener('pointerup', onPointerUp);
    track.addEventListener('pointercancel', onPointerUp);
    cleanups.push(() => {
      track.removeEventListener('pointerdown', onPointerDown);
      track.removeEventListener('pointermove', onPointerMove);
      track.removeEventListener('pointerup', onPointerUp);
      track.removeEventListener('pointercancel', onPointerUp);
    });

    syncVisual();

    return {
      id,
      type: 'slider',
      element: panel,
      getValue: () => value,
      setValue: (v, silent = false) => setValue(v, silent),
      trigger: () => {
        if (disabled) return;
        const delta = Math.max(step, (max - min) * 0.25);
        const wrapped = value + delta > max ? min : value + delta;
        setValue(wrapped, false);
        if (typeof cfg.onChange === 'function') cfg.onChange(value);
      },
      setLabel: (text) => {
        labelEl.textContent = text;
      },
      setBadgeHtml: (html) => {
        if (!html) {
          waveBadgeEl.innerHTML = '';
          waveBadgeEl.classList.add('hidden');
        } else {
          waveBadgeEl.innerHTML = html;
          waveBadgeEl.classList.remove('hidden');
        }
      },
      setSafeHint: (hinted) => {
        if (safeZoneEl) safeZoneEl.classList.toggle('is-hinted', Boolean(hinted));
      },
      setSafeTickVisible: (visible) => {
        if (safeTickEl) {
          safeTickEl.classList.toggle('hidden', !visible);
          track.classList.toggle('has-safe-tick', Boolean(visible));
        }
      },
      setDisabled: (b) => {
        disabled = Boolean(b);
      },
      remove: () => this.removeWidget(id),
    };
  }

  _buildToggleWidget(id, cfg, cleanups) {
    let checked = Boolean(cfg.value);
    const onLabel = cfg.onLabel || 'ON';
    const offLabel = cfg.offLabel || 'OFF';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-toggle-btn ui-widget--toggle';

    const labelEl = document.createElement('span');
    labelEl.className = 'ui-widget-label';
    labelEl.textContent = cfg.label || 'TOGGLE';

    const pill = document.createElement('span');
    pill.className = 'ui-toggle-pill';
    btn.append(labelEl, pill);

    const sync = () => {
      btn.setAttribute('aria-pressed', String(checked));
      pill.textContent = checked ? onLabel : offLabel;
    };

    const setValue = (val, silent = false) => {
      checked = Boolean(val);
      sync();
      if (!silent) {
        const cb = cfg.onChange || cfg.onToggle;
        if (typeof cb === 'function') cb(checked, { id, element: btn });
      }
    };

    const trigger = () => {
      if (btn.disabled) return;
      this.audio.unlock();
      this.audio.play(cfg.sound || 'click');
      btn.blur();
      setValue(!checked, false);
    };

    const onMouseDown = (e) => e.preventDefault();
    const onClick = (e) => {
      e.stopPropagation();
      trigger();
    };
    btn.addEventListener('mousedown', onMouseDown);
    btn.addEventListener('click', onClick);
    cleanups.push(() => {
      btn.removeEventListener('mousedown', onMouseDown);
      btn.removeEventListener('click', onClick);
    });

    if (cfg.disabled) btn.disabled = true;
    sync();

    return {
      id,
      type: 'toggle',
      element: btn,
      getValue: () => checked,
      setValue,
      trigger,
      setLabel: (text) => {
        labelEl.textContent = text;
      },
      setDisabled: (b) => {
        btn.disabled = Boolean(b);
      },
      remove: () => this.removeWidget(id),
    };
  }

  _buildBarWidget(id, cfg) {
    const min = cfg.min ?? 0;
    let max = cfg.max ?? 100;
    let value = Math.max(min, Math.min(max, cfg.value ?? 0));

    const panel = document.createElement('div');
    panel.className = 'ui-widget-panel ui-widget--bar';
    if (cfg.widthPx != null) {
      panel.style.width = `${cfg.widthPx}px`;
    }
    if (cfg.hidden) {
      panel.classList.add('hidden');
    }

    const header = document.createElement('div');
    header.className = 'ui-widget-header';
    const titleWrap = document.createElement('span');
    titleWrap.className = 'ui-widget-title-wrap';
    if (cfg.iconSvg) {
      const iconEl = document.createElement('span');
      iconEl.className = 'ui-widget-icon';
      iconEl.innerHTML = cfg.iconSvg;
      titleWrap.appendChild(iconEl);
    }
    const labelEl = document.createElement('span');
    labelEl.className = 'ui-widget-label';
    labelEl.textContent = cfg.label || 'METER';
    titleWrap.appendChild(labelEl);

    const readoutEl = document.createElement('span');
    readoutEl.className = 'ui-widget-readout';
    header.append(titleWrap, readoutEl);
    if (cfg.showValue === false) readoutEl.classList.add('hidden');

    const track = document.createElement('div');
    track.className = 'ui-bar-track';
    const fill = document.createElement('div');
    const variantClass = cfg.variant ? `ui-bar-fill--${cfg.variant}` : '';
    fill.className = `ui-bar-fill ${variantClass}`.trim();
    track.appendChild(fill);
    panel.append(header, track);

    const sync = () => {
      const span = Math.max(0.0001, max - min);
      const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
      fill.style.width = `${pct}%`;
      readoutEl.textContent = cfg.formatValue
        ? cfg.formatValue(value, max)
        : `${Math.round(pct)}%`;
    };
    sync();

    return {
      id,
      type: 'bar',
      element: panel,
      getValue: () => value,
      setValue: (v, labelText = null) => {
        value = Math.max(min, Math.min(max, Number(v) || 0));
        if (typeof labelText === 'string') labelEl.textContent = labelText;
        sync();
      },
      setMax: (m) => {
        max = Math.max(min + 0.0001, Number(m) || 100);
        sync();
      },
      setLabel: (text) => {
        labelEl.textContent = text;
      },
      setVisible: (visible) => {
        panel.classList.toggle('hidden', !visible);
      },
      setDangerShake: (active) => {
        panel.classList.toggle('ui-widget--danger-shake', Boolean(active));
      },
      remove: () => this.removeWidget(id),
    };
  }

  /**
   * Generates a 420x620 Paper-Ink Dhaba thermal receipt PNG data URL strictly on demand.
   */
  generateReceiptDataUrl(summaryInput = null) {
    const summary = summaryInput || summarizeProgress(this._levelsCache, this._activeIndexCache);
    const W = 420;
    const H = 620;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');

    const INK = '#1E1D1A';
    const PAPER = '#FFFDF8';
    const CREAM = '#F2EEE4';
    const RED = '#F04E36';
    const AMBER = '#F2A33A';

    g.fillStyle = CREAM;
    g.fillRect(0, 0, W, H);

    // Thermal slip card with serrated top & bottom edges
    const margin = 18;
    const topY = 22;
    const botY = H - 22;
    const cardW = W - margin * 2;
    g.fillStyle = PAPER;
    g.beginPath();
    g.moveTo(margin, topY);
    for (let x = margin; x < margin + cardW; x += 14) {
      g.lineTo(x + 7, topY - 8);
      g.lineTo(Math.min(margin + cardW, x + 14), topY);
    }
    g.lineTo(margin + cardW, botY);
    for (let x = margin + cardW; x > margin; x -= 14) {
      g.lineTo(x - 7, botY + 8);
      g.lineTo(Math.max(margin, x - 14), botY);
    }
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();

    // Header band
    g.fillStyle = INK;
    g.fillRect(margin + 12, topY + 14, cardW - 24, 52);
    g.fillStyle = AMBER;
    g.font = '800 22px "Space Grotesk", sans-serif';
    g.textAlign = 'center';
    g.fillText('KALESH DHABA // RECEIPT', W * 0.5, topY + 38);
    g.fillStyle = PAPER;
    g.font = '700 10px "JetBrains Mono", monospace';
    g.fillText('SEASON 1 EMOTIONAL DAMAGE TAX INVOICE', W * 0.5, topY + 56);

    const drawDash = (y) => {
      g.save();
      g.strokeStyle = INK;
      g.lineWidth = 1.5;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(margin + 16, y);
      g.lineTo(W - margin - 16, y);
      g.stroke();
      g.restore();
    };

    const drawRow = (label, value, y, highlight = false) => {
      g.textAlign = 'left';
      g.fillStyle = '#5C584F';
      g.font = '700 12px "JetBrains Mono", monospace';
      g.fillText(label, margin + 18, y);

      g.textAlign = 'right';
      g.fillStyle = highlight ? RED : INK;
      g.font = '800 13px "JetBrains Mono", monospace';
      g.fillText(String(value).slice(0, 26), W - margin - 18, y);
    };

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    drawDash(topY + 80);
    drawRow('DATE / TIME', dateStr, topY + 106);
    drawRow('ROAST RANK', summary.rankTitle || 'FRESH BAKRA', topY + 140, true);
    drawRow(
      'CHAMBERS',
      `${summary.clearedCount} / ${summary.totalPlayable || BUILT_LEVEL_COUNT}`,
      topY + 174
    );
    drawRow('TOTAL DEATHS', `${summary.careerDeaths}`, topY + 208, true);
    drawRow('MOST HUMILIATING', summary.hardestLevelName || 'Bharosa Mat Kar', topY + 242);
    drawRow('CLUES USED', `${summary.cluesUsed || 0}`, topY + 276);
    drawRow('SELF-RESPECT', '0.00%', topY + 310);

    drawDash(topY + 332);

    g.textAlign = 'left';
    g.fillStyle = INK;
    g.font = '800 15px "JetBrains Mono", monospace';
    g.fillText('TOTAL AMOUNT DUE', margin + 18, topY + 362);
    g.textAlign = 'right';
    g.fillText('Rs. 0.00', W - margin - 18, topY + 362);

    // Rotated PAID IN EMOTIONAL DAMAGE rubber stamp
    g.save();
    g.translate(W * 0.5, topY + 422);
    g.rotate(-0.08);
    g.fillStyle = 'rgba(240, 78, 54, 0.1)';
    g.strokeStyle = RED;
    g.lineWidth = 3.5;
    g.fillRect(-156, -24, 312, 48);
    g.strokeRect(-156, -24, 312, 48);
    g.fillStyle = RED;
    g.font = '800 15px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('PAID IN EMOTIONAL DAMAGE', 0, 1);
    g.restore();

    drawDash(topY + 474);

    // Deterministic barcode aesthetic
    const barcodeWidths = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 2, 1, 2, 3, 1, 2, 4, 1, 3, 2, 1, 2, 3];
    let bx = margin + 44;
    g.fillStyle = INK;
    barcodeWidths.forEach((bw, idx) => {
      if (idx % 2 === 0) {
        g.fillRect(bx, topY + 490, bw * 4, 36);
      }
      bx += bw * 4 + 3;
    });

    g.textAlign = 'center';
    g.fillStyle = '#5C584F';
    g.font = '700 10px "JetBrains Mono", monospace';
    g.fillText('THANK YOU // DOSTON KO BHI FASA!', W * 0.5, topY + 548);

    return canvas.toDataURL('image/png');
  }

  openSeasonReceipt(summaryInput = null) {
    this.audio.unlock();
    const dataUrl = this.generateReceiptDataUrl(summaryInput);
    if (this.receiptPreviewImg) {
      this.receiptPreviewImg.src = dataUrl;
    }
    if (this.btnDownloadReceiptLink) {
      this.btnDownloadReceiptLink.href = dataUrl;
    }
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'kalesh-season1-receipt.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // Fallback: modal download link remains clickable directly
    }
    this.audio.play('whatsapp_ping');
    this.setReceiptOpen(true);
    this.showToast('RECEIPT READY! 🧾', 2600);
    return dataUrl;
  }
}
