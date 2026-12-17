# Builds a standalone Portable .zip for Windows (bypasses MSI/NSIS installers on corporate laptops)
$ErrorActionPreference = "Stop"

Write-Host "Building WorkPulse release binary (no-bundle)..."
npm run tauri:portable

$exePath = "src-tauri\target\release\workpulse.exe"
if (-not (Test-Path $exePath)) {
    throw "Expected binary not found at $exePath"
}

$distDir = "dist-portable"
$stageDir = Join-Path $distDir "WorkPulse-Portable"
if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

Copy-Item $exePath (Join-Path $stageDir "WorkPulse.exe")

$zipPath = Join-Path $distDir "WorkPulse-Portable-win-x64.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path "$stageDir\*" -DestinationPath $zipPath

Write-Host "Portable package ready at: $zipPath"
