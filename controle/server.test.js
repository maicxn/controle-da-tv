// node --test   (usa uma TV falsa; nao toca na TV nem nas telas)
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { juntarEnv, criarServidor, criarTv, criarVigia, redeLocal, lerAutomatica, lerEntrada } = require('./server.js');
const { criarUltimoJogo, criarClima, criarPendente, criarGuarda, quando } = require('./recursos.js');

const ouvir = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

async function montar(t, { limitada = true, semTela = false, config = {}, recursos } = {}) {
  const feito = [];
  const fake = http.createServer((q, r) => {
    if (q.url === '/query/apps') {
      r.statusCode = limitada ? 403 : 200;
      return r.end('<apps><app id="tvinput.hdmi2" type="tvin">HDMI 2</app><app id="99" type="appl" version="1">A &amp; B</app><app id="773622" type="appl">Backdrops</app></apps>');
    }
    feito.push(q.method + ' ' + q.url);
    r.statusCode = q.url === '/launch/12' || (semTela && q.url.startsWith('/launch/dev')) ? 404 : 200;
    r.end();
  });
  const portaTv = await ouvir(fake);
  // O servidor usa a porta 8060 fixa; aqui o fetch e redirecionado para a TV falsa.
  const original = globalThis.fetch;
  globalThis.fetch = (u, o) => original(String(u).replace('192.168.0.10:8060', `127.0.0.1:${portaTv}`), o);
  const srv = criarServidor({
    porta: 8123, tvIp: '192.168.0.10', entradaPc: 'tvinput.hdmi2', ocultarApps: ['773622'],
    apps: [{ id: '773622', nome: 'Backdrops' }, { id: '837', nome: 'YouTube' }, { id: '12', nome: 'Netflix' }],
    jogos: [{ id: 'fc', nome: 'FC', abrir: 'steam://x' }, { id: 'gta', nome: 'GTA', abrir: 'gta://x' }],
    ...config,
  }, { telas: async a => { feito.push('telas ' + a); return 'ok'; }, abrir: async j => { feito.push('abrir ' + j.abrir); },
    suspender: async () => { feito.push('suspender'); }, desligar: async () => { feito.push('desligar'); } }, undefined, recursos);
  const porta = await ouvir(srv);
  t.after(() => { globalThis.fetch = original; srv.closeAllConnections(); srv.close(); fake.closeAllConnections(); fake.close(); });
  const post = (rota, h = { 'x-controle': '1' }) => original(`http://127.0.0.1:${porta}/api/${rota}`, { method: 'POST', headers: h });
  const botoes = async () => (await original(`http://127.0.0.1:${porta}/api/botoes`)).json();
  return { feito, post, botoes, porta, get: rota => original(`http://127.0.0.1:${porta}/api/${rota}`) };
}

test('tecla permitida vai para a TV; outra e recusada', async t => {
  const { feito, post } = await montar(t);
  assert.equal((await post('tecla/Up')).status, 200);
  assert.equal((await post('tecla/FactoryReset')).status, 404);
  assert.deepEqual(feito, ['POST /keypress/Up']);
});

test('jogo: muda a entrada, depois a tela, depois abre', async t => {
  const { feito, post } = await montar(t);
  assert.equal((await post('jogo/fc')).status, 200);
  assert.deepEqual(feito, ['POST /launch/tvinput.hdmi2', 'telas tv', 'abrir steam://x']);
  assert.equal((await post('jogo/outro')).status, 404);
});

test('sem o cabecalho proprio nada e executado', async t => {
  const { feito, post } = await montar(t);
  assert.equal((await post('jogo/fc', {})).status, 403);
  assert.deepEqual(feito, []);
});

test('host desconhecido e recusado', async t => {
  const { porta } = await montar(t);
  const status = await new Promise(ok => http.get({ port: porta, host: '127.0.0.1', headers: { host: 'site.mau' } }, r => { r.resume(); ok(r.statusCode); }));
  assert.equal(status, 403);
});

test('app nao instalado gera mensagem clara', async t => {
  const { post } = await montar(t);
  const r = await post('app/12');
  assert.equal(r.status, 502);
  assert.match((await r.json()).erro, /não está instalado/);
});

test('apps: lista fixa no modo limitado, lista real quando liberada', async t => {
  const a = await (await montar(t)).botoes();
  assert.equal(a.completa, false);
  assert.equal(a.apps[0].nome, 'YouTube');
});

test('apps: lista real quando liberada, sem os ocultos', async t => {
  const b = await (await montar(t, { limitada: false })).botoes();
  assert.deepEqual(b.apps, [{ id: '99', nome: 'A & B' }]);
});

test('so aceita rede local', () => {
  assert.ok(redeLocal('::ffff:192.168.0.20'));
  assert.ok(!redeLocal('8.8.8.8'));
});

const redes = t => t.mock.method(os, 'networkInterfaces', () => ({
  vpn: [{ family: 'IPv4', internal: false, address: '172.20.0.1', netmask: '255.255.240.0', mac: '02:00:00:00:00:01' }],
  wifi: [{ family: 'IPv4', internal: false, address: '192.168.0.20', netmask: '255.255.255.0', mac: '02:00:00:00:00:01' }],
}));

test('tela: abre o nosso canal com o IP da rede da TV', async t => {
  redes(t);
  const { feito, post } = await montar(t);
  assert.equal((await post('tela')).status, 200);
  assert.deepEqual(feito, ['POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123&mac=020000000001']);
});

test('tela nao instalada gera mensagem propria', async t => {
  redes(t);
  const { post } = await montar(t, { semTela: true });
  assert.equal((await (await post('tela')).json()).erro, 'A nossa tela não está instalada na TV.');
});

// TV falsa em memoria com relogio proprio: "esperar" so avanca a hora.
function vigiar({ modo = 'DisplayOff', abreNa = 1, ...opcoes } = {}) {
  const e = { modo, uptime: 5000, app: '', fora: false, abreNa, aberturas: 0, buscas: 0, hora: 1e6, log: [] };
  const tv = async (_, rota) => {
    if (e.fora) throw new Error('fora do ar');
    return rota === '/query/active-app' ? e.app === 'home' ? '<app id="562859" type="home">Home</app>' : `<app id="${e.app}" type="appl">x</app>` : `<uptime>${e.uptime}</uptime><power-mode>${e.modo}</power-mode>`;
  };
  tv.outroAppEm = tv.desligouEm = -Infinity;
  tv.procurar = async () => { e.buscas++; return false; };
  tv.abrirTela = async () => { if (++e.aberturas >= e.abreNa) e.app = 'dev'; };
  const vigia = criarVigia(tv, { agora: () => e.hora, esperar: async ms => { e.hora += ms; e.aoEsperar?.(); }, registrar: m => e.log.push(m), ...opcoes });
  const passos = async (n = 1) => { while (n--) { await vigia.passo(); e.hora += 3000; } };
  return { e, tv, passos };
}

test('vigia: ligar a TV abre uma vez e nao reabre quando o usuario sai', async () => {
  const { e, passos } = vigiar();
  await passos(2);
  assert.equal(e.aberturas, 0);
  e.modo = 'PowerOn';
  await passos(3);
  assert.equal(e.aberturas, 1);
  e.app = '12';
  await passos(20);
  assert.equal(e.aberturas, 1);
  e.modo = 'Ready'; await passos();
  e.modo = 'PowerOn'; await passos();
  assert.equal(e.aberturas, 2);
});

test('vigia: iniciar com a TV ligada nao abre', async () => {
  const { e, passos } = vigiar({ modo: 'PowerOn' });
  e.uptime = 30;
  await passos(5);
  assert.equal(e.aberturas, 0);
});

test('vigia: queda de rede nao abre; TV reiniciada abre', async () => {
  const { e, passos } = vigiar({ modo: 'PowerOn' });
  await passos();
  e.fora = true; await passos(5);
  e.fora = false; await passos(3);
  assert.equal(e.aberturas, 0);
  e.fora = true; await passos(5);
  e.fora = false; e.uptime = 40; await passos(3);
  assert.equal(e.aberturas, 1);
});

test('vigia: espera profunda sem resposta e depois ligada abre', async () => {
  const { e, passos } = vigiar();
  await passos();
  e.fora = true; await passos(100);
  e.fora = false; e.modo = 'PowerOn'; await passos();
  assert.equal(e.aberturas, 1);
});

test('vigia: fora do ar registra uma vez e busca no maximo uma vez por minuto', async () => {
  const { e, passos } = vigiar();
  await passos();
  e.log.length = 0; e.fora = true;
  await passos(40); // 2 minutos
  assert.deepEqual(e.log, ['A TV parou de responder.']);
  assert.equal(e.buscas, 2);
});

test('vigia: repete ate o canal abrir e desiste em 20 s', async () => {
  const a = vigiar({ abreNa: 4 });
  await a.passos(); a.e.modo = 'PowerOn'; await a.passos(3);
  assert.equal(a.e.aberturas, 4);
  const b = vigiar({ abreNa: Infinity });
  await b.passos(); b.e.modo = 'PowerOn'; await b.passos(10);
  assert.equal(b.e.aberturas, 10);
});

test('vigia: desligar durante as tentativas para de abrir', async () => {
  const { e, passos } = vigiar({ abreNa: Infinity });
  await passos(); e.modo = 'PowerOn';
  e.aoEsperar = () => { e.modo = 'DisplayOff'; };
  await passos(3);
  assert.equal(e.aberturas, 1);
});

test('vigia: escolha feita no celular vale mais que a nossa tela', async () => {
  const a = vigiar();
  await a.passos(); a.tv.outroAppEm = a.e.hora; a.e.modo = 'PowerOn'; await a.passos(3);
  assert.equal(a.e.aberturas, 0);
  const b = vigiar({ abreNa: Infinity });
  await b.passos(); b.e.modo = 'PowerOn';
  b.e.aoEsperar = () => { b.tv.outroAppEm = b.e.hora; };
  await b.passos(3);
  assert.equal(b.e.aberturas, 1);
});

test('vigia: PC que dormiu nao interrompe a TV ja ligada', async () => {
  const { e, passos } = vigiar();
  await passos();
  e.hora += 3600e3; e.modo = 'PowerOn'; await passos(3);
  assert.equal(e.aberturas, 0);
});

test('tv: abrir jogo ou app marca a escolha; a nossa tela nao', async t => {
  redes(t);
  t.mock.method(globalThis, 'fetch', async () => new Response(''));
  const tv = criarTv({ tvIp: '192.168.0.10', porta: 8123 });
  await tv.abrirTela();
  assert.equal(tv.outroAppEm, -Infinity);
  await tv('POST', '/launch/tvinput.hdmi2');
  assert.ok(tv.outroAppEm > 0);
});

test('vigia: TV acesa por um app aberto direto nela nao e coberta', async () => {
  const { e, passos } = vigiar();
  await passos();
  e.app = '12'; e.modo = 'PowerOn';
  await passos(5);
  assert.equal(e.aberturas, 0);
});

// ---------- Home volta para a nossa tela ----------

async function comHome(app = '12', opcoes) {
  const v = vigiar({ modo: 'PowerOn', homeVolta: true, ...opcoes });
  v.e.app = app;
  await v.passos(2);
  return v;
}

test('home: sair de um app para home reabre a nossa tela', async () => {
  const { e, passos } = await comHome();
  e.app = 'home'; await passos();
  assert.equal(e.aberturas, 1);
  assert.equal(e.app, 'dev');
  await passos(20);
  assert.equal(e.aberturas, 1);
});

test('home: desligado no config ou TV ja em home na partida nao abre', async () => {
  const a = await comHome('12', { homeVolta: false });
  a.e.app = 'home'; await a.passos(5);
  assert.equal(a.e.aberturas, 0);
  const b = await comHome('home');
  await b.passos(5);
  assert.equal(b.e.aberturas, 0);
});

test('home: de novo em ate 10 s e respeitado ate algo ficar aberto mais de 10 s', async () => {
  const { e, passos } = await comHome();
  e.app = 'home'; await passos(2);
  e.app = 'home'; await passos(10);
  assert.equal(e.aberturas, 1, 'respeitou');
  e.app = '837'; await passos(2);
  e.app = 'home'; await passos(5);
  assert.equal(e.aberturas, 1, 'app rapido nao rearma');
  e.app = '837'; await passos(6);
  e.app = 'home'; await passos();
  assert.equal(e.aberturas, 2, 'rearmou');
});

test('home: depois de 10 s na nossa tela, Home reabre de novo', async () => {
  const { e, passos } = await comHome();
  e.app = 'home'; await passos(6);
  e.app = 'home'; await passos();
  assert.equal(e.aberturas, 2);
});

test('home: passagem rapida ao trocar de app nao conta', async () => {
  const { e, passos } = await comHome();
  e.app = 'home';
  e.aoEsperar = () => { e.app = '837'; };
  await passos(5);
  assert.equal(e.aberturas, 0);
  assert.equal(e.app, '837');
});

test('home: app recem-pedido tem a vez; se nao abrir, a nossa tela volta', async () => {
  const { e, tv, passos } = await comHome();
  tv.outroAppEm = e.hora; e.app = 'home'; await passos(3);
  assert.equal(e.aberturas, 0);
  await passos(3);
  assert.equal(e.aberturas, 1);
});

test('home: desligar a TV em home nunca a acende de novo', async () => {
  const a = await comHome();
  a.e.app = 'home'; a.e.aoEsperar = () => { a.e.modo = 'DisplayOff'; };
  await a.passos(10);
  assert.equal(a.e.aberturas, 0);
  const b = await comHome();
  b.tv.desligouEm = b.e.hora; b.e.app = 'home'; await b.passos();
  b.e.modo = 'DisplayOff'; await b.passos(10);
  assert.equal(b.e.aberturas, 0);
});

test('home: PC que dormiu ou TV fora do ar nao disparam', async () => {
  const a = await comHome();
  a.e.hora += 3600e3; a.e.app = 'home'; await a.passos(5);
  assert.equal(a.e.aberturas, 0);
  const b = await comHome();
  b.e.fora = true; await b.passos(10);
  b.e.fora = false; b.e.app = 'home'; await b.passos(5);
  assert.equal(b.e.aberturas, 0);
});

test('home: ligar a TV abre uma vez so, e Home logo depois volta', async () => {
  const { e, passos } = vigiar({ homeVolta: true });
  e.app = 'home'; await passos(2);
  e.modo = 'PowerOn'; await passos(5);
  assert.equal(e.aberturas, 1);
  e.app = 'home'; await passos();
  assert.equal(e.aberturas, 2);
});

test('home: falha ao abrir nao repete sem parar', async () => {
  const { e, tv, passos } = await comHome();
  tv.abrirTela = async () => { e.aberturas++; throw new Error('404'); };
  e.app = 'home'; await passos(10);
  assert.equal(e.aberturas, 1);
});

// ---------- Energia, modo jogo, clima ----------

// Relogio falso: "andar" dispara o que venceu.
function relogioFalso(hora = new Date(2027, 0, 10, 20).getTime()) {
  const r = {
    hora, marcados: new Set(),
    agora: () => r.hora,
    depois: (ms, f) => { const x = { em: r.hora + ms, f }; r.marcados.add(x); return () => r.marcados.delete(x); },
    andar: async ms => {
      r.hora += ms;
      for (const x of [...r.marcados]) if (x.em <= r.hora) { r.marcados.delete(x); await x.f(); }
    },
  };
  return r;
}

async function comEnergia(t, config) {
  const r = relogioFalso(), log = [];
  const registrar = m => log.push(m);
  const recursos = { pendente: criarPendente({ ...r, registrar }), ultimoJogo: criarUltimoJogo({ agora: r.agora }), registrar };
  return { r, log, ...await montar(t, { config, recursos }) };
}

test('boa noite: responde na hora, espera 15 s, apaga a TV e suspende', async t => {
  const { r, post, feito } = await comEnergia(t);
  const d = await (await post('boa-noite')).json();
  assert.match(d.ok, /^Boa noite! .*dorme/);
  await r.andar(14999);
  assert.deepEqual(feito, []);
  await r.andar(1);
  assert.deepEqual(feito, ['POST /keypress/PowerOff', 'suspender']);
});

test('boa noite: config pode desligar o PC', async t => {
  const { r, post, feito } = await comEnergia(t, { boaNoite: 'desligar' });
  assert.match((await (await post('boa-noite')).json()).ok, /desligam/);
  await r.andar(15000);
  assert.deepEqual(feito, ['POST /keypress/PowerOff', 'desligar']);
});

test('boa noite: TV fora do ar nao impede o PC', async t => {
  const { r, post, feito, log } = await comEnergia(t);
  await post('boa-noite');
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('sem rede'); });
  await r.andar(15000);
  assert.deepEqual(feito, ['suspender']);
  assert.equal(log.length, 1);
});

test('desligar o PC nao mexe na TV; o pedido novo substitui o anterior', async t => {
  const { r, post, feito } = await comEnergia(t);
  await post('boa-noite');
  await r.andar(5000);
  await post('desligar-pc');
  await r.andar(14000);
  assert.deepEqual(feito, []);
  await r.andar(1000);
  assert.deepEqual(feito, ['desligar']);
});

test('cancelar desmarca; sem pendente, avisa', async t => {
  const { r, post, feito } = await comEnergia(t);
  await post('boa-noite');
  assert.match((await (await post('cancelar')).json()).ok, /^Cancelado/);
  await r.andar(60000);
  assert.deepEqual(feito, []);
  assert.match((await (await post('cancelar')).json()).ok, /Não havia/);
});

test('energia: PC que dormiu durante a espera nao desliga ao acordar', async t => {
  const { r, post, feito } = await comEnergia(t);
  await post('desligar-pc');
  await r.andar(8 * 3600e3);
  assert.deepEqual(feito, []);
});

test('energia: sem o cabecalho ou por GET nada e marcado', async t => {
  const { r, post, get, feito } = await comEnergia(t);
  for (const rota of ['boa-noite', 'desligar-pc', 'cancelar', 'modo-jogo']) {
    assert.equal((await post(rota, {})).status, 403);
    assert.equal((await get(rota)).status, 404);
  }
  await r.andar(60000);
  assert.deepEqual(feito, []);
});

test('modo jogo: o primeiro da lista, depois o ultimo aberto', async t => {
  const { r, post, feito, botoes } = await comEnergia(t);
  assert.equal((await botoes()).ultimoJogo, null);
  assert.deepEqual(await (await post('modo-jogo')).json(), { ok: 'Abrindo FC na TV' });
  await post('jogo/gta');
  await r.andar(24 * 3600e3);
  assert.deepEqual((await botoes()).ultimoJogo, { id: 'gta', quando: 'ontem' });
  feito.length = 0;
  await post('modo-jogo');
  assert.deepEqual(feito, ['POST /launch/tvinput.hdmi2', 'telas tv', 'abrir gta://x']);
});

test('modo jogo: sem jogos avisa; jogo que saiu do config e ignorado', async t => {
  const recursos = { ultimoJogo: criarUltimoJogo() };
  recursos.ultimoJogo.gravar('velho');
  const a = await montar(t, { recursos });
  assert.equal((await a.botoes()).ultimoJogo, null);
  const b = await montar(t, { config: { jogos: [] } });
  assert.match((await (await b.post('modo-jogo')).json()).erro, /Nenhum jogo/);
});

test('ultimo jogo: fica no arquivo; arquivo estragado nao quebra', t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'controle-'));
  t.after(() => fs.rmSync(pasta, { recursive: true }));
  const arquivo = path.join(pasta, 'estado.json');
  criarUltimoJogo({ arquivo }).gravar('fc');
  assert.equal(criarUltimoJogo({ arquivo }).ler().id, 'fc');
  fs.writeFileSync(arquivo, '{');
  assert.equal(criarUltimoJogo({ arquivo }).ler(), null);
  const log = [];
  const semPasta = criarUltimoJogo({ arquivo: path.join(pasta, 'nao', 'x.json'), registrar: m => log.push(m) });
  semPasta.gravar('fc');
  assert.equal(semPasta.ler().id, 'fc');
  assert.equal(log.length, 1);
});

test('quando: por dia do calendario', () => {
  const em = (...a) => new Date(2027, 0, ...a).getTime();
  assert.equal(quando(em(10, 23, 50), em(11, 0, 10)), 'agora há pouco');
  assert.equal(quando(em(10, 9), em(10, 22)), 'hoje');
  assert.equal(quando(em(10, 22), em(11, 8)), 'ontem');
  assert.equal(quando(em(8, 22), em(11, 8)), 'há 3 dias');
});

test('pc-info devolve o MAC da rede da TV', async t => {
  redes(t);
  const { get } = await montar(t);
  assert.deepEqual(await (await get('pc-info')).json(), { mac: '020000000001' });
});

function comClima(config = { cidade: 'X', latitude: -23, longitude: -46 }) {
  const r = relogioFalso();
  const e = { ...r, pedidos: [], resposta: () => Response.json({ current: { temperature_2m: 24.4, weather_code: 3 } }) };
  const clima = criarClima(config, { agora: r.agora, registrar() {}, buscar: async u => { e.pedidos.push(u); return e.resposta(); } });
  return { r, e, clima };
}

test('clima: busca em segundo plano, traduz e guarda por 15 min', async () => {
  const { r, e, clima } = comClima();
  assert.equal(clima.atual(), null, 'nao espera a rede');
  await new Promise(setImmediate);
  assert.deepEqual(clima.atual(), { temp: 24, texto: 'Nublado', cidade: 'X' });
  assert.match(e.pedidos[0], /latitude=-23&longitude=-46/);
  r.hora += 14 * 60000; clima.atual();
  assert.equal(e.pedidos.length, 1);
  r.hora += 60000; clima.atual();
  assert.equal(e.pedidos.length, 2);
});

test('clima: falha vira null e espera 1 min; valor velho nao aparece', async () => {
  const { r, e, clima } = comClima();
  await clima.atualizar();
  r.hora += 15 * 60000;
  e.resposta = () => new Response('', { status: 500 });
  await clima.atualizar();
  assert.equal(clima.atual(), null);
  assert.equal(e.pedidos.length, 2);
  e.resposta = () => Response.json({ current: { temperature_2m: 20, weather_code: 0 } });
  r.hora += 60000; await clima.atualizar();
  assert.equal(clima.atual().texto, 'Céu limpo');
  r.hora += 8 * 3600e3;
  assert.equal(clima.atual(), null);
});

test('clima: sem config nao usa a rede; rede presa nao atrasa os botoes', async t => {
  const a = comClima(null);
  await a.clima.atualizar();
  assert.equal(a.clima.atual(), null);
  assert.equal(a.e.pedidos.length, 0);
  const clima = criarClima({ latitude: 1, longitude: 1 }, { buscar: () => new Promise(() => {}) });
  const { botoes } = await montar(t, { recursos: { clima } });
  assert.equal((await botoes()).clima, null);
});

// ---------- PC ligado sem pedido ----------

// Tudo falso: registro, hora da entrada, relogio e bloqueio.
function comGuarda({ ligada = true, automatica = true, entrouHa = 20000, lerEntrada } = {}) {
  const r = relogioFalso(), log = [], bloqueios = [];
  const entrada = r.hora - entrouHa;
  const guarda = criarGuarda({ ligada, agora: r.agora, depois: r.depois, registrar: m => log.push(m),
    lerAutomatica: async () => { if (automatica instanceof Error) throw automatica; return automatica; },
    lerEntrada: lerEntrada || (async () => entrada), bloquear: async () => { bloqueios.push(r.hora); } });
  return { r, log, bloqueios, guarda };
}

test('guarda: sem pedido, bloqueia uma vez aos 12 s de servidor no ar', async () => {
  const { r, bloqueios, guarda } = comGuarda();
  const escutando = guarda.iniciar();
  await r.andar(5000);
  escutando();
  await r.andar(11999);
  assert.equal(bloqueios.length, 0);
  await r.andar(1);
  await r.andar(3600e3);
  assert.equal(bloqueios.length, 1);
});

test('guarda: pedido pela rota a tempo deixa aberto; sem o cabecalho nao vale', async t => {
  for (const [cabecalho, status, total] of [[{ 'x-controle': '1' }, 200, 0], [{}, 403, 1]]) {
    const { r, bloqueios, guarda } = comGuarda();
    const { post, get, feito } = await montar(t, { recursos: { guarda } });
    guarda.iniciar()();
    await r.andar(11000);
    assert.equal((await get('acordei')).status, 404);
    assert.equal((await post('acordei', cabecalho)).status, status);
    await r.andar(1000);
    assert.equal(bloqueios.length, total);
    assert.deepEqual(feito, []);
  }
});

test('guarda: aviso atrasado so e registrado', async () => {
  const { r, log, bloqueios, guarda } = comGuarda();
  guarda.iniciar()();
  await r.andar(12000);
  guarda.acordei();
  assert.equal(bloqueios.length, 1);
  assert.match(log.at(-1), /depois do bloqueio/);
});

test('guarda: nao bloqueia sem entrada automatica, com logon antigo, desligada ou registro ilegivel', async () => {
  for (const caso of [{ automatica: false }, { entrouHa: 180000 }, { entrouHa: 8 * 3600e3 }, { ligada: false }, { automatica: new Error('x') }]) {
    const { r, log, bloqueios, guarda } = comGuarda(caso);
    guarda.iniciar()();
    await r.andar(60000);
    assert.equal(bloqueios.length, 0);
    assert.match(log[0], /não se aplica/);
  }
});

test('guarda: entrada automatica confirmada e horario ilegivel bloqueia, mas o pedido ainda vale', async () => {
  for (const lerEntrada of [async () => { throw new Error('x'); }, async () => NaN, async () => Infinity]) {
    const a = comGuarda({ lerEntrada });
    a.guarda.iniciar()(); await a.r.andar(12000);
    assert.equal(a.bloqueios.length, 1);
    const b = comGuarda({ lerEntrada });
    b.guarda.iniciar()(); b.guarda.acordei(); await b.r.andar(12000);
    assert.equal(b.bloqueios.length, 0);
  }
});

test('guarda: leitura lenta nao muda a idade da entrada, e o bloqueio espera por ela', async () => {
  let responder;
  const { r, bloqueios, guarda } = comGuarda({ lerEntrada: () => new Promise(ok => { responder = ok; }) });
  const entrada = r.hora - 170000;
  guarda.iniciar()();
  await new Promise(setImmediate);
  const fim = r.andar(15000);
  assert.equal(bloqueios.length, 0);
  responder(entrada);
  await fim;
  assert.equal(bloqueios.length, 1);
});

test('guarda: falha ao bloquear e registrada', async () => {
  const r = relogioFalso(), log = [];
  criarGuarda({ ligada: true, agora: r.agora, depois: r.depois, registrar: m => log.push(m), lerAutomatica: async () => true,
    lerEntrada: async () => r.hora, bloquear: async () => { throw new Error('negado'); } }).iniciar()();
  await r.andar(12000);
  assert.match(log.at(-1), /Não consegui bloquear a tela: negado/);
});

test('leitura do registro: 1, 0, ausente e falha; so pede AutoAdminLogon', async () => {
  const pedidos = [];
  const com = (erro, saida) => (exe, args, _, f) => { pedidos.push([exe, ...args].join(' ')); f(erro, saida); };
  const linha = v => `\r\nHKEY_LOCAL_MACHINE\\x\r\n    AutoAdminLogon    REG_SZ    ${v}\r\n\r\n`;
  assert.equal(await lerAutomatica(com(null, linha('1'))), true);
  assert.equal(await lerAutomatica(com(null, linha('0'))), false);
  assert.equal(await lerAutomatica(com(null, linha('10'))), false);
  assert.equal(await lerAutomatica(com({ code: 1 }, '')), false);
  await assert.rejects(lerAutomatica(com({ code: 'ENOENT' }, '')));
  assert.ok(pedidos.every(p => /^reg\.exe query .*\/v AutoAdminLogon \/reg:64$/.test(p)));
});

test('leitura da entrada: so aceita um horario inteiro', async () => {
  const com = (erro, saida) => (exe, args, _, f) => f(erro, saida);
  assert.equal(await lerEntrada(com(null, '1798764956123\r\n')), 1798764956123);
  await assert.rejects(lerEntrada(com(null, '')));
  await assert.rejects(lerEntrada(com(new Error('tempo'), '1798764956123')));
});

test('o .env completa o config.json sem apagar o que falta nele', () => {
  const config = { porta: 8123, tvIp: '192.168.0.9', jogos: [] };
  assert.deepEqual(juntarEnv(config, {}), config);
  assert.deepEqual(juntarEnv(config, { TV_IP: '192.168.0.10', TV_SERIE: 'X1', CLIMA_CIDADE: 'Recife', CLIMA_LATITUDE: '-8.05', CLIMA_LONGITUDE: '-34.9' }),
    { ...config, tvIp: '192.168.0.10', tvSerie: 'X1', clima: { cidade: 'Recife', latitude: -8.05, longitude: -34.9 } });
});
