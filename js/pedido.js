/* Smikisk - Pedido por WhatsApp
   Guarda las prendas elegidas en el navegador (localStorage), arma el mensaje
   y abre WhatsApp. No hay servidor: los datos personales NO se guardan,
   solo viajan en el mensaje cuando la persona pulsa "Finalizar". */
(function () {
  'use strict';

  var NUMERO = '573000000000';      // <- cambiar por el WhatsApp real (con 57 delante)
  var CLAVE = 'smikisk_pedido_v1';
  var DIAS = 7;                     // el pedido caduca solo a los 7 días
  var MAX_CANT = 9;

  /* ---------- almacenamiento ---------- */
  function almacenOk() {
    try { var k = '__smk'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  }
  if (!almacenOk()) { return; }     // sin almacenamiento: los botones funcionan como antes (WhatsApp directo)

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
  function total(d) { return d.items.reduce(function (a, i) { return a + i.precio * i.cant; }, 0); }

  /* ---------- utilidades ---------- */
  function dinero(n) { return '$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function tallaTxt(t) { return t === 'Por confirmar' ? 'por confirmar' : t; }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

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
          precio: parseInt(f.getAttribute('data-precio'), 10),
          img: f.getAttribute('data-img'),
          tallas: (f.getAttribute('data-tallas') || '').split(',').filter(Boolean)
        }, talla);
        window.location.href = 'pedido.html';
      });
    });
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

    function pintar(resaltar) {
      var d = leer();
      var vacio = d.items.length === 0;
      main.setAttribute('data-estado', vacio ? 'vacio' : 'con-items');
      vacioMsg.hidden = !vacio;
      aviso.hidden = !(d.enviado && !vacio);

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
            '<p class="linea__precio">' + dinero(it.precio) + '</p>' +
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
      $('#vaciar-abrir').hidden = vacio;
      pintarChip();
    }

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
    $('#vaciar-si').addEventListener('click', function () {
      guardar(vacio()); pintar();
    });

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
          precio: parseInt(card.getAttribute('data-precio'), 10),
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
      var v = function (n) { return form.elements[n].value.trim(); };
      var pago = $('input[name="pago"]:checked', form).value;
      var lineas = d.items.map(function (i) {
        return i.cant + ' × ' + i.nombre + ' – talla ' + tallaTxt(i.talla) + ' – ' + dinero(i.precio * i.cant);
      });
      var msg = 'Hola Smikisk, quiero hacer este pedido:\n\n' +
        lineas.join('\n') + '\n\n' +
        'Total estimado: ' + dinero(total(d)) + ' (sin envío)\n\n' +
        'Datos de entrega:\n' +
        'Nombre: ' + v('nombre') + '\n' +
        'Teléfono: ' + v('telefono') + '\n' +
        'Ciudad: ' + v('ciudad') + '\n' +
        'Dirección: ' + v('direccion') + '\n' +
        (v('notas') ? 'Notas: ' + v('notas') + '\n' : '') +
        'Medio de pago: ' + pago + '\n\n' +
        'Quedo pendiente de la confirmación de disponibilidad. ¡Gracias!';
      d.enviado = true; guardar(d);
      var url = 'https://wa.me/' + NUMERO + '?text=' + encodeURIComponent(msg);
      var w = window.open(url, '_blank', 'noopener');
      if (!w) { window.location.href = url; }
      pintar();
    });

    pintar();
  }

  function listo() { pintarChip(); iniciarProducto(); iniciarPedido(); }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', listo); }
  else { listo(); }
})();
