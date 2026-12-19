# Photobooth by Andra

A modern, browser-based photobooth web application built with **React**, **TypeScript**, **Tailwind CSS**, **HTML5 Canvas**, **WebRTC MediaDevices**, and **Supabase** (with automatic local/offline fallback).

## Features

- **Welcome Screen**: Clean, single-viewport landing experience.
- **Camera Setup (`/booth`)**: Built-in & external USB webcam detection, live preview, mirror toggle, hot-swap device switching, and progressive resolution fallbacks.
- **Template Gallery (`/booth/templates`)**: Data-driven layouts across 7 categories (Classic 3- & 4-Photo Strips, Pastel 2×2 Grid, Horizontal 3-Frame, Minimal White Frame, Wedding, Birthday, Corporate, Campus).
- **Capture Experience (`/booth/capture`)**: Configurable 3s / 5s / 10s countdown, synthesized Web Audio beep & shutter sounds with mute toggle, auto-sequence or manual capture, and per-slot or full-session retakes.
- **Canvas Composition & Editing (`/booth/preview`)**: High-resolution HTML Canvas rendering, background color customization, decorative elements, short captions, PNG/JPEG export, and QR code sharing.
- **Mobile Sharing (`/share/:token`)**: Responsive smartphone download page.
- **Admin Dashboard (`/admin`)**: Event management, template toggling & metadata editing, photo gallery filtering/sorting, and application settings.

## Local Development

```bash
npm install
npm run dev
```

## Supabase Setup (Optional for Local, Required for Cloud QR Sharing)

1. Create a Supabase project.
2. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor.
3. Copy `.env.example` to `.env` and fill in your credentials:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
4. Create an admin user in **Supabase Authentication → Users** to sign in at `/admin`.

> When Supabase is not configured, the app runs in **Local / Offline Mode** using IndexedDB & `localStorage` (default Admin PIN: `2026`, changeable in `/admin/settings`).

## Vercel Deployment

The repository includes `vercel.json` for SPA client-side routing. Connect the repository to Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables, and deploy with:

- Build Command: `npm run build`
- Output Directory: `dist`
