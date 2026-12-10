/* ===========================================================================
   views/progreso.js — Pantalla 5: registro de sesiones y seguimiento
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.progreso = (function () {

  function render() {
    const ses = Store.sesiones();
    const st  = Store.stats();

    if (!ses.length) {
      return '' +
        '<div class="topbar"><h1>Progreso</h1></div>' +
        UI.vacio('chart', 'Todavía sin sesiones',
          'Cuando completes tu primera sesión aparecerán aquí tu historial, la evolución del dolor y tu adherencia.',
          '<a class="btn btn--primary mt-4" href="#/entreno">' + UI.icon('play') + 'Empezar ahora</a>');
    }

    return '' +
      '<div class="topbar"><h1>Progreso</h1></div>' +
      '<div class="screen">' +
        statsHTML(st) +
        pendientesHTML() +
        evolucionHTML(ses) +
        adherenciaHTML() +
        historialHTML(ses) +
        herramientasHTML() +
      '</div>';
  }

  /* --------------------------- Métricas -------------------------------- */

  function statsHTML(st) {
    const cajas = [];

    cajas.push(stat('check-circle', 'Sesiones', st.sesiones,
      st.totalPlan ? ' / ' + st.totalPlan : ''));

    cajas.push(stat('flame', 'Racha', st.racha, st.racha === 1 ? ' día' : ' días'));

    cajas.push(stat('pulse', 'Dolor medio',
      st.evaMedia !== null ? UI.decimal(st.evaMedia) : '—',
      st.evaMedia !== null ? ' / 10' : ''));

    cajas.push(stat('clock', 'Tiempo total', UI.fmtMin(st.minutos), ''));

    return '<section class="section mt-4"><div class="stats">' + cajas.join('') + '</div></section>';
  }

  function stat(ic, etiqueta, valor, unidad) {
    return '' +
      '<div class="stat">' +
        '<div class="stat__label">' + UI.icon(ic) + UI.esc(etiqueta) + '</div>' +
        '<div class="stat__value">' + UI.esc(valor) +
          (unidad ? '<span class="stat__unit">' + UI.esc(unidad) + '</span>' : '') +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Evolución del dolor --------------------- */

  function evolucionHTML(ses) {
    // El fisio puede apagar este bloque. Si lo ha hecho, aquí no va nada: ni
    // la gráfica ni el aviso de que falta una sesión para verla, que sería
    // prometer algo que no va a aparecer.
    if (window.Datos && Datos.puedeVer && !Datos.puedeVer('grafica_dolor')) return '';

    // Últimas 14 sesiones con EVA posterior, en orden cronológico.
    const datos = ses.filter(function (s) { return s.evaPost !== null; })
                     .slice(0, 14)
                     .reverse();

    // Con una sola sesión no hay evolución que dibujar: una barra suelta no
    // dice nada. Antes se devolvía cadena vacía y la sección desaparecía sin
    // más, así que el paciente al que su fisio acababa de encender la gráfica
    // miraba y no veía nada: parecía roto. Ahora se dice por qué.
    if (datos.length === 1) {
      return '' +
        '<section class="section">' +
          '<header class="row-between"><h2>Dolor al terminar</h2></header>' +
          '<div class="card">' +
            '<p class="small">Cuando termines <strong>una sesión más</strong> ' +
              'aparecerá aquí la evolución de tu dolor.</p>' +
            '<p class="xsmall subtle mt-2">De momento solo hay una medida ' +
              '(EVA ' + UI.esc(datos[0].evaPost) + '), y con una no se puede ' +
              'ver si sube o baja.</p>' +
          '</div>' +
        '</section>';
    }

    if (datos.length === 0) return '';

    const cols = datos.map(function (s) {
      const alto = Math.max(4, (s.evaPost / 10) * 100);
      const z    = UI.zona(s.evaPost);
      const f    = UI.fmtFechaCorta(s.fecha);
      return '<span class="spark__col" title="' + UI.esc(f.dia + ' ' + f.mes + ' · EVA ' + s.evaPost) + '">' +
               '<span class="spark__bar" data-zone="' + z + '" style="height:' + alto + '%"></span>' +
             '</span>';
    }).join('');

    const pri = UI.fmtFechaCorta(datos[0].fecha);
    const ult = UI.fmtFechaCorta(datos[datos.length - 1].fecha);

    // Tendencia: media de la primera mitad frente a la segunda.
    const mitad = Math.floor(datos.length / 2);
    const media = function (arr) {
      return arr.reduce(function (a, s) { return a + s.evaPost; }, 0) / arr.length;
    };
    const delta = media(datos.slice(mitad)) - media(datos.slice(0, mitad));

    const tendencia = Math.abs(delta) < 0.5
      ? { ic: 'arrow-right', txt: 'Dolor estable', pill: '' }
      : (delta < 0
          ? { ic: 'trending-down', txt: 'Tendencia a la baja', pill: 'pill--success' }
          : { ic: 'trending', txt: 'Tendencia al alza', pill: 'pill--warning' });

    return '' +
      '<section class="section">' +
        '<header class="row-between">' +
          '<h2>Dolor al terminar</h2>' +
          '<span class="pill ' + tendencia.pill + '">' + UI.icon(tendencia.ic) +
            UI.esc(tendencia.txt) + '</span>' +
        '</header>' +
        '<div class="card">' +
          '<div class="spark">' + cols + '</div>' +
          '<div class="spark__axis">' +
            '<span>' + UI.esc(pri.dia + ' ' + pri.mes) + '</span>' +
            '<span>' + UI.esc(ult.dia + ' ' + ult.mes) + '</span>' +
          '</div>' +
          '<p class="xsmall subtle mt-4">Cada barra es una sesión. Verde 0–3, ámbar 4–5, rojo 6–10.</p>' +
        '</div>' +
      '</section>';
  }

  /* --------------------------- Adherencia ------------------------------ */

  function adherenciaHTML() {
    const filas = [];
    let maximo = 0;

    UI.fases().forEach(function (f) {
      UI.ejerciciosDeFase(f.id).forEach(function (e) {
        const n = Store.vecesHecho(e.id);
        if (n > maximo) maximo = n;
        filas.push({ nombre: e.nombre, n: n });
      });
    });

    if (!filas.length || !maximo) return '';

    filas.sort(function (a, b) { return b.n - a.n; });

    const html = filas.slice(0, 12).map(function (r) {
      return '' +
        '<div class="adherence__row">' +
          '<span class="adherence__name" title="' + UI.esc(r.nombre) + '">' + UI.txt(r.nombre) + '</span>' +
          '<span class="adherence__bar">' +
            UI.bar(maximo ? (r.n / maximo) * 100 : 0, r.n ? 'success' : '') +
          '</span>' +
          '<span class="adherence__n">' + r.n + '</span>' +
        '</div>';
    }).join('');

    return '' +
      '<section class="section">' +
        '<header><h2>Ejercicios realizados</h2></header>' +
        '<div class="card"><div class="adherence">' + html + '</div></div>' +
      '</section>';
  }

  /* --------------------------- Lo que falta por enviar ------------------ */

  /**
   * Detalle de lo que no ha llegado al fisio, con el botón de reintentar.
   *
   * No se pinta nada si todo está entregado: el caso normal no debe dar la
   * sensación de que algo va mal.
   */
  function pendientesHTML() {
    if (!window.Datos || !Datos.sinEntregar) return '';

    const pend = Datos.pendientes();
    const apar = Datos.apartadas().length;
    if (pend + apar === 0) return '';

    const lineas = [];

    if (pend) {
      lineas.push('<p class="small">' +
        '<strong>' + pend + (pend === 1 ? ' sesión' : ' sesiones') +
        '</strong> esperando a subir. Se envían solas cuando haya conexión.</p>');
    }

    if (apar) {
      lineas.push('<p class="small">' +
        '<strong>' + apar + (apar === 1 ? ' sesión' : ' sesiones') +
        '</strong> que el servidor no ha aceptado. No se han perdido: siguen ' +
        'guardadas aquí y en el archivo que puedes descargar más abajo. ' +
        'Avisa a tu fisioterapeuta de que no le han llegado.</p>');
    }

    return '' +
      '<section class="section">' +
        '<header><h2>Falta por enviar</h2></header>' +
        '<div class="note note--warn">' + UI.icon('alert') +
          '<span>' + lineas.join('') +
            '<button class="btn btn--secondary btn--sm mt-2" data-accion="reintentar">' +
              UI.icon('rotate') + 'Reintentar ahora</button>' +
          '</span>' +
        '</div>' +
      '</section>';
  }

  /* --------------------------- Sello de envío --------------------------- */

  /**
   * Dice si esa sesión ha llegado al fisio.
   *
   * Devuelve cadena vacía para las sesiones antiguas, de antes de que la app
   * guardara este estado: no consta que estén enviadas, pero tampoco que no
   * lo estén, y pintar «pendiente» sobre algo que sí llegó asusta sin motivo.
   */
  function selloEnvio(s) {
    if (!s.envio) return '';

    if (s.envio === 'enviada') {
      return '<span class="pill pill--success">' + UI.icon('check-circle') +
             'Enviada</span>';
    }
    if (s.envio === 'apartada') {
      return '<span class="pill pill--danger">' + UI.icon('alert') +
             'No enviada</span>';
    }
    return '<span class="pill pill--warning">' + UI.icon('clock') +
           'Pendiente</span>';
  }

  /* --------------------------- Historial ------------------------------- */

  function historialHTML(ses) {
    const filas = ses.slice(0, 20).map(function (s) {
      const f = UI.fmtFechaCorta(s.fecha);

      const metas = [];
      metas.push('<span class="pill">' + UI.icon('check') + s.hechos.length + '</span>');

      if (s.evaPost !== null) {
        const z = UI.zona(s.evaPost);
        const v = z === 'verde' ? 'success' : (z === 'amarillo' ? 'warning' : 'danger');
        metas.push('<span class="pill pill--' + v + '">EVA ' + s.evaPost + '</span>');
      }
      if (s.rpe !== null) metas.push('<span class="pill pill--outline">RPE ' + s.rpe + '</span>');
      if (s.duracionSeg) metas.push('<span class="pill pill--outline">' +
        Math.max(1, Math.round(s.duracionSeg / 60)) + ' min</span>');

      // Sello de envío. Va al final de la fila porque lo que más se consulta
      // son los datos del entreno; esto solo se mira cuando hay dudas.
      const sello = selloEnvio(s);
      if (sello) metas.push(sello);

      return '' +
        '<div class="session">' +
          '<span class="session__date"><b>' + UI.esc(f.dia) + '</b><span>' + UI.esc(f.mes) + '</span></span>' +
          '<span class="session__body">' +
            '<span class="session__name">' +
              (UI.tiene(s.faseNombre) ? UI.txt(s.faseNombre) : 'Sesión') +
            '</span>' +
            '<span class="session__meta">' + metas.join('') + '</span>' +
            (s.nota ? '<span class="xsmall muted" style="display:block;margin-top:6px">' +
              UI.icon('info') + ' ' + UI.esc(s.nota) + '</span>' : '') +
          '</span>' +
        '</div>';
    }).join('');

    return '' +
      '<section class="section">' +
        '<header class="row-between">' +
          '<h2>Historial</h2>' +
          '<span class="small subtle">' + ses.length +
            (ses.length === 1 ? ' sesión' : ' sesiones') + '</span>' +
        '</header>' +
        '<div class="sessions">' + filas + '</div>' +
        (ses.length > 20
          ? '<p class="xsmall subtle center mt-4">Se muestran las 20 más recientes.</p>'
          : '') +
      '</section>';
  }

  /* --------------------------- Herramientas ---------------------------- */

  function herramientasHTML() {
    return '' +
      '<section class="section">' +
        '<header><h2>Compartir con tu fisioterapeuta</h2></header>' +
        '<div class="card">' +
          '<p class="small muted" style="margin-bottom:var(--sp-4)">' +
            'Tu fisioterapeuta ve cada sesión en cuanto llega. Esto es el respaldo: ' +
            'una copia completa de tu progreso, con el estado de envío de cada sesión, ' +
            'para mandársela por el canal que uséis si algo no le ha llegado.</p>' +
          '<div class="row wrap" style="gap:var(--sp-2)">' +
            '<button class="btn btn--primary btn--sm" data-accion="descargar">' +
              UI.icon('download') + 'Descargar progreso</button>' +
            '<button class="btn btn--secondary btn--sm" data-accion="copiar">' +
              UI.icon('layers') + 'Copiar al portapapeles</button>' +
            '<button class="btn btn--danger btn--sm" data-accion="borrar">' +
              UI.icon('trash') + 'Borrar todo</button>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  /* --------------------------- Eventos --------------------------------- */

  function montar() {
    UI.qsa('[data-accion]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const a = btn.getAttribute('data-accion');
        if (a === 'descargar')  descargar();
        if (a === 'copiar')     copiar();
        if (a === 'borrar')     borrar();
        if (a === 'reintentar') reintentar();
      });
    });
  }

  function nombreArchivo() {
    const m = UI.meta();
    const base = (UI.tiene(m.paciente) && !UI.esPlantilla(m.paciente) ? m.paciente : 'progreso')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')   // quita acentos
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return base + '-' + new Date().toISOString().slice(0, 10) + '.json';
  }

  /**
   * Vuelve a intentar enviar lo que falta, ahora mismo y a mano.
   *
   * Las apartadas vuelven antes a la cola: si el paciente le da al botón es
   * porque cree que ya se puede, y lo que las apartó pudo ser pasajero.
   */
  function reintentar() {
    if (!window.Datos) return;

    Datos.reintentarApartadas();
    UI.toast('Reintentando el envío…', 'rotate');

    Datos.sincronizar().then(function (r) {
      if (r.subidas > 0) {
        UI.toast(r.subidas === 1
          ? 'Enviada 1 sesión a tu fisioterapeuta'
          : 'Enviadas ' + r.subidas + ' sesiones a tu fisioterapeuta');
      } else if (r.cortada === 'red') {
        UI.toast('Sigue sin haber conexión', 'alert');
      } else if (r.cortada === 'codigo') {
        UI.toast('Tu enlace ya no vale: pídele uno nuevo a tu fisio', 'alert');
      } else {
        UI.toast('El servidor sigue sin aceptarlas', 'alert');
      }
      // Repinta la pantalla para que los sellos y el aviso digan la verdad.
      Router.render();
    }).catch(function () {
      UI.toast('No se ha podido reintentar ahora', 'alert');
    });
  }

  function descargar() {
    try {
      const blob = new Blob([Store.exportar()], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo();
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      UI.toast('Archivo descargado', 'download');
    } catch (e) {
      UI.toast('No se pudo descargar. Prueba a copiarlo.', 'alert');
    }
  }

  function copiar() {
    const texto = Store.exportar();

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto)
        .then(function () { UI.toast('Copiado al portapapeles'); })
        .catch(function () { copiarFallback(texto); });
    } else {
      copiarFallback(texto);
    }
  }

  /** Alternativa para navegadores sin permiso de portapapeles en file://. */
  function copiarFallback(texto) {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    UI.toast(ok ? 'Copiado al portapapeles' : 'No se pudo copiar', ok ? 'check-circle' : 'alert');
  }

  function borrar() {
    if (!confirm('¿Borrar todo el historial de sesiones? Esta acción no se puede deshacer.')) return;
    Store.borrar();
    UI.toast('Historial borrado', 'trash');
    Router.render();
  }

  return { render: render, montar: montar };
})();
