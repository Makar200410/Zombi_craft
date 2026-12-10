@echo off
powershell.exe -NoProfile -Command "$name='ZombiCraft-Feedback-Codex'; $task=Get-ScheduledTask -TaskName $name; $task | Select-Object TaskName,State | Format-Table; Get-ScheduledTaskInfo -InputObject $task | Select-Object LastRunTime,NextRunTime,LastTaskResult | Format-List; $root=Join-Path $env:LOCALAPPDATA 'ZombiCraft-Codex'; Get-Content -LiteralPath (Join-Path $root 'history.log') -Tail 8 -Encoding UTF8 -ErrorAction SilentlyContinue; $checkout=Join-Path $root 'development\game'; if(Test-Path $checkout){git -C $checkout log -5 --oneline; git -C $checkout status --short}"
pause
