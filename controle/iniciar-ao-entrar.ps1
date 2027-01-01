# Abre o servidor logo que voce entra no Windows, sem a espera da pasta Inicializar.
# Precisa de administrador. Com -Remover, apaga a tarefa e volta ao atalho antigo.
param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$nome = 'Controle da TV'
$atalho = Join-Path $PSScriptRoot 'iniciar-com-windows.ps1'

if ($Remover) {
    if (Get-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $nome -Confirm:$false }
    & $atalho
    'Pronto: voltou ao atalho antigo.'
    return
}
$node = (Get-Command node.exe).Source
$eu = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$acao = New-ScheduledTaskAction -Execute $node -Argument 'server.js' -WorkingDirectory $PSScriptRoot
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $eu
$quem = New-ScheduledTaskPrincipal -UserId $eu -LogonType Interactive -RunLevel Limited
$opcoes = New-ScheduledTaskSettingsSet -Priority 4 -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Principal $quem -Settings $opcoes -Force | Out-Null
# So tira o atalho depois que a tarefa existe, para nunca ficar sem nenhum dos dois.
& $atalho -Remover
'Pronto: o servidor abre assim que voce entra no Windows.'
