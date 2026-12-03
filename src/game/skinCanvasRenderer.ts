import type {
  GameSkinPack,
  SkinAmbientEffect,
  SkinBackdropMode,
  SkinSectionIntensity,
} from './skinEngine';

export interface ResolvedDynamicSkinFrame {
  enabled: boolean;
  trackOpacity: number;
  tileOpacity: number;
  bgColorA: string;
  bgColorB: string;
  accentColor: string;
  backdropMode: SkinBackdropMode;
  ambientEffect: SkinAmbientEffect;
  pulseIntensity: number;
  beatFlashAlpha: number;
  scanlineBoost: number;
}

export function resolveDynamicSkinFrame(
  skin: GameSkinPack,
  timeSec: number,
  durationSec: number,
  activeIntensity: SkinSectionIntensity = 'groove',
  beatPulse = 0,
): ResolvedDynamicSkinFrame {
  const dyn = skin.dynamicEffects;
  if (!dyn || !dyn.enabled) {
    return {
      enabled: false,
      trackOpacity: 1,
      tileOpacity: 1,
      bgColorA: skin.ui.canvasBaseColor,
      bgColorB: skin.canvas.judgmentGlowColor,
      accentColor: skin.ui.accentHex,
      backdropMode: skin.ui.backdropMode,
      ambientEffect: skin.canvas.ambientEffect,
      pulseIntensity: 0,
      beatFlashAlpha: 0,
      scanlineBoost: 0,
    };
  }

  const ratio = durationSec > 0 ? Math.max(0, Math.min(1, (timeSec % Math.max(1, durationSec)) / Math.max(1, durationSec))) : 0;
  let matched = dyn.sections.find(
    (s) =>
      typeof s.startRatio === 'number' &&
      typeof s.endRatio === 'number' &&
      ratio >= s.startRatio &&
      ratio <= s.endRatio,
  );
  if (!matched) {
    matched = dyn.sections.find((s) => s.intensity === activeIntensity) ?? dyn.sections[0];
  }

  const wave = 0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2 * dyn.opacityPulse.speedHz);
  const beatBoost = dyn.opacityPulse.beatReactive ? beatPulse * 0.14 : 0;

  const baseTrackOpacity = matched?.trackOpacity ?? dyn.opacityPulse.trackMax;
  const trackMin = dyn.opacityPulse.trackMin;
  const trackMax = dyn.opacityPulse.trackMax;
  const pulsedTrack = trackMin + (trackMax - trackMin) * wave;
  const trackOpacity = Math.max(
    0.35,
    Math.min(1, baseTrackOpacity * 0.55 + pulsedTrack * 0.45 + beatBoost * 0.5),
  );

  const baseTileOpacity = matched?.tileOpacity ?? dyn.opacityPulse.tileMax;
  const tileMin = dyn.opacityPulse.tileMin;
  const tileMax = dyn.opacityPulse.tileMax;
  const pulsedTile = tileMin + (tileMax - tileMin) * wave;
  const tileOpacity = Math.max(
    0.55,
    Math.min(1, baseTileOpacity * 0.6 + pulsedTile * 0.4 + beatBoost),
  );

  const pulseIntensity = matched?.pulseIntensity ?? 0.6;
  const beatFlashAlpha = Math.max(
    0,
    Math.min(0.45, beatPulse * dyn.backgroundMotion.beatFlashStrength * Math.max(0.4, pulseIntensity)),
  );

  return {
    enabled: true,
    trackOpacity,
    tileOpacity,
    bgColorA: matched?.bgColorA ?? dyn.backgroundMotion.palette[0],
    bgColorB: matched?.bgColorB ?? dyn.backgroundMotion.palette[1],
    accentColor: matched?.accentOverride ?? skin.ui.accentHex,
    backdropMode:
      matched?.backdropModeOverride ??
      (skin.ui.backdropMode === 'image' ? 'procedural-waves' : skin.ui.backdropMode),
    ambientEffect: matched?.ambientOverride ?? skin.canvas.ambientEffect,
    pulseIntensity,
    beatFlashAlpha,
    scanlineBoost: matched?.scanlineBoost ?? 0,
  };
}

export interface TrackRect {
  x: number;
  y: number;
  w: number;
  h: number;
  judgeY: number;
}

export interface AmbientMote {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

/**
 * Renders procedural stage backdrops when skin.ui.backdropMode !== 'image'.
 */
export function drawProceduralBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  skin: GameSkinPack,
  timeSec: number,
  beatPulse: number,
  dynFrame?: ResolvedDynamicSkinFrame,
): void {
  const mode = dynFrame?.enabled ? dynFrame.backdropMode : skin.ui.backdropMode;
  if (mode === 'image' && !dynFrame?.enabled) return;

  ctx.save();
  ctx.fillStyle = dynFrame?.enabled ? dynFrame.bgColorA : skin.ui.canvasBaseColor;
  ctx.fillRect(0, 0, w, h);

  // Dynamic segmented animated backdrop overlay (aurora-shift / hue-cycle / pulse-gradient / warp-grid)
  if (dynFrame?.enabled && skin.dynamicEffects?.backgroundMotion.mode !== 'none') {
    const motion = skin.dynamicEffects!.backgroundMotion;
    const speed = motion.speed;
    const shift = 0.5 + 0.5 * Math.sin(timeSec * speed * 1.4);
    const shift2 = 0.5 + 0.5 * Math.cos(timeSec * speed * 0.9);
    if (motion.mode === 'aurora-shift') {
      const grad = ctx.createLinearGradient(
        w * (0.1 + shift * 0.5),
        0,
        w * (0.9 - shift2 * 0.4),
        h,
      );
      grad.addColorStop(0, dynFrame.bgColorA);
      grad.addColorStop(0.52, dynFrame.bgColorB);
      grad.addColorStop(1, motion.palette[2]);
      ctx.globalAlpha = 0.62 + beatPulse * 0.16;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (motion.mode === 'hue-cycle') {
      const grad = ctx.createRadialGradient(
        w * (0.35 + shift * 0.3),
        h * (0.25 + shift2 * 0.35),
        20,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.85,
      );
      grad.addColorStop(0, motion.palette[Math.floor(timeSec * speed) % 3]);
      grad.addColorStop(0.55, dynFrame.bgColorB);
      grad.addColorStop(1, dynFrame.bgColorA);
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (motion.mode === 'pulse-gradient') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, dynFrame.bgColorA);
      grad.addColorStop(0.4 + shift * 0.25, dynFrame.bgColorB);
      grad.addColorStop(1, motion.palette[2]);
      ctx.globalAlpha = 0.58 + beatPulse * 0.2;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (motion.mode === 'warp-grid') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, dynFrame.bgColorA);
      grad.addColorStop(1, dynFrame.bgColorB);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }

  if (mode === 'procedural-pixel-sky') {
    // 8-bit stepped night-sky bands
    const bands = 6;
    const bandH = Math.ceil((h * 0.65) / bands);
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, i * bandH, w, bandH);
    }
    // Chunky pixel moon
    const moonSize = Math.max(36, Math.round(Math.min(w, h) * 0.08));
    const mx = Math.round(w * 0.78);
    const my = Math.round(h * 0.16);
    ctx.fillStyle = skin.ui.accentHex;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(mx, my, moonSize, moonSize);
    ctx.fillStyle = skin.ui.canvasBaseColor;
    ctx.fillRect(mx + Math.round(moonSize * 0.35), my, Math.round(moonSize * 0.45), Math.round(moonSize * 0.45));

    // Twinkling pixel stars
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < 28; i++) {
      const sx = Math.round((((i * 97) % 100) / 100) * w);
      const sy = Math.round((((i * 53) % 58) / 100) * h);
      const twinkle = Math.sin(timeSec * 3.5 + i * 1.7) > 0.2;
      const sz = twinkle ? 4 : 2;
      ctx.fillStyle = i % 3 === 0 ? skin.ui.accentHex : '#ffffff';
      ctx.fillRect(sx, sy, sz, sz);
    }

    // Distant 8-bit cityscape silhouette
    ctx.globalAlpha = 0.88;
    const colW = 28;
    const cols = Math.ceil(w / colW);
    for (let c = 0; c < cols; c++) {
      const bh = 60 + ((c * 37) % 110) + Math.round(beatPulse * 6);
      const bx = c * colW;
      const by = h - bh;
      ctx.fillStyle = 'rgba(7, 10, 26, 0.92)';
      ctx.fillRect(bx, by, colW - 2, bh);
      // Lit pixel windows
      ctx.fillStyle = c % 2 === 0 ? skin.canvas.judgmentLineColor : skin.ui.accentHex;
      for (let wy = by + 10; wy < h - 24; wy += 16) {
        if ((c + wy) % 3 === 0) {
          ctx.fillRect(bx + 6, wy, 5, 5);
          ctx.fillRect(bx + 15, wy, 5, 5);
        }
      }
    }
  } else if (mode === 'procedural-grid') {
    const horizonY = h * 0.46;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, skin.ui.canvasBaseColor);
    grad.addColorStop(0.46, skin.canvas.judgmentGlowColor);
    grad.addColorStop(1, skin.ui.canvasBaseColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = skin.canvas.spectrumColor;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = 0.55 + beatPulse * 0.25;
    // Perspective horizontal lines scrolling
    const scroll = (timeSec * 0.55) % 1;
    for (let i = 0; i < 12; i++) {
      const t = (i + scroll) / 12;
      const y = horizonY + t * t * (h - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Radiating perspective verticals
    const cx = w * 0.5;
    for (let j = -8; j <= 8; j++) {
      ctx.beginPath();
      ctx.moveTo(cx + j * 18, horizonY);
      ctx.lineTo(cx + j * (w * 0.14), h);
      ctx.stroke();
    }
  } else if (mode === 'procedural-waves') {
    const layers = 4;
    for (let l = 0; l < layers; l++) {
      ctx.beginPath();
      const baseY = h * (0.28 + l * 0.19);
      ctx.moveTo(0, h);
      ctx.lineTo(0, baseY);
      const segments = 6;
      for (let s = 1; s <= segments; s++) {
        const px = (w / segments) * s;
        const offset =
          Math.sin(timeSec * 0.9 + l * 1.4 + s * 1.1) * (16 + beatPulse * 8);
        ctx.lineTo(px, baseY + offset);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = l % 2 === 0 ? skin.canvas.trackLaneAltBg : skin.canvas.judgmentGlowColor;
      ctx.globalAlpha = 0.34 - l * 0.05;
      ctx.fill();
    }
  }

  if (dynFrame?.enabled && dynFrame.beatFlashAlpha > 0.01) {
    ctx.fillStyle = dynFrame.accentColor;
    ctx.globalAlpha = dynFrame.beatFlashAlpha * 0.4;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

function buildTilePath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: GameSkinPack['canvas']['tileShape'],
): void {
  ctx.beginPath();
  if (shape === 'pixel-bevel' || shape === 'brutalist-block') {
    ctx.rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    return;
  }
  if (shape === 'pill') {
    ctx.roundRect(x, y, w, h, Math.min(w * 0.5, 28));
    return;
  }
  if (shape === 'chamfered') {
    const c = Math.min(14, w * 0.2, h * 0.2);
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
    return;
  }
  if (shape === 'diamond-cap') {
    const tip = Math.min(12, h * 0.14);
    ctx.moveTo(x + w * 0.5, y);
    ctx.lineTo(x + w, y + tip);
    ctx.lineTo(x + w, y + h - tip);
    ctx.lineTo(x + w * 0.5, y + h);
    ctx.lineTo(x, y + h - tip);
    ctx.lineTo(x, y + tip);
    ctx.closePath();
    return;
  }
  ctx.roundRect(x, y, w, h, 10);
}

/**
 * Renders an individual falling tile according to the active GameSkinPack's
 * geometry (`tileShape`), surface texture (`tileTexture`), and borders/shadows.
 */
export function drawSkinRhythmTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: 'tap' | 'hold' | 'chord',
  ratioKey: string,
  holding: boolean,
  holdProgress: number,
  missed: boolean,
  skin: GameSkinPack,
): void {
  const c = skin.canvas;
  const rx = c.tileShape === 'pixel-bevel' ? Math.round(x) : x;
  const ry = c.tileShape === 'pixel-bevel' ? Math.round(y) : y;
  const rw = c.tileShape === 'pixel-bevel' ? Math.round(w) : w;
  const rh = c.tileShape === 'pixel-bevel' ? Math.round(h) : h;

  ctx.save();

  // Hard offset shadow for pixel/brutalist styles; soft shadow otherwise
  if (c.tileShape === 'brutalist-block' || c.tileShape === 'pixel-bevel') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(rx + 4, ry + 4, rw, rh);
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
  }

  buildTilePath(ctx, rx, ry, rw, rh, c.tileShape);

  if (missed) {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.8)';
  } else {
    const grad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    grad.addColorStop(0, c.tileFillTop);
    grad.addColorStop(1, c.tileFillBottom);
    ctx.fillStyle = grad;
  }
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Clip interior for structural texture pass
  ctx.save();
  buildTilePath(ctx, rx, ry, rw, rh, c.tileShape);
  ctx.clip();

  if (c.tileTexture === 'pixel-dither') {
    const step = 6;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    for (let py = ry + 6; py < ry + rh - 6; py += step) {
      const rowOffset = ((Math.floor((py - ry) / step)) % 2) * step;
      for (let px = rx + 6 + rowOffset; px < rx + rw - 6; px += step * 2) {
        ctx.fillRect(px, py, 3, 3);
      }
    }
  } else if (c.tileTexture === 'stripes') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 4;
    for (let offset = -rh; offset < rw + rh; offset += 16) {
      ctx.beginPath();
      ctx.moveTo(rx + offset, ry);
      ctx.lineTo(rx + offset - rh * 0.4, ry + rh);
      ctx.stroke();
    }
  } else if (c.tileTexture === 'circuit-lines') {
    ctx.strokeStyle = c.tileHighlight;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    const midX = rx + rw * 0.5;
    ctx.beginPath();
    ctx.moveTo(midX, ry + 8);
    ctx.lineTo(midX, ry + rh * 0.45);
    ctx.lineTo(rx + rw * 0.25, ry + rh * 0.62);
    ctx.lineTo(rx + rw * 0.25, ry + rh - 10);
    ctx.moveTo(midX, ry + rh * 0.45);
    ctx.lineTo(rx + rw * 0.75, ry + rh * 0.62);
    ctx.stroke();
    ctx.fillStyle = c.tileHighlight;
    ctx.fillRect(midX - 2, ry + rh * 0.45 - 2, 4, 4);
    ctx.globalAlpha = 1;
  } else if (c.tileTexture === 'halftone') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let py = ry + 10; py < ry + rh - 8; py += 12) {
      for (let px = rx + 10; px < rx + rw - 8; px += 12) {
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (c.tileTexture === 'gloss') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(rx + 6, ry + 4, rw * 0.22, rh - 8);
  }

  // Authentic 8-bit 3D pixel-bevel edges (bright top/left + deep bottom/right)
  if (c.tileShape === 'pixel-bevel') {
    const bv = 4;
    ctx.fillStyle = c.tileHighlight;
    ctx.fillRect(rx, ry, rw, bv);
    ctx.fillRect(rx, ry, bv, rh);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(rx, ry + rh - bv, rw, bv);
    ctx.fillRect(rx + rw - bv, ry, bv, rh);
    // Corner specular pixel dot
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + bv + 2, ry + bv + 2, 4, 4);
  }

  ctx.restore(); // end interior clip

  // Outer stroke
  buildTilePath(ctx, rx, ry, rw, rh, c.tileShape);
  ctx.strokeStyle =
    kind === 'chord'
      ? c.tileChordColor
      : kind === 'hold'
        ? c.tileHoldColor
        : c.tileBorderColor;
  ctx.lineWidth = Math.max(1.5, c.tileBorderWidth + (kind === 'chord' ? 1 : 0));
  ctx.stroke();

  // Tile kind indicators (hold / chord / tap accent)
  if (kind === 'hold') {
    const ribbonW = Math.max(8, rw * 0.22);
    const rbx = rx + (rw - ribbonW) * 0.5;
    const padY = 14;
    const barH = Math.max(16, rh - padY * 2);
    const rRadius = c.tileShape === 'pixel-bevel' ? 0 : ribbonW * 0.5;

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(rbx, ry + padY, ribbonW, barH, rRadius);
    ctx.fill();

    const fillH = holding ? Math.max(10, barH * Math.max(0.15, holdProgress)) : barH * 0.24;
    ctx.fillStyle = c.tileHoldColor;
    ctx.beginPath();
    ctx.roundRect(rbx, ry + padY + (barH - fillH), ribbonW, fillH, rRadius);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    if (c.tileShape === 'pixel-bevel') {
      ctx.fillRect(Math.round(rx + rw * 0.5 - 4), Math.round(ry + rh - 22), 8, 8);
    } else {
      ctx.beginPath();
      ctx.arc(rx + rw * 0.5, ry + rh - 18, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'chord') {
    ctx.fillStyle = c.tileChordColor;
    ctx.fillRect(rx + 10, ry + rh - 16, rw - 20, 4);
    ctx.fillRect(rx + 16, ry + rh - 24, rw - 32, 3);
  } else {
    ctx.fillStyle = c.tileHighlight;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(rx + 12, ry + rh - 14, rw - 24, c.tileShape === 'pixel-bevel' ? 4 : 2.5);
    ctx.globalAlpha = 1;
  }

  if (!missed && rh >= 70) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font =
      skin.ui.fontStyle === 'pixel'
        ? '700 9px "Press Start 2P", "JetBrains Mono", monospace'
        : '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(kind === 'hold' ? `HOLD ${ratioKey}` : ratioKey, rx + rw * 0.5, ry + 10);
  }

  ctx.restore();
}

export function drawSkinJudgmentLine(
  ctx: CanvasRenderingContext2D,
  tr: TrackRect,
  skin: GameSkinPack,
  beatPulse: number,
  judgePulse: number,
  feverActive: boolean,
): void {
  const c = skin.canvas;
  const style = c.judgmentLineStyle;
  const lineColor = feverActive ? '#facc15' : c.judgmentLineColor;
  const glowColor = feverActive ? 'rgba(250, 204, 21, 0.42)' : c.judgmentGlowColor;

  ctx.save();
  const glowH = 12 + beatPulse * 10 + judgePulse * 12 + (feverActive ? 8 : 0);
  ctx.fillStyle = glowColor;
  ctx.fillRect(tr.x, tr.judgeY - glowH * 0.5, tr.w, glowH);

  if (style === 'pixel-dashed') {
    const seg = 12;
    const h = 4 + Math.round(judgePulse * 2);
    for (let px = tr.x; px < tr.x + tr.w; px += seg) {
      const idx = Math.floor((px - tr.x) / seg);
      ctx.fillStyle = idx % 2 === 0 ? lineColor : '#ffffff';
      ctx.fillRect(Math.round(px), Math.round(tr.judgeY - h * 0.5), seg - 3, h);
    }
  } else if (style === 'laser-rail') {
    ctx.fillStyle = lineColor;
    ctx.fillRect(tr.x, tr.judgeY - 3, tr.w, 1.5);
    ctx.fillRect(tr.x, tr.judgeY + 2, tr.w, 1.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tr.x, tr.judgeY - 0.8, tr.w, 1.6);
  } else if (style === 'piano-keys') {
    const keyW = 14;
    for (let px = tr.x; px < tr.x + tr.w; px += keyW) {
      const idx = Math.floor((px - tr.x) / keyW);
      ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#111827';
      ctx.fillRect(px, tr.judgeY - 4, keyW - 1, 8);
    }
    ctx.fillStyle = lineColor;
    ctx.fillRect(tr.x, tr.judgeY - 5, tr.w, 2);
  } else {
    ctx.fillStyle = lineColor;
    ctx.fillRect(tr.x, tr.judgeY - 1.5 - judgePulse * 1.2, tr.w, 3 + judgePulse * 2.4);
  }

  ctx.restore();
}

export function drawSkinHitRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  lineWidth: number,
  alpha: number,
  style: GameSkinPack['canvas']['hitRingStyle'],
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;

  if (style === 'pixel-square') {
    const r = Math.round(radius);
    ctx.strokeRect(Math.round(x - r), Math.round(y - r), r * 2, r * 2);
  } else if (style === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius, y);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawSkinParticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  alpha: number,
  shape: GameSkinPack['canvas']['particleShape'],
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;

  if (shape === 'pixel-square') {
    const s = Math.max(3, Math.round(size * 1.9));
    ctx.fillRect(Math.round(x - s * 0.5), Math.round(y - s * 0.5), s, s);
  } else if (shape === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(x, y - size * 1.3);
    ctx.lineTo(x + size * 1.3, y);
    ctx.lineTo(x, y + size * 1.3);
    ctx.lineTo(x - size * 1.3, y);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'star') {
    ctx.fillRect(x - size * 1.4, y - size * 0.4, size * 2.8, size * 0.8);
    ctx.fillRect(x - size * 0.4, y - size * 1.4, size * 0.8, size * 2.8);
  } else if (shape === 'note-bar') {
    ctx.fillRect(x - size * 0.45, y - size * 1.6, size * 0.9, size * 3.2);
  } else {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawSkinAmbientAndSpectrum(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  tr: TrackRect,
  skin: GameSkinPack,
  motes: AmbientMote[],
  freq: Uint8Array,
  timeSec: number,
  isPlaying: boolean,
  beatPulse: number,
  ambientOverride?: SkinAmbientEffect,
): void {
  const c = skin.canvas;
  const activeAmbient = ambientOverride ?? c.ambientEffect;
  if (activeAmbient !== 'none') {
    ctx.save();
    for (const m of motes) {
      const mx = ((m.x + Math.sin(timeSec * 0.35 + m.phase) * 0.03 + 1) % 1) * viewW;
      const my =
        activeAmbient === 'rain-streaks'
          ? ((m.y + timeSec * m.speed * 10) % 1) * viewH
          : ((m.y - timeSec * m.speed + 10) % 1) * viewH;
      if (isPlaying && mx > tr.x - 10 && mx < tr.x + tr.w + 10) continue;

      ctx.fillStyle = c.particleColors[0];
      ctx.globalAlpha =
        0.24 + 0.18 * Math.sin(timeSec * 1.8 + m.phase) + (isPlaying ? beatPulse * 0.2 : 0);

      if (activeAmbient === 'pixel-stars') {
        const s = Math.max(3, Math.round(m.r * 2));
        ctx.fillRect(Math.round(mx), Math.round(my), s, s);
      } else if (activeAmbient === 'rain-streaks') {
        ctx.fillRect(mx, my, 1.5, 14);
      } else if (activeAmbient === 'equalizer-blocks') {
        const s = Math.max(4, Math.round(m.r * 2.6));
        ctx.fillRect(Math.round(mx), Math.round(my), s * 1.4, s);
      } else {
        ctx.beginPath();
        ctx.arc(mx, my, m.r * (1 + (isPlaying ? beatPulse * 0.25 : 0)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  const wingW = tr.x;
  if (wingW >= 100) {
    const bars = 20;
    const barGap = 8;
    const maxBarLen = Math.min(130, wingW - 40);
    const totalH = bars * barGap;
    const startY = (viewH - totalH) * 0.5;
    const isPixelEq = c.tileShape === 'pixel-bevel' || c.ambientEffect === 'equalizer-blocks';

    ctx.save();
    ctx.fillStyle = c.spectrumColor;
    for (let i = 0; i < bars; i++) {
      const bin = freq[Math.min(freq.length - 1, i + 2)] ?? 0;
      const idleWave = isPlaying
        ? 0.09 + beatPulse * 0.22
        : 0.1 + 0.08 * Math.sin(timeSec * 2 + i * 0.45);
      const ratio = Math.max(idleWave, bin / 255);
      const len = Math.max(6, ratio * maxBarLen);
      const y = startY + i * barGap;

      if (isPixelEq) {
        const blockW = 6;
        const blocks = Math.max(1, Math.floor(len / (blockW + 2)));
        for (let b = 0; b < blocks; b++) {
          ctx.fillRect(Math.round(tr.x - 16 - (b + 1) * (blockW + 2)), Math.round(y), blockW, 5);
          ctx.fillRect(Math.round(tr.x + tr.w + 16 + b * (blockW + 2)), Math.round(y), blockW, 5);
        }
      } else {
        ctx.beginPath();
        ctx.roundRect(tr.x - 16 - len, y, len, 3.5, 2);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(tr.x + tr.w + 16, y, len, 3.5, 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
