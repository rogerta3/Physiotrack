/* ===========================================================================
   panel/views/pacientes.js — la pantalla que abres cada mañana
   ---------------------------------------------------------------------------
   Tarjetas con la curva de dolor dibujada y el aviso más importante de cada
   paciente, para decidir a quién llamar sin tener que entrar en ninguno.
   Los que piden atención van primero.
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.pacientes = (function () {

  let lista = [];

  function render() {
    return '' +
      '<div class="phead">' +
        '<div class="phead__texto">' +
          '<h1>Tus pacientes</h1>' +
          '<p class="phead__sub" data-sub>Cargando…</p>' +
        '</div>' +
        '<div class="phead__acciones">' +
          '<button class="btn btn--secondary btn--sm" data-accion="recargar">' +
            UI.icon('rotate') + 'Actualizar</button>' +
          '<button class="btn btn--primary btn--sm" data-accion="alta">' +
            UI.icon('plus') + 'Nuevo paciente</button>' +
        '</div>' +
      '</div>' +
      '<div data-zona>' + PUI.cargando('Cargando tus pacientes…') + '</div>';
  }

  async function montar() {
    enlazarCabecera();
    await recargar();
  }

  function enlazarCabecera() {
    UI.qsa('[data-accion]').forEach(function (b) {
      const a = b.getAttribute('data-accion');
      if (a === 'alta')     b.addEventListener('click', abrirAlta);
      if (a === 'recargar') b.addEventListener('click', recargar);
    });
  }

  async function recargar() {
    const zona = UI.qs('[data-zona]');
    if (zona) zona.innerHTML = PUI.cargando('Cargando tus pacientes…');

    lista = await PanelDatos.pacientes();

    // Primero quien necesita algo; dentro de cada grupo, el más desatendido.
    const peso = { rojo: 0, ambar: 1, verde: 2 };
    lista.sort(function (a, b) {
      const d = peso[a.estado.nivel] - peso[b.estado.nivel];
      if (d !== 0) return d;
      return (b.estado.dias === null ? 999 : b.estado.dias) -
             (a.estado.dias === null ? 999 : a.estado.dias);
    });

    pintarLista();
  }

  function pintarLista() {
    const sub = UI.qs('[data-sub]');
    if (sub) {
      const n = lista.length;
      const avisos = lista.filter(function (p) { return p.estado.nivel !== 'verde'; }).length;
      sub.textContent = n === 0
        ? 'Todavía no tienes pacientes dados de alta.'
        : n + (n === 1 ? ' paciente' : ' pacientes') +
          (avisos ? ' · ' + avisos + (avisos === 1 ? ' necesita' : ' necesitan') + ' tu atención'
                  : ' · todo en orden');
    }

    const zona = UI.qs('[data-zona]');
    if (!zona) return;

    if (!lista.length) {
      zona.innerHTML = UI.vacio('users', 'Sin pacientes todavía',
        'Da de alta a tu primer paciente y te daré el enlace para mandárselo.',
        '<button class="btn btn--primary mt-4" data-accion2="alta">' +
          UI.icon('plus') + 'Dar de alta al primero</button>');
      const b = UI.qs('[data-accion2="alta"]');
      if (b) b.addEventListener('click', abrirAlta);
      return;
    }

    zona.innerHTML = '<div class="pacientes">' + lista.map(tarjeta).join('') + '</div>';
  }

  function tarjeta(p) {
    const e = p.estado;
    const aviso = e.avisos[0];

    return '' +
      '<a class="pac" data-nivel="' + e.nivel + '" href="#/paciente/' + UI.esc(p.id) + '">' +
        '<div class="pac__cab">' +
          '<span class="pac__nombre">' + UI.esc(p.nombre) + '</span>' +
          '<span class="pac__punto"></span>' +
        '</div>' +

        PUI.curva(e.curva) +

        '<div class="pac__datos">' +
          '<span><b>' + e.sesiones + '</b> ' +
            (e.sesiones === 1 ? 'sesión' : 'sesiones') + '</span>' +
          '<span>' + UI.esc(PUI.haceCuanto(
            p.sesiones.length ? p.sesiones[0].realizada_en : null)) + '</span>' +
        '</div>' +

        (aviso
          ? '<div class="pac__aviso' + (aviso.nivel === 'rojo' ? ' pac__aviso--rojo' : '') + '">' +
              UI.icon(aviso.nivel === 'rojo' ? 'alert' : 'info') +
              '<span>' + UI.esc(aviso.titulo) + '</span>' +
              (e.avisos.length > 1
                ? '<span class="subtle" style="margin-left:auto">+' +
                  (e.avisos.length - 1) + '</span>' : '') +
            '</div>'
          : '') +
      '</a>';
  }

  /* --------------------------- Alta de paciente ------------------------ */

  function abrirAlta() {
    PUI.modal({
      titulo: 'Nuevo paciente',
      cuerpo:
        PUI.campo({
          id: 'nuevo-nombre', label: 'Nombre del paciente',
          placeholder: 'Nombre y apellido',
          attrs: 'required'
        }) +
        '<p class="small muted mt-4">Al crearlo se genera su código de acceso ' +
          'y te doy el enlace para mandárselo.</p>',
      pie:
        '<button class="btn btn--secondary" data-cerrar>Cancelar</button>' +
        '<button class="btn btn--primary" id="btn-crear">' +
          UI.icon('plus') + 'Crear</button>'
    });

    const campo = UI.qs('#nuevo-nombre');
    const boton = UI.qs('#btn-crear');

    const crear = async function () {
      const nombre = (campo.value || '').trim();
      if (!nombre) { campo.focus(); return; }

      boton.disabled = true;
      boton.innerHTML = UI.icon('rotate') + 'Creando…';

      try {
        const p = await PanelDatos.crearPaciente(nombre);
        PUI.cerrarModal();
        mostrarEnlace(p);
        await recargar();
      } catch (e) {
        boton.disabled = false;
        boton.innerHTML = UI.icon('plus') + 'Crear';
        UI.toast(e.message || 'No se ha podido crear', 'alert');
      }
    };

    boton.addEventListener('click', crear);
    campo.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); crear(); }
    });
  }

  function mostrarEnlace(p) {
    const enlace = PUI.enlaceDe(p.codigo);

    PUI.modal({
      titulo: p.nombre + ' creado',
      cuerpo:
        '<p class="small muted" style="margin-bottom:var(--sp-4)">' +
          'Mándale este enlace. Al abrirlo entra directamente, sin registrarse ' +
          'ni recordar contraseñas.</p>' +
        '<div class="enlace-caja"><span id="txt-enlace">' + UI.esc(enlace) + '</span></div>' +
        '<p class="xsmall subtle mt-4">Su código es <b>' + UI.esc(p.codigo) + '</b>. ' +
          'Puedes volver a verlo desde su ficha.</p>' +
        '<div class="note note--warn mt-4">' + UI.icon('info') +
          '<span>Quien tenga el enlace puede ver sus datos. Mándaselo por un ' +
          'canal privado y pídele que no lo reenvíe.</span></div>',
      pie:
        '<button class="btn btn--secondary" data-cerrar>Cerrar</button>' +
        '<button class="btn btn--secondary" id="btn-wa">' +
          UI.icon('message') + 'WhatsApp</button>' +
        '<button class="btn btn--primary" id="btn-copiar">' +
          UI.icon('copy') + 'Copiar enlace</button>'
    });

    UI.qs('#btn-copiar').addEventListener('click', function () {
      PUI.copiar(enlace, 'Enlace copiado');
    });

    UI.qs('#btn-wa').addEventListener('click', function () {
      const texto = 'Hola ' + p.nombre + ', aquí tienes tu programa de ejercicios: ' + enlace;
      window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
    });
  }

  return { render: render, montar: montar };
})();
