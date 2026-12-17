# Arma dist\ZWord-Citas.zip: lo que se lleva a otra PC. Uso: npm run empaquetar
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Dist = Join-Path $Root 'dist'
$Out = Join-Path $Dist 'ZWord Citas'
if (Test-Path $Out) { Remove-Item -Recurse -Force $Out }
New-Item -ItemType Directory -Force -Path (Join-Path $Out 'app'), (Join-Path $Out 'instalador') | Out-Null
Copy-Item (Join-Path $Root 'manifest.xml') (Join-Path $Out 'app')
Copy-Item (Join-Path $PSScriptRoot 'instalar.ps1'), (Join-Path $PSScriptRoot 'desinstalar.ps1') (Join-Path $Out 'instalador')
Copy-Item (Join-Path $PSScriptRoot 'INSTALAR.bat'), (Join-Path $PSScriptRoot 'DESINSTALAR.bat'), (Join-Path $PSScriptRoot 'LEEME.txt') $Out
$Zip = Join-Path $Dist 'ZWord-Citas.zip'
if (Test-Path $Zip) { Remove-Item -Force $Zip }
Compress-Archive -Path $Out -DestinationPath $Zip -CompressionLevel Optimal
Write-Host ("Listo: {0} ({1:N0} KB)" -f $Zip, ((Get-Item $Zip).Length / 1KB))
