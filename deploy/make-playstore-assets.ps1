Add-Type -Assembly System.Drawing

$ErrorActionPreference = 'Stop'

$outDir = 'c:\Users\USER\kigalimoto_app\deploy\playstore-final'
if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
New-Item -ItemType Directory -Path $outDir | Out-Null

# ============================================================
# 1. APP ICON  512 x 512 PNG (max 1 MB)
# ============================================================
Write-Host "APP ICON..."

$src  = 'c:\Users\USER\kigalimoto_app\frontend\assets\icon.png'
$dest = "$outDir\app-icon-512x512.png"

$orig = [System.Drawing.Bitmap]::new($src)
$icon = [System.Drawing.Bitmap]::new(512, 512)
$g    = [System.Drawing.Graphics]::FromImage($icon)
$g.InterpolationMode = 'HighQualityBicubic'
$g.SmoothingMode     = 'AntiAlias'
$g.DrawImage($orig, 0, 0, 512, 512)
$g.Dispose()
$icon.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
$icon.Dispose()
$orig.Dispose()

$sizeKb = [math]::Round((Get-Item $dest).Length / 1024)
Write-Host "  OK  app-icon-512x512.png  ($sizeKb KB)"

# ============================================================
# 2. PHONE SCREENSHOTS  1080 x 1920 PNG (9:16, max 8 MB)
# ============================================================
Write-Host "PHONE SCREENSHOTS..."

$TW = 1080
$TH = 1920

$shots = @(
    '01-home-landing',
    '02-sign-in',
    '03-create-account',
    '04-home-logged-in',
    '05-book-map',
    '06-menu',
    '07-trip-history',
    '08-home-menu'
)

foreach ($name in $shots) {
    $srcPath = "c:\Users\USER\kigalimoto_app\deploy\playstore-screenshots\$name.png"
    $dstPath = "$outDir\screenshot-$name.png"

    $bmp = [System.Drawing.Bitmap]::new($srcPath)
    $sw  = $bmp.Width
    $sh  = $bmp.Height

    # Scale to COVER target size, then center-crop
    $scaleX = $TW / $sw
    $scaleY = $TH / $sh
    $scale  = [Math]::Max($scaleX, $scaleY)

    $scaledW = [int]([Math]::Ceiling($sw * $scale))
    $scaledH = [int]([Math]::Ceiling($sh * $scale))

    $offX = [int](($scaledW - $TW) / 2)
    $offY = [int](($scaledH - $TH) / 2)

    $scaled = [System.Drawing.Bitmap]::new($scaledW, $scaledH)
    $gs = [System.Drawing.Graphics]::FromImage($scaled)
    $gs.InterpolationMode = 'HighQualityBicubic'
    $gs.SmoothingMode     = 'AntiAlias'
    $gs.DrawImage($bmp, 0, 0, $scaledW, $scaledH)
    $gs.Dispose()

    $cropRect = [System.Drawing.Rectangle]::new($offX, $offY, $TW, $TH)
    $cropped  = $scaled.Clone($cropRect, $scaled.PixelFormat)
    $cropped.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $bmp.Dispose(); $scaled.Dispose(); $cropped.Dispose()

    $verify = [System.Drawing.Bitmap]::new($dstPath)
    $dimStr = "$($verify.Width) x $($verify.Height)"
    $verify.Dispose()
    $sizeKb2 = [math]::Round((Get-Item $dstPath).Length / 1024)
    Write-Host "  OK  screenshot-$name.png  $dimStr px  ($sizeKb2 KB)"
}

# ============================================================
# 3. FEATURE GRAPHIC  1024 x 500  (already generated)
# ============================================================
Write-Host "FEATURE GRAPHIC..."
$fg    = 'c:\Users\USER\kigalimoto_app\deploy\playstore-graphics\feature-graphic-1024x500.png'
$fgDst = "$outDir\feature-graphic-1024x500.png"
Copy-Item $fg $fgDst
$sizeKb3 = [math]::Round((Get-Item $fgDst).Length / 1024)
Write-Host "  OK  feature-graphic-1024x500.png  ($sizeKb3 KB)"

# ============================================================
# Summary
# ============================================================
Write-Host ""
Write-Host "================================================"
Write-Host "All Play Store assets ready in:"
Write-Host "  $outDir"
Write-Host ""
Write-Host "  ICON:        app-icon-512x512.png        512 x 512"
Write-Host "  FEATURE:     feature-graphic-1024x500.png  1024 x 500"
Write-Host "  SCREENSHOTS: screenshot-0N-*.png x8       1080 x 1920"
Write-Host "================================================"
