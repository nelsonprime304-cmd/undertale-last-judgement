# Hoja de Ruta por Fases — UNDERTALE: LAST JUDGEMENT

Diseñada para avanzar con calidad artesanal en bloques cerrados y verificables.

## Fase 0 + Fase 1 (Completada en este hito)
- **Cimientos Multiversales:** Motor TypeScript desacoplado (`core/`, `aus/`, `overworld/types.ts`, `render/assetPacks.ts`).
- **Batalla Original POV Sans (`LT-000`) 100% Jugable:**
  - **Modo Juicio (Historia)** con ciclo de Resets, Tensión Temporal, ataques al menú, trampa `PERDONAR` (*Get Dunked On*), fatiga y clímax **Último Aliento** que registra la **Brecha #01**.
  - **Modo Sandbox** configurable (HP/LV de Frisk, inventario, nivel inicial de IA, estamina infinita, fase Normal/Cansado/Último Aliento).
  - **Editor Visual de Patrones / Combos en la Caja** con línea de tiempo, presets canónicos editables, prueba inmediata contra la IA y persistencia en `localStorage`.
  - **IA Adaptativa Real de Frisk (`FriskBrain`):** memoria espacial, anti-spam por familia de ataque, gestor táctico de inventario canónico, evolución Frisk → Chara y panel diegético **Instinto de Sans**.
  - **Defensa Híbrida Táctica:** esquive interactivo con timing/dirección, fintas y Doble Tajo.
  - **Pixel Art Detallado Dual:** vista **Corredor del Juicio Iluminado** y vista **Clásico B&N**, sprites multiparte de Frisk Jefe y retrato animado de Sans.
  - **Audio Web Audio Dinámico:** música por capas, voces de Sans/Chara/Gaster y SFX completos.
  - **Controles PC + HUD Táctil dedicado para Móvil/Tablet.**

## Fase 2 — Overworld 2D Amplio + Primer AU Jugable (*Last Breath* & Taller de Sans)
- Motor de exploración 2D por chunks (`Overworld2DEngine`), cámara suave, colisiones, NPCs, diálogos e interacciones.
- Mapa 2D jugable del **Último Corredor + Taller Secreto de Sans** (la máquina rota y notas de lore).
- Desbloqueo jugable de la **Brecha #01: Undertale: Last Breath** (combate multifase con grietas activas e intervención de Gaster).

## Fase 3 — Modo Undertale Clásico (`classic-soul`) + *Underfell* y *Underswap / Disbelief*
- Activación completa del modo `classic-soul` (controlando el Alma con teclado/táctil) reutilizando el motor de física y proyectiles.
- Combates y mapas 2D de *Underfell* y *Disbelief Papyrus*.

## Fase 4 — Expansión de Mapas 2D Extensos (*Dusttale* y *Horrortale*)
- Mapa 2D ancho y largo de **Snowdin** en dos variantes radicales: cacería/LV + alucinaciones de Papyrus (*Dusttale*) y supervivencia oscura con recursos limitados (*Horrortale*).

## Fase 5 — Convergencia Multiversal (*X-Tale / Underverse*) y Packs de Comunidad
- Mecánicas meta de `OVERWRITE`, hilos de Error y portales de Ink.
- Importador de **AU Packs** (JSON + spritesheets + audio externo) para añadir cualquier AU de la comunidad.
