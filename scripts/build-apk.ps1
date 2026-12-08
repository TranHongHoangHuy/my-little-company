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
        .\gradlew.bat lintRelease assembleRelease bundleRelease assembleDebug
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

    $ReleaseAabSrc = Join-Path $ProjectRoot "android\app\build\outputs\bundle\release\app-release.aab"
    $ReleaseAabDest = Join-Path $ReleaseDir "MyLittleCompany-v$AppVersion.aab"
    Copy-Item $ReleaseAabSrc $ReleaseAabDest -Force

    $MappingSrc = Join-Path $ProjectRoot "android\app\build\outputs\mapping\release\mapping.txt"
    $MappingDest = Join-Path $ReleaseDir "MyLittleCompany-v$AppVersion-mapping.txt"
    if (Test-Path $MappingSrc) {
        Copy-Item $MappingSrc $MappingDest -Force
    }

    # Automated 16 KB page alignment verification on release APK
    $BuildToolsDir = Get-ChildItem (Join-Path $env:ANDROID_HOME "build-tools") | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $BuildToolsDir) {
        throw "No Android build-tools found under $env:ANDROID_HOME\build-tools"
    }
    $ZipAlign = Join-Path $BuildToolsDir.FullName "zipalign.exe"
    & $ZipAlign -c -P 16 -v 4 $ReleaseApkDest
    if ($LASTEXITCODE -ne 0) {
        throw "16 KB zipalign verification FAILED for $ReleaseApkDest"
    }

    # Verify signatures for both release APK and release AAB
    $Jarsigner = Join-Path $env:JAVA_HOME "bin\jarsigner.exe"
    & $Jarsigner -verify $ReleaseApkDest
    if ($LASTEXITCODE -ne 0) {
        throw "Signature verification FAILED for $ReleaseApkDest"
    }
    & $Jarsigner -verify $ReleaseAabDest
    if ($LASTEXITCODE -ne 0) {
        throw "Signature verification FAILED for $ReleaseAabDest"
    }

    # Generate SHA-256 checksums for store/APK release distribution
    $ApkHash = (Get-FileHash -Path $ReleaseApkDest -Algorithm SHA256).Hash.ToLowerInvariant()
    $AabHash = (Get-FileHash -Path $ReleaseAabDest -Algorithm SHA256).Hash.ToLowerInvariant()
    $ChecksumPath = Join-Path $ReleaseDir "MyLittleCompany-v$AppVersion-checksums.sha256"
    $ChecksumLines = @(
        "$ApkHash  MyLittleCompany-v$AppVersion.apk",
        "$AabHash  MyLittleCompany-v$AppVersion.aab"
    )
    [System.IO.File]::WriteAllLines($ChecksumPath, $ChecksumLines, [System.Text.UTF8Encoding]::new($false))

    $DebugMB = [math]::Round((Get-Item $DebugDest).Length / 1MB, 2)
    $ReleaseApkMB = [math]::Round((Get-Item $ReleaseApkDest).Length / 1MB, 2)
    $ReleaseAabMB = [math]::Round((Get-Item $ReleaseAabDest).Length / 1MB, 2)

    Write-Output "Debug APK built: $DebugDest ($DebugMB MB)"
    Write-Output "Signed Release APK built & verified (16 KB aligned): $ReleaseApkDest ($ReleaseApkMB MB)"
    Write-Output "Signed Release AAB built & verified: $ReleaseAabDest ($ReleaseAabMB MB)"
    Write-Output "SHA-256 Checksums written: $ChecksumPath"
} finally {
    Pop-Location
}
