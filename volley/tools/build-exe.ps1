# 把遊戲包成一個 AozoraVolley.exe（只用 Windows 內建的編譯器，不必安裝任何東西）
#   powershell -ExecutionPolicy Bypass -File tools\build-exe.ps1
param([string]$Out = '')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Out) { $Out = Join-Path $root 'AozoraVolley.exe' }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem, System.Drawing
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("aozora-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
  # 遊戲檔案
  $zipPath = Join-Path $tmp 'game.zip'
  $zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
  foreach ($part in 'index.html', 'src', 'vendor', 'assets\models', 'assets\textures') {
    foreach ($f in Get-ChildItem -LiteralPath (Join-Path $root $part) -Recurse -File) {
      $name = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $name)
    }
  }
  $zip.Dispose()
  # 圖示：藍黃排球
  $bmp = New-Object System.Drawing.Bitmap 256, 256
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.SmoothingMode = 'AntiAlias'
  $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#1b3ad6'))), 12, 12, 232, 232)
  $clip = New-Object System.Drawing.Drawing2D.GraphicsPath; $clip.AddEllipse(12, 12, 232, 232); $g.SetClip($clip)
  $yellow = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#ffe94a')), 46
  $g.DrawArc($yellow, -130, 40, 260, 260, 250, 110); $g.DrawArc($yellow, 120, -90, 260, 260, 90, 100); $g.DrawArc($yellow, 60, 150, 260, 260, 180, 110)
  $g.ResetClip()
  $g.DrawEllipse((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(16, 16, 24)), 14), 12, 12, 232, 232); $g.Dispose()
  $png = New-Object System.IO.MemoryStream; $bmp.Save($png, 'Png'); $data = $png.ToArray()
  $ico = Join-Path $tmp 'ball.ico'
  $w = New-Object System.IO.BinaryWriter ([System.IO.File]::Create($ico))
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$data.Length); $w.Write([uint32]22); $w.Write($data); $w.Close()

  $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  & $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$Out" "/win32icon:$ico" "/resource:$zipPath,game.zip" /r:System.Windows.Forms.dll /r:System.IO.Compression.dll (Join-Path $PSScriptRoot 'launcher.cs')
  if ($LASTEXITCODE) { throw "編譯失敗（$LASTEXITCODE）" }
  Write-Host ("完成：{0}（{1:N1} MB）" -f $Out, ((Get-Item -LiteralPath $Out).Length / 1MB))
} finally {
  foreach ($f in 'game.zip', 'ball.ico') { Remove-Item -LiteralPath (Join-Path $tmp $f) -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
}
