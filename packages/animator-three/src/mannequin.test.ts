import { readFile } from 'node:fs/promises'
import { solvePose } from '@gojuggle/animator-core'
import { Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { rigMannequin } from './mannequin'

it('returns both hands to the same place after repeated reaches', async () => {
  const file = new URL('../../../apps/web/public/models/mannequin.glb', import.meta.url)
  const bytes = await readFile(file)
  // Exercise the actual rig without decoding textures in a browser.
  const loader = new GLTFLoader().register(() => ({
    name: 'skipTextures',
    loadTexture: async () => new Texture(),
  }))
  const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  const rig = rigMannequin(scene)
  const home = solvePose({ hands: [rig.body.handHome[0], rig.body.handHome[1]] }, rig.body)
  const reach = solvePose(
    {
      hands: [
        [55, 65, 90],
        [-55, 65, 90],
      ],
    },
    rig.body,
  )
  const hands = () =>
    ['RightHand', 'LeftHand'].map((name) =>
      scene.getObjectByName(name)!.getWorldPosition(new Vector3()),
    )
  rig.update(home)
  const start = hands()
  rig.update(reach)
  const extended = hands()
  for (let i = 0; i < 30; i++) rig.update(reach)
  const held = hands()
  rig.update(home)
  const end = hands()
  rig.dispose()
  for (const i of [0, 1]) {
    expect(held[i].distanceTo(extended[i])).toBeLessThan(1e-5)
    expect(end[i].distanceTo(start[i])).toBeLessThan(1e-5)
  }
})
