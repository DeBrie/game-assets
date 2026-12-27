using UnityEngine;

namespace RareWorks.GameAssets
{
    /// <summary>Ownership for the editor, and an optional distance override for single-camera games.</summary>
    [DisallowMultipleComponent, AddComponentMenu("")]
    public sealed class GeneratedLods : MonoBehaviour
    {
        [HideInInspector] public LODGroup group;
        [HideInInspector] public Renderer[] copies;

        [Tooltip("Leave empty for native screen-height switching. Otherwise give one increasing distance per lighter level, in metres from the Main Camera.")]
        public float[] distances = new float[0];

        int forced = -1;
        LOD[] levels;

        void OnEnable()
        {
            if (group == null) return;
            levels = group.GetLODs();
            foreach (var copy in copies)
                if (copy == null || (copy is SkinnedMeshRenderer skin ? skin.sharedMesh : copy.GetComponent<MeshFilter>()?.sharedMesh) == null)
                {
                    Force(0); // A referenced asset disappeared between setup and play.
                    levels = null;
                    return;
                }
        }

        void OnDisable() => Force(-1);

        void Force(int level)
        {
            if (group != null && forced != level) group.ForceLOD(level);
            forced = level;
        }

        void LateUpdate()
        {
            if (levels == null || group == null) return;
            if (distances.Length == 0 || distances.Length != levels.Length - 1 || Camera.main == null)
            {
                Force(-1);
                return;
            }
            float previous = 0;
            foreach (var threshold in distances)
            {
                if (!(threshold > previous && threshold < float.PositiveInfinity))
                {
                    Force(-1);
                    return;
                }
                previous = threshold;
            }
            var distance = Vector3.Distance(Camera.main.transform.position, transform.TransformPoint(group.localReferencePoint));
            int next = Mathf.Max(0, forced);
            // Once across a boundary, come back 10% closer before switching back.
            while (next < distances.Length && distance >= distances[next]) next++;
            while (next > 0 && distance < distances[next - 1] * 0.9f) next--;
            Force(next);
        }
    }
}
