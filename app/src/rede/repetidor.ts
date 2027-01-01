type Opcoes = { espera?: number; intervalo?: number };

/**
 * Repete uma ação enquanto o botão está seguro. A próxima só sai depois da resposta
 * da anterior: assim não sobra fila de teclas andando na TV depois de soltar o dedo.
 */
export function criarRepetidor(acao: () => Promise<boolean>, { espera = 400, intervalo = 110 }: Opcoes = {}) {
  let rodada = 0;
  let relogio: ReturnType<typeof setTimeout> | undefined;

  const parar = () => {
    rodada++;
    clearTimeout(relogio);
  };

  const comecar = () => {
    parar();
    const minha = rodada;
    const ciclo = async (pausa: number) => {
      const inicio = Date.now();
      const continuar = await acao();
      if (!continuar || minha !== rodada) return;
      relogio = setTimeout(() => void ciclo(intervalo), Math.max(0, pausa - (Date.now() - inicio)));
    };
    void ciclo(espera);
  };

  return { comecar, parar };
}
