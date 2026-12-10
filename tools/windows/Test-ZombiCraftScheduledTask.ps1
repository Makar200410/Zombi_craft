$ErrorActionPreference = 'Stop'
$taskName = 'ZombiCraft-Feedback-Codex'
$installer = Join-Path $PSScriptRoot 'Install-ZombiCraftTask.ps1'
$runner = Join-Path $PSScriptRoot 'Run-ZombiCraftTask.ps1'
$installDir = Join-Path $env:LOCALAPPDATA 'ZombiCraft-Codex'
$installedRunner = Join-Path $installDir 'Run-ZombiCraftTask.ps1'
$fixtureRoot = Join-Path $env:RUNNER_TEMP ('zc-feedback-check-' + [Guid]::NewGuid())
if (-not $env:GITHUB_ACTIONS -or $env:RUNNER_OS -ne 'Windows') {
    throw 'This smoke test must run on a disposable Windows GitHub Actions runner.'
}
if ((Test-Path -LiteralPath $installDir) -or (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)) {
    throw 'Refusing to overwrite an existing installation or scheduled task.'
}

foreach ($file in @($installer, $runner)) {
    $parseErrors = $null
    $tokens = $null
    $null = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$parseErrors)
    if ($parseErrors.Count) {
        throw ("PowerShell parser errors in {0}: {1}" -f $file, ($parseErrors -join '; '))
    }
}

$null = New-Item -ItemType Directory -Path $fixtureRoot
$codex = Join-Path $fixtureRoot 'codex.cmd'
$env:ZC_VALIDATION_UNEXPECTED_CODEX = Join-Path $fixtureRoot 'unexpected-codex-call'
@'
@echo off
if /i "%~1"=="login" if /i "%~2"=="status" (
  echo Logged in using ChatGPT 1>&2
  exit /b 0
)
if /i "%~1"=="--version" (
  echo codex-cli 0.0.0-test
  exit /b 0
)
if defined ZC_VALIDATION_SIMULATE_CODEX (
  node "%~dp0simulate-codex.cjs" %*
  exit /b
)
echo Unexpected Codex command received>"%ZC_VALIDATION_UNEXPECTED_CODEX%"
exit /b 97
'@ | Set-Content -LiteralPath $codex -Encoding Ascii

function Assert-Task {
    $tasks = @(Get-ScheduledTask -TaskName $taskName -ErrorAction Stop)
    if ($tasks.Count -ne 1) { throw "Expected one registered task, got $($tasks.Count)." }
    $task = $tasks[0]
    if ($task.State -eq 'Disabled') { throw 'Registered task is disabled.' }
    [xml]$xml = Export-ScheduledTask -TaskName $taskName -TaskPath $task.TaskPath
    $ns = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
    $ns.AddNamespace('t', $xml.DocumentElement.NamespaceURI)
    $triggers = @($xml.SelectNodes('/t:Task/t:Triggers/*', $ns))
    if ($triggers.Count -ne 1) { throw 'Expected one trigger after installation.' }
    $interval = $triggers[0].SelectSingleNode('t:Repetition/t:Interval', $ns)
    if (-not $interval -or [System.Xml.XmlConvert]::ToTimeSpan($interval.InnerText) -ne [TimeSpan]::FromHours(5)) {
        throw 'The real Task Scheduler XML does not repeat every five hours.'
    }
    $duration = $triggers[0].SelectSingleNode('t:Repetition/t:Duration', $ns)
    if ($duration) { throw 'A fixed repetition duration would stop future five-hour checks.' }
    $actions = @($task.Actions)
    if ($actions.Count -ne 1 -or $actions[0].Arguments -notlike "*$installedRunner*" -or $actions[0].WorkingDirectory -ne $installDir) {
        throw 'Expected exactly one action invoking the installed runner.'
    }
    if (-not (Test-Path -LiteralPath $installedRunner -PathType Leaf)) { throw 'Runner was not installed.' }
    if (-not (Test-Path -LiteralPath (Join-Path $installDir 'settings.json') -PathType Leaf)) { throw 'Settings were not installed.' }
}

try {
    & $installer -CodexPath $codex
    Assert-Task
    & $installer -CodexPath $codex
    Assert-Task

    $validationState = @{ IssueRequests = 0; Feedback = @() }
    function Invoke-RestMethod {
        param($Uri, $Headers, $Method, $TimeoutSec, $UserAgent)
        if ([string]$Uri -notmatch '^https://api\.github\.com/repos/Makar200410/Zombi_craft/issues\?') {
            throw "Unexpected HTTP request in feedback check: $Uri"
        }
        $validationState.IssueRequests++
        return $validationState.Feedback
    }

    # Run the normal rated path with local inputs. Git receives the production URL
    # but clones from this disposable repository. Its lock file has no dependencies.
    $source = Join-Path $fixtureRoot 'origin'
    $null = New-Item -ItemType Directory -Path $source
    '{"name":"scheduler-validation","version":"1.0.0","private":true}' |
        Set-Content -Encoding Ascii -LiteralPath (Join-Path $source 'package.json')
    '{"name":"scheduler-validation","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"scheduler-validation","version":"1.0.0"}}}' |
        Set-Content -Encoding Ascii -LiteralPath (Join-Path $source 'package-lock.json')
    $env:GIT_CONFIG_GLOBAL = Join-Path $fixtureRoot 'validation.gitconfig'
    git -C $source init --quiet
    if ($LASTEXITCODE) { throw 'Cannot initialize fixture repository.' }
    git -C $source add -- package.json package-lock.json
    if ($LASTEXITCODE) { throw 'Cannot stage fixture packages.' }
    git -C $source -c user.name=Validation -c user.email=validation@example.invalid commit --quiet -m fixture
    if ($LASTEXITCODE) { throw 'Cannot commit fixture packages.' }
    $originUrl = ([uri]$source).AbsoluteUri
    git config --global "url.$originUrl.insteadOf" 'https://github.com/Makar200410/Zombi_craft.git'
    if ($LASTEXITCODE) { throw 'Cannot redirect the test clone.' }
    $env:ZC_VALIDATION_SIMULATE_CODEX = '1'
    $env:ZC_VALIDATION_CALLS = Join-Path $fixtureRoot 'calls.txt'
    @'
const fs = require('node:fs');
const args = process.argv.slice(2);
const reportArg = args.indexOf('--output-last-message');
const prompt = fs.readFileSync(0, 'utf8');
const promo = args.includes('read-only') && prompt.includes('utm_campaign=first_playtest');
const feedback = args.includes('workspace-write') && prompt.includes('WINDOWS_SMOKE_FIXTURE');
if (!args.includes('exec') || reportArg < 0 || !args.includes('-') || (!promo && !feedback)) process.exit(96);
fs.writeFileSync(args[reportArg + 1], promo ? 'Playtest invitation fixture.' : 'Smoke test fixture report.');
fs.appendFileSync(process.env.ZC_VALIDATION_CALLS, (promo ? 'promotion' : 'feedback') + '\n');
'@ | Set-Content -Encoding Ascii -LiteralPath (Join-Path $fixtureRoot 'simulate-codex.cjs')

    $global:LASTEXITCODE = 0
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 0 -or $messages -notmatch 'Promotion ready') { throw "Empty cycle failed. $messages" }
    $validationState.Feedback = @([PSCustomObject]@{
        number = 73
        updated_at = '2026-01-02T12:00:00Z'
        body = "### Как вам игра?`n2`n`nWINDOWS_SMOKE_FIXTURE"
    })
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 0 -or $messages -notmatch 'Review feedback #73') {
        throw "Rated fixture processing failed. $messages"
    }
    $markers = @(Get-ChildItem -Path (Join-Path $installDir 'processed') -Filter 'issue-73-*.txt')
    if ($markers.Count -ne 1) { throw 'Expected one durable marker for the rated issue.' }
    $runDir = (Get-Content -Raw -LiteralPath $markers[0].FullName).Trim()
    if ((Get-Content -Raw -LiteralPath (Join-Path $runDir 'result.md')) -ne 'Smoke test fixture report.') {
        throw 'The rated cycle did not retain the expected review report.'
    }
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 0 -or $messages -notmatch 'Promotion ready') { throw 'Deduplication failed.' }
    $promotionFiles = @(Get-ChildItem (Join-Path $installDir 'promotion') -Filter 'playtest-*.md')
    if ($promotionFiles.Count -ne 2) { throw 'Expected two published local promotion reports.' }
    if (((Get-Content -LiteralPath $env:ZC_VALIDATION_CALLS) -join ',') -ne 'promotion,feedback,promotion' -or $validationState.IssueRequests -ne 3) {
        throw 'Expected promotion, feedback and promotion calls in sequence.'
    }
    Write-Output 'Parsed both scripts. Registered the real task twice with one indefinite five-hour trigger. Empty, rated, and repeated feedback checks passed using an isolated Git fixture and simulated model output.'
} finally {
    Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue |
        Unregister-ScheduledTask -Confirm:$false -ErrorAction Continue
}
