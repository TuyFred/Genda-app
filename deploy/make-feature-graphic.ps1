Add-Type -Assembly System.Drawing
Add-Type -Assembly System.Drawing.Drawing2D

$W = 1024; $H = 500
$canvas = [System.Drawing.Bitmap]::new($W, $H)
$g = [System.Drawing.Graphics]::FromImage($canvas)
$g.SmoothingMode     = 'AntiAlias'
$g.InterpolationMode = 'HighQualityBicubic'
$g.TextRenderingHint = 'ClearTypeGridFit'

# ── Background gradient: deep purple → violet ──────────────────────────
$bgBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
  [System.Drawing.Point]::new(0, 0),
  [System.Drawing.Point]::new($W, $H),
  [System.Drawing.Color]::FromArgb(255, 30, 10, 70),
  [System.Drawing.Color]::FromArgb(255, 90, 40, 170)
)
$g.FillRectangle($bgBrush, 0, 0, $W, $H)

# ── Subtle diagonal lines overlay ─────────────────────────────────────
$gridPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(15, 255, 255, 255), 1)
for ($x = 0; $x -le ($W + $H); $x += 40) {
    $g.DrawLine($gridPen, $x - $H, 0, $x, $H)
}

# ── Brushes & fonts ───────────────────────────────────────────────────
$white       = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
$yellow      = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 255, 184, 0))
$yellowLight = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(200, 255, 210, 80))
$softWhite   = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(200, 255, 255, 255))

$fontBig   = [System.Drawing.Font]::new('Arial', 72, [System.Drawing.FontStyle]::Bold)
$fontTag   = [System.Drawing.Font]::new('Arial', 18, [System.Drawing.FontStyle]::Regular)
$fontBullet= [System.Drawing.Font]::new('Arial', 13, [System.Drawing.FontStyle]::Regular)
$fontBadge = [System.Drawing.Font]::new('Arial', 11, [System.Drawing.FontStyle]::Bold)

# ── Accent bar left of title ──────────────────────────────────────────
$accentBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 255, 184, 0))
$g.FillRectangle($accentBrush, 48, 88, 6, 64)

# ── App name ─────────────────────────────────────────────────────────
$g.DrawString('GENDA', $fontBig, $white, 58, 70)

# ── Tagline ───────────────────────────────────────────────────────────
$g.DrawString("Rwanda's trusted moto-taxi app", $fontTag, $yellow, 62, 168)

# ── Bullet features ───────────────────────────────────────────────────
$features = @('Book a ride in seconds', 'Live GPS tracking', 'Safe. Fast. Affordable.')
$y = 218
foreach ($f in $features) {
    $g.FillEllipse($accentBrush, 62, $y + 5, 8, 8)
    $g.DrawString($f, $fontBullet, $softWhite, 78, $y)
    $y += 30
}

# ── Bottom badge ──────────────────────────────────────────────────────
$g.DrawString('Available on Android  |  Kigali, Rwanda', $fontBadge, $softWhite, 62, 432)

# ── Phone mockup helper ───────────────────────────────────────────────
function Draw-Phone {
    param($bmp, $cx, $cy, $ph, $alpha, $angle)

    $pw      = [int]($ph * 0.47)
    $screenW = $pw - 12
    $screenH = [int]($ph * 0.83)
    $sx      = [int](-$screenW / 2)
    $sy      = [int](-$ph / 2 + $ph * 0.085)

    $scaleX = $screenW / $bmp.Width
    $scaleY = $screenH / $bmp.Height
    $scale  = [Math]::Min($scaleX, $scaleY)
    $dw     = [int]($bmp.Width  * $scale)
    $dh     = [int]($bmp.Height * $scale)

    $state = $g.Save()
    $g.TranslateTransform($cx, $cy)
    $g.RotateTransform($angle)

    # Rounded rect path for phone body
    $r    = 18
    $hpw2 = [int]($pw / 2)
    $hph2 = [int]($ph / 2)
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $path.AddArc(-$hpw2,       -$hph2,       $r*2, $r*2, 180, 90)
    $path.AddArc($hpw2-$r*2,   -$hph2,       $r*2, $r*2, 270, 90)
    $path.AddArc($hpw2-$r*2,    $hph2-$r*2,  $r*2, $r*2,   0, 90)
    $path.AddArc(-$hpw2,        $hph2-$r*2,  $r*2, $r*2,  90, 90)
    $path.CloseFigure()

    # Shadow
    $shadowA = [int]($alpha * 0.35)
    $shadowBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($shadowA, 0, 0, 0))
    $g.TranslateTransform(7, 9)
    $g.FillPath($shadowBrush, $path)
    $g.TranslateTransform(-7, -9)

    # Body
    $bodyBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($alpha, 15, 8, 35))
    $g.FillPath($bodyBrush, $path)

    # Border
    $borderPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb([int]($alpha * 0.85), 170, 130, 255), 2.5)
    $g.DrawPath($borderPen, $path)

    # Screen clip path
    $sr = 8
    $spath = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $spath.AddArc($sx,               $sy,               $sr*2, $sr*2, 180, 90)
    $spath.AddArc($sx+$screenW-$sr*2,$sy,               $sr*2, $sr*2, 270, 90)
    $spath.AddArc($sx+$screenW-$sr*2,$sy+$screenH-$sr*2,$sr*2, $sr*2,   0, 90)
    $spath.AddArc($sx,               $sy+$screenH-$sr*2,$sr*2, $sr*2,  90, 90)
    $spath.CloseFigure()

    $oldClip = $g.Clip
    $g.SetClip($spath)
    $dest = [System.Drawing.Rectangle]::new($sx, $sy, $screenW, $screenH)
    $g.DrawImage($bmp, $dest)
    $g.Clip = $oldClip

    # Notch overlay
    $notchBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb($alpha, 15, 8, 35))
    $g.FillRectangle($notchBrush, -18, -$hph2 + 2, 36, 14)

    # Home bar
    $g.FillRectangle($notchBrush, -22, $hph2 - 14, 44, 8)

    $g.Restore($state)
}

# ── Load real screenshots ─────────────────────────────────────────────
$base = 'c:\Users\USER\kigalimoto_app\deploy\playstore-screenshots'
$imgA = [System.Drawing.Bitmap]::new("$base\01-home-landing.png")
$imgB = [System.Drawing.Bitmap]::new("$base\05-book-map.png")
$imgC = [System.Drawing.Bitmap]::new("$base\04-home-logged-in.png")

# Draw order: back phones first, front phone last
# Left phone (slightly behind, tilted left)
Draw-Phone $imgA  740  330  310  190  -9
# Right phone (slightly behind, tilted right)
Draw-Phone $imgC  900  290  280  175   7
# Center phone (main, front, upright, tallest)
Draw-Phone $imgB  810  245  390  255   0

$imgA.Dispose(); $imgB.Dispose(); $imgC.Dispose()

# ── Save ───────────────────────────────────────────────────────────────
$g.Dispose()
$bgBrush.Dispose()

$out = 'c:\Users\USER\kigalimoto_app\deploy\playstore-graphics\feature-graphic-1024x500.png'
$canvas.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$canvas.Dispose()

$sz = [math]::Round((Get-Item $out).Length / 1024)
Write-Host "Saved: feature-graphic-1024x500.png  (${sz} KB)"

$verify = [System.Drawing.Bitmap]::new($out)
Write-Host "Dimensions: $($verify.Width) x $($verify.Height) px"
$verify.Dispose()
