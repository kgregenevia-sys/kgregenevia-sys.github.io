# ALTER Voice Server — autostart na Windows (Harmonogram zadań, przy logowaniu). Uruchom RAZ w PowerShell jako administrator:
#   powershell -ExecutionPolicy Bypass -File start-voice-windows.ps1 -Token "<długi losowy token>" -Dir "C:\alter-voice"
param([Parameter(Mandatory=$true)][string]$Token, [string]$Dir = "C:\alter-voice", [string]$VoiceDir = "C:\alter-voice\data")
New-Item -ItemType Directory -Force -Path $VoiceDir | Out-Null
$cmd = "cd `"$Dir`"; `$env:ALTER_TOKEN='$Token'; `$env:VOICE_DIR='$VoiceDir'; .\venv\Scripts\python.exe -m uvicorn app:app --host 0.0.0.0 --port 7860"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-WindowStyle Hidden -Command $cmd"
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName "ALTER Voice Server" -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force
Start-ScheduledTask -TaskName "ALTER Voice Server"
Write-Host "Gotowe. Serwer głosu startuje sam po zalogowaniu. Sprawdzenie: http://localhost:7860/health (nagłówek X-Alter-Token)."
