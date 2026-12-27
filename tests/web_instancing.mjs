// npm install --prefix tools/look --omit=dev --ignore-scripts --no-package-lock
// node tests/web_instancing.mjs
import { checkLevel } from "./web_instancing_level.mjs";
import assert from "node:assert/strict";
import * as THREE from "../tools/look/node_modules/three/build/three.module.js";
import { instanceCopies } from "../tools/web/instancing.mjs";
import { autoLod } from "../tools/web/lod.mjs";

const parent = new THREE.Group();
parent.position.set(4, -2, 7);
parent.rotation.y = 0.2;
const model = new THREE.Group();
const pivot = new THREE.Group();
const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
mesh.castShadow = mesh.receiveShadow = true;
mesh.layers.set(2);
mesh.frustumCulled = false;
mesh.renderOrder = 3;
mesh.position.set(1, 2, 3);
pivot.rotation.z = 0.4;
pivot.add(mesh);
model.add(pivot, new THREE.Mesh());
const a = model.clone(), b = model.clone(), other = model.clone();
a.scale.setScalar(2);
b.matrixAutoUpdate = false;
b.matrix.makeTranslation(5, 0, -2);
other.children[1].material = other.children[1].material.clone();
parent.add(a, b, other);

const result = instanceCopies(THREE, parent, [a, a, b, other]);
assert.equal(result.batches.length, 2);
assert.equal(result.skipped[0].root, other);
assert.ok(other.visible && !a.visible && !b.visible);
const batch = result.batches[0];
assert.equal(batch.count, 2);
assert.equal(batch.geometry, mesh.geometry);
assert.equal(batch.material, mesh.material);
assert.equal(batch.layers.mask, mesh.layers.mask);
assert.ok(batch.castShadow && batch.receiveShadow && !batch.frustumCulled);
assert.equal(batch.renderOrder, 3);
parent.position.x += 2;
parent.updateMatrixWorld(true);
for (const [i, copy] of [a, b].entries()) {
    const actual = new THREE.Matrix4();
    batch.getMatrixAt(i, actual);
    actual.premultiply(batch.matrixWorld);
    const expected = copy.children[0].children[0].matrixWorld;
    assert.ok(actual.elements.every((v, j) => Math.abs(v - expected.elements[j]) < 1e-5));
}
assert.equal(instanceCopies(THREE, parent, [a, b]).batches.length, 0);
await assert.rejects(autoLod({}, "prop", a), /instancing/);
await assert.rejects(autoLod({}, "prop", batch), /instancing/);
let disposed = 0;
batch.addEventListener("dispose", () => disposed++);
mesh.geometry.addEventListener("dispose", () => assert.fail("Disposed shared geometry"));
mesh.material.addEventListener("dispose", () => assert.fail("Disposed shared material"));
result.remove();
result.remove();
assert.equal(disposed, 1);
assert.ok(a.visible && b.visible && other.visible);
assert.deepEqual(parent.children, [a, b, other]);
const lod = await autoLod({}, "prop", a);
assert.match(instanceCopies(THREE, parent, [a, b]).skipped[0].reason, /autoLod/);
lod.remove();

// The object-space normal shader omits the per-instance rotation.
const mapped = new THREE.Mesh(mesh.geometry, new THREE.MeshStandardMaterial({
    normalMap: new THREE.Texture(), normalMapType: THREE.ObjectSpaceNormalMap,
}));
const rotated = mapped.clone();
rotated.rotation.z = Math.PI / 2;
parent.add(mapped, rotated);
const separate = instanceCopies(THREE, parent, [mapped, rotated]);
assert.equal(separate.batches.length, 0);
assert.deepEqual(separate.skipped.map(item => item.root), [mapped, rotated]);
assert.match(separate.skipped[0].reason, /object-space normal map/i);
assert.ok(mapped.visible && rotated.visible);
mapped.material.normalMapType = THREE.TangentSpaceNormalMap;
const tangent = instanceCopies(THREE, parent, [mapped, rotated]);
assert.equal(tangent.batches.length, 1);
tangent.remove();
parent.remove(mapped, rotated);

const rejected = [
    [new THREE.SkinnedMesh(), /skin/],
    [new THREE.LOD(), /LOD/],
    [new THREE.InstancedMesh(mesh.geometry, mesh.material, 2), /instanced/],
    [new THREE.Line(), /Non-mesh/],
    [Object.assign(new THREE.Mesh(), { onBeforeRender() {} }), /Custom/],
    [new THREE.Mesh(mesh.geometry, [mesh.material]), /Multiple/],
    [new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ transparent: true })), /transparent/],
    [Object.assign(new THREE.Mesh(), { morphTargetInfluences: [0] }), /morph/],
    [Object.assign(model.clone(), { visible: false }), /Hidden/],
    [Object.assign(model.clone(), { animations: [{}] }), /animation/],
    [Object.assign(model.clone(), { renderOrder: 4 }), /order/],
];
const mirrored = model.clone(), sheared = model.clone();
mirrored.scale.x = -1;
sheared.scale.x = 2;
rejected.push([mirrored, /Mirrored/], [sheared, /sheared/]);
for (const [root, reason] of rejected) {
    parent.add(root);
    const visible = root.visible;
    const mixed = instanceCopies(THREE, parent, [root, a, b]);
    assert.equal(mixed.skipped[0].root, root);
    assert.match(mixed.skipped[0].reason, reason);
    assert.equal(mixed.batches.length, 2);
    mixed.remove();
    assert.equal(root.visible, visible);
    parent.remove(root);
}
assert.equal(instanceCopies(THREE, parent, [a, b], { animations: [{}] }).skipped.length, 2);
assert.equal(instanceCopies(THREE, parent, [a, a]).batches.length, 0);
assert.equal(instanceCopies(THREE, parent, [a, model]).batches.length, 0);

// Different draw settings and different geometry must never be silently combined.
for (const change of [m => m.layers.set(3), m => m.receiveShadow = false,
    m => m.geometry = mesh.geometry.clone(), m => m.renderOrder++]) {
    const changed = model.clone();
    change(changed.children[0].children[0]);
    parent.add(changed);
    assert.equal(instanceCopies(THREE, parent, [a, changed]).skipped.length, 2);
    parent.remove(changed);
}

// Simulate a failure after the first mesh was added.
const add = parent.add;
parent.add = function (child) {
    add.call(this, child);
    if (child.geometry === a.children[1].geometry) throw new Error("Failed to add");
};
assert.throws(() => instanceCopies(THREE, parent, [a, b]), /Failed to add/);
assert.deepEqual(parent.children, [a, b, other]);
assert.ok(a.visible && b.visible);

// Use the same object bounds as the renderer, without requiring a GPU in CI.
await checkLevel((scene, camera) => {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let calls = 0, triangles = 0;
    scene.traverseVisible(object => {
        if (!object.isMesh || !frustum.intersectsObject(object)) return;
        calls++;
        triangles += object.geometry.attributes.position.count / 3 * (object.isInstancedMesh ? object.count : 1);
    });
    return { calls, triangles };
});
