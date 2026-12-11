import {
  createDryFireSim,
  stepDryFireSim,
  triggerDryFireBurst,
  type DryFireSim,
} from '../game/physics';
import { renderDryFireCanvas } from '../game/renderer';
import {
  computeStats,
  getExpForNextLevel,
  MAX_CONTROL_LEVEL,
} from '../game/stats';
import type { ControlProfile, Loadout } from '../game/types';
import { syncCanvasDpr } from './canvasUtils';

export interface ControlViewCallbacks {
  onLevelUp: () => void;
  onCalibrateTrain: () => void;
  onChangeTuning: (tuning: number) => void;
  onResetSave: () => void;
}

export class ControlView {
  private root: HTMLElement;
  private callbacks: ControlViewCallbacks;
  private dryFireSim: DryFireSim;
  private dryFireCanvas: HTMLCanvasElement | null = null;
  private resetArmed = false;

  constructor(
    root: HTMLElement,
    initialLoadout: Loadout,
    initialControl: ControlProfile,
    callbacks: ControlViewCallbacks,
  ) {
    this.root = root;
    this.callbacks = callbacks;
    this.dryFireSim = createDryFireSim(initialLoadout, initialControl);
  }

  public render(loadout: Loadout, control: ControlProfile): void {
    this.dryFireSim.loadout = { ...loadout };
    this.dryFireSim.control = { ...control };

    const stats = computeStats(loadout, control);
    const nextExp = getExpForNextLevel(control.level);
    const isMax = control.level >= MAX_CONTROL_LEVEL;
    const canLevelUp = !isMax && control.exp >= nextExp;
    const expPct = isMax ? 100 : Math.min(100, (control.exp / Math.max(1, nextExp)) * 100);

    const stabilityPct = Math.round((100 - control.tuning) * 0.6 + 40);
    const agilityPct = Math.round(control.tuning * 0.6 + 40);

    this.root.innerHTML = `
      <div class="scroll-panel">
        <section class="card">
          <div class="section-head">
            <h2>姿勢制御 AI 熟練度</h2>
            <span class="lv-badge">Lv.${control.level}${isMax ? ' MAX' : ''}</span>
          </div>
          <div class="exp-row">
            <div class="meter-track"><div class="meter-fill power" style="width:${expPct.toFixed(1)}%"></div></div>
            <span class="exp-text">${isMax ? '最大熟練到達' : `学習データ ${control.exp} / ${nextExp}`}</span>
          </div>
          <div class="stats-grid compact">
            <div class="stat-item"><span>反動補正率</span><strong>${Math.round(stats.recoilMitigation * 100)}%</strong></div>
            <div class="stat-item"><span>姿勢復帰速度</span><strong>+${stats.stabilityRecoveryRate.toFixed(1)}%/s</strong></div>
            <div class="stat-item"><span>1射姿勢負荷</span><strong>-${stats.recoilImpactEstimate.toFixed(1)}%</strong></div>
            <div class="stat-item"><span>偏差射撃精度</span><strong>${Math.round((0.35 + stats.controlSkillFactor * 0.6) * 100)}%</strong></div>
          </div>
          <div class="control-actions">
            <button type="button" class="primary-btn" data-action="level-up" ${canLevelUp ? '' : 'disabled'}>
              ${isMax ? '熟練度MAX' : canLevelUp ? `制御モデルを学習 (Lv.${control.level + 1})` : `EXP不足 (${nextExp - control.exp})`}
            </button>
            <button type="button" class="secondary-btn" data-action="calibrate">
              キャリブレーション訓練 (+30 EXP)
            </button>
          </div>
        </section>

        <section class="card">
          <div class="section-head">
            <h2>制御特性チューニング</h2>
            <span class="tuning-readout">${this.getTuningLabel(control.tuning)} (${control.tuning})</span>
          </div>
          <div class="slider-labels">
            <span>◀ 安定重視（反動抑制）</span>
            <span>機動重視（高加速旋回）▶</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value="${control.tuning}"
            class="tuning-slider"
            data-role="tuning-slider"
            aria-label="安定と機動のチューニング"
          />
          <div class="preset-row">
            <button type="button" class="preset-btn ${control.tuning <= 25 ? 'active' : ''}" data-preset="20">安定型 (20)</button>
            <button type="button" class="preset-btn ${control.tuning > 25 && control.tuning < 75 ? 'active' : ''}" data-preset="50">均衡型 (50)</button>
            <button type="button" class="preset-btn ${control.tuning >= 75 ? 'active' : ''}" data-preset="80">機動型 (80)</button>
          </div>
          <div class="tradeoff-bars">
            <div class="tradeoff-row">
              <span>反動安定・減衰</span>
              <div class="mini-track"><div class="mini-fill stab" style="width:${stabilityPct}%"></div></div>
            </div>
            <div class="tradeoff-row">
              <span>推力・旋回応答</span>
              <div class="mini-track"><div class="mini-fill warn" style="width:${agilityPct}%"></div></div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="section-head">
            <h2>試射ベンチ（反動＆復帰確認）</h2>
            <button type="button" class="mini-action-btn" data-action="dry-fire">3連射テスト</button>
          </div>
          <canvas class="dryfire-canvas" data-role="dryfire-canvas"></canvas>
          <p class="hint-text">
            現在の武装・フレーム慣性・姿勢制御Lv・チューニングがそのまま反動揺れ幅と復帰時間に反映されます。
          </p>
        </section>

        <section class="card reset-card">
          <button type="button" class="danger-outline-btn" data-action="reset-save">
            ${this.resetArmed ? 'もう一度タップで初期状態に戻す' : '訓練データ初期化（Lv.1へ戻る）'}
          </button>
        </section>
      </div>
    `;

    this.dryFireCanvas = this.root.querySelector<HTMLCanvasElement>('[data-role="dryfire-canvas"]');
    this.renderDryFire();

    this.root
      .querySelector<HTMLButtonElement>('[data-action="level-up"]')
      ?.addEventListener('click', () => this.callbacks.onLevelUp());

    this.root
      .querySelector<HTMLButtonElement>('[data-action="calibrate"]')
      ?.addEventListener('click', () => {
        triggerDryFireBurst(this.dryFireSim, loadout, control);
        this.callbacks.onCalibrateTrain();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="dry-fire"]')
      ?.addEventListener('click', () => {
        triggerDryFireBurst(this.dryFireSim, loadout, control);
      });

    const slider = this.root.querySelector<HTMLInputElement>('[data-role="tuning-slider"]');
    slider?.addEventListener('input', () => {
      this.callbacks.onChangeTuning(Number(slider.value));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onChangeTuning(Number(btn.dataset.preset));
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="reset-save"]')
      ?.addEventListener('click', () => {
        if (!this.resetArmed) {
          this.resetArmed = true;
          this.render(loadout, control);
          return;
        }
        this.resetArmed = false;
        this.callbacks.onResetSave();
      });
  }

  public tick(dt: number): void {
    stepDryFireSim(this.dryFireSim, dt);
    this.renderDryFire();
  }

  private renderDryFire(): void {
    if (!this.dryFireCanvas) return;
    const synced = syncCanvasDpr(this.dryFireCanvas);
    if (synced) {
      renderDryFireCanvas(synced.ctx, this.dryFireSim, synced.width, synced.height);
    }
  }

  private getTuningLabel(tuning: number): string {
    if (tuning <= 30) return '安定寄り';
    if (tuning >= 70) return '機動寄り';
    return '均衡';
  }
}
