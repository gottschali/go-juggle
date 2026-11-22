// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook'

import { base, react } from '@gojuggle/eslint-config'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import { readFileSync } from 'node:fs'

// The component defaults the Mantine theme sets (src/theme.ts reads the same
// file), for local/no-redundant-default-props.
const THEME_DEFAULTS = JSON.parse(
  readFileSync(new URL('./src/themeDefaults.json', import.meta.url), 'utf8'),
)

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

// The props a Mantine component needs for an accessible name that
// jsx-a11y cannot ask for: an ActionIcon's only child is an icon, and a
// RangeSlider's two thumbs are named by props of their own. Each entry
// lists alternatives, any one of which will do.
const REQUIRED_NAME_PROPS = {
  ActionIcon: [['aria-label', 'aria-labelledby']],
  RangeSlider: [['thumbFromLabel'], ['thumbToLabel']],
}

// The web app's own rules, on top of @gojuggle/eslint-config's shared ones.
const local = {
  rules: {
    'mantine-accessible-name': {
      meta: {
        type: 'problem',
        docs: { description: 'give icon buttons and slider thumbs an accessible name' },
        schema: [],
      },
      create(context) {
        // The Mantine components this file imports, by local name.
        const mantine = new Map()
        return {
          ImportDeclaration(node) {
            if (node.source.value !== '@mantine/core') return
            for (const spec of node.specifiers)
              if (spec.type === 'ImportSpecifier') mantine.set(spec.local.name, spec.imported.name)
          },
          JSXOpeningElement(node) {
            if (node.name.type !== 'JSXIdentifier') return
            const component = mantine.get(node.name.name)
            const required = REQUIRED_NAME_PROPS[component]
            if (!required) return
            // A spread may carry the name; there is no telling.
            if (node.attributes.some((a) => a.type === 'JSXSpreadAttribute')) return
            const props = new Set(node.attributes.map((a) => a.name.name))
            // Hidden from a screen reader, it is not announced at all.
            if (props.has('aria-hidden')) return
            for (const alternatives of required) {
              if (alternatives.some((p) => props.has(p))) continue
              context.report({
                node,
                message: `${component} needs ${alternatives.join(' or ')}: without it, a screen reader has no name to announce.`,
              })
            }
          },
        }
      },
    },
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
    'no-redundant-default-props': {
      meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: { description: 'leave out a prop that repeats a Mantine theme default' },
        schema: [],
      },
      create(context) {
        // The Mantine components this file imports, by local name.
        const mantine = new Map()
        // What a JSX attribute sets, or undefined when it is not a constant.
        const valueOf = (attr) => {
          if (attr.value === null) return true
          if (attr.value.type === 'Literal') return attr.value.value
          if (
            attr.value.type === 'JSXExpressionContainer' &&
            attr.value.expression.type === 'Literal'
          )
            return attr.value.expression.value
          return undefined
        }
        return {
          ImportDeclaration(node) {
            if (node.source.value !== '@mantine/core') return
            for (const spec of node.specifiers)
              if (spec.type === 'ImportSpecifier') mantine.set(spec.local.name, spec.imported.name)
          },
          JSXOpeningElement(node) {
            if (node.name.type !== 'JSXIdentifier') return
            const defaults = THEME_DEFAULTS[mantine.get(node.name.name)]
            if (!defaults) return
            for (const attr of node.attributes) {
              if (attr.type !== 'JSXAttribute' || attr.name.type !== 'JSXIdentifier') continue
              const prop = attr.name.name
              if (!(prop in defaults) || valueOf(attr) !== defaults[prop]) continue
              context.report({
                node: attr,
                message: `${prop} repeats the theme default for ${node.name.name} (src/themeDefaults.json): leave it out.`,
                fix: (fixer) =>
                  fixer.removeRange([
                    context.sourceCode.getTokenBefore(attr).range[1],
                    attr.range[1],
                  ]),
              })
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
            if (typeof node.value !== 'string' || !COLOR_LITERAL.test(node.value)) return
            const parent = node.parent
            // A color prop's literal is reported once, by checkColorValue.
            if (parent.type === 'JSXAttribute' && COLOR_PROPS.has(parent.name.name)) return
            if (parent.type === 'Property') {
              if (parent.key === node) return
              const key = parent.key.type === 'Identifier' ? parent.key.name : parent.key.value
              if (COLOR_PROPS.has(key)) return
            }
            // Anything else holding a color: a style's background or border,
            // an argument, a JSX string.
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
  globalIgnores([
    'src/api/schema.ts',
    'public/wasm',
    // Generated by `msw init` for Storybook's mocked API.
    'public/mockServiceWorker.js',
    'test-results',
    'playwright-report',
    'storybook-static',
  ]),
  ...base,
  ...react,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [reactRefresh.configs.vite],
    plugins: { local },
    rules: {
      // What jsx-a11y cannot see: an ActionIcon names itself with aria-label
      // (its child is only an icon), a RangeSlider each thumb with
      // thumbFromLabel and thumbToLabel.
      'local/mantine-accessible-name': 'error',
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
      // A default lives in the theme once (src/themeDefaults.json), so a
      // call site states only how it differs.
      'local/no-redundant-default-props': 'error',
      // Icons come from src/icons.ts, under semantic names, so one meaning
      // always gets one picture. Add a new icon there. d3 comes by
      // submodule, so package.json shows what the graphs really use, and
      // three.js not at all: the animator packages own it.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@phosphor-icons/react', '@phosphor-icons/react/*'],
              message: 'Import icons from src/icons.ts (add one there under a semantic name).',
            },
            {
              group: ['d3'],
              message:
                'Import the d3 submodule you need (d3-selection, d3-force, ...), not the d3 metapackage (#220).',
            },
            {
              group: ['three', 'three/*'],
              message:
                'three.js belongs to @gojuggle/animator-three only; use it through @gojuggle/animator-react.',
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
    // The installed app's manifest colors: the browser reads them before
    // any CSS loads, so they are hex, like index.html's theme-color.
    files: ['vite.config.ts'],
    rules: { 'local/no-color-literals': 'off' },
  },
  {
    // Where the query options are defined: next to the fetcher they call.
    // src/api/* for the endpoints, plus the lib modules that own a locally
    // computed or statically hosted dataset.
    files: [
      'src/api/*.ts',
      'src/lib/blog.ts',
      'src/lib/glossaryArticles.ts',
      'src/lib/help.ts',
      'src/lib/jugglingCardsSiteswap.ts',
      'src/lib/mountainData.ts',
      'src/lib/patternPreview.ts',
      'src/lib/plzData.ts',
      'src/lib/plzGeo.ts',
      'src/lib/siteswapBeats.ts',
    ],
    rules: { 'local/no-query-key-literals': 'off' },
  },
  ...storybook.configs['flat/recommended'],
  {
    // Storybook's config is not a module fast refresh reloads.
    files: ['.storybook/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
