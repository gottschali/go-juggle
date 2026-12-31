// Runs Monkey C files of the app in Node, since the simulator needs a desktop and a
// watch needs a person. It turns the source into JavaScript by dropping the types,
// so it knows only as much of the language as the files under test use. Whole numbers
// divide as in JavaScript: a file under test must not count on them being cut off.
import { readFileSync } from 'node:fs'

const NAME = /[\w.]+/y

// The end of the type that starts at `i`: `Array<Number>?`, `Method(a as X) as Void`.
function skipType(s, i) {
  for (;;) {
    while (s[i] === ' ') i++
    NAME.lastIndex = i
    const name = NAME.exec(s)
    if (name) i += name[0].length
    while ('<([{'.includes(s[i]) && (s[i] !== '{' || !name)) {
      if (s[i] === '(' && name?.[0] !== 'Method') return i
      let depth = 0
      do {
        if ('<([{'.includes(s[i])) depth++
        if ('>)]}'.includes(s[i])) depth--
        i++
      } while (depth > 0)
      if (s.startsWith(' as ', i) && name?.[0] === 'Method') i = skipType(s, i + 4)
    }
    if (s[i] === '?') i++
    if (!s.startsWith(' or ', i)) return i
    i += 4
  }
}

function dropTypes(s) {
  let out = ''
  for (let i = 0; i < s.length;) {
    if (s[i] === '"') {
      const end = /"(?:[^"\\]|\\.)*"/y
      end.lastIndex = i
      const [text] = end.exec(s)
      out += text
      i += text.length
    } else if (s.startsWith(' as ', i)) i = skipType(s, i + 4)
    else out += s[i++]
  }
  return out
}

function toJavaScript(source) {
  let s = source.replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '')
  s = dropTypes(s)
    .replace(/^import .*$/gm, '')
    .replace(/^typedef .*$/gm, '')
    .replace(/\bhas :(\w+)/g, 'instanceof Object')
    .replace(/([\s([{,]):(\w+)/g, '$1"$2"')
    .replace(/=>/g, ':')
    .replace(/\bself\b/g, 'this')
    .replace(/enum \w+ \{(.*)\}/g, (_, names) =>
      names
        .split(',')
        .map((n, i) => `const ${n.trim()} = ${i}; // enum`)
        .join('\n    '),
    )
    .replace(/\b(private|protected|hidden) /g, '')
  // Fields and methods are used without `this`, which `with` allows. The function
  // inside it is there for parameters and variables, which come before a field.
  return s.replace(
    /^class (\w+)(?: extends ([\w.]+))? \{\n([\s\S]*?)^\}/gm,
    (_, name, base, body) => {
      const fields = [
        ...body.matchAll(/^ {4}(?:var|const) (\w+)(?: = ([\s\S]*?))?;(?: \/\/ enum)?$/gm),
      ]
      const enums = [...body.matchAll(/const (\w+) = (\d+); \/\/ enum/g)].map((m) => m.slice(1))
      const methods = [
        ...body.matchAll(
          /^ {4}function (\w+)\((.*)\) *\{([\s\S]*?)^ {4}\}|^ {4}function (\w+)\((.*)\) *\{(.*)\}$/gm,
        ),
      ]
      const set = fields.map(([, f, v]) => `this.${f} = ${v ?? 'null'};`).join('\n')
      const defined = methods.map(
        ([, n, a, b, n2, a2, b2]) =>
          `${name}.prototype.${n ?? n2} = function () { with (this) {
          return (function (${a ?? a2}) {${b ?? b2}}).apply(this, arguments);
        } };`,
      )
      return `var ${name} = function (...args) { with (this) {\n${set}\n} if (this.initialize) this.initialize(...args); };
${enums.map(([n, i]) => `${name}.${n} = ${i};`).join(' ')}
${base ? `${name}.prototype = Object.create(${base}.prototype);` : ''}
${name}.prototype.method = function (n) { return this[n].bind(this); };
${defined.join('\n')}`
    },
  )
}

// Loads files of ../source and returns what `names` lists. `toybox` stands in for the
// watch's own modules.
export function load(files, names, toybox) {
  const source = files
    .map((f) => readFileSync(new URL(`../source/${f}.mc`, import.meta.url), 'utf8'))
    .map(toJavaScript)
    .join('\n')
  return new Function(...Object.keys(toybox), `${source}\nreturn { ${names.join(', ')} };`)(
    ...Object.values(toybox),
  )
}

// What the language gives its own types.
give(Number, {
  toFloat() {
    return +this
  },
  toNumber() {
    return Math.trunc(this)
  },
  format(f) {
    return String(Math.trunc(this).toString(f.endsWith('x') ? 16 : 10)).padStart(
      +f.slice(2, -1) || 0,
      '0',
    )
  },
})
function give(type, methods) {
  for (const [name, value] of Object.entries(methods))
    Object.defineProperty(type.prototype, name, { value, configurable: true, writable: true })
}
give(String, {
  equals(o) {
    return String(this) === o
  },
  find(s) {
    return this.includes(s) ? this.indexOf(s) : null
  },
  toCharArray() {
    return [...this]
  },
  toUtf8Array() {
    return [...new TextEncoder().encode(this)]
  },
})
give(Array, {
  size() {
    return this.length
  },
  add(v) {
    this.push(v)
    return this
  },
  remove(v) {
    return this.includes(v) && this.splice(this.indexOf(v), 1).length > 0
  },
})
give(Object, {
  remove(key) {
    delete this[key]
  },
})
give(Function, {
  invoke(...args) {
    return this(...args)
  },
})
