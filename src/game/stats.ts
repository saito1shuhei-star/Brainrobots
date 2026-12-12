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
