import type { BattleState } from '../battle/types';

export interface DialogueLine {
  speaker: 'sans' | 'frisk' | 'chara' | 'gaster' | 'narrator';
  text: string;
  glitch?: boolean;
  duration?: number;
}

function estimateDuration(text: string, extra = 0): number {
  const computed = 1.6 + text.length * 0.032 + extra;
  return Number(Math.min(5.6, Math.max(2.6, computed)).toFixed(2));
}

function makeLine(
  speaker: DialogueLine['speaker'],
  text: string,
  options?: { glitch?: boolean; duration?: number }
): DialogueLine {
  return {
    speaker,
    text,
    ...(options?.glitch ? { glitch: true } : {}),
    duration: options?.duration ?? estimateDuration(text, options?.glitch ? 0.45 : 0),
  };
}

function pickFrom<T>(pool: readonly T[], seed?: number): T {
  if (seed !== undefined && Number.isFinite(seed)) {
    const idx = Math.abs(Math.floor(seed)) % pool.length;
    return pool[idx];
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Diálogo de apertura de cada ronda/intento en el Último Corredor.
 * Evoluciona con los resets y reacciona de forma sutil al valor FUN.
 */
export function pickIntroDialogue(roundNumber: number, resets: number, funValue: number): DialogueLine {
  const effectiveAttempt = Math.max(roundNumber, resets + 1);

  if (funValue === 66 && effectiveAttempt >= 2) {
    return makeLine(
      'sans',
      'espera... ¿escuchaste eso detrás de la columna? nah... seguro es la máquina del taller otra vez.',
      { glitch: true }
    );
  }

  if (effectiveAttempt <= 1) {
    return makeLine(
      'sans',
      'hace un hermoso día afuera. los pájaros cantan, las flores florecen... en días así, niños como tú deberían arder en el infierno.'
    );
  }

  if (effectiveAttempt === 2) {
    return makeLine(
      'sans',
      'esa expresión... es la cara de alguien que ya murió una vez aquí. qué pena. sigamos entonces.'
    );
  }

  if (effectiveAttempt === 3) {
    return makeLine(
      'sans',
      'dos veces seguidas. empiezas a mover los pies antes de que yo levante la mano... je. aprendes rápido, ¿eh?'
    );
  }

  if (effectiveAttempt === 4) {
    return makeLine(
      'sans',
      'tres muertes y todavía vuelves. allá en el taller las agujas de la máquina ya ni se detienen... el pasillo está empezando a rechinar.'
    );
  }

  if (effectiveAttempt === 5) {
    return makeLine(
      'sans',
      'cuatro reinicios... huele a ceniza y nieve quemada detrás de esos ventanales. no me digas que estamos raspando otro pasillo.'
    );
  }

  const veteranLines: readonly DialogueLine[] = [
    makeLine(
      'sans',
      `ronda ${effectiveAttempt}... ya perdí la cuenta de cuántas veces te detuve aquí. y aun así, sigues cargando el mismo segundo.`
    ),
    makeLine(
      'sans',
      'ya ni miras el suelo dorado. solo miras mis manos. supongo que eso significa que tendré que improvisar un poco más.'
    ),
    makeLine(
      'sans',
      'en el cajón del taller hay una foto de tres personas sonriendo... dice "no lo olvides". me pregunto cuánto falta para que se borre.'
    ),
    makeLine(
      'chara',
      'Cada vez que recargamos, tus huesos pesan un poco más. Ya sabemos exactamente cuándo parpadeas.'
    ),
  ];

  return pickFrom(veteranLines, effectiveAttempt + funValue);
}

/**
 * Comentario contextual durante la batalla según la fatiga de Sans, adaptación de Frisk,
 * anomalías temporales, vida del humano o spam de ataques.
 */
export function pickTurnComment(state: BattleState): DialogueLine {
  const { sans, frisk, adaptationReport, lastBreath, turnNumber, roundNumber, funAnomalyType } = state;

  if (lastBreath.active) {
    const lbLines: readonly DialogueLine[] = [
      makeLine('sans', 'todavía sigo de pie... aunque no estoy del todo seguro de ser solo yo quien me sostiene.', {
        glitch: true,
      }),
      makeLine('gaster', 'LECTURAS DE FOTONES NEGATIVAS. RESISTE UN TURNO MÁS.', { glitch: true }),
      makeLine('sans', '0.0001 de vida... je. siempre fui bueno redondeando a mi favor.', { glitch: true }),
    ];
    return pickFrom(lbLines, turnNumber);
  }

  // Anomalías visuales multiversales activas
  if (funAnomalyType === 'dust_snow') {
    return makeLine(
      'sans',
      '¿ves esa ceniza cayendo junto a la luz? en alguna otra línea... alguien perdió la paciencia mucho antes que yo.'
    );
  }
  if (funAnomalyType === 'underfell_pillar') {
    return makeLine(
      'sans',
      'las columnas parpadearon en rojo carmesí... je. qué raro, en este pasillo no solemos decorar así.'
    );
  }
  if (funAnomalyType === 'gaster_flicker') {
    return makeLine('gaster', 'INTERESANTE. MUY, MUY INTERESANTE. EL SUJETO ESTÁ APRENDIENDO.', { glitch: true });
  }

  // Detección de spam de la misma familia por parte del jugador
  const topAdapt = adaptationReport.topAdaptations[0];
  if (topAdapt && topAdapt.recentSpamScore >= 0.65 && topAdapt.level >= 32) {
    const spamLines: readonly DialogueLine[] = [
      makeLine(
        'sans',
        `uh-oh... ya se sabe de memoria mis ${topAdapt.label.toLowerCase()}. tocará cambiar el menú antes de que se aburra.`
      ),
      makeLine(
        'narrator',
        `Frisk anticipa tus ${topAdapt.label.toLowerCase()} casi sin mirar. Cambiar de ritmo podría descolocarlo.`
      ),
      makeLine(
        'sans',
        'repetir el mismo truco contra alguien que vive en bucle... sí, definitivamente mala idea mía.'
      ),
    ];
    return pickFrom(spamLines, turnNumber + roundNumber);
  }

  // Estado crítico de fatiga / estamina de Sans
  if (sans.fatigue >= 78 || sans.stamina <= 14) {
    const exhaustedLines: readonly DialogueLine[] = [
      makeLine('sans', 'huff... huff... no te emociones todavía. me quedan un par de malos chistes bajo la manga.'),
      makeLine('sans', 'uf... necesito tomar aire. aunque técnicamente ni siquiera tengo pulmones.'),
      makeLine(
        'sans',
        'mi hermano todavía habría creído que podías cambiar... qué suerte que no esté aquí para verme sudar así.'
      ),
    ];
    return pickFrom(exhaustedLines, turnNumber);
  }

  // Reacción a curación reciente de Frisk
  if (frisk.lastItemUsedName && turnNumber > 1 && frisk.hp >= frisk.maxHp * 0.78) {
    return makeLine(
      'sans',
      `¿${frisk.lastItemUsedName.toLowerCase()} en mitad de un juicio? qué envidia... yo me conformaría con una botella de kétchup.`
    );
  }

  // Frisk con poca vida
  if (frisk.hp <= 24) {
    const lowHpLines: readonly DialogueLine[] = [
      makeLine('sans', 'tu alma tiembla bastante. el karma hace un buen trabajo cobrando cuentas atrasadas, ¿verdad?'),
      makeLine('sans', 'un roce más y volvemos al principio del pasillo. ¿seguro que no prefieres rendirte aquí?'),
      makeLine('narrator', 'El polvo en el aire se vuelve denso. El veneno KARMA consume lentamente al humano.'),
    ];
    return pickFrom(lowHpLines, turnNumber);
  }

  // Fase psicológica avanzada (CHARA / Determined)
  if (adaptationReport.mentalPhase === 'chara') {
    const charaLines: readonly DialogueLine[] = [
      makeLine('chara', 'Esa sonrisa ya no engaña a nadie, comediante. Solo estás retrasando el último golpe.'),
      makeLine('sans', 'ya no hay duda detrás de esos ojos... eso hace que sea mucho más fácil no contenerme.'),
      makeLine('narrator', 'El humano prepara un Doble Tajo. Ya no queda rastro de vacilación en su postura.'),
    ];
    return pickFrom(charaLines, turnNumber + roundNumber);
  }

  if (adaptationReport.mentalPhase === 'determined' || adaptationReport.doubleSlashReady) {
    const detLines: readonly DialogueLine[] = [
      makeLine('sans', 'cuidado... agarró el cuchillo de otra manera. huele a doble tajo.'),
      makeLine('sans', 'me estás leyendo bastante bien, niño. pero todavía hay un par de ángulos que no has visto.'),
    ];
    return pickFrom(detLines, turnNumber);
  }

  if (adaptationReport.expectsMenuAttack) {
    return makeLine('sans', 'je... ya ni quita la vista de los botones. supongo que el truco del menú dejó de ser sorpresa.');
  }

  // Comentarios generales de turno con sabor Undertale
  const generalLines: readonly DialogueLine[] = [
    makeLine('sans', 'nuestros informes mostraban anomalías masivas en el continuo espacio-tiempo. líneas parando y arrancando...'),
    makeLine('sans', 'es curioso. saber que todo puede reiniciarse sin aviso te quita un poco las ganas de esforzarte... casi.'),
    makeLine('sans', '¿sabes por qué la gente nunca usa su ataque más fuerte primero? nunca entendí esa regla.'),
    makeLine('sans', 'sigue atacando si quieres. yo tengo todo el tiempo del mundo... bueno, hasta que me quede dormido.'),
    makeLine('narrator', 'La luz dorada atraviesa los ventanales del Último Corredor. Sientes tus pecados reptar por tu espalda.'),
    makeLine('sans', 'a veces pienso en Grillby’s... papas fritas, buena música. luego miro el polvo en tus zapatos y se me pasa.'),
  ];

  return pickFrom(generalLines, turnNumber + roundNumber * 3);
}

/**
 * Reacción de Sans cuando el jugador logra un esquive PERFECTO ante el corte de Frisk.
 */
export function pickPerfectDodgeDialogue(roundNumber: number, fatigue: number): DialogueLine {
  if (fatigue >= 72) {
    const tiredDodges: readonly DialogueLine[] = [
      makeLine('sans', 'uff... por un pelo... bueno, si tuviera pelo.'),
      makeLine('sans', 'je... todavía... me quedan reflejos... huff...'),
      makeLine('sans', 'casi me rozas la chaqueta. esa es mi favorita, ¿sabes?'),
    ];
    return pickFrom(tiredDodges, roundNumber + Math.floor(fatigue));
  }

  const crispDodges: readonly DialogueLine[] = [
    makeLine('sans', '¿qué? ¿creías que me iba a quedar quieto y recibirlo?'),
    makeLine('sans', 'demasiado lento, niño. te leí el hombro antes de que movieras la muñeca.'),
    makeLine('sans', 'fallaste. otra vez. ¿seguro que ese cuchillo no está desequilibrado?'),
    makeLine('sans', 'je. ni cerca. sigue intentando, me sirve de ejercicio.'),
    makeLine('sans', 'bonita finta... pero llevo años esquivando responsabilidades. esto es fácil.'),
  ];

  return pickFrom(crispDodges, roundNumber + Math.floor(fatigue));
}

/**
 * Frase al derrotar a Frisk (normal o mediante la trampa de PERDONAR / Dunked On).
 */
export function pickFriskKillDialogue(totalKills: number, dunkedOn: boolean): DialogueLine {
  if (dunkedOn) {
    if (totalKills <= 1) {
      return makeLine('sans', '¡te la clavéeeee! si de verdad somos amigos... no vuelvas por aquí.');
    }
    return makeLine(
      'sans',
      '¡te la clavéeeee! je... no puedo creer que hayas bajado la guardia. bueno, nos vemos en el próximo reinicio.'
    );
  }

  if (totalKills <= 1) {
    return makeLine('sans', 'bueno... eso se acabó rápido. quédate abajo un rato, ¿sí? ambos necesitamos un descanso.');
  }

  if (totalKills === 2) {
    return makeLine('sans', 'dos a cero. aunque los dos sabemos que ese marcador no significa mucho cuando tú tienes el botón.');
  }

  if (totalKills === 3) {
    return makeLine('sans', 'tres veces ya. la máquina del taller acaba de zumbar desde aquí... ¿qué tanto estás forzando esta línea?');
  }

  if (totalKills === 4) {
    return makeLine('sans', 'cuatro caídas y el polvo sigue sin desaparecer del mármol. cada vez que vuelves, el aire se siente más frío.');
  }

  const highKillLines: readonly DialogueLine[] = [
    makeLine(
      'sans',
      `${totalKills} veces... en algún punto esto deja de ser una pelea y se convierte en una rutina muy triste.`
    ),
    makeLine(
      'sans',
      'volverás en unos segundos con mis ataques memorizados. y yo estaré aquí, fingiendo que no me pesa.'
    ),
    makeLine(
      'sans',
      '¿ves esa grieta diminuta en el techo? no estaba ahí la primera vez que te derribé.'
    ),
  ];

  return pickFrom(highKillLines, totalKills);
}

/**
 * Reacción cuando Sans ofrece PERDONAR pero Frisk ya no confía y rechaza la trampa.
 */
export function pickMercyRefusedDialogue(resets: number): DialogueLine {
  if (resets <= 1) {
    return makeLine(
      'sans',
      'vaya... ni siquiera miraste el botón amarillo. supongo que ese truco solo funciona una vez por línea temporal.'
    );
  }

  const lines: readonly DialogueLine[] = [
    makeLine('sans', 'je... valía la pena intentarlo. veo que tienes buena memoria muscular para las traiciones.'),
    makeLine('chara', '¿Piedad? Qué chiste tan viejo. No caeremos en esa jaula de huesos otra vez.'),
    makeLine('sans', 'ni un parpadeo ante la piedad... ok, mensaje recibido. volvamos a la parte ruidosa.'),
  ];

  return pickFrom(lines, resets);
}

/**
 * Secuencia narrativa de la fase secreta "Último Aliento" (Brecha #01 — conexión Last Breath / Gaster).
 */
export function pickLastBreathDialogue(step: 'crack' | 'overload' | 'victory'): DialogueLine {
  switch (step) {
    case 'crack':
      return makeLine(
        'gaster',
        'OSCURO. MÁS OSCURO. AÚN MÁS OSCURO. RECUERDA, HIJO: MORIR ES INACEPTABLE. LA FRACTURA SE ABRE.',
        { glitch: true, duration: 4.8 }
      );

    case 'overload':
      return makeLine(
        'sans',
        '...no. todavía no he terminado contigo. 0.0001 de vida es más que suficiente para un último juicio.',
        { glitch: true, duration: 4.4 }
      );

    case 'victory':
      return makeLine(
        'sans',
        'huff... lo logramos. la línea temporal se selló... pero la grieta hacia el otro lado sigue abierta. ¿qué diablos vimos ahí?',
        { glitch: true, duration: 5.2 }
      );
  }
}

/**
 * Susurros raros dependientes del valor FUN (1..100) y resets acumulados.
 * Devuelve `null` en la mayoría de los casos para preservar el misterio clásico de Undertale.
 */
export function pickFunWhisper(funValue: number, resets: number): DialogueLine | null {
  if (funValue === 66) {
    return makeLine(
      'gaster',
      'ENTRADA NÚMERO DIECISIETE. LAS SOMBRAS CORTAN MÁS PROFUNDO. ¿QUÉ OPINAN USTEDES DOS?',
      { glitch: true, duration: 4.6 }
    );
  }

  if (funValue >= 61 && funValue <= 65) {
    return makeLine(
      'narrator',
      'Por un instante, una silueta gris sostiene un pequeño fragmento entre sus manos al fondo del corredor.',
      { glitch: true, duration: 4.2 }
    );
  }

  if (funValue >= 80 && funValue <= 89 && resets >= 2) {
    return makeLine(
      'narrator',
      'Un viento helado cruza el pasillo trayendo olor a nieve manchada de ceniza y el eco lejano de una bufanda rota.',
      { duration: 4.4 }
    );
  }

  if (funValue >= 40 && funValue <= 49 && resets >= 1) {
    return makeLine(
      'sans',
      'curioso... juro que acabo de oír el zumbido de la máquina cubierta allá en mi taller. y eso que ni siquiera tiene corriente.',
      { duration: 4.4 }
    );
  }

  if (funValue >= 90 && funValue <= 95 && resets >= 3) {
    return makeLine(
      'narrator',
      'Las sombras de las columnas se tiñen brevemente de rojo carmesí. En algún lugar cercano, matar o morir es la única ley.',
      { glitch: true, duration: 4.3 }
    );
  }

  if (funValue >= 10 && funValue <= 15 && resets >= 2) {
    return makeLine(
      'narrator',
      'El brillo dorado flaquea como si el Núcleo entero se hubiera apagado en un subsuelo hambriento.',
      { glitch: true, duration: 4.1 }
    );
  }

  return null;
}
