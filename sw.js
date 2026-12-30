/* Deixa o app abrir sem internet. */
var CAIXA = 'camping-v3', ARQUIVOS = ["index.html", "dono.html", "config.js", "regras.js", "app.js", "estilo.css", "index.webmanifest", "dono.webmanifest", "icone-192.png", "icone-512.png"];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CAIXA).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('camping-') === 0 && n !== CAIXA; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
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
