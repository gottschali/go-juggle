# Garmin app

Times runs, counts their catches, follows the plan from the practice log and sends the
session back. It talks to any log that follows the [contract](../../doc/watch/contract.md).
It is not in Garmin's store yet.

## Build and install

```bash
make install                  # Fenix 7X Pro, connected by USB
make install DEVICE=fr970     # Forerunner 970
```

This needs Java, Python, the Connect IQ SDK with the device's files, and `gio` for the copy.
The first build makes a signing key, which stays out of the repository. The store takes
updates only with the same key, so keep a copy. `make build` only builds. The watch may
list the app with the activities, since it can record one.

There are two versions. `make install` puts "Go Juggle test" on the watch, which can also
[record the wrist](#record-the-wrist). `make package` makes "Go Juggle" for the store, for
every watch in [`manifest.xml`](manifest.xml). Both fit on one watch.
[`prepare.py`](prepare.py) writes what differs.

It connects to juggle.ch. For another log, say which: `make install LOG=https://...`

## Try it with this checkout

```bash
bash try-local.sh
```

A watch goes through the phone, and Garmin's Android app
[refuses](https://forums.garmin.com/developer/connect-iq/f/discussion/370945/how-to-do-a-http-not-https-web-request)
plain http to an address like `192.168.1.12`. So the script uses Tailscale, which gives
this computer an https address for your own devices. The phone needs Tailscale too,
switched on. The certificate puts the computer's Tailscale name in a public list.

Then, on the watch: Back, "Connect". The phone shows a notification that opens the page
where you allow it.

## Buttons

| Button | Does |
| --- | --- |
| Start | starts or ends a run |
| Up, Down | the previous or next trick, not during a run |
| Back | the menu, not during a run |

A run also ends by itself, two to three seconds after the last swing of the wrist. Runs of
fewer than 10 catches need the button, and so does everything the wrist does not swing for.
Either way the time is that of the swings, so it does not matter if the button was late.

The watch buzzes once when a run starts, twice when it ends, and long when the goal is
reached. Changing the trick buzzes its place in the plan, one to four times.

"Finish and send" ends the session and fetches the plans anew. Whatever could not be sent
is kept and goes out when the app opens next. So does a session that was forgotten for
three hours, and one whose plan was changed for another in the menu.

Paired with another account, the watch asks whether to send it what it still holds for the
one before. Without a yes, that waits until the first account is back.

"Worn on" in the settings says which wrist the watch is on, which Garmin does not tell
apps. The practice log needs it for patterns like `5340`, where one hand catches more.

## Garmin Connect

A practice is saved as an activity called "Juggling", from the first run until "Finish and
send" or until the app is closed. After five minutes without a run its clock stops. The
watch adds the heart rate. What else is shown is ours to say, in
[`garmin-connect.xml`](resources/garmin-connect.xml):

| Where | What |
| --- | --- |
| Laps | trick and catches, for every run and every pause |
| Chart | the catches of the run, going up |
| Summary | catches and runs |
| Settings of the app | wrist, and whether to save practice at all |

Garmin has no sport called juggling, so it is listed as "Other". It takes the fields and
settings from the store. Of an app copied over USB it only shows a plain activity with laps, and the
settings are on the watch.

## Counting catches

[`Counter.mc`](source/Counter.mc) counts how often the wrist swings. The watch shows
twice that, for both hands, and sends the count of its own hand. An empty hand swings
too, so for `55500` it counts 3 in 5.

```bash
make count
```

runs it on the recordings that have a label file next to them, called like the recording
but ending in `.json`:

```json
{ "runs": [{ "trick": "441", "start": 75.6, "end": 88.0, "catches": 43, "dropped": true }] }
```

`start` and `end` are seconds of the recording, first throw to last catch. After a drop,
`catches` are those before it. Leave `dropped` out for a run without one.

## Tests

`make test` runs the app's own code in Node, against a log that is made up. Garmin's
simulator is not needed: [`monkey.mjs`](test/monkey.mjs) turns the files into JavaScript.
It covers counting, sessions, sending, pairing and the saved activity, but not the screens.

## Record the wrist

"Record wrist" in the menu records the accelerometer and the gyroscope until it is
switched off or the app is closed. A red dot shows that it is on.

1. Film the practice, with your hands in the picture. The video says when a run really
   began and ended, the button is late.
2. Switch on "Record wrist" and clap once. The clap lines up the video.
3. Practise as usual and write down the tricks in their order. Start is not needed, the
   runs are taken from the video. Walking around and picking up belong to it: the
   detector must learn what is not juggling.
4. Switch it off, connect the watch, and copy the recording:

```bash
make recordings                     # those of today
make recordings SINCE=2026-12-20    # since a day
uv run read_recording.py recordings/*.fit
```

The app does not buzz while it records: the sensors would feel it, and a detector could
learn the buzz instead of the juggling.

A recording takes the place of the usual activity, so it also goes to Garmin Connect, and
from there to whatever is linked to it. Our copies stay out of the repository.

## When it crashes

The watch shows "IQ!". Connect it and look at the end of `GARMIN/Apps/LOGS/CIQ_LOG.YML`,
which names the line.
