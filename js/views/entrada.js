/* ===========================================================================
   views/entrada.js — pantalla de acceso del paciente
   ---------------------------------------------------------------------------
   Normalmente no se ve: el paciente abre el enlace que le manda su fisio
   (.../#/p/SUCODIGO), la app lo reconoce y entra sola.

   Esta pantalla aparece solo si abre la app sin código, o si el que trae ya
   no vale: por ejemplo cuando el fisio le ha dado de baja.
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.entrada = (function () {

  let error = null;
  let cargando = false;

  function render(params) {
    if (params && params.error) error = params.error;

    return '' +
      '<div class="screen" style="display:flex;flex-direction:column;' +
             'justify-content:center;min-height:85dvh;max-width:420px;margin:0 auto">' +

        '<div style="text-align:center;margin-bottom:var(--sp-8)">' +
          '<div class="hero__mark" style="margin:0 auto var(--sp-5)">' +
            UI.icon('pulse') + '</div>' +
          '<h1>PhysioTrack</h1>' +
          '<p class="lead mt-2">Introduce el código que te ha dado tu ' +
            'fisioterapeuta para ver tu programa.</p>' +
        '</div>' +

        (error ? '<div class="note note--danger" style="margin-bottom:var(--sp-5)">' +
            UI.icon('alert') + '<span>' + UI.esc(error) + '</span></div>' : '') +

        '<div class="stack">' +
          '<input id="campo-codigo" class="card full" type="text" ' +
            'inputmode="latin" autocapitalize="characters" autocomplete="off" ' +
            'spellcheck="false" placeholder="Tu código de acceso" ' +
            'aria-label="Código de acceso" ' +
            'style="text-align:center;font-size:1.25rem;font-weight:650;' +
                   'letter-spacing:.14em;font-family:var(--font-num);' +
                   'min-height:60px;text-transform:uppercase">' +

          '<button class="btn btn--primary btn--lg btn--full" data-accion="entrar"' +
            (cargando ? ' disabled' : '') + '>' +
            UI.icon(cargando ? 'rotate' : 'arrow-right') +
            (cargando ? 'Comprobando…' : 'Entrar') +
          '</button>' +
        '</div>' +

        '<p class="xsmall subtle center mt-6">' +
          'Si no tienes código, pídeselo a tu fisioterapeuta.' +
        '</p>' +

        (Datos.modo() === 'local'
          ? '<div class="note note--warn mt-6">' + UI.icon('info') +
            '<span><strong>Modo local.</strong> No hay claves de Supabase en ' +
            '<code>js/config.js</code>, así que la app funciona con el programa ' +
            'de ejemplo y guarda solo en este dispositivo. ' +
            '<button class="btn btn--sm btn--soft mt-2" data-accion="local">' +
            'Entrar en modo local</button></span></div>'
          : '') +

      '</div>';
  }

  function montar() {
    const campo = UI.qs('#campo-codigo');
    if (campo) {
      campo.focus();
      campo.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') intentar();
      });
    }

    UI.qsa('[data-accion]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-accion') === 'local') {
          App.arrancarSesion('LOCAL');
        } else {
          intentar();
        }
      });
    });
  }

  function intentar() {
    const campo = UI.qs('#campo-codigo');
    const cod = (campo && campo.value || '').trim();

    if (cod.length < 4) {
      error = 'Escribe el código completo.';
      cargando = false;
      Router.render();
      return;
    }

    cargando = true;
    error = null;
    Router.render();

    App.arrancarSesion(cod).catch(function (e) {
      cargando = false;
      error = e && e.tipo === 'codigo'
        ? 'Ese código no es válido. Compruébalo con tu fisioterapeuta.'
        : 'No se ha podido conectar. Revisa tu conexión e inténtalo otra vez.';
      Router.render();
    });
  }

  /** Permite a App limpiar el estado al reentrar. */
  function reiniciar() { error = null; cargando = false; }

  return { render: render, montar: montar, reiniciar: reiniciar };
})();
