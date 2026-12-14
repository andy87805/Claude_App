using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Apex
{
    public class CarRaceState
    {
        public CarController car;
        public int hint = -1, index, lap;   // lap 0 = 還沒過起點線
        public float s, lastS, progress;
        public float lapStart, lastLap, bestLap = float.MaxValue, totalTime;
        public int sector;
        public float sectorStart;
        public float[] lastSectors = new float[3], bestSectors = { float.MaxValue, float.MaxValue, float.MaxValue };
        public bool finished;
        public int position;
        public float lateral;
        public float[] lapTrace, bestTrace;  // 每 10 m 的累計時間（算即時差距用）
    }

    /// <summary>比賽流程：生成車輛、起跑燈號、圈數/分段計時、名次、DRS 判定、結果。</summary>
    public class RaceManager : MonoBehaviour
    {
        public enum Phase { Menu, Countdown, Racing, Finished }
        public enum Mode { Race, TimeTrial }

        public static RaceManager Instance { get; private set; }

        [Header("由 ApexSceneBuilder 設定")]
        public GameObject carPrefab;
        public Material startLightOff, startLightOn;
        public CameraRig cameraRig;

        [Header("比賽設定")]
        public Mode mode = Mode.Race;
        public int laps = 5;
        public int aiCount = 9;
        [Range(0.85f, 1.02f)] public float aiSkill = 0.95f;

        public static readonly string[] TeamNames =
            { "Apex Blue", "Volt Orange", "Crimson", "Silverline", "Verde", "Nightfall", "Aurora", "Solar", "Glacier", "Ember" };
        public static readonly Color[] TeamPrimary =
        {
            new Color(0.02f, 0.06f, 0.20f), new Color(0.95f, 0.35f, 0.02f), new Color(0.55f, 0.02f, 0.03f),
            new Color(0.62f, 0.64f, 0.67f), new Color(0.02f, 0.30f, 0.12f), new Color(0.03f, 0.03f, 0.035f),
            new Color(0.25f, 0.08f, 0.45f), new Color(0.95f, 0.78f, 0.05f), new Color(0.55f, 0.80f, 0.95f),
            new Color(0.85f, 0.85f, 0.85f),
        };
        public static readonly Color[] TeamAccent =
        {
            new Color(1f, 0.32f, 0.02f), new Color(0.05f, 0.05f, 0.06f), new Color(0.95f, 0.85f, 0.2f),
            new Color(0f, 0.75f, 0.7f), new Color(0.9f, 0.9f, 0.9f), new Color(0.9f, 0.05f, 0.4f),
            new Color(0.2f, 0.9f, 0.6f), new Color(0.1f, 0.1f, 0.4f), new Color(0.05f, 0.15f, 0.4f),
            new Color(0.8f, 0.05f, 0.05f),
        };
        static readonly string[] DriverNames =
            { "You", "K. Mori", "L. Varga", "S. Okafor", "T. Lindqvist", "R. Alvarez", "J. Chen", "M. Rossi", "A. Novak", "D. Haddad" };

        public Phase phase = Phase.Menu;
        public TrackData Track { get; private set; }
        public CarController Player { get; private set; }
        public CarRaceState PlayerState { get; private set; }
        public readonly List<CarRaceState> States = new List<CarRaceState>();
        readonly Dictionary<CarController, CarRaceState> stateByCar = new Dictionary<CarController, CarRaceState>();
        public CarRaceState StateOf(CarController c) => c && stateByCar.TryGetValue(c, out var s) ? s : null;
        public float RaceTime => phase == Phase.Racing || phase == Phase.Finished ? Time.time - raceStart : 0f;
        public int LightsOn { get; private set; }
        public float LiveDelta { get; private set; }
        public bool HasDelta { get; private set; }

        float raceStart, countdownStart, lightsOutAt;
        readonly List<Renderer> lightRenderers = new List<Renderer>();
        const float TraceStep = 10f;

        void Awake()
        {
            Instance = this;
            Time.fixedDeltaTime = 1f / 240f;
            Time.maximumDeltaTime = 0.1f;   // 低效能電腦上避免物理步數爆量
            Physics.defaultSolverIterations = 8;
            Application.targetFrameRate = 60;
            var s = GameSettings.Load();
            mode = s.timeTrial ? Mode.TimeTrial : Mode.Race;
            laps = s.laps;
            aiCount = s.aiCount;
            aiSkill = s.aiSkill;
        }

        void Start()
        {
            Track = TrackInfo.Instance.Data;
            var spec = carPrefab.GetComponent<CarController>().spec;
            Track.ComputeRacingLine(spec);
            BuildStartLights();
            SpawnCars();
        }

        // ------------------------------------------------------------ 生成
        void SpawnCars()
        {
            int count = mode == Mode.TimeTrial ? 1 : Mathf.Clamp(aiCount + 1, 1, Track.gridPositions.Length);
            int playerSlot = mode == Mode.TimeTrial ? 0 : Mathf.Min(count - 1, count / 2 + 1);
            int ai = 1;
            var settings = GameSettings.Load();
            for (int slot = 0; slot < count; slot++)
            {
                bool isPlayer = slot == playerSlot;
                int team = isPlayer ? settings.playerTeam : (settings.playerTeam + ai) % TeamPrimary.Length;
                var go = Instantiate(carPrefab, Track.gridPositions[slot] + Vector3.up * 0.05f, Track.gridRotations[slot]);
                go.name = isPlayer ? "Player" : "AI_" + ai;
                var car = go.GetComponent<CarController>();
                ApplyLivery(go, team);
                if (isPlayer)
                {
                    go.AddComponent<PlayerDriver>();
                    car.driverName = DriverNames[0];
                    car.tractionControl = settings.tc;
                    car.abs = settings.abs;
                    car.autoGearbox = settings.autoGears;
                    car.steeringAssist = settings.steerAssist;
                    Player = car;
                    var audio = go.GetComponent<EngineAudio>();
                    if (audio) audio.isPlayer = true;
                }
                else
                {
                    var aid = go.AddComponent<AIDriver>();
                    aid.skill = Mathf.Clamp(aiSkill + Random.Range(-0.025f, 0.015f), 0.85f, 1.02f);
                    aid.aggression = Random.Range(0.3f, 0.8f);
                    car.driverName = DriverNames[ai % DriverNames.Length];
                    ai++;
                }
                car.inputLocked = true;
                var st = new CarRaceState { car = car };
                int h = -1;
                st.index = Track.Project(go.transform.position, ref h, out float f, out st.lateral);
                st.hint = h;
                st.s = st.lastS = Track.DistanceFromStart(st.index, f);
                States.Add(st);
                stateByCar[car] = st;
                if (isPlayer) PlayerState = st;
            }
            if (cameraRig) cameraRig.SetTarget(Player);
        }

        void ApplyLivery(GameObject go, int team)
        {
            foreach (var r in go.GetComponentsInChildren<Renderer>())
            {
                var mats = r.sharedMaterials;
                bool changed = false;
                for (int i = 0; i < mats.Length; i++)
                {
                    if (!mats[i]) continue;
                    string n = mats[i].name;
                    if (n.StartsWith("Paint_Primary"))
                    {
                        mats[i] = new Material(mats[i]) { name = n + "_" + team };
                        mats[i].SetColor("_BaseColor", TeamPrimary[team]);
                        changed = true;
                    }
                    else if (n.StartsWith("Paint_Accent"))
                    {
                        mats[i] = new Material(mats[i]) { name = n + "_" + team };
                        mats[i].SetColor("_BaseColor", TeamAccent[team]);
                        changed = true;
                    }
                }
                if (changed) r.sharedMaterials = mats;
            }
        }

        void BuildStartLights()
        {
            Vector3 fwd = Track.startLightsForward;  // 指向來車方向
            Vector3 right = Vector3.Cross(Vector3.up, fwd).normalized;
            for (int i = 0; i < 5; i++)
            {
                for (int row = 0; row < 2; row++)
                {
                    var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
                    Destroy(q.GetComponent<Collider>());
                    q.name = $"StartLight_{i}_{row}";
                    q.transform.position = Track.startLights + right * ((i - 2) * 1.1f) + Vector3.up * (row * 0.6f - 0.1f)
                                           + fwd * 0.33f;
                    q.transform.rotation = Quaternion.LookRotation(-fwd, Vector3.up);
                    q.transform.localScale = Vector3.one * 0.45f;
                    var r = q.GetComponent<Renderer>();
                    r.sharedMaterial = startLightOff;
                    r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                    lightRenderers.Add(r);
                }
            }
        }

        void SetLights(int on)
        {
            LightsOn = on;
            for (int i = 0; i < lightRenderers.Count; i++)
                lightRenderers[i].sharedMaterial = (i / 2) < on ? startLightOn : startLightOff;
        }

        // ------------------------------------------------------------ 流程
        public void BeginCountdown()
        {
            phase = Phase.Countdown;
            countdownStart = Time.time;
            lightsOutAt = 5.6f + Random.Range(0.4f, 2.6f);
        }

        public void Restart() => SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);

        void Update()
        {
            if (phase == Phase.Countdown)
            {
                float t = Time.time - countdownStart;
                int on = Mathf.Clamp(Mathf.FloorToInt(t - 0.6f) + 1, 0, 5);
                if (t >= lightsOutAt)
                {
                    SetLights(0);
                    phase = Phase.Racing;
                    raceStart = Time.time;
                    foreach (var st in States)
                    {
                        st.car.inputLocked = false;
                        st.lapStart = raceStart;
                        st.sectorStart = raceStart;
                    }
                }
                else SetLights(on);
            }

            if (phase == Phase.Racing && Player && GameInput.ResetCar) ResetCarToTrack(Player);
        }

        void FixedUpdate()
        {
            if (phase != Phase.Racing && phase != Phase.Finished) return;
            float now = Time.time;
            float L = Track.length;
            foreach (var st in States)
            {
                if (!st.car) continue;
                st.index = Track.Project(st.car.transform.position, ref st.hint, out float f, out st.lateral);
                st.lastS = st.s;
                st.s = Track.DistanceFromStart(st.index, f);
                bool crossed = st.lastS > L * 0.75f && st.s < L * 0.25f;
                bool backwards = st.lastS < L * 0.25f && st.s > L * 0.75f;
                if (backwards) st.lap--;
                if (crossed && !st.finished) OnLineCrossed(st, now);
                // 分段
                float s1 = Track.DistanceFromStart(Track.sectors[1], 0f);
                float s2 = Track.DistanceFromStart(Track.sectors[2], 0f);
                if (st.lap >= 1)
                {
                    if (st.sector == 0 && st.s >= s1 && st.lastS < s1) EndSector(st, 0, now);
                    else if (st.sector == 1 && st.s >= s2 && st.lastS < s2) EndSector(st, 1, now);
                }
                // 即時差距記錄
                if (st.lapTrace != null && st.lap >= 1)
                {
                    int b = Mathf.Min(Mathf.FloorToInt(st.s / TraceStep), st.lapTrace.Length - 1);
                    if (st.lapTrace[b] <= 0f) st.lapTrace[b] = now - st.lapStart;
                }
                st.progress = st.lap >= 1 ? (st.lap - 1) * L + st.s : st.s - L;
                if (st.finished) st.progress = 1e7f - st.totalTime;
                // DRS：第 2 圈起，在 DRS 區且與前車差距 < 1 秒（計時賽隨時可用）
                bool zone = Track.InDrsZone(st.index);
                st.car.drsAvailable = zone && (mode == Mode.TimeTrial || (st.lap >= 2 && GapAhead(st) < 1f));
            }
            // 名次
            States.Sort((a, b) => b.progress.CompareTo(a.progress));
            for (int i = 0; i < States.Count; i++) States[i].position = i + 1;

            // 即時差距（與自己最佳圈比較）
            var p = PlayerState;
            HasDelta = false;
            if (p != null && p.bestTrace != null && p.lap >= 1)
            {
                int b = Mathf.Min(Mathf.FloorToInt(p.s / TraceStep), p.bestTrace.Length - 1);
                if (p.bestTrace[b] > 0f)
                {
                    LiveDelta = (now - p.lapStart) - p.bestTrace[b];
                    HasDelta = true;
                }
            }
        }

        void OnLineCrossed(CarRaceState st, float now)
        {
            if (st.lap >= 1)
            {
                st.lastLap = now - st.lapStart;
                EndSector(st, 2, now);
                if (st.lastLap < st.bestLap)
                {
                    st.bestLap = st.lastLap;
                    st.bestTrace = st.lapTrace;
                }
            }
            st.lap++;
            st.lapStart = now;
            st.sector = 0;
            st.sectorStart = now;
            st.lapTrace = new float[Mathf.CeilToInt(Track.length / TraceStep) + 1];
            if (mode == Mode.Race && st.lap > laps)
            {
                st.finished = true;
                st.totalTime = now - raceStart;
                if (st.car == Player) phase = Phase.Finished;
            }
        }

        void EndSector(CarRaceState st, int sector, float now)
        {
            float t = now - st.sectorStart;
            st.lastSectors[sector] = t;
            if (t < st.bestSectors[sector]) st.bestSectors[sector] = t;
            st.sector = (sector + 1) % 3;
            st.sectorStart = now;
        }

        float GapAhead(CarRaceState st)
        {
            float best = float.MaxValue;
            foreach (var o in States)
            {
                if (o == st || !o.car) continue;
                float d = o.progress - st.progress;
                if (d <= 0f) continue;
                float v = Mathf.Max(st.car.ForwardSpeed, 10f);
                best = Mathf.Min(best, d / v);
            }
            return best;
        }

        /// <summary>把車放回賽車線上（玩家按 R 或 AI 卡住）。</summary>
        public void ResetCarToTrack(CarController car)
        {
            int h = -1;
            int i = Track.Project(car.transform.position, ref h, out _, out _);
            i = Track.Wrap(i + 3);
            Vector3 p = Track.line != null ? Track.line[i] : Track.center[i];
            Quaternion r = Quaternion.LookRotation(Track.Tangent(i), Vector3.up);
            car.ResetTo(p + Vector3.up * 0.15f, r);
        }

        public string FormatTime(float t)
        {
            if (t <= 0f || t >= float.MaxValue * 0.5f) return "--:--.---";
            int m = (int)(t / 60f);
            return $"{m}:{t - m * 60f:00.000}";
        }
    }
}
