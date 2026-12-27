# ADR 0003: Comparing catches and time

Proposed · 2026-10-17 · #203, #123

Store each run once, even when the juggler records both measurements.
Goals estimate only missing values. Use the juggler's override, then
total catches divided by total timed minutes, then the pattern rate.
Compare jugglers using only the pattern rate so personal overrides cannot
change rankings.

Short runs overrepresent startup time. Skip conversions below ten seconds
and display estimated catches only from one minute. Session bars trigger
alarms and completion, so they require measured values.
