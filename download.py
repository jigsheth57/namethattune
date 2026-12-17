#!/usr/bin/env python3
"""Download every tune in songs.txt with yt-dlp (needs yt-dlp + ffmpeg).

  python3 download.py                 # everything, 4 at a time (resumable)
  python3 download.py --mode easy     # just one mode
  python3 download.py --jobs 8 --limit 10
"""
import argparse, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from songs_lib import ROOT, MODES, load_songs


def fetch(mode, s):
    out = ROOT / s["file"]
    if out.exists():
        return mode, s, "skip"
    out.parent.mkdir(parents=True, exist_ok=True)
    queries = [f"{s['title']} {s['movie']} full video song", f"{s['title']} {s['movie']} song"]
    cmd = [
        "yt-dlp", "QUERY", "--no-playlist", "--quiet", "--no-warnings",
        "--match-filter", "duration < 900",          # avoid jukeboxes / long mixes
        "-x", "--audio-format", "mp3", "--audio-quality", "5",
        "-o", str(out.with_suffix("")) + ".%(ext)s",
    ]
    for attempt in range(4):  # alternate search wording on retries; also
        cmd[1] = "ytsearch1:" + queries[attempt % 2]  # YouTube throws intermittent 403s; retrying usually works
        r = subprocess.run(cmd, capture_output=True, text=True)
        ok = r.returncode == 0 and out.exists()
        if ok:
            break
        for junk in out.parent.glob(out.stem + ".*"):  # remove partial/corrupt leftovers
            if junk != out:
                junk.unlink(missing_ok=True)
        time.sleep(2 + attempt * 3)
    return mode, s, "ok" if ok else "FAIL " + (r.stderr.strip().splitlines() or ["?"])[-1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=MODES)
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--limit", type=int, help="only first N songs per mode")
    a = ap.parse_args()
    songs = load_songs()
    work = [(m, s) for m in ([a.mode] if a.mode else MODES) for s in songs[m][: a.limit]]
    fails = 0
    with ThreadPoolExecutor(a.jobs) as ex:
        for n, (m, s, st) in enumerate(ex.map(lambda w: fetch(*w), work), 1):
            fails += st.startswith("FAIL")
            print(f"[{n}/{len(work)}] {m:8} {s['id']:03d} {s['title']} -> {st}", flush=True)
    print(f"Done. {fails} failure(s). Re-run to retry failures.")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
