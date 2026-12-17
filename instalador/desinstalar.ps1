# Quita ZWord Citas de esta PC (de tu usuario).
$Id = 'aaf261f3-0901-4dcd-a32e-bed89703a8e2'
$Dest = Join-Path $env:LOCALAPPDATA 'ZWordCitas'
Write-Host 'Quitando ZWord Citas...'
Remove-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\WEF\Developer' -Name $Id -ErrorAction SilentlyContinue
Remove-Item -Force (Join-Path ([Environment]::GetFolderPath('Programs')) 'Desinstalar ZWord Citas.lnk') -ErrorAction SilentlyContinue
# Restos de la versión anterior (servidor local y certificado), si los hubiera.
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*ZWordCitas*servidor.ps1*' -or $_.CommandLine -like '*ZWordCitas*server.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -Force (Join-Path ([Environment]::GetFolderPath('Startup')) 'ZWord Citas.lnk') -ErrorAction SilentlyContinue
foreach ($store in 'Cert:\CurrentUser\Root', 'Cert:\CurrentUser\My') {
  Get-ChildItem $store | Where-Object { $_.FriendlyName -eq 'ZWord Citas localhost' } | ForEach-Object { Remove-Item $_.PSPath -ErrorAction SilentlyContinue }
}

# La carpeta se borra un momento después, cuando este script ya terminó.
Start-Process -WindowStyle Hidden cmd.exe -ArgumentList "/c timeout /t 2 /nobreak >nul & rmdir /s /q `"$Dest`""
Write-Host 'Listo. Cierra y vuelve a abrir Word.' -ForegroundColor Green
Start-Sleep -Seconds 5
