import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState } from 'react-native';
import { lerCatalogo, lerMac, salvarCatalogo, salvarMac, type Catalogo } from './guardado.ts';
import { criarClientePc, type Atalho, type Jogo } from './rede/clientePc.ts';
import { ErroEscrita, criarClienteTv, type Tecla } from './rede/clienteTv.ts';
import type { Ajustes } from './rede/enderecos.ts';
import { ErroRede } from './rede/pedir.ts';
import type { AppTv, InfoTv } from './rede/xmlTv.ts';
import { vibrarErro } from './vibrar.ts';

export type EstadoPc = 'procurando' | 'ligado' | 'ligando' | 'desligado';
/** Desligamento que o PC vai fazer em "ate" e que ainda dá para cancelar. */
export type Pendente = { ate: number };
export type Aviso = { texto: string; erro: boolean };
/** undefined: ainda não se sabe; null: não respondeu. */
export type EstadoTv = InfoTv | null | undefined;

const ESPERA_ENERGIA = 15000;
// Ligar pode incluir o PIN do Windows: o servidor só sobe depois da entrada.
const LIMITE_LIGANDO = 5 * 60000;

const semResposta = (e: unknown) => e instanceof ErroRede && e.tipo !== 'recusado';

/** Estado e ações do controle. Só existe enquanto o app está na frente: em segundo plano não consulta nada. */
export function useControle(ajustes: Ajustes) {
  const tv = useMemo(() => criarClienteTv(ajustes.tv), [ajustes.tv]);
  const pc = useMemo(() => criarClientePc(ajustes.pc), [ajustes.pc]);

  const [infoTv, setInfoTv] = useState<EstadoTv>(undefined);
  const [appAtivo, setAppAtivo] = useState<string | null>(null);
  const [estadoPc, setEstadoPc] = useState<EstadoPc>('procurando');
  const [catalogo, setCatalogo] = useState<Catalogo>({ apps: [], jogos: [], atalhos: [], ultimoJogo: null });
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [pendente, setPendente] = useState<Pendente | null>(null);

  const mac = useRef<string | null>(null);
  const macConferido = useRef<unknown>(null);
  const ligandoAte = useRef(0);
  const relogioAviso = useRef<ReturnType<typeof setTimeout>>(undefined);
  const emUso = useRef(false);
  const [escrevendo, setEscrevendo] = useState(false);
  const escritaEmUso = useRef(false);

  const avisar = useCallback((texto: string, erro = false, dura = erro ? 5000 : 2500) => {
    clearTimeout(relogioAviso.current);
    setAviso({ texto, erro });
    AccessibilityInfo.announceForAccessibility(texto);
    if (erro) vibrarErro();
    relogioAviso.current = setTimeout(() => setAviso(null), dura);
  }, []);
  useEffect(() => () => clearTimeout(relogioAviso.current), []);

  const falhou = useCallback((e: unknown) => {
    avisar(e instanceof ErroRede ? e.message : 'Algo deu errado. Tente de novo.', true);
  }, [avisar]);

  const guardar = useCallback((parte: Partial<Catalogo>) => {
    setCatalogo(antes => {
      const novo = { ...antes, ...parte };
      void salvarCatalogo(novo);
      return novo;
    });
  }, []);

  // Cada consulta ignora a resposta se o endereço mudou enquanto ela vinha.
  const tvAtual = useRef(tv);
  const pcAtual = useRef(pc);
  useEffect(() => {
    tvAtual.current = tv;
    pcAtual.current = pc;
  }, [tv, pc]);

  const verTv = useCallback(async () => {
    try {
      const info = await tv.info();
      if (tvAtual.current !== tv) return;
      setInfoTv(info);
      const ativo = info.ligada ? await tv.appAtivo().catch(() => null) : null;
      if (tvAtual.current === tv) setAppAtivo(ativo);
    } catch {
      if (tvAtual.current !== tv) return;
      setInfoTv(null);
      setAppAtivo(null);
    }
  }, [tv]);

  const verApps = useCallback(async () => {
    try {
      const apps = await tv.apps();
      if (apps.length && tvAtual.current === tv) guardar({ apps });
    } catch {
      // Fica a última lista guardada.
    }
  }, [tv, guardar]);

  const verPc = useCallback(async () => {
    try {
      const lido = await pc.jogos();
      if (pcAtual.current !== pc) return;
      guardar(lido);
      ligandoAte.current = 0;
      setEstadoPc('ligado');
    } catch {
      if (pcAtual.current === pc) setEstadoPc(Date.now() < ligandoAte.current ? 'ligando' : 'desligado');
      return;
    }
    if (macConferido.current === pc) return;
    try {
      const lido = await pc.mac();
      if (!lido || pcAtual.current !== pc) return;
      macConferido.current = pc;
      mac.current = lido;
      void salvarMac(lido);
    } catch {
      // Fica o último MAC guardado; tenta de novo na próxima consulta.
    }
  }, [pc, guardar]);

  useEffect(() => {
    void lerMac().then(m => { mac.current ??= m; });
  }, []);

  // Enquanto liga, olha mais vezes para liberar os jogos logo.
  useEffect(() => {
    if (estadoPc !== 'ligando') return;
    const relogio = setInterval(() => void verPc(), 5000);
    return () => clearInterval(relogio);
  }, [estadoPc, verPc]);

  useEffect(() => {
    if (!pendente) return;
    const relogio = setTimeout(() => setPendente(null), Math.max(0, pendente.ate - Date.now()));
    return () => clearTimeout(relogio);
  }, [pendente]);

  const procurarPc = useCallback(() => {
    setEstadoPc('procurando');
    void verPc();
  }, [verPc]);

  useEffect(() => {
    let vivo = true;
    let relogios: ReturnType<typeof setInterval>[] = [];
    const parar = () => {
      relogios.forEach(clearInterval);
      relogios = [];
    };
    const comecar = () => {
      parar();
      void verTv();
      void verApps();
      void verPc();
      relogios = [setInterval(() => void verTv(), 10000), setInterval(() => void verPc(), 30000)];
    };
    setInfoTv(undefined);
    setEstadoPc('procurando');
    void lerCatalogo().then(c => {
      if (!vivo) return;
      setCatalogo(antes => (antes.apps.length ? antes : c));
      if (AppState.currentState !== 'background') comecar();
    });
    // Voltar ao app também cobre a pergunta de Rede Local do iPhone: ao aceitar, consulta de novo.
    const ouvinte = AppState.addEventListener('change', s => {
      if (s === 'active') comecar();
      else if (s === 'background') parar();
    });
    return () => {
      vivo = false;
      parar();
      ouvinte.remove();
    };
  }, [verTv, verApps, verPc]);

  /** Devolve se deu certo, para a repetição parar no primeiro erro. */
  const tecla = useCallback(async (t: Tecla) => {
    try {
      await tv.tecla(t);
      return true;
    } catch (e) {
      falhou(e);
      if (semResposta(e)) void verTv();
      return false;
    }
  }, [tv, falhou, verTv]);

  /** Um texto por vez, sem travar os outros botões. Devolve o que não foi para a TV; vazio se foi tudo. */
  const escrever = useCallback(async (texto: string) => {
    if (escritaEmUso.current) return texto;
    escritaEmUso.current = true;
    setEscrevendo(true);
    try {
      await tv.escrever(texto);
      avisar('Enviado para a TV');
      return '';
    } catch (e) {
      falhou(e);
      if (semResposta(e)) void verTv();
      return e instanceof ErroEscrita ? e.falta : texto;
    } finally {
      escritaEmUso.current = false;
      setEscrevendo(false);
    }
  }, [tv, avisar, falhou, verTv]);

  /** Ações demoradas: uma por vez, com aviso do começo ao fim. */
  const agir = useCallback(async (chave: string, comeco: string, acao: () => Promise<string>, dura?: number) => {
    if (emUso.current) return;
    emUso.current = true;
    setOcupado(chave);
    avisar(comeco, false, 60000);
    try {
      avisar(await acao(), false, dura);
    } catch (e) {
      falhou(e);
    } finally {
      emUso.current = false;
      setOcupado(null);
      void verTv();
    }
  }, [avisar, falhou, verTv]);

  /** Sem contato marca o PC como desligado; demora não, porque ele pode estar trocando as telas. */
  const noPc = useCallback(async (acao: () => Promise<string>) => {
    try {
      return await acao();
    } catch (e) {
      if (e instanceof ErroRede && e.tipo === 'semContato') setEstadoPc('desligado');
      throw e;
    }
  }, []);

  /** Quem liga é a TV: no Expo Go o app não consegue mandar o sinal de ligar pela rede. */
  const ligarPc = (abrir?: { jogo?: Jogo; atalho?: Atalho }) => agir('ligar', 'Pedindo para a TV ligar o PC…', async () => {
    if (!mac.current) throw new ErroRede('recusado', 'Ligue o PC pelo botão desta vez. Depois o app aprende a ligar.');
    await tv.abrirNossaTela(ajustes.pc, { mac: mac.current, acordar: true, jogo: abrir?.jogo?.id, atalho: abrir?.atalho?.id });
    ligandoAte.current = Date.now() + LIMITE_LIGANDO;
    setEstadoPc('ligando');
    const nome = (abrir?.jogo ?? abrir?.atalho)?.nome;
    return nome ? `Ligando o PC. Se o Windows pedir o PIN, entre para o ${nome} abrir` : 'Ligando o PC. Se o Windows pedir o PIN, entre';
  }, 8000);

  /** Jogo ou atalho: com o PC desligado, oferece ligar e abrir em seguida. */
  const abrirNoPc = async (chave: string, nome: string, abrir: () => Promise<string>, aoLigar: { jogo?: Jogo; atalho?: Atalho }) => {
    let semPc = false;
    await agir(chave, `Abrindo ${nome}…`, async () => {
      if (await pc.responde()) return noPc(abrir);
      semPc = true;
      setEstadoPc('desligado');
      return 'O PC não respondeu';
    });
    if (!semPc) return;
    Alert.alert('Ligar o PC e abrir?', `O PC não respondeu. Se o Windows pedir o PIN, entre para o ${nome} abrir.`, [
      { text: 'Agora não', style: 'cancel' },
      { text: 'Ligar e abrir', onPress: () => void ligarPc(aoLigar) },
    ]);
  };

  const boaNoite = () => agir('boa-noite', 'Avisando o PC…', async () => {
    if (await pc.responde()) {
      const texto = await pc.boaNoite();
      setPendente({ ate: Date.now() + ESPERA_ENERGIA });
      return texto;
    }
    setEstadoPc('desligado');
    await tv.tecla('PowerOff');
    return 'O PC não respondeu. Desliguei só a TV';
  });

  const desligarPc = () => agir('desligar-pc', 'Avisando o PC…', () => noPc(async () => {
    const texto = await pc.desligar();
    setPendente({ ate: Date.now() + ESPERA_ENERGIA });
    return texto;
  }));

  return {
    infoTv, appAtivo, estadoPc, catalogo, aviso, ocupado, pendente, escrevendo,
    icone: tv.icone,
    tecla,
    escrever,
    procurarPc,
    energia: () => agir('energia', 'Vendo se a TV está ligada…', async () =>
      (await tv.alternarEnergia()) ? 'Ligando a TV' : 'Desligando a TV'),
    abrirApp: (app: AppTv) => agir(`app/${app.id}`, `Abrindo ${app.nome}…`, async () => {
      await tv.abrirApp(app.id);
      return `Abrindo ${app.nome}`;
    }),
    abrirPc: () => agir('pc', 'Indo para o PC…', async () => {
      await tv.abrirPc();
      return 'TV no PC';
    }),
    abrirNossaTela: () => agir('tela', 'Abrindo a nossa tela…', async () => {
      if (estadoPc === 'ligado') {
        try {
          return await noPc(pc.nossaTela);
        } catch (e) {
          if (!(e instanceof ErroRede && e.tipo === 'semContato')) throw e;
        }
      }
      // A tela está instalada na TV: abre mesmo com o PC desligado.
      await tv.abrirNossaTela(ajustes.pc, { mac: mac.current });
      return 'Nossa tela na TV';
    }),
    abrirJogo: (jogo: Jogo) => abrirNoPc(`jogo/${jogo.id}`, jogo.nome, () => pc.abrirJogo(jogo.id), { jogo }),
    abrirAtalho: (atalho: Atalho) => abrirNoPc(`atalho/${atalho.id}`, atalho.nome, () => pc.abrirAtalho(atalho.id), { atalho }),
    pc,
    noPc,
    agirNoPc: (chave: string, comeco: string, acao: () => Promise<string>) => agir(chave, comeco, () => noPc(acao)),
    ligarPc: () => ligarPc(),
    /** O próprio menu é a confirmação: nada acontece sem o segundo toque. */
    menuDesligar: () => Alert.alert('Boa noite?', 'Desliga a TV e o PC em 15 segundos. Salve o que estiver aberto; dá para cancelar.', [
      { text: 'Desligar a TV e o PC', style: 'destructive', onPress: () => void boaNoite() },
      { text: 'Desligar só o PC', onPress: () => void desligarPc() },
      { text: 'Voltar', style: 'cancel' },
    ]),
    /** Fora da fila de ações: cancelar não pode esperar outra terminar. */
    cancelarDesligar: async () => {
      try {
        avisar(await pc.cancelar());
        setPendente(null);
      } catch (e) {
        falhou(e);
      }
    },
    telasNormais: () => agir('telas', 'Arrumando as telas do PC…', () => noPc(pc.telasNormais)),
  };
}

export type Controle = ReturnType<typeof useControle>;
