import { LOGICAL_WIDTH, PHYSICS } from '../config.js';
import { rectsOverlap } from '../physics.js';
import { i18n } from '../systems/i18n.js';
import { tiles } from '../utils/tiles.js';
import { CH3_PALETTE, drawCh3Floor, drawOvermindBanner } from './chapter3Common.js';
import {
  ACT_BANNER_FRAMES,
  REG_TELL_FRAMES,
  assertJumpBudget,
  drawActBannerStamp,
  drawRegistrationMarkTell,
  hashSeed,
  mulberry32,
  playActBannerAudio,
} from './chapter3Helpers.js';

const { FLOOR_Y, FLOOR_H, TILE, tx, tyFromFloor, tw } = tiles;

// Enforce <= 78% jump physics budget across all 3 platforms & floor->stomp arc
assertJumpBudget(76 / TILE, 0);          // Floor (472) -> Plat A/C (396)
assertJumpBudget(54 / TILE, 2.5);        // Plat A (396) -> Plat B (342)
assertJumpBudget(30 / TILE, 0);          // Floor -> Stomp RESTART (rise <= 1.0t)

const SPAWN_POS = Object.freeze({
  x: tx(1.2),
  y: tyFromFloor(0, PHYSICS.PLAYER_HEIGHT / TILE),
});

const MAIN_FLOOR = Object.freeze({
  id: 'hp_floor',
  x: 0,
  y: FLOOR_Y,
  w: tw(30),
  h: FLOOR_H,
  type: 'solid',
  customRender: true,
});

const PLAT_A = Object.freeze({
  id: 'hp_plat_a',
  x: 80,
  y: FLOOR_Y - 76, // 364px
  w: 208,
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const PLAT_B = Object.freeze({
  id: 'hp_plat_b',
  x: 368,
  y: FLOOR_Y - 130, // 310px
  w: 224,
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

const PLAT_C = Object.freeze({
  id: 'hp_plat_c',
  x: 672,
  y: FLOOR_Y - 76, // 364px
  w: 208,
  h: 16,
  type: 'solid',
  oneWay: true,
  passThrough: true,
  customRender: true,
});

// Top-center Editorial Boss Eye strictly inside top 55% (y = 66..124 < 297px)
const BOSS_EYE = Object.freeze({ cx: 480, cy: 96, w: 120, h: 56 });
const BLOCK_LANES = Object.freeze([296, 448, 600]);

const EXIT_DOOR = Object.freeze({
  x: tx(27.5),
  y: FLOOR_Y - 62,
  w: 42,
  h: 62,
  fake: false,
  hidden: true,
  disabled: true,
});

let state = null;

function createState(attempt = 1) {
  const rng = mulberry32(hashSeed('heist_phase', attempt));
  return {
    attempt,
    frame: 0,
    act: 1, // 1=Orbit Heist, 2=Fake Safety + Spinner Return, 3=Stomp Cursed Restart
    clueReclaimed: false,
    deathsReclaimed: false,
    fakeSafetyFrames: 0,
    spinnerActiveCycle: false,
    bossHp: 3, // 3 stomps shatter Boss Eye
    bossShattered: false,
    clueIcon: { x: 200, y: 340, w: 46, h: 30 },
    deathsIcon: { x: 640, y: 340, w: 56, h: 30 },
    restartIcon: {
      x: 240,
      y: FLOOR_Y - 30, // rise = 0.94t <= 1.0t above floor!
      w: 50,
      h: 30,
      vx: -145,
      flyingToEye: false,
      flyT: 0,
      originX: 240,
      originY: FLOOR_Y - 30,
    },
    prevHeroBottom: SPAWN_POS.y + PHYSICS.PLAYER_HEIGHT,
    beamState: { phase: 'idle', timer: 30 },
    blockState: { phase: 'idle', timer: 110 },
    spinnerState: { phase: 'idle', timer: 60 },
    actBannerFrames: -1,
    actBanner: { act: 'ACT II', en: 'PHASE COMPLETE?', hi: 'KAAM KHATAM?' },
    seedJitter: rng(),
  };
}

function updateRestartIcon(dt, ctx) {
  const ri = state.restartIcon;
  if (state.bossShattered) return;

  if (ri.flyingToEye) {
    ri.flyT += dt * 4.5;
    const t = Math.min(1, ri.flyT);
    ri.x = ri.originX + (BOSS_EYE.cx - ri.w * 0.5 - ri.originX) * t;
    ri.y = ri.originY + (BOSS_EYE.cy - ri.h * 0.5 - ri.originY) * t;
    if (t >= 1) {
      ri.flyingToEye = false;
      ri.flyT = 0;
      ri.y = FLOOR_Y - ri.h;
      ri.x = state.bossHp % 2 === 1 ? 260 : 650;
      ri.vx = state.bossHp % 2 === 1 ? 155 : -155;
      state.bossHp = Math.max(0, state.bossHp - 1);
      ctx.audio.play('stamp_thud');
      ctx.renderer?.triggerImpactPunch?.(5, 7);
      ctx.notifyPredictionOutsmarted?.();

      if (state.bossHp <= 0) {
        state.bossShattered = true;
        ctx.audio.play('vault_unlock_clank');
        const exit = ctx.world.exit;
        if (exit) {
          exit.disabled = false;
          exit.hidden = false;
        }
        ctx.narrator.say(
          i18n.pick(
            'PHASE 1 SHATTERED. Walk out while the Eye reloads.',
            'PHASE 1 TOOT GAYA. Nikal le jaldi.'
          ),
          2800
        );
      }
    }
    return;
  }

  ri.x += ri.vx * dt;
  if (ri.x <= 80) {
    ri.x = 80;
    ri.vx = Math.abs(ri.vx);
  } else if (ri.x + ri.w >= LOGICAL_WIDTH - 80) {
    ri.x = LOGICAL_WIDTH - 80 - ri.w;
    ri.vx = -Math.abs(ri.vx);
  }
}

const levelHeistPhase = {
  slug: 'heist_phase',
  id: 42,
  code: 'LVL 43',
  name: 'PHASE 1: THE HEIST',
  spawn: { ...SPAWN_POS },
  platforms: [{ ...MAIN_FLOOR }, { ...PLAT_A }, { ...PLAT_B }, { ...PLAT_C }],
  hazards: [],
  entities: [],
  triggers: [],
  exit: { ...EXIT_DOOR },
  customRender: true,
  narratorIntro: 'Grab CLUE and DEATHS to shut down boss patterns. Do not bump RESTART.',
  narratorShame: 'You literally clicked Restart yourself.',
  narratorZeroDeath: 'Stomped your own HUD back into OVERMINDs eye.',
  clearTitle: 'LVL 43 CLEARED — BOSS EYE CRACKED!',
  clue: {
    afterDeaths: 3,
    buttonLabel: 'CLUE? 🤡',
    text: 'Touch orbiting CLUE ? (left) and DEATHS (right) to disable the laser & falling blocks. After Fake Safety ends, stomp the sliding RESTART icon strictly FROM ABOVE (hop onto it!) 3 times to shatter the Boss Eye!',
    sound: 'yaad_aya',
  },
  roasts: [
    'You pressed RESTART yourself. Not even my fault.',
    'Wait for the 60-frame warning before rushing!',
    'Touch CLUE & DEATHS, then stomp RESTART from above.',
  ],

  init(ctx) {
    state = createState(ctx.attempt || 1);
    ctx.hud.setBurnedHudControls?.({ clue: true, sound: false, pause: false, restart: false });
  },

  onRespawn(ctx) {
    state = createState(ctx.attempt || 1);
    ctx.hud.setBurnedHudControls?.({ clue: true, sound: false, pause: false, restart: false });
    const exit = ctx.world?.exit;
    if (exit) {
      exit.disabled = true;
      exit.hidden = true;
    }
  },

  dispose(ctx) {
    ctx.hud.setBurnedHudControls?.({ clue: false, sound: false, pause: false, restart: false });
  },

  getLevelState() {
    return state
      ? {
          act: state.act,
          clueReclaimed: state.clueReclaimed,
          deathsReclaimed: state.deathsReclaimed,
          fakeSafetyFrames: state.fakeSafetyFrames,
          bossHp: state.bossHp,
          bossShattered: state.bossShattered,
          clueIcon: { ...state.clueIcon },
          deathsIcon: { ...state.deathsIcon },
          restartIcon: { ...state.restartIcon },
          beamPhase: state.beamState.phase,
          blockPhase: state.blockState.phase,
          spinnerPhase: state.spinnerState.phase,
        }
      : null;
  },

  update(ctx, dt) {
    if (!state) state = createState(ctx.attempt || 1);
    state.frame += 1;
    const t = state.frame / 60;

    if (state.actBannerFrames >= 0) {
      state.actBannerFrames += 1;
      if (state.actBannerFrames >= ACT_BANNER_FRAMES) state.actBannerFrames = -1;
    }

    const hero = ctx.hero;

    // 1. Update Orbiting Icons (`CLUE ?` Circle, `DEATHS` Figure-Eight, `RESTART` Wall-Bounce)
    if (!state.clueReclaimed) {
      state.clueIcon.x = Math.round(188 + Math.cos(t * 1.65) * 66);
      state.clueIcon.y = Math.round(352 + Math.sin(t * 1.65) * 34);
      if (rectsOverlap(hero, state.clueIcon)) {
        state.clueReclaimed = true;
        state.beamState = { phase: 'disabled', timer: 0 };
        ctx.hud.setBurnedHudControls?.({ clue: false });
        ctx.audio.play('marks_ding');
        ctx.notifyPredictionOutsmarted?.();
      }
    }

    if (!state.deathsReclaimed) {
      state.deathsIcon.x = Math.round(672 + Math.sin(t * 1.4) * 92);
      state.deathsIcon.y = Math.round(348 + Math.sin(t * 2.8) * 34);
      if (rectsOverlap(hero, state.deathsIcon)) {
        state.deathsReclaimed = true;
        state.blockState = { phase: 'disabled', timer: 0 };
        ctx.audio.play('marks_ding');
        ctx.notifyPredictionOutsmarted?.();
      }
    }

    // Trigger Act II Fake Safety when both CLUE & DEATHS reclaimed
    if (state.act === 1 && state.clueReclaimed && state.deathsReclaimed) {
      state.act = 2;
      state.fakeSafetyFrames = 0;
      state.spinnerState = { phase: 'idle', timer: 0 };
      state.actBanner = { act: 'ACT II', en: 'PHASE COMPLETE.', hi: 'PHASE COMPLETE.' };
      state.actBannerFrames = 0;
      playActBannerAudio(ctx.audio);
      ctx.narrator.say(
        i18n.pick('PHASE COMPLETE. Relax — hazards offline.', 'PHASE COMPLETE. Sab shaant hai.'),
        2800
      );
    }

    if (state.act === 2) {
      state.fakeSafetyFrames += 1;
      if (state.fakeSafetyFrames === 240) {
        // 5s calm ending -> 60-frame Pattern C return warning
        state.spinnerState = { phase: 'telegraph', timer: 0 };
        ctx.audio.play('siren_ticker');
        ctx.narrator.say(
          i18n.pick('FAKE SAFETY EXPIRED. STOMP RESTART FROM ABOVE!', 'SHANTI KHATAM! RESTART PE KOOD!'),
          3000
        );
      }
      if (state.fakeSafetyFrames >= 300) {
        state.act = 3;
        state.actBanner = { act: 'ACT III', en: 'STOMP RESTART ×3', hi: 'RESTART PE KOOD ×3' };
        state.actBannerFrames = 0;
        playActBannerAudio(ctx.audio);
      }
    }

    // 2. RESTART Icon Collision / Stomp Check
    updateRestartIcon(dt, ctx);
    const ri = state.restartIcon;
    if (!state.bossShattered && !ri.flyingToEye && rectsOverlap(hero, ri)) {
      const heroBottom = hero.y + hero.h;
      const stompedFromAbove =
        state.act >= 3 &&
        hero.vy >= 0 &&
        (state.prevHeroBottom <= ri.y + 18 || heroBottom <= ri.y + 20);

      if (stompedFromAbove) {
        hero.vy = -440;
        hero.grounded = false;
        ri.flyingToEye = true;
        ri.flyT = 0;
        ri.originX = ri.x;
        ri.originY = ri.y;
        ctx.audio.play('card_slap');
      } else {
        ctx.die(
          i18n.pick('You pressed RESTART yourself.', 'Khud daba diya na RESTART.'),
          'glitch_error_pop',
          { reason: 'own_restart', cause: 'cursor' }
        );
        return;
      }
    }

    // 3. Boss Pattern A: Ctrl+Z Horizontal Floor Beam (disabled by CLUE)
    if (!state.clueReclaimed && state.act === 1) {
      const b = state.beamState;
      b.timer += 1;
      if (b.phase === 'idle' && b.timer >= 90) {
        b.phase = 'telegraph';
        b.timer = 0;
        ctx.audio.play('siren_ticker');
      } else if (b.phase === 'telegraph' && b.timer >= REG_TELL_FRAMES) {
        b.phase = 'active';
        b.timer = 0;
        ctx.audio.play('crt_glitch');
      } else if (b.phase === 'active') {
        const beamBox = { x: 24, y: FLOOR_Y - 24, w: LOGICAL_WIDTH - 48, h: 24 };
        if (rectsOverlap(hero, beamBox)) {
          ctx.die(i18n.pick('Ctrl+Z Beam erased you.', 'Ctrl+Z Beam ne mita diya.'), 'crt_glitch', {
            reason: 'beam_hit',
            cause: 'spike',
          });
          return;
        }
        if (b.timer >= 24) {
          b.phase = 'idle';
          b.timer = 0;
        }
      }
    }

    // 4. Boss Pattern B: 404 Drop Blocks in 3 Lanes (disabled by DEATHS)
    if (!state.deathsReclaimed && state.act === 1) {
      const bl = state.blockState;
      bl.timer += 1;
      if (bl.phase === 'idle' && bl.timer >= 100) {
        bl.phase = 'telegraph';
        bl.timer = 0;
        ctx.audio.play('ai_ping');
      } else if (bl.phase === 'telegraph' && bl.timer >= REG_TELL_FRAMES) {
        bl.phase = 'active';
        bl.timer = 0;
        ctx.audio.play('stamp_thud');
      } else if (bl.phase === 'active') {
        for (const lx of BLOCK_LANES) {
          const dropBox = { x: lx, y: FLOOR_Y - 88, w: 64, h: 88 };
          if (rectsOverlap(hero, dropBox)) {
            ctx.die(i18n.pick('404 Block crushed your lane.', '404 Block upar gir gaya.'), 'bonk', {
              reason: 'block_hit',
              cause: 'crusher',
            });
            return;
          }
        }
        if (bl.timer >= 26) {
          bl.phase = 'idle';
          bl.timer = 0;
        }
      }
    }

    // 5. Boss Pattern C: Spinner Orbit Sweep (returns after Act II calm with 60f telegraph)
    if (state.act >= 2 && state.fakeSafetyFrames >= 240 && !state.bossShattered) {
      const sp = state.spinnerState;
      sp.timer += 1;
      if (sp.phase === 'idle' && sp.timer >= 110) {
        sp.phase = 'telegraph';
        sp.timer = 0;
        ctx.audio.play('siren_ticker');
      } else if (sp.phase === 'telegraph' && sp.timer >= REG_TELL_FRAMES) {
        sp.phase = 'active';
        sp.timer = 0;
        ctx.audio.play('crt_glitch');
      } else if (sp.phase === 'active') {
        const angle = (sp.timer / 48) * Math.PI * 2;
        const orbX = 480 + Math.cos(angle) * 180 - 20;
        const orbY = 398 + Math.sin(angle) * 44;
        if (rectsOverlap(hero, { x: orbX, y: orbY, w: 40, h: 28 })) {
          ctx.die(
            i18n.pick('Pattern C Spinner returned faster!', 'Pattern C wapas aa gaya!'),
            'crt_glitch',
            { reason: 'beam_hit', cause: 'spike' }
          );
          return;
        }
        if (sp.timer >= 48) {
          sp.phase = 'idle';
          sp.timer = 0;
        }
      }
    }

    state.prevHeroBottom = hero.y + hero.h;
  },

  draw(ctx, g) {
    drawCh3Floor(g, 0, LOGICAL_WIDTH, 'HUD HEIST ARENA');

    // Draw Solid Arena Platforms A, B, C
    for (const p of [PLAT_A, PLAT_B, PLAT_C]) {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(p.x + 3, p.y + 3, p.w, p.h);
      g.fillStyle = CH3_PALETTE.PLATFORM;
      g.fillRect(p.x, p.y, p.w, p.h);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(p.x, p.y, p.w, p.h);
      g.restore();
    }

    // Top-Center Editorial Boss Eye (strictly y < 297px)
    const ex = BOSS_EYE.cx - BOSS_EYE.w * 0.5;
    const ey = BOSS_EYE.cy - BOSS_EYE.h * 0.5;
    g.save();
    g.fillStyle = CH3_PALETTE.INK;
    g.fillRect(ex + 4, ey + 4, BOSS_EYE.w, BOSS_EYE.h);
    g.fillStyle = state.bossShattered ? '#D8D1C2' : CH3_PALETTE.CARD;
    g.fillRect(ex, ey, BOSS_EYE.w, BOSS_EYE.h);
    g.strokeStyle = CH3_PALETTE.INK;
    g.lineWidth = 3;
    g.strokeRect(ex, ey, BOSS_EYE.w, BOSS_EYE.h);

    if (!state.bossShattered) {
      const lookDx = Math.max(-18, Math.min(18, (ctx.hero.x - BOSS_EYE.cx) * 0.05));
      g.fillStyle = CH3_PALETTE.RED;
      g.beginPath();
      g.arc(BOSS_EYE.cx + lookDx, BOSS_EYE.cy, 15, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = CH3_PALETTE.INK;
      g.beginPath();
      g.arc(BOSS_EYE.cx + lookDx, BOSS_EYE.cy, 6, 0, Math.PI * 2);
      g.fill();
      if (state.bossHp < 3) {
        g.strokeStyle = CH3_PALETTE.INK;
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(ex + 10, ey + 8);
        g.lineTo(ex + 48, ey + 26);
        if (state.bossHp === 1) {
          g.moveTo(ex + BOSS_EYE.w - 12, ey + 10);
          g.lineTo(ex + BOSS_EYE.w - 48, ey + 34);
        }
        g.stroke();
      }
    } else {
      g.fillStyle = CH3_PALETTE.RED;
      g.font = '800 11px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('EYE SHATTERED', BOSS_EYE.cx, BOSS_EYE.cy + 4);
    }
    g.fillStyle = CH3_PALETTE.INK;
    g.font = '800 9px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`BOSS EYE · ${state.bossHp}/3`, BOSS_EYE.cx, ey + BOSS_EYE.h + 14);
    g.restore();

    // Fake Holographic HUD strip in Act II
    if (state.act === 2) {
      g.save();
      g.fillStyle = 'rgba(16, 185, 129, 0.22)';
      g.strokeStyle = CH3_PALETTE.EMERALD;
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      g.fillRect(680, 12, 264, 36);
      g.strokeRect(680, 12, 264, 36);
      g.setLineDash([]);
      g.fillStyle = CH3_PALETTE.EMERALD_DARK;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('HOLOGRAPHIC HUD RESTORED ✓', 812, 33);
      g.restore();
    }

    // Draw Detached Orbiting HUD Icons
    const drawChip = (rect, bg, text, border = CH3_PALETTE.INK, sub = null) => {
      g.save();
      g.fillStyle = CH3_PALETTE.INK;
      g.fillRect(rect.x + 3, rect.y + 3, rect.w, rect.h);
      g.fillStyle = bg;
      g.fillRect(rect.x, rect.y, rect.w, rect.h);
      g.strokeStyle = border;
      g.lineWidth = 2.5;
      g.strokeRect(rect.x, rect.y, rect.w, rect.h);
      g.fillStyle = CH3_PALETTE.INK;
      g.font = '800 9.5px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5);
      if (sub) {
        g.fillStyle = border;
        g.font = '800 8px "JetBrains Mono", monospace';
        g.fillText(sub, rect.x + rect.w * 0.5, rect.y - 8);
      }
      g.restore();
    };

    if (!state.clueReclaimed) {
      drawChip(state.clueIcon, '#FEF3C7', 'CLUE ?', CH3_PALETTE.INK, 'RECLAIM');
    }
    if (!state.deathsReclaimed) {
      drawChip(state.deathsIcon, '#FEE2E2', 'DEATHS 💀', CH3_PALETTE.INK, 'RECLAIM');
    }
    if (!state.bossShattered) {
      drawChip(
        state.restartIcon,
        state.act >= 3 ? CH3_PALETTE.AMBER : '#FFE4E1',
        'RESTART ↺',
        CH3_PALETTE.RED,
        state.act >= 3 ? 'STOMP TOP!' : 'CURSED SIDE'
      );
    }

    // Draw Pattern A & B & C Telegraphs / Active Attacks
    if (state.beamState.phase === 'telegraph') {
      drawRegistrationMarkTell(g, {
        x: 24,
        y: FLOOR_Y - 24,
        w: LOGICAL_WIDTH - 48,
        h: 24,
        frame: state.beamState.timer,
        totalFrames: REG_TELL_FRAMES,
        label: 'CTRL+Z BEAM!',
      });
    } else if (state.beamState.phase === 'active') {
      g.save();
      g.fillStyle = CH3_PALETTE.RED;
      g.fillRect(24, FLOOR_Y - 24, LOGICAL_WIDTH - 48, 24);
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 2.5;
      g.strokeRect(24, FLOOR_Y - 24, LOGICAL_WIDTH - 48, 24);
      g.restore();
    }

    if (state.blockState.phase === 'telegraph') {
      for (const lx of BLOCK_LANES) {
        drawRegistrationMarkTell(g, {
          x: lx,
          y: FLOOR_Y - 88,
          w: 64,
          h: 88,
          frame: state.blockState.timer,
          totalFrames: REG_TELL_FRAMES,
          label: '404',
        });
      }
    } else if (state.blockState.phase === 'active') {
      for (const lx of BLOCK_LANES) {
        g.save();
        g.fillStyle = CH3_PALETTE.INK;
        g.fillRect(lx, FLOOR_Y - 88, 64, 88);
        g.fillStyle = CH3_PALETTE.RED;
        g.font = '800 14px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.fillText('404', lx + 32, FLOOR_Y - 40);
        g.restore();
      }
    }

    if (state.spinnerState.phase === 'telegraph') {
      drawRegistrationMarkTell(g, {
        x: 300,
        y: 350,
        w: 360,
        h: 100,
        frame: state.spinnerState.timer,
        totalFrames: REG_TELL_FRAMES,
        label: 'PATTERN C RETURN!',
      });
    } else if (state.spinnerState.phase === 'active') {
      const angle = (state.spinnerState.timer / 48) * Math.PI * 2;
      const orbX = 480 + Math.cos(angle) * 180 - 20;
      const orbY = 398 + Math.sin(angle) * 44;
      g.save();
      g.fillStyle = CH3_PALETTE.RED;
      g.strokeStyle = CH3_PALETTE.INK;
      g.lineWidth = 3;
      g.fillRect(orbX, orbY, 40, 28);
      g.strokeRect(orbX, orbY, 40, 28);
      g.fillStyle = CH3_PALETTE.CARD;
      g.font = '800 9px "JetBrains Mono", monospace';
      g.textAlign = 'center';
      g.fillText('✕ERR', orbX + 20, orbY + 18);
      g.restore();
    }

    drawOvermindBanner(g, {
      x: 14,
      y: 10,
      w: 376,
      h: 44,
      text:
        state.act === 1
          ? 'Your HUD is mine now. Good luck.'
          : state.act === 2
            ? 'PHASE COMPLETE. Put the keyboard down.'
            : 'HEY! STOP THROWING RESTART AT ME!',
      textHi:
        state.act === 1
          ? 'Tere buttons mere paas hain.'
          : state.act === 2
            ? 'PHASE COMPLETE. Chill kar.'
            : 'ABEY! RESTART MUJH PE MAT MAAR!',
    });

    if (state.actBannerFrames >= 0) {
      drawActBannerStamp(g, {
        act: state.actBanner.act,
        subtitleEn: state.actBanner.en,
        subtitleHi: state.actBanner.hi,
        frame: state.actBannerFrames,
      });
    }
  },
};

export default levelHeistPhase;
