using System;
using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 一台現代方程式賽車的物理參數（數值接近真實賽車的公開資料量級）。
    /// 單位：公尺、公斤、牛頓、秒；角度用度。
    /// </summary>
    [Serializable]
    public class VehicleSpec
    {
        [Header("車體")]
        public float mass = 800f;                       // 含車手
        public float centerOfMassHeight = 0.28f;
        [Range(0.3f, 0.6f)] public float weightFront = 0.45f;   // 前軸重量分配
        public Vector3 inertia = new Vector3(1150f, 1300f, 260f); // 俯仰、偏航、側傾

        [Header("懸吊（每輪等效）")]
        public float springFront = 210000f;             // N/m
        public float springRear = 170000f;
        public float damperBump = 6500f;                 // N·s/m
        public float damperRebound = 9000f;
        public float antiRollFront = 160000f;            // N/m
        public float antiRollRear = 90000f;
        public float suspensionTravel = 0.045f;          // 最大壓縮行程
        public float bumpStopStiffness = 2.0e6f;

        [Header("輪胎與車輪")]
        public float wheelRadius = 0.36f;
        public float wheelInertiaFront = 1.0f;           // kg·m²
        public float wheelInertiaRear = 1.3f;
        public float maxSteerAngle = 21f;                // 輪胎最大轉角
        public float ackermann = 0.25f;
        public TireParams tire = new TireParams();

        [Header("引擎（1.6L V6 渦輪混合動力）")]
        public AnimationCurve torqueCurve = DefaultTorqueCurve();
        public float idleRpm = 4000f;
        public float maxRpm = 12500f;                    // 斷油轉速
        public float engineInertia = 0.06f;
        public float engineBrakeTorque = 55f;
        public float drivetrainEfficiency = 0.93f;
        public float launchRpm = 9500f;

        [Header("變速箱（8 速無段換檔）")]
        public float[] gearRatios = { 3.05f, 2.42f, 2.00f, 1.71f, 1.48f, 1.29f, 1.12f, 0.93f };
        public float finalDrive = 5.15f;
        public float shiftTime = 0.03f;
        public float autoUpshiftRpm = 12000f;
        public float autoDownshiftRpm = 8200f;

        [Header("差速器（限滑）")]
        public float diffPreload = 120f;                 // N·m
        public float diffPowerLock = 0.35f;              // 依輸入扭力的鎖定比例
        public float diffCoastLock = 0.25f;

        [Header("ERS 能量回收（MGU-K）")]
        public float ersPower = 120000f;                 // W
        public float ersHarvestPower = 120000f;
        public float ersCapacity = 4.0e6f;               // J

        [Header("煞車（碳纖維）")]
        public float maxBrakeTorque = 15000f;            // 四輪合計 N·m
        [Range(0.4f, 0.7f)] public float brakeBias = 0.57f;
        public float brakeOptimalTemp = 600f;            // °C

        [Header("空氣力學")]
        public float airDensity = 1.2f;
        public float liftCoefArea = 4.8f;                // C_L·A（下壓力）
        public float dragCoefArea = 1.20f;               // C_D·A
        [Range(0.3f, 0.55f)] public float aeroBalance = 0.42f; // 前軸下壓力比例
        public float drsDragReduction = 0.16f;           // DRS 開啟時阻力減少比例
        public float drsDownforceLoss = 0.20f;           // DRS 開啟時後軸下壓力損失
        public float rideHeightRef = 0.035f;             // 地面效應參考車身高度
        public float groundEffectGain = 0.35f;
        public float rollingResistance = 0.012f;

        public static AnimationCurve DefaultTorqueCurve()
        {
            // 轉速 → 扭力（N·m）。峰值約 10500 rpm、約 585 kW（不含 ERS）
            return new AnimationCurve(
                new Keyframe(0f, 150f),
                new Keyframe(4000f, 300f),
                new Keyframe(6000f, 390f),
                new Keyframe(8000f, 470f),
                new Keyframe(9500f, 520f),
                new Keyframe(10500f, 532f),
                new Keyframe(11500f, 505f),
                new Keyframe(12500f, 440f),
                new Keyframe(13000f, 0f));
        }

        public float StaticAxleLoad(bool front) => mass * 9.81f * (front ? weightFront : 1f - weightFront) * 0.5f;
    }

    [Serializable]
    public class TireParams
    {
        public float mu = 1.80f;            // 名目負載下的峰值摩擦係數（熱胎）
        public float muLongScale = 1.05f;   // 縱向抓地力略高
        public float nominalLoad = 3000f;   // N
        public float loadSensitivity = 0.14f;
        public float peakSlipRatio = 0.085f;
        public float peakSlipAngle = 0.095f;  // rad（約 5.4°）
        public float shapeC = 1.45f;        // Pacejka C：越大滑動後掉越多
        public float relaxationLength = 0.25f;
        public float optimalTemp = 100f;    // °C
        public float tempWindow = 28f;
        public float tempGripLoss = 0.07f;
        public float wearGripLoss = 0.15f;
        public float heatFromSlip = 0.0054f;
        public float heatFromLoad = 0.00000245f;
        public float coolBase = 0.004f;
        public float coolSpeed = 0.00015f;
        public float wearRate = 2.2e-8f;
        public float ambientTemp = 26f;
    }
}
