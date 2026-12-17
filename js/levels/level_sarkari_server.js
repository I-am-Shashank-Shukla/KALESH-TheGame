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

function buildAct1Platforms() {
  return [
    { id: 'l32_a1_start', x: tx(0), y: FLOOR_Y, w: tw(15.8), h: FLOOR_H, type: 'solid', customRender: true },
    { id: 'l32_a1_swapa', x: tx(17.1), y: tyFromFloor(1.0, 0.45), w: tw(3.5), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true },
    { id: 'l32_a1_swapb', x: tx(21.7), y: tyFromFloor(1.5, 0.45), w: tw(3.5), h: tw(0.45), type: 'solid', oneWay: true, passThrough: true, customRender: true },
    { id: 'l32_a1_end', x: tx(26.2), y: FLOOR_Y, w: tw(3.8), h: FLOOR_H, type: 'solid', customRender: true },
  ];
}

function buildAct1Hazards() {
  return [
    {
      id: 'l32_a1_spike1',
      x: tx(7.4),
      y: tyFromFloor(0, 0.72),
      w: tw(0.8),
      h: tw(0.72),
      type: 'spikes',
      direction: 'up',
      sound: 'bonk',
      reason: 'queue_bollard',
      roast: i18n.pick('Broke the queue barrier!', 'Line todne ki jaldi thi kya?'),
    },
    {
      id: 'l32_a1_spike2',
      x: tx(12.2),
      y: tyFromFloor(0, 0.72),
      w: tw(0.8),
      h: tw(0.72),
      type: 'spikes',
      direction: 'up',
      sound: 'bonk',
      reason: 'queue_bollard',
      roast: i18n.pick('Wait your turn, citizen!', 'Apni baari ka intezaar kar!'),
    },
  ];
}

function buildAct2Platforms() {
  const billFloor = {
    id: 'l32_a2_billfloor',
    x: tx(17.5),
    y: FLOOR_Y,
    w: tw(6.7),
    h: FLOOR_H,
    type: 'solid',
    customRender: true,
  };
  const ceiling = {
    id: 'l32_a2_ceiling',
    x: tx(17.5),
    y: 0,
    w: tw(6.7),
    h: tx(9.8), // Forces player across floor where bijli_bill sits until PAID
    type: 'solid',
    customRender: true,
  };
  return [
    { id: 'l32_a2_left', x: tx(0), y: FLOOR_Y, w: tw(17.5), h: FLOOR_H, type: 'solid', customRender: true },
    billFloor,
    ceiling,
    { id: 'l32_a2_right', x: tx(24.2), y: FLOOR_Y, w: tw(5.8), h: FLOOR_H, type: 'solid', customRender: true },
  ];
}

function buildAct3Platforms() {
  const steamLift = {
    id: 'l32_a3_lift',
    x: tx(11.1),
    y: tyFromFloor(1.9, 0.45),
    w: tw(4.0),
    h: tw(0.45),
    type: 'solid',
    customRender: true,
  };
  const signElevator = {
    id: 'l32_a3_signplat',
    x: tx(21.4),
    y: tyFromFloor(4.4, 0.45),
    w: tw(3.8),
    h: tw(0.45),
    type: 'solid',
    disabled: true,
    broken: true,
    customRender: true,
  };
  return {
    platforms: [
      { id: 'l32_a3_ground', x: tx(0), y: FLOOR_Y, w: tw(10.6), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l32_a3_step1', x: tx(6.0), y: tyFromFloor(2.0, 0.45), w: tw(3.8), h: tw(0.45), type: 'solid', customRender: true },
      steamLift,
      { id: 'l32_a3_balcony', x: tx(16.0), y: tyFromFloor(4.4, 0.48), w: tw(5.2), h: tw(0.48), type: 'solid', customRender: true },
      signElevator,
      { id: 'l32_a3_exitpad', x: tx(26.0), y: FLOOR_Y, w: tw(4.0), h: FLOOR_H, type: 'solid', customRender: true },
    ],
    steamLift,
    signElevator,
  };
}

function setupAct(ctx, actNum, withCurtain = false) {
  state.act = actNum;
  state.actTimer = 0;
  state.counter1Closed = false;
  state.fakeCpState = 'green';
  state.fakeCpX = tx(10.5);
  state.fakeCpTimer = 0;
  state.fakeCpSpikeActive = false;
  state.billPaid = false;
  state.billRequeueCooldown = 0;
  state.whistles = 0;
  state.whistleTimer = 0;
  state.liftTargetY = tyFromFloor(1.9, 0.45);
  state.lunchSignPhase = 'waiting';
  state.lunchSignTimer = 0;

  if (withCurtain) {
    state.transitionTimer = TRANSITION_DUR_S;
  }

  ctx.hero.x = SPAWN_X;
  ctx.hero.y = SPAWN_Y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = true;
  ctx.hero.standingPlatform = null;

  ctx.chaos?.disarm?.(ctx);

  if (actNum === 1) {
    state.platforms = buildAct1Platforms();
    state.hazards = buildAct1Hazards();
    state.steamLift = null;
    state.signElevator = null;
    state.billHazard = null;
    ctx.chaos?.arm?.({
      slug: 'sarkari_server',
      attempt: ctx.attempt || 1,
      seed: 3201,
      autoPick: false,
      events: ['jio_rubberband', 'autocorrect_swap'],
    });
    ctx.chaos?.force?.('jio_rubberband', 120);
  } else if (actNum === 2) {
    state.unlockedAct = Math.max(state.unlockedAct, 2);
    state.platforms = buildAct2Platforms();
    state.fakeCpSpike = {
      id: 'l32_a2_cpspike',
      x: tx(10.9),
      y: tyFromFloor(0, 0.65),
      w: tw(1.2),
      h: tw(0.65),
      type: 'spikes',
      direction: 'up',
      disabled: true,
      sound: 'stamp_thud',
      reason: 'server_timeout_cp',
      roast: i18n.pick('Fake checkpoint timed out right under your shoes!', 'Nakli checkpoint time-out ho gaya!'),
    };
    state.billHazard = {
      id: 'l32_a2_bill_zap',
      x: tx(17.7),
      y: FLOOR_Y - 12,
      w: tw(6.3),
      h: 14,
      direction: 'up',
      disabled: true,
      sound: 'breaker_pop',
      reason: 'bijli_bill',
      roast: i18n.pick('Pay the ₹14,999 bill in the top HUD first!', 'Pehle upar PAY dabaa ke ₹14,999 bijli bill bhar!'),
    };
    state.hazards = [state.fakeCpSpike, state.billHazard];
    ctx.chaos?.arm?.({
      slug: 'sarkari_server',
      attempt: ctx.attempt || 1,
      seed: 3202,
      autoPick: false,
      events: ['bijli_bill'],
      onInteract: (_ev, actionId) => {
        if (actionId === 'pay_bill' && state) {
          state.billPaid = true;
          if (state.billHazard) state.billHazard.disabled = true;
          ctx.audio?.play?.('marks_ding');
          ctx.narrator?.roast?.(
            i18n.pick('Bill paid! Counter 2 unlocked.', 'Bill jama ho gaya! Counter 2 pe chal.'),
            { duration: 2.0, syncHud: true }
          );
        }
      },
    });
  } else {
    state.unlockedAct = 3;
    const a3 = buildAct3Platforms();
    state.platforms = a3.platforms;
    state.steamLift = a3.steamLift;
    state.signElevator = a3.signElevator;
    state.billHazard = null;
    state.hazards = [];
    ctx.chaos?.arm?.({
      slug: 'sarkari_server',
      attempt: ctx.attempt || 1,
      seed: 3203,
      autoPick: false,
      events: ['cooker_seeti'],
    });
  }

  syncWorld(ctx);
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = state.hazards;
  const backDoorBox = rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 });
  ctx.world.level.exit = {
    ...backDoorBox,
    fake: false,
    hidden: state.act !== 3 || state.lunchSignPhase === 'waiting',
    disabled: state.act !== 3 || state.lunchSignPhase === 'waiting',
  };
}

function getBannerText() {
  if (!state) return { en: '', hi: '' };
  if (state.act === 1) {
    return state.counter1Closed
      ? { en: 'Counter 1 closed! Go to Counter 2.', hi: 'Counter 1 band hai! Counter 2 jaa.' }
      : { en: 'Queue slowly. Mind the laggy counter swap.', hi: 'Line mein chal. Network lag sambhal ke.' };
  }
  if (state.act === 2) {
    if (state.billPaid) {
      return { en: 'Bill paid. Walk to Counter 2!', hi: 'Bill bhar diya! Seedha Counter 2 jaa.' };
    }
    return state.fakeCpState === 'timeout'
      ? { en: 'Server timeout! Tap PAY on the ₹14,999 bill above.', hi: 'Server down! Upar ₹14,999 bijli bill PAY kar.' }
      : { en: 'Green checkpoint looks totally trustworthy...', hi: 'Green checkpoint bilkul pakka lag raha hai na...' };
  }
  if (state.lunchSignPhase === 'waiting') {
    return { en: 'Wait for 3 cooker whistles to raise the lift!', hi: '3 cooker seeti sun, steam lift upar jaayegi!' };
  }
  return { en: 'Lunch break! Ride the falling sign to the back door.', hi: 'Lunch break! Girte sign pe chadh ke back door nikal!' };
}

export default {
  id: 31,
  slot: 31,
  slug: 'sarkari_server',
  code: 'LVL 32',
  name: '404: PATIENCE NOT FOUND',
  title: 'LVL 32 — 404: PATIENCE NOT FOUND',
  clearTitle: 'LVL 32 CLEARED — FILE APPROVED!',
  theme: 'sarkari',
  narratorIntro: 'Counter 1 is closed. Please queue cleanly.',
  narratorShame: 'Queued through lag, server timeouts, and a 2-5 PM lunch break just to get trolled.',
  narratorZeroDeath: 'Zero deaths at the government office?! Impossible bribe suspected.',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Act 1: Hop queue bollards and cross to Counter 2. Act 2: Ignore the fake green checkpoint and tap PAY on the bill HUD before crossing. Act 3: Ride the 3-whistle steam lift, then ride the falling LUNCH BREAK sign into the back door.',
    sound: 'yaad_aya',
  },
  spawn: { x: SPAWN_X, y: SPAWN_Y },
  platforms: [],
  hazards: [],
  exit: rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 }),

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
      counter1Closed: false,
      fakeCpState: 'green',
      fakeCpX: tx(10.5),
      fakeCpTimer: 0,
      fakeCpSpike: null,
      fakeCpSpikeActive: false,
      billHazard: null,
      billPaid: false,
      billRequeueCooldown: 0,
      whistles: 0,
      whistleTimer: 0,
      steamLift: null,
      liftTargetY: tyFromFloor(1.9, 0.45),
      signElevator: null,
      lunchSignPhase: 'waiting',
      lunchSignTimer: 0,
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
      // Queue conveyor slowdown toward left
      if (hero.grounded && hero.x >= tx(2.8) && hero.x <= tx(15.6)) {
        hero.x = Math.max(tx(0.6), hero.x - 42 * dt);
      }

      // Check Counter 1 gate at x >= 26.8t -> slam & advance to Act 2
      if (!state.counter1Closed && hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        state.counter1Closed = true;
        ctx.audio?.play?.('stamp_thud');
        ctx.renderer?.triggerShake?.(7, 0.16);
        ctx.narrator?.roast?.(
          i18n.pick('COUNTER CLOSED — GO TO COUNTER 2!', 'COUNTER 1 BAND — COUNTER 2 PE JAA!'),
          { duration: 2.0, syncHud: true }
        );
        setupAct(ctx, 2, true);
        return;
      }
    } else if (state.act === 2) {
      // Fake mid-level green checkpoint turns red & slides backward
      if (state.fakeCpState === 'green' && hCenterT >= 10.6) {
        state.fakeCpState = 'timeout';
        state.fakeCpTimer = 0;
        ctx.audio?.play?.('glitch_error_pop');
        ctx.narrator?.roast?.(
          i18n.pick('SERVER TIMEOUT! Checkpoint rejected!', 'SERVER TIMEOUT! Checkpoint ud gaya!'),
          { duration: 2.0, syncHud: true }
        );
        // Trigger Bijli Bill chaos event (PAY button in top HUD)
        ctx.chaos?.force?.('bijli_bill', 0);
      }

      if (state.fakeCpState === 'timeout') {
        state.fakeCpTimer += dt;
        state.fakeCpX = Math.max(tx(2.4), state.fakeCpX - 180 * dt);
        if (!state.fakeCpSpikeActive && state.fakeCpTimer >= 0.65) {
          state.fakeCpSpikeActive = true;
          if (state.fakeCpSpike) state.fakeCpSpike.disabled = false;
        }
      }

      // Electrify floor strip while Bijli Bill is active or unpaid after bill triggers
      const billActive = ctx.chaos?.getState?.()?.activeEventId === 'bijli_bill';
      if (state.billHazard) {
        state.billHazard.disabled = state.billPaid || (!billActive && state.fakeCpState !== 'timeout');
      }

      // If unpaid after timeout expires, allow clean retry of bill prompt
      if (state.fakeCpState === 'timeout' && !state.billPaid && !billActive) {
        const cState = ctx.chaos?.getState?.();
        if (cState?.state === 'IDLE' && cState?.queuedCount === 0) {
          ctx.chaos?.force?.('bijli_bill', 0);
        }
      }

      // Counter 2 gate at x >= 27.2t advances to Act 3
      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        ctx.audio?.play?.('marks_ding');
        setupAct(ctx, 3, true);
        return;
      }
    } else if (state.act === 3) {
      // Cooker whistles step up the steam lift (3 whistles -> top balcony)
      if (state.whistles < 3 && (hero.standingPlatform === state.steamLift || hCenterT >= 9.2)) {
        state.whistleTimer += dt;
        if (state.whistleTimer >= 0.55) {
          state.whistleTimer = 0;
          state.whistles += 1;
          ctx.audio?.play?.('cooker_whistle');
          ctx.renderer?.triggerShake?.(4, 0.10);
          if (state.whistles === 3) {
            state.liftTargetY = tyFromFloor(4.48, 0.45);
          }
        }
      }

      if (state.steamLift) {
        const prevY = state.steamLift.y;
        if (state.steamLift.y > state.liftTargetY) {
          state.steamLift.y = Math.max(state.liftTargetY, state.steamLift.y - 115 * dt);
        }
        state.steamLift.dy = state.steamLift.y - prevY;
        state.steamLift.dx = 0;
      }

      // Upper Fake Exit slams "LUNCH BREAK (2-5 PM)" and drops rideable sign elevator
      if (state.lunchSignPhase === 'waiting' && hCenterT >= 20.6 && hero.y + hero.h <= tyFromFloor(4.1, 0) + 16) {
        state.lunchSignPhase = 'falling';
        state.lunchSignTimer = 0;
        ctx.audio?.play?.('stamp_thud');
        ctx.renderer?.triggerShake?.(8, 0.18);
        if (state.signElevator) {
          state.signElevator.broken = false;
          state.signElevator.disabled = false;
        }
        syncWorld(ctx);
      }

      if (state.lunchSignPhase === 'falling' && state.signElevator) {
        state.lunchSignTimer += dt;
        const prevY = state.signElevator.y;
        const targetY = tyFromFloor(0.15, 0.45);
        if (state.signElevator.y < targetY) {
          state.signElevator.y = Math.min(targetY, state.signElevator.y + 72 * dt);
        } else {
          state.lunchSignPhase = 'landed';
        }
        state.signElevator.dy = state.signElevator.y - prevY;
        state.signElevator.dx = 0;
      }
    }

    if (hero.y + hero.h > FLOOR_Y + 40) {
      ctx.triggerDeath(
        i18n.pick('Fell through the government paperwork abyss!', 'Sarkari file ke gaddhe mein gir gaya!'),
        'faaah',
        { reason: 'pit' }
      );
    }
  },

  draw(ctx, g) {
    if (!state) return;

    if (state.act === 1) {
      drawCh4Floor(g, tx(0), tw(15.8), i18n.pick('CONVEYOR QUEUE', 'LINE MEIN CHAL'));
      drawCh4SpikedPit(g, tx(15.8), tw(10.4));
      drawCh4Floor(g, tx(26.2), tw(3.8), 'COUNTER 1');

      drawCh4PlatformBox(g, state.platforms[1], {
        fill: CH4_PALETTE.CARD,
        label: i18n.pick('TOKEN A', 'TOKEN A'),
      });
      drawCh4PlatformBox(g, state.platforms[2], {
        fill: CH4_PALETTE.AMBER,
        label: i18n.pick('TOKEN B', 'TOKEN B'),
      });

      // Counter 1 Booth
      const door = rectTiles({ x: 27.3, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.RED;
      g.fillRect(door.x, door.y, door.w, door.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(door.x, door.y, door.w, door.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('COUNTER 1', door.x + door.w * 0.5, door.y - 10);
      g.restore();
    } else if (state.act === 2) {
      drawCh4Floor(g, tx(0), tw(17.5), i18n.pick('SERVER LOBBY', 'SERVER LOBBY'));
      const billActive = !state.billPaid && state.billHazard && !state.billHazard.disabled;
      drawCh4Floor(g, tx(17.5), tw(6.7), billActive ? '₹14,999 LIVE' : 'PAID ✓', {
        fill: billActive ? '#FEE2E2' : '#D1FAE5',
        crust: billActive ? CH4_PALETTE.RED : CH4_PALETTE.EMERALD,
      });
      drawCh4Floor(g, tx(24.2), tw(5.8), 'COUNTER 2');

      // Low ceiling block keeping bill path grounded until paid
      const ceil = state.platforms[2];
      drawCh4PlatformBox(g, ceil, {
        fill: '#DFDBD0',
        label: billActive ? i18n.pick('PAY BILL ABOVE TO CROSS', 'UPAR PAY KARKE AAGE JAA') : 'CLEAR ✓',
      });

      // Fake checkpoint flag
      const cpY = FLOOR_Y - 58;
      g.save();
      g.fillStyle = CH4_PALETTE.INK;
      g.fillRect(state.fakeCpX, cpY, 4, 58);
      const isTimeout = state.fakeCpState === 'timeout';
      g.fillStyle = isTimeout ? CH4_PALETTE.RED : CH4_PALETTE.EMERALD;
      g.fillRect(state.fakeCpX + 4, cpY, 108, 26);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(state.fakeCpX + 4, cpY, 108, 26);
      g.fillStyle = isTimeout ? '#FFFFFF' : CH4_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(isTimeout ? 'SERVER TIMEOUT' : 'CHECKPOINT ✓', state.fakeCpX + 58, cpY + 13);
      g.restore();

      if (state.fakeCpState === 'timeout' && !state.fakeCpSpikeActive) {
        g.save();
        g.strokeStyle = CH4_PALETTE.RED;
        g.lineWidth = 2;
        g.setLineDash([4, 3]);
        g.strokeRect(state.fakeCpSpike.x, state.fakeCpSpike.y, state.fakeCpSpike.w, state.fakeCpSpike.h);
        g.restore();
      }

      // Counter 2 Portal
      const c2 = rectTiles({ x: 27.3, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.EMERALD;
      g.fillRect(c2.x, c2.y, c2.w, c2.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(c2.x, c2.y, c2.w, c2.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('COUNTER 2', c2.x + c2.w * 0.5, c2.y - 10);
      g.restore();
    } else {
      drawCh4Floor(g, tx(0), tw(10.6), 'SHAFT');
      drawCh4SpikedPit(g, tx(10.6), tw(15.4));
      drawCh4Floor(g, tx(26.0), tw(4.0), 'BACK DOOR');

      drawCh4PlatformBox(g, state.platforms[1], { fill: CH4_PALETTE.CARD, label: 'STEP 1' });
      drawCh4PlatformBox(g, state.steamLift, {
        fill: CH4_PALETTE.BLUE,
        label: `STEAM ${state.whistles}/3`,
      });
      drawCh4PlatformBox(g, state.platforms[3], { fill: CH4_PALETTE.PLATFORM, label: 'TOP COUNTER' });

      if (state.signElevator && !state.signElevator.broken) {
        drawCh4PlatformBox(g, state.signElevator, {
          fill: CH4_PALETTE.AMBER,
          label: 'LUNCH BREAK (2-5 PM)',
        });
      } else {
        const fakeDoor = rectTiles({ x: 21.8, y: 4.4, w: 1.5, h: 2.0 });
        g.save();
        g.fillStyle = CH4_PALETTE.EMERALD;
        g.fillRect(fakeDoor.x, fakeDoor.y, fakeDoor.w, fakeDoor.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 3;
        g.strokeRect(fakeDoor.x, fakeDoor.y, fakeDoor.w, fakeDoor.h);
        g.fillStyle = CH4_PALETTE.INK;
        g.font = '800 8.5px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('EXIT', fakeDoor.x + fakeDoor.w * 0.5, fakeDoor.y - 8);
        g.restore();
      }
    }

    const banner = getBannerText();
    drawCh4Banner(g, { textEn: banner.en, textHi: banner.hi });
    drawCh4ActBadge(g, state.act, 3, 'SARKARI QUEUE', 'SARKARI DAFTAR', {
      extraRight: state.act === 2 && state.billPaid ? 'PAID ✓' : null,
    });
    drawCh4TransitionCurtain(
      g,
      state.transitionTimer,
      TRANSITION_DUR_S,
      state.act,
      state.act === 2 ? 'SERVER TIMEOUT' : 'LUNCH BREAK SHAFT',
      state.act === 2 ? 'SERVER DOWN' : 'LUNCH BREAK 2-5 PM'
    );
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    return [
      `L32 Act=${state.act} X=${pxToTileX(ctx.hero.x).toFixed(2)}t Paid=${state.billPaid} Whistles=${state.whistles} Sign=${state.lunchSignPhase}`,
    ];
  },

  dispose() {
    if (state) state.disposed = true;
  },
};
