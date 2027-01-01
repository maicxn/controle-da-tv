import http from 'node:http';

export const INFO = (modo = 'PowerOn', serie = 'X00000TESTE1') => `<?xml version="1.0" encoding="UTF-8" ?>
<device-info>
	<serial-number>${serie}</serial-number>
	<friendly-device-name>32&quot; AOC Roku TV</friendly-device-name>
	<user-device-name>TV &amp; Som</user-device-name>
	<user-device-location>Quarto</user-device-location>
	<power-mode>${modo}</power-mode>
</device-info>`;

export const APPS = `<?xml version="1.0" encoding="UTF-8" ?>
<apps>
	<app id="tvinput.hdmi2" type="tvin" version="1.0.0">HDMI 2</app>
	<app id="12" type="appl" version="80.2">Netflix</app>
	<app id="773622" type="appl" version="2.18.1">Backdrops</app>
	<app id="61322" type="appl" version="22.2.0">Filmes &amp; S&#233;ries</app>
	<app id="dev" type="appl" version="1.0.2">Minha TV</app>
</apps>`;

/** Servidor HTTP local que anota os pedidos e responde com o que o teste mandar. */
export async function subir(responder) {
  const pedidos = [];
  const servidor = http.createServer((req, res) => {
    pedidos.push(`${req.method} ${req.url}`);
    responder(req, res, pedidos);
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const { port } = servidor.address();
  return {
    base: `http://127.0.0.1:${port}`,
    porta: port,
    pedidos,
    fechar: () => {
      servidor.closeAllConnections();
      return new Promise(ok => servidor.close(ok));
    },
  };
}

/** TV falsa com estado de energia e app em primeiro plano. */
export async function tvFalsa({ ligada = true } = {}) {
  const estado = { modo: ligada ? 'PowerOn' : 'DisplayOff', status: 0 };
  const tv = await subir((req, res) => {
    const fim = (status, texto = '') => { res.writeHead(status); res.end(texto); };
    if (estado.status) return fim(estado.status);
    if (req.url === '/query/device-info') return fim(200, INFO(estado.modo));
    if (req.url === '/query/apps') return fim(200, APPS);
    if (req.url === '/query/active-app') return fim(200, '<active-app><app id="12" type="appl">Netflix</app></active-app>');
    if (req.method === 'POST' && req.url.startsWith('/keypress/Power')) { estado.modo = req.url.slice(10) === 'PowerOn' ? 'PowerOn' : 'DisplayOff'; return fim(200); }
    if (req.method === 'POST' && req.url.startsWith('/keypress/')) return fim(200);
    if (req.method === 'POST' && /^\/launch\/(12|dev|tvinput\.hdmi2)\b/.test(req.url)) return fim(200);
    fim(404);
  });
  return { ...tv, estado };
}
