import katex from 'katex'
import 'katex/dist/katex.min.css'
import type { MathRenderer } from './markdown'

/**
 * TeX typeset by KaTeX, for the Markdown documents that hold math (the
 * glossary's articles). Its own module, imported only by the pages that
 * need it, so KaTeX and its fonts stay out of every other chunk. A
 * mistake in the TeX shows in red where the math would be, rather than
 * breaking the page.
 */
export const renderMath: MathRenderer = (tex, display) =>
  katex.renderToString(tex, { displayMode: display, throwOnError: false })
