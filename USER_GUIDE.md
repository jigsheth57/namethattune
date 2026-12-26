# 🎄 Name That Tune — User Guide

A step-by-step guide to installing the game on your own computer and hosting a game night.
(For the project overview and customisation notes, see the [README](README.md).)

---

## 1. What you need

| Item | Why | Notes |
|---|---|---|
| A computer (Mac, Windows or Linux) | Runs the game and plays the music | Connect it to the TV with HDMI, or cast the browser tab |
| **Python 3.8+** | Runs the local game server | Check with `python3 --version` |
| **yt-dlp** and **ffmpeg** | Downloads the songs (one time) | Not needed once the songs are downloaded |
| **Chrome** or **Safari** | Shows the game | Use full screen on the TV (other browsers are untested) |
| A smartphone *(optional but recommended)* | The host's remote: shows the answer, awards points | Must be on the **same Wi-Fi** as the computer |
| ~1.5 GB free disk space and an internet connection | For the one-time song download | The game itself works offline afterwards |

---

## 2. Install (one time)

### Step 1 — Get the game
```bash
git clone https://github.com/jigsheth57/namethattune.git
cd namethattune
```
(No git? Use the green **Code → Download ZIP** button on GitHub, unzip it, and open a terminal in that folder.)

### Step 2 — Install Python, yt-dlp and ffmpeg

**macOS** (with [Homebrew](https://brew.sh)):
```bash
brew install python yt-dlp ffmpeg
```

**Windows** (PowerShell):
```powershell
winget install Python.Python.3.12
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg
```
Then close and reopen the terminal. On Windows, type `python` wherever this guide says `python3`.

**Linux** (Debian/Ubuntu example):
```bash
sudo apt install python3 ffmpeg
python3 -m pip install --user -U yt-dlp
```

Check everything is found:
```bash
python3 --version
yt-dlp --version
ffmpeg -version
```

### Step 3 — Download the songs
The songs are **not** included with the game (they're copyrighted), so you download them once from YouTube:
```bash
python3 download.py
```
- It fetches **215 tunes** (114 Easy + 101 Advanced) into the `audio/` folder. It takes a while (it downloads one song at a time per worker, so plan for a long first run).
- It's safe to stop (Ctrl+C) and re-run: it skips what it already has and retries anything that failed.
- YouTube sometimes blocks a download for a moment (an HTTP 403). Just run the command again.
- Want to start playing sooner? `python3 download.py --mode easy` fetches only the Easy level first.

> Personal, private use only. Don't share the downloaded audio or upload recordings of it.

---

## 3. Start the game

```bash
python3 server.py
```
Leave that terminal window open — it is the game server. Then open **http://localhost:8080** in Chrome or Safari on the computer that's connected to the TV.

- **Full screen:** press **F11** (Windows/Linux) or **⌃⌘F** (Mac).
- **Sound:** click anywhere on the page once, so the browser allows audio. Turn the computer's volume up.
- **Different port:** `python3 server.py 9000`, then open `http://localhost:9000`.
- **Stop the game:** press **Ctrl+C** in the terminal.

On the menu you should see "114 of 114 tunes ready" and "101 of 101 tunes ready". If it shows fewer, run `python3 download.py` again.

**First launch on a Mac or Windows:** the system may ask whether to allow Python to accept incoming network connections. Choose **Allow** — otherwise the host's phone can't reach the game.

---

## 4. Host with your phone (recommended)

The host's phone is a remote control that **shows the answer** (so the TV doesn't give it away) and lets you **award points with one tap**.

1. On the TV, type the two **team names**, then pick **🎵 Easy** or **🔥 Advanced**.
2. The TV shows a **QR code** that is unique to this game.
3. On your phone, join the **same Wi-Fi** as the computer, then scan the QR code with the camera app and open the link.
4. The TV changes to **✅ Host connected!** and your phone shows an index card.
5. Tap **Start Game** on the phone (or press **Enter** on the TV).

On the phone you'll see:
- The **index card** with the current tune's **SONG, MOVIE (with year) and SINGER**.
- Two big **team buttons** — tap the team that answered first and correctly.
- **Skip**, **Replay** and **Pause / Resume**.
- Both scores and the clock, plus a message such as "Gandhi +1" when you score.

No phone handy? Choose **Start without phone** and use the keyboard (section 5).

**If the connection drops:** the phone shows "⚠️ Reconnecting…" and fixes itself in a few seconds. A tap you make while it's down is retried and counted exactly once. If your phone goes to sleep, just wake it. A phone link only works for the game it was scanned from — if you go **Back** to the menu or start a brand-new game from the menu, scan the new QR code.

---

## 5. How to play

**The goal:** the first team to name the **song, the singer, or the movie** wins the point. The team with the most points when the clock hits zero wins.

**A round, step by step**
1. The game plays a fanfare and a **3 – 2 – 1 – GO!** countdown, then a **120-second** clock starts.
2. A tune plays from a random spot in the song:
   - **Easy:** 10 seconds of a famous hit.
   - **Advanced:** just 5 seconds of a deeper cut.
3. Teams shout out the song name, singer or movie. Any one of the three counts.
4. The host decides who was first and right, and taps that team (or presses its key).
5. The answer pops up on the TV, then the **next tune starts once the answer card goes away**. The game clock is **paused while the answer shows**, so reading it never costs anyone time.
6. The clock beeps and turns red for the last 10 seconds. When it hits zero a gong sounds and the winner is announced.

**Host controls**

| Action | Phone | Keyboard (TV) |
|---|---|---|
| Point for Team 1 | left team button | **1** |
| Point for Team 2 | right team button | **2** |
| Skip the tune (nobody scores) | **Skip** | **S** |
| Replay the clip | **Replay** | **R** |
| Show / hide the answer on the TV | — (the answer is always on your card) | **H** |
| Pause / resume | **Pause** | **Space** |
| Show the host QR code again | — | **Q** |
| Start from the lobby | **Start Game** | **Enter** |

- **Answer / Hide button:** pressing **H** (or the on-screen button) shows the answer on the TV for 5 seconds. Press again to hide it sooner. After a point or a skip, hiding the answer card early starts the next tune right away.
- **Tunes don't repeat from game to game.** The game remembers what it has played (in the TV's browser) and only brings songs back once the whole library has been heard. Clearing the browser's site data resets that memory.
- **Play Again** on the final screen starts a new round with the same teams and the same phone connection.

**Tips for a great game night**
- Seat the host where the teams can't see the phone screen.
- Settle disputes quickly — the first clear answer wins. If it's too close to call, tap **Replay** and let them go again, or **Skip**.
- Warm up with Easy, then switch to Advanced once everyone's in the groove.
- Easy and Advanced are separate libraries, so back-to-back games won't repeat songs either way.

---

## 6. Changing the songs or settings

- **Add, remove or swap songs:** edit `songs.txt` (one song per line: `Title | Movie | Singer | Year`, under `[easy]` and `[advanced]`), then run `python3 download.py`. Each level needs at least 100 songs. To delete audio for songs you removed: `python3 download.py --prune`.
- **Wrong song downloaded?** Fix the title or movie in `songs.txt` and run `python3 download.py`. To force one tune to download again: `python3 download.py --refresh --mode easy --only 12` (12 = that tune's number).
- **Refresh everything:** `python3 download.py --refresh`
- **Change the game length or clip length:** open `game.js` and edit `GAME_SECONDS` and `CLIP_SECONDS` at the top.

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| Page won't load | Make sure `python3 server.py` is still running in a terminal, and use the right address (`http://localhost:8080`). |
| "No audio yet" or low tune counts | Run `python3 download.py` (and re-run it until nothing fails). |
| No sound | Click once on the page. Check the computer's volume, that the browser tab isn't muted, and the TV/HDMI output. |
| QR code opens nothing on the phone | Phone and computer must be on the **same Wi-Fi** (not a guest network with "client isolation"). Allow Python through the firewall. You can also type the address under the QR code into the phone's browser. |
| "This host link has expired" | The game was restarted or you started a new game. Scan the new QR code. |
| Phone shows "⚠️ The game screen isn't responding…" | The TV page is frozen or closed. Reload it, then scan the new QR code. |
| A song is the wrong video | See "Wrong song downloaded?" in section 6. |
| `yt-dlp` fails with HTTP 403 | Temporary — wait a minute and run `python3 download.py` again. If it keeps happening, update it: `brew upgrade yt-dlp` or `python3 -m pip install -U yt-dlp`. |
| Animated background looks plain or slow | The glowing background needs WebGL. It's decoration only — the game works without it. Try Chrome with hardware acceleration enabled. |
| Port already in use | Another program is using 8080: run `python3 server.py 9000` and open `http://localhost:9000`. |

---

## 8. Good to know

- Everything runs **on your computer**. Nothing is uploaded, and no accounts are needed.
- The game server listens on your home network so the phone can connect. Only run it on a Wi-Fi network you trust.
- The song list (titles, singers, years) was written from memory and may contain mistakes. The audio is found by searching YouTube for the title and movie, so an occasional wrong match is possible — spot-check a few tunes before the party.
- The music is for private, personal use at home. The game does not include any audio.

Have fun, and may the best team win! 🎶
