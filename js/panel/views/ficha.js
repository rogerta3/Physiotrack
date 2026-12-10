/* ===========================================================================
   panel/views/ficha.js — todo sobre un paciente
   ---------------------------------------------------------------------------
   A la izquierda lo que ha hecho: avisos, evolución del dolor e historial
   sesión a sesión. A la derecha lo que decides tú: qué ve, qué le escribes
   y su enlace de acceso.
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.ficha = (function () {

  let pac = null;
  let ses = [];
  let notas = [];
  let visib = {};

  const BLOQUES = [
    ['grafica_dolor', 'Gráfica de dolor',
     'Útil si va mejorando; contraproducente si tiende a catastrofizar.'],
    ['historial',     'Historial de sesiones',
     'El listado de lo que ha ido haciendo.'],
    ['adherencia',    'Su adherencia',
     'Cuántas sesiones lleva y con qué constancia.'],
    ['notas',         'Tus notas',
     'Los mensajes que le escribes desde aquí.'],
    ['progresiones',  'Progresiones de los ejercicios',
     'Los niveles siguientes. Apágalo si prefieres dosificar tú el avance.']
  ];

  function render() {
    return '<div data-zona>' + PUI.cargando('Cargando la ficha…') + '</div>';
  }

  async function montar(params) {
    pac = await PanelDatos.paciente(params.id);
    if (!pac) {
      UI.qs('[data-zona]').innerHTML = PUI.error('Este paciente ya no existe.',
        '<a class="btn btn--secondary mt-4" href="#/pacientes">Volver a la lista</a>');
      return;
    }

    [ses, notas] = await Promise.all([
      PanelDatos.sesionesDe(pac.id),
      PanelDatos.notasDe(pac.id)
    ]);
    visib = Object.assign({}, pac.visibilidad || {});

    pintar();
  }

  function pintar() {
    const estado = PanelDatos.estadoDe(pac, ses);

    UI.qs('[data-zona]').innerHTML = '' +
      '<div class="phead">' +
        '<a class="icon-btn" href="#/pacientes" aria-label="Volver">' +
          UI.icon('arrow-left') + '</a>' +
        '<div class="phead__texto">' +
          '<h1>' + UI.esc(pac.nombre) + '</h1>' +
          '<p class="phead__sub">' +
            estado.sesiones + (estado.sesiones === 1 ? ' sesión recibida' : ' sesiones recibidas') +
            ' · última ' + UI.esc(PUI.haceCuanto(
              ses.length ? ses[0].realizada_en : null)) +
          '</p>' +
        '</div>' +
        '<div class="phead__acciones">' +
          '<a class="btn btn--primary btn--sm" href="#/rutina/' + UI.esc(pac.id) + '">' +
            UI.icon('layers') + 'Editar rutina</a>' +
        '</div>' +
      '</div>' +

      '<div class="ficha-grid">' +
        '<div>' + avisosHTML(estado) + evolucionHTML() + historialHTML() + '</div>' +
        '<div>' + visibilidadHTML() + notasHTML() + accesoHTML() + '</div>' +
      '</div>';

    enlazar();
  }

  /* --------------------------- Avisos ---------------------------------- */

  function avisosHTML(estado) {
    if (!estado.avisos.length) {
      return '<div class="note mt-0" style="margin-bottom:var(--sp-6)">' +
        UI.icon('check-circle') +
        '<span><strong>Todo en orden.</strong> Ninguna regla ha saltado con sus ' +
        'últimas sesiones.</span></div>';
    }

    return '<div class="panel-seccion">' +
      '<h2>' + UI.icon('alert') + 'Requiere tu atención</h2>' +
      estado.avisos.map(function (a) {
        return '<div class="note note--' + (a.nivel === 'rojo' ? 'danger' : 'warn') +
          '" style="margin-bottom:var(--sp-2)">' +
          UI.icon(a.nivel === 'rojo' ? 'alert' : 'info') +
          '<span><strong>' + UI.esc(a.titulo) + '</strong><br>' +
          '<span class="small">' + UI.esc(a.detalle) + '</span></span></div>';
      }).join('') +
    '</div>';
  }

  /* --------------------------- Evolución -------------------------------- */

  function evolucionHTML() {
    const datos = ses.filter(function (s) { return s.eva_post !== null; })
                     .slice(0, 20).reverse();
    if (datos.length < 2) return '';

    const barras = datos.map(function (s) {
      const alto = Math.max(5, (s.eva_post / 10) * 100);
      const f = UI.fmtFechaCorta(s.realizada_en);
      return '<span class="spark__col" title="' +
        UI.esc(f.dia + ' ' + f.mes + ' · EVA ' + s.eva_post) + '">' +
        '<span class="spark__bar" data-zone="' + UI.zona(s.eva_post) + '" ' +
        'style="height:' + alto + '%"></span></span>';
    }).join('');

    const pri = UI.fmtFechaCorta(datos[0].realizada_en);
    const ult = UI.fmtFechaCorta(datos[datos.length - 1].realizada_en);

    const mitad = Math.floor(datos.length / 2);
    const media = function (a) {
      return a.reduce(function (x, s) { return x + s.eva_post; }, 0) / a.length;
    };
    const delta = media(datos.slice(mitad)) - media(datos.slice(0, mitad));
    const t = Math.abs(delta) < 0.5
      ? { ic: 'arrow-right', txt: 'Estable', p: '' }
      : (delta < 0 ? { ic: 'trending-down', txt: 'Mejorando', p: 'pill--success' }
                   : { ic: 'trending', txt: 'Empeorando', p: 'pill--danger' });

    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('chart') + 'Dolor al terminar' +
          '<span class="pill ' + t.p + '" style="margin-left:auto">' +
            UI.icon(t.ic) + UI.esc(t.txt) + '</span></h2>' +
        '<div class="card">' +
          '<div class="spark">' + barras + '</div>' +
          '<div class="spark__axis">' +
            '<span>' + UI.esc(pri.dia + ' ' + pri.mes) + '</span>' +
            '<span>' + UI.esc(ult.dia + ' ' + ult.mes) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Historial -------------------------------- */

  function historialHTML() {
    if (!ses.length) {
      return '<div class="panel-seccion"><h2>' + UI.icon('list') + 'Historial</h2>' +
        UI.vacio('inbox', 'No ha llegado ninguna sesión',
          'Aquí aparecen las sesiones que llegan desde su móvil. Si te dice que ' +
          'ha entrenado y no ves nada, puede que su móvil no las haya podido ' +
          'enviar: en su pantalla de Progreso le sale si queda algo pendiente.') +
        '</div>';
    }

    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('list') + 'Historial' +
          '<span class="small subtle" style="margin-left:auto">' +
            ses.length + '</span></h2>' +
        '<div class="ses-lista">' + ses.slice(0, 30).map(sesionHTML).join('') + '</div>' +
      '</div>';
  }

  function sesionHTML(s) {
    const f = UI.fmtFechaCorta(s.realizada_en);
    const ejs = s.sesion_ejercicios || [];
    const hechos = ejs.filter(function (e) { return e.completado; }).length;

    const pills = [];
    pills.push('<span class="pill">' + UI.icon('check') + hechos + '/' + ejs.length + '</span>');

    if (s.eva_pre !== null && s.eva_post !== null) {
      const z = UI.zona(s.eva_post);
      const v = z === 'verde' ? 'success' : (z === 'amarillo' ? 'warning' : 'danger');
      const flecha = s.eva_post > s.eva_pre ? ' ↑' : (s.eva_post < s.eva_pre ? ' ↓' : '');
      pills.push('<span class="pill pill--' + v + '">EVA ' + s.eva_pre + '→' +
                 s.eva_post + flecha + '</span>');
    }
    if (s.rpe !== null)    pills.push('<span class="pill pill--outline">RPE ' + s.rpe + '</span>');
    if (s.sueno !== null)  pills.push('<span class="pill pill--outline">Sueño ' + s.sueno + '</span>');
    if (s.fatiga !== null) pills.push('<span class="pill pill--outline">Fatiga ' + s.fatiga + '</span>');
    if (s.comentario)      pills.push('<span class="pill pill--brand">' +
                                      UI.icon('message') + 'Comentario</span>');

    const filas = ejs.map(function (e) {
      const m = e.molestia;
      const etiqueta = m === null || m === undefined
        ? '<span class="subtle">—</span>'
        : '<span class="pill pill--' +
          (UI.zona(m) === 'verde' ? 'success' : UI.zona(m) === 'amarillo' ? 'warning' : 'danger') +
          '">' + m + '</span>';
      return '<tr>' +
        '<td>' + (e.completado ? UI.icon('check') : UI.icon('x')) + '</td>' +
        '<td>' + UI.esc(e.nombre || '—') + '</td>' +
        '<td class="num">' + (e.series_hechas || 0) + '</td>' +
        '<td>' + etiqueta + '</td>' +
      '</tr>';
    }).join('');

    return '' +
      '<details class="ses">' +
        '<summary>' +
          '<span class="ses__fecha"><b>' + UI.esc(f.dia) + '</b>' +
            '<span>' + UI.esc(f.mes) + '</span></span>' +
          '<span class="ses__resumen">' + pills.join('') + '</span>' +
          UI.icon('chevron-right', 'chevron') +
        '</summary>' +
        '<div class="ses__cuerpo">' +
          (s.comentario
            ? '<div class="note mt-4">' + UI.icon('message') +
              '<span>' + UI.esc(s.comentario) + '</span></div>'
            : '') +
          (filas
            ? '<table class="ejs-tabla"><tbody>' + filas + '</tbody></table>'
            : '<p class="small subtle mt-4">Sin detalle por ejercicio.</p>') +
          '<p class="xsmall subtle mt-4">' +
            UI.esc(PUI.fechaLarga(s.realizada_en)) + ' · ' +
            UI.esc(UI.fmtHora(s.realizada_en)) +
            (s.duracion_seg ? ' · ' + Math.max(1, Math.round(s.duracion_seg / 60)) + ' min' : '') +
          '</p>' +
        '</div>' +
      '</details>';
  }

  /* --------------------------- Visibilidad ------------------------------ */

  function visibilidadHTML() {
    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('eye') + 'Qué ve este paciente</h2>' +
        '<div class="card">' +
          '<div class="visib">' +
            BLOQUES.map(function (b) {
              const on = visib[b[0]] === undefined ? true : !!visib[b[0]];
              return PUI.interruptor(b[0], on, b[1], b[2]);
            }).join('') +
          '</div>' +
          '<p class="xsmall subtle mt-4">Lo que apagues no se le envía al móvil: ' +
            'no es que se esconda, es que no sale de aquí.</p>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Notas ------------------------------------ */

  function notasHTML() {
    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('message') + 'Escribirle</h2>' +
        '<div class="card">' +
          PUI.campo({
            id: 'nota-texto', tipo: 'textarea', rows: 3,
            placeholder: 'Un mensaje que verá al abrir su app…'
          }) +
          '<button class="btn btn--primary btn--sm btn--full mt-4" data-accion="nota">' +
            UI.icon('message') + 'Enviar</button>' +

          (notas.length
            ? '<div class="stack-sm mt-6">' + notas.slice(0, 5).map(function (n) {
                return '<div class="note note--plain">' +
                  UI.icon(n.leida ? 'check-circle' : 'clock') +
                  '<span><span class="small">' + UI.esc(n.texto) + '</span><br>' +
                  '<span class="xsmall subtle">' + UI.esc(PUI.haceCuanto(n.creada_en)) +
                  (n.leida ? ' · leída' : ' · sin leer') + '</span></span></div>';
              }).join('') + '</div>'
            : '') +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Acceso ----------------------------------- */

  function accesoHTML() {
    const enlace = PUI.enlaceDe(pac.codigo);
    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('link') + 'Su acceso</h2>' +
        '<div class="card">' +
          '<div class="enlace-caja"><span>' + UI.esc(enlace) + '</span></div>' +
          '<div class="row wrap mt-4" style="gap:var(--sp-2)">' +
            '<button class="btn btn--primary btn--sm" data-accion="copiar">' +
              UI.icon('copy') + 'Copiar</button>' +
            '<button class="btn btn--secondary btn--sm" data-accion="whatsapp">' +
              UI.icon('message') + 'WhatsApp</button>' +
            '<button class="btn btn--secondary btn--sm" data-accion="regenerar">' +
              UI.icon('rotate') + 'Nuevo código</button>' +
          '</div>' +
          '<p class="xsmall subtle mt-4">Si genera un código nuevo, el enlace ' +
            'anterior deja de funcionar al instante.</p>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Eventos ---------------------------------- */

  function enlazar() {
    // Interruptores de visibilidad: se guardan al momento.
    UI.qsa('[data-visib]').forEach(function (b) {
      b.addEventListener('click', async function () {
        const clave = b.getAttribute('data-visib');
        const nuevo = !b.classList.contains('is-on');

        b.classList.toggle('is-on', nuevo);
        b.setAttribute('aria-checked', nuevo);
        visib[clave] = nuevo;

        try {
          await PanelDatos.guardarVisibilidad(pac.id, visib);
          pac.visibilidad = Object.assign({}, visib);
          UI.toast(nuevo ? 'Ahora lo ve' : 'Ya no lo ve');
        } catch (e) {
          // Se deshace para no mentir sobre lo que está guardado.
          b.classList.toggle('is-on', !nuevo);
          b.setAttribute('aria-checked', !nuevo);
          visib[clave] = !nuevo;
          UI.toast('No se ha podido guardar', 'alert');
        }
      });
    });

    UI.qsa('[data-accion]').forEach(function (b) {
      const a = b.getAttribute('data-accion');
      if (a === 'nota')      b.addEventListener('click', enviarNota);
      if (a === 'copiar')    b.addEventListener('click', function () {
        PUI.copiar(PUI.enlaceDe(pac.codigo), 'Enlace copiado');
      });
      if (a === 'whatsapp')  b.addEventListener('click', function () {
        const t = 'Hola ' + pac.nombre + ', aquí tienes tu programa de ejercicios: ' +
                  PUI.enlaceDe(pac.codigo);
        window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
      });
      if (a === 'regenerar') b.addEventListener('click', regenerar);
    });
  }

  async function enviarNota() {
    const campo = UI.qs('#nota-texto');
    const texto = (campo.value || '').trim();
    if (!texto) { campo.focus(); return; }

    try {
      await PanelDatos.escribirNota(pac.id, texto);
      campo.value = '';
      notas = await PanelDatos.notasDe(pac.id);
      pintar();
      UI.toast('Nota enviada');
    } catch (e) {
      UI.toast('No se ha podido enviar', 'alert');
    }
  }

  async function regenerar() {
    if (!confirm('El enlace actual dejará de funcionar y habrá que mandarle uno nuevo. ' +
                 '¿Seguir?')) return;
    try {
      const p = await PanelDatos.regenerarCodigo(pac.id);
      pac.codigo = p.codigo;
      pintar();
      UI.toast('Código nuevo generado');
    } catch (e) {
      UI.toast('No se ha podido regenerar', 'alert');
    }
  }

  return { render: render, montar: montar };
})();
