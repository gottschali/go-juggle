/**
 * Loader for the Go WebAssembly build of the siteswap library
 * (cmd/wasm-siteswap). The module registers a `__goSiteswap` object on the
 * global scope whose functions mirror the HTTP API endpoints, so all siteswap
 * computations run locally and keep working offline.
 *
 * The artifacts under public/wasm/ are produced by `make wasm`.
 */

/** Every Go function returns its JSON payload as a string, or an error. */
interface RawResult {
  data?: string
  error?: string
}

export interface GoSiteswapApi {
  info(pattern: string): RawResult
  parsePattern(pattern: string): RawResult
  diagram(props: string, height: string): RawResult
  diagramGrid(props: string, height: string): RawResult
  diagramPath(pattern: string, height: string): RawResult
  generate(paramsJson: string): RawResult
  graph(props: string, height: string, multiplex: string): RawResult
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
  go: Go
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
export async function callGo<T>(fn: (api: GoSiteswapApi) => RawResult): Promise<T> {
  const raw = fn(await getGoSiteswap())
  if (raw.error !== undefined) {
    throw new Error(raw.error)
  }
  if (raw.data === undefined) {
    throw new Error('empty response from the siteswap WASM module')
  }
  return JSON.parse(raw.data) as T
}

async function load(): Promise<GoSiteswapApi> {
  const g = globalThis as GoGlobal
  const ready = new Promise<void>((resolve) => {
    g.__goSiteswapReady = resolve
  })
  const { go, instance } =
    typeof window === 'undefined' ? await instantiateNode() : await instantiateBrowser()
  // run() settles only when the Go program exits, which it never does.
  void go.run(instance)
  await ready
  const api = g.__goSiteswap
  if (!api) {
    throw new Error('the siteswap WASM module did not register __goSiteswap')
  }
  return api
}

async function instantiateBrowser(): Promise<GoInstance> {
  const base = import.meta.env.BASE_URL
  // wasm_exec.js is a classic script (it only assigns globalThis.Go), which
  // makes it a valid module with no exports. @vite-ignore: resolved at runtime.
  await import(/* @vite-ignore */ `${base}wasm/wasm_exec.js`)
  const go = new Go()
  const url = `${base}wasm/siteswap.wasm`
  try {
    const { instance } = await WebAssembly.instantiateStreaming(fetch(url), go.importObject)
    return { go, instance }
  } catch {
    // Fallback for servers that mislabel the wasm MIME type.
    const buffer = await (await fetch(url)).arrayBuffer()
    const { instance } = await WebAssembly.instantiate(buffer, go.importObject)
    return { go, instance }
  }
}

/* The Node path lets vitest exercise the real WASM artifact. Node modules are
   imported through runtime-computed specifiers because the app tsconfig has no
   Node types and Vite must not try to resolve them. */
async function instantiateNode(): Promise<GoInstance> {
  const g = globalThis as { process?: { cwd(): string } }
  const cwd = g.process?.cwd()
  if (!cwd) {
    throw new Error('cannot locate the WASM artifact: process.cwd() unavailable')
  }
  const fsSpecifier = 'node:fs/promises'
  const { readFile } = (await import(/* @vite-ignore */ fsSpecifier)) as {
    readFile: (path: string) => Promise<Uint8Array<ArrayBuffer>>
  }
  const dir = `${cwd}/public/wasm`
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = await readFile(`${dir}/siteswap.wasm`)
  } catch {
    throw new Error(`missing ${dir}/siteswap.wasm: run \`make wasm\` first`)
  }
  await import(/* @vite-ignore */ `file://${dir}/wasm_exec.js`)
  const go = new Go()
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
  return { go, instance }
}
