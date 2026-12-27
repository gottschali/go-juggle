import { readFile } from 'node:fs/promises'
import { solvePose, type Vec3 } from '@gojuggle/animator-core'
import { Matrix4, type Object3D, type SkinnedMesh, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { rigMannequin } from './mannequin'
import { PROPS } from './props'

async function loadRig() {
  const file = new URL('../../../apps/web/public/models/mannequin.glb', import.meta.url)
  const bytes = await readFile(file)
  // Exercise the actual rig without decoding textures in a browser.
  const loader = new GLTFLoader().register(() => ({
    name: 'skipTextures',
    loadTexture: async () => new Texture(),
  }))
  const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  return { scene, rig: rigMannequin(scene) }
}

it('returns both hands to the same place after repeated reaches', async () => {
  const { scene, rig } = await loadRig()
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
  // each hand is where the pose has it, though the model's arms differ a little
  const wrists = [new Vector3(...home.wrist0.pos), new Vector3(...home.wrist1.pos)]
  rig.dispose()
  for (const i of [0, 1]) {
    expect(held[i].distanceTo(extended[i])).toBeLessThan(1e-5)
    expect(end[i].distanceTo(start[i])).toBeLessThan(1e-5)
    expect(end[i].distanceTo(wrists[i])).toBeLessThan(0.01)
  }
})

/** How far each vertex of the right hand is outside a prop, by its bone. */
function clearances(scene: Object3D, surface: (p: Vector3) => number) {
  scene.updateMatrixWorld(true)
  const out: Record<string, number> = {}
  scene.traverse((o) => {
    const mesh = o as SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    const { skinIndex, skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < skinIndex.count; i++)
      for (let k = 0; k < 4; k++) {
        const { name } = mesh.skeleton.bones[skinIndex.getComponent(i, k)]
        if (skinWeight.getComponent(i, k) <= 0.5 || !name.startsWith('RightHand')) continue
        const p = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld)
        out[name] = Math.min(out[name] ?? Infinity, surface(p))
      }
  })
  return out
}

it('rests the palm on a held ball and closes the fingers onto it', async () => {
  const { scene, rig } = await loadRig()
  const { handHome, palmDepth, palm, palmSide } = rig.body
  const ball = new Vector3(...handHome[0])
  const surface = (p: Vector3) => PROPS.ball.surface(p.sub(ball))
  const prop = {
    surface: PROPS.ball.surface,
    toProp: new Matrix4().makeTranslation(ball.clone().negate()),
  }
  const reach = (off: number) => {
    const at: Vec3 = [palmDepth + off, palm, palmSide]
    return solvePose({ hands: [handHome[0], handHome[1]], holds: [{ at }, undefined] }, rig.body)
  }
  const open = { curl: 0, handle: 0 }
  // From in the ball as much as from away from it.
  for (const off of [-2, 0, 2]) {
    const rest = rig.rest(0, reach(off), prop)
    rig.update(reach(off + rest), [{ curl: 1, handle: 0, props: [prop], holds: true }, open])
    const near = clearances(scene, surface)
    expect(Math.abs(near.RightHand)).toBeLessThan(0.5)
    expect(Math.min(...Object.values(near))).toBeGreaterThan(-0.5)
    for (const finger of [1, 2, 3, 4])
      expect(Math.min(...[1, 2, 3].map((n) => near[`RightHandF${finger}${n}`]))).toBeLessThan(0.5)
  }
  rig.dispose()
})
