// Web Share Target delivers a multipart navigation. Never pass it to fetch or
// cache it. Hand the share to one page, identified by a fresh fragment that
// stays out of HTTP requests. Expire abandoned shares, including closed tabs.
const pendingShares = new Map()
const receiveVideo = new URL('receive-video', self.registration.scope)

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'POST' || request.url !== receiveVideo.href) return
  const response = request
    .formData()
    .then((form) => {
      const files = form.getAll('video')
      const video = files[0]
      // A file share may also include a caption. Keep the local file flow
      // separate so a caption can never turn it into a synced link.
      const fields = ['url', 'text', 'title'].flatMap((key) =>
        form.getAll(key).filter((value) => typeof value === 'string' && value.trim()),
      )
      const payload = files.length ? video : fields
      if (
        files.length
          ? files.length !== 1 ||
            !(video instanceof File) ||
            !video.size ||
            !video.type.startsWith('video/')
          : !fields.length
      ) {
        return Response.redirect(receiveVideo, 303)
      }
      const id = crypto.randomUUID()
      const done = new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingShares.delete(id)
          resolve()
        }, 60000)
        pendingShares.set(id, {
          payload,
          release() {
            clearTimeout(timer)
            pendingShares.delete(id)
            resolve()
          },
        })
      })
      event.waitUntil(done)
      return Response.redirect(receiveVideo.href + '#' + id, 303)
    })
    .catch(() => Response.redirect(receiveVideo, 303))
  event.respondWith(response)
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'take-shared-video' || !event.ports[0]) return
  const pending = pendingShares.get(event.data.id)
  event.ports[0].postMessage(pending?.payload)
  pending?.release()
})
