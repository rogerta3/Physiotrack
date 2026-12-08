/* ===========================================================================
   panel/views/editor.js — montar la rutina de un paciente
   ---------------------------------------------------------------------------
   Biblioteca a la izquierda, rutina del paciente a la derecha. Al añadir un
   ejercicio se copia la referencia, no el ejercicio: las series y los tiempos
   que pongas son de ESTE paciente y no tocan el original de la biblioteca.
   =========================================================================== */

window.Vistas = window.Vistas || {};

window.Vistas.editor = (function () {

  let pac = null;
  let prog = null;
  let biblio = [];
  let faseActiva = null;
  let pendiente = null;   // temporizador para guardar la dosificación

  function render() {
    return '<div data-zona>' + PUI.cargando('Cargando la rutina…') + '</div>';
  }

  async function montar(params) {
    pac = await PanelDatos.paciente(params.id);
    if (!pac) {
      UI.qs('[data-zona]').innerHTML = PUI.error('Este paciente ya no existe.',
        '<a class="btn btn--secondary mt-4" href="#/pacientes">Volver</a>');
      return;
    }

    [prog, biblio] = await Promise.all([
      PanelDatos.programaDe(pac.id),
      PanelDatos.ejercicios()
    ]);

    // Un paciente sin programa: se le crea uno vacío con su primera fase.
    if (!prog) {
      prog = await PanelDatos.crearPrograma(pac.id, {
        nombre: 'Programa de ' + pac.nombre
      });
      const f = await PanelDatos.crearFase(prog.id, {
        nombre: 'Fase 1', orden: 0
      });
      prog.fases = [Object.assign({ fase_ejercicios: [] }, f)];
    }

    if (prog.fases.length) faseActiva = prog.fases[0].id;
    pintar();
  }

  function salir() { if (pendiente) clearTimeout(pendiente); }

  /* --------------------------- Pintado ---------------------------------- */

  function pintar() {
    UI.qs('[data-zona]').innerHTML = '' +
      '<div class="phead">' +
        '<a class="icon-btn" href="#/paciente/' + UI.esc(pac.id) + '" aria-label="Volver">' +
          UI.icon('arrow-left') + '</a>' +
        '<div class="phead__texto">' +
          '<h1>Rutina de ' + UI.esc(pac.nombre) + '</h1>' +
          '<p class="phead__sub">Los cambios le llegan en cuanto abra su app.</p>' +
        '</div>' +
        '<div class="phead__acciones">' +
          '<button class="btn btn--secondary btn--sm" data-accion="datos">' +
            UI.icon('tool') + 'Datos del programa</button>' +
        '</div>' +
      '</div>' +

      '<div class="editor-grid">' +
        '<div class="col-biblio">' + bibliotecaHTML() + '</div>' +
        '<div>' + fasesHTML() + '</div>' +
      '</div>';

    enlazar();
  }

  function bibliotecaHTML() {
    if (!biblio.length) {
      return '<div class="card">' +
        UI.vacio('book', 'Biblioteca vacía',
          'Crea ejercicios para poder añadirlos a la rutina.',
          '<a class="btn btn--primary btn--sm mt-4" href="#/biblioteca">' +
            UI.icon('plus') + 'Ir a la biblioteca</a>') +
      '</div>';
    }

    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('book') + 'Biblioteca</h2>' +
        '<p class="small muted" style="margin-bottom:var(--sp-3)">' +
          'Pulsa para añadirlo a <b data-fase-nombre>la fase</b>.</p>' +
        '<div class="biblio-lista">' +
          biblio.map(function (e) {
            return '<button class="biblio-item" data-anadir="' + UI.esc(e.id) + '">' +
              UI.icon('plus') +
              '<span class="biblio-item__n">' + UI.esc(e.nombre) + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<a class="btn btn--ghost btn--sm btn--full mt-4" href="#/biblioteca">' +
          UI.icon('tool') + 'Gestionar biblioteca</a>' +
      '</div>';
  }

  function fasesHTML() {
    return '' +
      '<div class="panel-seccion">' +
        '<h2>' + UI.icon('layers') + 'Fases' +
          '<button class="btn btn--secondary btn--sm" data-accion="nueva-fase" ' +
            'style="margin-left:auto">' + UI.icon('plus') + 'Añadir fase</button>' +
        '</h2>' +
        (prog.fases.length
          ? prog.fases.map(faseHTML).join('')
          : '<div class="card">' + UI.vacio('inbox', 'Sin fases',
              'Añade una fase para empezar a colocar ejercicios.') + '</div>') +
      '</div>';
  }

  function faseHTML(f) {
    const activa = f.id === faseActiva;
    const ejs = f.fase_ejercicios || [];

    return '' +
      '<div class="fase-bloque"' + (activa ? ' style="border-color:var(--brand)"' : '') + '>' +
        '<div class="fase-bloque__cab">' +
          '<button class="icon-btn" data-activar="' + UI.esc(f.id) + '" ' +
            'title="Añadir aquí los ejercicios" style="width:32px;height:32px">' +
            UI.icon(activa ? 'target' : 'plus') + '</button>' +
          '<span class="fase-bloque__nombre">' + UI.esc(f.nombre) + '</span>' +
          '<span class="small subtle">' + ejs.length +
            (ejs.length === 1 ? ' ejercicio' : ' ejercicios') + '</span>' +
          '<button class="icon-btn" data-editar-fase="' + UI.esc(f.id) + '" ' +
            'title="Editar fase" style="width:32px;height:32px">' +
            UI.icon('tool') + '</button>' +
        '</div>' +
        '<div class="fase-bloque__cuerpo">' +
          (ejs.length
            ? ejs.map(asignadoHTML).join('')
            : '<p class="small subtle center" style="padding:var(--sp-4)">' +
              (activa ? 'Pulsa un ejercicio de la biblioteca para añadirlo aquí.'
                      : 'Vacía. Pulsa la diana para añadir aquí.') + '</p>') +
        '</div>' +
      '</div>';
  }

  function asignadoHTML(a) {
    const nombre = (a.ejercicios && a.ejercicios.nombre) || 'Ejercicio';
    const n = function (campo, etiqueta) {
      return '<label>' + UI.esc(etiqueta) +
        '<input type="number" min="0" max="999" data-dosis="' + campo + '" ' +
        'data-id="' + UI.esc(a.id) + '" value="' +
        (a[campo] === null || a[campo] === undefined ? '' : a[campo]) + '"></label>';
    };

    return '' +
      '<div class="asig">' +
        '<span class="asig__n">' + UI.esc(nombre) + '</span>' +
        '<span class="asig__dosis">' +
          n('series', 'Series') +
          n('reps', 'Reps') +
          n('mantener', 'Mant. s') +
          n('descanso', 'Desc. s') +
        '</span>' +
        '<button class="icon-btn" data-quitar="' + UI.esc(a.id) + '" ' +
          'title="Quitar de la rutina" style="width:34px;height:34px">' +
          UI.icon('trash') + '</button>' +
      '</div>';
  }

  /* --------------------------- Eventos ---------------------------------- */

  function enlazar() {
    const nombreFase = UI.qs('[data-fase-nombre]');
    if (nombreFase) {
      const f = prog.fases.filter(function (x) { return x.id === faseActiva; })[0];
      nombreFase.textContent = f ? f.nombre : 'la fase';
    }

    UI.qsa('[data-anadir]').forEach(function (b) {
      b.addEventListener('click', function () { anadir(b.getAttribute('data-anadir')); });
    });

    UI.qsa('[data-activar]').forEach(function (b) {
      b.addEventListener('click', function () {
        faseActiva = b.getAttribute('data-activar');
        pintar();
      });
    });

    UI.qsa('[data-quitar]').forEach(function (b) {
      b.addEventListener('click', function () { quitar(b.getAttribute('data-quitar')); });
    });

    UI.qsa('[data-editar-fase]').forEach(function (b) {
      b.addEventListener('click', function () {
        editarFase(b.getAttribute('data-editar-fase'));
      });
    });

    // La dosificación se guarda sola al dejar de escribir.
    UI.qsa('[data-dosis]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        if (pendiente) clearTimeout(pendiente);
        pendiente = setTimeout(function () { guardarDosis(inp); }, 700);
      });
      inp.addEventListener('blur', function () {
        if (pendiente) clearTimeout(pendiente);
        guardarDosis(inp);
      });
    });

    const d = UI.qs('[data-accion="datos"]');
    if (d) d.addEventListener('click', editarDatos);

    const nf = UI.qs('[data-accion="nueva-fase"]');
    if (nf) nf.addEventListener('click', nuevaFase);
  }

  async function anadir(ejercicioId) {
    if (!faseActiva) { UI.toast('Elige antes una fase', 'alert'); return; }

    const fase = prog.fases.filter(function (f) { return f.id === faseActiva; })[0];
    const orden = (fase.fase_ejercicios || []).length;

    try {
      const a = await PanelDatos.anadirEjercicio(faseActiva, ejercicioId, { orden: orden });
      const ej = biblio.filter(function (e) { return e.id === ejercicioId; })[0];
      a.ejercicios = { id: ej.id, nombre: ej.nombre, categoria: ej.categoria };
      fase.fase_ejercicios = (fase.fase_ejercicios || []).concat([a]);
      await PanelDatos.editarPrograma(prog.id, {});
      pintar();
      UI.toast('Añadido a ' + fase.nombre);
    } catch (e) {
      UI.toast(e.message || 'No se ha podido añadir', 'alert');
    }
  }

  async function quitar(id) {
    try {
      await PanelDatos.quitarAsignado(id);
      prog.fases.forEach(function (f) {
        f.fase_ejercicios = (f.fase_ejercicios || [])
          .filter(function (a) { return a.id !== id; });
      });
      await PanelDatos.editarPrograma(prog.id, {});
      pintar();
      UI.toast('Quitado de la rutina');
    } catch (e) {
      UI.toast('No se ha podido quitar', 'alert');
    }
  }

  async function guardarDosis(inp) {
    const id = inp.getAttribute('data-id');
    const campo = inp.getAttribute('data-dosis');
    const bruto = inp.value.trim();
    const valor = bruto === '' ? null : parseInt(bruto, 10);

    if (bruto !== '' && (isNaN(valor) || valor < 0)) return;

    const cambio = {};
    cambio[campo] = valor;

    try {
      await PanelDatos.editarAsignado(id, cambio);
      await PanelDatos.editarPrograma(prog.id, {});

      // Mantiene el estado en memoria al día sin repintar: el cursor del
      // fisio sigue dentro del campo que acaba de escribir.
      prog.fases.forEach(function (f) {
        (f.fase_ejercicios || []).forEach(function (a) {
          if (a.id === id) a[campo] = valor;
        });
      });

      inp.style.borderColor = 'var(--success)';
      setTimeout(function () { inp.style.borderColor = ''; }, 900);
    } catch (e) {
      inp.style.borderColor = 'var(--danger)';
      UI.toast('No se ha podido guardar', 'alert');
    }
  }

  /* --------------------------- Fases ------------------------------------ */

  function nuevaFase() {
    PUI.modal({
      titulo: 'Nueva fase',
      cuerpo:
        PUI.campo({ id: 'f-nombre', label: 'Nombre',
                    placeholder: 'Semana 1, Fase inicial…' }) +
        PUI.campo({ id: 'f-sub', label: 'Subtítulo',
                    placeholder: 'Sesiones 1-3' }) +
        PUI.campo({ id: 'f-obj', label: 'Objetivo', tipo: 'textarea', rows: 2,
                    placeholder: 'Qué se busca en esta fase' }),
      pie: '<button class="btn btn--secondary" data-cerrar>Cancelar</button>' +
           '<button class="btn btn--primary" id="b-fase">' +
             UI.icon('plus') + 'Crear</button>'
    });

    UI.qs('#b-fase').addEventListener('click', async function () {
      const nombre = (UI.qs('#f-nombre').value || '').trim() ||
                     ('Fase ' + (prog.fases.length + 1));
      try {
        const f = await PanelDatos.crearFase(prog.id, {
          nombre: nombre,
          subtitulo: (UI.qs('#f-sub').value || '').trim(),
          objetivo: (UI.qs('#f-obj').value || '').trim(),
          orden: prog.fases.length
        });
        f.fase_ejercicios = [];
        prog.fases.push(f);
        faseActiva = f.id;
        PUI.cerrarModal();
        pintar();
        UI.toast('Fase creada');
      } catch (e) { UI.toast('No se ha podido crear', 'alert'); }
    });
  }

  function editarFase(id) {
    const f = prog.fases.filter(function (x) { return x.id === id; })[0];
    if (!f) return;

    PUI.modal({
      titulo: 'Editar fase',
      cuerpo:
        PUI.campo({ id: 'f-nombre', label: 'Nombre', valor: f.nombre }) +
        PUI.campo({ id: 'f-sub', label: 'Subtítulo', valor: f.subtitulo }) +
        PUI.campo({ id: 'f-obj', label: 'Objetivo', tipo: 'textarea', rows: 2,
                    valor: f.objetivo }),
      pie:
        '<button class="btn btn--danger" id="b-borrar">' +
          UI.icon('trash') + 'Borrar fase</button>' +
        '<button class="btn btn--secondary" data-cerrar>Cancelar</button>' +
        '<button class="btn btn--primary" id="b-guardar">' +
          UI.icon('save') + 'Guardar</button>'
    });

    UI.qs('#b-guardar').addEventListener('click', async function () {
      try {
        const cambios = {
          nombre:    (UI.qs('#f-nombre').value || '').trim() || f.nombre,
          subtitulo: (UI.qs('#f-sub').value || '').trim(),
          objetivo:  (UI.qs('#f-obj').value || '').trim()
        };
        await PanelDatos.editarFase(id, cambios);
        Object.assign(f, cambios);
        await PanelDatos.editarPrograma(prog.id, {});
        PUI.cerrarModal();
        pintar();
        UI.toast('Fase actualizada');
      } catch (e) { UI.toast('No se ha podido guardar', 'alert'); }
    });

    UI.qs('#b-borrar').addEventListener('click', async function () {
      const n = (f.fase_ejercicios || []).length;
      if (!confirm('Se borra la fase' +
          (n ? ' y sus ' + n + ' ejercicios asignados' : '') +
          '. Los ejercicios siguen en tu biblioteca. ¿Seguir?')) return;
      try {
        await PanelDatos.borrarFase(id);
        prog.fases = prog.fases.filter(function (x) { return x.id !== id; });
        if (faseActiva === id) faseActiva = prog.fases.length ? prog.fases[0].id : null;
        await PanelDatos.editarPrograma(prog.id, {});
        PUI.cerrarModal();
        pintar();
        UI.toast('Fase borrada');
      } catch (e) { UI.toast('No se ha podido borrar', 'alert'); }
    });
  }

  /* --------------------------- Datos del programa ----------------------- */

  function editarDatos() {
    PUI.modal({
      titulo: 'Datos del programa',
      cuerpo: '<div class="stack">' +
        PUI.campo({ id: 'p-nombre', label: 'Nombre', valor: prog.nombre }) +
        PUI.campo({ id: 'p-sub', label: 'Subtítulo', valor: prog.subtitulo,
                    placeholder: 'Diagnóstico o foco' }) +
        PUI.campo({ id: 'p-obj', label: 'Objetivo', tipo: 'textarea', rows: 2,
                    valor: prog.objetivo,
                    placeholder: 'Frase dirigida al paciente' }) +
        '<div class="campos-fila">' +
          PUI.campo({ id: 'p-sem', label: 'Semanas', tipo: 'number',
                      valor: prog.duracion_semanas }) +
          PUI.campo({ id: 'p-ses', label: 'Sesiones/semana', tipo: 'number',
                      valor: prog.sesiones_por_semana }) +
        '</div>' +
        PUI.campo({ id: 'p-ind', label: 'Indicaciones generales', tipo: 'textarea',
                    rows: 3, valor: (prog.indicaciones || []).join('\n'),
                    placeholder: 'Una por línea',
                    ayuda: 'Se muestran en su pantalla de inicio.' }) +
      '</div>',
      pie: '<button class="btn btn--secondary" data-cerrar>Cancelar</button>' +
           '<button class="btn btn--primary" id="b-prog">' +
             UI.icon('save') + 'Guardar</button>'
    });

    UI.qs('#b-prog').addEventListener('click', async function () {
      const v = function (id) { return (UI.qs(id) || {}).value || ''; };
      const cambios = {
        nombre:    v('#p-nombre').trim() || 'Programa',
        subtitulo: v('#p-sub').trim(),
        objetivo:  v('#p-obj').trim(),
        duracion_semanas:    parseInt(v('#p-sem'), 10) || 0,
        sesiones_por_semana: parseInt(v('#p-ses'), 10) || 0,
        indicaciones: v('#p-ind').split('\n')
          .map(function (s) { return s.trim(); }).filter(Boolean)
      };
      try {
        await PanelDatos.editarPrograma(prog.id, cambios);
        Object.assign(prog, cambios);
        PUI.cerrarModal();
        UI.toast('Programa actualizado');
      } catch (e) { UI.toast('No se ha podido guardar', 'alert'); }
    });
  }

  return { render: render, montar: montar, salir: salir };
})();
