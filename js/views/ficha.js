/* ===========================================================================
   views/ficha.js — Pantalla 3: ficha individual de un ejercicio
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.ficha = (function () {

  function render(params) {
    const e = UI.ejercicio(params.id);

    if (!e) {
      return '' +
        '<div class="topbar">' + volver() + '<h2>Ejercicio</h2></div>' +
        UI.vacio('inbox', 'Ejercicio no encontrado',
          'Este ejercicio ya no existe en el programa.',
          '<a class="btn btn--secondary mt-4" href="#/ejercicios">Ver todos los ejercicios</a>');
    }

    const cat    = UI.categoria(e.categoria);
    const fasesE = fasesDe(e.id);
    const veces  = Store.vecesHecho(e.id);

    const tags = [];
    tags.push('<span class="pill pill--brand">' + UI.icon(cat.icono) + UI.esc(cat.nombre) + '</span>');
    fasesE.forEach(function (f) {
      tags.push('<span class="pill pill--outline">' + UI.txt(f.nombre) + '</span>');
    });
    if (veces) {
      tags.push('<span class="pill pill--success">' + UI.icon('check') +
                veces + (veces === 1 ? ' vez' : ' veces') + '</span>');
    }

    return '' +
      '<div class="topbar">' + volver() + '<h2 class="grow">Ficha del ejercicio</h2></div>' +

      '<article class="screen">' +
        '<header class="ficha__head">' +
          '<h1>' + UI.txt(e.nombre) + '</h1>' +
          '<div class="ficha__tags">' + tags.join('') + '</div>' +
          (UI.tiene(e.objetivo) ? '<p class="lead">' + UI.txt(e.objetivo) + '</p>' : '') +
        '</header>' +

        '<div class="ficha__media">' + UI.media(e) + '</div>' +

        dosificacionHTML(e) +
        bloque('Posición inicial', 'person', UI.tiene(e.posicionInicial)
          ? '<p>' + UI.txt(e.posicionInicial) + '</p>' : '') +
        bloque('Ejecución', 'play', pasosHTML(e.ejecucion)) +
        bloque('Material', 'tool', UI.ilist(e.material, 'check', '')) +
        bloque('Precauciones', 'shield', UI.ilist(e.precauciones, 'alert', 'warn')) +
        bloque('Errores frecuentes', 'x', UI.ilist(e.erroresComunes, 'x', 'danger')) +
        nivelesHTML(e) +
        notaHTML(e) +

        accionesHTML(e, fasesE) +
      '</article>';
  }

  function volver() {
    return '<a class="icon-btn" href="#/ejercicios" aria-label="Volver">' +
           UI.icon('arrow-left') + '</a>';
  }

  /** Fases en las que aparece este ejercicio. */
  function fasesDe(id) {
    return UI.fases().filter(function (f) {
      return (f.ejercicios || []).indexOf(id) !== -1;
    });
  }

  /* --------------------------- Bloque genérico ------------------------- */

  /** Devuelve '' si el contenido está vacío, para no dejar secciones huecas. */
  function bloque(titulo, ic, contenido) {
    if (!contenido) return '';
    return '' +
      '<section class="ficha__block">' +
        '<h3>' + UI.icon(ic) + UI.esc(titulo) + '</h3>' +
        contenido +
      '</section>';
  }

  /* --------------------------- Dosificación ---------------------------- */

  function dosificacionHTML(e) {
    const d = e.dosificacion || {};
    const cajas = [];

    if (d.series)   cajas.push(spec(d.series, 'series'));
    if (d.reps)     cajas.push(spec(d.reps, 'reps'));
    if (d.mantener) cajas.push(spec(d.mantener + 's', 'mantener'));
    if (d.descanso) cajas.push(spec(d.descanso + 's', 'descanso'));

    if (!cajas.length && !UI.tiene(d.tempo) && !UI.tiene(d.rpeObjetivo)) return '';

    const extras = [];
    if (UI.tiene(d.tempo))       extras.push('<strong>Tempo:</strong> ' + UI.txt(d.tempo));
    if (UI.tiene(d.rpeObjetivo)) extras.push('<strong>Esfuerzo objetivo:</strong> ' + UI.txt(d.rpeObjetivo));
    if (d.lado === 'unilateral') extras.push('Se realiza <strong>por cada lado</strong>');

    return bloque('Dosificación', 'repeat',
      (cajas.length ? '<div class="specs">' + cajas.join('') + '</div>' : '') +
      (extras.length ? '<p class="small muted mt-4">' + extras.join(' · ') + '</p>' : '')
    );
  }

  function spec(valor, etiqueta) {
    return '<div class="spec"><b>' + UI.esc(valor) + '</b><span>' + UI.esc(etiqueta) + '</span></div>';
  }

  /* --------------------------- Pasos ----------------------------------- */

  function pasosHTML(pasos) {
    if (!UI.tiene(pasos)) return '';
    return '<ol class="steps">' + pasos.map(function (p) {
      return '<li class="step"><span>' + UI.txt(p) + '</span></li>';
    }).join('') + '</ol>';
  }

  /* --------------------------- Progresiones ---------------------------- */

  function nivelesHTML(e) {
    const up   = e.progresiones || [];
    const down = e.regresiones  || [];
    if (!up.length && !down.length) return '';

    const fila = function (n, clase, etiquetaFallback) {
      return '<div class="level ' + clase + '">' +
        '<span class="level__badge">' + UI.txt(n.nivel || etiquetaFallback) + '</span>' +
        '<span>' + UI.txt(n.descripcion) + '</span>' +
      '</div>';
    };

    let html = '';

    if (up.length) {
      html += '<p class="small muted" style="margin-bottom:var(--sp-2)">' +
              UI.icon('trending') + ' Para progresar</p>' +
              '<div class="levels">' +
              up.map(function (n) { return fila(n, 'level--up', 'Progresión'); }).join('') +
              '</div>';
    }
    if (down.length) {
      html += '<p class="small muted" style="margin:var(--sp-4) 0 var(--sp-2)">' +
              UI.icon('trending-down') + ' Si molesta, regresar a</p>' +
              '<div class="levels">' +
              down.map(function (n) { return fila(n, 'level--down', 'Regresión'); }).join('') +
              '</div>';
    }

    return bloque('Niveles', 'layers', html);
  }

  /* --------------------------- Nota del fisio -------------------------- */

  function notaHTML(e) {
    if (!UI.tiene(e.notaFisio)) return '';
    return '<div class="note note--plain" style="margin-bottom:var(--sp-6)">' + UI.icon('info') +
           '<span><strong>Nota del fisioterapeuta.</strong> ' + UI.txt(e.notaFisio) + '</span></div>';
  }

  /* --------------------------- Acciones -------------------------------- */

  function accionesHTML(e, fasesE) {
    const f = fasesE[0];
    return '' +
      '<div class="ficha__actions">' +
        (f ? '<a class="btn btn--primary" href="#/entreno/' + UI.esc(f.id) + '">' +
               UI.icon('play') + 'Entrenar esta fase</a>' : '') +
        '<a class="btn btn--secondary" href="#/ejercicios">' +
          UI.icon('list') + 'Todos los ejercicios</a>' +
      '</div>';
  }

  return { render: render };
})();
