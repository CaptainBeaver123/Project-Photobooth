# Canon EOS 7D Native Camera Service (Canon EDSDK)

This service provides **direct USB control** of the **Canon EOS 7D (first generation)** using the official **Canon EDSDK**, managed directly by the Electron Main Process over stdin/stdout IPC (no HTTP ports, no digiCamControl, no MJPEG server).

## Setup Requirements

1. **Install .NET 8 SDK / Runtime (Windows)** matching the architecture of your `EDSDK.dll` (`x64` by default).
2. Obtain the official **Canon EDSDK** from the **Canon Developer Programme** (`developers.canon.com`).
3. Copy the two Canon SDK DLLs into `native/canon-camera-service/lib/`:
   ```text
   native/canon-camera-service/
     └── lib/
         ├── EDSDK.dll
         └── EdsImage.dll
   ```
   > If your Canon EDSDK package only includes **32-bit (`x86`)** DLLs, change `<PlatformTarget>x64</PlatformTarget>` to `<PlatformTarget>x86</PlatformTarget>` in `PhotoboothAndra.CanonService.csproj` to avoid `0x8007000B`.

## Canon EOS 7D Camera Settings

1. Close **Canon EOS Utility** or any other app using the USB camera.
2. Set the mode dial to `M`, `Av`, `Tv`, or `P`.
3. In the camera menu: **Shooting tab 4 → `Live View shoot.` → `Enable`** (prevents `0x0000A102`).
4. Set **Auto Power Off** to **`Disable`**.
5. Mount your **Godox external flash** on the hot-shoe and turn it on.

## Build Command

```powershell
cd native/canon-camera-service
dotnet build -c Release
```

Electron Main Process automatically spawns `PhotoboothAndra.CanonService.exe` (or `dotnet run -c Release` in dev) when the desktop app starts.

## Licensing Notice

Canon EDSDK binaries (`EDSDK.dll`, `EdsImage.dll`) are **not** included in this repository. Follow Canon's SDK license terms when distributing builds.
