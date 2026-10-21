import { base, react } from '@gojuggle/eslint-config'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// Color props (Mantine's color/c/bg, style keys) and the values they may
// still take as literals: Mantine's text tokens, not colors of their own.
const COLOR_PROPS = new Set([
  'color',
  'c',
  'bg',
  'fill',
  'stroke',
  'backgroundColor',
  'borderColor',
  'iconColor',
])
const ALLOWED_COLOR_VALUES = new Set(['dimmed', 'inherit', 'transparent', 'currentColor', 'none'])
// Mantine's semantic color variables (text, page background, borders,
// the primary color, ...) are fine as they are: they're named by meaning.
const MANTINE_SEMANTIC_VAR =
  /^var\(--mantine-(?:color-(?:text|dimmed|body|bright|white|black|anchor|placeholder|error|default(?:-[a-z]+)*)|primary-color-[a-z-]+)\)$/
// A hex color (#fff, #e8590c, #00000080), a CSS color function, or a
// Mantine palette color picked by name (var(--mantine-color-gray-6)).
const COLOR_LITERAL =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|--mantine-color-(?:dark|gray|red|pink|grape|violet|indigo|blue|cyan|teal|green|lime|yellow|orange)-/

// A media query feature written out: a width or height bound, the pointer
// or hover kind, the orientation.
const MEDIA_QUERY_LITERAL =
  /\(\s*(?:(?:max|min)-(?:width|height)|pointer|any-pointer|hover|any-hover|orientation)\s*:/

// The query-client methods that take a cache key as their first argument,
// rather than inside an options object with a queryKey property.
const POSITIONAL_KEY_METHODS = new Set([
  'getQueryData',
  'getQueryState',
  'getQueriesData',
  'setQueryData',
  'setQueriesData',
  'setQueryDefaults',
  'getQueryDefaults',
])

// The web app's own rules, on top of @gojuggle/eslint-config's shared ones.
const local = {
  rules: {
    'no-query-key-literals': {
      meta: {
        type: 'problem',
        docs: { description: 'take query keys from a queryOptions factory, not a literal array' },
        schema: [],
      },
      create(context) {
        const message =
          'Query keys come from a queryOptions factory next to the fetcher (src/api/*, or the lib module that owns the data) -- add one there instead of a literal key.'
        return {
          Property(node) {
            const key = node.key.type === 'Identifier' ? node.key.name : node.key.value
            if (key !== 'queryKey') return
            // `[...key, 'logs']` inside a factory is the key being built;
            // a literal here is a key being named again at the call site.
            if (node.value.type === 'ArrayExpression') context.report({ node: node.value, message })
          },
          CallExpression(node) {
            if (node.callee.type !== 'MemberExpression') return
            const name = node.callee.property.name
            if (!POSITIONAL_KEY_METHODS.has(name)) return
            const first = node.arguments[0]
            if (first && first.type === 'ArrayExpression') context.report({ node: first, message })
          },
        }
      },
    },
    'no-media-query-literals': {
      meta: {
        type: 'problem',
        docs: { description: 'take media queries from src/breakpoints.ts' },
        schema: [],
      },
      create(context) {
        const message =
          'Take the media query from src/breakpoints.ts (media.below/from, or add one there) so it agrees with the theme breakpoints. For layout, prefer responsive style props or hiddenFrom/visibleFrom.'
        return {
          Literal(node) {
            if (typeof node.value === 'string' && MEDIA_QUERY_LITERAL.test(node.value))
              context.report({ node, message })
          },
          TemplateElement(node) {
            if (MEDIA_QUERY_LITERAL.test(node.value.raw)) context.report({ node, message })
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
        const message =
          'Use a semantic color from src/colors.ts (add one there) instead of a color literal.'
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
            checkColorValue(
              node.value.type === 'JSXExpressionContainer' ? node.value.expression : node.value,
            )
          },
          Property(node) {
            const key = node.key.type === 'Identifier' ? node.key.name : node.key.value
            if (COLOR_PROPS.has(key)) checkColorValue(node.value)
          },
          Literal(node) {
            // A color prop's literal is reported once, by checkColorValue.
            const prop = node.parent.type === 'JSXAttribute' || node.parent.type === 'Property'
            if (!prop && typeof node.value === 'string' && COLOR_LITERAL.test(node.value))
              context.report({ node, message })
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
  // Generated, not hand-written: src/api/schema.ts (`pnpm run gen:api-types`)
  // and public/wasm (`make wasm`).
  globalIgnores(['src/api/schema.ts', 'public/wasm', 'test-results', 'playwright-report']),
  ...base,
  ...react,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [reactRefresh.configs.vite],
    plugins: { local },
    rules: {
      // Colors come from src/colors.ts, under semantic names, so one
      // meaning always gets one color. Add a new color there.
      'local/no-color-literals': 'error',
      // Query keys come from a queryOptions factory beside the fetcher, so
      // a cache entry is written and invalidated under one key by
      // construction. A mistyped literal invalidation fails silently.
      'local/no-query-key-literals': 'error',
      // Media queries come from src/breakpoints.ts, which the theme and the
      // CSS modules ($mantine-breakpoint-*) share, so a JS breakpoint cannot
      // drift from a CSS one (the old 47.99em vs 48em split).
      'local/no-media-query-literals': 'error',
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
    files: ['src/breakpoints.ts'],
    rules: { 'local/no-media-query-literals': 'off' },
  },
  {
    files: ['src/colors.ts', '**/*.test.{ts,tsx}', 'e2e/**'],
    rules: { 'local/no-color-literals': 'off' },
  },
  {
    // Where the query options are defined: next to the fetcher they call.
    // src/api/* for the endpoints, plus the lib modules that own a locally
    // computed or statically hosted dataset.
    files: [
      'src/api/*.ts',
      'src/lib/jugglingCardsSiteswap.ts',
      'src/lib/mountainData.ts',
      'src/lib/patternPreview.ts',
      'src/lib/plzData.ts',
      'src/lib/plzGeo.ts',
      'src/lib/siteswapBeats.ts',
    ],
    rules: { 'local/no-query-key-literals': 'off' },
  },
])
