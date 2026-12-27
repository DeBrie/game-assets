# Animated LOD evidence for [game-assets #231](https://github.com/Rare-Works/game-assets/issues/231)

The [tested commit](https://github.com/DeBrie/game-assets/commit/3c7391df29932c3d609790bb340c78da45648ce7) uses glTF Transform 4.5.1 in this experiment, with an error limit of 0.015 for skins or animation clips and 0.01 for static meshes. Targets were 50% and 20% of the original triangles. [Download the interactive comparison](./compare.html?raw=1) and open it locally to inspect 572 renders, including the original models. It needs no server or network.

![Original, PR export and Blender Decimate at a 50% target](comparison.png)

## What changed at the 50% target

| Model | Original triangles | PR triangles | Original bytes | PR bytes | Clips preserved | Lowest silhouette overlap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Knight | 6,952 | 4,406 | 3,659,532 | 3,555,196 | 76/76 | 99.34% |
| Skeleton Mage | 4,588 | 2,956 | 4,761,048 | 4,692,880 | 95/95 | 99.12% |
| Chest | 728 | 655 | 81,412 | 77,504 | static | 100% |
| Decorated barrel | 1,047 | 1,013 | 73,628 | 72,384 | static | 99.93% |

Both characters retained all 41 joints, inverse bind matrices, nodes, channel targets, interpolation, keyframe times and values, materials and image bytes. Surviving vertices matched a complete source row in the same primitive, including UVs, joints and weights. Every saved copy passed Khronos glTF Validator 2.0.0-dev.3.10 with zero errors. The Knight retained six NODE_SKINNED_MESH_NON_ROOT warnings and the Mage eight. The static controls had none.

## Why 0.015

![Cheek guard, rear helmet and hat band at four error limits](thresholds.png)

At a 50% target, the two characters kept 8,719 triangles at 0.01 and 7,362 at 0.015. At 0.02 the Knight’s cheek guard exposed a spot of skin. At 0.03 we also saw the head through the rear helmet and the skull through the hat. At 0.015 the sampled views showed no such gaps. This small sample cannot establish visual quality for every rig or every pose.

## How to check the results

1. Run the offline suite with glTF Transform on PATH using `uv run pytest -n 6`. The four new CLI argument tests also run without the CLI. They cover static, skin only, node animation only and combined inputs. The [test log](checks.txt) includes final project and validator checks.
2. Place the native GLBs listed below as separate slots in a web project. Run `asset_lod` at `ratio=0.5` and `ratio=0.2`, saving each output before regenerating. Compare with [verified exports and SHA-256 values](verified-exports.csv). Both ratios were tested against the original. The web paths resolved to the separate copies. Sources, licence checks and credits stayed unchanged and the project audit was clean.
3. For the [error-limit experiment](thresholds.csv), the harness varied only the CLI error argument before the normal geometry and rig checks. It ran five settings on six full GLBs at both ratios. All eight final exports were byte-identical to their respective test files. The guard saved no triangles and the fox had an invalid skeleton root. Neither received a copy.
4. Blender 5.2.2 reopened the files. The [frame measurements](frames.csv) cover 440 full renders. Two viewpoints share fixed cameras per model across variants. Each character uses Idle, Running_A and 1H_Melee_Attack_Chop at 10%, 45% and 80% of clip duration, with poses reset between samples. Each prop has two stills. The viewer adds 132 close-ups from six angles at 45% of Idle. Overlap is silhouette intersection divided by union at a 50% alpha cutoff. RGB difference is mean absolute channel error over the combined foreground. Measurements use the original 512 × 512 PNGs. The viewer uses compressed WebP previews.

## Blender and FBX

The [earlier comparison](initial-experiment.csv) used the same three-clip inputs for both simplifiers on each character. Blender applied Collapse Decimate before the armature and exported NLA tracks. The glTF Transform comparison used 0.01. The rows labelled asset_lod in that CSV also use the earlier 0.01 setting. For the final settings, use [verified exports](verified-exports.csv).

Decimate got closer to the target but opened visible gaps and changed bind and animation data. The Knight’s running clip went from 122 to 123 channels and from 0.800 to 0.833 seconds. The first figure compares the matching poses from those Decimate exports with the final full-clip GLBs. It shows geometry, while the initial CSV provides the comparison on identical inputs.

The existing Blender FBX conversion produced valid GLBs from the Knight and Chest, retaining the Knight’s 76 clips. Neither conversion contained an image, even with the Knight’s four PNG sidecars supplied. Both native GLBs contained an image. An FBX slot stays untouched. Place and inspect a GLB in a separate slot before loading its .lod1.glb path.

## Model credits

These CC0-1.0 models came from the project catalogue. The renders show the originals and simplified derivatives.

- Kay Lousberg · [Knight](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0), [Skeleton Mage](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0), [chest and decorated barrel](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0)
- Quaternius · [KnightCharacter](https://quaternius.com/packs/knightcharacter.html) and [Fox](https://quaternius.com/packs/ultimateanimatedanimals.html)
