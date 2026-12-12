import './style.css';
import {
  ENDLESS_MISSION_ID,
  getMissionById,
  isMissionUnlocked,
} from './data/missions';
import {
  DEFAULT_LOADOUT,
  FRAMES,
  INITIAL_UNLOCKED_PARTS,
  PROPULSIONS,
  THERMALS,
  WEAPONS,
} from './data/parts';
import {
  createBattleState,
  evaluateBattleRewards,
  FIXED_DT,
  stepBattle,
  trySelectEnemyAtPoint,
} from './game/physics';
import {
  CALIBRATION_EXP_GAIN,
  CALIBRATION_TOKEN_COST,
  clamp,
  getExpForNextLevel,
  getTokensForNextLevel,
  MAX_CONTROL_LEVEL,
} from './game/stats';
import type {
  BattleState,
  ControlProfile,
  FrameId,
  Loadout,
  MissionRank,
  MissionRecord,
  PartCategory,
  PropulsionId,
  SaveData,
  TacticalOrders,
  ThermalId,
  UnlockedParts,
  WeaponId,
} from './game/types';
import { BattleView } from './ui/battleView';
import { ControlView } from './ui/controlView';
import { CustomView } from './ui/customView';

const SAVE_KEY = 'brainrobots_v03_save';
const LEGACY_KEYS = ['brainrobots_v02_save', 'brainrobots_v01_save'] as const;

type ActiveTab = 'battle' | 'custom' | 'control';

function cloneInitialUnlocked(): UnlockedParts {
  return {
    frames: [...INITIAL_UNLOCKED_PARTS.frames],
    propulsions: [...INITIAL_UNLOCKED_PARTS.propulsions],
    weapons: [...INITIAL_UNLOCKED_PARTS.weapons],
    thermals: [...INITIAL_UNLOCKED_PARTS.thermals],
  };
}

export function createDefaultSave(): SaveData {
  return {
    loadout: { ...DEFAULT_LOADOUT },
    control: { level: 1, exp: 0, tuning: 50 },
    selectedMissionId: 'formation_std',
    researchTokens: 0,
    unlockedParts: cloneInitialUnlocked(),
    missionRecords: {},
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

const RANK_ORDER: Record<MissionRank, number> = { S: 3, A: 2, B: 1 };

export function migrateSaveData(raw: string | null): SaveData {
  if (!raw) return createDefaultSave();
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const def = createDefaultSave();

    const frameId: FrameId =
      parsed.loadout?.frameId && parsed.loadout.frameId in FRAMES
        ? parsed.loadout.frameId
        : def.loadout.frameId;
    const propulsionId: PropulsionId =
      parsed.loadout?.propulsionId && parsed.loadout.propulsionId in PROPULSIONS
        ? parsed.loadout.propulsionId
        : def.loadout.propulsionId;
    const weaponId: WeaponId =
      parsed.loadout?.weaponId && parsed.loadout.weaponId in WEAPONS
        ? parsed.loadout.weaponId
        : def.loadout.weaponId;
    const thermalId: ThermalId =
      parsed.loadout?.thermalId && parsed.loadout.thermalId in THERMALS
        ? parsed.loadout.thermalId
        : def.loadout.thermalId;

    // 既存セーブで装備していたパーツは自動解放扱いにして破損を防ぐ
    const unlockedParts: UnlockedParts = {
      frames: uniqueValid<FrameId>(
        parsed.unlockedParts?.frames,
        FRAMES,
        [...INITIAL_UNLOCKED_PARTS.frames, frameId],
      ),
      propulsions: uniqueValid<PropulsionId>(
        parsed.unlockedParts?.propulsions,
        PROPULSIONS,
        [...INITIAL_UNLOCKED_PARTS.propulsions, propulsionId],
      ),
      weapons: uniqueValid<WeaponId>(
        parsed.unlockedParts?.weapons,
        WEAPONS,
        [...INITIAL_UNLOCKED_PARTS.weapons, weaponId],
      ),
      thermals: uniqueValid<ThermalId>(
        parsed.unlockedParts?.thermals,
        THERMALS,
        [...INITIAL_UNLOCKED_PARTS.thermals, thermalId],
      ),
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
      loadout: { frameId, propulsionId, weaponId, thermalId },
      control: { level, exp, tuning },
      selectedMissionId,
      researchTokens,
      unlockedParts,
      missionRecords,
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
      localStorage.getItem(LEGACY_KEYS[1]);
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
  private activeTab: ActiveTab = 'battle';
  private orders: TacticalOrders = {
    range: 'mid',
    priority: 'nearest',
    powerMode: 'normal',
  };
  private battleState: BattleState;
  private battleResultCommitted = false;

  private headerMetaEl!: HTMLElement;
  private tabButtons!: NodeListOf<HTMLButtonElement>;
  private panelBattle!: HTMLElement;
  private panelCustom!: HTMLElement;
  private panelControl!: HTMLElement;

  private battleView: BattleView;
  private customView: CustomView;
  private controlView: ControlView;

  private lastFrameTs = 0;
  private accumulator = 0;

  constructor(root: HTMLElement) {
    this.save = loadSaveData();
    this.battleState = this.makeFreshBattleState();

    root.innerHTML = `
      <div class="app-shell">
        <header class="top-bar">
          <div class="brand">
            <span class="brand-name">BRAINROBOTS</span>
            <span class="brand-ver">v0.3 3D</span>
          </div>

          <nav class="main-tabs" role="tablist">
            <button type="button" class="main-tab active" data-tab="battle">戦闘</button>
            <button type="button" class="main-tab" data-tab="custom">カスタム</button>
            <button type="button" class="main-tab" data-tab="control">姿勢制御</button>
          </nav>

          <div class="header-meta" data-role="header-meta"></div>
        </header>

        <main class="main-content">
          <div class="tab-panel active" data-panel="battle"></div>
          <div class="tab-panel" data-panel="custom"></div>
          <div class="tab-panel" data-panel="control"></div>
        </main>
      </div>
    `;

    this.headerMetaEl = root.querySelector('[data-role="header-meta"]') as HTMLElement;
    this.tabButtons = root.querySelectorAll<HTMLButtonElement>('[data-tab]');
    this.panelBattle = root.querySelector('[data-panel="battle"]') as HTMLElement;
    this.panelCustom = root.querySelector('[data-panel="custom"]') as HTMLElement;
    this.panelControl = root.querySelector('[data-panel="control"]') as HTMLElement;

    this.battleView = new BattleView(this.panelBattle, {
      onSelectMission: (missionId) => {
        if (!isMissionUnlocked(missionId, this.save.missionRecords)) return;
        this.save.selectedMissionId = missionId;
        persistSaveData(this.save);
        this.resetBattleToReady();
      },
      onStartBattle: () => {
        this.resetBattleToReady();
        this.battleState.phase = 'running';
        this.battleResultCommitted = false;
      },
      onChangeOrder: (next) => {
        this.orders = { ...this.orders, ...next };
        this.battleState.orders = { ...this.orders };
      },
      onGoToCustomTab: () => this.switchTab('custom'),
      onGoToControlTab: () => this.switchTab('control'),
      onTapArena: (arenaX, arenaY) => {
        trySelectEnemyAtPoint(this.battleState, arenaX, arenaY);
      },
    });

    this.customView = new CustomView(
      this.panelCustom,
      this.save.loadout,
      this.save.control,
      this.save.unlockedParts,
      this.save.researchTokens,
      {
        onChangeLoadout: (nextLoadout: Loadout) => {
          this.save.loadout = nextLoadout;
          persistSaveData(this.save);
          if (this.battleState.phase !== 'running') {
            this.resetBattleToReady();
          }
          this.customView.render(
            this.save.loadout,
            this.save.control,
            this.save.unlockedParts,
            this.save.researchTokens,
          );
        },
        onUnlockPart: (category, partId) => {
          this.handleUnlockPart(category, partId);
        },
      },
    );

    this.controlView = new ControlView(
      this.panelControl,
      this.save.loadout,
      this.save.control,
      this.save.researchTokens,
      {
        onLevelUp: () => {
          const ctrl = this.save.control;
          const reqExp = getExpForNextLevel(ctrl.level);
          const reqTokens = getTokensForNextLevel(ctrl.level);
          if (
            ctrl.level < MAX_CONTROL_LEVEL &&
            ctrl.exp >= reqExp &&
            this.save.researchTokens >= reqTokens
          ) {
            ctrl.exp -= reqExp;
            this.save.researchTokens -= reqTokens;
            ctrl.level += 1;
            persistSaveData(this.save);
            this.syncAllViewsAfterProfileChange();
          }
        },
        onCalibrateTrain: () => {
          if (
            this.save.control.level < MAX_CONTROL_LEVEL &&
            this.save.researchTokens >= CALIBRATION_TOKEN_COST
          ) {
            this.save.researchTokens -= CALIBRATION_TOKEN_COST;
            this.save.control.exp += CALIBRATION_EXP_GAIN;
            persistSaveData(this.save);
            this.syncAllViewsAfterProfileChange();
          }
        },
        onChangeTuning: (tuning: number) => {
          this.save.control.tuning = clamp(Math.round(tuning), 0, 100);
          persistSaveData(this.save);
          this.syncAllViewsAfterProfileChange();
        },
        onResetSave: () => {
          this.save = createDefaultSave();
          persistSaveData(this.save);
          this.resetBattleToReady();
          this.syncAllViewsAfterProfileChange();
        },
      },
    );

    this.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as ActiveTab;
        this.switchTab(tab);
      });
    });

    this.updateHeaderMeta();
    this.customView.render(
      this.save.loadout,
      this.save.control,
      this.save.unlockedParts,
      this.save.researchTokens,
    );
    this.controlView.render(
      this.save.loadout,
      this.save.control,
      this.save.researchTokens,
    );

    requestAnimationFrame((ts) => this.loop(ts));
  }

  private handleUnlockPart(category: PartCategory, partId: string): void {
    const unlocked = this.save.unlockedParts;
    if (category === 'frame' && partId in FRAMES) {
      const id = partId as FrameId;
      const cost = FRAMES[id].unlockCost;
      if (!unlocked.frames.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        unlocked.frames.push(id);
        this.save.loadout = { ...this.save.loadout, frameId: id };
      }
    } else if (category === 'propulsion' && partId in PROPULSIONS) {
      const id = partId as PropulsionId;
      const cost = PROPULSIONS[id].unlockCost;
      if (!unlocked.propulsions.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        unlocked.propulsions.push(id);
        this.save.loadout = { ...this.save.loadout, propulsionId: id };
      }
    } else if (category === 'weapon' && partId in WEAPONS) {
      const id = partId as WeaponId;
      const cost = WEAPONS[id].unlockCost;
      if (!unlocked.weapons.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        unlocked.weapons.push(id);
        this.save.loadout = { ...this.save.loadout, weaponId: id };
      }
    } else if (category === 'thermal' && partId in THERMALS) {
      const id = partId as ThermalId;
      const cost = THERMALS[id].unlockCost;
      if (!unlocked.thermals.includes(id) && this.save.researchTokens >= cost) {
        this.save.researchTokens -= cost;
        unlocked.thermals.push(id);
        this.save.loadout = { ...this.save.loadout, thermalId: id };
      }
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
    this.updateHeaderMeta();
    if (this.activeTab === 'custom') {
      this.customView.render(
        this.save.loadout,
        this.save.control,
        this.save.unlockedParts,
        this.save.researchTokens,
      );
    } else if (this.activeTab === 'control') {
      this.controlView.render(
        this.save.loadout,
        this.save.control,
        this.save.researchTokens,
      );
    }
  }

  private updateHeaderMeta(): void {
    const c: ControlProfile = this.save.control;
    const reqExp = getExpForNextLevel(c.level);
    const reqRt = getTokensForNextLevel(c.level);
    const readyMark =
      c.level < MAX_CONTROL_LEVEL &&
      c.exp >= reqExp &&
      this.save.researchTokens >= reqRt
        ? ' • LvUP可'
        : '';
    this.headerMetaEl.innerHTML = `
      <span class="rt-pill">RT: ${this.save.researchTokens}</span>
      <span>制御Lv.${c.level} (${this.save.wins}勝/${this.save.battlesPlayed}戦)${readyMark}</span>
    `;
  }

  private switchTab(tab: ActiveTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;

    this.tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.panelBattle.classList.toggle('active', tab === 'battle');
    this.panelCustom.classList.toggle('active', tab === 'custom');
    this.panelControl.classList.toggle('active', tab === 'control');

    if (tab === 'custom') {
      this.customView.render(
        this.save.loadout,
        this.save.control,
        this.save.unlockedParts,
        this.save.researchTokens,
      );
    } else if (tab === 'control') {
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
    } else if (won) {
      this.save.wins += 1;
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
    }

    persistSaveData(this.save);
    this.updateHeaderMeta();
  }

  private loop(ts: number): void {
    if (this.lastFrameTs === 0) {
      this.lastFrameTs = ts;
    }
    const rawDt = Math.min(0.08, (ts - this.lastFrameTs) / 1000);
    this.lastFrameTs = ts;

    if (this.activeTab === 'battle') {
      this.accumulator += rawDt;
      while (this.accumulator >= FIXED_DT) {
        stepBattle(this.battleState, FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.commitBattleResultIfNeeded();
      this.battleView.update(
        this.battleState,
        this.save.loadout,
        this.save.control.level,
        this.save.missionRecords,
        this.save.endlessBestWave,
      );
    } else if (this.activeTab === 'custom') {
      this.customView.tick(rawDt, this.save.loadout);
    } else if (this.activeTab === 'control') {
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
