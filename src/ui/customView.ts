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
  LoadoutPreset,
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
  onSavePreset: (slotIndex: number) => void;
  onLoadPreset: (slotIndex: number) => void;
}

export interface PartDiffItem {
  label: string;
  text: string;
  favorable: boolean;
}

export function computePartDiffs(
  currentLoadout: Loadout,
  control: ControlProfile,
  category: PartCategory,
  candidateId: string,
): PartDiffItem[] {
  const nextLoadout: Loadout = { ...currentLoadout };
  if (category === 'frame') nextLoadout.frameId = candidateId as FrameId;
  else if (category === 'propulsion') nextLoadout.propulsionId = candidateId as PropulsionId;
  else if (category === 'weapon') nextLoadout.weaponId = candidateId as WeaponId;
  else nextLoadout.thermalId = candidateId as ThermalId;

  if (
    nextLoadout.frameId === currentLoadout.frameId &&
    nextLoadout.propulsionId === currentLoadout.propulsionId &&
    nextLoadout.weaponId === currentLoadout.weaponId &&
    nextLoadout.thermalId === currentLoadout.thermalId
  ) {
    return [];
  }

  const curStats = computeStats(currentLoadout, control);
  const nextStats = computeStats(nextLoadout, control);
  const curW = WEAPONS[currentLoadout.weaponId];
  const nextW = WEAPONS[nextLoadout.weaponId];
  const curDps = (curW.damage * curW.pellets) / Math.max(0.05, curW.fireInterval);
  const nextDps = (nextW.damage * nextW.pellets) / Math.max(0.05, nextW.fireInterval);

  const items: PartDiffItem[] = [];
  const pushDiff = (
    label: string,
    delta: number,
    unit: string,
    higherIsBetter: boolean,
    decimals = 0,
    threshold = 0.4,
  ) => {
    if (Math.abs(delta) < threshold) return;
    const sign = delta > 0 ? '+' : '';
    const formatted = decimals > 0 ? delta.toFixed(decimals) : String(Math.round(delta));
    items.push({
      label,
      text: `${label} ${sign}${formatted}${unit}`,
      favorable: higherIsBetter ? delta > 0 : delta < 0,
    });
  };

  pushDiff('HP', nextStats.maxHp - curStats.maxHp, '', true, 0, 1);
  pushDiff('速度', nextStats.maxSpeed - curStats.maxSpeed, '', true, 0, 1);
  pushDiff('火力', nextDps - curDps, '/s', true, 0, 1);
  pushDiff('反動', nextStats.recoilImpactEstimate - curStats.recoilImpactEstimate, '%', false, 1, 0.2);
  pushDiff('冷却', nextStats.coolingRate - curStats.coolingRate, '/s', true, 1, 0.2);
  pushDiff('電力', nextStats.maxPower - curStats.maxPower, '', true, 0, 1);
  return items;
}

function loadoutsEqual(a: Loadout, b: Loadout): boolean {
  return (
    a.frameId === b.frameId &&
    a.propulsionId === b.propulsionId &&
    a.weaponId === b.weaponId &&
    a.thermalId === b.thermalId
  );
}

export class CustomView {
  private root: HTMLElement;
  private callbacks: CustomViewCallbacks;
  private category: PartCategory = 'frame';
  private preview3d!: CustomPreview3D;

  private floatRtEl!: HTMLElement;
  private summaryEl!: HTMLElement;
  private presetBarEl!: HTMLElement;
  private statsGridEl!: HTMLElement;
  private catTabsEl!: HTMLElement;
  private partsListEl!: HTMLElement;

  private currentLoadout: Loadout;
  private currentControl: ControlProfile;
  private currentUnlocked: UnlockedParts;
  private currentTokens: number;
  private currentPresets: [LoadoutPreset, LoadoutPreset, LoadoutPreset];

  constructor(
    root: HTMLElement,
    initialLoadout: Loadout,
    initialControl: ControlProfile,
    initialUnlocked: UnlockedParts,
    initialTokens: number,
    initialPresets: [LoadoutPreset, LoadoutPreset, LoadoutPreset],
    callbacks: CustomViewCallbacks,
  ) {
    this.root = root;
    this.currentLoadout = initialLoadout;
    this.currentControl = initialControl;
    this.currentUnlocked = initialUnlocked;
    this.currentTokens = initialTokens;
    this.currentPresets = initialPresets;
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
          <div class="card preset-slots-card">
            <div class="preset-slots-head">
              <span class="preset-slots-title">装備プリセット（3スロット）</span>
              <span class="preset-slots-hint">タップで切替 / 保存で上書き</span>
            </div>
            <div class="preset-slots-grid" data-role="preset-bar"></div>
          </div>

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
    this.presetBarEl = q<HTMLElement>('preset-bar');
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
          this.currentPresets,
        );
      });
    });
  }

  public render(
    loadout: Loadout,
    control: ControlProfile,
    unlocked: UnlockedParts,
    researchTokens: number,
    presets: [LoadoutPreset, LoadoutPreset, LoadoutPreset],
  ): void {
    this.currentLoadout = loadout;
    this.currentControl = control;
    this.currentUnlocked = unlocked;
    this.currentTokens = researchTokens;
    this.currentPresets = presets;
    this.preview3d.setLoadout(loadout);

    const stats = computeStats(loadout, control);
    const weapon = WEAPONS[loadout.weaponId];
    const frame = FRAMES[loadout.frameId];
    const propulsion = PROPULSIONS[loadout.propulsionId];
    const thermal = THERMALS[loadout.thermalId];
    const twRatio = (propulsion.thrust / (stats.totalMass * 9.8)).toFixed(1);
    const dps = Math.round((weapon.damage * weapon.pellets) / Math.max(0.05, weapon.fireInterval));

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
        <span>火力 ${dps}/s</span>
      </div>
    `;

    this.renderPresetBar(loadout, presets);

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

    this.partsListEl.innerHTML = this.renderPartsForCategory(loadout, control, unlocked, researchTokens);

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

  private renderPresetBar(
    loadout: Loadout,
    presets: [LoadoutPreset, LoadoutPreset, LoadoutPreset],
  ): void {
    this.presetBarEl.innerHTML = presets
      .map((slot, idx) => {
        const hasData = slot.loadout !== null;
        const isActive = hasData && slot.loadout !== null && loadoutsEqual(loadout, slot.loadout);
        const summary = slot.loadout
          ? `${FRAMES[slot.loadout.frameId].shortName}・${WEAPONS[slot.loadout.weaponId].shortName}`
          : '未保存';
        return `
          <div class="preset-slot ${isActive ? 'active' : ''}">
            <button type="button" class="preset-load-btn" data-preset-load="${idx}" ${hasData ? '' : 'disabled'}>
              <span class="preset-slot-name">PRESET ${idx + 1}</span>
              <span class="preset-slot-sub">${escapeHtml(summary)}</span>
            </button>
            <button type="button" class="preset-save-btn" data-preset-save="${idx}">保存</button>
          </div>
        `;
      })
      .join('');

    this.presetBarEl.querySelectorAll<HTMLButtonElement>('[data-preset-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.presetLoad);
        if (Number.isInteger(idx)) this.callbacks.onLoadPreset(idx);
      });
    });
    this.presetBarEl.querySelectorAll<HTMLButtonElement>('[data-preset-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.presetSave);
        if (Number.isInteger(idx)) this.callbacks.onSavePreset(idx);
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
    control: ControlProfile,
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
          computePartDiffs(loadout, control, 'frame', p.id),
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
          computePartDiffs(loadout, control, 'propulsion', p.id),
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
          computePartDiffs(loadout, control, 'weapon', p.id),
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
        computePartDiffs(loadout, control, 'thermal', p.id),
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
    diffs: PartDiffItem[],
  ): string {
    const metricsHtml = metrics.map((m) => `<span>${escapeHtml(m)}</span>`).join('');
    const diffsHtml =
      diffs.length > 0
        ? `<div class="part-diffs">${diffs
            .map(
              (d) =>
                `<span class="diff-chip ${d.favorable ? 'diff-pos' : 'diff-neg'}">${escapeHtml(d.text)}</span>`,
            )
            .join('')}</div>`
        : '';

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
          ${diffsHtml}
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
        ${diffsHtml}
      </button>
    `;
  }
}
