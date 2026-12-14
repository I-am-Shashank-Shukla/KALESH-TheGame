export const THEME_ERAS = Object.freeze({
  PAPER: 'paper',
  WIREFRAME: 'wireframe',
  MSPAINT: 'mspaint',
  BROKENTV: 'brokentv',
});

const ALLOWED_ERAS = new Set(Object.values(THEME_ERAS));

const STATIC_SNOW_FLECKS = (() => {
  const flecks = [];
  let seed = 0x51a71c22;
  for (let i = 0; i < 128; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = (seed % 954) + 2;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = (seed % 534) + 2;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w = 2 + (seed % 6);
    const h = 1 + ((seed >>> 4) % 2);
    const alpha = Number((0.08 + ((seed >>> 8) % 5) * 0.04).toFixed(2));
    flecks.push(Object.freeze({ x, y, w, h, alpha }));
  }
  return Object.freeze(flecks);
})();

const TRANSITION_NOISE_BARS = (() => {
  const bars = [];
  let seed = 0x7023c419;
  for (let i = 0; i < 160; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed % 940;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const y = seed % 536;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w = 6 + (seed % 42);
    const h = 2 + ((seed >>> 6) % 4);
    const tone = (seed >>> 10) % 3;
    bars.push(Object.freeze({ x, y, w, h, tone }));
  }
  return Object.freeze(bars);
})();

const ERA_PALETTES = Object.freeze({
  [THEME_ERAS.PAPER]: Object.freeze({
    id: THEME_ERAS.PAPER,
    bg: '#F7F5EE',
    grid: '#E5E0D5',
    drawGrid: true,
    ink: '#141414',
    platformFill: '#EFECE4',
    movingFill: '#FFD60A',
    hazardFill: '#FF3B30',
    exitFill: '#10B981',
    exitInner: '#065F46',
    shadowOffset: 4,
    wireframe: false,
    crtGlow: false,
  }),
  [THEME_ERAS.WIREFRAME]: Object.freeze({
    id: THEME_ERAS.WIREFRAME,
    bg: '#FFFFFF',
    grid: '#DBEAFE',
    drawGrid: true,
    ink: '#1D4ED8',
    platformFill: '#FFFFFF',
    movingFill: '#FEF9C3',
    hazardFill: '#FFFFFF',
    exitFill: '#FFFFFF',
    exitInner: '#EFF6FF',
    shadowOffset: 0,
    wireframe: true,
    crtGlow: false,
  }),
  [THEME_ERAS.MSPAINT]: Object.freeze({
    id: THEME_ERAS.MSPAINT,
    bg: '#FFFFFF',
    grid: null,
    drawGrid: false,
    ink: '#000000',
    platformFill: '#FFFFFF',
    movingFill: '#FFF200',
    hazardFill: '#FF1E1E',
    exitFill: '#00A859',
    exitInner: '#00703C',
    shadowOffset: 0,
    wireframe: false,
    crtGlow: false,
  }),
  [THEME_ERAS.BROKENTV]: Object.freeze({
    id: THEME_ERAS.BROKENTV,
    bg: '#111318',
    grid: null,
    drawGrid: false,
    ink: '#22FF66',
    innerShade: '#0B3D1A',
    platformFill: '#22FF66',
    movingFill: '#22FF66',
    hazardFill: '#FF2E4C',
    exitFill: '#22FF66',
    exitInner: '#0B3D1A',
    shadowOffset: 0,
    wireframe: false,
    crtGlow: true,
  }),
});

export function sanitizeEra(eraId) {
  const clean = String(eraId || '').trim().toLowerCase();
  return ALLOWED_ERAS.has(clean) ? clean : THEME_ERAS.PAPER;
}

export class ThemeDirector {
  constructor() {
    this.reset();
  }

  reset() {
    this.era = THEME_ERAS.PAPER;
    this.detailLevel = 1;
    this.options = {};
    this.animTicks = 0;
    this.transition = {
      active: false,
      fromEra: null,
      toEra: null,
      ticks: 0,
      durationTicks: 45,
    };
    this.tvOsd = {
      channel: 'CH-01',
      subtitle: 'AV-1',
      danger: false,
      hidden: false,
    };
  }

  setEra(eraId, options = {}) {
    const prevEra = this.era;
    this.era = sanitizeEra(eraId);
    this.options = options && typeof options === 'object' ? { ...options } : {};
    if (this.options.transition) {
      this.startTransition(this.options.fromEra || prevEra, this.era, {
        durationTicks: this.options.durationTicks ?? 45,
      });
    } else if (this.era !== THEME_ERAS.BROKENTV) {
      this.transition.active = false;
    }
    return this.era;
  }

  startTransition(fromEra = THEME_ERAS.MSPAINT, toEra = THEME_ERAS.BROKENTV, { durationTicks = 45 } = {}) {
    this.transition = {
      active: true,
      fromEra: sanitizeEra(fromEra),
      toEra: sanitizeEra(toEra),
      ticks: 0,
      durationTicks: Math.max(1, Math.round(Number(durationTicks) || 45)),
    };
    return this.transition;
  }

  setTvOsd({ channel = 'CH-01', subtitle = 'AV-1', danger = false, hidden = false } = {}) {
    this.tvOsd = {
      channel: String(channel || 'CH-01'),
      subtitle: String(subtitle || ''),
      danger: Boolean(danger),
      hidden: Boolean(hidden),
    };
  }

  update(dt = 1 / 60) {
    const step = Math.max(1, Math.round((Number(dt) || 1 / 60) * 60));
    this.animTicks += step;
    if (this.transition?.active) {
      this.transition.ticks += step;
      if (this.transition.ticks >= this.transition.durationTicks) {
        this.transition.ticks = this.transition.durationTicks;
        this.transition.active = false;
      }
    }
  }

  getEra() {
    return this.era;
  }

  setDetailLevel(level = 1) {
    const n = Number(level);
    this.detailLevel = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
    return this.detailLevel;
  }

  getDetailLevel() {
    return this.detailLevel;
  }

  isWireframe() {
    return this.era === THEME_ERAS.WIREFRAME;
  }

  isMsPaint() {
    return this.era === THEME_ERAS.MSPAINT;
  }

  isBrokenTv() {
    return this.era === THEME_ERAS.BROKENTV;
  }

  isTransitioning() {
    return Boolean(this.transition?.active);
  }

  getPalette() {
    return ERA_PALETTES[this.era] || ERA_PALETTES[THEME_ERAS.PAPER];
  }

  getState() {
    return {
      era: this.era,
      detailLevel: this.detailLevel,
      palette: this.getPalette(),
      transitionActive: Boolean(this.transition?.active),
      transitionTicks: this.transition?.ticks || 0,
      tvOsd: { ...this.tvOsd },
    };
  }

  drawBackdrop(ctx, { width = 960, height = 540 } = {}) {
    if (this.era !== THEME_ERAS.BROKENTV) return;

    ctx.save();
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, width, height);

    // Subtle vintage CRT phosphor vignette bands along frame edges (zero ctx.filter)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(0, 0, width, 10);
    ctx.fillRect(0, height - 10, width, 10);
    ctx.fillRect(0, 0, 12, height);
    ctx.fillRect(width - 12, 0, 12, height);

    // Crisp horizontal phosphor scanlines every 4px
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 1);
    }

    // Deterministic static snow flecks (pre-seeded table shifted deterministically by tick)
    const phase = Math.floor(this.animTicks / 2);
    const rollY = (this.animTicks * 11) % height;
    ctx.fillStyle = 'rgba(34, 255, 102, 0.035)';
    ctx.fillRect(0, rollY, width, 14);

    for (let i = 0; i < STATIC_SNOW_FLECKS.length; i++) {
      const f = STATIC_SNOW_FLECKS[i];
      const fx = (f.x + phase * (17 + (i % 7))) % (width - f.w);
      const fy = (f.y + phase * (13 + (i % 5))) % (height - f.h);
      ctx.fillStyle =
        i % 9 === 0
          ? `rgba(34, 255, 102, ${(f.alpha * 1.15).toFixed(2)})`
          : `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
      ctx.fillRect(fx, fy, f.w, f.h);
    }

    ctx.restore();
  }

  drawTvOsd(ctx, { width = 960, label, subtitle, danger, badge = 'AV-1' } = {}) {
    const ch = label || this.tvOsd.channel || 'CH-01';
    const sub = subtitle !== undefined ? subtitle : this.tvOsd.subtitle || '';
    const isDanger = danger !== undefined ? Boolean(danger) : Boolean(this.tvOsd.danger);
    const hasSub = Boolean(sub);

    // Safe upper-right canvas margin cleanly below HUD controls on desktop & mobile landscape
    const boxW = hasSub ? 206 : 122;
    const boxH = hasSub ? 40 : 28;
    const bx = Math.round(width - boxW - 18);
    const by = 66;

    ctx.save();
    ctx.fillStyle = 'rgba(11, 61, 26, 0.84)';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = '#22FF66';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, boxW, boxH);

    // Corner phosphor tick accent
    ctx.fillStyle = '#22FF66';
    ctx.font = '900 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(ch, bx + 10, by + 6);

    if (badge) {
      ctx.font = '800 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#99FFBB';
      ctx.fillText(badge, bx + boxW - 10, by + 7);
    }

    if (hasSub) {
      ctx.font = '800 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = isDanger && this.animTicks % 24 < 12 ? '#FF5C77' : '#22FF66';
      ctx.fillText(sub, bx + 10, by + 23);
    }
    ctx.restore();
  }

  drawTransitionOverlay(ctx, { width = 960, height = 540 } = {}) {
    if (!this.transition?.active) return;

    const t = this.transition.ticks;
    const dur = this.transition.durationTicks || 45;
    ctx.save();

    if (t < 11) {
      // Phase 1 (0..10 ticks): CRT power-collapse horizontal white beam flash
      const p = t / 10;
      const jawH = Math.round(height * 0.48 * Math.min(1, p * 1.15));
      ctx.fillStyle = 'rgba(12, 14, 18, 0.88)';
      ctx.fillRect(0, 0, width, jawH);
      ctx.fillRect(0, height - jawH, width, jawH);

      const beamH = Math.max(3, Math.round(28 * (1 - p * 0.82)));
      const midY = Math.round(height * 0.5);
      ctx.fillStyle = 'rgba(34, 255, 102, 0.45)';
      ctx.fillRect(0, midY - beamH, width, beamH * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, midY - Math.round(beamH * 0.5), width, beamH);
      if (t >= 6) {
        const dotW = Math.max(24, Math.round(width * (1 - (t - 6) * 0.18)));
        ctx.fillRect(Math.round((width - dotW) * 0.5), midY - 2, dotW, 4);
      }
    } else if (t < 32) {
      // Phase 2 (11..31 ticks): Deterministic monochrome TV static snow burst
      const local = t - 11;
      const p = local / 21;
      const veilAlpha = (0.58 - p * 0.24).toFixed(2);
      ctx.fillStyle = `rgba(17, 19, 24, ${veilAlpha})`;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < TRANSITION_NOISE_BARS.length; i++) {
        const b = TRANSITION_NOISE_BARS[i];
        const bx = (b.x + local * (71 + (i % 9) * 13)) % (width - b.w);
        const by = (b.y + local * (43 + (i % 7) * 11)) % (height - b.h);
        if (b.tone === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        } else if (b.tone === 1) {
          ctx.fillStyle = 'rgba(180, 192, 206, 0.42)';
        } else {
          ctx.fillStyle = 'rgba(34, 255, 102, 0.34)';
        }
        ctx.fillRect(bx, by, b.w, b.h);
      }

      // Sync roll stripe + crisp green AV-1 flash badge
      const bandY = (local * 39) % height;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.fillRect(0, bandY, width, 16);
      this.drawTvOsd(ctx, { width, label: 'AV-1', subtitle: 'SIGNAL LOCK...', danger: false, badge: 'CRT' });
    } else {
      // Phase 3 (32..44 ticks): RGB horizontal sync lock snapping into Broken TV Static
      const local = t - 32;
      const rem = Math.max(0, 1 - local / Math.max(1, dur - 32));
      const shift = Math.round(28 * rem);
      const bandAlpha = (0.36 * rem).toFixed(2);
      for (let sy = 20; sy < height; sy += 64) {
        const dir = ((sy / 64 + local) % 2 === 0 ? 1 : -1) * shift;
        ctx.fillStyle = `rgba(0, 255, 255, ${bandAlpha})`;
        ctx.fillRect(Math.max(0, dir), sy, width - Math.abs(dir), 12);
        ctx.fillStyle = `rgba(255, 46, 76, ${bandAlpha})`;
        ctx.fillRect(Math.max(0, -dir), sy + 14, width - Math.abs(dir), 10);
      }
      ctx.fillStyle = 'rgba(34, 255, 102, 0.14)';
      const scanY = Math.round(((local / 13) * height) % height);
      ctx.fillRect(0, scanY, width, 18);
      this.drawTvOsd(ctx, { width, label: 'AV-1', subtitle: 'SYNC LOCKED', danger: false, badge: 'CH-01' });
    }

    ctx.restore();
  }

  drawScreenOverlay(ctx, { width = 960, height = 540, showOsd = true } = {}) {
    if (this.transition?.active) {
      this.drawTransitionOverlay(ctx, { width, height });
      return;
    }
    if (this.era === THEME_ERAS.BROKENTV && showOsd && !this.tvOsd.hidden) {
      this.drawTvOsd(ctx, { width });
    }
  }
}

export const themeDirector = new ThemeDirector();
