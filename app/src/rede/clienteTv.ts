import { ErroRede, pedir } from './pedir.ts';
import { lerAppAtivo, lerApps, lerInfo } from './xmlTv.ts';

export type Tecla =
  | 'Home' | 'Back' | 'Up' | 'Down' | 'Left' | 'Right' | 'Select' | 'Info' | 'Play'
  | 'VolumeUp' | 'VolumeDown' | 'VolumeMute' | 'PowerOn' | 'PowerOff' | 'Backspace';

export const ENTRADA_PC = 'tvinput.hdmi2';
const NOSSA_TELA = 'dev';
// 773622 é o Backdrops, que o usuário já escondia no controle antigo.
const OCULTOS = new Set([NOSSA_TELA, '773622']);

type Abertura = {
  mac?: string | null;
  /** A TV liga o PC pela rede e espera ele responder. */
  acordar?: boolean;
  /** Jogo que a TV pede ao PC assim que ele responder. */
  jogo?: string;
  /** O mesmo, para um atalho do PC. */
  atalho?: string;
};

/** O envio de um texto parou no meio. */
export class ErroEscrita extends ErroRede {
  /** O que a TV não confirmou: basta enviar isto para completar, sem repetir o começo. */
  falta: string;

  constructor(causa: ErroRede, falta: string) {
    super(causa.tipo, causa.message, causa.status);
    this.falta = falta;
  }
}

/** Um item por tecla. Metade solta de emoji fica de fora: encodeURIComponent lança erro com ela. */
const letras = (texto: string) =>
  [...texto.normalize('NFC').replace(/\r\n?|[\n\u2028\u2029]/g, ' ')].filter(l => !/^[\uD800-\uDFFF]$/.test(l));

export function criarClienteTv(base: string, prazo = 4000) {
  const tv = async (metodo: 'GET' | 'POST', rota: string) => {
    const r = await pedir(base + rota, { metodo, prazo, quem: 'A TV' });
    if (r.status === 401 || r.status === 403) throw new ErroRede('recusado', 'A TV bloqueou esse comando.', r.status);
    if (r.status >= 400) throw new ErroRede('recusado', `A TV respondeu com erro ${r.status}.`, r.status);
    return r.texto;
  };

  const abrir = async (rota: string, seFaltar: string) => {
    try {
      await tv('POST', `/launch/${rota}`);
    } catch (e) {
      if (e instanceof ErroRede && e.status === 404) throw new ErroRede('recusado', seFaltar, 404);
      throw e;
    }
  };

  const info = async () => {
    const lido = lerInfo(await tv('GET', '/query/device-info'));
    if (!lido) throw new ErroRede('recusado', 'Esse endereço não é de uma TV Roku.');
    return lido;
  };

  return {
    info,
    tecla: async (tecla: Tecla) => {
      await tv('POST', `/keypress/${tecla}`);
    },
    /** Digita no teclado aberto na TV, uma letra por vez: em paralelo elas chegariam fora de ordem. */
    escrever: async (texto: string) => {
      const fila = letras(texto);
      for (const [i, letra] of fila.entries()) {
        try {
          await tv('POST', `/keypress/Lit_${encodeURIComponent(letra)}`);
        } catch (e) {
          throw e instanceof ErroRede ? new ErroEscrita(e, fila.slice(i).join('')) : e;
        }
      }
    },
    apps: async () =>
      lerApps(await tv('GET', '/query/apps')).filter(a => !a.id.startsWith('tvinput') && !OCULTOS.has(a.id)),
    appAtivo: async () => lerAppAtivo(await tv('GET', '/query/active-app')),
    icone: (id: string) => `${base}/query/icon/${encodeURIComponent(id)}`,
    abrirApp: (id: string) => abrir(encodeURIComponent(id), 'Esse app não está instalado na TV.'),
    abrirPc: () => abrir(ENTRADA_PC, 'A TV não achou a entrada HDMI 2.'),
    abrirNossaTela: (enderecoPc: string, { mac, acordar, jogo, atalho }: Abertura = {}) => abrir(
      `${NOSSA_TELA}?servidor=${encodeURIComponent(enderecoPc)}`
        + (mac ? `&mac=${mac}` : '')
        + (acordar ? '&acordar=1' : '')
        + (jogo ? `&jogo=${encodeURIComponent(jogo)}` : '')
        + (atalho ? `&atalho=${encodeURIComponent(atalho)}` : ''),
      'A nossa tela não está instalada na TV.'),
    /** Lê o estado antes de agir, para nunca fazer o contrário do pedido. Devolve se ficou ligada. */
    alternarEnergia: async () => {
      const { ligada } = await info();
      await tv('POST', `/keypress/${ligada ? 'PowerOff' : 'PowerOn'}`);
      return !ligada;
    },
  };
}

export type ClienteTv = ReturnType<typeof criarClienteTv>;
