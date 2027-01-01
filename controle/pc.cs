// Monitores, som e janelas do Windows. Compilado uma vez por pc.ps1 (C# 5, .NET Framework). Quem decide o que fazer e o Node.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

public static class Pc {
    public static string Json(object o) { return new JavaScriptSerializer().Serialize(o); }
    public static List<Pedido> Pedidos(string json) { return new JavaScriptSerializer().Deserialize<List<Pedido>>(json); }
    public static Alvo Alvo(string json) { return new JavaScriptSerializer().Deserialize<Alvo>(json); }

    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint acesso, bool herda, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr h, uint f, StringBuilder s, ref uint n);
    public static string ExeDe(uint pid) {
        var h = OpenProcess(0x1000, false, pid);
        if (h == IntPtr.Zero) return null;
        try { uint n = 1024; var s = new StringBuilder((int)n); return QueryFullProcessImageNameW(h, 0, s, ref n) ? s.ToString() : null; }
        finally { CloseHandle(h); }
    }
}

// ---------- Monitores ----------

// Tudo o que e preciso para religar o monitor do mesmo jeito. Sem numero de placa ou de DISPLAY, que mudam ao reiniciar.
public class Modo {
    public uint largura { get; set; } public uint altura { get; set; } public uint formato { get; set; }
    public uint rotacao { get; set; } public uint escala { get; set; } public uint hzNum { get; set; } public uint hzDen { get; set; }
    public uint varredura { get; set; } public string sinal { get; set; }
}
public class Monitor {
    public string caminho { get; set; } public string codigo { get; set; } public string nome { get; set; } public bool ligado { get; set; }
    public int x { get; set; } public int y { get; set; } public Modo modo { get; set; }
}
// Um monitor que deve ficar ligado. Com "modo", o caminho e montado do zero; sem ele, vale o que ja esta em uso.
public class Pedido { public string caminho { get; set; } public int x { get; set; } public int y { get; set; } public Modo modo { get; set; } }

public static class Monitores {
    [StructLayout(LayoutKind.Sequential)] struct LUID { public uint Baixo; public int Alto; }
    [StructLayout(LayoutKind.Sequential)] struct ORIGEM { public LUID placa; public uint id, modo, estado; }
    [StructLayout(LayoutKind.Sequential)] struct DESTINO {
        public LUID placa; public uint id, modo, tecnologia, rotacao, escala, hzNum, hzDen, varredura; public int disponivel; public uint estado;
    }
    [StructLayout(LayoutKind.Sequential)] struct CAMINHO { public ORIGEM o; public DESTINO d; public uint flags; }
    [StructLayout(LayoutKind.Sequential)] struct MODO {
        public uint tipo, id; public LUID placa;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 48)] public byte[] dados;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct NOME_DESTINO {
        public uint tipo, tamanho; public LUID placa; public uint id, flags, tecnologia; public ushort fabricante, produto; public uint conector;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string nome;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string caminho;
    }
    [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint nc, out uint nm);
    [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint nc, [Out] CAMINHO[] c, ref uint nm, [Out] MODO[] m, IntPtr t);
    [DllImport("user32.dll")] static extern int SetDisplayConfig(uint nc, [In] CAMINHO[] c, uint nm, [In] MODO[] m, uint flags);
    [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref NOME_DESTINO n);

    const uint TODOS = 1, ATIVOS = 2, SEM_MODO = 0xffffffff;
    const uint VALIDAR = 0x40, APLICAR = 0x80, ESTENDER = 0x4, FORNECIDA = 0x20, SALVAR = 0x200, AJUSTAR = 0x400;

    static void Consultar(uint quais, out CAMINHO[] c, out MODO[] m) {
        // A configuracao pode mudar entre as duas chamadas: 122 = espaco insuficiente, tenta de novo.
        for (int vez = 0; ; vez++) {
            uint nc, nm;
            int e = GetDisplayConfigBufferSizes(quais, out nc, out nm);
            if (e != 0) throw new Exception("O Windows não informou as telas (código " + e + ").");
            c = new CAMINHO[nc]; m = new MODO[nm];
            e = QueryDisplayConfig(quais, ref nc, c, ref nm, m, IntPtr.Zero);
            if (e == 122 && vez < 3) continue;
            if (e != 0) throw new Exception("O Windows não informou as telas (código " + e + ").");
            Array.Resize(ref c, (int)nc); Array.Resize(ref m, (int)nm);
            return;
        }
    }
    static string Chave(LUID p, uint id) { return p.Alto + ":" + p.Baixo + ":" + id; }
    static NOME_DESTINO Nome(DESTINO d) {
        var n = new NOME_DESTINO { tipo = 2, placa = d.placa, id = d.id };
        n.tamanho = (uint)Marshal.SizeOf(typeof(NOME_DESTINO));
        return DisplayConfigGetDeviceInfo(ref n) == 0 ? n : new NOME_DESTINO();
    }

    public static List<Monitor> Listar() {
        CAMINHO[] ativos, todos; MODO[] modos, semUso;
        Consultar(ATIVOS, out ativos, out modos);
        Consultar(TODOS, out todos, out semUso);
        var r = new List<Monitor>(); var vistos = new HashSet<string>();
        for (int i = 0; i < ativos.Length + todos.Length; i++) {
            bool ligado = i < ativos.Length;
            var c = ligado ? ativos[i] : todos[i - ativos.Length];
            if ((!ligado && c.d.disponivel == 0) || !vistos.Add(Chave(c.d.placa, c.d.id))) continue;
            var n = Nome(c.d);
            if (string.IsNullOrEmpty(n.caminho)) continue;
            var partes = n.caminho.Split('#');
            var mon = new Monitor { caminho = n.caminho, nome = n.nome ?? "", codigo = partes.Length > 1 ? partes[1] : "", ligado = ligado };
            if (ligado) {
                var o = modos[c.o.modo].dados;
                mon.x = BitConverter.ToInt32(o, 12); mon.y = BitConverter.ToInt32(o, 16);
                mon.modo = new Modo {
                    largura = BitConverter.ToUInt32(o, 0), altura = BitConverter.ToUInt32(o, 4), formato = BitConverter.ToUInt32(o, 8),
                    rotacao = c.d.rotacao, escala = c.d.escala, hzNum = c.d.hzNum, hzDen = c.d.hzDen, varredura = c.d.varredura,
                    sinal = c.d.modo < modos.Length ? Convert.ToBase64String(modos[c.d.modo].dados) : null,
                };
            }
            r.Add(mon);
        }
        return r;
    }

    static byte[] DadosOrigem(Modo m, int x, int y) {
        var b = new byte[48];
        BitConverter.GetBytes(m.largura).CopyTo(b, 0); BitConverter.GetBytes(m.altura).CopyTo(b, 4); BitConverter.GetBytes(m.formato).CopyTo(b, 8);
        BitConverter.GetBytes(x).CopyTo(b, 12); BitConverter.GetBytes(y).CopyTo(b, 16);
        return b;
    }

    // Liga exatamente os monitores pedidos e desliga os outros. Primeiro como estava; depois deixando o Windows
    // ajustar; por fim o Windows escolhe o modo dos religados. Devolve qual serviu.
    public static string Aplicar(List<Pedido> pedidos, bool soValidar) {
        if (pedidos == null || pedidos.Count == 0) throw new Exception("Pelo menos um monitor precisa ficar ligado.");
        int e = 0;
        for (int t = 0; t < 3; t++) {
            CAMINHO[] c; MODO[] m;
            Montar(pedidos, t == 2, out c, out m);
            uint comum = FORNECIDA | (t > 0 ? AJUSTAR : 0);
            e = SetDisplayConfig((uint)c.Length, c, (uint)m.Length, m, comum | VALIDAR);
            if (e == 0 && !soValidar) e = SetDisplayConfig((uint)c.Length, c, (uint)m.Length, m, comum | APLICAR | SALVAR);
            if (e == 0) return new[] { "exato", "ajustado", "automatico" }[t];
        }
        throw new Exception("O Windows recusou a mudança das telas (código " + e + ").");
    }

    static void Montar(List<Pedido> pedidos, bool auto, out CAMINHO[] caminhos, out MODO[] modos) {
        CAMINHO[] ativos, todos; MODO[] atuais, semUso;
        Consultar(ATIVOS, out ativos, out atuais);
        Consultar(TODOS, out todos, out semUso);
        var cs = new List<CAMINHO>(); var ms = new List<MODO>();
        var origens = new Dictionary<string, uint>(); // origem -> indice do modo; telas duplicadas dividem a mesma
        foreach (var p in pedidos.OrderBy(q => q.modo != null)) {
            var c = ativos.FirstOrDefault(a => Nome(a.d).caminho == p.caminho);
            if (c.flags != 0 && p.modo == null) {
                var chave = Chave(c.o.placa, c.o.id);
                if (!origens.ContainsKey(chave)) {
                    var o = atuais[c.o.modo];
                    BitConverter.GetBytes(p.x).CopyTo(o.dados, 12); BitConverter.GetBytes(p.y).CopyTo(o.dados, 16);
                    origens[chave] = (uint)ms.Count; ms.Add(o);
                }
                c.o.modo = origens[chave];
                if (c.d.modo < atuais.Length) { var d = atuais[c.d.modo]; c.d.modo = (uint)ms.Count; ms.Add(d); }
                cs.Add(c);
                continue;
            }
            c = todos.FirstOrDefault(a => a.d.disponivel != 0 && !origens.ContainsKey(Chave(a.o.placa, a.o.id)) && Nome(a.d).caminho == p.caminho);
            if (c.d.disponivel == 0) throw new Exception("O monitor não está mais conectado.");
            c.flags = 1; c.o.estado = 0; c.d.estado = 0; c.o.modo = SEM_MODO; c.d.modo = SEM_MODO;
            origens[Chave(c.o.placa, c.o.id)] = SEM_MODO;
            var g = p.modo;
            if (!auto && g != null && g.largura > 0 && !string.IsNullOrEmpty(g.sinal)) {
                var sinal = Convert.FromBase64String(g.sinal);
                if (sinal.Length != 48) throw new Exception("O estado guardado do monitor está estragado.");
                c.d.rotacao = g.rotacao; c.d.escala = g.escala; c.d.hzNum = g.hzNum; c.d.hzDen = g.hzDen; c.d.varredura = g.varredura;
                c.o.modo = (uint)ms.Count; ms.Add(new MODO { tipo = 1, id = c.o.id, placa = c.o.placa, dados = DadosOrigem(g, p.x, p.y) });
                c.d.modo = (uint)ms.Count; ms.Add(new MODO { tipo = 2, id = c.d.id, placa = c.d.placa, dados = sinal });
            } else {
                // 128 = escala preferida; frequencia zero = o Windows escolhe.
                c.d.rotacao = 1; c.d.escala = 128; c.d.hzNum = 0; c.d.hzDen = 0; c.d.varredura = 0;
            }
            cs.Add(c);
        }
        caminhos = cs.ToArray(); modos = ms.ToArray();
    }

    // Saida de emergencia: o mesmo que Win+P, Estender.
    public static void Estender(bool soValidar) {
        int e = SetDisplayConfig(0, null, 0, null, ESTENDER | (soValidar ? VALIDAR : APLICAR));
        if (e != 0) throw new Exception("O Windows recusou religar as telas (código " + e + ").");
    }
}

// ---------- Som ----------

public class Saida { public string id { get; set; } public string nome { get; set; } public bool padrao { get; set; } }
// "saida" vazia = segue a saida padrao.
public class Programa { public string exe { get; set; } public string nome { get; set; } public string saida { get; set; } public List<uint> pids { get; set; } }
// "porPrograma" vazio = funciona; senao, o motivo de nao funcionar.
// "papeis": saida padrao de Console, Multimidia e Comunicacoes.
public class EstadoSom { public List<Saida> saidas { get; set; } public string[] papeis { get; set; } public List<Programa> programas { get; set; } public string porPrograma { get; set; } }

public static class Som {
    [StructLayout(LayoutKind.Sequential)] struct CHAVE { public Guid id; public int n; }
    [StructLayout(LayoutKind.Explicit, Size = 24)] struct VALOR { [FieldOffset(0)] public ushort tipo; [FieldOffset(8)] public IntPtr texto; }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeradorCom { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnumerador {
        IColecao EnumAudioEndpoints(int fluxo, int estados);
        [PreserveSig] int GetDefaultAudioEndpoint(int fluxo, int papel, out IAparelho a);
    }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IColecao { int GetCount(); IAparelho Item(int i); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAparelho {
        [return: MarshalAs(UnmanagedType.IUnknown)] object Activate(ref Guid iid, int ctx, IntPtr p);
        IPropriedades OpenPropertyStore(int modo);
        [return: MarshalAs(UnmanagedType.LPWStr)] string GetId();
    }
    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPropriedades { int GetCount(); void GetAt(int i, out CHAVE c); void GetValue(ref CHAVE c, out VALOR v); }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IGerente { void A(); void B(); ISessoes GetSessionEnumerator(); }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessoes { int GetCount(); [return: MarshalAs(UnmanagedType.IUnknown)] object GetSession(int i); }
    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessao {
        int GetState(); void N2(); void N3(); void N4(); void N5(); void N6(); void N7(); void N8(); void N9(); void N10(); void N11();
        [PreserveSig] int GetProcessId(out uint pid);
        [PreserveSig] int IsSystemSoundsSession();
    }

    // Nao documentadas: a ordem dos metodos e o que vale; os "Nn" so ocupam o lugar.
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PoliticaCom { }
    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPolitica {
        void N1(); void N2(); void N3(); void N4(); void N5(); void N6(); void N7(); void N8(); void N9(); void N10();
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int papel);
    }
    [ComImport, Guid("ab3d4648-e242-459f-b02f-541c70306324"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)] interface IPoliticaPorPrograma {
        void N1(); void N2(); void N3(); void N4(); void N5(); void N6(); void N7(); void N8(); void N9(); void N10();
        void N11(); void N12(); void N13(); void N14(); void N15(); void N16(); void N17(); void N18(); void N19();
        [PreserveSig] int SetPersistedDefaultAudioEndpoint(uint pid, int fluxo, int papel, IntPtr aparelho);
        [PreserveSig] int GetPersistedDefaultAudioEndpoint(uint pid, int fluxo, int papel, [Out, MarshalAs(UnmanagedType.HString)] out string aparelho);
    }
    [DllImport("combase.dll")] static extern int RoGetActivationFactory([MarshalAs(UnmanagedType.HString)] string classe, ref Guid iid, [MarshalAs(UnmanagedType.IInspectable)] out object f);
    [DllImport("combase.dll", CharSet = CharSet.Unicode)] static extern int WindowsCreateString(string s, int n, out IntPtr h);
    [DllImport("combase.dll")] static extern int WindowsDeleteString(IntPtr h);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref VALOR v);

    const int SAIDA = 0, ATIVA = 1;
    const string ANTES = @"\\?\SWD#MMDEVAPI#", DEPOIS = "#{e6327cad-dcec-4949-ae8a-991e976a79d2}", INICIO_ID = "{0.0.0.00000000}.";

    static string Curto(string id) { return id.StartsWith(INICIO_ID) ? id.Substring(INICIO_ID.Length).Trim('{', '}').ToLowerInvariant() : null; }
    static string Longo(string curto) { return INICIO_ID + "{" + new Guid(curto) + "}"; }
    static string Hex(int e) { return " (código 0x" + e.ToString("x8") + ")."; }

    static string NomeDe(IAparelho a) {
        var c = new CHAVE { id = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), n = 14 }; VALOR v;
        a.OpenPropertyStore(0).GetValue(ref c, out v);
        try { return v.tipo == 31 ? Marshal.PtrToStringUni(v.texto) : ""; } finally { PropVariantClear(ref v); }
    }
    static IPoliticaPorPrograma PorPrograma() {
        object f; var iid = typeof(IPoliticaPorPrograma).GUID;
        int e = RoGetActivationFactory("Windows.Media.Internal.AudioPolicyConfig", ref iid, out f);
        if (e != 0) throw new Exception("Este Windows não oferece o som por programa" + Hex(e));
        return (IPoliticaPorPrograma)f;
    }
    static string SaidaDe(IPoliticaPorPrograma p, uint pid, int papel) {
        string s; int e = p.GetPersistedDefaultAudioEndpoint(pid, SAIDA, papel, out s);
        if (e != 0) throw new Exception("O Windows não informou a saída do programa" + Hex(e));
        if (string.IsNullOrEmpty(s)) return "";
        var curto = s.StartsWith(ANTES) && s.EndsWith(DEPOIS) ? Curto(s.Substring(ANTES.Length, s.Length - ANTES.Length - DEPOIS.Length)) : null;
        if (curto == null) throw new Exception("O Windows informou a saída do programa num formato desconhecido.");
        return curto;
    }

    public static EstadoSom Listar() {
        var en = (IEnumerador)new EnumeradorCom(); var r = new EstadoSom { saidas = new List<Saida>(), programas = new List<Programa>(), porPrograma = "" };
        IAparelho pad; r.papeis = new string[3];
        for (int papel = 0; papel < 3; papel++) if (en.GetDefaultAudioEndpoint(SAIDA, papel, out pad) == 0) r.papeis[papel] = Curto(pad.GetId());
        var padrao = r.papeis[1];
        IPoliticaPorPrograma pol = null;
        try { pol = PorPrograma(); } catch (Exception e) { r.porPrograma = e.Message; }
        var col = en.EnumAudioEndpoints(SAIDA, ATIVA);
        for (int i = 0, n = col.GetCount(); i < n; i++) {
            var a = col.Item(i); var id = Curto(a.GetId());
            if (id == null) continue;
            r.saidas.Add(new Saida { id = id, nome = NomeDe(a), padrao = id == padrao });
            if (pol == null) continue;
            var iid = typeof(IGerente).GUID; ISessoes ss;
            try { ss = ((IGerente)a.Activate(ref iid, 23, IntPtr.Zero)).GetSessionEnumerator(); } catch (COMException) { continue; }
            for (int j = 0, m = ss.GetCount(); j < m; j++) {
                uint pid;
                var s = (ISessao)ss.GetSession(j);
                // Estado 2 = sessao encerrada.
                if (s.GetState() == 2 || s.IsSystemSoundsSession() == 0 || s.GetProcessId(out pid) < 0 || pid == 0) continue;
                var exe = Pc.ExeDe(pid);
                if (exe == null) continue;
                var ja = r.programas.FirstOrDefault(p => string.Equals(p.exe, exe, StringComparison.OrdinalIgnoreCase));
                if (ja != null) { if (!ja.pids.Contains(pid)) ja.pids.Add(pid); continue; }
                string nome = null;
                try { nome = FileVersionInfo.GetVersionInfo(exe).FileDescription; } catch { }
                try { r.programas.Add(new Programa { exe = exe, nome = (nome ?? "").Trim(), saida = SaidaDe(pol, pid, 1), pids = new List<uint> { pid } }); }
                catch (Exception e) { r.porPrograma = e.Message; r.programas.Clear(); pol = null; break; }
            }
        }
        return r;
    }

    static void Exigir(EstadoSom s, string id) { if (!s.saidas.Any(x => x.id == id)) throw new Exception("Essa saída de som não está mais ligada."); }

    public static void Padrao(string id) {
        Exigir(Listar(), id);
        var p = (IPolitica)new PoliticaCom();
        for (int papel = 0; papel < 3; papel++) {
            int e = p.SetDefaultEndpoint(Longo(id), papel);
            if (e != 0) throw new Exception("O Windows recusou trocar a saída de som" + Hex(e));
        }
        if (!Listar().saidas.Any(x => x.id == id && x.padrao)) throw new Exception("O Windows não trocou a saída de som.");
    }

    public static void DoPrograma(string exe, string id) {
        var s = Listar();
        if (s.porPrograma != "") throw new Exception(s.porPrograma);
        if (id != "") Exigir(s, id);
        var prog = s.programas.FirstOrDefault(p => string.Equals(p.exe, exe, StringComparison.OrdinalIgnoreCase));
        if (prog == null) throw new Exception("Esse programa não está mais usando o som.");
        var pol = PorPrograma(); IntPtr h = IntPtr.Zero;
        if (id != "") { var t = ANTES + Longo(id) + DEPOIS; Marshal.ThrowExceptionForHR(WindowsCreateString(t, t.Length, out h)); }
        try {
            foreach (var pid in prog.pids) foreach (var papel in new[] { 1, 0 }) {
                int e = pol.SetPersistedDefaultAudioEndpoint(pid, SAIDA, papel, h);
                if (e != 0) throw new Exception("O Windows recusou trocar o som do programa" + Hex(e));
                if (SaidaDe(pol, pid, papel) != id) throw new Exception("O Windows não guardou a troca do programa.");
            }
        } finally { if (h != IntPtr.Zero) WindowsDeleteString(h); }
    }
}

// ---------- Janela de um programa na TV ----------

// Programa (nome do .exe, e um trecho do caminho para nao pegar outro com o mesmo nome) e o retangulo da TV.
public class Alvo { public string processo { get; set; } public string pasta { get; set; } public int x { get; set; } public int y { get; set; } public int largura { get; set; } public int altura { get; set; } public int espera { get; set; } }
public class Janela { public long id { get; set; } public string exe { get; set; } public int x { get; set; } public int y { get; set; } public int largura { get; set; } public int altura { get; set; } public bool minimizada { get; set; } public bool maximizada { get; set; } }

public static class Janelas {
    [StructLayout(LayoutKind.Sequential)] struct RET { public int E, C, D, B; }
    [StructLayout(LayoutKind.Sequential)] struct POSICAO { public int tamanho, flags, mostrar; public int minX, minY, maxX, maxY; public RET normal; }
    delegate bool Visitar(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visitar v, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
    [DllImport("user32.dll")] static extern int GetWindowTextLengthW(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int i);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RET r);
    [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref POSICAO p);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr depois, int x, int y, int l, int a, uint f);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int t);

    // So leitura. Janelas principais: visiveis, com titulo, sem dona e fora da lista de ferramentas.
    public static List<Janela> Listar(string processo, string pasta) {
        SetThreadDpiAwarenessContext(new IntPtr(-4)); // pixels reais, os mesmos dos monitores
        var r = new List<Janela>();
        EnumWindows((h, _) => {
            uint pid; int oculta;
            if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || GetWindowTextLengthW(h) == 0 || (GetWindowLongW(h, -20) & 0x80) != 0) return true;
            if (DwmGetWindowAttribute(h, 14, out oculta, 4) == 0 && (oculta & 1) != 0) return true;
            GetWindowThreadProcessId(h, out pid);
            var exe = Pc.ExeDe(pid);
            if (exe == null || !string.Equals(System.IO.Path.GetFileNameWithoutExtension(exe), processo, StringComparison.OrdinalIgnoreCase)) return true;
            if (!string.IsNullOrEmpty(pasta) && exe.IndexOf(pasta, StringComparison.OrdinalIgnoreCase) < 0) return true;
            // Minimizada, a janela fica num canto falso: vale o tamanho de quando esta aberta.
            var p = new POSICAO { tamanho = Marshal.SizeOf(typeof(POSICAO)) }; RET q;
            if (IsIconic(h)) { GetWindowPlacement(h, ref p); q = p.normal; } else GetWindowRect(h, out q);
            r.Add(new Janela { id = h.ToInt64(), exe = exe, x = q.E, y = q.C, largura = q.D - q.E, altura = q.B - q.C, minimizada = IsIconic(h), maximizada = IsZoomed(h) });
            return true;
        }, IntPtr.Zero);
        return r.OrderByDescending(j => (long)j.largura * j.altura).ToList();
    }

    static bool NaTv(Janela j, Alvo a) {
        int mx = j.x + j.largura / 2, my = j.y + j.altura / 2;
        return !j.minimizada && j.maximizada && mx >= a.x && mx < a.x + a.largura && my >= a.y && my < a.y + a.altura;
    }

    public static void MostrarNaTv(Alvo a) {
        var fim = Stopwatch.StartNew(); int certas = 0;
        do {
            var j = Listar(a.processo, a.pasta).FirstOrDefault();
            if (j != null) {
                var h = new IntPtr(j.id);
                if (!NaTv(j, a)) {
                    certas = 0;
                    // Maximizada ou minimizada nao muda de monitor: volta ao tamanho comum, muda e maximiza.
                    if (j.minimizada || j.maximizada) ShowWindow(h, 9);
                    int l = Math.Min(a.largura * 4 / 5, Math.Max(j.largura, 400)), t = Math.Min(a.altura * 4 / 5, Math.Max(j.altura, 300));
                    SetWindowPos(h, IntPtr.Zero, a.x + (a.largura - l) / 2, a.y + (a.altura - t) / 2, l, t, 0x14); // sem ordem, sem ativar
                    ShowWindow(h, 3);
                } else if (++certas == 2) {
                    // O Windows pode recusar o foco a quem nao esta na frente. Sem foco, ao menos fica por cima das outras.
                    SetForegroundWindow(h);
                    if (GetForegroundWindow() != h) {
                        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x13);
                        SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x13);
                    }
                    return;
                }
            }
            // Confere duas vezes: o programa que acabou de abrir pode se reposicionar sozinho.
            System.Threading.Thread.Sleep(400);
        } while (fim.ElapsedMilliseconds < a.espera);
        throw new Exception("A janela não foi para a TV.");
    }
}
