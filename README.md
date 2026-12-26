# 🎄 Name That Tune — Bollywood Christmas Edition (90s–2010s)

A party game for two teams. A few seconds of a classic Bollywood song plays — the first team to name
the **song, the singer, or the movie** scores a point. Whoever has the most points when the clock hits zero wins.

It's built for a living-room TV: everything (timer, scores, buttons) is large enough to read from across a 12-foot room,
and it runs entirely on your own computer — no accounts, no internet needed once the songs are downloaded.

| Menu | In game | Answer revealed (on the TV) |
|---|---|---|
| ![Menu](docs/menu.png) | ![Game](docs/game.png) | ![Answer](docs/answer.png) |

| Host QR code (TV) | Host's phone (index card) |
|---|---|
| ![Lobby](docs/lobby.png) | <img src="docs/host-phone.png" width="260"> |

📖 **New here? Read the [User Guide](USER_GUIDE.md)** — step-by-step install, hosting with your phone, how to play, and troubleshooting.

## Purpose
- Fun, fast-paced trivia for Bollywood music fans of the 1990s, 2000s and 2010s.
- One person is the **host** (runs the keyboard/mouse); everyone else plays in two teams.
- Two difficulty levels, each with 100+ tunes:
  - 🎵 **Easy** — 10 seconds of a famous hit, from a random spot in the song.
  - 🔥 **Advanced** — only **5 seconds** of a deeper cut.

## Setup (one time)
Requires Python 3, [yt-dlp](https://github.com/yt-dlp/yt-dlp) and ffmpeg.
```bash
brew install yt-dlp ffmpeg        # macOS; use your package manager elsewhere
python3 download.py               # downloads every tune into audio/ (resumable; re-run to retry failures)
```
`python3 download.py --mode easy` (or `advanced`) fetches just one level. It takes a while for the full set.

### Refreshing the library
```bash
python3 download.py --refresh                      # re-download every tune (both levels), replacing the old audio
python3 download.py --refresh --mode easy          # refresh only Easy (or --mode advanced)
python3 download.py --refresh --mode easy --only 12   # re-download just tune #12 (wrong video? bad quality?)
python3 download.py --prune                        # delete audio files that are no longer in songs.txt
```
- A refreshed tune replaces the old file **only after the new download succeeds**, so a failed refresh never leaves a gap.
- A plain `python3 download.py` also keeps the library in sync with `songs.txt`: it remembers which song is in each file
  (`audio/manifest.json`), so if you change a title/movie in `songs.txt` that tune is re-downloaded automatically.
- To swap in new songs: edit `songs.txt`, then run `python3 download.py` (add `--prune` afterwards to tidy up removed ones).

## Run
```bash
python3 server.py                  # then open http://localhost:8080  (default port 8080)
python3 server.py 9000             # or pick another port
```
Use Chrome or Safari and go full screen (F11, or ⌃⌘F on a Mac) on the TV. Click anywhere once so the browser allows sound.

## Host from your phone (recommended)
After you pick a level, the TV shows a **unique QR code** for that game.
1. Put your phone on the **same Wi‑Fi** as the computer running `server.py`.
2. Scan the QR code with the phone camera — it opens the host page. The TV shows **✅ Host connected**.
3. Tap **Start Game** on the phone (or on the TV / press Enter).
4. Each tune's **answer (song, movie, singer) appears on an index card** on your phone — the TV never shows it.
5. When a team gets it first, tap their big button: **+1 point**, and the next tune starts. Also **Skip**, **Replay** and **Pause**.

Notes: *Play Again* keeps the same phone connected; *Back/Menu* ends the session. Press **Q** on the TV to bring the QR back during a game.
A phone can't be connected? Choose **Start without phone** and use the keyboard instead (below).
The QR link contains a random secret key for that game only, and the server only accepts host commands that carry it.
`server.py` listens on your local network so the phone can reach it — only run it on a Wi‑Fi you trust.

## How to play
1. On the menu, type the two team names and pick **Easy** or **Advanced**.
2. Scan the QR code with your phone (optional — see above), then start. A fanfare plays, then a 3‑2‑1 countdown, and the **120-second** clock starts.
3. A tune plays. Teams shout out the song name, singer, or movie.
4. The host decides who answered first and correctly (on the phone, or with the keyboard):
   - **1** (or the left button) → point for Team 1
   - **2** (or the right button) → point for Team 2
   - **S** → skip the tune (nobody scores)
   - **R** → replay the same clip
   - **H** → show the answer on the TV (button becomes **Hide** — press again to hide it early; otherwise it hides itself after 5 seconds)
   - **Space** → pause / resume
5. After each point or skip, the answer flashes briefly and the next tune starts automatically.
6. When time runs out, the winner is announced. Hit **Play Again** for a new round. Tunes don't repeat from game to game: the game remembers what it has played (in the TV browser) and only replays songs once the whole library has been heard. Clearing the browser's site data resets that memory.

The clock beeps and turns red for the last 10 seconds.

## Customise
- `songs.txt` — one song per line: `Title | Movie | Singer | Year`, under `[easy]` and `[advanced]`.
  Audio files are numbered by position; after editing or reordering, run `python3 download.py` and it re-fetches whatever changed.
- `game.js` (top) — `GAME_SECONDS` for the game length and `CLIP_SECONDS` for clip lengths.
- Wrong video downloaded? Fix the title in `songs.txt` and re-run `download.py`, or force it with `--refresh --mode <level> --only N`.

## Look & feel
The game has a **Christmas theme**: pine-green and festive-red backdrop, twinkling multicolour lights around the screen, gentle falling snow, and a green/red/gold Aurora glow. The colours live in the `:root` variables at the top of `style.css` (and `host.css` for the phone page), the lights and snow are plain CSS, and the Aurora and confetti colours are set in `fx.js`.

The UI uses a small motion layer (`fx.js`), all vendored so the game still runs offline:
- **[GSAP](https://gsap.com)** (+ SplitText) — screen transitions, the title's letter-by-letter entrance, 3‑2‑1 countdown, score count-ups and pops, answer card, pause overlay, game-over finale.
- **[Lenis](https://lenis.darkroom.engineering)** — smooth scrolling on the menu / lobby / game-over screens, which now scroll instead of clipping when the window is small. (The live game screen is a fixed one-screen layout and doesn't scroll.)
- **[React Bits](https://reactbits.dev) effects, ported to vanilla JS** (the game has no React/build step): the **Aurora** WebGL backdrop (shader taken from the registry source), **SplitText** entrance effects, **CountUp** score tweens, **ClickSpark** bursts (on every click, on points, and as game-over confetti) and the **SpotlightCard** hover glow on the level buttons.
- Everything respects the OS **"reduce motion"** setting, and if a library fails to load the game still plays without the extras.

Credits & licences: GSAP is used under its [standard (free) licence](https://gsap.com/standard-license/); Lenis is MIT; React Bits is MIT + Commons Clause (free to use in projects, but you may not sell the components themselves); qrcode-generator is MIT.

## Files
| File | Purpose |
|---|---|
| `index.html`, `style.css`, `game.js` | The game (Christmas-themed UI, timer, scoring, synthesized sounds) |
| `host.html`, `host.js`, `host.css` | The host's phone page (answer index card + scoring buttons) |
| `server.py` | Local web server; also relays messages between the TV and the host's phone |
| `fx.js` | Motion/visual effects layer (GSAP, Lenis, ported React Bits effects) |
| `vendor/` | Vendored libraries: `gsap.min.js`, `SplitText.min.js`, `lenis.min.js`/`.css`, `aurora.js` (React Bits Aurora), `qrcode.js` |
| `vendor/qrcode.js` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) for drawing the QR code offline |
| `download.py`, `songs_lib.py` | yt-dlp downloader and song-list parser |
| `songs.txt` | The song list |
