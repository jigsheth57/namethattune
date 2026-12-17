"""Shared helpers: parse songs.txt and map songs to audio files."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "audio"
MODES = ("easy", "advanced")


def load_songs():
    songs = {m: [] for m in MODES}
    mode = None
    for raw in (ROOT / "songs.txt").read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("[") and line.endswith("]"):
            mode = line[1:-1].lower()
            continue
        parts = [p.strip() for p in line.split("|")]
        if mode in songs and len(parts) == 4:
            songs[mode].append(
                {"title": parts[0], "movie": parts[1], "singer": parts[2], "year": parts[3]}
            )
    for m in MODES:
        for i, s in enumerate(songs[m]):
            s["id"] = i + 1
            s["file"] = f"audio/{m}/{i + 1:03d}.mp3"
    return songs


def available(songs):
    return {m: [s["id"] for s in songs[m] if (ROOT / s["file"]).exists()] for m in MODES}
