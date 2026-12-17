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
    this._rngState = 0x51a7e123;
    this.reset(x, y);
    this.particles = [];
    this.rageLevel = 0;
  }

  _nextRand() {
    this._rngState = (Math.imul(this._rngState, 1664525) + 1013904223) >>> 0;
    return this._rngState / 4294967296;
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
    this.jumpBufferTimer = 0;

    this.scaleX = 1;
    this.scaleY = 1;
    this.panicFactor = 0;
    this.dead = false;
    this.idleDisrespect = false;
    this.idleAnimTime = 0;

    this.modifiers = {
      controlsReversed: false,
      gravityScale: 1,
      inputDelayF: 0,
    };

    this._runDustTimer = 0;
    this._steamTimer = 0;
  }

  setIdleDisrespect(active, elapsed = 0) {
    this.idleDisrespect = Boolean(active);
    this.idleAnimTime = active ? Math.max(0, Number(elapsed) || 0) : 0;
  }

  setRageLevel(deaths) {
    this.rageLevel = Math.max(0, deaths | 0);
  }

  onJump() {
    this.scaleX = 0.78;
    this.scaleY = 1.26;
    this._spawnDust(this.x + this.w * 0.5, this.y + this.h, 5, 1.1);
  }

  onLand(impactVy) {
    const strength = Math.min(1, impactVy / 700);
    this.scaleX = 1 + 0.28 * strength;
    this.scaleY = 1 - 0.24 * strength;
    this._spawnDust(this.x + this.w * 0.5, this.y + this.h, 6, 1.0);
  }

  spawnDeathShatter() {
    this.dead = true;
    const cx = this.x + this.w * 0.5;
    const cy = this.y + this.h * 0.5;
    const bodyColor = this.getBodyColor();

    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + (this._nextRand() - 0.5) * 0.3;
      const speed = 130 + this._nextRand() * 260;
      this.particles.push({
        kind: 'shard',
        x: cx + (this._nextRand() - 0.5) * 10,
        y: cy + (this._nextRand() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 110,
        size: 5 + this._nextRand() * 6,
        rot: this._nextRand() * Math.PI * 2,
        vRot: (this._nextRand() - 0.5) * 14,
        life: 0.45 + this._nextRand() * 0.25,
        maxLife: 0.7,
        color: i % 3 === 0 ? COLORS.CARD_WHITE : bodyColor,
      });
    }
  }

  clearParticles() {
    this.particles.length = 0;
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
    // Spring squash & stretch back to (1, 1)
    const spring = 1 - Math.exp(-18 * dt);
    this.scaleX += (1 - this.scaleX) * spring;
    this.scaleY += (1 - this.scaleY) * spring;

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

    // Comic steam puffs when rage >= 3 (or angry spotlight death)
    if ((!this.dead && this.rageLevel >= 3) || (this.dead && this.rageLevel >= 1)) {
      const interval = this.dead
        ? 0.24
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
          life: 0.42,
          maxLife: 0.42,
          color: COLORS.CARD_WHITE,
        });
      }
    }

    // Advance particles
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
        size: (3.5 + this._nextRand() * 3.5) * scale,
        life: 0.25 + this._nextRand() * 0.14,
        maxLife: 0.39,
        color: '#E5E0D5',
      });
    }
  }

  renderParticles(ctx) {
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
      // Keep knocked-out furious hero visible during Death Spotlight
      const displayY = Math.min(this.y, 540 - this.h - 10);
      Player.drawCharacter(ctx, {
        x: this.x,
        y: displayY,
        w: this.w,
        h: this.h,
        facing: this.facing,
        vx: 0,
        scaleX: 1.12,
        scaleY: 0.88,
        bodyColor: COLORS.PLAYER_RAGE,
        rageLevel: Math.max(3, this.rageLevel),
        panicFactor: 0,
        isGhost: false,
        isDead: true,
      });
      return;
    }
    Player.drawCharacter(ctx, {
      x: this.x,
      y: this.y,
      w: this.w,
      h: this.h,
      facing: this.facing,
      vx: this.vx,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      bodyColor: this.getBodyColor(),
      rageLevel: this.rageLevel,
      panicFactor: this.panicFactor,
      isGhost: false,
      isDead: false,
      idleDisrespect: this.idleDisrespect,
      idleAnimTime: this.idleAnimTime,
    });
  }

  static drawCharacter(ctx, opts) {
    const {
      x,
      y,
      w,
      h,
      facing = 1,
      vx = 0,
      scaleX = 1,
      scaleY = 1,
      bodyColor = COLORS.PLAYER_CALM,
      rageLevel = 0,
      panicFactor = 0,
      isGhost = false,
      isDead = false,
      idleDisrespect = false,
      idleAnimTime = 0,
    } = opts;

    const anchorX = x + w * 0.5;
    const anchorY = y + h;

    ctx.save();
    ctx.translate(anchorX, anchorY);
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

    // Eyes
    const lookX = facing * 2.2 + Math.max(-1.5, Math.min(1.5, vx / 220));
    const eyeY = drawY + 12;
    const leftEyeX = -5.5 + lookX * 0.5;
    const rightEyeX = 5.5 + lookX * 0.5;
    const eyeRadius = panicFactor > 0.35 ? 4.4 : 3.4;

    if (isDead) {
      // Furious squinting >< knocked-out eyes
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

        // Tracking pupil
        ctx.fillStyle = COLORS.INK;
        ctx.beginPath();
        ctx.arc(
          ex + lookX * 0.45,
          eyeY,
          panicFactor > 0.35 ? 1.3 : 1.7,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.fillStyle = COLORS.CARD_WHITE;
      }
    }

    // Angry eyebrows driven by Rage Meter (0 = chill, 1+ = angry) or Death Spotlight
    if (!isGhost && ((rageLevel > 0 && panicFactor <= 0.45) || isDead)) {
      const tilt = isDead ? 4.4 : Math.min(4.2, 1.2 + rageLevel * 0.85);
      ctx.strokeStyle = COLORS.INK;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(leftEyeX - 4, eyeY - 6 - tilt * 0.35);
      ctx.lineTo(leftEyeX + 3.5, eyeY - 6 + tilt * 0.65);
      ctx.moveTo(rightEyeX + 4, eyeY - 6 - tilt * 0.35);
      ctx.lineTo(rightEyeX - 3.5, eyeY - 6 + tilt * 0.65);
      ctx.stroke();
    }

    // Expressive mouth
    ctx.strokeStyle = COLORS.INK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    if (panicFactor > 0.35) {
      // Surprised O mouth right before spike impact
      ctx.fillStyle = COLORS.INK;
      ctx.beginPath();
      ctx.ellipse(lookX * 0.4, drawY + 23.5, 2.8, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (rageLevel >= 3) {
      // Gritted teeth / scowl
      ctx.fillStyle = COLORS.CARD_WHITE;
      ctx.fillRect(-5 + lookX * 0.3, drawY + 21, 10, 4.5);
      ctx.strokeRect(-5 + lookX * 0.3, drawY + 21, 10, 4.5);
    } else if (rageLevel > 0) {
      // Annoyed flat line
      ctx.beginPath();
      ctx.moveTo(-4 + lookX * 0.3, drawY + 23);
      ctx.lineTo(4 + lookX * 0.3, drawY + 23);
      ctx.stroke();
    } else {
      // Calm smirk
      ctx.beginPath();
      ctx.arc(lookX * 0.4, drawY + 21.5, 3.8, 0.15 * Math.PI, 0.85 * Math.PI);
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
