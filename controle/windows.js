// Monitores, som e janelas do PC. O Windows fica em pc.ps1/pc.cs; aqui ficam as decisoes, que o teste consegue trocar.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

// Erro com texto pronto para o usuario.
class ErroPc extends Error {
  constructor(mensagem, status = 502) { super(mensagem); this.status = status; }
}

// Nada vira comando em texto: a acao e fixa e os dados vao em base64, como um argumento so.
function chamarWindows(acao, { dados, id, prazo = 20000 } = {}, executar = execFile) {
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'pc.ps1'), '-Acao', acao];
  if (dados !== undefined) args.push('-Dados', Buffer.from(typeof dados === 'string' ? dados : JSON.stringify(dados)).toString('base64'));
  if (id) args.push('-Id', id);
  return new Promise((ok, falha) => executar('powershell.exe', args, { windowsHide: true, timeout: prazo, maxBuffer: 4e6 }, (e, saida, erro) => {
    if (e) return falha(new ErroPc(e.killed ? 'O Windows demorou para responder.' : String(erro).trim() || 'O Windows não respondeu.'));
    try { ok(JSON.parse(saida)); } catch { falha(new ErroPc('O Windows deu uma resposta inesperada.')); }
  }));
}

// Uma operacao por vez, na ordem de chegada.
function criarFila() {
  let fim = Promise.resolve();
  return f => {
    const vez = fim.then(f);
    fim = vez.catch(() => {});
    return vez;
  };
}

// Pedidos de leitura ao mesmo tempo dividem uma chamada so.
function juntar(f) {
  let atual = null;
  return () => atual ??= f().finally(() => { atual = null; });
}

// "apelidos" no config.json: trecho do nome no Windows -> nome para mostrar.
const apelidar = (nome, apelidos = {}) => (Object.entries(apelidos).find(([trecho]) => nome.toLowerCase().includes(trecho.toLowerCase())) || [])[1] || nome;

const lerJson = arquivo => { try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return null; } };
// Troca o arquivo de uma vez: queda de energia no meio nao deixa metade.
const gravarJson = (arquivo, valor) => { fs.writeFileSync(`${arquivo}.novo`, JSON.stringify(valor)); fs.renameSync(`${arquivo}.novo`, arquivo); };

// ---------- Monitores ----------

// O numero DISPLAY muda; o codigo do monitor nao. Dois iguais ganham tambem o conector.
function comIds(lista) {
  return lista.map(m => ({
    ...m,
    id: lista.filter(o => o.codigo === m.codigo).length === 1 ? m.codigo : `${m.codigo}-${(m.caminho.match(/UID\d+/) || ['x'])[0]}`,
    principal: m.ligado && m.x === 0 && m.y === 0,
  }));
}

const tamanho = m => ({ largura: m.modo?.largura || 1920, altura: m.modo?.altura || 1080 });
const cruzam = (a, b) => a.x < b.x + b.largura && b.x < a.x + a.largura && a.y < b.y + b.altura && b.y < a.y + a.altura;
// O principal fica em (0,0): os outros andam junto.
const centrar = (telas, principal) => {
  const p = telas.find(t => t.id === principal) || telas[0];
  return telas.map(t => ({ ...t, x: t.x - p.x, y: t.y - p.y }));
};

// O que guardar antes de desligar. Com algum ja desligado, a foto antiga manda: e a de quando todos estavam ligados.
function fotografar(lista, antes, principalNormal) {
  const ligados = lista.filter(m => m.ligado);
  const novos = Object.fromEntries(ligados.map(({ id, x, y, modo }) => [id, { x, y, modo }]));
  if (!antes || ligados.length === lista.length) {
    const principal = ligados.find(m => m.codigo === principalNormal) || ligados.find(m => m.principal);
    return { principal: principal?.id, telas: { ...antes?.telas, ...novos } };
  }
  const ref = ligados.find(m => antes.telas[m.id]);
  const dx = ref ? antes.telas[ref.id].x - ref.x : 0, dy = ref ? antes.telas[ref.id].y - ref.y : 0;
  for (const t of Object.values(novos)) { t.x += dx; t.y += dy; }
  return { principal: antes.principal, telas: { ...novos, ...antes.telas } };
}

function planejarDesligar(lista, id) {
  const ficam = lista.filter(m => m.ligado && m.id !== id);
  const area = m => tamanho(m).largura * tamanho(m).altura;
  const principal = ficam.find(m => m.principal) || ficam.reduce((a, b) => (area(b) > area(a) ? b : a));
  return centrar(ficam, principal.id).map(({ caminho, x, y }) => ({ caminho, x, y }));
}

// "jogando": a TV e principal por causa do telas.ps1; ninguem toma o lugar dela.
function planejarLigar(lista, ids, foto, jogando = false) {
  const guardadas = foto?.telas || {};
  const ligados = lista.filter(m => m.ligado), novos = lista.filter(m => !m.ligado && ids.includes(m.id));
  const comModo = m => (m.ligado ? m : { ...m, modo: guardadas[m.id]?.modo });
  const todos = [...ligados, ...novos].map(comModo).map(m => ({ ...m, ...tamanho(m) }));
  let telas = null;
  if (todos.every(m => guardadas[m.id])) {
    telas = todos.map(m => ({ ...m, x: guardadas[m.id].x, y: guardadas[m.id].y }));
    // Resolucao trocada no meio do caminho pode fazer uma cobrir a outra.
    if (telas.some((a, i) => telas.some((b, j) => j > i && cruzam(a, b)))) telas = null;
  }
  if (!telas) {
    telas = todos.filter(m => m.ligado);
    for (const m of todos.filter(t => !t.ligado)) telas.push({ ...m, x: Math.max(...telas.map(t => t.x + t.largura)), y: 0 });
  }
  const volta = !jogando && novos.some(m => m.id === foto?.principal);
  const principal = volta ? foto.principal : ligados.find(m => m.principal)?.id;
  return centrar(telas, principal).map(({ caminho, x, y, ligado, modo }) => (ligado ? { caminho, x, y } : { caminho, x, y, modo: modo || {} }));
}

function criarMonitores({ chamar = chamarWindows, apelidos = {}, nomeTv = '32S5135', arquivo = null, arquivoJogo = path.join(__dirname, 'tela-anterior.txt'),
  fila = criarFila(), esperar = ms => new Promise(ok => setTimeout(ok, ms)) } = {}) {
  let foto = arquivo && lerJson(arquivo);
  if (!foto?.telas) foto = null;
  const ler = async () => comIds(await chamar('monitores'));
  const nome = m => apelidar(m.nome || m.codigo, apelidos);
  const jogo = () => { try { return fs.readFileSync(arquivoJogo, 'utf8').trim() || null; } catch { return null; } };
  const ehTv = m => m.nome === nomeTv;

  const aplicar = async (plano, ids, ligado) => {
    const depois = comIds(await chamar('aplicar', { dados: plano }));
    if (ids.some(id => !!depois.find(m => m.id === id)?.ligado !== ligado)) throw new ErroPc(`O Windows não ${ligado ? 'ligou' : 'desligou'} o monitor.`);
    return depois;
  };
  const ligar = async (lista, ids) => aplicar(planejarLigar(lista, ids, foto, !!jogo()), ids, true);

  return {
    fila,
    listar: juntar(async () => (await ler()).map(m => ({ id: m.id, nome: nome(m), ligado: m.ligado, principal: m.principal }))),
    // null = id desconhecido.
    mudar: (id, ligado) => fila(async () => {
      const lista = await ler(), alvo = lista.find(m => m.id === id);
      if (!alvo) return null;
      if (alvo.ligado === ligado) return `${nome(alvo)} já está ${ligado ? 'na área de trabalho' : 'fora da área de trabalho'}`;
      if (ligado) {
        await ligar(lista, [id]);
        return `${nome(alvo)} ligado`;
      }
      if (lista.filter(m => m.ligado).length < 2) throw new ErroPc('Este é o único monitor ligado. Ligue outro antes de desligar este.', 409);
      foto = fotografar(lista, foto, jogo());
      // Sem a foto gravada, reiniciar o PC perderia a posicao: melhor nao desligar.
      if (arquivo) try { gravarJson(arquivo, foto); } catch { throw new ErroPc('Não consegui guardar a posição do monitor, então não desliguei.'); }
      await aplicar(planejarDesligar(lista, id), [id], false);
      return `${nome(alvo)} desligado`;
    }),
    religarTodos: () => fila(async () => {
      let lista = null;
      try {
        lista = await ler();
        const ids = lista.filter(m => !m.ligado).map(m => m.id);
        if (!ids.length) return 'Todos os monitores já estão ligados';
        await ligar(lista, ids);
      } catch {
        // Emergencia: deixa o proprio Windows estender para todos.
        const depois = await chamar('estender');
        if (depois.some(m => !m.ligado)) throw new ErroPc('O Windows não religou todos os monitores. No PC, tente Windows + P e Estender.');
      }
      return 'Todos os monitores ligados';
    }),
    // Devolve a TV ja ligada no Windows. Ao trocar de entrada, ela leva alguns segundos para aparecer.
    garantirTv: ({ tentativas = 5 } = {}) => fila(async () => {
      for (let i = 1; ; i++) {
        let lista = await ler(), tv = lista.find(ehTv);
        if (tv && !tv.ligado) { lista = await ligar(lista, [tv.id]); tv = lista.find(ehTv); }
        if (tv) return { x: tv.x, y: tv.y, ...tamanho(tv) };
        if (i >= tentativas) throw new ErroPc('A TV não aparece como monitor do PC.');
        await esperar(1500);
      }
    }),
  };
}

// ---------- Som ----------

const ehGuid = v => typeof v === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(v);

function criarSom({ chamar = chamarWindows, apelidos = {}, nomeTv = '32S5135', arquivo = null, fila = criarFila(), registrar = console.log,
  esperar = ms => new Promise(ok => setTimeout(ok, ms)) } = {}) {
  // Saida de antes do atalho, para o botao "Voltar para".
  let anterior = arquivo ? lerJson(arquivo)?.anterior : null;
  if (!ehGuid(anterior)) anterior = null;
  const lembrar = id => {
    if (anterior === id) return;
    anterior = id;
    if (arquivo) try { gravarJson(arquivo, { anterior }); } catch (e) { registrar(`Não consegui gravar a saída de som anterior: ${e.message}`); }
  };

  const ler = async () => {
    const s = await chamar('som');
    const programas = s.programas.map(p => {
      const arquivoExe = p.exe.split('\\').pop().replace(/\.exe$/i, '');
      return { ...p, id: arquivoExe.toLowerCase().replace(/[^\w.-]+/g, '-'), nome: p.nome || arquivoExe };
    });
    // Mesmo .exe em pastas diferentes: o segundo ganha numero.
    programas.forEach((p, i) => { const n = programas.slice(0, i).filter(o => o.exe !== p.exe && o.id.replace(/~\d+$/, '') === p.id).length; if (n) p.id += `-${n + 1}`; });
    return { ...s, programas, saidas: s.saidas.map(o => ({ ...o, original: o.nome, nome: apelidar(o.nome.replace(/ \((NVIDIA )?High Definition Audio( Device)?\)$/, ''), apelidos) })) };
  };

  return {
    listar: juntar(async () => {
      const s = await ler();
      const volta = s.saidas.find(o => o.id === anterior && !o.padrao);
      return {
        saidas: s.saidas.map(({ id, nome, padrao }) => ({ id, nome, padrao })),
        anterior: volta ? { id: volta.id, nome: volta.nome } : null,
        // null = este Windows nao oferece a troca por programa.
        programas: s.porPrograma ? null : s.programas.map(({ id, nome, saida }) => ({ id, nome, saida: saida || 'padrao' })),
      };
    }),
    trocar: id => fila(async () => {
      if (!ehGuid(id)) return null;
      const saida = (await ler()).saidas.find(o => o.id === id);
      if (!saida) return null;
      await chamar('som-padrao', { id });
      // Escolha feita a mao: nao ha mais para onde "voltar".
      lembrar(null);
      return `Som em ${saida.nome}`;
    }),
    trocarPrograma: (programa, id) => fila(async () => {
      if (id !== 'padrao' && !ehGuid(id)) return null;
      const s = await ler();
      if (s.porPrograma) throw new ErroPc('Este Windows não deixa escolher o som por programa.');
      const prog = s.programas.find(p => p.id === programa), saida = s.saidas.find(o => o.id === id);
      if (!prog || (id !== 'padrao' && !saida)) return null;
      await chamar('som-programa', { dados: prog.exe, id: saida?.id });
      return saida ? `${prog.nome} em ${saida.nome}` : `${prog.nome} na saída padrão`;
    }),
    // A saida da TV so existe com ela ligada como monitor, e pode demorar a aparecer.
    irParaTv: ({ tentativas = 5 } = {}) => fila(async () => {
      for (let i = 1; ; i++) {
        const { saidas } = await ler(), tv = saidas.find(o => o.original.includes(nomeTv));
        if (tv?.padrao) return;
        if (tv) {
          const atual = saidas.find(o => o.padrao);
          await chamar('som-padrao', { id: tv.id });
          if (atual) lembrar(atual.id);
          return;
        }
        if (i >= tentativas) throw new ErroPc('A TV não aparece como saída de som.');
        await esperar(1000);
      }
    }),
  };
}

// ---------- Atalhos ----------

// Os passos correm mesmo que outro falhe; a resposta diz o que faltou.
async function abrirAtalho(atalho, { mudarEntrada, monitores, som, abrir, janelaNaTv, registrar = console.log }) {
  const faltou = [];
  const passo = async (falta, f) => {
    try { return await f(); } catch (e) { faltou.push(falta); registrar(`${atalho.nome}: ${falta} (${e.message})`); return null; }
  };
  // A TV troca de entrada ja; o resto leva alguns segundos.
  const entrada = passo('a TV não mudou de entrada', mudarEntrada);
  const tv = await passo('a TV não entrou como monitor', () => monitores.garantirTv());
  const abriu = await passo('o programa não abriu', async () => { await abrir(atalho); return true; });
  if (tv && abriu) await passo('a janela não foi para a TV', () => janelaNaTv(atalho, tv));
  await passo('o som não foi para a TV', () => som.irParaTv());
  await entrada;
  return faltou.length ? `${atalho.nome}: ${faltou.join('; ')}` : `${atalho.nome} na TV`;
}

const janelaNaTv = (atalho, tv, chamar = chamarWindows) =>
  chamar('janela-na-tv', { dados: { processo: atalho.processo, pasta: atalho.pasta || '', ...tv, espera: 15000 }, prazo: 25000 });

module.exports = { ErroPc, chamarWindows, criarFila, criarMonitores, criarSom, abrirAtalho, janelaNaTv, comIds, fotografar, planejarDesligar, planejarLigar };
