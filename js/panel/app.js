/* ===========================================================================
   panel/app.js — arranque y navegación del panel
   ---------------------------------------------------------------------------
   Mismo enrutado por hash que la app del paciente, para que el panel también
   se pueda abrir desde un archivo local sin servidor.

   Las vistas son asíncronas: pintan un estado de carga, piden los datos y se
   vuelven a pintar. Cada una expone render() y, si lo necesita, montar().
   =========================================================================== */

window.Panel = (function () {

  const RUTAS = [
    { re: /^\/?$/,                   vista: 'pacientes',  nav: 'pacientes'  },
    { re: /^\/pacientes$/,           vista: 'pacientes',  nav: 'pacientes'  },
    { re: /^\/paciente\/(.+)$/,      vista: 'ficha',      nav: 'pacientes', params: ['id'] },
    { re: /^\/rutina\/(.+)$/,        vista: 'editor',     nav: 'pacientes', params: ['id'] },
    { re: /^\/biblioteca$/,          vista: 'biblioteca', nav: 'biblioteca' },
    { re: /^\/acceso$/,              vista: 'acceso',     nav: null         }
  ];

  let actual = null;

  /* --------------------------- Arranque -------------------------------- */

  function iniciar() {
    // El pie con la versión va antes que nada: si algo falla más abajo, al
    // menos se sabe qué versión es la que ha fallado.
    if (window.PanelVersion) PanelVersion.arrancar();

    if (!API.configurado()) return sinConfigurar();

    document.getElementById('btn-salir').addEventListener('click', salir);
    window.addEventListener('hashchange', pintar);

    if (!API.identificado()) {
      mostrarNav(false);
      return irA('/acceso', true);
    }

    mostrarNav(true);
    pintar();
  }

  function sinConfigurar() {
    mostrarNav(false);
    document.getElementById('app').innerHTML =
      '<div class="acceso">' +
        '<div class="acceso__marca">' + UI.icon('pulse') + '</div>' +
        '<h1 class="center">PhysioTrack</h1>' +
        '<div class="note note--warn mt-6">' + UI.icon('alert') +
          '<span><strong>Falta conectar la base de datos.</strong><br>' +
          'Abre <code>js/config.js</code> y pega la <code>SUPABASE_URL</code> ' +
          'y la <code>SUPABASE_ANON_KEY</code> de tu proyecto, en ' +
          'Project Settings → API.</span>' +
        '</div>' +
      '</div>';
  }

  function mostrarNav(ver) {
    const nav = document.getElementById('pnav');
    if (nav) nav.hidden = !ver;
  }

  /* --------------------------- Navegación ------------------------------ */

  function ruta() {
    return (location.hash || '#/pacientes').replace(/^#/, '') || '/pacientes';
  }

  function resolver(path) {
    for (let i = 0; i < RUTAS.length; i++) {
      const m = path.match(RUTAS[i].re);
      if (m) {
        const params = {};
        (RUTAS[i].params || []).forEach(function (n, idx) {
          params[n] = decodeURIComponent(m[idx + 1]);
        });
        return { def: RUTAS[i], params: params };
      }
    }
    return null;
  }

  async function pintar() {
    const match = resolver(ruta());
    if (!match) return irA('/pacientes', true);

    // Cualquier ruta que no sea el acceso exige sesión.
    if (match.def.vista !== 'acceso' && !API.identificado()) {
      mostrarNav(false);
      return irA('/acceso', true);
    }
    mostrarNav(match.def.vista !== 'acceso');

    if (actual && Vistas[actual] && Vistas[actual].salir) {
      try { Vistas[actual].salir(); } catch (e) {}
    }
    actual = match.def.vista;

    const vista = window.Vistas[actual];
    const app = document.getElementById('app');

    // Pintado inmediato (normalmente un «cargando») y luego los datos.
    app.innerHTML = vista.render(match.params) || '';
    window.scrollTo(0, 0);
    marcarNav(match.def.nav);

    if (vista.montar) {
      try { await vista.montar(match.params); }
      catch (e) { manejarFallo(e, app); }
    }
  }

  function manejarFallo(e, app) {
    console.error('[Panel]', e);
    if (e && e.tipo === 'sesion') {
      UI.toast('La sesión ha caducado', 'alert');
      return irA('/acceso', true);
    }
    app.innerHTML = PUI.error(
      (e && e.message) || 'No se han podido cargar los datos.',
      '<button class="btn btn--secondary mt-4" onclick="Panel.pintar()">' +
        UI.icon('rotate') + 'Reintentar</button>');
  }

  function marcarNav(nav) {
    UI.qsa('[data-nav]').forEach(function (a) {
      a.classList.toggle('is-active', a.getAttribute('data-nav') === nav);
    });
  }

  function irA(path, reemplazar) {
    const hash = '#' + path;
    if (reemplazar) {
      location.replace(location.pathname + location.search + hash);
      pintar();
    } else if (location.hash === hash) {
      pintar();
    } else {
      location.hash = hash;
    }
  }

  function salir() {
    if (!confirm('¿Cerrar sesión?')) return;
    API.salir();
    mostrarNav(false);
    irA('/acceso', true);
  }

  /** Tras iniciar sesión desde la pantalla de acceso. */
  function entrado() {
    mostrarNav(true);
    irA('/pacientes', true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }

  return { pintar: pintar, irA: irA, entrado: entrado, salir: salir };
})();
