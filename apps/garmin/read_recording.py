# /// script
# requires-python = ">=3.11"
# dependencies = ["fitdecode", "numpy"]
# ///
"""Reads a recording of the wrist and lists its runs.

    uv run read_recording.py recordings/2026-12-27-18-00-00.fit

With `--labelled` it writes the turning of the wrist as JSON instead, with the runs and
catches that were counted by hand. They are in a file next to the recording:

    { "runs": [{ "trick": "441", "start": 75.6, "end": 88.0, "catches": 43 }] }

`load` is for whoever builds a detector on it.
"""

from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path

import fitdecode
import numpy as np


@dataclass
class Lap:
    """A run, or a pause if `trick` is empty. Seconds since the recording began."""

    trick: str
    start: float
    end: float


@dataclass
class Sensor:
    t: np.ndarray  # seconds since the recording began, one per sample
    xyz: np.ndarray  # samples x 3, as the watch wrote them


@dataclass
class Recording:
    sensors: dict[str, Sensor]  # "accel" and "gyro"
    laps: list[Lap]


def load(path: str | Path) -> Recording:
    samples: dict[str, list[np.ndarray]] = {"accel": [], "gyro": []}
    laps: list[Lap] = []
    began = None
    end = 0.0
    with fitdecode.FitReader(path) as reader:
        for m in reader:
            if not isinstance(m, fitdecode.FitDataMessage):
                continue
            sensor = {"accelerometer_data": "accel", "gyroscope_data": "gyro"}.get(m.name)
            if sensor:
                at = m.get_value("timestamp").timestamp() + m.get_value("timestamp_ms") / 1000
                block = [at + np.array(_list(m, "sample_time_offset")) / 1000]
                block += [_axis(m, sensor, axis) for axis in "xyz"]
                n = min(len(column) for column in block)
                samples[sensor].append(np.column_stack([column[:n] for column in block]))
            elif m.name == "lap":
                if began is None:
                    began = m.get_value("start_time").timestamp()
                # Start times are whole seconds, so add up the lengths instead.
                start, end = end, end + m.get_value("total_elapsed_time")
                laps.append(Lap(m.get_value("juggling_trick", fallback="") or "", start, end))
    sensors = {}
    for name, blocks in samples.items():
        if blocks:
            table = np.concatenate(blocks)
            sensors[name] = Sensor(table[:, 0] - (began or table[0, 0]), table[:, 1:])
    return Recording(sensors, laps)


def _list(m: fitdecode.FitDataMessage, field: str) -> list[float]:
    value = m.get_value(field, fallback=None)
    values = value if isinstance(value, (list, tuple)) else [value]
    return [v for v in values if v is not None]


def _axis(m: fitdecode.FitDataMessage, sensor: str, axis: str) -> np.ndarray:
    return np.array(_list(m, f"calibrated_{sensor}_{axis}") or _list(m, f"{sensor}_{axis}"), float)


RATE = 100


def labelled(path: Path) -> dict | None:
    labels = path.with_suffix(".json")
    if not labels.exists():
        return None
    gyro = load(path).sensors["gyro"]
    # At an even rate, as the app gets it.
    t = np.arange(0, gyro.t[-1], 1 / RATE)
    even = np.column_stack([np.interp(t, gyro.t, column) for column in gyro.xyz.T])
    runs = json.loads(labels.read_text())["runs"]
    return {"name": path.stem, "rate": RATE, "gyro": even.round(1).tolist(), "runs": runs}


def main() -> None:
    if sys.argv[1:2] == ["--labelled"]:
        found = [labelled(Path(path)) for path in sys.argv[2:]]
        json.dump([recording for recording in found if recording], sys.stdout)
        return
    for path in sys.argv[1:]:
        recording = load(path)
        print(path)
        for name, s in recording.sensors.items():
            gaps = np.diff(s.t)
            rate = 1 / np.median(gaps)
            print(f"  {name}: {len(s.t)} samples, {rate:.0f} a second, longest gap {gaps.max():.2f} s")
        for lap in recording.laps:
            accel = recording.sensors.get("accel")
            moving = ""
            if accel is not None:
                part = accel.xyz[(accel.t >= lap.start) & (accel.t < lap.end)]
                if len(part):
                    moving = f"  strength {np.linalg.norm(part, axis=1).std():.0f}"
            print(f"  {lap.start:7.1f} s  {lap.end - lap.start:6.1f} s  {lap.trick or '-':12}{moving}")


if __name__ == "__main__":
    main()
