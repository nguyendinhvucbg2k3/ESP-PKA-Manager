# Script chạy Phần mềm Máy tính PHENIKAA ESPORTS CLUB (PEC) (Rust + Tauri v2)
# Đồng bộ mã nguồn sang ổ NTFS cục bộ để biên dịch Rust & node_modules siêu nhanh (tránh lỗi ổ G:)
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalCache = "$env:LOCALAPPDATA\pec-esports-desktop"
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"

Write-Host ">> Dong bo ma nguon sang o NTFS cuc bo: $LocalCache" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $LocalCache | Out-Null
robocopy $SourceDir $LocalCache /MIR /XD node_modules target dist .git /NFL /NDL /NJH /NJS | Out-Null

Set-Location $LocalCache
if (-not (Test-Path "node_modules")) {
    npm.cmd install --no-audit --no-fund
}

Write-Host ">> Build Frontend (Vite)..." -ForegroundColor Yellow
npm.cmd run build

Write-Host ">> Khoi chay PHENIKAA ESPORTS CLUB (PEC) Desktop (Rust Tauri v2)..." -ForegroundColor Green
cargo +stable-x86_64-pc-windows-msvc run --manifest-path src-tauri/Cargo.toml --bin pec-esports-desktop
