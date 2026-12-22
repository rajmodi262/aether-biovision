@echo off
echo =====================================================================
echo  AETHER-BIOVISION // 3D Parametric HMR Biomechanical Engine
echo =====================================================================

echo [1/2] Starting Python FastAPI WebSocket Engine on port 8000...
start "Aether Biomech Python Engine" cmd /k "python -m engine.server"

timeout /t 2 /nobreak >nul

echo [2/2] Starting Vite Frontend HUD on port 5173...
cd frontend
start "Aether Biomech WebGL HUD" cmd /k "npm run dev"

echo.
echo =====================================================================
echo  Platform active! Open browser at: http://localhost:5173
echo =====================================================================
