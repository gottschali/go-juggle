"""Builds the training set for the juggling detector.

Decodes every labelled recording to 16 kHz mono, makes noisier copies of it
(speech or broadband noise mixed in, the level changed), adds recordings with
no juggling in them at all (speech, synthetic room noise and knocks), and runs
all of it through the detector's own front end
(packages/audio-tracker-core/scripts/extract-features.ts), so the model is
trained on the features the browser computes.

The result is cached under CACHE: features are only recomputed when the label
file or the front end changes.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "packages" / "audio-tracker-core"
LABELS = Path(__file__).with_name("labels.json")
CACHE = Path(os.environ.get("AUDIO_MODEL_CACHE", "~/.cache/gojuggle-audio-model")).expanduser()
# Where the label file's prefixes point.
SOURCES = {
    "data": CORE / "data",
    "videos": Path(os.environ.get("JUGGLING_VIDEOS", "~/Videos/Juggling")).expanduser(),
}
# LibriSpeech dev-clean, unpacked (https://www.openslr.org/12, CC BY 4.0).
SPEECH = CACHE / "librispeech" / "LibriSpeech" / "dev-clean"

SAMPLE_RATE = 16000
HOP = 256
WINDOW = 512
N_MELS = 32
FRAME_SEC = HOP / SAMPLE_RATE

JUGGLING, IDLE, IGNORE = 1, 0, -1


@dataclass
class Recording:
    """One recording's frames, ready to train on."""

    name: str
    # The source recording this was made from: copies of one recording share
    # a group, so they never end up on both sides of a train/validation split.
    group: str
    features: np.ndarray  # (frames, N_MELS)
    onsets: np.ndarray  # (frames,)
    labels: np.ndarray  # (frames,), JUGGLING / IDLE / IGNORE
    # True for the unmodified recording, the one validation is scored on.
    original: bool


def frame_times(n: int) -> np.ndarray:
    """The time at the middle of each frame's window, in seconds."""
    return (np.arange(n) * HOP + WINDOW / 2) / SAMPLE_RATE


def decode(path: Path) -> np.ndarray:
    """A recording as 16 kHz mono float32."""
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "f32le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(out, dtype=np.float32).copy()


def frame_labels(n: int, spans: dict[str, list[list[float]]]) -> np.ndarray:
    labels = np.full(n, IGNORE, dtype=np.int8)
    t = frame_times(n)
    for key, value in (("idle", IDLE), ("juggling", JUGGLING)):
        for start, end in spans.get(key, []):
            labels[(t >= start) & (t <= end)] = value
    return labels


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x.astype(np.float64) ** 2)) + 1e-9)


def db(gain_db: float) -> float:
    return 10 ** (gain_db / 20)


# synthetic_idle's levels were chosen when pink_noise was peak-normalised, which
# left it about this much louder in peak than in RMS.
PEAK_TO_RMS = 3.0


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    spectrum = np.fft.rfft(rng.standard_normal(n))
    spectrum /= np.sqrt(np.maximum(np.arange(len(spectrum)), 1))
    x = np.fft.irfft(spectrum, n)
    return (x / rms(x)).astype(np.float32)  # unit RMS, so a level in dB is a level


class Speech:
    """Utterances from LibriSpeech, by speaker, to mix in or use on their own."""

    def __init__(self) -> None:
        self.speakers = sorted(p.name for p in SPEECH.iterdir()) if SPEECH.is_dir() else []

    def available(self) -> bool:
        return bool(self.speakers)

    def clip(self, n: int, rng: np.random.Generator, speakers: list[str]) -> np.ndarray:
        """n samples of speech, with the pauses between utterances a talker leaves."""
        parts: list[np.ndarray] = []
        total = 0
        while total < n:
            speaker = speakers[rng.integers(len(speakers))]
            files = sorted((SPEECH / speaker).rglob("*.flac"))
            parts.append(decode(files[rng.integers(len(files))]))
            parts.append(np.zeros(int(rng.uniform(0.2, 2.0) * SAMPLE_RATE), dtype=np.float32))
            total += len(parts[-1]) + len(parts[-2])
        return np.concatenate(parts)[:n]


def synthetic_idle(kind: int, seconds: float, rng: np.random.Generator) -> np.ndarray:
    """Audio with no juggling in it: a quiet room, hiss, hum, the odd knock."""
    n = int(seconds * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    floor = db(rng.uniform(-80, -50)) * rng.standard_normal(n)
    if kind == 0:  # a quiet room
        x = floor
    elif kind == 1:  # steady broadband noise, drifting in level
        level = db(rng.uniform(-45, -20)) * (1 + 0.5 * np.sin(2 * np.pi * rng.uniform(0.05, 0.3) * t))
        x = floor + level * pink_noise(n, rng) / PEAK_TO_RMS
    elif kind == 2:  # mains hum and a whine
        x = floor + db(rng.uniform(-40, -20)) * (
            np.sin(2 * np.pi * 50 * t) + 0.5 * np.sin(2 * np.pi * 150 * t)
        ) + db(rng.uniform(-50, -30)) * np.sin(2 * np.pi * rng.uniform(300, 4000) * t)
    else:  # knocks and thumps at irregular, mostly long, intervals
        x = floor + db(rng.uniform(-50, -30)) * pink_noise(n, rng) / PEAK_TO_RMS
        at = rng.uniform(0.5, 3.0)
        while at < seconds - 0.5:
            length = int(rng.uniform(0.02, 0.25) * SAMPLE_RATE)
            burst = rng.standard_normal(length) * np.exp(-np.arange(length) / (length / 4))
            start = int(at * SAMPLE_RATE)
            x[start : start + length] += db(rng.uniform(-25, -3)) * burst[: n - start]
            # Mostly well apart; now and then two or three in quick succession.
            at += rng.uniform(0.15, 0.5) if rng.random() < 0.25 else rng.uniform(1.2, 6.0)
    return np.clip(x, -1, 1).astype(np.float32)


def fade(x: np.ndarray, seconds: float = 0.03) -> np.ndarray:
    """x with its two ends faded, so a splice does not click."""
    n = min(int(seconds * SAMPLE_RATE), len(x) // 2)
    ramp = np.linspace(0, 1, n, dtype=np.float32)
    x = x.copy()
    x[:n] *= ramp
    x[len(x) - n :] *= ramp[::-1]
    return x


# A stretch of juggling shorter than this is not cut into made-up sessions.
MIN_SPLICE_RUN_SEC = 0.8


def splice(
    clean: np.ndarray,
    spans: dict[str, list[list[float]]],
    rng: np.random.Generator,
    speech: Speech,
    speakers: list[str],
) -> tuple[np.ndarray, dict[str, list[list[float]]]]:
    """A made-up practice session from one recording: stretches of its juggling
    cut against pauses of every kind.

    Real recordings are mostly one long run, so they hold few moments where
    juggling starts or stops. Here every join is one, and its time is known
    exactly, which is what teaches the model where a run's edges are rather
    than only whether there is juggling somewhere nearby.
    """
    samples = lambda seconds: int(seconds * SAMPLE_RATE)
    runs = [(a + 0.2, b - 0.2) for a, b in spans["juggling"] if b - a > MIN_SPLICE_RUN_SEC]
    idles = [(a, b) for a, b in spans.get("idle", []) if b - a > 1.0]
    level = rms(np.concatenate([clean[samples(a) : samples(b)] for a, b in runs]))
    # The recording's own noise floor, so a catch pasted into a pause does not
    # step the background up and down around itself.
    if idles:
        floor = rms(np.concatenate([clean[samples(a) : samples(b)] for a, b in idles]))
    else:
        blocks = clean[: len(clean) // 800 * 800].reshape(-1, 800)
        floor = float(np.percentile(np.sqrt((blocks.astype(np.float64) ** 2).mean(axis=1)), 5)) + 1e-9

    def stray_catches(seconds: float) -> np.ndarray:
        """The recording's own catches, but only one or two at a time with
        seconds between them: what a dropped ball, a pick-up or a single
        throw sounds like. Catch sounds alone are not juggling; a run is."""
        n = samples(seconds)
        out = (floor * rng.standard_normal(n)).astype(np.float32)
        at = rng.uniform(0.2, 2.0)
        while at < seconds - 0.5:
            a, b = runs[rng.integers(len(runs))]
            length = min(b - a, rng.uniform(0.1, 0.45))
            start = rng.uniform(a, b - length)
            piece = fade(clean[samples(start) : samples(start + length)], 0.01)
            out[samples(at) : samples(at) + len(piece)] += piece[: n - samples(at)]
            at += length + rng.uniform(1.0, 4.0)
        return out

    def pause(seconds: float) -> np.ndarray:
        n = samples(seconds)
        kind = rng.integers(7)
        if kind >= 5:
            return stray_catches(seconds)
        # The recording's own room between runs, from a pause long enough to
        # fill this one: repeating a short one would click at every repeat.
        fits = [(a, b) for a, b in idles if b - a >= seconds]
        if kind == 0 and fits:
            a, b = fits[rng.integers(len(fits))]
            start = a + rng.uniform(0, b - a - seconds)
            return clean[samples(start) : samples(start) + n]
        if kind == 1 and speakers:
            talk = speech.clip(n, rng, speakers)
            return talk * (level / rms(talk)) * db(-rng.uniform(0, 15))
        if kind == 2:  # knocks: a dropped ball, a door
            return synthetic_idle(3, seconds, rng) * min(1.0, level * 10)
        if kind == 3:
            return synthetic_idle(1, seconds, rng) * min(1.0, level * 10)
        return synthetic_idle(0, seconds, rng)

    parts: list[np.ndarray] = []
    labels: dict[str, list[list[float]]] = {"juggling": [], "idle": []}
    at = 0.0
    margin = 0.15  # left unlabelled on both sides of a join

    def add(piece: np.ndarray, label: str) -> None:
        nonlocal at
        seconds = len(piece) / SAMPLE_RATE
        parts.append(fade(piece.astype(np.float32)))
        if seconds > 2 * margin:
            labels[label].append([at + margin, at + seconds - margin])
        at += seconds

    add(pause(rng.uniform(1, 5)), "idle")
    for _ in range(rng.integers(2, 6)):
        a, b = runs[rng.integers(len(runs))]
        # Short runs as often as long ones: a flash of a few catches counts.
        seconds = min(b - a, float(np.exp(rng.uniform(np.log(1.2), np.log(15)))))
        start = rng.uniform(a, max(a, b - seconds))
        add(clean[samples(start) : samples(start + seconds)], "juggling")
        add(pause(float(np.exp(rng.uniform(np.log(1.0), np.log(10))))), "idle")
    session = np.concatenate(parts)

    # Half the time something runs under the whole session, so a join is not
    # simply the moment the background changes.
    under = rng.integers(4)
    if under == 0:
        session = session + level * db(-rng.uniform(8, 25)) * pink_noise(len(session), rng)
    elif under == 1 and speakers:
        talk = speech.clip(len(session), rng, speakers)
        session = session + talk * (level / rms(talk)) * db(-rng.uniform(5, 20))
    return np.clip(session * db(rng.uniform(-12, 6)), -1, 1).astype(np.float32), labels


def extract(pcm_by_name: dict[str, np.ndarray], work: Path) -> dict[str, np.ndarray]:
    """Runs the TypeScript front end over each clip; returns (frames, N_MELS + 1) arrays."""
    work.mkdir(parents=True, exist_ok=True)
    args: list[str] = []
    for i, pcm in enumerate(pcm_by_name.values()):
        pcm.astype("<f4").tofile(work / f"{i}.pcm")
        args += [str(work / f"{i}.pcm"), str(work / f"{i}.feat")]
    # In batches, to stay under the argument-length limit.
    for i in range(0, len(args), 200):
        subprocess.run(
            ["pnpm", "--silent", "--filter", "@gojuggle/audio-tracker-core", "run", "extract-features", *args[i : i + 200]],
            check=True,
            cwd=ROOT,
        )
    out = {}
    for i, name in enumerate(pcm_by_name):
        out[name] = np.fromfile(work / f"{i}.feat", dtype="<f4").reshape(-1, N_MELS + 1)
        (work / f"{i}.pcm").unlink()
        (work / f"{i}.feat").unlink()
    return out


# A recording longer than this is cut into parts, each a recording of its own.
MAX_PART_SEC = 360.0


def parts(name: str, pcm: np.ndarray, spans: dict[str, list[list[float]]]):
    """A long recording as several shorter ones.

    One practice session can be most of the data. Cut up, some of it can be
    held out while the rest is trained on, which tests the model on new runs
    in a room it knows, next to the short clips' test of rooms it does not.
    """
    seconds = len(pcm) / SAMPLE_RATE
    count = int(np.ceil(seconds / MAX_PART_SEC))
    if count == 1:
        yield name, pcm, spans
        return
    length = seconds / count
    for i in range(count):
        start, end = i * length, (i + 1) * length
        cut = {
            key: [[max(a, start) - start, min(b, end) - start] for a, b in spans.get(key, []) if min(b, end) - max(a, start) > 0.3]
            for key in ("juggling", "idle")
        }
        yield f"{name}@{i}", pcm[int(start * SAMPLE_RATE) : int(end * SAMPLE_RATE)], cut


def cache_key() -> str:
    h = hashlib.sha256()
    for path in (LABELS, Path(__file__), CORE / "src" / "features.ts", CORE / "src" / "fft.ts"):
        h.update(path.read_bytes())
    return h.hexdigest()[:16]


def load(seed: int = 0) -> list[Recording]:
    """Every recording and its copies, from the cache when it is current."""
    cached = CACHE / f"dataset-{cache_key()}.npz"
    if cached.exists():
        z = np.load(cached, allow_pickle=True)
        return list(z["recordings"])

    rng = np.random.default_rng(seed)
    speech = Speech()
    if not speech.available():
        print(f"no speech corpus at {SPEECH}: training without speech (see README.md)")
    spans = json.loads(LABELS.read_text())["files"]

    pcm: dict[str, np.ndarray] = {}
    meta: dict[str, tuple[str, dict, bool]] = {}  # name -> group, spans, original
    # Half the speakers are only ever mixed into juggling recordings, the
    # other half only heard on their own: a held-out speaker stays unheard.
    mixers = speech.speakers[::2]
    soloists = speech.speakers[1::2]

    def add_recording(name: str, clean: np.ndarray, file_spans: dict) -> None:
        level = rms(clean)
        pcm[name] = clean
        meta[name] = (name, file_spans, True)

        # The same recording through a quieter or louder microphone, with
        # broadband noise under it.
        noisy = clean * db(rng.uniform(-18, 6))
        noisy = noisy + rms(noisy) * db(-rng.uniform(5, 20)) * pink_noise(len(clean), rng)
        pcm[name + "#noise"] = np.clip(noisy, -1, 1).astype(np.float32)
        meta[name + "#noise"] = (name, file_spans, False)

        # ... and with someone talking nearby.
        if speech.available():
            talk = speech.clip(len(clean), rng, mixers)
            mixed = clean + talk * (level / rms(talk)) * db(-rng.uniform(3, 15))
            pcm[name + "#speech"] = np.clip(mixed * db(rng.uniform(-12, 6)), -1, 1).astype(np.float32)
            meta[name + "#speech"] = (name, file_spans, False)

        # Made-up sessions cut from it, one per 25 s of its juggling.
        juggling = sum(b - a for a, b in file_spans["juggling"] if b - a > MIN_SPLICE_RUN_SEC)
        for i in range(min(40, int(np.ceil(juggling / 25)))):
            session, session_spans = splice(clean, file_spans, rng, speech, mixers)
            pcm[f"{name}#splice{i}"] = session
            meta[f"{name}#splice{i}"] = (name, session_spans, False)

    for name, file_spans in spans.items():
        prefix, _, rest = name.partition("/")
        path = SOURCES[prefix] / rest
        if not path.exists():
            print(f"skipping {name}: {path} is not there")
            continue
        for part_name, clean, part_spans in parts(name, decode(path), file_spans):
            add_recording(part_name, clean, part_spans)

    # Recordings with no juggling in them.
    whole = lambda seconds: {"idle": [[0.0, seconds]]}
    if speech.available():
        for speaker in soloists:
            seconds = 40.0
            talk = speech.clip(int(seconds * SAMPLE_RATE), rng, [speaker])
            name = f"speech/{speaker}"
            pcm[name] = np.clip(talk * db(rng.uniform(-25, 0)), -1, 1).astype(np.float32)
            meta[name] = (name, whole(seconds), True)
    for i in range(24):
        seconds = 20.0
        name = f"synthetic/{i}"
        pcm[name] = synthetic_idle(i % 4, seconds, rng)
        meta[name] = (name, whole(seconds), True)

    rows = extract(pcm, CACHE / "work")
    recordings = []
    for name, feat in rows.items():
        group, file_spans, original = meta[name]
        recordings.append(
            Recording(
                name=name,
                group=group,
                features=feat[:, :N_MELS].copy(),
                onsets=feat[:, N_MELS].copy(),
                labels=frame_labels(len(feat), file_spans),
                original=original,
            )
        )
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(cached, recordings=np.array(recordings, dtype=object))
    return recordings


if __name__ == "__main__":
    import dataset  # so the cached recordings are pickled under this module's name

    recs = dataset.load()
    frames = sum(len(r.labels) for r in recs)
    juggling = sum(int((r.labels == JUGGLING).sum()) for r in recs)
    idle = sum(int((r.labels == IDLE).sum()) for r in recs)
    print(f"{len(recs)} recordings, {frames * FRAME_SEC / 60:.1f} min")
    print(f"juggling {juggling * FRAME_SEC / 60:.1f} min, idle {idle * FRAME_SEC / 60:.1f} min")
