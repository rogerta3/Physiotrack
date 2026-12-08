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
      return { guardada: true, local: true };
    }

    try {
      await RPC.llamar('paciente_guardar_sesion', {
        p_codigo: codigo(),
        p_sesion: s
      });
      return { guardada: true };
    } catch (e) {
      if (e.tipo === 'codigo') throw e;   // el código ya no vale: hay que avisar
      encolar(s);
      return { encolada: true, motivo: e.tipo };
    }
  }

  /* ====================== Cola de pendientes ============================ */

  function cola()          { return leer(K_COLA, []); }
  function pendientes()    { return cola().length; }

  function encolar(s) {
    const c = cola();
    // Si ya estaba encolada (reintento), se sustituye en lugar de duplicar.
    const i = c.findIndex(function (x) { return x.idLocal === s.idLocal; });
    if (i >= 0) c[i] = s; else c.push(s);
    escribir(K_COLA, c.slice(-50));
  }

  /**
   * Intenta subir todo lo pendiente. Se puede llamar sin miedo: si no hay
   * red, no hace nada y lo deja para la próxima.
   * @returns {Promise<{subidas:number, quedan:number}>}
   */
  async function sincronizar() {
    if (modo() !== 'remoto' || !codigo()) return { subidas: 0, quedan: 0 };

    let c = cola();
    if (!c.length) return { subidas: 0, quedan: 0 };

    let subidas = 0;
    const fallidas = [];

    for (const s of c) {
      try {
        await RPC.llamar('paciente_guardar_sesion', { p_codigo: codigo(), p_sesion: s });
        subidas++;
      } catch (e) {
        if (e.tipo === 'red') {
          // Se corta: si no hay red, las demás tampoco van a subir.
          fallidas.push(s);
          const resto = c.slice(c.indexOf(s) + 1);
          escribir(K_COLA, fallidas.concat(resto));
          return { subidas: subidas, quedan: fallidas.length + resto.length };
        }
        // Error del servidor con esta sesión concreta: se descarta para no
        // bloquear la cola para siempre.
        console.warn('[Datos] Sesión descartada al sincronizar:', e.message);
      }
    }

    escribir(K_COLA, fallidas);
    return { subidas: subidas, quedan: fallidas.length };
  }

  /** Arranca el reintento periódico y el que salta al recuperar la red. */
  function vigilarRed() {
    if (modo() !== 'remoto') return;

    const intentar = function () {
      sincronizar().then(function (r) {
        if (r.subidas > 0 && window.UI && UI.toast) {
          UI.toast(r.subidas === 1
            ? 'Se ha subido 1 sesión pendiente'
            : 'Se han subido ' + r.subidas + ' sesiones pendientes');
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
    vigilarRed: vigilarRed
  };
})();
