# ![](icon:watch) Smartwatch Integration

Logging your juggling practice is annoying. Many people don't do it. However, if it is done consistently it opens up a lot of opportunities, e.g. to detect patterns you are struggling with, and could supply you with suggested prerequisite exercises. The idea is to let your smartwatch be smart and log the practice for you.

This is a work in progress. I'm testing with a prototype. If you have ideas or want to help, please reach out!

It builds on [CatchCounter](https://github.com/YAWNICK/CatchCounter) by YAWNICK, a university project that counts catches from the accelerometer of a Garmin watch.

## Time Stopping

Otherwise, jugglers use traditional stopwatches, e.g., analogue ones, their smartphones, or [the stopwatch built in Go Juggle](app:practice-log).

1. As a stopwatch, you still press the buttons
2. Detects juggling automatically, times your run
3. Or even counts the exact number of catches

Precision will not be perfect, but the average will show a clear trend.

## Stats

Using the sensors of the watch, we might extract useful data such as the acceleration of the hands when throwing. This can all be visualized.

## Challenges

There are many different watch operating systems and devices. Supporting all of them will be difficult. Ideally, there should be no need for a companion app to be installed.

<svg viewBox="0 0 570 230" style="display: block; width: 100%; max-width: 570px; height: auto; margin: var(--mantine-spacing-md) auto" font-size="16" text-anchor="middle" dominant-baseline="central">
  <g style="fill: var(--mantine-color-dimmed)">
    <text x="68" y="24">frontends</text>
    <text x="228" y="24">common core</text>
    <text x="385" y="24">wearables</text>
    <text x="522" y="24">devices</text>
  </g>
  <g fill="none" stroke="currentColor" stroke-width="1.5">
    <line x1="117.9" y1="105.6" x2="166" y2="120.6" />
    <line x1="117.9" y1="174.4" x2="166" y2="159.4" />
    <line x1="289.6" y1="120.4" x2="338.4" y2="104.8" />
    <line x1="289.6" y1="159.6" x2="338.4" y2="175.2" />
    <line x1="434.2" y1="77.4" x2="489.5" y2="63.3" />
    <line x1="435.5" y1="101.1" x2="488.3" y2="112.6" />
    <line x1="440" y1="190" x2="484" y2="190" />
    <ellipse cx="68" cy="90" rx="60" ry="28" />
    <ellipse cx="68" cy="190" rx="60" ry="28" />
    <ellipse cx="228" cy="140" rx="72" ry="38" />
    <ellipse cx="385" cy="90" rx="55" ry="28" />
    <ellipse cx="385" cy="190" rx="55" ry="28" />
    <g stroke-dasharray="4 4">
      <ellipse cx="522" cy="55" rx="38" ry="16" />
      <ellipse cx="522" cy="120" rx="38" ry="16" />
      <ellipse cx="522" cy="190" rx="38" ry="16" />
    </g>
  </g>
  <g fill="currentColor">
    <text x="68" y="90">Go Juggle</text>
    <text x="68" y="190">other apps</text>
    <text x="228" y="131">Juggle Watch</text>
    <text x="228" y="151">Interface</text>
    <text x="385" y="90">WearOS</text>
    <text x="385" y="190">Garmin</text>
  </g>
</svg>

## Go Juggle Integration

The way I envision it is a one-time setup with your "Go Juggle" account. Then you can send training plans to your device. On the watch you would start the Juggle Counter, maybe with the plan which lets you step through your tricks. Or you start a plain session. If you stop the activity, the training data is sent to "Go Juggle", available as normal logs.
