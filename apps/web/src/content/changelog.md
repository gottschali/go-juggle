# Changelog

Short notes about new features, newest first.

<!-- If you are to add new entries, follow the style of the existing ones. focus on conciseness. motivate why it was changed and what it now enables -->

## December 2026

- **Profile.** Allows you to create a public profile. You can set your favorite trick and display your stats. You can have a profile pic too.
- **Badges.** Some gamification arrived in the form of badges you can earn.
- **Juggling Map.** Training Logs support setting a location now (previously that was just a freetext note). This enables you to create a map of everywhere you have juggled so far.

## November 2026

- **Audio Counter.** New model times your runs by detecting the starting and stopping of juggling. A small machine learning model replaces the old naive tracker. Everything runs local on the device. It needs more training data and is still quite inaccurate.
- **Video Tracker.** Proof of concept implementation of a [Video Tracker](/apps/video) based on Cozen's et. al. research. Detects the balls flight paths and catches. It also runs locally on your device and the videos stay local.
- **A blog.** Explanations, trivia and news from the making of Go Juggle, at [/blog](/blog).
- **Supported by the ETH Student Project House.**
- **Sync patterns and polyrhythms.** Add first support for the [polyrhythm](/help/glossary/polyrhythm) siteswap extension. Can enter patterns for example as `({4,4,4},{6,6})`. Supported in the siteswap info, animator, and partially in the generator.
- **Animator Sync and Multiplex** added basic support for sync and multiplex pattern. Also added a metronome there to _hear_ the pattern, especially useful for polyrhythms.
- **State graph algorithms.** You can pick graph algorithms to run on the [state graph](/apps/graph), for example to find a minimal patterns that visits all states.
- **Share a pattern.** Share a pattern with your friend. A preview image is shown showing its shape and notation.
- **Game: lives, and easier swipes.** In the [siteswap game](/apps/game) the swiping is easier. In the hardcore mode you get 3 lives.
- **Your tricks and the library, tidied.** Cleaned up the interface and applied consistent pattern.
- **Navigation.** Search (try the Ctrl-K shortcut) shows also articles and pages such as About or the the Changelog.
- **Fixed:** saving patterns to a new list no longer leaves an empty list behind. "Up next instead" on a plan no longer fails.
- **Mobile.** Dialogs sit above the on-screen keyboard.

## October 2026

- **The Siteswap Game.** Game where you can swipe to juggle siteswaps or by pressing buttons. As levels or in freestyle mode.
- **Announcements.** Go Juggle News as dismissable notifications.
- **Failures say so.** Show erorrs clearly instead of failing quietly in the bakcgroundin the bakcground
- **Graph around a state.** In the Graph app, give a state and a max distance to see only the states within that many throws of it. Otherwise large graphs can be hard to read.
- **A tidier generator.** Reworked the filters and share them with the library search.
- **Repeats count once.** A siteswap that repeats itself is the shorter pattern: 531531 is 531 and 33 is 3, so a trick saved as either is the same trick. The generator leaves repeats out unless you switch its Repeats filter to Include or Only.
- **Plan, practise, review.** You can now plan your sessions and add the tricks you want to practice. If you have a goal in mind you can also set a bar for completion. Keep them as Templates to easily reuse them. You can also add text notes or add timers when you want for eexample to practice a trick for "at most 15 minutes".
- **Goals and projects.** Goals are editable. Can be turned into a Milestone for imported ones.
- **Catches and Duration Conversion.** Added rates to convert between catches and durations. A record shows the other reading behind it ("Best: 2m 30s (~ 620 catches)").
- **Left and Right Hand.** For patterns with an even period (like 7441) you can enter logs for the left (L) or right hand (R). Also available for goals so you can work balancing both sides.
- **Logging Shortcus.** Enter "r" at the end if you counted rounds instead of catches. For example "40r" of 7441 instead of 160. This also factors in 0 or 2 which are not counteded.
- **Help and search.** Add the [/help](/help) page. The articles are in a draft state.
- **Search.** Press Ctrl+K (⌘K on a Mac), or the Search box at the top of the navigation, to find a page or app. Useful shortcut: type a siteswap and it opens the info page!
- **See a trick's progress.** The "Progress" button visualizes your progress you have on a trick using what you have logged.
- **A trick's page, tidied.** Reworked the trick page. Share a trick from the top bar. Copy is now "Fork", which no longer reads like the clipboard.
- **Tag colors.** Pick a tag's color, or let the app keep choosing.
- **The same pattern, your other tricks.** A trick's page links the tricks whose siteswap is a rotation of its own, with the record over all of them. Search finds them too: typing 1663 finds 6631.
- **Fixed:** a bar with no hand named counts both hands' logs, not whichever side came first. Reordering a plan or a list works on a phone. A plan row no longer says the bar twice. The animator stopped covering what came after it. The trivia dialog fits a phone. Deleting a trick takes its goals with it. A goal with a target can be made a milestone, and editing one keeps it a milestone. A trick's siteswap is always saved in its usual rotation, so 144 becomes 441 however you enter it, and a siteswap's info only says Normalized when it is. Sync and passing siteswaps are checked for collisions, so one like (6,6)(4,4)(2,2), or a sync throw of odd height, is no longer called valid; (4,2x)* is understood as its mirrored half. A passing pattern counts every juggler's props: <3|3> has 6, not 3. Sync, multiplex and passing patterns are marked prime and excited when they are, so the generator's Prime only finds multiplex patterns; a composite one shows the prime patterns it is made of, and rotations and mirror images of one are the same trick ((2x,4)(4,2x) is (4,2x)*). Saving a trick, tag or routine under a name you already use, adding a link or related trick twice, or a log a session can't take now says so plainly instead of showing a database error. Dragging a trick to a new place in a list works again.
- **Your practice first.** When signed in, the dashboard opens with your streak, your activity calendar and the goals closest to done.
- **Open a day.** Calendar shows a summary of that day when clicked.
- **All your logs.** The profile has a Logs tab listing every practice log.
- **Looser search.** "5 cascade" now finds "5b cascade".
- **Fixed:** logs made on a trick's page during a session now go into the session, and earlier ones were linked to theirs.
