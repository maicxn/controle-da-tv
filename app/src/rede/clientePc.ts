import { ErroRede, pedir } from './pedir.ts';

export type Jogo = { id: string; nome: string };
export type UltimoJogo = { id: string; quando: string };
/** Programa do PC que abre na TV, já com o som nela. */
export type Atalho = { id: string; nome: string };
export type Monitor = { id: string; nome: string; ligado: boolean; principal: boolean };
export type Saida = { id: string; nome: string };
/** "saida" é o id de uma saída ou "padrao". */
export type Programa = { id: string; nome: string; saida: string };
export type Som = {
  saidas: (Saida & { padrao: boolean })[];
  /** Saída de antes do atalho, para voltar com um toque. */
  anterior: Saida | null;
  /** null: este Windows não deixa escolher por programa. */
  programas: Programa[] | null;
};

type Prazos = { lista: number; acao: number; rapido: number };

// A lista espera a TV responder ao PC; abrir jogo ainda troca as telas do Windows.
const PRAZOS: Prazos = { lista: 9000, acao: 45000, rapido: 3000 };

export const ehMac = (v: unknown): v is string => typeof v === 'string' && /^[\da-f]{12}$/i.test(v);

/** Só o que tem id e nome em texto; o resto da resposta é ignorado. */
const comNome = (lista: unknown): any[] =>
  (Array.isArray(lista) ? lista : []).filter(i => typeof i?.id === 'string' && typeof i?.nome === 'string');
const idNome = ({ id, nome }: Saida): Saida => ({ id, nome });

export function criarClientePc(base: string, prazos: Partial<Prazos> = {}) {
  const { lista, acao, rapido } = { ...PRAZOS, ...prazos };

  const pc = async (metodo: 'GET' | 'POST', rota: string, prazo: number) => {
    const r = await pedir(`${base}/api/${rota}`, { metodo, prazo, quem: 'O PC', cabecalhos: { 'x-controle': '1' } });
    let corpo: any = null;
    try {
      corpo = JSON.parse(r.texto);
    } catch {
      // Tratado abaixo: resposta que não é do nosso servidor.
    }
    if (r.status >= 400 || !corpo) {
      const erro = typeof corpo?.erro === 'string' ? corpo.erro : 'O PC deu uma resposta inesperada.';
      throw new ErroRede('recusado', erro, r.status);
    }
    return corpo;
  };

  const agir = async (rota: string, prazo = acao): Promise<string> => {
    const { ok } = await pc('POST', rota, prazo);
    return typeof ok === 'string' && ok ? ok : 'Pronto';
  };

  return {
    /** O PC dormindo às vezes nem recusa: só não responde. Por isso o prazo curto antes de uma ação. */
    responde: async () => {
      try {
        await pc('GET', 'pc-info', rapido);
        return true;
      } catch (e) {
        return e instanceof ErroRede && e.tipo === 'recusado';
      }
    },
    /** Endereço físico da placa de rede, que a TV usa para ligar o PC. */
    mac: async (): Promise<string | null> => {
      const { mac } = await pc('GET', 'pc-info', rapido);
      return ehMac(mac) ? mac : null;
    },
    jogos: async (): Promise<{ jogos: Jogo[]; atalhos: Atalho[]; ultimoJogo: UltimoJogo | null }> => {
      const { jogos, atalhos, ultimoJogo: u } = await pc('GET', 'botoes', lista);
      if (!Array.isArray(jogos)) throw new ErroRede('recusado', 'O PC deu uma resposta inesperada.');
      return {
        jogos: comNome(jogos).map(idNome),
        atalhos: comNome(atalhos).map(idNome),
        ultimoJogo: typeof u?.id === 'string' && typeof u?.quando === 'string' ? { id: u.id, quando: u.quando } : null,
      };
    },
    abrirJogo: (id: string) => agir(`jogo/${encodeURIComponent(id)}`),
    abrirAtalho: (id: string) => agir(`atalho/${encodeURIComponent(id)}`),
    monitores: async (): Promise<Monitor[]> => {
      const { monitores } = await pc('GET', 'monitores', lista);
      return comNome(monitores).map(m => ({ ...idNome(m), ligado: m.ligado === true, principal: m.principal === true }));
    },
    mudarMonitor: (id: string, ligar: boolean) => agir(`monitor/${encodeURIComponent(id)}/${ligar ? 'ligar' : 'desligar'}`),
    religarMonitores: () => agir('monitor/todos/ligar'),
    som: async (): Promise<Som> => {
      const { saidas, anterior, programas } = await pc('GET', 'som', lista);
      return {
        saidas: comNome(saidas).map(s => ({ ...idNome(s), padrao: s.padrao === true })),
        anterior: comNome([anterior]).map(idNome)[0] ?? null,
        programas: Array.isArray(programas)
          ? comNome(programas).map(p => ({ ...idNome(p), saida: typeof p.saida === 'string' ? p.saida : 'padrao' }))
          : null,
      };
    },
    trocarSom: (saida: string) => agir(`som/${encodeURIComponent(saida)}`),
    trocarSomDoPrograma: (programa: string, saida: string) =>
      agir(`som/app/${encodeURIComponent(programa)}/${encodeURIComponent(saida)}`),
    telasNormais: () => agir('telas'),
    nossaTela: () => agir('tela'),
    boaNoite: () => agir('boa-noite', rapido),
    desligar: () => agir('desligar-pc', rapido),
    cancelar: () => agir('cancelar', rapido),
  };
}

export type ClientePc = ReturnType<typeof criarClientePc>;
