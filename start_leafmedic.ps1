$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

$pythonExe = Join-Path $PSScriptRoot "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
  Write-Host "Missing backend virtual environment at $pythonExe" -ForegroundColor Red
  exit 1
}

Write-Host "Starting LeafMedic Full-Stack Application..." -ForegroundColor Green

$backendJob = Start-Process -FilePath $pythonExe `
  -ArgumentList @("-m", "uvicorn", "app.main:app", "--app-dir", "backend", "--host", "127.0.0.1", "--port", "8000") `
  -WorkingDirectory $PSScriptRoot `
  -PassThru

Write-Host "FastAPI backend started on http://127.0.0.1:8000 (PID: $($backendJob.Id))" -ForegroundColor Cyan
Write-Host "Starting Vite React frontend on http://localhost:5173 ..." -ForegroundColor Cyan

try {
  npm run dev
} finally {
  if ($backendJob -and -not $backendJob.HasExited) {
    Stop-Process -Id $backendJob.Id -Force
  }
}
