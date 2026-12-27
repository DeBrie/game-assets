"""Exercise the browser module against a style option's real path list."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from game_assets import project


def test_web_lod(tmp_path):
    if not (node := shutil.which("node")):
        pytest.skip("Node.js is needed to run the browser module")
    paths = {}
    for slot in ("chest", "knight"):
        files = [f"assets/options/blue/models/{slot}{suffix}.glb" for suffix in ("", ".lod1", ".lod2")]
        paths[f"blue/{slot}"] = {"files": files, "lod": {"path": files[1]}, "additional_lods": [{"path": files[2]}]}
    data = {"style": {"engine": "web", "asset_dir": "assets"}, "options": {"blue": {}}, "assets": paths}
    manifest = tmp_path / "asset-paths.json"
    manifest.write_text(json.dumps(project._paths(data)["assets/options/blue/asset-paths.json"]), encoding="utf-8")
    subprocess.run([node, Path(__file__).with_name("web_lod.mjs"), manifest], check=True)
