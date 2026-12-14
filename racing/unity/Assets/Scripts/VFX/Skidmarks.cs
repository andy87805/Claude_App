using UnityEngine;

namespace Apex
{
    /// <summary>全場共用的胎痕網格（環狀緩衝區，最舊的胎痕會被覆蓋）。</summary>
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public class Skidmarks : MonoBehaviour
    {
        public static Skidmarks Instance { get; private set; }
        public int maxSegments = 4096;
        public float width = 0.32f;

        Mesh mesh;
        Vector3[] verts;
        Vector3[] normals;
        Color32[] colors;
        Vector2[] uvs;
        int[] tris;
        int next;
        bool dirty;

        void Awake()
        {
            Instance = this;
            verts = new Vector3[maxSegments * 4];
            normals = new Vector3[maxSegments * 4];
            colors = new Color32[maxSegments * 4];
            uvs = new Vector2[maxSegments * 4];
            tris = new int[maxSegments * 6];
            for (int i = 0; i < maxSegments; i++)
            {
                tris[i * 6 + 0] = i * 4 + 0; tris[i * 6 + 1] = i * 4 + 2; tris[i * 6 + 2] = i * 4 + 1;
                tris[i * 6 + 3] = i * 4 + 2; tris[i * 6 + 4] = i * 4 + 3; tris[i * 6 + 5] = i * 4 + 1;
            }
            mesh = new Mesh { name = "Skidmarks", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 };
            mesh.MarkDynamic();
            mesh.vertices = verts;
            mesh.normals = normals;
            mesh.colors32 = colors;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 100000f);
            GetComponent<MeshFilter>().sharedMesh = mesh;
            transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
        }

        /// <summary>從上一點到這一點畫一段胎痕。回傳這一點（給下次當起點）。</summary>
        public void AddSegment(Vector3 from, Vector3 to, Vector3 normal, float intensity, Vector3 fromRight, Vector3 toRight)
        {
            int i = next;
            next = (next + 1) % maxSegments;
            Vector3 lift = normal * 0.02f;
            float hw = width * 0.5f;
            verts[i * 4 + 0] = from - fromRight * hw + lift;
            verts[i * 4 + 1] = from + fromRight * hw + lift;
            verts[i * 4 + 2] = to - toRight * hw + lift;
            verts[i * 4 + 3] = to + toRight * hw + lift;
            byte a = (byte)(Mathf.Clamp01(intensity) * 220);
            for (int k = 0; k < 4; k++)
            {
                normals[i * 4 + k] = normal;
                colors[i * 4 + k] = new Color32(255, 255, 255, a);
            }
            uvs[i * 4 + 0] = new Vector2(0, 0); uvs[i * 4 + 1] = new Vector2(1, 0);
            uvs[i * 4 + 2] = new Vector2(0, 1); uvs[i * 4 + 3] = new Vector2(1, 1);
            dirty = true;
        }

        void LateUpdate()
        {
            if (!dirty) return;
            dirty = false;
            mesh.vertices = verts;
            mesh.normals = normals;
            mesh.colors32 = colors;
            mesh.uv = uvs;
        }
    }
}
