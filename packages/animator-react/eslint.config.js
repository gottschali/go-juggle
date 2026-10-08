import { defineConfig } from 'eslint/config'
import { base, react } from '@gojuggle/eslint-config'

export default defineConfig([...base, ...react])
