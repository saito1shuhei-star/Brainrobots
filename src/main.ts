import './style.css';
import {
  ENDLESS_MISSION_ID,
  getMissionById,
  isMissionUnlocked,
} from './data/missions';
import {
  AVIONICS,
  BATTERIES,
  COOLINGS,
  DEFAULT_LOADOUT,
  FRAMES,
  INITIAL_UNLOCKED_PARTS,
  MOTORS,
  PROPULSORS,
  SENSORS,
  WEAPONS,
} from './data/parts';
import { SoundEngine } from './game/audio';
import {
  activateTacticalOverdrive,
  createBattleState,
  cycleLockedEnemy,
  drainAudioEvents,
  evaluateBattleRewards,
  FIXED_DT,
  stepBattle,
  trySelectEnemyAtPoint,
  trySelectEnemyById,
} from './game/physics';
import {
  CALIBRATION_EXP_GAIN,
  CALIBRATION_TOKEN_COST,
  clamp,
  FREE_TRAIN_EXP_GAIN,
  getExpForNextLevel,
  getTokensForNextLevel,
  MAX_CONTROL_LEVEL,
} from './game/stats';
import type {
  AvionicsId,
  BatteryId,
  BattleState,
  CoolingId,
  FrameId,
  Loadout,
  LoadoutPreset,
  MissionRank,
  MissionRecord,
  MotorId,
  PartCategory,
  PropulsorId,
  SaveData,
  SceneId,
  SensorId,
  TacticalOrders,
  UnlockedParts,
  WeaponId,
} from './game/types';
import { BattleView } from './ui/battleView';
import { ControlView } from './ui/controlView';
import { CustomView } from './ui/customView';
import { HomeView } from './ui/homeView';

const SAVE_KEY = 'brainrobots_v07_save';
const LEGACY_KEYS = [
  'brainrobots_v03_save',
  'brainrobots_v02_save',
  'brainrobots_v01_save',
] as const;

const LEGACY_PROPULSION_MAP: Record<string, { motorId: MotorId; propulsorId: PropulsorId }> = {
  ducted_quad: { motorId: 'bldc_outrunner', propulsorId: 'ducted_quad_fan' },
  impeller_rcs: { motorId: 'axial_flux', propulsorId: 'impeller_rcs_pack' },
  micro_turbine: { motorId: 'micro_turboshaft', propulsorId: 'ducted_quad_fan' },
  vector_nozzle: { motorId: 'halbach_servo', propulsorId: 'vector_nozzle_3d' },
  pulse_det: { motorId: 'pde_combustor', propulsorId: 'vector_nozzle_3d' },
  ion_grid: { motorId: 'hall_ion_core', propulsorId: 'ion_grid_emitter' },
};

const LEGACY_THERMAL_MAP: Record<string, { batteryId: BatteryId; coolingId: CoolingId }> = {
  solid_state: { batteryId: 'solid_state_cell', coolingId: 'al_heatsink' },
  cap_liquid: { batteryId: 'supercap_burst', coolingId: 'micro_liquid_loop' },
  pcm_fin: { batteryId: 'solid_state_cell', coolingId: 'pcm_thermal_sink' },
  fuel_cell: { batteryId: 'fuel_cell_hb', coolingId: 'cu_vapor_chamber' },
  phase_radiator: { batteryId: 'supercap_burst', coolingId: 'phase_radiator_wing' },
  flywheel_sc: { batteryId: 'flywheel_sc_pwr', coolingId: 'micro_liquid_loop' },
};

function cloneInitialUnlocked(): UnlockedParts {
  return {
    frames: [...INITIAL_UNLOCKED_PARTS.frames],
    motors: [...INITIAL_UNLOCKED_PARTS.motors],
    propulsors: [...INITIAL_UNLOCKED_PARTS.propulsors],
    weapons: [...INITIAL_UNLOCKED_PARTS.weapons],
    sensors: [...INITIAL_UNLOCKED_PARTS.sensors],
    avionics: [...INITIAL_UNLOCKED_PARTS.avionics],
    batteries: [...INITIAL_UNLOCKED_PARTS.batteries],
    coolings: [...INITIAL_UNLOCKED_PARTS.coolings],
  };
}

function createDefaultPresets(): [LoadoutPreset, LoadoutPreset, LoadoutPreset] {
  return [
    { name: 'PRESET 1', loadout: null },
    { name: 'PRESET 2', loadout: null },
    { name: 'PRESET 3', loadout: null },
  ];
}

export function createDefaultSave(): SaveData {
  return {
    loadout: { ...DEFAULT_LOADOUT },
    control: { level: 1, exp: 0, tuning: 50 },
    selectedMissionId: 'formation_std',
    researchTokens: 0,
    unlockedParts: cloneInitialUnlocked(),
    missionRecords: {},
    presets: createDefaultPresets(),
    soundMuted: false,
    endlessBestWave: 0,
    battlesPlayed: 0,
    wins: 0,
  };
}

function uniqueValid<T extends string>(
  arr: unknown,
  validMap: Record<string, unknown>,
  fallback: T[],
): T[] {
  const set = new Set<T>(fallback);
  if (Array.isArray(arr)) {
    for (const item of arr) {
      if (typeof item === 'string' && item in validMap) {
        set.add(item as T);
      }
    }
  }
  return Array.from(set);
}

interface LegacyLoadoutLike extends Partial<Loadout> {
  propulsionId?: string;
  thermalId?: string;
}

interface LegacyUnlockedLike extends Partial<UnlockedParts> {
  propulsions?: unknown;
  thermals?: unknown;
}

function migrateLoadoutObject(raw: unknown): Loadout | null {
  if (!raw || typeof raw !== 'object') return null;
  const cand = raw as LegacyLoadoutLike;

  const hasAnyValidField =
    (typeof cand.frameId === 'string' && cand.frameId in FRAMES) ||
    (typeof cand.weaponId === 'string' && cand.weaponId in WEAPONS) ||
    (typeof cand.motorId === 'string' && cand.motorId in MOTORS) ||
    (typeof cand.propulsionId === 'string' && cand.propulsionId in LEGACY_PROPULSION_MAP);
  if (!hasAnyValidField) return null;

  const legacyProp =
    typeof cand.propulsionId === 'string' ? LEGACY_PROPULSION_MAP[cand.propulsionId] : undefined;
  const legacyThermal =
    typeof cand.thermalId === 'string' ? LEGACY_THERMAL_MAP[cand.thermalId] : undefined;

  return {
    frameId:
      typeof cand.frameId === 'string' && cand.frameId in FRAMES
        ? (cand.frameId as FrameId)
        : DEFAULT_LOADOUT.frameId,
    motorId:
      typeof cand.motorId === 'string' && cand.motorId in MOTORS
        ? (cand.motorId as MotorId)
        : (legacyProp?.motorId ?? DEFAULT_LOADOUT.motorId),
    propulsorId:
      typeof cand.propulsorId === 'string' && cand.propulsorId in PROPULSORS
        ? (cand.propulsorId as PropulsorId)
        : (legacyProp?.propulsorId ?? DEFAULT_LOADOUT.propulsorId),
    weaponId:
      typeof cand.weaponId === 'string' && cand.weaponId in WEAPONS
        ? (cand.weaponId as WeaponId)
        : DEFAULT_LOADOUT.weaponId,
    sensorId:
      typeof cand.sensorId === 'string' && cand.sensorId in SENSORS
        ? (cand.sensorId as SensorId)
        : DEFAULT_LOADOUT.sensorId,
    avionicsId:
      typeof cand.avionicsId === 'string' && cand.avionicsId in AVIONICS
        ? (cand.avionicsId as AvionicsId)
        : DEFAULT_LOADOUT.avionicsId,
    batteryId:
      typeof cand.batteryId === 'string' && cand.batteryId in BATTERIES
        ? (cand.batteryId as BatteryId)
        : (legacyThermal?.batteryId ?? DEFAULT_LOADOUT.batteryId),
    coolingId:
      typeof cand.coolingId === 'string' && cand.coolingId in COOLINGS
        ? (cand.coolingId as CoolingId)
        : (legacyThermal?.coolingId ?? DEFAULT_LOADOUT.coolingId),
  };
}

const RANK_ORDER: Record<MissionRank, number> = { S: 3, A: 2, B: 1 };

export function migrateSaveData(raw: string | null): SaveData {
  if (!raw) return createDefaultSave();
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData> & {
      loadout?: LegacyLoadoutLike;
      unlockedParts?: LegacyUnlockedLike;
    };
    const def = createDefaultSave();
    const migratedLoadout = migrateLoadoutObject(parsed.loadout) ?? def.loadout;

    // 旧 v0.1〜v0.6.1 の propulsions / thermals 解放状況も新細分化カテゴリへ自動移行
    const legacyMotors: MotorId[] = [];
    const legacyPropulsors: PropulsorId[] = [];
    if (Array.isArray(parsed.unlockedParts?.propulsions)) {
      for (const pid of parsed.unlockedParts.propulsions) {
        if (typeof pid === 'string' && pid in LEGACY_PROPULSION_MAP) {
          legacyMotors.push(LEGACY_PROPULSION_MAP[pid].motorId);
          legacyPropulsors.push(LEGACY_PROPULSION_MAP[pid].propulsorId);
        }
      }
    }
    const legacyBatteries: BatteryId[] = [];
    const legacyCoolings: CoolingId[] = [];
    if (Array.isArray(parsed.unlockedParts?.thermals)) {
      for (const tid of parsed.unlockedParts.thermals) {
        if (typeof tid === 'string' && tid in LEGACY_THERMAL_MAP) {
          legacyBatteries.push(LEGACY_THERMAL_MAP[tid].batteryId);
          legacyCoolings.push(LEGACY_THERMAL_MAP[tid].coolingId);
        }
      }
    }

    const unlockedParts: UnlockedParts = {
      frames: uniqueValid<FrameId>(parsed.unlockedParts?.frames, FRAMES, [
        ...INITIAL_UNLOCKED_PARTS.frames,
        migratedLoadout.frameId,
      ]),
      motors: uniqueValid<MotorId>(parsed.unlockedParts?.motors, MOTORS, [
        ...INITIAL_UNLOCKED_PARTS.motors,
        ...legacyMotors,
        migratedLoadout.motorId,
      ]),
      propulsors: uniqueValid<PropulsorId>(parsed.unlockedParts?.propulsors, PROPULSORS, [
        ...INITIAL_UNLOCKED_PARTS.propulsors,
        ...legacyPropulsors,
        migratedLoadout.propulsorId,
      ]),
      weapons: uniqueValid<WeaponId>(parsed.unlockedParts?.weapons, WEAPONS, [
        ...INITIAL_UNLOCKED_PARTS.weapons,
        migratedLoadout.weaponId,
      ]),
      sensors: uniqueValid<SensorId>(parsed.unlockedParts?.sensors, SENSORS, [
        ...INITIAL_UNLOCKED_PARTS.sensors,
        migratedLoadout.sensorId,
      ]),
      avionics: uniqueValid<AvionicsId>(parsed.unlockedParts?.avionics, AVIONICS, [
        ...INITIAL_UNLOCKED_PARTS.avionics,
        migratedLoadout.avionicsId,
      ]),
      batteries: uniqueValid<BatteryId>(parsed.unlockedParts?.batteries, BATTERIES, [
        ...INITIAL_UNLOCKED_PARTS.batteries,
        ...legacyBatteries,
        migratedLoadout.batteryId,
      ]),
      coolings: uniqueValid<CoolingId>(parsed.unlockedParts?.coolings, COOLINGS, [
        ...INITIAL_UNLOCKED_PARTS.coolings,
        ...legacyCoolings,
        migratedLoadout.coolingId,
      ]),
    };

    const missionRecords: Record<string, MissionRecord> = {};
    if (parsed.missionRecords && typeof parsed.missionRecords === 'object') {
      for (const [mid, rec] of Object.entries(parsed.missionRecords)) {
        if (!rec || typeof rec !== 'object') continue;
        const bestRank =
          rec.bestRank === 'S' || rec.bestRank === 'A' || rec.bestRank === 'B'
            ? rec.bestRank
            : null;
        missionRecords[mid] = {
          cleared: Boolean(rec.cleared),
          bestRank,
          firstSClaimed: Boolean(rec.firstSClaimed || bestRank === 'S'),
        };
      }
    }

    const presets = createDefaultPresets();
    if (Array.isArray(parsed.presets)) {
      for (let i = 0; i < 3; i++) {
        const slot = parsed.presets[i];
        if (!slot || typeof slot !== 'object') continue;
        const validLoadout = migrateLoadoutObject(slot.loadout);
        presets[i] = {
          name:
            typeof slot.name === 'string' && slot.name.trim().length > 0
              ? slot.name
              : `PRESET ${i + 1}`,
          loadout: validLoadout,
        };
      }
    }

    const level = clamp(Math.round(parsed.control?.level ?? 1), 1, MAX_CONTROL_LEVEL);
    const exp = Math.max(0, Math.round(parsed.control?.exp ?? 0));
    const tuning = clamp(Math.round(parsed.control?.tuning ?? 50), 0, 100);
    const wins = Math.max(0, parsed.wins ?? 0);
    const researchTokens =
      typeof parsed.researchTokens === 'number' && Number.isFinite(parsed.researchTokens)
        ? Math.max(0, Math.floor(parsed.researchTokens))
        : Math.min(12, wins * 2);

    const candidateMission = parsed.selectedMissionId ?? def.selectedMissionId;
    const selectedMissionId = isMissionUnlocked(candidateMission, missionRecords)
      ? getMissionById(candidateMission).id
      : def.selectedMissionId;

    return {
      loadout: migratedLoadout,
      control: { level, exp, tuning },
      selectedMissionId,
      researchTokens,
      unlockedParts,
      missionRecords,
      presets,
      soundMuted: Boolean(parsed.soundMuted),
      endlessBestWave: Math.max(0, Math.round(parsed.endlessBestWave ?? 0)),
      battlesPlayed: Math.max(0, parsed.battlesPlayed ?? 0),
      wins,
    };
  } catch {
    return createDefaultSave();
  }
}

function loadSaveData(): SaveData {
  try {
    const raw =
      localStorage.getItem(SAVE_KEY) ??
      localStorage.getItem(LEGACY_KEYS[0]) ??
      localStorage.getItem(LEGACY_KEYS[1]) ??
      localStorage.getItem(LEGACY_KEYS[2]);
    return migrateSaveData(raw);
  } catch {
    return createDefaultSave();
  }
}

function persistSaveData(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ストレージ不可環境でも実行継続
  }
}

class AppController {
  private save: SaveData;
  private sound: SoundEngine;
  private activeScene: SceneId = 'home';
  private battlePaused = false;
  private orders: TacticalOrders = {
    range: 'mid',
    priority: 'nearest',
    powerMode: 'normal',
  };
  private battleState: BattleState;
  private battleResultCommitted = false;

  private panelHome!: HTMLElement;
  private panelBattle!: HTMLElement;
  private panelCustom!: HTMLElement;
  private panelControl!: HTMLElement;

  private homeView: HomeView;
  private battleView: BattleView;
  private customView: CustomView;
  private controlView: ControlView;

  private lastFrameTs = 0;
  private accumulator = 0;

  constructor(root: HTMLElement) {
    this.save = loadSaveData();
    this.sound = new SoundEngine(this.save.soundMuted);
    this.battleState = this.makeFreshBattleState();

    // 初回ユーザー操作で Web Audio Context を解放
    const unlockOnce = () => this.sound.unlock();
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    root.innerHTML = `
      <div class="app-shell">
        <section class="scene-panel active" data-scene="home"></section>
        <section class="scene-panel" data-scene="battle"></section>
        <section class="scene-panel" data-scene="custom"></section>
        <section class="scene-panel" data-scene="control"></section>
      </div>
    `;

    this.panelHome = root.querySelector('[data-scene="home"]') as HTMLElement;
    this.panelBattle = root.querySelector('[data-scene="battle"]') as HTMLElement;
    this.panelCustom = root.querySelector('[data-scene="custom"]') as HTMLElement;
    this.panelControl = root.querySelector('[data-scene="control"]') as HTMLElement;

    this.homeView = new HomeView(this.panelHome, {
      onSelectMission: (missionId) => {
        if (!isMissionUnlocked(missionId, this.save.missionRecords)) return;
        this.save.selectedMissionId = missionId;
        persistSaveData(this.save);
        this.resetBattleToReady();
        this.homeView.render(this.save);
      },
      onStartBattle: () => this.startBattleFromUi(),
      onOpenCustom: () => this.switchScene('custom'),
      onOpenControl: () => this.switchScene('control'),
      onToggleMute: () => this.handleToggleMute(),
    });

    this.battleView = new BattleView(this.panelBattle, {
      onStartBattle: () => this.startBattleFromUi(),
      onSyncInput: (input) => {
        const pendingTurn = this.battleState.playerInput.turnDeltaRad;
        const pendingPitch = this.battleState.playerInput.pitchDeltaRad;
        this.battleState.playerInput = {
          ...input,
          turnDeltaRad: pendingTurn,
          pitchDeltaRad: pendingPitch,
        };
      },
      onAddAimDelta: (deltaYawRad, deltaPitchRad = 0) => {
        this.battleState.playerInput.turnDeltaRad += deltaYawRad;
        this.battleState.playerInput.pitchDeltaRad += deltaPitchRad;
      },
      onActivateOverdrive: () => {
        this.sound.unlock();
        activateTacticalOverdrive(this.battleState);
      },
      onCycleLock: () => {
        this.sound.unlock();
        cycleLockedEnemy(this.battleState);
      },
      onTogglePause: () => {
        if (this.battleState.phase !== 'running') return;
        this.battlePaused = !this.battlePaused;
      },
      onToggleMute: () => this.handleToggleMute(),
      onReturnHome: () => {
        this.battlePaused = false;
        this.resetBattleToReady();
        this.switchScene('home');
      },
      onGoToCustom: () => {
        this.battlePaused = false;
        this.resetBattleToReady();
        this.switchScene('custom');
      },
      onGoToControl: () => {
        this.battlePaused = false;
        this.resetBattleToReady();
        this.switchScene('control');
      },
      onTapArena: (arenaX, arenaY) => {
        trySelectEnemyAtPoint(this.battleState, arenaX, arenaY);
      },
      onSelectEnemyId: (enemyId) => {
        trySelectEnemyById(this.battleState, enemyId);
      },
    });

    this.customView = new CustomView(
      this.panelCustom,
      this.save.loadout,
      this.save.control,
      this.save.unlockedParts,
      this.save.researchTokens,
      this.save.presets,
      {
        onReturnHome: () => this.switchScene('home'),
        onChangeLoadout: (nextLoadout: Loadout) => {
          this.save.loadout = nextLoadout;
          persistSaveData(this.save);
          this.syncAllViewsAfterProfileChange();
        },
        onUnlockPart: (category, partId) => {
          this.handleUnlockPart(category, partId);
        },
        onSavePreset: (slotIndex) => {
          this.handleSavePreset(slotIndex);
        },
        onLoadPreset: (slotIndex) => {
          this.handleLoadPreset(slotIndex);
        },
      },
    );

    this.controlView = new ControlView(
      this.panelControl,
      this.save.loadout,
      this.save.control,
      this.save.researchTokens,
      {
        onReturnHome: () => this.switchScene('home'),
        onDryFire: () => {
          this.sound.unlock();
          this.sound.playWeaponFire(this.save.loadout.weaponId, true);
        },
        onLevelUp: () => {
          const ctrl = this.save.control;
          const reqExp = getExpForNextLevel(ctrl.level);
          const reqTokens = getTokensForNextLevel(ctrl.level);
          if (ctrl.level >= MAX_CONTROL_LEVEL) return;
          if (ctrl.exp >= reqExp) {
            ctrl.exp -= reqExp;
            ctrl.level += 1;
          } else if (this.save.researchTokens >= reqTokens) {
            this.save.researchTokens -= reqTokens;
            ctrl.level += 1;
          } else {
            return;
          }
          persistSaveData(this.save);
          this.sound.unlock();
          this.sound.playUnlock();
          this.syncAllViewsAfterProfileChange();
        },
        onCalibrateTrain: () => {
          if (this.save.control.level >= MAX_CONTROL_LEVEL) return;
          if (this.save.researchTokens >= CALIBRATION_TOKEN_COST) {
            this.save.researchTokens -= CALIBRATION_TOKEN_COST;
            this.save.control.exp += CALIBRATION_EXP_GAIN;
          } else {
            this.save.control.exp += FREE_TRAIN_EXP_GAIN;
          }
          persistSaveData(this.save);
          this.sound.unlock();
          this.sound.playWeaponFire(this.save.loadout.weaponId, true);
          this.syncAllViewsAfterProfileChange();
        },
        onChangeTuning: (tuning: number) => {
          this.save.control.tuning = clamp(Math.round(tuning), 0, 100);
          persistSaveData(this.save);
          this.syncAllViewsAfterProfileChange();
        },
        onResetSave: () => {
          this.save = createDefaultSave();
          this.sound.setMuted(this.save.soundMuted);
          persistSaveData(this.save);
          this.resetBattleToReady();
          this.syncAllViewsAfterProfileChange();
        },
      },
    );

    this.homeView.render(this.save);
    this.customView.render(
      this.save.loadout,
      this.save.control,
      this.save.unlockedParts,
      this.save.researchTokens,
      this.save.presets,
    );
    this.controlView.render(
      this.save.loadout,
      this.save.control,
      this.save.researchTokens,
    );

    requestAnimationFrame((ts) => this.loop(ts));
  }

  private handleToggleMute(): void {
    this.save.soundMuted = this.sound.toggleMuted();
    persistSaveData(this.save);
    this.homeView.render(this.save);
  }

  private handleSavePreset(slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= this.save.presets.length) return;
    this.save.presets[slotIndex] = {
      name: `PRESET ${slotIndex + 1}`,
      loadout: { ...this.save.loadout },
    };
    persistSaveData(this.save);
    this.sound.unlock();
    this.sound.playLockOn();
    this.syncAllViewsAfterProfileChange();
  }

  private handleLoadPreset(slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= this.save.presets.length) return;
    const p = this.save.presets[slotIndex]?.loadout;
    if (!p) return;
    const u = this.save.unlockedParts;
    if (
      !u.frames.includes(p.frameId) ||
      !u.motors.includes(p.motorId) ||
      !u.propulsors.includes(p.propulsorId) ||
      !u.weapons.includes(p.weaponId) ||
      !u.sensors.includes(p.sensorId) ||
      !u.avionics.includes(p.avionicsId) ||
      !u.batteries.includes(p.batteryId) ||
      !u.coolings.includes(p.coolingId)
    ) {
      return;
    }
    this.save.loadout = { ...p };
    persistSaveData(this.save);
    this.sound.unlock();
    this.sound.playLockOn();
    this.syncAllViewsAfterProfileChange();
  }

  private startBattleFromUi(): void {
    this.sound.unlock();
    this.resetBattleToReady();
    this.battleState.phase = 'running';
    this.battlePaused = false;
    this.battleResultCommitted = false;
    this.accumulator = 0;
    this.battleView.onEnterBattle();
    this.switchScene('battle');
  }

  private handleUnlockPart(category: PartCategory, partId: string): void {
    const u = this.save.unlockedParts;
    let unlockedNow = false;

    if (category === 'frame' && partId in FRAMES) {
      const id = partId as FrameId;
      const cost = FRAMES[id].unlockCost;
      if (!u.frames.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.frames.push(id);
        this.save.loadout = { ...this.save.loadout, frameId: id };
        unlockedNow = true;
      }
    } else if (category === 'motor' && partId in MOTORS) {
      const id = partId as MotorId;
      const cost = MOTORS[id].unlockCost;
      if (!u.motors.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.motors.push(id);
        this.save.loadout = { ...this.save.loadout, motorId: id };
        unlockedNow = true;
      }
    } else if (category === 'propulsor' && partId in PROPULSORS) {
      const id = partId as PropulsorId;
      const cost = PROPULSORS[id].unlockCost;
      if (!u.propulsors.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.propulsors.push(id);
        this.save.loadout = { ...this.save.loadout, propulsorId: id };
        unlockedNow = true;
      }
    } else if (category === 'weapon' && partId in WEAPONS) {
      const id = partId as WeaponId;
      const cost = WEAPONS[id].unlockCost;
      if (!u.weapons.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.weapons.push(id);
        this.save.loadout = { ...this.save.loadout, weaponId: id };
        unlockedNow = true;
      }
    } else if (category === 'sensor' && partId in SENSORS) {
      const id = partId as SensorId;
      const cost = SENSORS[id].unlockCost;
      if (!u.sensors.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.sensors.push(id);
        this.save.loadout = { ...this.save.loadout, sensorId: id };
        unlockedNow = true;
      }
    } else if (category === 'avionics' && partId in AVIONICS) {
      const id = partId as AvionicsId;
      const cost = AVIONICS[id].unlockCost;
      if (!u.avionics.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.avionics.push(id);
        this.save.loadout = { ...this.save.loadout, avionicsId: id };
        unlockedNow = true;
      }
    } else if (category === 'battery' && partId in BATTERIES) {
      const id = partId as BatteryId;
      const cost = BATTERIES[id].unlockCost;
      if (!u.batteries.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.batteries.push(id);
        this.save.loadout = { ...this.save.loadout, batteryId: id };
        unlockedNow = true;
      }
    } else if (category === 'cooling' && partId in COOLINGS) {
      const id = partId as CoolingId;
      const cost = COOLINGS[id].unlockCost;
      if (!u.coolings.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        u.coolings.push(id);
        this.save.loadout = { ...this.save.loadout, coolingId: id };
        unlockedNow = true;
      }
    }

    if (unlockedNow) {
      this.sound.unlock();
      this.sound.playUnlock();
    }
    persistSaveData(this.save);
    this.syncAllViewsAfterProfileChange();
  }

  private makeFreshBattleState(): BattleState {
    const isEndless = this.save.selectedMissionId === ENDLESS_MISSION_ID;
    const mission = getMissionById(this.save.selectedMissionId);
    return createBattleState(
      mission,
      this.save.loadout,
      this.save.control,
      this.orders,
      isEndless,
    );
  }

  private resetBattleToReady(): void {
    this.battleState = this.makeFreshBattleState();
    this.battleResultCommitted = false;
  }

  private syncAllViewsAfterProfileChange(): void {
    if (this.battleState.phase !== 'running') {
      this.resetBattleToReady();
    }
    this.homeView.render(this.save);
    this.customView.render(
      this.save.loadout,
      this.save.control,
      this.save.unlockedParts,
      this.save.researchTokens,
      this.save.presets,
    );
    this.controlView.render(
      this.save.loadout,
      this.save.control,
      this.save.researchTokens,
    );
  }

  private switchScene(scene: SceneId): void {
    if (this.activeScene === scene) return;
    this.activeScene = scene;

    this.panelHome.classList.toggle('active', scene === 'home');
    this.panelBattle.classList.toggle('active', scene === 'battle');
    this.panelCustom.classList.toggle('active', scene === 'custom');
    this.panelControl.classList.toggle('active', scene === 'control');
    this.battleView.setSceneActive(scene === 'battle');

    if (scene === 'home') {
      this.homeView.render(this.save);
    } else if (scene === 'custom') {
      this.customView.render(
        this.save.loadout,
        this.save.control,
        this.save.unlockedParts,
        this.save.researchTokens,
        this.save.presets,
      );
    } else if (scene === 'control') {
      this.controlView.render(
        this.save.loadout,
        this.save.control,
        this.save.researchTokens,
      );
    }
  }

  private commitBattleResultIfNeeded(): void {
    if (
      this.battleResultCommitted ||
      (this.battleState.phase !== 'won' && this.battleState.phase !== 'lost')
    ) {
      return;
    }
    this.battleResultCommitted = true;

    const won = this.battleState.phase === 'won';
    const finalResult = evaluateBattleRewards(
      this.battleState,
      won,
      this.save.missionRecords,
    );
    this.battleState.result = finalResult;

    this.save.battlesPlayed += 1;
    this.save.researchTokens += finalResult.earnedTokens;
    if (this.save.control.level < MAX_CONTROL_LEVEL) {
      this.save.control.exp += finalResult.earnedExp;
    }

    if (finalResult.isEndless) {
      this.save.endlessBestWave = Math.max(
        this.save.endlessBestWave,
        finalResult.wavesCleared,
      );
      if (finalResult.wavesCleared > 0) this.sound.playVictory();
      else this.sound.playDefeat();
    } else if (won) {
      this.save.wins += 1;
      this.sound.playVictory();
      const mid = this.battleState.mission.id;
      const prev = this.save.missionRecords[mid];
      const nextRank = finalResult.rank;
      let bestRank = prev?.bestRank ?? null;
      if (
        nextRank &&
        (!bestRank || RANK_ORDER[nextRank] > RANK_ORDER[bestRank])
      ) {
        bestRank = nextRank;
      }
      this.save.missionRecords[mid] = {
        cleared: true,
        bestRank,
        firstSClaimed: Boolean(prev?.firstSClaimed || nextRank === 'S'),
      };
    } else {
      this.sound.playDefeat();
    }

    persistSaveData(this.save);
    this.homeView.render(this.save);
  }

  private loop(ts: number): void {
    if (this.lastFrameTs === 0) {
      this.lastFrameTs = ts;
    }
    const rawDt = Math.min(0.08, (ts - this.lastFrameTs) / 1000);
    this.lastFrameTs = ts;

    if (this.activeScene === 'home') {
      this.homeView.tick(rawDt, this.save.loadout);
    } else if (this.activeScene === 'battle') {
      if (!this.battlePaused) {
        this.accumulator += rawDt;
        while (this.accumulator >= FIXED_DT) {
          stepBattle(this.battleState, FIXED_DT);
          this.accumulator -= FIXED_DT;
        }
        const events = drainAudioEvents(this.battleState);
        for (const ev of events) {
          this.sound.playBattleEvent(ev);
        }
        this.commitBattleResultIfNeeded();
      }
      this.battleView.update(this.battleState, this.battlePaused, this.save.soundMuted);
    } else if (this.activeScene === 'custom') {
      this.customView.tick(rawDt, this.save.loadout);
    } else if (this.activeScene === 'control') {
      this.controlView.tick(rawDt);
    }

    requestAnimationFrame((nextTs) => this.loop(nextTs));
  }
}

if (typeof document !== 'undefined') {
  const appRoot = document.getElementById('app');
  if (appRoot) {
    new AppController(appRoot);
  }
}
