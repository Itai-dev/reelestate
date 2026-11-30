"""The scroll-through film of an apartment: cuts walking clips into frames and writes the film's index.

  film.py <APT> <light> <clip.mp4> [<clip.mp4> ...]

The clips are given in walking order. Clip k leads from room k to room k+1 of `ROUTES[APT]`, so the
first frame of each clip (and the last frame of the last one) is where a room is reached. Frames go to
public/dw22/films/<APT>/<light>/0001.webp ..., and meta.json lists the frame count, the rooms with
their frame and spot on the plan, and the lightings present.
"""
import json, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
FPS, WIDTH, QUALITY = 12, 1280, 62
ROUTES = {"M11": ["001", "004", "003", "007", "006", "005", "002"]}


def main(apt, light, clips):
    out = ROOT / "public/dw22/films" / apt
    dest = out / light
    dest.mkdir(parents=True, exist_ok=True)
    for old in dest.glob("*.webp"):
        old.unlink()
    route, starts, n = ROUTES[apt], [], 0
    assert len(clips) == len(route) - 1, "one clip per step of the route"
    with tempfile.TemporaryDirectory() as tmp:
        for k, clip in enumerate(clips):
            pat = Path(tmp) / f"{k}-%04d.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", clip, "-vf", f"fps={FPS},scale={WIDTH}:-2:flags=lanczos", str(pat)], check=True)
            frames = sorted(Path(tmp).glob(f"{k}-*.png"))
            if k:  # the first frame repeats the last frame of the clip before
                frames = frames[1:]
            starts.append(n)
            for f in frames:
                n += 1
                Image.open(f).convert("RGB").save(dest / f"{n:04d}.webp", quality=QUALITY, method=6)
    tours = json.loads((HERE / "src/tours.json").read_text())[apt]["views"]
    plans = json.loads((HERE / "src/plans.json").read_text())
    plan = plans[apt] if isinstance(plans, dict) else next(p for p in plans if p.get("id") == apt)
    marks = [{"n": r, "at": (starts[i] if i < len(starts) else n - 1), "cam": tours[r]["cam"]} for i, r in enumerate(route)]
    meta_path = out / "meta.json"
    lights = json.loads(meta_path.read_text())["lights"] if meta_path.exists() else []
    if light not in lights:
        lights.append(light)
    w, h = Image.open(ROOT / f"public/dw22/plans/{apt}.webp").size
    meta_path.write_text(json.dumps({"id": apt, "frames": n, "fps": FPS, "lights": lights, "plan": {"w": w, "h": h}, "marks": marks}, indent=1) + "\n")
    size = sum(f.stat().st_size for f in dest.glob("*.webp"))
    print(f"{apt} {light}: {n} frames, {size / 1e6:.1f} MB; rooms at {[m['at'] for m in marks]}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
