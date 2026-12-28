// Optional Three.js helper. Each module works on its own, but both respect the same owner.
const owner = Symbol.for("game-assets.meshOwner");

function unsupported(THREE, node) {
    if (node[owner]) return "Already managed by " + node[owner];
    if (node.isLOD || node.isBone || node.isSkinnedMesh || node.animations?.length || node.morphTargetInfluences)
        return "LOD, animation, skin or morph targets";
    if (!node.visible || !node.matrixWorldAutoUpdate) return "Hidden or manually positioned in world space";
    if (node.isGroup && node.renderOrder !== 0) return "Custom group order";
    if (!node.isMesh) {
        if (!node.isGroup && node.type !== "Object3D") return "Non-mesh content";
        return;
    }
    if (node.isInstancedMesh || node.isBatchedMesh || node.geometry.isInstancedBufferGeometry)
        return "Already instanced or batched";
    const material = node.material;
    if (Array.isArray(material) || material.transparent || material.transmission || material.isShaderMaterial)
        return "Multiple, transparent, transmissive or shader materials";
    // Three.js transforms these sampled normals with the batch's normal matrix alone.
    if (material.normalMap && material.normalMapType === THREE.ObjectSpaceNormalMap)
        return "Object-space normal map";
    if (node.customDepthMaterial || node.customDistanceMaterial ||
        material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
        material.onBeforeRender !== THREE.Material.prototype.onBeforeRender ||
        ["onBeforeRender", "onAfterRender", "onBeforeShadow", "onAfterShadow"].some(
            key => node[key] !== THREE.Mesh.prototype[key]))
        return "Custom rendering";
}

// Instance normals need perpendicular axes. A rotation under non-uniform scale can introduce shear.
function supportedMatrix(THREE, matrix) {
    const determinant = matrix.determinant();
    if (!Number.isFinite(determinant) || determinant <= 0) return false;
    const [x, y, z] = [0, 1, 2].map(i => new THREE.Vector3().setFromMatrixColumn(matrix, i).normalize());
    return Math.max(Math.abs(x.dot(y)), Math.abs(y.dot(z)), Math.abs(z.dot(x))) < 1e-6;
}

function collect(THREE, node, parentMatrix, parts) {
    const reason = unsupported(THREE, node);
    if (reason) return reason;
    // Work relative to the common parent, including nested groups and hand-set local matrices.
    const matrix = node.matrix.clone();
    if (node.matrixAutoUpdate) matrix.compose(node.position, node.quaternion, node.scale);
    if (parentMatrix) matrix.premultiply(parentMatrix);
    if (node.isMesh) {
        if (!supportedMatrix(THREE, matrix)) return "Mirrored, singular or sheared transform";
        parts.push({ mesh: node, matrix });
    }
    for (const child of node.children) {
        const error = collect(THREE, child, matrix, parts);
        if (error) return error;
    }
}

const flags = ["castShadow", "receiveShadow", "frustumCulled", "renderOrder"];

function signature({ mesh }) {
    return [mesh.geometry.id, mesh.material.id, mesh.layers.mask, ...flags.map(key => mesh[key])];
}

// Pass siblings cloned from the same static model. GLTFLoader puts clips on the result, outside scene.
export function instanceCopies(THREE, parent, copies, { animations = [] } = {}) {
    const groups = new Map(), skipped = [], batches = [], originals = [];
    for (let node = parent; node; node = node.parent) {
        if (node.isLOD || node[owner]) throw new Error("Parent already uses LODs or instancing.");
        if (node.isGroup && node.renderOrder !== 0) throw new Error("Custom group order on parent.");
    }

    for (const root of new Set(copies)) {
        const parts = [];
        const reason = root.parent !== parent ? "Not a direct child" :
            animations.length ? "Animated model" : collect(THREE, root, null, parts);
        if (reason || !parts.length) {
            skipped.push({ root, reason: reason || "No meshes" });
            continue;
        }
        const key = JSON.stringify(parts.map(signature));
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ root, parts });
    }

    function remove() {
        for (const batch of batches) {
            batch.removeFromParent();
            batch.dispose(); // Geometry and materials still belong to the game.
        }
        for (const { root, meshes } of originals) {
            root.visible = true;
            for (const mesh of meshes) delete mesh[owner];
        }
        batches.length = originals.length = 0;
    }

    try {
        for (const group of groups.values()) {
            if (group.length < 2) {
                skipped.push({ root: group[0].root, reason: "No matching copy" });
                continue;
            }
            for (const [i, { mesh }] of group[0].parts.entries()) {
                const batch = new THREE.InstancedMesh(mesh.geometry, mesh.material, group.length);
                batches.push(batch);
                for (const key of flags) batch[key] = mesh[key];
                batch.layers.mask = mesh.layers.mask;
                group.forEach(({ parts }, j) => batch.setMatrixAt(j, parts[i].matrix));
                batch.instanceMatrix.needsUpdate = true;
                parent.add(batch);
            }
            for (const { root, parts } of group) {
                // Keep references for removal, without retaining a second set of matrices.
                const meshes = parts.map(part => part.mesh);
                originals.push({ root, meshes });
                root.visible = false;
                for (const mesh of meshes) mesh[owner] = "instancing";
            }
        }
    } catch (error) {
        remove();
        throw error;
    }
    return { batches, skipped, remove };
}
