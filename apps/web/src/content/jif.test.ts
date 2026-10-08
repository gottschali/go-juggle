import { parseJif } from '@gojuggle/jif-io'
import { expect, it } from 'vitest'
import page from './jif.md?raw'

it("the JIF page's example is a JIF document", () => {
  const example = /```json\n([\s\S]*?)```/.exec(page)?.[1]
  expect(example).toBeDefined()
  expect(parseJif(example!).throws).toHaveLength(2)
})
