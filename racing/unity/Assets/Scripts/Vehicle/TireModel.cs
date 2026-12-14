using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 輪胎模型：簡化 Pacejka「Magic Formula」+ 正規化合成滑移（摩擦圓）
    /// + 負載敏感度 + 溫度窗口 + 磨耗 + 鬆弛長度。
    /// 純 C# 類別（不是 MonoBehaviour），方便單獨測試。
    /// </summary>
    public class TireModel
    {
        readonly TireParams p;
        readonly float magicB;

        public float temperature;   // °C
        public float wear;          // 0 = 全新，1 = 磨光
        public float slipAngleLag;  // 經過鬆弛長度延遲的側滑角（rad）

        // 最近一次的輸出（給特效/音效/HUD 用）
        public float slipRatio, slipAngle, combinedSlip, gripFactor = 1f;

        public TireModel(TireParams parameters, float startTemp = 85f)
        {
            p = parameters;
            // 讓 Magic Formula 的峰值剛好落在正規化滑移 s = 1
            magicB = Mathf.Tan(Mathf.PI / (2f * p.shapeC));
            temperature = startTemp;
        }

        public float PeakMu(float load)
        {
            float mu = p.mu * (1f - p.loadSensitivity * (load - p.nominalLoad) / p.nominalLoad);
            return Mathf.Max(0.5f, mu);
        }

        float MagicCurve(float s) => Mathf.Sin(p.shapeC * Mathf.Atan(magicB * s));

        /// <summary>
        /// 計算輪胎力（接地面座標）。
        /// vx：沿輪胎方向的接地點速度；vy：側向速度；omegaR：輪速 × 半徑；load：垂直負載；
        /// surfaceGrip：路面抓地係數。回傳 (Fx, Fy)。
        /// </summary>
        public Vector2 ComputeForce(float vx, float vy, float omegaR, float load, float surfaceGrip, float dt)
        {
            if (load <= 0f)
            {
                slipRatio = slipAngle = combinedSlip = 0f;
                return Vector2.zero;
            }

            float absVx = Mathf.Abs(vx);
            // 低速時分母加下限，避免滑移率爆衝
            slipRatio = (omegaR - vx) / Mathf.Max(absVx, 3.0f);
            float targetAngle = Mathf.Atan2(vy, Mathf.Max(absVx, 4.0f));
            float k = Mathf.Clamp01((absVx + 2f) * dt / p.relaxationLength);
            slipAngleLag += (targetAngle - slipAngleLag) * k;
            slipAngle = slipAngleLag;

            float sx = slipRatio / p.peakSlipRatio;
            float sy = Mathf.Tan(slipAngle) / Mathf.Tan(p.peakSlipAngle);
            float s = Mathf.Sqrt(sx * sx + sy * sy);
            combinedSlip = s;
            if (s < 1e-6f) return Vector2.zero;

            gripFactor = ThermalGrip() * (1f - p.wearGripLoss * wear) * surfaceGrip;
            float mu = PeakMu(load) * gripFactor;
            float f = mu * load * MagicCurve(s);
            float fx = f * (sx / s) * p.muLongScale;
            float fy = -f * (sy / s);
            return new Vector2(fx, fy);
        }

        /// <summary>縱向力對輪速的斜率（隱式積分用，保持數值穩定）。</summary>
        public float LongitudinalStiffness(float vx, float load, float wheelRadius)
        {
            float mu = PeakMu(load) * gripFactor;
            float slope = mu * load * magicB * p.shapeC / p.peakSlipRatio; // dF/dκ 於 κ=0
            return slope * wheelRadius / Mathf.Max(Mathf.Abs(vx), 3.0f);
        }

        public float ThermalGrip()
        {
            float d = (temperature - p.optimalTemp) / p.tempWindow;
            return Mathf.Clamp(1f - p.tempGripLoss * d * d, 0.72f, 1f);
        }

        /// <summary>依照滑移功率與負載加熱，依速度散熱。</summary>
        public void UpdateThermal(Vector2 force, float vx, float vy, float omegaR, float load, float speed, float dt)
        {
            float slipVelX = omegaR - vx;
            float slipPower = Mathf.Abs(force.x * slipVelX) + Mathf.Abs(force.y * vy);
            float heat = slipPower * p.heatFromSlip + load * speed * p.heatFromLoad * 1000f;
            float cool = (temperature - p.ambientTemp) * (p.coolBase + p.coolSpeed * speed);
            temperature += (heat * 0.001f - cool) * dt;
            temperature = Mathf.Clamp(temperature, p.ambientTemp - 5f, 160f);
            wear = Mathf.Clamp01(wear + slipPower * p.wearRate * dt);
        }
    }
}
