import { extractTelemetry } from '../game/physics';
import { BattleRenderer3D, type CameraMode } from '../game/renderer3d';
import type { BattleState, PlayerControlInput } from '../game/types';
import { escapeHtml } from './canvasUtils';

export interface BattleViewCallbacks {
  onStartBattle: () => void;
  onSyncInput: (input: PlayerControlInput) => void;
  onAddAimDelta: (deltaYawRad: number, deltaPitchRad?: number) => void;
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
  fpv: 'FPV',
  follow: 'TPS',
  overview: '俯瞰',
};

export class BattleView {
  private root: HTMLElement;
  private callbacks: BattleViewCallbacks;

  private renderer3d!: BattleRenderer3D;
  private overlayEl!: HTMLElement;
  private camModeBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private odBtn!: HTMLButtonElement;
  private odFill!: HTMLElement;
  private odLabel!: HTMLElement;
  private fireBtn!: HTMLButtonElement;
  private boostBtn!: HTMLButtonElement;
  private climbBtn!: HTMLButtonElement;
  private descendBtn!: HTMLButtonElement;
  private joystickBase!: HTMLElement;
  private joystickKnob!: HTMLElement;

  private hpFill!: HTMLElement;
  private hpVal!: HTMLElement;
  private powerFill!: HTMLElement;
  private heatFill!: HTMLElement;
  private heatRow!: HTMLElement;
  private enemyCountEl!: HTMLElement;
  private plateauBadgeEl!: HTMLElement;
  private lastPlateauLabel = '';

  private isSceneActive = false;
  private lastOverlayKey = '';

  // 入力状態（タッチスティック＋ボタン＋キーボード＋マウス統合）
  private pressedKeys = new Set<string>();
  private stickPointerId: number | null = null;
  private stickMoveFwd = 0;
  private stickMoveRight = 0;
  private firePointerId: number | null = null;
  private fireLastX = 0;
  private fireLastY = 0;
  private touchFiring = false;
  private touchBoosting = false;
  private touchClimb = false;
  private touchDescend = false;
  private mouseFiring = false;
  private mouseBoosting = false;
  private aimAssist = true;
  private isPointerLocked = false;
  private lastSoundMuted = false;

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

        <div class="battle-osd minimal">
          <div class="battle-osd-top">
            <div class="hud-top-left">
              <button type="button" class="hud-icon-btn" data-role="pause-btn" aria-label="メニュー">⏸</button>
              <span class="hud-enemy-chip" data-role="enemy-count">残 2</span>
              <span class="hud-plateau-pill hidden" data-role="plateau-badge">🏙 PLATEAU</span>
            </div>
            <button type="button" class="hud-icon-btn" data-role="cam-mode-btn">FPV</button>
          </div>

          <div class="hud-slim-bars" aria-label="機体状態">
            <div class="slim-bar-row">
              <span class="slim-bar-tag">HP</span>
              <div class="slim-track"><div class="slim-fill hp" data-role="hp-fill"></div></div>
              <span class="slim-bar-num" data-role="hp-val">320</span>
            </div>
            <div class="slim-bar-row">
              <span class="slim-bar-tag">EN</span>
              <div class="slim-track"><div class="slim-fill power" data-role="power-fill"></div></div>
            </div>
            <div class="slim-bar-row" data-role="heat-row">
              <span class="slim-bar-tag">HT</span>
              <div class="slim-track"><div class="slim-fill heat" data-role="heat-fill"></div></div>
            </div>
          </div>

          <div class="battle-controls-bottom minimal">
            <div class="left-flight-cluster">
              <div class="joystick-wrap" aria-label="移動スティック">
                <div class="joystick-base minimal" data-role="joystick-base">
                  <div class="joystick-knob" data-role="joystick-knob"></div>
                </div>
              </div>
              <div class="alt-stack" aria-label="高度操作">
                <button type="button" class="alt-btn" data-role="climb-btn" aria-label="上昇">▲</button>
                <button type="button" class="alt-btn" data-role="descend-btn" aria-label="降下">▼</button>
              </div>
            </div>

            <div class="action-cluster-minimal" aria-label="操縦ボタン">
              <button type="button" class="round-od-btn" data-role="overdrive-btn" disabled>
                <span class="round-od-fill" data-role="od-fill"></span>
                <span class="round-od-label" data-role="od-label">0%</span>
              </button>
              <button type="button" class="round-boost-btn" data-role="boost-btn">BOOST</button>
              <button type="button" class="round-fire-btn" data-role="fire-btn">FIRE</button>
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
      (deltaYawRad, deltaPitchRad) => this.callbacks.onAddAimDelta(deltaYawRad, deltaPitchRad),
    );

    this.overlayEl = q<HTMLElement>('arena-overlay');
    this.camModeBtn = q<HTMLButtonElement>('cam-mode-btn');
    this.pauseBtn = q<HTMLButtonElement>('pause-btn');
    this.odBtn = q<HTMLButtonElement>('overdrive-btn');
    this.odFill = q<HTMLElement>('od-fill');
    this.odLabel = q<HTMLElement>('od-label');
    this.fireBtn = q<HTMLButtonElement>('fire-btn');
    this.boostBtn = q<HTMLButtonElement>('boost-btn');
    this.climbBtn = q<HTMLButtonElement>('climb-btn');
    this.descendBtn = q<HTMLButtonElement>('descend-btn');
    this.joystickBase = q<HTMLElement>('joystick-base');
    this.joystickKnob = q<HTMLElement>('joystick-knob');

    this.hpFill = q<HTMLElement>('hp-fill');
    this.hpVal = q<HTMLElement>('hp-val');
    this.powerFill = q<HTMLElement>('power-fill');
    this.heatFill = q<HTMLElement>('heat-fill');
    this.heatRow = q<HTMLElement>('heat-row');
    this.enemyCountEl = q<HTMLElement>('enemy-count');
    this.plateauBadgeEl = q<HTMLElement>('plateau-badge');
  }

  private bindControls(): void {
    this.pauseBtn.addEventListener('click', () => {
      this.releasePointerLock();
      this.callbacks.onTogglePause();
    });

    this.odBtn.addEventListener('click', () => this.callbacks.onActivateOverdrive());

    this.camModeBtn.addEventListener('click', () => {
      const mode = this.renderer3d.toggleCameraMode();
      this.camModeBtn.textContent = CAMERA_MODE_LABEL[mode];
      this.pushInputState();
    });

    // 1. バーチャル移動スティック
    const updateStickFromEvent = (ev: PointerEvent) => {
      const rect = this.joystickBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.max(22, rect.width * 0.38);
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

    // 2. FIRE ボタン（長押し連射＋指ドラッグ3D照準）
    this.fireBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.firePointerId = ev.pointerId;
      this.fireLastX = ev.clientX;
      this.fireLastY = ev.clientY;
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
      const dy = ev.clientY - this.fireLastY;
      this.fireLastX = ev.clientX;
      this.fireLastY = ev.clientY;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.callbacks.onAddAimDelta(dx * 0.0056, -dy * 0.0042);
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

    // 3. BOOST ボタン
    let boostPid: number | null = null;
    this.boostBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      boostPid = ev.pointerId;
      this.touchBoosting = true;
      this.boostBtn.classList.add('active');
      try {
        this.boostBtn.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      this.pushInputState();
    });
    const endBoost = (ev: PointerEvent) => {
      if (ev.pointerId !== boostPid) return;
      boostPid = null;
      this.touchBoosting = false;
      this.boostBtn.classList.remove('active');
      this.pushInputState();
    };
    this.boostBtn.addEventListener('pointerup', endBoost);
    this.boostBtn.addEventListener('pointercancel', endBoost);

    // 3.5. 高度操作ボタン（▲上昇 / ▼降下）
    let climbPid: number | null = null;
    this.climbBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      climbPid = ev.pointerId;
      this.touchClimb = true;
      this.climbBtn.classList.add('active');
      try {
        this.climbBtn.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      this.pushInputState();
    });
    const endClimb = (ev: PointerEvent) => {
      if (ev.pointerId !== climbPid) return;
      climbPid = null;
      this.touchClimb = false;
      this.climbBtn.classList.remove('active');
      this.pushInputState();
    };
    this.climbBtn.addEventListener('pointerup', endClimb);
    this.climbBtn.addEventListener('pointercancel', endClimb);

    let descendPid: number | null = null;
    this.descendBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      descendPid = ev.pointerId;
      this.touchDescend = true;
      this.descendBtn.classList.add('active');
      try {
        this.descendBtn.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      this.pushInputState();
    });
    const endDescend = (ev: PointerEvent) => {
      if (ev.pointerId !== descendPid) return;
      descendPid = null;
      this.touchDescend = false;
      this.descendBtn.classList.remove('active');
      this.pushInputState();
    };
    this.descendBtn.addEventListener('pointerup', endDescend);
    this.descendBtn.addEventListener('pointercancel', endDescend);

    // 4. PC キーボード＆Pointer Lock マウス操作
    window.addEventListener('keydown', (ev) => {
      if (!this.isSceneActive) return;
      const code = ev.code;
      if (
        code === 'Space' ||
        code === 'Tab' ||
        code === 'PageUp' ||
        code === 'PageDown' ||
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
      if (!this.isPointerLocked) {
        this.mouseFiring = false;
        this.mouseBoosting = false;
        this.pushInputState();
      }
    });

    window.addEventListener('mousemove', (ev) => {
      if (!this.isSceneActive || !this.isPointerLocked) return;
      this.callbacks.onAddAimDelta(ev.movementX * 0.0036, -ev.movementY * 0.0032);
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
    this.touchClimb = false;
    this.touchDescend = false;
    this.mouseFiring = false;
    this.mouseBoosting = false;
    this.joystickKnob.style.transform = 'translate(0px, 0px)';
    this.joystickBase.classList.remove('active');
    this.fireBtn.classList.remove('firing');
    this.boostBtn.classList.remove('active');
    this.climbBtn.classList.remove('active');
    this.descendBtn.classList.remove('active');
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
    const keyFwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const keyRight = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const keyUp =
      (k.has('KeyE') || k.has('PageUp') ? 1 : 0) -
      (k.has('KeyQ') || k.has('PageDown') ? 1 : 0);
    const keyTurn =
      (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    const keyPitch =
      (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);

    const touchUp = (this.touchClimb ? 1 : 0) - (this.touchDescend ? 1 : 0);
    const moveForward = Math.max(-1, Math.min(1, this.stickMoveFwd + keyFwd));
    const moveRight = Math.max(-1, Math.min(1, this.stickMoveRight + keyRight));
    const moveUp = Math.max(-1, Math.min(1, touchUp + keyUp));
    const firing = this.touchFiring || this.mouseFiring || k.has('Space');
    const boosting =
      this.touchBoosting ||
      this.mouseBoosting ||
      k.has('ShiftLeft') ||
      k.has('ShiftRight');
    const cooling = k.has('KeyC');

    this.callbacks.onSyncInput({
      moveForward,
      moveRight,
      moveUp,
      worldRelativeMove: this.renderer3d.getCameraMode() === 'overview',
      turnRate: keyTurn,
      turnDeltaRad: 0,
      pitchRate: keyPitch,
      pitchDeltaRad: 0,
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

  public update(state: BattleState, paused: boolean, soundMuted: boolean): void {
    this.lastSoundMuted = soundMuted;
    if (state.phase !== 'running' && this.isPointerLocked) {
      this.releasePointerLock();
    }

    this.renderer3d.render(state);

    const t = extractTelemetry(state);

    const hpPct = Math.max(0, Math.min(100, (t.playerHp / t.playerMaxHp) * 100));
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpVal.textContent = `${Math.ceil(t.playerHp)}`;

    const powerPct = Math.max(
      0,
      Math.min(100, (t.playerPower / Math.max(1, t.playerMaxPower)) * 100),
    );
    this.powerFill.style.width = `${powerPct.toFixed(1)}%`;

    const heatPct = Math.max(
      0,
      Math.min(100, (t.playerHeat / Math.max(1, t.playerHeatCapacity)) * 100),
    );
    this.heatFill.style.width = `${heatPct.toFixed(1)}%`;
    this.heatRow.classList.toggle('overheat', t.playerOverheated);

    // オーバードライブ丸ボタン更新
    if (t.overdriveActive) {
      const remPct = Math.max(
        0,
        Math.min(100, (t.overdriveRemaining / state.overdriveDuration) * 100),
      );
      this.odFill.style.height = `${remPct.toFixed(1)}%`;
      this.odLabel.textContent = `${t.overdriveRemaining.toFixed(1)}s`;
      this.odBtn.disabled = true;
      this.odBtn.classList.remove('ready');
      this.odBtn.classList.add('active');
    } else {
      const gPct = Math.max(0, Math.min(100, t.overdriveGauge));
      const ready = gPct >= 100 && state.phase === 'running';
      this.odFill.style.height = `${gPct.toFixed(1)}%`;
      this.odLabel.textContent = ready ? '⚡OD' : `${Math.floor(gPct)}%`;
      this.odBtn.disabled = !ready;
      this.odBtn.classList.toggle('ready', ready);
      this.odBtn.classList.remove('active');
    }

    const altM = Math.max(0, Math.round(t.playerAltitudeM));
    this.enemyCountEl.textContent = t.isEndless
      ? `W${t.wave} 残${t.enemiesRemaining} ・ ${altM}m`
      : `残 ${t.enemiesRemaining} ・ ${altM}m`;

    const plateauLabel = this.renderer3d.getPlateauStatusLabel();
    if (plateauLabel) {
      if (plateauLabel !== this.lastPlateauLabel) {
        this.lastPlateauLabel = plateauLabel;
        this.plateauBadgeEl.textContent = `🏙 ${plateauLabel}`;
      }
      this.plateauBadgeEl.classList.remove('hidden');
    } else if (this.lastPlateauLabel !== '') {
      this.lastPlateauLabel = '';
      this.plateauBadgeEl.classList.add('hidden');
    }

    this.pauseBtn.textContent = paused ? '▶' : '⏸';
    this.pauseBtn.disabled = state.phase !== 'running';

    const resultTokens = state.result?.earnedTokens ?? -1;
    const overlayKey = `${state.phase}|${paused ? 1 : 0}|${soundMuted ? 1 : 0}|${this.aimAssist ? 1 : 0}|${state.mission.id}|${resultTokens}`;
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
          <div class="overlay-kicker">PAUSED</div>
          <h2 class="overlay-title">${escapeHtml(state.mission.title)}</h2>
          <div class="pause-settings-row">
            <button type="button" class="secondary-btn" data-action="toggle-mute">${this.lastSoundMuted ? '🔇 音OFF' : '🔊 音ON'}</button>
            <button type="button" class="secondary-btn" data-action="toggle-assist">照準補助: ${this.aimAssist ? 'ON' : 'OFF'}</button>
            <button type="button" class="secondary-btn" data-action="mouse-fps">🖱 FPS照準</button>
          </div>
          <p class="mission-desc">PC操作: WASD移動 / E上昇・Q降下 / ドラッグorマウス3D照準 / 矢印キー照準 / Space射撃 / Shiftブースト / C冷却 / Fオーバードライブ / Tabロック / V視点</p>
          <div class="overlay-actions three">
            <button type="button" class="primary-btn" data-action="resume">戦闘再開</button>
            <button type="button" class="secondary-btn" data-action="retry">再出撃</button>
            <button type="button" class="secondary-btn" data-action="home">ホーム</button>
          </div>
        </div>
      `;
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="toggle-mute"]')
        ?.addEventListener('click', () => this.callbacks.onToggleMute());
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="toggle-assist"]')
        ?.addEventListener('click', () => {
          this.aimAssist = !this.aimAssist;
          this.pushInputState();
          this.lastOverlayKey = '';
        });
      this.overlayEl
        .querySelector<HTMLButtonElement>('[data-action="mouse-fps"]')
        ?.addEventListener('click', () => {
          this.callbacks.onTogglePause();
          this.renderer3d.getCanvasElement().requestPointerLock?.();
        });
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
