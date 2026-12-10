# Export Expo web → flat public/genda-app.js + refresh UPLOAD-INTO-Genda-app.zip
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $root 'frontend\package.json'))) {
  $root = 'c:\Users\USER\kigalimoto_app'
}
$frontend = Join-Path $root 'frontend'
$backend = Join-Path $root 'backend'
$staging = Join-Path $root 'deploy\UPLOAD-INTO-Genda-app'
$zipPath = Join-Path $root 'deploy\UPLOAD-INTO-Genda-app.zip'
$dist = Join-Path $frontend 'dist'
$ver = '1.5.35'
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$bust = "$ver-$stamp"

Write-Output "=== 1) expo export --platform web ($ver) ==="
Push-Location $frontend
$env:EXPO_PUBLIC_API_URL = 'https://api.gnitafrica.com'
$env:EXPO_PUBLIC_SOCKET_URL = 'https://api.gnitafrica.com'

node .\node_modules\expo\bin\cli export --platform web
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'expo export failed' }
Pop-Location
if (-not (Test-Path $dist)) { throw 'dist missing after export' }

Write-Output '=== 2) Flat staging for Genda-app ==='
if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
New-Item -ItemType Directory -Path "$staging\src" | Out-Null
New-Item -ItemType Directory -Path "$staging\public\fonts" | Out-Null
New-Item -ItemType Directory -Path "$staging\public\images" | Out-Null
New-Item -ItemType Directory -Path "$staging\public\assets" | Out-Null
New-Item -ItemType Directory -Path "$staging\public\brand" | Out-Null
New-Item -ItemType Directory -Path "$staging\public\css" | Out-Null

Copy-Item "$backend\app.js" "$staging\app.js" -Force
Copy-Item "$backend\package.json" "$staging\package.json" -Force
if (Test-Path "$backend\package-lock.json") {
  Copy-Item "$backend\package-lock.json" "$staging\package-lock.json" -Force
}
robocopy "$backend\src" "$staging\src" /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null

$js = Get-ChildItem "$dist\_expo\static\js\web\*.js" | Select-Object -First 1
if (-not $js) { throw 'No web JS bundle in dist' }
Copy-Item $js.FullName "$staging\public\genda-app.js" -Force
Write-Output "bundle=$($js.Name) size=$($js.Length)"

Get-ChildItem "$dist\_expo\static\css\*.css" -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item $_.FullName "$staging\public\css\$($_.Name)" -Force
}

$cssLinks = ''
Get-ChildItem "$staging\public\css\*.css" -ErrorAction SilentlyContinue | ForEach-Object {
  $cssLinks += "<link rel=`"stylesheet`" href=`"/css/$($_.Name)`" />`n    "
}

$index = @"
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
    <title>GENDA</title>
    <meta name="theme-color" content="#061A45" />
    <meta name="description" content="GENDA — Safe. Fast. Nearby. Book verified moto rides across Rwanda with live GPS tracking." />
    <meta name="genda-build" content="$ver-web-$stamp" />
    <style id="expo-reset">
      html, body { height: 100%; }
      body { overflow: hidden; margin: 0; }
      #root { display: flex; height: 100%; flex: 1; }
    </style>
    $cssLinks
    <link rel="icon" href="/favicon.ico" />
    <script>
      (function(){
        var bad=/maps\\.googleapis\\.com|maps\\.gstatic\\.com|maps\\.google\\.com/i;
        var ap=/Node\\.prototype\\.appendChild/;
        var orig=Node.prototype.appendChild;
        Node.prototype.appendChild=function(n){
          try{ if(n&&n.tagName==='SCRIPT'&&bad.test(n.src||'')) return n; }catch(e){}
          return orig.call(this,n);
        };
        document.addEventListener('DOMContentLoaded',function(){
          document.querySelectorAll('div,span,p,a').forEach(function(el){
            var t=String(el.textContent||'');
            if(/api\\s*key\\s*required|google\\s+maps\\s+javascript/i.test(t)&&t.length<400){ el.style.display='none'; el.textContent=''; }
          });
        });
      })();
    </script>
  </head>
  <body>
    <noscript>You need to enable JavaScript to run this app.</noscript>
    <div id="root"></div>
    <script src="/genda-app.js?v=$bust" defer></script>
  </body>
</html>
"@
Set-Content "$staging\public\index.html" -Value $index -Encoding UTF8

Copy-Item "$dist\favicon.ico" "$staging\public\favicon.ico" -Force -ErrorAction SilentlyContinue
Copy-Item "$dist\metadata.json" "$staging\public\metadata.json" -Force -ErrorAction SilentlyContinue

Get-ChildItem $dist -Recurse -Include *.ttf,*.otf,*.woff,*.woff2 -File -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item $_.FullName "$staging\public\fonts\$($_.Name)" -Force
}
Get-ChildItem $dist -Recurse -Include *.png,*.jpg,*.jpeg,*.webp,*.gif,*.svg -File -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item $_.FullName "$staging\public\images\$($_.Name)" -Force
}
if (Test-Path "$backend\public\brand") {
  robocopy "$backend\public\brand" "$staging\public\brand" /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
}
if (Test-Path "$backend\public\qr.html") { Copy-Item "$backend\public\qr.html" "$staging\public\qr.html" -Force }
if (Test-Path "$backend\public\.htaccess") { Copy-Item "$backend\public\.htaccess" "$staging\public\.htaccess" -Force }
elseif (Test-Path (Join-Path $root 'deploy\web-htaccess.txt')) {
  Copy-Item (Join-Path $root 'deploy\web-htaccess.txt') "$staging\public\.htaccess" -Force
}

@'
========================================================
UPLOAD THIS INTO cPanel folder:  Genda-app
========================================================

Your Node.js app settings (keep as-is):
- Application root: Genda-app
- Application URL: https://api.gnitafrica.com/
- Application startup file: src/server.js  (or app.js — both OK)
- Then: Run NPM Install → Restart

IMPORTANT
Extract the ZIP contents DIRECTLY into Genda-app
(so you replace Genda-app/public and Genda-app/src).
Do NOT leave a nested subfolder.

After upload, hard-refresh the site (Ctrl+Shift+R).
Health should show version $ver and index should load
genda-app.js?v=$bust
========================================================
'@ | Set-Content "$staging\UPLOAD-README.txt" -Encoding UTF8

# Also sync backend/public flat copies used locally
if (Test-Path "$backend\public") {
  Copy-Item "$staging\public\genda-app.js" "$backend\public\genda-app.js" -Force -ErrorAction SilentlyContinue
  Copy-Item "$staging\public\index.html" "$backend\public\index.html" -Force -ErrorAction SilentlyContinue
}

Write-Output '=== 3) Zip (flat, no nested folder) ==='
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Push-Location $staging
Compress-Archive -Path * -DestinationPath $zipPath -Force
Pop-Location

Write-Output "OK zip=$zipPath size=$((Get-Item $zipPath).Length)"
Write-Output "OK public/genda-app.js size=$((Get-Item "$staging\public\genda-app.js").Length)"
Write-Output "OK index genda-build=$ver-web-$stamp"
