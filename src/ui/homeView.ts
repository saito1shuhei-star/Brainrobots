import {
  ENDLESS_MISSION_DEF,
  ENDLESS_MISSION_ID,
  getMissionById,
  isEndlessUnlocked,
  isMissionUnlocked,
  MISSIONS,
} from '../data/missions';
import {
  AVIONICS,
  BATTERIES,
  COOLINGS,
  countUnlockedParts,
  FRAMES,
  MOTORS,
  PROPULSORS,
  SENSORS,
  TOTAL_PARTS_COUNT,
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
          <header class="home-topbar glass-bar">
            <div class="brand">
              <span class="brand-name">BRAINROBOTS</span>
              <span class="brand-ver">v1.2</span>
            </div>
            <div class="home-topbar-right">
              <div class="home-meta" data-role="home-meta"></div>
              <button type="button" class="pill-btn mute-btn" data-role="home-mute-btn" aria-label="サウンド切替">🔊 ON</button>
            </div>
          </header>

          <div class="home-body">
            <section class="home-loadout-card glass-panel" data-role="home-loadout"></section>

            <section class="home-mission-card glass-panel" aria-label="出撃ミッション選択">
              <div class="home-section-head">
                <h2>出撃ミッション</h2>
                <span class="home-section-kicker">URBAN / 140m / LEO</span>
              </div>
              <div class="mission-list home-mission-list" data-role="home-missions"></div>
              <p class="mission-desc home-mission-desc" data-role="home-mission-desc"></p>
            </section>
          </div>

          <nav class="home-dock" aria-label="メイン操作">
            <button type="button" class="dock-btn tonal" data-action="home-custom">
              <span class="dock-btn-title">カスタム整備</span>
              <span class="dock-btn-sub" data-role="custom-sub">8形態ロボ＆57パーツ</span>
            </button>
            <button type="button" class="dock-btn tonal" data-action="home-control">
              <span class="dock-btn-title">研究・姿勢制御</span>
              <span class="dock-btn-sub" data-role="control-sub">AI育成・試射</span>
            </button>
            <button type="button" class="dock-btn deploy" data-action="home-deploy">
              <span class="dock-btn-title">▶ 出撃</span>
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
      (ctrl.exp >= reqExp || save.researchTokens >= reqRt);

    this.metaEl.innerHTML = `
      <span class="rt-pill">${save.researchTokens} RT</span>
      <span class="meta-pill ${canLvUp ? 'highlight' : ''}">AI Lv.${ctrl.level}${canLvUp ? ' ↑' : ''}</span>
      <span class="meta-pill">${save.wins}勝 / ${save.battlesPlayed}戦</span>
    `;

    const frame = FRAMES[save.loadout.frameId];
    const motor = MOTORS[save.loadout.motorId];
    const prop = PROPULSORS[save.loadout.propulsorId];
    const weapon = WEAPONS[save.loadout.weaponId];
    const sensor = SENSORS[save.loadout.sensorId];
    const avionics = AVIONICS[save.loadout.avionicsId];
    const battery = BATTERIES[save.loadout.batteryId];
    const cooling = COOLINGS[save.loadout.coolingId];
    const stats = computeStats(save.loadout, save.control);
    const dps = Math.round(
      (weapon.damage * weapon.pellets) / Math.max(0.05, weapon.fireInterval),
    );

    this.loadoutCardEl.innerHTML = `
      <div class="home-loadout-head">
        <span class="home-unit-id">BR-01 機体構成</span>
        <span class="home-drag-hint">ドラッグで回転</span>
      </div>
      <div class="home-subsys-grid">
        <div class="subsys-item"><span>武装</span><strong>${escapeHtml(weapon.shortName)}</strong></div>
        <div class="subsys-item"><span>機枠</span><strong>${escapeHtml(frame.shortName)}</strong></div>
        <div class="subsys-item"><span>駆動</span><strong>${escapeHtml(motor.shortName)} / ${escapeHtml(prop.shortName)}</strong></div>
        <div class="subsys-item"><span>電子</span><strong>${escapeHtml(sensor.shortName)} / ${escapeHtml(avionics.shortName)}</strong></div>
        <div class="subsys-item full"><span>熱電</span><strong>${escapeHtml(battery.shortName)} ＋ ${escapeHtml(cooling.shortName)}</strong></div>
      </div>
      <div class="spec-chips">
        <span>${stats.totalMass}kg</span>
        <span>HP ${stats.maxHp}</span>
        <span>速度 ${Math.round(stats.maxSpeed)}</span>
        <span>火力 ${dps}/s</span>
      </div>
    `;

    const unlockedCount = countUnlockedParts(save.unlockedParts);
    this.customSubEl.textContent = `8系統・開発 ${unlockedCount}/${TOTAL_PARTS_COUNT}`;
    this.controlSubEl.textContent = canLvUp
      ? `Lv.${ctrl.level} → ${ctrl.level + 1} 強化可能`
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
      const urbanClass = m.environment === 'urban' ? 'urban' : '';
      const prefix =
        m.environment === 'orbital' ? '🛰 ' : m.environment === 'urban' ? '🏙 ' : '';
      const rankHtml = rec?.bestRank
        ? `<span class="rank-badge rank-${rec.bestRank.toLowerCase()}">${rec.bestRank}</span>`
        : unlocked
          ? `<span class="rank-badge rank-none">未クリア</span>`
          : `<span class="rank-badge rank-lock">🔒</span>`;
      const bonusNote =
        unlocked && !rec?.firstSClaimed
          ? `初回S +${m.firstSTokens}RT`
          : `報酬 ${m.rewardTokensWin}RT〜`;
      const lockNote = unlocked
        ? `${m.subtitle} ・ ${bonusNote}`
        : `試験0${m.order - 1}クリアで解放`;

      return `
        <button type="button" class="mission-card ${orbitalClass} ${urbanClass} ${selected} ${unlocked ? '' : 'locked'}" data-mission-id="${m.id}" ${unlocked ? '' : 'disabled'}>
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
          <span class="rank-badge ${endlessUnlocked ? 'rank-endless' : 'rank-lock'}">${endlessUnlocked ? `最高 W${save.endlessBestWave}` : '🔒'}</span>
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
