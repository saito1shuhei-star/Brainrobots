import * as THREE from 'three';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../data/missions';
import {
  buildDroneModel3D,
  disposeObject3D,
  updateDroneRigVisuals,
  type DroneMeshRig,
} from './droneMesh3d';
import { getEffectiveSpreadRad, type DryFireSim } from './physics';
import { clamp } from './stats';
import type { BattleState, DroneEntity, Loadout, MissionDef } from './types';

export const WORLD_SCALE = 0.1;

export type CameraMode = 'overview' | 'follow';

export function computeOverviewCameraDistance(
  aspect: number,
  polarRad: number,
  fovDeg: number,
): number {
  const halfW = ARENA_WIDTH * WORLD_SCALE * 0.5 + 2.2;
  const halfD = ARENA_HEIGHT * WORLD_SCALE * 0.5 + 2.0;
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const tanHalfH = tanHalfV * Math.max(0.4, aspect);
  const cosP = Math.cos(polarRad);
  const sinP = Math.sin(polarRad);
  const distV = halfD * (sinP / tanHalfV + cosP) * 0.96;
  const distH = (halfW / tanHalfH + halfD * cosP) * 0.96;
  return clamp(Math.max(distV, distH), 56, 145);
}

export function computePreviewCameraDistance(
  aspect: number,
  fovDeg: number,
): number {
  const fitRadius = 3.35;
  const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const tanHalfH = tanHalfV * Math.max(0.4, aspect);
  return clamp(Math.max(fitRadius / tanHalfV, fitRadius / tanHalfH) * 0.88, 6.6, 15.5);
}

export function computeDryFireCameraScale(aspect: number): number {
  return clamp(Math.max(1.0, 1.35 / Math.max(0.65, aspect)), 1.0, 1.65);
}

export function arenaToWorld(ax: number, ay: number): { x: number; z: number } {
  return {
    x: (ax - ARENA_WIDTH * 0.5) * WORLD_SCALE,
    z: (ay - ARENA_HEIGHT * 0.5) * WORLD_SCALE,
  };
}

export function worldToArena(wx: number, wz: number): { x: number; y: number } {
  return {
    x: wx / WORLD_SCALE + ARENA_WIDTH * 0.5,
    y: wz / WORLD_SCALE + ARENA_HEIGHT * 0.5,
  };
}

function createSafeWebGLRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    return renderer;
  } catch {
    return null;
  }
}

function syncWebGLSize(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (renderer.getPixelRatio() !== dpr) {
    renderer.setPixelRatio(dpr);
  }
  const targetW = Math.floor(width * dpr);
  const targetH = Math.floor(height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  return { width, height };
}

function sync2dOverlayCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.floor(width * dpr);
  const targetH = Math.floor(height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function addStandardLights(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 1.15);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xf8fafc, 1.45);
  key.position.set(22, 46, 26);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
  rim.position.set(-24, 18, -32);
  scene.add(rim);
}

// ============================================================
// 1. 戦闘アリーナ用 3D レンダラー + 投影 2D HUD
// ============================================================
export class BattleRenderer3D {
  private webglCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private onTapEnemy: (arenaX: number, arenaY: number) => void;

  private renderer: THREE.WebGLRenderer | null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private coversGroup = new THREE.Group();
  private lastMissionId = '';

  private droneRigs = new Map<string, { rig: DroneMeshRig; loadoutKey: string }>();
  private targetLockRing: THREE.Mesh;

  private bulletPool: THREE.Mesh[] = [];
  private bulletGeo: THREE.BoxGeometry;
  private particlePool: THREE.Mesh[] = [];
  private particleGeo: THREE.BoxGeometry;

  private cameraMode: CameraMode = 'overview';
  private camAzimuth = 0.0;
  private camPolar = 0.78;
  private camZoom = 1.0;
  private focusTarget = new THREE.Vector3(0, 0.8, 1.0);

  private activePointers = new Map<number, { x: number; y: number }>();
  private dragStartPos: { x: number; y: number } | null = null;
  private dragMoved = false;
  private prevPinchDist = 0;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.4);
  private projVec = new THREE.Vector3();

  constructor(
    webglCanvas: HTMLCanvasElement,
    hudCanvas: HTMLCanvasElement,
    onTapEnemy: (arenaX: number, arenaY: number) => void,
  ) {
    this.webglCanvas = webglCanvas;
    this.hudCanvas = hudCanvas;
    this.onTapEnemy = onTapEnemy;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b10);
    this.scene.fog = new THREE.FogExp2(0x070b10, 0.0042);

    this.camera = new THREE.PerspectiveCamera(44, 1, 0.5, 240);
    this.renderer = createSafeWebGLRenderer(webglCanvas);

    addStandardLights(this.scene);
    this.buildArenaEnvironment();
    this.scene.add(this.coversGroup);

    // ターゲットロックリング
    const lockGeo = new THREE.RingGeometry(2.15, 2.58, 24);
    lockGeo.rotateX(-Math.PI / 2);
    const lockMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.targetLockRing = new THREE.Mesh(lockGeo, lockMat);
    this.targetLockRing.position.y = 0.12;
    this.targetLockRing.visible = false;
    this.scene.add(this.targetLockRing);

    // 共有プールジオメトリ
    this.bulletGeo = new THREE.BoxGeometry(0.95, 0.18, 0.18);
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);

    this.bindTouchControls();
  }

  private buildArenaEnvironment(): void {
    const w = ARENA_WIDTH * WORLD_SCALE;
    const h = ARENA_HEIGHT * WORLD_SCALE;

    const floorGeo = new THREE.PlaneGeometry(w, h);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0c141e,
      roughness: 0.88,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    this.scene.add(floor);

    const grid = new THREE.GridHelper(Math.max(w, h), 15, 0x1f4059, 0x122232);
    grid.position.y = 0.02;
    grid.scale.set(w / Math.max(w, h), 1, h / Math.max(w, h));
    this.scene.add(grid);

    // 外周バリア壁
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x162231,
      roughness: 0.7,
      metalness: 0.4,
    });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x1e3a52 });

    const wallSpecs: [number, number, number, number][] = [
      [0, -h * 0.5 - 0.5, w + 2, 1],
      [0, h * 0.5 + 0.5, w + 2, 1],
      [-w * 0.5 - 0.5, 0, 1, h],
      [w * 0.5 + 0.5, 0, 1, h],
    ];
    for (const [wx, wz, bw, bd] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.9, bd), wallMat);
      wall.position.set(wx, 0.95, wz);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.12, bd), trimMat);
      trim.position.set(wx, 1.92, wz);
      this.scene.add(wall, trim);
    }

    // 4隅ビーコン柱
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 1.1), wallMat);
        post.position.set(sx * (w * 0.5 + 0.4), 1.6, sz * (h * 0.5 + 0.4));
        const light = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.6), beaconMat);
        light.position.set(sx * (w * 0.5 + 0.4), 3.35, sz * (h * 0.5 + 0.4));
        this.scene.add(post, light);
      }
    }
  }

  private syncCovers(mission: MissionDef): void {
    if (this.lastMissionId === mission.id) return;
    this.lastMissionId = mission.id;

    while (this.coversGroup.children.length > 0) {
      const child = this.coversGroup.children[0];
      this.coversGroup.remove(child);
      disposeObject3D(child);
    }

    const blockMat = new THREE.MeshStandardMaterial({
      color: 0x1b2838,
      roughness: 0.68,
      metalness: 0.35,
      flatShading: true,
    });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });

    for (const c of mission.covers) {
      const bw = c.w * WORLD_SCALE;
      const bd = c.h * WORLD_SCALE;
      const bh = 3.4;
      const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);

      const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), blockMat);
      block.position.set(center.x, bh * 0.5, center.z);
      this.coversGroup.add(block);

      const topStripe = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.1, 0.16, bd + 0.1),
        stripeMat,
      );
      topStripe.position.set(center.x, bh + 0.05, center.z);
      this.coversGroup.add(topStripe);
    }
  }

  private syncDrones(state: BattleState): void {
    const activeIds = new Set<string>();
    const player = state.drones.find((d) => d.team === 'player');
    const playerTargetId = player?.targetId ?? null;
    let lockedEnemy: DroneEntity | null = null;

    for (const drone of state.drones) {
      activeIds.add(drone.id);
      const key = `${drone.loadout.frameId}|${drone.loadout.propulsionId}|${drone.loadout.weaponId}|${drone.loadout.thermalId}|${drone.team}`;
      let entry = this.droneRigs.get(drone.id);

      if (!entry || entry.loadoutKey !== key) {
        if (entry) {
          this.scene.remove(entry.rig.root);
          disposeObject3D(entry.rig.root);
        }
        const rig = buildDroneModel3D(drone.loadout, drone.team, {
          includeAimCone: drone.team === 'player',
        });
        this.scene.add(rig.root);
        entry = { rig, loadoutKey: key };
        this.droneRigs.set(drone.id, entry);
      }

      const wPos = arenaToWorld(drone.x, drone.y);
      const isPlayer = drone.team === 'player';
      const playerMode = isPlayer ? state.orders.powerMode : 'normal';
      updateDroneRigVisuals(entry.rig, {
        worldX: wPos.x,
        worldZ: wPos.z,
        angle: drone.angle,
        pitch: drone.pitch,
        roll: drone.roll,
        recoilAnim: drone.recoilAnim,
        muzzleFlash: drone.muzzleFlash,
        hitFlash: drone.hitFlash,
        thrustIntensity: drone.thrustIntensity,
        rcsLeftPulse: drone.rcsLeftPulse,
        rcsRightPulse: drone.rcsRightPulse,
        stability: drone.stability,
        heatRatio: drone.heat / Math.max(1, drone.stats.heatCapacity),
        overheated: drone.overheated,
        overdrive: playerMode === 'overdrive',
        cooling: playerMode === 'cooling',
        spreadRad: getEffectiveSpreadRad(drone),
        elapsed: state.elapsed,
        alive: drone.alive,
      });

      if (drone.alive && drone.team === 'enemy' && drone.id === playerTargetId) {
        lockedEnemy = drone;
      }
    }

    // 退出した機体の掃除
    for (const [id, entry] of this.droneRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.rig.root);
        disposeObject3D(entry.rig.root);
        this.droneRigs.delete(id);
      }
    }

    if (lockedEnemy) {
      const lp = arenaToWorld(lockedEnemy.x, lockedEnemy.y);
      this.targetLockRing.visible = true;
      this.targetLockRing.position.set(lp.x, 0.14, lp.z);
      this.targetLockRing.rotation.z = state.elapsed * 2.4;
      const pulse = 1 + Math.sin(state.elapsed * 6) * 0.08;
      this.targetLockRing.scale.setScalar(pulse);
    } else {
      this.targetLockRing.visible = false;
    }
  }

  private ensureBulletMesh(index: number): THREE.Mesh {
    while (this.bulletPool.length <= index) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const mesh = new THREE.Mesh(this.bulletGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bulletPool.push(mesh);
    }
    return this.bulletPool[index];
  }

  private ensureParticleMesh(index: number): THREE.Mesh {
    while (this.particlePool.length <= index) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push(mesh);
    }
    return this.particlePool[index];
  }

  private syncProjectilesAndParticles(state: BattleState): void {
    const projs = state.projectiles;
    for (let i = 0; i < projs.length; i++) {
      const p = projs[i];
      const mesh = this.ensureBulletMesh(i);
      const wp = arenaToWorld(p.x, p.y);
      mesh.visible = true;
      mesh.position.set(wp.x, 1.55, wp.z);
      mesh.rotation.y = -Math.atan2(p.vy, p.vx);
      if (p.kind === 'laser') {
        mesh.scale.set(4.8, 0.55, 0.55);
      } else if (p.kind === 'missile') {
        mesh.scale.set(1.5, 1.35, 1.35);
      } else {
        const s = p.radius > 3 ? 1.55 : 1.0;
        mesh.scale.set(s * 1.2, s, s);
      }
      (mesh.material as THREE.MeshBasicMaterial).color.set(p.color);
    }
    for (let i = projs.length; i < this.bulletPool.length; i++) {
      this.bulletPool[i].visible = false;
    }

    const parts = state.particles;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const mesh = this.ensureParticleMesh(i);
      const wp = arenaToWorld(p.x, p.y);
      const lifeRatio = clamp(p.life / Math.max(0.01, p.maxLife), 0, 1);
      mesh.visible = true;
      mesh.position.set(wp.x, 1.45 + (1 - lifeRatio) * 1.1, wp.z);
      const sz = (p.size * 0.28 + (p.kind === 'smoke' ? (1 - lifeRatio) * 1.1 : 0));
      mesh.scale.setScalar(Math.max(0.15, sz));
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(p.color);
      mat.opacity = lifeRatio * 0.85;
    }
    for (let i = parts.length; i < this.particlePool.length; i++) {
      this.particlePool[i].visible = false;
    }
  }

  private updateCamera(state: BattleState): void {
    const player = state.drones.find((d) => d.team === 'player');
    let desiredTargetX = 0;
    let desiredTargetZ = 1.0;
    let baseDist = computeOverviewCameraDistance(
      this.camera.aspect,
      this.camPolar,
      this.camera.fov,
    );

    if (this.cameraMode === 'follow' && player && player.alive) {
      const wp = arenaToWorld(player.x, player.y);
      desiredTargetX = wp.x * 0.85;
      desiredTargetZ = wp.z * 0.85 - 2.0;
      baseDist = clamp(
        33 / Math.min(1, Math.max(0.72, this.camera.aspect * 0.82)),
        31,
        44,
      );
    }

    this.focusTarget.x += (desiredTargetX - this.focusTarget.x) * 0.12;
    this.focusTarget.z += (desiredTargetZ - this.focusTarget.z) * 0.12;
    this.focusTarget.y = 1.1;

    const dist = baseDist / this.camZoom;
    const horiz = Math.cos(this.camPolar) * dist;
    const camY = Math.sin(this.camPolar) * dist;
    const camX = this.focusTarget.x + Math.sin(this.camAzimuth) * horiz;
    const camZ = this.focusTarget.z + Math.cos(this.camAzimuth) * horiz;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.focusTarget);
  }

  private renderHudOverlay(
    state: BattleState,
    width: number,
    height: number,
  ): void {
    const ctx = sync2dOverlayCanvas(this.hudCanvas, width, height);
    if (!ctx) return;

    if (!this.renderer) {
      ctx.fillStyle = '#090e14';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WebGL 3D初期化不可のため簡易表示中', width * 0.5, height * 0.5);
      return;
    }

    for (const drone of state.drones) {
      if (!drone.alive) continue;
      const wp = arenaToWorld(drone.x, drone.y);
      this.projVec.set(wp.x, 3.4, wp.z);
      this.projVec.project(this.camera);
      if (this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const barW = 36;
      const bx = sx - barW * 0.5;
      const by = sy - 8;

      ctx.fillStyle = drone.team === 'player' ? '#67e8f9' : '#fca5a5';
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(drone.callsign, sx, by - 4);

      const hpRatio = clamp(drone.hp / drone.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(10, 16, 23, 0.85)';
      ctx.fillRect(bx, by, barW, 4);
      ctx.fillStyle = drone.team === 'player' ? '#34d399' : '#fb7185';
      ctx.fillRect(bx, by, barW * hpRatio, 4);

      const stabRatio = clamp(drone.stability / 100, 0, 1);
      ctx.fillStyle = 'rgba(10, 16, 23, 0.85)';
      ctx.fillRect(bx, by + 5, barW, 2.5);
      ctx.fillStyle =
        drone.stability >= 70
          ? '#22d3ee'
          : drone.stability >= 45
            ? '#f59e0b'
            : '#ef4444';
      ctx.fillRect(bx, by + 5, barW * stabRatio, 2.5);
    }

    for (const c of state.callouts) {
      const wp = arenaToWorld(c.x, c.y);
      const lift = (1 - c.life / c.maxLife) * 2.4;
      this.projVec.set(wp.x, 4.1 + lift, wp.z);
      this.projVec.project(this.camera);
      if (this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (c.life / c.maxLife) * 1.3);
      ctx.fillStyle = c.color;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.text, sx, sy);
      ctx.restore();
    }
  }

  private bindTouchControls(): void {
    this.webglCanvas.addEventListener('pointerdown', (ev) => {
      this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.activePointers.size === 1) {
        this.dragStartPos = { x: ev.clientX, y: ev.clientY };
        this.dragMoved = false;
      } else if (this.activePointers.size === 2) {
        this.dragMoved = true;
        this.prevPinchDist = this.computePinchDistance();
      }
      try {
        this.webglCanvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore if unsupported
      }
    });

    this.webglCanvas.addEventListener('pointermove', (ev) => {
      const prev = this.activePointers.get(ev.pointerId);
      if (!prev) return;
      const next = { x: ev.clientX, y: ev.clientY };
      this.activePointers.set(ev.pointerId, next);

      if (this.activePointers.size === 1) {
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        if (
          this.dragStartPos &&
          Math.hypot(next.x - this.dragStartPos.x, next.y - this.dragStartPos.y) > 10
        ) {
          this.dragMoved = true;
        }
        if (this.dragMoved) {
          this.camAzimuth = clamp(this.camAzimuth - dx * 0.007, -0.85, 0.85);
          this.camPolar = clamp(this.camPolar + dy * 0.006, 0.46, 1.15);
        }
      } else if (this.activePointers.size === 2) {
        const dist = this.computePinchDistance();
        if (this.prevPinchDist > 4 && dist > 4) {
          const ratio = dist / this.prevPinchDist;
          this.camZoom = clamp(this.camZoom * ratio, 0.68, 1.32);
        }
        this.prevPinchDist = dist;
      }
    });

    const onPointerEnd = (ev: PointerEvent) => {
      const wasSingleTap =
        this.activePointers.size === 1 && !this.dragMoved;
      this.activePointers.delete(ev.pointerId);
      if (this.activePointers.size < 2) {
        this.prevPinchDist = 0;
      }
      if (wasSingleTap) {
        this.handleTapRaycast(ev.clientX, ev.clientY);
      }
    };

    this.webglCanvas.addEventListener('pointerup', onPointerEnd);
    this.webglCanvas.addEventListener('pointercancel', onPointerEnd);

    this.webglCanvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY > 0 ? 0.92 : 1.08;
        this.camZoom = clamp(this.camZoom * factor, 0.68, 1.32);
      },
      { passive: false },
    );
  }

  private computePinchDistance(): number {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private handleTapRaycast(clientX: number, clientY: number): void {
    const rect = this.webglCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const enemyRoots: THREE.Object3D[] = [];
    for (const [id, entry] of this.droneRigs.entries()) {
      if (id !== 'player' && entry.rig.root.visible) {
        enemyRoots.push(entry.rig.root);
      }
    }
    const hits = this.raycaster.intersectObjects(enemyRoots, true);
    if (hits.length > 0) {
      const pt = hits[0].point;
      const arenaPt = worldToArena(pt.x, pt.z);
      this.onTapEnemy(arenaPt.x, arenaPt.y);
      return;
    }

    const hitPlane = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hitPlane)) {
      const arenaPt = worldToArena(hitPlane.x, hitPlane.z);
      this.onTapEnemy(arenaPt.x, arenaPt.y);
    }
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'overview' ? 'follow' : 'overview';
    return this.cameraMode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public resetCamera(): void {
    this.camAzimuth = 0.0;
    this.camPolar = 0.78;
    this.camZoom = 1.0;
  }

  public render(state: BattleState): void {
    this.syncCovers(state.mission);
    this.syncDrones(state);
    this.syncProjectilesAndParticles(state);

    if (this.renderer) {
      const { width, height } = syncWebGLSize(
        this.renderer,
        this.camera,
        this.webglCanvas,
      );
      this.updateCamera(state);
      this.renderer.render(this.scene, this.camera);
      this.renderHudOverlay(state, width, height);
    } else {
      const rect = this.hudCanvas.getBoundingClientRect();
      this.updateCamera(state);
      this.renderHudOverlay(
        state,
        Math.max(1, Math.floor(rect.width)),
        Math.max(1, Math.floor(rect.height)),
      );
    }
  }
}

// ============================================================
// 2. カスタム画面用 3D ターンテーブル
// ============================================================
export class CustomPreview3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private turntable = new THREE.Group();
  private rig: DroneMeshRig | null = null;
  private loadoutKey = '';

  private userAngle = -Math.PI / 5;
  private userPitch = 0.42;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1119);

    this.camera = new THREE.PerspectiveCamera(36, 1.8, 0.2, 80);
    this.renderer = createSafeWebGLRenderer(canvas);
    addStandardLights(this.scene);

    // 整備台プラットフォーム
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 3.2, 0.22, 24),
      new THREE.MeshStandardMaterial({
        color: 0x15202d,
        roughness: 0.7,
        metalness: 0.45,
      }),
    );
    pad.position.y = -0.11;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.75, 2.9, 28),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    const grid = new THREE.GridHelper(10, 10, 0x1e3a4f, 0x11202d);
    grid.position.y = -0.22;

    this.scene.add(pad, ring, grid, this.turntable);
    this.bindDrag();
  }

  private bindDrag(): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.dragging = true;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
      try {
        this.canvas.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.dragging) return;
      const dx = ev.clientX - this.lastX;
      const dy = ev.clientY - this.lastY;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
      this.userAngle += dx * 0.012;
      this.userPitch = clamp(this.userPitch + dy * 0.008, 0.18, 1.05);
    });
    const endDrag = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  public setLoadout(loadout: Loadout): void {
    const key = `${loadout.frameId}|${loadout.propulsionId}|${loadout.weaponId}|${loadout.thermalId}`;
    if (key === this.loadoutKey && this.rig) return;
    this.loadoutKey = key;

    if (this.rig) {
      this.turntable.remove(this.rig.root);
      disposeObject3D(this.rig.root);
    }
    this.rig = buildDroneModel3D(loadout, 'player', { includeAimCone: false });
    this.turntable.add(this.rig.root);
  }

  public tick(dt: number, loadout: Loadout): void {
    this.setLoadout(loadout);
    this.elapsed += dt;
    if (!this.dragging) {
      this.userAngle += dt * 0.48;
    }

    if (this.rig) {
      updateDroneRigVisuals(this.rig, {
        worldX: 0,
        worldZ: 0,
        angle: 0,
        pitch: 0,
        roll: 0,
        recoilAnim: 0,
        muzzleFlash: 0,
        hitFlash: 0,
        thrustIntensity: 0.45,
        rcsLeftPulse: 0,
        rcsRightPulse: 0,
        stability: 100,
        heatRatio: 0.1,
        overheated: false,
        overdrive: false,
        cooling: false,
        spreadRad: 0.04,
        elapsed: this.elapsed,
        alive: true,
      });
    }

    if (this.renderer) {
      syncWebGLSize(this.renderer, this.camera, this.canvas);
    }

    const dist = computePreviewCameraDistance(this.camera.aspect, this.camera.fov);
    const horiz = Math.cos(this.userPitch) * dist;
    this.camera.position.set(
      Math.cos(this.userAngle) * horiz,
      1.35 + Math.sin(this.userPitch) * dist,
      Math.sin(this.userAngle) * horiz,
    );
    this.camera.lookAt(0, 1.35, 0);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

// ============================================================
// 3. 姿勢制御タブ用 3D 試射ベンチ
// ============================================================
export class DryFireBench3D {
  private webglCanvas: HTMLCanvasElement;
  private graphCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private rig: DroneMeshRig | null = null;
  private loadoutKey = '';
  private elapsed = 0;

  constructor(webglCanvas: HTMLCanvasElement, graphCanvas: HTMLCanvasElement) {
    this.webglCanvas = webglCanvas;
    this.graphCanvas = graphCanvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1119);
    this.camera = new THREE.PerspectiveCamera(38, 1.5, 0.2, 80);
    this.renderer = createSafeWebGLRenderer(webglCanvas);
    addStandardLights(this.scene);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: 0x0e1722, roughness: 0.85 }),
    );
    floor.rotation.x = -Math.PI / 2;
    const grid = new THREE.GridHelper(14, 14, 0x1e3a4f, 0x11202d);
    grid.position.y = 0.02;
    this.scene.add(floor, grid);

    this.camera.position.set(2.4, 4.4, 5.8);
    this.camera.lookAt(1.2, 1.35, 0);
  }

  public setLoadout(loadout: Loadout): void {
    const key = `${loadout.frameId}|${loadout.propulsionId}|${loadout.weaponId}|${loadout.thermalId}`;
    if (key === this.loadoutKey && this.rig) return;
    this.loadoutKey = key;

    if (this.rig) {
      this.scene.remove(this.rig.root);
      disposeObject3D(this.rig.root);
    }
    this.rig = buildDroneModel3D(loadout, 'player', { includeAimCone: true });
    this.scene.add(this.rig.root);
  }

  public render(sim: DryFireSim, dt: number): void {
    this.setLoadout(sim.loadout);
    this.elapsed += dt;

    const instability = clamp(1 - sim.stability / 100, 0, 1);
    const spreadRad = 0.03 + Math.pow(instability, 1.35) * 0.3 + Math.min(0.18, Math.abs(sim.omega) * 0.065);

    if (this.rig) {
      updateDroneRigVisuals(this.rig, {
        worldX: -0.6,
        worldZ: 0,
        angle: sim.angle,
        pitch: sim.pitch,
        roll: sim.roll,
        recoilAnim: sim.recoilAnim,
        muzzleFlash: sim.muzzleFlash,
        hitFlash: 0,
        thrustIntensity: 0.32,
        rcsLeftPulse: sim.omega > 0.15 ? 0.85 : 0,
        rcsRightPulse: sim.omega < -0.15 ? 0.85 : 0,
        stability: sim.stability,
        heatRatio: 0.15,
        overheated: false,
        overdrive: false,
        cooling: false,
        spreadRad,
        elapsed: this.elapsed,
        alive: true,
      });
    }

    if (this.renderer) {
      syncWebGLSize(this.renderer, this.camera, this.webglCanvas);
    }

    const scale = computeDryFireCameraScale(this.camera.aspect);
    this.camera.position.set(1.1 + 1.3 * scale, 1.25 + 3.15 * scale, 5.8 * scale);
    this.camera.lookAt(1.1, 1.25, 0);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }

    this.renderGraphOverlay(sim);
  }

  private renderGraphOverlay(sim: DryFireSim): void {
    const rect = this.graphCanvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const ctx = sync2dOverlayCanvas(this.graphCanvas, width, height);
    if (!ctx) return;

    ctx.fillStyle = 'rgba(13, 21, 31, 0.86)';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#233244';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

    const line70Y = height * (1 - 0.7);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.4)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, line70Y);
    ctx.lineTo(width, line70Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = sim.stability >= 70 ? '#22d3ee' : '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const len = sim.history.length;
    for (let i = 0; i < len; i++) {
      const px = (i / Math.max(1, len - 1)) * width;
      const py = height * (1 - sim.history[i] / 100);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`安定度 ${Math.round(sim.stability)}%`, 6, 13);
  }
}
