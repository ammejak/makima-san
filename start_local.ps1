param(
  [int]$Port = 8000,
  [switch]$NoBrowser
)

$Root = $PSScriptRoot
$Prefix = "http://127.0.0.1:$Port/"

$MimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.wasm' = 'application/wasm'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.svg'  = 'image/svg+xml'
  '.psd'  = 'application/octet-stream'
  '.data' = 'application/octet-stream'
  '.binarypb' = 'application/octet-stream'
  '.ico'  = 'image/x-icon'
  '.md'   = 'text/markdown; charset=utf-8'
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Makima Companion running locally at http://127.0.0.1:$Port/?companion=1" -ForegroundColor Cyan
Write-Host "Serving directory: $Root" -ForegroundColor DarkGray
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

if (-not $NoBrowser) {
  Start-Process "http://127.0.0.1:$Port/?companion=1"
}

try {
  while ($Listener.IsListening) {
    $Ctx = $Listener.GetContext()
    $Req = $Ctx.Request
    $Res = $Ctx.Response
    try {
      $RelPath = [System.Uri]::UnescapeDataString($Req.Url.AbsolutePath.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = 'index.html' }
      $RelPath = $RelPath -replace '/', '\'
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelPath))

      if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $FullPath -PathType Leaf)) {
        $Res.StatusCode = 404
        $Buf = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $RelPath")
        $Res.OutputStream.Write($Buf, 0, $Buf.Length)
      } else {
        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
        $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
        $Res.Headers.Add('Cache-Control', 'no-cache')
        $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
        $Res.ContentLength64 = $Bytes.Length
        $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      }
    } catch {
      try { $Res.StatusCode = 500 } catch {}
    } finally {
      try { $Res.OutputStream.Close() } catch {}
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
