import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const dir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: resolve(dir, '../../internal/mcp/ui'),
    emptyOutDir: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve(dir, 'player.html'),
    },
  },
})
