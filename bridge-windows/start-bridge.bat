@echo off
title Photobooth by Andra - Canon EOS 7D Local Bridge
echo ===================================================
echo  Photobooth by Andra - Canon EOS 7D Camera Bridge
echo ===================================================
echo.
if not exist "libs\EDSDK.dll" (
  echo [WARNING] libs\EDSDK.dll not found!
  echo Please copy EDSDK.dll and EdsImage.dll from Canon EDSDK into bridge-windows\libs\
  echo.
)
dotnet run --configuration Release
pause
