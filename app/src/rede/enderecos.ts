export type Ajustes = { tv: string; pc: string; serie: string };

export const PORTA_TV = 8060;
export const PORTA_PC = 8123;

// Vem do .env na montagem. Sem ele fica vazio, e a pessoa procura a TV pelo app.
const daCasa = (ip: string | undefined, porta: number) => (ip ? `http://${ip}:${porta}` : '');

export const AJUSTES_PADRAO: Ajustes = {
  tv: daCasa(process.env.EXPO_PUBLIC_TV_IP, PORTA_TV),
  pc: daCasa(process.env.EXPO_PUBLIC_PC_IP, PORTA_PC),
  // Vazio de propósito: este código vai para a nuvem. Os Ajustes guardam o número da TV escolhida.
  serie: '',
};

const REDE_LOCAL = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

function ipLocal(host: string) {
  const partes = host.split('.');
  return partes.length === 4 && partes.every(p => /^\d{1,3}$/.test(p) && Number(p) <= 255) && REDE_LOCAL.test(host);
}

/** Aceita "192.168.0.10", com ou sem http:// e porta. Devolve null se não for da rede de casa. */
export function normalizarEndereco(texto: string, portaPadrao: number): string | null {
  // No teclado numérico em português é fácil sair vírgula no lugar do ponto.
  const m = texto.trim().replace(/,/g, '.').match(/^(?:http:\/\/)?([\w.-]+)(?::(\d{1,5}))?\/?$/i);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const porta = m[2] ? Number(m[2]) : portaPadrao;
  if (porta < 1 || porta > 65535) return null;
  if (!ipLocal(host) && !/^[a-z\d-]+\.local$/.test(host)) return null;
  return `http://${host}:${porta}`;
}

/** "http://192.168.0.10:8060" vira "192.168.0.10" para mostrar no campo. */
export function enderecoCurto(endereco: string, portaPadrao: number) {
  return endereco.replace(/^http:\/\//, '').replace(new RegExp(`:${portaPadrao}$`), '');
}

/** "192.168.0." a partir de um IP ou endereço; null se não for IP da rede de casa. */
export function subRede(endereco: string | null | undefined): string | null {
  const host = (endereco ?? '').replace(/^http:\/\//, '').split(':')[0];
  return ipLocal(host) ? host.slice(0, host.lastIndexOf('.') + 1) : null;
}
