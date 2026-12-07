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
        .\gradlew.bat assembleRelease assembleDebug
        if ($LASTEXITCODE -ne 0) { throw "Gradle build failed" }
    } finally {
        Pop-Location
    }

    $ReleaseDir = Join-Path $ProjectRoot "releases"
    New-Item -ItemType Directory -Force $ReleaseDir | Out-Null

    $DebugSrc = Join-Path $ProjectRoot "android\app\build\outputs\apk\debug\app-debug.apk"
    $DebugDest = Join-Path $ReleaseDir "MyLittleCompany-debug.apk"
    Copy-Item $DebugSrc $DebugDest -Force

    $ReleaseSrc = Join-Path $ProjectRoot "android\app\build\outputs\apk\release\app-release.apk"
    $ReleaseDest = Join-Path $ReleaseDir "MyLittleCompany-v1.6.0.apk"
    Copy-Item $ReleaseSrc $ReleaseDest -Force

    $DebugMB = [math]::Round((Get-Item $DebugDest).Length / 1MB, 2)
    $ReleaseMB = [math]::Round((Get-Item $ReleaseDest).Length / 1MB, 2)
    Write-Output "Debug APK built: $DebugDest ($DebugMB MB)"
    Write-Output "Signed Release APK built: $ReleaseDest ($ReleaseMB MB)"
} finally {
    Pop-Location
}
