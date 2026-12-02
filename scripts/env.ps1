$ToolsRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\.tools")).Path

$env:JAVA_HOME = Join-Path $ToolsRoot "jdk-21"
$env:ANDROID_HOME = Join-Path $ToolsRoot "android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_USER_HOME = Join-Path $ToolsRoot "gradle-home"

$ExtraPaths = @(
    (Join-Path $ToolsRoot "git\cmd"),
    (Join-Path $env:JAVA_HOME "bin"),
    (Join-Path $env:ANDROID_HOME "platform-tools"),
    (Join-Path $env:ANDROID_HOME "cmdline-tools\latest\bin")
)

$env:PATH = ($ExtraPaths -join ";") + ";" + $env:PATH
