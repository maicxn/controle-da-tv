import { PORTA_TV } from './enderecos.ts';
import { pedir } from './pedir.ts';
import { lerInfo, type InfoTv } from './xmlTv.ts';

export type TvAchada = InfoTv & { endereco: string };

type Opcoes = {
  /** Prefixos como "192.168.0.". */
  subRedes: string[];
  serie: string;
  porta?: number;
  lote?: number;
  prazo?: number;
  cancelar?: AbortSignal;
  aoAvancar?: (fracao: number) => void;
};

/** Varre a rede em lotes. Para assim que acha a TV com o número de série certo. */
export async function procurarTv({
  subRedes, serie, porta = PORTA_TV, lote = 32, prazo = 1200, cancelar, aoAvancar,
}: Opcoes): Promise<{ certa: TvAchada | null; outras: TvAchada[] }> {
  const enderecos = [...new Set(subRedes)].flatMap(rede =>
    Array.from({ length: 254 }, (_, i) => `http://${rede}${i + 1}:${porta}`));
  const outras: TvAchada[] = [];

  const sondar = async (endereco: string): Promise<TvAchada | null> => {
    try {
      const r = await pedir(`${endereco}/query/device-info`, { prazo, quem: 'A TV', cancelar });
      const info = r.status === 200 ? lerInfo(r.texto) : null;
      return info && { ...info, endereco };
    } catch {
      return null;
    }
  };

  for (let i = 0; i < enderecos.length && !cancelar?.aborted; i += lote) {
    const achadas = (await Promise.all(enderecos.slice(i, i + lote).map(sondar))).filter(a => a !== null);
    const certa = achadas.find(a => a.serie === serie);
    if (certa) return { certa, outras };
    outras.push(...achadas);
    aoAvancar?.(Math.min(1, (i + lote) / enderecos.length));
  }
  return { certa: null, outras };
}
