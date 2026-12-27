using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

namespace RareWorks.GameAssets
{
    public static class LodSetup
    {
        const string Step = "Game Assets: configure LODs";

        [MenuItem("Tools/Game Assets/Configure or refresh LODs")]
        static void Configure() => Run(false);

        [MenuItem("Tools/Game Assets/Remove generated LODs")]
        static void Remove() => Run(true);

        static void Run(bool remove)
        {
            try { Debug.Log(Apply(Selection.activeGameObject, remove)); }
            catch (ToolError e) { Debug.LogWarning(e.Message); }
        }

        public static string Apply(GameObject model, bool remove)
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode || model == null || !model.scene.IsValid())
                throw new ToolError("Stop the game and select the root of a model in the scene.");
            var old = model.GetComponent<GeneratedLods>();
            var group = old == null ? null : old.group;
            if (model.GetComponentsInParent<LODGroup>(true).Concat(model.GetComponentsInChildren<LODGroup>(true)).Any(g => g != group))
                throw new ToolError("This model already uses another LOD Group. Nothing was changed.");
            var before = group == null ? Array.Empty<LOD>() : group.GetLODs();
            if (old != null && (group == null || group.gameObject != model ||
                !before.Skip(1).SelectMany(l => l.renderers).SequenceEqual(old.copies) ||
                old.copies.Any(r => r == null || r.gameObject == model || !r.transform.IsChildOf(model.transform) ||
                    r.transform.childCount != 0 || r.GetComponents<Component>().Any(c => c != r && !(c is Transform) && !(c is MeshFilter)))))
                throw new ToolError("The generated group or one of its objects has been edited. Nothing was changed.");

            Renderer[] original = null;
            var levels = new List<Mesh[]>();
            if (!remove)
            {
                var path = PrefabUtility.GetPrefabAssetPathOfNearestInstanceRoot(model);
                if (!PrefabUtility.IsAnyPrefabInstanceRoot(model) || !path.EndsWith(".glb", StringComparison.Ordinal))
                    throw new ToolError("Select the original GLB prefab instance in the scene.");
                original = Parts(model).Where(r => PrefabUtility.GetCorrespondingObjectFromSource(r) != null).ToArray();
                if (original.Length == 0 || original.Any(r => !Usable(MeshOf(r)) || AssetDatabase.GetAssetPath(MeshOf(r)) != path))
                    throw new ToolError("The original meshes are missing, have changed or already have LODs.");
                foreach (var copy in Paths(path))
                {
                    var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(copy);
                    if (prefab == null || prefab.GetComponentInChildren<LODGroup>(true) != null) continue;
                    var parts = Parts(prefab);
                    if (parts.Length == original.Length && parts.Zip(original, Fits).All(ok => ok))
                        levels.Add(parts.Select(MeshOf).ToArray());
                }
            }
            if (old == null && levels.Count == 0) return "No compatible generated LODs. Kept the original.";

            var distances = old != null && old.distances.Length == levels.Count ? old.distances : Array.Empty<float>();
            var fade = group == null ? LODFadeMode.CrossFade : group.fadeMode;
            bool animate = group != null && group.animateCrossFading;
            Undo.IncrementCurrentGroup();
            var step = Undo.GetCurrentGroup();
            Undo.SetCurrentGroupName(Step);
            try
            {
                if (old != null)
                {
                    var copies = old.copies;
                    Undo.DestroyObjectImmediate(old);
                    Undo.DestroyObjectImmediate(group);
                    foreach (var copy in copies) Undo.DestroyObjectImmediate(copy.gameObject);
                }
                if (levels.Count == 0) return "Removed generated LODs. Kept the original.";
                var lods = new LOD[levels.Count + 1];
                var renderers = original;
                for (int i = 0; i < lods.Length; i++)
                {
                    float height = i < before.Length - 1 ? before[i].screenRelativeTransitionHeight :
                        i == 0 ? 0.4f : lods[i - 1].screenRelativeTransitionHeight * 0.5f;
                    if (i > 0) renderers = original.Select((r, j) => Copy(r, levels[i - 1][j], i)).ToArray();
                    float width = i < before.Length - 1 ? before[i].fadeTransitionWidth : 0.15f;
                    lods[i] = new LOD(i == levels.Count ? 0 : height, renderers) { fadeTransitionWidth = i == levels.Count ? 0 : width };
                }
                group = Undo.AddComponent<LODGroup>(model);
                group.SetLODs(lods);
                group.fadeMode = fade;
                group.animateCrossFading = animate;
                group.RecalculateBounds();
                var owner = Undo.AddComponent<GeneratedLods>(model);
                owner.distances = distances;
                owner.group = group;
                owner.copies = lods.Skip(1).SelectMany(l => l.renderers).ToArray();
                return $"Configured {levels.Count} lighter levels on {model.name}. Adjust the LOD Group in the Inspector.";
            }
            catch
            {
                Undo.RevertAllDownToGroup(step);
                throw;
            }
            finally { Undo.CollapseUndoOperations(step); }
        }

        // Accept only this slot's recorded siblings. A similarly named file might be handmade.
        static IEnumerable<string> Paths(string path)
        {
            var assets = Tool.Listed()["assets"] as JObject;
            var slot = assets?.Values().FirstOrDefault(a => (string)a["kind"] == "model" && a["files"]?[path] != null);
            if (slot?["lod"] == null) yield break;
            int number = 0;
            foreach (var level in new[] { slot["lod"] }.Concat(slot["additional_lods"] ?? Enumerable.Empty<JToken>()))
            {
                var expected = Path.ChangeExtension(path, $"lod{++number}.glb");
                if ((string)level["path"] == expected && slot["files"][expected] != null) yield return expected;
                if (number == 7) yield break; // Unity supports eight levels, including the original.
            }
        }

        static Renderer[] Parts(GameObject model) => model.GetComponentsInChildren<Renderer>(true)
            .Where(r => r is MeshRenderer || r is SkinnedMeshRenderer).ToArray();

        static Mesh MeshOf(Renderer r) => r is SkinnedMeshRenderer skin ? skin.sharedMesh : r.GetComponent<MeshFilter>()?.sharedMesh;

        static bool Usable(Mesh mesh)
        {
#if UNITY_6000_2_OR_NEWER
            if (mesh != null && mesh.lodCount > 1) return false;
#endif
            return mesh != null && mesh.blendShapeCount == 0;
        }

        static bool Fits(Renderer copy, Renderer source)
        {
            var mesh = MeshOf(copy);
            var original = MeshOf(source);
            var prefab = PrefabUtility.GetCorrespondingObjectFromSource(source);
            if (source.GetType() != copy.GetType() || !Usable(mesh) || mesh.subMeshCount != original.subMeshCount ||
                AnimationUtility.CalculateTransformPath(copy.transform, copy.transform.root) !=
                AnimationUtility.CalculateTransformPath(prefab.transform, prefab.transform.root)) return false;
            if (!(copy is SkinnedMeshRenderer lower)) return true;
            var skin = (SkinnedMeshRenderer)source;
            return lower.bones.Length == skin.bones.Length && lower.bones.Zip(skin.bones, (a, b) => a != null && b != null && a.name == b.name).All(ok => ok)
                && mesh.bindposes.SequenceEqual(original.bindposes);
        }

        // Only a renderer under the live transform. A skin uses the same bones and animation clock.
        static Renderer Copy(Renderer source, Mesh mesh, int level)
        {
            var child = new GameObject($"Game Assets LOD {level}") { layer = source.gameObject.layer };
            Undo.RegisterCreatedObjectUndo(child, Step);
            Undo.SetTransformParent(child.transform, source.transform, false, Step);
            if (source is MeshRenderer) Undo.AddComponent<MeshFilter>(child).sharedMesh = mesh;
            var renderer = (Renderer)Undo.AddComponent(child, source.GetType());
            EditorUtility.CopySerialized(source, renderer);
            if (renderer is SkinnedMeshRenderer skin) skin.sharedMesh = mesh;
            return renderer;
        }
    }
}
