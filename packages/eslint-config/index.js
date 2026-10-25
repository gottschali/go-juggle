// The lint setup every workspace package shares (apps/* and packages/*).
// A package's eslint.config.js spreads `base`, adds `react` when it has
// React components, and appends only its own rules on top.
import js from '@eslint/js'
import globals from 'globals'
import jsxA11y from 'eslint-plugin-jsx-a11y'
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

// Mantine's components by the element they render, so jsx-a11y checks an
// <ActionIcon> as the <button> it is. `component="a"` (the polymorphic
// prop) overrides the mapping; `component={Link}` is not a literal, so it
// keeps the mapped element. NavLink is left out: its name is its `label`
// prop, which anchor-has-content cannot see, and it is nearly always a
// router link (`to`), which the interaction rules would read as an <a>
// without an href.
const A11Y_COMPONENTS = {
  ActionIcon: 'button',
  Burger: 'button',
  Button: 'button',
  CloseButton: 'button',
  FileButton: 'button',
  'Menu.Item': 'button',
  'Tabs.Tab': 'button',
  UnstyledButton: 'button',
  Anchor: 'a',
  Autocomplete: 'input',
  Checkbox: 'input',
  ColorInput: 'input',
  InputBase: 'input',
  MultiSelect: 'input',
  NumberInput: 'input',
  PasswordInput: 'input',
  Radio: 'input',
  Select: 'input',
  Switch: 'input',
  TagsInput: 'input',
  TextInput: 'input',
  Textarea: 'textarea',
  Image: 'img',
}

/** The rules of hooks and jsx-a11y's, for packages with React components. */
export const react = [
  {
    files: SOURCES,
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    settings: {
      'jsx-a11y': {
        components: A11Y_COMPONENTS,
        polymorphicPropName: 'component',
        // NavLink keeps its own name even as `component="a"`, for the
        // reason A11Y_COMPONENTS leaves it out.
        polymorphicAllowList: [...Object.keys(A11Y_COMPONENTS), 'Box', 'Text', 'Paper', 'Card'],
      },
    },
    rules: {
      // A react-router <Link>, or an <Anchor component={Link}>, links with
      // `to` rather than `href`.
      'jsx-a11y/anchor-is-valid': ['error', { specialLink: ['to'] }],
      // A scrolling region takes focus so a keyboard can scroll it (axe's
      // scrollable-region-focusable), named as a region.
      'jsx-a11y/no-noninteractive-tabindex': [
        'error',
        { tags: [], roles: ['tabpanel', 'region'], allowExpressionValues: true },
      ],
      // Off in `recommended`. A button or link needs a name: text, an
      // aria-label, or (for Mantine's inputs) a `label`. An icon-only child
      // looks labelled to this rule, which is why apps/web checks
      // ActionIcon's aria-label with a rule of its own.
      'jsx-a11y/control-has-associated-label': [
        'error',
        {
          labelAttributes: ['label', 'title'],
          ignoreElements: ['audio', 'canvas', 'embed', 'tr', 'video'],
          ignoreRoles: [
            'grid',
            'listbox',
            'menu',
            'menubar',
            'radiogroup',
            'row',
            'tablist',
            'toolbar',
            'tree',
            'treegrid',
          ],
          depth: 3,
        },
      ],
    },
  },
]
