$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$SourceIcon = Join-Path $ProjectRoot "AppIcon.png"
$ResRoot = Join-Path $ProjectRoot "android\app\src\main\res"
$PublicDir = Join-Path $ProjectRoot "public"

if (-not (Test-Path $SourceIcon)) {
    throw "Source icon not found: $SourceIcon"
}

Add-Type -AssemblyName System.Drawing

$srcImg = [System.Drawing.Bitmap]::FromFile($SourceIcon)
try {
    # Sample corner navy background color at (2, 2) for adaptive background XML & seamless edge blending
    $bgPixel = $srcImg.GetPixel(2, 2)
    $bgHex = ("#{0:X2}{1:X2}{2:X2}" -f $bgPixel.R, $bgPixel.G, $bgPixel.B)

    $bgXmlPath = Join-Path $ResRoot "values\ic_launcher_background.xml"
    $bgXmlContent = @"
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">$bgHex</color>
</resources>
"@
    [System.IO.File]::WriteAllText($bgXmlPath, $bgXmlContent, [System.Text.UTF8Encoding]::new($false))

    function Save-ResizedIcon {
        param(
            [string]$OutPath,
            [int]$CanvasSize,
            [double]$Scale,
            [System.Drawing.Color]$BgColor,
            [switch]$CircleMask,
            [switch]$FeatherEdge
        )
        $bmp = New-Object System.Drawing.Bitmap($CanvasSize, $CanvasSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
            $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

            if ($CircleMask) {
                $g.Clear([System.Drawing.Color]::Transparent)
                $clipPath = New-Object System.Drawing.Drawing2D.GraphicsPath
                $clipPath.AddEllipse(0, 0, $CanvasSize, $CanvasSize)
                $g.SetClip($clipPath)
                $g.Clear($BgColor)
            } else {
                $g.Clear($BgColor)
            }

            $drawSize = [int][math]::Round($CanvasSize * $Scale)
            $offset = [int][math]::Round(($CanvasSize - $drawSize) / 2.0)
            $destRect = New-Object System.Drawing.Rectangle($offset, $offset, $drawSize, $drawSize)
            $g.DrawImage($srcImg, $destRect)

            if ($FeatherEdge) {
                $radiusRect = New-Object System.Drawing.Rectangle($offset, $offset, $drawSize, $drawSize)
                $outerClip = New-Object System.Drawing.Drawing2D.GraphicsPath
                $outerClip.AddRectangle((New-Object System.Drawing.Rectangle(0, 0, $CanvasSize, $CanvasSize)))
                $outerClip.AddEllipse($radiusRect)
                $outerBrush = New-Object System.Drawing.SolidBrush($BgColor)
                $g.FillPath($outerBrush, $outerClip)
                $outerBrush.Dispose()
                $outerClip.Dispose()

                $featherPath = New-Object System.Drawing.Drawing2D.GraphicsPath
                $featherPath.AddEllipse($radiusRect)
                $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($featherPath)
                $pgb.CenterColor = [System.Drawing.Color]::FromArgb(0, $BgColor.R, $BgColor.G, $BgColor.B)
                $pgb.SurroundColors = @($BgColor)

                $blend = New-Object System.Drawing.Drawing2D.ColorBlend(3)
                $blend.Colors = @(
                    $BgColor,
                    [System.Drawing.Color]::FromArgb(0, $BgColor.R, $BgColor.G, $BgColor.B),
                    [System.Drawing.Color]::FromArgb(0, $BgColor.R, $BgColor.G, $BgColor.B)
                )
                $blend.Positions = @(0.0, 0.25, 1.0)
                $pgb.InterpolationColors = $blend
                $g.FillPath($pgb, $featherPath)
                $pgb.Dispose()
                $featherPath.Dispose()
            }
        } finally {
            $g.Dispose()
        }

        $dir = Split-Path -Parent $OutPath
        New-Item -ItemType Directory -Force $dir | Out-Null
        $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
    }

    $densities = @(
        @{ Folder = "mipmap-mdpi";    Legacy = 48;  Adaptive = 108 },
        @{ Folder = "mipmap-hdpi";    Legacy = 72;  Adaptive = 162 },
        @{ Folder = "mipmap-xhdpi";   Legacy = 96;  Adaptive = 216 },
        @{ Folder = "mipmap-xxhdpi";  Legacy = 144; Adaptive = 324 },
        @{ Folder = "mipmap-xxxhdpi"; Legacy = 192; Adaptive = 432 }
    )

    foreach ($d in $densities) {
        $folderPath = Join-Path $ResRoot $d.Folder
        Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher.png")            -CanvasSize $d.Legacy   -Scale 1.00 -BgColor $bgPixel
        Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher_round.png")      -CanvasSize $d.Legacy   -Scale 0.94 -BgColor $bgPixel -CircleMask -FeatherEdge
        Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher_foreground.png") -CanvasSize $d.Adaptive -Scale 0.76 -BgColor $bgPixel -FeatherEdge
    }

    Save-ResizedIcon -OutPath (Join-Path $PublicDir "favicon.png") -CanvasSize 192 -Scale 1.00 -BgColor $bgPixel
    Write-Output "Generated Android & web icons with background color $bgHex"
} finally {
    $srcImg.Dispose()
}
