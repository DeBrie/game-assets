# Switch between model details in Godot

Godot usually generates its own LODs on import. Keep those if they work for your game.
To use the separate GLBs from [`asset_lod`](../README.md#optional-lower-detail-models) instead,
install the [Godot add-on](../README.md#set-up) and follow these steps.

1. Make lower-detail copies, for example with `asset_lod(project=..., slot="knight", ratios=[0.5, 0.25])`.
2. Select the original and its copies in the FileSystem dock. In **Import → Meshes**, turn off
   **Generate LODs** and reimport. This import setting affects every instance of those files.
3. In the Scene tree, select the original GLB instance. In **Game Assets**, click **Set up LODs for selection**.
   The dock reads the copy paths from `game-assets.json` and adds a **GameAssetsLOD** child to this instance.
   Save the scene and run the game. The editor keeps showing the original.

## Adjust the switch

Select **GameAssetsLOD** to inspect **Levels**, **Distances** and **Hysteresis**.
By default the first switch happens at four times the model's longest dimension in world space at startup,
then twice as far for each further level. For a two-metre model the first two distances are 8 and 16 metres.
That corresponds to about 18% and 9% of the screen height for a vertical model with a 70° field of view.

For fixed distances, enter one positive, increasing value in metres per level. Clear **Distances** to return to automatic sizing.
Godot uses a margin on either side of each boundary. With a distance of 10 and the default hysteresis of 0.05, move
past 10.5 metres to see the simpler mesh, then closer than 9.5 metres to see the detailed one again.

Run the action again on the original instance after regenerating levels. It refreshes the list and keeps distance
overrides, so adjust their count if the number of copies changed. Undo works for setup and updates.
Delete **GameAssetsLOD** to remove switching. The original, its copies and the license records stay in place.

## What runs in the game

The add-on loads the copies at startup and uses Godot's [visibility ranges](https://docs.godotengine.org/en/stable/tutorials/3d/visibility_ranges.html)
on mesh instances. Godot measures distance to each mesh centre, so different parts of a large model can switch at slightly different times. Each mesh follows its original part and uses the same skeleton and skin. Only the original model runs animations,
gameplay and collision. No script polls the camera. The trade-off is that all levels occupy memory.

Existing visibility ranges, visibility parents, custom LOD bias and native mesh LODs take precedence.
The mesh paths, surface counts and skin bindings must match. If a level is unavailable or incompatible, or the distances
are invalid, the game keeps the original and prints a warning. Levels are stored by path to allow this fallback.
For exports limited to selected scenes, explicitly include the lower-detail GLBs or export all resources.

## Check the switches

From a checkout, run the following with a display and Godot 4.2 or newer. It uses a temporary project.
The camera crosses both boundaries in both directions and pauses inside the margins.
The test checks the rendered colour for both a static triangle and one animated by a skeleton.

```sh
project=$(mktemp -d)
cp -R tools/godot/addons "$project/"
cp tests/godot/project.godot tests/godot/switch.gd "$project/"
godot --path "$project" --resolution 200x200 --script switch.gd
```

Both runs should print `[0, 0, 1, 1, 2, 2, 1, 0]`. The headless editor tests also check setup, missing levels,
manual ranges, thresholds, and that there is still only one animation player and one physics body.
