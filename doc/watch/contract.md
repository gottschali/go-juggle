# Open Juggling Log

Draft 1, 27 December 2026. The schemas and examples are [CC0](LICENSE.md): any app
may use them, commercial ones too.

A small contract between anything that records juggling (a watch, a phone) and
anything that keeps it (a practice log, a training site). A recorder that
follows it can send to every log that does, and the other way round.

It has two parts. Each is useful without the other.

1. **The data**: what a practice session and a training plan look like as JSON.
   Also works as a file to export and import, with no server and no account.
2. **The transport**: how a watch is paired with an account, fetches a plan and
   sends a session. Plain HTTPS, no library needed.

Below, the **recorder** is the watch or phone app, the **log** is the service
that keeps the practice.

Little of it is required:

- **A recorder** only has to send sessions. It need not know plans or tricks, and a
  run may be nothing but a time.
- **A log** only has to take sessions. It need not have plans, or even sessions: it
  can store every run on its own, dated `startedAt` plus `at`. It only has to
  remember the session's `id` and the run's `n`, to skip what it already has.

## The data

### Session

Schema: [`session.schema.json`](session.schema.json).
Example: [`examples/session-plan.json`](examples/session-plan.json).

```json
{
  "version": 1,
  "id": "019b60a4-6c1e-7d3a-9a54-0c1f6f1d2b11",
  "startedAt": "2026-12-27T18:05:00+01:00",
  "endedAt": "2026-12-27T18:42:00+01:00",
  "device": { "app": "Juggle Watch", "model": "Fenix 7X Pro", "wrist": "left" },
  "runs": [
    { "n": 1, "at": 95, "trickId": "019a-441", "seconds": 15.2, "catches": 52 }
  ]
}
```

A **run** is one attempt, from the first throw to the drop or the collect.

| Field | Meaning |
| --- | --- |
| `n` | Identifies the run within the session. Every new run gets a higher number than the ones before. Gaps are fine. |
| `at` | When the run started, in seconds after `startedAt`. Without it, a log dates the run with `startedAt` and orders by `n`. |
| `seconds` | How long it lasted. |
| `catches` | All catches of the pattern, whichever hand made them. Catches, not throws: a dropped throw does not count. |
| `handCatches` | Catches of the hand wearing the watch, when that is all the recorder knows. |
| `trickId` | The trick, by the id the log gave it. Other logs do not know this id. |
| `props`, `propType` | How many, and what kind: `ball`, `club`, `ring`. |
| `siteswap` | The pattern, if it has one. |
| `name` | The trick in words, such as Mills Mess. |

A session covers at most a day. After a long break, the next run starts a new one.

A run needs at least one of `seconds`, `catches` and `handCatches`. Send every
one that was measured: the log decides what to show. A run the juggler timed with
a button has only `seconds`. `catches` come from a sensor and may be off by a few,
so a log should not treat them as exact.

**Discarded runs.** The juggler can throw a run away on the watch. It is then never
sent, and its `n` is not used again, which leaves a gap. `n` is not the attempt
number to show: a watch may count attempts per trick, as it likes.

**Both hands or one.** A watch only feels its own wrist. A 20-catch cascade is
10 catches for the watch. So the two numbers have two names, and a recorder never
puts the one-hand count in `catches`. How a log gets from one to the other is up to
the log. In an uneven pattern such as 5340 that takes the `wrist` as well: one hand
makes twice as many catches as the other.

**What was juggled.** All of these fields are optional. Send what you know:

- `trickId` if the log gave the trick one. There it wins over the others. In a file
  for any log, send `name`, `siteswap` or `props` as well.
- `props` nearly always. Even a recorder that knows nothing else can ask for it.
- `siteswap` only where there is one. Many tricks have none, or share it with
  others: Mills Mess is a `3`, like the cascade. That is what `name` is for.

**Unknown tricks.** A log never refuses a run because it does not know the trick, or
because the run does not say. What it does with it is up to the log: ask the juggler,
make a new trick, or keep it as it is. Runs of one session that say the same belong
together. So a recorder keeps two unnamed tricks apart by giving them any names, such
as `Other` and `Other 2`.

**The plan.** `planId` says which plan the juggler had in mind, no more. The log takes
the session even if that plan was changed, practised before or deleted. A session has
one plan, so a recorder starts a new session when the juggler picks another.

### Plan

Schema: [`plan.schema.json`](plan.schema.json).
Example: [`examples/plan.json`](examples/plan.json).

A plan is an ordered list of tricks. Each has a name to show and whatever else
the log knows: `siteswap`, `props`, the `goal`, the juggler's `best`, the `entry`
throws. Next to the plans, `tricks` lists others the juggler may want, such as
the recently practised ones, so that leaving the plan needs no typing. A log
without plans can send `tricks` alone. A trick never practised has no `best`.

### Rules for both

- Ignore fields you don't know. That is how the format grows.
- Anything else goes into `ext`, as any JSON you like, under your domain:
  `"ext": { "example.org": { "regularity": 0.83 } }`. Others may read it.
- What two apps both need should become a field here, so that it has one name and
  one meaning. `siteswap` and `props` are fields for that reason.
- `version` changes only when an old reader would get something wrong.
- Times are RFC 3339 with an offset. Durations are seconds.

## The transport

### Finding the endpoints

A recorder knows a log by its address. `GET https://<log>/.well-known/juggling.json`:

```json
{
  "version": 1,
  "name": "Go Juggle",
  "device_authorization_endpoint": "https://juggle.ch/api/v1/devices/code",
  "token_endpoint": "https://juggle.ch/api/v1/devices/token",
  "plan_endpoint": "https://juggle.ch/api/v1/devices/plan",
  "session_endpoint": "https://juggle.ch/api/v1/devices/sessions"
}
```

A log without plans or tricks to offer leaves out `plan_endpoint`. The recorder then
only sends sessions.

### Pairing

This is the login that TVs use, the OAuth 2.0 Device Authorization Grant
([RFC 8628](https://www.rfc-editor.org/rfc/rfc8628)), with one exception for watches,
below. Nobody types a password on a watch, and the recorder never sees one.

1. The recorder posts its `client_id` to `device_authorization_endpoint` and gets
   a `user_code` for the juggler and a `device_code` for itself.
2. It shows the code and, where it can, opens `verification_uri_complete` on the
   phone.
3. The juggler, signed in to the log, sees which app is asking and what it may do,
   and allows it.
   Opened from the link, that is one tap. Otherwise they type the code.
4. The recorder asks `token_endpoint` every `interval` seconds and gets an
   `access_token`. Next to it, `account` says whose it is: any text that is the same
   each time this account is paired, and differs from every other account's.

Details that matter here:

- Both requests are form-encoded, as in the RFC. The log takes the same fields as a JSON
  object too, for watches that send nothing else.
- The `client_id` is a public name, there is no secret and no registration. The
  log tells the juggler that it is a claim and was not checked.
- Codes use eight letters from `BCDFGHJKLMNPQRSTVWXZ`, live ten minutes, work
  once, and the log limits how often one can be guessed.
- The token may read plans and add sessions, nothing else. It lasts until the
  juggler removes the device in the log.
- While waiting, the answer is a 400 whose `error` says whether to keep asking, to
  ask less often or to stop. A recorder that can read it follows the RFC.
- **The exception.** Some watches may not get to see the body of an error. Such a
  recorder keeps asking every `interval` seconds until the code expires. The RFC wants
  it to stop when the juggler refuses, so this asks in vain for a few minutes. Whether
  it is needed is being tested on a Garmin.
- **Another account.** What was recorded for one account is not sent to another, unless
  the juggler says so. A recorder paired with the same `account` again sends what it
  still holds. Its plans go when the account changes.
- A phone app that already holds the sessions pairs in the same way. It opens the
  link itself.
- A log may also let the juggler make a token by hand, for a recorder where pasting
  one is easier.

### Fetching the plan

`GET plan_endpoint` with `Authorization: Bearer <token>`. The answer is a plan
document. A recorder fetches when it opens and keeps the last one for practice
without a connection. The log remembers when it handed out a plan. That says when the
watch last fetched one, not that the plan arrived.

Keep the answer small: watches have little memory. Aim for under 8 KB. If there is
more, the log leaves out `tricks` first and then the later plans, but never part of a
plan.

### Sending a session

`POST session_endpoint` with `Authorization: Bearer <token>`,
`Content-Type: application/json` and the session document as the body.

What the recorder does:

- Send a run once it can no longer be discarded on the watch. After that, the
  juggler removes it in the log.
- Send at most 50 runs in one request. A longer session goes in pieces with the same
  `id`, in any order. This limit is for requests only, not for files.
- Leave `endedAt` out until the session is over. Then send it with the last runs, so
  that no session stays open for want of one more request.
- Keep a session on the device until the log has answered with a 2xx. After a lost
  answer, send the same request again.

What the log does:

- A session belongs to the account the token was made for. The same `id` sent for
  another account is another session.
- A run it already has, by its `n`, is skipped, whatever the repeat contains. A run
  cannot be changed by sending it again.
- Runs may arrive after `endedAt`. The latest `endedAt` counts, and a request without
  one does not open the session again. Of the other fields the first value counts.
- What the juggler deleted stays deleted when it is sent again.
- A 2xx means that every run of the request is safe. A log takes a request as a whole
  or not at all.
- A session without runs is valid, for example to send `endedAt` alone. A log may
  ignore a session that never gets a run.

| Answer | The recorder |
| --- | --- |
| 2xx | is done with these runs and may delete them |
| 401 | was removed: asks to pair again, keeps the session |
| 408, 429, 5xx, no connection | tries again later, and waits longer each time |
| other 4xx | does not retry, keeps the session, tells the juggler |

**Every answer is `application/json` with an object as its body, errors too.** Some watches report an
answer with an empty body as broken and hide its status. A recorder decides by the
status alone and needs nothing from the body.

## Not in this version

- Raw sensor recordings. Shared, labelled recordings would help everyone's
  detection, but they are large and need their own format.
- Patterns beyond a siteswap string.
- Passing and more than one juggler.
