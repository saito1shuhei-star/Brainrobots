import { FRAMES, PROPULSIONS, THERMALS, WEAPONS } from '../data/parts';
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
  const propulsion = PROPULSIONS[loadout.propulsionId];
  const weapon = WEAPONS[loadout.weaponId];
  const thermal = THERMALS[loadout.thermalId];

  const totalMass = frame.mass + propulsion.mass + weapon.mass + thermal.mass;
  const inertia = frame.inertiaBase + (totalMass - frame.mass) * 0.22;

  const level = clamp(Math.round(control.level), 1, MAX_CONTROL_LEVEL);
  const tuningNorm = clamp(control.tuning, 0, 100) / 100; // 0: 安定, 1: 機動
  const skillNorm = (level - 1) / (MAX_CONTROL_LEVEL - 1); // 0..1

  // 安定↔機動トレードオフ
  const agilityFactor = 0.82 + tuningNorm * 0.46;
  const dampingFactor = 1.24 - tuningNorm * 0.44 + skillNorm * 0.22;

  // 反動フィードフォワード補正率: Lv.1=10% → Lv.10=68% + フレーム/RCS/フライホイールボーナス
  const baseMitigation = 0.1 + skillNorm * 0.58;
  const thermalStability = thermal.stabilityBonus ?? 0;
  const recoilMitigation = clamp(
    baseMitigation +
      frame.stabilityBonus * 0.65 +
      propulsion.rcsStabilityBonus * 0.55 +
      thermalStability * 0.55,
    0.05,
    0.88,
  );

  // 姿勢安定度の自然復帰速度 (%/sec)
  const stabilityRecoveryRate =
    (11.5 +
      skillNorm * 17.5 +
      propulsion.rcsStabilityBonus * 34 +
      thermalStability * 28) *
    (1.16 - tuningNorm * 0.32);

  // 広大2D/3Dアリーナ (1400x1400) 向け推進・旋回スケール
  const thrustAccel = (propulsion.thrust / totalMass) * 2.45 * agilityFactor;
  const turnAccel = (propulsion.torque / inertia) * 3.1 * (0.88 + tuningNorm * 0.36);
  const maxSpeed = clamp(thrustAccel / 1.48, 125, 335);

  const powerRegen = thermal.powerRegen + propulsion.powerAuxRegen;
  const coolingRate = thermal.coolingRate + (frame.coolingBonus ?? 0);
  const tuningRecoilMult = 0.78 + tuningNorm * 0.48;
  const recoilImpactEstimate =
    weapon.recoilTorque === 0
      ? 0
      : clamp(
          (weapon.recoilTorque / inertia) * 1.15 * (1 - recoilMitigation) * tuningRecoilMult,
          1.2,
          48,
        );

  return {
    totalMass,
    inertia,
    maxHp: frame.maxHp,
    armorMitigation: frame.armorMitigation,
    thrustAccel,
    turnAccel,
    maxSpeed,
    maxPower: thermal.maxPower,
    powerRegen,
    heatCapacity: thermal.heatCapacity,
    coolingRate,
    controlSkillFactor: skillNorm,
    recoilMitigation,
    dampingFactor,
    agilityFactor,
    stabilityRecoveryRate,
    recoilImpactEstimate,
    powerDrawMove: propulsion.powerDrawMove,
    heatMove: propulsion.heatMove,
    overheatRecoveryRatio: thermal.overheatRecoveryRatio,
    evasionSpreadPenalty: frame.evasionSpreadPenalty ?? 0,
    moveStabilityPenalty: propulsion.moveStabilityPenalty ?? 0,
    frameRadius: frame.radius,
    frameShape: frame.shape,
  };
}
