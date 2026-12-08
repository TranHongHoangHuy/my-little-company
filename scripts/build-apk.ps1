$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
. (Join-Path $PSScriptRoot "env.ps1")

$PkgJson = Get-Content (Join-Path $ProjectRoot "package.json") -Raw | ConvertFrom-Json
$AppVersion = $PkgJson.version
if (-not $AppVersion) {
    throw "Failed to read version from package.json"
}

Push-Location $ProjectRoot
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Web build failed" }

    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed" }

    Push-Location (Join-Path $ProjectRoot "android")
    try {
        .\gradlew.bat lintRelease assembleRelease assembleDebug
        if ($LASTEXITCODE -ne 0) { throw "Gradle build failed" }
    } finally {
        Pop-Location
    }

    $ReleaseDir = Join-Path $ProjectRoot "releases"
    New-Item -ItemType Directory -Force $ReleaseDir | Out-Null

    $DebugSrc = Join-Path $ProjectRoot "android\app\build\outputs\apk\debug\app-debug.apk"
    $DebugDest = Join-Path $ReleaseDir "MyLittleCompany-debug.apk"
    Copy-Item $DebugSrc $DebugDest -Force

    $ReleaseApkSrc = Join-Path $ProjectRoot "android\app\build\outputs\apk\release\app-release.apk"
    $ReleaseApkDest = Join-Path $ReleaseDir "MyLittleCompany-v$AppVersion.apk"
    Copy-Item $ReleaseApkSrc $ReleaseApkDest -Force

    # Automated 16 KB page alignment & signature verification on release APK
    $BuildToolsDir = Get-ChildItem (Join-Path $env:ANDROID_HOME "build-tools") | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $BuildToolsDir) {
        throw "No Android build-tools found under $env:ANDROID_HOME\build-tools"
    }
    $ZipAlign = Join-Path $BuildToolsDir.FullName "zipalign.exe"
    & $ZipAlign -c -P 16 -v 4 $ReleaseApkDest
    if ($LASTEXITCODE -ne 0) {
        throw "16 KB zipalign verification FAILED for $ReleaseApkDest"
    }

    $Jarsigner = Join-Path $env:JAVA_HOME "bin\jarsigner.exe"
    & $Jarsigner -verify $ReleaseApkDest
    if ($LASTEXITCODE -ne 0) {
        throw "Signature verification FAILED for $ReleaseApkDest"
    }

    $DebugMB = [math]::Round((Get-Item $DebugDest).Length / 1MB, 2)
    $ReleaseApkMB = [math]::Round((Get-Item $ReleaseApkDest).Length / 1MB, 2)

    Write-Output "Debug APK built: $DebugDest ($DebugMB MB)"
    Write-Output "Signed Release APK built & verified (16 KB aligned): $ReleaseApkDest ($ReleaseApkMB MB)"
} finally {
    Pop-Location
}
