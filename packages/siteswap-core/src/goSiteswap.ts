/**
 * Loader for the Go WebAssembly build of the siteswap library
 * (cmd/wasm-siteswap). The module registers a `__goSiteswap` object on the
 * global scope whose functions mirror the HTTP API endpoints, so all siteswap
 * computations run locally and keep working offline.
 *
 * The artifacts under public/wasm/ are produced by `make wasm`.
 */

import type { CallMessage, ChunkMessage, ResultMessage } from './goSiteswap.worker'

/** Every Go function returns its JSON payload as a string, or an error. */
interface RawResult {
  data?: string
  error?: string
}

/* Runtime class installed on globalThis by wasm_exec.js (the glue script
   shipped with TinyGo, copied by `make wasm`). Declared locally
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
  diagram(props: string, height: string): RawResult | Promise<RawResult>
  diagramGrid(props: string, height: string): RawResult | Promise<RawResult>
  diagramPath(pattern: string, height: string): RawResult | Promise<RawResult>
  generate(paramsJson: string): RawResult | Promise<RawResult>
  generateStream(
    paramsJson: string,
    onBatch: (json: string) => boolean,
  ): RawResult | Promise<RawResult>
  graph(props: string, height: string, multiplex: string): RawResult | Promise<RawResult>
  /** The state graph of solo sync patterns: both hands throw together, even heights only. */
  syncGraph(props: string, height: string): RawResult | Promise<RawResult>
  patternGraph(pattern: string): RawResult | Promise<RawResult>
  /** Every throw over some beats; repeat is period, full or a number of periods, beats "0" for as long as repeat says. */
  ladder(pattern: string, repeat: string, beats: string): RawResult | Promise<RawResult>
  /** The same drawn as text; hands is "1" or "2", color orbit, prop, height or "". */
  ladderText(
    pattern: string,
    repeat: string,
    beats: string,
    hands: string,
    color: string,
  ): RawResult | Promise<RawResult>
  /** The pattern on the beats of a rhythm, 3:2: every way it goes. */
  retime(pattern: string, rhythm: string): RawResult | Promise<RawResult>
  /** The pattern with one hand moved a beat, between async and sync. */
  slide(pattern: string): RawResult | Promise<RawResult>
  sprung(pattern: string, filler: number): RawResult | Promise<RawResult>
  desprung(pattern: string, filler: number): RawResult | Promise<RawResult>
  /** Several patterns joined into one run of throws; stepsJson is their {pattern, beats}. */
  routine(stepsJson: string): RawResult | Promise<RawResult>
  /** The throws, a siteswap or not, in an order that juggles, with where each came from. */
  rearrange(throws: string): RawResult | Promise<RawResult>
  /** Valid patterns that begin with a typed prefix, within some constraints. */
  complete(paramsJson: string): RawResult | Promise<RawResult>
  /** A vanilla siteswap in Prechac notation for some jugglers, or a Prechac pattern as a siteswap. */
  prechac(pattern: string, jugglers: string): RawResult | Promise<RawResult>
  /** The repeat and swap steps that lead from the root pattern to the target. */
  derive(target: string, root: string): RawResult | Promise<RawResult>
  /** Swaps the landing sites of the throws at two beats, or fails with why not. */
  swapSites(pattern: string, from: number, to: number): RawResult | Promise<RawResult>
  /** The pattern juggled k times in a row. */
  repeatPattern(pattern: string, k: number): RawResult | Promise<RawResult>
  /** Every pattern of the root's props up to a period cap, with its swap and repeat edges; presentJson lists the patterns already known. */
  fillPatternGraph(root: string, presentJson: string): RawResult | Promise<RawResult>
  /** A shortest walk through every edge of a graph; edgesJson is its {source, target} edges. */
  graphEdgeCover(edgesJson: string, open: boolean, start: string): RawResult | Promise<RawResult>
  /** A random walk of some steps through a graph; a closed one ends where it starts. */
  graphRandomWalk(
    edgesJson: string,
    steps: number,
    open: boolean,
    start: string,
  ): RawResult | Promise<RawResult>
  /** A shortest walk through some states, or juggling some patterns (JSON arrays): closed, or one way. */
  graphTransition(
    edgesJson: string,
    statesJson: string,
    patternsJson: string,
    oneWay: boolean,
  ): RawResult | Promise<RawResult>
}

/**
 * The functions the Go module registers (wasmapi.Functions on the Go side).
 * `satisfies` forces this record to list exactly the GoSiteswapApi keys, and
 * goSiteswap.test.ts compares it against the loaded module, so the interface
 * cannot drift from the Go registrations unnoticed.
 */
export const GO_API_FUNCTIONS = Object.keys({
  info: true,
  diagram: true,
  diagramGrid: true,
  diagramPath: true,
  generate: true,
  generateStream: true,
  graph: true,
  syncGraph: true,
  patternGraph: true,
  ladder: true,
  ladderText: true,
  routine: true,
  retime: true,
  slide: true,
  sprung: true,
  desprung: true,
  rearrange: true,
  complete: true,
  prechac: true,
  derive: true,
  swapSites: true,
  repeatPattern: true,
  fillPatternGraph: true,
  graphEdgeCover: true,
  graphRandomWalk: true,
  graphTransition: true,
} satisfies Record<keyof GoSiteswapApi, true>) as (keyof GoSiteswapApi)[]

/**
 * The Go functions that take a chunk callback as their last argument. They are
 * called through streamGo rather than callGo: a callback cannot be posted to
 * the worker, so the worker supplies its own (see streamingCallback there).
 */
export type GoStreamFunction = 'generateStream'

/** A running streaming call. */
export interface GoStream<T> {
  /** The final summary, once the Go function returns. */
  result: Promise<T>
  /** Abandons the call; `result` rejects with a GoStreamCancelled. */
  cancel(): void
}

/** Rejection reason for a streaming call the caller gave up on. */
export class GoStreamCancelled extends Error {
  constructor() {
    super('the siteswap search was cancelled')
    this.name = 'GoStreamCancelled'
  }
}

export const isCancelled = (err: unknown): boolean => err instanceof GoStreamCancelled

type GoGlobal = typeof globalThis & {
  __goSiteswap?: GoSiteswapApi
  __goSiteswapReady?: () => void
}

interface GoInstance {
  go: GoRuntime
  instance: WebAssembly.Instance
}

/**
 * Where the wasm module actually runs. Both hosts expose the same API; they
 * differ in how a streaming call reaches it and, crucially, in how it is
 * cancelled - see the two implementations below.
 */
interface GoHost {
  api: GoSiteswapApi
  stream(
    fn: GoStreamFunction,
    args: unknown[],
    onChunk: (chunk: string) => void,
  ): GoStream<RawResult>
}

let hostPromise: Promise<GoHost> | undefined

function getHost(): Promise<GoHost> {
  hostPromise ??= load().catch((err: unknown) => {
    // Do not cache failures, so a reload/retry can succeed.
    hostPromise = undefined
    throw err
  })
  return hostPromise
}

/** Loads and instantiates the WASM module once; later calls reuse it. */
export function getGoSiteswap(): Promise<GoSiteswapApi> {
  return getHost().then((host) => host.api)
}

/** Calls one WASM function and parses its JSON payload. */
export async function callGo<T>(
  fn: (api: GoSiteswapApi) => RawResult | Promise<RawResult>,
): Promise<T> {
  return parse<T>(await fn(await getGoSiteswap()))
}

/**
 * Calls one of the streaming WASM functions, handing each chunk of JSON to
 * onChunk as the Go side produces it and resolving with the final summary.
 *
 * Unlike callGo this takes the function by name rather than as a closure: the
 * call may have to cross a worker boundary, where only data can travel.
 */
export function streamGo<T>(
  fn: GoStreamFunction,
  args: unknown[],
  onChunk: (chunk: string) => void,
): GoStream<T> {
  let cancel = () => {
    cancelled = true
  }
  let cancelled = false

  const result = getHost().then((host) => {
    if (cancelled) throw new GoStreamCancelled()
    const call = host.stream(fn, args, onChunk)
    cancel = call.cancel
    return call.result.then(parse<T>)
  })

  return {
    result,
    // Read through the binding so a cancel before the module has loaded still
    // takes effect once it has.
    cancel: () => {
      cancel()
    },
  }
}

function parse<T>(raw: RawResult): T {
  if (raw.error !== undefined) {
    throw new Error(raw.error)
  }
  if (raw.data === undefined) {
    throw new Error('empty response from the siteswap WASM module')
  }
  return JSON.parse(raw.data) as T
}

function load(): Promise<GoHost> {
  // vitest runs in Node (no `window`); keep running the wasm module inline
  // there, both because there's no page to freeze and because a real Worker
  // isn't available. Real browsers always get the worker-backed path.
  return typeof window === 'undefined' ? loadNode() : loadBrowserWorker()
}

async function loadNode(): Promise<GoHost> {
  const g = globalThis as GoGlobal
  const { promise: ready, resolve } = Promise.withResolvers<void>()
  g.__goSiteswapReady = resolve
  const { go, instance } = await instantiateNode()
  // run() settles only when the Go program exits, which it never does.
  void go.run(instance)
  await ready
  const api = g.__goSiteswap
  if (!api) {
    throw new Error('the siteswap WASM module did not register __goSiteswap')
  }

  return {
    api,
    // Inline, the callback runs on this very thread, so cancelling is just a
    // matter of telling Go to stop the next time it offers a batch.
    stream: (fn, args, onChunk) => {
      let cancelled = false
      const result = Promise.resolve().then(() => {
        const method = api[fn] as (...callArgs: unknown[]) => RawResult | Promise<RawResult>
        return method(...args, (chunk: string) => {
          onChunk(chunk)
          return !cancelled
        })
      })
      return {
        result,
        cancel: () => {
          cancelled = true
        },
      }
    },
  }
}

/**
 * Builds a GoHost backed by a dedicated worker running goSiteswap.worker.ts,
 * which does the actual wasm instantiation and go.run(). Each API call is a
 * postMessage round trip keyed by an incrementing id, so out-of-order replies
 * still resolve the right caller.
 */
async function loadBrowserWorker(): Promise<GoHost> {
  const worker = new Worker(new URL('./goSiteswap.worker.ts', import.meta.url), {
    type: 'module',
  })

  let nextId = 0
  const pending = new Map<number, { resolve: (r: RawResult) => void; reject: (e: Error) => void }>()
  const sinks = new Map<number, (chunk: string) => void>()

  worker.onmessage = (event: MessageEvent<ResultMessage | ChunkMessage>) => {
    if ('chunk' in event.data) {
      const { id, chunk } = event.data
      sinks.get(id)?.(chunk)
      return
    }
    const { id, result, error, exited } = event.data
    const call = pending.get(id)
    if (!call) return
    pending.delete(id)
    sinks.delete(id)
    if (error !== undefined) call.reject(new Error(error))
    else call.resolve(result!)
    if (exited) {
      // The module inside is dead; the next call loads a fresh worker.
      worker.terminate()
      hostPromise = undefined
      failPending(new Error(error ?? 'the siteswap WASM module exited'))
    }
  }
  worker.onerror = () => {
    failPending(new Error('the siteswap WASM worker failed to start'))
  }

  function failPending(err: Error) {
    for (const call of pending.values()) call.reject(err)
    pending.clear()
    sinks.clear()
  }

  const post = (
    fn: keyof GoSiteswapApi,
    args: unknown[],
    onChunk?: (chunk: string) => void,
  ): Promise<RawResult> =>
    new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      if (onChunk) sinks.set(id, onChunk)
      worker.postMessage({ id, fn, args, stream: Boolean(onChunk) } satisfies CallMessage)
    })

  const api = Object.fromEntries(
    GO_API_FUNCTIONS.map((fn) => [fn, (...args: unknown[]) => post(fn, args)]),
  ) as unknown as GoSiteswapApi

  return {
    api,
    stream: (fn, args, onChunk) => {
      let settled = false
      const result = post(fn, args, onChunk).finally(() => {
        settled = true
      })
      return {
        result,
        // The worker is blocked inside the synchronous Go search and cannot
        // read a "stop" message until it finishes, so the only way to cut a
        // run short is to throw the whole worker away - along with any other
        // call in flight on it, which is why those are rejected too. The next
        // call loads a fresh worker; the wasm artifact comes from the HTTP
        // cache, so that costs an instantiation rather than a download.
        cancel: () => {
          if (settled) return
          worker.terminate()
          hostPromise = undefined
          failPending(new GoStreamCancelled())
        },
      }
    },
  }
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
  const dir = new URL(/* @vite-ignore */ '../../../apps/web/public/wasm/', import.meta.url)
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
