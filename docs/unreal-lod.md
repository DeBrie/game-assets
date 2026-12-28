# Switch model detail in Unreal

The optional [GameAssetsLOD](../tools/unreal/GameAssetsLOD) plugin adds a runtime component for
static and skeletal mesh actors. The regular Game Assets editor add-on still works on its own.

1. Install the [editor add-on](../README.md#set-up) from the same revision. For a source checkout,
   copy both `tools/unreal/GameAssets` and `tools/unreal/GameAssetsLOD` into your game's `Plugins`.
   Build the project's Editor target with the Unreal C++ toolchain and enable both plugins.
   Include GameAssetsLOD in game builds. The standard editor zip only contains the editor add-on.
2. Place a GLB, generate copies with `asset_lod(project=..., slot="knight", ratios=[0.6, 0.25])`
   and add the model to the open level with `scene_add`. Wait for the import to finish.
3. Select just that actor. With Play stopped, switch the Output Log console to Python and run
   `import game_assets_lod as lod`, then `print(lod.configure())`. Save the level.
   Check the imported levels in the generated mesh's editor and try Play in Editor.

## Static props imported with Nanite

The add-on can import static props with Nanite already enabled. If you want Nanite to manage
detail, skip step 3. To use the generated levels on the selected prop, leave the imported mesh
untouched and run this in step 3 instead.

```python
import game_assets_lod as lod
print(lod.configure(disable_nanite_on_copy=True))
```

The editor turns off Nanite only on a new copy before importing the lighter levels. The original
and other actors using it keep Nanite. Pass the same option when refreshing or adjusting thresholds.
`lod.remove()` restores the original mesh. This option is for static props only.

Turning off Nanite by hand on the original counts as an edit. Setup protects that edit and
refuses to proceed, even with the option. Use an unchanged import.

## Adjust or remove

- `print(lod.inspect())` shows the original mesh, generated mesh, thresholds and hysteresis.
- `lod.configure()` uses the projected diameter of the bounding sphere. It switches at
  25%, 12.5%, 6.25% and so on. For two copies, try `lod.configure(coverage=[0.3, 0.1])`.
- `lod.configure(distances_cm=[1000, 2000], hysteresis=0.1)` chooses distances from the camera to
  the centre of the model. The first switch happens at 11 metres going out and 9 metres coming back.
  Give one distance per copy. The margin defaults to 10% in either mode.
- Run configure again after regenerating the GLBs. Existing instances keep their last imported
  levels until refreshed. If a level is missing or its hash changed, refreshing restores the original.
- If a lighter level lost its material with an earlier version, run `lod.configure()` again with
  your usual thresholds. Unreal uses the filename to identify unnamed glTF materials. The importer
  now uses the original GLB name for every level and leaves the source files untouched.
- `lod.remove()` restores the mesh and removes the component. Undo works on the actor.
  Saved meshes under `/Game/GameAssetsLOD` can be shared across actors and remain available for Undo.
  Commit those assets with the level. Delete unused ones through the Content Browser after checking references.

## What changes

The editor checks the slot in `game-assets.json` and its import in `game-assets-unreal.json`.
It leaves manual LODs, forced levels, LOD groups and the original's Nanite settings alone. Interchange appends up to seven
generated GLBs as native levels on a duplicate of the original mesh. The component is attached only
after the import succeeds. A failed import keeps the previous setup. The original GLBs, mesh,
skeleton, materials, credits and physics assets stay in place.

During play a component checks local player cameras and requests the most detailed level any one
needs. It sets the native forced LOD only when the choice changes. It never exchanges actors, mesh
assets or animation instances at a boundary. This costs a tick per configured actor. Scene capture
cameras do not participate. If gameplay overrides the forced level, the component stops interfering.

## Check both directions

For a Nanite prop, place two instances of the same mesh and configure just one as above.
Use `lod.inspect()` to find the original and generated meshes. In the Static Mesh Editor, check
that Nanite is on for the original and off for the copy. The second instance should still use
the original. After the play test, stop Play and run `lod.remove()` on the first instance.
Both should now use the same original mesh.

Use a test level with one configured static prop and one configured character playing a looping clip.
Set the same distance thresholds for both, and start Play with the player camera close to both.
In the Python console, run the following with the checkout's absolute path.

```python
import runpy
runpy.run_path("/path/to/game-assets/tests/unreal/check_play.py")
```

Move the camera away past the last threshold and back within 90 seconds. The check logs the native
level requests, verifies that both root components and the animation instance stay in place and
expects both sequences to start and end at 0. Check the visible detail, animation and collision
in the viewport too. The offline tests exercise manifest checks, import failures, refresh, removal
and the C++ boundary calculation without launching Unreal.
