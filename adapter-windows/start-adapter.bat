@echo off
title Photobooth by Andra - digiCamControl Adapter (Port 5520)
cd /d "%~dp0"

echo ===================================================
echo  Photobooth by Andra - digiCamControl Adapter
echo  Control : http://127.0.0.1:5513
echo  MJPEG   : http://127.0.0.1:5514/live
echo  Adapter : http://127.0.0.1:5520
echo ===================================================
echo.

dotnet run -c Release
pause
