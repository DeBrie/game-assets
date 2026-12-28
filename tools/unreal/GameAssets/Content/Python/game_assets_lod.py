"""Opt-in editor setup for the optional GameAssetsLOD runtime component."""
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import game_assets_held


def levels(root, entry):
    """Only the slot's own generated, unchanged GLBs. Never scan for nearby files."""
    if entry.get("kind") != "model" or "lod" not in entry:
        return []
    files = entry["files"]
    records = [entry["lod"], *entry.get("additional_lods", [])]
    first = records[0]["path"]
    base = first.removesuffix(".lod1.glb")
    original = base + ".glb"
    paths = [original, *(record["path"] for record in records)]
    if paths[1:] != [f"{base}.lod{i}.glb" for i in range(1, len(paths))]:
        return []
    if set(files) - set(paths[1:]) - {entry.get("atlas", {}).get("path")} != {original}:
        return []
    for path in paths:
        file = root / path
        if (Path(path).is_absolute() or not file.resolve().is_relative_to(root) or file.is_symlink()
                or not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest() != files.get(path)):
            return []
    return paths


def thresholds(count, coverage, distances_cm, hysteresis):
    if not 0 <= hysteresis < 1:
        raise ValueError("Use hysteresis from 0 to less than 1.")
    if coverage is not None and distances_cm is not None:
        raise ValueError("Choose coverage or distances_cm.")
    values = distances_cm if distances_cm is not None else coverage
    if values is None:
        values = [0.25 / 2**i for i in range(count)]
    if (len(values) != count or any(not 0 < v < 1e30 for v in values)
            or any(a >= b if distances_cm is not None else a <= b for a, b in zip(values, values[1:]))):
        raise ValueError(f"Give {count} increasing distances in cm or decreasing screen sizes.")
    return list(values)


def nanite_enabled(mesh):
    return mesh.get_editor_property("nanite_settings").get_editor_property("enabled")


def build(unreal, source, paths, files, editor, source_hash, *, disable_nanite):
    """Finish and save a separate mesh before touching the level. Copies can be shared by actors."""
    library = unreal.EditorAssetLibrary
    # Interchange names unnamed material slots after the file. Match LOD 0 and
    # include that name in the key so a refresh skips copies built with .lodN names.
    filename = paths[0].name
    signature = hashlib.sha256((source.get_path_name() + source_hash + filename + "".join(files[p] for p in paths)).encode()).hexdigest()
    package = f"/Game/GameAssetsLOD/{source.get_name()}_{signature[:16]}"
    if library.does_asset_exist(package):
        existing = library.load_asset(package)
        if (isinstance(existing, type(source)) and library.get_metadata_tag(existing, "GameAssetsLevels") == signature
                and editor.get_lod_count(existing) == len(paths)):
            if nanite_enabled(existing):
                raise ValueError(f"Nanite is enabled on the shared mesh {package}. Kept its settings.")
            return existing
        raise ValueError(f"{package} is occupied. No files replaced.")
    mesh = library.duplicate_loaded_asset(source, package)
    if not mesh:
        raise ValueError("Unreal could not duplicate the original mesh.")
    try:
        if disable_nanite:
            settings = editor.get_nanite_settings(mesh)
            settings.set_editor_property("enabled", False)
            editor.set_nanite_settings(mesh, settings, apply_changes=True)
            if nanite_enabled(mesh):
                raise ValueError("Could not disable Nanite on the generated mesh.")
        with TemporaryDirectory(prefix="game-assets-lod-") as folder:
            target = Path(folder) / filename  # import_level finishes before we write the next level
            for index, file in enumerate(paths[1:], 1):
                # Apply the same bone and attachment corrections as the main import.
                data = file.read_bytes()
                if hashlib.sha256(data).hexdigest() != files[file]:
                    raise ValueError(f"{file.name} changed during import.")
                target.write_bytes(game_assets_held.held(data))
                if (not unreal.GameAssetsLODComponent.import_level(mesh, index, str(target))
                        or editor.get_lod_count(mesh) != index + 1):
                    raise ValueError(f"Unreal could not import {file.name}. See the Output Log.")
        if nanite_enabled(mesh):
            raise ValueError("Unreal enabled Nanite while importing the generated levels.")
        library.set_metadata_tag(mesh, "GameAssetsLevels", signature)
        library.set_metadata_tag(mesh, "GameAssetsSource", source_hash)
        if not library.save_loaded_asset(mesh, only_if_is_dirty=False):
            raise ValueError(f"Could not save {package}.")
        return mesh
    except Exception:
        library.delete_loaded_asset(mesh)
        raise


def selected():
    import unreal
    import game_assets_agent as agent

    if not hasattr(unreal, "GameAssetsLODComponent"):
        raise ValueError("Build and enable the optional GameAssetsLOD plugin first.")
    if unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).is_in_play_in_editor():
        raise ValueError("Stop Play first.")
    actors = agent.actors().get_selected_level_actors()
    if len(actors) != 1 or not agent.ours(actors[0]) or not isinstance(actors[0], (unreal.StaticMeshActor, unreal.SkeletalMeshActor)):
        raise ValueError("Select one model placed by Game Assets.")
    actor = actors[0]
    return actor, actor.get_component_by_class(unreal.GameAssetsLODComponent)


def inspect():
    actor, control = selected()
    if not control:
        return f"{actor.get_actor_label()} has no generated LOD setup."
    get = control.get_editor_property
    return {"mesh": get("generated") and get("generated").get_path_name(),
            "original": get("original") and get("original").get_path_name(),
            "distances_cm" if get("use_distance") else "coverage": list(get("thresholds")), "hysteresis": get("hysteresis")}


def apply(actor, source, mesh, limits, distance, margin):
    import unreal
    import game_assets_agent as agent

    with agent.step("configure model detail"):
        if not unreal.GameAssetsLODComponent.configure_actor(actor, source, mesh, limits, distance, margin):
            raise ValueError("The mesh, rig or forced LOD changed. Left the actor alone.")
    return inspect()


def remove():
    actor, control = selected()
    if control:
        return apply(actor, control.get_editor_property("original"), None, [], False, 0)
    return inspect()


def configure(*, coverage=None, distances_cm=None, hysteresis=0.1, disable_nanite_on_copy=False):
    """Apply asset_lod levels. For static props, disable_nanite_on_copy affects only the new mesh."""
    import unreal
    import game_assets_agent as agent

    actor, control = selected()
    slot = agent.slot_of(actor)
    record, imports = agent.records()
    root = record.resolve().parent
    entry = json.loads((root / "game-assets.json").read_text(encoding="utf-8"))["assets"].get(slot, {})
    paths = levels(root, entry)
    if not paths:
        return remove() if control else "No complete, unchanged set of levels. Kept the original."
    limits = thresholds(len(paths) - 1, coverage, distances_cm, hysteresis)
    still = isinstance(actor, unreal.StaticMeshActor)
    bound = actor.static_mesh_component.get_editor_property("static_mesh") if still else actor.skeletal_mesh_component.get_skeletal_mesh_asset()
    source = control.get_editor_property("original") if control else bound
    if control and (control.get_editor_property("generated") or source) != bound:
        raise ValueError("Kept the manually assigned mesh.")
    folder = agent.home({"root": root, "slot": slot, "files": paths})
    known = imports.get(folder, {})
    if (not source or known.get("main") != source.get_path_name().partition(".")[0]
            or known.get("from") != hashlib.sha256(entry["files"][paths[0]].encode()).hexdigest()):
        raise ValueError("The placed model has changed. Add it again before configuring LODs.")
    agent.untouched(folder, known["files"])
    nanite = nanite_enabled(source)
    if nanite and not (still and disable_nanite_on_copy is True):
        hint = " To use generated levels on a copy, run lod.configure(disable_nanite_on_copy=True)." if still else ""
        raise ValueError("Nanite is enabled and already manages detail for this mesh." + hint)
    editor = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem if still else unreal.SkeletalMeshEditorSubsystem)
    automatic = str(source.get_editor_property("lod_group")) not in ("None", "") if still else source.get_editor_property("lod_settings")
    if automatic or editor.get_lod_count(source) != 1:
        raise ValueError("Kept the model's existing LODs or LOD group.")
    if actor.root_component.get_editor_property("forced_lod_model"):
        raise ValueError("Kept the manually forced LOD.")
    if len(paths) > 8:
        raise ValueError("Generate at most seven lighter levels for Unreal.")
    hashes = {root / path: entry["files"][path] for path in paths}
    mesh = build(unreal, source, list(hashes), hashes, editor, known["files"][known["main"]], disable_nanite=nanite)
    return apply(actor, source, mesh, limits, distances_cm is not None, hysteresis)
