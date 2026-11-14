# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "torch"]
# ///
"""Trains the juggling detector and writes it where the browser loads it.

    uv run train.py evaluate   # leave-recordings-out validation, prints a report
    uv run train.py tune       # try segmenter settings on evaluate's predictions
    uv run train.py export     # train on everything, write the model

The model is a small 1-D convolutional network over the front end's frames
(see packages/audio-tracker-core/src/features.ts). About eight times a second
it says how likely it is that someone is juggling in the two seconds of audio
around that moment. `segments` below turns that stream into runs with a start
and an end; packages/audio-tracker-core/src/segmenter.ts is the same rule in
TypeScript.
"""

from __future__ import annotations

import base64
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from torch import nn

import dataset
from dataset import FRAME_SEC, HOP, IDLE, IGNORE, JUGGLING, N_MELS, SAMPLE_RATE, WINDOW, Recording

MODEL_PATH = dataset.CORE / "src" / "model.json"

# (output channels, kernel, stride) per layer. The first three halve the frame
# rate each, so the network answers every 8 frames (128 ms).
LAYERS = [(16, 5, 2), (16, 5, 2), (24, 5, 2), (24, 5, 1), (24, 5, 1), (24, 5, 1)]
STRIDE = int(np.prod([s for _, _, s in LAYERS]))


def receptive_field() -> int:
    field, jump = 1, 1
    for _, kernel, stride in LAYERS:
        field += (kernel - 1) * jump
        jump *= stride
    return field


FIELD = receptive_field()


def output_times(n_outputs: int) -> np.ndarray:
    """The moment each output speaks about: the middle of the frames it saw."""
    center_frame = np.arange(n_outputs) * STRIDE + (FIELD - 1) / 2
    return (center_frame * HOP + WINDOW / 2) / SAMPLE_RATE


class Detector(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        blocks: list[nn.Module] = []
        channels = N_MELS
        for out, kernel, stride in LAYERS:
            blocks += [nn.Conv1d(channels, out, kernel, stride), nn.BatchNorm1d(out), nn.ReLU()]
            channels = out
        self.body = nn.Sequential(*blocks)
        self.head = nn.Conv1d(channels, 1, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """(batch, frames, mels) -> (batch, outputs) logits."""
        return self.head(self.body(x.transpose(1, 2))).squeeze(1)


def output_labels(labels: np.ndarray) -> np.ndarray:
    """The frame labels at the moments the outputs speak about."""
    n = (len(labels) - FIELD) // STRIDE + 1
    if n <= 0:
        return np.zeros(0, dtype=np.int8)
    centers = (np.arange(n) * STRIDE + (FIELD - 1) // 2).astype(int)
    return labels[centers]


# ---------------------------------------------------------------- training --

CROP = FIELD + STRIDE * 47  # about 8 s of audio, 48 outputs


def crops(recordings: list[Recording], rng: np.random.Generator, count: int):
    """Random crops, drawn so juggling and idle audio are seen about equally."""
    usable = [r for r in recordings if len(r.labels) >= FIELD]
    idle_share = np.array([(output_labels(r.labels) == IDLE).mean() if len(r.labels) >= FIELD else 0 for r in usable])
    length = np.array([len(r.labels) for r in usable], dtype=float)
    # Half the crops by length, half by how much idle audio a recording has.
    p = 0.5 * length / length.sum() + 0.5 * (idle_share * length) / (idle_share * length).sum()
    for index in rng.choice(len(usable), size=count, p=p):
        r = usable[index]
        x = np.zeros((CROP, N_MELS), dtype=np.float32)
        y = np.full(CROP, IGNORE, dtype=np.int8)
        take = min(CROP, len(r.labels))
        start = rng.integers(0, len(r.labels) - take + 1)
        x[:take] = r.features[start : start + take]
        y[:take] = r.labels[start : start + take]
        yield x, output_labels(y)


def train(recordings: list[Recording], seed: int = 0, epochs: int = 30, log: bool = False) -> Detector:
    torch.set_num_threads(2)
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    model = Detector()
    steps_per_epoch, batch = 150, 32
    optimizer = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-3)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, max_lr=3e-3, total_steps=epochs * steps_per_epoch)
    for epoch in range(epochs):
        model.train()
        total = 0.0
        for _ in range(steps_per_epoch):
            xs, ys = zip(*crops(recordings, rng, batch))
            x = torch.from_numpy(np.stack(xs))
            y = torch.from_numpy(np.stack(ys))
            # A little level and spectral jitter, on top of the copies dataset.py makes.
            x = x * (1 + 0.1 * torch.randn(x.shape[0], 1, 1)) + 0.1 * torch.randn(x.shape[0], 1, N_MELS)
            logits = model(x)
            mask = y != IGNORE
            loss = nn.functional.binary_cross_entropy_with_logits(logits[mask], (y[mask] == JUGGLING).float())
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            schedule.step()
            total += loss.item()
        if log:
            print(f"epoch {epoch + 1:2d}  loss {total / steps_per_epoch:.4f}", flush=True)
    return model.eval()


@torch.no_grad()
def predict(model: Detector, features: np.ndarray) -> np.ndarray:
    """P(juggling) for each output over a whole recording."""
    if len(features) < FIELD:
        return np.zeros(0, dtype=np.float32)
    return torch.sigmoid(model(torch.from_numpy(features[None]))).numpy()[0]


# ------------------------------------------------------------ segmentation --


@dataclass(frozen=True)
class SegmenterConfig:
    """The rule that turns the probability stream into runs. Mirrored in segmenter.ts."""

    threshold: float = 0.5
    # A run starts once this many outputs in a row are above the threshold...
    on_outputs: int = 4
    # ...and ends once this many in a row are below it.
    off_outputs: int = 8
    # Runs shorter than this are dropped, seconds.
    min_run_sec: float = 1.0


def segments(p: np.ndarray, times: np.ndarray, cfg: SegmenterConfig = SegmenterConfig()) -> list[tuple[float, float]]:
    half = STRIDE * FRAME_SEC / 2
    runs: list[tuple[float, float]] = []
    active = False
    above = below = 0
    start = 0.0
    for i, value in enumerate(p):
        if value >= cfg.threshold:
            above += 1
            below = 0
            if not active and above >= cfg.on_outputs:
                active = True
                start = times[i - cfg.on_outputs + 1] - half
        else:
            below += 1
            above = 0
            if active and below >= cfg.off_outputs:
                active = False
                runs.append((start, times[i - cfg.off_outputs + 1] - half))
    if active:
        last = len(p) - below
        runs.append((start, times[last - 1] + half))
    return [(a, b) for a, b in runs if b - a >= cfg.min_run_sec]


# -------------------------------------------------------------- evaluation --


def folds(recordings: list[Recording], k: int = 3) -> list[set[str]]:
    """Held-out groups per fold: every recording is held out once. A long
    session's parts (dataset.parts) land in different folds, so each fold
    tests new runs in a room the model has heard as well as new rooms."""
    groups = sorted({r.group for r in recordings})
    session_parts = [g for g in groups if "@" in g]
    rest = [g for g in groups if "@" not in g]
    np.random.default_rng(1).shuffle(rest)
    return [set(session_parts[i::k]) | set(rest[i::k]) for i in range(k)]


def true_runs(labels: np.ndarray) -> list[tuple[float, float]]:
    t = dataset.frame_times(len(labels))
    on = (labels == JUGGLING).astype(int)
    edges = np.flatnonzero(np.diff(np.r_[0, on, 0]))
    return [(t[a], t[b - 1]) for a, b in zip(edges[::2], edges[1::2])]


PREDICTIONS = dataset.CACHE / "held-out-predictions.npz"


def held_out_predictions() -> dict[str, np.ndarray]:
    """P(juggling) for every original recording, from a model that never saw
    it. Saved, so `tune` can try segmenter settings without training again."""
    recordings = dataset.load()
    predictions: dict[str, np.ndarray] = {}
    for index, held_out in enumerate(folds(recordings)):
        model = train([r for r in recordings if r.group not in held_out], seed=index)
        for r in recordings:
            if r.group in held_out and r.original:
                predictions[r.name] = predict(model, r.features)
        print(f"fold {index}: held out {len(held_out)} recordings", flush=True)
    np.savez_compressed(PREDICTIONS, **predictions)
    return predictions


@dataclass
class RunScore:
    found: int = 0
    missed: int = 0
    # Extra pieces a true run came out in.
    split: int = 0
    false_runs: int = 0
    false_sec: float = 0.0
    idle_sec: float = 0.0
    start_errors: list[float] | None = None
    end_errors: list[float] | None = None

    def summary(self) -> str:
        def spread(errors: list[float]) -> str:
            e = np.array(errors)
            return f"median {np.median(e):+.2f} s, 90% within {np.percentile(np.abs(e), 90):.2f} s"

        return (
            f"found {self.found}, missed {self.missed}, split {self.split}, "
            f"false {self.false_runs} ({self.false_sec:.0f} s of {self.idle_sec / 60:.0f} min idle) | "
            f"start {spread(self.start_errors)} | end {spread(self.end_errors)}"
        )


def score_runs(recordings: list[Recording], predictions: dict[str, np.ndarray], cfg: SegmenterConfig) -> RunScore:
    """How the runs `cfg` makes of the predictions compare with the labelled ones."""
    score = RunScore(start_errors=[], end_errors=[])
    for r in recordings:
        if r.name not in predictions:
            continue
        p = predictions[r.name]
        predicted = segments(p, output_times(len(p)), cfg)
        truth = true_runs(r.labels)
        t = dataset.frame_times(len(r.labels))
        score.idle_sec += (r.labels == IDLE).sum() * FRAME_SEC
        for a, b in predicted:
            if not any(min(b, tb) > max(a, ta) for ta, tb in truth):
                # A run where the labels say idle (not merely unlabelled).
                span = r.labels[(t >= a) & (t <= b)]
                if len(span) and (span == IDLE).mean() > 0.5:
                    score.false_runs += 1
                    score.false_sec += b - a
        for ta, tb in truth:
            hits = [(a, b) for a, b in predicted if min(b, tb) > max(a, ta)]
            if not hits:
                score.missed += 1
                continue
            score.found += 1
            score.split += len(hits) - 1
            # Boundary errors only where there is idle audio on the other side.
            # The stretch left unlabelled between the two is centred on the
            # real boundary, so that is what the run's edge is measured from.
            before = t[(t < ta) & (t > ta - 1.5) & (r.labels == IDLE)]
            after = t[(t > tb) & (t < tb + 1.5) & (r.labels == IDLE)]
            if len(before):
                score.start_errors.append(hits[0][0] - (before[-1] + ta) / 2)
            if len(after):
                score.end_errors.append(hits[-1][1] - (tb + after[0]) / 2)
    return score


def evaluate() -> None:
    recordings = dataset.load()
    predictions = held_out_predictions()
    confusion: dict[str, np.ndarray] = {}
    for r in recordings:
        if r.name not in predictions:
            continue
        p = predictions[r.name]
        y = output_labels(r.labels)
        mask = y != IGNORE
        c = np.zeros((2, 2), dtype=int)  # [truth][prediction]
        np.add.at(c, (y[mask], (p[mask] >= 0.5).astype(int)), 1)
        kind = r.name.split("/")[0] + ("-session" if "@" in r.name else "")
        for key in ("all", kind):
            confusion[key] = confusion.get(key, 0) + c

    def rates(c: np.ndarray) -> str:
        minutes = lambda n: n * STRIDE * FRAME_SEC / 60
        return (
            f"juggling recognised {c[1, 1] / max(1, c[1].sum()):6.1%}   idle recognised {c[0, 0] / max(1, c[0].sum()):6.1%}"
            f"   ({minutes(c[1].sum()):.1f} / {minutes(c[0].sum()):.1f} min)"
        )

    print("\nPer output (128 ms), on recordings the model was not trained on:")
    for kind, c in sorted(confusion.items()):
        print(f"  {kind:<15} {rates(c)}")
    print("\nRuns, with the segmenter's defaults:")
    print("  " + score_runs(recordings, predictions, SegmenterConfig()).summary())


def tune() -> None:
    """Tries segmenter settings on the saved held-out predictions (run
    `evaluate` first) and prints how each does. The defaults in
    SegmenterConfig and segmenter.ts are picked from this table by hand."""
    recordings = dataset.load()
    predictions = dict(np.load(PREDICTIONS))
    print("threshold on off | runs")
    for threshold in (0.3, 0.5, 0.7):
        for on in (2, 4, 6):
            for off in (4, 8, 12):
                cfg = SegmenterConfig(threshold=threshold, on_outputs=on, off_outputs=off)
                print(f"   {threshold:.1f}    {on}  {off:2d} | {score_runs(recordings, predictions, cfg).summary()}")


# ------------------------------------------------------------------ export --


def probe_input() -> np.ndarray:
    """A fixed, formula-made input the TypeScript tests can rebuild exactly."""
    i = np.arange(FIELD + 2 * STRIDE)[:, None]
    m = np.arange(N_MELS)[None, :]
    return (2 * np.sin(0.37 * i + 1.3 * m) + np.cos(0.011 * i * m)).astype(np.float32)


def export() -> None:
    recordings = dataset.load()
    model = train(recordings, seed=0, log=True)
    layers = []
    weights: list[np.ndarray] = []
    biases: list[np.ndarray] = []

    def add(weight: np.ndarray, bias: np.ndarray, stride: int, relu: bool) -> None:
        # Eight bits a weight: each layer's weights as whole steps of its own
        # scale, the largest one at 127. The biases stay float, there are few.
        scale = float(np.abs(weight).max()) / 127
        out, channels, kernel = weight.shape
        layers.append({"in": channels, "out": out, "kernel": kernel, "stride": stride, "relu": relu, "scale": scale})
        weights.append(np.round(weight / scale).astype(np.int8).ravel())
        biases.append(bias.astype("<f4"))

    convs = [m for m in model.body if isinstance(m, nn.Conv1d)]
    norms = [m for m in model.body if isinstance(m, nn.BatchNorm1d)]
    for conv, norm in zip(convs, norms):
        # Fold the batch norm into the convolution: one multiply-add at run time.
        fold = (norm.weight / torch.sqrt(norm.running_var + norm.eps)).detach()
        weight = (conv.weight.detach() * fold[:, None, None]).numpy()
        bias = ((conv.bias.detach() - norm.running_mean) * fold + norm.bias.detach()).numpy()
        add(weight, bias, conv.stride[0], True)
    add(model.head.weight.detach().numpy(), model.head.bias.detach().numpy(), 1, False)

    spec = {
        "nMels": N_MELS,
        "receptiveField": FIELD,
        "stride": STRIDE,
        "layers": layers,
        # int8, per layer as [out][in][kernel]; a weight is its byte times the layer's scale.
        "weights": base64.b64encode(np.concatenate(weights).tobytes()).decode(),
        # float32 little-endian, per layer.
        "biases": base64.b64encode(np.concatenate(biases).tobytes()).decode(),
    }
    # The logits for probe_input(), from the weights as written: see detector.test.ts.
    spec["probeExpected"] = [round(float(v), 5) for v in exported_logits(probe_input(), spec)]
    MODEL_PATH.write_text(json.dumps(spec, indent=1) + "\n")
    print(f"wrote {MODEL_PATH} ({sum(len(w) for w in weights)} weights)")

    # What rounding the weights cost, over every recording.
    changed = total = 0
    worst = 0.0
    for r in recordings:
        if not r.original or len(r.features) < FIELD:
            continue
        exact = predict(model, r.features)
        rounded = exported_predict(r.features)
        worst = max(worst, float(np.abs(exact - rounded).max()))
        changed += int(((exact >= 0.5) != (rounded >= 0.5)).sum())
        total += len(exact)
    print(f"8-bit weights: largest change in P(juggling) {worst:.3f}, {changed} of {total} answers changed sides")


@torch.no_grad()
def exported_logits(features: np.ndarray, spec: dict | None = None) -> np.ndarray:
    """The exported model's logits per output: what the browser computes."""
    spec = spec or json.loads(MODEL_PATH.read_text())
    weights = np.frombuffer(base64.b64decode(spec["weights"]), dtype=np.int8)
    biases = np.frombuffer(base64.b64decode(spec["biases"]), dtype="<f4")
    x = torch.from_numpy(features[None]).transpose(1, 2)
    w = b = 0
    for layer in spec["layers"]:
        size = layer["out"] * layer["in"] * layer["kernel"]
        weight = weights[w : w + size].astype(np.float32) * np.float32(layer["scale"])
        weight = torch.from_numpy(weight.reshape(layer["out"], layer["in"], layer["kernel"]))
        bias = torch.from_numpy(biases[b : b + layer["out"]].copy())
        w += size
        b += layer["out"]
        if x.shape[2] < layer["kernel"]:
            return np.zeros(0, dtype=np.float32)
        x = nn.functional.conv1d(x, weight, bias, stride=layer["stride"])
        if layer["relu"]:
            x = torch.relu(x)
    return x[0, 0].numpy()


def exported_predict(features: np.ndarray) -> np.ndarray:
    """P(juggling) per output from the exported model.json."""
    return 1 / (1 + np.exp(-exported_logits(features)))


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "evaluate":
        evaluate()
    elif command == "tune":
        tune()
    elif command == "export":
        export()
    else:
        print(__doc__)
        sys.exit(2)
