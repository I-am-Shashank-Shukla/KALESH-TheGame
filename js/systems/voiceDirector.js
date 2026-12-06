const MOOD_STYLES = Object.freeze({
  calm: Object.freeze({
    accent: '#22FF66',
    accentSoft: '#99FFBB',
    badgeBg: '#0B3D1A',
    panelTint: 'rgba(14, 17, 22, 0.94)',
    energy: 0.72,
    speed: 1.0,
  }),
  urgent: Object.freeze({
    accent: '#FACC15',
    accentSoft: '#FEF08A',
    badgeBg: '#3D2E06',
    panelTint: 'rgba(18, 16, 12, 0.95)',
    energy: 1.0,
    speed: 1.55,
  }),
  mock: Object.freeze({
    accent: '#FF4D5A',
    accentSoft: '#FCA5A5',
    badgeBg: '#450A14',
    panelTint: 'rgba(20, 12, 15, 0.95)',
    energy: 0.9,
    speed: 1.25,
  }),
  salty: Object.freeze({
    accent: '#FF4D5A',
    accentSoft: '#FDBA74',
    badgeBg: '#45120A',
    panelTint: 'rgba(20, 13, 12, 0.95)',
    energy: 0.85,
    speed: 1.15,
  }),
  roommate: Object.freeze({
    accent: '#22FF66',
    accentSoft: '#A7F3D0',
    badgeBg: '#0F291A',
    panelTint: 'rgba(14, 17, 22, 0.94)',
    energy: 0.68,
    speed: 0.92,
  }),
  petty: Object.freeze({
    accent: '#FF4D5A',
    accentSoft: '#FCA5A5',
    badgeBg: '#450A14',
    panelTint: 'rgba(20, 12, 15, 0.95)',
    energy: 0.92,
    speed: 1.32,
  }),
  ai_expert: Object.freeze({
    accent: '#FACC15',
    accentSoft: '#FDE68A',
    badgeBg: '#2F2706',
    panelTint: 'rgba(18, 16, 12, 0.95)',
    energy: 0.88,
    speed: 1.45,
  }),
  hater: Object.freeze({
    accent: '#FB7185',
    accentSoft: '#FDBA74',
    badgeBg: '#3D1014',
    panelTint: 'rgba(20, 13, 14, 0.95)',
    energy: 0.86,
    speed: 1.12,
  }),
});

const BAR_COUNT = 7;

export class VoiceDirector {
  constructor({ audio = null } = {}) {
    this._audio = audio;
    this._activeKey = '';
    this._subtitle = '';
    this._ticksLeft = 0;
    this._totalTicks = 0;
    this._mood = 'calm';
    this._phase = 0;
  }

  setAudio(audioManager) {
    this._audio = audioManager || null;
  }

  get active() {
    return this._ticksLeft > 0;
  }

  get phase() {
    return this._phase;
  }

  speak(voiceKey, subtitleText, durationTicks = 150, mood = 'calm') {
    const cleanMood = Object.prototype.hasOwnProperty.call(MOOD_STYLES, mood) ? mood : 'calm';
    const ticks = Math.max(1, Math.round(Number(durationTicks) || 150));

    this._activeKey = String(voiceKey || '');
    this._subtitle = String(subtitleText || '');
    this._ticksLeft = ticks;
    this._totalTicks = ticks;
    this._mood = cleanMood;
    this._phase = 0;

    if (this._audio) {
      if (typeof this._audio.playVoice === 'function') {
        this._audio.playVoice(this._activeKey);
      } else {
        this._audio.stopVoice?.();
      }
    }
  }

  update(dt = 1 / 60) {
    if (this._ticksLeft <= 0) return;

    let stepTicks = 1;
    if (typeof dt === 'number' && Number.isFinite(dt)) {
      stepTicks = dt <= 0 ? 0 : Math.max(1, Math.round(dt * 60));
    }
    if (stepTicks <= 0) return;

    this._ticksLeft = Math.max(0, this._ticksLeft - stepTicks);
    this._phase += stepTicks * 0.24;

    if (this._ticksLeft === 0) {
      this._activeKey = '';
      this._subtitle = '';
      this._totalTicks = 0;
    }
  }

  stop() {
    this._ticksLeft = 0;
    this._totalTicks = 0;
    this._activeKey = '';
    this._subtitle = '';
    this._mood = 'calm';
    this._phase = 0;
    this._audio?.stopVoice?.();
  }

  reset() {
    this.stop();
  }

  getState() {
    return {
      active: this._ticksLeft > 0,
      key: this._activeKey,
      subtitle: this._subtitle,
      ticksLeft: this._ticksLeft,
      mood: this._mood,
    };
  }

  draw(ctx, width = 960, height = 540) {
    if (!ctx || this._ticksLeft <= 0) return;
    void height;

    const style = MOOD_STYLES[this._mood] || MOOD_STYLES.calm;
    const exitAlpha = Math.min(1, this._ticksLeft / 8);
    const alpha = Math.max(0.05, Math.min(1, exitAlpha));

    const py = 68;
    const ph = 42;
    const badgeW = 164;
    const minPanelX = 132;
    const maxPanelRight = width - 146;
    const maxPanelW = Math.max(320, maxPanelRight - minPanelX);
    const subtitle = this._subtitle;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Measure subtitle dynamically at 16px, shrinking slightly if an unusually long line is queued
    let fontSize = 16;
    ctx.font = `700 ${fontSize}px "JetBrains Mono", "Space Grotesk", sans-serif`;
    let textW = ctx.measureText(subtitle).width;
    const desiredW = badgeW + textW + 34;
    if (desiredW > maxPanelW) {
      fontSize = 14;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", "Space Grotesk", sans-serif`;
      textW = ctx.measureText(subtitle).width;
    }

    const panelW = Math.min(maxPanelW, Math.max(340, Math.ceil(badgeW + textW + 34)));
    let panelX = Math.round(width * 0.5 - panelW * 0.5);
    if (panelX < minPanelX) panelX = minPanelX;
    if (panelX + panelW > maxPanelRight) panelX = maxPanelRight - panelW;

    // Hard Paper-Ink offset shadow
    ctx.fillStyle = '#111111';
    ctx.fillRect(panelX + 4, py + 4, panelW, ph);

    // Main CRT dark broadcast strip
    ctx.fillStyle = style.panelTint;
    ctx.fillRect(panelX, py, panelW, ph);

    // Outer ink frame + inner CRT accent border
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(panelX, py, panelW, ph);

    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(panelX + 2, py + 2, panelW - 4, ph - 4);

    // Colored left accent rail
    ctx.fillStyle = style.accent;
    ctx.fillRect(panelX + 2, py + 2, 5, ph - 4);

    // Left Narrator badge block
    ctx.fillStyle = style.badgeBg;
    ctx.fillRect(panelX + 7, py + 4, badgeW - 9, ph - 8);

    ctx.fillStyle = style.accentSoft;
    ctx.font = '900 11.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎙️ NARRATOR', panelX + 13, py + ph * 0.5 + 0.5);

    // Deterministic 7-bar audio equalizer waveform (zero Math.random, zero ctx.filter)
    const eqX = panelX + 122;
    const eqCenterY = py + ph * 0.5;
    const phaseScaled = this._phase * style.speed;
    for (let i = 0; i < BAR_COUNT; i++) {
      const waveA = Math.sin(phaseScaled * 1.15 + i * 0.92);
      const waveB = Math.cos(phaseScaled * 0.68 - i * 1.27);
      const rawNorm = 0.5 + 0.34 * waveA + 0.16 * waveB;
      const barH = Math.max(4, Math.round((4 + rawNorm * 18) * style.energy));
      const bx = eqX + i * 5;
      const by = Math.round(eqCenterY - barH * 0.5);
      ctx.fillStyle = i % 2 === 0 ? style.accent : style.accentSoft;
      ctx.fillRect(bx, by, 3, barH);
    }

    // Crisp vertical divider
    ctx.fillStyle = style.accent;
    ctx.fillRect(panelX + badgeW, py + 7, 1.5, ph - 14);

    // Crisp Hinglish subtitle text
    const textX = panelX + badgeW + 14;
    const textY = py + ph * 0.5 + 0.5;
    ctx.font = `700 ${fontSize}px "JetBrains Mono", "Space Grotesk", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#090B0E';
    ctx.fillText(subtitle, textX + 1.5, textY + 1.5);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(subtitle, textX, textY);

    ctx.restore();
  }
}

export const voiceDirector = new VoiceDirector();
export default voiceDirector;
