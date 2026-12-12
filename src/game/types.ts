export type FrameId = 'cfrp_light' | 'alli_std' | 'sic_heavy';
export type PropulsionId = 'ducted_quad' | 'impeller_rcs' | 'micro_turbine';
export type WeaponId = 'autocannon_20' | 'burst_127' | 'coilgun_35' | 'flechette_pod';
export type ThermalId = 'solid_state' | 'cap_liquid' | 'pcm_fin';

export type FrameShape = 'hex' | 'oct' | 'diamond';

export interface FramePart {
  id: FrameId;
  name: string;
  shortName: string;
  description: string;
  mass: number;
  inertiaBase: number;
  maxHp: number;
  armorMitigation: number;
  stabilityBonus: number;
  radius: number;
  shape: FrameShape;
}

export interface PropulsionPart {
  id: PropulsionId;
  name: string;
  shortName: string;
  description: string;
  mass: number;
  thrust: number;
  torque: number;
  powerDrawMove: number;
  heatMove: number;
  powerAuxRegen: number;
  rcsStabilityBonus: number;
}

export interface WeaponPart {
  id: WeaponId;
  name: string;
  shortName: string;
  description: string;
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
  color: string;
}

export interface ThermalPart {
  id: ThermalId;
  name: string;
  shortName: string;
  description: string;
  mass: number;
  maxPower: number;
  powerRegen: number;
  heatCapacity: number;
  coolingRate: number;
  overheatRecoveryRatio: number;
}

export interface Loadout {
  frameId: FrameId;
  propulsionId: PropulsionId;
  weaponId: WeaponId;
  thermalId: ThermalId;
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
  kind: 'spark' | 'smoke' | 'vent' | 'ring';
}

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

export interface MissionDef {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  rewardExpWin: number;
  rewardExpLoss: number;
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
}

export type BattlePhase = 'ready' | 'running' | 'won' | 'lost';

export interface BattleResultSummary {
  won: boolean;
  duration: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  avgStabilityPct: number;
  remainingHpPct: number;
  earnedExp: number;
  advice: string;
}

export interface BattleState {
  phase: BattlePhase;
  mission: MissionDef;
  elapsed: number;
  drones: DroneEntity[];
  projectiles: Projectile[];
  particles: Particle[];
  callouts: FloatingCallout[];
  orders: TacticalOrders;
  manualFocusId: string | null;
  manualFocusTimer: number;
  nextEntitySeq: number;
  result: BattleResultSummary | null;
}

export interface SaveData {
  loadout: Loadout;
  control: ControlProfile;
  selectedMissionId: string;
  battlesPlayed: number;
  wins: number;
}
