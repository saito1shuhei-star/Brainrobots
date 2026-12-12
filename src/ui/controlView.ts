import {
  createDryFireSim,
  stepDryFireSim,
  triggerDryFireBurst,
  type DryFireSim,
} from '../game/physics';
import { DryFireBench3D } from '../game/renderer3d';
import {
  CALIBRATION_EXP_GAIN,
  CALIBRATION_TOKEN_COST,
  computeStats,
  getExpForNextLevel,
  getTokensForNextLevel,
  MAX_CONTROL_LEVEL,
} from '../game/stats';
import type { ControlProfile, Loadout } from '../game/types';

export interface ControlViewCallbacks {
  onReturnHome: () => void;
  onLevelUp: () => void;
  onCalibrateTrain: () => void;
  onChangeTuning: (tuning: number) => void;
  onResetSave: () => void;
  onDryFire?: () => void;
}

export class ControlView {
  private root: HTMLElement;
  private callbacks: ControlViewCallbacks;
  private dryFireSim: DryFireSim;
  private bench3d!: DryFireBench3D;
  private resetArmed = false;

  private lvBadgeEl!: HTMLElement;
  private topRtBadgeEl!: HTMLElement;
  private rtBadgeEl!: HTMLElement;
  private expFillEl!: HTMLElement;
  private expTextEl!: HTMLElement;
  private statsGridEl!: HTMLElement;
  private levelUpBtn!: HTMLButtonElement;
  private calibrateBtn!: HTMLButtonElement;
  private tuningReadoutEl!: HTMLElement;
  private tuningSliderEl!: HTMLInputElement;
  private presetBtns!: NodeListOf<HTMLButtonElement>;
  private stabBarEl!: HTMLElement;
  private agiBarEl!: HTMLElement;
  private resetBtnEl!: HTMLButtonElement;

  private currentLoadout: Loadout;
  private currentControl: ControlProfile;

  constructor(
    root: HTMLElement,
    initialLoadout: Loadout,
    initialControl: ControlProfile,
    initialTokens: number,
    callbacks: ControlViewCallbacks,
  ) {
    this.root = root;
    this.currentLoadout = initialLoadout;
    this.currentControl = initialControl;
    this.callbacks = callbacks;
    this.dryFireSim = createDryFireSim(initialLoadout, initialControl);
    this.buildDom();
    this.render(initialLoadout, initialControl, initialTokens);
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="split-layout">
        <section class="split-left card control-bench-pane">
          <div class="scene-top-strip">
            <div class="scene-top-left">
              <button type="button" class="osd-btn" data-action="back-home">← ホーム</button>
              <span class="scene-bar-title">研究（姿勢制御）</span>
              <span class="rt-pill" data-role="top-rt">所持 0 RT</span>
            </div>
            <button type="button" class="mini-action-btn" data-action="dry-fire">3連射テスト</button>
          </div>
          <div class="dryfire-3d-wrap">
            <canvas class="dryfire-3d-canvas" data-role="dryfire-3d"></canvas>
            <canvas class="dryfire-graph-canvas" data-role="dryfire-graph"></canvas>
          </div>
          <p class="hint-text">
            3D機体のノーズ跳ね上がり・砲身後座・散布コーン開閉・RCS復帰速度を確認できます。
          </p>
        </section>

        <section class="split-right">
          <div class="card">
            <div class="section-head">
              <h2>姿勢制御 AI 熟練度</h2>
              <div class="badge-pair">
                <span class="rt-pill" data-role="ctrl-rt">所持 0 RT</span>
                <span class="lv-badge" data-role="lv-badge">Lv.1</span>
              </div>
            </div>
            <div class="exp-row">
              <div class="meter-track"><div class="meter-fill power" data-role="exp-fill"></div></div>
              <span class="exp-text" data-role="exp-text">学習データ 0 / 60</span>
            </div>
            <div class="stats-grid compact" data-role="control-stats"></div>
            <div class="control-actions">
              <button type="button" class="primary-btn" data-action="level-up">制御モデルを学習</button>
              <button type="button" class="secondary-btn" data-action="calibrate">
                キャリブレーション訓練 (-1 RT / +50 EXP)
              </button>
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h2>制御特性チューニング</h2>
              <span class="tuning-readout" data-role="tuning-readout">均衡 (50)</span>
            </div>
            <div class="slider-labels">
              <span>◀ 安定重視（反動抑制）</span>
              <span>機動重視（高加速旋回）▶</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value="${this.currentControl.tuning}"
              class="tuning-slider"
              data-role="tuning-slider"
              aria-label="安定と機動のチューニング"
            />
            <div class="preset-row">
              <button type="button" class="preset-btn" data-preset="20">安定型 (20)</button>
              <button type="button" class="preset-btn" data-preset="50">均衡型 (50)</button>
              <button type="button" class="preset-btn" data-preset="80">機動型 (80)</button>
            </div>
            <div class="tradeoff-bars">
              <div class="tradeoff-row">
                <span>反動安定・減衰</span>
                <div class="mini-track"><div class="mini-fill stab" data-role="stab-bar"></div></div>
              </div>
              <div class="tradeoff-row">
                <span>推力・旋回応答</span>
                <div class="mini-track"><div class="mini-fill warn" data-role="agi-bar"></div></div>
              </div>
            </div>
          </div>

          <div class="card reset-card">
            <button type="button" class="danger-outline-btn" data-action="reset-save">
              全データ初期化（Lv.1・0RTへ戻る）
            </button>
          </div>
        </section>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    this.lvBadgeEl = q<HTMLElement>('lv-badge');
    this.topRtBadgeEl = q<HTMLElement>('top-rt');
    this.rtBadgeEl = q<HTMLElement>('ctrl-rt');
    this.expFillEl = q<HTMLElement>('exp-fill');
    this.expTextEl = q<HTMLElement>('exp-text');
    this.statsGridEl = q<HTMLElement>('control-stats');
    this.levelUpBtn = this.root.querySelector('[data-action="level-up"]') as HTMLButtonElement;
    this.calibrateBtn = this.root.querySelector('[data-action="calibrate"]') as HTMLButtonElement;
    this.tuningReadoutEl = q<HTMLElement>('tuning-readout');
    this.tuningSliderEl = q<HTMLInputElement>('tuning-slider');
    this.presetBtns = this.root.querySelectorAll<HTMLButtonElement>('[data-preset]');
    this.stabBarEl = q<HTMLElement>('stab-bar');
    this.agiBarEl = q<HTMLElement>('agi-bar');
    this.resetBtnEl = this.root.querySelector('[data-action="reset-save"]') as HTMLButtonElement;

    this.bench3d = new DryFireBench3D(
      q<HTMLCanvasElement>('dryfire-3d'),
      q<HTMLCanvasElement>('dryfire-graph'),
    );

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-home"]')
      ?.addEventListener('click', () => this.callbacks.onReturnHome());

    this.levelUpBtn.addEventListener('click', () => this.callbacks.onLevelUp());

    this.calibrateBtn.addEventListener('click', () => {
      triggerDryFireBurst(this.dryFireSim, this.currentLoadout, this.currentControl);
      this.callbacks.onCalibrateTrain();
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="dry-fire"]')
      ?.addEventListener('click', () => {
        triggerDryFireBurst(this.dryFireSim, this.currentLoadout, this.currentControl);
        this.callbacks.onDryFire?.();
      });

    this.tuningSliderEl.addEventListener('input', () => {
      this.callbacks.onChangeTuning(Number(this.tuningSliderEl.value));
    });

    this.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onChangeTuning(Number(btn.dataset.preset));
      });
    });

    this.resetBtnEl.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.resetBtnEl.textContent = 'もう一度タップで初期状態に戻す';
        return;
      }
      this.resetArmed = false;
      this.callbacks.onResetSave();
    });
  }

  public render(loadout: Loadout, control: ControlProfile, researchTokens: number): void {
    this.currentLoadout = loadout;
    this.currentControl = control;
    this.dryFireSim.loadout = { ...loadout };
    this.dryFireSim.control = { ...control };
    this.bench3d.setLoadout(loadout);

    const stats = computeStats(loadout, control);
    const nextExp = getExpForNextLevel(control.level);
    const nextTokens = getTokensForNextLevel(control.level);
    const isMax = control.level >= MAX_CONTROL_LEVEL;
    const hasExp = control.exp >= nextExp;
    const hasRt = researchTokens >= nextTokens;
    const canLevelUp = !isMax && hasExp && hasRt;
    const expPct = isMax ? 100 : Math.min(100, (control.exp / Math.max(1, nextExp)) * 100);

    const stabilityPct = Math.round((100 - control.tuning) * 0.6 + 40);
    const agilityPct = Math.round(control.tuning * 0.6 + 40);

    this.lvBadgeEl.textContent = `Lv.${control.level}${isMax ? ' MAX' : ''}`;
    this.topRtBadgeEl.textContent = `所持 ${researchTokens} RT`;
    this.rtBadgeEl.textContent = `所持 ${researchTokens} RT`;
    this.expFillEl.style.width = `${expPct.toFixed(1)}%`;
    this.expTextEl.textContent = isMax ? '最大熟練到達' : `学習データ ${control.exp} / ${nextExp}`;

    this.statsGridEl.innerHTML = `
      <div class="stat-item"><span>反動補正率</span><strong>${Math.round(stats.recoilMitigation * 100)}%</strong></div>
      <div class="stat-item"><span>姿勢復帰速度</span><strong>+${stats.stabilityRecoveryRate.toFixed(1)}%/s</strong></div>
      <div class="stat-item"><span>1射姿勢負荷</span><strong>${stats.recoilImpactEstimate === 0 ? '無反動' : `-${stats.recoilImpactEstimate.toFixed(1)}%`}</strong></div>
      <div class="stat-item"><span>偏差射撃精度</span><strong>${Math.round((0.35 + stats.controlSkillFactor * 0.6) * 100)}%</strong></div>
    `;

    this.levelUpBtn.disabled = !canLevelUp;
    if (isMax) {
      this.levelUpBtn.textContent = '熟練度MAX';
    } else if (canLevelUp) {
      this.levelUpBtn.textContent = `Lv.${control.level + 1} へ学習 (-${nextTokens} RT)`;
    } else if (!hasExp && !hasRt) {
      this.levelUpBtn.textContent = `EXPあと${nextExp - control.exp} / 要${nextTokens}RT`;
    } else if (!hasExp) {
      this.levelUpBtn.textContent = `EXP不足 (あと${nextExp - control.exp} / 要${nextTokens}RT)`;
    } else {
      this.levelUpBtn.textContent = `RT不足 (必要 ${nextTokens} RT)`;
    }

    const canCalibrate = !isMax && researchTokens >= CALIBRATION_TOKEN_COST;
    this.calibrateBtn.disabled = !canCalibrate;
    this.calibrateBtn.textContent = isMax
      ? '熟練度MAX'
      : researchTokens >= CALIBRATION_TOKEN_COST
        ? `キャリブレーション (-${CALIBRATION_TOKEN_COST} RT / +${CALIBRATION_EXP_GAIN} EXP)`
        : `キャリブレーション (RT不足: 要${CALIBRATION_TOKEN_COST} RT)`;

    this.tuningReadoutEl.textContent = `${this.getTuningLabel(control.tuning)} (${control.tuning})`;
    this.tuningSliderEl.value = String(control.tuning);

    this.presetBtns.forEach((btn) => {
      const pVal = Number(btn.dataset.preset);
      const active =
        (pVal === 20 && control.tuning <= 25) ||
        (pVal === 50 && control.tuning > 25 && control.tuning < 75) ||
        (pVal === 80 && control.tuning >= 75);
      btn.classList.toggle('active', active);
    });

    this.stabBarEl.style.width = `${stabilityPct}%`;
    this.agiBarEl.style.width = `${agilityPct}%`;

    this.resetBtnEl.textContent = this.resetArmed
      ? 'もう一度タップで初期状態に戻す'
      : '全データ初期化（Lv.1・0RTへ戻る）';
  }

  public tick(dt: number): void {
    stepDryFireSim(this.dryFireSim, dt);
    this.bench3d.render(this.dryFireSim, dt);
  }

  private getTuningLabel(tuning: number): string {
    if (tuning <= 30) return '安定寄り';
    if (tuning >= 70) return '機動寄り';
    return '均衡';
  }
}
