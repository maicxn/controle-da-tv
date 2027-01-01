export type TipoDeErro = 'semContato' | 'demorou' | 'recusado';

/** Erro com texto pronto para mostrar na tela. */
export class ErroRede extends Error {
  tipo: TipoDeErro;
  status: number;

  constructor(tipo: TipoDeErro, mensagem: string, status = 0) {
    super(mensagem);
    this.name = 'ErroRede';
    this.tipo = tipo;
    this.status = status;
  }
}

type Opcoes = {
  metodo?: 'GET' | 'POST';
  prazo: number;
  /** Como chamar o aparelho nas mensagens: "A TV", "O PC". */
  quem: string;
  cabecalhos?: Record<string, string>;
  cancelar?: AbortSignal;
};

/** Faz o pedido com prazo. O status HTTP fica para quem chamou decidir. */
export async function pedir(url: string, { metodo = 'GET', prazo, quem, cabecalhos, cancelar }: Opcoes) {
  const controle = new AbortController();
  let esgotou = false;
  const abortar = () => controle.abort();
  const relogio = setTimeout(() => {
    esgotou = true;
    abortar();
  }, prazo);
  if (cancelar?.aborted) abortar();
  cancelar?.addEventListener('abort', abortar);
  try {
    const r = await fetch(url, {
      method: metodo,
      headers: cabecalhos,
      body: metodo === 'POST' ? '' : undefined,
      signal: controle.signal,
    });
    return { status: r.status, texto: await r.text() };
  } catch {
    throw esgotou
      ? new ErroRede('demorou', `${quem} demorou para responder.`)
      : new ErroRede('semContato', `${quem} não respondeu.`);
  } finally {
    clearTimeout(relogio);
    cancelar?.removeEventListener('abort', abortar);
  }
}
