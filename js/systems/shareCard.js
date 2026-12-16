/**
 * 1-Tap Viral "KALESH Diagnostic Lab · Official BP Medical Report" Share Card Generator.
 * Pure client-side 1080x1350 offscreen Canvas renderer (allocated ONLY on demand,
 * zero ctx.filter, zero Math.random(), zero level-loop allocations).
 */
import { i18n } from './i18n.js';
import { platformAdapter } from './platformAdapter.js';

export const BP_CARD_WIDTH = 1080;
export const BP_CARD_HEIGHT = 1350;

const PAPER_BG = '#F2EEE4';
const CARD_WHITE = '#FFFDF8';
const INK = '#111111';
const VERMILION = '#F04438';
const AMBER = '#FFD60A';
const EMERALD = '#10B981';
const CYAN_HERO = '#38BDF8';
const MUTED_INK = '#5C584F';

export function computeMedicalDiagnosis(totalDeaths = 0) {
  const deaths = Math.max(0, Math.floor(Number(totalDeaths) || 0));
  if (deaths < 5) {
    return Object.freeze({
      bpReading: '120/80 · NORMAL',
      diagnosis: 'LEGENDARY SURVIVOR',
      accentColor: EMERALD,
      note: 'Zero panic detected. Doctors suspect cheats.',
    });
  }
  if (deaths < 15) {
    return Object.freeze({
      bpReading: '156/100 · ELEVATED',
      diagnosis: 'TRUST ISSUES DETECTED',
      accentColor: AMBER,
      note: 'Mild spike trauma. Side effects include screaming at floors.',
    });
  }
  if (deaths < 30) {
    return Object.freeze({
      bpReading: '198/130 · HIGH ALERT',
      diagnosis: 'TRUST ISSUES DETECTED',
      accentColor: VERMILION,
      note: 'Screen-tapping aggression rising rapidly. Avoid green doors.',
    });
  }
  return Object.freeze({
    bpReading: '240/160 · CRITICAL',
    diagnosis: 'CERTIFIED RAGE QUITTER',
    accentColor: VERMILION,
    note: 'Emergency Tea prescribed immediately.',
  });
}

function drawPaperGrid(ctx, w, h) {
  ctx.fillStyle = PAPER_BG;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(17, 17, 17, 0.065)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 36; x < w; x += 36) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 36; y < h; y += 36) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

function drawAngryGudduPortrait(ctx, cx, cy, size = 148) {
  ctx.save();
  const half = size * 0.5;
  const x = cx - half;
  const y = cy - half;

  // Hard offset shadow
  ctx.fillStyle = INK;
  ctx.fillRect(x + 8, y + 8, size, size);

  // Cyan hero body
  ctx.fillStyle = CYAN_HERO;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.strokeRect(x, y, size, size);

  // Left & Right White Eyes
  const eyeR = size * 0.145;
  const eyeY = cy - size * 0.06;
  const leftEyeX = cx - size * 0.21;
  const rightEyeX = cx + size * 0.21;

  for (const ex of [leftEyeX, rightEyeX]) {
    ctx.fillStyle = CARD_WHITE;
    ctx.beginPath();
    ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(ex + 2, eyeY + 1, eyeR * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Heavy angry eyebrows
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(leftEyeX - eyeR * 1.1, eyeY - eyeR * 1.45);
  ctx.lineTo(leftEyeX + eyeR * 0.9, eyeY - eyeR * 0.72);
  ctx.moveTo(rightEyeX + eyeR * 1.1, eyeY - eyeR * 1.45);
  ctx.lineTo(rightEyeX - eyeR * 0.9, eyeY - eyeR * 0.72);
  ctx.stroke();

  // Gritting/frustrated zig-zag mouth
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.22, cy + size * 0.22);
  ctx.lineTo(cx - size * 0.07, cy + size * 0.17);
  ctx.lineTo(cx + size * 0.07, cy + size * 0.23);
  ctx.lineTo(cx + size * 0.22, cy + size * 0.17);
  ctx.stroke();

  ctx.restore();
}

function drawDeterministicEcgStrip(ctx, x, y, w, h, deaths) {
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);

  // Subtle green clinical grid lines
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let gx = x + 36; gx < x + w; gx += 36) {
    ctx.moveTo(gx, y + 4);
    ctx.lineTo(gx, y + h - 4);
  }
  ctx.moveTo(x + 4, y + h * 0.5);
  ctx.lineTo(x + w - 4, y + h * 0.5);
  ctx.stroke();

  const spikeAmp = Math.min(h * 0.42, 18 + Math.min(35, deaths) * 0.9);
  const cy = y + h * 0.54;
  ctx.strokeStyle = deaths >= 15 ? VERMILION : EMERALD;
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  const beats = 6;
  const segW = (w - 40) / beats;
  ctx.moveTo(x + 20, cy);
  for (let b = 0; b < beats; b++) {
    const bx = x + 20 + b * segW;
    ctx.lineTo(bx + segW * 0.24, cy);
    ctx.lineTo(bx + segW * 0.34, cy - spikeAmp * 0.35);
    ctx.lineTo(bx + segW * 0.42, cy + spikeAmp * 0.4);
    ctx.lineTo(bx + segW * 0.52, cy - spikeAmp);
    ctx.lineTo(bx + segW * 0.62, cy + spikeAmp * 0.62);
    ctx.lineTo(bx + segW * 0.72, cy - spikeAmp * 0.18);
    ctx.lineTo(bx + segW * 0.85, cy);
  }
  ctx.lineTo(x + w - 20, cy);
  ctx.stroke();
  ctx.restore();
}

export class ShareCardGenerator {
  renderToCanvas({
    levelCode = 'LVL 05',
    levelName = 'ROBOT',
    chapterLabel = 'CHAPTER 1',
    clearedCount = 5,
    totalLevels = (typeof window !== 'undefined' && window.__engine?.levelManager?.levels?.length) || 31,
    totalDeaths = 12,
    rankTitle = 'THODA DIMAAG HAI',
  } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = BP_CARD_WIDTH;
    canvas.height = BP_CARD_HEIGHT;
    const ctx = canvas.getContext('2d');

    drawPaperGrid(ctx, BP_CARD_WIDTH, BP_CARD_HEIGHT);

    const cardX = 56;
    const cardY = 54;
    const cardW = BP_CARD_WIDTH - 112;
    const cardH = BP_CARD_HEIGHT - 108;

    // Hard Paper-Ink outer shadow + sheet
    ctx.fillStyle = INK;
    ctx.fillRect(cardX + 16, cardY + 16, cardW, cardH);

    ctx.fillStyle = CARD_WHITE;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    // Top Lab Header Banner
    const hdrX = cardX + 28;
    const hdrY = cardY + 28;
    const hdrW = cardW - 56;
    const hdrH = 122;

    ctx.fillStyle = INK;
    ctx.fillRect(hdrX, hdrY, hdrW, hdrH);
    ctx.fillStyle = AMBER;
    ctx.fillRect(hdrX, hdrY, hdrW, 10);

    ctx.fillStyle = AMBER;
    ctx.font = '800 30px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KALESH DIAGNOSTIC LAB', BP_CARD_WIDTH * 0.5, hdrY + 48);

    ctx.fillStyle = CARD_WHITE;
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.fillText('OFFICIAL BP REPORT · CASE #KA-420', BP_CARD_WIDTH * 0.5, hdrY + 90);

    // Patient Profile Section (Angry Guddu Portrait + Patient Bio)
    const bioTop = hdrY + hdrH + 40;
    drawAngryGudduPortrait(ctx, cardX + 128, bioTop + 82, 162);

    const metaX = cardX + 244;
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED_INK;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.fillText('PATIENT SPECIMEN', metaX, bioTop + 18);

    ctx.fillStyle = INK;
    ctx.font = '800 36px "Space Grotesk", sans-serif';
    ctx.fillText('GUDDU (VOLUNTARY VICTIM)', metaX, bioTop + 56);

    ctx.fillStyle = VERMILION;
    ctx.font = '800 22px "JetBrains Mono", monospace';
    ctx.fillText(`RANK: ${String(rankTitle).slice(0, 26)}`, metaX, bioTop + 98);

    ctx.fillStyle = INK;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(
      `STAGE: ${levelCode} · ${String(levelName).slice(0, 18)} (${chapterLabel})`,
      metaX,
      bioTop + 136
    );

    // Dashed Divider
    const divY = bioTop + 196;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(hdrX, divY);
    ctx.lineTo(cardX + cardW - 28, divY);
    ctx.stroke();
    ctx.restore();

    // Vitals Grid Boxes
    const diag = computeMedicalDiagnosis(totalDeaths);
    const vitalsY = divY + 34;
    const boxGap = 24;
    const boxW = (hdrW - boxGap) * 0.5;
    const boxH = 148;

    const drawVitalBox = (bx, by, label, value, valueColor, fillBg = CARD_WHITE) => {
      ctx.fillStyle = INK;
      ctx.fillRect(bx + 6, by + 6, boxW, boxH);
      ctx.fillStyle = fillBg;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.textAlign = 'left';
      ctx.fillStyle = MUTED_INK;
      ctx.font = '800 18px "JetBrains Mono", monospace';
      ctx.fillText(label, bx + 20, by + 38);

      ctx.fillStyle = valueColor;
      ctx.font = '800 42px "Space Grotesk", sans-serif';
      ctx.fillText(String(value).slice(0, 20), bx + 20, by + 98);
    };

    drawVitalBox(hdrX, vitalsY, 'TOTAL DEATHS SUFFERED', `${Math.max(0, totalDeaths)}`, VERMILION, '#FFF3CD');
    drawVitalBox(
      hdrX + boxW + boxGap,
      vitalsY,
      'CHAMBERS SURVIVED',
      `${clearedCount} / ${totalLevels}`,
      INK,
      CARD_WHITE
    );

    // Giant Full-Width Blood Pressure Monitor Strip + Live ECG Waveform
    const bpY = vitalsY + boxH + 26;
    ctx.fillStyle = INK;
    ctx.fillRect(hdrX + 8, bpY + 8, hdrW, 132);
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(hdrX, bpY, hdrW, 132);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.strokeRect(hdrX, bpY, hdrW, 132);

    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED_INK;
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.fillText('MEASURED BLOOD PRESSURE', hdrX + 24, bpY + 38);

    ctx.fillStyle = diag.accentColor === EMERALD ? '#065F46' : VERMILION;
    ctx.font = '800 50px "Space Grotesk", sans-serif';
    ctx.fillText(diag.bpReading, hdrX + 24, bpY + 94);

    // ECG Strip cleanly underneath BP Box
    const ecgY = bpY + 154;
    drawDeterministicEcgStrip(ctx, hdrX, ecgY, hdrW, 118, totalDeaths);

    // Diagonal Rubber DIAGNOSIS Stamp
    const stampY = ecgY + 186;
    ctx.save();
    ctx.translate(BP_CARD_WIDTH * 0.5, stampY);
    ctx.rotate(-0.045);

    const stampW = 760;
    const stampH = 98;
    ctx.fillStyle = diag.accentColor === EMERALD ? '#ECFDF5' : '#FEE2E2';
    ctx.fillRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
    ctx.strokeStyle = diag.accentColor === EMERALD ? EMERALD : VERMILION;
    ctx.lineWidth = 7;
    ctx.strokeRect(-stampW * 0.5, -stampH * 0.5, stampW, stampH);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-stampW * 0.5 + 10, -stampH * 0.5 + 10, stampW - 20, stampH - 20);

    ctx.fillStyle = diag.accentColor === EMERALD ? '#065F46' : '#B91C1C';
    ctx.font = '800 42px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(diag.diagnosis, 0, 2);
    ctx.restore();

    // Doctor's Deadpan Note
    ctx.textAlign = 'center';
    ctx.fillStyle = MUTED_INK;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(
      diag.note || i18n.pick('Emergency Tea prescribed immediately.', 'Emergency Garam Chai prescribed immediately.'),
      BP_CARD_WIDTH * 0.5,
      stampY + 86
    );

    // Footer CTA Strip (outbound URL hidden automatically on portal builds)
    const hideExternalUrl = Boolean(platformAdapter.isPortalRestricted?.());
    const footH = 96;
    const footY = cardY + cardH - footH - 24;
    ctx.fillStyle = AMBER;
    ctx.fillRect(hdrX, footY, hdrW, footH);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.strokeRect(hdrX, footY, hdrW, footH);

    ctx.fillStyle = INK;
    ctx.font = '800 30px "Space Grotesk", sans-serif';
    ctx.fillText(
      hideExternalUrl
        ? 'OFFICIAL DIAGNOSTIC REPORT · KALESH'
        : 'PLAY FREE: kalesh-thegame.pages.dev',
      BP_CARD_WIDTH * 0.5,
      footY + 36
    );
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.fillText(
      hideExternalUrl
        ? i18n.pick('CHECK YOUR BLOOD PRESSURE TOO', 'APNA BP BHI CHECK KARO')
        : i18n.pick('CHALLENGE A FRIEND · CHECK THEIR BP TOO', 'CHALLENGE A FRIEND · UNKA BHI BP CHECK KARO'),
      BP_CARD_WIDTH * 0.5,
      footY + 72
    );

    return canvas;
  }

  async shareReport(reportData = {}, { telemetry = null, onNotify = null } = {}) {
    const canvas = this.renderToCanvas(reportData);
    const diag = computeMedicalDiagnosis(reportData.totalDeaths || 0);
    const hideUrl = Boolean(platformAdapter.isPortalRestricted?.());
    const deathsVal = reportData.totalDeaths || 0;
    const baseText = i18n.pick(
      `My KALESH BP Report: ${diag.bpReading} (${diag.diagnosis}) 💀 ${deathsVal} deaths!`,
      `Mera KALESH BP Report aaya: ${diag.bpReading} (${diag.diagnosis}) 💀 ${deathsVal} deaths!`
    );
    const shareText = hideUrl
      ? baseText
      : `${baseText} ${i18n.pick('Check yours:', 'Tu check kar:')} https://kalesh-thegame.pages.dev`;

    telemetry?.recordShare?.(reportData.levelSlug || null);

    let blob = null;
    try {
      blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    } catch {
      blob = null;
    }

    if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([blob], 'kalesh-bp-report.png', { type: 'image/png' });
        const payload = {
          title: 'KALESH · Official BP Report',
          text: shareText,
          files: [file],
        };
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share(payload);
          onNotify?.(i18n.t('toast_bp_shared'), 'whatsapp_ping');
          return { method: 'web_share_file', canvas };
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { method: 'cancelled', canvas };
        }
      }
    }

    // Clean automatic PNG download fallback (desktop / in-app WebViews without file share)
    try {
      const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kalesh-bp-report.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (blob) {
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch {
      // Ignore download denial in restricted headless sandboxes
    }

    onNotify?.(i18n.t('toast_bp_saved'), 'whatsapp_ping');
    return { method: 'download', canvas };
  }
}

export const shareCard = new ShareCardGenerator();
