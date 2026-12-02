$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
. (Join-Path $PSScriptRoot "env.ps1")

Push-Location $ProjectRoot
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Web build failed" }

    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed" }

    Push-Location (Join-Path $ProjectRoot "android")
    try {
        .\gradlew.bat assembleDebug
        if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed" }
    } finally {
        Pop-Location
    }

    $ApkSource = Join-Path $ProjectRoot "android\app\build\outputs\apk\debug\app-debug.apk"
    $ReleaseDir = Join-Path $ProjectRoot "releases"
    New-Item -ItemType Directory -Force $ReleaseDir | Out-Null
    $ApkDest = Join-Path $ReleaseDir "MyLittleCompany-debug.apk"
    Copy-Item $ApkSource $ApkDest -Force

    $SizeMB = [math]::Round((Get-Item $ApkDest).Length / 1MB, 2)
    Write-Output "APK built successfully: $ApkDest ($SizeMB MB)"
} finally {
    Pop-Location
}
