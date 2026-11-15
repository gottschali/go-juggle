// The benchmark's collector: stands in front of the app's server, serves
// the test clips to it and stores what the page sends back.
//
//   node bench/collect.mjs
//
//   CLIPS  where the videos are           (default ~/Videos/Juggling)
//   BENCH  where the dumps go             (default $CLIPS/bench)
//   APP    the app's server               (default http://127.0.0.1:8090)
//   PORT   where this listens             (default 8092)
//
// Then, for each clip, open
//   http://localhost:8092/apps/video?src=/clips/<path under CLIPS>&dump=<name>
// and press Analyse. The page posts the ball candidates and the hands to
// /__dump/<name>.json, and `pnpm run bench` analyses the dumps offline.
// The pose model only runs in a browser, which is why the clips go through
// one once; the tracker can then be changed and judged without it.
import { createReadStream, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { homedir } from 'node:os'
import { join, normalize, resolve } from 'node:path'

const clips = resolve(process.env.CLIPS ?? join(homedir(), 'Videos/Juggling'))
const bench = resolve(process.env.BENCH ?? join(clips, 'bench'))
const app = new URL(process.env.APP ?? 'http://127.0.0.1:8090')
const port = Number(process.env.PORT ?? 8092)
mkdirSync(bench, { recursive: true })

/** A path under a directory, or undefined when it would leave it. */
function under(dir, path) {
  const full = normalize(join(dir, decodeURIComponent(path)))
  return full.startsWith(dir + '/') ? full : undefined
}

function serveClip(req, res, path) {
  const file = under(clips, path)
  let size
  try {
    size = file && statSync(file).size
  } catch {
    size = undefined
  }
  if (!size) return res.writeHead(404).end('no such clip')
  // A video element seeks by asking for a range of the file.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  const start = range?.[1] ? Number(range[1]) : 0
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  res.writeHead(range ? 206 : 200, {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  })
  createReadStream(file, { start, end }).pipe(res)
}

function storeDump(req, res, path) {
  const file = under(bench, path)
  if (!file || !file.endsWith('.json')) return res.writeHead(400).end('not a dump name')
  const chunks = []
  req.on('data', (chunk) => chunks.push(chunk))
  req.on('end', () => {
    writeFileSync(file, Buffer.concat(chunks))
    console.log(`stored ${file}`)
    res.writeHead(204).end()
  })
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  if (pathname.startsWith('/clips/')) return serveClip(req, res, pathname.slice('/clips/'.length))
  if (req.method === 'POST' && pathname.startsWith('/__dump/')) {
    return storeDump(req, res, pathname.slice('/__dump/'.length))
  }
  const upstream = request(
    { host: app.hostname, port: app.port, path: req.url, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers)
      answer.pipe(res)
    },
  )
  upstream.on('error', () => res.writeHead(502).end(`the app is not running at ${app.href}`))
  req.pipe(upstream)
}).listen(port, () =>
  console.log(`clips from ${clips}, dumps to ${bench}, on http://localhost:${port}`),
)
