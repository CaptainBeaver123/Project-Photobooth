# Photobooth by Andra — Local digiCamControl Adapter (Windows)

This adapter connects your **Vercel-hosted Photobooth by Andra** web app to **digiCamControl** running on your Windows PC with your **Canon EOS 7D**.

## Architecture

```text
Canon EOS 7D (USB)
  ↓
digiCamControl (Web Server: 5513, MJPEG Live View: 5514/live)
  ↓
Local Photobooth Adapter (http://127.0.0.1:5520 + ws://127.0.0.1:5520/ws)
  ↓
Photobooth by Andra (Vercel HTTPS)
```

## Setup & Startup

1. Open **digiCamControl** on Windows with your **Canon EOS 7D** connected via USB.
2. Enable digiCamControl **Web Server** (`File → Settings → Webserver`):
   - Control endpoint: `http://127.0.0.1:5513`
   - MJPEG Live View: `http://127.0.0.1:5514/live`
3. Open **Live View** inside digiCamControl so port `5514/live` is streaming.
4. Double-click `start-adapter.bat` inside `adapter-windows/`.
5. Keep the terminal window open during your event.

## API Contract (Port 5520)

All endpoints require `X-Adapter-Token: andra-local-adapter-token` (or `?token=...` on `/ws`).

- `GET /health` — Adapter health, uptime, and digiCamControl reachability (`5513` & `5514`).
- `GET /camera/status` — Current camera state, `liveViewActive`, `measuredFps`, and `framesRelayed`.
- `GET /camera/liveview` — MJPEG stream relay (`?format=jpeg` for latest single JPEG frame).
- `POST /camera/liveview/start` — Ensures digiCamControl Live View is active.
- `POST /camera/capture` — Triggers physical shutter via digiCamControl (`5513`) and saves the full-res DSLR photo.
- `GET /camera/capture/{captureId}/image` — Downloads the captured full-res JPEG.
- `WS /ws?token=...` — Streams binary JPEG Live View frames + JSON `camera.status` / `liveview.*` events.
