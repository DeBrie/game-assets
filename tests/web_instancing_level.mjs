// The same camera paths run against Three.js frustum tests in Node and real WebGL in the browser.
import * as THREE from "../tools/look/node_modules/three/build/three.module.js";
import { instanceCopies } from "../tools/web/instancing.mjs";
import { autoLod } from "../tools/web/lod.mjs";

// One mesh per tree. Bake the shading into the vertices so the test needs no lights or shadow passes.
function pine(sides, gold = false) {
    const positions = [], colors = [];
    const palette = gold ? [0x623f2e, 0xc35b18, 0xee8b24, 0xffbf42] : [0x644836, 0x115c53, 0x15836b, 0x38aa82];
    const sun = new THREE.Vector3(-1, 0.6, 0.7).normalize();
    const parts = [[0.15, 0.15, 1, 0.5], [0, 1.1, 1.8, 1.6], [0, 0.88, 1.6, 2.25], [0, 0.65, 1.5, 2.95]];
    for (const [i, [top, base, height, y]] of parts.entries()) {
        const part = new THREE.CylinderGeometry(top, base, height, sides).translate(0, y, 0).toNonIndexed();
        part.computeVertexNormals();
        positions.push(...part.attributes.position.array);
        for (let j = 0; j < part.attributes.normal.count; j++) {
            const normal = new THREE.Vector3().fromBufferAttribute(part.attributes.normal, j);
            const color = new THREE.Color(palette[i]).multiplyScalar(0.65 + 0.55 * normal.dot(sun));
            colors.push(color.r, color.g, color.b);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
}

function check(frame, calls, triangles, reference) {
    if (frame.calls !== calls || frame.triangles !== triangles)
        throw new Error(`Expected ${calls} calls / ${triangles} triangles, got ${frame.calls} / ${frame.triangles}`);
    if (reference && reference.image !== frame.image) throw new Error("Batching changed the rendered image");
}

export async function checkLevel(render) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe4efec);
    const model = pine(6);
    const areas = Array.from({ length: 8 }, (_, area) => Array.from({ length: 16 }, (_, i) => {
        const tree = model.clone();
        tree.position.set(area % 4 * 36 + (i % 4 - 1.5) * 3, 0, Math.floor(area / 4) * 56 + (Math.floor(i / 4) - 1.5) * 3);
        tree.scale.setScalar(0.75 + ((i * 7 + area) % 6) / 16);
        scene.add(tree);
        return tree;
    }));
    const all = areas.flat();
    const views = [
        ["One grove", 0, 0, 18, 1],
        ["Clear gap", 18, 0, 12, 0],
        ["Gap near edges", 18, 0, 18, 0, 2],
        ["Two groves", 18, 0, 54, 2],
        ["Whole level", 54, 28, 132, 8],
    ];
    const rows = views.map(([name, x, z, width, visible, submitted = visible]) => {
        const w = width / 2, h = w * 9 / 16;
        const camera = new THREE.OrthographicCamera(-w, w, h, -h, 1, 400);
        camera.position.set(x, 122, z + 140);
        camera.lookAt(x, 1.8, z);
        const original = render(scene, camera);
        check(original, visible * 16, visible * 960);
        return { name, camera, submitted, original };
    });
    // The wider gap clips the neighbouring batch spheres even though both gap images are empty.
    if (rows[1].original.image !== rows[2].original.image ||
        (rows[0].original.image && new Set(rows.map(row => row.original.image)).size !== 4))
        throw new Error("Expected three distinct forest views and one empty view");
    const whole = instanceCopies(THREE, scene, all);
    for (const row of rows) {
        row.whole = render(scene, row.camera);
        check(row.whole, 1, 7680, row.original);
    }
    whole.remove();
    const groups = areas.map(area => instanceCopies(THREE, scene, area));
    for (const row of rows) {
        row.split = render(scene, row.camera);
        check(row.split, row.submitted, row.submitted * 960, row.original);
    }
    for (const group of groups) group.remove();

    // Keep just the first grove. Change the gold tree independently in the same render pass.
    for (const tree of all.slice(16)) scene.remove(tree);
    const gold = pine(32, true);
    gold.scale.setScalar(1.65);
    scene.add(gold);
    const paths = { pine: ["pine.glb"], "pine.lod1": ["medium.glb"], "pine.lod2": ["low.glb"] };
    const levels = { "medium.glb": pine(12, true), "low.glb": pine(4, true) };
    const lod = await autoLod(paths, "pine", gold, path => levels[path], { distances: [20, 32] });
    const sphere = new THREE.Box3().setFromObject(gold).getBoundingSphere(new THREE.Sphere());
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    function walk(batched, reference) {
        return [16, 25, 40, 25, 16].map((distance, i) => {
            camera.position.set(0, 0.45, 1).normalize().multiplyScalar(distance).add(sphere.center);
            camera.lookAt(sphere.center);
            camera.updateMatrixWorld();
            const level = lod.update(camera, sphere);
            if (level !== [0, 1, 2, 1, 0][i]) throw new Error("Unexpected LOD at " + distance);
            const frame = render(scene, camera);
            check(frame, batched ? 2 : 17, 960 + [320, 120, 40][level], reference?.[i]);
            return { distance, level, ...frame };
        });
    }
    const unbatched = walk(false);
    const grove = instanceCopies(THREE, scene, areas[0]);
    const batched = walk(true, unbatched);
    grove.remove();
    lod.remove();
    return { rows, unbatched, batched };
}
