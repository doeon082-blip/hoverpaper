# 무엇: 윈도우에서 빠진 빌드 도구를 보여 주고, y를 누른 것만 winget으로 설치한다.
# 왜: 윈도우 설치 파일(exe·msi)은 윈도우에서만 만들 수 있다.
# 사용: powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1 [-DryRun]
param([switch]$DryRun)
$ErrorActionPreference = "Stop"

$items = @(
  @{ Name = "Node.js 26"; Test = { (Get-Command node -ErrorAction SilentlyContinue) -and ((node -v) -like "v26*") }; Id = "OpenJS.NodeJS.LTS"; Size = "200MB" },
  @{ Name = "Rust (rustup)"; Test = { Get-Command cargo -ErrorAction SilentlyContinue }; Id = "Rustlang.Rustup"; Size = "1.5GB" },
  @{ Name = "Visual Studio C++ 빌드 도구"; Test = { Test-Path "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" }; Id = "Microsoft.VisualStudio.2022.BuildTools"; Size = "3GB" }
)

foreach ($item in $items) {
  if (& $item.Test) { Write-Host "있음: $($item.Name)"; continue }
  Write-Host "없음: $($item.Name) (약 $($item.Size)) -> winget install --id $($item.Id)"
  if ($DryRun) { continue }
  $answer = Read-Host "  지금 설치할까요? [y/N]"
  if ($answer -eq "y") { winget install --id $item.Id -e }
}
if ($DryRun) { Write-Host "(-DryRun: 아무것도 설치하지 않았어요)" }
