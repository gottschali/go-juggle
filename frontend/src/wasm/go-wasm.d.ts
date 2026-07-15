/* Runtime class installed on globalThis by wasm_exec.js (the glue script
   shipped with the Go toolchain, copied by `make wasm`). */
declare class Go {
  importObject: WebAssembly.Imports
  run(instance: WebAssembly.Instance): Promise<void>
}
