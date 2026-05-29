$ErrorActionPreference = "Stop"

$serverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$publicUrlFile = Join-Path $serverDir ".public-url"
$logFile = Join-Path $serverDir "cloudflared.log"

function Find-Cloudflared {
  $command = Get-Command "cloudflared" -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }

  $candidates = @(
    "C:\Program Files (x86)\cloudflared\cloudflared.exe",
    "C:\Program Files\cloudflared\cloudflared.exe"
  )

  foreach ($candidate in $candidates) {
    if (Test-Path $candidate) {
      return $candidate
    }
  }

  return ""
}

$cloudflared = Find-Cloudflared

if (-not $cloudflared) {
  Write-Host "未找到 cloudflared，正在通过 winget 安装 Cloudflare 临时通道工具..."
  winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements
  $cloudflared = Find-Cloudflared
}

if (-not $cloudflared) {
  throw "cloudflared 安装后仍未找到，请重新打开终端后再运行 npm run tunnel。"
}

Remove-Item $publicUrlFile -ErrorAction SilentlyContinue
Remove-Item $logFile -ErrorAction SilentlyContinue

Write-Host "正在启动本地 3001 端口的公网临时通道..."
$process = Start-Process `
  -FilePath $cloudflared `
  -ArgumentList "tunnel", "--url", "http://localhost:3001", "--logfile", $logFile `
  -PassThru `
  -WindowStyle Hidden

$publicUrl = ""
for ($index = 0; $index -lt 45; $index += 1) {
  Start-Sleep -Seconds 1
  if (Test-Path $logFile) {
    $content = Get-Content $logFile -Raw
    $match = [regex]::Match($content, "https://[a-zA-Z0-9-]+\.trycloudflare\.com")
    if ($match.Success) {
      $publicUrl = $match.Value
      break
    }
  }
}

if (-not $publicUrl) {
  Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  throw "临时公网通道启动失败，请检查网络后重试。"
}

Set-Content -Path $publicUrlFile -Value $publicUrl -Encoding UTF8
Write-Host ""
Write-Host "Cloudflare 临时公网地址已启动：$publicUrl"
Write-Host "后端会用这个地址生成上传图片 URL。请保持这个窗口运行。"
Write-Host "停止时按 Ctrl+C。"

try {
  Wait-Process -Id $process.Id
} finally {
  Remove-Item $publicUrlFile -ErrorAction SilentlyContinue
}
