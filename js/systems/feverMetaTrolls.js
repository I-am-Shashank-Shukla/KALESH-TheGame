/**
 * Mobile "Fever Meme" 4th-Wall Meta-Troll Engine.
 * Decoupled from individual levels: handles Fake Sarcastic Achievements,
 * Lying Death Counter HUD glitches, Dodging [ EASY MODE ] bait,
 * and instant 0ms mid-sentence narrator interruption on rapid deaths.
 * 100% deterministic (zero Math.random, zero ctx.filter, zero CSS filter:, zero Date.now/setTimeout).
 */

import { i18n } from './i18n.js';

function getAchievementCatalog() {
  return {
    gravity_works: {
      id: 'gravity_works',
      headline: '🏆 ACHIEVEMENT UNLOCKED — "Gravity Works"',
      title: 'Gravity Works',
      subtitle: i18n.pick('Tested the floor. Definitely solid.', 'Zameen test kar li. Solid hai.'),
      soundKey: 'yaad_aya',
    },
    respawn_speedrunner: {
      id: 'respawn_speedrunner',
      headline: '🏆 ACHIEVEMENT UNLOCKED — "Respawn Speedrunner"',
      title: 'Respawn Speedrunner',
      subtitle: i18n.pick('New national speedrun record for dying.', 'Marne ka national record.'),
      soundKey: 'sarcastic_claps',
    },
    rent_free_failure: {
      id: 'rent_free_failure',
      headline: '🏆 ACHIEVEMENT UNLOCKED — "Rent-Free Failure"',
      title: 'Rent-Free Failure',
      subtitle: i18n.pick('Start paying rent for this room.', 'Is level ka kiraya de de ab.'),
      soundKey: 'yaad_aya',
    },
    professional_choker: {
      id: 'professional_choker',
      headline: '🏆 ACHIEVEMENT UNLOCKED — "Professional Choker"',
      title: 'Professional Choker',
      subtitle: i18n.pick('Touched the exit handle and bounced back.', 'Darwaze pe aake wapas.'),
      soundKey: 'sarcastic_claps',
    },
    accidental_victory: {
      id: 'accidental_victory',
      headline: '🏆 ACHIEVEMENT UNLOCKED — "Accidental Victory"',
      title: 'Accidental Victory',
      subtitle: i18n.pick('Won strictly by cosmic accident.', 'Galti se jeet gaya.'),
      soundKey: 'yaad_aya',
    },
  };
}

export const FEVER_ACHIEVEMENT_DEFS = Object.freeze({
  gravity_works: Object.freeze({
    id: 'gravity_works',
    headline: '🏆 ACHIEVEMENT UNLOCKED — "Gravity Works"',
    title: 'Gravity Works',
    subtitle: 'Tested the floor. Definitely solid.',
    soundKey: 'yaad_aya',
  }),
  respawn_speedrunner: Object.freeze({
    id: 'respawn_speedrunner',
    headline: '🏆 ACHIEVEMENT UNLOCKED — "Respawn Speedrunner"',
    title: 'Respawn Speedrunner',
    subtitle: 'New national speedrun record for dying.',
    soundKey: 'sarcastic_claps',
  }),
  rent_free_failure: Object.freeze({
    id: 'rent_free_failure',
    headline: '🏆 ACHIEVEMENT UNLOCKED — "Rent-Free Failure"',
    title: 'Rent-Free Failure',
    subtitle: 'Start paying rent for this room.',
    soundKey: 'yaad_aya',
  }),
  professional_choker: Object.freeze({
    id: 'professional_choker',
    headline: '🏆 ACHIEVEMENT UNLOCKED — "Professional Choker"',
    title: 'Professional Choker',
    subtitle: 'Touched the exit handle and bounced back.',
    soundKey: 'sarcastic_claps',
  }),
  accidental_victory: Object.freeze({
    id: 'accidental_victory',
    headline: '🏆 ACHIEVEMENT UNLOCKED — "Accidental Victory"',
    title: 'Accidental Victory',
    subtitle: 'Won strictly by cosmic accident.',
    soundKey: 'yaad_aya',
  }),
});

export const FEVER_ACHIEVEMENT_TICKS = 180; // 3.0s @ 60Hz
export const FEVER_GLITCH_TICKS = 45; // 0.75s @ 60Hz
export const FEVER_SPEEDRUN_WINDOW_TICKS = 720; // < 12s @ 60Hz
export const FEVER_GLITCH_LABELS = Object.freeze(['999+', '∞', 'GIVE UP', '🤡']);

const BANNER_W = 340;
const BANNER_H = 52;

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutBack(t) {
  const u = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

export class FeverMetaTrolls {
  constructor({ audio = null, ui = null } = {}) {
    this.audio = audio;
    this.ui = ui;

    this.unlockedAchievements = new Set();
    this.achievementQueue = [];
    this.activeAchievement = null;

    this.glitchTicksLeft = 0;
    this.glitchLabel = null;
    this._glitchIdx = 0;

    this.easyModeState = 'hidden'; // 'hidden' | 'ready' | 'dodged' | 'dismissed'
    this.easyModeDismissedThisLevel = false;

    this.sessionDeaths = 0;
    this.levelDeaths = 0;
    this._simTick = 0;
    this._recentDeathTicks = [];
    this._inMenu = false;
  }

  setDependencies({ audio, ui } = {}) {
    if (audio !== undefined) this.audio = audio;
    if (ui !== undefined) this.ui = ui;
  }

  resetSession() {
    this.unlockedAchievements.clear();
    this.achievementQueue.length = 0;
    this.activeAchievement = null;
    this.glitchTicksLeft = 0;
    this.glitchLabel = null;
    this._glitchIdx = 0;
    this.sessionDeaths = 0;
    this.levelDeaths = 0;
    this._simTick = 0;
    this._recentDeathTicks.length = 0;
    this.onLevelLoad({ deaths: 0 });
  }

  onLevelLoad({ deaths = 0 } = {}) {
    this.levelDeaths = Math.max(0, Number(deaths) || 0);
    this.glitchTicksLeft = 0;
    this.glitchLabel = null;
    this.easyModeDismissedThisLevel = false;
    this.ui?.setDeathCounterGlitch?.(null);
    const menuVisible = Boolean(this.ui?.isTitleScreenVisible?.() || this.ui?.isDrawerOpen?.());
    if (this.levelDeaths >= 6) {
      this.easyModeState = 'ready';
      this.ui?.setEasyModeBaitState?.({
        visible: !menuVisible,
        dodged: false,
        label: '✨ EASY MODE',
      });
    } else {
      this.easyModeState = 'hidden';
      this.ui?.setEasyModeBaitState?.({ visible: false });
    }
  }

  onMenuVisibilityChange(inMenu) {
    if (inMenu) {
      this.ui?.setEasyModeBaitState?.({ visible: false });
    } else if (
      this.levelDeaths >= 6 &&
      !this.easyModeDismissedThisLevel &&
      (this.easyModeState === 'ready' || this.easyModeState === 'dodged')
    ) {
      this.ui?.setEasyModeBaitState?.({
        visible: true,
        dodged: this.easyModeState === 'dodged',
        label:
          this.easyModeState === 'dodged'
            ? i18n.pick('CATCH ME FIRST', 'PAKAD KE DIKHA')
            : '✨ EASY MODE',
      });
    }
  }

  _queueAchievement(id) {
    if (this.unlockedAchievements.has(id)) return false;
    const def = getAchievementCatalog()[id];
    if (!def) return false;
    this.unlockedAchievements.add(id);

    const instance = {
      ...def,
      ticksLeft: FEVER_ACHIEVEMENT_TICKS,
      totalTicks: FEVER_ACHIEVEMENT_TICKS,
    };

    if (!this.activeAchievement) {
      this._activateAchievement(instance);
    } else {
      this.achievementQueue.push(instance);
    }
    return true;
  }

  _activateAchievement(instance) {
    this.activeAchievement = instance;
    if (instance.soundKey) {
      this.audio?.play?.(instance.soundKey);
    }
  }

  onDeath({ levelDeaths, deathX = NaN, doorX = NaN } = {}) {
    this.sessionDeaths += 1;
    this.levelDeaths = Number.isFinite(levelDeaths) ? Number(levelDeaths) : this.levelDeaths + 1;

    this._recentDeathTicks.push(this._simTick);
    if (this._recentDeathTicks.length > 3) {
      this._recentDeathTicks.shift();
    }

    // 1. Fake Sarcastic Achievements (once per session)
    if (this.sessionDeaths === 1) {
      this._queueAchievement('gravity_works');
    }
    if (
      this._recentDeathTicks.length === 3 &&
      this._recentDeathTicks[2] - this._recentDeathTicks[0] < FEVER_SPEEDRUN_WINDOW_TICKS
    ) {
      this._queueAchievement('respawn_speedrunner');
    }
    if (this.levelDeaths >= 5) {
      this._queueAchievement('rent_free_failure');
    }
    if (Number.isFinite(deathX) && Number.isFinite(doorX) && Math.abs(deathX - doorX) <= 1.8) {
      this._queueAchievement('professional_choker');
    }

    // 2. Lying Death Counter on every 4th death in same level
    if (this.levelDeaths > 0 && this.levelDeaths % 4 === 0) {
      const glitchSet = i18n.isHinglish()
        ? ['999+', '∞', 'CHHOD DE', '🤡']
        : FEVER_GLITCH_LABELS;
      this.glitchLabel = glitchSet[this._glitchIdx % glitchSet.length];
      this._glitchIdx += 1;
      this.glitchTicksLeft = FEVER_GLITCH_TICKS;
      this.ui?.setDeathCounterGlitch?.(this.glitchLabel);
    }

    // 3. Dodging [ ✨ EASY MODE ] bait after 6+ deaths on same level
    const menuVisible = Boolean(this.ui?.isTitleScreenVisible?.() || this.ui?.isDrawerOpen?.());
    if (
      this.levelDeaths >= 6 &&
      !this.easyModeDismissedThisLevel &&
      this.easyModeState === 'hidden'
    ) {
      this.easyModeState = 'ready';
      if (!menuVisible) {
        this.ui?.setEasyModeBaitState?.({
          visible: true,
          dodged: false,
          label: '✨ EASY MODE',
        });
      }
    }
  }

  onLevelClear({ levelDeaths = this.levelDeaths } = {}) {
    if (Number(levelDeaths) >= 5) {
      this._queueAchievement('accidental_victory');
    }
    if (!this.easyModeDismissedThisLevel) {
      this.easyModeState = 'hidden';
    }
    this.ui?.setEasyModeBaitState?.({ visible: false });
  }

  onEasyModeTap() {
    if (this.easyModeState === 'ready') {
      this.easyModeState = 'dodged';
      this.audio?.play?.('cartoon_tiptoe');
      this.ui?.setEasyModeBaitState?.({
        visible: true,
        dodged: true,
        label: i18n.pick('CATCH ME FIRST', 'PAKAD KE DIKHA'),
      });
      return 'dodged';
    }
    if (this.easyModeState === 'dodged') {
      this.easyModeState = 'dismissed';
      this.easyModeDismissedThisLevel = true;
      this.audio?.play?.('goofy_clown_horn');
      this.ui?.setEasyModeBaitState?.({ visible: false, puff: true });
      this.ui?.showToast?.(
        i18n.pick('Easy mode? Life does not have one either.', 'Easy mode? Yeh game nahi, zindagi hai.'),
        2600
      );
      return 'dismissed';
    }
    return 'ignored';
  }

  update(dt = 1 / 60) {
    const stepTicks =
      typeof dt === 'number' && Number.isFinite(dt)
        ? dt <= 0
          ? 0
          : Math.max(1, Math.round(dt * 60))
        : 1;
    if (stepTicks <= 0) return;

    this._simTick += stepTicks;

    // 1. Lying Death Counter 45-tick countdown
    if (this.glitchTicksLeft > 0) {
      this.glitchTicksLeft = Math.max(0, this.glitchTicksLeft - stepTicks);
      if (this.glitchTicksLeft === 0) {
        this.glitchLabel = null;
        this.ui?.setDeathCounterGlitch?.(null);
      }
    }

    // 2. Fake Achievement 180-tick display + FIFO queue
    if (this.activeAchievement) {
      this.activeAchievement.ticksLeft = Math.max(0, this.activeAchievement.ticksLeft - stepTicks);
      if (this.activeAchievement.ticksLeft === 0) {
        this.activeAchievement = null;
      }
    }
    if (!this.activeAchievement && this.achievementQueue.length > 0) {
      this._activateAchievement(this.achievementQueue.shift());
    }
  }

  getState() {
    return {
      activeAchievement: this.activeAchievement
        ? {
            id: this.activeAchievement.id,
            headline: this.activeAchievement.headline,
            title: this.activeAchievement.title,
            subtitle: this.activeAchievement.subtitle,
            ticksLeft: this.activeAchievement.ticksLeft,
          }
        : null,
      queuedCount: this.achievementQueue.length,
      unlockedIds: [...this.unlockedAchievements],
      glitchTicksLeft: this.glitchTicksLeft,
      glitchLabel: this.glitchLabel,
      easyModeState: this.easyModeState,
      easyModeDismissedThisLevel: this.easyModeDismissedThisLevel,
      sessionDeaths: this.sessionDeaths,
      levelDeaths: this.levelDeaths,
      simTick: this._simTick,
    };
  }

  draw(ctx, width = 960, height = 540, { mobileOverlay = false } = {}) {
    if (!ctx || !this.activeAchievement) return;
    void height;

    const ach = this.activeAchievement;
    const elapsed = Math.max(0, ach.totalTicks - ach.ticksLeft);
    const enterT = clamp01(elapsed / 14);
    const exitT = clamp01(ach.ticksLeft / 12);

    const targetY = mobileOverlay ? 114 : 12;
    const startY = mobileOverlay ? targetY - 18 : -BANNER_H - 12;
    const curY =
      ach.ticksLeft <= 12
        ? targetY - (1 - exitT) * (mobileOverlay ? 18 : BANNER_H + 24)
        : startY + (targetY - startY) * easeOutBack(enterT);

    const bx = Math.round((width - BANNER_W) * 0.5);
    const by = Math.round(curY);

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, enterT * 1.35, exitT));

    // Hard Paper-Ink offset shadow
    ctx.fillStyle = '#111111';
    ctx.fillRect(bx + 4, by + 4, BANNER_W, BANNER_H);

    // Warm Paper card background + bold ink frame
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(bx, by, BANNER_W, BANNER_H);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, by, BANNER_W, BANNER_H);

    // Gold Trophy medallion block on left
    const badgeW = 48;
    ctx.fillStyle = '#FFE853';
    ctx.fillRect(bx + 2, by + 2, badgeW, BANNER_H - 4);
    ctx.fillStyle = '#111111';
    ctx.fillRect(bx + 2 + badgeW, by + 2, 2.5, BANNER_H - 4);

    ctx.font = '900 22px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏆', bx + 2 + badgeW * 0.5, by + BANNER_H * 0.5 + 1);

    // Top eyebrow + Achievement Title & Subtitle cleanly framed on right
    const tx = bx + badgeW + 10;
    const maxTextW = BANNER_W - badgeW - 20;
    const headlineText = `ACHIEVEMENT UNLOCKED — "${ach.title.toUpperCase()}"`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#B91C1C';
    let headSize = 9;
    ctx.font = `900 ${headSize}px "JetBrains Mono", monospace`;
    if (ctx.measureText(headlineText).width > maxTextW) {
      headSize = 8;
      ctx.font = `900 ${headSize}px "JetBrains Mono", monospace`;
    }
    ctx.fillText(headlineText, tx, by + 9);

    ctx.fillStyle = '#111111';
    ctx.font = '700 12.5px "JetBrains Mono", "Space Grotesk", sans-serif';
    ctx.fillText(ach.subtitle, tx, by + 25);

    ctx.restore();
  }
}

export const feverMetaTrolls = new FeverMetaTrolls();
export default feverMetaTrolls;
