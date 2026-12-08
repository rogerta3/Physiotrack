/* ===========================================================================
   views/ejercicios.js — Pantalla 2: listado de todos los ejercicios
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.ejercicios = (function () {

  let filtro = 'todos';   // se conserva mientras dure la sesión de navegación

  /* --------------------------- Render ---------------------------------- */

  function render() {
    const fases = UI.fases();
    const total = UI.totalEjerciciosAsignados();

    if (!total) {
      return '' +
        cabecera() +
        UI.vacio(
          'inbox',
          'Todavía no hay ejercicios',
          'Cuando se cargue la rutina en js/data.js, los ejercicios aparecerán aquí agrupados por fase.',
          '<a class="btn btn--secondary mt-4" href="#/inicio">' + UI.icon('arrow-left') + 'Volver al inicio</a>'
        );
    }

    return '' +
      cabecera() +
      filtrosHTML() +
      '<div class="ex-groups" data-grupos>' + gruposHTML(fases) + '</div>';
  }

  function cabecera() {
    return '<div class="topbar"><h1>Ejercicios</h1></div>';
  }

  /* --------------------------- Filtros --------------------------------- */

  /** Solo se ofrecen las categorías realmente usadas por algún ejercicio. */
  function categoriasUsadas() {
    const usadas = {};
    UI.fases().forEach(function (f) {
      UI.ejerciciosDeFase(f.id).forEach(function (e) {
        if (e.categoria) usadas[e.categoria] = true;
      });
    });
    return (UI.prog().categorias || []).filter(function (c) { return usadas[c.id]; });
  }

  function filtrosHTML() {
    const cats = categoriasUsadas();
    if (cats.length < 2) return '';

    const chips = ['<button class="chip' + (filtro === 'todos' ? ' is-active' : '') +
                   '" data-filtro="todos">Todos</button>']
      .concat(cats.map(function (c) {
        return '<button class="chip' + (filtro === c.id ? ' is-active' : '') +
               '" data-filtro="' + UI.esc(c.id) + '">' + UI.esc(c.nombre) + '</button>';
      }));

    return '<div class="filters"><div class="chips">' + chips.join('') + '</div></div>';
  }

  /* --------------------------- Grupos por fase ------------------------- */

  function gruposHTML(fases) {
    const bloques = fases.map(function (f) {
      let ejs = UI.ejerciciosDeFase(f.id);
      if (!ejs.length) return '';

      if (filtro !== 'todos') {
        ejs = ejs.filter(function (e) { return e.categoria === filtro; });
        if (!ejs.length) return '';
      }

      const hechos = ejs.filter(function (e) { return Store.hechoHoy(e.id); }).length;

      return '' +
        '<section class="ex-group">' +
          '<div class="ex-group__head">' +
            '<h2>' + UI.txt(f.nombre) + '</h2>' +
            '<span class="small subtle num">' + hechos + '/' + ejs.length + ' hoy</span>' +
          '</div>' +
          (UI.tiene(f.objetivo) ? '<p class="small muted" style="margin-bottom:var(--sp-3)">' +
              UI.txt(f.objetivo) + '</p>' : '') +
          '<div class="ex-list">' + ejs.map(tarjeta).join('') + '</div>' +
        '</section>';
    }).filter(Boolean);

    if (!bloques.length) {
      return UI.vacio('inbox', 'Sin resultados',
        'Ningún ejercicio coincide con este filtro. Prueba con otra categoría.');
    }

    return bloques.join('');
  }

  /* --------------------------- Tarjeta de ejercicio -------------------- */

  function tarjeta(e, i) {
    const cat    = UI.categoria(e.categoria);
    const dosis  = UI.dosisResumen(e);
    const hecho  = Store.hechoHoy(e.id);
    const veces  = Store.vecesHecho(e.id);

    const meta = [];
    meta.push('<span class="pill pill--outline">' + UI.icon(cat.icono) + UI.esc(cat.nombre) + '</span>');
    if (dosis) meta.push('<span class="num">' + UI.esc(dosis) + '</span>');
    if (veces) meta.push('<span class="subtle">· ' + veces + '×</span>');

    return '' +
      '<a class="card-link' + (hecho ? ' is-done' : '') + '" href="#/ejercicio/' + UI.esc(e.id) + '">' +
        thumb(e, i, hecho, cat) +
        '<span class="card-link__body">' +
          '<span class="card-link__title">' + UI.txt(e.nombre) + '</span>' +
          '<span class="card-link__meta">' + meta.join('') + '</span>' +
        '</span>' +
        UI.icon('chevron-right', 'chevron') +
      '</a>';
  }

  function thumb(e, i, hecho, cat) {
    if (hecho) {
      return '<span class="thumb thumb--done">' + UI.icon('check') + '</span>';
    }
    const img = e.media && e.media.imagen;
    if (img) {
      return '<span class="thumb"><img src="' + UI.esc(img) + '" alt="' +
             UI.esc((e.media && e.media.alt) || e.nombre) + '" loading="lazy"></span>';
    }
    return '<span class="thumb">' + UI.icon(cat.icono) + '</span>';
  }

  /* --------------------------- Eventos --------------------------------- */

  function montar() {
    UI.qsa('[data-filtro]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        filtro = btn.getAttribute('data-filtro');

        UI.qsa('[data-filtro]').forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });

        const cont = UI.qs('[data-grupos]');
        if (cont) cont.innerHTML = gruposHTML(UI.fases());
      });
    });
  }

  return { render: render, montar: montar };
})();
