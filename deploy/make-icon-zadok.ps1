Add-Type -Assembly System.Drawing

$src  = 'C:\Users\USER\.cursor\projects\c-Users-USER-kigalimoto-app/assets/c__Users_USER_AppData_Roaming_Cursor_User_workspaceStorage_7eda88fd3a6c971fd3422386a9f2c0e7_images_zadok-logo-0024f8d1-5242-4f80-9c51-54ce241c7b00.png'
$dest = 'c:\Users\USER\kigalimoto_app\deploy\playstore-final\app-icon-512x512.png'

$orig = [System.Drawing.Bitmap]::new($src)
Write-Host "Source: $($orig.Width) x $($orig.Height) px"

$icon = [System.Drawing.Bitmap]::new(512, 512)
$g    = [System.Drawing.Graphics]::FromImage($icon)
$g.InterpolationMode  = 'HighQualityBicubic'
$g.SmoothingMode      = 'AntiAlias'
$g.PixelOffsetMode    = 'HighQuality'
# White background (in case logo has transparency)
$g.Clear([System.Drawing.Color]::White)
$g.DrawImage($orig, 0, 0, 512, 512)
$g.Dispose()

$icon.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
$icon.Dispose()
$orig.Dispose()

$sizeKb = [math]::Round((Get-Item $dest).Length / 1024)
Write-Host "Saved: app-icon-512x512.png  ($sizeKb KB)"

# Verify
$v = [System.Drawing.Bitmap]::new($dest)
Write-Host "Size:  $($v.Width) x $($v.Height) px"
$v.Dispose()
