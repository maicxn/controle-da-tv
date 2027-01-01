// Controle da TV pelo celular. Sem dependencias: node server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const dgram = require('node:dgram');
const { execFile, spawn } = require('node:child_process');
const { criarUltimoJogo, criarClima, criarPendente, criarGuarda } = require('./recursos.js');
const { ErroPc, criarMonitores, criarSom, abrirAtalho, janelaNaTv } = require('./windows.js');

const TECLAS = new Set(['Home', 'Back', 'Up', 'Down', 'Left', 'Right', 'Select', 'Info', 'Play', 'Rev', 'Fwd',
  'VolumeUp', 'VolumeDown', 'VolumeMute', 'PowerOn', 'PowerOff']);

const ipsLocais = () => Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
const ipLimpo = ip => (ip || '').replace(/^::ffff:/, '');
const redeLocal = ip => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ipLimpo(ip)) || ip === '::1';

class ErroTv extends Error {}

// O PC pode ter varias redes (VPN, maquina virtual): a TV so alcanca o IP que esta na sub-rede dela.
function interfaceParaTv(ipTv) {
  const numero = ip => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0);
  const redes = Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal);
  const naRede = redes.find(i => (numero(i.address) & numero(i.netmask)) === (numero(ipTv) & numero(i.netmask)));
  const rede = naRede || redes[0];
  if (!rede) throw new ErroTv('O PC está sem rede.');
  const mac = (rede.mac || '').replace(/[^\da-f]/gi, '');
  return { ip: rede.address, mac: /^[\da-f]{12}$/i.test(mac) && !/^0+$/.test(mac) ? mac : null };
}

function criarTv(config) {
  let base = `http://${config.tvIp}:8060`;

  const pedir = async (metodo, rota, prazo) => {
    const r = await fetch(base + rota, { method: metodo, signal: AbortSignal.timeout(prazo) });
    return { status: r.status, texto: await r.text() };
  };

  // O roteador pode trocar o IP da TV: procura de novo pelo numero de serie.
  const procurar = () => new Promise(resolve => {
    if (!config.tvSerie) return resolve(false);
    const s = dgram.createSocket('udp4');
    let acabou = false;
    const fim = ok => { if (acabou) return; acabou = true; clearTimeout(t); s.close(); resolve(ok); };
    const t = setTimeout(() => fim(false), 3000);
    s.on('error', () => fim(false));
    s.on('message', (m, de) => {
      if (!m.toString().includes(config.tvSerie)) return;
      base = `http://${de.address}:8060`;
      fim(true);
    });
    s.bind(() => s.send('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: roku:ecp\r\n\r\n', 1900, '239.255.255.250'));
  });

  const tv = async (metodo, rota, { prazo = 5000, buscar = true } = {}) => {
    if (rota.startsWith('/launch/') && !rota.startsWith('/launch/dev')) tv.outroAppEm = Date.now();
    if (rota === '/keypress/PowerOff') tv.desligouEm = Date.now();
    let r;
    try { r = await pedir(metodo, rota, prazo); }
    catch (e) {
      // Tempo esgotado pode ter chegado a TV: repetir duplicaria a tecla.
      if (e.name === 'TimeoutError') throw new ErroTv('A TV demorou para responder.');
      if (!buscar || !await procurar()) throw new ErroTv('A TV não respondeu. Ela está ligada e na mesma rede?');
      r = await pedir(metodo, rota, prazo);
    }
    if (r.status === 404 && rota.startsWith('/launch/')) throw new ErroTv(rota.startsWith('/launch/dev') ? 'A nossa tela não está instalada na TV.' : 'Esse app não está instalado na TV.');
    if (r.status === 403 || r.status === 401) throw new ErroTv('A TV bloqueou esse comando (modo limitado).');
    if (r.status >= 400) throw new ErroTv(`A TV respondeu com erro ${r.status}.`);
    return r.texto;
  };
  tv.procurar = procurar;
  tv.outroAppEm = -Infinity;
  tv.desligouEm = -Infinity;
  tv.redePc = () => interfaceParaTv(new URL(base).hostname);
  tv.abrirTela = async opcoes => {
    const { ip, mac } = tv.redePc();
    return tv('POST', `/launch/dev?servidor=${encodeURIComponent(`http://${ip}:${config.porta}`)}${mac ? `&mac=${mac}` : ''}`, opcoes);
  };
  return tv;
}

// Abre a nossa tela quando a TV e ligada e quando alguem aperta Home. Tempo e registro vem de fora para o teste nao esperar.
function criarVigia(tv, { agora = Date.now, esperar = ms => new Promise(ok => setTimeout(ok, ms)), registrar = console.log, abrirAoLigar = true, homeVolta = false } = {}) {
  const RAPIDO = { prazo: 2000, buscar: false };
  let modo = null, falhou = false, buscaEm = -Infinity, consultaEm = agora(), appAntes = null;
  // Home: "frente" e o que estava na tela na ultima leitura (null = nao se sabe) e "desde" quando.
  let frente = null, desde = 0, leituraEm = -Infinity, reabriuEm = -Infinity, respeitar = false;

  const appNaFrente = async () => {
    try { return ((await tv('GET', '/query/active-app', RAPIDO)).match(/<app id="([^"]+)" type="appl"/) || [])[1] || null; }
    catch { return null; }
  };

  const lerTv = async () => {
    const xml = await tv('GET', '/query/device-info', RAPIDO);
    const campo = nome => (xml.match(new RegExp(`<${nome}>([^<]*)<`)) || [])[1];
    if (!campo('power-mode')) throw new ErroTv('A TV não informou se está ligada.');
    return { modo: campo('power-mode'), uptime: Number(campo('uptime')) };
  };

  const abrir = async () => {
    const inicio = agora();
    let lancar = true, motivo = 'outro app continuou na frente.';
    do {
      try { if (lancar) await tv.abrirTela(RAPIDO); } catch (e) { motivo = e.message; }
      await esperar(2000);
      // Sem confirmar que a TV segue ligada, nao relanca: o comando poderia acende-la de novo.
      lancar = false;
      try {
        if (tv.outroAppEm >= inicio) return;
        if (/<app id="dev"/.test(await tv('GET', '/query/active-app', RAPIDO))) { registrar('Nossa tela aberta na TV.'); return true; }
        modo = (await lerTv()).modo;
        if (modo !== 'PowerOn') return registrar(`TV em espera (${modo}).`);
        lancar = tv.outroAppEm < inicio;
      } catch (e) { motivo = e.message; }
    } while (agora() - inicio < 20000);
    registrar(`Não consegui abrir a nossa tela: ${motivo}`);
  };

  // 'home', o id do que esta aberto, ou null se a TV nao disse.
  const lerFrente = async () => {
    const app = (await tv('GET', '/query/active-app', RAPIDO)).match(/<app\b([^>]*)>/);
    if (!app) return null;
    const id = (app[1].match(/\bid="([^"]+)"/) || [])[1];
    return /\btype="home"/.test(app[1]) || !id ? 'home' : id;
  };

  const anotar = atual => {
    if (atual !== frente) { frente = atual; desde = agora(); }
    leituraEm = agora();
    if (respeitar && atual !== 'home' && agora() - desde > 10000) respeitar = false;
  };

  // So reage a passagem de outra coisa para home; parado em home nunca reabre.
  const verHome = async () => {
    // Sem leitura recente (partida, PC que dormiu, TV fora do ar), nao se sabe de onde veio.
    if (agora() - leituraEm > 15000) frente = null;
    try {
      const pedido = () => agora() - Math.max(tv.outroAppEm, tv.desligouEm) < 10000;
      const atual = await lerFrente();
      if (atual === null) return;
      if (atual !== 'home' || frente === null || frente === 'home') return anotar(atual);
      // Quem acabou de pedir um app ou desligar passa por home: mantem "frente" e decide depois.
      if (pedido()) { leituraEm = agora(); return; }
      const ultimaFora = leituraEm;
      await esperar(1000);
      const denovo = await lerFrente();
      if (denovo === null) return;
      if (denovo !== 'home') return anotar(denovo);
      // Abrir o canal acenderia uma TV que acabou de ser desligada.
      if ((await lerTv()).modo !== 'PowerOn' || pedido()) return;
      // Conta pela ultima vez fora de home: na duvida, vale a vontade do usuario.
      if (ultimaFora - reabriuEm <= 10000) respeitar = true;
      anotar('home');
      if (respeitar) return registrar('Home de novo: fico na tela inicial da TV.');
      await tv.abrirTela(RAPIDO);
      reabriuEm = agora();
      anotar('dev');
      registrar('Home: nossa tela aberta de novo.');
    } catch (e) { registrar(`Não consegui tratar o Home: ${e.message}`); }
  };

  const passo = async () => {
    // Sem consultas por muito tempo, o PC dormiu: a TV pode ter sido ligada ha horas.
    if (agora() - consultaEm > 60000) modo = null;
    consultaEm = agora();
    let lido;
    try { lido = await lerTv(); }
    catch {
      if (!falhou) registrar('A TV parou de responder.');
      falhou = true;
      // A busca na rede e cara; com a TV fora do ar, no maximo uma por minuto.
      if (agora() - buscaEm >= 60000) { buscaEm = agora(); await tv.procurar(); }
      return;
    }
    // Depois de falhas, so o uptime separa queda de rede (nao interromper o filme) de TV reiniciada.
    const reiniciou = falhou && lido.uptime < 120;
    const ligou = lido.modo === 'PowerOn' && (reiniciou || (modo !== null && modo !== 'PowerOn'));
    if (falhou) registrar('A TV voltou a responder.');
    if (lido.modo !== modo) registrar(lido.modo === 'PowerOn' ? 'TV ligada.' : `TV em espera (${lido.modo}).`);
    falhou = false;
    if (lido.modo !== 'PowerOn' && lido.modo !== modo) appAntes = await appNaFrente();
    modo = lido.modo;
    // Escolher jogo ou app no celular tambem acende a TV: nesse caso vale a escolha.
    if (modo !== 'PowerOn' || ligou) frente = null;
    if (ligou && abrirAoLigar && agora() - tv.outroAppEm > 30000) {
      // O app do celular fala direto com a TV: um app novo na frente tambem e uma escolha.
      const app = await appNaFrente();
      if (app && app !== 'dev' && app !== appAntes) registrar('A TV ligou direto em outro app.');
      else if (await abrir()) anotar('dev');
    } else if (homeVolta && !ligou && modo === 'PowerOn') await verHome();
    consultaEm = agora();
  };

  return { passo, async iniciar() { for (;;) { await passo(); await esperar(3000); } } };
}

// Acoes no PC, separadas para o teste poder trocar.
const pc = {
  telas: acao => new Promise((ok, falha) => execFile('powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'telas.ps1'), '-Acao', acao],
    { windowsHide: true, timeout: 20000 },
    (e, saida, erro) => e ? falha(new ErroTv((erro.match(/(A TV|O monitor|Windows|Monitor|Nao)[^\r\n"]*/) || ['Não consegui mudar as telas do PC.'])[0])) : ok(saida.trim()))),
  janelaNaTv,
  // Jogo com "abrir" e um link (Steam etc.); com "programa" e um .exe do PC.
  abrir: jogo => new Promise((ok, falha) => {
    if (jogo.programa && !fs.existsSync(jogo.programa)) return falha(new ErroTv(`Não achei o programa do ${jogo.nome} no PC.`));
    const [exe, args, cwd] = jogo.programa
      ? [jogo.programa, jogo.argumentos || [], path.dirname(jogo.programa)]
      // App da loja: o explorer abre ou traz para a frente o que ja esta aberto.
      : jogo.abrir.startsWith('shell:') ? ['explorer.exe', [jogo.abrir]] : ['rundll32.exe', ['url.dll,FileProtocolHandler', jogo.abrir]];
    const p = spawn(exe, args, { cwd, detached: true, stdio: 'ignore' });
    p.once('error', falha);
    p.once('spawn', () => { p.unref(); ok(); });
  }),
  // Nada forcado: programa com trabalho aberto pode segurar. rundll32 hibernaria em vez de suspender.
  suspender: () => new Promise((ok, falha) => execFile('powershell.exe',
    ['-NoProfile', '-Command', "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)"],
    { windowsHide: true }, (e, saida) => e || /False/i.test(saida) ? falha(new ErroTv('O Windows não suspendeu o PC.')) : ok())),
  // A espera e feita antes, aqui no Node: /t maior que 0 fecharia os programas a forca.
  desligar: () => new Promise((ok, falha) => execFile('shutdown.exe', ['/s', '/t', '0'],
    { windowsHide: true }, e => e ? falha(new ErroTv('O Windows não aceitou desligar o PC.')) : ok())),
  bloquear: () => new Promise((ok, falha) => execFile('rundll32.exe', ['user32.dll,LockWorkStation'],
    { windowsHide: true, timeout: 10000 }, e => e ? falha(e) : ok())),
};

// So leitura, e so este valor: a senha guardada ao lado nunca e consultada.
const lerAutomatica = (executar = execFile) => new Promise((ok, falha) => executar('reg.exe',
  ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon', '/v', 'AutoAdminLogon', '/reg:64'],
  { windowsHide: true, timeout: 5000 }, (e, saida) => {
    // Codigo 1 = valor ausente, o mesmo que desligada.
    if (e) return e.code === 1 ? ok(false) : falha(new Error('falha ao ler o registro'));
    ok(/AutoAdminLogon\s+REG_SZ\s+1\s*$/m.test(saida));
  }));

// Inicio da sessao de logon dona deste processo: nao muda ao reiniciar o explorer ou o servidor, nem ao desbloquear.
const SCRIPT_ENTRADA = `$ErrorActionPreference = 'Stop'
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
$s = @(Get-CimAssociatedInstance $p -ResultClassName Win32_LogonSession)
if ($s.Count -ne 1) { throw 'sessao' }
([DateTimeOffset]$s[0].StartTime).ToUnixTimeMilliseconds()`;
const lerEntrada = (executar = execFile) => new Promise((ok, falha) => executar('powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', SCRIPT_ENTRADA],
  { windowsHide: true, timeout: 20000 }, (e, saida) => {
    const texto = String(saida).trim();
    if (e || !/^\d{12,14}$/.test(texto)) return falha(new Error('o Windows não informou o horário'));
    ok(Number(texto));
  }));

function criarServidor(config, acoesPc = pc, tv = criarTv(config), {
  ultimoJogo = criarUltimoJogo(), clima = criarClima(config.clima), pendente = criarPendente(), registrar = console.log, guarda = null,
  monitores = criarMonitores({ apelidos: config.apelidos }), som = criarSom({ apelidos: config.apelidos }),
} = {}) {
  const atalhos = config.atalhos || [];
  // Mesma fila dos monitores: duas mudancas de tela juntas se atrapalham.
  const telas = acao => monitores.fila(() => acoesPc.telas(acao));
  const ocultos = new Set(config.ocultarApps);
  const pagina = fs.readFileSync(path.join(__dirname, 'index.html'));
  const desescapar = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  // Lista real da TV quando ela permite; senao, a lista fixa do config.json.
  const listarApps = async () => {
    try {
      const xml = await tv('GET', '/query/apps');
      const apps = [...xml.matchAll(/<app id="([\w.]+)"([^>]*)>([^<]*)<\/app>/g)]
        .filter(m => !m[1].startsWith('tvinput') && m[1] !== 'dev' && !ocultos.has(m[1])).map(m => ({ id: m[1], nome: desescapar(m[3]) }));
      if (apps.length) return { apps, completa: true };
    } catch { /* modo limitado ou TV desligada */ }
    return { apps: config.apps.filter(a => !ocultos.has(a.id)), completa: false };
  };

  const abrirJogo = async jogo => {
    await tv('POST', `/launch/${config.entradaPc}`);
    try { await telas('tv'); }
    catch (e) {
      // A TV pode ter sido desligada no Windows pelo app: religa e tenta mais uma vez.
      try { await monitores.garantirTv({ tentativas: 1 }); } catch { throw e; }
      await telas('tv');
    }
    await acoesPc.abrir(jogo);
    ultimoJogo.gravar(jogo.id);
    return `Abrindo ${jogo.nome} na TV`;
  };
  // Jogo que saiu do config nao aparece mais como ultimo.
  const lerUltimo = () => {
    const ultimo = ultimoJogo.ler();
    return ultimo && config.jogos.some(j => j.id === ultimo.id) ? ultimo : null;
  };

  const acoes = {
    async tecla(v) {
      if (!TECLAS.has(v)) return null;
      await tv('POST', `/keypress/${v}`);
      return 'ok';
    },
    async app(v) {
      const { apps } = await listarApps();
      const app = apps.find(a => a.id === v);
      if (!app) return null;
      await tv('POST', `/launch/${app.id}`);
      return `Abrindo ${app.nome}`;
    },
    async pc() {
      await tv('POST', `/launch/${config.entradaPc}`);
      return 'TV no PC';
    },
    async tela() {
      await tv.abrirTela();
      return 'Nossa tela na TV';
    },
    async jogo(v) {
      const jogo = config.jogos.find(j => j.id === v);
      return jogo ? abrirJogo(jogo) : null;
    },
    async 'modo-jogo'() {
      const ultimo = lerUltimo();
      const jogo = ultimo ? config.jogos.find(j => j.id === ultimo.id) : config.jogos[0];
      if (!jogo) throw new ErroTv('Nenhum jogo está configurado no PC.');
      return abrirJogo(jogo);
    },
    async 'boa-noite'() {
      const suspender = config.boaNoite !== 'desligar';
      pendente.marcar(async () => {
        // TV ja apagada ou fora da rede nao impede o PC de descansar.
        try { await tv('POST', '/keypress/PowerOff', { prazo: 4000, buscar: false }); } catch (e) { registrar(e.message); }
        await (suspender ? acoesPc.suspender() : acoesPc.desligar());
      });
      return suspender ? 'Boa noite! Em 15 segundos a TV desliga e o PC dorme.' : 'Boa noite! A TV e o PC desligam em 15 segundos.';
    },
    async 'desligar-pc'() {
      pendente.marcar(() => acoesPc.desligar());
      return 'O PC desliga em 15 segundos.';
    },
    async cancelar() { return pendente.cancelar() ? 'Cancelado. Nada vai desligar.' : 'Não havia nada para cancelar.'; },
    // So a tarefa da TV que liga o PC chama esta rota.
    async acordei() {
      guarda?.acordei();
      return 'ok';
    },
    async telas() { return telas('normal'); },
    async atalho(v) {
      const atalho = atalhos.find(a => a.id === v);
      if (!atalho) return null;
      return abrirAtalho(atalho, {
        mudarEntrada: () => tv('POST', `/launch/${config.entradaPc}`), monitores, som, abrir: acoesPc.abrir, janelaNaTv: acoesPc.janelaNaTv, registrar,
      });
    },
    // monitor/<id>/ligar, monitor/<id>/desligar e monitor/todos/ligar
    async monitor(id, acao) {
      if (!id || !['ligar', 'desligar'].includes(acao)) return null;
      if (id === 'todos') return acao === 'ligar' ? monitores.religarTodos() : null;
      return monitores.mudar(id, acao === 'ligar');
    },
    // som/<saida> ou som/app/<programa>/<saida ou "padrao">
    async som(v, programa, saida) {
      if (v === 'app') return programa && saida ? som.trocarPrograma(programa, saida) : null;
      return v && !programa ? som.trocar(v) : null;
    },
  };

  return http.createServer(async (req, res) => {
    const json = (status, corpo) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(corpo)); };
    try {
      const host = (req.headers.host || '').split(':')[0];
      // Host por IP evita que um site de fora alcance o servidor pelo navegador.
      if (!redeLocal(req.socket.remoteAddress) || !(host === 'localhost' || host === '127.0.0.1' || ipsLocais().includes(host))) return json(403, { erro: 'Acesso negado.' });
      const rota = new URL(req.url, 'http://x').pathname;

      if (req.method === 'GET' && rota === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(pagina);
      }
      if (req.method === 'GET' && rota === '/api/botoes') {
        return json(200, { ...await listarApps(), jogos: config.jogos.map(({ id, nome }) => ({ id, nome })), atalhos: atalhos.map(({ id, nome }) => ({ id, nome })), clima: clima.atual(), ultimoJogo: lerUltimo() });
      }
      if (req.method === 'GET' && rota === '/api/pc-info') return json(200, { mac: tv.redePc().mac });
      if (req.method === 'GET' && rota === '/api/monitores') return json(200, { monitores: await monitores.listar() });
      if (req.method === 'GET' && rota === '/api/som') return json(200, await som.listar());
      const m = rota.match(/^\/api\/([\w-]+)(?:\/([\w.-]+))?(?:\/([\w.-]+))?(?:\/([\w.-]+))?$/);
      if (req.method === 'POST' && m && Object.hasOwn(acoes, m[1])) {
        // Cabecalho proprio: outro site nao consegue enviar sem permissao.
        if (req.headers['x-controle'] !== '1') return json(403, { erro: 'Acesso negado.' });
        // So monitor e som tem mais de um trecho depois do nome.
        if (m[3] && m[1] !== 'monitor' && m[1] !== 'som') return json(404, { erro: 'Não encontrado.' });
        const ok = await acoes[m[1]](m[2], m[3], m[4]);
        return ok === null ? json(404, { erro: 'Botão desconhecido.' }) : json(200, { ok });
      }
      json(404, { erro: 'Não encontrado.' });
    } catch (e) {
      if (e instanceof ErroPc) return json(e.status, { erro: e.message });
      if (!(e instanceof ErroTv)) console.error(e);
      json(502, { erro: e instanceof ErroTv ? e.message : 'Algo falhou no PC. Veja a janela do servidor.' });
    }
  });
}

// O que e desta casa vem do .env; o config.json guarda jogos, apps e escolhas.
function juntarEnv(config, env) {
  const numero = v => (v ? Number(v) : NaN);
  return {
    ...config,
    ...(env.TV_IP && { tvIp: env.TV_IP }),
    ...(env.TV_SERIE && { tvSerie: env.TV_SERIE }),
    ...(env.CLIMA_LATITUDE && { clima: { cidade: env.CLIMA_CIDADE || '', latitude: numero(env.CLIMA_LATITUDE), longitude: numero(env.CLIMA_LONGITUDE) } }),
  };
}

if (require.main === module) {
  const arquivoEnv = path.join(__dirname, '..', '.env');
  if (fs.existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);
  const config = juntarEnv(JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')), process.env);
  if (!config.tvIp) {
    console.error('Falta o TV_IP no arquivo .env. Use o .env.exemplo como modelo.');
    process.exit(1);
  }
  const tv = criarTv(config);
  const clima = criarClima(config.clima);
  // Adianta a busca: assim o clima ja esta pronto quando a TV pergunta.
  void clima.atualizar();
  setInterval(clima.atualizar, 60000);
  const ultimoJogo = criarUltimoJogo({ arquivo: path.join(__dirname, 'estado.json') });
  const guarda = criarGuarda({ ligada: config.bloquearSePcNaoFoiPedido === true, lerAutomatica, lerEntrada, bloquear: pc.bloquear });
  const contarPrazo = guarda.iniciar();
  const monitores = criarMonitores({ apelidos: config.apelidos, arquivo: path.join(__dirname, 'monitores-estado.json') });
  const som = criarSom({ apelidos: config.apelidos, arquivo: path.join(__dirname, 'som-anterior.json') });
  // Na primeira vez compila o ajudante: assim quem abre a aba no celular nao espera.
  som.listar().catch(e => console.log(`Monitores e som: ${e.message}`));
  criarServidor(config, pc, tv, { clima, ultimoJogo, guarda, monitores, som }).listen(config.porta, () => {
    contarPrazo();
    console.log('Controle da TV no ar. Abra no celular, no mesmo Wi-Fi:');
    for (const ip of ipsLocais()) console.log(`  http://${ip}:${config.porta}`);
    console.log('Ctrl+C para desligar.');
    const { abrirAoLigar = false, homeVolta = true } = config;
    if (abrirAoLigar || homeVolta) criarVigia(tv, { abrirAoLigar, homeVolta }).iniciar();
  });
}

module.exports = { juntarEnv, criarServidor, criarTv, criarVigia, redeLocal, lerAutomatica, lerEntrada };
