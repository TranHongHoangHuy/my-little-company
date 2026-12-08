$ErrorActionPreference = "Stop"
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$SourceIcon = Join-Path $ProjectRoot "AppIcon.png"
$ResRoot = Join-Path $ProjectRoot "android\app\src\main\res"
$PublicDir = Join-Path $ProjectRoot "public"
$StoreAssetsDir = Join-Path $ProjectRoot "docs\store-assets"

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
            [int]$CanvasWidth,
            [int]$CanvasHeight,
            [double]$Scale,
            [System.Drawing.Color]$BgColor,
            [switch]$CircleMask,
            [switch]$FeatherEdge
        )
        $bmp = New-Object System.Drawing.Bitmap($CanvasWidth, $CanvasHeight, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
            $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

            if ($CircleMask) {
                $g.Clear([System.Drawing.Color]::Transparent)
                $clipPath = New-Object System.Drawing.Drawing2D.GraphicsPath
                $clipPath.AddEllipse(0, 0, $CanvasWidth, $CanvasHeight)
                $g.SetClip($clipPath)
                $g.Clear($BgColor)
            } else {
                $g.Clear($BgColor)
            }

            $baseDim = [math]::Min($CanvasWidth, $CanvasHeight)
            $drawSize = [int][math]::Round($baseDim * $Scale)
            $offsetX = [int][math]::Round(($CanvasWidth - $drawSize) / 2.0)
            $offsetY = [int][math]::Round(($CanvasHeight - $drawSize) / 2.0)
            $destRect = New-Object System.Drawing.Rectangle($offsetX, $offsetY, $drawSize, $drawSize)
            $g.DrawImage($srcImg, $destRect)

            if ($FeatherEdge) {
                $outerClip = New-Object System.Drawing.Drawing2D.GraphicsPath
                $outerClip.AddRectangle((New-Object System.Drawing.Rectangle(0, 0, $CanvasWidth, $CanvasHeight)))
                $outerClip.AddEllipse($destRect)
                $outerBrush = New-Object System.Drawing.SolidBrush($BgColor)
                $g.FillPath($outerBrush, $outerClip)
                $outerBrush.Dispose()
                $outerClip.Dispose()

                $featherPath = New-Object System.Drawing.Drawing2D.GraphicsPath
                $featherPath.AddEllipse($destRect)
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

    function New-MonochromeMaster {
        param(
            [int]$MasterSize,
            [double]$Scale,
            [System.Drawing.Color]$BgColor
        )
        $bmp = New-Object System.Drawing.Bitmap($MasterSize, $MasterSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
            $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $g.Clear($BgColor)

            $drawSize = [int][math]::Round($MasterSize * $Scale)
            $offset = [int][math]::Round(($MasterSize - $drawSize) / 2.0)
            $destRect = New-Object System.Drawing.Rectangle($offset, $offset, $drawSize, $drawSize)
            $g.DrawImage($srcImg, $destRect)
        } finally {
            $g.Dispose()
        }

        $rect = New-Object System.Drawing.Rectangle(0, 0, $MasterSize, $MasterSize)
        $bmpData = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        try {
            $byteCount = [math]::Abs($bmpData.Stride) * $MasterSize
            $bytes = New-Object byte[] $byteCount
            [System.Runtime.InteropServices.Marshal]::Copy($bmpData.Scan0, $bytes, 0, $byteCount)

            $center = ($MasterSize - 1) / 2.0
            $maxR = ($MasterSize * $Scale) / 2.0
            $bgR = [double]$BgColor.R
            $bgG = [double]$BgColor.G
            $bgB = [double]$BgColor.B

            for ($y = 0; $y -lt $MasterSize; $y++) {
                $rowOffset = $y * $bmpData.Stride
                $dy = $y - $center
                for ($x = 0; $x -lt $MasterSize; $x++) {
                    $idx = $rowOffset + ($x * 4)
                    $dx = $x - $center
                    $rad = [math]::Sqrt($dx * $dx + $dy * $dy)
                    if ($rad -ge $maxR) {
                        $bytes[$idx] = 0
                        $bytes[$idx + 1] = 0
                        $bytes[$idx + 2] = 0
                        $bytes[$idx + 3] = 0
                        continue
                    }

                    $radialFade = 1.0
                    if ($rad -gt ($maxR * 0.88)) {
                        $radialFade = [math]::Max(0.0, ($maxR - $rad) / ($maxR * 0.12))
                    }

                    $b = [double]$bytes[$idx]
                    $gr = [double]$bytes[$idx + 1]
                    $r = [double]$bytes[$idx + 2]
                    $dist = [math]::Sqrt(($r - $bgR) * ($r - $bgR) + ($gr - $bgG) * ($gr - $bgG) + ($b - $bgB) * ($b - $bgB))

                    $fgAlpha = 0.0
                    if ($dist -ge 72.0) {
                        $fgAlpha = 1.0
                    } elseif ($dist -gt 28.0) {
                        $fgAlpha = ($dist - 28.0) / 44.0
                    }

                    $outAlpha = [byte][math]::Min(255, [math]::Max(0, [math]::Round(255.0 * $fgAlpha * $radialFade)))
                    $bytes[$idx] = 255
                    $bytes[$idx + 1] = 255
                    $bytes[$idx + 2] = 255
                    $bytes[$idx + 3] = $outAlpha
                }
            }

            [System.Runtime.InteropServices.Marshal]::Copy($bytes, 0, $bmpData.Scan0, $byteCount)
        } finally {
            $bmp.UnlockBits($bmpData)
        }
        return $bmp
    }

    function Save-FromMasterBitmap {
        param(
            [System.Drawing.Bitmap]$MasterBmp,
            [string]$OutPath,
            [int]$CanvasSize
        )
        $bmp = New-Object System.Drawing.Bitmap($CanvasSize, $CanvasSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        try {
            $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $g.Clear([System.Drawing.Color]::Transparent)
            $g.DrawImage($MasterBmp, (New-Object System.Drawing.Rectangle(0, 0, $CanvasSize, $CanvasSize)))
        } finally {
            $g.Dispose()
        }

        $dir = Split-Path -Parent $OutPath
        New-Item -ItemType Directory -Force $dir | Out-Null
        $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
    }

    $monochromeMaster = New-MonochromeMaster -MasterSize 432 -Scale 0.66 -BgColor $bgPixel
    try {
        $densities = @(
            @{ Folder = "mipmap-mdpi";    Legacy = 48;  Adaptive = 108 },
            @{ Folder = "mipmap-hdpi";    Legacy = 72;  Adaptive = 162 },
            @{ Folder = "mipmap-xhdpi";   Legacy = 96;  Adaptive = 216 },
            @{ Folder = "mipmap-xxhdpi";  Legacy = 144; Adaptive = 324 },
            @{ Folder = "mipmap-xxxhdpi"; Legacy = 192; Adaptive = 432 }
        )

        foreach ($d in $densities) {
            $folderPath = Join-Path $ResRoot $d.Folder
            Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher.png")            -CanvasWidth $d.Legacy   -CanvasHeight $d.Legacy   -Scale 1.00 -BgColor $bgPixel
            Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher_round.png")      -CanvasWidth $d.Legacy   -CanvasHeight $d.Legacy   -Scale 0.94 -BgColor $bgPixel -CircleMask -FeatherEdge
            Save-ResizedIcon -OutPath (Join-Path $folderPath "ic_launcher_foreground.png") -CanvasWidth $d.Adaptive -CanvasHeight $d.Adaptive -Scale 0.76 -BgColor $bgPixel -FeatherEdge
            Save-FromMasterBitmap -MasterBmp $monochromeMaster -OutPath (Join-Path $folderPath "ic_launcher_monochrome.png") -CanvasSize $d.Adaptive
        }
    } finally {
        $monochromeMaster.Dispose()
    }

    $splashTargets = @(
        @{ Folder = "drawable";              Width = 480;  Height = 800 },
        @{ Folder = "drawable-port-mdpi";    Width = 320;  Height = 480 },
        @{ Folder = "drawable-port-hdpi";    Width = 480;  Height = 800 },
        @{ Folder = "drawable-port-xhdpi";   Width = 720;  Height = 1280 },
        @{ Folder = "drawable-port-xxhdpi";  Width = 960;  Height = 1600 },
        @{ Folder = "drawable-port-xxxhdpi"; Width = 1280; Height = 1920 },
        @{ Folder = "drawable-land-mdpi";    Width = 480;  Height = 320 },
        @{ Folder = "drawable-land-hdpi";    Width = 800;  Height = 480 },
        @{ Folder = "drawable-land-xhdpi";   Width = 1280; Height = 720 },
        @{ Folder = "drawable-land-xxhdpi";  Width = 1600; Height = 960 },
        @{ Folder = "drawable-land-xxxhdpi"; Width = 1920; Height = 1280 }
    )

    foreach ($s in $splashTargets) {
        $outPath = Join-Path (Join-Path $ResRoot $s.Folder) "splash.png"
        Save-ResizedIcon -OutPath $outPath -CanvasWidth $s.Width -CanvasHeight $s.Height -Scale 0.34 -BgColor $bgPixel -FeatherEdge
    }

    Save-ResizedIcon -OutPath (Join-Path $PublicDir "favicon.png") -CanvasWidth 192 -CanvasHeight 192 -Scale 1.00 -BgColor $bgPixel
    Save-ResizedIcon -OutPath (Join-Path $StoreAssetsDir "icon-512x512.png") -CanvasWidth 512 -CanvasHeight 512 -Scale 1.00 -BgColor $bgPixel
    Write-Output "Generated Android icons, monochrome adaptive icons, branded splashes, favicon, and 512x512 store icon ($bgHex)"
} finally {
    $srcImg.Dispose()
}
