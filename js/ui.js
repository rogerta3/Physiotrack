/* ===========================================================================
   ui.js — helpers compartidos: escapado, iconos, formato, acceso a los datos
   =========================================================================== */

window.UI = (function () {

  /* --------------------------- DOM -------------------------------------- */

  const qs  = function (sel, root) { return (root || document).querySelector(sel); };
  const qsa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /** Escapa texto para insertarlo en HTML de forma segura. */
  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Devuelve el markup de un icono del sprite. */
  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }

  /* --------------------------- Plantilla vs contenido real -------------- */

  /**
   * Detecta los textos de plantilla del tipo "[Nombre del ejercicio]".
   * Permite pintarlos en gris y avisar al fisio de lo que queda por rellenar.
   */
  function esPlantilla(v) {
    return typeof v === 'string' && /^\s*\[.*\]\s*$/.test(v);
  }

  /** Texto escapado; si es un marcador de plantilla lo envuelve en gris. */
  function txt(v) {
    if (v === null || v === undefined || v === '') return '';
    return esPlantilla(v)
      ? '<span class="subtle">' + esc(v) + '</span>'
      : esc(v);
  }

  /** ¿Hay algo real que mostrar? (ni vacío ni marcador de plantilla) */
  function tiene(v) {
    if (Array.isArray(v)) return v.length > 0;
    return v !== null && v !== undefined && String(v).trim() !== '';
  }

  /* --------------------------- Acceso al programa ----------------------- */

  function prog()  { return window.PROGRAMA || {}; }
  function meta()  { return prog().meta || {}; }
  function fases() { return prog().fases || []; }

  function fase(id) {
    return fases().filter(function (f) { return f.id === id; })[0] || null;
  }

  function ejercicio(id) {
    return (prog().ejercicios || []).filter(function (e) { return e.id === id; })[0] || null;
  }

  function categoria(id) {
    return (prog().categorias || []).filter(function (c) { return c.id === id; })[0]
        || { id: id, nombre: id || 'Sin categoría', icono: 'target' };
  }

  /** Ejercicios de una fase, resueltos y en orden, descartando ids huérfanos. */
  function ejerciciosDeFase(faseId) {
    const f = fase(faseId);
    if (!f) return [];
    return (f.ejercicios || [])
      .map(ejercicio)
      .filter(Boolean);
  }

  /** Primera fase que tenga al menos un ejercicio. */
  function primeraFaseUtil() {
    const conEj = fases().filter(function (f) { return (f.ejercicios || []).length > 0; });
    return conEj[0] || null;
  }

  /** Nº total de ejercicios asignados a alguna fase. */
  function totalEjerciciosAsignados() {
    let n = 0;
    fases().forEach(function (f) { n += (f.ejercicios || []).length; });
    return n;
  }

  /* --------------------------- Formato --------------------------------- */

  /** "3 × 8 · 5 s" a partir de la dosificación. */
  function dosisResumen(ej) {
    const d = (ej && ej.dosificacion) || {};
    const p = [];
    if (d.series && d.reps)      p.push(d.series + ' × ' + d.reps);
    else if (d.series)           p.push(d.series + ' series');
    else if (d.reps)             p.push(d.reps + ' reps');
    if (d.mantener)              p.push(d.mantener + ' s');
    if (d.lado === 'unilateral') p.push('por lado');
    return p.join(' · ');
  }

  function fmtSeg(s) {
    s = Math.max(0, Math.round(s || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  }

  function fmtMin(min) {
    if (!min) return '0 min';
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? h + ' h ' + m + ' min' : h + ' h';
  }

  const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

  function fmtFechaCorta(iso) {
    const d = new Date(iso);
    return { dia: String(d.getDate()), mes: MESES[d.getMonth()] };
  }

  function fmtFechaLarga(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  /**
   * Días de calendario entre una fecha y hoy.
   *
   * No es lo mismo que dividir milisegundos por 86.400.000. Una sesión del
   * lunes a las 20:40, mirada el miércoles a las 17:00, lleva 44 horas: menos
   * de dos bloques de 24, así que la cuenta por milisegundos dice «1» y el
   * panel escribe «ayer» cuando fue anteayer. Al revés pasa igual: una sesión
   * de ayer a las 23:00, mirada hoy a la 1:00, saldría como «hoy».
   *
   * Aquí se comparan los días del calendario, que es lo que entiende quien
   * lee la pantalla. Se redondea porque los cambios de hora hacen que un día
   * tenga 23 o 25 horas.
   */
  function diasDeCalendario(iso) {
    const d = new Date(iso);
    const h = new Date();
    const dia0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const hoy0 = new Date(h.getFullYear(), h.getMonth(), h.getDate());
    return Math.round((hoy0 - dia0) / 86400000);
  }

  function fmtHora(iso) {
    const d = new Date(iso);
    return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  /** Zona del semáforo según la puntuación 0–10. */
  function zona(n) {
    if (n === null || n === undefined) return null;
    if (n <= 3) return 'verde';
    if (n <= 5) return 'amarillo';
    return 'rojo';
  }

  function decimal(n, d) {
    if (n === null || n === undefined) return '—';
    return Number(n).toFixed(d === undefined ? 1 : d).replace('.', ',');
  }

  /* --------------------------- Piezas de markup ------------------------ */

  /** Anillo de progreso SVG. pct 0–100. */
  function ring(pct, size, label, sub) {
    size = size || 84;
    const r = (size - 9) / 2;
    const c = 2 * Math.PI * r;
    const off = c * (1 - Math.max(0, Math.min(100, pct || 0)) / 100);
    return '' +
      '<div class="ring" style="width:' + size + 'px;height:' + size + 'px">' +
        '<svg width="' + size + '" height="' + size + '">' +
          '<circle class="ring__track" cx="' + size/2 + '" cy="' + size/2 + '" r="' + r + '"/>' +
          '<circle class="ring__value" cx="' + size/2 + '" cy="' + size/2 + '" r="' + r + '" ' +
                  'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/>' +
        '</svg>' +
        '<span class="ring__label"><b>' + esc(label) + '</b>' +
          (sub ? '<span>' + esc(sub) + '</span>' : '') +
        '</span>' +
      '</div>';
  }

  /** Barra simple. pct 0–100. */
  function bar(pct, variante) {
    const v = variante ? ' bar__fill--' + variante : '';
    return '<div class="bar"><div class="bar__fill' + v + '" style="width:' +
           Math.max(0, Math.min(100, pct || 0)) + '%"></div></div>';
  }

  /** Lista con icono por elemento. */
  function ilist(items, iconName, variante) {
    if (!tiene(items)) return '';
    return '<ul class="ilist' + (variante ? ' ilist--' + variante : '') + '">' +
      items.map(function (t) {
        return '<li>' + icon(iconName) + '<span>' + txt(t) + '</span></li>';
      }).join('') +
    '</ul>';
  }

  /** Escala 0–10 pulsable. name identifica el grupo; value el valor activo. */
  function escala(name, value, etiquetaMin, etiquetaMax) {
    let dots = '';
    for (let i = 0; i <= 10; i++) {
      const z = zona(i);
      dots += '<button type="button" class="scale__dot' + (value === i ? ' is-on' : '') + '" ' +
              'data-scale="' + esc(name) + '" data-value="' + i + '" data-zone="' + z + '" ' +
              'aria-pressed="' + (value === i) + '">' + i + '</button>';
    }
    return '<div class="scale" data-scale-group="' + esc(name) + '">' +
             '<div class="scale__dots">' + dots + '</div>' +
             '<div class="scale__legend"><span>' + esc(etiquetaMin) + '</span>' +
               '<span>' + esc(etiquetaMax) + '</span></div>' +
           '</div>';
  }

  /* --------------------------- Media del ejercicio --------------------- */

  /** Extrae el id de un vídeo de YouTube de cualquiera de sus formatos de URL. */
  function idYoutube(url) {
    const m = String(url).match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
    );
    return m ? m[1] : null;
  }

  /**
   * Imagen, vídeo o marcador de hueco de un ejercicio.
   * @param {Object} e        ejercicio
   * @param {Object} [opts]   { ratio: '16/10', ocultarSiVacio: false }
   */
  function media(e, opts) {
    const o    = opts || {};
    const m    = (e && e.media) || {};
    const alt  = esc(m.alt || (e && e.nombre) || '');
    const est   = o.ratio ? ' style="aspect-ratio:' + o.ratio + '"' : '';

    if (m.video) {
      const yt = idYoutube(m.video);
      if (yt) {
        return '<div class="media"' + est + '><iframe src="https://www.youtube-nocookie.com/embed/' +
               esc(yt) + '" title="' + alt + '" loading="lazy" allowfullscreen ' +
               'allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"></iframe></div>';
      }
      return '<div class="media"' + est + '><video src="' + esc(m.video) +
             '" controls playsinline preload="metadata"' +
             (m.imagen ? ' poster="' + esc(m.imagen) + '"' : '') + '></video></div>';
    }

    if (m.imagen) {
      return '<div class="media"' + est + '><img src="' + esc(m.imagen) + '" alt="' + alt + '"></div>';
    }

    if (o.ocultarSiVacio) return '';

    return '<div class="media"' + est + '><div class="media__empty">' + icon('image') +
             '<span>Sin imagen ni vídeo</span>' +
             '<span class="xsmall">Añade la ruta en <code>media.imagen</code> o <code>media.video</code></span>' +
           '</div></div>';
  }

  /** Estado vacío reutilizable. */
  function vacio(iconName, titulo, texto, accionHtml) {
    return '<div class="empty">' + icon(iconName) +
           '<h3>' + esc(titulo) + '</h3>' +
           '<p>' + esc(texto) + '</p>' +
           (accionHtml || '') + '</div>';
  }

  /* --------------------------- Aviso flotante -------------------------- */

  let toastTimer = null;

  function toast(mensaje, iconName) {
    const t = qs('#toast');
    if (!t) return;
    t.innerHTML = icon(iconName || 'check-circle') + '<span>' + esc(mensaje) + '</span>';
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
  }

  /* --------------------------- Sonido del temporizador ----------------- */

  let audioCtx = null;

  /** Pitido corto sin archivos de audio (WebAudio). */
  function beep(freq, ms) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const osc  = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq || 880;
      gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (ms || 160) / 1000);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (ms || 160) / 1000 + 0.02);
    } catch (e) { /* el audio es opcional */ }
  }

  function vibrar(ms) {
    if (navigator.vibrate) { try { navigator.vibrate(ms || 60); } catch (e) {} }
  }

  /* --------------------------- API ------------------------------------- */
  return {
    qs: qs, qsa: qsa, esc: esc, icon: icon,
    esPlantilla: esPlantilla, txt: txt, tiene: tiene,
    prog: prog, meta: meta, fases: fases, fase: fase,
    ejercicio: ejercicio, categoria: categoria,
    ejerciciosDeFase: ejerciciosDeFase,
    primeraFaseUtil: primeraFaseUtil,
    totalEjerciciosAsignados: totalEjerciciosAsignados,
    dosisResumen: dosisResumen,
    fmtSeg: fmtSeg, fmtMin: fmtMin,
    fmtFechaCorta: fmtFechaCorta, fmtFechaLarga: fmtFechaLarga, fmtHora: fmtHora,
    diasDeCalendario: diasDeCalendario,
    zona: zona, decimal: decimal,
    ring: ring, bar: bar, ilist: ilist, escala: escala, vacio: vacio,
    media: media, idYoutube: idYoutube,
    toast: toast, beep: beep, vibrar: vibrar
  };
})();
