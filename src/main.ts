import './style.css';
import { getMissionById } from './data/missions';
import { DEFAULT_LOADOUT, FRAMES, PROPULSIONS, THERMALS, WEAPONS } from './data/parts';
import {
  createBattleState,
  FIXED_DT,
  stepBattle,
  trySelectEnemyAtPoint,
} from './game/physics';
import { clamp, getExpForNextLevel, MAX_CONTROL_LEVEL } from './game/stats';
import type {
  BattleState,
  ControlProfile,
  Loadout,
  SaveData,
  TacticalOrders,
} from './game/types';
import { BattleView } from './ui/battleView';
import { ControlView } from './ui/controlView';
import { CustomView } from './ui/customView';

const SAVE_KEY = 'brainrobots_v02_save';
const LEGACY_SAVE_KEY = 'brainrobots_v01_save';

type ActiveTab = 'battle' | 'custom' | 'control';

function createDefaultSave(): SaveData {
  return {
    loadout: { ...DEFAULT_LOADOUT },
    control: { level: 1, exp: 0, tuning: 50 },
    selectedMissionId: 'formation_std',
    battlesPlayed: 0,
    wins: 0,
  };
}

function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const def = createDefaultSave();

    const frameId =
      parsed.loadout?.frameId && parsed.loadout.frameId in FRAMES
        ? parsed.loadout.frameId
        : def.loadout.frameId;
    const propulsionId =
      parsed.loadout?.propulsionId && parsed.loadout.propulsionId in PROPULSIONS
        ? parsed.loadout.propulsionId
        : def.loadout.propulsionId;
    const weaponId =
      parsed.loadout?.weaponId && parsed.loadout.weaponId in WEAPONS
        ? parsed.loadout.weaponId
        : def.loadout.weaponId;
    const thermalId =
      parsed.loadout?.thermalId && parsed.loadout.thermalId in THERMALS
        ? parsed.loadout.thermalId
        : def.loadout.thermalId;

    const level = clamp(Math.round(parsed.control?.level ?? 1), 1, MAX_CONTROL_LEVEL);
    const exp = Math.max(0, Math.round(parsed.control?.exp ?? 0));
    const tuning = clamp(Math.round(parsed.control?.tuning ?? 50), 0, 100);

    return {
      loadout: { frameId, propulsionId, weaponId, thermalId },
      control: { level, exp, tuning },
      selectedMissionId: getMissionById(parsed.selectedMissionId ?? def.selectedMissionId).id,
      battlesPlayed: Math.max(0, parsed.battlesPlayed ?? 0),
      wins: Math.max(0, parsed.wins ?? 0),
    };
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
            <span class="brand-ver">v0.2 3D</span>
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

      <div class="portrait-guard" role="dialog" aria-modal="true" aria-label="画面向き案内">
        <div class="portrait-card">
          <svg class="portrait-icon" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect x="10" y="16" width="24" height="38" rx="4" stroke="currentColor" stroke-width="2.5" opacity="0.45" />
            <rect x="20" y="26" width="34" height="22" rx="4" stroke="#22d3ee" stroke-width="2.5" />
            <path d="M44 12c6 2 10 7 11 13" stroke="#22d3ee" stroke-width="2.5" stroke-linecap="round" />
            <path d="M51 22l4 3.5 3.5-4" stroke="#22d3ee" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <h2>横向きにしてプレイしてください</h2>
          <p>BRAINROBOTS は横画面専用レイアウトです。端末を横に回転すると自動で開始します。</p>
        </div>
      </div>
    `;

    this.headerMetaEl = root.querySelector('[data-role="header-meta"]') as HTMLElement;
    this.tabButtons = root.querySelectorAll<HTMLButtonElement>('[data-tab]');
    this.panelBattle = root.querySelector('[data-panel="battle"]') as HTMLElement;
    this.panelCustom = root.querySelector('[data-panel="custom"]') as HTMLElement;
    this.panelControl = root.querySelector('[data-panel="control"]') as HTMLElement;

    this.battleView = new BattleView(this.panelBattle, {
      onSelectMission: (missionId) => {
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
      onGoToControlTab: () => this.switchTab('control'),
      onTapArena: (arenaX, arenaY) => {
        trySelectEnemyAtPoint(this.battleState, arenaX, arenaY);
      },
    });

    this.customView = new CustomView(
      this.panelCustom,
      this.save.loadout,
      this.save.control,
      {
        onChangeLoadout: (nextLoadout: Loadout) => {
          this.save.loadout = nextLoadout;
          persistSaveData(this.save);
          if (this.battleState.phase !== 'running') {
            this.resetBattleToReady();
          }
          this.customView.render(this.save.loadout, this.save.control);
        },
      },
    );

    this.controlView = new ControlView(
      this.panelControl,
      this.save.loadout,
      this.save.control,
      {
        onLevelUp: () => {
          const ctrl = this.save.control;
          const req = getExpForNextLevel(ctrl.level);
          if (ctrl.level < MAX_CONTROL_LEVEL && ctrl.exp >= req) {
            ctrl.exp -= req;
            ctrl.level += 1;
            persistSaveData(this.save);
            this.syncAllViewsAfterProfileChange();
          }
        },
        onCalibrateTrain: () => {
          if (this.save.control.level < MAX_CONTROL_LEVEL) {
            this.save.control.exp += 30;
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
    this.customView.render(this.save.loadout, this.save.control);
    this.controlView.render(this.save.loadout, this.save.control);

    requestAnimationFrame((ts) => this.loop(ts));
  }

  private makeFreshBattleState(): BattleState {
    const mission = getMissionById(this.save.selectedMissionId);
    return createBattleState(mission, this.save.loadout, this.save.control, this.orders);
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
      this.customView.render(this.save.loadout, this.save.control);
    } else if (this.activeTab === 'control') {
      this.controlView.render(this.save.loadout, this.save.control);
    }
  }

  private updateHeaderMeta(): void {
    const c: ControlProfile = this.save.control;
    const req = getExpForNextLevel(c.level);
    const readyMark = c.level < MAX_CONTROL_LEVEL && c.exp >= req ? ' • LvUP可' : '';
    this.headerMetaEl.textContent = `制御Lv.${c.level} (${this.save.wins}勝/${this.save.battlesPlayed}戦)${readyMark}`;
  }

  private switchTab(tab: ActiveTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;

    this.tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.panelBattle.classList.toggle('active', tab === 'battle');
    this.panelCustom.classList.toggle('active', tab === 'custom');
    this.panelControl.classList.toggle('active', tab === 'control');

    if (tab === 'custom') {
      this.customView.render(this.save.loadout, this.save.control);
    } else if (tab === 'control') {
      this.controlView.render(this.save.loadout, this.save.control);
    }
  }

  private commitBattleResultIfNeeded(): void {
    if (
      this.battleResultCommitted ||
      (this.battleState.phase !== 'won' && this.battleState.phase !== 'lost') ||
      !this.battleState.result
    ) {
      return;
    }
    this.battleResultCommitted = true;
    this.save.battlesPlayed += 1;
    if (this.battleState.result.won) {
      this.save.wins += 1;
    }
    if (this.save.control.level < MAX_CONTROL_LEVEL) {
      this.save.control.exp += this.battleState.result.earnedExp;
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

    if (window.innerWidth < window.innerHeight) {
      this.accumulator = 0;
      requestAnimationFrame((nextTs) => this.loop(nextTs));
      return;
    }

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
      );
    } else if (this.activeTab === 'custom') {
      this.customView.tick(rawDt, this.save.loadout);
    } else if (this.activeTab === 'control') {
      this.controlView.tick(rawDt);
    }

    requestAnimationFrame((nextTs) => this.loop(nextTs));
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new AppController(appRoot);
}
