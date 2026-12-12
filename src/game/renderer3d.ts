import * as THREE from 'three';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../data/missions';
import {
  buildDroneModel3D,
  disposeObject3D,
  updateDroneRigVisuals,
  type DroneMeshRig,
} from './droneMesh3d';
import { getEffectiveSpreadRad, wrapAngle, type DryFireSim } from './physics';
import { clamp } from './stats';
import type { BattleState, DroneEntity, Loadout, MissionDef } from './types';

export const WORLD_SCALE = 0.1;

export type CameraMode = 'fpv' | 'follow' | 'overview';

export interface FpvCameraInput {
  playerX: number;
  playerY: number;
  angle: number;
  pitch: number;
  roll: number;
  recoilAnim: number;
  hitFlash: number;
  stability: number;
  controlSkillFactor: number;
  overdriveActive?: boolean;
  targetX?: number | null;
  targetY?: number | null;
  elapsed: number;
  lookYawOffset?: number;
  lookPitchOffset?: number;
}

export interface FpvSmoothState {
  yaw: number;
  pitch: number;
  roll: number;
  initialized: boolean;
}

export interface FpvCameraPose {
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  roll: number;
  gimbalFactor: number;
  euler: { x: number; y: number; z: number; order: 'YXZ' };
}

export interface ProjectedScreenPoint {
  sx: number;
  sy: number;
  inFront: boolean;
  onScreen: boolean;
  ndcX: number;
  ndcY: number;
  ndcZ: number;
}

interface ProjectedEnemyMarker {
  id: string;
  arenaX: number;
  arenaY: number;
  sx: number;
  sy: number;
  inFront: boolean;
  onScreen: boolean;
}

export function computeCameraFovForMode(
  mode: CameraMode,
  aspect: number,
  speedRatio = 0,
  overdriveActive = false,
): number {
  if (mode === 'fpv') {
    const base = clamp(64 + (1.6 - clamp(aspect, 0.7, 2.2)) * 6, 60, 74);
    const speedBoost = clamp(speedRatio, 0, 1) * 5.5 + (overdriveActive ? 3.5 : 0);
    return clamp(base + speedBoost, 60, 82);
  }
  if (mode === 'follow') {
    return 46;
  }
  return 44;
}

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

export function computeFpvCameraPose(
  input: FpvCameraInput,
  smooth: FpvSmoothState,
): FpvCameraPose {
  const skill = clamp(input.controlSkillFactor, 0, 1);
  // AI熟練度が高いほどジンバル安定化が強く働き、オーバードライブ時はほぼ完全ロック
  const baseGimbal = 1 - skill * 0.72;
  const gimbalFactor = input.overdriveActive ? baseGimbal * 0.18 : baseGimbal;
  const stabilityPenalty = input.overdriveActive
    ? 0
    : clamp(1 - input.stability / 100, 0, 1);

  let targetBiasYaw = 0;
  if (
    typeof input.targetX === 'number' &&
    typeof input.targetY === 'number' &&
    Number.isFinite(input.targetX) &&
    Number.isFinite(input.targetY)
  ) {
    const dx = input.targetX - input.playerX;
    const dy = input.targetY - input.playerY;
    if (dx * dx + dy * dy > 1) {
      const aimAngle = Math.atan2(dy, dx);
      targetBiasYaw = clamp(wrapAngle(aimAngle - input.angle) * 0.22, -0.16, 0.16);
    }
  }

  const lookYaw = clamp(input.lookYawOffset ?? 0, -0.45, 0.45);
  const desiredYaw = wrapAngle(input.angle + targetBiasYaw + lookYaw);

  const recoilKick = input.recoilAnim * 0.055 * gimbalFactor;
  const hitPitch =
    input.hitFlash > 0
      ? Math.sin(input.elapsed * 58) * input.hitFlash * 0.14 * gimbalFactor
      : 0;
  const hitRoll =
    input.hitFlash > 0
      ? Math.cos(input.elapsed * 47) * input.hitFlash * 0.16 * gimbalFactor
      : 0;
  const microPitch =
    Math.sin(input.elapsed * 29) * stabilityPenalty * 0.022 * gimbalFactor;
  const microRoll =
    Math.cos(input.elapsed * 23) * stabilityPenalty * 0.024 * gimbalFactor;

  const lookPitch = clamp(input.lookPitchOffset ?? 0, -0.18, 0.18);
  const desiredPitch = clamp(
    -0.045 +
      input.pitch * 0.65 * gimbalFactor +
      recoilKick +
      hitPitch +
      microPitch +
      lookPitch,
    -0.24,
    0.24,
  );
  const desiredRoll = clamp(
    input.roll * 0.68 * gimbalFactor + hitRoll + microRoll,
    -0.22,
    0.22,
  );

  if (!smooth.initialized) {
    smooth.yaw = desiredYaw;
    smooth.pitch = desiredPitch;
    smooth.roll = desiredRoll;
    smooth.initialized = true;
  } else {
    smooth.yaw = wrapAngle(smooth.yaw + wrapAngle(desiredYaw - smooth.yaw) * 0.24);
    smooth.pitch += (desiredPitch - smooth.pitch) * 0.34;
    smooth.roll += (desiredRoll - smooth.roll) * 0.34;
  }

  const wp = arenaToWorld(input.playerX, input.playerY);
  const hoverBob = Math.sin(input.elapsed * 4.5 + wp.x * 0.2) * 0.09;
  const localX = 0.45 - input.recoilAnim * 0.07 * gimbalFactor;

  return {
    position: {
      x: wp.x + Math.cos(input.angle) * localX,
      y: 2.37 + hoverBob,
      z: wp.z + Math.sin(input.angle) * localX,
    },
    yaw: smooth.yaw,
    pitch: smooth.pitch,
    roll: smooth.roll,
    gimbalFactor,
    euler: {
      x: smooth.pitch,
      y: -smooth.yaw - Math.PI / 2,
      z: -smooth.roll,
      order: 'YXZ',
    },
  };
}

const _camForwardTmp = new THREE.Vector3();
const _toPointTmp = new THREE.Vector3();
const _projTmp = new THREE.Vector3();

export function projectWorldToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): ProjectedScreenPoint {
  camera.getWorldDirection(_camForwardTmp);
  _toPointTmp.subVectors(worldPos, camera.position);
  const inFront = _toPointTmp.dot(_camForwardTmp) > 0.05;

  _projTmp.copy(worldPos).project(camera);
  const sx = (_projTmp.x * 0.5 + 0.5) * width;
  const sy = (-_projTmp.y * 0.5 + 0.5) * height;
  const onScreen =
    inFront &&
    _projTmp.z >= -1 &&
    _projTmp.z <= 1 &&
    sx >= 0 &&
    sx <= width &&
    sy >= 0 &&
    sy <= height;

  return {
    sx,
    sy,
    inFront,
    onScreen,
    ndcX: _projTmp.x,
    ndcY: _projTmp.y,
    ndcZ: _projTmp.z,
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
    renderer.toneMappingExposure = 1.12;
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
  const nextAspect = width / height;
  if (
    canvas.width !== targetW ||
    canvas.height !== targetH ||
    Math.abs(camera.aspect - nextAspect) > 1e-4
  ) {
    renderer.setSize(width, height, false);
    camera.aspect = nextAspect;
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
// 1. 戦闘アリーナ用 3D レンダラー + ドローンFPV / 2D HUD OSD
// ============================================================
export class BattleRenderer3D {
  private webglCanvas: HTMLCanvasElement;
  private hudCanvas: HTMLCanvasElement;
  private onTapEnemy: (arenaX: number, arenaY: number) => void;
  private onSelectEnemyId?: (enemyId: string) => void;

  private renderer: THREE.WebGLRenderer | null;
  private scene: THREE.Scene;
  private fog: THREE.FogExp2;
  private camera: THREE.PerspectiveCamera;

  private indoorGroup = new THREE.Group();
  private orbitalGroup = new THREE.Group();
  private coversGroup = new THREE.Group();
  private floatingMarkers: THREE.Object3D[] = [];
  private orbitalDebrisMeshes: { obj: THREE.Object3D; baseY: number; phase: number }[] = [];
  private starfield: THREE.Points | null = null;
  private lastMissionId = '';
  private currentOrbital = false;

  private droneRigs = new Map<string, { rig: DroneMeshRig; loadoutKey: string }>();
  private targetLockRing: THREE.Mesh;

  private bulletPool: THREE.Mesh[] = [];
  private bulletGeo: THREE.BoxGeometry;
  private particlePool: THREE.Mesh[] = [];
  private particleGeo: THREE.BoxGeometry;
  private debrisPool: THREE.Mesh[] = [];
  private debrisGeo: THREE.DodecahedronGeometry;
  private ringPool: THREE.Mesh[] = [];
  private ringGeo: THREE.RingGeometry;

  private cameraMode: CameraMode = 'fpv';
  private camAzimuth = 0.0;
  private camPolar = 0.78;
  private camZoom = 1.0;
  private focusTarget = new THREE.Vector3(0, 0.8, 1.0);

  private fpvSmooth: FpvSmoothState = { yaw: 0, pitch: 0, roll: 0, initialized: false };
  private fpvLookYaw = 0;
  private fpvLookPitch = 0;
  private lastFpvPose: FpvCameraPose | null = null;
  private projectedEnemies: ProjectedEnemyMarker[] = [];

  private activePointers = new Map<number, { x: number; y: number }>();
  private dragStartPos: { x: number; y: number } | null = null;
  private dragMoved = false;
  private prevPinchDist = 0;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.4);
  private projWorldVec = new THREE.Vector3();

  constructor(
    webglCanvas: HTMLCanvasElement,
    hudCanvas: HTMLCanvasElement,
    onTapEnemy: (arenaX: number, arenaY: number) => void,
    onSelectEnemyId?: (enemyId: string) => void,
  ) {
    this.webglCanvas = webglCanvas;
    this.hudCanvas = hudCanvas;
    this.onTapEnemy = onTapEnemy;
    this.onSelectEnemyId = onSelectEnemyId;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b10);
    this.fog = new THREE.FogExp2(0x070b10, 0.0062);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(64, 1.77, 0.22, 340);
    this.renderer = createSafeWebGLRenderer(webglCanvas);

    addStandardLights(this.scene);
    this.buildIndoorEnvironment();
    this.buildOrbitalEnvironment();
    this.scene.add(this.indoorGroup, this.orbitalGroup, this.coversGroup);
    this.orbitalGroup.visible = false;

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

    this.bulletGeo = new THREE.BoxGeometry(0.95, 0.18, 0.18);
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    this.debrisGeo = new THREE.DodecahedronGeometry(0.28, 0);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 24);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.bindTouchControls();
  }

  private addBoundaryHologram(
    targetGroup: THREE.Group,
    w: number,
    h: number,
    ringColor: number,
  ): void {
    // 外周上空のホログラム境界フレーム
    const holoMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const heights = [4.8, 9.2];
    for (const hy of heights) {
      const opacityScale = hy > 6 ? 0.16 : 0.32;
      const mat = holoMat.clone();
      mat.opacity = opacityScale;
      const bars: [number, number, number, number][] = [
        [0, -h * 0.5, w, 0.14],
        [0, h * 0.5, w, 0.14],
        [-w * 0.5, 0, 0.14, h],
        [w * 0.5, 0, 0.14, h],
      ];
      for (const [bx, bz, bw, bd] of bars) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.12, bd), mat);
        bar.position.set(bx, hy, bz);
        targetGroup.add(bar);
      }
    }

    // 中央上空戦術ホログラムリング
    const centerRingGeo = new THREE.RingGeometry(11.5, 11.95, 48);
    centerRingGeo.rotateX(-Math.PI / 2);
    const centerRing = new THREE.Mesh(
      centerRingGeo,
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    centerRing.position.y = 0.06;
    targetGroup.add(centerRing);

    // 4隅空中マーカー（ゆっくり回転・浮遊）
    const markerMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      wireframe: true,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), markerMat);
        diamond.position.set(sx * (w * 0.5 + 0.4), 6.2, sz * (h * 0.5 + 0.4));
        targetGroup.add(diamond);
        this.floatingMarkers.push(diamond);
      }
    }
  }

  private buildIndoorEnvironment(): void {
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
    this.indoorGroup.add(floor);

    const grid = new THREE.GridHelper(Math.max(w, h), 15, 0x1f4059, 0x122232);
    grid.position.y = 0.02;
    grid.scale.set(w / Math.max(w, h), 1, h / Math.max(w, h));
    this.indoorGroup.add(grid);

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
      this.indoorGroup.add(wall, trim);
    }

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.6, 1.1), wallMat);
        post.position.set(sx * (w * 0.5 + 0.4), 1.8, sz * (h * 0.5 + 0.4));
        const light = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.65), beaconMat);
        light.position.set(sx * (w * 0.5 + 0.4), 3.8, sz * (h * 0.5 + 0.4));
        this.indoorGroup.add(post, light);
      }
    }

    this.addBoundaryHologram(this.indoorGroup, w, h, 0x22d3ee);
  }

  private buildOrbitalEnvironment(): void {
    const w = ARENA_WIDTH * WORLD_SCALE;
    const h = ARENA_HEIGHT * WORLD_SCALE;

    // 宇宙空間用の透過ホログラムグリッド
    const grid = new THREE.GridHelper(Math.max(w, h), 14, 0x22d3ee, 0x16324f);
    grid.position.y = 0.0;
    grid.scale.set(w / Math.max(w, h), 1, h / Math.max(w, h));
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.36;
    }
    this.orbitalGroup.add(grid);

    // 360度スターフィールド（軽量 1 ドローコール）
    const starCount = 720;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color(0xf8fafc),
      new THREE.Color(0xbae6fd),
      new THREE.Color(0xfde68a),
    ];
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 73.137) % 1 + 1) % 1;
      const v = ((i * 41.913) % 1 + 1) % 1;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const radius = 145 + (i % 7) * 14;
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 1.4,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    this.starfield = new THREE.Points(starGeo, starMat);
    this.orbitalGroup.add(this.starfield);

    // 遠景の地球アーク＋大気リムグロー
    const earthGroup = new THREE.Group();
    earthGroup.position.set(12, -74, -124);
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(94, 36, 24),
      new THREE.MeshStandardMaterial({
        color: 0x0b3b76,
        emissive: 0x07264d,
        emissiveIntensity: 0.65,
        roughness: 0.72,
        metalness: 0.15,
        fog: false,
      }),
    );
    const atmoRim = new THREE.Mesh(
      new THREE.SphereGeometry(96.4, 36, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    const cloudArc = new THREE.Mesh(
      new THREE.TorusGeometry(94.4, 2.2, 8, 48),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.24,
        fog: false,
      }),
    );
    cloudArc.rotation.x = Math.PI * 0.42;
    cloudArc.rotation.y = 0.22;
    earthGroup.add(earth, atmoRim, cloudArc);
    this.orbitalGroup.add(earthGroup);

    // 軌道試験区画ホログラム境界リング
    this.addBoundaryHologram(this.orbitalGroup, w, h, 0x38bdf8);
  }

  private syncEnvironmentAndCovers(mission: MissionDef): void {
    const isOrbital = mission.environment === 'orbital';
    if (this.currentOrbital !== isOrbital) {
      this.currentOrbital = isOrbital;
      this.indoorGroup.visible = !isOrbital;
      this.orbitalGroup.visible = isOrbital;
      const bgHex = isOrbital ? 0x02050c : 0x070b10;
      (this.scene.background as THREE.Color).setHex(bgHex);
      this.fog.color.setHex(bgHex);
    }

    if (this.lastMissionId === mission.id) return;
    this.lastMissionId = mission.id;
    this.orbitalDebrisMeshes = [];

    while (this.coversGroup.children.length > 0) {
      const child = this.coversGroup.children[0];
      this.coversGroup.remove(child);
      disposeObject3D(child);
    }

    if (isOrbital) {
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.85,
        metalness: 0.25,
        flatShading: true,
      });
      const trussMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.45,
        metalness: 0.7,
        flatShading: true,
      });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

      mission.covers.forEach((c, idx) => {
        const bw = c.w * WORLD_SCALE;
        const bd = c.h * WORLD_SCALE;
        const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);
        const debrisGroup = new THREE.Group();
        debrisGroup.position.set(center.x, 1.9, center.z);

        // 大型デブリ岩塊
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), rockMat);
        rock.scale.set(bw * 0.56, 2.2, bd * 0.58);
        rock.rotation.set(idx * 0.6, idx * 1.1, 0.3);
        debrisGroup.add(rock);

        // 漂流衛星トラス破片
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.92, 0.34, 0.42),
          trussMat,
        );
        beam.position.set(0, 1.35, 0);
        beam.rotation.set(0.2, idx * 0.5, 0.24);
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.45, 0.1, bd * 0.72),
          new THREE.MeshStandardMaterial({
            color: 0x0f3b64,
            emissive: 0x0284c7,
            emissiveIntensity: 0.35,
            roughness: 0.3,
          }),
        );
        panel.position.set(bw * 0.16, 1.55, 0);
        panel.rotation.z = -0.35;
        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), beaconMat);
        beacon.position.set(0, 2.55, 0);
        debrisGroup.add(beam, panel, beacon);

        this.coversGroup.add(debrisGroup);
        this.orbitalDebrisMeshes.push({
          obj: debrisGroup,
          baseY: 1.9,
          phase: idx * 1.7,
        });
      });
      return;
    }

    // 屋内立体戦術ピラー
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x131d29,
      roughness: 0.75,
      metalness: 0.45,
      flatShading: true,
    });
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c3e,
      roughness: 0.62,
      metalness: 0.38,
      flatShading: true,
    });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const holoTopMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.6,
    });

    for (const c of mission.covers) {
      const bw = c.w * WORLD_SCALE;
      const bd = c.h * WORLD_SCALE;
      const bh = 3.8;
      const center = arenaToWorld(c.x + c.w * 0.5, c.y + c.h * 0.5);

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.35, 0.45, bd + 0.35),
        baseMat,
      );
      plinth.position.set(center.x, 0.225, center.z);

      const block = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), blockMat);
      block.position.set(center.x, bh * 0.5, center.z);

      const midStripe = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.12, 0.16, bd + 0.12),
        stripeMat,
      );
      midStripe.position.set(center.x, bh * 0.68, center.z);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.84, 0.32, bd * 0.84),
        baseMat,
      );
      cap.position.set(center.x, bh + 0.16, center.z);

      const antenna = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 1.2, 6),
        baseMat,
      );
      antenna.position.set(center.x, bh + 0.9, center.z);

      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        holoTopMat,
      );
      beacon.position.set(center.x, bh + 1.55, center.z);

      this.coversGroup.add(plinth, block, midStripe, cap, antenna, beacon);
    }
  }

  private animateEnvironment(elapsed: number): void {
    for (let i = 0; i < this.floatingMarkers.length; i++) {
      const m = this.floatingMarkers[i];
      m.rotation.y = elapsed * 0.9 + i;
      m.position.y = 6.2 + Math.sin(elapsed * 2.1 + i * 1.4) * 0.35;
    }
    if (this.currentOrbital) {
      if (this.starfield) {
        this.starfield.rotation.y = elapsed * 0.008;
      }
      for (const item of this.orbitalDebrisMeshes) {
        item.obj.position.y = item.baseY + Math.sin(elapsed * 1.2 + item.phase) * 0.28;
        item.obj.rotation.y = Math.sin(elapsed * 0.22 + item.phase) * 0.14;
      }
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
        rig.root.userData.droneId = drone.id;
        this.scene.add(rig.root);
        entry = { rig, loadoutKey: key };
        this.droneRigs.set(drone.id, entry);
      }

      if (entry.rig.aimCone) {
        entry.rig.aimCone.visible = this.cameraMode !== 'fpv';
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
        overdrive: playerMode === 'overdrive' || (isPlayer && state.overdriveActiveTimer > 0),
        cooling: playerMode === 'cooling',
        spreadRad: getEffectiveSpreadRad(drone),
        elapsed: state.elapsed,
        alive: drone.alive,
      });

      if (drone.alive && drone.team === 'enemy' && drone.id === playerTargetId) {
        lockedEnemy = drone;
      }
    }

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

  private ensureDebrisMesh(index: number): THREE.Mesh {
    while (this.debrisPool.length <= index) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.55,
        metalness: 0.55,
        flatShading: true,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.debrisPool.push(mesh);
    }
    return this.debrisPool[index];
  }

  private ensureRingMesh(index: number): THREE.Mesh {
    while (this.ringPool.length <= index) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ringPool.push(mesh);
    }
    return this.ringPool[index];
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
        mesh.scale.set(5.2, 0.58, 0.58);
      } else if (p.kind === 'missile') {
        mesh.scale.set(1.6, 1.35, 1.35);
      } else {
        const s = p.radius > 3 ? 1.55 : 1.0;
        mesh.scale.set(s * 1.25, s, s);
      }
      (mesh.material as THREE.MeshBasicMaterial).color.set(p.color);
    }
    for (let i = projs.length; i < this.bulletPool.length; i++) {
      this.bulletPool[i].visible = false;
    }

    let basicIdx = 0;
    let debrisIdx = 0;
    let ringIdx = 0;
    const parts = state.particles;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const wp = arenaToWorld(p.x, p.y);
      const lifeRatio = clamp(p.life / Math.max(0.01, p.maxLife), 0, 1);

      if (p.kind === 'ring') {
        const ring = this.ensureRingMesh(ringIdx++);
        ring.visible = true;
        ring.position.set(wp.x, 1.45, wp.z);
        const expand = 0.8 + (1 - lifeRatio) * 6.8;
        ring.scale.setScalar(expand);
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.color.set(p.color);
        mat.opacity = lifeRatio * 0.82;
      } else if (p.kind === 'debris') {
        const deb = this.ensureDebrisMesh(debrisIdx++);
        deb.visible = true;
        const arcY = 1.45 + Math.sin((1 - lifeRatio) * Math.PI) * 2.1;
        deb.position.set(wp.x, Math.max(0.2, arcY), wp.z);
        deb.rotation.set(
          state.elapsed * 6.5 + i,
          state.elapsed * 5.2 + i * 1.3,
          state.elapsed * 4.1,
        );
        deb.scale.setScalar(Math.max(0.25, p.size * 0.25 * lifeRatio));
        const mat = deb.material as THREE.MeshStandardMaterial;
        mat.color.set(p.color);
        mat.opacity = Math.min(1, lifeRatio * 1.4);
      } else {
        const mesh = this.ensureParticleMesh(basicIdx++);
        mesh.visible = true;
        const lift = p.kind === 'trail' ? 0.0 : (1 - lifeRatio) * (p.kind === 'smoke' ? 1.5 : 0.9);
        mesh.position.set(wp.x, 1.45 + lift, wp.z);
        const sz =
          p.kind === 'trail'
            ? p.size * 0.22 * lifeRatio
            : p.size * 0.28 + (p.kind === 'smoke' ? (1 - lifeRatio) * 1.15 : 0);
        mesh.scale.setScalar(Math.max(0.12, sz));
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.set(p.color);
        mat.opacity = lifeRatio * (p.kind === 'trail' ? 0.58 : 0.86);
      }
    }
    for (let i = basicIdx; i < this.particlePool.length; i++) {
      this.particlePool[i].visible = false;
    }
    for (let i = debrisIdx; i < this.debrisPool.length; i++) {
      this.debrisPool[i].visible = false;
    }
    for (let i = ringIdx; i < this.ringPool.length; i++) {
      this.ringPool[i].visible = false;
    }
  }

  private updateCamera(state: BattleState): void {
    const player = state.drones.find((d) => d.team === 'player');
    const speedRatio =
      player && player.alive
        ? clamp(Math.hypot(player.vx, player.vy) / Math.max(80, player.stats.maxSpeed), 0, 1)
        : 0;
    const isOverdrive = state.overdriveActiveTimer > 0;
    const targetFov = computeCameraFovForMode(
      this.cameraMode,
      this.camera.aspect,
      speedRatio,
      isOverdrive,
    );
    const desiredNear =
      this.cameraMode === 'fpv' ? 0.22 : this.cameraMode === 'follow' ? 0.4 : 0.5;
    const nextFov =
      this.cameraMode === 'fpv'
        ? this.camera.fov + (targetFov - this.camera.fov) * 0.14
        : targetFov;

    if (
      Math.abs(this.camera.fov - nextFov) > 0.04 ||
      Math.abs(this.camera.near - desiredNear) > 0.01
    ) {
      this.camera.fov = nextFov;
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }
    this.fog.density = this.currentOrbital
      ? 0.0016
      : this.cameraMode === 'fpv'
        ? 0.0062
        : 0.0042;

    const lockedEnemy =
      player?.targetId != null
        ? state.drones.find((d) => d.id === player.targetId && d.alive) ?? null
        : null;

    if (this.cameraMode === 'fpv' && player && player.alive) {
      if (this.activePointers.size === 0) {
        this.fpvLookYaw *= 0.92;
        this.fpvLookPitch *= 0.92;
      }
      const pose = computeFpvCameraPose(
        {
          playerX: player.x,
          playerY: player.y,
          angle: player.angle,
          pitch: player.pitch,
          roll: player.roll,
          recoilAnim: player.recoilAnim,
          hitFlash: player.hitFlash,
          stability: player.stability,
          controlSkillFactor: player.stats.controlSkillFactor,
          overdriveActive: isOverdrive,
          targetX: lockedEnemy?.x ?? null,
          targetY: lockedEnemy?.y ?? null,
          elapsed: state.elapsed,
          lookYawOffset: this.fpvLookYaw,
          lookPitchOffset: this.fpvLookPitch,
        },
        this.fpvSmooth,
      );
      this.lastFpvPose = pose;
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.camera.rotation.order = pose.euler.order;
      this.camera.rotation.set(pose.euler.x, pose.euler.y, pose.euler.z);
      this.camera.updateMatrixWorld();
      return;
    }

    this.lastFpvPose = null;
    this.camera.rotation.order = 'XYZ';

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
        28 / Math.min(1, Math.max(0.72, this.camera.aspect * 0.82)),
        26,
        38,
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
    this.camera.updateMatrixWorld();
  }

  private renderHitMarker2d(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    cx: number,
    cy: number,
  ): void {
    if (state.hitMarkerTimer <= 0) return;
    const alpha = clamp(state.hitMarkerTimer / 0.22, 0, 1);
    const isKill = state.hitMarkerKill;
    const inner = isKill ? 7 : 5;
    const outer = isKill ? 18 : 13;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = isKill ? '#fb7185' : '#f8fafc';
    ctx.lineWidth = isKill ? 2.4 : 1.7;
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.moveTo(cx + sx * inner, cy + sy * inner);
        ctx.lineTo(cx + sx * outer, cy + sy * outer);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderHudOverlay(
    state: BattleState,
    width: number,
    height: number,
  ): void {
    this.projectedEnemies = [];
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

    const player = state.drones.find((d) => d.team === 'player');
    const isFpvActive =
      this.cameraMode === 'fpv' && Boolean(player && player.alive && this.lastFpvPose);

    if (isFpvActive && player && this.lastFpvPose) {
      this.renderFpvCockpitOsd(ctx, state, player, this.lastFpvPose, width, height);
      return;
    }

    // 追従／俯瞰モード HUD
    for (const drone of state.drones) {
      if (!drone.alive) continue;
      const wp = arenaToWorld(drone.x, drone.y);
      this.projWorldVec.set(wp.x, 3.4, wp.z);
      const proj = projectWorldToScreen(this.projWorldVec, this.camera, width, height);

      if (drone.team === 'enemy') {
        this.projectedEnemies.push({
          id: drone.id,
          arenaX: drone.x,
          arenaY: drone.y,
          sx: proj.sx,
          sy: proj.sy,
          inFront: proj.inFront,
          onScreen: proj.onScreen,
        });
      }

      if (!proj.inFront || proj.ndcZ > 1) continue;

      const sx = proj.sx;
      const sy = proj.sy;
      const barW = 36;
      const bx = sx - barW * 0.5;
      const by = sy - 8;
      const isLocked = player?.targetId === drone.id;

      ctx.fillStyle = drone.team === 'player' ? '#67e8f9' : isLocked ? '#fde68a' : '#fca5a5';
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isLocked ? `LOCK ${drone.callsign}` : drone.callsign, sx, by - 4);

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

    this.renderHitMarker2d(ctx, state, width * 0.5, height * 0.5);
    this.renderCallouts2d(ctx, state, width, height);
  }

  private renderFpvCockpitOsd(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    player: DroneEntity,
    pose: FpvCameraPose,
    width: number,
    height: number,
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const isOverdrive = state.overdriveActiveTimer > 0;
    const heatRatio = player.heat / Math.max(1, player.stats.heatCapacity);

    // 1. 通常ビネット
    const grad = ctx.createRadialGradient(cx, cy, minDim * 0.34, cx, cy, Math.hypot(cx, cy));
    grad.addColorStop(0, 'rgba(4, 7, 10, 0)');
    grad.addColorStop(1, isOverdrive ? 'rgba(6, 54, 74, 0.36)' : 'rgba(2, 6, 12, 0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // 1b. 被弾時の赤ビネット＋カメラノイズ／グリッチ演出
    if (state.playerDamageFlash > 0) {
      const dmgAlpha = clamp(state.playerDamageFlash / 0.35, 0, 1);
      const redGrad = ctx.createRadialGradient(cx, cy, minDim * 0.25, cx, cy, Math.hypot(cx, cy));
      redGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      redGrad.addColorStop(1, `rgba(239, 68, 68, ${(0.44 * dmgAlpha).toFixed(3)})`);
      ctx.fillStyle = redGrad;
      ctx.fillRect(0, 0, width, height);

      // 短い水平グリッチバー
      ctx.save();
      const bars = Math.ceil(4 * dmgAlpha);
      for (let i = 0; i < bars; i++) {
        const gy = ((Math.sin(state.elapsed * 97 + i * 19.3) * 0.5 + 0.5) * height) | 0;
        const gh = 2 + (i % 3);
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(239, 68, 68, ${(0.28 * dmgAlpha).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.22 * dmgAlpha).toFixed(3)})`;
        ctx.fillRect(0, gy, width, gh);
      }
      ctx.restore();
    }

    // 1c. 過熱時のサーマル警告枠
    if (player.overheated || heatRatio >= 0.82) {
      const pulse = 0.45 + Math.sin(state.elapsed * 14) * 0.35;
      ctx.save();
      ctx.strokeStyle = player.overheated
        ? `rgba(239, 68, 68, ${(0.72 * pulse).toFixed(3)})`
        : `rgba(245, 158, 11, ${(0.55 * pulse).toFixed(3)})`;
      ctx.lineWidth = player.overheated ? 3.5 : 2.2;
      ctx.strokeRect(4, 4, width - 8, height - 8);
      ctx.restore();
    }

    // 1d. TACTICAL OVERDRIVE 発動時のシアン放射スピードライン＆フレーム
    if (isOverdrive) {
      const odRatio = clamp(state.overdriveActiveTimer / Math.max(0.1, state.overdriveDuration), 0, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + Math.sin(state.elapsed * 2) * 0.03;
        const r0 = minDim * 0.42;
        const r1 = Math.hypot(cx, cy);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(3, 3, width - 6, height - 6);

      // 中央上部オーバードライブバー
      const barW = Math.min(200, width * 0.34);
      const bx = cx - barW * 0.5;
      const by = Math.max(44, height * 0.12);
      ctx.fillStyle = 'rgba(8, 13, 18, 0.72)';
      ctx.fillRect(bx, by, barW, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx, by, barW * odRatio, 5);
      ctx.fillStyle = '#67e8f9';
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`⚡ OVERDRIVE ACTIVE // ${state.overdriveActiveTimer.toFixed(1)}s`, cx, by - 4);
      ctx.restore();
    }

    // 2. 四隅カメラフレーム枠
    const padX = Math.max(12, width * 0.03);
    const padY = Math.max(12, height * 0.05);
    const brk = Math.max(14, Math.min(24, minDim * 0.055));
    ctx.strokeStyle = isOverdrive
      ? 'rgba(103, 232, 249, 0.72)'
      : 'rgba(34, 211, 238, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padX, padY + brk);
    ctx.lineTo(padX, padY);
    ctx.lineTo(padX + brk, padY);
    ctx.moveTo(width - padX - brk, padY);
    ctx.lineTo(width - padX, padY);
    ctx.lineTo(width - padX, padY + brk);
    ctx.moveTo(padX, height - padY - brk);
    ctx.lineTo(padX, height - padY);
    ctx.lineTo(padX + brk, height - padY);
    ctx.moveTo(width - padX - brk, height - padY);
    ctx.lineTo(width - padX, height - padY);
    ctx.lineTo(width - padX, height - padY - brk);
    ctx.stroke();

    // 3. 上部中央 CAM-01 テレメトリ
    const speedM = (Math.hypot(player.vx, player.vy) * WORLD_SCALE).toFixed(1);
    const hdgDeg = ((Math.round(THREE.MathUtils.radToDeg(pose.yaw)) % 360) + 360) % 360;
    const gimbalPct = Math.round((1 - pose.gimbalFactor) * 100);
    const camHeader = this.currentOrbital
      ? 'CAM-01 // ORBITAL FPV'
      : 'CAM-01 // FPV LIVE';
    ctx.save();
    ctx.fillStyle = isOverdrive ? '#67e8f9' : 'rgba(226, 232, 240, 0.85)';
    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(camHeader, cx + 4, padY + 10);
    ctx.fillStyle = player.overheated ? '#ef4444' : isOverdrive ? '#38bdf8' : '#34d399';
    ctx.beginPath();
    ctx.arc(cx - 64, padY + 6.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.86)';
    ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    const envTag = this.currentOrbital ? '  ZERO-G' : '';
    ctx.fillText(
      `HDG ${String(hdgDeg).padStart(3, '0')}°  SPD ${speedM}m/s  STAB ${Math.round(player.stability)}%  GMB ${gimbalPct}%${envTag}`,
      cx,
      padY + 23,
    );
    ctx.restore();

    // 4. 人工水平線＆ピッチラダー
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-pose.roll);
    const pitchPx = pose.pitch * height * 0.54;
    const gap = Math.max(24, minDim * 0.068);
    const span = Math.max(58, minDim * 0.165);

    ctx.strokeStyle = isOverdrive
      ? 'rgba(103, 232, 249, 0.5)'
      : 'rgba(34, 211, 238, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-span, pitchPx);
    ctx.lineTo(-gap, pitchPx);
    ctx.moveTo(-gap, pitchPx);
    ctx.lineTo(-gap, pitchPx + 4);
    ctx.moveTo(gap, pitchPx);
    ctx.lineTo(span, pitchPx);
    ctx.moveTo(gap, pitchPx);
    ctx.lineTo(gap, pitchPx + 4);

    const step10 = height * 0.095;
    for (const sign of [-1, 1]) {
      const ly = pitchPx + sign * step10;
      const tickSpan = span * 0.62;
      const tickGap = gap * 1.15;
      ctx.moveTo(-tickSpan, ly);
      ctx.lineTo(-tickGap, ly);
      ctx.moveTo(tickGap, ly);
      ctx.lineTo(tickSpan, ly);
    }
    ctx.stroke();
    ctx.restore();

    // 5. 中央レティクル & 散布インジケータリング & ヒットマーカー
    const spreadRad = getEffectiveSpreadRad(player) * (isOverdrive ? 0.45 : 1.0);
    const bloomRadius = clamp(12 + spreadRad * 110 + player.recoilAnim * 10, 12, 54);
    const reticleColor = isOverdrive
      ? 'rgba(103, 232, 249, 0.95)'
      : player.stability >= 70
        ? 'rgba(34, 211, 238, 0.85)'
        : player.stability >= 45
          ? 'rgba(245, 158, 11, 0.9)'
          : 'rgba(239, 68, 68, 0.92)';

    ctx.save();
    ctx.strokeStyle = reticleColor;
    ctx.lineWidth = isOverdrive ? 1.6 : 1.3;
    ctx.setLineDash(isOverdrive ? [] : [4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, bloomRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = player.muzzleFlash > 0 ? '#fde68a' : 'rgba(226, 232, 240, 0.88)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx - 4, cy);
    ctx.moveTo(cx + 4, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy - 4);
    ctx.moveTo(cx, cy + 4);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    ctx.fillStyle = player.muzzleFlash > 0 ? '#fde68a' : '#22d3ee';
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();

    if (player.overheated || player.lowPower) {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        player.overheated ? 'THERMAL CRITICAL // 過熱制限' : 'WARN // LOW POWER',
        cx,
        cy + bloomRadius + 16,
      );
    }
    ctx.restore();

    this.renderHitMarker2d(ctx, state, cx, cy);

    // 6. 敵機ロックオン枠＆画面外方向マーカー
    const edgeMarginX = 44;
    const edgeMarginY = 48;
    for (const enemy of state.drones) {
      if (!enemy.alive || enemy.team !== 'enemy') continue;
      const wp = arenaToWorld(enemy.x, enemy.y);
      this.projWorldVec.set(wp.x, 1.65, wp.z);
      const proj = projectWorldToScreen(this.projWorldVec, this.camera, width, height);

      this.projectedEnemies.push({
        id: enemy.id,
        arenaX: enemy.x,
        arenaY: enemy.y,
        sx: proj.sx,
        sy: proj.sy,
        inFront: proj.inFront,
        onScreen: proj.onScreen,
      });

      const isLocked = player.targetId === enemy.id;
      const distUnits = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      const distM = Math.max(1, Math.round(distUnits * WORLD_SCALE));

      if (proj.onScreen) {
        const boxHalf = clamp(420 / Math.max(12, distUnits * WORLD_SCALE + 6), 14, 34);
        const cornerLen = Math.max(5, boxHalf * 0.45);
        const ex = proj.sx;
        const ey = proj.sy;

        ctx.save();
        ctx.strokeStyle = isLocked ? '#22d3ee' : 'rgba(251, 113, 133, 0.82)';
        ctx.lineWidth = isLocked ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.moveTo(ex - boxHalf, ey - boxHalf + cornerLen);
        ctx.lineTo(ex - boxHalf, ey - boxHalf);
        ctx.lineTo(ex - boxHalf + cornerLen, ey - boxHalf);
        ctx.moveTo(ex + boxHalf - cornerLen, ey - boxHalf);
        ctx.lineTo(ex + boxHalf, ey - boxHalf);
        ctx.lineTo(ex + boxHalf, ey - boxHalf + cornerLen);
        ctx.moveTo(ex - boxHalf, ey + boxHalf - cornerLen);
        ctx.lineTo(ex - boxHalf, ey + boxHalf);
        ctx.lineTo(ex - boxHalf + cornerLen, ey + boxHalf);
        ctx.moveTo(ex + boxHalf - cornerLen, ey + boxHalf);
        ctx.lineTo(ex + boxHalf, ey + boxHalf);
        ctx.lineTo(ex + boxHalf, ey + boxHalf - cornerLen);
        ctx.stroke();

        ctx.fillStyle = isLocked ? '#67e8f9' : '#fda4af';
        ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          `${isLocked ? 'LOCK ' : ''}${enemy.callsign} ${distM}m`,
          ex,
          ey - boxHalf - 5,
        );

        const barW = Math.max(30, boxHalf * 2);
        const bx = ex - barW * 0.5;
        const by = ey + boxHalf + 4;
        const hpRatio = clamp(enemy.hp / enemy.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(8, 13, 18, 0.85)';
        ctx.fillRect(bx, by, barW, 4);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(bx, by, barW * hpRatio, 4);

        const stabRatio = clamp(enemy.stability / 100, 0, 1);
        ctx.fillStyle = 'rgba(8, 13, 18, 0.85)';
        ctx.fillRect(bx, by + 5, barW, 2);
        ctx.fillStyle = enemy.stability >= 70 ? '#22d3ee' : '#f59e0b';
        ctx.fillRect(bx, by + 5, barW * stabRatio, 2);
        ctx.restore();
      } else {
        let dirX = proj.sx - cx;
        let dirY = proj.sy - cy;
        if (!proj.inFront) {
          dirX = -dirX;
          dirY = -dirY;
        }
        const len = Math.hypot(dirX, dirY) || 1;
        const ux = dirX / len;
        const uy = dirY / len;
        const maxX = Math.max(10, cx - edgeMarginX);
        const maxY = Math.max(10, cy - edgeMarginY);
        const scale = Math.min(
          Math.abs(ux) > 1e-4 ? maxX / Math.abs(ux) : Infinity,
          Math.abs(uy) > 1e-4 ? maxY / Math.abs(uy) : Infinity,
        );
        const mx = cx + ux * scale;
        const my = cy + uy * scale;
        const ang = Math.atan2(uy, ux);

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = isLocked ? '#22d3ee' : 'rgba(251, 113, 133, 0.85)';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = isLocked ? '#67e8f9' : '#fda4af';
        ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${enemy.callsign} ${distM}m`, mx, my + (uy > 0 ? -10 : 16));
        ctx.restore();
      }
    }

    this.renderCallouts2d(ctx, state, width, height);
  }

  private renderCallouts2d(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    width: number,
    height: number,
  ): void {
    for (const c of state.callouts) {
      const wp = arenaToWorld(c.x, c.y);
      const lift = (1 - c.life / c.maxLife) * 2.4;
      this.projWorldVec.set(wp.x, 3.6 + lift, wp.z);
      const proj = projectWorldToScreen(this.projWorldVec, this.camera, width, height);
      if (!proj.inFront || proj.ndcZ > 1) continue;

      ctx.save();
      ctx.globalAlpha = Math.min(1, (c.life / c.maxLife) * 1.3);
      ctx.fillStyle = c.color;
      ctx.font = c.text.startsWith('-')
        ? 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace'
        : 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.text, proj.sx, proj.sy);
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
          if (this.cameraMode === 'fpv') {
            this.fpvLookYaw = clamp(this.fpvLookYaw - dx * 0.004, -0.45, 0.45);
            this.fpvLookPitch = clamp(this.fpvLookPitch - dy * 0.003, -0.18, 0.18);
          } else {
            this.camAzimuth = clamp(this.camAzimuth - dx * 0.007, -0.85, 0.85);
            this.camPolar = clamp(this.camPolar + dy * 0.006, 0.46, 1.15);
          }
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

  private findAncestorDroneId(obj: THREE.Object3D | null): string | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (typeof cur.userData?.droneId === 'string') {
        return cur.userData.droneId;
      }
      cur = cur.parent;
    }
    return null;
  }

  private handleTapRaycast(clientX: number, clientY: number): void {
    const rect = this.webglCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const tapX = clientX - rect.left;
    const tapY = clientY - rect.top;
    const ndc = new THREE.Vector2(
      (tapX / rect.width) * 2 - 1,
      -(tapY / rect.height) * 2 + 1,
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
      const hitId = this.findAncestorDroneId(hits[0].object);
      if (hitId && this.onSelectEnemyId) {
        this.onSelectEnemyId(hitId);
        return;
      }
      const pt = hits[0].point;
      const arenaPt = worldToArena(pt.x, pt.z);
      this.onTapEnemy(arenaPt.x, arenaPt.y);
      return;
    }

    const maxRadiusPx = this.cameraMode === 'overview' ? 36 : 52;
    let bestEnemy: ProjectedEnemyMarker | null = null;
    let bestDist = maxRadiusPx;
    for (const m of this.projectedEnemies) {
      if (!m.inFront || !m.onScreen) continue;
      const d = Math.hypot(m.sx - tapX, m.sy - tapY);
      if (d <= bestDist) {
        bestDist = d;
        bestEnemy = m;
      }
    }
    if (bestEnemy) {
      if (this.onSelectEnemyId) {
        this.onSelectEnemyId(bestEnemy.id);
      } else {
        this.onTapEnemy(bestEnemy.arenaX, bestEnemy.arenaY);
      }
      return;
    }

    const hitPlane = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hitPlane)) {
      const arenaPt = worldToArena(hitPlane.x, hitPlane.z);
      this.onTapEnemy(arenaPt.x, arenaPt.y);
    }
  }

  public toggleCameraMode(): CameraMode {
    if (this.cameraMode === 'fpv') {
      this.cameraMode = 'follow';
    } else if (this.cameraMode === 'follow') {
      this.cameraMode = 'overview';
    } else {
      this.cameraMode = 'fpv';
      this.resetFpvSmoothing();
    }
    return this.cameraMode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public resetFpvSmoothing(): void {
    this.fpvSmooth.initialized = false;
    this.fpvLookYaw = 0;
    this.fpvLookPitch = 0;
  }

  public resetCamera(): void {
    this.camAzimuth = 0.0;
    this.camPolar = 0.78;
    this.camZoom = 1.0;
    this.resetFpvSmoothing();
  }

  public render(state: BattleState): void {
    this.syncEnvironmentAndCovers(state.mission);
    this.animateEnvironment(state.elapsed);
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
// 2. カスタム・ホーム画面用 3D ターンテーブル
// ============================================================
export class CustomPreview3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private turntable = new THREE.Group();
  private rig: DroneMeshRig | null = null;
  private loadoutKey = '';
  private screenOffsetX: number;

  private userAngle = -Math.PI / 5;
  private userPitch = 0.42;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement, options: { screenOffsetX?: number } = {}) {
    this.canvas = canvas;
    this.screenOffsetX = options.screenOffsetX ?? 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1119);

    this.camera = new THREE.PerspectiveCamera(36, 1.8, 0.2, 80);
    this.renderer = createSafeWebGLRenderer(canvas);
    addStandardLights(this.scene);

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
    const shift =
      this.screenOffsetX !== 0 && this.camera.aspect > 1.05
        ? dist * this.screenOffsetX
        : 0;
    const shiftX = Math.sin(this.userAngle) * shift;
    const shiftZ = -Math.cos(this.userAngle) * shift;

    this.camera.position.set(
      Math.cos(this.userAngle) * horiz + shiftX,
      1.35 + Math.sin(this.userPitch) * dist,
      Math.sin(this.userAngle) * horiz + shiftZ,
    );
    this.camera.lookAt(shiftX, 1.35, shiftZ);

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
    const spreadRad =
      0.03 +
      Math.pow(instability, 1.35) * 0.3 +
      Math.min(0.18, Math.abs(sim.omega) * 0.065);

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
