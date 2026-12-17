import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import {
  CH4_PALETTE,
  drawCh4ActBadge,
  drawCh4Banner,
  drawCh4Floor,
  drawCh4LoadSheddingOverlay,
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
  state.reports = 0;
  state.peekCycleT = 0;
  state.chappal = null;
  state.fakeDoors = [];
  state.balconySlabs = [];
  state.callResolved = false;
  state.callForced = false;
  state.ulteTimer = 0;
  state.drone = null;

  if (withCurtain) state.transitionTimer = TRANSITION_DUR_S;

  ctx.hero.x = SPAWN_X;
  ctx.hero.y = SPAWN_Y;
  ctx.hero.vx = 0;
  ctx.hero.vy = 0;
  ctx.hero.grounded = true;
  ctx.hero.standingPlatform = null;

  ctx.chaos?.disarm?.(ctx);

  if (actNum === 1) {
    state.platforms = [
      { id: 'l33_a1_f1', x: tx(0), y: FLOOR_Y, w: tw(8.5), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l33_a1_f2', x: tx(10.5), y: FLOOR_Y, w: tw(8.0), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l33_a1_f3', x: tx(20.5), y: FLOOR_Y, w: tw(9.5), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.chappal = {
      id: 'l33_a1_chappal',
      x: tx(28),
      y: tx(2),
      w: 36,
      h: 18,
      active: false,
      disabled: true,
      customRender: true,
      sound: 'chappal_slap',
      reason: 'chappal_report',
      roast: i18n.pick('3 neighbor reports! Flying slipper deployed!', '3 gossip reports! Udti chappal aa gayi!'),
    };
    state.hazards = [state.chappal];
    ctx.chaos?.arm?.({
      slug: 'log_kya_kahenge',
      attempt: ctx.attempt || 1,
      seed: 3301,
      autoPick: false,
      events: ['padosi_peek'],
    });
  } else if (actNum === 2) {
    state.unlockedAct = Math.max(state.unlockedAct, 2);
    state.platforms = [
      { id: 'l33_a2_f1', x: tx(0), y: FLOOR_Y, w: tw(8.2), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l33_a2_f2', x: tx(9.8), y: FLOOR_Y, w: tw(10.0), h: FLOOR_H, type: 'solid', customRender: true },
      { id: 'l33_a2_f3', x: tx(21.4), y: FLOOR_Y, w: tw(8.6), h: FLOOR_H, type: 'solid', customRender: true },
    ];
    state.drone = {
      id: 'l33_a2_drone',
      x: tx(18.2),
      y: tyFromFloor(1.65, 0.9),
      baseY: tyFromFloor(1.65, 0.9),
      w: tw(1.0),
      h: tw(0.9),
      disabled: false,
      customRender: true,
      sound: 'breaker_pop',
      reason: 'dark_drone',
      roast: i18n.pick('Walked right into the society CCTV drone in the dark!', 'Andhere mein CCTV drone se bhid gaya!'),
    };
    state.fakeDoors = [
      { id: 'fd1', ...rectTiles({ x: 4.6, y: 0, w: 1.35, h: 1.45 }), msgEn: 'EXIT HERE!', msgHi: 'IDHAR EXIT HAI!' },
      { id: 'fd2', ...rectTiles({ x: 14.0, y: 0, w: 1.35, h: 1.45 }), msgEn: 'TRUST ME!', msgHi: 'BILKUL SAFE HAI!' },
      { id: 'fd3', ...rectTiles({ x: 24.8, y: 0, w: 1.35, h: 1.45 }), msgEn: 'SHORTCUT!', msgHi: 'VIP RAASTA!' },
    ];
    state.hazards = [state.drone];
    ctx.audio?.play?.('breaker_pop');
    ctx.chaos?.arm?.({
      slug: 'log_kya_kahenge',
      attempt: ctx.attempt || 1,
      seed: 3302,
      autoPick: false,
      events: ['load_shedding'],
    });
  } else {
    state.unlockedAct = 3;
    const porch = { id: 'l33_a3_porch', x: tx(0), y: FLOOR_Y, w: tw(7.5), h: FLOOR_H, type: 'solid', customRender: true };
    state.callGate = {
      id: 'l33_a3_gate',
      x: tx(7.0),
      y: tx(4.2),
      w: tw(0.55),
      h: tyFromFloor(0, 0) - tx(4.2),
      type: 'solid',
      broken: false,
      customRender: true,
    };
    const slabSpecs = [8.9, 12.5, 16.1, 19.7, 23.3];
    state.balconySlabs = slabSpecs.map((sx, idx) => ({
      id: `l33_a3_slab${idx}`,
      x: tx(sx),
      y: tyFromFloor(0.3, 0.42),
      w: tw(2.3),
      h: tw(0.42),
      type: 'solid',
      broken: false,
      crumbleT: 0,
      stepped: false,
      customRender: true,
    }));
    const endBalcony = { id: 'l33_a3_end', x: tx(26.8), y: FLOOR_Y, w: tw(3.2), h: FLOOR_H, type: 'solid', customRender: true };
    state.platforms = [porch, state.callGate, ...state.balconySlabs, endBalcony];
    state.hazards = [];
    ctx.chaos?.arm?.({
      slug: 'log_kya_kahenge',
      attempt: ctx.attempt || 1,
      seed: 3303,
      autoPick: false,
      events: ['fake_mummy_call'],
      onInteract: (_ev, actionId) => {
        if (actionId === 'decline_call' && state) {
          state.callResolved = true;
          if (state.callGate) state.callGate.broken = true;
          state.ulteTimer = 3.0;
          ctx.hero.modifiers.controlsReversed = true;
          ctx.audio?.play?.('crt_glitch');
          ctx.narrator?.roast?.(
            i18n.pick('DECLINED MOM?! Shock reversed your controls for 3s!', 'Mummy ka call kaata?! Shock se controls ulte 3s!'),
            { duration: 2.6, syncHud: true }
          );
          syncWorld(ctx);
        }
      },
    });
  }

  syncWorld(ctx);
}

function syncWorld(ctx) {
  if (!state || !ctx?.world?.level) return;
  ctx.world.level.platforms = state.platforms;
  ctx.world.level.hazards = state.hazards;
  const exitBox = rectTiles({ x: 27.6, y: 0, w: 1.4, h: 2.0 });
  const canExit = state.act === 3 && state.callResolved;
  ctx.world.level.exit = {
    ...exitBox,
    fake: false,
    hidden: !canExit,
    disabled: !canExit,
  };
}

function getWindowEyePhase() {
  // 0..1.4s OPEN(SAFE), 1.4..2.1s WARN, 2.1..3.5s RED WATCHING
  const cycle = state.peekCycleT % 3.5;
  if (cycle < 1.4) return 'safe';
  if (cycle < 2.1) return 'warn';
  return 'watching';
}

function getBannerText() {
  if (!state) return { en: '', hi: '' };
  if (state.act === 1) {
    const phase = getWindowEyePhase();
    if (phase === 'watching') {
      return { en: `DON'T JUMP! Eyes are RED (${state.reports}/3 reports)`, hi: `KOODNA MAT! Padosi dekh rahe hain (${state.reports}/3)` };
    }
    return { en: `Move calmly. Avoid jumping on RED windows (${state.reports}/3)`, hi: `Laal khidki khulne par mat koodna (${state.reports}/3)` };
  }
  if (state.act === 2) {
    return { en: 'Power cut! Follow red hazard glow, ignore fake exit whispers.', hi: 'Bijli gayi! Laal glow se bach, nakli darwazon ko chhod.' };
  }
  if (!state.callResolved) {
    return { en: 'Incoming call from MOM! Tap DECLINE above to unlock gate.', hi: 'Mummy ka call! Upar DECLINE dabaa ke gate khol.' };
  }
  if (state.ulteTimer > 0) {
    return { en: `SHOCKED: Controls flipped for ${state.ulteTimer.toFixed(1)}s! Wait on porch or reverse.`, hi: `Controls ulte hain (${state.ulteTimer.toFixed(1)}s)! Wait kar ya ulta chal.` };
  }
  return { en: 'Sprint across the crumbling balconies to your Home Exit!', hi: 'Toot-ti balcony pe tez bhaag ke Exit door pahunch!' };
}

export default {
  id: 32,
  slot: 32,
  slug: 'log_kya_kahenge',
  code: 'LVL 33',
  name: 'NEIGHBORHOOD WATCH',
  title: 'LVL 33 — NEIGHBORHOOD WATCH',
  clearTitle: 'LVL 33 CLEARED — GOSSIP SURVIVED!',
  theme: 'neighborhood',
  narratorIntro: 'Smile! Four neighbors are already filming your jumps.',
  narratorShame: 'Three neighborhood reports and a flying slipper ended your reputation.',
  narratorZeroDeath: 'Not a single neighbor caught you slipping. Legendary stealth.',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Act 1: Never jump while the background window eye is RED (3 reports = slipper). Act 2: Dodge glowing red drone & pits; ignore fake doors. Act 3: Tap DECLINE on Mom\'s call, wait 3s for inverted controls to expire, then sprint across crumbling balconies.',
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
      wasAirborne: false,
      reports: 0,
      peekCycleT: 0,
      chappal: null,
      fakeDoors: [],
      balconySlabs: [],
      callGate: null,
      callResolved: false,
      callForced: false,
      ulteTimer: 0,
      drone: null,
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
      state.peekCycleT += dt;
      const eyePhase = getWindowEyePhase();
      const jumpedNow = hero.vy < -150 && !hero.grounded && !state.wasAirborne;
      state.wasAirborne = !hero.grounded;

      if (jumpedNow && eyePhase === 'watching') {
        state.reports += 1;
        ctx.audio?.play?.('parrot_squawk');
        ctx.narrator?.roast?.(
          i18n.pick(`Sharma Ji reported your jump! (${state.reports}/3)`, `Sharma Ji ne dekh liya! (${state.reports}/3)`),
          { duration: 1.6, syncHud: true }
        );
        if (state.reports >= 3 && state.chappal && !state.chappal.active) {
          state.chappal.active = true;
          state.chappal.disabled = false;
          state.chappal.x = LOGICAL_WIDTH - 40;
          state.chappal.y = Math.max(120, hero.y - 60);
          ctx.audio?.play?.('siren_ticker');
        }
      }

      if (state.chappal?.active) {
        const dx = hero.x + hero.w * 0.5 - (state.chappal.x + state.chappal.w * 0.5);
        const dy = hero.y + hero.h * 0.5 - (state.chappal.y + state.chappal.h * 0.5);
        const d = Math.max(1, Math.hypot(dx, dy));
        state.chappal.x += (dx / d) * 620 * dt;
        state.chappal.y += (dy / d) * 620 * dt;
      }

      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 2, true);
        return;
      }
    } else if (state.act === 2) {
      if (state.drone) {
        state.drone.y = state.drone.baseY + Math.sin(state.actTimer * 2.2) * 38;
      }
      for (const fd of state.fakeDoors) {
        if (rectsOverlap(hero, fd)) {
          ctx.triggerDeath(
            i18n.pick('Walked into a fake neighborhood gossip door!', 'Mohalle ki afwah wale nakli darwaze mein ghus gaya!'),
            'shakal_dekhi',
            { reason: 'fake_gossip_door' }
          );
          return;
        }
      }
      if (hCenterT >= 27.2 && hero.y + hero.h >= FLOOR_Y - 18) {
        setupAct(ctx, 3, true);
        return;
      }
    } else if (state.act === 3) {
      if (!state.callForced && hCenterT >= 2.2) {
        state.callForced = true;
        ctx.chaos?.force?.('fake_mummy_call', 0);
      }
      if (state.callResolved && state.ulteTimer > 0) {
        state.ulteTimer = Math.max(0, state.ulteTimer - dt);
        if (state.ulteTimer === 0) {
          hero.modifiers.controlsReversed = false;
        } else {
          hero.modifiers.controlsReversed = true;
        }
      }
      for (const slab of state.balconySlabs) {
        if (slab.broken) continue;
        if (!slab.stepped && hero.standingPlatform === slab) {
          slab.stepped = true;
          ctx.audio?.play?.('click');
        }
        if (slab.stepped) {
          slab.crumbleT += dt;
          if (slab.crumbleT >= 0.65) {
            slab.broken = true;
          }
        }
      }
    }

    if (hero.y + hero.h > FLOOR_Y + 40) {
      ctx.triggerDeath(
        i18n.pick('Dropped straight down in front of the entire street!', 'Poore mohalle ke saamne gaddhe mein gir gaya!'),
        'faaah',
        { reason: 'pit' }
      );
    }
  },

  draw(ctx, g) {
    if (!state) return;

    if (state.act === 1) {
      drawCh4Floor(g, tx(0), tw(8.5), 'BLOCK A');
      drawCh4SpikedPit(g, tx(8.5), tw(2.0));
      drawCh4Floor(g, tx(10.5), tw(8.0), 'BLOCK B');
      drawCh4SpikedPit(g, tx(18.5), tw(2.0));
      drawCh4Floor(g, tx(20.5), tw(9.5), 'SOCIETY GATE');

      // 3 Apartment Surveillance Windows
      const eyePhase = getWindowEyePhase();
      const winColor =
        eyePhase === 'watching' ? CH4_PALETTE.RED : eyePhase === 'warn' ? CH4_PALETTE.AMBER : '#A7F3D0';
      for (let i = 0; i < 3; i++) {
        const wx = tx(5.5 + i * 7.2);
        const wy = tx(5.8);
        g.save();
        g.fillStyle = CH4_PALETTE.CARD;
        g.fillRect(wx, wy, 72, 54);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 3;
        g.strokeRect(wx, wy, 72, 54);
        g.fillStyle = winColor;
        g.fillRect(wx + 6, wy + 6, 60, 42);
        g.fillStyle = CH4_PALETTE.INK;
        g.beginPath();
        g.arc(wx + 36, wy + 27, eyePhase === 'watching' ? 11 : 6, 0, Math.PI * 2);
        g.fill();
        g.font = '800 8.5px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText(eyePhase === 'watching' ? 'WATCHING!' : eyePhase === 'warn' ? 'BLINKING' : 'SAFE', wx + 36, wy - 8);
        g.restore();
      }

      if (state.chappal?.active) {
        g.save();
        g.fillStyle = CH4_PALETTE.RED;
        g.fillRect(state.chappal.x, state.chappal.y, state.chappal.w, state.chappal.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(state.chappal.x, state.chappal.y, state.chappal.w, state.chappal.h);
        g.fillStyle = '#FFFFFF';
        g.font = '800 8px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('CHAPPAL!', state.chappal.x + state.chappal.w * 0.5, state.chappal.y + 12);
        g.restore();
      }

      const gate = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.EMERALD;
      g.fillRect(gate.x, gate.y, gate.w, gate.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(gate.x, gate.y, gate.w, gate.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('GATE →', gate.x + gate.w * 0.5, gate.y - 10);
      g.restore();
    } else if (state.act === 2) {
      drawCh4Floor(g, tx(0), tw(8.2), 'DARK HALL');
      drawCh4SpikedPit(g, tx(8.2), tw(1.6));
      drawCh4Floor(g, tx(9.8), tw(10.0), 'CORRIDOR');
      drawCh4SpikedPit(g, tx(19.8), tw(1.6));
      drawCh4Floor(g, tx(21.4), tw(8.6), 'STAIRWELL');

      // Fake whispering exit doors
      for (const fd of state.fakeDoors) {
        g.save();
        g.fillStyle = CH4_PALETTE.EMERALD;
        g.fillRect(fd.x, fd.y, fd.w, fd.h);
        g.strokeStyle = CH4_PALETTE.INK;
        g.lineWidth = 2.5;
        g.strokeRect(fd.x, fd.y, fd.w, fd.h);
        g.fillStyle = CH4_PALETTE.INK;
        g.font = '800 8px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText(i18n.pick(fd.msgEn, fd.msgHi), fd.x + fd.w * 0.5, fd.y - 8);
        g.restore();
      }

      if (state.drone) {
        drawCh4PlatformBox(g, state.drone, { fill: CH4_PALETTE.RED, label: 'CCTV', labelColor: '#FFFFFF' });
      }

      const gate = rectTiles({ x: 27.2, y: 0, w: 1.5, h: 2.1 });
      g.save();
      g.fillStyle = CH4_PALETTE.BLUE;
      g.fillRect(gate.x, gate.y, gate.w, gate.h);
      g.strokeStyle = CH4_PALETTE.INK;
      g.lineWidth = 3;
      g.strokeRect(gate.x, gate.y, gate.w, gate.h);
      g.fillStyle = CH4_PALETTE.INK;
      g.font = '800 8.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('STAIRS →', gate.x + gate.w * 0.5, gate.y - 8);
      g.restore();

      // Load Shedding Spotlight Overlay (hazards outline glow clearly!)
      const pitOutlineA = { x: tx(8.2), y: FLOOR_Y, w: tw(1.6), h: 48 };
      const pitOutlineB = { x: tx(19.8), y: FLOOR_Y, w: tw(1.6), h: 48 };
      drawCh4LoadSheddingOverlay(g, ctx.hero, [pitOutlineA, pitOutlineB, state.drone, ...state.fakeDoors]);
    } else {
      drawCh4Floor(g, tx(0), tw(7.5), i18n.pick('SAFE PORCH', 'SAFE BALCONY'));
      drawCh4SpikedPit(g, tx(7.5), tw(19.3));
      drawCh4Floor(g, tx(26.8), tw(3.2), 'HOME');

      if (state.callGate && !state.callGate.broken) {
        drawCh4PlatformBox(g, state.callGate, { fill: CH4_PALETTE.RED, label: 'CALL', labelColor: '#FFFFFF' });
      }
      for (const slab of state.balconySlabs) {
        drawCh4PlatformBox(g, slab, {
          fill: slab.stepped ? CH4_PALETTE.AMBER : CH4_PALETTE.CARD,
          label: slab.stepped ? 'CRACK!' : 'BALCONY',
        });
      }
    }

    const banner = getBannerText();
    drawCh4Banner(g, { textEn: banner.en, textHi: banner.hi });
    drawCh4ActBadge(g, state.act, 3, 'NEIGHBORHOOD', 'SHARMA JI CCTV', {
      extraRight: state.act === 1 ? `RPT ${state.reports}/3` : state.ulteTimer > 0 ? 'ULTE!' : null,
    });
    drawCh4TransitionCurtain(
      g,
      state.transitionTimer,
      TRANSITION_DUR_S,
      state.act,
      state.act === 2 ? 'POWER CUT' : 'GOSSIP BALCONY',
      state.act === 2 ? 'LOAD SHEDDING' : 'MUMMY CALL'
    );
  },

  getDebugInfo(ctx) {
    if (!state) return [];
    return [
      `L33 Act=${state.act} X=${pxToTileX(ctx.hero.x).toFixed(2)}t Reports=${state.reports} CallRes=${state.callResolved}`,
    ];
  },

  dispose(ctx) {
    ctx?.hero && (ctx.hero.modifiers.controlsReversed = false);
    if (state) state.disposed = true;
  },
};
