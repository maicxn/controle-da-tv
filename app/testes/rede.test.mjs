import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarClientePc } from '../src/rede/clientePc.ts';
import { criarClienteTv } from '../src/rede/clienteTv.ts';
import { enderecoCurto, normalizarEndereco, subRede } from '../src/rede/enderecos.ts';
import { procurarTv } from '../src/rede/procurarTv.ts';
import { criarRepetidor } from '../src/rede/repetidor.ts';
import { desescapar, lerAppAtivo, lerApps, lerInfo } from '../src/rede/xmlTv.ts';
import { APPS, INFO, subir, tvFalsa } from './falsos.mjs';

const esperar = ms => new Promise(ok => setTimeout(ok, ms));

test('XML: apps, informações e app ativo', () => {
  assert.equal(lerApps(APPS).length, 5);
  assert.deepEqual(lerApps(APPS)[3], { id: '61322', nome: 'Filmes & Séries' });
  assert.deepEqual(lerInfo(INFO()), { serie: 'X00000TESTE1', nome: 'TV & Som', local: 'Quarto', ligada: true });
  assert.equal(lerInfo(INFO('DisplayOff')).ligada, false);
  assert.equal(lerInfo('<html>roteador</html>'), null);
  assert.equal(lerAppAtivo('<active-app><app id="tvinput.hdmi2" type="tvin">HDMI 2</app></active-app>'), 'tvinput.hdmi2');
  assert.equal(lerAppAtivo('<active-app><app>Roku</app></active-app>'), null);
  assert.equal(desescapar('&amp;lt; &#x41;'), '&lt; A');
});

test('TV: teclas, apps e atalhos usam as rotas certas', async t => {
  const tv = await tvFalsa();
  t.after(tv.fechar);
  const cliente = criarClienteTv(tv.base);
  await cliente.tecla('VolumeUp');
  await cliente.abrirApp('12');
  await cliente.abrirPc();
  await cliente.abrirNossaTela('http://192.168.0.20:8123');
  await cliente.abrirNossaTela('http://192.168.0.20:8123', { mac: null });
  await cliente.abrirNossaTela('http://192.168.0.20:8123', { mac: '020000000001', acordar: true, jogo: 'gta' });
  await cliente.abrirNossaTela('http://192.168.0.20:8123', { mac: '020000000001', acordar: true });
  await cliente.abrirNossaTela('http://192.168.0.20:8123', { mac: '020000000001', acordar: true, atalho: 'claude' });
  assert.deepEqual(tv.pedidos, [
    'POST /keypress/VolumeUp',
    'POST /launch/12',
    'POST /launch/tvinput.hdmi2',
    'POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123',
    'POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123',
    'POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123&mac=020000000001&acordar=1&jogo=gta',
    'POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123&mac=020000000001&acordar=1',
    'POST /launch/dev?servidor=http%3A%2F%2F192.168.0.20%3A8123&mac=020000000001&acordar=1&atalho=claude',
  ]);
  assert.deepEqual((await cliente.apps()).map(a => a.id), ['12', '61322']);
  assert.equal(await cliente.appAtivo(), '12');
  assert.equal(cliente.icone('12'), `${tv.base}/query/icon/12`);
});

test('TV: energia lê o estado antes e manda só um comando', async t => {
  const tv = await tvFalsa({ ligada: false });
  t.after(tv.fechar);
  const cliente = criarClienteTv(tv.base);
  assert.equal(await cliente.alternarEnergia(), true);
  assert.equal(await cliente.alternarEnergia(), false);
  assert.deepEqual(tv.pedidos.filter(p => p.startsWith('POST')), ['POST /keypress/PowerOn', 'POST /keypress/PowerOff']);
  tv.estado.status = 500;
  await assert.rejects(cliente.alternarEnergia());
  assert.equal(tv.pedidos.filter(p => p.startsWith('POST')).length, 2, 'sem saber o estado, não envia nada');
});

test('TV: erros viram frases curtas', async t => {
  const tv = await tvFalsa();
  const cliente = criarClienteTv(tv.base);
  await assert.rejects(cliente.abrirApp('999'), { message: 'Esse app não está instalado na TV.' });
  tv.estado.status = 403;
  await assert.rejects(cliente.tecla('Up'), { message: 'A TV bloqueou esse comando.' });
  await tv.fechar();
  await assert.rejects(cliente.tecla('Up'), { tipo: 'semContato', message: 'A TV não respondeu.' });
  const muda = await subir(() => {});
  t.after(muda.fechar);
  await assert.rejects(criarClienteTv(muda.base, 80).tecla('Up'), { tipo: 'demorou' });
  assert.equal(muda.pedidos.length, 1, 'não repete a tecla quando o prazo acaba');
});

test('TV: escrever manda uma letra por vez, na ordem', async t => {
  let juntas = 0, maximo = 0;
  const tv = await subir(async (req, res) => {
    maximo = Math.max(maximo, ++juntas);
    await esperar(5);
    juntas--;
    res.end();
  });
  t.after(tv.fechar);
  const cliente = criarClienteTv(tv.base);
  const enviado = async texto => {
    tv.pedidos.length = 0;
    await cliente.escrever(texto);
    return tv.pedidos.map(p => p.replace('POST /keypress/Lit_', ''));
  };
  assert.deepEqual(await enviado('aba 1'), ['a', 'b', 'a', '%20', '1']);
  assert.equal(maximo, 1, 'uma letra por vez');
  assert.deepEqual(await enviado('ãç'), ['%C3%A3', '%C3%A7']);
  assert.deepEqual(await enviado('a\u0303c\u0327'), ['%C3%A3', '%C3%A7'], 'acento separado vira uma letra só');
  assert.deepEqual(await enviado('&/?#%+'), ['%26', '%2F', '%3F', '%23', '%25', '%2B']);
  assert.deepEqual(await enviado('😀!'), ['%F0%9F%98%80', '!']);
  assert.deepEqual(await enviado('a\r\nb\nc'), ['a', '%20', 'b', '%20', 'c']);
  assert.deepEqual(await enviado('a\uD83Db'), ['a', 'b'], 'metade de emoji não derruba o envio');
  assert.deepEqual(await enviado(''), []);
});

test('TV: escrever que falha no meio diz o que falta', async t => {
  let falhar = true;
  const tv = await subir((req, res, pedidos) => {
    res.writeHead(falhar && pedidos.length === 3 ? 500 : 200);
    res.end();
  });
  t.after(tv.fechar);
  const cliente = criarClienteTv(tv.base);
  const erro = await cliente.escrever('é😀ção').catch(e => e);
  assert.equal(erro.falta, 'ção');
  assert.equal(erro.tipo, 'recusado');
  assert.equal(erro.status, 500);
  assert.equal(tv.pedidos.length, 3, 'para no primeiro erro');
  falhar = false;
  tv.pedidos.length = 0;
  await cliente.escrever(erro.falta);
  assert.deepEqual(tv.pedidos.map(p => decodeURIComponent(p.slice(19))), ['ç', 'ã', 'o']);
});

test('PC: jogos, cabeçalho e erros', async t => {
  const pc = await subir((req, res) => {
    const json = (status, corpo) => { res.writeHead(status); res.end(JSON.stringify(corpo)); };
    if (req.url === '/api/botoes') return json(200, { apps: [], jogos: [{ id: 'gta', nome: 'GTA' }, { id: 1 }] });
    if (req.headers['x-controle'] !== '1') return json(403, { erro: 'Acesso negado.' });
    if (req.url === '/api/jogo/gta') return json(200, { ok: 'Abrindo GTA na TV' });
    if (req.url === '/api/telas') return json(502, { erro: 'O monitor não voltou.' });
    if (req.url === '/api/tela') { res.writeHead(200); return res.end('<html>'); }
    json(404, { erro: 'Botão desconhecido.' });
  });
  const cliente = criarClientePc(pc.base);
  assert.deepEqual(await cliente.jogos(), { jogos: [{ id: 'gta', nome: 'GTA' }], atalhos: [], ultimoJogo: null });
  assert.equal(await cliente.abrirJogo('gta'), 'Abrindo GTA na TV');
  await assert.rejects(cliente.telasNormais(), { tipo: 'recusado', message: 'O monitor não voltou.' });
  await assert.rejects(cliente.nossaTela(), { message: 'O PC deu uma resposta inesperada.' });
  await pc.fechar();
  await assert.rejects(cliente.jogos(), { tipo: 'semContato', message: 'O PC não respondeu.' });
  const mudo = await subir(() => {});
  t.after(mudo.fechar);
  await assert.rejects(criarClientePc(mudo.base, { lista: 80 }).jogos(), { tipo: 'demorou' });
});

test('PC: último jogo, MAC e energia', async t => {
  let mac = '020000000001';
  const pc = await subir((req, res) => {
    const json = corpo => { res.writeHead(200); res.end(JSON.stringify(corpo)); };
    if (req.url === '/api/botoes') return json({ jogos: [], clima: null, ultimoJogo: { id: 'gta', quando: 'ontem' } });
    if (req.url === '/api/pc-info') return json({ mac });
    json({ ok: req.url });
  });
  const cliente = criarClientePc(pc.base);
  assert.deepEqual((await cliente.jogos()).ultimoJogo, { id: 'gta', quando: 'ontem' });
  assert.equal(await cliente.mac(), '020000000001');
  mac = '70:85&jogo=x';
  assert.equal(await cliente.mac(), null, 'MAC estranho não vai para a TV');
  pc.pedidos.length = 0;
  await cliente.boaNoite();
  await cliente.desligar();
  await cliente.cancelar();
  assert.deepEqual(pc.pedidos, ['POST /api/boa-noite', 'POST /api/desligar-pc', 'POST /api/cancelar']);
  await pc.fechar();
});

test('PC: responde() separa servidor antigo, PC desligado e PC dormindo', async t => {
  const antigo = await subir((req, res) => { res.writeHead(404); res.end('{"erro":"Não encontrado."}'); });
  assert.equal(await criarClientePc(antigo.base).responde(), true);
  await antigo.fechar();
  assert.equal(await criarClientePc(antigo.base).responde(), false);
  const mudo = await subir(() => {});
  t.after(mudo.fechar);
  assert.equal(await criarClientePc(mudo.base, { rapido: 80 }).responde(), false);
});

test('endereços digitados', () => {
  assert.equal(normalizarEndereco(' 192.168.0.10 ', 8060), 'http://192.168.0.10:8060');
  assert.equal(normalizarEndereco('192,168,0,10', 8060), 'http://192.168.0.10:8060');
  assert.equal(normalizarEndereco('http://10.0.0.2:9000/', 8060), 'http://10.0.0.2:9000');
  assert.equal(normalizarEndereco('meu-pc.local', 8123), 'http://meu-pc.local:8123');
  for (const ruim of ['', '192.168.0', '192.168.0.300', '8.8.8.8', 'exemplo.com', '192.168.0.1:99999', '192.168.0.1/x'])
    assert.equal(normalizarEndereco(ruim, 8060), null, ruim);
  assert.equal(enderecoCurto('http://192.168.0.10:8060', 8060), '192.168.0.10');
  assert.equal(subRede('http://192.168.0.10:8060'), '192.168.0.');
  assert.equal(subRede('0.0.0.0'), null);
});

test('procurar TV: acha pela série, separa as outras e cancela', async t => {
  const tv = await tvFalsa();
  t.after(tv.fechar);
  const base = { subRedes: ['127.0.0.'], porta: tv.porta, prazo: 250, lote: 64 };
  const achou = await procurarTv({ ...base, serie: 'X00000TESTE1' });
  assert.equal(achou.certa.endereco, tv.base);
  const avanco = [];
  const outra = await procurarTv({ ...base, serie: 'OUTRA', aoAvancar: f => avanco.push(f) });
  assert.equal(outra.certa, null);
  assert.deepEqual(outra.outras.map(o => o.endereco), [tv.base]);
  assert.equal(avanco.at(-1), 1);
  const parar = new AbortController();
  parar.abort();
  const antes = tv.pedidos.length;
  assert.deepEqual(await procurarTv({ ...base, serie: 'X', cancelar: parar.signal }), { certa: null, outras: [] });
  assert.equal(tv.pedidos.length, antes);
});

test('segurar repete sem acumular; soltar para; erro para', async () => {
  let vezes = 0, juntas = 0, maximo = 0;
  const r = criarRepetidor(async () => {
    vezes++; maximo = Math.max(maximo, ++juntas);
    await esperar(15);
    juntas--;
    return true;
  }, { espera: 60, intervalo: 5 });
  r.comecar(); await esperar(30); r.parar(); await esperar(80);
  assert.equal(vezes, 1, 'toque curto manda uma vez');
  r.comecar(); await esperar(250); r.parar();
  const aoSoltar = vezes;
  await esperar(80);
  assert.ok(aoSoltar >= 4, `repetiu (${aoSoltar})`);
  assert.equal(vezes, aoSoltar, 'nada sai depois de soltar');
  assert.equal(maximo, 1, 'um pedido por vez');
  let falhas = 0;
  const f = criarRepetidor(async () => { falhas++; return false; }, { espera: 5, intervalo: 5 });
  f.comecar(); await esperar(50);
  assert.equal(falhas, 1);
});

test('PC: monitores, som e atalhos', async t => {
  const pc = await subir((req, res) => {
    const json = corpo => res.end(JSON.stringify(corpo));
    if (req.url === '/api/botoes') return json({ jogos: [], atalhos: [{ id: 'claude', nome: 'Claude', abrir: 'x' }, { id: 2 }] });
    if (req.url === '/api/monitores') return json({ monitores: [{ id: 'TPV0000', nome: 'TV', ligado: true, principal: false }, { nome: 'sem id' }] });
    if (req.url === '/api/som') return json({ saidas: [{ id: 'a', nome: 'TV', padrao: true }], anterior: { id: 'b', nome: 'Fone' }, programas: null });
    if (req.url.endsWith('/desligar')) { res.statusCode = 409; return json({ erro: 'Este é o único monitor ligado.' }); }
    json({ ok: 'feito' });
  });
  t.after(pc.fechar);
  const cliente = criarClientePc(pc.base);
  assert.deepEqual((await cliente.jogos()).atalhos, [{ id: 'claude', nome: 'Claude' }]);
  assert.deepEqual(await cliente.monitores(), [{ id: 'TPV0000', nome: 'TV', ligado: true, principal: false }]);
  assert.deepEqual(await cliente.som(), { saidas: [{ id: 'a', nome: 'TV', padrao: true }], anterior: { id: 'b', nome: 'Fone' }, programas: null });
  pc.pedidos.length = 0;
  await assert.rejects(cliente.mudarMonitor('TPV0000', false), { message: 'Este é o único monitor ligado.', status: 409 });
  await cliente.mudarMonitor('TPV0000', true);
  await cliente.religarMonitores();
  await cliente.trocarSom('a');
  await cliente.trocarSomDoPrograma('chrome', 'padrao');
  await cliente.abrirAtalho('claude');
  assert.deepEqual(pc.pedidos, ['POST /api/monitor/TPV0000/desligar', 'POST /api/monitor/TPV0000/ligar', 'POST /api/monitor/todos/ligar',
    'POST /api/som/a', 'POST /api/som/app/chrome/padrao', 'POST /api/atalho/claude']);
});
