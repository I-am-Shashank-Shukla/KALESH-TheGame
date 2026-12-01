"""Process troll_sound.zip into zero-cut, loudness-normalized MP3 assets.

Extracts troll_sound.zip into a temporary folder, discards only the 3 unwanted
duplicate files, renames all 27 kept MP3s cleanly into assets/sounds/, strips
only pure dead silence (< -45 dB) at start and end with ZERO duration truncation,
and normalizes balanced loudness (~-14 LUFS) as 44.1 kHz stereo 128 kbps MP3s.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path


DISCARD_FILES = frozenset({
    "bhag-arjun - Copy.mp3",
    "faaah (1).mp3",
    "maro-jump-sound-effect_1.mp3",
})


@dataclass(frozen=True)
class AudioSpec:
    source_name: str
    target_key: str
    category: str


AUDIO_SPECS: tuple[AudioSpec, ...] = (
    # Group 1 — Tactile SFX
    AudioSpec("vadim_makes_sound-retro-arcade-player-jump-622945.mp3", "jump", "sfx"),
    AudioSpec("mouse-click-sound.mp3", "click", "sfx"),
    AudioSpec("bonk-meme.mp3", "bonk", "sfx"),

    # Group 2 — Snappy Impacts & Short Memes
    AudioSpec("wrong-answer-sound-effect.mp3", "wrong", "sfx"),
    AudioSpec("vine-boom.mp3", "vine_boom", "sfx"),
    AudioSpec("bone-crack.mp3", "bone_crack", "sfx"),
    AudioSpec("aayein-meme.mp3", "aayein", "meme"),
    AudioSpec("faaah.mp3", "faaah", "meme"),
    AudioSpec("koun-hai-re_8ep4nAR.mp3", "kaun_hai_re", "meme"),
    AudioSpec("huss-huss-huss_LEJDb5h.mp3", "huss_huss", "meme"),
    AudioSpec("chalo.mp3", "chalo", "meme"),

    # Group 3 — Desi Dialogues & Punchlines (100% uncut)
    AudioSpec("ghop-gop-gop.mp3", "ghop_ghop", "meme"),
    AudioSpec("emotional-damage-steven-he.mp3", "emotional_damage", "meme"),
    AudioSpec("tehelka-omlette.mp3", "tehelka", "meme"),
    AudioSpec("nahi-nahi-saluke-yaha-kuchh-to-gadbad-hai.mp3", "kuchh_to_gadbad", "meme"),
    AudioSpec("abhi-maza-ayagga.mp3", "abhi_maza", "meme"),
    AudioSpec("chicken-on-tree-screaming.mp3", "chicken_scream", "meme"),
    AudioSpec("indian-guy-meme-laugh.mp3", "evil_laugh", "meme"),
    AudioSpec("bhag-arjun.mp3", "bhag_arjun", "meme"),
    AudioSpec("eh-eh-ehhhh.mp3", "eh_frustrated", "meme"),
    AudioSpec("lekin-ye-sala.mp3", "dukh_khatam", "meme"),
    AudioSpec("tmp8ljn9e7h.mp3", "khatam_tata", "meme"),
    AudioSpec("matlab-wo-alag-hi-level-ka-banda-tha.mp3", "alag_level", "theme"),

    # Group 4 — Themes & Replays (100% uncut)
    AudioSpec("sheru-bhai.mp3", "sheru_money", "theme"),
    AudioSpec("export_4.mp3", "sad_violin", "meme"),
    AudioSpec("gta-san-andreas-abertura-oficial.mp3", "win_gta", "theme"),
    AudioSpec("meme-de-creditos-finales_qHtIjyQ.mp3", "curb_credits", "theme"),
)


def find_zip_path(explicit_zip: str | None, repo_root: Path) -> Path:
    if explicit_zip:
        p = Path(explicit_zip)
        if not p.is_file():
            raise FileNotFoundError(f"Zip file not found: {p}")
        return p

    candidates = [
        repo_root / "troll_sound.zip",
        Path.home() / "Downloads" / "troll_sound.zip",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "Could not locate troll_sound.zip in workspace root or ~/Downloads"
    )


def ffprobe_info(media_path: Path) -> dict:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration,bit_rate:stream=channels,sample_rate",
        "-of", "json",
        str(media_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    data = json.loads(proc.stdout)
    fmt = data.get("format", {})
    stream = (data.get("streams") or [{}])[0]
    return {
        "duration": float(fmt.get("duration", 0.0)),
        "bit_rate": int(fmt.get("bit_rate", 0)),
        "channels": int(stream.get("channels", 0)),
        "sample_rate": int(stream.get("sample_rate", 0)),
    }


def _build_silence_trim_filter() -> str:
    """Strips pure dead silence (< -45 dB) at start and end without clipping content."""
    lead = (
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB"
        ":detection=peak"
    )
    trail = (
        "areverse,"
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-45dB"
        ":detection=peak,"
        "areverse"
    )
    return f"{lead},{trail}"


def _measure_trimmed_clip(src: Path, trim_filter: str, temp_wav: Path) -> tuple[float, float]:
    """Renders silence-trimmed audio to a temporary WAV and returns (duration_s, max_vol_db)."""
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(src),
            "-af", trim_filter,
            "-ac", "2", "-ar", "44100",
            str(temp_wav),
        ],
        check=True,
    )
    info = ffprobe_info(temp_wav)
    vol_proc = subprocess.run(
        [
            "ffmpeg", "-v", "info",
            "-i", str(temp_wav),
            "-af", "volumedetect",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    max_vol = -99.0
    for line in vol_proc.stderr.splitlines():
        if "max_volume:" in line:
            try:
                max_vol = float(line.split("max_volume:")[1].split("dB")[0].strip())
            except ValueError:
                pass
    return info["duration"], max_vol


def _measure_loudnorm(wav_path: Path) -> dict | None:
    """Runs pass-1 EBU R128 loudnorm analysis on the full uncut WAV."""
    proc = subprocess.run(
        [
            "ffmpeg", "-v", "info",
            "-i", str(wav_path),
            "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stderr = proc.stderr
    start = stderr.rfind("{")
    end = stderr.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        return json.loads(stderr[start : end + 1])
    except json.JSONDecodeError:
        return None


def process_spec(spec: AudioSpec, src: Path, dst: Path, work_dir: Path) -> dict:
    raw_info = ffprobe_info(src)
    trim_filter = _build_silence_trim_filter()
    trimmed_wav = work_dir / f"{spec.target_key}_trimmed.wav"
    trimmed_dur, max_vol = _measure_trimmed_clip(src, trim_filter, trimmed_wav)

    # Guard against over-trimming ultra-quiet/short SFX
    if trimmed_dur < 0.05:
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(src),
                "-ac", "2", "-ar", "44100",
                str(trimmed_wav),
            ],
            check=True,
        )
        trimmed_dur = raw_info["duration"]

    filters: list[str] = []

    if trimmed_dur < 0.55:
        # Ultra-short transients bypass gated EBU-R128 block averaging and target -1.5 dBFS peak
        gain_db = max(-12.0, min(18.0, -1.5 - max_vol))
        filters.append(f"volume={gain_db:.2f}dB")
        filters.append("alimiter=limit=0.95:level=false")
        fade_len = min(0.012, trimmed_dur * 0.12)
        fade_start = max(0.0, trimmed_dur - fade_len)
        filters.append(f"afade=t=out:st={fade_start:.3f}:d={fade_len:.3f}")
    else:
        stats = _measure_loudnorm(trimmed_wav)
        if stats and stats.get("input_i") not in (None, "-inf", "inf"):
            filters.append(
                "loudnorm=I=-14:TP=-1.5:LRA=11:linear=true:"
                f"measured_I={stats['input_i']}:"
                f"measured_TP={stats['input_tp']}:"
                f"measured_LRA={stats['input_lra']}:"
                f"measured_thresh={stats['input_thresh']}:"
                f"offset={stats['target_offset']}"
            )
        else:
            filters.append("loudnorm=I=-14:TP=-1.5:LRA=11")

    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(trimmed_wav),
            "-af", ",".join(filters),
            "-ac", "2",
            "-ar", "44100",
            "-c:a", "libmp3lame",
            "-b:a", "128k",
            str(dst),
        ],
        check=True,
    )

    out_info = ffprobe_info(dst)
    return {
        "key": spec.target_key,
        "category": spec.category,
        "source": spec.source_name,
        "raw_duration": raw_info["duration"],
        "duration": out_info["duration"],
        "channels": out_info["channels"],
        "sample_rate": out_info["sample_rate"],
        "size_kb": dst.stat().st_size / 1024.0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract and zero-cut normalize Troll Game audio.")
    parser.add_argument("--zip", help="Path to troll_sound.zip", default=None)
    parser.add_argument("--out", help="Output sounds directory", default=None)
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    zip_path = find_zip_path(args.zip, repo_root)
    out_dir = Path(args.out) if args.out else repo_root / "assets" / "sounds"
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"Using archive: {zip_path}")
    print(f"Output folder: {out_dir}")

    with tempfile.TemporaryDirectory(prefix="troll_audio_") as tmp_str:
        tmp_dir = Path(tmp_str)
        extract_dir = tmp_dir / "extracted"
        work_dir = tmp_dir / "work"
        extract_dir.mkdir()
        work_dir.mkdir()

        extracted_map: dict[str, Path] = {}
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.infolist():
                if member.is_dir():
                    continue
                base = os.path.basename(member.filename)
                if not base or base in DISCARD_FILES:
                    if base in DISCARD_FILES:
                        print(f"  [SKIP] Discarded unwanted file: {base}")
                    continue
                target_extract = extract_dir / base
                with zf.open(member, "r") as src_f, open(target_extract, "wb") as dst_f:
                    shutil.copyfileobj(src_f, dst_f)
                extracted_map[base] = target_extract

        expected_sources = {s.source_name for s in AUDIO_SPECS}
        missing = expected_sources - set(extracted_map.keys())
        extra = set(extracted_map.keys()) - expected_sources
        if missing:
            raise RuntimeError(f"Missing expected files in zip: {sorted(missing)}")
        if extra:
            raise RuntimeError(f"Unexpected extra files in zip: {sorted(extra)}")

        results = []
        for spec in AUDIO_SPECS:
            src_file = extracted_map[spec.source_name]
            dst_file = out_dir / f"{spec.target_key}.mp3"
            res = process_spec(spec, src_file, dst_file, work_dir)
            results.append(res)

    print("\nProcessed 27 ZERO-CUT MP3 files:")
    print(f"{'Filename':<24} {'Cat':<6} {'RawDur':>8} {'FinalDur':>9} {'Rate':>7} {'Ch':>3} {'Size':>8}")
    print("-" * 71)
    for r in results:
        print(
            f"{r['key'] + '.mp3':<24} {r['category']:<6} "
            f"{r['raw_duration']:>7.3f}s {r['duration']:>8.3f}s "
            f"{r['sample_rate']:>7} {r['channels']:>3} {r['size_kb']:>6.1f}KB"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
