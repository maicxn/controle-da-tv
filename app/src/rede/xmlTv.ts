export type AppTv = { id: string; nome: string };
export type InfoTv = { serie: string; nome: string; local: string; ligada: boolean };

const SIMBOLOS: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

// Uma passada só: "&amp;lt;" vira "&lt;", não "<".
export function desescapar(texto: string) {
  return texto.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (tudo, hex, dec, nome) => {
    if (nome) return SIMBOLOS[nome.toLowerCase()];
    const codigo = hex ? parseInt(hex, 16) : Number(dec);
    return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : tudo;
  });
}

export function lerApps(xml: string): AppTv[] {
  return [...xml.matchAll(/<app\s[^>]*?\bid="([^"]+)"[^>]*>([^<]*)<\/app>/g)].map(m => ({
    id: desescapar(m[1]),
    nome: desescapar(m[2]).trim(),
  }));
}

/** Devolve null quando a resposta não é de uma TV Roku. */
export function lerInfo(xml: string): InfoTv | null {
  const campo = (nome: string) => desescapar(xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1] ?? '').trim();
  const serie = campo('serial-number');
  if (!xml.includes('<device-info>') || !serie) return null;
  return {
    serie,
    nome: campo('user-device-name') || campo('friendly-device-name') || 'TV',
    local: campo('user-device-location'),
    ligada: campo('power-mode') === 'PowerOn',
  };
}

/** Id do app em primeiro plano; null na tela inicial da TV. */
export function lerAppAtivo(xml: string): string | null {
  return lerApps(xml)[0]?.id ?? null;
}
