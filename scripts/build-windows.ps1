# 무엇: 윈도우 PC에서 설치 파일(-setup.exe, .msi)을 만든다.
# 왜: MSI는 윈도우에서만 만들 수 있어 맥에서는 이 스크립트까지만 준비한다.
# 사용: powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1 -Server http://<맥 주소>:8000
param([string]$Server = "http://127.0.0.1:8000")
$ErrorActionPreference = "Stop"

foreach ($tool in "node", "npm", "cargo") {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool 이(가) 없어요. scripts\setup-windows.ps1 을 먼저 실행해 주세요."
    }
}
if ((node -v) -notlike "v26*") { throw "Node 26이 필요해요. 지금: $(node -v)" }

Set-Location (Join-Path $PSScriptRoot "..\frontend")
npm ci
if ($LASTEXITCODE -ne 0) { throw "npm ci 실패" }

# 화면과 업데이터가 맥 서버를 보게 한다.
$env:VITE_API_BASE_URL = $Server
$override = @{ plugins = @{ updater = @{ endpoints = @("$Server/updates/latest.json") } } }
$file = Join-Path $env:TEMP "hoverpaper-override.json"
[IO.File]::WriteAllText($file, ($override | ConvertTo-Json -Depth 5 -Compress))

npm run tauri build -- --config $file
if ($LASTEXITCODE -ne 0) { throw "빌드 실패" }
Write-Host "완료: frontend\src-tauri\target\release\bundle"
