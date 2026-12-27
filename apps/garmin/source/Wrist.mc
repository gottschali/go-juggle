import Toybox.Lang;
import Toybox.Sensor;

// Reads the motion sensors, for as long as a run is counted or a recording goes on.
// Garmin allows one listener, so both share this one.
class Wrist {
    private var _counter as Counter?;
    private var _over as Method() as Void or Null;
    private var _done as Method(swings as Number, length as Number?) as Void or Null;
    private var _recording as Boolean = false;
    private var _listening as Boolean = false;

    function record(on as Boolean) as Void {
        _recording = on;
        update();
    }

    // `over` is called when the juggling has stopped, unless the button was faster.
    function startCounting(over as Method() as Void) as Void {
        settle();
        _over = over;
        _counter = new Counter(Sensor.getMaxSampleRate());
        update();
    }

    // The sensors report once a second, so the end of the run is still to come. `done`
    // gets the count when it is there, and how long the run took if the swings tell.
    function stopCounting(done as Method(swings as Number, length as Number?) as Void) as Void {
        _done = done;
        if (!_listening) {
            settle();
        }
    }

    // The swings so far, or -1 if nobody counts.
    function swings() as Number {
        return _counter == null ? -1 : (_counter as Counter).swings();
    }

    function onData(data as Sensor.SensorData) as Void {
        var gyro = data.gyroscopeData;
        if (_counter != null && gyro != null) {
            (_counter as Counter).add(gyro.x, gyro.y, gyro.z);
            if (_done == null && (_counter as Counter).isOver()) {
                (_over as Method() as Void).invoke();
            }
        }
        settle();
        update();
    }

    // Gives the last run the count so far, if its last second is still to come.
    function settle() as Void {
        var done = _done;
        if (done != null) {
            var counted = swings();
            var length = _counter == null ? null : (_counter as Counter).length();
            _done = null;
            _counter = null;
            done.invoke(counted, length);
        }
    }

    private function update() as Void {
        var wanted = _recording || _counter != null;
        if (wanted == _listening) {
            return;
        }
        if (wanted) {
            var rate = Sensor.getMaxSampleRate();
            try {
                Sensor.registerSensorDataListener(method(:onData), {
                    :period => 1,
                    :accelerometer => { :enabled => true, :sampleRate => rate },
                    :gyroscope => { :enabled => true, :sampleRate => rate }
                });
                _listening = true;
            } catch (e) {
                // Without the sensors a run still has its time.
                _counter = null;
            }
        } else {
            Sensor.unregisterSensorDataListener();
            _listening = false;
        }
    }
}
