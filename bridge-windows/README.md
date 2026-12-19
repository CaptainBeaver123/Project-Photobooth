# Photobooth by Andra — Canon EOS 7D Windows Local Camera Bridge

This local Windows service connects your **Canon EOS 7D** via USB using **Canon EDSDK** and exposes a secure local HTTP API + WebSocket stream to the **Photobooth by Andra** web app.

> **Important:** The Vercel-hosted frontend communicates with `http://127.0.0.1:5055` on the **same Windows PC** that is physically connected to the Canon EOS 7D via USB. Never expose this bridge to the public internet.

## 1. Prerequisites (Windows PC)

1. Install **.NET 8.0 SDK (x64)** from [dotnet.microsoft.com](https://dotnet.microsoft.com/download/dotnet/8.0).
2. Download **Canon EDSDK** (x64 Windows) from the Canon Developer Programme.
3. Copy `EDSDK.dll` and `EdsImage.dll` into:
   ```
   bridge-windows/libs/EDSDK.dll
   bridge-windows/libs/EdsImage.dll
   ```
4. **Close Canon EOS Utility** or any other software (Lightroom, OBS, DigiCamControl) that might lock the USB camera session.

## 2. Configuration (`appsettings.json`)

- `Port`: Default `5055` (`http://127.0.0.1:5055`).
- `AuthToken`: Shared secret token (`andra-local-bridge-token` by default). Must match the token configured in **Admin → DSLR Camera** in the web app.
- `AllowedOrigins`: Add your Vercel production URL (e.g., `https://your-app.vercel.app`) and `http://localhost:5173`.
- `TargetLiveViewFps`: Default `24` (adjust based on actual USB 2.0 EOS 7D performance).

## 3. Starting the Bridge

Double-click `start-bridge.bat` or run in PowerShell:

```powershell
cd bridge-windows
dotnet run --configuration Release
```

## 4. Physical Hot-Shoe Flash Checklist

1. Mount your external speedlight/strobe firmly onto the **Canon EOS 7D hot shoe** and lock the foot.
2. Set the EOS 7D to **Manual (`M`)** mode (recommended for photobooths: e.g. `1/160s`, `f/5.6`–`f/8`, `ISO 200`–`400`).
3. Ensure shutter speed is at or below the EOS 7D sync speed (**`1/250s`**).
4. Turn on the external flash and wait for its **Ready** indicator light.
5. In the web app, go to **Admin → DSLR Camera** and click **Test Shutter** to physically verify shutter release, hot-shoe flash firing, and full-res image transfer.
6. Set **Flash Recycle Delay** (e.g. `1500ms`) in Admin → DSLR Camera so Automatic Capture waits for the flash capacitor to recharge between shots.

## 5. Firewall & Mixed Content Notes

- The bridge binds strictly to `127.0.0.1` (loopback). Windows Firewall normally allows loopback traffic without prompts.
- Modern browsers (Chrome/Edge) treat `http://127.0.0.1` and `http://localhost` as **secure loopback contexts** even from an `https://` Vercel site. If a browser blocks local requests from HTTPS, enable *Allow invalid certificates / insecure localhost* or run the frontend locally on `http://localhost:5173`.

## 6. Troubleshooting

- **`EdsInitializeSDK failed` / `DllNotFoundException`**: Verify `libs\EDSDK.dll` and `libs\EdsImage.dll` are x64 and present in `bridge-windows\libs\`.
- **`No Canon DSLR detected`**: Check USB cable, turn EOS 7D power ON, disable auto-power-off in camera menu, and close Canon EOS Utility in the system tray.
- **`0x00000081 (DEVICE_BUSY)`**: Camera is still focusing or flash is recycling. Switch lens to **MF** (Manual Focus) after pre-focusing, or increase Flash Recycle Delay.
