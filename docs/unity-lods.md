# Switch model detail in Unity

1. Place a GLB in a Unity project and add it to the scene. Make its lighter copies with
   `asset_lod(project=..., slot="knight", ratios=[0.6, 0.25])` or [generate them at placement](../README.md#optional-lower-detail-models).
2. After Unity imports the files, select the original prefab instance's root in the Hierarchy.
   Choose **Tools > Game Assets > Configure or refresh LODs** and save the scene.
3. Inspect **LOD Group** on that instance. Move the Scene camera away and back. Drag the
   dividers to change the screen-height thresholds. Test animated models during a clip too.

The original is LOD 0. By default Unity switches at 40% of screen height, then 20%, 10% and so on.
A larger instance keeps its detail farther away. The last level stays visible. The group uses
[Unity's Cross Fade](https://docs.unity3d.com/2022.3/Documentation/Manual/class-LODGroup.html)
over 15% of each transition range. A shader must support LOD cross-fading for this to blend.
With a shader that switches abruptly, try the distance option below.

For a **single-camera game**, set **Generated Lods > Distances** in the Inspector to one
increasing distance in metres per lighter level. For example, `[30, 60]` switches at 30 m and
60 m going out and below 54 m and 27 m coming back. That gap prevents flicker near a boundary.
In Play mode the camera tagged MainCamera sets the level for all views. Leave the array empty
for Unity's per-camera screen heights. Invalid lists and a missing Main Camera also use screen heights.

## Refresh or remove

Run **Configure or refresh LODs** again after replacing art or regenerating copies. It keeps
existing screen-height thresholds, fade mode, animation and transition widths. It keeps distance
overrides if the number of copies is unchanged.
**Tools > Game Assets > Remove generated LODs** returns the model to full detail. Either action
is one Undo step. The GLBs, their import settings and the credits stay as they were.

The add-on reads the selected slot's `lod` and `additional_lods` entries in `game-assets.json`.
It uses up to seven imported lighter levels. It skips missing or incompatible copies and leaves
just the original if none work. If a referenced mesh disappears before play, the group uses
the original until you refresh. Existing LOD Groups on the model, its parents or its children
block setup. On Unity 6.2 and newer the add-on also checks for LODs built into a mesh.

Each new renderer sits under the original part, so it follows the same transform. Skins use the
same bones, bind poses and animation player. The add-on copies renderer settings at setup.
It creates no second model hierarchy, scripts from the lighter prefab, colliders or rigid bodies.
Keep gameplay components on the original. Refresh replaces the generated renderers.

## Reproduce the test

Set `GAME_ASSETS_UNITY` to a licensed Unity editor executable and put `gltf-transform` on PATH.
Run `uv run pytest -k unity_native_lod_group` with graphics available. Unity's Package Manager
may download dependencies on first use. The test makes a temporary project, places static and
animated grids, generates two real simplifications of each, and imports them through glTFast.
It colours the three renderers red, green and blue and checks the camera's centre pixel as it
moves out and back. It also checks the animated pose, distance hysteresis, missing-mesh fallback,
Undo and Redo, refresh, removal and protection of a manual group.
