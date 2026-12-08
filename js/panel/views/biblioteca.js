/* ===========================================================================
   panel/views/biblioteca.js — tus ejercicios, creados una vez y reutilizados
   ---------------------------------------------------------------------------
   Aquí vive la descripción del ejercicio: qué es, cómo se hace, qué vigilar.
   La dosificación NO está aquí a propósito: series, repeticiones y tiempos
   son de cada paciente y se ponen al montarle la rutina.
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.biblioteca = (function () {

  let lista = [];
  let filtro = 'todas';

  const CATEGORIAS = [
    { id: 'calentamiento', nombre: 'Calentamiento', icono: 'sun'      },
    { id: 'movilidad',     nombre: 'Movilidad',     icono: 'wave'     },
    { id: 'control',       nombre: 'Control motor', icono: 'target'   },
    { id: 'fuerza',        nombre: 'Fuerza',        icono: 'dumbbell' },
    { id: 'funcional',     nombre: 'Funcional',     icono: 'person'   },
    { id: 'descarga',      nombre: 'Descarga',      icono: 'leaf'     }
  ];

  function catDe(id) {
    return CATEGORIAS.filter(function (c) { return c.id === id; })[0] || CATEGORIAS[2];
  }

  /* --------------------------- Render ---------------------------------- */

  function render() {
    return '' +
      '<div class="phead">' +
        '<div class="phead__texto">' +
          '<h1>Biblioteca</h1>' +
          '<p class="phead__sub" data-sub>Cargando…</p>' +
        '</div>' +
        '<div class="phead__acciones">' +
          '<button class="btn btn--primary btn--sm" data-accion="nuevo">' +
            UI.icon('plus') + 'Nuevo ejercicio</button>' +
        '</div>' +
      '</div>' +
      '<div data-zona>' + PUI.cargando() + '</div>';
  }

  async function montar() {
    const b = UI.qs('[data-accion="nuevo"]');
    if (b) b.addEventListener('click', function () { editar(null); });
    await recargar();
  }

  async function recargar() {
    lista = await PanelDatos.ejercicios();
    pintar();
  }

  function pintar() {
    const sub = UI.qs('[data-sub]');
    if (sub) {
      sub.textContent = lista.length
        ? lista.length + (lista.length === 1 ? ' ejercicio' : ' ejercicios') +
          ' · se reutilizan en todos tus pacientes'
        : 'Crea tus ejercicios una vez y reutilízalos en cada paciente.';
    }

    const zona = UI.qs('[data-zona]');
    if (!zona) return;

    if (!lista.length) {
      zona.innerHTML = UI.vacio('book', 'Biblioteca vacía',
        'Crea tu primer ejercicio. Lo describes una vez y luego lo añades a ' +
        'la rutina de cualquier paciente ajustando series y tiempos.',
        '<button class="btn btn--primary mt-4" data-accion2="nuevo">' +
          UI.icon('plus') + 'Crear el primero</button>');
      const b = UI.qs('[data-accion2="nuevo"]');
      if (b) b.addEventListener('click', function () { editar(null); });
      return;
    }

    const usadas = CATEGORIAS.filter(function (c) {
      return lista.some(function (e) { return e.categoria === c.id; });
    });

    const chips = usadas.length > 1
      ? '<div class="filters"><div class="chips">' +
          '<button class="chip' + (filtro === 'todas' ? ' is-active' : '') +
            '" data-filtro="todas">Todas</button>' +
          usadas.map(function (c) {
            return '<button class="chip' + (filtro === c.id ? ' is-active' : '') +
              '" data-filtro="' + c.id + '">' + UI.esc(c.nombre) + '</button>';
          }).join('') +
        '</div></div>'
      : '';

    const visibles = filtro === 'todas'
      ? lista
      : lista.filter(function (e) { return e.categoria === filtro; });

    zona.innerHTML = chips + '<div class="ex-list">' + visibles.map(fila).join('') + '</div>';

    UI.qsa('[data-filtro]').forEach(function (b) {
      b.addEventListener('click', function () {
        filtro = b.getAttribute('data-filtro');
        pintar();
      });
    });

    UI.qsa('[data-editar]').forEach(function (b) {
      b.addEventListener('click', function () {
        const id = b.getAttribute('data-editar');
        editar(lista.filter(function (e) { return e.id === id; })[0]);
      });
    });
  }

  function fila(e) {
    const c = catDe(e.categoria);
    const pasos = (e.ejecucion || []).length;
    return '' +
      '<button class="card-link" data-editar="' + UI.esc(e.id) + '">' +
        '<span class="thumb">' + UI.icon(c.icono) + '</span>' +
        '<span class="card-link__body">' +
          '<span class="card-link__title">' + UI.esc(e.nombre) + '</span>' +
          '<span class="card-link__meta">' +
            '<span class="pill pill--outline">' + UI.esc(c.nombre) + '</span>' +
            (pasos ? '<span>' + pasos + (pasos === 1 ? ' paso' : ' pasos') + '</span>' : '') +
            ((e.precauciones || []).length
              ? '<span class="pill pill--warning">' + UI.icon('shield') +
                (e.precauciones || []).length + '</span>' : '') +
          '</span>' +
        '</span>' +
        UI.icon('chevron-right', 'chevron') +
      '</button>';
  }

  /* --------------------------- Alta y edición --------------------------- */

  /** Las listas se escriben con una línea por elemento. */
  function aLineas(arr) { return (arr || []).join('\n'); }
  function aArray(texto) {
    return (texto || '').split('\n')
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  function editar(ej) {
    const nuevo = !ej;
    const e = ej || {
      nombre: '', categoria: 'control', objetivo: '', posicion_inicial: '',
      ejecucion: [], material: [], precauciones: [], errores_comunes: [],
      progresiones: [], regresiones: [], media: {}
    };

    PUI.modal({
      titulo: nuevo ? 'Nuevo ejercicio' : 'Editar ejercicio',
      cuerpo: '<div class="stack">' +
        PUI.campo({ id: 'e-nombre', label: 'Nombre', valor: e.nombre,
                    placeholder: 'Nombre del ejercicio' }) +

        PUI.campo({ id: 'e-cat', label: 'Categoría', tipo: 'select',
                    valor: e.categoria,
                    opciones: CATEGORIAS.map(function (c) {
                      return { valor: c.id, texto: c.nombre };
                    }) }) +

        PUI.campo({ id: 'e-obj', label: 'Objetivo', tipo: 'textarea', rows: 2,
                    valor: e.objetivo,
                    placeholder: 'Para qué sirve, en lenguaje de paciente',
                    ayuda: 'Es lo primero que lee el paciente en la ficha.' }) +

        PUI.campo({ id: 'e-pos', label: 'Posición inicial', tipo: 'textarea', rows: 2,
                    valor: e.posicion_inicial,
                    placeholder: 'Cómo colocarse antes de empezar' }) +

        PUI.campo({ id: 'e-ejec', label: 'Ejecución', tipo: 'textarea', rows: 4,
                    valor: aLineas(e.ejecucion),
                    placeholder: 'Un paso por línea',
                    ayuda: 'Una línea por paso. Se numeran solos.' }) +

        PUI.campo({ id: 'e-mat', label: 'Material', tipo: 'textarea', rows: 2,
                    valor: aLineas(e.material),
                    placeholder: 'Uno por línea' }) +

        PUI.campo({ id: 'e-prec', label: 'Precauciones', tipo: 'textarea', rows: 2,
                    valor: aLineas(e.precauciones),
                    placeholder: 'Una por línea',
                    ayuda: 'Se muestran destacadas durante el entrenamiento.' }) +

        PUI.campo({ id: 'e-err', label: 'Errores frecuentes', tipo: 'textarea', rows: 2,
                    valor: aLineas(e.errores_comunes),
                    placeholder: 'Uno por línea' }) +

        PUI.campo({ id: 'e-prog', label: 'Progresiones', tipo: 'textarea', rows: 2,
                    valor: nivelesALineas(e.progresiones),
                    placeholder: 'Nivel 2 | En qué consiste',
                    ayuda: 'Una por línea, con el nombre y la descripción separados por |' }) +

        PUI.campo({ id: 'e-regr', label: 'Regresiones', tipo: 'textarea', rows: 2,
                    valor: nivelesALineas(e.regresiones),
                    placeholder: 'Nivel 0 | Versión más fácil' }) +

        PUI.campo({ id: 'e-img', label: 'Imagen o vídeo', valor: (e.media || {}).imagen ||
                                                                 (e.media || {}).video || '',
                    placeholder: 'assets/img/ejercicio.jpg o un enlace de YouTube',
                    ayuda: 'Opcional. Si es de YouTube se incrusta solo.' }) +
      '</div>',
      pie:
        (nuevo ? '' : '<button class="btn btn--danger" id="b-archivar">' +
                      UI.icon('trash') + 'Archivar</button>') +
        '<button class="btn btn--secondary" data-cerrar>Cancelar</button>' +
        '<button class="btn btn--primary" id="b-guardar">' +
          UI.icon('save') + 'Guardar</button>'
    });

    UI.qs('#b-guardar').addEventListener('click', function () { guardar(e, nuevo); });

    const arch = UI.qs('#b-archivar');
    if (arch) arch.addEventListener('click', async function () {
      if (!confirm('Se quita de la biblioteca. Las rutinas que ya lo usen no cambian. ¿Seguir?')) return;
      try {
        await PanelDatos.archivarEjercicio(e.id);
        PUI.cerrarModal();
        await recargar();
        UI.toast('Ejercicio archivado');
      } catch (err) { UI.toast('No se ha podido archivar', 'alert'); }
    });
  }

  function nivelesALineas(niveles) {
    return (niveles || []).map(function (n) {
      return (n.nivel || '') + ' | ' + (n.descripcion || '');
    }).join('\n');
  }

  function lineasANiveles(texto) {
    return aArray(texto).map(function (l) {
      const p = l.split('|');
      return { nivel: (p[0] || '').trim(), descripcion: (p.slice(1).join('|') || '').trim() };
    });
  }

  async function guardar(e, nuevo) {
    const v = function (id) { return (UI.qs(id) || {}).value || ''; };
    const nombre = v('#e-nombre').trim();

    if (!nombre) {
      UI.toast('El ejercicio necesita un nombre', 'alert');
      UI.qs('#e-nombre').focus();
      return;
    }

    const medio = v('#e-img').trim();
    const esVideo = /youtu|\.mp4|\.webm/i.test(medio);

    const datos = {
      nombre:           nombre,
      categoria:        v('#e-cat'),
      objetivo:         v('#e-obj').trim(),
      posicion_inicial: v('#e-pos').trim(),
      ejecucion:        aArray(v('#e-ejec')),
      material:         aArray(v('#e-mat')),
      precauciones:     aArray(v('#e-prec')),
      errores_comunes:  aArray(v('#e-err')),
      progresiones:     lineasANiveles(v('#e-prog')),
      regresiones:      lineasANiveles(v('#e-regr')),
      media:            medio ? (esVideo ? { video: medio } : { imagen: medio }) : {}
    };

    const boton = UI.qs('#b-guardar');
    boton.disabled = true;
    boton.innerHTML = UI.icon('rotate') + 'Guardando…';

    try {
      if (nuevo) await PanelDatos.crearEjercicio(datos);
      else       await PanelDatos.editarEjercicio(e.id, datos);
      PUI.cerrarModal();
      await recargar();
      UI.toast(nuevo ? 'Ejercicio creado' : 'Cambios guardados');
    } catch (err) {
      boton.disabled = false;
      boton.innerHTML = UI.icon('save') + 'Guardar';
      UI.toast(err.message || 'No se ha podido guardar', 'alert');
    }
  }

  return { render: render, montar: montar, CATEGORIAS: CATEGORIAS };
})();
