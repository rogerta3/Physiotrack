/* ===========================================================================
   panel/datos.js — consultas del panel y cálculo del estado de cada paciente
   ---------------------------------------------------------------------------
   Reúne en un sitio todas las consultas que hace el panel, para que las
   pantallas se dediquen a pintar.

   Las reglas que levantan banderas están al final, en un único array y
   escritas de forma legible: se pueden añadir o quitar sin tocar nada más.
   =========================================================================== */

window.PanelDatos = (function () {

  /* --------------------------- Pacientes ------------------------------- */

  /**
   * Lista de pacientes con sus sesiones recientes embebidas, en una sola
   * petición. PostgREST permite traer la relación con la fila principal.
   */
  async function pacientes() {
    const filas = await API.listar('pacientes',
      'select=*,sesiones(id,realizada_en,eva_pre,eva_post,rpe,comentario)' +
      '&activo=eq.true&order=creado_en.desc');

    return (filas || []).map(function (p) {
      const ses = (p.sesiones || []).slice().sort(function (a, b) {
        return new Date(b.realizada_en) - new Date(a.realizada_en);
      });
      return Object.assign({}, p, {
        sesiones: ses,
        estado: estadoDe(p, ses)
      });
    });
  }

  async function paciente(id) {
    const filas = await API.listar('pacientes',
      'select=*&id=eq.' + encodeURIComponent(id));
    return (filas && filas[0]) || null;
  }

  async function crearPaciente(nombre) {
    const codigo = await API.rpc('generar_codigo');
    return API.crear('pacientes', {
      fisio_id: API.miId(),
      nombre: nombre,
      codigo: typeof codigo === 'string' ? codigo : String(codigo)
    });
  }

  function guardarVisibilidad(id, visibilidad) {
    return API.modificar('pacientes', 'id=eq.' + encodeURIComponent(id),
                         { visibilidad: visibilidad });
  }

  function renombrarPaciente(id, nombre) {
    return API.modificar('pacientes', 'id=eq.' + encodeURIComponent(id),
                         { nombre: nombre });
  }

  function notasPrivadas(id, texto) {
    return API.modificar('pacientes', 'id=eq.' + encodeURIComponent(id),
                         { notas_privadas: texto });
  }

  function darDeBaja(id) {
    return API.modificar('pacientes', 'id=eq.' + encodeURIComponent(id),
                         { activo: false });
  }

  async function regenerarCodigo(id) {
    const codigo = await API.rpc('generar_codigo');
    return API.modificar('pacientes', 'id=eq.' + encodeURIComponent(id),
                         { codigo: typeof codigo === 'string' ? codigo : String(codigo) });
  }

  /* --------------------------- Sesiones -------------------------------- */

  /** Historial completo de un paciente, con el detalle por ejercicio. */
  function sesionesDe(pacienteId, limite) {
    return API.listar('sesiones',
      'select=*,sesion_ejercicios(nombre,completado,molestia,series_hechas)' +
      '&paciente_id=eq.' + encodeURIComponent(pacienteId) +
      '&order=realizada_en.desc&limit=' + (limite || 60));
  }

  /* --------------------------- Biblioteca ------------------------------ */

  function ejercicios(incluirArchivados) {
    return API.listar('ejercicios',
      'select=*' + (incluirArchivados ? '' : '&archivado=eq.false') +
      '&order=nombre.asc');
  }

  function crearEjercicio(datos) {
    return API.crear('ejercicios', Object.assign({ fisio_id: API.miId() }, datos));
  }

  function editarEjercicio(id, cambios) {
    return API.modificar('ejercicios', 'id=eq.' + encodeURIComponent(id), cambios);
  }

  function archivarEjercicio(id) {
    return editarEjercicio(id, { archivado: true });
  }

  /* --------------------------- Programas ------------------------------- */

  /** Programa activo del paciente con sus fases y ejercicios asignados. */
  async function programaDe(pacienteId) {
    const filas = await API.listar('programas',
      'select=*,fases(*,fase_ejercicios(*,ejercicios(id,nombre,categoria)))' +
      '&paciente_id=eq.' + encodeURIComponent(pacienteId) +
      '&activo=eq.true&order=creado_en.desc&limit=1');

    const p = filas && filas[0];
    if (!p) return null;

    p.fases = (p.fases || []).sort(function (a, b) { return a.orden - b.orden; });
    p.fases.forEach(function (f) {
      f.fase_ejercicios = (f.fase_ejercicios || [])
        .sort(function (a, b) { return a.orden - b.orden; });
    });
    return p;
  }

  function crearPrograma(pacienteId, datos) {
    return API.crear('programas', Object.assign({
      paciente_id: pacienteId,
      fisio_id: API.miId(),
      nombre: 'Programa'
    }, datos));
  }

  function editarPrograma(id, cambios) {
    return API.modificar('programas', 'id=eq.' + encodeURIComponent(id),
      Object.assign({ actualizado_en: new Date().toISOString() }, cambios));
  }

  function crearFase(programaId, datos) {
    return API.crear('fases', Object.assign({ programa_id: programaId }, datos));
  }

  function editarFase(id, cambios) {
    return API.modificar('fases', 'id=eq.' + encodeURIComponent(id), cambios);
  }

  function borrarFase(id) {
    return API.eliminar('fases', 'id=eq.' + encodeURIComponent(id));
  }

  function anadirEjercicio(faseId, ejercicioId, dosis) {
    return API.crear('fase_ejercicios', Object.assign({
      fase_id: faseId,
      ejercicio_id: ejercicioId
    }, dosis || {}));
  }

  function editarAsignado(id, cambios) {
    return API.modificar('fase_ejercicios', 'id=eq.' + encodeURIComponent(id), cambios);
  }

  function quitarAsignado(id) {
    return API.eliminar('fase_ejercicios', 'id=eq.' + encodeURIComponent(id));
  }

  /* --------------------------- Notas ----------------------------------- */

  function escribirNota(pacienteId, texto) {
    return API.crear('notas', {
      paciente_id: pacienteId,
      fisio_id: API.miId(),
      texto: texto
    });
  }

  function notasDe(pacienteId) {
    return API.listar('notas',
      'select=*&paciente_id=eq.' + encodeURIComponent(pacienteId) +
      '&order=creada_en.desc&limit=20');
  }

  /* =========================================================================
     REGLAS DE BANDERA
     -------------------------------------------------------------------------
     Cada regla mira las sesiones de un paciente y decide si hay que avisar.
     Para añadir una nueva basta con meter otro objeto en este array.

     `cuando` recibe:
       ses    sesiones ordenadas de la más reciente a la más antigua
       p      la fila del paciente
       dias   días desde la última sesión RECIBIDA (null si no hay ninguna)

     CUIDADO CON LOS TÍTULOS
     El panel solo sabe de las sesiones que han llegado. Si el móvil del
     paciente no ha podido enviarlas, aquí no están, y no hay forma de saber
     desde este lado si no entrenó o si no llegó. Por eso los avisos dicen
     «no ha llegado» y nunca «no ha entrenado»: lo segundo sería afirmar algo
     que el panel no sabe, y con eso se decide la progresión de carga.

     Una sesión que sube tarde llega con su fecha real (`realizada_en`), así
     que estos avisos se corrigen solos en cuanto el dato entra.
     ======================================================================= */

  const REGLAS = [
    {
      id: 'dolor-al-alza',
      nivel: 'rojo',
      titulo: 'El dolor sube',
      detalle: 'Tres sesiones seguidas acabando con más dolor del que empezó.',
      cuando: function (ses) {
        const u = ses.filter(function (s) {
          return s.eva_pre !== null && s.eva_post !== null;
        }).slice(0, 3);
        return u.length === 3 && u.every(function (s) { return s.eva_post > s.eva_pre; });
      }
    },
    {
      id: 'dolor-alto',
      nivel: 'rojo',
      titulo: 'Dolor alto en la última sesión',
      detalle: 'Terminó la última sesión con 7 o más.',
      cuando: function (ses) {
        return ses.length > 0 && ses[0].eva_post !== null && ses[0].eva_post >= 7;
      }
    },
    {
      id: 'inactivo',
      nivel: 'ambar',
      titulo: 'Sin sesiones desde hace días',
      detalle: 'Más de cinco días desde la última sesión recibida. Puede que ' +
               'haya entrenado y su móvil no haya podido enviarlo.',
      cuando: function (ses, p, dias) { return dias !== null && dias > 5; }
    },
    {
      id: 'sin-empezar',
      nivel: 'ambar',
      titulo: 'No ha llegado ninguna sesión',
      detalle: 'Dado de alta hace más de tres días y sin ninguna sesión ' +
               'recibida. Puede que no haya empezado o que no esté llegando.',
      cuando: function (ses, p, dias) {
        if (ses.length > 0) return false;
        const alta = new Date(p.creado_en);
        return (Date.now() - alta) / 86400000 > 3;
      }
    },
    {
      id: 'comentario',
      nivel: 'ambar',
      titulo: 'Te ha escrito',
      detalle: 'Ha dejado un comentario en su última sesión.',
      cuando: function (ses) {
        return ses.length > 0 && !!(ses[0].comentario || '').trim();
      }
    },
    {
      id: 'esfuerzo-alto',
      nivel: 'ambar',
      titulo: 'Esfuerzo muy alto',
      detalle: 'Las dos últimas sesiones con un esfuerzo percibido de 9 o más.',
      cuando: function (ses) {
        const u = ses.filter(function (s) { return s.rpe !== null; }).slice(0, 2);
        return u.length === 2 && u.every(function (s) { return s.rpe >= 9; });
      }
    }
  ];

  /** Evalúa las reglas y devuelve el estado del paciente. */
  function estadoDe(p, ses) {
    // Mismos días que los que ve el fisio escritos en la tarjeta: si la ficha
    // dice «hace 2 días», la regla que levanta el aviso tiene que contar 2, no
    // 1. Ver UI.diasDeCalendario().
    const dias = ses.length ? UI.diasDeCalendario(ses[0].realizada_en) : null;

    const avisos = REGLAS.filter(function (r) {
      try { return r.cuando(ses, p, dias); }
      catch (e) { return false; }
    });

    const nivel = avisos.some(function (a) { return a.nivel === 'rojo'; }) ? 'rojo'
                : avisos.length ? 'ambar' : 'verde';

    return {
      nivel: nivel,
      avisos: avisos,
      dias: dias,
      sesiones: ses.length,
      ultimaEva: ses.length && ses[0].eva_post !== null ? ses[0].eva_post : null,
      // Serie de EVA para la curva, de la más antigua a la más reciente.
      curva: ses.slice(0, 10).reverse()
                .map(function (s) { return s.eva_post; })
                .filter(function (v) { return v !== null; })
    };
  }

  /* --------------------------- API ------------------------------------- */

  return {
    pacientes: pacientes,
    paciente: paciente,
    crearPaciente: crearPaciente,
    renombrarPaciente: renombrarPaciente,
    guardarVisibilidad: guardarVisibilidad,
    notasPrivadas: notasPrivadas,
    darDeBaja: darDeBaja,
    regenerarCodigo: regenerarCodigo,
    sesionesDe: sesionesDe,
    ejercicios: ejercicios,
    crearEjercicio: crearEjercicio,
    editarEjercicio: editarEjercicio,
    archivarEjercicio: archivarEjercicio,
    programaDe: programaDe,
    crearPrograma: crearPrograma,
    editarPrograma: editarPrograma,
    crearFase: crearFase,
    editarFase: editarFase,
    borrarFase: borrarFase,
    anadirEjercicio: anadirEjercicio,
    editarAsignado: editarAsignado,
    quitarAsignado: quitarAsignado,
    escribirNota: escribirNota,
    notasDe: notasDe,
    estadoDe: estadoDe,
    REGLAS: REGLAS
  };
})();
