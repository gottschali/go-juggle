// The web app's own lint rules, loaded by oxlint as a JS plugin
// (`jsPlugins` in the root .oxlintrc.json, enabled for apps/web).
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

// The modules that own a page's URL state (local/url-state-in-pages): the
// mini apps' pages, as src/appRegistry.ts loads them, besides src/pages.
const APP_PAGE_MODULES = new Set(
  [
    ...readFileSync(new URL('./src/appRegistry.ts', import.meta.url), 'utf8').matchAll(
      /import\('\.\/([^']+)'\)/g,
    ),
  ].map((m) => `src/${m[1]}`),
)
const isUrlStateOwner = (filename) => {
  const path = filename.replace(/\\/g, '/').replace(/\.tsx?$/, '')
  return (
    /\/src\/pages\//.test(path) ||
    /\.test$/.test(path) ||
    [...APP_PAGE_MODULES].some((module) => path.endsWith(`/${module}`))
  )
}

// The web app's own rules, on top of lint/gojuggle-plugin.js's shared ones.
export default {
  meta: { name: 'local' },
  rules: {
    'url-state-in-pages': {
      meta: {
        type: 'problem',
        docs: { description: "keep a page's URL state in the page, not in a shared component" },
        schema: [],
      },
      create(context) {
        const filename = context.filename ?? context.getFilename()
        if (isUrlStateOwner(filename)) return {}
        const message =
          'Only a page (src/pages, or an app page src/appRegistry.ts loads) reads or writes the URL state. Give this component its state as props (value and onChange) and let the page connect them to useUrlState; see doc/adr/0009-url-view-state.md. Types may be imported anywhere.'
        return {
          ImportDeclaration(node) {
            if (!/(^|\/)urlState$/.test(node.source.value)) return
            if (node.importKind === 'type') return
            const values = node.specifiers.filter((s) => s.importKind !== 'type')
            if (values.length > 0) context.report({ node, message })
          },
        }
      },
    },
    'no-history-api': {
      meta: {
        type: 'problem',
        docs: {
          description: 'change the URL through the router or useUrlState, not the History API',
        },
        schema: [],
      },
      create(context) {
        const message =
          "Don't call history.pushState/replaceState: a page's view state goes through useUrlState (src/lib/urlState.ts), a navigation through React Router's navigate. See doc/adr/0009-url-view-state.md."
        const isHistory = (node) =>
          (node.type === 'Identifier' && node.name === 'history') ||
          (node.type === 'MemberExpression' &&
            !node.computed &&
            node.property.name === 'history' &&
            node.object.type === 'Identifier' &&
            node.object.name === 'window')
        return {
          MemberExpression(node) {
            if (
              !node.computed &&
              (node.property.name === 'pushState' || node.property.name === 'replaceState') &&
              isHistory(node.object)
            ) {
              context.report({ node, message })
            }
          },
        }
      },
    },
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
    // Pills get everywhere and say little. A status is a word beside its icon
    // (StatusMark), or nothing where it goes without saying (Built-in). The
    // files that still use Badge are listed in .oxlintrc.json's no-badge
    // override: data shown as chips (a siteswap, a tag, a count), and pills
    // not yet replaced, which that list should shrink to the chips.
    'no-badge': {
      meta: {
        type: 'suggestion',
        docs: { description: 'say a status with StatusMark rather than a Badge pill' },
        schema: [],
      },
      create(context) {
        return {
          JSXOpeningElement(node) {
            if (node.name.type === 'JSXIdentifier' && node.name.name === 'Badge') {
              context.report({
                node,
                message:
                  'No pills: say a status with StatusMark (icon and word), or leave it out. A chip of data (a siteswap, a tag, a count) is an exception listed in .oxlintrc.json.',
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
