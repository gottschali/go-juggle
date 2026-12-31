import Toybox.Application;
import Toybox.Cryptography;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;

// The practice session going on. It is stored after every change, so a closed app
// loses nothing, not even the run that is going on.
class Session {
    // Takes another name when something else is stored. An update finds what the version
    // before it left, and an app that crashes over that cannot be opened again.
    private const KEY = "session2";
    // A run still going after this many seconds was forgotten, not juggled.
    private const LONGEST_RUN = 600;
    private const SHORTEST_RUN = 1000; // milliseconds
    // After this many seconds without a run, the next one is another practice.
    private const LONGEST_BREAK = 3 * 3600;
    // Half of what fits into the 32 KB that a stored value may have.
    private const MOST_RUNS = 500;

    var tricks as Array<Trick>;
    var trick as Number = 0;

    private var _plans as Plans;
    private var _outbox as Outbox;
    private var _id as String = "";
    private var _planId as String?;
    private var _startedAt as Number = 0;
    private var _nextN as Number = 1;
    // What was juggled. The runs point here, since the plan can change in between.
    private var _juggled as Array<Dictionary> = [] as Array<Dictionary>;
    // [n, start in seconds after startedAt, index in _juggled, milliseconds, swings]
    // Swings are -1 if nobody counted.
    private var _runs as Array<Array<Number>> = [] as Array<Array<Number>>;
    // When the current run started: wall clock, to survive a restart, and the timer,
    // to measure.
    private var _runAt as Number?;
    private var _runTimer as Number = 0;

    function initialize(plans as Plans, outbox as Outbox) {
        _plans = plans;
        _outbox = outbox;
        tricks = plans.tricks();
        var s = Application.Storage.getValue(KEY) as Dictionary?;
        if (s == null) {
            return;
        }
        _id = s["id"] as String;
        _planId = s["planId"] as String?;
        _startedAt = s["startedAt"] as Number;
        _nextN = s["nextN"] as Number;
        _juggled = s["juggled"] as Array<Dictionary>;
        _runs = s["runs"] as Array<Array<Number>>;
        var now = Time.now().value();
        var runAt = s["runAt"] as Number?;
        if (runAt != null && now - runAt < LONGEST_RUN) {
            _runAt = runAt;
            _runTimer = System.getTimer() - (now - runAt) * 1000;
        }
        goTo(s["trick"] as Dictionary);
        if (_runAt == null && isOver(now)) {
            finish();
        }
    }

    function isRunning() as Boolean {
        return _runAt != null;
    }

    function count() as Number {
        return _runs.size();
    }

    function current() as Trick {
        return tricks[trick];
    }

    // Other is only something to say next to tricks that have a name.
    function trickName() as String {
        return tricks.size() == 1 ? "Juggling" : current().name();
    }

    function elapsed() as Number {
        return System.getTimer() - _runTimer;
    }

    // True if this run is the first of a session.
    function start() as Boolean {
        var now = Time.now().value();
        var first = isOver(now);
        if (first) {
            finish();
            _id = uuid();
            _startedAt = now;
        }
        var plan = _plans.current();
        if (_planId == null && plan != null) {
            _planId = plan["id"] as String;
        }
        _runAt = now;
        _runTimer = System.getTimer();
        save();
        return first;
    }

    // Whether the next run belongs to another session. The app may stay open for days.
    private function isOver(now as Number) as Boolean {
        return _runs.size() == 0 || _runs.size() >= MOST_RUNS || now - lastEnd() > LONGEST_BREAK;
    }

    // Returns the number of the run, or null if it was too short to be one.
    function stop(swings as Number) as Number? {
        var runAt = _runAt;
        if (runAt == null) {
            return null;
        }
        _runAt = null;
        var length = elapsed();
        var n = null as Number?;
        // Shorter is a button pressed twice.
        if (length >= SHORTEST_RUN) {
            n = _nextN;
            _nextN += 1;
            _runs.add([n, runAt - _startedAt, juggledIndex(), length, swings] as Array<Number>);
        }
        save();
        return n;
    }

    // The last second of a run is counted after it has ended. The swings also tell how
    // long it was, while a button is pressed too early and too late.
    function setCounted(n as Number, swings as Number, length as Number?) as Void {
        for (var i = 0; i < _runs.size(); i++) {
            if (_runs[i][0] == n) {
                _runs[i][4] = swings;
                if (length != null) {
                    _runs[i][3] = length;
                }
                save();
            }
        }
    }

    // The number of a discarded run is not used again.
    function undo() as Boolean {
        if (_runs.size() == 0) {
            return false;
        }
        _runs = _runs.slice(0, -1);
        save();
        return true;
    }

    function move(by as Number) as Void {
        trick = (trick + by + tricks.size()) % tricks.size();
        save();
    }

    // A session has one plan, so another one starts another session. Tricks from outside
    // the plan, before it or in between, belong to the same practice.
    function choosePlan(id as String) as Void {
        _plans.choose(id);
        if (_planId != null && !id.equals("") && !id.equals(_planId)) {
            finish();
        }
        usePlan();
    }

    // The watch was paired. What was juggled for another account stays that one's, and
    // its plans are of no use to this one.
    function belongTo(account as String) as Void {
        if (_outbox.isForAnother(account)) {
            finish();
            _plans.store({});
            usePlan();
        }
        _outbox.belongTo(account);
    }

    // Takes over the tricks of another plan, or of a changed one, and stays with the
    // trick if that has it too.
    function usePlan() as Void {
        var before = current().doc;
        // Nobody chose Other, it was all there was.
        var untouched = before["trickId"] == null && !isRunning() && runs().size() == 0;
        tricks = _plans.tricks();
        trick = 0;
        if (!untouched) {
            goTo(before);
        }
        save();
    }

    private function goTo(wanted as Dictionary) as Void {
        trick = 0;
        for (var i = 0; i < tricks.size(); i++) {
            if (tricks[i].isSameAs(wanted)) {
                trick = i;
                return;
            }
        }
        // A run belongs to the trick it was started with, planned or not.
        if (isRunning()) {
            tricks.add(new Trick(wanted));
            trick = tricks.size() - 1;
        }
    }

    // The runs of the current trick: [milliseconds, swings].
    function runs() as Array<Array<Number>> {
        var found = [] as Array<Array<Number>>;
        for (var i = 0; i < _runs.size(); i++) {
            var r = _runs[i];
            if (current().isSameAs(_juggled[r[2]])) {
                found.add([r[3], r[4]] as Array<Number>);
            }
        }
        return found;
    }

    // Hands the session over for sending. The next run starts a new one.
    function finish() as Void {
        if (_runs.size() > 0) {
            _outbox.add(_id, {
                "planId" => _planId,
                "startedAt" => _startedAt,
                "endedAt" => lastEnd(),
                "juggled" => _juggled,
                "runs" => _runs
            });
        }
        _id = "";
        _planId = null;
        _nextN = 1;
        _juggled = [] as Array<Dictionary>;
        _runs = [] as Array<Array<Number>>;
        save();
    }

    // Wall clock, rounded up: a session does not end before its last run.
    private function lastEnd() as Number {
        var r = _runs[_runs.size() - 1];
        return _startedAt + r[1] + Math.ceil(r[3] / 1000.0).toNumber();
    }

    private function juggledIndex() as Number {
        var now = current();
        for (var i = 0; i < _juggled.size(); i++) {
            if (now.isSameAs(_juggled[i])) {
                return i;
            }
        }
        _juggled.add(now.description());
        return _juggled.size() - 1;
    }

    private function save() as Void {
        Application.Storage.setValue(KEY, {
            "id" => _id,
            "planId" => _planId,
            "startedAt" => _startedAt,
            "nextN" => _nextN,
            "juggled" => _juggled,
            "runs" => _runs,
            "trick" => current().doc,
            "runAt" => _runAt
        } as Dictionary<Application.Storage.KeyType, Application.Storage.ValueType>);
    }

    private function uuid() as String {
        var b = Cryptography.randomBytes(16);
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        var s = "";
        for (var i = 0; i < 16; i++) {
            if (i == 4 || i == 6 || i == 8 || i == 10) {
                s += "-";
            }
            s += (b[i] & 0xff).format("%02x");
        }
        return s;
    }

}
