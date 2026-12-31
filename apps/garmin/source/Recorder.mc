import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.Application;
import Toybox.FitContributor;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.SensorLogging;
import Toybox.Timer;

// Saves the practice as an activity of the watch, which is how it gets into Garmin Connect.
// Every run and every pause is a lap of it. How the fields are shown is in
// resources/garmin-connect.xml.
class Recorder {
    // Milliseconds without a run after which the pause does not count as practice.
    private const LONGEST_PAUSE = 300000;
    // Bytes that a trick's name may have. The field has one more, for the end.
    private const LONGEST_NAME = 31;

    // The fields, by the id that Garmin Connect knows them by.
    private const TRICK = 0;
    private const LAP_CATCHES = 1;
    private const RUN_CATCHES = 2;
    private const CATCHES = 3;
    private const RUNS = 4;

    private var _wrist as Wrist;
    private var _activity as ActivityRecording.Session?;
    private var _fields as Array<FitContributor.Field> = [] as Array<FitContributor.Field>;
    // The catches of each run.
    private var _counts as Array<Number> = [] as Array<Number>;
    private var _pause as Timer.Timer = new Timer.Timer();
    // Set while the wrist is recorded, see recordWrist.
    private var _logger as Object?;

    function initialize(wrist as Wrist) {
        _wrist = wrist;
    }

    // The first run starts the activity, unless the juggler does not want one.
    function startRun(trick as String) as Void {
        _pause.stop();
        if (_activity == null) {
            if (!(Application.Properties.getValue("activity") as Boolean)) {
                return;
            }
            begin(ActivityRecording.createSession({
                :name => "Juggling",
                :sport => Activity.SPORT_GENERIC,
                :subSport => Activity.SUB_SPORT_GENERIC
            }), "trick");
        } else {
            var activity = _activity as ActivityRecording.Session;
            if (!activity.isRecording()) {
                activity.start();
            }
            activity.addLap();
        }
        describe(trick);
    }

    // The catches of the run so far, for the chart.
    function setCatches(catches as Number) as Void {
        set(RUN_CATCHES, catches);
    }

    // `catches` is null if it was too short to be a run.
    function endRun(catches as Number?) as Void {
        if (_activity == null) {
            return;
        }
        if (catches != null) {
            set(LAP_CATCHES, catches);
            _counts.add(catches);
            sumUp();
        }
        (_activity as ActivityRecording.Session).addLap();
        describe("");
        if (!isRecordingWrist()) {
            _pause.start(method(:onLongPause), LONGEST_PAUSE, false);
        }
    }

    // The lap of the run stays, a watch cannot take it back.
    function undo() as Void {
        if (_counts.size() > 0) {
            _counts = _counts.slice(0, -1);
            sumUp();
        }
    }

    function onLongPause() as Void {
        if (_activity != null) {
            (_activity as ActivityRecording.Session).stop();
        }
    }

    // The practice is over. A recording of the wrist goes on until it is switched off.
    function finish() as Void {
        if (!isRecordingWrist()) {
            save();
        }
    }

    function save() as Boolean {
        if (_activity == null) {
            return false;
        }
        var activity = _activity as ActivityRecording.Session;
        _pause.stop();
        if (activity.isRecording()) {
            activity.stop();
        }
        var saved = false;
        if (_counts.size() > 0 || isRecordingWrist()) {
            saved = activity.save();
        } else {
            activity.discard();
        }
        Sensor.setEnabledSensors([] as Array<Sensor.SensorType>);
        _wrist.record(false);
        _activity = null;
        _logger = null;
        _fields = [] as Array<FitContributor.Field>;
        _counts = [] as Array<Number>;
        return saved;
    }

    function isRecordingWrist() as Boolean {
        return _logger != null;
    }

    // Also records how the wrist moves, the data that a detector for runs is built from.
    (:testVersion)
    function recordWrist() as Void {
        save();
        var logger = new SensorLogging.SensorLogger({
            :accelerometer => { :enabled => true },
            :gyroscope => { :enabled => true }
        });
        // Garmin's own example listens while it logs, so we do too.
        _wrist.record(true);
        // fetch-recordings.sh tells recordings from other activities by the field's name.
        begin(ActivityRecording.createSession({
            :name => "Juggling",
            :sport => Activity.SPORT_GENERIC,
            :subSport => Activity.SUB_SPORT_GENERIC,
            :sensorLogger => logger
        }), "juggling_trick");
        _logger = logger;
        describe("");
    }

    (:testVersion)
    function secondsOfWrist() as Number {
        var stats = _logger == null ? null : (_logger as SensorLogging.SensorLogger).getStats();
        return stats == null ? 0 : stats.samplePeriod;
    }

    private function begin(activity as ActivityRecording.Session, trickField as String) as Void {
        Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE] as Array<Sensor.SensorType>);
        var number = FitContributor.DATA_TYPE_UINT32;
        _fields = [
            activity.createField(trickField, TRICK, FitContributor.DATA_TYPE_STRING, { :mesgType => FitContributor.MESG_TYPE_LAP, :count => LONGEST_NAME + 1 }),
            activity.createField("lap_catches", LAP_CATCHES, number, { :mesgType => FitContributor.MESG_TYPE_LAP }),
            activity.createField("run_catches", RUN_CATCHES, number, { :mesgType => FitContributor.MESG_TYPE_RECORD }),
            activity.createField("catches", CATCHES, number, { :mesgType => FitContributor.MESG_TYPE_SESSION }),
            activity.createField("runs", RUNS, number, { :mesgType => FitContributor.MESG_TYPE_SESSION })
        ] as Array<FitContributor.Field>;
        _activity = activity;
        sumUp();
        activity.start();
    }

    // The lap that begins is a run of `trick`, or a pause if that is empty.
    private function describe(trick as String) as Void {
        var name = "";
        var letters = trick.toCharArray();
        for (var i = 0; i < letters.size(); i++) {
            var longer = name + letters[i].toString();
            if (longer.toUtf8Array().size() > LONGEST_NAME) {
                break;
            }
            name = longer;
        }
        set(TRICK, name);
        set(LAP_CATCHES, 0);
        set(RUN_CATCHES, 0);
    }

    private function sumUp() as Void {
        var catches = 0;
        for (var i = 0; i < _counts.size(); i++) {
            catches += _counts[i];
        }
        set(CATCHES, catches);
        set(RUNS, _counts.size());
    }

    private function set(id as Number, value as Number or String) as Void {
        if (id < _fields.size()) {
            _fields[id].setData(value);
        }
    }
}
