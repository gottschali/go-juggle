// Writes a Brotli copy (`name.br`) beside each compressible file of the
// build, which the Go server sends to browsers that accept it
// (internal/web/precompressed.go). At the highest quality the siteswap WASM
// module is a third smaller than the gzip or zstd the server writes on the
// fly, but takes some 15 seconds, far too slow per request. Run after
// `vite build` for the build that is deployed (the Dockerfile, `make
// frontend`); the other builds go without.

import { brotliCompress, constants } from 'node:zlib'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const dist = join(dirname(fileURLToPath(import.meta.url)), '../../../static/app')

// Text and the WASM module, with the types the server knows without a
// system MIME table. Not .html: index.html is small, and the server
// rewrites it for link previews.
const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.svg', '.json', '.wasm', '.xml'])
// The server's on-the-fly compression leaves these out too (gzhttp's minimum).
const MIN_BYTES = 1024
// Quality 11 throughout, but quality 9 for files above this size: that is
// the video tracker's 14 MB MediaPipe module, which takes 90 seconds at 11
// against 5 at 9 for a file 13% smaller, and is loaded by that one app
// only and then kept.
const LARGE_BYTES = 4 * 1024 * 1024

const compress = promisify(brotliCompress)

const start = Date.now()
const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && COMPRESSIBLE.has(extname(entry.name)))
  .map((entry) => join(entry.parentPath, entry.name))

let before = 0
let after = 0
await Promise.all(
  files.map(async (file) => {
    const data = await readFile(file)
    if (data.length < MIN_BYTES) return
    const br = await compress(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]:
          data.length > LARGE_BYTES ? 9 : constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    })
    if (br.length >= data.length) return
    await writeFile(`${file}.br`, br)
    before += data.length
    after += br.length
  }),
)

const mib = (n) => (n / 1024 / 1024).toFixed(1)
console.log(
  `precompressed ${mib(before)} MiB into ${mib(after)} MiB of .br in ${((Date.now() - start) / 1000).toFixed(1)}s`,
)
