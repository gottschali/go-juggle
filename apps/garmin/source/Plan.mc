import Toybox.Application;
import Toybox.Lang;

function same(a as String?, b as String?) as Boolean {
    return a == null ? b == null : a.equals(b);
}

// A trick as the log describes it (`trick` in plan.schema.json).
class Trick {
    var doc as Dictionary;

    function initialize(doc as Dictionary) {
        self.doc = doc;
    }

    function name() as String {
        return doc["name"] as String;
    }

    function goal() as Goal? {
        var goal = doc["goal"] as Dictionary?;
        return goal == null ? null : new Goal(goal);
    }

    // What a run says about its trick: enough for a log that does not know the id.
    function description() as Dictionary {
        var said = {};
        var fields = ["trickId", "name", "siteswap", "props", "propType"];
        for (var i = 0; i < fields.size(); i++) {
            var value = doc[fields[i]];
            if (value != null) {
                said[fields[i]] = value;
            }
        }
        return said;
    }

    // With other props it is another trick: it has its own goal and its own best.
    function isSameAs(other as Dictionary) as Boolean {
        var id = doc["trickId"] as String?;
        if (!same(id, other["trickId"] as String?) || !same(doc["propType"] as String?, other["propType"] as String?)) {
            return false;
        }
        return id != null || name().equals(other["name"] as String);
    }

    // The catches of both hands for so many swings of one, as the watch shows them. The
    // log works out its own from the hand's.
    function catches(swings as Number) as Number {
        return 2 * handCatches(swings);
    }

    // An empty hand swings as well: 55500 has 3 catches in 5 swings. Only a pattern of
    // odd length gives each hand all of its throws, so the others stay as counted.
    function handCatches(swings as Number) as Number {
        var siteswap = doc["siteswap"] as String?;
        if (siteswap == null || siteswap.find("(") != null || siteswap.find("[") != null) {
            return swings;
        }
        var throws = siteswap.toCharArray();
        if (throws.size() % 2 == 0) {
            return swings;
        }
        var empty = 0;
        for (var i = 0; i < throws.size(); i++) {
            if (throws[i].toString().equals("0")) {
                empty += 1;
            }
        }
        return Math.round(swings * (throws.size() - empty) / throws.size().toFloat()).toNumber();
    }
}

class Goal {
    var stat as String; // best, mean, total or runs
    var inCatches as Boolean = false;
    var target as Float; // catches, seconds or runs

    function initialize(doc as Dictionary) {
        stat = doc["stat"] as String;
        inCatches = (doc["catches"] as Number?) != null;
        var value = inCatches ? doc["catches"] : stat.equals("runs") ? doc["runs"] : doc["seconds"];
        target = (value as Number or Float).toFloat();
    }

    // How much of it is reached. `done` are the runs so far, `current` the one going on
    // or null, all in catches or seconds.
    function share(done as Array<Float>, current as Float?) as Float {
        if (stat.equals("runs")) {
            return done.size() / target;
        }
        var total = current == null ? 0.0 : current;
        var best = total;
        for (var i = 0; i < done.size(); i++) {
            total += done[i];
            if (done[i] > best) {
                best = done[i];
            }
        }
        if (stat.equals("total")) {
            return total / target;
        }
        if (stat.equals("mean")) {
            var count = done.size() + (current == null ? 0 : 1);
            return count == 0 ? 0.0 : total / count / target;
        }
        // During a run the ring shows that run.
        return (current == null ? best : current) / target;
    }
}

// The plans as the log sent them last, kept for practice without a connection.
class Plans {
    private const KEY = "plans";
    private const CHOSEN = "plan";

    private var _doc as Dictionary;
    private var _chosen as String?;

    function initialize() {
        var stored = Application.Storage.getValue(KEY) as Dictionary?;
        _doc = stored == null ? {} : stored;
        _chosen = Application.Storage.getValue(CHOSEN) as String?;
    }

    function store(doc as Dictionary) as Void {
        _doc = doc;
        try {
            Application.Storage.setValue(KEY, doc as Application.Storage.ValueType);
        } catch (e) {
            // Too large to keep. They are there until the app is closed.
        }
    }

    function all() as Array<Dictionary> {
        var plans = _doc["plans"] as Array<Dictionary>?;
        return plans == null ? [] as Array<Dictionary> : plans;
    }

    // An empty id chooses the tricks that are in no plan.
    function choose(id as String) as Void {
        _chosen = id;
        Application.Storage.setValue(CHOSEN, id);
    }

    // The chosen plan, or the next one if that is gone. Null for the other tricks.
    function current() as Dictionary? {
        var plans = all();
        if (_chosen != null && _chosen.equals("")) {
            return null;
        }
        for (var i = 0; i < plans.size(); i++) {
            if ((plans[i]["id"] as String).equals(_chosen)) {
                return plans[i];
            }
        }
        return plans.size() > 0 ? plans[0] : null;
    }

    // The tricks to practise. The last one is for anything that is not on the list.
    function tricks() as Array<Trick> {
        var plan = current();
        var docs = (plan == null ? _doc["tricks"] : plan["items"]) as Array<Dictionary>?;
        var tricks = [] as Array<Trick>;
        if (docs != null) {
            for (var i = 0; i < docs.size(); i++) {
                tricks.add(new Trick(docs[i]));
            }
        }
        tricks.add(new Trick({ "name" => "Other" }));
        return tricks;
    }
}
