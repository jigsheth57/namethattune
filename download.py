#!/usr/bin/env python3
"""Download / refresh the tunes in songs.txt with yt-dlp (needs yt-dlp + ffmpeg).

  python3 download.py                    # fetch anything missing, and re-fetch tunes whose
                                         #   title/movie changed in songs.txt (resumable)
  python3 download.py --mode easy        # only one mode (easy | advanced)
  python3 download.py --refresh          # re-download EVERY tune, replacing the old audio
  python3 download.py --refresh --mode advanced     # refresh just one library
  python3 download.py --refresh --only 12 --mode easy   # re-download a single tune (#12)
  python3 download.py --prune            # delete audio files that are no longer in songs.txt
  python3 download.py --jobs 8 --limit 10

A refreshed tune replaces the old file only after the new one downloads successfully,
so a failed refresh never leaves you with a hole in the library.
"""
import argparse, json, os, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from songs_lib import ROOT, AUDIO, MODES, load_songs

MANIFEST = AUDIO / "manifest.json"      # remembers which song each audio file holds
LOCK = threading.Lock()
manifest = {}


def load_manifest():
    try:
        return json.loads(MANIFEST.read_text())
    except (OSError, ValueError):
        return {}


def save_manifest():
    AUDIO.mkdir(exist_ok=True)
    with LOCK:
        MANIFEST.write_text(json.dumps(manifest, indent=1, sort_keys=True))


def ident(s):
    return f"{s['title']} | {s['movie']}"


def needs_download(mode, s, refresh):
    out = ROOT / s["file"]
    if not out.exists() or refresh:
        return True
    known = manifest.get(s["file"])
    if known is None:                    # audio from before the manifest existed: trust it, remember it
        manifest[s["file"]] = ident(s)
        return False
    return known != ident(s)             # songs.txt changed what lives in this slot -> replace


def fetch(mode, s, refresh):
    out = ROOT / s["file"]
    if not needs_download(mode, s, refresh):
        return mode, s, "skip"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.stem + ".part.mp3")          # download beside the old file, swap on success
    queries = [f"{s['title']} {s['movie']} full video song", f"{s['title']} {s['movie']} song"]
    cmd = [
        "yt-dlp", "QUERY", "--no-playlist", "--quiet", "--no-warnings",
        "--match-filter", "duration < 900",          # avoid jukeboxes / long mixes
        "-x", "--audio-format", "mp3", "--audio-quality", "5",
        "-o", str(tmp.with_suffix("")) + ".%(ext)s",
    ]
    ok, r = False, None
    for attempt in range(4):  # alternate search wording on retries; YouTube throws intermittent 403s
        cmd[1] = "ytsearch1:" + queries[attempt % 2]
        r = subprocess.run(cmd, capture_output=True, text=True)
        ok = r.returncode == 0 and tmp.exists()
        if ok:
            break
        for junk in out.parent.glob(out.stem + ".part.*"):  # remove partial/corrupt leftovers
            junk.unlink(missing_ok=True)
        time.sleep(2 + attempt * 3)
    if ok:
        os.replace(tmp, out)
        for junk in out.parent.glob(out.stem + ".*"):        # stray .webm/.m4a from older runs
            if junk != out:
                junk.unlink(missing_ok=True)
        manifest[s["file"]] = ident(s)
        save_manifest()
        return mode, s, "ok"
    return mode, s, "FAIL " + (r.stderr.strip().splitlines() or ["?"])[-1]


def prune(songs):
    wanted = {str(ROOT / s["file"]) for m in MODES for s in songs[m]}
    removed = 0
    for m in MODES:
        for f in sorted((AUDIO / m).glob("*")) if (AUDIO / m).exists() else []:
            if str(f) not in wanted:
                f.unlink(); removed += 1
                print("pruned", f.relative_to(ROOT))
    for k in [k for k in manifest if not (ROOT / k).exists()]:
        del manifest[k]
    save_manifest()
    print(f"Pruned {removed} file(s).")


def main():
    ap = argparse.ArgumentParser(description="Download or refresh the tune library.")
    ap.add_argument("--mode", choices=MODES, help="only this library (default: both)")
    ap.add_argument("--refresh", action="store_true", help="re-download tunes even if they already exist")
    ap.add_argument("--only", type=int, metavar="N", help="with --mode: only tune number N (as numbered in audio/)")
    ap.add_argument("--prune", action="store_true", help="delete audio no longer listed in songs.txt, then exit")
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--limit", type=int, help="only first N songs per mode")
    a = ap.parse_args()
    if a.only and not a.mode:
        ap.error("--only needs --mode")
    songs = load_songs()
    manifest.update(load_manifest())
    if a.prune:
        return prune(songs)
    work = [(m, s) for m in ([a.mode] if a.mode else MODES) for s in songs[m][: a.limit]
            if not a.only or s["id"] == a.only]
    if not work:
        sys.exit("Nothing matches that selection.")
    fails = 0
    with ThreadPoolExecutor(a.jobs) as ex:
        for n, (m, s, st) in enumerate(ex.map(lambda w: fetch(*w, a.refresh), work), 1):
            fails += st.startswith("FAIL")
            print(f"[{n}/{len(work)}] {m:8} {s['id']:03d} {s['title']} -> {st}", flush=True)
    save_manifest()
    print(f"Done. {fails} failure(s)." + (" Re-run to retry failures." if fails else ""))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
