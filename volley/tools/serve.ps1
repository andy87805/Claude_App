# 青空排球 本機伺服器：只聽 localhost，提供 volley 資料夾裡的檔案，並自動打開瀏覽器。
# 由「開始遊戲.cmd」呼叫；關掉這個視窗就會停止。
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png'
  '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'; '.svg' = 'image/svg+xml'
  '.glb' = 'model/gltf-binary'; '.vrm' = 'model/gltf-binary'; '.fbx' = 'application/octet-stream'
  '.wasm' = 'application/wasm'; '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'
  '.txt' = 'text/plain; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'
}

$listener = $null
$port = 0
foreach ($p in 8765..8770) {
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$p/")
    $l.Start()
    $listener = $l; $port = $p; break
  } catch { }
}
if (-not $listener) { Write-Host '找不到可用的埠（8765~8770 都被佔用）。'; Read-Host '按 Enter 結束'; exit 1 }

$url = "http://localhost:$port/"
Write-Host "青空排球已啟動：$url"
Write-Host '玩完把這個視窗關掉即可。'
# 用獨立視窗開，並強制使用獨立顯示卡（主螢幕接在內建顯示卡時，瀏覽器預設會用內建的，畫面會很卡）
$browser = foreach ($n in 'msedge.exe', 'chrome.exe') { foreach ($h in 'HKCU:', 'HKLM:') { (Get-ItemProperty "$h\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$n" -ErrorAction SilentlyContinue).'(default)' } }
$browser = $browser | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
try {
  if ($browser) { Start-Process $browser "--app=$url --user-data-dir=`"$env:LOCALAPPDATA\AozoraVolley`" --force_high_performance_gpu --start-maximized --no-first-run --no-default-browser-check --disable-background-mode" }
  else { Start-Process $url }
} catch { Write-Host '請自行用瀏覽器打開上面的網址。' }

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [System.Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    if ($rel.Contains('..')) { $res.StatusCode = 403; $res.Close(); continue }
    $file = Join-Path $root ($rel -replace '/', [System.IO.Path]::DirectorySeparatorChar)
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { $res.StatusCode = 404; $res.Close(); continue }
    $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
    $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
    $res.Headers.Add('Cache-Control', 'no-cache')
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
    $res.Close()
  } catch {
    try { $res.StatusCode = 500; $res.Close() } catch { }
  }
}
