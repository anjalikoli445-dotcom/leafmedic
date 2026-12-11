Write-Host "Starting LeafMedic Full-Stack Application..." -ForegroundColor Green

$backendJob = Start-Process -FilePath "backend\.venv\Scripts\python.exe" `
  -ArgumentList "-m", "uvicorn", "app.main:app", "--app-dir", "backend", "--host", "127.0.0.1", "--port", "8000", "--reload" `
  -PassThru

Write-Host "FastAPI backend running on http://127.0.0.1:8000 (PID: $($backendJob.Id))" -ForegroundColor Cyan
Write-Host "Starting Vite React frontend on http://localhost:5173 ..." -ForegroundColor Cyan

try {
  npm run dev
} finally {
  if ($backendJob -and !$backendJob.HasExited) {
    Stop-Process -Id $backendJob.Id -Force
  }
}
