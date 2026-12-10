/* ===========================================================================
   storage.js — espejo local del progreso y envío al fisio
   ---------------------------------------------------------------------------
   El espejo se guarda en localStorage: es lo que el paciente ve en su pantalla
   de Progreso, y funciona sin conexión. La sesión viaja además al fisio por
   la capa de datos (js/data/datos.js).

   CADA SESIÓN LLEVA SU ESTADO DE ENVÍO
   Son dos cosas distintas y antes se confundían:

     guardada en el móvil   el paciente la ha registrado
     enviada al fisio       ha llegado al servidor y el fisio la ve

   Por eso cada sesión del espejo guarda `envio`:

     'enviada'    confirmada por el servidor
     'pendiente'  registrada, todavía no ha llegado
     'apartada'   el servidor la rechazó varias veces (ver datos.js)

   El estado lo mantiene al día la capa de datos: al final del archivo nos
   apuntamos a sus avisos con Datos.alCambiarEnvio().
   =========================================================================== */

window.Store = (function () {

  const KEY     = 'rehab.progreso.v1';
  const VERSION = 1;

  function vacio() {
    return {
      version:   VERSION,
      creado:    new Date().toISOString(),
      sesiones:  [],   // historial de sesiones completadas
      contador:  {},   // { ejercicioId: nº de veces realizado }
      ultimaFase: null  // id de la última fase entrenada
    };
  }

  let cache = null;

  /* --------------------------- Lectura / escritura ---------------------- */

  function leer() {
    if (cache) return cache;
    try {
      const raw = localStorage.getItem(KEY);
      cache = raw ? Object.assign(vacio(), JSON.parse(raw)) : vacio();
    } catch (e) {
      // localStorage puede fallar en modo privado o con cuota llena.
      console.warn('[Store] No se pudo leer el progreso:', e);
      cache = vacio();
    }
    return cache;
  }

  function escribir(estado) {
    cache = estado;
    try {
      localStorage.setItem(KEY, JSON.stringify(estado));
      return true;
    } catch (e) {
      console.warn('[Store] No se pudo guardar el progreso:', e);
      return false;
    }
  }

  /* --------------------------- Sesiones --------------------------------- */

  /**
   * Guarda una sesión completada.
   * @param {Object} s
   * @param {string} s.faseId
   * @param {string} s.faseNombre
   * @param {string[]} s.hechos      ids de ejercicios completados
   * @param {string[]} s.omitidos    ids de ejercicios omitidos
   * @param {number|null} s.evaPre
   * @param {number|null} s.evaPost
   * @param {number|null} s.rpe
   * @param {string} s.nota
   * @param {number} s.duracionSeg
   */
  function guardarSesion(s) {
    const estado = leer();

    // Un único identificador para el espejo local y para el envío, para poder
    // casar el aviso del servidor con la sesión que el paciente ve en pantalla.
    const idLocal = s.idLocal ||
      ('l-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));

    estado.sesiones.unshift({
      id:          'ses-' + Date.now(),
      idLocal:     idLocal,
      // Arranca en 'pendiente' a propósito: hasta que el servidor conteste,
      // lo único cierto es que está guardada en este dispositivo.
      envio:       'pendiente',
      envioMotivo: '',
      fecha:       new Date().toISOString(),
      faseId:      s.faseId || null,
      faseNombre:  s.faseNombre || '',
      hechos:      s.hechos || [],
      omitidos:    s.omitidos || [],
      evaPre:      num(s.evaPre),
      evaPost:     num(s.evaPost),
      rpe:         num(s.rpe),
      sueno:       num(s.sueno),
      fatiga:      num(s.fatiga),
      nota:        (s.nota || '').trim(),
      duracionSeg: s.duracionSeg || 0
    });

    (s.hechos || []).forEach(function (id) {
      estado.contador[id] = (estado.contador[id] || 0) + 1;
    });

    if (s.faseId) estado.ultimaFase = s.faseId;

    // Límite defensivo para no llenar localStorage nunca.
    if (estado.sesiones.length > 400) estado.sesiones.length = 400;

    const ok = escribir(estado);

    // Además del espejo local, la sesión viaja al fisio. Se hace sin esperar:
    // el paciente no debe quedarse mirando una rueda al acabar de entrenar.
    // Si no hay cobertura, Datos la encola y la sube sola más tarde. El envío
    // se lanza DESPUÉS de escribir el espejo, para que cuando llegue la
    // respuesta ya haya una sesión a la que cambiarle el estado.
    enviarAlFisio(s, idLocal);

    return { ok: ok, idLocal: idLocal };
  }

  /**
   * Cambia el estado de envío de una sesión del espejo local.
   * La llama la capa de datos cada vez que sabe algo nuevo del servidor.
   *
   * @param {string} idLocal
   * @param {string} envio    'enviada' | 'pendiente' | 'apartada'
   * @param {string} [motivo]
   * @returns {boolean} true si encontró la sesión
   */
  function marcarEnvio(idLocal, envio, motivo) {
    if (!idLocal) return false;

    const estado = leer();
    const s = estado.sesiones.filter(function (x) { return x.idLocal === idLocal; })[0];
    if (!s) return false;

    if (s.envio === envio && (s.envioMotivo || '') === (motivo || '')) return true;

    s.envio = envio;
    s.envioMotivo = motivo || '';
    escribir(estado);
    return true;
  }

  /**
   * Estado de envío de una sesión del espejo.
   * @returns {{envio:string, motivo:string}} envio '' si no se sabe de ella
   */
  function estadoEnvio(idLocal) {
    const s = leer().sesiones.filter(function (x) { return x.idLocal === idLocal; })[0];
    return {
      envio:  (s && s.envio) || '',
      motivo: (s && s.envioMotivo) || ''
    };
  }

  /** Cuántas sesiones del espejo no constan como enviadas. */
  function sinEnviar() {
    return leer().sesiones.filter(function (s) {
      return s.envio && s.envio !== 'enviada';
    }).length;
  }

  /**
   * Manda la sesión al fisio a través de la capa de datos.
   * Traduce del formato interno de la app al que espera la base.
   *
   * No se espera el resultado (el paciente no mira una rueda al acabar de
   * entrenar), pero sí se recoge: pase lo que pase, el estado de la sesión
   * queda escrito y el paciente lo ve. Antes, un error que no fuera «sin
   * conexión» se quedaba en un console.warn que nadie leía.
   *
   * @param {Object} s        sesión en formato de la app
   * @param {string} idLocal  el mismo id que lleva en el espejo local
   */
  function enviarAlFisio(s, idLocal) {
    if (!window.Datos) {
      marcarEnvio(idLocal, 'apartada', 'La app no pudo arrancar el envío');
      return;
    }

    const hechos   = s.hechos   || [];
    const omitidos = s.omitidos || [];
    const molestias = s.molestias || {};

    // Un registro por ejercicio que se tocó, hecho u omitido.
    const ejercicios = hechos.concat(omitidos).map(function (id) {
      const e = (window.UI && UI.ejercicio) ? UI.ejercicio(id) : null;
      return {
        id:           id,
        nombre:       (e && e.nombre) || '',
        completado:   hechos.indexOf(id) !== -1,
        molestia:     molestias[id] === undefined ? null : molestias[id],
        seriesHechas: (s.series && s.series[id]) || 0
      };
    });

    Datos.guardarSesion({
      idLocal:     idLocal,
      faseId:      s.faseId || null,
      faseNombre:  s.faseNombre || '',
      evaPre:      num(s.evaPre),
      evaPost:     num(s.evaPost),
      rpe:         num(s.rpe),
      sueno:       num(s.sueno),
      fatiga:      num(s.fatiga),
      comentario:  (s.nota || '').trim(),
      duracionSeg: s.duracionSeg || 0,
      ejercicios:  ejercicios
    }).then(function (r) {
      // El estado de la sesión lo escribe el aviso de Datos (alCambiarEnvio).
      // Aquí solo se decide qué se le dice al paciente por encima.
      if (r && r.encolada && window.UI) {
        UI.toast(r.motivo === 'red'
          ? 'Sin conexión: se enviará al recuperar la red'
          : 'Guardada, pero aún no ha llegado a tu fisio', 'alert');
      }
    }).catch(function (e) {
      // Datos ya la ha encolado y marcado como pendiente: no se pierde. Lo
      // que falta es decírselo al paciente, que es justo lo que no se hacía.
      const codigoCaducado = e && e.tipo === 'codigo';
      if (window.UI) {
        UI.toast(codigoCaducado
          ? 'Guardada. Tu enlace ya no vale: pídele uno nuevo a tu fisio'
          : 'Guardada, pero aún no ha llegado a tu fisio', 'alert');
      }
      console.warn('[Store] La sesión queda pendiente de envío:', e && e.message);
    });
  }

  function sesiones()    { return leer().sesiones; }
  function ultimaFase()  { return leer().ultimaFase; }
  function vecesHecho(id){ return leer().contador[id] || 0; }

  /** ¿Se ha hecho este ejercicio hoy? Para marcar el listado del día. */
  function hechoHoy(id) {
    const hoy = diaISO(new Date());
    return leer().sesiones.some(function (s) {
      return diaISO(new Date(s.fecha)) === hoy && s.hechos.indexOf(id) !== -1;
    });
  }

  function sesionesHoy() {
    const hoy = diaISO(new Date());
    return leer().sesiones.filter(function (s) {
      return diaISO(new Date(s.fecha)) === hoy;
    });
  }

  /* --------------------------- Métricas -------------------------------- */

  function stats() {
    const est  = leer();
    const ses  = est.sesiones;
    const prog = window.PROGRAMA || {};
    const meta = prog.meta || {};

    const totalPlan = (meta.duracionSemanas || 0) * (meta.sesionesPorSemana || 0);

    const conEva = ses.filter(function (s) { return s.evaPost !== null; });
    const evaMedia = conEva.length
      ? conEva.reduce(function (a, s) { return a + s.evaPost; }, 0) / conEva.length
      : null;

    const conRpe = ses.filter(function (s) { return s.rpe !== null; });
    const rpeMedia = conRpe.length
      ? conRpe.reduce(function (a, s) { return a + s.rpe; }, 0) / conRpe.length
      : null;

    const minutos = Math.round(
      ses.reduce(function (a, s) { return a + (s.duracionSeg || 0); }, 0) / 60
    );

    return {
      sesiones:    ses.length,
      totalPlan:   totalPlan,
      porcentaje:  totalPlan ? Math.min(100, Math.round(ses.length / totalPlan * 100)) : null,
      racha:       racha(ses),
      evaMedia:    evaMedia,
      rpeMedia:    rpeMedia,
      minutos:     minutos,
      ultima:      ses[0] || null
    };
  }

  /** Días consecutivos (hasta hoy o ayer) con al menos una sesión. */
  function racha(ses) {
    if (!ses.length) return 0;

    const dias = {};
    ses.forEach(function (s) { dias[diaISO(new Date(s.fecha))] = true; });

    let n = 0;
    const cursor = new Date();

    // Si hoy no hay sesión, la racha puede seguir viva desde ayer.
    if (!dias[diaISO(cursor)]) cursor.setDate(cursor.getDate() - 1);

    while (dias[diaISO(cursor)]) {
      n++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return n;
  }

  /* --------------------------- Exportar / borrar ------------------------ */

  function exportar() {
    const prog = window.PROGRAMA || {};
    return JSON.stringify({
      programa:  (prog.meta && prog.meta.nombre) || '',
      paciente:  (prog.meta && prog.meta.paciente) || '',
      exportado: new Date().toISOString(),
      progreso:  leer()
    }, null, 2);
  }

  function borrar() {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignorado */ }
    cache = null;
    return true;
  }

  /* --------------------------- Utilidades ------------------------------- */

  function diaISO(d) { return d.toISOString().slice(0, 10); }

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return isNaN(n) ? null : n;
  }

  /* --------------------------- Enganche con la capa de datos ----------- */

  /* Cada vez que Datos sabe algo nuevo del servidor sobre una sesión, el
     espejo local se pone al día. Así el historial del paciente dice la verdad
     aunque la subida haya ocurrido media hora después, con la app cerrada y
     reabierta. Se engancha aquí y no al contrario para no obligar a la capa
     de datos a conocer el espejo. */
  if (window.Datos && Datos.alCambiarEnvio) {
    Datos.alCambiarEnvio(function (idLocal, envio, motivo) {
      marcarEnvio(idLocal, envio, motivo);
    });
  }

  /* --------------------------- API pública ----------------------------- */
  return {
    guardarSesion: guardarSesion,
    marcarEnvio:   marcarEnvio,
    estadoEnvio:   estadoEnvio,
    sinEnviar:     sinEnviar,
    sesiones:      sesiones,
    sesionesHoy:   sesionesHoy,
    ultimaFase:    ultimaFase,
    vecesHecho:    vecesHecho,
    hechoHoy:      hechoHoy,
    stats:         stats,
    exportar:      exportar,
    borrar:        borrar
  };
})();
