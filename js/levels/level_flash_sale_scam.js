import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import {
  CH4_PALETTE,
  drawCh4ActBadge,
  drawCh4Banner,
  drawCh4Floor,
  drawCh4PlatformBox,
  drawCh4SpikedPit,
  drawCh4TransitionCurtain,
} from './chapter4Common.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tw, tyFromFloor, pxToTileX, rectTiles } = tiles;

const HERO_H_T = PHYSICS.PLAYER_HEIGHT / TILE;
const SPAWN_X = tx(1.1);
const SPAWN_Y = tyFromFloor(0, HERO_H_T);
const TRANSITION_DUR_S = 0.34;

let state = null;

function setupAct(ctx, actNum, withCurtain = false) {
  state.act = actNum;
  state.actTimer = 0;
  state.saleEnded = false;
  state.saleCountdownT = 0;
  state.chargerPicked = false;
  state.saws = [];
  state.trophyClaimed = false;
  state.creditBlocks = [];

  if (withCurtain) state.transitionTimer = TRANSITION_DUR_S;

  ctx.hero.x = SPAWN_X;
  ctx.hero.y = SPAWN_Y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = true;
  ctx.hero.standingPlatform = null;
  ctx.hero.modifiers.gravityScale = actNum === 1 ? 0.55 : 1;

  ctx.chaos?.disarm?.(ctx);

  if (actNum === 1) {
    state.platforms = [
      { id: 'l34_a1_cliff', x: tx(0), y: FLOOR_Y, w: tw(6.5), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l34_a1_emi', x: tx(13.4), y: tyFromFloor(1.5, 0.48), w: tw(4.2), h: tw(0.48), type: 'solid', customRender: true },
      { id: 'l34_a1_end', x: tx(20.4), y: FLOOR_Y, w: tw(9.6), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.hazards = [];
    ctx.chaos?.arm?.({
      slug: 'flash_sale_scam',
      attempt: ctx.attempt || 1,
      seed: 3401,
      autoPick: false,
      events: ['half_gravity'],
    });
  } else if (actNum === 2) {
    state.unlockedAct = Math.max(state.unlockedAct, 2);
    state.platforms = [
      { id: 'l34_a2_floor', x: tx(0), y: FLOOR_Y, w: tw(30.0), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.saws = [9.2, 15.0, 20.8].map((sx, i) => ({
      id: `l34_a2_saw${i}`,
      x: tx(sx),
      y: tyFromFloor(0, 1.0),
      baseX: tx(sx),
      baseY: tyFromFloor(1.0, 0.9),
      w: tw(1.0),
      h: tw(1.0),
      phase: i * 1.1,
      direction: 'center',
      customRender: true,
      sound: 'saw_gasp',
      reason: 'charger_scam',
      roast: i18n.pick('160% turbo saw! Should have kept Battery Saver at 1%!', '100% charger lagaya? Saw 160% tez ho gaya!'),
    }));
    state.hazards = [...state.saws];
    ctx.chaos?.arm?.({
      slug: 'flash_sale_scam',
      attempt: ctx.attempt || 1,
      seed: 3402,
      autoPick: false,
      events: ['battery_1pct'],
    });
  } else {
    state.unlockedAct = 3;
    const creditTargets = [
      { x: 7.0, targetY: 1.9, w: 4.2, label: 'DESIGN: OVERMIND' },
      { x: 12.2, targetY: 3.7, w: 4.2, label: 'AUDIO: SEETI PRO' },
      { x: 17.4, targetY: 5.5, w: 4.0, label: 'SERVER: OFFLINE' },
      { x: 22.1, targetY: 7.1, w: 3.4, label: 'SPECIAL THANKS' },
    ];
    state.creditBlocks = creditTargets.map((b, i) => ({
      id: `l34_a3_cred${i}`,
      x: tx(b.x),
      y: -60 - i * 48,
      targetY: tyFromFloor(b.targetY, 0.55),
      w: tw(b.w),
      h: tw(0.55),
      label: b.label,
      type: 'solid',
      broken: true,
      customRender: true,
    }));
    state.platforms = [
      { id: 'l34_a3_floor', x: tx(0), y: FLOOR_Y, w: tw(26.0), h: FLOOR_H, type: 'solid', customRender: true },
      ...state.creditBlocks,
      { id: 'l34_a3_top', x: tx(26.0), y: tyFromFloor(7.1, 0.55), w: tw(4.0), h: tw(0.55), type: 'solid', customRender: true },
    ];
    state.hazards = [];
  }

  syncWorld(ctx);
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = state.hazards;
  const realExit = rectTiles({ x: 27.6, y: 7.65, w: 1.4, h: 2.0 });
  const unlocked = state.act === 3 && state.trophyClaimed;
  ctx.world.level.exit = {
    ...realExit,
    fake: false,
    hidden: !unlocked,
    disabled: !unlocked,
  };
}

function getBannerText() {
  if (!state) return { en: '', hi: '' };
  if (state.act === 1) {
    return state.saleEnded
      ? { en: 'SALE ENDED! 1.5x Gravity Terms & Conditions applied!', hi: 'OFFER KHATAM! 1.5x Gravity lag gayi!' }
      : { en: '50% OFF Gravity! Leap across the Mega Canyon fast!', hi: 'Gravity 50% OFF! Jaldi canyon paar kood!' };
  }
  if (state.act === 2) {
    return state.chargerPicked
      ? { en: 'CHARGER INSTALLED: Saws boosted to 160% turbo!', hi: 'Charger lagaya? Saws 160% tez ho gaye!' }
      : { en: '1% Battery slows saws to 60%. Skip that shiny charger!', hi: '1% battery pe saws slow hain. Green charger mat chhoona!' };
  }
  return state.trophyClaimed
    ? { en: 'THE END?! Climb the falling credits to the real Exit above!', hi: 'NAKLI END! Girte credits pe chadh ke upar Exit door jaa!' }
    : { en: 'Grab the Golden Trophy ahead to beat KALESH!', hi: 'Saamne Golden Trophy le aur KALESH jeet jaa!' };
}

export default {
  id: 33,
  slot: 33,
  slug: 'flash_sale_scam',
  code: 'LVL 34',
  name: 'TERMS & CONDITIONS APPLY',
  title: 'LVL 34 — TERMS & CONDITIONS APPLY',
  clearTitle: 'LVL 34 CLEARED — NO-COST EMI PAID!',
  theme: 'sale',
  narratorIntro: '50% OFF Gravity! Hurry before terms apply.',
  narratorShame: 'Bought the 1% battery charger and fell for the fake trophy credits.',
  narratorZeroDeath: 'Read every single asterisk in the fine print and still cleared it cleanly!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Act 1: Jump full-hold in 50% low gravity onto the narrow EMI PAID ledge before the offer expires. Act 2: Do NOT touch the green CHARGER pickup (keeps saws slow at 60%). Act 3: Touch the Golden Trophy, then climb up the falling credits staircase to the real exit above.',
    sound: 'yaad_aya',
  },
  spawn: { x: SPAWN_X, y: SPAWN_Y },
  platforms: [],
  hazards: [],
  exit: rectTiles({ x: 27.6, y: 7.65, w: 1.4, h: 2.0 }),

  init(ctx) {
    state = {
      tick: 0,
      disposed: false,
      act: 1,
      unlockedAct: 1,
      actTimer: 0,
      transitionTimer: 0,
      platforms: [],
      hazards: [],
      saleEnded: false,
      saleCountdownT: 0,
      chargerPicked: false,
      saws: [],
      trophyClaimed: false,
      creditBlocks: [],
    };
    setupAct(ctx, 1, false);
  },

  onRespawn(ctx) {
    if (!state) return;
    setupAct(ctx, Math.max(1, state.unlockedAct || 1), false);
  },

  update(ctx, dt) {
    if (!state || state.disposed) return;
    state.tick += 1;
    state.actTimer += dt;
    if (state.transitionTimer > 0) {
      state.transitionTimer = Math.max(0, state.transitionTimer - dt);
    }

    const hero = ctx.hero;
    const hCenterT = pxToTileX(hero.x + hero.w * 0.5);

    if (state.act === 1) {
      if (!state.saleEnded && hCenterT >= 6.8) {
        state.saleCountdownT += dt;
        if (state.saleCountdownT >= 0.85 || hCenterT >= 13.8) {
          state.saleEnded = true;
          ctx.audio?.play?.('crt_glitch');
          ctx.narrator?.roast?.(
            i18n.pick('SALE ENDED! 1.5x Gravity Slam!', 'SALE KHATAM! 1.5x Gravity!'),
            { duration: 1.8, syncHud: true }
          );
        }
      }
      hero.modifiers.gravityScale = state.saleEnded ? 1.5 : 0.55;

      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 2, true);
        return;
      }
    } else if (state.act === 2) {
      hero.modifiers.gravityScale = 1;
      const chargerBox = rectTiles({ x: 5.5, y: 1.6, w: 1.1, h: 1.1 });
      if (!state.chargerPicked && rectsOverlap(hero, chargerBox)) {
        state.chargerPicked = true;
        ctx.audio?.play?.('breaker_pop');
        ctx.narrator?.roast?.(
          i18n.pick('CHARGER SCAM: Saws overcharged to 160%!', 'Charger scam! Saws 160% speed pe chal rahe!'),
          { duration: 2.2, syncHud: true }
        );
      }

      const speedMult = state.chargerPicked ? 3.8 : 1.05;
      for (const saw of state.saws) {
        // Saws bounce cleanly vertically; gap below/above gives clear timing
        const wave = 0.5 - 0.5 * Math.cos(state.actTimer * speedMult * Math.PI + saw.phase);
        saw.y = tyFromFloor(0, 1.0) - wave * tw(2.3);
      }

      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 3, true);
        return;
      }
    } else if (state.act === 3) {
      hero.modifiers.gravityScale = 1;
      const trophyBox = rectTiles({ x: 11.4, y: 0, w: 1.3, h: 1.4 });
      if (!state.trophyClaimed && rectsOverlap(hero, trophyBox)) {
        state.trophyClaimed = true;
        ctx.audio?.play?.('fake_win');
        ctx.narrator?.roast?.(
          i18n.pick('THE END — Just kidding! Climb the credits!', 'THE END? Bakwas! Girte credits pe chadh!'),
          { duration: 2.5, syncHud: true }
        );
        for (const blk of state.creditBlocks) {
          blk.broken = false;
        }
        syncWorld(ctx);
      }

      if (state.trophyClaimed) {
        for (const blk of state.creditBlocks) {
          const prevY = blk.y;
          if (blk.y < blk.targetY) {
            blk.y = Math.min(blk.targetY, blk.y + 340 * dt);
          }
          blk.dy = blk.y - prevY;
          blk.dx = 0;
        }
      }
    }

    if (hero.y + hero.h > FLOOR_Y + 40) {
      ctx.triggerDeath(
        i18n.pick('Gravity discount expired mid-air! *Conditions apply.', 'Offer beech hawa mein khatam! *T&C Apply.'),
        'faaah',
        { reason: 'gravity_sale_ended' }
      );
    }
  },

  draw(ctx, g) {
    if (!state) return;

    if (state.act === 1) {
      drawCh4Floor(g, tx(0), tw(6.5), 'SALE LAUNCH');
      drawCh4SpikedPit(g, tx(6.5), tw(13.9));
      drawCh4PlatformBox(g, state.platforms[1], {
        fill: CH4_PALETTE.EMERALD,
        label: 'EMI PAID',
        labelColor: '#FFFFFF',
      });
      drawCh4Floor(g, tx(20.4), tw(9.6), 'CHECKOUT');

      const portal = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.AMBER;
      g.fillRect(portal.x, portal.y, portal.w, portal.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(portal.x, portal.y, portal.w, portal.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('CART →', portal.x + portal.w * 0.5, portal.y - 8);
      g.restore();
    } else if (state.act === 2) {
      drawCh4Floor(g, tx(0), tw(30.0), state.chargerPicked ? 'POWER: 100% (160% SAWS)' : 'BATTERY: 1% (60% SAWS)');

      // Shiny Charger Trap Pickup
      if (!state.chargerPicked) {
        const ch = rectTiles({ x: 5.5, y: 1.6, w: 1.1, h: 1.1 });
        g.save();
        g.fillStyle = CH4_PALETTE.INK;
        g.fillRect(ch.x + 3, ch.y + 3, ch.w, ch.h);
        g.fillStyle = CH4_PALETTE.EMERALD;
        g.fillRect(ch.x, ch.y, ch.w, ch.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(ch.x, ch.y, ch.w, ch.h);
        g.fillStyle = '#FFFFFF';
        g.font = '800 9px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('⚡100%', ch.x + ch.w * 0.5, ch.y + ch.h * 0.5 + 3);
        g.fillStyle = CH4_PALETTE.INK;
        g.fillText('CHARGER', ch.x + ch.w * 0.5, ch.y - 8);
        g.restore();
      }

      // Vertical Saws visual cards
      for (const saw of state.saws) {
        drawCh4PlatformBox(g, saw, {
          fill: state.chargerPicked ? CH4_PALETTE.RED : CH4_PALETTE.ORANGE,
          label: 'SAW',
          labelColor: '#FFFFFF',
        });
      }

      const portal = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.EMERALD;
      g.fillRect(portal.x, portal.y, portal.w, portal.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(portal.x, portal.y, portal.w, portal.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('PAY →', portal.x + portal.w * 0.5, portal.y - 8);
      g.restore();
    } else {
      drawCh4Floor(g, tx(0), tw(26.0), 'STAGE FLOOR');
      drawCh4PlatformBox(g, state.platforms[state.platforms.length - 1], {
        fill: CH4_PALETTE.EMERALD,
        label: 'REAL EXIT LEDGE',
        labelColor: '#FFFFFF',
      });

      if (!state.trophyClaimed) {
        const tr = rectTiles({ x: 11.4, y: 0, w: 1.3, h: 1.4 });
        g.save();
        g.fillStyle = CH4_PALETTE.AMBER;
        g.fillRect(tr.x, tr.y, tr.w, tr.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 3;
        g.strokeRect(tr.x, tr.y, tr.w, tr.h);
        g.fillStyle = CH4_PALETTE.INK;
        g.font = '800 10px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('🏆', tr.x + tr.w * 0.5, tr.y + tr.h * 0.5 + 4);
        g.fillText('THE END?', tr.x + tr.w * 0.5, tr.y - 8);
        g.restore();
      } else {
        for (const blk of state.creditBlocks) {
          drawCh4PlatformBox(g, blk, { fill: CH4_PALETTE.CARD, label: blk.label });
        }
      }
    }

    const banner = getBannerText();
    drawCh4Banner(g, { textEn: banner.en, textHi: banner.hi });
    drawCh4ActBadge(g, state.act, 3, 'MEGA SALE', 'MEGA SALE', {
      extraRight: state.act === 1 ? (state.saleEnded ? '1.5x G' : '0.5x G') : null,
    });
    drawCh4TransitionCurtain(
      g,
      state.transitionTimer,
      TRANSITION_DUR_S,
      state.act,
      state.act === 2 ? 'BATTERY 1% SCAM' : 'FAKE CREDITS',
      state.act === 2 ? '1% BATTERY TRAP' : 'NAKLI VICTORY'
    );
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    return [
      `L34 Act=${state.act} X=${pxToTileX(ctx.hero.x).toFixed(2)}t G=${ctx.hero.modifiers.gravityScale} Chg=${state.chargerPicked}`,
    ];
  },

  dispose(ctx) {
    ctx?.hero && (ctx.hero.modifiers.gravityScale = 1);
    if (state) state.disposed = true;
  },
};
