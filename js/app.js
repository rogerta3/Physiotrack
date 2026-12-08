/* ===========================================================================
   app.js — arranque de la aplicación del paciente
   ---------------------------------------------------------------------------
   Orden de arranque:

     1. ¿Trae la URL un código?  (.../#/p/SUCODIGO)  → se usa y se limpia
     2. ¿Hay uno guardado de otra vez?               → se reutiliza
     3. Ninguno de los dos                           → pantalla de acceso

   Una vez dentro, el programa se carga en window.PROGRAMA, que es de donde
   leen todas las pantallas. Así la interfaz no sabe ni le importa si los
   datos vienen de Supabase o del archivo local.
   =========================================================================== */

window.App = (function () {

  /* --------------------------- Arranque -------------------------------- */

  async function iniciar() {
    pintarCargando();

    const codigoUrl = codigoDeLaUrl();

    // Un código en la URL manda sobre el guardado: puede ser que el fisio le
    // haya mandado un enlace nuevo, o que presten el móvil a otro paciente.
    const codigo = codigoUrl || Datos.codigo();

    if (!codigo && Datos.modo() === 'remoto') {
      return irAEntrada();
    }

    try {
      await Datos.entrar(codigo || 'LOCAL');
      if (codigoUrl) limpiarUrl();
      await cargarPrograma();
      arrancarInterfaz();
    } catch (e) {
      if (e && e.tipo === 'codigo') {
        Datos.olvidar();
        return irAEntrada('Ese código ya no es válido. Habla con tu fisioterapeuta.');
      }
      // Sin red pero con copia guardada: se entra igual.
      if (Datos.codigo() && await intentarConCache()) return;
      return irAEntrada('No se ha podido conectar. Revisa tu conexión.');
    }
  }

  /** Entra con la copia guardada cuando no hay cobertura. */
  async function intentarConCache() {
    try {
      const p = await Datos.programa();
      if (!p || !p.meta) return false;
      window.PROGRAMA = normalizar(p);
      arrancarInterfaz();
      setTimeout(function () {
        UI.toast('Sin conexión: trabajando con la última copia', 'alert');
      }, 600);
      return true;
    } catch (e) { return false; }
  }

  /**
   * Inicia sesión con un código concreto. La usa la pantalla de acceso.
   * @returns {Promise<void>} rechaza con e.tipo = 'codigo' | 'red'
   */
  async function arrancarSesion(codigo) {
    await Datos.entrar(codigo);
    await cargarPrograma();
    arrancarInterfaz();
    Router.navegar('/inicio', true);
  }

  async function cargarPrograma() {
    const p = await Datos.programa();
    window.PROGRAMA = normalizar(p);
  }

  /** Recarga el programa desde el servidor, por si el fisio lo ha cambiado. */
  async function refrescar() {
    try {
      const p = await Datos.programa(true);
      window.PROGRAMA = normalizar(p);
      Router.render();
      return true;
    } catch (e) { return false; }
  }

  /* --------------------------- Normalización --------------------------- */

  /**
   * La base devuelve el programa casi con la forma que esperan las pantallas.
   * Aquí se rellenan los huecos para que ninguna vista tenga que comprobar
   * si un campo existe.
   */
  function normalizar(p) {
    if (!p) p = {};
    const pac = Datos.paciente() || {};

    const meta = Object.assign({
      nombre: '', subtitulo: '', objetivo: '',
      indicaciones: [], duracionSemanas: 0, sesionesPorSemana: 0,
      semaforo: {
        verde:    { rango: '0–3',  etiqueta: 'Puedo seguir',
                    nota: 'Sigue con la pauta tal cual.' },
        amarillo: { rango: '4–5',  etiqueta: 'Mantengo el nivel',
                    nota: 'Acorta la serie o descansa más, pero no avances.' },
        rojo:     { rango: '6–10', etiqueta: 'Paro este ejercicio',
                    nota: 'Pasa al siguiente y coméntalo con tu fisioterapeuta.' }
      }
    }, p.meta || {});

    if (!meta.paciente && pac.nombre) meta.paciente = pac.nombre;
    if (!meta.profesional && pac.fisio) meta.profesional = pac.fisio;
    if (!meta.centro && pac.centro) meta.centro = pac.centro;

    return {
      meta:        meta,
      fases:       p.fases || [],
      ejercicios:  (p.ejercicios || []).map(function (e) {
        return Object.assign({
          categoria: 'control', objetivo: '', posicionInicial: '',
          ejecucion: [], material: [], precauciones: [], erroresComunes: [],
          progresiones: [], regresiones: [], media: {}, notaFisio: '',
          dosificacion: {}
        }, e);
      }),
      categorias: (window.PROGRAMA && window.PROGRAMA.categorias) || CATEGORIAS
    };
  }

  const CATEGORIAS = [
    { id: 'calentamiento', nombre: 'Calentamiento', icono: 'sun'      },
    { id: 'movilidad',     nombre: 'Movilidad',     icono: 'wave'     },
    { id: 'control',       nombre: 'Control motor', icono: 'target'   },
    { id: 'fuerza',        nombre: 'Fuerza',        icono: 'dumbbell' },
    { id: 'funcional',     nombre: 'Funcional',     icono: 'person'   },
    { id: 'descarga',      nombre: 'Descarga',      icono: 'leaf'     }
  ];

  /* --------------------------- URL ------------------------------------- */

  function codigoDeLaUrl() {
    const m = (location.hash || '').match(/^#\/p\/([A-Za-z0-9_-]+)/);
    return m ? m[1].toUpperCase() : null;
  }

  /** Quita el código de la barra de direcciones tras usarlo. */
  function limpiarUrl() {
    try {
      history.replaceState(null, '', location.pathname + location.search + '#/inicio');
    } catch (e) {
      location.hash = '#/inicio';
    }
  }

  /* --------------------------- Pantallas de arranque ------------------- */

  function pintarCargando() {
    document.getElementById('app').innerHTML =
      '<div class="empty" style="min-height:80dvh;justify-content:center">' +
        '<svg class="icon" style="width:36px;height:36px;animation:gira 1s linear infinite">' +
          '<use href="#i-rotate"/></svg>' +
        '<p class="muted">Cargando tu programa…</p>' +
      '</div>';
  }

  function irAEntrada(mensaje) {
    document.body.classList.add('is-training');
    if (Vistas.entrada.reiniciar) Vistas.entrada.reiniciar();

    const app = document.getElementById('app');
    app.innerHTML = Vistas.entrada.render({ error: mensaje });
    Vistas.entrada.montar();

    // El router queda listo, pero no se arranca hasta que haya sesión.
    if (location.hash !== '#/entrada') {
      try {
        history.replaceState(null, '', location.pathname + location.search + '#/entrada');
      } catch (e) {}
    }
  }

  function arrancarInterfaz() {
    document.body.classList.remove('is-training');
    aplicarIdentidad();
    Router.iniciar();
    Datos.vigilarRed();
    marcarScrollTopbar();
    avisarPendientes();
  }

  function aplicarIdentidad() {
    const m = UI.meta();
    const nombre = UI.tiene(m.nombre) && !UI.esPlantilla(m.nombre)
      ? m.nombre : 'PhysioTrack';
    document.title = nombre;
    const marca = UI.qs('[data-brand-name]');
    if (marca) marca.textContent = nombre;
  }

  function avisarPendientes() {
    const n = Datos.pendientes();
    if (n > 0) {
      setTimeout(function () {
        UI.toast(n === 1
          ? 'Tienes 1 sesión pendiente de subir'
          : 'Tienes ' + n + ' sesiones pendientes de subir', 'alert');
      }, 1200);
    }
  }

  function marcarScrollTopbar() {
    let raf = null;
    window.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = null;
        const stuck = window.scrollY > 4;
        UI.qsa('.topbar').forEach(function (t) { t.classList.toggle('is-stuck', stuck); });
      });
    }, { passive: true });
  }

  /* --------------------------- Salida ---------------------------------- */

  function salir() {
    if (!confirm('¿Salir? Tendrás que volver a abrir el enlace de tu fisioterapeuta.')) return;
    Datos.olvidar();
    location.hash = '#/entrada';
    location.reload();
  }

  /* --------------------------- API ------------------------------------- */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }

  return {
    arrancarSesion: arrancarSesion,
    refrescar: refrescar,
    salir: salir
  };
})();
