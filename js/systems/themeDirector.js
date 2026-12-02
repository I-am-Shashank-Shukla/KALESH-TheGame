export const THEME_ERAS = Object.freeze({
  PAPER: 'paper',
  WIREFRAME: 'wireframe',
  MSPAINT: 'mspaint',
});

const ALLOWED_ERAS = new Set(Object.values(THEME_ERAS));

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
  }

  setEra(eraId, options = {}) {
    this.era = sanitizeEra(eraId);
    this.options = options && typeof options === 'object' ? { ...options } : {};
    return this.era;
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

  getPalette() {
    return ERA_PALETTES[this.era] || ERA_PALETTES[THEME_ERAS.PAPER];
  }

  getState() {
    return {
      era: this.era,
      detailLevel: this.detailLevel,
      palette: this.getPalette(),
    };
  }
}

export const themeDirector = new ThemeDirector();
