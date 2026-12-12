import {
  ENDLESS_MISSION_DEF,
  ENDLESS_MISSION_ID,
  getMissionById,
  isEndlessUnlocked,
  isMissionUnlocked,
  MISSIONS,
} from '../data/missions';
import {
  FRAME_LIST,
  FRAMES,
  PROPULSION_LIST,
  PROPULSIONS,
  THERMAL_LIST,
  THERMALS,
  WEAPON_LIST,
  WEAPONS,
} from '../data/parts';
import { CustomPreview3D } from '../game/renderer3d';
import {
  computeStats,
  getExpForNextLevel,
  getTokensForNextLevel,
  MAX_CONTROL_LEVEL,
} from '../game/stats';
import type { Loadout, SaveData } from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface HomeViewCallbacks {
  onSelectMission: (missionId: string) => void;
  onStartBattle: () => void;
  onOpenCustom: () => void;
  onOpenControl: () => void;
  onToggleMute: () => void;
}

export class HomeView {
  private root: HTMLElement;
  private callbacks: HomeViewCallbacks;
  private preview3d!: CustomPreview3D;

  private metaEl!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private loadoutCardEl!: HTMLElement;
  private missionListEl!: HTMLElement;
  private missionDescEl!: HTMLElement;
  private deploySubEl!: HTMLElement;
  private customSubEl!: HTMLElement;
  private controlSubEl!: HTMLElement;
  private lastMissionSig = '';

  constructor(root: HTMLElement, callbacks: HomeViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="home-scene">
        <canvas class="home-bg-canvas" data-role="home-3d"></canvas>

        <div class="home-ui">
          <header class="home-topbar">
            <div class="brand">
              <span class="brand-name">BRAINROBOTS</span>
              <span class="brand-ver">v0.6 MANUAL 3D</span>
            </div>
            <div class="home-topbar-right">
              <div class="home-meta" data-role="home-meta"></div>
              <button type="button" class="osd-btn mute-btn" data-role="home-mute-btn" aria-label="サウンド切替">🔊 音ON</button>
            </div>
          </header>

          <div class="home-body">
            <section class="home-loadout-card" data-role="home-loadout"></section>

            <section class="home-mission-card" aria-label="出撃ミッション選択">
              <div class="home-section-head">
                <h2>出撃ミッション</h2>
                <span class="home-section-kicker">140m HANGAR / LEO ORBIT</span>
              </div>
              <div class="mission-list home-mission-list" data-role="home-missions"></div>
              <p class="mission-desc home-mission-desc" data-role="home-mission-desc"></p>
            </section>
          </div>

          <nav class="home-dock" aria-label="メイン操作">
            <button type="button" class="dock-btn" data-action="home-custom">
              <span class="dock-btn-title">カスタム</span>
              <span class="dock-btn-sub" data-role="custom-sub">パーツ開発・換装</span>
            </button>
            <button type="button" class="dock-btn" data-action="home-control">
              <span class="dock-btn-title">研究（姿勢制御）</span>
              <span class="dock-btn-sub" data-role="control-sub">AI育成・試射</span>
            </button>
            <button type="button" class="dock-btn deploy" data-action="home-deploy">
              <span class="dock-btn-title">▶ 出撃（戦闘）</span>
              <span class="dock-btn-sub" data-role="deploy-sub">試験01</span>
            </button>
          </nav>
        </div>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    this.preview3d = new CustomPreview3D(q<HTMLCanvasElement>('home-3d'), {
      screenOffsetX: 0.18,
    });
    this.metaEl = q<HTMLElement>('home-meta');
    this.muteBtn = q<HTMLButtonElement>('home-mute-btn');
    this.loadoutCardEl = q<HTMLElement>('home-loadout');
    this.missionListEl = q<HTMLElement>('home-missions');
    this.missionDescEl = q<HTMLElement>('home-mission-desc');
    this.deploySubEl = q<HTMLElement>('deploy-sub');
    this.customSubEl = q<HTMLElement>('custom-sub');
    this.controlSubEl = q<HTMLElement>('control-sub');

    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.root
      .querySelector<HTMLButtonElement>('[data-action="home-custom"]')
      ?.addEventListener('click', () => this.callbacks.onOpenCustom());
    this.root
      .querySelector<HTMLButtonElement>('[data-action="home-control"]')
      ?.addEventListener('click', () => this.callbacks.onOpenControl());
    this.root
      .querySelector<HTMLButtonElement>('[data-action="home-deploy"]')
      ?.addEventListener('click', () => this.callbacks.onStartBattle());
  }

  public render(save: SaveData): void {
    this.preview3d.setLoadout(save.loadout);

    this.muteBtn.textContent = save.soundMuted ? '🔇 OFF' : '🔊 ON';
    this.muteBtn.classList.toggle('muted', save.soundMuted);

    const ctrl = save.control;
    const reqExp = getExpForNextLevel(ctrl.level);
    const reqRt = getTokensForNextLevel(ctrl.level);
    const canLvUp =
      ctrl.level < MAX_CONTROL_LEVEL &&
      ctrl.exp >= reqExp &&
      save.researchTokens >= reqRt;

    this.metaEl.innerHTML = `
      <span class="rt-pill">所持 ${save.researchTokens} RT</span>
      <span class="meta-pill ${canLvUp ? 'highlight' : ''}">AI Lv.${ctrl.level}${canLvUp ? ' • LvUP可' : ''}</span>
      <span class="meta-pill">${save.wins}勝 / ${save.battlesPlayed}戦</span>
    `;

    const frame = FRAMES[save.loadout.frameId];
    const prop = PROPULSIONS[save.loadout.propulsionId];
    const weapon = WEAPONS[save.loadout.weaponId];
    const thermal = THERMALS[save.loadout.thermalId];
    const stats = computeStats(save.loadout, save.control);

    this.loadoutCardEl.innerHTML = `
      <div class="home-loadout-head">
        <span class="home-unit-id">機体構成 BR-01</span>
        <span class="home-drag-hint">背景ドラッグで機体回転</span>
      </div>
      <div class="home-parts-line">
        ${escapeHtml(frame.shortName)} ／ ${escapeHtml(prop.shortName)} ／ ${escapeHtml(weapon.shortName)} ／ ${escapeHtml(thermal.shortName)}
      </div>
      <div class="spec-chips">
        <span>重量 ${stats.totalMass}kg</span>
        <span>HP ${stats.maxHp}</span>
        <span>速度 ${Math.round(stats.maxSpeed)}</span>
        <span>1射反動 ${stats.recoilImpactEstimate === 0 ? '無' : `-${stats.recoilImpactEstimate.toFixed(1)}%`}</span>
      </div>
    `;

    const unlockedCount =
      save.unlockedParts.frames.length +
      save.unlockedParts.propulsions.length +
      save.unlockedParts.weapons.length +
      save.unlockedParts.thermals.length;
    const totalCount =
      FRAME_LIST.length +
      PROPULSION_LIST.length +
      WEAPON_LIST.length +
      THERMAL_LIST.length;
    this.customSubEl.textContent = `開発 ${unlockedCount}/${totalCount}種`;
    this.controlSubEl.textContent = canLvUp
      ? `Lv.${ctrl.level} → ${ctrl.level + 1} 可能`
      : `Lv.${ctrl.level} ・ 調整 ${ctrl.tuning}`;

    const selectedMission =
      save.selectedMissionId === ENDLESS_MISSION_ID
        ? ENDLESS_MISSION_DEF
        : getMissionById(save.selectedMissionId);
    this.deploySubEl.textContent = selectedMission.title;
    this.missionDescEl.textContent = selectedMission.description;

    const sig = `${save.selectedMissionId}|${save.endlessBestWave}|${JSON.stringify(save.missionRecords)}`;
    if (sig !== this.lastMissionSig) {
      this.lastMissionSig = sig;
      const prevScroll = this.missionListEl.scrollTop;
      this.renderMissionList(save);
      this.missionListEl.scrollTop = prevScroll;
    }
  }

  private renderMissionList(save: SaveData): void {
    const missionCards = MISSIONS.map((m) => {
      const unlocked = isMissionUnlocked(m.id, save.missionRecords);
      const rec = save.missionRecords[m.id];
      const selected = m.id === save.selectedMissionId ? 'selected' : '';
      const orbitalClass = m.environment === 'orbital' ? 'orbital' : '';
      const prefix = m.environment === 'orbital' ? '🛰 ' : '';
      const rankHtml = rec?.bestRank
        ? `<span class="rank-badge rank-${rec.bestRank.toLowerCase()}">${rec.bestRank}</span>`
        : unlocked
          ? `<span class="rank-badge rank-none">未クリア</span>`
          : `<span class="rank-badge rank-lock">🔒</span>`;
      const bonusNote =
        unlocked && !rec?.firstSClaimed
          ? `初回S+${m.firstSTokens}RT`
          : `報酬${m.rewardTokensWin}RT〜`;
      const lockNote = unlocked
        ? `${m.subtitle} ・ ${bonusNote}`
        : `試験0${m.order - 1}クリアで解放`;

      return `
        <button type="button" class="mission-card ${orbitalClass} ${selected} ${unlocked ? '' : 'locked'}" data-mission-id="${m.id}" ${unlocked ? '' : 'disabled'}>
          <div class="mission-row-top">
            <span class="mission-title">${prefix}${escapeHtml(m.title)}</span>
            ${rankHtml}
          </div>
          <div class="mission-sub">${escapeHtml(lockNote)}</div>
        </button>
      `;
    }).join('');

    const endlessUnlocked = isEndlessUnlocked(save.missionRecords);
    const endlessSelected = save.selectedMissionId === ENDLESS_MISSION_ID ? 'selected' : '';
    const endlessCard = `
      <button type="button" class="mission-card endless ${endlessSelected} ${endlessUnlocked ? '' : 'locked'}" data-mission-id="${ENDLESS_MISSION_ID}" ${endlessUnlocked ? '' : 'disabled'}>
        <div class="mission-row-top">
          <span class="mission-title">${escapeHtml(ENDLESS_MISSION_DEF.title)}</span>
          <span class="rank-badge ${endlessUnlocked ? 'rank-endless' : 'rank-lock'}">${endlessUnlocked ? `最高W${save.endlessBestWave}` : '🔒'}</span>
        </div>
        <div class="mission-sub">${endlessUnlocked ? ENDLESS_MISSION_DEF.subtitle : '試験03クリアで解放'}</div>
      </button>
    `;

    this.missionListEl.innerHTML = `${missionCards}${endlessCard}`;
    this.missionListEl.querySelectorAll<HTMLButtonElement>('[data-mission-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.missionId;
        if (id) this.callbacks.onSelectMission(id);
      });
    });
  }

  public tick(dt: number, loadout: Loadout): void {
    this.preview3d.tick(dt, loadout);
  }
}
