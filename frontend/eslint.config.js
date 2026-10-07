import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const EM_DASH = '—'

// Color props (Mantine's color/c/bg, style keys) and the values they may
// still take as literals: Mantine's text tokens, not colors of their own.
const COLOR_PROPS = new Set(['color', 'c', 'bg', 'fill', 'stroke', 'backgroundColor', 'borderColor', 'iconColor'])
const ALLOWED_COLOR_VALUES = new Set(['dimmed', 'inherit', 'transparent', 'currentColor', 'none'])
// Mantine's semantic color variables (text, page background, borders,
// the primary color, ...) are fine as they are: they're named by meaning.
const MANTINE_SEMANTIC_VAR =
  /^var\(--mantine-(?:color-(?:text|dimmed|body|bright|white|black|anchor|placeholder|error|default(?:-[a-z]+)*)|primary-color-[a-z-]+)\)$/
// A hex color (#fff, #e8590c, #00000080), a CSS color function, or a
// Mantine palette color picked by name (var(--mantine-color-gray-6)).
const COLOR_LITERAL =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|--mantine-color-(?:dark|gray|red|pink|grape|violet|indigo|blue|cyan|teal|green|lime|yellow|orange)-/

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
    'no-color-literals': {
      meta: {
        type: 'problem',
        docs: { description: 'take colors from src/colors.ts, under semantic names' },
        schema: [],
      },
      create(context) {
        const message = 'Use a semantic color from src/colors.ts (add one there) instead of a color literal.'
        // The string literals an expression can evaluate to, through
        // conditionals and fallbacks but not into calls or variables.
        function literals(node, out = []) {
          if (!node) return out
          if (node.type === 'Literal' && typeof node.value === 'string') out.push(node)
          else if (node.type === 'ConditionalExpression') {
            literals(node.consequent, out)
            literals(node.alternate, out)
          } else if (node.type === 'LogicalExpression') {
            literals(node.left, out)
            literals(node.right, out)
          }
          return out
        }
        function checkColorValue(node) {
          for (const lit of literals(node)) {
            if (!ALLOWED_COLOR_VALUES.has(lit.value) && !MANTINE_SEMANTIC_VAR.test(lit.value)) {
              context.report({ node: lit, message })
            }
          }
        }
        return {
          JSXAttribute(node) {
            if (!COLOR_PROPS.has(node.name.name) || !node.value) return
            checkColorValue(node.value.type === 'JSXExpressionContainer' ? node.value.expression : node.value)
          },
          Property(node) {
            const key = node.key.type === 'Identifier' ? node.key.name : node.key.value
            if (COLOR_PROPS.has(key)) checkColorValue(node.value)
          },
          Literal(node) {
            // A color prop's literal is reported once, by checkColorValue.
            const prop = node.parent.type === 'JSXAttribute' || node.parent.type === 'Property'
            if (!prop && typeof node.value === 'string' && COLOR_LITERAL.test(node.value)) context.report({ node, message })
          },
          TemplateElement(node) {
            if (COLOR_LITERAL.test(node.value.raw)) context.report({ node, message })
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
      // Colors come from src/colors.ts, under semantic names, so one
      // meaning always gets one color. Add a new color there.
      'local/no-color-literals': 'error',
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
  {
    files: ['src/colors.ts', '**/*.test.{ts,tsx}', 'e2e/**'],
    rules: { 'local/no-color-literals': 'off' },
  },
])
