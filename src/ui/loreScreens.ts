import { auRegistry } from '../aus/registry';
import type { TimelineMetrics } from '../core/types';

export interface LoreScreensCallbacks {
  onBackToTitle: () => void;
  onStartJudgement: () => void;
  onResetAllProgress: () => void;
}

export function renderJournalScreen(
  container: HTMLElement,
  metrics: TimelineMetrics,
  cb: LoreScreensCallbacks,
): void {
  const allLore = auRegistry.listAllLore();
  const unlockedSet = new Set(metrics.loreEntriesUnlocked);

  const cardsHtml = allLore
    .map((entry) => {
      const unlocked = unlockedSet.has(entry.id);
      const cls = `lore-card${entry.corrupted ? ' corrupted' : ''}`;
      if (!unlocked) {
        return `
          <article class="${cls}">
            <span class="breach-badge" style="color:#8f96a6">ARCHIVO SELLADO</span>
            <h3>${entry.title}</h3>
            <p style="color:#8f96a6;font-size:12px;">* Pista: ${entry.unlockHint}</p>
          </article>
        `;
      }
      const paragraphs = entry.body
        .map((line) => `<p style="font-size:13px;line-height:1.6;color:#eceef5;">* ${line}</p>`)
        .join('');
      return `
        <article class="${cls}">
          <span class="breach-badge" style="color:${entry.corrupted ? '#ff4a4a' : '#ffe24a'}">
            ${entry.corrupted ? 'REGISTRO CORRUPTO' : 'DESBLOQUEADO'}
          </span>
          <h3>${entry.title}</h3>
          ${paragraphs}
        </article>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="ut-modal">
      <div class="ut-modal-header">
        <div>
          <h2>DIARIO DE RESETS Y LORE · LT-000</h2>
          <p style="font-size:12px;color:#9da3b0;margin-top:4px;">
            Lecturas residuales de la máquina del taller · Valor FUN actual: <strong style="color:#ffe24a">${metrics.funValue}</strong>
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="journal-btn-back" class="ut-mini-btn" type="button">← VOLVER AL TÍTULO</button>
          <button id="journal-btn-wipe" class="ut-mini-btn ut-btn-danger" type="button">BORRAR LÍNEA TEMPORAL</button>
        </div>
      </div>

      <div class="title-stats-strip" style="margin-top:0;">
        <span>Resets registrados: <strong>${metrics.totalResets}</strong></span>
        <span>Muertes de Frisk: <strong>${metrics.friskKills}</strong></span>
        <span>"Get Dunked On": <strong>${metrics.dunkedOnCount}</strong></span>
        <span>Esquives perfectos: <strong>${metrics.perfectDodges}</strong></span>
        <span>Último Aliento: <strong>${metrics.lastBreathTriggered}</strong></span>
        <span>Tensión Temporal: <strong style="color:#ffe24a">${Math.round(metrics.temporalTension)}%</strong></span>
      </div>

      <div style="display:grid;gap:12px;">
        ${cardsHtml}
      </div>
    </div>
  `;

  container.querySelector('#journal-btn-back')?.addEventListener('click', () => cb.onBackToTitle());
  let wipeArmed = false;
  const wipeBtn = container.querySelector('#journal-btn-wipe') as HTMLButtonElement | null;
  wipeBtn?.addEventListener('click', () => {
    if (!wipeArmed) {
      wipeArmed = true;
      wipeBtn.textContent = '¿SEGURO? PULSA OTRA VEZ';
      return;
    }
    cb.onResetAllProgress();
  });
}

export function renderBreachesScreen(
  container: HTMLElement,
  metrics: TimelineMetrics,
  cb: LoreScreensCallbacks,
): void {
  const aus = auRegistry.listAll();

  const cardsHtml = aus
    .map((au) => {
      const isBreach01Ready = au.id === 'au-last-breath' && metrics.breach01Unlocked;
      const statusText = au.playableNow
        ? 'INSTANCIA ACTIVA (FASE 1)'
        : isBreach01Ready
          ? 'BRECHA ABIERTA · PRÓXIMO EN FASE 2'
          : `EN HOJA DE RUTA · FASE ${au.phaseTarget}`;
      const statusColor = au.playableNow ? '#ffe24a' : isBreach01Ready ? '#28d8ff' : '#8f96a6';
      const cardClass = `breach-card${au.playableNow ? ' playable' : isBreach01Ready ? ' unlocked' : ''}`;
      const modes = au.supportedBattleModes
        .map((m) => (m === 'sans-pov' ? 'POV Sans' : 'Modo Clásico (Alma)'))
        .join(' + ');
      const maps = au.overworldMaps
        .map((m) => `${m.name} (${m.widthTiles}×${m.heightTiles} tiles)`)
        .join(' · ');

      return `
        <article class="${cardClass}" style="border-left: 5px solid ${au.palette.accentPrimary};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="breach-badge" style="color:${statusColor}">${au.code} · ${statusText}</span>
            <span style="font-size:11px;color:#9da3b0;">Modos: <strong style="color:#f7f7f2">${modes}</strong></span>
          </div>
          <h3 style="font-size:16px;color:#fff;">${au.name}</h3>
          <p style="font-size:12px;color:#ffe24a;">${au.subtitle}</p>
          <p style="font-size:12px;line-height:1.55;color:#dce0ec;">${au.teaserDescription}</p>
          <p style="font-size:11px;color:#9da3b0;"><strong>Conexión con LT-000:</strong> ${au.connectionToMain}</p>
          <p style="font-size:11px;color:#9da3b0;"><strong>Mapas 2D previstos:</strong> ${maps}</p>
          ${
            au.playableNow
              ? `<div style="margin-top:4px;"><button class="ut-mini-btn active" data-play-au="lt-000" type="button">▶ ENTRAR AL JUICIO EN LT-000</button></div>`
              : `<p style="font-size:11px;color:${statusColor};">* Condición: ${au.breachCondition}</p>`
          }
        </article>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="ut-modal">
      <div class="ut-modal-header">
        <div>
          <h2>RED DE BRECHAS MULTIVERSALES (AUs)</h2>
          <p style="font-size:12px;color:#9da3b0;margin-top:4px;">
            Cimientos registrados en AURegistry · Tensión actual en LT-000: <strong style="color:#ffe24a">${Math.round(metrics.temporalTension)}%</strong>
            ${metrics.breach01Unlocked ? ' · <strong style="color:#28d8ff">¡BRECHA #01 FRACTURADA!</strong>' : ''}
          </p>
        </div>
        <button id="breaches-btn-back" class="ut-mini-btn" type="button">← VOLVER AL TÍTULO</button>
      </div>

      <div style="display:grid;gap:12px;">
        ${cardsHtml}
      </div>
    </div>
  `;

  container.querySelector('#breaches-btn-back')?.addEventListener('click', () => cb.onBackToTitle());
  container.querySelector('[data-play-au="lt-000"]')?.addEventListener('click', () => cb.onStartJudgement());
}
