using System;
using System.Collections.Generic;
using UnityEngine;

namespace Apex
{
    public struct CarInput
    {
        public float throttle;   // 0..1
        public float brake;      // 0..1
        public float steer;      // -1（左）..1（右）
        public bool shiftUp, shiftDown;  // 單次觸發
        public bool drs;
    }

    public interface IDriver
    {
        CarInput GetInput(CarController car, float dt);
    }

    [Serializable]
    public class Wheel
    {
        public string name;
        public bool front, left;
        public Transform steerPivot;   // 轉向（不旋轉）
        public Transform spin;         // 車輪本體（會轉）
        public Vector3 hubLocal;       // 設計（靜態）位置，車體座標

        [NonSerialized] public TireModel tire;
        [NonSerialized] public float compression, lastCompression, load, omega, spinAngle, steerAngle;
        [NonSerialized] public float vx, vy, brakeTemp = 300f, absFactor = 1f, driveTorque;
        [NonSerialized] public Vector2 force;
        [NonSerialized] public bool grounded;
        [NonSerialized] public RaycastHit hit;
        [NonSerialized] public TrackSurface surface;
        [NonSerialized] public Vector3 fwd, right, contactPoint;
        [NonSerialized] public float rumblePhase;
    }

    /// <summary>
    /// 方程式賽車的完整物理：射線懸吊 + 防傾桿、Pacejka 輪胎（子步隱式積分）、
    /// 限滑差速器、引擎/ERS、碳纖維煞車溫度、下壓力與地面效應、DRS、尾流效應。
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    public class CarController : MonoBehaviour
    {
        public static readonly List<CarController> All = new List<CarController>();

        public VehicleSpec spec = new VehicleSpec();
        public Wheel[] wheels = new Wheel[4];  // FL, FR, RL, RR
        public Transform drsFlap;
        public float drsOpenAngle = -22f;
        public Transform steeringWheel;
        public Vector3 steeringAxis = new Vector3(0f, 0.34f, 0.94f);
        public float mountHeight = 0.10f;
        public int substeps = 4;

        [Header("駕駛輔助")]
        public bool tractionControl = true;
        public bool abs = true;
        public bool autoGearbox = true;
        public bool steeringAssist = true;

        [Header("狀態（唯讀）")]
        public string driverName = "Driver";
        public bool isPlayer;
        public bool inputLocked;       // 起跑燈亮著時鎖住
        public bool drsAvailable;      // 由 RaceManager 設定（在 DRS 區內）

        public IDriver driver;
        public Rigidbody Body { get; private set; }
        public Powertrain Powertrain { get; private set; }
        public CarInput LastInput { get; private set; }
        public float SpeedKmh => Body ? Body.linearVelocity.magnitude * 3.6f : 0f;
        public float ForwardSpeed { get; private set; }
        public bool DrsOpen { get; private set; }
        public float Downforce { get; private set; }
        public float SlipstreamFactor { get; private set; }
        public float TcActivity { get; private set; }
        public float AbsActivity { get; private set; }
        public float LateralG { get; private set; }
        public float LongitudinalG { get; private set; }
        public float SteerInput { get; private set; }
        public float Throttle => LastInput.throttle;
        public float BrakeInput => LastInput.brake;
        public float ErsFraction => Powertrain != null ? Powertrain.ersEnergy / spec.ersCapacity : 0f;
        public float FrontAxleWorldZ => wheels[0].hubLocal.z;

        float staticCompressionFront, staticCompressionRear;
        float tcCut, drsLerp;
        Vector3 lastVelocity;
        readonly Dictionary<int, TrackSurface> surfaceCache = new Dictionary<int, TrackSurface>();
        int rayMask;

        void Awake()
        {
            Body = GetComponent<Rigidbody>();
            Body.mass = spec.mass;
            Body.centerOfMass = new Vector3(0f, spec.centerOfMassHeight, CenterOfMassZ());
            Body.inertiaTensor = spec.inertia;
            Body.inertiaTensorRotation = Quaternion.identity;
            Body.interpolation = RigidbodyInterpolation.Interpolate;
            Body.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;
            Body.linearDamping = 0f;
            Body.angularDamping = 0.05f;
            Body.maxAngularVelocity = 30f;
            Powertrain = new Powertrain(spec);
            staticCompressionFront = spec.StaticAxleLoad(true) / spec.springFront;
            staticCompressionRear = spec.StaticAxleLoad(false) / spec.springRear;
            foreach (var w in wheels)
            {
                w.tire = new TireModel(spec.tire, 88f);
                w.brakeTemp = 300f;
                w.absFactor = 1f;
                w.omega = 0f;
                w.compression = w.lastCompression = w.front ? staticCompressionFront : staticCompressionRear;
            }
            // 車身放在 Ignore Raycast 圖層，懸吊射線只打賽道
            rayMask = ~(1 << 2);
        }

        float CenterOfMassZ()
        {
            float zf = wheels[0].hubLocal.z, zr = wheels[2].hubLocal.z;
            return Mathf.Lerp(zr, zf, spec.weightFront);
        }

        void OnEnable() => All.Add(this);
        void OnDisable() => All.Remove(this);

        float RestLength(Wheel w) => mountHeight + (w.front ? staticCompressionFront : staticCompressionRear);

        void FixedUpdate()
        {
            float dt = Time.fixedDeltaTime;
            var input = driver != null && !inputLocked ? driver.GetInput(this, dt) : default;
            if (inputLocked) input.brake = 1f;

            Vector3 localVel = transform.InverseTransformDirection(Body.linearVelocity);
            ForwardSpeed = localVel.z;
            float speed = Body.linearVelocity.magnitude;

            // ---- 換檔
            if (input.shiftUp) Powertrain.ShiftUp(Time.time);
            if (input.shiftDown) Powertrain.ShiftDown(Time.time);
            float rearOmega = (wheels[2].omega + wheels[3].omega) * 0.5f;
            if (autoGearbox && !inputLocked)
                Powertrain.AutoShift(rearOmega, input.throttle, input.brake, ForwardSpeed, Time.time);

            // 倒檔時油門/煞車對調（踩煞車 = 倒車）
            float throttle = input.throttle, brake = input.brake;
            if (Powertrain.gear < 0) { throttle = input.brake; brake = input.throttle; }
            // 停車時自動輕踩煞車，避免溜車
            if (throttle < 0.02f && brake < 0.02f && speed < 0.4f) brake = 0.3f;
            LastInput = new CarInput { throttle = throttle, brake = brake, steer = input.steer, drs = input.drs };

            // ---- 轉向（速度越快可用轉角越小，方便鍵盤操作）
            float steer = input.steer;
            if (steeringAssist)
            {
                float limit = Mathf.Lerp(1f, 0.28f, Mathf.InverseLerp(15f, 85f, speed));
                steer *= limit;
            }
            SteerInput = steer;
            float steerAngle = steer * spec.maxSteerAngle;
            float ack = spec.ackermann * Mathf.Abs(steerAngle) / spec.maxSteerAngle;
            wheels[0].steerAngle = steerAngle * (steerAngle > 0 ? 1f - ack * 0.3f : 1f + ack * 0.3f);
            wheels[1].steerAngle = steerAngle * (steerAngle > 0 ? 1f + ack * 0.3f : 1f - ack * 0.3f);
            wheels[2].steerAngle = wheels[3].steerAngle = 0f;

            // ---- DRS：在 DRS 區且按住才開，一踩煞車就關
            if (!drsAvailable || brake > 0.05f) DrsOpen = false;
            else if (input.drs) DrsOpen = true;

            // ---- 懸吊
            Vector3 up = transform.up;
            for (int i = 0; i < 4; i++) Suspension(wheels[i], up, dt);
            AntiRoll(wheels[0], wheels[1], spec.antiRollFront);
            AntiRoll(wheels[2], wheels[3], spec.antiRollRear);
            for (int i = 0; i < 4; i++)
            {
                var w = wheels[i];
                if (!w.grounded) continue;
                Vector3 mount = transform.TransformPoint(w.hubLocal + Vector3.up * mountHeight);
                Body.AddForceAtPosition(up * w.load, mount);
            }

            // ---- 驅動與煞車
            float tcThrottle = throttle * (1f - tcCut);
            float axleTorque = Powertrain.Step(tcThrottle, brake, rearOmega, !inputLocked, dt);
            float brakeTotal = spec.maxBrakeTorque * brake;
            float reflected = Powertrain.ReflectedInertiaPerWheel();
            float sub = dt / substeps;

            for (int i = 0; i < 4; i++)
            {
                var w = wheels[i];
                w.force = Vector2.zero;
                if (w.grounded)
                {
                    Quaternion steerRot = Quaternion.AngleAxis(w.steerAngle, up);
                    Vector3 n = w.hit.normal;
                    w.fwd = Vector3.ProjectOnPlane(steerRot * transform.forward, n).normalized;
                    w.right = Vector3.Cross(n, w.fwd);
                    w.contactPoint = w.hit.point;
                    Vector3 v = Body.GetPointVelocity(w.contactPoint);
                    w.vx = Vector3.Dot(v, w.fwd);
                    w.vy = Vector3.Dot(v, w.right);
                }
            }

            float R = spec.wheelRadius;
            for (int s = 0; s < substeps; s++)
            {
                // 限滑差速器：依兩輪轉速差分配扭力
                var rl = wheels[2]; var rr = wheels[3];
                float dOmega = rl.omega - rr.omega;
                float lockCap = spec.diffPreload + Mathf.Abs(axleTorque) * (axleTorque >= 0 ? spec.diffPowerLock : spec.diffCoastLock);
                float lockT = Mathf.Clamp(dOmega * 400f, -lockCap, lockCap);
                rl.driveTorque = axleTorque * 0.5f - lockT;
                rr.driveTorque = axleTorque * 0.5f + lockT;
                wheels[0].driveTorque = wheels[1].driveTorque = 0f;

                for (int i = 0; i < 4; i++)
                {
                    var w = wheels[i];
                    float inertia = (w.front ? spec.wheelInertiaFront : spec.wheelInertiaRear) + (w.front ? 0f : reflected);
                    float bias = w.front ? spec.brakeBias : 1f - spec.brakeBias;
                    float brakeT = brakeTotal * bias * 0.5f * BrakeEfficiency(w) * w.absFactor;
                    Vector2 f = Vector2.zero;
                    float kT = 0f;
                    if (w.grounded)
                    {
                        float grip = w.surface ? w.surface.grip : 1f;
                        float load = w.load;
                        if (w.surface && w.surface.rumble > 0f)
                            load *= 1f + w.surface.rumble * Mathf.Sin(w.rumblePhase);
                        f = w.tire.ComputeForce(w.vx, w.vy, w.omega * R, load, grip, sub);
                        kT = w.tire.LongitudinalStiffness(w.vx, load, R) * R;
                        if (w.surface && w.surface.rollingDrag > 0f && Mathf.Abs(w.vx) > 0.1f)
                            f.x -= Mathf.Sign(w.vx) * w.surface.rollingDrag * w.load;
                        if (Mathf.Abs(w.vx) > 0.1f) f.x -= Mathf.Sign(w.vx) * spec.rollingResistance * w.load;
                    }
                    // 隱式積分：把輪胎力對轉速的斜率放進分母，避免低速/高剛性時數值爆炸
                    float denom = inertia + sub * kT;
                    float omega = w.omega + sub * (w.driveTorque - f.x * R) / denom;
                    float brakeDelta = brakeT * sub / denom;
                    if (Mathf.Abs(omega) <= brakeDelta) omega = 0f;
                    else omega -= Mathf.Sign(omega) * brakeDelta;
                    w.omega = omega;
                    w.force += f / substeps;
                    w.brakeTemp += brakeT * Mathf.Abs(omega) * sub * 0.00025f;
                }
            }

            // ---- 套用輪胎力、更新溫度
            for (int i = 0; i < 4; i++)
            {
                var w = wheels[i];
                w.spinAngle += w.omega * dt * Mathf.Rad2Deg;
                float cool = (w.brakeTemp - 30f) * (0.01f + 0.0012f * speed);
                w.brakeTemp = Mathf.Clamp(w.brakeTemp - cool * dt, 30f, 1200f);
                if (!w.grounded) { w.tire.UpdateThermal(Vector2.zero, 0, 0, 0, 0, speed, dt); continue; }
                Vector3 F = w.fwd * w.force.x + w.right * w.force.y;
                Body.AddForceAtPosition(F, w.contactPoint);
                w.tire.UpdateThermal(w.force, w.vx, w.vy, w.omega * R, w.load, speed, dt);
                w.rumblePhase += Mathf.Abs(w.vx) * dt * 2.2f;
            }

            Assists(dt);
            Aerodynamics(localVel, dt);

            Vector3 acc = (Body.linearVelocity - lastVelocity) / dt;
            lastVelocity = Body.linearVelocity;
            LateralG = Mathf.Lerp(LateralG, Vector3.Dot(acc, transform.right) / 9.81f, 0.1f);
            LongitudinalG = Mathf.Lerp(LongitudinalG, Vector3.Dot(acc, transform.forward) / 9.81f, 0.1f);
        }

        float BrakeEfficiency(Wheel w)
        {
            // 碳纖維煞車：冷的時候咬不住，過熱會衰退
            float t = w.brakeTemp;
            float warm = Mathf.SmoothStep(0.55f, 1f, Mathf.InverseLerp(80f, spec.brakeOptimalTemp * 0.7f, t));
            float fade = 1f - 0.3f * Mathf.InverseLerp(1000f, 1200f, t);
            return warm * fade;
        }

        void Suspension(Wheel w, Vector3 up, float dt)
        {
            float rest = RestLength(w);
            Vector3 mount = transform.TransformPoint(w.hubLocal + Vector3.up * mountHeight);
            float castLen = rest + spec.wheelRadius + 0.05f;
            w.lastCompression = w.compression;
            if (Physics.Raycast(mount, -up, out w.hit, castLen, rayMask, QueryTriggerInteraction.Ignore))
            {
                float x = rest - (w.hit.distance - spec.wheelRadius);
                w.grounded = x > 0f;
                w.compression = Mathf.Max(0f, x);
                w.surface = LookupSurface(w.hit.collider);
            }
            else
            {
                w.grounded = false;
                w.compression = 0f;
                w.surface = null;
            }
            if (!w.grounded) { w.load = 0f; return; }

            float k = w.front ? spec.springFront : spec.springRear;
            float stat = w.front ? staticCompressionFront : staticCompressionRear;
            float spring = k * w.compression;
            float over = w.compression - (stat + spec.suspensionTravel);
            if (over > 0f) spring += spec.bumpStopStiffness * over;
            float vel = (w.compression - w.lastCompression) / dt;
            float damper = vel * (vel > 0f ? spec.damperBump : spec.damperRebound);
            w.load = Mathf.Max(0f, spring + damper);
        }

        void AntiRoll(Wheel l, Wheel r, float k)
        {
            if (!l.grounded && !r.grounded) return;
            float f = (l.compression - r.compression) * k;
            if (l.grounded) l.load = Mathf.Max(0f, l.load + f);
            if (r.grounded) r.load = Mathf.Max(0f, r.load - f);
        }

        TrackSurface LookupSurface(Collider c)
        {
            if (!c) return null;
            int id = c.GetInstanceID();
            if (!surfaceCache.TryGetValue(id, out var s))
            {
                s = c.GetComponent<TrackSurface>();
                surfaceCache[id] = s;
            }
            return s;
        }

        void Assists(float dt)
        {
            float peak = spec.tire.peakSlipRatio;
            // 循跡控制：後輪滑移率過大就收油
            float rearSlip = Mathf.Max(wheels[2].tire.slipRatio, wheels[3].tire.slipRatio);
            if (tractionControl && Powertrain.gear > 0)
            {
                float excess = Mathf.InverseLerp(peak * 1.1f, peak * 2.2f, rearSlip);
                tcCut = Mathf.MoveTowards(tcCut, excess, dt * (excess > tcCut ? 25f : 6f));
            }
            else tcCut = 0f;
            TcActivity = tcCut;

            // ABS：個別車輪鎖死前放鬆煞車
            float absAct = 0f;
            foreach (var w in wheels)
            {
                if (abs && w.grounded && Mathf.Abs(w.vx) > 3f)
                {
                    float slip = -w.tire.slipRatio;
                    float target = slip > peak * 1.3f ? 0.55f : 1f;
                    w.absFactor = Mathf.MoveTowards(w.absFactor, target, dt * 20f);
                }
                else w.absFactor = 1f;
                absAct = Mathf.Max(absAct, 1f - w.absFactor);
            }
            AbsActivity = absAct;
        }

        void Aerodynamics(Vector3 localVel, float dt)
        {
            float v = Mathf.Max(0f, localVel.z);
            float q = 0.5f * spec.airDensity * v * v;

            // 地面效應：車身越低下壓力越大（壓到底會失速）
            float avgComp = 0f, statAvg = (staticCompressionFront + staticCompressionRear) * 0.5f;
            int grounded = 0;
            foreach (var w in wheels) if (w.grounded) { avgComp += w.compression; grounded++; }
            avgComp = grounded > 0 ? avgComp / grounded : statAvg;
            float ride = spec.rideHeightRef - (avgComp - statAvg);
            float ground = 1f + spec.groundEffectGain * (spec.rideHeightRef - ride) / spec.rideHeightRef;
            if (ride < 0.008f) ground *= 0.85f;
            ground = Mathf.Clamp(ground, 0.7f, 1.4f);

            // 尾流：前方近距離有車 → 阻力變小，但「髒空氣」讓下壓力變少
            float tow = 0f;
            foreach (var other in All)
            {
                if (other == this) continue;
                Vector3 d = other.transform.position - transform.position;
                float ahead = Vector3.Dot(d, transform.forward);
                if (ahead < 2f || ahead > 70f) continue;
                float lateral = Mathf.Abs(Vector3.Dot(d, transform.right));
                if (lateral > 3.5f) continue;
                float strength = (1f - ahead / 70f) * (1f - lateral / 3.5f);
                tow = Mathf.Max(tow, strength);
            }
            SlipstreamFactor = tow;

            drsLerp = Mathf.MoveTowards(drsLerp, DrsOpen ? 1f : 0f, dt * 4f);
            float cla = spec.liftCoefArea * ground * (1f - 0.22f * tow);
            float front = cla * spec.aeroBalance;
            float rear = cla * (1f - spec.aeroBalance) * (1f - spec.drsDownforceLoss * drsLerp);
            Downforce = (front + rear) * q;

            Vector3 down = -transform.up;
            Vector3 fAxle = transform.TransformPoint(new Vector3(0f, 0.3f, wheels[0].hubLocal.z));
            Vector3 rAxle = transform.TransformPoint(new Vector3(0f, 0.3f, wheels[2].hubLocal.z));
            if (wheels[0].grounded || wheels[1].grounded) Body.AddForceAtPosition(down * front * q, fAxle);
            if (wheels[2].grounded || wheels[3].grounded) Body.AddForceAtPosition(down * rear * q, rAxle);

            float cda = spec.dragCoefArea * (1f - spec.drsDragReduction * drsLerp) * (1f - 0.35f * tow);
            Vector3 vel = Body.linearVelocity;
            float sp = vel.magnitude;
            if (sp > 0.5f)
            {
                Vector3 drag = -vel / sp * (0.5f * spec.airDensity * sp * sp * cda);
                Body.AddForceAtPosition(drag, transform.TransformPoint(new Vector3(0f, 0.45f, 0f)));
            }
        }

        void LateUpdate()
        {
            // 視覺：車輪位置（懸吊行程）、轉向、轉動、DRS、方向盤
            for (int i = 0; i < 4; i++)
            {
                var w = wheels[i];
                if (!w.steerPivot) continue;
                float stat = w.front ? staticCompressionFront : staticCompressionRear;
                float offset = w.grounded ? w.compression - stat : -0.02f;
                w.steerPivot.localPosition = w.hubLocal + Vector3.up * Mathf.Clamp(offset, -0.04f, 0.05f);
                w.steerPivot.localRotation = Quaternion.Euler(0f, w.steerAngle, 0f);
                if (w.spin) w.spin.localRotation = Quaternion.Euler(w.spinAngle % 360f, 0f, 0f);
            }
            if (drsFlap) drsFlap.localRotation = Quaternion.Euler(drsOpenAngle * drsLerp, 0f, 0f);
            if (steeringWheel)
                steeringWheel.localRotation = Quaternion.AngleAxis(-SteerInput * 90f, steeringAxis.normalized);
        }

        /// <summary>把車放回指定位置（重置 / 起跑格）。</summary>
        public void ResetTo(Vector3 position, Quaternion rotation)
        {
            Body.position = position;
            Body.rotation = rotation;
            transform.SetPositionAndRotation(position, rotation);
            Body.linearVelocity = Vector3.zero;
            Body.angularVelocity = Vector3.zero;
            lastVelocity = Vector3.zero;
            foreach (var w in wheels) { w.omega = 0f; w.tire.slipAngleLag = 0f; }
            Powertrain.gear = 1;
            DrsOpen = false;
        }

        public float TireTemp(int i) => wheels[i].tire.temperature;
        public float TireWear(int i) => wheels[i].tire.wear;
        public float BrakeTemp(int i) => wheels[i].brakeTemp;
    }
}
