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
// http://localhost:8092/__clips lists the benchmark's clips with a link for
// each of the two things below.
//
// Then, for each clip, open
//   http://localhost:8092/apps/video?src=/clips/<path under CLIPS>&dump=<name>
// and press Analyse. The page posts the ball candidates and the hands to
// /__dump/<name>.json, and `pnpm run bench` analyses the dumps offline.
//
// For the run finder, open
//   http://localhost:8092/apps/video?src=/clips/<path under CLIPS>&runs=<name>
// and pick Analyse a video. The page scans it at once and posts the movement and the faces to
// /__dump/<name>.motion.json, which `pnpm run bench:runs` finds the runs in
// and compares with the labels in tools/audio-model/labels.json. A video of
// many hundred megabytes is better picked on the page, without src: loaded
// from an address it can fail to fit in memory, and is then read by seeking,
// which takes hours.
//
// To mark a clip's catches by hand, for the benchmark to check the tracker's
// against, open
//   http://localhost:8092/apps/video?src=/clips/<path under CLIPS>&label=<name>
// with the same name, play it slowly, press C at each catch (or click the
// ball) and Save: they go to /__dump/<name>.labels.json.
//
// The pose model only runs in a browser, which is why the clips go through
// one once; the tracker can then be changed and judged without it.
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createServer, request } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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

/** A page of links, one per clip of the benchmark: to mark its catches, or to dump it again. */
function index(res) {
  const here = dirname(fileURLToPath(import.meta.url))
  const list = JSON.parse(readFileSync(join(here, 'clips.json'), 'utf8'))
  const rows = list.map((clip) => {
    const query = `src=/clips/${encodeURIComponent(clip.clip).replaceAll('%2F', '/')}`
    const name = encodeURIComponent(clip.name)
    const labelled = existsSync(join(bench, `${clip.name}.labels.json`))
      ? `${JSON.parse(readFileSync(join(bench, `${clip.name}.labels.json`), 'utf8')).catches.length} marked`
      : ''
    return (
      `<tr><td>${clip.siteswap}</td><td>${clip.name}</td>` +
      `<td><a href="/apps/video?${query}&label=${name}">mark catches</a></td><td>${labelled}</td>` +
      `<td><a href="/apps/video?${query}&dump=${name}">dump again</a></td></tr>`
    )
  })
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(
    '<!doctype html><meta name="viewport" content="width=device-width"><title>Benchmark clips</title>' +
      '<style>body{font:15px system-ui;margin:16px}td{padding:4px 12px 4px 0}</style>' +
      `<h1>Benchmark clips</h1><table>${rows.join('')}</table>`,
  )
}

createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  if (pathname === '/__clips') return index(res)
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
