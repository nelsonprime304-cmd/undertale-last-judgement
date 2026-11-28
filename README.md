# UNDERTALE: LAST JUDGEMENT

> **Batalla de Sans jugada desde el POV de Sans contra un Frisk con IA adaptativa que recuerda cada muerte hasta el último aliento — construida sobre cimientos modulares para AUs de la comunidad, mapas 2D amplios y modo Undertale clásico.**

---

## Características de Fase 1 (Instancia Principal `LT-000`)

- **Combate Híbrido POV Sans:** Lanza **Huesos** (blancos, azules y naranjas), apunta **Gaster Blasters** en cualquier ángulo, ejecuta **Soul Slam 4D** con Alma Azul, **Sabotea el Menú de Frisk** y tiende la trampa **`PERDONAR` (*Get Dunked On*)** en tiempo real.
- **Editor Visual de Patrones y Combos en la Caja:** Diseña coreografías con línea de tiempo (`0.0s–6.0s`), usa 5 presets canónicos editables, guarda/exporta en JSON y pruébalos al instante contra la IA real de Frisk.
- **IA Adaptativa Real (`FriskBrain`):**
  - **Memoria espacial (`SpatialMemory` 8×6):** Recuerda dónde murió o recibió daño y evita esas zonas.
  - **Anti-Spam por familia y patrón:** Repetir el mismo truco acelera su predicción; mezclar mecánicas la descoloca.
  - **Gestión táctica de inventario canónico:** *Tarta de Caramelo y Canela*, *Fideos Instantáneos*, *Filete con Cara*, *Héroes Legendarios* y *Trozos de Muñeco de Nieve*.
  - **Evolución mental (`Frisk → Chara`):** Deja de caer en `PERDONAR`, esquiva ataques al menú y ejecuta **fintas + Doble Tajo**.
  - **Panel diegético *Instinto de Sans*:** Muestra en tiempo real qué aprendió el humano.
- **Defensa Híbrida + Giro *Último Aliento*:** Esquive reactivo con ventana perfecta, fatiga progresiva y secuencia cinematográfica de **Último Aliento** (`HP 0.0001`) que fractura el Corredor y desbloquea la **Brecha #01** hacia el Multiverso de AUs.
- **Pixel Art Detallado Dual:** Alterna con `V` entre **Corredor del Juicio Iluminado** y **Clásico Blanco y Negro**, con sprite multiparte de Frisk Jefe y retrato animado de Sans.
- **Audio Procedural Web Audio API:** Banda sonora dinámica por capas, voces de diálogo auténticas (Sans, Frisk/Chara, Gaster) y 21 SFX sin archivos externos.
- **Controles Completos PC (Teclado + Ratón) + HUD Táctil Dedicado para Móvil/Tablet.**

---

## Comandos

```bash
npm install          # Instalar dependencias
npm run dev          # Servidor local (Vite)
npm test             # Suite de pruebas automatizadas (Vitest)
npm run typecheck    # Verificación estricta de TypeScript
npm run build        # Build de producción en dist/
npm run build:single # Build HTML autocontenido en dist-single/index.html
```

---

## Documentación del Proyecto

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Cimientos multiversales (`AURegistry`, `Overworld2D`, `BattleMode`).
- [docs/LORE_BIBLE.md](docs/LORE_BIBLE.md) — Biblia de lore conector (*La Fractura del Corredor*).
- [docs/ROADMAP.md](docs/ROADMAP.md) — Hoja de ruta de Fases 0 a 5 (Last Breath, Dusttale, Underfell, Disbelief, Horrortale, X-Tale).
