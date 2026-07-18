/**
 * Loader for the Go WebAssembly build of the siteswap library
 * (cmd/wasm-siteswap). The module registers a `__goSiteswap` object on the
 * global scope whose functions mirror the HTTP API endpoints, so all siteswap
 * computations run locally and keep working offline.
 *
 * The artifacts under public/wasm/ are produced by `make wasm`.
 */

import type { CallMessage, ResultMessage } from './goSiteswap.worker'

/** Every Go function returns its JSON payload as a string, or an error. */
interface RawResult {
  data?: string
  error?: string
}

/* Runtime class installed on globalThis by wasm_exec.js (the glue script
   shipped with the Go toolchain, copied by `make wasm`). Declared locally
   (not as a project-wide ambient .d.ts) so this module type-checks
   regardless of which program's `include` picks it up. */
interface GoRuntime {
  importObject: WebAssembly.Imports
  run(instance: WebAssembly.Instance): Promise<void>
}
declare const Go: { new (): GoRuntime }

// In the browser, calls are proxied to goSiteswap.worker.ts over postMessage
// (see loadBrowserWorker below), so results resolve asynchronously; in Node
// (vitest) they still come back synchronously from the wasm instance running
// inline. callGo awaits either shape.
export interface GoSiteswapApi {
  info(pattern: string): RawResult | Promise<RawResult>
  parsePattern(pattern: string): RawResult | Promise<RawResult>
  diagram(props: string, height: string): RawResult | Promise<RawResult>
  diagramGrid(props: string, height: string): RawResult | Promise<RawResult>
  diagramPath(pattern: string, height: string): RawResult | Promise<RawResult>
  generate(paramsJson: string): RawResult | Promise<RawResult>
  graph(props: string, height: string, multiplex: string): RawResult | Promise<RawResult>
}

/**
 * The functions the Go module registers (wasmapi.Functions on the Go side).
 * `satisfies` forces this record to list exactly the GoSiteswapApi keys, and
 * goSiteswap.test.ts compares it against the loaded module, so the interface
 * cannot drift from the Go registrations unnoticed.
 */
export const GO_API_FUNCTIONS = Object.keys({
  info: true,
  parsePattern: true,
  diagram: true,
  diagramGrid: true,
  diagramPath: true,
  generate: true,
  graph: true,
} satisfies Record<keyof GoSiteswapApi, true>) as (keyof GoSiteswapApi)[]

type GoGlobal = typeof globalThis & {
  __goSiteswap?: GoSiteswapApi
  __goSiteswapReady?: () => void
}

interface GoInstance {
  go: GoRuntime
  instance: WebAssembly.Instance
}

let apiPromise: Promise<GoSiteswapApi> | undefined

/** Loads and instantiates the WASM module once; later calls reuse it. */
export function getGoSiteswap(): Promise<GoSiteswapApi> {
  apiPromise ??= load().catch((err: unknown) => {
    // Do not cache failures, so a reload/retry can succeed.
    apiPromise = undefined
    throw err
  })
  return apiPromise
}

/** Calls one WASM function and parses its JSON payload. */
export async function callGo<T>(
  fn: (api: GoSiteswapApi) => RawResult | Promise<RawResult>,
): Promise<T> {
  const raw = await fn(await getGoSiteswap())
  if (raw.error !== undefined) {
    throw new Error(raw.error)
  }
  if (raw.data === undefined) {
    throw new Error('empty response from the siteswap WASM module')
  }
  return JSON.parse(raw.data) as T
}

function load(): Promise<GoSiteswapApi> {
  // vitest runs in Node (no `window`); keep running the wasm module inline
  // there, both because there's no page to freeze and because a real Worker
  // isn't available. Real browsers always get the worker-backed path.
  return typeof window === 'undefined' ? loadNode() : loadBrowserWorker()
}

async function loadNode(): Promise<GoSiteswapApi> {
  const g = globalThis as GoGlobal
  const ready = new Promise<void>((resolve) => {
    g.__goSiteswapReady = resolve
  })
  const { go, instance } = await instantiateNode()
  // run() settles only when the Go program exits, which it never does.
  void go.run(instance)
  await ready
  const api = g.__goSiteswap
  if (!api) {
    throw new Error('the siteswap WASM module did not register __goSiteswap')
  }
  return api
}

/**
 * Builds a GoSiteswapApi backed by a dedicated worker running
 * goSiteswap.worker.ts, which does the actual wasm instantiation and
 * go.run(). Each API call is a postMessage round trip keyed by an
 * incrementing id, so out-of-order replies still resolve the right caller.
 */
function loadBrowserWorker(): Promise<GoSiteswapApi> {
  const worker = new Worker(new URL('./goSiteswap.worker.ts', import.meta.url), {
    type: 'module',
  })

  let nextId = 0
  const pending = new Map<number, { resolve: (r: RawResult) => void; reject: (e: Error) => void }>()

  worker.onmessage = (event: MessageEvent<ResultMessage>) => {
    const { id, result, error } = event.data
    const call = pending.get(id)
    if (!call) return
    pending.delete(id)
    if (error !== undefined) call.reject(new Error(error))
    else call.resolve(result!)
  }
  worker.onerror = () => {
    const err = new Error('the siteswap WASM worker failed to start')
    for (const call of pending.values()) call.reject(err)
    pending.clear()
  }

  const call = (fn: keyof GoSiteswapApi, args: unknown[]): Promise<RawResult> =>
    new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      worker.postMessage({ id, fn, args } satisfies CallMessage)
    })

  const api = Object.fromEntries(
    GO_API_FUNCTIONS.map((fn) => [fn, (...args: unknown[]) => call(fn, args)]),
  ) as unknown as GoSiteswapApi

  return Promise.resolve(api)
}

/* The Node path lets vitest exercise the real WASM artifact. Node modules are
   imported through runtime-computed specifiers because the app tsconfig has no
   Node types and Vite must not try to resolve them.

   The artifact lives in the frontend app's public/ dir (Vite serves it from
   there; `make wasm` writes it there), resolved relative to this package's
   own file rather than process.cwd() -- this package can be imported by
   vitest runs launched from any workspace directory. */
async function instantiateNode(): Promise<GoInstance> {
  // trailing slash matters: without it, a relative URL resolved against `dir`
  // replaces the last path segment ("wasm") instead of appending inside it.
  const dir = new URL(/* @vite-ignore */ '../../../frontend/public/wasm/', import.meta.url)
  const fsSpecifier = 'node:fs/promises'
  const { readFile } = (await import(/* @vite-ignore */ fsSpecifier)) as {
    readFile: (path: URL) => Promise<Uint8Array<ArrayBuffer>>
  }
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = await readFile(new URL('siteswap.wasm', dir))
  } catch {
    throw new Error(`missing ${new URL('siteswap.wasm', dir)}: run \`make wasm\` first`)
  }
  await import(/* @vite-ignore */ new URL('wasm_exec.js', dir).href)
  const go = new Go()
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
  return { go, instance }
}
