import Toybox.Attention;
import Toybox.Lang;

// Buzzes are how the watch talks to someone who looks at their props.
module Buzz {
    // The sensors feel a buzz, and a detector must not learn from it.
    var muted as Boolean = false;

    function pulses(count as Number, length as Number) as Void {
        if (muted || !(Attention has :vibrate)) {
            return;
        }
        var pattern = [] as Array<Attention.VibeProfile>;
        // A pattern holds eight entries, so at most four pulses.
        for (var i = 0; i < count && i < 4; i++) {
            pattern.add(new Attention.VibeProfile(100, length));
            pattern.add(new Attention.VibeProfile(0, 150));
        }
        Attention.vibrate(pattern);
    }
}
