# Privacy

Go Juggle stores only what it needs to work.
There are no ads and no external tracking or analytics integrations.
Why is it free then? Because I like juggling. You are, however, free to [buy me a coffee](https://ko-fi.com/gojuggle) :)

## What is stored

- **Your account and settings:** your email address, username, and a hash of your password. Your email is used only for logging in and resetting your password. News via email is opt-in. Your email address is never shared with third parties.
- **What you put in:** your tricks, lists, projects, goals, tags, notes, and the practice you log, including when you logged it.
- **My own minimal analytics:** the number of active users.

Siteswap tools (Info, Generator, Graph, and the others) run in your browser and send nothing to the server.

## Practice videos on this device

Videos you choose or record on a trick page stay in your browser. Saving a copy uses device storage. Sharing a trick does not share those copies. You can delete a video from the trick or clear your account’s local videos in Profile → Settings. Clearing site data also removes them.

When you share a file from another app, the installed app’s service worker handles it locally. If the worker is unavailable, the browser may send the share request to the server, which does not save it. To avoid that possibility, choose the video from the trick page.

## Watches

If you connect a watch, it sends the runs you juggle: trick, start, length and catches. It also sends its model and, if you set it, the wrist you wear it on. The catches are counted on the watch, so the movements of your wrist are not sent.

The Garmin app can save your practice as an activity in Garmin Connect. That one also has your heart rate, and it goes to Garmin, not to Go Juggle. You can switch it off in the settings of the app.

You can disconnect a watch in Profile → Settings.

## Third-party providers

Go Juggle can embed content from external providers, but only if you accept it.
This lets me show videos without hosting them myself.
You can load a video once or allow videos to load automatically in this browser. Instagram and YouTube have separate settings. Change this choice under Profile → Settings → Privacy.

For other video links, your browser contacts the video host only when you load the video or open the link. Anyone who can see a trick’s links can also see any access token in a shared URL.

Third-party content providers:

- Instagram ([Instagram's privacy policy](https://privacycenter.instagram.com/policy))
- YouTube ([YouTube's privacy policy](https://www.youtube.com/howyoutubeworks/privacy/))
- Ko-fi ([Ko-fi's privacy policy](https://more.ko-fi.com/privacy))

Note that these providers may set their own cookies and can link your activity to your account if you are signed in to them in the same browser.

[Cloudflare](https://cloudflare.com)'s infrastructure is used to cache static assets.

Push-notifications rely on your browser vendor's notification service.

## What others can see

Others can see your username and the lists and tricks you make public or share by link.
If you make your juggler profile public, they can also see the information described below.

## Your data

You can export your practice logs from your profile.
To have your account and everything in it deleted, please reach out (see [About](/about)).
Self-service deletion is planned.


## Juggler profiles and practice maps

Your juggler profile starts private. If you make it public, anyone can view
your profile details, links, all-time practice statistics and enabled badges.
Uploaded profile images can be stored in Cloudflare R2. Image files are kept for 30 days after the last reference is removed so database backups can be restored. External links open their provider’s site.

Device location for practice sessions is off by default. Turning it on
requests browser permission. Go Juggle uses that permission to add pins to
future sessions after you save the setting. You can also place or remove
a pin yourself on the session page.
Exact coordinates are stored with the session. If you enable map sharing
and make your profile public, visitors see pins rounded to a fixed grid
roughly 1 km high. Public pins omit session dates, names and notes.

The practice map loads OpenStreetMap tiles. The tile provider receives your
IP address and requests for the areas you view.
