# 🎬 Name That Tune — Bollywood Edition (70s–90s)

A party game for two teams. A few seconds of a classic Bollywood song plays — the first team to name
the **song, the singer, or the movie** scores a point. Whoever has the most points when the clock hits zero wins.

It's built for a living-room TV: everything (timer, scores, buttons) is large enough to read from across a 12-foot room,
and it runs entirely on your own computer — no accounts, no internet needed once the songs are downloaded.

| Menu | In game | Answer revealed (host) |
|---|---|---|
| ![Menu](docs/menu.png) | ![Game](docs/game.png) | ![Answer](docs/answer.png) |

## Purpose
- Fun, fast-paced trivia for Bollywood music fans of the 70s, 80s and 90s.
- One person is the **host** (runs the keyboard/mouse); everyone else plays in two teams.
- Two difficulty levels, each with 100+ tunes:
  - 🎵 **Easy** — 10 seconds of a famous hit, from a random spot in the song.
  - 🔥 **Advanced** — only **3 seconds** of a deeper cut.

## Setup (one time)
Requires Python 3, [yt-dlp](https://github.com/yt-dlp/yt-dlp) and ffmpeg.
```bash
brew install yt-dlp ffmpeg        # macOS; use your package manager elsewhere
python3 download.py               # downloads every tune into audio/ (resumable; re-run to retry failures)
```
`python3 download.py --mode easy` (or `advanced`) fetches just one level. It takes a while for the full set.

## Run
```bash
python3 serve.py                  # then open http://localhost:8000
```
Use Chrome or Safari and go full screen (F11, or ⌃⌘F on a Mac) on the TV. Click anywhere once so the browser allows sound.

## How to play
1. On the menu, type the two team names and pick **Easy** or **Advanced**.
2. A fanfare plays, then a 3‑2‑1 countdown, and the **120-second** clock starts.
3. A tune plays. Teams shout out the song name, singer, or movie.
4. The host decides who answered first and correctly:
   - **1** (or the left button) → point for Team 1
   - **2** (or the right button) → point for Team 2
   - **S** → skip the tune (nobody scores)
   - **R** → replay the same clip
   - **H** → show the answer (button becomes **Hide** — press again to hide it early; otherwise it hides itself after 5 seconds)
   - **Space** → pause / resume
5. After each point or skip, the answer flashes briefly and the next tune starts automatically.
6. When time runs out, the winner is announced. Hit **Play Again** for a new shuffle.

The clock beeps and turns red for the last 10 seconds.

## Customise
- `songs.txt` — one song per line: `Title | Movie | Singer | Year`, under `[easy]` and `[advanced]`.
  Audio files are numbered by position, so if you reorder lines, delete `audio/` and re-download.
- `game.js` (top) — `GAME_SECONDS` for the game length and `CLIP_SECONDS` for clip lengths.
- Wrong video downloaded? Delete that `audio/<level>/NNN.mp3`, fix the title in `songs.txt`, and re-run `download.py`.

## Files
| File | Purpose |
|---|---|
| `index.html`, `style.css`, `game.js` | The game (Bollywood-themed UI, timer, scoring, synthesized sounds) |
| `serve.py` | Tiny local web server (also tells the game which songs are downloaded) |
| `download.py`, `songs_lib.py` | yt-dlp downloader and song-list parser |
| `songs.txt` | The song list |
