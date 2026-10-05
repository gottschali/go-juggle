import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const EM_DASH = '—'

// No em dashes anywhere in the codebase: not in UI strings, not in comments.
const local = {
  rules: {
    'no-em-dash': {
      meta: {
        type: 'problem',
        docs: { description: 'disallow the em dash (—) character' },
        schema: [],
      },
      create(context) {
        function check(node, text) {
          if (typeof text === 'string' && text.includes(EM_DASH)) {
            context.report({ node, message: 'Em dash (—) is not allowed; use a hyphen or rephrase.' })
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

export default defineConfig([
  // src/api/schema.ts is generated (`pnpm run gen:api-types`), not hand-written.
  globalIgnores(['dist', 'src/api/schema.ts']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    plugins: { local },
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      'local/no-em-dash': 'error',
      // Icons come from src/icons.ts, under semantic names, so one meaning
      // always gets one picture. Add a new icon there.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@phosphor-icons/react', '@phosphor-icons/react/*'],
              message: 'Import icons from src/icons.ts (add one there under a semantic name).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/icons.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
])
