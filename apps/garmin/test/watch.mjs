// A watch without a screen: the modules of Garmin's that the app's logic uses, as far
// as it uses them.
import { load } from './monkey.mjs'

// `now` is what its clock shows, `speed` how much faster its timers are.
export function makeWatch({ log, showsErrors = true, speed = 1, now = Date.now() }) {
  const stored = new Map()
  // As in resources/garmin-connect.xml.
  const properties = { wrist: 0, activity: true }
  const started = Date.now()
  // Adding to `now` lets time pass.
  const watch = { stored, properties, opened: [], requests: [], activities: [], now }
  const time = () => watch.now + (Date.now() - started)

  const toybox = {
    Math,
    LOG: log,
    Rez: { Strings: { AppName: 'Go Juggle', Model: 'Fenix 7X Pro' } },
    // Only what is JSON is one.
    Dictionary: { [Symbol.hasInstance]: (v) => v?.constructor === Object },
    Application: {
      Storage: {
        getValue: (key) => (stored.has(key) ? JSON.parse(stored.get(key)) : null),
        setValue(key, value) {
          const text = JSON.stringify(value)
          if (text.length > 32 * 1024) throw new Error(`${key} has ${text.length} bytes`)
          stored.set(key, text)
        },
        deleteValue: (key) => void stored.delete(key),
      },
      Properties: {
        getValue: (key) => properties[key],
        setValue: (key, value) => void (properties[key] = value),
      },
    },
    System: { getTimer: () => time() - now },
    Time: {
      now: () => ({ value: () => Math.floor(time() / 1000) }),
      Moment: function (s) {
        this.s = s
      },
    },
    Gregorian: {
      utcInfo({ s }) {
        const d = new Date(s * 1000)
        return {
          year: d.getUTCFullYear(),
          month: d.getUTCMonth() + 1,
          day: d.getUTCDate(),
          hour: d.getUTCHours(),
          min: d.getUTCMinutes(),
          sec: d.getUTCSeconds(),
        }
      },
    },
    Lang: { format: (text, values) => text.replace(/\$(\d+)\$/g, (_, i) => values[i - 1]) },
    Cryptography: { randomBytes: (n) => [...crypto.getRandomValues(new Uint8Array(n))] },
    WatchUi: { loadResource: (text) => text },
    Activity: {},
    Sensor: { setEnabledSensors() {} },
    FitContributor: {
      MESG_TYPE_LAP: 'lap',
      MESG_TYPE_RECORD: 'record',
      MESG_TYPE_SESSION: 'session',
    },
    ActivityRecording: {
      createSession({ name }) {
        const activity = { name, laps: [], session: {}, state: 'new' }
        const now = { lap: {}, record: {}, session: activity.session }
        const endLap = () => void activity.laps.push({ ...now.lap })
        let recording = false
        watch.activities.push(activity)
        return Object.assign(activity, {
          createField: (field, id, type, { mesgType }) => ({
            setData: (value) => void (now[mesgType][field] = value),
          }),
          isRecording: () => recording,
          start: () => void (recording = true),
          stop: () => void (recording = false),
          addLap: endLap,
          discard: () => void (activity.state = 'discarded'),
          save() {
            endLap()
            activity.state = 'saved'
            return true
          },
        })
      },
    },
    Timer: {
      Timer: function () {
        this.start = (callback, ms) => void (this.id = setTimeout(callback, ms / speed))
        this.stop = () => clearTimeout(this.id)
      },
    },
    Communications: {
      HTTP_REQUEST_METHOD_GET: 'GET',
      HTTP_REQUEST_METHOD_POST: 'POST',
      REQUEST_CONTENT_TYPE_JSON: 'application/json',
      REQUEST_CONTENT_TYPE_URL_ENCODED: 'application/x-www-form-urlencoded',
      openWebPage: (url) => void watch.opened.push(url),
      async makeWebRequest(url, body, options, callback) {
        const headers = { ...options.headers }
        const sent = !body
          ? undefined
          : headers['Content-Type'] === 'application/json'
            ? JSON.stringify(body)
            : new URLSearchParams(body)
        watch.requests.push({ url, body: body && structuredClone(body) })
        let code = -300
        let data = null
        try {
          const answer = await fetch(url, { method: options.method, headers, body: sent })
          code = answer.status
          data = await answer.json().catch(() => ((code = -400), null))
          if (code >= 400 && !showsErrors) data = null
        } catch {
          // no connection
        }
        callback(code, data)
      },
    },
  }
  const app = load(
    ['Counter', 'Plan', 'Outbox', 'Session', 'Account', 'Recorder'],
    [
      'Counter',
      'Trick',
      'Goal',
      'Plans',
      'Outbox',
      'Session',
      'Account',
      'Pairing',
      'Sender',
      'Recorder',
    ],
    toybox,
  )
  return Object.assign(watch, app)
}
