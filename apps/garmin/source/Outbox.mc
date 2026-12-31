import Toybox.Application;
import Toybox.Lang;
import Toybox.Math;
import Toybox.Time;
import Toybox.Time.Gregorian;

// Finished sessions that the log has not taken yet. Each has its own key and stays as
// short as Session wrote it down, since a stored value may have 32 KB.
class Outbox {
    // Takes another name when something else is stored, as the session's does.
    private const KEY = "outbox2";
    // The contract allows 50, but a small request gets through a weak connection.
    private const RUNS_PER_REQUEST = 20;

    // The account the watch is paired with, or was last. Null before the first one.
    private var _account as String?;
    // [id, account it was juggled for]
    private var _sessions as Array<Array<String?>> = [] as Array<Array<String?>>;

    function initialize() {
        var stored = Application.Storage.getValue(KEY) as Dictionary?;
        if (stored != null) {
            _account = stored["account"] as String?;
            _sessions = stored["sessions"] as Array<Array<String?>>;
        }
    }

    // The ids of the sessions to send. Those of another account are not among them.
    function waiting() as Array<String> {
        var ids = [] as Array<String>;
        for (var i = 0; i < _sessions.size(); i++) {
            if (same(_sessions[i][1], _account)) {
                ids.add(_sessions[i][0] as String);
            }
        }
        return ids;
    }

    function isForAnother(account as String) as Boolean {
        return _account != null && !account.equals(_account);
    }

    // What nobody was paired for is this account's.
    function belongTo(account as String) as Void {
        _account = account;
        for (var i = 0; i < _sessions.size(); i++) {
            if (_sessions[i][1] == null) {
                _sessions[i][1] = account;
            }
        }
        save();
    }

    function hasOthers() as Boolean {
        return waiting().size() < _sessions.size();
    }

    // The juggler wants the sessions of other accounts in this one.
    function takeOthers() as Void {
        for (var i = 0; i < _sessions.size(); i++) {
            _sessions[i][1] = _account;
        }
        save();
    }

    function add(id as String, session as Dictionary) as Void {
        Application.Storage.setValue(id, session as Application.Storage.ValueType);
        _sessions.add([id, _account] as Array<String?>);
        save();
    }

    // The next runs of a session, as the log wants them. Only the last ones say when it
    // ended.
    function piece(id as String) as Dictionary {
        var stored = Application.Storage.getValue(id) as Dictionary;
        var runs = stored["runs"] as Array<Array<Number>>;
        var sent = [] as Array<Dictionary>;
        for (var i = 0; i < runs.size() && i < RUNS_PER_REQUEST; i++) {
            sent.add(document(runs[i], stored["juggled"] as Array<Dictionary>));
        }
        var doc = {
            "version" => 1,
            "id" => id,
            "startedAt" => rfc3339(stored["startedAt"] as Number),
            "runs" => sent
        };
        if (stored["planId"] != null) {
            doc["planId"] = stored["planId"];
        }
        if (runs.size() <= RUNS_PER_REQUEST) {
            doc["endedAt"] = rfc3339(stored["endedAt"] as Number);
        }
        return doc;
    }

    // Forgets the runs of a piece, which the log has now.
    function taken(id as String) as Void {
        var stored = Application.Storage.getValue(id) as Dictionary;
        var runs = stored["runs"] as Array<Array<Number>>;
        if (runs.size() > RUNS_PER_REQUEST) {
            stored["runs"] = runs.slice(RUNS_PER_REQUEST, runs.size());
            Application.Storage.setValue(id, stored as Application.Storage.ValueType);
            return;
        }
        var kept = [] as Array<Array<String?>>;
        for (var i = 0; i < _sessions.size(); i++) {
            if (!id.equals(_sessions[i][0])) {
                kept.add(_sessions[i]);
            }
        }
        _sessions = kept;
        save();
        Application.Storage.deleteValue(id);
    }

    private function document(r as Array<Number>, juggled as Array<Dictionary>) as Dictionary {
        var trick = new Trick(juggled[r[2]]);
        var run = trick.description();
        run["n"] = r[0];
        run["at"] = r[1];
        run["seconds"] = Math.round(r[3] / 100.0) / 10.0;
        if (r[4] >= 0) {
            run["handCatches"] = trick.handCatches(r[4]);
        }
        return run;
    }

    private function rfc3339(seconds as Number) as String {
        var t = Gregorian.utcInfo(new Time.Moment(seconds), Time.FORMAT_SHORT);
        return Lang.format("$1$-$2$-$3$T$4$:$5$:$6$Z", [
            t.year,
            (t.month as Number).format("%02d"),
            t.day.format("%02d"),
            t.hour.format("%02d"),
            t.min.format("%02d"),
            t.sec.format("%02d")
        ]);
    }
    private function save() as Void {
        Application.Storage.setValue(KEY, { "account" => _account, "sessions" => _sessions } as Dictionary<Application.Storage.KeyType, Application.Storage.ValueType>);
    }
}
