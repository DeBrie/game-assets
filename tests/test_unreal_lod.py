"""Exercise the editor adapter without an Unreal installation, plus the runtime's C++ decision."""
import hashlib
import importlib
import json
import shutil
import subprocess
import sys
from contextlib import nullcontext
from copy import deepcopy
from functools import partial
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools/unreal"


def test_unreal_level_boundaries(tmp_path):
    if not (compiler := shutil.which("c++")):
        pytest.skip("Needs a C++ compiler")
    exe = tmp_path / "levels.exe"
    subprocess.run([compiler, "-std=c++17", "-I", str(TOOLS / "GameAssetsLOD/Source/GameAssetsLOD"),
                    str(ROOT / "tests/unreal/levels.cpp"), "-o", str(exe)], check=True)
    subprocess.run([str(exe)], check=True)


@pytest.fixture
def lod(monkeypatch):
    monkeypatch.syspath_prepend(str(TOOLS / "GameAssets/Content/Python"))
    return importlib.import_module("game_assets_lod")


def test_unreal_thresholds(lod):
    assert lod.thresholds(2, None, None, 0.1) == [0.25, 0.125]
    for params in [([0.1, 0.2], None, 0.1), (None, [1, 1], 0), (None, [10, float("nan")], 0),
                   (None, [1], 0), ([0.2, 0.1], [1, 2], 0), (None, None, 1)]:
        with pytest.raises(ValueError):
            lod.thresholds(2, *params)


@pytest.mark.parametrize("moving,nanite", [(False, False), (True, False), (False, True)])
def test_unreal_setup(lod, tmp_path, monkeypatch, moving, nanite):
    class Object:
        def __init__(self, **fields):
            self.__dict__.update(fields)

        def get_editor_property(self, key):
            return getattr(self, key)

        def set_editor_property(self, key, value):
            setattr(self, key, value)

        def get_path_name(self):
            return self.path

        def get_name(self):
            return "Hero"

    class Still(Object):
        pass

    class Moving(Object):
        pass

    files = {}
    for suffix in ["", ".lod1", ".lod2"]:
        name = f"hero{suffix}.glb"
        (tmp_path / name).write_bytes(name.encode())
        files[name] = hashlib.sha256(name.encode()).hexdigest()
    entry = {"files": files, "kind": "model", "lod": {"path": "hero.lod1.glb"}, "additional_lods": [{"path": "hero.lod2.glb"}]}
    (tmp_path / "game-assets.json").write_text(json.dumps({"assets": {"hero": entry}}))
    source = Object(path="/Game/Hero.Hero", count=1, lod_group="None", lod_settings=None, nanite_settings=Object(enabled=False))
    root = Object(forced_lod_model=0, static_mesh=source, get_skeletal_mesh_asset=lambda: root.static_mesh)
    actor = (Moving if moving else Still)(root_component=root, static_mesh_component=root, skeletal_mesh_component=root,
                                          control=None, get_component_by_class=lambda cls: actor.control, get_actor_label=lambda: "hero")
    known = {"main": "/Game/Hero", "from": hashlib.sha256(files["hero.glb"].encode()).hexdigest(), "files": {"/Game/Hero": "hash"}}
    agent = SimpleNamespace(ours=lambda a: True, slot_of=lambda a: "hero", home=lambda art: "folder", untouched=lambda *a: None,
                            step=lambda name: nullcontext(), actors=lambda: Object(get_selected_level_actors=lambda: [actor]),
                            records=lambda: (tmp_path / "game-assets-unreal.json", {"folder": known}))
    made = {}
    imports = []
    fail = True
    writes = []

    def set_nanite_settings(mesh, settings, apply_changes):
        assert mesh != source and mesh.count == 1 and apply_changes
        assert source.nanite_settings.enabled and not settings.enabled
        writes.append(mesh)
        mesh.nanite_settings = settings

    def append(mesh, index, filename):
        assert mesh != source and mesh.count == index
        assert not mesh.nanite_settings.enabled
        # Unreal derives unnamed material slots from the GLB filename.
        assert Path(filename).name == "hero.glb"
        imports.append(Path(filename).read_bytes())
        if fail and index == 2:
            return False
        mesh.count += 1
        return True

    def bind(owner, original, mesh, limits, distance, margin):
        assert owner == actor and original == source
        root.static_mesh = mesh or original
        owner.control = Object(generated=mesh, original=source, thresholds=limits, use_distance=distance, hysteresis=margin) if mesh else None
        return True

    def duplicate(original, package):
        assert package not in made
        mesh = made[package] = deepcopy(original)
        mesh.path = package
        return mesh

    library = Object(does_asset_exist=made.__contains__, load_asset=made.__getitem__, set_metadata_tag=setattr, get_metadata_tag=getattr,
                     duplicate_loaded_asset=duplicate,
                     delete_loaded_asset=lambda mesh: made.pop(mesh.path), save_loaded_asset=lambda *args, **kwargs: True)
    editor = Object(get_lod_count=lambda mesh: mesh.count, get_nanite_settings=lambda mesh: deepcopy(mesh.nanite_settings),
                    set_nanite_settings=set_nanite_settings)
    ue = Object(EditorAssetLibrary=library, StaticMeshActor=Still, SkeletalMeshActor=Moving,
                GameAssetsLODComponent=Object(import_level=append, configure_actor=bind),
                StaticMeshEditorSubsystem=editor if not moving else None, SkeletalMeshEditorSubsystem=editor if moving else None,
                LevelEditorSubsystem=Object(is_in_play_in_editor=lambda: False), get_editor_subsystem=lambda cls: cls)
    monkeypatch.setitem(sys.modules, "unreal", ue)
    monkeypatch.setitem(sys.modules, "game_assets_agent", agent)
    source.nanite_settings.enabled = True
    with pytest.raises(ValueError, match="Nanite.*already manages" if moving else "disable_nanite_on_copy=True"):
        lod.configure()
    if moving:
        with pytest.raises(ValueError, match="Nanite"):
            lod.configure(disable_nanite_on_copy=True)
    assert source.nanite_settings.enabled and actor.control is None
    source.nanite_settings.enabled = nanite
    configure = partial(lod.configure, disable_nanite_on_copy=True) if nanite else lod.configure
    if nanite:
        def edited(*args):
            raise ValueError("edited original")

        with monkeypatch.context() as patch:
            patch.setattr(agent, "untouched", edited)
            with pytest.raises(ValueError, match="edited original"):
                configure()
        with monkeypatch.context() as patch:
            patch.setattr(editor, "set_nanite_settings", lambda *args, **kwargs: None)
            with pytest.raises(ValueError, match="Nanite"):
                configure()
        assert not made and source.nanite_settings.enabled and root.static_mesh == source
    source.count = 2
    with pytest.raises(ValueError, match="existing LODs"):
        configure()
    source.count = 1
    assert not made and not imports
    with pytest.raises(ValueError, match="lod2"):
        configure()
    assert not made and not actor.control and root.static_mesh == source and source.nanite_settings.enabled == nanite
    fail = False
    # A refresh must bypass meshes cached before the material fix, even with unchanged GLBs.
    old_key = hashlib.sha256((source.path + "hash" + "".join(files.values())).encode()).hexdigest()
    old_path = f"/Game/GameAssetsLOD/Hero_{old_key[:16]}"
    made[old_path] = Object(path=old_path, count=3, GameAssetsLevels=old_key)
    assert configure()["coverage"] == [0.25, 0.125]
    assert actor.control.generated != made[old_path]
    assert configure(distances_cm=[1000, 2000])["distances_cm"] == [1000, 2000]
    assert len(writes) == (2 if nanite else 0)  # failed import and retry, never on cache hits
    if nanite:
        actor.control.generated.nanite_settings.enabled = True
        with pytest.raises(ValueError, match="Nanite"):
            configure()
        assert actor.control.generated.nanite_settings.enabled
        actor.control.generated.nanite_settings.enabled = False
    root.forced_lod_model = 1
    with pytest.raises(ValueError, match="forced"):
        configure()
    root.forced_lod_model = 0
    root.static_mesh = source
    with pytest.raises(ValueError, match="manually"):
        configure()
    root.static_mesh = actor.control.generated
    assert len(made) == 2 and source.count == 1
    assert imports == [b"hero.lod1.glb", b"hero.lod2.glb"] * 2
    lod.remove()
    assert actor.control is None and root.static_mesh == source and source.nanite_settings.enabled == nanite
    configure()
    (tmp_path / "hero.lod1.glb").write_bytes(b"edited")
    configure()
    assert actor.control is None
    (tmp_path / "hero.lod2.glb").unlink()
    assert not lod.levels(tmp_path, entry)
