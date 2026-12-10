/* ===========================================================================
   panel/version.js — qué versión del panel estás viendo

   PARA QUÉ SIRVE ESTO
   Entre publicar un cambio y verlo en pantalla hay tres esperas encadenadas:
   GitHub tiene que construir la página (de 40 segundos a 12 minutos, según su
   cola), su red guarda una copia hasta 10 minutos, y el navegador otra hasta
   10 minutos más. Durante ese rato la ventana abierta sigue enseñando lo de
   antes, y no hay forma de saberlo mirando: parece que el cambio no se ha
   hecho.

   Así que el panel dice de qué momento es lo que estás viendo, y avisa cuando
   el servidor ya tiene algo más nuevo.

   DE DÓNDE SALE LA FECHA
   De `document.lastModified`, sin inventar nada ni mantener un número a mano
   —que acabaría desactualizado y mintiendo—. GitHub Pages pone en todos los
   archivos la fecha de la publicación, no la del último retoque de cada uno,
   así que esa fecha es exactamente «cuándo se publicó lo que tienes cargado».

   Abierto con doble clic (file://) la comprobación no se hace: no hay servidor
   al que preguntar, y la fecha es la del archivo en el disco.
   =========================================================================== */

window.PanelVersion = (function () {

  const ID = 'pie-version';

  function fecha(d) {
    return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) +
           ', ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  /** La fecha de lo que este navegador tiene cargado ahora mismo. */
  function cargada() {
    const d = new Date(document.lastModified);
    return isNaN(d) ? null : d;
  }

  function pintar(texto, nueva) {
    let pie = document.getElementById(ID);
    if (!pie) {
      pie = document.createElement('footer');
      pie.id = ID;
      pie.className = 'pie-version';
      document.body.appendChild(pie);
    }

    // El estado va en una clase propia y no en un `:has()` del CSS: una clase
    // se entiende de un vistazo y funciona también en navegadores viejos,
    // donde `:has()` no existe.
    pie.className = 'pie-version' + (nueva ? ' pie-version--nueva' : '');

    pie.innerHTML = nueva
      ? '<span class="pie-version__aviso">Hay una versión más nueva</span>' +
        '<button class="pie-version__btn" type="button">Cargarla</button>'
      : '<span>' + UI.esc(texto) + '</span>';

    if (nueva) {
      pie.querySelector('button').addEventListener('click', recargarDeVerdad);
    }
  }

  /**
   * Recarga saltándose la copia que guarda el navegador.
   *
   * `location.reload(true)` ya no hace eso en ningún navegador moderno, así
   * que se vuelven a pedir los archivos con `cache: 'reload'` —que obliga a
   * ir al servidor y deja la copia nueva guardada— y después se recarga. Es
   * lo mismo que hace Ctrl+Shift+R, pero desde un botón.
   */
  async function recargarDeVerdad() {
    const urls = [location.pathname];
    document.querySelectorAll('script[src]').forEach(function (s) { urls.push(s.getAttribute('src')); });
    document.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) { urls.push(l.getAttribute('href')); });

    try {
      await Promise.all(urls.map(function (u) {
        return fetch(u, { cache: 'reload' }).catch(function () {});
      }));
    } catch (e) { /* si algo falla, se recarga igual */ }

    location.reload();
  }

  /** ¿El servidor tiene una publicación más nueva que la que estoy viendo? */
  async function hayNueva(mia) {
    if (location.protocol === 'file:') return false;
    try {
      // `cache: 'no-store'` para preguntar de verdad y no mirar la copia local.
      const res = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' });
      const lm  = res.headers.get('last-modified');
      if (!lm) return false;
      const suya = new Date(lm);
      // Un minuto de margen: las fechas vienen con segundos y no hace falta
      // dar la lata por una diferencia de relojes.
      return (suya - mia) > 60000;
    } catch (e) {
      return false;   // sin red no se avisa de nada
    }
  }

  async function arrancar() {
    const mia = cargada();
    if (!mia) return;

    pintar('Versión del ' + fecha(mia), false);

    if (await hayNueva(mia)) pintar('', true);
  }

  return { arrancar: arrancar, cargada: cargada, hayNueva: hayNueva };
})();
