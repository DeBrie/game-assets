# Draw repeated static props together in Three.js

Copy [instancing.mjs](../tools/web/instancing.mjs) into the game. Choose a patch of grass, a row
of fence posts or a roomful of identical shelves. Load one model and clone it so the copies share
geometry and materials. Keep anything a player can pick up or move out of the selection.

```js
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { instanceCopies } from "./instancing.mjs";

const base = "/assets/";
const paths = await (await fetch(base + "asset-paths.json")).json();
const { scene: model, animations } = await new GLTFLoader().loadAsync(base + paths["fence"][0]);
const row = new THREE.Group();
scene.add(row);
const posts = Array.from({ length: 12 }, (_, i) => {
    const post = model.clone();
    post.position.x = i * 2;
    row.add(post);
    return post;
});

const group = instanceCopies(THREE, row, posts, { animations });
for (const { root, reason } of group.skipped) console.log(root.name, reason);
```

Call once after positioning the copies. The helper hides matching originals and adds one
[InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) per part to the same parent.
You can move the whole row. To remove one post, restore the originals first and batch the rest again.

```js
group.remove();
row.remove(posts.pop());
const shorterRow = instanceCopies(THREE, row, posts, { animations });
```

`remove()` releases the instance buffers and keeps your geometry and materials. Hidden originals
remain in the scene graph. Keep collision separate and exclude the hidden copies from raycasts.

## What stays separate

- Select direct children of one parent. Each group needs at least two models with matching parts
  in the same order, sharing geometry, material, layers, shadow flags, render order and culling settings.
  Loading the file twice generally creates different resources. One unsupported part skips the whole model.
  Use a parent outside LOD trees and keep group render order at its default.
- Pass the loader's `animations` array because clips can live outside the scene. Leave out anything
  animated by your own code. Skinned meshes, morphs, hidden parts, mirrored or sheared transforms,
  transparent or multi-material meshes, custom shaders and existing instances are skipped.
- Object-space normal maps can give rotated instances the wrong lighting, so those props stay
  separate. Tangent-space normal maps work with instancing.

## When to split by area

Three.js culls each instanced mesh as a unit. If the camera sees just one end of a long fence,
it can still submit every post. Group props that enter and leave the view together. Start with
rooms, stretches of road or terrain tiles. For example, if each section holds an array of posts
under the same parent, replace the single call above with one per section.

```js
const groups = sections.map(section => instanceCopies(THREE, row, section, { animations }));
// Before changing the layout
for (const group of groups) group.remove();
```

Compare `renderer.info.render.calls` and `renderer.info.render.triangles` after rendering the
same views. Include a close view, the boundary between sections and an overview. In the
[grove test](../tests/web_instancing_level.html), 128 trees share one mesh with 60 triangles.

| Camera view | One batch for the level | One batch per grove |
|---|---:|---:|
| One grove | 1 draw, 7,680 triangles | 1 draw, 960 triangles |
| Two groves | 1 draw, 7,680 triangles | 2 draws, 1,920 triangles |
| All eight groves | 1 draw, 7,680 triangles | 8 draws, 7,680 triangles |

Keep one batch if most copies are usually visible together. Bounds are conservative. Even
an empty gap can intersect two neighbouring bounding spheres. Check frame time on the target
device before choosing a finer split. Shadows and extra passes can add draws.

## A batch next to autoLod

Use instancing for repeated static props that can share one detail level. Use
[autoLod](web-lod.md) for a prop that needs to change detail as the camera moves. For example,
keep the fence posts in their batch and add a separate gate beside them. Continue the first
example with a gate that has generated LOD files.

```js
import { autoLod } from "./lod.mjs";

const loader = new GLTFLoader();
const load = async path => (await loader.loadAsync(base + path)).scene;
const gate = await load(paths["gate"][0]);
gate.position.x = 24;
scene.add(gate);
const bounds = new THREE.Box3().setFromObject(gate).getBoundingSphere(new THREE.Sphere());
const lod = await autoLod(paths, "gate", gate, load);

function draw() { // call each frame for a stationary gate
    camera.updateWorldMatrix(true, false);
    lod.update(camera, bounds);
    renderer.render(scene, camera);
}
```

For a permanently distant fence, load `paths["fence.lod1"]?.[0] ?? paths["fence"][0]` once
before cloning. A batch can use that lighter model at a fixed level. To switch an individual
post independently, call `group.remove()`, leave it out of the next batch and attach `autoLod`
to that post. Call `lod.remove()` before including an LOD-managed mesh in a batch.

## Reproduce the tests

From the repository root, run the following commands with Node.js and Python installed.

```sh
npm install --prefix tools/look --omit=dev --ignore-scripts --no-package-lock
node tests/web_instancing.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the WebGL check](http://127.0.0.1:8000/tests/web_instancing.html). It draws 13 copies of
40 boxes in one pass. It checks for 520 draws before, 40 after and 520 on removal, with 6,240
triangles and the same pixels in all three frames.

Open [the level and LOD check](http://127.0.0.1:8000/tests/web_instancing_level.html) to compare
five views with separate trees, one batch and eight batches. In the second scene, 16 green
trees share a batch beside one gold tree. The test supplies procedural meshes to `autoLod`
and checks levels 0 → 1 → 2 → 1 → 0. Each stop takes 2 draws with batching and 17 without.
The page compares each rendered frame with its unbatched reference at the same camera position.
