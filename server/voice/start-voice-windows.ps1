# ALTER Voice Server — instalacja autostartu na Windows (Harmonogram zadań, start po zalogowaniu, restart po awarii).
# Uruchom RAZ w PowerShell jako administrator:
#   powershell -ExecutionPolicy Bypass -File start-voice-windows.ps1 -Token "<długi losowy token>" [-Dir C:\alter-voice] [-ModelDir D:\modele\xtts] [-Port 7860] [-Engine xtts|chatterbox]
#   powershell -ExecutionPolicy Bypass -File start-voice-windows.ps1 -Status      # stan, port, ostatnie wpisy dziennika
#   powershell -ExecutionPolicy Bypass -File start-voice-windows.ps1 -Uninstall   # usuwa zadanie i regułę zapory (dane zostają)
# Bezpieczeństwo: serwer bez tokenu odmawia pracy; zapora wpuszcza tylko sieć lokalną i Tailscale (100.64.0.0/10).
# Licencje: xtts = XTTS-v2, licencja CPML — WYŁĄCZNIE użycie niekomercyjne. chatterbox = MIT — dozwolone użycie komercyjne.
param([string]$Token, [string]$Dir = "C:\alter-voice", [string]$VoiceDir = "C:\alter-voice\data", [string]$ModelDir = "",
      [int]$Port = 7860, [ValidateSet("xtts", "chatterbox")][string]$Engine = "xtts", [int]$MaxQueue = 3, [switch]$Status, [switch]$Uninstall)
$Name = "ALTER Voice Server"; $Log = Join-Path $Dir "voice-server.log"
if ($Status) {
  Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue | Format-List TaskName, State
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Format-Table LocalAddress, LocalPort, OwningProcess
  if (Test-Path $Log) { Get-Content $Log -Tail 20 }
  exit 0
}
if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $Name -Confirm:$false -ErrorAction SilentlyContinue
  Remove-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
  Write-Host "Usunięto autostart i regułę zapory. Próbki głosu zostały w $VoiceDir (usuń ręcznie, jeśli chcesz)."; exit 0
}
if (-not $Token -or $Token.Length -lt 24) { throw "Podaj -Token (min. 24 znaki losowe), np.: -Token ([guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N'))" }
New-Item -ItemType Directory -Force -Path $VoiceDir | Out-Null
$app = if ($Engine -eq "chatterbox") { "app_chatterbox:app" } else { "app:app" }
$venv = if ($Engine -eq "chatterbox") { ".\venv-chatterbox\Scripts\python.exe" } else { ".\venv\Scripts\python.exe" }
$envs = "`$env:ALTER_TOKEN='$Token'; `$env:VOICE_DIR='$VoiceDir'; `$env:ALTER_MAX_QUEUE='$MaxQueue'"
if ($ModelDir) { $envs += "; `$env:XTTS_DIR='$ModelDir'; `$env:HF_HOME='$ModelDir'" }
$cmd = "cd `"$Dir`"; $envs; $venv -m uvicorn $app --host 0.0.0.0 --port $Port *>> `"$Log`""
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-WindowStyle Hidden -Command $cmd"
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
Register-ScheduledTask -TaskName $Name -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force | Out-Null
Remove-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName $Name -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -RemoteAddress LocalSubnet, "100.64.0.0/10" | Out-Null
if ((Test-Path $Log) -and (Get-Item $Log).Length -gt 20MB) { Move-Item $Log "$Log.old" -Force }
Start-ScheduledTask -TaskName $Name
Write-Host "Gotowe: silnik $Engine na porcie $Port, autostart po zalogowaniu, restart po awarii, zapora: sieć lokalna + Tailscale."
Write-Host "Połączenie z telefonu spoza domu: Tailscale na PC i telefonie, adres https://<nazwa-pc>.<tailnet>.ts.net (tailscale serve --https=443 http://localhost:$Port)."
Write-Host "Sprawdzenie: -Status, albo w aplikacji ALTER: Silniki i serwer głosu → Sprawdź serwer."
