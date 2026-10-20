import { expect, it } from 'vitest'
import { jifJsonSchema } from './schema'

// jif.schema.json is generated from jifSchema; `pnpm run test:update`
// rewrites it after a schema change.
it('jif.schema.json is up to date', async () => {
  await expect(JSON.stringify(jifJsonSchema(), null, 2) + '\n').toMatchFileSnapshot(
    '../jif.schema.json',
  )
})
