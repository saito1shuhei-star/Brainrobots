import {
  AVIONICS,
  BATTERIES,
  COOLINGS,
  FRAMES,
  MOTORS,
  PROPULSORS,
  SENSORS,
  WEAPONS,
} from '../data/parts';
import type { ComputedStats, ControlProfile, Loadout } from './types';

export const MAX_CONTROL_LEVEL = 10;
export const FREE_TRAIN_EXP_GAIN = 25;
export const CALIBRATION_TOKEN_COST = 1;
export const CALIBRATION_EXP_GAIN = 80;
export const LEVEL_UP_TOKEN_COSTS = [1, 1, 2, 2, 2, 3, 3, 3, 4] as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getExpForNextLevel(level: number): number {
  if (level >= MAX_CONTROL_LEVEL) return 0;
  return Math.round(50 * Math.pow(1.32, level - 1));
}

export function getTokensForNextLevel(level: number): number {
  if (level >= MAX_CONTROL_LEVEL) return 0;
  return LEVEL_UP_TOKEN_COSTS[clamp(level - 1, 0, LEVEL_UP_TOKEN_COSTS.length - 1)];
}

export function computeStats(loadout: Loadout, control: ControlProfile): ComputedStats {
  const frame = FRAMES[loadout.frameId];
  const motor = MOTORS[loadout.motorId];
  const propulsor = PROPULSORS[loadout.propulsorId];
  const weapon = WEAPONS[loadout.weaponId];
  const sensor = SENSORS[loadout.sensorId];
  const avionics = AVIONICS[loadout.avionicsId];
  const battery = BATTERIES[loadout.batteryId];
  const cooling = COOLINGS[loadout.coolingId];

  const totalMass =
    frame.mass +
    motor.mass +
    propulsor.mass +
    weapon.mass +
    sensor.mass +
    avionics.mass +
    battery.mass +
    cooling.mass;
  const inertia = frame.inertiaBase + (totalMass - frame.mass) * 0.22;

  const level = clamp(Math.round(control.level), 1, MAX_CONTROL_LEVEL);
  const tuningNorm = clamp(control.tuning, 0, 100) / 100; // 0: 安定, 1: 機動
  const skillNorm = (level - 1) / (MAX_CONTROL_LEVEL - 1); // 0..1

  // 安定↔機動トレードオフ + FC/ジャイロ減衰補正
  const agilityFactor = 0.82 + tuningNorm * 0.46;
  const dampingFactor =
    1.24 - tuningNorm * 0.44 + skillNorm * 0.22 + avionics.dampingBonus;

  // 反動フィードフォワード補正率: Lv + フレーム + モーター + 推進器RCS + FC/ジャイロ + 電源フライホイール
  const baseMitigation = 0.1 + skillNorm * 0.54;
  const batteryStability = battery.stabilityBonus ?? 0;
  const recoilMitigation = clamp(
    baseMitigation +
      frame.stabilityBonus * 0.62 +
      motor.stabilityBonus * 0.48 +
      propulsor.rcsStabilityBonus * 0.52 +
      avionics.recoilMitigationBonus +
      batteryStability * 0.55,
    0.05,
    0.9,
  );

  // 姿勢安定度の自然復帰速度 (%/sec)
  const stabilityRecoveryRate =
    (11.5 +
      skillNorm * 17.5 +
      motor.stabilityBonus * 22 +
      propulsor.rcsStabilityBonus * 32 +
      avionics.stabilityRecoveryBonus +
      batteryStability * 26) *
    (1.16 - tuningNorm * 0.32);

  // モーター × プロペラ/ノズル シナジー計算
  const effectiveThrust = motor.baseThrust * propulsor.thrustMult;
  const effectiveTorque =
    motor.baseTorque * propulsor.torqueMult * (1 + avionics.turnResponseBonus);

  // 広大2D/3Dアリーナ (1400x1400) 向け推進・旋回スケール
  const thrustAccel = (effectiveThrust / totalMass) * 2.45 * agilityFactor;
  const turnAccel = (effectiveTorque / inertia) * 3.1 * (0.88 + tuningNorm * 0.36);
  const maxSpeed = clamp(thrustAccel / 1.48, 125, 360);

  const passiveElecDraw = sensor.powerDrawPassive + avionics.powerDrawPassive;
  const powerRegen = Math.max(
    4.5,
    battery.powerRegen + motor.powerAuxRegen - passiveElecDraw,
  );
  const coolingRate = cooling.coolingRate + (frame.coolingBonus ?? 0);

  const powerDrawMove = motor.powerDrawMove * propulsor.powerDrawMult;
  const heatMove = motor.heatMove * propulsor.heatMult;
  const moveStabilityPenalty =
    (motor.moveStabilityPenalty ?? 0) + (propulsor.moveStabilityPenalty ?? 0);

  const tuningRecoilMult = 0.78 + tuningNorm * 0.48;
  const recoilImpactEstimate =
    weapon.recoilTorque === 0
      ? 0
      : clamp(
          (weapon.recoilTorque / inertia) *
            1.15 *
            (1 - recoilMitigation) *
            tuningRecoilMult,
          1.0,
          48,
        );

  return {
    totalMass,
    inertia,
    maxHp: frame.maxHp,
    armorMitigation: frame.armorMitigation,
    effectiveThrust,
    thrustAccel,
    turnAccel,
    maxSpeed,
    maxPower: battery.maxPower,
    powerRegen,
    heatCapacity: cooling.heatCapacity,
    coolingRate,
    controlSkillFactor: skillNorm,
    recoilMitigation,
    dampingFactor,
    agilityFactor,
    stabilityRecoveryRate,
    recoilImpactEstimate,
    powerDrawMove,
    heatMove,
    overheatRecoveryRatio: cooling.overheatRecoveryRatio,
    evasionSpreadPenalty: frame.evasionSpreadPenalty ?? 0,
    moveStabilityPenalty,
    leadAccuracyBonus: sensor.leadAccuracyBonus,
    spreadReduction: sensor.spreadReduction,
    aimAssistConeBonus: sensor.aimAssistConeBonus,
    stealthCounter: sensor.stealthCounter,
    homingBonus: sensor.homingBonus,
    overdriveChargeMult: avionics.overdriveChargeMult,
    boostEfficiency: battery.boostEfficiency,
    frameRadius: frame.radius,
    frameShape: frame.shape,
  };
}

export type DampingRegime = 'underdamped' | 'optimal' | 'critical' | 'overdamped';

export interface EngineeringTelemetry {
  // 1. 構造・剛体力学
  massKg: number;
  inertiaKgM2: number;
  thrustN: number;
  thrustToWeight: number;
  linearAccelMs2: number;
  maxSpeedMs: number;
  recoilImpulseNs: number;
  recoilDeltaVMs: number;
  recoilAlphaRadS2: number;

  // 2. 古典制御工学（2次系回転運動方程式 I·θ̈ + Kd·θ̇ + Kp·θ = τ）
  kpPerInertia: number;
  kdPerInertia: number;
  kpNmPerRad: number;
  kdNmsPerRad: number;
  naturalFreqRadS: number;
  naturalFreqHz: number;
  dampingRatio: number;
  dampingRegime: DampingRegime;
  dampingRegimeLabel: string;
  settlingTimeSec: number;
  overshootPct: number;
  feedforwardRejectPct: number;

  // 3. 熱力学・伝熱収支
  heatCapacityC: number;
  coolingRateCs: number;
  weaponHeatRateCs: number;
  moveHeatRateCs: number;
  netFireHeatRateCs: number;
  thermalTimeConstSec: number;
  sustainedFireHeatSec: number | null; // null = 熱平衡（過熱せず連続射撃可）

  // 4. 電力収支
  maxPowerCap: number;
  grossPowerGen: number;
  passiveElecDraw: number;
  netPowerRegen: number;
  weaponPowerRate: number;
  movePowerDraw: number;
  sustainedFirePowerSec: number | null; // null = 電力収支黒字
}

export function computeEngineeringTelemetry(
  loadout: Loadout,
  control: ControlProfile,
): EngineeringTelemetry {
  const stats = computeStats(loadout, control);
  const motor = MOTORS[loadout.motorId];
  const weapon = WEAPONS[loadout.weaponId];
  const sensor = SENSORS[loadout.sensorId];
  const avionics = AVIONICS[loadout.avionicsId];
  const battery = BATTERIES[loadout.batteryId];

  const massKg = stats.totalMass;
  const inertiaKgM2 = stats.inertia;
  const thrustN = stats.effectiveThrust;
  const thrustToWeight = thrustN / (massKg * 9.81);
  const linearAccelMs2 = stats.thrustAccel * 0.1;
  const maxSpeedMs = stats.maxSpeed * 0.1;
  const recoilImpulseNs = weapon.recoilImpulse;
  const recoilDeltaVMs = (recoilImpulseNs / massKg) * 0.1;
  const recoilAlphaRadS2 =
    weapon.recoilTorque === 0
      ? 0
      : (weapon.recoilTorque / inertiaKgM2) * (1 - stats.recoilMitigation);

  // physics.ts の姿勢 PD ループと完全一致する2次系パラメータ
  const kpPerInertia = 28 + stats.controlSkillFactor * 16;
  const kdPerInertia = (6.8 + stats.controlSkillFactor * 2.5) * stats.dampingFactor;
  const kpNmPerRad = kpPerInertia * inertiaKgM2;
  const kdNmsPerRad = kdPerInertia * inertiaKgM2;
  const naturalFreqRadS = Math.sqrt(kpPerInertia);
  const naturalFreqHz = naturalFreqRadS / (Math.PI * 2);
  const dampingRatio = kdPerInertia / (2 * naturalFreqRadS);

  let dampingRegime: DampingRegime;
  let dampingRegimeLabel: string;
  if (dampingRatio < 0.68) {
    dampingRegime = 'underdamped';
    dampingRegimeLabel = '不足減衰（振動・機敏）';
  } else if (dampingRatio < 0.92) {
    dampingRegime = 'optimal';
    dampingRegimeLabel = '最適減衰（高応答・小振動）';
  } else if (dampingRatio <= 1.08) {
    dampingRegime = 'critical';
    dampingRegimeLabel = '臨界減衰（無振動・最速収束）';
  } else {
    dampingRegime = 'overdamped';
    dampingRegimeLabel = '過減衰（無振動・重厚安定）';
  }

  const overshootPct =
    dampingRatio < 1
      ? Math.exp((-Math.PI * dampingRatio) / Math.sqrt(1 - dampingRatio * dampingRatio)) * 100
      : 0;
  // 2%整定時間の近似（過減衰では遅い極 s = -ωn(ζ - √(ζ²-1)) を使う）
  const dominantDecay =
    dampingRatio <= 1
      ? Math.max(0.1, dampingRatio * naturalFreqRadS)
      : Math.max(
          0.1,
          naturalFreqRadS * (dampingRatio - Math.sqrt(dampingRatio * dampingRatio - 1)),
        );
  const settlingTimeSec = 4 / dominantDecay;
  const feedforwardRejectPct = Math.round(stats.recoilMitigation * 100);

  // 熱収支
  const weaponHeatRateCs = weapon.heatPerShot / Math.max(0.05, weapon.fireInterval);
  const netFireHeatRateCs = weaponHeatRateCs - stats.coolingRate;
  const thermalTimeConstSec = stats.heatCapacity / Math.max(0.5, stats.coolingRate);
  const sustainedFireHeatSec =
    netFireHeatRateCs > 0.15 ? stats.heatCapacity / netFireHeatRateCs : null;

  // 電力収支
  const grossPowerGen = battery.powerRegen + motor.powerAuxRegen;
  const passiveElecDraw = sensor.powerDrawPassive + avionics.powerDrawPassive;
  const weaponPowerRate = weapon.powerPerShot / Math.max(0.05, weapon.fireInterval);
  const netPowerDrainFire = weaponPowerRate - stats.powerRegen;
  const sustainedFirePowerSec =
    netPowerDrainFire > 0.15 ? stats.maxPower / netPowerDrainFire : null;

  return {
    massKg,
    inertiaKgM2,
    thrustN,
    thrustToWeight,
    linearAccelMs2,
    maxSpeedMs,
    recoilImpulseNs,
    recoilDeltaVMs,
    recoilAlphaRadS2,
    kpPerInertia,
    kdPerInertia,
    kpNmPerRad,
    kdNmsPerRad,
    naturalFreqRadS,
    naturalFreqHz,
    dampingRatio,
    dampingRegime,
    dampingRegimeLabel,
    settlingTimeSec,
    overshootPct,
    feedforwardRejectPct,
    heatCapacityC: stats.heatCapacity,
    coolingRateCs: stats.coolingRate,
    weaponHeatRateCs,
    moveHeatRateCs: stats.heatMove,
    netFireHeatRateCs,
    thermalTimeConstSec,
    sustainedFireHeatSec,
    maxPowerCap: stats.maxPower,
    grossPowerGen,
    passiveElecDraw,
    netPowerRegen: stats.powerRegen,
    weaponPowerRate,
    movePowerDraw: stats.powerDrawMove,
    sustainedFirePowerSec,
  };
}
