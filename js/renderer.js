import { COLORS, GAME_STATE, LOGICAL_HEIGHT, LOGICAL_WIDTH, PHYSICS } from './config.js';
import { getForgivingHazardBox } from './physics.js';
import { Player } from './player.js';
import { i18n } from './systems/i18n.js';
import { FLOOR_Y, TILE, pxToTileX, pxToTileYFromFloor } from './utils/tiles.js';

export const MERCY_PILL_RECT = Object.freeze({ x: 380, y: 66, w: 200, h: 30 });

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;

    this.shakeTimer = 0;
    this.shakeDuration = 0;
    this.shakeMagnitude = 0;
    this._shakeTick = 0;
    this.punchFramesLeft = 0;
    this.punchMagnitude = 0;
    this.reducedMotion = false;

    this.roastBubble = null; // { x, y, text, timer }

    // Camera look-ahead + deadzone + death camera state
    this.cameraZoom = 1;
    this.targetZoom = 1;
    this.cameraFocusX = LOGICAL_WIDTH * 0.5;
    this.cameraFocusY = LOGICAL_HEIGHT * 0.5;
    this.targetFocusX = LOGICAL_WIDTH * 0.5;
    this.targetFocusY = LOGICAL_HEIGHT * 0.5;
    this.vignetteAlpha = 0;
    this.targetVignette = 0;
    this.grayscaleFactor = 0;
    this.targetGrayscale = 0;
    this.skipPromptText = '';
    this.feverMetaTrolls = null;
    this._paperPattern = this._buildPaperGrainPattern();

    this.syncSize();
    window.addEventListener('resize', () => this.syncSize());
    window.visualViewport?.addEventListener('resize', () => this.syncSize());
  }

  _buildPaperGrainPattern() {
    try {
      const tile = document.createElement('canvas');
      tile.width = 128;
      tile.height = 128;
      const tctx = tile.getContext('2d');
      if (!tctx) return null;
      let s = 0x9e3779b9;
      const next = () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
      for (let i = 0; i < 240; i++) {
        const x = Math.floor(next() * 128);
        const y = Math.floor(next() * 128);
        tctx.fillStyle = i % 3 === 0 ? 'rgba(20, 20, 20, 0.032)' : 'rgba(120, 108, 86, 0.028)';
        tctx.fillRect(x, y, i % 5 === 0 ? 2 : 1, 1);
      }
      tctx.strokeStyle = 'rgba(20, 20, 20, 0.022)';
      tctx.lineWidth = 1;
      for (let i = 0; i < 14; i++) {
        const fx = next() * 128;
        const fy = next() * 128;
        tctx.beginPath();
        tctx.moveTo(fx, fy);
        tctx.lineTo(fx + (next() - 0.5) * 14, fy + (next() - 0.5) * 6);
        tctx.stroke();
      }
      return this.ctx.createPattern(tile, 'repeat');
    } catch {
      return null;
    }
  }

  setReducedMotion(enabled) {
    this.reducedMotion = Boolean(enabled);
  }

  triggerImpactPunch(magnitude = 2, frames = 3) {
    if (this.reducedMotion) return;
    this.punchMagnitude = Math.max(1, Math.min(4, Number(magnitude) || 2));
    this.punchFramesLeft = Math.max(1, Math.round(frames));
  }

  syncSize() {
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(LOGICAL_WIDTH * nextDpr);
    const nextH = Math.round(LOGICAL_HEIGHT * nextDpr);
    this.dpr = nextDpr;
    if (this.canvas.width !== nextW) {
      this.canvas.width = nextW;
    }
    if (this.canvas.height !== nextH) {
      this.canvas.height = nextH;
    }
  }

  triggerShake(magnitude = 7, duration = 0.18) {
    this.shakeMagnitude = magnitude;
    this.shakeDuration = duration;
    this.shakeTimer = duration;
  }

  setDeathSpotlight({
    active = false,
    x = LOGICAL_WIDTH * 0.5,
    y = LOGICAL_HEIGHT * 0.5,
    zoom = 1.18,
    grayscale = false,
    skipPrompt = '',
  } = {}) {
    if (active) {
      this.targetZoom = Math.max(1, zoom);
      this.targetFocusX = x;
      this.targetFocusY = y;
      this.targetVignette = grayscale ? 0.54 : 0.36;
      this.targetGrayscale = grayscale ? 1 : 0;
      this.skipPromptText = skipPrompt;
    } else {
      this.targetZoom = 1;
      this.targetFocusX = LOGICAL_WIDTH * 0.5;
      this.targetFocusY = LOGICAL_HEIGHT * 0.5;
      this.targetVignette = 0;
      this.targetGrayscale = 0;
      this.skipPromptText = '';
    }
  }

  setMetaOverlay(metaEngine) {
    this.feverMetaTrolls = metaEngine || null;
  }

  setSkipPrompt(text = '') {
    this.skipPromptText = text;
  }

  resetCameraInstant() {
    this.cameraZoom = 1;
    this.targetZoom = 1;
    this.cameraFocusX = LOGICAL_WIDTH * 0.5;
    this.cameraFocusY = LOGICAL_HEIGHT * 0.5;
    this.targetFocusX = LOGICAL_WIDTH * 0.5;
    this.targetFocusY = LOGICAL_HEIGHT * 0.5;
    this.vignetteAlpha = 0;
    this.targetVignette = 0;
    this.grayscaleFactor = 0;
    this.targetGrayscale = 0;
    this.punchFramesLeft = 0;
    this.punchMagnitude = 0;
    this.skipPromptText = '';
  }

  showRoastBubble(x, y, text, duration = 1.4) {
    this.roastBubble = {
      x: Math.max(85, Math.min(LOGICAL_WIDTH - 85, x)),
      y: Math.max(58, Math.min(LOGICAL_HEIGHT - 40, y - 22)),
      text,
      timer: duration,
      maxTimer: duration,
      selfDeleting: false,
    };
  }

  showSelfDeletingBubble(x, y, text, frames = 72) {
    const duration = Math.max(0.4, (Number(frames) || 72) / 60);
    this.roastBubble = {
      x: Math.max(85, Math.min(LOGICAL_WIDTH - 85, x)),
      y: Math.max(58, Math.min(LOGICAL_HEIGHT - 40, y - 22)),
      text,
      timer: duration,
      maxTimer: duration,
      selfDeleting: true,
    };
  }

  clearRoastBubble() {
    this.roastBubble = null;
  }

  update(dt, { player = null, gameState = GAME_STATE.PLAYING } = {}) {
    if (gameState === GAME_STATE.PLAYING && player && !this.reducedMotion) {
      // Gentle 8% smoothed horizontal look-ahead + vertical deadzone (1.012x safe frame)
      this.targetZoom = 1.012;
      const heroCx = player.x + player.w * 0.5;
      const heroCy = player.y + player.h * 0.5;
      const leadX = (Math.abs(player.vx) > 20 ? Math.sign(player.vx) : player.facing) * 28;
      this.targetFocusX = LOGICAL_WIDTH * 0.5 + ((heroCx + leadX - LOGICAL_WIDTH * 0.5) * 0.16);
      const dzTop = 150;
      const dzBot = 385;
      let targetOffsetY = 0;
      if (heroCy < dzTop) targetOffsetY = (heroCy - dzTop) * 0.12;
      else if (heroCy > dzBot) targetOffsetY = (heroCy - dzBot) * 0.12;
      this.targetFocusY = LOGICAL_HEIGHT * 0.5 + targetOffsetY;
    } else if (gameState === GAME_STATE.PLAYING && this.reducedMotion) {
      this.targetZoom = 1;
      this.targetFocusX = LOGICAL_WIDTH * 0.5;
      this.targetFocusY = LOGICAL_HEIGHT * 0.5;
    }

    const lookEase = gameState === GAME_STATE.PLAYING ? 0.08 : 1 - Math.exp(-10 * dt);
    this.cameraZoom += (this.targetZoom - this.cameraZoom) * (1 - Math.exp(-10 * dt));
    this.cameraFocusX += (this.targetFocusX - this.cameraFocusX) * lookEase;
    this.cameraFocusY += (this.targetFocusY - this.cameraFocusY) * lookEase;
    this.vignetteAlpha += (this.targetVignette - this.vignetteAlpha) * (1 - Math.exp(-10 * dt));
    this.grayscaleFactor += (this.targetGrayscale - this.grayscaleFactor) * (1 - Math.exp(-10 * dt));

    if (this.punchFramesLeft > 0) {
      this.punchFramesLeft = Math.max(0, this.punchFramesLeft - 1);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.roastBubble) {
      this.roastBubble.timer -= dt;
      if (this.roastBubble.timer <= 0) {
        this.roastBubble = null;
      }
    }
  }

  render({
    state,
    level,
    player,
    ghosts = [],
    scars = [],
    api,
    ctxAdapter = null,
    debug = false,
    attempt = 1,
    attemptFrame = 0,
    timers = [],
    chaosDirector = null,
    themeDirector = null,
    profiler = null,
  }) {
    const ctx = this.ctx;
    const palette = themeDirector?.getPalette?.() || null;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Clear with active era background (defaults to Paper-Ink cream)
    ctx.fillStyle = palette?.bg || COLORS.BG_PAPER;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Compute decaying deterministic screen shake + 2px 3-frame micro-punch offset
    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && this.shakeTimer > 0 && this.shakeDuration > 0) {
      this._shakeTick = (this._shakeTick + 1) | 0;
      const intensity = (this.shakeTimer / this.shakeDuration) * this.shakeMagnitude;
      shakeX = Math.sin(this._shakeTick * 2.17) * intensity;
      shakeY = Math.cos(this._shakeTick * 3.11) * intensity;
    }
    if (!this.reducedMotion && this.punchFramesLeft > 0) {
      shakeY += (this.punchFramesLeft % 2 === 1 ? 1 : -0.5) * this.punchMagnitude;
    }

    // Clamp camera spotlight so zoomed viewport remains strictly inside [0..960, 0..540]
    const zoom = this.cameraZoom;
    const halfVisW = (LOGICAL_WIDTH * 0.5) / zoom;
    const halfVisH = (LOGICAL_HEIGHT * 0.5) / zoom;
    const camX = Math.max(halfVisW, Math.min(LOGICAL_WIDTH - halfVisW, this.cameraFocusX));
    const camY = Math.max(halfVisH, Math.min(LOGICAL_HEIGHT - halfVisH, this.cameraFocusY));
    const viewBounds = {
      minX: camX - halfVisW,
      maxX: camX + halfVisW,
      minY: camY - halfVisH,
      maxY: camY + halfVisH,
    };

    ctx.save();
    ctx.translate(LOGICAL_WIDTH * 0.5 + shakeX, LOGICAL_HEIGHT * 0.5 + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);

    if (!palette || palette.drawGrid) {
      this._drawDraftingGrid(ctx, palette);
    } else if (themeDirector?.isBrokenTv?.()) {
      themeDirector.drawBackdrop?.(ctx, { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT });
    }
    if (this._paperPattern && !themeDirector?.isBrokenTv?.() && !palette?.wireframe) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = this._paperPattern;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }

    if (level && typeof level.drawBackground === 'function' && ctxAdapter) {
      ctxAdapter.gfx = ctx;
      ctxAdapter.canvasCtx = ctx;
      level.drawBackground(ctxAdapter, ctx);
    }

    const arenaTf =
      level && typeof level.getArenaTransform === 'function' && ctxAdapter
        ? level.getArenaTransform(ctxAdapter)
        : null;

    if (arenaTf) {
      ctx.save();
      if (arenaTf.clipRect) {
        const cr = arenaTf.clipRect;
        ctx.beginPath();
        ctx.rect(cr.x, cr.y, cr.w, cr.h);
        ctx.clip();
      }
      if (arenaTf.scale !== undefined && arenaTf.scale !== 1) {
        const txPx = arenaTf.translateX ?? 0;
        const tyPx = arenaTf.translateY ?? 0;
        const cx = arenaTf.cx ?? 0;
        const cy = arenaTf.cy ?? 0;
        ctx.translate(txPx + cx, tyPx + cy);
        ctx.scale(arenaTf.scale, arenaTf.scale);
        ctx.translate(-cx, -cy);
      } else if (arenaTf.angle) {
        ctx.translate(arenaTf.cx, arenaTf.cy);
        ctx.rotate(arenaTf.angle);
        ctx.translate(-arenaTf.cx, -arenaTf.cy);
      }
    }

    if (level) {
      this._drawPlatforms(ctx, level.platforms || [], palette);
      this._drawExitDoor(ctx, level.exit, palette);
      this._drawHazards(ctx, level.hazards || [], palette);
      this._drawEntities(ctx, level.entities || []);

      if (typeof level.onRender === 'function') {
        level.onRender(ctx, api);
      }
      if (typeof level.draw === 'function' && ctxAdapter) {
        ctxAdapter.gfx = ctx;
        ctxAdapter.canvasCtx = ctx;
        level.draw(ctxAdapter, ctx);
      }
    }

    const hide2dScars = Boolean(level?.hide2dScars);
    const hide2dHero =
      typeof level?.shouldHide2dHero === 'function'
        ? Boolean(level.shouldHide2dHero(ctxAdapter))
        : Boolean(level?.customHeroRender);

    // 3-Fade Cause-Specific Death Scars + Dissolving Checkmarks
    if (scars && scars.length > 0 && !hide2dScars) {
      this._drawDeathScars(ctx, scars);
    }

    // Shame Replay ghosts
    if (state === GAME_STATE.SHAME_REPLAY && ghosts.length > 0 && !hide2dHero) {
      this._drawShameGhosts(ctx, ghosts);
    }

    const mercy = state === GAME_STATE.PLAYING && !hide2dHero ? profiler?.getMercyState?.() : null;
    if (mercy) {
      this._drawMercyWorldOverlay(ctx, { mercy, player, level, attemptFrame });
    }

    // Player & particles
    if (player && !hide2dHero) {
      player.render(ctx);
      player.renderParticles(ctx);
    }

    // F3 World Debug Grid, Hitboxes & Trigger Zones
    if (debug) {
      this._drawDebugWorldOverlay(ctx, { level, player });
    }

    if (arenaTf) {
      ctx.restore();
    }

    if (level && typeof level.drawForeground === 'function' && ctxAdapter) {
      ctxAdapter.gfx = ctx;
      ctxAdapter.canvasCtx = ctx;
      level.drawForeground(ctxAdapter, ctx);
    }

    // Comic roast speech bubble over death location
    if (this.roastBubble) {
      this._drawSpeechBubble(ctx, this.roastBubble, viewBounds);
    }

    ctx.restore();

    // Hardware-fast monochrome ink wash & comic bars on Choke Spotlight (zero ctx.filter)
    if (this.grayscaleFactor > 0.02) {
      const washAlpha = (this.grayscaleFactor * 0.24).toFixed(3);
      ctx.fillStyle = `rgba(38, 36, 32, ${washAlpha})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      const barH = Math.round(14 * this.grayscaleFactor);
      if (barH > 0) {
        ctx.fillStyle = COLORS.INK;
        ctx.fillRect(0, 0, LOGICAL_WIDTH, barH);
        ctx.fillRect(0, LOGICAL_HEIGHT - barH, LOGICAL_WIDTH, barH);
      }
    }

    // Screen-space comic vignette during Death Spotlight
    if (this.vignetteAlpha > 0.01) {
      const sx = (this.cameraFocusX - camX) * zoom + LOGICAL_WIDTH * 0.5;
      const sy = (this.cameraFocusY - camY) * zoom + LOGICAL_HEIGHT * 0.5;
      this._drawSpotlightVignette(ctx, sx, sy, this.vignetteAlpha);
    }

    // F3 Screen-space telemetry panel
    if (debug) {
      this._drawDebugHudOverlay(ctx, { state, level, player, attempt, timers, ctxAdapter });
    }

    // Chapter 2 Era CRT Scanline / OSD / Movie Transition #2 overlay (zero ctx.filter)
    if (themeDirector?.drawScreenOverlay) {
      themeDirector.drawScreenOverlay(ctx, {
        width: LOGICAL_WIDTH,
        height: LOGICAL_HEIGHT,
        showOsd: !level?.hideThemeOsd,
      });
    }

    // Chapter 2 ChaosDirector top-center Paper-Ink telegraph pill (inert unless armed)
    if (chaosDirector?.armed) {
      chaosDirector.drawTelegraph(ctx);
    }

    // Voluntary Mercy Arc opt-in pill strictly in top 55% safe zone after 7+ similar failures
    if (state === GAME_STATE.PLAYING && profiler?.getMercyState?.()?.offerToggle) {
      this._drawMercyTogglePill(ctx);
    }

    // Chapter 2 FeverMetaTrolls Fake Sarcastic Achievement banner (screen-space)
    if (this.feverMetaTrolls?.draw) {
      const mobileOverlay =
        typeof window !== 'undefined' &&
        Boolean(
          window.matchMedia?.(
            '(max-height: 500px) and (orientation: landscape), (pointer: coarse) and (max-width: 960px)'
          )?.matches
        );
      this.feverMetaTrolls.draw(ctx, LOGICAL_WIDTH, LOGICAL_HEIGHT, { mobileOverlay });
    }

    // Sarcastic skip hint rendered crisply in screen space
    if (this.skipPromptText) {
      this._drawSkipPrompt(ctx, this.skipPromptText);
    }
  }

  _drawDraftingGrid(ctx, palette = null) {
    const step = palette?.wireframe ? 32 : 30;
    ctx.strokeStyle = palette?.grid || COLORS.GRID_LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = step; x < LOGICAL_WIDTH; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, LOGICAL_HEIGHT);
    }
    for (let y = step; y < LOGICAL_HEIGHT; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(LOGICAL_WIDTH, y + 0.5);
    }
    ctx.stroke();
  }

  _drawPlatforms(ctx, platforms, palette = null) {
    const wireframe = Boolean(palette?.wireframe);
    const crtGlow = Boolean(palette?.crtGlow);
    const inkColor = palette?.ink || COLORS.INK;
    const shadowOffset = palette ? palette.shadowOffset : 4;
    for (const p of platforms) {
      if (p.broken || p.invisible || p.customRender) continue;

      // Subtle dashed rail behind moving platforms
      if (p.type === 'moving' && p.startX !== undefined && p.endX !== undefined) {
        ctx.save();
        ctx.strokeStyle = wireframe || crtGlow ? inkColor : '#B8B2A6';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(p.startX + p.w * 0.5, p.startY + p.h * 0.5);
        ctx.lineTo(p.endX + p.w * 0.5, p.endY + p.h * 0.5);
        ctx.stroke();
        ctx.restore();
      }

      if (crtGlow) {
        ctx.fillStyle = 'rgba(34, 255, 102, 0.22)';
        ctx.fillRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
      } else if (shadowOffset > 0) {
        ctx.fillStyle = inkColor;
        ctx.fillRect(p.x + shadowOffset, p.y + shadowOffset, p.w, p.h);
      }

      // Platform fill
      ctx.fillStyle = wireframe
        ? palette.platformFill
        : p.fill ||
          (p.type === 'moving' ? (palette?.movingFill || COLORS.MOVING_FILL) : (palette?.platformFill || COLORS.PLATFORM_FILL));
      ctx.fillRect(p.x, p.y, p.w, p.h);

      if (crtGlow && palette.innerShade && p.w >= 14 && p.h >= 12) {
        ctx.fillStyle = palette.innerShade;
        ctx.fillRect(p.x + 4, p.y + 4, p.w - 8, p.h - 8);
      }

      // Crisp ink / wireframe / CRT outline
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = wireframe ? 2 : crtGlow ? 2.5 : 3;
      if (wireframe) {
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.restore();
      } else {
        ctx.strokeRect(p.x, p.y, p.w, p.h);
      }

      // Tactile surface detail
      if (p.type === 'moving') {
        ctx.fillStyle = COLORS.INK;
        ctx.beginPath();
        ctx.arc(p.x + 12, p.y + p.h * 0.5, 2.5, 0, Math.PI * 2);
        ctx.arc(p.x + p.w - 12, p.y + p.h * 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _drawHazards(ctx, hazards, palette = null) {
    const wireframe = Boolean(palette?.wireframe);
    const inkColor = palette?.ink || COLORS.INK;
    const shadowOffset = palette ? palette.shadowOffset : 4;
    for (const h of hazards) {
      if (h.disabled || h.hidden || h.customRender) continue;

      if (h.type === 'spikes') {
        this._drawSpikes(ctx, h);
      } else {
        if (shadowOffset > 0) {
          ctx.fillStyle = inkColor;
          ctx.fillRect(h.x + shadowOffset, h.y + shadowOffset, h.w, h.h);
        }
        ctx.fillStyle = wireframe ? '#FFFFFF' : (palette?.hazardFill || COLORS.HAZARD_VERMILION);
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = wireframe ? 2 : 3;
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeRect(h.x, h.y, h.w, h.h);
      }
    }
  }

  _drawSpikes(ctx, h) {
    const toothWidth = 18;
    const count = Math.max(1, Math.round(h.w / toothWidth));
    const actualToothW = h.w / count;
    const dir = h.direction || 'up';

    // Shadow pass
    ctx.fillStyle = COLORS.INK;
    this._traceSpikesPath(ctx, h.x + 4, h.y + 4, actualToothW, h.h, count, dir);
    ctx.fill();

    // Vermilion fill + ink outline pass
    ctx.fillStyle = COLORS.HAZARD_VERMILION;
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    this._traceSpikesPath(ctx, h.x, h.y, actualToothW, h.h, count, dir);
    ctx.fill();
    ctx.stroke();
  }

  _traceSpikesPath(ctx, x, y, toothW, h, count, dir) {
    ctx.beginPath();
    if (dir === 'up') {
      for (let i = 0; i < count; i++) {
        const sx = x + i * toothW;
        ctx.moveTo(sx, y + h);
        ctx.lineTo(sx + toothW * 0.5, y);
        ctx.lineTo(sx + toothW, y + h);
      }
    } else if (dir === 'down') {
      for (let i = 0; i < count; i++) {
        const sx = x + i * toothW;
        ctx.moveTo(sx, y);
        ctx.lineTo(sx + toothW * 0.5, y + h);
        ctx.lineTo(sx + toothW, y);
      }
    }
    ctx.closePath();
  }

  _drawExitDoor(ctx, exit, palette = null) {
    if (!exit || exit.hidden || exit.customRender) return;
    const wireframe = Boolean(palette?.wireframe);
    const inkColor = palette?.ink || COLORS.INK;
    const shadowOffset = palette ? palette.shadowOffset : 4;

    if (shadowOffset > 0) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.roundRect(exit.x + shadowOffset, exit.y + shadowOffset, exit.w, exit.h, [8, 8, 0, 0]);
      ctx.fill();
    }

    // Door frame
    ctx.fillStyle = exit.fake
      ? (palette?.movingFill || COLORS.MOVING_FILL)
      : (palette?.exitFill || COLORS.EXIT_EMERALD);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = wireframe ? 2 : 3;
    ctx.beginPath();
    ctx.roundRect(exit.x, exit.y, exit.w, exit.h, [8, 8, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Inner recessed arch
    ctx.fillStyle = palette?.exitInner || '#065F46';
    ctx.beginPath();
    ctx.roundRect(exit.x + 8, exit.y + 9, exit.w - 16, exit.h - 14, [5, 5, 0, 0]);
    ctx.fill();

    // Door knob
    ctx.fillStyle = palette?.movingFill || COLORS.MOVING_FILL;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(exit.x + exit.w - 12, exit.y + exit.h * 0.56, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Small "EXIT" badge above door
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = inkColor;
    ctx.fillText('EXIT', exit.x + exit.w * 0.5, exit.y - 7);
  }

  _drawEntities(ctx, entities) {
    for (const ent of entities) {
      if (ent.hidden || ent.type !== 'trampoline') continue;
      ctx.fillStyle = COLORS.INK;
      ctx.fillRect(ent.x + 4, ent.y + 4, ent.w, ent.h);
      ctx.fillStyle = COLORS.MOVING_FILL;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 3;
      ctx.fillRect(ent.x, ent.y, ent.w, ent.h);
      ctx.strokeRect(ent.x, ent.y, ent.w, ent.h);
    }
  }

  _drawDeathScars(ctx, scars) {
    const opacities = [0.3, 0.15, 0.07];
    for (let i = scars.length - 1; i >= 0; i--) {
      const s = scars[i];
      const baseAlpha = opacities[Math.min(2, i)] ?? 0.07;
      ctx.save();
      if (s.dissolving) {
        const p = Math.max(0, Math.min(1, s.dissolveProgress || 0));
        const scarA = baseAlpha * (1 - p);
        if (scarA > 0.01) {
          ctx.globalAlpha = scarA;
          this._drawSingleScarMark(ctx, s);
        }
        // Tiny rising emerald checkmark (#10B981)
        const checkAlpha = p < 0.7 ? Math.min(1, p * 2.5) : Math.max(0, (1 - p) / 0.3);
        const cy = s.y - 8 - p * 14;
        ctx.globalAlpha = checkAlpha;
        ctx.fillStyle = '#10B981';
        ctx.strokeStyle = COLORS.INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x - 3.5, cy);
        ctx.lineTo(s.x - 0.8, cy + 3);
        ctx.lineTo(s.x + 4, cy - 3);
        ctx.stroke();
      } else {
        ctx.globalAlpha = baseAlpha;
        this._drawSingleScarMark(ctx, s);
      }
      ctx.restore();
    }
  }

  _drawSingleScarMark(ctx, scar) {
    const x = scar.x;
    const y = scar.y;
    const cause = scar.cause || 'default';
    ctx.strokeStyle = COLORS.INK;
    ctx.fillStyle = COLORS.INK;
    ctx.lineCap = 'round';

    if (cause === 'spike') {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.rect(x - 10, y - 9, 8, 16);
      ctx.rect(x + 2, y - 7, 8, 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 13, y + 10);
      ctx.lineTo(x + 13, y - 10);
      ctx.stroke();
    } else if (cause === 'crusher') {
      ctx.fillRect(x - 17, y + 3, 34, 7);
      ctx.fillRect(x - 12, y, 24, 3);
    } else if (cause === 'pit') {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 12);
      ctx.lineTo(x, y + 10);
      ctx.moveTo(x - 5, y + 4);
      ctx.lineTo(x, y + 10);
      ctx.lineTo(x + 5, y + 4);
      ctx.stroke();
    } else if (cause === 'cursor') {
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(x - 11, y - 11, 22, 22);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4);
      ctx.lineTo(x + 4, y + 4);
      ctx.moveTo(x + 4, y - 4);
      ctx.lineTo(x - 4, y + 4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.arc(x - 9, y + 4, 3, 0, Math.PI * 2);
      ctx.arc(x + 9, y - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawShameGhosts(ctx, ghosts) {
    ctx.save();
    for (const g of ghosts) {
      ctx.globalAlpha = 0.34;
      Player.drawCharacter(ctx, {
        x: g.x,
        y: g.y,
        w: g.w,
        h: g.h,
        facing: g.facing,
        vx: 0,
        scaleX: g.scaleX,
        scaleY: g.scaleY,
        bodyColor: COLORS.HAZARD_VERMILION,
        rageLevel: 2,
        panicFactor: 0,
        isGhost: true,
      });
    }
    ctx.restore();
  }

  _drawMercyWorldOverlay(ctx, { mercy, player, level, attemptFrame = 0 }) {
    if (!mercy || !player) return;
    const cx = mercy.activeCluster?.x ?? (player.x + player.w * 0.5);
    const cy = mercy.activeCluster?.y ?? (player.y + player.h * 0.5);

    // 3+ similar failures: crisp brief concentric pulse at repeat failure point
    if (mercy.showCuePulse && mercy.activeCluster && attemptFrame <= 96) {
      ctx.save();
      const cycle = (attemptFrame % 32) / 32;
      const alpha = Math.max(0.18, 0.78 * (1 - cycle * 0.65) * (1 - attemptFrame / 110));
      ctx.strokeStyle = `rgba(240, 68, 56, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 10 + cycle * 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 6 + ((cycle + 0.5) % 1) * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5+ similar failures: directional takeoff chevron ahead of cluster
    const dir = level?.exit && level.exit.x < cx ? -1 : 1;
    if (mercy.showTakeoffCue && mercy.activeCluster) {
      const cueX = Math.max(36, Math.min(LOGICAL_WIDTH - 36, cx - dir * 82));
      const cueY = Math.max(96, Math.min(FLOOR_Y - 18, cy));
      ctx.save();
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cueX - dir * 6, cueY - 8);
      ctx.lineTo(cueX + dir * 6, cueY - 22);
      ctx.lineTo(cueX + dir * 10, cueY - 12);
      ctx.stroke();
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.fillStyle = '#065F46';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('JUMP ▲', cueX, cueY - 26);
      ctx.restore();
    }

    // 7+ failures + explicit opt-in: dotted parabolic jump trajectory without physics tampering
    if (mercy.mercyOptIn) {
      const originX = player.x + player.w * 0.5;
      const originY = player.y + player.h * 0.5;
      const aimDir = Math.abs(player.vx) > 20 ? Math.sign(player.vx) : player.facing || dir;
      const vx = aimDir * PHYSICS.MAX_RUN_SPEED;
      const vy0 = PHYSICS.JUMP_VELOCITY;
      ctx.save();
      for (let step = 1; step <= 13; step++) {
        const t = step * 0.052;
        const px = originX + vx * t;
        const py = originY + vy0 * t + 0.5 * PHYSICS.GRAVITY * t * t;
        if (px < 10 || px > LOGICAL_WIDTH - 10 || py < 45 || py > FLOOR_Y) break;
        const radius = step % 2 === 0 ? 3.2 : 2.3;
        ctx.fillStyle = '#10B981';
        ctx.strokeStyle = COLORS.INK;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawMercyTogglePill(ctx) {
    const { x, y, w, h } = MERCY_PILL_RECT;
    const label = i18n.t('mercy_help_btn');
    ctx.save();
    ctx.fillStyle = COLORS.INK;
    ctx.fillRect(x + 3, y + 3, w, h);
    ctx.fillStyle = '#FFD60A';
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2.5;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.font = '800 11px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();
  }

  _drawSpeechBubble(ctx, bubble, viewBounds = null) {
    ctx.save();
    if (bubble.selfDeleting && bubble.timer < 0.35) {
      ctx.globalAlpha = Math.max(0, Math.min(1, bubble.timer / 0.35));
    }
    ctx.font = '700 13px "JetBrains Mono", monospace';
    const paddingX = 12;
    const textWidth = ctx.measureText(bubble.text).width;
    const boxW = Math.min(480, Math.max(110, textWidth + paddingX * 2));
    const boxH = 34;

    const minX = (viewBounds ? viewBounds.minX : 0) + 10;
    const maxX = (viewBounds ? viewBounds.maxX : LOGICAL_WIDTH) - boxW - 10;
    const minY = (viewBounds ? viewBounds.minY : 0) + 10;

    const bx = Math.max(minX, Math.min(maxX, bubble.x - boxW * 0.5));
    const by = Math.max(minY, bubble.y - boxH);

    // Shadow
    ctx.fillStyle = COLORS.INK;
    ctx.beginPath();
    ctx.roundRect(bx + 3, by + 3, boxW, boxH, 6);
    ctx.fill();

    // White bubble
    ctx.fillStyle = COLORS.CARD_WHITE;
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2.5;
    if (bubble.selfDeleting) {
      ctx.setLineDash([5, 3]);
    }
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Pointer tail
    const tailX = Math.max(bx + 16, Math.min(bx + boxW - 16, bubble.x));
    ctx.fillStyle = COLORS.CARD_WHITE;
    ctx.beginPath();
    ctx.moveTo(tailX - 6, by + boxH - 1);
    ctx.lineTo(tailX, by + boxH + 8);
    ctx.lineTo(tailX + 6, by + boxH - 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = COLORS.INK;
    ctx.beginPath();
    ctx.moveTo(tailX - 6, by + boxH);
    ctx.lineTo(tailX, by + boxH + 8);
    ctx.lineTo(tailX + 6, by + boxH);
    ctx.stroke();

    // Text
    ctx.fillStyle = COLORS.INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx + boxW * 0.5, by + boxH * 0.5 + 1);
    ctx.restore();
  }

  _drawSpotlightVignette(ctx, sx, sy, alpha) {
    ctx.save();
    const grad = ctx.createRadialGradient(sx, sy, 95, sx, sy, 580);
    grad.addColorStop(0, 'rgba(20, 20, 20, 0)');
    grad.addColorStop(0.55, `rgba(20, 20, 20, ${(alpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, `rgba(20, 20, 20, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }

  _drawSkipPrompt() {
    // Tactile DOM SKIP button (#btn-skip-meme) renders interactive skip controls cleanly.
  }

  _drawDebugWorldOverlay(ctx, { level, player }) {
    ctx.save();

    // 1. 32px Tile Coordinate Grid aligned horizontally from 0 and vertically to FLOOR_Y
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_WIDTH; x += TILE) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, LOGICAL_HEIGHT);
    }
    for (let y = FLOOR_Y % TILE; y <= LOGICAL_HEIGHT; y += TILE) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(LOGICAL_WIDTH, y + 0.5);
    }
    ctx.stroke();

    // Floor datum highlight line
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y + 0.5);
    ctx.lineTo(LOGICAL_WIDTH, FLOOR_Y + 0.5);
    ctx.stroke();

    // Tile ruler labels
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(2, 132, 199, 0.85)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let col = 0; col < LOGICAL_WIDTH / TILE; col += 2) {
      ctx.fillText(String(col), col * TILE + 3, 2);
    }
    for (let rowUp = 0; FLOOR_Y - rowUp * TILE >= 0; rowUp += 2) {
      ctx.fillText(`${rowUp}t`, 3, FLOOR_Y - rowUp * TILE - 12);
    }

    if (level) {
      // Platforms (custom-rendered visible solids stay emerald in F3; hidden troll blocks stay muted slate)
      for (const p of level.platforms || []) {
        if (p.broken) continue;
        ctx.strokeStyle = p.invisible && !p.customRender ? '#64748B' : '#10B981';
        ctx.lineWidth = p.customRender ? 2 : 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(p.x, p.y, p.w, p.h);
        if (p.label && p.customRender) {
          ctx.fillStyle = '#047857';
          ctx.fillText(p.label, p.x + 3, p.y + 3);
        }
      }
      ctx.setLineDash([]);

      // Triggers
      for (const trig of level.triggers || []) {
        ctx.fillStyle = 'rgba(2, 132, 199, 0.14)';
        ctx.fillRect(trig.x, trig.y, trig.w, trig.h);
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(trig.x, trig.y, trig.w, trig.h);
        ctx.setLineDash([]);
        ctx.fillStyle = '#0369A1';
        ctx.fillText(trig.id || 'trigger', trig.x + 3, trig.y + 3);
      }

      // Entities
      for (const ent of level.entities || []) {
        ctx.strokeStyle = '#8B5CF6';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ent.x, ent.y, ent.w, ent.h);
      }

      // Hazards (raw box vs 20% shrunk forgiving hitbox)
      for (const h of level.hazards || []) {
        if (h.disabled) continue;
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(h.x, h.y, h.w, h.h);
        ctx.setLineDash([]);

        const box = getForgivingHazardBox(h);
        ctx.strokeStyle = '#FF3B30';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }

      // Exit door hitbox
      if (level.exit) {
        const ex = level.exit;
        ctx.strokeStyle = ex.disabled ? '#EF4444' : '#10B981';
        ctx.lineWidth = 2;
        ctx.strokeRect(ex.x, ex.y, ex.w, ex.h);
        ctx.fillStyle = ex.disabled ? '#B91C1C' : '#047857';
        ctx.fillText(ex.disabled ? 'LOCKED' : 'OPEN', ex.x, ex.y - 22);
      }
    }

    // Player hitbox & center cross
    if (player) {
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      ctx.strokeRect(player.x, player.y, player.w, player.h);
    }

    ctx.restore();
  }

  _drawDebugHudOverlay(ctx, { state, level, player, attempt, timers, ctxAdapter = null }) {
    ctx.save();
    const lines = [
      `DEBUG [F3] | ${level?.code || '---'} (${level?.slug || '-'})`,
      `Attempt #${attempt} | State: ${state}`,
      player
        ? `Hero: x=${pxToTileX(player.x).toFixed(2)}t (${Math.round(player.x)}px) yUp=${pxToTileYFromFloor(
            player.y + player.h
          ).toFixed(2)}t v=(${Math.round(player.vx)},${Math.round(player.vy)})`
        : 'Hero: none',
      `Timers (${timers.length}): ${
        timers.length
          ? timers
              .slice(0, 3)
              .map((t) => `#${t.id}:${t.kind}(${t.remainingFrames}f)`)
              .join(' ')
          : 'none'
      }`,
    ];

    if (level && typeof level.getDebugInfo === 'function' && ctxAdapter) {
      const extra = level.getDebugInfo(ctxAdapter);
      if (Array.isArray(extra)) {
        for (const row of extra) lines.push(String(row));
      }
    }

    ctx.font = '700 11px "JetBrains Mono", monospace';
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(LOGICAL_WIDTH - 20, maxW + 18);
    const lineH = 15;
    const boxH = lines.length * lineH + 12;
    const x = 10;
    const y = 10;

    ctx.fillStyle = 'rgba(20, 20, 20, 0.88)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.strokeStyle = '#FFD60A';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, boxW, boxH);

    ctx.fillStyle = '#F7F5EE';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#FFD60A' : '#F7F5EE';
      ctx.fillText(line, x + 9, y + 6 + idx * lineH);
    });
    ctx.restore();
  }
}
