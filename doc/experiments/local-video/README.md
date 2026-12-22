# Local and cloud practice clips (GO-272)

**Build the local picker before Video Analysis export.** Start with a preview that lasts for one visit. Offer an explicit option to save a separate copy in this browser when someone wants to compare sessions. Keep a file handle as an optional desktop convenience. For access across devices, use an external cloud link with provider access controls. Anyone who can read the trick's links can currently obtain the complete URL.

## What worked

The same 105-second, 15.2 MB MP4 was used throughout. The browsers were desktop Chromium at 1280 px and a separate Chromium profile emulating a Pixel 7 at 412 px. The fallback also ran at 375 px with the file picker API disabled. A fresh browser profile simulated a device change. No physical phone was connected. WebKit could not start because the local runtime lacked libicudata.so.76.

| Method | Reload and restart | Loss of access | Different profile |
| --- | --- | --- | --- |
| Choose a file for this visit | Played on both. Reload discarded the preview. | Choosing the file again restored playback. | No clip. |
| Remember the original file | A desktop file dropped into Chromium yielded a real handle. The handle survived reload and restart, but permission did not. | The page offered permission renewal or picking again. Reselecting worked. Moving the file while permission was unavailable still showed the permission prompt. | The handle stays in the original browser store. |
| Save a browser copy | Played after reload and browser restart on both, even with the original temporarily moved during reload. | Clearing IndexedDB removed the saved clip. Reselecting worked. Forgetting the copy left the original intact. | A second profile showed no clip while the first still had one. |
| Open a Polybox share externally | Fresh signed-out profiles played the video before and after reload on both layouts. | An invalid share returned HTTP 404 with no player. The real share was left active. Actual revocation and account-only access remain untested. | Both profiles could play the same URL without a login. |

These tests used browser automation to choose files and start playback. They do not establish native gallery behavior, persistent permission on a real phone, or transfer between physical devices. Before release, repeat on Android Chrome and iOS Safari, including gallery selection, storage pressure, closing the browser, denying access and selecting again. Use a disposable cloud share to test revocation from a second device without changing a member's link.

## Where the data goes

The standalone page reads a selected file into a temporary blob URL. Only an explicit save writes a handle or a copy to its own IndexedDB database. Browser request events and the static server log showed only GET requests for the page and script during local testing. No clip bytes, filename, device path or handle went to the server. The page blocks connections and only permits blob media. Local storage is shared by people using that browser profile. It is neither an account boundary nor a backup.

For the cloud comparison, the browser opened the existing share in another tab. No real share was added to a trick. In a temporary Postgres test, a synthetic Media URL with a token was attached to a private trick on a shared list. A signed-out list reader received the exact URL, and a signed-in reader's fork retained it. See [the shared-list test](../../../internal/service/trick_service_test.go), [link reads and copying](../../../internal/service/trick_service.go) and [link queries](../../../internal/db/queries/trick_links.sql). The test used a temporary version of the shared-list case with Media and full URL equality assertions. Removing the link from the original trick cannot recall copies. Provider access controls still apply.

## Implementation boundary

- In the app, key local clips by account, trick and clip ID in a separate browser store. Never send them through the link API, shared query cache, outbox, exports, publication or fork flow. Hide another account's clips on account switch and provide deletion controls on shared devices.
- Keep preview, save and forget distinct. Show storage cost before saving. This experiment copies the entire file into memory and has a single slot. Test larger recordings and quota failures before adopting that approach.
- Check permission each time a handle is reopened. Request it only on a user action and always offer the ordinary file chooser. The [File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API) supports storing handles in IndexedDB. [showOpenFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker) has limited browser availability.
- After the storage and privacy behavior works on real phones, reuse the existing [practice clip handoff](../../../apps/web/src/components/VideoPage.tsx) for an explicit save action in Video Analysis. Keep cloud links separate. A secret share URL on a shared trick does not provide private practice review.

## Run the isolated experiment

From the repository root, run the following command and open [the local page](http://127.0.0.1:5382/). Keep the same host and port when testing persistence. The page is separate from the shipped app and has no upload endpoint.

```sh
python3 -m http.server 5382 --bind 127.0.0.1 --directory doc/experiments/local-video
```

1. Choose a short video, play it and reload. Choose it again, save a copy, reload and restart the browser. Check a second browser profile before forgetting the clip.
2. Where supported, remember a file or drop a video onto the page. Reload and deny permission if prompted. Try granting access, then choosing the file again. Use a disposable original to test moving it.
3. Watch the Network panel throughout. Open a cloud link separately, signed out. After testing, forget the local clip and clear the experiment's site data.
