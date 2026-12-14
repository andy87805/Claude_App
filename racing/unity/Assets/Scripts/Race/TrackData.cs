using System;
using UnityEngine;

namespace Apex
{
    /// <summary>track.json 的原始格式（Blender 座標，攤平成一維陣列）。</summary>
    [Serializable]
    public class TrackJson
    {
        public string name;
        public float length, step, roadHalfWidth;
        public float[] points, left, bank, wallLeft, wallRight;
        public bool[] kerb;
        public int startIndex;
        public int[] sectors, drsZones;
        public float[] grid, startLights, startLightsForward, tvCameras, trees;
        public string[] cornerNames;
        public int[] cornerIndices;
    }

    /// <summary>
    /// 賽道資料（已轉成 Unity 世界座標）：中心線、牆、DRS 區、起跑格、賽車線與目標速度。
    /// </summary>
    public class TrackData
    {
        public string name;
        public int count;
        public float step, length, halfWidth;
        public Vector3[] center, left;
        public float[] wallLeft, wallRight;
        public bool[] kerb;
        public int startIndex;
        public int[] sectors;
        public Vector2Int[] drsZones;
        public Vector3[] gridPositions;
        public Quaternion[] gridRotations;
        public Vector3 startLights, startLightsForward;
        public Vector3[] tvCameras;
        public Vector4[] trees;           // xyz + 縮放
        public float[] treeYaw;

        // 賽車線
        public float[] lineOffset;
        public Vector3[] line;
        public float[] lineSpeed;

        public static TrackData Load(TextAsset json, Func<Vector3, Vector3> toWorld, Func<Vector3, Vector3> toWorldDir)
        {
            var j = JsonUtility.FromJson<TrackJson>(json.text);
            var t = new TrackData
            {
                name = j.name,
                count = j.points.Length / 3,
                step = j.step,
                length = j.length,
                halfWidth = j.roadHalfWidth,
                wallLeft = j.wallLeft,
                wallRight = j.wallRight,
                kerb = j.kerb,
                startIndex = j.startIndex,
                sectors = j.sectors,
            };
            int n = t.count;
            t.step = t.length / n;
            t.center = new Vector3[n];
            t.left = new Vector3[n];
            for (int i = 0; i < n; i++)
            {
                t.center[i] = toWorld(new Vector3(j.points[i * 3], j.points[i * 3 + 1], j.points[i * 3 + 2]));
                t.left[i] = toWorldDir(new Vector3(j.left[i * 2], j.left[i * 2 + 1], 0f)).normalized;
            }
            t.drsZones = new Vector2Int[j.drsZones.Length / 2];
            for (int i = 0; i < t.drsZones.Length; i++)
                t.drsZones[i] = new Vector2Int(j.drsZones[i * 2], j.drsZones[i * 2 + 1]);

            int gc = j.grid.Length / 4;
            t.gridPositions = new Vector3[gc];
            t.gridRotations = new Quaternion[gc];
            for (int i = 0; i < gc; i++)
            {
                t.gridPositions[i] = toWorld(new Vector3(j.grid[i * 4], j.grid[i * 4 + 1], j.grid[i * 4 + 2]));
                float h = j.grid[i * 4 + 3] * Mathf.Deg2Rad;
                Vector3 fwd = toWorldDir(new Vector3(Mathf.Cos(h), Mathf.Sin(h), 0f)).normalized;
                t.gridRotations[i] = Quaternion.LookRotation(fwd, Vector3.up);
            }
            t.startLights = toWorld(new Vector3(j.startLights[0], j.startLights[1], j.startLights[2]));
            t.startLightsForward = toWorldDir(new Vector3(j.startLightsForward[0], j.startLightsForward[1],
                j.startLightsForward[2])).normalized;
            t.tvCameras = new Vector3[j.tvCameras.Length / 3];
            for (int i = 0; i < t.tvCameras.Length; i++)
                t.tvCameras[i] = toWorld(new Vector3(j.tvCameras[i * 3], j.tvCameras[i * 3 + 1], j.tvCameras[i * 3 + 2]));
            t.trees = new Vector4[j.trees.Length / 5];
            t.treeYaw = new float[t.trees.Length];
            for (int i = 0; i < t.trees.Length; i++)
            {
                Vector3 p = toWorld(new Vector3(j.trees[i * 5], j.trees[i * 5 + 1], j.trees[i * 5 + 2]));
                t.trees[i] = new Vector4(p.x, p.y, p.z, j.trees[i * 5 + 3]);
                t.treeYaw[i] = j.trees[i * 5 + 4];
            }
            return t;
        }

        public int Wrap(int i) => ((i % count) + count) % count;

        /// <summary>從起點線算起的距離（0..length）。</summary>
        public float DistanceFromStart(int index, float frac)
        {
            int rel = Wrap(index - startIndex);
            return (rel + frac) * step;
        }

        /// <summary>
        /// 把世界座標投影到中心線上。hint 為上次的索引（-1 = 全域搜尋）。
        /// 回傳索引；frac = 段內比例；lateral = 往左的橫向距離。
        /// </summary>
        public int Project(Vector3 pos, ref int hint, out float frac, out float lateral)
        {
            int best = 0;
            float bestD = float.MaxValue;
            if (hint < 0)
            {
                for (int i = 0; i < count; i++)
                {
                    float d = (center[i] - pos).sqrMagnitude;
                    if (d < bestD) { bestD = d; best = i; }
                }
            }
            else
            {
                for (int k = -40; k <= 60; k++)
                {
                    int i = Wrap(hint + k);
                    float d = (center[i] - pos).sqrMagnitude;
                    if (d < bestD) { bestD = d; best = i; }
                }
                if (bestD > 60f * 60f) { hint = -1; return Project(pos, ref hint, out frac, out lateral); }
            }
            hint = best;
            Vector3 a = center[best], b = center[Wrap(best + 1)];
            Vector3 ab = b - a;
            frac = Mathf.Clamp01(Vector3.Dot(pos - a, ab) / ab.sqrMagnitude);
            if (frac <= 0f)
            {
                // 可能在前一段
                int pi = Wrap(best - 1);
                Vector3 pa = center[pi];
                Vector3 pab = a - pa;
                float pf = Vector3.Dot(pos - pa, pab) / pab.sqrMagnitude;
                if (pf < 1f) { best = pi; frac = Mathf.Clamp01(pf); hint = best; }
            }
            Vector3 c = Vector3.Lerp(center[best], center[Wrap(best + 1)], frac);
            lateral = Vector3.Dot(pos - c, left[best]);
            return best;
        }

        public Vector3 Tangent(int i) => (center[Wrap(i + 1)] - center[Wrap(i - 1)]).normalized;

        public bool InDrsZone(int i)
        {
            foreach (var z in drsZones)
            {
                if (z.x <= z.y ? (i >= z.x && i <= z.y) : (i >= z.x || i <= z.y)) return true;
            }
            return false;
        }

        // ------------------------------------------------------------ 賽車線
        /// <summary>以「彈性帶」迭代近似最小曲率賽車線，再算出目標速度曲線。</summary>
        public void ComputeRacingLine(VehicleSpec spec, float margin = 1.7f)
        {
            int n = count;
            lineOffset = new float[n];
            line = new Vector3[n];
            float max = halfWidth - margin;
            int[] spans = { 24, 16, 10, 6, 3 };
            foreach (int k in spans)
            {
                for (int iter = 0; iter < 120; iter++)
                {
                    for (int i = 0; i < n; i++)
                    {
                        Vector3 pp = center[Wrap(i - k)] + left[Wrap(i - k)] * lineOffset[Wrap(i - k)];
                        Vector3 pn = center[Wrap(i + k)] + left[Wrap(i + k)] * lineOffset[Wrap(i + k)];
                        Vector3 mid = (pp + pn) * 0.5f;
                        float target = Vector3.Dot(mid - center[i], left[i]);
                        lineOffset[i] = Mathf.Clamp(Mathf.Lerp(lineOffset[i], target, 0.5f), -max, max);
                    }
                }
            }
            for (int i = 0; i < n; i++) line[i] = center[i] + left[i] * lineOffset[i];
            ComputeSpeedProfile(spec, 1f);
        }

        public float[] ComputeSpeedProfile(VehicleSpec spec, float gripScale)
        {
            int n = count;
            var v = new float[n];
            float m = spec.mass, g = 9.81f, rho = spec.airDensity;
            float mu = 1.55f * gripScale;
            float vMax = 97f;
            var curv = new float[n];
            for (int i = 0; i < n; i++)
            {
                Vector3 a = line[Wrap(i - 4)], b = line[i], c = line[Wrap(i + 4)];
                a.y = b.y = c.y = 0f;
                float ab = (b - a).magnitude, bc = (c - b).magnitude, ca = (a - c).magnitude;
                float area = Vector3.Cross(b - a, c - a).magnitude * 0.5f;
                curv[i] = 4f * area / Mathf.Max(ab * bc * ca, 1e-3f);
                float denom = m * curv[i] - mu * 0.5f * rho * spec.liftCoefArea;
                v[i] = denom <= 0f ? vMax : Mathf.Min(vMax, Mathf.Sqrt(mu * m * g / denom));
            }
            float ds = step;
            float power = 680000f * spec.drivetrainEfficiency;
            for (int pass = 0; pass < 2; pass++)
            {
                // 加速（往前推）
                for (int k = 0; k < n; k++)
                {
                    int i = Wrap(k + startIndex), nx = Wrap(i + 1);
                    float sp = Mathf.Max(v[i], 5f);
                    float down = 0.5f * rho * spec.liftCoefArea * sp * sp;
                    float latMax = mu * (m * g + down);
                    float lat = m * sp * sp * curv[i];
                    float avail = Mathf.Sqrt(Mathf.Max(0f, 1f - (lat / latMax) * (lat / latMax)));
                    float drag = 0.5f * rho * spec.dragCoefArea * sp * sp;
                    float acc = (Mathf.Min(power / sp, latMax * avail) - drag) / m;
                    float vn = Mathf.Sqrt(Mathf.Max(0f, sp * sp + 2f * acc * ds));
                    if (vn < v[nx]) v[nx] = vn;
                }
                // 煞車（往回推）
                for (int k = 0; k < n; k++)
                {
                    int i = Wrap(startIndex - k), pv = Wrap(i - 1);
                    float sp = v[i];
                    float down = 0.5f * rho * spec.liftCoefArea * sp * sp;
                    float latMax = mu * (m * g + down);
                    float lat = m * sp * sp * curv[i];
                    float avail = Mathf.Sqrt(Mathf.Max(0.05f, 1f - (lat / latMax) * (lat / latMax)));
                    float drag = 0.5f * rho * spec.dragCoefArea * sp * sp;
                    float dec = (latMax * avail * 0.92f + drag) / m;
                    float vp = Mathf.Sqrt(sp * sp + 2f * dec * ds);
                    if (vp < v[pv]) v[pv] = vp;
                }
            }
            if (Mathf.Approximately(gripScale, 1f)) lineSpeed = v;
            return v;
        }
    }
}
