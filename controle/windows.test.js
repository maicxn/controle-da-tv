// node --test   (Windows e TV falsos: nao muda tela, janela nem som)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarServidor } = require('./server.js');
const { chamarWindows, criarMonitores, criarSom, abrirAtalho, comIds } = require('./windows.js');

const TV = '11111111-1111-1111-1111-111111111111', FONE = '22222222-2222-2222-2222-222222222222';
const apelidos = { '32S5135': 'TV', 'LG ULTRAGEAR': 'LG UltraGear', 'Alto-falantes': 'Fone' };
const modo = (largura, altura, hzNum) => ({ largura, altura, hzNum, hzDen: 1, sinal: `sinal-${hzNum}` });

function windowsFalso() {
  const w = {
    chamadas: [], falhar: {}, ignorar: false,
    telas: [
      { caminho: '#GSM5C1A#UID1#', codigo: 'GSM5C1A', nome: 'LG ULTRAGEAR', ligado: true, x: 0, y: 0, modo: modo(1920, 1080, 144) },
      { caminho: '#SAM7304#UID2#', codigo: 'SAM7304', nome: 'Odyssey G30B', ligado: true, x: -1920, y: 7, modo: modo(1920, 1080, 60) },
      { caminho: '#TPV0000#UID3#', codigo: 'TPV0000', nome: '32S5135', ligado: true, x: -645, y: -768, modo: modo(1360, 768, 59) },
    ],
    som: {
      saidas: [{ id: TV, nome: '32S5135 (NVIDIA High Definition Audio)', padrao: false }, { id: FONE, nome: 'Alto-falantes (High Definition Audio Device)', padrao: true }],
      programas: [{ exe: 'C:\\Jogos\\Meu Jogo.exe', nome: 'Meu Jogo', saida: '', pids: [1] }], porPrograma: '',
    },
  };
  w.chamar = async (acao, { dados, id } = {}) => {
    w.chamadas.push(acao);
    if (w.falhar[acao]) throw new Error(w.falhar[acao]);
    if (acao === 'aplicar' && !w.ignorar) for (const t of w.telas) {
      const p = dados.find(d => d.caminho === t.caminho);
      t.ligado = !!p;
      if (p) Object.assign(t, { x: p.x, y: p.y, modo: p.modo ?? t.modo }); else Object.assign(t, { x: 0, y: 0, modo: null });
    }
    if (acao === 'estender') w.telas.forEach(t => { t.ligado = true; });
    if (acao === 'som') return structuredClone(w.som);
    if (acao === 'som-padrao') w.som.saidas.forEach(s => { s.padrao = s.id === id; });
    if (acao === 'som-programa') w.som.programas.find(p => p.exe === dados).saida = id || '';
    return acao.startsWith('som') ? true : structuredClone(w.telas);
  };
  return w;
}
const pastaDe = t => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'controle-')); t.after(() => fs.rmSync(p, { recursive: true })); return p; };
const criar = (t, w, mais = {}) => { const p = pastaDe(t); return { p, opcoes: { chamar: w.chamar, apelidos, arquivo: path.join(p, 'm.json'), arquivoJogo: path.join(p, 'jogo.txt'), esperar: async () => {}, ...mais } }; };

test('monitores: nomes amigaveis, id estavel e desligado continua na lista', async t => {
  const w = windowsFalso(), m = criarMonitores(criar(t, w).opcoes);
  await m.mudar('TPV0000', false);
  assert.deepEqual(await m.listar(), [
    { id: 'GSM5C1A', nome: 'LG UltraGear', ligado: true, principal: true },
    { id: 'SAM7304', nome: 'Odyssey G30B', ligado: true, principal: false },
    { id: 'TPV0000', nome: 'TV', ligado: false, principal: false },
  ]);
});

test('monitores: dois do mesmo modelo ganham ids diferentes', () => {
  assert.deepEqual(comIds([{ codigo: 'A', caminho: '#A#x&UID1#' }, { codigo: 'A', caminho: '#A#x&UID2#' }]).map(m => m.id), ['A-UID1', 'A-UID2']);
});

test('monitores: desligar todos menos um e religar em qualquer ordem volta ao que era', async t => {
  const ids = ['GSM5C1A', 'SAM7304', 'TPV0000'];
  for (const fica of ids) for (const inverter of [false, true]) {
    const w = windowsFalso(), antes = structuredClone(w.telas), { opcoes } = criar(t, w), m = criarMonitores(opcoes);
    const saem = ids.filter(i => i !== fica);
    for (const id of saem) await m.mudar(id, false);
    const so = w.telas.find(x => x.ligado);
    assert.deepEqual([so.codigo, so.x, so.y], [fica, 0, 0]);
    // Outro processo: a foto vem do arquivo, como depois de reiniciar o PC.
    const m2 = criarMonitores(opcoes);
    for (const id of inverter ? saem.reverse() : saem) await m2.mudar(id, true);
    assert.deepEqual(w.telas, antes, `${fica} ${inverter}`);
  }
});

test('monitores: o ultimo ligado nunca desliga, nem com pedidos ao mesmo tempo', async t => {
  const w = windowsFalso(), m = criarMonitores(criar(t, w).opcoes);
  const r = await Promise.allSettled(['GSM5C1A', 'SAM7304', 'TPV0000'].map(id => m.mudar(id, false)));
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'fulfilled', 'rejected']);
  assert.equal(r[2].reason.status, 409);
  assert.equal(w.telas.filter(x => x.ligado).length, 1);
});

test('monitores: religar todos volta ao que era; se falhar, o Windows estende', async t => {
  const w = windowsFalso(), antes = structuredClone(w.telas), m = criarMonitores(criar(t, w).opcoes);
  await m.mudar('GSM5C1A', false); await m.mudar('SAM7304', false);
  await m.religarTodos();
  assert.deepEqual(w.telas, antes);
  await m.mudar('GSM5C1A', false);
  w.falhar.aplicar = 'nao';
  assert.match(await m.religarTodos(), /ligados/);
  assert.ok(w.telas.every(x => x.ligado));
});

test('monitores: durante o jogo, religar o principal antigo nao tira o lugar da TV', async t => {
  const w = windowsFalso(), { p, opcoes } = criar(t, w), m = criarMonitores(opcoes);
  w.telas.forEach(x => { x.x += 645; x.y += 768; });
  fs.writeFileSync(path.join(p, 'jogo.txt'), 'GSM5C1A\r\n');
  await m.mudar('GSM5C1A', false); await m.mudar('GSM5C1A', true);
  assert.equal((await m.listar()).find(x => x.principal).id, 'TPV0000');
  // Fora do jogo, volta a ser o principal de sempre.
  await m.mudar('GSM5C1A', false); fs.rmSync(path.join(p, 'jogo.txt')); await m.mudar('GSM5C1A', true);
  assert.equal((await m.listar()).find(x => x.principal).id, 'GSM5C1A');
});

test('monitores: sem posicao guardada, entra ao lado sem cobrir ninguem', async t => {
  const w = windowsFalso();
  Object.assign(w.telas[2], { ligado: false, modo: null, x: 0, y: 0 });
  await criarMonitores(criar(t, w).opcoes).mudar('TPV0000', true);
  assert.deepEqual([w.telas[2].x, w.telas[2].y], [1920, 0]);
});

test('monitores: Windows que nao obedece, disco que nao grava e id estranho', async t => {
  const w = windowsFalso(), { p, opcoes } = criar(t, w);
  w.ignorar = true;
  await assert.rejects(criarMonitores(opcoes).mudar('TPV0000', false), /não desligou/);
  w.chamadas.length = 0;
  await assert.rejects(criarMonitores({ ...opcoes, arquivo: path.join(p, 'nao', 'existe.json') }).mudar('TPV0000', false), /não desliguei/);
  assert.equal(await criarMonitores(opcoes).mudar('XYZ', false), null);
  assert.ok(!w.chamadas.includes('aplicar'));
});

test('som: lista, troca e valida contra o que existe', async t => {
  const w = windowsFalso(), s = criarSom(criar(t, w).opcoes);
  assert.deepEqual(await s.listar(), {
    saidas: [{ id: TV, nome: 'TV', padrao: false }, { id: FONE, nome: 'Fone', padrao: true }], anterior: null,
    programas: [{ id: 'meu-jogo', nome: 'Meu Jogo', saida: 'padrao' }],
  });
  assert.equal(await s.trocar(TV), 'Som em TV');
  w.chamadas.length = 0;
  for (const id of ['33333333-3333-3333-3333-333333333333', "x';calc", undefined]) assert.equal(await s.trocar(id), null);
  assert.equal(await s.trocarPrograma('outro', TV), null);
  assert.equal(await s.trocarPrograma('meu-jogo', 'x'), null);
  assert.deepEqual(w.chamadas.filter(c => c !== 'som'), []);
  await s.trocarPrograma('meu-jogo', FONE);
  assert.equal((await s.listar()).programas[0].saida, FONE);
  await s.trocarPrograma('meu-jogo', 'padrao');
  assert.equal((await s.listar()).programas[0].saida, 'padrao');
});

test('som: Windows sem suporte por programa avisa com null', async t => {
  const w = windowsFalso(), s = criarSom(criar(t, w).opcoes);
  w.som.porPrograma = 'sem suporte';
  assert.equal((await s.listar()).programas, null);
  await assert.rejects(s.trocarPrograma('meu-jogo', TV), /não deixa/);
});

test('som: o atalho guarda a saida anterior, e escolher a mao esquece', async t => {
  const w = windowsFalso(), { opcoes } = criar(t, w), s = criarSom(opcoes);
  await s.irParaTv(); await s.irParaTv();
  assert.deepEqual((await criarSom(opcoes).listar()).anterior, { id: FONE, nome: 'Fone' });
  await s.trocar(FONE);
  assert.equal((await s.listar()).anterior, null);
});

test('ajudante: dados vao em base64, erro e resposta ruim viram mensagem', async () => {
  let args;
  const exec = (e, saida, erro) => (_, a, o, f) => { args = a; f(e, saida, erro); };
  await chamarWindows('som-programa', { dados: 'C:\\a"; calc.exe', id: TV }, exec(null, 'true', ''));
  assert.ok(!args.join(' ').includes('calc'));
  assert.equal(Buffer.from(args[args.indexOf('-Dados') + 1], 'base64').toString(), 'C:\\a"; calc.exe');
  await assert.rejects(chamarWindows('som', {}, exec(new Error('x'), '', 'Falhou assim.')), /Falhou assim/);
  await assert.rejects(chamarWindows('som', {}, exec(Object.assign(new Error('x'), { killed: true }), '', '')), /demorou/);
  await assert.rejects(chamarWindows('som', {}, exec(null, 'lixo', '')), /inesperada/);
});

const atalho = { id: 'claude', nome: 'Claude', abrir: 'shell:x', processo: 'claude' };
function preparar(t, w, mudar = {}) {
  const feito = [], { opcoes } = criar(t, w);
  return { feito, pecas: { monitores: criarMonitores(opcoes), som: criarSom(opcoes), registrar: () => {},
    mudarEntrada: async () => { feito.push('entrada'); }, abrir: async () => { feito.push('abrir'); }, janelaNaTv: async (_, tv) => { feito.push(`janela ${tv.x},${tv.y} ${tv.largura}x${tv.altura}`); }, ...mudar } };
}

test('atalho: liga a TV no Windows, abre, move e leva o som, sem mudar o principal', async t => {
  const w = windowsFalso(), { feito, pecas } = preparar(t, w);
  await pecas.monitores.mudar('TPV0000', false);
  assert.equal(await abrirAtalho(atalho, pecas), 'Claude na TV');
  assert.deepEqual(feito, ['entrada', 'abrir', 'janela -645,-768 1360x768']);
  assert.ok(w.telas.every(x => x.ligado));
  assert.equal((await pecas.monitores.listar()).find(x => x.principal).id, 'GSM5C1A');
  assert.ok(w.som.saidas[0].padrao);
});

test('atalho: passo que falha nao para os outros e aparece na resposta', async t => {
  const w = windowsFalso(), falha = async () => { throw new Error('x'); };
  const a = preparar(t, w, { janelaNaTv: falha });
  assert.equal(await abrirAtalho(atalho, a.pecas), 'Claude: a janela não foi para a TV');
  assert.ok(w.som.saidas[0].padrao);
  const semTv = windowsFalso();
  semTv.telas.pop(); semTv.som.saidas.shift();
  const b = preparar(t, semTv, { mudarEntrada: falha });
  assert.match(await abrirAtalho(atalho, b.pecas), /^Claude: .*como monitor; o som não foi para a TV$/);
  assert.deepEqual(b.feito, ['abrir']);
});

test('atalho: a TV muda de entrada antes de o resto terminar', async t => {
  let soltar; const w = windowsFalso();
  const { feito, pecas } = preparar(t, w, { abrir: () => new Promise(ok => { soltar = ok; }) });
  const fim = abrirAtalho(atalho, pecas);
  while (!soltar) await new Promise(setImmediate);
  assert.deepEqual(feito, ['entrada']);
  soltar(); await fim;
});

test('rotas: monitores, som e atalhos; /api/botoes nao chama o Windows', async t => {
  const w = windowsFalso(), { opcoes } = criar(t, w), feito = [];
  let telasFalham = 0;
  const tv = async (_, rota) => { feito.push(rota); return ''; };
  const srv = criarServidor({ apps: [], ocultarApps: [], entradaPc: 'hdmi', jogos: [{ id: 'fc', nome: 'FC', abrir: 'x' }], atalhos: [atalho] },
    { telas: async a => { feito.push(`telas ${a}`); if (telasFalham-- > 0) throw new Error('fora'); return 'ok'; }, abrir: async () => {}, janelaNaTv: async () => {} }, tv,
    { monitores: criarMonitores(opcoes), som: criarSom(opcoes), registrar: () => {} });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const base = `http://127.0.0.1:${srv.address().port}/api/`;
  const ler = async r => (await fetch(base + r)).json();
  const post = async (r, h = { 'x-controle': '1' }) => { const x = await fetch(base + r, { method: 'POST', headers: h }); return [x.status, await x.json()]; };

  assert.deepEqual((await ler('botoes')).atalhos, [{ id: 'claude', nome: 'Claude' }]);
  assert.deepEqual(w.chamadas, []);
  assert.equal((await ler('monitores')).monitores.length, 3);
  assert.equal((await ler('som')).saidas.length, 2);
  assert.equal((await post('monitor/GSM5C1A/desligar', {}))[0], 403);
  assert.equal((await post('monitor/GSM5C1A/desligar'))[0], 200);
  assert.equal((await post('monitor/SAM7304/desligar'))[0], 200);
  const [status, corpo] = await post('monitor/TPV0000/desligar');
  assert.equal(status, 409); assert.match(corpo.erro, /único monitor/);
  assert.equal((await post('monitor/todos/ligar'))[0], 200);
  for (const r of ['monitor/todos/desligar', 'monitor/GSM5C1A', 'monitor/GSM5C1A/x', 'monitor/nada/ligar', 'som/x', `som/${TV}/x`, 'som/app/meu-jogo', 'jogo/fc/x', 'atalho/x', 'atalho']) assert.equal((await post(r))[0], 404, r);
  assert.equal((await post(`som/${TV}`))[0], 200);
  assert.equal((await post(`som/app/meu-jogo/${FONE}`))[0], 200);
  assert.deepEqual(await post('atalho/claude'), [200, { ok: 'Claude na TV' }]);
  // TV desligada no Windows pelo app: abrir um jogo a religa e tenta de novo.
  await post('monitor/TPV0000/desligar'); telasFalham = 1; feito.length = 0;
  assert.equal((await post('jogo/fc'))[0], 200);
  assert.deepEqual(feito, ['/launch/hdmi', 'telas tv', 'telas tv']);
  assert.ok(w.telas[2].ligado);
});
