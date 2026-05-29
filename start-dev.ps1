$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = "C:\Program Files\nodejs\node.exe"

if (-not (Test-Path $node)) {
  throw "没有找到 Node.js：$node。请先安装 Node.js。"
}

$serverDir = Join-Path $root "server"
$clientDir = Join-Path $root "client"

Write-Host "正在启动后端：http://localhost:3001"
Start-Process `
  -FilePath $node `
  -ArgumentList "--watch", ".\index.js" `
  -WorkingDirectory $serverDir `
  -WindowStyle Hidden

Write-Host "正在启动前端：http://localhost:5173"
Start-Process `
  -FilePath $node `
  -ArgumentList ".\node_modules\vite\bin\vite.js", "--host", "0.0.0.0" `
  -WorkingDirectory $clientDir `
  -WindowStyle Hidden

Write-Host ""
Write-Host "已启动。请打开 http://localhost:5173"
Write-Host "如果要使用本地上传分析，请另外运行："
Write-Host "  powershell -ExecutionPolicy Bypass -File .\server\start-tunnel.ps1"
