# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Name That Tune" — a Bollywood (70s–90s) party game for two teams, shown on a TV and run locally. No build step, no package manager, no test suite, no linter: plain HTML/CSS/vanilla JS served by a stdlib-only Python server. All JS libraries are vendored in `vendor/` so it works offline.

## Commands

```bash
python3 serve.py [port]        # game at http://localhost:8000 (binds 0.0.0.0 so a phone can reach it)
python3 download.py            # fetch missing tunes with yt-dlp (needs yt-dlp + ffmpeg); also re-fetches slots whose songs.txt entry changed
python3 download.py --refresh [--mode easy|advanced] [--only N]   # force re-download (replaces file only on success)
python3 download.py --prune    # delete audio no longer listed in songs.txt
node --check game.js           # only "check" available; there are no tests
```

There is no way to run a unit test. Verify UI/flow changes by driving headless Chrome over CDP (`--remote-debugging-port`, `--autoplay-policy=no-user-gesture-required`, plus `--use-angle=swiftshader --enable-unsafe-swiftshader` so the WebGL Aurora renders) while acting as the phone through the `/api/session/...` endpoints. `audio/` (≈1 GB, copyrighted) and `download.log` are gitignored; never commit them.

## Architecture

**Song data** — `songs.txt` (`Title | Movie | Singer | Year` under `[easy]` / `[advanced]`) is the single source of truth, parsed by `songs_lib.py`. Audio files are named **by position** (`audio/<mode>/NNN.mp3`, 1-based), so editing/reordering the list shifts which song a file represents. `download.py` guards against that via `audio/manifest.json` (file → "title | movie"); keep that in mind before changing the numbering scheme. `serve.py`'s `/api/songs` returns the parsed songs plus which files exist, so the game only plays tunes that are actually downloaded (both modes must stay ≥100 songs).

**Two clients, one relay** — the TV page (`index.html` + `game.js`) and the host's phone (`host.html` + `host.js`) never talk directly; `serve.py` relays between them with in-memory sessions (`SESSIONS`, lost on restart):
- TV creates a session (`POST /api/session`) → gets a `tvKey` and `hostKey`. The QR code encodes `/host.html?s=<id>&k=<hostKey>` using the machine's **LAN IP** (`/api/info`), not `localhost`.
- TV `POST`s its full state to `/state` (tvKey) on every change plus a 2 s heartbeat; the phone polls `GET /state` (hostKey) every 500 ms. Only the phone's key can read the **answer** and send commands.
- Phone `POST`s commands (`start/team1/team2/skip/replay/pause`) to `/cmd`; TV polls `/poll?after=<n>`. Scoring commands carry the **round number** (`qi`) and the TV ignores stale ones — that's what prevents double points; preserve it when adding commands.
- Per-game keys are the only auth; `serve.py` also blocks serving `*.py/.txt/.log/.md` and dotfiles since it listens on the LAN.

**TV game (`game.js`)** — one global-state script. Flow: menu → `beginGame` → `setupGame` (audio ctx, shuffled queue, reset) → `openLobby` (QR) → `runGame` (fanfare, 3‑2‑1, timer) → `playTune` loop → `endGame`. "Play Again" reuses the session (`setupGame` + `runGame`, skipping the lobby). Audio is **Web Audio only**: whole mp3 is `decodeAudioData`'d (preloaded for the next tunes) and a random segment is played via `AudioBufferSourceNode` (`CLIP_SECONDS`: easy 10 s, advanced 3 s) — don't switch to `<audio>` elements (seeking needs Range support the server lacks). All sounds (fanfare, beeps, gong) are synthesized. `GAME_SECONDS` (120) and `CLIP_SECONDS` are constants at the top. `publish()` must be called after any state change the phone should see.

**Effects layer (`fx.js`)** — exposes `window.FX`; `game.js` calls its hooks (`FX.screen`, `scoreUp`, `countIn`, `answerIn`, `pause`, `tick`, `finale`). It no-ops if GSAP is missing and skips animation under `prefers-reduced-motion`. It contains vanilla ports of React Bits components (Aurora shader lives in `vendor/aurora.js`; SplitText presets, CountUp, ClickSpark, SpotlightCard) — the project has no React, so don't import React Bits components directly; fetch the registry source and port. Lenis is attached only to `.screen.scrolls` (menu/lobby/over, wrapped in `.inner` at init) and driven by `gsap.ticker` (single frame driver — don't add `autoRaf`). When adding GSAP tweens on elements, use explicit `clearProps: "transform,opacity"`, never `"all"`.

**UI conventions** — everything is sized in `vw`/`vh` for a ~12 ft TV view (`style.css`); the phone page uses its own `host.css`. Screens are `<main class="screen">` toggled by `show(id)`, which also triggers `FX.screen`. Dev server sends `Cache-Control: no-cache` for non-audio files, so just reload after edits.

## Gotchas

- `yt-dlp` on YouTube returns intermittent 403s; `download.py` retries with alternate search wording and writes via a `NNN.part.mp3` temp file. Leftover `.webm/.m4a` partials in `audio/` break ffprobe — the downloader cleans them.
- Song metadata (singers/years) in `songs.txt` was written from memory and may be wrong; the audio is found by title+movie search, so it can also pick the wrong video.
- Vendored libs (GSAP standard license, Lenis MIT, React Bits MIT+Commons Clause, qrcode-generator MIT) are credited in `README.md`; keep attribution if you add more.
