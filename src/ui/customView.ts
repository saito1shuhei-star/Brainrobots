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
  PropulsionId,
  ThermalId,
  WeaponId,
} from '../game/types';
import { escapeHtml } from './canvasUtils';

type PartCategory = 'frame' | 'propulsion' | 'weapon' | 'thermal';

export interface CustomViewCallbacks {
  onChangeLoadout: (next: Loadout) => void;
}

export class CustomView {
  private root: HTMLElement;
  private callbacks: CustomViewCallbacks;
  private category: PartCategory = 'frame';
  private preview3d!: CustomPreview3D;

  private summaryEl!: HTMLElement;
  private statsGridEl!: HTMLElement;
  private catTabsEl!: HTMLElement;
  private partsListEl!: HTMLElement;

  private currentLoadout!: Loadout;
  private currentControl!: ControlProfile;

  constructor(
    root: HTMLElement,
    initialLoadout: Loadout,
    initialControl: ControlProfile,
    callbacks: CustomViewCallbacks,
  ) {
    this.root = root;
    this.currentLoadout = initialLoadout;
    this.currentControl = initialControl;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="split-layout">
        <section class="split-left card custom-preview-pane">
          <div class="preview-3d-wrap">
            <canvas class="preview-3d-canvas" data-role="preview-3d"></canvas>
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
    this.summaryEl = q<HTMLElement>('preview-summary');
    this.statsGridEl = q<HTMLElement>('stats-grid');
    this.catTabsEl = q<HTMLElement>('cat-tabs');
    this.partsListEl = q<HTMLElement>('parts-list');

    this.catTabsEl.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.category = btn.dataset.cat as PartCategory;
        this.render(this.currentLoadout, this.currentControl);
      });
    });
  }

  public render(loadout: Loadout, control: ControlProfile): void {
    this.currentLoadout = loadout;
    this.currentControl = control;
    this.preview3d.setLoadout(loadout);

    const stats = computeStats(loadout, control);
    const weapon = WEAPONS[loadout.weaponId];
    const frame = FRAMES[loadout.frameId];
    const propulsion = PROPULSIONS[loadout.propulsionId];
    const thermal = THERMALS[loadout.thermalId];
    const twRatio = (propulsion.thrust / (stats.totalMass * 9.8)).toFixed(1);

    this.summaryEl.innerHTML = `
      <div class="preview-title">機体構成 BR-01 (3Dプレビュー)</div>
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
      <div class="stat-item"><span>1射反動負荷</span><strong>-${stats.recoilImpactEstimate.toFixed(1)}%</strong></div>
      <div class="stat-item"><span>適正交戦距離</span><strong>${weapon.optimalRange} px</strong></div>
    `;

    this.catTabsEl.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === this.category);
    });

    this.partsListEl.innerHTML = this.renderPartsForCategory(loadout);
    this.partsListEl.querySelectorAll<HTMLButtonElement>('[data-part-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const partId = btn.dataset.partId!;
        const next: Loadout = { ...loadout };
        if (this.category === 'frame') next.frameId = partId as FrameId;
        else if (this.category === 'propulsion') next.propulsionId = partId as PropulsionId;
        else if (this.category === 'weapon') next.weaponId = partId as WeaponId;
        else next.thermalId = partId as ThermalId;
        this.callbacks.onChangeLoadout(next);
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

  private renderPartsForCategory(loadout: Loadout): string {
    if (this.category === 'frame') {
      return FRAME_LIST.map((p) =>
        this.renderPartCard(
          p.id,
          loadout.frameId === p.id,
          p.name,
          p.description,
          [
            `重量 ${p.mass}kg`,
            `基本慣性 ${p.inertiaBase}`,
            `HP ${p.maxHp}`,
            `装甲軽減 ${Math.round(p.armorMitigation * 100)}%`,
          ],
        ),
      ).join('');
    }
    if (this.category === 'propulsion') {
      return PROPULSION_LIST.map((p) =>
        this.renderPartCard(
          p.id,
          loadout.propulsionId === p.id,
          p.name,
          p.description,
          [
            `重量 ${p.mass}kg`,
            `推力 ${p.thrust}`,
            `旋回トルク ${p.torque}`,
            `移動発熱 ${p.heatMove}/s`,
          ],
        ),
      ).join('');
    }
    if (this.category === 'weapon') {
      return WEAPON_LIST.map((p) =>
        this.renderPartCard(
          p.id,
          loadout.weaponId === p.id,
          p.name,
          p.description,
          [
            `威力 ${p.damage}${p.pellets > 1 ? `×${p.pellets}` : ''}`,
            `連射 ${p.fireInterval}s`,
            `反動 ${p.recoilTorque}`,
            `発熱 ${p.heatPerShot}/発`,
          ],
        ),
      ).join('');
    }
    return THERMAL_LIST.map((p) =>
      this.renderPartCard(
        p.id,
        loadout.thermalId === p.id,
        p.name,
        p.description,
        [
          `重量 ${p.mass}kg`,
          `電力 ${p.maxPower} (+${p.powerRegen}/s)`,
          `熱容量 +${p.heatCapacity}℃`,
          `冷却 ${p.coolingRate}℃/s`,
        ],
      ),
    ).join('');
  }

  private renderPartCard(
    id: string,
    selected: boolean,
    name: string,
    description: string,
    metrics: string[],
  ): string {
    return `
      <button type="button" class="part-card ${selected ? 'selected' : ''}" data-part-id="${id}">
        <div class="part-head">
          <span class="part-name">${escapeHtml(name)}</span>
          <span class="part-tag">${selected ? '装備中' : '選択'}</span>
        </div>
        <p class="part-desc">${escapeHtml(description)}</p>
        <div class="part-metrics">
          ${metrics.map((m) => `<span>${escapeHtml(m)}</span>`).join('')}
        </div>
      </button>
    `;
  }
}
