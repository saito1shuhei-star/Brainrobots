import { AMBIENT_TEMP_C, MISSIONS } from '../data/missions';
import { FRAMES, WEAPONS } from '../data/parts';
import { extractTelemetry } from '../game/physics';
import { BattleRenderer3D } from '../game/renderer3d';
import type {
  BattleState,
  Loadout,
  PowerMode,
  RangeOrder,
  TacticalOrders,
  TargetPriority,
} from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface BattleViewCallbacks {
  onSelectMission: (missionId: string) => void;
  onStartBattle: () => void;
  onChangeOrder: (next: Partial<TacticalOrders>) => void;
  onGoToControlTab: () => void;
  onTapArena: (arenaX: number, arenaY: number) => void;
}

export class BattleView {
  private root: HTMLElement;
  private callbacks: BattleViewCallbacks;

  private renderer3d!: BattleRenderer3D;
  private overlayEl!: HTMLElement;
  private camModeBtn!: HTMLButtonElement;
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

  private lastPhase = '';
  private lastMissionId = '';
  private lastLoadoutKey = '';
  private lastControlLevel = -1;

  constructor(root: HTMLElement, callbacks: BattleViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="battle-layout">
        <aside class="telemetry-panel" aria-label="機体テレメトリ">
          <div class="telemetry-grid">
            <div class="meter-card">
              <div class="meter-head">
                <span class="meter-label">耐久 HP</span>
                <span class="meter-badge ok" data-role="hp-badge">良好</span>
              </div>
              <div class="meter-track"><div class="meter-fill hp" data-role="hp-fill"></div></div>
              <div class="meter-value" data-role="hp-val">320 / 320</div>
            </div>
            <div class="meter-card">
              <div class="meter-head">
                <span class="meter-label">姿勢安定度</span>
                <span class="meter-badge ok" data-role="stab-badge">安定</span>
              </div>
              <div class="meter-track"><div class="meter-fill stab" data-role="stab-fill"></div></div>
              <div class="meter-value" data-role="stab-val">100%</div>
            </div>
            <div class="meter-card">
              <div class="meter-head">
                <span class="meter-label">機体熱量</span>
                <span class="meter-badge ok" data-role="heat-badge">正常</span>
              </div>
              <div class="meter-track"><div class="meter-fill heat" data-role="heat-fill"></div></div>
              <div class="meter-value" data-role="heat-val">32℃</div>
            </div>
            <div class="meter-card">
              <div class="meter-head">
                <span class="meter-label">残余電力</span>
                <span class="meter-badge ok" data-role="power-badge">充分</span>
              </div>
              <div class="meter-track"><div class="meter-fill power" data-role="power-fill"></div></div>
              <div class="meter-value" data-role="power-val">100%</div>
            </div>
          </div>
          <div class="telemetry-sub" data-role="sub-status">
            <div class="sub-line">待機中</div>
            <div class="sub-line">命中 -- ・ 0.0s</div>
          </div>
        </aside>

        <section class="arena-wrap">
          <canvas class="arena-canvas" data-role="arena-webgl"></canvas>
          <canvas class="arena-hud-canvas" data-role="arena-hud"></canvas>
          <div class="cam-controls">
            <button type="button" class="cam-btn" data-role="cam-mode-btn">視点: 俯瞰</button>
            <button type="button" class="cam-btn" data-role="cam-reset-btn">正面</button>
          </div>
          <div class="arena-overlay" data-role="arena-overlay"></div>
        </section>

        <aside class="orders-panel" aria-label="自律戦術指示">
          <div class="orders-groups">
            <div class="order-block">
              <span class="order-label">交戦距離</span>
              <div class="order-group" data-group="range">
                <button type="button" class="order-btn" data-order-range="close">近距離</button>
                <button type="button" class="order-btn" data-order-range="mid">中距離</button>
                <button type="button" class="order-btn" data-order-range="long">遠距離</button>
              </div>
            </div>
            <div class="order-block">
              <span class="order-label">優先目標</span>
              <div class="order-group" data-group="priority">
                <button type="button" class="order-btn" data-order-priority="nearest">最接近</button>
                <button type="button" class="order-btn" data-order-priority="lowestHp">低耐久</button>
                <button type="button" class="order-btn" data-order-priority="highestThreat">高脅威</button>
              </div>
            </div>
            <div class="order-block">
              <span class="order-label">出力モード</span>
              <div class="order-group" data-group="powerMode">
                <button type="button" class="order-btn" data-order-power="normal">通常</button>
                <button type="button" class="order-btn warn" data-order-power="overdrive">高出力</button>
                <button type="button" class="order-btn cool" data-order-power="cooling">冷却</button>
              </div>
            </div>
          </div>
          <div class="orders-hint">ドラッグ回転・ピンチ拡大・敵タップロック</div>
        </aside>
      </div>
    `;

    const q = <T extends HTMLElement>(role: string): T =>
      this.root.querySelector(`[data-role="${role}"]`) as T;

    const webglCanvas = q<HTMLCanvasElement>('arena-webgl');
    const hudCanvas = q<HTMLCanvasElement>('arena-hud');
    this.renderer3d = new BattleRenderer3D(webglCanvas, hudCanvas, (ax, ay) => {
      this.callbacks.onTapArena(ax, ay);
    });

    this.overlayEl = q<HTMLElement>('arena-overlay');
    this.camModeBtn = q<HTMLButtonElement>('cam-mode-btn');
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

    this.camModeBtn.addEventListener('click', () => {
      const mode = this.renderer3d.toggleCameraMode();
      this.camModeBtn.textContent = mode === 'overview' ? '視点: 俯瞰' : '視点: 追従';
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

  private setBadge(el: HTMLElement, text: string, level: 'ok' | 'warn' | 'danger'): void {
    el.textContent = text;
    el.className = `meter-badge ${level}`;
  }

  public update(state: BattleState, loadout: Loadout, controlLevel: number): void {
    this.renderer3d.render(state);

    const t = extractTelemetry(state);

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
      stabPct >= 70 ? '安定' : stabPct >= 45 ? '揺れ' : '姿勢乱れ',
      stabPct >= 70 ? 'ok' : stabPct >= 45 ? 'warn' : 'danger',
    );

    const heatRatio = t.playerHeat / Math.max(1, t.playerHeatCapacity);
    const heatPct = Math.max(0, Math.min(100, heatRatio * 100));
    const tempC = Math.round(AMBIENT_TEMP_C + t.playerHeat);
    const maxTempC = Math.round(AMBIENT_TEMP_C + t.playerHeatCapacity);
    this.heatFill.style.width = `${heatPct.toFixed(1)}%`;
    this.heatValue.textContent = `${tempC}℃ / ${maxTempC}℃`;
    this.setBadge(
      this.heatBadge,
      t.playerOverheated ? '過熱制限' : heatRatio >= 0.72 ? '高温' : '正常',
      t.playerOverheated ? 'danger' : heatRatio >= 0.72 ? 'warn' : 'ok',
    );

    const powerPct = Math.max(
      0,
      Math.min(100, (t.playerPower / Math.max(1, t.playerMaxPower)) * 100),
    );
    this.powerFill.style.width = `${powerPct.toFixed(1)}%`;
    this.powerValue.textContent = `${Math.round(powerPct)}% (${Math.round(t.playerPower)}/${t.playerMaxPower})`;
    this.setBadge(
      this.powerBadge,
      t.playerLowPower ? '出力不足' : powerPct < 30 ? '低下' : '充分',
      t.playerLowPower ? 'danger' : powerPct < 30 ? 'warn' : 'ok',
    );

    const lockText = t.lockedTargetCallsign ? `照準:${t.lockedTargetCallsign}` : '探索中';
    const timeText = `${t.elapsed.toFixed(1)}s`;
    this.subStatusEl.innerHTML = `
      <div class="sub-line">残敵 ${t.enemiesRemaining}/${t.enemiesTotal} ・ ${escapeHtml(lockText)}</div>
      <div class="sub-line">命中 ${t.playerAccuracy}% ・ ${timeText}</div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-order-range]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderRange === state.orders.range);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-priority]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderPriority === state.orders.priority);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-order-power]').forEach((b) => {
      b.classList.toggle('active', b.dataset.orderPower === state.orders.powerMode);
    });

    const loadoutKey = `${loadout.frameId}|${loadout.propulsionId}|${loadout.weaponId}|${loadout.thermalId}`;
    if (
      state.phase !== this.lastPhase ||
      state.mission.id !== this.lastMissionId ||
      loadoutKey !== this.lastLoadoutKey ||
      controlLevel !== this.lastControlLevel
    ) {
      this.lastPhase = state.phase;
      this.lastMissionId = state.mission.id;
      this.lastLoadoutKey = loadoutKey;
      this.lastControlLevel = controlLevel;
      this.renderOverlay(state, loadout, controlLevel);
    }
  }

  private renderOverlay(
    state: BattleState,
    loadout: Loadout,
    controlLevel: number,
  ): void {
    if (state.phase === 'running') {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
      return;
    }

    this.overlayEl.classList.remove('hidden');

    if (state.phase === 'ready') {
      const frame = FRAMES[loadout.frameId];
      const weapon = WEAPONS[loadout.weaponId];
      const missionCards = MISSIONS.map((m) => {
        const selected = m.id === state.mission.id ? 'selected' : '';
        return `
          <button type="button" class="mission-card ${selected}" data-mission-id="${m.id}">
            <div class="mission-title">${escapeHtml(m.title)}</div>
            <div class="mission-sub">${escapeHtml(m.subtitle)}</div>
          </button>
        `;
      }).join('');

      this.overlayEl.innerHTML = `
        <div class="overlay-card">
          <div class="overlay-kicker">ARENA-04 // 3D戦術試験 v0.2</div>
          <h2 class="overlay-title">出撃ミッション選択</h2>
          <div class="mission-list">${missionCards}</div>
          <p class="mission-desc">${escapeHtml(state.mission.description)}</p>
          <div class="loadout-mini">
            自機 BR-01：${escapeHtml(frame.shortName)} ／ ${escapeHtml(weapon.shortName)} ／ 制御Lv.${controlLevel}
          </div>
          <button type="button" class="primary-btn" data-action="start">出撃開始（3D自律戦闘）</button>
        </div>
      `;

      this.overlayEl.querySelectorAll<HTMLButtonElement>('[data-mission-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.missionId;
          if (id) this.callbacks.onSelectMission(id);
        });
      });
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="start"]')
        ?.addEventListener('click', () => this.callbacks.onStartBattle());
      return;
    }

    const res = state.result;
    if (!res) return;

    const statusText = res.won ? '試験目標 撃破完了' : '自機機能停止';
    const statusClass = res.won ? 'win' : 'lose';

    this.overlayEl.innerHTML = `
      <div class="overlay-card">
        <div class="overlay-kicker ${statusClass}">${res.won ? 'MISSION CLEAR' : 'SYSTEM DOWN'}</div>
        <h2 class="overlay-title">${statusText}</h2>
        <div class="result-grid">
          <div class="result-stat"><span>戦闘時間</span><strong>${res.duration.toFixed(1)}s</strong></div>
          <div class="result-stat"><span>命中率</span><strong>${res.accuracyPct}%</strong></div>
          <div class="result-stat"><span>平均安定度</span><strong>${res.avgStabilityPct}%</strong></div>
          <div class="result-stat"><span>獲得制御EXP</span><strong>+${res.earnedExp}</strong></div>
        </div>
        <p class="result-advice">${escapeHtml(res.advice)}</p>
        <div class="overlay-actions">
          <button type="button" class="secondary-btn" data-action="to-control">姿勢制御へ</button>
          <button type="button" class="primary-btn" data-action="retry">再出撃</button>
        </div>
      </div>
    `;

    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="retry"]')
      ?.addEventListener('click', () => this.callbacks.onStartBattle());
    this.overlayEl
      .querySelector<HTMLButtonElement>('[data-action="to-control"]')
      ?.addEventListener('click', () => this.callbacks.onGoToControlTab());
  }
}
