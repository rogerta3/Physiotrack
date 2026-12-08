/* ===========================================================================
   panel/views/acceso.js — entrar o crear la cuenta del fisioterapeuta
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.acceso = (function () {

  let modo = 'entrar';      // 'entrar' | 'registrar'
  let error = null;
  let aviso = null;
  let ocupado = false;

  function render() {
    const registrando = modo === 'registrar';

    return '' +
      '<div class="acceso">' +
        '<div class="acceso__marca">' + UI.icon('pulse') + '</div>' +
        '<h1 class="center">PhysioTrack</h1>' +
        '<p class="center muted mt-2" style="margin-bottom:var(--sp-8)">' +
          (registrando ? 'Crea tu cuenta de fisioterapeuta.'
                       : 'Panel del fisioterapeuta.') + '</p>' +

        (error ? '<div class="note note--danger" style="margin-bottom:var(--sp-4)">' +
          UI.icon('alert') + '<span>' + UI.esc(error) + '</span></div>' : '') +

        (aviso ? '<div class="note" style="margin-bottom:var(--sp-4)">' +
          UI.icon('info') + '<span>' + UI.esc(aviso) + '</span></div>' : '') +

        '<form class="stack" id="form-acceso" novalidate>' +
          (registrando ? PUI.campo({
            id: 'f-nombre', label: 'Tu nombre',
            placeholder: 'Nombre y apellidos',
            attrs: 'autocomplete="name"'
          }) : '') +

          PUI.campo({
            id: 'f-correo', label: 'Correo', tipo: 'email',
            placeholder: 'tu@correo.com',
            attrs: 'autocomplete="email" required'
          }) +

          PUI.campo({
            id: 'f-clave', label: 'Contraseña', tipo: 'password',
            placeholder: registrando ? 'Mínimo 8 caracteres' : '',
            attrs: 'autocomplete="' + (registrando ? 'new-password' : 'current-password') +
                   '" required',
            ayuda: registrando ? 'Al menos 8 caracteres.' : ''
          }) +

          '<button class="btn btn--primary btn--lg btn--full mt-2" type="submit"' +
            (ocupado ? ' disabled' : '') + '>' +
            UI.icon(ocupado ? 'rotate' : (registrando ? 'plus' : 'arrow-right')) +
            (ocupado ? 'Un momento…' : (registrando ? 'Crear cuenta' : 'Entrar')) +
          '</button>' +
        '</form>' +

        '<p class="center small mt-6">' +
          (registrando
            ? '¿Ya tienes cuenta? <a href="#" data-modo="entrar">Entrar</a>'
            : '¿Primera vez? <a href="#" data-modo="registrar">Crear tu cuenta</a>') +
        '</p>' +

        '<p class="center xsmall subtle mt-6">' +
          'Tus pacientes no entran por aquí: ellos usan el enlace que les mandas.' +
        '</p>' +
      '</div>';
  }

  function montar() {
    const form = UI.qs('#form-acceso');
    if (form) form.addEventListener('submit', enviar);

    UI.qsa('[data-modo]').forEach(function (a) {
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        modo = a.getAttribute('data-modo');
        error = null; aviso = null;
        Panel.pintar();
      });
    });
  }

  async function enviar(ev) {
    ev.preventDefault();
    if (ocupado) return;

    const nombre = (UI.qs('#f-nombre') || {}).value || '';
    const correo = (UI.qs('#f-correo') || {}).value || '';
    const clave  = (UI.qs('#f-clave')  || {}).value || '';

    if (!correo.trim() || !clave) {
      error = 'Rellena el correo y la contraseña.';
      return Panel.pintar();
    }
    if (modo === 'registrar' && clave.length < 8) {
      error = 'La contraseña necesita al menos 8 caracteres.';
      return Panel.pintar();
    }

    ocupado = true; error = null; aviso = null;
    Panel.pintar();

    try {
      if (modo === 'registrar') {
        const r = await API.registrar(correo.trim(), clave, nombre.trim());
        ocupado = false;

        if (r.confirmar) {
          // Supabase pide confirmar el correo si esa opción está activada.
          modo = 'entrar';
          aviso = 'Cuenta creada. Revisa tu correo para confirmarla y luego entra.';
          return Panel.pintar();
        }
        await alEntrar(nombre.trim());
      } else {
        await API.entrar(correo.trim(), clave);
        ocupado = false;
        await alEntrar(null);
      }
    } catch (e) {
      ocupado = false;
      error = mensajeDe(e);
      Panel.pintar();
    }
  }

  /** Asegura que existe el perfil antes de entrar al panel. */
  async function alEntrar(nombre) {
    try {
      const yo = await API.listar('fisios', 'select=*&id=eq.' + API.miId());
      if (!yo || !yo.length) {
        // El disparador lo crea solo, pero si fallara se crea aquí.
        await API.crear('fisios', { id: API.miId(), nombre: nombre || '' });
      } else if (nombre && !yo[0].nombre) {
        await API.modificar('fisios', 'id=eq.' + API.miId(), { nombre: nombre });
      }
    } catch (e) {
      console.warn('[Acceso] No se pudo comprobar el perfil:', e.message);
    }
    Panel.entrado();
  }

  function mensajeDe(e) {
    if (!e) return 'No se ha podido completar.';
    if (e.tipo === 'credenciales') return 'Correo o contraseña incorrectos.';
    if (e.tipo === 'red') return 'No hay conexión con el servidor.';
    if (e.tipo === 'sin-config') return 'Faltan las claves de Supabase en js/config.js.';
    if (/already registered|already exists/i.test(e.message || '')) {
      return 'Ese correo ya tiene cuenta. Entra con él.';
    }
    return e.message || 'No se ha podido completar.';
  }

  return { render: render, montar: montar };
})();
