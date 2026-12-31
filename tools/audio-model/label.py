# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "torch"]
# ///
"""Labels recordings for the juggling detector, with Audacity as the editor.

A label is a span of a recording marked `juggling` or `idle`; whatever is in
neither is left out of training. They live in labels.json. Audacity reads and
writes spans as a label track (File > Import/Export > Labels), a text file of
`start<TAB>end<TAB>text` lines, which is the format every command here speaks.

    uv run label.py propose <recording>          # the current model's guess
    uv run label.py motion <video> --box X:Y:W:H # from movement in the video
    uv run label.py show <recording>             # what labels.json holds
    uv run label.py save <recording> <track.txt> # a corrected track, into labels.json

The loop for a new recording: `propose` (or `motion`) writes a track next to
it, you open both in Audacity and drag the edges to where the juggling really
starts and stops, export the labels, and `save` them. A recording is named by
its path; it has to sit in one of the folders dataset.SOURCES lists.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

import dataset

Span = tuple[float, float, str]
# Left unlabelled on both sides of a boundary nobody placed by hand: a
# proposal is only roughly right there.
MARGIN = 0.5


def key_for(path: Path) -> str:
    """A recording's name in labels.json: its source's prefix and its path below it."""
    resolved = path.expanduser().resolve()
    for prefix, root in dataset.SOURCES.items():
        if resolved.is_relative_to(root.resolve()):
            return f"{prefix}/{resolved.relative_to(root.resolve())}"
    roots = ", ".join(str(r) for r in dataset.SOURCES.values())
    sys.exit(f"{path} is in none of the recording folders ({roots})")


def read_track(path: Path) -> list[Span]:
    spans = []
    for line in path.read_text().splitlines():
        parts = line.split("\t")
        if len(parts) >= 3 and parts[2].strip() in ("juggling", "idle"):
            spans.append((float(parts[0]), float(parts[1]), parts[2].strip()))
    return spans


def write_track(path: Path, spans: list[Span]) -> None:
    path.write_text("".join(f"{a:.3f}\t{b:.3f}\t{label}\n" for a, b, label in sorted(spans)))
    print(f"wrote {path} ({len(spans)} spans)")


def with_idle(runs: list[tuple[float, float]], duration: float) -> list[Span]:
    """Runs as juggling spans and the gaps between them as idle ones, each
    pulled in by MARGIN from the boundary it shares."""
    spans: list[Span] = []
    edge = 0.0
    for a, b in [*runs, (duration, duration)]:
        gap_start = edge + (MARGIN if edge > 0 else 0)
        gap_end = a - (MARGIN if a < duration else 0)
        if gap_end - gap_start > 0.3:
            spans.append((gap_start, gap_end, "idle"))
        if b - a > 2 * MARGIN + 0.3:
            spans.append((a + MARGIN, b - MARGIN, "juggling"))
        edge = b
    return spans


def propose(args: argparse.Namespace) -> None:
    """The exported model's runs for a recording, as a track to correct."""
    import train

    path = Path(args.recording)
    pcm = dataset.decode(path)
    rows = dataset.extract({"x": pcm}, dataset.CACHE / "work")["x"]
    p = train.exported_predict(rows[:, : dataset.N_MELS])
    runs = train.segments(p, train.output_times(len(p)))
    write_track(path.with_suffix(".labels.txt"), with_idle(runs, len(pcm) / dataset.SAMPLE_RATE))


def shown_size(path: Path) -> tuple[int, int]:
    """A video's width and height as ffmpeg hands its frames over: a phone
    held upright stores them lying down, with a note to turn them."""
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation", "-of", "json", str(path)],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    stream = json.loads(probe)["streams"][0]
    turned = any(round(side.get("rotation", 0)) % 180 for side in stream.get("side_data_list", []))
    size = stream["width"], stream["height"]
    return size[::-1] if turned else size


def motion(args: argparse.Namespace) -> None:
    """Runs from movement in a box of the video: put the box over the air
    above the juggler's head, where only props in flight ever move.

    This is how the long practice session in labels.json was labelled; it
    needs a fixed camera, and a juggler who stays where they are.
    """
    path = Path(args.recording)
    x, y, w, h = (float(v) for v in args.box.split(":"))
    video_w, video_h = shown_size(path)
    # The box is in fractions of the frame, so its shape in pixels depends on the video's.
    fps, width = 15, 150
    height = max(2, int(width * h * video_h / (w * video_w)) // 2 * 2)
    crop = f"crop=iw*{w}:ih*{h}:iw*{x}:ih*{y},scale={width}:{height},format=gray"
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={fps},{crop}", "-f", "rawvideo", "-"],
        check=True,
        capture_output=True,
    ).stdout
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1, height, width).astype(np.int16)
    # How many pixels changed from one frame to the next, then a majority
    # vote over 0.7 s so a single still or busy frame does not flip it.
    moving = (np.abs(np.diff(frames, axis=0)) > 12).sum(axis=(1, 2)) > args.pixels
    votes = np.convolve(moving, np.ones(11), mode="same") > 5
    edges = np.flatnonzero(np.diff(np.r_[0, votes.astype(int), 0]))
    runs = [(a / fps, b / fps) for a, b in zip(edges[::2], edges[1::2])]
    write_track(path.with_suffix(".labels.txt"), with_idle(runs, len(frames) / fps))


def show(args: argparse.Namespace) -> None:
    """The labels a recording already has, as a track to open in Audacity."""
    path = Path(args.recording)
    labels = json.loads(dataset.LABELS.read_text())["files"].get(key_for(path))
    if labels is None:
        sys.exit(f"{key_for(path)} has no labels yet")
    spans = [(a, b, name) for name in ("juggling", "idle") for a, b in labels.get(name, [])]
    write_track(path.with_suffix(".labels.txt"), spans)


def save(args: argparse.Namespace) -> None:
    """A track's spans into labels.json, replacing the recording's old ones."""
    key = key_for(Path(args.recording))
    spans = read_track(Path(args.track))
    if not spans:
        sys.exit(f"{args.track} has no spans labelled 'juggling' or 'idle'")
    doc = json.loads(dataset.LABELS.read_text())
    doc["files"][key] = {
        name: [[round(a, 2), round(b, 2)] for a, b, label in sorted(spans) if label == name]
        for name in ("juggling", "idle")
    }
    dataset.LABELS.write_text(json.dumps(doc, indent=1) + "\n")
    print(f"{key}: {sum(1 for s in spans if s[2] == 'juggling')} juggling, {sum(1 for s in spans if s[2] == 'idle')} idle spans")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)
    for function in (propose, show):
        command = commands.add_parser(function.__name__, help=function.__doc__)
        command.add_argument("recording")
        command.set_defaults(run=function)
    command = commands.add_parser("motion", help=motion.__doc__)
    command.add_argument("recording")
    command.add_argument("--box", required=True, help="x:y:width:height of the box, as fractions of the frame")
    command.add_argument("--pixels", type=int, default=20, help="changed pixels (of 150 across) that count as movement")
    command.set_defaults(run=motion)
    command = commands.add_parser("save", help=save.__doc__)
    command.add_argument("recording")
    command.add_argument("track")
    command.set_defaults(run=save)
    args = parser.parse_args()
    args.run(args)
