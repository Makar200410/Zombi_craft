#Requires -Version 5.1
[CmdletBinding()]
param(
    [string] $CodexPath
)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') {
    throw 'Запустите установщик на компьютере с Windows.'
}

function Find-Application([string[]] $Names) {
    foreach ($name in $Names) {
        $command = Get-Command -Name $name -CommandType Application -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($command) { return $command.Path }
    }
}

function Find-Codex {
    if ($CodexPath) {
        $file = Get-Item -LiteralPath $CodexPath -ErrorAction SilentlyContinue
        if (-not $file -or $file.PSIsContainer -or $file.Extension -notin '.exe', '.cmd') {
            throw 'Параметр -CodexPath должен указывать на существующий codex.exe или codex.cmd.'
        }
        return $file.FullName
    }

    $cli = Find-Application @('codex.cmd', 'codex.exe')
    if ($cli) { return $cli }

    $candidates = @(
        (Join-Path $env:APPDATA 'npm\codex.cmd')
        (Join-Path $env:LOCALAPPDATA 'OpenAI\Codex\bin\codex.exe')
        (Join-Path $env:LOCALAPPDATA 'Programs\Codex\resources\codex.exe')
    )
    if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
        foreach ($package in (Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction SilentlyContinue)) {
            if ($package.InstallLocation) {
                $candidates += Join-Path $package.InstallLocation 'app\resources\codex.exe'
            }
        }
    }
    foreach ($path in $candidates) {
        if (Test-Path -LiteralPath $path -PathType Leaf) { return $path }
    }
    throw 'Codex CLI не найден. Установите Codex CLI или передайте путь к программе через -CodexPath.'
}

$codex = Find-Codex
$git = Find-Application @('git.exe')
$node = Find-Application @('node.exe')
$npm = Find-Application @('npm.cmd', 'npm.exe')
if (-not $git) { throw 'Установите Git for Windows, откройте новое окно PowerShell и повторите установку.' }
if (-not $node -or -not $npm) { throw 'Установите Node.js с npm, откройте новое окно PowerShell и повторите установку.' }

$nodeVersion = (& $node -p 'process.versions.node')
if ($LASTEXITCODE -ne 0 -or [version]$nodeVersion -lt [version]'22.12.0') {
    throw 'Для сборки этого проекта установите актуальную LTS-версию Node.js (22.12 или новее).'
}

# Codex writes its login status to stderr even when authentication is valid.
$ErrorActionPreference = 'Continue'
try {
    $loginStatus = (& $codex login status 2>&1 | Out-String)
    $loginExit = $LASTEXITCODE
} finally {
    $ErrorActionPreference = 'Stop'
}
if ($loginExit -ne 0 -or $loginStatus -notmatch '(?i)logged in using ChatGPT\b') {
    throw "Требуется вход через подписку ChatGPT. Выполните в PowerShell & '$($codex.Replace("'", "''"))' login и выберите вход через ChatGPT. Затем снова запустите установщик."
}

$source = Join-Path $PSScriptRoot 'Run-ZombiCraftTask.ps1'
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    throw 'Поместите Run-ZombiCraftTask.ps1 рядом с установщиком и повторите запуск.'
}
$workDir = Join-Path $env:LOCALAPPDATA 'ZombiCraft-Codex'
[void][IO.Directory]::CreateDirectory($workDir)
$runner = Join-Path $workDir 'Run-ZombiCraftTask.ps1'
if ([IO.Path]::GetFullPath($source) -ne [IO.Path]::GetFullPath($runner)) {
    Copy-Item -LiteralPath $source -Destination $runner -Force
}
$settingsFile = Join-Path $workDir 'settings.json'
$paths = [ordered]@{ Codex = $codex; Git = $git; Node = $node; Npm = $npm }
$paths | ConvertTo-Json | Set-Content -LiteralPath $settingsFile -Encoding UTF8

$name = 'ZombiCraft-Feedback-Codex'
$start = (Get-Date).AddHours(5)
$existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
if ($existing) {
    $next = (Get-ScheduledTaskInfo -InputObject $existing).NextRunTime
    if ($next -gt (Get-Date) -and $next -lt $start) { $start = $next }
}
$powerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$action = New-ScheduledTaskAction -Execute $powerShell -WorkingDirectory $workDir -Argument (
    '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}"' -f $runner
)
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Hours 5)
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-ScheduledTaskPrincipal -UserId $identity.User.Value -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 2) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
    -Principal $principal -Description 'Отзывы игроков и материалы для плейтеста Zombi Craft каждые пять часов.' -Force -ErrorAction Stop | Out-Null
Write-Host ("Задание {0} зарегистрировано. Ближайший запуск {1:g} по местному времени, затем каждые 5 часов." -f $name, $start)
Write-Host 'Для выполнения задания войдите в Windows под своей учётной записью.'
