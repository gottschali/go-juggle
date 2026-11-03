# Changelog

Short notes about new features, newest first.

<!--
Add an entry per release at the top, e.g.

## October 2026

- **Training constraints.** Keep a session to the tricks that fit today: at most five balls, nothing above a 5, only patterns with a 4 in them. Its review slots, the suggestions, the review queue and the trick pickers keep to them, and you can still log any trick. A routine carries its constraints into every plan made from it. See [training constraints](/help/constraints).
- **Filter your tricks by pattern.** The trick library's Advanced filters: period (a range or specific periods, even or odd), the height range, the throw heights a pattern must use or leave out, async, sync, multiplex or passing, prime and excited, the multiplex size, and conditions on anything else about the pattern. Sync and multiplex tricks filter like any other.
- **Search with a regular expression.** The trick library's search and the generator's notation filter are one search now: the code button reads it as a regular expression, and both find a pattern by any rotation.
- **Share a project by link.** Anyone with the link sees your goals and how far along you are.
-->

## November 2026

- **Sync and multiplex in the animator.** The 3D animator and the little previews on the trick cards now juggle sync patterns like (4,4) and multiplex patterns like [43]23, where they used to show only vanilla ones. A hand holding several props at once shows them side by side. Passing is still not animated.
- **Full period.** A siteswap's info page shows, next to its period, how many beats pass until every prop is back in the hand it started in: the 3 cascade has period 1 but needs 6 beats, and 741 needs 12. The orbits it lists are now the real ones, so 531 has two (the 5 and 1, and the 3) however many props share them.
- **A new ladder diagram.** The ladder on a siteswap's info page has one drawing for every valid pattern now, sync, multiplex and passing included, where it used to be vanilla only. A row for each hand, or one axis; one period, two, or the full period; coloured by orbit, by prop (to tell apart the props that share an orbit, like the four of 741) or by height. Point at a throw to light up its whole orbit, or at a beat's number to see the state there. Wrap it into a circle (the permutation circle is part of this diagram now, with a ring for each hand), or make it endless, where throws come in from the left and run on to the right. Copy the diagram as text to print or paste.
- **Game: easier swipes, shareable patterns.** A short flick is a throw, and with only the open throws keyable (the easiest hints) a swipe lands on the nearest throw you can make, so a 1 no longer runs out your time. The Pattern mode's address carries the pattern you typed, so you can share it.
- **Transition Grid.** The Siteswap Diagram app is renamed to Transition Grid, to make room for the ladder diagram.
- **Fixed:** a siteswap with an asterisk counts both its halves: (6x,4)* has a period of 2 and 4 catches a round, as (6x,4)(4,6x) does, and (4,2x)* is named the box like (4,2x)(2x,4).

## October 2026

- **The Siteswap Game, and the Trainer is part of it.** Key in each throw of a siteswap before its beat is up. Levels get faster and higher, and start with hints that ease off: the time you have, the throws that are open to you, then only those. Freestyle lets you throw whatever you like and lists the patterns you juggle (a loop back to a state you were in), each linked to its info page. Pattern is the old Trainer: any siteswap, once or on a loop (the infinity box), with a metronome that ticks lower on a held beat. Switch on Autoplay and the pattern plays itself, as an animation with the reel and metronome, and you can pause it. Turn on the state graph to see where in it you are, and on a phone press Play for a full screen view and swipe up on the throwing hand's side, as high as the throw. Hands now scoop each ball in as they catch it. When you end a run on a clash, a diagram of the throws shows which arcs came down together. Doing nothing is the throw when no ball comes down, so there is no 0 key. Clear a level for confetti, finish them all for a screen to share and challenge friends, or switch on Hardcore, where a failed level sends you back to level 1. There are 15 levels, slow at first and with several on each of the first ball counts. A key before its part of the beat is too early, and so is a swipe from the wrong hand. Your best levels are kept in this browser and, signed in, in your account. A failed level keeps its pattern, so you can learn it. Enter, or a press on the stage, starts over. Old Trainer links still work.
- **Announcements.** News about Go Juggle, like a new feature or planned downtime, shows in the bell at the top of the page until you dismiss it. Signed in, a dismissed announcement stays dismissed on all your devices.
- **Failures say so.** When something you do can't be saved, a message in the corner says what didn't happen and why. Many actions used to fail without a word. A form or a page that couldn't load gives the reason too, where it used to give only a status code.
- **Graph around a state.** In the Graph app, give a state and a max distance to see only the states within that many throws of it.
- **A tidier generator.** Props, period and height range stay on the page; the throw heights, the prime, excited, single-orbit and repeats filters, multiplex and the result limit open from a Filters button, with a line beside it saying what they narrow the search to.
- **Repeats count once.** A siteswap that repeats itself is the shorter pattern: 531531 is 531 and 33 is 3, so a trick saved as either is the same trick, and a siteswap's info shows the short form. The generator leaves repeats out unless you switch its Repeats filter to Include or Only.
- **Milestones.** Make a few goals stand out: edit a goal (the pencil beside it) and switch on Milestone. You can have five you haven't reached yet. A milestone wears a trophy wherever your goals are listed, and the day you reach one gets a larger orange mark on the activity calendar. You can now edit a goal's target or text too.
- **See a trick's progress.** The Progress button by a trick's records charts the best run of each day you practised it and the record they add up to, in catches or in time, over the last 3 months, a year, or all of it. Once there are enough days, a trend line runs on ahead: "at this rate, about 213 catches by 13 Nov". Your goals for a best run are lines across the chart, and each open one says when you'd reach it at this rate, and whether that's before its deadline. A trick whose record has stood for three weeks of practice gets a Plateau badge, a cue to practise it differently.
- **A trick's page, tidied.** The pattern juggles beside the trick's name, and the prop badge shows as many balls as the trick takes. Your tags sit right after the name, each opening your library filtered to it. Share a trick from the top bar. Copy is now **Fork**, which no longer reads like the clipboard. Adding a link or a related trick opens from a small + beside its heading, and removing one only shows in edit mode, so a tap while reading can't delete it.
- **Logs where you log.** A trick's newest five logs sit under the form that adds them, with the rest a click away, and the goal form below is marked New goal so a run doesn't land in it by mistake. Suggested goals say "c." for catches.
- **Review bars are targets.** A trick's review bar no longer offers a limit; a plan entry still can. A plan made from a routine links back to it, and the [help](/help/plans) says when a trick joins the review and which logs count.
- **Help with pictures, and previews.** Every help article carries the icon the app uses for its concept, beside its title. With a mouse, resting on a link to a help article shows its icon, title and a short summary.
- **Search from anywhere.** Press Ctrl+K (⌘K on a Mac), or the Search box at the top of the navigation, to find a page, a glossary term or a siteswap's info from any page; Enter opens the first match.
- **Add earlier logs to a session.** Logged a few tricks before remembering to start a session? The session's page lists that day's logs that are in no session, to add one at a time or all at once.
- **Time and catches, one metric.** Every pattern has a rate in catches per minute, so a run logged as a duration counts towards a catches goal and the other way round. A record shows the other reading behind it ("Best: 2m 30s (~ 620 catches)"), an estimate is always marked with a tilde, and runs under 10 seconds are left out of it. Log one run both ways with the "+ time" button (one log, with its catches per second) and the app learns your own rate for that trick; you can set it by hand too, per minute or per second. A trick's records are one card: the best run with the day you set it, and a recent figure (the middle of your last 10 logs) in place of the all-time mean.
- **Lists absorbed projects.** Every list can carry goals on its items, so there is one kind of collection instead of two. Your projects are lists now, with the same links.
- **Help pages.** What tricks, lists, goals, logs, plans, routines and tags are, and what an account is for, at [/help](/help), with a question mark beside each of them in the app.
- **Tag colors.** Pick a tag's color, or let the app keep choosing.
- **The same pattern, your other tricks.** A trick's page links the tricks whose siteswap is a rotation of its own, with the record over all of them. Search finds them too: typing 1663 finds 6631.
- **Correct a log.** Fix a log's value or date, and add one for practice that happened before the account or on paper.
- **A goal's list.** A goal that sits on a list links to it.
- **Goals by achievement date.** Sort your goals by when you reached them.
- **Warm up first.** A plan can lay itself out as a session is practised: a prerequisite before the trick that needs it, otherwise the fewest props first.
- **Review slots fall back to Up next.** Nothing due no longer means an empty slot while tricks wait in the queue, and a queued trick is no longer suggested as stale.
- **Fixed:** a bar with no hand named counts both hands' logs, not whichever side came first. Reordering a plan or a list works on a phone. A plan row no longer says the bar twice. The animator stopped covering what came after it. The trivia dialog fits a phone. Deleting a trick takes its goals with it. A goal with a target can be made a milestone, and editing one keeps it a milestone. A trick's siteswap is always saved in its usual rotation, so 144 becomes 441 however you enter it, and a siteswap's info only says Normalized when it is. Sync and passing siteswaps are checked for collisions, so one like (6,6)(4,4)(2,2), or a sync throw of odd height, is no longer called valid; (4,2x)* is understood as its mirrored half. A passing pattern counts every juggler's props: <3|3> has 6, not 3. Sync, multiplex and passing patterns are marked prime and excited when they are, so the generator's Prime only finds multiplex patterns; a composite one shows the prime patterns it is made of, and rotations and mirror images of one are the same trick ((2x,4)(4,2x) is (4,2x)*). Saving a trick, tag or routine under a name you already use, adding a link or related trick twice, or a log a session can't take now says so plainly instead of showing a database error. Dragging a trick to a new place in a list works again.
- **Plan a session.** Lay out what you mean to practise on a day, in order, then start it: what you planned is what you log against.
- **Up next.** Put a trick on the queue from its page, from the review list or from the suggestions, and it waits for your next session.
- **Routines.** Keep a plan you run again (warmup, the tricks you are working on, a cooldown), or save a session you liked as one.
- **The bar.** Say what counts as having practised a trick ("50 catches", "10 minutes", "10 attempts", "at most 15 minutes"), suggested from your own logs. A plan entry can set its own.
- **An alarm on the clock.** A plan entry with a time budget can ring when the time is up, so the warmup ends when it should.
- **Spaced repetition.** Tricks come back around on a schedule read from how well your sessions went, with the whole schedule and every grading on the trick's page.
- **Your practice first.** Signed in, the dashboard opens with your streak, your activity calendar and the goals closest to done.
- **Open a day.** Click a day of the activity calendar to see how long you juggled and every log of that day.
- **All your logs.** The profile has a Logs tab listing every practice log.
- **Left and right.** Patterns with an even period, like 7441, can be logged and aimed at per hand, without a second trick.
- **Count in rounds.** Type 12r for 12 rounds of the pattern; it works out the catches.
- **Duration on phones.** A picker with reels and quick picks instead of tiny fields.
- **Project icons.** Give a project an emoji; its goals show it.
- **Goals by trick.** Add a goal to a project by picking its trick.
- **Looser search.** "5 cascade" now finds "5b cascade".
- **Fixed:** logs made on a trick's page during a session now go into the session, and earlier ones were linked to theirs.
