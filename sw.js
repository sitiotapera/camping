/* Deixa o app abrir sem internet e mostra os avisos. */
importScripts('config.js');
var CAIXA = 'camping-v7', ARQUIVOS = ["index.html", "dono.html", "config.js", "regras.js", "app.js", "estilo.css", "index.webmanifest", "dono.webmanifest", "icone-192.png", "icone-512.png", "logo.png"];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CAIXA).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('camping-') === 0 && n !== CAIXA; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('push', function (e) {
  var padrao = 'Há novidade nas reservas. Toque para ver.';
  var texto = Promise.race([fetch(ENDERECO_SERVIDOR, { method: 'POST', body: '{"acao":"aviso"}', headers: { 'Content-Type': 'text/plain;charset=utf-8' } }).then(function (r) { return r.json(); }).then(function (r) { return r.texto || padrao; }), new Promise(function (ok) { setTimeout(function () { ok(padrao); }, 6000); })]).catch(function () { return padrao; });
  e.waitUntil(texto.then(function (t) { return self.registration.showNotification('Sítio Tapera', { body: t, icon: 'icone-192.png', tag: 'reserva', renotify: true, vibrate: [200, 100, 200] }); }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close(); var url = new URL('dono.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) if (l[i].url.split('#')[0] === url) return l[i].focus();
    return self.clients.openWindow(url);
  }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/$/.test(u.pathname)) u.pathname += 'index.html'; u.search = ''; u.hash = '';
  e.respondWith(caches.open(CAIXA).then(function (c) {
    return c.match(u.href).then(function (guardado) {
      var rede = fetch(e.request, { cache: 'no-cache' }).then(function (r) { if (r.ok) c.put(u.href, r.clone()); return r; });
      if (!guardado) return rede;
      rede.catch(function () {});
      return Promise.race([rede, new Promise(function (ok) { setTimeout(function () { ok(guardado); }, 2500); })]).catch(function () { return guardado; });
    });
  }));
});
