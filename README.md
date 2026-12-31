# Recap ’26 — Interactive 2026 Photo Year in Review

Turn your 2026 photos into an interactive tap-through story, discover your 2026 camera-roll personality, and download ready-to-share **9:16 Story Cards** and **1:1 Post Cards** — right in your browser.

**Live App:** https://recap-2026-876288626566.asia-southeast1.run.app

## Features

- **Zero-Setup Photo Import:** Tap to select from your phone or laptop, drag & drop a **Google Photos `.zip` or Google Takeout archive** directly (unpacked right in your browser—no unzipping or OAuth setup needed!), or paste images with `Ctrl+V / Cmd+V`.
- **1-Click Interactive Sample Mode:** Try the full experience immediately with generated 2026 sample frames—no account or upload required to preview.
- **Automatic EXIF & Takeout Metadata:** Extracts capture dates and camera models client-side using `exifr` + `fflate` (including Google Takeout `.json` date/caption sidecars), grouping chapters by month and season.
- **2026 Vibes, Emoji Tags & Personality Archetype:** Switch between vibes (*Core Memories*, *Main Character*, *Chaos & Coffee*, *Locked In*), tag favorite moments (`🔥 Core`, `🎓 Campus`, `✈️ Trip`, `😂 Chaos`, `❤️ Squad`), and unlock a dynamic 2026 archetype card.
- **Tap & Swipe Story Mode:** Full-screen story deck with live animated progress bars, mobile touch swipe, tap-left/tap-right navigation, and 4 editorial color themes.
- **Dual-Format Poster Export:** Client-side HTML5 Canvas renderer exports crisp **1080×1920 (9:16)** Instagram/WhatsApp Story cards and **1200×1200 (1:1)** LinkedIn/feed cards.
- **Private Cloud Archive:** Optional Google Sign-In to save and reopen curated 2026 recaps with strict owner-only Firestore security rules.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, `exifr`, `fflate`, `lucide-react`
- **Backend:** Express (`server.js`) serving the built SPA and optional Google Photos Picker API proxy endpoints
- **Auth & Persistence:** Firebase Auth (Google Sign-In) & Cloud Firestore Enterprise with owner-scoped security rules (`firestore.rules`)
- **Hosting:** Google Cloud Run

## Local Development

```bash
npm install
npm run dev
```

For production build & start:

```bash
npm run build
npm start
```

### Optional: Direct Google Photos Picker API (Self-Hosted)

Google Photos `.zip` import works out of the box with zero configuration. If you also want to enable the optional direct Picker API button on your own deployment:

1. Enable `photospicker.googleapis.com` in your Google Cloud project.
2. Create an OAuth 2.0 Web Client ID with your app origin under **Authorized JavaScript Origins**.
3. Set `GOOGLE_CLIENT_ID` on your server environment—the 1-click Picker button will appear automatically.
