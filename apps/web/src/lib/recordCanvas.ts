// The best the browser will record: mp4 first, which video editors read.
const TYPES = [
  'video/mp4;codecs=avc1.64002a,mp4a.40.2',
  'video/mp4;codecs=avc1.64002a',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
]

/**
 * Records a canvas, with the sound of `audio` if given, and downloads the
 * film as `name` once the function it answers with is called. Null where the
 * browser can't record.
 */
export function recordCanvas(
  canvas: HTMLCanvasElement | null | undefined,
  name: string,
  {
    fps = 30,
    audio,
    bitsPerSecond,
  }: { fps?: number; audio?: MediaStream | null; bitsPerSecond?: number } = {},
): (() => void) | null {
  if (typeof canvas?.captureStream !== 'function') return null
  const picture = canvas.captureStream(fps)
  let rec: MediaRecorder
  try {
    rec = new MediaRecorder(
      new MediaStream([...picture.getTracks(), ...(audio?.getAudioTracks() ?? [])]),
      {
        mimeType: TYPES.find((t) => MediaRecorder.isTypeSupported(t)),
        videoBitsPerSecond: bitsPerSecond,
      },
    )
  } catch {
    return null
  }
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
  rec.onstop = () => {
    for (const track of picture.getTracks()) track.stop()
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  rec.start()
  return () => {
    if (rec.state !== 'inactive') rec.stop()
  }
}
