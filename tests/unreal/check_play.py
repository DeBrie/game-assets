"""Run from the Unreal Python console during Play. See docs/unreal-lod.md."""
import time

import unreal


def watch():
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_game_world()
    assert world, "Start Play in Editor first."
    samples = []
    for kind in (unreal.StaticMeshActor, unreal.SkeletalMeshActor):
        actors = unreal.GameplayStatics.get_all_actors_of_class(world, kind)
        actor = next(a for a in actors if a.get_component_by_class(unreal.GameAssetsLODComponent))
        part = actor.root_component
        animation = part.get_anim_instance() if kind == unreal.SkeletalMeshActor else None
        if kind == unreal.SkeletalMeshActor:
            assert animation, "Play a looping animation on the character."
        samples.append((actor, part, animation, []))
    deadline = time.monotonic() + 90

    def tick(_):
        try:
            assert time.monotonic() < deadline, "Expected both models to go from full to reduced detail and back."
            for actor, part, animation, seen in samples:
                assert actor.root_component == part
                if animation:
                    assert part.get_anim_instance() == animation
                level = part.get_editor_property("forced_lod_model") - 1
                if level >= 0 and (not seen or seen[-1] != level):
                    seen.append(level)
                    unreal.log(f"{actor.get_name()} levels {seen}")
            if all(len(seen) >= 3 and seen[0] == seen[-1] == 0 and max(seen) > 0 for _, _, _, seen in samples):
                unreal.unregister_slate_post_tick_callback(handle)
                unreal.log("Game Assets static and animated LOD checks passed")
        except Exception:
            unreal.unregister_slate_post_tick_callback(handle)
            raise

    handle = unreal.register_slate_post_tick_callback(tick)


watch()
