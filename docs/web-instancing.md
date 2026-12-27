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
- Use [automatic LODs](web-lod.md) on other objects. For a distant row, load
  `paths["fence.lod1"]?.[0] ?? paths["fence"][0]` once before cloning. Each batch uses one fixed
  detail level. Remove one helper before using the other on the same meshes.
- Keep batches local. If one end of a long fence is visible, the renderer may draw the whole fence.
  Compare `renderer.info.render.calls` and `renderer.info.render.triangles` after rendering the same
  view with and without batching. Shadows and extra passes can add draws.

## Reproduce the book test

From the repository root, run the following commands with Node.js and Python installed.

```sh
npm install --prefix tools/look --omit=dev --ignore-scripts --no-package-lock
node tests/web_instancing.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the WebGL check](http://127.0.0.1:8000/tests/web_instancing.html). It draws 13 copies of
40 boxes in one pass. It checks for 520 draws before, 40 after and 520 on removal, with 6,240
triangles and the same pixels in all three frames.
