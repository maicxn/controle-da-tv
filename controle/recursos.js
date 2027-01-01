// Ultimo jogo, clima e acoes com espera. Relogio e rede vem de fora para o teste nao esperar.
const fs = require('node:fs');

const ESPERA_ENERGIA = 15000;

// ---------- Ultimo jogo ----------

function quando(em, agora) {
  const dia = ms => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  if (agora - em < 3600000) return 'agora há pouco';
  const dias = dia(agora) - dia(em);
  return dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
}

// Sem arquivo, guarda so na memoria.
function criarUltimoJogo({ arquivo = null, agora = Date.now, registrar = console.log } = {}) {
  let ultimo = null;
  if (arquivo) {
    try {
      const { id, em } = JSON.parse(fs.readFileSync(arquivo, 'utf8')).ultimoJogo;
      if (typeof id === 'string' && Number.isFinite(em)) ultimo = { id, em };
    } catch { /* primeira vez ou arquivo estragado */ }
  }
  return {
    ler: () => ultimo && { id: ultimo.id, quando: quando(ultimo.em, agora()) },
    gravar(id) {
      ultimo = { id, em: agora() };
      if (!arquivo) return;
      // O jogo ja abriu: nao conseguir gravar nao pode virar erro para o usuario.
      try { fs.writeFileSync(arquivo, JSON.stringify({ ultimoJogo: ultimo })); }
      catch (e) { registrar(`Não consegui gravar o último jogo: ${e.message}`); }
    },
  };
}

// ---------- Clima ----------

// Codigos WMO usados pelo Open-Meteo.
const TEMPO = {
  0: 'Céu limpo', 1: 'Poucas nuvens', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Neblina', 48: 'Neblina',
  51: 'Garoa', 53: 'Garoa', 55: 'Garoa forte', 56: 'Garoa gelada', 57: 'Garoa gelada',
  61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte', 66: 'Chuva gelada', 67: 'Chuva gelada',
  71: 'Neve fraca', 73: 'Neve', 75: 'Neve forte', 77: 'Neve',
  80: 'Pancadas de chuva', 81: 'Pancadas de chuva', 82: 'Pancadas fortes', 85: 'Pancadas de neve', 86: 'Pancadas de neve',
  95: 'Tempestade', 96: 'Tempestade com granizo', 99: 'Tempestade com granizo',
};

function criarClima(config, { agora = Date.now, buscar = (...a) => fetch(...a), registrar = console.log } = {}) {
  const MIN = 60000;
  const valido = config && Number.isFinite(config.latitude) && Number.isFinite(config.longitude);
  let valor = null, lidoEm = -Infinity, proxima = -Infinity, buscando = false, falhou = false;

  const atualizar = async () => {
    if (!valido || buscando || agora() < proxima) return;
    buscando = true;
    try {
      const r = await buscar(`https://api.open-meteo.com/v1/forecast?latitude=${config.latitude}&longitude=${config.longitude}&current=temperature_2m,weather_code`,
        { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new Error(`código ${r.status}`);
      const { temperature_2m: temp, weather_code: codigo } = (await r.json()).current;
      if (!Number.isFinite(temp)) throw new Error('resposta sem temperatura');
      // "+ 0" evita o -0 entre -0,5 e 0.
      valor = { temp: Math.round(temp) + 0, texto: TEMPO[codigo] || '', cidade: config.cidade || '' };
      lidoEm = agora();
      proxima = lidoEm + 15 * MIN;
      falhou = false;
    } catch (e) {
      valor = null;
      proxima = agora() + MIN;
      if (!falhou) registrar(`Sem clima agora: ${e.message}`);
      falhou = true;
    } finally { buscando = false; }
  };

  return {
    atualizar,
    // Nunca espera a rede: devolve o que ja tem. Depois de o PC dormir, o valor velho nao vale.
    atual() {
      void atualizar();
      return agora() - lidoEm < 30 * MIN ? valor : null;
    },
  };
}

// ---------- Acao com espera ----------

// Uma pendente por vez; a nova substitui a anterior.
function criarPendente({ agora = Date.now, depois = (ms, f) => { const t = setTimeout(f, ms); return () => clearTimeout(t); }, registrar = console.log } = {}) {
  let desmarcar = null;
  const cancelar = () => {
    if (!desmarcar) return false;
    desmarcar();
    desmarcar = null;
    return true;
  };
  return {
    cancelar,
    marcar(acao) {
      cancelar();
      const hora = agora() + ESPERA_ENERGIA;
      desmarcar = depois(ESPERA_ENERGIA, async () => {
        desmarcar = null;
        // O PC dormiu no meio da espera: nao desligar na cara de quem acabou de acorda-lo.
        if (agora() - hora > 10000) return registrar('O desligamento passou da hora e foi descartado.');
        try { await acao(); } catch (e) { registrar(`Não consegui desligar: ${e.message}`); }
      });
    },
  };
}

// ---------- PC ligado sem pedido ----------

const ESPERA_ACORDEI = 12000;
const ENTRADA_RECENTE = 3 * 60000;

// Com entrada automatica, o PC so fica aberto se a TV disser a tempo que pediu para liga-lo.
// lerAutomatica: true, false ou erro. lerEntrada: hora (ms) em que esta sessao entrou no Windows, ou erro.
function criarGuarda({ ligada = false, lerAutomatica, lerEntrada, bloquear, agora = Date.now,
  depois = (ms, f) => { setTimeout(f, ms); }, registrar = console.log } = {}) {
  let pedido = false, bloqueou = false;
  const naoBloqueia = motivo => { registrar(`Bloqueio na partida: não se aplica (${motivo}).`); return false; };

  const avaliar = async inicio => {
    if (!ligada) return naoBloqueia('opção desligada no config.json');
    let automatica;
    // Sem a confirmacao, alguem pode ter digitado o PIN: bloquear seria so incomodo.
    try { automatica = await lerAutomatica(); }
    catch (e) { return naoBloqueia(`não consegui confirmar a entrada automática: ${e.message}`); }
    if (automatica !== true) return naoBloqueia('a entrada automática do Windows está desligada');
    try {
      const idade = inicio - await lerEntrada();
      // Um minuto de tolerancia: o Windows pode acertar o relogio logo depois de entrar.
      if (!Number.isFinite(idade) || idade < -60000) throw new Error('horário inválido');
      if (idade >= ENTRADA_RECENTE) return naoBloqueia(`a entrada no Windows foi há ${Math.floor(idade / 60000)} min`);
    } catch (e) {
      // Aqui o PC entrou sem senha: na duvida, o seguro e bloquear.
      registrar(`Não consegui ler quando a entrada no Windows aconteceu (${e.message}); trato como recente.`);
    }
    registrar('Entrada automática recente: sem aviso da TV, a tela será bloqueada.');
    return true;
  };

  return {
    acordei() {
      if (bloqueou) return registrar('O aviso da TV chegou depois do bloqueio. É preciso entrar no Windows à mão.');
      if (!pedido) registrar('A TV avisou que pediu para ligar o PC.');
      pedido = true;
    },
    // Chamar antes de escutar: as leituras correm junto com a subida. A funcao devolvida comeca a contar o prazo.
    iniciar() {
      const avaliacao = avaliar(agora());
      return () => depois(ESPERA_ACORDEI, async () => {
        if (!await avaliacao) return;
        if (pedido) return registrar('O PC foi ligado pela TV: a tela fica aberta.');
        bloqueou = true;
        registrar('Ninguém pediu para ligar o PC pela TV: bloqueando a tela.');
        try { await bloquear(); } catch (e) { registrar(`Não consegui bloquear a tela: ${e.message}`); }
      });
    },
  };
}

module.exports = { criarUltimoJogo, criarClima, criarPendente, criarGuarda, quando };
