import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { makeWatch } from './watch.mjs'

const realFetch = globalThis.fetch
afterEach(() => (globalThis.fetch = realFetch))

const LOG = 'https://log.example'

// A log that answers what `answers` says for the end of an address.
function logThat(answers) {
  globalThis.fetch = async (url) => {
    const [, answer] = Object.entries(answers).find(([path]) => url.endsWith(path))
    const [status, body] = typeof answer === 'function' ? answer() : answer
    return new Response(JSON.stringify(body), { status })
  }
}

function open(watch) {
  const plans = new watch.Plans()
  const outbox = new watch.Outbox()
  return { plans, outbox, session: new watch.Session(plans, outbox) }
}

function run(watch, session, seconds, swings) {
  session.start()
  watch.now += seconds * 1000
  return session.stop(swings)
}

const first = (outbox) => outbox.piece(outbox.waiting()[0])

const plan = (id, ...names) => ({
  id,
  title: id,
  items: names.map((name) => ({ trickId: `id-${name}`, name })),
})

// A wrist that swings `perSecond` times a second between two moments.
function swinging(counter, seconds, from, to, perSecond, strength = 250) {
  for (let second = 0; second < seconds; second++) {
    const turn = Array.from({ length: 100 }, (_, i) => {
      const t = second + i / 100
      return t < from || t >= to ? 0 : strength * Math.sin(2 * Math.PI * perSecond * (t - from))
    })
    counter.add(
      turn.map((v) => v * 0.4),
      turn,
      turn.map((v) => v * -0.2),
    )
  }
  return counter.swings()
}

test('counts the swings of a run', () => {
  const { Counter } = makeWatch({ log: LOG })
  for (const [perSecond, strength] of [
    [1, 250],
    [1.5, 200],
    [2.2, 400],
  ]) {
    const counted = swinging(new Counter(100), 14, 1, 11, perSecond, strength)
    assert.ok(Math.abs(counted - 10 * perSecond) <= 1, `${counted} at ${perSecond} a second`)
  }
  assert.equal(swinging(new Counter(100), 10, 1, 9, 1.5, 60), 0, 'a slow hand does not juggle')
})

test('ends a run when the wrist has stopped swinging', () => {
  const { Counter } = makeWatch({ log: LOG })
  const counter = new Counter(100)
  swinging(counter, 5, 1, 2.5, 1.5)
  assert.equal(counter.isOver(), false, 'picking up props is no run yet')
  assert.equal(counter.length(), null)
  const counted = swinging(counter, 12, 1, 12, 1)
  assert.equal(counter.isOver(), false, 'a slow run goes on')
  swinging(counter, 3, 0, 0, 1)
  assert.equal(counter.isOver(), true)
  swinging(counter, 5, 1, 5, 1.5)
  assert.equal(counter.swings(), counted, 'what follows does not count')
  assert.ok(Math.abs(counter.length() - 11000) <= 1000, `${counter.length()} ms`)
})

test('an empty hand swings, but catches nothing', () => {
  const { Trick } = makeWatch({ log: LOG })
  const inHand = (siteswap) => new Trick({ name: 'x', siteswap }).handCatches(20)
  assert.equal(inHand('55500'), 12)
  assert.equal(inHand('441'), 20)
  assert.equal(inHand('(4,4)'), 20)
  assert.equal(inHand('5340'), 20, 'the hands differ, which is for the log to work out')
  assert.equal(new Trick({ name: 'Mills Mess' }).handCatches(20), 20)
})

test('a run stays with its trick when the plan changes', () => {
  const watch = makeWatch({ log: LOG })
  const { plans, outbox, session } = open(watch)
  plans.store({ plans: [plan('one', 'A', 'B')] })
  session.usePlan()
  assert.equal(session.current().name(), 'A')
  session.move(1)
  session.start()
  plans.store({ plans: [plan('two', 'C')] })
  session.usePlan()
  watch.now += 5000
  session.stop(7)
  session.finish()
  const sent = first(outbox)
  assert.equal(sent.planId, 'one')
  assert.deepEqual(sent.runs, [
    { n: 1, at: 0, seconds: 5, trickId: 'id-B', name: 'B', handCatches: 7 },
  ])
})

test('sends in pieces and keeps what the log has not taken', async () => {
  const watch = makeWatch({ log: LOG })
  const { outbox, session } = open(watch)
  for (let i = 0; i < 25; i++) run(watch, session, 4, -1)
  session.finish()
  run(watch, session, 4, 3)
  session.finish()
  const account = new watch.Account()
  account.connect({ session_endpoint: `${LOG}/sessions` }, 'token', 'me')
  const send = (answers) =>
    new Promise((done) => {
      logThat({ '/sessions': () => answers.shift() ?? [200, {}] })
      new watch.Sender(account, outbox, (text) => text !== 'Sending' && done(text)).start()
    })

  assert.equal(
    await send([
      [200, {}],
      [503, {}],
    ]),
    'Kept, no answer (503)',
  )
  assert.equal(first(outbox).runs[0].n, 21, 'goes on after the piece that arrived')
  assert.equal(
    await send([[422, {}]]),
    'Refused, kept',
    'one refused session does not hold up the next',
  )
  assert.equal(outbox.waiting().length, 1)
  assert.equal(await send([[401, {}]]), 'Kept. Connect first')
  assert.ok(!account.isConnected())
})

test('sends every session once, however often it is asked to', async () => {
  const watch = makeWatch({ log: LOG })
  const { outbox, session } = open(watch)
  for (let i = 0; i < 2; i++) {
    run(watch, session, 4, 3)
    session.finish()
  }
  const account = new watch.Account()
  account.connect({ session_endpoint: `${LOG}/sessions` }, 'token', 'me')
  logThat({ '/sessions': [200, {}] })
  await new Promise((done) => {
    const sender = new watch.Sender(account, outbox, () => sender.isBusy() || done())
    sender.start()
    sender.start()
  })
  assert.equal(outbox.waiting().length, 0)
  assert.equal(new Set(watch.requests.map((r) => r.body.id)).size, 2)
  assert.equal(watch.requests.length, 2)
})

test('pairs even if the watch hides the body of an error', async () => {
  for (const showsErrors of [true, false]) {
    const watch = makeWatch({ log: LOG, showsErrors, speed: 1000 })
    const answers = [
      [400, { error: 'authorization_pending' }],
      [400, { error: 'slow_down' }],
      [200, { access_token: 't' }],
    ]
    logThat({
      '/juggling.json': [
        200,
        {
          name: 'A log',
          device_authorization_endpoint: `${LOG}/code`,
          token_endpoint: `${LOG}/token`,
        },
      ],
      '/code': [
        200,
        {
          device_code: 'd',
          user_code: 'BCDF-GHJK',
          verification_uri: `${LOG}/pair`,
          expires_in: 600,
          interval: 5,
        },
      ],
      '/token': () => answers.shift(),
    })
    const account = new watch.Account()
    const pairing = await new Promise((done) => {
      const pairing = new watch.Pairing(
        account,
        () => pairing.state === pairing.DONE && done(pairing),
      )
      pairing.start()
    })
    assert.equal(pairing.page, 'log.example/pair')
    assert.equal(account.logName(), 'A log')
  }
})

test('a pairing that was left opens nothing on the phone', async () => {
  const watch = makeWatch({ log: LOG })
  const pairing = new watch.Pairing(new watch.Account(), () => {})
  pairing.stop()
  pairing.onAddresses(200, { device_authorization_endpoint: `${LOG}/code` })
  assert.equal(watch.requests.length, 0)
  pairing.onCode(200, {
    user_code: 'BCDF-GHJK',
    device_code: 'd',
    verification_uri: `${LOG}/pair`,
    verification_uri_complete: `${LOG}/pair?user_code=BCDF-GHJK`,
    expires_in: 600,
  })
  assert.equal(watch.opened.length, 0)
})

test('a plan too large to keep can still be practised', () => {
  const watch = makeWatch({ log: LOG })
  const { plans } = open(watch)
  plans.store({ plans: [plan('small', 'a')] })
  plans.store({ plans: [plan('large', ...Array.from({ length: 900 }, (_, i) => `trick ${i}`))] })
  assert.equal(plans.tricks().length, 901)
  assert.equal(new watch.Plans().current().id, 'small')
})

const DAY = 24 * 3600 * 1000

test('the same trick with other props is another one', () => {
  const watch = makeWatch({ log: LOG })
  const { plans, outbox, session } = open(watch)
  const cascade = (propType) => ({ trickId: 'id-3', name: 'Cascade', propType })
  plans.store({ plans: [{ id: 'one', items: [cascade('ball'), cascade('club')] }] })
  session.usePlan()
  run(watch, session, 5, 7)
  session.move(1)
  assert.equal(session.runs().length, 0)
  run(watch, session, 5, 7)
  session.finish()
  assert.deepEqual(
    first(outbox).runs.map((r) => r.propType),
    ['ball', 'club'],
  )
})

test('an empty session does not last until the next day', () => {
  const watch = makeWatch({ log: LOG })
  const { outbox, session } = open(watch)
  run(watch, session, 5, 7)
  session.undo()
  watch.now += 1.04 * DAY
  run(watch, session, 5, 7)
  // Nor does one with runs, in an app that stayed open.
  watch.now += DAY / 2
  run(watch, session, 5, 7)
  session.finish()
  assert.deepEqual(
    [0, 1].map((i) => outbox.piece(outbox.waiting()[i]).runs.map((r) => r.at)),
    [[0], [0]],
  )
})

test('another plan is another session, and what went before a plan belongs to it', () => {
  const watch = makeWatch({ log: LOG })
  const { plans, outbox, session } = open(watch)
  plans.store({ plans: [plan('one', 'A'), plan('two', 'B')], tricks: [{ name: 'C' }] })
  for (const chosen of ['', 'one', '', 'two']) {
    session.choosePlan(chosen)
    run(watch, session, 5, 7)
  }
  session.finish()
  const sent = [0, 1].map((i) => outbox.piece(outbox.waiting()[i]))
  assert.deepEqual(
    sent.map((s) => [s.planId, s.runs.map((r) => r.name).join()]),
    [
      ['one', 'C,A,C'],
      ['two', 'B'],
    ],
  )
})

test('a long practice fits into the memory of the watch', () => {
  const watch = makeWatch({ log: LOG })
  const { plans, outbox, session } = open(watch)
  const items = Array.from({ length: 10 }, (_, i) => ({
    trickId: crypto.randomUUID(),
    name: `A trick with quite a long name, number ${i}`,
    siteswap: '7531',
    props: 4,
    propType: 'ball',
  }))
  plans.store({ plans: [{ id: 'one', items }] })
  session.usePlan()
  for (let i = 0; i < 500; i++) {
    run(watch, session, 14.7, 21)
    session.move(1)
  }
  session.finish()
  assert.equal(first(outbox).runs.length, 20)
})

test('what was juggled for one account is not sent to another', async () => {
  const watch = makeWatch({ log: LOG })
  const { plans, outbox, session } = open(watch)
  const account = new watch.Account()
  const pair = (id) => {
    account.connect({ session_endpoint: `${LOG}/${id}` }, `token of ${id}`, id)
    session.belongTo(account.id())
  }
  const send = async () => {
    watch.requests.length = 0
    logThat({ '': [200, {}] })
    await new Promise((done) => {
      new watch.Sender(account, outbox, (text) => text === 'Sent' && done()).start()
    })
    return watch.requests.map((r) => [r.url.split('/').pop(), r.body.runs.length])
  }

  run(watch, session, 5, 7)
  session.finish()
  pair('anna')
  assert.deepEqual(await send(), [['anna', 1]], 'what nobody was paired for goes to the first')

  plans.store({ plans: [plan('one', 'A')] })
  session.usePlan()
  run(watch, session, 5, 7)
  session.finish()
  run(watch, session, 5, 7)
  run(watch, session, 5, 7)
  account.forget()
  pair('ben')
  assert.equal(session.count(), 0, 'the session going on was for the other as well')
  assert.equal(plans.all().length, 0)
  assert.ok(outbox.hasOthers())
  assert.deepEqual(await send(), [])

  run(watch, session, 5, 7)
  pair('ben')
  assert.equal(session.count(), 1, 'the same account goes on where it was')
  assert.deepEqual(await send(), [])

  pair('anna')
  const again = open(watch).outbox
  assert.equal(again.waiting().length, 2, 'a closed app still knows')
  assert.deepEqual(await send(), [
    ['anna', 1],
    ['anna', 2],
  ])
  assert.ok(outbox.hasOthers())
  outbox.takeOthers()
  assert.deepEqual(await send(), [['anna', 1]], 'the juggler may give them away')
})

test('says which wrist it is on once it was told', async () => {
  const watch = makeWatch({ log: LOG })
  const account = new watch.Account()
  account.connect({ session_endpoint: `${LOG}/sessions` }, 'token', 'me')
  logThat({ '/sessions': [200, {}] })
  for (const [i, wrist] of [undefined, 'left', 'right'].entries()) {
    watch.properties.wrist = i
    await new Promise((done) => account.postSession({}, done))
    assert.equal(watch.requests.at(-1).body.device.wrist, wrist)
  }
})

test('saves a practice for Garmin Connect, a lap for every run and every pause', () => {
  const watch = makeWatch({ log: LOG, speed: 1e9 })
  const recorder = new watch.Recorder({ record() {} })
  assert.equal(recorder.save(), false, 'nothing to save yet')

  const juggle = (trick, catches) => {
    recorder.startRun(trick)
    recorder.setCatches(catches)
    recorder.endRun(catches)
  }
  juggle('441', 40)
  juggle('Mills Mess with a name that is ü long one', 12)
  juggle('441', null) // a button pressed twice
  juggle('441', 99)
  recorder.undo()
  recorder.finish()

  const [activity] = watch.activities
  assert.equal(activity.state, 'saved')
  assert.deepEqual(activity.session, { catches: 52, runs: 2 })
  assert.deepEqual(
    activity.laps.map((lap) => [lap.trick, lap.lap_catches]),
    [
      ['441', 40],
      ['', 0],
      ['Mills Mess with a name that is ', 12],
      ['', 0],
      ['441', 0],
      ['', 0],
      ['441', 99],
      ['', 0],
    ],
  )

  juggle('441', null)
  recorder.finish()
  assert.equal(watch.activities[1].state, 'discarded', 'nothing was juggled')

  watch.properties.activity = false
  juggle('441', 10)
  recorder.finish()
  assert.equal(watch.activities.length, 2, 'the juggler wants none')
})
