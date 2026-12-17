# Instalador de ZWord Citas: doble clic en INSTALAR.bat y queda en Word.
# El panel está publicado en https://ilusionist21.github.io/zword-citas/ : en la PC no queda nada
# encendido; Word lo abre solo cuando pulsas el botón. Las citas se procesan dentro de Word.
# Solo para tu usuario; no necesita ser administrador.
$ErrorActionPreference = 'Stop'
$Id = 'aaf261f3-0901-4dcd-a32e-bed89703a8e2'
$Pkg = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $env:LOCALAPPDATA 'ZWordCitas'
$Ps = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"

function Fallo($t) {
  Write-Host ""; Write-Host $t -ForegroundColor Red
  Read-Host 'Pulsa Enter para cerrar' | Out-Null
  exit 1
}

Write-Host 'ZWord Citas - instalador' -ForegroundColor White
$manifest = Join-Path $Pkg 'app\manifest.xml'
if (-not (Test-Path $manifest)) { Fallo 'Faltan archivos. Descomprime el .zip completo (clic derecho > Extraer todo) y vuelve a abrir INSTALAR.bat.' }
$word = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\Winword.exe' -ErrorAction SilentlyContinue
if (-not $word) { Write-Host 'Aviso: no encuentro Word de escritorio. El complemento necesita Word (Microsoft 365 u Office 2016 o posterior).' -ForegroundColor Yellow }

# Restos de la versión anterior (servidor local y certificado), si los hubiera.
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like '*ZWordCitas*servidor.ps1*' -or $_.CommandLine -like '*ZWordCitas*server.mjs*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -Force (Join-Path ([Environment]::GetFolderPath('Startup')) 'ZWord Citas.lnk') -ErrorAction SilentlyContinue
foreach ($store in 'Cert:\CurrentUser\Root', 'Cert:\CurrentUser\My') {
  Get-ChildItem $store | Where-Object { $_.FriendlyName -eq 'ZWord Citas localhost' } | ForEach-Object { Remove-Item $_.PSPath -ErrorAction SilentlyContinue }
}

# Copiar el manifiesto y el desinstalador
if (Test-Path $Dest) { Get-ChildItem $Dest | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item -Force $manifest, (Join-Path $PSScriptRoot 'desinstalar.ps1') $Dest

# Registrar en Word
$key = 'HKCU:\Software\Microsoft\Office\16.0\WEF\Developer'
if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
New-ItemProperty -Path $key -Name $Id -Value (Join-Path $Dest 'manifest.xml') -PropertyType String -Force | Out-Null

# Acceso para desinstalar en el menú Inicio
$sh = New-Object -ComObject WScript.Shell
$un = $sh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Desinstalar ZWord Citas.lnk'))
$un.TargetPath = $Ps
$un.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$Dest\desinstalar.ps1`""
$un.WorkingDirectory = $env:TEMP
$un.Save()

Write-Host ''
Write-Host 'Instalado. En Word: Inicio > ZWord > Revisar citas.' -ForegroundColor Green
if (Get-Process WINWORD -ErrorAction SilentlyContinue) { Write-Host 'Word ya estaba abierto: ciérralo y ábrelo de nuevo para ver el botón.' -ForegroundColor Yellow }
elseif ($word) { Start-Process winword }
Write-Host 'Para quitarlo: menú Inicio > "Desinstalar ZWord Citas".'
Start-Sleep -Seconds 8
