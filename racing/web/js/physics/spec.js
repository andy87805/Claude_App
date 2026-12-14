// 一台現代方程式賽車的物理參數（與 Unity 版 VehicleSpec.cs 相同）。
// 單位：公尺、公斤、牛頓、秒；角度用度。

export function tireParams() {
  return {
    mu: 1.80, // 名目負載下的峰值摩擦係數（熱胎）
    muLongScale: 1.05,
    nominalLoad: 3000,
    loadSensitivity: 0.14,
    peakSlipRatio: 0.085,
    peakSlipAngle: 0.095, // rad（約 5.4°）
    shapeC: 1.45,
    relaxationLength: 0.25,
    optimalTemp: 100,
    tempWindow: 28,
    tempGripLoss: 0.07,
    wearGripLoss: 0.15,
    heatFromSlip: 0.0054,
    heatFromLoad: 0.00000245,
    coolBase: 0.004,
    coolSpeed: 0.00015,
    wearRate: 2.2e-8,
    ambientTemp: 26,
  };
}

// 轉速 → 扭力（N·m）。峰值約 10500 rpm。關鍵影格之間用零切線的 Hermite 曲線（同 Unity 的 AnimationCurve）
const TORQUE = [
  [0, 150], [4000, 300], [6000, 390], [8000, 470], [9500, 520], [10500, 532], [11500, 505], [12500, 440], [13000, 0],
];

export function torqueAt(rpm) {
  if (rpm <= TORQUE[0][0]) return TORQUE[0][1];
  for (let i = 1; i < TORQUE.length; i++) {
    const [t1, v1] = TORQUE[i];
    if (rpm <= t1) {
      const [t0, v0] = TORQUE[i - 1];
      const t = (rpm - t0) / (t1 - t0);
      return v0 + (v1 - v0) * t * t * (3 - 2 * t);
    }
  }
  return TORQUE[TORQUE.length - 1][1];
}

export function vehicleSpec() {
  return {
    // 車體
    mass: 800,
    centerOfMassHeight: 0.28,
    weightFront: 0.45,
    inertia: { pitch: 1150, yaw: 1300, roll: 260 },
    // 懸吊（每輪等效）
    springFront: 210000,
    springRear: 170000,
    damperBump: 6500,
    damperRebound: 9000,
    antiRollFront: 160000,
    antiRollRear: 90000,
    suspensionTravel: 0.045,
    bumpStopStiffness: 2.0e6,
    // 輪胎與車輪
    wheelRadius: 0.36,
    wheelInertiaFront: 1.0,
    wheelInertiaRear: 1.3,
    maxSteerAngle: 21,
    ackermann: 0.25,
    tire: tireParams(),
    // 引擎（1.6L V6 渦輪混合動力）
    idleRpm: 4000,
    maxRpm: 12500,
    engineInertia: 0.06,
    engineBrakeTorque: 55,
    drivetrainEfficiency: 0.93,
    launchRpm: 9500,
    // 變速箱（8 速無段換檔）
    gearRatios: [3.05, 2.42, 2.0, 1.71, 1.48, 1.29, 1.12, 0.93],
    finalDrive: 5.15,
    shiftTime: 0.03,
    autoUpshiftRpm: 12000,
    autoDownshiftRpm: 8200,
    // 差速器（限滑）
    diffPreload: 120,
    diffPowerLock: 0.35,
    diffCoastLock: 0.25,
    // ERS（MGU-K）
    ersPower: 120000,
    ersHarvestPower: 120000,
    ersCapacity: 4.0e6,
    // 煞車（碳纖維）
    maxBrakeTorque: 15000,
    brakeBias: 0.57,
    brakeOptimalTemp: 600,
    // 空氣力學
    airDensity: 1.2,
    liftCoefArea: 4.8,
    dragCoefArea: 1.2,
    aeroBalance: 0.42,
    drsDragReduction: 0.16,
    drsDownforceLoss: 0.2,
    rideHeightRef: 0.035,
    groundEffectGain: 0.35,
    rollingResistance: 0.012,
  };
}

export const staticAxleLoad = (spec, front) => spec.mass * 9.81 * (front ? spec.weightFront : 1 - spec.weightFront) * 0.5;

// 路面：抓地力、滾動阻力、路緣石震動
export const SURFACES = {
  asphalt: { kind: 'asphalt', grip: 1, rollingDrag: 0, rumble: 0 },
  kerb: { kind: 'kerb', grip: 0.9, rollingDrag: 0.005, rumble: 0.18 },
  apron: { kind: 'apron', grip: 0.93, rollingDrag: 0.005, rumble: 0 },
  grass: { kind: 'grass', grip: 0.5, rollingDrag: 0.06, rumble: 0.06 },
  gravel: { kind: 'gravel', grip: 0.42, rollingDrag: 0.32, rumble: 0.12 },
};

export function surfaceForMesh(name) {
  if (/^(Road|StartLine|GridBox)/.test(name)) return SURFACES.asphalt;
  if (/^Kerb/.test(name)) return SURFACES.kerb;
  if (/^Apron/.test(name)) return SURFACES.apron;
  if (/^(Grass|Terrain)/.test(name)) return SURFACES.grass;
  if (/^Gravel/.test(name)) return SURFACES.gravel;
  return null;
}
