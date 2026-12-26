// The lint rules of our own that every workspace package shares, loaded by
// oxlint as a JS plugin (`jsPlugins` in .oxlintrc.json). Oxlint runs
// ESLint-style rules like these unchanged.

// Spelled by code point so this file passes its own rule.
const EM_DASH = String.fromCharCode(0x2014)

/** Rules of our own, registered as the `gojuggle` plugin. */
export default {
  meta: { name: 'gojuggle' },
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
    // The build leaves the drawings of the other weights out (`iconWeights` in
    // apps/web/vite/startup.ts), so an icon in one of them would show nothing.
    'icon-weight': {
      meta: {
        type: 'problem',
        docs: { description: 'disallow icon weights the build leaves out' },
        schema: [],
      },
      create(context) {
        return {
          JSXAttribute(node) {
            if (node.name.name !== 'weight' || !node.value) return
            const { name } = node.parent.name
            const text = context.sourceCode.getText(node.value)
            const weight = /(['"])(thin|light|duotone)\1/.exec(text)?.[2]
            if (!weight || (weight === 'duotone' && name === 'PlzIcon')) return
            context.report({
              node,
              message: `The build leaves out the "${weight}" icons (iconWeights in apps/web/vite/startup.ts); use regular, bold or fill.`,
            })
          },
        }
      },
    },
  },
}
