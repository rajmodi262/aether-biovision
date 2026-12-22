# AETHER-BIOVISION // 3D Parametric HMR Biomechanical Engine Launcher

Write-Host "=====================================================================" -ForegroundColor Cyan
Write-Host " AETHER-BIOVISION // 3D Parametric HMR Biomechanical Engine" -ForegroundColor Cyan
Write-Host "=====================================================================" -ForegroundColor Cyan

Write-Host "[1/2] Launching Python FastAPI WebSocket Engine on port 8000..." -ForegroundColor Green
Start-Process -FilePath "python" -ArgumentList "-m engine.server" -NoNewWindow

Start-Sleep -Seconds 2

Write-Host "[2/2] Launching Vite WebGL Frontend on port 5173..." -ForegroundColor Green
Start-Process -FilePath "npm" -ArgumentList "run dev --prefix frontend" -NoNewWindow

Write-Host "`nPlatform running! Open: http://localhost:5173" -ForegroundColor Yellow
