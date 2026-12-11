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
import { renderPreviewDrone } from '../game/renderer';
import { computeStats } from '../game/stats';
import type {
  ControlProfile,
  FrameId,
  Loadout,
  PropulsionId,
  ThermalId,
  WeaponId,
} from '../game/types';
import { escapeHtml, syncCanvasDpr } from './canvasUtils';

type PartCategory = 'frame' | 'propulsion' | 'weapon' | 'thermal';

export interface CustomViewCallbacks {
  onChangeLoadout: (next: Loadout) => void;
}

export class CustomView {
  private root: HTMLElement;
  private callbacks: CustomViewCallbacks;
  private category: PartCategory = 'frame';

  constructor(root: HTMLElement, callbacks: CustomViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  public render(loadout: Loadout, control: ControlProfile): void {
    const stats = computeStats(loadout, control);
    const weapon = WEAPONS[loadout.weaponId];
    const frame = FRAMES[loadout.frameId];
    const propulsion = PROPULSIONS[loadout.propulsionId];
    const thermal = THERMALS[loadout.thermalId];

    const twRatio = (propulsion.thrust / (stats.totalMass * 9.8)).toFixed(1);

    this.root.innerHTML = `
      <div class="scroll-panel">
        <section class="card preview-section">
          <div class="preview-header">
            <canvas class="preview-canvas" data-role="preview-canvas"></canvas>
            <div class="preview-summary">
              <div class="preview-title">機体構成 BR-01</div>
              <div class="preview-parts-text">
                ${escapeHtml(frame.shortName)} ／ ${escapeHtml(propulsion.shortName)}<br>
                ${escapeHtml(weapon.shortName)} ／ ${escapeHtml(thermal.shortName)}
              </div>
              <div class="spec-chips">
                <span>総重量 ${stats.totalMass}kg</span>
                <span>慣性 ${stats.inertia.toFixed(1)}kg·m²</span>
                <span>推力比 ${twRatio}</span>
              </div>
            </div>
          </div>

          <div class="stats-grid">
            <div class="stat-item"><span>耐久 HP</span><strong>${stats.maxHp} <small>(軽減${Math.round(stats.armorMitigation * 100)}%)</small></strong></div>
            <div class="stat-item"><span>最大速度</span><strong>${Math.round(stats.maxSpeed)} px/s</strong></div>
            <div class="stat-item"><span>電力容量</span><strong>${stats.maxPower} <small>(+${stats.powerRegen.toFixed(1)}/s)</small></strong></div>
            <div class="stat-item"><span>熱容量</span><strong>+${stats.heatCapacity}℃ <small>(-${stats.coolingRate.toFixed(1)}/s)</small></strong></div>
            <div class="stat-item"><span>1射反動負荷</span><strong>-${stats.recoilImpactEstimate.toFixed(1)}%</strong></div>
            <div class="stat-item"><span>適正交戦距離</span><strong>${weapon.optimalRange} px</strong></div>
          </div>
        </section>

        <section class="category-tabs" role="tablist">
          ${this.renderCatTab('frame', 'フレーム')}
          ${this.renderCatTab('propulsion', '推進')}
          ${this.renderCatTab('weapon', '武装')}
          ${this.renderCatTab('thermal', '電池/冷却')}
        </section>

        <section class="parts-list">
          ${this.renderPartsForCategory(loadout)}
        </section>
      </div>
    `;

    const canvas = this.root.querySelector<HTMLCanvasElement>('[data-role="preview-canvas"]');
    if (canvas) {
      const synced = syncCanvasDpr(canvas);
      if (synced) {
        renderPreviewDrone(synced.ctx, loadout, synced.width, synced.height);
      }
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.category = btn.dataset.cat as PartCategory;
        this.render(loadout, control);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-part-id]').forEach((btn) => {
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
