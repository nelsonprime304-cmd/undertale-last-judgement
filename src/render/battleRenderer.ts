import type { VisualTheme } from '../core/types';
import type { BattleState, DialogueBoxState, SlamWarning } from '../battle/types';
import type { FriskMentalPhase } from '../ai/types';
import type { BattleRendererAPI, RenderOptions } from './types';
import {
  FRISK_MENU_BAR_RECT,
  FRISK_MENU_LABELS,
  FRISK_STAGE_CENTER_X,
  FRISK_STAGE_CENTER_Y,
  INSTINCT_PANEL_RECT,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SANS_PORTRAIT_RECT,
} from '../battle/constants';
import { getExtendedColors, getPalette } from './palette';
import { renderCorridorBackground } from './corridorBg';
import {
  drawBoneAttackSprite,
  drawFriskBossSprite,
  drawGasterBlasterBeam,
  drawGasterBlasterHead,
  drawMenuButtonIcon,
  drawPixelBone,
  drawSansPortraitSprite,
  drawSoulHeartSprite,
  type FriskMenuIconId,
} from './pixelSprites';

const FONT_STACK = "'Determination Mono', 'Press Start 2P', 'VT323', 'Courier New', monospace";
const MENU_ICON_IDS: readonly FriskMenuIconId[] = ['fight', 'act', 'item', 'mercy'];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getMentalPhaseColor(phase: FriskMentalPhase, theme: VisualTheme): string {
  switch (phase) {
    case 'calm':
      return theme === 'classic-bw' ? '#ffffff' : '#8ce4ff';
    case 'focused':
      return '#ffd94a';
    case 'frustrated':
      return '#ff8828';
    case 'determined':
      return '#ff4252';
    case 'chara':
      return '#ff1a2c';
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length < maxLines) lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

/**
 * Renderizador maestro de batalla en 960x640 lógico para UNDERTALE: LAST JUDGEMENT.
 * Dibuja todas las capas de escena con pixel art nítido sin suavizado borroso.
 */
export class BattleRenderer implements BattleRendererAPI {
  public getLogicalSize(): { width: number; height: number } {
    return { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT };
  }

  /**
   * Convierte coordenadas de puntero de pantalla (clientX, clientY) al espacio
   * lógico 960x640 respetando exactamente aspect-ratio `object-fit: contain`.
   */
  public screenToLogical(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
  ): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: LOGICAL_WIDTH / 2, y: LOGICAL_HEIGHT / 2 };
    }

    const logicalAspect = LOGICAL_WIDTH / LOGICAL_HEIGHT;
    const rectAspect = rect.width / rect.height;

    let contentW = rect.width;
    let contentH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (rectAspect > logicalAspect) {
      // Pillarboxing (franjas izquierda y derecha)
      contentH = rect.height;
      contentW = contentH * logicalAspect;
      offsetX = (rect.width - contentW) / 2;
    } else if (rectAspect < logicalAspect) {
      // Letterboxing (franjas superior e inferior)
      contentW = rect.width;
      contentH = contentW / logicalAspect;
      offsetY = (rect.height - contentH) / 2;
    }

    const relX = (clientX - rect.left - offsetX) / contentW;
    const relY = (clientY - rect.top - offsetY) / contentH;

    return {
      x: clamp(relX * LOGICAL_WIDTH, 0, LOGICAL_WIDTH),
      y: clamp(relY * LOGICAL_HEIGHT, 0, LOGICAL_HEIGHT),
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    opts: RenderOptions,
  ): void {
    const theme = opts.theme;
    const timeSec = opts.timeSec;
    const targetW = opts.width || ctx.canvas?.width || LOGICAL_WIDTH;
    const targetH = opts.height || ctx.canvas?.height || LOGICAL_HEIGHT;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Escalado limpio si el canvas físico difiere de 960x640 (ej. HiDPI DPR)
    const scaleX = targetW / LOGICAL_WIDTH;
    const scaleY = targetH / LOGICAL_HEIGHT;
    if (scaleX !== 1 || scaleY !== 1) {
      ctx.scale(scaleX, scaleY);
    }

    // Screen Shake nítido en píxeles enteros
    let shakeX = 0;
    let shakeY = 0;
    if (state.shakeTimer > 0 && state.shakeIntensity > 0) {
      const mag = Math.min(16, state.shakeIntensity * Math.min(1, state.shakeTimer * 4));
      shakeX = Math.round(Math.sin(timeSec * 88) * mag);
      shakeY = Math.round(Math.cos(timeSec * 73) * mag * 0.8);
    }

    ctx.save();
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // CAPA 1: Fondo del Último Corredor + Anomalías FUN + Fractura de Último Aliento
    renderCorridorBackground(ctx, state, theme, timeSec);

    // CAPA 2: Frisk Jefe centrado en (480, 176) + barra emocional + arco de corte
    this.renderFriskStage(ctx, state, theme, timeSec);

    // CAPA 3: Marco de Retrato Animado de Sans + Energía + Resets + Fatiga + HP 0.0001
    this.renderSansPortraitPanel(ctx, state, theme, timeSec);

    // CAPA 4: Panel diegético "INSTINTO DE SANS" a la derecha
    if (opts.showInstinctPanel) {
      this.renderInstinctPanel(ctx, state, theme, timeSec);
    }

    // CAPA 5: Caja de Batalla + Guías + SlamWarnings + Huesos + Alma + AimPreview + Blasters
    this.renderBattleArena(ctx, state, opts);

    // CAPA 6: Barra de Defensa Híbrida sobre la caja durante frisk_attack
    if (state.phase === 'frisk_attack' && state.defense.active) {
      this.renderDefenseBar(ctx, state, theme, timeSec);
      if (
        state.defense.dodgeFeedbackTimer > 0 &&
        state.defense.dodgeFeedback &&
        (state.defense.telegraphTimer ?? 0) <= 0
      ) {
        this.renderDefenseFeedbackBanner(ctx, state, theme, true);
      }
    } else if (state.defense.dodgeFeedbackTimer > 0 && state.defense.dodgeFeedback) {
      this.renderDefenseFeedbackBanner(ctx, state, theme, false);
    }

    // CAPA 7: Barra de Estado de Frisk (HP + KR) y barra de tiempo del turno de Sans
    this.renderFriskStatusBar(ctx, state, theme, timeSec);

    // CAPA 8: 4 Botones de Menú de Frisk + cursor alma + huesos de sabotaje
    this.renderFriskMenuBar(ctx, state, theme, timeSec);

    // CAPA 9: Burbuja de diálogo auténtica estilo Undertale (sobre los paneles para legibilidad total)
    if (state.dialogue) {
      this.renderDialogueBubble(ctx, state.dialogue, theme, timeSec);
    }

    // CAPA 10: Partículas, Textos Flotantes y Flash de impacto
    this.renderParticles(ctx, state);
    this.renderFloatingTexts(ctx, state);

    ctx.restore(); // Fin de transformaciones con shake

    // Flash de pantalla completo
    if (state.flashColor && state.flashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(state.flashTimer * 2.2, 0, 0.78);
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }

    // Filtro CRT opcional (scanlines suaves + viñeta de tubo sin emborronar sprites)
    if (opts.crtEffect) {
      this.renderCrtOverlay(ctx, timeSec);
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 2: FRISK JEFE + ESTADO EMOCIONAL + ARCO DE CORTE
  // --------------------------------------------------------------------------
  private renderFriskStage(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const { frisk, defense, phase } = state;
    const cx = FRISK_STAGE_CENTER_X;
    const cy = FRISK_STAGE_CENTER_Y;

    // Sombra elíptica pixelada bajo las botas de Frisk
    if (frisk.pose !== 'dead' || frisk.poseTimer < 0.75) {
      ctx.save();
      const shadowAlpha = frisk.pose === 'dead' ? Math.max(0, 0.42 * (1 - frisk.poseTimer)) : 0.42;
      ctx.fillStyle =
        theme === 'classic-bw'
          ? `rgba(255, 255, 255, ${(shadowAlpha * 0.2).toFixed(3)})`
          : `rgba(18, 8, 4, ${shadowAlpha.toFixed(3)})`;
      ctx.fillRect(cx - 38, cy + 64, 76, 8);
      ctx.fillRect(cx - 28, cy + 62, 56, 12);
      ctx.restore();
    }

    // Aura dorada de oferta de piedad si está en mercy_offer
    if (phase === 'mercy_offer') {
      const glow = 0.5 + 0.5 * Math.sin(timeSec * 6);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 226, 66, ${(0.35 + glow * 0.35).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(cx - 64, cy - 76, 128, 152);
      ctx.restore();
    }

    // Sprite artesanal de Frisk Jefe (36x48 @ escala 3x = 108x144)
    drawFriskBossSprite(ctx, {
      x: cx,
      y: cy,
      theme,
      mentalPhase: frisk.mentalPhase,
      pose: frisk.pose,
      poseTimer: frisk.poseTimer,
      hurtShake: frisk.hurtShake,
      dustLevel: frisk.dustLevel,
      timeSec,
      scale: 3,
    });

    // Barra / insignia flotante sutil de estado emocional sobre Frisk
    const phaseColor = getMentalPhaseColor(frisk.mentalPhase, theme);
    const label = state.adaptationReport.mentalLabel || frisk.mentalPhase.toUpperCase();
    const badgeW = 186;
    const badgeH = 22;
    const badgeX = Math.round(cx - badgeW / 2);
    const badgeY = 74;

    ctx.save();
    ctx.fillStyle = theme === 'classic-bw' ? 'rgba(0,0,0,0.88)' : 'rgba(14, 9, 12, 0.82)';
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
    ctx.strokeStyle = phaseColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1);

    // Indicador de pulso emocional
    const dotPulse = 0.55 + 0.45 * Math.sin(timeSec * (frisk.mentalPhase === 'chara' ? 12 : 4));
    ctx.fillStyle = phaseColor;
    ctx.globalAlpha = dotPulse;
    ctx.fillRect(badgeX + 7, badgeY + 7, 8, 8);
    ctx.globalAlpha = 1;

    ctx.font = `bold 11px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = phaseColor;
    ctx.fillText(label.toUpperCase(), cx + 5, badgeY + badgeH / 2 + 0.5);

    // Pips diminutos de nivel de polvo (dustLevel) justo debajo de la insignia
    if (frisk.dustLevel > 0.05) {
      const barW = 92;
      const bx = Math.round(cx - barW / 2);
      const by = badgeY + badgeH + 3;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx, by, barW, 4);
      ctx.fillStyle = '#c8ced8';
      ctx.fillRect(bx, by, Math.round(barW * clamp(frisk.dustLevel, 0, 1)), 4);
    }
    ctx.restore();

    // Arco de corte animado del Cuchillo Real durante frisk_attack
    if (
      phase === 'frisk_attack' &&
      (frisk.pose === 'slash_strike' || (defense.slash && defense.slash.resolved))
    ) {
      this.renderKnifeSlashArc(ctx, cx, cy, defense.slash?.progress ?? 0.75, frisk.mentalPhase === 'chara', timeSec);
    }
  }

  private renderKnifeSlashArc(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    progress: number,
    isChara: boolean,
    timeSec: number,
  ): void {
    const t = clamp((progress - 0.55) / 0.45, 0, 1);
    const alpha = Math.sin(Math.min(1, t + 0.25) * Math.PI);
    if (alpha <= 0.05) return;

    ctx.save();
    ctx.translate(cx, cy + 4);
    ctx.rotate(-0.62);

    // Arco exterior carmesí brillante
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = isChara ? '#ff0f2a' : '#ff3248';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 74, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    // Filo interior blanco incandescente
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(2, 0, 74, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();

    // Destellos pixelados a lo largo del tajo
    ctx.fillStyle = '#ffffff';
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.28 + Math.sin(timeSec * 30) * 0.04;
      ctx.fillRect(Math.round(Math.cos(a) * 76) - 2, Math.round(Math.sin(a) * 76) - 2, 4, 4);
    }
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 3: MARCO DE RETRATO DE SANS + ENERGÍA + RESETS + FATIGA + HP 0.0001
  // --------------------------------------------------------------------------
  private renderSansPortraitPanel(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const pal = getPalette(theme);
    const ext = getExtendedColors(theme);
    const r = SANS_PORTRAIT_RECT;
    const { sans, lastBreath } = state;

    ctx.save();
    // Fondo del panel con marco doble estilo Undertale
    ctx.fillStyle = ext.panelBg;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    const frameColor = lastBreath.active
      ? Math.floor(timeSec * 8) % 2 === 0
        ? '#ffcf48'
        : '#ff3448'
      : ext.panelBorder;
    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);

    // Encabezado del marco: SANS + HP 0.0001 en Último Aliento o esquivas restantes
    ctx.fillStyle = ext.panelBgDeep;
    ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, 18);
    ctx.font = `bold 11px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = lastBreath.active ? '#ffdf4d' : pal.textPrimary;
    ctx.fillText('SANS', r.x + 9, r.y + 12);

    ctx.textAlign = 'right';
    if (lastBreath.active) {
      const glitchShift = Math.sin(timeSec * 38) > 0.8 ? 1 : 0;
      ctx.fillStyle = '#ff384a';
      ctx.fillText(`HP ${lastBreath.hpDisplay}`, r.x + r.w - 8 + glitchShift, r.y + 12);
    } else {
      const dodgesLeft = Math.max(0, sans.maxCanonicalDodges - sans.dodgesUsed);
      ctx.fillStyle = dodgesLeft <= 4 ? pal.dangerRed : pal.textMuted;
      ctx.fillText(`ESQ ${dodgesLeft}/${sans.maxCanonicalDodges}`, r.x + r.w - 8, r.y + 12);
    }

    // Viewport del retrato animado (recortado limpiamente dentro del marco)
    const viewX = r.x + 8;
    const viewY = r.y + 24;
    const viewW = r.w - 16;
    const viewH = 122;

    ctx.save();
    ctx.beginPath();
    ctx.rect(viewX, viewY, viewW, viewH);
    ctx.clip();

    // Fondo interno del retrato (oscuro con brillo mágico cuando tiene ojo azul/último aliento)
    ctx.fillStyle = '#040408';
    ctx.fillRect(viewX, viewY, viewW, viewH);
    if (sans.expression === 'blue_eye' || sans.expression === 'last_breath') {
      const glow = ctx.createRadialGradient(
        viewX + viewW / 2,
        viewY + viewH / 2,
        10,
        viewX + viewW / 2,
        viewY + viewH / 2,
        viewW * 0.65,
      );
      glow.addColorStop(
        0,
        sans.expression === 'last_breath'
          ? 'rgba(255, 198, 60, 0.22)'
          : 'rgba(40, 216, 255, 0.22)',
      );
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(viewX, viewY, viewW, viewH);
    }

    // Retrato pixel art 36x34 @ escala 4x (con desplazamiento dodgeOffsetX al esquivar)
    const portraitCx = viewX + viewW / 2 + Math.round(clamp(sans.dodgeOffsetX, -38, 38));
    const portraitCy = viewY + viewH / 2 + 8;
    drawSansPortraitSprite(ctx, {
      x: portraitCx,
      y: portraitCy,
      theme,
      expression: sans.expression,
      sweatLevel: sans.sweatLevel,
      slashScar: sans.slashScar || lastBreath.active,
      eyeFlameTimer: sans.eyeFlameTimer,
      timeSec,
      scale: 4,
    });
    ctx.restore();

    // Borde interno del viewport del retrato
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(viewX + 0.5, viewY + 0.5, viewW - 1, viewH - 1);

    // Barra de ENERGÍA (Estamina de Sans)
    const barX = r.x + 10;
    const barY = r.y + 153;
    const barW = r.w - 20;
    const barH = 11;
    const stamRatio = clamp(sans.stamina / Math.max(1, sans.maxStamina), 0, 1);
    const lowStam = stamRatio < 0.26;

    ctx.font = `bold 10px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = lowStam ? pal.staminaLow : pal.staminaFill;
    ctx.fillText('ENERGÍA', barX, barY - 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textPrimary;
    const stamLabel = state.sandbox.infiniteStamina
      ? 'INF'
      : `${Math.round(sans.stamina)}/${Math.round(sans.maxStamina)}`;
    ctx.fillText(stamLabel, barX + barW, barY - 1);

    const trackY = barY + 12;
    ctx.fillStyle = '#181822';
    ctx.fillRect(barX, trackY, barW, barH);
    const fillW = Math.round(barW * (state.sandbox.infiniteStamina ? 1 : stamRatio));
    ctx.fillStyle = lowStam
      ? Math.floor(timeSec * 10) % 2 === 0
        ? pal.staminaLow
        : '#ff8a8a'
      : pal.staminaFill;
    ctx.fillRect(barX, trackY, fillW, barH);
    // Brillo superior pixelado en la barra
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(barX, trackY, fillW, 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.strokeRect(barX + 0.5, trackY + 0.5, barW - 1, barH - 1);

    // Indicadores de RESETS y FATIGA en la base del panel
    const statY = trackY + 18;
    const resets = Math.max(state.adaptationReport.resetsRemembered, Math.max(0, state.roundNumber - 1));
    const fatiguePct = Math.round(clamp(sans.fatigue, 0, 100));

    ctx.font = `bold 10px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = resets > 0 ? pal.accentYellow : pal.textMuted;
    ctx.fillText(`RESETS:${resets}`, barX, statY);

    ctx.textAlign = 'right';
    ctx.fillStyle = fatiguePct >= 75 ? pal.dangerRed : fatiguePct >= 45 ? '#ffaa33' : pal.textMuted;
    ctx.fillText(`FATIGA:${fatiguePct}%`, barX + barW, statY);

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 4: PANEL DIEGÉTICO "INSTINTO DE SANS"
  // --------------------------------------------------------------------------
  private renderInstinctPanel(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const pal = getPalette(theme);
    const ext = getExtendedColors(theme);
    const r = INSTINCT_PANEL_RECT;
    const report = state.adaptationReport;

    ctx.save();
    ctx.fillStyle = ext.panelBg;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.strokeStyle = ext.panelBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);

    // Encabezado
    ctx.fillStyle = ext.panelBgDeep;
    ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, 20);
    ctx.font = `bold 10px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.staminaFill;
    ctx.fillText('INSTINTO DE SANS', r.x + 8, r.y + 13);

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.accentYellow;
    ctx.fillText(`IA ${report.aiTier}`, r.x + r.w - 8, r.y + 13);

    // Línea divisoria
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(r.x + 6, r.y + 24, r.w - 12, 1);

    // Fase Mental de Frisk
    let curY = r.y + 30;
    const phaseColor = getMentalPhaseColor(report.mentalPhase, theme);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `bold 9px ${FONT_STACK}`;
    ctx.fillStyle = pal.textMuted;
    ctx.fillText('MENTAL:', r.x + 8, curY);
    ctx.fillStyle = phaseColor;
    ctx.fillText(report.mentalLabel.toUpperCase().slice(0, 22), r.x + 52, curY);

    // Top 4 Adaptaciones de Frisk con barras limpias
    curY += 16;
    ctx.fillStyle = pal.textMuted;
    ctx.fillText('ADAPTACIÓN DE FRISK:', r.x + 8, curY);
    curY += 13;

    const top = report.topAdaptations.slice(0, 4);
    const barW = r.w - 18;
    for (let i = 0; i < 4; i++) {
      const entry = top[i];
      const label = entry ? entry.label : '---';
      const level = entry ? clamp(entry.level, 0, 100) : 0;

      ctx.font = `9px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = pal.textPrimary;
      ctx.fillText(label.slice(0, 18), r.x + 9, curY);

      ctx.textAlign = 'right';
      const levelColor = level >= 75 ? pal.dangerRed : level >= 40 ? '#ffaa33' : pal.staminaFill;
      ctx.fillStyle = entry ? levelColor : pal.textMuted;
      ctx.fillText(`${Math.round(level)}%`, r.x + r.w - 9, curY);

      // Barra segmentada pixel-art
      const by = curY + 11;
      ctx.fillStyle = '#181822';
      ctx.fillRect(r.x + 9, by, barW, 5);
      if (level > 0) {
        ctx.fillStyle = levelColor;
        ctx.fillRect(r.x + 9, by, Math.round((barW * level) / 100), 5);
      }
      curY += 20;
    }

    // Estado de PERDONAR + Ítems restantes
    curY += 3;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(r.x + 8, curY, r.w - 16, 1);
    curY += 6;

    ctx.font = `bold 9px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = report.trustsMercy ? pal.accentYellow : pal.dangerRed;
    ctx.fillText(
      report.trustsMercy ? 'PERDONAR: CONFÍA' : 'PERDONAR: ALERTA',
      r.x + 8,
      curY,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.textPrimary;
    ctx.fillText(`OBJ:${report.itemsRemaining}`, r.x + r.w - 8, curY);

    // Zona caliente detectada
    curY += 15;
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.textMuted;
    ctx.fillText('ZONA:', r.x + 8, curY);
    ctx.fillStyle = '#ff9422';
    ctx.fillText((report.hottestZoneLabel || 'Centro').slice(0, 23), r.x + 40, curY);

    // Consejo táctico breve (hasta 4 líneas sin recortes)
    curY += 15;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    const hintBoxH = Math.max(46, r.y + r.h - curY - 6);
    ctx.fillRect(r.x + 6, curY, r.w - 12, hintBoxH);

    ctx.font = `9px ${FONT_STACK}`;
    const pulseHint = 0.85 + 0.15 * Math.sin(timeSec * 3);
    ctx.globalAlpha = pulseHint;
    ctx.fillStyle = theme === 'classic-bw' ? '#e8e8f0' : '#ffe59e';
    const hintLines = wrapTextLines(ctx, report.tacticalHint || 'Varía tus ataques.', r.w - 18, 4);
    for (let i = 0; i < hintLines.length; i++) {
      ctx.fillText(hintLines[i], r.x + 10, curY + 5 + i * 11);
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 5: CAJA DE BATALLA, TELEGRAPHS, HUESOS, ALMA, AIM PREVIEW Y BLASTERS
  // --------------------------------------------------------------------------
  private renderBattleArena(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    opts: RenderOptions,
  ): void {
    const theme = opts.theme;
    const timeSec = opts.timeSec;
    const pal = getPalette(theme);
    const box = state.box;

    // 1. Sombra suave bajo la caja en el modo iluminado
    if (theme === 'corridor-lit') {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(box.x + 6, box.y + 6, box.w, box.h);
      ctx.restore();
    }

    // 2. Interior de la caja de batalla
    ctx.save();
    ctx.fillStyle = pal.boxFill;
    ctx.fillRect(box.x, box.y, box.w, box.h);

    // Recorte estricto para guías, warnings, huesos y alma dentro de la caja
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x + 2, box.y + 2, Math.max(1, box.w - 4), Math.max(1, box.h - 4));
    ctx.clip();

    // Guías sutiles de cuadrícula 3x3 si showGridGuides está activo
    if (opts.showGridGuides) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (let i = 1; i <= 2; i++) {
        const gx = Math.round(box.x + (box.w * i) / 3) + 0.5;
        const gy = Math.round(box.y + (box.h * i) / 3) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, box.y);
        ctx.lineTo(gx, box.y + box.h);
        ctx.moveTo(box.x, gy);
        ctx.lineTo(box.x + box.w, gy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Advertencias rojas parpadeantes de Soul Slam
    for (const warn of state.slamWarnings) {
      this.renderSlamWarning(ctx, warn, box, timeSec);
    }

    // Huesos recortados limpiamente dentro de la caja
    for (const bone of state.bones) {
      drawBoneAttackSprite(ctx, bone, theme, timeSec);
    }

    // Alma de Frisk (con aura direccional de gravedad en modo Azul)
    this.renderSoulInBox(ctx, state, theme, timeSec);

    ctx.restore(); // Fin de clip de la caja

    // 3. Borde blanco nítido de 4px de la Caja de Batalla
    ctx.strokeStyle = pal.boxBorder;
    ctx.lineWidth = 4;
    ctx.strokeRect(box.x, box.y, box.w, box.h);

    // 4. Preview interactivo de apuntado (Blaster / Hueso / Soul Slam)
    if (state.aimPreview.active) {
      this.renderAimPreview(ctx, state, theme, timeSec);
    }

    // 5. Gaster Blasters (dos pasadas: primero rayos láser atravesando la caja, luego cráneos encima!)
    const isLastBreath = state.lastBreath.active;
    for (const blaster of state.blasters) {
      drawGasterBlasterBeam(ctx, blaster, theme, timeSec, isLastBreath);
    }
    for (const blaster of state.blasters) {
      drawGasterBlasterHead(ctx, blaster, theme, timeSec, isLastBreath);
    }

    ctx.restore();
  }

  private renderSlamWarning(
    ctx: CanvasRenderingContext2D,
    warn: SlamWarning,
    box: { x: number; y: number; w: number; h: number },
    timeSec: number,
  ): void {
    const blink = Math.floor(timeSec * 22) % 2 === 0;
    const thickness = Math.max(18, warn.spikeHeight || 28);
    let rx = box.x + 2;
    let ry = box.y + 2;
    let rw = box.w - 4;
    let rh = thickness;

    if (warn.direction === 'down') {
      ry = box.y + box.h - thickness - 2;
    } else if (warn.direction === 'left') {
      rw = thickness;
      rh = box.h - 4;
    } else if (warn.direction === 'right') {
      rx = box.x + box.w - thickness - 2;
      rw = thickness;
      rh = box.h - 4;
    }

    ctx.save();
    ctx.fillStyle = blink ? 'rgba(255, 28, 48, 0.34)' : 'rgba(255, 110, 48, 0.16)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = blink ? '#ff2438' : '#ffaa33';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx + 1, ry + 1, Math.max(2, rw - 2), Math.max(2, rh - 2));

    // Símbolo de exclamación '!' parpadeante centrado en la zona de peligro
    ctx.font = `bold 15px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = blink ? '#ffffff' : '#ff3246';
    ctx.fillText('!', rx + rw / 2, ry + rh / 2);
    ctx.restore();
  }

  private renderSoulInBox(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const { soul, phase } = state;
    const isBroken = phase === 'frisk_dead' || (phase === 'dunked_on' && state.phaseTimer > 0.65);

    // Aura direccional en modo Azul indicando la dirección de la gravedad
    if (soul.mode === 'blue' && !isBroken) {
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 9);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 165, 255, ${(0.45 + pulse * 0.35).toFixed(3)})`;
      ctx.fillStyle = `rgba(40, 216, 255, ${(0.22 + pulse * 0.18).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(soul.x, soul.y, soul.radius + 5 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pequeña flecha direccional apuntando hacia el borde de gravedad
      let gx = 0;
      let gy = 0;
      if (soul.gravityDir === 'down') gy = 1;
      else if (soul.gravityDir === 'up') gy = -1;
      else if (soul.gravityDir === 'left') gx = -1;
      else if (soul.gravityDir === 'right') gx = 1;

      const ax = soul.x + gx * (soul.radius + 11);
      const ay = soul.y + gy * (soul.radius + 11);
      ctx.fillStyle = '#5cd8ff';
      ctx.beginPath();
      ctx.moveTo(ax + gx * 4, ay + gy * 4);
      ctx.lineTo(ax - gy * 4 - gx * 2, ay + gx * 4 - gy * 2);
      ctx.lineTo(ax + gy * 4 - gx * 2, ay - gx * 4 - gy * 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawSoulHeartSprite(ctx, soul.x, soul.y, soul.mode, theme, {
      scale: 1.15,
      hurtFlash: soul.hurtFlash,
      broken: isBroken,
      splitOffset: isBroken ? Math.min(12, state.phaseTimer * 9) : 0,
      timeSec,
    });
  }

  private renderAimPreview(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const aim = state.aimPreview;
    const pal = getPalette(theme);
    const dx = aim.currentX - aim.startX;
    const dy = aim.currentY - aim.startY;
    const dist = Math.hypot(dx, dy);

    ctx.save();
    if (aim.tool === 'blaster') {
      const angle = dist > 6 ? Math.atan2(dy, dx) : Math.atan2(state.soul.y - aim.startY, state.soul.x - aim.startX);
      const lineLen = 540;
      const endX = aim.startX + Math.cos(angle) * lineLen;
      const endY = aim.startY + Math.sin(angle) * lineLen;

      // Línea punteada de trayectoria del láser
      ctx.strokeStyle = 'rgba(40, 216, 255, 0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -timeSec * 45;
      ctx.beginPath();
      ctx.moveTo(aim.startX, aim.startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Mira táctica del Blaster en el punto de origen
      const r = 16 + Math.sin(timeSec * 12) * 2;
      ctx.strokeStyle = pal.blasterGlow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(aim.startX, aim.startY, r, 0, Math.PI * 2);
      ctx.stroke();

      // Cruz de la mira
      ctx.beginPath();
      ctx.moveTo(aim.startX - r - 5, aim.startY);
      ctx.lineTo(aim.startX - r + 4, aim.startY);
      ctx.moveTo(aim.startX + r - 4, aim.startY);
      ctx.lineTo(aim.startX + r + 5, aim.startY);
      ctx.moveTo(aim.startX, aim.startY - r - 5);
      ctx.lineTo(aim.startX, aim.startY - r + 4);
      ctx.moveTo(aim.startX, aim.startY + r - 4);
      ctx.lineTo(aim.startX, aim.startY + r + 5);
      ctx.stroke();
    } else if (
      aim.tool === 'bone_white' ||
      aim.tool === 'bone_blue' ||
      aim.tool === 'bone_orange'
    ) {
      const color =
        aim.tool === 'bone_blue'
          ? 'blue'
          : aim.tool === 'bone_orange'
            ? 'orange'
            : 'white';
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const bw = horizontal ? 64 : 14;
      const bh = horizontal ? 14 : 64;
      drawPixelBone(
        ctx,
        aim.currentX - bw / 2,
        aim.currentY - bh / 2,
        bw,
        bh,
        color,
        theme,
        0.65,
      );

      if (dist > 10) {
        ctx.strokeStyle =
          color === 'blue' ? pal.boneBlue : color === 'orange' ? pal.boneOrange : '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(aim.startX, aim.startY);
        ctx.lineTo(aim.currentX, aim.currentY);
        ctx.stroke();
      }
    } else if (aim.tool === 'soul_slam') {
      ctx.strokeStyle = '#38b6ff';
      ctx.fillStyle = '#38b6ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(aim.startX, aim.startY);
      ctx.lineTo(aim.currentX, aim.currentY);
      ctx.stroke();
      if (dist > 8) {
        const ang = Math.atan2(dy, dx);
        ctx.beginPath();
        ctx.moveTo(aim.currentX, aim.currentY);
        ctx.lineTo(aim.currentX - Math.cos(ang - 0.5) * 14, aim.currentY - Math.sin(ang - 0.5) * 14);
        ctx.lineTo(aim.currentX - Math.cos(ang + 0.5) * 14, aim.currentY - Math.sin(ang + 0.5) * 14);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 6: BARRA DE DEFENSA HÍBRIDA SOBRE LA CAJA (FRISK_ATTACK)
  // --------------------------------------------------------------------------
  private renderDefenseBar(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const ext = getExtendedColors(theme);
    const { defense, box } = state;
    const slash = defense.slash;
    if (!slash) return;

    const barW = Math.max(332, Math.min(444, box.w + 26));
    const barH = 42;
    const barX = Math.round(box.x + box.w / 2 - barW / 2);
    const barY = Math.round(box.y - barH - 10);
    const telegraphLeft = defense.telegraphTimer ?? 0;

    ctx.save();

    // Avisos dinámicos centrados limpiamente por encima de la barra (sin solapar el prompt)
    const alertY = barY - 14;
    ctx.font = `bold 13px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (telegraphLeft > 0) {
      const blink = Math.floor(timeSec * 14) % 2 === 0;
      ctx.fillStyle = blink ? '#ffe24a' : '#ff9422';
      const teleText =
        slash.totalSlashes > 1
          ? `¡PREPÁRATE! DOBLE TAJO (${slash.index + 1}/${Math.max(2, slash.totalSlashes)})`
          : slash.isFeint
            ? '¡PREPÁRATE! POSIBLE AMAGUE...'
            : '¡PREPÁRATE! FRISK VA A CORTAR...';
      ctx.fillText(teleText, barX + barW / 2, alertY);
    } else if (slash.isFeint || defense.feintPaused) {
      const blink = Math.floor(timeSec * 18) % 2 === 0;
      ctx.fillStyle = blink ? '#ffdf3b' : '#ff46e5';
      ctx.fillText('¡FINTA! ESPERA EL CORTE REAL...', barX + barW / 2, alertY);
    } else if (slash.totalSlashes > 1 || defense.pendingSecondSlash) {
      const blink = Math.floor(timeSec * 16) % 2 === 0;
      ctx.fillStyle = blink ? '#ff2a3c' : '#ffdf3b';
      ctx.fillText(
        `¡DOBLE TAJO! (${slash.index + 1}/${Math.max(2, slash.totalSlashes)})`,
        barX + barW / 2,
        alertY,
      );
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillText('¡ESQUIVA EL CORTE DE FRISK!', barX + barW / 2, alertY);
    }

    // Marco oscuro estilo retícula de ataque de Undertale
    ctx.fillStyle = '#06050b';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = telegraphLeft > 0 ? '#ffe24a' : '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(barX, barY, barW, barH);

    // Retícula elíptica sutil de fondo
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(barX + barW / 2, barY + barH / 2, barW * 0.44, barH * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Zona verde (ESQUIVA)
    const innerX = barX + 4;
    const innerW = barW - 8;
    const innerY = barY + 4;
    const innerH = barH - 8;

    const goodX = innerX + Math.round(slash.sweetSpotStart * innerW);
    const goodW = Math.max(8, Math.round((slash.sweetSpotEnd - slash.sweetSpotStart) * innerW));
    ctx.fillStyle = 'rgba(53, 232, 110, 0.36)';
    ctx.fillRect(goodX, innerY, goodW, innerH);
    ctx.strokeStyle = ext.goodDodgeGreen;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(goodX + 0.5, innerY + 0.5, goodW - 1, innerH - 1);

    // Zona dorada (PERFECTO)
    const perfX = innerX + Math.round(slash.perfectStart * innerW);
    const perfW = Math.max(6, Math.round((slash.perfectEnd - slash.perfectStart) * innerW));
    ctx.fillStyle = 'rgba(255, 223, 59, 0.68)';
    ctx.fillRect(perfX, innerY, perfW, innerH);
    ctx.strokeStyle = ext.perfectDodgeGold;
    ctx.lineWidth = 2;
    ctx.strokeRect(perfX + 0.5, innerY + 0.5, perfW - 1, innerH - 1);

    // Etiqueta PERFECTO centrada
    ctx.font = `bold 9px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#09090d';
    if (perfW >= 30) {
      ctx.fillText('PERF', perfX + perfW / 2, barY + barH / 2);
    }

    if (telegraphLeft > 0) {
      // Barra de cuenta regresiva durante "¡PREPÁRATE!" antes de soltar el cursor
      const maxTele = slash.index >= 1 ? 0.28 : 0.65;
      const ratio = clamp(1 - telegraphLeft / maxTele, 0, 1);
      ctx.fillStyle = 'rgba(255, 226, 74, 0.22)';
      ctx.fillRect(innerX, innerY, Math.round(innerW * ratio), innerH);
      const pillW = 136;
      const pillH = 22;
      ctx.fillStyle = 'rgba(6, 5, 11, 0.9)';
      ctx.fillRect(Math.round(barX + barW / 2 - pillW / 2), Math.round(barY + barH / 2 - pillH / 2), pillW, pillH);
      ctx.font = `bold 13px ${FONT_STACK}`;
      ctx.fillStyle = '#ffe24a';
      ctx.fillText('¡PREPÁRATE!', barX + barW / 2, barY + barH / 2);
    } else {
      // Cursor deslizante
      const cursorX = Math.round(innerX + clamp(slash.progress, 0, 1) * innerW);
      const cursorFlash = Math.floor(timeSec * 24) % 2 === 0;
      // Estela del cursor
      ctx.fillStyle = defense.feintPaused
        ? 'rgba(255, 70, 229, 0.4)'
        : 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(cursorX - 10, innerY, 10, innerH);

      // Barra blanca nítida del cursor
      ctx.fillStyle = cursorFlash ? '#ffffff' : '#28d8ff';
      ctx.fillRect(cursorX - 3, barY - 3, 6, barH + 6);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cursorX - 3, barY - 3, 6, barH + 6);
    }

    // Prompt limpio debajo de la barra (dentro de la caja despejada) sin colisionar con el título
    ctx.font = `bold 10px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(
      telegraphLeft > 0 ? 'ESPERA LA ZONA VERDE / DORADA' : '[ESPACIO / TOCA PARA ESQUIVAR]',
      box.x + box.w / 2,
      box.y + 10,
    );

    ctx.restore();
  }

  private renderDefenseFeedbackBanner(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    insideBox = false,
  ): void {
    const ext = getExtendedColors(theme);
    const text = state.defense.dodgeFeedback;
    const upper = text.toUpperCase();
    const isNegative = /IMPACTO|PRONTO|FINTA|GOLPE|DAÑO|FALLASTE/.test(upper);
    const isPerfect = upper.includes('PERFECT');
    const color = isNegative ? '#ff384c' : isPerfect ? ext.perfectDodgeGold : ext.goodDodgeGreen;

    ctx.save();
    ctx.font = `bold 15px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const x = state.box.x + state.box.w / 2;
    const y = insideBox ? state.box.y + state.box.h * 0.52 : state.box.y - 24;
    ctx.fillStyle = '#000000';
    ctx.fillText(text, x + 2, y + 2);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 7: BARRA DE ESTADO DE FRISK (HP + KR) Y BARRA DE TURNO DE SANS
  // --------------------------------------------------------------------------
  private renderFriskStatusBar(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const pal = getPalette(theme);
    const { frisk } = state;

    const stripX = FRISK_MENU_BAR_RECT.x;
    const stripW = FRISK_MENU_BAR_RECT.w;
    const rowY = 532;

    ctx.save();
    // Fondo sutil para máxima legibilidad sobre el suelo de mármol
    ctx.fillStyle = theme === 'classic-bw' ? 'rgba(0, 0, 0, 0.8)' : 'rgba(10, 6, 8, 0.72)';
    ctx.fillRect(stripX - 6, rowY - 12, stripW + 12, 38);

    ctx.font = `bold 15px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    // FRISK   LV 19
    ctx.fillStyle = pal.textPrimary;
    ctx.fillText('FRISK', stripX + 4, rowY);
    ctx.fillText(`LV ${frisk.lv}`, stripX + 94, rowY);

    // Etiqueta HP
    ctx.font = `bold 12px ${FONT_STACK}`;
    ctx.fillStyle = pal.textPrimary;
    ctx.fillText('HP', stripX + 188, rowY);

    // Barra HP amarilla + cola de veneno KR magenta
    const hpBarX = stripX + 216;
    const hpBarY = rowY - 9;
    const hpBarW = 196;
    const hpBarH = 18;

    const maxHp = Math.max(1, frisk.maxHp);
    const curHp = clamp(frisk.hp, 0, maxHp);
    const curKr = clamp(frisk.kr, 0, curHp);
    const safeHp = Math.max(0, curHp - curKr);

    const safeW = Math.round((safeHp / maxHp) * hpBarW);
    const totalHpW = Math.round((curHp / maxHp) * hpBarW);
    const krW = Math.max(0, totalHpW - safeW);

    // Fondo rojo (HP perdido)
    ctx.fillStyle = pal.hpBarBg;
    ctx.fillRect(hpBarX, hpBarY, hpBarW, hpBarH);

    // HP sano (amarillo Undertale)
    if (safeW > 0) {
      ctx.fillStyle = pal.hpBarFill;
      ctx.fillRect(hpBarX, hpBarY, safeW, hpBarH);
    }

    // Porción envenenada por KARMA (magenta pulsante)
    if (krW > 0) {
      const krPulse = 0.85 + 0.15 * Math.sin(timeSec * 14);
      ctx.fillStyle = pal.krFill;
      ctx.globalAlpha = krPulse;
      ctx.fillRect(hpBarX + safeW, hpBarY, krW, hpBarH);
      ctx.globalAlpha = 1;
    }

    // Marco sutil alrededor de la barra HP
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hpBarX + 0.5, hpBarY + 0.5, hpBarW - 1, hpBarH - 1);

    // Etiqueta KR + lectura numérica 78/92
    const hasKr = curKr > 0.5;
    ctx.font = `bold 14px ${FONT_STACK}`;
    ctx.fillStyle = hasKr ? pal.krFill : pal.textPrimary;
    if (hasKr) {
      ctx.fillText('KR', hpBarX + hpBarW + 10, rowY);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = hasKr ? pal.krFill : pal.textPrimary;
    ctx.fillText(
      `${Math.ceil(curHp)} / ${Math.round(maxHp)}`,
      stripX + stripW - 6,
      rowY,
    );

    // Barra de tiempo del turno de Sans (justo debajo de la barra de estado)
    const timerY = rowY + 15;
    const timerH = 7;
    ctx.fillStyle = '#15151f';
    ctx.fillRect(stripX, timerY, stripW, timerH);

    if (state.phase === 'sans_turn') {
      const ratio = clamp(state.turnTimeLeft / Math.max(0.1, state.turnDuration), 0, 1);
      const fillColor = state.lastBreath.active
        ? '#ffcf48'
        : ratio < 0.25
          ? '#ff9422'
          : pal.staminaFill;
      ctx.fillStyle = fillColor;
      ctx.fillRect(stripX, timerY, Math.round(stripW * ratio), timerH);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(stripX, timerY, Math.round(stripW * ratio), 2);
    } else {
      // Barra de fase activa (Menú de Frisk / Ataque de Frisk / Piedad)
      let phaseLabel = '';
      let barColor = '#666678';
      if (state.phase === 'frisk_menu') {
        phaseLabel = 'TURNO DE FRISK — ¡SABOTEA SU MENÚ!';
        barColor = '#ff9422';
      } else if (state.phase === 'frisk_attack') {
        phaseLabel = '¡FRISK ATACA — ESQUIVA A TIEMPO!';
        barColor = '#ff2838';
      } else if (state.phase === 'mercy_offer') {
        phaseLabel = 'OFERTA DE PIEDAD — ESPERANDO A FRISK...';
        barColor = '#ffdf3b';
      } else if (state.phase === 'dunked_on') {
        phaseLabel = '¡APLASTADO! (GET DUNKED ON)';
        barColor = '#28d8ff';
      } else if (state.phase === 'last_breath_cinematic') {
        phaseLabel = 'ÚLTIMO ALIENTO — FRACTURA TEMPORAL';
        barColor = '#ffdf3b';
      }

      if (phaseLabel) {
        ctx.fillStyle = barColor;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(stripX, timerY, stripW, timerH);
        ctx.globalAlpha = 1;
        ctx.font = `bold 9px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = barColor;
        ctx.fillText(phaseLabel, stripX + stripW / 2, timerY + 3.5);
      }
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 8: 4 BOTONES DE MENÚ DE FRISK + CURSOR ALMA + HUESOS DE SABOTAJE
  // --------------------------------------------------------------------------
  private renderFriskMenuBar(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const ext = getExtendedColors(theme);
    const r = FRISK_MENU_BAR_RECT;
    const gap = 12;
    const btnW = Math.floor((r.w - gap * 3) / 4);
    const btnH = r.h;
    const { frisk, phase } = state;

    ctx.save();

    for (let i = 0; i < 4; i++) {
      const bx = r.x + i * (btnW + gap);
      const by = r.y;

      const isSelected =
        (phase === 'frisk_menu' && frisk.selectedMenuIndex === i) ||
        (phase === 'mercy_offer' && i === 3);

      const borderColor = isSelected ? ext.menuActiveBorder : ext.menuIdleBorder;
      const textColor = isSelected ? ext.menuActiveText : ext.menuIdleText;

      // Fondo negro del botón
      ctx.fillStyle = '#040408';
      ctx.fillRect(bx, by, btnW, btnH);

      if (isSelected) {
        const pulse = 0.12 + 0.08 * Math.sin(timeSec * 10);
        ctx.fillStyle = `rgba(255, 235, 60, ${pulse.toFixed(3)})`;
        ctx.fillRect(bx + 2, by + 2, btnW - 4, btnH - 4);
      }

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.strokeRect(bx + 1, by + 1, btnW - 2, btnH - 2);

      // Icono pixel art del botón (izquierda)
      drawMenuButtonIcon(ctx, MENU_ICON_IDS[i], bx + 12, by + 12, textColor, 1.5);

      // Etiqueta del botón (LUCHAR, ACTUAR, OBJETO, PIEDAD)
      ctx.font = `bold 15px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      ctx.fillText(FRISK_MENU_LABELS[i], bx + 44, by + btnH / 2 + 1);
    }

    // Cursor alma deslizándose sobre el menú durante frisk_menu / mercy_offer
    if (phase === 'frisk_menu' || phase === 'mercy_offer') {
      const normX = phase === 'mercy_offer' ? 0.875 : clamp(frisk.menuCursorX, 0.04, 0.96);
      const cursorX = r.x + normX * r.w;
      const cursorY = r.y + btnH / 2;
      drawSoulHeartSprite(ctx, cursorX, cursorY, 'red', theme, {
        scale: 1.05,
        hurtFlash: state.soul.hurtFlash,
        timeSec,
      });
    }

    // Huesos de sabotaje (state.menuBones) cruzando los botones del menú!
    if (state.menuBones.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x - 4, r.y - 6, r.w + 8, r.h + 12);
      ctx.clip();

      for (const mb of state.menuBones) {
        const bw = Math.max(14, mb.width * r.w);
        const bx = r.x + mb.x * r.w - bw / 2;
        const bh = r.h + 6;
        drawPixelBone(ctx, bx, r.y - 3, bw, bh, 'white', theme, 1);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 9: BURBUJA DE DIÁLOGO AUTÉNTICA ESTILO UNDERTALE
  // --------------------------------------------------------------------------
  private renderDialogueBubble(
    ctx: CanvasRenderingContext2D,
    dialogue: DialogueBoxState,
    theme: VisualTheme,
    timeSec: number,
  ): void {
    const ext = getExtendedColors(theme);
    const visibleText = dialogue.fullText.slice(0, Math.max(0, Math.floor(dialogue.visibleChars)));

    ctx.save();

    const isSans = dialogue.speaker === 'sans';
    const isFriskOrChara = dialogue.speaker === 'frisk' || dialogue.speaker === 'chara';
    const isGaster = dialogue.speaker === 'gaster';

    // Geometría de burbuja sin tapar a Frisk ni la Caja de Batalla
    let bx = 224;
    let by = 14;
    let bw = 512;

    if (isSans) {
      bx = SANS_PORTRAIT_RECT.x + SANS_PORTRAIT_RECT.w + 14;
      by = SANS_PORTRAIT_RECT.y + 4;
      bw = 204;
    } else if (isFriskOrChara) {
      bx = 532;
      by = 98;
      bw = 188;
    }

    const fontSize = isSans || isFriskOrChara ? 11 : 12;
    const lineH = fontSize + 5;
    ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    const prefix = dialogue.speaker === 'narrator' ? '* ' : '';
    const maxLines = isSans || isFriskOrChara ? 7 : 3;
    const fullLines = wrapTextLines(ctx, `${prefix}${dialogue.fullText}`, bw - 20, maxLines);
    const lines = wrapTextLines(ctx, `${prefix}${visibleText}`, bw - 20, maxLines);
    const bh = isSans || isFriskOrChara
      ? Math.max(82, Math.min(138, fullLines.length * lineH + 20))
      : Math.max(50, Math.min(72, fullLines.length * lineH + 18));

    const glitchX =
      dialogue.glitch && Math.sin(timeSec * 45) > 0.65
        ? Math.round(Math.sin(timeSec * 97) * 3)
        : 0;
    const glitchY =
      dialogue.glitch && Math.cos(timeSec * 37) > 0.72
        ? Math.round(Math.cos(timeSec * 81) * 2)
        : 0;

    const rx = bx + glitchX;
    const ry = by + glitchY;

    // Estilo de burbuja según hablante
    const fill = isGaster
      ? '#06060b'
      : dialogue.speaker === 'narrator'
        ? '#05050a'
        : ext.bubbleFill;
    const stroke = isGaster
      ? '#28d8ff'
      : dialogue.speaker === 'narrator'
        ? '#ffffff'
        : ext.bubbleBorder;
    const textColor = isGaster
      ? '#d8f6ff'
      : dialogue.speaker === 'narrator'
        ? '#ffffff'
        : dialogue.speaker === 'chara'
          ? '#b80a1c'
          : ext.bubbleText;

    // Fondo pixel-rounded de la burbuja
    ctx.fillStyle = fill;
    ctx.fillRect(rx + 4, ry, bw - 8, bh);
    ctx.fillRect(rx, ry + 4, bw, bh - 8);

    // Contorno nítido pixelado
    ctx.fillStyle = stroke;
    ctx.fillRect(rx + 4, ry, bw - 8, 3);
    ctx.fillRect(rx + 4, ry + bh - 3, bw - 8, 3);
    ctx.fillRect(rx, ry + 4, 3, bh - 8);
    ctx.fillRect(rx + bw - 3, ry + 4, 3, bh - 8);
    ctx.fillRect(rx + 2, ry + 2, 3, 3);
    ctx.fillRect(rx + bw - 5, ry + 2, 3, 3);
    ctx.fillRect(rx + 2, ry + bh - 5, 3, 3);
    ctx.fillRect(rx + bw - 5, ry + bh - 5, 3, 3);

    // Cola de burbuja apuntando a Sans o a Frisk
    if (isSans || isFriskOrChara) {
      const tailY = ry + 34;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(rx + 2, tailY - 8);
      ctx.lineTo(rx - 13, tailY + 2);
      ctx.lineTo(rx + 2, tailY + 11);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(rx, tailY - 8);
      ctx.lineTo(rx - 13, tailY + 2);
      ctx.lineTo(rx, tailY + 11);
      ctx.stroke();
    }

    // Texto progresivo tipo máquina de escribir
    ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    for (let i = 0; i < lines.length; i++) {
      const tx = rx + 10;
      const ty = ry + 10 + i * lineH;

      // Efecto cromático glitch cuando dialogue.glitch está activo
      if (dialogue.glitch) {
        ctx.fillStyle = 'rgba(40, 216, 255, 0.55)';
        ctx.fillText(lines[i], tx - 2, ty);
        ctx.fillStyle = 'rgba(255, 30, 56, 0.55)';
        ctx.fillText(lines[i], tx + 2, ty);
      }

      ctx.fillStyle = textColor;
      ctx.fillText(lines[i], tx, ty);
    }

    // Líneas de estática si dialogue.glitch
    if (dialogue.glitch && Math.floor(timeSec * 20) % 3 === 0) {
      const barY = ry + 8 + ((Math.floor(timeSec * 53) * 13) % Math.max(12, bh - 16));
      ctx.fillStyle = 'rgba(40, 216, 255, 0.25)';
      ctx.fillRect(rx + 4, barY, bw - 8, 3);
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAPA 10: PARTÍCULAS, TEXTOS FLOTANTES Y FILTRO CRT OPCIONAL
  // --------------------------------------------------------------------------
  private renderParticles(ctx: CanvasRenderingContext2D, state: BattleState): void {
    if (state.particles.length === 0) return;

    ctx.save();
    for (const p of state.particles) {
      const alpha = clamp(p.life / Math.max(0.01, p.maxLife), 0, 1);
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const sz = Math.max(2, Math.round(p.size));
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
    }
    ctx.restore();
  }

  private renderFloatingTexts(ctx: CanvasRenderingContext2D, state: BattleState): void {
    if (state.floatingTexts.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const ft of state.floatingTexts) {
      const lifeRatio = clamp(ft.life / Math.max(0.01, ft.maxLife), 0, 1);
      const alpha = lifeRatio < 0.25 ? lifeRatio / 0.25 : 1;
      const pop = lifeRatio > 0.85 ? 1 + (1 - lifeRatio) * 1.4 : 1;
      const fontSize = Math.max(12, Math.round(18 * (ft.scale || 1) * pop));

      ctx.globalAlpha = alpha;
      ctx.font = `bold ${fontSize}px ${FONT_STACK}`;

      const x = Math.round(ft.x);
      const y = Math.round(ft.y);

      // Contorno negro nítido de 2px estilo números de daño de Undertale
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, x - 2, y);
      ctx.fillText(ft.text, x + 2, y);
      ctx.fillText(ft.text, x, y - 2);
      ctx.fillText(ft.text, x, y + 2);
      ctx.fillText(ft.text, x + 2, y + 2);

      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    }

    ctx.restore();
  }

  private renderCrtOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    // Scanlines horizontales discretas cada 4px
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    for (let y = 0; y < LOGICAL_HEIGHT; y += 4) {
      ctx.fillRect(0, y, LOGICAL_WIDTH, 1);
    }

    // Banda sutil de refresco descendente
    const sweepY = Math.floor((timeSec * 72) % LOGICAL_HEIGHT);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fillRect(0, sweepY, LOGICAL_WIDTH, 26);

    // Viñeta de bordes CRT
    const vig = ctx.createRadialGradient(
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2,
      LOGICAL_WIDTH * 0.36,
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2,
      LOGICAL_WIDTH * 0.62,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.restore();
  }
}
