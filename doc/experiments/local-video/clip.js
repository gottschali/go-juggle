// One fictional trick and one slot. Keep this lab separate from application data.
const slot = 'cascade'
const video = document.querySelector('video')
const input = document.querySelector('input')
const status = document.querySelector('#status')
const link = document.querySelector('#link')
const reopen = document.querySelector('#reopen')
const copy = document.querySelector('#copy')
const forget = document.querySelector('#forget')
const panel = document.querySelector('main')
let current
let handle

function show(file, message) {
  if (video.src) URL.revokeObjectURL(video.src)
  video.removeAttribute('src')
  video.load()
  current = file
  video.hidden = !file
  copy.hidden = !file
  forget.hidden = !file && !handle
  reopen.hidden = true
  status.textContent = message
  if (file) video.src = URL.createObjectURL(file)
}

video.onerror = () => {
  status.textContent = 'Cannot play this file. Choose another video.'
}

const db = await new Promise((resolve, reject) => {
  const request = indexedDB.open('local-clip-experiment', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('clips')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
}).catch(() => null)

function store(action, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('clips', action === 'get' ? 'readonly' : 'readwrite')
    const clips = tx.objectStore('clips')
    const request = action === 'put' ? clips.put(value, slot) : clips[action](slot)
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}

async function openHandle(fileHandle, requestAccess = false) {
  panel.inert = true
  try {
    const permission = await (requestAccess
      ? fileHandle.requestPermission()
      : fileHandle.queryPermission())
    if (permission !== 'granted') {
      handle = fileHandle
      show(null, 'Access needed. Allow access again or choose the file again.')
      reopen.hidden = false
      return
    }
    const file = await fileHandle.getFile()
    await store('put', fileHandle)
    handle = fileHandle
    show(file, 'Linked to the original file.')
  } catch {
    show(null, 'The file is unavailable. Choose it again.')
  } finally {
    panel.inert = false
  }
}

link.hidden = !db || !window.showOpenFilePicker
link.onclick = async () => {
  try {
    const [picked] = await window.showOpenFilePicker({
      types: [{ description: 'Video', accept: { 'video/*': ['.mp4', '.webm', '.mov'] } }],
    })
    await openHandle(picked)
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = 'Use the file chooser instead.'
  }
}

// Drop also supplies a real file handle on supporting desktop browsers.
document.ondragover = (event) => event.preventDefault()
document.ondrop = async (event) => {
  event.preventDefault()
  const item = event.dataTransfer.items[0]
  if (panel.inert || !item?.getAsFileSystemHandle || !item.type.startsWith('video/') || !db) return
  const picked = await item.getAsFileSystemHandle()
  if (picked?.kind === 'file') await openHandle(picked)
}
reopen.onclick = () => openHandle(handle, true)
input.onchange = () => {
  const file = input.files[0]
  if (!file) return
  input.value = ''
  show(file, 'Preview only. Any previous saved clip stays until replaced or forgotten.')
  copy.hidden = !db
}
copy.onclick = async () => {
  panel.inert = true
  try {
    // Store bytes, not the input File or the name of the selected file.
    const blob = new Blob([await current.arrayBuffer()], { type: current.type })
    await store('put', blob)
    handle = null
    show(blob, 'Saved in this browser.')
    copy.hidden = true
  } catch {
    status.textContent = 'Could not save a copy. Check available storage.'
  } finally {
    panel.inert = false
  }
}
forget.onclick = async () => {
  panel.inert = true
  try {
    if (db) await store('delete')
    handle = null
    show(null, 'No saved clip.')
  } catch {
    status.textContent = 'Could not remove the saved clip. Clear site data to remove it.'
  } finally {
    panel.inert = false
  }
}
const saved = db && (await store('get'))
if (saved instanceof Blob) {
  show(saved, 'Reopened the browser copy.')
  copy.hidden = true
} else if (saved) {
  handle = saved
  await openHandle(saved)
} else {
  show(null, db ? 'No saved clip.' : 'Storage unavailable. Preview only.')
}
