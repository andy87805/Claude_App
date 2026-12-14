using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 攝影機：追車視角（近/遠）、T 型攝影機（車頂）、座艙視角、電視轉播視角。
    /// 含速度相關的 FOV、路緣石/高速震動、選單時的環繞運鏡。
    /// </summary>
    [RequireComponent(typeof(Camera))]
    public class CameraRig : MonoBehaviour
    {
        public enum Mode { Chase, ChaseFar, TCam, Cockpit, TV }
        public static readonly string[] ModeNames = { "Chase", "Chase Far", "T-Cam", "Cockpit", "TV" };

        public Mode mode = Mode.Chase;
        public float baseFov = 58f;
        public Vector3 tcamOffset = new Vector3(0f, 1.13f, -0.05f);
        public Vector3 cockpitOffset = new Vector3(0f, 0.86f, 0.42f);

        Camera cam;
        CarController target;
        Vector3 smoothPos, vel;
        Quaternion smoothRot;
        float orbit;
        int tvIndex = -1;
        float shakeT;

        public Mode CurrentMode => mode;

        void Awake()
        {
            cam = GetComponent<Camera>();
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 6000f;
            mode = (Mode)Mathf.Clamp(GameSettings.Load().cameraMode, 0, 4);
        }

        public void SetTarget(CarController car)
        {
            target = car;
            if (car)
            {
                smoothPos = car.transform.position - car.transform.forward * 7f + Vector3.up * 2f;
                smoothRot = Quaternion.LookRotation(car.transform.forward);
            }
        }

        public void NextMode()
        {
            mode = (Mode)(((int)mode + 1) % 5);
            var s = GameSettings.Load();
            s.cameraMode = (int)mode;
            s.Save();
        }

        void LateUpdate()
        {
            if (!target) return;
            var rm = RaceManager.Instance;
            if (GameInput.CameraNext && Time.timeScale > 0f) NextMode();
            float dt = Time.deltaTime;
            Transform t = target.transform;
            float speed = target.Body.linearVelocity.magnitude;

            if (rm && rm.phase == RaceManager.Phase.Menu)
            {
                orbit += dt * 12f;
                Vector3 dir = Quaternion.Euler(0f, orbit, 0f) * t.forward;
                Vector3 p = t.position - dir * 7.5f + Vector3.up * 1.6f;
                transform.SetPositionAndRotation(p, Quaternion.LookRotation(t.position + Vector3.up * 0.5f - p));
                cam.fieldOfView = 45f;
                return;
            }

            bool lookBack = GameInput.LookBack;
            float fovKick = Mathf.InverseLerp(30f, 95f, speed);
            Vector3 shake = Shake(speed, dt);

            switch (mode)
            {
                case Mode.Chase:
                case Mode.ChaseFar:
                {
                    float dist = mode == Mode.Chase ? 6.2f : 9.5f;
                    float height = mode == Mode.Chase ? 1.75f : 2.6f;
                    Vector3 fwd = t.forward;
                    Vector3 v = target.Body.linearVelocity;
                    if (v.sqrMagnitude > 25f) fwd = Vector3.Slerp(fwd, v.normalized, 0.35f);
                    fwd.y = Mathf.Lerp(fwd.y, 0f, 0.6f);
                    if (lookBack) fwd = -fwd;
                    Vector3 desired = t.position - fwd.normalized * dist + Vector3.up * height;
                    smoothPos = Vector3.SmoothDamp(smoothPos, desired, ref vel, 0.06f, Mathf.Infinity, dt);
                    // 不要鑽到地底
                    if (Physics.Raycast(smoothPos + Vector3.up * 3f, Vector3.down, out var hit, 6f, ~(1 << 2)))
                        smoothPos.y = Mathf.Max(smoothPos.y, hit.point.y + 0.5f);
                    Vector3 look = t.position + Vector3.up * 0.9f + fwd * 2.5f;
                    transform.SetPositionAndRotation(smoothPos + shake * 0.5f, Quaternion.LookRotation(look - smoothPos));
                    cam.fieldOfView = baseFov + fovKick * 10f;
                    break;
                }
                case Mode.TCam:
                case Mode.Cockpit:
                {
                    Vector3 off = mode == Mode.TCam ? tcamOffset : cockpitOffset;
                    Vector3 p = t.TransformPoint(off);
                    Quaternion r = t.rotation * (lookBack ? Quaternion.Euler(0f, 180f, 0f) : Quaternion.identity);
                    // 頭部跟著 G 力稍微晃動
                    if (mode == Mode.Cockpit)
                        r *= Quaternion.Euler(-target.LongitudinalG * 0.8f, target.LateralG * 0.6f, -target.LateralG * 1.2f);
                    smoothRot = Quaternion.Slerp(smoothRot, r, 1f - Mathf.Exp(-dt * 25f));
                    transform.SetPositionAndRotation(p + shake, smoothRot);
                    cam.fieldOfView = (mode == Mode.Cockpit ? 70f : 62f) + fovKick * 6f;
                    smoothPos = transform.position;
                    break;
                }
                case Mode.TV:
                {
                    var data = rm ? rm.Track : null;
                    if (data == null || data.tvCameras.Length == 0) { mode = Mode.Chase; break; }
                    int best = 0;
                    float bd = float.MaxValue;
                    for (int i = 0; i < data.tvCameras.Length; i++)
                    {
                        float d = (data.tvCameras[i] - t.position).sqrMagnitude;
                        if (d < bd) { bd = d; best = i; }
                    }
                    if (tvIndex < 0 || bd < (data.tvCameras[tvIndex] - t.position).sqrMagnitude * 0.6f) tvIndex = best;
                    Vector3 p = data.tvCameras[tvIndex];
                    Vector3 aim = t.position + Vector3.up * 0.4f + target.Body.linearVelocity * 0.12f;
                    float dist = Vector3.Distance(p, aim);
                    transform.SetPositionAndRotation(p, Quaternion.Slerp(transform.rotation,
                        Quaternion.LookRotation(aim - p), 1f - Mathf.Exp(-dt * 12f)));
                    cam.fieldOfView = Mathf.Clamp(2f * Mathf.Atan(7f / dist) * Mathf.Rad2Deg, 4f, 60f);
                    smoothPos = transform.position;
                    break;
                }
            }
        }

        Vector3 Shake(float speed, float dt)
        {
            shakeT += dt;
            float amp = Mathf.InverseLerp(40f, 95f, speed) * 0.006f;
            foreach (var w in target.wheels)
                if (w.grounded && w.surface && w.surface.rumble > 0f)
                    amp += w.surface.rumble * 0.02f * Mathf.InverseLerp(5f, 40f, speed);
            float x = (Mathf.PerlinNoise(shakeT * 23f, 0.1f) - 0.5f) * 2f;
            float y = (Mathf.PerlinNoise(0.7f, shakeT * 29f) - 0.5f) * 2f;
            return (transform.right * x + transform.up * y) * amp;
        }
    }
}
