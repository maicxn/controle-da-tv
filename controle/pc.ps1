# Ajudante do servidor: monitores, som e janelas. Responde JSON em UTF-8; erro vai para a saida de erro, com codigo 1.
# Compila pc.cs uma vez e guarda a DLL em %LOCALAPPDATA%\controle-tv; mudou o pc.cs, compila de novo.
# So leitura: monitores, som, janelas e as acoes validar e validar-estender.
param(
    [Parameter(Mandatory)][ValidateSet('monitores', 'aplicar', 'validar', 'estender', 'validar-estender', 'som', 'som-padrao', 'som-programa', 'janelas', 'janela-na-tv')][string]$Acao,
    [string]$Dados = '',   # JSON ou texto, em base64
    [string]$Id = ''
)
$ErrorActionPreference = 'Stop'
function Write-Utf8($fluxo, [string]$t) { $b = [Text.Encoding]::UTF8.GetBytes($t); $fluxo.Write($b, 0, $b.Length); $fluxo.Flush() }
try {
    $fonte = [IO.Path]::Combine($PSScriptRoot, 'pc.cs')
    $sha = [Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($fonte))
    $pasta = [IO.Path]::Combine([Environment]::GetFolderPath('LocalApplicationData'), 'controle-tv')
    $dll = [IO.Path]::Combine($pasta, 'pc-' + [BitConverter]::ToString($sha, 0, 8).Replace('-', '') + '.dll')
    if (-not [IO.File]::Exists($dll)) {
        [void][IO.Directory]::CreateDirectory($pasta)
        $nova = "$dll.$PID.dll"
        Add-Type -TypeDefinition ([IO.File]::ReadAllText($fonte)) -ReferencedAssemblies System.Web.Extensions, System.Core -OutputAssembly $nova
        # Outra chamada pode ter terminado antes: a DLL e a mesma.
        try { [IO.File]::Move($nova, $dll) } catch { if (-not [IO.File]::Exists($dll)) { throw }; [IO.File]::Delete($nova) }
    }
    [void][Reflection.Assembly]::LoadFrom($dll)
    $texto = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Dados))

    $r = switch ($Acao) {
        'monitores' { [Pc]::Json([Monitores]::Listar()) }
        'validar' { [Pc]::Json([Monitores]::Aplicar([Pc]::Pedidos($texto), $true)) }
        'aplicar' { [void][Monitores]::Aplicar([Pc]::Pedidos($texto), $false); [Pc]::Json([Monitores]::Listar()) }
        'validar-estender' { [Monitores]::Estender($true); 'true' }
        'estender' { [Monitores]::Estender($false); [Pc]::Json([Monitores]::Listar()) }
        'som' { [Pc]::Json([Som]::Listar()) }
        'som-padrao' { [Som]::Padrao($Id); 'true' }
        'som-programa' { [Som]::DoPrograma($texto, $Id); 'true' }
        'janelas' { $a = [Pc]::Alvo($texto); [Pc]::Json([Janelas]::Listar($a.processo, $a.pasta)) }
        'janela-na-tv' { [Janelas]::MostrarNaTv([Pc]::Alvo($texto)); 'true' }
    }
    Write-Utf8 ([Console]::OpenStandardOutput()) $r
} catch {
    $e = $_.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    Write-Utf8 ([Console]::OpenStandardError()) $e.Message
    exit 1
}
