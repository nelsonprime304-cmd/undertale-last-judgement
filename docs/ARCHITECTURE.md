# Arquitectura Multiversal — UNDERTALE: LAST JUDGEMENT

Este documento define los contratos técnicos y cimientos modulares que permiten que la **Fase 1 (Batalla POV de Sans en la Instancia Principal `LT-000`)** escale sin reescrituras hacia **AUs de la comunidad**, **mapas 2D amplios (`Overworld2D`)** y el **modo jugable clásico de Undertale (`classic-soul`)**.

---

## Principios de Ingeniería

1. **Simulación pura separada del render y del audio:** Todo `src/battle/` y `src/ai/` corre en TypeScript puro a 60Hz deterministas (`FIXED_DT = 1/60`) sin depender del DOM ni de `<canvas>`. Esto permite probar la IA adaptativa, KARMA, colisiones, defensa y el ciclo de Resets/Último Aliento con Vitest en milisegundos.
2. **Motor Dual de Combate (`BattleMode`):**
   - `'sans-pov'`: El jugador controla el arsenal de Sans (huesos, Gaster Blasters, Soul Slam 4D, ataques al menú, PERDONAR/traición y combos del Editor) mientras `FriskBrain` controla el alma humana y aprende entre rondas.
   - `'classic-soul'`: Contrato listo en `src/core/types.ts` y `src/aus/types.ts` para que en Fases 2–5 el jugador controle directamente el Alma contra jefes de otros AUs reutilizando la misma física de caja, proyectiles, KARMA y audio.
3. **Registro de AUs (`AURegistry`) y Packs de Assets (`AssetPackRegistry`):**
   - Cada AU registra su `AUDefinition` (paleta, modificadores de combate, reglas de alma, lista de jefes, mapas 2D y hooks narrativos).
   - `AssetPackRegistry` provee pixel art multiparte procedural por defecto y permite inyectar spritesheets/audio externos por AU sin tocar el renderizador.
4. **Esquema de Mapa 2D Amplio (`src/overworld/types.ts`):**
   - Diseñado por chunks/zonas (`OverworldMap2D`, `MapChunk`, `TileLayer`, `CollisionMask`, `WorldEntity`, `PortalTrigger`, `EncounterZone`) para soportar Snowdin completo (Dusttale / Horrortale / Underfell), el Último Corredor + Taller Secreto y el Nexo del Garabato.
5. **Entrada Unificada PC + Táctil (`src/core/input.ts`):**
   - Teclado + Ratón + HUD táctil dedicado normalizan acciones hacia el mismo comando de batalla (`CastAttackCommand`, `SoulSlamCommand`, `DodgeCommand`, `MenuSabotageCommand`).

---

## Flujo de Módulos

```text
src/core/        -> Tipos globales, 60Hz loop, EventBus, Input PC+Touch, Storage persistente
src/aus/         -> AURegistry, AUDefinition, LT-000 completo + manifiestos de 6 AUs clave
src/overworld/   -> Contratos de mapa 2D extenso (chunks, colisiones, NPCs, portales)
src/battle/      -> Estado puro, física 4D de caja/alma, proyectiles, KARMA, defensa híbrida,
                    Último Aliento y Editor de Patrones/Combos
src/ai/          -> FriskBrain: SpatialMemory (heatmap), PatternAdaptation (anti-spam),
                    InventoryPlanner (ítems canónicos) y MentalModel (Frisk -> Chara + Instinto)
src/data/        -> Diálogos en español reactivos y presets de patrones canónicos
src/render/      -> AssetPackRegistry, paletas (Corredor Iluminado / Clásico B&N),
                    sprites pixel art multiparte, fondo del Corredor y compositor Canvas 60fps
src/audio/       -> Sintetizador Web Audio (música dinámica por capas, voces Sans/Chara/Gaster, SFX)
src/ui/          -> HUD táctico, Editor visual de Patrones, panel Sandbox y controles táctiles
```

---

## Cómo Añadir un Nuevo AU en Fases Futuras

1. Crear una carpeta en `src/aus/<au-id>/index.ts` exportando un `AUDefinition`.
2. Registrar el AU en `src/aus/registry.ts`.
3. (Opcional) Registrar un `AssetPack` en `src/render/assetPacks.ts` para sobrescribir sprites o pistas musicales.
4. Añadir sus mapas 2D siguiendo `OverworldMap2D` en `src/overworld/types.ts` y conectar el `PortalTrigger` desde la brecha correspondiente del Corredor.
