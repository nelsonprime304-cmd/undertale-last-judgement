import type { AUDefinition } from '../types';

export const CLASSIC_LT000_AU: AUDefinition = {
  id: 'lt-000-classic',
  name: 'Instancia Principal — El Último Corredor',
  subtitle: 'Línea Temporal #000 (Sans POV)',
  code: 'LT-000',
  phaseTarget: 1,
  playableNow: true,
  supportedBattleModes: ['sans-pov', 'classic-soul'],
  defaultBattleMode: 'sans-pov',
  teaserDescription:
    'La batalla original contra el humano en el Último Corredor, vivida desde los huesos cansados de Sans. Frisk recuerda cada muerte y se adapta hasta el último aliento.',
  connectionToMain:
    'Ancla central de toda la red temporal. Cada RESET forzado en este corredor aumenta la Tensión Temporal y agrieta la membrana que separa los demás AUs.',
  palette: {
    accentPrimary: '#38d9ff',
    accentSecondary: '#ffaa22',
    corridorGlow: '#f2b84b',
    crackColor: '#ffe37a',
  },
  assetPackId: 'pack-lt000-default',
  overworldMaps: [
    {
      id: 'map-lt000-corridor',
      name: 'Último Corredor',
      widthTiles: 96,
      heightTiles: 18,
      phaseTarget: 2,
    },
    {
      id: 'map-lt000-workshop',
      name: 'Taller Secreto de Sans',
      widthTiles: 28,
      heightTiles: 22,
      phaseTarget: 2,
    },
  ],
  breachCondition: 'Disponible desde el inicio (Instancia Principal).',
  loreEntries: [
    {
      id: 'lt000-corridor',
      title: 'Registro #000 — El Pasillo Dorado',
      unlockHint: 'Disponible desde el inicio.',
      auId: 'lt-000-classic',
      body: [
        'Los ventanales dejan pasar la misma luz tibia de siempre, pero el polvo en las botas del humano ya no se limpia entre reinicios.',
        'Mis lecturas en el taller indicaban saltos de línea temporal que terminaban de golpe. Ahora... rebotan contra este pasillo una y otra vez.',
      ],
    },
    {
      id: 'lt000-machine',
      title: 'Nota del Taller — La Máquina Cubierta',
      unlockHint: 'Derrota a Frisk 2 veces para notar las distorsiones.',
      auId: 'lt-000-classic',
      body: [
        'No pude arreglarla. Al menos no para volver atrás. Pero las agujas empezaron a moverse solas cuando el niño cargó su partida por tercera vez.',
        'Hay una foto en el cajón. Tres personas sonriendo. Dice "no lo olvides". Todavía no sé si era un recuerdo... o una advertencia.',
      ],
    },
    {
      id: 'lt000-dunked',
      title: 'Anomalía de Piedad — Memoria Muscular',
      unlockHint: 'Engaña a Frisk con PERDONAR y observa cómo reacciona después.',
      auId: 'lt-000-classic',
      body: [
        'La primera vez dudó. Creyó que bajaría la guardia de verdad. Fue casi fácil.',
        'La segunda vez ni siquiera miró el botón amarillo. Su mirada fue directo a mis manos. No está jugando conmigo: me está estudiando.',
      ],
    },
    {
      id: 'lt000-fracture',
      title: 'Entrada 17-B — Eco en el Último Aliento',
      unlockHint: 'Alcanza la fase de Último Aliento y abre la Brecha #01.',
      auId: 'lt-000-classic',
      corrupted: true,
      body: [
        'OSCURO. MÁS OSCURO. AÚN MÁS OSCURO. LA FRACTURA EN EL CORREDOR SIGUE CRECIENDO.',
        'Cuando el segundo corte debió partirme en dos, algo sostuvo mi último punto de vida desde el otro lado de la grieta. Vi nieve manchada de ceniza, un cielo rojo... y alguien más mirando desde la tinta.',
      ],
    },
  ],
};
