import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Monitor, Som } from './rede/clientePc.ts';
import { ErroRede } from './rede/pedir.ts';
import type { Controle } from './useControle.ts';

/** Monitores e som do PC. Só existe com a aba aberta: fora dela não consulta nada. */
export function usePc(c: Controle) {
  const { pc, noPc, agirNoPc, estadoPc, procurarPc } = c;
  const [monitores, setMonitores] = useState<Monitor[] | null>(null);
  const [som, setSom] = useState<Som | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Só a leitura mais nova vale; sair da aba também descarta a que estiver no caminho.
  const vez = useRef(0);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);

  const carregar = useCallback(async () => {
    const minha = ++vez.current;
    try {
      await noPc(async () => {
        const [m, s] = await Promise.all([pc.monitores(), pc.som()]);
        if (minha === vez.current) {
          setMonitores(m);
          setSom(s);
          setErro(null);
        }
        return '';
      });
    } catch (e) {
      if (minha !== vez.current) return;
      const antigo = e instanceof ErroRede && e.status === 404;
      setErro(antigo ? 'O programa do PC está desatualizado. Feche e abra de novo a janela "Controle da TV" no PC.'
        : e instanceof ErroRede ? e.message : 'Algo deu errado. Tente de novo.');
    }
  }, [pc, noPc]);

  useEffect(() => () => {
    vez.current++;
    clearTimeout(relogio.current);
  }, []);

  // Ao abrir a aba, confere se o PC que parecia desligado voltou.
  useEffect(() => {
    if (estadoPc === 'desligado') procurarPc();
  }, []);

  useEffect(() => {
    if (estadoPc !== 'ligado') return;
    void carregar();
    const ouvinte = AppState.addEventListener('change', s => {
      if (s === 'active') void carregar();
    });
    return () => ouvinte.remove();
  }, [estadoPc, carregar]);

  const mudar = async (chave: string, comeco: string, acao: () => Promise<string>, deNovo = false) => {
    await agirNoPc(chave, comeco, acao);
    await carregar();
    // A saída de som de um monitor aparece ou some um pouco depois dele.
    clearTimeout(relogio.current);
    if (deNovo) relogio.current = setTimeout(() => void carregar(), 2500);
  };

  return {
    monitores, som, erro, carregar,
    mudarMonitor: (m: Monitor) => mudar(`monitor/${m.id}`, `${m.ligado ? 'Desligando' : 'Ligando'} ${m.nome}…`, () => pc.mudarMonitor(m.id, !m.ligado), true),
    religar: () => mudar('monitor/todos', 'Religando os monitores…', pc.religarMonitores, true),
    trocarSom: (id: string) => mudar(`som/${id}`, 'Trocando o som…', () => pc.trocarSom(id)),
    trocarPrograma: (programa: string, id: string) =>
      mudar(`som/${programa}/${id}`, 'Trocando o som…', () => pc.trocarSomDoPrograma(programa, id)),
  };
}
