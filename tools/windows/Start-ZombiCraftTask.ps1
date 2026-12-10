# Entry point for Task Scheduler. Keep output available without a console.
$ErrorActionPreference = 'Stop'
$log = Join-Path $PSScriptRoot 'scheduler-last.log'
try {
    Set-Content -LiteralPath $log -Encoding Unicode -Value ('{0:u} Scheduler action started' -f [datetime]::UtcNow)
    & (Join-Path $PSScriptRoot 'Run-ZombiCraftTask.ps1') *>> $log
    $result = $LASTEXITCODE
    Add-Content -LiteralPath $log -Encoding Unicode -Value ('{0:u} Scheduler action finished (exit {1})' -f [datetime]::UtcNow, $result)
    exit $result
} catch {
    Add-Content -LiteralPath $log -Encoding Unicode -Value ("Startup failed: " + ($_ | Out-String))
    exit 1
}
