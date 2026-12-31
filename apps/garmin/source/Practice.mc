import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Timer;
import Toybox.WatchUi;

class JuggleApp extends Application.AppBase {
    private var _practice as Practice?;

    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() as [Views] or [Views, InputDelegates] {
        var practice = new Practice();
        practice.sync(null);
        _practice = practice;
        return [new PracticeView(practice), new PracticeDelegate(practice)];
    }

    function onStop(state as Dictionary?) as Void {
        if (_practice != null) {
            (_practice as Practice).recorder.save();
        }
    }
}

// What the screens share.
class Practice {
    var account as Account = new Account();
    var plans as Plans = new Plans();
    var outbox as Outbox = new Outbox();
    var wrist as Wrist = new Wrist();
    var recorder as Recorder;
    var session as Session;

    private var _sender as Sender;
    private var _report as Method(text as String) as Void or Null;

    function initialize() {
        recorder = new Recorder(wrist);
        session = new Session(plans, outbox);
        _sender = new Sender(account, outbox, method(:onSending));
    }

    // Catches up with the log: sends what is finished, then fetches the plans, of which
    // the finished one is then gone. `report` is told how the sending goes.
    function sync(report as Method(text as String) as Void or Null) as Void {
        _report = report;
        _sender.start();
    }

    function onSending(text as String) as Void {
        var report = _report;
        if (report != null) {
            report.invoke(text);
        }
        if (!_sender.isBusy()) {
            account.getPlans(method(:onPlans));
        }
    }

    // Without an answer, the last plans stay.
    function onPlans(code as Number, data as Answer) as Void {
        if (isOk(code) && data instanceof Dictionary) {
            plans.store(data);
            session.usePlan();
            WatchUi.requestUpdate();
        } else if (code == 401) {
            account.forget();
        }
    }
}

function clock(seconds as Float) as String {
    var s = seconds.toNumber();
    return ((s - s % 60) / 60).toString() + ":" + (s % 60).format("%02d");
}

class PracticeView extends WatchUi.View {
    private var _practice as Practice;
    private var _timer as Timer.Timer = new Timer.Timer();
    private var _goalReached as Boolean = false;

    function initialize(practice as Practice) {
        View.initialize();
        _practice = practice;
    }

    function onShow() as Void {
        _timer.start(method(:tick), 200, true);
    }

    function onHide() as Void {
        _timer.stop();
    }

    function tick() as Void {
        var session = _practice.session;
        var goal = session.current().goal();
        var reached = goal != null && goal.share(amounts(goal.inCatches), now(goal.inCatches)) >= 1;
        if (session.isRunning()) {
            _practice.recorder.setCatches((now(true) as Float).toNumber());
            if (reached && !_goalReached) {
                Buzz.pulses(1, 1000);
            }
            WatchUi.requestUpdate();
        }
        _goalReached = reached;
    }

    // The runs of the current trick, in catches or in seconds.
    private function amounts(inCatches as Boolean) as Array<Float> {
        var runs = _practice.session.runs();
        var amounts = [] as Array<Float>;
        for (var i = 0; i < runs.size(); i++) {
            amounts.add(amount(inCatches, runs[i][0], runs[i][1]));
        }
        return amounts;
    }

    // The same for the run going on, or null.
    private function now(inCatches as Boolean) as Float? {
        return _practice.session.isRunning() ? amount(inCatches, _practice.session.elapsed(), _practice.wrist.swings()) : null;
    }

    private function amount(inCatches as Boolean, ms as Number, swings as Number) as Float {
        if (!inCatches) {
            return ms / 1000.0;
        }
        return swings < 0 ? 0.0 : _practice.session.current().catches(swings).toFloat();
    }

    private function text(inCatches as Boolean, amount as Float) as String {
        return inCatches ? Math.round(amount).toNumber().toString() : clock(amount);
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        var center = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
        var session = _practice.session;
        var goal = session.current().goal();
        // What the goal is in goes in the middle, the other one above.
        var inCatches = goal != null && goal.inCatches;
        var runs = session.runs();
        var done = amounts(inCatches);
        var current = now(inCatches);
        var running = current != null;

        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();

        if (goal != null) {
            drawProgress(dc, goal.share(done, current));
        }

        var shown = current;
        var ms = session.elapsed();
        var swings = _practice.wrist.swings();
        if (!running && runs.size() > 0) {
            shown = done[done.size() - 1];
            ms = runs[runs.size() - 1][0];
            swings = runs[runs.size() - 1][1];
        }

        var number = runs.size() + (running ? 1 : 0);
        var above = number == 0 ? "" : "#" + number;
        if (shown != null && (inCatches || swings >= 0)) {
            var other = text(!inCatches, amount(!inCatches, ms, swings));
            above += " " + (inCatches ? other : other + " catches");
        }
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2, h * 0.18, Graphics.FONT_TINY, above, center);
        if (_practice.recorder.isRecordingWrist()) {
            dc.setColor(Graphics.COLOR_RED, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(w / 2, h * 0.11, w / 50);
        }

        dc.setColor(running ? Graphics.COLOR_WHITE : Graphics.COLOR_BLUE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2, h * 0.36, Graphics.FONT_NUMBER_HOT, text(inCatches, shown == null ? 0.0 : shown), center);

        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        drawName(dc, h * 0.57, session.trickName());

        // The screen is round: any lower and the outer columns are cut off.
        var columns = summary(done, goal, current);
        if (columns.size() == 0 && !running) {
            dc.drawText(w / 2, h * 0.71, Graphics.FONT_TINY, "START and juggle", center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.80, Graphics.FONT_XTINY, _practice.account.isConnected() ? "BACK for the menu" : "BACK to connect", center);
        }
        for (var i = 0; i < columns.size(); i++) {
            var x = w / 2 + (i - (columns.size() - 1) / 2.0) * w * 0.23;
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            dc.drawText(x, h * 0.71, Graphics.FONT_TINY, columns[i][1], center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(x, h * 0.80, Graphics.FONT_XTINY, columns[i][0], center);
        }
    }

    // As large as it fits next to the ring. A name that is never short enough is cut off.
    private function drawName(dc as Graphics.Dc, y as Float, name as String) as Void {
        var width = dc.getWidth() * 0.9;
        var fonts = [Graphics.FONT_MEDIUM, Graphics.FONT_SMALL, Graphics.FONT_TINY] as Array<Graphics.FontDefinition>;
        var font = fonts[0];
        for (var i = 0; i < fonts.size(); i++) {
            font = fonts[i];
            if (dc.getTextWidthInPixels(name, font) <= width) {
                break;
            }
        }
        var fitting = Graphics.fitTextToArea(name, font, width, dc.getFontHeight(font), true);
        dc.drawText(dc.getWidth() / 2, y, font, fitting == null ? name : fitting, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    // Label and value. The total counts the current run, the mean does not.
    private function summary(done as Array<Float>, goal as Goal?, current as Float?) as Array<Array<String>> {
        var inCatches = goal != null && goal.inCatches;
        var total = 0.0;
        for (var i = 0; i < done.size(); i++) {
            total += done[i];
        }
        var columns = [] as Array<Array<String>>;
        if (goal != null) {
            var runs = goal.stat.equals("runs");
            columns.add([
                runs ? "runs" : "goal",
                runs ? goal.target.toNumber().toString() : text(inCatches, goal.target)
            ] as Array<String>);
        }
        if (done.size() > 0) {
            columns.add(["mean", text(inCatches, total / done.size())] as Array<String>);
        }
        if (current != null) {
            total += current;
        }
        if (total > 0) {
            columns.add(["total", text(inCatches, total)] as Array<String>);
        }
        return columns;
    }

    private function drawProgress(dc as Graphics.Dc, share as Float) as Void {
        var r = dc.getWidth() / 2;
        dc.setPenWidth(r / 16);
        dc.setColor(Graphics.COLOR_BLUE, Graphics.COLOR_TRANSPARENT);
        if (share >= 1) {
            dc.drawCircle(r, r, r - r / 16);
        } else if (share * 360 >= 1) {
            dc.drawArc(r, r, r - r / 16, Graphics.ARC_CLOCKWISE, 90, (450 - (share * 360).toNumber()) % 360);
        }
    }
}

class PracticeDelegate extends WatchUi.BehaviorDelegate {
    // Milliseconds after a run ended by itself in which Start still means that end.
    private const TOO_LATE = 1000;

    private var _practice as Practice;
    // The run whose last second is still being counted.
    private var _ended as Number?;
    private var _endedTrick as Trick?;
    private var _overAt as Number?;

    function initialize(practice as Practice) {
        BehaviorDelegate.initialize();
        _practice = practice;
    }

    function onKey(event as WatchUi.KeyEvent) as Boolean {
        if (event.getKey() == WatchUi.KEY_ENTER) {
            toggle();
            return true;
        }
        return false;
    }

    function onNextPage() as Boolean {
        return move(1);
    }

    function onPreviousPage() as Boolean {
        return move(-1);
    }

    function onMenu() as Boolean {
        return openMenu();
    }

    function onBack() as Boolean {
        return openMenu();
    }

    private function toggle() as Void {
        if (_practice.session.isRunning()) {
            stop();
        } else if (_overAt == null || System.getTimer() - _overAt > TOO_LATE) {
            _practice.wrist.startCounting(method(:onOver));
            if (_practice.session.start()) {
                _practice.recorder.finish();
            }
            _practice.recorder.startRun(_practice.session.trickName());
            Buzz.pulses(1, 150);
            WatchUi.requestUpdate();
        }
    }

    private function stop() as Void {
        _ended = _practice.session.stop(_practice.wrist.swings());
        _endedTrick = _practice.session.current();
        _practice.wrist.stopCounting(method(:onCounted));
        Buzz.pulses(2, 150);
        WatchUi.requestUpdate();
    }

    function onOver() as Void {
        _overAt = System.getTimer();
        stop();
    }

    function onCounted(swings as Number, length as Number?) as Void {
        var catches = null as Number?;
        if (_ended != null) {
            _practice.session.setCounted(_ended as Number, swings, length);
            catches = swings < 0 ? 0 : (_endedTrick as Trick).catches(swings);
            WatchUi.requestUpdate();
        }
        _practice.recorder.endRun(catches);
    }

    // One pulse for the first trick of the plan, two for the second, up to four.
    private function move(by as Number) as Boolean {
        if (!_practice.session.isRunning()) {
            _practice.session.move(by);
            Buzz.pulses(_practice.session.trick + 1, 100);
            WatchUi.requestUpdate();
        }
        return true;
    }

    private function openMenu() as Boolean {
        if (_practice.session.isRunning()) {
            return true;
        }
        var menu = new WatchUi.Menu2({ :title => Rez.Strings.AppName });
        if (!_practice.account.isConnected()) {
            menu.addItem(new WatchUi.MenuItem("Connect", "To " + _practice.account.logName(), :connect, {}));
        }
        menu.addItem(new WatchUi.MenuItem("Finish and send", unsent(), :send, {}));
        menu.addItem(new WatchUi.MenuItem("Undo last run", null, :undo, {}));
        if (_practice.plans.all().size() > 0) {
            menu.addItem(new WatchUi.MenuItem("Plan", planTitle(_practice.plans.current()), :plan, {}));
        }
        menu.addItem(new WatchUi.MenuItem("Settings", null, :settings, {}));
        addWristRecording(menu);
        menu.addItem(new WatchUi.MenuItem("Close app", _practice.session.count() == 0 ? null : "Keeps the runs here", :exit, {}));
        WatchUi.pushView(menu, new MenuDelegate(_practice), WatchUi.SLIDE_UP);
        return true;
    }

    private function unsent() as String {
        var kept = _practice.outbox.waiting().size();
        var runs = _practice.session.count();
        return runs + (runs == 1 ? " run" : " runs") + (kept == 0 ? "" : ", " + kept + " not sent yet");
    }

    (:storeVersion)
    private function addWristRecording(menu as WatchUi.Menu2) as Void {
    }

    (:testVersion)
    private function addWristRecording(menu as WatchUi.Menu2) as Void {
        var recorder = _practice.recorder;
        var recorded = recorder.isRecordingWrist() ? clock(recorder.secondsOfWrist().toFloat()) : null;
        menu.addItem(new WatchUi.ToggleMenuItem("Record wrist", recorded, :record, recorder.isRecordingWrist(), {}));
    }
}

function planTitle(plan as Dictionary?) as String {
    if (plan == null) {
        return "Recent tricks";
    }
    var title = plan["title"] as String?;
    return title == null ? "Plan" : title;
}

function wristTitle() as String {
    var wrist = Application.Properties.getValue("wrist") as Number;
    return wrist == 0 ? "Left or right?" : wrist == 1 ? "Left wrist" : "Right wrist";
}

class MenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _practice as Practice;
    private var _sending as WatchUi.MenuItem?;

    function initialize(practice as Practice) {
        Menu2InputDelegate.initialize();
        _practice = practice;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        // Whatever happens to the runs now, happens to the last one as well.
        _practice.wrist.settle();
        if (id == :undo) {
            var removed = _practice.session.undo();
            if (removed) {
                _practice.recorder.undo();
            }
            item.setSubLabel(removed ? "Removed" : "Nothing to remove");
        } else if (id == :send) {
            _practice.session.finish();
            _practice.recorder.finish();
            if (_practice.outbox.waiting().size() == 0) {
                item.setSubLabel("No runs yet");
                return;
            }
            _sending = item;
            _practice.sync(method(:onSending));
        } else if (id == :plan) {
            openPlans();
        } else if (id == :connect) {
            openConnect(_practice);
        } else if (id == :settings) {
            openSettings();
        } else if (id == :record) {
            toggleRecording(item as WatchUi.ToggleMenuItem);
        } else {
            System.exit();
        }
    }

    function onSending(text as String) as Void {
        (_sending as WatchUi.MenuItem).setSubLabel(text);
        WatchUi.requestUpdate();
    }

    private function openPlans() as Void {
        var menu = new WatchUi.Menu2({ :title => "Plan" });
        var plans = _practice.plans.all();
        for (var i = 0; i < plans.size(); i++) {
            menu.addItem(new WatchUi.MenuItem(planTitle(plans[i]), plans[i]["date"] as String?, plans[i]["id"] as String, {}));
        }
        menu.addItem(new WatchUi.MenuItem(planTitle(null), null, "", {}));
        WatchUi.pushView(menu, new PlanMenuDelegate(_practice), WatchUi.SLIDE_LEFT);
    }

    // The same as on the phone, in resources/garmin-connect.xml, and the connection.
    private function openSettings() as Void {
        var menu = new WatchUi.Menu2({ :title => "Settings" });
        menu.addItem(new WatchUi.MenuItem("Worn on", wristTitle(), :wrist, {}));
        menu.addItem(new WatchUi.ToggleMenuItem("Garmin Connect", { :enabled => "Saves the practice", :disabled => "Saves nothing" }, :activity, Application.Properties.getValue("activity") as Boolean, {}));
        if (_practice.account.isConnected()) {
            menu.addItem(new WatchUi.MenuItem("Connect again", "To " + _practice.account.logName(), :connect, {}));
        }
        WatchUi.pushView(menu, new SettingsDelegate(_practice), WatchUi.SLIDE_LEFT);
    }

    (:storeVersion)
    private function toggleRecording(item as WatchUi.ToggleMenuItem) as Void {
    }

    (:testVersion)
    private function toggleRecording(item as WatchUi.ToggleMenuItem) as Void {
        if (item.isEnabled()) {
            try {
                _practice.recorder.recordWrist();
                item.setSubLabel("Recording, no buzzes");
            } catch (e) {
                item.setEnabled(false);
                item.setSubLabel(e.getErrorMessage());
            }
        } else {
            item.setSubLabel(_practice.recorder.save() ? "Saved" : "Not saved");
        }
        Buzz.muted = _practice.recorder.isRecordingWrist();
    }
}

class SettingsDelegate extends WatchUi.Menu2InputDelegate {
    private var _practice as Practice;

    function initialize(practice as Practice) {
        Menu2InputDelegate.initialize();
        _practice = practice;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == :wrist) {
            var wrist = Application.Properties.getValue("wrist") as Number;
            Application.Properties.setValue("wrist", wrist == 1 ? 2 : 1);
            item.setSubLabel(wristTitle());
        } else if (id == :activity) {
            Application.Properties.setValue("activity", (item as WatchUi.ToggleMenuItem).isEnabled());
        } else {
            openConnect(_practice);
        }
    }
}

function openConnect(practice as Practice) as Void {
    var view = new ConnectView(practice);
    WatchUi.pushView(view, new ConnectDelegate(view), WatchUi.SLIDE_LEFT);
}

class PlanMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _practice as Practice;

    function initialize(practice as Practice) {
        Menu2InputDelegate.initialize();
        _practice = practice;
    }

    // Back to the practice, past the menu this was opened from.
    function onSelect(item as WatchUi.MenuItem) as Void {
        _practice.session.choosePlan(item.getId() as String);
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
    }
}

// Shows the code of a pairing until it is allowed.
class ConnectView extends WatchUi.View {
    private var _practice as Practice;
    private var _pairing as Pairing;

    function initialize(practice as Practice) {
        View.initialize();
        _practice = practice;
        _pairing = new Pairing(practice.account, method(:onChange));
        _pairing.start();
    }

    function stop() as Void {
        _pairing.stop();
    }

    function onChange() as Void {
        if (_pairing.state == Pairing.DONE) {
            Buzz.pulses(2, 150);
            _practice.session.belongTo(_practice.account.id());
            _practice.sync(null);
            if (_practice.outbox.hasOthers()) {
                WatchUi.pushView(new WatchUi.Confirmation("Send another account's sessions here too?"), new OthersDelegate(_practice), WatchUi.SLIDE_IMMEDIATE);
            }
        }
        WatchUi.requestUpdate();
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        var center = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var state = _pairing.state;
        if (state == Pairing.WAITING) {
            dc.drawText(w / 2, h * 0.30, Graphics.FONT_TINY, "Allow this watch\non your phone", center);
            dc.drawText(w / 2, h * 0.52, Graphics.FONT_LARGE, _pairing.code, center);
            dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w / 2, h * 0.72, Graphics.FONT_XTINY, "Nothing there? Open\n" + _pairing.page, center);
            return;
        }
        var text = "Getting a code";
        if (state == Pairing.DONE) {
            text = "Connected to\n" + _practice.account.logName();
        } else if (state == Pairing.REFUSED) {
            text = "Not allowed";
        } else if (state == Pairing.EXPIRED) {
            text = "The code expired.\nTry again";
        } else if (state == Pairing.FAILED) {
            text = System.getDeviceSettings().phoneConnected ? "No connection\n(" + _pairing.failure + ")" : "The phone is\nnot connected";
        }
        dc.drawText(w / 2, h / 2, Graphics.FONT_SMALL, text, center);
    }
}

// Without a yes, they wait until the watch is paired with their account again.
class OthersDelegate extends WatchUi.ConfirmationDelegate {
    private var _practice as Practice;

    function initialize(practice as Practice) {
        ConfirmationDelegate.initialize();
        _practice = practice;
    }

    function onResponse(response as WatchUi.Confirm) as Boolean {
        if (response == WatchUi.CONFIRM_YES) {
            _practice.outbox.takeOthers();
            _practice.sync(null);
        }
        return true;
    }
}

class ConnectDelegate extends WatchUi.BehaviorDelegate {
    private var _view as ConnectView;

    function initialize(view as ConnectView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onBack() as Boolean {
        _view.stop();
        return false;
    }
}
