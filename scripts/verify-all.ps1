# End-to-end verification script for RESORA (Java + Python + Frontend)
$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

. "$PSScriptRoot\dev-env.ps1"

Write-Host "`n=== 1. Java Engine: mvn test & package ===" -ForegroundColor Cyan
Push-Location "$RepoRoot\resora-engine"
& mvn test
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
& mvn package -DskipTests
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

Write-Host "`n=== 2. Python Backend: pytest ===" -ForegroundColor Cyan
Push-Location "$RepoRoot\resora-backend"
& python -m pytest -v
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

Write-Host "`n=== 3. Frontend: oxlint & build ===" -ForegroundColor Cyan
Push-Location "$RepoRoot\resora-frontend"
& npm.cmd run lint
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

Write-Host "`nALL RESORA VERIFICATION CHECKS PASSED." -ForegroundColor Green
