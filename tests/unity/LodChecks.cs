using System;
using System.Linq;
using System.Reflection;
using RareWorks.GameAssets;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Object = UnityEngine.Object;

public static class LodChecks
{
    static void Check(bool ok, string why)
    {
        if (!ok) throw new Exception(why);
    }

    public static void Run()
    {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
        QualitySettings.lodBias = 1;
        QualitySettings.maximumLODLevel = 0;
        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.tag = "MainCamera";
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.black;
        camera.targetTexture = new RenderTexture(128, 128, 24);
        camera.transform.rotation = Quaternion.Euler(0, 180, 0);
        foreach (var slot in new[] { "static", "moving" }) Exercise(camera, slot);
        Debug.Log("Unity LOD checks passed");
    }

    static void Exercise(Camera camera, string slot)
    {
        var path = RareWorks.GameAssets.Tool.Files(slot).Single(file => file.EndsWith("/" + slot + ".glb"));
        var obj = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(path));
        var origin = obj.transform.position = new Vector3(3, 5, 0);
        obj.AddComponent<BoxCollider>();
        var original = obj.GetComponentInChildren<Renderer>();
        var animator = obj.GetComponent<Animator>();
        LodSetup.Apply(obj, false);
        Undo.PerformUndo();
        Check(obj.GetComponent<LODGroup>() == null && obj.GetComponentsInChildren<Renderer>().Length == 1, "undo");
        Undo.PerformRedo();
        var owner = obj.GetComponent<GeneratedLods>();
        // Invoke play callbacks directly in the editor without broadcasting to the prefab.
        void Invoke(string method) => typeof(GeneratedLods).GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(owner, null);
        Check(owner.copies.All(r => r.transform.parent == original.transform && r.transform.localPosition == Vector3.zero), "redo");
        var group = obj.GetComponent<LODGroup>();
        var levels = group.GetLODs();
        Check(levels.Length == 3 && levels[0].renderers.Single() == original && levels[2].screenRelativeTransitionHeight == 0, "levels");
        Check(obj.transform.position == origin && obj.GetComponentsInChildren<Collider>().Length == 1, "gameplay");
        if (slot == "moving")
        {
            Check(animator != null && obj.GetComponentsInChildren<Animator>().Single() == animator, "animator");
            foreach (var lod in levels.Skip(1))
                Check(((SkinnedMeshRenderer)lod.renderers.Single()).bones.SequenceEqual(((SkinnedMeshRenderer)original).bones), "skeleton");
        }

        // Colour-code the renderers, then read the native camera's centre pixel.
        var colors = new[] { Color.red, Color.green, Color.blue };
        for (int i = 0; i < levels.Length; i++)
            levels[i].renderers.Single().sharedMaterial = new Material(Shader.Find("Unlit/Color")) { color = colors[i] };
        var pixel = new Texture2D(1, 1);
        var clip = AssetDatabase.LoadAllAssetsAtPath(path).OfType<AnimationClip>().FirstOrDefault();
        float time = 0;
        void See(float distance, int expected)
        {
            if (slot == "moving")
            {
                time += 0.07f;
                clip.SampleAnimation(obj, time);
                var tip = ((SkinnedMeshRenderer)original).bones.Last();
                Check(Mathf.Abs(tip.localPosition.z - 2 * time) < 0.001f, "animation did not advance");
            }
            camera.transform.position = obj.transform.TransformPoint(group.localReferencePoint) + Vector3.forward * distance;
            Invoke("LateUpdate");
            for (int i = 0; i < 10; i++) camera.Render(); // allow the native cross-fade to settle
            RenderTexture.active = camera.targetTexture;
            pixel.ReadPixels(new Rect(64, 64, 1, 1), 0, 0);
            RenderTexture.active = null;
            var color = pixel.GetPixel(0, 0);
            Debug.Log($"{slot} size {group.size} at {distance} expected LOD {expected} saw {color}");
            Check(color[expected] > 0.8f, $"wrong renderer at {distance}");
        }

        Invoke("OnEnable");
        See(12, 0);
        See(24, 1);
        See(55, 2);
        See(24, 1);
        See(12, 0);
        owner.distances = new[] { 30f, 60f };
        See(30.1f, 1);
        See(29.9f, 1);
        See(26.9f, 0);
        See(61, 2);
        See(59, 2);
        See(12, 0);
        if (owner.copies.Last() is SkinnedMeshRenderer skin) skin.sharedMesh = null;
        else owner.copies.Last().GetComponent<MeshFilter>().sharedMesh = null;
        Invoke("OnEnable");
        See(80, 0);
        levels[0].screenRelativeTransitionHeight = 0.5f;
        levels[1].fadeTransitionWidth = 0.35f;
        group.SetLODs(levels);
        group.fadeMode = LODFadeMode.None;
        group.animateCrossFading = true;
        LodSetup.Apply(obj, false);
        owner = obj.GetComponent<GeneratedLods>();
        Check(owner.group.GetLODs()[0].screenRelativeTransitionHeight == 0.5f && owner.distances[0] == 30, "refresh");
        Check(owner.group.fadeMode == LODFadeMode.None && owner.group.animateCrossFading &&
            Mathf.Approximately(owner.group.GetLODs()[1].fadeTransitionWidth, 0.35f), "refresh fade settings");
        Check(obj.GetComponentsInChildren<Renderer>().Length == 3, "duplicate copies");
        LodSetup.Apply(obj, true);
        Check(obj.GetComponent<LODGroup>() == null && obj.GetComponentsInChildren<Renderer>().Single() == original, "removal");
        var manual = obj.AddComponent<LODGroup>();
        try { LodSetup.Apply(obj, false); throw new Exception("manual group replaced"); }
        catch (ToolError) { Check(manual != null, "manual group"); }
        Object.DestroyImmediate(obj);
    }
}
