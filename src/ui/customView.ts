import {
  AVIONICS,
  AVIONICS_LIST,
  BATTERIES,
  BATTERY_LIST,
  COOLING_LIST,
  COOLINGS,
  countUnlockedParts,
  FRAME_LIST,
  FRAMES,
  getLoadoutKey,
  MOTOR_LIST,
  MOTORS,
  PART_CATEGORY_META,
  PROPULSOR_LIST,
  PROPULSORS,
  SENSOR_LIST,
  SENSORS,
  TOTAL_PARTS_COUNT,
  WEAPON_LIST,
  WEAPONS,
} from '../data/parts';
import { CustomPreview3D } from '../game/renderer3d';
import { computeStats } from '../game/stats';
import type {
  AvionicsId,
  BatteryId,
  ControlProfile,
  CoolingId,
  FrameId,
  Loadout,
  LoadoutPreset,
  MotorId,
  PartCategory,
  PropulsorId,
  SensorId,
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

function applyCategoryCandidate(
  base: Loadout,
  category: PartCategory,
  candidateId: string,
): Loadout {
  const next: Loadout = { ...base };
  switch (category) {
    case 'frame':
      next.frameId = candidateId as FrameId;
      break;
    case 'motor':
      next.motorId = candidateId as MotorId;
      break;
    case 'propulsor':
      next.propulsorId = candidateId as PropulsorId;
      break;
    case 'weapon':
      next.weaponId = candidateId as WeaponId;
      break;
    case 'sensor':
      next.sensorId = candidateId as SensorId;
      break;
    case 'avionics':
      next.avionicsId = candidateId as AvionicsId;
      break;
    case 'battery':
      next.batteryId = candidateId as BatteryId;
      break;
    case 'cooling':
      next.coolingId = candidateId as CoolingId;
      break;
  }
  return next;
}

export function computePartDiffs(
  currentLoadout: Loadout,
  control: ControlProfile,
  category: PartCategory,
  candidateId: string,
): PartDiffItem[] {
  const nextLoadout = applyCategoryCandidate(currentLoadout, category, candidateId);
  if (getLoadoutKey(nextLoadout) === getLoadoutKey(currentLoadout)) {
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
  pushDiff('旋回', nextStats.turnAccel - curStats.turnAccel, '', true, 0, 1);
  pushDiff('火力', nextDps - curDps, '/s', true, 0, 1);
  pushDiff('反動', nextStats.recoilImpactEstimate - curStats.recoilImpactEstimate, '%', false, 1, 0.2);
  pushDiff('復帰', nextStats.stabilityRecoveryRate - curStats.stabilityRecoveryRate, '/s', true, 1, 0.5);
  pushDiff('冷却', nextStats.coolingRate - curStats.coolingRate, '/s', true, 1, 0.3);
  pushDiff('熱容量', nextStats.heatCapacity - curStats.heatCapacity, '℃', true, 0, 2);
  pushDiff('電力', nextStats.maxPower - curStats.maxPower, '', true, 0, 2);
  pushDiff('回復', nextStats.powerRegen - curStats.powerRegen, '/s', true, 1, 0.4);
  pushDiff('散布', (nextStats.spreadReduction - curStats.spreadReduction) * -100, '%', false, 0, 3);
  pushDiff('OD蓄積', (nextStats.overdriveChargeMult - curStats.overdriveChargeMult) * 100, '%', true, 0, 4);
  return items.slice(0, 6);
}

function getCategoryCounts(cat: PartCategory, unlocked: UnlockedParts): [number, number] {
  switch (cat) {
    case 'frame':
      return [unlocked.frames.length, FRAME_LIST.length];
    case 'motor':
      return [unlocked.motors.length, MOTOR_LIST.length];
    case 'propulsor':
      return [unlocked.propulsors.length, PROPULSOR_LIST.length];
    case 'weapon':
      return [unlocked.weapons.length, WEAPON_LIST.length];
    case 'sensor':
      return [unlocked.sensors.length, SENSOR_LIST.length];
    case 'avionics':
      return [unlocked.avionics.length, AVIONICS_LIST.length];
    case 'battery':
      return [unlocked.batteries.length, BATTERY_LIST.length];
    case 'cooling':
      return [unlocked.coolings.length, COOLING_LIST.length];
  }
}

export class CustomView {
  private root: HTMLElement;
  private callbacks: CustomViewCallbacks;
  private category: PartCategory = 'weapon';
  private preview3d!: CustomPreview3D;

  private floatRtEl!: HTMLElement;
  private floatProgressEl!: HTMLElement;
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
        <section class="split-left surface-card custom-preview-pane">
          <div class="preview-3d-wrap">
            <canvas class="preview-3d-canvas" data-role="preview-3d"></canvas>
            <div class="scene-float-bar">
              <button type="button" class="pill-btn" data-action="back-home">← ホーム</button>
              <span class="scene-bar-title">カスタム整備</span>
              <span class="rt-pill" data-role="custom-rt-pill">0 RT</span>
              <span class="meta-pill" data-role="custom-progress-pill">8/55</span>
            </div>
            <div class="preview-3d-hint">ドラッグで360°確認</div>
          </div>
          <div class="preview-summary" data-role="preview-summary"></div>
        </section>

        <section class="split-right">
          <div class="surface-card preset-slots-card">
            <div class="preset-slots-head">
              <span class="preset-slots-title">装備プリセット</span>
              <span class="preset-slots-hint">ワンタップ切替</span>
            </div>
            <div class="preset-slots-grid" data-role="preset-bar"></div>
          </div>

          <div class="surface-card stats-card">
            <div class="stats-grid" data-role="stats-grid"></div>
          </div>

          <div class="category-chip-strip" role="tablist" aria-label="部品カテゴリ" data-role="cat-tabs"></div>

          <div class="parts-list" data-role="parts-list"></div>
        </section>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    this.preview3d = new CustomPreview3D(q<HTMLCanvasElement>('preview-3d'));
    this.floatRtEl = q<HTMLElement>('custom-rt-pill');
    this.floatProgressEl = q<HTMLElement>('custom-progress-pill');
    this.summaryEl = q<HTMLElement>('preview-summary');
    this.presetBarEl = q<HTMLElement>('preset-bar');
    this.statsGridEl = q<HTMLElement>('stats-grid');
    this.catTabsEl = q<HTMLElement>('cat-tabs');
    this.partsListEl = q<HTMLElement>('parts-list');

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-home"]')
      ?.addEventListener('click', () => this.callbacks.onReturnHome());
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
    const motor = MOTORS[loadout.motorId];
    const prop = PROPULSORS[loadout.propulsorId];
    const sensor = SENSORS[loadout.sensorId];
    const avionics = AVIONICS[loadout.avionicsId];
    const battery = BATTERIES[loadout.batteryId];
    const cooling = COOLINGS[loadout.coolingId];
    const twRatio = (stats.effectiveThrust / (stats.totalMass * 9.8)).toFixed(1);
    const dps = Math.round((weapon.damage * weapon.pellets) / Math.max(0.05, weapon.fireInterval));

    const unlockedCount = countUnlockedParts(unlocked);
    this.floatRtEl.textContent = `${researchTokens} RT`;
    this.floatProgressEl.textContent = `開発 ${unlockedCount}/${TOTAL_PARTS_COUNT}`;

    this.summaryEl.innerHTML = `
      <div class="custom-slot-matrix">
        <button type="button" class="slot-chip ${this.category === 'weapon' ? 'active' : ''}" data-jump-cat="weapon"><span>武装</span><strong>${escapeHtml(weapon.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'frame' ? 'active' : ''}" data-jump-cat="frame"><span>機枠</span><strong>${escapeHtml(frame.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'motor' ? 'active' : ''}" data-jump-cat="motor"><span>モーター</span><strong>${escapeHtml(motor.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'propulsor' ? 'active' : ''}" data-jump-cat="propulsor"><span>推進器</span><strong>${escapeHtml(prop.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'sensor' ? 'active' : ''}" data-jump-cat="sensor"><span>照準</span><strong>${escapeHtml(sensor.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'avionics' ? 'active' : ''}" data-jump-cat="avionics"><span>制御FC</span><strong>${escapeHtml(avionics.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'battery' ? 'active' : ''}" data-jump-cat="battery"><span>電源</span><strong>${escapeHtml(battery.shortName)}</strong></button>
        <button type="button" class="slot-chip ${this.category === 'cooling' ? 'active' : ''}" data-jump-cat="cooling"><span>冷却</span><strong>${escapeHtml(cooling.shortName)}</strong></button>
      </div>
      <div class="spec-chips">
        <span>総重量 ${stats.totalMass}kg</span>
        <span>推力比 ${twRatio}</span>
        <span>慣性 ${stats.inertia.toFixed(1)}</span>
        <span>火力 ${dps}/s</span>
      </div>
    `;

    this.summaryEl.querySelectorAll<HTMLButtonElement>('[data-jump-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.category = btn.dataset.jumpCat as PartCategory;
        this.render(
          this.currentLoadout,
          this.currentControl,
          this.currentUnlocked,
          this.currentTokens,
          this.currentPresets,
        );
      });
    });

    this.renderPresetBar(loadout, presets);

    this.statsGridEl.innerHTML = `
      <div class="stat-item"><span>耐久 HP</span><strong>${stats.maxHp} <small>(軽減${Math.round(stats.armorMitigation * 100)}%)</small></strong></div>
      <div class="stat-item"><span>機動・旋回</span><strong>${Math.round(stats.maxSpeed)} <small>/ 旋回${Math.round(stats.turnAccel)}</small></strong></div>
      <div class="stat-item"><span>電力容量</span><strong>${stats.maxPower} <small>(+${stats.powerRegen.toFixed(1)}/s)</small></strong></div>
      <div class="stat-item"><span>熱・冷却</span><strong>+${stats.heatCapacity}℃ <small>(-${stats.coolingRate.toFixed(1)}/s)</small></strong></div>
      <div class="stat-item"><span>1射反動</span><strong>${stats.recoilImpactEstimate === 0 ? '無反動' : `-${stats.recoilImpactEstimate.toFixed(1)}%`}</strong></div>
      <div class="stat-item"><span>照準/OD</span><strong>散布-${Math.round(stats.spreadReduction * 100)}% <small>/ OD×${stats.overdriveChargeMult.toFixed(2)}</small></strong></div>
    `;

    const prevTabsScroll = this.catTabsEl.scrollLeft;
    this.catTabsEl.innerHTML = PART_CATEGORY_META.map((cat) => {
      const [uCount, tCount] = getCategoryCounts(cat.id, unlocked);
      const active = this.category === cat.id ? 'active' : '';
      return `
        <button type="button" class="m3-filter-chip ${active}" role="tab" aria-selected="${this.category === cat.id}" data-cat="${cat.id}">
          <span>${escapeHtml(cat.label)}</span>
          <span class="chip-count">${uCount}/${tCount}</span>
        </button>
      `;
    }).join('');
    this.catTabsEl.scrollLeft = prevTabsScroll;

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

    this.partsListEl.innerHTML = this.renderPartsForCategory(
      loadout,
      control,
      unlocked,
      researchTokens,
    );

    this.partsListEl.querySelectorAll<HTMLButtonElement>('[data-equip-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const partId = btn.dataset.equipId!;
        const next = applyCategoryCandidate(loadout, this.category, partId);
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
    const curKey = getLoadoutKey(loadout);
    this.presetBarEl.innerHTML = presets
      .map((slot, idx) => {
        const hasData = slot.loadout !== null;
        const isActive =
          hasData && slot.loadout !== null && getLoadoutKey(slot.loadout) === curKey;
        const summary = slot.loadout
          ? `${WEAPONS[slot.loadout.weaponId].shortName}・${FRAMES[slot.loadout.frameId].shortName}`
          : '未保存';
        return `
          <div class="preset-slot ${isActive ? 'active' : ''}">
            <button type="button" class="preset-load-btn" data-preset-load="${idx}" ${hasData ? '' : 'disabled'}>
              <span class="preset-slot-name">P${idx + 1}</span>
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

  private renderPartsForCategory(
    loadout: Loadout,
    control: ControlProfile,
    unlocked: UnlockedParts,
    tokens: number,
  ): string {
    switch (this.category) {
      case 'weapon':
        return WEAPON_LIST.map((p) => {
          const metrics = [
            `威力 ${p.damage}${p.pellets > 1 ? `×${p.pellets}` : ''}`,
            `連射 ${p.fireInterval}s`,
            p.recoilTorque === 0 ? '無反動' : `反動 ${p.recoilTorque}`,
            `射程 ${Math.round(p.maxRange * 0.1)}m`,
          ];
          if (p.homingTurnRate) metrics.push('誘導追尾');
          if (p.splashRadius) metrics.push(`爆風${Math.round(p.splashRadius * 0.1)}m`);
          if (p.armorPierce) metrics.push(`貫通${Math.round(p.armorPierce * 100)}%`);
          if (p.kind === 'emp') metrics.push('EMP妨害');
          if (p.kind === 'laser') metrics.push('高初速光学');
          return this.renderPartCard({
            id: p.id,
            selected: loadout.weaponId === p.id,
            isUnlocked: unlocked.weapons.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'weapon', p.id),
          });
        }).join('');

      case 'frame':
        return FRAME_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `HP ${p.maxHp}`,
            `装甲 ${Math.round(p.armorMitigation * 100)}%`,
          ];
          if (p.coolingBonus) metrics.push(`冷却+${p.coolingBonus}`);
          if (p.evasionSpreadPenalty) metrics.push('低RCSステルス');
          if (p.stabilityBonus >= 0.2) metrics.push('反動吸収特化');
          return this.renderPartCard({
            id: p.id,
            selected: loadout.frameId === p.id,
            isUnlocked: unlocked.frames.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'frame', p.id),
          });
        }).join('');

      case 'motor':
        return MOTOR_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `基準推力 ${(p.baseThrust / 1000).toFixed(1)}kN`,
            `トルク ${p.baseTorque}`,
            `発熱 ${p.heatMove}/s`,
          ];
          if (p.powerAuxRegen > 0) metrics.push(`発電+${p.powerAuxRegen}/s`);
          if (p.moveStabilityPenalty) metrics.push('高振動');
          return this.renderPartCard({
            id: p.id,
            selected: loadout.motorId === p.id,
            isUnlocked: unlocked.motors.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'motor', p.id),
          });
        }).join('');

      case 'propulsor':
        return PROPULSOR_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `推力×${p.thrustMult.toFixed(2)}`,
            `旋回×${p.torqueMult.toFixed(2)}`,
            `RCS+${Math.round(p.rcsStabilityBonus * 100)}%`,
          ];
          if (p.heatMult < 0.95) metrics.push(`低発熱×${p.heatMult.toFixed(2)}`);
          if (p.moveStabilityPenalty) metrics.push('高速振動');
          return this.renderPartCard({
            id: p.id,
            selected: loadout.propulsorId === p.id,
            isUnlocked: unlocked.propulsors.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'propulsor', p.id),
          });
        }).join('');

      case 'sensor':
        return SENSOR_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `散布-${Math.round(p.spreadReduction * 100)}%`,
            `偏差+${Math.round(p.leadAccuracyBonus * 100)}%`,
          ];
          if (p.stealthCounter > 0) metrics.push(`ステルス看破${Math.round(p.stealthCounter * 100)}%`);
          if (p.homingBonus > 0) metrics.push(`誘導+${Math.round(p.homingBonus * 100)}%`);
          return this.renderPartCard({
            id: p.id,
            selected: loadout.sensorId === p.id,
            isUnlocked: unlocked.sensors.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'sensor', p.id),
          });
        }).join('');

      case 'avionics':
        return AVIONICS_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `反動補正+${Math.round(p.recoilMitigationBonus * 100)}%`,
            `復帰+${p.stabilityRecoveryBonus}/s`,
          ];
          if (p.turnResponseBonus > 0) metrics.push(`応答+${Math.round(p.turnResponseBonus * 100)}%`);
          if (p.overdriveChargeMult > 1.05) {
            metrics.push(`OD蓄積+${Math.round((p.overdriveChargeMult - 1) * 100)}%`);
          }
          return this.renderPartCard({
            id: p.id,
            selected: loadout.avionicsId === p.id,
            isUnlocked: unlocked.avionics.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'avionics', p.id),
          });
        }).join('');

      case 'battery':
        return BATTERY_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `容量 ${p.maxPower}`,
            `回復 +${p.powerRegen}/s`,
          ];
          if (p.boostEfficiency > 1.02) {
            metrics.push(`ブースト効率+${Math.round((p.boostEfficiency - 1) * 100)}%`);
          }
          if (p.stabilityBonus) metrics.push(`ジャイロ安定+${Math.round(p.stabilityBonus * 100)}%`);
          return this.renderPartCard({
            id: p.id,
            selected: loadout.batteryId === p.id,
            isUnlocked: unlocked.batteries.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'battery', p.id),
          });
        }).join('');

      case 'cooling':
      default:
        return COOLING_LIST.map((p) => {
          const metrics = [
            `重量 ${p.mass}kg`,
            `熱容量 +${p.heatCapacity}℃`,
            `冷却 ${p.coolingRate}℃/s`,
            `過熱復帰 ${Math.round(p.overheatRecoveryRatio * 100)}%`,
          ];
          return this.renderPartCard({
            id: p.id,
            selected: loadout.coolingId === p.id,
            isUnlocked: unlocked.coolings.includes(p.id),
            unlockCost: p.unlockCost,
            tokens,
            name: p.name,
            originTag: p.originTag,
            description: p.description,
            metrics,
            diffs: computePartDiffs(loadout, control, 'cooling', p.id),
          });
        }).join('');
    }
  }

  private renderPartCard(opts: {
    id: string;
    selected: boolean;
    isUnlocked: boolean;
    unlockCost: number;
    tokens: number;
    name: string;
    originTag?: string;
    description: string;
    metrics: string[];
    diffs: PartDiffItem[];
  }): string {
    const { id, selected, isUnlocked, unlockCost, tokens, name, originTag, description, metrics, diffs } = opts;
    const metricsHtml = metrics.map((m) => `<span>${escapeHtml(m)}</span>`).join('');
    const originHtml = originTag
      ? `<span class="origin-badge">${escapeHtml(originTag)}</span>`
      : '';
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
            <div class="part-title-wrap">
              <span class="part-name">🔒 ${escapeHtml(name)}</span>
              ${originHtml}
            </div>
            <span class="part-tag lock-tag">${unlockCost} RT</span>
          </div>
          <p class="part-desc">${escapeHtml(description)}</p>
          <div class="part-metrics">${metricsHtml}</div>
          ${diffsHtml}
          <button type="button" class="unlock-btn" data-unlock-id="${id}" ${canAfford ? '' : 'disabled'}>
            ${canAfford ? `開発して装備 (-${unlockCost} RT)` : `RT不足 (必要 ${unlockCost} RT)`}
          </button>
        </div>
      `;
    }

    return `
      <button type="button" class="part-card ${selected ? 'selected' : ''}" data-equip-id="${id}">
        <div class="part-head">
          <div class="part-title-wrap">
            <span class="part-name">${escapeHtml(name)}</span>
            ${originHtml}
          </div>
          <span class="part-tag">${selected ? '装備中' : '選択'}</span>
        </div>
        <p class="part-desc">${escapeHtml(description)}</p>
        <div class="part-metrics">${metricsHtml}</div>
        ${diffsHtml}
      </button>
    `;
  }
}
