import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoLod } from "../tools/web/lod.mjs";

const paths = JSON.parse(readFileSync(process.argv[2], "utf8"));
const camera = { projectionMatrix: { elements: [0, 0, 0, 0, 0, 1] } };
const sphere = { center: { z: 0 }, radius: 1 };

// Only the Three.js methods used by the helper, with the camera at the origin.
function model(path) {
    const mesh = { isMesh: true, name: "body", geometry: { path, attributes: { position: { itemSize: 3 } } } };
    if (path.includes("knight")) {
        mesh.isSkinnedMesh = true;
        mesh.skeleton = { bones: [{ name: "hip" }], boneInverses: [{ equals: () => true }] };
    }
    return {
        mesh,
        position: {
            clone() { return { ...this }; },
            copy(point) { this.z = point.z; return this; },
            applyMatrix4() { return this; },
            length() { return Math.abs(this.z); },
        },
        traverse(visit) { visit(this); visit(mesh); },
    };
}

for (const slot of ["chest", "knight"]) {
    const root = model(paths[slot][0]);
    const { mesh, position } = root;
    const { skeleton, geometry } = mesh;
    const lod = await autoLod(paths, slot, root, model);
    const step = (distance, expected) => {
        sphere.center.z = -distance;
        if (skeleton) skeleton.bones[0].pose = distance;
        assert.equal(lod.update(camera, sphere), expected);
        assert.equal(lod.inspect().current, expected);
        assert.equal(mesh.geometry.path, paths[expected ? slot + ".lod" + expected : slot][0]);
        assert.equal(root.mesh, mesh);
        assert.equal(root.position, position);
        assert.equal(mesh.skeleton, skeleton);
        if (skeleton) assert.equal(mesh.skeleton.bones[0].pose, distance);
    };
    step(1, 0);
    step(4.1, 0);
    step(5, 1);
    step(3.9, 1);
    step(10, 2);
    step(6, 1);
    step(3, 0);
    assert.equal(mesh.geometry, geometry);

    // Doubling model size doubles the distance at which it changes.
    sphere.radius = 2;
    step(6, 0);
    step(10, 1);
    sphere.radius = 1;
    camera.isOrthographicCamera = true;
    step(100, 0);
    camera.isOrthographicCamera = false;
    lod.configure({ coverage: [0.1, 0.05], hysteresis: 0 });
    step(12, 1);
    lod.configure({ distances: [20, 40] });
    for (const bad of [{ distances: [10] }, { coverage: [0.1, 0.2] }, { hysteresis: 1 }, { distances: [12, NaN] }])
        assert.throws(() => lod.configure(bad));
    step(21, 0);
    step(23, 1);
    step(19, 1);
    step(17, 0);
    step(50, 2);
    await assert.rejects(autoLod(paths, slot, root, model), /already/);
    lod.remove();
    lod.remove();
    assert.equal(mesh.geometry, geometry);
    step(50, 0);
}

const root = model("knight");
const { geometry } = root.mesh;
const missing = await autoLod(paths, "knight", root, path => {
    if (path.includes(".lod1.")) throw new Error("404");
    const wrongRig = model(path);
    wrongRig.mesh.skeleton.bones[0].name = "tail";
    return wrongRig;
});
assert.equal(missing.update(camera, sphere), 0);
assert.equal(root.mesh.geometry, geometry);
assert.match(missing.inspect().levels[0].error, /404/);
assert.match(missing.inspect().levels[1].error, /rig/);
missing.remove();

const sparse = await autoLod({ ...paths, "knight.lod1": [] }, "knight", root, model);
assert.equal(sparse.update(camera, sphere), 2);
sparse.remove();
const empty = await autoLod({}, "knight", root, model);
assert.equal(empty.update(camera, sphere), 0);
empty.remove();
const manual = await autoLod(paths, "knight", root, model);
const replacement = model("custom").mesh.geometry;
root.mesh.geometry = replacement;
assert.equal(manual.update(camera, sphere), 0);
assert.equal(root.mesh.geometry, replacement);
assert.equal(manual.inspect().removed, true);
root.isLOD = true;
await assert.rejects(autoLod(paths, "knight", root, model), /already/);
