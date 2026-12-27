import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.System;
import Toybox.Timer;
import Toybox.WatchUi;

typedef Answer as Dictionary or String or Null;

function isOk(code as Number) as Boolean {
    return code >= 200 && code < 300;
}

// The connection to a log: its addresses and the token, once the juggler allowed it.
class Account {
    private const KEY = "account";

    private var _stored as Dictionary?;

    function initialize() {
        _stored = Application.Storage.getValue(KEY) as Dictionary?;
        // Built for another log since.
        if (_stored != null && !LOG.equals(_stored["log"] as String)) {
            forget();
        }
    }

    function isConnected() as Boolean {
        return _stored != null;
    }

    // `id` is what the log calls the juggler's account.
    function connect(addresses as Dictionary, token as String, id as String) as Void {
        _stored = {
            "log" => LOG,
            "id" => LOG + " " + id,
            "name" => addresses["name"],
            "plan" => addresses["plan_endpoint"],
            "session" => addresses["session_endpoint"],
            "token" => token
        };
        Application.Storage.setValue(KEY, _stored as Application.Storage.ValueType);
    }

    function forget() as Void {
        _stored = null;
        Application.Storage.deleteValue(KEY);
    }

    // The same whenever the watch is paired with this account.
    function id() as String {
        return (_stored as Dictionary)["id"] as String;
    }

    function logName() as String {
        var name = _stored == null ? null : _stored["name"] as String?;
        return name == null ? LOG : name;
    }

    // Not every log has plans to offer.
    function getPlans(callback as Method(code as Number, data as Answer) as Void) as Void {
        if (_stored != null && _stored["plan"] != null) {
            send(_stored["plan"] as String, Communications.HTTP_REQUEST_METHOD_GET, null, callback);
        }
    }

    function postSession(doc as Dictionary, callback as Method(code as Number, data as Answer) as Void) as Void {
        var device = { "app" => WatchUi.loadResource(Rez.Strings.AppName), "model" => WatchUi.loadResource(Rez.Strings.Model) };
        // Garmin does not tell apps which one it is, so this is only known once it was set.
        var wrist = Application.Properties.getValue("wrist") as Number;
        if (wrist > 0) {
            device["wrist"] = wrist == 1 ? "left" : "right";
        }
        doc["device"] = device;
        send((_stored as Dictionary)["session"] as String, Communications.HTTP_REQUEST_METHOD_POST, doc, callback);
    }

    private function send(url as String, method as Communications.HttpRequestMethod, body as Dictionary?, callback as Method(code as Number, data as Answer) as Void) as Void {
        Communications.makeWebRequest(url, body as Dictionary<Object, Object>?, {
            :method => method,
            :headers => {
                "Authorization" => "Bearer " + (_stored as Dictionary)["token"],
                "Content-Type" => Communications.REQUEST_CONTENT_TYPE_JSON
            },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, callback);
    }
}

// Pairs the watch, the way TVs do it: it shows a code, the juggler allows it on the
// phone, and meanwhile it keeps asking.
class Pairing {
    enum State { ASKING, WAITING, DONE, REFUSED, EXPIRED, FAILED }

    var state as State = ASKING;
    var code as String = "";
    // Where to type it, if the phone does not open the page by itself. Without https://.
    var page as String = "";
    // Why it failed: an HTTP status, or an error of Garmin's below zero.
    var failure as Number = 0;

    private const GRANT = "urn:ietf:params:oauth:grant-type:device_code";

    private var _account as Account;
    private var _changed as Method() as Void;
    private var _timer as Timer.Timer = new Timer.Timer();
    private var _addresses as Dictionary = {};
    private var _deviceCode as String = "";
    private var _interval as Number = 5; // seconds
    private var _expires as Number = 0; // on the watch's timer
    private var _stopped as Boolean = false;

    // `changed` is called whenever there is something new to show.
    function initialize(account as Account, changed as Method() as Void) {
        _account = account;
        _changed = changed;
    }

    function start() as Void {
        Communications.makeWebRequest(LOG + "/.well-known/juggling.json", null, {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onAddresses));
    }

    function stop() as Void {
        _stopped = true;
        _timer.stop();
    }

    function onAddresses(code as Number, data as Answer) as Void {
        if (_stopped) {
            return;
        }
        if (!isOk(code) || !(data instanceof Dictionary)) {
            fail(code);
            return;
        }
        _addresses = data;
        post("device_authorization_endpoint", { "client_id" => client() }, method(:onCode));
    }

    function onCode(code as Number, data as Answer) as Void {
        if (_stopped) {
            return;
        }
        if (!isOk(code) || !(data instanceof Dictionary)) {
            fail(code);
            return;
        }
        self.code = data["user_code"] as String;
        _deviceCode = data["device_code"] as String;
        if (data["interval"] != null) {
            _interval = data["interval"] as Number;
        }
        _expires = System.getTimer() + (data["expires_in"] as Number) * 1000;
        var uri = data["verification_uri"] as String;
        page = uri.substring((uri.find("://") as Number) + 3, uri.toCharArray().size()) as String;
        var direct = data["verification_uri_complete"] as String?;
        if (direct != null) {
            Communications.openWebPage(direct, null, null);
        }
        become(WAITING);
        wait();
    }

    function ask() as Void {
        if (System.getTimer() > _expires) {
            become(EXPIRED);
            return;
        }
        post("token_endpoint", { "grant_type" => GRANT, "device_code" => _deviceCode, "client_id" => client() }, method(:onToken));
    }

    function onToken(code as Number, data as Answer) as Void {
        if (_stopped) {
            return;
        }
        if (isOk(code) && data instanceof Dictionary) {
            var token = data["access_token"] as String;
            // A log that does not say whose the token is may give it to anyone.
            _account.connect(_addresses, token, data["account"] == null ? token : data["account"] as String);
            become(DONE);
            return;
        }
        // A watch that does not get to see the body asks until the code expires.
        var error = data instanceof Dictionary ? data["error"] as String? : null;
        if (error != null && error.equals("access_denied")) {
            become(REFUSED);
        } else if (error != null && error.equals("expired_token")) {
            become(EXPIRED);
        } else {
            if (error != null && error.equals("slow_down")) {
                _interval += 5;
            }
            wait();
        }
    }

    private function wait() as Void {
        if (!_stopped) {
            _timer.start(method(:ask), _interval * 1000, false);
        }
    }

    private function post(address as String, form as Dictionary, callback as Method(code as Number, data as Answer) as Void) as Void {
        Communications.makeWebRequest(_addresses[address] as String, form as Dictionary<Object, Object>, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => { "Content-Type" => Communications.REQUEST_CONTENT_TYPE_URL_ENCODED },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, callback);
    }

    private function client() as String {
        return WatchUi.loadResource(Rez.Strings.AppName) + ", " + WatchUi.loadResource(Rez.Strings.Model);
    }

    private function fail(code as Number) as Void {
        failure = code;
        become(FAILED);
    }

    private function become(next as State) as Void {
        state = next;
        _changed.invoke();
    }
}

// Sends what is in the outbox, one piece after another. There is only one: a second
// would send the same piece, and take the next for sent when that is answered.
class Sender {
    private var _account as Account;
    private var _outbox as Outbox;
    private var _report as Method(text as String) as Void;
    // How many were refused. They stay, and the ones after them get their turn.
    private var _index as Number = 0;
    private var _sent as String = "";
    private var _busy as Boolean = false;

    function initialize(account as Account, outbox as Outbox, report as Method(text as String) as Void) {
        _account = account;
        _outbox = outbox;
        _report = report;
    }

    function isBusy() as Boolean {
        return _busy;
    }

    function start() as Void {
        if (_busy) {
            _report.invoke("Sending");
            return;
        }
        _index = 0;
        next();
    }

    private function next() as Void {
        _busy = false;
        var waiting = _outbox.waiting();
        if (_index >= waiting.size()) {
            _report.invoke(waiting.size() == 0 ? "Sent" : "Refused, kept");
        } else if (!_account.isConnected()) {
            _report.invoke("Kept. Connect first");
        } else {
            _busy = true;
            _report.invoke("Sending");
            _sent = waiting[_index];
            _account.postSession(_outbox.piece(_sent), method(:onAnswer));
        }
    }

    function onAnswer(code as Number, data as Answer) as Void {
        if (isOk(code)) {
            _outbox.taken(_sent);
            next();
        } else if (code == 401) {
            // The juggler removed this watch.
            _account.forget();
            next();
        } else if (code < 400 || code == 408 || code == 429 || code >= 500) {
            _busy = false;
            _report.invoke(code == Communications.BLE_CONNECTION_UNAVAILABLE ? "Kept, no phone here" : "Kept, no answer (" + code + ")");
        } else {
            _index += 1;
            next();
        }
    }
}
