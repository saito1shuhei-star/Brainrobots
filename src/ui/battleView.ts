import { AMBIENT_TEMP_C } from '../data/missions';
import { extractTelemetry } from '../game/physics';
import { BattleRenderer3D, type CameraMode } from '../game/renderer3d';
import type { BattleState, PlayerControlInput } from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface BattleViewCallbacks {
  onStartBattle: () => void;
  onSyncInput: (input: PlayerControlInput) => void;
  onAddAimDelta: (deltaYawRad: number) => void;
  onActivateOverdrive: () => void;
  onCycleLock: () => void;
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
  follow: '視点: 追従TPS',
  overview: '視点: 俯瞰',
};

export class BattleView {
  private root: HTMLElement;
  private callbacks: BattleViewCallbacks;

  private renderer3d!: BattleRenderer3D;
  private overlayEl!: HTMLElement;
  private camModeBtn!: HTMLButtonElement;
  private pointerLockBtn!: HTMLButtonElement;
  private assistBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private odBtn!: HTMLButtonElement;
  private odFill!: HTMLElement;
  private odLabel!: HTMLElement;
  private fireBtn!: HTMLButtonElement;
  private boostBtn!: HTMLButtonElement;
  private coolBtn!: HTMLButtonElement;
  private joystickBase!: HTMLElement;
  private joystickKnob!: HTMLElement;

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

  private isSceneActive = false;
  private lastOverlayKey = '';

  // 入力状態（タッチスティック＋ボタン＋キーボード＋マウス統合）
  private pressedKeys = new Set<string>();
  private stickPointerId: number | null = null;
  private stickMoveFwd = 0;
  private stickMoveRight = 0;
  private firePointerId: number | null = null;
  private fireLastX = 0;
  private touchFiring = false;
  private touchBoosting = false;
  private touchCooling = false;
  private mouseFiring = false;
  private mouseBoosting = false;
  private aimAssist = true;
  private isPointerLocked = false;

  constructor(root: HTMLElement, callbacks: BattleViewCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
    this.bindControls();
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
              <button type="button" class="osd-btn" data-role="pause-btn">⏸</button>
              <button type="button" class="osd-btn mute-btn" data-role="battle-mute-btn" aria-label="サウンド切替">🔊</button>
              <div class="osd-status-pill" data-role="sub-status">待機中</div>
            </div>
            <div class="osd-cluster">
              <button type="button" class="osd-btn" data-role="assist-btn">補助: ON</button>
              <button type="button" class="osd-btn pc-only-btn" data-role="plock-btn">🖱 FPS照準</button>
              <button type="button" class="osd-btn accent" data-role="cam-mode-btn">視点: FPV</button>
            </div>
          </div>

          <aside class="osd-meters-compact" aria-label="機体テレメトリ">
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
                <span class="meter-label">熱量</span>
                <span class="meter-badge ok" data-role="heat-badge">正常</span>
              </div>
              <div class="meter-track"><div class="meter-fill heat" data-role="heat-fill"></div></div>
              <div class="meter-value" data-role="heat-val">32℃</div>
            </div>
            <div class="osd-meter">
              <div class="meter-head">
                <span class="meter-label">電力</span>
                <span class="meter-badge ok" data-role="power-badge">充分</span>
              </div>
              <div class="meter-track"><div class="meter-fill power" data-role="power-fill"></div></div>
              <div class="meter-value" data-role="power-val">100%</div>
            </div>
          </aside>

          <div class="battle-controls-bottom">
            <div class="joystick-wrap" aria-label="移動スティック">
              <div class="joystick-base" data-role="joystick-base">
                <div class="joystick-ring"></div>
                <div class="joystick-knob" data-role="joystick-knob"></div>
                <span class="joystick-tag">MOVE</span>
              </div>
            </div>

            <div class="osd-center-stack">
              <button type="button" class="osd-overdrive-btn" data-role="overdrive-btn" disabled>
                <span class="od-fill" data-role="od-fill"></span>
                <span class="od-label" data-role="od-label">OVERDRIVE 0%</span>
              </button>
              <div class="pc-controls-hint">WASD移動・右ドラッグ/マウス旋回・Space/左クリック射撃・Shiftブースト・C冷却・F発動・Tabロック・V視点</div>
            </div>

            <div class="action-pad" aria-label="操縦アクション">
              <div class="action-sub-col">
                <button type="button" class="pad-btn lock" data-action="cycle-lock">🎯 LOCK</button>
                <button type="button" class="pad-btn cool" data-role="cool-btn">❄ COOL</button>
                <button type="button" class="pad-btn boost" data-role="boost-btn">🚀 BOOST</button>
              </div>
              <button type="button" class="pad-fire-btn" data-role="fire-btn">
                <span class="fire-icon">FIRE</span>
                <span class="fire-sub">長押し/ドラッグ照準</span>
              </button>
            </div>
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
      (deltaYawRad) => this.callbacks.onAddAimDelta(deltaYawRad),
    );

    this.overlayEl = q<HTMLElement>('arena-overlay');
    this.camModeBtn = q<HTMLButtonElement>('cam-mode-btn');
    this.pointerLockBtn = q<HTMLButtonElement>('plock-btn');
    this.assistBtn = q<HTMLButtonElement>('assist-btn');
    this.pauseBtn = q<HTMLButtonElement>('pause-btn');
    this.muteBtn = q<HTMLButtonElement>('battle-mute-btn');
    this.odBtn = q<HTMLButtonElement>('overdrive-btn');
    this.odFill = q<HTMLElement>('od-fill');
    this.odLabel = q<HTMLElement>('od-label');
    this.fireBtn = q<HTMLButtonElement>('fire-btn');
    this.boostBtn = q<HTMLButtonElement>('boost-btn');
    this.coolBtn = q<HTMLButtonElement>('cool-btn');
    this.joystickBase = q<HTMLElement>('joystick-base');
    this.joystickKnob = q<HTMLElement>('joystick-knob');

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
  }

  private bindControls(): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-home"]')
      ?.addEventListener('click', () => {
        this.releasePointerLock();
        this.callbacks.onReturnHome();
      });

    this.pauseBtn.addEventListener('click', () => {
      this.releasePointerLock();
      this.callbacks.onTogglePause();
    });
    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.odBtn.addEventListener('click', () => this.callbacks.onActivateOverdrive());
    this.root
      .querySelector<HTMLButtonElement>('[data-action="cycle-lock"]')
      ?.addEventListener('click', () => this.callbacks.onCycleLock());

    this.assistBtn.addEventListener('click', () => {
      this.aimAssist = !this.aimAssist;
      this.assistBtn.textContent = this.aimAssist ? '補助: ON' : '補助: OFF';
      this.assistBtn.classList.toggle('accent', this.aimAssist);
      this.pushInputState();
    });
    this.assistBtn.classList.add('accent');

    this.camModeBtn.addEventListener('click', () => {
      const mode = this.renderer3d.toggleCameraMode();
      this.camModeBtn.textContent = CAMERA_MODE_LABEL[mode];
      this.pushInputState();
    });

    this.pointerLockBtn.addEventListener('click', () => {
      if (this.isPointerLocked) {
        this.releasePointerLock();
      } else {
        const canvas = this.renderer3d.getCanvasElement();
        canvas.requestPointerLock?.();
      }
    });

    // 1. バーチャル移動スティック（マルチタッチ独立捕捉）
    const updateStickFromEvent = (ev: PointerEvent) => {
      const rect = this.joystickBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.max(24, rect.width * 0.38);
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(maxR, dist);
      const nx = dist > 0.01 ? (dx / dist) * (clampedDist / maxR) : 0;
      const ny = dist > 0.01 ? (dy / dist) * (clampedDist / maxR) : 0;

      this.stickMoveRight = nx;
      this.stickMoveFwd = -ny;
      this.joystickKnob.style.transform = `translate(${(nx * maxR).toFixed(1)}px, ${(ny * maxR).toFixed(1)}px)`;
      this.pushInputState();
    };

    const resetStick = () => {
      this.stickPointerId = null;
      this.stickMoveFwd = 0;
      this.stickMoveRight = 0;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
      this.joystickBase.classList.remove('active');
      this.pushInputState();
    };

    this.joystickBase.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.stickPointerId = ev.pointerId;
      this.joystickBase.classList.add('active');
      try {
        this.joystickBase.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      updateStickFromEvent(ev);
    });
    this.joystickBase.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.stickPointerId) return;
      ev.preventDefault();
      updateStickFromEvent(ev);
    });
    this.joystickBase.addEventListener('pointerup', (ev) => {
      if (ev.pointerId === this.stickPointerId) resetStick();
    });
    this.joystickBase.addEventListener('pointercancel', (ev) => {
      if (ev.pointerId === this.stickPointerId) resetStick();
    });

    // 2. 射撃ボタン（長押し連射＋ボタン上で指ドラッグ照準対応！）
    this.fireBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.firePointerId = ev.pointerId;
      this.fireLastX = ev.clientX;
      this.touchFiring = true;
      this.fireBtn.classList.add('firing');
      try {
        this.fireBtn.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      this.pushInputState();
    });
    this.fireBtn.addEventListener('pointermove', (ev) => {
      if (ev.pointerId !== this.firePointerId) return;
      const dx = ev.clientX - this.fireLastX;
      this.fireLastX = ev.clientX;
      if (Math.abs(dx) > 0.5) {
        this.callbacks.onAddAimDelta(dx * 0.0056);
      }
    });
    const endFire = (ev: PointerEvent) => {
      if (ev.pointerId !== this.firePointerId) return;
      this.firePointerId = null;
      this.touchFiring = false;
      this.fireBtn.classList.remove('firing');
      this.pushInputState();
    };
    this.fireBtn.addEventListener('pointerup', endFire);
    this.fireBtn.addEventListener('pointercancel', endFire);

    // 3. ブースト＆冷却ボタン（押しっぱなし）
    const bindHoldBtn = (
      btn: HTMLButtonElement,
      onChange: (pressed: boolean) => void,
    ) => {
      let pid: number | null = null;
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        pid = ev.pointerId;
        btn.classList.add('active');
        try {
          btn.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        onChange(true);
      });
      const stop = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        pid = null;
        btn.classList.remove('active');
        onChange(false);
      };
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
    };

    bindHoldBtn(this.boostBtn, (v) => {
      this.touchBoosting = v;
      this.pushInputState();
    });
    bindHoldBtn(this.coolBtn, (v) => {
      this.touchCooling = v;
      this.pushInputState();
    });

    // 4. PC キーボード＆Pointer Lock マウス操作
    window.addEventListener('keydown', (ev) => {
      if (!this.isSceneActive) return;
      const code = ev.code;
      if (
        code === 'Space' ||
        code === 'Tab' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        ev.preventDefault();
      }
      if (!ev.repeat) {
        if (code === 'KeyF') this.callbacks.onActivateOverdrive();
        else if (code === 'Tab' || code === 'KeyR') this.callbacks.onCycleLock();
        else if (code === 'KeyV') {
          const mode = this.renderer3d.toggleCameraMode();
          this.camModeBtn.textContent = CAMERA_MODE_LABEL[mode];
        } else if (code === 'KeyL') {
          if (this.isPointerLocked) this.releasePointerLock();
          else this.renderer3d.getCanvasElement().requestPointerLock?.();
        } else if (code === 'KeyP') {
          this.releasePointerLock();
          this.callbacks.onTogglePause();
        }
      }
      this.pressedKeys.add(code);
      this.pushInputState();
    });

    window.addEventListener('keyup', (ev) => {
      if (this.pressedKeys.delete(ev.code)) {
        this.pushInputState();
      }
    });

    window.addEventListener('blur', () => this.clearAllInputs());

    document.addEventListener('pointerlockchange', () => {
      const canvas = this.renderer3d.getCanvasElement();
      this.isPointerLocked = document.pointerLockElement === canvas;
      this.pointerLockBtn.classList.toggle('accent', this.isPointerLocked);
      this.pointerLockBtn.textContent = this.isPointerLocked ? '🖱 FPS中(Esc解除)' : '🖱 FPS照準';
      if (!this.isPointerLocked) {
        this.mouseFiring = false;
        this.mouseBoosting = false;
        this.pushInputState();
      }
    });

    window.addEventListener('mousemove', (ev) => {
      if (!this.isSceneActive || !this.isPointerLocked) return;
      this.callbacks.onAddAimDelta(ev.movementX * 0.0036);
    });

    window.addEventListener('mousedown', (ev) => {
      if (!this.isSceneActive || !this.isPointerLocked) return;
      if (ev.button === 0) {
        this.mouseFiring = true;
        this.pushInputState();
      } else if (ev.button === 2) {
        this.mouseBoosting = true;
        this.pushInputState();
      }
    });

    window.addEventListener('mouseup', (ev) => {
      if (!this.isPointerLocked) return;
      if (ev.button === 0) {
        this.mouseFiring = false;
        this.pushInputState();
      } else if (ev.button === 2) {
        this.mouseBoosting = false;
        this.pushInputState();
      }
    });

    this.renderer3d.getCanvasElement().addEventListener('contextmenu', (ev) => {
      if (this.isPointerLocked) ev.preventDefault();
    });
  }

  private releasePointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }
    }
  }

  public clearAllInputs(): void {
    this.pressedKeys.clear();
    this.stickPointerId = null;
    this.stickMoveFwd = 0;
    this.stickMoveRight = 0;
    this.firePointerId = null;
    this.touchFiring = false;
    this.touchBoosting = false;
    this.touchCooling = false;
    this.mouseFiring = false;
    this.mouseBoosting = false;
    this.joystickKnob.style.transform = 'translate(0px, 0px)';
    this.joystickBase.classList.remove('active');
    this.fireBtn.classList.remove('firing');
    this.boostBtn.classList.remove('active');
    this.coolBtn.classList.remove('active');
    this.pushInputState();
  }

  public setSceneActive(active: boolean): void {
    this.isSceneActive = active;
    if (!active) {
      this.releasePointerLock();
      this.clearAllInputs();
    }
  }

  private pushInputState(): void {
    const k = this.pressedKeys;
    const keyFwd =
      (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) -
      (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const keyRight = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const keyTurn =
      (k.has('KeyE') || k.has('ArrowRight') ? 1 : 0) -
      (k.has('KeyQ') || k.has('ArrowLeft') ? 1 : 0);

    const moveForward = Math.max(-1, Math.min(1, this.stickMoveFwd + keyFwd));
    const moveRight = Math.max(-1, Math.min(1, this.stickMoveRight + keyRight));
    const firing = this.touchFiring || this.mouseFiring || k.has('Space');
    const boosting =
      this.touchBoosting ||
      this.mouseBoosting ||
      k.has('ShiftLeft') ||
      k.has('ShiftRight');
    const cooling = this.touchCooling || k.has('KeyC');

    this.callbacks.onSyncInput({
      moveForward,
      moveRight,
      worldRelativeMove: this.renderer3d.getCameraMode() === 'overview',
      turnRate: keyTurn,
      turnDeltaRad: 0,
      firing,
      boosting,
      cooling,
      aimAssist: this.aimAssist,
    });
  }

  public onEnterBattle(): void {
    this.renderer3d.resetFpvSmoothing();
    this.camModeBtn.textContent = CAMERA_MODE_LABEL[this.renderer3d.getCameraMode()];
    this.lastOverlayKey = '';
    this.clearAllInputs();
  }

  private setBadge(el: HTMLElement, text: string, level: 'ok' | 'warn' | 'danger'): void {
    el.textContent = text;
    el.className = `meter-badge ${level}`;
  }

  public update(state: BattleState, paused: boolean, soundMuted: boolean): void {
    if (state.phase !== 'running' && this.isPointerLocked) {
      this.releasePointerLock();
    }

    this.renderer3d.render(state);

    const t = extractTelemetry(state);

    this.muteBtn.textContent = soundMuted ? '🔇' : '🔊';
    this.muteBtn.classList.toggle('muted', soundMuted);

    const hpPct = Math.max(0, Math.min(100, (t.playerHp / t.playerMaxHp) * 100));
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpValue.textContent = `${Math.ceil(t.playerHp)}/${t.playerMaxHp}`;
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
    this.heatFill.style.width = `${heatPct.toFixed(1)}%`;
    this.heatValue.textContent = `${tempC}℃`;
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
      const remPct = Math.max(
        0,
        Math.min(100, (t.overdriveRemaining / state.overdriveDuration) * 100),
      );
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

    const lockText = t.lockedTargetCallsign ? `照準:${t.lockedTargetCallsign}` : '索敵中';
    const timeText = `${t.elapsed.toFixed(1)}s`;
    const envPrefix = t.isOrbital ? '🛰ZERO-G ・ ' : '';
    const enemyText = t.isEndless
      ? `W${t.wave} 残${t.enemiesRemaining}`
      : `残敵${t.enemiesRemaining}/${t.enemiesTotal}`;
    this.subStatusEl.textContent = `${envPrefix}${enemyText} ・ ${lockText} ・ ${timeText}`;

    this.pauseBtn.textContent = paused ? '▶' : '⏸';
    this.pauseBtn.disabled = state.phase !== 'running';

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
