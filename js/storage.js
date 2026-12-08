/* ===========================================================================
   storage.js — persistencia del progreso en el propio dispositivo
   ---------------------------------------------------------------------------
   Todo se guarda en localStorage. No hay servidor ni base de datos: los datos
   no salen del móvil o el ordenador del paciente. Si cambia de dispositivo,
   puede exportar un .json desde la pantalla de Progreso.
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

    estado.sesiones.unshift({
      id:          'ses-' + Date.now(),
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

    // Además del espejo local, la sesión viaja al fisio. Se hace sin esperar:
    // el paciente no debe quedarse mirando una rueda al acabar de entrenar.
    // Si no hay cobertura, Datos la encola y la sube sola más tarde.
    enviarAlFisio(s);

    (s.hechos || []).forEach(function (id) {
      estado.contador[id] = (estado.contador[id] || 0) + 1;
    });

    if (s.faseId) estado.ultimaFase = s.faseId;

    // Límite defensivo para no llenar localStorage nunca.
    if (estado.sesiones.length > 400) estado.sesiones.length = 400;

    return escribir(estado);
  }

  /**
   * Manda la sesión al fisio a través de la capa de datos.
   * Traduce del formato interno de la app al que espera la base.
   */
  function enviarAlFisio(s) {
    if (!window.Datos) return;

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
      if (r && r.encolada && window.UI) {
        UI.toast('Sin conexión: se enviará al recuperar la red', 'alert');
      }
    }).catch(function (e) {
      console.warn('[Store] No se pudo enviar la sesión:', e && e.message);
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

  /* --------------------------- API pública ----------------------------- */
  return {
    guardarSesion: guardarSesion,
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
