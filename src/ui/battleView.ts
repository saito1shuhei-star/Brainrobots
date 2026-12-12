import { AMBIENT_TEMP_C } from '../data/missions';
import { extractTelemetry } from '../game/physics';
import { BattleRenderer3D, type CameraMode } from '../game/renderer3d';
import type {
  BattleState,
  PowerMode,
  RangeOrder,
  TacticalOrders,
  TargetPriority,
} from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface BattleViewCallbacks {
  onStartBattle: () => void;
  onChangeOrder: (next: Partial<TacticalOrders>) => void;
  onActivateOverdrive: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onReturnHome: () => void;
  onGoToCustom: () => void;
  onGoToControl: () => void;
  onTapArena: (arenaX: number, arenaY: number) => void;
  onSelectEnemyId: (enemyId: string) => void;
}

const CAMERA_MODE_LABEL: Record<CameraMode, string> = {
  fpv: '視点: FPV',
  follow: '視点: 追従',
  overview: '視点: 俯瞰',
};

export class BattleView {
  private root: HTMLElement;
  private callbacks: BattleViewCallbacks;

  private renderer3d!: BattleRenderer3D;
  private overlayEl!: HTMLElement;
  private camModeBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private odBtn!: HTMLButtonElement;
  private odFill!: HTMLElement;
  private odLabel!: HTMLElement;
  private hpFill!: HTMLElement;
  private hpValue!: HTMLElement;
  private hpBadge!: HTMLElement;
  private stabFill!: HTMLElement;
  private stabValue!: HTMLElement;
  private stabBadge!: HTMLElement;
  private heatFill!: HTMLElement;
  private heatValue!: HTMLElement;
  private heatBadge!: HTMLElement;
  private powerFill!: HTMLElement;
  private powerValue!: HTMLElement;
  private powerBadge!: HTMLElement;
  private subStatusEl!: HTMLElement;

  private lastOverlayKey = '';

  constructor(root: HTMLElement, callbacks: BattleViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="battle-scene">
        <canvas class="arena-canvas" data-role="arena-webgl"></canvas>
        <canvas class="arena-hud-canvas" data-role="arena-hud"></canvas>

        <div class="battle-osd">
          <div class="battle-osd-top">
            <div class="osd-cluster">
              <button type="button" class="osd-btn" data-action="back-home">← ホーム</button>
              <button type="button" class="osd-btn" data-role="pause-btn">⏸ 一時停止</button>
              <button type="button" class="osd-btn mute-btn" data-role="battle-mute-btn" aria-label="サウンド切替">🔊</button>
              <div class="osd-status-pill" data-role="sub-status">待機中 ・ 命中 --</div>
            </div>
            <div class="osd-cluster">
              <button type="button" class="osd-btn accent" data-role="cam-mode-btn">視点: FPV</button>
              <button type="button" class="osd-btn" data-role="cam-reset-btn">正面</button>
            </div>
          </div>

          <div class="battle-osd-bottom">
            <aside class="osd-meters" aria-label="機体テレメトリ">
              <div class="osd-meter">
                <div class="meter-head">
                  <span class="meter-label">HP</span>
                  <span class="meter-badge ok" data-role="hp-badge">良好</span>
                </div>
                <div class="meter-track"><div class="meter-fill hp" data-role="hp-fill"></div></div>
                <div class="meter-value" data-role="hp-val">320 / 320</div>
              </div>
              <div class="osd-meter">
                <div class="meter-head">
                  <span class="meter-label">姿勢安定</span>
                  <span class="meter-badge ok" data-role="stab-badge">安定</span>
                </div>
                <div class="meter-track"><div class="meter-fill stab" data-role="stab-fill"></div></div>
                <div class="meter-value" data-role="stab-val">100%</div>
              </div>
              <div class="osd-meter">
                <div class="meter-head">
                  <span class="meter-label">機体熱量</span>
                  <span class="meter-badge ok" data-role="heat-badge">正常</span>
                </div>
                <div class="meter-track"><div class="meter-fill heat" data-role="heat-fill"></div></div>
                <div class="meter-value" data-role="heat-val">32℃</div>
              </div>
              <div class="osd-meter">
                <div class="meter-head">
                  <span class="meter-label">残余電力</span>
                  <span class="meter-badge ok" data-role="power-badge">充分</span>
                </div>
                <div class="meter-track"><div class="meter-fill power" data-role="power-fill"></div></div>
                <div class="meter-value" data-role="power-val">100%</div>
              </div>
            </aside>

            <div class="osd-center-action">
              <button type="button" class="osd-overdrive-btn" data-role="overdrive-btn" disabled>
                <span class="od-fill" data-role="od-fill"></span>
                <span class="od-label" data-role="od-label">OVERDRIVE 0%</span>
              </button>
            </div>

            <aside class="osd-orders" aria-label="自律戦術指示">
              <div class="osd-order-row">
                <span class="osd-order-key">距離</span>
                <div class="order-group" data-group="range">
                  <button type="button" class="order-btn" data-order-range="close">近</button>
                  <button type="button" class="order-btn" data-order-range="mid">中</button>
                  <button type="button" class="order-btn" data-order-range="long">遠</button>
                </div>
              </div>
              <div class="osd-order-row">
                <span class="osd-order-key">目標</span>
                <div class="order-group" data-group="priority">
                  <button type="button" class="order-btn" data-order-priority="nearest">最接近</button>
                  <button type="button" class="order-btn" data-order-priority="lowestHp">低耐久</button>
                  <button type="button" class="order-btn" data-order-priority="highestThreat">高脅威</button>
                </div>
              </div>
              <div class="osd-order-row">
                <span class="osd-order-key">出力</span>
                <div class="order-group" data-group="powerMode">
                  <button type="button" class="order-btn" data-order-power="normal">通常</button>
                  <button type="button" class="order-btn warn" data-order-power="overdrive">高出力</button>
                  <button type="button" class="order-btn cool" data-order-power="cooling">冷却</button>
                </div>
              </div>
            </aside>
          </div>
        </div>

        <div class="arena-overlay hidden" data-role="arena-overlay"></div>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    const webglCanvas = q<HTMLCanvasElement>('arena-webgl');
    const hudCanvas = q<HTMLCanvasElement>('arena-hud');
    this.renderer3d = new BattleRenderer3D(
      webglCanvas,
      hudCanvas,
      (ax, ay) => this.callbacks.onTapArena(ax, ay),
      (enemyId) => this.callbacks.onSelectEnemyId(enemyId),
    );

    this.overlayEl = q<HTMLElement>('arena-overlay');
    this.camModeBtn = q<HTMLButtonElement>('cam-mode-btn');
    this.pauseBtn = q<HTMLButtonElement>('pause-btn');
    this.muteBtn = q<HTMLButtonElement>('battle-mute-btn');
    this.odBtn = q<HTMLButtonElement>('overdrive-btn');
    this.odFill = q<HTMLElement>('od-fill');
    this.odLabel = q<HTMLElement>('od-label');
    this.hpFill = q<HTMLElement>('hp-fill');
    this.hpValue = q<HTMLElement>('hp-val');
    this.hpBadge = q<HTMLElement>('hp-badge');
    this.stabFill = q<HTMLElement>('stab-fill');
    this.stabValue = q<HTMLElement>('stab-val');
    this.stabBadge = q<HTMLElement>('stab-badge');
    this.heatFill = q<HTMLElement>('heat-fill');
    this.heatValue = q<HTMLElement>('heat-val');
    this.heatBadge = q<HTMLElement>('heat-badge');
    this.powerFill = q<HTMLElement>('power-fill');
    this.powerValue = q<HTMLElement>('power-val');
    this.powerBadge = q<HTMLElement>('power-badge');
    this.subStatusEl = q<HTMLElement>('sub-status');

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-home"]')
      ?.addEventListener('click', () => this.callbacks.onReturnHome());

    this.pauseBtn.addEventListener('click', () => this.callbacks.onTogglePause());
    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.odBtn.addEventListener('click', () => this.callbacks.onActivateOverdrive());

    this.camModeBtn.addEventListener('click', () => {
      const mode = this.renderer3d.toggleCameraMode();
      this.camModeBtn.textContent = CAMERA_MODE_LABEL[mode];
    });

    q<HTMLButtonElement>('cam-reset-btn').addEventListener('click', () => {
      this.renderer3d.resetCamera();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const range = btn.dataset.orderRange as RangeOrder;
        this.callbacks.onChangeOrder({ range });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-priority]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const priority = btn.dataset.orderPriority as TargetPriority;
        this.callbacks.onChangeOrder({ priority });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-power]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const powerMode = btn.dataset.orderPower as PowerMode;
        this.callbacks.onChangeOrder({ powerMode });
      });
    });
  }

  public onEnterBattle(): void {
    this.renderer3d.resetFpvSmoothing();
    this.camModeBtn.textContent = CAMERA_MODE_LABEL[this.renderer3d.getCameraMode()];
    this.lastOverlayKey = '';
  }

  private setBadge(el: HTMLElement, text: string, level: 'ok' | 'warn' | 'danger'): void {
    el.textContent = text;
    el.className = `meter-badge ${level}`;
  }

  public update(state: BattleState, paused: boolean, soundMuted: boolean): void {
    this.renderer3d.render(state);

    const t = extractTelemetry(state);

    this.muteBtn.textContent = soundMuted ? '🔇' : '🔊';
    this.muteBtn.classList.toggle('muted', soundMuted);

    const hpPct = Math.max(0, Math.min(100, (t.playerHp / t.playerMaxHp) * 100));
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpValue.textContent = `${Math.ceil(t.playerHp)} / ${t.playerMaxHp}`;
    this.setBadge(
      this.hpBadge,
      hpPct > 55 ? '良好' : hpPct > 25 ? '損傷' : '危険',
      hpPct > 55 ? 'ok' : hpPct > 25 ? 'warn' : 'danger',
    );

    const stabPct = Math.max(0, Math.min(100, t.playerStability));
    this.stabFill.style.width = `${stabPct.toFixed(1)}%`;
    this.stabValue.textContent = `${Math.round(stabPct)}%`;
    this.setBadge(
      this.stabBadge,
      stabPct >= 70 ? '安定' : stabPct >= 45 ? '揺れ' : '乱れ',
      stabPct >= 70 ? 'ok' : stabPct >= 45 ? 'warn' : 'danger',
    );

    const heatRatio = t.playerHeat / Math.max(1, t.playerHeatCapacity);
    const heatPct = Math.max(0, Math.min(100, heatRatio * 100));
    const tempC = Math.round(AMBIENT_TEMP_C + t.playerHeat);
    const maxTempC = Math.round(AMBIENT_TEMP_C + t.playerHeatCapacity);
    this.heatFill.style.width = `${heatPct.toFixed(1)}%`;
    this.heatValue.textContent = `${tempC} / ${maxTempC}℃`;
    this.setBadge(
      this.heatBadge,
      t.playerOverheated ? '過熱' : heatRatio >= 0.72 ? '高温' : '正常',
      t.playerOverheated ? 'danger' : heatRatio >= 0.72 ? 'warn' : 'ok',
    );

    const powerPct = Math.max(
      0,
      Math.min(100, (t.playerPower / Math.max(1, t.playerMaxPower)) * 100),
    );
    this.powerFill.style.width = `${powerPct.toFixed(1)}%`;
    this.powerValue.textContent = `${Math.round(powerPct)}%`;
    this.setBadge(
      this.powerBadge,
      t.playerLowPower ? '不足' : powerPct < 30 ? '低下' : '充分',
      t.playerLowPower ? 'danger' : powerPct < 30 ? 'warn' : 'ok',
    );

    // TACTICAL OVERDRIVE ボタン更新
    if (t.overdriveActive) {
      const remPct = Math.max(0, Math.min(100, (t.overdriveRemaining / state.overdriveDuration) * 100));
      this.odFill.style.width = `${remPct.toFixed(1)}%`;
      this.odLabel.textContent = `⚡ OVERDRIVE ${t.overdriveRemaining.toFixed(1)}s`;
      this.odBtn.disabled = true;
      this.odBtn.classList.remove('ready');
      this.odBtn.classList.add('active');
    } else {
      const gPct = Math.max(0, Math.min(100, t.overdriveGauge));
      const ready = gPct >= 100 && state.phase === 'running';
      this.odFill.style.width = `${gPct.toFixed(1)}%`;
      this.odLabel.textContent = ready
        ? '⚡ OVERDRIVE 発動!'
        : `OVERDRIVE ${Math.floor(gPct)}%`;
      this.odBtn.disabled = !ready;
      this.odBtn.classList.toggle('ready', ready);
      this.odBtn.classList.remove('active');
    }

    const lockText = t.lockedTargetCallsign ? `照準:${t.lockedTargetCallsign}` : '探索中';
    const timeText = `${t.elapsed.toFixed(1)}s`;
    const envPrefix = t.isOrbital ? '🛰ZERO-G ・ ' : '';
    const enemyText = t.isEndless
      ? `W${t.wave}(突破${t.wavesCleared}) 残${t.enemiesRemaining}`
      : `残敵${t.enemiesRemaining}/${t.enemiesTotal}`;
    this.subStatusEl.textContent = `${envPrefix}${enemyText} ・ ${lockText} ・ 命中${t.playerAccuracy}% ・ ${timeText}`;

    this.pauseBtn.textContent = paused ? '▶ 再開' : '⏸ 一時停止';
    this.pauseBtn.disabled = state.phase !== 'running';

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-range]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderRange === state.orders.range);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-priority]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderPriority === state.orders.priority);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-power]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderPower === state.orders.powerMode);
    });

    const resultTokens = state.result?.earnedTokens ?? -1;
    const overlayKey = `${state.phase}|${paused ? 1 : 0}|${state.mission.id}|${resultTokens}`;
    if (overlayKey !== this.lastOverlayKey) {
      this.lastOverlayKey = overlayKey;
      this.renderOverlay(state, paused);
    }
  }

  private renderOverlay(state: BattleState, paused: boolean): void {
    if (state.phase === 'running' && !paused) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
      return;
    }

    this.overlayEl.classList.remove('hidden');

    if (state.phase === 'running' && paused) {
      this.overlayEl.innerHTML = `
        <div class="overlay-card compact">
          <div class="overlay-kicker">OPERATION PAUSED</div>
          <h2 class="overlay-title">${escapeHtml(state.mission.title)}</h2>
          <p class="mission-desc">経過時間 ${state.elapsed.toFixed(1)}s ・ 一時停止中です。</p>
          <div class="overlay-actions three">
            <button type="button" class="primary-btn" data-action="resume">戦闘再開</button>
            <button type="button" class="secondary-btn" data-action="retry">再出撃</button>
            <button type="button" class="secondary-btn" data-action="home">ホームへ</button>
          </div>
        </div>
      `;
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="resume"]')
        ?.addEventListener('click', () => this.callbacks.onTogglePause());
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="retry"]')
        ?.addEventListener('click', () => this.callbacks.onStartBattle());
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="home"]')
        ?.addEventListener('click', () => this.callbacks.onReturnHome());
      return;
    }

    const res = state.result;
    if (!res) {
      this.overlayEl.classList.add('hidden');
      return;
    }

    const statusText = res.isEndless
      ? `ENDLESS 終了（突破 ${res.wavesCleared} Wave）`
      : res.won
        ? '試験目標 撃破完了'
        : '自機機能停止';
    const statusClass = res.won || (res.isEndless && res.wavesCleared > 0) ? 'win' : 'lose';
    const rankBadgeHtml = res.rank
      ? `<span class="rank-badge big rank-${res.rank.toLowerCase()}">RANK ${res.rank}</span>`
      : res.isEndless
        ? `<span class="rank-badge big rank-endless">WAVE ${state.wave}</span>`
        : '';

    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <div class="result-head">
          <div>
            <div class="overlay-kicker ${statusClass}">${res.isEndless ? 'ENDLESS RECORD' : res.won ? 'MISSION CLEAR' : 'SYSTEM DOWN'}</div>
            <h2 class="overlay-title">${statusText}</h2>
          </div>
          ${rankBadgeHtml}
        </div>
        <div class="result-grid">
          <div class="result-stat"><span>戦闘時間</span><strong>${res.duration.toFixed(1)}s</strong></div>
          <div class="result-stat"><span>命中率</span><strong>${res.accuracyPct}%</strong></div>
          <div class="result-stat"><span>平均安定度</span><strong>${res.avgStabilityPct}%</strong></div>
          <div class="result-stat"><span>獲得制御EXP</span><strong>+${res.earnedExp}</strong></div>
        </div>
        <div class="token-reward-bar">
          <span>獲得研究トークン</span>
          <strong>+${res.earnedTokens} RT <small>(${escapeHtml(res.tokenBreakdown)})</small></strong>
        </div>
        <p class="result-advice">${escapeHtml(res.advice)}</p>
        <div class="overlay-actions four">
          <button type="button" class="secondary-btn" data-action="home">ホーム</button>
          <button type="button" class="secondary-btn" data-action="to-custom">カスタム</button>
          <button type="button" class="secondary-btn" data-action="to-control">研究</button>
          <button type="button" class="primary-btn" data-action="retry">再出撃</button>
        </div>
      </div>
    `;

    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="home"]')
      ?.addEventListener('click', () => this.callbacks.onReturnHome());
    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="to-custom"]')
      ?.addEventListener('click', () => this.callbacks.onGoToCustom());
    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="to-control"]')
      ?.addEventListener('click', () => this.callbacks.onGoToControl());
    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="retry"]')
      ?.addEventListener('click', () => this.callbacks.onStartBattle());
  }
}
