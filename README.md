<p align="center">
  <img src="docs/cover_1920x1080.png" alt="Glowmix cover" width="100%">
</p>

<h1 align="center">Glowmix</h1>
<p align="center"><b>A relaxing colour-mixing lantern puzzle for the web.</b><br>
Rotate tiles, mix coloured light and light up every lantern in the night sky.</p>

<p align="center">
  <img alt="HTML5" src="https://img.shields.io/badge/HTML5-Canvas_2D-e34f26">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES_modules-f7df1e">
  <img alt="Size" src="https://img.shields.io/badge/build-~95_KB-brightgreen">
  <img alt="Platform" src="https://img.shields.io/badge/platform-web_%7C_mobile-7b4fe0">
  <img alt="Levels" src="https://img.shields.io/badge/levels-150_%2B_daily-ff7eb6">
</p>

<p align="center">
  <a href="https://arslanahmedbhutto.github.io/glowmix/"><b>▶ Play Glowmix in your browser</b></a>
</p>

---

## 🎮 Gameplay

<p align="center"><img src="docs/demo.gif" alt="Glowmix gameplay demo" width="720"></p>

Guide coloured light from glowing **crystals** through stone pipes to paper **lanterns**. Light **mixes** when it meets:

| Mix | Result |
|---|---|
| 🔴 Red + 🟢 Green | 🟡 Yellow |
| 🟢 Green + 🔵 Blue | 🩵 Cyan |
| 🔴 Red + 🔵 Blue | 🟣 Magenta |
| 🔴 + 🟢 + 🔵 | ⚪ White |

Each lantern shows the colour it needs as small dots. Light them all to finish the level and send the lanterns floating into your sky.

## 📸 Screenshots

| Desktop | Mobile | Level complete |
|---|---|---|
| <img src="docs/gameplay.png" width="420"> | <img src="docs/mobile.png" width="200"> | <img src="docs/win.png" width="420"> |

## ✨ Features

- **150 levels across 10 worlds**, each world with its own sky colour
- **Daily Glow**: a new puzzle every day, with a streak counter
- New mechanics arrive step by step:
  - single colour
  - split light
  - **colour mixing** (level 6)
  - separate networks (level 9)
  - **bridges** (level 25)
  - **twin tiles** that rotate together (level 35)
- **3-star rating** for beating the move target. Stars earn **sparks** you can spend on hints.
- **Game feel**: tiles pop when tapped, combo text, ripple rings, confetti and a progress bar
- **Wick**, an original candle-flame mascot, guides you through the tutorial
- **Code-only assets**: every visual is drawn in Canvas 2D and every sound is synthesized with WebAudio, so the build has no image or audio files
- Responsive for desktop and mobile, in landscape and portrait

## 🕹️ Controls

| Input | Action |
|---|---|
| Left click / tap | Rotate a tile clockwise |
| Right click | Rotate a tile counter-clockwise |
| `R` | Restart the level |
| `H` | Use a hint |

## 🚀 Run locally

```bash
python -m http.server 8765 --directory glowmix
```
Then open <http://localhost:8765>. The CrazyGames SDK runs in **local** mode there.

Useful URL flags:
- `?muteAudio=true` starts the game muted.
- `?useLocalSdk=true` uses the CrazyGames local SDK.

### Tests

```bash
node tools/test-levels.mjs
```
This checks that every level and a sample of daily puzzles can be solved and don't start already solved.

### Covers and preview videos

```bash
node tools/capture.mjs <outDir> <tmpDir>
```
This renders the 3 CrazyGames covers and 2 preview videos using headless Chrome and ffmpeg. The local server must be running.

## 📁 Project structure

```
glowmix/
├── index.html          # entry page: loads the CrazyGames SDK, then src/game.js
├── src/
│   ├── game.js         # rendering, UI, input, game flow, promo render mode
│   ├── levels.js       # seeded level generator + light/colour evaluation
│   ├── sdk.js          # failure-safe CrazyGames SDK v3 wrapper
│   ├── audio.js        # synthesized sound effects
│   └── config.js       # ADS flag, hint cost, save key
├── tools/
│   ├── test-levels.mjs # checks every level can be solved
│   └── capture.mjs     # renders covers and preview videos
└── docs/               # README images (covers, screenshots, demo GIF)
```

## 🧩 How it works

- **Level generator** (`levels.js`):
  - Each level comes from a fixed seed (mulberry32).
  - Pipe routes between crystals and lanterns are found with a Dijkstra search.
  - Bridges are placed where two paths cross.
  - The remaining cells are filled with decoy tiles, then the solution tiles are scrambled.
- **Light evaluation:** a union-find over connected pipe ends groups the tiles into networks. Each network's colour is the additive RGB mix of its crystals.
- **Rendering:** stone tiles and scenery are pre-drawn once to offscreen canvases. Glow effects use additive blending, and all animation is framerate-independent.

## 🏁 Web-portal SDK integration (CrazyGames)

- SDK v3:
  - loading and gameplay start/stop events
  - current-level context
  - completion % and celebration ("happytime") events
  - mute setting and its change listener
  - cloud save through the Data Module
- Ads are off for **Basic Launch** (`ADS: false` in `src/config.js`). Setting `ADS: true` turns on the **Full Launch** ads:
  - a midgame ad on "Next level", from level 4
  - rewarded hint and skip-level buttons
  - a banner on the level-select screen
- The SDK is only used on crazygames.com and on localhost. On any other host, such as GitHub Pages, the game skips the SDK and starts instantly, saving progress to localStorage.

## 📄 License

© 2026 the Glowmix author. All rights reserved. The code, art and sound are original and are not licensed for reuse.
