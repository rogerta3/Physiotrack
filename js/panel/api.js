/* ===========================================================================
   panel/api.js — acceso del fisioterapeuta a Supabase
   ---------------------------------------------------------------------------
   Dos cosas:

     AUTENTICACIÓN  correo y contraseña contra /auth/v1. Devuelve un token
                    que caduca; se refresca solo con el de refresco.

     DATOS          lectura y escritura de las tablas a través de PostgREST,
                    la API REST que Supabase monta sobre la base.

   A diferencia de la app del paciente, aquí sí se tocan las tablas
   directamente. Lo que impide ver datos ajenos son las políticas de seguridad
   por fila: aunque esta capa pidiera «todos los pacientes», la base solo
   devuelve los del fisio que ha iniciado sesión.
   =========================================================================== */

window.API = (function () {

  const K_SESION = 'pt.fisio.sesion';

  let sesion = null;     // { access_token, refresh_token, expira, usuario }

  /* --------------------------- Configuración --------------------------- */

  function base() {
    const c = window.CONFIG || {};
    return (c.SUPABASE_URL || '').replace(/\/+$/, '');
  }

  function clave() {
    return (window.CONFIG || {}).SUPABASE_ANON_KEY || '';
  }

  function configurado() { return !!(base() && clave()); }

  /* --------------------------- Sesión ---------------------------------- */

  function cargarSesion() {
    if (sesion) return sesion;
    try {
      const v = localStorage.getItem(K_SESION);
      sesion = v ? JSON.parse(v) : null;
    } catch (e) { sesion = null; }
    return sesion;
  }

  function guardarSesion(s) {
    sesion = s;
    try {
      if (s) localStorage.setItem(K_SESION, JSON.stringify(s));
      else   localStorage.removeItem(K_SESION);
    } catch (e) { /* modo privado */ }
  }

  function identificado() {
    const s = cargarSesion();
    return !!(s && s.access_token);
  }

  function usuario() {
    const s = cargarSesion();
    return s ? s.usuario : null;
  }

  function miId() {
    const u = usuario();
    return u ? u.id : null;
  }

  /* --------------------------- Errores --------------------------------- */

  function fallo(tipo, mensaje, detalle) {
    const e = new Error(mensaje);
    e.tipo = tipo;         // 'sin-config' | 'red' | 'credenciales' | 'sesion' | 'servidor'
    e.detalle = detalle;
    return e;
  }

  /* --------------------------- Autenticación --------------------------- */

  async function entrar(correo, contrasena) {
    if (!configurado()) {
      throw fallo('sin-config', 'Faltan las claves de Supabase en js/config.js');
    }

    let res;
    try {
      res = await fetch(base() + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { 'apikey': clave(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: correo, password: contrasena })
      });
    } catch (e) {
      throw fallo('red', 'No se ha podido conectar con el servidor');
    }

    const cuerpo = await res.json().catch(function () { return {}; });

    if (!res.ok) {
      const msg = cuerpo.error_description || cuerpo.msg || cuerpo.message || '';
      if (res.status === 400 || res.status === 401) {
        throw fallo('credenciales', 'Correo o contraseña incorrectos', msg);
      }
      throw fallo('servidor', msg || ('HTTP ' + res.status), cuerpo);
    }

    guardarSesion({
      access_token:  cuerpo.access_token,
      refresh_token: cuerpo.refresh_token,
      expira:        Date.now() + ((cuerpo.expires_in || 3600) * 1000),
      usuario:       cuerpo.user || null
    });

    return usuario();
  }

  async function registrar(correo, contrasena, nombre) {
    if (!configurado()) {
      throw fallo('sin-config', 'Faltan las claves de Supabase en js/config.js');
    }

    let res;
    try {
      res = await fetch(base() + '/auth/v1/signup', {
        method: 'POST',
        headers: { 'apikey': clave(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: correo,
          password: contrasena,
          data: { nombre: nombre || '' }
        })
      });
    } catch (e) {
      throw fallo('red', 'No se ha podido conectar con el servidor');
    }

    const cuerpo = await res.json().catch(function () { return {}; });

    if (!res.ok) {
      throw fallo('servidor',
        cuerpo.msg || cuerpo.message || cuerpo.error_description || ('HTTP ' + res.status),
        cuerpo);
    }

    // Con la confirmación por correo activada, no llega token todavía.
    if (cuerpo.access_token) {
      guardarSesion({
        access_token:  cuerpo.access_token,
        refresh_token: cuerpo.refresh_token,
        expira:        Date.now() + ((cuerpo.expires_in || 3600) * 1000),
        usuario:       cuerpo.user || null
      });
      return { entrado: true, usuario: usuario() };
    }

    return { entrado: false, confirmar: true };
  }

  function salir() {
    const s = cargarSesion();
    if (s && s.access_token && configurado()) {
      // Se avisa al servidor, pero sin esperar: la sesión local ya se borra.
      fetch(base() + '/auth/v1/logout', {
        method: 'POST',
        headers: {
          'apikey': clave(),
          'Authorization': 'Bearer ' + s.access_token
        }
      }).catch(function () {});
    }
    guardarSesion(null);
  }

  /** Renueva el token si está a punto de caducar. */
  async function refrescar() {
    const s = cargarSesion();
    if (!s || !s.refresh_token) throw fallo('sesion', 'No hay sesión');

    const res = await fetch(base() + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { 'apikey': clave(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    });

    if (!res.ok) {
      guardarSesion(null);
      throw fallo('sesion', 'La sesión ha caducado');
    }

    const c = await res.json();
    guardarSesion({
      access_token:  c.access_token,
      refresh_token: c.refresh_token,
      expira:        Date.now() + ((c.expires_in || 3600) * 1000),
      usuario:       c.user || s.usuario
    });
  }

  async function token() {
    const s = cargarSesion();
    if (!s) throw fallo('sesion', 'No hay sesión iniciada');
    // Margen de un minuto para no apurar.
    if (s.expira && Date.now() > s.expira - 60000) await refrescar();
    return cargarSesion().access_token;
  }

  /* --------------------------- Datos (PostgREST) ----------------------- */

  /**
   * Petición genérica a la API de datos.
   * @param {string} metodo  GET | POST | PATCH | DELETE
   * @param {string} ruta    'pacientes?select=*&activo=eq.true'
   * @param {*} [cuerpo]
   * @param {Object} [extra] cabeceras añadidas
   */
  async function pedir(metodo, ruta, cuerpo, extra) {
    if (!configurado()) {
      throw fallo('sin-config', 'Faltan las claves de Supabase en js/config.js');
    }

    const jwt = await token();
    const cab = Object.assign({
      'apikey':        clave(),
      'Authorization': 'Bearer ' + jwt,
      'Content-Type':  'application/json',
      'Accept':        'application/json'
    }, extra || {});

    let res;
    try {
      res = await fetch(base() + '/rest/v1/' + ruta, {
        method: metodo,
        headers: cab,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
      });
    } catch (e) {
      throw fallo('red', 'No se ha podido conectar');
    }

    const texto = await res.text();
    let datos = null;
    if (texto) { try { datos = JSON.parse(texto); } catch (e) { datos = texto; } }

    // CÓMO SE TRATAN LOS ERRORES AQUÍ, Y POR QUÉ ASÍ
    //
    // Dos cosas se aprendieron el día que esto se enchufó al Supabase real por
    // primera vez, y las dos costaron horas:
    //
    // 1. «Sin permiso» y «sesión caducada» no son lo mismo. PostgREST puede
    //    responder 401 en ambos casos, y el código antiguo daba por hecho lo
    //    segundo: ante cualquier 401 borraba la sesión y devolvía al fisio al
    //    login. Con un permiso mal puesto eso produce un bucle —entrar, fallar,
    //    volver al login— cuyo síntoma («no puedo entrar») señala a la cuenta,
    //    que es justo donde NO está el problema. Por eso se mira el código de
    //    PostgreSQL (42501 = permiso denegado) y no el estado HTTP, que llega
    //    unas veces como 401 y otras como 403.
    //
    // 2. El cartel de error es muchas veces lo único que se ve cuando esto
    //    falla en otro ordenador. «permission denied» a secas no dice dónde
    //    mirar. Por eso el mensaje lleva siempre el código HTTP y el de
    //    PostgreSQL: así se diagnostica desde una captura de pantalla, sin
    //    pedirle a nadie que abra la consola del navegador.
    function conCodigo(mensaje) {
      const partes = ['HTTP ' + res.status];
      if (datos && datos.code) partes.push('código ' + datos.code);
      return mensaje + ' (' + partes.join(', ') + ')';
    }

    if (!res.ok) {
      const msg = (datos && (datos.message || datos.hint)) || 'Error sin mensaje';

      // 42501 es «permiso denegado» de PostgreSQL. Llega con 401 o con 403
      // según el caso, así que se mira el código y no el estado HTTP.
      if (datos && datos.code === '42501') {
        throw fallo('servidor',
          conCodigo(msg + ' — falta un permiso en el esquema, tu sesión está bien'),
          datos);
      }

      // Un 401 que no es de permisos sí es sesión inválida: token caducado,
      // falso o ausente. Solo entonces se borra la sesión.
      if (res.status === 401) {
        guardarSesion(null);
        throw fallo('sesion', 'La sesión ha caducado. Vuelve a entrar.');
      }

      throw fallo('servidor', conCodigo(msg), datos);
    }

    return datos;
  }

  /* --------------------------- Atajos ---------------------------------- */

  function listar(tabla, consulta) {
    return pedir('GET', tabla + (consulta ? '?' + consulta : '?select=*'));
  }

  /** Inserta y devuelve la fila creada. */
  async function crear(tabla, fila) {
    const r = await pedir('POST', tabla, fila, { 'Prefer': 'return=representation' });
    return Array.isArray(r) ? r[0] : r;
  }

  async function modificar(tabla, consulta, cambios) {
    const r = await pedir('PATCH', tabla + '?' + consulta, cambios,
                          { 'Prefer': 'return=representation' });
    return Array.isArray(r) ? r[0] : r;
  }

  function eliminar(tabla, consulta) {
    return pedir('DELETE', tabla + '?' + consulta);
  }

  function rpc(fn, params) {
    return pedir('POST', 'rpc/' + fn, params || {});
  }

  /* --------------------------- API ------------------------------------- */

  return {
    configurado: configurado,
    identificado: identificado,
    usuario: usuario,
    miId: miId,
    entrar: entrar,
    registrar: registrar,
    salir: salir,
    listar: listar,
    crear: crear,
    modificar: modificar,
    eliminar: eliminar,
    rpc: rpc,
    pedir: pedir
  };
})();
