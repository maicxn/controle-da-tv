# Cria (ou, com -Remover, apaga) o atalho que abre o controle da TV ao entrar no Windows.
param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Controle da TV.lnk'

if ($Remover) {
    if (Test-Path $atalho) { Remove-Item $atalho }
    'O controle da TV nao abre mais com o Windows.'
    return
}
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$s.TargetPath = Join-Path $PSScriptRoot 'iniciar.cmd'
$s.WorkingDirectory = $PSScriptRoot
$s.WindowStyle = 7   # minimizado
$s.Description = 'Controle da TV'
$s.Save()
"Atalho criado: $atalho"
