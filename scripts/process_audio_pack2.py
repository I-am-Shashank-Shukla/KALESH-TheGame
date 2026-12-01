"""Process troll_sound_2.zip into 17 zero-cut, loudness-normalized MP3 assets.

Leaves all 27 original MP3 files in assets/sounds/ untouched. Extracts missing
files from troll_sound_2.zip into a temporary directory, strips only pure dead
silence (< -45 dB), normalizes to -14 LUFS stereo 44.1 kHz 128 kbps MP3, and
adds a 10ms seamless loop edge fade on wedding_band.mp3.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from process_audio import AudioSpec, ffprobe_info, process_spec

PACK2_SPECS: tuple[AudioSpec, ...] = (
    AudioSpec("dhol.mp3", "wedding_band", "theme"),
    AudioSpec("vastkana-huiiya-chacha.mp3", "chappal_slap", "sfx"),
    AudioSpec("oye-mummy-re.mp3", "itna_sannata", "meme"),
    AudioSpec("indian-chappal-attack-scream-sound-byte.mp3", "mummy_scream", "meme"),
    AudioSpec("captcha_fail.mp3", "captcha_fail", "meme"),
    AudioSpec("rajpal-yadav-shock-meme.mp3", "rajpal_shock", "meme"),
    AudioSpec("virus-indian-song.mp3", "computer_virus", "meme"),
    AudioSpec("shakal-dekhi-hai-gian.mp3", "shakal_dekhi", "meme"),
    AudioSpec("message-sent.mp3", "whatsapp_ping", "sfx"),
    AudioSpec("ramayan-gayab.mp3", "seen_zone", "meme"),
    AudioSpec("ammi-bacha-la-re.mp3", "ammi_bacha", "meme"),
    AudioSpec("record-scratch-clean.mp3", "record_scratch", "sfx"),
    AudioSpec("mistri-man-jao.mp3", "mistri_man_jao", "meme"),
    AudioSpec("rizz-sound-effect.mp3", "saw_gasp", "meme"),
    AudioSpec("gta-v-death-sound-effect-102.mp3", "gta_wasted", "meme"),
    AudioSpec("are-baap-re-yaad-aya.mp3", "yaad_aya", "meme"),
    AudioSpec("iss-sajjan-ko-kya-takleef-hai-bhai.mp3", "takleef", "meme"),
)


def apply_loop_edge_fade(mp3_path: Path, work_dir: Path) -> float:
    info = ffprobe_info(mp3_path)
    dur = info["duration"]
    fade_len = min(0.012, dur * 0.05)
    fade_start = max(0.0, dur - fade_len)
    tmp_out = work_dir / f"{mp3_path.stem}_looped.mp3"
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(mp3_path),
            "-af", f"afade=t=in:st=0:d={fade_len:.3f},afade=t=out:st={fade_start:.3f}:d={fade_len:.3f}",
            "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k",
            str(tmp_out),
        ],
        check=True,
    )
    shutil.move(str(tmp_out), str(mp3_path))
    return ffprobe_info(mp3_path)["duration"]


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / "assets" / "sounds"
    out_dir.mkdir(parents=True, exist_ok=True)

    candidates = [
        repo_root / "troll_sound_2.zip",
        Path.home() / "Downloads" / "troll_sound_2.zip",
    ]
    zip_path = next((p for p in candidates if p.is_file()), None)
    if not zip_path:
        raise FileNotFoundError("Could not find troll_sound_2.zip in workspace or ~/Downloads")

    print(f"Using archive: {zip_path}")
    results = []

    with tempfile.TemporaryDirectory(prefix="kalesh_pack2_") as tmp_str:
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
                if not base:
                    continue
                dst = extract_dir / base
                with zf.open(member, "r") as src_f, open(dst, "wb") as dst_f:
                    shutil.copyfileobj(src_f, dst_f)
                extracted_map[base] = dst

        for spec in PACK2_SPECS:
            dst_file = out_dir / f"{spec.target_key}.mp3"
            if dst_file.is_file():
                info = ffprobe_info(dst_file)
                results.append({
                    "key": spec.target_key,
                    "category": spec.category,
                    "raw_duration": info["duration"],
                    "duration": info["duration"],
                    "size_kb": dst_file.stat().st_size / 1024.0,
                    "skipped": True,
                })
                continue

            if spec.source_name not in extracted_map:
                raise RuntimeError(f"Missing {spec.source_name} in {zip_path}")

            res = process_spec(spec, extracted_map[spec.source_name], dst_file, work_dir)
            if spec.target_key == "wedding_band":
                res["duration"] = apply_loop_edge_fade(dst_file, work_dir)
                res["size_kb"] = dst_file.stat().st_size / 1024.0
            res["skipped"] = False
            results.append(res)

    print(f"\nPack 2 Summary ({len(results)} clips):")
    for r in results:
        tag = "EXIST" if r["skipped"] else "NEW  "
        print(f"  [{tag}] {r['key'] + '.mp3':<22} ({r['category']:<5}) -> {r['duration']:.3f}s ({r['size_kb']:.1f} KB)")

    all_mp3s = sorted(out_dir.glob("*.mp3"))
    print(f"\nTotal MP3 count in assets/sounds/: {len(all_mp3s)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
