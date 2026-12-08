/* ===========================================================================
   views/entreno.js — Pantalla 4: modo de entrenamiento paso a paso
   ---------------------------------------------------------------------------
   Flujo de una sesión:
     elegir fase → EVA previo → ejercicio 1..N (series + temporizador)
                 → EVA posterior y esfuerzo → resumen guardado
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.entreno = (function () {

  /* --------------------------- Estado de la sesión --------------------- */

  let S = null;        // estado de la sesión en curso
  let tick = null;     // intervalo del temporizador

  function nuevoEstado(fase, ejercicios) {
    return {
      faseId:     fase.id,
      faseNombre: fase.nombre,
      ejercicios: ejercicios,
      idx:        0,
      serie:      1,
      etapa:      'pre',          // pre | ejercicio | post | fin
      hechos:     [],
      omitidos:   [],
      molestias:  {},             // { ejercicioId: 0–10 }
      series:     {},             // { ejercicioId: series completadas }
      evaPre:     null,
      evaPost:    null,
      rpe:        null,
      sueno:      null,           // contexto opcional
      fatiga:     null,           // contexto opcional
      nota:       '',
      inicio:     Date.now(),
      timer:      null            // { modo, total, restante, corriendo }
    };
  }

  /* --------------------------- Render principal ------------------------ */

  function render(params) {
    // Sin fase en la URL: selector de fases.
    if (!params.faseId) return selectorHTML();

    const fase = UI.fase(params.faseId);
    const ejs  = UI.ejerciciosDeFase(params.faseId);

    if (!fase || !ejs.length) {
      return pantallaSimple(
        UI.vacio('inbox', 'Esta fase no tiene ejercicios',
          'Asigna ejercicios a esta fase en js/data.js para poder entrenarla.',
          '<a class="btn btn--secondary mt-4" href="#/entreno">Elegir otra fase</a>')
      );
    }

    // Arranca una sesión nueva si no hay ninguna en curso para esta fase.
    if (!S || S.faseId !== fase.id || S.etapa === 'fin') {
      S = nuevoEstado(fase, ejs);
    }

    return pantalla();
  }

  /** Envuelve el contenido en el contenedor del modo entreno. */
  function pantalla() {
    if (S.etapa === 'pre')  return pantallaSimple(gatePreHTML());
    if (S.etapa === 'post') return pantallaSimple(gatePostHTML());
    if (S.etapa === 'fin')  return pantallaSimple(gateFinHTML());
    return ejercicioHTML();
  }

  function pantallaSimple(contenido) {
    return '<div class="train screen">' + contenido + '</div>';
  }

  /* --------------------------- Selector de fase ------------------------ */

  function selectorHTML() {
    const fases = UI.fases().filter(function (f) { return (f.ejercicios || []).length > 0; });

    if (!fases.length) {
      return '' +
        '<div class="topbar"><h1>Entrenar</h1></div>' +
        UI.vacio('inbox', 'Aún no hay nada que entrenar',
          'Cuando la rutina esté cargada en js/data.js podrás iniciar una sesión desde aquí.',
          '<a class="btn btn--secondary mt-4" href="#/inicio">Volver al inicio</a>');
    }

    const filas = fases.map(function (f, i) {
      const n = UI.ejerciciosDeFase(f.id).length;
      const color = f.color && f.color !== 'teal' ? ' phase__num--' + f.color : '';
      return '' +
        '<a class="phase" href="#/entreno/' + UI.esc(f.id) + '">' +
          '<span class="phase__num' + color + '">' + (i + 1) + '</span>' +
          '<span class="phase__body">' +
            '<span class="phase__name">' + UI.txt(f.nombre) + '</span>' +
            '<span class="phase__sub">' + n + (n === 1 ? ' ejercicio' : ' ejercicios') +
              (UI.tiene(f.subtitulo) ? ' · ' + UI.txt(f.subtitulo) : '') + '</span>' +
          '</span>' +
          UI.icon('chevron-right', 'chevron') +
        '</a>';
    }).join('');

    return '' +
      '<div class="topbar"><h1>Entrenar</h1></div>' +
      '<section class="screen">' +
        '<p class="lead" style="margin-bottom:var(--sp-5)">Elige la sesión que vas a hacer hoy.</p>' +
        '<div class="phases">' + filas + '</div>' +
      '</section>';
  }

  /* --------------------------- Puerta: EVA previo ---------------------- */

  function gatePreHTML() {
    return '' +
      '<div class="train__bar">' +
        '<div class="row-between">' +
          salirBtn() +
          '<span class="train__count">Antes de empezar</span>' +
        '</div>' +
      '</div>' +

      '<div class="gate">' +
        '<div>' +
          '<div class="gate__icon">' + UI.icon('pulse') + '</div>' +
          '<h1>¿Cómo estás ahora?</h1>' +
          '<p class="lead mt-2">Puntúa tu dolor <strong>en reposo</strong>, antes de moverte. ' +
            'Sirve para comparar al terminar.</p>' +
        '</div>' +

        UI.escala('evaPre', S.evaPre, 'Sin dolor', 'Máximo dolor') +

        '<div class="stack">' +
          '<button class="btn btn--primary btn--lg btn--full" data-accion="empezar">' +
            UI.icon('play') + 'Empezar la sesión' +
          '</button>' +
          '<button class="btn btn--ghost btn--full" data-accion="empezar">Prefiero no puntuar</button>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Pantalla de ejercicio ------------------- */

  function ejercicioHTML() {
    const e     = S.ejercicios[S.idx];
    const total = S.ejercicios.length;
    const d     = e.dosificacion || {};
    const series = d.series || 1;
    const pct   = Math.round(S.idx / total * 100);

    return '' +
      '<div class="train__bar">' +
        '<div class="row-between">' +
          salirBtn() +
          '<span class="train__count num">' + (S.idx + 1) + ' / ' + total + '</span>' +
        '</div>' +
        UI.bar(pct) +
      '</div>' +

      '<div class="train__body">' +
        '<h1 class="train__name">' + UI.txt(e.nombre) + '</h1>' +
        (UI.tiene(e.objetivo) ? '<p class="train__goal">' + UI.txt(e.objetivo) + '</p>' : '') +

        // Referencia visual mientras se ejecuta. Si no hay media, no ocupa sitio.
        (function () {
          const m = UI.media(e, { ratio: '16/9', ocultarSiVacio: true });
          return m ? '<div style="margin-bottom:var(--sp-5)">' + m + '</div>' : '';
        })() +

        panelHTML(e, d, series) +

        (UI.tiene(e.posicionInicial)
          ? '<div class="note note--plain mt-4">' + UI.icon('person') +
            '<span><strong>Posición inicial.</strong> ' + UI.txt(e.posicionInicial) + '</span></div>'
          : '') +

        (UI.tiene(e.ejecucion)
          ? '<section class="ficha__block mt-6">' +
              '<h3>' + UI.icon('play') + 'Ejecución</h3>' +
              '<ol class="steps">' + e.ejecucion.map(function (p) {
                return '<li class="step"><span>' + UI.txt(p) + '</span></li>';
              }).join('') + '</ol>' +
            '</section>'
          : '') +

        (UI.tiene(e.precauciones)
          ? '<details class="acc mt-4"><summary>' + UI.icon('shield') + 'Precauciones' +
              UI.icon('chevron-right', 'chevron') + '</summary>' +
              '<div class="acc__body">' + UI.ilist(e.precauciones, 'alert', 'warn') + '</div>' +
            '</details>'
          : '') +

        molestiaHTML(e) +

        '<p class="center mt-6">' +
          '<a class="btn btn--ghost btn--sm" href="#/ejercicio/' + UI.esc(e.id) + '">' +
            UI.icon('info') + 'Ver la ficha completa' +
          '</a>' +
        '</p>' +
      '</div>' +

      pieHTML(series);
  }

  /* --------------------------- Panel: temporizador y series ------------ */

  function panelHTML(e, d, series) {
    let html = '<div class="train__panel">';

    if (d.mantener) {
      html += temporizadorHTML(d);
    } else {
      // Sin isométrico: se muestra la dosificación en grande.
      const cajas = [];
      if (d.reps)     cajas.push('<div class="spec"><b>' + d.reps + '</b><span>reps</span></div>');
      if (series > 1) cajas.push('<div class="spec"><b>' + series + '</b><span>series</span></div>');
      if (d.descanso) cajas.push('<div class="spec"><b>' + d.descanso + 's</b><span>descanso</span></div>');
      if (cajas.length) html += '<div class="specs">' + cajas.join('') + '</div>';
      else html += '<p class="center muted small">Sin dosificación definida para este ejercicio.</p>';
    }

    if (series > 1) {
      let dots = '';
      for (let i = 1; i <= series; i++) {
        const clase = i < S.serie ? ' is-done' : (i === S.serie ? ' is-current' : '');
        dots += '<span class="sets__dot' + clase + '">' + i + '</span>';
      }
      html += '<div class="sets mt-6">' + dots + '</div>' +
              '<p class="center xsmall subtle mt-2">Serie ' + S.serie + ' de ' + series +
              (d.lado === 'unilateral' ? ' · recuerda hacer los dos lados' : '') + '</p>';
    } else if (d.lado === 'unilateral') {
      html += '<p class="center xsmall subtle mt-4">Recuerda hacer los dos lados</p>';
    }

    return html + '</div>';
  }

  function temporizadorHTML(d) {
    const t     = S.timer;
    const modo  = t ? t.modo : 'hold';
    const total = t ? t.total : Number(d.mantener);
    const resta = t ? t.restante : Number(d.mantener);

    const size = 190;
    const r    = (size - 12) / 2;
    const c    = 2 * Math.PI * r;
    const off  = total ? c * (1 - resta / total) : 0;

    const corriendo = t && t.corriendo;

    return '' +
      '<div class="timer">' +
        '<div class="timer__dial" style="width:' + size + 'px;height:' + size + 'px">' +
          '<svg width="' + size + '" height="' + size + '">' +
            '<circle class="timer__track" cx="' + size/2 + '" cy="' + size/2 + '" r="' + r + '"/>' +
            '<circle class="timer__value' + (modo === 'rest' ? ' is-rest' : '') + '" ' +
                    'cx="' + size/2 + '" cy="' + size/2 + '" r="' + r + '" ' +
                    'stroke-dasharray="' + c.toFixed(1) + '" ' +
                    'stroke-dashoffset="' + off.toFixed(1) + '" data-dial/>' +
          '</svg>' +
          '<span class="timer__read">' +
            '<b data-reloj>' + resta + '</b>' +
            '<span data-reloj-modo>' + (modo === 'rest' ? 'descanso' : 'mantener') + '</span>' +
          '</span>' +
        '</div>' +
        '<div class="timer__controls">' +
          '<button class="icon-btn" data-accion="reiniciar" aria-label="Reiniciar">' +
            UI.icon('rotate') + '</button>' +
          '<button class="btn btn--soft" data-accion="toggle-timer" style="min-width:148px">' +
            UI.icon(corriendo ? 'pause' : 'play') +
            '<span>' + (corriendo ? 'Pausar' : 'Iniciar') + '</span>' +
          '</button>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Registro de molestia -------------------- */

  function molestiaHTML(e) {
    const v = S.molestias[e.id];
    const opciones = [
      { val: 2,  z: 'verde',    txt: 'Sin molestia' },
      { val: 4,  z: 'amarillo', txt: 'Algo molesto' },
      { val: 7,  z: 'rojo',     txt: 'Me duele' }
    ];

    const botones = opciones.map(function (o) {
      const activo = v === o.val;
      const variante = o.z === 'verde' ? 'success' : (o.z === 'amarillo' ? 'warning' : 'danger');
      return '<button class="btn btn--sm ' + (activo ? 'btn--primary' : 'btn--secondary') + '" ' +
             'data-molestia="' + o.val + '" data-ej="' + UI.esc(e.id) + '">' +
             (activo ? UI.icon('check') : '') +
             '<span class="pill pill--' + variante + '" style="pointer-events:none">' + o.val + '</span>' +
             UI.esc(o.txt) + '</button>';
    }).join('');

    return '' +
      '<div class="card card--tight mt-6">' +
        '<p class="small strong" style="margin-bottom:var(--sp-3)">¿Cómo has notado este ejercicio?</p>' +
        '<div class="row wrap" style="gap:var(--sp-2)">' + botones + '</div>' +
        (v >= 6
          ? '<div class="note note--danger mt-4">' + UI.icon('alert') +
            '<span>Si el dolor pasa de 6, para este ejercicio y pasa al siguiente. ' +
            'Coméntalo con tu fisioterapeuta en la próxima visita.</span></div>'
          : '') +
      '</div>';
  }

  /* --------------------------- Pie de acciones ------------------------- */

  function pieHTML(series) {
    const ultimaSerie = S.serie >= series;
    const ultimoEj    = S.idx >= S.ejercicios.length - 1;

    const principal = ultimaSerie
      ? (ultimoEj
          ? '<button class="btn btn--primary" data-accion="terminar">' +
              UI.icon('check') + 'Terminar sesión</button>'
          : '<button class="btn btn--primary" data-accion="siguiente-ejercicio">' +
              UI.icon('arrow-right') + 'Siguiente ejercicio</button>')
      : '<button class="btn btn--primary" data-accion="serie-hecha">' +
          UI.icon('check') + 'Serie hecha</button>';

    return '' +
      '<div class="train__foot">' +
        (S.idx > 0
          ? '<button class="btn btn--secondary btn--icon-only" data-accion="anterior" aria-label="Ejercicio anterior">' +
              UI.icon('chevron-left') + '</button>'
          : '') +
        '<button class="btn btn--secondary" data-accion="omitir">' +
          UI.icon('skip') + 'Omitir</button>' +
        principal +
      '</div>';
  }

  /* --------------------------- Puerta: EVA posterior ------------------- */

  function gatePostHTML() {
    const hechos = S.hechos.length;
    const total  = S.ejercicios.length;

    return '' +
      '<div class="train__bar">' +
        '<div class="row-between">' +
          salirBtn() +
          '<span class="train__count">Cerrar la sesión</span>' +
        '</div>' +
      '</div>' +

      '<div class="gate">' +
        '<div>' +
          '<div class="gate__icon gate__icon--done">' + UI.icon('check-circle') + '</div>' +
          '<h1>Sesión terminada</h1>' +
          '<p class="lead mt-2">Has completado <strong>' + hechos + ' de ' + total +
            '</strong> ejercicios. Antes de guardar, dos preguntas rápidas.</p>' +
        '</div>' +

        '<div>' +
          '<h3 style="margin-bottom:var(--sp-3)">Dolor al terminar</h3>' +
          UI.escala('evaPost', S.evaPost, 'Sin dolor', 'Máximo dolor') +
        '</div>' +

        '<div>' +
          '<h3 style="margin-bottom:var(--sp-3)">Esfuerzo percibido</h3>' +
          UI.escala('rpe', S.rpe, 'Muy suave', 'Máximo') +
        '</div>' +

        // Contexto plegado: quien quiera lo abre, quien no, guarda y se va.
        // Dos preguntas más al cerrar cada sesión es la forma más rápida de
        // que alguien deje de registrar; mejor que sean voluntarias.
        '<details class="acc">' +
          '<summary>' + UI.icon('sparkle') + 'Añadir contexto del día' +
            '<span class="small muted" style="margin-left:auto">opcional</span>' +
            UI.icon('chevron-right', 'chevron') + '</summary>' +
          '<div class="acc__body stack-lg">' +
            '<div>' +
              '<h4 style="margin-bottom:var(--sp-3)">¿Qué tal has dormido?</h4>' +
              UI.escala('sueno', S.sueno, 'Fatal', 'Muy bien') +
            '</div>' +
            '<div>' +
              '<h4 style="margin-bottom:var(--sp-3)">¿Cómo andas de cansancio?</h4>' +
              UI.escala('fatiga', S.fatiga, 'Descansado', 'Agotado') +
            '</div>' +
          '</div>' +
        '</details>' +

        '<div>' +
          '<h3 style="margin-bottom:var(--sp-3)">Comentario <span class="small muted">(opcional)</span></h3>' +
          '<textarea class="card full" data-nota rows="3" ' +
            'placeholder="¿Algo que quieras contarle a tu fisioterapeuta?" ' +
            'style="resize:vertical;font-size:.9375rem">' + UI.esc(S.nota) + '</textarea>' +
        '</div>' +

        '<button class="btn btn--primary btn--lg btn--full" data-accion="guardar">' +
          UI.icon('check') + 'Guardar la sesión' +
        '</button>' +
      '</div>';
  }

  /* --------------------------- Puerta: resumen final ------------------- */

  function gateFinHTML() {
    const mins = Math.max(1, Math.round((Date.now() - S.inicio) / 60000));
    const st   = Store.stats();

    const datos = [];
    datos.push('<div class="spec"><b>' + S.hechos.length + '</b><span>ejercicios</span></div>');
    datos.push('<div class="spec"><b>' + mins + '</b><span>minutos</span></div>');
    if (S.evaPre !== null && S.evaPost !== null) {
      const delta = S.evaPost - S.evaPre;
      const signo = delta > 0 ? '+' : '';
      datos.push('<div class="spec"><b>' + signo + delta + '</b><span>dolor</span></div>');
    }
    datos.push('<div class="spec"><b>' + st.sesiones + '</b><span>total</span></div>');

    return '' +
      '<div class="gate">' +
        '<div>' +
          '<div class="gate__icon gate__icon--done">' + UI.icon('sparkle') + '</div>' +
          '<h1>Bien hecho</h1>' +
        '</div>' +

        // Estado real del envío, no un «guardado» a secas. Se actualiza en su
        // sitio en cuanto el servidor contesta: ver alCambiarEstadoEnvio.
        '<div data-envio-gate="' + UI.esc(S.idLocal || '') + '">' +
          envioHTML(Store.estadoEnvio(S.idLocal)) +
        '</div>' +

        '<div class="specs">' + datos.join('') + '</div>' +

        (S.evaPre !== null && S.evaPost !== null && S.evaPost > S.evaPre + 2
          ? '<div class="note note--warn">' + UI.icon('alert') +
            '<span>Has terminado con más dolor del que tenías al empezar. ' +
            'Si no vuelve a tu nivel habitual en unas horas, bájale intensidad a la próxima sesión ' +
            'y coméntalo en la siguiente visita.</span></div>'
          : '') +

        '<div class="stack">' +
          '<a class="btn btn--primary btn--full" href="#/progreso">' +
            UI.icon('chart') + 'Ver mi progreso</a>' +
          '<a class="btn btn--secondary btn--full" href="#/inicio">' +
            UI.icon('home') + 'Volver al inicio</a>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------- Estado de envío ------------------------- */

  /**
   * El cartel que dice si la sesión ha llegado al fisio.
   *
   * La diferencia importa: «guardada» solo significa que está en este móvil.
   * Mientras no se confirme, el fisio no la ve, y él decide la progresión de
   * carga con lo que ve.
   *
   * @param {{envio:string, motivo:string}} e
   */
  function envioHTML(e) {
    const envio = (e && e.envio) || 'pendiente';

    if (envio === 'enviada') {
      return '<div class="note">' + UI.icon('check-circle') +
        '<span><strong>Enviada a tu fisioterapeuta.</strong> ' +
        'Ya la puede ver.</span></div>';
    }

    if (envio === 'apartada') {
      return '<div class="note note--warn">' + UI.icon('alert') +
        '<span><strong>Guardada, pero no ha llegado a tu fisioterapeuta.</strong> ' +
        'No se ha perdido: está en la pantalla de Progreso y puedes reintentarlo ' +
        'desde ahí. Si sigue sin salir, dile que no le ha llegado.</span></div>';
    }

    // Pendiente. Es lo normal mientras el servidor contesta o si no hay red.
    return '<div class="note note--plain">' + UI.icon('clock') +
      '<span><strong>Guardada en este dispositivo.</strong> ' +
      'Se está enviando a tu fisioterapeuta; si no hay cobertura, se enviará sola ' +
      'en cuanto vuelvas a tener conexión.</span></div>';
  }

  /**
   * Repinta solo el cartel de estado cuando el servidor contesta.
   *
   * Se actualiza el trozo y no la pantalla entera a propósito: repintar
   * borraría el resumen debajo de las manos del paciente.
   */
  function alCambiarEstadoEnvio(idLocal, envio, motivo) {
    const caja = document.querySelector('[data-envio-gate]');
    if (!caja || caja.getAttribute('data-envio-gate') !== idLocal) return;
    caja.innerHTML = envioHTML({ envio: envio, motivo: motivo });
  }

  if (window.Datos && Datos.alCambiarEnvio) {
    Datos.alCambiarEnvio(alCambiarEstadoEnvio);
  }

  function salirBtn() {
    return '<button class="icon-btn" data-accion="salir" aria-label="Salir del entrenamiento">' +
           UI.icon('x') + '</button>';
  }

  /* =========================================================================
     Interacción
     ======================================================================= */

  function montar(params) {
    if (!params.faseId || !S) return;

    const app = document.getElementById('app');

    // Delegación de eventos: un único listener para toda la pantalla.
    // Se quita antes de añadirlo para no duplicarlo al volver a entrar.
    app.removeEventListener('click', onClick);
    app.addEventListener('click', onClick);

    const nota = UI.qs('[data-nota]');
    if (nota) nota.addEventListener('input', function () { S.nota = nota.value; });

    // Barra espaciadora para iniciar/pausar el temporizador en escritorio.
    document.removeEventListener('keydown', onKey);
    document.addEventListener('keydown', onKey);

    prepararTimer();
  }

  function salir() {
    pararTick();
    document.removeEventListener('keydown', onKey);
    const app = document.getElementById('app');
    if (app) app.removeEventListener('click', onClick);
  }

  function onKey(ev) {
    if (ev.code !== 'Space' || !S || S.etapa !== 'ejercicio') return;
    if (/^(INPUT|TEXTAREA|BUTTON)$/.test(ev.target.tagName)) return;
    ev.preventDefault();
    toggleTimer();
  }

  function onClick(ev) {
    // --- Escalas 0–10 ---
    const dot = ev.target.closest('[data-scale]');
    if (dot) {
      const grupo = dot.getAttribute('data-scale');
      const valor = Number(dot.getAttribute('data-value'));
      S[grupo] = valor;

      UI.qsa('[data-scale-group="' + grupo + '"] [data-scale]').forEach(function (b) {
        const on = Number(b.getAttribute('data-value')) === valor;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on);
      });
      UI.vibrar(25);
      return;
    }

    // --- Molestia por ejercicio ---
    const mol = ev.target.closest('[data-molestia]');
    if (mol) {
      const ejId  = mol.getAttribute('data-ej');
      const valor = Number(mol.getAttribute('data-molestia'));
      S.molestias[ejId] = (S.molestias[ejId] === valor) ? undefined : valor;
      if (S.molestias[ejId] === undefined) delete S.molestias[ejId];
      repintar();
      return;
    }

    // --- Acciones ---
    const btn = ev.target.closest('[data-accion]');
    if (!btn) return;

    switch (btn.getAttribute('data-accion')) {
      case 'empezar':             S.etapa = 'ejercicio'; repintar(); break;
      case 'toggle-timer':        toggleTimer(); break;
      case 'reiniciar':           reiniciarTimer(); break;
      case 'serie-hecha':         serieHecha(); break;
      case 'siguiente-ejercicio': siguienteEjercicio(true); break;
      case 'anterior':            anteriorEjercicio(); break;
      case 'omitir':              omitir(); break;
      case 'terminar':            terminar(); break;
      case 'guardar':             guardar(); break;
      case 'salir':               confirmarSalir(); break;
    }
  }

  /** Vuelve a pintar la pantalla del entreno conservando el estado. */
  function repintar() {
    pararTick();
    const app = document.getElementById('app');
    app.innerHTML = pantalla();

    const nota = UI.qs('[data-nota]');
    if (nota) nota.addEventListener('input', function () { S.nota = nota.value; });

    prepararTimer();
    window.scrollTo(0, 0);
  }

  /* --------------------------- Avance de series y ejercicios ----------- */

  function serieHecha() {
    const e = S.ejercicios[S.idx];
    const d = e.dosificacion || {};
    S.serie++;
    S.series[e.id] = S.serie - 1;   // para que el fisio vea cuántas completó
    UI.vibrar(40);

    // Descanso automático si está definido.
    if (d.descanso) {
      S.timer = { modo: 'rest', total: Number(d.descanso), restante: Number(d.descanso), corriendo: true };
      repintar();
      arrancarTick();
    } else {
      S.timer = null;
      repintar();
    }
  }

  function siguienteEjercicio(marcarHecho) {
    const e = S.ejercicios[S.idx];

    if (marcarHecho && S.hechos.indexOf(e.id) === -1) {
      S.hechos.push(e.id);
      const i = S.omitidos.indexOf(e.id);
      if (i !== -1) S.omitidos.splice(i, 1);
    }

    if (S.idx >= S.ejercicios.length - 1) { terminar(); return; }

    S.idx++;
    S.serie = 1;
    S.timer = null;
    repintar();
  }

  function anteriorEjercicio() {
    if (S.idx === 0) return;
    S.idx--;
    S.serie = 1;
    S.timer = null;
    repintar();
  }

  function omitir() {
    const e = S.ejercicios[S.idx];
    if (S.omitidos.indexOf(e.id) === -1) S.omitidos.push(e.id);
    const i = S.hechos.indexOf(e.id);
    if (i !== -1) S.hechos.splice(i, 1);

    if (S.idx >= S.ejercicios.length - 1) { terminar(); return; }
    S.idx++;
    S.serie = 1;
    S.timer = null;
    repintar();
  }

  function terminar() {
    // El ejercicio en pantalla cuenta como hecho si no se omitió.
    const e = S.ejercicios[S.idx];
    if (e && S.omitidos.indexOf(e.id) === -1 && S.hechos.indexOf(e.id) === -1) {
      S.hechos.push(e.id);
    }
    S.etapa = 'post';
    repintar();
  }

  function guardar() {
    // Las series del último ejercicio, que no pasó por "serie hecha".
    const ultimo = S.ejercicios[S.idx];
    if (ultimo && S.series[ultimo.id] === undefined) {
      S.series[ultimo.id] = Math.max(0, S.serie - 1);
    }

    const r = Store.guardarSesion({
      faseId:      S.faseId,
      faseNombre:  S.faseNombre,
      hechos:      S.hechos,
      omitidos:    S.omitidos,
      molestias:   S.molestias,
      series:      S.series,
      evaPre:      S.evaPre,
      evaPost:     S.evaPost,
      rpe:         S.rpe,
      sueno:       S.sueno,
      fatiga:      S.fatiga,
      nota:        S.nota,
      duracionSeg: Math.round((Date.now() - S.inicio) / 1000)
    });

    // El id viaja a la pantalla final para poder actualizar el estado de
    // envío en su sitio cuando el servidor contesta, sin repintar la pantalla
    // entera debajo del paciente.
    S.idLocal = r.idLocal;
    S.etapa = 'fin';
    document.body.classList.remove('is-training');
    repintar();

    if (!r.ok) {
      UI.toast('Guardada solo en esta pestaña', 'alert');
    }
  }

  function confirmarSalir() {
    const empezado = S.hechos.length > 0 || S.idx > 0;
    if (empezado && !confirm('¿Salir del entrenamiento? Se perderá el registro de esta sesión.')) return;
    pararTick();
    document.body.classList.remove('is-training');
    S = null;
    Router.navegar('/inicio');
  }

  /* =========================================================================
     Temporizador
     ======================================================================= */

  function prepararTimer() {
    if (!S || S.etapa !== 'ejercicio') return;

    const d = S.ejercicios[S.idx].dosificacion || {};

    if (!S.timer && d.mantener) {
      S.timer = { modo: 'hold', total: Number(d.mantener), restante: Number(d.mantener), corriendo: false };
    }
    if (S.timer && S.timer.corriendo) arrancarTick();
  }

  function toggleTimer() {
    if (!S.timer) {
      const d = S.ejercicios[S.idx].dosificacion || {};
      if (!d.mantener) return;
      S.timer = { modo: 'hold', total: Number(d.mantener), restante: Number(d.mantener), corriendo: false };
    }

    S.timer.corriendo = !S.timer.corriendo;

    if (S.timer.corriendo) {
      if (S.timer.restante <= 0) S.timer.restante = S.timer.total;
      UI.beep(760, 110);
      arrancarTick();
    } else {
      pararTick();
    }
    actualizarBotonTimer();
    pintarDial();
  }

  function reiniciarTimer() {
    if (!S.timer) return;
    pararTick();
    S.timer.restante = S.timer.total;
    S.timer.corriendo = false;
    actualizarBotonTimer();
    pintarDial();
  }

  function arrancarTick() {
    pararTick();
    // Se calcula desde una marca de tiempo para que no derive si el móvil
    // suspende la pestaña unos segundos.
    const t0   = Date.now();
    const base = S.timer.restante;

    tick = setInterval(function () {
      if (!S || !S.timer || !S.timer.corriendo) { pararTick(); return; }

      const transcurrido = Math.floor((Date.now() - t0) / 1000);
      const restante = Math.max(0, base - transcurrido);

      if (restante !== S.timer.restante) {
        S.timer.restante = restante;
        pintarDial();
        if (restante > 0 && restante <= 3) UI.beep(680, 100);
      }

      if (restante === 0) finTimer();
    }, 200);
  }

  function pararTick() {
    if (tick) { clearInterval(tick); tick = null; }
  }

  function finTimer() {
    pararTick();
    S.timer.corriendo = false;
    UI.beep(980, 320);
    UI.vibrar([70, 50, 70]);

    if (S.timer.modo === 'rest') {
      // Terminado el descanso, se vuelve al isométrico de la serie siguiente.
      const d = S.ejercicios[S.idx].dosificacion || {};
      S.timer = d.mantener
        ? { modo: 'hold', total: Number(d.mantener), restante: Number(d.mantener), corriendo: false }
        : null;
      repintar();
      UI.toast('Descanso terminado · serie ' + S.serie, 'timer');
    } else {
      actualizarBotonTimer();
      pintarDial();
    }
  }

  /* --------------------------- Pintado parcial del reloj --------------- */
  /* Se actualizan solo los nodos del temporizador para no repintar la
     pantalla entera cada segundo.                                        */

  function pintarDial() {
    const t = S && S.timer;
    if (!t) return;

    const reloj = UI.qs('[data-reloj]');
    const modo  = UI.qs('[data-reloj-modo]');
    const dial  = UI.qs('[data-dial]');

    if (reloj) reloj.textContent = t.restante;
    if (modo)  modo.textContent = t.modo === 'rest' ? 'descanso' : 'mantener';

    if (dial) {
      const r = Number(dial.getAttribute('r'));
      const c = 2 * Math.PI * r;
      dial.setAttribute('stroke-dashoffset', (c * (1 - (t.total ? t.restante / t.total : 0))).toFixed(1));
      dial.classList.toggle('is-rest', t.modo === 'rest');
    }
  }

  function actualizarBotonTimer() {
    const btn = UI.qs('[data-accion="toggle-timer"]');
    if (!btn || !S.timer) return;
    btn.innerHTML = UI.icon(S.timer.corriendo ? 'pause' : 'play') +
                    '<span>' + (S.timer.corriendo ? 'Pausar' : 'Iniciar') + '</span>';
  }

  return { render: render, montar: montar, salir: salir };
})();
