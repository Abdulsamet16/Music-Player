# 🎵 Browser Music Player

A sleek, Spotify-inspired dark-theme music player that runs entirely in your browser. Add your own MP3 files and they'll be saved locally using IndexedDB — so your playlist persists even after closing the tab. No server, no account, no uploads to the cloud.

## Live Demo >> [tracksflow.netlify.app](https://tracksflow.netlify.app/)

## Features

- **Persistent playlist** — songs are stored in IndexedDB and survive page refreshes
- **Play / Pause / Next / Previous** controls
- **Progress bar** with click-to-seek and drag support
- **Volume control** with mute toggle
- **Per-track delete** — hover a song to reveal the remove button
- **Clear all** — wipe the entire playlist with one click
- **Drag & drop** — drop MP3 files directly onto the page
- **Keyboard shortcuts** — Space to play/pause, Alt+→/← for next/previous
- Fully responsive — works on mobile too

## Getting Started

### Option 1 — Open locally

Just download `index.html` and open it in any modern browser (Chrome, Firefox, Edge). No build step, no dependencies.

### Option 2 — Deploy to Netlify

1. Rename the file to `index.html`
2. Go to [netlify.com/drop](https://netlify.com/drop)
3. Drag and drop the file onto the page
4. Your app is live at a `*.netlify.app` URL instantly

## How It Works

```
Add MP3  →  Read as ArrayBuffer  →  Save to IndexedDB
Open page  →  Read from IndexedDB  →  Generate Blob URL  →  Play
```

MP3 files are stored as raw binary data (`ArrayBuffer`) inside the browser's IndexedDB. On every page load they are read back and a fresh `blob:` URL is generated for the audio element. This means:

- Your music never leaves your device
- Each visitor to the deployed site has their own private, empty library
- Clearing browser data will erase the saved songs

## Storage Limit

IndexedDB limits vary by browser — typically 50 MB to several GB depending on available disk space. The browser may prompt for additional storage permission on large collections.

## Tech Stack

| Layer | Technology |
|---|---|
| Markup | HTML5 |
| Styling | CSS3 (custom properties, Grid, Flexbox) |
| Logic | Vanilla JavaScript (ES2020) |
| Storage | IndexedDB (binary, persistent) |
| Icons | Tabler Icons |
| Audio | HTML5 Audio API |

## File Structure

```
index.html   ← entire app in a single file
README.md
```

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause |
| `Alt + →` | Next track |
| `Alt + ←` | Previous track |
| `← / →` (on progress bar) | Seek ±5 seconds |

## License

MIT — free to use, modify, and distribute.
