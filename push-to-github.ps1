# Script 1-Click đẩy dự án Phenikaa Esports Club (PEC) lên GitHub
param(
    [Parameter(Mandatory=$true)]
    [string]$RepoUrl
)

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[!] May chua cai Git. Hay cai bang lenh: winget install Git.Git" -ForegroundColor Yellow
    exit 1
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

if (-not (Test-Path ".git")) {
    git init
    git branch -M main
}

git add .
git commit -m "Release v3.0.0: Phenikaa Esports Club (PEC) Esports Ops (Rust Desktop)"
git remote remove origin 2>$null
git remote add origin $RepoUrl
git push -u origin main

Write-Host "[OK] Da day toan bo ma nguon + Tai lieu + Bo cai dat PEC Esports Ops len GitHub!" -ForegroundColor Green
