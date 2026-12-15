# One command to try the app on made-up data: .\run.ps1
# Real data: put the Olist CSVs in data\raw first, then run .\run.ps1 -Real
param([switch]$Real)
$ErrorActionPreference = "Stop"
if (-not (Test-Path .venv)) { python -m venv .venv }
& .venv\Scripts\python.exe -m pip install -q -e ".[dev]"
if (-not (Test-Path src\copilot\static\index.html)) {
    Push-Location web; npm install --no-audit --no-fund; npm run build; Pop-Location
}
if ($Real) { & .venv\Scripts\python.exe -m copilot.pipeline } else {
    & .venv\Scripts\python.exe scripts\make_sample_data.py
    & .venv\Scripts\python.exe -m copilot.pipeline --raw data\sample
}
if (-not $env:COPILOT_SECRET) { $env:COPILOT_SECRET = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N") }
if (-not (Test-Path data\users.db) -and -not $env:COPILOT_ADMIN_PASSWORD) {
    Write-Host "Create the first admin account:"
    $env:COPILOT_ADMIN_USER = Read-Host "Username"
    $secure = Read-Host "Password (8+ characters)" -AsSecureString
    $env:COPILOT_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
Write-Host "Open http://127.0.0.1:8000"
& .venv\Scripts\python.exe -m uvicorn copilot.api:app --port 8000
