# Escolhe qual monitor e o principal do Windows.
#   -Acao listar   mostra os monitores (nao muda nada)
#   -Acao tv       torna a TV o monitor principal e guarda qual era antes
#   -Acao normal   devolve o principal anterior
param(
    [ValidateSet('listar', 'tv', 'normal')][string]$Acao = 'listar',
    [string]$NomeTv = '32S5135'
)
$ErrorActionPreference = 'Stop'
$estado = Join-Path $PSScriptRoot 'tela-anterior.txt'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class Tela { public string Nome; public string Codigo; public int X; public int Y; public int Largura; public int Altura; public bool Principal; }

public static class Telas {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    struct DISPLAY_DEVICE {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
        public int dmFields, dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
        public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
        public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
    }
    [DllImport("user32.dll", CharSet = CharSet.Ansi)] static extern bool EnumDisplayDevicesA(string dev, uint i, ref DISPLAY_DEVICE d, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Ansi)] static extern bool EnumDisplaySettingsA(string dev, int modo, ref DEVMODE m);

    [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint nc, out uint nm);
    [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint nc, [Out] byte[] caminhos, ref uint nm, [Out] byte[] modos, IntPtr t);
    [DllImport("user32.dll")] static extern int SetDisplayConfig(uint nc, byte[] caminhos, uint nm, byte[] modos, uint flags);

    static DEVMODE Modo(string nome) {
        var m = new DEVMODE(); m.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        if (!EnumDisplaySettingsA(nome, -1, ref m)) throw new Exception("Nao li a configuracao de " + nome);
        return m;
    }
    public static List<Tela> Listar() {
        var r = new List<Tela>();
        for (uint i = 0; ; i++) {
            var a = new DISPLAY_DEVICE(); a.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevicesA(null, i, ref a, 0)) break;
            if ((a.StateFlags & 1) == 0) continue;
            var mon = new DISPLAY_DEVICE(); mon.cb = a.cb;
            EnumDisplayDevicesA(a.DeviceName, 0, ref mon, 0);
            var partes = (mon.DeviceID ?? "").Split('\\');
            var m = Modo(a.DeviceName);
            r.Add(new Tela { Nome = a.DeviceName, Codigo = partes.Length > 1 ? partes[1] : "", X = m.dmPositionX, Y = m.dmPositionY,
                             Largura = m.dmPelsWidth, Altura = m.dmPelsHeight, Principal = (a.StateFlags & 4) != 0 });
        }
        return r;
    }
    // O principal precisa ficar em (0,0), entao todos os monitores andam juntos.
    public static void TornarPrincipal(string nome) {
        var telas = Listar(); var alvo = telas.Find(t => t.Nome == nome);
        if (alvo == null) throw new Exception("Monitor nao encontrado: " + nome);
        // Muda todos de uma vez: um por um (ChangeDisplaySettingsEx) o Windows recusa com codigo -1.
        uint nc, nm;
        int e = GetDisplayConfigBufferSizes(2, out nc, out nm);
        if (e != 0) throw new Exception("Windows nao informou as telas (codigo " + e + ")");
        var caminhos = new byte[nc * 72]; var modos = new byte[nm * 64];
        e = QueryDisplayConfig(2, ref nc, caminhos, ref nm, modos, IntPtr.Zero);
        if (e != 0) throw new Exception("Windows nao informou as telas (codigo " + e + ")");
        for (int i = 0; i < nm; i++) {
            int o = i * 64;
            if (BitConverter.ToInt32(modos, o) != 1) continue; // so os modos de origem tem posicao
            BitConverter.GetBytes(BitConverter.ToInt32(modos, o + 28) - alvo.X).CopyTo(modos, o + 28);
            BitConverter.GetBytes(BitConverter.ToInt32(modos, o + 32) - alvo.Y).CopyTo(modos, o + 32);
        }
        // 0x20 = usar esta configuracao; 0x40 = so validar; 0x80 = aplicar; 0x200 = salvar
        e = SetDisplayConfig(nc, caminhos, nm, modos, 0x20 | 0x40);
        if (e == 0) e = SetDisplayConfig(nc, caminhos, nm, modos, 0x20 | 0x80 | 0x200);
        if (e != 0) throw new Exception("Windows recusou a mudanca das telas (codigo " + e + ")");
    }
}
'@

$telas = [Telas]::Listar()

if ($Acao -eq 'listar') { $telas | Format-Table Nome, Codigo, X, Y, Largura, Altura, Principal -AutoSize | Out-String; return }

$principal = $telas | Where-Object Principal | Select-Object -First 1

if ($Acao -eq 'tv') {
    $id = Get-CimInstance -Namespace root\wmi WmiMonitorID | Where-Object {
        $_.Active -and (-join ($_.UserFriendlyName | Where-Object { $_ } | ForEach-Object { [char]$_ })) -eq $NomeTv
    } | Select-Object -First 1
    if (-not $id) { throw 'A TV nao aparece como monitor do PC. Confira se ela esta ligada e no HDMI certo.' }
    $codigo = ($id.InstanceName -split '\\')[1]
    $tv = $telas | Where-Object Codigo -eq $codigo | Select-Object -First 1
    if (-not $tv) { throw 'A TV esta conectada, mas nao esta ativa na area de trabalho.' }
    if ($tv.Principal) { 'A TV ja e o monitor principal.'; return }
    Set-Content -Path $estado -Value $principal.Codigo -Encoding ascii
    try { [Telas]::TornarPrincipal($tv.Nome) } catch { Remove-Item $estado; throw }
    'TV agora e o monitor principal.'
}
else {
    if (-not (Test-Path $estado)) { 'As telas ja estao no normal.'; return }
    $codigo = (Get-Content $estado -Raw).Trim()
    $antes = $telas | Where-Object Codigo -eq $codigo | Select-Object -First 1
    if (-not $antes) { throw 'O monitor principal anterior nao esta conectado.' }
    [Telas]::TornarPrincipal($antes.Nome)
    Remove-Item $estado
    'Telas do PC de volta ao normal.'
}
