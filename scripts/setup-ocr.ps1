# 安装 OCR 依赖：tesseract + 中文/英文语言包（Windows）
# 用法：powershell -ExecutionPolicy Bypass -File scripts/setup-ocr.ps1

$ErrorActionPreference = "Stop"

$exe = "C:\Program Files\Tesseract-OCR\tesseract.exe"
if (-not (Test-Path $exe)) {
    Write-Host "未检测到 tesseract，尝试用 winget 安装..."
    winget install --id UB-Mannheim.TesseractOCR -e --accept-package-agreements --accept-source-agreements
}

$dst = Join-Path $env:LOCALAPPDATA "datasheet-mcp\tessdata"
New-Item -ItemType Directory -Force $dst | Out-Null

$src = "C:\Program Files\Tesseract-OCR\tessdata"
foreach ($lang in @("eng", "osd")) {
    $f = Join-Path $src "$lang.traineddata"
    if (Test-Path $f) { Copy-Item $f $dst -Force }
}

$chi = Join-Path $dst "chi_sim.traineddata"
if (-not (Test-Path $chi)) {
    Write-Host "下载中文语言包..."
    Invoke-WebRequest -Uri "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/chi_sim.traineddata" -OutFile $chi
}

Write-Host "完成。语言包目录：$dst"
Get-ChildItem $dst | ForEach-Object { "  " + $_.Name + " " + [math]::Round($_.Length / 1MB, 2) + " MB" }
