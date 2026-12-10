/* ===========================================================================
   data/datos.js — capa de datos de la app del paciente
   ---------------------------------------------------------------------------
   Es la única puerta que usan las pantallas. Por dentro decide entre:

     MODO REMOTO  habla con Supabase a través de RPC.
     MODO LOCAL   trabaja contra localStorage con el programa de js/data.js.
                  Sirve para maquetar sin claves y sin conexión.

   El modo local no es un juguete: es lo que permite seguir desarrollando la
   interfaz aunque Supabase no esté disponible.

   FUNCIONAMIENTO SIN COBERTURA
   El programa se guarda en caché al entrar, así que se puede entrenar sin
   red. Las sesiones que no se puedan subir quedan en una cola y suben solas
   cuando vuelve la conexión. Cada una lleva un identificador propio para que
   reintentar no duplique nada.

   NADA SE DESCARTA
   Antes, si el servidor rechazaba una sesión de la cola, se tiraba para que no
   bloqueara a las demás: el paciente creía haber registrado su entreno y el
   fisio veía «no ha entrenado». Eso no es un dato que falta, es un dato
   equivocado, y con él se decide la progresión de carga.

   Ahora una sesión solo sale de la cola de dos maneras:

     - Subida al servidor. Se avisa a quien escuche con estado 'enviada'.
     - Apartada, tras varios intentos fallidos con el mismo error del
       servidor, a la lista de APARTADAS, que conserva la sesión entera y el
       motivo. Desde ahí se puede reintentar o exportar, y sigue contando
       como no entregada de cara al paciente.

   Quien tenga que pintar el estado se apunta con alCambiarEnvio().
   =========================================================================== */

window.Datos = (function () {

  const K_CODIGO   = 'pt.codigo';
  const K_CACHE    = 'pt.cache.programa';
  const K_PACIENTE = 'pt.cache.paciente';
  const K_COLA     = 'pt.cola';
  const K_APARTADAS = 'pt.apartadas';       // las que el servidor no acepta
  const K_LOCAL    = 'pt.local.sesiones';   // historial del modo local

  /* Intentos con error del servidor antes de apartar una sesión. Con el
     reintento cada 30 s son unos dos minutos y medio insistiendo: suficiente
     para un fallo pasajero, poco para dejar la cola atascada. */
  const MAX_INTENTOS = 5;

  const TOPE_COLA      = 50;
  const TOPE_APARTADAS = 100;

  let reloj = null;

  /* Quien quiera pintar el estado de envío se apunta aquí. */
  const observadores = [];

  /**
   * Avisa de un cambio de estado de una sesión.
   * @param {string} idLocal
   * @param {string} estado   'enviada' | 'pendiente' | 'apartada'
   * @param {string} [motivo] texto del error, cuando lo hay
   */
  function avisarEnvio(idLocal, estado, motivo) {
    observadores.forEach(function (fn) {
      try { fn(idLocal, estado, motivo || ''); } catch (e) { /* un oyente roto no rompe la subida */ }
    });
  }

  function alCambiarEnvio(fn) {
    if (typeof fn === 'function') observadores.push(fn);
  }

  /**
   * Suelta de golpe una lista de avisos aplazados.
   *
   * POR QUÉ SE APLAZAN. La banda de «falta por enviar» cuenta la cola más las
   * apartadas. Si se avisa de un cambio de estado ANTES de reescribir la cola,
   * la sesión está un instante en las dos listas y la banda dice un número de
   * más; y como solo se repinta cuando algo cambia, se queda con el número
   * equivocado hasta el siguiente cambio. Lo vio una prueba el 10 de diciembre
   * de 2026: una sesión apartada y la banda diciendo «2 sesiones no han
   * llegado a tu fisio».
   *
   * Así que quien mueve sesiones de una lista a otra junta los avisos aquí y
   * los suelta cuando el almacenamiento ya dice la verdad.
   *
   * @param {Array<[string, string, string]>} avisos [idLocal, estado, motivo]
   */
  function soltarAvisos(avisos) {
    if (!avisos || !avisos.length) return;
    avisos.forEach(function (a) { avisarEnvio(a[0], a[1], a[2]); });
    avisos.length = 0;
  }

  /* ====================== Utilidades de almacenamiento ================== */

  function leer(clave, porDefecto) {
    try {
      const v = localStorage.getItem(clave);
      return v ? JSON.parse(v) : porDefecto;
    } catch (e) { return porDefecto; }
  }

  function escribir(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); return true; }
    catch (e) { console.warn('[Datos] No se pudo guardar', clave, e); return false; }
  }

  function borrar(clave) {
    try { localStorage.removeItem(clave); } catch (e) {}
  }

  /* ====================== Modo ========================================== */

  function modo() {
    const c = window.CONFIG || {};
    if (c.MODO === 'local')  return 'local';
    if (c.MODO === 'remoto') return 'remoto';
    return RPC.configurado() ? 'remoto' : 'local';
  }

  function codigo()        { return leer(K_CODIGO, null); }
  function fijarCodigo(c)  { escribir(K_CODIGO, String(c || '').trim().toUpperCase()); }
  function olvidar()       { [K_CODIGO, K_CACHE, K_PACIENTE].forEach(borrar); }

  /* ====================== Entrar ======================================== */

  /**
   * Valida el código y guarda la sesión del paciente.
   * @returns {Promise<Object>} { nombre, visibilidad, fisio, centro }
   */
  async function entrar(cod) {
    if (modo() === 'local') {
      const falso = {
        nombre: 'Paciente (modo local)',
        visibilidad: {
          grafica_dolor: true, historial: true,
          adherencia: true, notas: true, progresiones: true
        },
        fisio: '', centro: '', notas_sin_leer: 0
      };
      escribir(K_PACIENTE, falso);
      fijarCodigo(cod || 'LOCAL');
      return falso;
    }

    const limpio = String(cod || '').trim().toUpperCase();
    const datos = await RPC.llamar('paciente_entrar', { p_codigo: limpio });

    fijarCodigo(limpio);
    escribir(K_PACIENTE, datos);
    return datos;
  }

  /** Datos del paciente ya en caché, sin ir a la red. */
  function paciente() {
    return leer(K_PACIENTE, null);
  }

  /** ¿Puede ver este bloque? Por defecto sí, salvo la gráfica de dolor. */
  function puedeVer(bloque) {
    const p = paciente();
    if (!p || !p.visibilidad) return bloque !== 'grafica_dolor';
    const v = p.visibilidad[bloque];
    return v === undefined ? true : !!v;
  }

  /* ====================== Programa ====================================== */

  /**
   * Devuelve el programa. Si no hay red, usa la copia guardada.
   * @param {boolean} [forzar] ignora la caché y va a la red
   */
  async function programa(forzar) {
    if (modo() === 'local') {
      return window.PROGRAMA || { meta: {}, fases: [], ejercicios: [] };
    }

    const cache = leer(K_CACHE, null);
    if (cache && !forzar) {
      // Se devuelve la copia y se refresca por detrás, para que la app
      // arranque al instante y aun así reciba los cambios del fisio.
      refrescarEnSegundoPlano();
      return cache;
    }

    try {
      const p = await RPC.llamar('paciente_programa', { p_codigo: codigo() });
      escribir(K_CACHE, p);
      return p;
    } catch (e) {
      if (cache) return cache;      // sin red pero con copia: se entrena igual
      throw e;
    }
  }

  /**
   * Refresca programa y datos del paciente sin bloquear la pantalla.
   *
   * La visibilidad se refresca aquí a propósito: si el fisio apaga la gráfica
   * de dolor mientras el paciente tiene la app abierta, con solo refrescar el
   * programa el paciente seguiría viéndola hasta recargar del todo. Son dos
   * llamadas, pero van en paralelo y por detrás.
   */
  function refrescarEnSegundoPlano() {
    if (modo() !== 'remoto' || !codigo()) return;

    RPC.llamar('paciente_programa', { p_codigo: codigo() })
      .then(function (p) { escribir(K_CACHE, p); })
      .catch(function () { /* sin red: la copia sigue sirviendo */ });

    RPC.llamar('paciente_entrar', { p_codigo: codigo() })
      .then(function (d) { escribir(K_PACIENTE, d); })
      .catch(function () {});
  }

  /** Refresca los datos del paciente y espera. Devuelve true si cambió algo. */
  async function refrescarPaciente() {
    if (modo() !== 'remoto' || !codigo()) return false;
    try {
      const antes = JSON.stringify(leer(K_PACIENTE, null));
      const d = await RPC.llamar('paciente_entrar', { p_codigo: codigo() });
      escribir(K_PACIENTE, d);
      return JSON.stringify(d) !== antes;
    } catch (e) { return false; }
  }

  /* ====================== Guardar sesión ================================ */

  /**
   * Guarda una sesión. Si no se puede subir, la encola y sube sola más tarde.
   *
   * Siempre devuelve (o lanza) algo que dice qué ha pasado de verdad, porque
   * quien llama tiene que poder enseñárselo al paciente:
   *
   *   { guardada: true, idLocal }              llegó al servidor
   *   { encolada: true, idLocal, motivo }      no llegó, queda en la cola
   *   lanza e.tipo === 'codigo'                el código ya no vale
   *
   * Incluso cuando lanza, la sesión queda encolada: un enlace caducado no es
   * motivo para perder el entreno de nadie.
   *
   * @returns {Promise<Object>}
   */
  async function guardarSesion(sesion) {
    const s = Object.assign({}, sesion);

    // Identificador del dispositivo: evita duplicados al reintentar.
    if (!s.idLocal) {
      s.idLocal = 'l-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    }
    if (!s.realizadaEn) s.realizadaEn = new Date().toISOString();

    if (modo() === 'local') {
      const hist = leer(K_LOCAL, []);
      hist.unshift(s);
      escribir(K_LOCAL, hist.slice(0, 200));
      avisarEnvio(s.idLocal, 'enviada');
      return { guardada: true, local: true, idLocal: s.idLocal };
    }

    try {
      await RPC.llamar('paciente_guardar_sesion', {
        p_codigo: codigo(),
        p_sesion: s
      });
      avisarEnvio(s.idLocal, 'enviada');
      return { guardada: true, idLocal: s.idLocal };
    } catch (e) {
      // Se encola SIEMPRE, incluso con el código caducado: así la sesión
      // sobrevive y subirá en cuanto el paciente abra un enlace válido.
      encolar(s, e);
      avisarEnvio(s.idLocal, 'pendiente', e.message);
      if (e.tipo === 'codigo') throw e;   // además hay que avisar al paciente
      return { encolada: true, motivo: e.tipo, idLocal: s.idLocal };
    }
  }

  /* ====================== Cola de pendientes ============================ */

  function cola()          { return leer(K_COLA, []); }
  function pendientes()    { return cola().length; }

  /** Las que el servidor no acepta. No se tiran: se pueden ver y reintentar. */
  function apartadas()     { return leer(K_APARTADAS, []); }

  /** Sesiones registradas que todavía no están en el servidor. */
  function sinEntregar()   { return pendientes() + apartadas().length; }

  function encolar(s, error) {
    const c = cola();
    // Si ya estaba encolada (reintento), se sustituye en lugar de duplicar.
    const i = c.findIndex(function (x) { return x.idLocal === s.idLocal; });

    const entrada = Object.assign({}, s);
    entrada.intentos    = (i >= 0 ? (c[i].intentos || 0) : 0);
    entrada.encoladaEn  = (i >= 0 ? c[i].encoladaEn : null) || new Date().toISOString();
    entrada.ultimoError = error ? (error.message || String(error)) : (entrada.ultimoError || null);

    if (i >= 0) c[i] = entrada; else c.push(entrada);

    // Si la cola se desborda, lo más viejo NO se tira: se aparta. Antes se
    // perdía con un slice silencioso.
    const avisos = [];
    while (c.length > TOPE_COLA) {
      apartar(c.shift(), 'La cola de pendientes se llenó', avisos);
    }

    escribir(K_COLA, c);
    soltarAvisos(avisos);
  }

  /**
   * Saca una sesión de la cola y la guarda en la lista de apartadas, con el
   * motivo. Es el único camino de salida de la cola que no es una subida.
   */
  function apartar(s, motivo, avisos) {
    const a = apartadas();
    const i = a.findIndex(function (x) { return x.idLocal === s.idLocal; });

    const entrada = Object.assign({}, s, {
      apartadaEn: new Date().toISOString(),
      motivo:     motivo || s.ultimoError || 'El servidor no la aceptó'
    });

    if (i >= 0) a[i] = entrada; else a.push(entrada);

    // Haría falta un fallo repetido cien veces para llegar aquí. Se deja el
    // tope de todos modos: localStorage tiene un límite y reventarlo sería
    // perderlo todo, no solo lo más viejo.
    escribir(K_APARTADAS, a.slice(-TOPE_APARTADAS));

    // Quien aparta mientras reordena la cola pasa su lista de avisos y los
    // suelta después de escribirla. Ver soltarAvisos().
    if (avisos) avisos.push([s.idLocal, 'apartada', entrada.motivo]);
    else avisarEnvio(s.idLocal, 'apartada', entrada.motivo);
  }

  /** Devuelve las apartadas a la cola para volver a intentarlo. */
  function reintentarApartadas() {
    const a = apartadas();
    if (!a.length) return 0;

    const avisos = [];
    a.forEach(function (s) {
      const limpia = Object.assign({}, s);
      delete limpia.apartadaEn;
      delete limpia.motivo;
      limpia.intentos = 0;            // vuelve a tener sus cinco oportunidades
      encolar(limpia);
      avisos.push([limpia.idLocal, 'pendiente', '']);
    });

    // Primero se vacía la lista de apartadas y luego se avisa: mientras las
    // sesiones estén en las dos listas, la banda contaría el doble.
    escribir(K_APARTADAS, []);
    soltarAvisos(avisos);
    return a.length;
  }

  /**
   * Intenta subir todo lo pendiente. Se puede llamar sin miedo: si no hay
   * red, no hace nada y lo deja para la próxima.
   *
   * Tres clases de fallo, tres reacciones distintas:
   *
   *   'red'      no hay cobertura o el servidor no responde. Se corta aquí:
   *              las demás tampoco van a subir. No gasta intentos, porque la
   *              sesión no tiene ninguna culpa.
   *   'codigo'   el enlace ya no vale. Igual: se corta y no gasta intentos.
   *              En cuanto el fisio mande un enlace nuevo, subirá todo.
   *   servidor   el servidor rechaza ESTA sesión. Se le anota el intento y se
   *              sigue con las demás, para que no atasque la cola. A los
   *              MAX_INTENTOS se aparta con su motivo. Nunca se tira.
   *
   * @returns {Promise<{subidas:number, quedan:number, apartadas:number, cortada:string|null}>}
   */
  async function sincronizar() {
    const nada = { subidas: 0, quedan: pendientes(), apartadas: 0, cortada: null };
    if (modo() !== 'remoto' || !codigo()) return nada;

    const c = cola();
    if (!c.length) return { subidas: 0, quedan: 0, apartadas: 0, cortada: null };

    let subidas   = 0;
    let apartadasN = 0;
    const quedan  = [];          // siguen en la cola al terminar

    // Ningún aviso sale hasta que la cola guardada diga la verdad: mientras
    // una sesión esté a la vez en la cola y en las apartadas, la banda cuenta
    // una de más. Ver soltarAvisos().
    const avisos  = [];

    for (let i = 0; i < c.length; i++) {
      const s = c[i];

      try {
        await RPC.llamar('paciente_guardar_sesion', { p_codigo: codigo(), p_sesion: s });
        subidas++;
        avisos.push([s.idLocal, 'enviada', '']);
        continue;
      } catch (e) {
        if (e.tipo === 'red' || e.tipo === 'codigo' || e.tipo === 'sin-config') {
          // No es cosa de esta sesión: se guarda la cola tal cual y se corta.
          const resto = quedan.concat(c.slice(i));
          escribir(K_COLA, resto);
          soltarAvisos(avisos);
          return {
            subidas: subidas, quedan: resto.length,
            apartadas: apartadasN, cortada: e.tipo
          };
        }

        // El servidor rechaza esta sesión concreta.
        s.intentos    = (s.intentos || 0) + 1;
        s.ultimoError = e.message || 'El servidor la rechazó';

        if (s.intentos >= MAX_INTENTOS) {
          apartar(s, s.ultimoError, avisos);
          apartadasN++;
        } else {
          quedan.push(s);
          avisos.push([s.idLocal, 'pendiente', s.ultimoError]);
        }
      }
    }

    escribir(K_COLA, quedan);
    soltarAvisos(avisos);
    return {
      subidas: subidas, quedan: quedan.length,
      apartadas: apartadasN, cortada: null
    };
  }

  /** Arranca el reintento periódico y el que salta al recuperar la red. */
  function vigilarRed() {
    if (modo() !== 'remoto') return;

    const intentar = function () {
      sincronizar().then(function (r) {
        if (r.subidas > 0 && window.UI && UI.toast) {
          UI.toast(r.subidas === 1
            ? 'Se ha enviado 1 sesión a tu fisioterapeuta'
            : 'Se han enviado ' + r.subidas + ' sesiones a tu fisioterapeuta');
        }
        // Las apartadas ya avisan por su cuenta (avisarEnvio), pero el toast
        // es lo único que el paciente ve si no está mirando el historial.
        if (r.apartadas > 0 && window.UI && UI.toast) {
          setTimeout(function () {
            UI.toast(r.apartadas === 1
              ? 'Una sesión no se ha podido enviar'
              : r.apartadas + ' sesiones no se han podido enviar', 'alert');
          }, r.subidas > 0 ? 2800 : 0);
        }
      }).catch(function () {});
    };

    window.addEventListener('online', intentar);

    const seg = (window.CONFIG && window.CONFIG.REINTENTO_SEG) || 30;
    clearInterval(reloj);
    reloj = setInterval(function () {
      if (pendientes() > 0) intentar();
    }, seg * 1000);

    if (pendientes() > 0) intentar();
  }

  /* ====================== Historial y notas ============================= */

  async function historial() {
    if (modo() === 'local') {
      return { permitido: true, verGrafica: true, sesiones: leer(K_LOCAL, []) };
    }
    try {
      return await RPC.llamar('paciente_historial', { p_codigo: codigo() });
    } catch (e) {
      return { permitido: false, sesiones: [], sinRed: e.tipo === 'red' };
    }
  }

  async function notas() {
    if (modo() === 'local') return [];
    try {
      return await RPC.llamar('paciente_notas', { p_codigo: codigo() }) || [];
    } catch (e) {
      return [];
    }
  }

  async function marcarNota(id) {
    if (modo() !== 'remoto') return;
    try {
      await RPC.llamar('paciente_marcar_nota', { p_codigo: codigo(), p_nota: id });
    } catch (e) { /* no es crítico */ }
  }

  /* ====================== API =========================================== */

  return {
    modo: modo,
    codigo: codigo,
    entrar: entrar,
    olvidar: olvidar,
    paciente: paciente,
    puedeVer: puedeVer,
    programa: programa,
    refrescarPaciente: refrescarPaciente,
    guardarSesion: guardarSesion,
    historial: historial,
    notas: notas,
    marcarNota: marcarNota,
    sincronizar: sincronizar,
    pendientes: pendientes,
    apartadas: apartadas,
    sinEntregar: sinEntregar,
    reintentarApartadas: reintentarApartadas,
    alCambiarEnvio: alCambiarEnvio,
    vigilarRed: vigilarRed
  };
})();
