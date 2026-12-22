import { COLORS, PHYSICS } from './config.js';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function lerpColor(hexA, hexB, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(a.r + (b.r - a.r) * clamped);
  const g = Math.round(a.g + (b.g - a.g) * clamped);
  const bl = Math.round(a.b + (b.b - a.b) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

export class Player {
  constructor(x = 60, y = 400) {
    this.w = PHYSICS.PLAYER_WIDTH;
    this.h = PHYSICS.PLAYER_HEIGHT;
    // Separate deterministic visual PRNG stream so cosmetic particles never alter gameplay sim
    this._visRngState = 0x51a7e123;
    this.particles = [];
    this.skidMarks = [];
    this.impactRings = [];
    this.inkThread = [];
    this.rageLevel = 0;
    this.reset(x, y);
  }

  _nextRand() {
    this._visRngState = (Math.imul(this._visRngState, 1664525) + 1013904223) >>> 0;
    return this._visRngState / 4294967296;
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.grounded = false;
    this.standingPlatform = null;
    this.coyoteTimer = 0;
    this.coyoteFrames = 0;
    this.jumpBufferTimer = 0;
    this.jumpBufferFrames = 0;

    this.scaleX = 1;
    this.scaleY = 1;
    this.runLeanRad = 0;
    this.panicFactor = 0;
    this.dead = false;
    this.idleDisrespect = false;
    this.idleAnimTime = 0;

    this.jumpStretchFrames = 0;
    this.landingSquintFrames = 0;
    this.narratorGlanceTimer = 0;
    this.reversalTrailFrames = 0;
    this._prevFacingVis = 1;
    this._prevVxVis = 0;

    this.deathCause = 'default';
    this.deathFrame = 0;
    this.deathImpactX = x + this.w * 0.5;
    this.deathImpactY = y + this.h * 0.5;

    this.modifiers = {
      controlsReversed: false,
      gravityScale: 1,
      inputDelayF: 0,
    };

    this._runDustTimer = 0;
    this._steamTimer = 0;
    this.inkThread.length = 0;
    this.skidMarks.length = 0;
    this.impactRings.length = 0;
  }

  setIdleDisrespect(active, elapsed = 0) {
    this.idleDisrespect = Boolean(active);
    this.idleAnimTime = active ? Math.max(0, Number(elapsed) || 0) : 0;
  }

  setRageLevel(deaths) {
    this.rageLevel = Math.max(0, deaths | 0);
  }

  triggerNarratorGlance(duration = 1.6) {
    this.narratorGlanceTimer = Math.max(this.narratorGlanceTimer || 0, Number(duration) || 1.6);
  }

  onJump() {
    this.scaleX = 0.89;
    this.scaleY = 1.12;
    this.jumpStretchFrames = 2;
    this.reversalTrailFrames = Math.max(this.reversalTrailFrames, 5);
    this._spawnDust(this.x + this.w * 0.5, this.y + this.h, 5, 1.05);
  }

  onLand(impactVy) {
    const strength = Math.max(0, Math.min(1, (impactVy - 140) / 720));
    const sy = 0.92 - 0.12 * strength; // 92% on soft -> 80% on heavy
    this.scaleY = sy;
    this.scaleX = 1 / sy;
    this.jumpStretchFrames = 0;
    if (impactVy >= 380) {
      this.landingSquintFrames = 4;
    }

    const fx = this.x + this.w * 0.5;
    const fy = this.y + this.h;
    this.impactRings.push({
      x: fx,
      y: fy - 1,
      radiusX: 7,
      maxRadiusX: 16 + strength * 16,
      life: 0.22,
      maxLife: 0.22,
    });
    this._spawnDust(fx, fy, 4 + Math.round(strength * 5), 0.8 + strength * 0.45);
  }

  startDeathAnimation(cause = 'default') {
    this.dead = true;
    this.deathCause = cause || 'default';
    this.deathFrame = 0;
    this.deathImpactX = this.x + this.w * 0.5;
    this.deathImpactY = this.y + this.h * 0.5;
    this.scaleX = 1.24;
    this.scaleY = 0.76;
    this.spawnDeathShatter(this.deathCause);
  }

  advanceDeathFrame() {
    if (!this.dead) return;
    this.deathFrame = Math.min(14, (this.deathFrame | 0) + 1);
  }

  spawnDeathShatter(cause = 'default') {
    this.dead = true;
    const cx = this.x + this.w * 0.5;
    const cy = this.y + this.h * 0.5;
    const bodyColor = this.getBodyColor();
    const count = cause === 'crusher' ? 14 : 18;

    for (let i = 0; i < count; i++) {
      const baseAngle =
        cause === 'pit'
          ? Math.PI * 0.5 + (this._nextRand() - 0.5) * 0.9
          : cause === 'crusher'
            ? (i % 2 === 0 ? 0 : Math.PI) + (this._nextRand() - 0.5) * 0.35
            : (Math.PI * 2 * i) / count + (this._nextRand() - 0.5) * 0.3;
      const speed = cause === 'crusher' ? 160 + this._nextRand() * 210 : 120 + this._nextRand() * 240;
      this.particles.push({
        kind: 'shard',
        x: cx + (this._nextRand() - 0.5) * 10,
        y: cy + (this._nextRand() - 0.5) * 10,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed - (cause === 'pit' ? 30 : 100),
        size: 4 + this._nextRand() * 5.5,
        rot: this._nextRand() * Math.PI * 2,
        vRot: (this._nextRand() - 0.5) * 14,
        life: 0.34 + this._nextRand() * 0.18,
        maxLife: 0.52,
        color: i % 3 === 0 ? COLORS.CARD_WHITE : i % 4 === 0 ? COLORS.INK : bodyColor,
      });
    }
  }

  clearParticles() {
    this.particles.length = 0;
    this.skidMarks.length = 0;
    this.impactRings.length = 0;
    this.inkThread.length = 0;
  }

  getBodyColor() {
    if (this.rageLevel <= 0) return COLORS.PLAYER_CALM;
    if (this.rageLevel < 3) {
      return lerpColor(COLORS.PLAYER_CALM, COLORS.PLAYER_MID, this.rageLevel / 3);
    }
    return lerpColor(
      COLORS.PLAYER_MID,
      COLORS.PLAYER_RAGE,
      Math.min(1, (this.rageLevel - 2) / 3)
    );
  }

  updateVisuals(dt) {
    if (this.landingSquintFrames > 0) {
      this.landingSquintFrames = Math.max(0, this.landingSquintFrames - 1);
    }
    if (this.narratorGlanceTimer > 0) {
      this.narratorGlanceTimer = Math.max(0, this.narratorGlanceTimer - dt);
    }
    if (this.reversalTrailFrames > 0) {
      this.reversalTrailFrames = Math.max(0, this.reversalTrailFrames - 1);
    }

    // Hold 2-frame jump stretch at 112% before spring recovery
    if (this.jumpStretchFrames > 0) {
      this.jumpStretchFrames -= 1;
    } else {
      const spring = 1 - Math.exp(-18 * dt);
      this.scaleX += (1 - this.scaleX) * spring;
      this.scaleY += (1 - this.scaleY) * spring;
    }

    // Smooth foot-anchored run lean (~6.5 deg at max speed)
    const maxTiltRad = (6.5 * Math.PI) / 180;
    const targetLean = this.dead ? 0 : (this.vx / PHYSICS.MAX_RUN_SPEED) * maxTiltRad;
    const leanEase = 1 - Math.exp(-16 * dt);
    this.runLeanRad += (targetLean - this.runLeanRad) * leanEase;

    // Detect sharp direction reversals or sudden ground braking for trail + skid marks
    if (!this.dead) {
      if (this.facing !== this._prevFacingVis && Math.abs(this._prevVxVis) > 90) {
        this.reversalTrailFrames = 6;
        if (this.grounded) {
          this.skidMarks.push({
            x: this.x + this.w * 0.5,
            y: this.y + this.h - 1,
            dir: this._prevFacingVis,
            life: 0.34,
            maxLife: 0.34,
          });
        }
      } else if (
        this.grounded &&
        Math.abs(this._prevVxVis) > 190 &&
        Math.abs(this.vx) < Math.abs(this._prevVxVis) - 35
      ) {
        if (this.skidMarks.length === 0 || this.skidMarks[this.skidMarks.length - 1].life < 0.22) {
          this.skidMarks.push({
            x: this.x + this.w * 0.5,
            y: this.y + this.h - 1,
            dir: this.facing,
            life: 0.28,
            maxLife: 0.28,
          });
        }
      }
      this._prevFacingVis = this.facing;
      this._prevVxVis = this.vx;
    }

    // Tapered Ink Thread trail (last 5-6 points on fast leaps or reversals)
    const speedMag = Math.hypot(this.vx, this.vy);
    if (!this.dead && (speedMag > 250 || this.reversalTrailFrames > 0)) {
      this.inkThread.push({
        x: this.x + this.w * 0.5,
        y: this.y + this.h * 0.52,
      });
      if (this.inkThread.length > 6) {
        this.inkThread.shift();
      }
    } else if (this.inkThread.length > 0) {
      this.inkThread.shift();
    }

    // Running dust puffs
    if (!this.dead && this.grounded && Math.abs(this.vx) > 120) {
      this._runDustTimer += dt;
      if (this._runDustTimer >= 0.085) {
        this._runDustTimer = 0;
        this._spawnDust(
          this.x + this.w * 0.5 - this.facing * 8,
          this.y + this.h - 1,
          2,
          0.65
        );
      }
    } else {
      this._runDustTimer = 0;
    }

    // Comic steam puffs when rage >= 3 (or angry death)
    if ((!this.dead && this.rageLevel >= 3) || (this.dead && this.rageLevel >= 1)) {
      const interval = this.dead
        ? 0.22
        : Math.max(0.14, 0.34 - (this.rageLevel - 3) * 0.04);
      this._steamTimer += dt;
      if (this._steamTimer >= interval) {
        this._steamTimer = 0;
        const side = this._nextRand() < 0.5 ? -1 : 1;
        this.particles.push({
          kind: 'steam',
          x: this.x + this.w * 0.5 + side * 9,
          y: this.y - 2,
          vx: side * (16 + this._nextRand() * 18),
          vy: -48 - this._nextRand() * 24,
          size: 5 + this._nextRand() * 3,
          life: 0.4,
          maxLife: 0.4,
          color: COLORS.CARD_WHITE,
        });
      }
    }

    // Advance particles, skid marks & impact rings
    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      this.skidMarks[i].life -= dt;
      if (this.skidMarks[i].life <= 0) this.skidMarks.splice(i, 1);
    }
    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      this.impactRings[i].life -= dt;
      if (this.impactRings[i].life <= 0) this.impactRings.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === 'shard') {
        p.vy += 900 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.96;
      }
    }
  }

  _spawnDust(x, y, count, scale = 1) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'dust',
        x: x + (this._nextRand() - 0.5) * 12,
        y: y - this._nextRand() * 3,
        vx: (this._nextRand() - 0.5) * 85 * scale,
        vy: -(18 + this._nextRand() * 48) * scale,
        size: (3.2 + this._nextRand() * 3.2) * scale,
        life: 0.24 + this._nextRand() * 0.14,
        maxLife: 0.38,
        color: '#E5E0D5',
      });
    }
  }

  renderParticles(ctx) {
    // Ground skid marks
    for (const sm of this.skidMarks) {
      const a = Math.max(0, sm.life / sm.maxLife);
      ctx.save();
      ctx.globalAlpha = 0.42 * a;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sm.x - sm.dir * 2, sm.y);
      ctx.lineTo(sm.x - sm.dir * 13, sm.y);
      ctx.moveTo(sm.x - sm.dir * 4, sm.y - 3);
      ctx.lineTo(sm.x - sm.dir * 11, sm.y - 3);
      ctx.stroke();
      ctx.restore();
    }

    // Expanding elliptical floor ink impact rings
    for (const r of this.impactRings) {
      const u = 1 - Math.max(0, r.life / r.maxLife);
      const rx = r.radiusX + (r.maxRadiusX - r.radiusX) * u;
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.55;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rx, Math.max(2, 4.5 * (1 - u * 0.6)), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tapered curved Ink Thread brush trail
    if (!this.dead && this.inkThread.length >= 2) {
      const n = this.inkThread.length;
      for (let i = 1; i < n; i++) {
        const p0 = this.inkThread[i - 1];
        const p1 = this.inkThread[i];
        const t = i / (n - 1);
        ctx.save();
        ctx.globalAlpha = 0.14 + t * 0.42;
        ctx.strokeStyle = COLORS.INK;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.2 + t * 4.4;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (p.kind === 'shard') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = COLORS.INK;
        ctx.lineWidth = 2;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.strokeRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
      } else if (p.kind === 'steam') {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = COLORS.INK;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha) * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = COLORS.INK;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  render(ctx) {
    if (this.dead) {
      this._renderCauseDeath(ctx);
      return;
    }
    const isIdle = this.grounded && Math.abs(this.vx) < 8;
    const glanceUp = isIdle && this.narratorGlanceTimer > 0;
    const wideEyes = !this.grounded && this.vy > 480;

    Player.drawCharacter(ctx, {
      x: this.x,
      y: this.y,
      w: this.w,
      h: this.h,
      facing: this.facing,
      vx: this.vx,
      vy: this.vy,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      leanRad: this.runLeanRad,
      bodyColor: this.getBodyColor(),
      rageLevel: this.rageLevel,
      panicFactor: wideEyes ? Math.max(0.75, this.panicFactor) : this.panicFactor,
      squintLand: this.landingSquintFrames > 0,
      glanceUp,
      isGhost: false,
      isDead: false,
      idleDisrespect: this.idleDisrespect,
      idleAnimTime: this.idleAnimTime,
    });
  }

  _renderCauseDeath(ctx) {
    const f = Math.max(0, this.deathFrame | 0);
    const p = Math.max(0, Math.min(1, (f - 2) / 4));
    const fadeOut = f >= 11 ? Math.max(0.2, 1 - (f - 10) * 0.18) : 1;
    const displayY = Math.min(this.y, 540 - this.h - 6);
    const cx = this.x + this.w * 0.5;
    const cy = displayY + this.h * 0.5;
    const cause = this.deathCause || 'default';

    ctx.save();
    ctx.globalAlpha = fadeOut;

    if (f < 2) {
      // Frames 0..1: impact squash frame with stark paper invert highlight
      Player.drawCharacter(ctx, {
        x: this.x,
        y: displayY,
        w: this.w,
        h: this.h,
        facing: this.facing,
        vx: 0,
        scaleX: 1.24,
        scaleY: 0.76,
        bodyColor: COLORS.CARD_WHITE,
        rageLevel: Math.max(3, this.rageLevel),
        isDead: true,
      });
      ctx.restore();
      return;
    }

    if (cause === 'spike') {
      // Sliced diagonally in two ink halves separating apart
      const split = 3 + p * 8;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * split, -side * split * 0.45);
        ctx.beginPath();
        if (side < 0) {
          ctx.moveTo(this.x - 10, displayY - 10);
          ctx.lineTo(this.x + this.w + 10, displayY - 10);
          ctx.lineTo(this.x - 10, displayY + this.h + 10);
        } else {
          ctx.moveTo(this.x + this.w + 10, displayY - 10);
          ctx.lineTo(this.x + this.w + 10, displayY + this.h + 10);
          ctx.lineTo(this.x - 10, displayY + this.h + 10);
        }
        ctx.closePath();
        ctx.clip();
        Player.drawCharacter(ctx, {
          x: this.x,
          y: displayY,
          w: this.w,
          h: this.h,
          facing: this.facing,
          scaleX: 1.04,
          scaleY: 0.96,
          bodyColor: COLORS.PLAYER_RAGE,
          rageLevel: 3,
          isDead: true,
        });
        ctx.restore();
      }
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 19, cy + 16);
      ctx.lineTo(cx + 19, cy - 16);
      ctx.stroke();
    } else if (cause === 'crusher') {
      // Flattened rectangular ink stamp pressed wide
      Player.drawCharacter(ctx, {
        x: this.x,
        y: displayY,
        w: this.w,
        h: this.h,
        facing: this.facing,
        scaleX: 1.55 + p * 0.2,
        scaleY: Math.max(0.3, 0.55 - p * 0.23),
        bodyColor: COLORS.PLAYER_RAGE,
        rageLevel: 3,
        isDead: true,
      });
    } else if (cause === 'pit') {
      // Stretched downward vertical ink stroke
      Player.drawCharacter(ctx, {
        x: this.x,
        y: Math.min(540 - this.h * 0.4, displayY + p * 14),
        w: this.w,
        h: this.h,
        facing: this.facing,
        scaleX: Math.max(0.5, 0.78 - p * 0.25),
        scaleY: 1.35 + p * 0.45,
        bodyColor: COLORS.PLAYER_RAGE,
        rageLevel: 3,
        isDead: true,
      });
    } else if (cause === 'cursor') {
      // Dashed selection-box delete frame closing inward
      const shrink = 1 - p * 0.42;
      Player.drawCharacter(ctx, {
        x: this.x,
        y: displayY,
        w: this.w,
        h: this.h,
        facing: this.facing,
        scaleX: shrink,
        scaleY: shrink,
        bodyColor: COLORS.PLAYER_RAGE,
        rageLevel: 3,
        isDead: true,
      });
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(cx - 20, cy - 22, 40, 44);
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.HAZARD_VERMILION;
      ctx.fillRect(cx + 12, cy - 25, 11, 11);
      ctx.strokeRect(cx + 12, cy - 25, 11, 11);
    } else {
      // Default bold ink splatter behind knocked-out Guddu
      ctx.fillStyle = COLORS.INK;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8;
        const rad = 14 + (i % 2 === 0 ? 11 : 4) * p;
        const sx = cx + Math.cos(ang) * rad;
        const sy = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fill();
      Player.drawCharacter(ctx, {
        x: this.x,
        y: displayY,
        w: this.w,
        h: this.h,
        facing: this.facing,
        scaleX: 1.12,
        scaleY: 0.88,
        bodyColor: COLORS.PLAYER_RAGE,
        rageLevel: Math.max(3, this.rageLevel),
        isDead: true,
      });
    }

    ctx.restore();
  }

  static drawCharacter(ctx, opts) {
    const {
      x,
      y,
      w,
      h,
      facing = 1,
      vx = 0,
      vy = 0,
      scaleX = 1,
      scaleY = 1,
      leanRad = 0,
      bodyColor = COLORS.PLAYER_CALM,
      rageLevel = 0,
      panicFactor = 0,
      squintLand = false,
      glanceUp = false,
      isGhost = false,
      isDead = false,
      idleDisrespect = false,
      idleAnimTime = 0,
    } = opts;

    const anchorX = x + w * 0.5;
    const anchorY = y + h;

    ctx.save();
    ctx.translate(anchorX, anchorY);
    if (leanRad) {
      ctx.rotate(leanRad);
    }
    ctx.scale(scaleX, scaleY);

    const drawX = -w * 0.5;
    const drawY = -h;

    if (!isGhost) {
      // Hard Neobrutalist shadow
      ctx.fillStyle = COLORS.INK;
      ctx.beginPath();
      ctx.roundRect(drawX + 4, drawY + 4, w, h, 5);
      ctx.fill();
    }

    // Ink-outlined body
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(drawX, drawY, w, h, 5);
    ctx.fill();
    ctx.stroke();

    // Reactive Eyes
    const lookX = glanceUp
      ? 0
      : facing * 2.1 + Math.max(-1.6, Math.min(1.6, vx / 210));
    const lookY = glanceUp
      ? -2.2
      : Math.max(-1.4, Math.min(1.8, vy / 380));
    const eyeY = drawY + 12;
    const leftEyeX = -5.5 + lookX * 0.45;
    const rightEyeX = 5.5 + lookX * 0.45;
    const wideEyes = !isDead && panicFactor > 0.35;
    const eyeRadius = wideEyes ? 4.5 : 3.4;

    if (isDead || squintLand) {
      // Knocked-out / 4-frame heavy landing squeeze (>_<)
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftEyeX - 3.5, eyeY - 3);
      ctx.lineTo(leftEyeX + 2.5, eyeY);
      ctx.lineTo(leftEyeX - 3.5, eyeY + 3);
      ctx.moveTo(rightEyeX + 3.5, eyeY - 3);
      ctx.lineTo(rightEyeX - 2.5, eyeY);
      ctx.lineTo(rightEyeX + 3.5, eyeY + 3);
      ctx.stroke();
    } else {
      ctx.fillStyle = COLORS.CARD_WHITE;
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 1.8;

      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Tracking pupil (horizontal velocity, vertical velocity, or upward narrator glance)
        ctx.fillStyle = COLORS.INK;
        ctx.beginPath();
        ctx.arc(
          ex + lookX * 0.45,
          eyeY + lookY * 0.85,
          wideEyes ? 1.25 : 1.7,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.fillStyle = COLORS.CARD_WHITE;
      }
    }

    // Reactive eyebrows
    if (!isGhost && !squintLand && ((rageLevel > 0 && panicFactor <= 0.45) || isDead || glanceUp)) {
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (glanceUp && !isDead) {
        // Skeptical raised brows looking up at OVERMIND.AI / BAAP.AI
        ctx.moveTo(leftEyeX - 3.8, eyeY - 7.5);
        ctx.lineTo(leftEyeX + 3.2, eyeY - 8.5);
        ctx.moveTo(rightEyeX - 3.2, eyeY - 8.5);
        ctx.lineTo(rightEyeX + 3.8, eyeY - 7.5);
      } else {
        const tilt = isDead ? 4.4 : Math.min(4.2, 1.2 + rageLevel * 0.85);
        ctx.moveTo(leftEyeX - 4, eyeY - 6 - tilt * 0.35);
        ctx.lineTo(leftEyeX + 3.5, eyeY - 6 + tilt * 0.65);
        ctx.moveTo(rightEyeX + 4, eyeY - 6 - tilt * 0.35);
        ctx.lineTo(rightEyeX - 3.5, eyeY - 6 + tilt * 0.65);
      }
      ctx.stroke();
    }

    // Expressive mouth
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (wideEyes) {
      ctx.fillStyle = COLORS.INK;
      ctx.beginPath();
      ctx.ellipse(lookX * 0.35, drawY + 23.5, 2.8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (squintLand || rageLevel >= 3) {
      ctx.fillStyle = COLORS.CARD_WHITE;
      ctx.fillRect(-5 + lookX * 0.25, drawY + 21, 10, 4.5);
      ctx.strokeRect(-5 + lookX * 0.25, drawY + 21, 10, 4.5);
    } else if (rageLevel > 0) {
      ctx.beginPath();
      ctx.moveTo(-4 + lookX * 0.25, drawY + 23);
      ctx.lineTo(4 + lookX * 0.25, drawY + 23);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(lookX * 0.35, drawY + 21.5, 3.8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // 8.0s Idle Disrespect: miniature phone scroll + yawn gag
    if (!isGhost && !isDead && idleDisrespect) {
      const phoneX = facing >= 0 ? w * 0.5 + 2 : -w * 0.5 - 11;
      const phoneY = drawY + 13 + Math.sin(idleAnimTime * 4) * 1.2;
      ctx.fillStyle = COLORS.INK;
      ctx.fillRect(phoneX, phoneY, 9, 13);
      ctx.fillStyle = '#FFF9DB';
      ctx.fillRect(phoneX + 1.5, phoneY + 2, 6, 8);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(phoneX + 2, phoneY + 3 + (Math.floor(idleAnimTime * 3) % 4), 5, 2.5);

      const floatZ = (idleAnimTime * 10) % 10;
      ctx.fillStyle = COLORS.INK;
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('zZz', 0, drawY - 6 - floatZ * 0.5);
    }

    ctx.restore();
  }
}
