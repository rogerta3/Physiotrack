/* ===========================================================================
   data/rpc.js — cliente mínimo de Supabase
   ---------------------------------------------------------------------------
   La app del paciente solo necesita llamar a las funciones del archivo
   sql/02-funciones-paciente.sql. Para eso basta con fetch contra el
   endpoint /rest/v1/rpc/<funcion>.

   No se usa el SDK oficial de Supabase a propósito: es un script que habría
   que descargar de un CDN, y esta app tiene que arrancar sin conexión y poder
   abrirse desde un archivo local. Setenta líneas de fetch evitan esa
   dependencia por completo.
   =========================================================================== */

window.RPC = (function () {

  function conf() { return window.CONFIG || {}; }

  /** ¿Hay claves puestas? */
  function configurado() {
    const c = conf();
    return !!(c.SUPABASE_URL && c.SUPABASE_ANON_KEY);
  }

  /** Errores con nombre, para que quien llame sepa qué ha pasado. */
  function ErrorRPC(tipo, mensaje, detalle) {
    const e = new Error(mensaje);
    e.tipo = tipo;            // 'sin-config' | 'red' | 'codigo' | 'servidor'
    e.detalle = detalle;
    return e;
  }

  /**
   * Llama a una función de la base de datos.
   * @param {string} fn      nombre de la función
   * @param {Object} params  parámetros con nombre (p_codigo, etc.)
   * @param {Object} [opts]  { timeoutMs }
   */
  async function llamar(fn, params, opts) {
    const c = conf();
    if (!configurado()) {
      throw ErrorRPC('sin-config',
        'Faltan las claves de Supabase en js/config.js');
    }

    const ms = (opts && opts.timeoutMs) || 12000;
    const ctrl = new AbortController();
    const reloj = setTimeout(function () { ctrl.abort(); }, ms);

    let res;
    try {
      res = await fetch(c.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: {
          'apikey':        c.SUPABASE_ANON_KEY,
          'Authorization': 'Bearer ' + c.SUPABASE_ANON_KEY,
          'Content-Type':  'application/json',
          'Accept':        'application/json'
        },
        body: JSON.stringify(params || {}),
        signal: ctrl.signal
      });
    } catch (e) {
      // Sin cobertura, servidor caído o petición abortada por tiempo.
      throw ErrorRPC('red', 'No se ha podido conectar', e.message);
    } finally {
      clearTimeout(reloj);
    }

    let cuerpo = null;
    const texto = await res.text();
    if (texto) {
      try { cuerpo = JSON.parse(texto); } catch (e) { cuerpo = texto; }
    }

    if (!res.ok) {
      // P0002 es el error que lanzan las funciones con un código no válido.
      const codigoPg = cuerpo && cuerpo.code;
      const msg = (cuerpo && (cuerpo.message || cuerpo.hint)) || ('HTTP ' + res.status);

      if (codigoPg === 'P0002' || /código no válido/i.test(String(msg))) {
        throw ErrorRPC('codigo', 'El código de acceso no es válido', msg);
      }
      throw ErrorRPC('servidor', msg, cuerpo);
    }

    return cuerpo;
  }

  /** ¿Responde el servidor? Para decidir si subir la cola de pendientes. */
  async function hayRed() {
    if (navigator.onLine === false) return false;
    if (!configurado()) return false;
    try {
      // Una llamada barata con un código inválido: si responde "código no
      // válido", el servidor está vivo, que es lo único que queremos saber.
      await llamar('paciente_entrar', { p_codigo: '' }, { timeoutMs: 5000 });
      return true;
    } catch (e) {
      return e.tipo === 'codigo';
    }
  }

  return {
    llamar: llamar,
    configurado: configurado,
    hayRed: hayRed
  };
})();
