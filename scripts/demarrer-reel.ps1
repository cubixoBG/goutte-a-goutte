# Lance tout sur le PC avec les VRAIES donnees du Raspberry (aucune valeur fictive).
# API_URL de apps\gateway\.env choisit le mode :
# - https://... : API en ligne. Le PC doit joindre le Raspberry et Internet. Le telephone a besoin d'Internet,
#   et du meme Wi-Fi que le PC pour Expo Go.
# - http://127.0.0.1:3000 : tout sur le PC. Le PC, le telephone et le Raspberry doivent etre sur le meme Wi-Fi.
# A relancer apres un changement de Wi-Fi.
# (Sans accents : Windows PowerShell 5.1 les lit mal dans un fichier sans BOM.)
$ErrorActionPreference = 'Stop'
$apps = Join-Path (Split-Path $PSScriptRoot) 'apps'

foreach ($file in 'api\.env', 'gateway\.env') {
    if (-not (Test-Path (Join-Path $apps $file))) { throw "Fichier manquant : apps\$file (voir apps/gateway/README.md)" }
}
$apiUrl = (Get-Content (Join-Path $apps 'gateway\.env') | Where-Object { $_ -match '^API_URL=' } | Select-Object -Last 1) -replace '^API_URL=', ''
$apiUrl = $apiUrl.Trim().TrimEnd('/')
$online = $apiUrl.StartsWith('https://')
$ports = if ($online) { 1883, 8081 } else { 3000, 1883, 8081, 5174 }
foreach ($port in $ports) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Le port $port est deja utilise : fermez les anciennes fenetres, puis relancez."
    }
}

$ip = Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Wi-Fi' |
    Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress
if (-not $ip) { throw 'Aucune adresse Wi-Fi trouvee.' }

# En local, l'adresse du PC change avec le Wi-Fi : elle est reecrite a chaque lancement.
if (-not $online) { $apiUrl = "http://${ip}:3000" }
"EXPO_PUBLIC_API_MODE=live`nEXPO_PUBLIC_API_URL=$apiUrl" |
    Out-File (Join-Path $apps 'mobile\.env.local') -Encoding ascii

function Start-Window($title, $folder, $command) {
    Start-Process powershell -WorkingDirectory (Join-Path $apps $folder) -ArgumentList '-NoExit', '-Command',
        "`$Host.UI.RawUI.WindowTitle = '$title'; $command"
}

# Sans Internet (cas possible sur IotB), Expo doit demarrer en mode hors ligne.
$offline = ''
$client = New-Object Net.Sockets.TcpClient
try { if (-not $client.ConnectAsync('api.expo.dev', 443).Wait(3000)) { $offline = ' --offline' } } catch { $offline = ' --offline' }
$client.Close()

if (-not $online) { Start-Window 'Goutte - API' 'api' 'node --env-file=.env src/server.ts' }
Start-Window 'Goutte - Pont Zigbee2MQTT' 'gateway' 'npm run pont'
Start-Sleep -Seconds 4
Start-Window 'Goutte - Passerelle' 'gateway' 'npm run build; npm start'
if (-not $online) { Start-Window 'Goutte - Back-office' 'backoffice' 'npm run dev' }
Start-Window 'Goutte - Expo' 'mobile' "npx expo start -c$offline"

$admin = if ($online) { 'https://admin-jardin.morgan-bonne.fr' } else { 'http://localhost:5174' }
Write-Host "Tout est lance. API : $apiUrl   Expo Go : exp://${ip}:8081   Back-office : $admin"
Write-Host 'Gardez toutes les fenetres ouvertes. Ne laissez jamais la pompe sans surveillance.'
