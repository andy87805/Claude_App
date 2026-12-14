using UnityEngine;

namespace Apex
{
    /// <summary>
    /// AI 車手：沿著賽車線用「純追蹤」轉向，依速度曲線控制油門/煞車，
    /// 遇到前車會偏移路線嘗試超車，卡住會自己回到賽道。
    /// </summary>
    public class AIDriver : MonoBehaviour, IDriver
    {
        [Range(0.85f, 1.02f)] public float skill = 0.96f;     // 速度曲線的使用比例
        [Range(0f, 1f)] public float aggression = 0.5f;
        public float wheelbase = 3.6f;

        CarController car;
        TrackData track;
        float[] speedProfile;
        int hint = -1;
        float avoidOffset, stuckTimer, mistakeTimer, mistakeAmount;

        void Start()
        {
            car = GetComponent<CarController>();
            car.driver = this;
            car.steeringAssist = false;
            car.tractionControl = true;
            car.abs = true;
            car.autoGearbox = true;
            track = TrackInfo.Instance.Data;
            if (track.lineSpeed == null) track.ComputeRacingLine(car.spec);
            speedProfile = track.ComputeSpeedProfile(car.spec, skill);
        }

        public CarInput GetInput(CarController c, float dt)
        {
            if (track == null) return default;
            Vector3 pos = c.transform.position;
            int idx = track.Project(pos, ref hint, out float frac, out float lateral);
            float v = Mathf.Max(c.ForwardSpeed, 0f);

            UpdateAvoidance(idx, lateral, v, dt);

            // 純追蹤（pure pursuit）轉向
            float look = 7f + v * 0.42f;
            int ti = track.Wrap(idx + Mathf.CeilToInt(look / track.step));
            float off = Mathf.Clamp(track.lineOffset[ti] + avoidOffset, -track.halfWidth + 1.4f, track.halfWidth - 1.4f);
            Vector3 target = track.center[ti] + track.left[ti] * off;
            Vector3 local = c.transform.InverseTransformPoint(target);
            float alpha = Mathf.Atan2(local.x, Mathf.Max(local.z, 0.5f));
            float steerRad = Mathf.Atan(2f * wheelbase * Mathf.Sin(alpha) / Mathf.Max(local.magnitude, 1f));
            float steer = Mathf.Clamp(steerRad * Mathf.Rad2Deg / c.spec.maxSteerAngle, -1f, 1f);
            // 偶爾小失誤（更像真人）
            mistakeTimer -= dt;
            if (mistakeTimer < 0f)
            {
                mistakeTimer = Random.Range(4f, 12f);
                mistakeAmount = Random.Range(-0.04f, 0.04f) * (1.02f - skill) * 10f;
            }
            steer += mistakeAmount * Mathf.Clamp01(mistakeTimer - 3f);

            // 速度控制：看前方一小段的最低目標速度
            float targetV = float.MaxValue;
            int ahead = 2 + Mathf.CeilToInt(v * 0.15f / track.step);
            for (int k = 0; k <= ahead; k++) targetV = Mathf.Min(targetV, speedProfile[track.Wrap(idx + k)]);
            targetV = Mathf.Min(targetV, TrafficLimit(idx, v));
            // 偏離賽車線太多時保守一點
            targetV *= Mathf.Lerp(1f, 0.85f, Mathf.InverseLerp(2f, 6f, Mathf.Abs(lateral - track.lineOffset[idx])));

            float err = targetV - v;
            float throttle = Mathf.Clamp01(err * 0.35f + 0.25f);
            float brake = Mathf.Clamp01(-err * 0.22f - 0.05f);
            if (brake > 0.05f) throttle = 0f;
            // 打很多方向時少給一點油
            throttle *= Mathf.Lerp(1f, 0.75f, Mathf.Abs(steer) - 0.5f);

            // 卡住了 → 重置
            if (!c.inputLocked && v < 2f) stuckTimer += dt; else stuckTimer = 0f;
            if (stuckTimer > 4f)
            {
                stuckTimer = 0f;
                RaceManager.Instance?.ResetCarToTrack(c);
            }

            return new CarInput
            {
                steer = steer,
                throttle = throttle,
                brake = brake,
                drs = c.drsAvailable,
            };
        }

        void UpdateAvoidance(int idx, float lateral, float v, float dt)
        {
            float desired = 0f;
            foreach (var other in CarController.All)
            {
                if (other == car) continue;
                var os = RaceManager.Instance ? RaceManager.Instance.StateOf(other) : null;
                if (os == null) continue;
                int oi = os.index;
                float olat = os.lateral;
                int gap = track.Wrap(oi - idx);
                float dist = gap * track.step;
                if (dist <= 0f || dist > 35f) continue;
                float rel = olat - lateral;
                if (Mathf.Abs(rel) > 3.2f) continue;
                // 往空間比較大的一邊閃
                float roomLeft = track.halfWidth - olat;
                float roomRight = track.halfWidth + olat;
                float side = roomLeft > roomRight ? 1f : -1f;
                float wanted = olat + side * 3.6f - track.lineOffset[idx];
                float weight = 1f - dist / 35f;
                if (Mathf.Abs(wanted * weight) > Mathf.Abs(desired)) desired = wanted * weight * (0.5f + aggression * 0.5f);
            }
            avoidOffset = Mathf.MoveTowards(avoidOffset, desired, dt * 2.5f);
        }

        float TrafficLimit(int idx, float v)
        {
            float limit = float.MaxValue;
            foreach (var other in CarController.All)
            {
                if (other == car) continue;
                Vector3 d = other.transform.position - car.transform.position;
                float ahead = Vector3.Dot(d, car.transform.forward);
                if (ahead < 0f || ahead > 25f) continue;
                if (Mathf.Abs(Vector3.Dot(d, car.transform.right)) > 2.4f) continue;
                // 跟車：保持距離
                float follow = other.ForwardSpeed + (ahead - 9f) * 0.8f;
                limit = Mathf.Min(limit, Mathf.Max(follow, 0f));
            }
            return limit;
        }
    }
}
