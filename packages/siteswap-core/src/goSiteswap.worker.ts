/// <reference types="vite/client" />
// import.meta.env: the host app bundles this worker with Vite.
/**
 * Web Worker host for the Go WebAssembly siteswap module.
 *
 * Instantiating and running the wasm program happens here instead of on the
 * main thread: Go's exported functions execute synchronously, so a slow
 * generation search used to block the whole page. Moving the module into its
 * own worker means only this thread blocks - the UI stays responsive.
 *
 * Talks to goSiteswap.ts over postMessage: each call is `{id, fn, args}`,
 * answered with `{id, result}` or `{id, error}`. A streaming call additionally
 * sends `{id, chunk}` messages while it runs (see below).
 */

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

interface GoSiteswapApi {
  info(pattern: string): RawResult
  diagram(props: string, height: string): RawResult
  diagramGrid(props: string, height: string): RawResult
  diagramPath(pattern: string, height: string): RawResult
  generate(paramsJson: string): RawResult
  generateStream(paramsJson: string, onBatch: (json: string) => boolean): RawResult
  graph(props: string, height: string, multiplex: string): RawResult
  syncGraph(props: string, height: string): RawResult
  patternGraph(pattern: string): RawResult
  ladder(pattern: string, repeat: string, beats: string): RawResult
  ladderText(
    pattern: string,
    repeat: string,
    beats: string,
    hands: string,
    color: string,
  ): RawResult
  retime(pattern: string, rhythm: string): RawResult
  slide(pattern: string): RawResult
  sprung(pattern: string, filler: number): RawResult
  desprung(pattern: string, filler: number): RawResult
  rearrange(throws: string): RawResult
  complete(paramsJson: string): RawResult
  prechac(pattern: string, jugglers: string): RawResult
  derive(target: string, root: string): RawResult
  swapSites(pattern: string, from: number, to: number): RawResult
  repeatPattern(pattern: string, k: number): RawResult
  fillPatternGraph(root: string, presentJson: string): RawResult
  graphEdgeCover(edgesJson: string, open: boolean, start: string): RawResult
  graphRandomWalk(edgesJson: string, steps: number, open: boolean, start: string): RawResult
  graphTransition(
    edgesJson: string,
    statesJson: string,
    patternsJson: string,
    oneWay: boolean,
  ): RawResult
  routine(stepsJson: string): RawResult
}

export interface CallMessage {
  id: number
  fn: keyof GoSiteswapApi
  args: unknown[]
  /** Append a chunk callback to the arguments (see streamingCallback). */
  stream?: boolean
}

export interface ChunkMessage {
  id: number
  chunk: string
}

export interface ResultMessage {
  id: number
  result?: RawResult
  error?: string
  /**
   * The module has died (it ran out of memory, most likely), so this worker
   * can't be trusted with anything anymore and should be replaced.
   */
  exited?: boolean
}

type GoGlobal = typeof globalThis & {
  __goSiteswap?: GoSiteswapApi
  __goSiteswapReady?: () => void
}

// This module runs inside a DedicatedWorkerGlobalScope, but the project's
// tsconfig only pulls in the "DOM" lib (shared with every other browser
// file), which types `self` as `Window`. Shadow it locally with just the
// worker surface this file actually uses, rather than mixing in the
// "WebWorker" lib (incompatible with "DOM" in the same program).
declare const self: {
  onmessage: ((event: MessageEvent<CallMessage>) => unknown) | null
  postMessage: (message: ResultMessage | ChunkMessage) => void
}

let apiPromise: Promise<GoSiteswapApi> | undefined

/** Set once the Go program has exited: every later call would fail. */
let goExited = false

/**
 * Whether a call ended the module rather than failing inside it. A panic comes
 * back as an ordinary {error}. Running out of memory is a trap instead, which
 * TinyGo cannot recover from or report as an exit, and running out of stack is
 * the engine's RangeError. Either way the Go side stopped wherever it was, so
 * its heap and scheduler are not fit for another call.
 */
const isFatal = (err: unknown): boolean =>
  goExited || err instanceof WebAssembly.RuntimeError || err instanceof RangeError

function loadApi(): Promise<GoSiteswapApi> {
  apiPromise ??= load().catch((err: unknown) => {
    apiPromise = undefined
    throw err
  })
  return apiPromise
}

async function load(): Promise<GoSiteswapApi> {
  const g = globalThis as GoGlobal
  const { promise: ready, resolve } = Promise.withResolvers<void>()
  g.__goSiteswapReady = resolve

  const base = import.meta.env.BASE_URL
  // wasm_exec.js is a classic script (it only assigns globalThis.Go), which
  // makes it a valid module with no exports. @vite-ignore: resolved at runtime.
  await import(/* @vite-ignore */ `${base}wasm/wasm_exec.js`)
  const go = new Go()
  const url = `${base}wasm/siteswap.wasm`

  let instance: WebAssembly.Instance
  try {
    ;({ instance } = await WebAssembly.instantiateStreaming(fetch(url), go.importObject))
  } catch {
    // Fallback for servers that mislabel the wasm MIME type.
    const buffer = await (await fetch(url)).arrayBuffer()
    ;({ instance } = await WebAssembly.instantiate(buffer, go.importObject))
  }

  // run() settles only when the Go program exits, which main never does.
  void go.run(instance).finally(() => {
    goExited = true
  })
  await ready

  const api = g.__goSiteswap
  if (!api) {
    throw new Error('the siteswap WASM module did not register __goSiteswap')
  }
  return api
}

/**
 * The extra argument a streaming call passes to Go. Go invokes it
 * synchronously, from inside the still-running search, and postMessage hands
 * the batch to the page right then - this thread is blocked until the search
 * finishes, but the main thread is not, so partial results show up as they are
 * found.
 *
 * It always asks Go to keep going: this thread cannot see a "stop" message
 * while it is blocked in the search, so the page cancels by terminating the
 * worker instead (see goSiteswap.ts).
 */
function streamingCallback(id: number): (chunk: string) => boolean {
  return (chunk: string) => {
    self.postMessage({ id, chunk } satisfies ChunkMessage)
    return true
  }
}

self.onmessage = async (event: MessageEvent<CallMessage>) => {
  const { id, fn, args, stream } = event.data
  try {
    const api = await loadApi()
    const method = api[fn] as (...callArgs: unknown[]) => RawResult
    const result = method(...(stream ? [...args, streamingCallback(id)] : args))
    self.postMessage({ id, result } satisfies ResultMessage)
  } catch (err) {
    self.postMessage(
      isFatal(err)
        ? {
            id,
            error:
              'The siteswap engine ran out of memory and was restarted. Try a lower result limit or narrower ranges.',
            exited: true,
          }
        : { id, error: err instanceof Error ? err.message : String(err) },
    )
  }
}
