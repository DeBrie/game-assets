# Automatic LOD generation during placement and finalisation

[Issue #245](https://github.com/Rare-Works/game-assets/issues/245) · [Feature commit `41abbb7`](https://github.com/DeBrie/game-assets/commit/41abbb7e18b206c3429a554a7c03d53a0f18b285) · glTF Transform 4.5.1

## Project default

A real MCP client set `project_style(project=project, engine="web", lod="auto")` and placed four CC0 Kay Lousberg models together from the local library. Auto mode targets half the triangles on models above 5,000. It made one copy and explained why it skipped the other three.

| Model | Original triangles | Auto result | Explicit targets of 75%, 50%, 25% |
| --- | ---: | ---: | --- |
| Knight | 6,952 | 4,406 | 5,286 / 4,406 / 4,330 |
| Skeleton Mage | 4,588 | Skipped | 3,582 / 2,956 / 2,948 |
| Decorated barrel | 1,047 | Skipped | 1,013 / skipped / skipped |
| Chest | 728 | Skipped | 655 / skipped / skipped |

![Knight and byte-identical 50% target copy](LOD-245-auto.png)

The Knight copy saved 2,546 triangles (36.6%) and 104,336 bytes (2.9%). The original includes 76 clips. This render shows one pose. It does not measure runtime performance.

## Controls and failures

- A batch replacement with `lod=[0.75, 0.5, 0.25]` reproduced all eight GLBs generated with [the standalone tool in #248](https://github.com/DeBrie/game-assets/tree/d14635c18a47b0cac9909269c6b824f46ec8f788) byte for byte. The four originals matched too. Credits stayed unchanged.
- `lod="off"` suppressed the project preference for a separate Knight slot.
- Finalising the Mage slot with the Knight GLB reproduced all three Knight copies without restating the ratios. This verifies that regeneration used the replacement art.
- A separate placement with the CLI hidden from PATH kept the original intact, reported the missing tool and left no derivative. The project audit was clean.
- The full offline suite passed all 805 tests after rebasing onto 0.74.0. The 11 new cases include a corrupt export during a mixed batch and a failed manifest write after replacing credited artwork.

## Selected tool responses and verification checks

```text
project_style
asset_place
Wrote public/assets/models/knight.lod1.glb: 6,952 → 4,406 triangles (target 0.5, saved 2,546), 3,659,532 → 3,555,196 bytes.
Skipped LODs for mage. Kept the full-detail model. Already light at 4,588 triangles. Auto only runs above 5,000.
Skipped LODs for barrel. Kept the full-detail model. Already light at 1,047 triangles. Auto only runs above 5,000.
Skipped LODs for chest. Kept the full-detail model. Already light at 728 triangles. Auto only runs above 5,000.
Auto Knight byte match 4406
asset_place
Wrote public/assets/models/knight.lod1.glb: 6,952 → 5,286 triangles (target 0.75, saved 1,666), 3,659,532 → 3,592,080 bytes.
Wrote public/assets/models/knight.lod2.glb: 6,952 → 4,406 triangles (target 0.5, saved 2,546), 3,659,532 → 3,555,196 bytes.
Wrote public/assets/models/knight.lod3.glb: 6,952 → 4,330 triangles (target 0.25, saved 2,622), 3,659,532 → 3,552,380 bytes.
Wrote public/assets/models/mage.lod1.glb: 4,588 → 3,582 triangles (target 0.75, saved 1,006), 4,761,048 → 4,718,632 bytes.
Wrote public/assets/models/mage.lod2.glb: 4,588 → 2,956 triangles (target 0.5, saved 1,632), 4,761,048 → 4,692,880 bytes.
Wrote public/assets/models/mage.lod3.glb: 4,588 → 2,948 triangles (target 0.25, saved 1,640), 4,761,048 → 4,692,624 bytes.
Wrote public/assets/models/barrel.lod1.glb: 1,047 → 1,013 triangles (target 0.75, saved 34), 73,628 → 72,384 bytes.
Skipped 0.5, 0.25 because there were no further triangle savings.
Wrote public/assets/models/chest.lod1.glb: 728 → 655 triangles (target 0.75, saved 73), 81,412 → 77,504 bytes.
Skipped 0.5, 0.25 because there were no further triangle savings.
Byte match knight.lod1.glb 5286 3592080
Byte match knight.lod3.glb 4330 3552380
Byte match knight.lod2.glb 4406 3555196
Byte match knight.glb 6952 3659532
Byte match mage.lod1.glb 3582 4718632
Byte match mage.lod2.glb 2956 4692880
Byte match mage.lod3.glb 2948 4692624
Byte match mage.glb 4588 4761048
Byte match barrel.glb 1047 73628
Byte match barrel.lod1.glb 1013 72384
Byte match chest.lod1.glb 655 77504
Byte match chest.glb 728 81412
asset_place
asset_finalize
Wrote public/assets/models/mage.lod1.glb: 6,952 → 5,286 triangles (target 0.75, saved 1,666), 3,659,532 → 3,592,080 bytes.
Wrote public/assets/models/mage.lod2.glb: 6,952 → 4,406 triangles (target 0.5, saved 2,546), 3,659,532 → 3,555,196 bytes.
Wrote public/assets/models/mage.lod3.glb: 6,952 → 4,330 triangles (target 0.25, saved 2,622), 3,659,532 → 3,552,380 bytes.
Final art byte match at all three targets
Audit clean
Missing CLI preserved original and clean audit
```
