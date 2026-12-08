/* ===========================================================================
   views/inicio.js — Pantalla 1: bienvenida y resumen del programa
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.inicio = (function () {

  function render() {
    const m  = UI.meta();
    const st = Store.stats();

    return '' +
      heroHTML(m) +
      avanceHTML(st) +
      fasesHTML() +
      indicacionesHTML(m) +
      semaforoHTML(m) +
      avisoPlantillaHTML();
  }

  /* --------------------------- Hero ------------------------------------- */

  function heroHTML(m) {
    const facts = [];

    if (m.duracionSemanas)   facts.push(pill('calendar', m.duracionSemanas + ' semanas'));
    if (m.sesionesPorSemana) facts.push(pill('repeat', m.sesionesPorSemana + ' sesiones/semana'));

    const nEj = UI.totalEjerciciosAsignados();
    if (nEj) facts.push(pill('list', nEj + (nEj === 1 ? ' ejercicio' : ' ejercicios')));

    const quien = [];
    if (UI.tiene(m.paciente))    quien.push('<div><dt>Paciente</dt><dd>' + UI.txt(m.paciente) + '</dd></div>');
    if (UI.tiene(m.profesional)) quien.push('<div><dt>Fisioterapeuta</dt><dd>' + UI.txt(m.profesional) + '</dd></div>');
    if (UI.tiene(m.centro))      quien.push('<div><dt>Centro</dt><dd>' + UI.txt(m.centro) + '</dd></div>');
    if (UI.tiene(m.fechaInicio)) quien.push('<div><dt>Inicio</dt><dd>' + UI.esc(UI.fmtFechaLarga(m.fechaInicio)) + '</dd></div>');

    return '' +
      '<section class="screen hero">' +
        '<div class="hero__mark">' + UI.icon('pulse') + '</div>' +
        (UI.tiene(m.subtitulo) ? '<p class="eyebrow">' + UI.txt(m.subtitulo) + '</p>' : '') +
        '<h1>' + UI.txt(m.nombre) + '</h1>' +
        (UI.tiene(m.objetivo) ? '<p class="hero__sub">' + UI.txt(m.objetivo) + '</p>' : '') +
        (facts.length ? '<div class="hero__facts">' + facts.join('') + '</div>' : '') +
        (quien.length ? '<dl class="hero__who">' + quien.join('') + '</dl>' : '') +
      '</section>';
  }

  function pill(ic, texto) {
    return '<span class="pill pill--brand">' + UI.icon(ic) + UI.esc(texto) + '</span>';
  }

  /* --------------------------- Avance ----------------------------------- */

  function avanceHTML(st) {
    const faseSug = faseSugerida();
    const pct = st.porcentaje !== null ? st.porcentaje
              : (st.sesiones ? Math.min(100, st.sesiones * 12) : 0);

    const etiqueta = st.totalPlan
      ? st.sesiones + '/' + st.totalPlan
      : String(st.sesiones);

    const resumen = st.sesiones === 0
      ? 'Aún no has registrado ninguna sesión.'
      : st.sesiones + (st.sesiones === 1 ? ' sesión completada' : ' sesiones completadas') +
        (st.racha > 1 ? ' · ' + st.racha + ' días seguidos' : '');

    const cta = faseSug
      ? '<a class="btn btn--primary btn--full mt-4" href="#/entreno/' + UI.esc(faseSug.id) + '">' +
          UI.icon('play') + (st.sesiones ? 'Continuar con ' + UI.esc(faseSug.nombre) : 'Empezar la primera sesión') +
        '</a>'
      : '<a class="btn btn--secondary btn--full mt-4" href="#/ejercicios">' +
          UI.icon('list') + 'Ver los ejercicios' +
        '</a>';

    return '' +
      '<section class="section">' +
        '<div class="card">' +
          '<div class="overview">' +
            UI.ring(pct, 84, etiqueta, 'sesiones') +
            '<div class="overview__meta">' +
              '<h3>Tu avance</h3>' +
              '<p class="small muted">' + UI.esc(resumen) + '</p>' +
            '</div>' +
          '</div>' +
          cta +
        '</div>' +
      '</section>';
  }

  /** Fase a proponer: la última entrenada si tiene ejercicios, o la primera útil. */
  function faseSugerida() {
    const ultima = Store.ultimaFase();
    if (ultima) {
      const f = UI.fase(ultima);
      if (f && (f.ejercicios || []).length) return f;
    }
    return UI.primeraFaseUtil();
  }

  /* --------------------------- Fases ----------------------------------- */

  function fasesHTML() {
    const fases = UI.fases();
    if (!fases.length) return '';

    const filas = fases.map(function (f, i) {
      const n     = (f.ejercicios || []).length;
      const vacia = n === 0;
      const color = f.color && f.color !== 'teal' ? ' phase__num--' + f.color : '';

      const meta = vacia
        ? 'Sin ejercicios asignados todavía'
        : n + (n === 1 ? ' ejercicio' : ' ejercicios');

      const inner = '' +
        '<span class="phase__num' + color + '">' + (i + 1) + '</span>' +
        '<span class="phase__body">' +
          '<span class="phase__name">' + UI.txt(f.nombre) + '</span>' +
          '<span class="phase__sub">' +
            (UI.tiene(f.subtitulo) ? UI.txt(f.subtitulo) + ' · ' : '') +
            UI.esc(meta) +
          '</span>' +
        '</span>' +
        (vacia ? '' : UI.icon('chevron-right', 'chevron'));

      return vacia
        ? '<div class="phase is-empty">' + inner + '</div>'
        : '<a class="phase" href="#/entreno/' + UI.esc(f.id) + '">' + inner + '</a>';
    }).join('');

    return '' +
      '<section class="section">' +
        '<header><h2>Fases del programa</h2></header>' +
        '<div class="phases">' + filas + '</div>' +
      '</section>';
  }

  /* --------------------------- Indicaciones ---------------------------- */

  function indicacionesHTML(m) {
    if (!UI.tiene(m.indicaciones)) return '';
    return '' +
      '<section class="section">' +
        '<header><h2>Antes de empezar</h2></header>' +
        '<div class="card">' + UI.ilist(m.indicaciones, 'check-circle', 'ok') + '</div>' +
      '</section>';
  }

  /* --------------------------- Semáforo -------------------------------- */

  function semaforoHTML(m) {
    const s = m.semaforo;
    if (!s) return '';

    const fila = function (clave, variante) {
      const z = s[clave];
      if (!z) return '';
      return '<li>' +
        '<span class="pill pill--' + variante + '">' + UI.esc(z.rango || '') + '</span>' +
        '<span><strong>' + UI.txt(z.etiqueta) + '</strong>' +
          (UI.tiene(z.nota) ? '<br><span class="small muted">' + UI.txt(z.nota) + '</span>' : '') +
        '</span>' +
      '</li>';
    };

    return '' +
      '<section class="section">' +
        '<header>' +
          '<h2>Cómo medir tu dolor</h2>' +
          '<p class="small muted mt-2">Puntúa de 0 a 10 durante cada ejercicio y usa esta referencia.</p>' +
        '</header>' +
        '<div class="card">' +
          '<ul class="ilist" style="gap:var(--sp-4)">' +
            fila('verde', 'success') +
            fila('amarillo', 'warning') +
            fila('rojo', 'danger') +
          '</ul>' +
        '</div>' +
      '</section>';
  }

  /* --------------------------- Aviso de plantilla ---------------------- */

  /** Solo se muestra mientras el programa siga con textos de plantilla. */
  function avisoPlantillaHTML() {
    const m = UI.meta();
    const sinRellenar = UI.esPlantilla(m.nombre) || UI.totalEjerciciosAsignados() === 0 ||
      (UI.prog().ejercicios || []).some(function (e) { return UI.esPlantilla(e.nombre); });

    if (!sinRellenar) return '';

    return '' +
      '<section class="section">' +
        '<div class="note note--warn">' + UI.icon('info') +
          '<span><strong>Programa sin contenido clínico todavía.</strong><br>' +
          'La estructura está lista. Para cargar la rutina real, edita ' +
          '<code>js/data.js</code> siguiendo las instrucciones del <code>README.md</code>. ' +
          'Los textos en gris entre corchetes son los que quedan por rellenar.</span>' +
        '</div>' +
      '</section>';
  }

  return { render: render };
})();
