# Multiple LOD levels from one GLB

[Issue #244](https://github.com/Rare-Works/game-assets/issues/244) · Local benchmark on four CC0 models by Kay Lousberg

Each request used glTF Transform on the original model at three target ratios. Blender rendered the files saved by the tool at a shared camera position and scale. The images show one pose. They do not measure motion quality or runtime performance.

~~~python
asset_lod(project=project, slot="knight", ratios=[0.75, 0.5, 0.25], compare=True)
~~~

The [feature commit](https://github.com/DeBrie/game-assets/commit/a8930ab76fc5212bd2277f94b3c9adc288c1ec84) passed all 768 offline tests with `pytest -q -n 6`. The [validation results and file hashes](checks.csv) cover the four originals and all eight saved copies. The run used glTF Transform 4.5.1 and Khronos glTF Validator 2.0.0-dev.3.10.

## Results

All eight generated GLBs passed Khronos validation with zero errors. The two characters retained their source warnings about skinned meshes below the root node. The two props had no warnings. Both characters kept their joint order, inverse bind matrices, animation channels, keyframe times and values. Original files, credits and embedded images stayed intact. The project audit was clean. A separate run from the working branch reproduced every GLB, the manifest, web paths and credits byte for byte.

The last step saved only 76 triangles on the knight and eight on the mage. Both still carry the full animation data. For these characters, start with the first two levels and check the game at its intended distances before adding a third. The two props each reached the same triangle count at all three targets, so only one copy was saved per prop.

## Knight

![Knight and saved levels](LOD-244-knight.png)

| File | Target | Triangles | Share retained | Bytes |
| --- | ---: | ---: | ---: | ---: |
| knight.glb | Original | 6,952 | 100% | 3,659,532 |
| knight.lod1.glb | 75% | 5,286 | 76.0% | 3,592,080 |
| knight.lod2.glb | 50% | 4,406 | 63.4% | 3,555,196 |
| knight.lod3.glb | 25% | 4,330 | 62.3% | 3,552,380 |

[Knight](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) · 41 joints · 76 clips

## Skeleton Mage

![Skeleton Mage and saved levels](LOD-244-mage.png)

| File | Target | Triangles | Share retained | Bytes |
| --- | ---: | ---: | ---: | ---: |
| mage.glb | Original | 4,588 | 100% | 4,761,048 |
| mage.lod1.glb | 75% | 3,582 | 78.1% | 4,718,632 |
| mage.lod2.glb | 50% | 2,956 | 64.4% | 4,692,880 |
| mage.lod3.glb | 25% | 2,948 | 64.3% | 4,692,624 |

[Skeleton_Mage](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) · 41 joints · 95 clips

## Decorated barrel

![Decorated barrel and saved levels](LOD-244-barrel.png)

| File | Target | Triangles | Share retained | Bytes |
| --- | ---: | ---: | ---: | ---: |
| barrel.glb | Original | 1,047 | 100% | 73,628 |
| barrel.lod1.glb | 75% | 1,013 | 96.8% | 72,384 |

[barrel_large_decorated](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) · Static prop

## Chest

![Chest and saved levels](LOD-244-chest.png)

| File | Target | Triangles | Share retained | Bytes |
| --- | ---: | ---: | ---: | ---: |
| chest.glb | Original | 728 | 100% | 81,412 |
| chest.lod1.glb | 75% | 655 | 90.0% | 77,504 |

[chest](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) · Static prop
