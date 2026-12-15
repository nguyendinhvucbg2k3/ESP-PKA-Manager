# Script cấu hình Windows Firewall chính thống cho Phenikaa Esports Club (PEC)
# Chạy bằng PowerShell với quyền Administrator (Run as Administrator) 1 lần duy nhất
# để cho phép máy chiếu LED, máy OBS và điện thoại Leader kết nối cổng 8080 qua Wi-Fi/LAN hội trường.

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "[!] Vui long chay file nay bang quyen Administrator (Chuot phai -> Run with PowerShell as Administrator)." -ForegroundColor Yellow
    exit 1
}

$ruleName = "PEC Esports Ops - LAN Broadcast & Check-in (TCP 8080)"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    Remove-NetFirewallRule -DisplayName $ruleName
}

New-NetFirewallRule `
    -DisplayName $ruleName `
    -Direction Inbound `
    -Protocol TCP `
    -LocalPort 8080 `
    -Action Allow `
    -Profile Private,Domain `
    -Description "Cho phep ket noi mang noi bo LAN/Wi-Fi toi may chu PEC Esports Ops (OBS, Man hinh LED, QR Check-in)." | Out-Null

Write-Host "[OK] Da mo cong TCP 8080 tren Windows Firewall (mang Private/LAN) cho Phenikaa Esports Club (PEC)!" -ForegroundColor Green
