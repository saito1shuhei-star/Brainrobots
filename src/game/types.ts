export type FrameId =
  | 'alli_std'
  | 'beast_quad'
  | 'insect_mantis'
  | 'cfrp_light'
  | 'sic_heavy'
  | 'stealth_comp'
  | 'gyro_frame'
  | 'orbital_ti';

export type MotorId =
  | 'bldc_outrunner'
  | 'high_kv_race'
  | 'axial_flux'
  | 'halbach_servo'
  | 'micro_turboshaft'
  | 'pde_combustor'
  | 'hall_ion_core';

export type PropulsorId =
  | 'ducted_quad_fan'
  | 'triblade_carbon'
  | 'coaxial_contra'
  | 'impeller_rcs_pack'
  | 'vector_nozzle_3d'
  | 'ion_grid_emitter';

export type WeaponId =
  | 'autocannon_20'
  | 'burst_127'
  | 'flechette_pod'
  | 'gau19_rotary'
  | 'airburst_30'
  | 'apkws_rocket'
  | 'fpv_bomblet'
  | 'coilgun_35'
  | 'mam_l_glide'
  | 'lancet_loiter'
  | 'ba7_tandem'
  | 'brimstone_salvo'
  | 'micro_missile'
  | 'spike_nlos'
  | 'pulse_laser'
  | 'ew_hpm_emitter';

export type SensorId =
  | 'eoir_std'
  | 'flir_wide'
  | 'aesa_radar'
  | 'laser_designator'
  | 'neural_fcs';

export type AvionicsId =
  | 'mems_fcu'
  | 'dual_imu_esc'
  | 'ring_laser_gyro'
  | 'cmg_stabilizer'
  | 'neural_fbw';

export type BatteryId =
  | 'solid_state_cell'
  | 'high_c_lipo'
  | 'supercap_burst'
  | 'fuel_cell_hb'
  | 'flywheel_sc_pwr';

export type CoolingId =
  | 'al_heatsink'
  | 'cu_vapor_chamber'
  | 'micro_liquid_loop'
  | 'pcm_thermal_sink'
  | 'phase_radiator_wing';

export type PartCategory =
  | 'frame'
  | 'motor'
  | 'propulsor'
  | 'weapon'
  | 'sensor'
  | 'avionics'
  | 'battery'
  | 'cooling';

export type FrameShape =
  | 'humanoid'
  | 'beast'
  | 'insect'
  | 'avian'
  | 'beetle'
  | 'bat'
  | 'arachnid'
  | 'seraph';

export type WeaponKind =
  | 'ballistic'
  | 'explosive'
  | 'rocket'
  | 'missile'
  | 'loitering'
  | 'laser'
  | 'emp';

export type ArenaEnvironment = 'indoor' | 'orbital' | 'urban';

export interface FramePart {
  id: FrameId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  inertiaBase: number;
  maxHp: number;
  armorMitigation: number;
  stabilityBonus: number;
  coolingBonus?: number;
  evasionSpreadPenalty?: number;
  radius: number;
  shape: FrameShape;
}

export interface MotorPart {
  id: MotorId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  baseThrust: number;
  baseTorque: number;
  powerDrawMove: number;
  heatMove: number;
  powerAuxRegen: number;
  stabilityBonus: number;
  moveStabilityPenalty?: number;
  plumeColor: number;
  accentHex: number;
}

export interface PropulsorPart {
  id: PropulsorId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  thrustMult: number;
  torqueMult: number;
  powerDrawMult: number;
  heatMult: number;
  rcsStabilityBonus: number;
  moveStabilityPenalty?: number;
}

export interface WeaponPart {
  id: WeaponId;
  name: string;
  shortName: string;
  originTag: string;
  description: string;
  unlockCost: number;
  kind: WeaponKind;
  mass: number;
  damage: number;
  fireInterval: number;
  projectileSpeed: number;
  pellets: number;
  baseSpreadDeg: number;
  recoilImpulse: number;
  recoilTorque: number;
  powerPerShot: number;
  heatPerShot: number;
  optimalRange: number;
  maxRange: number;
  homingTurnRate?: number;
  splashRadius?: number;
  armorPierce?: number;
  empStabilityDrain?: number;
  empPowerDrain?: number;
  empHeatSpike?: number;
  color: string;
}

export interface SensorPart {
  id: SensorId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  powerDrawPassive: number;
  leadAccuracyBonus: number;
  spreadReduction: number;
  aimAssistConeBonus: number;
  stealthCounter: number;
  homingBonus: number;
  radarDetail: number;
}

export interface AvionicsPart {
  id: AvionicsId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  powerDrawPassive: number;
  recoilMitigationBonus: number;
  dampingBonus: number;
  stabilityRecoveryBonus: number;
  turnResponseBonus: number;
  overdriveChargeMult: number;
}

export interface BatteryPart {
  id: BatteryId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  maxPower: number;
  powerRegen: number;
  boostEfficiency: number;
  stabilityBonus?: number;
}

export interface CoolingPart {
  id: CoolingId;
  name: string;
  shortName: string;
  originTag?: string;
  description: string;
  unlockCost: number;
  mass: number;
  heatCapacity: number;
  coolingRate: number;
  overheatRecoveryRatio: number;
}

export interface Loadout {
  frameId: FrameId;
  motorId: MotorId;
  propulsorId: PropulsorId;
  weaponId: WeaponId;
  sensorId: SensorId;
  avionicsId: AvionicsId;
  batteryId: BatteryId;
  coolingId: CoolingId;
}

export interface UnlockedParts {
  frames: FrameId[];
  motors: MotorId[];
  propulsors: PropulsorId[];
  weapons: WeaponId[];
  sensors: SensorId[];
  avionics: AvionicsId[];
  batteries: BatteryId[];
  coolings: CoolingId[];
}

export interface ControlProfile {
  /** 制御熟練度 1..10 */
  level: number;
  /** 現在レベルの蓄積経験値 */
  exp: number;
  /** 0 = 安定重視, 100 = 機動重視 */
  tuning: number;
}

export interface ComputedStats {
  totalMass: number;
  inertia: number;
  maxHp: number;
  armorMitigation: number;
  effectiveThrust: number;
  thrustAccel: number;
  turnAccel: number;
  maxSpeed: number;
  maxPower: number;
  powerRegen: number;
  heatCapacity: number;
  coolingRate: number;
  controlSkillFactor: number;
  recoilMitigation: number;
  dampingFactor: number;
  agilityFactor: number;
  stabilityRecoveryRate: number;
  recoilImpactEstimate: number;
  powerDrawMove: number;
  heatMove: number;
  overheatRecoveryRatio: number;
  evasionSpreadPenalty: number;
  moveStabilityPenalty: number;
  leadAccuracyBonus: number;
  spreadReduction: number;
  aimAssistConeBonus: number;
  stealthCounter: number;
  homingBonus: number;
  overdriveChargeMult: number;
  boostEfficiency: number;
  frameRadius: number;
  frameShape: FrameShape;
}

export type RangeOrder = 'close' | 'mid' | 'long';
export type TargetPriority = 'nearest' | 'lowestHp' | 'highestThreat';
export type PowerMode = 'normal' | 'overdrive' | 'cooling';

export interface TacticalOrders {
  range: RangeOrder;
  priority: TargetPriority;
  powerMode: PowerMode;
}

export interface PlayerControlInput {
  /** 前後移動 (-1..+1) */
  moveForward: number;
  /** 左右ストレイフ (-1..+1) */
  moveRight: number;
  /** 垂直上昇・降下 (-1: 降下, +1: 上昇) */
  moveUp: number;
  /** 俯瞰カメラ時のワールド基準移動 */
  worldRelativeMove: boolean;
  /** キーボード等による連続旋回 (-1: 左, +1: 右) */
  turnRate: number;
  /** キーボード等による連続ピッチ照準 (-1: 下, +1: 上) */
  pitchRate: number;
  /** マウス／タッチ右ドラッグによる直接旋回角 (rad) */
  turnDeltaRad: number;
  /** マウス／タッチ上下ドラッグによる直接仰角 (rad) */
  pitchDeltaRad: number;
  /** 射撃トリガー（押しっぱなし連射） */
  firing: boolean;
  /** ブーストスラスター回避 */
  boosting: boolean;
  /** 強制冷却モード */
  cooling: boolean;
  /** ソフトエイムアシスト */
  aimAssist: boolean;
}

export type Team = 'player' | 'enemy';
export type EnemyRole = 'scout' | 'rifleman' | 'heavy_gunner' | 'ace_duelist';

export interface DroneEntity {
  id: string;
  name: string;
  callsign: string;
  team: Team;
  role: EnemyRole | 'player_unit';
  threatRating: number;
  loadout: Loadout;
  control: ControlProfile;
  stats: ComputedStats;
  weapon: WeaponPart;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  omega: number;
  desiredAngle: number;
  /** 3D 仰角照準 (-0.68..+0.68 rad, 正=上向き) */
  aimPitch: number;
  desiredAimPitch: number;
  pitch: number;
  pitchVel: number;
  roll: number;
  rollVel: number;
  recoilAnim: number;
  hp: number;
  maxHp: number;
  stability: number;
  heat: number;
  overheated: boolean;
  power: number;
  lowPower: boolean;
  fireCooldown: number;
  fireIntervalScale: number;
  aimJitterOffset: number;
  hitFlash: number;
  muzzleFlash: number;
  thrustIntensity: number;
  boostIntensity: number;
  rcsLeftPulse: number;
  rcsRightPulse: number;
  strafeSign: number;
  strafeTimer: number;
  targetId: string | null;
  shotsFired: number;
  shotsHit: number;
  stabilitySamples: number;
  stabilitySum: number;
  alive: boolean;
}

export interface Projectile {
  id: string;
  ownerId: string;
  team: Team;
  kind: WeaponKind;
  weaponId: WeaponId;
  targetId?: string | null;
  homingTurnRate?: number;
  splashRadius?: number;
  armorPierce?: number;
  empStabilityDrain?: number;
  empPowerDrain?: number;
  empHeatSpike?: number;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  knockback: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'smoke' | 'vent' | 'ring' | 'debris' | 'trail';
}

export type BattleAudioEvent =
  | { type: 'fire'; weaponId: WeaponId; isPlayer: boolean }
  | { type: 'hit_enemy'; damage: number; critical?: boolean }
  | { type: 'hit_player'; damage: number }
  | { type: 'overheat' }
  | { type: 'kill'; isPlayer: boolean }
  | { type: 'lock' }
  | { type: 'overdrive' };

export interface FloatingCallout {
  x: number;
  y: number;
  z: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface CoverRect {
  x: number;
  y: number;
  w: number;
  h: number;
  height?: number;
  label: string;
}

export interface EnemySpawnSpec {
  callsign: string;
  name: string;
  role: EnemyRole;
  threatRating: number;
  loadout: Loadout;
  control: ControlProfile;
  x: number;
  y: number;
  z?: number;
  hpScale?: number;
  fireIntervalScale?: number;
}

export type MissionRank = 'S' | 'A' | 'B';

export interface MissionRecord {
  cleared: boolean;
  bestRank: MissionRank | null;
  firstSClaimed: boolean;
}

export interface MissionDef {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  description: string;
  requiredMissionId?: string;
  environment?: ArenaEnvironment;
  linearDrag?: number;
  angularDampingMult?: number;
  rewardExpWin: number;
  rewardExpLoss: number;
  rewardTokensWin: number;
  firstClearTokens: number;
  firstSTokens: number;
  parTimeSec: number;
  covers: CoverRect[];
  enemies: EnemySpawnSpec[];
}

export interface BattleTelemetry {
  playerHp: number;
  playerMaxHp: number;
  playerStability: number;
  playerHeat: number;
  playerHeatCapacity: number;
  playerOverheated: boolean;
  playerPower: number;
  playerMaxPower: number;
  playerLowPower: boolean;
  playerAccuracy: number;
  elapsed: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  lockedTargetCallsign: string | null;
  isEndless: boolean;
  isOrbital: boolean;
  isUrban: boolean;
  wave: number;
  wavesCleared: number;
  overdriveGauge: number;
  overdriveActive: boolean;
  overdriveRemaining: number;
  playerBoosting: boolean;
  playerCooling: boolean;
  playerSpeed: number;
  playerAltitudeM: number;
  aimAssist: boolean;
}

export type BattlePhase = 'ready' | 'running' | 'won' | 'lost';

export interface BattleResultSummary {
  won: boolean;
  isEndless: boolean;
  wavesCleared: number;
  rank: MissionRank | null;
  duration: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  avgStabilityPct: number;
  remainingHpPct: number;
  earnedExp: number;
  earnedTokens: number;
  tokenBreakdown: string;
  advice: string;
}

export interface BattleState {
  phase: BattlePhase;
  mission: MissionDef;
  isEndless: boolean;
  wave: number;
  wavesCleared: number;
  waveTransitionTimer: number;
  elapsed: number;
  drones: DroneEntity[];
  projectiles: Projectile[];
  particles: Particle[];
  callouts: FloatingCallout[];
  audioEvents: BattleAudioEvent[];
  orders: TacticalOrders;
  playerInput: PlayerControlInput;
  manualFocusId: string | null;
  manualFocusTimer: number;
  overdriveGauge: number;
  overdriveActiveTimer: number;
  overdriveDuration: number;
  hitMarkerTimer: number;
  hitMarkerKill: boolean;
  playerDamageFlash: number;
  slowMoTimer: number;
  nextEntitySeq: number;
  result: BattleResultSummary | null;
}

export type SceneId = 'home' | 'battle' | 'custom' | 'control';

export interface LoadoutPreset {
  name: string;
  loadout: Loadout | null;
}

export interface SaveData {
  loadout: Loadout;
  control: ControlProfile;
  selectedMissionId: string;
  researchTokens: number;
  unlockedParts: UnlockedParts;
  missionRecords: Record<string, MissionRecord>;
  presets: [LoadoutPreset, LoadoutPreset, LoadoutPreset];
  soundMuted: boolean;
  endlessBestWave: number;
  battlesPlayed: number;
  wins: number;
}
