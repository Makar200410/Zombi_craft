$ErrorActionPreference = 'Stop'
$taskName = 'ZombiCraft-Feedback-Codex'
$installer = Join-Path $PSScriptRoot 'Install-ZombiCraftTask.ps1'
$runner = Join-Path $PSScriptRoot 'Run-ZombiCraftTask.ps1'
$installDir = Join-Path $env:LOCALAPPDATA 'ZombiCraft-Codex'
$installedRunner = Join-Path $installDir 'Run-ZombiCraftTask.ps1'
$launcher = Join-Path $installDir 'Start-ZombiCraftTask.ps1'
$status = Join-Path $PSScriptRoot 'Show-ZombiCraftStatus.ps1'
$fixtureRoot = Join-Path $env:RUNNER_TEMP ('zc-feedback-check-' + [Guid]::NewGuid())
if (-not $env:GITHUB_ACTIONS -or $env:RUNNER_OS -ne 'Windows') {
    throw 'This smoke test must run on a disposable Windows GitHub Actions runner.'
}
if ((Test-Path -LiteralPath $installDir) -or (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)) {
    throw 'Refusing to overwrite an existing installation or scheduled task.'
}

foreach ($file in @($installer, $runner, (Join-Path $PSScriptRoot 'Start-ZombiCraftTask.ps1'), $status)) {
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
    if ($actions.Count -ne 1 -or $actions[0].Arguments -notlike "*$launcher*" -or $actions[0].Arguments -notmatch '-WindowStyle Hidden' -or $actions[0].WorkingDirectory -ne $installDir) {
        throw 'Expected one hidden action invoking the installed launcher.'
    }
    if (-not (Test-Path -LiteralPath $installedRunner -PathType Leaf)) { throw 'Runner was not installed.' }
    if (-not (Test-Path -LiteralPath (Join-Path $installDir 'settings.json') -PathType Leaf)) { throw 'Settings were not installed.' }
}

try {
    & $installer -CodexPath $codex
    Assert-Task
    & $installer -CodexPath $codex
    Assert-Task

    # Run the installed scheduler action with a deterministic child script.
    try {
        @'
Write-Output 'Scheduled child probe ran'
exit 17
'@ | Set-Content -LiteralPath $installedRunner -Encoding Ascii
        $actionLog = Join-Path $installDir 'scheduler-last.log'
        Start-ScheduledTask -TaskName $taskName
        $deadline = (Get-Date).AddSeconds(35)
        do {
            Start-Sleep -Milliseconds 500
            $actionOutput = Get-Content -LiteralPath $actionLog -Raw -Encoding Unicode -ErrorAction SilentlyContinue
            $result = (Get-ScheduledTaskInfo -TaskName $taskName).LastTaskResult
        } until (($actionOutput -match 'action finished \(exit 17\)' -and $result -eq 17) -or (Get-Date) -ge $deadline)
        if ($actionOutput -notmatch 'Scheduled child probe ran' -or $result -ne 17) {
            throw "Task Scheduler launch failed. Exit code: $result. Output: $actionOutput"
        }
        $statusOutput = (& $status | Out-String)
        if ($statusOutput -notmatch 'Scheduled child probe ran') {
            throw 'Status output did not display the last scheduler action.'
        }
    } finally {
        Copy-Item -LiteralPath $runner -Destination $installedRunner -Force
    }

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
    $null = New-Item -ItemType Directory -Path (Join-Path $source 'src')
    'initial' | Set-Content -Encoding Ascii -LiteralPath (Join-Path $source 'src/game.js')
    git -C $source add -- src package.json package-lock.json
    if ($LASTEXITCODE) { throw 'Cannot stage fixture packages.' }
    git -C $source -c user.name=Validation -c user.email=validation@example.invalid commit --quiet -m fixture
    if ($LASTEXITCODE) { throw 'Cannot commit fixture packages.' }
    $originUrl = ([uri]$source).AbsoluteUri
    git config --global "url.$originUrl.insteadOf" 'https://github.com/Makar200410/Zombi_craft.git'
    if ($LASTEXITCODE) { throw 'Cannot redirect the test clone.' }
    $env:ZC_VALIDATION_SIMULATE_CODEX = '1'
    $env:ZC_VALIDATION_CALLS = Join-Path $fixtureRoot 'calls.txt'
    $readerReady = Join-Path $fixtureRoot 'reader-ready.txt'
    $readerFinished = Join-Path $fixtureRoot 'reader-finished.txt'
    $env:ZC_VALIDATION_READER_READY = $readerReady
    $env:ZC_VALIDATION_READER_FINISHED = $readerFinished
    @'
const fs = require('node:fs');
const args = process.argv.slice(2);
const reportArg = args.indexOf('--output-last-message');
const prompt = fs.readFileSync(0, 'utf8');
const feedback = prompt.includes('WINDOWS_SMOKE_FIXTURE');
if (!args.includes('workspace-write') || !args.includes('exec') || reportArg < 0 || !args.includes('-')) process.exit(96);
const calls = process.env.ZC_VALIDATION_CALLS;
const n = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split(/\n/).length : 0;
const quota = n === 3 || n === 5;
const routing = n === 1 || n >= 6;
fs.appendFileSync(calls, (quota ? 'limit' : routing ? 'routing' : feedback ? 'feedback' : 'backlog') + '\n');
if (routing) {
  console.log(JSON.stringify({type:'error',message:'Reconnecting... 5/5 (workspace routing discovery failed)'}));
  console.log(JSON.stringify({type:'turn.failed',error:{message:'workspace routing discovery failed'}}));
  process.exit(1);
}
if (quota) {
  if (n === 3) {
    fs.appendFileSync('src/game.js', 'unfinished change\n');
    fs.writeFileSync('src/new-test.js', 'pending local file\n');
  }
  console.log(JSON.stringify({type:'turn.failed',error:{message:"You've hit your usage limit."}}));
  process.exit(1);
}
async function verifyLiveReader() {
  console.log(JSON.stringify({type:'live_reader_started'}));
  await waitForReader(process.env.ZC_VALIDATION_READER_READY);
  console.log(JSON.stringify({type:'live_reader_followup'}));
  await waitForReader(process.env.ZC_VALIDATION_READER_FINISHED);
}

async function waitForReader(path) {
  for (let attempt = 0; attempt < 300 && !fs.existsSync(path); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!fs.existsSync(path)) throw new Error('Timed out waiting for the log reader');
}

async function run() {
  if (n === 0) await verifyLiveReader();
  if (n === 4 && !fs.existsSync('src/new-test.js')) throw new Error('Pending work was lost');
  fs.appendFileSync('src/game.js', 'step ' + n + '\n');
  fs.writeFileSync(args[reportArg + 1], 'Game improvement ' + n + '\nVERIFIED');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
'@ | Set-Content -Encoding Ascii -LiteralPath (Join-Path $fixtureRoot 'simulate-codex.cjs')

    $reader = Start-Job -ArgumentList $installDir, $readerReady, $readerFinished -ScriptBlock {
        param($root, $ready, $finished)
        $log = $null
        while (-not $log) {
            $log = Get-ChildItem (Join-Path $root 'runs') -Filter codex.jsonl -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
            if (-not $log) { Start-Sleep -Milliseconds 200 }
        }
        Get-Content -LiteralPath $log.FullName -Encoding UTF8 -Wait -ErrorAction Stop | ForEach-Object {
            if ($_ -match 'live_reader_started') { Set-Content -LiteralPath $ready -Value seen }
            if ($_ -match 'live_reader_followup') { Set-Content -LiteralPath $finished -Value seen }
        }
    }
    $retryDelays = [System.Collections.Generic.List[int]]::new()
    function Start-Sleep([int]$Seconds) {
        $retryDelays.Add($Seconds)
    }
    $global:LASTEXITCODE = 0
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 0 -or $messages -notmatch 'Retrying in 60 seconds' -or $messages -notmatch 'Subscription limit reached at step 3') { throw "Empty cycle failed. $messages" }
    if (-not (Test-Path $readerFinished)) { throw 'The live reader missed a log event while Codex was still running.' }
    $checkout = Join-Path $installDir 'development\game'
    if ((git -C $checkout rev-list --count HEAD) -ne 3) { throw 'Expected initial commit and two autonomous backlog improvements.' }
    $journal = Join-Path $installDir 'checkpoints.log'
    $entries = @(Get-Content -LiteralPath $journal -Encoding UTF8)
    if ($entries.Count -ne 3 -or $entries[0] -notmatch 'COMMIT \| VERIFIED' -or
        $entries[1] -notmatch 'COMMIT \| VERIFIED' -or $entries[2] -notmatch 'QUOTA \| UNVERIFIED') {
        throw "Expected two verified saves followed by a quota snapshot. $entries"
    }
    $patch = ($entries[2] -split ' \| ')[-1]
    git -C $checkout apply --reverse --check $patch
    if ($LASTEXITCODE -ne 0) { throw 'The quota patch must match both existing and new pending files.' }
    git -C $checkout diff --cached --quiet
    if ($LASTEXITCODE -ne 0) { throw 'The quota snapshot changed the real Git index.' }
    $validationState.Feedback = @([PSCustomObject]@{
        number = 73
        updated_at = '2026-01-02T12:00:00Z'
        body = "### Как вам игра?`n2`n`nWINDOWS_SMOKE_FIXTURE"
    })
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 0 -or $messages -notmatch 'feedback #73' -or $messages -notmatch 'Subscription limit reached at step 2') { throw "Rated cycle failed. $messages" }
    $markers = @(Get-ChildItem (Join-Path $installDir 'processed') -Filter 'issue-73-*.txt')
    if ($markers.Count -ne 1 -or (git -C $checkout rev-list --count HEAD) -ne 4) { throw 'Expected retained work plus one new rated fix.' }
    $entries = @(Get-Content -LiteralPath $journal -Encoding UTF8)
    if ($entries.Count -ne 5 -or $entries[3] -notmatch 'COMMIT \| VERIFIED' -or
        $entries[4] -notmatch 'QUOTA \| NO PENDING CHANGES') {
        throw "Expected another verified save followed by a clean quota stop. $entries"
    }
    $messages = (& $installedRunner *>&1 | Out-String)
    if ($LASTEXITCODE -ne 1 -or $messages -notmatch 'routing discovery failed at step 1 after 3 attempt') {
        throw "Persistent routing failure did not stop after three attempts. $messages"
    }
    if (($retryDelays -join ',') -ne '60,60,180') { throw "Unexpected retry delays. $retryDelays" }
    if (((Get-Content $env:ZC_VALIDATION_CALLS) -join ',') -ne 'backlog,routing,backlog,limit,feedback,limit,routing,routing,routing') {
        throw 'Unexpected sequence of Codex calls.'
    }
    if (@(Get-Content -LiteralPath $journal -Encoding UTF8).Count -ne 5 -or
        @(Get-ChildItem -Path (Join-Path $installDir 'runs') -Filter codex.jsonl -Recurse -File).Count -ne 9) {
        throw 'Retries must retain separate logs with no extra checkpoint entries.'
    }
    $global:LASTEXITCODE = 0
    Write-Output 'Windows scheduler registered twice. Verified repeated no-feedback development, rated development, persistent local commits and stopping at a simulated subscription limit.'
} finally {
    if ($reader) { Remove-Job -Job $reader -Force }
    Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue |
        Unregister-ScheduledTask -Confirm:$false -ErrorAction Continue
}
