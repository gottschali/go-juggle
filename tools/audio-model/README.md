# Audio model

Trains the model behind the Audio Counter: a small network that hears whether
someone is juggling, from which the app times each run. The model and the
code that runs it live in `packages/audio-tracker-core`; this folder is
everything around it: the labels, the training set, training, evaluation and
labelling new recordings.

```
labels.json   where juggling happens in each recording
dataset.py    recordings + labels -> training set (features from the app's own front end)
train.py      evaluate | export
label.py      label a new recording, with Audacity as the editor
```

## Setup

- [uv](https://docs.astral.sh/uv/) (runs the scripts and installs PyTorch for
  them), `ffmpeg`, and the workspace installed (`pnpm install`): features are
  computed by the TypeScript front end, through
  `pnpm --filter @gojuggle/audio-tracker-core run extract-features`.
- The recordings. `labels.json` names them by a prefix and a path:
  `data/` is `packages/audio-tracker-core/data` (in the repo), `videos/` is a
  private folder of practice videos, `~/Videos/Juggling` unless
  `JUGGLING_VIDEOS` says otherwise. A recording that is not there is skipped
  with a message, so the model can be retrained from whatever is at hand.
- Speech to train against, optional but worth having:
  [LibriSpeech dev-clean](https://www.openslr.org/12) (337 MB, CC BY 4.0),
  unpacked into `~/.cache/gojuggle-audio-model/librispeech/`.

`export UV_TORCH_BACKEND=cpu` keeps uv from downloading the GPU build of
PyTorch; the model trains on a CPU in minutes.

## Train and evaluate

```bash
cd tools/audio-model
uv run train.py evaluate   # how good is it? (about 10 minutes)
uv run train.py export     # train on everything, write src/model.json
pnpm --filter @gojuggle/audio-tracker-core run test   # the app agrees with the trainer
```

`evaluate` trains three models, each with a third of the recordings held out,
and scores each on what it did not see: how many of its answers are right, how
many runs it finds, misses or invents, and how far the starts and ends it
gives are from the labelled ones. Copies of a recording (see below) stay on
the same side of the split as the recording itself, and so do all the parts
of a long session and all the videos of one day, which are likely from one
room. It scores the originals and also the noisier, speech and spliced copies
of what was held out, each on its own line.

To see what some labels are worth, `evaluate --without videos/long/` trains
without the recordings whose names start so and scores on the same held-out
ones as `evaluate`. `evaluate --shipped` scores `model.json` as it is: a fair
number only for recordings it was not trained on.

`evaluate --within-session` (and `tune --within-session`) spread a long
session's parts over the folds instead, as the scores were first made: those
numbers are higher because the model has heard the room. Use it only to
compare with old numbers.

The runs of the videos in `videos/long/` were labelled one by one by eye, so
a labelled edge there is the first throw or the last catch itself; elsewhere
the edge is taken to be the middle of the unlabelled stretch around it. Runs
under 2 s in those videos do not count, found or not. `20261003_151423` was
labelled from movement in the video (`label.py motion`), whose edges lag the
sound, so it counts for runs found, missed and false but not for timing.
`tune` prints each setting on two halves of the recordings: choose on `tune`,
confirm on `check`.

`export` writes `packages/audio-tracker-core/src/model.json` with 8-bit
weights, reports what the rounding cost, and stores the answer to a fixed
input, which `detector.test.ts` checks the TypeScript implementation against.
After an export, `replay.test.ts` may need its expectations updated: it pins
what the detector makes of the recordings in `data/`.

The first run of either builds the training set (a few minutes) and caches it
in `~/.cache/gojuggle-audio-model`; it is rebuilt when `labels.json`,
`dataset.py` or the front end changes.

## What the training set is made of

For every labelled recording, `dataset.py` adds:

- the recording itself;
- a copy at another level with broadband noise under it, and one with someone
  talking nearby;
- made-up practice sessions spliced from it: stretches of its juggling cut
  against pauses (its own room, silence, speech, knocks, and its own catches
  one or two at a time). Real recordings are mostly one long run and hold few
  starts and stops; in a spliced session every join is one.

And with no juggling in them at all: speech, and synthetic room noise, hum and
knocks.

A recording longer than six minutes is cut into parts that count as separate
recordings, so part of a long session can be held out while the rest is
trained on.

## Label a recording

A label is a span marked `juggling` or `idle`. Whatever is in neither is left
out of training, which is the right thing for the half second around a start
or stop and for anything nobody has checked.

```bash
uv run label.py propose ~/Videos/Juggling/new.mp4      # the model's guess
# or, with a fixed camera: movement in a box above the juggler's head
uv run label.py motion ~/Videos/Juggling/new.mp4 --box 0.3:0.25:0.4:0.3
```

Either writes `new.labels.txt` beside the recording, an Audacity label track.
Open the recording in Audacity, import the track (File > Import > Labels),
drag the spans to where the juggling really starts (the first throw) and stops
(the last catch), export them (File > Export Other > Export Labels), then:

```bash
uv run label.py save ~/Videos/Juggling/new.mp4 new.labels.txt
```

`uv run label.py show <recording>` writes a recording's current labels as a
track, to look at or correct them. The recording has to be in one of the
folders above so `labels.json` can name it.
