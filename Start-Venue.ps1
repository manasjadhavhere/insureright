# Double-click Start Venue.cmd or run this script from PowerShell.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$port = if ($env:PORT) { [int]$env:PORT } else { 3000 }
$url = "http://localhost:$port/display"
function Test-Venue {
    try { return (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2).Content.Contains('/venue.js') }
    catch { return $false }
}
$started = $null
if (-not (Test-Venue)) {
    $started = Start-Process node -ArgumentList 'server.js' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if (Test-Venue) { break }
        if ($started.HasExited) { throw 'Game server could not start. Run npm start for details.' }
        Start-Sleep -Milliseconds 200
    }
    if (-not (Test-Venue)) { throw 'The game server did not become ready.' }
}
try {
    $edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe","$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $edge) { throw 'Microsoft Edge is required for the kiosk launcher. Use npm start and open /display in another browser.' }
    $profile = Join-Path $env:TEMP ('InsureRightVenue-' + [guid]::NewGuid())
    $argsList = @("--user-data-dir=`"$profile`"", '--kiosk', $url, '--edge-kiosk-type=fullscreen', '--autoplay-policy=no-user-gesture-required', '--no-first-run')
    Start-Process -FilePath $edge -ArgumentList $argsList -Wait
} finally {
    if ($started -and -not $started.HasExited) { Stop-Process -Id $started.Id }
}

