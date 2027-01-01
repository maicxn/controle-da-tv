import AsyncStorage from '@react-native-async-storage/async-storage';
import { AJUSTES_PADRAO, PORTA_PC, PORTA_TV, normalizarEndereco, type Ajustes } from './rede/enderecos.ts';
import { ehMac, type Atalho, type Jogo, type UltimoJogo } from './rede/clientePc.ts';
import type { AppTv } from './rede/xmlTv.ts';

/** Última lista vista, para os botões aparecerem antes de a rede responder. */
export type Catalogo = { apps: AppTv[]; jogos: Jogo[]; atalhos: Atalho[]; ultimoJogo: UltimoJogo | null };

const CATALOGO_PADRAO: Catalogo = {
  apps: [
    { id: '837', nome: 'YouTube' },
    { id: '61322', nome: 'HBO Max' },
    { id: '12', nome: 'Netflix' },
    { id: '13', nome: 'Prime Video' },
  ],
  jogos: [],
  atalhos: [],
  ultimoJogo: null,
};

async function ler<T extends object>(chave: string, padrao: T): Promise<T> {
  try {
    const texto = await AsyncStorage.getItem(chave);
    return texto ? { ...padrao, ...JSON.parse(texto) } : padrao;
  } catch {
    return padrao;
  }
}

export async function lerAjustes(): Promise<Ajustes> {
  const a = await ler('ajustes', AJUSTES_PADRAO);
  return {
    tv: normalizarEndereco(String(a.tv), PORTA_TV) ?? AJUSTES_PADRAO.tv,
    pc: normalizarEndereco(String(a.pc), PORTA_PC) ?? AJUSTES_PADRAO.pc,
    serie: String(a.serie),
  };
}

export const salvarAjustes = (ajustes: Ajustes) => AsyncStorage.setItem('ajustes', JSON.stringify(ajustes));

export const lerCatalogo = () => ler('catalogo', CATALOGO_PADRAO);

export const salvarCatalogo = (catalogo: Catalogo) =>
  AsyncStorage.setItem('catalogo', JSON.stringify(catalogo)).catch(() => {});

/** MAC do PC: aprendido com ele ligado, usado para ligá-lo depois. */
export async function lerMac(): Promise<string | null> {
  const { mac } = await ler<{ mac: unknown }>('pc', { mac: null });
  return ehMac(mac) ? mac : null;
}

export const salvarMac = (mac: string) => AsyncStorage.setItem('pc', JSON.stringify({ mac })).catch(() => {});
