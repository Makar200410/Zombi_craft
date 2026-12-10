$name = 'ZombiCraft-Feedback-Codex'
$task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if (-not $task) {
    Write-Host 'Задача не найдена. Запустите Install.cmd.'
    exit 1
}

$root = Join-Path $env:LOCALAPPDATA 'ZombiCraft-Codex'
$info = Get-ScheduledTaskInfo -InputObject $task
$task | Select-Object TaskName, State | Format-Table
$info | Select-Object LastRunTime, NextRunTime, LastTaskResult | Format-List
if ($task.State -eq 'Running') {
    Write-Host 'Задача выполняется. LastTaskResult относится к последнему сохранённому результату планировщика.'
} elseif (([long]$info.LastTaskResult -band [uint32]::MaxValue) -eq 3221225786) {
    Write-Host '0xC000013A: процесс Windows был прерван. События планировщика могут уточнить причину.'
}

Get-Content -LiteralPath (Join-Path $root 'history.log') -Tail 8 -Encoding UTF8 -ErrorAction SilentlyContinue
Get-Content -LiteralPath (Join-Path $root 'scheduler-last.log') -Tail 6 -Encoding Unicode -ErrorAction SilentlyContinue
$checkpoints = Join-Path $root 'checkpoints.log'
if (Test-Path -LiteralPath $checkpoints) {
    Write-Host 'Последние сохранения'
    Get-Content -LiteralPath $checkpoints -Tail 8 -Encoding UTF8
}
$checkout = Join-Path $root 'development\game'
if (Test-Path -LiteralPath $checkout) {
    $settings = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'settings.json') | ConvertFrom-Json
    & $settings.Git -C $checkout log -5 --oneline
    & $settings.Git -C $checkout status --short
}

$logName = 'Microsoft-Windows-TaskScheduler/Operational'
$history = Get-WinEvent -ListLog $logName -ErrorAction SilentlyContinue
if ($history.IsEnabled) {
    $taskPath = $task.TaskPath + $name
    $since = $info.LastRunTime.AddMinutes(-5)
    if ($since -lt (Get-Date).AddDays(-2)) { $since = (Get-Date).AddDays(-2) }
    Get-WinEvent -FilterHashtable @{ LogName = $logName; StartTime = $since } -ErrorAction SilentlyContinue |
        Where-Object { $_.Properties.Value -contains $taskPath } |
        Select-Object -First 8 TimeCreated, Id, Message | Format-List
} else {
    Write-Host 'Журнал событий планировщика выключен или недоступен.'
}
