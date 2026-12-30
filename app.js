/* APP DO CAMPING: telas do cliente e do dono. Guarda tudo no celular e envia quando há internet. */
function iniciarApp(perfil, API) {
  var raiz = document.getElementById('app'), DONO = perfil === 'dono', DEMO = !API, CH = 'camping:' + perfil + (DEMO ? ':demo' : '');
  var S = { base: { reservas: {}, config: Object.assign({}, CONFIG_PADRAO) }, fila: [], ids: [], token: '', ultimo: 0, backup: '', provisoria: false, avisos: false };
  try { Object.assign(S, JSON.parse(localStorage.getItem(CH) || '{}')); } catch (e) {}
  var aba = 'reservas', periodo = 'mes', online = true, ocupado = false, denovo = false, parado = false, relogio, dlg = null, ultimaTela = '';

  function salvar() { try { localStorage.setItem(CH, JSON.stringify(S)); return true; } catch (e) { avisar('A memória deste celular está cheia ou bloqueada. O lançamento pode se perder.'); return false; } }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function br(s) { return s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; }
  function rs(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function pl(n, um, mais) { return n + ' ' + (n === 1 ? um : mais); }
  function novoId() { var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function pessoas(r) { return [r.adultos ? pl(r.adultos, 'adulto', 'adultos') : '', r.criancas ? pl(r.criancas, 'criança', 'crianças') : ''].filter(Boolean).join(' e '); }
  function $(s) { return (dlg || raiz).querySelector(s); }
  function avisar(m) { document.querySelectorAll('.toque').forEach(function (x) { x.remove(); }); var d = document.createElement('div'); d.className = 'toque'; d.setAttribute('role', 'status'); d.textContent = m; (dlg || document.body).appendChild(d); setTimeout(function () { d.remove(); }, 5000); }

  /* ---------- estado e fila offline ---------- */
  function visao() {
    var v = JSON.parse(JSON.stringify({ reservas: S.base.reservas, config: S.base.config }));
    S.fila.forEach(function (op) { try { aplicarOp(v, op, perfil, hoje()); } catch (e) { if (!e.regra) throw e; } });
    return v;
  }
  function lancar(tipo, id, dados) {
    var op = { id: novoId(), tipo: tipo, reserva: id, dados: dados || {}, data: hoje() };
    aplicarOp(visao(), op, perfil, hoje());
    if (tipo === 'criar' && !DONO) S.ids.push(id);
    S.fila.push(op); salvar(); tela(); sincronizar();
  }
  function pedir(corpo) {
    if (DEMO) return new Promise(function (ok) { setTimeout(function () { ok(servidorDemo(corpo)); }, 150); });
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 30000);
    return fetch(API, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: c.signal })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).finally(function () { clearTimeout(t); });
  }
  function sincronizar() {
    if (parado) return Promise.resolve();
    if (ocupado) { denovo = true; return Promise.resolve(); }
    if (DONO && !S.token && !DEMO) return Promise.resolve();
    ocupado = true; denovo = false;
    var env = S.fila.slice(0, 50), corpo = { acao: perfil, ops: env };
    if (DONO) corpo.token = S.token; else corpo.ids = S.ids.slice(-30);
    return pedir(corpo).then(function (r) {
      if (parado) return;
      online = true;
      if (!r.ok) {
        if (r.cod === 'TOKEN') { S.token = ''; salvar(); fechar(); }
        else { online = false; }
        return;
      }
      var foram = {}, erros = [];
      r.resultados.forEach(function (x) { foram[x.id] = 1; if (!x.ok) erros.push(x.erro); });
      S.fila = S.fila.filter(function (o) { return !foram[o.id]; });
      S.base = { reservas: r.reservas, config: Object.assign({}, S.base.config, r.config) }; S.ultimo = Date.now();
      if (DONO) { S.backup = r.backup; S.provisoria = !!r.provisoria; }
      salvar();
      if (erros.length) avisar('Um lançamento não foi aceito: ' + erros[0]);
      if (S.fila.length) denovo = true;
    }).catch(function () { online = false; }).then(function () {
      ocupado = false; if (parado) return; tela();
      if (denovo && online) sincronizar();
    });
  }

  /* ---------- servidor de demonstração (só neste navegador) ---------- */
  function servidorDemo(q) {
    var b, h = hoje();
    try { b = JSON.parse(localStorage.getItem('camping:banco:demo')); } catch (e) {}
    b = b || iniciarApp.memoria || exemplos(h);
    var res = processarOps(b, q.ops, q.acao, h, b.feitas);
    iniciarApp.memoria = b; try { localStorage.setItem('camping:banco:demo', JSON.stringify(b)); } catch (e) {}
    var out = {}; if (DONO) out = b.reservas; else (q.ids || []).forEach(function (i) { if (b.reservas[i]) out[i] = b.reservas[i]; });
    return JSON.parse(JSON.stringify({ ok: true, resultados: res, reservas: out, config: b.config, backup: '' }));
  }
  function exemplos(h) {
    var b = { reservas: {}, config: Object.assign({}, CONFIG_PADRAO, { nome: 'Camping Exemplo', vagas: 12, pixTipo: 'email', pixChave: 'exemplo@exemplo.com', pixNome: 'Camping Exemplo', pixBanco: 'Banco Exemplo' }), feitas: {} };
    function n(k) { return (k + '0'.repeat(32)).slice(0, 32); }
    function op(t, id, dias, d) { aplicarOp(b, { tipo: t, reserva: n(id), data: somarDias(h, dias), dados: d }, 'dono', h); }
    function nova(id, nome, tel, a, c, v, e, s) { op('criar', id, -5, { nome: nome, whatsapp: tel, adultos: a, criancas: c, veiculo: v, entrada: somarDias(h, e), saida: somarDias(h, s) }); }
    nova('a1', 'Marina (exemplo)', '75900000001', 2, 1, 'carro', 2, 5); op('cancelar', 'a1', -5); op('voltar', 'a1', -5, { de: 'cancelada' });
    nova('b2', 'Otávio (exemplo)', '75900000002', 2, 0, 'motorhome', 0, 3);
    nova('c3', 'Família Reis (exemplo)', '75900000003', 2, 2, 'trailer', -2, 2); op('checkin', 'c3', -2);
    nova('d4', 'Lívia (exemplo)', '75900000004', 1, 0, 'nenhum', -3, 0); op('checkin', 'd4', -3); op('checkout', 'd4', -1);
    nova('e5', 'Caio (exemplo)', '75900000005', 2, 0, 'van', -4, -1); op('checkin', 'e5', -4); op('checkout', 'e5', -2); op('receber', 'e5', 0, { forma: 'pix' });
    return b;
  }

  /* ---------- peças de tela ---------- */
  var LOGO = '<div class="logo"><img src="' + (window.LOGO_APP || 'logo.png') + '" width="648" height="720" alt="Sítio Tapera, pousada e espaço para motorhome e trailer"></div>';
  function rede() {
    var n = S.fila.length, t = DEMO ? 'Demonstração' : !online ? 'Sem conexão' + (n ? ' · ' + pl(n, 'lançamento guardado', 'lançamentos guardados') + ' no celular' : ' · mostrando o que está salvo') : n || ocupado ? 'Enviando…' : S.ultimo ? 'Tudo salvo' : 'Conectando…';
    return '<button class="rede ' + (online ? '' : 'fora') + '" data-a="sinc" aria-label="' + esc(t) + '. Tocar para atualizar"><i></i>' + esc(t) + '</button>';
  }
  function noites(r) {
    var prev = diasEntre(r.entrada, r.saida), real = r.checkin ? calcular(r, S.base.config, hoje()).reais : 0, tot = Math.max(prev, real), s = '';
    if (r.checkout) tot = Math.max(1, real);
    if (tot <= 14) for (var i = 0; i < tot; i++) s += '<i class="' + (i < real ? 'ok' : '') + '"></i>';
    var leg = !r.checkin ? pl(prev, 'noite prevista', 'noites previstas') : r.checkout ? pl(real, 'noite', 'noites') + (real !== prev ? ' (previstas: ' + prev + ')' : '') : pl(real, 'noite', 'noites') + ' de ' + prev;
    return '<div class="noites">' + s + '<span>' + leg + '</span></div>';
  }
  function conta(r, c) {
    var k = calcular(r, c, hoje()), p = [];
    if (r.adultos) p.push(pl(r.adultos, 'adulto', 'adultos') + ' × ' + rs(k.diaria));
    if (r.criancas) p.push(pl(r.criancas, 'criança', 'crianças') + ' × ' + rs(k.diariaCrianca));
    return { total: k.total, texto: (p.length > 1 ? '(' + p.join(' + ') + ')' : p[0]) + ' × ' + pl(k.noites, 'noite', 'noites') + (k.reais < k.noites ? ' (mínimo)' : '') };
  }
  function datas(r) {
    return '<p class="info">' + (r.checkin ? 'Check-in ' + br(r.checkin) + (r.checkout ? ' · Check-out ' + br(r.checkout) : ' · Saída prevista ' + br(r.saida)) : br(r.entrada) + ' a ' + br(r.saida)) + '</p><p class="info">' + pessoas(r) + ' · ' + VEICULOS[r.veiculo] + '</p>';
  }
  function b(a, t, id, cl) { return '<button class="b ' + (cl || '') + '" data-a="' + a + '"' + (id ? ' data-id="' + id + '"' : '') + '>' + t + '</button>'; }
  function campo(id, rot, tipo, val, extra) { return '<label for="' + id + '">' + rot + '</label><input id="' + id + '" type="' + (tipo || 'text') + '" value="' + esc(val) + '" ' + (extra || '') + '>'; }
  function numero(v) { var s = String(v).trim(); if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); return s === '' ? NaN : Number(s); }

  /* ---------- janela ---------- */
  function abrir(html, enviar) {
    fechar(); dlg = document.createElement('dialog');
    dlg.innerHTML = '<form class="corpo" novalidate>' + html + '<p class="erro" role="alert"></p></form>';
    raiz.appendChild(dlg); var eu = dlg;
    dlg.addEventListener('close', function () { eu.remove(); if (dlg === eu) dlg = null; });
    dlg.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault(); if (!enviar) return fechar();
      try { enviar(); } catch (x) { if (!x.regra) throw x; erro(x.message); }
    });
    dlg.showModal();
  }
  function erro(m) { if (dlg) { var p = dlg.querySelector('.erro'); p.textContent = m; p.scrollIntoView({ block: 'nearest' }); } }
  function fechar() { if (dlg) { var d = dlg; dlg = null; d.close(); d.remove(); } }
  function confirmar(titulo, txt, sim, fazer, ruim) { abrir('<h2>' + titulo + '</h2><p>' + txt + '</p><div class="acoes"><button type="button" class="b leve" data-a="fechar">Voltar</button><button class="b ' + (ruim ? 'ruim' : 'cheio') + '">' + sim + '</button></div>', function () { fazer(); fechar(); }); }

  function formReserva(r, c) {
    var n = !r; r = r || { nome: '', whatsapp: '', entrada: hoje(), saida: somarDias(hoje(), 1), adultos: 2, criancas: 0, veiculo: 'nenhum' };
    var tel = r.whatsapp ? r.whatsapp.replace(/^55/, '') : '';
    return campo('nome', 'Nome', 'text', r.nome, 'autocomplete="name" maxlength="80"') + campo('whatsapp', 'WhatsApp com DDD', 'tel', tel, 'autocomplete="tel-national" placeholder="75 99999-9999"') +
      '<div class="dois"><div>' + campo('entrada', 'Entrada prevista', 'date', r.entrada, n && !DONO ? 'min="' + hoje() + '"' : '') + '</div><div>' + campo('saida', 'Saída prevista', 'date', r.saida) + '</div></div>' +
      camposPessoas(r, c) + '<label for="veiculo">Veículo</label><select id="veiculo">' + Object.keys(VEICULOS).map(function (k) { return '<option value="' + k + '"' + (k === r.veiculo ? ' selected' : '') + '>' + VEICULOS[k] + '</option>'; }).join('') + '</select>';
  }
  function camposPessoas(r, c) {
    return '<div class="dois"><div>' + campo('adultos', 'Adultos', 'number', r.adultos, 'min="0" inputmode="numeric"') + '</div><div>' + campo('criancas', 'Crianças até ' + c.idadeCrianca + ' anos', 'number', r.criancas, 'min="0" inputmode="numeric"') + '</div></div>';
  }
  function lerPessoas() { return { adultos: Number($('#adultos').value), criancas: Number($('#criancas').value) }; }
  function lerForm() { return Object.assign({ nome: $('#nome').value, whatsapp: $('#whatsapp').value, entrada: $('#entrada').value, saida: $('#saida').value, veiculo: $('#veiculo').value }, lerPessoas()); }
  function linkZap(r, m) { return 'https://wa.me/' + r.whatsapp + '?text=' + encodeURIComponent(m); }
  function linkReserva(r) { return DEMO ? '' : new URL('index.html', location.href).href.split('#')[0] + '#r=' + r.id; }
  function msgAceite(r, c) {
    var k = conta(r, c), l = linkReserva(r);
    return 'Olá, ' + r.nome + '! Sua reserva no ' + c.nome + ' está confirmada.\n\nEntrada prevista: ' + br(r.entrada) + '\nSaída prevista: ' + br(r.saida) + '\n' + pessoas(r) + ' · ' + VEICULOS[r.veiculo] +
      '\nValor previsto: ' + rs(k.total) + '\n\nO valor final é pelas noites que você realmente ficar. Ao chegar, faça o check-in no app' + (l ? ':\n' + l : '.');
  }
  function janelaZap(titulo, r, m, bt) {
    abrir('<h2>' + titulo + '</h2><p>Confira a mensagem. O botão abre a conversa com o texto pronto, e você toca em enviar.</p><div class="texto">' + esc(m) + '</div><div class="acoes"><button type="button" class="b leve" data-a="fechar">Fechar</button><a class="b cheio" target="_blank" rel="noopener" href="' + esc(linkZap(r, m)) + '">' + (bt || 'Abrir WhatsApp') + '</a></div>');
  }
  function chave(c) { if (!c.pixChave) return ''; try { return chavePix(c.pixTipo, c.pixChave); } catch (e) { return ''; } }
  function dadosPix(c, total) {
    var k = chave(c); if (!k) return '<p class="aviso">Peça a chave Pix ao responsável pelo camping.</p>';
    return '<p class="info">Faça o Pix de <b>' + rs(total) + '</b> no aplicativo do seu banco, com estes dados. O camping confirma quando o valor cair.</p><p class="codigo"><span>' + TIPOS_PIX[c.pixTipo] + '</span><b>' + esc(k) + '</b><span>Titular</span><b>' + esc(c.pixNome) + '</b>' + (c.pixBanco ? '<span>Banco</span><b>' + esc(c.pixBanco) + '</b>' : '') + '</p><button type="button" class="b cheio largo" data-a="copiar" data-t="' + esc(k) + '">Copiar chave Pix</button>';
  }

  /* ---------- telas ---------- */
  function tela() {
    if (parado) return;
    if (DONO && !S.token && !DEMO) return telaEntrar();
    var v = visao(), c = v.config, h = '';
    if (!DONO) {
      var minhas = S.ids.map(function (i) { return v.reservas[i]; }).filter(Boolean).reverse();
      var ativas = minhas.filter(function (r) { return /^(pendente|aceita|hospedado|saiu)$/.test(r.status); }), fim = minhas.filter(function (r) { return ativas.indexOf(r) < 0; });
      h = topo(c) + '<main>' + (ativas.length ? '<h2>' + (ativas.length > 1 ? 'Suas reservas' : 'Sua reserva') + '</h2>' + ativas.map(function (r) { return cartaoCliente(r, c); }).join('') : '<h2>Vai acampar com a gente?</h2><p>Envie a pré-reserva. O camping confere as vagas e responde pelo WhatsApp.</p>') +
        b('nova', ativas.length ? 'Fazer outra pré-reserva' : 'Fazer pré-reserva', '', 'largo ' + (ativas.length ? '' : 'luz')) + (fim.length ? '<h2>Anteriores</h2>' + fim.map(function (r) { return cartaoCliente(r, c); }).join('') : '') + '</main>';
    } else {
      h = topo(c) + '<main>' + (aba === 'reservas' ? telaReservas(v) : aba === 'dinheiro' ? telaDinheiro(v) : telaAjustes(c)) + '</main><nav class="abas" aria-label="Partes do app">' +
        [['reservas', 'Reservas'], ['dinheiro', 'Recebimentos'], ['ajustes', 'Ajustes']].map(function (x) { return '<button data-a="aba" data-id="' + x[0] + '"' + (aba === x[0] ? ' aria-current="page"' : '') + '>' + x[1] + '</button>'; }).join('') + '</nav>';
    }
    if (DONO && aba === 'ajustes' && ultimaTela === 'ajustes') { var i = raiz.querySelector('.rede'); if (i) i.outerHTML = rede(); return; }
    ultimaTela = aba;
    var f = document.activeElement, foco = !dlg && f && raiz.contains(f) && f.dataset.a ? '[data-a="' + f.dataset.a + '"]' + (f.dataset.id ? '[data-id="' + f.dataset.id + '"]' : '') : '';
    var cx = raiz.querySelector('.tela'); if (!cx) { raiz.innerHTML = '<div class="tela"></div>'; cx = raiz.firstChild; }
    cx.innerHTML = h; if (foco) { f = cx.querySelector(foco); if (f) f.focus({ preventScroll: true }); }
    if (DONO && S.provisoria && !dlg) janelaSenha(true);
  }
  function topo(c) {
    return '<header class="faixa">' + (DONO ? '' : LOGO) + '<div class="dentro">' + (DONO ? '<div class="nome">' + LOGO + '<h1>' + esc(c.nome) + '</h1></div>' : '<h1 class="oculto">' + esc(c.nome) + '</h1>') + (DONO ? '' : '<p>Diária por pessoa: ' + rs(c.diaria) + (c.diariaCrianca !== c.diaria ? ' · criança até ' + c.idadeCrianca + ' anos: ' + (c.diariaCrianca ? rs(c.diariaCrianca) : 'não paga') : '') + '</p>') + rede() + '</div></header>';
  }
  function naFila(id) { return S.fila.some(function (o) { return o.reserva === id; }); }
  var ROT = { pendente: 'Aguardando resposta', aceita: 'Confirmada', recusada: 'Recusada', cancelada: 'Cancelada', faltou: 'Não compareceu', hospedado: 'Hospedado', saiu: 'A pagar', pago: 'Pago' };
  function selo(r) { return '<span class="selo ' + (/^(pendente|saiu)$/.test(r.status) ? 'luz' : /^(aceita|hospedado)$/.test(r.status) ? '' : 'fim') + '">' + ROT[r.status] + '</span>'; }
  function cartaoCliente(r, c) {
    var s = r.status, k = conta(r, c), x = '', ac = '';
    if (s === 'pendente') { x = '<p class="info">Valor previsto: ' + rs(k.total) + '</p>'; ac = b('cancelar', 'Cancelar pedido', r.id, 'leve'); }
    if (s === 'aceita') { x = '<p class="info">Valor previsto: ' + rs(k.total) + '. Você paga só as noites que ficar.</p>'; ac = b('checkin', 'Cheguei: fazer check-in', r.id, 'luz') + b('cancelar', 'Cancelar reserva', r.id, 'leve'); }
    if (s === 'hospedado') { x = '<p class="valor">' + rs(k.total) + '</p><p class="info">Até agora: ' + k.texto + '</p>'; ac = b('checkout', 'Estou saindo: fazer check-out', r.id, 'luz'); }
    if (s === 'saiu') {
      x = '<p class="valor">' + rs(k.total) + '</p><p class="info">' + k.texto + '</p>' + (r.forma === 'dinheiro' ? '<p class="aviso">Pague em dinheiro ao responsável pelo camping. Ele confirma o recebimento.</p>' : r.forma === 'pix' ? dadosPix(c, k.total) : '<p class="rotulo">Como você vai pagar?</p>');
      ac = (r.forma !== 'pix' ? b('formaPix', r.forma ? 'Prefiro Pix' : 'Pix', r.id, r.forma ? 'leve' : 'cheio') : '') + (r.forma !== 'dinheiro' ? b('formaDin', r.forma ? 'Prefiro dinheiro' : 'Dinheiro', r.id, r.forma ? 'leve' : 'cheio') : '');
    }
    if (s === 'pago') x = '<p class="info">Pago: ' + rs(r.pagoValor) + '. Obrigado pela visita!</p>';
    if (naFila(r.id) && !online) x += '<p class="aviso">' + (S.base.reservas[r.id] ? 'Guardado neste celular. Será enviado quando houver internet.' : 'O camping ainda não recebeu este pedido. Ele será enviado quando houver internet, com o app aberto.') + '</p>';
    return '<article class="cartao"><div class="topo"><h3>' + esc(r.nome) + '</h3>' + selo(r) + '</div>' + datas(r) + (/^(recusada|cancelada|faltou)$/.test(s) ? '' : noites(r)) + x + (ac ? '<div class="acoes">' + ac + '</div>' : '') + '</article>';
  }
  function cartaoDono(r, c, v) {
    var s = r.status, k = conta(r, c), x = '', ac = '';
    if (s === 'pendente') { ac = b('aceitar', 'Aceitar', r.id, 'cheio') + b('recusar', 'Recusar', r.id, 'ruim'); x = lotacao(r, v) + '<p class="info">Valor previsto: ' + rs(k.total) + '</p>'; }
    if (s === 'aceita') { ac = b('checkin', 'Check-in', r.id, 'cheio') + b('mensagem', 'Mensagem', r.id) + b('mais', 'Mais', r.id, 'leve'); x = '<p class="info">Valor previsto: ' + rs(k.total) + '</p>'; }
    if (s === 'hospedado') { ac = b('checkout', 'Check-out', r.id, 'cheio') + b('mais', 'Mais', r.id, 'leve'); x = '<p class="valor">' + rs(k.total) + '</p><p class="info">Até hoje: ' + k.texto + '</p>' + (r.saida < hoje() ? '<p class="aviso">Passou da saída prevista. Se já foi embora, faça o check-out e corrija a data em Mais.</p>' : ''); }
    if (s === 'saiu') { ac = b('receber', 'Marcar como recebido', r.id, 'cheio') + b('cobrar', 'Cobrar', r.id) + b('mais', 'Mais', r.id, 'leve'); x = '<p class="valor">' + rs(k.total) + '</p><p class="info">' + k.texto + (r.forma ? ' · escolheu ' + (r.forma === 'pix' ? 'Pix' : 'dinheiro') : '') + '</p>'; }
    if (/^(recusada|cancelada|faltou)$/.test(s)) ac = b('voltar', 'Desfazer', r.id, 'leve');
    return '<article class="cartao"><div class="topo"><h3>' + esc(r.nome) + '</h3>' + selo(r) + '</div>' + datas(r) + (/^(recusada|cancelada|faltou)$/.test(s) ? '' : noites(r)) + x + '<div class="acoes">' + ac + '</div></article>';
  }
  function lotacao(r, v) {
    var o = ocupacao(v.reservas, r.entrada, r.saida, r.id, hoje()), n = v.config.vagas;
    if (n && o >= n) return '<p class="aviso">Lotado nessas datas: ' + o + ' de ' + n + ' vagas já ocupadas em pelo menos uma noite.</p>';
    return '<p class="info">Vagas ocupadas nessas datas: ' + o + (n ? ' de ' + n : '') + '</p>';
  }
  function telaReservas(v) {
    var t = Object.keys(v.reservas).map(function (k) { return v.reservas[k]; });
    function g(tit, st, ord, vazio) {
      var l = t.filter(function (r) { return r.status === st; }).sort(function (a, b) { return a[ord] < b[ord] ? -1 : 1; });
      return l.length || vazio ? '<h2>' + tit + (l.length ? ' (' + l.length + ')' : '') + '</h2>' + (l.map(function (r) { return cartaoDono(r, v.config, v); }).join('') || '<p class="vazio">' + vazio + '</p>') : '';
    }
    var fora = t.filter(function (r) { return /^(recusada|cancelada|faltou)$/.test(r.status); }).sort(function (a, b) { return a.entrada < b.entrada ? 1 : -1; }).slice(0, 20);
    return g('Para responder', 'pendente', 'entrada', 'Nenhuma pré-reserva esperando resposta.') + g('A receber', 'saiu', 'checkout') + g('Hospedados agora', 'hospedado', 'saida', 'Ninguém hospedado agora.') + g('Vão chegar', 'aceita', 'entrada', 'Nenhuma chegada marcada.') +
      b('nova', 'Lançar reserva feita no balcão', '', 'largo') + (fora.length ? '<details><summary style="min-height:48px;padding-top:18px;cursor:pointer">Recusadas, canceladas e faltas (' + fora.length + ')</summary>' + fora.map(function (r) { return cartaoDono(r, v.config, v); }).join('') + '</details>' : '');
  }
  function telaDinheiro(v) {
    var h = hoje(), t = Object.keys(v.reservas).map(function (k) { return v.reservas[k]; });
    var p = t.filter(function (r) { return r.status === 'pago' && (periodo === 'tudo' || r.pagoEm.slice(0, periodo === 'mes' ? 7 : periodo === 'ano' ? 4 : 10) === h.slice(0, periodo === 'mes' ? 7 : periodo === 'ano' ? 4 : 10)); }).sort(function (a, b) { return a.pagoEm < b.pagoEm ? 1 : -1; });
    function soma(l) { return l.reduce(function (s, r) { return s + Number(r.pagoValor); }, 0); }
    var deve = t.filter(function (r) { return r.status === 'saiu'; }), falta = deve.reduce(function (s, r) { return s + calcular(r, v.config, h).total; }, 0);
    return '<label for="periodo">Período</label><select id="periodo">' + [['hoje', 'Hoje'], ['mes', 'Este mês'], ['ano', 'Este ano'], ['tudo', 'Tudo']].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === periodo ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<h2>Total recebido</h2><p class="valor" style="font-size:48px">' + rs(soma(p)) + '</p><div class="linha"><span>Pix</span><b>' + rs(soma(p.filter(function (r) { return r.forma === 'pix'; }))) + '</b></div><div class="linha"><span>Dinheiro</span><b>' + rs(soma(p.filter(function (r) { return r.forma === 'dinheiro'; }))) + '</b></div>' +
      (deve.length ? '<p class="aviso">Ainda a receber: <b>' + rs(falta) + '</b> de ' + pl(deve.length, 'hóspede', 'hóspedes') + '.</p>' : '') + '<h2>Pagamentos</h2>' +
      (p.map(function (r) { return '<div class="linha"><span>' + esc(r.nome) + '<small>' + br(r.pagoEm) + ' · ' + (r.forma === 'pix' ? 'Pix' : 'Dinheiro') + '</small></span><span style="text-align:right"><b>' + rs(r.pagoValor) + '</b><br>' + b('voltar', 'Desfazer', r.id, 'leve') + '</span></div>'; }).join('') || '<p class="vazio">Nenhum pagamento neste período.</p>');
  }
  function telaAjustes(c) {
    function dec(n) { return String(n).replace('.', ','); }
    return '<form id="ajustes" novalidate><h2>Camping</h2>' + campo('cNome', 'Nome do camping', 'text', c.nome, 'maxlength="60"') + campo('cVagas', 'Número de vagas', 'number', c.vagas, 'min="0" inputmode="numeric"') + '<p class="dica">Serve para avisar quando estiver lotado. Use 0 se não quiser controlar.</p>' +
      '<h2>Diária</h2><div class="dois"><div>' + campo('cDiaria', 'Por adulto (R$)', 'text', dec(c.diaria), 'inputmode="decimal"') + '</div><div>' + campo('cCrianca', 'Por criança (R$)', 'text', dec(c.diariaCrianca), 'inputmode="decimal"') + '</div></div>' + campo('cIdade', 'Criança até quantos anos', 'number', c.idadeCrianca, 'min="0" max="17" inputmode="numeric"') +
      '<p class="dica">Sem desconto para criança: repita o valor do adulto. Criança não paga: coloque 0. O valor novo só vale para reservas aceitas daqui em diante.</p><label class="marca"><input type="checkbox" id="cMinimo"' + (c.minimoUma ? ' checked' : '') + '> Cobrar uma diária de quem entra e sai no mesmo dia</label>' +
      '<h2>Pix</h2><label for="cTipo">Tipo de chave</label><select id="cTipo">' + Object.keys(TIPOS_PIX).map(function (x) { return '<option value="' + x + '"' + (x === c.pixTipo ? ' selected' : '') + '>' + TIPOS_PIX[x] + '</option>'; }).join('') + '</select>' +
      campo('cChave', 'Chave Pix', 'text', c.pixChave, 'autocomplete="off" maxlength="77"') + campo('cTitular', 'Nome do titular da conta', 'text', c.pixNome, 'maxlength="60"') + campo('cBanco', 'Banco', 'text', c.pixBanco, 'maxlength="40"') + '<p class="dica">O app só mostra esses dados ao hóspede na hora de pagar. Confira a chave e o nome com atenção.</p><p class="erro" id="erroAjustes" role="alert"></p><div class="acoes"><button class="b cheio">Salvar ajustes</button></div></form>' +
      '<h2>Backup</h2>' + (DEMO ? '<p>Na versão instalada, o Google copia o banco de dados todo dia de madrugada.</p>' + b('zerar', 'Recomeçar a demonstração', '', 'leve') : '<p id="txBackup">' + (S.backup ? 'Último backup: ' + br(S.backup.slice(0, 10)) + ' às ' + S.backup.slice(11) + '.' : 'Nenhum backup feito ainda.') + ' O Google faz um por dia, de madrugada, mesmo com este celular desligado.</p>' + b('backup', 'Fazer backup agora', '', '') +
      '<h2>Aviso de reserva nova</h2><div id="cxAvisos">' + caixaAvisos() + '</div><h2>Acesso</h2><div class="acoes">' + b('senha', 'Trocar senha', '', 'leve') + b('sair', 'Sair deste celular', '', 'leve') + '</div>');
  }
  function caixaAvisos() {
    var pode = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!pode) return '<p>' + (/iPhone|iPad/.test(navigator.userAgent) ? 'No iPhone, adicione primeiro o app à tela inicial (Safari, Compartilhar, Adicionar à Tela de Início). Depois abra por lá e volte aqui.' : 'Este navegador não mostra avisos. Use o Chrome.') + ' O aviso por e-mail funciona de qualquer forma.</p>';
    if (Notification.permission === 'denied') return '<p>Os avisos estão bloqueados neste celular. Libere as notificações deste app nas configurações do navegador.</p>';
    return S.avisos ? '<p>Ligado neste celular. O aviso chega mesmo com o app fechado, quando há internet.</p>' + b('avisoTestar', 'Enviar aviso de teste') : '<p>Receba uma notificação neste celular quando chegar uma pré-reserva, mesmo com o app fechado.</p>' + b('avisoLigar', 'Ativar avisos neste celular', '', 'cheio');
  }
  function mostrarAvisos() { var x = document.getElementById('cxAvisos'); if (x) x.innerHTML = caixaAvisos(); }
  function ligarAvisos(el) {
    el.disabled = true; el.textContent = 'Ativando…';
    function certo(r) { if (!r.ok) falha(r.cod === 'ERRO' ? 'O servidor ainda não tem os avisos. Atualize o código no Apps Script.' : r.erro); return r; }
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') falha('Sem a permissão, o celular não mostra os avisos.');
      return pedir({ acao: 'avisos', token: S.token, fazer: 'chave' });
    }).then(certo).then(function (r) {
      var t = r.chave.replace(/-/g, '+').replace(/_/g, '/'), k = Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), function (x) { return x.charCodeAt(0); });
      return navigator.serviceWorker.ready.then(function (g) { return g.pushManager.getSubscription().then(function (s) { return s && s.unsubscribe(); }).then(function () { return g.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }); }); });
    }).then(function (s) { return pedir({ acao: 'avisos', token: S.token, fazer: 'ativar', endereco: s.endpoint }); }).then(certo).then(function (r) {
      S.avisos = true; salvar(); avisar(r.enviados ? 'Avisos ligados. Um aviso de teste deve chegar agora.' : 'Avisos ligados, mas o teste não saiu. Toque em Enviar aviso de teste.');
    }).catch(function (e) { avisar(e.regra ? e.message : 'Não foi possível ativar agora. Confira a internet e tente de novo.'); }).then(mostrarAvisos);
  }
  function telaEntrar() {
    ultimaTela = 'entrar'; if (raiz.querySelector('#senha')) return;
    raiz.innerHTML = '<div class="tela"><header class="faixa">' + LOGO + '<div class="dentro"><h1>Área do dono</h1><p>Entre com a sua senha. Na primeira vez, use o código de ativação.</p></div></header><main><form id="entrar">' + campo('senha', 'Senha ou código de ativação', 'password', '', 'autocomplete="current-password"') + '<p class="erro" role="alert"></p><div class="acoes"><button class="b cheio">Entrar</button></div></form>' + (S.fila.length ? '<p class="aviso">Há ' + pl(S.fila.length, 'lançamento guardado', 'lançamentos guardados') + ' neste celular. Será enviado assim que você entrar.</p>' : '') + '</main></div>';
  }
  function janelaSenha(prim) {
    abrir('<h2>' + (prim ? 'Crie a sua senha' : 'Trocar senha') + '</h2><p>' + (prim ? 'O código de ativação deixa de valer depois disso.' : 'Os outros celulares vão precisar entrar de novo.') + '</p>' + campo('atual', prim ? 'Código de ativação' : 'Senha atual', 'password', '', 'autocomplete="current-password"') + campo('nova', 'Senha nova (6 ou mais caracteres)', 'password', '', 'autocomplete="new-password"') + '<div class="acoes"><button type="button" class="b leve" data-a="fechar">Agora não</button><button class="b cheio">Salvar senha</button></div>', function () {
      if ($('#nova').value.length < 6) falha('A senha nova precisa ter pelo menos 6 caracteres.');
      erro('Salvando…');
      pedir({ acao: 'senha', token: S.token, atual: $('#atual').value, nova: $('#nova').value }).then(function (r) { if (!r.ok) return erro(r.erro); S.token = r.token; S.provisoria = false; salvar(); fechar(); avisar('Senha salva.'); }).catch(function () { erro('Sem internet. Tente de novo.'); });
    });
  }

  /* ---------- toques ---------- */
  function clicar(e) {
    var el = e.target.closest('[data-a]'); if (!el || !raiz.contains(el)) return;
    var a = el.dataset.a, id = el.dataset.id, v = visao(), c = v.config, r = v.reservas[id];
    try { acao(a, id, r, c, v, el); } catch (x) { if (!x.regra) throw x; avisar(x.message); }
  }
  function acao(a, id, r, c, v, el) {
    if (a === 'fechar') return fechar();
    if (a === 'sinc') return sincronizar();
    if (a === 'aba') { aba = id; ultimaTela = ''; tela(); scrollTo(0, 0); return; }
    if (a === 'copiar') { var t = el.dataset.t; return navigator.clipboard.writeText(t).then(function () { avisar('Chave copiada.'); }, function () { avisar('Toque e segure na chave para copiar.'); }); }
    if (a === 'nova') {
      var chave = CH + ':rascunho';
      abrir('<h2>' + (DONO ? 'Reserva no balcão' : 'Pré-reserva') + '</h2><p>' + (DONO ? 'Já entra como confirmada.' : 'Diária por pessoa: ' + rs(c.diaria) + '. O pagamento é só na saída, em dinheiro ou Pix.') + '</p>' + formReserva(null, c) + '<p class="info" id="estima"></p><div class="acoes"><button type="button" class="b leve" data-a="fechar">Voltar</button><button class="b cheio">' + (DONO ? 'Salvar reserva' : 'Enviar pré-reserva') + '</button></div>', function () {
        var d = lerForm(); if (!DONO && d.entrada < hoje()) falha('A entrada prevista não pode ser no passado.');
        if (DONO && !d.adultos && !d.criancas) falha('Informe pelo menos uma pessoa.');
        lancar('criar', novoId(), d); fechar(); avisar(DONO ? 'Reserva salva.' : 'Pré-reserva registrada.');
      });
      return estimar(c);
    }
    if (a === 'cancelar') return confirmar('Cancelar a reserva?', 'O camping deixa de guardar a vaga para ' + esc(r.nome) + '.', 'Cancelar reserva', function () { lancar('cancelar', id); }, true);
    if (a === 'checkin') return confirmar('Fazer check-in?', 'As noites começam a contar hoje, ' + br(hoje()) + '.' + (r.entrada !== hoje() ? ' A entrada prevista era ' + br(r.entrada) + '.' : ''), 'Confirmar check-in', function () { lancar('checkin', id); });
    if (a === 'checkout') { var k = conta(r, c); return confirmar('Fazer check-out?', 'Saída hoje, ' + br(hoje()) + '. Total: <b>' + rs(k.total) + '</b><br>' + k.texto, 'Confirmar check-out', function () { lancar('checkout', id); }); }
    if (a === 'formaPix') return lancar('forma', id, { forma: 'pix' });
    if (a === 'formaDin') return lancar('forma', id, { forma: 'dinheiro' });
    if (a === 'aceitar') return abrir('<h2>Aceitar ' + esc(r.nome) + '?</h2><p>' + br(r.entrada) + ' a ' + br(r.saida) + ' · ' + VEICULOS[r.veiculo] + '</p>' + lotacao(r, v) + camposPessoas(r, c) + '<p class="dica">Corrija o número de pessoas se for preciso.</p><div class="acoes"><button type="button" class="b leve" data-a="fechar">Voltar</button><button class="b cheio">Aceitar reserva</button></div>', function () {
      lancar('aceitar', id, lerPessoas()); var n = visao(); janelaZap('Reserva aceita', n.reservas[id], msgAceite(n.reservas[id], n.config));
    });
    if (a === 'recusar') return confirmar('Recusar ' + esc(r.nome) + '?', 'Você poderá avisar pelo WhatsApp em seguida.', 'Recusar', function () { lancar('recusar', id); setTimeout(function () { janelaZap('Reserva recusada', r, 'Olá, ' + r.nome + '! Infelizmente não temos vaga no ' + c.nome + ' de ' + br(r.entrada) + ' a ' + br(r.saida) + '. Se puder em outras datas, será um prazer receber você.'); }, 0); }, true);
    if (a === 'mensagem') return janelaZap('Confirmação', r, msgAceite(r, c));
    if (a === 'cobrar') { var q = conta(r, c), cod = chave(c); return janelaZap('Cobrança', r, 'Olá, ' + r.nome + '! O valor da sua estadia no ' + c.nome + ' é ' + rs(q.total) + '.\n' + q.texto + (cod ? '\n\nDados do Pix\n' + TIPOS_PIX[c.pixTipo] + ': ' + cod + '\nTitular: ' + c.pixNome + (c.pixBanco ? '\nBanco: ' + c.pixBanco : '') : '')); }
    if (a === 'receber') { var w = conta(r, c); return abrir('<h2>Recebeu ' + rs(w.total) + '?</h2><p>' + esc(r.nome) + ' · ' + w.texto + '</p><p>No Pix, confira antes se o valor caiu na conta.</p><div class="acoes">' + b('recPix', 'Recebi por Pix', id, 'cheio') + b('recDin', 'Recebi em dinheiro', id, 'cheio') + '</div><div class="acoes"><button type="button" class="b leve" data-a="fechar">Voltar</button></div>', function () {}); }
    if (a === 'recPix' || a === 'recDin') { lancar('receber', id, { forma: a === 'recPix' ? 'pix' : 'dinheiro' }); fechar(); return avisar('Pagamento lançado.'); }
    if (a === 'faltou') return confirmar('Não compareceu?', 'A vaga de ' + esc(r.nome) + ' fica livre.', 'Confirmar', function () { lancar('faltou', id); }, true);
    if (a === 'voltar') { var para = ROT[VOLTAR[r.status]].toLowerCase(); return confirmar('Desfazer a última etapa?', 'A reserva de ' + esc(r.nome) + ' volta para “' + para + '”.' + (r.status === 'pago' ? ' O valor sai do total recebido.' : ''), 'Desfazer', function () { lancar('voltar', id, { de: r.status }); }, true); }
    if (a === 'mais') return abrir('<h2>' + esc(r.nome) + '</h2><div class="acoes">' + b('editar', 'Corrigir dados e datas', id) + (r.status === 'aceita' ? b('faltou', 'Não compareceu', id, 'leve') + b('cancelar', 'Cancelar reserva', id, 'ruim') : b('voltar', r.status === 'saiu' ? 'Desfazer check-out' : 'Desfazer check-in', id, 'leve')) + '<a class="b leve" target="_blank" rel="noopener" href="https://wa.me/' + esc(r.whatsapp) + '">Abrir WhatsApp</a><button type="button" class="b leve" data-a="fechar">Fechar</button></div>', function () {});
    if (a === 'editar') return abrir('<h2>Corrigir reserva</h2>' + formReserva(r, c) + (r.checkin ? '<div class="dois"><div>' + campo('checkin', 'Check-in real', 'date', r.checkin, 'max="' + hoje() + '"') + '</div><div>' + (r.checkout ? campo('checkout', 'Check-out real', 'date', r.checkout, 'max="' + hoje() + '"') : '') + '</div></div>' : '') + '<div class="acoes"><button type="button" class="b leve" data-a="fechar">Voltar</button><button class="b cheio">Salvar</button></div>', function () {
      var d = lerForm(); if ($('#checkin')) d.checkin = $('#checkin').value; if ($('#checkout')) d.checkout = $('#checkout').value; lancar('editar', id, d); fechar(); avisar('Reserva corrigida.');
    });
    if (a === 'backup') { el.disabled = true; el.textContent = 'Fazendo…'; return pedir({ acao: 'backup', token: S.token }).then(function (x) { if (!x.ok) throw 0; S.backup = x.backup; salvar(); avisar('Backup feito.'); }).catch(function () { avisar('Não foi possível agora. Confira a internet.'); }).then(function () { ultimaTela = ''; tela(); }); }
    if (a === 'avisoLigar') return ligarAvisos(el);
    if (a === 'avisoTestar') { el.disabled = true; return pedir({ acao: 'avisos', token: S.token, fazer: 'testar' }).then(function (x) { if (x.ok && !x.enviados) { S.avisos = false; salvar(); } avisar(x.ok && x.enviados ? 'Teste enviado. O aviso deve chegar em instantes.' : 'O teste não saiu. Ative os avisos de novo.'); }).catch(function () { avisar('Sem internet. Tente de novo.'); }).then(mostrarAvisos); }
    if (a === 'senha') return janelaSenha(false);
    if (a === 'sair') return S.fila.length ? avisar('Ainda há lançamentos para enviar. Conecte à internet antes de sair.') : confirmar('Sair deste celular?', 'Os dados continuam no servidor.', 'Sair', function () { if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(function (g) { return g.pushManager && g.pushManager.getSubscription(); }).then(function (s) { if (s) s.unsubscribe(); }).catch(function () {}); try { localStorage.removeItem(CH); } catch (e) {} setTimeout(function () { location.reload(); }, 600); });
    if (a === 'zerar') { try { Object.keys(localStorage).forEach(function (k) { if (/^camping:.*demo/.test(k)) localStorage.removeItem(k); }); } catch (e) {} iniciarApp.memoria = null; S.fila = []; S.ids = []; S.base.reservas = {}; ultimaTela = ''; aba = 'reservas'; sincronizar(); }
  }
  function estimar(c) {
    var p = $('#estima'); if (!p) return; var d = lerForm();
    p.textContent = dataValida(d.entrada) && dataValida(d.saida) && d.saida > d.entrada && d.adultos + d.criancas > 0 ? 'Valor previsto: ' + rs(conta(Object.assign({ checkin: '' }, d), c).total) + '. ' + conta(Object.assign({ checkin: '' }, d), c).texto : '';
  }
  function mudou(e) {
    if (e.target.id === 'periodo') { periodo = e.target.value; return tela(); }
    if (dlg && $('#estima')) { if (e.target.id === 'entrada' && dataValida(e.target.value) && $('#saida').value <= e.target.value) $('#saida').value = somarDias(e.target.value, 1); estimar(visao().config); }
  }
  function enviarForm(e) {
    if (e.target.id === 'ajustes') {
      e.preventDefault(); var p = document.getElementById('erroAjustes'); p.textContent = '';
      function g(i) { return document.getElementById(i).value; }
      try { lancar('config', '', { nome: g('cNome'), vagas: Number(g('cVagas')), diaria: numero(g('cDiaria')), diariaCrianca: numero(g('cCrianca')), idadeCrianca: Number(g('cIdade')), minimoUma: document.getElementById('cMinimo').checked, pixTipo: g('cTipo'), pixChave: g('cChave'), pixNome: g('cTitular'), pixBanco: g('cBanco') }); avisar('Ajustes salvos.'); }
      catch (x) { if (!x.regra) throw x; p.textContent = x.message; }
    }
    if (e.target.id === 'entrar') {
      e.preventDefault(); var er = e.target.querySelector('.erro'), bt = e.target.querySelector('button'); er.textContent = ''; bt.disabled = true; bt.textContent = 'Entrando…';
      pedir({ acao: 'entrar', senha: document.getElementById('senha').value.trim() }).then(function (r) { if (!r.ok) { er.textContent = r.erro; return; } S.token = r.token; S.provisoria = r.provisoria; salvar(); raiz.innerHTML = ''; ultimaTela = ''; tela(); sincronizar(); })
        .catch(function () { er.textContent = 'Não consegui falar com o servidor. Confira a internet.'; }).then(function () { bt.disabled = false; bt.textContent = 'Entrar'; });
    }
  }
  function voltou() { if (!document.hidden) sincronizar(); }
  function caiu() { online = false; tela(); }
  function pegarLink() {
    var m = /^#r=([0-9a-f]{32})$/.exec(location.hash); if (DONO || !m) return;
    if (S.ids.indexOf(m[1]) < 0) { S.ids.push(m[1]); salvar(); } history.replaceState(null, '', location.pathname);
  }
  raiz.addEventListener('click', clicar); raiz.addEventListener('input', mudou); raiz.addEventListener('submit', enviarForm);
  addEventListener('online', sincronizar); addEventListener('offline', caiu); addEventListener('hashchange', pegarLink); document.addEventListener('visibilitychange', voltou);
  pegarLink(); tela(); sincronizar(); relogio = setInterval(voltou, DONO ? 45000 : 60000);
  return function parar() { parado = true; clearInterval(relogio); fechar(); raiz.removeEventListener('click', clicar); raiz.removeEventListener('input', mudou); raiz.removeEventListener('submit', enviarForm); removeEventListener('online', sincronizar); removeEventListener('offline', caiu); removeEventListener('hashchange', pegarLink); document.removeEventListener('visibilitychange', voltou); raiz.innerHTML = ''; };
}
