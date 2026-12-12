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
import { computeStats } from '../game/stats';
import type {
  ControlProfile,
  FrameId,
  Loadout,
  PartCategory,
  PropulsionId,
  ThermalId,
  UnlockedParts,
  WeaponId,
} from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface CustomViewCallbacks {
  onReturnHome: () => void;
  onChangeLoadout: (next: Loadout) => void;
  onUnlockPart: (category: PartCategory, partId: string) => void;
}

export class CustomView {
  private root: HTMLElement;
  private callbacks: CustomViewCallbacks;
  private category: PartCategory = 'frame';
  private preview3d!: CustomPreview3D;

  private floatRtEl!: HTMLElement;
  private summaryEl!: HTMLElement;
  private statsGridEl!: HTMLElement;
  private catTabsEl!: HTMLElement;
  private partsListEl!: HTMLElement;

  private currentLoadout: Loadout;
  private currentControl: ControlProfile;
  private currentUnlocked: UnlockedParts;
  private currentTokens: number;

  constructor(
    root: HTMLElement,
    initialLoadout: Loadout,
    initialControl: ControlProfile,
    initialUnlocked: UnlockedParts,
    initialTokens: number,
    callbacks: CustomViewCallbacks,
  ) {
    this.root = root;
    this.currentLoadout = initialLoadout;
    this.currentControl = initialControl;
    this.currentUnlocked = initialUnlocked;
    this.currentTokens = initialTokens;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="split-layout">
        <section class="split-left card custom-preview-pane">
          <div class="preview-3d-wrap">
            <canvas class="preview-3d-canvas" data-role="preview-3d"></canvas>
            <div class="scene-float-bar">
              <button type="button" class="osd-btn" data-action="back-home">← ホーム</button>
              <span class="scene-bar-title">カスタム</span>
              <span class="rt-pill" data-role="custom-rt-pill">所持 0 RT</span>
            </div>
            <div class="preview-3d-hint">指ドラッグで360°回転</div>
          </div>
          <div class="preview-summary" data-role="preview-summary"></div>
        </section>

        <section class="split-right">
          <div class="card stats-card">
            <div class="stats-grid" data-role="stats-grid"></div>
          </div>

          <div class="category-tabs" role="tablist" data-role="cat-tabs">
            ${this.renderCatTab('frame', 'フレーム')}
            ${this.renderCatTab('propulsion', '推進')}
            ${this.renderCatTab('weapon', '武装')}
            ${this.renderCatTab('thermal', '電池/冷却')}
          </div>

          <div class="parts-list" data-role="parts-list"></div>
        </section>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    this.preview3d = new CustomPreview3D(q<HTMLCanvasElement>('preview-3d'));
    this.floatRtEl = q<HTMLElement>('custom-rt-pill');
    this.summaryEl = q<HTMLElement>('preview-summary');
    this.statsGridEl = q<HTMLElement>('stats-grid');
    this.catTabsEl = q<HTMLElement>('cat-tabs');
    this.partsListEl = q<HTMLElement>('parts-list');

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-home"]')
      ?.addEventListener('click', () => this.callbacks.onReturnHome());

    this.catTabsEl.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.category = btn.dataset.cat as PartCategory;
        this.render(
          this.currentLoadout,
          this.currentControl,
          this.currentUnlocked,
          this.currentTokens,
        );
      });
    });
  }

  public render(
    loadout: Loadout,
    control: ControlProfile,
    unlocked: UnlockedParts,
    researchTokens: number,
  ): void {
    this.currentLoadout = loadout;
    this.currentControl = control;
    this.currentUnlocked = unlocked;
    this.currentTokens = researchTokens;
    this.preview3d.setLoadout(loadout);

    const stats = computeStats(loadout, control);
    const weapon = WEAPONS[loadout.weaponId];
    const frame = FRAMES[loadout.frameId];
    const propulsion = PROPULSIONS[loadout.propulsionId];
    const thermal = THERMALS[loadout.thermalId];
    const twRatio = (propulsion.thrust / (stats.totalMass * 9.8)).toFixed(1);

    const unlockedCount =
      unlocked.frames.length +
      unlocked.propulsions.length +
      unlocked.weapons.length +
      unlocked.thermals.length;
    const totalCount =
      FRAME_LIST.length +
      PROPULSION_LIST.length +
      WEAPON_LIST.length +
      THERMAL_LIST.length;

    this.floatRtEl.textContent = `所持 ${researchTokens} RT`;

    this.summaryEl.innerHTML = `
      <div class="preview-title-row">
        <div class="preview-title">機体構成 BR-01 (3D)</div>
        <span class="rt-pill">所持 ${researchTokens} RT ・ 開発 ${unlockedCount}/${totalCount}</span>
      </div>
      <div class="preview-parts-text">
        ${escapeHtml(frame.shortName)} ／ ${escapeHtml(propulsion.shortName)} ／ ${escapeHtml(weapon.shortName)} ／ ${escapeHtml(thermal.shortName)}
      </div>
      <div class="spec-chips">
        <span>総重量 ${stats.totalMass}kg</span>
        <span>慣性 ${stats.inertia.toFixed(1)}kg·m²</span>
        <span>推力比 ${twRatio}</span>
      </div>
    `;

    this.statsGridEl.innerHTML = `
      <div class="stat-item"><span>耐久 HP</span><strong>${stats.maxHp} <small>(軽減${Math.round(stats.armorMitigation * 100)}%)</small></strong></div>
      <div class="stat-item"><span>最大速度</span><strong>${Math.round(stats.maxSpeed)} px/s</strong></div>
      <div class="stat-item"><span>電力容量</span><strong>${stats.maxPower} <small>(+${stats.powerRegen.toFixed(1)}/s)</small></strong></div>
      <div class="stat-item"><span>熱容量</span><strong>+${stats.heatCapacity}℃ <small>(-${stats.coolingRate.toFixed(1)}/s)</small></strong></div>
      <div class="stat-item"><span>1射反動負荷</span><strong>${stats.recoilImpactEstimate === 0 ? '無反動' : `-${stats.recoilImpactEstimate.toFixed(1)}%`}</strong></div>
      <div class="stat-item"><span>適正交戦距離</span><strong>${weapon.optimalRange} px</strong></div>
    `;

    this.catTabsEl.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === this.category);
    });

    this.partsListEl.innerHTML = this.renderPartsForCategory(loadout, unlocked, researchTokens);

    this.partsListEl.querySelectorAll<HTMLButtonElement>('[data-equip-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const partId = btn.dataset.equipId!;
        const next: Loadout = { ...loadout };
        if (this.category === 'frame') next.frameId = partId as FrameId;
        else if (this.category === 'propulsion') next.propulsionId = partId as PropulsionId;
        else if (this.category === 'weapon') next.weaponId = partId as WeaponId;
        else next.thermalId = partId as ThermalId;
        this.callbacks.onChangeLoadout(next);
      });
    });

    this.partsListEl.querySelectorAll<HTMLButtonElement>('[data-unlock-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const partId = btn.dataset.unlockId!;
        this.callbacks.onUnlockPart(this.category, partId);
      });
    });
  }

  public tick(dt: number, loadout: Loadout): void {
    this.preview3d.tick(dt, loadout);
  }

  private renderCatTab(cat: PartCategory, label: string): string {
    const active = this.category === cat ? 'active' : '';
    return `<button type="button" class="cat-tab ${active}" data-cat="${cat}">${label}</button>`;
  }

  private renderPartsForCategory(
    loadout: Loadout,
    unlocked: UnlockedParts,
    tokens: number,
  ): string {
    if (this.category === 'frame') {
      return FRAME_LIST.map((p) => {
        const metrics = [
          `重量 ${p.mass}kg`,
          `HP ${p.maxHp}`,
          `軽減 ${Math.round(p.armorMitigation * 100)}%`,
        ];
        if (p.coolingBonus) metrics.push(`冷却+${p.coolingBonus}`);
        if (p.evasionSpreadPenalty) metrics.push('低被弾ステルス');
        if (p.stabilityBonus >= 0.2) metrics.push('反動吸収特化');
        return this.renderPartCard(
          p.id,
          loadout.frameId === p.id,
          unlocked.frames.includes(p.id),
          p.unlockCost,
          tokens,
          p.name,
          p.description,
          metrics,
        );
      }).join('');
    }
    if (this.category === 'propulsion') {
      return PROPULSION_LIST.map((p) => {
        const metrics = [
          `重量 ${p.mass}kg`,
          `推力 ${p.thrust}`,
          `旋回 ${p.torque}`,
          `発熱 ${p.heatMove}/s`,
        ];
        if (p.powerAuxRegen > 0) metrics.push(`発電+${p.powerAuxRegen}/s`);
        if (p.moveStabilityPenalty) metrics.push('移動振動負荷');
        return this.renderPartCard(
          p.id,
          loadout.propulsionId === p.id,
          unlocked.propulsions.includes(p.id),
          p.unlockCost,
          tokens,
          p.name,
          p.description,
          metrics,
        );
      }).join('');
    }
    if (this.category === 'weapon') {
      return WEAPON_LIST.map((p) => {
        const metrics = [
          `威力 ${p.damage}${p.pellets > 1 ? `×${p.pellets}` : ''}`,
          `間隔 ${p.fireInterval}s`,
          p.recoilTorque === 0 ? '完全無反動' : `反動 ${p.recoilTorque}`,
          `熱 ${p.heatPerShot}/発`,
        ];
        if (p.kind === 'missile') metrics.push('誘導追尾');
        if (p.kind === 'laser') metrics.push('高初速光学');
        return this.renderPartCard(
          p.id,
          loadout.weaponId === p.id,
          unlocked.weapons.includes(p.id),
          p.unlockCost,
          tokens,
          p.name,
          p.description,
          metrics,
        );
      }).join('');
    }
    return THERMAL_LIST.map((p) => {
      const metrics = [
        `重量 ${p.mass}kg`,
        `電力 ${p.maxPower}(+${p.powerRegen}/s)`,
        `熱容量 +${p.heatCapacity}℃`,
        `冷却 ${p.coolingRate}℃/s`,
      ];
      if (p.stabilityBonus) metrics.push('姿勢安定補正');
      return this.renderPartCard(
        p.id,
        loadout.thermalId === p.id,
        unlocked.thermals.includes(p.id),
        p.unlockCost,
        tokens,
        p.name,
        p.description,
        metrics,
      );
    }).join('');
  }

  private renderPartCard(
    id: string,
    selected: boolean,
    isUnlocked: boolean,
    unlockCost: number,
    tokens: number,
    name: string,
    description: string,
    metrics: string[],
  ): string {
    const metricsHtml = metrics.map((m) => `<span>${escapeHtml(m)}</span>`).join('');
    if (!isUnlocked) {
      const canAfford = tokens >= unlockCost;
      return `
        <div class="part-card locked">
          <div class="part-head">
            <span class="part-name">🔒 ${escapeHtml(name)}</span>
            <span class="part-tag lock-tag">要 ${unlockCost} RT</span>
          </div>
          <p class="part-desc">${escapeHtml(description)}</p>
          <div class="part-metrics">${metricsHtml}</div>
          <button type="button" class="unlock-btn" data-unlock-id="${id}" ${canAfford ? '' : 'disabled'}>
            ${canAfford ? `開発解放して装備 (-${unlockCost} RT)` : `RT不足 (必要 ${unlockCost} RT)`}
          </button>
        </div>
      `;
    }

    return `
      <button type="button" class="part-card ${selected ? 'selected' : ''}" data-equip-id="${id}">
        <div class="part-head">
          <span class="part-name">${escapeHtml(name)}</span>
          <span class="part-tag">${selected ? '装備中' : '選択'}</span>
        </div>
        <p class="part-desc">${escapeHtml(description)}</p>
        <div class="part-metrics">${metricsHtml}</div>
      </button>
    `;
  }
}
