// The lint setup every workspace package shares (apps/* and packages/*).
// A package's eslint.config.js spreads `base`, adds `react` when it has
// React components, and appends only its own rules on top.
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import { globalIgnores } from 'eslint/config'

// Spelled by code point so this file passes its own rule.
const EM_DASH = String.fromCharCode(0x2014)

/** Rules of our own, registered as the `gojuggle` plugin. */
export const gojuggle = {
  rules: {
    // No em dashes anywhere in the codebase: not in UI strings, not in comments.
    'no-em-dash': {
      meta: {
        type: 'problem',
        docs: { description: 'disallow the em dash (U+2014) character' },
        schema: [],
      },
      create(context) {
        function check(node, text) {
          if (typeof text === 'string' && text.includes(EM_DASH)) {
            context.report({
              node,
              message: 'Em dash (U+2014) is not allowed; use a hyphen or rephrase.',
            })
          }
        }
        return {
          Literal(node) {
            check(node, node.value)
          },
          TemplateElement(node) {
            check(node, node.value.raw)
          },
          JSXText(node) {
            check(node, node.value)
          },
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              check(comment, comment.value)
            }
          },
        }
      },
    },
  },
}

const SOURCES = ['**/*.{js,mjs,ts,tsx}']

/** TypeScript and JavaScript sources: the recommended rule sets, and no em dashes. */
export const base = [
  globalIgnores(['dist', 'node_modules']),
  {
    files: SOURCES,
    extends: [js.configs.recommended, tseslint.configs.recommended],
    plugins: { gojuggle },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      'gojuggle/no-em-dash': 'error',
    },
  },
]

/** The rules of hooks, for packages with React components. */
export const react = [
  {
    files: SOURCES,
    extends: [reactHooks.configs.flat.recommended],
  },
]
