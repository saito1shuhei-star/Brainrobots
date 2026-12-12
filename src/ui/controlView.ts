import {
  createDryFireSim,
  stepDryFireSim,
  triggerDryFireBurst,
  type DryFireSim,
} from '../game/physics';
import {
  DryFireBench3D,
  type BenchCameraView,
  type BenchEnvMode,
} from '../game/renderer3d';
import {
  CALIBRATION_EXP_GAIN,
  CALIBRATION_TOKEN_COST,
  clamp,
  computeEngineeringTelemetry,
  computeStats,
  FREE_TRAIN_EXP_GAIN,
  getExpForNextLevel,
  getTokensForNextLevel,
  MAX_CONTROL_LEVEL,
} from '../game/stats';
import type { ControlProfile, Loadout } from '../game/types';
import { escapeHtml } from './canvasUtils';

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
  private controlMathEl!: HTMLElement;
  private resetBtnEl!: HTMLButtonElement;
  private envModeBtns!: NodeListOf<HTMLButtonElement>;
  private benchFloatBarEl!: HTMLElement;
  private benchCamBtn!: HTMLButtonElement;
  private plateauStatusEl!: HTMLElement;
  private benchEnvMode: BenchEnvMode = 'bench';
  private benchCamView: BenchCameraView = 'follow';
  private cityAutoBurstTimer = 2.8;
  private lastPlateauStatus = '';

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
        <section class="split-left surface-card control-bench-pane">
          <div class="scene-top-strip">
            <div class="scene-top-left">
              <button type="button" class="pill-btn" data-action="back-home">← ホーム</button>
              <span class="scene-bar-title">研究・姿勢制御ラボ</span>
              <span class="rt-pill" data-role="top-rt">0 RT</span>
            </div>
            <div class="scene-top-right">
              <div class="mini-segmented" data-role="bench-env-tabs">
                <button type="button" class="mini-seg-btn active" data-bench-env="bench">標準ベンチ</button>
                <button type="button" class="mini-seg-btn" data-bench-env="plateau">🏙 PLATEAU飛行</button>
              </div>
              <button type="button" class="mini-action-btn" data-action="dry-fire">3連射</button>
            </div>
          </div>
          <div class="dryfire-3d-wrap">
            <canvas class="dryfire-3d-canvas" data-role="dryfire-3d"></canvas>
            <div class="bench-float-controls hidden" data-role="bench-float-bar">
              <span class="plateau-status-pill" data-role="plateau-status">🏙 PLATEAU 読込中...</span>
              <button type="button" class="pill-btn bench-cam-btn" data-role="bench-cam-btn">視点: 追従TPS</button>
            </div>
            <canvas class="dryfire-graph-canvas" data-role="dryfire-graph"></canvas>
          </div>
          <p class="hint-text">
            右下オシロスコープで <strong>安定度（青）</strong> と <strong>ピッチ角応答 θ(t)（黄）</strong> の減衰波形を確認できます。スライダーを動かして減衰比 ζ の変化を体感してください。
          </p>
        </section>

        <section class="split-right">
          <div class="surface-card">
            <div class="section-head">
              <h2>姿勢制御 AI 熟練度</h2>
              <div class="badge-pair">
                <span class="rt-pill" data-role="ctrl-rt">0 RT</span>
                <span class="lv-badge" data-role="lv-badge">Lv.1</span>
              </div>
            </div>
            <div class="exp-row">
              <div class="meter-track"><div class="meter-fill power" data-role="exp-fill"></div></div>
              <span class="exp-text" data-role="exp-text">学習データ 0 / 50</span>
            </div>
            <div class="stats-grid compact" data-role="control-stats"></div>
            <div class="control-actions">
              <button type="button" class="primary-btn" data-action="level-up">レベルアップ</button>
              <button type="button" class="secondary-btn" data-action="calibrate">
                試射訓練 (+25 EXP)
              </button>
            </div>
          </div>

          <div class="surface-card">
            <div class="section-head">
              <h2>制御特性チューニング</h2>
              <span class="tuning-readout" data-role="tuning-readout">均衡 (50)</span>
            </div>
            <div class="slider-labels">
              <span>◀ 安定重視（高減衰 ζ↑）</span>
              <span>機動重視（高応答・低ζ）▶</span>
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
            <div class="segmented-row">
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

          <div class="surface-card control-math-card" data-role="control-math"></div>

          <div class="surface-card reset-card">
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
    this.controlMathEl = q<HTMLElement>('control-math');
    this.resetBtnEl = this.root.querySelector('[data-action="reset-save"]') as HTMLButtonElement;
    this.envModeBtns = this.root.querySelectorAll<HTMLButtonElement>('[data-bench-env]');
    this.benchFloatBarEl = q<HTMLElement>('bench-float-bar');
    this.benchCamBtn = q<HTMLButtonElement>('bench-cam-btn');
    this.plateauStatusEl = q<HTMLElement>('plateau-status');

    this.bench3d = new DryFireBench3D(
      q<HTMLCanvasElement>('dryfire-3d'),
      q<HTMLCanvasElement>('dryfire-graph'),
    );

    this.envModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.benchEnv === 'plateau' ? 'plateau' : 'bench';
        this.benchEnvMode = nextMode;
        this.bench3d.setEnvMode(nextMode);
        this.envModeBtns.forEach((b) =>
          b.classList.toggle('active', b.dataset.benchEnv === nextMode),
        );
        this.benchFloatBarEl.classList.toggle('hidden', nextMode !== 'plateau');
        if (nextMode === 'plateau') {
          this.cityAutoBurstTimer = 1.6;
        }
      });
    });

    this.benchCamBtn.addEventListener('click', () => {
      this.benchCamView = this.benchCamView === 'follow' ? 'fpv' : 'follow';
      this.bench3d.setCameraView(this.benchCamView);
      this.benchCamBtn.textContent =
        this.benchCamView === 'fpv' ? '視点: FPV機首' : '視点: 追従TPS';
    });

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
    const eng = computeEngineeringTelemetry(loadout, control);
    const nextExp = getExpForNextLevel(control.level);
    const nextTokens = getTokensForNextLevel(control.level);
    const isMax = control.level >= MAX_CONTROL_LEVEL;
    const hasExp = control.exp >= nextExp;
    const hasRt = researchTokens >= nextTokens;
    const canLevelUp = !isMax && (hasExp || hasRt);
    const expPct = isMax ? 100 : Math.min(100, (control.exp / Math.max(1, nextExp)) * 100);

    const stabilityPct = Math.round((100 - control.tuning) * 0.6 + 40);
    const agilityPct = Math.round(control.tuning * 0.6 + 40);
    const leadPct = Math.min(
      100,
      Math.round((0.45 + stats.controlSkillFactor * 0.48 + stats.leadAccuracyBonus) * 100),
    );

    this.lvBadgeEl.textContent = `Lv.${control.level}${isMax ? ' MAX' : ''}`;
    this.topRtBadgeEl.textContent = `${researchTokens} RT`;
    this.rtBadgeEl.textContent = `${researchTokens} RT`;
    this.expFillEl.style.width = `${expPct.toFixed(1)}%`;
    this.expTextEl.textContent = isMax ? '最大熟練到達' : `学習データ ${control.exp} / ${nextExp}`;

    this.statsGridEl.innerHTML = `
      <div class="stat-item"><span>反動補正率</span><strong>${Math.round(stats.recoilMitigation * 100)}%</strong></div>
      <div class="stat-item"><span>姿勢復帰</span><strong>+${stats.stabilityRecoveryRate.toFixed(1)}%/s</strong></div>
      <div class="stat-item"><span>偏差予測精度</span><strong>${leadPct}%</strong></div>
      <div class="stat-item"><span>OD蓄積倍率</span><strong>×${stats.overdriveChargeMult.toFixed(2)}</strong></div>
    `;

    this.levelUpBtn.disabled = !canLevelUp;
    if (isMax) {
      this.levelUpBtn.textContent = '熟練度 MAX';
    } else if (hasExp) {
      this.levelUpBtn.textContent = `Lv.${control.level + 1} へ強化 (EXP消費)`;
    } else if (hasRt) {
      this.levelUpBtn.textContent = `Lv.${control.level + 1} へ即強化 (-${nextTokens} RT)`;
    } else {
      this.levelUpBtn.textContent = `EXPあと${nextExp - control.exp} (試射訓練で獲得)`;
    }

    const canCalibrate = !isMax;
    this.calibrateBtn.disabled = !canCalibrate;
    if (isMax) {
      this.calibrateBtn.textContent = '熟練度 MAX';
    } else if (researchTokens >= CALIBRATION_TOKEN_COST) {
      this.calibrateBtn.textContent = `集中訓練 (-${CALIBRATION_TOKEN_COST} RT / +${CALIBRATION_EXP_GAIN} EXP)`;
    } else {
      this.calibrateBtn.textContent = `無料試射訓練 (+${FREE_TRAIN_EXP_GAIN} EXP)`;
    }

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

    // リアルタイム古典制御工学（2次系 PD 制御）解析パネル
    const zetaMarkerPct = clamp(((eng.dampingRatio - 0.3) / 1.15) * 100, 3, 97);
    const regimeTip =
      eng.dampingRegime === 'underdamped'
        ? 'ζ < 0.68 の不足減衰域：反動後に反対側へ揺り戻し（オーバーシュート）が起きやすい状態。スライダーを安定側へ寄せるか、光ジャイロ／CMG搭載で減衰が締まります。'
        : eng.dampingRegime === 'optimal'
          ? 'ζ ≈ 0.7〜0.9 の最適応答域：小さなオーバーシュートを許しつつ高速に収束する、航空機・UAV制御でよく狙うバランス帯です。'
          : eng.dampingRegime === 'critical'
            ? 'ζ ≈ 1.0 の臨界減衰域：一切振動（リンギング）せずに理論最短で照準角 0° へ戻る理想的な精密射撃特性です。'
            : 'ζ > 1.08 の過減衰域：振動ゼロでどっしり安定します。重砲・散弾の連射制御に強い一方、復帰のキレは臨界減衰よりやや緩やかになります。';

    this.controlMathEl.innerHTML = `
      <div class="section-head">
        <h2>📐 制御工学・数式リアルタイム解析</h2>
        <span class="regime-pill ${eng.dampingRegime}">${escapeHtml(eng.dampingRegimeLabel)}</span>
      </div>
      <div class="formula-box">
        <code>I·θ̈ + K_d·θ̇ + K_p·θ = τ_recoil(t)  →  ζ = K_d / (2√(I·K_p))</code>
        <small>現在構成の代入値：I = ${eng.inertiaKgM2.toFixed(1)} kg·m² ／ K_p = ${Math.round(eng.kpNmPerRad)} N·m/rad ／ K_d = ${Math.round(eng.kdNmsPerRad)} N·m·s/rad</small>
      </div>
      <div class="zeta-gauge-wrap">
        <div class="zeta-gauge-head">
          <span>減衰比 ζ = <strong>${eng.dampingRatio.toFixed(2)}</strong></span>
          <span>臨界減衰 ζ = 1.00</span>
        </div>
        <div class="zeta-track">
          <div class="zeta-zone under"></div>
          <div class="zeta-zone opt"></div>
          <div class="zeta-zone crit"></div>
          <div class="zeta-zone over"></div>
          <div class="zeta-marker" style="left: ${zetaMarkerPct.toFixed(1)}%"></div>
        </div>
        <div class="zeta-scale">
          <span>0.3 不足減衰</span>
          <span>0.7 最適</span>
          <span>1.0 臨界</span>
          <span>1.4+ 過減衰</span>
        </div>
      </div>
      <div class="stats-grid compact">
        <div class="stat-item"><span>固有角振動数 ωₙ</span><strong>${eng.naturalFreqRadS.toFixed(2)} <small>rad/s (${eng.naturalFreqHz.toFixed(2)}Hz)</small></strong></div>
        <div class="stat-item"><span>2%整定時間 tₛ</span><strong>${eng.settlingTimeSec.toFixed(2)} s</strong></div>
        <div class="stat-item"><span>オーバーシュート Mₚ</span><strong>${eng.overshootPct.toFixed(1)} %</strong></div>
        <div class="stat-item"><span>FF反動相殺率</span><strong>${eng.feedforwardRejectPct} %</strong></div>
        <div class="stat-item"><span>推力重量比 T/W</span><strong>${eng.thrustToWeight.toFixed(2)}</strong></div>
        <div class="stat-item"><span>反動角加速 α</span><strong>${eng.recoilAlphaRadS2.toFixed(1)} rad/s²</strong></div>
      </div>
      <p class="eng-takeaway">${escapeHtml(regimeTip)}</p>
    `;

    this.resetBtnEl.textContent = this.resetArmed
      ? 'もう一度タップで初期状態に戻す'
      : '全データ初期化（Lv.1・0RTへ戻る）';
  }

  public tick(dt: number): void {
    if (this.benchEnvMode === 'plateau') {
      this.cityAutoBurstTimer -= dt;
      if (this.cityAutoBurstTimer <= 0) {
        this.cityAutoBurstTimer = 4.8;
        if (!this.dryFireSim.active) {
          triggerDryFireBurst(this.dryFireSim, this.currentLoadout, this.currentControl);
        }
      }
      const status = this.bench3d.getPlateauStatusLabel();
      if (status && status !== this.lastPlateauStatus) {
        this.lastPlateauStatus = status;
        this.plateauStatusEl.textContent = `🏙 ${status}`;
      }
    }
    stepDryFireSim(this.dryFireSim, dt);
    this.bench3d.render(this.dryFireSim, dt);
  }

  private getTuningLabel(tuning: number): string {
    if (tuning <= 30) return '安定寄り';
    if (tuning >= 70) return '機動寄り';
    return '均衡';
  }
}
