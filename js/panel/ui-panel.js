/* ===========================================================================
   panel/ui-panel.js — piezas de interfaz propias del panel
   Se apoya en UI (compartido con la app del paciente) y añade lo suyo.
   =========================================================================== */

window.PUI = (function () {

  const esc  = UI.esc;
  const icon = UI.icon;

  /* --------------------------- Formularios ------------------------------ */

  function campo(opts) {
    const o = opts || {};
    const id = o.id || ('c' + Math.random().toString(36).slice(2, 8));
    const etiqueta = o.label ? '<label for="' + id + '">' + esc(o.label) + '</label>' : '';
    const ayuda = o.ayuda ? '<span class="campo__ayuda">' + esc(o.ayuda) + '</span>' : '';

    let control;
    if (o.tipo === 'textarea') {
      control = '<textarea id="' + id + '" ' + (o.attrs || '') +
                ' placeholder="' + esc(o.placeholder || '') + '"' +
                (o.rows ? ' rows="' + o.rows + '"' : '') + '>' +
                esc(o.valor || '') + '</textarea>';
    } else if (o.tipo === 'select') {
      control = '<select id="' + id + '" ' + (o.attrs || '') + '>' +
        (o.opciones || []).map(function (op) {
          return '<option value="' + esc(op.valor) + '"' +
                 (String(op.valor) === String(o.valor) ? ' selected' : '') + '>' +
                 esc(op.texto) + '</option>';
        }).join('') + '</select>';
    } else {
      control = '<input id="' + id + '" type="' + (o.tipo || 'text') + '" ' +
                (o.attrs || '') +
                ' value="' + esc(o.valor === null || o.valor === undefined ? '' : o.valor) + '"' +
                ' placeholder="' + esc(o.placeholder || '') + '">';
    }

    return '<div class="campo">' + etiqueta + control + ayuda + '</div>';
  }

  /* --------------------------- Interruptor ------------------------------ */

  function interruptor(clave, encendido, nombre, nota) {
    return '' +
      '<div class="visib__fila">' +
        '<div class="visib__texto">' +
          '<div class="visib__nombre">' + esc(nombre) + '</div>' +
          (nota ? '<div class="visib__nota">' + esc(nota) + '</div>' : '') +
        '</div>' +
        '<button class="interruptor' + (encendido ? ' is-on' : '') + '" ' +
          'data-visib="' + esc(clave) + '" role="switch" ' +
          'aria-checked="' + !!encendido + '" ' +
          'aria-label="' + esc(nombre) + '"></button>' +
      '</div>';
  }

  /* --------------------------- Curva de dolor --------------------------- */

  /** Barras de EVA. `valores` va de la sesión más antigua a la más reciente. */
  function curva(valores) {
    if (!valores || valores.length < 2) {
      return '<div class="curva curva--vacia">Aún sin datos suficientes</div>';
    }
    return '<div class="curva">' + valores.map(function (v) {
      const alto = Math.max(6, (v / 10) * 100);
      return '<span class="curva__barra" data-z="' + UI.zona(v) + '" ' +
             'style="height:' + alto + '%" title="EVA ' + v + '"></span>';
    }).join('') + '</div>';
  }

  /* --------------------------- Fechas ----------------------------------- */

  function haceCuanto(iso) {
    // «nada recibido» y no «nunca»: el panel solo sabe de lo que ha llegado,
    // no de lo que el paciente haya hecho. Ver REGLAS en js/panel/datos.js.
    if (!iso) return 'nada recibido';
    // Días de calendario, no bloques de 24 horas: ver UI.diasDeCalendario().
    const dias = UI.diasDeCalendario(iso);
    if (dias <= 0) return 'hoy';
    if (dias === 1) return 'ayer';
    if (dias < 7) return 'hace ' + dias + ' días';
    if (dias < 30) {
      const sem = Math.floor(dias / 7);
      return 'hace ' + sem + (sem === 1 ? ' semana' : ' semanas');
    }
    const meses = Math.floor(dias / 30);
    return 'hace ' + meses + (meses === 1 ? ' mes' : ' meses');
  }

  function fechaLarga(iso) {
    return new Date(iso).toLocaleDateString('es-ES',
      { weekday: 'long', day: 'numeric', month: 'long' });
  }

  /* --------------------------- Modal ------------------------------------ */

  let alCerrar = null;

  /**
   * Abre un modal.
   * @param {Object} o { titulo, cuerpo, pie, onCerrar }
   */
  function modal(o) {
    cerrarModal();

    const fondo = document.createElement('div');
    fondo.className = 'modal-fondo';
    fondo.id = 'modal-fondo';
    fondo.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
        '<div class="modal__cab">' +
          '<h2>' + esc(o.titulo || '') + '</h2>' +
          '<button class="icon-btn" data-cerrar aria-label="Cerrar">' +
            icon('x') + '</button>' +
        '</div>' +
        '<div class="modal__cuerpo">' + (o.cuerpo || '') + '</div>' +
        (o.pie ? '<div class="modal__pie">' + o.pie + '</div>' : '') +
      '</div>';

    document.body.appendChild(fondo);
    alCerrar = o.onCerrar || null;

    fondo.addEventListener('click', function (ev) {
      if (ev.target === fondo || ev.target.closest('[data-cerrar]')) cerrarModal();
    });
    document.addEventListener('keydown', escape);

    const primero = fondo.querySelector('input, textarea, select, button:not([data-cerrar])');
    if (primero) setTimeout(function () { primero.focus(); }, 60);

    return fondo;
  }

  function escape(ev) { if (ev.key === 'Escape') cerrarModal(); }

  function cerrarModal() {
    const f = document.getElementById('modal-fondo');
    if (f) f.remove();
    document.removeEventListener('keydown', escape);
    if (alCerrar) { const fn = alCerrar; alCerrar = null; fn(); }
  }

  /* --------------------------- Estados ---------------------------------- */

  function cargando(texto) {
    return '<div class="cargando">' + icon('rotate') +
           '<p>' + esc(texto || 'Cargando…') + '</p></div>';
  }

  function error(mensaje, accionHtml) {
    return '<div class="empty">' + icon('alert') +
      '<h3>Algo no ha ido bien</h3>' +
      '<p>' + esc(mensaje) + '</p>' +
      (accionHtml || '') + '</div>';
  }

  /* --------------------------- Copiar al portapapeles ------------------- */

  function copiar(texto, mensajeOk) {
    const ok = function () { UI.toast(mensajeOk || 'Copiado'); };
    const mal = function () { UI.toast('No se ha podido copiar', 'alert'); };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(ok).catch(function () {
        respaldo(texto) ? ok() : mal();
      });
    } else {
      respaldo(texto) ? ok() : mal();
    }
  }

  function respaldo(texto) {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let r = false;
    try { r = document.execCommand('copy'); } catch (e) { r = false; }
    document.body.removeChild(ta);
    return r;
  }

  /* --------------------------- Enlace del paciente ---------------------- */

  function enlaceDe(codigo) {
    const base = location.href.replace(/panel\.html.*$/, '').replace(/#.*$/, '');
    return base + 'index.html#/p/' + codigo;
  }

  return {
    campo: campo,
    interruptor: interruptor,
    curva: curva,
    haceCuanto: haceCuanto,
    fechaLarga: fechaLarga,
    modal: modal,
    cerrarModal: cerrarModal,
    cargando: cargando,
    error: error,
    copiar: copiar,
    enlaceDe: enlaceDe
  };
})();
