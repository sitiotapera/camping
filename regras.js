/* REGRAS DO CAMPING: o mesmo código roda no celular e no servidor do Google. */
var CONFIG_PADRAO = { nome: 'Sítio Tapera', diaria: 40, diariaCrianca: 40, idadeCrianca: 12, minimoUma: true,
  vagas: 0, pixTipo: 'aleatoria', pixChave: '', pixNome: '', pixBanco: '' };
var VEICULOS = { nenhum: 'Sem veículo', carro: 'Carro', van: 'Van', trailer: 'Trailer', motorhome: 'Motorhome' };
var VOLTAR = { pago: 'saiu', saiu: 'hospedado', hospedado: 'aceita', recusada: 'pendente', faltou: 'aceita', cancelada: 'pendente' };
var OPS_CLIENTE = { criar: 1, cancelar: 1, checkin: 1, checkout: 1, forma: 1 };

function dataValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  var d = new Date(s + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
function diasEntre(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }
function somarDias(a, n) { return new Date(Date.parse(a + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
function falha(m) { var e = new Error(m); e.regra = true; throw e; }
function texto(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function inteiro(v, min, max, nome) {
  var n = Number(v); if (!isFinite(n) || Math.floor(n) !== n || n < min || n > max) falha('Confira o campo ' + nome + '.');
  return n;
}
function dinheiro(v, nome) {
  var n = Number(v); if (!isFinite(n) || n < 0 || n > 100000) falha('Confira o campo ' + nome + '.');
  return Math.round(n * 100) / 100;
}
function telefone(v) {
  var d = String(v || '').replace(/\D/g, '');
  if (d.length >= 12 && d.slice(0, 2) === '55') d = d.slice(2);
  if (!/^[1-9]\d{9,10}$/.test(d)) falha('Digite o WhatsApp com DDD, por exemplo 75 99999-9999.');
  return '55' + d;
}
/* Conta da estadia. Sem check-out, calcula até o dia informado. */
function calcular(r, config, hoje) {
  var previsto = !r.checkin;
  var ini = previsto ? r.entrada : r.checkin;
  var fim = previsto ? r.saida : (r.checkout || (hoje > r.checkin ? hoje : r.checkin));
  var reais = Math.max(0, diasEntre(ini, fim));
  var travada = r.diaria !== '' && r.diaria != null;
  var c = travada ? r : config;
  var noites = c.minimoUma && reais < 1 ? 1 : reais;
  var total = Math.round((r.adultos * c.diaria + r.criancas * c.diariaCrianca) * noites * 100) / 100;
  return { noites: noites, reais: reais, diaria: c.diaria, diariaCrianca: c.diariaCrianca, total: total, previsto: previsto };
}
/* Maior número de vagas ocupadas numa mesma noite do período (sem contar a própria reserva). */
function ocupacao(reservas, ini, fim, menosId, hoje) {
  var maior = 0, n = Math.min(120, Math.max(1, diasEntre(ini, fim)));
  for (var i = 0; i < n; i++) {
    var dia = somarDias(ini, i), q = 0;
    for (var id in reservas) {
      var r = reservas[id]; if (id === menosId || (r.status !== 'aceita' && r.status !== 'hospedado')) continue;
      var a = r.checkin || r.entrada, b = r.saida;
      if (r.status === 'hospedado' && b <= hoje) b = somarDias(hoje, 1);
      if (dia >= a && dia < b) q++;
    }
    if (q > maior) maior = q;
  }
  return maior;
}
function campos(d, r) {
  if ('nome' in d) { r.nome = texto(d.nome, 80); if (r.nome.length < 2) falha('Digite o nome.'); }
  if ('whatsapp' in d) r.whatsapp = telefone(d.whatsapp);
  if ('adultos' in d) r.adultos = inteiro(d.adultos, 0, 200, 'adultos');
  if ('criancas' in d) r.criancas = inteiro(d.criancas, 0, 200, 'crianças');
  if (r.adultos + r.criancas < 1) falha('Informe pelo menos uma pessoa.');
  if ('veiculo' in d) { if (!VEICULOS.hasOwnProperty(d.veiculo)) falha('Escolha o veículo.'); r.veiculo = d.veiculo; }
  if ('entrada' in d) r.entrada = d.entrada;
  if ('saida' in d) r.saida = d.saida;
  if (!dataValida(r.entrada) || !dataValida(r.saida) || diasEntre(r.entrada, r.saida) < 1) falha('A saída prevista precisa ser depois da entrada.');
  if (diasEntre(r.entrada, r.saida) > 366) falha('O período é longo demais.');
}
function travarDiaria(r, c) { r.diaria = c.diaria; r.diariaCrianca = c.diariaCrianca; r.minimoUma = c.minimoUma; }
function limparConfig(d, c) {
  var n = {}; for (var k in CONFIG_PADRAO) n[k] = k in d ? d[k] : c[k];
  n.nome = texto(n.nome, 60) || 'Camping';
  n.diaria = dinheiro(n.diaria, 'diária'); n.diariaCrianca = dinheiro(n.diariaCrianca, 'diária de criança');
  n.idadeCrianca = inteiro(n.idadeCrianca, 0, 17, 'idade'); n.vagas = inteiro(n.vagas, 0, 9999, 'vagas');
  n.minimoUma = n.minimoUma === true || n.minimoUma === 'true';
  if (!/^(aleatoria|telefone|cpf|cnpj|email)$/.test(n.pixTipo)) n.pixTipo = 'aleatoria';
  n.pixChave = texto(n.pixChave, 77); n.pixNome = texto(n.pixNome, 60); n.pixBanco = texto(n.pixBanco, 40);
  if (n.pixChave) { chavePix(n.pixTipo, n.pixChave); if (!n.pixNome) falha('Preencha também o nome do titular do Pix.'); }
  return n;
}
/* Aplica uma operação. estado = {reservas:{id:r}, config}. Mostra erro claro quando não pode. */
function aplicarOp(estado, op, perfil, hoje) {
  if (!op || typeof op !== 'object') falha('Operação inválida.');
  var t = op.tipo, d = op.dados || {}, id = op.reserva;
  if (perfil !== 'dono' && !OPS_CLIENTE.hasOwnProperty(t)) falha('Operação não permitida.');
  var dia = dataValida(op.data) && op.data <= hoje ? op.data : hoje;
  if (t === 'config') { estado.config = limparConfig(d, estado.config); return; }
  if (!/^[0-9a-f]{32}$/.test(String(id))) falha('Reserva inválida.');
  var velha = Object.prototype.hasOwnProperty.call(estado.reservas, id) ? estado.reservas[id] : null;
  if (t === 'criar') {
    if (velha) return;
    var n = { id: id, status: 'pendente', criada: dia, nome: '', whatsapp: '', entrada: '', saida: '', adultos: 0, criancas: 0,
      veiculo: 'nenhum', checkin: '', checkout: '', diaria: '', diariaCrianca: '', minimoUma: '', forma: '', pagoEm: '', pagoValor: '', origem: perfil };
    campos({ nome: d.nome, whatsapp: d.whatsapp, adultos: d.adultos, criancas: d.criancas, veiculo: d.veiculo, entrada: d.entrada, saida: d.saida }, n);
    if (perfil === 'dono') { n.status = 'aceita'; travarDiaria(n, estado.config); }
    estado.reservas[id] = n; return;
  }
  if (!velha) falha('Reserva não encontrada.');
  var r = JSON.parse(JSON.stringify(velha)), s = r.status;
  function so(lista, msg) { if (lista.indexOf(s) < 0) falha(msg); }
  if (t === 'aceitar') {
    if (s === 'aceita') return;
    so(['pendente'], 'Esta pré-reserva já foi respondida ou cancelada.'); campos({ adultos: d.adultos, criancas: d.criancas }, r); travarDiaria(r, estado.config); r.status = 'aceita';
  } else if (t === 'recusar') { if (s === 'recusada') return; so(['pendente'], 'Esta pré-reserva já foi respondida ou cancelada.'); r.status = 'recusada';
  } else if (t === 'cancelar') { if (s === 'cancelada') return; so(['pendente', 'aceita'], 'Esta reserva não pode mais ser cancelada.'); r.status = 'cancelada';
  } else if (t === 'faltou') { if (s === 'faltou') return; so(['aceita'], 'Só vale para reserva aceita, antes do check-in.'); r.status = 'faltou';
  } else if (t === 'checkin') { if (r.checkin) return; so(['aceita'], 'O check-in só pode ser feito depois que a reserva for aceita.'); r.checkin = dia; r.status = 'hospedado';
  } else if (t === 'checkout') { if (r.checkout) return; so(['hospedado'], 'Faça o check-in antes do check-out.'); r.checkout = dia < r.checkin ? r.checkin : dia; r.status = 'saiu';
  } else if (t === 'forma') { if (s === 'pago') return; so(['saiu'], 'Faça o check-out antes de pagar.'); if (d.forma !== 'pix' && d.forma !== 'dinheiro') falha('Escolha Pix ou dinheiro.'); r.forma = d.forma;
  } else if (t === 'receber') {
    if (s === 'pago') return; so(['saiu'], 'Faça o check-out antes de receber.');
    if (d.forma !== 'pix' && d.forma !== 'dinheiro') falha('Escolha Pix ou dinheiro.');
    r.forma = d.forma; r.pagoEm = dia; r.pagoValor = calcular(r, estado.config, hoje).total; r.status = 'pago';
  } else if (t === 'voltar') {
    if (s !== d.de || !VOLTAR.hasOwnProperty(s)) falha('Esta etapa já mudou. Confira a reserva.');
    r.status = VOLTAR[s];
    if (s === 'pago') { r.pagoEm = ''; r.pagoValor = ''; }
    if (s === 'saiu') { r.checkout = ''; r.forma = ''; }
    if (s === 'hospedado') r.checkin = '';
    if (r.status === 'pendente') { r.diaria = ''; r.diariaCrianca = ''; r.minimoUma = ''; }
  } else if (t === 'editar') {
    so(['pendente', 'aceita', 'hospedado', 'saiu'], 'Para corrigir, desfaça primeiro a última etapa.');
    var e = {}; ['nome', 'whatsapp', 'adultos', 'criancas', 'veiculo', 'entrada', 'saida'].forEach(function (k) { if (k in d) e[k] = d[k]; });
    campos(e, r);
    if (r.checkin && 'checkin' in d) r.checkin = d.checkin;
    if (r.checkout && 'checkout' in d) r.checkout = d.checkout;
    if (r.checkin && (!dataValida(r.checkin) || r.checkin > hoje)) falha('Confira a data do check-in.');
    if (r.checkout && (!dataValida(r.checkout) || r.checkout < r.checkin || r.checkout > hoje)) falha('Confira a data do check-out.');
  } else falha('Operação desconhecida.');
  estado.reservas[id] = r;
}
/* Aplica várias. feitas = {idOperacao:1} evita lançar duas vezes a mesma coisa. */
function processarOps(estado, ops, perfil, hoje, feitas) {
  return (ops || []).slice(0, 60).map(function (op) {
    var res = { id: op && String(op.id).slice(0, 40), ok: true };
    if (feitas[res.id]) return res;
    try { aplicarOp(estado, op, perfil, hoje); feitas[res.id] = 1; }
    catch (e) { if (!e.regra) throw e; res.ok = false; res.erro = e.message; }
    return res;
  });
}
/* Confere e arruma a chave Pix. O app só informa os dados: não gera cobrança. */
var TIPOS_PIX = { telefone: 'Celular', cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', aleatoria: 'Chave aleatória' };
function chavePix(tipo, v) {
  var n = String(v).replace(/\D/g, ''); v = String(v).trim();
  if (tipo === 'cpf') { if (n.length !== 11) falha('A chave CPF precisa ter 11 números.'); return n; }
  if (tipo === 'cnpj') { v = v.replace(/[^0-9A-Za-z]/g, '').toUpperCase(); if (v.length !== 14) falha('A chave CNPJ precisa ter 14 caracteres.'); return v; }
  if (tipo === 'telefone') return '+' + telefone(v);
  if (tipo === 'email') { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) falha('Confira o e-mail da chave Pix.'); return v.toLowerCase(); }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)) falha('A chave aleatória está incompleta. Copie e cole do aplicativo do banco.');
  return v.toLowerCase();
}
