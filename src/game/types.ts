export type FrameId =
  | 'alli_std'
  | 'cfrp_light'
  | 'sic_heavy'
  | 'stealth_comp'
  | 'gyro_frame'
  | 'orbital_ti';

export type PropulsionId =
  | 'ducted_quad'
  | 'impeller_rcs'
  | 'micro_turbine'
  | 'vector_nozzle'
  | 'pulse_det'
  | 'ion_grid';

export type WeaponId =
  | 'autocannon_20'
  | 'burst_127'
  | 'coilgun_35'
  | 'flechette_pod'
  | 'pulse_laser'
  | 'micro_missile';

export type ThermalId =
  | 'solid_state'
  | 'cap_liquid'
  | 'pcm_fin'
  | 'fuel_cell'
  | 'phase_radiator'
  | 'flywheel_sc';

export type PartCategory = 'frame' | 'propulsion' | 'weapon' | 'thermal';
export type FrameShape = 'hex' | 'oct' | 'diamond' | 'wedge' | 'ring' | 'truss';
export type WeaponKind = 'ballistic' | 'laser' | 'missile';
export type ArenaEnvironment = 'indoor' | 'orbital';

export interface FramePart {
  id: FrameId;
  name: string;
  shortName: string;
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

export interface PropulsionPart {
  id: PropulsionId;
  name: string;
  shortName: string;
  description: string;
  unlockCost: number;
  mass: number;
  thrust: number;
  torque: number;
  powerDrawMove: number;
  heatMove: number;
  powerAuxRegen: number;
  rcsStabilityBonus: number;
  moveStabilityPenalty?: number;
}

export interface WeaponPart {
  id: WeaponId;
  name: string;
  shortName: string;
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
  color: string;
}

export interface ThermalPart {
  id: ThermalId;
  name: string;
  shortName: string;
  description: string;
  unlockCost: number;
  mass: number;
  maxPower: number;
  powerRegen: number;
  heatCapacity: number;
  coolingRate: number;
  overheatRecoveryRatio: number;
  stabilityBonus?: number;
}

export interface Loadout {
  frameId: FrameId;
  propulsionId: PropulsionId;
  weaponId: WeaponId;
  thermalId: ThermalId;
}

export interface UnlockedParts {
  frames: FrameId[];
  propulsions: PropulsionId[];
  weapons: WeaponId[];
  thermals: ThermalId[];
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
  /** 俯瞰カメラ時のワールド基準移動 */
  worldRelativeMove: boolean;
  /** キーボード等による連続旋回 (-1: 左, +1: 右) */
  turnRate: number;
  /** マウス／タッチ右ドラッグによる直接旋回角 (rad) */
  turnDeltaRad: number;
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
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  desiredAngle: number;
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
  targetId?: string | null;
  homingTurnRate?: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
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
  vx: number;
  vy: number;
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
  wave: number;
  wavesCleared: number;
  overdriveGauge: number;
  overdriveActive: boolean;
  overdriveRemaining: number;
  playerBoosting: boolean;
  playerCooling: boolean;
  playerSpeed: number;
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
