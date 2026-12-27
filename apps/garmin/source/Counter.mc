import Toybox.Lang;
import Toybox.Math;

// Counts how often the wrist swings during a run. A hand swings once for each of its
// catches, and also when it is empty for a beat, so a swing is not yet a catch.
//
// The gyroscope tells it best. The main direction of turning differs between tricks,
// so it is followed as the run goes on.
//
// It also tells how long the run was, better than a button: from its first swing to its
// last.
class Counter {
    private const RATE = 25; // samples a second it works with
    private const MOVING = 120.0; // degrees a second; slower is not juggling
    private const FASTEST = 7; // samples between two swings at least, 0.28 s
    private const TURN = 0.5; // how far it must swing back, in standard deviations
    private const MEMORY = 0.99; // of the direction, per sample: about four seconds
    // Samples without a swing after which the next one is not part of the run, 1.2 s. A
    // high, slow cascade has a swing a second.
    private const PAUSE = 30;
    // And after which nobody juggles any more, 2 s. Waiting longer costs nothing, since
    // the run ends with its last swing, while stopping too early would cut it in two.
    private const STILL = 50;
    // Fewer swings can be a hand that picks something up.
    private const ENOUGH = 5;

    // Swings since the last pause, and the most there were without one.
    private var _swings as Number = 0;
    private var _most as Number = 0;
    // The samples between the first and the last of those.
    private var _length as Number = 0;
    // The samples so far, at the first swing since the pause, and at the last one.
    private var _now as Number = 0;
    private var _first as Number = 0;
    private var _last as Number = -1000;

    // Samples a second that come in, and those of a step not complete yet.
    private var _step as Number;
    private var _sum as Array<Float> = [0.0, 0.0, 0.0];
    private var _summed as Number = 0;

    // For each axis: the slow part, which is taken off, and two smoothings.
    private var _slow as Array<Float> = [0.0, 0.0, 0.0];
    private var _smooth as Array<Float> = [0.0, 0.0, 0.0];
    private var _smoother as Array<Float> = [0.0, 0.0, 0.0];
    // How the axes move together: xx, yy, zz, xy, xz, yz.
    private var _spread as Array<Float> = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    private var _weight as Float = 0.0;
    private var _axis as Array<Float> = [0.5, 0.8, -0.3];

    private var _energy as Float = 0.0;
    private var _rising as Boolean = true;
    private var _extreme as Float = 0.0;

    function initialize(rate as Number) {
        _step = rate / RATE;
        if (_step < 1) {
            _step = 1;
        }
    }

    // The swings of the run. Reaching for the watch before or after it is left out, if
    // the hand rested in between.
    function swings() as Number {
        return _most;
    }

    // Whether there was a run, and nothing for a while since. What follows is not counted.
    function isOver() as Boolean {
        return _most >= ENOUGH && _now - _last > STILL;
    }

    // How long the run took, in milliseconds, or null if there were too few swings to tell.
    // The last swing takes as long as the others.
    function length() as Number? {
        return _most < ENOUGH ? null : _length * (1000 / RATE) * _most / (_most - 1);
    }

    // Degrees a second around each axis, as the gyroscope gives them.
    function add(x as Array<Float>, y as Array<Float>, z as Array<Float>) as Void {
        for (var i = 0; i < x.size(); i++) {
            _sum[0] += x[i];
            _sum[1] += y[i];
            _sum[2] += z[i];
            _summed += 1;
            if (_summed == _step) {
                step(_sum[0] / _step, _sum[1] / _step, _sum[2] / _step);
                _sum = [0.0, 0.0, 0.0];
                _summed = 0;
            }
        }
    }

    private function step(x as Float, y as Float, z as Float) as Void {
        _now += 1;
        _energy += (x * x + y * y + z * z - _energy) * 0.15;
        var v = [filter(0, x), filter(1, y), filter(2, z)] as Array<Float>;

        var s = _spread;
        var add = [v[0] * v[0], v[1] * v[1], v[2] * v[2], v[0] * v[1], v[0] * v[2], v[1] * v[2]] as Array<Float>;
        for (var i = 0; i < 6; i++) {
            s[i] = s[i] * MEMORY + add[i];
        }
        _weight = _weight * MEMORY + 1;

        // One step towards the direction with the most movement.
        var a = _axis;
        var b = [
            s[0] * a[0] + s[3] * a[1] + s[4] * a[2],
            s[3] * a[0] + s[1] * a[1] + s[5] * a[2],
            s[4] * a[0] + s[5] * a[1] + s[2] * a[2]
        ] as Array<Float>;
        var length = Math.sqrt(b[0] * b[0] + b[1] * b[1] + b[2] * b[2]).toFloat();
        if (length > 0) {
            _axis = [b[0] / length, b[1] / length, b[2] / length] as Array<Float>;
        }
        // The length is the variance in that direction.
        var deviation = Math.sqrt(length / _weight).toFloat();
        follow(v[0] * _axis[0] + v[1] * _axis[1] + v[2] * _axis[2], TURN * deviation);
    }

    // Keeps what is between 0.5 and 4 swings a second.
    private function filter(i as Number, value as Float) as Float {
        _slow[i] += (value - _slow[i]) * 0.12;
        _smooth[i] += (value - _slow[i] - _smooth[i]) * 0.55;
        _smoother[i] += (_smooth[i] - _smoother[i]) * 0.55;
        return _smoother[i];
    }

    // A swing is over when the wrist turns back far enough.
    private function follow(value as Float, enough as Float) as Void {
        if (_rising) {
            if (value > _extreme) {
                _extreme = value;
            } else if (_extreme - value > enough) {
                _rising = false;
                _extreme = value;
                if (_now - _last >= FASTEST && _energy > MOVING * MOVING && !isOver()) {
                    if (_now - _last > PAUSE) {
                        _swings = 0;
                        _first = _now;
                    }
                    _swings += 1;
                    if (_swings > _most) {
                        _most = _swings;
                        _length = _now - _first;
                    }
                    _last = _now;
                }
            }
        } else if (value < _extreme) {
            _extreme = value;
        } else if (value - _extreme > enough) {
            _rising = true;
            _extreme = value;
        }
    }
}
