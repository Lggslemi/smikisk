/* Smikisk - País + pedido por WhatsApp
   - Recuerda el país elegido (Colombia / España) en el navegador.
   - Guarda las prendas elegidas (localStorage), arma el mensaje y abre WhatsApp.
   No hay servidor: los datos personales NO se guardan, solo viajan en el mensaje
   cuando la persona pulsa "Finalizar". */
(function () {
  'use strict';

  /* ===== Ajustes del negocio (cambiar aquí) ===== */
  var NUMEROS = {
    co: '573000000000',   // <- WhatsApp real de Colombia (con 57 delante)
    es: '34600000000'     // <- WhatsApp real de España (con 34 delante)
  };
  var NOMBRE_PAIS = { co: 'Colombia', es: 'España' };
  var CIUDAD_CONTRA_ENTREGA = 'cartagena';  // contra entrega solo en esta ciudad (Colombia)
  // Función AWS Lambda que devuelve la confirmación de compra (solo recibe país y nº de prendas)
  var URL_CONFIRMACION = 'https://jwjuup7qyey2deyugthvnmbbia0laxkb.lambda-url.us-east-1.on.aws/';
  /* ============================================== */

  var CLAVE = 'smikisk_pedido_v2';
  var CLAVE_PAIS = 'smikisk_pais';
  var DIAS = 7;                     // el pedido caduca solo a los 7 días
  var MAX_CANT = 9;

  /* ---------- almacenamiento ---------- */
  function almacenOk() {
    try { var k = '__smk'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  }
  if (!almacenOk()) { return; }     // sin almacenamiento: todo funciona como antes (WhatsApp directo)

  function vacio() { return { items: [], ts: Date.now(), enviado: false }; }
  function leer() {
    try {
      var d = JSON.parse(localStorage.getItem(CLAVE));
      if (!d || !d.items) { return vacio(); }
      if (Date.now() - d.ts > DIAS * 864e5) { localStorage.removeItem(CLAVE); return vacio(); }
      return d;
    } catch (e) { return vacio(); }
  }
  function guardar(d) {
    d.ts = Date.now();
    try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* nada */ }
  }
  function cantidad(d) { return d.items.reduce(function (a, i) { return a + i.cant; }, 0); }

  /* ---------- utilidades ---------- */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tallaTxt(t) { return t === 'Por confirmar' ? 'por confirmar' : t; }
  function sinTildes(t) { return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  /* ---------- país ---------- */
  function pais() { return document.documentElement.getAttribute('data-pais') === 'es' ? 'es' : 'co'; }
  var alCambiarPais = [];
  function fijarPais(p) {
    p = p === 'es' ? 'es' : 'co';
    try { localStorage.setItem(CLAVE_PAIS, p); } catch (e) { /* nada */ }
    document.documentElement.setAttribute('data-pais', p);
    document.documentElement.classList.remove('sin-pais');
    actualizarEnlacesWa();
    alCambiarPais.forEach(function (fn) { fn(); });
  }
  function actualizarEnlacesWa() {
    $$('a[data-wa]').forEach(function (a) { a.href = 'https://wa.me/' + NUMEROS[pais()]; });
  }

  function dinero(n) {
    if (pais() === 'es') { return String(n).replace('.', ',') + ' €'; }
    return '$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function precioDe(it) {
    var p = it.precio || {};
    return pais() === 'es' ? (p.es || 0) : (p.co || 0);
  }
  function total(d) { return d.items.reduce(function (a, i) { return a + precioDe(i) * i.cant; }, 0); }

  function iniciarPais() {
    actualizarEnlacesWa();

    /* botones de elegir país (bienvenida, selector del header, aviso) */
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pais]');
      if (b && b.tagName === 'BUTTON') {
        fijarPais(b.getAttribute('data-pais'));
        var det = b.closest('details'); if (det) { det.removeAttribute('open'); }
        return;
      }
      var ok = ev.target.closest('[data-pais-ok]');
      if (ok) { fijarPais(pais()); return; }
      /* cerrar el selector al tocar fuera */
      $$('details.pais-sel[open]').forEach(function (d) { if (!d.contains(ev.target)) { d.removeAttribute('open'); } });
    });

    /* pantalla de bienvenida: el foco empieza en el primer botón */
    var bien = $('#bienvenida');
    if (bien && document.documentElement.classList.contains('sin-pais')) {
      var primero = $('.bienvenida__btn', bien);
      if (primero) { primero.focus(); }
    }
  }

  /* ---------- pedido (almacén) ---------- */
  function agregar(prod, talla) {
    var d = leer();
    d.enviado = false;
    var existente = d.items.filter(function (i) { return i.slug === prod.slug && i.talla === talla; })[0];
    if (existente) { existente.cant = Math.min(MAX_CANT, existente.cant + 1); }
    else {
      d.items.push({
        slug: prod.slug, nombre: prod.nombre, precio: prod.precio, img: prod.img,
        tallas: prod.tallas, talla: talla, cant: 1
      });
    }
    guardar(d);
    return d;
  }
  function leerPrecio(el) {
    return {
      co: parseInt(el.getAttribute('data-precio'), 10) || 0,
      es: parseFloat(el.getAttribute('data-precio-es')) || 0
    };
  }

  /* ---------- enlace "Mi pedido (n)" en el header ---------- */
  function pintarChip() {
    var n = cantidad(leer());
    $$('.header__pedido').forEach(function (a) {
      a.hidden = n === 0;
      var c = $('.header__pedido-n', a);
      if (c) { c.textContent = n; }
    });
  }

  /* ---------- páginas de producto: botón Comprar / Agregar ---------- */
  function iniciarProducto() {
    var forms = $$('form.resumen[data-slug]');
    if (!forms.length) { return; }
    var hay = cantidad(leer()) > 0;
    forms.forEach(function (f) {
      var btn = $('.boton-comprar', f);
      if (btn) { btn.textContent = hay ? 'Agregar al pedido' : 'Comprar'; }
      if (hay && !$('.aviso-pedido', f)) {
        var n = cantidad(leer());
        var p = document.createElement('p');
        p.className = 'aviso-pedido';
        p.innerHTML = 'Ya tienes <strong>' + n + (n === 1 ? ' prenda' : ' prendas') + '</strong> en tu pedido. ' +
          'Verifica que sean las que quieres: <a href="pedido.html">ver mi pedido</a>.';
        var caja = $('.compra', f);
        if (caja && caja.parentNode) { caja.parentNode.insertBefore(p, caja.nextSibling); }
      }
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var radio = $('.tallas input:checked', f);
        var talla = 'Por confirmar';
        if (f.getAttribute('data-tallas')) {
          if (!radio) { return; }
          var lab = $('label[for="' + radio.id + '"]', f);
          talla = lab ? lab.textContent.trim() : radio.value;
        }
        agregar({
          slug: f.getAttribute('data-slug'),
          nombre: f.getAttribute('data-nombre'),
          precio: leerPrecio(f),
          img: f.getAttribute('data-img'),
          tallas: (f.getAttribute('data-tallas') || '').split(',').filter(Boolean)
        }, talla);
        window.location.href = 'pedido.html';
      });
    });
  }

  /* ---------- confirmación de compra (AWS Lambda) ---------- */
  var graciasListo = false;
  function confirmar(prendas, p) {
    var caja = $('#gracias');
    if (!caja) { return; }
    var txt = $('#gracias-texto'), ref = $('#gracias-ref'), refCaja = $('#gracias-ref-caja');
    graciasListo = true;
    caja.hidden = false;
    refCaja.hidden = true;
    txt.textContent = 'Un momento, estamos confirmando tu pedido…';
    var final = function (t, r) { txt.textContent = t; if (r) { ref.textContent = r; refCaja.hidden = false; } };
    var respaldo = '¡Gracias por tu compra en Smikisk! Te escribiremos por WhatsApp para confirmar tu pedido.';
    try {
      fetch(URL_CONFIRMACION, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pais: p, prendas: prendas })
      }).then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok) { final(j.mensaje, j.referencia); } else { final(respaldo); } })
        .catch(function () { final(respaldo); });
    } catch (e) { final(respaldo); }
  }

  /* ---------- página del pedido ---------- */
  function iniciarPedido() {
    var cont = $('#pedido-lineas');
    if (!cont) { return; }
    var vacioMsg = $('#pedido-vacio');
    var main = $('#pedido');
    var totalEl = $('#pedido-total');
    var cantEl = $('#pedido-cantidad');
    var aviso = $('#aviso-enviado');
    var form = $('#form-pedido');
    var err = $('#pedido-error');
    var ciudad = form.elements.ciudad;
    var ce = $('#pago-ce'), an = $('#pago-an'), nota = $('#pago-nota');

    /* ---- reglas de pago por país / ciudad ---- */
    function reglasPago() {
      if (pais() === 'es') {
        ce.disabled = true; an.checked = true;
        nota.textContent = 'Al confirmar tu pedido por WhatsApp te indicamos cómo pagar y el costo del envío a España.';
        return;
      }
      var esCE = sinTildes(ciudad.value).indexOf(CIUDAD_CONTRA_ENTREGA) !== -1;
      ce.disabled = !esCE;
      if (!esCE && ce.checked) { an.checked = true; }
      nota.textContent = esCE
        ? 'En Cartagena puedes pagar contra entrega o de forma anticipada.'
        : 'El pago contra entrega es solo para Cartagena. En el resto del país el pago es anticipado y te enviamos las opciones por WhatsApp.';
    }
    ciudad.addEventListener('input', reglasPago);

    function pintar(resaltar) {
      var d = leer();
      var sinItems = d.items.length === 0;
      main.setAttribute('data-estado', sinItems ? 'vacio' : 'con-items');
      vacioMsg.hidden = !sinItems;
      aviso.hidden = !(d.enviado && !sinItems);
      var gr = $('#gracias'); if (gr) { gr.hidden = !(d.enviado && !sinItems && graciasListo); }

      cont.innerHTML = d.items.map(function (it, idx) {
        var sel;
        if (it.tallas && it.tallas.length > 1) {
          sel = '<label class="linea__talla">Talla <select data-i="' + idx + '" class="js-talla">' +
            it.tallas.map(function (t) {
              return '<option' + (t === it.talla ? ' selected' : '') + '>' + esc(t) + '</option>';
            }).join('') + '</select></label>';
        } else {
          sel = '<span class="linea__talla">Talla ' + esc(tallaTxt(it.talla)) + '</span>';
        }
        return '<article class="linea' + (resaltar === idx ? ' linea--nueva' : '') + '">' +
          '<a class="linea__img" href="producto.html#p-' + esc(it.slug) + '"><img src="' + esc(it.img) + '" alt="' + esc(it.nombre) + '"></a>' +
          '<div class="linea__info">' +
            '<a class="linea__nombre" href="producto.html#p-' + esc(it.slug) + '">' + esc(it.nombre) + '</a>' +
            sel +
            '<p class="linea__precio">' + dinero(precioDe(it)) + '</p>' +
          '</div>' +
          '<div class="linea__cant" aria-label="Cantidad">' +
            '<button type="button" class="js-menos" data-i="' + idx + '" aria-label="Quitar una unidad">&minus;</button>' +
            '<span>' + it.cant + '</span>' +
            '<button type="button" class="js-mas" data-i="' + idx + '" aria-label="Agregar una unidad">+</button>' +
          '</div>' +
          '<button type="button" class="linea__quitar js-quitar" data-i="' + idx + '" aria-label="Quitar ' + esc(it.nombre) + ' del pedido">&times;</button>' +
        '</article>';
      }).join('');

      totalEl.textContent = dinero(total(d));
      cantEl.textContent = cantidad(d) + (cantidad(d) === 1 ? ' prenda' : ' prendas');
      $('#vaciar-confirmar').hidden = true;
      $('#vaciar-abrir').hidden = sinItems;
      reglasPago();
      pintarChip();
    }
    alCambiarPais.push(function () { pintar(); });

    /* acciones sobre las líneas */
    cont.addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) { return; }
      var d = leer(), i = parseInt(b.getAttribute('data-i'), 10), it = d.items[i];
      if (!it) { return; }
      if (b.classList.contains('js-mas')) { it.cant = Math.min(MAX_CANT, it.cant + 1); }
      else if (b.classList.contains('js-menos')) { it.cant = Math.max(1, it.cant - 1); }
      else if (b.classList.contains('js-quitar')) { d.items.splice(i, 1); }
      d.enviado = false;
      guardar(d); pintar();
    });
    cont.addEventListener('change', function (ev) {
      var s = ev.target.closest('.js-talla');
      if (!s) { return; }
      var d = leer(), i = parseInt(s.getAttribute('data-i'), 10), it = d.items[i];
      if (!it) { return; }
      it.talla = s.value;
      var otro = d.items.filter(function (x, k) { return k !== i && x.slug === it.slug && x.talla === it.talla; })[0];
      if (otro) { otro.cant = Math.min(MAX_CANT, otro.cant + it.cant); d.items.splice(i, 1); }
      guardar(d); pintar();
    });

    /* vaciar con confirmación */
    $('#vaciar-abrir').addEventListener('click', function () {
      $('#vaciar-abrir').hidden = true; $('#vaciar-confirmar').hidden = false;
    });
    $('#vaciar-no').addEventListener('click', function () {
      $('#vaciar-abrir').hidden = false; $('#vaciar-confirmar').hidden = true;
    });
    $('#vaciar-si').addEventListener('click', function () { guardar(vacio()); pintar(); });

    /* aviso "¿Ya enviaste tu pedido?" */
    $('#nuevo-pedido').addEventListener('click', function () { guardar(vacio()); pintar(); });
    $('#reintentar').addEventListener('click', function () {
      var d = leer(); d.enviado = false; guardar(d); pintar();
    });

    /* agregar más productos */
    $$('.mas__item').forEach(function (card) {
      var btn = $('.mas__add', card);
      var tallas = (card.getAttribute('data-tallas') || '').split(',').filter(Boolean);
      function estado() { btn.disabled = tallas.length > 0 && !$('input:checked', card); }
      estado();
      card.addEventListener('change', estado);
      btn.addEventListener('click', function () {
        var r = $('input:checked', card);
        var talla = 'Por confirmar';
        if (tallas.length) {
          if (!r) { return; }
          talla = r.value;
        }
        var d = agregar({
          slug: card.getAttribute('data-slug'),
          nombre: card.getAttribute('data-nombre'),
          precio: leerPrecio(card),
          img: card.getAttribute('data-img'),
          tallas: tallas
        }, talla);
        var idx = -1;
        d.items.forEach(function (x, k) { if (x.slug === card.getAttribute('data-slug') && x.talla === talla) { idx = k; } });
        pintar(idx);
        var txt = btn.textContent;
        btn.textContent = 'Agregado ✓';
        setTimeout(function () { btn.textContent = txt; }, 1400);
        var linea = $$('.linea', cont)[idx];
        if (linea && linea.scrollIntoView) { linea.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      });
    });

    /* finalizar: arma el mensaje y abre WhatsApp */
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var d = leer();
      err.hidden = true;
      if (!d.items.length) {
        err.textContent = 'Tu pedido está vacío. Agrega al menos una prenda.';
        err.hidden = false; return;
      }
      reglasPago();
      var p = pais();
      var v = function (n) { return form.elements[n] ? form.elements[n].value.trim() : ''; };
      var pagoEl = $('input[name="pago"]:checked', form);
      if (!pagoEl) { an.checked = true; pagoEl = an; }
      var lineas = d.items.map(function (i) {
        return i.cant + ' × ' + i.nombre + ' – talla ' + tallaTxt(i.talla) + ' – ' + dinero(precioDe(i) * i.cant);
      });
      var msg = 'Hola Smikisk, quiero hacer este pedido (' + NOMBRE_PAIS[p] + '):\n\n' +
        lineas.join('\n') + '\n\n' +
        'Total estimado: ' + dinero(total(d)) + ' (sin envío)\n\n' +
        'Datos de entrega:\n' +
        'País: ' + NOMBRE_PAIS[p] + '\n' +
        'Nombre: ' + v('nombre') + '\n' +
        'Teléfono: ' + v('telefono') + '\n' +
        'Ciudad' + (p === 'es' ? ' y provincia' : '') + ': ' + v('ciudad') + '\n' +
        (p === 'es' && v('cp') ? 'Código postal: ' + v('cp') + '\n' : '') +
        'Dirección: ' + v('direccion') + '\n' +
        (v('notas') ? 'Notas: ' + v('notas') + '\n' : '') +
        'Medio de pago: ' + pagoEl.value + '\n\n' +
        'Quedo pendiente de la confirmación de disponibilidad. ¡Gracias!';
      d.enviado = true; guardar(d);
      var url = 'https://wa.me/' + NUMEROS[p] + '?text=' + encodeURIComponent(msg);
      var w = window.open(url, '_blank', 'noopener');
      if (!w) { window.location.href = url; }
      pintar();
      confirmar(cantidad(d), p);
    });

    pintar();
  }

  function listo() { iniciarPais(); pintarChip(); iniciarProducto(); iniciarPedido(); }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', listo); }
  else { listo(); }
})();
