# Switch model detail in Three.js

Copy [lod.mjs](../tools/web/lod.mjs) into the game. It uses your existing Three.js loader and
render loop. Nothing runs when you place art. Generate lighter GLBs with
[`asset_lod`](../README.md#optional-lower-detail-models) for models without their own LODs.

For a chest or a knight, add only the original scene to the game. This example starts with an
untransformed model under the scene root. Measure it once, before moving it or playing a clip.
Use a larger local sphere if the character reaches far outside that pose.

```js
import { AnimationMixer, Box3, Sphere } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { autoLod } from "./lod.mjs";

const base = "/assets/"; // or "/assets/options/blue/" for that look
const paths = await (await fetch(base + "asset-paths.json")).json();
const slot = "knight";
const loader = new GLTFLoader();
const { scene: model, animations } = await loader.loadAsync(base + paths[slot][0]);
const local = new Box3().setFromObject(model).getBoundingSphere(new Sphere());
const world = new Sphere();
scene.add(model);

const mixer = new AnimationMixer(model);
if (animations.length) mixer.clipAction(animations[0]).play();
const lod = await autoLod(paths, slot, model, async path => (await loader.loadAsync(base + path)).scene);

function update(seconds) { // call each frame before rendering
    mixer.update(seconds);
    camera.updateWorldMatrix(true, false);
    model.updateWorldMatrix(true, false);
    lod.update(camera, world.copy(local).applyMatrix4(model.matrixWorld));
}
```

The helper preloads just the listed copies for this slot. Cache the loader promises when many
instances use the same files. Keep the extra scenes detached. Only the geometry changes on the
original mesh objects. Their materials, transforms, skeleton and animation time stay in place.
Keep gameplay collision separate from render geometry, since raycasts on the visual mesh will
hit the triangles on screen. Attach any other mesh objects outside `model` so they aren't matched
against the generated parts.

## Tune and check the result

- Move the camera away and back. `lod.update` returns the active level, starting at 0 for the
  original. `lod.inspect()` shows the mode, thresholds, paths and any loading or matching errors.
  A missing or incompatible copy leaves the next more detailed model in use, down to the original.
- By default a copy takes over when the estimated diameter of the bounding sphere falls below
  25% of the screen height, then 12.5%, then 6.25%, and so on. The estimate uses the camera's
  projection and depth. With an orthographic camera, zoom changes coverage and distance does not.
- For two levels, try `lod.configure({ coverage: [0.3, 0.1] })` or
  `lod.configure({ distances: [10, 25], hysteresis: 0.1 })` in world units. Give one threshold
  per level number. With the default 10% margin, the first distance switch happens at 11 moving
  away and 9 coming back. Use a margin from 0 to less than 1. You can also pass these settings
  as the fifth argument to `autoLod`. Reconfiguring restores the original until the next update.
- Call `lod.remove()` to restore the original and stop switching. Dispose of resources you loaded
  when no other instance needs them. To pick up regenerated files, reload the path list and
  models and start again.

Use copies generated from the same GLB. The helper checks mesh count, order by name, attributes
and skin binding, but cannot detect all stale files. It refuses to attach twice or to a Three.js
`LOD` tree. Skip it on models managed by any custom LOD system.

For many copies of the same static prop, you can [instance the copies](web-instancing.md)
at one fixed detail level. Call `lod.remove()` before batching those meshes.
