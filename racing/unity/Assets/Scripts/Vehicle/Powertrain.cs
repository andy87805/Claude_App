using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 動力總成：引擎（扭力曲線、斷油、引擎煞車）、離合器（起步打滑）、
    /// 8 速無段換檔變速箱、ERS 電能部署與回收。純 C# 類別。
    /// </summary>
    public class Powertrain
    {
        readonly VehicleSpec spec;

        public int gear = 1;           // -1 倒檔、0 空檔、1..8
        public float rpm;
        public float ersEnergy;        // J
        public bool ersDeploying, ersHarvesting;
        public bool limiter;
        public bool clutchSlipping;
        public float shiftTimer;
        public int lastShiftDirection; // 給音效：+1 升檔、-1 降檔
        public float lastShiftTime = -10f;
        float notStoppedSince;

        const float ReverseRatio = 3.2f;
        const float RadToRpm = 60f / (2f * Mathf.PI);

        public Powertrain(VehicleSpec s)
        {
            spec = s;
            rpm = s.idleRpm;
            ersEnergy = s.ersCapacity * 0.85f;
        }

        public int GearCount => spec.gearRatios.Length;
        public bool Shifting => shiftTimer > 0f;

        public float TotalRatio(int g)
        {
            if (g == 0) return 0f;
            if (g < 0) return -ReverseRatio * spec.finalDrive;
            return spec.gearRatios[Mathf.Clamp(g - 1, 0, spec.gearRatios.Length - 1)] * spec.finalDrive;
        }

        public float CurrentRatio => TotalRatio(gear);

        public void ShiftUp(float time)
        {
            if (gear >= GearCount || Shifting) return;
            gear = gear < 0 ? 0 : gear + 1;
            BeginShift(+1, time);
        }

        public void ShiftDown(float time)
        {
            if (gear <= -1 || Shifting) return;
            gear--;
            BeginShift(-1, time);
        }

        void BeginShift(int dir, float time)
        {
            shiftTimer = spec.shiftTime;
            lastShiftDirection = dir;
            lastShiftTime = time;
        }

        /// <summary>自動換檔邏輯（含倒檔：停住時持續踩煞車會切到倒檔）。</summary>
        public void AutoShift(float axleOmega, float throttle, float brake, float forwardSpeed, float time)
        {
            if (Shifting) return;
            bool stoppedOnBrake = forwardSpeed < 0.5f && brake > 0.5f && throttle < 0.05f;
            if (!stoppedOnBrake) notStoppedSince = time;
            bool wantReverse = stoppedOnBrake && time - notStoppedSince > 0.6f;  // 停住後持續踩煞車 0.6 秒才進倒檔
            if (gear > 0)
            {
                float r = rpm;
                if (r > spec.autoUpshiftRpm && gear < GearCount) ShiftUp(time);
                else if (gear > 1)
                {
                    float lower = Mathf.Abs(axleOmega) * RadToRpm * TotalRatio(gear - 1);
                    if (r < spec.autoDownshiftRpm && lower < spec.maxRpm - 600f) ShiftDown(time);
                }
                if (wantReverse) { gear = -1; BeginShift(-1, time); }
            }
            else if (gear <= 0)
            {
                if (throttle > 0.1f && forwardSpeed > -0.5f) { gear = 1; BeginShift(+1, time); }
                else if (gear == 0 && wantReverse) { gear = -1; BeginShift(-1, time); }
            }
        }

        /// <summary>
        /// 每個物理步更新引擎轉速，回傳傳到後軸的總扭力（N·m，正 = 前進方向）。
        /// axleOmega：後輪平均角速度（rad/s）。
        /// </summary>
        public float Step(float throttle, float brake, float axleOmega, bool allowErs, float dt)
        {
            if (shiftTimer > 0f) shiftTimer -= dt;
            float ratio = CurrentRatio;
            float wheelRpm = axleOmega * RadToRpm;
            float rpmFromWheels = Mathf.Abs(wheelRpm * ratio);

            // 離合器：轉速太低時打滑，引擎維持在起步轉速
            float engageRpm = spec.idleRpm * 1.6f;
            clutchSlipping = gear == 0 || rpmFromWheels < engageRpm;
            if (clutchSlipping)
            {
                float target = Mathf.Lerp(spec.idleRpm, spec.launchRpm, throttle);
                if (gear == 0) target = Mathf.Lerp(spec.idleRpm, spec.maxRpm, throttle);
                target = Mathf.Max(target, rpmFromWheels);
                rpm = Mathf.MoveTowards(rpm, target, 40000f * dt);
            }
            else
            {
                rpm = rpmFromWheels;
            }

            limiter = rpm >= spec.maxRpm;
            float effThrottle = (Shifting || limiter) ? 0f : throttle;
            float drive = spec.torqueCurve.Evaluate(rpm) * effThrottle;
            float engineBrake = (1f - throttle) * spec.engineBrakeTorque * (rpm / spec.maxRpm);
            float engineOmega = Mathf.Max(rpm / RadToRpm, 100f);

            // ERS：全油門時部署，煞車/收油時回收
            ersDeploying = allowErs && effThrottle > 0.92f && ersEnergy > 0f && gear > 0;
            ersHarvesting = !ersDeploying && (brake > 0.05f || throttle < 0.05f) && gear > 0 && rpmFromWheels > 3000f
                            && ersEnergy < spec.ersCapacity;
            float ersTorque = 0f;
            if (ersDeploying)
            {
                ersTorque = Mathf.Min(spec.ersPower / engineOmega, 220f);
                ersEnergy -= ersTorque * engineOmega * dt;
            }
            else if (ersHarvesting)
            {
                float harvest = spec.ersHarvestPower * Mathf.Clamp01(brake * 1.2f + 0.25f);
                float t = Mathf.Min(harvest / engineOmega, 220f);
                ersTorque = -t;
                ersEnergy += t * engineOmega * dt * 0.9f;
            }
            ersEnergy = Mathf.Clamp(ersEnergy, 0f, spec.ersCapacity);

            if (gear == 0) return 0f;
            float engineTorque = drive - engineBrake + ersTorque;
            if (clutchSlipping && rpmFromWheels < 1f && throttle < 0.05f) engineTorque = 0f; // 停住不動時不拖曳
            return engineTorque * ratio * spec.drivetrainEfficiency;
        }

        /// <summary>引擎轉動慣量反映到單一後輪的等效值。</summary>
        public float ReflectedInertiaPerWheel()
        {
            if (gear == 0 || clutchSlipping) return 0f;
            float r = CurrentRatio;
            return spec.engineInertia * r * r * 0.5f;
        }
    }
}
