/* ===========================================================================
   router.js — enrutado por hash
   ---------------------------------------------------------------------------
   Se usa el hash (#/ruta) y no la History API porque es lo único que funciona
   igual abriendo el index.html con doble clic (file://) y sirviéndolo desde
   un servidor. Así la app es portable sin configuración.
   =========================================================================== */

window.Router = (function () {

  /* Tabla de rutas. Cada entrada define el patrón, la vista y la pestaña
     de la navegación que debe quedar marcada. */
  const RUTAS = [
    { re: /^\/?$/,                 vista: 'inicio',     nav: 'inicio'     },
    { re: /^\/p\/(.+)$/,           vista: '@acceso',    nav: null, params: ['codigo'] },
    { re: /^\/entrada$/,           vista: 'entrada',    nav: null         },
    { re: /^\/inicio$/,            vista: 'inicio',     nav: 'inicio'     },
    { re: /^\/ejercicios$/,        vista: 'ejercicios', nav: 'ejercicios' },
    { re: /^\/ejercicio\/(.+)$/,   vista: 'ficha',      nav: 'ejercicios', params: ['id'] },
    { re: /^\/entreno$/,           vista: 'entreno',    nav: 'entreno'    },
    { re: /^\/entreno\/(.+)$/,     vista: 'entreno',    nav: 'entreno',    params: ['faseId'] },
    { re: /^\/progreso$/,          vista: 'progreso',   nav: 'progreso'   }
  ];

  let actual = null;

  function ruta() {
    return (location.hash || '#/inicio').replace(/^#/, '') || '/inicio';
  }

  function resolver(path) {
    for (let i = 0; i < RUTAS.length; i++) {
      const m = path.match(RUTAS[i].re);
      if (m) {
        const params = {};
        (RUTAS[i].params || []).forEach(function (nombre, idx) {
          params[nombre] = decodeURIComponent(m[idx + 1]);
        });
        return { def: RUTAS[i], params: params };
      }
    }
    return null;
  }

  function render() {
    const path  = ruta();
    const match = resolver(path);

    // Ruta desconocida → inicio
    if (!match) { navegar('/inicio', true); return; }

    // Un enlace de acceso con la app ya abierta. Pasa cuando el fisio manda
    // un enlace nuevo, o cuando se presta el móvil a otro paciente: el
    // navegador no recarga la página, solo cambia el hash, así que hay que
    // atender el cambio de sesión aquí.
    if (match.def.vista === '@acceso') {
      const nuevo = (match.params.codigo || '').toUpperCase();
      if (nuevo && nuevo !== Datos.codigo()) {
        Datos.olvidar();
        App.arrancarSesion(nuevo).catch(function () {
          Datos.olvidar();
          location.hash = '#/entrada';
          location.reload();
        });
      } else {
        navegar('/inicio', true);
      }
      return;
    }

    // Deja que la vista anterior limpie temporizadores o listeners.
    if (actual && actual.vista && Vistas[actual.vista] && Vistas[actual.vista].salir) {
      try { Vistas[actual.vista].salir(); } catch (e) { console.warn(e); }
    }

    const nombre = match.def.vista;
    const vista  = window.Vistas[nombre];

    if (!vista) { console.error('[Router] Vista no encontrada:', nombre); return; }

    actual = { vista: nombre, params: match.params };

    // El modo entreno y la pantalla de acceso van sin navegación.
    document.body.classList.toggle('is-training',
      nombre === 'entrada' || (nombre === 'entreno' && !!match.params.faseId));

    const app = document.getElementById('app');
    app.innerHTML = vista.render(match.params) || '';
    app.scrollTop = 0;
    window.scrollTo(0, 0);

    if (vista.montar) {
      try { vista.montar(match.params); } catch (e) { console.error(e); }
    }

    marcarNav(match.def.nav);
  }

  function marcarNav(nav) {
    UI.qsa('[data-nav]').forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('data-nav') === nav);
    });
  }

  /** Navega a una ruta. reemplazar=true no añade entrada al historial. */
  function navegar(path, reemplazar) {
    const hash = '#' + path;
    if (reemplazar) {
      location.replace(location.pathname + location.search + hash);
      render();
    } else if (location.hash === hash) {
      render();                 // misma ruta: fuerza repintado
    } else {
      location.hash = hash;     // dispara hashchange
    }
  }

  function iniciar() {
    window.addEventListener('hashchange', render);
    render();
  }

  function params() { return (actual && actual.params) || {}; }
  function vistaActual() { return actual && actual.vista; }

  return {
    iniciar: iniciar,
    navegar: navegar,
    render: render,
    params: params,
    vistaActual: vistaActual
  };
})();
