# Met a jour l'API et le back-office sur le VPS, uniquement dans ~/jardin-connecte.
# Les autres projets du serveur, la base et le fichier api.env existant ne sont jamais modifies ici.
# (Sans accents : Windows PowerShell 5.1 les lit mal dans un fichier sans BOM.)
param([switch]$Construire) # prepare les images sans rien demarrer
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$server = 'vps' # nom dans ~/.ssh/config

function Assert-Success($what) { if ($LASTEXITCODE -ne 0) { throw "Echec : $what" } }

# Verifications avant l'envoi : une version cassee ne part pas en ligne.
Push-Location (Join-Path $root 'apps\api')
try {
    npm run -s typecheck; Assert-Success 'types de l''API'
    npm test; Assert-Success 'tests de l''API'
} finally { Pop-Location }
Push-Location (Join-Path $root 'apps\backoffice')
try {
    if ((Test-Path .env) -and (Select-String -Path .env -Pattern '^VITE_API_URL=.+' -Quiet)) {
        throw 'Videz VITE_API_URL dans apps\backoffice\.env : sur le VPS, le back-office utilise /api.'
    }
    if (Test-Path dist) { Remove-Item -Recurse -Force dist }
    npm run -s build; Assert-Success 'back-office'
} finally { Pop-Location }

$work = Join-Path ([IO.Path]::GetTempPath()) ('jardin-' + [guid]::NewGuid())
try {
    $api = New-Item -ItemType Directory "$work\paquet\api"
    $front = New-Item -ItemType Directory "$work\paquet\front"
    $vps = Join-Path $root 'deploy\vps'
    Copy-Item "$vps\compose.yml", "$vps\installer.sh" "$work\paquet"
    Copy-Item "$vps\api.Dockerfile" "$api\Dockerfile"
    foreach ($item in 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.build.json', 'src') {
        Copy-Item -Recurse (Join-Path $root "apps\api\$item") $api
    }
    Copy-Item "$vps\front.Dockerfile" "$front\Dockerfile"
    Copy-Item "$vps\Caddyfile" $front
    Copy-Item -Recurse (Join-Path $root 'apps\backoffice\dist') "$front\admin"

    # tar et ssh de Windows, meme si Git ajoute les siens au PATH.
    & "$env:SystemRoot\System32\tar.exe" -czf "$work\paquet.tgz" -C "$work\paquet" .; Assert-Success 'archive'
    ssh $server 'mkdir -p ~/jardin-connecte && chmod 700 ~/jardin-connecte'; Assert-Success 'connexion au VPS'
    scp -q "$work\paquet.tgz" "${server}:jardin-connecte/paquet.tgz"; Assert-Success 'envoi'
    $option = if ($Construire) { '--construire' } else { '' }
    ssh $server "cd ~/jardin-connecte && rm -rf ./api ./front && tar -xzf paquet.tgz && rm paquet.tgz && bash installer.sh $option"
    Assert-Success 'installation sur le VPS'
} finally {
    if (Test-Path $work) { Remove-Item -Recurse -Force $work }
}
if (-not $Construire) { Write-Host 'En ligne : https://api-jardin.morgan-bonne.fr/health et https://admin-jardin.morgan-bonne.fr' }
