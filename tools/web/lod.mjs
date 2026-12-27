// Optional Three.js helper. Keep one live scene, swapping only its render geometry.
const owner = Symbol.for("game-assets.meshOwner");

function parts(root) {
    const meshes = [];
    root.traverse(node => {
        if (node.isInstancedMesh || node[owner] === "instancing") throw new Error("This model already uses instancing.");
        if (node.isLOD || node[owner]) throw new Error("This model already uses LODs.");
        if (node.isMesh) meshes.push(node);
    });
    return meshes;
}

function compatible(original, copy) {
    if (original.name !== copy.name || !!original.isSkinnedMesh !== !!copy.isSkinnedMesh) return false;
    for (const [key, attr] of Object.entries(original.geometry.attributes)) {
        if (copy.geometry.attributes[key]?.itemSize !== attr.itemSize) return false;
    }
    if (!original.isSkinnedMesh) return true;
    const a = original.skeleton, b = copy.skeleton;
    return a.bones.length === b.bones.length && a.bones.every((bone, i) =>
        bone.name === b.bones[i].name && a.boneInverses[i].equals(b.boneInverses[i]));
}

function listed(paths, slot) {
    const base = paths?.[slot];
    if (!Array.isArray(base) || base.length !== 1 || typeof base[0] !== "string" || !base[0].endsWith(".glb")) return [];
    const levels = [];
    const prefix = slot + ".lod";
    for (const [key, files] of Object.entries(paths)) {
        if (!key.startsWith(prefix) || !Array.isArray(files) || files.length !== 1) continue;
        const level = Number(key.slice(prefix.length));
        if (Number.isSafeInteger(level) && level > 0 && key === prefix + level &&
            typeof files[0] === "string" && files[0].endsWith(".glb"))
            levels.push({ level, path: files[0] });
    }
    return levels.sort((a, b) => a.level - b.level);
}

function thresholds(levels, { coverage, distances, hysteresis = 0.1 }) {
    if (coverage !== undefined && distances !== undefined) throw new Error("Choose coverage or distances.");
    if (!Number.isFinite(hysteresis) || hysteresis < 0 || hysteresis >= 1)
        throw new RangeError("Use hysteresis from 0 to less than 1.");
    const byDistance = distances !== undefined;
    const values = byDistance ? distances : coverage;
    if (values !== undefined) {
        if (!Array.isArray(values) || levels.some(({ level }) => level > values.length))
            throw new RangeError("Give each listed level a threshold.");
        for (const [i, v] of values.entries()) {
            if (!Number.isFinite(v) || v <= 0 || (i && (byDistance ? v <= values[i - 1] : v >= values[i - 1])))
                throw new RangeError("Use positive thresholds in descending coverage or increasing distance.");
        }
    }
    const limits = levels.map(({ level }) => values === undefined ? 0.25 / 2 ** (level - 1) : values[level - 1]);
    return { byDistance, limits, hysteresis };
}

// paths is the parsed asset-paths.json. load(path) returns a detached GLTFLoader scene.
export async function autoLod(paths, slot, root, load, options = {}) {
    for (let parent = root.parent; parent; parent = parent.parent)
        if (parent.isLOD) throw new Error("This model already belongs to an LOD.");
    const meshes = parts(root);
    const original = meshes.map(mesh => mesh.geometry);
    const center = root.position.clone();
    const levels = meshes.length ? listed(paths, slot) : [];
    let settings = thresholds(levels, options);
    for (const mesh of meshes) mesh[owner] = "autoLod";
    await Promise.all(levels.map(async entry => {
        try {
            const copy = parts(await load(entry.path));
            if (copy.length !== meshes.length || !meshes.every((mesh, i) => compatible(mesh, copy[i])))
                throw new Error("Mesh parts or rig do not match.");
            entry.geometry = copy.map(mesh => mesh.geometry);
        } catch (error) {
            entry.error = String(error);
        }
    }));

    let current = 0, removed = false;
    function geometries(index) {
        return index ? levels[index - 1].geometry : original;
    }

    function remove() {
        if (removed) return;
        const active = geometries(current);
        meshes.forEach((mesh, i) => {
            if (mesh.geometry === active[i]) mesh.geometry = original[i];
            delete mesh[owner];
        });
        levels.forEach(entry => delete entry.geometry);
        current = 0;
        removed = true;
    }

    function show(index) {
        if (current === index || removed) return;
        const active = geometries(current);
        // If another system has taken over a mesh, leave its replacement alone.
        if (meshes.some((mesh, i) => mesh.geometry !== active[i])) return remove();
        const geometry = geometries(index);
        meshes.forEach((mesh, i) => mesh.geometry = geometry[i]);
        current = index;
    }

    return {
        // Use the original's world-space bounding sphere even at a lower level.
        update(camera, sphere) {
            if (removed || !levels.length) return 0;
            const { byDistance, limits, hysteresis } = settings;
            center.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse);
            const depth = camera.isOrthographicCamera ? 1 : Math.max(0, -center.z);
            const value = byDistance ? center.length() : sphere.radius * camera.projectionMatrix.elements[5] / depth;
            let next = 0;
            for (let i = 0; i < levels.length; i++) {
                // A boundary already crossed has a different return point.
                const margin = i < current ? -hysteresis : hysteresis;
                if (byDistance ? value < limits[i] * (1 + margin) : value > limits[i] * (1 - margin)) break;
                if (levels[i].geometry) next = i + 1;
            }
            show(next);
            return current ? levels[current - 1].level : 0;
        },
        inspect() {
            return {
                current: current ? levels[current - 1].level : 0, removed,
                mode: settings.byDistance ? "distances" : "coverage", hysteresis: settings.hysteresis,
                levels: levels.map(({ level, path, error }, i) => ({ level, path, error, threshold: settings.limits[i] })),
            };
        },
        configure(options) {
            settings = thresholds(levels, options);
            show(0);
        },
        remove,
    };
}
